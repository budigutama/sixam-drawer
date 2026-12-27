/**
 * Keuangan event dan jurnal (plan docs/rencana/2026-12-21-keuangan-event-dan-jurnal.md).
 * Admin only (routes use adminOnly); members never see any of this.
 *
 * - Rekap per event (rekap_keuangan_event): income rows (htm, donasi) and
 *   expense rows (sewa_lapang, dokumentasi, logistik, lain_lain). Editable
 *   while the event has no active posting.
 * - HTM otomatis: not stored; SUM of htmUntukPeserta(event, posisiUntukEvent)
 *   over participants with sudahBayar === true (a null price counts as 0).
 * - Posting: one double-entry journal per event (event `completed`, no active
 *   posting, total > 0). One line per category (income: credit the income
 *   account, expense: debit the expense account), Kas debited with the total
 *   income and credited with the total expense. Always balanced.
 * - Batal posting: a `pembalikan` journal (debit/kredit swapped) pointing to
 *   the posting; the posting is marked reversed (dibatalkan_pada, and
 *   kunci_posting_aktif cleared). Journals are never edited otherwise or
 *   deleted.
 * - One active posting per event is enforced by the unique column
 *   jurnal.kunci_posting_aktif (= event_id while active) and, before that, by
 *   lockEvent in the same transaction. A P2002 is still answered with 409.
 * - Ringkasan and buku jurnal are computed from journal lines only.
 *
 * Pure functions (validation, totals, journal building, summary) are
 * separate from the DB functions. DB functions take `deps = { prisma, now }`.
 */

const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { lockEvent, isHiddenFor, STATUS: STATUS_EVENT } = require("./registrationService");
const { KAP, bisa } = require("./kapabilitas");
const { htmUntukPeserta } = require("./pembayaranService");

/** Largest value of a Postgres INT4 (Prisma Int) column. */
const MAX_INT4 = 2147483647;
const MAX_ID = MAX_INT4;
const MIN_JUMLAH = 1;
const MAKS_JUMLAH = 1000000000;
const MAKS_KETERANGAN = 200;
const MAKS_BARIS_PER_EVENT = 100;
const DEFAULT_PAGE_SIZE = 20;
const MAKS_PAGE_SIZE = 100;
const MAKS_PAGE = 100000;

const STATUS_COMPLETED = "completed";
const JENIS_JURNAL = Object.freeze({ POSTING: "posting", PEMBALIKAN: "pembalikan" });
const TIPE_KATEGORI = Object.freeze({ PEMASUKAN: "pemasukan", PENGELUARAN: "pengeluaran" });
const TIPE_AKUN = Object.freeze({ ASET: "aset", PENDAPATAN: "pendapatan", BEBAN: "beban" });
const KODE_KAS = "1-100";

/** Rekap categories, in display order, with the account each one posts to. */
const KATEGORI = Object.freeze([
  Object.freeze({ kode: "htm", label: "HTM", tipe: TIPE_KATEGORI.PEMASUKAN, akun: "4-100" }),
  Object.freeze({ kode: "donasi", label: "Donasi", tipe: TIPE_KATEGORI.PEMASUKAN, akun: "4-200" }),
  Object.freeze({ kode: "sewa_lapang", label: "Sewa Lapang", tipe: TIPE_KATEGORI.PENGELUARAN, akun: "5-100" }),
  Object.freeze({ kode: "dokumentasi", label: "Dokumentasi", tipe: TIPE_KATEGORI.PENGELUARAN, akun: "5-200" }),
  Object.freeze({ kode: "logistik", label: "Logistik", tipe: TIPE_KATEGORI.PENGELUARAN, akun: "5-300" }),
  Object.freeze({ kode: "lain_lain", label: "Lain-lain", tipe: TIPE_KATEGORI.PENGELUARAN, akun: "5-900" }),
]);
const KODE_KATEGORI = Object.freeze(KATEGORI.map((k) => k.kode));
const KATEGORI_BY_KODE = Object.freeze(Object.fromEntries(KATEGORI.map((k) => [k.kode, k])));

/** Accounts inserted by migration 20261226090000_keuangan_jurnal. */
const AKUN = Object.freeze([
  Object.freeze({ kode: KODE_KAS, nama: "Kas", tipe: TIPE_AKUN.ASET }),
  Object.freeze({ kode: "4-100", nama: "Pendapatan HTM", tipe: TIPE_AKUN.PENDAPATAN }),
  Object.freeze({ kode: "4-200", nama: "Pendapatan Donasi", tipe: TIPE_AKUN.PENDAPATAN }),
  Object.freeze({ kode: "5-100", nama: "Beban Sewa Lapang", tipe: TIPE_AKUN.BEBAN }),
  Object.freeze({ kode: "5-200", nama: "Beban Dokumentasi", tipe: TIPE_AKUN.BEBAN }),
  Object.freeze({ kode: "5-300", nama: "Beban Logistik", tipe: TIPE_AKUN.BEBAN }),
  Object.freeze({ kode: "5-900", nama: "Beban Lain-lain", tipe: TIPE_AKUN.BEBAN }),
]);

