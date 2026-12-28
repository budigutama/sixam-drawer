// Logika murni halaman Daftar Member (/daftar). Tanpa React, tanpa DOM, tanpa API.
// Pemeriksaan di sini hanya untuk umpan balik cepat; server tetap memvalidasi ulang
// (backend/services/nomorHp.js dan daftarService.js).

export const POSISI_DAFTAR = Object.freeze(["GK", "DEF", "MID", "FW"]);
export const LABEL_POSISI_DAFTAR = Object.freeze({
  GK: "Kiper",
  DEF: "Bek",
  MID: "Gelandang",
  FW: "Penyerang",
});
export const MAKS_NAMA_DAFTAR = 100;
export const MIN_PASSWORD_DAFTAR = 8;
// Sama dengan MAKS_PANJANG_INPUT di backend/services/nomorHp.js.
export const MAKS_INPUT_NO_HP = 32;
export const PESAN_NO_HP_TIDAK_VALID = "Nomor HP tidak valid. Gunakan format 08..., 628..., atau +628...";

const POLA_KANONIK = /^08\d{8,12}$/;

/**
 * Normalisasi nomor HP seperti server: buang spasi dan tanda hubung, `+62`/`62` -> `0`.
 * @returns {string|null} bentuk `08...` atau null bila tidak valid.
 */
export function normalisasiNoHp(input) {
  if (typeof input !== "string" || input.length > MAKS_INPUT_NO_HP) return null;
  const teks = input.trim().replace(/[\s-]+/g, "");
  let kanonik;
  if (teks.startsWith("+62")) kanonik = "0" + teks.slice(3);
  else if (teks.startsWith("62")) kanonik = "0" + teks.slice(2);
  else kanonik = teks;
  return POLA_KANONIK.test(kanonik) ? kanonik : null;
}

/** Pesan galat nomor HP, atau "" bila valid. */
export function cekNoHp(input) {
  if (typeof input !== "string" || input.trim() === "") return "Nomor HP wajib diisi.";
  return normalisasiNoHp(input) ? "" : PESAN_NO_HP_TIDAK_VALID;
}

/**
 * Validasi isian langkah 2. Mengembalikan pesan galat pertama, atau "" bila semua valid.
 * Panjang nama dihitung per karakter (code point), sama dengan server.
 */
export function cekIsianDaftar({ nama, posisiDefault, password, ulangiPassword } = {}) {
  const namaBersih = typeof nama === "string" ? nama.trim() : "";
  if (!namaBersih) return "Nama wajib diisi.";
  if (Array.from(namaBersih).length > MAKS_NAMA_DAFTAR) {
    return `Nama maksimal ${MAKS_NAMA_DAFTAR} karakter.`;
  }
  if (!POSISI_DAFTAR.includes(posisiDefault)) return "Pilih posisi favorit.";
  return cekPasswordDaftar({ password, ulangiPassword });
}

/**
 * Validasi password + ulangi password (form daftar dan layar buat akun untuk nomor yang sudah dikenal).
 * Mengembalikan pesan galat, atau "" bila valid.
 */
export function cekPasswordDaftar({ password, ulangiPassword } = {}) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_DAFTAR) {
    return `Password minimal ${MIN_PASSWORD_DAFTAR} karakter.`;
  }
  if (password !== ulangiPassword) return "Ulangi password tidak sama dengan password.";
  return "";
}

/**
 * Teks tunggu untuk 429 dari detik `retryAfter`. Detik tidak valid -> pesan umum.
 * Dibulatkan ke atas ke menit (minimal 1).
 */
export function teksCobaLagi(detik) {
  const n = Number(detik);
  if (!Number.isFinite(n) || n <= 0) return "Terlalu banyak percobaan. Silakan coba lagi nanti.";
  const menit = Math.max(1, Math.ceil(n / 60));
  return `Terlalu banyak percobaan. Silakan coba lagi dalam sekitar ${menit} menit.`;
}
