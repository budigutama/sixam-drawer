/**
 * Generic team drawing without an event (halaman /drawing, POST /api/randomize).
 *
 * Keputusan T7 (rencana 2026-12-27): "acak tanpa menyimpan". Staff with
 * drawingGenerik (admin, EO) may send the drawing configuration in the body
 * as { config: { jumlah_tim, clr, gk, pots } }; it is validated strictly and
 * used for this one draw only, never written to the config table. Without
 * `config` in the body the stored configuration is used (old behaviour).
 * Saving the configuration (POST /api/config) stays admin-only.
 */
const { validationError } = require("./errors");

const MIN_JUMLAH_TIM = 1;
const MAKS_JUMLAH_TIM = 20; // same limit as the form in PengaturanDrawing.jsx
const MAKS_POT = 20;
const MAKS_PANJANG_TEKS = 100;
const KUNCI_KONFIGURASI = ["jumlah_tim", "clr", "gk", "pots"];
const KUNCI_POT = ["name", "players"];
// Same position keys as randomizer.js; #CLR/#GK inside a pot are skipped there.
const POSISI_POT = ["#CLR", "#GK", "#DEF", "#MID", "#FW"];

const MSG = Object.freeze({
  BODY: "Body harus berupa objek; konfigurasi drawing dikirim di field config.",
  CONFIG: "config harus berupa objek { jumlah_tim, clr, gk, pots }.",
  KUNCI: (k) => `Field config tidak dikenal: ${k}.`,
  JUMLAH_TIM: `jumlah_tim harus bilangan bulat ${MIN_JUMLAH_TIM} sampai ${MAKS_JUMLAH_TIM}.`,
  DAFTAR: (nama) => `${nama} harus berupa daftar teks, paling banyak sebanyak jumlah_tim.`,
  TEKS: (nama) => `Setiap isi ${nama} harus teks paling panjang ${MAKS_PANJANG_TEKS} karakter.`,
  POTS: `pots harus berupa daftar berisi 1 sampai ${MAKS_POT} pot.`,
  POT: (i) => `Pot ke-${i + 1} harus berupa objek { name, players }.`,
  POT_KUNCI: (i, k) => `Pot ke-${i + 1} berisi field tidak dikenal: ${k}.`,
  POT_NAMA: (i) => `Nama pot ke-${i + 1} harus teks paling panjang ${MAKS_PANJANG_TEKS} karakter.`,
  POT_PEMAIN: (i) => `players pot ke-${i + 1} harus berupa objek per posisi (${POSISI_POT.join(", ")}).`,
  POT_POSISI: (i, k) => `Posisi tidak dikenal di pot ke-${i + 1}: ${k}.`,
});

const objekBiasa = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const kunciAsing = (obj, izin) => Object.keys(obj).find((k) => !izin.includes(k));

const teksValid = (v) => typeof v === "string" && v.length <= MAKS_PANJANG_TEKS;

/** Array of strings, at most `maks` items, each a string up to MAKS_PANJANG_TEKS. Copies. */
function daftarTeks(nilai, maks, nama) {
  if (!Array.isArray(nilai) || nilai.length > maks) throw validationError(MSG.DAFTAR(nama));
  if (!nilai.every(teksValid)) throw validationError(MSG.TEKS(nama));
  return [...nilai];
}

/**
 * Validates a drawing configuration and returns a clean copy with only the
 * known keys. Throws ServiceError 400 on any wrong shape, type or limit.
 * @returns {{jumlah_tim:number, clr:string[], gk:string[], pots:{name:string, players:Object<string,string[]>}[]}}
 */
function validasiKonfigurasiDrawing(config) {
  if (!objekBiasa(config)) throw validationError(MSG.CONFIG);
  const asing = kunciAsing(config, KUNCI_KONFIGURASI);
  if (asing !== undefined) throw validationError(MSG.KUNCI(asing));

  const n = config.jumlah_tim;
  if (!Number.isInteger(n) || n < MIN_JUMLAH_TIM || n > MAKS_JUMLAH_TIM) {
    throw validationError(MSG.JUMLAH_TIM);
  }

  const clr = daftarTeks(config.clr, n, "clr");
  const gk = daftarTeks(config.gk, n, "gk");

  if (!Array.isArray(config.pots) || config.pots.length < 1 || config.pots.length > MAKS_POT) {
    throw validationError(MSG.POTS);
  }
  const pots = config.pots.map((pot, i) => {
    if (!objekBiasa(pot)) throw validationError(MSG.POT(i));
    const asingPot = kunciAsing(pot, KUNCI_POT);
    if (asingPot !== undefined) throw validationError(MSG.POT_KUNCI(i, asingPot));
    if (!teksValid(pot.name)) throw validationError(MSG.POT_NAMA(i));
    if (!objekBiasa(pot.players)) throw validationError(MSG.POT_PEMAIN(i));
    const players = {};
    for (const [posisi, daftar] of Object.entries(pot.players)) {
      if (!POSISI_POT.includes(posisi)) throw validationError(MSG.POT_POSISI(i, posisi));
      players[posisi] = daftarTeks(daftar, n, `players ${posisi} pot ke-${i + 1}`);
    }
    return { name: pot.name, players };
  });

  return { jumlah_tim: n, clr, gk, pots };
}

/**
 * Picks the configuration for POST /api/randomize.
 * - body without `config` (or no body): null -> caller uses the stored config.
 * - body.config present: validated copy (400 when invalid). Nothing is saved.
 */
function konfigurasiDariBody(body) {
  if (body === undefined || body === null) return null;
  if (!objekBiasa(body)) throw validationError(MSG.BODY);
  if (!Object.prototype.hasOwnProperty.call(body, "config")) return null;
  return validasiKonfigurasiDrawing(body.config);
}

module.exports = {
  validasiKonfigurasiDrawing,
  konfigurasiDariBody,
  MIN_JUMLAH_TIM,
  MAKS_JUMLAH_TIM,
  MAKS_POT,
  MAKS_PANJANG_TEKS,
  MSG,
};
