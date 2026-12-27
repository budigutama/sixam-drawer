/**
 * Pesanan Merchandise Service (peta fitur 5.2-5.4: pesan, status, rekap)
 * Plan: docs/rencana/2026-12-14-preorder-merchandise.md, rules P1-P12,
 * S1-S8, R1-R4, endpoints 6-12.
 *
 * - Pure validators and the transition table need no Prisma and no clock.
 * - DB functions take `deps = { prisma, now }` (same as merchandiseService),
 *   so tests can pass a fake client and a fixed clock.
 * - The member is ALWAYS req.user.playerId; ids, prices, status and admin
 *   fields in the body are ignored (P1).
 * - Order create and member cancel: $transaction(fn, TX_OPTIONS) ->
 *   lockMerchandise (the same row lock as catalog writes) -> read the clock
 *   -> checks -> write. The clock is read after the lock so time spent
 *   waiting on it counts against batasPesan.
 *   Status changes use conditional updates (S5) and the bulk change is all or
 *   nothing inside one transaction (S6).
 * - Responses are read AFTER commit and built field by field from explicit
 *   white-list selects per role. Admin-only columns: catatanAdmin, dibuatOleh,
 *   statusDiubahPada, statusDiubahOleh (and playerId/updatedAt, which members
 *   do not need). noHp only in endpoints 9 and 12.
 * - Endpoints 9 and 12 (laporan PO, lihatLaporanPO: admin, eo, pengurus) are
 *   filtered per viewer (rencana 2026-12-27): the admin-only order columns
 *   only with kelolaMerchandise, the orderer noHp only with lihatNoHp. So
 *   pengurus gets the report without noHp, catatanAdmin, dibuatOleh, etc.
 * - Jersey (rencana 2026-12-21): for items with jenis "jersey" an order needs
 *   nomorPunggung (0-99) and namaSet (1-15, stored upper case) and jumlah is
 *   always 1. For "lainnya" both fields are rejected. The jenis is read from
 *   the LOCKED item row in the same transaction as the insert, so a
 *   concurrent jenis change cannot produce an inconsistent order.
 */

const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { assertTerverifikasi } = require("./statusAkun");
const { MSG: MSG_REGISTRASI } = require("./registrationService");
const { KAP, bisa } = require("./kapabilitas");
const {
  MAX_ID,
  JENIS,
  jenisDari,
  STATUS_PESANAN,
  VALID_STATUS_PESANAN,
  MSG: MSG_MERCHANDISE,
  lockMerchandise,
  parseId,
  validasiTeksPolos,
} = require("./merchandiseService");

// ---------------------------------------------------------------------------
// Limits (P3, P5, S6, model)
// ---------------------------------------------------------------------------
const MIN_JUMLAH = 1;
const MAKS_JUMLAH = 20;
const MAKS_PESANAN_AKTIF = 10;
const MAKS_KETERANGAN = 100;
const MAKS_CATATAN_ADMIN = 200;
const MAKS_PANJANG_UKURAN = 10;
const MAKS_ID_MASSAL = 500;
const MIN_NOMOR_PUNGGUNG = 0;
const MAKS_NOMOR_PUNGGUNG = 99;
const MAKS_NAMA_SET = 15;
// Letters, digits, space, "." and "-" (checked after trim + space collapse).
const POLA_NAMA_SET = /^[A-Za-z0-9 .-]+$/;
// Control, zero-width and bidi characters (checked before trim).
// eslint-disable-next-line no-control-regex
const KARAKTER_TERLARANG_NAMA_SET = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

const S = STATUS_PESANAN;

// S1: forward order. dibatalkan is outside the flow (S4).
const ALUR_STATUS = Object.freeze([S.DIPESAN, S.DIBAYAR, S.DIPRODUKSI, S.SIAP_DIAMBIL, S.SELESAI]);
// S4: admin may cancel only from these.
const BOLEH_DIBATALKAN_ADMIN = Object.freeze([S.DIPESAN, S.DIBAYAR]);
// R3: "sudah bayar ke atas".
const STATUS_SUDAH_BAYAR = Object.freeze([S.DIBAYAR, S.DIPRODUKSI, S.SIAP_DIAMBIL, S.SELESAI]);

