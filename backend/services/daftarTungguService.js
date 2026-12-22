/**
 * Daftar tunggu event (rencana 2026-12-22-cari-pemain-dan-daftar-tunggu.md, Bagian B).
 *
 * Rules:
 * - A player may join the waiting list only when the requested position
 *   (football) or the event (non-football) is FULL; with a free slot the
 *   server refuses (409) and asks for a normal registration.
 * - Member (self): same conditions as registering (verified account,
 *   registration open before the deadline, teams not saved, minimum points).
 *   Admin: not bound by the deadline / minimum points (like adding a
 *   participant).
 * - A player is never both a participant and on the waiting list of the same
 *   event.
 * - Auto promotion (P1, isiDariDaftarTunggu): whenever a slot opens before the
 *   teams are saved and before the registration deadline (batasDaftar ??
 *   tglEvent), and the event is not closed/completed, the first entry
 *   of that position's queue becomes a participant in the same transaction,
 *   after lockEvent. Inactive players are skipped and removed. Minimum points
 *   are not checked again.
 * - After teams are saved (or closed/completed) only the admin promotes
 *   manually (jadikanPeserta), still bound by the quota.
 * - A participant row that replaced a waiting entry has dariDaftarTunggu = true.
 *
 * Queue order: dibuatPada, then id. One queue per posisi (football) or one per
 * event (non-football). The waiting list lives in its own table, so quota,
 * drawing, attendance, points, payment and keuangan never see it.
 *
 * Pure helpers (susunAntrean, adaSlot, pilihYangNaik, ...) need no database.
 * DB functions take `deps = { prisma, now }` for tests.
 */

const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { assertTerverifikasi } = require("./statusAkun");
const reg = require("./registrationService");

const { POSISI, STATUS, DIDAFTARKAN_OLEH, isFootball, hitungKuota, isHiddenFor } = reg;

const MSG = Object.freeze({
  MASIH_ADA_SLOT: "Masih ada slot untuk posisi ini; silakan daftar biasa.",
  MASIH_ADA_SLOT_EVENT: "Masih ada slot di event ini; silakan daftar biasa.",
  SUDAH_PESERTA: "Pemain sudah menjadi peserta event ini.",
  SUDAH_PESERTA_SAYA: "Anda sudah terdaftar sebagai peserta event ini.",
  SUDAH_DI_DAFTAR_TUNGGU: "Pemain sudah ada di daftar tunggu event ini.",
  SUDAH_DI_DAFTAR_TUNGGU_SAYA: "Anda sudah ada di daftar tunggu event ini.",
  TIDAK_DI_DAFTAR_TUNGGU: "Anda tidak ada di daftar tunggu event ini.",
  ENTRI_TIDAK_ADA: "Entri daftar tunggu tidak ditemukan.",
  TIDAK_ADA_SLOT: "Tidak ada slot kosong untuk posisi ini.",
  TIDAK_ADA_SLOT_EVENT: "Tidak ada slot kosong di event ini.",
});

const URUTAN_POSISI = Object.freeze({ GK: 0, DEF: 1, MID: 2, FW: 3 });

const ENTRI_SELECT = Object.freeze({
  id: true,
  eventId: true,
  playerId: true,
  posisi: true,
  didaftarkanOleh: true,
  dibuatPada: true,
  player: { select: { id: true, nama: true } },
});

// ---------------------------------------------------------------------------
// Pure
// ---------------------------------------------------------------------------

