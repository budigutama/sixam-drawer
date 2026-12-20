/**
 * Pesanan merchandise oleh member (T2, plan docs/rencana/2026-12-14-preorder-merchandise.md):
 * P1-P12 (mass assignment, ukuran, jumlah, keterangan, batas tepat di detik
 * dengan waktu palsu, snapshot harga, total, P5, P7, NOT_LINKED), endpoints
 * 6-8 over HTTP.
 *
 * No database: a stateful fake Prisma (tests/helpers/fakePrismaMerchandise.js)
 * is put in require.cache BEFORE any service or server.js is loaded. Service
 * calls get it through `deps.prisma` plus a fixed clock in `deps.now`. All
 * data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const { buatFakePrisma, pasangDiRequireCache } = require("./helpers/fakePrismaMerchandise.js");

const fake = buatFakePrisma(vi);
pasangDiRequireCache(require, fake.prisma);

const svc = require("../services/pesananMerchandiseService.js");
const { TX_OPTIONS } = require("../services/errors.js");
const { MSG } = svc;
const { db, log, txOptions, models } = fake;

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-15T03:00:00Z"); // 10:00 WIB
const BATAS = new Date("2026-12-31T16:59:00Z");
const DEPS = { prisma: fake.prisma, now: NOW };
const MEMBER = { id: 2, role: "user", playerId: 7, terverifikasi: true };
const MEMBER_LAIN = { id: 3, role: "user", playerId: 8, terverifikasi: true };
const ADMIN_TERHUBUNG = { id: 9, role: "admin", playerId: 9, terverifikasi: true };

const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 7, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 3, username: "member_lain", role: "user", isActive: true, playerId: 8, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 4, username: "member_tanpa_pemain", role: "user", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
];
db.users = USERS;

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

function seedPlayers() {
  db.players = [
    { id: 7, nama: "Pemain Tujuh", noHp: "080000000007", isActive: true },
    { id: 8, nama: "Pemain Delapan", noHp: "080000000008", isActive: true },
    { id: 9, nama: "Pemain Sembilan", noHp: "080000000009", isActive: true },
  ];
}

beforeEach(() => {
  fake.reset();
  seedPlayers();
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

const ADMIN_KEYS = ["playerId", "catatanAdmin", "dibuatOleh", "statusDiubahPada", "statusDiubahOleh", "updatedAt"];
const dbOps = () => log.filter((l) => l.op !== "tx-start" && l.op !== "tx-end");

// ---------------------------------------------------------------------------
// Pure validators
// ---------------------------------------------------------------------------
describe("P3 jumlah", () => {
  it.each([
    [1, 1],
    [20, 20],
    ["3", 3],
    [" 7 ", 7],
  ])("accepts %j", (v, hasil) => {
    expect(svc.validasiJumlah(v)).toBe(hasil);
  });

  it.each([[0], [21], [-1], [1.5], ["2a"], ["1.0"], [""], [null], [undefined], [true], [[1]], [{}], [NaN], [Infinity]])(
    "rejects %j",
    (v) => {
      expect(() => svc.validasiJumlah(v)).toThrow(MSG.JUMLAH_INVALID);
    },
  );
});

describe("Q4 keterangan", () => {
  it("optional: absent / null / blank -> null; trimmed", () => {
    expect(svc.validasiKeterangan(undefined)).toBeNull();
    expect(svc.validasiKeterangan(null)).toBeNull();
    expect(svc.validasiKeterangan("   ")).toBeNull();
    expect(svc.validasiKeterangan("  DUMMY 10  ")).toBe("DUMMY 10");
    expect(svc.validasiKeterangan("x".repeat(100))).toHaveLength(100);
  });

  it.each([
    ["101 chars", "x".repeat(101)],
    ["newline", "Nama\nNomor"],
    ["tab", "Nama\tNomor"],
    ["zero width", "Nama​"],
    ["bidi override", "Nama‮"],
    ["only invisible", "ㅤ"],
    ["number", 10],
    ["array", ["x"]],
    ["object", { a: 1 }],
  ])("rejects %s", (_l, v) => {
    expect(() => svc.validasiKeterangan(v)).toThrow(MSG.KETERANGAN_INVALID);
  });
});

describe("P2 ukuran matching", () => {
  it("matches without case and returns the catalog spelling", () => {
    expect(svc.cocokkanUkuran(["S", "M", "XL"], "m")).toBe("M");
    expect(svc.cocokkanUkuran(["S", "M", "XL"], svc.normalisasiUkuranInput("  xl "))).toBe("XL");
    expect(svc.cocokkanUkuran(["Anak 10"], svc.normalisasiUkuranInput("anak   10"))).toBe("Anak 10");
  });

  it("sized item: missing / unknown size -> 400", () => {
    expect(() => svc.cocokkanUkuran(["S", "M"], null)).toThrow(MSG.UKURAN_INVALID);
    expect(() => svc.cocokkanUkuran(["S", "M"], "XXL")).toThrow(MSG.UKURAN_INVALID);
  });

  it("unsized item: only empty is allowed", () => {
    expect(svc.cocokkanUkuran([], null)).toBeNull();
    expect(() => svc.cocokkanUkuran([], "M")).toThrow(MSG.UKURAN_NOT_ALLOWED);
  });

  it("input shape: null / blank -> null, non-string -> 400", () => {
    expect(svc.normalisasiUkuranInput(undefined)).toBeNull();
    expect(svc.normalisasiUkuranInput("  ")).toBeNull();
    for (const v of [1, ["M"], { u: "M" }, true]) {
      expect(() => svc.normalisasiUkuranInput(v)).toThrow(MSG.UKURAN_INVALID);
    }
  });
});

// ---------------------------------------------------------------------------
// Endpoint 6: pesan
// ---------------------------------------------------------------------------
describe("pesan (P1-P6, P11)", () => {
  it("creates an order: player from the account, price snapshot, total, member view", async () => {
    const m = barang({ harga: 125000 });
    const out = await svc.pesan(MEMBER, String(m.id), { ukuran: "m", jumlah: 3, keterangan: " DUMMY 7 " }, DEPS);
    expect(db.pesanan).toHaveLength(1);
    expect(db.pesanan[0]).toMatchObject({
      merchandiseId: m.id,
      playerId: 7,
      ukuran: "M",
      jumlah: 3,
      hargaSatuan: 125000,
      totalHarga: 375000,
      keterangan: "DUMMY 7",
      status: "dipesan",
      dibuatOleh: 2,
    });
    expect(Object.keys(out).sort()).toEqual([...svc.FIELD_PESANAN_MEMBER].sort());
    expect(out).toMatchObject({ ukuran: "M", jumlah: 3, totalHarga: 375000, status: "dipesan", bisaDibatalkan: true });
    expect(out.merchandise).toEqual({ id: m.id, nama: "Kaos Dummy", fotoUrl: "https://img.example.com/kaos.png" });
    for (const k of ADMIN_KEYS) expect(out).not.toHaveProperty(k);
  });

  it("P1: playerId, prices, status, catatanAdmin, ids from the body are ignored", async () => {
    const m = barang({ harga: 100000 });
    await svc.pesan(
      MEMBER,
      String(m.id),
      {
        ukuran: "L",
        jumlah: 2,
        playerId: 8,
        merchandiseId: 999,
        harga: 1,
        hargaSatuan: 1,
        totalHarga: 2,
        status: "selesai",
        catatanAdmin: "lunas",
        dibuatOleh: 1,
        statusDiubahOleh: 1,
        id: 77,
      },
      DEPS,
    );
    const p = db.pesanan[0];
    expect(p).toMatchObject({
      id: 1,
      merchandiseId: m.id,
      playerId: 7,
      hargaSatuan: 100000,
      totalHarga: 200000,
      status: "dipesan",
      catatanAdmin: null,
      dibuatOleh: 2,
      statusDiubahOleh: null,
    });
  });

  it("__proto__ / constructor in the body change nothing", async () => {
    const m = barang();
    const body = JSON.parse('{"ukuran":"S","jumlah":1,"__proto__":{"playerId":8},"constructor":{"x":1}}');
    await svc.pesan(MEMBER, String(m.id), body, DEPS);
    expect(db.pesanan[0].playerId).toBe(7);
    expect({}.playerId).toBeUndefined();
  });

  it("an admin linked to a player orders for HIS player", async () => {
    const m = barang();
    await svc.pesan(ADMIN_TERHUBUNG, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS);
    expect(db.pesanan[0]).toMatchObject({ playerId: 9, dibuatOleh: 9 });
  });

  it("NOT_LINKED -> 400 before any query", async () => {
    const m = barang();
    await expectStatus(svc.pesan({ id: 1, role: "admin", playerId: null }, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS), 400, MSG.NOT_LINKED);
    await expectStatus(svc.pesan({ id: 4, role: "user" }, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS), 400, MSG.NOT_LINKED);
    expect(dbOps()).toEqual([]);
  });

  it.each([["abc"], ["0"], ["-1"], ["1.5"], ["1e3"], ["2147483648"], [""], ["01x"]])(
    "odd merchandise id %j -> 404 without a query",
    async (id) => {
      await expectStatus(svc.pesan(MEMBER, id, { ukuran: "S", jumlah: 1 }, DEPS), 404);
      expect(dbOps()).toEqual([]);
    },
  );

  it.each([[null], [undefined], ["teks"], [[{ ukuran: "S", jumlah: 1 }]], [42]])(
    "body %j that is not an object -> 400, nothing written",
    async (body) => {
      const m = barang();
      await expectStatus(svc.pesan(MEMBER, String(m.id), body, DEPS), 400, MSG.BODY_INVALID);
      expect(db.pesanan).toHaveLength(0);
    },
  );

  it("bad jumlah / keterangan -> 400 before any query", async () => {
    const m = barang();
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 21 }, DEPS), 400, MSG.JUMLAH_INVALID);
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S" }, DEPS), 400, MSG.JUMLAH_INVALID);
    await expectStatus(
      svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1, keterangan: "a\nb" }, DEPS),
      400,
      MSG.KETERANGAN_INVALID,
    );
    expect(dbOps()).toEqual([]);
  });

  it("P2: size rules for sized and unsized items", async () => {
    const kaos = barang();
    await expectStatus(svc.pesan(MEMBER, String(kaos.id), { jumlah: 1 }, DEPS), 400, MSG.UKURAN_INVALID);
    await expectStatus(svc.pesan(MEMBER, String(kaos.id), { ukuran: "XXL", jumlah: 1 }, DEPS), 400, MSG.UKURAN_INVALID);
    await expectStatus(svc.pesan(MEMBER, String(kaos.id), { ukuran: ["S"], jumlah: 1 }, DEPS), 400, MSG.UKURAN_INVALID);

    const topi = barang({ nama: "Topi Dummy", ukuran: [] });
    await expectStatus(svc.pesan(MEMBER, String(topi.id), { ukuran: "M", jumlah: 1 }, DEPS), 400, MSG.UKURAN_NOT_ALLOWED);
    await svc.pesan(MEMBER, String(topi.id), { ukuran: "", jumlah: 1 }, DEPS);
    await svc.pesan(MEMBER, String(topi.id), { ukuran: null, jumlah: 1 }, DEPS);
    await svc.pesan(MEMBER, String(topi.id), { jumlah: 1 }, DEPS);
    expect(db.pesanan.map((p) => p.ukuran)).toEqual([null, null, null]);
  });

  it("missing or inactive item -> 404 with the same message, nothing written", async () => {
    await expectStatus(svc.pesan(MEMBER, "99", { ukuran: "S", jumlah: 1 }, DEPS), 404, MSG.MERCHANDISE_NOT_FOUND);
    const draft = barang({ aktif: false });
    await expectStatus(svc.pesan(MEMBER, String(draft.id), { ukuran: "S", jumlah: 1 }, DEPS), 404, MSG.MERCHANDISE_NOT_FOUND);
    expect(db.pesanan).toHaveLength(0);
  });

  it("P4: deadline is exact to the millisecond (fake clock)", async () => {
    const m = barang({ batasPesan: new Date("2026-12-31T16:59:00.000Z") });
    const sebelum = { prisma: fake.prisma, now: new Date("2026-12-31T16:58:59.999Z") };
    const tepat = { prisma: fake.prisma, now: () => new Date("2026-12-31T16:59:00.000Z") };
    const sesudah = { prisma: fake.prisma, now: new Date("2026-12-31T16:59:01.000Z") };
    await svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, sebelum);
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, tepat), 409, MSG.CLOSED);
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, sesudah), 409, MSG.CLOSED);
    expect(db.pesanan).toHaveLength(1);
  });

  it("P11: inactive player -> 400, nothing written", async () => {
    const m = barang();
    db.players[0].isActive = false;
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS), 400, MSG.PLAYER_INACTIVE);
    expect(db.pesanan).toHaveLength(0);
  });

  it("P5: at most 10 active orders per player per item; dibatalkan and others do not count", async () => {
    const m = barang();
    const lain = barang({ nama: "Jaket Dummy" });
    for (let i = 0; i < 9; i += 1) pesananAda(m.id);
    pesananAda(m.id, { status: "dibatalkan" });
    pesananAda(m.id, { status: "dibatalkan" });
    pesananAda(m.id, { playerId: 8 });
    pesananAda(lain.id);
    // 10th active order is allowed
    await svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS);
    // 11th is not
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS), 409, MSG.LIMIT);
    // statuses later than dipesan still count as active
    db.pesanan.filter((p) => p.playerId === 7 && p.merchandiseId === m.id && p.status === "dipesan")[0].status = "selesai";
    await expectStatus(svc.pesan(MEMBER, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS), 409, MSG.LIMIT);
    // another player is not affected
    await svc.pesan(MEMBER_LAIN, String(m.id), { ukuran: "S", jumlah: 1 }, DEPS);
  });

  it("P6: identical orders are allowed", async () => {
    const m = barang();
    await svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS);
    await svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS);
    expect(db.pesanan).toHaveLength(2);
  });

  it("K8: a later price change does not touch the stored snapshot", async () => {
    const m = barang({ harga: 100000 });
    await svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 2 }, DEPS);
    m.harga = 175000;
    const [p] = await svc.pesananSaya(MEMBER, DEPS);
    expect(p).toMatchObject({ hargaSatuan: 100000, totalHarga: 200000 });
  });

  it("P4: lock first (bound id) inside a TX_OPTIONS transaction; response read after commit", async () => {
    const m = barang();
    await svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS);
    expect(txOptions).toEqual([TX_OPTIONS]);
    const ops = log.map((l) => l.op);
    const start = ops.indexOf("tx-start");
    expect(ops[start + 1]).toBe("lock");
    const lock = log[start + 1];
    expect(lock.sql).toMatch(/FOR UPDATE/);
    expect(lock.values).toEqual([m.id]);
    const create = log.find((l) => l.op === "pesananMerchandise.create");
    expect(create.inTx).toBe(true);
    const baca = log.filter((l) => l.op === "pesananMerchandise.findUnique").at(-1);
    expect(baca.inTx).toBe(false);
    expect(ops.lastIndexOf("pesananMerchandise.findUnique")).toBeGreaterThan(ops.indexOf("tx-end"));
  });

  it("P12: ordering touches no event, participant or point table", async () => {
    const m = barang();
    await svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS);
    const model = (op) => op.split(".")[0];
    const dipakai = new Set(log.filter((l) => l.op.includes(".")).map((l) => model(l.op)));
    expect([...dipakai].sort()).toEqual(["merchandise", "pesananMerchandise", "player"]);
  });

  it("P2028 from the transaction is passed on (toHttpError -> 503)", async () => {
    const m = barang();
    models.pesananMerchandise.create.mockRejectedValueOnce(Object.assign(new Error("timeout"), { code: "P2028" }));
    await expect(svc.pesan(MEMBER, String(m.id), { ukuran: "M", jumlah: 1 }, DEPS)).rejects.toMatchObject({ code: "P2028" });
    expect(db.pesanan).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Endpoint 7: pesanan saya
// ---------------------------------------------------------------------------
describe("pesananSaya", () => {
  it("only own orders, newest first, inactive items still listed, member fields only", async () => {
    const m = barang();
    const draft = barang({ nama: "Barang Nonaktif", aktif: false });
    pesananAda(m.id, { createdAt: new Date("2026-12-10T00:00:00Z"), catatanAdmin: "rahasia admin", statusDiubahOleh: 1 });
    pesananAda(draft.id, { createdAt: new Date("2026-12-12T00:00:00Z"), status: "dibayar" });
    pesananAda(m.id, { playerId: 8, keterangan: "MILIK LAIN" });

    const out = await svc.pesananSaya(MEMBER, DEPS);
    expect(out).toHaveLength(2);
    expect(out.map((p) => p.merchandise.nama)).toEqual(["Barang Nonaktif", "Kaos Dummy"]);
    for (const p of out) {
      expect(Object.keys(p).sort()).toEqual([...svc.FIELD_PESANAN_MEMBER].sort());
      expect(Object.keys(p.merchandise).sort()).toEqual(["fotoUrl", "id", "nama"]);
    }
    const teks = JSON.stringify(out);
    expect(teks).not.toContain("rahasia admin");
    expect(teks).not.toContain("MILIK LAIN");
    expect(teks).not.toContain("noHp");
    expect(teks).not.toContain("batasPesan");
    const where = models.pesananMerchandise.findMany.mock.calls[0][0].where;
    expect(where).toEqual({ playerId: 7 });
  });

  it("bisaDibatalkan: dipesan and before the deadline only", async () => {
    const buka = barang();
    const tutup = barang({ batasPesan: new Date("2026-12-01T00:00:00Z") });
    pesananAda(buka.id, { id: 50, createdAt: new Date("2026-12-14T00:00:00Z") });
    pesananAda(buka.id, { id: 51, status: "dibayar", createdAt: new Date("2026-12-13T00:00:00Z") });
    pesananAda(tutup.id, { id: 52, createdAt: new Date("2026-12-12T00:00:00Z") });
    const out = await svc.pesananSaya(MEMBER, DEPS);
    expect(out.map((p) => [p.id, p.bisaDibatalkan])).toEqual([
      [50, true],
      [51, false],
      [52, false],
    ]);
  });

  it("NOT_LINKED -> 400 without a query", async () => {
    await expectStatus(svc.pesananSaya({ id: 4, role: "user", playerId: null }, DEPS), 400, MSG.NOT_LINKED);
    expect(dbOps()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Endpoint 8: batal oleh member (P7)
// ---------------------------------------------------------------------------
describe("batalOlehMember (P7)", () => {
  it("own dipesan order before the deadline -> dibatalkan, change recorded", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    const out = await svc.batalOlehMember(MEMBER, String(p.id), DEPS);
    expect(db.pesanan[0]).toMatchObject({ status: "dibatalkan", statusDiubahOleh: 2 });
    expect(db.pesanan[0].statusDiubahPada).toEqual(NOW);
    expect(out).toMatchObject({ id: p.id, status: "dibatalkan", bisaDibatalkan: false });
    expect(Object.keys(out).sort()).toEqual([...svc.FIELD_PESANAN_MEMBER].sort());
  });

  it("locks the item row inside the transaction and updates conditionally", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    await svc.batalOlehMember(MEMBER, String(p.id), DEPS);
    expect(txOptions).toEqual([TX_OPTIONS]);
    const lock = log.find((l) => l.op === "lock");
    expect(lock.inTx).toBe(true);
    expect(lock.values).toEqual([m.id]);
    const upd = log.find((l) => l.op === "pesananMerchandise.updateMany");
    expect(upd.args.where).toEqual({ id: p.id, playerId: 7, status: "dipesan" });
  });

  it("someone else's order -> 404, same as a missing one; nothing changed", async () => {
    const m = barang();
    const lain = pesananAda(m.id, { playerId: 8 });
    await expectStatus(svc.batalOlehMember(MEMBER, String(lain.id), DEPS), 404, MSG.ORDER_NOT_FOUND);
    await expectStatus(svc.batalOlehMember(MEMBER, "999", DEPS), 404, MSG.ORDER_NOT_FOUND);
    expect(lain.status).toBe("dipesan");
    expect(log.some((l) => l.op === "pesananMerchandise.updateMany")).toBe(false);
  });

  it.each(["dibayar", "diproduksi", "siap_diambil", "selesai", "dibatalkan"])(
    "status %s -> 409, unchanged",
    async (status) => {
      const m = barang();
      const p = pesananAda(m.id, { status });
      await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), DEPS), 409, MSG.CANCEL_STATUS);
      expect(db.pesanan[0].status).toBe(status);
    },
  );

  it("at or after the deadline -> 409 (also on an inactive item the rule is only P7)", async () => {
    const m = barang({ batasPesan: NOW });
    const p = pesananAda(m.id);
    await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), DEPS), 409, MSG.CLOSED);
    expect(db.pesanan[0].status).toBe("dipesan");

    const nonaktif = barang({ aktif: false });
    const q = pesananAda(nonaktif.id);
    await svc.batalOlehMember(MEMBER, String(q.id), DEPS);
    expect(db.pesanan[1].status).toBe("dibatalkan");
  });

  it("race: status changed between read and write -> 409 STATUS_CHANGED", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    models.pesananMerchandise.updateMany.mockResolvedValueOnce({ count: 0 });
    await expectStatus(svc.batalOlehMember(MEMBER, String(p.id), DEPS), 409, MSG.STATUS_CHANGED);
  });

  it("odd id -> 404 without a query; NOT_LINKED -> 400", async () => {
    for (const id of ["abc", "0", "2147483648", "1.0", ""]) {
      await expectStatus(svc.batalOlehMember(MEMBER, id, DEPS), 404, MSG.ORDER_NOT_FOUND);
    }
    await expectStatus(svc.batalOlehMember({ id: 4, role: "user", playerId: null }, "1", DEPS), 400, MSG.NOT_LINKED);
    expect(dbOps()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// HTTP (routes 6-8)
// ---------------------------------------------------------------------------
describe("HTTP routes 6-8", () => {
  const SECRET = "dummy-jwt-secret-for-pesanan-tests";
  let app;
  let savedSecret;
  const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
  const as = (u) => (r) => r.set("Authorization", `Bearer ${token(u)}`);
  const asMember = as(USERS[1]);
  const asLain = as(USERS[2]);
  const asTanpaPemain = as(USERS[3]);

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

  it("POST /api/merchandise/:id/pesanan -> 201 own order (member view)", async () => {
    const m = barang({ batasPesan: new Date("2999-01-01T00:00:00Z") });
    const res = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "s", jumlah: 2, playerId: 8 }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ ukuran: "S", jumlah: 2, totalHarga: 300000, status: "dipesan" });
    expect(db.pesanan[0].playerId).toBe(7);
    for (const k of ADMIN_KEYS) expect(res.body.data).not.toHaveProperty(k);
  });

  it("not linked -> 400 { error }", async () => {
    const m = barang({ batasPesan: new Date("2999-01-01T00:00:00Z") });
    const res = await asTanpaPemain(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "S", jumlah: 1 }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.NOT_LINKED });
    const saya = await asTanpaPemain(request(app).get("/api/me/pesanan-merchandise"));
    expect(saya.status).toBe(400);
    expect(saya.body).toEqual({ error: MSG.NOT_LINKED });
  });

  it("closed pre-order -> 409 { error }", async () => {
    const m = barang({ batasPesan: new Date("2000-01-01T00:00:00Z") });
    const res = await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan`).send({ ukuran: "S", jumlah: 1 }));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: MSG.CLOSED });
  });

  it("GET /api/me/pesanan-merchandise -> own orders only, no noHp", async () => {
    const m = barang();
    pesananAda(m.id, { keterangan: "PUNYA SAYA" });
    pesananAda(m.id, { playerId: 8, keterangan: "PUNYA LAIN" });
    const res = await asMember(request(app).get("/api/me/pesanan-merchandise"));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].keterangan).toBe("PUNYA SAYA");
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });

  it("POST /api/me/pesanan-merchandise/:id/batal: own -> 200, other's -> 404", async () => {
    const m = barang({ batasPesan: new Date("2999-01-01T00:00:00Z") });
    const p = pesananAda(m.id);
    const lain = await asLain(request(app).post(`/api/me/pesanan-merchandise/${p.id}/batal`));
    expect(lain.status).toBe(404);
    expect(lain.body).toEqual({ error: MSG.ORDER_NOT_FOUND });
    expect(db.pesanan[0].status).toBe("dipesan");

    const res = await asMember(request(app).post(`/api/me/pesanan-merchandise/${p.id}/batal`));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("dibatalkan");

    const lagi = await asMember(request(app).post(`/api/me/pesanan-merchandise/${p.id}/batal`));
    expect(lagi.status).toBe(409);
    expect(lagi.body).toEqual({ error: MSG.CANCEL_STATUS });
  });

  it("member cannot reach the admin order routes (403)", async () => {
    const m = barang();
    const p = pesananAda(m.id);
    expect((await asMember(request(app).get(`/api/merchandise/${m.id}/pesanan`))).status).toBe(403);
    expect((await asMember(request(app).get(`/api/merchandise/${m.id}/rekap`))).status).toBe(403);
    expect(
      (await asMember(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send({ status: "dibayar", dari: "dipesan" }))).status,
    ).toBe(403);
    expect(
      (await asMember(request(app).post(`/api/merchandise/${m.id}/pesanan/status`).send({ pesananIds: [p.id], dari: "dipesan", ke: "dibayar" })))
        .status,
    ).toBe(403);
    expect(db.pesanan[0].status).toBe("dipesan");
  });
});
