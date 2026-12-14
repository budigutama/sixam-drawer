/**
 * Pot per event (plan docs/rencana/2026-12-14-form-event-htm-bayar.md,
 * bagian B, rules B5-B9).
 *
 * PUT /api/events/:id/pot (admin only):
 * body { pot: [{ participantId, pot: 1..5 | null }] }.
 *
 * - Stored in event_participants.pot_untuk_event; null = follow the master
 *   players.skill_pot. players.skill_pot is never changed (B6, Q11).
 * - Effective pot = potUntukEvent ?? player.skillPot (used by the drawing).
 * - `pot` must be a non-empty array (hard cap MAX_POT_PER_REQUEST, 400
 *   TOO_MANY), participantId unique whole numbers. Everything is validated
 *   (shape before the transaction, membership inside it after lockEvent)
 *   before anything is written: one id that is not a participant of the
 *   event -> 404 and no row changes.
 * - Writes: only changed rows, one updateMany per new pot value (max 6).
 * - Football events only (400 otherwise).
 * - Not locked by attendance confirmation, status, or matches (B8): the pot
 *   only affects the next drawing, and saving a new drawing is already
 *   refused once the event has matches (save-teams, F5b A15).
 * - Response is read after commit (S2).
 *
 * DB functions take `deps = { prisma }` for tests.
 */

const { validationError, notFoundError, TX_OPTIONS } = require("./errors");
const { lockEvent } = require("./registrationService");

/** Largest value of a Postgres INT4 (Prisma Int) column. */
const MAX_ID = 2147483647;
const POT_MIN = 1;
const POT_MAX = 5;
/**
 * Hard cap checked before the transaction (the real cap, the number of
 * participants of the event, is checked after lockEvent).
 */
const MAX_POT_PER_REQUEST = 500;

const MSG = Object.freeze({
  EVENT_NOT_FOUND: "Event not found",
  PARTICIPANT_NOT_FOUND: "Participant not found",
  BODY_INVALID: "Send pot as a non-empty list of { participantId, pot }.",
  ITEM_INVALID: "Each item needs a whole number participantId and a pot from 1 to 5 (or null to use the player's skill pot).",
  DUPLICATE: "Each participant may appear only once.",
  TOO_MANY: "The list has too many items (at most 500).",
  NOT_FOOTBALL: "Event pots are only available for football events.",
});

function isFootballEvent(event) {
  return ((event && event.jenis) || "football") === "football";
}

/** Id from the URL: digits only, 1..MAX_ID, else 404. */
function parseEventId(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\d+$/.test(value)) n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_ID) throw notFoundError(MSG.EVENT_NOT_FOUND);
  return n;
}

/** null, or a whole number POT_MIN..POT_MAX. */
function isValidPot(value) {
  return value === null || (Number.isInteger(value) && value >= POT_MIN && value <= POT_MAX);
}

/** Pure. Effective pot of a participant row (with player). */
function potEfektif(participant) {
  if (!participant) return null;
  if (Number.isInteger(participant.potUntukEvent)) return participant.potUntukEvent;
  const player = participant.player;
  return player && player.skillPot !== undefined ? player.skillPot : null;
}

/**
 * Pure. Validates the body shape (not membership).
 * @returns {Array<{participantId:number, pot:number|null}>}
 */
function validasiBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw validationError(MSG.BODY_INVALID);
  }
  const list = body.pot;
  if (!Array.isArray(list) || list.length === 0) {
    throw validationError(MSG.BODY_INVALID);
  }
  if (list.length > MAX_POT_PER_REQUEST) {
    throw validationError(MSG.TOO_MANY);
  }
  const seen = new Set();
  return list.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw validationError(MSG.ITEM_INVALID);
    }
    const { participantId } = item;
    if (!Number.isInteger(participantId) || participantId < 1) {
      throw validationError(MSG.ITEM_INVALID);
    }
    // `pot` must be sent explicitly; undefined is not "follow master".
    if (!Object.prototype.hasOwnProperty.call(item, "pot") || !isValidPot(item.pot)) {
      throw validationError(MSG.ITEM_INVALID);
    }
    if (seen.has(participantId)) {
      throw validationError(MSG.DUPLICATE);
    }
    seen.add(participantId);
    return { participantId, pot: item.pot };
  });
}

