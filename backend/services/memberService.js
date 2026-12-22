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
 */

const { cekPendaftaranTerbuka } = require("./registrationService");
const { hitungStatistikPemain } = require("./pertandinganService");
const { htmUntukPeserta } = require("./pembayaranService");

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

module.exports = { getMyProfile, buildEventHistory, PROFILE_SELECT };
