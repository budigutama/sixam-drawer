/**
 * Member Service (F2)
 * The logged-in user's own player profile (GET /api/me/profile). Read-only.
 * The player id always comes from req.user.playerId (from the DB via
 * requireAuth), never from the request, so a member only sees their own data.
 * The profile includes noHp and email because they are the member's own.
 *
 * F4: totalPoin (SUM of the player's ledger, all time) and, per event in the
 * history, poin (net points from that event) and hadir (only once the admin
 * has confirmed attendance; null before that).
 *
 * F5b: statistik per event in the history ({ gol, assist, golBunuhDiri,
 * kartuKuning, kartuMerah, motm }) and statistikTotal, counted only from the
 * player's own rows (kejadian where the player is scorer / card receiver /
 * assist, and motm_event rows of the player).
 *
 * HTM + status bayar (A13, Q10): per event in the history, htm (event price,
 * null = not set) and sudahBayar (the member's OWN payment status). catatan
 * and bayarDitandai* are admin-only and are not selected here.
 *
 * htmSaya (plan 2026-12-18): the HTM for the member's own registration
 * position in that event (htmUntukPeserta: htmGk ?? htm for GK at a football
 * event, else htm). htm is kept as the event's player price.
 *
 * Daftar tunggu (rencana 2026-12-22): daftarTunggu lists the member's own
 * waiting entries for events not past and not draft:
 * [{ eventId, judul, tglEvent, status, posisi, urutan }], soonest first.
 * Other waiting players are only counted (urutan), never returned.
 *
 * Edit mandiri (rencana 2026-12-26): ubahProfilSaya lets the member change nama, email and
 * posisiDefault of their own player (PUT /api/me/profile); noHp (= login username),
 * skillPot, tglBergabung and isActive stay admin-only.
 */

const { cekPendaftaranTerbuka } = require("./registrationService");
const { hitungStatistikPemain } = require("./pertandinganService");
const { htmUntukPeserta } = require("./pembayaranService");
const { ServiceError, validationError, notFoundError } = require("./errors");
const { normalisasiEmail } = require("./emailPemain");

const STATISTIK_KOSONG = Object.freeze({ gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: false });

const PROFILE_SELECT = Object.freeze({
  id: true,
  nama: true,
  noHp: true,
  email: true,
  tglBergabung: true,
  posisiDefault: true,
  skillPot: true,
  isActive: true,
  participants: {
    select: {
      eventId: true,
      posisiUntukEvent: true,
      hadir: true,
      sudahBayar: true,
      event: {
        select: {
          id: true,
          judul: true,
          tglEvent: true,
          status: true,
          jenis: true,
          batasDaftar: true,
          kehadiranDikonfirmasiPada: true,
          htm: true,
          htmGk: true,
          _count: { select: { assignments: true } },
        },
      },
    },
  },
  assignments: {
    select: { eventId: true, teamNumber: true, teamColor: true, posisi: true },
  },
});

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

function timeOf(value) {
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? -Infinity : t;
}

/**
 * Pure: joins the player's participations with their team assignments.
 * pendaftaranTerbuka (F3): true while the member can still cancel
 * (registration open, before the deadline, teams not drawn).
 * F4: kehadiranDikonfirmasi, hadir (null until confirmed) and poin (net
 * points from the event, from `poinPerEvent`: Map eventId -> sum).
 * htm (event price, null when not set) and sudahBayar (own payment status).
 * @returns {Array<{eventId, judul, tglEvent, status, jenis, posisiUntukEvent,
 *   pendaftaranTerbuka, kehadiranDikonfirmasi, hadir, poin, htm, htmSaya, sudahBayar,
 *   tim: {teamNumber, teamColor, posisi} | null}>} newest event first
 */
