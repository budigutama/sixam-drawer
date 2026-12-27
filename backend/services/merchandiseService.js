/**
 * Merchandise Service (peta fitur 5.1, katalog)
 * Plan: docs/rencana/2026-12-14-preorder-merchandise.md, rules K1-K10.
 *
 * - Pure validators (K2-K7) need no Prisma and no clock.
 * - DB functions take `deps = { prisma, now }` for tests.
 * - Every write that touches an existing item: $transaction(fn, TX_OPTIONS)
 *   -> lockMerchandise (SELECT ... FOR UPDATE) -> checks -> write. The
 *   response is read AFTER commit with the plain client, so the row lock is
 *   held only for lock + checks + write. Orders (T2) take the same lock.
 * - jenis (rencana 2026-12-21): jersey | lainnya; cannot change while the
 *   item has active orders (409). fotoVersi comes from the foto relation
 *   (versi only; the image bytes are never selected here).
 * - Privacy: every query uses an explicit `select` per role (white list) and
 *   the response object is built field by field. Members never see inactive
 *   items (list and detail 404) and never get dibuatOleh or order counts.
 *   `dibuka` is computed on the server: aktif && now < batasPesan.
 */

const { ServiceError, validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { KAP, bisa } = require("./kapabilitas");
const { validasiUrl, MSG: MSG_DOKUMENTASI } = require("./dokumentasiService");
const { parseTeksWaktu } = require("./pertandinganService");

// ---------------------------------------------------------------------------
// Limits (plan "Model data" + K2-K7)
// ---------------------------------------------------------------------------
const MAKS_NAMA = 100;
const MAKS_DESKRIPSI = 1000;
const MAKS_FOTO_URL = 2048;
const MIN_HARGA = 0;
const MAKS_HARGA = 10000000;
const MAKS_JUMLAH_UKURAN = 15;
const MAKS_PANJANG_UKURAN = 10;
const TAHUN_MIN = 2000; // fixed inside parseTeksWaktu
const TAHUN_MAKS = 2999;

/** Largest value of a Postgres INT4 (Prisma Int) column. */
const MAX_ID = 2147483647;

// Order statuses (pesanan_merchandise.status CHECK). The order service (T2)
// owns the transitions; the catalog only needs to know "dibatalkan".
const STATUS_PESANAN = Object.freeze({
  DIPESAN: "dipesan",
  DIBAYAR: "dibayar",
  DIPRODUKSI: "diproduksi",
  SIAP_DIAMBIL: "siap_diambil",
  SELESAI: "selesai",
  DIBATALKAN: "dibatalkan",
});
const VALID_STATUS_PESANAN = Object.freeze(Object.values(STATUS_PESANAN));

// Jenis barang (rencana 2026-12-21). jersey: orders carry nomorPunggung +
// namaSet and jumlah is always 1.
const JENIS = Object.freeze({ JERSEY: "jersey", LAINNYA: "lainnya" });
const VALID_JENIS = Object.freeze(Object.values(JENIS));

const FILTER_STATUS = Object.freeze({ BUKA: "buka", TUTUP: "tutup" });
const VALID_FILTER_STATUS = Object.freeze(Object.values(FILTER_STATUS));

const MSG = Object.freeze({
  NOT_FOUND: "Merchandise not found",
  BODY_INVALID: "Request body must be an object.",
  BODY_EMPTY: "Nothing to update.",
  NAMA_INVALID: `nama is required and must be plain text of at most ${MAKS_NAMA} characters.`,
  DESKRIPSI_INVALID: `deskripsi must be text of at most ${MAKS_DESKRIPSI} characters.`,
  FOTO_URL_INVALID: "fotoUrl must be a valid https link (or empty).",
  FOTO_URL_TOO_LONG: `fotoUrl must be at most ${MAKS_FOTO_URL} characters.`,
  HARGA_INVALID: `harga must be a whole number from ${MIN_HARGA} to ${MAKS_HARGA}.`,
  UKURAN_INVALID:
    `ukuran must be a list of at most ${MAKS_JUMLAH_UKURAN} sizes, each 1 to ${MAKS_PANJANG_UKURAN} ` +
    "characters (letters, digits, space, - or /).",
  UKURAN_DUPLICATE: "ukuran must not contain the same size twice.",
  BATAS_PESAN_INVALID: `batasPesan must be a valid date and time (year ${TAHUN_MIN}-${TAHUN_MAKS}).`,
  AKTIF_INVALID: "aktif must be true or false.",
  JENIS_INVALID: "Jenis harus jersey atau lainnya.",
  JENIS_DIKUNCI: "Jenis tidak bisa diubah karena barang sudah punya pesanan aktif.",
  STATUS_FILTER_INVALID: `status must be one of: ${VALID_FILTER_STATUS.join(", ")}`,
  // K9
  UKURAN_DIPAKAI: "Sizes that still have active orders cannot be removed or renamed.",
  UKURAN_JENIS_BERUBAH: "Cannot switch between sized and unsized while the item has active orders.",
  // K10
  HAS_ORDERS: "Merchandise with orders cannot be deleted; deactivate it instead.",
});

// ---------------------------------------------------------------------------
// Character rules (same sets as dokumentasiService judul)
// ---------------------------------------------------------------------------
// C0/C1 control characters (newline and tab included) and bidi embeddings /
// overrides / isolates.
// eslint-disable-next-line no-control-regex
const KARAKTER_KONTROL = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
// Same, but newline allowed (deskripsi). CR is normalized to LF first.
// eslint-disable-next-line no-control-regex
const KARAKTER_KONTROL_KECUALI_LF = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
// Zero-width / invisible format characters and BOM. Checked on the UNtrimmed
// value, because String#trim removes U+FEFF.
const KARAKTER_TAK_TERLIHAT = /[​-‏⁠-⁤⁦-⁯﻿]/;
// Text made only of whitespace and blank-looking characters.
const HANYA_TAK_TERLIHAT = /^[\s­͏ᅟᅠ᠎⠀ㅤﾠ]+$/;
// Lone UTF-16 surrogates cannot be stored as UTF-8 by Postgres.
const SURROGATE_TUNGGAL = /\p{Surrogate}/u;
// K4: size labels. ASCII only, so case-insensitive comparison is exact.
const POLA_UKURAN = /^[A-Za-z0-9 \/-]+$/;

/** Number of Unicode code points (what Postgres char_length counts). */
function panjangKarakter(s) {
  return Array.from(s).length;
}

function adaKarakterTerlarang(teks, pola) {
  return KARAKTER_TAK_TERLIHAT.test(teks) || SURROGATE_TUNGGAL.test(teks) || pola.test(teks);
}

// ---------------------------------------------------------------------------
// Validators (K2-K7). Each returns the value to store or throws 400.
// ---------------------------------------------------------------------------

/**
 * Single-line plain text, 1..maks code points after trim, no control or
 * invisible characters. Shared with the order service (keterangan,
 * catatanAdmin). `opsional`: undefined / null / blank -> null.
 */
function validasiTeksPolos(value, maks, pesan, opsional = false) {
  if (opsional && (value === undefined || value === null)) return null;
  if (typeof value !== "string") throw validationError(pesan);
  if (adaKarakterTerlarang(value, KARAKTER_KONTROL)) throw validationError(pesan);
  const teks = value.trim();
  if (teks === "") {
    if (opsional) return null;
    throw validationError(pesan);
  }
  if (HANYA_TAK_TERLIHAT.test(teks)) throw validationError(pesan);
  if (panjangKarakter(teks) > maks) throw validationError(pesan);
  return teks;
}

/** K2: required plain text, 1..100 after trim, no control/invisible chars. */
function validasiNama(value) {
  return validasiTeksPolos(value, MAKS_NAMA, MSG.NAMA_INVALID);
}

/** K2: optional text up to 1000, newlines allowed. Empty / null -> null. */
function validasiDeskripsi(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.DESKRIPSI_INVALID);
  const teks = value.replace(/\r\n?/g, "\n");
  if (adaKarakterTerlarang(teks, KARAKTER_KONTROL_KECUALI_LF)) throw validationError(MSG.DESKRIPSI_INVALID);
  const deskripsi = teks.trim();
  if (deskripsi === "") return null;
  if (HANYA_TAK_TERLIHAT.test(deskripsi)) throw validationError(MSG.DESKRIPSI_INVALID);
  if (panjangKarakter(deskripsi) > MAKS_DESKRIPSI) throw validationError(MSG.DESKRIPSI_INVALID);
  return deskripsi;
}

