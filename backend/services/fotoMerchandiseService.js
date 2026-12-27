/**
 * Foto Merchandise Service (rencana 2026-12-21-merchandise-foto-dan-jersey.md)
 *
 * One uploaded photo per merchandise item, stored in foto_merchandise (bytea,
 * max 1 MB). Upload is the raw image body (Content-Type image/jpeg, image/png
 * or image/webp); the declared type must match the file's magic bytes.
 *
 * - Pure helpers (type detection, validation, versi, ETag match) need no DB.
 * - DB functions take `deps = { prisma, now }` like merchandiseService.
 * - Writes: $transaction -> lockMerchandise (same row lock as catalog and
 *   order writes) -> write. The response is read after commit.
 * - The image bytes (`data`) are only selected by ambilFoto, never by the
 *   catalog list/detail (those only read foto.versi).
 * - Members only get photos of aktif items (same rule as GET
 *   /api/merchandise/:id); otherwise 404.
 */

const crypto = require("crypto");
const { validationError, notFoundError } = require("./errors");
const { KAP, bisa } = require("./kapabilitas");
const {
  MSG: MSG_MERCHANDISE,
  parseId,
  getPrisma,
  nowOf,
  actorId,
  dalamTransaksi,
  lockMerchandise,
  bacaUntukAdmin,
} = require("./merchandiseService");

const MAKS_BYTE = 1048576; // 1 MB, same as the CHECK in the migration
const TIPE_FOTO = Object.freeze(["image/jpeg", "image/png", "image/webp"]);
const PANJANG_VERSI = 16;
// Always revalidate (ETag makes it a cheap 304): the URL never changes, so a
// long max-age would keep showing a replaced or deactivated photo.
const CACHE_CONTROL = "private, no-cache";

