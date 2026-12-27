/**
 * Registration Service (F3)
 * Event registration by members (self) and quota checks shared with the
 * admin participant endpoints.
 *
 * Rules (owner decisions, F3):
 * - Registration is open only when event.status === 'open' AND
 *   now < (batasDaftar ?? tglEvent) AND (football) no team assignment is saved.
 * - The same rule applies to self-cancel.
 * - Football: quota per position = formation x jumlahTim (GK = 1 x jumlahTim).
 *   Non-football: event.kuota (null = no limit).
 * - Nobody (admin included) may exceed the quota.
 *
 * Every write that depends on the participant count runs inside
 * prisma.$transaction and first locks the event row with
 * SELECT ... FOR UPDATE, so two concurrent registrations cannot both take the
 * last place.
 *
 * Pure helpers (hitungKuota, cekPendaftaranTerbuka, ...) need no database.
 * DB functions take `deps = { prisma, now }` for tests.
 */

const formationService = require("./formationService");
const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { assertTerverifikasi } = require("./statusAkun");
const { KAP, bisa } = require("./kapabilitas");

const POSISI = Object.freeze(["GK", "DEF", "MID", "FW"]);
const JENIS = Object.freeze({ FOOTBALL: "football", NON_FOOTBALL: "non_football" });
const VALID_JENIS = Object.freeze([JENIS.FOOTBALL, JENIS.NON_FOOTBALL]);
const STATUS = Object.freeze({ DRAFT: "draft", OPEN: "open", CLOSED: "closed", COMPLETED: "completed" });
const VALID_STATUS = Object.freeze([STATUS.DRAFT, STATUS.OPEN, STATUS.CLOSED, STATUS.COMPLETED]);
const DIDAFTARKAN_OLEH = Object.freeze({ ADMIN: "admin", SELF: "self" });

const MSG = Object.freeze({
  NOT_LINKED: "Your account is not linked to a player.",
  NOT_OPEN: "Registration for this event is not open.",
  DEADLINE_PASSED: "The registration deadline has passed.",
  TEAMS_DRAWN: "Teams for this event have already been drawn.",
  ALREADY_REGISTERED: "Already registered",
  NOT_REGISTERED: "You are not registered for this event.",
  EVENT_FULL: "Event quota is full.",
  POSITION_FULL: (pos) => `Position ${pos} is full.`,
  INVALID_POSITION: "Invalid position. Use GK, DEF, MID or FW.",
  NO_FORMATION: "Event has no valid formation or number of teams.",
  PLAYER_INACTIVE: "Inactive players cannot be registered.",
  POSITION_NON_FOOTBALL: "Positions are only used for football events.",
  ALREADY_PARTICIPANT: "Player is already a participant in this event",
  // Plan 2026-12-25 (C): a saved drawing keeps its own positions; no silent mismatch.
  POSITION_TEAMS_SAVED:
    "Tim sudah disimpan. Ganti posisi tidak bisa dilakukan setelah drawing; acak ulang di halaman Drawing tim.",
  // A14 (Q7): a member cannot cancel once the admin recorded the payment.
  ALREADY_PAID: "Your payment is already recorded; contact the admin to cancel.",
  // Minimum points (plan 2026-12-18, Bagian C): self-registration only.
  MIN_POIN_KURANG: (minPoin, poin) =>
    `Poin Anda belum memenuhi minimum untuk event ini (minimal ${minPoin}, poin Anda ${poin}).`,
});