const MSG = Object.freeze({
  EVENT_NOT_FOUND: "Event not found",
  BARIS_NOT_FOUND: "Baris rekap tidak ditemukan.",
  BODY_INVALID: "Request body must be an object.",
  BODY_EMPTY: "Tidak ada yang diubah. Kirim kategori, jumlah, dan/atau keterangan.",
  KATEGORI_INVALID: `kategori harus salah satu dari: ${KODE_KATEGORI.join(", ")}.`,
  JUMLAH_INVALID: `jumlah harus bilangan bulat ${MIN_JUMLAH} sampai ${MAKS_JUMLAH}.`,
  KETERANGAN_INVALID: `keterangan harus teks satu baris paling banyak ${MAKS_KETERANGAN} karakter.`,
  SUDAH_DIPOSTING_REKAP: "Rekap sudah diposting; batalkan posting dulu.",
  TERLALU_BANYAK_BARIS: `Maksimal ${MAKS_BARIS_PER_EVENT} baris rekap per event.`,
  BELUM_SELESAI: "Event belum selesai (status completed).",
  SUDAH_DIPOSTING: "Sudah diposting.",
  KOSONG: "Belum ada pemasukan atau pengeluaran.",
  MELEBIHI_BATAS: `Jumlah per baris jurnal melebihi batas (${MAX_INT4}).`,
  TIDAK_ADA_POSTING: "Tidak ada posting aktif untuk dibatalkan.",
  BAYAR_SUDAH_DIPOSTING:
    "Rekap keuangan event sudah diposting; batalkan posting dulu untuk mengubah status bayar.",
  HAPUS_EVENT_ADA_JURNAL: "Event sudah punya jurnal keuangan dan tidak bisa dihapus.",
  // Keputusan T7: data keuangan tidak ikut terhapus bersama event (semua role).
  HAPUS_EVENT_ADA_BAYAR:
    "Event tidak bisa dihapus karena sudah ada peserta yang ditandai bayar. Hapus tanda bayar lewat menu keuangan dulu.",
  HAPUS_EVENT_ADA_REKAP:
    "Event tidak bisa dihapus karena sudah punya baris rekap keuangan. Hapus baris rekap keuangan dulu.",
  // Reviewer F1/F2: event / participant changes that would make the posted
  // journal differ from the data.
  DATA_TERKUNCI_POSTING: "Rekap keuangan sudah diposting; batalkan posting dulu.",
  TANGGAL_INVALID: "dari dan sampai harus tanggal yang valid (YYYY-MM-DD).",
  RENTANG_INVALID: "dari harus sama dengan atau sebelum sampai.",
  PAGE_INVALID: `page harus bilangan bulat 1 sampai ${MAKS_PAGE}.`,
  PAGE_SIZE_INVALID: `pageSize harus bilangan bulat 1 sampai ${MAKS_PAGE_SIZE}.`,
});

// C0 controls (new line included: keterangan is one line), DEL, C1 controls,
// line/paragraph separators, bidi marks and bidi embedding/override/isolate.
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
// Characters that render as nothing: a keterangan made only of these is empty.
const TAK_TERLIHAT = /[\s\p{Cf}\u034f\u115f\u1160\u3164\uffa0]/gu;
const SURROGATE_TUNGGAL = /\p{Cs}/u;

// Calendar days in WIB (fixed +07:00, no DST).
const ZONA_WIB = "+07:00";
const SATU_HARI_MS = 24 * 60 * 60 * 1000;
const TANGGAL = /^(\d{4})-(\d{2})-(\d{2})$/;
const TAHUN_MIN = 1900;
const TAHUN_MAKS = 2999;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Id from the URL: digits only, 1..MAX_ID, else 404 with `message`. */
function parseId(value, message) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\d+$/.test(value)) n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_ID) throw notFoundError(message);
  return n;
}

function isBody(body) {
  return Boolean(body) && typeof body === "object" && !Array.isArray(body);
}

function ada(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

/** Integer-safe addition: never silently loses precision. */
function tambah(a, b) {
  const hasil = a + b;
  if (!Number.isSafeInteger(hasil)) throw new Error("Jumlah keuangan di luar batas bilangan bulat aman.");
  return hasil;
}

function actorIdOf(actor) {
  return actor && Number.isInteger(actor.id) ? actor.id : null;
}

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

function isUniqueViolation(err) {
  return Boolean(err && err.code === "P2002");
}

/** Text cut to at most `max` code points. */
function potong(text, max) {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("") : text;
}

// ---------------------------------------------------------------------------
// Validation (pure)
// ---------------------------------------------------------------------------

function validasiKategori(value) {
  if (typeof value !== "string" || !KODE_KATEGORI.includes(value)) throw validationError(MSG.KATEGORI_INVALID);
  return value;
}

/** Strict: a Number that is an integer in 1..1_000_000_000 (no strings). */
function validasiJumlah(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < MIN_JUMLAH || value > MAKS_JUMLAH) {
    throw validationError(MSG.JUMLAH_INVALID);
  }
  return value;
}

/**
 * Optional one-line text: null / blank -> null; trimmed; no control
 * characters (new line included); at most 200 code points.
 * @returns {string|null}
 */
function validasiKeterangan(value) {
  if (value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.KETERANGAN_INVALID);
  const teks = value.trim();
  if (teks.replace(TAK_TERLIHAT, "") === "") return null;
  if (SURROGATE_TUNGGAL.test(teks)) throw validationError(MSG.KETERANGAN_INVALID);
  if (KARAKTER_TERLARANG.test(teks)) throw validationError(MSG.KETERANGAN_INVALID);
  if (Array.from(teks).length > MAKS_KETERANGAN) throw validationError(MSG.KETERANGAN_INVALID);
  return teks;
}

/** POST body: { kategori, jumlah, keterangan? }. Other keys are ignored. */
function validasiBarisBaru(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  return {
    kategori: validasiKategori(body.kategori),
    jumlah: validasiJumlah(body.jumlah),
    keterangan: ada(body, "keterangan") ? validasiKeterangan(body.keterangan) : null,
  };
}