const MSG = Object.freeze({
  NOT_LINKED: MSG_REGISTRASI.NOT_LINKED,
  PLAYER_INACTIVE: "Your player is not active.",
  MERCHANDISE_NOT_FOUND: MSG_MERCHANDISE.NOT_FOUND,
  ORDER_NOT_FOUND: "Order not found",
  BODY_INVALID: MSG_MERCHANDISE.BODY_INVALID,
  BODY_EMPTY: MSG_MERCHANDISE.BODY_EMPTY,
  // P2-P5
  UKURAN_INVALID: "ukuran must be one of the sizes of this item.",
  UKURAN_NOT_ALLOWED: "This item has no sizes; ukuran must be empty.",
  JUMLAH_INVALID: `jumlah must be a whole number from ${MIN_JUMLAH} to ${MAKS_JUMLAH}.`,
  KETERANGAN_INVALID: `keterangan must be plain text of at most ${MAKS_KETERANGAN} characters.`,
  CLOSED: "Pre-order for this item is closed.",
  // Jersey (rencana 2026-12-21)
  NOMOR_PUNGGUNG_INVALID: `Nomor punggung wajib diisi, angka bulat ${MIN_NOMOR_PUNGGUNG} sampai ${MAKS_NOMOR_PUNGGUNG}.`,
  NAMA_SET_INVALID:
    `Nama set wajib diisi, 1 sampai ${MAKS_NAMA_SET} karakter (huruf, angka, spasi, titik, atau tanda hubung).`,
  JERSEY_JUMLAH: "Jersey dipesan satu per pesanan.",
  JERSEY_SAJA: "Nomor punggung dan nama set hanya untuk jersey.",
  LIMIT: `You can have at most ${MAKS_PESANAN_AKTIF} active orders for this item.`,
  // P7
  CANCEL_STATUS: "Only orders with status dipesan can be cancelled.",
  // S3-S7
  STATUS_INVALID: `status must be one of: ${VALID_STATUS_PESANAN.join(", ")}`,
  DARI_INVALID: `dari must be one of: ${VALID_STATUS_PESANAN.join(", ")}`,
  KE_INVALID: `ke must be one of: ${VALID_STATUS_PESANAN.join(", ")}`,
  DARI_REQUIRED: "dari (the current status) is required when changing status.",
  TRANSISI_INVALID: (dari, ke) => `Cannot change order status from ${dari} to ${ke}.`,
  STATUS_CHANGED: "Order status has changed; reload.",
  CATATAN_INVALID: `catatanAdmin must be plain text of at most ${MAKS_CATATAN_ADMIN} characters.`,
  IDS_INVALID: `pesananIds must be a list of 1 to ${MAKS_ID_MASSAL} order ids.`,
  IDS_DUPLICATE: "pesananIds must not contain the same id twice.",
  MASSAL_TIDAK_COCOK: (tidakCocok, total) =>
    `Order status has changed; reload. ${tidakCocok} of ${total} orders are missing or no longer have the expected status; nothing was changed.`,
});

// ---------------------------------------------------------------------------
// Column classification + white-list selects (privacy guard test reads these)
// ---------------------------------------------------------------------------

// Columns a member may receive for HIS OWN order.
const KOLOM_PESANAN_MEMBER = Object.freeze([
  "id",
  "merchandiseId",
  "ukuran",
  "jumlah",
  "hargaSatuan",
  "totalHarga",
  "keterangan",
  // Jersey only; visible to the member who ordered (and admin).
  "nomorPunggung",
  "namaSet",
  "status",
  "createdAt",
]);
// Never sent to members; in the PO report only with kelolaMerchandise.
const KOLOM_PESANAN_ADMIN_SAJA = Object.freeze([
  "playerId",
  "catatanAdmin",
  "dibuatOleh",
  "statusDiubahPada",
  "statusDiubahOleh",
  "updatedAt",
]);

const keSelect = (kolom) => Object.freeze(Object.fromEntries(kolom.map((k) => [k, true])));

const SELECT_PESANAN_MEMBER = Object.freeze({
  ...keSelect(KOLOM_PESANAN_MEMBER),
  // batasPesan only to compute bisaDibatalkan; not sent.
  merchandise: { select: { id: true, nama: true, fotoUrl: true, batasPesan: true } },
});

const SELECT_PEMAIN_ADMIN = Object.freeze({ id: true, nama: true, noHp: true });

const SELECT_PESANAN_ADMIN = Object.freeze({
  ...keSelect([...KOLOM_PESANAN_MEMBER, ...KOLOM_PESANAN_ADMIN_SAJA]),
  player: { select: SELECT_PEMAIN_ADMIN },
});

// Response keys (tests compare these exactly).
const FIELD_PESANAN_MEMBER = Object.freeze([...KOLOM_PESANAN_MEMBER, "bisaDibatalkan", "merchandise"]);
const FIELD_PESANAN_ADMIN = Object.freeze([...KOLOM_PESANAN_MEMBER, ...KOLOM_PESANAN_ADMIN_SAJA, "pemain"]);