/** minPoin of the event as a number; null/0/invalid = no requirement (0). */
function minPoinEvent(event) {
  const n = event && event.minPoin;
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Lazy require: pointService depends on this module. */
function totalPoinPemain(client, playerId) {
  return require("./pointService").totalPoinPemain(client, playerId);
}

/** Lazy require: pembayaranService depends on this module. */
function htmUntukPeserta(event, posisi) {
  return require("./pembayaranService").htmUntukPeserta(event, posisi);
}

function isFootball(event) {
  return ((event && event.jenis) || JENIS.FOOTBALL) === JENIS.FOOTBALL;
}

function parseIntId(id, message) {
  const n = typeof id === "number" ? id : Number.parseInt(id, 10);
  if (!Number.isInteger(n)) {
    throw notFoundError(message);
  }
  return n;
}

/** Football formation per team, or null when formasi/jumlahTim are unusable. */
function footballLayout(event) {
  const jumlahTim = event && event.jumlahTim;
  if (!Number.isInteger(jumlahTim) || jumlahTim < 1) return null;
  if (typeof (event && event.formasi) !== "string") return null;
  try {
    return { formation: formationService.parseFormation(event.formasi), jumlahTim };
  } catch {
    return null;
  }
}

/**
 * Pure. Quota of an event given its current participants.
 * Football: { total, terisi, sisa, perPosisi: { GK: {kuota, terisi, sisa}, ... } };
 *   total/kuota/sisa are null when the formation is not usable.
 * Non-football: { total: kuota|null, terisi, sisa: number|null, perPosisi: null }
 *   (null = no limit).
 */
function hitungKuota(event, participants = []) {
  const list = Array.isArray(participants) ? participants : [];
  const terisi = list.length;

  if (!isFootball(event)) {
    const kuota = Number.isInteger(event && event.kuota) ? event.kuota : null;
    return {
      total: kuota,
      terisi,
      sisa: kuota === null ? null : Math.max(0, kuota - terisi),
      perPosisi: null,
    };
  }

  const layout = footballLayout(event);
  const perPosisi = {};
  for (const pos of POSISI) {
    const terisiPos = list.filter((p) => p && p.posisiUntukEvent === pos).length;
    // GK is always 1 per team (parseFormation sets GK: 1).
    const kuota = layout ? layout.formation[pos] * layout.jumlahTim : null;
    perPosisi[pos] = {
      kuota,
      terisi: terisiPos,
      sisa: kuota === null ? null : Math.max(0, kuota - terisiPos),
    };
  }
  const total = layout ? layout.formation.total * layout.jumlahTim : null;
  return {
    total,
    terisi,
    sisa: total === null ? null : Math.max(0, total - terisi),
    perPosisi,
  };
}

function toTime(value) {
  if (value === null || value === undefined) return NaN;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return t;
}

/**
 * Pure. Whether self-registration / self-cancel is allowed right now.
 * @returns {{terbuka: true} | {terbuka: false, alasan: string}}
 */
function cekPendaftaranTerbuka(event, now = new Date(), hasAssignments = false) {
  if (!event || event.status !== STATUS.OPEN) {
    return { terbuka: false, alasan: MSG.NOT_OPEN };
  }
  const batas = event.batasDaftar !== null && event.batasDaftar !== undefined ? event.batasDaftar : event.tglEvent;
  const batasTime = toTime(batas);
  const nowTime = toTime(now);
  if (Number.isNaN(batasTime) || Number.isNaN(nowTime) || !(nowTime < batasTime)) {
    return { terbuka: false, alasan: MSG.DEADLINE_PASSED };
  }
  if (isFootball(event) && hasAssignments) {
    return { terbuka: false, alasan: MSG.TEAMS_DRAWN };
  }
  return { terbuka: true };
}

/**
 * Pure. Position to store for a new participant. Football: requested posisi
 * or the player's default, must be GK/DEF/MID/FW. Non-football: null.
 */
function resolvePosisi(event, requested, player) {
  if (!isFootball(event)) return null;
  const posisi = requested === undefined || requested === null || requested === "" ? player && player.posisiDefault : requested;
  if (typeof posisi !== "string" || !POSISI.includes(posisi)) {
    throw validationError(MSG.INVALID_POSITION);
  }
  return posisi;
}

/**
 * Pure. Throws 409 when one more participant at `posisi` would exceed the
 * quota. `participants` must not include the participant being moved.
 */
function assertKuotaTersedia(event, participants, posisi) {
  const k = hitungKuota(event, participants);
  if (!isFootball(event)) {
    if (k.total !== null && k.sisa <= 0) {
      throw conflictError(MSG.EVENT_FULL);
    }
    return k;
  }
  if (k.total === null) {
    throw validationError(MSG.NO_FORMATION);
  }
  if (k.sisa <= 0) {
    throw conflictError(MSG.EVENT_FULL);
  }
  if (!k.perPosisi[posisi] || k.perPosisi[posisi].sisa <= 0) {
    throw conflictError(MSG.POSITION_FULL(posisi));
  }
  return k;
}

/**
 * Pure. Throws 409 when an event change (formasi / jumlahTim / kuota) would
 * leave fewer places than registered participants.
 */
function assertKuotaCukup(event, participants) {
  const k = hitungKuota(event, participants);
  if (!isFootball(event)) {
    if (k.total !== null && k.terisi > k.total) {
      throw conflictError(
        `Quota cannot be lower than the number of registered participants (${k.terisi}).`,
      );
    }
    return k;
  }
  if (k.total === null) return k;
  for (const pos of POSISI) {
    const p = k.perPosisi[pos];
    if (p.terisi > p.kuota) {
      throw conflictError(
        `New formation/number of teams leaves ${p.kuota} place(s) for ${pos}, but ${p.terisi} participant(s) are registered at ${pos}.`,
      );
    }
  }
  if (k.terisi > k.total) {
    throw conflictError(
      `New formation/number of teams leaves ${k.total} place(s), but ${k.terisi} participant(s) are registered.`,
    );
  }
  return k;
}

/**
 * Pure. Like assertKuotaCukup, but only for the capacity that an event change
 * actually lowers. `before` is the stored event, `after` the event as it
 * would be saved. A change that keeps or raises every capacity always passes,
 * even when the event is already over its quota (old rows), so admins can
 * still edit judul / status / notes. A lowered capacity (per position, total,
 * or non-football kuota) must still fit the registered participants (409).
 */
function assertPenguranganKuota(before, after, participants) {
  if (isFootball(before) !== isFootball(after)) {
    // Type change (only allowed without participants): check everything.
    return assertKuotaCukup(after, participants);
  }
  const lama = hitungKuota(before, participants);
  const baru = hitungKuota(after, participants);
  // null = no limit (non-football) or no usable formation (football).
  const turun = (kuotaLama, kuotaBaru) => kuotaBaru !== null && (kuotaLama === null || kuotaBaru < kuotaLama);

  if (!isFootball(after)) {
    if (turun(lama.total, baru.total) && baru.terisi > baru.total) {
      throw conflictError(
        `Quota cannot be lower than the number of registered participants (${baru.terisi}).`,
      );
    }
    return baru;
  }
  if (baru.total === null) return baru;
  for (const pos of POSISI) {
    const p = baru.perPosisi[pos];
    if (turun(lama.perPosisi[pos].kuota, p.kuota) && p.terisi > p.kuota) {
      throw conflictError(
        `New formation/number of teams leaves ${p.kuota} place(s) for ${pos}, but ${p.terisi} participant(s) are registered at ${pos}.`,
      );
    }
  }
  if (turun(lama.total, baru.total) && baru.terisi > baru.total) {
    throw conflictError(
      `New formation/number of teams leaves ${baru.total} place(s), but ${baru.terisi} participant(s) are registered.`,
    );
  }
  return baru;
}

/**
 * Drafts are visible only with lihatEventDraft (admin, eo, keuangan); others
 * get the same 404 as a missing event.
 */
function isHiddenFor(viewer, event) {
  return Boolean(event) && event.status === STATUS.DRAFT && !bisa(viewer, KAP.LIHAT_EVENT_DRAFT);
}

function isUniqueViolation(err) {
  return Boolean(err && err.code === "P2002");
}

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

/** Locks the event row for the rest of the transaction, then loads it. */
async function lockEvent(tx, eventId) {
  // Tagged template: eventId is sent as a bind parameter ($1), never concatenated.
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
  const event = await tx.event.findUnique({ where: { id: eventId } });
  if (!event) {
    throw notFoundError("Event not found");
  }
  return event;
}

async function hasSavedTeams(tx, event) {
  if (!isFootball(event)) return false;
  const n = await tx.teamAssignment.count({ where: { eventId: event.id } });
  return n > 0;
}

async function loadParticipants(tx, eventId) {
  return tx.eventParticipant.findMany({
    where: { eventId },
    select: { id: true, playerId: true, posisiUntukEvent: true },
  });
}

/**
 * F4: 409 when attendance of the event is confirmed or the player already has
 * ledger rows for it. Lazy require: pointService depends on this module.
 */
async function assertTanpaPoinPeserta(tx, event, playerId) {
  const pointService = require("./pointService");
  await pointService.assertTanpaPoin(tx, event, playerId, pointService.MSG.PARTICIPANT_HAS_POINTS);
}

/**
 * Daftar tunggu (rencana 2026-12-22): fills free slots from the waiting list
 * in the same transaction (after lockEvent). Lazy require: daftarTungguService
 * depends on this module.
 */
async function isiDariDaftarTunggu(tx, event, now) {
  return require("./daftarTungguService").isiDariDaftarTunggu(tx, event, now);
}

/** Removes the player's waiting entry (same tx); true when one existed. */
async function hapusEntriDaftarTunggu(tx, eventId, playerId) {
  return require("./daftarTungguService").hapusEntriPemain(tx, eventId, playerId);
}

/** Removes the player's saved team assignment for this event (same tx). */
async function hapusPenugasanTim(tx, eventId, playerId) {
  await tx.teamAssignment.deleteMany({ where: { eventId, playerId } });
}

function requireLinkedPlayer(user) {
  const playerId = user && user.playerId;
  if (!Number.isInteger(playerId)) {
    throw validationError(MSG.NOT_LINKED);
  }
  return playerId;
}

/**
 * Runs fn in a transaction (TX_OPTIONS: maxWait/timeout; P2028 -> 503 via
 * toHttpError); P2002 (eventId+playerId unique) -> 409.
 */
async function inTransaction(prisma, fn) {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw conflictError(MSG.ALREADY_REGISTERED);
    }
    throw err;
  }
}

