/**
 * Attendance / participant privacy (F4, per capability since rencana 2026-12-27)
 * What a viewer sees of event participants depends on capabilities
 * (services/kapabilitas.js), never on role strings:
 * - lihatPembayaran: sudahBayar, catatan, bayarDitandaiPada,
 *   bayarDitandaiOleh and the computed htmPeserta (A13). A member sees their
 *   own sudahBayar only through explicit selects (profile, quota).
 *   event.htm, event.htmGk and event.minPoin (event price / rule, not
 *   personal data) are public to logged-in viewers and are not hidden.
 * - lihatDataPesertaInternal: hadirDitandaiPada, hadirDitandaiOleh,
 *   potUntukEvent (pot for this event only, B9), and on the event the raw
 *   assignments table and kehadiranDikonfirmasiOleh (users.id).
 * - kelolaEvent: participant.hadir before the attendance is confirmed
 *   (event.kehadiranDikonfirmasiPada); everyone else gets null until then.
 * - kelolaPemain: the full participant.player row (and assignments[].player
 *   for viewers who get assignments). Everyone else gets id, nama,
 *   posisiDefault, skillPot, plus noHp with lihatNoHp.
 * A viewer with every one of these capabilities (admin) gets the very same
 * objects back (nothing to strip).
 * - dariDaftarTunggu (row came from the waiting list) is member-visible on
 *   purpose (rencana 2026-12-22), so it is in no restricted group.
 * Every EventParticipant column must be member-visible or belong to one of
 * the groups (tests/participantPrivacyGuard.test.js). Private player fields
 * anywhere else in the payload are handled by playerPrivacy.forViewer.
 */

const { KAP, bisa } = require("./kapabilitas");
const { forViewer } = require("./playerPrivacy");

// Participant columns per capability group.
const KOLOM_PESERTA_PEMBAYARAN = Object.freeze(["sudahBayar", "catatan", "bayarDitandaiPada", "bayarDitandaiOleh"]);
const KOLOM_PESERTA_INTERNAL = Object.freeze(["hadirDitandaiPada", "hadirDitandaiOleh", "potUntukEvent"]);
// Computed (non-column) participant fields per group, e.g. the per-participant
// price added by eventService.getEventById. Stripped for viewers without the
// capability too, so a future code path cannot leak them.
const KOLOM_HITUNG_PESERTA_PEMBAYARAN = Object.freeze(["htmPeserta"]);
const KOLOM_HITUNG_PESERTA_INTERNAL = Object.freeze([]);
// Event fields per group. `assignments` is the raw team table with full player
// rows; others read the formatted `teams` instead.
const KOLOM_EVENT_PEMBAYARAN = Object.freeze([]);
const KOLOM_EVENT_INTERNAL = Object.freeze(["kehadiranDikonfirmasiOleh", "assignments"]);

// Unions, kept for the guard tests: everything a plain member never receives.
const ADMIN_ONLY_PARTICIPANT_FIELDS = Object.freeze([...KOLOM_PESERTA_INTERNAL, ...KOLOM_PESERTA_PEMBAYARAN]);
const ADMIN_ONLY_COMPUTED_PARTICIPANT_FIELDS = Object.freeze([
  ...KOLOM_HITUNG_PESERTA_PEMBAYARAN,
  ...KOLOM_HITUNG_PESERTA_INTERNAL,
]);
const ADMIN_ONLY_EVENT_FIELDS = Object.freeze([...KOLOM_EVENT_INTERNAL, ...KOLOM_EVENT_PEMBAYARAN]);
// Whitelist of player fields inside event participants for viewers without
// kelolaPemain (the fields the event pages use). Other players' tglBergabung,
// isActive, createdAt, updatedAt and contact data are not sent; noHp only
// with lihatNoHp.
const MEMBER_PARTICIPANT_PLAYER_FIELDS = Object.freeze(["id", "nama", "posisiDefault", "skillPot"]);

const IZIN_MEMBER = Object.freeze({
  pembayaran: false,
  internal: false,
  hadirSebelumKonfirmasi: false,
  pemainLengkap: false,
  noHp: false,
});

/** What the viewer may see of participants. Pure. */
function izinPesertaUntuk(user) {
  return {
    pembayaran: bisa(user, KAP.LIHAT_PEMBAYARAN),
    internal: bisa(user, KAP.LIHAT_DATA_PESERTA_INTERNAL),
    hadirSebelumKonfirmasi: bisa(user, KAP.KELOLA_EVENT),
    pemainLengkap: bisa(user, KAP.KELOLA_PEMAIN),
    noHp: bisa(user, KAP.LIHAT_NO_HP),
  };
}

/** True when the viewer may see everything: nothing to strip. */
function izinPenuh(izin) {
  return izin.pembayaran && izin.internal && izin.hadirSebelumKonfirmasi && izin.pemainLengkap && izin.noHp;
}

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

/**
 * Pure. The `player` of a row that has one (participant or team assignment)
 * as a viewer with `izin` may see it: full row with kelolaPemain, else the
 * whitelist (+ noHp with lihatNoHp). Rows without a player object unchanged.
 */