function toMs(value) {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/** P7: dipesan and before batasPesan. */
function hitungBisaDibatalkan(status, batasPesan, now) {
  return status === S.DIPESAN && batasPesan != null && now.getTime() < toMs(batasPesan);
}

/** Member view of one own order (never spreads the row). */
function susunPesananMember(row, now) {
  const m = row.merchandise || null;
  return {
    id: row.id,
    merchandiseId: row.merchandiseId,
    ukuran: row.ukuran ?? null,
    jumlah: row.jumlah,
    hargaSatuan: row.hargaSatuan,
    totalHarga: row.totalHarga,
    keterangan: row.keterangan ?? null,
    nomorPunggung: row.nomorPunggung ?? null,
    namaSet: row.namaSet ?? null,
    status: row.status,
    createdAt: row.createdAt,
    bisaDibatalkan: hitungBisaDibatalkan(row.status, m && m.batasPesan, now),
    merchandise: m ? { id: m.id, nama: m.nama, fotoUrl: m.fotoUrl ?? null } : null,
  };
}

function susunPemainAdmin(p) {
  return p ? { id: p.id, nama: p.nama, noHp: p.noHp ?? null } : null;
}

/** Admin view of one order. */
function susunPesananAdmin(row) {
  return {
    id: row.id,
    merchandiseId: row.merchandiseId,
    ukuran: row.ukuran ?? null,
    jumlah: row.jumlah,
    hargaSatuan: row.hargaSatuan,
    totalHarga: row.totalHarga,
    keterangan: row.keterangan ?? null,
    nomorPunggung: row.nomorPunggung ?? null,
    namaSet: row.namaSet ?? null,
    status: row.status,
    createdAt: row.createdAt,
    playerId: row.playerId,
    catatanAdmin: row.catatanAdmin ?? null,
    dibuatOleh: row.dibuatOleh ?? null,
    statusDiubahPada: row.statusDiubahPada ?? null,
    statusDiubahOleh: row.statusDiubahOleh ?? null,
    updatedAt: row.updatedAt,
    pemain: susunPemainAdmin(row.player),
  };
}

/**
 * Pure. What a viewer of the PO report (endpoints 9 and 12) may see.
 * Fail-closed: a viewer without the capabilities gets neither.
 */
function izinLaporanPO(viewer) {
  return {
    kolomAdmin: bisa(viewer, KAP.KELOLA_MERCHANDISE),
    noHp: bisa(viewer, KAP.LIHAT_NO_HP),
  };
}

/** Pure. Removes noHp from a pemain object built by susunPemainAdmin. */
function pemainUntukIzin(pemain, izin) {
  if (!pemain || izin.noHp) return pemain;
  return { id: pemain.id, nama: pemain.nama };
}

/** Pure. One order (susunPesananAdmin output) filtered for the PO report viewer. */
function pesananUntukIzin(pesanan, izin) {
  const out = {};
  for (const [key, val] of Object.entries(pesanan)) {
    if (!izin.kolomAdmin && KOLOM_PESANAN_ADMIN_SAJA.includes(key)) continue;
    out[key] = key === "pemain" ? pemainUntukIzin(val, izin) : val;
  }
  return out;
}

/** Pure. Rekap (hitungRekap output) filtered for the viewer (noHp of orderers). */
function rekapUntukIzin(rekap, izin) {
  if (izin.noHp) return rekap;
  return {
    ...rekap,
    daftarPemesan: rekap.daftarPemesan.map((d) => ({ ...d, pemain: pemainUntukIzin(d.pemain, izin) })),
  };
}

// ---------------------------------------------------------------------------
// Pure validators
// ---------------------------------------------------------------------------

function isBody(body) {
  return Boolean(body) && typeof body === "object" && !Array.isArray(body);
}

function ada(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

function ambil(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key) ? body[key] : undefined;
}

/** P3: whole number 1..20 (number, or a string of digits). */
function validasiJumlah(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) n = parseInt(value, 10);
  if (!Number.isInteger(n) || n < MIN_JUMLAH || n > MAKS_JUMLAH) throw validationError(MSG.JUMLAH_INVALID);
  return n;
}

/** Q4: optional plain text 1..100; blank -> null. */
function validasiKeterangan(value) {
  return validasiTeksPolos(value, MAKS_KETERANGAN, MSG.KETERANGAN_INVALID, true);
}

/** S7: optional plain text 1..200; null / blank clears the note. */
function validasiCatatanAdmin(value) {
  return validasiTeksPolos(value, MAKS_CATATAN_ADMIN, MSG.CATATAN_INVALID, true);
}

/**
 * Shape check of the requested size before the item is known: absent / null
 * / blank -> null, otherwise a short string (trimmed, inner spaces
 * collapsed). Arrays, objects and numbers -> 400.
 */
function normalisasiUkuranInput(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.UKURAN_INVALID);
  const label = value.trim().replace(/ {2,}/g, " ");
  if (label === "") return null;
  if (label.length > MAKS_PANJANG_UKURAN * 4) throw validationError(MSG.UKURAN_INVALID);
  return label;
}

/**
 * P2: match the requested size against the catalog without case; returns the
 * catalog spelling. Item without sizes: the request must be empty (null).
 */
function cocokkanUkuran(ukuranKatalog, diminta) {
  const katalog = Array.isArray(ukuranKatalog) ? ukuranKatalog : [];
  if (katalog.length === 0) {
    if (diminta !== null) throw validationError(MSG.UKURAN_NOT_ALLOWED);
    return null;
  }
  if (diminta === null) throw validationError(MSG.UKURAN_INVALID);
  const kunci = diminta.toUpperCase();
  const hasil = katalog.find((u) => typeof u === "string" && u.toUpperCase() === kunci);
  if (hasil === undefined) throw validationError(MSG.UKURAN_INVALID);
  return hasil;
}

