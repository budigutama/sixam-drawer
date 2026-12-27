/**
 * Dokumentasi Service
 * Documentation links (photo/video albums, Drive folders, YouTube, ...) per
 * event, for football and non-football events.
 *
 * Pure helpers (T1) need no Prisma and no clock. The DB functions (T2) take
 * `deps = { prisma }` for tests (plan docs/rencana/2026-12-14-link-dokumentasi-event.md).
 *
 * Data rules:
 * - Only https links are stored (A3), normalized with new URL(...).href so the
 *   UNIQUE (event_id, url) constraint compares the same form (A7).
 * - The raw string is checked strictly before parsing: it must start with the
 *   lowercase "https://" and may not contain whitespace or control
 *   characters anywhere (the WHATWG parser would otherwise silently strip
 *   leading spaces, tabs and newlines, e.g. "java\tscript:").
 * - judul is optional plain text (A4) without control or zero-width
 *   characters, and not made only of invisible characters (R1);
 *   jenis is foto / video / lainnya (A5).
 * - Members never get dibuatOleh (A12).
 */

const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { KAP, bisa } = require("./kapabilitas");
const { isHiddenFor, lockEvent } = require("./registrationService");

const JENIS = Object.freeze(["foto", "video", "lainnya"]);
const JENIS_DEFAULT = "lainnya";

const MAKS_LINK = 20; // A6, per event
const MAKS_URL = 2048; // A3, normalized href
const MAKS_JUDUL = 120; // A4
const MIN_URUTAN = 1;
const MAKS_URUTAN = 1000;

// Raw input longer than this is rejected before parsing (the normalized href
// is still checked against MAKS_URL afterwards).
const MAKS_URL_MENTAH = MAKS_URL * 4;

const MSG = Object.freeze({
  EVENT_NOT_FOUND: "Event not found",
  DOC_NOT_FOUND: "Documentation link not found",
  URL_REQUIRED: "url is required.",
  URL_INVALID: "url must be a valid https link.",
  URL_TOO_LONG: `url must be at most ${MAKS_URL} characters.`,
  JUDUL_INVALID: `judul must be text of at most ${MAKS_JUDUL} characters.`,
  JENIS_INVALID: `jenis must be one of: ${JENIS.join(", ")}`,
  URUTAN_INVALID: `urutan must be a whole number from ${MIN_URUTAN} to ${MAKS_URUTAN}.`,
  BODY_EMPTY: "Nothing to update.",
  LIMIT_REACHED: `An event can have at most ${MAKS_LINK} documentation links.`,
  DUPLICATE_URL: "This link is already saved for this event.",
  // T2: body is not a JSON object (array, string, ...).
  BODY_INVALID: "Request body must be an object.",
});

const HTTPS_PREFIX = "https://";

// Whitespace, C0/C1 control characters, zero-width and bidi control
// characters, BOM, and backslash (the parser turns "\" into "/").
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG_URL = /[\s\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁯﻿\\]/;

// Control characters (including newline and tab) are not allowed in judul.
// eslint-disable-next-line no-control-regex
const KARAKTER_KONTROL = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;

// Zero-width / invisible format characters (R1), same set as validasiUrl:
// U+200B-U+200F (ZWSP, ZWNJ, ZWJ, LRM, RLM), U+2060-U+2064 (word joiner,
// invisible operators), U+2066-U+206F (bidi isolates, deprecated formats) and
// U+FEFF (BOM). Checked on the UNtrimmed value, because String#trim removes
// U+FEFF and would otherwise turn "﻿" into an empty judul silently.
const KARAKTER_TAK_TERLIHAT = /[​-‏⁠-⁤⁦-⁯﻿]/;

// Characters that render as blank but are not matched by \s or the sets
// above (soft hyphen, combining grapheme joiner, Hangul fillers, Mongolian
// vowel separator, Braille blank). A judul made only of these and
// whitespace looks empty and is rejected.
const HANYA_TAK_TERLIHAT = /^[\s­͏ᅟᅠ᠎⠀ㅤﾠ]+$/;

/** Number of Unicode code points (what Postgres char_length counts). */
function panjangKarakter(s) {
  return Array.from(s).length;
}

/**
 * Checks a documentation URL (A3).
 * @param {unknown} value raw value from the request body
 * @returns {string} the normalized href (new URL(value).href)
 * @throws ServiceError 400 with MSG.URL_REQUIRED / URL_INVALID / URL_TOO_LONG
 */
