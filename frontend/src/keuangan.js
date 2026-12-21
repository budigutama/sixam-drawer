/**
 * Logika murni rekap keuangan event dan menu Keuangan (admin).
 * Rencana: docs/rencana/2026-12-21-keuangan-event-dan-jurnal.md (T2).
 * Diuji dari backend/tests/frontendKeuangan.test.js (frontend tidak punya runner tes).
 *
 * Semua angka rupiah bulat (Number). Tanggal periode: kalender Asia/Jakarta ("YYYY-MM-DD").
 * CSV lewat buatCsv (selCsvAman) agar sel berawalan formula diberi prefiks "'".
 */
import { buatCsv, formatTanggalWaktuWib, isoKeTanggalWib } from "./format.js";

// Batas sama dengan validasi server (rencana: Desain data butir 2).
export const MIN_JUMLAH = 1;
export const MAKS_JUMLAH = 1000000000;
export const MAKS_KETERANGAN = 200;
export const MAKS_BARIS = 100;
export const UKURAN_HALAMAN_JURNAL = 20;
export const UKURAN_HALAMAN_EKSPOR = 100;
// Batas halaman saat ekspor CSV (100 x 100 = 10.000 jurnal) agar tidak berputar tanpa akhir.
export const MAKS_HALAMAN_EKSPOR = 100;

/** Kategori bawaan (dipakai bila server tidak mengirim `kategori`). Urutan = urutan tampil. */
export const KATEGORI_BAWAAN = [
  { kode: "htm", label: "HTM", tipe: "pemasukan" },
  { kode: "donasi", label: "Donasi", tipe: "pemasukan" },
  { kode: "sewa_lapang", label: "Sewa Lapang", tipe: "pengeluaran" },
  { kode: "dokumentasi", label: "Dokumentasi", tipe: "pengeluaran" },
  { kode: "logistik", label: "Logistik", tipe: "pengeluaran" },
  { kode: "lain_lain", label: "Lain-lain", tipe: "pengeluaran" },
];

/** Daftar kategori dari respons server, atau bawaan bila kosong/tidak valid. */
export function daftarKategori(data) {
  const list = Array.isArray(data?.kategori) ? data.kategori.filter((k) => k && typeof k.kode === "string") : [];
  return list.length ? list : KATEGORI_BAWAAN;
}

/** Label kategori; kode tak dikenal dikembalikan apa adanya. */
export function labelKategori(kode, kategori = KATEGORI_BAWAAN) {
  const k = (kategori || []).find((x) => x.kode === kode) || KATEGORI_BAWAAN.find((x) => x.kode === kode);
  return k?.label || kode || "-";
}

/** "pemasukan" | "pengeluaran" | null untuk kode kategori. */
export function tipeKategori(kode, kategori = KATEGORI_BAWAAN) {
  const k = (kategori || []).find((x) => x.kode === kode) || KATEGORI_BAWAAN.find((x) => x.kode === kode);
  return k?.tipe === "pemasukan" || k?.tipe === "pengeluaran" ? k.tipe : null;
}

const formatterRupiah = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/**
 * Rupiah untuk keuangan: 600000 -> "Rp 600.000", 0 -> "Rp 0", -200000 -> "-Rp 200.000".
 * null/undefined/tidak valid -> "-". (Berbeda dari formatRupiah HTM yang menampilkan 0 sebagai "Gratis".)
 */
export function formatRupiahKeuangan(nilai) {
  if (nilai === null || nilai === undefined || nilai === "") return "-";
  const n = Number(nilai);
  if (!Number.isFinite(n)) return "-";
  const teks = `Rp ${formatterRupiah.format(Math.abs(Math.round(n)))}`;
  return n < 0 ? `-${teks}` : teks;
}