/**
 * K3: optional https link checked by dokumentasiService.validasiUrl
 * (unchanged); null / blank -> null. Its "url ..." messages are mapped to
 * fotoUrl messages.
 */
function validasiFotoUrl(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.FOTO_URL_INVALID);
  if (value.trim() === "") return null;
  try {
    return validasiUrl(value);
  } catch (err) {
    if (err instanceof ServiceError && err.status === 400) {
      const terlaluPanjang = err.message === MSG_DOKUMENTASI.URL_TOO_LONG;
      throw validationError(terlaluPanjang ? MSG.FOTO_URL_TOO_LONG : MSG.FOTO_URL_INVALID);
    }
    throw err;
  }
}

/**
 * K5: whole rupiah 0..10000000, same input rules as event htm: a number or a
 * string of digits only (surrounding spaces allowed). Required (no blank).
 */
function validasiHarga(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) n = parseInt(value, 10);
  if (!Number.isInteger(n) || n < MIN_HARGA || n > MAKS_HARGA) throw validationError(MSG.HARGA_INVALID);
  return n === 0 ? 0 : n; // -0 -> 0
}

/**
 * K4: array of size labels, max 15, each trimmed 1..10 characters of
 * letters, digits, space, "-" or "/" (inner spaces collapsed), unique without
 * case, order kept. Empty array = item without sizes.
 * @returns {string[]}
 */