/** PUT body: any of { kategori, jumlah, keterangan }, at least one. */
function validasiUbahBaris(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const data = {};
  if (ada(body, "kategori")) data.kategori = validasiKategori(body.kategori);
  if (ada(body, "jumlah")) data.jumlah = validasiJumlah(body.jumlah);
  if (ada(body, "keterangan")) data.keterangan = validasiKeterangan(body.keterangan);
  if (Object.keys(data).length === 0) throw validationError(MSG.BODY_EMPTY);
  return data;
}

/**
 * Optional WIB calendar date YYYY-MM-DD: absent / blank -> null; otherwise
 * { teks, mulai } where mulai is 00:00 WIB that day. Bad format, a day that
 * does not exist or a year outside 1900..2999 -> 400.
 */
function parseTanggalWib(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.TANGGAL_INVALID);
  const teks = value.trim();
  if (teks === "") return null;
  const m = TANGGAL.exec(teks);
  if (!m) throw validationError(MSG.TANGGAL_INVALID);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < TAHUN_MIN || y > TAHUN_MAKS) throw validationError(MSG.TANGGAL_INVALID);
  const cek = new Date(`${teks}T00:00:00Z`);
  if (
    Number.isNaN(cek.getTime()) ||
    cek.getUTCFullYear() !== y ||
    cek.getUTCMonth() + 1 !== mo ||
    cek.getUTCDate() !== d
  ) {
    throw validationError(MSG.TANGGAL_INVALID);
  }
  return { teks, mulai: new Date(`${teks}T00:00:00${ZONA_WIB}`) };
}

/**
 * ?dari=&sampai= (both optional, inclusive WIB days).
 * @returns {{dari: string|null, sampai: string|null, mulai: Date|null, akhir: Date|null}}
 *   mulai = 00:00 WIB of dari (>=), akhir = 00:00 WIB the day after sampai (<).
 */
function parsePeriode(query) {
  const q = isBody(query) ? query : {};
  const dari = parseTanggalWib(q.dari);
  const sampai = parseTanggalWib(q.sampai);
  if (dari && sampai && dari.mulai.getTime() > sampai.mulai.getTime()) {
    throw validationError(MSG.RENTANG_INVALID);
  }
  return {
    dari: dari ? dari.teks : null,
    sampai: sampai ? sampai.teks : null,
    mulai: dari ? dari.mulai : null,
    akhir: sampai ? new Date(sampai.mulai.getTime() + SATU_HARI_MS) : null,
  };
}

function parseBilanganQuery(value, fallback, max, message) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) throw validationError(message);
  const n = Number(value.trim());
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw validationError(message);
  return n;
}

/** ?page=&pageSize= -> { page, pageSize } (defaults 1 / 20, pageSize max 100). */
function parsePaging(query) {
  const q = isBody(query) ? query : {};
  return {
    page: parseBilanganQuery(q.page, 1, MAKS_PAGE, MSG.PAGE_INVALID),
    pageSize: parseBilanganQuery(q.pageSize, DEFAULT_PAGE_SIZE, MAKS_PAGE_SIZE, MSG.PAGE_SIZE_INVALID),
  };
}

/** Prisma where for jurnal.tanggal in the period (or undefined). */
function filterTanggal(periode) {
  const f = {};
  if (periode.mulai) f.gte = periode.mulai;
  if (periode.akhir) f.lt = periode.akhir;
  return Object.keys(f).length > 0 ? f : undefined;
}

// ---------------------------------------------------------------------------
// Totals and journal building (pure)
// ---------------------------------------------------------------------------

/**
 * HTM from paid participants: every participant with sudahBayar === true is
 * counted; the price is htmUntukPeserta (HTM GK for goalkeepers), null -> 0.
 */
function hitungHtmOtomatis(event, peserta) {
  let jumlahPeserta = 0;
  let total = 0;
  for (const p of Array.isArray(peserta) ? peserta : []) {
    if (!p || p.sudahBayar !== true) continue;
    jumlahPeserta += 1;
    const harga = htmUntukPeserta(event, p.posisiUntukEvent);
    if (Number.isInteger(harga) && harga > 0) total = tambah(total, harga);
  }
  return { jumlahPeserta, total };
}

/** Totals per category (htm includes HTM otomatis), income, expense, difference. */
function hitungTotal(htmOtomatis, baris) {
  const perKategori = Object.fromEntries(KODE_KATEGORI.map((k) => [k, 0]));
  perKategori.htm = htmOtomatis && Number.isInteger(htmOtomatis.total) ? htmOtomatis.total : 0;
  for (const b of Array.isArray(baris) ? baris : []) {
    if (!b || !KATEGORI_BY_KODE[b.kategori] || !Number.isInteger(b.jumlah)) continue;
    perKategori[b.kategori] = tambah(perKategori[b.kategori], b.jumlah);
  }
  let pemasukan = 0;
  let pengeluaran = 0;
  for (const k of KATEGORI) {
    if (k.tipe === TIPE_KATEGORI.PEMASUKAN) pemasukan = tambah(pemasukan, perKategori[k.kode]);
    else pengeluaran = tambah(pengeluaran, perKategori[k.kode]);
  }
  return { pemasukan, pengeluaran, selisih: pemasukan - pengeluaran, perKategori };
}

/** Why posting is not possible now (Indonesian text), or null. */
function alasanTidakBisaPosting(event, total, adaPostingAktif) {
  if (adaPostingAktif) return MSG.SUDAH_DIPOSTING;
  if (!event || event.status !== STATUS_COMPLETED) return MSG.BELUM_SELESAI;
  if (!total || tambah(total.pemasukan, total.pengeluaran) <= 0) return MSG.KOSONG;
  return null;
}