/**
 * Jersey number: integer 0..99, as a number or a string of digits without a
 * leading zero ("7", "10"; not "07", "7.0", "1e1"). Anything else -> 400.
 */
function validasiNomorPunggung(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\s*(0|[1-9][0-9]?)\s*$/.test(value)) n = parseInt(value, 10);
  if (!Number.isInteger(n) || n < MIN_NOMOR_PUNGGUNG || n > MAKS_NOMOR_PUNGGUNG) {
    throw validationError(MSG.NOMOR_PUNGGUNG_INVALID);
  }
  return n === 0 ? 0 : n; // -0 -> 0
}

/**
 * Name on the back: trimmed, inner spaces collapsed, 1..15 characters of
 * A-Z a-z 0-9 space . -, stored upper case.
 */
function validasiNamaSet(value) {
  if (typeof value !== "string") throw validationError(MSG.NAMA_SET_INVALID);
  // Before trim: trim would silently drop BOM, tabs and newlines.
  if (KARAKTER_TERLARANG_NAMA_SET.test(value)) throw validationError(MSG.NAMA_SET_INVALID);
  const nama = value.trim().replace(/ {2,}/g, " ");
  if (nama === "" || nama.length > MAKS_NAMA_SET || !POLA_NAMA_SET.test(nama)) {
    throw validationError(MSG.NAMA_SET_INVALID);
  }
  return nama.toUpperCase();
}

/** Present = not undefined and not null. */
function terisi(value) {
  return value !== undefined && value !== null;
}

/**
 * Order body (P1, P2): only ukuran, jumlah, keterangan, nomorPunggung and
 * namaSet are read. jumlah is null when absent (the jenis decides: jersey ->
 * 1, lainnya -> required); when present it must be 1..20. nomorPunggung and
 * namaSet are kept raw here and checked by terapkanAturanJenis once the jenis
 * of the locked item is known. jumlah and both jersey fields absent -> 400
 * JUMLAH_INVALID at once.
 */
function parseBodyPesan(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const jumlah = ambil(body, "jumlah");
  const nomorPunggung = ambil(body, "nomorPunggung");
  const namaSet = ambil(body, "namaSet");
  // Without jumlah and without jersey fields the order is invalid for every
  // jenis: reject before any query (same as before jersey existed).
  if (!terisi(jumlah) && !terisi(nomorPunggung) && !terisi(namaSet)) throw validationError(MSG.JUMLAH_INVALID);
  return {
    ukuran: normalisasiUkuranInput(ambil(body, "ukuran")),
    jumlah: terisi(jumlah) ? validasiJumlah(jumlah) : null,
    keterangan: validasiKeterangan(ambil(body, "keterangan")),
    nomorPunggung,
    namaSet,
  };
}

/**
 * Jenis rules for one order (pure).
 * - jersey: nomorPunggung and namaSet required and valid; jumlah absent -> 1,
 *   any other value than 1 -> 400 JERSEY_JUMLAH.
 * - lainnya: nomorPunggung / namaSet present (not undefined/null) -> 400
 *   JERSEY_SAJA; jumlah required (1..20).
 * @param {string} jenis "jersey" | "lainnya"
 * @param {{jumlah:number|null, nomorPunggung:unknown, namaSet:unknown}} input from parseBodyPesan
 * @returns {{jumlah:number, nomorPunggung:number|null, namaSet:string|null}}
 */
function terapkanAturanJenis(jenis, input) {
  if (jenis === JENIS.JERSEY) {
    const nomorPunggung = validasiNomorPunggung(input.nomorPunggung);
    const namaSet = validasiNamaSet(input.namaSet);
    const jumlah = input.jumlah === null ? 1 : input.jumlah;
    if (jumlah !== 1) throw validationError(MSG.JERSEY_JUMLAH);
    return { jumlah, nomorPunggung, namaSet };
  }
  if (terisi(input.nomorPunggung) || terisi(input.namaSet)) throw validationError(MSG.JERSEY_SAJA);
  if (input.jumlah === null) throw validationError(MSG.JUMLAH_INVALID);
  return { jumlah: input.jumlah, nomorPunggung: null, namaSet: null };
}

function validasiStatus(value, pesan) {
  if (typeof value !== "string" || !VALID_STATUS_PESANAN.includes(value)) throw validationError(pesan);
  return value;
}

/**
 * S3/S4: one step forward or back inside the flow, or dibatalkan from
 * dipesan / dibayar (admin). dibatalkan is final. Same status -> not allowed.
 */
function bolehTransisi(dari, ke) {
  if (!VALID_STATUS_PESANAN.includes(dari) || !VALID_STATUS_PESANAN.includes(ke)) return false;
  if (dari === ke) return false;
  if (dari === S.DIBATALKAN) return false;
  if (ke === S.DIBATALKAN) return BOLEH_DIBATALKAN_ADMIN.includes(dari);
  const i = ALUR_STATUS.indexOf(dari);
  const j = ALUR_STATUS.indexOf(ke);
  return Math.abs(i - j) === 1;
}

