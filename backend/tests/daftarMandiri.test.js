/**
 * T1 daftar member mandiri (docs/rencana/2026-12-19-daftar-member-mandiri.md).
 *
 * - services/nomorHp.js: normalisation and equivalent forms (pure).
 * - services/rateLimitPublikService.js: keys, SQL shape, verdict, fail-open.
 * - services/daftarService.js: cekNoHp, daftar, setujuiPendaftaran (fake Prisma).
 * - HTTP (server.js with a fake Prisma in require.cache): POST /api/daftar/cek-nohp,
 *   POST /api/daftar, rate limit 429 + Retry-After, login of Unverified accounts
 *   (rencana 2026-12-20: they log in normally), POST /api/users/:id/setujui
 *   (Verifikasi), privacy of the public responses.
 * - Migration 20261222090000_daftar_mandiri. (Users privacy guard:
 *   tests/userPrivacyGuard.test.js.)
 * No database, no network. Dummy data only (numbers 0812000000xx, IPs from
 * the documentation ranges).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import request from "supertest";

const require = createRequire(import.meta.url);
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Prisma } = require("@prisma/client");

const nomorHp = require("../services/nomorHp");
const rl = require("../services/rateLimitPublikService");
const daftarService = require("../services/daftarService");
const authService = require("../services/authService");
const userService = require("../services/userService");
const loginRateLimit = require("../services/loginRateLimitService");

const TEST_SECRET = "dummy-jwt-secret-for-daftar-tests";
const PASSWORD = "password-dummy-123";
const HASH = bcrypt.hashSync(PASSWORD, 4);
const IP_A = "192.0.2.10";
const IP_B = "198.51.100.20";
const PESAN_409 = "Nomor ini sudah terdaftar. Hubungi admin untuk dibuatkan akun.";
const PESAN_429 = "Terlalu banyak percobaan. Coba lagi nanti.";
const PESAN_SUDAH_DIVERIFIKASI = "Akun ini sudah diverifikasi.";
const PESAN_BELUM_DIVERIFIKASI = "Akun ini belum diverifikasi. Verifikasi dulu sebelum mengubah peran atau pemain.";

// ---------------------------------------------------------------------------
// In-memory fake Prisma (players, users, login_attempts)
// ---------------------------------------------------------------------------
function p2002(target) {
  const err = new Error("Unique constraint failed");
  err.code = "P2002";
  err.meta = { target };
  return err;
}

const cocok = (nilai, syarat) => {
  if (syarat && typeof syarat === "object" && !(syarat instanceof Date)) {
    if (Array.isArray(syarat.in)) return syarat.in.includes(nilai);
    if ("not" in syarat) return !cocok(nilai, syarat.not);
  }
  if (syarat === null) return nilai === null || nilai === undefined;
  return nilai === syarat;
};
// AND / OR / NOT and to-one relation filters ({ rel: { is: null | where } }).
// relasi: { name: (row) => related row or null }
const cocokWhere = (row, where = {}, relasi = {}) =>
  Object.entries(where).every(([k, v]) => {
    if (k === "AND") return v.every((w) => cocokWhere(row, w, relasi));
    if (k === "OR") return v.some((w) => cocokWhere(row, w, relasi));
    if (k === "NOT") return !cocokWhere(row, v, relasi);
    if (relasi[k]) {
      const lain = relasi[k](row);
      if (v && typeof v === "object" && "is" in v) return v.is === null ? !lain : Boolean(lain) && cocokWhere(lain, v.is);
      throw new Error(`fake: unsupported relation filter on ${k}`);
    }
    return cocok(row[k], v);
  });

function buatDb() {
  const db = {
    jam: Date.UTC(2026, 11, 19, 3, 0, 0),
    players: [],
    users: [],
    limiter: new Map(),
    galatLimiter: null,
    // one-shot hooks to simulate a race (unique violation at create time)
    gagalBerikutnya: { player: null, user: null },
    raw: [],
    // count() of other models (eventParticipant, pointTransaction, ...): name -> number
    jumlahRelasi: {},
    hitungRelasi: [], // [model, where] of every such count
    // groupBy() result of other models (pointTransaction, ...): name -> rows
    hasilGroupBy: {},
  };
  const relasiPlayer = { user: (p) => db.users.find((u) => u.playerId === p.id) || null };

  const proyeksi = (row, select) => {
    if (!row) return null;
    if (!select) return { ...row };
    const out = {};
    for (const [k, v] of Object.entries(select)) {
      if (k === "player") {
        const p = db.players.find((x) => x.id === row.playerId);
        out.player = p ? { id: p.id, nama: p.nama } : null;
      } else if (v) out[k] = row[k] === undefined ? null : row[k];
    }
    return out;
  };

  const player = {
    findFirst: vi.fn(async ({ where, select }) => proyeksi(db.players.find((p) => cocokWhere(p, where, relasiPlayer)), select)),
    findUnique: vi.fn(async ({ where, select, include }) => {
      const p = db.players.find((x) => cocokWhere(x, where, relasiPlayer));
      const out = proyeksi(p, select);
      if (out && include && include.user) out.user = proyeksi(relasiPlayer.user(p), include.user.select);
      return out;
    }),
    findMany: vi.fn(async ({ where } = {}) => db.players.filter((p) => cocokWhere(p, where, relasiPlayer)).map((p) => ({ ...p }))),
    count: vi.fn(async ({ where } = {}) => db.players.filter((p) => cocokWhere(p, where, relasiPlayer)).length),
    groupBy: vi.fn(async ({ by, where } = {}) => {
      const grup = new Map();
      for (const p of db.players.filter((x) => cocokWhere(x, where, relasiPlayer))) {
        const kunci = p[by[0]] ?? null;
        grup.set(kunci, (grup.get(kunci) || 0) + 1);
      }
      return [...grup].map(([k, n]) => ({ [by[0]]: k, _count: n }));
    }),
    deleteMany: vi.fn(async ({ where }) => {
      const sisa = db.players.filter((p) => !cocokWhere(p, where));
      const count = db.players.length - sisa.length;
      db.players.splice(0, db.players.length, ...sisa);
      return { count };
    }),
    create: vi.fn(async ({ data, select }) => {
      if (db.gagalBerikutnya.player) {
        const e = db.gagalBerikutnya.player;
        db.gagalBerikutnya.player = null;
        throw e;
      }
      if (data.noHp && db.players.some((p) => p.noHp === data.noHp)) throw p2002(["no_hp"]);
      const row = { id: db.players.length + 100, ...data };
      db.players.push(row);
      return proyeksi(row, select);
    }),
    update: vi.fn(async ({ where, data, select }) => {
      const row = db.players.find((p) => p.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      Object.assign(row, data);
      return proyeksi(row, select);
    }),
  };

  const user = {
    findUnique: vi.fn(async ({ where, select }) => proyeksi(db.users.find((u) => cocokWhere(u, where)), select)),
    findFirst: vi.fn(async ({ where, select }) => proyeksi(db.users.find((u) => cocokWhere(u, where)), select)),
    findMany: vi.fn(async ({ select } = {}) => db.users.map((u) => proyeksi(u, select))),
    count: vi.fn(async () => db.users.length),
    create: vi.fn(async ({ data, select }) => {
      if (db.gagalBerikutnya.user) {
        const e = db.gagalBerikutnya.user;
        db.gagalBerikutnya.user = null;
        throw e;
      }
      if (db.users.some((u) => u.username === data.username)) throw p2002(["username"]);
      if (data.playerId != null && db.users.some((u) => u.playerId === data.playerId)) throw p2002(["player_id"]);
      const row = {
        id: db.users.length + 100,
        role: "user",
        isActive: true,
        playerId: null,
        mustChangePassword: false,
        tokenVersion: 0,
        daftarMandiri: false,
        disetujuiPada: null,
        disetujuiOleh: null,
        createdAt: new Date(db.jam),
        lastLogin: null,
        ...data,
      };
      db.users.push(row);
      return proyeksi(row, select);
    }),
    update: vi.fn(async ({ where, data, select }) => {
      const row = db.users.find((u) => u.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === "object" && "increment" in v) row[k] += v.increment;
        else row[k] = v;
      }
      return proyeksi(row, select);
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      let count = 0;
      for (const row of db.users) {
        if (cocokWhere(row, where)) {
          Object.assign(row, data);
          count++;
        }
      }
      return { count };
    }),
    deleteMany: vi.fn(async ({ where }) => {
      if (db.sebelumHapusUser) {
        const f = db.sebelumHapusUser;
        db.sebelumHapusUser = null;
        f(); // simulate a parallel request that committed first
      }
      const sisa = db.users.filter((u) => !cocokWhere(u, where));
      const count = db.users.length - sisa.length;
      db.users.splice(0, db.users.length, ...sisa);
      return { count };
    }),
  };

  // rate_limit_publik:catat, applied one statement at a time with db.jam.
  function catatPublik(query) {
    // values: kunci, jenis, batas, jendelaDetik, ... (per-IP or global rule)
    const [kunci, jenis, batas, jendelaDetik] = query.values;
    const now = db.jam;
    let row = db.limiter.get(kunci);
    if (!row) {
      row = { jenis, jumlah: 1, jendelaMulai: now, terkunciSampai: null };
      db.limiter.set(kunci, row);
    } else if (row.jendelaMulai <= now - jendelaDetik * 1000) {
      Object.assign(row, { jumlah: 1, jendelaMulai: now, terkunciSampai: null });
    } else {
      const jumlah = row.jumlah + 1;
      row.terkunciSampai = jumlah > batas ? row.jendelaMulai + jendelaDetik * 1000 : null;
      row.jumlah = jumlah;
    }
    const terkunci = row.terkunciSampai !== null && row.terkunciSampai > now;
    return [{ terkunci, retryAfter: terkunci ? Math.max(1, Math.ceil((row.terkunciSampai - now) / 1000)) : 0 }];
  }

  const fake = new Proxy(
    {},
    {
      get(target, prop) {
        if (typeof prop !== "string" || prop === "then") return undefined;
        if (prop === "__db") return db;
        if (prop === "player") return player;
        if (prop === "user") return user;
        if (prop === "$transaction") {
          // Interactive: like a real transaction, a throw rolls back players/users.
          return async (arg) => {
            if (Array.isArray(arg)) return Promise.all(arg);
            const simpan = [db.players.map((r) => ({ ...r })), db.users.map((r) => ({ ...r }))];
            try {
              return await arg(fake);
            } catch (err) {
              db.players.splice(0, db.players.length, ...simpan[0]);
              db.users.splice(0, db.users.length, ...simpan[1]);
              throw err;
            }
          };
        }
        if (prop === "$queryRaw") {
          return async (query) => {
            db.raw.push(query.sql);
            if (/rate_limit_publik:catat/.test(query.sql)) {
              if (db.galatLimiter) throw db.galatLimiter;
              return catatPublik(query);
            }
            return []; // login limiter: never locked here
          };
        }
        if (prop === "$executeRaw") {
          return async (query) => {
            db.raw.push(query.sql);
            return 0;
          };
        }
        if (prop.startsWith("$")) return async () => undefined;
        if (!target[prop]) {
          target[prop] = new Proxy(
            {},
            {
              get(_t, method) {
                return async (args) => {
                  if (method === "groupBy") return db.hasilGroupBy[prop] || [];
                  if (method === "findMany") return [];
                  if (method === "count") {
                    db.hitungRelasi.push([prop, args && args.where]);
                    return db.jumlahRelasi[prop] || 0;
                  }
                  if (method === "findUnique" || method === "findFirst") return null;
                  return {};
                };
              },
            },
          );
        }
        return target[prop];
      },
    },
  );
  return fake;
}

// ---------------------------------------------------------------------------
// 1. nomorHp (pure)
// ---------------------------------------------------------------------------
describe("nomorHp.normalisasiNoHp", () => {
  it.each([
    ["081234567890", "081234567890"],
    ["6281234567890", "081234567890"],
    ["+6281234567890", "081234567890"],
    ["+62 812-3456-7890", "081234567890"],
    ["0812 3456 7890", "081234567890"],
    ["  0812-3456-7890  ", "081234567890"],
    ["0812345678", "0812345678"], // 08 + 8 digits (shortest)
    ["08123456789012", "08123456789012"], // 08 + 12 digits (longest)
    ["+62812345678", "0812345678"],
  ])("%j -> %j", (input, out) => {
    expect(nomorHp.normalisasiNoHp(input)).toBe(out);
  });

  it.each([
    [""],
    ["   "],
    ["081234567"], // 08 + 7 digits
    ["081234567890123"], // 08 + 13 digits
    ["+6221234567"], // landline, not 08 after normalisation
    ["0712345678"],
    ["812345678901"], // no prefix
    ["+62 0812345678"], // +62 followed by 0
    ["0812345678a"],
    ["0812.3456.789"],
    ["(0812)3456789"],
    ["０８１２３４５６７８９０"], // full-width digits
    ["0812345678\u0000"],
    ["0".repeat(40)],
    [null],
    [undefined],
    [81234567890],
    [["081234567890"]],
    [{ noHp: "081234567890" }],
  ])("%j -> null", (input) => {
    expect(nomorHp.normalisasiNoHp(input)).toBeNull();
  });

  it("canonical form also passes the playerService rule", () => {
    for (const n of ["0812345678", "08123456789012", "081234567890"]) {
      expect(/^(08|\+62)\d{8,12}$/.test(nomorHp.normalisasiNoHp(n))).toBe(true);
    }
  });

  it("canonical form is a valid username", () => {
    const k = nomorHp.normalisasiNoHp("+6281234567890");
    expect(userService.validateUsername(k)).toBe(k);
  });
});

describe("nomorHp.bentukSetara / uraiNoHp", () => {
  it("lists 08, +628, 628 and +6208", () => {
    expect(nomorHp.bentukSetara("081234567890")).toEqual([
      "081234567890",
      "+6281234567890",
      "6281234567890",
      "+62081234567890",
    ]);
  });

  it("every form except +6208 normalises back to the same canonical number", () => {
    const [k, a, b, c] = nomorHp.bentukSetara("081234567890");
    for (const f of [k, a, b]) expect(nomorHp.normalisasiNoHp(f)).toBe("081234567890");
    expect(nomorHp.normalisasiNoHp(c)).toBeNull(); // input "+62 08..." is still rejected
  });

  it("+6208 form is one the admin player form accepts (playerService rule) when short enough", () => {
    // +62 + 08 + up to 10 digits fits \d{8,12}; longer canonical numbers
    // cannot be stored that way, the extra form is then simply never found.
    for (const k of ["0812345678", "081234567890"]) {
      const plus620 = nomorHp.bentukSetara(k)[3];
      expect(plus620).toBe("+62" + k);
      expect(/^(08|\+62)\d{8,12}$/.test(plus620)).toBe(true);
    }
  });

  it("rejects non-canonical input", () => {
    expect(nomorHp.bentukSetara("+6281234567890")).toEqual([]);
    expect(nomorHp.bentukSetara(null)).toEqual([]);
  });

  it("uraiNoHp gives kanonik + setara, or null", () => {
    expect(nomorHp.uraiNoHp("6281234567890")).toEqual({
      kanonik: "081234567890",
      setara: ["081234567890", "+6281234567890", "6281234567890", "+62081234567890"],
    });
    expect(nomorHp.uraiNoHp("abc")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 2. rateLimitPublikService (pure + fake client)
// ---------------------------------------------------------------------------
describe("rateLimitPublikService", () => {
  it("rules: 5 daftar and 20 cek per hour (plus 5 lupa_pw, tests/lupaPassword.test.js)", () => {
    expect(rl.ATURAN_PUBLIK).toEqual({
      daftar: { batas: 5, jendelaDetik: 3600 },
      cek_hp: { batas: 20, jendelaDetik: 3600 },
      lupa_pw: { batas: 5, jendelaDetik: 3600 },
    });
  });

  it("jenis values fit varchar(8) and differ from the login jenis", () => {
    for (const j of rl.JENIS_PUBLIK) {
      expect(j.length).toBeLessThanOrEqual(8);
      expect(loginRateLimit.JENIS).not.toContain(j);
    }
  });

  it("keys are 64-hex HMACs without the raw IP; per jenis, per IP, per secret", () => {
    const a = rl.kunciPublik("daftar", IP_A, TEST_SECRET);
    expect(a.kunci).toMatch(/^[0-9a-f]{64}$/);
    expect(a.kunci).not.toContain("192");
    expect(rl.kunciPublik("cek_hp", IP_A, TEST_SECRET).kunci).not.toBe(a.kunci);
    expect(rl.kunciPublik("daftar", IP_B, TEST_SECRET).kunci).not.toBe(a.kunci);
    expect(rl.kunciPublik("daftar", IP_A, "secret-lain-dummy").kunci).not.toBe(a.kunci);
  });

  it("keys never equal a login key for the same IP", () => {
    const login = loginRateLimit.kunciUntukPercobaan("x", IP_A, TEST_SECRET).map((k) => k.kunci);
    for (const j of rl.JENIS_PUBLIK) expect(login).not.toContain(rl.kunciPublik(j, IP_A, TEST_SECRET).kunci);
  });

  it("IPv6 addresses in one /64 share a key; IPv4-mapped equals IPv4", () => {
    expect(rl.kunciPublik("daftar", "2001:db8:0:1::1", TEST_SECRET).kunci).toBe(
      rl.kunciPublik("daftar", "2001:db8:0:1:ffff::2", TEST_SECRET).kunci,
    );
    expect(rl.kunciPublik("daftar", "::ffff:192.0.2.10", TEST_SECRET).kunci).toBe(
      rl.kunciPublik("daftar", IP_A, TEST_SECRET).kunci,
    );
  });

  it("no IP -> one shared 'tanpa-ip' bucket (still limited)", () => {
    const k1 = rl.kunciPublik("daftar", null, TEST_SECRET).kunci;
    expect(rl.kunciPublik("daftar", "bukan-ip", TEST_SECRET).kunci).toBe(k1);
    expect(rl.BUCKET_TANPA_IP).toBe("tanpa-ip");
  });

  it("no secret -> RateLimitConfigError", () => {
    expect(() => rl.kunciPublik("daftar", IP_A, "")).toThrow(rl.RateLimitConfigError);
    expect(() => rl.kunciPublik("daftar", IP_A, undefined)).toThrow(rl.RateLimitConfigError);
    expect(() => rl.kunciPublik("lain", IP_A, TEST_SECRET)).toThrow(/unknown jenis/);
  });

  it("SQL: tagged single-row upsert into login_attempts with parameters only", () => {
    const k = rl.kunciPublik("daftar", IP_A, TEST_SECRET);
    const q = rl.sqlCatatPublik(k);
    expect(q.sql).toMatch(/^\/\* rate_limit_publik:catat \*\//);
    expect(q.sql).toContain('INSERT INTO "login_attempts"');
    expect(q.sql).toContain('ON CONFLICT ("kunci") DO UPDATE');
    expect(q.sql).not.toContain(k.kunci);
    expect(q.sql).not.toContain(IP_A);
    expect(q.values[0]).toBe(k.kunci);
    expect(q.values[1]).toBe("daftar");
    expect(q.values).toContain(5);
    expect(q.values).toContain(3600);
    expect(() => rl.sqlCatatPublik({ ...k, kunci: "x" })).toThrow(/invalid key/);
    expect(() => rl.sqlCatatPublik({ ...k, jenis: "ui" })).toThrow(/invalid key/);
  });

  it("putusanPublik", () => {
    expect(rl.putusanPublik([])).toEqual({ terkunci: false, retryAfter: 0 });
    expect(rl.putusanPublik(null)).toEqual({ terkunci: false, retryAfter: 0 });
    expect(rl.putusanPublik([{ terkunci: true, retryAfter: "12.2" }])).toEqual({ terkunci: true, retryAfter: 13 });
    expect(rl.putusanPublik([{ terkunci: true, retryAfter: 10n }])).toEqual({ terkunci: true, retryAfter: 10 });
    expect(rl.putusanPublik([{ terkunci: true, retryAfter: "x" }])).toEqual({ terkunci: true, retryAfter: 1 });
    expect(rl.putusanPublik([{ terkunci: false, retryAfter: 9 }])).toEqual({ terkunci: false, retryAfter: 0 });
  });

  it("DB error -> fail-open with a log line without raw data", async () => {
    const logger = { error: vi.fn(), warn: vi.fn() };
    const err = Object.assign(new Error("relation login_attempts 192.0.2.10"), { code: "P2010" });
    const prisma = { $queryRaw: vi.fn(async () => { throw err; }) };
    const out = await rl.catatPublik("daftar", IP_A, { prisma, logger, secret: TEST_SECRET });
    expect(out).toEqual({ terkunci: false, retryAfter: 0, failOpen: true });
    expect(logger.error).toHaveBeenCalledWith("public rate limit: fail-open", { galat: "P2010" });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("192.0.2.10");
  });

  it("missing secret -> throws before any query", async () => {
    const prisma = { $queryRaw: vi.fn() };
    await expect(rl.catatPublik("daftar", IP_A, { prisma, secret: "" })).rejects.toBeInstanceOf(rl.RateLimitConfigError);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

describe("rateLimitPublikService global cap", () => {
  const jawab = (terkunci, retryAfter = 0) => [{ terkunci, retryAfter }];

  it("rules: 30 daftar and 300 cek per hour for all clients together (plus 30 lupa_pw)", () => {
    expect(rl.ATURAN_GLOBAL).toEqual({
      daftar: { batas: 30, jendelaDetik: 3600 },
      cek_hp: { batas: 300, jendelaDetik: 3600 },
      lupa_pw: { batas: 30, jendelaDetik: 3600 },
    });
  });

  it("global key: 64 hex, one per jenis and secret, never equal to an IP key or a login key", () => {
    const g = rl.kunciGlobal("daftar", TEST_SECRET);
    expect(g.kunci).toMatch(/^[0-9a-f]{64}$/);
    expect(g.aturan).toEqual({ batas: 30, jendelaDetik: 3600 });
    expect(rl.kunciGlobal("cek_hp", TEST_SECRET).kunci).not.toBe(g.kunci);
    expect(rl.kunciGlobal("daftar", "secret-lain-dummy").kunci).not.toBe(g.kunci);
    for (const ip of [IP_A, IP_B, null, "global"]) {
      expect(rl.kunciPublik("daftar", ip, TEST_SECRET).kunci).not.toBe(g.kunci);
    }
    const login = loginRateLimit.kunciUntukPercobaan("global", IP_A, TEST_SECRET).map((k) => k.kunci);
    expect(login).not.toContain(g.kunci);
    expect(() => rl.kunciGlobal("ui", TEST_SECRET)).toThrow(/unknown jenis/);
    expect(() => rl.kunciGlobal("daftar", "")).toThrow(rl.RateLimitConfigError);
  });

  it("global SQL uses the same upsert with the global limit", () => {
    const q = rl.sqlCatatPublik(rl.kunciGlobal("cek_hp", TEST_SECRET));
    expect(q.sql).toMatch(/^\/\* rate_limit_publik:catat \*\//);
    expect(q.values[1]).toBe("cek_hp");
    expect(q.values[2]).toBe(300);
    expect(q.values[3]).toBe(3600);
  });

  it("per-IP free, global free -> two upserts (IP first, then global), not locked", async () => {
    const prisma = { $queryRaw: vi.fn(async () => jawab(false)) };
    const out = await rl.catatPublik("daftar", IP_A, { prisma, secret: TEST_SECRET, logger: { warn: vi.fn() } });
    expect(out).toEqual({ terkunci: false, retryAfter: 0 });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.$queryRaw.mock.calls[0][0].values[0]).toBe(rl.kunciPublik("daftar", IP_A, TEST_SECRET).kunci);
    expect(prisma.$queryRaw.mock.calls[1][0].values[0]).toBe(rl.kunciGlobal("daftar", TEST_SECRET).kunci);
  });

  it("per-IP locked -> refused, the global bucket is not counted", async () => {
    const prisma = { $queryRaw: vi.fn(async () => jawab(true, 120)) };
    const logger = { warn: vi.fn() };
    const out = await rl.catatPublik("daftar", IP_A, { prisma, secret: TEST_SECRET, logger });
    expect(out).toEqual({ terkunci: true, retryAfter: 120 });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][1]).toMatchObject({ jenis: "daftar", cakupan: "ip" });
  });

  it("per-IP free, global locked -> refused with the global Retry-After", async () => {
    const prisma = { $queryRaw: vi.fn().mockResolvedValueOnce(jawab(false)).mockResolvedValueOnce(jawab(true, 900)) };
    const logger = { warn: vi.fn() };
    const out = await rl.catatPublik("cek_hp", IP_B, { prisma, secret: TEST_SECRET, logger });
    expect(out).toEqual({ terkunci: true, retryAfter: 900 });
    expect(logger.warn.mock.calls[0][1]).toMatchObject({ jenis: "cek_hp", cakupan: "global" });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(IP_B);
  });

  it("DB error on the global upsert -> fail-open like the per-IP one", async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValueOnce(jawab(false)).mockRejectedValueOnce(Object.assign(new Error("x"), { code: "P2010" })),
    };
    const out = await rl.catatPublik("daftar", IP_A, { prisma, secret: TEST_SECRET, logger: { error: vi.fn(), warn: vi.fn() } });
    expect(out).toEqual({ terkunci: false, retryAfter: 0, failOpen: true });
  });
});

// ---------------------------------------------------------------------------
// 3. daftarService (fake Prisma via deps)
// ---------------------------------------------------------------------------
const BODY = Object.freeze({
  noHp: "+62 812-0000-0001",
  nama: "  Calon Dummy  ",
  posisiDefault: "MID",
  password: "password-dummy-1",
});

describe("daftarService validation", () => {
  it.each([
    [{ ...BODY, noHp: "12345" }, daftarService.PESAN.NO_HP_TIDAK_VALID],
    [{ ...BODY, noHp: undefined }, daftarService.PESAN.NO_HP_TIDAK_VALID],
    [{ ...BODY, nama: "   " }, "Nama wajib diisi."],
    [{ ...BODY, nama: 7 }, "Nama wajib diisi."],
    [{ ...BODY, nama: "x".repeat(101) }, "Nama maksimal 100 karakter."],
    [{ ...BODY, posisiDefault: "GOALIE" }, "Posisi harus GK, DEF, MID, atau FW."],
    [{ ...BODY, posisiDefault: "mid" }, "Posisi harus GK, DEF, MID, atau FW."],
    [{ ...BODY, password: "pendek" }, "Password minimal 8 karakter."],
    [{ ...BODY, password: 12345678 }, "Password minimal 8 karakter."],
    [{ ...BODY, password: "é".repeat(37) }, "Password maksimal 72 byte."],
  ])("%j -> 400", (body, pesan) => {
    try {
      daftarService.validasiPendaftaran(body);
      throw new Error("no error");
    } catch (err) {
      expect(err.status).toBe(400);
      expect(err.message).toBe(pesan);
    }
  });

  it("100-character name and 72-byte password are fine", () => {
    const out = daftarService.validasiPendaftaran({ ...BODY, nama: "x".repeat(100), password: "a".repeat(72) });
    expect(out.nama).toHaveLength(100);
  });

  it("allowlist: only noHp, nama, posisiDefault, password, email come out", () => {
    const out = daftarService.validasiPendaftaran({ ...BODY, role: "admin", skillPot: 5, isActive: true });
    expect(Object.keys(out).sort()).toEqual(["email", "nama", "noHp", "password", "posisiDefault", "setara"]);
    expect(out.noHp).toBe("081200000001");
    expect(out.nama).toBe("Calon Dummy");
    expect(out.email).toBeNull();
  });

  it("email is optional: trimmed + lower-cased, empty -> null, invalid -> 400", () => {
    expect(daftarService.validasiPendaftaran({ ...BODY, email: "  Calon.Dummy@Contoh.TEST " }).email).toBe("calon.dummy@contoh.test");
    expect(daftarService.validasiPendaftaran({ ...BODY, email: "   " }).email).toBeNull();
    expect(daftarService.validasiPendaftaran({ ...BODY, email: null }).email).toBeNull();
    for (const email of ["bukan-email", "a@b", "a b@contoh.test", 5, `${"a".repeat(250)}@x.id`]) {
      expect(() => daftarService.validasiPendaftaran({ ...BODY, email })).toThrow("Email tidak valid.");
    }
  });

  it("null / non-object body -> 400", () => {
    expect(() => daftarService.validasiPendaftaran(null)).toThrow(daftarService.PESAN.NO_HP_TIDAK_VALID);
    expect(() => daftarService.validasiPendaftaran("x")).toThrow(daftarService.PESAN.NO_HP_TIDAK_VALID);
  });

  it("hariIniWib: the WIB calendar day at 00:00 UTC", () => {
    // 2026-12-19 17:30 UTC = 2026-12-20 00:30 WIB
    expect(daftarService.hariIniWib(new Date("2026-12-19T17:30:00Z")).toISOString()).toBe("2026-12-20T00:00:00.000Z");
    // 2026-12-19 16:59 UTC = 2026-12-19 23:59 WIB
    expect(daftarService.hariIniWib(new Date("2026-12-19T16:59:00Z")).toISOString()).toBe("2026-12-19T00:00:00.000Z");
  });
});

describe("daftarService.cekNoHp", () => {
  let prisma;
  let db;
  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    db.players.push({ id: 1, nama: "Pemain Dummy 1", noHp: "+6281200000011", isActive: true });
    db.players.push({ id: 2, nama: "Pemain Dummy 2", noHp: "6281200000012", isActive: true });
    db.players.push({ id: 3, nama: "Pemain Dummy 3", noHp: "+62081200000013", isActive: true }); // admin typed +62 then 08...
    db.users.push({ id: 1, username: "081200000022", playerId: null, isActive: true });
  });

  it.each([["081200000013"], ["6281200000013"], ["+6281200000013"]])("player stored as +6208... found via %s", async (n) => {
    // active player without account, one form only -> claimable (rencana 2026-12-28)
    expect(await daftarService.cekNoHp(n, { prisma })).toEqual({ terdaftar: true, bisaKlaim: true });
  });

  it("daftar with a number stored as +6208... -> 409, nothing created", async () => {
    await expect(
      daftarService.daftar({ noHp: "081200000013", nama: "Calon Dummy", posisiDefault: "MID", password: "password-dummy-13" }, { prisma, bcrypt: { hash: async () => "h" } }),
    ).rejects.toMatchObject({ status: 409 });
    expect(prisma.player.create).not.toHaveBeenCalled();
  });

  it.each([
    ["081200000011", true], // player stored as +62... (no account: claimable)
    ["6281200000011", true],
    ["+62 812 0000 0011", true],
    ["081200000012", true], // player stored as 62...
    ["081200000022", false], // username only (no player)
    ["+6281200000022", false],
  ])("%s -> terdaftar (bisaKlaim %s)", async (n, bisaKlaim) => {
    expect(await daftarService.cekNoHp(n, { prisma })).toEqual({ terdaftar: true, bisaKlaim });
  });

  it("unknown number -> not terdaftar, and the lookups use every form", async () => {
    expect(await daftarService.cekNoHp("081200000099", { prisma })).toEqual({ terdaftar: false, bisaKlaim: false });
    const forms = ["081200000099", "+6281200000099", "6281200000099", "+62081200000099"];
    expect(prisma.player.findFirst).toHaveBeenCalledWith({ where: { noHp: { in: forms } }, select: { id: true } });
    expect(prisma.user.findFirst).toHaveBeenCalledWith({ where: { username: { in: forms } }, select: { id: true } });
  });

  it("invalid input -> 400 and no query", async () => {
    await expect(daftarService.cekNoHp("abc", { prisma })).rejects.toMatchObject({ status: 400 });
    expect(prisma.player.findFirst).not.toHaveBeenCalled();
  });
});

describe("daftarService.daftar", () => {
  let prisma;
  let db;
  const now = new Date("2026-12-19T18:00:00Z"); // 2026-12-20 01:00 WIB
  const deps = () => ({ prisma, now, bcrypt: { hash: async (p) => bcrypt.hash(p, 4) } });

  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
  });

  it("creates an active player and an active, Unverified self-registered member account", async () => {
    const out = await daftarService.daftar(
      {
        ...BODY,
        role: "admin",
        skillPot: 5,
        isActive: true,
        playerId: 1,
        username: "admin_palsu",
        mustChangePassword: true,
        daftarMandiri: false,
        disetujuiPada: "2026-01-01",
        tglBergabung: "2020-01-01",
        passwordHash: "x",
      },
      deps(),
    );
    expect(out).toEqual({ username: "081200000001", nama: "Calon Dummy", terverifikasi: false });

    expect(db.players).toHaveLength(1);
    const p = db.players[0];
    expect(p).toEqual({
      id: p.id,
      nama: "Calon Dummy",
      noHp: "081200000001",
      tglBergabung: new Date("2026-12-20T00:00:00.000Z"),
      posisiDefault: "MID",
      skillPot: 1,
      email: null,
      isActive: true,
    });

    expect(db.users).toHaveLength(1);
    const u = db.users[0];
    expect(u.username).toBe("081200000001");
    expect(u.role).toBe("user");
    expect(u.playerId).toBe(p.id);
    expect(u.mustChangePassword).toBe(false);
    expect(u.isActive).toBe(true);
    expect(u.daftarMandiri).toBe(true);
    expect(u.disetujuiPada).toBeNull();
    expect(u.passwordHash).not.toBe(BODY.password);
    expect(await bcrypt.compare(BODY.password, u.passwordHash)).toBe(true);
    const userData = prisma.user.create.mock.calls[0][0].data;
    expect(Object.keys(userData).sort()).toEqual(
      ["daftarMandiri", "isActive", "mustChangePassword", "passwordHash", "playerId", "role", "username"].sort(),
    );
  });

  it("stores the optional email (normalised) on the player", async () => {
    await daftarService.daftar({ ...BODY, email: " Calon@Contoh.TEST " }, deps());
    expect(db.players[0].email).toBe("calon@contoh.test");
  });

  it("invalid email -> 400 before hashing, nothing created", async () => {
    const hash = vi.fn();
    await expect(daftarService.daftar({ ...BODY, email: "salah" }, { prisma, bcrypt: { hash } })).rejects.toMatchObject({
      status: 400,
      message: "Email tidak valid.",
    });
    expect(hash).not.toHaveBeenCalled();
    expect(db.players).toHaveLength(0);
  });

  it("uses the bcrypt cost of userService by default", async () => {
    const hash = vi.fn(async () => "$2b$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyha");
    await daftarService.daftar(BODY, { prisma, now, bcrypt: { hash } });
    expect(hash).toHaveBeenCalledWith(BODY.password, userService.BCRYPT_ROUNDS);
  });

  it.each([
    ["081200000001"],
    ["+6281200000001"],
    ["6281200000001"],
  ])("existing player with no account stored as %s -> 409, nothing created", async (stored) => {
    db.players.push({ id: 7, nama: "Pemain Lama Dummy", noHp: stored, isActive: true });
    await expect(daftarService.daftar(BODY, deps())).rejects.toMatchObject({ status: 409, message: PESAN_409 });
    expect(db.users).toHaveLength(0);
    expect(db.players).toHaveLength(1);
    expect(prisma.player.create).not.toHaveBeenCalled();
  });

  it("existing username (account without player) -> 409", async () => {
    db.users.push({ id: 3, username: "081200000001", playerId: null, isActive: true });
    await expect(daftarService.daftar(BODY, deps())).rejects.toMatchObject({ status: 409, message: PESAN_409 });
    expect(prisma.player.create).not.toHaveBeenCalled();
  });

  it.each([["no_hp"], ["username"], ["player_id"]])("race: P2002 on %s -> the same 409", async (target) => {
    db.gagalBerikutnya[target === "no_hp" ? "player" : "user"] = p2002([target]);
    await expect(daftarService.daftar(BODY, deps())).rejects.toMatchObject({ status: 409, message: PESAN_409 });
  });

  it("other DB errors are not turned into 409", async () => {
    db.gagalBerikutnya.player = Object.assign(new Error("boom"), { code: "P1001" });
    await expect(daftarService.daftar(BODY, deps())).rejects.toMatchObject({ code: "P1001" });
  });

  it("validation runs before hashing and before the transaction", async () => {
    const hash = vi.fn();
    await expect(daftarService.daftar({ ...BODY, nama: "" }, { prisma, bcrypt: { hash } })).rejects.toMatchObject({ status: 400 });
    expect(hash).not.toHaveBeenCalled();
    expect(prisma.player.findFirst).not.toHaveBeenCalled();
  });
});

describe("daftarService.setujuiPendaftaran", () => {
  let prisma;
  let db;
  const now = new Date("2026-12-20T02:00:00Z");
  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    db.players.push({ id: 10, nama: "Calon Dummy", noHp: "081200000010", isActive: false });
    db.users.push({ id: 10, username: "081200000010", role: "user", playerId: 10, isActive: false, daftarMandiri: true, disetujuiPada: null, disetujuiOleh: null });
    db.users.push({ id: 11, username: "member_biasa", role: "user", playerId: null, isActive: false, daftarMandiri: false, disetujuiPada: null });
    db.users.push({ id: 12, username: "081200000012", role: "user", playerId: null, isActive: true, daftarMandiri: true, disetujuiPada: now });
    db.users.push({ id: 13, username: "081200000013", role: "user", playerId: null, isActive: false, daftarMandiri: true, disetujuiPada: now });
    // Unverified (active, rencana 2026-12-20)
    db.players.push({ id: 16, nama: "Calon Dummy 16", noHp: "081200000016", isActive: true });
    db.users.push({ id: 16, username: "081200000016", role: "user", playerId: 16, isActive: true, daftarMandiri: true, disetujuiPada: null, disetujuiOleh: null });
  });

  it("inactive, never verified: activates the user and its player, records who and when", async () => {
    const out = await daftarService.setujuiPendaftaran({ id: 1 }, "10", { prisma, now });
    expect(out).toMatchObject({ id: 10, isActive: true, playerId: 10, daftarMandiri: true, disetujuiPada: now });
    expect(out).not.toHaveProperty("passwordHash");
    expect(db.users[0]).toMatchObject({ isActive: true, disetujuiPada: now, disetujuiOleh: 1 });
    expect(db.players[0].isActive).toBe(true);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 10, daftarMandiri: true, disetujuiPada: null },
      data: { isActive: true, disetujuiPada: now, disetujuiOleh: 1 },
    });
  });

  it("Unverified (active): verifies it, stays active", async () => {
    const out = await daftarService.setujuiPendaftaran({ id: 1 }, 16, { prisma, now });
    expect(out).toMatchObject({ id: 16, isActive: true, playerId: 16, daftarMandiri: true, disetujuiPada: now });
    expect(db.users.find((u) => u.id === 16)).toMatchObject({ isActive: true, disetujuiPada: now, disetujuiOleh: 1 });
    expect(db.players.find((p) => p.id === 16).isActive).toBe(true);
  });

  it.each([
    ["11", "Akun ini bukan pendaftaran mandiri."],
    ["12", PESAN_SUDAH_DIVERIFIKASI],
    ["13", PESAN_SUDAH_DIVERIFIKASI],
  ])("user %s -> 409 %s, nothing changes", async (id, pesan) => {
    const sebelum = JSON.stringify(db.users);
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, id, { prisma, now })).rejects.toMatchObject({ status: 409, message: pesan });
    expect(JSON.stringify(db.users)).toBe(sebelum);
    expect(prisma.player.update).not.toHaveBeenCalled();
  });

  it("twice -> second is 409", async () => {
    await daftarService.setujuiPendaftaran({ id: 1 }, 10, { prisma, now });
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, 10, { prisma, now })).rejects.toMatchObject({ status: 409 });
  });

  it("unknown -> 404, bad id -> 400", async () => {
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, 999, { prisma, now })).rejects.toMatchObject({ status: 404 });
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, "abc", { prisma, now })).rejects.toMatchObject({ status: 400 });
  });
});

describe("daftarService.tolakPendaftaran", () => {
  let prisma;
  let db;
  const now = new Date("2026-12-20T02:00:00Z");
  const PESAN_DATA = "Pendaftaran tidak bisa ditolak karena sudah punya data terkait. Nonaktifkan saja.";
  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    db.players.push({ id: 10, nama: "Calon Dummy", noHp: "081200000010", isActive: false });
    db.players.push({ id: 14, nama: "Calon Dummy 14", noHp: "081200000014", isActive: true });
    db.users.push({ id: 10, username: "081200000010", role: "user", playerId: 10, isActive: false, daftarMandiri: true, disetujuiPada: null, disetujuiOleh: null });
    db.users.push({ id: 11, username: "member_biasa", role: "user", playerId: null, isActive: false, daftarMandiri: false, disetujuiPada: null });
    db.users.push({ id: 12, username: "081200000012", role: "user", playerId: null, isActive: true, daftarMandiri: true, disetujuiPada: now });
    db.users.push({ id: 13, username: "081200000013", role: "user", playerId: null, isActive: false, daftarMandiri: true, disetujuiPada: now });
    db.users.push({ id: 14, username: "081200000014", role: "user", playerId: 14, isActive: false, daftarMandiri: true, disetujuiPada: null });
    db.users.push({ id: 15, username: "081200000015", role: "user", playerId: null, isActive: false, daftarMandiri: true, disetujuiPada: null });
  });

  it("deletes the waiting account and its player; returns { id, username } only", async () => {
    const out = await daftarService.tolakPendaftaran({ id: 1 }, "10", { prisma });
    expect(out).toEqual({ id: 10, username: "081200000010" });
    expect(db.users.some((u) => u.id === 10)).toBe(false);
    expect(db.players.some((p) => p.id === 10)).toBe(false);
    expect(prisma.user.deleteMany).toHaveBeenCalledWith({
      where: { id: 10, daftarMandiri: true, disetujuiPada: null },
    });
    expect(prisma.player.deleteMany).toHaveBeenCalledWith({ where: { id: 10 } });
    // the player row is locked before anything is counted
    expect(db.raw.some((q) => /daftar:tolak_kunci_pemain/.test(q) && /FOR UPDATE/.test(q))).toBe(true);
  });

  it("checks every related table, for the player and for rows the user created", async () => {
    await daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma });
    expect(db.hitungRelasi).toEqual([
      ["eventParticipant", { playerId: 10 }],
      ["teamAssignment", { playerId: 10 }],
      ["pointTransaction", { OR: [{ playerId: 10 }, { dibuatOleh: 10 }] }],
      ["kejadianPertandingan", { OR: [{ playerId: 10 }, { assistPlayerId: 10 }] }],
      ["motmEvent", { playerId: 10 }],
      ["motmVote", { OR: [{ pemilihPlayerId: 10 }, { playerId: 10 }] }],
      ["pesananMerchandise", { playerId: 10 }],
      ["daftarTungguEvent", { playerId: 10 }],
    ]);
  });

  it("account without player (playerId null): deletes the account, checks only rows it created", async () => {
    expect(await daftarService.tolakPendaftaran({ id: 1 }, 15, { prisma })).toEqual({ id: 15, username: "081200000015" });
    expect(db.users.some((u) => u.id === 15)).toBe(false);
    expect(db.hitungRelasi).toEqual([["pointTransaction", { dibuatOleh: 15 }]]);
    expect(prisma.player.deleteMany).not.toHaveBeenCalled();
  });

  it.each([["eventParticipant"], ["teamAssignment"], ["pointTransaction"], ["kejadianPertandingan"], ["motmEvent"], ["motmVote"], ["pesananMerchandise"], ["daftarTungguEvent"]])(
    "related %s -> 409, nothing deleted",
    async (model) => {
      db.jumlahRelasi[model] = 1;
      await expect(daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma })).rejects.toMatchObject({ status: 409, message: PESAN_DATA });
      expect(db.users.some((u) => u.id === 10)).toBe(true);
      expect(db.players.some((p) => p.id === 10)).toBe(true);
      expect(prisma.user.deleteMany).not.toHaveBeenCalled();
    },
  );

  it("Unverified account with an active player (the normal case now) is deleted with its player", async () => {
    Object.assign(db.users.find((u) => u.id === 14), { isActive: true });
    expect(await daftarService.tolakPendaftaran({ id: 1 }, 14, { prisma })).toEqual({ id: 14, username: "081200000014" });
    expect(db.users.some((u) => u.id === 14)).toBe(false);
    expect(db.players.some((p) => p.id === 14)).toBe(false);
  });

  it("deactivated Unverified account with an active player can be rejected too", async () => {
    expect(await daftarService.tolakPendaftaran({ id: 1 }, 14, { prisma })).toEqual({ id: 14, username: "081200000014" });
    expect(db.players.some((p) => p.id === 14)).toBe(false);
  });

  it("Unverified with related data (e.g. added to an event by an admin) -> 409, nothing deleted", async () => {
    db.jumlahRelasi.eventParticipant = 1;
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 14, { prisma })).rejects.toMatchObject({ status: 409, message: PESAN_DATA });
    expect(db.users.some((u) => u.id === 14)).toBe(true);
    expect(db.players.some((p) => p.id === 14)).toBe(true);
  });

  it("FK violation at delete (P2003) -> the same 409", async () => {
    prisma.player.deleteMany.mockRejectedValueOnce(Object.assign(new Error("fk"), { code: "P2003" }));
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma })).rejects.toMatchObject({ status: 409, message: PESAN_DATA });
    expect(db.users.some((u) => u.id === 10)).toBe(true); // rolled back
  });

  it.each([
    ["11", "Akun ini bukan pendaftaran mandiri."],
    ["12", PESAN_SUDAH_DIVERIFIKASI],
    ["13", PESAN_SUDAH_DIVERIFIKASI],
  ])("user %s -> 409 %s, nothing deleted", async (id, pesan) => {
    const sebelum = db.users.length;
    await expect(daftarService.tolakPendaftaran({ id: 1 }, id, { prisma })).rejects.toMatchObject({ status: 409, message: pesan });
    expect(db.users).toHaveLength(sebelum);
    expect(prisma.user.deleteMany).not.toHaveBeenCalled();
  });

  it("unknown -> 404, bad id -> 400", async () => {
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 999, { prisma })).rejects.toMatchObject({ status: 404, message: "User not found." });
    await expect(daftarService.tolakPendaftaran({ id: 1 }, "abc", { prisma })).rejects.toMatchObject({ status: 400 });
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 0, { prisma })).rejects.toMatchObject({ status: 400 });
  });

  it("race: approved in parallel (delete count 0) -> 409, player kept", async () => {
    db.sebelumHapusUser = () => Object.assign(db.users.find((u) => u.id === 10), { isActive: true, disetujuiPada: now });
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma })).rejects.toMatchObject({ status: 409, message: PESAN_SUDAH_DIVERIFIKASI });
    expect(db.players.some((p) => p.id === 10)).toBe(true);
    expect(prisma.player.deleteMany).not.toHaveBeenCalled();
  });

  it("race: rejected in parallel (delete count 0, user gone) -> 404", async () => {
    db.sebelumHapusUser = () => db.users.splice(db.users.findIndex((u) => u.id === 10), 1);
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma })).rejects.toMatchObject({ status: 404 });
    expect(prisma.player.deleteMany).not.toHaveBeenCalled();
  });

  it("twice -> second is 404", async () => {
    await daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma });
    await expect(daftarService.tolakPendaftaran({ id: 1 }, 10, { prisma })).rejects.toMatchObject({ status: 404 });
  });
});

describe("daftarService.RELASI_TERKAIT covers every relation to Player and User", () => {
  const models = Prisma.dmmf.datamodel.models;
  const camel = (n) => n.charAt(0).toLowerCase() + n.slice(1);
  const relasi = new Map(daftarService.RELASI_TERKAIT);
  // Every owning-side relation (with FK columns) that points at Player or User,
  // except the account link User.player itself.
  const fk = [];
  for (const m of models) {
    for (const f of m.fields) {
      if (f.kind !== "object" || !["Player", "User"].includes(f.type)) continue;
      if (!f.relationFromFields || f.relationFromFields.length === 0) continue;
      if (m.name === "User" && f.type === "Player") continue;
      fk.push({ model: camel(m.name), target: f.type, kolom: f.relationFromFields });
    }
  }

  it("found the known relations (sanity)", () => {
    expect(fk.map((r) => r.model)).toEqual(
      expect.arrayContaining(["eventParticipant", "teamAssignment", "pointTransaction", "kejadianPertandingan", "motmEvent", "pesananMerchandise"]),
    );
  });

  // Account-only rows that are deleted with the user (ON DELETE CASCADE).
  const ikutTerhapus = new Set(daftarService.RELASI_IKUT_TERHAPUS);

  it.each(fk.filter((r) => ikutTerhapus.has(r.model)).map((r) => [r.model, r]))(
    "%s is exempt only because it is a User relation with ON DELETE CASCADE",
    (_n, r) => {
      expect(r.target).toBe("User");
      const model = models.find((m) => camel(m.name) === r.model);
      const relasiUser = model.fields.find((f) => f.kind === "object" && f.type === "User");
      expect(relasiUser.relationOnDelete).toBe("Cascade");
      expect(relasi.has(r.model)).toBe(false);
    },
  );

  it.each(fk.filter((r) => !ikutTerhapus.has(r.model)).map((r) => [`${r.model}.${r.kolom.join(",")} -> ${r.target}`, r]))("%s is checked", (_n, r) => {
    expect(relasi.has(r.model)).toBe(true);
    const where = JSON.stringify(relasi.get(r.model)(7001, 9001));
    for (const k of r.kolom) {
      expect(where).toContain(`"${k}":${r.target === "Player" ? 7001 : 9001}`);
    }
  });
});

describe("userService.updateUser on an Unverified self-registered account", () => {
  const PESAN = PESAN_BELUM_DIVERIFIKASI;
  let prisma;
  let db;
  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    db.players.push({ id: 10, nama: "Calon Dummy", noHp: "081200000010", isActive: true });
    db.players.push({ id: 20, nama: "Pemain Dummy 20", noHp: null, isActive: true });
    db.users.push({ id: 10, username: "081200000010", role: "user", playerId: 10, isActive: true, daftarMandiri: true, disetujuiPada: null });
    db.users.push({ id: 11, username: "081200000011", role: "user", playerId: null, isActive: false, daftarMandiri: true, disetujuiPada: new Date() });
    db.users.push({ id: 12, username: "081200000012", role: "user", playerId: null, isActive: false, daftarMandiri: true, disetujuiPada: null });
  });

  it.each([
    [10, { role: "admin" }],
    [10, { playerId: 20 }],
    [10, { playerId: null }],
    [10, { isActive: false, role: "admin" }],
    [10, { isActive: false, playerId: null }],
    [12, { isActive: true, role: "admin" }], // deactivated, never verified: same rule
  ])("user %s %j -> 409, nothing changes", async (id, patch) => {
    const sebelum = JSON.stringify(db.users);
    await expect(userService.updateUser({ id: 1 }, id, patch, { prisma })).rejects.toMatchObject({ status: 409, message: PESAN });
    expect(JSON.stringify(db.users)).toBe(sebelum);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("isActive can be toggled (deactivate, then activate again); it stays unverified", async () => {
    expect((await userService.updateUser({ id: 1 }, 10, { isActive: false }, { prisma })).isActive).toBe(false);
    expect((await userService.updateUser({ id: 1 }, 10, { isActive: true }, { prisma })).isActive).toBe(true);
    expect(db.users.find((u) => u.id === 10)).toMatchObject({ daftarMandiri: true, disetujuiPada: null, role: "user", playerId: 10 });
  });

  it("deactivated and never verified: isActive:true is allowed", async () => {
    expect((await userService.updateUser({ id: 1 }, 12, { isActive: true }, { prisma })).isActive).toBe(true);
  });

  it("sending the current role / playerId is not a change", async () => {
    const out = await userService.updateUser({ id: 1 }, 10, { role: "user", playerId: 10, isActive: true }, { prisma });
    expect(out).toMatchObject({ role: "user", playerId: 10, isActive: true });
  });

  it("approved earlier and deactivated later -> PATCH works as usual", async () => {
    const out = await userService.updateUser({ id: 1 }, 11, { isActive: true }, { prisma });
    expect(out.isActive).toBe(true);
  });

  it("validation still runs first (400) and unknown user is 404", async () => {
    await expect(userService.updateUser({ id: 1 }, 10, { isActive: "ya" }, { prisma })).rejects.toMatchObject({ status: 400 });
    await expect(userService.updateUser({ id: 1 }, 999, { isActive: true }, { prisma })).rejects.toMatchObject({ status: 404 });
  });
});

describe("authService.login for a self-registered account", () => {
  const baseUser = { id: 20, username: "081200000020", role: "user", passwordHash: "h", playerId: 20, mustChangePassword: false, tokenVersion: 0 };
  let saved;
  beforeAll(() => {
    saved = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = saved;
  });

  const jalankan = async (user, benar) => {
    const prisma = { user: { findUnique: vi.fn(async () => ({ ...user })), update: vi.fn() } };
    const hasher = { compare: vi.fn(async () => benar) };
    const out = await authService.login(user.username, "password-apa-saja", { prisma, bcrypt: hasher });
    return { out, hasher, prisma };
  };

  it("Unverified (active) + right password -> normal login with token, terverifikasi false, lastLogin set", async () => {
    const { out, hasher, prisma } = await jalankan({ ...baseUser, isActive: true, daftarMandiri: true, disetujuiPada: null }, true);
    expect(out.token).toEqual(expect.any(String));
    expect(out.user).toEqual({ id: 20, username: "081200000020", role: "user", playerId: 20, mustChangePassword: false, terverifikasi: false, kapabilitas: [] });
    expect(hasher.compare).toHaveBeenCalledTimes(1);
    expect(hasher.compare).toHaveBeenCalledWith("password-apa-saja", "h");
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it("Unverified + wrong password -> null (one bcrypt compare)", async () => {
    const { out, hasher } = await jalankan({ ...baseUser, isActive: true, daftarMandiri: true, disetujuiPada: null }, false);
    expect(out).toBeNull();
    expect(hasher.compare).toHaveBeenCalledTimes(1);
  });

  it("deactivated, never verified + right password -> plain inactive (null, dummy hash, no special answer)", async () => {
    const { out, hasher, prisma } = await jalankan({ ...baseUser, isActive: false, daftarMandiri: true, disetujuiPada: null }, true);
    expect(out).toBeNull();
    expect(hasher.compare.mock.calls[0][1]).toBe(authService.getDummyHash());
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("approved earlier, deactivated later -> plain inactive (null, dummy hash)", async () => {
    const { out, hasher } = await jalankan({ ...baseUser, isActive: false, daftarMandiri: true, disetujuiPada: new Date() }, true);
    expect(out).toBeNull();
    expect(hasher.compare.mock.calls[0][1]).toBe(authService.getDummyHash());
  });

  it("inactive non-self-registered with the right password -> null", async () => {
    const { out } = await jalankan({ ...baseUser, isActive: false, daftarMandiri: false }, true);
    expect(out).toBeNull();
  });

  it("approved and active -> normal login with token", async () => {
    const { out } = await jalankan({ ...baseUser, isActive: true, daftarMandiri: true, disetujuiPada: new Date() }, true);
    expect(out.token).toEqual(expect.any(String));
    expect(out.user).toEqual({ id: 20, username: "081200000020", role: "user", playerId: 20, mustChangePassword: false, terverifikasi: true, kapabilitas: [] });
  });
});

// ---------------------------------------------------------------------------
// 5. HTTP (server.js with the fake Prisma)
// ---------------------------------------------------------------------------
describe("HTTP", () => {
  let app;
  let fake;
  let db;
  const savedEnv = {};

  beforeAll(() => {
    for (const k of ["JWT_SECRET", "VERCEL", "RENDER"]) savedEnv[k] = process.env[k];
    process.env.JWT_SECRET = TEST_SECRET;
    process.env.VERCEL = "1"; // client IP from x-vercel-forwarded-for
    delete process.env.RENDER;
    fake = buatDb();
    const dbPath = require.resolve("../services/database.js");
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    app = require("../server.js");
  });

  afterAll(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    db = fake.__db;
    db.players.length = 0;
    db.users.length = 0;
    db.limiter.clear();
    db.galatLimiter = null;
    db.raw.length = 0;
    db.gagalBerikutnya = { player: null, user: null };
    db.jumlahRelasi = {};
    db.hitungRelasi.length = 0;
    db.hasilGroupBy = {};
    db.sebelumHapusUser = null;
    db.jam = Date.UTC(2026, 11, 19, 3, 0, 0);
    for (const m of ["findFirst", "create", "update", "deleteMany"]) fake.player[m].mockClear();
    for (const m of ["findFirst", "create", "update", "updateMany", "deleteMany"]) fake.user[m].mockClear();
    db.users.push(
      { id: 1, username: "admin_dummy", role: "admin", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
      { id: 2, username: "member_dummy", role: "user", isActive: true, passwordHash: HASH, playerId: 1, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
      { id: 3, username: "nonaktif_dummy", role: "user", isActive: false, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
      // Unverified: active, self-registered, not verified (rencana 2026-12-20)
      { id: 4, username: "081200000040", role: "user", isActive: true, passwordHash: HASH, playerId: 40, mustChangePassword: false, tokenVersion: 0, daftarMandiri: true, disetujuiPada: null },
    );
    db.players.push(
      { id: 1, nama: "Pemain Dummy 1", noHp: "+6281200000001", isActive: true },
      { id: 2, nama: "Pemain Dummy 2", noHp: "081200000002", isActive: true }, // no account
      { id: 40, nama: "Calon Dummy 40", noHp: "081200000040", isActive: true },
    );
  });

  const token = (id, username, role) =>
    jwt.sign({ sub: String(id), username, role, tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
  const ADMIN = () => token(1, "admin_dummy", "admin");
  const MEMBER = () => token(2, "member_dummy", "user");
  const UNVERIFIED = () => token(4, "081200000040", "user");

  const cek = (noHp, ip = IP_A) => {
    const r = request(app).post("/api/daftar/cek-nohp");
    if (ip) r.set("x-vercel-forwarded-for", ip);
    return r.send({ noHp });
  };
  const daftar = (body, ip = IP_A) => {
    const r = request(app).post("/api/daftar");
    if (ip) r.set("x-vercel-forwarded-for", ip);
    return r.send(body);
  };
  const login = (username, password) =>
    request(app).post("/api/login").set("x-vercel-forwarded-for", IP_B).send({ username, password });

  describe("POST /api/daftar/cek-nohp", () => {
    it("player stored as +62 found via 08 form (has an account) -> { terdaftar: true, bisaKlaim: false } only", async () => {
      const res = await cek("081200000001");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ terdaftar: true, bisaKlaim: false });
    });

    it("player without account found via 628 form", async () => {
      expect((await cek("6281200000002")).body).toEqual({ terdaftar: true, bisaKlaim: true });
    });

    it("username of a self-registered account", async () => {
      expect((await cek("+62 812 0000 0040")).body).toEqual({ terdaftar: true, bisaKlaim: false });
    });

    it("unknown number -> { terdaftar: false }", async () => {
      const res = await cek("081200000099");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ terdaftar: false, bisaKlaim: false });
    });

    it.each([["abc"], ["0812"], [12345678901], [null]])("invalid %j -> 400 { error }", async (n) => {
      const res = await cek(n);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: nomorHp.PESAN_TIDAK_VALID });
    });

    it("no body -> 400", async () => {
      const res = await request(app).post("/api/daftar/cek-nohp").set("x-vercel-forwarded-for", IP_A);
      expect(res.status).toBe(400);
    });

    it("the response never names the player", async () => {
      const res = await cek("081200000001");
      expect(JSON.stringify(res.body)).not.toMatch(/Pemain|nama|noHp|\+62|id/);
    });
  });

  describe("POST /api/daftar", () => {
    const BODY_HTTP = { noHp: "0812-0000-0050", nama: "Calon Dummy 50", posisiDefault: "FW", password: "password-dummy-50" };

    it("201 with { data: { username, nama, terverifikasi: false } } only", async () => {
      const res = await daftar({ ...BODY_HTTP, role: "admin", skillPot: 5, isActive: false, playerId: 1 });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: { username: "081200000050", nama: "Calon Dummy 50", terverifikasi: false } });
      const u = db.users.find((x) => x.username === "081200000050");
      const p = db.players.find((x) => x.id === u.playerId);
      expect(u).toMatchObject({ role: "user", isActive: true, daftarMandiri: true, disetujuiPada: null, mustChangePassword: false });
      expect(p).toMatchObject({ nama: "Calon Dummy 50", noHp: "081200000050", posisiDefault: "FW", skillPot: 1, email: null, isActive: true });
      expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$|password|passwordHash/);
    });

    it("optional email is stored (normalised) and never echoed", async () => {
      const res = await daftar({ ...BODY_HTTP, email: " Calon50@Contoh.TEST " });
      expect(res.status).toBe(201);
      expect(JSON.stringify(res.body)).not.toContain("contoh.test");
      const u = db.users.find((x) => x.username === "081200000050");
      expect(db.players.find((x) => x.id === u.playerId).email).toBe("calon50@contoh.test");
    });

    it("invalid email -> 400 { error: 'Email tidak valid.' }, nothing created", async () => {
      const res = await daftar({ ...BODY_HTTP, email: "bukan-email" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Email tidak valid." });
      expect(db.users.some((x) => x.username === "081200000050")).toBe(false);
    });

    it("then cek-nohp says terdaftar and the account logs in right away (terverifikasi false)", async () => {
      await daftar(BODY_HTTP);
      expect((await cek("+6281200000050")).body).toEqual({ terdaftar: true, bisaKlaim: false });
      const res = await login("081200000050", BODY_HTTP.password);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({ username: "081200000050", role: "user", terverifikasi: false });
    });

    it.each([["081200000001"], ["6281200000001"], ["+6281200000001"]])(
      "existing player (with account) as %s -> 409",
      async (n) => {
        const res = await daftar({ ...BODY_HTTP, noHp: n });
        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: PESAN_409 });
      },
    );

    it("existing player WITHOUT account cannot be claimed -> 409, no account created", async () => {
      const res = await daftar({ ...BODY_HTTP, noHp: "+62 812 0000 0002" });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: PESAN_409 });
      expect(db.users.some((u) => u.playerId === 2)).toBe(false);
      expect(fake.user.create).not.toHaveBeenCalled();
    });

    it("existing username -> 409 with the same message", async () => {
      const res = await daftar({ ...BODY_HTTP, noHp: "081200000040" });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: PESAN_409 });
    });

    it("race: unique violation at create -> the same 409", async () => {
      db.gagalBerikutnya.user = p2002(["username"]);
      const res = await daftar(BODY_HTTP);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: PESAN_409 });
    });

    it("validation error -> 400 { error }", async () => {
      const res = await daftar({ ...BODY_HTTP, password: "pendek" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Password minimal 8 karakter." });
    });

    it("unexpected DB error -> 500 generic message", async () => {
      db.gagalBerikutnya.player = Object.assign(new Error("secret db detail"), { code: "P1001" });
      const res = await daftar(BODY_HTTP);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: "Server error." });
    });
  });

  describe("rate limit per IP", () => {
    it("cek: 20 per hour, the 21st is 429 + Retry-After; other IP unaffected; resets after the window", async () => {
      for (let i = 0; i < 20; i++) expect((await cek("081200000099")).status).toBe(200);
      const res = await cek("081200000099");
      expect(res.status).toBe(429);
      expect(res.headers["retry-after"]).toBe("3600");
      expect(res.body).toEqual({ error: PESAN_429, retryAfter: 3600 });
      expect((await cek("081200000099", IP_B)).status).toBe(200);

      db.jam += 1800 * 1000;
      const lagi = await cek("081200000099");
      expect(lagi.status).toBe(429);
      expect(lagi.headers["retry-after"]).toBe("1800");

      db.jam += 1800 * 1000;
      expect((await cek("081200000099")).status).toBe(200);
    });

    it("daftar: 5 per hour (invalid requests count too); the 6th is 429 before any lookup", async () => {
      for (let i = 0; i < 5; i++) expect((await daftar({ noHp: "x" })).status).toBe(400);
      fake.player.findFirst.mockClear();
      const res = await daftar({ noHp: "081200000060", nama: "Calon Dummy 60", posisiDefault: "GK", password: "password-dummy-60" });
      expect(res.status).toBe(429);
      expect(Number(res.headers["retry-after"])).toBeGreaterThanOrEqual(1);
      expect(res.body).toEqual({ error: PESAN_429, retryAfter: Number(res.headers["retry-after"]) });
      expect(fake.player.findFirst).not.toHaveBeenCalled();
      expect(db.users.some((u) => u.username === "081200000060")).toBe(false);
    });

    it("cek and daftar have separate counters", async () => {
      for (let i = 0; i < 5; i++) await daftar({ noHp: "x" });
      expect((await cek("081200000099")).status).toBe(200);
    });

    it("no client IP -> one shared bucket, still limited", async () => {
      for (let i = 0; i < 20; i++) await cek("081200000099", null);
      expect((await cek("081200000099", null)).status).toBe(429);
    });

    it("CORS exposes Retry-After", async () => {
      const res = await cek("081200000099").set("Origin", "http://localhost:5173");
      expect(String(res.headers["access-control-expose-headers"])).toContain("Retry-After");
    });

    it("limiter DB error -> fail-open (request handled)", async () => {
      db.galatLimiter = Object.assign(new Error("no table"), { code: "P2010" });
      expect((await cek("081200000099")).status).toBe(200);
    });

    it("without JWT_SECRET -> 500 and nothing is created", async () => {
      const s = process.env.JWT_SECRET;
      delete process.env.JWT_SECRET;
      try {
        const res = await daftar({ noHp: "081200000070", nama: "Calon Dummy 70", posisiDefault: "GK", password: "password-dummy-70" });
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Server error." });
        expect(fake.player.create).not.toHaveBeenCalled();
      } finally {
        process.env.JWT_SECRET = s;
      }
    });

    it("the login limiter SQL never runs for these routes", async () => {
      await cek("081200000099");
      await daftar({ noHp: "x" });
      expect(db.raw.every((sql) => /rate_limit_publik:catat/.test(sql))).toBe(true);
    });
  });

  describe("POST /api/login and Unverified accounts", () => {
    it("right password -> 200 with token, user.terverifikasi false", async () => {
      const res = await login("081200000040", PASSWORD);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toEqual(expect.any(String));
      expect(res.body.user).toEqual({ id: 4, username: "081200000040", role: "user", playerId: 40, mustChangePassword: false, terverifikasi: false, kapabilitas: [] });
    });

    it("deactivated, never verified -> the same answer as any wrong login", async () => {
      Object.assign(db.users.find((u) => u.id === 4), { isActive: false });
      const res = await login("081200000040", PASSWORD);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: false });
    });

    it("wrong password -> the same answer as any wrong login", async () => {
      const a = await login("081200000040", "salah-dummy-1");
      const b = await login("tidak_ada_dummy", "salah-dummy-1");
      const c = await login("nonaktif_dummy", PASSWORD);
      for (const r of [a, b, c]) {
        expect(r.status).toBe(200);
        expect(r.body).toEqual({ success: false });
      }
    });

    it("an Unverified login counts as a success for the login limiter", async () => {
      db.raw.length = 0;
      await login("081200000040", PASSWORD);
      expect(db.raw.some((sql) => /login_rate_limit:catat/.test(sql))).toBe(true);
      expect(db.raw.some((sql) => /login_rate_limit:sukses/.test(sql))).toBe(true);
    });

    it("GET /api/me says terverifikasi false, and true right after verification (same token)", async () => {
      const t = UNVERIFIED();
      const before = await request(app).get("/api/me").set("Authorization", `Bearer ${t}`);
      expect(before.status).toBe(200);
      expect(before.body.user.terverifikasi).toBe(false);
      const ok = await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect(ok.status).toBe(200);
      const after = await request(app).get("/api/me").set("Authorization", `Bearer ${t}`);
      expect(after.body.user).toEqual({ id: 4, username: "081200000040", role: "user", playerId: 40, mustChangePassword: false, terverifikasi: true, kapabilitas: [] });
      const res = await login("081200000040", PASSWORD);
      expect(res.body.user.terverifikasi).toBe(true);
    });

    it("an Unverified member can open member pages (e.g. GET /api/players, /api/me/profile)", async () => {
      expect((await request(app).get("/api/players").set("Authorization", `Bearer ${UNVERIFIED()}`)).status).toBe(200);
      expect((await request(app).get("/api/me/profile").set("Authorization", `Bearer ${UNVERIFIED()}`)).status).toBe(200);
    });
  });

  describe("POST /api/users/:id/setujui", () => {
    it("admin verifies: user and player active, disetujuiPada/Oleh set", async () => {
      const res = await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ id: 4, isActive: true, playerId: 40, daftarMandiri: true });
      expect(res.body.data).not.toHaveProperty("passwordHash");
      expect(db.users.find((u) => u.id === 4)).toMatchObject({ isActive: true, disetujuiOleh: 1 });
      expect(db.users.find((u) => u.id === 4).disetujuiPada).not.toBeNull();
      expect(db.players.find((p) => p.id === 40).isActive).toBe(true);
    });

    it("deactivated, never verified: verification activates user and player", async () => {
      Object.assign(db.users.find((u) => u.id === 4), { isActive: false });
      Object.assign(db.players.find((p) => p.id === 40), { isActive: false });
      const res = await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect(res.status).toBe(200);
      expect(db.users.find((u) => u.id === 4).isActive).toBe(true);
      expect(db.players.find((p) => p.id === 40).isActive).toBe(true);
    });

    it("second verification -> 409 'Akun ini sudah diverifikasi.'", async () => {
      await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      const res = await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: PESAN_SUDAH_DIVERIFIKASI });
    });

    it("not self-registered -> 409", async () => {
      const res = await request(app).post("/api/users/3/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: "Akun ini bukan pendaftaran mandiri." });
      expect(db.users.find((u) => u.id === 3).isActive).toBe(false);
    });

    it("unknown -> 404", async () => {
      const res = await request(app).post("/api/users/999/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect(res.status).toBe(404);
    });

    it("member (also the Unverified one itself) -> 403, nothing changes", async () => {
      for (const t of [MEMBER(), UNVERIFIED()]) {
        const res = await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${t}`);
        expect(res.status).toBe(403);
      }
      expect(db.users.find((u) => u.id === 4).disetujuiPada).toBeNull();
    });

    it("no token -> 401", async () => {
      expect((await request(app).post("/api/users/4/setujui")).status).toBe(401);
    });
  });

  describe("global cap (all IPs together)", () => {
    const ipKe = (i) => `203.0.113.${i}`;

    it("daftar: 30 per hour over all IPs; the 31st from a fresh IP is 429 + Retry-After", async () => {
      for (let i = 1; i <= 30; i++) expect((await daftar({ noHp: "x" }, ipKe(i))).status).toBe(400);
      const res = await daftar({ noHp: "081200000061", nama: "Calon Dummy 61", posisiDefault: "GK", password: "password-dummy-61" }, ipKe(31));
      expect(res.status).toBe(429);
      expect(res.headers["retry-after"]).toBe("3600");
      expect(res.body).toEqual({ error: PESAN_429, retryAfter: 3600 });
      expect(db.users.some((u) => u.username === "081200000061")).toBe(false);
      // cek has its own global bucket
      expect((await cek("081200000099", ipKe(32))).status).toBe(200);
      // and the window ends
      db.jam += 3600 * 1000;
      expect((await daftar({ noHp: "x" }, ipKe(33))).status).toBe(400);
    });

    it("a single IP that is already blocked does not use up the global quota", async () => {
      for (let i = 0; i < 40; i++) await daftar({ noHp: "x" }, IP_A); // 5 pass, 35 blocked per IP
      for (let i = 1; i <= 25; i++) expect((await daftar({ noHp: "x" }, ipKe(i))).status).toBe(400);
      expect((await daftar({ noHp: "x" }, ipKe(26))).status).toBe(429); // 5 + 25 = 30 counted globally
    });

    it("cek-nohp: 300 per hour over all IPs (bucket pre-filled to 299)", async () => {
      const g = rl.kunciGlobal("cek_hp", TEST_SECRET).kunci;
      db.limiter.set(g, { jenis: "cek_hp", jumlah: 299, jendelaMulai: db.jam - 600 * 1000, terkunciSampai: null });
      expect((await cek("081200000099", ipKe(1))).status).toBe(200); // 300th
      const res = await cek("081200000099", ipKe(2)); // 301st, fresh IP
      expect(res.status).toBe(429);
      expect(res.headers["retry-after"]).toBe("3000");
      expect(db.limiter.get(g).jumlah).toBe(301);
    });
  });

  describe("PATCH /api/users/:id on an Unverified account", () => {
    it("isActive:false -> 200, status nonaktif, login refused; isActive:true -> back to unverified", async () => {
      const res = await request(app).patch("/api/users/4").set("Authorization", `Bearer ${ADMIN()}`).send({ isActive: false });
      expect(res.status).toBe(200);
      expect(db.users.find((u) => u.id === 4)).toMatchObject({ isActive: false, disetujuiPada: null });
      expect((await login("081200000040", PASSWORD)).body).toEqual({ success: false });
      let list = await request(app).get("/api/users").set("Authorization", `Bearer ${ADMIN()}`);
      expect(list.body.data.find((u) => u.id === 4).status).toBe("nonaktif");

      expect((await request(app).patch("/api/users/4").set("Authorization", `Bearer ${ADMIN()}`).send({ isActive: true })).status).toBe(200);
      list = await request(app).get("/api/users").set("Authorization", `Bearer ${ADMIN()}`);
      expect(list.body.data.find((u) => u.id === 4).status).toBe("unverified");
    });

    it.each([[{ role: "admin" }], [{ playerId: null }], [{ playerId: 2 }], [{ isActive: false, role: "admin" }]])(
      "%j -> 409, nothing changes",
      async (patch) => {
        const sebelum = JSON.stringify(db.users);
        const res = await request(app).patch("/api/users/4").set("Authorization", `Bearer ${ADMIN()}`).send(patch);
        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: PESAN_BELUM_DIVERIFIKASI });
        expect(JSON.stringify(db.users)).toBe(sebelum);
      },
    );

    it("other accounts are unaffected", async () => {
      const res = await request(app).patch("/api/users/3").set("Authorization", `Bearer ${ADMIN()}`).send({ isActive: true });
      expect(res.status).toBe(200);
    });
  });

  describe("POST /api/users/:id/tolak", () => {
    const tolak = (id, t = ADMIN()) => request(app).post(`/api/users/${id}/tolak`).set("Authorization", `Bearer ${t}`);

    it("admin rejects: 200 { data: { id, username } }, account and player deleted", async () => {
      const res = await tolak(4);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { id: 4, username: "081200000040" } });
      expect(db.users.some((u) => u.id === 4)).toBe(false);
      expect(db.players.some((p) => p.id === 40)).toBe(false);
      // the number is free again
      expect((await cek("081200000040")).body).toEqual({ terdaftar: false, bisaKlaim: false });
    });

    it("second time -> 404", async () => {
      await tolak(4);
      const res = await tolak(4);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "User not found." });
    });

    it("related data -> 409, nothing deleted", async () => {
      db.jumlahRelasi.eventParticipant = 2;
      const res = await tolak(4);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: "Pendaftaran tidak bisa ditolak karena sudah punya data terkait. Nonaktifkan saja." });
      expect(db.users.some((u) => u.id === 4)).toBe(true);
      expect(db.players.some((p) => p.id === 40)).toBe(true);
    });

    it("verified account -> 409 (already verified)", async () => {
      await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      const res = await tolak(4);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: PESAN_SUDAH_DIVERIFIKASI });
    });

    it("deactivated, never verified -> can still be rejected", async () => {
      Object.assign(db.users.find((u) => u.id === 4), { isActive: false });
      const res = await tolak(4);
      expect(res.status).toBe(200);
      expect(db.players.some((p) => p.id === 40)).toBe(false);
    });

    it("not self-registered -> 409; bad id -> 400; unknown -> 404", async () => {
      expect((await tolak(3)).body).toEqual({ error: "Akun ini bukan pendaftaran mandiri." });
      expect((await tolak("abc")).status).toBe(400);
      expect((await tolak(999)).status).toBe(404);
      expect(db.users.find((u) => u.id === 3)).toBeTruthy();
    });

    it("member -> 403 and no token -> 401, nothing deleted", async () => {
      expect((await tolak(4, MEMBER())).status).toBe(403);
      expect((await request(app).post("/api/users/4/tolak")).status).toBe(401);
      expect(db.users.some((u) => u.id === 4)).toBe(true);
    });
  });

  describe("players of Unverified accounts are hidden from members", () => {
    it("GET /api/players: member does not see them, admin does", async () => {
      const m = await request(app).get("/api/players").set("Authorization", `Bearer ${MEMBER()}`);
      expect(m.status).toBe(200);
      expect(m.body.data.map((p) => p.id).sort()).toEqual([1, 2]);
      const a = await request(app).get("/api/players").set("Authorization", `Bearer ${ADMIN()}`);
      expect(a.body.data.map((p) => p.id).sort((x, y) => x - y)).toEqual([1, 2, 40]);
    });

    it("query shape: member gets AND [filters, FILTER_PEMAIN_TERVERIFIKASI], admin the plain filters", async () => {
      const playerService = require("../services/playerService"); // loaded by server.js with the fake
      const statusAkun = require("../services/statusAkun");
      expect(playerService.FILTER_PEMAIN_TERVERIFIKASI).toBe(statusAkun.FILTER_PEMAIN_TERVERIFIKASI);
      fake.player.findMany.mockClear();
      await request(app).get("/api/players?posisi=GK").set("Authorization", `Bearer ${MEMBER()}`);
      expect(fake.player.findMany.mock.calls[0][0].where).toEqual({ AND: [{ posisiDefault: "GK" }, statusAkun.FILTER_PEMAIN_TERVERIFIKASI] });
      fake.player.findMany.mockClear();
      await request(app).get("/api/players?posisi=GK").set("Authorization", `Bearer ${ADMIN()}`);
      expect(fake.player.findMany.mock.calls[0][0].where).toEqual({ posisiDefault: "GK" });
    });

    it("deactivated but never verified: still hidden from members", async () => {
      Object.assign(db.users.find((u) => u.id === 4), { isActive: false });
      const m = await request(app).get("/api/players").set("Authorization", `Bearer ${MEMBER()}`);
      expect(m.body.data.map((p) => p.id)).not.toContain(40);
      expect((await request(app).get("/api/players/40").set("Authorization", `Bearer ${MEMBER()}`)).status).toBe(404);
    });

    it("GET /api/players/:id: member 404 for an Unverified player, admin 200", async () => {
      const m = await request(app).get("/api/players/40").set("Authorization", `Bearer ${MEMBER()}`);
      expect(m.status).toBe(404);
      expect(m.body).toEqual({ error: "Player not found" });
      expect((await request(app).get("/api/players/2").set("Authorization", `Bearer ${MEMBER()}`)).status).toBe(200);
      const a = await request(app).get("/api/players/40").set("Authorization", `Bearer ${ADMIN()}`);
      expect(a.status).toBe(200);
      expect(a.body.data.id).toBe(40);
    });

    it("after approval the member sees the player", async () => {
      await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      const m = await request(app).get("/api/players").set("Authorization", `Bearer ${MEMBER()}`);
      expect(m.body.data.map((p) => p.id)).toContain(40);
      expect((await request(app).get("/api/players/40").set("Authorization", `Bearer ${MEMBER()}`)).status).toBe(200);
    });

    it("verified earlier then deactivated: shown like any inactive player", async () => {
      Object.assign(db.users.find((u) => u.id === 4), { isActive: false, disetujuiPada: new Date(), disetujuiOleh: 1 });
      expect((await request(app).get("/api/players/40").set("Authorization", `Bearer ${MEMBER()}`)).status).toBe(200);
    });
  });

  describe("privacy of the new columns", () => {
    it("GET /api/users (admin) carries daftarMandiri, disetujuiPada and status", async () => {
      const res = await request(app).get("/api/users").set("Authorization", `Bearer ${ADMIN()}`);
      expect(res.status).toBe(200);
      const u4 = res.body.data.find((u) => u.id === 4);
      expect(u4).toMatchObject({ daftarMandiri: true, disetujuiPada: null, status: "unverified" });
      expect(u4).not.toHaveProperty("menungguPersetujuan");
      expect(res.body.data.find((u) => u.id === 2)).toMatchObject({ daftarMandiri: false, status: "aktif" });
      expect(res.body.data.find((u) => u.id === 3)).toMatchObject({ status: "nonaktif" });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion|menungguPersetujuan/);
    });

    it("GET /api/me has no self-registration columns, only the derived terverifikasi", async () => {
      for (const t of [MEMBER(), UNVERIFIED()]) {
        const res = await request(app).get("/api/me").set("Authorization", `Bearer ${t}`);
        expect(res.status).toBe(200);
        expect(Object.keys(res.body.user).sort()).toEqual(["id", "kapabilitas", "mustChangePassword", "playerId", "role", "terverifikasi", "username"]);
      }
    });

    it("POST /api/login success has no self-registration columns, only the derived terverifikasi", async () => {
      for (const u of ["member_dummy", "081200000040"]) {
        const res = await login(u, PASSWORD);
        expect(Object.keys(res.body.user).sort()).toEqual(["id", "kapabilitas", "mustChangePassword", "playerId", "role", "terverifikasi", "username"]);
      }
    });
  });
  // Rencana 2026-12-20: Unverified may not register for events or order merchandise.
  describe("Unverified: blocked actions (403 BELUM_TERVERIFIKASI)", () => {
    const BELUM = {
      error: "Akun Anda belum diverifikasi admin. Hubungi admin untuk verifikasi.",
      code: "BELUM_TERVERIFIKASI",
    };

    it("POST /api/events/:id/registration -> 403 { error, code }", async () => {
      const res = await request(app).post("/api/events/1/registration").set("Authorization", `Bearer ${UNVERIFIED()}`).send({ posisi: "MID" });
      expect(res.status).toBe(403);
      expect(res.body).toEqual(BELUM);
    });

    it("POST /api/merchandise/:id/pesanan -> 403 { error, code }", async () => {
      const res = await request(app).post("/api/merchandise/1/pesanan").set("Authorization", `Bearer ${UNVERIFIED()}`).send({ ukuran: "M", jumlah: 1 });
      expect(res.status).toBe(403);
      expect(res.body).toEqual(BELUM);
    });

    it("the check is fresh from the DB: verified -> no longer refused with the same token", async () => {
      const t = UNVERIFIED();
      await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      const res = await request(app).post("/api/events/1/registration").set("Authorization", `Bearer ${t}`).send({ posisi: "MID" });
      expect(res.body.code).not.toBe("BELUM_TERVERIFIKASI");
      expect(res.status).not.toBe(403);
    });

    it("a verified member is not refused by this check", async () => {
      for (const [url, body] of [["/api/events/1/registration", { posisi: "MID" }], ["/api/merchandise/1/pesanan", { ukuran: "M", jumlah: 1 }]]) {
        const res = await request(app).post(url).set("Authorization", `Bearer ${MEMBER()}`).send(body);
        expect(res.body.code).not.toBe("BELUM_TERVERIFIKASI");
      }
    });

    it("cancel routes are not refused with BELUM_TERVERIFIKASI", async () => {
      const a = await request(app).delete("/api/events/1/registration").set("Authorization", `Bearer ${UNVERIFIED()}`);
      const b = await request(app).post("/api/me/pesanan-merchandise/1/batal").set("Authorization", `Bearer ${UNVERIFIED()}`);
      for (const r of [a, b]) expect(r.body.code).not.toBe("BELUM_TERVERIFIKASI");
    });
  });

  describe("player email (admin only, own email in /api/me/profile)", () => {
    beforeEach(() => {
      db.players.find((p) => p.id === 1).email = "pemain1@contoh.test";
      db.players.find((p) => p.id === 2).email = "pemain2@contoh.test";
    });

    it("GET /api/players: admin sees email, member never", async () => {
      const a = await request(app).get("/api/players").set("Authorization", `Bearer ${ADMIN()}`);
      expect(a.body.data.find((p) => p.id === 2).email).toBe("pemain2@contoh.test");
      for (const t of [MEMBER(), UNVERIFIED()]) {
        const m = await request(app).get("/api/players").set("Authorization", `Bearer ${t}`);
        expect(m.status).toBe(200);
        expect(JSON.stringify(m.body)).not.toMatch(/contoh\.test|"email"/);
      }
    });

    it("GET /api/players/:id: member gets no email (also not their own), admin does", async () => {
      const m = await request(app).get("/api/players/1").set("Authorization", `Bearer ${MEMBER()}`);
      expect(m.status).toBe(200);
      expect(m.body.data).not.toHaveProperty("email");
      const a = await request(app).get("/api/players/2").set("Authorization", `Bearer ${ADMIN()}`);
      expect(a.body.data.email).toBe("pemain2@contoh.test");
    });

    it("GET /api/me/profile: own email only", async () => {
      const res = await request(app).get("/api/me/profile").set("Authorization", `Bearer ${MEMBER()}`);
      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe("pemain1@contoh.test");
      expect(JSON.stringify(res.body)).not.toContain("pemain2@contoh.test");
    });

    it("POST /api/players (admin): email normalised; invalid -> 400", async () => {
      const base = { nama: "Pemain Dummy 9", tglBergabung: "2026-12-20", posisiDefault: "DEF" };
      const ok = await request(app).post("/api/players").set("Authorization", `Bearer ${ADMIN()}`).send({ ...base, email: " P9@Contoh.TEST " });
      expect(ok.status).toBe(201);
      expect(ok.body.data.email).toBe("p9@contoh.test");
      const tanpa = await request(app).post("/api/players").set("Authorization", `Bearer ${ADMIN()}`).send({ ...base, nama: "Pemain Dummy 10" });
      expect(tanpa.body.data.email).toBeNull();
      const salah = await request(app).post("/api/players").set("Authorization", `Bearer ${ADMIN()}`).send({ ...base, email: "salah" });
      expect(salah.status).toBe(400);
      expect(salah.body).toEqual({ error: "Email tidak valid." });
    });

    it("PUT /api/players/:id (admin): set, clear with '', invalid -> 400, missing keeps it", async () => {
      const put = (body) => request(app).put("/api/players/2").set("Authorization", `Bearer ${ADMIN()}`).send(body);
      expect((await put({ email: "Baru@Contoh.TEST" })).body.data.email).toBe("baru@contoh.test");
      expect((await put({ nama: "Pemain Dummy 2" })).body.data.email).toBe("baru@contoh.test");
      expect((await put({ email: "" })).body.data.email).toBeNull();
      const salah = await put({ email: "x@y" });
      expect(salah.status).toBe(400);
      expect(salah.body).toEqual({ error: "Email tidak valid." });
    });
  });

  describe("GET /api/players-stats: Unverified players counted for admins only", () => {
    const stats = (t) => request(app).get("/api/players-stats").set("Authorization", `Bearer ${t}`);

    it("member (verified or not) gets totals without the Unverified player, admin with it", async () => {
      for (const t of [MEMBER(), UNVERIFIED()]) {
        const m = await stats(t);
        expect(m.status).toBe(200);
        expect(m.body.data.total).toBe(2);
      }
      const a = await stats(ADMIN());
      expect(a.status).toBe(200);
      expect(a.body.data.total).toBe(3);
    });

    it("query shape: member count/groupBy carry FILTER_PEMAIN_TERVERIFIKASI, admin only isActive", async () => {
      const statusAkun = require("../services/statusAkun");
      const terfilter = { isActive: true, AND: [statusAkun.FILTER_PEMAIN_TERVERIFIKASI] };
      fake.player.count.mockClear();
      fake.player.groupBy.mockClear();
      await stats(MEMBER());
      expect(fake.player.count.mock.calls[0][0].where).toEqual(terfilter);
      expect(fake.player.groupBy.mock.calls.map((c) => c[0].where)).toEqual([terfilter, terfilter]);
      fake.player.count.mockClear();
      fake.player.groupBy.mockClear();
      await stats(ADMIN());
      expect(fake.player.count.mock.calls[0][0].where).toEqual({ isActive: true });
      expect(fake.player.groupBy.mock.calls.map((c) => c[0].where)).toEqual([{ isActive: true }, { isActive: true }]);
    });

    it("after verification members count the player too", async () => {
      await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect((await stats(MEMBER())).body.data.total).toBe(3);
    });
  });

  describe("GET /api/points/leaderboard: Unverified players shown to admins only", () => {
    const papan = (t) => request(app).get("/api/points/leaderboard").set("Authorization", `Bearer ${t}`);
    beforeEach(() => {
      db.hasilGroupBy.pointTransaction = [
        { playerId: 1, _sum: { poin: 5 } },
        { playerId: 40, _sum: { poin: 9 } },
      ];
    });

    it("member (verified or not) does not see the Unverified player; admin does", async () => {
      for (const t of [MEMBER(), UNVERIFIED()]) {
        const m = await papan(t);
        expect(m.status).toBe(200);
        expect(m.body.data.peringkat.map((r) => r.playerId)).toEqual([1]);
      }
      const a = await papan(ADMIN());
      expect(a.status).toBe(200);
      expect(a.body.data.peringkat.map((r) => [r.rank, r.playerId, r.totalPoin])).toEqual([
        [1, 40, 9],
        [2, 1, 5],
      ]);
    });

    it("admin still only sees active players", async () => {
      Object.assign(db.players.find((p) => p.id === 40), { isActive: false });
      const a = await papan(ADMIN());
      expect(a.body.data.peringkat.map((r) => r.playerId)).toEqual([1]);
    });

    it("after verification members see the player too", async () => {
      await request(app).post("/api/users/4/setujui").set("Authorization", `Bearer ${ADMIN()}`);
      expect((await papan(MEMBER())).body.data.peringkat.map((r) => r.playerId)).toEqual([40, 1]);
    });
  });

  // Rencana 2026-12-27 (T2): lihatPemainUnverified and kelolaUser are admin-only
  // capabilities, so staff roles read players like members do.
  describe("staff roles (eo, keuangan, pengurus): no Unverified players, no account summary", () => {
    const STAF = [
      [10, "eo_dummy", "eo"],
      [11, "keuangan_dummy", "keuangan"],
      [12, "pengurus_dummy", "pengurus"],
    ];
    beforeEach(() => {
      for (const [id, username, role] of STAF) {
        db.users.push({ id, username, role, isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null });
      }
      db.hasilGroupBy.pointTransaction = [
        { playerId: 1, _sum: { poin: 5 } },
        { playerId: 40, _sum: { poin: 9 } },
      ];
    });

    it.each(STAF)("user %i (%s, role %s): players, player detail, stats and leaderboard hide the Unverified player", async (id, username, role) => {
      const t = token(id, username, role);
      const list = await request(app).get("/api/players").set("Authorization", `Bearer ${t}`);
      expect(list.status).toBe(200);
      expect(list.body.data.map((p) => p.id).sort()).toEqual([1, 2]);
      for (const p of list.body.data) expect(p).not.toHaveProperty("account");
      expect(JSON.stringify(list.body)).not.toContain("username");
      expect((await request(app).get("/api/players/40").set("Authorization", `Bearer ${t}`)).status).toBe(404);
      const stats = await request(app).get("/api/players-stats").set("Authorization", `Bearer ${t}`);
      expect(stats.body.data.total).toBe(2);
      const papan = await request(app).get("/api/points/leaderboard").set("Authorization", `Bearer ${t}`);
      expect(papan.body.data.peringkat.map((r) => r.playerId)).toEqual([1]);
    });

    it("eo: player query carries FILTER_PEMAIN_TERVERIFIKASI and no account include (like a member)", async () => {
      const statusAkun = require("../services/statusAkun");
      fake.player.findMany.mockClear();
      await request(app).get("/api/players?posisi=GK").set("Authorization", `Bearer ${token(10, "eo_dummy", "eo")}`);
      const q = fake.player.findMany.mock.calls[0][0];
      expect(q.where).toEqual({ AND: [{ posisiDefault: "GK" }, statusAkun.FILTER_PEMAIN_TERVERIFIKASI] });
      expect(q).not.toHaveProperty("include");
    });

    it("admin still gets the account summary include", async () => {
      fake.player.findMany.mockClear();
      await request(app).get("/api/players").set("Authorization", `Bearer ${ADMIN()}`);
      expect(fake.player.findMany.mock.calls[0][0].include).toEqual({ user: { select: { id: true, username: true, isActive: true } } });
    });
  });

  describe("control characters in nama / email -> 400", () => {
    const BODY_KK = { noHp: "081200000060", nama: "Calon Dummy 60", posisiDefault: "MID", password: "password-dummy-60" };

    it.each([["Calon\u0000Dummy"], ["Calon\nDummy"], ["Calon\tDummy"], ["Calon\u001bDummy"], ["Calon\u007fDummy"]])(
      "POST /api/daftar nama %j -> 400 'Nama tidak valid.', nothing created",
      async (nama) => {
        const res = await daftar({ ...BODY_KK, nama });
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Nama tidak valid." });
        expect(db.users.some((u) => u.username === "081200000060")).toBe(false);
      },
    );

    it.each([["calon\u0000@contoh.test"], ["calon@contoh.test\u007f"], ["calon\u0001@contoh.test"]])(
      "POST /api/daftar email %j -> 400 'Email tidak valid.'",
      async (email) => {
        const res = await daftar({ ...BODY_KK, email });
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Email tidak valid." });
        expect(db.users.some((u) => u.username === "081200000060")).toBe(false);
      },
    );

    it("leading / trailing whitespace is still trimmed, not refused", async () => {
      const res = await daftar({ ...BODY_KK, nama: "  Calon Dummy 60\n" });
      expect(res.status).toBe(201);
      expect(res.body.data.nama).toBe("Calon Dummy 60");
    });

    it("admin POST /api/players and PUT /api/players/:id: nama with a control character -> 400", async () => {
      const post = await request(app).post("/api/players").set("Authorization", `Bearer ${ADMIN()}`).send({ nama: "Pemain\u0000Dummy", posisiDefault: "MID" });
      expect(post.status).toBe(400);
      expect(post.body).toEqual({ error: "Nama tidak valid." });
      const put = await request(app).put("/api/players/2").set("Authorization", `Bearer ${ADMIN()}`).send({ nama: "Pemain\u007fDummy" });
      expect(put.status).toBe(400);
      expect(put.body).toEqual({ error: "Nama tidak valid." });
      expect(db.players.find((p) => p.id === 2).nama).toBe("Pemain Dummy 2");
      const email = await request(app).put("/api/players/2").set("Authorization", `Bearer ${ADMIN()}`).send({ email: "a\u0000@contoh.test" });
      expect(email.status).toBe(400);
      expect(email.body).toEqual({ error: "Email tidak valid." });
    });
  });

  describe("rejected (tolak) while logged in", () => {
    it("an active Unverified account with a valid token gets 401 on /api/me after admin tolak", async () => {
      const t = UNVERIFIED();
      const before = await request(app).get("/api/me").set("Authorization", `Bearer ${t}`);
      expect(before.status).toBe(200);
      expect(before.body.user).toMatchObject({ id: 4, terverifikasi: false });
      const tolak = await request(app).post("/api/users/4/tolak").set("Authorization", `Bearer ${ADMIN()}`);
      expect(tolak.status).toBe(200);
      const after = await request(app).get("/api/me").set("Authorization", `Bearer ${t}`);
      expect(after.status).toBe(401);
      expect(after.body).toEqual({ error: expect.any(String) });
      // and nothing else works with that token either
      expect((await request(app).get("/api/players").set("Authorization", `Bearer ${t}`)).status).toBe(401);
    });
  });
});

// ---------------------------------------------------------------------------
// 6. Migration
// ---------------------------------------------------------------------------
describe("migration 20261222090000_daftar_mandiri", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261222090000_daftar_mandiri";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  it("comes right after htm_gk_min_poin", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261221090000_htm_gk_min_poin") + 1);
  });

  it("only touches users and login_attempts", () => {
    expect(statements).toHaveLength(4);
    for (const s of statements) expect(s).toMatch(/^ALTER TABLE "(users|login_attempts)" /);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE|UPDATE |TRUNCATE|CREATE TABLE|"players"|"events"/i);
  });

  it("adds daftar_mandiri NOT NULL DEFAULT false and two nullable approval columns", () => {
    expect(sql).toMatch(/ADD COLUMN\s+"daftar_mandiri" BOOLEAN NOT NULL DEFAULT false,/);
    expect(sql).toMatch(/ADD COLUMN\s+"disetujui_oleh" INTEGER,/);
    expect(sql).toMatch(/ADD COLUMN\s+"disetujui_pada" TIMESTAMP\(3\);/);
  });

  it("approval columns only on self-registered accounts", () => {
    expect(sql).toContain(
      'ALTER TABLE "users" ADD CONSTRAINT "users_disetujui_check" CHECK (("disetujui_pada" IS NULL AND "disetujui_oleh" IS NULL) OR "daftar_mandiri");',
    );
  });

  it("widens the login_attempts jenis CHECK with exactly the login + public jenis of that time", () => {
    expect(sql).toContain('ALTER TABLE "login_attempts" DROP CONSTRAINT "login_attempts_jenis_check";');
    const m = /ADD CONSTRAINT "login_attempts_jenis_check" CHECK \("jenis" IN \(([^)]*)\)\);/.exec(sql);
    expect(m).not.toBeNull();
    const nilai = m[1].split(",").map((s) => s.trim().replace(/'/g, ""));
    // 'lupa_pw' was added later (migration 20261228090000_permintaan_reset_password).
    expect(nilai.sort()).toEqual([...loginRateLimit.JENIS, ...rl.JENIS_PUBLIK.filter((j) => j !== "lupa_pw")].sort());
  });
});