/** Throws (500) unless every line is valid and total debit = total kredit. */
function assertSeimbang(baris) {
  let debit = 0;
  let kredit = 0;
  if (!Array.isArray(baris) || baris.length < 2) throw new Error("Jurnal harus punya minimal dua baris.");
  for (const b of baris) {
    const d = b.debit;
    const k = b.kredit;
    if (!Number.isInteger(d) || !Number.isInteger(k) || d < 0 || k < 0 || (d > 0) === (k > 0)) {
      throw new Error("Baris jurnal tidak valid: tepat satu dari debit / kredit harus > 0.");
    }
    debit = tambah(debit, d);
    kredit = tambah(kredit, k);
  }
  if (debit !== kredit) throw new Error(`Jurnal tidak seimbang (debit ${debit}, kredit ${kredit}).`);
  return { totalDebit: debit, totalKredit: kredit };
}

/**
 * Lines of the posting journal. akunByKode maps account code -> account row
 * ({ id }). Category lines first (display order), then Kas debit (total
 * income) and Kas credit (total expense); zero lines are left out.
 * A line above INT4 -> 409 (the column is Int).
 */
function susunBarisPosting(total, akunByKode) {
  const akunId = (kode) => {
    const a = akunByKode && akunByKode[kode];
    if (!a || !Number.isInteger(a.id)) throw new Error(`Akun ${kode} tidak ada (migrasi akun_keuangan).`);
    return a.id;
  };
  const baris = [];
  for (const k of KATEGORI) {
    const jumlah = total.perKategori[k.kode] || 0;
    if (jumlah <= 0) continue;
    const pemasukan = k.tipe === TIPE_KATEGORI.PEMASUKAN;
    baris.push({
      akunId: akunId(k.akun),
      debit: pemasukan ? 0 : jumlah,
      kredit: pemasukan ? jumlah : 0,
      keterangan: k.label,
    });
  }
  if (total.pemasukan > 0) {
    baris.push({ akunId: akunId(KODE_KAS), debit: total.pemasukan, kredit: 0, keterangan: "Total pemasukan" });
  }
  if (total.pengeluaran > 0) {
    baris.push({ akunId: akunId(KODE_KAS), debit: 0, kredit: total.pengeluaran, keterangan: "Total pengeluaran" });
  }
  if (baris.some((b) => b.debit > MAX_INT4 || b.kredit > MAX_INT4)) throw conflictError(MSG.MELEBIHI_BATAS);
  assertSeimbang(baris);
  return baris;
}

/** Lines of the reversal: same accounts, debit and kredit swapped. */
function susunBarisPembalikan(barisAsli) {
  const baris = (Array.isArray(barisAsli) ? barisAsli : []).map((b) => ({
    akunId: b.akunId,
    debit: b.kredit,
    kredit: b.debit,
    keterangan: b.keterangan ?? null,
  }));
  assertSeimbang(baris);
  return baris;
}