/**
 * POST /api/events/:id/registration. The player always comes from
 * user.playerId (req.user), never from the request body.
 */
async function registerSelf(user, eventIdParam, body = {}, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  // Unverified self-registered member -> 403 BELUM_TERVERIFIKASI, before any
  // DB work (fail-closed: only req.user.terverifikasi === true passes).
  // Admins adding a participant (adminAddParticipant) are not bound.
  assertTerverifikasi(user);
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const requested = body && typeof body === "object" ? body.posisi : undefined;

  return inTransaction(prisma, async (tx) => {
    const event = await lockEvent(tx, eventId);
    const player = await tx.player.findUnique({ where: { id: playerId } });
    if (!player) {
      throw notFoundError("Player not found");
    }
    if (!player.isActive) {
      throw validationError(MSG.PLAYER_INACTIVE);
    }
    const status = cekPendaftaranTerbuka(event, now, await hasSavedTeams(tx, event));
    if (!status.terbuka) {
      throw conflictError(status.alasan);
    }
    const participants = await loadParticipants(tx, eventId);
    if (participants.some((p) => p.playerId === playerId)) {
      throw conflictError(MSG.ALREADY_REGISTERED);
    }
    // Minimum points (Q3: all-time ledger total), read in the same tx after
    // lockEvent. Admins adding a participant are not bound by it (Q4).
    const minPoin = minPoinEvent(event);
    if (minPoin > 0) {
      const poin = await totalPoinPemain(tx, playerId);
      if (poin < minPoin) {
        throw conflictError(MSG.MIN_POIN_KURANG(minPoin, poin));
      }
    }
    const posisi = resolvePosisi(event, requested, player);
    assertKuotaTersedia(event, participants, posisi);
    // Daftar tunggu: never participant and waiting at once (same tx).
    const dariDaftarTunggu = await hapusEntriDaftarTunggu(tx, eventId, playerId);
    return tx.eventParticipant.create({
      data: { eventId, playerId, posisiUntukEvent: posisi, didaftarkanOleh: DIDAFTARKAN_OLEH.SELF, ...(dariDaftarTunggu ? { dariDaftarTunggu: true } : {}) },
      include: { player: true },
    });
  });
}