function buildEventHistory(participants = [], assignments = [], now = new Date(), poinPerEvent = new Map()) {
  const teamByEvent = new Map();
  for (const a of assignments || []) {
    teamByEvent.set(a.eventId, {
      teamNumber: a.teamNumber,
      teamColor: a.teamColor,
      posisi: a.posisi,
    });
  }
  return (participants || [])
    .filter((p) => p && p.event)
    .map((p) => ({
      eventId: p.event.id,
      judul: p.event.judul,
      tglEvent: p.event.tglEvent,
      status: p.event.status,
      jenis: p.event.jenis || "football",
      posisiUntukEvent: p.posisiUntukEvent,
      pendaftaranTerbuka: cekPendaftaranTerbuka(
        p.event,
        now,
        Boolean(p.event._count && p.event._count.assignments > 0) || teamByEvent.has(p.event.id),
      ).terbuka,
      kehadiranDikonfirmasi: Boolean(p.event.kehadiranDikonfirmasiPada),
      hadir: p.event.kehadiranDikonfirmasiPada && typeof p.hadir === "boolean" ? p.hadir : null,
      poin: (poinPerEvent && poinPerEvent.get(p.event.id)) || 0,
      htm: Number.isInteger(p.event.htm) ? p.event.htm : null,
      htmSaya: htmUntukPeserta(p.event, p.posisiUntukEvent),
      sudahBayar: p.sudahBayar === true,
      tim: teamByEvent.get(p.event.id) || null,
    }))
    .sort((a, b) => timeOf(b.tglEvent) - timeOf(a.tglEvent));
}

/**
 * @param {{playerId?:number|null}} user req.user
 * @returns {Promise<null | object>} null when the account has no linked player
 */
async function getMyProfile(user, deps = {}) {
  const playerId = user && user.playerId;
  if (!Number.isInteger(playerId)) {
    return null;
  }
  const prisma = deps.prisma || require("./database");
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: PROFILE_SELECT,
  });
  if (!player) {
    return null;
  }
  const poinRows = await prisma.pointTransaction.groupBy({
    by: ["eventId"],
    where: { playerId },
    _sum: { poin: true },
  });
  const poinPerEvent = new Map();
  let totalPoin = 0;
  for (const r of poinRows || []) {
    const sum = (r && r._sum && r._sum.poin) || 0;
    totalPoin += sum;
    if (r && Number.isInteger(r.eventId)) poinPerEvent.set(r.eventId, (poinPerEvent.get(r.eventId) || 0) + sum);
  }
  // F5b: own goals / assists / cards / MOTM only (where clause on playerId).
  const [kejadianRows, motmRows] = await Promise.all([
    prisma.kejadianPertandingan.findMany({
      where: { OR: [{ playerId }, { assistPlayerId: playerId }] },
      select: { jenis: true, playerId: true, assistPlayerId: true, bunuhDiri: true, pertandingan: { select: { eventId: true } } },
    }),
    prisma.motmEvent.findMany({ where: { playerId }, select: { eventId: true } }),
  ]);
  const statistik = hitungStatistikPemain(playerId, kejadianRows, motmRows);
  // Lazy require: daftarTungguService -> registrationService (loaded above).
  const daftarTunggu = await require("./daftarTungguService").daftarTungguPemain(prisma, playerId, nowOf(deps));
  const { participants, assignments, ...profile } = player;
  const events = buildEventHistory(participants, assignments, new Date(), poinPerEvent).map((e) => ({
    ...e,
    statistik: { ...(statistik.perEvent.get(e.eventId) || STATISTIK_KOSONG) },
  }));
  return {
    ...profile,
    totalPoin,
    statistikTotal: statistik.total,
    events,
    daftarTunggu,
  };
}

// --- Edit data pemain mandiri (rencana docs/rencana/2026-12-26-edit-profil-mandiri.md) ---

/** Fields a member may change on their own player. Anything else in the body is refused (400). */
const KOLOM_PROFIL_SAYA = Object.freeze(["nama", "email", "posisiDefault"]);

