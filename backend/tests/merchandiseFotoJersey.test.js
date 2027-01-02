/**
 * Merchandise foto upload + jenis jersey (T1, rencana
 * docs/rencana/2026-12-21-merchandise-foto-dan-jersey.md).
 *
 * - Migration 20261225090000_merchandise_foto_jersey (content + order).
 * - fotoMerchandiseService: magic bytes, Content-Type allowlist, 1 MB limit,
 *   versi/ETag/304, member visibility (inactive item -> 404).
 * - merchandiseService: jenis (create/update, 409 with active orders), fotoVersi.
 * - pesananMerchandiseService: jersey rules (nomorPunggung, namaSet, jumlah 1),
 *   lainnya rejection, visibility in own orders / admin list / rekap.
 * - HTTP over server.js with supertest.
 *
 * No database: the stateful fake Prisma from helpers is put in require.cache
 * before any service or server.js is loaded. All data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const { buatFakePrisma, pasangDiRequireCache } = require("./helpers/fakePrismaMerchandise.js");

const fake = buatFakePrisma(vi);
pasangDiRequireCache(require, fake.prisma);

const merchSvc = require("../services/merchandiseService.js");
const pesananSvc = require("../services/pesananMerchandiseService.js");
// PO report viewer with every capability (admin): the full, unfiltered view.
const VIEWER_ADMIN_PO = Object.freeze({ id: 1, role: "admin" });
const fotoSvc = require("../services/fotoMerchandiseService.js");
const { db, log } = fake;

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-21T03:00:00Z");
const BATAS = new Date("2999-01-01T00:00:00Z");
const DEPS = { prisma: fake.prisma, now: NOW };
const ADMIN = { id: 1, role: "admin", playerId: null, terverifikasi: true };
const MEMBER = { id: 2, role: "user", playerId: 7, terverifikasi: true };
const MEMBER_LAIN = { id: 3, role: "user", playerId: 8, terverifikasi: true };

const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 7, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 3, username: "member_lain", role: "user", isActive: true, playerId: 8, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  // Self-registered, not yet verified (status Unverified).
  { id: 4, username: "member_unverified", role: "user", isActive: true, playerId: 9, mustChangePassword: false, tokenVersion: 0, daftarMandiri: true, disetujuiPada: null },
  { id: 5, username: "member_wajibganti", role: "user", isActive: true, playerId: 7, mustChangePassword: true, tokenVersion: 0, daftarMandiri: false },
];

// Minimal valid file headers + padding (dummy bytes, not real images).
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x40, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(52, 3)]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(20, 4)]);

let nextId = 1;
function barang(over = {}) {
  const row = {
    id: nextId++,
    nama: "Kaos Dummy",
    deskripsi: null,
    fotoUrl: null,
    harga: 150000,
    ukuran: ["S", "M", "L"],
    batasPesan: BATAS,
    aktif: true,
    jenis: "lainnya",
    dibuatOleh: 1,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...over,
  };
  db.merchandise.push(row);
  return row;
}

function pesananAda(merchandiseId, over = {}) {
  const row = {
    id: db.nextPesananId++,
    merchandiseId,
    playerId: 7,
    ukuran: "M",
    jumlah: 1,
    hargaSatuan: 150000,
    totalHarga: 150000,
    keterangan: null,
    nomorPunggung: null,
    namaSet: null,
    status: "dipesan",
    catatanAdmin: null,
    dibuatOleh: 2,
    statusDiubahPada: null,
    statusDiubahOleh: null,
    createdAt: new Date("2026-12-10T00:00:00Z"),
    updatedAt: new Date("2026-12-10T00:00:00Z"),
    ...over,
  };
  db.pesanan.push(row);
  return row;
}

beforeEach(() => {
  fake.reset();
  db.users = USERS;
  db.players = [
    { id: 7, nama: "Pemain Tujuh", noHp: "080000000007", isActive: true },
    { id: 8, nama: "Pemain Delapan", noHp: "080000000008", isActive: true },
    { id: 9, nama: "Pemain Sembilan", noHp: "080000000009", isActive: true },
  ];
  nextId = 1;
});

async function expectStatus(promise, status, message) {
  let err;
  try {
    await promise;
  } catch (e) {
    err = e;
  }
  expect(err, "expected an error").toBeDefined();
  expect(err.status).toBe(status);
  if (message !== undefined) expect(err.message).toBe(message);
}

function expectThrow(fn, status, message) {
  let err;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err, "expected an error").toBeDefined();
  expect(err.status).toBe(status);
  if (message !== undefined) expect(err.message).toBe(message);
}

const dbWrites = () =>
  log.filter((e) => /\.(create|update|updateMany|upsert|delete|deleteMany)$/.test(e.op || "")).map((e) => e.op);

// ---------------------------------------------------------------------------
// Migration
// ---------------------------------------------------------------------------
describe("migration 20261225090000_merchandise_foto_jersey", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261225090000_merchandise_foto_jersey";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  it("comes right after data_warna_tim", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261224090000_data_warna_tim") + 1);
  });

  // Git menyimpan migrasi sebagai LF; checkout Windows (core.autocrlf=true) memberi CRLF, CI Linux LF.
  it("akhir baris konsisten (semua CRLF atau semua LF, tidak campur)", () => {
    const crlf = sql.split("\r\n").length - 1;
    const lf = sql.split("\n").length - 1;
    const crTunggal = sql.split("\r").length - 1 - crlf;
    expect(lf).toBeGreaterThan(0);
    expect(crTunggal).toBe(0);
    expect([0, lf]).toContain(crlf);
  });

  it("adds jenis with default lainnya, the two jersey columns and the foto table", () => {
    expect(statements).toContain(`ALTER TABLE "merchandise" ADD COLUMN "jenis" VARCHAR(16) NOT NULL DEFAULT 'lainnya'`);
    expect(statements).toContain(
      `ALTER TABLE "pesanan_merchandise" ADD COLUMN "nama_set" VARCHAR(15), ADD COLUMN "nomor_punggung" INTEGER`,
    );
    const create = statements.find((s) => s.startsWith(`CREATE TABLE "foto_merchandise"`));
    expect(create).toBeDefined();
    for (const kolom of [
      `"merchandise_id" INTEGER NOT NULL`,
      `"tipe" VARCHAR(16) NOT NULL`,
      `"data" BYTEA NOT NULL`,
      `"ukuran_byte" INTEGER NOT NULL`,
      `"versi" VARCHAR(16) NOT NULL`,
      `"diunggah_oleh" INTEGER,`,
      `"diunggah_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`,
      `CONSTRAINT "foto_merchandise_pkey" PRIMARY KEY ("merchandise_id")`,
    ]) {
      expect(create).toContain(kolom);
    }
    expect(statements).toContain(
      `ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_merchandise_id_fkey" FOREIGN KEY ("merchandise_id") REFERENCES "merchandise"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
  });

  it("has the hand-written CHECK constraints", () => {
    const checks = statements.filter((s) => / CHECK /.test(s));
    expect(checks).toEqual([
      `ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_jenis_check" CHECK ("jenis" IN ('jersey', 'lainnya'))`,
      `ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_nomor_punggung_check" CHECK ("nomor_punggung" IS NULL OR "nomor_punggung" BETWEEN 0 AND 99)`,
      `ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_nama_set_check" CHECK ("nama_set" IS NULL OR (char_length("nama_set") BETWEEN 1 AND 15 AND "nama_set" ~ '^[A-Z0-9.-]+( [A-Z0-9.-]+)*$'))`,
      `ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_jersey_check" CHECK (("nomor_punggung" IS NULL) = ("nama_set" IS NULL) AND ("nomor_punggung" IS NULL OR "jumlah" = 1))`,
      `ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_tipe_check" CHECK ("tipe" IN ('image/jpeg', 'image/png', 'image/webp'))`,
      `ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_ukuran_byte_check" CHECK ("ukuran_byte" BETWEEN 1 AND 1048576 AND octet_length("data") = "ukuran_byte")`,
      `ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_versi_check" CHECK ("versi" ~ '^[0-9a-f]{16}$')`,
    ]);
    expect(statements).toHaveLength(11);
  });

  it("never drops, deletes, updates or touches other tables", () => {
    const teks = statements.join(";\n");
    expect(teks).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE)\b(?! CASCADE)/);
    expect(teks).not.toMatch(/"(players|users|events|team_colors|event_participants)"\s*(ADD|\()/);
    for (const s of statements) {
      expect(s).toMatch(/^(ALTER TABLE "(merchandise|pesanan_merchandise|foto_merchandise)"|CREATE TABLE "foto_merchandise")/);
    }
  });

  it("the server limit matches the CHECK (1 MB)", () => {
    expect(fotoSvc.MAKS_BYTE).toBe(1048576);
    expect(fotoSvc.TIPE_FOTO).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });
});

// ---------------------------------------------------------------------------
// Foto: pure helpers
// ---------------------------------------------------------------------------
describe("foto: magic bytes and validation", () => {
  it("deteksiTipe recognises JPEG, PNG and WebP only", () => {
    expect(fotoSvc.deteksiTipe(JPEG)).toBe("image/jpeg");
    expect(fotoSvc.deteksiTipe(PNG)).toBe("image/png");
    expect(fotoSvc.deteksiTipe(WEBP)).toBe("image/webp");
    expect(fotoSvc.deteksiTipe(GIF)).toBeNull();
    // RIFF but not WEBP (e.g. WAV)
    expect(fotoSvc.deteksiTipe(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE")]))).toBeNull();
    // truncated headers
    expect(fotoSvc.deteksiTipe(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(fotoSvc.deteksiTipe(PNG.subarray(0, 7))).toBeNull();
    expect(fotoSvc.deteksiTipe(Buffer.from("RIFF0000WEB"))).toBeNull();
    expect(fotoSvc.deteksiTipe(Buffer.alloc(0))).toBeNull();
    expect(fotoSvc.deteksiTipe("\xff\xd8\xff")).toBeNull();
    expect(fotoSvc.deteksiTipe(undefined)).toBeNull();
    // SVG / HTML disguised as an image
    expect(fotoSvc.deteksiTipe(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });

  it("normalisasiContentType strips parameters and lower-cases", () => {
    expect(fotoSvc.normalisasiContentType("Image/JPEG; charset=binary")).toBe("image/jpeg");
    expect(fotoSvc.normalisasiContentType(" image/png ")).toBe("image/png");
    expect(fotoSvc.normalisasiContentType(undefined)).toBe("");
    expect(fotoSvc.normalisasiContentType(["image/png"])).toBe("");
  });

  it.each([
    ["image/jpeg", JPEG],
    ["image/png", PNG],
    ["image/webp", WEBP],
    ["IMAGE/JPEG; q=1", JPEG],
  ])("valid %s", (ct, buf) => {
    const out = fotoSvc.validasiFoto(ct, buf);
    expect(out.tipe).toBe(fotoSvc.normalisasiContentType(ct));
    expect(out.data).toBe(buf);
  });

  it.each([
    [undefined, JPEG],
    ["", JPEG],
    ["image/gif", GIF],
    ["image/svg+xml", Buffer.from("<svg/>")],
    ["application/octet-stream", JPEG],
    ["application/json", JPEG],
    ["text/html", JPEG],
    ["image/jpg", JPEG],
  ])("Content-Type %j -> 400 TIPE_INVALID", (ct, buf) => {
    expectThrow(() => fotoSvc.validasiFoto(ct, buf), 400, fotoSvc.MSG.TIPE_INVALID);
  });

  it.each([[undefined], [null], [{}], ["string"], [Buffer.alloc(0)]])("body %j -> 400 KOSONG", (body) => {
    expectThrow(() => fotoSvc.validasiFoto("image/jpeg", body), 400, fotoSvc.MSG.KOSONG);
  });

  it.each([
    ["image/jpeg", PNG],
    ["image/png", JPEG],
    ["image/webp", JPEG],
    ["image/jpeg", GIF],
    ["image/png", Buffer.from("<html>")],
  ])("declared %s with other content -> 400 ISI_TIDAK_COCOK", (ct, buf) => {
    expectThrow(() => fotoSvc.validasiFoto(ct, buf), 400, fotoSvc.MSG.ISI_TIDAK_COCOK);
  });

  it("more than 1 MB -> 413 (defensive; the route limit catches it first)", () => {
    const besar = Buffer.concat([JPEG, Buffer.alloc(fotoSvc.MAKS_BYTE)]);
    expectThrow(() => fotoSvc.validasiFoto("image/jpeg", besar), 413, fotoSvc.MSG.TERLALU_BESAR);
    const pas = Buffer.concat([JPEG, Buffer.alloc(fotoSvc.MAKS_BYTE - JPEG.length)]);
    expect(fotoSvc.validasiFoto("image/jpeg", pas).data.length).toBe(fotoSvc.MAKS_BYTE);
  });

  it("hitungVersi: 16 lower-case hex chars of sha256, content-dependent", () => {
    const v = fotoSvc.hitungVersi(JPEG);
    expect(v).toMatch(/^[0-9a-f]{16}$/);
    expect(fotoSvc.hitungVersi(Buffer.from(JPEG))).toBe(v);
    expect(fotoSvc.hitungVersi(PNG)).not.toBe(v);
    expect(fotoSvc.etagUntuk(v)).toBe(`"${v}"`);
  });

  it("cocokIfNoneMatch: exact, list, weak, * ; not partial or empty", () => {
    const v = "0123456789abcdef";
    expect(fotoSvc.cocokIfNoneMatch(`"${v}"`, v)).toBe(true);
    expect(fotoSvc.cocokIfNoneMatch(`W/"${v}"`, v)).toBe(true);
    expect(fotoSvc.cocokIfNoneMatch(`"aaaa", "${v}"`, v)).toBe(true);
    expect(fotoSvc.cocokIfNoneMatch("*", v)).toBe(true);
    expect(fotoSvc.cocokIfNoneMatch(v, v)).toBe(false);
    expect(fotoSvc.cocokIfNoneMatch(`"${v.slice(0, 8)}"`, v)).toBe(false);
    expect(fotoSvc.cocokIfNoneMatch("", v)).toBe(false);
    expect(fotoSvc.cocokIfNoneMatch(undefined, v)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Foto: service with the fake DB
// ---------------------------------------------------------------------------
describe("foto: unggah / hapus / ambil (service)", () => {
  it("upload: lock first, then upsert in the tx; stores tipe, size, versi, uploader", async () => {
    const m = barang();
    const item = await fotoSvc.unggahFoto(ADMIN, String(m.id), "image/png", PNG, DEPS);
    const ops = log.map((e) => e.op);
    expect(ops[0]).toBe("tx-start");
    expect(ops[1]).toBe("lock");
    expect(log[1].values).toEqual([m.id]);
    const iUpsert = ops.indexOf("fotoMerchandise.upsert");
    expect(iUpsert).toBeGreaterThan(1);
    expect(iUpsert).toBeLessThan(ops.indexOf("tx-end"));
    expect(db.foto).toHaveLength(1);
    expect(db.foto[0]).toMatchObject({
      merchandiseId: m.id,
      tipe: "image/png",
      ukuranByte: PNG.length,
      versi: fotoSvc.hitungVersi(PNG),
      diunggahOleh: 1,
      diunggahPada: NOW,
    });
    expect(item.fotoVersi).toBe(fotoSvc.hitungVersi(PNG));
    expect(Object.keys(item).sort()).toEqual([...merchSvc.FIELD_ADMIN].sort());
    // the response read never selects the bytes
    const reads = log.filter((e) => e.op === "merchandise.findUnique");
    for (const r of reads) expect(JSON.stringify(r.args.select || {})).not.toContain("data");
  });

  it("re-upload replaces the photo (one per item) and changes versi", async () => {
    const m = barang();
    await fotoSvc.unggahFoto(ADMIN, String(m.id), "image/png", PNG, DEPS);
    const item = await fotoSvc.unggahFoto(ADMIN, String(m.id), "image/jpeg", JPEG, DEPS);
    expect(db.foto).toHaveLength(1);
    expect(db.foto[0].tipe).toBe("image/jpeg");
    expect(item.fotoVersi).toBe(fotoSvc.hitungVersi(JPEG));
  });

  it("unknown item -> 404 and nothing written; bad id -> 404 without a query", async () => {
    await expectStatus(fotoSvc.unggahFoto(ADMIN, "42", "image/png", PNG, DEPS), 404, merchSvc.MSG.NOT_FOUND);
    expect(db.foto).toEqual([]);
    log.length = 0;
    await expectStatus(fotoSvc.unggahFoto(ADMIN, "abc", "image/png", PNG, DEPS), 404);
    await expectStatus(fotoSvc.unggahFoto(ADMIN, "0", "image/png", PNG, DEPS), 404);
    expect(log).toEqual([]);
  });

  it("invalid content -> 400 before any query", async () => {
    const m = barang();
    await expectStatus(fotoSvc.unggahFoto(ADMIN, String(m.id), "image/jpeg", PNG, DEPS), 400, fotoSvc.MSG.ISI_TIDAK_COCOK);
    expect(log).toEqual([]);
  });

  it("delete: removes the photo, idempotent, 404 for an unknown item; fotoUrl untouched", async () => {
    const m = barang({ fotoUrl: "https://img.example.com/kaos.jpg" });
    await fotoSvc.unggahFoto(ADMIN, String(m.id), "image/png", PNG, DEPS);
    const item = await fotoSvc.hapusFoto(ADMIN, String(m.id), DEPS);
    expect(db.foto).toEqual([]);
    expect(item.fotoVersi).toBeNull();
    expect(item.fotoUrl).toBe("https://img.example.com/kaos.jpg");
    const lagi = await fotoSvc.hapusFoto(ADMIN, String(m.id), DEPS);
    expect(lagi.fotoVersi).toBeNull();
    await expectStatus(fotoSvc.hapusFoto(ADMIN, "77", DEPS), 404, merchSvc.MSG.NOT_FOUND);
  });

  it("ambil: member only for aktif items; admin for every item; no photo -> 404", async () => {
    const aktif = barang();
    const nonaktif = barang({ aktif: false });
    const tanpaFoto = barang();
    await fotoSvc.unggahFoto(ADMIN, String(aktif.id), "image/webp", WEBP, DEPS);
    await fotoSvc.unggahFoto(ADMIN, String(nonaktif.id), "image/png", PNG, DEPS);

    const m = await fotoSvc.ambilFoto(MEMBER, String(aktif.id), undefined, DEPS);
    expect(m.status).toBe(200);
    expect(m.tipe).toBe("image/webp");
    expect(Buffer.isBuffer(m.data)).toBe(true);
    expect(m.data.equals(WEBP)).toBe(true);
    expect(m.versi).toBe(fotoSvc.hitungVersi(WEBP));

    await expectStatus(fotoSvc.ambilFoto(MEMBER, String(nonaktif.id), undefined, DEPS), 404, merchSvc.MSG.NOT_FOUND);
    const a = await fotoSvc.ambilFoto(ADMIN, String(nonaktif.id), undefined, DEPS);
    expect(a.tipe).toBe("image/png");

    await expectStatus(fotoSvc.ambilFoto(MEMBER, String(tanpaFoto.id), undefined, DEPS), 404, fotoSvc.MSG.FOTO_NOT_FOUND);
    await expectStatus(fotoSvc.ambilFoto(MEMBER, "999", undefined, DEPS), 404, merchSvc.MSG.NOT_FOUND);
    await expectStatus(fotoSvc.ambilFoto(MEMBER, "x", undefined, DEPS), 404);
  });

  it("ambil: matching If-None-Match -> 304 without reading the bytes", async () => {
    const m = barang();
    await fotoSvc.unggahFoto(ADMIN, String(m.id), "image/jpeg", JPEG, DEPS);
    log.length = 0;
    const versi = fotoSvc.hitungVersi(JPEG);
    const r = await fotoSvc.ambilFoto(MEMBER, String(m.id), `"${versi}"`, DEPS);
    expect(r).toEqual({ status: 304, versi });
    const fotoReads = log.filter((e) => e.op === "fotoMerchandise.findUnique");
    expect(fotoReads).toHaveLength(1);
    expect(fotoReads[0].args.select).toEqual({ versi: true });
  });

  it("catalog list and detail carry fotoVersi and never select the bytes", async () => {
    const m = barang();
    const lain = barang();
    await fotoSvc.unggahFoto(ADMIN, String(m.id), "image/jpeg", JPEG, DEPS);
    log.length = 0;
    const list = await merchSvc.daftarMerchandise(MEMBER, {}, DEPS);
    const detail = await merchSvc.ambilMerchandise(MEMBER, String(m.id), DEPS);
    const adminList = await merchSvc.daftarMerchandise(ADMIN, {}, DEPS);
    expect(list.find((x) => x.id === m.id).fotoVersi).toBe(fotoSvc.hitungVersi(JPEG));
    expect(list.find((x) => x.id === lain.id).fotoVersi).toBeNull();
    expect(detail.fotoVersi).toBe(fotoSvc.hitungVersi(JPEG));
    expect(adminList.find((x) => x.id === m.id).fotoVersi).toBe(fotoSvc.hitungVersi(JPEG));
    expect(Object.keys(detail).sort()).toEqual([...merchSvc.FIELD_MEMBER].sort());
    expect(log.some((e) => e.op.startsWith("fotoMerchandise."))).toBe(false);
    for (const e of log.filter((x) => x.op.startsWith("merchandise."))) {
      expect(e.args.select.foto).toEqual({ select: { versi: true } });
    }
    expect(JSON.stringify(list)).not.toMatch(/"data"|"tipe"|ukuranByte|diunggah/);
  });
});

// ---------------------------------------------------------------------------
// Jenis (merchandise)
// ---------------------------------------------------------------------------
describe("jenis barang", () => {
  const VALID = { nama: "Jersey Dummy", harga: 200000, ukuran: ["M", "L"], batasPesan: "2999-01-01" };

  it("validasiJenis: only 'jersey' and 'lainnya'", () => {
    expect(merchSvc.validasiJenis("jersey")).toBe("jersey");
    expect(merchSvc.validasiJenis("lainnya")).toBe("lainnya");
    for (const v of ["Jersey", " jersey", "kaos", "", null, 1, true, ["jersey"], {}]) {
      expectThrow(() => merchSvc.validasiJenis(v), 400, merchSvc.MSG.JENIS_INVALID);
    }
  });

  it("create: default lainnya; jersey accepted; invalid -> 400; null -> 400", () => {
    expect(merchSvc.parseBodyBuat(VALID).jenis).toBe("lainnya");
    expect(merchSvc.parseBodyBuat({ ...VALID, jenis: "jersey" }).jenis).toBe("jersey");
    expectThrow(() => merchSvc.parseBodyBuat({ ...VALID, jenis: "topi" }), 400, merchSvc.MSG.JENIS_INVALID);
    expectThrow(() => merchSvc.parseBodyBuat({ ...VALID, jenis: null }), 400, merchSvc.MSG.JENIS_INVALID);
  });

  it("update: jenis alone is a valid partial body", () => {
    expect(merchSvc.parseBodyUbah({ jenis: "jersey" })).toEqual({ jenis: "jersey" });
    expectThrow(() => merchSvc.parseBodyUbah({ jenis: "x" }), 400, merchSvc.MSG.JENIS_INVALID);
  });

  it("create stores jenis and returns it to admin and member", async () => {
    const item = await merchSvc.buatMerchandise(ADMIN, { ...VALID, jenis: "jersey", aktif: true }, DEPS);
    expect(item.jenis).toBe("jersey");
    expect(item.fotoVersi).toBeNull();
    const m = await merchSvc.ambilMerchandise(MEMBER, String(item.id), DEPS);
    expect(m.jenis).toBe("jersey");
  });

  it("change jenis with an active order -> 409, nothing written", async () => {
    const m = barang({ jenis: "lainnya" });
    pesananAda(m.id, { status: "diproduksi" });
    await expectStatus(merchSvc.ubahMerchandise(ADMIN, String(m.id), { jenis: "jersey" }, DEPS), 409, merchSvc.MSG.JENIS_DIKUNCI);
    expect(db.merchandise[0].jenis).toBe("lainnya");
    expect(dbWrites()).toEqual([]);
    expect(merchSvc.MSG.JENIS_DIKUNCI).toBe("Jenis tidak bisa diubah karena barang sudah punya pesanan aktif.");
  });

  it("change jenis when every order is dibatalkan, or without orders -> ok", async () => {
    const m = barang({ jenis: "lainnya" });
    pesananAda(m.id, { status: "dibatalkan" });
    const item = await merchSvc.ubahMerchandise(ADMIN, String(m.id), { jenis: "jersey" }, DEPS);
    expect(item.jenis).toBe("jersey");
    const k = barang({ jenis: "jersey" });
    expect((await merchSvc.ubahMerchandise(ADMIN, String(k.id), { jenis: "lainnya" }, DEPS)).jenis).toBe("lainnya");
  });

  it("sending the same jenis with active orders is not a change", async () => {
    const m = barang({ jenis: "jersey" });
    pesananAda(m.id, { nomorPunggung: 7, namaSet: "DUMMY" });
    const item = await merchSvc.ubahMerchandise(ADMIN, String(m.id), { jenis: "jersey", nama: "Jersey Baru" }, DEPS);
    expect(item).toMatchObject({ jenis: "jersey", nama: "Jersey Baru" });
  });

  it("the jenis check runs after the row lock (same lock as orders)", async () => {
    const m = barang();
    pesananAda(m.id);
    await expectStatus(merchSvc.ubahMerchandise(ADMIN, String(m.id), { jenis: "jersey" }, DEPS), 409);
    const ops = log.map((e) => e.op);
    expect(ops.indexOf("lock")).toBeLessThan(ops.indexOf("pesananMerchandise.count"));
  });
});

// ---------------------------------------------------------------------------
// Jersey order rules (pure)
// ---------------------------------------------------------------------------
describe("jersey: pure validators", () => {
  const { MSG } = pesananSvc;

  it.each([
    [0, 0],
    [7, 7],
    [99, 99],
    ["0", 0],
    ["10", 10],
    [" 23 ", 23],
    [-0, 0],
  ])("nomorPunggung %j -> %j", (v, hasil) => {
    expect(Object.is(pesananSvc.validasiNomorPunggung(v), hasil)).toBe(true);
  });

  it.each([[-1], [100], [7.5], ["07"], ["7.0"], ["1e1"], ["-1"], [""], [" "], [null], [undefined], [true], [[7]], [{}], [NaN], [Infinity], ["100"]])(
    "nomorPunggung %j -> 400",
    (v) => {
      expectThrow(() => pesananSvc.validasiNomorPunggung(v), 400, MSG.NOMOR_PUNGGUNG_INVALID);
    },
  );

  it.each([
    ["budi", "BUDI"],
    ["  Budi  Dummy ", "BUDI DUMMY"],
    ["R.Dummy", "R.DUMMY"],
    ["Al-Dummy 10", "AL-DUMMY 10"],
    ["a", "A"],
    ["ABCDEFGHIJKLMNO", "ABCDEFGHIJKLMNO"],
  ])("namaSet %j -> %j", (v, hasil) => {
    expect(pesananSvc.validasiNamaSet(v)).toBe(hasil);
  });

  it.each([
    [""],
    ["   "],
    ["ABCDEFGHIJKLMNOP"],
    ["Budi_Dummy"],
    ["Budi!"],
    ["Bùdi"],
    ["Budi\tDummy"],
    ["Budi\nDummy"],
    ["​Budi"],
    ["﻿Budi"],
    ["=CMD()"],
    ["<b>"],
    [null],
    [undefined],
    [7],
    [["BUDI"]],
  ])("namaSet %j -> 400", (v) => {
    expectThrow(() => pesananSvc.validasiNamaSet(v), 400, MSG.NAMA_SET_INVALID);
  });

  it("terapkanAturanJenis: jersey requires both fields, jumlah 1 (absent -> 1)", () => {
    expect(pesananSvc.terapkanAturanJenis("jersey", { jumlah: null, nomorPunggung: 7, namaSet: "budi" })).toEqual({
      jumlah: 1,
      nomorPunggung: 7,
      namaSet: "BUDI",
    });
    expect(pesananSvc.terapkanAturanJenis("jersey", { jumlah: 1, nomorPunggung: "0", namaSet: "X" }).nomorPunggung).toBe(0);
    expectThrow(
      () => pesananSvc.terapkanAturanJenis("jersey", { jumlah: 2, nomorPunggung: 7, namaSet: "BUDI" }),
      400,
      MSG.JERSEY_JUMLAH,
    );
    expectThrow(
      () => pesananSvc.terapkanAturanJenis("jersey", { jumlah: 1, nomorPunggung: undefined, namaSet: "BUDI" }),
      400,
      MSG.NOMOR_PUNGGUNG_INVALID,
    );
    expectThrow(
      () => pesananSvc.terapkanAturanJenis("jersey", { jumlah: 1, nomorPunggung: 7, namaSet: null }),
      400,
      MSG.NAMA_SET_INVALID,
    );
    expect(MSG.JERSEY_JUMLAH).toBe("Jersey dipesan satu per pesanan.");
  });

  it("terapkanAturanJenis: lainnya rejects either field when present, needs jumlah", () => {
    expect(pesananSvc.terapkanAturanJenis("lainnya", { jumlah: 3, nomorPunggung: undefined, namaSet: null })).toEqual({
      jumlah: 3,
      nomorPunggung: null,
      namaSet: null,
    });
    for (const isian of [
      { nomorPunggung: 7 },
      { namaSet: "BUDI" },
      { nomorPunggung: "" },
      { namaSet: "" },
      { nomorPunggung: 0, namaSet: "X" },
    ]) {
      expectThrow(
        () => pesananSvc.terapkanAturanJenis("lainnya", { jumlah: 1, nomorPunggung: undefined, namaSet: undefined, ...isian }),
        400,
        MSG.JERSEY_SAJA,
      );
    }
    expectThrow(
      () => pesananSvc.terapkanAturanJenis("lainnya", { jumlah: null, nomorPunggung: undefined, namaSet: undefined }),
      400,
      MSG.JUMLAH_INVALID,
    );
    expect(MSG.JERSEY_SAJA).toBe("Nomor punggung dan nama set hanya untuk jersey.");
  });

  it("parseBodyPesan: no jumlah and no jersey fields -> 400 at once", () => {
    expectThrow(() => pesananSvc.parseBodyPesan({ ukuran: "M" }), 400, MSG.JUMLAH_INVALID);
    expect(pesananSvc.parseBodyPesan({ ukuran: "M", nomorPunggung: 7 })).toMatchObject({ jumlah: null, nomorPunggung: 7 });
    expect(pesananSvc.parseBodyPesan({ ukuran: "M", jumlah: 2 })).toMatchObject({ jumlah: 2 });
  });
});

// ---------------------------------------------------------------------------
// Jersey orders (service with the fake DB)
// ---------------------------------------------------------------------------
describe("jersey: pesan, lists and rekap", () => {
  const { MSG } = pesananSvc;

  it("jersey order stores number + upper-case name, jumlah 1 and total = harga", async () => {
    const m = barang({ jenis: "jersey", harga: 250000 });
    const p = await pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "m", nomorPunggung: "10", namaSet: " budi  dummy " }, DEPS);
    expect(p).toMatchObject({ jumlah: 1, nomorPunggung: 10, namaSet: "BUDI DUMMY", ukuran: "M", totalHarga: 250000 });
    expect(Object.keys(p).sort()).toEqual([...pesananSvc.FIELD_PESANAN_MEMBER].sort());
    expect(db.pesanan[0]).toMatchObject({ jumlah: 1, nomorPunggung: 10, namaSet: "BUDI DUMMY", hargaSatuan: 250000 });
  });

  it("jersey: jumlah 1 accepted, other jumlah -> 400, nothing written", async () => {
    const m = barang({ jenis: "jersey" });
    await pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1, nomorPunggung: 7, namaSet: "A" }, DEPS);
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 2, nomorPunggung: 7, namaSet: "A" }, DEPS),
      400,
      MSG.JERSEY_JUMLAH,
    );
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: "3", nomorPunggung: 7, namaSet: "A" }, DEPS),
      400,
      MSG.JERSEY_JUMLAH,
    );
    expect(db.pesanan).toHaveLength(1);
  });

  it.each([
    [{ ukuran: "M", jumlah: 1, namaSet: "BUDI" }, "NOMOR_PUNGGUNG_INVALID"],
    [{ ukuran: "M", jumlah: 1, nomorPunggung: 100, namaSet: "BUDI" }, "NOMOR_PUNGGUNG_INVALID"],
    [{ ukuran: "M", jumlah: 1, nomorPunggung: 7 }, "NAMA_SET_INVALID"],
    [{ ukuran: "M", nomorPunggung: 7, namaSet: "TERLALU PANJANG SEKALI" }, "NAMA_SET_INVALID"],
    [{ ukuran: "M", jumlah: 1 }, "NOMOR_PUNGGUNG_INVALID"],
  ])("jersey body %j -> 400 %s, rolled back", async (body, kunci) => {
    const m = barang({ jenis: "jersey" });
    await expectStatus(pesananSvc.pesan(MEMBER, String(m.id), body, DEPS), 400, MSG[kunci]);
    expect(db.pesanan).toEqual([]);
  });

  it("lainnya with nomorPunggung / namaSet -> 400 JERSEY_SAJA; null fields are fine", async () => {
    const m = barang({ jenis: "lainnya" });
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1, nomorPunggung: 7 }, DEPS),
      400,
      MSG.JERSEY_SAJA,
    );
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1, namaSet: "BUDI" }, DEPS),
      400,
      MSG.JERSEY_SAJA,
    );
    // jersey fields without jumlah on a lainnya item: still the jenis error
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", nomorPunggung: 7, namaSet: "BUDI" }, DEPS),
      400,
      MSG.JERSEY_SAJA,
    );
    expect(db.pesanan).toEqual([]);
    const p = await pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 3, nomorPunggung: null, namaSet: null }, DEPS);
    expect(p).toMatchObject({ jumlah: 3, nomorPunggung: null, namaSet: null, totalHarga: 450000 });
  });

  it("jenis is read from the locked row: the check runs after the lock inside the tx", async () => {
    const m = barang({ jenis: "jersey" });
    await expectStatus(pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS), 400);
    const ops = log.map((e) => e.op);
    expect(ops.indexOf("lock")).toBeGreaterThan(ops.indexOf("tx-start"));
    expect(ops).toContain("rollback");
    // an item switched to lainnya (same row, read under the lock) rejects jersey fields
    db.merchandise[0].jenis = "lainnya";
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", nomorPunggung: 7, namaSet: "A" }, DEPS),
      400,
      MSG.JERSEY_SAJA,
    );
  });

  it("the same number is allowed for different members (and twice for one member)", async () => {
    const m = barang({ jenis: "jersey" });
    await pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", nomorPunggung: 10, namaSet: "A" }, DEPS);
    await pesananSvc.pesan(MEMBER_LAIN, String(m.id), { ukuran: "L", nomorPunggung: 10, namaSet: "B" }, DEPS);
    await pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "S", nomorPunggung: 10, namaSet: "A" }, DEPS);
    expect(db.pesanan.map((p) => p.nomorPunggung)).toEqual([10, 10, 10]);
  });

  it("10 active jersey orders per member is still the limit", async () => {
    const m = barang({ jenis: "jersey" });
    for (let i = 0; i < 10; i += 1) pesananAda(m.id, { nomorPunggung: i, namaSet: "A" });
    await expectStatus(
      pesananSvc.pesan(MEMBER, String(m.id), { ukuran: "M", nomorPunggung: 11, namaSet: "A" }, DEPS),
      409,
      MSG.LIMIT,
    );
  });

  it("own orders and the admin list carry nomorPunggung and namaSet", async () => {
    const m = barang({ jenis: "jersey" });
    pesananAda(m.id, { playerId: 7, nomorPunggung: 7, namaSet: "TUJUH" });
    pesananAda(m.id, { playerId: 8, nomorPunggung: 8, namaSet: "DELAPAN" });
    const saya = await pesananSvc.pesananSaya(MEMBER, DEPS);
    expect(saya).toHaveLength(1);
    expect(saya[0]).toMatchObject({ nomorPunggung: 7, namaSet: "TUJUH" });
    expect(JSON.stringify(saya)).not.toContain("DELAPAN");
    const admin = await pesananSvc.daftarPesananAdmin(VIEWER_ADMIN_PO, String(m.id), {}, DEPS);
    expect(admin.map((p) => [p.nomorPunggung, p.namaSet])).toEqual([
      [7, "TUJUH"],
      [8, "DELAPAN"],
    ]);
    expect(Object.keys(admin[0]).sort()).toEqual([...pesananSvc.FIELD_PESANAN_ADMIN].sort());
  });

  it("rekap: merchandise.jenis and per-order nomorPunggung / namaSet for the vendor", async () => {
    const m = barang({ jenis: "jersey", ukuran: ["M", "L"] });
    pesananAda(m.id, { playerId: 8, ukuran: "L", nomorPunggung: 8, namaSet: "DELAPAN" });
    pesananAda(m.id, { playerId: 7, ukuran: "M", nomorPunggung: 7, namaSet: "TUJUH" });
    pesananAda(m.id, { playerId: 9, ukuran: "M", nomorPunggung: 9, namaSet: "BATAL", status: "dibatalkan" });
    const r = await pesananSvc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.merchandise).toEqual({ id: m.id, nama: "Kaos Dummy", jenis: "jersey" });
    expect(r.daftarPemesan.map((d) => [d.pemain.nama, d.ukuran, d.nomorPunggung, d.namaSet])).toEqual([
      ["Pemain Tujuh", "M", 7, "TUJUH"],
      ["Pemain Delapan", "L", 8, "DELAPAN"],
    ]);
    const lainnya = barang();
    pesananAda(lainnya.id);
    const r2 = await pesananSvc.rekapPesanan(VIEWER_ADMIN_PO, String(lainnya.id), DEPS);
    expect(r2.merchandise.jenis).toBe("lainnya");
    expect(r2.daftarPemesan[0]).toMatchObject({ nomorPunggung: null, namaSet: null });
  });
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
describe("HTTP: foto routes and jersey orders", () => {
  const SECRET = "dummy-jwt-secret-for-merch-foto";
  let app;
  let savedSecret;
  const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
  const as = (r, u) => r.set("Authorization", `Bearer ${token(u)}`);
  const asAdmin = (r) => as(r, USERS[0]);
  const asMember = (r) => as(r, USERS[1]);

  beforeAll(() => {
    savedSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = SECRET;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    app = require("../server.js");
  });

  afterAll(() => {
    if (savedSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = savedSecret;
    vi.restoreAllMocks();
  });

  const unggah = (id, ct, buf) => {
    let r = asAdmin(request(app).put(`/api/merchandise/${id}/foto`));
    if (ct) r = r.set("Content-Type", ct);
    return buf === undefined ? r : r.send(buf);
  };

  it("PUT jpeg -> 200 admin item with fotoVersi; GET returns the bytes with cache headers", async () => {
    const m = barang();
    const put = await unggah(m.id, "image/jpeg", JPEG);
    expect(put.status).toBe(200);
    const versi = fotoSvc.hitungVersi(JPEG);
    expect(put.body.data).toMatchObject({ id: m.id, fotoVersi: versi, jenis: "lainnya" });
    expect(put.body.data).toHaveProperty("jumlahPesananAktif");

    const get = await asMember(request(app).get(`/api/merchandise/${m.id}/foto`)).buffer(true).parse((res, cb) => {
      const parts = [];
      res.on("data", (c) => parts.push(c));
      res.on("end", () => cb(null, Buffer.concat(parts)));
    });
    expect(get.status).toBe(200);
    expect(get.headers["content-type"]).toBe("image/jpeg");
    expect(get.headers["cache-control"]).toBe("private, no-cache");
    expect(get.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
    expect(get.headers["content-disposition"]).toBe('inline; filename="foto"');
    expect(get.headers["cross-origin-resource-policy"]).toBe("same-origin");
    expect(get.headers.etag).toBe(`"${versi}"`);
    expect(get.headers["x-content-type-options"]).toBe("nosniff");
    expect(Number(get.headers["content-length"])).toBe(JPEG.length);
    expect(Buffer.compare(get.body, JPEG)).toBe(0);
  });

  it("GET with matching If-None-Match -> 304 with ETag and no body", async () => {
    const m = barang();
    await unggah(m.id, "image/png", PNG);
    const versi = fotoSvc.hitungVersi(PNG);
    const res = await asMember(request(app).get(`/api/merchandise/${m.id}/foto`)).set("If-None-Match", `"${versi}"`);
    expect(res.status).toBe(304);
    expect(res.headers.etag).toBe(`"${versi}"`);
    expect(res.headers["cache-control"]).toBe("private, no-cache");
    expect(res.text || "").toBe("");
    const beda = await asMember(request(app).get(`/api/merchandise/${m.id}/foto`)).set("If-None-Match", `"ffffffffffffffff"`);
    expect(beda.status).toBe(200);
  });

  it("PUT larger than 1 MB -> 413 with the photo message; exactly 1 MB -> 200", async () => {
    const m = barang();
    const besar = Buffer.concat([JPEG, Buffer.alloc(fotoSvc.MAKS_BYTE - JPEG.length + 1)]);
    const res = await unggah(m.id, "image/jpeg", besar);
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: "Ukuran foto maksimal 1 MB." });
    expect(db.foto).toEqual([]);
    const pas = Buffer.concat([JPEG, Buffer.alloc(fotoSvc.MAKS_BYTE - JPEG.length)]);
    const ok = await unggah(m.id, "image/jpeg", pas);
    expect(ok.status).toBe(200);
    expect(db.foto[0].ukuranByte).toBe(fotoSvc.MAKS_BYTE);
  });

  it.each([
    ["image/gif", GIF, "TIPE_INVALID"],
    ["application/octet-stream", JPEG, "TIPE_INVALID"],
    ["image/png", JPEG, "ISI_TIDAK_COCOK"],
    ["image/webp", PNG, "ISI_TIDAK_COCOK"],
    ["image/jpeg", Buffer.alloc(0), "KOSONG"],
  ])("PUT Content-Type %s with wrong/empty content -> 400", async (ct, buf, kunci) => {
    const m = barang();
    const res = await unggah(m.id, ct, buf);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: fotoSvc.MSG[kunci] });
    expect(db.foto).toEqual([]);
  });

  it("PUT JSON body or no Content-Type -> 400 TIPE_INVALID (global JSON parser unchanged)", async () => {
    const m = barang();
    const json = await asAdmin(request(app).put(`/api/merchandise/${m.id}/foto`)).send({ foto: "x" });
    expect(json.status).toBe(400);
    expect(json.body).toEqual({ error: fotoSvc.MSG.TIPE_INVALID });
    const kosong = await asAdmin(request(app).put(`/api/merchandise/${m.id}/foto`));
    expect(kosong.status).toBe(400);
    // a JSON body above 100 kb still gets the generic JSON 413 message
    const besarJson = await asAdmin(request(app).put(`/api/merchandise/${m.id}`)).send({ nama: "x".repeat(200000) });
    expect(besarJson.status).toBe(413);
    expect(besarJson.body).toEqual({ error: "Request body too large." });
  });

  it("PUT Content-Type with parameters is accepted", async () => {
    const m = barang();
    const res = await unggah(m.id, "image/webp; charset=binary", WEBP);
    expect(res.status).toBe(200);
    expect(db.foto[0].tipe).toBe("image/webp");
  });

  it("PUT unknown item -> 404; member -> 403; no token -> 401", async () => {
    const res = await unggah(999, "image/jpeg", JPEG);
    expect(res.status).toBe(404);
    const m = barang();
    const member = await asMember(request(app).put(`/api/merchandise/${m.id}/foto`))
      .set("Content-Type", "image/jpeg")
      .send(JPEG);
    expect(member.status).toBe(403);
    const anon = await request(app).put(`/api/merchandise/${m.id}/foto`).set("Content-Type", "image/jpeg").send(JPEG);
    expect(anon.status).toBe(401);
    expect(db.foto).toEqual([]);
  });

  it("GET: member 404 for an inactive item, admin 200; no photo -> 404 JSON", async () => {
    const nonaktif = barang({ aktif: false });
    await unggah(nonaktif.id, "image/png", PNG);
    const member = await asMember(request(app).get(`/api/merchandise/${nonaktif.id}/foto`));
    expect(member.status).toBe(404);
    expect(member.body).toEqual({ error: merchSvc.MSG.NOT_FOUND });
    const admin = await asAdmin(request(app).get(`/api/merchandise/${nonaktif.id}/foto`));
    expect(admin.status).toBe(200);
    const tanpa = barang();
    const r = await asMember(request(app).get(`/api/merchandise/${tanpa.id}/foto`));
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: fotoSvc.MSG.FOTO_NOT_FOUND });
  });

  it("GET: unverified member may view; mustChangePassword -> 403; no token -> 401", async () => {
    const m = barang();
    await unggah(m.id, "image/jpeg", JPEG);
    const unverified = await as(request(app).get(`/api/merchandise/${m.id}/foto`), USERS[3]);
    expect(unverified.status).toBe(200);
    const wajibGanti = await as(request(app).get(`/api/merchandise/${m.id}/foto`), USERS[4]);
    expect(wajibGanti.status).toBe(403);
    expect(wajibGanti.body.code).toBe("MUST_CHANGE_PASSWORD");
    const anon = await request(app).get(`/api/merchandise/${m.id}/foto`);
    expect(anon.status).toBe(401);
  });

  it("DELETE -> 200 item with fotoVersi null, idempotent; GET then 404; member 403", async () => {
    const m = barang();
    await unggah(m.id, "image/jpeg", JPEG);
    const member = await asMember(request(app).delete(`/api/merchandise/${m.id}/foto`));
    expect(member.status).toBe(403);
    const del = await asAdmin(request(app).delete(`/api/merchandise/${m.id}/foto`));
    expect(del.status).toBe(200);
    expect(del.body.data.fotoVersi).toBeNull();
    const lagi = await asAdmin(request(app).delete(`/api/merchandise/${m.id}/foto`));
    expect(lagi.status).toBe(200);
    const get = await asMember(request(app).get(`/api/merchandise/${m.id}/foto`));
    expect(get.status).toBe(404);
    const tidakAda = await asAdmin(request(app).delete(`/api/merchandise/999/foto`));
    expect(tidakAda.status).toBe(404);
  });

  it("catalog: member sees jenis and fotoVersi, no photo internals", async () => {
    const m = barang({ jenis: "jersey" });
    await unggah(m.id, "image/jpeg", JPEG);
    const res = await asMember(request(app).get(`/api/merchandise/${m.id}`));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ jenis: "jersey", fotoVersi: fotoSvc.hitungVersi(JPEG) });
    expect(Object.keys(res.body.data).sort()).toEqual([...merchSvc.FIELD_MEMBER].sort());
    expect(JSON.stringify(res.body)).not.toMatch(/diunggah|ukuranByte|"tipe"/);
  });

  it("POST/PUT merchandise with jenis over HTTP (400 invalid, 409 with active orders)", async () => {
    const buat = await asAdmin(request(app).post("/api/merchandise")).send({
      nama: "Jersey Dummy",
      harga: 200000,
      ukuran: ["M"],
      batasPesan: "2999-01-01",
      jenis: "jersey",
    });
    expect(buat.status).toBe(201);
    expect(buat.body.data.jenis).toBe("jersey");
    const salah = await asAdmin(request(app).put(`/api/merchandise/${buat.body.data.id}`)).send({ jenis: "topi" });
    expect(salah.status).toBe(400);
    expect(salah.body).toEqual({ error: merchSvc.MSG.JENIS_INVALID });
    pesananAda(buat.body.data.id, { nomorPunggung: 1, namaSet: "A" });
    const kunci = await asAdmin(request(app).put(`/api/merchandise/${buat.body.data.id}`)).send({ jenis: "lainnya" });
    expect(kunci.status).toBe(409);
    expect(kunci.body).toEqual({ error: merchSvc.MSG.JENIS_DIKUNCI });
  });

  it("member jersey order over HTTP: 201 with number + name; other members' names never in own list", async () => {
    const m = barang({ jenis: "jersey" });
    pesananAda(m.id, { playerId: 8, nomorPunggung: 8, namaSet: "RAHASIA LAIN" });
    const res = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`)).send({
      ukuran: "M",
      nomorPunggung: 9,
      namaSet: "budi",
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ jumlah: 1, nomorPunggung: 9, namaSet: "BUDI" });
    const salah = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`)).send({
      ukuran: "M",
      jumlah: 2,
      nomorPunggung: 9,
      namaSet: "budi",
    });
    expect(salah.status).toBe(400);
    expect(salah.body).toEqual({ error: "Jersey dipesan satu per pesanan." });
    const saya = await asMember(request(app).get("/api/me/pesanan-merchandise"));
    expect(saya.status).toBe(200);
    expect(JSON.stringify(saya.body)).not.toContain("RAHASIA LAIN");
    const unverified = await as(request(app).post(`/api/merchandise/${m.id}/pesanan`), USERS[3]).send({
      ukuran: "M",
      nomorPunggung: 9,
      namaSet: "budi",
    });
    expect(unverified.status).toBe(403);
  });

  it("admin rekap over HTTP includes jenis and per-order jersey fields", async () => {
    const m = barang({ jenis: "jersey" });
    pesananAda(m.id, { playerId: 7, nomorPunggung: 7, namaSet: "TUJUH" });
    const res = await asAdmin(request(app).get(`/api/merchandise/${m.id}/rekap`));
    expect(res.status).toBe(200);
    expect(res.body.data.merchandise.jenis).toBe("jersey");
    expect(res.body.data.daftarPemesan[0]).toMatchObject({ nomorPunggung: 7, namaSet: "TUJUH", ukuran: "M" });
  });
});
