// Ikon garis untuk tombol aksi tabel (SVG inline, warna mengikuti teks tombol).
// Dekoratif: nama aksi wajib ada di aria-label/title tombol. Dipakai di tabel Pemain dan Kelola User.

const svgProps = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: "false",
};

const IKON = {
  // Lingkaran dicoret (nonaktifkan)
  blokir: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.6 5.6 12.8 12.8" />
    </>
  ),
  // Lingkaran dengan centang (aktifkan)
  centang: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.5 9.5" />
    </>
  ),
  // Gembok (reset password)
  kunci: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <path d="M12 15v2" />
    </>
  ),
  // Rantai (hubungkan ke pemain)
  tautan: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </>
  ),
  // Rantai putus (lepas pemain)
  tautanPutus: (
    <>
      <path d="m15.5 12.5 3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5" />
      <path d="m8.5 11.5-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
      <path d="M4 4l2 2M20 20l-2-2M9 3v2M3 9h2M15 21v-2M21 15h-2" />
    </>
  ),
  // Pensil (edit)
  pensil: (
    <>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  // Orang dengan tanda plus (buat akun)
  tambahOrang: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="M19 8v6M16 11h6" />
    </>
  ),
  // Orang dengan centang (verifikasi akun member daftar mandiri)
  verifikasi: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="m16 11 2 2 4-4" />
    </>
  ),
  // Orang dengan tanda silang (tolak pendaftaran member)
  tolak: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="m17 8 4 4M21 8l-4 4" />
    </>
  ),
  // Tempat sampah (hapus)
  sampah: (
    <>
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
      <path d="M9 7V4h6v3" />
    </>
  ),
};

/** Ikon aksi berdasarkan nama (`IKON`). Nama tidak dikenal -> null. */
export function IkonAksi({ nama }) {
  const isi = IKON[nama];
  if (!isi) return null;
  return <svg {...svgProps}>{isi}</svg>;
}
