// Logika murni fitur lupa password (rencana 2026-12-23). Tanpa React, tanpa DOM, tanpa API.
// - Halaman publik /lupa-password: pesan tetap dan pesan 429.
// - Kelola User: nomor WhatsApp (format 62...), teks pesan password sementara, tautan wa.me.
import { normalisasiNoHp } from "./daftar";

/** Jawaban server untuk POST /lupa-password (dipakai bila server tidak mengirim `pesan`). */
export const PESAN_PERMINTAAN_TERKIRIM =
  "Permintaan terkirim. Admin akan mengirim password baru lewat WhatsApp ke nomor ini.";

/** Pesan 429 di halaman lupa password. */
export const PESAN_TERLALU_BANYAK_PERMINTAAN = "Terlalu banyak permintaan, coba lagi nanti.";

/**
 * Nomor HP untuk wa.me: bentuk `62...` tanpa `+`. Menerima `08...`, `+62...`, `62...`
 * (spasi/tanda hubung diabaikan). Tidak valid atau kosong -> null.
 */
export function nomorWhatsApp(noHp) {
  const kanonik = normalisasiNoHp(typeof noHp === "string" ? noHp : "");
  return kanonik ? `62${kanonik.slice(1)}` : null;
}

/**
 * Tautan wa.me dengan pesan. Nomor tidak valid/null -> `https://wa.me/?text=...`
 * (admin memilih kontak sendiri di WhatsApp).
 */
export function tautanWhatsAppKe(noHp, teks) {
  const nomor = nomorWhatsApp(noHp);
  return `https://wa.me/${nomor || ""}?text=${encodeURIComponent(String(teks ?? ""))}`;
}

/**
 * Teks pesan WhatsApp berisi password sementara.
 * @param {{nama?: string|null, username: string, passwordSementara: string, linkAplikasi?: string}} p
 */
export function teksPesanPasswordSementara({ nama, username, passwordSementara, linkAplikasi } = {}) {
  const sapaan = typeof nama === "string" && nama.trim() ? `Halo ${nama.trim()},` : "Halo,";
  const baris = [
    sapaan,
    "",
    "Password akun 6AM Football Community Anda sudah di-reset.",
    `Username: ${username ?? ""}`,
    `Password sementara: ${passwordSementara ?? ""}`,
  ];
  if (linkAplikasi) baris.push(`Login di: ${linkAplikasi}`);
  baris.push("", "Password sementara berlaku 48 jam. Setelah login, Anda wajib membuat password baru (minimal 8 karakter).");
  return baris.join("\n");
}

/**
 * Nomor HP tujuan WhatsApp untuk sebuah akun: `noHp` pemain bila ada, selain itu
 * username bila berupa nomor HP valid (akun daftar mandiri). Tidak ada -> null.
 */
export function noHpAkun(noHpPemain, username) {
  if (nomorWhatsApp(noHpPemain)) return noHpPemain;
  if (nomorWhatsApp(username)) return username;
  return null;
}
