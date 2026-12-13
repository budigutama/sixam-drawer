/**
 * Member Service (F2)
 * The logged-in user's own player profile (GET /api/me/profile). Read-only.
 * The player id always comes from req.user.playerId (from the DB via
 * requireAuth), never from the request, so a member only sees their own data.
 * The profile includes noHp because it is the member's own number.
 *
 * F4: totalPoin (SUM of the player's ledger, all time) and, per event in the
 * history, poin (net points from that event) and hadir (only once the admin
 * has confirmed attendance; null before that).
 */

const { cekPendaftaranTerbuka } = require("./registrationService");

const PROFILE_SELECT = Object.freeze({
  id: true,
  nama: true,
  noHp: true,
  tglBergabung: true,
  posisiDefault: true,
  skillPot: true,
  isActive: true,
  participants: {
    select: {
      eventId: true,
      posisiUntukEvent: true,
      hadir: true,
      event: {
        select: {
          id: true,
          judul: true,
          tglEvent: true,
          status: true,
          jenis: true,
          batasDaftar: true,
          kehadiranDikonfirmasiPada: true,
          _count: { select: { assignments: true } },
        },
      },
    },
  },
  assignments: {
    select: { eventId: true, teamNumber: true, teamColor: true, posisi: true },
  },
});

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
 * @returns {Array<{eventId, judul, tglEvent, status, jenis, posisiUntukEvent,
 *   pendaftaranTerbuka, kehadiranDikonfirmasi, hadir, poin,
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
  const { participants, assignments, ...profile } = player;
  return {
    ...profile,
    totalPoin,
    events: buildEventHistory(participants, assignments, new Date(), poinPerEvent),
  };
}

module.exports = { getMyProfile, buildEventHistory, PROFILE_SELECT };