function waktu(value) {
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Pure. Queue order: dibuatPada, then id. */
function bandingAntrean(a, b) {
  return waktu(a.dibuatPada) - waktu(b.dibuatPada) || a.id - b.id;
}

/** Pure. Queue key of an entry: posisi (football) or one queue (non-football). */
function kunciAntrean(event, entri) {
  return isFootball(event) ? entri.posisi ?? null : null;
}

/**
 * Pure. Entries in queue order, each with `urutan` (1-based, per queue).
 * @returns {Array<object>} copies of the entries with urutan
 */
function susunAntrean(event, entries = []) {
  const counter = new Map();
  return [...(entries || [])].sort(bandingAntrean).map((e) => {
    const key = kunciAntrean(event, e);
    const urutan = (counter.get(key) || 0) + 1;
    counter.set(key, urutan);
    return { ...e, urutan };
  });
}

/** Pure. API shape of an entry (urutan already computed). No noHp. */
function formatEntri(e) {
  return {
    id: e.id,
    urutan: e.urutan,
    posisi: e.posisi ?? null,
    player: e.player ? { id: e.player.id, nama: e.player.nama } : { id: e.playerId, nama: null },
    didaftarkanOleh: e.didaftarkanOleh,
    dibuatPada: e.dibuatPada,
  };
}

/** Pure. Sort for GET: posisi (GK, DEF, MID, FW, null last), then urutan. */
function bandingTampilan(a, b) {
  const pa = a.posisi in URUTAN_POSISI ? URUTAN_POSISI[a.posisi] : 9;
  const pb = b.posisi in URUTAN_POSISI ? URUTAN_POSISI[b.posisi] : 9;
  return pa - pb || a.urutan - b.urutan || a.id - b.id;
}

/**
 * Pure. Whether one more participant fits at `posisi`.
 * Football: usable formation, total and position have room. Non-football:
 * kuota null (no limit) or room left.
 */
function adaSlot(event, participants, posisi) {
  const k = hitungKuota(event, participants);
  if (!isFootball(event)) {
    return k.total === null || k.sisa > 0;
  }
  if (k.total === null || k.sisa <= 0) return false;
  return Boolean(k.perPosisi[posisi]) && k.perPosisi[posisi].sisa > 0;
}

/** Pure. { total, perPosisi: {GK,DEF,MID,FW} | null } for /quota. */
function ringkasDaftarTunggu(event, entries = []) {
  const list = entries || [];
  if (!isFootball(event)) return { total: list.length, perPosisi: null };
  const perPosisi = {};
  for (const pos of POSISI) perPosisi[pos] = list.filter((e) => e.posisi === pos).length;
  return { total: list.length, perPosisi };
}

/**
 * Pure. Decides auto promotion. Walks the entries in queue order; an entry
 * whose queue has a free slot is promoted (or, when its player is inactive or
 * already a participant, removed and skipped). Promotions are counted in
 * before the next entry is checked.
 * @param {Array<{id, playerId, posisi, player?: {isActive}}>} entries
 * @returns {{naik: Array<{entri, posisi}>, hapus: Array<entri>}}
 */
function pilihYangNaik(event, participants = [], entries = []) {
  const peserta = [...(participants || [])];
  const naik = [];
  const hapus = [];
  for (const entri of [...(entries || [])].sort(bandingAntrean)) {
    const posisi = isFootball(event) ? entri.posisi ?? null : null;
    if (isFootball(event) && !POSISI.includes(posisi)) continue;
    if (!adaSlot(event, peserta, posisi)) continue;
    const aktif = Boolean(entri.player) && entri.player.isActive === true;
    if (!aktif || peserta.some((p) => p.playerId === entri.playerId)) {
      hapus.push(entri);
      continue;
    }
    naik.push({ entri, posisi });
    peserta.push({ id: -entri.id, playerId: entri.playerId, posisiUntukEvent: posisi });
  }
  return { naik, hapus };
}

/**
 * Pure. Whether auto promotion may run for this event state: not when the
 * event is closed/completed, teams are saved, or the registration deadline
 * (batasDaftar ?? tglEvent) has passed (now >= deadline; an unusable date
 * counts as passed). After that only the admin promotes (jadikanPeserta).
 */
function bolehNaikOtomatis(event, teamsSaved, now = new Date()) {
  if (!event) return false;
  if (event.status === STATUS.CLOSED || event.status === STATUS.COMPLETED) return false;
  const batas = event.batasDaftar !== null && event.batasDaftar !== undefined ? event.batasDaftar : event.tglEvent;
  const batasTime = batas instanceof Date ? batas.getTime() : new Date(batas).getTime();
  const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (batas === null || batas === undefined || Number.isNaN(batasTime) || Number.isNaN(nowTime) || !(nowTime < batasTime)) {
    return false;
  }
  return !teamsSaved;
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

function parseIntId(id, message) {
  const n = typeof id === "number" ? id : Number.parseInt(id, 10);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) {
    throw notFoundError(message);
  }
  return n;
}

function requireLinkedPlayer(user) {
  const playerId = user && user.playerId;
  if (!Number.isInteger(playerId)) {
    throw validationError(reg.MSG.NOT_LINKED);
  }
  return playerId;
}

/** Transaction; P2002 (eventId+playerId unique) -> 409 `pesanDuplikat`. */
async function dalamTransaksi(prisma, fn, pesanDuplikat) {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    if (err && err.code === "P2002") throw conflictError(pesanDuplikat);
    throw err;
  }
}

