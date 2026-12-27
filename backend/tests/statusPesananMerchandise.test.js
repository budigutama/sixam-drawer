/**
 * Status pesanan merchandise dan rekap (T2, plan
 * docs/rencana/2026-12-14-preorder-merchandise.md): matriks transisi 6x6
 * (S1-S4), update kondisional (S5), massal semua-atau-tidak (S6), penanda
 * perubahan (S7), S8, daftar pesanan admin (endpoint 9) dan rekap R1-R4
 * (endpoint 12), plus routes 9-12 over HTTP.
 *
 * No database: stateful fake Prisma from tests/helpers/fakePrismaMerchandise.js
 * (its $transaction restores the tables when the callback throws). Dummy data.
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
// PO report viewer with every capability (admin): the full, unfiltered view.
const VIEWER_ADMIN_PO = Object.freeze({ id: 1, role: "admin" });
const { TX_OPTIONS } = require("../services/errors.js");
const { MSG } = svc;
const { db, log, txOptions, models } = fake;

const NOW = new Date("2026-12-15T03:00:00Z");
const DEPS = { prisma: fake.prisma, now: NOW };
const ADMIN = { id: 1, role: "admin" };

const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0 },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 7, mustChangePassword: false, tokenVersion: 0 },
];
db.users = USERS;

const STATUS = ["dipesan", "dibayar", "diproduksi", "siap_diambil", "selesai", "dibatalkan"];

// Expected S3/S4 matrix: row = dari, column = ke (same order as STATUS).
const MATRIKS = {
  dipesan: [0, 1, 0, 0, 0, 1],
  dibayar: [1, 0, 1, 0, 0, 1],
  diproduksi: [0, 1, 0, 1, 0, 0],
  siap_diambil: [0, 0, 1, 0, 1, 0],
  selesai: [0, 0, 0, 1, 0, 0],
  dibatalkan: [0, 0, 0, 0, 0, 0],
};
const PASANGAN = STATUS.flatMap((dari) => STATUS.map((ke, j) => [dari, ke, MATRIKS[dari][j] === 1]));

let nextMerchId = 1;
function barang(over = {}) {
  const row = {
    id: nextMerchId++,
    nama: "Kaos Dummy",
    deskripsi: null,
    fotoUrl: null,
    harga: 100000,
    ukuran: ["S", "M", "L"],
    batasPesan: new Date("2026-12-31T16:59:00Z"),
    aktif: true,
    dibuatOleh: 1,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...over,
  };
  db.merchandise.push(row);
  return row;
}

function pesanan(merchandiseId, over = {}) {
  const jumlah = over.jumlah ?? 1;
  const hargaSatuan = over.hargaSatuan ?? 100000;
  const row = {
    id: db.nextPesananId++,
    merchandiseId,
    playerId: 7,
    ukuran: "M",
    jumlah,
    hargaSatuan,
    totalHarga: hargaSatuan * jumlah,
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
  nextMerchId = 1;
  db.players = [
    { id: 7, nama: "Budi Dummy", noHp: "080000000007", isActive: true },
    { id: 8, nama: "andi Dummy", noHp: "080000000008", isActive: true },
    { id: 9, nama: "Citra Dummy", noHp: "080000000009", isActive: false },
  ];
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

const dbOps = () => log.filter((l) => l.op !== "tx-start" && l.op !== "tx-end");

// ---------------------------------------------------------------------------
// S1-S4: transition matrix
// ---------------------------------------------------------------------------
describe("transition matrix 6x6 (pure)", () => {
  it.each(PASANGAN)("%s -> %s allowed: %s", (dari, ke, boleh) => {
    expect(svc.bolehTransisi(dari, ke)).toBe(boleh);
  });

  it("unknown statuses are never allowed", () => {
    expect(svc.bolehTransisi("dipesan", "lunas")).toBe(false);
    expect(svc.bolehTransisi("lunas", "dibayar")).toBe(false);
    expect(svc.bolehTransisi(undefined, "dibayar")).toBe(false);
  });
});

describe("transition matrix 6x6 (ubahPesananAdmin)", () => {
  it.each(PASANGAN)("%s -> %s allowed: %s", async (dari, ke, boleh) => {
    const m = barang();
    const p = pesanan(m.id, { status: dari });
    const call = svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: ke, dari }, DEPS);
    if (boleh) {
      const out = await call;
      expect(out.status).toBe(ke);
      expect(db.pesanan[0]).toMatchObject({ status: ke, statusDiubahOleh: 1 });
      expect(db.pesanan[0].statusDiubahPada).toEqual(NOW);
    } else {
      await expectStatus(call, 400, MSG.TRANSISI_INVALID(dari, ke));
      expect(db.pesanan[0].status).toBe(dari);
      expect(dbOps()).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// Route 10 body + S5 / S7 / S8
// ---------------------------------------------------------------------------
describe("parseBodyUbahPesanan", () => {
  it("status needs dari; invalid values -> 400", () => {
    expect(() => svc.parseBodyUbahPesanan({ status: "dibayar" })).toThrow(MSG.DARI_REQUIRED);
    expect(() => svc.parseBodyUbahPesanan({ status: "lunas", dari: "dipesan" })).toThrow(MSG.STATUS_INVALID);
    expect(() => svc.parseBodyUbahPesanan({ status: "dibayar", dari: "baru" })).toThrow(MSG.DARI_INVALID);
    expect(() => svc.parseBodyUbahPesanan({ status: ["dibayar"], dari: "dipesan" })).toThrow(MSG.STATUS_INVALID);
    expect(() => svc.parseBodyUbahPesanan({ status: "DIBAYAR", dari: "dipesan" })).toThrow(MSG.STATUS_INVALID);
  });

  it("empty or only unknown keys -> 400 Nothing to update; non-object -> 400", () => {
    expect(() => svc.parseBodyUbahPesanan({})).toThrow(MSG.BODY_EMPTY);
    expect(() => svc.parseBodyUbahPesanan({ dari: "dipesan", jumlah: 5, playerId: 8 })).toThrow(MSG.BODY_EMPTY);
    expect(() => svc.parseBodyUbahPesanan([])).toThrow(MSG.BODY_INVALID);
    expect(() => svc.parseBodyUbahPesanan(null)).toThrow(MSG.BODY_INVALID);
  });

  it("catatanAdmin: trimmed, blank/null clears, 200 max, plain text", () => {
    expect(svc.parseBodyUbahPesanan({ catatanAdmin: "  sudah transfer  " })).toEqual({ catatanAdmin: "sudah transfer" });
    expect(svc.parseBodyUbahPesanan({ catatanAdmin: "" })).toEqual({ catatanAdmin: null });
    expect(svc.parseBodyUbahPesanan({ catatanAdmin: null })).toEqual({ catatanAdmin: null });
    expect(svc.parseBodyUbahPesanan({ catatanAdmin: "x".repeat(200) }).catatanAdmin).toHaveLength(200);
    expect(() => svc.parseBodyUbahPesanan({ catatanAdmin: "x".repeat(201) })).toThrow(MSG.CATATAN_INVALID);
    expect(() => svc.parseBodyUbahPesanan({ catatanAdmin: "a\nb" })).toThrow(MSG.CATATAN_INVALID);
    expect(() => svc.parseBodyUbahPesanan({ catatanAdmin: 5 })).toThrow(MSG.CATATAN_INVALID);
  });
});

describe("ubahPesananAdmin (S5, S7, S8)", () => {
  it("S5: conditional update on id + merchandiseId + dari; response is the admin view", async () => {
    const m = barang();
    const p = pesanan(m.id);
    const out = await svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibayar", dari: "dipesan" }, DEPS);
    const upd = log.find((l) => l.op === "pesananMerchandise.updateMany");
    expect(upd.args.where).toEqual({ id: p.id, merchandiseId: m.id, status: "dipesan" });
    expect(Object.keys(out).sort()).toEqual([...svc.FIELD_PESANAN_ADMIN].sort());
    expect(out.pemain).toEqual({ id: 7, nama: "Budi Dummy", noHp: "080000000007" });
  });

  it("S5: stale dari -> 409 STATUS_CHANGED, nothing changed", async () => {
    const m = barang();
    const p = pesanan(m.id, { status: "dibayar" });
    await expectStatus(
      svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibayar", dari: "dipesan" }, DEPS),
      409,
      MSG.STATUS_CHANGED,
    );
    expect(db.pesanan[0]).toMatchObject({ status: "dibayar", statusDiubahOleh: null });
  });

  it("missing order, or order of another item -> 404", async () => {
    const m = barang();
    const lain = barang({ nama: "Jaket Dummy" });
    const p = pesanan(lain.id);
    await expectStatus(
      svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibayar", dari: "dipesan" }, DEPS),
      404,
      MSG.ORDER_NOT_FOUND,
    );
    await expectStatus(svc.ubahPesananAdmin(ADMIN, String(m.id), "999", { catatanAdmin: "x" }, DEPS), 404, MSG.ORDER_NOT_FOUND);
    expect(p.status).toBe("dipesan");
  });

  it("odd ids -> 404 without a query", async () => {
    await expectStatus(svc.ubahPesananAdmin(ADMIN, "abc", "1", { catatanAdmin: "x" }, DEPS), 404);
    await expectStatus(svc.ubahPesananAdmin(ADMIN, "1", "0", { catatanAdmin: "x" }, DEPS), 404, MSG.ORDER_NOT_FOUND);
    await expectStatus(svc.ubahPesananAdmin(ADMIN, "1", "2147483648", { catatanAdmin: "x" }, DEPS), 404);
    expect(dbOps()).toEqual([]);
  });

  it("S7: catatanAdmin alone leaves status and the change marker alone (also on dibatalkan)", async () => {
    const m = barang();
    const p = pesanan(m.id, { status: "dibatalkan" });
    const out = await svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { catatanAdmin: "refund tunai" }, DEPS);
    expect(db.pesanan[0]).toMatchObject({ status: "dibatalkan", catatanAdmin: "refund tunai", statusDiubahOleh: null });
    expect(out.catatanAdmin).toBe("refund tunai");
    const upd = log.find((l) => l.op === "pesananMerchandise.updateMany");
    expect(upd.args.data).toEqual({ catatanAdmin: "refund tunai" });
  });

  it("status + catatanAdmin in one request", async () => {
    const m = barang();
    const p = pesanan(m.id);
    await svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibayar", dari: "dipesan", catatanAdmin: "via transfer" }, DEPS);
    expect(db.pesanan[0]).toMatchObject({ status: "dibayar", catatanAdmin: "via transfer", statusDiubahOleh: 1 });
  });

  it("body fields other than status / dari / catatanAdmin are ignored", async () => {
    const m = barang();
    const p = pesanan(m.id);
    await svc.ubahPesananAdmin(
      ADMIN,
      String(m.id),
      String(p.id),
      { status: "dibayar", dari: "dipesan", jumlah: 20, totalHarga: 1, playerId: 8, statusDiubahOleh: 99 },
      DEPS,
    );
    expect(db.pesanan[0]).toMatchObject({ jumlah: 1, totalHarga: 100000, playerId: 7, statusDiubahOleh: 1 });
  });

  it("S8: status is not locked by batasPesan or aktif", async () => {
    const m = barang({ aktif: false, batasPesan: new Date("2020-01-01T00:00:00Z") });
    const p = pesanan(m.id);
    await svc.ubahPesananAdmin(ADMIN, String(m.id), String(p.id), { status: "dibayar", dari: "dipesan" }, DEPS);
    expect(db.pesanan[0].status).toBe("dibayar");
  });
});

// ---------------------------------------------------------------------------
// S6: bulk
// ---------------------------------------------------------------------------
describe("ubahStatusMassal (S6)", () => {
  it("all match -> { diubah: n }, each with the change marker, in a locked TX", async () => {
    const m = barang();
    const a = pesanan(m.id);
    const b = pesanan(m.id);
    pesanan(m.id); // not in the list: untouched
    const out = await svc.ubahStatusMassal(ADMIN, String(m.id), { pesananIds: [a.id, String(b.id)], dari: "dipesan", ke: "dibayar" }, DEPS);
    expect(out).toEqual({ diubah: 2 });
    expect(db.pesanan.map((p) => p.status)).toEqual(["dibayar", "dibayar", "dipesan"]);
    expect(db.pesanan[0]).toMatchObject({ statusDiubahOleh: 1 });
    expect(db.pesanan[0].statusDiubahPada).toEqual(NOW);
    expect(txOptions).toEqual([TX_OPTIONS]);
    const lock = log.find((l) => l.op === "lock");
    expect(lock).toMatchObject({ inTx: true, values: [m.id] });
  });

  it("one id with another status -> 409 with the count, NOTHING changed", async () => {
    const m = barang();
    const a = pesanan(m.id);
    const b = pesanan(m.id, { status: "dibayar" });
    const c = pesanan(m.id);
    await expectStatus(
      svc.ubahStatusMassal(ADMIN, String(m.id), { pesananIds: [a.id, b.id, c.id], dari: "dipesan", ke: "dibayar" }, DEPS),
      409,
      MSG.MASSAL_TIDAK_COCOK(1, 3),
    );
    expect(db.pesanan.map((p) => p.status)).toEqual(["dipesan", "dibayar", "dipesan"]);
    expect(db.pesanan.every((p) => p.statusDiubahOleh === null)).toBe(true);
    expect(log.some((l) => l.op === "rollback")).toBe(true);
  });

  it("an id of another item or a missing id -> 409, nothing changed", async () => {
    const m = barang();
    const lain = barang({ nama: "Jaket Dummy" });
    const a = pesanan(m.id);
    const x = pesanan(lain.id);
    await expectStatus(
      svc.ubahStatusMassal(ADMIN, String(m.id), { pesananIds: [a.id, x.id, 999], dari: "dipesan", ke: "dibayar" }, DEPS),
      409,
      MSG.MASSAL_TIDAK_COCOK(2, 3),
    );
    expect(db.pesanan.map((p) => p.status)).toEqual(["dipesan", "dipesan"]);
  });

  it("missing item -> 404", async () => {
    await expectStatus(svc.ubahStatusMassal(ADMIN, "42", { pesananIds: [1], dari: "dipesan", ke: "dibayar" }, DEPS), 404);
  });

  it("body validation (before any query)", async () => {
    const ids500 = Array.from({ length: 500 }, (_, i) => i + 1);
    expect(svc.parseBodyMassal({ pesananIds: ids500, dari: "dipesan", ke: "dibayar" }).pesananIds).toHaveLength(500);

    const salah = [
      [{ pesananIds: [], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [...ids500, 501], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: "1,2", dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [1, 1], dari: "dipesan", ke: "dibayar" }, MSG.IDS_DUPLICATE],
      [{ pesananIds: [1, "1"], dari: "dipesan", ke: "dibayar" }, MSG.IDS_DUPLICATE],
      [{ pesananIds: [0], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [-1], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [1.5], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [2147483648], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: ["1e3"], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [null], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [{ id: 1 }], dari: "dipesan", ke: "dibayar" }, MSG.IDS_INVALID],
      [{ pesananIds: [1], ke: "dibayar" }, MSG.DARI_INVALID],
      [{ pesananIds: [1], dari: "dipesan" }, MSG.KE_INVALID],
      [{ pesananIds: [1], dari: "dipesan", ke: "selesai" }, MSG.TRANSISI_INVALID("dipesan", "selesai")],
      [{ pesananIds: [1], dari: "dibatalkan", ke: "dipesan" }, MSG.TRANSISI_INVALID("dibatalkan", "dipesan")],
      [[1, 2], MSG.BODY_INVALID],
    ];
    for (const [body, pesan] of salah) {
      await expectStatus(svc.ubahStatusMassal(ADMIN, "1", body, DEPS), 400, pesan);
    }
    expect(dbOps()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Endpoint 9: admin list
// ---------------------------------------------------------------------------
describe("daftarPesananAdmin", () => {
  it("all orders of the item, oldest first, admin view with pemain { id, nama, noHp }", async () => {
    const m = barang();
    const lain = barang({ nama: "Jaket Dummy" });
    pesanan(m.id, { createdAt: new Date("2026-12-11T00:00:00Z"), playerId: 8, catatanAdmin: "catatan" });
    pesanan(m.id, { createdAt: new Date("2026-12-10T00:00:00Z") });
    pesanan(lain.id);
    const out = await svc.daftarPesananAdmin(VIEWER_ADMIN_PO, String(m.id), {}, DEPS);
    expect(out.map((p) => p.pemain.nama)).toEqual(["Budi Dummy", "andi Dummy"]);
    expect(Object.keys(out[0]).sort()).toEqual([...svc.FIELD_PESANAN_ADMIN].sort());
    expect(out[1]).toMatchObject({ catatanAdmin: "catatan", pemain: { id: 8, nama: "andi Dummy", noHp: "080000000008" } });
  });

  it("?status filter; invalid / repeated -> 400; missing item -> 404", async () => {
    const m = barang();
    pesanan(m.id);
    pesanan(m.id, { status: "dibayar" });
    const out = await svc.daftarPesananAdmin(VIEWER_ADMIN_PO, String(m.id), { status: "dibayar" }, DEPS);
    expect(out.map((p) => p.status)).toEqual(["dibayar"]);
    expect(await svc.daftarPesananAdmin(VIEWER_ADMIN_PO, String(m.id), { status: " " }, DEPS)).toHaveLength(2);
    await expectStatus(svc.daftarPesananAdmin(VIEWER_ADMIN_PO, String(m.id), { status: "lunas" }, DEPS), 400, MSG.STATUS_INVALID);
    await expectStatus(svc.daftarPesananAdmin(VIEWER_ADMIN_PO, String(m.id), { status: ["dipesan", "dibayar"] }, DEPS), 400, MSG.STATUS_INVALID);
    await expectStatus(svc.daftarPesananAdmin(VIEWER_ADMIN_PO, "99", {}, DEPS), 404);
  });
});

// ---------------------------------------------------------------------------
// Endpoint 12: rekap (R1-R4)
// ---------------------------------------------------------------------------
describe("rekap (R1-R4)", () => {
  it("rows in catalog order, old sizes at the end, units per status, totals without dibatalkan", async () => {
    const m = barang({ ukuran: ["S", "M", "L"] });
    pesanan(m.id, { ukuran: "M", jumlah: 2, status: "dipesan" });
    pesanan(m.id, { ukuran: "M", jumlah: 1, status: "dibayar", playerId: 8 });
    pesanan(m.id, { ukuran: "S", jumlah: 3, status: "selesai" });
    pesanan(m.id, { ukuran: "M", jumlah: 4, status: "dibatalkan" });
    pesanan(m.id, { ukuran: "XXL", jumlah: 1, status: "diproduksi", playerId: 9 }); // size removed from catalog
    pesanan(m.id, { ukuran: "BESAR", jumlah: 1, status: "dibatalkan" });

    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.ukuran).toEqual(["S", "M", "L", "BESAR", "XXL"]);
    expect(r.perUkuran.map((b) => b.ukuran)).toEqual(r.ukuran);

    const M = r.perUkuran[1];
    expect(M.perStatus).toEqual({ dipesan: 2, dibayar: 1, diproduksi: 0, siap_diambil: 0, selesai: 0, dibatalkan: 4 });
    expect(M).toMatchObject({
      jumlah: 3,
      jumlahSudahBayar: 1,
      totalHarga: 300000,
      totalHargaSudahBayar: 100000,
      jumlahPesanan: 2,
      dibatalkan: { jumlah: 4, jumlahPesanan: 1, totalHarga: 400000 },
    });
    expect(r.perUkuran[2]).toMatchObject({ ukuran: "L", jumlah: 0, totalHarga: 0 });

    expect(r.total).toMatchObject({
      jumlah: 7,
      jumlahSudahBayar: 5,
      totalHarga: 700000,
      totalHargaSudahBayar: 500000,
      jumlahPesanan: 4,
      dibatalkan: { jumlah: 5, jumlahPesanan: 2, totalHarga: 500000 },
    });
    expect(r.total).not.toHaveProperty("ukuran");
    expect(r.merchandise).toEqual({ id: m.id, nama: "Kaos Dummy", jenis: "lainnya" });
  });

  it("R4: daftarPemesan without dibatalkan, sorted by size row then name (no case), with noHp", async () => {
    const m = barang({ ukuran: ["S", "M"] });
    pesanan(m.id, { ukuran: "M", playerId: 7, keterangan: "BUDI 7" });
    pesanan(m.id, { ukuran: "M", playerId: 8 });
    pesanan(m.id, { ukuran: "S", playerId: 9, jumlah: 2 });
    pesanan(m.id, { ukuran: "S", playerId: 7, status: "dibatalkan" });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.daftarPemesan.map((d) => [d.ukuran, d.pemain.nama])).toEqual([
      ["S", "Citra Dummy"],
      ["M", "andi Dummy"],
      ["M", "Budi Dummy"],
    ]);
    expect(r.daftarPemesan[2]).toEqual({
      pesananId: 1,
      pemain: { id: 7, nama: "Budi Dummy", noHp: "080000000007" },
      ukuran: "M",
      jumlah: 1,
      keterangan: "BUDI 7",
      nomorPunggung: null,
      namaSet: null,
      status: "dipesan",
      hargaSatuan: 100000,
      totalHarga: 100000,
    });
  });

  it("item without sizes -> one null row (also with no orders)", async () => {
    const topi = barang({ ukuran: [] });
    const kosong = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(topi.id), DEPS);
    expect(kosong.ukuran).toEqual([null]);
    expect(kosong.perUkuran[0]).toMatchObject({ ukuran: null, jumlah: 0 });
    expect(kosong.daftarPemesan).toEqual([]);

    pesanan(topi.id, { ukuran: null, jumlah: 2 });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(topi.id), DEPS);
    expect(r.perUkuran[0]).toMatchObject({ ukuran: null, jumlah: 2, totalHarga: 200000 });
  });

  it("uses the stored snapshot price, not the current catalog price", async () => {
    const m = barang({ harga: 999999 });
    pesanan(m.id, { hargaSatuan: 50000, jumlah: 2 });
    const r = await svc.rekapPesanan(VIEWER_ADMIN_PO, String(m.id), DEPS);
    expect(r.total.totalHarga).toBe(100000);
  });

  it("missing item -> 404; odd id -> 404 without a query", async () => {
    await expectStatus(svc.rekapPesanan(VIEWER_ADMIN_PO, "77", DEPS), 404);
    log.length = 0;
    await expectStatus(svc.rekapPesanan(VIEWER_ADMIN_PO, "x", DEPS), 404);
    expect(dbOps()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// HTTP (routes 9-12)
// ---------------------------------------------------------------------------
describe("HTTP routes 9-12 (admin)", () => {
  const SECRET = "dummy-jwt-secret-for-status-tests";
  let app;
  let savedSecret;
  const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
  const asAdmin = (r) => r.set("Authorization", `Bearer ${token(USERS[0])}`);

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

  it("POST .../pesanan/status reaches the bulk handler, not the order create route", async () => {
    const m = barang();
    const p = pesanan(m.id);
    const res = await asAdmin(
      request(app).post(`/api/merchandise/${m.id}/pesanan/status`).send({ pesananIds: [p.id], dari: "dipesan", ke: "dibayar" }),
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { diubah: 1 } });
    expect(db.pesanan).toHaveLength(1);
    expect(db.pesanan[0].status).toBe("dibayar");
  });

  it("bulk mismatch -> 409 { error }", async () => {
    const m = barang();
    const p = pesanan(m.id, { status: "selesai" });
    const res = await asAdmin(
      request(app).post(`/api/merchandise/${m.id}/pesanan/status`).send({ pesananIds: [p.id], dari: "dipesan", ke: "dibayar" }),
    );
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: MSG.MASSAL_TIDAK_COCOK(1, 1) });
  });

  it("PUT .../pesanan/:pesananId: 200, stale -> 409, skip -> 400", async () => {
    const m = barang();
    const p = pesanan(m.id);
    const ok = await asAdmin(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send({ status: "dibayar", dari: "dipesan" }));
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe("dibayar");
    const stale = await asAdmin(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send({ status: "dibayar", dari: "dipesan" }));
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ error: MSG.STATUS_CHANGED });
    const skip = await asAdmin(request(app).put(`/api/merchandise/${m.id}/pesanan/${p.id}`).send({ status: "selesai", dari: "dibayar" }));
    expect(skip.status).toBe(400);
    expect(skip.body).toEqual({ error: MSG.TRANSISI_INVALID("dibayar", "selesai") });
  });

  it("GET .../pesanan and .../rekap for admin include noHp", async () => {
    const m = barang();
    pesanan(m.id);
    const list = await asAdmin(request(app).get(`/api/merchandise/${m.id}/pesanan?status=dipesan`));
    expect(list.status).toBe(200);
    expect(list.body.data[0].pemain.noHp).toBe("080000000007");
    const rekap = await asAdmin(request(app).get(`/api/merchandise/${m.id}/rekap`));
    expect(rekap.status).toBe(200);
    expect(rekap.body.data.daftarPemesan[0].pemain.noHp).toBe("080000000007");
    const bad = await asAdmin(request(app).get(`/api/merchandise/${m.id}/pesanan?status=lunas`));
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: MSG.STATUS_INVALID });
  });

  it("models used by status changes are only merchandise / pesananMerchandise", async () => {
    const m = barang();
    const p = pesanan(m.id);
    models.pesananMerchandise.updateMany.mockClear();
    await svc.ubahStatusMassal(ADMIN, String(m.id), { pesananIds: [p.id], dari: "dipesan", ke: "dibayar" }, DEPS);
    const dipakai = new Set(log.filter((l) => l.op.includes(".")).map((l) => l.op.split(".")[0]));
    expect([...dipakai].every((x) => ["merchandise", "pesananMerchandise", "user"].includes(x))).toBe(true);
  });
});