function validasiUrl(value) {
  if (value === undefined || value === null) throw validationError(MSG.URL_REQUIRED);
  if (typeof value !== "string") throw validationError(MSG.URL_INVALID);
  const raw = value.trim();
  if (raw === "") throw validationError(MSG.URL_REQUIRED);
  // Checked on the untrimmed value: leading/trailing whitespace is rejected,
  // not silently removed.
  if (KARAKTER_TERLARANG_URL.test(value)) throw validationError(MSG.URL_INVALID);
  if (raw.length > MAKS_URL_MENTAH) throw validationError(MSG.URL_TOO_LONG);
  // Case-sensitive: "HTTPS://", "//host", "https:host", "https:/host" fail.
  if (!raw.startsWith(HTTPS_PREFIX)) throw validationError(MSG.URL_INVALID);

  // Authority = text between "https://" and the first "/", "?" or "#".
  const sisa = raw.slice(HTTPS_PREFIX.length);
  const authority = sisa.split(/[/?#]/, 1)[0];
  // Empty authority ("https:///x", "https://?q") or userinfo ("user@", "@").
  if (authority === "" || authority.includes("@")) throw validationError(MSG.URL_INVALID);

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw validationError(MSG.URL_INVALID);
  }
  if (parsed.protocol !== "https:") throw validationError(MSG.URL_INVALID);
  if (!parsed.hostname) throw validationError(MSG.URL_INVALID);
  if (parsed.username !== "" || parsed.password !== "") throw validationError(MSG.URL_INVALID);

  const href = parsed.href;
  if (!href.startsWith(HTTPS_PREFIX)) throw validationError(MSG.URL_INVALID);
  if (panjangKarakter(href) > MAKS_URL) throw validationError(MSG.URL_TOO_LONG);
  return href;
}

/**
 * Checks judul (A4): optional plain text, trimmed, empty -> null.
 * @returns {string|null}
 */
function validasiJudul(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.JUDUL_INVALID);
  // Before trim: trim strips U+FEFF, so "﻿" must not become null.
  if (KARAKTER_TAK_TERLIHAT.test(value)) throw validationError(MSG.JUDUL_INVALID);
  const judul = value.trim();
  if (judul === "") return null;
  if (KARAKTER_KONTROL.test(judul)) throw validationError(MSG.JUDUL_INVALID);
  if (HANYA_TAK_TERLIHAT.test(judul)) throw validationError(MSG.JUDUL_INVALID);
  if (panjangKarakter(judul) > MAKS_JUDUL) throw validationError(MSG.JUDUL_INVALID);
  return judul;
}

/**
 * Checks jenis (A5): foto / video / lainnya; missing -> 'lainnya'.
 * @returns {string}
 */
function validasiJenis(value) {
  if (value === undefined || value === null) return JENIS_DEFAULT;
  if (typeof value !== "string" || !JENIS.includes(value.trim())) {
    throw validationError(MSG.JENIS_INVALID);
  }
  return value.trim();
}

/**
 * Checks urutan for PUT: whole number 1..1000, as a number or digit string.
 * @returns {number}
 */
function validasiUrutan(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\d+$/.test(value.trim())) n = Number(value.trim());
  if (!Number.isInteger(n) || n < MIN_URUTAN || n > MAKS_URUTAN) {
    throw validationError(MSG.URUTAN_INVALID);
  }
  return n;
}

/**
 * Response item for one row. dibuatOleh only with lihatDataPesertaInternal (A12).
 * @param {object} row dokumentasi_event row
 * @param {object|null} viewer req.user
 */
function susunItem(row, viewer) {
  const item = {
    id: row.id,
    url: row.url,
    judul: row.judul ?? null,
    jenis: row.jenis,
    urutan: row.urutan,
    createdAt: row.createdAt,
  };
  if (bisa(viewer, KAP.LIHAT_DATA_PESERTA_INTERNAL)) item.dibuatOleh = row.dibuatOleh ?? null;
  return item;
}

// ---------------------------------------------------------------------------
// DB functions (T2)
// ---------------------------------------------------------------------------
//
// Every write: prisma.$transaction(fn, TX_OPTIONS) -> lockEvent -> checks ->
// write. The list in the response is read AFTER commit with the plain client
// (S2), so the event row lock is held only for the lock + checks + write.
// No function here touches any other table than events (lock / read) and
// dokumentasi_event (K6).

/** Largest value of a Postgres INT4 (Prisma Int) column. */
const MAX_ID = 2147483647;

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function actorId(actor) {
  return actor && Number.isInteger(actor.id) ? actor.id : null;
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

/** Runs `fn(tx, event)` with the event row locked; maps Prisma codes. */
async function dalamTransaksi(prisma, eventId, fn) {
  try {
    return await prisma.$transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      await fn(tx, event);
      return event;
    }, TX_OPTIONS);
  } catch (err) {
    // UNIQUE (event_id, url) hit by a concurrent write (A7).
    if (err && err.code === "P2002") throw conflictError(MSG.DUPLICATE_URL);
    // Row to update/delete vanished meanwhile.
    if (err && err.code === "P2025") throw notFoundError(MSG.DOC_NOT_FOUND);
    // FK: the event was deleted meanwhile.
    if (err && err.code === "P2003") throw notFoundError(MSG.EVENT_NOT_FOUND);
    // P2028 (timeout) and anything else: toHttpError decides (503 / 500).
    throw err;
  }
}

/** Sorted response list, read with the plain client (after commit). */
async function daftarItem(client, eventId, viewer) {
  const rows = await client.dokumentasiEvent.findMany({
    where: { eventId },
    orderBy: [{ urutan: "asc" }, { id: "asc" }],
  });
  return [...(rows || [])]
    .sort((a, b) => a.urutan - b.urutan || a.id - b.id)
    .map((row) => susunItem(row, viewer));
}

