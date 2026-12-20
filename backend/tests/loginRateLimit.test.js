/**
 * T2 rate limit login (peta fitur 1.6): HTTP tests for POST /api/login and
 * the unlock after an admin password reset.
 *
 * server.js is loaded with a fake Prisma in require.cache (same technique as
 * accessControl.test.js). The fake models the login_attempts table in memory
 * with an injected clock and applies the A3 rules of the real upsert
 * (services/loginRateLimitService.js, sqlCatatPercobaan) one statement at a
 * time, like Postgres does with its row locks. Statements are recognised by
 * the comment tag at the start of each SQL text. No database, no network.
 * All users, passwords and IPs are dummy (IPs from the documentation ranges).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const TEST_SECRET = "dummy-jwt-secret-for-rate-limit-tests";
const PASSWORD = "password-dummy-123";
const HASH = bcrypt.hashSync(PASSWORD, 4);
const IP_A = "192.0.2.10";
const IP_B = "198.51.100.20";
const IP_C = "203.0.113.30";
const PESAN_429 = "Too many login attempts. Please try again later.";

// ---------------------------------------------------------------------------
// Dummy users
// ---------------------------------------------------------------------------
const USERS_AWAL = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 2, username: "member_dummy", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  { id: 3, username: "nonaktif_dummy", role: "user", isActive: false, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
];
let users = [];

function cariUser(where = {}) {
  const u = users.find((x) => (where.id !== undefined ? x.id === where.id : x.username === where.username));
  return u ? { ...u } : null;
}

// ---------------------------------------------------------------------------
// In-memory login_attempts + clock
// ---------------------------------------------------------------------------
const db = {
  jam: 0, // ms, the DB's now()
  tabel: new Map(), // kunci -> { kunci, jenis, usernameHash, jumlahGagal, jendelaMulai, terkunciSampai, diperbaruiPada }
  galat: null, // when set, every raw statement throws it (fail-open tests)
  galatExecute: null, // only $executeRaw throws it
  statements: [],
};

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
const retryAfter = (row, now) => (terkunci(row, now) ? Math.max(1, Math.ceil((row.terkunciSampai - now) / 1000)) : 0);

/** A3 for one statement; synchronous, so statements never interleave. */
function jalankanCatat(query) {
  const now = db.jam;
  // Layout of sqlCatatPercobaan: 6 values per VALUES row, then 15 CASE params.
  const n = (query.values.length - 15) / 6;
  if (!Number.isInteger(n) || n < 1 || n > 3) throw new Error("fake: bad catat layout");
  const hasil = [];
  for (let i = 0; i < n; i++) {
    const [kunci, jenis, usernameHash, batas, jendelaDetik, kunciDetik] = query.values.slice(i * 6, i * 6 + 6);
    let row = db.tabel.get(kunci);
    let baru = false;
    if (!row) {
      row = {
        kunci,
        jenis,
        usernameHash,
        jumlahGagal: 1,
        jendelaMulai: now,
        terkunciSampai: 1 > batas ? now + kunciDetik * 1000 : null,
        diperbaruiPada: now,
      };
      db.tabel.set(kunci, row);
    } else if (terkunci(row, now)) {
      // unchanged
    } else if (row.jendelaMulai <= now - jendelaDetik * 1000 || row.terkunciSampai !== null) {
      // window over, or an expired lock (not locked here, see the branch above)
      Object.assign(row, { jumlahGagal: 1, jendelaMulai: now, terkunciSampai: null, diperbaruiPada: now });
    } else {
      const jumlah = row.jumlahGagal + 1;
      const kunciBaru = jumlah > batas;
      Object.assign(row, {
        jumlahGagal: jumlah,
        terkunciSampai: kunciBaru ? now + kunciDetik * 1000 : null,
        diperbaruiPada: now,
      });
      baru = kunciBaru;
    }
    hasil.push({
      kunci: row.kunci,
      jenis: row.jenis,
      terkunci: terkunci(row, now),
      retryAfter: retryAfter(row, now),
      baruTerkunci: baru,
    });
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
  if (tagDari(query) !== "catat") throw new Error("fake: unknown query statement");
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
let compareSpy;
const savedEnv = {};

beforeAll(() => {
  for (const k of ["JWT_SECRET", "VERCEL", "RENDER"]) savedEnv[k] = process.env[k];
  process.env.JWT_SECRET = TEST_SECRET;
  // Vercel mode: the client IP comes from x-vercel-forwarded-for, so each
  // test can pick its own dummy IP.
  process.env.VERCEL = "1";
  delete process.env.RENDER;

  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };

  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  compareSpy = vi.spyOn(bcrypt, "compare");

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
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no cleanup unless a test asks
  queryRaw.mockClear();
  executeRaw.mockClear();
  userModel.findUnique.mockClear();
  compareSpy.mockClear();
  errorSpy.mockClear();
  warnSpy.mockClear();
});

const login = (username, password, ip = IP_A) => {
  const r = request(app).post("/api/login");
  if (ip) r.set("x-vercel-forwarded-for", ip);
  return r.send({ username, password });
};

async function gagalBerkali(n, username, ip = IP_A) {
  const hasil = [];
  for (let i = 0; i < n; i++) hasil.push(await login(username, "salah-dummy", ip));
  return hasil;
}

const kunciDari = (username, ip) => {
  const keys = svc.kunciUntukPercobaan(username, ip, TEST_SECRET);
  return Object.fromEntries(keys.map((k) => [k.jenis, k.kunci]));
};

const adminToken = () =>
  jwt.sign({ sub: "1", username: "admin_dummy", role: "admin", tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });

function expect429(res, retry) {
  expect(res.status).toBe(429);
  expect(res.body).toEqual({ success: false, error: PESAN_429, retryAfter: res.body.retryAfter });
  expect(Number.isInteger(res.body.retryAfter)).toBe(true);
  expect(res.body.retryAfter).toBeGreaterThanOrEqual(1);
  expect(res.headers["retry-after"]).toBe(String(res.body.retryAfter));
  if (retry !== undefined) expect(res.body.retryAfter).toBe(retry);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("POST /api/login: lock per username+IP (ui)", () => {
  it("5 wrong passwords stay 200 {success:false}; the 6th is 429 even with the right password", async () => {
    const hasil = await gagalBerkali(5, "member_dummy");
    for (const r of hasil) {
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ success: false });
    }
    const res = await login("member_dummy", PASSWORD);
    expect429(res, 15 * 60);
    expect(res.body).not.toHaveProperty("token");
    expect(res.body).not.toHaveProperty("user");
  });

  it("Retry-After header equals retryAfter and counts down with the DB clock", async () => {
    await gagalBerkali(6, "member_dummy");
    majukan(100);
    const res = await login("member_dummy", PASSWORD);
    expect429(res, 800);
    majukan(0.5);
    expect429(await login("member_dummy", PASSWORD), 800); // 799.5 rounded up
  });

  it("CORS exposes Retry-After to the browser", async () => {
    await gagalBerkali(6, "member_dummy");
    const res = await login("member_dummy", PASSWORD).set("Origin", "https://contoh.example.com");
    expect(res.status).toBe(429);
    expect(res.headers["access-control-expose-headers"]).toMatch(/Retry-After/i);
  });

  it("the 429 body is identical for an existing, an unknown and an inactive user", async () => {
    const bodies = [];
    for (const [username, ip] of [
      ["member_dummy", IP_A],
      ["tidak_ada_dummy", IP_B],
      ["nonaktif_dummy", IP_C],
    ]) {
      const hasil = await gagalBerkali(5, username, ip);
      for (const r of hasil) expect(r.body).toEqual({ success: false });
      const res = await login(username, PASSWORD, ip);
      expect429(res);
      bodies.push({ body: res.body, header: res.headers["retry-after"] });
    }
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  it("username case and surrounding spaces share one bucket", async () => {
    await login("Member_Dummy", "salah-dummy");
    await login("MEMBER_DUMMY", "salah-dummy");
    await login(" member_dummy ", "salah-dummy");
    await login("member_DUMMY", "salah-dummy");
    await login("member_dummy", "salah-dummy");
    expect429(await login("mEmBeR_dUmMy", PASSWORD));
    expect(db.tabel.get(kunciDari("member_dummy", IP_A).ui).jumlahGagal).toBe(6);
  });

  it("another IP is not affected by the ui lock", async () => {
    await gagalBerkali(6, "member_dummy", IP_A);
    expect((await login("member_dummy", PASSWORD, IP_A)).status).toBe(429);
    const res = await login("member_dummy", PASSWORD, IP_B);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it("while locked, neither findUnique nor bcrypt runs", async () => {
    await gagalBerkali(6, "member_dummy");
    userModel.findUnique.mockClear();
    compareSpy.mockClear();
    for (const pw of [PASSWORD, "salah-dummy"]) {
      expect((await login("member_dummy", pw)).status).toBe(429);
    }
    expect(userModel.findUnique).not.toHaveBeenCalled();
    expect(compareSpy).not.toHaveBeenCalled();
  });

  it("logs one warning when the lock starts, with jenis and 8 chars of the key only", async () => {
    await gagalBerkali(5, "member_dummy");
    expect(warnSpy).not.toHaveBeenCalled();
    await login("member_dummy", "salah-dummy");
    await login("member_dummy", "salah-dummy");
    const kunciLog = warnSpy.mock.calls.filter((c) => c[0] === "login rate limit: lock");
    expect(kunciLog).toHaveLength(1);
    expect(kunciLog[0][1]).toEqual({ jenis: "ui", kunci: kunciDari("member_dummy", IP_A).ui.slice(0, 8), retryAfter: 900 });
    const teks = JSON.stringify(warnSpy.mock.calls);
    expect(teks).not.toContain("member_dummy");
    expect(teks).not.toContain(IP_A);
  });
});

describe("POST /api/login: lock per IP across usernames", () => {
  it("21 attempts from one IP with different usernames -> the 21st is 429", async () => {
    for (let i = 1; i <= 20; i++) {
      const res = await login(`pemain_dummy_${i}`, "salah-dummy", IP_B);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: false });
    }
    expect429(await login("pemain_dummy_21", "salah-dummy", IP_B), 900);
    // The ip lock covers a real user with the right password too.
    expect429(await login("member_dummy", PASSWORD, IP_B));
    // Another IP is fine.
    expect((await login("member_dummy", PASSWORD, IP_C)).body.success).toBe(true);
  });

  it("an expired username lock (u: 60 min window, 30 min lock) does not lock again", async () => {
    // 35 wrong attempts from 7 IPs (5 each, below ui and ip) -> u locks after 30.
    const ips = ["192.0.2.41", "192.0.2.42", "192.0.2.43", "192.0.2.44", "192.0.2.45", "192.0.2.46", "192.0.2.47"];
    for (const ip of ips) await gagalBerkali(5, "member_dummy", ip);
    expect429(await login("member_dummy", PASSWORD, IP_C));
    majukan(30 * 60);
    const ok = await login("member_dummy", PASSWORD, IP_C);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
    // A fresh window: one more wrong attempt does not lock either.
    const salah = await login("member_dummy", "salah-dummy", IP_B);
    expect(salah.status).toBe(200);
  });

  it("without a client IP only the username key is counted", async () => {
    await login("member_dummy", "salah-dummy", null);
    const jenis = [...db.tabel.values()].map((r) => r.jenis);
    expect(jenis).toEqual(["u"]);
  });
});

describe("POST /api/login: successful login", () => {
  it("deletes the ui row and only lowers ip and u by one", async () => {
    await gagalBerkali(4, "member_dummy");
    const k = kunciDari("member_dummy", IP_A);
    expect(db.tabel.get(k.ip).jumlahGagal).toBe(4);

    const ok = await login("member_dummy", PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
    expect(typeof ok.body.token).toBe("string");

    expect(db.tabel.has(k.ui)).toBe(false);
    // The success itself was counted (5), then lowered by one: 4, not reset.
    expect(db.tabel.get(k.ip).jumlahGagal).toBe(4);
    expect(db.tabel.get(k.u).jumlahGagal).toBe(4);

    // ui starts again: 5 more wrong passwords are allowed, the 6th locks.
    for (const r of await gagalBerkali(5, "member_dummy")) expect(r.status).toBe(200);
    expect(db.tabel.get(k.ip).jumlahGagal).toBe(9);
    expect429(await login("member_dummy", PASSWORD));
  });

  it("success keeps the old response contract", async () => {
    const ok = await login("member_dummy", PASSWORD);
    expect(Object.keys(ok.body).sort()).toEqual(["success", "token", "user"]);
    expect(ok.headers["retry-after"]).toBeUndefined();
  });
});

describe("POST /api/login: fixed window", () => {
  it("after the window the count starts again", async () => {
    await gagalBerkali(5, "member_dummy");
    majukan(15 * 60);
    const res = await login("member_dummy", "salah-dummy");
    expect(res.status).toBe(200);
    expect(db.tabel.get(kunciDari("member_dummy", IP_A).ui).jumlahGagal).toBe(1);
  });

  it("a lock ends after its duration and the right password works again", async () => {
    await gagalBerkali(6, "member_dummy");
    majukan(15 * 60 - 1);
    expect429(await login("member_dummy", PASSWORD), 1);
    majukan(1);
    const ok = await login("member_dummy", PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });
});

describe("POST /api/login: concurrency", () => {
  it("20 parallel wrong attempts for one username+IP -> at most 5 reach bcrypt", async () => {
    const hasil = await Promise.all(Array.from({ length: 20 }, () => login("member_dummy", "salah-dummy", IP_C)));
    const status = hasil.map((r) => r.status);
    expect(status.filter((s) => s === 200)).toHaveLength(5);
    expect(status.filter((s) => s === 429)).toHaveLength(15);
    expect(compareSpy.mock.calls.length).toBeLessThanOrEqual(5);
    expect(compareSpy).toHaveBeenCalledTimes(5);
    expect(db.tabel.get(kunciDari("member_dummy", IP_C).ui).jumlahGagal).toBe(6);
  });
});

describe("POST /api/login: fail-open", () => {
  it.each([["P2021"], ["P1001"], ["P2024"]])("limiter error %s -> login works without a limit, logged without raw data", async (code) => {
    db.galat = Object.assign(new Error(`gagal untuk member_dummy dari ${IP_A}`), { code });
    for (let i = 0; i < 7; i++) {
      const r = await login("member_dummy", "salah-dummy");
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ success: false });
    }
    const ok = await login("member_dummy", PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);

    expect(errorSpy).toHaveBeenCalledWith("login rate limit: fail-open", { galat: code });
    const teks = JSON.stringify(errorSpy.mock.calls);
    expect(teks).not.toContain("member_dummy");
    expect(teks).not.toContain(IP_A);
  });

  it("a failing success update does not break the login", async () => {
    db.galatExecute = Object.assign(new Error("tabel hilang"), { code: "P2021" });
    const ok = await login("member_dummy", PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });

  it("without JWT_SECRET the old behaviour stays (500, no limiter query)", async () => {
    delete process.env.JWT_SECRET;
    try {
      const res = await login("member_dummy", PASSWORD);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ success: false, error: "Server error." });
      expect(queryRaw).not.toHaveBeenCalled();
    } finally {
      process.env.JWT_SECRET = TEST_SECRET;
    }
  });
});

describe("POST /api/login: cleanup", () => {
  it("runs only when the random draw is below 2% and deletes old unlocked rows", async () => {
    await login("pemain_lama", "salah-dummy", IP_B);
    majukan(25 * 3600);
    expect(executeRaw).not.toHaveBeenCalled();

    Math.random.mockReturnValue(0.01);
    await login("member_dummy", "salah-dummy", IP_A);
    const bersih = db.statements.filter((s) => s.tag === "bersihkan");
    expect(bersih).toHaveLength(1);
    expect(bersih[0].values).toEqual([]);
    expect(db.tabel.has(kunciDari("pemain_lama", IP_B).ui)).toBe(false);
    expect(db.tabel.has(kunciDari("member_dummy", IP_A).ui)).toBe(true);
  });

  it("does not run for a 429", async () => {
    await gagalBerkali(6, "member_dummy");
    Math.random.mockReturnValue(0.0);
    db.statements = [];
    await login("member_dummy", PASSWORD);
    expect(db.statements.map((s) => s.tag)).toEqual(["catat"]);
  });
});

describe("POST /api/users/:id/reset-password unlocks the user (A12)", () => {
  it("deletes the user's ui and u rows; login with the new password works", async () => {
    await gagalBerkali(6, "member_dummy");
    expect((await login("member_dummy", PASSWORD)).status).toBe(429);
    const k = kunciDari("member_dummy", IP_A);

    const res = await request(app)
      .post("/api/users/2/reset-password")
      .set("Authorization", `Bearer ${adminToken()}`)
      .send({ password: "password-dummy-baru" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    expect(db.tabel.has(k.ui)).toBe(false);
    expect(db.tabel.has(k.u)).toBe(false);
    expect(db.tabel.has(k.ip)).toBe(true); // the IP counter is not the user's
    const hapus = db.statements.filter((s) => s.tag === "hapus_username");
    expect(hapus).toHaveLength(1);
    expect(hapus[0].values).toEqual([k.u]);

    const ok = await login("member_dummy", "password-dummy-baru");
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });

  it("still 200 when login_attempts does not exist yet", async () => {
    db.galatExecute = Object.assign(new Error('relation "login_attempts" does not exist'), { code: "P2010" });
    const res = await request(app)
      .post("/api/users/2/reset-password")
      .set("Authorization", `Bearer ${adminToken()}`)
      .send({ password: "password-dummy-baru" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(users.find((u) => u.id === 2).mustChangePassword).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith("login rate limit: unlock failed", { galat: "P2010" });
  });
});