function keteranganPosting(event) {
  return potong(`Posting rekap keuangan: ${event.judul || `Event #${event.id}`}`, MAKS_KETERANGAN);
}

function keteranganPembalikan(jurnalAsli, event) {
  const nama = event && event.judul ? event.judul : `Event #${jurnalAsli.eventId}`;
  return potong(`Pembatalan posting jurnal #${jurnalAsli.id}: ${nama}`, MAKS_KETERANGAN);
}

function formatBaris(b) {
  return {
    id: b.id,
    kategori: b.kategori,
    jumlah: b.jumlah,
    keterangan: b.keterangan ?? null,
    dibuatPada: b.dibuatPada,
  };
}

function formatUser(userById, id) {
  if (!Number.isInteger(id)) return null;
  const u = userById.get(id);
  return u ? { id: u.id, username: u.username } : null;
}

/** Journal for responses (contract item `jurnal`). */
function formatJurnal(j, userById = new Map()) {
  const baris = (Array.isArray(j.baris) ? j.baris : []).map((b) => ({
    akun: b.akun ? { kode: b.akun.kode, nama: b.akun.nama, tipe: b.akun.tipe } : null,
    debit: b.debit,
    kredit: b.kredit,
    keterangan: b.keterangan ?? null,
  }));
  let totalDebit = 0;
  let totalKredit = 0;
  for (const b of baris) {
    totalDebit = tambah(totalDebit, b.debit);
    totalKredit = tambah(totalKredit, b.kredit);
  }
  return {
    id: j.id,
    jenis: j.jenis,
    tanggal: j.tanggal,
    keterangan: j.keterangan,
    membalikJurnalId: j.membalikJurnalId ?? null,
    dibatalkanPada: j.dibatalkanPada ?? null,
    dibuatPada: j.dibuatPada,
    dibuatOleh: formatUser(userById, j.dibuatOleh),
    baris,
    totalDebit,
    totalKredit,
  };
}

function isPostingAktif(j) {
  return Boolean(j) && j.jenis === JENIS_JURNAL.POSTING && !j.dibatalkanPada;
}

/**
 * Summary from journal lines (pure).
 * @param {object} p
 * @param {Array} p.akun account rows ({ id, kode, nama, tipe })
 * @param {Array} p.baris lines up to the end of the period ({ akunId, debit,
 *   kredit, jurnal: { eventId, tanggal } }), not limited by `dari`
 * @param {Date|null} p.mulai start of the period (inclusive) or null
 * @param {Array} p.events events of the lines ({ id, judul, tglEvent })
 * @param {Array} p.belumDiposting completed events without active posting
 * @param {{dari, sampai}} p.periode
 */
function hitungRingkasan({ akun = [], baris = [], mulai = null, events = [], belumDiposting = [], periode = {} }) {
  const akunById = new Map(akun.map((a) => [a.id, a]));
  const mulaiTime = mulai instanceof Date ? mulai.getTime() : null;
  const perAkunMap = new Map(akun.map((a) => [a.id, { debit: 0, kredit: 0 }]));
  const perEventMap = new Map();
  let saldoKas = 0;

  for (const b of baris) {
    const a = akunById.get(b.akunId);
    if (!a) continue;
    if (a.tipe === TIPE_AKUN.ASET) saldoKas = tambah(tambah(saldoKas, b.debit), -b.kredit);
    const tanggal = b.jurnal && b.jurnal.tanggal ? new Date(b.jurnal.tanggal).getTime() : NaN;
    if (mulaiTime !== null && !(tanggal >= mulaiTime)) continue;
    const s = perAkunMap.get(a.id);
    s.debit = tambah(s.debit, b.debit);
    s.kredit = tambah(s.kredit, b.kredit);
    const eventId = b.jurnal ? b.jurnal.eventId : null;
    if (Number.isInteger(eventId) && a.tipe !== TIPE_AKUN.ASET) {
      if (!perEventMap.has(eventId)) perEventMap.set(eventId, { pemasukan: 0, pengeluaran: 0 });
      const e = perEventMap.get(eventId);
      if (a.tipe === TIPE_AKUN.PENDAPATAN) e.pemasukan = tambah(tambah(e.pemasukan, b.kredit), -b.debit);
      else e.pengeluaran = tambah(tambah(e.pengeluaran, b.debit), -b.kredit);
    }
  }

  let totalPemasukan = 0;
  let totalPengeluaran = 0;
  const perAkun = [...akun]
    .sort((x, y) => String(x.kode).localeCompare(String(y.kode)))
    .map((a) => {
      const s = perAkunMap.get(a.id);
      const saldo = a.tipe === TIPE_AKUN.PENDAPATAN ? s.kredit - s.debit : s.debit - s.kredit;
      if (a.tipe === TIPE_AKUN.PENDAPATAN) totalPemasukan = tambah(totalPemasukan, saldo);
      if (a.tipe === TIPE_AKUN.BEBAN) totalPengeluaran = tambah(totalPengeluaran, saldo);
      return { kode: a.kode, nama: a.nama, tipe: a.tipe, debit: s.debit, kredit: s.kredit, saldo };
    });

  const eventById = new Map(events.map((e) => [e.id, e]));
  const perEvent = [...perEventMap.entries()]
    // Posting + reversal in the same period net to zero: not listed.
    .filter(([, v]) => v.pemasukan !== 0 || v.pengeluaran !== 0)
    .map(([eventId, v]) => {
      const e = eventById.get(eventId);
      return {
        eventId,
        judul: e ? e.judul : null,
        tglEvent: e ? e.tglEvent : null,
        pemasukan: v.pemasukan,
        pengeluaran: v.pengeluaran,
        selisih: v.pemasukan - v.pengeluaran,
      };
    })
    .sort((x, y) => {
      const tx = x.tglEvent ? new Date(x.tglEvent).getTime() : 0;
      const ty = y.tglEvent ? new Date(y.tglEvent).getTime() : 0;
      return ty - tx || y.eventId - x.eventId;
    });

  return {
    periode: { dari: periode.dari ?? null, sampai: periode.sampai ?? null },
    saldoKas,
    totalPemasukan,
    totalPengeluaran,
    selisih: totalPemasukan - totalPengeluaran,
    perAkun,
    perEvent,
    belumDiposting: belumDiposting.map((e) => ({ eventId: e.id, judul: e.judul, tglEvent: e.tglEvent })),
  };
}

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

const WHERE_POSTING_AKTIF = (eventId) => ({ eventId, jenis: JENIS_JURNAL.POSTING, dibatalkanPada: null });

/** True when the event has an active (not reversed) posting. */
async function adaPostingAktif(client, eventId) {
  const j = await client.jurnal.findFirst({ where: WHERE_POSTING_AKTIF(eventId), select: { id: true } });
  return Boolean(j);
}

/** 409 for rekap edits once posted. Call after lockEvent. */
async function assertBelumDiposting(tx, eventId) {
  if (await adaPostingAktif(tx, eventId)) throw conflictError(MSG.SUDAH_DIPOSTING_REKAP);
}

/**
 * Reviewer F1/F2: 409 while the event has an active posting. Call after
 * lockEvent (the posting itself is written under the same row lock).
 */
async function assertTidakAdaPostingAktif(tx, eventId) {
  if (await adaPostingAktif(tx, eventId)) throw conflictError(MSG.DATA_TERKUNCI_POSTING);
}

function waktuOf(v) {
  if (v === null || v === undefined) return null;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * Pure (F1/F2). True when an event update would make an active posting stale:
 * htm, htmGk or jenis really change, tglEvent really changes (journal date),
 * or status is sent and is not 'completed'. Same values are a no-op (false).
 * @param {object} existing stored event
 * @param {object} updateData normalized update data (only sent fields)
 */
function ubahanEventMemengaruhiPosting(existing, updateData) {
  if (!existing || !updateData) return false;
  const berubah = (key, sekarang) => updateData[key] !== undefined && updateData[key] !== sekarang;
  if (berubah("htm", existing.htm ?? null)) return true;
  if (berubah("htmGk", existing.htmGk ?? null)) return true;
  if (berubah("jenis", existing.jenis || "football")) return true;
  if (updateData.tglEvent !== undefined && waktuOf(updateData.tglEvent) !== waktuOf(existing.tglEvent)) return true;
  if (updateData.status !== undefined && updateData.status !== STATUS_COMPLETED) return true;
  return false;
}

/** P3: changing sudahBayar is refused (409) while the event is posted. */
async function assertBolehUbahBayar(tx, eventId) {
  if (await adaPostingAktif(tx, eventId)) throw conflictError(MSG.BAYAR_SUDAH_DIPOSTING);
}

/**
 * Event delete guard (every role), call after lockEvent: 409 when the event has
 * any journal (FK is RESTRICT too), any participant marked paid, or any rekap
 * row (keputusan T7: payments and rekap rows would otherwise be cascaded away).
 * Paid marks and rekap rows are written under the same event row lock.
 */
async function assertBolehHapusEvent(tx, eventId) {
  const n = await tx.jurnal.count({ where: { eventId } });
  if (n > 0) throw conflictError(MSG.HAPUS_EVENT_ADA_JURNAL);
  const bayar = await tx.eventParticipant.count({ where: { eventId, sudahBayar: true } });
  if (bayar > 0) throw conflictError(MSG.HAPUS_EVENT_ADA_BAYAR);
  const rekap = await tx.rekapKeuanganEvent.count({ where: { eventId } });
  if (rekap > 0) throw conflictError(MSG.HAPUS_EVENT_ADA_REKAP);
}

async function muatPesertaBayar(client, eventId) {
  return client.eventParticipant.findMany({
    where: { eventId, sudahBayar: true },
    select: { id: true, posisiUntukEvent: true, sudahBayar: true },
  });
}

async function muatBarisRekap(client, eventId) {
  return client.rekapKeuanganEvent.findMany({
    where: { eventId },
    orderBy: [{ dibuatPada: "asc" }, { id: "asc" }],
  });
}

const INCLUDE_BARIS_JURNAL = { baris: { include: { akun: true }, orderBy: { id: "asc" } } };

/**
 * Usernames of journal makers / posters, only for viewers with kelolaKeuangan
 * (admin, keuangan). Others (pengurus) get an empty map, so formatUser gives
 * null: a username can be a phone number (member accounts log in with noHp),
 * and who posted is an internal detail, not part of the read-only report.
 */
async function muatUserUntuk(viewer, prisma, ids) {
  if (!bisa(viewer, KAP.KELOLA_KEUANGAN)) return new Map();
  return muatUser(prisma, ids);
}

/**
 * Ids of draft events, or null when the viewer may see drafts
 * (lihatEventDraft). Draft events are hidden from the others (pengurus).
 */
async function idEventDraftTersembunyi(viewer, prisma) {
  if (bisa(viewer, KAP.LIHAT_EVENT_DRAFT)) return null;
  const rows = await prisma.event.findMany({ where: { status: STATUS_EVENT.DRAFT }, select: { id: true } });
  return (Array.isArray(rows) ? rows : []).map((e) => e.id).filter((id) => Number.isInteger(id));
}

async function muatUser(prisma, ids) {
  const unik = [...new Set(ids.filter((id) => Number.isInteger(id)))];
  if (unik.length === 0) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: unik } }, select: { id: true, username: true } });
  return new Map((Array.isArray(users) ? users : []).map((u) => [u.id, u]));
}