/** Angka bulat untuk sel CSV tanpa pemisah ribuan (0 untuk nilai kosong/tidak valid). */
function angkaCsv(nilai) {
  const n = Number(nilai);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** Selisih pemasukan - pengeluaran: { label, kelas } untuk tampilan. */
export function infoSelisih(selisih) {
  const n = Number(selisih);
  if (!Number.isFinite(n) || n === 0) return { label: "Impas", kelas: "keuangan-impas" };
  return n > 0 ? { label: "Surplus", kelas: "keuangan-surplus" } : { label: "Defisit", kelas: "keuangan-defisit" };
}

/** "12 peserta bayar = Rp 600.000". */
export function teksHtmOtomatis(htmOtomatis) {
  const jumlah = Number(htmOtomatis?.jumlahPeserta) || 0;
  return `${jumlah} peserta bayar = ${formatRupiahKeuangan(Number(htmOtomatis?.total) || 0)}`;
}

/** Baris rekap dipisah menurut tipe kategori. Kategori tak dikenal masuk `lainnya`. */
export function kelompokkanBaris(baris, kategori = KATEGORI_BAWAAN) {
  const hasil = { pemasukan: [], pengeluaran: [], lainnya: [] };
  for (const b of Array.isArray(baris) ? baris : []) {
    const tipe = tipeKategori(b?.kategori, kategori);
    hasil[tipe || "lainnya"].push(b);
  }
  return hasil;
}

/**
 * Validasi input jumlah (rupiah bulat): digit saja, boleh dengan titik ribuan ("600.000")
 * dan spasi di tepi. Mengembalikan { value } atau { error }.
 */
export function parseJumlahInput(raw) {
  const teks = raw === null || raw === undefined ? "" : String(raw).trim();
  const pesan = `Jumlah harus bilangan bulat ${formatRupiahKeuangan(MIN_JUMLAH)} sampai ${formatRupiahKeuangan(MAKS_JUMLAH)}.`;
  if (teks === "") return { error: "Jumlah wajib diisi." };
  let digit = null;
  if (/^\d+$/.test(teks)) digit = teks;
  else if (/^\d{1,3}(\.\d{3})+$/.test(teks)) digit = teks.replace(/\./g, "");
  if (digit === null) return { error: pesan };
  const n = Number(digit);
  if (!Number.isSafeInteger(n) || n < MIN_JUMLAH || n > MAKS_JUMLAH) return { error: pesan };
  return { value: n };
}

// Karakter kontrol C0, DEL, dan C1 ditolak server.
function adaKarakterKontrol(teks) {
  for (let i = 0; i < teks.length; i += 1) {
    const c = teks.charCodeAt(i);
    if (c <= 0x1f || (c >= 0x7f && c <= 0x9f)) return true;
  }
  return false;
}

/** Validasi keterangan opsional: kosong -> null; maks. 200 karakter tanpa karakter kontrol. */
export function cekKeterangan(raw) {
  const teks = raw === null || raw === undefined ? "" : String(raw).trim();
  if (teks === "") return { value: null };
  if (adaKarakterKontrol(teks)) return { error: "Keterangan tidak boleh berisi karakter kontrol." };
  if (Array.from(teks).length > MAKS_KETERANGAN) return { error: `Keterangan maksimal ${MAKS_KETERANGAN} karakter.` };
  return { value: teks };
}

/**
 * Validasi seluruh form baris rekap. Mengembalikan { body } (siap dikirim) atau { error }.
 */
export function susunBodyBaris({ kategori, jumlah, keterangan }, daftar = KATEGORI_BAWAAN) {
  if (!kategori || !tipeKategori(kategori, daftar)) return { error: "Pilih kategori." };
  const j = parseJumlahInput(jumlah);
  if (j.error) return { error: j.error };
  const k = cekKeterangan(keterangan);
  if (k.error) return { error: k.error };
  return { body: { kategori, jumlah: j.value, keterangan: k.value } };
}

/** Alasan tombol Posting nonaktif, atau null bila bisa diposting. */
export function alasanTidakBisaPosting(data) {
  if (!data) return "Data keuangan belum dimuat.";
  if (data.bisaPosting === true) return null;
  return data.alasanTidakBisaPosting || "Rekap belum bisa diposting.";
}

/** True bila rekap terkunci (ada posting aktif). */
export function sudahDiposting(data) {
  return Boolean(data?.posting);
}

/** "Diposting Sen, 21 Des 2026 18.00 WIB oleh admin". */
export function teksDiposting(posting) {
  if (!posting) return "";
  const oleh = posting.dipostingOleh?.username;
  return `Diposting ${formatTanggalWaktuWib(posting.dipostingPada)}${oleh ? ` oleh ${oleh}` : ""}`;
}

/** Kalimat konfirmasi sebelum posting. */
export function teksKonfirmasiPosting(total) {
  return (
    `Posting jurnal event ini?\n\nPemasukan: ${formatRupiahKeuangan(total?.pemasukan ?? 0)}\n` +
    `Pengeluaran: ${formatRupiahKeuangan(total?.pengeluaran ?? 0)}\n\n` +
    "Setelah diposting, rekap dan status bayar peserta tidak bisa diubah sampai posting dibatalkan."
  );
}

export const TEKS_KONFIRMASI_BATAL_POSTING =
  "Batalkan posting jurnal event ini?\n\nServer akan menulis jurnal pembalik (riwayat tetap tersimpan). " +
  "Setelah itu rekap bisa diubah dan diposting ulang.";

export const LABEL_JENIS_JURNAL = { posting: "Posting", pembalikan: "Pembalikan" };

export function labelJenisJurnal(jenis) {
  return LABEL_JENIS_JURNAL[jenis] || jenis || "-";
}

export const LABEL_TIPE_AKUN = { aset: "Aset", pendapatan: "Pendapatan", beban: "Beban" };

export function labelTipeAkun(tipe) {
  return LABEL_TIPE_AKUN[tipe] || tipe || "-";
}

/** Total debit/kredit jurnal: dari server bila ada, selain itu dijumlah dari baris. */
export function totalJurnal(jurnal) {
  const baris = Array.isArray(jurnal?.baris) ? jurnal.baris : [];
  const debit = Number.isFinite(Number(jurnal?.totalDebit))
    ? Number(jurnal.totalDebit)
    : baris.reduce((s, b) => s + (Number(b?.debit) || 0), 0);
  const kredit = Number.isFinite(Number(jurnal?.totalKredit))
    ? Number(jurnal.totalKredit)
    : baris.reduce((s, b) => s + (Number(b?.kredit) || 0), 0);
  return { debit, kredit, seimbang: debit === kredit };
}

/** Jurnal posting yang sedang aktif (sesuai posting.jurnalId), atau null. */
export function jurnalAktif(data) {
  const id = data?.posting?.jurnalId;
  if (id === undefined || id === null) return null;
  return (Array.isArray(data?.jurnal) ? data.jurnal : []).find((j) => j?.id === id) || null;
}

// --- Periode (Asia/Jakarta) ---

export const PRESET_PERIODE = [
  { kode: "bulan_ini", label: "Bulan ini" },
  { kode: "tahun_ini", label: "Tahun ini" },
  { kode: "semua", label: "Semua" },
  { kode: "rentang", label: "Rentang tanggal" },
];

const POLA_TANGGAL = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True bila "YYYY-MM-DD" adalah tanggal kalender yang ada. */
export function tanggalValid(teks) {
  const m = typeof teks === "string" ? teks.match(POLA_TANGGAL) : null;
  if (!m) return false;
  const [y, bln, h] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(y, bln - 1, h));
  return d.getUTCFullYear() === y && d.getUTCMonth() === bln - 1 && d.getUTCDate() === h;
}

