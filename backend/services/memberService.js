/**
 * Member Service (F2)
 * The logged-in user's own player profile (GET /api/me/profile). Read-only.
 * The player id always comes from req.user.playerId (from the DB via
 * requireAuth), never from the request, so a member only sees their own data.
 * The profile includes noHp because it is the member's own number.
 */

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
      event: { select: { id: true, judul: true, tglEvent: true, status: true } },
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
 * @returns {Array<{eventId, judul, tglEvent, status, posisiUntukEvent,
 *   tim: {teamNumber, teamColor, posisi} | null}>} newest event first
 */
function buildEventHistory(participants = [], assignments = []) {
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
      posisiUntukEvent: p.posisiUntukEvent,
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
  const { participants, assignments, ...profile } = player;
  return { ...profile, events: buildEventHistory(participants, assignments) };
}

module.exports = { getMyProfile, buildEventHistory, PROFILE_SELECT };
