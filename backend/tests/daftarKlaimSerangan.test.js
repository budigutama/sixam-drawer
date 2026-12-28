/**
 * T6 (penguji): tes serangan untuk klaim pemain dan lengkapi data pemain
 * (docs/rencana/2026-12-28-daftar-klaim-nohp.md, bagian 4a K1-K9 dan D6).
 * Melengkapi tests/daftarKlaim.test.js (tidak menduplikasi kasus di sana):
 * - kebocoran di respons cek-nohp / klaim / login (sukses, 400, 409, 429);
 * - body berbahaya (kolom terlarang, prototype pollution, tipe salah, sangat panjang);
 * - bentuk nomor setara dan nomor ganda lintas bentuk;
 * - kondisi balapan (klaim vs klaim, klaim vs admin, perubahan sebelum transaksi);
 * - setelah klaim: semua endpoint ditolak, lupa password / reset admin bukan jalan masuk,
 *   setelah disetujui tidak ada hak tambahan, tolak tidak menyentuh data pemain;
 * - akses GET /api/users (player.noHp) dan POST /api/me/pemain.
 * Tanpa database dan jaringan. Data dummy saja (nomor 0812000008xx, IP rentang dokumentasi).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const daftarService = require("../services/daftarService");
const lupaPasswordService = require("../services/lupaPasswordService");
const nomorHp = require("../services/nomorHp");

const TEST_SECRET = "dummy-jwt-secret-for-klaim-serangan";
const PASSWORD = "password-dummy-123";
const HASH = bcrypt.hashSync(PASSWORD, 4);
const IP_A = "192.0.2.61";
const IP_B = "198.51.100.62";
const IP_C = "203.0.113.63";
const PESAN_409 = daftarService.PESAN.TIDAK_BISA_KLAIM;
const PESAN_400_KOLOM = daftarService.PESAN.KLAIM_KOLOM_TERLARANG;
const PESAN_MENUNGGU = "Akun Anda menunggu persetujuan admin.";
const KODE_MENUNGGU = "KLAIM_MENUNGGU_PERSETUJUAN";

// Kata yang tidak boleh muncul di respons publik (data pemain / akun orang lain).
const POLA_BOCOR = /Pemain Dummy|nama|email|poin|playerId|"id"|isActive|skillPot|passwordHash|tokenVersion|admin_dummy|member_berakun|\+62/i;

// ---------------------------------------------------------------------------
// Fake Prisma di memori (players, users, rate limit), semua panggilan dicatat
// ---------------------------------------------------------------------------
function p2002(target) {
  return Object.assign(new Error("Unique constraint failed"), { code: "P2002", meta: { target } });
}

const cocok = (nilai, syarat) => {
  if (syarat && typeof syarat === "object" && !(syarat instanceof Date)) {
    if (Array.isArray(syarat.in)) return syarat.in.includes(nilai);
    if ("not" in syarat) return !cocok(nilai, syarat.not);
    if ("lt" in syarat) return nilai < syarat.lt;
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

const terapkan = (row, data) => {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && !(v instanceof Date) && "increment" in v) row[k] = (row[k] || 0) + v.increment;
    else row[k] = v;
  }
};

function buatDb() {
  const db = {
    jam: Date.UTC(2026, 11, 28, 3, 0, 0),
    players: [],
    users: [],
    limiter: new Map(),
    raw: [],
    panggilan: [], // [model, method, args] for every model other than player/user
    jumlahRelasi: {},
    hasilGroupBy: {},
    permintaan: [], // permintaan_reset_password rows
    saatKunciKlaim: null,
    antreanTx: Promise.resolve(),
  };
  const relasiPlayer = { user: (p) => db.users.find((u) => u.playerId === p.id) || null };
  const relasiUser = { player: (u) => db.players.find((p) => p.id === u.playerId) || null };

  const proyeksi = (row, select, relasi = {}) => {
    if (!row) return null;
    if (!select) return { ...row };
    const out = {};
    for (const [k, v] of Object.entries(select)) {
      if (k === "_count") out[k] = { permintaanResetPassword: 0 };
      else if (relasi[k]) out[k] = proyeksi(relasi[k](row), v && v.select);
      else if (v) out[k] = row[k] === undefined ? null : row[k];
    }
    return out;
  };

  const player = {
    findFirst: vi.fn(async ({ where, select }) => proyeksi(db.players.find((p) => cocokWhere(p, where, relasiPlayer)), select)),
    findUnique: vi.fn(async ({ where, select, include }) => {
      // Like Prisma: a unique lookup by id needs a value (null/undefined -> validation error).
      if ("id" in where && (where.id === null || where.id === undefined)) throw new Error("fake: findUnique id kosong");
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
      if (data.noHp && db.players.some((p) => p.noHp === data.noHp)) throw p2002(["no_hp"]);
      const row = { id: db.players.length + 700, ...data };
      db.players.push(row);
      return proyeksi(row, select);
    }),
    update: vi.fn(async ({ where, data, select }) => {
      const row = db.players.find((p) => p.id === where.id);
      if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
      terapkan(row, data);
      return proyeksi(row, select);
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      let count = 0;
      for (const row of db.players) if (cocokWhere(row, where)) (terapkan(row, data), count++);
      return { count };
    }),
    delete: vi.fn(async () => {
      throw new Error("fake: player.delete not expected");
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
    findFirst: vi.fn(async ({ where, select }) => proyeksi(db.users.find((u) => cocokWhere(u, where, relasiUser)), select, relasiUser)),
    findMany: vi.fn(async ({ where, select, take } = {}) => {
      const rows = db.users.filter((u) => cocokWhere(u, where, relasiUser)).map((u) => proyeksi(u, select, relasiUser));
      return Number.isInteger(take) ? rows.slice(0, take) : rows;
    }),
    count: vi.fn(async ({ where } = {}) => db.users.filter((u) => cocokWhere(u, where, relasiUser)).length),
    create: vi.fn(async ({ data, select }) => {
      if (db.users.some((u) => u.username === data.username)) throw p2002(["username"]);
      if (data.playerId != null && db.users.some((u) => u.playerId === data.playerId)) throw p2002(["player_id"]);
      const row = {
        id: db.users.length + 700,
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
      terapkan(row, data);
      return proyeksi(row, select);
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      let count = 0;
      for (const row of db.users) if (cocokWhere(row, where)) (terapkan(row, data), count++);
      return { count };
    }),
    deleteMany: vi.fn(async ({ where }) => {
      const sisa = db.users.filter((u) => !cocokWhere(u, where));
      const count = db.users.length - sisa.length;
      db.users.splice(0, db.users.length, ...sisa);
      return { count };
    }),
  };

  // permintaan_reset_password: enough for lupaPasswordService.ajukan / setujui.
  const permintaanResetPassword = {
    createMany: vi.fn(async ({ data }) => {
      let count = 0;
      for (const d of data) {
        if (db.permintaan.some((r) => r.kunciMenunggu === d.kunciMenunggu && r.kunciMenunggu !== null)) continue;
        db.permintaan.push({ id: db.permintaan.length + 1, status: "menunggu", ...d });
        count++;
      }
      return { count };
    }),
    update: vi.fn(async ({ where, data }) => {
      const r = db.permintaan.find((x) => x.id === where.id);
      Object.assign(r, data);
      return { id: r.id };
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      let count = 0;
      for (const r of db.permintaan) if (cocokWhere(r, where)) (Object.assign(r, data), count++);
      return { count };
    }),
    deleteMany: vi.fn(async () => ({ count: 0 })),
    // Enough for lupaPasswordService.daftarMenunggu (GET /api/permintaan-reset-password, K12):
    // where { status }, select { id, dibuatPada, user: { select: {..., player: { select }} } }.
    findMany: vi.fn(async ({ where, select } = {}) =>
      db.permintaan
        .filter((r) => cocokWhere(r, where || {}))
        .map((r) => {
          if (!select) return { ...r };
          const out = {};
          for (const [k, v] of Object.entries(select)) {
            if (k !== "user") {
              if (v) out[k] = r[k] === undefined ? null : r[k];
              continue;
            }
            const u = db.users.find((x) => x.id === r.userId) || null;
            out.user = u && proyeksi(u, v.select, relasiUser);
            if (out.user && v.select.player) {
              out.user.player = proyeksi(relasiUser.player(u), v.select.player.select);
            }
          }
          return out;
        }),
    ),
    count: vi.fn(async () => 0),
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
        if (prop === "permintaanResetPassword") return permintaanResetPassword;
        if (prop === "$transaction") {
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
            if (/lupa_password:kunci/.test(query.sql)) {
              const r = db.permintaan.find((x) => x.id === query.values[0]);
              return r ? [{ id: r.id, userId: r.userId, status: r.status }] : [];
            }
            if (/daftar:klaim_kunci_pemain/.test(query.sql) && db.saatKunciKlaim) {
              const f = db.saatKunciKlaim;
              db.saatKunciKlaim = null;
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
                  db.panggilan.push([prop, method, args]);
                  if (method === "groupBy") return db.hasilGroupBy[prop] || [];
                  if (method === "findMany") return [];
                  if (method === "count") return db.jumlahRelasi[prop] || 0;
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

const baris = (id, username, extra = {}) => ({
  id,
  username,
  role: "user",
  isActive: true,
  passwordHash: HASH,
  playerId: null,
  mustChangePassword: false,
  tokenVersion: 0,
  daftarMandiri: false,
  disetujuiPada: null,
  klaimPemain: false,
  passwordSementaraSampai: null,
  ...extra,
});

function isiData(db) {
  db.players.push(
    { id: 1, nama: "Pemain Dummy Klaim", noHp: "081200000801", isActive: true, email: "pemain1@contoh.test", skillPot: 3 },
    { id: 2, nama: "Pemain Dummy Nonaktif", noHp: "081200000802", isActive: false },
    { id: 3, nama: "Pemain Dummy Berakun", noHp: "081200000803", isActive: true },
    { id: 4, nama: "Pemain Dummy Ganda Aktif", noHp: "081200000804", isActive: true }, // + inactive twin below
    { id: 5, nama: "Pemain Dummy Ganda Nonaktif", noHp: "+6281200000804", isActive: false },
    { id: 6, nama: "Pemain Dummy Username 62", noHp: "081200000806", isActive: true }, // username "62..." exists
    { id: 7, nama: "Pemain Dummy Bentuk 6208", noHp: "+62081200000807", isActive: true }, // claimable, odd form
    { id: 8, nama: "Pemain Dummy Username 6208", noHp: "081200000808", isActive: true }, // username "+6208..." exists
    { id: 9, nama: "Pemain Dummy Kedua", noHp: "081200000809", isActive: true }, // second claimable player
  );
  db.users.push(
    baris(1, "admin_dummy", { role: "admin" }),
    baris(3, "member_berakun", { playerId: 3 }),
    baris(6, "6281200000806", { role: "user" }),
    baris(8, "+62081200000808", { role: "keuangan" }),
    baris(10, "eo_dummy", { role: "eo" }),
    baris(11, "keuangan_dummy", { role: "keuangan" }),
    baris(12, "pengurus_dummy", { role: "pengurus" }),
    baris(13, "081200000813"), // member account without player (D6)
  );
}

// ---------------------------------------------------------------------------
// Pure: bentuk nomor
// ---------------------------------------------------------------------------
describe("nomorHp: bentuk setara dan masukan aneh", () => {
  it.each([
    ["081200000801"],
    ["6281200000801"],
    ["+6281200000801"],
    [" 0812 0000 0801 "],
    ["0812-0000-0801"],
    ["+62 812-0000-0801"],
    ["0812\u00a00000\u00a00801"], // NBSP is \s
  ])("%j -> kanonik 081200000801", (n) => {
    expect(nomorHp.normalisasiNoHp(n)).toBe("081200000801");
  });

  it.each([
    ["+62 0812 0000 0801"], // +62 followed by 08 typed: not a valid form when typed
    ["62081200000801"], // 6208 without +
    ["0812.0000.0801"],
    ["0812/0000/0801"],
    ["0812\u200b00000801"], // zero-width space
    ["\uff10\uff18\uff11\uff12\uff10\uff10\uff10\uff10\uff10\uff18\uff10\uff11"], // full-width digits
    ["\u0660\u0668\u0661\u0662\u0660\u0660\u0660\u0660\u0660\u0668\u0660\u0661"], // Arabic-Indic digits
    ["0812000008011234567"], // too long for ^08\d{8,12}$
    ["0812345"],
    ["0".repeat(33)],
    ["081200000801" + " ".repeat(30)], // > 32 chars before trimming
  ])("%j -> null", (n) => {
    expect(nomorHp.normalisasiNoHp(n)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Service: perubahan admin di antara cek awal dan transaksi
// ---------------------------------------------------------------------------
describe("daftarService.klaim: perubahan admin di antara cek awal dan transaksi", () => {
  let prisma;
  let db;
  const BODY = { noHp: "081200000801", password: "password-dummy-1" };
  // The hash runs between the pre-check (outside) and the transaction.
  const hasherDengan = (aksi) => ({
    hash: async (p) => {
      aksi();
      return `hash:${p}`;
    },
  });

  beforeEach(() => {
    prisma = buatDb();
    db = prisma.__db;
    isiData(db);
  });

  it.each([
    ["pemain dinonaktifkan", (d) => (d.players.find((p) => p.id === 1).isActive = false)],
    ["noHp pemain diubah", (d) => (d.players.find((p) => p.id === 1).noHp = "081200000899")],
    ["admin membuatkan akun (username lain)", (d) => d.users.push(baris(50, "akun_admin_dummy", { playerId: 1 }))],
    ["admin membuat user ber-username nomor (bentuk lain)", (d) => d.users.push(baris(51, "+6281200000801"))],
    ["nomor yang sama disimpan admin di pemain lain (bentuk lain)", (d) =>
      d.players.push({ id: 60, nama: "Pemain Dummy Kembar", noHp: "6281200000801", isActive: true })],
    ["pemain dihapus", (d) => d.players.splice(d.players.findIndex((p) => p.id === 1), 1)],
  ])("%s -> 409 pesan sama, tidak ada akun klaim", async (_n, ubah) => {
    await expect(daftarService.klaim(BODY, { prisma, bcrypt: hasherDengan(() => ubah(db)) })).rejects.toMatchObject({
      status: 409,
      message: PESAN_409,
    });
    expect(db.users.some((u) => u.klaimPemain === true)).toBe(false);
  });

  it("noHp diubah ke nomor lain lalu klaim nomor baru: tetap tertaut ke pemain yang sama (bukan pemain lain)", async () => {
    db.players.find((p) => p.id === 1).noHp = "081200000898";
    await daftarService.klaim({ noHp: "081200000898", password: "password-dummy-1" }, { prisma, bcrypt: hasherDengan(() => {}) });
    expect(db.users.find((u) => u.klaimPemain)).toMatchObject({ playerId: 1, username: "081200000898" });
  });

  it("re-check setelah kunci menemukan pemain LAIN untuk nomor itu -> 409 (bukan menautkan pemain lain)", async () => {
    db.saatKunciKlaim = () => {
      // admin moved the number from player 1 to player 9 between the two reads
      db.players.find((p) => p.id === 1).noHp = "081200000897";
      db.players.find((p) => p.id === 9).noHp = "081200000801";
    };
    await expect(daftarService.klaim(BODY, { prisma, bcrypt: hasherDengan(() => {}) })).rejects.toMatchObject({ status: 409 });
    expect(db.users.some((u) => u.klaimPemain === true)).toBe(false);
  });

  it("klaim tidak pernah menulis ke pemain atau tabel lain", async () => {
    await daftarService.klaim(BODY, { prisma, bcrypt: hasherDengan(() => {}) });
    for (const m of ["create", "update", "updateMany", "deleteMany", "delete"]) expect(prisma.player[m]).not.toHaveBeenCalled();
    expect(db.panggilan.filter(([, method]) => !/^find|count$/.test(method))).toEqual([]);
  });

  it("bcrypt tidak dipanggil untuk body tidak valid atau nomor yang tidak bisa diklaim (tanpa kerja mahal)", async () => {
    const hash = vi.fn(async () => "h");
    for (const body of [{ noHp: "081200000899", password: "password-dummy-1" }, { noHp: "x", password: "password-dummy-1" }]) {
      await expect(daftarService.klaim(body, { prisma, bcrypt: { hash } })).rejects.toBeTruthy();
    }
    expect(hash).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
describe("HTTP serangan klaim", () => {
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
    db.panggilan.length = 0;
    db.permintaan.length = 0;
    db.jumlahRelasi = {};
    db.hasilGroupBy = {};
    db.saatKunciKlaim = null;
    for (const m of Object.values(fake.player)) m.mockClear();
    for (const m of Object.values(fake.user)) m.mockClear();
    isiData(db);
  });

  const token = (id, username, role = "user", tv = 0) =>
    jwt.sign({ sub: String(id), username, role, tv }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
  const ADMIN = () => token(1, "admin_dummy", "admin");
  const auth = (r, t) => r.set("Authorization", `Bearer ${t}`);
  const kirim = (path, body, ip = IP_A) => request(app).post(path).set("x-vercel-forwarded-for", ip).send(body);
  const kirimMentah = (path, json, ip = IP_A) =>
    request(app).post(path).set("x-vercel-forwarded-for", ip).set("Content-Type", "application/json").send(json);
  const klaim = (body, ip) => kirim("/api/daftar/klaim", body, ip);
  const cek = (noHp, ip) => kirim("/api/daftar/cek-nohp", { noHp }, ip);
  const login = (username, password, ip = IP_C) => kirim("/api/login", { username, password }, ip);
  const akunKlaim = (playerId = 1) => db.users.find((u) => u.playerId === playerId && u.klaimPemain === true);
  const jumlahAkun = () => db.users.length;
  let ipBerikut = 0;
  // Fresh IP per request where the 'daftar' limit (5/h) would get in the way.
  const ipBaru = () => `192.0.2.${100 + (ipBerikut++ % 150)}`;

  // ---------------------------------------------------------------------
  describe("kebocoran di respons publik", () => {
    it.each([
      ["081200000801", true, true],
      ["081200000802", true, false],
      ["081200000803", true, false],
      ["081200000804", true, false],
      ["081200000806", true, false],
      ["081200000807", true, true],
      ["081200000808", true, false],
      ["081200000813", true, false],
      ["081200000899", false, false],
    ])("cek-nohp %s: hanya { terdaftar: %s, bisaKlaim: %s }, header tanpa data", async (noHp, terdaftar, bisaKlaim) => {
      const res = await cek(noHp, ipBaru());
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ terdaftar, bisaKlaim });
      expect(res.text).not.toMatch(POLA_BOCOR);
      expect(JSON.stringify(res.headers)).not.toMatch(/Pemain Dummy|081200000/);
    });

    it("cek-nohp tidak menulis apa pun (selain rate limit)", async () => {
      await cek("081200000801");
      expect(fake.user.create).not.toHaveBeenCalled();
      expect(fake.player.update).not.toHaveBeenCalled();
      expect(db.panggilan.filter(([, m]) => !/^find|count$/.test(m))).toEqual([]);
    });

    it("400 cek-nohp dan klaim: satu pesan tetap, tidak menggemakan masukan", async () => {
      const masukan = ["<script>alert(1)</script>", "Pemain Dummy Klaim", "0812abc", "x".repeat(31)];
      const bodies = [];
      for (const m of masukan) {
        const a = await cek(m, ipBaru());
        expect(a.status).toBe(400);
        expect(a.body).toEqual({ error: nomorHp.PESAN_TIDAK_VALID });
        const b = await klaim({ noHp: m, password: "password-dummy-1" }, ipBaru());
        expect(b.status).toBe(400);
        bodies.push(b.text);
      }
      expect(new Set(bodies).size).toBe(1);
      expect(bodies[0]).not.toMatch(/script|Pemain|abc/);
    });

    it("409 klaim: status, body, dan header sama untuk semua alasan penolakan", async () => {
      const kasus = [
        "081200000899", // unknown
        "081200000802", // inactive player
        "081200000803", // player has account
        "081200000804", // stored twice (one inactive)
        "081200000806", // username 62... exists
        "081200000808", // username +6208... exists (staff)
        "081200000813", // account without player
      ];
      const hasil = [];
      for (const noHp of kasus) hasil.push(await klaim({ noHp, password: "password-dummy-1" }, ipBaru()));
      // already claimed
      expect((await klaim({ noHp: "081200000809", password: "password-dummy-1" }, ipBaru())).status).toBe(201);
      hasil.push(await klaim({ noHp: "081200000809", password: "password-dummy-2" }, ipBaru()));
      // lost the race after the lock
      db.saatKunciKlaim = () => db.users.push(baris(70, "akun_balapan_dummy", { playerId: 1 }));
      hasil.push(await klaim({ noHp: "081200000801", password: "password-dummy-1" }, ipBaru()));

      for (const r of hasil) {
        expect(r.status).toBe(409);
        expect(r.body).toEqual({ error: PESAN_409 });
        expect(r.headers["content-type"]).toBe(hasil[0].headers["content-type"]);
        expect(r.headers["content-length"]).toBe(hasil[0].headers["content-length"]);
        expect(r.headers["retry-after"]).toBeUndefined();
        expect(r.text).not.toMatch(POLA_BOCOR);
      }
    });

    it("201 klaim: hanya username kanonik milik pengaju, tanpa nama/id/email/poin pemain", async () => {
      const res = await klaim({ noHp: "+62 812-0000-0807", password: "password-dummy-1" });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: { username: "081200000807", terverifikasi: false, menungguPersetujuan: true } });
      expect(res.text).not.toMatch(POLA_BOCOR);
      // the player's stored odd form is not echoed
      expect(res.text).not.toContain("+62081200000807");
    });

    it("429 cek-nohp dan klaim: hanya { error, retryAfter }, tanpa memproses nomor", async () => {
      for (let i = 0; i < 20; i++) await cek("081200000899", IP_B);
      const a = await cek("081200000801", IP_B);
      expect(a.status).toBe(429);
      expect(Object.keys(a.body).sort()).toEqual(["error", "retryAfter"]);
      expect(a.text).not.toMatch(POLA_BOCOR);

      for (let i = 0; i < 5; i++) await klaim({ noHp: "081200000899", password: "password-dummy-1" }, IP_B);
      const panggilanSebelum = fake.player.findMany.mock.calls.length;
      const b = await klaim({ noHp: "081200000801", password: "password-dummy-1" }, IP_B);
      expect(b.status).toBe(429);
      expect(Object.keys(b.body).sort()).toEqual(["error", "retryAfter"]);
      expect(fake.player.findMany.mock.calls.length).toBe(panggilanSebelum);
      expect(akunKlaim()).toBeUndefined();
    });

    it("rate limit klaim per IP: IP lain tidak ikut terkunci, IP terkunci tidak bisa membuat akun klaim", async () => {
      for (let i = 0; i < 5; i++) await klaim({ noHp: "081200000899", password: "password-dummy-1" }, IP_B);
      expect((await klaim({ noHp: "081200000801", password: "password-dummy-1" }, IP_B)).status).toBe(429);
      expect((await klaim({ noHp: "081200000801", password: "password-dummy-1" }, IP_C)).status).toBe(201);
    });

    it("login akun klaim: password salah, akun tak dikenal, dan akun klaim nonaktif (password benar) identik", async () => {
      expect((await klaim({ noHp: "081200000801", password: "password-dummy-1" })).status).toBe(201);
      expect((await klaim({ noHp: "081200000809", password: "password-dummy-9" }, IP_B)).status).toBe(201);
      akunKlaim(9).isActive = false;
      const salah = await login("081200000801", "password-salah-1");
      const tidakAda = await login("081200000898", "password-salah-1");
      const nonaktif = await login("081200000809", "password-dummy-9");
      const kosong = await login("081200000801", "");
      for (const r of [salah, tidakAda, nonaktif, kosong]) {
        expect(r.status).toBe(200);
        expect(r.body).toEqual({ success: false });
        expect(r.headers["content-length"]).toBe(salah.headers["content-length"]);
      }
    });

    it("login akun klaim dengan bentuk nomor lain (+62/62): gagal seperti akun tak dikenal, bukan 403", async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" });
      for (const u of ["+6281200000801", "6281200000801"]) {
        const r = await login(u, "password-dummy-1");
        expect(r.status).toBe(200);
        expect(r.body).toEqual({ success: false });
      }
    });

    it("login 403 klaim tidak memuat token, user, nama, atau playerId", async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" });
      const r = await login("081200000801", "password-dummy-1");
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ success: false, error: PESAN_MENUNGGU, code: KODE_MENUNGGU });
      expect(r.text).not.toMatch(/token|Pemain|playerId/);
      expect(akunKlaim().lastLogin).toBeNull();
    });
  });

  // ---------------------------------------------------------------------
  describe("body berbahaya di POST /api/daftar/klaim", () => {
    const DASAR = { noHp: "081200000801", password: "password-dummy-1" };

    it.each([
      ["playerId", 3],
      ["role", "admin"],
      ["username", "admin_dummy"],
      ["isActive", false],
      ["klaimPemain", false],
      ["disetujuiPada", "2026-12-28T00:00:00Z"],
      ["daftarMandiri", false],
      ["skillPot", 5],
      ["nama", "Penyerang Dummy"],
      ["email", "penyerang@contoh.test"],
      ["mustChangePassword", true],
      ["tokenVersion", 99],
      ["NOHP", "081200000809"],
    ])("kolom %s -> 400 pesan tetap, tidak ada akun", async (kolom, nilai) => {
      const res = await klaim({ ...DASAR, [kolom]: nilai }, ipBaru());
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: PESAN_400_KOLOM });
      expect(akunKlaim()).toBeUndefined();
    });

    it("kolom noHp ganda di JSON: nilai terakhir dipakai, tetap satu nomor (tidak bisa dua pemain)", async () => {
      const res = await kirimMentah("/api/daftar/klaim", '{"noHp":"081200000801","noHp":"081200000809","password":"password-dummy-1"}');
      expect(res.status).toBe(201);
      expect(db.users.filter((u) => u.klaimPemain)).toHaveLength(1);
      expect(akunKlaim(9)).toBeTruthy();
      expect(akunKlaim(1)).toBeUndefined();
    });

    it.each([
      ['{"noHp":"081200000801","password":"password-dummy-1","__proto__":{"role":"admin","klaimPemain":false}}'],
      ['{"noHp":"081200000801","password":"password-dummy-1","constructor":{"prototype":{"role":"admin"}}}'],
      ['{"__proto__":{"noHp":"081200000801","password":"password-dummy-1"}}'],
    ])("prototype pollution %s -> 400, Object.prototype bersih", async (json) => {
      const res = await kirimMentah("/api/daftar/klaim", json, ipBaru());
      expect(res.status).toBe(400);
      expect({}.role).toBeUndefined();
      expect({}.klaimPemain).toBeUndefined();
      expect({}.noHp).toBeUndefined();
      expect(akunKlaim()).toBeUndefined();
    });

    it.each([
      [{ noHp: 81200000801, password: "password-dummy-1" }],
      [{ noHp: ["081200000801"], password: "password-dummy-1" }],
      [{ noHp: { in: ["081200000801"] }, password: "password-dummy-1" }],
      [{ noHp: null, password: "password-dummy-1" }],
      [{ noHp: true, password: "password-dummy-1" }],
      [{ noHp: "081200000801", password: 12345678 }],
      [{ noHp: "081200000801", password: ["password-dummy-1"] }],
      [{ noHp: "081200000801", password: { length: 10 } }],
      [{ noHp: "081200000801", password: null }],
      [{ noHp: "081200000801", password: "1234567" }],
      [{ noHp: "081200000801", password: "\u{1F600}".repeat(19) }], // 76 bytes > 72
      [{ noHp: "0".repeat(10000), password: "password-dummy-1" }],
      [{ noHp: "081200000801", password: "p".repeat(50000) }],
      [{}],
      [[{ noHp: "081200000801", password: "password-dummy-1" }]],
    ])("tipe/panjang salah %# -> 400, tidak ada akun", async (body) => {
      const res = await klaim(body, ipBaru());
      expect(res.status).toBe(400);
      expect(Object.keys(res.body)).toEqual(["error"]);
      expect(akunKlaim()).toBeUndefined();
    });

    it("password tepat 72 byte diterima", async () => {
      const res = await klaim({ noHp: "081200000801", password: "p".repeat(72) });
      expect(res.status).toBe(201);
    });

    it("body JSON rusak / terlalu besar / bukan JSON: tanpa stack, tanpa akun", async () => {
      const rusak = await kirimMentah("/api/daftar/klaim", '{"noHp":"0812', ipBaru());
      expect(rusak.status).toBe(400);
      expect(rusak.text).not.toMatch(/at |SyntaxError|node_modules/);
      const besar = await kirimMentah("/api/daftar/klaim", JSON.stringify({ noHp: "081200000801", password: "x".repeat(200000) }), ipBaru());
      expect(besar.status).toBe(413);
      expect(besar.body).toEqual({ error: "Request body too large." });
      const teks = await request(app).post("/api/daftar/klaim").set("x-vercel-forwarded-for", ipBaru()).set("Content-Type", "text/plain").send("noHp=081200000801&password=password-dummy-1");
      expect(teks.status).toBe(400);
      const form = await request(app).post("/api/daftar/klaim").set("x-vercel-forwarded-for", ipBaru()).type("form").send({ noHp: "081200000801", password: "password-dummy-1" });
      expect(form.status).toBe(400);
      expect(akunKlaim()).toBeUndefined();
    });

    it("query string dan header tidak ikut dibaca (playerId/role di query diabaikan)", async () => {
      const res = await request(app)
        .post("/api/daftar/klaim?playerId=3&role=admin&noHp=081200000809")
        .set("x-vercel-forwarded-for", ipBaru())
        .send(DASAR);
      expect(res.status).toBe(201);
      expect(akunKlaim(1)).toMatchObject({ role: "user", playerId: 1, isActive: true, disetujuiPada: null, klaimPemain: true });
      expect(db.users.some((u) => u.playerId === 9)).toBe(false);
    });

    it("token admin di header tidak mengubah hasil klaim (tetap akun member menunggu)", async () => {
      const res = await auth(request(app).post("/api/daftar/klaim").set("x-vercel-forwarded-for", ipBaru()), ADMIN()).send(DASAR);
      expect(res.status).toBe(201);
      expect(akunKlaim()).toMatchObject({ role: "user", disetujuiPada: null, disetujuiOleh: null, daftarMandiri: true });
    });

    it("cek-nohp dengan kolom tambahan atau prototype: hanya noHp yang dibaca, jawaban tetap tiga bentuk", async () => {
      const res = await kirimMentah("/api/daftar/cek-nohp", '{"noHp":"081200000803","playerId":1,"__proto__":{"bisaKlaim":true}}');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ terdaftar: true, bisaKlaim: false });
      const tipe = await kirim("/api/daftar/cek-nohp", { noHp: ["081200000801"] });
      expect(tipe.status).toBe(400);
      const obj = await kirim("/api/daftar/cek-nohp", { noHp: { in: ["081200000801"] } });
      expect(obj.status).toBe(400);
    });
  });

  // ---------------------------------------------------------------------
  describe("bentuk nomor setara dan nomor ganda", () => {
    it.each([["081200000801"], ["6281200000801"], ["+6281200000801"], ["0812 0000 0801"], ["+62-812-0000-0801"]])(
      "cek-nohp %j -> bisa diklaim (bentuk setara)",
      async (n) => {
        expect((await cek(n, ipBaru())).body).toEqual({ terdaftar: true, bisaKlaim: true });
      },
    );

    it("pemain tersimpan sebagai +6208…: bisa diklaim dari 08…, username kanonik 08…", async () => {
      expect((await cek("081200000807")).body).toEqual({ terdaftar: true, bisaKlaim: true });
      expect((await klaim({ noHp: "6281200000807", password: "password-dummy-1" })).status).toBe(201);
      expect(akunKlaim(7).username).toBe("081200000807");
    });

    it("nomor ganda lintas bentuk dengan kembaran NONAKTIF tetap tidak bisa diklaim (kedua pemain)", async () => {
      for (const n of ["081200000804", "+6281200000804", "6281200000804"]) {
        expect((await cek(n, ipBaru())).body).toEqual({ terdaftar: true, bisaKlaim: false });
        expect((await klaim({ noHp: n, password: "password-dummy-1" }, ipBaru())).status).toBe(409);
      }
      expect(db.users.some((u) => u.playerId === 4 || u.playerId === 5)).toBe(false);
    });

    it.each([
      ["6281200000806", "username 62…"],
      ["+62081200000808", "username +6208… (staf keuangan)"],
    ])("user ber-username bentuk lain (%s, %s) memblokir klaim", async (_u, _n) => {
      const noHp = _u === "6281200000806" ? "081200000806" : "081200000808";
      expect((await klaim({ noHp, password: "password-dummy-1" }, ipBaru())).status).toBe(409);
      expect(db.users.filter((u) => u.klaimPemain)).toHaveLength(0);
    });

    it("dua klaim lintas bentuk berurutan untuk pemain sama: kedua 409, password akun pertama tidak berubah", async () => {
      expect((await klaim({ noHp: "081200000801", password: "password-dummy-1" }, ipBaru())).status).toBe(201);
      const hashAwal = akunKlaim().passwordHash;
      for (const n of ["+6281200000801", "6281200000801", "0812-0000-0801"]) {
        const r = await klaim({ noHp: n, password: "password-penyerang-2" }, ipBaru());
        expect(r.status).toBe(409);
        expect(r.body).toEqual({ error: PESAN_409 });
      }
      expect(akunKlaim().passwordHash).toBe(hashAwal);
      expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
    });

    it("POST /api/daftar dengan bentuk lain dari nomor yang bisa diklaim tetap 409 (tidak membuat pemain kembar)", async () => {
      const jumlahPemain = db.players.length;
      for (const n of ["+6281200000801", "6281200000801"]) {
        const r = await kirim("/api/daftar", { noHp: n, nama: "Calon Dummy", posisiDefault: "MID", password: "password-dummy-1" }, ipBaru());
        expect(r.status).toBe(409);
      }
      expect(db.players.length).toBe(jumlahPemain);
    });
  });

  // ---------------------------------------------------------------------
  describe("kondisi balapan", () => {
    it("lima klaim bersamaan (bentuk berbeda, IP berbeda) untuk pemain sama: tepat satu 201", async () => {
      const bentuk = ["081200000801", "+6281200000801", "6281200000801", "0812 0000 0801", "+62-812-0000-0801"];
      const hasil = await Promise.all(bentuk.map((n, i) => klaim({ noHp: n, password: `password-dummy-${i}x` }, ipBaru())));
      expect(hasil.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
      expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
      for (const r of hasil.filter((x) => x.status === 409)) expect(r.body).toEqual({ error: PESAN_409 });
    });

    it("klaim bersamaan dengan admin membuatkan akun (POST /api/players/:id/account): tepat satu akun tertaut", async () => {
      const [k, a] = await Promise.all([
        klaim({ noHp: "081200000801", password: "password-dummy-1" }),
        auth(request(app).post("/api/players/1/account"), ADMIN()).send({ username: "akun_admin_dummy", password: "password-admin-1" }),
      ]);
      const berhasil = [k.status === 201, a.status === 201].filter(Boolean);
      expect(berhasil).toHaveLength(1);
      expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
      if (k.status !== 201) expect(k.body).toEqual({ error: PESAN_409 });
      else expect(a.status).toBe(409);
    });

    it("admin membuatkan akun setelah klaim: 409, akun klaim tetap satu-satunya", async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" });
      const a = await auth(request(app).post("/api/players/1/account"), ADMIN()).send({ username: "akun_admin_dummy", password: "password-admin-1" });
      expect(a.status).toBe(409);
      expect(db.users.filter((u) => u.playerId === 1)).toHaveLength(1);
    });

    it("admin menonaktifkan pemain setelah klaim: akun klaim ikut nonaktif, login tetap gagal tanpa petunjuk", async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" });
      const r = await auth(request(app).put("/api/players/1"), ADMIN()).send({ isActive: false });
      expect(r.status).toBe(200);
      expect(akunKlaim().isActive).toBe(false);
      expect((await login("081200000801", "password-dummy-1")).body).toEqual({ success: false });
    });

    it("admin mengubah noHp pemain setelah klaim: akun klaim tetap menunggu, nomor baru tidak bisa diklaim lagi", async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" });
      const r = await auth(request(app).put("/api/players/1"), ADMIN()).send({ noHp: "081200000896" });
      expect(r.status).toBe(200);
      expect((await cek("081200000896")).body).toEqual({ terdaftar: true, bisaKlaim: false });
      expect((await klaim({ noHp: "081200000896", password: "password-dummy-2" }, IP_B)).status).toBe(409);
      // still waiting: no login, and admin sees both numbers (username vs recorded noHp) to compare
      expect((await login("081200000801", "password-dummy-1")).status).toBe(403);
      const list = await auth(request(app).get("/api/users"), ADMIN());
      expect(list.body.data.find((u) => u.klaimPemain)).toMatchObject({ username: "081200000801", player: { noHp: "081200000896" } });
    });

    it("setujui dan tolak bersamaan untuk akun klaim: tepat satu berhasil, pemain tidak pernah dihapus", async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" });
      const id = akunKlaim().id;
      const [s, t] = await Promise.all([
        auth(request(app).post(`/api/users/${id}/setujui`), ADMIN()),
        auth(request(app).post(`/api/users/${id}/tolak`), ADMIN()),
      ]);
      expect([s.status, t.status].sort()).toEqual([200, 409]);
      expect(db.players.some((p) => p.id === 1)).toBe(true);
      expect(fake.player.deleteMany).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------
  describe("setelah klaim, sebelum disetujui", () => {
    let id;
    let t;
    beforeEach(async () => {
      expect((await klaim({ noHp: "081200000801", password: "password-dummy-1" }, ipBaru())).status).toBe(201);
      id = akunKlaim().id;
      t = token(id, "081200000801");
    });

    it.each([
      ["get", "/api/me"],
      ["post", "/api/me/password", { currentPassword: "password-dummy-1", newPassword: "password-baru-dummy-1" }],
      ["post", "/api/logout"],
      ["get", "/api/me/profile"],
      ["put", "/api/me/profile", { nama: "Penyerang Dummy" }],
      ["post", "/api/me/pemain", { nama: "Penyerang Dummy", posisiDefault: "MID" }],
      ["get", "/api/me/pesanan-merchandise"],
      ["get", "/api/points/leaderboard"],
      ["get", "/api/players/1"],
      ["get", "/api/players-stats"],
      ["get", "/api/events"],
      ["post", "/api/events/1/registration", { posisi: "MID" }],
      ["delete", "/api/events/1/registration"],
      ["get", "/api/events/1/quota"],
      ["post", "/api/events/1/motm/vote", { playerId: 3 }],
      ["post", "/api/merchandise/1/pesanan", { ukuran: "L", jumlah: 1 }],
      ["get", "/api/users"],
      ["post", `/api/users/1/setujui`],
    ])("%s %s -> 401 KLAIM_MENUNGGU_PERSETUJUAN, tidak ada tulisan", async (method, path, body) => {
      const sebelum = JSON.stringify([db.users, db.players]);
      let r = auth(request(app)[method](path), t);
      if (body) r = r.send(body);
      const res = await r;
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: PESAN_MENUNGGU, code: KODE_MENUNGGU });
      expect(JSON.stringify([db.users, db.players])).toBe(sebelum);
    });

    it("POST /api/users/:id/setujui untuk dirinya sendiri dengan token sendiri -> 401, tetap belum disetujui", async () => {
      const res = await auth(request(app).post(`/api/users/${id}/setujui`), t);
      expect(res.status).toBe(401);
      expect(akunKlaim().disetujuiPada).toBeNull();
    });

    it("token klaim dengan role admin palsu di klaim JWT tetap 401 (role dibaca dari DB)", async () => {
      const palsu = token(id, "081200000801", "admin");
      const res = await auth(request(app).get("/api/users"), palsu);
      expect(res.status).toBe(401);
    });

    it("mustChangePassword (setelah reset) tidak membuka /api/me atau /api/me/password untuk akun klaim", async () => {
      akunKlaim().mustChangePassword = true;
      for (const [m, p] of [["get", "/api/me"], ["post", "/api/me/password"], ["post", "/api/logout"]]) {
        const res = await auth(request(app)[m](p), t);
        expect(res.status, p).toBe(401);
        expect(res.body.code).toBe(KODE_MENUNGGU);
      }
    });

    it("lupa password untuk nomor klaim: jawaban sama dengan nomor tak dikenal", async () => {
      const a = await kirim("/api/lupa-password", { noHp: "081200000801" }, ipBaru());
      const b = await kirim("/api/lupa-password", { noHp: "081200000898" }, ipBaru());
      expect(a.status).toBe(200);
      expect(a.body).toEqual(b.body);
      expect(a.text).not.toMatch(POLA_BOCOR);
    });

    it("lupa password disetujui admin untuk akun klaim: password sementara tetap tidak bisa login (403), token 401", async () => {
      await kirim("/api/lupa-password", { noHp: "081200000801" }, ipBaru());
      const permintaan = db.permintaan.find((r) => r.userId === id && r.status === "menunggu");
      expect(permintaan).toBeTruthy(); // the claim account is an active member account
      const hasil = await lupaPasswordService.setujui({ id: 1 }, permintaan.id, {
        prisma: fake,
        bcrypt: { hash: (p) => bcrypt.hash(p, 4) },
        randomInt: () => 4,
      });
      expect(hasil.passwordSementara).toMatch(/^\d{6}$/);
      expect(akunKlaim()).toMatchObject({ disetujuiPada: null, klaimPemain: true, mustChangePassword: true });
      const r = await login("081200000801", hasil.passwordSementara);
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ success: false, error: PESAN_MENUNGGU, code: KODE_MENUNGGU });
      expect(r.body.token).toBeUndefined();
      // the claimant's own password no longer works either
      expect((await login("081200000801", "password-dummy-1")).body).toEqual({ success: false });
      const res = await auth(request(app).get("/api/me"), token(id, "081200000801", "user", akunKlaim().tokenVersion));
      expect(res.status).toBe(401);
    });

    it("reset password oleh admin (diketik / acak) tidak memverifikasi akun klaim", async () => {
      const a = await auth(request(app).post(`/api/users/${id}/reset-password`), ADMIN()).send({ password: "password-admin-reset-1" });
      expect(a.status).toBe(200);
      expect((await login("081200000801", "password-admin-reset-1")).status).toBe(403);
      const b = await auth(request(app).post(`/api/users/${id}/reset-password`), ADMIN()).send({ acak: true });
      expect(b.status).toBe(200);
      expect((await login("081200000801", b.body.data.passwordSementara)).status).toBe(403);
      expect(akunKlaim().disetujuiPada).toBeNull();
    });

    it("admin tidak bisa mengubah role atau melepas/mengganti pemain akun klaim sebelum disetujui (409)", async () => {
      for (const body of [{ role: "eo" }, { role: "admin" }, { playerId: null }, { playerId: 9 }, { role: "eo", isActive: true }]) {
        const r = await auth(request(app).patch(`/api/users/${id}`), ADMIN()).send(body);
        expect(r.status, JSON.stringify(body)).toBe(409);
      }
      expect(akunKlaim()).toMatchObject({ role: "user", playerId: 1 });
    });

    it("PATCH /api/users/:id tidak bisa menulis klaimPemain / disetujuiPada / daftarMandiri (diabaikan atau 400)", async () => {
      const r = await auth(request(app).patch(`/api/users/${id}`), ADMIN()).send({ klaimPemain: false, disetujuiPada: "2026-12-28", daftarMandiri: false });
      expect(r.status).toBe(400);
      expect(akunKlaim()).toMatchObject({ klaimPemain: true, disetujuiPada: null, daftarMandiri: true });
      // a plain Unverified account cannot be made a "claim" (which would unhide its player)
      db.users.push(baris(90, "081200000890", { daftarMandiri: true, playerId: null }));
      const r2 = await auth(request(app).patch("/api/users/90"), ADMIN()).send({ isActive: true, klaimPemain: true });
      expect(r2.status).toBe(200);
      expect(db.users.find((u) => u.id === 90).klaimPemain).toBe(false);
    });

    it("pemain tetap terlihat selama menunggu, juga bila akun klaim dinonaktifkan", async () => {
      akunKlaim().isActive = false;
      const member = token(3, "member_berakun");
      const list = await auth(request(app).get("/api/players"), member);
      expect(list.body.data.map((p) => p.id)).toContain(1);
      expect((await auth(request(app).get("/api/players/1"), member)).status).toBe(200);
      // member list does not carry noHp / email of the claimed player
      expect(JSON.stringify(list.body)).not.toMatch(/081200000801|pemain1@contoh/);
    });

    it("tolak: hanya user.deleteMany; tidak ada hapus/ubah pemain, peserta, poin, tim, pesanan, daftar tunggu", async () => {
      db.jumlahRelasi = { eventParticipant: 3, teamAssignment: 2, motmEvent: 1, motmVote: 4, pesananMerchandise: 2, daftarTungguEvent: 1, kejadianPertandingan: 5 };
      db.panggilan.length = 0;
      const sebelumPemain = JSON.stringify(db.players);
      const res = await auth(request(app).post(`/api/users/${id}/tolak`), ADMIN());
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { id, username: "081200000801" } });
      expect(JSON.stringify(db.players)).toBe(sebelumPemain);
      const tulis = db.panggilan.filter(([, m]) => !/^find|count$/.test(m));
      expect(tulis).toEqual([]);
      for (const m of ["update", "updateMany", "deleteMany", "delete"]) expect(fake.player[m]).not.toHaveBeenCalled();
      expect(fake.user.deleteMany).toHaveBeenCalledTimes(1);
      expect(fake.user.deleteMany.mock.calls[0][0].where).toMatchObject({ id, klaimPemain: true, disetujuiPada: null });
    });

    it("tolak dua kali: kedua 404, tidak ada efek lain", async () => {
      expect((await auth(request(app).post(`/api/users/${id}/tolak`), ADMIN())).status).toBe(200);
      const lagi = await auth(request(app).post(`/api/users/${id}/tolak`), ADMIN());
      expect(lagi.status).toBe(404);
      expect(db.players.find((p) => p.id === 1)).toBeTruthy();
    });

    it("tolak lalu klaim ulang oleh orang lain: akun baru, password lama tidak berlaku", async () => {
      await auth(request(app).post(`/api/users/${id}/tolak`), ADMIN());
      expect((await klaim({ noHp: "+6281200000801", password: "password-pemilik-asli" }, ipBaru())).status).toBe(201);
      await auth(request(app).post(`/api/users/${akunKlaim().id}/setujui`), ADMIN());
      expect((await login("081200000801", "password-dummy-1")).body).toEqual({ success: false });
      expect((await login("081200000801", "password-pemilik-asli")).status).toBe(200);
    });
  });

  // ---------------------------------------------------------------------
  describe("setelah disetujui: klaimPemain tidak memberi hak lain", () => {
    let res;
    beforeEach(async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" }, ipBaru());
      await auth(request(app).post(`/api/users/${akunKlaim().id}/setujui`), ADMIN());
      res = await login("081200000801", "password-dummy-1");
      expect(res.status).toBe(200);
    });

    it("sesi member biasa: role user, kapabilitas kosong, tanpa klaimPemain/daftarMandiri", async () => {
      expect(res.body.user).toMatchObject({ role: "user", kapabilitas: [], terverifikasi: true, playerId: 1 });
      const me = await auth(request(app).get("/api/me"), res.body.token);
      expect(me.status).toBe(200);
      expect(JSON.stringify(me.body)).not.toMatch(/klaimPemain|daftarMandiri|disetujui/);
    });

    it.each([
      ["get", "/api/users"],
      ["get", "/api/permintaan-reset-password"],
      ["post", "/api/users/3/setujui"],
      ["post", "/api/users/3/tolak"],
      ["patch", "/api/users/3"],
      ["post", "/api/players/9/account"],
      ["put", "/api/players/9"],
    ])("%s %s -> 403", async (method, path) => {
      const r = await auth(request(app)[method](path), res.body.token).send({ isActive: false });
      expect(r.status).toBe(403);
    });

    it("POST /api/me/pemain -> 409 (sudah punya pemain), tidak membuat atau menautkan pemain lain", async () => {
      const r = await auth(request(app).post("/api/me/pemain"), res.body.token).send({ nama: "Pemain Dummy Lain", posisiDefault: "FW" });
      expect(r.status).toBe(409);
      expect(fake.player.create).not.toHaveBeenCalled();
      expect(akunKlaim().playerId).toBe(1);
    });

    it("pemain terlihat di daftar pemain member (tidak tersembunyi karena akun klaim)", async () => {
      const list = await auth(request(app).get("/api/players"), res.body.token);
      expect(list.body.data.map((p) => p.id)).toContain(1);
    });
  });

  // ---------------------------------------------------------------------
  describe("akses GET /api/users (player.noHp)", () => {
    beforeEach(async () => {
      await klaim({ noHp: "081200000801", password: "password-dummy-1" }, ipBaru());
    });

    it.each([
      [10, "eo_dummy", "eo"],
      [11, "keuangan_dummy", "keuangan"],
      [12, "pengurus_dummy", "pengurus"],
      [3, "member_berakun", "user"],
    ])("role %s (%s) -> 403 tanpa data", async (id, username, role) => {
      const r = await auth(request(app).get("/api/users"), token(id, username, role));
      expect(r.status).toBe(403);
      expect(r.text).not.toMatch(/081200000801|klaimPemain|Pemain Dummy/);
    });

    it("tanpa token -> 401; token rusak -> 401", async () => {
      expect((await request(app).get("/api/users")).status).toBe(401);
      expect((await request(app).get("/api/users").set("Authorization", "Bearer bukan-token")).status).toBe(401);
    });

    it("admin: player hanya { id, nama, noHp }, tanpa email/skillPot pemain dan tanpa hash", async () => {
      const r = await auth(request(app).get("/api/users"), ADMIN());
      expect(r.status).toBe(200);
      const u = r.body.data.find((x) => x.klaimPemain);
      expect(Object.keys(u.player).sort()).toEqual(["id", "nama", "noHp"]);
      expect(r.text).not.toMatch(/passwordHash|tokenVersion|pemain1@contoh|skillPot/);
    });
  });

  // ---------------------------------------------------------------------
  describe("POST /api/me/pemain: body berbahaya dan menautkan pemain yang ada", () => {
    const T13 = () => token(13, "081200000813");
    const BODY = { nama: "Pemain Dummy Baru", posisiDefault: "MID" };

    it.each([
      ["playerId", 1],
      ["noHp", "081200000801"],
      ["role", "admin"],
      ["username", "admin_dummy"],
      ["isActive", false],
      ["klaimPemain", true],
      ["disetujuiPada", "2026-12-28"],
      ["skillPot", 5],
      ["id", 1],
      ["userId", 1],
    ])("kolom %s -> 400, tidak ada pemain dibuat / ditautkan", async (k, v) => {
      const r = await auth(request(app).post("/api/me/pemain"), T13()).send({ ...BODY, [k]: v });
      expect(r.status).toBe(400);
      expect(fake.player.create).not.toHaveBeenCalled();
      expect(db.users.find((u) => u.id === 13).playerId).toBeNull();
    });

    it.each([
      ['{"nama":"Pemain Dummy Baru","posisiDefault":"MID","__proto__":{"playerId":1}}'],
      ['{"nama":"Pemain Dummy Baru","posisiDefault":"MID","constructor":{"prototype":{"playerId":1}}}'],
    ])("prototype pollution %s -> 400, Object.prototype bersih", async (json) => {
      const r = await auth(request(app).post("/api/me/pemain"), T13()).set("Content-Type", "application/json").send(json);
      expect(r.status).toBe(400);
      expect({}.playerId).toBeUndefined();
      expect(db.users.find((u) => u.id === 13).playerId).toBeNull();
    });

    it.each([
      [{ nama: ["Pemain Dummy"], posisiDefault: "MID" }],
      [{ nama: { toString: "x" }, posisiDefault: "MID" }],
      [{ nama: "Pemain Dummy", posisiDefault: ["MID"] }],
      [{ nama: "Pemain Dummy", posisiDefault: "mid" }],
      [{ nama: "Pemain Dummy", posisiDefault: "MID", email: ["a@contoh.test"] }],
      [{ nama: "Pemain Dummy", posisiDefault: "MID", email: "a".repeat(250) + "@c.id" }],
      [{ nama: "P".repeat(101), posisiDefault: "MID" }],
      [{ nama: "Pemain\u0000Dummy", posisiDefault: "MID" }],
      [{ nama: "   ", posisiDefault: "MID" }],
      [[BODY]],
    ])("tipe/panjang salah %# -> 400", async (body) => {
      const r = await auth(request(app).post("/api/me/pemain"), T13()).send(body);
      expect(r.status).toBe(400);
      expect(fake.player.create).not.toHaveBeenCalled();
    });

    it("username = nomor pemain NONAKTIF / pemain berakun / pemain bisa-diklaim (bentuk lain): 409, tidak pernah menautkan pemain itu", async () => {
      for (const [id, username, playerId] of [
        [91, "081200000802", 2], // inactive player without account
        [92, "+6281200000801", 1], // claimable player, other form
        [93, "6281200000807", 7], // stored as +6208...
      ]) {
        db.users.push(baris(id, username));
        const r = await auth(request(app).post("/api/me/pemain"), token(id, username)).send(BODY);
        expect(r.status, username).toBe(409);
        expect(db.users.find((u) => u.id === id).playerId).toBeNull();
        expect(db.users.some((u) => u.playerId === playerId)).toBe(false);
      }
      expect(fake.player.create).not.toHaveBeenCalled();
    });

    it("dua permintaan bersamaan untuk akun yang sama: tepat satu pemain dibuat", async () => {
      const jumlah = db.players.length;
      const hasil = await Promise.all([
        auth(request(app).post("/api/me/pemain"), T13()).send(BODY),
        auth(request(app).post("/api/me/pemain"), T13()).send({ ...BODY, nama: "Pemain Dummy Baru 2" }),
      ]);
      expect(hasil.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(db.players.length).toBe(jumlah + 1);
    });

    it("respons 201 hanya profil sendiri (noHp sendiri), tanpa data pemain lain", async () => {
      const r = await auth(request(app).post("/api/me/pemain"), T13()).send(BODY);
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ nama: "Pemain Dummy Baru", noHp: "081200000813", skillPot: 1 });
      expect(r.text).not.toMatch(/Pemain Dummy Klaim|081200000801|admin_dummy/);
    });
  });

  // ---------------------------------------------------------------------
  // Rencana 4b (review keamanan): K10 setujui klaim menolak bila nomor pemain berubah / pemain hilang,
  // K11/K12 penanda akun klaim di permintaan reset, K13 pesan 400 tetap. Melengkapi daftarKlaim.test.js
  // (kasus service/HTTP dasar) dengan alur lewat endpoint admin sungguhan dan sisi kebocoran.
  describe("4b K10-K13: alur serangan lewat endpoint admin", () => {
    const PESAN_BERUBAH = daftarService.PESAN.KLAIM_NOMOR_BERUBAH;
    const NOMOR_BARU = "081200000877";
    // Nomor dummy (bagian digit) yang tidak boleh muncul di respons 409.
    const POLA_NOMOR = /0877|0801|81200000|\+62|noHp|username|playerId|Pemain Dummy/;
    let id;
    const setujui = (uid = id) => auth(request(app).post(`/api/users/${uid}/setujui`), ADMIN());
    const tolak = (uid = id) => auth(request(app).post(`/api/users/${uid}/tolak`), ADMIN());
    const ubahPemain = (pid, body) => auth(request(app).put(`/api/players/${pid}`), ADMIN()).send(body);
    const daftarUser = async () => (await auth(request(app).get("/api/users"), ADMIN())).body.data;
    const flagKlaim = async () => (await daftarUser()).find((u) => u.id === id).klaimNomorBerbeda;
    const hapusPemainKeras = (pid) => {
      // Hapus baris di DB (FK users.player_id ON DELETE SET NULL); API hanya menonaktifkan.
      db.players.splice(db.players.findIndex((p) => p.id === pid), 1);
      for (const u of db.users) if (u.playerId === pid) u.playerId = null;
    };

    beforeEach(async () => {
      expect((await klaim({ noHp: "081200000801", password: "password-dummy-1" }, ipBaru())).status).toBe(201);
      id = akunKlaim().id;
    });

    it("admin ubah noHp -> setujui 409 (akun tetap belum diverifikasi, login 403); noHp dikembalikan -> setujui 200, login 200", async () => {
      expect(await flagKlaim()).toBe(false);
      const u1 = await ubahPemain(1, { noHp: NOMOR_BARU });
      expect(u1.status).toBe(200);
      expect(await flagKlaim()).toBe(true);

      const sebelum = JSON.stringify([db.users, db.players]);
      const r = await setujui();
      expect(r.status).toBe(409);
      expect(r.body).toEqual({ error: PESAN_BERUBAH });
      expect(JSON.stringify([db.users, db.players])).toBe(sebelum);
      expect(db.users.find((u) => u.id === id)).toMatchObject({ disetujuiPada: null, disetujuiOleh: null, klaimPemain: true });
      expect((await login("081200000801", "password-dummy-1")).status).toBe(403);
      // nomor baru juga bukan jalan masuk (username akun klaim tidak ikut berubah)
      expect((await login(NOMOR_BARU, "password-dummy-1")).body).toEqual({ success: false });
      // setujui berulang tetap 409, flag tetap
      expect((await setujui()).status).toBe(409);
      expect(await flagKlaim()).toBe(true);

      // dikembalikan dalam bentuk lain (+62) = nomor yang sama
      expect((await ubahPemain(1, { noHp: "+6281200000801" })).status).toBe(200);
      expect(await flagKlaim()).toBe(false);
      const ok = await setujui();
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ id, playerId: 1, isActive: true });
      const masuk = await login("081200000801", "password-dummy-1");
      expect(masuk.status).toBe(200);
      expect(masuk.body.token).toEqual(expect.any(String));
      // setelah disetujui flag tidak lagi berlaku (bukan klaim menunggu)
      expect((await daftarUser()).find((u) => u.id === id)).toMatchObject({ klaimNomorBerbeda: false, status: "aktif" });
      // nomor diubah SETELAH disetujui: bukan klaim menunggu, tidak ditandai
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      expect(await flagKlaim()).toBe(false);
    });

    it("flag hanya untuk klaim menunggu: akun lain (admin, member berpemain, staf) selalu false", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      const daftar = await daftarUser();
      for (const u of daftar) expect(u.klaimNomorBerbeda, u.username).toBe(u.id === id);
    });

    it("nomor dipindah admin ke pemain lain: setujui tetap 409 (pemegang nomor tidak mendapat pemain mana pun)", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      expect((await ubahPemain(9, { noHp: "081200000801" })).status).toBe(200);
      const r = await setujui();
      expect(r.status).toBe(409);
      expect(r.body).toEqual({ error: PESAN_BERUBAH });
      expect(akunKlaim(1)).toMatchObject({ playerId: 1, disetujuiPada: null });
      expect(db.users.some((u) => u.playerId === 9)).toBe(false);
      expect(db.players.find((p) => p.id === 9).isActive).toBe(true);
    });

    it("noHp pemain dikosongkan admin -> flag true, setujui 409", async () => {
      expect((await ubahPemain(1, { noHp: "" })).status).toBe(200);
      expect(db.players.find((p) => p.id === 1).noHp).toBeNull();
      expect(await flagKlaim()).toBe(true);
      expect((await setujui()).status).toBe(409);
    });

    it("pemain dihapus (baris hilang) -> flag true, setujui 409, lalu tolak hanya menghapus akun klaim", async () => {
      hapusPemainKeras(1);
      const akun = db.users.find((u) => u.id === id);
      expect(akun).toMatchObject({ playerId: null, klaimPemain: true });
      expect((await daftarUser()).find((u) => u.id === id)).toMatchObject({ klaimNomorBerbeda: true, player: null });

      const r = await setujui();
      expect(r.status).toBe(409);
      expect(r.body).toEqual({ error: PESAN_BERUBAH });
      expect(db.users.find((u) => u.id === id).disetujuiPada).toBeNull();

      const pemainSebelum = JSON.stringify(db.players);
      const userLain = JSON.stringify(db.users.filter((u) => u.id !== id));
      fake.player.deleteMany.mockClear();
      const t = await tolak();
      expect(t.status).toBe(200);
      expect(t.body).toEqual({ data: { id, username: "081200000801" } });
      expect(db.users.some((u) => u.id === id)).toBe(false);
      expect(JSON.stringify(db.players)).toBe(pemainSebelum);
      expect(JSON.stringify(db.users)).toBe(userLain);
      expect(fake.player.deleteMany).not.toHaveBeenCalled();
      expect(fake.player.update).not.toHaveBeenCalled();
    });

    it("nomor diubah lalu klaim ditolak: pemain tetap utuh dengan nomor baru, nomor baru bisa diklaim pemiliknya", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      const t = await tolak();
      expect(t.status).toBe(200);
      expect(db.players.find((p) => p.id === 1)).toMatchObject({ noHp: NOMOR_BARU, isActive: true, nama: "Pemain Dummy Klaim" });
      // nomor baru sekarang bisa diklaim pemiliknya (dan nomor lama tidak lagi tertaut ke pemain mana pun)
      expect((await cek(NOMOR_BARU, ipBaru())).body).toEqual({ terdaftar: true, bisaKlaim: true });
      expect((await cek("081200000801", ipBaru())).body).toEqual({ terdaftar: false, bisaKlaim: false });
    });

    it("409 tidak membocorkan nomor lama/baru: body dan header identik untuk 'nomor berubah' dan 'pemain dihapus'", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      const a = await setujui();
      // second claim on player 9, then hard-delete that player
      expect((await klaim({ noHp: "081200000809", password: "password-dummy-9" }, ipBaru())).status).toBe(201);
      const id9 = akunKlaim(9).id;
      hapusPemainKeras(9);
      const b = await setujui(id9);
      for (const r of [a, b]) {
        expect(r.status).toBe(409);
        expect(r.text).not.toMatch(POLA_NOMOR);
        expect(r.text).not.toMatch(/0809|0877/);
        expect(r.headers["retry-after"]).toBeUndefined();
      }
      expect(a.text).toBe(b.text);
      expect(a.headers["content-type"]).toBe(b.headers["content-type"]);
    });

    it("409 'nomor berubah' berbeda dari 409 'sudah diverifikasi' (admin tahu harus menolak), keduanya tanpa nomor", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      const a = await setujui();
      expect((await ubahPemain(1, { noHp: "081200000801" })).status).toBe(200);
      expect((await setujui()).status).toBe(200);
      const b = await setujui();
      expect(b.status).toBe(409);
      expect(b.body).toEqual({ error: daftarService.PESAN.SUDAH_DIVERIFIKASI });
      expect(a.body.error).not.toBe(b.body.error);
      expect(b.text).not.toMatch(POLA_NOMOR);
    });

    it("setujui klaim yang nomornya berubah dengan token klaim sendiri -> 401 (bukan 409), tanpa petunjuk nomor", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      const r = await auth(request(app).post(`/api/users/${id}/setujui`), token(id, "081200000801"));
      expect(r.status).toBe(401);
      expect(r.text).not.toMatch(/0877|berubah/);
    });

    // ----- K12/K13: penanda hanya untuk admin -----
    it.each([
      [10, "eo_dummy", "eo"],
      [11, "keuangan_dummy", "keuangan"],
      [12, "pengurus_dummy", "pengurus"],
      [3, "member_berakun", "user"],
    ])("GET /api/permintaan-reset-password dan /api/users untuk %s (%s) -> 403 tanpa penanda klaim", async (uid, username, role) => {
      await kirim("/api/lupa-password", { noHp: "081200000801" }, ipBaru());
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      for (const p of ["/api/permintaan-reset-password", "/api/users"]) {
        const r = await auth(request(app).get(p), token(uid, username, role));
        expect(r.status, p).toBe(403);
        expect(r.text, p).not.toMatch(/akunKlaimMenunggu|klaimNomorBerbeda|klaimPemain|0801|0877|Pemain Dummy/);
      }
    });

    it("GET /api/permintaan-reset-password tanpa token / token akun klaim -> 401", async () => {
      expect((await request(app).get("/api/permintaan-reset-password")).status).toBe(401);
      const r = await auth(request(app).get("/api/permintaan-reset-password"), token(id, "081200000801"));
      expect(r.status).toBe(401);
      expect(r.body.code).toBe(KODE_MENUNGGU);
      expect(r.text).not.toMatch(/akunKlaimMenunggu/);
    });

    it("penanda klaim tidak ikut di endpoint member/staf lain (me, profil, pemain, leaderboard)", async () => {
      expect((await ubahPemain(1, { noHp: NOMOR_BARU })).status).toBe(200);
      const daftarCek = [
        [token(3, "member_berakun"), ["/api/me", "/api/me/profile", "/api/players", "/api/players/1", "/api/points/leaderboard"]],
        [token(10, "eo_dummy", "eo"), ["/api/me", "/api/players", "/api/players/1"]],
        [token(11, "keuangan_dummy", "keuangan"), ["/api/players", "/api/players/1"]],
      ];
      for (const [t, paths] of daftarCek) {
        for (const p of paths) {
          const r = await auth(request(app).get(p), t);
          expect(r.status, p).toBe(200);
          expect(r.text, p).not.toMatch(/akunKlaimMenunggu|klaimNomorBerbeda|klaimPemain/);
        }
      }
    });

    it("admin: akunKlaimMenunggu true hanya untuk permintaan akun klaim yang belum disetujui", async () => {
      await kirim("/api/lupa-password", { noHp: "081200000801" }, ipBaru());
      db.permintaan.push({ id: 99, userId: 13, status: "menunggu", dibuatPada: new Date(db.jam) });
      const r = await auth(request(app).get("/api/permintaan-reset-password"), ADMIN());
      expect(r.status).toBe(200);
      const perUser = Object.fromEntries(r.body.data.map((x) => [x.user.id, x.akunKlaimMenunggu]));
      expect(perUser[id]).toBe(true);
      expect(perUser[13]).toBe(false);
      for (const x of r.body.data) expect(typeof x.akunKlaimMenunggu).toBe("boolean");
      // setelah klaim disetujui penanda hilang
      expect((await setujui()).status).toBe(200);
      const r2 = await auth(request(app).get("/api/permintaan-reset-password"), ADMIN());
      expect(r2.body.data.find((x) => x.user.id === id).akunKlaimMenunggu).toBe(false);
    });

    it("K11: reset disetujui dulu lalu klaim disetujui -> hanya pemilik nomor (password sementara) yang bisa masuk", async () => {
      await kirim("/api/lupa-password", { noHp: "081200000801" }, ipBaru());
      const daftar = await auth(request(app).get("/api/permintaan-reset-password"), ADMIN());
      const p = daftar.body.data.find((x) => x.user.id === id);
      expect(p).toMatchObject({ akunKlaimMenunggu: true, pemain: { id: 1, noHp: "081200000801" } });
      const s = await auth(request(app).post(`/api/permintaan-reset-password/${p.id}/setujui`), ADMIN());
      expect(s.status).toBe(200);
      const sementara = s.body.data.passwordSementara;
      expect(sementara).toMatch(/^\d{6}$/);
      expect((await setujui()).status).toBe(200);
      // password pengklaim tidak berlaku lagi; password sementara (dikirim ke nomor tercatat) berlaku
      expect((await login("081200000801", "password-dummy-1")).body).toEqual({ success: false });
      const masuk = await login("081200000801", sementara);
      expect(masuk.status).toBe(200);
      expect(masuk.body.user).toMatchObject({ mustChangePassword: true, playerId: 1 });
    });

    it("K11 urutan terbalik (klaim disetujui dulu) memang memberi pengklaim akses: alasan petunjuk K11", async () => {
      // Dokumentasi perilaku: setujui klaim tanpa reset -> password pengklaim berlaku.
      expect((await setujui()).status).toBe(200);
      expect((await login("081200000801", "password-dummy-1")).status).toBe(200);
    });

    // ----- K13 lewat HTTP -----
    const KUNCI_ANEH = [
      ["panjang", "k".repeat(2000)],
      ["HTML", '<img src=x onerror="alert(1)">'],
      ["unicode", "nāma_ünïcødé_名前"],
      ["emoji", "kolom_\u{1F600}"],
      ["RTL override", "abc\u202Edcba"],
      ["zero-width", "nama\u200B"],
      ["mirip kolom", "Nama"],
      ["baris baru", "a\r\nX-Header: 1"],
    ];

    it.each(KUNCI_ANEH)("PUT /api/me/profile kunci %s -> 400 pesan tetap, kunci tidak digemakan, tidak ada tulisan", async (_n, k) => {
      const sebelum = JSON.stringify(db.players);
      const r = await auth(request(app).put("/api/me/profile"), token(3, "member_berakun")).send({ nama: "Pemain Dummy Ubah", [k]: "x" });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: memberServiceK13().PESAN_PROFIL.KOLOM_TERLARANG });
      expect(r.text).not.toContain(JSON.stringify(k).slice(1, -1));
      expect(r.text).not.toContain(k.slice(0, 12));
      expect(JSON.stringify(db.players)).toBe(sebelum);
    });

    it.each(KUNCI_ANEH)("POST /api/me/pemain kunci %s -> 400 pesan tetap, kunci tidak digemakan, tidak ada pemain", async (_n, k) => {
      const r = await auth(request(app).post("/api/me/pemain"), token(13, "081200000813")).send({ nama: "Pemain Dummy Baru", posisiDefault: "MID", [k]: "x" });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: memberServiceK13().PESAN_PEMAIN_BARU.KOLOM_TERLARANG });
      expect(r.text).not.toContain(k.slice(0, 12));
      expect(fake.player.create).not.toHaveBeenCalled();
    });

    it("K13: 100 kunci terlarang -> respons pendek dan sama dengan satu kunci", async () => {
      const banyak = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`kolom_dummy_${i}_${"z".repeat(50)}`, i]));
      const a = await auth(request(app).post("/api/me/pemain"), token(13, "081200000813")).send({ nama: "Pemain Dummy", posisiDefault: "MID", ...banyak });
      const b = await auth(request(app).post("/api/me/pemain"), token(13, "081200000813")).send({ nama: "Pemain Dummy", posisiDefault: "MID", x: 1 });
      expect(a.status).toBe(400);
      expect(a.text).toBe(b.text);
      expect(a.text.length).toBeLessThan(200);
      const c = await auth(request(app).put("/api/me/profile"), token(3, "member_berakun")).send(banyak);
      const d = await auth(request(app).put("/api/me/profile"), token(3, "member_berakun")).send({ skillPot: 5 });
      expect(c.status).toBe(400);
      expect(c.text).toBe(d.text);
    });
  });
});

function memberServiceK13() {
  return require("../services/memberService");
}