const dua = (n) => String(n).padStart(2, "0");

/**
 * Preset periode -> { dari, sampai } ("YYYY-MM-DD", kalender WIB) atau { error }.
 * - bulan_ini: tanggal 1 s.d. akhir bulan berjalan; tahun_ini: 1 Jan s.d. 31 Des.
 * - semua: {} (tanpa filter).
 * - rentang: dari/sampai dari input; boleh salah satu kosong; dari <= sampai.
 * `sekarang` (Date/epoch) untuk tes; bawaan Date.now().
 */
export function rentangPeriode(preset, { dari = "", sampai = "" } = {}, sekarang = Date.now()) {
  const hariIni = isoKeTanggalWib(sekarang);
  const [y, m] = hariIni.split("-").map(Number);
  if (preset === "bulan_ini") {
    const akhir = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { dari: `${y}-${dua(m)}-01`, sampai: `${y}-${dua(m)}-${dua(akhir)}` };
  }
  if (preset === "tahun_ini") return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
  if (preset === "semua") return {};
  if (preset === "rentang") {
    const d = String(dari || "").trim();
    const s = String(sampai || "").trim();
    if (d && !tanggalValid(d)) return { error: "Tanggal awal tidak valid." };
    if (s && !tanggalValid(s)) return { error: "Tanggal akhir tidak valid." };
    if (!d && !s) return { error: "Isi tanggal awal atau tanggal akhir." };
    if (d && s && d > s) return { error: "Tanggal awal harus sebelum atau sama dengan tanggal akhir." };
    const hasil = {};
    if (d) hasil.dari = d;
    if (s) hasil.sampai = s;
    return hasil;
  }
  return { error: "Periode tidak dikenal." };
}

