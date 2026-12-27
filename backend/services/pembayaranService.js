/**
 * Pembayaran Service (HTM + status bayar, plan
 * docs/rencana/2026-12-14-form-event-htm-bayar.md, rules A7-A16).
 *
 * PUT /api/events/:id/participants/:participantId/pembayaran (admin only):
 * body { sudahBayar?, catatan? }, at least one of them.
 *
 * - sudahBayar: strict boolean (not "true" / 1) (A9).
 * - catatan: plain text, trimmed, empty -> null, at most 200 characters,
 *   no control characters except newline ("\r\n" is normalized to "\n") (A9).
 * - Other body fields (eventId, playerId, bayarDitandaiOleh, hadir, ...) are
 *   ignored, same as the dokumentasi endpoints: only the two allowed keys are
 *   ever copied into the update data, so nothing else can be mass-assigned.
 * - bayarDitandaiPada / bayarDitandaiOleh are set only when sudahBayar really
 *   changes; changing catatan alone leaves them as they are (A10).
 * - Runs in $transaction(..., TX_OPTIONS) with the event row locked first
 *   (lockEvent); the participant must belong to the event in the URL, else
 *   404 (A11). Not locked by attendance confirmation or status completed (A12).
 * - Changing sudahBayar is refused (409) while the event has an active
 *   keuangan posting (keuanganService.assertBolehUbahBayar); catatan is not.
 *
 * DB functions take `deps = { prisma, now }` for tests.
 */

const { validationError, notFoundError, TX_OPTIONS } = require("./errors");
const { lockEvent, isFootball } = require("./registrationService");
const { participantForViewer } = require("./attendancePrivacy");

/** Largest value of a Postgres INT4 (Prisma Int) column. */
const MAX_ID = 2147483647;
const MAKS_CATATAN = 200;

const MSG = Object.freeze({
  EVENT_NOT_FOUND: "Event not found",
  PARTICIPANT_NOT_FOUND: "Participant not found",
  BODY_INVALID: "Request body must be an object.",
  BODY_EMPTY: "Nothing to update. Send sudahBayar and/or catatan.",
  SUDAH_BAYAR_INVALID: "sudahBayar must be true or false.",
  CATATAN_INVALID: `catatan must be text of at most ${MAKS_CATATAN} characters (no control characters except new lines).`,
});

// C0 controls except "\n" (U+000A), DEL, C1 controls, line/paragraph
// separators, bidi marks (ALM, LRM, RLM) and bidi embedding/override/isolate
// characters.
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

// Characters that render as nothing: white space, format characters (Cf, e.g.
// U+200B), U+034F and the Hangul fillers. A note made only of these is empty.
const TAK_TERLIHAT = /[\s\p{Cf}\u034f\u115f\u1160\u3164\uffa0]/gu;

// With the u flag a valid surrogate pair is one code point; only a lone
// surrogate matches \p{Cs}.
const SURROGATE_TUNGGAL = /\p{Cs}/u;

/** Number of Unicode code points (what Postgres char_length counts). */
function panjangKarakter(s) {
  return Array.from(s).length;
}

/** Id from the URL: digits only, 1..MAX_ID, else 404 with `message` (A11). */
function parseId(value, message) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\d+$/.test(value)) n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_ID) throw notFoundError(message);
  return n;
}

function isBody(body) {
  return Boolean(body) && typeof body === "object" && !Array.isArray(body);
}

