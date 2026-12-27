/**
 * Tes celah merchandise (T3, plan docs/rencana/2026-12-14-preorder-merchandise.md).
 * Melengkapi merchandiseService.test.js, pesananMerchandise.test.js,
 * statusPesananMerchandise.test.js dan merchandisePrivacyGuard.test.js:
 *
 * - body jahat, query ganda/kurung, id aneh di URL (lewat HTTP / supertest)
 * - IDOR (pesanan orang lain, pesanan barang lain di route admin 10 dan 11)
 * - mass assignment (pesan, ubah pesanan admin, massal, batal)
 * - balapan / urutan yang disimulasikan dengan fake Prisma (perubahan "commit"
 *   pihak lain tepat sebelum baris dibaca setelah kunci)
 * - batas waktu tepat milidetik + batasPesan tanpa offset = WIB
 * - ukuran (huruf besar/kecil, spasi, ejaan katalog, barang tanpa ukuran)
 * - privasi respons member (cek kunci secara rekursif)
 * - rekap (ukuran lama, semua dibatalkan, total rupiah besar)
 * - batas 10 pesanan aktif
 *
 * Tanpa database: fake Prisma stateful (tests/helpers/fakePrismaMerchandise.js)
 * dipasang di require.cache SEBELUM service / server.js dimuat. Semua data dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const { buatFakePrisma, pasangDiRequireCache } = require("./helpers/fakePrismaMerchandise.js");

const fake = buatFakePrisma(vi);
pasangDiRequireCache(require, fake.prisma);

const katalog = require("../services/merchandiseService.js");
const svc = require("../services/pesananMerchandiseService.js");
// PO report viewer with every capability (admin): the full, unfiltered view.
const VIEWER_ADMIN_PO = Object.freeze({ id: 1, role: "admin" });
const { MSG } = svc;
const MSG_K = katalog.MSG;
const { db, log, models } = fake;

// ---------------------------------------------------------------------------
// The shared fake has no merchandise create/update/delete; add stateful ones
// (they always read db.merchandise at call time, so tx rollback still works).
// ---------------------------------------------------------------------------
function pilihKolom(row, select) {
  if (!select) return structuredClone(row);
  return Object.fromEntries(Object.keys(select).filter((k) => select[k]).map((k) => [k, structuredClone(row[k])]));
}
models.merchandise.create.mockImplementation(async ({ data, select }) => {
  log.push({ op: "merchandise.create", args: { data } });
  const now = new Date("2026-12-15T00:00:00Z");
  const id = Math.max(0, ...db.merchandise.map((m) => m.id)) + 1;
  const row = { id, deskripsi: null, fotoUrl: null, dibuatOleh: null, createdAt: now, updatedAt: now, ...structuredClone(data) };
  db.merchandise.push(row);
  return pilihKolom(row, select);
});
models.merchandise.update.mockImplementation(async ({ where, data, select }) => {
  log.push({ op: "merchandise.update", args: { where, data } });
  const row = db.merchandise.find((r) => r.id === where.id);
  if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
  Object.assign(row, structuredClone(data));
  return pilihKolom(row, select);
});
models.merchandise.delete.mockImplementation(async ({ where }) => {
  log.push({ op: "merchandise.delete", args: { where } });
  const i = db.merchandise.findIndex((r) => r.id === where.id);
  if (i < 0) throw Object.assign(new Error("not found"), { code: "P2025" });
  return db.merchandise.splice(i, 1)[0];
});

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-15T03:00:00Z"); // 10:00 WIB
const BATAS = new Date("2026-12-31T16:59:00Z"); // 23:59 WIB
const JAUH = new Date("2999-01-01T00:00:00Z"); // HTTP tests use the real clock
const DEPS = { prisma: fake.prisma, now: NOW };

const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 7, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 3, username: "member_lain", role: "user", isActive: true, playerId: 8, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 4, username: "member_tanpa_pemain", role: "user", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 5, username: "member_wajibganti", role: "user", isActive: true, playerId: 9, mustChangePassword: true, tokenVersion: 0, daftarMandiri: false },
  { id: 6, username: "admin_terhubung", role: "admin", isActive: true, playerId: 9, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
];
db.users = USERS;
const MEMBER = { id: 2, role: "user", playerId: 7, terverifikasi: true };
const MEMBER_LAIN = { id: 3, role: "user", playerId: 8, terverifikasi: true };
const ADMIN = { id: 1, role: "admin", playerId: null };

let nextMerchId = 1;
function barang(over = {}) {
  const row = {
    id: nextMerchId++,
    nama: "Kaos Dummy",
    deskripsi: null,
    fotoUrl: "https://img.example.com/kaos.png",
    harga: 150000,
    ukuran: ["S", "M", "L", "XL"],
    batasPesan: BATAS,
    aktif: true,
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
  db.players = [
    { id: 7, nama: "Pemain Tujuh", noHp: "080000000007", isActive: true },
    { id: 8, nama: "Pemain Delapan", noHp: "080000000008", isActive: true },
    { id: 9, nama: "Pemain Sembilan", noHp: "080000000009", isActive: true },
  ];
  nextMerchId = 1;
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

/** Data operations (merchandise / pesanan / player / row lock); auth lookups excluded. */
const opsData = () => log.filter((l) => /^(merchandise|pesananMerchandise|player)\./.test(l.op) || l.op === "lock");

/** Runs `sebelum` right before the next call of a fake model method. */
function sisipkanSebelum(fn, sebelum) {
  const asli = fn.getMockImplementation();
  fn.mockImplementationOnce(async (args) => {
    sebelum(args);
    return asli(args);
  });
}
/** Runs `sesudah` right after the next call of a fake model method returned. */
function sisipkanSesudah(fn, sesudah) {
  const asli = fn.getMockImplementation();
  fn.mockImplementationOnce(async (args) => {
    const hasil = await asli(args);
    sesudah(args);
    return hasil;
  });
}

/** Every key at any depth: ["data.id", "data.merchandise.nama", ...]. */
function semuaKunci(v, jalur = "", out = []) {
  if (Array.isArray(v)) v.forEach((x, i) => semuaKunci(x, `${jalur}[${i}]`, out));
  else if (v && typeof v === "object" && !(v instanceof Date)) {
    for (const [k, x] of Object.entries(v)) {
      out.push(`${jalur}.${k}`);
      semuaKunci(x, `${jalur}.${k}`, out);
    }
  }
  return out;
}
const KUNCI_ADMIN_SAJA = [
  "catatanAdmin",
  "dibuatOleh",
  "statusDiubahOleh",
  "statusDiubahPada",
  "noHp",
  "playerId",
  "jumlahPesananAktif",
  "aktif",
  "updatedAt",
  "pemain",
  "player",
];
function cekTanpaKolomAdmin(body) {
  for (const jalur of semuaKunci(body)) {
    const kunci = jalur.split(".").pop().replace(/\[\d+\]$/, "");
    expect(KUNCI_ADMIN_SAJA, `member response has ${jalur}`).not.toContain(kunci);
  }
  const teks = JSON.stringify(body);
  for (const t of ["080000000007", "080000000008", "080000000009", "RAHASIA ADMIN", "PUNYA ORANG LAIN"]) {
    expect(teks, `member response contains ${t}`).not.toContain(t);
  }
}

// ---------------------------------------------------------------------------
// HTTP app
// ---------------------------------------------------------------------------
const SECRET = "dummy-jwt-secret-for-merch-gaps";
let app;
let savedSecret;
const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
const as = (u) => (r) => r.set("Authorization", `Bearer ${token(u)}`);
const asAdmin = as(USERS[0]);
const asMember = as(USERS[1]);
const asLain = as(USERS[2]);
const asWajibGanti = as(USERS[4]);
const asAdminTerhubung = as(USERS[5]);

beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = SECRET;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  app = require("../server.js");
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