/** DELETE /api/events/:id/registration (own registration only). */
async function cancelSelf(user, eventIdParam, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  return inTransaction(prisma, async (tx) => {
    const event = await lockEvent(tx, eventId);
    const participant = await tx.eventParticipant.findUnique({
      where: { eventId_playerId: { eventId, playerId } },
    });
    if (!participant) {
      throw notFoundError(MSG.NOT_REGISTERED);
    }
    const status = cekPendaftaranTerbuka(event, now, await hasSavedTeams(tx, event));
    if (!status.terbuka) {
      throw conflictError(status.alasan);
    }
    // A14: read after lockEvent, so a concurrent "mark as paid" (same lock)
    // either commits first and is seen here, or runs after the row is gone.
    if (participant.sudahBayar === true) {
      throw conflictError(MSG.ALREADY_PAID);
    }
    await assertTanpaPoinPeserta(tx, event, playerId);
    await tx.eventParticipant.delete({ where: { id: participant.id } });
    // Normally a no-op (cancelling is refused once teams are saved); kept so a
    // former participant can never stay in the saved teams.
    await hapusPenugasanTim(tx, eventId, playerId);
    // Daftar tunggu (P1): the freed slot goes to the first in the queue.
    await isiDariDaftarTunggu(tx, event, now);
    return { success: true };
  });
}

