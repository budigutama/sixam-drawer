// Animasi ikon tombol di layar sentuh. `:active` hanya hidup selama jari menempel, jadi ketukan cepat
// akan memotong animasi. Kelas ini dipasang saat jari menyentuh tombol dan dilepas setelah satu putaran.
// Hanya menambah kelas tampilan pada <svg>; klik tidak dicegah atau ditunda.
const KELAS = "ikon-berjalan";
// Perangkat ber-mouse sudah memutar animasi lewat :hover (syarat sama dengan animasi.css). Jangan pasang kelas
// juga: animasi yang sama tidak diputar ulang, sehingga animationend tidak datang dan kelas tertinggal.
const PERANGKAT_HOVER = "(hover: hover) and (pointer: fine)";

function saatSentuh(e) {
  if (window.matchMedia?.(PERANGKAT_HOVER).matches) return;
  const tombol = e.target.closest?.("button, a");
  if (!tombol || tombol.disabled) return;
  tombol.querySelector(".ikon-animasi")?.classList.add(KELAS);
}

// Semua bagian satu ikon berdurasi sama, jadi event pertama = seluruh ikon selesai.
function saatSelesai(e) {
  e.target.closest?.(`.${KELAS}`)?.classList.remove(KELAS);
}

export function mulaiAnimasiIkon() {
  document.addEventListener("pointerdown", saatSentuh, { passive: true });
  document.addEventListener("animationend", saatSelesai);
  // Animasi batal (mis. tombol disembunyikan di tengah putaran): kelas tetap dilepas.
  document.addEventListener("animationcancel", saatSelesai);
}