function validasiUkuran(value) {
  if (!Array.isArray(value) || value.length > MAKS_JUMLAH_UKURAN) throw validationError(MSG.UKURAN_INVALID);
  const hasil = [];
  const sudah = new Set();
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    if (typeof item !== "string") throw validationError(MSG.UKURAN_INVALID);
    // Before trim: trim would silently drop BOM, tabs and newlines.
    if (adaKarakterTerlarang(item, KARAKTER_KONTROL)) throw validationError(MSG.UKURAN_INVALID);
    const label = item.trim().replace(/ {2,}/g, " ");
    if (label === "" || label.length > MAKS_PANJANG_UKURAN || !POLA_UKURAN.test(label)) {
      throw validationError(MSG.UKURAN_INVALID);
    }
    const kunci = label.toUpperCase();
    if (sudah.has(kunci)) throw validationError(MSG.UKURAN_DUPLICATE);
    sudah.add(kunci);
    hasil.push(label);
  }
  return hasil;
}

/**
 * K6: required. ISO date/time with offset, or without offset = WIB (same
 * parser as pertandingan waktuMulai), year 2000-2999. A date only is 00:00
 * WIB. Past values are allowed.
 * @returns {Date}
 */
function validasiBatasPesan(value) {
  if (typeof value !== "string") throw validationError(MSG.BATAS_PESAN_INVALID);
  const d = parseTeksWaktu(value.trim(), TAHUN_MAKS);
  if (!d) throw validationError(MSG.BATAS_PESAN_INVALID);
  return d;
}

/** K7: strict boolean. */
function validasiAktif(value) {
  if (value !== true && value !== false) throw validationError(MSG.AKTIF_INVALID);
  return value;
}