const PESAN_PROFIL = Object.freeze({
  TIDAK_TERHUBUNG: "Akun Anda tidak terhubung ke data pemain.",
  NONAKTIF: "Data pemain Anda nonaktif. Hubungi admin.",
  KOSONG: "Tidak ada data yang diubah.",
  BODY_TIDAK_VALID: "Data tidak valid.",
  // Fixed text (rencana 2026-12-28 K13): never echoes the submitted keys.
  KOLOM_TERLARANG:
    "Hanya nama, email, dan posisi favorit yang bisa diubah sendiri. No. HP, skill pot, tanggal bergabung, dan status hanya bisa diubah admin.",
});

/**
 * Pure. Validates and normalises the body of PUT /api/me/profile into Prisma `data`.
 * nama: required text (daftarService.validasiNama); email: optional, ''/null clears it
 * (emailPemain.normalisasiEmail); posisiDefault: GK/DEF/MID/FW (daftarService.validasiPosisi).
 * @throws 400 for a non-object body, unknown/forbidden fields, no fields, or invalid values
 */
function dataUbahProfilSaya(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw validationError(PESAN_PROFIL.BODY_TIDAK_VALID);
  }
  const kunci = Object.keys(body);
  if (kunci.some((k) => !KOLOM_PROFIL_SAYA.includes(k))) throw validationError(PESAN_PROFIL.KOLOM_TERLARANG);
  if (kunci.length === 0) throw validationError(PESAN_PROFIL.KOSONG);
  // Lazy require: daftarService -> userService (keeps this module light for its read-only users).
  const { validasiNama, validasiPosisi } = require("./daftarService");
  const data = {};
  if (body.nama !== undefined) data.nama = validasiNama(body.nama);
  if (body.email !== undefined) data.email = normalisasiEmail(body.email);
  if (body.posisiDefault !== undefined) data.posisiDefault = validasiPosisi(body.posisiDefault);
  return data;
}

/**
 * PUT /api/me/profile: the member changes nama / email / posisiDefault of their OWN player.
 * The player id always comes from req.user.playerId, never from the body. Event registrations
 * (posisiUntukEvent) are not touched. Returns the fresh profile (same shape as GET).
 * @throws 404 when the account has no linked player, 403 when that player is inactive, 400 (dataUbahProfilSaya)
 */
async function ubahProfilSaya(user, body, deps = {}) {
  const data = dataUbahProfilSaya(body);
  const playerId = user && user.playerId;
  if (!Number.isInteger(playerId)) throw notFoundError(PESAN_PROFIL.TIDAK_TERHUBUNG);
  const prisma = deps.prisma || require("./database");
  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true, isActive: true } });
  if (!player) throw notFoundError(PESAN_PROFIL.TIDAK_TERHUBUNG);
  if (player.isActive !== true) throw new ServiceError(PESAN_PROFIL.NONAKTIF, 403);
  await prisma.player.update({ where: { id: playerId }, data });
  return getMyProfile(user, deps);
}

// --- Lengkapi data pemain (rencana 2026-12-28, D6/K8) ---

/** Fields of POST /api/me/pemain. Anything else (noHp, skillPot, isActive, ...) -> 400. */
const KOLOM_PEMAIN_BARU = Object.freeze(["nama", "posisiDefault", "email"]);

const PESAN_PEMAIN_BARU = Object.freeze({
  // Fixed text (rencana 2026-12-28 K13): never echoes the submitted keys.
  KOLOM_TERLARANG: "Hanya nama, posisi favorit, dan email (opsional) yang bisa diisi sendiri.",
  SUDAH_ADA: "Akun Anda sudah terhubung ke data pemain.",
  BELUM_DIVERIFIKASI: "Akun Anda belum diverifikasi admin.",
  NOMOR_DIPAKAI: "No. HP akun Anda sudah dipakai data pemain lain. Hubungi admin.",
});

/**
 * Pure. true when the logged-in account has no linked player, i.e. the UI
 * may offer "Lengkapi data pemain" (POST /api/me/pemain). Sent as
 * `belumAdaPemain` next to `data` by GET /api/me/profile.
 */
function belumAdaPemain(user) {
  return !(user && Number.isInteger(user.playerId));
}

