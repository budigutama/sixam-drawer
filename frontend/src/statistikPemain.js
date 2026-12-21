/**
 * Statistik pertandingan pemain (F5b), dari `statistikTotal` / `statistik` di /me/profile.
 * Dipakai bersama oleh Profil Saya dan Beranda member.
 */

/** Statistik hitungan (tanpa MOTM). */
export const STATISTIK_FIELDS = Object.freeze([
  { key: "gol", label: "Gol" },
  { key: "assist", label: "Assist" },
  { key: "golBunuhDiri", label: "Gol bunuh diri" },
  { key: "kartuKuning", label: "Kartu kuning" },
  { key: "kartuMerah", label: "Kartu merah" },
]);

/** Semua kotak statistik total, termasuk MOTM di akhir. */
export const STATISTIK_TOTAL_FIELDS = Object.freeze([...STATISTIK_FIELDS, { key: "motm", label: "MOTM" }]);

/** Angka statistik total yang aman ditampilkan: bilangan bulat >= 0, selain itu 0. */
export function nilaiStatistik(total, key) {
  const n = total && typeof total === "object" ? total[key] : undefined;
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}