/** jersey | lainnya (exact, lower case). */
function validasiJenis(value) {
  if (typeof value !== "string" || !VALID_JENIS.includes(value)) throw validationError(MSG.JENIS_INVALID);
  return value;
}

/** Stored jenis of a row; anything but "jersey" counts as lainnya. */
function jenisDari(row) {
  return row && row.jenis === JENIS.JERSEY ? JENIS.JERSEY : JENIS.LAINNYA;
}

/** ?status=buka|tutup; absent / blank -> null. */
function validasiFilterStatus(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.STATUS_FILTER_INVALID);
  const s = value.trim();
  if (s === "") return null;
  if (!VALID_FILTER_STATUS.includes(s)) throw validationError(MSG.STATUS_FILTER_INVALID);
  return s;
}

// ---------------------------------------------------------------------------
// Body parsing
// ---------------------------------------------------------------------------

function isBody(body) {
  return Boolean(body) && typeof body === "object" && !Array.isArray(body);
}

function ada(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

/**
 * POST body (K1-K7). Unknown fields (id, dibuatOleh, createdAt, ...) are
 * ignored. nama, harga, ukuran and batasPesan are required.
 */
function parseBodyBuat(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  return {
    nama: validasiNama(body.nama),
    deskripsi: ada(body, "deskripsi") ? validasiDeskripsi(body.deskripsi) : null,
    fotoUrl: ada(body, "fotoUrl") ? validasiFotoUrl(body.fotoUrl) : null,
    harga: validasiHarga(body.harga),
    ukuran: validasiUkuran(body.ukuran),
    batasPesan: validasiBatasPesan(body.batasPesan),
    aktif: ada(body, "aktif") ? validasiAktif(body.aktif) : false,
    jenis: ada(body, "jenis") ? validasiJenis(body.jenis) : JENIS.LAINNYA,
  };
}

/** PUT body: any subset of the POST fields; empty -> 400. */
function parseBodyUbah(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const data = {};
  if (ada(body, "nama")) data.nama = validasiNama(body.nama);
  if (ada(body, "deskripsi")) data.deskripsi = validasiDeskripsi(body.deskripsi);
  if (ada(body, "fotoUrl")) data.fotoUrl = validasiFotoUrl(body.fotoUrl);
  if (ada(body, "harga")) data.harga = validasiHarga(body.harga);
  if (ada(body, "ukuran")) data.ukuran = validasiUkuran(body.ukuran);
  if (ada(body, "batasPesan")) data.batasPesan = validasiBatasPesan(body.batasPesan);
  if (ada(body, "aktif")) data.aktif = validasiAktif(body.aktif);
  if (ada(body, "jenis")) data.jenis = validasiJenis(body.jenis);
  if (Object.keys(data).length === 0) throw validationError(MSG.BODY_EMPTY);
  return data;
}

// ---------------------------------------------------------------------------
// White lists per role
// ---------------------------------------------------------------------------

// Uploaded photo: only its version (for fotoVersi), NEVER the bytes.
const SELECT_FOTO_VERSI = Object.freeze({ select: Object.freeze({ versi: true }) });

// Columns a member may receive. aktif is selected only to compute `dibuka`.
const SELECT_MEMBER = Object.freeze({
  id: true,
  nama: true,
  deskripsi: true,
  fotoUrl: true,
  harga: true,
  ukuran: true,
  batasPesan: true,
  aktif: true,
  jenis: true,
  foto: SELECT_FOTO_VERSI,
});

const SELECT_ADMIN = Object.freeze({
  ...SELECT_MEMBER,
  dibuatOleh: true,
  createdAt: true,
  updatedAt: true,
});

// Response keys per role (tests check these exactly).
const FIELD_MEMBER = Object.freeze([
  "id",
  "nama",
  "deskripsi",
  "fotoUrl",
  "fotoVersi",
  "jenis",
  "harga",
  "ukuran",
  "batasPesan",
  "dibuka",
]);
const FIELD_ADMIN = Object.freeze([
  ...FIELD_MEMBER,
  "aktif",
  "jumlahPesananAktif",
  "dibuatOleh",
  "createdAt",
  "updatedAt",
]);

function toMs(value) {
  if (value instanceof Date) return value.getTime();
  return new Date(value).getTime();
}

/** aktif && now < batasPesan. */
function hitungDibuka(row, now) {
  return row.aktif === true && now.getTime() < toMs(row.batasPesan);
}

/**
 * Builds the response item field by field (never spreads the row).
 * @param {object} row merchandise row (selected with SELECT_MEMBER / SELECT_ADMIN)
 * @param {object|null} viewer req.user
 * @param {Date} now
 * @param {number} [jumlahPesananAktif] kelolaMerchandise only
 */
function susunItem(row, viewer, now, jumlahPesananAktif = 0) {
  const item = {
    id: row.id,
    nama: row.nama,
    deskripsi: row.deskripsi ?? null,
    fotoUrl: row.fotoUrl ?? null,
    // Version of the uploaded photo (GET /api/merchandise/:id/foto), or null.
    fotoVersi: row.foto && typeof row.foto.versi === "string" ? row.foto.versi : null,
    jenis: jenisDari(row),
    harga: row.harga,
    ukuran: Array.isArray(row.ukuran) ? [...row.ukuran] : [],
    batasPesan: row.batasPesan,
    dibuka: hitungDibuka(row, now),
  };
  // Catalog management fields: kelolaMerchandise only (admin, eo). Pengurus
  // (lihatLaporanPO) sees items like a member.
  if (bisa(viewer, KAP.KELOLA_MERCHANDISE)) {
    item.aktif = row.aktif === true;
    item.jumlahPesananAktif = jumlahPesananAktif;
    item.dibuatOleh = row.dibuatOleh ?? null;
    item.createdAt = row.createdAt;
    item.updatedAt = row.updatedAt;
  }
  return item;
}

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

function actorId(actor) {
  return actor && Number.isInteger(actor.id) ? actor.id : null;
}

/** Id from the URL: digits only, 1..MAX_ID, else 404 (no query). */
function parseId(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\d+$/.test(value)) n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_ID) throw notFoundError(MSG.NOT_FOUND);
  return n;
}