function ada(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

/** Strict boolean (A9). */
function validasiSudahBayar(value) {
  if (typeof value !== "boolean") throw validationError(MSG.SUDAH_BAYAR_INVALID);
  return value;
}

/**
 * catatan (A9, Q9): null or string; "\r\n" -> "\n", trimmed, empty -> null.
 * @returns {string|null}
 */
function validasiCatatan(value) {
  if (value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.CATATAN_INVALID);
  const catatan = value.replace(/\r\n/g, "\n").trim();
  if (catatan.replace(TAK_TERLIHAT, "") === "") return null;
  // Lone UTF-16 surrogates cannot be stored as valid UTF-8 text.
  if (SURROGATE_TUNGGAL.test(catatan)) throw validationError(MSG.CATATAN_INVALID);
  if (KARAKTER_TERLARANG.test(catatan)) throw validationError(MSG.CATATAN_INVALID);
  if (panjangKarakter(catatan) > MAKS_CATATAN) throw validationError(MSG.CATATAN_INVALID);
  return catatan;
}

/**
 * Validates the whole body. Only sudahBayar / catatan are read.
 * @returns {{sudahBayar?: boolean, catatan?: string|null}}
 */
function validasiBody(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const input = {};
  if (ada(body, "sudahBayar")) input.sudahBayar = validasiSudahBayar(body.sudahBayar);
  if (ada(body, "catatan")) input.catatan = validasiCatatan(body.catatan);
  if (Object.keys(input).length === 0) throw validationError(MSG.BODY_EMPTY);
  return input;
}

/**
 * Pure. Update data for the participant row. bayarDitandai* only when
 * sudahBayar changes (A10).
 */
function susunDataUpdate(participant, input, actorId, now) {
  const data = {};
  if (input.sudahBayar !== undefined && input.sudahBayar !== (participant.sudahBayar === true)) {
    data.sudahBayar = input.sudahBayar;
    data.bayarDitandaiPada = now;
    data.bayarDitandaiOleh = Number.isInteger(actorId) ? actorId : null;
  }
  if (input.catatan !== undefined) data.catatan = input.catatan;
  return data;
}

/**
 * Pure. HTM that applies to one participant (plan
 * docs/rencana/2026-12-18-form-event-htm-gk-min-poin.md, Q1/Q2):
 * - football event and posisi "GK" (posisiUntukEvent, the registration
 *   position): htmGk when set (0 = free), otherwise htm;
 * - everything else (other positions, non-football): htm.
 * @returns {number|null} null when the applicable price is not set
 */
function htmUntukPeserta(event, posisi) {
  if (!event || typeof event !== "object") return null;
  const htm = Number.isInteger(event.htm) ? event.htm : null;
  if (isFootball(event) && posisi === "GK" && Number.isInteger(event.htmGk)) {
    return event.htmGk;
  }
  return htm;
}

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

/**
 * PUT /api/events/:id/participants/:participantId/pembayaran (admin).
 * @param {{id:number}} actor req.user (admin)
 * @returns {Promise<object>} the participant row (with player), admin view
 */
async function ubahPembayaran(actor, eventIdParam, participantIdParam, body, deps = {}) {
  const { row } = await ubahPembayaranInti(actor, eventIdParam, participantIdParam, body, deps);
  return row;
}

/**
 * Same as ubahPembayaran, but the row is filtered for the actor exactly like
 * GET /api/events/:id/participants (attendancePrivacy.participantForViewer):
 * keuangan does not get the player's contact data, tglBergabung, etc. (rencana
 * 2026-12-27 T3). Admin gets the full row. Used by the HTTP route.
 */
async function ubahPembayaranUntukViewer(actor, eventIdParam, participantIdParam, body, deps = {}) {
  const { row, dikonfirmasi } = await ubahPembayaranInti(actor, eventIdParam, participantIdParam, body, deps);
  return participantForViewer(actor, row, dikonfirmasi);
}

async function ubahPembayaranInti(actor, eventIdParam, participantIdParam, body, deps) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const participantId = parseId(participantIdParam, MSG.PARTICIPANT_NOT_FOUND);
  const input = validasiBody(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const actorId = actor && Number.isInteger(actor.id) ? actor.id : null;
  // Attendance confirmation of the event (read under the lock; it is never
  // undone), decides whether `hadir` is shown to viewers without kelolaEvent.
  let dikonfirmasi = false;

  try {
    await prisma.$transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      dikonfirmasi = Boolean(event && event.kehadiranDikonfirmasiPada);
      const participant = await tx.eventParticipant.findUnique({ where: { id: participantId } });
      if (!participant || participant.eventId !== eventId) {
        throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
      }
      const data = susunDataUpdate(participant, input, actorId, now);
      // Keuangan (rencana 2026-12-21, P3): sudahBayar is locked while the
      // event's rekap is posted (HTM in the journal must match). catatan
      // alone is still allowed. Lazy require: keuanganService uses this module.
      if (data.sudahBayar !== undefined) {
        await require("./keuanganService").assertBolehUbahBayar(tx, eventId);
      }
      if (Object.keys(data).length > 0) {
        await tx.eventParticipant.update({ where: { id: participantId }, data });
      }
    }, TX_OPTIONS);
  } catch (err) {
    // Row deleted between the read and the update.
    if (err && err.code === "P2025") throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
    // P2028 (timeout) and anything else: toHttpError decides (503 / 500).
    throw err;
  }

  // Response read after commit (S2): the event row lock is held only for the
  // lock + check + write.
  const row = await prisma.eventParticipant.findUnique({
    where: { id: participantId },
    include: { player: true },
  });
  if (!row || row.eventId !== eventId) throw notFoundError(MSG.PARTICIPANT_NOT_FOUND);
  return { row, dikonfirmasi };
}

module.exports = {
  MAX_ID,
  MAKS_CATATAN,
  MSG,
  validasiSudahBayar,
  validasiCatatan,
  validasiBody,
  susunDataUpdate,
  htmUntukPeserta,
  ubahPembayaran,
  ubahPembayaranUntukViewer,
};
