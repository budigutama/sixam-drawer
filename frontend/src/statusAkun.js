// Logika murni status verifikasi akun member (rencana 2026-12-20). Tanpa React, tanpa DOM, tanpa API.
// Server tetap penentu akhir: daftar event dan pesan merchandise ditolak 403 BELUM_TERVERIFIKASI.

export const KODE_BELUM_TERVERIFIKASI = "BELUM_TERVERIFIKASI";

/** Banner di Beranda dan Profil Saya. */
export const PESAN_BELUM_TERVERIFIKASI =
  "Akun Anda belum diverifikasi admin. Anda belum bisa mendaftar event dan memesan merchandise. " +
  "Hubungi admin untuk verifikasi.";

/** Alasan singkat di samping tombol yang dinonaktifkan. */
export const ALASAN_BELUM_TERVERIFIKASI = "Akun belum diverifikasi";

/**
 * true hanya bila server menyatakan akun belum diverifikasi (`terverifikasi === false`
 * dari login atau GET /me). Field yang tidak ada (sesi lama) dianggap terverifikasi;
 * server tetap menolak bila ternyata belum.
 */
export function belumTerverifikasi(user) {
  return Boolean(user) && user.terverifikasi === false;
}

/** true bila galat API adalah 403 BELUM_TERVERIFIKASI. */
export function galatBelumTerverifikasi(err) {
  return Boolean(err) && err.status === 403 && err.data?.code === KODE_BELUM_TERVERIFIKASI;
}

// --- Akun klaim pemain (rencana 2026-12-28, K3) ---
// Akun yang dibuat lewat layar "Buat akun untuk nomor ini" tidak bisa login sampai disetujui admin:
// login dibalas 403 dan token lama di route terlindungi dibalas 401, keduanya dengan code ini.
export const KODE_KLAIM_MENUNGGU_PERSETUJUAN = "KLAIM_MENUNGGU_PERSETUJUAN";

/** Pesan di halaman login untuk akun klaim yang belum disetujui admin. */
export const PESAN_KLAIM_MENUNGGU_PERSETUJUAN =
  "Akun Anda menunggu persetujuan admin. Anda bisa masuk setelah disetujui.";