async function inTransaction(prisma, fn, pesanUnik) {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err)) throw conflictError(pesanUnik);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// DB functions (admin)
// ---------------------------------------------------------------------------

/**
 * GET /api/events/:id/keuangan (also the response of posting / batal-posting).
 * Draft event -> 404 without lihatEventDraft (same as a missing event).
 * Usernames (dibuatOleh, dipostingOleh) only with kelolaKeuangan.
 * @param {object|null} viewer req.user
 */
async function ambilKeuangan(viewer, eventIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || isHiddenFor(viewer, event)) throw notFoundError(MSG.EVENT_NOT_FOUND);

  const [peserta, baris, jurnal] = await Promise.all([
    muatPesertaBayar(prisma, eventId),
    muatBarisRekap(prisma, eventId),
    prisma.jurnal.findMany({
      where: { eventId },
      include: INCLUDE_BARIS_JURNAL,
      orderBy: [{ dibuatPada: "desc" }, { id: "desc" }],
    }),
  ]);
  const daftarJurnal = Array.isArray(jurnal) ? jurnal : [];
  const userById = await muatUserUntuk(viewer, prisma, daftarJurnal.map((j) => j.dibuatOleh));

  const htmOtomatis = hitungHtmOtomatis(event, peserta);
  const total = hitungTotal(htmOtomatis, baris);
  const aktif = daftarJurnal.find(isPostingAktif) || null;
  const alasan = alasanTidakBisaPosting(event, total, Boolean(aktif));

  return {
    event: {
      id: event.id,
      judul: event.judul,
      tglEvent: event.tglEvent,
      status: event.status,
      jenis: event.jenis,
      htm: event.htm ?? null,
      htmGk: event.htmGk ?? null,
    },
    kategori: KATEGORI.map((k) => ({ kode: k.kode, label: k.label, tipe: k.tipe })),
    htmOtomatis,
    baris: (Array.isArray(baris) ? baris : []).map(formatBaris),
    total,
    posting: aktif
      ? { jurnalId: aktif.id, dipostingPada: aktif.dibuatPada, dipostingOleh: formatUser(userById, aktif.dibuatOleh) }
      : null,
    bisaPosting: alasan === null,
    alasanTidakBisaPosting: alasan,
    jurnal: daftarJurnal.map((j) => formatJurnal(j, userById)),
  };
}