const MSG = Object.freeze({
  NOT_FOUND: MSG_MERCHANDISE.NOT_FOUND,
  FOTO_NOT_FOUND: "Foto tidak ditemukan.",
  TIPE_INVALID: "Tipe foto harus JPEG, PNG, atau WebP (Content-Type image/jpeg, image/png, atau image/webp).",
  KOSONG: "Foto kosong. Kirim isi file gambar sebagai body.",
  ISI_TIDAK_COCOK: "Isi file bukan gambar JPEG, PNG, atau WebP yang sesuai dengan Content-Type.",
  TERLALU_BESAR: "Ukuran foto maksimal 1 MB.",
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Image type from the first bytes, or null.
 * JPEG FF D8 FF; PNG 89 50 4E 47 0D 0A 1A 0A; WebP "RIFF" <size> "WEBP".
 * @param {Buffer} buf
 */
function deteksiTipe(buf) {
  if (!Buffer.isBuffer(buf)) return null;
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  if (
    buf.length >= 12 &&
    buf.toString("latin1", 0, 4) === "RIFF" &&
    buf.toString("latin1", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** "Image/JPEG; charset=x" -> "image/jpeg"; anything else -> "". */
function normalisasiContentType(header) {
  if (typeof header !== "string") return "";
  return header.split(";")[0].trim().toLowerCase();
}

/**
 * Upload check: declared type on the allowlist, non-empty body of at most
 * MAKS_BYTE, and magic bytes of the same type.
 * @param {string|undefined} contentType request Content-Type header
 * @param {unknown} body req.body (a Buffer from express.raw)
 * @returns {{ tipe: string, data: Buffer }}
 */
function validasiFoto(contentType, body) {
  const tipe = normalisasiContentType(contentType);
  if (!TIPE_FOTO.includes(tipe)) throw validationError(MSG.TIPE_INVALID);
  if (!Buffer.isBuffer(body) || body.length === 0) throw validationError(MSG.KOSONG);
  if (body.length > MAKS_BYTE) {
    const err = validationError(MSG.TERLALU_BESAR);
    err.status = 413;
    throw err;
  }
  if (deteksiTipe(body) !== tipe) throw validationError(MSG.ISI_TIDAK_COCOK);
  return { tipe, data: body };
}

/** First 16 hex characters of sha256(data). */
function hitungVersi(data) {
  return crypto.createHash("sha256").update(data).digest("hex").slice(0, PANJANG_VERSI);
}

/** ETag header value for a versi. */
function etagUntuk(versi) {
  return `"${versi}"`;
}

/**
 * If-None-Match matches the versi? Accepts a list, weak tags (W/"...") and *.
 * @param {string|undefined} header
 * @param {string} versi
 */
function cocokIfNoneMatch(header, versi) {
  if (typeof header !== "string" || header.trim() === "") return false;
  const target = etagUntuk(versi);
  return header.split(",").some((t) => {
    const tag = t.trim();
    if (tag === "*") return true;
    return tag.replace(/^W\//, "") === target;
  });
}

// ---------------------------------------------------------------------------
// DB
// ---------------------------------------------------------------------------

/**
 * PUT /api/merchandise/:id/foto (admin). Replaces the item's photo.
 * Order: id (404) -> type/size/content (400/413) -> lock + item exists (404)
 * -> upsert. Returns the admin view of the item (with the new fotoVersi).
 */
async function unggahFoto(actor, idParam, contentType, body, deps = {}) {
  const id = parseId(idParam);
  const { tipe, data } = validasiFoto(contentType, body);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const versi = hitungVersi(data);
  const isi = {
    tipe,
    data,
    ukuranByte: data.length,
    versi,
    diunggahOleh: actorId(actor),
    diunggahPada: now,
  };

  await dalamTransaksi(prisma, async (tx) => {
    await lockMerchandise(tx, id);
    await tx.fotoMerchandise.upsert({
      where: { merchandiseId: id },
      create: { merchandiseId: id, ...isi },
      update: isi,
      select: { merchandiseId: true },
    });
  });
  return bacaUntukAdmin(prisma, id, actor, now);
}

/**
 * DELETE /api/merchandise/:id/foto (admin). Idempotent: an item without an
 * uploaded photo also answers 200. Unknown item -> 404. Returns the admin
 * view of the item (fotoVersi null). fotoUrl is not touched.
 */
async function hapusFoto(actor, idParam, deps = {}) {
  const id = parseId(idParam);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  await dalamTransaksi(prisma, async (tx) => {
    await lockMerchandise(tx, id);
    await tx.fotoMerchandise.deleteMany({ where: { merchandiseId: id } });
  });
  return bacaUntukAdmin(prisma, id, actor, now);
}

/**
 * GET /api/merchandise/:id/foto (member + admin).
 * Without kelolaMerchandise: item must exist and be aktif, else 404 (same
 * as the detail).
 * No photo -> 404. When If-None-Match matches the stored versi the bytes are
 * not read at all: { status: 304 }.
 * @returns {Promise<{status:200, tipe:string, data:Buffer, versi:string} | {status:304, versi:string}>}
 */
async function ambilFoto(viewer, idParam, ifNoneMatch, deps = {}) {
  const id = parseId(idParam);
  const prisma = getPrisma(deps);
  const barang = await prisma.merchandise.findUnique({ where: { id }, select: { id: true, aktif: true } });
  if (!barang) throw notFoundError(MSG.NOT_FOUND);
  if (!bisa(viewer, KAP.KELOLA_MERCHANDISE) && barang.aktif !== true) throw notFoundError(MSG.NOT_FOUND);

  const meta = await prisma.fotoMerchandise.findUnique({
    where: { merchandiseId: id },
    select: { versi: true },
  });
  if (!meta) throw notFoundError(MSG.FOTO_NOT_FOUND);
  if (cocokIfNoneMatch(ifNoneMatch, meta.versi)) return { status: 304, versi: meta.versi };

  const foto = await prisma.fotoMerchandise.findUnique({
    where: { merchandiseId: id },
    select: { tipe: true, data: true, versi: true },
  });
  // Deleted between the two reads.
  if (!foto) throw notFoundError(MSG.FOTO_NOT_FOUND);
  return { status: 200, tipe: foto.tipe, data: Buffer.isBuffer(foto.data) ? foto.data : Buffer.from(foto.data), versi: foto.versi };
}

module.exports = {
  MAKS_BYTE,
  TIPE_FOTO,
  PANJANG_VERSI,
  CACHE_CONTROL,
  MSG,
  // pure
  deteksiTipe,
  normalisasiContentType,
  validasiFoto,
  hitungVersi,
  etagUntuk,
  cocokIfNoneMatch,
  // DB
  unggahFoto,
  hapusFoto,
  ambilFoto,
};
