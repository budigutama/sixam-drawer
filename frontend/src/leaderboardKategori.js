// Kategori leaderboard (rencana docs/rencana/2026-12-21-leaderboard-statistik.md).
// Modul murni: tanpa React dan tanpa akses API, diuji dari backend/tests/frontendLeaderboardStatistik.test.js.

/** Kategori default (tab Poin, endpoint lama /points/leaderboard). */
export const KATEGORI_DEFAULT = "poin";

/**
 * Daftar tab, berurutan. `kolom` = judul kolom nilai, `kolomSekunder` = kolom opsional,
 * `ikon` = bentuk ikon kecil (kelas CSS `ikon-lb-<ikon>`).
 */
export const KATEGORI_LEADERBOARD = [
  {
    kode: "poin",
    label: "Poin",
    kolom: "Poin",
    kolomSekunder: "Jumlah Hadir",
    ikon: "poin",
    kosong: "Belum ada poin pada periode ini.",
    belumAda: "Anda belum punya poin pada periode ini.",
  },
  {
    kode: "gol",
    label: "Gol",
    kolom: "Gol",
    kolomSekunder: "Jumlah Event",
    ikon: "bola",
    kosong: "Belum ada gol tercatat pada periode ini.",
    belumAda: "Anda belum mencetak gol pada periode ini.",
  },
  {
    kode: "assist",
    label: "Assist",
    kolom: "Assist",
    kolomSekunder: "Jumlah Event",
    ikon: "sepatu",
    kosong: "Belum ada assist tercatat pada periode ini.",
    belumAda: "Anda belum punya assist pada periode ini.",
  },
  {
    kode: "motm",
    label: "MOTM",
    kolom: "MOTM",
    kolomSekunder: "Jumlah Event",
    ikon: "bintang",
    kosong: "Belum ada MOTM tercatat pada periode ini.",
    belumAda: "Anda belum pernah menjadi MOTM pada periode ini.",
  },
  {
    kode: "kartu_kuning",
    label: "Kartu Kuning",
    kolom: "Kartu Kuning",
    kolomSekunder: "Jumlah Event",
    ikon: "kartu-kuning",
    kosong: "Belum ada kartu kuning tercatat pada periode ini.",
    belumAda: "Anda tidak mendapat kartu kuning pada periode ini.",
  },
  {
    kode: "kartu_merah",
    label: "Kartu Merah",
    kolom: "Kartu Merah",
    kolomSekunder: "Jumlah Event",
    ikon: "kartu-merah",
    kosong: "Belum ada kartu merah tercatat pada periode ini.",
    belumAda: "Anda tidak mendapat kartu merah pada periode ini.",
  },
];

/** Kode kategori yang dilayani GET /leaderboard/statistik (semua kecuali poin). */
export const KATEGORI_STATISTIK = KATEGORI_LEADERBOARD.filter((k) => k.kode !== KATEGORI_DEFAULT).map((k) => k.kode);

/** Info kategori; kode tidak dikenal -> kategori Poin. */
export function infoKategori(kode) {
  return KATEGORI_LEADERBOARD.find((k) => k.kode === kode) || KATEGORI_LEADERBOARD[0];
}

/**
 * Kategori dari nilai URL `?kategori=`. Kosong, tidak dikenal, atau bukan string -> "poin".
 * Pencocokan persis (huruf kecil), sama dengan validasi server.
 */
export function parseKategori(nilai) {
  if (typeof nilai !== "string") return KATEGORI_DEFAULT;
  return KATEGORI_LEADERBOARD.some((k) => k.kode === nilai) ? nilai : KATEGORI_DEFAULT;
}

/** Nilai angka dari satu baris peringkat: `totalPoin` (poin) atau `jumlah` (statistik). */
export function nilaiBaris(kode, row) {
  if (!row) return 0;
  const v = kode === KATEGORI_DEFAULT ? row.totalPoin : row.jumlah;
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/** Nilai kolom sekunder: `jumlahHadir` (poin) atau `jumlahEvent` (statistik). */
export function nilaiSekunder(kode, row) {
  if (!row) return 0;
  const v = kode === KATEGORI_DEFAULT ? row.jumlahHadir : row.jumlahEvent;
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/** "7 gol", "3 assist", "2 kali MOTM", "1 kartu kuning", "120 poin". */
export function teksJumlah(kode, n) {
  const angka = Number.isFinite(Number(n)) ? Number(n) : 0;
  switch (parseKategori(kode)) {
    case "gol":
      return `${angka} gol`;
    case "assist":
      return `${angka} assist`;
    case "motm":
      return `${angka} kali MOTM`;
    case "kartu_kuning":
      return `${angka} kartu kuning`;
    case "kartu_merah":
      return `${angka} kartu merah`;
    default:
      return `${angka} poin`;
  }
}

/**
 * Teks "Peringkat Anda" untuk baris milik sendiri, atau teks "belum ada" bila tidak masuk daftar.
 * Contoh: "Peringkat Anda: #3 dengan 7 gol."
 */
export function teksPeringkatSaya(kode, myRow) {
  const info = infoKategori(kode);
  if (!myRow) return info.belumAda;
  return `Peringkat Anda: #${myRow.rank} dengan ${teksJumlah(info.kode, nilaiBaris(info.kode, myRow))}.`;
}
