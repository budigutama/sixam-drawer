// Logika murni pencarian di Kelola User. Tanpa React, tanpa DOM, tanpa API.
import { normalisasiCari } from "./tabelPemain";

/**
 * Saring user berdasarkan username ATAU nama pemain terhubung (`user.player?.nama`),
 * tidak peka huruf besar/kecil dan aksen. Kata kunci kosong -> salinan semua user.
 * Null-safe (users bukan array -> []), tidak memutasi masukan, urutan dipertahankan.
 */
export function saringUser(users, cari) {
  const daftar = Array.isArray(users) ? users.filter(Boolean) : [];
  const kunci = normalisasiCari(cari);
  if (!kunci) return daftar;
  return daftar.filter(
    (u) => normalisasiCari(u.username).includes(kunci) || normalisasiCari(u.player?.nama).includes(kunci),
  );
}

// --- Status akun (rencana 2026-12-20): Unverified / Aktif / Nonaktif ---

export const STATUS_USER = Object.freeze({ UNVERIFIED: "unverified", AKTIF: "aktif", NONAKTIF: "nonaktif" });
export const LABEL_STATUS_USER = Object.freeze({ unverified: "Unverified", aktif: "Aktif", nonaktif: "Nonaktif" });

/** Nilai ?filter=... untuk saring Unverified. "menunggu" (tautan lama) tetap diterima. */
export const FILTER_UNVERIFIED = "unverified";
const ALIAS_FILTER_UNVERIFIED = Object.freeze(["unverified", "menunggu"]);

/** true bila nilai query ?filter=... berarti saring Unverified. */
export function filterUnverified(nilai) {
  return ALIAS_FILTER_UNVERIFIED.includes(nilai);
}

/**
 * true bila akun daftar mandiri belum diverifikasi admin (`daftarMandiri && !disetujuiPada`),
 * aktif atau nonaktif. Hanya akun ini yang mendapat tombol Verifikasi dan Tolak.
 */
export function perluVerifikasi(user) {
  return Boolean(user) && user.daftarMandiri === true && !user.disetujuiPada;
}

/**
 * Status akun: `status` dari server bila dikenal; bila tidak ada (respons lama),
 * diturunkan dengan aturan yang sama dengan server (backend/services/statusAkun.js).
 */
export function statusUser(user) {
  if (!user) return STATUS_USER.NONAKTIF;
  if (Object.prototype.hasOwnProperty.call(LABEL_STATUS_USER, user.status)) return user.status;
  if (user.isActive !== true) return STATUS_USER.NONAKTIF;
  return perluVerifikasi(user) ? STATUS_USER.UNVERIFIED : STATUS_USER.AKTIF;
}

/** Jumlah akun yang perlu diverifikasi. Null-safe. Dipakai saring Kelola User dan Beranda admin. */
export function hitungPerluVerifikasi(users) {
  return Array.isArray(users) ? users.filter(perluVerifikasi).length : 0;
}

/**
 * Saring Kelola User: kata kunci (lihat saringUser) lalu, bila `hanyaUnverified`,
 * hanya akun yang perlu diverifikasi. Urutan dipertahankan.
 */
export function saringUserLengkap(users, cari, hanyaUnverified = false, hanyaMintaReset = false) {
  let hasil = saringUser(users, cari);
  if (hanyaUnverified) hasil = hasil.filter(perluVerifikasi);
  // Fungsi dideklarasikan di bawah (hoisting), aman dipakai di sini.
  if (hanyaMintaReset) hasil = hasil.filter(mintaResetPassword);
  return hasil;
}

// --- Permintaan reset password (rencana 2026-12-23) ---

/** Nilai ?filter=... untuk saring akun yang meminta reset password. */
export const FILTER_MINTA_RESET = "reset-password";

/** true bila nilai query ?filter=... berarti saring permintaan reset password. */
export function filterMintaReset(nilai) {
  return nilai === FILTER_MINTA_RESET;
}

/** true bila akun punya permintaan reset password berstatus menunggu (dari GET /users). */
export function mintaResetPassword(user) {
  return Boolean(user) && user.permintaanResetMenunggu === true;
}

/** Jumlah akun dengan permintaan reset password menunggu. Null-safe. */
export function hitungPermintaanReset(users) {
  return Array.isArray(users) ? users.filter(mintaResetPassword).length : 0;
}

// --- Klaim pemain (rencana 2026-12-28, K5) ---

/**
 * true bila akun dibuat lewat klaim pemain (nomor pemain yang sudah ada) dan belum diverifikasi.
 * Admin perlu mengecek ke pemilik nomor yang tercatat di data pemain sebelum menyetujui.
 */
export function klaimMenunggu(user) {
  return perluVerifikasi(user) && user.klaimPemain === true;
}

/**
 * true bila klaim belum diverifikasi tetapi No. HP pemain sudah berubah sejak klaim, atau pemainnya sudah tidak
 * ada (`klaimNomorBerbeda` dari GET /users, rencana 2026-12-28 K10). Verifikasi pasti ditolak server (409):
 * admin sebaiknya menolak klaim ini.
 */
export function klaimNomorBerbeda(user) {
  return klaimMenunggu(user) && user.klaimNomorBerbeda === true;
}

/** true bila permintaan reset password milik akun klaim yang masih menunggu persetujuan (K12). */
export function permintaanAkunKlaim(permintaan) {
  return Boolean(permintaan) && permintaan.akunKlaimMenunggu === true;
}