// ===========================================================================
// 1. Body jahat lewat HTTP
// ===========================================================================
describe("body jahat (HTTP)", () => {
  const rawJson = (r, teks) => r.set("Content-Type", "application/json").send(teks);

  it.each([
    ["array", [{ ukuran: "S", jumlah: 1 }], MSG.BODY_INVALID],
    ["ukuran array", { ukuran: ["S"], jumlah: 1 }, MSG.UKURAN_INVALID],
    ["ukuran objek", { ukuran: { toUpperCase: "S" }, jumlah: 1 }, MSG.UKURAN_INVALID],
    ["ukuran angka", { ukuran: 1, jumlah: 1 }, MSG.UKURAN_INVALID],
    ["ukuran boolean", { ukuran: true, jumlah: 1 }, MSG.UKURAN_INVALID],
    ["jumlah operator", { ukuran: "S", jumlah: { $gt: 0 } }, MSG.JUMLAH_INVALID],
    ["jumlah array", { ukuran: "S", jumlah: [1] }, MSG.JUMLAH_INVALID],
    ["jumlah boolean", { ukuran: "S", jumlah: true }, MSG.JUMLAH_INVALID],
    ["jumlah string eksponen", { ukuran: "S", jumlah: "1e1" }, MSG.JUMLAH_INVALID],
    ["jumlah null", { ukuran: "S", jumlah: null }, MSG.JUMLAH_INVALID],
    ["keterangan angka", { ukuran: "S", jumlah: 1, keterangan: 123 }, MSG.KETERANGAN_INVALID],
    ["keterangan array", { ukuran: "S", jumlah: 1, keterangan: ["a"] }, MSG.KETERANGAN_INVALID],
    ["keterangan objek bersarang", { ukuran: "S", jumlah: 1, keterangan: { a: { b: "c" } } }, MSG.KETERANGAN_INVALID],
  ])("route 6 pesan: %s -> 400 tanpa query data", async (_l, body, pesan) => {
    const m = barang({ batasPesan: JAUH });
    const res = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send(body));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: pesan });
    expect(db.pesanan).toHaveLength(0);
    expect(opsData()).toEqual([]);
  });

  it.each([
    ["string JSON", '"S"'],
    ["null JSON", "null"],
    ["angka JSON", "42"],
    ["JSON rusak", '{"ukuran":"S",'],
  ])("route 6 pesan: %s -> 400 Invalid JSON body (parser ketat)", async (_l, teks) => {
    const m = barang({ batasPesan: JAUH });
    const res = await rawJson(asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`)), teks);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid JSON body." });
    expect(db.pesanan).toHaveLength(0);
  });

  it("route 6 pesan: body text/plain atau tanpa body -> 400 BODY_INVALID", async () => {
    const m = barang({ batasPesan: JAUH });
    const teks = await asMember(
      request(app).post(`/api/merchandise/${m.id}/pesanan`).set("Content-Type", "text/plain").send("ukuran=S&jumlah=1"),
    );
    expect(teks.status).toBe(400);
    expect(teks.body).toEqual({ error: MSG.BODY_INVALID });
    const form = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).type("form").send({ ukuran: "S", jumlah: 1 }));
    expect(form.status).toBe(400);
    expect(form.body).toEqual({ error: MSG.BODY_INVALID });
    expect(db.pesanan).toHaveLength(0);
  });

  it("route 6 pesan: __proto__ / constructor lewat JSON mentah tidak mengubah apa pun dan tidak mencemari prototype", async () => {
    const m = barang({ batasPesan: JAUH });
    const res = await rawJson(
      asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`)),
      '{"__proto__":{"playerId":8,"status":"selesai","hargaSatuan":1,"jumlah":20},' +
        '"constructor":{"prototype":{"isAdmin":true,"playerId":8}},"ukuran":"S","jumlah":1}',
    );
    expect(res.status).toBe(201);
    expect(db.pesanan).toHaveLength(1);
    expect(db.pesanan[0]).toMatchObject({ playerId: 7, status: "dipesan", jumlah: 1, hargaSatuan: 150000, totalHarga: 150000 });
    expect({}.playerId).toBeUndefined();
    expect({}.isAdmin).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("status");
  });

  it("route 3 buat: __proto__.aktif tidak menerbitkan barang; nilai skalar salah tipe -> 400", async () => {
    const ok = await rawJson(
      asAdmin(request(app).post("/api/merchandise")),
      '{"__proto__":{"aktif":true,"dibuatOleh":99},"nama":"Kaos Dummy","harga":1000,"ukuran":["M"],"batasPesan":"2999-01-01"}',
    );
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ aktif: false, dibuatOleh: 1 });
    expect({}.aktif).toBeUndefined();

    const dasar = { nama: "Kaos Dummy", harga: 1000, ukuran: ["M"], batasPesan: "2999-01-01" };
    const salah = [
      [{ ...dasar, nama: ["Kaos"] }, MSG_K.NAMA_INVALID],
      [{ ...dasar, nama: { nama: "Kaos" } }, MSG_K.NAMA_INVALID],
      [{ ...dasar, nama: 12345 }, MSG_K.NAMA_INVALID],
      [{ ...dasar, harga: "1e6" }, MSG_K.HARGA_INVALID],
      [{ ...dasar, harga: {} }, MSG_K.HARGA_INVALID],
      [{ ...dasar, harga: [1000] }, MSG_K.HARGA_INVALID],
      [{ ...dasar, ukuran: "M" }, MSG_K.UKURAN_INVALID],
      [{ ...dasar, ukuran: { 0: "M", length: 1 } }, MSG_K.UKURAN_INVALID],
      [{ ...dasar, ukuran: [["M"]] }, MSG_K.UKURAN_INVALID],
      [{ ...dasar, batasPesan: 32503680000000 }, MSG_K.BATAS_PESAN_INVALID],
      [{ ...dasar, batasPesan: { $gt: "2026" } }, MSG_K.BATAS_PESAN_INVALID],
      [{ ...dasar, aktif: "true" }, MSG_K.AKTIF_INVALID],
      [{ ...dasar, aktif: 1 }, MSG_K.AKTIF_INVALID],
      [{ ...dasar, fotoUrl: ["https://img.example.com/a.png"] }, MSG_K.FOTO_URL_INVALID],
    ];
    for (const [body, pesan] of salah) {
      const res = await asAdmin(request(app).post("/api/merchandise").send(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body).toEqual({ error: pesan });
    }
    expect(db.merchandise).toHaveLength(1);
  });

  it("route 4 ubah: kunci hanya di __proto__ / constructor -> 400 Nothing to update, barang tidak berubah", async () => {
    const m = barang({ aktif: false, harga: 5000 });
    for (const teks of ['{"__proto__":{"harga":1,"aktif":true}}', '{"constructor":{"prototype":{"aktif":true}}}']) {
      const res = await rawJson(asAdmin(request(app).put(`/api/merchandise/${m.id}`)), teks);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: MSG_K.BODY_EMPTY });
    }
    expect(db.merchandise[0]).toMatchObject({ aktif: false, harga: 5000 });
    expect(opsData()).toEqual([]);
  });

  it("route 10 ubah pesanan: bentuk salah -> 400, pesanan tidak berubah", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    const salah = [
      [[{ status: "dibayar", dari: "dipesan" }], MSG.BODY_INVALID],
      [{ status: ["dibayar"], dari: "dipesan" }, MSG.STATUS_INVALID],
      [{ status: "DIBAYAR", dari: "dipesan" }, MSG.STATUS_INVALID],
      [{ status: " dibayar", dari: "dipesan" }, MSG.STATUS_INVALID],
      [{ status: "dibayar", dari: { $ne: "x" } }, MSG.DARI_INVALID],
      [{ status: "dibayar", dari: null }, MSG.DARI_INVALID],
      [{ catatanAdmin: { teks: "x" } }, MSG.CATATAN_INVALID],
      [{ catatanAdmin: ["x"] }, MSG.CATATAN_INVALID],
      [{ catatanAdmin: 5 }, MSG.CATATAN_INVALID],
    ];
    for (const [body, pesan] of salah) {
      const res = await asAdmin(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body).toEqual({ error: pesan });
    }
    expect(db.pesanan[0]).toMatchObject({ status: "dipesan", catatanAdmin: null, statusDiubahPada: null });
    expect(opsData()).toEqual([]);
  });

  it("route 11 massal: pesananIds bukan daftar id yang sah -> 400 sebelum query", async () => {
    const m = barang();
    pesananAda(m.id);
    const dasar = { dari: "dipesan", ke: "dibayar" };
    const salah = [
      [{ ...dasar, pesananIds: "1" }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: { 0: 1, length: 1 } }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [[1]] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [true] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [null] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [1.5] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [-1] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [0] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [2147483648] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: ["1e3"] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [" 1"] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [{ id: 1 }] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [] }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: Array.from({ length: 501 }, (_, i) => i + 1) }, MSG.IDS_INVALID],
      [{ ...dasar, pesananIds: [1, "1"] }, MSG.IDS_DUPLICATE],
      [{ ...dasar, pesananIds: [1, "01"] }, MSG.IDS_DUPLICATE],
      [{ pesananIds: [1], dari: ["dipesan"], ke: "dibayar" }, MSG.DARI_INVALID],
      [{ pesananIds: [1], dari: "dipesan", ke: { toString: "dibayar" } }, MSG.KE_INVALID],
    ];
    for (const [body, pesan] of salah) {
      const res = await asAdmin(request(app).post(`/api/merchandise/${m.id}/pesanan/status`).send(body));
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(res.body).toEqual({ error: pesan });
    }
    expect(db.pesanan[0].status).toBe("dipesan");
    expect(opsData()).toEqual([]);
  });

  it("body > 100 KB -> 413 { error } tetap, tanpa query data", async () => {
    const m = barang({ batasPesan: JAUH });
    const res = await asMember(
      request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1, keterangan: "a".repeat(200 * 1024) }),
    );
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: "Request body too large." });
    expect(opsData()).toEqual([]);
  });

  it("JSON bersarang sangat dalam di posisi skalar -> 400 (bukan 500), tanpa query data", async () => {
    const m = barang({ batasPesan: JAUH });
    const dalam = "[".repeat(40000) + "]".repeat(40000);
    const res = await rawJson(asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`)), `{"ukuran":"M","jumlah":1,"keterangan":${dalam}}`);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body)).toEqual(["error"]);
    expect(opsData()).toEqual([]);
  });

  it("route 11 massal: angka JSON 1e3 adalah id 1000 yang sah (tidak ada -> 409, bukan 400)", async () => {
    const m = barang();
    const res = await rawJson(
      asAdmin(request(app).post(`/api/merchandise/${m.id}/pesanan/status`)),
      '{"pesananIds":[1e3],"dari":"dipesan","ke":"dibayar"}',
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toBe(MSG.MASSAL_TIDAK_COCOK(1, 1));
  });
});

// ===========================================================================
// 2. Query param ganda / kurung
// ===========================================================================
describe("query param (HTTP)", () => {
  beforeEach(() => {
    barang({ nama: "Barang Buka", batasPesan: JAUH });
    barang({ nama: "Barang Tutup", batasPesan: new Date("2001-01-01T00:00:00Z") });
    barang({ nama: "Barang Draft", aktif: false, batasPesan: JAUH });
  });
  const nama = (res) => res.body.data.map((b) => b.nama).sort();

  it("?status[]=buka dan ?status[x]=buka diabaikan (parser query 'simple'): tanpa filter, barang nonaktif tetap tersembunyi", async () => {
    for (const q of ["status[]=buka", "status[x]=buka", "status%5B%5D=tutup"]) {
      const res = await asMember(request(app).get(`/api/merchandise?${q}`));
      expect(res.status, q).toBe(200);
      expect(nama(res)).toEqual(["Barang Buka", "Barang Tutup"]);
    }
  });

  it("?status ganda / huruf besar / tak dikenal -> 400; spasi di tepi diterima", async () => {
    for (const q of ["status=buka&status=buka", "status=BUKA", "status=semua", "status=buka,tutup"]) {
      const res = await asMember(request(app).get(`/api/merchandise?${q}`));
      expect(res.status, q).toBe(400);
      expect(res.body).toEqual({ error: MSG_K.STATUS_FILTER_INVALID });
    }
    const spasi = await asMember(request(app).get("/api/merchandise?status=%20buka%20"));
    expect(spasi.status).toBe(200);
    expect(nama(spasi)).toEqual(["Barang Buka"]);
  });

  it("member ?status=tutup tidak pernah memuat barang nonaktif", async () => {
    const res = await asMember(request(app).get("/api/merchandise?status=tutup"));
    expect(res.status).toBe(200);
    expect(nama(res)).toEqual(["Barang Tutup"]);
    cekTanpaKolomAdmin(res.body);
  });

  it("route 9 admin: ?status[]= diabaikan, ?status ganda / tak dikenal -> 400", async () => {
    pesananAda(1, { status: "dibayar" });
    pesananAda(1, { status: "dipesan" });
    const kurung = await asAdmin(request(app).get("/api/merchandise/1/pesanan?status[]=dibayar"));
    expect(kurung.status).toBe(200);
    expect(kurung.body.data).toHaveLength(2);
    for (const q of ["status=dibayar&status=dipesan", "status=Dibayar", "status=lunas"]) {
      const res = await asAdmin(request(app).get(`/api/merchandise/1/pesanan?${q}`));
      expect(res.status, q).toBe(400);
      expect(res.body).toEqual({ error: MSG.STATUS_INVALID });
    }
  });
});

// ===========================================================================
// 3. Id aneh di URL
// ===========================================================================
describe("id aneh di URL (HTTP)", () => {
  // Percent-encoded where needed: space, Arabic-Indic 1, full-width 1, NUL, slash.
  const ID_ANEH = ["0", "-1", "+1", "1.5", "1e3", "0x1", "2147483648", "99999999999999999999", "%201", "1%20", "%20", "%D9%A1", "%EF%BC%91", "1%00", "1%2F2", "abc"];

  const ROUTES = (x) => [
    ["member GET detail", asMember, "get", `/api/merchandise/${x}`, undefined, MSG_K.NOT_FOUND],
    ["member POST pesan", asMember, "post", `/api/merchandise/${x}/pesanan`, { ukuran: "M", jumlah: 1 }, MSG_K.NOT_FOUND],
    ["member POST batal", asMember, "post", `/api/me/pesanan-merchandise/${x}/batal`, undefined, MSG.ORDER_NOT_FOUND],
    ["admin GET detail", asAdmin, "get", `/api/merchandise/${x}`, undefined, MSG_K.NOT_FOUND],
    ["admin PUT barang", asAdmin, "put", `/api/merchandise/${x}`, { nama: "Kaos Baru" }, MSG_K.NOT_FOUND],
    ["admin DELETE barang", asAdmin, "delete", `/api/merchandise/${x}`, undefined, MSG_K.NOT_FOUND],
    ["admin GET pesanan", asAdmin, "get", `/api/merchandise/${x}/pesanan`, undefined, MSG_K.NOT_FOUND],
    ["admin GET rekap", asAdmin, "get", `/api/merchandise/${x}/rekap`, undefined, MSG_K.NOT_FOUND],
    ["admin POST massal", asAdmin, "post", `/api/merchandise/${x}/pesanan/status`, { pesananIds: [1], dari: "dipesan", ke: "dibayar" }, MSG_K.NOT_FOUND],
    ["admin PUT pesanan (id barang aneh)", asAdmin, "put", `/api/merchandise/${x}/pesanan/1`, { status: "dibayar", dari: "dipesan" }, MSG_K.NOT_FOUND],
    ["admin PUT pesanan (id pesanan aneh)", asAdmin, "put", `/api/merchandise/1/pesanan/${x}`, { status: "dibayar", dari: "dipesan" }, MSG.ORDER_NOT_FOUND],
  ];
  const kasus = ID_ANEH.flatMap((x) => ROUTES(x).map((r) => [x, ...r]));

  it.each(kasus)("id %s, %s -> 404 tanpa query data, tanpa perubahan", async (_x, _l, asUser, method, path, body, pesan) => {
    barang();
    pesananAda(1);
    let r = asUser(request(app)[method](path));
    if (body !== undefined) r = r.send(body);
    const res = await r;
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: pesan });
    expect(opsData()).toEqual([]);
    expect(db.merchandise).toHaveLength(1);
    expect(db.pesanan[0]).toMatchObject({ status: "dipesan", playerId: 7 });
  });

  it("id dengan escape persen rusak -> 400 Invalid request data. (handler global), tanpa query data", async () => {
    barang();
    for (const path of ["/api/merchandise/%E0%A4%A", "/api/me/pesanan-merchandise/%E0%A4%A/batal"]) {
      const asUser = path.startsWith("/api/me") ? asMember : asAdmin;
      const res = await asUser(path.includes("batal") ? request(app).post(path) : request(app).get(path));
      expect(res.status, path).toBe(400);
      expect(res.body).toEqual({ error: "Invalid request data." });
    }
    expect(opsData()).toEqual([]);
  });

  it("id dalam rentang INT4 tapi tidak ada (2147483647) -> 404 setelah satu lookup, tanpa tulis", async () => {
    const res = await asAdmin(request(app).put("/api/merchandise/2147483647").send({ nama: "Kaos Baru" }));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG_K.NOT_FOUND });
    expect(opsData().map((o) => o.op)).not.toContain("merchandise.update");
  });

  it("karakterisasi: '01' dan '007' dibaca sebagai id 1 / 7 (alias kanonik, bukan sumber lain)", async () => {
    const m = barang({ batasPesan: JAUH });
    const p = pesananAda(m.id);
    const detail = await asMember(request(app).get("/api/merchandise/01"));
    expect(detail.status).toBe(200);
    expect(detail.body.data.id).toBe(1);
    const batal = await asMember(request(app).post(`/api/me/pesanan-merchandise/00${p.id}/batal`));
    expect(batal.status).toBe(200);
    expect(batal.body.data.id).toBe(p.id);
  });
});

// ===========================================================================
// 4. Header / sesi
// ===========================================================================
describe("header tanpa token / mustChangePassword (HTTP)", () => {
  it("tanpa token atau Bearer kosong -> 401, tidak ada pesanan dibuat", async () => {
    const m = barang({ batasPesan: JAUH });
    for (const auth of [undefined, "Bearer", "Bearer ", "Basic abc", `bearer ${token(USERS[1])} extra`]) {
      let r = request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1 });
      if (auth !== undefined) r = r.set("Authorization", auth);
      const res = await r;
      expect(res.status, String(auth)).toBe(401);
    }
    expect(db.pesanan).toHaveLength(0);
    expect(opsData()).toEqual([]);
  });

  it("mustChangePassword: pesan, pesanan saya dan batal -> 403 MUST_CHANGE_PASSWORD, tanpa query data", async () => {
    const m = barang({ batasPesan: JAUH });
    const p = pesananAda(m.id, { playerId: 9 });
    const hasil = [
      await asWajibGanti(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1 })),
      await asWajibGanti(request(app).get("/api/me/pesanan-merchandise")),
      await asWajibGanti(request(app).post(`/api/me/pesanan-merchandise/${p.id}/batal`)),
      await asWajibGanti(request(app).get("/api/merchandise")),
    ];
    for (const res of hasil) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
    }
    expect(db.pesanan).toHaveLength(1);
    expect(db.pesanan[0].status).toBe("dipesan");
    expect(opsData()).toEqual([]);
  });
});

// ===========================================================================
// 5. IDOR
// ===========================================================================
describe("IDOR", () => {
  it("member membatalkan pesanan orang lain: 404 identik dengan id tak ada, apa pun status / batasnya (tidak bocor lewat 409)", async () => {
    const buka = barang({ batasPesan: JAUH });
    const tutup = barang({ batasPesan: new Date("2001-01-01T00:00:00Z") });
    const nonaktif = barang({ batasPesan: JAUH, aktif: false });
    const milikLain = [
      pesananAda(buka.id, { playerId: 8, status: "dipesan" }),
      pesananAda(buka.id, { playerId: 8, status: "dibayar" }),
      pesananAda(buka.id, { playerId: 8, status: "dibatalkan" }),
      pesananAda(tutup.id, { playerId: 8, status: "dipesan" }),
      pesananAda(nonaktif.id, { playerId: 8, status: "dipesan" }),
    ];
    const tidakAda = await asMember(request(app).post("/api/me/pesanan-merchandise/999/batal"));
    for (const p of milikLain) {
      const res = await asMember(request(app).post(`/api/me/pesanan-merchandise/${p.id}/batal`));
      expect(res.status).toBe(404);
      expect(res.body).toEqual(tidakAda.body);
    }
    expect(db.pesanan.map((p) => p.status)).toEqual(["dipesan", "dibayar", "dibatalkan", "dipesan", "dipesan"]);
    // ownership is checked before the lock / transaction
    expect(log.some((l) => l.op === "lock")).toBe(false);
  });

  it("member tidak bisa mengubah barang atau harga lewat route admin (403), data tetap", async () => {
    const m = barang({ harga: 150000 });
    const p = pesananAda(m.id);
    const res = [
      await asMember(request(app).put(`/api/merchandise/${m.id}`).send({ harga: 1, aktif: true })),
      await asMember(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send({ catatanAdmin: "x" })),
      await asMember(request(app).post("/api/merchandise").send({ nama: "X", harga: 1, ukuran: [], batasPesan: "2999-01-01" })),
    ];
    for (const r of res) expect(r.status).toBe(403);
    expect(db.merchandise).toHaveLength(1);
    expect(db.merchandise[0].harga).toBe(150000);
    expect(db.pesanan[0].catatanAdmin).toBeNull();
    expect(opsData()).toEqual([]);
  });

  it("route 10: pesanan milik barang lain lewat URL barang ini -> 404 (status dan catatan saja), pesanan tidak berubah", async () => {
    const a = barang();
    const b = barang();
    const pA = pesananAda(a.id);
    for (const body of [{ status: "dibayar", dari: "dipesan" }, { catatanAdmin: "RAHASIA ADMIN" }, { catatanAdmin: null }]) {
      const res = await asAdmin(request(app).put(`/api/merchandise/${b.id}/pesanan/${pA.id}`).send(body));
      expect(res.status, JSON.stringify(body)).toBe(404);
      expect(res.body).toEqual({ error: MSG.ORDER_NOT_FOUND });
    }
    expect(db.pesanan[0]).toMatchObject({ merchandiseId: a.id, status: "dipesan", catatanAdmin: null, statusDiubahOleh: null });
  });

  it("route 11: satu id milik barang lain di massal -> 409, tidak ada pesanan (barang mana pun) yang berubah", async () => {
    const a = barang();
    const b = barang();
    const pA1 = pesananAda(a.id);
    const pA2 = pesananAda(a.id);
    const pB = pesananAda(b.id);
    const res = await asAdmin(
      request(app).post(`/api/merchandise/${a.id}/pesanan/status`).send({ pesananIds: [pA1.id, pB.id, pA2.id], dari: "dipesan", ke: "dibayar" }),
    );
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: MSG.MASSAL_TIDAK_COCOK(1, 3) });
    expect(db.pesanan.map((p) => p.status)).toEqual(["dipesan", "dipesan", "dipesan"]);
    expect(db.pesanan.every((p) => p.statusDiubahOleh === null)).toBe(true);
  });

  it("route 11: massal hanya berisi id barang lain -> 409, barang lain tidak tersentuh", async () => {
    const a = barang();
    const b = barang();
    const pB = pesananAda(b.id);
    const res = await asAdmin(
      request(app).post(`/api/merchandise/${a.id}/pesanan/status`).send({ pesananIds: [pB.id], dari: "dipesan", ke: "dibayar" }),
    );
    expect(res.status).toBe(409);
    expect(db.pesanan[0].status).toBe("dipesan");
  });

  it("route 9 dan 12: daftar dan rekap barang A tidak memuat pesanan barang B", async () => {
    const a = barang();
    const b = barang();
    pesananAda(a.id, { keterangan: "MILIK A" });
    pesananAda(b.id, { keterangan: "MILIK B", playerId: 8 });
    const daftar = await asAdmin(request(app).get(`/api/merchandise/${a.id}/pesanan`));
    const rekap = await asAdmin(request(app).get(`/api/merchandise/${a.id}/rekap`));
    for (const res of [daftar, rekap]) {
      expect(res.status).toBe(200);
      const teks = JSON.stringify(res.body);
      expect(teks).toContain("MILIK A");
      expect(teks).not.toContain("MILIK B");
      expect(teks).not.toContain("080000000008");
    }
  });
});

// ===========================================================================
// 6. Mass assignment
// ===========================================================================
describe("mass assignment", () => {
  it("route 6 pesan: playerId, harga, hargaSatuan, totalHarga, status, catatanAdmin, dibuatOleh, merchandiseId, id dari body diabaikan", async () => {
    const mahal = barang({ batasPesan: JAUH, harga: 250000 });
    const murah = barang({ batasPesan: JAUH, harga: 1 });
    const res = await asMember(
      request(app)
        .post(`/api/merchandise/${mahal.id}/pesanan`)
        .send({
          ukuran: "L",
          jumlah: 2,
          playerId: 8,
          harga: 1,
          hargaSatuan: 1,
          totalHarga: 1,
          status: "selesai",
          catatanAdmin: "lunas",
          dibuatOleh: 1,
          statusDiubahOleh: 1,
          statusDiubahPada: "2026-01-01",
          merchandiseId: murah.id,
          id: 999,
          createdAt: "2000-01-01T00:00:00Z",
        }),
    );
    expect(res.status).toBe(201);
    expect(db.pesanan).toHaveLength(1);
    expect(db.pesanan[0]).toMatchObject({
      id: 1,
      merchandiseId: mahal.id,
      playerId: 7,
      ukuran: "L",
      jumlah: 2,
      hargaSatuan: 250000,
      totalHarga: 500000,
      status: "dipesan",
      catatanAdmin: null,
      dibuatOleh: 2,
      statusDiubahOleh: null,
      statusDiubahPada: null,
    });
    expect(res.body.data).toMatchObject({ id: 1, merchandiseId: mahal.id, hargaSatuan: 250000, totalHarga: 500000, status: "dipesan" });
  });

  it("route 10: admin tidak bisa mengubah harga / jumlah / ukuran / pemilik / barang pesanan; hanya catatanAdmin yang tersimpan", async () => {
    const a = barang();
    const b = barang();
    const p = pesananAda(a.id, { jumlah: 2, hargaSatuan: 150000, totalHarga: 300000, ukuran: "M" });
    const res = await asAdmin(
      request(app)
        .put(`/api/merchandise/${a.id}/pesanan/${p.id}`)
        .send({
          catatanAdmin: "sudah transfer",
          hargaSatuan: 1,
          totalHarga: 1,
          harga: 1,
          jumlah: 20,
          ukuran: "XL",
          playerId: 8,
          merchandiseId: b.id,
          dibuatOleh: 99,
          statusDiubahOleh: 99,
          id: 50,
        }),
    );
    expect(res.status).toBe(200);
    expect(db.pesanan[0]).toMatchObject({
      id: p.id,
      merchandiseId: a.id,
      playerId: 7,
      ukuran: "M",
      jumlah: 2,
      hargaSatuan: 150000,
      totalHarga: 300000,
      dibuatOleh: 2,
      status: "dipesan",
      statusDiubahOleh: null,
      catatanAdmin: "sudah transfer",
    });
  });

  it("route 10: body hanya berisi kolom harga -> 400 Nothing to update, pesanan tetap", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    const res = await asAdmin(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send({ hargaSatuan: 1, totalHarga: 1 }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.BODY_EMPTY });
    expect(db.pesanan[0]).toMatchObject({ hargaSatuan: 150000, totalHarga: 150000 });
    expect(opsData()).toEqual([]);
  });

  it("route 11: kolom tambahan di body massal (data, hargaSatuan, catatanAdmin) diabaikan", async () => {
    const m = barang();
    pesananAda(m.id);
    const res = await asAdmin(
      request(app)
        .post(`/api/merchandise/${m.id}/pesanan/status`)
        .send({ pesananIds: [1], dari: "dipesan", ke: "dibayar", data: { hargaSatuan: 1 }, hargaSatuan: 1, catatanAdmin: "x", statusDiubahOleh: 99 }),
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ diubah: 1 });
    expect(db.pesanan[0]).toMatchObject({ status: "dibayar", hargaSatuan: 150000, catatanAdmin: null, statusDiubahOleh: 1 });
  });

  it("route 8 batal: body { status: 'selesai' } diabaikan, hasilnya tetap dibatalkan", async () => {
    const m = barang({ batasPesan: JAUH });
    const p = pesananAda(m.id);
    const res = await asMember(request(app).post(`/api/me/pesanan-merchandise/${p.id}/batal`).send({ status: "selesai", playerId: 8 }));
    expect(res.status).toBe(200);
    expect(db.pesanan[0]).toMatchObject({ status: "dibatalkan", playerId: 7, statusDiubahOleh: 2 });
  });

  it("route 4 ubah barang: dibuatOleh / id / createdAt di body diabaikan", async () => {
    const m = barang({ dibuatOleh: 1 });
    const res = await asAdmin(
      request(app).put(`/api/merchandise/${m.id}`).send({ nama: "Kaos Baru", dibuatOleh: 99, id: 42, createdAt: "2000-01-01T00:00:00Z" }),
    );
    expect(res.status).toBe(200);
    expect(db.merchandise[0]).toMatchObject({ id: m.id, nama: "Kaos Baru", dibuatOleh: 1 });
    const update = log.find((l) => l.op === "merchandise.update");
    expect(Object.keys(update.args.data)).toEqual(["nama"]);
  });
});

// ===========================================================================
// 7. Balapan / urutan (simulasi: pihak lain "commit" tepat sebelum baris dibaca)
// ===========================================================================
describe("balapan / urutan", () => {
  it("member batal vs admin set dibayar (admin commit setelah cek kepemilikan) -> 409, status tetap dibayar", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    sisipkanSesudah(models.pesananMerchandise.findFirst, () => {
      Object.assign(db.pesanan[0], { status: "dibayar", statusDiubahOleh: 1 });
    });
    await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), DEPS), 409, MSG.CANCEL_STATUS);
    expect(db.pesanan[0]).toMatchObject({ status: "dibayar", statusDiubahOleh: 1 });
  });

  it("member batal vs admin set dibayar (admin commit di antara baca ulang dan update) -> 409 STATUS_CHANGED", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    sisipkanSebelum(models.pesananMerchandise.updateMany, () => {
      db.pesanan[0].status = "dibayar";
    });
    await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), DEPS), 409, MSG.STATUS_CHANGED);
    expect(db.pesanan[0].status).not.toBe("dibatalkan");
  });

  it("admin set dibayar setelah member batal (dari lama 'dipesan') -> 409, tetap dibatalkan", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    await svc.batalOlehMember(MEMBER, String(p.id), DEPS);
    await expectStatus(
      svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibayar", dari: "dipesan" }, DEPS),
      409,
      MSG.STATUS_CHANGED,
    );
    expect(db.pesanan[0]).toMatchObject({ status: "dibatalkan", statusDiubahOleh: 2 });
  });

  it("pesan vs admin menutup batas (admin commit sebelum kunci dilepas ke pemesan) -> 409 CLOSED, tidak ada pesanan", async () => {
    barang();
    sisipkanSebelum(models.merchandise.findUnique, () => {
      db.merchandise[0].batasPesan = new Date(NOW.getTime());
    });
    await expectStatus(svc.pesan(MEMBER, "1", { ukuran: "M", jumlah: 1 }, DEPS), 409, MSG.CLOSED);
    expect(db.pesanan).toHaveLength(0);
  });

  it("pesan vs admin menonaktifkan barang -> 404, tidak ada pesanan", async () => {
    barang();
    sisipkanSebelum(models.merchandise.findUnique, () => {
      db.merchandise[0].aktif = false;
    });
    await expectStatus(svc.pesan(MEMBER, "1", { ukuran: "M", jumlah: 1 }, DEPS), 404, MSG.MERCHANDISE_NOT_FOUND);
    expect(db.pesanan).toHaveLength(0);
  });

  it("pesan vs admin menghapus ukuran XL -> 400 UKURAN_INVALID; ukuran lain tetap bisa", async () => {
    barang();
    sisipkanSebelum(models.merchandise.findUnique, () => {
      db.merchandise[0].ukuran = ["S", "M", "L"];
    });
    await expectStatus(svc.pesan(MEMBER, "1", { ukuran: "XL", jumlah: 1 }, DEPS), 400, MSG.UKURAN_INVALID);
    expect(db.pesanan).toHaveLength(0);
    await svc.pesan(MEMBER, "1", { ukuran: "l", jumlah: 1 }, DEPS);
    expect(db.pesanan[0].ukuran).toBe("L");
  });

  it("pesan vs admin mengubah harga -> harga snapshot dari baris yang dikunci (harga baru)", async () => {
    barang({ harga: 150000 });
    sisipkanSebelum(models.merchandise.findUnique, () => {
      db.merchandise[0].harga = 175000;
    });
    const hasil = await svc.pesan(MEMBER, "1", { ukuran: "M", jumlah: 3 }, DEPS);
    expect(hasil).toMatchObject({ hargaSatuan: 175000, totalHarga: 525000 });
  });

  it("admin menghapus ukuran setelah pesanan masuk -> 409 K9 (pesanan menang karena kunci yang sama)", async () => {
    barang();
    await svc.pesan(MEMBER, "1", { ukuran: "xl", jumlah: 1 }, DEPS);
    await expectStatus(katalog.ubahMerchandise(ADMIN, "1", { ukuran: ["S", "M", "L"] }, DEPS), 409, MSG_K.UKURAN_DIPAKAI);
    expect(db.merchandise[0].ukuran).toEqual(["S", "M", "L", "XL"]);
  });

  it("batal vs admin menutup batas saat menunggu kunci -> 409 CLOSED, tetap dipesan", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    sisipkanSebelum(models.merchandise.findUnique, () => {
      db.merchandise[0].batasPesan = new Date(NOW.getTime() - 1);
    });
    await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), DEPS), 409, MSG.CLOSED);
    expect(db.pesanan[0].status).toBe("dipesan");
  });

  it("massal: satu id dibatalkan member tepat sebelum update -> 409, tidak ada yang menjadi dibayar", async () => {
    const m = barang();
    pesananAda(m.id);
    pesananAda(m.id, { playerId: 8 });
    pesananAda(m.id);
    sisipkanSebelum(models.pesananMerchandise.updateMany, () => {
      db.pesanan[1].status = "dibatalkan";
    });
    await expectStatus(
      svc.ubahStatusMassal(ADMIN, String(m.id), { pesananIds: [1, 2, 3], dari: "dipesan", ke: "dibayar" }, DEPS),
      409,
      MSG.MASSAL_TIDAK_COCOK(1, 3),
    );
    expect(db.pesanan.some((p) => p.status === "dibayar")).toBe(false);
    expect(db.pesanan.every((p) => p.statusDiubahOleh === null)).toBe(true);
    expect(log.some((l) => l.op === "rollback")).toBe(true);
  });

  it("massal dikirim dua kali (klik ganda): yang kedua 409, tidak ada perubahan ganda", async () => {
    const m = barang();
    pesananAda(m.id);
    pesananAda(m.id);
    const body = { pesananIds: [1, 2], dari: "dipesan", ke: "dibayar" };
    expect(await svc.ubahStatusMassal(ADMIN, String(m.id), body, DEPS)).toEqual({ diubah: 2 });
    await expectStatus(svc.ubahStatusMassal(ADMIN, String(m.id), body, DEPS), 409, MSG.MASSAL_TIDAK_COCOK(2, 2));
    expect(db.pesanan.map((p) => p.status)).toEqual(["dibayar", "dibayar"]);
  });
});

// ===========================================================================
// 8. Batas waktu tepat + WIB
// ===========================================================================
describe("batas waktu tepat dan WIB", () => {
  it("batal: 1 ms sebelum batas berhasil, tepat di batas 409", async () => {
    const m = barang();
    const p1 = pesananAda(m.id);
    const p2 = pesananAda(m.id);
    await expectStatus(
      svc.batalOlehMember(MEMBER, String(p1.id), { prisma: fake.prisma, now: new Date(BATAS.getTime()) }),
      409,
      MSG.CLOSED,
    );
    const ok = await svc.batalOlehMember(MEMBER, String(p2.id), { prisma: fake.prisma, now: new Date(BATAS.getTime() - 1) });
    expect(ok.status).toBe("dibatalkan");
    expect(ok.bisaDibatalkan).toBe(false);
    expect(db.pesanan[0].status).toBe("dipesan");
  });

  it("pesananSaya: bisaDibatalkan berubah tepat di milidetik batas", async () => {
    const m = barang();
    pesananAda(m.id);
    const sebelum = await svc.pesananSaya(MEMBER, { prisma: fake.prisma, now: new Date(BATAS.getTime() - 1) });
    const tepat = await svc.pesananSaya(MEMBER, { prisma: fake.prisma, now: new Date(BATAS.getTime()) });
    expect(sebelum[0].bisaDibatalkan).toBe(true);
    expect(tepat[0].bisaDibatalkan).toBe(false);
  });

  it("katalog: dibuka, filter buka dan tutup konsisten tepat di batas (tanpa celah atau tumpang tindih)", async () => {
    barang();
    for (const [now, dibuka] of [
      [new Date(BATAS.getTime() - 1), true],
      [new Date(BATAS.getTime()), false],
    ]) {
      const deps = { prisma: fake.prisma, now };
      const semua = await katalog.daftarMerchandise(MEMBER, {}, deps);
      const buka = await katalog.daftarMerchandise(MEMBER, { status: "buka" }, deps);
      const tutup = await katalog.daftarMerchandise(MEMBER, { status: "tutup" }, deps);
      expect(semua[0].dibuka).toBe(dibuka);
      expect(buka.length).toBe(dibuka ? 1 : 0);
      expect(tutup.length).toBe(dibuka ? 0 : 1);
    }
  });

  it.each([
    ["2026-12-31T23:59:59.999", "2026-12-31T16:59:59.999Z"],
    ["2026-12-31 23:59:59.999", "2026-12-31T16:59:59.999Z"],
    ["2026-12-31T23:59:59.999+07:00", "2026-12-31T16:59:59.999Z"],
    ["2026-12-31T23:59:59.999+0700", "2026-12-31T16:59:59.999Z"],
    ["2026-12-31T23:59:59.999Z", "2026-12-31T23:59:59.999Z"],
    ["2027-01-01T00:00", "2026-12-31T17:00:00.000Z"],
    ["2026-12-31", "2026-12-30T17:00:00.000Z"],
  ])("batasPesan %s disimpan sebagai %s", async (masukan, utc) => {
    const hasil = await katalog.buatMerchandise(ADMIN, { nama: "Kaos Dummy", harga: 1000, ukuran: [], batasPesan: masukan, aktif: true }, DEPS);
    expect(new Date(hasil.batasPesan).toISOString()).toBe(utc);
  });

  it("batasPesan tanpa offset = WIB: pesan berhasil 1 ms sebelum 23:59:59.999 WIB, ditolak tepat di batas", async () => {
    const b = await katalog.buatMerchandise(
      ADMIN,
      { nama: "Kaos Dummy", harga: 1000, ukuran: [], batasPesan: "2026-12-31T23:59:59.999", aktif: true },
      DEPS,
    );
    const batas = new Date("2026-12-31T16:59:59.999Z").getTime();
    const ok = await svc.pesan(MEMBER, String(b.id), { jumlah: 1 }, { prisma: fake.prisma, now: new Date(batas - 1) });
    expect(ok.status).toBe("dipesan");
    await expectStatus(svc.pesan(MEMBER, String(b.id), { jumlah: 1 }, { prisma: fake.prisma, now: new Date(batas) }), 409, MSG.CLOSED);
    // 23:00 UTC on Dec 31 is already Jan 1 WIB: closed
    await expectStatus(
      svc.pesan(MEMBER, String(b.id), { jumlah: 1 }, { prisma: fake.prisma, now: new Date("2026-12-31T23:00:00Z") }),
      409,
      MSG.CLOSED,
    );
    expect(db.pesanan).toHaveLength(1);
  });

  // S3: the clock is read AFTER lockMerchandise. A fake clock jumps forward
  // while the row lock is awaited (the request arrives 1 ms before batasPesan,
  // the lock is granted 1 s after it) -> 409, nothing written.
  it("pesan: tiba 1 ms sebelum batas, kunci didapat setelah batas -> 409 CLOSED, tidak ada pesanan", async () => {
    barang({ ukuran: [] });
    let jam = BATAS.getTime() - 1;
    const deps = { prisma: fake.prisma, now: () => new Date(jam) };
    sisipkanSebelum(models.merchandise.findUnique, () => {
      jam = BATAS.getTime() + 1000;
    });
    await expectStatus(svc.pesan(MEMBER, "1", { jumlah: 1 }, deps), 409, MSG.CLOSED);
    expect(db.pesanan).toHaveLength(0);
  });

  it("batal: tiba 1 ms sebelum batas, kunci didapat setelah batas -> 409 CLOSED, tetap dipesan", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    let jam = BATAS.getTime() - 1;
    const deps = { prisma: fake.prisma, now: () => new Date(jam) };
    sisipkanSebelum(models.merchandise.findUnique, () => {
      jam = BATAS.getTime() + 1000;
    });
    await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), deps), 409, MSG.CLOSED);
    expect(db.pesanan[0]).toMatchObject({ status: "dipesan", statusDiubahPada: null, statusDiubahOleh: null });
  });

  it("pesan: jam dibaca tepat sekali, setelah kunci; respons memakai waktu yang sama", async () => {
    barang({ ukuran: [] });
    const urutan = [];
    let jam = BATAS.getTime() - 2000;
    const now = vi.fn(() => {
      urutan.push("now");
      return new Date(jam);
    });
    sisipkanSebelum(models.merchandise.findUnique, () => {
      urutan.push("lock");
      jam = BATAS.getTime() - 1; // still open after the wait
    });
    const hasil = await svc.pesan(MEMBER, "1", { jumlah: 1 }, { prisma: fake.prisma, now });
    expect(hasil.status).toBe("dipesan");
    expect(hasil.bisaDibatalkan).toBe(true);
    expect(urutan).toEqual(["lock", "now"]);
    expect(now).toHaveBeenCalledTimes(1);
  });

  it("batal: jam dibaca tepat sekali, setelah kunci; statusDiubahPada = waktu setelah kunci", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    const urutan = [];
    let jam = BATAS.getTime() - 2000;
    const now = vi.fn(() => {
      urutan.push("now");
      return new Date(jam);
    });
    sisipkanSebelum(models.merchandise.findUnique, () => {
      urutan.push("lock");
      jam = BATAS.getTime() - 1;
    });
    const hasil = await svc.batalOlehMember(MEMBER, String(p.id), { prisma: fake.prisma, now });
    expect(hasil).toMatchObject({ status: "dibatalkan", bisaDibatalkan: false });
    expect(urutan).toEqual(["lock", "now"]);
    expect(now).toHaveBeenCalledTimes(1);
    expect(new Date(db.pesanan[0].statusDiubahPada).getTime()).toBe(BATAS.getTime() - 1);
  });

  it.each(["2026-12-31T24:00","2026-12-31T23:60", "2026-02-29T10:00", "2026-12-31T23:59+24:00", "31-12-2026", "2026-12-31T23:59:59.999 WIB", ""])(
    "batasPesan tidak sah %j -> 400",
    async (masukan) => {
      await expectStatus(
        katalog.buatMerchandise(ADMIN, { nama: "Kaos Dummy", harga: 1000, ukuran: [], batasPesan: masukan }, DEPS),
        400,
        MSG_K.BATAS_PESAN_INVALID,
      );
      expect(db.merchandise).toHaveLength(0);
    },
  );
});

// ===========================================================================
// 9. Ukuran
// ===========================================================================
describe("ukuran", () => {
  const KATALOG = ["S", "M", "XL", "2XL", "Anak 8", "38/40", "L-Pjg"];

  it.each([
    ["xl", "XL"],
    [" xl ", "XL"],
    ["Xl", "XL"],
    ["2xl", "2XL"],
    ["anak  8", "Anak 8"],
    ["ANAK 8", "Anak 8"],
    ["38/40", "38/40"],
    ["l-pjg", "L-Pjg"],
  ])("permintaan %j disimpan dengan ejaan katalog %j", async (minta, simpan) => {
    barang({ ukuran: KATALOG });
    const hasil = await svc.pesan(MEMBER, "1", { ukuran: minta, jumlah: 1 }, DEPS);
    expect(hasil.ukuran).toBe(simpan);
    expect(db.pesanan[0].ukuran).toBe(simpan);
  });

  it.each([["x l"], ["X-L"], ["ＸＬ"], ["XL​"], ["XLL"], ["anak8"], ["38 / 40"], ["s m"], ["*"], ["%"], ["x".repeat(41)]])(
    "permintaan %j untuk barang berukuran -> 400, tidak ada pesanan",
    async (minta) => {
      barang({ ukuran: KATALOG });
      await expectStatus(svc.pesan(MEMBER, "1", { ukuran: minta, jumlah: 1 }, DEPS), 400, MSG.UKURAN_INVALID);
      expect(db.pesanan).toHaveLength(0);
    },
  );

  it("nilai tersimpan selalu salah satu ejaan katalog (juga untuk huruf Unicode yang berubah saat toUpperCase)", async () => {
    barang({ ukuran: ["SS", "I", "M"] });
    for (const minta of ["ß", "ss", "ı", "i", "m"]) {
      try {
        const hasil = await svc.pesan(MEMBER, "1", { ukuran: minta, jumlah: 1 }, DEPS);
        expect(["SS", "I", "M"]).toContain(hasil.ukuran);
      } catch (err) {
        expect(err.status).toBe(400);
      }
    }
    for (const p of db.pesanan) expect(["SS", "I", "M"]).toContain(p.ukuran);
  });

  it.each([[undefined], [null], [""], ["   "]])("barang tanpa ukuran menerima ukuran %j -> null", async (minta) => {
    barang({ ukuran: [] });
    const body = { jumlah: 1 };
    if (minta !== undefined) body.ukuran = minta;
    const hasil = await svc.pesan(MEMBER, "1", body, DEPS);
    expect(hasil.ukuran).toBeNull();
    expect(db.pesanan[0].ukuran).toBeNull();
  });

  it.each([
    ["S", MSG.UKURAN_NOT_ALLOWED],
    ["null", MSG.UKURAN_NOT_ALLOWED],
    ["-", MSG.UKURAN_NOT_ALLOWED],
    [0, MSG.UKURAN_INVALID],
    [false, MSG.UKURAN_INVALID],
    [[], MSG.UKURAN_INVALID],
    [{}, MSG.UKURAN_INVALID],
  ])("barang tanpa ukuran menolak ukuran %j", async (minta, pesan) => {
    barang({ ukuran: [] });
    await expectStatus(svc.pesan(MEMBER, "1", { ukuran: minta, jumlah: 1 }, DEPS), 400, pesan);
    expect(db.pesanan).toHaveLength(0);
  });

  it.each([[undefined], [null], [""], ["  "]])("barang berukuran menolak ukuran kosong %j", async (minta) => {
    barang();
    const body = { jumlah: 1 };
    if (minta !== undefined) body.ukuran = minta;
    await expectStatus(svc.pesan(MEMBER, "1", body, DEPS), 400, MSG.UKURAN_INVALID);
  });
});

// ===========================================================================
// 10. Privasi respons member
// ===========================================================================
describe("privasi respons member (HTTP, cek kunci rekursif)", () => {
  beforeEach(() => {
    const m = barang({ batasPesan: JAUH, dibuatOleh: 1 });
    const nonaktif = barang({ batasPesan: JAUH, aktif: false, nama: "Barang Draft Rahasia" });
    const tutup = barang({ batasPesan: new Date("2001-01-01T00:00:00Z") });
    const adminSaja = { catatanAdmin: "RAHASIA ADMIN", statusDiubahPada: new Date("2026-12-12T00:00:00Z"), statusDiubahOleh: 1 };
    pesananAda(m.id, { ...adminSaja });
    pesananAda(m.id, { ...adminSaja, playerId: 8, keterangan: "PUNYA ORANG LAIN" });
    pesananAda(nonaktif.id, { ...adminSaja, status: "dibayar" });
    pesananAda(tutup.id, { ...adminSaja, status: "selesai" });
  });

  it("katalog list (semua filter) dan detail barang buka / tutup tidak memuat kolom admin", async () => {
    for (const path of ["/api/merchandise", "/api/merchandise?status=buka", "/api/merchandise?status=tutup", "/api/merchandise/1", "/api/merchandise/3"]) {
      const res = await asMember(request(app).get(path));
      expect(res.status, path).toBe(200);
      cekTanpaKolomAdmin(res.body);
      expect(JSON.stringify(res.body)).not.toContain("Barang Draft Rahasia");
    }
  });

  it("barang nonaktif: detail dan pesan -> 404 dengan body sama seperti id tak ada", async () => {
    const tidakAda = await asMember(request(app).get("/api/merchandise/999"));
    const detail = await asMember(request(app).get("/api/merchandise/2"));
    const pesan = await asMember(request(app).post("/api/merchandise/2/pesanan").send({ ukuran: "M", jumlah: 1 }));
    const pesanTidakAda = await asMember(request(app).post("/api/merchandise/999/pesanan").send({ ukuran: "M", jumlah: 1 }));
    expect(detail.status).toBe(404);
    expect(detail.body).toEqual(tidakAda.body);
    expect(pesan.status).toBe(404);
    expect(pesan.body).toEqual(pesanTidakAda.body);
    expect(db.pesanan).toHaveLength(4);
  });

  it("pesan, pesanan saya, batal: hanya milik sendiri, tanpa kolom admin; merchandise bersarang hanya {id, nama, fotoUrl}", async () => {
    const dibuat = await asMember(request(app).post("/api/merchandise/1/pesanan").send({ ukuran: "S", jumlah: 1 }));
    expect(dibuat.status).toBe(201);
    cekTanpaKolomAdmin(dibuat.body);

    const saya = await asMember(request(app).get("/api/me/pesanan-merchandise"));
    expect(saya.status).toBe(200);
    cekTanpaKolomAdmin(saya.body);
    expect(saya.body.data.map((p) => p.id).sort((a, b) => a - b)).toEqual([1, 3, 4, 5]);
    for (const p of saya.body.data) expect(Object.keys(p.merchandise).sort()).toEqual(["fotoUrl", "id", "nama"]);

    const batal = await asMember(request(app).post("/api/me/pesanan-merchandise/1/batal"));
    expect(batal.status).toBe(200);
    cekTanpaKolomAdmin(batal.body);
  });

  it("respons galat member (400/404/409) hanya { error }", async () => {
    const galat = [
      await asMember(request(app).post("/api/merchandise/1/pesanan").send({ ukuran: "ZZ", jumlah: 1 })),
      await asMember(request(app).post("/api/merchandise/3/pesanan").send({ ukuran: "M", jumlah: 1 })),
      await asMember(request(app).post("/api/me/pesanan-merchandise/2/batal")),
      await asMember(request(app).post("/api/me/pesanan-merchandise/3/batal")),
    ];
    expect(galat.map((r) => r.status)).toEqual([400, 409, 404, 409]);
    for (const r of galat) expect(Object.keys(r.body)).toEqual(["error"]);
  });

  it("admin yang terhubung ke pemain melihat pesanan SENDIRI dengan tampilan member (tanpa kolom admin)", async () => {
    pesananAda(1, { playerId: 9, catatanAdmin: "RAHASIA ADMIN", statusDiubahOleh: 1 });
    const res = await asAdminTerhubung(request(app).get("/api/me/pesanan-merchandise"));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    cekTanpaKolomAdmin(res.body);
  });
});

// ===========================================================================
// 11. Rekap
// ===========================================================================
describe("rekap (celah)", () => {
  it("ukuran lama yang semua pesanannya dibatalkan tetap muncul sebagai baris di akhir, total tidak terpengaruh", async () => {
    const m = barang({ ukuran: ["S", "M"] });
    pesananAda(m.id, { ukuran: "XXL", status: "dibatalkan", jumlah: 2, totalHarga: 300000 });
    pesananAda(m.id, { ukuran: "M", status: "dibayar" });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.ukuran).toEqual(["S", "M", "XXL"]);
    const xxl = r.perUkuran[2];
    expect(xxl).toMatchObject({ ukuran: "XXL", jumlah: 0, totalHarga: 0, jumlahPesanan: 0 });
    expect(xxl.dibatalkan).toEqual({ jumlah: 2, jumlahPesanan: 1, totalHarga: 300000 });
    expect(r.total).toMatchObject({ jumlah: 1, totalHarga: 150000, jumlahSudahBayar: 1 });
    expect(r.daftarPemesan.map((d) => d.ukuran)).toEqual(["M"]);
  });

  it("barang berukuran dengan pesanan lama tanpa ukuran (pernah tanpa ukuran) -> baris null di akhir", async () => {
    const m = barang({ ukuran: ["S", "M"] });
    pesananAda(m.id, { ukuran: null, status: "dibatalkan" });
    pesananAda(m.id, { ukuran: "S" });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.ukuran).toEqual(["S", "M", null]);
    expect(r.perUkuran[2].dibatalkan.jumlahPesanan).toBe(1);
  });

  it("barang tanpa ukuran dengan pesanan lama berukuran -> baris ukuran lama lalu null", async () => {
    const m = barang({ ukuran: [] });
    pesananAda(m.id, { ukuran: "M", status: "dibatalkan" });
    pesananAda(m.id, { ukuran: null, status: "dipesan" });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.ukuran).toEqual(["M", null]);
    expect(r.perUkuran[1]).toMatchObject({ ukuran: null, jumlah: 1, jumlahPesanan: 1 });
  });

  it("semua pesanan dibatalkan: total nol, daftarPemesan kosong, jumlah batal tercatat", async () => {
    const m = barang();
    pesananAda(m.id, { ukuran: "S", status: "dibatalkan", jumlah: 3, totalHarga: 450000 });
    pesananAda(m.id, { ukuran: "M", status: "dibatalkan", playerId: 8 });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.total).toMatchObject({ jumlah: 0, totalHarga: 0, jumlahPesanan: 0, jumlahSudahBayar: 0, totalHargaSudahBayar: 0 });
    expect(r.total.dibatalkan).toEqual({ jumlah: 4, jumlahPesanan: 2, totalHarga: 600000 });
    expect(r.total.perStatus.dibatalkan).toBe(4);
    expect(r.daftarPemesan).toEqual([]);
    expect(r.ukuran).toEqual(["S", "M", "L", "XL"]);
  });

  it("barang berukuran tanpa pesanan: baris per ukuran katalog, tanpa baris null", async () => {
    const m = barang();
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.ukuran).toEqual(["S", "M", "L", "XL"]);
    expect(r.perUkuran.every((b) => b.jumlah === 0 && b.totalHarga === 0)).toBe(true);
  });

  it("harga maksimum x jumlah maksimum: total per pesanan 200.000.000 (muat INT4), total rekap 3 miliar tetap tepat", async () => {
    barang({ harga: 10000000, ukuran: [] });
    const hasil = await svc.pesan(MEMBER, "1", { jumlah: 20 }, DEPS);
    expect(hasil.totalHarga).toBe(200000000);
    expect(hasil.totalHarga).toBeLessThanOrEqual(2147483647);
    for (let i = 0; i < 14; i += 1) {
      pesananAda(1, { ukuran: null, jumlah: 20, hargaSatuan: 10000000, totalHarga: 200000000, status: "dibayar", playerId: 8 });
    }
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, "1", DEPS);
    expect(r.total.totalHarga).toBe(3000000000);
    expect(Number.isSafeInteger(r.total.totalHarga)).toBe(true);
    expect(r.total.totalHargaSudahBayar).toBe(2800000000);
    expect(r.total.jumlah).toBe(300);
  });

  it("keterangan berawalan '=' (CSV injection) disimpan dan dikirim apa adanya; escaping wajib di frontend (R5)", async () => {
    barang();
    await svc.pesan(MEMBER, "1", { ukuran: "M", jumlah: 1, keterangan: "=HYPERLINK(\"http://contoh.invalid\")" }, DEPS);
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, "1", DEPS);
    expect(r.daftarPemesan[0].keterangan).toBe("=HYPERLINK(\"http://contoh.invalid\")");
  });
});

// ===========================================================================
// 12. Batas 10 pesanan aktif
// ===========================================================================
describe("batas 10 pesanan aktif (P5)", () => {
  it("pesanan ke-10 diterima, ke-11 ditolak; batal oleh member membuka satu slot (HTTP)", async () => {
    const m = barang({ batasPesan: JAUH });
    for (let i = 0; i < 10; i += 1) {
      const res = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1 }));
      expect(res.status).toBe(201);
    }
    const ke11 = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1 }));
    expect(ke11.status).toBe(409);
    expect(ke11.body).toEqual({ error: MSG.LIMIT });

    const batal = await asMember(request(app).post("/api/me/pesanan-merchandise/3/batal"));
    expect(batal.status).toBe(200);
    const lagi = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1 }));
    expect(lagi.status).toBe(201);
    const penuh = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "M", jumlah: 1 }));
    expect(penuh.status).toBe(409);
    expect(db.pesanan.filter((p) => p.status !== "dibatalkan")).toHaveLength(10);
  });

  it("dibatalkan oleh admin juga tidak dihitung; selesai tetap dihitung", async () => {
    const m = barang();
    for (let i = 0; i < 9; i += 1) pesananAda(m.id, { status: "selesai" });
    const p = pesananAda(m.id, { status: "dibayar" });
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS), 409, MSG.LIMIT);
    await svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibatalkan", dari: "dibayar" }, DEPS);
    const ok = await svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS);
    expect(ok.status).toBe("dipesan");
  });

  it("dihitung per pemain per barang: pesanan barang lain dan pemain lain tidak dihitung", async () => {
    const a = barang();
    const b = barang();
    for (let i = 0; i < 10; i += 1) pesananAda(b.id); // own, other item
    for (let i = 0; i < 10; i += 1) pesananAda(a.id, { playerId: 8 }); // other player, this item
    for (let i = 0; i < 9; i += 1) pesananAda(a.id); // own, this item
    const ok = await svc.pesan(MEMBER, String(a.id), { ukuran: "M", jumlah: 1 }, DEPS);
    expect(ok.status).toBe("dipesan");
    await expectStatus(svc.pesan(MEMBER, String(a.id), { ukuran: "M", jumlah: 1 }, DEPS), 409, MSG.LIMIT);
    const lain = await svc.pesan(MEMBER_LAIN, String(b.id), { ukuran: "M", jumlah: 1 }, DEPS);
    expect(lain.status).toBe("dipesan");
  });

  it("batas dicek dalam transaksi setelah kunci (pesanan pihak lain yang commit saat menunggu kunci ikut dihitung)", async () => {
    const m = barang();
    for (let i = 0; i < 9; i += 1) pesananAda(m.id);
    sisipkanSebelum(models.merchandise.findUnique, () => {
      pesananAda(m.id); // the 10th, committed by a parallel request of the same member
    });
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS), 409, MSG.LIMIT);
    const urutan = log.map((l) => l.op);
    expect(urutan.indexOf("lock")).toBeLessThan(urutan.indexOf("pesananMerchandise.count"));
  });
});