/** A11: the link must belong to the event in the URL (404 otherwise). */
async function muatMilik(tx, eventId, dokumentasiId) {
  const row = await tx.dokumentasiEvent.findUnique({ where: { id: dokumentasiId } });
  if (!row || row.eventId !== eventId) throw notFoundError(MSG.DOC_NOT_FOUND);
  return row;
}

async function cekDuplikat(tx, eventId, url, kecualiId) {
  const where = { eventId, url };
  if (kecualiId !== undefined) where.NOT = { id: kecualiId };
  const sama = await tx.dokumentasiEvent.findFirst({ where, select: { id: true } });
  if (sama) throw conflictError(MSG.DUPLICATE_URL);
}

/** GET /api/events/:id/dokumentasi (member + admin). Draft -> 404 for members (A2). */
async function ambilDokumentasi(viewer, eventIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || isHiddenFor(viewer, event)) throw notFoundError(MSG.EVENT_NOT_FOUND);
  return daftarItem(prisma, eventId, viewer);
}

/**
 * POST /api/events/:id/dokumentasi (admin): { url, judul?, jenis? }.
 * Other body fields (eventId, id, dibuatOleh, urutan, ...) are ignored.
 */
async function tambahDokumentasi(actor, eventIdParam, body, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const url = validasiUrl(body.url);
  const judul = validasiJudul(body.judul);
  const jenis = validasiJenis(body.jenis);
  const prisma = getPrisma(deps);

  await dalamTransaksi(prisma, eventId, async (tx, event) => {
    const jumlah = await tx.dokumentasiEvent.count({ where: { eventId: event.id } });
    if (jumlah >= MAKS_LINK) throw conflictError(MSG.LIMIT_REACHED); // A6
    await cekDuplikat(tx, event.id, url); // A7
    const agg = await tx.dokumentasiEvent.aggregate({ where: { eventId: event.id }, _max: { urutan: true } });
    const urutanTerakhir = (agg && agg._max && agg._max.urutan) || 0;
    // Capped at MAKS_URUTAN (same range PUT accepts). urutan is not UNIQUE, so
    // a tie at the cap is fine: the list sorts by urutan, then id.
    const urutan = Math.min(urutanTerakhir + 1, MAKS_URUTAN);
    await tx.dokumentasiEvent.create({
      data: { eventId: event.id, url, judul, jenis, urutan, dibuatOleh: actorId(actor) },
    });
  });
  return daftarItem(prisma, eventId, actor);
}

/**
 * PUT /api/events/:id/dokumentasi/:dokumentasiId (admin).
 * Body: one or more of { url, judul, jenis, urutan }; other fields ignored.
 */
async function ubahDokumentasi(actor, eventIdParam, dokumentasiIdParam, body, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const dokumentasiId = parseId(dokumentasiIdParam, MSG.DOC_NOT_FOUND);
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const data = {};
  if (ada(body, "url")) data.url = validasiUrl(body.url);
  if (ada(body, "judul")) data.judul = validasiJudul(body.judul);
  if (ada(body, "jenis")) data.jenis = validasiJenis(body.jenis);
  if (ada(body, "urutan")) data.urutan = validasiUrutan(body.urutan);
  if (Object.keys(data).length === 0) throw validationError(MSG.BODY_EMPTY);
  const prisma = getPrisma(deps);

  await dalamTransaksi(prisma, eventId, async (tx, event) => {
    const row = await muatMilik(tx, event.id, dokumentasiId);
    if (data.url !== undefined && data.url !== row.url) {
      await cekDuplikat(tx, event.id, data.url, dokumentasiId);
    }
    await tx.dokumentasiEvent.update({ where: { id: dokumentasiId }, data });
  });
  return daftarItem(prisma, eventId, actor);
}

/** DELETE /api/events/:id/dokumentasi/:dokumentasiId (admin). */
async function hapusDokumentasi(actor, eventIdParam, dokumentasiIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const dokumentasiId = parseId(dokumentasiIdParam, MSG.DOC_NOT_FOUND);
  const prisma = getPrisma(deps);

  await dalamTransaksi(prisma, eventId, async (tx, event) => {
    await muatMilik(tx, event.id, dokumentasiId);
    await tx.dokumentasiEvent.delete({ where: { id: dokumentasiId } });
  });
  return daftarItem(prisma, eventId, actor);
}

module.exports = {
  JENIS,
  JENIS_DEFAULT,
  MAKS_LINK,
  MAKS_URL,
  MAKS_JUDUL,
  MIN_URUTAN,
  MAKS_URUTAN,
  MSG,
  validasiUrl,
  validasiJudul,
  validasiJenis,
  validasiUrutan,
  susunItem,
  // DB (T2)
  MAX_ID,
  ambilDokumentasi,
  tambahDokumentasi,
  ubahDokumentasi,
  hapusDokumentasi,
};
