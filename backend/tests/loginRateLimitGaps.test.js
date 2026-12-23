/**
 * T3 rate limit login (peta fitur 1.6): gap tests (tes celah).
 *
 * Covers what loginRateLimitService.test.js and loginRateLimit.test.js do not:
 * bypass attempts (username variants, non-string/huge usernames, spoofed IP
 * headers per environment, IPv6 /64, ::ffff:), ordering (counting before the
 * user lookup/bcrypt, ip and u locks), fail-open edge cases (odd driver rows,
 * failing cleanup/logger, no raw data in logs or SQL), generic 429 for every
 * lock type, Retry-After from odd driver values, unlock by admin reset
 * (mixed-case usernames, failed resets), cleanup chance and JWT_SECRET.
 *
 * Same technique as loginRateLimit.test.js: server.js is loaded with a fake
 * Prisma in require.cache; login_attempts lives in memory and follows the A3
 * rules of sqlCatatPercobaan one statement at a time. No database, no
 * network. Users, passwords and IPs are dummy (IPs from documentation ranges).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const TEST_SECRET = "dummy-jwt-secret-for-gap-tests";
const PASSWORD = "password-dummy-123";
const HASH = bcrypt.hashSync(PASSWORD, 4);
const PESAN_429 = "Too many login attempts. Please try again later.";
const ip4 = (n) => `192.0.2.${n}`; // TEST-NET-1
const IP_A = "198.51.100.20"; // TEST-NET-2
const IP_B = "203.0.113.30"; // TEST-NET-3

// ---------------------------------------------------------------------------
// Dummy users
// ---------------------------------------------------------------------------
const USERS_AWAL = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0 },
  { id: 2, username: "member_dummy", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0 },
  { id: 3, username: "nonaktif_dummy", role: "user", isActive: false, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0 },
  { id: 4, username: "Pemain_Satu", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0 },
  { id: 5, username: "pemain_dua", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0 },
];
let users = [];

function cariUser(where = {}) {
  const u = users.find((x) => (where.id !== undefined ? x.id === where.id : x.username === where.username));
  return u ? { ...u } : null;
}

// ---------------------------------------------------------------------------
// In-memory login_attempts + clock (mirror of sqlCatatPercobaan, A3)
// ---------------------------------------------------------------------------
const db = { jam: 0, tabel: new Map(), galat: null, galatExecute: null, statements: [] };

function resetDb() {
  db.jam = Date.UTC(2026, 11, 14, 6, 0, 0);
  db.tabel = new Map();
  db.galat = null;
  db.galatExecute = null;
  db.statements = [];
}

const majukan = (detik) => {
  db.jam += detik * 1000;
};

function tagDari(query) {
  const m = /\/\* login_rate_limit:([a-z_]+) \*\//.exec(query.sql);
  if (!m) throw new Error("fake: unknown raw statement");
  return m[1];
}

const terkunci = (row, now) => row.terkunciSampai !== null && row.terkunciSampai > now;
const sisaDetik = (row, now) => (terkunci(row, now) ? Math.max(1, Math.ceil((row.terkunciSampai - now) / 1000)) : 0);

function jalankanCatat(query) {
  const now = db.jam;
  const n = (query.values.length - 15) / 6;
  if (!Number.isInteger(n) || n < 1 || n > 3) throw new Error("fake: bad catat layout");
  const hasil = [];
  for (let i = 0; i < n; i++) {
    const [kunci, jenis, usernameHash, batas, jendelaDetik, kunciDetik] = query.values.slice(i * 6, i * 6 + 6);
    let row = db.tabel.get(kunci);
    let baru = false;
    if (!row) {
      row = { kunci, jenis, usernameHash, jumlahGagal: 1, jendelaMulai: now, terkunciSampai: 1 > batas ? now + kunciDetik * 1000 : null, diperbaruiPada: now };
      db.tabel.set(kunci, row);
    } else if (terkunci(row, now)) {
      // unchanged
    } else if (row.jendelaMulai <= now - jendelaDetik * 1000 || row.terkunciSampai !== null) {
      // window over, or an expired lock (same as sqlCatatPercobaan)
      Object.assign(row, { jumlahGagal: 1, jendelaMulai: now, terkunciSampai: null, diperbaruiPada: now });
    } else {
      const jumlah = row.jumlahGagal + 1;
      baru = jumlah > batas;
      Object.assign(row, { jumlahGagal: jumlah, terkunciSampai: baru ? now + kunciDetik * 1000 : null, diperbaruiPada: now });
    }
    hasil.push({ kunci: row.kunci, jenis: row.jenis, terkunci: terkunci(row, now), retryAfter: sisaDetik(row, now), baruTerkunci: baru });
  }
  return hasil;
}

function jalankanExecute(query) {
  const now = db.jam;
  const tag = tagDari(query);
  let jumlah = 0;
  if (tag === "sukses_hapus") {
    for (const k of query.values) {
      const row = db.tabel.get(k);
      if (row && row.jenis === "ui") {
        db.tabel.delete(k);
        jumlah++;
      }
    }
  } else if (tag === "sukses_kurangi") {
    for (const k of query.values) {
      const row = db.tabel.get(k);
      if (row && (row.jenis === "ip" || row.jenis === "u")) {
        row.jumlahGagal = Math.max(row.jumlahGagal - 1, 0);
        row.diperbaruiPada = now;
        jumlah++;
      }
    }
  } else if (tag === "hapus_username") {
    for (const [k, row] of db.tabel) {
      if (row.usernameHash === query.values[0]) {
        db.tabel.delete(k);
        jumlah++;
      }
    }
  } else if (tag === "bersihkan") {
    for (const [k, row] of db.tabel) {
      if (row.diperbaruiPada < now - 24 * 3600 * 1000 && (row.terkunciSampai === null || row.terkunciSampai < now)) {
        db.tabel.delete(k);
        jumlah++;
      }
    }
  } else {
    throw new Error("fake: unknown execute statement");
  }
  return jumlah;
}

const queryRaw = vi.fn(async (query) => {
  await Promise.resolve();
  db.statements.push({ jenis: "query", tag: tagDari(query), sql: query.sql, values: query.values });
  if (db.galat) throw db.galat;
  return jalankanCatat(query);
});

const executeRaw = vi.fn(async (query) => {
  await Promise.resolve();
  db.statements.push({ jenis: "execute", tag: tagDari(query), sql: query.sql, values: query.values });
  if (db.galat) throw db.galat;
  if (db.galatExecute) throw db.galatExecute;
  return jalankanExecute(query);
});

const userModel = {
  findUnique: vi.fn(async ({ where }) => cariUser(where)),
  update: vi.fn(async ({ where, data }) => {
    const u = users.find((x) => x.id === where.id);
    if (!u) return null;
    for (const [k, v] of Object.entries(data)) {
      if (k === "tokenVersion" && v && typeof v === "object") u.tokenVersion += v.increment;
      else u[k] = v;
    }
    return { ...u };
  }),
  count: vi.fn(async () => users.length),
  findMany: vi.fn(async () => []),
};

const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop === "$queryRaw") return queryRaw;
      if (prop === "$executeRaw") return executeRaw;
      if (prop === "$transaction") return async (fn) => (Array.isArray(fn) ? Promise.all(fn) : fn(fakePrisma));
      if (prop.startsWith("$")) return async () => undefined;
      if (prop === "user") return userModel;
      if (!target[prop]) {
        target[prop] = new Proxy(
          {},
          {
            get(_t, method) {
              return async () => {
                if (method === "findMany") return [];
                if (method === "count") return 0;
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

// ---------------------------------------------------------------------------
// Load server.js
// ---------------------------------------------------------------------------
let app;
let svc;
let errorSpy;
let warnSpy;
let logSpy;
let compareSpy;
const savedEnv = {};
const compareAsli = bcrypt.compare.bind(bcrypt);

beforeAll(() => {
  for (const k of ["JWT_SECRET", "VERCEL", "RENDER"]) savedEnv[k] = process.env[k];
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.VERCEL = "1";
  delete process.env.RENDER;

  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };

  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  // Fast compare: the dummy hash (cost 10) of unknown/inactive users is
  // skipped; real user hashes still go through bcrypt.
  compareSpy = vi.spyOn(bcrypt, "compare").mockImplementation(async (pw, hash) => {
    if (hash === HASH) return pw === PASSWORD;
    if (users.some((u) => u.passwordHash === hash)) return compareAsli(pw, hash);
    return false;
  });

  app = require("../server.js");
  svc = require("../services/loginRateLimitService.js");
});

afterAll(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.restoreAllMocks();
});

beforeEach(() => {
  resetDb();
  users = USERS_AWAL.map((u) => ({ ...u }));
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.VERCEL = "1";
  delete process.env.RENDER;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  queryRaw.mockClear();
  executeRaw.mockClear();
  userModel.findUnique.mockClear();
  compareSpy.mockClear();
  errorSpy.mockClear();
  warnSpy.mockClear();
  logSpy.mockClear();
});

afterEach(() => {
  Math.random.mockRestore();
});

/** Login in Vercel mode: the client IP comes from x-vercel-forwarded-for. */
const login = (username, password, ip = IP_A) => {
  const r = request(app).post("/api/login");
  if (ip) r.set("x-vercel-forwarded-for", ip);
  return r.send({ username, password });
};

