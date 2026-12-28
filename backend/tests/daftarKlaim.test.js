/**
 * Klaim pemain dan lengkapi data pemain (docs/rencana/2026-12-28-daftar-klaim-nohp.md,
 * bagian 4a K1-K9 dan D6).
 *
 * - daftarService.cekNoHp: three states { terdaftar, bisaKlaim }, never player data.
 * - daftarService.klaim (POST /api/daftar/klaim): allowlist, conditions (active
 *   player, one form only, no account, no equivalent username), re-check
 *   after the row lock, P2002 and parallel claims -> 409.
 * - K3: login of a waiting claim refused (only after the right password),
 *   requireAuth refuses its token; accepted after verification.
 * - K4: rejecting a claim deletes only the account. K6: verify unchanged.
 * - K10: verifying a claim is refused (409) when the player is gone or its
 *   number changed (canonical form), checked after a row lock; the admin
 *   list carries klaimNomorBerbeda. K13: fixed 400 texts in memberService.
 * - K5: admin user list carries klaimPemain and the player's noHp.
 * - K7: the claimed player stays visible (player list/detail, leaderboard).
 * - D6: POST /api/me/pemain and belumAdaPemain in GET /api/me/profile.
 * No database, no network. Dummy data only (numbers 0812000009xx, IPs from
 * the documentation ranges).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";
import fs from "fs";
import path from "path";

const require = createRequire(import.meta.url);
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const daftarService = require("../services/daftarService");
const authService = require("../services/authService");
const statusAkun = require("../services/statusAkun");
const memberService = require("../services/memberService");
const { createRequireAuth } = require("../middleware/auth");

const TEST_SECRET = "dummy-jwt-secret-for-klaim-tests";
const PASSWORD = "password-dummy-123";
const HASH = bcrypt.hashSync(PASSWORD, 4);
const IP_A = "192.0.2.30";
const IP_B = "198.51.100.40";
const PESAN_KLAIM_409 = daftarService.PESAN.TIDAK_BISA_KLAIM;
const PESAN_MENUNGGU = "Akun Anda menunggu persetujuan admin.";
const KODE_MENUNGGU = "KLAIM_MENUNGGU_PERSETUJUAN";

// ---------------------------------------------------------------------------
// In-memory fake Prisma (players, users, rate limit)
// ---------------------------------------------------------------------------
function p2002(target) {
  return Object.assign(new Error("Unique constraint failed"), { code: "P2002", meta: { target } });
}

const cocok = (nilai, syarat) => {
  if (syarat && typeof syarat === "object" && !(syarat instanceof Date)) {
    if (Array.isArray(syarat.in)) return syarat.in.includes(nilai);
    if ("not" in syarat) return !cocok(nilai, syarat.not);
  }
  if (syarat === null) return nilai === null || nilai === undefined;
  return nilai === syarat;
};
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
    jam: Date.UTC(2026, 11, 28, 3, 0, 0),
    players: [],
    users: [],
    limiter: new Map(),
    raw: [],
    gagalBerikutnya: { user: null, player: null },
    saatKunciKlaim: null, // hook run when the claim row lock is taken
    saatKunciSetujui: null, // hook run when setujui locks a claimed player (K10)
    jumlahRelasi: {},
    hitungRelasi: [],
    hasilGroupBy: {},
    antreanTx: Promise.resolve(),
  };
  const relasiPlayer = { user: (p) => db.users.find((u) => u.playerId === p.id) || null };
  const relasiUser = { player: (u) => db.players.find((p) => p.id === u.playerId) || null };

  const proyeksi = (row, select, relasi = {}) => {
    if (!row) return null;
    if (!select) return { ...row };
    const out = {};
    for (const [k, v] of Object.entries(select)) {
      if (relasi[k]) out[k] = proyeksi(relasi[k](row), v && v.select);
      else if (v) out[k] = row[k] === undefined ? null : row[k];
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
    findMany: vi.fn(async ({ where, select, take } = {}) => {
      const rows = db.players.filter((p) => cocokWhere(p, where, relasiPlayer)).map((p) => proyeksi(p, select));
      return Number.isInteger(take) ? rows.slice(0, take) : rows;
    }),
    count: vi.fn(async ({ where } = {}) => db.players.filter((p) => cocokWhere(p, where, relasiPlayer)).length),
    groupBy: vi.fn(async () => []),
    create: vi.fn(async ({ data, select }) => {
      if (db.gagalBerikutnya.player) {
        const e = db.gagalBerikutnya.player;
        db.gagalBerikutnya.player = null;
        throw e;
      }
      if (data.noHp && db.players.some((p) => p.noHp === data.noHp)) throw p2002(["no_hp"]);
      const row = { id: db.players.length + 500, ...data };
      db.players.push(row);
      return proyeksi(row, select);
    }),
    update: vi.fn(async ({ where, data, select }) => {
      const row = db.players.find((p) => p.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      Object.assign(row, data);
      return proyeksi(row, select);
    }),
    deleteMany: vi.fn(async ({ where }) => {
      const sisa = db.players.filter((p) => !cocokWhere(p, where));
      const count = db.players.length - sisa.length;
      db.players.splice(0, db.players.length, ...sisa);
      return { count };
    }),
  };

  const user = {
    findUnique: vi.fn(async ({ where, select }) => proyeksi(db.users.find((u) => cocokWhere(u, where)), select, relasiUser)),
    findFirst: vi.fn(async ({ where, select }) => proyeksi(db.users.find((u) => cocokWhere(u, where)), select, relasiUser)),
    findMany: vi.fn(async ({ select } = {}) => db.users.map((u) => proyeksi(u, select, relasiUser))),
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
        id: db.users.length + 500,
        role: "user",
        isActive: true,
        playerId: null,
        mustChangePassword: false,
        tokenVersion: 0,
        daftarMandiri: false,
        disetujuiPada: null,
        disetujuiOleh: null,
        klaimPemain: false,
        passwordSementaraSampai: null,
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
      const sisa = db.users.filter((u) => !cocokWhere(u, where));
      const count = db.users.length - sisa.length;
      db.users.splice(0, db.users.length, ...sisa);
      return { count };
    }),
  };

  function catatPublik(query) {
    const [kunci, jenis, batas, jendelaDetik] = query.values;
    const now = db.jam;
    let row = db.limiter.get(kunci);
    if (!row) {
      row = { jenis, jumlah: 1, jendelaMulai: now, terkunciSampai: null };
      db.limiter.set(kunci, row);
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
        if (prop === "player") return player;
        if (prop === "user") return user;
        if (prop === "$transaction") {
          // Transactions run one after another (like the row lock on the
          // player in a real database); a throw rolls back players/users.
          return async (arg) => {
            if (Array.isArray(arg)) return Promise.all(arg);
            const jalan = async () => {
              const simpan = [db.players.map((r) => ({ ...r })), db.users.map((r) => ({ ...r }))];
              try {
                return await arg(fake);
              } catch (err) {
                db.players.splice(0, db.players.length, ...simpan[0]);
                db.users.splice(0, db.users.length, ...simpan[1]);
                throw err;
              }
            };
            const hasil = db.antreanTx.then(jalan, jalan);
            db.antreanTx = hasil.catch(() => undefined);
            return hasil;
          };
        }
        if (prop === "$queryRaw") {
          return async (query) => {
            db.raw.push(query.sql);
            if (/rate_limit_publik:catat/.test(query.sql)) return catatPublik(query);
            if (/daftar:klaim_kunci_pemain/.test(query.sql) && db.saatKunciKlaim) {
              const f = db.saatKunciKlaim;
              db.saatKunciKlaim = null;
              f(); // a parallel admin change committed before the lock
            }
            if (/daftar:setujui_klaim_kunci_pemain/.test(query.sql) && db.saatKunciSetujui) {
              const f = db.saatKunciSetujui;
              db.saatKunciSetujui = null;
              f();
            }
            return [];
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

const hasherCepat = { hash: async (p) => bcrypt.hash(p, 4), compare: (a, b) => bcrypt.compare(a, b) };

function isiDataDasar(db) {
  db.players.push(
    { id: 1, nama: "Pemain Dummy Klaim", noHp: "+6281200000901", isActive: true }, // no account: claimable
    { id: 2, nama: "Pemain Dummy Nonaktif", noHp: "081200000902", isActive: false }, // no account, inactive
    { id: 3, nama: "Pemain Dummy Ganda A", noHp: "081200000903", isActive: true }, // stored twice
    { id: 4, nama: "Pemain Dummy Ganda B", noHp: "6281200000903", isActive: true },
    { id: 5, nama: "Pemain Dummy Berakun", noHp: "081200000905", isActive: true }, // has an account
    { id: 6, nama: "Pemain Dummy Username", noHp: "081200000906", isActive: true }, // username in another form exists
  );
  db.users.push(
    { id: 1, username: "admin_dummy", role: "admin", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null, klaimPemain: false },
    { id: 5, username: "member_berakun", role: "user", isActive: true, passwordHash: HASH, playerId: 5, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null, klaimPemain: false },
    { id: 6, username: "+6281200000906", role: "eo", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null, klaimPemain: false },
  );
}

// ---------------------------------------------------------------------------
// Migration (static)
// ---------------------------------------------------------------------------
describe("migration 20261230090000_klaim_pemain", () => {
  const dir = path.join(path.dirname(require.resolve("../server.js")), "prisma", "migrations");
  const sql = fs.readFileSync(path.join(dir, "20261230090000_klaim_pemain", "migration.sql"), "utf8");

  it("adds users.klaim_pemain BOOLEAN NOT NULL DEFAULT false and nothing else", () => {
    const perintah = sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join(" ");
    expect(perintah).toMatch(/^ALTER TABLE "users" ADD COLUMN "klaim_pemain" BOOLEAN NOT NULL DEFAULT false;$/);
  });

  it("sorts after every older migration", () => {
    const nama = fs.readdirSync(dir).filter((n) => /^\d{14}_/.test(n)).sort();
    expect(nama[nama.length - 1]).toBe("20261230090000_klaim_pemain");
  });
});

// ---------------------------------------------------------------------------
// statusAkun (pure)
// ---------------------------------------------------------------------------
describe("statusAkun: klaimMenunggu and pemainDisembunyikan", () => {
  const unverified = { isActive: true, daftarMandiri: true, disetujuiPada: null };
  it.each([
    [{ ...unverified, klaimPemain: true }, true, false],
    [{ ...unverified, isActive: false, klaimPemain: true }, true, false],
    [{ ...unverified, klaimPemain: false }, false, true],
    [{ ...unverified }, false, true], // column not loaded: plain Unverified (hidden, can log in)
    [{ ...unverified, klaimPemain: "true" }, false, true],
    [{ ...unverified, disetujuiPada: new Date(), klaimPemain: true }, false, false],
    [{ isActive: true, daftarMandiri: false, disetujuiPada: null, klaimPemain: true }, false, false],
    [null, false, false],
  ])("%j -> klaimMenunggu %s, pemainDisembunyikan %s", (u, menunggu, sembunyi) => {
    expect(statusAkun.klaimMenunggu(u)).toBe(menunggu);
    expect(statusAkun.pemainDisembunyikan(u)).toBe(sembunyi);
  });

  it("FILTER_PEMAIN_TERVERIFIKASI keeps a player whose account is a waiting claim (K7)", () => {
    const relasi = (u) => ({ user: () => u });
    const p = { id: 1 };
    const lihat = (u) => cocokWhere(p, statusAkun.FILTER_PEMAIN_TERVERIFIKASI, relasi(u));
    expect(lihat(null)).toBe(true);
    expect(lihat({ ...unverified, klaimPemain: true })).toBe(true);
    expect(lihat({ ...unverified, klaimPemain: false })).toBe(false);
    expect(lihat({ ...unverified, disetujuiPada: new Date(), klaimPemain: false })).toBe(true);
    // same rule as pemainDisembunyikan for every combination
    for (const daftarMandiri of [true, false]) {
      for (const disetujuiPada of [null, new Date()]) {
        for (const klaimPemain of [true, false]) {
          const u = { isActive: true, daftarMandiri, disetujuiPada, klaimPemain };
          expect(lihat(u), JSON.stringify(u)).toBe(!statusAkun.pemainDisembunyikan(u));
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// daftarService.cekNoHp
// ---------------------------------------------------------------------------
describe("daftarService.cekNoHp: three states, no player data", () => {
  let prisma;
  beforeEach(() => {
    prisma = buatDb();
    isiDataDasar(prisma.__db);
  });

  it.each([
    ["081200000999", { terdaftar: false, bisaKlaim: false }], // unknown
    ["081200000901", { terdaftar: true, bisaKlaim: true }], // claimable (stored as +62...)
    ["6281200000901", { terdaftar: true, bisaKlaim: true }],
    ["081200000902", { terdaftar: true, bisaKlaim: false }], // inactive player
    ["081200000903", { terdaftar: true, bisaKlaim: false }], // stored twice in different forms
    ["081200000905", { terdaftar: true, bisaKlaim: false }], // player with an account
    ["081200000906", { terdaftar: true, bisaKlaim: false }], // equivalent username exists
  ])("%s -> %j", async (n, hasil) => {
    const out = await daftarService.cekNoHp(n, { prisma });
    expect(out).toEqual(hasil);
    expect(Object.keys(out).sort()).toEqual(["bisaKlaim", "terdaftar"]);
  });

  it("username only (account without player) -> terdaftar, not claimable", async () => {
    prisma.__db.users.push({ id: 7, username: "081200000907", role: "user", isActive: true, playerId: null });
    expect(await daftarService.cekNoHp("081200000907", { prisma })).toEqual({ terdaftar: true, bisaKlaim: false });
  });

  it("unknown number: no claim lookup at all", async () => {
    await daftarService.cekNoHp("081200000999", { prisma });
    expect(prisma.player.findMany).not.toHaveBeenCalled();
  });

  it("pemainBisaDiklaim never returns more than the id", async () => {
    expect(await daftarService.pemainBisaDiklaim(prisma, ["081200000901", "+6281200000901"])).toEqual({ id: 1 });
  });
});

// ---------------------------------------------------------------------------
// daftarService.klaim
// ---------------------------------------------------------------------------
describe("daftarService.validasiKlaim", () => {
  it("only noHp + password", () => {
    expect(daftarService.validasiKlaim({ noHp: "+62 812 0000 0901", password: "password-dummy-1" })).toEqual({
      noHp: "081200000901",
      setara: ["081200000901", "+6281200000901", "6281200000901", "+62081200000901"],
      password: "password-dummy-1",
    });
  });

  it.each([
    [{ noHp: "081200000901", password: "password-dummy-1", nama: "X" }],
    [{ noHp: "081200000901", password: "password-dummy-1", playerId: 5 }],
    [{ noHp: "081200000901", password: "password-dummy-1", role: "admin" }],
    [{ noHp: "081200000901", password: "password-dummy-1", klaimPemain: false }],
    [{ noHp: "081200000901", password: "password-dummy-1", disetujuiPada: "2026-12-28" }],
    [null],
    [[]],
    ["081200000901"],
  ])("%j -> 400", (body) => {
    expect(() => daftarService.validasiKlaim(body)).toThrow(expect.objectContaining({ status: 400 }));
  });

  it("bad number / short or long password -> 400", () => {
    expect(() => daftarService.validasiKlaim({ noHp: "abc", password: "password-dummy-1" })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => daftarService.validasiKlaim({ noHp: "081200000901", password: "pendek" })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => daftarService.validasiKlaim({ noHp: "081200000901", password: "x".repeat(73) })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => daftarService.validasiKlaim({ noHp: "081200000901" })).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe("daftarService.klaim", () => {
  let prisma;
  let db;
  const hasher = { hash: vi.fn(async (p) => `hash:${p}`) };
  const deps = () => ({ prisma, bcrypt: hasher });
  const BODY = { noHp: "081200000901", password: "password-dummy-1" };

  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    isiDataDasar(db);
    hasher.hash.mockClear();
  });

  it("creates an Unverified claim account linked to the player; the player is not changed", async () => {
    const sebelum = JSON.stringify(db.players);
    const out = await daftarService.klaim(BODY, deps());
    expect(out).toEqual({ username: "081200000901", terverifikasi: false, menungguPersetujuan: true });
    expect(JSON.stringify(out)).not.toMatch(/Pemain|nama|\+62/);
    const u = db.users.find((x) => x.playerId === 1);
    expect(u).toMatchObject({
      username: "081200000901",
      passwordHash: "hash:password-dummy-1",
      role: "user",
      playerId: 1,
      isActive: true,
      mustChangePassword: false,
      daftarMandiri: true,
      disetujuiPada: null,
      klaimPemain: true,
    });
    expect(JSON.stringify(db.players)).toBe(sebelum);
    expect(prisma.player.create).not.toHaveBeenCalled();
    expect(prisma.player.update).not.toHaveBeenCalled();
    expect(db.raw.some((sql) => /daftar:klaim_kunci_pemain/.test(sql) && /FOR UPDATE/.test(sql))).toBe(true);
  });

  it("the username is canonical whatever form was typed", async () => {
    await daftarService.klaim({ noHp: "+62 812-0000-0901", password: "password-dummy-1" }, deps());
    expect(db.users.find((x) => x.playerId === 1).username).toBe("081200000901");
  });

  it.each([
    ["081200000902", "inactive player"],
    ["081200000903", "number stored twice in different forms"],
    ["6281200000903", "number stored twice (other form typed)"],
    ["081200000905", "player already has an account"],
    ["081200000906", "equivalent username exists"],
    ["081200000999", "unknown number"],
  ])("%s (%s) -> 409, nothing created, no hashing", async (noHp) => {
    const jumlah = db.users.length;
    await expect(daftarService.klaim({ noHp, password: "password-dummy-1" }, deps())).rejects.toMatchObject({
      status: 409,
      message: PESAN_KLAIM_409,
    });
    expect(db.users.length).toBe(jumlah);
    expect(hasher.hash).not.toHaveBeenCalled();
  });

  it("extra field -> 400 before any lookup", async () => {
    await expect(daftarService.klaim({ ...BODY, nama: "Penyerang Dummy" }, deps())).rejects.toMatchObject({ status: 400 });
    expect(prisma.player.findMany).not.toHaveBeenCalled();
    expect(db.users.length).toBe(3);
  });

  it("a second claim for the same player -> 409", async () => {
    await daftarService.klaim(BODY, deps());
    await expect(daftarService.klaim({ noHp: "6281200000901", password: "password-dummy-2" }, deps())).rejects.toMatchObject({ status: 409 });
    expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
  });

  it("re-check after the lock: player deactivated meanwhile -> 409, nothing created", async () => {
    db.saatKunciKlaim = () => {
      db.players.find((p) => p.id === 1).isActive = false;
    };
    await expect(daftarService.klaim(BODY, deps())).rejects.toMatchObject({ status: 409 });
    expect(db.users.some((u) => u.playerId === 1)).toBe(false);
  });

  it("re-check after the lock: admin made an account meanwhile -> 409", async () => {
    db.saatKunciKlaim = () => {
      db.users.push({ id: 9, username: "akun_admin_buat", role: "user", isActive: true, playerId: 1, daftarMandiri: false });
    };
    await expect(daftarService.klaim(BODY, deps())).rejects.toMatchObject({ status: 409 });
    expect(db.users.some((u) => u.klaimPemain === true)).toBe(false);
  });

  it("re-check after the lock: player number changed meanwhile -> 409", async () => {
    db.saatKunciKlaim = () => {
      db.players.find((p) => p.id === 1).noHp = "081200000988";
    };
    await expect(daftarService.klaim(BODY, deps())).rejects.toMatchObject({ status: 409 });
  });

  it("unique violation at create (parallel claim) -> 409", async () => {
    db.gagalBerikutnya.user = p2002(["player_id"]);
    await expect(daftarService.klaim(BODY, deps())).rejects.toMatchObject({ status: 409, message: PESAN_KLAIM_409 });
    expect(db.users.some((u) => u.playerId === 1)).toBe(false);
  });

  it("two claims at once: exactly one account", async () => {
    const hasil = await Promise.allSettled([
      daftarService.klaim(BODY, deps()),
      daftarService.klaim({ noHp: "+6281200000901", password: "password-dummy-2" }, deps()),
    ]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    const gagal = hasil.filter((h) => h.status === "rejected");
    expect(gagal).toHaveLength(1);
    expect(gagal[0].reason).toMatchObject({ status: 409 });
    expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
  });

  it("other DB errors are not turned into 409", async () => {
    db.gagalBerikutnya.user = new Error("boom");
    await expect(daftarService.klaim(BODY, deps())).rejects.toThrow("boom");
  });

  it("POST /api/daftar for a claimable number still -> 409 (D8)", async () => {
    await expect(
      daftarService.daftar({ noHp: "081200000901", nama: "Calon Dummy", posisiDefault: "MID", password: "password-dummy-1" }, deps()),
    ).rejects.toMatchObject({ status: 409 });
  });
});

// ---------------------------------------------------------------------------
// setujui / tolak a claim
// ---------------------------------------------------------------------------
describe("setujuiPendaftaran / tolakPendaftaran for a claim account", () => {
  let prisma;
  let db;
  const now = new Date("2026-12-28T05:00:00Z");

  beforeEach(async () => {
    prisma = buatDb();
    db = prisma.__db;
    isiDataDasar(db);
    await daftarService.klaim({ noHp: "081200000901", password: "password-dummy-1" }, { prisma, bcrypt: { hash: async () => "h" } });
  });
  const akunKlaim = () => db.users.find((u) => u.playerId === 1);

  it("tolak deletes only the account; the player and its data are kept (K4)", async () => {
    db.jumlahRelasi = { eventParticipant: 4, teamAssignment: 2, motmEvent: 1, pesananMerchandise: 3 }; // the player's history
    const id = akunKlaim().id;
    const out = await daftarService.tolakPendaftaran({ id: 1 }, id, { prisma });
    expect(out).toEqual({ id, username: "081200000901" });
    expect(db.users.some((u) => u.id === id)).toBe(false);
    expect(db.players.find((p) => p.id === 1)).toMatchObject({ id: 1, nama: "Pemain Dummy Klaim", isActive: true });
    expect(prisma.player.deleteMany).not.toHaveBeenCalled();
    expect(db.raw.some((sql) => /tolak_kunci_pemain/.test(sql))).toBe(false);
    // only rows the account itself created are checked
    expect(db.hitungRelasi).toEqual([["pointTransaction", { dibuatOleh: id }]]);
    // the number is claimable again
    expect(await daftarService.cekNoHp("081200000901", { prisma })).toEqual({ terdaftar: true, bisaKlaim: true });
  });

  it("tolak is refused when the account itself created rows (409), nothing deleted", async () => {
    db.jumlahRelasi = { pointTransaction: 1 };
    await expect(daftarService.tolakPendaftaran({ id: 1 }, akunKlaim().id, { prisma })).rejects.toMatchObject({ status: 409 });
    expect(akunKlaim()).toBeTruthy();
    expect(db.players.some((p) => p.id === 1)).toBe(true);
  });

  it("tolak of an inactive player's claim keeps the player too", async () => {
    db.players.find((p) => p.id === 1).isActive = false;
    await daftarService.tolakPendaftaran({ id: 1 }, akunKlaim().id, { prisma });
    expect(db.players.find((p) => p.id === 1)).toMatchObject({ isActive: false });
  });

  it("setujui verifies the claim and (as before, K6) activates the player", async () => {
    db.players.find((p) => p.id === 1).isActive = false;
    const user = await daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now });
    expect(user).toMatchObject({ playerId: 1, isActive: true, disetujuiPada: now });
    expect(akunKlaim()).toMatchObject({ disetujuiPada: now, disetujuiOleh: 1, klaimPemain: true });
    expect(db.players.find((p) => p.id === 1).isActive).toBe(true);
    // verified: no longer waiting, cannot be rejected any more
    expect(statusAkun.klaimMenunggu(akunKlaim())).toBe(false);
    await expect(daftarService.tolakPendaftaran({ id: 1 }, akunKlaim().id, { prisma })).rejects.toMatchObject({ status: 409 });
  });

  it("a normal self-registration is still rejected together with its player", async () => {
    await daftarService.daftar(
      { noHp: "081200000950", nama: "Calon Dummy 50", posisiDefault: "FW", password: "password-dummy-50" },
      { prisma, bcrypt: { hash: async () => "h" } },
    );
    const u = db.users.find((x) => x.username === "081200000950");
    expect(u.klaimPemain).toBe(false);
    await daftarService.tolakPendaftaran({ id: 1 }, u.id, { prisma });
    expect(db.players.some((p) => p.id === u.playerId)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// K10: setujui a claim only while the player still has the claimed number
// ---------------------------------------------------------------------------
describe("setujuiPendaftaran for a claim account: number check (K10)", () => {
  let prisma;
  let db;
  const now = new Date("2026-12-28T05:00:00Z");
  const PESAN_BERUBAH = "No. HP pemain berubah sejak klaim; tolak klaim ini.";

  beforeEach(async () => {
    prisma = buatDb();
    db = prisma.__db;
    isiDataDasar(db);
    // player 1 stores "+6281200000901"; the claim username is canonical "081200000901"
    await daftarService.klaim({ noHp: "081200000901", password: "password-dummy-1" }, { prisma, bcrypt: { hash: async () => "h" } });
  });
  const akunKlaim = () => db.users.find((u) => u.klaimPemain === true);
  const pemain1 = () => db.players.find((p) => p.id === 1);
  const belumBerubah = () => {
    const u = akunKlaim();
    expect(u).toMatchObject({ disetujuiPada: null, disetujuiOleh: null, klaimPemain: true });
  };

  it("the message is a service constant", () => {
    expect(daftarService.PESAN.KLAIM_NOMOR_BERUBAH).toBe(PESAN_BERUBAH);
  });

  it("same player, equivalent form (+62 stored, canonical username) -> verified; the player row is locked first", async () => {
    expect(pemain1().noHp).toBe("+6281200000901");
    expect(akunKlaim().username).toBe("081200000901");
    const user = await daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now });
    expect(user).toMatchObject({ playerId: 1, disetujuiPada: now });
    expect(user).not.toHaveProperty("klaimPemain");
    expect(akunKlaim()).toMatchObject({ disetujuiPada: now, disetujuiOleh: 1 });
    const iKunci = db.raw.findIndex((sql) => /setujui_klaim_kunci_pemain/.test(sql) && /FOR UPDATE/.test(sql));
    expect(iKunci).toBeGreaterThanOrEqual(0);
    // the conditional update also pins the claim to this player and username
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: akunKlaim().id, daftarMandiri: true, disetujuiPada: null, klaimPemain: true, playerId: 1, username: "081200000901" },
      data: { isActive: true, disetujuiPada: now, disetujuiOleh: 1 },
    });
  });

  it.each([["081200000901"], ["6281200000901"], ["+6281200000901"], ["0812-0000-0901"]])(
    "player number stored as %s -> verified",
    async (noHp) => {
      pemain1().noHp = noHp;
      await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).resolves.toMatchObject({ disetujuiPada: now });
    },
  );

  it.each([["081200000999"], ["+6281200000999"], [null], ["bukan nomor"]])(
    "player number changed to %j -> 409, nothing changes",
    async (noHp) => {
      pemain1().noHp = noHp;
      pemain1().isActive = false;
      await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({
        status: 409,
        message: PESAN_BERUBAH,
      });
      belumBerubah();
      expect(pemain1().isActive).toBe(false);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(prisma.player.update).not.toHaveBeenCalled();
    },
  );

  it("player deleted (users.player_id SET NULL) -> 409 without a lock", async () => {
    db.players.splice(db.players.indexOf(pemain1()), 1);
    akunKlaim().playerId = null;
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({
      status: 409,
      message: PESAN_BERUBAH,
    });
    belumBerubah();
    expect(db.raw.some((sql) => /setujui_klaim_kunci_pemain/.test(sql))).toBe(false);
  });

  it("player row missing although playerId is set -> 409", async () => {
    db.players.splice(db.players.indexOf(pemain1()), 1);
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({ status: 409, message: PESAN_BERUBAH });
    belumBerubah();
  });

  it("race: an admin changes the number just before the lock is granted -> 409 (read after the lock)", async () => {
    db.saatKunciSetujui = () => {
      pemain1().noHp = "081200000998";
    };
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({ status: 409, message: PESAN_BERUBAH });
    belumBerubah();
  });

  it("race: the player is deleted just before the lock is granted -> 409", async () => {
    db.saatKunciSetujui = () => {
      db.players.splice(db.players.indexOf(pemain1()), 1);
      akunKlaim().playerId = null;
    };
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({ status: 409, message: PESAN_BERUBAH });
    belumBerubah();
  });

  it("race: the account is relinked to another player between the read and the update -> 409, not verified", async () => {
    db.saatKunciSetujui = () => {
      akunKlaim().playerId = 2;
    };
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({ status: 409, message: PESAN_BERUBAH });
    expect(akunKlaim()).toMatchObject({ disetujuiPada: null });
  });

  it("race: an admin edit of the number waits for the lock and commits after the approval -> approval stands", async () => {
    const setujui = daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now });
    // a second transaction (admin edit) is queued behind the first, like a row lock
    const ubah = prisma.$transaction(async () => {
      pemain1().noHp = "081200000997";
    });
    await expect(setujui).resolves.toMatchObject({ disetujuiPada: now });
    await ubah;
    expect(akunKlaim().disetujuiPada).toEqual(now);
  });

  it("an already verified claim -> 409 SUDAH_DIVERIFIKASI (no number check, no lock)", async () => {
    akunKlaim().disetujuiPada = new Date("2026-12-27T00:00:00Z");
    pemain1().noHp = "081200000999";
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, akunKlaim().id, { prisma, now })).rejects.toMatchObject({
      status: 409,
      message: daftarService.PESAN.SUDAH_DIVERIFIKASI,
    });
    expect(db.raw.some((sql) => /setujui_klaim_kunci_pemain/.test(sql))).toBe(false);
  });

  it("a normal self-registration is not number-checked: changed number still verifies, no lock", async () => {
    await daftarService.daftar(
      { noHp: "081200000951", nama: "Calon Dummy 51", posisiDefault: "MID", password: "password-dummy-51" },
      { prisma, bcrypt: { hash: async () => "h" } },
    );
    const u = db.users.find((x) => x.username === "081200000951");
    db.players.find((p) => p.id === u.playerId).noHp = "081200000952";
    await expect(daftarService.setujuiPendaftaran({ id: 1 }, u.id, { prisma, now })).resolves.toMatchObject({ disetujuiPada: now });
    expect(db.raw.some((sql) => /setujui_klaim_kunci_pemain/.test(sql))).toBe(false);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: u.id, daftarMandiri: true, disetujuiPada: null },
      data: { isActive: true, disetujuiPada: now, disetujuiOleh: 1 },
    });
  });
});

describe("statusAkun.klaimNomorBerbeda and the admin list flag (K10)", () => {
  const userService = require("../services/userService");

  it.each([
    [{ username: "081200000901" }, { noHp: "+6281200000901" }, false],
    [{ username: "081200000901" }, { noHp: "6281200000901" }, false],
    [{ username: "081200000901" }, { noHp: "081200000901" }, false],
    [{ username: "081200000901" }, { noHp: "081200000902" }, true],
    [{ username: "081200000901" }, { noHp: null }, true],
    [{ username: "081200000901" }, { noHp: "rusak" }, true],
    [{ username: "081200000901" }, null, true],
    [null, { noHp: "081200000901" }, true],
  ])("%j vs %j -> %s", (user, player, harapan) => {
    expect(statusAkun.klaimNomorBerbeda(user, player)).toBe(harapan);
  });

  const basis = { id: 40, username: "081200000901", role: "user", isActive: true, playerId: 1, daftarMandiri: true, disetujuiPada: null, klaimPemain: true };
  it.each([
    ["waiting claim, same number in another form", basis, { id: 1, nama: "Pemain Dummy", noHp: "+6281200000901" }, false],
    ["waiting claim, number changed", basis, { id: 1, nama: "Pemain Dummy", noHp: "081200000909" }, true],
    ["waiting claim, player gone", { ...basis, playerId: null }, null, true],
    ["verified claim, number changed", { ...basis, disetujuiPada: new Date() }, { id: 1, nama: "Pemain Dummy", noHp: "081200000909" }, false],
    ["normal self-registration, number changed", { ...basis, klaimPemain: false }, { id: 1, nama: "Pemain Dummy", noHp: "081200000909" }, false],
    ["admin-made account", { ...basis, daftarMandiri: false, klaimPemain: false }, null, false],
  ])("toListUser: %s", (_label, user, player, harapan) => {
    expect(userService.toListUser({ ...user, player }).klaimNomorBerbeda).toBe(harapan);
  });
});

// ---------------------------------------------------------------------------
// K13: fixed 400 texts, the submitted keys are never echoed
// ---------------------------------------------------------------------------
describe("memberService 400 for forbidden keys does not echo them (K13)", () => {
  const kunciJahat = ["<script>alert(1)</script>", "x".repeat(500), "skillPot", "noHp", "__proto__x", "a\nb"];

  it.each(kunciJahat)("POST /api/me/pemain body key %j -> fixed message", (k) => {
    let err;
    try {
      memberService.dataPemainBaru({ nama: "Pemain Dummy", posisiDefault: "GK", [k]: 1 });
    } catch (e) {
      err = e;
    }
    expect(err).toMatchObject({ status: 400, message: memberService.PESAN_PEMAIN_BARU.KOLOM_TERLARANG });
    expect(err.message).not.toContain(k);
  });

  it.each(kunciJahat)("PUT /api/me/profile body key %j -> fixed message", (k) => {
    let err;
    try {
      memberService.dataUbahProfilSaya({ nama: "Pemain Dummy", [k]: 1 });
    } catch (e) {
      err = e;
    }
    expect(err).toMatchObject({ status: 400, message: memberService.PESAN_PROFIL.KOLOM_TERLARANG });
    expect(err.message).not.toContain(k);
  });

  it("the fixed texts name the allowed fields", () => {
    expect(memberService.PESAN_PEMAIN_BARU.KOLOM_TERLARANG).toBe("Hanya nama, posisi favorit, dan email (opsional) yang bisa diisi sendiri.");
    expect(memberService.PESAN_PROFIL.KOLOM_TERLARANG).toBe(
      "Hanya nama, email, dan posisi favorit yang bisa diubah sendiri. No. HP, skill pot, tanggal bergabung, dan status hanya bisa diubah admin.",
    );
  });

  it("many forbidden keys -> the same short message", () => {
    const body = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`kolom_dummy_${i}`, i]));
    expect(() => memberService.dataPemainBaru({ nama: "Pemain Dummy", posisiDefault: "GK", ...body })).toThrow(
      memberService.PESAN_PEMAIN_BARU.KOLOM_TERLARANG,
    );
  });
});

// ---------------------------------------------------------------------------
// authService.login and requireAuth (K3)
// ---------------------------------------------------------------------------
describe("authService.login for a claim account (K3)", () => {
  let prisma;
  let db;
  const saved = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = saved;
  });
  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    db.users.push({
      id: 20, username: "081200000920", role: "user", isActive: true, passwordHash: HASH, playerId: 20,
      mustChangePassword: false, tokenVersion: 0, daftarMandiri: true, disetujuiPada: null, klaimPemain: true,
    });
  });

  it("right password -> waiting answer, no token, lastLogin untouched", async () => {
    const out = await authService.login("081200000920", PASSWORD, { prisma, bcrypt: hasherCepat });
    expect(out).toEqual({ menungguPersetujuan: true, pesan: PESAN_MENUNGGU, code: KODE_MENUNGGU });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("wrong password -> null like any other failure (no hint about the claim)", async () => {
    const compare = vi.fn(async () => false);
    expect(await authService.login("081200000920", "salah-dummy-1", { prisma, bcrypt: { compare } })).toBeNull();
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it("deactivated claim -> null (plain inactive)", async () => {
    db.users[0].isActive = false;
    expect(await authService.login("081200000920", PASSWORD, { prisma, bcrypt: hasherCepat })).toBeNull();
  });

  it("after verification -> normal login with token", async () => {
    db.users[0].disetujuiPada = new Date();
    const out = await authService.login("081200000920", PASSWORD, { prisma, bcrypt: hasherCepat });
    expect(out.token).toEqual(expect.any(String));
    expect(out.user).toMatchObject({ id: 20, terverifikasi: true });
    expect(out.user).not.toHaveProperty("klaimPemain");
  });

  it("a plain Unverified self-registration still logs in", async () => {
    db.users[0].klaimPemain = false;
    const out = await authService.login("081200000920", PASSWORD, { prisma, bcrypt: hasherCepat });
    expect(out.token).toEqual(expect.any(String));
  });
});

describe("requireAuth refuses a token of a waiting claim (K3)", () => {
  const saved = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = saved;
  });
  const baris = { id: 20, username: "081200000920", role: "user", isActive: true, playerId: 20, mustChangePassword: false, tokenVersion: 0, daftarMandiri: true, disetujuiPada: null };
  const jalankan = async (row) => {
    const mw = createRequireAuth({ findUserById: async () => row });
    const req = { headers: { authorization: `Bearer ${authService.signToken(row)}` }, method: "GET", originalUrl: "/api/me" };
    const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    const next = vi.fn();
    await mw(req, res, next);
    return { res, next };
  };

  it("waiting claim -> 401 { error, code }", async () => {
    const { res, next } = await jalankan({ ...baris, klaimPemain: true });
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: PESAN_MENUNGGU, code: KODE_MENUNGGU });
  });

  it("verified claim and plain Unverified pass", async () => {
    expect((await jalankan({ ...baris, klaimPemain: true, disetujuiPada: new Date() })).next).toHaveBeenCalled();
    expect((await jalankan({ ...baris, klaimPemain: false })).next).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// memberService (pure parts of D6)
// ---------------------------------------------------------------------------
describe("memberService: belumAdaPemain and dataPemainBaru", () => {
  it("belumAdaPemain", () => {
    expect(memberService.belumAdaPemain({ id: 1, playerId: null })).toBe(true);
    expect(memberService.belumAdaPemain({ id: 1 })).toBe(true);
    expect(memberService.belumAdaPemain({ id: 1, playerId: 3 })).toBe(false);
  });

  it("allowlist nama, posisiDefault, email", () => {
    expect(memberService.dataPemainBaru({ nama: " Pemain Dummy ", posisiDefault: "GK", email: " A@Contoh.test " })).toEqual({
      nama: "Pemain Dummy",
      posisiDefault: "GK",
      email: "a@contoh.test",
    });
    expect(memberService.dataPemainBaru({ nama: "Pemain Dummy", posisiDefault: "GK" }).email).toBeNull();
  });

  it.each([
    [{ nama: "Pemain Dummy", posisiDefault: "GK", noHp: "081200000930" }],
    [{ nama: "Pemain Dummy", posisiDefault: "GK", skillPot: 5 }],
    [{ nama: "Pemain Dummy", posisiDefault: "GK", isActive: false }],
    [{ nama: "Pemain Dummy", posisiDefault: "GK", tglBergabung: "2020-01-01" }],
    [{ nama: "Pemain Dummy", posisiDefault: "GK", playerId: 1 }],
    [{ nama: "", posisiDefault: "GK" }],
    [{ nama: "Pemain Dummy", posisiDefault: "XX" }],
    [{ posisiDefault: "GK" }],
    [null],
    [[]],
  ])("%j -> 400", (body) => {
    expect(() => memberService.dataPemainBaru(body)).toThrow(expect.objectContaining({ status: 400 }));
  });
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
describe("HTTP", () => {
  let app;
  let fake;
  let db;
  const savedEnv = {};

  beforeAll(() => {
    for (const k of ["JWT_SECRET", "VERCEL", "RENDER"]) savedEnv[k] = process.env[k];
    process.env.JWT_SECRET = TEST_SECRET;
    process.env.VERCEL = "1";
    delete process.env.RENDER;
    fake = buatDb();
    const dbPath = require.resolve("../services/database.js");
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    // bcrypt cepat (4 rounds, tetap asli) untuk hash di server: klaim/daftar/reset lewat HTTP memakai
    // BCRYPT_ROUNDS 10 dan membebani worker lain saat npm test paralel (timeout di loginRateLimit.test.js).
    // Dipasang sebelum server.js dimuat; service memanggil bcrypt.hash saat request, jadi spy ini yang dipakai.
    const hashAsli = bcrypt.hash.bind(bcrypt);
    vi.spyOn(bcrypt, "hash").mockImplementation((pw) => hashAsli(pw, 4));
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
    db.raw.length = 0;
    db.gagalBerikutnya = { user: null, player: null };
    db.saatKunciKlaim = null;
    db.jumlahRelasi = {};
    db.hitungRelasi.length = 0;
    db.hasilGroupBy = {};
    for (const m of ["findFirst", "findMany", "create", "update", "deleteMany"]) fake.player[m].mockClear();
    for (const m of ["findFirst", "create", "update", "updateMany", "deleteMany"]) fake.user[m].mockClear();
    isiDataDasar(db);
    db.users.push(
      // member account without a player, username is a phone number (D6)
      { id: 30, username: "081200000930", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null, klaimPemain: false },
      // staff account without a player, username not a number
      { id: 31, username: "eo_tanpa_pemain", role: "eo", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null, klaimPemain: false },
      // Unverified account without a player (self-registered, player removed by an admin)
      { id: 32, username: "081200000932", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: true, disetujuiPada: null, klaimPemain: false },
      // account without a player whose number belongs to another player
      { id: 33, username: "081200000902", role: "user", isActive: true, passwordHash: HASH, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null, klaimPemain: false },
    );
  });

  const token = (id, username, role = "user") =>
    jwt.sign({ sub: String(id), username, role, tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
  const ADMIN = () => token(1, "admin_dummy", "admin");
  const MEMBER = () => token(5, "member_berakun");
  const auth = (r, t) => r.set("Authorization", `Bearer ${t}`);

  const kirim = (path, body, ip = IP_A) => request(app).post(path).set("x-vercel-forwarded-for", ip).send(body);
  const klaim = (body, ip) => kirim("/api/daftar/klaim", body, ip);
  const login = (username, password) => kirim("/api/login", { username, password }, IP_B);

  describe("POST /api/daftar/cek-nohp", () => {
    it.each([
      ["081200000999", { terdaftar: false, bisaKlaim: false }],
      ["081200000901", { terdaftar: true, bisaKlaim: true }],
      ["081200000903", { terdaftar: true, bisaKlaim: false }],
      ["081200000905", { terdaftar: true, bisaKlaim: false }],
    ])("%s -> %j, no player data", async (noHp, hasil) => {
      const res = await kirim("/api/daftar/cek-nohp", { noHp });
      expect(res.status).toBe(200);
      expect(res.body).toEqual(hasil);
      expect(JSON.stringify(res.body)).not.toMatch(/Pemain|nama|noHp|\+62|"id"/);
    });
  });

  describe("POST /api/daftar/klaim", () => {
    it("201 { data: { username, terverifikasi: false, menungguPersetujuan: true } } only", async () => {
      const res = await klaim({ noHp: "081200000901", password: "password-dummy-1" });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: { username: "081200000901", terverifikasi: false, menungguPersetujuan: true } });
      expect(db.users.find((u) => u.playerId === 1)).toMatchObject({ klaimPemain: true, daftarMandiri: true, disetujuiPada: null });
      // the number is no longer claimable
      expect((await kirim("/api/daftar/cek-nohp", { noHp: "081200000901" })).body).toEqual({ terdaftar: true, bisaKlaim: false });
    });

    it.each([
      [{ noHp: "081200000901", password: "password-dummy-1", nama: "Penyerang Dummy" }],
      [{ noHp: "081200000901", password: "password-dummy-1", playerId: 5 }],
      [{ noHp: "081200000901", password: "password-dummy-1", role: "admin" }],
    ])("extra field %j -> 400 { error }, nothing created", async (body) => {
      const res = await klaim(body);
      expect(res.status).toBe(400);
      expect(Object.keys(res.body)).toEqual(["error"]);
      expect(db.users.some((u) => u.playerId === 1)).toBe(false);
    });

    it("no body -> 400", async () => {
      const res = await request(app).post("/api/daftar/klaim").set("x-vercel-forwarded-for", IP_A);
      expect(res.status).toBe(400);
    });

    it.each([["081200000902"], ["081200000903"], ["081200000905"], ["081200000906"], ["081200000999"]])(
      "%s -> 409 { error } with one message",
      async (noHp) => {
        const res = await klaim({ noHp, password: "password-dummy-1" });
        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: PESAN_KLAIM_409 });
      },
    );

    it("two claims at once -> one 201, one 409", async () => {
      const [a, b] = await Promise.all([
        klaim({ noHp: "081200000901", password: "password-dummy-1" }, IP_A),
        klaim({ noHp: "+6281200000901", password: "password-dummy-2" }, IP_B),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
    });

    it("shares the 'daftar' rate limit with POST /api/daftar (5 per IP per hour)", async () => {
      for (let i = 0; i < 4; i++) await kirim("/api/daftar", { noHp: "abc" });
      expect((await klaim({ noHp: "081200000999", password: "password-dummy-1" })).status).toBe(409);
      const res = await klaim({ noHp: "081200000901", password: "password-dummy-1" });
      expect(res.status).toBe(429);
      expect(res.headers["retry-after"]).toBeTruthy();
      expect(db.users.some((u) => u.playerId === 1)).toBe(false);
    });
  });

  describe("login and token of a claim account (K3)", () => {
    beforeEach(async () => {
      expect((await klaim({ noHp: "081200000901", password: "password-dummy-1" })).status).toBe(201);
    });
    const idKlaim = () => db.users.find((u) => u.playerId === 1).id;

    it("right password before approval -> 403 { success: false, error, code }, no token", async () => {
      const res = await login("081200000901", "password-dummy-1");
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ success: false, error: PESAN_MENUNGGU, code: KODE_MENUNGGU });
    });

    it("wrong password -> the same answer as any wrong login", async () => {
      const salah = await login("081200000901", "password-salah-1");
      const tidakAda = await login("081200000998", "password-salah-1");
      expect(salah.status).toBe(200);
      expect(salah.body).toEqual({ success: false });
      expect(tidakAda.body).toEqual(salah.body);
    });

    it("a token of the waiting claim is refused (401 with code), also on member pages", async () => {
      const t = token(idKlaim(), "081200000901");
      for (const path of ["/api/me", "/api/me/profile", "/api/players"]) {
        const res = await auth(request(app).get(path), t);
        expect(res.status, path).toBe(401);
        expect(res.body, path).toEqual({ error: PESAN_MENUNGGU, code: KODE_MENUNGGU });
      }
    });

    it("after admin approval -> login 200 with token; the token works", async () => {
      const s = await auth(request(app).post(`/api/users/${idKlaim()}/setujui`), ADMIN());
      expect(s.status).toBe(200);
      const res = await login("081200000901", "password-dummy-1");
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ success: true, user: { playerId: 1, terverifikasi: true } });
      expect(res.body.user).not.toHaveProperty("klaimPemain");
      const me = await auth(request(app).get("/api/me/profile"), res.body.token);
      expect(me.status).toBe(200);
      expect(me.body).toMatchObject({ data: { id: 1 }, belumAdaPemain: false });
    });

    it("number changed after the claim: GET /api/users flags it, setujui -> 409 { error } (K10)", async () => {
      const sebelum = await auth(request(app).get("/api/users"), ADMIN());
      expect(sebelum.status).toBe(200);
      expect(sebelum.body.data.find((u) => u.id === idKlaim())).toMatchObject({ klaimPemain: true, klaimNomorBerbeda: false });
      db.players.find((p) => p.id === 1).noHp = "081200000996";
      const daftar = await auth(request(app).get("/api/users"), ADMIN());
      expect(daftar.body.data.find((u) => u.id === idKlaim())).toMatchObject({ klaimNomorBerbeda: true, player: { noHp: "081200000996" } });
      const s = await auth(request(app).post(`/api/users/${idKlaim()}/setujui`), ADMIN());
      expect(s.status).toBe(409);
      expect(s.body).toEqual({ error: "No. HP pemain berubah sejak klaim; tolak klaim ini." });
      expect(db.users.find((u) => u.id === idKlaim()).disetujuiPada).toBeNull();
      expect((await login("081200000901", "password-dummy-1")).status).toBe(403);
    });

    it("admin rejects -> account gone, player kept, number claimable again (K4)", async () => {
      const res = await auth(request(app).post(`/api/users/${idKlaim()}/tolak`), ADMIN());
      expect(res.status).toBe(200);
      expect(db.users.some((u) => u.playerId === 1)).toBe(false);
      expect(db.players.find((p) => p.id === 1)).toMatchObject({ nama: "Pemain Dummy Klaim", isActive: true });
      expect((await kirim("/api/daftar/cek-nohp", { noHp: "081200000901" })).body).toEqual({ terdaftar: true, bisaKlaim: true });
    });

    it("admin user list: klaimPemain true and the player's recorded noHp (K5)", async () => {
      const res = await auth(request(app).get("/api/users"), ADMIN());
      expect(res.status).toBe(200);
      const u = res.body.data.find((x) => x.playerId === 1);
      expect(u).toMatchObject({ klaimPemain: true, status: "unverified", daftarMandiri: true, player: { id: 1, nama: "Pemain Dummy Klaim", noHp: "+6281200000901" } });
      expect(res.body.data.find((x) => x.id === 5).klaimPemain).toBe(false);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);
    });

    it("the claimed player stays visible to members while waiting (K7)", async () => {
      const list = await auth(request(app).get("/api/players"), MEMBER());
      expect(list.status).toBe(200);
      expect(list.body.data.map((p) => p.id)).toContain(1);
      const detail = await auth(request(app).get("/api/players/1"), MEMBER());
      expect(detail.status).toBe(200);
      expect(detail.body.data.id).toBe(1);

      db.hasilGroupBy = { pointTransaction: [{ playerId: 1, _sum: { poin: 7 } }], eventParticipant: [] };
      const lb = await auth(request(app).get("/api/points/leaderboard"), MEMBER());
      expect(lb.status).toBe(200);
      expect(JSON.stringify(lb.body)).toContain("Pemain Dummy Klaim");
    });
  });

  describe("POST /api/me/pemain and belumAdaPemain (D6)", () => {
    const BODY = { nama: "Pemain Dummy Lengkap", posisiDefault: "DEF" };

    it("GET /api/me/profile: belumAdaPemain true without a player, false with one", async () => {
      const tanpa = await auth(request(app).get("/api/me/profile"), token(30, "081200000930"));
      expect(tanpa.status).toBe(200);
      expect(tanpa.body).toEqual({ data: null, belumAdaPemain: true });
      const dengan = await auth(request(app).get("/api/me/profile"), MEMBER());
      expect(dengan.body.belumAdaPemain).toBe(false);
      expect(dengan.body.data).toMatchObject({ id: 5 });
    });

    it("creates the player (noHp from the username, skillPot 1, active) and links it; 201 { data: profile }", async () => {
      const res = await auth(request(app).post("/api/me/pemain"), token(30, "081200000930")).send({ ...BODY, email: "Dummy@Contoh.test" });
      expect(res.status).toBe(201);
      const u = db.users.find((x) => x.id === 30);
      expect(Number.isInteger(u.playerId)).toBe(true);
      const p = db.players.find((x) => x.id === u.playerId);
      expect(p).toMatchObject({ nama: "Pemain Dummy Lengkap", posisiDefault: "DEF", noHp: "081200000930", skillPot: 1, isActive: true, email: "dummy@contoh.test" });
      expect(p.tglBergabung).toBeInstanceOf(Date);
      expect(res.body.data).toMatchObject({ id: p.id, nama: "Pemain Dummy Lengkap", noHp: "081200000930" });
      // second time -> 409 (already has a player)
      const lagi = await auth(request(app).post("/api/me/pemain"), token(30, "081200000930")).send(BODY);
      expect(lagi.status).toBe(409);
      expect(lagi.body).toEqual({ error: memberService.PESAN_PEMAIN_BARU.SUDAH_ADA });
    });

    it("username that is not a phone number -> player with noHp null", async () => {
      const res = await auth(request(app).post("/api/me/pemain"), token(31, "eo_tanpa_pemain", "eo")).send(BODY);
      expect(res.status).toBe(201);
      const p = db.players.find((x) => x.id === db.users.find((u) => u.id === 31).playerId);
      expect(p.noHp).toBeNull();
    });

    it.each([
      [{ ...BODY, noHp: "081200000977" }],
      [{ ...BODY, skillPot: 5 }],
      [{ ...BODY, isActive: false }],
      [{ ...BODY, playerId: 1 }],
      [{ nama: "Pemain Dummy" }],
    ])("body %j -> 400, nothing written", async (body) => {
      const res = await auth(request(app).post("/api/me/pemain"), token(30, "081200000930")).send(body);
      expect(res.status).toBe(400);
      expect(Object.keys(res.body)).toEqual(["error"]);
      expect(fake.player.create).not.toHaveBeenCalled();
      expect(db.users.find((u) => u.id === 30).playerId).toBeNull();
    });

    it("account that already has a player -> 409", async () => {
      const res = await auth(request(app).post("/api/me/pemain"), MEMBER()).send(BODY);
      expect(res.status).toBe(409);
      expect(fake.player.create).not.toHaveBeenCalled();
    });

    it("Unverified account -> 409", async () => {
      const res = await auth(request(app).post("/api/me/pemain"), token(32, "081200000932")).send(BODY);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: memberService.PESAN_PEMAIN_BARU.BELUM_DIVERIFIKASI });
      expect(fake.player.create).not.toHaveBeenCalled();
    });

    it("number of the username belongs to another player (any form) -> 409, nothing written", async () => {
      const res = await auth(request(app).post("/api/me/pemain"), token(33, "081200000902")).send(BODY);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: memberService.PESAN_PEMAIN_BARU.NOMOR_DIPAKAI });
      expect(fake.player.create).not.toHaveBeenCalled();
      expect(db.users.find((u) => u.id === 33).playerId).toBeNull();
    });

    it("unique violation on players.no_hp (parallel insert) -> 409, account not linked", async () => {
      db.gagalBerikutnya.player = p2002(["no_hp"]);
      const res = await auth(request(app).post("/api/me/pemain"), token(30, "081200000930")).send(BODY);
      expect(res.status).toBe(409);
      expect(db.users.find((u) => u.id === 30).playerId).toBeNull();
    });

    it("parallel link won (updateMany count 0) -> 409 and the new player is rolled back", async () => {
      const jumlah = db.players.length;
      fake.user.updateMany.mockImplementationOnce(async () => ({ count: 0 }));
      const res = await auth(request(app).post("/api/me/pemain"), token(30, "081200000930")).send(BODY);
      expect(res.status).toBe(409);
      expect(db.players.length).toBe(jumlah);
    });

    it("no token -> 401", async () => {
      const res = await request(app).post("/api/me/pemain").send(BODY);
      expect(res.status).toBe(401);
    });
  });
});