/** POST /api/events/:id/keuangan -> the new row. */
async function tambahBaris(actor, eventIdParam, body, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const input = validasiBarisBaru(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  const row = await inTransaction(
    prisma,
    async (tx) => {
      await lockEvent(tx, eventId);
      await assertBelumDiposting(tx, eventId);
      const n = await tx.rekapKeuanganEvent.count({ where: { eventId } });
      if (n >= MAKS_BARIS_PER_EVENT) throw conflictError(MSG.TERLALU_BANYAK_BARIS);
      return tx.rekapKeuanganEvent.create({
        data: { eventId, ...input, dibuatOleh: actorIdOf(actor), dibuatPada: now },
      });
    },
    MSG.SUDAH_DIPOSTING_REKAP,
  );
  return formatBaris(row);
}

async function muatBarisMilikEvent(tx, eventId, barisId) {
  const row = await tx.rekapKeuanganEvent.findUnique({ where: { id: barisId } });
  if (!row || row.eventId !== eventId) throw notFoundError(MSG.BARIS_NOT_FOUND);
  return row;
}

/** PUT /api/events/:id/keuangan/:barisId -> the updated row. */
async function ubahBaris(actor, eventIdParam, barisIdParam, body, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const barisId = parseId(barisIdParam, MSG.BARIS_NOT_FOUND);
  const data = validasiUbahBaris(body);
  const prisma = getPrisma(deps);

  try {
    const row = await inTransaction(
      prisma,
      async (tx) => {
        await lockEvent(tx, eventId);
        await muatBarisMilikEvent(tx, eventId, barisId);
        await assertBelumDiposting(tx, eventId);
        return tx.rekapKeuanganEvent.update({ where: { id: barisId }, data });
      },
      MSG.SUDAH_DIPOSTING_REKAP,
    );
    return formatBaris(row);
  } catch (err) {
    if (err && err.code === "P2025") throw notFoundError(MSG.BARIS_NOT_FOUND);
    throw err;
  }
}

/** DELETE /api/events/:id/keuangan/:barisId (204). */
async function hapusBaris(actor, eventIdParam, barisIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const barisId = parseId(barisIdParam, MSG.BARIS_NOT_FOUND);
  const prisma = getPrisma(deps);

  try {
    await inTransaction(
      prisma,
      async (tx) => {
        await lockEvent(tx, eventId);
        await muatBarisMilikEvent(tx, eventId, barisId);
        await assertBelumDiposting(tx, eventId);
        await tx.rekapKeuanganEvent.delete({ where: { id: barisId } });
      },
      MSG.SUDAH_DIPOSTING_REKAP,
    );
  } catch (err) {
    if (err && err.code === "P2025") throw notFoundError(MSG.BARIS_NOT_FOUND);
    throw err;
  }
}

/** POST /api/events/:id/keuangan/posting -> ambilKeuangan (201). */
async function posting(actor, eventIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  await inTransaction(
    prisma,
    async (tx) => {
      const event = await lockEvent(tx, eventId);
      const aktif = await adaPostingAktif(tx, eventId);
      if (aktif) throw conflictError(MSG.SUDAH_DIPOSTING);
      if (event.status !== STATUS_COMPLETED) throw conflictError(MSG.BELUM_SELESAI);
      // Sequential: one connection inside the interactive transaction.
      const peserta = await muatPesertaBayar(tx, eventId);
      const baris = await muatBarisRekap(tx, eventId);
      const akun = await tx.akunKeuangan.findMany();
      const total = hitungTotal(hitungHtmOtomatis(event, peserta), baris);
      const alasan = alasanTidakBisaPosting(event, total, false);
      if (alasan) throw conflictError(alasan);
      const akunByKode = Object.fromEntries((Array.isArray(akun) ? akun : []).map((a) => [a.kode, a]));
      const barisJurnal = susunBarisPosting(total, akunByKode);
      await tx.jurnal.create({
        data: {
          eventId,
          tanggal: event.tglEvent,
          keterangan: keteranganPosting(event),
          jenis: JENIS_JURNAL.POSTING,
          kunciPostingAktif: eventId,
          dibuatOleh: actorIdOf(actor),
          dibuatPada: now,
          baris: { create: barisJurnal },
        },
      });
    },
    MSG.SUDAH_DIPOSTING,
  );

  return ambilKeuangan(actor, eventId, deps);
}

/** POST /api/events/:id/keuangan/batal-posting -> ambilKeuangan (200). */
async function batalPosting(actor, eventIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const actorId = actorIdOf(actor);

  await inTransaction(
    prisma,
    async (tx) => {
      const event = await lockEvent(tx, eventId);
      const asli = await tx.jurnal.findFirst({
        where: WHERE_POSTING_AKTIF(eventId),
        include: { baris: { orderBy: { id: "asc" } } },
      });
      if (!asli) throw conflictError(MSG.TIDAK_ADA_POSTING);
      const barisJurnal = susunBarisPembalikan(asli.baris);
      // Clear the active-posting key first, then write the reversal.
      await tx.jurnal.update({
        where: { id: asli.id },
        data: { dibatalkanPada: now, dibatalkanOleh: actorId, kunciPostingAktif: null },
      });
      await tx.jurnal.create({
        data: {
          eventId,
          tanggal: asli.tanggal,
          keterangan: keteranganPembalikan(asli, event),
          jenis: JENIS_JURNAL.PEMBALIKAN,
          membalikJurnalId: asli.id,
          dibuatOleh: actorId,
          dibuatPada: now,
          baris: { create: barisJurnal },
        },
      });
    },
    MSG.TIDAK_ADA_POSTING,
  );

  return ambilKeuangan(actor, eventId, deps);
}

/**
 * GET /api/keuangan/ringkasan?dari=&sampai=
 * Without lihatEventDraft, journal lines of draft events are left out. They
 * always net to zero (posting needs a completed event, leaving completed
 * needs the posting reversed, and the reversal has the same tanggal), so the
 * totals do not change; this only keeps draft events out of the report.
 * @param {object|null} viewer req.user
 */
async function ringkasan(viewer, query, deps = {}) {
  const periode = parsePeriode(query);
  const prisma = getPrisma(deps);

  const whereBaris = periode.akhir ? { jurnal: { tanggal: { lt: periode.akhir } } } : {};
  const [akun, baris, aktif] = await Promise.all([
    prisma.akunKeuangan.findMany({ orderBy: { kode: "asc" } }),
    prisma.jurnalBaris.findMany({
      where: whereBaris,
      select: { akunId: true, debit: true, kredit: true, jurnal: { select: { eventId: true, tanggal: true } } },
    }),
    prisma.jurnal.findMany({
      where: { jenis: JENIS_JURNAL.POSTING, dibatalkanPada: null, eventId: { not: null } },
      select: { eventId: true },
    }),
  ]);
  const draftTersembunyi = await idEventDraftTersembunyi(viewer, prisma);
  const daftarBaris = (Array.isArray(baris) ? baris : []).filter(
    (b) => !draftTersembunyi || !(b.jurnal && draftTersembunyi.includes(b.jurnal.eventId)),
  );
  const mulaiTime = periode.mulai ? periode.mulai.getTime() : null;
  const eventIds = [
    ...new Set(
      daftarBaris
        .filter((b) => b.jurnal && (mulaiTime === null || new Date(b.jurnal.tanggal).getTime() >= mulaiTime))
        .map((b) => b.jurnal.eventId)
        .filter((id) => Number.isInteger(id)),
    ),
  ];
  const sudahDiposting = [...new Set((Array.isArray(aktif) ? aktif : []).map((j) => j.eventId))];
  const [events, belum] = await Promise.all([
    eventIds.length > 0
      ? prisma.event.findMany({ where: { id: { in: eventIds } }, select: { id: true, judul: true, tglEvent: true } })
      : [],
    prisma.event.findMany({
      where: { status: STATUS_COMPLETED, id: { notIn: sudahDiposting } },
      select: { id: true, judul: true, tglEvent: true },
      orderBy: [{ tglEvent: "desc" }, { id: "desc" }],
    }),
  ]);

  return hitungRingkasan({
    akun: Array.isArray(akun) ? akun : [],
    baris: daftarBaris,
    mulai: periode.mulai,
    events: Array.isArray(events) ? events : [],
    belumDiposting: Array.isArray(belum) ? belum : [],
    periode,
  });
}

/**
 * GET /api/keuangan/jurnal?dari=&sampai=&page=&pageSize=
 * Without lihatEventDraft, journals of draft events are not listed (and not
 * counted in total); usernames only with kelolaKeuangan.
 * @param {object|null} viewer req.user
 */
async function daftarJurnal(viewer, query, deps = {}) {
  const periode = parsePeriode(query);
  const { page, pageSize } = parsePaging(query);
  const prisma = getPrisma(deps);
  const tanggal = filterTanggal(periode);
  const where = tanggal ? { tanggal } : {};
  const draftTersembunyi = await idEventDraftTersembunyi(viewer, prisma);
  if (draftTersembunyi && draftTersembunyi.length > 0) {
    // eventId NOT IN (...) alone would also drop journals without an event.
    where.OR = [{ eventId: null }, { eventId: { notIn: draftTersembunyi } }];
  }

  const [total, rows] = await Promise.all([
    prisma.jurnal.count({ where }),
    prisma.jurnal.findMany({
      where,
      include: { ...INCLUDE_BARIS_JURNAL, event: { select: { id: true, judul: true } } },
      orderBy: [{ tanggal: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const daftar = Array.isArray(rows) ? rows : [];
  const userById = await muatUserUntuk(viewer, prisma, daftar.map((j) => j.dibuatOleh));
  return {
    items: daftar.map((j) => ({
      ...formatJurnal(j, userById),
      event: j.event ? { id: j.event.id, judul: j.event.judul } : null,
    })),
    total: Number.isInteger(total) ? total : 0,
    page,
    pageSize,
  };
}

module.exports = {
  MAX_INT4,
  MAKS_JUMLAH,
  MAKS_KETERANGAN,
  MAKS_BARIS_PER_EVENT,
  MAKS_PAGE_SIZE,
  KATEGORI,
  KODE_KATEGORI,
  AKUN,
  KODE_KAS,
  JENIS_JURNAL,
  MSG,
  // pure
  validasiKategori,
  validasiJumlah,
  validasiKeterangan,
  validasiBarisBaru,
  validasiUbahBaris,
  parseTanggalWib,
  parsePeriode,
  parsePaging,
  hitungHtmOtomatis,
  hitungTotal,
  alasanTidakBisaPosting,
  assertSeimbang,
  susunBarisPosting,
  susunBarisPembalikan,
  formatJurnal,
  hitungRingkasan,
  // DB
  ubahanEventMemengaruhiPosting,
  adaPostingAktif,
  assertTidakAdaPostingAktif,
  assertBolehUbahBayar,
  assertBolehHapusEvent,
  ambilKeuangan,
  tambahBaris,
  ubahBaris,
  hapusBaris,
  posting,
  batalPosting,
  ringkasan,
  daftarJurnal,
};