async function muatPeserta(tx, eventId) {
  return tx.eventParticipant.findMany({
    where: { eventId },
    select: { id: true, playerId: true, posisiUntukEvent: true },
  });
}

async function muatEntri(client, eventId) {
  return client.daftarTungguEvent.findMany({
    where: { eventId },
    select: ENTRI_SELECT,
    orderBy: [{ dibuatPada: "asc" }, { id: "asc" }],
  });
}

/** Entry with its urutan (re-reads the event's queue). */
async function entriDenganUrutan(client, event, entriId) {
  const list = susunAntrean(event, await muatEntri(client, event.id));
  const e = list.find((x) => x.id === entriId);
  return e ? formatEntri(e) : null;
}

/**
 * Core of auto promotion (P1). Must run inside the transaction that holds
 * lockEvent(event.id). Does nothing when teams are saved, the event is
 * closed/completed, or the registration deadline has passed at `now`.
 * Returns the created participant rows.
 */
async function isiDariDaftarTunggu(tx, event, now = new Date()) {
  if (!bolehNaikOtomatis(event, false, now)) return [];
  const entries = await tx.daftarTungguEvent.findMany({
    where: { eventId: event.id },
    select: {
      id: true,
      playerId: true,
      posisi: true,
      didaftarkanOleh: true,
      dibuatPada: true,
      player: { select: { id: true, isActive: true } },
    },
    orderBy: [{ dibuatPada: "asc" }, { id: "asc" }],
  });
  if (!entries || entries.length === 0) return [];
  if (!bolehNaikOtomatis(event, await reg.hasSavedTeams(tx, event), now)) return [];
  const participants = await muatPeserta(tx, event.id);
  const { naik, hapus } = pilihYangNaik(event, participants, entries);
  for (const entri of hapus) {
    await tx.daftarTungguEvent.delete({ where: { id: entri.id } });
  }
  const dibuat = [];
  for (const { entri, posisi } of naik) {
    await tx.daftarTungguEvent.delete({ where: { id: entri.id } });
    dibuat.push(
      await tx.eventParticipant.create({
        data: {
          eventId: event.id,
          playerId: entri.playerId,
          posisiUntukEvent: posisi,
          didaftarkanOleh: entri.didaftarkanOleh === DIDAFTARKAN_OLEH.SELF ? DIDAFTARKAN_OLEH.SELF : DIDAFTARKAN_OLEH.ADMIN,
          dariDaftarTunggu: true,
        },
      }),
    );
  }
  return dibuat;
}

/**
 * Removes the player's waiting entry (when a participant row is created for
 * them by another path, same tx). Returns true when an entry existed.
 */
async function hapusEntriPemain(tx, eventId, playerId) {
  const r = await tx.daftarTungguEvent.deleteMany({ where: { eventId, playerId } });
  return Boolean(r && r.count > 0);
}

/** Shared checks for joining: player, not participant, not waiting, queue full. */
async function siapkanMasuk(tx, event, playerId, requested, { self }) {
  const player = await tx.player.findUnique({ where: { id: playerId } });
  if (!player) throw notFoundError("Player not found");
  if (!player.isActive) throw validationError(reg.MSG.PLAYER_INACTIVE);
  const participants = await muatPeserta(tx, event.id);
  if (participants.some((p) => p.playerId === playerId)) {
    throw conflictError(self ? MSG.SUDAH_PESERTA_SAYA : MSG.SUDAH_PESERTA);
  }
  const ada = await tx.daftarTungguEvent.findUnique({
    where: { eventId_playerId: { eventId: event.id, playerId } },
  });
  if (ada) throw conflictError(self ? MSG.SUDAH_DI_DAFTAR_TUNGGU_SAYA : MSG.SUDAH_DI_DAFTAR_TUNGGU);
  return { player, participants };
}

function assertPenuh(event, participants, posisi) {
  if (isFootball(event) && hitungKuota(event, participants).total === null) {
    throw validationError(reg.MSG.NO_FORMATION);
  }
  if (adaSlot(event, participants, posisi)) {
    throw conflictError(isFootball(event) ? MSG.MASIH_ADA_SLOT : MSG.MASIH_ADA_SLOT_EVENT);
  }
}

