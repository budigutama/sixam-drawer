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
