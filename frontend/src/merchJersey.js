/**
 * Validasi pesanan merchandise di klien (rencana 2026-12-21-merchandise-foto-dan-jersey.md).
 * Modul murni (tanpa React/DOM) agar bisa diuji dari backend/tests/frontendMerchFotoJersey.test.js.
 * Batas dan pesan sama dengan server (backend/services/pesananMerchandiseService.js).
 */

export const JENIS_JERSEY = "jersey";
export const JENIS_LAINNYA = "lainnya";
export const PILIHAN_JENIS = [
  { value: JENIS_LAINNYA, label: "Lainnya" },
  { value: JENIS_JERSEY, label: "Jersey" },
];

export const MIN_JUMLAH = 1;
export const MAKS_JUMLAH = 20;
export const MAKS_KETERANGAN = 100;
export const MIN_NOMOR_PUNGGUNG = 0;
export const MAKS_NOMOR_PUNGGUNG = 99;
export const MAKS_NAMA_SET = 15;

const POLA_NAMA_SET = /^[A-Za-z0-9 .-]+$/;
// Sama dengan server: karakter kontrol / tak terlihat ditolak sebelum trim.
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG_NAMA_SET = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;
// Angka 0-99 tanpa nol di depan ("7", "10"; bukan "07"), sama dengan server.
const POLA_NOMOR_PUNGGUNG = /^(0|[1-9][0-9]?)$/;

export const PESAN_NOMOR_PUNGGUNG = `Nomor punggung wajib diisi, angka bulat ${MIN_NOMOR_PUNGGUNG} sampai ${MAKS_NOMOR_PUNGGUNG}.`;
export const PESAN_NAMA_SET =
  `Nama set wajib diisi, 1 sampai ${MAKS_NAMA_SET} karakter (huruf, angka, spasi, titik, atau tanda hubung).`;
export const PESAN_JERSEY_SATU = "Jersey dipesan satu per pesanan.";
export const PESAN_KHUSUS_JERSEY = "Nomor punggung dan nama set hanya untuk jersey.";
export const CATATAN_JERSEY_SATU = "Satu jersey per pesanan; pesan lagi untuk jersey berikutnya.";

/** Jumlah karakter Unicode (sama dengan hitungan server). */
export const panjangKarakter = (s) => Array.from(String(s ?? "")).length;

/** true bila barang berjenis jersey. Nilai lain (termasuk kosong) dianggap "lainnya". */
export function adalahJersey(item) {
  return item?.jenis === JENIS_JERSEY;
}

/** Normalisasi isian nama set saat diketik: huruf besar saja (validasi saat kirim). */
export function hurufBesarNamaSet(teks) {
  return String(teks ?? "").toUpperCase();
}

/** Nomor punggung dari teks input -> { nilai: number } atau { error }. */
export function cekNomorPunggung(teks) {
  const t = String(teks ?? "").trim();
  if (!POLA_NOMOR_PUNGGUNG.test(t)) return { error: PESAN_NOMOR_PUNGGUNG };
  const n = Number(t);
  if (!Number.isInteger(n) || n < MIN_NOMOR_PUNGGUNG || n > MAKS_NOMOR_PUNGGUNG) {
    return { error: PESAN_NOMOR_PUNGGUNG };
  }
  return { nilai: n };
}

/** Nama set dari teks input -> { nilai: "HURUF BESAR" } atau { error }. Spasi ganda diringkas. */
export function cekNamaSet(teks) {
  if (typeof teks !== "string" || KARAKTER_TERLARANG_NAMA_SET.test(teks)) return { error: PESAN_NAMA_SET };
  const nama = teks.trim().replace(/ {2,}/g, " ");
  if (nama === "" || nama.length > MAKS_NAMA_SET || !POLA_NAMA_SET.test(nama)) return { error: PESAN_NAMA_SET };
  return { nilai: nama.toUpperCase() };
}

/** Jumlah dari teks input -> bilangan bulat MIN..MAKS, atau NaN. */
export function angkaJumlah(teks) {
  const t = String(teks ?? "").trim();
  const n = /^\d+$/.test(t) ? Number(t) : NaN;
  return Number.isInteger(n) && n >= MIN_JUMLAH && n <= MAKS_JUMLAH ? n : NaN;
}

/**
 * Body POST /merchandise/:id/pesanan dari isian form, atau { error }.
 * - Jersey: jumlah selalu 1, nomorPunggung (number) dan namaSet (huruf besar) wajib.
 * - Lainnya: jumlah 1..20; nomorPunggung/namaSet TIDAK dikirim.
 * @param {object} item barang ({ jenis, ukuran })
 * @param {{ukuran?:string, jumlah?:string, keterangan?:string, nomorPunggung?:string, namaSet?:string}} isian
 * @returns {{body: object} | {error: string}}
 */
export function susunBodyPesanan(item, isian) {
  const ukuranBarang = Array.isArray(item?.ukuran) ? item.ukuran : [];
  const ukuran = isian?.ukuran || "";
  if (ukuranBarang.length && !ukuranBarang.includes(ukuran)) return { error: "Pilih ukuran terlebih dahulu." };

  const keterangan = String(isian?.keterangan ?? "");
  if (/[\r\n\t]/.test(keterangan)) return { error: "Keterangan harus satu baris." };
  if (panjangKarakter(keterangan.trim()) > MAKS_KETERANGAN) {
    return { error: `Keterangan maksimal ${MAKS_KETERANGAN} karakter.` };
  }

  const body = { ukuran: ukuranBarang.length ? ukuran : null };
  if (adalahJersey(item)) {
    const nomor = cekNomorPunggung(isian?.nomorPunggung);
    if (nomor.error) return { error: nomor.error };
    const nama = cekNamaSet(isian?.namaSet ?? "");
    if (nama.error) return { error: nama.error };
    body.jumlah = 1;
    body.nomorPunggung = nomor.nilai;
    body.namaSet = nama.nilai;
  } else {
    const n = angkaJumlah(isian?.jumlah);
    if (Number.isNaN(n)) return { error: `Jumlah harus bilangan bulat ${MIN_JUMLAH} sampai ${MAKS_JUMLAH}.` };
    body.jumlah = n;
  }
  if (keterangan.trim()) body.keterangan = keterangan.trim();
  return { body };
}

/** "#10 BUDI" untuk pesanan jersey; "" bila pesanan tanpa nomor/nama set. */
export function labelJersey(pesanan) {
  const nomor = pesanan?.nomorPunggung;
  const nama = pesanan?.namaSet;
  if ((nomor === null || nomor === undefined) && !nama) return "";
  const bagian = [];
  if (nomor !== null && nomor !== undefined) bagian.push(`#${nomor}`);
  if (nama) bagian.push(String(nama));
  return bagian.join(" ");
}