/** POST /api/events/:id/daftar-tunggu (member, own player only). */
async function masukSendiri(user, eventIdParam, body = {}, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  assertTerverifikasi(user);
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const requested = body && typeof body === "object" ? body.posisi : undefined;

  return dalamTransaksi(
    prisma,
    async (tx) => {
      const event = await reg.lockEvent(tx, eventId);
      // Drafts are hidden from non-admins: same 404 as a missing event.
      if (isHiddenFor(user, event)) throw notFoundError("Event not found");
      const status = reg.cekPendaftaranTerbuka(event, now, await reg.hasSavedTeams(tx, event));
      if (!status.terbuka) throw conflictError(status.alasan);
      const { player, participants } = await siapkanMasuk(tx, event, playerId, requested, { self: true });
      const minPoin = reg.minPoinEvent(event);
      if (minPoin > 0) {
        const poin = await require("./pointService").totalPoinPemain(tx, playerId);
        if (poin < minPoin) throw conflictError(reg.MSG.MIN_POIN_KURANG(minPoin, poin));
      }
      const posisi = reg.resolvePosisi(event, requested, player);
      assertPenuh(event, participants, posisi);
      const row = await tx.daftarTungguEvent.create({
        data: { eventId, playerId, posisi, didaftarkanOleh: DIDAFTARKAN_OLEH.SELF },
        select: { id: true },
      });
      return entriDenganUrutan(tx, event, row.id);
    },
    MSG.SUDAH_DI_DAFTAR_TUNGGU_SAYA,
  );
}

/** DELETE /api/events/:id/daftar-tunggu (member, own entry; any time). */
async function keluarSendiri(user, eventIdParam, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);

  return prisma.$transaction(async (tx) => {
    const event = await reg.lockEvent(tx, eventId);
    if (isHiddenFor(user, event)) throw notFoundError("Event not found");
    const removed = await hapusEntriPemain(tx, eventId, playerId);
    if (!removed) throw notFoundError(MSG.TIDAK_DI_DAFTAR_TUNGGU);
    return { success: true };
  }, TX_OPTIONS);
}

/** POST /api/events/:id/daftar-tunggu/admin body { playerId, posisi? }. */
async function masukOlehAdmin(eventIdParam, body = {}, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const input = body && typeof body === "object" ? body : {};
  const playerId = parseIntId(input.playerId, "Player not found");
  const prisma = getPrisma(deps);

  return dalamTransaksi(
    prisma,
    async (tx) => {
      const event = await reg.lockEvent(tx, eventId);
      const { player, participants } = await siapkanMasuk(tx, event, playerId, input.posisi, { self: false });
      const posisi = reg.resolvePosisi(event, input.posisi, player);
      assertPenuh(event, participants, posisi);
      const row = await tx.daftarTungguEvent.create({
        data: { eventId, playerId, posisi, didaftarkanOleh: DIDAFTARKAN_OLEH.ADMIN },
        select: { id: true },
      });
      return entriDenganUrutan(tx, event, row.id);
    },
    MSG.SUDAH_DI_DAFTAR_TUNGGU,
  );
}

async function muatEntriEvent(tx, eventId, entriIdParam) {
  const entriId = parseIntId(entriIdParam, MSG.ENTRI_TIDAK_ADA);
  const entri = await tx.daftarTungguEvent.findUnique({ where: { id: entriId } });
  if (!entri || entri.eventId !== eventId) throw notFoundError(MSG.ENTRI_TIDAK_ADA);
  return entri;
}

/** DELETE /api/events/:id/daftar-tunggu/:entriId (admin). */
async function hapusOlehAdmin(eventIdParam, entriIdParam, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);

  return prisma.$transaction(async (tx) => {
    await reg.lockEvent(tx, eventId);
    const entri = await muatEntriEvent(tx, eventId, entriIdParam);
    await tx.daftarTungguEvent.delete({ where: { id: entri.id } });
    return { success: true };
  }, TX_OPTIONS);
}

/**
 * POST /api/events/:id/daftar-tunggu/:entriId/jadikan-peserta (admin).
 * Manual promotion: also after teams are saved / closed, but never over the
 * quota (409). Inactive player -> 400.
 */