function cekTransisi(dari, ke) {
  if (!bolehTransisi(dari, ke)) throw validationError(MSG.TRANSISI_INVALID(dari, ke));
}

/** Route 10 body: { status?, dari?, catatanAdmin? }. */
function parseBodyUbahPesanan(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const hasil = {};
  if (ada(body, "status")) {
    const ke = validasiStatus(body.status, MSG.STATUS_INVALID);
    if (!ada(body, "dari")) throw validationError(MSG.DARI_REQUIRED);
    const dari = validasiStatus(body.dari, MSG.DARI_INVALID);
    cekTransisi(dari, ke);
    hasil.dari = dari;
    hasil.ke = ke;
  }
  if (Object.prototype.hasOwnProperty.call(body, "catatanAdmin")) {
    hasil.catatanAdmin = validasiCatatanAdmin(body.catatanAdmin);
  }
  if (hasil.ke === undefined && !("catatanAdmin" in hasil)) throw validationError(MSG.BODY_EMPTY);
  return hasil;
}

/** One id from a JSON body or URL: integer 1..MAX_ID (or its digit string). */
function idValid(value) {
  let n = NaN;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^\d+$/.test(value)) n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_ID ? n : null;
}

/** Route 11 body: { pesananIds, dari, ke }. */
function parseBodyMassal(body) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const ids = ambil(body, "pesananIds");
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAKS_ID_MASSAL) {
    throw validationError(MSG.IDS_INVALID);
  }
  const hasil = [];
  const sudah = new Set();
  for (const v of ids) {
    const id = idValid(v);
    if (id === null) throw validationError(MSG.IDS_INVALID);
    if (sudah.has(id)) throw validationError(MSG.IDS_DUPLICATE);
    sudah.add(id);
    hasil.push(id);
  }
  const dari = validasiStatus(ambil(body, "dari"), MSG.DARI_INVALID);
  const ke = validasiStatus(ambil(body, "ke"), MSG.KE_INVALID);
  cekTransisi(dari, ke);
  return { pesananIds: hasil, dari, ke };
}

/** ?status= for route 9; absent / blank -> null. */
function validasiFilterStatusPesanan(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw validationError(MSG.STATUS_INVALID);
  const s = value.trim();
  if (s === "") return null;
  return validasiStatus(s, MSG.STATUS_INVALID);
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

function requireLinkedPlayer(user) {
  const playerId = user && user.playerId;
  if (!Number.isInteger(playerId)) throw validationError(MSG.NOT_LINKED);
  return playerId;
}

function parsePesananId(value) {
  const id = idValid(value);
  if (id === null) throw notFoundError(MSG.ORDER_NOT_FOUND);
  return id;
}

async function dalamTransaksi(prisma, fn) {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    // Item row vanished meanwhile (defensive).
    if (err && err.code === "P2025") throw notFoundError(MSG.ORDER_NOT_FOUND);
    // P2028 and the rest: toHttpError decides (503 / 500).
    throw err;
  }
}

async function bacaPesananMember(client, id, now) {
  const row = await client.pesananMerchandise.findUnique({ where: { id }, select: SELECT_PESANAN_MEMBER });
  if (!row) throw notFoundError(MSG.ORDER_NOT_FOUND);
  return susunPesananMember(row, now);
}

async function bacaPesananAdmin(client, id) {
  const row = await client.pesananMerchandise.findUnique({ where: { id }, select: SELECT_PESANAN_ADMIN });
  if (!row) throw notFoundError(MSG.ORDER_NOT_FOUND);
  return susunPesananAdmin(row);
}

/**
 * Pure. PO reports of an inactive item are for kelolaMerchandise only (admin,
 * EO); other report viewers (pengurus) get the same 404 as a missing item,
 * like the catalogue (merchandiseService.ambilMerchandise). Reviewer T7.
 */
function barangTerlihatDiLaporan(barang, viewer) {
  return Boolean(barang) && (barang.aktif === true || bisa(viewer, KAP.KELOLA_MERCHANDISE));
}

async function pastikanMerchandiseTerlihat(client, id, viewer) {
  const row = await client.merchandise.findUnique({ where: { id }, select: { id: true, aktif: true } });
  if (!barangTerlihatDiLaporan(row, viewer)) throw notFoundError(MSG.MERCHANDISE_NOT_FOUND);
}

// ---------------------------------------------------------------------------
// Endpoint 6: POST /api/merchandise/:id/pesanan (member, linked player)
// ---------------------------------------------------------------------------

/**
 * P1-P6. Checks inside the locked transaction, in this order: item exists and
 * aktif (404), before batasPesan (409), player active (400), size (400),
 * jenis rules (400, terapkanAturanJenis), at most 10 active orders (409).
 * Price is copied from the locked row.
 */
