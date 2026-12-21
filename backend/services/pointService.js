/**
 * Point Service (F4)
 * Attendance (kehadiran), the point ledger (point_transactions) and the
 * leaderboard.
 *
 * Owner decisions (F4):
 * - Points are given only after the admin confirms attendance of an event
 *   (events.kehadiran_dikonfirmasi_pada), not on registration and not by the
 *   event status (since F5a save-teams moves draft/open to 'closed' and
 *   leaves closed/completed unchanged).
 * - Leaderboard is visible to every logged-in user; periods: all time or one
 *   calendar year.
 * - Old events (nilaiPoin 0) may get a nilaiPoin and be confirmed one by one;
 *   there is no bulk/retroactive script.
 * - No manual bonus/penalty in F4, but the ledger already has jenis 'manual'.
 *
 * Ledger model: a player's total is SUM(poin); nothing is cached. Attendance
 * points are written by reconciliation: for every participant of a confirmed
 * event, target = (hadir === true ? nilaiPoin : 0) and
 * delta = target - SUM(poin of jenis 'kehadiran' for that event + player).
 * A row is written only when delta != 0, so repeating a call writes nothing,
 * a corrected hadir writes a negative row, and a changed nilaiPoin writes the
 * difference. Reconciliation always runs inside a transaction that holds the
 * event row lock (lockEvent), so two admins cannot double-count.
 *
 * Pure helpers need no database. DB functions take `deps = { prisma, now }`.
 */

const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { STATUS, lockEvent } = require("./registrationService");
const { FILTER_PEMAIN_TERVERIFIKASI } = require("./statusAkun");

const JENIS_TRANSAKSI = Object.freeze({ KEHADIRAN: "kehadiran", MANUAL: "manual" });
const PERIODE = Object.freeze({ SEMUA: "semua", TAHUN: "tahun" });
const VALID_PERIODE = Object.freeze([PERIODE.SEMUA, PERIODE.TAHUN]);
// Statuses in which attendance can be marked / confirmed.
const STATUS_KEHADIRAN = Object.freeze([STATUS.CLOSED, STATUS.COMPLETED]);
// Year boundaries follow the community's time zone (WIB, UTC+7), so a 06:00
// WIB match on 1 January counts for the new year.
const ZONA_WAKTU = "+07:00";
const MIN_TAHUN = 2000;
const MAX_TAHUN = 2100;
const MAX_KEHADIRAN_PER_REQUEST = 500;

const ALASAN = Object.freeze({
  KEHADIRAN: "Poin kehadiran event",
  KOREKSI: "Koreksi poin kehadiran",
});

