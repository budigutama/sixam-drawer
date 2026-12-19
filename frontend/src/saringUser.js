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

/** true bila akun daftar mandiri masih menunggu persetujuan admin (flag dari server). */
export function menungguPersetujuan(user) {
  return Boolean(user) && user.menungguPersetujuan === true;
}

/** Jumlah user yang menunggu persetujuan. Null-safe. */
export function hitungMenunggu(users) {
  return Array.isArray(users) ? users.filter(menungguPersetujuan).length : 0;
}

/**
 * Saring Kelola User: kata kunci (lihat saringUser) lalu, bila `hanyaMenunggu`,
 * hanya akun yang menunggu persetujuan. Urutan dipertahankan.
 */
export function saringUserLengkap(users, cari, hanyaMenunggu = false) {
  const hasil = saringUser(users, cari);
  return hanyaMenunggu ? hasil.filter(menungguPersetujuan) : hasil;
}