/**
 * GET /api/events/:id/quota. Draft events: 404 for non-admins.
 * terdaftarSaya.sudahBayar is the caller's own payment status (A13); catatan
 * and the other participants' payment status are never returned.
 * minPoin (event requirement, null = not set), poinSaya (caller's own all-time
 * total) and memenuhiMinPoin (true when there is no requirement) - the last
 * two are null when the account has no linked player. terdaftarSaya.htmSaya
 * is the HTM for the caller's own registration position (htmUntukPeserta).
 */
async function getQuota(user, eventIdParam, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      participants: {
        select: { id: true, playerId: true, posisiUntukEvent: true, didaftarkanOleh: true, sudahBayar: true },
      },
      _count: { select: { assignments: true } },
    },
  });
  if (!event || isHiddenFor(user, event)) {
    throw notFoundError("Event not found");
  }
  const participants = event.participants || [];
  const hasAssignments = Boolean(event._count && event._count.assignments > 0);
  // Daftar tunggu: own entry (with urutan) and counts per queue, no names.
  const entriTunggu = await prisma.daftarTungguEvent.findMany({
    where: { eventId: event.id },
    select: { id: true, playerId: true, posisi: true, dibuatPada: true },
  });
  const tunggu = require("./daftarTungguService").ringkasanUntukQuota(user, event, entriTunggu);
  const playerId = user && user.playerId;
  const linked = Number.isInteger(playerId);
  const mine = linked ? participants.find((p) => p.playerId === playerId) : undefined;
  const minPoin = Number.isInteger(event.minPoin) ? event.minPoin : null;
  const poinSaya = linked ? await totalPoinPemain(prisma, playerId) : null;
  const syarat = minPoinEvent(event);

  return {
    eventId: event.id,
    jenis: event.jenis || JENIS.FOOTBALL,
    status: event.status,
    batasDaftar: event.batasDaftar !== undefined && event.batasDaftar !== null ? event.batasDaftar : event.tglEvent,
    kuota: hitungKuota(event, participants),
    statusPendaftaran: cekPendaftaranTerbuka(event, now, hasAssignments),
    minPoin,
    poinSaya,
    memenuhiMinPoin: linked ? syarat === 0 || poinSaya >= syarat : null,
    terdaftarSaya: mine
      ? {
          posisi: mine.posisiUntukEvent,
          didaftarkanOleh: mine.didaftarkanOleh,
          sudahBayar: mine.sudahBayar === true,
          htmSaya: htmUntukPeserta(event, mine.posisiUntukEvent),
        }
      : null,
    daftarTungguSaya: tunggu.daftarTungguSaya,
    daftarTunggu: tunggu.daftarTunggu,
  };
}

/**
 * Admin: add a participant. Not bound to the open/deadline rule nor to the
 * event's minPoin (Q4: the admin may make an exception), but bound to the
 * quota, and inactive players are refused.
 */
async function adminAddParticipant(eventIdParam, playerIdParam, posisiParam, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const playerId = parseIntId(playerIdParam, "Player not found");
  const prisma = getPrisma(deps);

  return inTransaction(prisma, async (tx) => {
    const event = await lockEvent(tx, eventId);
    const player = await tx.player.findUnique({ where: { id: playerId } });
    if (!player) {
      throw notFoundError("Player not found");
    }
    const existing = await tx.eventParticipant.findUnique({
      where: { eventId_playerId: { eventId, playerId } },
    });
    if (existing) {
      throw conflictError(MSG.ALREADY_PARTICIPANT);
    }
    if (!player.isActive) {
      throw validationError(MSG.PLAYER_INACTIVE);
    }
    const posisi = resolvePosisi(event, posisiParam, player);
    const participants = await loadParticipants(tx, eventId);
    assertKuotaTersedia(event, participants, posisi);
    // Daftar tunggu: a waiting player added by the admin leaves the queue
    // (same tx) and is marked dariDaftarTunggu.
    const dariDaftarTunggu = await hapusEntriDaftarTunggu(tx, eventId, playerId);
    return tx.eventParticipant.create({
      data: { eventId, playerId, posisiUntukEvent: posisi, didaftarkanOleh: DIDAFTARKAN_OLEH.ADMIN, ...(dariDaftarTunggu ? { dariDaftarTunggu: true } : {}) },
      include: { player: true },
    });
  });
}