/**
 * Locks the merchandise row (SELECT ... FOR UPDATE) and returns it.
 * Order writes (T2) and catalog writes use this same lock (P4).
 * @throws 404 when the row does not exist
 */
async function lockMerchandise(tx, merchandiseId) {
  // Tagged template: the id is a bind parameter ($1), never concatenated.
  await tx.$queryRaw`SELECT id FROM merchandise WHERE id = ${merchandiseId} FOR UPDATE`;
  const row = await tx.merchandise.findUnique({ where: { id: merchandiseId } });
  if (!row) throw notFoundError(MSG.NOT_FOUND);
  return row;
}

/** Runs fn(tx) in a transaction; maps Prisma codes. */
async function dalamTransaksi(prisma, fn) {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    // Row vanished meanwhile.
    if (err && err.code === "P2025") throw notFoundError(MSG.NOT_FOUND);
    // FK RESTRICT from pesanan_merchandise (K10, defensive).
    if (err && err.code === "P2003") throw conflictError(MSG.HAS_ORDERS);
    // P2028 and anything else: toHttpError decides (503 / 500).
    throw err;
  }
}

const WHERE_PESANAN_AKTIF = Object.freeze({ status: { not: STATUS_PESANAN.DIBATALKAN } });

/** Map merchandiseId -> number of orders that are not dibatalkan. */
async function hitungPesananAktif(client, ids) {
  const hasil = new Map();
  if (ids.length === 0) return hasil;
  const rows = await client.pesananMerchandise.groupBy({
    by: ["merchandiseId"],
    where: { merchandiseId: { in: ids }, ...WHERE_PESANAN_AKTIF },
    _count: { _all: true },
  });
  for (const r of rows || []) {
    hasil.set(r.merchandiseId, (r._count && r._count._all) || 0);
  }
  return hasil;
}

