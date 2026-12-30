/**
 * Props tombol yang sedang memproses: kelas `.sedang-memuat` (spinner, animasi.css) + aria-busy.
 * Pakai: <button {...propMemuat(menyimpan, "primary-action")} disabled={menyimpan}>.
 * `aktif` hanya true untuk tombol yang benar-benar memproses, bukan tombol lain yang ikut nonaktif.
 */
export function propMemuat(aktif, kelas = "") {
  if (!aktif) return { className: kelas || undefined };
  return { className: kelas ? `${kelas} sedang-memuat` : "sedang-memuat", "aria-busy": true };
}
