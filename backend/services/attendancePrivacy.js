/**
 * Attendance privacy (F4)
 * Non-admin viewers must not see attendance marks while the admin is still
 * marking (same rule as memberService for the own profile):
 * - participant.hadir is null until event.kehadiranDikonfirmasiPada is set;
 * - participant.hadirDitandaiPada / hadirDitandaiOleh are never sent;
 * - event.kehadiranDikonfirmasiOleh (admin users.id) is never sent;
 * - payment fields (sudahBayar, catatan, bayarDitandaiPada,
 *   bayarDitandaiOleh) are never sent here (A13). A member sees their own
 *   sudahBayar only through explicit selects (profile, quota). event.htm,
 *   event.htmGk and event.minPoin (event price / rule, not personal data)
 *   are public to logged-in viewers and are not hidden.
 * - potUntukEvent (pot for this event only, B9) is never sent here.
 * - dariDaftarTunggu (row came from the waiting list) is member-visible on
 *   purpose (rencana 2026-12-22), so it is not in the admin-only list.
 * - participant.player is reduced to id, nama, posisiDefault, skillPot, and
 *   the raw event.assignments table is not sent (members use event.teams).
 * Admins get the data unchanged. noHp is stripped by playerPrivacy.forViewer.
 */

const { isAdmin } = require("./roles");
const { forViewer } = require("./playerPrivacy");

const ADMIN_ONLY_PARTICIPANT_FIELDS = Object.freeze([
  "hadirDitandaiPada",
  "hadirDitandaiOleh",
  "sudahBayar",
  "catatan",
  "bayarDitandaiPada",
  "bayarDitandaiOleh",
  "potUntukEvent",
]);
// Computed (non-column) participant fields that only admins receive, e.g. the
// per-participant price added by eventService.getEventById for admin viewers.
// Stripped for members too, so a future code path cannot leak them.
const ADMIN_ONLY_COMPUTED_PARTICIPANT_FIELDS = Object.freeze(["htmPeserta"]);
// `assignments` is the raw team table with full player rows; members read the
// formatted `teams` instead.
const ADMIN_ONLY_EVENT_FIELDS = Object.freeze(["kehadiranDikonfirmasiOleh", "assignments"]);
// Whitelist of player fields a member gets inside event participants (the
// fields the event pages use). Other players' tglBergabung, isActive,
// createdAt and updatedAt are not sent; noHp never is.
const MEMBER_PARTICIPANT_PLAYER_FIELDS = Object.freeze(["id", "nama", "posisiDefault", "skillPot"]);

function pick(obj, keys) {
  const out = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) out[key] = obj[key];
  }
  return out;
}

function omit(obj, keys) {
  const out = {};
  for (const [key, val] of Object.entries(obj)) {
    if (!keys.includes(key)) out[key] = val;
  }
  return out;
}

/** Pure. Participant row as a member may see it. */
function participantForMember(participant, confirmed) {
  if (!participant || typeof participant !== "object") return participant;
  const out = omit(omit(participant, ADMIN_ONLY_PARTICIPANT_FIELDS), ADMIN_ONLY_COMPUTED_PARTICIPANT_FIELDS);
  if (participant.player && typeof participant.player === "object") {
    out.player = pick(participant.player, MEMBER_PARTICIPANT_PLAYER_FIELDS);
  }
  if (Object.prototype.hasOwnProperty.call(participant, "hadir")) {
    out.hadir = confirmed && typeof participant.hadir === "boolean" ? participant.hadir : null;
  }
  return out;
}

/** Pure. Event (with or without participants) as a member may see it. */
function eventForMember(event) {
  if (!event || typeof event !== "object") return event;
  const confirmed = Boolean(event.kehadiranDikonfirmasiPada);
  const out = omit(event, ADMIN_ONLY_EVENT_FIELDS);
  if (Array.isArray(event.participants)) {
    out.participants = event.participants.map((p) => participantForMember(p, confirmed));
  }
  return out;
}

/** GET /api/events/:id */
function eventForViewer(user, event) {
  if (isAdmin(user)) return event;
  return forViewer(user, eventForMember(event));
}

/** GET /api/events/:id/participants */
function participantsForViewer(user, event) {
  const participants = (event && event.participants) || [];
  if (isAdmin(user)) return participants;
  const confirmed = Boolean(event.kehadiranDikonfirmasiPada);
  return forViewer(user, participants.map((p) => participantForMember(p, confirmed)));
}

/** GET /api/events: { events, pagination } */
function eventListForViewer(user, result) {
  if (isAdmin(user) || !result || !Array.isArray(result.events)) return result;
  return { ...result, events: result.events.map(eventForMember) };
}

/**
 * A participant row just created by self-registration. Registration is only
 * possible before attendance is confirmed, so hadir is always hidden.
 */
function newParticipantForViewer(user, participant) {
  if (isAdmin(user)) return participant;
  return forViewer(user, participantForMember(participant, false));
}

module.exports = {
  participantForMember,
  eventForMember,
  eventForViewer,
  participantsForViewer,
  eventListForViewer,
  newParticipantForViewer,
  ADMIN_ONLY_PARTICIPANT_FIELDS,
  ADMIN_ONLY_COMPUTED_PARTICIPANT_FIELDS,
  ADMIN_ONLY_EVENT_FIELDS,
};
