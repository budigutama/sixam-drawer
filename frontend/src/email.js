// Logika murni email pemain (rencana 2026-12-20). Tanpa React, tanpa DOM, tanpa API.
// Cermin backend/services/emailPemain.js; server tetap memvalidasi ulang.

export const MAKS_EMAIL = 254;
export const PESAN_EMAIL_TIDAK_VALID = "Email tidak valid.";
const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalisasi email seperti server: dipangkas dan huruf kecil.
 * @returns {string|null} "" bila kosong (opsional), bentuk bersih bila valid, null bila tidak valid.
 */
export function normalisasiEmail(input) {
  if (input === undefined || input === null) return "";
  if (typeof input !== "string") return null;
  const bersih = input.trim().toLowerCase();
  if (bersih === "") return "";
  if (bersih.length > MAKS_EMAIL || !POLA_EMAIL.test(bersih)) return null;
  return bersih;
}

/** Pesan galat email, atau "" bila valid atau kosong (email opsional). */
export function cekEmail(input) {
  return normalisasiEmail(input) === null ? PESAN_EMAIL_TIDAK_VALID : "";
}
