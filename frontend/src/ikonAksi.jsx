// Ikon garis untuk tombol aksi tabel (SVG inline, warna mengikuti teks tombol).
// Dekoratif: nama aksi wajib ada di aria-label/title tombol. Dipakai di tabel Pemain, Kelola User,
// dan kartu daftar event (/events).
// Kelas `ikon-<nama>` dan `ikon-bagian` dipakai animasi di animasi.css.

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
      <path className="ikon-bagian ikon-belenggu" d="M8 11V7a4 4 0 0 1 8 0v4" />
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
  // Mata (lihat detail)
  detail: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  // Dua orang (peserta)
  peserta: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="M16 4.5a4 4 0 0 1 0 7" />
      <path d="M19 14.5a6 6 0 0 1 3 5.5v1" />
    </>
  ),
  // Kaos/jersey (tim dan drawing tim)
  tim: (
    <>
      <path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0Z" />
    </>
  ),
  // Bola (pertandingan)
  pertandingan: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7.5 4 3-1.5 4.5h-5L8 10.5Z" />
      <path d="M12 3v4.5M16 10.5l4.5-1.5M14.5 15l2.5 4M9.5 15 7 19M8 10.5 3.5 9" />
    </>
  ),
  // Kamera (dokumentasi)
  dokumentasi: (
    <>
      <path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  // Gembok terbuka (buka pendaftaran)
  gembokBuka: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path className="ikon-bagian ikon-belenggu" d="M8 11V7a4 4 0 0 1 7.5-2" />
      <path d="M12 15v2" />
    </>
  ),
  // Papan klip dengan centang (kehadiran)
  kehadiran: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1" />
      <path d="m9 13 2 2 4-4" />
    </>
  ),
  // Bendera finis (tandai event selesai)
  selesai: (
    <>
      <path d="M5 21V4" />
      <path className="ikon-bagian ikon-kain" d="M5 4h12l-2 4 2 4H5" />
    </>
  ),
  // Tumpukan koin (keuangan event)
  keuangan: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </>
  ),
  // Dua panah melingkar (ubah status event)
  ubahStatus: (
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
      <path d="M4 3v5h5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
      <path d="M20 21v-5h-5" />
    </>
  ),
  // Tiga titik (aksi lainnya)
  lainnya: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  // Tempat sampah (hapus)
  sampah: (
    <>
      <path className="ikon-bagian ikon-tutup" d="M4 7h16M9 7V4h6v3" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
    </>
  ),
};

/** Ikon aksi berdasarkan nama (`IKON`). Nama tidak dikenal -> null. */
export function IkonAksi({ nama }) {
  const isi = IKON[nama];
  if (!isi) return null;
  return (
    <svg {...svgProps} className={`ikon-animasi ikon-${nama}`}>
      {isi}
    </svg>
  );
}
