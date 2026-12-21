/**
 * Merchandise katalog (T1, plan docs/rencana/2026-12-14-preorder-merchandise.md):
 * validators K2-K7, member visibility, K8, K9, K10, lock order, white lists
 * per role, and routes 1-5 over HTTP.
 *
 * No database: a stateful fake Prisma is placed in require.cache for
 * services/database.js BEFORE any service or server.js is loaded (same
 * technique as accessControl.test.js). Service calls also get it through
 * `deps.prisma`, plus a fixed clock through `deps.now`. All data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");

// ---------------------------------------------------------------------------
// Stateful fake Prisma
// ---------------------------------------------------------------------------
const db = { merchandise: [], pesanan: [], nextId: 1 };
const log = []; // { op, ... } in call order
const txOptions = [];

const toMs = (v) => (v instanceof Date ? v.getTime() : v);

function cocokNilai(nilai, syarat) {
  if (syarat !== null && typeof syarat === "object" && !(syarat instanceof Date) && !Array.isArray(syarat)) {
    if ("in" in syarat && !syarat.in.includes(nilai)) return false;
    if ("not" in syarat && nilai === syarat.not) return false;
    if ("gt" in syarat && !(toMs(nilai) > toMs(syarat.gt))) return false;
    if ("lte" in syarat && !(toMs(nilai) <= toMs(syarat.lte))) return false;
    return true;
  }
  return toMs(nilai) === toMs(syarat);
}

function cocok(row, where = {}) {
  return Object.entries(where).every(([k, v]) => {
    if (k === "AND") return v.every((w) => cocok(row, w));
    if (k === "OR") return v.some((w) => cocok(row, w));
    return cocokNilai(row[k], v);
  });
}

function pilih(row, select) {
  if (!row) return null;
  if (!select) return structuredClone(row);
  const out = {};
  for (const [k, on] of Object.entries(select)) if (on) out[k] = structuredClone(row[k]);
  return out;
}

let inTx = false;
const model = (name, impl) =>
  new Proxy(
    {},
    {
      get(target, method) {
        if (typeof method !== "string") return undefined;
        if (!target[method]) {
          target[method] = vi.fn(async (args = {}) => {
            log.push({ op: `${name}.${method}`, args, inTx });
            if (impl[method]) return impl[method](args);
            if (method === "findMany" || method === "groupBy") return [];
            if (method === "count") return 0;
            if (method === "findUnique" || method === "findFirst") return null;
            return {};
          });
        }
        return target[method];
      },
    },
  );

const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0 },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 7, mustChangePassword: false, tokenVersion: 0 },
];

const models = {
  merchandise: model("merchandise", {
    findUnique: ({ where, select }) => pilih(db.merchandise.find((r) => r.id === where.id), select),
    findMany: ({ where, select }) => db.merchandise.filter((r) => cocok(r, where)).map((r) => pilih(r, select)),
    create: ({ data, select }) => {
      const now = new Date("2026-12-15T00:00:00Z");
      const row = { id: db.nextId++, createdAt: now, updatedAt: now, ...structuredClone(data) };
      db.merchandise.push(row);
      return pilih(row, select);
    },
    update: ({ where, data, select }) => {
      const row = db.merchandise.find((r) => r.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      Object.assign(row, structuredClone(data));
      return pilih(row, select);
    },
    delete: ({ where }) => {
      const i = db.merchandise.findIndex((r) => r.id === where.id);
      if (i < 0) throw Object.assign(new Error("not found"), { code: "P2025" });
      if (db.pesanan.some((p) => p.merchandiseId === where.id)) {
        throw Object.assign(new Error("fk"), { code: "P2003" });
      }
      return db.merchandise.splice(i, 1)[0];
    },
  }),
  pesananMerchandise: model("pesananMerchandise", {
    count: ({ where }) => db.pesanan.filter((p) => cocok(p, where)).length,
    groupBy: ({ where }) => {
      const per = new Map();
      for (const p of db.pesanan.filter((x) => cocok(x, where))) {
        per.set(p.merchandiseId, (per.get(p.merchandiseId) || 0) + 1);
      }
      return [...per].map(([merchandiseId, n]) => ({ merchandiseId, _count: { _all: n } }));
    },
  }),
  user: model("user", {
    findUnique: ({ where }) => USERS.find((u) => u.id === where.id) || null,
  }),
};

const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (fn, opts) => {
          txOptions.push(opts);
          log.push({ op: "tx-start" });
          inTx = true;
          try {
            return await fn(fakePrisma);
          } finally {
            inTx = false;
            log.push({ op: "tx-end" });
          }
        };
      }
      if (prop === "$queryRaw") {
        return async (strings, ...values) => {
          log.push({ op: "lock", sql: strings.join("?"), values, inTx });
          return [];
        };
      }
      if (prop.startsWith("$")) return async () => undefined;
      if (!models[prop]) models[prop] = model(prop, {});
      return models[prop];
    },
  },
);

{
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
}

const svc = require("../services/merchandiseService.js");
const { TX_OPTIONS } = require("../services/errors.js");
const { MSG } = svc;

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-15T03:00:00Z"); // 10:00 WIB
const DEPS = { prisma: fakePrisma, now: NOW };
const ADMIN = { id: 1, role: "admin" };
const MEMBER = { id: 2, role: "user", playerId: 7 };

function barang(over = {}) {
  const row = {
    id: db.nextId++,
    nama: "Kaos Dummy",
    deskripsi: null,
    fotoUrl: null,
    harga: 150000,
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

let pesananId = 1;
function pesanan(merchandiseId, over = {}) {
  const row = {
    id: pesananId++,
    merchandiseId,
    playerId: 7,
    ukuran: "M",
    jumlah: 1,
    hargaSatuan: 150000,
    totalHarga: 150000,
    status: "dipesan",
    ...over,
  };
  db.pesanan.push(row);
  return row;
}

beforeEach(() => {
  db.merchandise = [];
  db.pesanan = [];
  db.nextId = 1;
  log.length = 0;
  txOptions.length = 0;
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

function expect400(fn, message) {
  let err;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err, "expected a 400").toBeDefined();
  expect(err.status).toBe(400);
  if (message !== undefined) expect(err.message).toBe(message);
}

// ---------------------------------------------------------------------------
// K2: nama, deskripsi
// ---------------------------------------------------------------------------
describe("K2 nama", () => {
  it("trims and accepts 1..100 code points", () => {
    expect(svc.validasiNama("  Kaos Latihan  ")).toBe("Kaos Latihan");
    expect(svc.validasiNama("a")).toBe("a");
    expect(svc.validasiNama("x".repeat(100))).toHaveLength(100);
    // 100 emoji = 100 code points (Postgres char_length), 200 UTF-16 units
    expect(svc.validasiNama("⚽".repeat(100))).toBe("⚽".repeat(100));
    expect(svc.validasiNama("\u{1F455}".repeat(100))).toBe("\u{1F455}".repeat(100));
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["number", 123],
    ["array", ["Kaos"]],
    ["object", { nama: "Kaos" }],
    ["empty", ""],
    ["spaces", "    "],
    ["101 chars", "x".repeat(101)],
    ["101 emoji", "\u{1F455}".repeat(101)],
    ["newline", "Kaos\nLatihan"],
    ["tab", "Kaos\tLatihan"],
    ["NUL", "Kaos\u0000"],
    ["DEL", "Kaos\u007f"],
    ["C1 control", "Kaos\u0085"],
    ["zero-width space", "Ka​os"],
    ["BOM only", "﻿"],
    ["BOM prefix", "﻿Kaos"],
    ["RTL override", "Kaos‮"],
    ["bidi isolate", "⁦Kaos"],
    ["soft hyphen only", "­­"],
    ["Hangul filler only", "ㅤ"],
    ["Braille blank only", "⠀ ⠀"],
    ["lone high surrogate", "Kaos\ud800"],
    ["lone low surrogate", "\udc00"],
  ])("rejects %s", (_l, value) => {
    expect400(() => svc.validasiNama(value), MSG.NAMA_INVALID);
  });
});

describe("K2 deskripsi", () => {
  it("is optional: absent, null, empty and blank -> null", () => {
    expect(svc.validasiDeskripsi(undefined)).toBeNull();
    expect(svc.validasiDeskripsi(null)).toBeNull();
    expect(svc.validasiDeskripsi("")).toBeNull();
    expect(svc.validasiDeskripsi("  \n \r\n ")).toBeNull();
  });

  it("keeps newlines, normalizes CRLF / CR, trims the ends", () => {
    expect(svc.validasiDeskripsi("  Bahan katun\r\nSablon depan\rLengan pendek \n")).toBe(
      "Bahan katun\nSablon depan\nLengan pendek",
    );
    expect(svc.validasiDeskripsi("x".repeat(1000))).toHaveLength(1000);
  });

  it.each([
    ["number", 5],
    ["array", ["a"]],
    ["object", {}],
    ["boolean", true],
    ["1001 chars", "x".repeat(1001)],
    ["tab", "a\tb"],
    ["NUL", "a\u0000b"],
    ["vertical tab", "a\u000bb"],
    ["zero-width joiner", "a‍b"],
    ["RTL override", "a‮b"],
    ["only invisible", "­\nㅤ"],
    ["lone surrogate", "a\ud83d"],
  ])("rejects %s", (_l, value) => {
    expect400(() => svc.validasiDeskripsi(value), MSG.DESKRIPSI_INVALID);
  });
});

// ---------------------------------------------------------------------------
// K3: fotoUrl (validasiUrl from dokumentasiService)
// ---------------------------------------------------------------------------
describe("K3 fotoUrl", () => {
  it("null / empty / blank -> null", () => {
    expect(svc.validasiFotoUrl(undefined)).toBeNull();
    expect(svc.validasiFotoUrl(null)).toBeNull();
    expect(svc.validasiFotoUrl("")).toBeNull();
    expect(svc.validasiFotoUrl("   ")).toBeNull();
  });

  it("accepts https and returns the normalized href", () => {
    expect(svc.validasiFotoUrl("https://IMG.Example.com/kaos.jpg")).toBe("https://img.example.com/kaos.jpg");
    expect(svc.validasiFotoUrl("https://img.example.com")).toBe("https://img.example.com/");
  });

  it.each([
    ["http", "http://img.example.com/kaos.jpg"],
    ["uppercase scheme", "HTTPS://img.example.com/kaos.jpg"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:image/png;base64,AAAA"],
    ["protocol-relative", "//img.example.com/kaos.jpg"],
    ["userinfo", "https://user:pass@img.example.com/kaos.jpg"],
    ["at sign only", "https://@img.example.com/"],
    ["leading space", " https://img.example.com/kaos.jpg"],
    ["inner space", "https://img.example.com/ka os.jpg"],
    ["tab trick", "https://img.exa\tmple.com/"],
    ["backslash", "https:\\\\img.example.com"],
    ["zero-width", "https://img.example.com/​"],
    ["no host", "https:///kaos.jpg"],
    ["number", 42],
    ["array", ["https://img.example.com/"]],
    ["object", { href: "https://img.example.com/" }],
  ])("rejects %s", (_l, value) => {
    expect400(() => svc.validasiFotoUrl(value), MSG.FOTO_URL_INVALID);
  });

  it("too long -> fotoUrl message (not the dokumentasi 'url' message)", () => {
    const panjang = `https://img.example.com/${"a".repeat(2100)}`;
    expect400(() => svc.validasiFotoUrl(panjang), MSG.FOTO_URL_TOO_LONG);
  });
});

// ---------------------------------------------------------------------------
// K5: harga
// ---------------------------------------------------------------------------
describe("K5 harga", () => {
  it.each([
    [0, 0],
    [10000000, 10000000],
    [150000, 150000],
    ["150000", 150000],
    [" 25000 ", 25000],
    ["0", 0],
    ["000150", 150],
    [-0, 0],
  ])("accepts %j -> %j", (input, out) => {
    expect(Object.is(svc.validasiHarga(input), out)).toBe(true);
  });

  it.each([
    ["negative", -1],
    ["too large", 10000001],
    ["decimal", 1.5],
    ["decimal string", "1.5"],
    ["exponent string", "1e5"],
    ["negative string", "-5"],
    ["plus string", "+5"],
    ["hex string", "0x10"],
    ["thousands separator", "150.000"],
    ["huge digit string", "9".repeat(400)],
    ["empty", ""],
    ["blank", "  "],
    ["null", null],
    ["missing", undefined],
    ["boolean", true],
    ["array", [100]],
    ["object", { harga: 100 }],
    ["NaN", NaN],
    ["Infinity", Infinity],
  ])("rejects %s", (_l, value) => {
    expect400(() => svc.validasiHarga(value), MSG.HARGA_INVALID);
  });
});

// ---------------------------------------------------------------------------
// K4: ukuran
// ---------------------------------------------------------------------------
describe("K4 ukuran", () => {
  it("empty array = item without sizes", () => {
    expect(svc.validasiUkuran([])).toEqual([]);
  });

  it("keeps order and spelling, trims, collapses inner spaces", () => {
    expect(svc.validasiUkuran(["XXL", " s ", "M", "All  Size", "S/M", "3XL", "38-40"])).toEqual([
      "XXL",
      "s",
      "M",
      "All Size",
      "S/M",
      "3XL",
      "38-40",
    ]);
  });

  it("accepts 15 items, each up to 10 characters", () => {
    const lima15 = Array.from({ length: 15 }, (_, i) => `U${i}`);
    expect(svc.validasiUkuran(lima15)).toEqual(lima15);
    expect(svc.validasiUkuran(["ABCDEFGHIJ"])).toEqual(["ABCDEFGHIJ"]);
  });

  it.each([
    ["exact duplicate", ["M", "M"]],
    ["case duplicate", ["xl", "XL"]],
    ["duplicate after trim", ["L", " L "]],
    ["duplicate after space collapse", ["All Size", "all  size"]],
  ])("rejects %s with the duplicate message", (_l, value) => {
    expect400(() => svc.validasiUkuran(value), MSG.UKURAN_DUPLICATE);
  });

  it.each([
    ["not an array (string)", "S,M,L"],
    ["null", null],
    ["missing", undefined],
    ["object", { 0: "S", length: 1 }],
    ["16 items", Array.from({ length: 16 }, (_, i) => `U${i}`)],
    ["very long array", new Array(100000).fill("S")],
    ["11 characters", ["ABCDEFGHIJK"]],
    ["empty item", [""]],
    ["blank item", ["   "]],
    ["null item", [null]],
    ["number item", [42]],
    ["nested array", [["S"]]],
    ["object item", [{ ukuran: "S" }]],
    ["symbol char", ["XL!"]],
    ["quote", ["X'L"]],
    ["html", ["<b>"]],
    ["non-ASCII letter", ["Ü"]],
    ["tab", ["\tXL"]],
    ["newline", ["X\nL"]],
    ["BOM", ["﻿XL"]],
    ["zero-width", ["X​L"]],
    ["non-breaking space", ["X L"]],
  ])("rejects %s", (_l, value) => {
    expect400(() => svc.validasiUkuran(value), MSG.UKURAN_INVALID);
  });
});

// ---------------------------------------------------------------------------
// K6: batasPesan
// ---------------------------------------------------------------------------
describe("K6 batasPesan", () => {
  it.each([
    ["date only = 00:00 WIB", "2026-12-20", "2026-12-19T17:00:00.000Z"],
    ["no offset = WIB", "2026-12-20T18:00", "2026-12-20T11:00:00.000Z"],
    ["space separator", "2026-12-20 18:00:30", "2026-12-20T11:00:30.000Z"],
    ["Z", "2026-12-20T18:00:00Z", "2026-12-20T18:00:00.000Z"],
    ["+07:00", "2026-12-20T18:00:00+07:00", "2026-12-20T11:00:00.000Z"],
    ["-0300", "2026-12-20T18:00-0300", "2026-12-20T21:00:00.000Z"],
    ["milliseconds", "2026-12-20T18:00:00.123Z", "2026-12-20T18:00:00.123Z"],
    ["past is allowed", "2001-01-01", "2000-12-31T17:00:00.000Z"],
    ["year 2000", "2000-01-01T07:00", "2000-01-01T00:00:00.000Z"],
    ["year 2999", "2999-12-31T23:59", "2999-12-31T16:59:00.000Z"],
    ["leap day", "2028-02-29", "2028-02-28T17:00:00.000Z"],
    ["surrounding spaces", "  2026-12-20  ", "2026-12-19T17:00:00.000Z"],
  ])("%s", (_l, input, iso) => {
    expect(svc.validasiBatasPesan(input).toISOString()).toBe(iso);
  });

  it.each([
    ["year 3000", "3000-01-01"],
    ["year 1999", "1999-12-31T23:59Z"],
    ["Feb 30", "2026-02-30"],
    ["Feb 29 non-leap", "2027-02-29"],
    ["month 13", "2026-13-01"],
    ["hour 24", "2026-12-20T24:00"],
    ["minute 60", "2026-12-20T18:60"],
    ["offset hour 24", "2026-12-20T18:00+24:00"],
    ["text", "besok"],
    ["empty", ""],
    ["blank", "   "],
    ["Indonesian format", "20/12/2026"],
    ["epoch number", 1798000000000],
    ["null", null],
    ["missing", undefined],
    ["Date object", new Date("2026-12-20T00:00:00Z")],
    ["array", ["2026-12-20"]],
    ["object", { tanggal: "2026-12-20" }],
    ["trailing garbage", "2026-12-20T18:00Zabc"],
    ["six-digit year", "+02026-12-20"],
  ])("rejects %s", (_l, value) => {
    expect400(() => svc.validasiBatasPesan(value), MSG.BATAS_PESAN_INVALID);
  });
});

// ---------------------------------------------------------------------------
// K7: aktif + body parsing
// ---------------------------------------------------------------------------
describe("K7 aktif and body parsing", () => {
  it("aktif is a strict boolean", () => {
    expect(svc.validasiAktif(true)).toBe(true);
    expect(svc.validasiAktif(false)).toBe(false);
    for (const v of ["true", "false", 1, 0, null, "", [], {}, "ya"]) {
      expect400(() => svc.validasiAktif(v), MSG.AKTIF_INVALID);
    }
  });

  const VALID = { nama: "Kaos Dummy", harga: 150000, ukuran: ["S", "M"], batasPesan: "2026-12-31" };

  it("create: aktif defaults to false, deskripsi/fotoUrl to null", () => {
    expect(svc.parseBodyBuat(VALID)).toEqual({
      nama: "Kaos Dummy",
      deskripsi: null,
      fotoUrl: null,
      harga: 150000,
      ukuran: ["S", "M"],
      batasPesan: new Date("2026-12-30T17:00:00.000Z"),
      aktif: false,
      jenis: "lainnya",
    });
  });

  it("create: unknown and dangerous keys are ignored", () => {
    const body = JSON.parse(
      JSON.stringify({ ...VALID, id: 99, dibuatOleh: 42, createdAt: "2000-01-01", jumlahPesananAktif: 5 }).replace(
        /^\{/,
        '{"__proto__":{"aktif":true},"constructor":{"x":1},',
      ),
    );
    const data = svc.parseBodyBuat(body);
    expect(Object.keys(data).sort()).toEqual(["aktif", "batasPesan", "deskripsi", "fotoUrl", "harga", "jenis", "nama", "ukuran"]);
    expect(data.aktif).toBe(false);
    expect({}.aktif).toBeUndefined();
  });

  it.each(["nama", "harga", "ukuran", "batasPesan"])("create: missing %s -> 400", (key) => {
    const body = { ...VALID };
    delete body[key];
    expect400(() => svc.parseBodyBuat(body));
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["array", [VALID]],
    ["string", "nama=Kaos"],
    ["number", 1],
  ])("body %s -> 400", (_l, body) => {
    expect400(() => svc.parseBodyBuat(body), MSG.BODY_INVALID);
    expect400(() => svc.parseBodyUbah(body), MSG.BODY_INVALID);
  });

  it("update: empty or only unknown keys -> 400 Nothing to update", () => {
    expect400(() => svc.parseBodyUbah({}), MSG.BODY_EMPTY);
    expect400(() => svc.parseBodyUbah({ id: 5, dibuatOleh: 1, aktif: undefined }), MSG.BODY_EMPTY);
  });

  it("update: required fields cannot be cleared, optional ones can", () => {
    expect400(() => svc.parseBodyUbah({ nama: null }), MSG.NAMA_INVALID);
    expect400(() => svc.parseBodyUbah({ harga: null }), MSG.HARGA_INVALID);
    expect400(() => svc.parseBodyUbah({ ukuran: null }), MSG.UKURAN_INVALID);
    expect400(() => svc.parseBodyUbah({ batasPesan: null }), MSG.BATAS_PESAN_INVALID);
    expect400(() => svc.parseBodyUbah({ aktif: null }), MSG.AKTIF_INVALID);
    expect(svc.parseBodyUbah({ deskripsi: null, fotoUrl: "" })).toEqual({ deskripsi: null, fotoUrl: null });
  });

  it("?status filter", () => {
    expect(svc.validasiFilterStatus(undefined)).toBeNull();
    expect(svc.validasiFilterStatus("")).toBeNull();
    expect(svc.validasiFilterStatus("buka")).toBe("buka");
    expect(svc.validasiFilterStatus("tutup")).toBe("tutup");
    for (const v of ["BUKA", "semua", ["buka"], { a: 1 }]) {
      expect400(() => svc.validasiFilterStatus(v), MSG.STATUS_FILTER_INVALID);
    }
  });
});

// ---------------------------------------------------------------------------
// Visibility and white lists (endpoints 1-2)
// ---------------------------------------------------------------------------
describe("list and detail per role", () => {
  function seed() {
    const buka = barang({ nama: "Kaos Buka", batasPesan: new Date("2026-12-31T00:00:00Z") });
    const tutup = barang({ nama: "Topi Tutup", ukuran: [], batasPesan: new Date("2026-12-01T00:00:00Z") });
    const nonaktif = barang({ nama: "Jaket Draft", aktif: false });
    // exactly at now: closed (now < batasPesan is false)
    const tepat = barang({ nama: "Syal Tepat", batasPesan: new Date(NOW.getTime()) });
    pesanan(buka.id, { status: "dipesan" });
    pesanan(buka.id, { status: "dibayar" });
    pesanan(buka.id, { status: "dibatalkan" });
    pesanan(nonaktif.id, { status: "dipesan" });
    return { buka, tutup, nonaktif, tepat };
  }

  it("member: only active items, member fields only, dibuka computed", async () => {
    const { buka, tutup, tepat } = seed();
    const list = await svc.daftarMerchandise(MEMBER, {}, DEPS);
    expect(list.map((x) => x.id).sort()).toEqual([buka.id, tutup.id, tepat.id].sort());
    for (const item of list) {
      expect(Object.keys(item).sort()).toEqual([...svc.FIELD_MEMBER].sort());
      expect(item).not.toHaveProperty("dibuatOleh");
      expect(item).not.toHaveProperty("aktif");
      expect(item).not.toHaveProperty("jumlahPesananAktif");
    }
    const byId = Object.fromEntries(list.map((x) => [x.id, x]));
    expect(byId[buka.id].dibuka).toBe(true);
    expect(byId[tutup.id].dibuka).toBe(false);
    expect(byId[tepat.id].dibuka).toBe(false);
    // the query itself never selects admin columns for a member
    const q = log.find((e) => e.op === "merchandise.findMany");
    expect(q.args.select).toEqual(svc.SELECT_MEMBER);
    expect(q.args.select).not.toHaveProperty("dibuatOleh");
    expect(JSON.stringify(q.args.where)).toContain('"aktif":true');
    // no order counts are read for members
    expect(log.some((e) => e.op.startsWith("pesananMerchandise."))).toBe(false);
  });

  it("member: an inactive row is dropped even if the query returned it", async () => {
    seed();
    models.merchandise.findMany.mockImplementationOnce(async ({ select }) => db.merchandise.map((r) => pilih(r, select)));
    const list = await svc.daftarMerchandise(MEMBER, {}, DEPS);
    expect(list.some((x) => x.nama === "Jaket Draft")).toBe(false);
  });

  it("admin: all items, admin fields, jumlahPesananAktif without dibatalkan", async () => {
    const { buka, nonaktif, tutup } = seed();
    const list = await svc.daftarMerchandise(ADMIN, {}, DEPS);
    expect(list).toHaveLength(4);
    for (const item of list) expect(Object.keys(item).sort()).toEqual([...svc.FIELD_ADMIN].sort());
    const byId = Object.fromEntries(list.map((x) => [x.id, x]));
    expect(byId[buka.id].jumlahPesananAktif).toBe(2);
    expect(byId[nonaktif.id].jumlahPesananAktif).toBe(1);
    expect(byId[tutup.id].jumlahPesananAktif).toBe(0);
    expect(byId[nonaktif.id].aktif).toBe(false);
    expect(byId[nonaktif.id].dibuka).toBe(false); // inactive is never open
    expect(byId[buka.id].dibuatOleh).toBe(1);
  });

  it("?status=buka / tutup per role", async () => {
    const { buka, tutup, nonaktif, tepat } = seed();
    const ids = (l) => l.map((x) => x.id).sort();
    expect(ids(await svc.daftarMerchandise(MEMBER, { status: "buka" }, DEPS))).toEqual([buka.id]);
    expect(ids(await svc.daftarMerchandise(MEMBER, { status: "tutup" }, DEPS))).toEqual([tutup.id, tepat.id].sort());
    expect(ids(await svc.daftarMerchandise(ADMIN, { status: "buka" }, DEPS))).toEqual([buka.id]);
    expect(ids(await svc.daftarMerchandise(ADMIN, { status: "tutup" }, DEPS))).toEqual(
      [tutup.id, nonaktif.id, tepat.id].sort(),
    );
    await expectStatus(svc.daftarMerchandise(MEMBER, { status: "all" }, DEPS), 400, MSG.STATUS_FILTER_INVALID);
  });

  it("detail: member gets 404 for an inactive item, same as a missing one", async () => {
    const { buka, nonaktif } = seed();
    const item = await svc.ambilMerchandise(MEMBER, String(buka.id), DEPS);
    expect(Object.keys(item).sort()).toEqual([...svc.FIELD_MEMBER].sort());
    await expectStatus(svc.ambilMerchandise(MEMBER, String(nonaktif.id), DEPS), 404, MSG.NOT_FOUND);
    await expectStatus(svc.ambilMerchandise(MEMBER, "999", DEPS), 404, MSG.NOT_FOUND);
    const adminItem = await svc.ambilMerchandise(ADMIN, String(nonaktif.id), DEPS);
    expect(adminItem.aktif).toBe(false);
    expect(adminItem.jumlahPesananAktif).toBe(1);
  });

  it.each(["0", "-1", "abc", "1.5", "1e3", " 1", "2147483648", "99999999999999999999", "", "0x1"])(
    "id %j -> 404 without any query",
    async (id) => {
      await expectStatus(svc.ambilMerchandise(MEMBER, id, DEPS), 404, MSG.NOT_FOUND);
      await expectStatus(svc.ubahMerchandise(ADMIN, id, { nama: "X" }, DEPS), 404, MSG.NOT_FOUND);
      await expectStatus(svc.hapusMerchandise(ADMIN, id, DEPS), 404, MSG.NOT_FOUND);
      expect(log).toHaveLength(0);
    },
  );
});

// ---------------------------------------------------------------------------
// Create (endpoint 3)
// ---------------------------------------------------------------------------
describe("create", () => {
  it("stores the actor as dibuatOleh, ignores body ids, returns the admin view", async () => {
    const item = await svc.buatMerchandise(
      ADMIN,
      {
        nama: " Kaos Dummy ",
        harga: "125000",
        ukuran: ["S", "M"],
        batasPesan: "2026-12-31T23:59",
        id: 77,
        dibuatOleh: 99,
        aktif: true,
        fotoUrl: "https://img.example.com/kaos.jpg",
      },
      DEPS,
    );
    expect(item).toMatchObject({
      nama: "Kaos Dummy",
      harga: 125000,
      ukuran: ["S", "M"],
      aktif: true,
      dibuka: true,
      dibuatOleh: 1,
      jumlahPesananAktif: 0,
      fotoUrl: "https://img.example.com/kaos.jpg",
    });
    expect(item.id).not.toBe(77);
    expect(item.batasPesan.toISOString()).toBe("2026-12-31T16:59:00.000Z");
    const create = log.find((e) => e.op === "merchandise.create");
    expect(create.args.data.dibuatOleh).toBe(1);
    expect(create.args.data).not.toHaveProperty("id");
  });

  it("invalid body -> 400, nothing written", async () => {
    await expectStatus(svc.buatMerchandise(ADMIN, { nama: "Kaos" }, DEPS), 400);
    expect(log.some((e) => e.op === "merchandise.create")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Update (endpoint 4): lock order, K8, K9
// ---------------------------------------------------------------------------
describe("update", () => {
  it("locks the row first (FOR UPDATE, bound id), writes in the tx, reads after commit", async () => {
    const row = barang();
    await svc.ubahMerchandise(ADMIN, String(row.id), { nama: "Kaos Baru" }, DEPS);
    const ops = log.map((e) => e.op);
    expect(ops[0]).toBe("tx-start");
    expect(ops[1]).toBe("lock");
    expect(log[1].sql).toMatch(/SELECT id FROM merchandise WHERE id = \? FOR UPDATE/);
    expect(log[1].values).toEqual([row.id]);
    expect(ops[2]).toBe("merchandise.findUnique");
    const iUpdate = ops.indexOf("merchandise.update");
    const iEnd = ops.indexOf("tx-end");
    expect(iUpdate).toBeGreaterThan(1);
    expect(iUpdate).toBeLessThan(iEnd);
    // response read with the plain client after commit
    expect(ops.slice(iEnd + 1)).toContain("merchandise.findUnique");
    expect(log.slice(iEnd + 1).every((e) => !e.inTx)).toBe(true);
    expect(txOptions).toEqual([TX_OPTIONS]);
  });

  it("missing item -> 404, nothing written", async () => {
    await expectStatus(svc.ubahMerchandise(ADMIN, "42", { nama: "X" }, DEPS), 404, MSG.NOT_FOUND);
    expect(log.some((e) => e.op === "merchandise.update")).toBe(false);
  });

  it("K8: a new harga never touches existing orders (snapshot)", async () => {
    const row = barang({ harga: 150000 });
    const p = pesanan(row.id, { hargaSatuan: 150000, totalHarga: 300000, jumlah: 2 });
    const item = await svc.ubahMerchandise(ADMIN, String(row.id), { harga: 175000 }, DEPS);
    expect(item.harga).toBe(175000);
    expect(db.pesanan.find((x) => x.id === p.id)).toMatchObject({ hargaSatuan: 150000, totalHarga: 300000 });
    expect(log.some((e) => e.op.startsWith("pesananMerchandise.") && !["count", "groupBy"].some((m) => e.op.endsWith(m)))).toBe(
      false,
    );
  });

  it("K8: batasPesan may change anytime, also to the past with orders", async () => {
    const row = barang();
    pesanan(row.id);
    const item = await svc.ubahMerchandise(ADMIN, String(row.id), { batasPesan: "2020-01-01" }, DEPS);
    expect(item.dibuka).toBe(false);
  });

  it("K9: removing a size that has an active order -> 409, nothing written", async () => {
    const row = barang({ ukuran: ["S", "M", "L"] });
    pesanan(row.id, { ukuran: "M", status: "diproduksi" });
    await expectStatus(svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: ["S", "L"] }, DEPS), 409, MSG.UKURAN_DIPAKAI);
    expect(row.ukuran).toEqual(["S", "M", "L"]);
    expect(log.some((e) => e.op === "merchandise.update")).toBe(false);
  });

  it("K9: a case change renames the size -> 409 when it has active orders", async () => {
    const row = barang({ ukuran: ["S", "M"] });
    pesanan(row.id, { ukuran: "M" });
    await expectStatus(svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: ["S", "m"] }, DEPS), 409, MSG.UKURAN_DIPAKAI);
  });

  it("K9: removing a size whose orders are all dibatalkan is allowed", async () => {
    const row = barang({ ukuran: ["S", "M"] });
    pesanan(row.id, { ukuran: "M", status: "dibatalkan" });
    pesanan(row.id, { ukuran: "S", status: "dipesan" });
    const item = await svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: ["S", "XL"] }, DEPS);
    expect(item.ukuran).toEqual(["S", "XL"]);
  });

  it("K9: reordering and adding sizes with active orders is allowed", async () => {
    const row = barang({ ukuran: ["S", "M"] });
    pesanan(row.id, { ukuran: "M" });
    const item = await svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: ["XL", "M", "S"] }, DEPS);
    expect(item.ukuran).toEqual(["XL", "M", "S"]);
  });

  it("K9: unsized -> sized with active orders -> 409", async () => {
    const row = barang({ ukuran: [] });
    pesanan(row.id, { ukuran: null });
    await expectStatus(svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: ["S"] }, DEPS), 409, MSG.UKURAN_JENIS_BERUBAH);
  });

  it("K9: sized -> unsized with active orders -> 409", async () => {
    const row = barang({ ukuran: ["S"] });
    pesanan(row.id, { ukuran: "S", status: "selesai" });
    await expectStatus(svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: [] }, DEPS), 409, MSG.UKURAN_JENIS_BERUBAH);
  });

  it("K9: switching sized/unsized is allowed without active orders", async () => {
    const a = barang({ ukuran: [] });
    pesanan(a.id, { ukuran: null, status: "dibatalkan" });
    expect((await svc.ubahMerchandise(ADMIN, String(a.id), { ukuran: ["S", "M"] }, DEPS)).ukuran).toEqual(["S", "M"]);
    const b = barang({ ukuran: ["S"] });
    expect((await svc.ubahMerchandise(ADMIN, String(b.id), { ukuran: [] }, DEPS)).ukuran).toEqual([]);
  });

  it("K9: the order check runs after the lock, inside the transaction", async () => {
    const row = barang({ ukuran: ["S", "M"] });
    await svc.ubahMerchandise(ADMIN, String(row.id), { ukuran: ["S"] }, DEPS);
    const ops = log.map((e) => e.op);
    const iLock = ops.indexOf("lock");
    const iCount = ops.indexOf("pesananMerchandise.count");
    expect(iCount).toBeGreaterThan(iLock);
    expect(log[iCount].inTx).toBe(true);
    expect(log[iCount].args.where).toEqual({ merchandiseId: row.id, ukuran: { in: ["M"] }, status: { not: "dibatalkan" } });
  });

  it("P2025 from the write -> 404", async () => {
    const row = barang();
    models.merchandise.update.mockRejectedValueOnce(Object.assign(new Error("gone"), { code: "P2025" }));
    await expectStatus(svc.ubahMerchandise(ADMIN, String(row.id), { nama: "X" }, DEPS), 404, MSG.NOT_FOUND);
  });
});

// ---------------------------------------------------------------------------
// Delete (endpoint 5): K10
// ---------------------------------------------------------------------------
describe("delete (K10)", () => {
  it("without orders: deleted after the lock", async () => {
    const row = barang();
    expect(await svc.hapusMerchandise(ADMIN, String(row.id), DEPS)).toEqual({ id: row.id });
    expect(db.merchandise).toHaveLength(0);
    const ops = log.map((e) => e.op);
    expect(ops.slice(0, 3)).toEqual(["tx-start", "lock", "merchandise.findUnique"]);
    expect(ops.indexOf("merchandise.delete")).toBeGreaterThan(ops.indexOf("pesananMerchandise.count"));
  });

  it("with any order (even only dibatalkan) -> 409, item kept", async () => {
    const row = barang();
    pesanan(row.id, { status: "dibatalkan" });
    await expectStatus(svc.hapusMerchandise(ADMIN, String(row.id), DEPS), 409, MSG.HAS_ORDERS);
    expect(db.merchandise).toHaveLength(1);
    expect(log.some((e) => e.op === "merchandise.delete")).toBe(false);
  });

  it("missing -> 404", async () => {
    await expectStatus(svc.hapusMerchandise(ADMIN, "5", DEPS), 404, MSG.NOT_FOUND);
  });

  it("FK RESTRICT (P2003) from the delete -> 409", async () => {
    const row = barang();
    models.merchandise.delete.mockRejectedValueOnce(Object.assign(new Error("fk"), { code: "P2003" }));
    await expectStatus(svc.hapusMerchandise(ADMIN, String(row.id), DEPS), 409, MSG.HAS_ORDERS);
  });

  it("P2028 (busy) is passed on for toHttpError (503)", async () => {
    const row = barang();
    models.merchandise.delete.mockRejectedValueOnce(Object.assign(new Error("timeout"), { code: "P2028" }));
    await expect(svc.hapusMerchandise(ADMIN, String(row.id), DEPS)).rejects.toMatchObject({ code: "P2028" });
  });
});

// ---------------------------------------------------------------------------
// HTTP (server.js routes 1-5)
// ---------------------------------------------------------------------------
describe("HTTP routes", () => {
  const SECRET = "dummy-jwt-secret-for-merchandise-tests";
  let app;
  let savedSecret;
  const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
  const asAdmin = (r) => r.set("Authorization", `Bearer ${token(USERS[0])}`);
  const asMember = (r) => r.set("Authorization", `Bearer ${token(USERS[1])}`);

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

  it("member list has no admin fields and no inactive items", async () => {
    barang({ nama: "Kaos Aktif", batasPesan: new Date("2999-01-01T00:00:00Z") });
    barang({ nama: "Jaket Draft", aktif: false });
    const res = await asMember(request(app).get("/api/merchandise"));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(Object.keys(res.body.data[0]).sort()).toEqual([...svc.FIELD_MEMBER].sort());
    expect(JSON.stringify(res.body)).not.toContain("dibuatOleh");
    expect(JSON.stringify(res.body)).not.toContain("Jaket Draft");
  });

  it("member detail of an inactive item -> 404 { error }", async () => {
    const row = barang({ aktif: false });
    const res = await asMember(request(app).get(`/api/merchandise/${row.id}`));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.NOT_FOUND });
  });

  it("member cannot write (403)", async () => {
    const row = barang();
    expect((await asMember(request(app).put(`/api/merchandise/${row.id}`).send({ nama: "X" }))).status).toBe(403);
    expect((await asMember(request(app).delete(`/api/merchandise/${row.id}`))).status).toBe(403);
    expect(row.nama).toBe("Kaos Dummy");
  });

  it("admin create -> 201 with admin view; bad body -> 400 { error }", async () => {
    const ok = await asAdmin(
      request(app)
        .post("/api/merchandise")
        .send({ nama: "Kaos Dummy", harga: 0, ukuran: [], batasPesan: "2999-01-01" }),
    );
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ nama: "Kaos Dummy", harga: 0, ukuran: [], aktif: false, dibuatOleh: 1 });

    const arr = await asAdmin(request(app).post("/api/merchandise").send([{ nama: "Kaos" }]));
    expect(arr.status).toBe(400);
    expect(arr.body).toEqual({ error: MSG.BODY_INVALID });

    const none = await asAdmin(request(app).post("/api/merchandise"));
    expect(none.status).toBe(400);
    expect(none.body).toEqual({ error: MSG.BODY_INVALID });
  });

  it("admin delete with orders -> 409 { error }", async () => {
    const row = barang();
    pesanan(row.id);
    const res = await asAdmin(request(app).delete(`/api/merchandise/${row.id}`));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: MSG.HAS_ORDERS });
  });

  it("repeated ?status -> 400", async () => {
    const res = await asMember(request(app).get("/api/merchandise?status=buka&status=tutup"));
    expect(res.status).toBe(400);
  });
});
