/**
 * Email pemain (rencana 2026-12-20). Optional, not unique (P2).
 * Same privacy as noHp: admin only, plus the player's own email in
 * GET /api/me/profile (playerPrivacy.PRIVATE_PLAYER_FIELDS).
 */

const { validationError } = require("./errors");

const MAKS_EMAIL = 254;
const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// C0 control characters and DEL (not all of them are \s, e.g. \u0000, \u007f).
const POLA_KARAKTER_KONTROL = /[\u0000-\u001f\u007f]/;
const PESAN_EMAIL_TIDAK_VALID = "Email tidak valid.";

/**
 * Pure. Normalises an email for writes: trimmed and lower-cased; undefined,
 * null, '' and whitespace -> null.
 * @returns {string|null}
 * @throws 400 "Email tidak valid." for a non-string, too long (> 254),
 *   malformed value, or one with a control character (U+0000-U+001F, U+007F)
 */
function normalisasiEmail(email) {
  if (email === undefined || email === null) return null;
  if (typeof email !== "string") throw validationError(PESAN_EMAIL_TIDAK_VALID);
  const bersih = email.trim().toLowerCase();
  if (bersih === "") return null;
  if (bersih.length > MAKS_EMAIL || POLA_KARAKTER_KONTROL.test(bersih) || !POLA_EMAIL.test(bersih)) {
    throw validationError(PESAN_EMAIL_TIDAK_VALID);
  }
  return bersih;
}

/** true when normalisasiEmail would accept the value. */
function emailValid(email) {
  try {
    normalisasiEmail(email);
    return true;
  } catch {
    return false;
  }
}

module.exports = { MAKS_EMAIL, POLA_EMAIL, POLA_KARAKTER_KONTROL, PESAN_EMAIL_TIDAK_VALID, normalisasiEmail, emailValid };