async function pesan(user, merchandiseIdParam, body, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  // Unverified self-registered member -> 403 BELUM_TERVERIFIKASI, before any DB work
  // (fail-closed: only req.user.terverifikasi === true passes).
  assertTerverifikasi(user);
  const merchandiseId = parseId(merchandiseIdParam);
  const input = parseBodyPesan(body);
  const prisma = getPrisma(deps);

  const { id, now } = await dalamTransaksi(prisma, async (tx) => {
    const barang = await lockMerchandise(tx, merchandiseId);
    // Clock read AFTER the lock: waiting on the lock (up to maxWait) must not
    // let an order in after batasPesan. The same `now` is used for every check
    // and for the response.
    const now = nowOf(deps);
    if (barang.aktif !== true) throw notFoundError(MSG.MERCHANDISE_NOT_FOUND);
    if (!(now.getTime() < toMs(barang.batasPesan))) throw conflictError(MSG.CLOSED);

    // P11 (defensive: deactivating a player also deactivates the account).
    const pemain = await tx.player.findUnique({ where: { id: playerId }, select: { id: true, isActive: true } });
    if (!pemain || pemain.isActive !== true) throw validationError(MSG.PLAYER_INACTIVE);

    const ukuran = cocokkanUkuran(barang.ukuran, input.ukuran);
    // jenis from the locked row (a jenis change waits on the same lock).
    const isian = terapkanAturanJenis(jenisDari(barang), input);

    const aktif = await tx.pesananMerchandise.count({
      where: { merchandiseId, playerId, status: { not: S.DIBATALKAN } },
    });
    if (aktif >= MAKS_PESANAN_AKTIF) throw conflictError(MSG.LIMIT);

    const hargaSatuan = barang.harga;
    const dibuat = await tx.pesananMerchandise.create({
      data: {
        merchandiseId,
        playerId,
        ukuran,
        jumlah: isian.jumlah,
        hargaSatuan,
        totalHarga: hargaSatuan * isian.jumlah,
        keterangan: input.keterangan,
        nomorPunggung: isian.nomorPunggung,
        namaSet: isian.namaSet,
        status: S.DIPESAN,
        dibuatOleh: actorId(user),
      },
      select: { id: true },
    });
    return { id: dibuat.id, now };
  });
  return bacaPesananMember(prisma, id, now);
}

// ---------------------------------------------------------------------------
// Endpoint 7: GET /api/me/pesanan-merchandise (member)
// ---------------------------------------------------------------------------