function denganPemainUntukIzin(row, izin) {
  if (izin.pemainLengkap || !row || typeof row !== "object" || !row.player || typeof row.player !== "object") {
    return row;
  }
  const kolom = izin.noHp ? [...MEMBER_PARTICIPANT_PLAYER_FIELDS, "noHp"] : MEMBER_PARTICIPANT_PLAYER_FIELDS;
  return { ...row, player: pick(row.player, kolom) };
}

/** Pure. Participant row as a viewer with `izin` may see it. */
function participantUntukIzin(participant, confirmed, izin) {
  if (!participant || typeof participant !== "object" || izinPenuh(izin)) return participant;
  let out = { ...participant };
  if (!izin.pembayaran) out = omit(out, [...KOLOM_PESERTA_PEMBAYARAN, ...KOLOM_HITUNG_PESERTA_PEMBAYARAN]);
  if (!izin.internal) out = omit(out, [...KOLOM_PESERTA_INTERNAL, ...KOLOM_HITUNG_PESERTA_INTERNAL]);
  out = denganPemainUntukIzin(out, izin);
  if (!izin.hadirSebelumKonfirmasi && Object.prototype.hasOwnProperty.call(participant, "hadir")) {
    out.hadir = confirmed && typeof participant.hadir === "boolean" ? participant.hadir : null;
  }
  return out;
}

/** Pure. Event (with or without participants) as a viewer with `izin` may see it. */
function eventUntukIzin(event, izin) {
  if (!event || typeof event !== "object" || izinPenuh(izin)) return event;
  const confirmed = Boolean(event.kehadiranDikonfirmasiPada);
  let out = { ...event };
  if (!izin.pembayaran) out = omit(out, KOLOM_EVENT_PEMBAYARAN);
  if (!izin.internal) out = omit(out, KOLOM_EVENT_INTERNAL);
  if (Array.isArray(event.participants)) {
    out.participants = event.participants.map((p) => participantUntukIzin(p, confirmed, izin));
  }
  // Reviewer T7: viewers with lihatDataPesertaInternal but without
  // kelolaPemain (EO) get the raw assignments, but their player rows go
  // through the same whitelist as participant players.
  if (Array.isArray(out.assignments)) {
    out.assignments = out.assignments.map((a) => denganPemainUntukIzin(a, izin));
  }
  return out;
}

/** Pure. Participant row as a plain member may see it. */
function participantForMember(participant, confirmed) {
  return participantUntukIzin(participant, confirmed, IZIN_MEMBER);
}

/** Pure. Event (with or without participants) as a plain member may see it. */
function eventForMember(event) {
  return eventUntukIzin(event, IZIN_MEMBER);
}

/** GET /api/events/:id */
function eventForViewer(user, event) {
  return forViewer(user, eventUntukIzin(event, izinPesertaUntuk(user)));
}

/** GET /api/events/:id/participants */
function participantsForViewer(user, event) {
  const participants = (event && event.participants) || [];
  const confirmed = Boolean(event && event.kehadiranDikonfirmasiPada);
  const izin = izinPesertaUntuk(user);
  if (izinPenuh(izin)) return forViewer(user, participants);
  return forViewer(
    user,
    participants.map((p) => participantUntukIzin(p, confirmed, izin)),
  );
}

/** GET /api/events: { events, pagination } */
function eventListForViewer(user, result) {
  const izin = izinPesertaUntuk(user);
  if (izinPenuh(izin) || !result || !Array.isArray(result.events)) return result;
  return { ...result, events: result.events.map((e) => eventUntukIzin(e, izin)) };
}

/**
 * A participant row just created by self-registration. Registration is only
 * possible before attendance is confirmed, so hadir is hidden unless the
 * viewer has kelolaEvent.
 */
function newParticipantForViewer(user, participant) {
  return participantForViewer(user, participant, false);
}

/**
 * One participant row (e.g. the response of a staff write such as
 * PUT .../pembayaran or PUT .../participants/:id), filtered exactly like
 * GET /api/events/:id/participants for the same viewer. `confirmed` is the
 * event's kehadiranDikonfirmasiPada (truthy): it decides whether `hadir` is
 * shown to viewers without kelolaEvent. Pass false when unknown (fail-closed).
 */
function participantForViewer(user, participant, confirmed) {
  return forViewer(user, participantUntukIzin(participant, Boolean(confirmed), izinPesertaUntuk(user)));
}

module.exports = {
  participantForMember,
  eventForMember,
  participantUntukIzin,
  eventUntukIzin,
  izinPesertaUntuk,
  eventForViewer,
  participantsForViewer,
  eventListForViewer,
  newParticipantForViewer,
  participantForViewer,
  KOLOM_PESERTA_PEMBAYARAN,
  KOLOM_PESERTA_INTERNAL,
  KOLOM_HITUNG_PESERTA_PEMBAYARAN,
  KOLOM_HITUNG_PESERTA_INTERNAL,
  KOLOM_EVENT_PEMBAYARAN,
  KOLOM_EVENT_INTERNAL,
  ADMIN_ONLY_PARTICIPANT_FIELDS,
  ADMIN_ONLY_COMPUTED_PARTICIPANT_FIELDS,
  ADMIN_ONLY_EVENT_FIELDS,
};
