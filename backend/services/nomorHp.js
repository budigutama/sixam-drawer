/**
 * Nomor HP (daftar member mandiri, rencana 2026-12-19).
 * Pure functions, no Prisma.
 *
 * Accepted input (spaces and hyphens are removed first):
 *   08xxxxxxxx, 628xxxxxxxx, +628xxxxxxxx
 * Canonical form: 08xxxxxxxx, valid when it matches ^08\d{8,12}$ (the same
 * rule as playerService, `^(08|\+62)\d{8,12}$`, applied to the canonical
 * form). Equivalent forms (for unique lookups in players.no_hp and
 * users.username): 08x..., +628x..., 628x..., +6208x... (the last one also
 * passes the playerService rule: "+62" followed by "08..." digits, so an
 * admin may have stored it that way).
 */

const MAKS_PANJANG_INPUT = 32; // longer input is rejected before any work
const POLA_KANONIK = /^08\d{8,12}$/;
const PESAN_TIDAK_VALID = "Nomor HP tidak valid. Gunakan format 08..., 628..., atau +628...";

/**
 * @param {unknown} input
 * @returns {string|null} canonical 08... or null when the input is not a valid number
 */
function normalisasiNoHp(input) {
  if (typeof input !== "string" || input.length > MAKS_PANJANG_INPUT) return null;
  const teks = input.trim().replace(/[\s-]+/g, "");
  let kanonik;
  if (teks.startsWith("+62")) kanonik = "0" + teks.slice(3);
  else if (teks.startsWith("62")) kanonik = "0" + teks.slice(2);
  else kanonik = teks;
  return POLA_KANONIK.test(kanonik) ? kanonik : null;
}

/**
 * Every stored form of one canonical number: [08..., +628..., 628..., +6208...].
 * @param {string} kanonik result of normalisasiNoHp
 */
function bentukSetara(kanonik) {
  if (typeof kanonik !== "string" || !POLA_KANONIK.test(kanonik)) return [];
  const tanpaNol = kanonik.slice(1); // 8...
  return [kanonik, "+62" + tanpaNol, "62" + tanpaNol, "+62" + kanonik];
}

/**
 * @returns {{kanonik:string, setara:string[]}|null}
 */
function uraiNoHp(input) {
  const kanonik = normalisasiNoHp(input);
  if (kanonik === null) return null;
  return { kanonik, setara: bentukSetara(kanonik) };
}

module.exports = {
  MAKS_PANJANG_INPUT,
  POLA_KANONIK,
  PESAN_TIDAK_VALID,
  normalisasiNoHp,
  bentukSetara,
  uraiNoHp,
};