/** "YYYY-MM-DD" -> "21 Des 2026" (tanpa geser zona waktu), atau "-". */
export function formatTanggalKalender(teks) {
  if (!tanggalValid(teks)) return "-";
  const [y, m, d] = teks.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("id-ID", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Tanggal jurnal/event (ISO) -> "21 Des 2026" menurut WIB, atau "-". */
export function formatTanggalWib(iso) {
  return formatTanggalKalender(isoKeTanggalWib(iso));
}

/** Label periode: "1 Des 2026 - 31 Des 2026", "Sejak ...", "Sampai ...", "Semua waktu". */
export function labelPeriode({ dari, sampai } = {}) {
  if (dari && sampai) return `${formatTanggalKalender(dari)} - ${formatTanggalKalender(sampai)}`;
  if (dari) return `Sejak ${formatTanggalKalender(dari)}`;
  if (sampai) return `Sampai ${formatTanggalKalender(sampai)}`;
  return "Semua waktu";
}

/** Jumlah halaman (minimal 1). */
export function jumlahHalaman(total, pageSize) {
  const t = Math.max(0, Number(total) || 0);
  const p = Math.max(1, Number(pageSize) || 1);
  return Math.max(1, Math.ceil(t / p));
}

// --- CSV Buku Jurnal ---

export const KOLOM_CSV_JURNAL = [
  "Tanggal",
  "No. Jurnal",
  "Jenis",
  "Membalik Jurnal",
  "Event",
  "Keterangan Jurnal",
  "Kode Akun",
  "Nama Akun",
  "Debit (Rp)",
  "Kredit (Rp)",
  "Keterangan Baris",
  "Dibuat Oleh",
];

/**
 * CSV buku jurnal: satu baris CSV per baris jurnal, ditutup total debit/kredit.
 * items: jurnal dari GET /keuangan/jurnal (dengan `event`). periode: { dari, sampai }.
 */
export function csvBukuJurnal(items, periode = {}, waktu = Date.now()) {
  const rows = [
    ["Buku Jurnal"],
    ["Periode", labelPeriode(periode)],
    ["Diunduh", formatTanggalWaktuWib(waktu)],
    [],
    KOLOM_CSV_JURNAL,
  ];
  let totalDebit = 0;
  let totalKredit = 0;
  for (const j of Array.isArray(items) ? items : []) {
    const baris = Array.isArray(j?.baris) ? j.baris : [];
    for (const b of baris) {
      const debit = angkaCsv(b?.debit);
      const kredit = angkaCsv(b?.kredit);
      totalDebit += debit;
      totalKredit += kredit;
      rows.push([
        isoKeTanggalWib(j?.tanggal),
        j?.id ?? "",
        labelJenisJurnal(j?.jenis),
        j?.membalikJurnalId ?? "",
        j?.event?.judul ?? "",
        j?.keterangan ?? "",
        b?.akun?.kode ?? "",
        b?.akun?.nama ?? "",
        debit,
        kredit,
        b?.keterangan ?? "",
        j?.dibuatOleh?.username ?? "",
      ]);
    }
  }
  rows.push(["Total", "", "", "", "", "", "", "", totalDebit, totalKredit, "", ""]);
  return buatCsv(rows);
}

/** Nama file CSV: "buku-jurnal-2026-12-01_2026-12-31.csv" / "buku-jurnal-semua.csv". */
export function namaFileBukuJurnal({ dari, sampai } = {}) {
  const bagian = dari || sampai ? `${dari || "awal"}_${sampai || "akhir"}` : "semua";
  return `buku-jurnal-${bagian.replace(/[^0-9a-z_-]/gi, "")}.csv`;
}

// --- Ekspor CSV lintas halaman (F4) ---

/**
 * Gabungkan satu halaman jurnal ke hasil ekspor. Paging memakai offset, jadi posting yang terjadi
 * selama ekspor bisa menggeser item. Karena itu:
 * - `batasId` dipatok dari id terbesar di halaman pertama (bila `batasId` masih null), dan jurnal
 *   dengan id > batasId (jurnal baru) diabaikan;
 * - jurnal yang sudah terkumpul (id sama) tidak dimasukkan dua kali.
 * Mengembalikan { items, batasId } baru; masukan tidak diubah.
 */
/** id jurnal sebagai angka, atau NaN bila kosong/tidak valid (null tidak dianggap 0). */
function idJurnal(j) {
  const v = j?.id;
  if (v === null || v === undefined || v === "") return Number.NaN;
  return Number(v);
}

export function gabungHalamanEkspor(terkumpul, halaman, batasId = null) {
  const daftar = Array.isArray(halaman) ? halaman : [];
  let batas = batasId;
  if (batas === null || batas === undefined) {
    const ids = daftar.map(idJurnal).filter(Number.isFinite);
    batas = ids.length ? Math.max(...ids) : null;
  }
  const hasil = Array.isArray(terkumpul) ? [...terkumpul] : [];
  const sudah = new Set(hasil.map((j) => j?.id));
  for (const j of daftar) {
    const id = idJurnal(j);
    if (!Number.isFinite(id) || sudah.has(j.id)) continue;
    if (batas !== null && id > batas) continue;
    sudah.add(j.id);
    hasil.push(j);
  }
  return { items: hasil, batasId: batas };
}

/** True bila belum ada mutasi di periode: setiap akun debit 0 dan kredit 0 (atau daftar kosong) (F6). */
export function tanpaMutasiAkun(perAkun) {
  const daftar = Array.isArray(perAkun) ? perAkun : [];
  return daftar.every((a) => !(Number(a?.debit) || 0) && !(Number(a?.kredit) || 0));
}