/** Own orders only, newest first; inactive items still listed (K10/Q12). */
async function pesananSaya(user, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const rows = await prisma.pesananMerchandise.findMany({
    where: { playerId },
    select: SELECT_PESANAN_MEMBER,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return (rows || []).map((r) => susunPesananMember(r, now));
}

// ---------------------------------------------------------------------------
// Endpoint 8: POST /api/me/pesanan-merchandise/:pesananId/batal (member)
// ---------------------------------------------------------------------------

/**
 * P7: only the caller's own order (someone else's -> 404, same as missing),
 * status dipesan and before batasPesan (item row locked), else 409. The
 * update is conditional on playerId + status, so a concurrent admin change
 * cannot be overwritten.
 */
async function batalOlehMember(user, pesananIdParam, deps = {}) {
  const playerId = requireLinkedPlayer(user);
  const id = parsePesananId(pesananIdParam);
  const prisma = getPrisma(deps);

  const milik = await prisma.pesananMerchandise.findFirst({
    where: { id, playerId },
    select: { id: true, merchandiseId: true },
  });
  if (!milik) throw notFoundError(MSG.ORDER_NOT_FOUND);

  const now = await dalamTransaksi(prisma, async (tx) => {
    const barang = await lockMerchandise(tx, milik.merchandiseId);
    // Clock read AFTER the lock (see pesan); one `now` for the check, the
    // statusDiubahPada write and bisaDibatalkan in the response.
    const now = nowOf(deps);
    const sekarang = await tx.pesananMerchandise.findFirst({
      where: { id, playerId },
      select: { status: true },
    });
    if (!sekarang) throw notFoundError(MSG.ORDER_NOT_FOUND);
    if (sekarang.status !== S.DIPESAN) throw conflictError(MSG.CANCEL_STATUS);
    if (!(now.getTime() < toMs(barang.batasPesan))) throw conflictError(MSG.CLOSED);
    const hasil = await tx.pesananMerchandise.updateMany({
      where: { id, playerId, status: S.DIPESAN },
      data: { status: S.DIBATALKAN, statusDiubahPada: now, statusDiubahOleh: actorId(user) },
    });
    if (!hasil || hasil.count !== 1) throw conflictError(MSG.STATUS_CHANGED);
    return now;
  });
  return bacaPesananMember(prisma, id, now);
}

// ---------------------------------------------------------------------------
// Endpoint 9: GET /api/merchandise/:id/pesanan (lihatLaporanPO), ?status=
// ---------------------------------------------------------------------------

/** Filtered per viewer (izinLaporanPO). */
async function daftarPesananAdmin(viewer, merchandiseIdParam, query = {}, deps = {}) {
  const merchandiseId = parseId(merchandiseIdParam);
  const status = validasiFilterStatusPesanan(query && query.status);
  const prisma = getPrisma(deps);
  await pastikanMerchandiseTerlihat(prisma, merchandiseId, viewer);
  const where = { merchandiseId };
  if (status) where.status = status;
  const rows = await prisma.pesananMerchandise.findMany({
    where,
    select: SELECT_PESANAN_ADMIN,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const izin = izinLaporanPO(viewer);
  return (rows || []).map((r) => pesananUntukIzin(susunPesananAdmin(r), izin));
}

// ---------------------------------------------------------------------------
// Endpoint 10: PUT /api/merchandise/:id/pesanan/:pesananId (admin)
// ---------------------------------------------------------------------------

/**
 * S3-S5, S7. Status change needs `dari` (the status the admin saw); the
 * update is conditional on id + merchandiseId + dari. 0 rows -> 404 when the
 * order does not exist under this item, else 409 STATUS_CHANGED. Status is not
 * locked by batasPesan or aktif (S8). catatanAdmin alone may be changed in
 * any status.
 */
async function ubahPesananAdmin(actor, merchandiseIdParam, pesananIdParam, body, deps = {}) {
  const merchandiseId = parseId(merchandiseIdParam);
  const id = parsePesananId(pesananIdParam);
  const input = parseBodyUbahPesanan(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);

  const where = { id, merchandiseId };
  const data = {};
  if (input.ke !== undefined) {
    where.status = input.dari;
    data.status = input.ke;
    data.statusDiubahPada = now;
    data.statusDiubahOleh = actorId(actor);
  }
  if ("catatanAdmin" in input) data.catatanAdmin = input.catatanAdmin;

  const hasil = await prisma.pesananMerchandise.updateMany({ where, data });
  if (!hasil || hasil.count !== 1) {
    const ada = await prisma.pesananMerchandise.findFirst({ where: { id, merchandiseId }, select: { id: true } });
    if (!ada) throw notFoundError(MSG.ORDER_NOT_FOUND);
    throw conflictError(MSG.STATUS_CHANGED);
  }
  return bacaPesananAdmin(prisma, id);
}

// ---------------------------------------------------------------------------
// Endpoint 11: POST /api/merchandise/:id/pesanan/status (admin, bulk)
// ---------------------------------------------------------------------------

/**
 * S6: every id must belong to this item and have status `dari`; otherwise
 * the transaction rolls back (nothing changed) and 409 tells how many did
 * not match.
 */
async function ubahStatusMassal(actor, merchandiseIdParam, body, deps = {}) {
  const merchandiseId = parseId(merchandiseIdParam);
  const input = parseBodyMassal(body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const total = input.pesananIds.length;

  const diubah = await dalamTransaksi(prisma, async (tx) => {
    await lockMerchandise(tx, merchandiseId);
    const hasil = await tx.pesananMerchandise.updateMany({
      where: { id: { in: input.pesananIds }, merchandiseId, status: input.dari },
      data: { status: input.ke, statusDiubahPada: now, statusDiubahOleh: actorId(actor) },
    });
    const n = (hasil && hasil.count) || 0;
    // Throwing rolls the whole update back (all or nothing).
    if (n !== total) throw conflictError(MSG.MASSAL_TIDAK_COCOK(total - n, total));
    return n;
  });
  return { diubah };
}

// ---------------------------------------------------------------------------
// Endpoint 12: GET /api/merchandise/:id/rekap (admin)
// ---------------------------------------------------------------------------

function nolPerStatus() {
  return Object.fromEntries(VALID_STATUS_PESANAN.map((s) => [s, 0]));
}

function barisRekapKosong(ukuran) {
  return {
    ukuran,
    perStatus: nolPerStatus(), // units (sum of jumlah) per status
    jumlah: 0, // units, without dibatalkan
    jumlahSudahBayar: 0, // units, dibayar and later (R3 default)
    totalHarga: 0, // rupiah, without dibatalkan
    totalHargaSudahBayar: 0,
    jumlahPesanan: 0, // orders, without dibatalkan
    dibatalkan: { jumlah: 0, jumlahPesanan: 0, totalHarga: 0 },
  };
}

function tambahKeBaris(baris, p) {
  baris.perStatus[p.status] = (baris.perStatus[p.status] || 0) + p.jumlah;
  if (p.status === S.DIBATALKAN) {
    baris.dibatalkan.jumlah += p.jumlah;
    baris.dibatalkan.jumlahPesanan += 1;
    baris.dibatalkan.totalHarga += p.totalHarga;
    return;
  }
  baris.jumlah += p.jumlah;
  baris.totalHarga += p.totalHarga;
  baris.jumlahPesanan += 1;
  if (STATUS_SUDAH_BAYAR.includes(p.status)) {
    baris.jumlahSudahBayar += p.jumlah;
    baris.totalHargaSudahBayar += p.totalHarga;
  }
}

const bandingNama = (a, b) => String(a || "").localeCompare(String(b || ""), "id", { sensitivity: "base" });

/**
 * Pure rekap (R1-R4). Size rows: catalog order first, then sizes that only
 * exist in orders (removed or renamed, sorted), then null (no size) when the
 * item has no sizes or an order has none. daftarPemesan leaves out
 * dibatalkan and is sorted by size row, then name, then order id. Each entry
 * carries nomorPunggung / namaSet (null for lainnya) for the vendor list.
 * @param {{id:number,nama:string,ukuran:string[],jenis?:string}} barang
 * @param {Array} pesanan rows selected with SELECT_PESANAN_ADMIN
 */
function hitungRekap(barang, pesanan) {
  const katalog = Array.isArray(barang.ukuran) ? [...barang.ukuran] : [];
  const lama = new Set();
  let adaTanpaUkuran = katalog.length === 0;
  for (const p of pesanan) {
    if (p.ukuran == null) adaTanpaUkuran = true;
    else if (!katalog.includes(p.ukuran)) lama.add(p.ukuran);
  }
  const daftarUkuran = [...katalog, ...[...lama].sort(bandingNama)];
  if (adaTanpaUkuran) daftarUkuran.push(null);

  const urutan = new Map(daftarUkuran.map((u, i) => [u, i]));
  const perUkuran = daftarUkuran.map(barisRekapKosong);
  const total = barisRekapKosong(undefined);
  delete total.ukuran;

  for (const p of pesanan) {
    const ukuran = p.ukuran ?? null;
    tambahKeBaris(perUkuran[urutan.get(ukuran)], p);
    tambahKeBaris(total, p);
  }

  const daftarPemesan = pesanan
    .filter((p) => p.status !== S.DIBATALKAN)
    .map((p) => ({
      pesananId: p.id,
      pemain: susunPemainAdmin(p.player),
      ukuran: p.ukuran ?? null,
      jumlah: p.jumlah,
      keterangan: p.keterangan ?? null,
      nomorPunggung: p.nomorPunggung ?? null,
      namaSet: p.namaSet ?? null,
      status: p.status,
      hargaSatuan: p.hargaSatuan,
      totalHarga: p.totalHarga,
    }))
    .sort(
      (a, b) =>
        urutan.get(a.ukuran) - urutan.get(b.ukuran) ||
        bandingNama(a.pemain && a.pemain.nama, b.pemain && b.pemain.nama) ||
        a.pesananId - b.pesananId,
    );

  return {
    merchandise: { id: barang.id, nama: barang.nama, jenis: jenisDari(barang) },
    ukuran: daftarUkuran,
    perUkuran,
    total,
    daftarPemesan,
  };
}

/** GET /api/merchandise/:id/rekap (lihatLaporanPO). noHp only with lihatNoHp. */
async function rekapPesanan(viewer, merchandiseIdParam, deps = {}) {
  const merchandiseId = parseId(merchandiseIdParam);
  const prisma = getPrisma(deps);
  const barang = await prisma.merchandise.findUnique({
    where: { id: merchandiseId },
    select: { id: true, nama: true, ukuran: true, jenis: true, aktif: true },
  });
  if (!barangTerlihatDiLaporan(barang, viewer)) throw notFoundError(MSG.MERCHANDISE_NOT_FOUND);
  const rows = await prisma.pesananMerchandise.findMany({
    where: { merchandiseId },
    select: SELECT_PESANAN_ADMIN,
    orderBy: [{ id: "asc" }],
  });
  return rekapUntukIzin(hitungRekap(barang, rows || []), izinLaporanPO(viewer));
}

module.exports = {
  MIN_JUMLAH,
  MAKS_JUMLAH,
  MAKS_PESANAN_AKTIF,
  MAKS_KETERANGAN,
  MAKS_CATATAN_ADMIN,
  MAKS_ID_MASSAL,
  MIN_NOMOR_PUNGGUNG,
  MAKS_NOMOR_PUNGGUNG,
  MAKS_NAMA_SET,
  ALUR_STATUS,
  STATUS_SUDAH_BAYAR,
  MSG,
  KOLOM_PESANAN_MEMBER,
  KOLOM_PESANAN_ADMIN_SAJA,
  SELECT_PESANAN_MEMBER,
  SELECT_PESANAN_ADMIN,
  FIELD_PESANAN_MEMBER,
  FIELD_PESANAN_ADMIN,
  // pure
  validasiJumlah,
  validasiKeterangan,
  validasiCatatanAdmin,
  normalisasiUkuranInput,
  cocokkanUkuran,
  validasiNomorPunggung,
  validasiNamaSet,
  terapkanAturanJenis,
  parseBodyPesan,
  parseBodyUbahPesanan,
  parseBodyMassal,
  validasiFilterStatusPesanan,
  bolehTransisi,
  hitungBisaDibatalkan,
  susunPesananMember,
  susunPesananAdmin,
  hitungRekap,
  // DB
  pesan,
  pesananSaya,
  batalOlehMember,
  daftarPesananAdmin,
  izinLaporanPO,
  pesananUntukIzin,
  rekapUntukIzin,
  ubahPesananAdmin,
  ubahStatusMassal,
  rekapPesanan,
};