const MSG = Object.freeze({
  EVENT_NOT_FOUND: "Event not found",
  PARTICIPANT_NOT_FOUND: "Participant not found",
  STATUS_NOT_ALLOWED: "Attendance can only be recorded for events with status closed or completed.",
  NOT_STARTED: "Attendance can only be recorded on or after the event date.",
  BODY_INVALID: "kehadiran must be a non-empty list of { participantId, hadir }.",
  TOO_MANY: `kehadiran may contain at most ${MAX_KEHADIRAN_PER_REQUEST} items.`,
  ITEM_INVALID: "Each kehadiran item needs an integer participantId and hadir true or false.",
  DUPLICATE: "Each participantId may appear only once.",
  PERIODE_INVALID: `periode must be one of: ${VALID_PERIODE.join(", ")}`,
  TAHUN_INVALID: `tahun must be a year between ${MIN_TAHUN} and ${MAX_TAHUN}`,
  TAHUN_WITHOUT_PERIODE: "tahun can only be used with periode=tahun",
  EVENT_HAS_POINTS: "Attendance for this event has been confirmed or points were given; it cannot be deleted.",
  PARTICIPANT_HAS_POINTS:
    "Attendance for this event has been confirmed or the participant has points from it; the participant cannot be removed.",
  STATUS_AFTER_CONFIRM: "Attendance for this event has been confirmed; status can only be closed or completed.",
  TGL_AFTER_CONFIRM: "Attendance for this event has been confirmed; the event date (tglEvent) cannot be changed.",
  CONFIRM_NO_PARTICIPANTS: "Cannot confirm attendance for an event without participants.",
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function toTime(value) {
  if (value === null || value === undefined) return NaN;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function sudahDikonfirmasi(event) {
  return Boolean(event && event.kehadiranDikonfirmasiPada);
}

/**
 * Pure. Whether attendance can be marked / confirmed now: status closed or
 * completed and the event date has arrived. Football and non-football alike.
 * @returns {{boleh: true} | {boleh: false, alasan: string}}
 */
function cekBolehTandaiKehadiran(event, now = new Date()) {
  if (!event || !STATUS_KEHADIRAN.includes(event.status)) {
    return { boleh: false, alasan: MSG.STATUS_NOT_ALLOWED };
  }
  const tgl = toTime(event.tglEvent);
  const nowTime = toTime(now);
  if (Number.isNaN(tgl) || Number.isNaN(nowTime) || tgl > nowTime) {
    return { boleh: false, alasan: MSG.NOT_STARTED };
  }
  return { boleh: true };
}

/** Pure. Target attendance points of one participant. */
function targetPoin(participant, event) {
  const nilai = Number.isInteger(event && event.nilaiPoin) ? event.nilaiPoin : 0;
  return participant && participant.hadir === true ? nilai : 0;
}

/**
 * Pure. Attendance-point changes needed for a confirmed event.
 * @param {object} event needs nilaiPoin
 * @param {Array<{playerId:number, hadir:boolean|null}>} participants
 * @param {Map<number, number>} saldo SUM(poin) of jenis 'kehadiran' per playerId for this event
 * @returns {Array<{playerId:number, delta:number, sebelum:number, target:number}>}
 *   only entries with delta != 0, ordered by playerId. Players that have
 *   points but are no longer participants get target 0.
 */
function hitungDeltaKehadiran(event, participants = [], saldo = new Map()) {
  const target = new Map();
  for (const p of participants || []) {
    if (p && Number.isInteger(p.playerId)) target.set(p.playerId, targetPoin(p, event));
  }
  for (const playerId of saldo.keys()) {
    if (!target.has(playerId)) target.set(playerId, 0);
  }
  const hasil = [];
  for (const [playerId, t] of target) {
    const sebelum = saldo.get(playerId) || 0;
    const delta = t - sebelum;
    if (delta !== 0) hasil.push({ playerId, delta, sebelum, target: t });
  }
  return hasil.sort((a, b) => a.playerId - b.playerId);
}

/** Pure. groupBy rows ({ [key], _sum: { poin } }) -> Map(key -> sum). */
function petaSaldo(rows, key = "playerId") {
  const map = new Map();
  for (const r of rows || []) {
    if (!r) continue;
    const sum = (r._sum && r._sum.poin) || 0;
    map.set(r[key], (map.get(r[key]) || 0) + sum);
  }
  return map;
}

/** Pure. groupBy rows ({ playerId, _count: { _all } }) -> Map(playerId -> count). */
function petaJumlah(rows) {
  const map = new Map();
  for (const r of rows || []) {
    if (!r) continue;
    const c = r._count;
    const n = typeof c === "number" ? c : (c && (c._all ?? c.id)) || 0;
    map.set(r.playerId, (map.get(r.playerId) || 0) + n);
  }
  return map;
}

/**
 * Pure. Validates the PUT /attendance body.
 * @returns {Array<{participantId:number, hadir:boolean}>}
 */
function parseKehadiranBody(body) {
  const list = body && typeof body === "object" ? body.kehadiran : undefined;
  if (!Array.isArray(list) || list.length === 0) {
    throw validationError(MSG.BODY_INVALID);
  }
  if (list.length > MAX_KEHADIRAN_PER_REQUEST) {
    throw validationError(MSG.TOO_MANY);
  }
  const seen = new Set();
  return list.map((item) => {
    const participantId = item && item.participantId;
    const hadir = item && item.hadir;
    if (!Number.isInteger(participantId) || participantId < 1 || typeof hadir !== "boolean") {
      throw validationError(MSG.ITEM_INVALID);
    }
    if (seen.has(participantId)) {
      throw validationError(MSG.DUPLICATE);
    }
    seen.add(participantId);
    return { participantId, hadir };
  });
}

/**
 * Pure. Groups the attendance items whose hadir actually changes by the new
 * hadir value. Items equal to the stored value are left out.
 * @param {Array<{participantId:number, hadir:boolean}>} items
 * @param {Map<number, {hadir:boolean|null}>} byId stored rows by participant id
 * @returns {Array<[boolean, number[]]>} at most two entries ([true, ids], [false, ids]), ids ascending
 */
function kelompokkanPerubahanKehadiran(items = [], byId = new Map()) {
  const groups = new Map([
    [true, []],
    [false, []],
  ]);
  for (const item of items || []) {
    const row = byId.get(item.participantId);
    if (!row || row.hadir === item.hadir) continue;
    groups.get(item.hadir).push(item.participantId);
  }
  return [...groups]
    .filter(([, ids]) => ids.length > 0)
    .map(([hadir, ids]) => [hadir, ids.sort((a, b) => a - b)]);
}

/**
 * Pure. Validates the leaderboard query.
 * periode: 'semua' (default) | 'tahun'. tahun: YYYY, only with periode=tahun;
 * defaults to the current year (WIB) when missing.
 * @returns {{periode:string, tahun:number|null}}
 */
function parseLeaderboardQuery(query = {}, now = new Date()) {
  const q = query && typeof query === "object" ? query : {};
  let periode = q.periode;
  if (periode === undefined || periode === "") periode = PERIODE.SEMUA;
  if (typeof periode !== "string" || !VALID_PERIODE.includes(periode)) {
    throw validationError(MSG.PERIODE_INVALID);
  }
  const raw = q.tahun;
  const hasTahun = raw !== undefined && raw !== "";
  if (periode === PERIODE.SEMUA) {
    if (hasTahun) throw validationError(MSG.TAHUN_WITHOUT_PERIODE);
    return { periode, tahun: null };
  }
  if (!hasTahun) {
    return { periode, tahun: tahunWib(now) };
  }
  if (typeof raw !== "string" && typeof raw !== "number") {
    throw validationError(MSG.TAHUN_INVALID);
  }
  const s = String(raw).trim();
  if (!/^\d{4}$/.test(s)) throw validationError(MSG.TAHUN_INVALID);
  const tahun = Number.parseInt(s, 10);
  if (tahun < MIN_TAHUN || tahun > MAX_TAHUN) throw validationError(MSG.TAHUN_INVALID);
  return { periode, tahun };
}

/** Pure. Calendar year of a date in WIB. */
function tahunWib(date) {
  const t = toTime(date);
  return new Date(t + 7 * 60 * 60 * 1000).getUTCFullYear();
}

/** Pure. [gte, lt) of a calendar year in WIB. */
function rentangTahun(tahun) {
  const pad = (y) => String(y).padStart(4, "0");
  return {
    gte: new Date(`${pad(tahun)}-01-01T00:00:00${ZONA_WAKTU}`),
    lt: new Date(`${pad(tahun + 1)}-01-01T00:00:00${ZONA_WAKTU}`),
  };
}

function bandingNama(a, b) {
  return String(a || "").localeCompare(String(b || ""), "id", { sensitivity: "base" });
}

/**
 * Pure. Builds the ranked leaderboard.
 * Only active players with totalPoin > 0 or jumlahHadir > 0 are listed.
 * Order: totalPoin desc, jumlahHadir desc, nama asc (then playerId).
 * Equal totalPoin AND jumlahHadir share a rank (competition ranking 1,1,3).
 * @param {Array<{id, nama, isActive?}>} players
 * @param {Map<number, number>} poin  playerId -> totalPoin
 * @param {Map<number, number>} hadir playerId -> jumlahHadir
 */
function susunLeaderboard(players = [], poin = new Map(), hadir = new Map()) {
  const rows = (players || [])
    .filter((p) => p && p.isActive !== false)
    .map((p) => ({
      playerId: p.id,
      nama: p.nama,
      totalPoin: poin.get(p.id) || 0,
      jumlahHadir: hadir.get(p.id) || 0,
    }))
    .filter((r) => r.totalPoin > 0 || r.jumlahHadir > 0)
    .sort(
      (a, b) =>
        b.totalPoin - a.totalPoin ||
        b.jumlahHadir - a.jumlahHadir ||
        bandingNama(a.nama, b.nama) ||
        a.playerId - b.playerId,
    );
  let rank = 0;
  return rows.map((r, i) => {
    const prev = rows[i - 1];
    if (!prev || prev.totalPoin !== r.totalPoin || prev.jumlahHadir !== r.jumlahHadir) {
      rank = i + 1;
    }
    return { rank, ...r };
  });
}

/**
 * Pure. Attendance overview of an event for the admin page.
 * @param {object} event
 * @param {Array} participants rows with player { id, nama, isActive }
 * @param {Map<number, number>} poinBersih SUM(poin) of every jenis per playerId for this event
 */
function susunKehadiran(event, participants = [], poinBersih = new Map(), now = new Date()) {
  const peserta = (participants || [])
    .map((p) => ({
      participantId: p.id,
      playerId: p.playerId,
      nama: p.player ? p.player.nama : null,
      playerAktif: p.player ? p.player.isActive !== false : null,
      posisiUntukEvent: p.posisiUntukEvent ?? null,
      hadir: p.hadir === true || p.hadir === false ? p.hadir : null,
      hadirDitandaiPada: p.hadirDitandaiPada ?? null,
      poin: poinBersih.get(p.playerId) || 0,
    }))
    .sort((a, b) => bandingNama(a.nama, b.nama) || a.participantId - b.participantId);
  const cek = cekBolehTandaiKehadiran(event, now);
  return {
    eventId: event.id,
    judul: event.judul,
    jenis: event.jenis || "football",
    status: event.status,
    tglEvent: event.tglEvent,
    nilaiPoin: Number.isInteger(event.nilaiPoin) ? event.nilaiPoin : 0,
    bisaDitandai: cek.boleh,
    alasanTidakBisa: cek.boleh ? null : cek.alasan,
    kehadiranDikonfirmasi: sudahDikonfirmasi(event),
    kehadiranDikonfirmasiPada: event.kehadiranDikonfirmasiPada ?? null,
    kehadiranDikonfirmasiOleh: event.kehadiranDikonfirmasiOleh ?? null,
    ringkasan: {
      total: peserta.length,
      hadir: peserta.filter((p) => p.hadir === true).length,
      tidakHadir: peserta.filter((p) => p.hadir === false).length,
      belumDitandai: peserta.filter((p) => p.hadir === null).length,
    },
    peserta,
  };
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

function parseEventId(id) {
  const n = typeof id === "number" ? id : Number.parseInt(id, 10);
  if (!Number.isInteger(n)) throw notFoundError(MSG.EVENT_NOT_FOUND);
  return n;
}

function actorId(actor) {
  return actor && Number.isInteger(actor.id) ? actor.id : null;
}

/**
 * Transactional. Brings the attendance points of a confirmed event in line
 * with hadir / nilaiPoin. The caller must hold the event row lock (lockEvent)
 * in `tx`. Does nothing for an unconfirmed event.
 * @returns {Promise<number>} number of ledger rows written
 */
async function rekonsiliasiPoinEvent(tx, event, actor = null) {
  if (!sudahDikonfirmasi(event)) return 0;
  const participants = await tx.eventParticipant.findMany({
    where: { eventId: event.id },
    select: { id: true, playerId: true, hadir: true },
  });
  const saldoRows = await tx.pointTransaction.groupBy({
    by: ["playerId"],
    where: { eventId: event.id, jenis: JENIS_TRANSAKSI.KEHADIRAN },
    _sum: { poin: true },
  });
  const delta = hitungDeltaKehadiran(event, participants, petaSaldo(saldoRows));
  if (delta.length === 0) return 0;
  const dibuatOleh = actorId(actor);
  await tx.pointTransaction.createMany({
    data: delta.map((d) => ({
      playerId: d.playerId,
      eventId: event.id,
      jenis: JENIS_TRANSAKSI.KEHADIRAN,
      poin: d.delta,
      alasan: d.sebelum === 0 ? ALASAN.KEHADIRAN : ALASAN.KOREKSI,
      dibuatOleh,
    })),
  });
  return delta.length;
}

/** Loads participants + net points of an event (client = prisma or tx). */
async function muatKehadiran(client, event, now) {
  const participants = await client.eventParticipant.findMany({
    where: { eventId: event.id },
    select: {
      id: true,
      playerId: true,
      posisiUntukEvent: true,
      hadir: true,
      hadirDitandaiPada: true,
      player: { select: { id: true, nama: true, isActive: true } },
    },
  });
  const poinRows = await client.pointTransaction.groupBy({
    by: ["playerId"],
    where: { eventId: event.id },
    _sum: { poin: true },
  });
  return susunKehadiran(event, participants, petaSaldo(poinRows), now);
}

/** GET /api/events/:id/attendance (admin). */
async function getKehadiran(eventIdParam, deps = {}) {
  const eventId = parseEventId(eventIdParam);
  const prisma = getPrisma(deps);
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) throw notFoundError(MSG.EVENT_NOT_FOUND);
  return muatKehadiran(prisma, event, nowOf(deps));
}

function assertBolehTandai(event, now) {
  const cek = cekBolehTandaiKehadiran(event, now);
  if (!cek.boleh) throw conflictError(cek.alasan);
}

/**
 * PUT /api/events/:id/attendance (admin). body { kehadiran: [{ participantId, hadir }] }.
 * Every participantId must belong to :id (404 otherwise, nothing written).
 * On a confirmed event the points are reconciled in the same transaction.
 * @returns {Promise<object>} attendance overview + transaksiBaru
 */
async function tandaiKehadiran(actor, eventIdParam, body, deps = {}) {
  const eventId = parseEventId(eventIdParam);
  const items = parseKehadiranBody(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  return prisma.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId);
    assertBolehTandai(event, now);
    const rows = await tx.eventParticipant.findMany({
      where: { eventId },
      select: { id: true, eventId: true, hadir: true },
    });
    // Explicit eventId check: a participant of another event is "not found".
    const byId = new Map(rows.filter((r) => r && r.eventId === eventId).map((r) => [r.id, r]));
    for (const item of items) {
      if (!byId.has(item.participantId)) throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
    }
    const dibuatOleh = actorId(actor);
    // At most two writes: one updateMany per hadir value. Unchanged items are
    // skipped so hadirDitandaiPada/Oleh keep their original values.
    for (const [hadir, ids] of kelompokkanPerubahanKehadiran(items, byId)) {
      await tx.eventParticipant.updateMany({
        where: { id: { in: ids }, eventId },
        data: { hadir, hadirDitandaiPada: now, hadirDitandaiOleh: dibuatOleh },
      });
    }
    const transaksiBaru = await rekonsiliasiPoinEvent(tx, event, actor);
    return { ...(await muatKehadiran(tx, event, now)), transaksiBaru };
  }, TX_OPTIONS);
}

/**
 * POST /api/events/:id/attendance/confirm (admin). Unmarked participants
 * become absent (hadir false), the event is marked confirmed (first time
 * only) and points are reconciled. Repeating it writes nothing new unless
 * something changed.
 */
async function konfirmasiKehadiran(actor, eventIdParam, deps = {}) {
  const eventId = parseEventId(eventIdParam);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  return prisma.$transaction(async (tx) => {
    let event = await lockEvent(tx, eventId);
    assertBolehTandai(event, now);
    const adaPeserta = await tx.eventParticipant.findMany({ where: { eventId }, select: { id: true }, take: 1 });
    if (!Array.isArray(adaPeserta) || adaPeserta.length === 0) throw conflictError(MSG.CONFIRM_NO_PARTICIPANTS);
    const dibuatOleh = actorId(actor);
    await tx.eventParticipant.updateMany({
      where: { eventId, hadir: null },
      data: { hadir: false, hadirDitandaiPada: now, hadirDitandaiOleh: dibuatOleh },
    });
    if (!sudahDikonfirmasi(event)) {
      event = await tx.event.update({
        where: { id: eventId },
        data: { kehadiranDikonfirmasiPada: now, kehadiranDikonfirmasiOleh: dibuatOleh },
      });
    }
    const transaksiBaru = await rekonsiliasiPoinEvent(tx, event, actor);
    return { ...(await muatKehadiran(tx, event, now)), transaksiBaru };
  }, TX_OPTIONS);
}

/**
 * Transactional guard used before deleting an event or removing a
 * participant: 409 when attendance is confirmed or ledger rows exist for the
 * event (and player, when given).
 */
async function assertTanpaPoin(tx, event, playerId = null, message = MSG.EVENT_HAS_POINTS) {
  if (sudahDikonfirmasi(event)) throw conflictError(message);
  const where = { eventId: event.id };
  if (Number.isInteger(playerId)) where.playerId = playerId;
  const n = await tx.pointTransaction.count({ where });
  if (n > 0) throw conflictError(message);
}

/**
 * Transactional guard used before an admin removes a participant. The caller
 * must hold the event row lock (lockEvent) in `tx`.
 * - Unconfirmed event: 409 when the player has ledger rows for the event.
 * - Confirmed event: allowed only when the participant is not marked present
 *   (hadir !== true) AND has no ledger rows for the event (row count 0, so the
 *   SUM is 0 too). Covers a participant added by mistake after confirmation.
 * Members (cancelSelf) and deleteEvent keep using assertTanpaPoin.
 */
async function assertBolehHapusPeserta(tx, event, participant) {
  const message = MSG.PARTICIPANT_HAS_POINTS;
  if (sudahDikonfirmasi(event) && participant && participant.hadir === true) {
    throw conflictError(message);
  }
  const where = { eventId: event.id };
  const playerId = participant && participant.playerId;
  if (Number.isInteger(playerId)) where.playerId = playerId;
  const n = await tx.pointTransaction.count({ where });
  if (n > 0) throw conflictError(message);
}

/**
 * Total points of one player: SUM(poin) of all their ledger rows, all time
 * (same number as totalPoin in /api/me/profile and the "semua" leaderboard).
 * `client` is a Prisma client or a transaction client. 0 when no rows.
 */
async function totalPoinPemain(client, playerId) {
  const r = await client.pointTransaction.aggregate({ where: { playerId }, _sum: { poin: true } });
  const sum = r && r._sum ? r._sum.poin : null;
  return Number.isInteger(sum) ? sum : 0;
}

/**
 * GET /api/points/leaderboard?periode=semua|tahun&tahun=YYYY
 * options.sembunyikanUnverified (default true, fail-closed): leave out
 * players of self-registered accounts not verified yet (members). The route
 * passes false for admins, who see every active player.
 */
async function getLeaderboard(query = {}, deps = {}, options = {}) {
  const now = nowOf(deps);
  const { periode, tahun } = parseLeaderboardQuery(query, now);
  const prisma = getPrisma(deps);

  const rentang = tahun === null ? null : rentangTahun(tahun);
  const trxWhere = rentang
    ? {
        OR: [
          { eventId: { not: null }, event: { is: { tglEvent: rentang } } },
          { eventId: null, createdAt: rentang },
        ],
      }
    : {};
  const hadirWhere = {
    hadir: true,
    event: rentang
      ? { kehadiranDikonfirmasiPada: { not: null }, tglEvent: rentang }
      : { kehadiranDikonfirmasiPada: { not: null } },
  };

  const [poinRows, hadirRows] = await Promise.all([
    prisma.pointTransaction.groupBy({ by: ["playerId"], where: trxWhere, _sum: { poin: true } }),
    prisma.eventParticipant.groupBy({ by: ["playerId"], where: hadirWhere, _count: { _all: true } }),
  ]);
  const poin = petaSaldo(poinRows);
  const hadir = petaJumlah(hadirRows);
  const ids = [...new Set([...poin.keys(), ...hadir.keys()])].filter(Number.isInteger);

  const players =
    ids.length === 0
      ? []
      : await prisma.player.findMany({
          // Players of self-registered accounts not verified yet are left
          // out for members, like in the member player list (statusAkun).
          where:
            options.sembunyikanUnverified === false
              ? { id: { in: ids }, isActive: true }
              : { id: { in: ids }, isActive: true, AND: [FILTER_PEMAIN_TERVERIFIKASI] },
          select: { id: true, nama: true, isActive: true },
        });

  return { periode, tahun, peringkat: susunLeaderboard(players, poin, hadir) };
}

module.exports = {
  JENIS_TRANSAKSI,
  PERIODE,
  VALID_PERIODE,
  STATUS_KEHADIRAN,
  ALASAN,
  MSG,
  sudahDikonfirmasi,
  cekBolehTandaiKehadiran,
  targetPoin,
  hitungDeltaKehadiran,
  petaSaldo,
  petaJumlah,
  parseKehadiranBody,
  kelompokkanPerubahanKehadiran,
  parseLeaderboardQuery,
  tahunWib,
  rentangTahun,
  bandingNama,
  susunLeaderboard,
  susunKehadiran,
  rekonsiliasiPoinEvent,
  getKehadiran,
  tandaiKehadiran,
  konfirmasiKehadiran,
  assertTanpaPoin,
  assertBolehHapusPeserta,
  totalPoinPemain,
  getLeaderboard,
};
