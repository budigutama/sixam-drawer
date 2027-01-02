/**
 * T1 lupa password (docs/rencana/2026-12-23-lupa-password.md).
 *
 * - userService: buatPasswordSementara, resetPasswordAcak (not for admin
 *   accounts), resetPassword (manual), permintaanResetMenunggu in the admin
 *   list (never in the session).
 * - Review T5: temporary password expiry (48 h, login 401 only with the right
 *   password), waiting requests closed ('dibatalkan') on every other path,
 *   conditional user update in setujui, ip_hash instead of the raw IP,
 *   90-day cleanup.
 * - services/lupaPasswordService.js with an in-memory fake Prisma: ajukan
 *   (every ignore branch, equivalent number forms, no second row),
 *   daftarMenunggu, setujui, tolak.
 * - HTTP (server.js with the fake in require.cache): POST /api/lupa-password
 *   (identical answers, 400, 429 + Retry-After), admin routes, admin reset
 *   without a password, the full flow (old password works until approval,
 *   sessions revoked after).
 * - Migration 20261228090000_permintaan_reset_password (content + order).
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

const userService = require("../services/userService");
const authService = require("../services/authService");
const lupa = require("../services/lupaPasswordService");
const rl = require("../services/rateLimitPublikService");
const loginRateLimit = require("../services/loginRateLimitService");
const { PESAN_TIDAK_VALID } = require("../services/nomorHp");

const TEST_SECRET = "dummy-jwt-secret-for-lupa-password-tests";
const PASSWORD_LAMA = "password-lama-dummy";
const HASH_LAMA = bcrypt.hashSync(PASSWORD_LAMA, 4);
const IP_A = "192.0.2.31";
const IP_B = "198.51.100.32";
const PESAN = "Permintaan terkirim. Admin akan mengirim password baru lewat WhatsApp ke nomor ini.";
const PESAN_429 = "Terlalu banyak percobaan. Coba lagi nanti.";
const ENAM_DIGIT = /^\d{6}$/;
const JAM_AWAL = Date.UTC(2026, 11, 23, 3, 0, 0);
const JAM_MS = 3600 * 1000;
const HARI_MS = 24 * JAM_MS;
// What is stored for a client IP: the public rate limit HMAC, never the IP.
const ipHash = (ip) => rl.kunciPublik("lupa_pw", ip, TEST_SECRET).kunci;

// bcrypt with 4 rounds (fast) but real: compare() works on the result.
const bcryptCepat = { hash: (pw) => bcrypt.hash(pw, 4), compare: bcrypt.compare };

// ---------------------------------------------------------------------------
// In-memory fake Prisma: users, players, permintaan_reset_password, limiter
// ---------------------------------------------------------------------------
function p2002(target) {
  return Object.assign(new Error("Unique constraint failed"), { code: "P2002", meta: { target } });
}

function cocokNilai(nilai, syarat) {
  if (syarat && typeof syarat === "object" && !(syarat instanceof Date)) {
    if (Array.isArray(syarat.in)) return syarat.in.includes(nilai);
    if ("not" in syarat) return !cocokNilai(nilai, syarat.not);
    if ("lt" in syarat) return nilai !== null && nilai !== undefined && nilai < syarat.lt;
    throw new Error(`fake: unsupported filter ${JSON.stringify(syarat)}`);
  }
  if (syarat === null) return nilai === null || nilai === undefined;
  return nilai === syarat;
}

function buatFake() {
  const db = {
    jam: JAM_AWAL,
    users: [],
    players: [],
    permintaan: [],
    seq: 0,
    limiter: new Map(),
    raw: [],
    galatInsert: null,
    galatHapus: null,
    // called inside setujui between the read and the conditional user update
    // (simulates a deactivation committed by another request in between)
    sebelumUserUpdateMany: null,
    hitung: { userFindMany: 0, createMany: 0 },
  };
  const pemainDari = (u) => db.players.find((p) => p.id === u.playerId) || null;

  const cocokUser = (u, where = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (k === "OR") return v.some((w) => cocokUser(u, w));
      if (k === "AND") return v.every((w) => cocokUser(u, w));
      if (k === "player") {
        const p = pemainDari(u);
        if (!v || !("is" in v)) throw new Error("fake: player filter needs { is }");
        if (v.is === null) return !p;
        return Boolean(p) && Object.entries(v.is).every(([pk, pv]) => cocokNilai(p[pk], pv));
      }
      return cocokNilai(u[k], v);
    });

  const proyeksiUser = (u, select) => {
    if (!u) return null;
    if (!select) return { ...u };
    const out = {};
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue;
      if (k === "player") {
        const p = pemainDari(u);
        out.player = p ? Object.fromEntries(Object.keys(v.select).map((pk) => [pk, p[pk] ?? null])) : null;
      } else if (k === "_count") {
        const where = v.select.permintaanResetPassword.where || {};
        out._count = {
          permintaanResetPassword: db.permintaan.filter(
            (r) => r.userId === u.id && Object.entries(where).every(([rk, rv]) => r[rk] === rv),
          ).length,
        };
      } else out[k] = u[k] === undefined ? null : u[k];
    }
    return out;
  };

  // CHECK constraints of the migration.
  const cekBaris = (r) => {
    if (!["menunggu", "disetujui", "ditolak", "dibatalkan"].includes(r.status)) throw new Error("CHECK status");
    if (!(r.kunciMenunggu === null || r.kunciMenunggu === r.userId)) throw new Error("CHECK kunci");
    if ((r.kunciMenunggu !== null) !== (r.status === "menunggu")) throw new Error("CHECK kunci status");
    if ((r.status === "menunggu") !== (r.diprosesPada === null)) throw new Error("CHECK diproses");
  };

  const user = {
    findMany: vi.fn(async ({ where, select, orderBy, take } = {}) => {
      db.hitung.userFindMany++;
      let rows = db.users.filter((u) => cocokUser(u, where));
      if (orderBy && orderBy.id === "asc") rows = [...rows].sort((a, b) => a.id - b.id);
      if (take) rows = rows.slice(0, take);
      return rows.map((u) => proyeksiUser(u, select));
    }),
    findUnique: vi.fn(async ({ where, select }) => proyeksiUser(db.users.find((u) => cocokUser(u, where)), select)),
    update: vi.fn(async ({ where, data, select }) => {
      const row = db.users.find((u) => u.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === "object" && "increment" in v) row[k] += v.increment;
        else row[k] = v;
      }
      return proyeksiUser(row, select);
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      if (db.sebelumUserUpdateMany) db.sebelumUserUpdateMany(db);
      let count = 0;
      for (const row of db.users.filter((u) => cocokUser(u, where))) {
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === "object" && "increment" in v) row[k] += v.increment;
          else row[k] = v;
        }
        count++;
      }
      return { count };
    }),
  };

  // where of permintaanResetPassword (incl. the relation filter { user: { is } })
  const cocokPermintaan = (r, where = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (k === "user") {
        const u = db.users.find((x) => x.id === r.userId);
        return Boolean(u) && cocokUser(u, v.is);
      }
      return cocokNilai(r[k], v);
    });

  const permintaanResetPassword = {
    createMany: vi.fn(async ({ data, skipDuplicates }) => {
      db.hitung.createMany++;
      if (db.galatInsert) throw db.galatInsert;
      let count = 0;
      for (const d of data) {
        if (d.kunciMenunggu != null && db.permintaan.some((r) => r.kunciMenunggu === d.kunciMenunggu)) {
          if (skipDuplicates) continue;
          throw p2002(["kunci_menunggu"]);
        }
        const row = {
          id: ++db.seq,
          userId: d.userId,
          dibuatPada: new Date(db.jam),
          ipHash: d.ipHash ?? null,
          status: d.status ?? "menunggu",
          diprosesPada: null,
          diprosesOleh: null,
          kunciMenunggu: d.kunciMenunggu ?? null,
        };
        cekBaris(row);
        db.permintaan.push(row);
        count++;
      }
      return { count };
    }),
    findMany: vi.fn(async ({ where = {}, orderBy, select }) => {
      let rows = db.permintaan.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
      if (orderBy) {
        rows = [...rows].sort((a, b) => a.dibuatPada - b.dibuatPada || a.id - b.id);
      }
      return rows.map((r) => {
        const out = {};
        for (const [k, v] of Object.entries(select)) {
          if (k === "user") out.user = proyeksiUser(db.users.find((u) => u.id === r.userId), v.select);
          else if (v) out[k] = r[k];
        }
        return out;
      });
    }),
    update: vi.fn(async ({ where, data }) => {
      const row = db.permintaan.find((r) => r.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      const baru = { ...row, ...data };
      cekBaris(baru);
      Object.assign(row, data);
      return { id: row.id };
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      const rows = db.permintaan.filter((r) => cocokPermintaan(r, where));
      for (const row of rows) cekBaris({ ...row, ...data });
      for (const row of rows) Object.assign(row, data);
      return { count: rows.length };
    }),
    deleteMany: vi.fn(async ({ where }) => {
      if (db.galatHapus) throw db.galatHapus;
      const sisa = db.permintaan.filter((r) => !cocokPermintaan(r, where));
      const count = db.permintaan.length - sisa.length;
      db.permintaan.splice(0, db.permintaan.length, ...sisa);
      return { count };
    }),
  };

  // rate_limit_publik:catat with db.jam (same model as tests/daftarMandiri.test.js).
  function catatPublik(query) {
    const [kunci, jenis, batas, jendelaDetik] = query.values;
    const now = db.jam;
    let row = db.limiter.get(kunci);
    if (!row) {
      row = { jenis, jumlah: 1, jendelaMulai: now, terkunciSampai: null };
      db.limiter.set(kunci, row);
    } else if (row.jendelaMulai <= now - jendelaDetik * 1000) {
      Object.assign(row, { jumlah: 1, jendelaMulai: now, terkunciSampai: null });
    } else {
      row.jumlah += 1;
      row.terkunciSampai = row.jumlah > batas ? row.jendelaMulai + jendelaDetik * 1000 : null;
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
        if (prop === "user") return user;
        if (prop === "permintaanResetPassword") return permintaanResetPassword;
        if (prop === "$transaction") {
          return async (fn) => {
            const simpan = [db.users.map((r) => ({ ...r })), db.permintaan.map((r) => ({ ...r }))];
            try {
              return await fn(fake);
            } catch (err) {
              db.users.splice(0, db.users.length, ...simpan[0]);
              db.permintaan.splice(0, db.permintaan.length, ...simpan[1]);
              throw err;
            }
          };
        }
        if (prop === "$queryRaw") {
          return async (query) => {
            db.raw.push(query.sql);
            if (/lupa_password:kunci/.test(query.sql)) {
              const r = db.permintaan.find((x) => x.id === query.values[0]);
              return r ? [{ id: r.id, userId: r.userId, status: r.status }] : [];
            }
            if (/rate_limit_publik:catat/.test(query.sql)) return catatPublik(query);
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
                return async () => {
                  if (method === "findMany" || method === "groupBy") return [];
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
  return fake;
}

// Dummy accounts. Every account has the same old password.
function isiData(db) {
  const akun = (id, username, extra = {}) => ({
    id,
    username,
    role: "user",
    isActive: true,
    passwordHash: HASH_LAMA,
    playerId: null,
    mustChangePassword: false,
    tokenVersion: 0,
    daftarMandiri: false,
    disetujuiPada: null,
    disetujuiOleh: null,
    passwordSementaraSampai: null,
    createdAt: new Date(JAM_AWAL),
    lastLogin: null,
    ...extra,
  });
  db.users.push(
    akun(1, "admin_dummy", { role: "admin" }),
    akun(2, "member_dummy", { playerId: 1 }), // found via the player's number
    akun(3, "081200000003"), // found via the username, no player
    akun(4, "081200000004", { isActive: false }), // inactive
    akun(5, "081200000005", { role: "admin" }), // admin with a phone username
    akun(6, "member_enam", { playerId: 6, isActive: false }), // inactive, via player
    akun(7, "admin_dua", { role: "admin", playerId: 7 }), // admin, via player
    akun(8, "member_tanpa_hp"), // no number anywhere
  );
  db.players.push(
    { id: 1, nama: "Pemain Dummy Satu", noHp: "+6281200000001", isActive: true },
    { id: 6, nama: "Pemain Dummy Enam", noHp: "081200000006", isActive: true },
    { id: 7, nama: "Admin Dummy Tujuh", noHp: "081200000007", isActive: true },
    { id: 9, nama: "Pemain Tanpa Akun", noHp: "081200000009", isActive: true },
  );
}

function fakeDenganData() {
  const fake = buatFake();
  isiData(fake.__db);
  return fake;
}

const depsUntuk = (fake, extra = {}) => ({
  prisma: fake,
  bcrypt: bcryptCepat,
  secret: TEST_SECRET,
  logger: { error: vi.fn(), warn: vi.fn() },
  ...extra,
});

// ---------------------------------------------------------------------------
// 1. Temporary password (userService)
// ---------------------------------------------------------------------------
describe("userService.buatPasswordSementara", () => {
  it("6 digits from crypto.randomInt, zero-padded", () => {
    for (let i = 0; i < 50; i++) expect(userService.buatPasswordSementara()).toMatch(ENAM_DIGIT);
    expect(userService.buatPasswordSementara(() => 42)).toBe("000042");
    expect(userService.buatPasswordSementara(() => 0)).toBe("000000");
    expect(userService.buatPasswordSementara(() => 999999)).toBe("999999");
  });

  it("asks randomInt for [0, 1000000)", () => {
    const randomInt = vi.fn(() => 7);
    userService.buatPasswordSementara(randomInt);
    expect(randomInt).toHaveBeenCalledWith(0, 1000000);
  });

  it("a bad random value is an error, never a short password", () => {
    for (const n of [-1, 1000000, 1.5, NaN]) {
      expect(() => userService.buatPasswordSementara(() => n)).toThrow(/bad random value/);
    }
  });

  it("the user-chosen password rule stays at least 8 characters", () => {
    expect(userService.PANJANG_PASSWORD_SEMENTARA).toBe(6);
    expect(userService.MIN_PASSWORD_LENGTH).toBe(8);
    expect(() => userService.validatePassword("123456")).toThrow(/at least 8/);
  });
});

describe("userService.resetPasswordAcak / resetPassword (admin, Q2)", () => {
  const admin = { id: 1 };
  const SEKARANG = new Date(JAM_AWAL + 60 * 1000);

  it("resetPasswordAcak: 6 digits, only its hash stored, sessions revoked, expires in 48 h, returned once", async () => {
    const fake = fakeDenganData();
    const db = fake.__db;
    const hasil = await userService.resetPasswordAcak(admin, "3", depsUntuk(fake, { randomInt: () => 4321, now: SEKARANG }));
    expect(hasil).toEqual({ passwordSementara: "004321" });
    const u = db.users.find((x) => x.id === 3);
    expect(u.passwordHash).not.toContain("004321");
    expect(await bcrypt.compare("004321", u.passwordHash)).toBe(true);
    expect(u.mustChangePassword).toBe(true);
    expect(u.tokenVersion).toBe(1);
    expect(u.passwordSementaraSampai).toEqual(new Date(SEKARANG.getTime() + 48 * 3600 * 1000));
    // login rate limit of the username unlocked (A12)
    expect(db.raw.some((sql) => /DELETE FROM "login_attempts"/.test(sql))).toBe(true);
  });

  it("with a password: returns undefined, no expiry (an older expiry is cleared)", async () => {
    const fake = fakeDenganData();
    const u = fake.__db.users.find((x) => x.id === 3);
    u.passwordSementaraSampai = new Date(JAM_AWAL + 1000);
    await expect(
      userService.resetPassword(admin, "3", "password-dummy-baru", depsUntuk(fake)),
    ).resolves.toBeUndefined();
    expect(await bcrypt.compare("password-dummy-baru", u.passwordHash)).toBe(true);
    expect(u.passwordSementaraSampai).toBeNull();
  });

  it("resetPassword without a password is 400 again (no silent random password)", async () => {
    const fake = fakeDenganData();
    for (const pw of [undefined, null, ""]) {
      await expect(userService.resetPassword(admin, "3", pw, depsUntuk(fake))).rejects.toMatchObject({ status: 400 });
    }
    expect(fake.__db.users.find((x) => x.id === 3).tokenVersion).toBe(0);
  });

  it("a short password from the admin is still 400; own id still 400; unknown 404", async () => {
    const fake = fakeDenganData();
    await expect(userService.resetPassword(admin, "3", "123456", depsUntuk(fake))).rejects.toMatchObject({ status: 400 });
    await expect(userService.resetPasswordAcak(admin, "1", depsUntuk(fake))).rejects.toMatchObject({ status: 400 });
    await expect(userService.resetPasswordAcak(admin, "999", depsUntuk(fake))).rejects.toMatchObject({ status: 404 });
    expect(fake.__db.users.find((x) => x.id === 3).tokenVersion).toBe(0);
  });

  it("resetPasswordAcak on an admin account -> 409, nothing changes; manual reset of an admin still works", async () => {
    const fake = fakeDenganData();
    const db = fake.__db;
    const sebelum = JSON.stringify(db.users);
    for (const id of ["5", "7"]) {
      await expect(userService.resetPasswordAcak(admin, id, depsUntuk(fake))).rejects.toMatchObject({
        status: 409,
        message: userService.PESAN_ACAK_UNTUK_ADMIN,
      });
    }
    expect(JSON.stringify(db.users)).toBe(sebelum);
    await expect(userService.resetPassword(admin, "5", "password-admin-baru", depsUntuk(fake))).resolves.toBeUndefined();
    const a = db.users.find((x) => x.id === 5);
    expect(await bcrypt.compare("password-admin-baru", a.passwordHash)).toBe(true);
    expect(a.passwordSementaraSampai).toBeNull();
  });

  it("resetPasswordAcak: an account that became admin in between -> 409 (conditional update), rolled back", async () => {
    const fake = fakeDenganData();
    const db = fake.__db;
    db.permintaan.push({ id: 60, userId: 3, dibuatPada: new Date(JAM_AWAL), ipHash: null, status: "menunggu", diprosesPada: null, diprosesOleh: null, kunciMenunggu: 3 });
    db.sebelumUserUpdateMany = (d) => (d.users.find((x) => x.id === 3).role = "admin");
    await expect(userService.resetPasswordAcak(admin, "3", depsUntuk(fake))).rejects.toMatchObject({ status: 409 });
    expect(db.users.find((x) => x.id === 3)).toMatchObject({ tokenVersion: 0, passwordHash: HASH_LAMA });
    expect(db.permintaan[0].status).toBe("menunggu");
  });
});

describe("userService admin list: permintaanResetMenunggu", () => {
  it("toListUser: true only with a waiting request; missing _count -> false; _count not sent", () => {
    const basis = { id: 3, username: "081200000003", role: "user", isActive: true, playerId: null, player: null };
    const ada = userService.toListUser({ ...basis, _count: { permintaanResetPassword: 1 } });
    expect(ada.permintaanResetMenunggu).toBe(true);
    expect(ada).not.toHaveProperty("_count");
    expect(userService.toListUser({ ...basis, _count: { permintaanResetPassword: 0 } }).permintaanResetMenunggu).toBe(false);
    expect(userService.toListUser(basis).permintaanResetMenunggu).toBe(false);
  });

  it("listUsers counts only waiting requests", async () => {
    const fake = fakeDenganData();
    const db = fake.__db;
    db.permintaan.push(
      { id: 90, userId: 3, dibuatPada: new Date(JAM_AWAL), ipHash: null, status: "menunggu", diprosesPada: null, diprosesOleh: null, kunciMenunggu: 3 },
      { id: 91, userId: 2, dibuatPada: new Date(JAM_AWAL), ipHash: null, status: "ditolak", diprosesPada: new Date(JAM_AWAL), diprosesOleh: 1, kunciMenunggu: null },
    );
    // the fake user.findMany ignores orderBy by username; check by id
    const users = await userService.listUsers({ prisma: fake });
    const per = Object.fromEntries(users.map((u) => [u.id, u.permintaanResetMenunggu]));
    expect(per[3]).toBe(true);
    expect(per[2]).toBe(false);
    expect(per[1]).toBe(false);
  });

  it("never part of the session user", () => {
    const out = authService.toSessionUser({ id: 2, username: "member_dummy", role: "user", playerId: 1, mustChangePassword: false, permintaanResetMenunggu: true });
    expect(out).not.toHaveProperty("permintaanResetMenunggu");
  });
});

// ---------------------------------------------------------------------------
// 2. lupaPasswordService.ajukan
// ---------------------------------------------------------------------------
describe("lupaPasswordService.ajukan", () => {
  let fake;
  let db;
  beforeEach(() => {
    fake = fakeDenganData();
    db = fake.__db;
  });

  it.each([
    ["08", "081200000001"],
    ["+62", "+6281200000001"],
    ["62", "6281200000001"],
    ["spaces and hyphens", " 0812-0000-0001 "],
  ])("player number in %s form -> one waiting request for the linked account", async (_n, noHp) => {
    const hasil = await lupa.ajukan(noHp, IP_A, depsUntuk(fake));
    expect(hasil).toEqual({ pesan: PESAN });
    expect(db.permintaan).toHaveLength(1);
    expect(db.permintaan[0]).toMatchObject({ userId: 2, status: "menunggu", kunciMenunggu: 2, ipHash: ipHash(IP_A), diprosesPada: null });
  });

  it.each(["081200000003", "6281200000003", "+6281200000003"])(
    "username that is a phone number (%s) -> request for that account",
    async (noHp) => {
      await lupa.ajukan(noHp, IP_A, depsUntuk(fake));
      expect(db.permintaan.map((r) => r.userId)).toEqual([3]);
    },
  );

  it("all equivalent forms together still make ONE row (no second row, first one kept)", async () => {
    await lupa.ajukan("081200000001", IP_A, depsUntuk(fake));
    db.jam += 60 * 1000;
    for (const noHp of ["+6281200000001", "6281200000001", "081200000001"]) {
      expect(await lupa.ajukan(noHp, IP_B, depsUntuk(fake))).toEqual({ pesan: PESAN });
    }
    expect(db.permintaan).toHaveLength(1);
    expect(db.permintaan[0].ipHash).toBe(ipHash(IP_A));
    expect(db.permintaan[0].dibuatPada.getTime()).toBe(JAM_AWAL);
  });

  it.each([
    ["unknown number", "081299999999"],
    ["player without an account", "081200000009"],
    ["inactive account (username)", "081200000004"],
    ["inactive account (via player)", "081200000006"],
    ["admin account (username)", "081200000005"],
    ["admin account (via player)", "081200000007"],
  ])("ignored silently: %s -> same answer, no row", async (_n, noHp) => {
    const logger = { error: vi.fn(), warn: vi.fn() };
    expect(await lupa.ajukan(noHp, IP_A, depsUntuk(fake, { logger }))).toEqual({ pesan: PESAN });
    expect(db.permintaan).toHaveLength(0);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("the lookup itself excludes inactive and admin accounts (active members only)", async () => {
    await lupa.ajukan("081200000001", IP_A, depsUntuk(fake));
    const { where } = fake.user.findMany.mock.calls[0][0];
    expect(where).toMatchObject({ isActive: true, role: "user" });
    expect(where.OR).toEqual([
      { username: { in: ["081200000001", "+6281200000001", "6281200000001", "+62081200000001"] } },
      { player: { is: { noHp: { in: ["081200000001", "+6281200000001", "6281200000001", "+62081200000001"] } } } },
    ]);
  });

  it("same work for known and unknown numbers: one lookup, no bcrypt; at most one insert", async () => {
    const hasher = { hash: vi.fn(), compare: vi.fn() };
    await lupa.ajukan("081299999999", IP_A, depsUntuk(fake, { bcrypt: hasher }));
    expect(db.hitung).toEqual({ userFindMany: 1, createMany: 0 });
    await lupa.ajukan("081200000001", IP_A, depsUntuk(fake, { bcrypt: hasher }));
    expect(db.hitung).toEqual({ userFindMany: 2, createMany: 1 });
    expect(hasher.hash).not.toHaveBeenCalled();
    expect(hasher.compare).not.toHaveBeenCalled();
    expect(fake.permintaanResetPassword.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
  });

  it("the account is not touched: the old password keeps working until approval", async () => {
    const sebelum = JSON.stringify(db.users);
    await lupa.ajukan("081200000001", IP_A, depsUntuk(fake));
    expect(JSON.stringify(db.users)).toBe(sebelum);
    expect(fake.user.update).not.toHaveBeenCalled();
    const u = db.users.find((x) => x.id === 2);
    expect(await bcrypt.compare(PASSWORD_LAMA, u.passwordHash)).toBe(true);
  });

  it.each([
    ["not a string", 81200000001],
    ["empty", ""],
    ["letters", "abc"],
    ["too short", "0812345"],
    ["undefined", undefined],
  ])("bad format (%s) -> 400 like /api/daftar/cek-nohp, no lookup", async (_n, noHp) => {
    await expect(lupa.ajukan(noHp, IP_A, depsUntuk(fake))).rejects.toMatchObject({ status: 400, message: PESAN_TIDAK_VALID });
    expect(fake.user.findMany).not.toHaveBeenCalled();
  });

  it("insert error -> same answer, a log line with the code only", async () => {
    db.galatInsert = Object.assign(new Error("relation permintaan_reset_password 081200000001"), { code: "P2021" });
    const logger = { error: vi.fn(), warn: vi.fn() };
    expect(await lupa.ajukan("081200000001", IP_A, depsUntuk(fake, { logger }))).toEqual({ pesan: PESAN });
    expect(logger.error).toHaveBeenCalledWith("lupa password: request not saved", { galat: "P2021" });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("0812");
  });

  it("the raw IP is never stored: only the rate limit HMAC (64 hex), IPv6 per /64", async () => {
    await lupa.ajukan("081200000001", "2001:db8::31", depsUntuk(fake));
    const row = db.permintaan[0];
    expect(row).not.toHaveProperty("ip");
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ipHash).toBe(ipHash("2001:db8::31"));
    expect(row.ipHash).toBe(ipHash("2001:db8::99")); // same /64
    expect(JSON.stringify(db.permintaan)).not.toContain("2001:db8");
    // the data handed to Prisma has no raw IP either
    const data = fake.permintaanResetPassword.createMany.mock.calls[0][0].data;
    expect(JSON.stringify(data)).not.toContain("2001:db8");
    expect(Object.keys(data[0]).sort()).toEqual(["ipHash", "kunciMenunggu", "userId"]);
  });

  it("ipHashUntukDisimpan: HMAC with the secret; no usable IP or no secret -> null", () => {
    expect(lupa.ipHashUntukDisimpan(IP_B, TEST_SECRET)).toBe(ipHash(IP_B));
    expect(lupa.ipHashUntukDisimpan(IP_B, TEST_SECRET)).not.toBe(lupa.ipHashUntukDisimpan(IP_B, "rahasia-lain-dummy"));
    expect(lupa.ipHashUntukDisimpan(IP_B, TEST_SECRET)).not.toContain(IP_B);
    for (const ip of [null, undefined, "", "bukan-ip", "x".repeat(65)]) {
      expect(lupa.ipHashUntukDisimpan(ip, TEST_SECRET)).toBeNull();
    }
    for (const secret of ["", "   ", undefined]) {
      expect(lupa.ipHashUntukDisimpan(IP_B, secret === undefined ? null : secret)).toBeNull();
    }
  });

  it("cleanup: processed rows older than 90 days are deleted on every request (known or unknown number)", async () => {
    const lama = new Date(JAM_AWAL - 91 * HARI_MS);
    const baru = new Date(JAM_AWAL - 89 * HARI_MS);
    db.permintaan.push(
      { id: 70, userId: 3, dibuatPada: lama, ipHash: null, status: "ditolak", diprosesPada: lama, diprosesOleh: 1, kunciMenunggu: null },
      { id: 71, userId: 3, dibuatPada: lama, ipHash: null, status: "disetujui", diprosesPada: lama, diprosesOleh: 1, kunciMenunggu: null },
      { id: 72, userId: 3, dibuatPada: lama, ipHash: null, status: "dibatalkan", diprosesPada: lama, diprosesOleh: 3, kunciMenunggu: null },
      { id: 73, userId: 8, dibuatPada: lama, ipHash: null, status: "ditolak", diprosesPada: baru, diprosesOleh: 1, kunciMenunggu: null },
      // waiting for a long time: never deleted by the cleanup
      { id: 74, userId: 8, dibuatPada: lama, ipHash: null, status: "menunggu", diprosesPada: null, diprosesOleh: null, kunciMenunggu: 8 },
    );
    db.seq = 100;
    await lupa.ajukan("081299999999", IP_A, depsUntuk(fake, { now: new Date(JAM_AWAL) })); // unknown number
    expect(db.permintaan.map((r) => r.id).sort()).toEqual([73, 74]);
    expect(fake.permintaanResetPassword.deleteMany).toHaveBeenCalledWith({
      where: { status: { not: "menunggu" }, diprosesPada: { lt: new Date(JAM_AWAL - 90 * HARI_MS) } },
    });
  });

  it("cleanup failure is swallowed (logged with the code only): same answer, request still saved", async () => {
    db.galatHapus = Object.assign(new Error("relation 081200000001"), { code: "P2021" });
    const logger = { error: vi.fn(), warn: vi.fn() };
    expect(await lupa.ajukan("081200000001", IP_A, depsUntuk(fake, { logger }))).toEqual({ pesan: PESAN });
    expect(db.permintaan).toHaveLength(1);
    expect(logger.error).toHaveBeenCalledWith("lupa password: cleanup failed", { galat: "P2021" });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("0812");
  });

  it("after the request was processed, a new request makes a new waiting row", async () => {
    await lupa.ajukan("081200000003", IP_A, depsUntuk(fake));
    await lupa.tolak({ id: 1 }, db.permintaan[0].id, depsUntuk(fake));
    await lupa.ajukan("081200000003", IP_A, depsUntuk(fake));
    expect(db.permintaan.map((r) => [r.userId, r.status, r.kunciMenunggu])).toEqual([
      [3, "ditolak", null],
      [3, "menunggu", 3],
    ]);
  });
});

// ---------------------------------------------------------------------------
// 3. daftarMenunggu, setujui, tolak
// ---------------------------------------------------------------------------
describe("lupaPasswordService admin side", () => {
  let fake;
  let db;
  const admin = { id: 1, username: "admin_dummy", role: "admin" };

  beforeEach(async () => {
    fake = fakeDenganData();
    db = fake.__db;
    await lupa.ajukan("081200000003", IP_A, depsUntuk(fake)); // id 1, user 3 (no player)
    db.jam += 1000;
    await lupa.ajukan("081200000001", IP_A, depsUntuk(fake)); // id 2, user 2 (player 1)
  });

  it("daftarMenunggu: waiting only, oldest first, contract shape", async () => {
    db.jam += 1000;
    await lupa.ajukan("+6281200000001", IP_A, depsUntuk(fake)); // no-op
    const data = await lupa.daftarMenunggu({ prisma: fake });
    expect(data).toEqual([
      { id: 1, dibuatPada: new Date(JAM_AWAL), user: { id: 3, username: "081200000003" }, pemain: null, akunKlaimMenunggu: false },
      {
        id: 2,
        dibuatPada: new Date(JAM_AWAL + 1000),
        user: { id: 2, username: "member_dummy" },
        pemain: { id: 1, nama: "Pemain Dummy Satu", noHp: "+6281200000001" },
        akunKlaimMenunggu: false,
      },
    ]);
    await lupa.tolak(admin, 1, depsUntuk(fake));
    expect((await lupa.daftarMenunggu({ prisma: fake })).map((r) => r.id)).toEqual([2]);
  });

  it("daftarMenunggu: akunKlaimMenunggu only for a claim account that is not verified yet (K12)", async () => {
    const u2 = db.users.find((x) => x.id === 2);
    const kasus = [
      [{ daftarMandiri: true, disetujuiPada: null, klaimPemain: true }, true],
      [{ daftarMandiri: true, disetujuiPada: new Date(JAM_AWAL), klaimPemain: true }, false], // verified claim
      [{ daftarMandiri: true, disetujuiPada: null, klaimPemain: false }, false], // normal self-registration
      [{ daftarMandiri: false, disetujuiPada: null, klaimPemain: true }, false],
      [{ daftarMandiri: true, disetujuiPada: null, klaimPemain: "true" }, false], // only an exact true
    ];
    for (const [kolom, harapan] of kasus) {
      Object.assign(u2, kolom);
      const data = await lupa.daftarMenunggu({ prisma: fake });
      expect(data.find((r) => r.user.id === 2).akunKlaimMenunggu).toBe(harapan);
      expect(data.find((r) => r.user.id === 3).akunKlaimMenunggu).toBe(false);
      // the raw account columns stay out of the response
      expect(Object.keys(data.find((r) => r.user.id === 2).user).sort()).toEqual(["id", "username"]);
    }
  });

  it("setujui: 6-digit password, hash matches, mustChangePassword, tokenVersion + 1, request approved", async () => {
    const deps = depsUntuk(fake, { randomInt: () => 7, now: new Date(JAM_AWAL + 5000) });
    const hasil = await lupa.setujui(admin, "2", deps);
    expect(hasil).toEqual({ passwordSementara: "000007", username: "member_dummy", nama: "Pemain Dummy Satu", noHp: "+6281200000001" });
    const u = db.users.find((x) => x.id === 2);
    expect(await bcrypt.compare("000007", u.passwordHash)).toBe(true);
    expect(await bcrypt.compare(PASSWORD_LAMA, u.passwordHash)).toBe(false);
    expect(u.mustChangePassword).toBe(true);
    expect(u.tokenVersion).toBe(1);
    // valid 48 hours from the approval
    expect(u.passwordSementaraSampai).toEqual(new Date(JAM_AWAL + 5000 + 48 * JAM_MS));
    // conditional update: only an active member row
    expect(fake.user.updateMany.mock.calls[0][0].where).toEqual({ id: 2, isActive: true, role: "user" });
    expect(db.permintaan.find((r) => r.id === 2)).toMatchObject({
      status: "disetujui",
      diprosesPada: new Date(JAM_AWAL + 5000),
      diprosesOleh: 1,
      kunciMenunggu: null,
    });
    // the row is locked first (SELECT ... FOR UPDATE)
    expect(db.raw.some((sql) => /lupa_password:kunci/.test(sql) && /FOR UPDATE/.test(sql))).toBe(true);
    // login rate limit unlocked after the transaction (best effort, like resetPassword)
    expect(db.raw.some((sql) => /DELETE FROM "login_attempts" WHERE "username_hash"/.test(sql))).toBe(true);
    // the plain password is nowhere in the stored data or in the logs
    expect(JSON.stringify(db.permintaan)).not.toContain("000007");
    expect(u.passwordHash).not.toContain("000007");
    expect(deps.logger.error).not.toHaveBeenCalled();
  });

  it("setujui with the real generator: random 6 digits", async () => {
    const hasil = await lupa.setujui(admin, 1, depsUntuk(fake));
    expect(hasil.passwordSementara).toMatch(ENAM_DIGIT);
    expect(await bcrypt.compare(hasil.passwordSementara, db.users.find((x) => x.id === 3).passwordHash)).toBe(true);
  });

  it("setujui without a player: nama null, noHp from the phone username", async () => {
    const hasil = await lupa.setujui(admin, 1, depsUntuk(fake));
    expect(hasil).toMatchObject({ username: "081200000003", nama: null, noHp: "081200000003" });
  });

  it("setujui without a player and a non-phone username: noHp null", async () => {
    db.permintaan.push({ id: 50, userId: 8, dibuatPada: new Date(JAM_AWAL), ipHash: null, status: "menunggu", diprosesPada: null, diprosesOleh: null, kunciMenunggu: 8 });
    const hasil = await lupa.setujui(admin, 50, depsUntuk(fake));
    expect(hasil).toMatchObject({ username: "member_tanpa_hp", nama: null, noHp: null });
  });

  it.each(["999", "abc", "0", "-1", "1.5", ""])("setujui / tolak unknown or bad id %j -> 404", async (id) => {
    await expect(lupa.setujui(admin, id, depsUntuk(fake))).rejects.toMatchObject({ status: 404, message: lupa.PESAN.TIDAK_ADA });
    await expect(lupa.tolak(admin, id, depsUntuk(fake))).rejects.toMatchObject({ status: 404 });
  });

  it("setujui twice -> 409, the second does not change the password again", async () => {
    await lupa.setujui(admin, 1, depsUntuk(fake, { randomInt: () => 111111 }));
    const hash = db.users.find((x) => x.id === 3).passwordHash;
    await expect(lupa.setujui(admin, 1, depsUntuk(fake, { randomInt: () => 222222 }))).rejects.toMatchObject({
      status: 409,
      message: lupa.PESAN.SUDAH_DIPROSES,
    });
    expect(db.users.find((x) => x.id === 3)).toMatchObject({ passwordHash: hash, tokenVersion: 1 });
  });

  it("setujui a rejected request -> 409; tolak an approved one -> 409", async () => {
    await lupa.tolak(admin, 1, depsUntuk(fake));
    await expect(lupa.setujui(admin, 1, depsUntuk(fake))).rejects.toMatchObject({ status: 409 });
    await lupa.setujui(admin, 2, depsUntuk(fake));
    await expect(lupa.tolak(admin, 2, depsUntuk(fake))).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    ["deactivated after the request", (u) => (u.isActive = false)],
    ["became an admin after the request", (u) => (u.role = "admin")],
  ])("setujui when the account was %s -> 409, nothing changes", async (_n, ubah) => {
    ubah(db.users.find((x) => x.id === 3));
    const sebelum = JSON.stringify(db.users);
    await expect(lupa.setujui(admin, 1, depsUntuk(fake))).rejects.toMatchObject({ status: 409, message: lupa.PESAN.AKUN_TIDAK_BISA });
    expect(JSON.stringify(db.users)).toBe(sebelum);
    expect(db.permintaan.find((r) => r.id === 1).status).toBe("menunggu");
    expect(db.raw.some((sql) => /DELETE FROM "login_attempts"/.test(sql))).toBe(false);
  });

  it.each([
    ["deactivated", (u) => (u.isActive = false)],
    ["made admin", (u) => (u.role = "admin")],
  ])("setujui when the account is %s concurrently (after the read) -> 409, rolled back", async (_n, ubah) => {
    db.sebelumUserUpdateMany = (d) => ubah(d.users.find((x) => x.id === 3));
    await expect(lupa.setujui(admin, 1, depsUntuk(fake))).rejects.toMatchObject({ status: 409, message: lupa.PESAN.AKUN_TIDAK_BISA });
    // the fake transaction rolled back: user untouched, request still waiting
    const u = db.users.find((x) => x.id === 3);
    expect(u).toMatchObject({ tokenVersion: 0, passwordHash: HASH_LAMA, passwordSementaraSampai: null, mustChangePassword: false });
    expect(db.permintaan.find((r) => r.id === 1)).toMatchObject({ status: "menunggu", kunciMenunggu: 3 });
    expect(db.raw.some((sql) => /DELETE FROM "login_attempts"/.test(sql))).toBe(false);
  });

  it("tolak: request rejected, account untouched (old password still works)", async () => {
    const sebelum = JSON.stringify(db.users);
    const hasil = await lupa.tolak(admin, "1", depsUntuk(fake, { now: new Date(JAM_AWAL + 9000) }));
    expect(hasil).toEqual({ id: 1, status: "ditolak" });
    expect(db.permintaan.find((r) => r.id === 1)).toMatchObject({
      status: "ditolak",
      diprosesPada: new Date(JAM_AWAL + 9000),
      diprosesOleh: 1,
      kunciMenunggu: null,
    });
    expect(JSON.stringify(db.users)).toBe(sebelum);
    await expect(lupa.tolak(admin, "1", depsUntuk(fake))).rejects.toMatchObject({ status: 409 });
  });

  it("tolak works even when the account is inactive now (cleanup)", async () => {
    db.users.find((x) => x.id === 3).isActive = false;
    await expect(lupa.tolak(admin, 1, depsUntuk(fake))).resolves.toEqual({ id: 1, status: "ditolak" });
  });

  it("unlock failure does not fail the approval", async () => {
    const logger = { error: vi.fn(), warn: vi.fn() };
    const prisma = new Proxy(fake, {
      get(t, p) {
        if (p === "$executeRaw") return async () => { throw Object.assign(new Error("x"), { code: "P2021" }); };
        return t[p];
      },
    });
    const hasil = await lupa.setujui(admin, 1, { ...depsUntuk(fake, { logger }), prisma });
    expect(hasil.passwordSementara).toMatch(ENAM_DIGIT);
    expect(db.users.find((x) => x.id === 3).tokenVersion).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 3b. Temporary password expiry (login) and closing waiting requests
// ---------------------------------------------------------------------------
const tungguBaris = (db, id, userId) =>
  db.permintaan.push({ id, userId, dibuatPada: new Date(JAM_AWAL), ipHash: null, status: "menunggu", diprosesPada: null, diprosesOleh: null, kunciMenunggu: userId });

describe("authService.login: temporary password expiry (48 h)", () => {
  const savedSecret = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
  });
  afterAll(() => {
    if (savedSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = savedSecret;
  });

  async function setujuiUser3(fake) {
    tungguBaris(fake.__db, 1, 3);
    const { passwordSementara } = await lupa.setujui({ id: 1 }, 1, depsUntuk(fake, { now: new Date(JAM_AWAL) }));
    return passwordSementara;
  }

  it("works before 48 hours, refused from 48 hours on with the expiry message (right password only)", async () => {
    const fake = fakeDenganData();
    const pw = await setujuiUser3(fake);
    const deps = (ms) => ({ prisma: fake, bcrypt: bcryptCepat, now: new Date(JAM_AWAL + ms) });

    const ok = await authService.login("081200000003", pw, deps(48 * JAM_MS - 1000));
    expect(ok.token).toEqual(expect.any(String));
    expect(ok.user.mustChangePassword).toBe(true);
    expect(ok.user).not.toHaveProperty("passwordSementaraSampai");

    for (const ms of [48 * JAM_MS, 48 * JAM_MS + 1, 30 * HARI_MS]) {
      const hasil = await authService.login("081200000003", pw, deps(ms));
      expect(hasil).toEqual({ kedaluwarsa: true, pesan: "Password sementara sudah kedaluwarsa. Minta reset password lagi." });
      expect(hasil).not.toHaveProperty("token");
    }
    // wrong password after expiry: the usual null, nothing about the expiry
    expect(await authService.login("081200000003", "999999", deps(49 * JAM_MS))).toBeNull();
    expect(await authService.login("081200000003", PASSWORD_LAMA, deps(49 * JAM_MS))).toBeNull();
  });

  it("no expiry column value (manual password, older rows, column not loaded) -> normal login", async () => {
    const fake = fakeDenganData();
    const u = fake.__db.users.find((x) => x.id === 3);
    for (const v of [null, undefined]) {
      u.passwordSementaraSampai = v;
      const hasil = await authService.login("081200000003", PASSWORD_LAMA, { prisma: fake, bcrypt: bcryptCepat, now: new Date(JAM_AWAL + 365 * HARI_MS) });
      expect(hasil.token).toEqual(expect.any(String));
    }
  });

  it("passwordSementaraKedaluwarsa: boundaries and fail-closed for a broken value", () => {
    const { passwordSementaraKedaluwarsa, batasPasswordSementara, MASA_PASSWORD_SEMENTARA_JAM } = require("../services/permintaanResetPassword");
    const now = new Date(JAM_AWAL);
    expect(MASA_PASSWORD_SEMENTARA_JAM).toBe(48);
    expect(batasPasswordSementara(now)).toEqual(new Date(JAM_AWAL + 48 * JAM_MS));
    expect(passwordSementaraKedaluwarsa(null, now)).toBe(false);
    expect(passwordSementaraKedaluwarsa(undefined, now)).toBe(false);
    expect(passwordSementaraKedaluwarsa(new Date(JAM_AWAL + 1), now)).toBe(false);
    expect(passwordSementaraKedaluwarsa(new Date(JAM_AWAL), now)).toBe(true);
    expect(passwordSementaraKedaluwarsa(new Date(JAM_AWAL + 1).toISOString(), now)).toBe(false);
    expect(passwordSementaraKedaluwarsa("bukan-tanggal", now)).toBe(true);
  });

  it("changeOwnPassword clears the expiry (null) and closes the waiting request (by the user)", async () => {
    const fake = fakeDenganData();
    const db = fake.__db;
    const pw = await setujuiUser3(fake);
    tungguBaris(db, 2, 3); // asked again meanwhile
    tungguBaris(db, 3, 2); // another account: untouched
    const now = new Date(JAM_AWAL + JAM_MS);
    const hasil = await authService.changeOwnPassword(3, pw, "password-baru-dummy", { prisma: fake, bcrypt: bcryptCepat, now });
    expect(hasil.user).not.toHaveProperty("passwordSementaraSampai");
    const u = db.users.find((x) => x.id === 3);
    expect(u).toMatchObject({ passwordSementaraSampai: null, mustChangePassword: false });
    expect(db.permintaan.find((r) => r.id === 2)).toMatchObject({ status: "dibatalkan", kunciMenunggu: null, diprosesPada: now, diprosesOleh: 3 });
    expect(db.permintaan.find((r) => r.id === 3)).toMatchObject({ status: "menunggu", kunciMenunggu: 2 });
    // later: no expiry any more
    const nanti = await authService.login("081200000003", "password-baru-dummy", { prisma: fake, bcrypt: bcryptCepat, now: new Date(JAM_AWAL + 30 * HARI_MS) });
    expect(nanti.token).toEqual(expect.any(String));
  });
});

describe("closing waiting requests ('dibatalkan') on every other path", () => {
  const admin = { id: 1, username: "admin_dummy", role: "admin" };
  let fake;
  let db;
  const now = new Date(JAM_AWAL + 7000);
  beforeEach(() => {
    fake = fakeDenganData();
    db = fake.__db;
    tungguBaris(db, 1, 3);
    tungguBaris(db, 2, 2); // user 2 (player 1)
  });
  const dibatalkanOleh = (id, oleh) =>
    expect(db.permintaan.find((r) => r.id === id)).toEqual(
      expect.objectContaining({ status: "dibatalkan", kunciMenunggu: null, diprosesPada: now, diprosesOleh: oleh }),
    );
  const masihMenunggu = (id) => expect(db.permintaan.find((r) => r.id === id).status).toBe("menunggu");

  it("admin manual reset", async () => {
    await userService.resetPassword(admin, "3", "password-dummy-baru", depsUntuk(fake, { now }));
    dibatalkanOleh(1, 1);
    masihMenunggu(2);
  });

  it("admin random reset", async () => {
    await userService.resetPasswordAcak(admin, "3", depsUntuk(fake, { now }));
    dibatalkanOleh(1, 1);
    masihMenunggu(2);
  });

  it("deactivating the account (updateUser isActive false); other updates do not close it", async () => {
    await userService.updateUser(admin, "2", { role: "user" }, depsUntuk(fake, { now }));
    masihMenunggu(2);
    await userService.updateUser(admin, "3", { isActive: false }, depsUntuk(fake, { now }));
    dibatalkanOleh(1, 1);
    masihMenunggu(2);
    expect(db.users.find((x) => x.id === 3).isActive).toBe(false);
  });

  it("deactivating the linked player (writePlayerUpdate)", async () => {
    const playerService = require("../services/playerService");
    await playerService.writePlayerUpdate(fake, 1, { isActive: false }, admin);
    const r = db.permintaan.find((x) => x.id === 2);
    expect(r).toMatchObject({ status: "dibatalkan", kunciMenunggu: null, diprosesOleh: 1 });
    expect(r.diprosesPada).toBeInstanceOf(Date);
    expect(db.users.find((x) => x.id === 2).isActive).toBe(false);
    masihMenunggu(1);
  });

  it("a failing account change rolls back the closing too (same transaction)", async () => {
    fake.permintaanResetPassword.updateMany.mockRejectedValueOnce(new Error("boom"));
    await expect(userService.resetPassword(admin, "3", "password-dummy-baru", depsUntuk(fake, { now }))).rejects.toThrow("boom");
    masihMenunggu(1);
    expect(db.users.find((x) => x.id === 3)).toMatchObject({ tokenVersion: 0, passwordHash: HASH_LAMA });
  });

  it("after closing, the member can ask again (kunci_menunggu freed)", async () => {
    await userService.resetPassword(admin, "3", "password-dummy-baru", depsUntuk(fake, { now }));
    db.seq = 10;
    await lupa.ajukan("081200000003", IP_A, depsUntuk(fake));
    expect(db.permintaan.filter((r) => r.userId === 3).map((r) => r.status)).toEqual(["dibatalkan", "menunggu"]);
  });
});

// ---------------------------------------------------------------------------
// 4. Rate limit rule
// ---------------------------------------------------------------------------
describe("rateLimitPublikService: lupa_pw", () => {
  it("5 per IP per hour, 30 per hour for all clients; fits login_attempts.jenis varchar(8)", () => {
    expect(rl.ATURAN_PUBLIK.lupa_pw).toEqual({ batas: 5, jendelaDetik: 3600 });
    expect(rl.ATURAN_GLOBAL.lupa_pw).toEqual({ batas: 30, jendelaDetik: 3600 });
    expect(rl.JENIS_PUBLIK).toContain("lupa_pw");
    expect("lupa_pw".length).toBeLessThanOrEqual(8);
    expect(loginRateLimit.JENIS).not.toContain("lupa_pw");
  });

  it("its own keys: differ from daftar / cek_hp for the same IP", () => {
    const k = rl.kunciPublik("lupa_pw", IP_A, TEST_SECRET).kunci;
    expect(k).not.toBe(rl.kunciPublik("daftar", IP_A, TEST_SECRET).kunci);
    expect(k).not.toBe(rl.kunciPublik("cek_hp", IP_A, TEST_SECRET).kunci);
    expect(rl.kunciGlobal("lupa_pw", TEST_SECRET).kunci).not.toBe(k);
  });
});

// ---------------------------------------------------------------------------
// 5. HTTP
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
    fake = buatFake();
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
    db.users.length = 0;
    db.players.length = 0;
    db.permintaan.length = 0;
    db.seq = 0;
    db.limiter.clear();
    db.raw.length = 0;
    db.galatInsert = null;
    db.galatHapus = null;
    db.sebelumUserUpdateMany = null;
    db.hitung = { userFindMany: 0, createMany: 0 };
    db.jam = JAM_AWAL;
    isiData(db);
  });

  const token = (u) =>
    jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: u.tokenVersion }, TEST_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
  const ADMIN = () => token(db.users.find((u) => u.id === 1));
  const sebagai = (r, t) => r.set("Authorization", `Bearer ${t}`);
  const minta = (body, ip = IP_A) => {
    const r = request(app).post("/api/lupa-password");
    if (ip) r.set("x-vercel-forwarded-for", ip);
    return r.send(body);
  };
  const login = (username, password) =>
    request(app).post("/api/login").set("x-vercel-forwarded-for", IP_B).send({ username, password });

  describe("POST /api/lupa-password", () => {
    it("identical answer for registered, unregistered, inactive, admin and already-waiting numbers", async () => {
      const nomor = [
        "081200000001", // registered via player (+62 stored)
        "6281200000003", // registered via username
        "081299999999", // unknown
        "081200000009", // player without an account
        "081200000004", // inactive
        "081200000005", // admin
        "+6281200000001", // already waiting
      ];
      const jawaban = [];
      for (const [i, noHp] of nomor.entries()) {
        // one IP per call: the rate limit is not what is tested here
        const res = await minta({ noHp }, `192.0.2.${100 + i}`);
        jawaban.push({ status: res.status, body: res.body, type: res.headers["content-type"], retry: res.headers["retry-after"] });
      }
      for (const j of jawaban) {
        expect(j).toEqual({ status: 200, body: { data: { pesan: PESAN } }, type: "application/json; charset=utf-8", retry: undefined });
      }
      expect(db.permintaan.map((r) => r.userId).sort()).toEqual([2, 3]);
      expect(db.permintaan.find((r) => r.userId === 2).ipHash).toBe(ipHash("192.0.2.100"));
      expect(JSON.stringify(db.permintaan)).not.toContain("192.0.2.");
    });

    it("only noHp is read from the body", async () => {
      const res = await minta({ noHp: "081299999999", userId: 3, username: "081200000003" });
      expect(res.status).toBe(200);
      expect(db.permintaan).toHaveLength(0);
    });

    it.each([[{ noHp: "abc" }], [{ noHp: 81200000001 }], [{}], [{ noHp: "0812" }]])("bad format %j -> 400 { error }", async (body) => {
      const res = await minta(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: PESAN_TIDAK_VALID });
    });

    it("5 per IP per hour (bad formats count too); the 6th -> 429 + Retry-After; other IP unaffected", async () => {
      for (let i = 0; i < 4; i++) expect((await minta({ noHp: "081299999999" })).status).toBe(200);
      expect((await minta({ noHp: "x" })).status).toBe(400);
      fake.user.findMany.mockClear();
      const res = await minta({ noHp: "081200000001" });
      expect(res.status).toBe(429);
      expect(res.headers["retry-after"]).toBe("3600");
      expect(res.body).toEqual({ error: PESAN_429, retryAfter: 3600 });
      expect(fake.user.findMany).not.toHaveBeenCalled();
      expect(db.permintaan).toHaveLength(0);
      expect((await minta({ noHp: "081200000001" }, IP_B)).status).toBe(200);
      db.jam += 3600 * 1000;
      expect((await minta({ noHp: "081200000001" })).status).toBe(200);
    });

    it("separate counter from /api/daftar/cek-nohp", async () => {
      for (let i = 0; i < 5; i++) await minta({ noHp: "081299999999" });
      const cek = await request(app).post("/api/daftar/cek-nohp").set("x-vercel-forwarded-for", IP_A).send({ noHp: "081299999999" });
      // (the fake has no player lookup, so only the limiter verdict is checked)
      expect(cek.status).not.toBe(429);
    });

    it("works without a token and ignores a mustChangePassword token (public)", async () => {
      db.users.find((u) => u.id === 3).mustChangePassword = true;
      const res = await sebagai(request(app).post("/api/lupa-password").set("x-vercel-forwarded-for", IP_A), token(db.users.find((u) => u.id === 3))).send({ noHp: "081200000001" });
      expect(res.status).toBe(200);
    });

    it("without JWT_SECRET -> 500 and nothing is saved", async () => {
      const s = process.env.JWT_SECRET;
      delete process.env.JWT_SECRET;
      try {
        const res = await minta({ noHp: "081200000001" });
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Server error." });
        expect(db.permintaan).toHaveLength(0);
      } finally {
        process.env.JWT_SECRET = s;
      }
    });
  });

  describe("full flow", () => {
    it("old password works until approval; after approval: old sessions revoked, only the 6-digit password logs in, must change", async () => {
      const member = db.users.find((u) => u.id === 2);
      const tokenLama = token(member);
      expect((await minta({ noHp: "081200000001" })).status).toBe(200);

      // before approval: nothing changed
      expect((await login("member_dummy", PASSWORD_LAMA)).body.success).toBe(true);
      expect((await sebagai(request(app).get("/api/me"), tokenLama)).status).toBe(200);

      // admin: list, users flag, approve
      const daftar = await sebagai(request(app).get("/api/permintaan-reset-password"), ADMIN());
      expect(daftar.status).toBe(200);
      expect(daftar.body.data).toHaveLength(1);
      expect(daftar.body.data[0]).toMatchObject({ user: { id: 2, username: "member_dummy" }, pemain: { id: 1, nama: "Pemain Dummy Satu", noHp: "+6281200000001" } });
      expect(Object.keys(daftar.body.data[0]).sort()).toEqual(["akunKlaimMenunggu", "dibuatPada", "id", "pemain", "user"]);
      // no claim-state columns of the account leak through user (K12: only the derived flag)
      expect(Object.keys(daftar.body.data[0].user).sort()).toEqual(["id", "username"]);

      const users = await sebagai(request(app).get("/api/users"), ADMIN());
      expect(users.body.data.find((u) => u.id === 2).permintaanResetMenunggu).toBe(true);
      expect(users.body.data.find((u) => u.id === 3).permintaanResetMenunggu).toBe(false);

      const setujui = await sebagai(request(app).post(`/api/permintaan-reset-password/${daftar.body.data[0].id}/setujui`), ADMIN());
      expect(setujui.status).toBe(200);
      expect(Object.keys(setujui.body.data).sort()).toEqual(["nama", "noHp", "passwordSementara", "username"]);
      const { passwordSementara } = setujui.body.data;
      expect(passwordSementara).toMatch(ENAM_DIGIT);
      expect(setujui.body.data).toMatchObject({ username: "member_dummy", nama: "Pemain Dummy Satu", noHp: "+6281200000001" });

      // after approval
      expect((await sebagai(request(app).get("/api/me"), tokenLama)).status).toBe(401);
      expect((await login("member_dummy", PASSWORD_LAMA)).body.success).toBe(false);
      const baru = await login("member_dummy", passwordSementara);
      expect(baru.body.success).toBe(true);
      expect(baru.body.user.mustChangePassword).toBe(true);
      // with mustChangePassword only the password change is allowed
      const profil = await sebagai(request(app).get("/api/me/profile"), baru.body.token);
      expect(profil.status).toBe(403);
      expect(profil.body.code).toBe("MUST_CHANGE_PASSWORD");

      // processed: gone from the list, second approval 409
      expect((await sebagai(request(app).get("/api/permintaan-reset-password"), ADMIN())).body.data).toEqual([]);
      const lagi = await sebagai(request(app).post(`/api/permintaan-reset-password/${daftar.body.data[0].id}/setujui`), ADMIN());
      expect(lagi.status).toBe(409);
      expect(lagi.body).toEqual({ error: lupa.PESAN.SUDAH_DIPROSES });
    });

    it("tolak -> { data: { id, status: 'ditolak' } }; 404 unknown; 409 second time", async () => {
      await minta({ noHp: "081200000003" });
      const id = db.permintaan[0].id;
      const res = await sebagai(request(app).post(`/api/permintaan-reset-password/${id}/tolak`), ADMIN());
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { id, status: "ditolak" } });
      expect((await sebagai(request(app).post(`/api/permintaan-reset-password/${id}/tolak`), ADMIN())).status).toBe(409);
      const tidakAda = await sebagai(request(app).post("/api/permintaan-reset-password/999/tolak"), ADMIN());
      expect(tidakAda.status).toBe(404);
      expect(tidakAda.body).toEqual({ error: lupa.PESAN.TIDAK_ADA });
      expect((await sebagai(request(app).post("/api/permintaan-reset-password/abc/setujui"), ADMIN())).status).toBe(404);
      expect((await login("081200000003", PASSWORD_LAMA)).body.success).toBe(true);
    });

    it("setujui for an account deactivated meanwhile -> 409 { error }", async () => {
      await minta({ noHp: "081200000003" });
      db.users.find((u) => u.id === 3).isActive = false;
      const res = await sebagai(request(app).post(`/api/permintaan-reset-password/${db.permintaan[0].id}/setujui`), ADMIN());
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: lupa.PESAN.AKUN_TIDAK_BISA });
    });

    it("admin routes refuse members (403)", async () => {
      const m = token(db.users.find((u) => u.id === 3));
      expect((await sebagai(request(app).get("/api/permintaan-reset-password"), m)).status).toBe(403);
      expect((await sebagai(request(app).post("/api/permintaan-reset-password/1/setujui"), m)).status).toBe(403);
      expect((await sebagai(request(app).post("/api/permintaan-reset-password/1/tolak"), m)).status).toBe(403);
    });
  });

  describe("temporary password expiry and closing over HTTP", () => {
    it("login: 200 before expiry; 401 { success: false, error } after, only with the right password; counted as a failure", async () => {
      await minta({ noHp: "081200000003" });
      const setujui = await sebagai(request(app).post(`/api/permintaan-reset-password/${db.permintaan[0].id}/setujui`), ADMIN());
      const pw = setujui.body.data.passwordSementara;
      const u = db.users.find((x) => x.id === 3);
      expect(u.passwordSementaraSampai).toBeInstanceOf(Date);

      u.passwordSementaraSampai = new Date(Date.now() + 60 * 1000);
      expect((await login("081200000003", pw)).body.success).toBe(true);

      u.passwordSementaraSampai = new Date(Date.now() - 1000);
      db.raw.length = 0;
      const res = await login("081200000003", pw);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ success: false, error: "Password sementara sudah kedaluwarsa. Minta reset password lagi." });
      // a failed attempt: counted, never the success update of the limiter
      expect(db.raw.some((sql) => /login_rate_limit:catat/.test(sql))).toBe(true);
      expect(db.raw.some((sql) => /login_rate_limit:sukses/.test(sql))).toBe(false);

      // wrong password: the usual answer, no hint about the expiry
      const salah = await login("081200000003", "000000" === pw ? "111111" : "000000");
      expect(salah.status).toBe(200);
      expect(salah.body).toEqual({ success: false });
    });

    it("POST /api/me/password clears the expiry and closes the waiting request", async () => {
      const u = db.users.find((x) => x.id === 3);
      u.passwordSementaraSampai = new Date(Date.now() + 60 * 1000);
      await minta({ noHp: "081200000003" });
      const res = await sebagai(request(app).post("/api/me/password"), token(u)).send({ currentPassword: PASSWORD_LAMA, newPassword: "password-baru-dummy" });
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain("passwordSementaraSampai");
      expect(u.passwordSementaraSampai).toBeNull();
      expect(db.permintaan[0]).toMatchObject({ status: "dibatalkan", kunciMenunggu: null, diprosesOleh: 3 });
    });

    it("admin reset (manual and { acak: true }) closes the waiting request; the column is never in a response", async () => {
      await minta({ noHp: "081200000003" });
      const r1 = await sebagai(request(app).post("/api/users/3/reset-password"), ADMIN()).send({ acak: true });
      expect(r1.status).toBe(200);
      expect(db.permintaan[0]).toMatchObject({ status: "dibatalkan", diprosesOleh: 1 });
      expect(db.users.find((x) => x.id === 3).passwordSementaraSampai).toBeInstanceOf(Date);

      db.jam += 1000;
      await minta({ noHp: "081200000003" }, IP_B);
      const r2 = await sebagai(request(app).post("/api/users/3/reset-password"), ADMIN()).send({ password: "password-dummy-baru" });
      expect(r2.status).toBe(200);
      expect(db.permintaan.map((r) => r.status)).toEqual(["dibatalkan", "dibatalkan"]);
      expect(db.users.find((x) => x.id === 3).passwordSementaraSampai).toBeNull();

      const users = await sebagai(request(app).get("/api/users"), ADMIN());
      expect(JSON.stringify(users.body)).not.toContain("passwordSementaraSampai");
      const me = await sebagai(request(app).get("/api/me"), ADMIN());
      expect(JSON.stringify(me.body)).not.toContain("passwordSementaraSampai");
    });

    it("PATCH /api/users/:id { isActive: false } closes the waiting request", async () => {
      await minta({ noHp: "081200000003" });
      const res = await sebagai(request(app).patch("/api/users/3"), ADMIN()).send({ isActive: false });
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain("passwordSementaraSampai");
      expect(db.permintaan[0]).toMatchObject({ status: "dibatalkan", kunciMenunggu: null, diprosesOleh: 1 });
    });
  });

  describe("POST /api/users/:id/reset-password", () => {
    const reset = (body) => sebagai(request(app).post("/api/users/3/reset-password"), ADMIN()).send(body);

    it("with a password -> { success: true } exactly (unchanged)", async () => {
      const res = await reset({ password: "password-dummy-baru" });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect((await login("081200000003", "password-dummy-baru")).body.success).toBe(true);
    });

    it.each([[{ acak: true }], [{ acak: true, password: "password-diabaikan" }]])(
      "%j -> { success: true, data: { passwordSementara } } (6 digits, works, must change)",
      async (body) => {
        const res = await reset(body);
        expect(res.status).toBe(200);
        expect(Object.keys(res.body).sort()).toEqual(["data", "success"]);
        expect(res.body.success).toBe(true);
        expect(Object.keys(res.body.data)).toEqual(["passwordSementara"]);
        expect(res.body.data.passwordSementara).toMatch(ENAM_DIGIT);
        const masuk = await login("081200000003", res.body.data.passwordSementara);
        expect(masuk.body.success).toBe(true);
        expect(masuk.body.user.mustChangePassword).toBe(true);
      },
    );

    it.each([[{}], [{ acak: "true" }], [{ acak: 1 }], [{ acak: false }], [{ password: "" }]])(
      "%j (no password and no acak: true) -> 400 { error }, nothing changes",
      async (body) => {
        const res = await reset(body);
        expect(res.status).toBe(400);
        expect(Object.keys(res.body)).toEqual(["error"]);
        expect(db.users.find((u) => u.id === 3)).toMatchObject({ tokenVersion: 0, passwordHash: HASH_LAMA });
      },
    );

    it("{ acak: true } for an admin account -> 409 { error }; manual reset of an admin still 200", async () => {
      const res = await sebagai(request(app).post("/api/users/5/reset-password"), ADMIN()).send({ acak: true });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: userService.PESAN_ACAK_UNTUK_ADMIN });
      expect(db.users.find((u) => u.id === 5).tokenVersion).toBe(0);
      const manual = await sebagai(request(app).post("/api/users/5/reset-password"), ADMIN()).send({ password: "password-admin-baru" });
      expect(manual.status).toBe(200);
      expect(manual.body).toEqual({ success: true });
    });

    it("a short password typed by the admin is still 400", async () => {
      const res = await reset({ password: "123456" });
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });
  });
});

// ---------------------------------------------------------------------------
// 6. Migration
// ---------------------------------------------------------------------------
describe("migration 20261228090000_permintaan_reset_password", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261228090000_permintaan_reset_password";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  it("comes right after daftar_tunggu_event", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261227090000_daftar_tunggu_event") + 1);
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

  it("one new table; one nullable users column; only the login_attempts jenis CHECK is replaced; no data touched", () => {
    expect(statements.some((s) => /^(DELETE|UPDATE|TRUNCATE|INSERT)\b/i.test(s))).toBe(false);
    expect(statements.some((s) => /DROP (TABLE|COLUMN|INDEX)/i.test(s))).toBe(false);
    const drops = statements.filter((s) => /DROP /i.test(s));
    expect(drops).toEqual([`ALTER TABLE "login_attempts" DROP CONSTRAINT "login_attempts_jenis_check"`]);
    const created = statements.filter((s) => s.startsWith("CREATE TABLE")).map((s) => s.match(/^CREATE TABLE "([^"]+)"/)[1]);
    expect(created).toEqual(["permintaan_reset_password"]);
    const altered = statements.filter((s) => s.startsWith("ALTER TABLE")).map((s) => s.match(/^ALTER TABLE "([^"]+)"/)[1]);
    expect([...new Set(altered)].sort()).toEqual(["login_attempts", "permintaan_reset_password", "users"]);
    expect(statements.filter((s) => s.startsWith('ALTER TABLE "users"'))).toEqual([
      `ALTER TABLE "users" ADD COLUMN "password_sementara_sampai" TIMESTAMP(3)`,
    ]);
  });

  it("columns, FK cascade to users, indexes", () => {
    const tabel = statements.find((s) => s.startsWith('CREATE TABLE "permintaan_reset_password"'));
    for (const kolom of [
      `"id" SERIAL NOT NULL`,
      `"user_id" INTEGER NOT NULL`,
      `"dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`,
      `"ip_hash" VARCHAR(64),`,
      `"status" VARCHAR(16) NOT NULL DEFAULT 'menunggu'`,
      `"diproses_pada" TIMESTAMP(3),`,
      `"diproses_oleh" INTEGER,`,
      `"kunci_menunggu" INTEGER,`,
    ]) {
      expect(tabel).toContain(kolom);
    }
    expect(statements).toContain(
      `ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    // no raw IP column
    expect(tabel).not.toMatch(/"ip" /);
    // diproses_oleh: users.id without FK
    expect(sql).not.toMatch(/FOREIGN KEY \("diproses_oleh"\)/);
    expect(statements).toContain(`CREATE UNIQUE INDEX "permintaan_reset_password_kunci_menunggu_key" ON "permintaan_reset_password"("kunci_menunggu")`);
    expect(statements).toContain(`CREATE INDEX "permintaan_reset_password_status_dibuat_pada_idx" ON "permintaan_reset_password"("status", "dibuat_pada")`);
  });

  it("hand-written CHECKs: status values, one waiting request per user, diproses_pada", () => {
    expect(statements).toContain(
      `ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_status_check" CHECK ("status" IN ('menunggu', 'disetujui', 'ditolak', 'dibatalkan'))`,
    );
    expect(statements).toContain(
      `ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_kunci_menunggu_check" CHECK (("kunci_menunggu" IS NULL OR "kunci_menunggu" = "user_id") AND (("kunci_menunggu" IS NOT NULL) = ("status" = 'menunggu')))`,
    );
    expect(statements).toContain(
      `ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_diproses_check" CHECK (("status" = 'menunggu') = ("diproses_pada" IS NULL))`,
    );
    expect(Object.values(lupa.STATUS).sort()).toEqual(["dibatalkan", "disetujui", "ditolak", "menunggu"]);
  });

  it("schema.prisma matches: users.passwordSementaraSampai, PermintaanResetPassword.ipHash (no ip)", () => {
    const { Prisma } = require("@prisma/client");
    const model = (n) => Prisma.dmmf.datamodel.models.find((m) => m.name === n);
    const kolomUser = model("User").fields.find((f) => f.name === "passwordSementaraSampai");
    expect(kolomUser).toMatchObject({ type: "DateTime", isRequired: false, dbName: "password_sementara_sampai" });
    const nama = model("PermintaanResetPassword").fields.map((f) => f.name);
    expect(nama).toContain("ipHash");
    expect(nama).not.toContain("ip");
    expect(model("PermintaanResetPassword").fields.find((f) => f.name === "ipHash").dbName).toBe("ip_hash");
  });

  it("login_attempts jenis CHECK = login jenis + every public jenis (now incl. lupa_pw)", () => {
    const m = /ADD CONSTRAINT "login_attempts_jenis_check" CHECK \("jenis" IN \(([^)]*)\)\)/.exec(sql);
    expect(m).not.toBeNull();
    const nilai = m[1].split(",").map((s) => s.trim().replace(/'/g, ""));
    expect(nilai.sort()).toEqual([...loginRateLimit.JENIS, ...rl.JENIS_PUBLIK].sort());
  });
});