async function jadikanPeserta(eventIdParam, entriIdParam, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);

  return dalamTransaksi(
    prisma,
    async (tx) => {
      const event = await reg.lockEvent(tx, eventId);
      const entri = await muatEntriEvent(tx, eventId, entriIdParam);
      const player = await tx.player.findUnique({ where: { id: entri.playerId } });
      if (!player) throw notFoundError("Player not found");
      if (!player.isActive) throw validationError(reg.MSG.PLAYER_INACTIVE);
      const participants = await muatPeserta(tx, eventId);
      if (participants.some((p) => p.playerId === entri.playerId)) {
        throw conflictError(MSG.SUDAH_PESERTA);
      }
      const posisi = isFootball(event) ? entri.posisi : null;
      if (isFootball(event) && !POSISI.includes(posisi)) throw validationError(reg.MSG.INVALID_POSITION);
      if (isFootball(event) && hitungKuota(event, participants).total === null) {
        throw validationError(reg.MSG.NO_FORMATION);
      }
      if (!adaSlot(event, participants, posisi)) {
        throw conflictError(isFootball(event) ? MSG.TIDAK_ADA_SLOT : MSG.TIDAK_ADA_SLOT_EVENT);
      }
      await tx.daftarTungguEvent.delete({ where: { id: entri.id } });
      return tx.eventParticipant.create({
        data: {
          eventId,
          playerId: entri.playerId,
          posisiUntukEvent: posisi,
          didaftarkanOleh: entri.didaftarkanOleh === DIDAFTARKAN_OLEH.SELF ? DIDAFTARKAN_OLEH.SELF : DIDAFTARKAN_OLEH.ADMIN,
          dariDaftarTunggu: true,
        },
        include: { player: true },
      });
    },
    reg.MSG.ALREADY_PARTICIPANT,
  );
}

/** GET /api/events/:id/daftar-tunggu (member + admin; draft 404 for members). */
async function getDaftarTunggu(user, eventIdParam, deps = {}) {
  const eventId = parseIntId(eventIdParam, "Event not found");
  const prisma = getPrisma(deps);
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || isHiddenFor(user, event)) throw notFoundError("Event not found");
  const list = susunAntrean(event, await muatEntri(prisma, eventId));
  return list.map(formatEntri).sort(bandingTampilan);
}

/**
 * /quota additions for `user`: { daftarTungguSaya, daftarTunggu }.
 * entries: { id, playerId, posisi, dibuatPada } of the event.
 */
function ringkasanUntukQuota(user, event, entries = []) {
  const playerId = user && user.playerId;
  const list = susunAntrean(event, entries);
  const mine = Number.isInteger(playerId) ? list.find((e) => e.playerId === playerId) : undefined;
  return {
    daftarTungguSaya: mine ? { id: mine.id, posisi: mine.posisi ?? null, urutan: mine.urutan } : null,
    daftarTunggu: ringkasDaftarTunggu(event, list),
  };
}

/**
 * /me/profile addition: the player's waiting entries for events not past and
 * not draft: [{ eventId, judul, tglEvent, status, posisi, urutan }], soonest first.
 */
async function daftarTungguPemain(client, playerId, now = new Date()) {
  const mine = await client.daftarTungguEvent.findMany({
    where: { playerId, event: { status: { not: STATUS.DRAFT }, tglEvent: { gte: now } } },
    select: {
      id: true,
      eventId: true,
      event: { select: { id: true, judul: true, tglEvent: true, status: true, jenis: true } },
    },
  });
  if (!mine || mine.length === 0) return [];
  const eventIds = [...new Set(mine.map((m) => m.eventId))];
  const semua = await client.daftarTungguEvent.findMany({
    where: { eventId: { in: eventIds } },
    select: { id: true, eventId: true, playerId: true, posisi: true, dibuatPada: true },
  });
  const out = [];
  for (const m of mine) {
    if (!m.event) continue;
    const antrean = susunAntrean(
      m.event,
      (semua || []).filter((e) => e.eventId === m.eventId),
    );
    const e = antrean.find((x) => x.id === m.id);
    if (!e) continue;
    out.push({
      eventId: m.event.id,
      judul: m.event.judul,
      tglEvent: m.event.tglEvent,
      status: m.event.status,
      posisi: e.posisi ?? null,
      urutan: e.urutan,
    });
  }
  return out.sort((a, b) => waktu(a.tglEvent) - waktu(b.tglEvent) || a.eventId - b.eventId);
}

module.exports = {
  MSG,
  susunAntrean,
  formatEntri,
  bandingTampilan,
  adaSlot,
  ringkasDaftarTunggu,
  pilihYangNaik,
  bolehNaikOtomatis,
  ringkasanUntukQuota,
  isiDariDaftarTunggu,
  hapusEntriPemain,
  masukSendiri,
  keluarSendiri,
  masukOlehAdmin,
  hapusOlehAdmin,
  jadikanPeserta,
  getDaftarTunggu,
  daftarTungguPemain,
};