/**
 * Pure. Allowlist + validation of POST /api/me/pemain.
 * @returns {{nama:string, posisiDefault:string, email:string|null}}
 */
function dataPemainBaru(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw validationError(PESAN_PROFIL.BODY_TIDAK_VALID);
  }
  if (Object.keys(body).some((k) => !KOLOM_PEMAIN_BARU.includes(k))) {
    throw validationError(PESAN_PEMAIN_BARU.KOLOM_TERLARANG);
  }
  const { validasiNama, validasiPosisi } = require("./daftarService");
  return {
    nama: validasiNama(body.nama),
    posisiDefault: validasiPosisi(body.posisiDefault),
    email: normalisasiEmail(body.email),
  };
}

/**
 * POST /api/me/pemain (any logged-in account, rencana 2026-12-28 D6): an
 * account without a player creates its own player and is linked to it, in
 * one transaction. nama, posisiDefault and email? come from the body;
 * skillPot 1, tglBergabung = today (WIB), active; noHp = the canonical form
 * of the username when the username is a valid phone number, else null.
 * 400 bad body; 409 when the account already has a player, is not verified
 * (statusAkun), or the number is used by another player (any equivalent
 * form). Returns the fresh profile (same shape as GET /api/me/profile).
 */
async function buatPemainSaya(user, body, deps = {}) {
  const data = dataPemainBaru(body);
  if (!user || !Number.isInteger(user.id)) throw notFoundError(PESAN_PROFIL.TIDAK_TERHUBUNG);
  if (!belumAdaPemain(user)) throw new ServiceError(PESAN_PEMAIN_BARU.SUDAH_ADA, 409);
  if (user.terverifikasi !== true) throw new ServiceError(PESAN_PEMAIN_BARU.BELUM_DIVERIFIKASI, 409);
  const prisma = deps.prisma || require("./database");
  const { hariIniWib, SKILL_POT_BAWAAN } = require("./daftarService");
  const { uraiNoHp } = require("./nomorHp");
  const { TX_OPTIONS } = require("./errors");
  const nomor = uraiNoHp(user.username);
  const now = nowOf(deps);

  let playerId;
  try {
    playerId = await prisma.$transaction(async (tx) => {
      if (nomor) {
        const lain = await tx.player.findFirst({ where: { noHp: { in: nomor.setara } }, select: { id: true } });
        if (lain) throw new ServiceError(PESAN_PEMAIN_BARU.NOMOR_DIPAKAI, 409);
      }
      const player = await tx.player.create({
        data: {
          nama: data.nama,
          noHp: nomor ? nomor.kanonik : null,
          tglBergabung: hariIniWib(now),
          posisiDefault: data.posisiDefault,
          skillPot: SKILL_POT_BAWAAN,
          email: data.email,
          isActive: true,
        },
        select: { id: true },
      });
      // Conditional: a parallel request that linked a player first wins; this
      // one rolls back (its player is not kept).
      const tautan = await tx.user.updateMany({
        where: { id: user.id, playerId: null },
        data: { playerId: player.id },
      });
      if (!tautan || tautan.count !== 1) throw new ServiceError(PESAN_PEMAIN_BARU.SUDAH_ADA, 409);
      return player.id;
    }, TX_OPTIONS);
  } catch (err) {
    // players.no_hp / users.player_id unique index: a parallel insert won.
    if (err && err.code === "P2002") throw new ServiceError(PESAN_PEMAIN_BARU.NOMOR_DIPAKAI, 409);
    throw err;
  }
  return getMyProfile({ ...user, playerId }, deps);
}

module.exports = {
  getMyProfile,
  belumAdaPemain,
  dataPemainBaru,
  buatPemainSaya,
  KOLOM_PEMAIN_BARU,
  PESAN_PEMAIN_BARU,
  buildEventHistory,
  PROFILE_SELECT,
  ubahProfilSaya,
  dataUbahProfilSaya,
  KOLOM_PROFIL_SAYA,
  PESAN_PROFIL,
};