/** Raw body + raw headers (env is whatever process.env says). */
const kirim = (body, headers = {}) => {
  const r = request(app).post("/api/login");
  for (const [k, v] of Object.entries(headers)) r.set(k, v);
  return r.send(body);
};

const kunciDari = (username, ip) =>
  Object.fromEntries(svc.kunciUntukPercobaan(username, ip, TEST_SECRET).map((k) => [k.jenis, k.kunci]));

const adminToken = () =>
  jwt.sign({ sub: "1", username: "admin_dummy", role: "admin", tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
const memberToken = () =>
  jwt.sign({ sub: "2", username: "member_dummy", role: "user", tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });

function expect429(res, retry) {
  expect(res.status).toBe(429);
  expect(res.body).toEqual({ success: false, error: PESAN_429, retryAfter: res.body.retryAfter });
  expect(Number.isInteger(res.body.retryAfter)).toBe(true);
  expect(res.body.retryAfter).toBeGreaterThanOrEqual(1);
  expect(res.headers["retry-after"]).toBe(String(res.body.retryAfter));
  if (retry !== undefined) expect(res.body.retryAfter).toBe(retry);
}

const semuaLog = () => JSON.stringify([errorSpy.mock.calls, warnSpy.mock.calls, logSpy.mock.calls], (_k, v) =>
  v instanceof Error ? { name: v.name, message: v.message, code: v.code, stack: v.stack } : v,
);

// ---------------------------------------------------------------------------
// Ordering (A2, A4)
// ---------------------------------------------------------------------------
describe("urutan: dihitung sebelum lookup user dan bcrypt", () => {
  it("percobaan normal: catat -> findUnique -> bcrypt -> sukses_hapus -> sukses_kurangi", async () => {
    const res = await login("member_dummy", PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const urutanCatat = queryRaw.mock.invocationCallOrder[0];
    expect(urutanCatat).toBeLessThan(userModel.findUnique.mock.invocationCallOrder[0]);
    expect(urutanCatat).toBeLessThan(compareSpy.mock.invocationCallOrder[0]);
    expect(compareSpy.mock.invocationCallOrder[0]).toBeLessThan(executeRaw.mock.invocationCallOrder[0]);
    expect(db.statements.map((s) => s.tag)).toEqual(["catat", "sukses_hapus", "sukses_kurangi"]);
  });

  it("password salah tidak memanggil catatSukses", async () => {
    await login("member_dummy", "salah-dummy");
    expect(db.statements.map((s) => s.tag)).toEqual(["catat"]);
  });

  it("kunci ip (21 percobaan lintas username): 429 walau password benar, tanpa findUnique dan bcrypt", async () => {
    for (let i = 1; i <= 20; i++) {
      expect((await login(`pemain_dummy_${i}`, "salah-dummy", ip4(10))).status).toBe(200);
    }
    userModel.findUnique.mockClear();
    compareSpy.mockClear();
    const res = await login("member_dummy", PASSWORD, ip4(10));
    expect429(res, 900);
    expect(userModel.findUnique).not.toHaveBeenCalled();
    expect(compareSpy).not.toHaveBeenCalled();
  });

  it("kunci u (31 percobaan lintas 7 IP): 429 dari IP baru walau password benar, retryAfter 1800", async () => {
    for (let ip = 1; ip <= 6; ip++) {
      for (let i = 0; i < 5; i++) {
        expect((await login("member_dummy", "salah-dummy", ip4(ip))).status).toBe(200);
      }
    }
    // 31st failure from a 7th IP: ui=1, ip=1, u=31 > 30 -> lock 30 minutes.
    expect429(await login("member_dummy", "salah-dummy", ip4(7)), 1800);

    userModel.findUnique.mockClear();
    compareSpy.mockClear();
    expect429(await login("member_dummy", PASSWORD, ip4(8)), 1800);
    expect429(await login("MEMBER_DUMMY", PASSWORD, "2001:db8:aa::1"));
    expect(userModel.findUnique).not.toHaveBeenCalled();
    expect(compareSpy).not.toHaveBeenCalled();

    // Other users are not affected by the u lock.
    const lain = await login("pemain_dua", PASSWORD, ip4(8));
    expect(lain.status).toBe(200);
    expect(lain.body.success).toBe(true);
  });

  it("percobaan pemicu kunci (ke-6) sudah 429 tanpa bcrypt (A5)", async () => {
    for (let i = 0; i < 5; i++) await login("member_dummy", "salah-dummy");
    compareSpy.mockClear();
    userModel.findUnique.mockClear();
    expect429(await login("member_dummy", "salah-dummy"), 900);
    expect(compareSpy).not.toHaveBeenCalled();
    expect(userModel.findUnique).not.toHaveBeenCalled();
  });

  // For 'u' the window (60 min) outlives the lock (30 min). Retry-After must
  // be the real waiting time: waiting exactly retryAfter seconds is enough,
  // one second less is not.
  it("kunci u: Retry-After dapat dipercaya (tunggu tepat retryAfter -> login sukses)", async () => {
    for (let ip = 1; ip <= 6; ip++) for (let i = 0; i < 5; i++) await login("member_dummy", "salah-dummy", ip4(ip));
    const kunci = await login("member_dummy", "salah-dummy", ip4(7));
    expect429(kunci, 1800);
    majukan(kunci.body.retryAfter - 1);
    expect429(await login("member_dummy", PASSWORD, ip4(8)), 1);
    majukan(1);
    const ok = await login("member_dummy", PASSWORD, ip4(8));
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Username bypass attempts
// ---------------------------------------------------------------------------
describe("bypass lewat variasi username", () => {
  it("spasi unicode (tab, newline, NBSP, em space, BOM) dan kapital masuk satu ember", async () => {
    const varian = ["\tMEMBER_DUMMY", "member_dummy\n", " Member_Dummy ", " member_dummy", "﻿member_DUMMY", "member_dummy"];
    const hasil = [];
    for (const v of varian) hasil.push(await login(v, "salah-dummy"));
    for (const r of hasil.slice(0, 5)) expect(r.status).toBe(200);
    expect429(hasil[5], 900);
    expect429(await login("member_dummy", PASSWORD));
    expect(db.tabel.get(kunciDari("member_dummy", IP_A).ui).jumlahGagal).toBe(6);
  });

  it("username bukan string hanya dihitung di kunci ip, tetapi tetap ikut mengunci IP", async () => {
    const bentuk = [123, ["member_dummy"], { $ne: "" }, null, true, { toString: "member_dummy" }, [], 0, false, ["a", "b"]];
    for (let i = 0; i < 20; i++) {
      const res = await kirim({ username: bentuk[i % bentuk.length], password: PASSWORD }, { "x-vercel-forwarded-for": ip4(20) });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: false });
    }
    expect([...db.tabel.values()].map((r) => r.jenis)).toEqual(["ip"]);
    expect(db.tabel.get(kunciDari("x", ip4(20)).ip).jumlahGagal).toBe(20);
    expect429(await login("member_dummy", PASSWORD, ip4(20)), 900);
  });

  it("body tanpa username, body array, dan body kosong juga dihitung di kunci ip", async () => {
    const h = { "x-vercel-forwarded-for": ip4(21) };
    await kirim({ password: PASSWORD }, h);
    await kirim(["member_dummy", PASSWORD], h);
    await kirim({}, h);
    await request(app).post("/api/login").set(h); // no body at all
    expect(db.tabel.get(kunciDari("x", ip4(21)).ip).jumlahGagal).toBe(4);
    expect([...db.tabel.values()].every((r) => r.jenis === "ip")).toBe(true);
  });

  it("username raksasa: tidak crash, kunci 64 hex, akhiran setelah 256 karakter tidak membuat ember baru", async () => {
    const dasar = "a".repeat(256);
    const hasil = [];
    for (let i = 0; i < 6; i++) hasil.push(await login(`${dasar}${"x".repeat(i * 1000)}${i}`, "salah-dummy"));
    for (const r of hasil.slice(0, 5)) expect(r.body).toEqual({ success: false });
    expect429(hasil[5], 900);
    for (const row of db.tabel.values()) expect(row.kunci).toMatch(/^[0-9a-f]{64}$/);
    expect(db.tabel.size).toBe(3);
    // No raw username in any SQL text or parameter.
    expect(JSON.stringify(db.statements)).not.toContain(dasar.slice(0, 32));
  });

  it("username '__proto__' dan body berkunci __proto__ tidak login dan tidak mencemari prototype", async () => {
    const r1 = await login("__proto__", PASSWORD);
    expect(r1.body).toEqual({ success: false });
    const r2 = await request(app)
      .post("/api/login")
      .set("x-vercel-forwarded-for", IP_A)
      .set("Content-Type", "application/json")
      .send('{"__proto__":{"username":"member_dummy","password":"password-dummy-123"}}');
    expect(r2.status).toBe(200);
    expect(r2.body).toEqual({ success: false });
    expect({}.username).toBeUndefined();
    // r1 counted ui/ip/u, r2 (no username) only ip.
    expect(db.tabel.get(kunciDari("__proto__", IP_A).ui).jumlahGagal).toBe(1);
    expect(db.tabel.get(kunciDari("x", IP_A).ip).jumlahGagal).toBe(2);
  });

  it("A7: salah password, user tidak ada, nonaktif, dan salah tipe dihitung sama di kunci ip", async () => {
    const ip = ip4(30);
    for (let i = 0; i < 5; i++) await login("member_dummy", "salah-dummy", ip);
    for (let i = 0; i < 5; i++) await login(`tidak_ada_${i}`, PASSWORD, ip);
    for (let i = 0; i < 5; i++) await login("nonaktif_dummy", PASSWORD, ip);
    for (let i = 0; i < 5; i++) await kirim({ username: 42, password: PASSWORD }, { "x-vercel-forwarded-for": ip });
    expect(db.tabel.get(kunciDari("x", ip).ip).jumlahGagal).toBe(20);
    expect429(await login("pemain_dua", PASSWORD, ip), 900);
  });
});

// ---------------------------------------------------------------------------
// IP header spoofing per environment (A11)
// ---------------------------------------------------------------------------
describe("pemalsuan header IP per lingkungan", () => {
  it("lokal: X-Forwarded-For/X-Real-IP/x-vercel-forwarded-for acak diabaikan (ui dan ip tetap terkunci)", async () => {
    delete process.env.VERCEL;
    delete process.env.RENDER;
    const palsu = (i) => ({
      "x-forwarded-for": `203.0.113.${100 + i}`,
      "x-real-ip": `198.51.100.${100 + i}`,
      "x-vercel-forwarded-for": `192.0.2.${100 + i}`,
    });
    for (let i = 0; i < 5; i++) {
      expect((await kirim({ username: "member_dummy", password: "salah-dummy" }, palsu(i))).status).toBe(200);
    }
    expect429(await kirim({ username: "member_dummy", password: PASSWORD }, palsu(5)), 900);
    // The socket address (supertest: ::ffff:127.0.0.1 or 127.0.0.1) is the key.
    const ui = [...db.tabel.values()].filter((r) => r.jenis === "ui");
    expect(ui).toHaveLength(1);
    const kunciSocket = [kunciDari("member_dummy", "127.0.0.1").ui, kunciDari("member_dummy", "::1").ui];
    expect(kunciSocket).toContain(ui[0].kunci);

    for (let i = 0; i < 15; i++) {
      await kirim({ username: `pemain_dummy_${i}`, password: "salah-dummy" }, palsu(10 + i));
    }
    // 6 + 15 = 21 attempts from one socket IP -> the ip key is locked.
    expect429(await kirim({ username: "pemain_dua", password: PASSWORD }, palsu(40)));
  });

  it("Vercel: x-vercel-forwarded-for tetap, X-Forwarded-For dan X-Real-IP acak -> tetap satu ember", async () => {
    for (let i = 0; i < 20; i++) {
      const res = await kirim(
        { username: `pemain_dummy_${i}`, password: "salah-dummy" },
        { "x-vercel-forwarded-for": IP_B, "x-forwarded-for": `198.51.100.${i + 1}`, "x-real-ip": `192.0.2.${i + 1}` },
      );
      expect(res.status).toBe(200);
    }
    expect429(
      await kirim({ username: "member_dummy", password: PASSWORD }, { "x-vercel-forwarded-for": IP_B, "x-forwarded-for": "198.51.100.250" }),
      900,
    );
  });

  it("Vercel: header proxy berisi beberapa IP (nilai palsu di belakang) memakai entri valid pertama", async () => {
    for (let i = 0; i < 5; i++) {
      await kirim({ username: "member_dummy", password: "salah-dummy" }, { "x-vercel-forwarded-for": `${IP_B}, 198.51.100.${i + 1}` });
    }
    expect429(await login("member_dummy", PASSWORD, IP_B));
  });

  // Accepted risk Q10: on Render the first X-Forwarded-For entry is trusted,
  // so a client that rotates it gets fresh 'ui'/'ip' keys. The 'u' key (per
  // username, across IPs) is the remaining guard and must still lock.
  it("Render: X-Forwarded-For dirotasi tetap kena kunci u pada percobaan ke-31", async () => {
    delete process.env.VERCEL;
    process.env.RENDER = "true";
    for (let i = 0; i < 30; i++) {
      const res = await kirim({ username: "member_dummy", password: "salah-dummy" }, { "x-forwarded-for": `198.51.100.${i + 1}, 10.0.0.1` });
      expect(res.status).toBe(200);
    }
    expect429(await kirim({ username: "member_dummy", password: PASSWORD }, { "x-forwarded-for": "203.0.113.200" }), 1800);
  });

  it("Render: x-vercel-forwarded-for diabaikan; tanpa X-Forwarded-For valid hanya kunci u", async () => {
    delete process.env.VERCEL;
    process.env.RENDER = "true";
    await kirim({ username: "member_dummy", password: "salah-dummy" }, { "x-vercel-forwarded-for": IP_A, "x-forwarded-for": "unknown" });
    expect([...db.tabel.values()].map((r) => r.jenis)).toEqual(["u"]);
  });

  it("IPv6: alamat berbeda dalam satu /64 berbagi kunci ui dan ip", async () => {
    for (let i = 1; i <= 5; i++) await login("member_dummy", "salah-dummy", `2001:db8:5:6::${i.toString(16)}`);
    expect429(await login("member_dummy", PASSWORD, "2001:db8:5:6:ffff:eeee:dddd:cccc"), 900);
    // Another /64 is another bucket.
    expect((await login("member_dummy", PASSWORD, "2001:db8:5:7::1")).body.success).toBe(true);

    for (let i = 1; i <= 20; i++) await login(`pemain_dummy_${i}`, "salah-dummy", `2001:db8:9:9:${i.toString(16)}::1`);
    expect429(await login("pemain_dua", PASSWORD, "2001:DB8:9:9::abcd"));
  });

  it("::ffff:a.b.c.d (titik maupun hex) dan a.b.c.d berbagi satu ember", async () => {
    const varian = ["::ffff:192.0.2.50", "192.0.2.50", "::FFFF:192.0.2.50", "::ffff:c000:232", "0:0:0:0:0:ffff:192.0.2.50"];
    for (const ip of varian) expect((await login("member_dummy", "salah-dummy", ip)).status).toBe(200);
    expect429(await login("member_dummy", PASSWORD, "[::ffff:192.0.2.50]"));
    expect(db.tabel.get(kunciDari("member_dummy", "192.0.2.50").ui).jumlahGagal).toBe(6);
  });
});

// ---------------------------------------------------------------------------
// Fail-open (A10)
// ---------------------------------------------------------------------------
describe("fail-open", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["objek", { terkunci: true, retryAfter: 900 }],
    ["baris rusak", [null, 1, "x", { terkunci: "true", retryAfter: 900 }]],
  ])("driver mengembalikan %s -> login diproses normal", async (_nama, nilai) => {
    queryRaw.mockImplementationOnce(async () => nilai);
    const res = await login("member_dummy", PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.headers["retry-after"]).toBeUndefined();
  });

  it("fail-open tidak terlihat dari respons (sama dengan gagal biasa, tanpa Retry-After)", async () => {
    const normal = await login("member_dummy", "salah-dummy");
    db.galat = Object.assign(new Error("koneksi putus"), { code: "P1001" });
    const failOpen = await login("member_dummy", "salah-dummy");
    expect(failOpen.status).toBe(normal.status);
    expect(failOpen.body).toEqual(normal.body);
    expect(failOpen.headers["retry-after"]).toBeUndefined();
  });

  it("console.error yang melempar saat fail-open tidak merusak login", async () => {
    db.galat = Object.assign(new Error("x"), { code: "P2024" });
    errorSpy.mockImplementationOnce(() => {
      throw new Error("logger rusak");
    });
    const res = await login("member_dummy", PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it("pembersihan dan koreksi sukses yang gagal: login tetap sukses, log tanpa username/IP/kunci", async () => {
    Math.random.mockReturnValue(0.001);
    db.galatExecute = Object.assign(new Error(`gagal untuk member_dummy dari ${IP_A}`), { code: "P2024" });
    const res = await login("member_dummy", PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith("login rate limit: success update failed", { galat: "P2024" });
    expect(errorSpy).toHaveBeenCalledWith("login rate limit: cleanup failed", { galat: "P2024" });
    const teks = semuaLog();
    const k = kunciDari("member_dummy", IP_A);
    expect(teks).not.toContain("member_dummy");
    expect(teks).not.toContain(IP_A);
    for (const kunci of Object.values(k)) expect(teks).not.toContain(kunci);
  });

  it("galat tanpa code dicatat dengan nama saja, bukan pesan", async () => {
    db.galat = new TypeError(`rusak member_dummy ${IP_A}`);
    await login("member_dummy", "salah-dummy");
    expect(errorSpy).toHaveBeenCalledWith("login rate limit: fail-open", { galat: "TypeError" });
    expect(semuaLog()).not.toContain("member_dummy");
  });
});

// ---------------------------------------------------------------------------
// Privacy of SQL and logs (A14, A15)
// ---------------------------------------------------------------------------
describe("privasi: tidak ada data mentah di SQL atau log", () => {
  it("alur lengkap (gagal, kunci, sukses, reset, pembersihan) tanpa username/IP mentah di SQL dan log", async () => {
    Math.random.mockReturnValue(0.001);
    const ipV6 = "2001:db8:77:88::5";
    for (let i = 0; i < 6; i++) await login("Pemain_Satu", "salah-dummy", ipV6);
    for (let i = 0; i < 21; i++) await login(`spray_dummy_${i}`, "salah-dummy", IP_B);
    await login("pemain_dua", PASSWORD, IP_A);
    await request(app).post("/api/users/4/reset-password").set("Authorization", `Bearer ${adminToken()}`).send({ password: "password-dummy-baru" });

    const sql = JSON.stringify(db.statements);
    const log = semuaLog();
    for (const mentah of ["pemain_satu", "Pemain_Satu", "spray_dummy", "pemain_dua", IP_A, IP_B, "2001:db8:77:88", "198.51.100", "203.0.113"]) {
      expect(sql).not.toContain(mentah);
      expect(log).not.toContain(mentah);
    }
    // Lock warnings (ui and ip) carry only jenis, 8 chars, retryAfter.
    const kunciLog = warnSpy.mock.calls.filter((c) => c[0] === "login rate limit: lock");
    expect(kunciLog.length).toBeGreaterThanOrEqual(2);
    for (const [, data] of kunciLog) {
      expect(Object.keys(data).sort()).toEqual(["jenis", "kunci", "retryAfter"]);
      expect(data.kunci).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it("satu peringatan per kunci baru, termasuk saat ui dan ip terkunci pada request yang sama", async () => {
    // ip at 15 from other usernames, then 6 for one username -> request 21
    // locks ip (21 > 20) and ui (6 > 5) together.
    for (let i = 0; i < 15; i++) await login(`spray_dummy_${i}`, "salah-dummy", ip4(60));
    for (let i = 0; i < 6; i++) await login("member_dummy", "salah-dummy", ip4(60));
    const kunciLog = warnSpy.mock.calls.filter((c) => c[0] === "login rate limit: lock");
    expect(kunciLog.map((c) => c[1].jenis).sort()).toEqual(["ip", "ui"]);
    // Further attempts while locked do not log again.
    await login("member_dummy", PASSWORD, ip4(60));
    expect(warnSpy.mock.calls.filter((c) => c[0] === "login rate limit: lock")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Generic 429 (A8) and Retry-After (A4)
// ---------------------------------------------------------------------------
describe("pesan 429 generik", () => {
  it("kunci ui, ip, dan u memberi body dan header yang sama (selain angka retryAfter)", async () => {
    // ui
    for (let i = 0; i < 6; i++) await login("member_dummy", "salah-dummy", ip4(70));
    const ui = await login("member_dummy", PASSWORD, ip4(70));
    // ip
    for (let i = 0; i < 21; i++) await login(`spray_dummy_${i}`, "salah-dummy", ip4(71));
    const ip = await login("pemain_dua", PASSWORD, ip4(71));
    // u
    for (let n = 0; n < 7; n++) for (let i = 0; i < 5; i++) await login("tidak_ada_dummy", "salah-dummy", ip4(80 + n));
    const u = await login("tidak_ada_dummy", PASSWORD, ip4(90));

    for (const r of [ui, ip, u]) expect429(r);
    const bentuk = (r) => ({ ...r.body, retryAfter: "N" });
    expect(bentuk(ip)).toEqual(bentuk(ui));
    expect(bentuk(u)).toEqual(bentuk(ui));
    const namaHeader = (r) =>
      Object.keys(r.headers)
        .filter((h) => !["date", "etag", "content-length", "connection", "keep-alive"].includes(h))
        .sort();
    expect(namaHeader(ip)).toEqual(namaHeader(ui));
    expect(namaHeader(u)).toEqual(namaHeader(ui));
    for (const r of [ui, ip, u]) {
      expect(Object.keys(r.headers).some((h) => /ratelimit|remaining/i.test(h))).toBe(false);
    }
  });

  it("kunci u untuk username yang ada dan yang tidak ada: retryAfter dan body identik", async () => {
    const kunciU = async (username, mulai) => {
      for (let n = 0; n < 7; n++) for (let i = 0; i < 5; i++) await login(username, "salah-dummy", ip4(mulai + n));
      return login(username, PASSWORD, ip4(mulai + 10));
    };
    const ada = await kunciU("member_dummy", 100);
    const tidak = await kunciU("tidak_ada_dummy_2", 150);
    expect429(ada, 1800);
    expect429(tidak, 1800);
    expect(tidak.body).toEqual(ada.body);
  });
});

describe("Retry-After dari nilai driver yang tidak biasa", () => {
  it.each([
    ["string pecahan '0.2'", "0.2", 1],
    ["0", 0, 1],
    ["negatif", -5, 1],
    ["NaN", "bukan-angka", 1],
    ["BigInt", 901n, 901],
    ["pecahan 899.01", 899.01, 900],
  ])("%s -> header dan body bilangan bulat >= 1", async (_nama, nilai, harap) => {
    queryRaw.mockImplementationOnce(async () => [{ kunci: "0".repeat(64), jenis: "ui", terkunci: true, retryAfter: nilai, baruTerkunci: false }]);
    expect429(await login("member_dummy", PASSWORD), harap);
  });

  it("beberapa kunci terkunci -> retryAfter terbesar", async () => {
    queryRaw.mockImplementationOnce(async () => [
      { kunci: "a".repeat(64), jenis: "ui", terkunci: true, retryAfter: 10, baruTerkunci: false },
      { kunci: "b".repeat(64), jenis: "ip", terkunci: false, retryAfter: 5000, baruTerkunci: false },
      { kunci: "c".repeat(64), jenis: "u", terkunci: true, retryAfter: "1700.2", baruTerkunci: false },
    ]);
    expect429(await login("member_dummy", PASSWORD), 1701);
  });

  it("ui dan u terkunci bersamaan di jalur nyata -> nilai terbesar (u)", async () => {
    for (let n = 0; n < 6; n++) for (let i = 0; i < 5; i++) await login("member_dummy", "salah-dummy", ip4(200 + n));
    // 31st from ip4(200): ui 6 > 5 (900 s) and u 31 > 30 (1800 s).
    expect429(await login("member_dummy", "salah-dummy", ip4(200)), 1800);
  });
});

// ---------------------------------------------------------------------------
// Admin reset unlocks (A12)
// ---------------------------------------------------------------------------
describe("reset password admin membuka kunci", () => {
  const reset = (id, password = "password-dummy-baru", token = adminToken()) =>
    request(app).post(`/api/users/${id}/reset-password`).set("Authorization", `Bearer ${token}`).send({ password });

  it("username tersimpan dengan huruf besar: kunci u dan ui dari banyak IP dibuka", async () => {
    for (let n = 0; n < 6; n++) for (let i = 0; i < 5; i++) await login("pemain_satu", "salah-dummy", ip4(210 + n));
    await login("PEMAIN_SATU", "salah-dummy", ip4(220));
    expect429(await login("Pemain_Satu", PASSWORD, ip4(221)), 1800);
    expect([...db.tabel.values()].filter((r) => r.jenis === "ui")).toHaveLength(8); // 6 + ip4(220) + ip4(221)

    const res = await reset(4);
    expect(res.status).toBe(200);
    expect([...db.tabel.values()].filter((r) => r.jenis !== "ip")).toHaveLength(0);
    // ip rows stay (not the user's; 5 or 1 attempts each, none locked).
    expect([...db.tabel.values()].filter((r) => r.jenis === "ip")).toHaveLength(8);

    const ok = await login("Pemain_Satu", "password-dummy-baru", ip4(210));
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });

  it("reset hanya membuka user itu, bukan user lain di IP yang sama", async () => {
    for (let i = 0; i < 6; i++) await login("member_dummy", "salah-dummy", ip4(230));
    for (let i = 0; i < 6; i++) await login("pemain_dua", "salah-dummy", ip4(230));
    expect((await reset(2)).status).toBe(200);
    expect((await login("member_dummy", "password-dummy-baru", ip4(230))).body.success).toBe(true);
    expect429(await login("pemain_dua", PASSWORD, ip4(230)));
  });

  it("reset gagal (password pendek 400, user tidak ada 404, oleh member 403, tanpa token 401) tidak membuka kunci", async () => {
    for (let i = 0; i < 6; i++) await login("member_dummy", "salah-dummy", ip4(240));
    db.statements = [];
    expect((await reset(2, "x")).status).toBe(400);
    expect((await reset(999)).status).toBe(404);
    expect((await reset(2, "password-dummy-baru", memberToken())).status).toBe(403);
    expect((await request(app).post("/api/users/2/reset-password").send({ password: "password-dummy-baru" })).status).toBe(401);
    expect(db.statements.filter((s) => s.tag === "hapus_username")).toHaveLength(0);
    expect429(await login("member_dummy", PASSWORD, ip4(240)));
  });

  it("kunci ip tidak dibuka oleh reset (bukan milik user)", async () => {
    for (let i = 0; i < 21; i++) await login(`spray_dummy_${i}`, "salah-dummy", ip4(250));
    expect((await reset(2)).status).toBe(200);
    expect429(await login("member_dummy", "password-dummy-baru", ip4(250)));
  });
});

// ---------------------------------------------------------------------------
// Cleanup chance (A13)
// ---------------------------------------------------------------------------
describe("pembersihan berpeluang 2%", () => {
  it("random tepat 0.02 tidak menjalankan pembersihan; 0.0199 menjalankan", async () => {
    Math.random.mockReturnValue(0.02);
    await login("member_dummy", "salah-dummy");
    expect(db.statements.some((s) => s.tag === "bersihkan")).toBe(false);
    Math.random.mockReturnValue(0.0199);
    await login("member_dummy", "salah-dummy");
    expect(db.statements.filter((s) => s.tag === "bersihkan")).toHaveLength(1);
  });

  it("pada login sukses, pembersihan berjalan paling akhir dan tidak menghapus baris terkunci", async () => {
    for (let i = 0; i < 6; i++) await login("pemain_dua", "salah-dummy", IP_B);
    majukan(25 * 3600); // old rows; the pemain_dua lock has ended long ago
    for (let i = 0; i < 6; i++) await login("member_dummy", "salah-dummy", ip4(5)); // fresh lock
    Math.random.mockReturnValue(0.001);
    db.statements = [];
    const ok = await login("pemain_dua", PASSWORD, ip4(6));
    expect(ok.body.success).toBe(true);
    expect(db.statements.map((s) => s.tag)).toEqual(["catat", "sukses_hapus", "sukses_kurangi", "bersihkan"]);
    expect(db.tabel.has(kunciDari("pemain_dua", IP_B).ui)).toBe(false);
    expect(db.tabel.has(kunciDari("member_dummy", ip4(5)).ui)).toBe(true);
  });

  it("Math.random dipanggil sekali per login yang diproses, tidak untuk 429", async () => {
    await login("member_dummy", "salah-dummy");
    expect(Math.random).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) await login("member_dummy", "salah-dummy");
    Math.random.mockClear();
    await login("member_dummy", PASSWORD);
    expect(Math.random).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// JWT_SECRET
// ---------------------------------------------------------------------------
describe("tanpa JWT_SECRET", () => {
  it("JWT_SECRET hanya spasi -> 500 seperti sebelumnya, tanpa query limiter", async () => {
    process.env.JWT_SECRET = "   ";
    const res = await login("member_dummy", PASSWORD);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: "Server error." });
    expect(queryRaw).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it("rotasi JWT_SECRET mengganti semua kunci (penghitung lama tidak berlaku)", async () => {
    for (let i = 0; i < 6; i++) await login("member_dummy", "salah-dummy");
    expect429(await login("member_dummy", PASSWORD));
    process.env.JWT_SECRET = "dummy-jwt-secret-rotasi";
    const ok = await login("member_dummy", PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });

  it("hapusUntukUsername tanpa secret: reset tetap 200 lewat userService, tanpa query", async () => {
    const userService = require("../services/userService.js");
    const prisma = {
      $executeRaw: vi.fn(async () => 0),
      $transaction: vi.fn(async (fn) => fn(prisma)),
      permintaanResetPassword: { updateMany: vi.fn(async () => ({ count: 0 })) },
      user: {
        findUnique: vi.fn(async () => ({ id: 2, username: "member_dummy" })),
        update: vi.fn(async () => ({ id: 2 })),
      },
    };
    const hasher = { hash: async (pw) => `hashed:${pw}` };
    for (const secret of ["", "   ", undefined]) {
      prisma.$executeRaw.mockClear();
      const deps = { prisma, bcrypt: hasher, hasher, secret };
      if (secret === undefined) {
        const simpan = process.env.JWT_SECRET;
        delete process.env.JWT_SECRET;
        try {
          await expect(userService.resetPassword({ id: 1 }, "2", "password-dummy-baru", deps)).resolves.toBeUndefined();
        } finally {
          process.env.JWT_SECRET = simpan;
        }
      } else {
        await expect(userService.resetPassword({ id: 1 }, "2", "password-dummy-baru", deps)).resolves.toBeUndefined();
      }
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalled();
    }
  });
});