/** Admin: move a participant of :eventId to another position (quota-checked). */
async function adminUpdateParticipant(eventIdParam, participantIdParam, posisi, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const participantId = parseIntId(participantIdParam, "Participant not found");
  const prisma = getPrisma(deps);

  return inTransaction(prisma, async (tx) => {
    const event = await lockEvent(tx, eventId);
    const participant = await tx.eventParticipant.findUnique({ where: { id: participantId } });
    if (!participant || participant.eventId !== eventId) {
      throw notFoundError("Participant not found");
    }
    if (!isFootball(event)) {
      throw validationError(MSG.POSITION_NON_FOOTBALL);
    }
    if (typeof posisi !== "string" || !POSISI.includes(posisi)) {
      throw validationError(MSG.INVALID_POSITION);
    }
    if (posisi !== participant.posisiUntukEvent) {
      if (await hasSavedTeams(tx, event)) {
        throw conflictError(MSG.POSITION_TEAMS_SAVED);
      }
      // Keuangan (reviewer F1): a paid participant's position sets its HTM
      // (HTM GK); not while the rekap is posted. Lazy require (cycle).
      if (participant.sudahBayar === true) {
        await require("./keuanganService").assertTidakAdaPostingAktif(tx, eventId);
      }
      const others = (await loadParticipants(tx, eventId)).filter((p) => p.id !== participantId);
      assertKuotaTersedia(event, others, posisi);
    }
    const updated = await tx.eventParticipant.update({
      where: { id: participantId },
      data: { posisiUntukEvent: posisi },
      include: { player: true },
    });
    // Daftar tunggu (P1): the old position may now have a free slot.
    if (posisi !== participant.posisiUntukEvent) {
      await isiDariDaftarTunggu(tx, event, nowOf(deps));
    }
    return updated;
  });
}

/**
 * Admin: remove a participant; it must belong to :eventId.
 * F4: refused (409) when the participant has ledger rows for this event. On a
 * confirmed event it is also refused when the participant is marked present
 * (hadir true); an unmarked/absent participant without ledger rows (e.g. added
 * by mistake after confirmation) may be removed. Runs with the event row
 * locked so it cannot interleave with an attendance confirmation.
 * F5b (A14): refused (409) when the event has matches or the player is MOTM.
 * Keuangan: refused (409) for a paid participant while the rekap is posted.
 */
async function adminRemoveParticipant(eventIdParam, participantIdParam, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Participant not found");
  const participantId = parseIntId(participantIdParam, "Participant not found");
  const prisma = getPrisma(deps);

  return prisma.$transaction(async (tx) => {
    // Lock first, then read: a concurrent save-teams (same lock) either sees
    // the participant gone, or its assignment is removed below.
    let event;
    try {
      event = await lockEvent(tx, eventId);
    } catch (err) {
      if (err && err.status === 404) throw notFoundError("Participant not found");
      throw err;
    }
    const participant = await tx.eventParticipant.findUnique({ where: { id: participantId } });
    if (!participant || participant.eventId !== eventId) {
      throw notFoundError("Participant not found");
    }
    // Lazy require: pointService depends on this module.
    await require("./pointService").assertBolehHapusPeserta(tx, event, participant);
    // Keuangan (reviewer F1): a paid participant counts in the posted HTM.
    if (participant.sudahBayar === true) {
      await require("./keuanganService").assertTidakAdaPostingAktif(tx, eventId);
    }
    // F5b (A14): not once the event has matches or the player is its MOTM.
    // Lazy require: pertandinganService depends on this module.
    await require("./pertandinganService").assertBolehHapusPesertaPertandingan(tx, eventId, participant.playerId);
    try {
      await tx.eventParticipant.delete({ where: { id: participantId } });
    } catch (err) {
      if (err && err.code === "P2025") {
        throw notFoundError("Participant not found");
      }
      throw err;
    }
    await hapusPenugasanTim(tx, eventId, participant.playerId);
    // Daftar tunggu (P1): no-op once teams are saved, closed/completed or
    // past the registration deadline.
    await isiDariDaftarTunggu(tx, event, nowOf(deps));
    return { success: true };
  }, TX_OPTIONS);
}

module.exports = {
  POSISI,
  JENIS,
  VALID_JENIS,
  STATUS,
  VALID_STATUS,
  DIDAFTARKAN_OLEH,
  MSG,
  isFootball,
  footballLayout,
  hitungKuota,
  cekPendaftaranTerbuka,
  resolvePosisi,
  assertKuotaTersedia,
  assertKuotaCukup,
  assertPenguranganKuota,
  isHiddenFor,
  lockEvent,
  hasSavedTeams,
  minPoinEvent,
  TX_OPTIONS,
  registerSelf,
  cancelSelf,
  getQuota,
  adminAddParticipant,
  adminUpdateParticipant,
  adminRemoveParticipant,
};