/** Item read after commit with the plain client (kelolaMerchandise view). */
async function bacaUntukAdmin(client, id, viewer, now) {
  const row = await client.merchandise.findUnique({ where: { id }, select: SELECT_ADMIN });
  if (!row) throw notFoundError(MSG.NOT_FOUND);
  const jumlah = await hitungPesananAktif(client, [id]);
  return susunItem(row, viewer, now, jumlah.get(id) || 0);
}

// ---------------------------------------------------------------------------
// Endpoints 1-5
// ---------------------------------------------------------------------------

/**
 * GET /api/merchandise (member + admin), ?status=buka|tutup.
 * Without kelolaMerchandise: only aktif items. With it (admin, eo): all
 * items + aktif + jumlahPesananAktif.
 */
async function daftarMerchandise(viewer, query = {}, deps = {}) {
  const filter = validasiFilterStatus(query && query.status);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const admin = bisa(viewer, KAP.KELOLA_MERCHANDISE);

  const syarat = [];
  if (!admin) syarat.push({ aktif: true });
  if (filter === FILTER_STATUS.BUKA) {
    syarat.push({ aktif: true }, { batasPesan: { gt: now } });
  } else if (filter === FILTER_STATUS.TUTUP) {
    syarat.push(admin ? { OR: [{ aktif: false }, { batasPesan: { lte: now } }] } : { batasPesan: { lte: now } });
  }
  const where = syarat.length === 0 ? {} : { AND: syarat };

  const rows = await prisma.merchandise.findMany({
    where,
    select: admin ? SELECT_ADMIN : SELECT_MEMBER,
    orderBy: [{ batasPesan: "desc" }, { id: "desc" }],
  });
  // Defensive: never trust the query filter alone for the privacy rule.
  const terlihat = (rows || []).filter((r) => admin || r.aktif === true);
  const jumlah = admin ? await hitungPesananAktif(prisma, terlihat.map((r) => r.id)) : new Map();
  return terlihat.map((r) => susunItem(r, viewer, now, jumlah.get(r.id) || 0));
}

/** GET /api/merchandise/:id (member + staff). Inactive -> 404 without kelolaMerchandise. */
async function ambilMerchandise(viewer, idParam, deps = {}) {
  const id = parseId(idParam);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  if (bisa(viewer, KAP.KELOLA_MERCHANDISE)) return bacaUntukAdmin(prisma, id, viewer, now);
  const row = await prisma.merchandise.findUnique({ where: { id }, select: SELECT_MEMBER });
  if (!row || row.aktif !== true) throw notFoundError(MSG.NOT_FOUND);
  return susunItem(row, viewer, now);
}