/** Pure. Response item. */
function formatPot(row) {
  return {
    participantId: row.id,
    playerId: row.playerId,
    potUntukEvent: Number.isInteger(row.potUntukEvent) ? row.potUntukEvent : null,
    potEfektif: potEfektif(row),
  };
}

/**
 * Pure. Groups the items whose value changes by the new pot value.
 * Order: pot 1..5, then null; ids in request order.
 * @returns {Array<{pot:number|null, ids:number[]}>}
 */
function groupChanges(items, byId) {
  const map = new Map();
  for (const item of items) {
    const row = byId.get(item.participantId);
    const lama = row && Number.isInteger(row.potUntukEvent) ? row.potUntukEvent : null;
    if (lama === item.pot) continue;
    if (!map.has(item.pot)) map.set(item.pot, []);
    map.get(item.pot).push(item.participantId);
  }
  const order = (v) => (v === null ? Infinity : v);
  return [...map.entries()]
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([pot, ids]) => ({ pot, ids }));
}

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

/**
 * PUT /api/events/:id/pot (admin).
 * @returns {Promise<Array<{participantId, playerId, potUntukEvent, potEfektif}>>}
 *   every participant of the event (ordered by id), read after commit
 */
async function simpanPotEvent(eventIdParam, body, deps = {}) {
  const eventId = parseEventId(eventIdParam);
  const items = validasiBody(body);
  const prisma = getPrisma(deps);

  try {
    await prisma.$transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (!isFootballEvent(event)) throw validationError(MSG.NOT_FOOTBALL);

      const rows = await tx.eventParticipant.findMany({
        where: { eventId },
        select: { id: true, eventId: true, potUntukEvent: true },
      });
      // Explicit eventId check: a participant of another event is "not found".
      const byId = new Map(
        (rows || []).filter((r) => r && r.eventId === eventId).map((r) => [r.id, r]),
      );
      // Membership first: with unique participantIds, an id that is not a
      // participant of this event is the only way the list can be longer
      // than the participant list, so this also covers "too many" (404).
      for (const item of items) {
        if (!byId.has(item.participantId)) throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
      }

      // All checks passed; only rows whose value changes are written, grouped
      // by the new value (at most POT_MAX - POT_MIN + 2 updateMany queries).
      const groups = groupChanges(items, byId);
      for (const { pot, ids } of groups) {
        const result = await tx.eventParticipant.updateMany({
          where: { id: { in: ids }, eventId },
          data: { potUntukEvent: pot },
        });
        // A row vanished between the read and the write (should not happen
        // while the event row is locked): throw to roll the transaction back.
        if (!result || result.count !== ids.length) {
          throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
        }
      }
    }, TX_OPTIONS);
  } catch (err) {
    if (err && err.code === "P2025") throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
    throw err;
  }

  // Read after commit (S2): the event row lock is held only for the writes.
  const rows = await prisma.eventParticipant.findMany({
    where: { eventId },
    select: {
      id: true,
      eventId: true,
      playerId: true,
      potUntukEvent: true,
      player: { select: { skillPot: true } },
    },
    orderBy: { id: "asc" },
  });
  return (rows || []).filter((r) => r && r.eventId === eventId).map(formatPot);
}

module.exports = {
  MAX_ID,
  POT_MIN,
  POT_MAX,
  MAX_POT_PER_REQUEST,
  MSG,
  isValidPot,
  potEfektif,
  validasiBody,
  formatPot,
  groupChanges,
  simpanPotEvent,
};