/** POST /api/merchandise (admin). */
async function buatMerchandise(actor, body, deps = {}) {
  const data = parseBodyBuat(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const row = await prisma.merchandise.create({
    data: { ...data, dibuatOleh: actorId(actor) },
    select: { id: true },
  });
  return bacaUntukAdmin(prisma, row.id, actor, now);
}

/** Exact labels that are in `lama` but not in `baru`. */
function ukuranDihapus(lama, baru) {
  const tetap = new Set(baru);
  return (lama || []).filter((u) => !tetap.has(u));
}

/**
 * K9 check inside the locked transaction. Only orders that are not
 * dibatalkan count. A size counts as removed when its exact spelling is gone
 * (a case change renames it, and orders keep the old spelling).
 */
async function cekUbahUkuran(tx, row, ukuranBaru) {
  const lama = Array.isArray(row.ukuran) ? row.ukuran : [];
  const lamaKosong = lama.length === 0;
  const baruKosong = ukuranBaru.length === 0;
  if (lamaKosong !== baruKosong) {
    const n = await tx.pesananMerchandise.count({ where: { merchandiseId: row.id, ...WHERE_PESANAN_AKTIF } });
    if (n > 0) throw conflictError(MSG.UKURAN_JENIS_BERUBAH);
    return;
  }
  const dihapus = ukuranDihapus(lama, ukuranBaru);
  if (dihapus.length === 0) return;
  const n = await tx.pesananMerchandise.count({
    where: { merchandiseId: row.id, ukuran: { in: dihapus }, ...WHERE_PESANAN_AKTIF },
  });
  if (n > 0) throw conflictError(MSG.UKURAN_DIPAKAI);
}

/**
 * Jenis change inside the locked transaction: not allowed while the item has
 * an order that is not dibatalkan (old orders would miss or carry
 * nomorPunggung / namaSet). The same jenis is not a change.
 */
async function cekUbahJenis(tx, row, jenisBaru) {
  if (jenisBaru === jenisDari(row)) return;
  const n = await tx.pesananMerchandise.count({ where: { merchandiseId: row.id, ...WHERE_PESANAN_AKTIF } });
  if (n > 0) throw conflictError(MSG.JENIS_DIKUNCI);
}

/**
 * PUT /api/merchandise/:id (admin), partial. K8: harga changes never touch
 * existing orders (they keep their snapshot). batasPesan may change anytime.
 */
async function ubahMerchandise(actor, idParam, body, deps = {}) {
  const id = parseId(idParam);
  const data = parseBodyUbah(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  await dalamTransaksi(prisma, async (tx) => {
    const row = await lockMerchandise(tx, id);
    if (data.ukuran !== undefined) await cekUbahUkuran(tx, row, data.ukuran);
    if (data.jenis !== undefined) await cekUbahJenis(tx, row, data.jenis);
    await tx.merchandise.update({ where: { id }, data, select: { id: true } });
  });
  return bacaUntukAdmin(prisma, id, actor, now);
}

/** DELETE /api/merchandise/:id (admin). K10: only without any order. */
async function hapusMerchandise(actor, idParam, deps = {}) {
  const id = parseId(idParam);
  const prisma = getPrisma(deps);

  await dalamTransaksi(prisma, async (tx) => {
    await lockMerchandise(tx, id);
    const n = await tx.pesananMerchandise.count({ where: { merchandiseId: id } });
    if (n > 0) throw conflictError(MSG.HAS_ORDERS);
    await tx.merchandise.delete({ where: { id } });
  });
  return { id };
}

module.exports = {
  MAKS_NAMA,
  MAKS_DESKRIPSI,
  MAKS_FOTO_URL,
  MIN_HARGA,
  MAKS_HARGA,
  MAKS_JUMLAH_UKURAN,
  MAKS_PANJANG_UKURAN,
  TAHUN_MIN,
  TAHUN_MAKS,
  MAX_ID,
  STATUS_PESANAN,
  VALID_STATUS_PESANAN,
  JENIS,
  VALID_JENIS,
  FILTER_STATUS,
  MSG,
  SELECT_MEMBER,
  SELECT_ADMIN,
  FIELD_MEMBER,
  FIELD_ADMIN,
  // pure
  validasiTeksPolos,
  validasiNama,
  validasiDeskripsi,
  validasiFotoUrl,
  validasiHarga,
  validasiUkuran,
  validasiBatasPesan,
  validasiAktif,
  validasiJenis,
  jenisDari,
  validasiFilterStatus,
  parseBodyBuat,
  parseBodyUbah,
  hitungDibuka,
  susunItem,
  parseId,
  // DB
  getPrisma,
  nowOf,
  actorId,
  dalamTransaksi,
  lockMerchandise,
  bacaUntukAdmin,
  daftarMerchandise,
  ambilMerchandise,
  buatMerchandise,
  ubahMerchandise,
  hapusMerchandise,
};
