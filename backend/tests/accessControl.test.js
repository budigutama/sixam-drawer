/**
 * T5: integration tests for route access control (server.js + middleware/auth.js).
 *
 * No real database: a fake Prisma client is placed in Node's require.cache for
 * services/database.js BEFORE server.js is required, so every service and the
 * auth middleware (all CommonJS) receive the fake instead of a PrismaClient.
 *
 * To add a route: append one row to ROUTES with its access level: "public",
 * "member", "admin" (admin-only) or a capability name (rencana 2026-12-27).
 * Every route of server.js must have a row (checked below).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const TEST_SECRET = "dummy-jwt-secret-for-access-tests";
const DUMMY_PASSWORD = "password-dummy-123";
const DUMMY_HASH = bcrypt.hashSync(DUMMY_PASSWORD, 4);

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
// F2 fields: playerId, mustChangePassword, tokenVersion (tokens carry tv).
const F2_DEFAULTS = { playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false };
const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 2, username: "member_dummy", role: "user", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 3, username: "nonaktif_dummy", role: "user", isActive: false, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 4, username: "admin_nonaktif", role: "admin", isActive: false, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  // F2 (T3) dummy users
  { id: 5, username: "member_wajibganti", role: "user", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS, mustChangePassword: true },
  { id: 6, username: "admin_wajibganti", role: "admin", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS, mustChangePassword: true },
  { id: 7, username: "member_terhubung", role: "user", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS, playerId: 1 },
  { id: 8, username: "member_tv3", role: "user", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS, tokenVersion: 3 },
  // F3 (T4): admin linked to a player (self-registration as admin)
  { id: 9, username: "admin_terhubung", role: "admin", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS, playerId: 3 },
  // Staff roles (rencana 2026-12-27): /api/me and login kapabilitas tests, and
  // the five-role route matrix (T2).
  { id: 10, username: "eo_dummy", role: "eo", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 11, username: "keuangan_dummy", role: "keuangan", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 12, username: "pengurus_dummy", role: "pengurus", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
];
const sessionUser = (u) => ({
  id: u.id,
  username: u.username,
  role: u.role,
  playerId: u.playerId,
  mustChangePassword: u.mustChangePassword,
  terverifikasi: true,
  // Members have no staff capability (services/kapabilitas.js).
  kapabilitas: [],
});

const PLAYERS = [
  { id: 1, nama: "Pemain 1", noHp: "080000000001", posisiDefault: "GK", skillPot: 1, isActive: true },
  { id: 2, nama: "Pemain 2", noHp: "080000000002", posisiDefault: "DEF", skillPot: 2, isActive: true },
  { id: 3, nama: "Pemain 3", noHp: "080000000003", posisiDefault: "MID", skillPot: 3, isActive: true },
];

// F5a: well-formed save-teams body for the dummy event (jumlahTim 2).
const VALID_SAVE_TEAMS = [
  { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }] } },
  { teamId: 2, teamColor: "Hitam", players: { GK: [] } },
];

// Not a draft: drafts are 404 for members (see "draft events" below).
const EVENT = {
  id: 1,
  judul: "Event Dummy",
  status: "open",
  formasi: "2-2-1",
  jumlahTim: 2,
  updatedAt: "2025-12-01T00:00:00.123Z",
  participants: [{ id: 1, playerId: 1, posisiUntukEvent: "GK", player: PLAYERS[0] }],
  assignments: [],
  teams: [],
};

// ---------------------------------------------------------------------------
// Fake Prisma: every model method resolves to a harmless default; a few are
// overridden with dummy data. Nothing touches a network or a file DB.
// ---------------------------------------------------------------------------
function findUser(where = {}) {
  const u = USERS.find((x) => {
    if (where.id !== undefined) return x.id === where.id;
    if (where.playerId !== undefined) return x.playerId === where.playerId;
    return x.username === where.username;
  });
  return u ? { ...u } : null;
}

const overrides = {
  user: {
    findUnique: async ({ where }) => findUser(where),
    findMany: async () => USERS.map(({ passwordHash: _p, ...u }) => u),
    count: async () => USERS.length,
    update: async ({ where }) => findUser(where),
  },
  player: {
    findMany: async () => PLAYERS.map((p) => ({ ...p })),
    findUnique: async ({ where }) => PLAYERS.find((p) => p.id === where.id) || null,
  },
  event: {
    findUnique: async () => JSON.parse(JSON.stringify(EVENT)),
  },
  config: {
    findUnique: async () => ({ key: "main", value: JSON.stringify({ teams: 2 }) }),
  },
  // Dokumentasi: harmless defaults; tests override per call.
  dokumentasiEvent: {
    findMany: async () => [],
    findUnique: async () => null,
    findFirst: async () => null,
    count: async () => 0,
    aggregate: async () => ({ _max: { urutan: null } }),
    create: async ({ data }) => ({ id: 1, createdAt: new Date(0), ...data }),
  },
};

const defaultFor = (method) => {
  if (method === "findMany" || method === "groupBy") return [];
  if (method === "count") return 0;
  if (method === "findUnique" || method === "findFirst") return null;
  return {};
};

function makeModel(name) {
  return new Proxy(
    {},
    {
      get(target, method) {
        if (typeof method !== "string") return undefined;
        if (!target[method]) {
          const impl = overrides[name] && overrides[name][method];
          target[method] = vi.fn(impl || (async () => defaultFor(method)));
        }
        return target[method];
      },
    },
  );
}

const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop === "then") return undefined; // not a thenable
      if (prop === "$transaction") {
        return async (arg) =>
          Array.isArray(arg) ? Promise.all(arg) : arg(fakePrisma);
      }
      // Login rate limit (services/loginRateLimitService.js): the upsert
      // returns no locked row ("not locked"), deletes/updates touch 0 rows.
      if (prop === "$queryRaw") return async () => [];
      if (prop === "$executeRaw") return async () => 0;
      if (prop.startsWith("$")) return async () => undefined;
      if (!target[prop]) target[prop] = makeModel(prop);
      return target[prop];
    },
  },
);

// ---------------------------------------------------------------------------
// Load server.js with the fake in place
// ---------------------------------------------------------------------------
let app;
let savedSecret;

beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;

  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: fakePrisma,
    children: [],
    paths: [],
  };

  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});

  app = require("../server.js");
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------
const tokenFor = (user, secret = TEST_SECRET, opts = { expiresIn: "1h" }) =>
  jwt.sign({ sub: String(user.id), username: user.username, role: user.role, tv: user.tokenVersion ?? 0 }, secret, {
    algorithm: "HS256",
    ...opts,
  });

const TOKENS = {
  admin: () => tokenFor(USERS[0]),
  member: () => tokenFor(USERS[1]),
  inactiveMember: () => tokenFor(USERS[2]),
  inactiveAdmin: () => tokenFor(USERS[3]),
  // Signed with a different secret, claims admin
  forged: () => tokenFor(USERS[0], "wrong-secret"),
  // Member user, but token claims admin (role must come from DB)
  forgedRoleClaim: () =>
    jwt.sign({ sub: "2", username: "member_dummy", role: "admin", tv: 0 }, "wrong-secret"),
  expired: () => tokenFor(USERS[0], TEST_SECRET, { expiresIn: -10 }),
  garbage: () => "not.a.jwt",
  unknownUser: () => tokenFor({ id: 999, username: "hantu", role: "admin" }),
  // F2
  mustChangeMember: () => tokenFor(USERS[4]),
  mustChangeAdmin: () => tokenFor(USERS[5]),
  linkedMember: () => tokenFor(USERS[6]),
  // F3
  linkedAdmin: () => tokenFor(USERS[8]),
  // Staff roles (rencana 2026-12-27, T2)
  eo: () => tokenFor(USERS[9]),
  keuangan: () => tokenFor(USERS[10]),
  pengurus: () => tokenFor(USERS[11]),
  // Member user (id 2), correctly signed, but the token claims role "eo": the
  // role must come from the DB, so staff routes stay 403.
  memberClaimsEo: () => jwt.sign({ sub: "2", username: "member_dummy", role: "eo", tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" }),
};

// Role x capability matrix (plan table 3.3), written out by hand on purpose:
// it must NOT be imported from services/kapabilitas.js, so a change there
// that widens access makes this file fail.
const KAP_PER_ROLE = {
  admin: [
    "lihatEventDraft", "kelolaEvent", "lihatDataPesertaInternal", "lihatPembayaran", "ubahPembayaran",
    "kelolaKeuangan", "lihatLaporanKeuangan", "kelolaMerchandise", "lihatLaporanPO", "lihatNoHp",
    "drawingGenerik", "lihatPemainUnverified", "kelolaPemain", "kelolaUser", "ubahStatusEventTerkunci",
  ],
  eo: [
    "lihatEventDraft", "kelolaEvent", "lihatDataPesertaInternal", "lihatPembayaran", "kelolaMerchandise",
    "lihatLaporanPO", "lihatNoHp", "drawingGenerik",
  ],
  keuangan: ["lihatEventDraft", "lihatPembayaran", "ubahPembayaran", "kelolaKeuangan", "lihatLaporanKeuangan", "lihatNoHp"],
  pengurus: ["lihatLaporanKeuangan", "lihatLaporanPO"],
  member: [],
};
const ALL_KAP = KAP_PER_ROLE.admin;
const FIVE_ROLES = ["admin", "eo", "keuangan", "pengurus", "member"];

/** May role call a route with this access value? (public/member: everyone logged in) */
function bolehAkses(role, access) {
  if (access === "public" || access === "member") return true;
  if (access === "admin") return role === "admin";
  if (!ALL_KAP.includes(access)) throw new Error(`Unknown access value in ROUTES: ${access}`);
  return KAP_PER_ROLE[role].includes(access);
}

// ---------------------------------------------------------------------------
// Route table. access: "public" | "member" (any active user, staff included)
// | "admin" (admin-only) | a capability name from KAP_PER_ROLE
// ---------------------------------------------------------------------------
const ROUTES = [
  // public
  { method: "post", path: "/api/login", access: "public", body: { username: "x", password: "y" } },
  { method: "get", path: "/api/config/formations", access: "public" },
  { method: "get", path: "/api/config/colors", access: "public" },
  { method: "get", path: "/api/config/positions", access: "public" },
  // Daftar member mandiri (rencana 2026-12-19): public, rate limited per IP.
  { method: "post", path: "/api/daftar/cek-nohp", access: "public", body: { noHp: "081200000099" } },
  { method: "post", path: "/api/daftar", access: "public", body: { noHp: "081200000098", nama: "Calon Dummy", posisiDefault: "MID", password: "password-dummy-9" } },
  // Klaim pemain (rencana 2026-12-28 K2): public, rate limit 'daftar'.
  { method: "post", path: "/api/daftar/klaim", access: "public", body: { noHp: "081200000096", password: "password-dummy-9" } },
  // Lupa password (rencana 2026-12-23): public, rate limited per IP, same answer for every valid number.
  { method: "post", path: "/api/lupa-password", access: "public", body: { noHp: "081200000097" } },

  // member read
  { method: "get", path: "/api/me", access: "member" },
  { method: "get", path: "/api/me/profile", access: "member" },
  // Edit data pemain mandiri (rencana 2026-12-26): own player only (playerId from the account).
  { method: "put", path: "/api/me/profile", access: "member", body: { nama: "Pemain Dummy Baru" } },
  // Lengkapi data pemain (rencana 2026-12-28 D6): account without a player creates its own.
  { method: "post", path: "/api/me/pemain", access: "member", body: { nama: "Pemain Dummy Baru", posisiDefault: "MID" } },
  { method: "post", path: "/api/me/password", access: "member", body: { currentPassword: DUMMY_PASSWORD, newPassword: "password-dummy-baru-1" } },
  { method: "post", path: "/api/logout", access: "member" },
  { method: "get", path: "/api/players", access: "member" },
  { method: "get", path: "/api/players/1", access: "member" },
  { method: "get", path: "/api/players-stats", access: "member" },
  { method: "get", path: "/api/events", access: "member" },
  // Riwayat event T1: search parameters on the same route.
  { method: "get", path: "/api/events?q=x", access: "member" },
  { method: "get", path: "/api/events/1", access: "member" },
  { method: "get", path: "/api/events/1/participants", access: "member" },
  { method: "get", path: "/api/events/1/teams", access: "member" },
  // F3: self-registration (member = any active user, admin included)
  { method: "get", path: "/api/events/1/quota", access: "member" },
  { method: "post", path: "/api/events/1/registration", access: "member", body: { posisi: "DEF" } },
  { method: "delete", path: "/api/events/1/registration", access: "member" },
  // Daftar tunggu (rencana 2026-12-22): list (member + admin), own join/leave.
  // The dummy member has no player, so join/leave answer 400 NOT_LINKED.
  { method: "get", path: "/api/events/1/daftar-tunggu", access: "member" },
  { method: "post", path: "/api/events/1/daftar-tunggu", access: "member", body: { posisi: "DEF" } },
  { method: "delete", path: "/api/events/1/daftar-tunggu", access: "member" },
  // F4: leaderboard (member + admin)
  { method: "get", path: "/api/points/leaderboard", access: "member" },
  // Leaderboard per kategori statistik (member + admin)
  { method: "get", path: "/api/leaderboard/statistik?kategori=gol", access: "member" },
  // F5b: matches overview (member read)
  { method: "get", path: "/api/events/1/pertandingan", access: "member" },
  // MOTM voting: members read and vote for themselves (voter = own player).
  { method: "get", path: "/api/events/1/motm/voting", access: "member" },
  { method: "post", path: "/api/events/1/motm/vote", access: "member", body: { playerId: 2 } },
  // Dokumentasi: links per event (member read)
  { method: "get", path: "/api/events/1/dokumentasi", access: "member" },
  // Merchandise katalog (member read; inactive items are 404 for members)
  { method: "get", path: "/api/merchandise", access: "member" },
  { method: "get", path: "/api/merchandise?status=buka", access: "member" },
  { method: "get", path: "/api/merchandise/1", access: "member" },
  // Uploaded photo bytes (member + admin; inactive items 404 for members).
  { method: "get", path: "/api/merchandise/1/foto", access: "member" },
  // Merchandise pesanan (member, own orders only; playerId from the account).
  // The dummy member has no player, so the service answers 400 NOT_LINKED.
  { method: "post", path: "/api/merchandise/1/pesanan", access: "member", body: { ukuran: "M", jumlah: 1 } },
  { method: "get", path: "/api/me/pesanan-merchandise", access: "member" },
  { method: "post", path: "/api/me/pesanan-merchandise/1/batal", access: "member" },

  // admin only
  { method: "get", path: "/api/config", access: "drawingGenerik" },
  { method: "post", path: "/api/config", access: "admin", body: { teams: 2 } },
  { method: "post", path: "/api/randomize", access: "drawingGenerik" },
  { method: "post", path: "/api/players", access: "admin", body: { nama: "Pemain 3", posisiDefault: "MID", skillPot: 1 } },
  { method: "put", path: "/api/players/1", access: "admin", body: { nama: "Pemain 1" } },
  { method: "delete", path: "/api/players/1", access: "admin" },
  { method: "post", path: "/api/players/2/account", access: "admin", body: { username: "akun_dummy", password: "password-dummy-3" } },
  { method: "post", path: "/api/events", access: "kelolaEvent", body: { judul: "Event Dummy" } },
  { method: "put", path: "/api/events/1", access: "kelolaEvent", body: { judul: "Event Dummy", updatedAtAwal: EVENT.updatedAt } },
  { method: "delete", path: "/api/events/1", access: "kelolaEvent" },
  { method: "post", path: "/api/events/1/participants", access: "kelolaEvent", body: { playerId: 1, posisiUntukEvent: "GK" } },
  { method: "put", path: "/api/events/1/participants/1", access: "kelolaEvent", body: { posisiUntukEvent: "DEF" } },
  { method: "delete", path: "/api/events/1/participants/1", access: "kelolaEvent" },
  // Daftar tunggu (admin). The dummy event still has slots and no entries, so
  // admin gets 409 / 404 from the service (never 401/403) and nothing is written.
  { method: "post", path: "/api/events/1/daftar-tunggu/admin", access: "kelolaEvent", body: { playerId: 2, posisi: "DEF" } },
  { method: "delete", path: "/api/events/1/daftar-tunggu/1", access: "kelolaEvent" },
  { method: "post", path: "/api/events/1/daftar-tunggu/1/jadikan-peserta", access: "kelolaEvent" },
  // HTM + status bayar (A7): admin only. The fake has no participant row, so
  // admin gets a 404 from the service (never 401/403) and nothing is written.
  { method: "put", path: "/api/events/1/participants/1/pembayaran", access: "ubahPembayaran", body: { sudahBayar: true } },
  // Pot per event (B6): admin only. The fake has no participant rows in the
  // transaction, so admin gets a 4xx from the service (never 401/403) and
  // nothing is written.
  { method: "put", path: "/api/events/1/pot", access: "kelolaEvent", body: { pot: [{ participantId: 1, pot: 2 }] } },
  { method: "post", path: "/api/events/1/randomize", access: "kelolaEvent" },
  // F5a: a well-formed body; the dummy event has no participants in the
  // transaction, so admin gets a 400 (not 401/403), never a write.
  { method: "post", path: "/api/events/1/save-teams", access: "kelolaEvent", body: { teams: VALID_SAVE_TEAMS } },
  // F4: attendance (admin)
  { method: "get", path: "/api/events/1/attendance", access: "kelolaEvent" },
  { method: "put", path: "/api/events/1/attendance", access: "kelolaEvent", body: { kehadiran: [{ participantId: 1, hadir: true }] } },
  { method: "post", path: "/api/events/1/attendance/confirm", access: "kelolaEvent" },
  // F5b: matches, goals/cards, MOTM (admin). The dummy event is 'open', so
  // admin gets a 4xx from the service (never 401/403) and nothing is written.
  { method: "post", path: "/api/events/1/pertandingan", access: "kelolaEvent", body: { timA: 1, timB: 2 } },
  { method: "post", path: "/api/events/1/pertandingan/round-robin", access: "kelolaEvent", body: { putaran: 1 } },
  { method: "put", path: "/api/events/1/pertandingan/1", access: "kelolaEvent", body: { status: "selesai" } },
  { method: "delete", path: "/api/events/1/pertandingan/1", access: "kelolaEvent" },
  { method: "post", path: "/api/events/1/pertandingan/1/kejadian", access: "kelolaEvent", body: { jenis: "gol", tim: 1 } },
  { method: "delete", path: "/api/events/1/pertandingan/1/kejadian/1", access: "kelolaEvent" },
  { method: "put", path: "/api/events/1/motm", access: "kelolaEvent", body: { playerId: 1 } },
  { method: "post", path: "/api/events/1/motm/voting/tutup", access: "kelolaEvent", body: {} },
  // Dokumentasi (admin). On the dummy event the fake returns no rows, so admin
  // gets 201/200 or a 4xx from the service (never 401/403).
  { method: "post", path: "/api/events/1/dokumentasi", access: "kelolaEvent", body: { url: "https://photos.example.com/album" } },
  { method: "put", path: "/api/events/1/dokumentasi/1", access: "kelolaEvent", body: { judul: "Album Dummy" } },
  { method: "delete", path: "/api/events/1/dokumentasi/1", access: "kelolaEvent" },
  // Keuangan event + jurnal (rencana 2026-12-21): admin only. The dummy event
  // is 'open' with no rows, so admin gets 200/201 or a 4xx from the service
  // (posting 409, unknown row 404), never 401/403.
  { method: "get", path: "/api/events/1/keuangan", access: "lihatLaporanKeuangan" },
  { method: "post", path: "/api/events/1/keuangan", access: "kelolaKeuangan", body: { kategori: "donasi", jumlah: 10000 } },
  { method: "put", path: "/api/events/1/keuangan/1", access: "kelolaKeuangan", body: { jumlah: 20000 } },
  { method: "delete", path: "/api/events/1/keuangan/1", access: "kelolaKeuangan" },
  { method: "post", path: "/api/events/1/keuangan/posting", access: "kelolaKeuangan" },
  { method: "post", path: "/api/events/1/keuangan/batal-posting", access: "kelolaKeuangan" },
  { method: "get", path: "/api/keuangan/ringkasan", access: "lihatLaporanKeuangan" },
  { method: "get", path: "/api/keuangan/ringkasan?dari=2026-12-01&sampai=2026-12-31", access: "lihatLaporanKeuangan" },
  { method: "get", path: "/api/keuangan/jurnal", access: "lihatLaporanKeuangan" },
  { method: "get", path: "/api/keuangan/jurnal?page=2&pageSize=50", access: "lihatLaporanKeuangan" },
  // Merchandise katalog (admin). The fake has no merchandise row, so admin
  // gets a 4xx from the service (never 401/403) and nothing is written.
  { method: "post", path: "/api/merchandise", access: "kelolaMerchandise", body: { nama: "Kaos Dummy", harga: 100000, ukuran: ["M"], batasPesan: "2999-01-01" } },
  { method: "put", path: "/api/merchandise/1", access: "kelolaMerchandise", body: { nama: "Kaos Dummy" } },
  { method: "delete", path: "/api/merchandise/1", access: "kelolaMerchandise" },
  // Photo upload / delete (admin). Without an image body admin gets 400, and
  // the delete finds no item (404); never 401/403.
  { method: "put", path: "/api/merchandise/1/foto", access: "kelolaMerchandise" },
  { method: "delete", path: "/api/merchandise/1/foto", access: "kelolaMerchandise" },
  // Merchandise pesanan (admin): list, per-order change, bulk status, rekap.
  { method: "get", path: "/api/merchandise/1/pesanan", access: "lihatLaporanPO" },
  { method: "get", path: "/api/merchandise/1/pesanan?status=dibayar", access: "lihatLaporanPO" },
  { method: "put", path: "/api/merchandise/1/pesanan/1", access: "kelolaMerchandise", body: { status: "dibayar", dari: "dipesan" } },
  { method: "post", path: "/api/merchandise/1/pesanan/status", access: "kelolaMerchandise", body: { pesananIds: [1], dari: "dipesan", ke: "dibayar" } },
  { method: "get", path: "/api/merchandise/1/rekap", access: "lihatLaporanPO" },
  { method: "get", path: "/api/users", access: "admin" },
  { method: "post", path: "/api/users", access: "admin", body: { username: "baru_dummy", password: "password-dummy-1" } },
  { method: "patch", path: "/api/users/2", access: "admin", body: { role: "user" } },
  { method: "post", path: "/api/users/2/reset-password", access: "admin", body: { password: "password-dummy-2" } },
  // Approve a self-registered account. The dummy user 2 is not self-registered,
  // so admin gets 409 from the service (never 401/403) and nothing changes.
  { method: "post", path: "/api/users/2/setujui", access: "admin" },
  // Reject a waiting self-registered account (deletes it). User 2 is not
  // self-registered: admin gets 409, nothing is deleted.
  { method: "post", path: "/api/users/2/tolak", access: "admin" },
  // Lupa password requests (rencana 2026-12-23). The fake has no request rows:
  // admin gets 404 from the service for setujui/tolak (never 401/403).
  { method: "get", path: "/api/permintaan-reset-password", access: "admin" },
  { method: "post", path: "/api/permintaan-reset-password/1/setujui", access: "admin" },
  { method: "post", path: "/api/permintaan-reset-password/1/tolak", access: "admin" },
  // Admin reset with { acak: true }: the server makes a 6-digit temporary password
  // (a body without password and without acak is 400, see tests/lupaPassword.test.js).
  { method: "post", path: "/api/users/2/reset-password", access: "admin", body: { acak: true } },
];

function call(route, token) {
  let req = request(app)[route.method](route.path);
  if (token) req = req.set("Authorization", `Bearer ${token}`);
  if (route.body) req = req.send(route.body);
  return req;
}

const label = (r) => `${r.method.toUpperCase()} ${r.path}`;
const protectedRoutes = ROUTES.filter((r) => r.access !== "public");
const publicRoutes = ROUTES.filter((r) => r.access === "public");
const memberRoutes = ROUTES.filter((r) => r.access === "member");
const adminRoutes = ROUTES.filter((r) => r.access === "admin");
// Every route above member level: admin-only plus capability routes.
const staffRoutes = ROUTES.filter((r) => r.access !== "public" && r.access !== "member");

// ---------------------------------------------------------------------------
// Matrix tests
// ---------------------------------------------------------------------------
describe("public routes", () => {
  it.each(publicRoutes.map((r) => [label(r), r]))("%s without token is not 401/403", async (_l, r) => {
    const res = await call(r);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });
});

describe("protected routes reject missing / bad tokens", () => {
  const badTokens = ["forged", "forgedRoleClaim", "expired", "garbage", "unknownUser", "inactiveMember", "inactiveAdmin"];

  it.each(protectedRoutes.map((r) => [label(r), r]))("%s without token -> 401", async (_l, r) => {
    const res = await call(r);
    expect(res.status).toBe(401);
  });

  const cases = protectedRoutes.flatMap((r) => badTokens.map((t) => [label(r), t, r]));
  it.each(cases)("%s with %s token -> 401", async (_l, t, r) => {
    const res = await call(r, TOKENS[t]());
    expect(res.status).toBe(401);
  });

  it.each(protectedRoutes.map((r) => [label(r), r]))(
    "%s with malformed Authorization header -> 401",
    async (_l, r) => {
      const res = await request(app)[r.method](r.path).set("Authorization", TOKENS.admin());
      expect(res.status).toBe(401);
    },
  );
});

describe("member (role 'user') access", () => {
  it.each(memberRoutes.map((r) => [label(r), r]))("%s -> not 401/403", async (_l, r) => {
    const res = await call(r, TOKENS.member());
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it.each(staffRoutes.map((r) => [label(r), r]))("%s -> 403", async (_l, r) => {
    const res = await call(r, TOKENS.member());
    expect(res.status).toBe(403);
  });
});

describe("admin access", () => {
  it.each([...memberRoutes, ...staffRoutes].map((r) => [label(r), r]))(
    "%s -> not 401/403",
    async (_l, r) => {
      const res = await call(r, TOKENS.admin());
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
    },
  );
});

// ---------------------------------------------------------------------------
// Five roles x every protected route (rencana 2026-12-27, T2). The expected
// answer comes from the hand-written KAP_PER_ROLE matrix above.
// ---------------------------------------------------------------------------
describe("five-role route matrix (admin, eo, keuangan, pengurus, member)", () => {
  it("every access value in ROUTES is public, member, admin or a known capability", () => {
    for (const r of ROUTES) {
      expect(["public", "member", "admin", ...ALL_KAP], label(r)).toContain(r.access);
    }
  });

  it("matrix sanity: admin has every capability, member none, staff a strict subset", () => {
    expect(new Set(ALL_KAP).size).toBe(15);
    expect(KAP_PER_ROLE.member).toEqual([]);
    for (const role of ["eo", "keuangan", "pengurus"]) {
      for (const k of KAP_PER_ROLE[role]) expect(ALL_KAP).toContain(k);
      expect(KAP_PER_ROLE[role].length).toBeLessThan(ALL_KAP.length);
      // Admin-only capabilities are never given to staff.
      for (const k of ["lihatPemainUnverified", "kelolaPemain", "kelolaUser", "ubahStatusEventTerkunci"]) expect(KAP_PER_ROLE[role]).not.toContain(k);
    }
  });

  const cases = protectedRoutes.flatMap((r) =>
    FIVE_ROLES.map((role) => [label(r), role, bolehAkses(role, r.access) ? "allowed" : "403", r]),
  );
  it.each(cases)("%s as %s -> %s", async (_l, role, expected, r) => {
    const res = await call(r, TOKENS[role]());
    expect(res.status).not.toBe(401);
    if (expected === "403") {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "You do not have permission to perform this action." });
    } else {
      expect(res.status).not.toBe(403);
    }
  });

  it("each staff role is refused on at least one capability route and every admin-only route", () => {
    for (const role of ["eo", "keuangan", "pengurus"]) {
      expect(staffRoutes.some((r) => r.access !== "admin" && !bolehAkses(role, r.access))).toBe(true);
      for (const r of adminRoutes) expect(bolehAkses(role, r.access)).toBe(false);
    }
  });

  const kelolaEventRoutes = ROUTES.filter((r) => r.access === "kelolaEvent");
  it("there are kelolaEvent routes to check", () => {
    expect(kelolaEventRoutes.length).toBeGreaterThan(20);
  });
  it.each(kelolaEventRoutes.map((r) => [label(r), r]))(
    "%s with a member token claiming role 'eo' -> 403 (role from DB)",
    async (_l, r) => {
      const res = await call(r, TOKENS.memberClaimsEo());
      expect(res.status).toBe(403);
    },
  );

  it("a member token claiming 'eo' is also refused on the other staff routes", async () => {
    for (const r of staffRoutes) {
      const res = await call(r, TOKENS.memberClaimsEo());
      expect(res.status, label(r)).toBe(403);
    }
  });
});

// ---------------------------------------------------------------------------
// Every route registered in server.js has a ROUTES row with the same access
// (read from the source, so a new route without a row fails here).
// ---------------------------------------------------------------------------
describe("ROUTES covers every route of server.js", () => {
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  // KAP constant -> capability name, written out by hand (see KAP_PER_ROLE).
  const KAP_CONST = {
    LIHAT_EVENT_DRAFT: "lihatEventDraft",
    KELOLA_EVENT: "kelolaEvent",
    LIHAT_DATA_PESERTA_INTERNAL: "lihatDataPesertaInternal",
    LIHAT_PEMBAYARAN: "lihatPembayaran",
    UBAH_PEMBAYARAN: "ubahPembayaran",
    KELOLA_KEUANGAN: "kelolaKeuangan",
    LIHAT_LAPORAN_KEUANGAN: "lihatLaporanKeuangan",
    KELOLA_MERCHANDISE: "kelolaMerchandise",
    LIHAT_LAPORAN_PO: "lihatLaporanPO",
    LIHAT_NO_HP: "lihatNoHp",
    DRAWING_GENERIK: "drawingGenerik",
    LIHAT_PEMAIN_UNVERIFIED: "lihatPemainUnverified",
    KELOLA_PEMAIN: "kelolaPemain",
    KELOLA_USER: "kelolaUser",
    UBAH_STATUS_EVENT_TERKUNCI: "ubahStatusEventTerkunci",
  };
  const re = /app\.(get|post|put|delete|patch)\(\s*"(\/api[^"]*)",\s*([A-Za-z]+(?:\(KAP\.[A-Z_]+\))?)?/g;
  const declared = [...src.matchAll(re)].map((m) => {
    const mw = m[3] || "";
    let access;
    if (mw === "memberOnly" || mw === "requireAuth") access = "member";
    else if (mw === "adminOnly") access = "admin";
    else if (/^perlu\(KAP\.[A-Z_]+\)$/.test(mw)) access = KAP_CONST[mw.slice(10, -1)];
    // No middleware: the handler follows directly ("async (req" or "(req").
    else if (mw === "async" || mw === "") access = "public";
    else access = `unknown:${mw}`;
    return { method: m[1], path: m[2], access };
  });
  const toRegex = (p) => new RegExp(`^${p.replace(/:[A-Za-z]+/g, "[^/]+")}$`);

  it("found the routes in server.js", () => {
    expect(declared.length).toBeGreaterThan(90);
    expect(declared.filter((d) => d.access.startsWith("unknown"))).toEqual([]);
    expect(src).not.toMatch(/isAdmin\(/);
  });

  it.each(declared.map((d) => [`${d.method.toUpperCase()} ${d.path}`, d]))(
    "%s has a ROUTES row with the same access",
    (_l, d) => {
      const rx = toRegex(d.path);
      // Most specific declared route wins (e.g. /api/events/:id vs /api/events/:id/quota).
      const rows = ROUTES.filter((r) => r.method === d.method && rx.test(r.path.split("?")[0]));
      expect(rows.length, "no ROUTES row").toBeGreaterThan(0);
      for (const r of rows) expect(r.access, label(r)).toBe(d.access);
    },
  );
});

// ---------------------------------------------------------------------------
// Behaviour checks
// ---------------------------------------------------------------------------
describe("player privacy (noHp)", () => {
  it("GET /api/players for member has no noHp", async () => {
    const res = await request(app).get("/api/players").set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const p of res.body.data) expect(p).not.toHaveProperty("noHp");
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });

  it("GET /api/players for admin includes noHp", async () => {
    const res = await request(app).get("/api/players").set("Authorization", `Bearer ${TOKENS.admin()}`);
    expect(res.status).toBe(200);
    for (const p of res.body.data) expect(p).toHaveProperty("noHp");
  });

  it("GET /api/players/1 for member has no noHp", async () => {
    const res = await request(app).get("/api/players/1").set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty("noHp");
  });

  it("GET /api/events/1/participants for member has no nested noHp", async () => {
    const res = await request(app)
      .get("/api/events/1/participants")
      .set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });
});

describe("/api/me", () => {
  it("returns role from DB, not from the token claims", async () => {
    // Valid signature, sub=2 (member) but claims admin
    const token = jwt.sign({ sub: "2", username: "member_dummy", role: "admin", tv: 0 }, TEST_SECRET);
    const res = await request(app).get("/api/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual(sessionUser(USERS[1]));

    const res2 = await request(app).get("/api/users").set("Authorization", `Bearer ${token}`);
    expect(res2.status).toBe(403);
  });

  // Expected capability lists written out by hand (plan table 3.3), sorted.
  const KAP_ADMIN = [
    "drawingGenerik", "kelolaEvent", "kelolaKeuangan", "kelolaMerchandise", "kelolaPemain", "kelolaUser",
    "lihatDataPesertaInternal", "lihatEventDraft", "lihatLaporanKeuangan", "lihatLaporanPO", "lihatNoHp",
    "lihatPemainUnverified", "lihatPembayaran", "ubahPembayaran", "ubahStatusEventTerkunci",
  ];
  const KAP_EO = [
    "drawingGenerik", "kelolaEvent", "kelolaMerchandise", "lihatDataPesertaInternal", "lihatEventDraft",
    "lihatLaporanPO", "lihatNoHp", "lihatPembayaran",
  ];
  const KAP_KEUANGAN = ["kelolaKeuangan", "lihatEventDraft", "lihatLaporanKeuangan", "lihatNoHp", "lihatPembayaran", "ubahPembayaran"];
  const KAP_PENGURUS = ["lihatLaporanKeuangan", "lihatLaporanPO"];

  it.each([
    ["admin_dummy", 1, KAP_ADMIN],
    ["member_dummy", 2, []],
    ["eo_dummy", 10, KAP_EO],
    ["keuangan_dummy", 11, KAP_KEUANGAN],
    ["pengurus_dummy", 12, KAP_PENGURUS],
  ])("GET /api/me for %s includes kapabilitas from the DB role", async (_nama, id, kap) => {
    const u = USERS.find((x) => x.id === id);
    // The token claims admin; the role (and so kapabilitas) must come from the DB.
    const token = jwt.sign({ sub: String(id), username: u.username, role: "admin", tv: 0 }, TEST_SECRET);
    const res = await request(app).get("/api/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ ...sessionUser(u), kapabilitas: kap });
  });

  it.each([
    ["admin_dummy", KAP_ADMIN],
    ["eo_dummy", ["drawingGenerik", "kelolaEvent", "kelolaMerchandise", "lihatDataPesertaInternal", "lihatEventDraft", "lihatLaporanPO", "lihatNoHp", "lihatPembayaran"]],
    ["pengurus_dummy", ["lihatLaporanKeuangan", "lihatLaporanPO"]],
  ])("POST /api/login for %s returns kapabilitas", async (username, kap) => {
    const res = await request(app).post("/api/login").send({ username, password: DUMMY_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.kapabilitas).toEqual(kap);
  });

  it("staff accounts are refused on admin-only routes (/api/users)", async () => {
    for (const id of [10, 11, 12]) {
      const res = await request(app).get("/api/users").set("Authorization", `Bearer ${tokenFor(USERS.find((x) => x.id === id))}`);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "You do not have permission to perform this action." });
    }
  });
});

describe("POST /api/login", () => {
  it("succeeds with valid credentials and returns a verifiable token", async () => {
    const res = await request(app)
      .post("/api/login")
      .send({ username: "member_dummy", password: DUMMY_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toEqual(sessionUser(USERS[1]));
    expect(res.body.user).not.toHaveProperty("passwordHash");
    const payload = jwt.verify(res.body.token, TEST_SECRET);
    expect(String(payload.sub)).toBe("2");

    const me = await request(app).get("/api/me").set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
  });

  it("inactive user -> {success:false}, no token", async () => {
    const res = await request(app)
      .post("/api/login")
      .send({ username: "nonaktif_dummy", password: DUMMY_PASSWORD });
    expect(res.body).toEqual({ success: false });
  });

  it("wrong password -> {success:false}", async () => {
    const res = await request(app).post("/api/login").send({ username: "admin_dummy", password: "salah-dummy" });
    expect(res.body).toEqual({ success: false });
  });

  it("unknown user -> {success:false}", async () => {
    const res = await request(app).post("/api/login").send({ username: "tidak_ada", password: DUMMY_PASSWORD });
    expect(res.body).toEqual({ success: false });
  });

  it("missing body -> {success:false}, not 500", async () => {
    const res = await request(app).post("/api/login");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: false });
  });
});

// ---------------------------------------------------------------------------
// Error responses: no internal error text reaches the client
// ---------------------------------------------------------------------------
describe("error responses", () => {
  const SECRET_DETAIL = "connect ECONNREFUSED db-internal-host:5432";
  const asAdmin = (req) => req.set("Authorization", `Bearer ${TOKENS.admin()}`);
  const asMember = (req) => req.set("Authorization", `Bearer ${TOKENS.member()}`);

  it.each([
    ["get", "/api/players", "player", "findMany", asMember],
    ["get", "/api/players-stats", "player", "count", asMember],
    ["get", "/api/events", "event", "findMany", asMember],
    ["get", "/api/config/colors", "teamColor", "findMany", (r) => r],
    ["post", "/api/events/1/save-teams", "teamAssignment", "deleteMany", asAdmin],
  ])("%s %s: unexpected error -> 500 generic message", async (method, path, model, fn, auth) => {
    fakePrisma[model][fn].mockRejectedValueOnce(new Error(SECRET_DETAIL));
    // F5a: save-teams validates first; player 1 must be a participant to reach deleteMany.
    if (path.endsWith("/save-teams")) {
      fakePrisma.eventParticipant.findMany.mockResolvedValueOnce([
        { playerId: 1, player: { id: 1, nama: "Pemain 1", skillPot: 1 } },
      ]);
    }
    let req = auth(request(app)[method](path));
    if (method === "post") req = req.send({ teams: VALID_SAVE_TEAMS });
    const res = await req;
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error." });
    expect(JSON.stringify(res.body)).not.toContain("ECONNREFUSED");
  });

  it("POST /api/randomize does not send error details", async () => {
    // Dummy config has no jumlah_tim, so randomize() throws.
    const res = await asAdmin(request(app).post("/api/randomize"));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to randomize teams." });
  });

  it("Prisma P2025 on participant delete -> 404 with a safe message", async () => {
    const err = Object.assign(new Error("Record to delete does not exist. " + SECRET_DETAIL), { code: "P2025" });
    // F3: the participant is looked up first (must belong to :eventId).
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 99, eventId: 1 });
    fakePrisma.eventParticipant.delete.mockRejectedValueOnce(err);
    const res = await asAdmin(request(app).delete("/api/events/1/participants/99"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Participant not found" });
  });

  it("F3: participant of another event -> 404, nothing deleted", async () => {
    fakePrisma.eventParticipant.delete.mockClear();
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 99, eventId: 2 });
    const res = await asAdmin(request(app).delete("/api/events/1/participants/99"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Participant not found" });
    expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
  });

  it("validation messages are still sent: event not found on randomize", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(null);
    const res = await asAdmin(request(app).post("/api/events/1/randomize"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Event not found" });
  });

  it("validation messages are still sent: GET unknown event / player", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(null);
    const ev = await asMember(request(app).get("/api/events/42"));
    expect(ev.status).toBe(404);
    expect(ev.body).toEqual({ error: "Event not found" });

    const pl = await asMember(request(app).get("/api/players/42"));
    expect(pl.status).toBe(404);
    expect(pl.body).toEqual({ error: "Player not found" });

    const bad = await asMember(request(app).get("/api/players/abc"));
    expect(bad.status).toBe(404);
    expect(bad.body).toEqual({ error: "Player not found" });
  });

  it("validation messages are still sent: invalid formation on create event", async () => {
    const res = await asAdmin(
      request(app).post("/api/events").send({ judul: "Event Dummy", tglEvent: "2025-01-01", jumlahTim: 2, formasi: "4-4" }),
    );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid formation format. Expected: DEF-MID-FW (e.g., "4-4-2")' });
  });

  it("validation messages are still sent: invalid player data", async () => {
    const res = await asAdmin(request(app).put("/api/players/1").send({ noHp: "123" }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid phone number format. Must start with 08 or +62" });
  });

  it("validation messages are still sent: duplicate participant -> 409", async () => {
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 1 });
    const res = await asAdmin(
      request(app).post("/api/events/1/participants").send({ playerId: 1, posisiUntukEvent: "GK" }),
    );
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Player is already a participant in this event" });
  });

  it("user validation errors still reach the client", async () => {
    const res = await asAdmin(request(app).post("/api/users").send({ username: "a b", password: "password-dummy-1" }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Username may only contain/);
  });
});

describe("PUT /api/players/:id partial update", () => {
  it("does not send noHp to Prisma when the body omits it", async () => {
    fakePrisma.player.update.mockClear();
    const res = await request(app)
      .put("/api/players/1")
      .set("Authorization", `Bearer ${TOKENS.admin()}`)
      .send({ skillPot: 3 });
    expect(res.status).toBe(200);
    expect(fakePrisma.player.update).toHaveBeenCalledTimes(1);
    const { data } = fakePrisma.player.update.mock.calls[0][0];
    expect(data).toEqual({ skillPot: 3 });
    expect(data).not.toHaveProperty("noHp");
  });

  it("clears noHp when the body sends an empty string", async () => {
    fakePrisma.player.update.mockClear();
    await request(app)
      .put("/api/players/1")
      .set("Authorization", `Bearer ${TOKENS.admin()}`)
      .send({ noHp: "" });
    expect(fakePrisma.player.update.mock.calls[0][0].data).toEqual({ noHp: null });
  });
});

// ---------------------------------------------------------------------------
// F2 (T3): mustChangePassword, token revocation (tv), privacy, account links
// ---------------------------------------------------------------------------
const MCP_ALLOWED = new Set(["GET /api/me", "POST /api/me/password", "POST /api/logout"]);

describe("mustChangePassword = true", () => {
  const who = ["mustChangeMember", "mustChangeAdmin"];
  const blocked = protectedRoutes.filter((r) => !MCP_ALLOWED.has(label(r)));
  const allowed = protectedRoutes.filter((r) => MCP_ALLOWED.has(label(r)));

  it("ROUTES contains all three allowed routes", () => {
    expect(allowed.map(label).sort()).toEqual([...MCP_ALLOWED].sort());
  });

  it.each(blocked.flatMap((r) => who.map((t) => [label(r), t, r])))(
    "%s as %s -> 403 MUST_CHANGE_PASSWORD",
    async (_l, t, r) => {
      const res = await call(r, TOKENS[t]());
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
    },
  );

  it.each(allowed.flatMap((r) => who.map((t) => [label(r), t, r])))(
    "%s as %s -> allowed (not 401/403)",
    async (_l, t, r) => {
      const res = await call(r, TOKENS[t]());
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
    },
  );

  it("GET /api/me reports mustChangePassword=true", async () => {
    const res = await request(app).get("/api/me").set("Authorization", `Bearer ${TOKENS.mustChangeMember()}`);
    expect(res.status).toBe(200);
    expect(res.body.user.mustChangePassword).toBe(true);
  });

  it.each([
    ["get", "/api/me?x=1"],
    ["get", "/api/me/"],
    ["post", "/api/logout/"],
  ])("allowed route variant %s %s -> not 403", async (method, path) => {
    const res = await request(app)[method](path).set("Authorization", `Bearer ${TOKENS.mustChangeMember()}`);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it.each([
    ["get", "/api/me/profile?x=/api/me"],
    ["get", "/API/ME/PROFILE"],
    ["get", "/api/players?next=/api/me"],
    ["get", "/api/me/profile/"],
  ])("blocked route variant %s %s -> 403 MUST_CHANGE_PASSWORD", async (method, path) => {
    const res = await request(app)[method](path).set("Authorization", `Bearer ${TOKENS.mustChangeAdmin()}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
  });
});

describe("token version (tv claim)", () => {
  const sign = (claims) => jwt.sign(claims, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
  const sample = ROUTES.filter((r) =>
    ["GET /api/me", "GET /api/players", "GET /api/me/profile", "POST /api/logout", "POST /api/me/password", "GET /api/users"].includes(label(r)),
  );

  it("sample has the expected routes", () => {
    expect(sample).toHaveLength(6);
  });

  const variants = {
    "admin token without tv": () => sign({ sub: "1", username: "admin_dummy", role: "admin" }),
    "member token without tv": () => sign({ sub: "2", username: "member_dummy", role: "user" }),
    "tv as string '0'": () => sign({ sub: "1", username: "admin_dummy", role: "admin", tv: "0" }),
    "tv null": () => sign({ sub: "1", username: "admin_dummy", role: "admin", tv: null }),
    "tv older than tokenVersion (2 < 3)": () => sign({ sub: "8", username: "member_tv3", role: "user", tv: 2 }),
    "tv 0 while tokenVersion is 3": () => sign({ sub: "8", username: "member_tv3", role: "user", tv: 0 }),
    "tv newer than tokenVersion (4 > 3)": () => sign({ sub: "8", username: "member_tv3", role: "user", tv: 4 }),
    "tv newer than tokenVersion (1 > 0)": () => sign({ sub: "1", username: "admin_dummy", role: "admin", tv: 1 }),
  };

  it.each(sample.flatMap((r) => Object.keys(variants).map((v) => [label(r), v, r])))(
    "%s with %s -> 401",
    async (_l, v, r) => {
      const res = await call(r, variants[v]());
      expect(res.status).toBe(401);
    },
  );

  it("matching tv (3 == 3) is accepted", async () => {
    const token = sign({ sub: "8", username: "member_tv3", role: "user", tv: 3 });
    const res = await request(app).get("/api/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it("POST /api/logout bumps tokenVersion of the caller only", async () => {
    fakePrisma.user.update.mockClear();
    const res = await request(app).post("/api/logout").set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(fakePrisma.user.update).toHaveBeenCalledTimes(1);
    const arg = fakePrisma.user.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 2 });
    expect(arg.data).toEqual({ tokenVersion: { increment: 1 } });
  });

  it("POST /api/logout ignores an id in the body", async () => {
    fakePrisma.user.update.mockClear();
    await request(app)
      .post("/api/logout")
      .set("Authorization", `Bearer ${TOKENS.member()}`)
      .send({ id: 1, userId: 1 });
    expect(fakePrisma.user.update.mock.calls[0][0].where).toEqual({ id: 2 });
  });
});

describe("F2 privacy", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);

  it("GET /api/me/profile for a linked member returns their own player with noHp", async () => {
    fakePrisma.player.findUnique.mockClear();
    const res = await as("linkedMember")(request(app).get("/api/me/profile"));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(1);
    expect(res.body.data.nama).toBe("Pemain 1");
    expect(res.body.data.noHp).toBe("080000000001");
    expect(fakePrisma.player.findUnique.mock.calls[0][0].where).toEqual({ id: 1 });
  });

  it.each([
    "/api/me/profile?id=2",
    "/api/me/profile?playerId=2",
    "/api/me/profile?id=2&playerId=2&userId=1",
  ])("%s still returns the caller's own player (1)", async (path) => {
    fakePrisma.player.findUnique.mockClear();
    const res = await as("linkedMember")(request(app).get(path));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(1);
    expect(JSON.stringify(res.body)).not.toContain("080000000002");
    for (const [arg] of fakePrisma.player.findUnique.mock.calls) expect(arg.where).toEqual({ id: 1 });
  });

  // Edit data pemain mandiri (rencana 2026-12-26).
  it("PUT /api/me/profile updates only the caller's own player (1)", async () => {
    fakePrisma.player.update.mockClear();
    const res = await as("linkedMember")(request(app).put("/api/me/profile").send({ nama: "Pemain Satu Baru", posisiDefault: "FW" }));
    expect(res.status).toBe(200);
    expect(fakePrisma.player.update).toHaveBeenCalledTimes(1);
    expect(fakePrisma.player.update.mock.calls[0][0]).toEqual({ where: { id: 1 }, data: { nama: "Pemain Satu Baru", posisiDefault: "FW" } });
    expect(res.body.data.id).toBe(1);
    expect(JSON.stringify(res.body)).not.toContain("080000000002");
  });

  it.each([
    [{ nama: "Pemain Baru", playerId: 2 }],
    [{ nama: "Pemain Baru", id: 2 }],
    [{ noHp: "080000000099" }],
    [{ skillPot: 5 }],
    [{ isActive: false }],
  ])("PUT /api/me/profile with forbidden field %j -> 400, nothing written", async (body) => {
    fakePrisma.player.update.mockClear();
    const res = await as("linkedMember")(request(app).put("/api/me/profile").send(body));
    expect(res.status).toBe(400);
    expect(fakePrisma.player.update).not.toHaveBeenCalled();
  });

  it("PUT /api/me/profile for an account without a player -> 404", async () => {
    fakePrisma.player.update.mockClear();
    const res = await as("member")(request(app).put("/api/me/profile").send({ nama: "Pemain Baru" }));
    expect(res.status).toBe(404);
    expect(fakePrisma.player.update).not.toHaveBeenCalled();
  });

  it("GET /api/me/profile/2 does not return another player's data", async () => {
    // Unknown API path: 404 JSON, no player lookup, no player data.
    fakePrisma.player.findUnique.mockClear();
    const res = await as("linkedMember")(request(app).get("/api/me/profile/2"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found." });
    expect(fakePrisma.player.findUnique).not.toHaveBeenCalled();
    expect(res.text || "").not.toContain("080000000002");
    expect(res.text || "").not.toContain("Pemain 2");
  });

  it("GET /api/me/profile for an unlinked member -> data null", async () => {
    const res = await as("member")(request(app).get("/api/me/profile"));
    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
  });

  it("GET /api/players for (linked) member: no noHp, no account; query has no include", async () => {
    for (const t of ["member", "linkedMember"]) {
      fakePrisma.player.findMany.mockClear();
      const res = await as(t)(request(app).get("/api/players"));
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      for (const p of res.body.data) {
        expect(p).not.toHaveProperty("noHp");
        expect(p).not.toHaveProperty("account");
        expect(p).not.toHaveProperty("user");
      }
      expect(fakePrisma.player.findMany.mock.calls[0][0]).not.toHaveProperty("include");
    }
  });

  it.each(["/api/players/1", "/api/players/2"])("GET %s for linked member: no noHp, no account", async (path) => {
    const res = await as("linkedMember")(request(app).get(path));
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty("noHp");
    expect(res.body.data).not.toHaveProperty("account");
    expect(res.body.data).not.toHaveProperty("user");
  });

  it("GET /api/players for admin has an account field per player", async () => {
    fakePrisma.player.findMany.mockResolvedValueOnce([
      { ...PLAYERS[0], user: { id: 7, username: "member_terhubung", isActive: true } },
      { ...PLAYERS[1], user: null },
    ]);
    const res = await as("admin")(request(app).get("/api/players"));
    expect(res.status).toBe(200);
    expect(res.body.data[0].account).toEqual({ userId: 7, username: "member_terhubung", isActive: true });
    expect(res.body.data[1].account).toBeNull();
    for (const p of res.body.data) {
      expect(p).toHaveProperty("noHp");
      expect(p).not.toHaveProperty("user");
    }
  });
});

describe("F2 account links are admin-only", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);

  it.each(["member", "linkedMember"])("POST /api/players/2/account as %s -> 403, nothing created", async (t) => {
    fakePrisma.user.create.mockClear();
    const res = await as(t)(
      request(app).post("/api/players/2/account").send({ username: "akun_dummy", password: "password-dummy-3" }),
    );
    expect(res.status).toBe(403);
    expect(fakePrisma.user.create).not.toHaveBeenCalled();
  });

  it.each([
    ["member", "/api/users/2"],
    ["linkedMember", "/api/users/7"],
    ["linkedMember", "/api/users/2"],
  ])("PATCH %s %s {playerId:2} -> 403, nothing updated", async (t, path) => {
    fakePrisma.user.update.mockClear();
    const res = await as(t)(request(app).patch(path).send({ playerId: 2 }));
    expect(res.status).toBe(403);
    expect(fakePrisma.user.update).not.toHaveBeenCalled();
  });

  it("POST /api/players/2/account as admin creates a member account with mustChangePassword", async () => {
    fakePrisma.user.create.mockClear();
    const res = await as("admin")(
      request(app).post("/api/players/2/account").send({ username: "akun_dummy", password: "password-dummy-3" }),
    );
    expect(res.status).toBe(201);
    const { data } = fakePrisma.user.create.mock.calls[0][0];
    expect(data).toMatchObject({ username: "akun_dummy", role: "user", playerId: 2, mustChangePassword: true });
  });

  it("POST /api/players/1/account as admin -> 409 (player already linked)", async () => {
    const res = await as("admin")(
      request(app).post("/api/players/1/account").send({ username: "akun_dummy2", password: "password-dummy-3" }),
    );
    expect(res.status).toBe(409);
  });
});

// ---------------------------------------------------------------------------
// F3: self-registration routes (behaviour; ROUTES rows are added separately)
// ---------------------------------------------------------------------------
describe("F3 event registration routes", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const OPEN_EVENT = {
    ...EVENT,
    jenis: "football",
    status: "open",
    tglEvent: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    batasDaftar: null,
    formasi: "2-2-1",
  };

  it("POST /api/events/1/registration uses req.user.playerId, ignores body playerId", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
    fakePrisma.eventParticipant.create.mockClear();
    const res = await as("linkedMember")(
      request(app).post("/api/events/1/registration").send({ posisi: "DEF", playerId: 2 }),
    );
    expect(res.status).toBe(201);
    const { data } = fakePrisma.eventParticipant.create.mock.calls[0][0];
    expect(data).toEqual({ eventId: 1, playerId: 1, posisiUntukEvent: "DEF", didaftarkanOleh: "self" });
  });

  it("member without a linked player -> 400", async () => {
    const res = await as("member")(request(app).post("/api/events/1/registration").send({ posisi: "DEF" }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Your account is not linked to a player." });
  });

  it("registration closed (draft event) -> 409 with reason", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT, status: "draft" });
    const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send({}));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Registration for this event is not open." });
  });

  it("DELETE /api/events/1/registration as unregistered member -> 404", async () => {
    const res = await as("linkedMember")(request(app).delete("/api/events/1/registration"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "You are not registered for this event." });
  });

  it("GET /api/events/1/quota -> data with kuota, statusPendaftaran, terdaftarSaya", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({
      ...OPEN_EVENT,
      participants: [{ id: 1, playerId: 1, posisiUntukEvent: "GK", didaftarkanOleh: "admin" }],
      _count: { assignments: 0 },
    });
    const res = await as("linkedMember")(request(app).get("/api/events/1/quota"));
    expect(res.status).toBe(200);
    expect(res.body.data.kuota.perPosisi.GK).toEqual({ kuota: 2, terisi: 1, sisa: 1 });
    expect(res.body.data.statusPendaftaran).toEqual({ terbuka: true });
    expect(res.body.data.terdaftarSaya).toEqual({ posisi: "GK", didaftarkanOleh: "admin", sudahBayar: false, htmSaya: null });
  });

  it.each([
    ["post", "/api/events/1/registration"],
    ["delete", "/api/events/1/registration"],
    ["get", "/api/events/1/quota"],
  ])("%s %s: no token -> 401, mustChangePassword -> 403", async (method, path) => {
    expect((await request(app)[method](path)).status).toBe(401);
    const res = await as("mustChangeMember")(request(app)[method](path));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
  });
});

// ---------------------------------------------------------------------------
// F3 (T4): access control for self-registration and admin participant routes
// ---------------------------------------------------------------------------
describe("F3 (T4) registration access control", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const DAY = 24 * 3600 * 1000;
  const future = (d = 7) => new Date(Date.now() + d * DAY).toISOString();
  const past = (d = 1) => new Date(Date.now() - d * DAY).toISOString();
  const OPEN_EVENT = {
    ...EVENT,
    participants: [],
    jenis: "football",
    status: "open",
    tglEvent: future(),
    batasDaftar: null,
    formasi: "2-2-1",
    kuota: null,
  };
  const NON_FOOTBALL = { ...OPEN_EVENT, jenis: "non_football", formasi: null, kuota: 10 };
  const F3_ROUTES = [
    ["get", "/api/events/1/quota"],
    ["post", "/api/events/1/registration"],
    ["delete", "/api/events/1/registration"],
  ];
  const resetMocks = () => {
    fakePrisma.event.findUnique.mockClear();
    fakePrisma.player.findUnique.mockClear();
    fakePrisma.eventParticipant.create.mockClear();
    fakePrisma.eventParticipant.update.mockClear();
    fakePrisma.eventParticipant.delete.mockClear();
    fakePrisma.eventParticipant.findUnique.mockClear();
  };

  it("ROUTES contains the three F3 routes with access 'member'", () => {
    const rows = ROUTES.filter((r) => /\/(quota|registration)$/.test(r.path)).map((r) => [r.method, r.path, r.access]);
    expect(rows.sort()).toEqual(F3_ROUTES.map(([m, p]) => [m, p, "member"]).sort());
  });

  describe("token version on F3 routes", () => {
    const sign = (claims) => jwt.sign(claims, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    const stale = {
      "no tv": () => sign({ sub: "7", username: "member_terhubung", role: "user" }),
      "tv 2 < 3": () => sign({ sub: "8", username: "member_tv3", role: "user", tv: 2 }),
      "tv 4 > 3": () => sign({ sub: "8", username: "member_tv3", role: "user", tv: 4 }),
    };
    it.each(F3_ROUTES.flatMap(([m, p]) => Object.keys(stale).map((v) => [m.toUpperCase(), p, v, m])))(
      "%s %s with %s -> 401, nothing written",
      async (_M, path, v, method) => {
        resetMocks();
        const res = await request(app)[method](path).set("Authorization", `Bearer ${stale[v]()}`).send({ posisi: "DEF" });
        expect(res.status).toBe(401);
        expect(fakePrisma.eventParticipant.create).not.toHaveBeenCalled();
        expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
      },
    );
  });

  describe("IDOR / spoofing", () => {
    it.each([
      ["body playerId:2", "/api/events/1/registration", { posisi: "DEF", playerId: 2 }],
      ["body playerId:'2', userId:2, didaftarkanOleh:'admin'", "/api/events/1/registration", { posisi: "DEF", playerId: "2", userId: 2, didaftarkanOleh: "admin" }],
      ["query playerId=2", "/api/events/1/registration?playerId=2", { posisi: "DEF" }],
      ["body eventId:2", "/api/events/1/registration", { posisi: "DEF", eventId: 2 }],
    ])("POST registration with %s registers the caller's own player (1) in event 1", async (_l, path, body) => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
      const res = await as("linkedMember")(request(app).post(path).send(body));
      expect(res.status).toBe(201);
      expect(fakePrisma.eventParticipant.create).toHaveBeenCalledTimes(1);
      const { data } = fakePrisma.eventParticipant.create.mock.calls[0][0];
      expect(data).toEqual({ eventId: 1, playerId: 1, posisiUntukEvent: "DEF", didaftarkanOleh: "self" });
      for (const [arg] of fakePrisma.player.findUnique.mock.calls) expect(arg.where).toEqual({ id: 1 });
    });

    it.each([
      ["no body", "/api/events/1/registration", undefined],
      ["body playerId:2", "/api/events/1/registration", { playerId: 2, participantId: 9 }],
      ["query playerId=2", "/api/events/1/registration?playerId=2&participantId=9", undefined],
    ])("DELETE registration with %s only deletes the caller's own registration", async (_l, path, body) => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
      fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 5, eventId: 1, playerId: 1, posisiUntukEvent: "DEF" });
      let req = as("linkedMember")(request(app).delete(path));
      if (body) req = req.send(body);
      const res = await req;
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(fakePrisma.eventParticipant.findUnique).toHaveBeenCalledTimes(1);
      expect(fakePrisma.eventParticipant.findUnique.mock.calls[0][0].where).toEqual({
        eventId_playerId: { eventId: 1, playerId: 1 },
      });
      expect(fakePrisma.eventParticipant.delete).toHaveBeenCalledTimes(1);
      expect(fakePrisma.eventParticipant.delete.mock.calls[0][0].where).toEqual({ id: 5 });
    });

    const ADMIN_PARTICIPANT_ROUTES = [
      ["post", "/api/events/1/participants", { playerId: 2, posisiUntukEvent: "DEF" }],
      ["post", "/api/events/1/participants", { playerId: 1, posisiUntukEvent: "GK" }],
      ["put", "/api/events/1/participants/1", { posisiUntukEvent: "DEF" }],
      ["put", "/api/events/1/participants/2", { posisiUntukEvent: "FW" }],
      ["delete", "/api/events/1/participants/1", undefined],
      ["delete", "/api/events/1/participants/2", undefined],
    ];
    it.each(
      ADMIN_PARTICIPANT_ROUTES.flatMap(([m, p, b]) =>
        ["member", "linkedMember"].map((t) => [m.toUpperCase(), p, t, m, b]),
      ),
    )("%s %s as %s -> 403, nothing written", async (_M, path, t, method, body) => {
      resetMocks();
      let req = as(t)(request(app)[method](path));
      if (body) req = req.send(body);
      const res = await req;
      expect(res.status).toBe(403);
      expect(fakePrisma.eventParticipant.create).not.toHaveBeenCalled();
      expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
      expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
      expect(fakePrisma.eventParticipant.findUnique).not.toHaveBeenCalled();
    });
  });

  describe("member without a linked player", () => {
    it.each([
      ["member", { posisi: "DEF" }],
      ["member", { posisi: "DEF", playerId: 1 }],
      ["admin", { posisi: "DEF", playerId: 1 }],
    ])("POST registration as %s (no playerId) with %j -> 400, nothing created", async (t, body) => {
      resetMocks();
      const res = await as(t)(request(app).post("/api/events/1/registration").send(body));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Your account is not linked to a player." });
      expect(fakePrisma.eventParticipant.create).not.toHaveBeenCalled();
    });

    it("DELETE registration as unlinked member with body playerId:1 -> 400, nothing deleted", async () => {
      resetMocks();
      const res = await as("member")(request(app).delete("/api/events/1/registration").send({ playerId: 1 }));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Your account is not linked to a player." });
      expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
    });
  });

  describe("privacy of /quota and participant list", () => {
    // Participants as a fuller DB row (with nested player) to check nothing leaks.
    const QUOTA_EVENT = {
      ...OPEN_EVENT,
      participants: [
        { id: 11, playerId: 2, posisiUntukEvent: "DEF", didaftarkanOleh: "self", player: PLAYERS[1] },
        { id: 12, playerId: 3, posisiUntukEvent: "MID", didaftarkanOleh: "admin", player: PLAYERS[2] },
      ],
      _count: { assignments: 0 },
    };

    it.each(["member", "linkedMember"])("GET /quota as %s has no noHp and no other player's data", async (t) => {
      fakePrisma.event.findUnique.mockResolvedValueOnce(JSON.parse(JSON.stringify(QUOTA_EVENT)));
      const res = await as(t)(request(app).get("/api/events/1/quota"));
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain("noHp");
      expect(text).not.toContain("080000000002");
      expect(text).not.toContain("080000000003");
      expect(text).not.toContain("Pemain 2");
      expect(text).not.toContain("Pemain 3");
      expect(res.body.data).not.toHaveProperty("participants");
      // Not registered themselves -> null, even though others are registered.
      expect(res.body.data.terdaftarSaya).toBeNull();
      expect(res.body.data.kuota.terisi).toBe(2);
    });

    it("GET /quota terdaftarSaya belongs to the caller only (?playerId=2 is ignored)", async () => {
      fakePrisma.event.findUnique.mockResolvedValueOnce({
        ...JSON.parse(JSON.stringify(QUOTA_EVENT)),
        participants: [
          ...QUOTA_EVENT.participants,
          { id: 13, playerId: 1, posisiUntukEvent: "GK", didaftarkanOleh: "self", player: PLAYERS[0] },
        ],
      });
      const res = await as("linkedMember")(request(app).get("/api/events/1/quota?playerId=2"));
      expect(res.status).toBe(200);
      expect(res.body.data.terdaftarSaya).toEqual({ posisi: "GK", didaftarkanOleh: "self", sudahBayar: false, htmSaya: null });
      expect(JSON.stringify(res.body)).not.toContain("noHp");
    });

    it("GET /quota for linked member not registered (playerId 2 is) -> terdaftarSaya null", async () => {
      fakePrisma.event.findUnique.mockResolvedValueOnce(JSON.parse(JSON.stringify(QUOTA_EVENT)));
      const res = await as("linkedMember")(request(app).get("/api/events/1/quota?playerId=2"));
      expect(res.status).toBe(200);
      expect(res.body.data.terdaftarSaya).toBeNull();
    });

    it.each(["member", "linkedMember"])("GET /participants as %s has no noHp of any player", async (t) => {
      fakePrisma.event.findUnique.mockResolvedValueOnce({
        ...JSON.parse(JSON.stringify(EVENT)),
        participants: [
          { id: 1, playerId: 1, posisiUntukEvent: "GK", player: PLAYERS[0] },
          { id: 2, playerId: 2, posisiUntukEvent: "DEF", player: PLAYERS[1] },
          { id: 3, playerId: 3, posisiUntukEvent: "MID", player: PLAYERS[2] },
        ],
      });
      const res = await as(t)(request(app).get("/api/events/1/participants"));
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain("noHp");
      for (const p of PLAYERS) expect(text).not.toContain(p.noHp);
    });

    it("POST registration response for member has no noHp", async () => {
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
      fakePrisma.eventParticipant.create.mockResolvedValueOnce({
        id: 20, eventId: 1, playerId: 1, posisiUntukEvent: "DEF", didaftarkanOleh: "self", player: PLAYERS[0],
      });
      const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send({ posisi: "DEF" }));
      expect(res.status).toBe(201);
      expect(res.body.data.playerId).toBe(1);
      expect(JSON.stringify(res.body)).not.toContain("noHp");
    });
  });

  describe("admin with a linked player", () => {
    it("POST registration as admin (playerId 3) -> 201, registers player 3 as 'self'", async () => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
      const res = await as("linkedAdmin")(
        request(app).post("/api/events/1/registration").send({ posisi: "MID", playerId: 2 }),
      );
      expect(res.status).toBe(201);
      const { data } = fakePrisma.eventParticipant.create.mock.calls[0][0];
      expect(data).toEqual({ eventId: 1, playerId: 3, posisiUntukEvent: "MID", didaftarkanOleh: "self" });
    });

    it("DELETE registration as admin (playerId 3) deletes only own registration", async () => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
      fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 30, eventId: 1, playerId: 3, posisiUntukEvent: "MID" });
      const res = await as("linkedAdmin")(request(app).delete("/api/events/1/registration").send({ playerId: 2 }));
      expect(res.status).toBe(200);
      expect(fakePrisma.eventParticipant.findUnique.mock.calls[0][0].where).toEqual({
        eventId_playerId: { eventId: 1, playerId: 3 },
      });
      expect(fakePrisma.eventParticipant.delete.mock.calls[0][0].where).toEqual({ id: 30 });
    });

    it("GET /quota as admin (playerId 3) shows own registration", async () => {
      fakePrisma.event.findUnique.mockResolvedValueOnce({
        ...OPEN_EVENT,
        participants: [{ id: 30, playerId: 3, posisiUntukEvent: "MID", didaftarkanOleh: "self" }],
        _count: { assignments: 0 },
      });
      const res = await as("linkedAdmin")(request(app).get("/api/events/1/quota"));
      expect(res.status).toBe(200);
      expect(res.body.data.terdaftarSaya).toEqual({ posisi: "MID", didaftarkanOleh: "self", sudahBayar: false, htmSaya: null });
    });
  });

  describe("registration window and event type", () => {
    it.each(["draft", "closed", "completed", undefined, "OPEN"])(
      "POST registration on event with status %s -> 409 not open, nothing created",
      async (status) => {
        resetMocks();
        fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT, status });
        const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send({ posisi: "DEF" }));
        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: "Registration for this event is not open." });
        expect(fakePrisma.eventParticipant.create).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["batasDaftar in the past", { batasDaftar: past(), tglEvent: future() }],
      ["batasDaftar null, tglEvent in the past", { batasDaftar: null, tglEvent: past() }],
      ["batasDaftar = now - 1s", { batasDaftar: new Date(Date.now() - 1000).toISOString(), tglEvent: future() }],
    ])("POST registration with %s -> 409 deadline passed", async (_l, dates) => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT, ...dates });
      const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send({ posisi: "DEF" }));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: "The registration deadline has passed." });
      expect(fakePrisma.eventParticipant.create).not.toHaveBeenCalled();
    });

    it("POST registration before batasDaftar (in the future) -> 201", async () => {
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT, batasDaftar: future(1), tglEvent: future(7) });
      const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send({ posisi: "DEF" }));
      expect(res.status).toBe(201);
    });

    it.each([
      ["closed", { status: "closed" }, "Registration for this event is not open."],
      ["past deadline", { batasDaftar: past() }, "The registration deadline has passed."],
    ])("DELETE registration on %s event -> 409, nothing deleted", async (_l, patch, msg) => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT, ...patch });
      fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 5, eventId: 1, playerId: 1, posisiUntukEvent: "DEF" });
      const res = await as("linkedMember")(request(app).delete("/api/events/1/registration"));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: msg });
      expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
    });

    it.each([
      ["without posisi", {}],
      ["with posisi DEF (ignored)", { posisi: "DEF" }],
    ])("non-football %s -> 201, posisiUntukEvent null", async (_l, body) => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...NON_FOOTBALL });
      const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send(body));
      expect(res.status).toBe(201);
      const { data } = fakePrisma.eventParticipant.create.mock.calls[0][0];
      expect(data).toEqual({ eventId: 1, playerId: 1, posisiUntukEvent: null, didaftarkanOleh: "self" });
    });

    it("non-football with full kuota -> 409 quota full", async () => {
      resetMocks();
      fakePrisma.event.findUnique.mockResolvedValueOnce({ ...NON_FOOTBALL, kuota: 1 });
      fakePrisma.eventParticipant.findMany.mockResolvedValueOnce([{ id: 11, playerId: 2, posisiUntukEvent: null }]);
      const res = await as("linkedMember")(request(app).post("/api/events/1/registration").send({}));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: "Event quota is full." });
      expect(fakePrisma.eventParticipant.create).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// Unknown API paths: 404 JSON, never the SPA index.html
// ---------------------------------------------------------------------------
describe("unknown /api paths", () => {
  const UNKNOWN = [
    ["get", "/api"],
    ["get", "/api/"],
    ["get", "/api/tidak-ada"],
    ["get", "/api/users/1/tidak-ada"],
    ["post", "/api/tidak-ada"],
    ["delete", "/api/me"],
    ["put", "/api/users/2"],
    ["get", "/API/Tidak-Ada"],
    ["get", "/api/tidak-ada?x=1"],
  ];
  const callers = [null, "member", "admin", "mustChangeMember", "mustChangeAdmin", "garbage"];

  it.each(UNKNOWN.flatMap(([m, p]) => callers.map((t) => [m.toUpperCase(), p, t ?? "no token", m, t])))(
    "%s %s as %s -> 404 { error: 'Not found.' } (JSON)",
    async (_M, path, _l, method, t) => {
      let req = request(app)[method](path);
      if (t) req = req.set("Authorization", `Bearer ${TOKENS[t]()}`);
      const res = await req;
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/application\/json/);
      expect(res.body).toEqual({ error: "Not found." });
    },
  );

  it.each(["/", "/events", "/profile", "/apix", "/api-docs"])("non-API path %s still serves index.html", async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
  });
});

// ---------------------------------------------------------------------------
// Admin cannot reset their own password via /api/users/:id/reset-password
// ---------------------------------------------------------------------------
describe("POST /api/users/:id/reset-password on self", () => {
  it("admin targeting own id -> 400, nothing updated", async () => {
    fakePrisma.user.update.mockClear();
    const res = await request(app)
      .post("/api/users/1/reset-password")
      .set("Authorization", `Bearer ${TOKENS.admin()}`)
      .send({ password: "password-dummy-2" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Use your profile to change your own password." });
    expect(fakePrisma.user.update).not.toHaveBeenCalled();
  });

  it("admin targeting another user -> 200", async () => {
    const res = await request(app)
      .post("/api/users/2/reset-password")
      .set("Authorization", `Bearer ${TOKENS.admin()}`)
      .send({ password: "password-dummy-2" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});

// ---------------------------------------------------------------------------
// F3 review: draft events are hidden from non-admins; limit capped; P2028
// ---------------------------------------------------------------------------
describe("draft events", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const DRAFT = () => ({ ...JSON.parse(JSON.stringify(EVENT)), status: "draft", _count: { assignments: 0 } });
  const DETAIL_PATHS = ["/api/events/1", "/api/events/1/participants", "/api/events/1/teams", "/api/events/1/quota"];

  it.each(DETAIL_PATHS.flatMap((p) => ["member", "linkedMember"].map((t) => [p, t])))(
    "GET %s on a draft as %s -> 404 Event not found",
    async (path, t) => {
      fakePrisma.event.findUnique.mockResolvedValueOnce(DRAFT());
      const res = await as(t)(request(app).get(path));
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Event not found" });
      expect(JSON.stringify(res.body)).not.toContain("Event Dummy");
    },
  );

  it.each(DETAIL_PATHS)("GET %s on a draft as admin -> 200", async (path) => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(DRAFT());
    const res = await as("admin")(request(app).get(path));
    expect(res.status).toBe(200);
  });

  it.each(DETAIL_PATHS)("GET %s on an open event as member -> 200", async (path) => {
    const res = await as("member")(request(app).get(path));
    expect(res.status).toBe(200);
  });

  it("GET /api/events as member filters out drafts; admin does not", async () => {
    fakePrisma.event.findMany.mockClear();
    fakePrisma.event.count.mockClear();
    const m = await as("member")(request(app).get("/api/events"));
    expect(m.status).toBe(200);
    expect(fakePrisma.event.findMany.mock.calls[0][0].where).toEqual({ AND: [{ NOT: { status: "draft" } }] });
    expect(fakePrisma.event.count.mock.calls[0][0].where).toEqual({ AND: [{ NOT: { status: "draft" } }] });

    fakePrisma.event.findMany.mockClear();
    const a = await as("admin")(request(app).get("/api/events"));
    expect(a.status).toBe(200);
    expect(fakePrisma.event.findMany.mock.calls[0][0].where).toEqual({});
  });

  it("GET /api/events?status=draft as member matches nothing", async () => {
    fakePrisma.event.findMany.mockClear();
    const res = await as("member")(request(app).get("/api/events?status=draft"));
    expect(res.status).toBe(200);
    expect(fakePrisma.event.findMany.mock.calls[0][0].where).toEqual({ AND: [{ status: "draft" }, { NOT: { status: "draft" } }] });
  });

  it("GET /api/events?limit=1000 is capped at 100", async () => {
    fakePrisma.event.findMany.mockClear();
    const res = await as("admin")(request(app).get("/api/events?limit=1000&offset=5"));
    expect(res.status).toBe(200);
    expect(fakePrisma.event.findMany.mock.calls[0][0].take).toBe(100);
    expect(fakePrisma.event.findMany.mock.calls[0][0].skip).toBe(5);
    expect(res.body.pagination).toMatchObject({ limit: 100, offset: 5 });
  });

  it("DELETE /api/events/:id on a draft (admin) still works", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(DRAFT());
    const res = await as("admin")(request(app).delete("/api/events/1"));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });
});

describe("transaction timeout (Prisma P2028) -> 503", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const p2028 = () =>
    Object.assign(new Error("Transaction API error: Unable to start a transaction in the given time. secret-detail"), {
      code: "P2028",
    });

  it.each([
    ["post", "/api/events/1/registration", "linkedMember", { posisi: "DEF" }],
    ["delete", "/api/events/1/registration", "linkedMember", undefined],
    ["post", "/api/events/1/participants", "admin", { playerId: 2, posisiUntukEvent: "DEF" }],
    ["put", "/api/events/1", "admin", { judul: "Event Dummy", updatedAtAwal: EVENT.updatedAt }],
    ["post", "/api/events/1/save-teams", "admin", { teams: [] }],
  ])("%s %s -> 503 busy, no details", async (method, path, t, body) => {
    // The event lock/load inside the transaction fails as Prisma does when
    // the transaction cannot start or times out.
    fakePrisma.event.findUnique.mockRejectedValueOnce(p2028());
    let req = as(t)(request(app)[method](path));
    if (body) req = req.send(body);
    const res = await req;
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Server is busy, please try again." });
    expect(JSON.stringify(res.body)).not.toContain("secret-detail");
  });
});

// ---------------------------------------------------------------------------
// F4: attendance and leaderboard routes (behaviour; ROUTES rows are above)
// ---------------------------------------------------------------------------
describe("F4: attendance and points routes", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const CLOSED = () => ({ ...JSON.parse(JSON.stringify(EVENT)), status: "closed", tglEvent: "2026-01-01T00:00:00.000Z", nilaiPoin: 10 });

  it("ROUTES contains the four F4 routes with the right access", () => {
    const rows = ROUTES.filter((r) => /\/(attendance|attendance\/confirm|leaderboard)$/.test(r.path)).map((r) => [r.method, r.path, r.access]);
    expect(rows.sort()).toEqual(
      [
        ["get", "/api/events/1/attendance", "kelolaEvent"],
        ["put", "/api/events/1/attendance", "kelolaEvent"],
        ["post", "/api/events/1/attendance/confirm", "kelolaEvent"],
        ["get", "/api/points/leaderboard", "member"],
      ].sort(),
    );
  });

  it("GET /api/points/leaderboard (member) -> 200 without noHp", async () => {
    fakePrisma.pointTransaction.groupBy.mockResolvedValueOnce([{ playerId: 1, _sum: { poin: 10 } }]);
    const res = await as("member")(request(app).get("/api/points/leaderboard"));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ periode: "semua", tahun: null });
    expect(res.body.data.peringkat[0]).toMatchObject({ rank: 1, playerId: 1, nama: "Pemain 1", totalPoin: 10, jumlahHadir: 0 });
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });

  it.each([
    "/api/points/leaderboard?periode=bulan",
    "/api/points/leaderboard?periode=tahun&tahun=20x6",
    "/api/points/leaderboard?periode=tahun&tahun=1999",
    "/api/points/leaderboard?tahun=2026",
    "/api/points/leaderboard?periode=semua&periode=tahun",
  ])("GET %s -> 400 with { error }", async (path) => {
    const res = await as("member")(request(app).get(path));
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe("string");
  });

  it("PUT /api/events/:id/attendance with a participant of another event -> 404, nothing written", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(CLOSED());
    fakePrisma.eventParticipant.findMany.mockResolvedValueOnce([{ id: 5, eventId: 1, hadir: null }]);
    fakePrisma.eventParticipant.update.mockClear();
    const res = await as("admin")(
      request(app).put("/api/events/1/attendance").send({ kehadiran: [{ participantId: 99, hadir: true }] }),
    );
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Participant not found" });
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("PUT /api/events/:id/attendance with a bad body -> 400", async () => {
    const res = await as("admin")(request(app).put("/api/events/1/attendance").send({ kehadiran: [{ participantId: 1, hadir: "ya" }] }));
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe("string");
  });

  it("POST /api/events/:id/attendance/confirm on an open event -> 409", async () => {
    const res = await as("admin")(request(app).post("/api/events/1/attendance/confirm"));
    expect(res.status).toBe(409);
    expect(typeof res.body.error).toBe("string");
  });

  it("GET /api/events/:id/attendance has no noHp", async () => {
    fakePrisma.eventParticipant.findMany.mockResolvedValueOnce([
      { id: 1, playerId: 1, posisiUntukEvent: "GK", hadir: true, hadirDitandaiPada: null, player: { id: 1, nama: "Pemain 1", isActive: true } },
    ]);
    const res = await as("admin")(request(app).get("/api/events/1/attendance"));
    expect(res.status).toBe(200);
    expect(res.body.data.peserta[0]).toMatchObject({ participantId: 1, nama: "Pemain 1", hadir: true, poin: 0 });
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });

  it("DELETE /api/events/:id after attendance is confirmed -> 409", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...CLOSED(), kehadiranDikonfirmasiPada: "2026-01-02T00:00:00.000Z" });
    fakePrisma.event.delete.mockClear();
    const res = await as("admin")(request(app).delete("/api/events/1"));
    expect(res.status).toBe(409);
    expect(fakePrisma.event.delete).not.toHaveBeenCalled();
  });

  it("DELETE /api/events/:id/participants/:pid with points -> 409", async () => {
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 1, eventId: 1, playerId: 1 });
    fakePrisma.pointTransaction.count.mockResolvedValueOnce(1);
    fakePrisma.eventParticipant.delete.mockClear();
    const res = await as("admin")(request(app).delete("/api/events/1/participants/1"));
    expect(res.status).toBe(409);
    expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// F4 (penguji): extra HTTP checks for leaderboard query, P2003 and status lock
// ---------------------------------------------------------------------------
describe("F4: extra HTTP checks", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const CONFIRMED = () => ({
    ...JSON.parse(JSON.stringify(EVENT)),
    jenis: "football",
    formasi: "2-2-1",
    status: "closed",
    tglEvent: "2026-01-01T00:00:00.000Z",
    nilaiPoin: 10,
    kehadiranDikonfirmasiPada: "2026-01-02T00:00:00.000Z",
  });

  it.each([
    "/api/points/leaderboard?periode=tahun&tahun=2025&tahun=2026",
    "/api/points/leaderboard?periode=tahun&tahun=2026%3BDROP%20TABLE%20players",
    "/api/points/leaderboard?periode=tahun&tahun=2026'%20OR%20'1'%3D'1",
    "/api/points/leaderboard?periode=tahun&tahun=2101",
    "/api/points/leaderboard?periode=tahun&tahun=0x7E9",
    "/api/points/leaderboard?periode=SEMUA",
  ])("GET %s -> 400, database not queried", async (path) => {
    fakePrisma.pointTransaction.groupBy.mockClear();
    const res = await as("member")(request(app).get(path));
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe("string");
    expect(fakePrisma.pointTransaction.groupBy).not.toHaveBeenCalled();
  });

  it.each([
    ["/api/points/leaderboard?periode=tahun&tahun=2100", 2100],
    ["/api/points/leaderboard?periode=tahun&tahun=2000", 2000],
    // Express 5 'simple' query parser: bracket keys are not objects, so they are ignored.
    ["/api/points/leaderboard?periode[$ne]=x", null],
  ])("GET %s -> 200 (tahun %s)", async (path, tahun) => {
    const res = await as("member")(request(app).get(path));
    expect(res.status).toBe(200);
    expect(res.body.data.tahun).toBe(tahun);
  });

  it("GET /api/points/leaderboard?periode=tahun as mustChangeMember -> 403 MUST_CHANGE_PASSWORD", async () => {
    const res = await as("mustChangeMember")(request(app).get("/api/points/leaderboard?periode=tahun"));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
  });

  it("DELETE /api/events/:id when the delete hits a FK violation (P2003) -> 409, not 500", async () => {
    fakePrisma.event.delete.mockRejectedValueOnce(Object.assign(new Error("Foreign key constraint failed on point_transactions"), { code: "P2003" }));
    const res = await as("admin")(request(app).delete("/api/events/1"));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/cannot be deleted/);
    expect(JSON.stringify(res.body)).not.toContain("point_transactions");
  });

  it.each(["open", "draft"])("PUT /api/events/:id status=%s on a confirmed event -> 409", async (status) => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(CONFIRMED());
    fakePrisma.event.update.mockClear();
    const res = await as("admin")(request(app).put("/api/events/1").send({ status, updatedAtAwal: EVENT.updatedAt }));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/status can only be closed or completed/);
    expect(fakePrisma.event.update).not.toHaveBeenCalled();
  });

  it("GET /api/events/:id/attendance for an unknown event -> 404", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(null);
    const res = await as("admin")(request(app).get("/api/events/999/attendance"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Event not found" });
  });

  it("POST /api/events/:id/attendance/confirm as member -> 403 and nothing written", async () => {
    fakePrisma.pointTransaction.createMany.mockClear();
    fakePrisma.eventParticipant.updateMany.mockClear();
    const res = await as("member")(request(app).post("/api/events/1/attendance/confirm"));
    expect(res.status).toBe(403);
    expect(fakePrisma.pointTransaction.createMany).not.toHaveBeenCalled();
    expect(fakePrisma.eventParticipant.updateMany).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// F4 (penguji): BUG found, kept skipped until fixed (do not change production
// code from the tester role). See the report for details.
// ---------------------------------------------------------------------------
describe("F4: attendance before confirmation is not visible to members", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const UNCONFIRMED = () => ({
    ...JSON.parse(JSON.stringify(EVENT)),
    status: "closed",
    kehadiranDikonfirmasiPada: null,
    participants: [
      {
        id: 1, eventId: 1, playerId: 2, posisiUntukEvent: "DEF",
        hadir: false, hadirDitandaiPada: "2026-01-01T01:00:00.000Z", hadirDitandaiOleh: 1,
        player: PLAYERS[1],
      },
    ],
  });

  // Fixed (F4): GET /api/events/:id and /participants used to return the
  // EventParticipant rows as-is. services/attendancePrivacy.js now hides hadir
  // until kehadiranDikonfirmasiPada is set (same rule as memberService) and
  // never sends hadirDitandaiPada / hadirDitandaiOleh / kehadiranDikonfirmasiOleh
  // to non-admins.
  it.each(["/api/events/1/participants", "/api/events/1"])("GET %s as member hides hadir before confirmation", async (path) => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(UNCONFIRMED());
    const res = await as("member")(request(app).get(path));
    expect(res.status).toBe(200);
    const rows = Array.isArray(res.body.data) ? res.body.data : res.body.data.participants;
    expect(rows[0].hadir ?? null).toBeNull();
    expect(rows[0]).not.toHaveProperty("hadirDitandaiOleh");
    expect(rows[0]).not.toHaveProperty("hadirDitandaiPada");
    expect(rows[0].player).not.toHaveProperty("noHp");
  });

  it.each(["/api/events/1/participants", "/api/events/1"])("GET %s as member shows hadir after confirmation, still without who/when", async (path) => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({
      ...UNCONFIRMED(),
      kehadiranDikonfirmasiPada: "2026-01-01T02:00:00.000Z",
      kehadiranDikonfirmasiOleh: 1,
    });
    const res = await as("member")(request(app).get(path));
    expect(res.status).toBe(200);
    const rows = Array.isArray(res.body.data) ? res.body.data : res.body.data.participants;
    expect(rows[0].hadir).toBe(false);
    expect(rows[0]).not.toHaveProperty("hadirDitandaiOleh");
    expect(rows[0]).not.toHaveProperty("hadirDitandaiPada");
    if (!Array.isArray(res.body.data)) {
      expect(res.body.data.kehadiranDikonfirmasiPada).toBe("2026-01-01T02:00:00.000Z");
      expect(res.body.data).not.toHaveProperty("kehadiranDikonfirmasiOleh");
    }
  });

  it("GET /api/events as member never sends kehadiranDikonfirmasiOleh; admin does", async () => {
    const row = { ...EVENT, participants: undefined, kehadiranDikonfirmasiPada: "2026-01-01T02:00:00.000Z", kehadiranDikonfirmasiOleh: 1 };
    fakePrisma.event.findMany.mockResolvedValueOnce([row]);
    const m = await as("member")(request(app).get("/api/events"));
    expect(m.status).toBe(200);
    expect(m.body.events[0]).not.toHaveProperty("kehadiranDikonfirmasiOleh");
    expect(m.body.events[0].kehadiranDikonfirmasiPada).toBe("2026-01-01T02:00:00.000Z");
    expect(m.body).toHaveProperty("pagination");

    fakePrisma.event.findMany.mockResolvedValueOnce([row]);
    const a = await as("admin")(request(app).get("/api/events"));
    expect(a.body.events[0].kehadiranDikonfirmasiOleh).toBe(1);
  });

  it("GET /api/events/:id/teams as member carries no attendance fields", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({
      ...UNCONFIRMED(),
      assignments: [{ teamNumber: 1, teamColor: "Merah", posisi: "DEF", player: PLAYERS[1] }],
    });
    const res = await as("member")(request(app).get("/api/events/1/teams"));
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/hadir|kehadiran|noHp/);
  });

  it("admin sees hadirDitandaiOleh and kehadiranDikonfirmasiOleh", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...UNCONFIRMED(), kehadiranDikonfirmasiOleh: 1 });
    const res = await as("admin")(request(app).get("/api/events/1"));
    expect(res.status).toBe(200);
    expect(res.body.data.kehadiranDikonfirmasiOleh).toBe(1);
    expect(res.body.data.participants[0].hadirDitandaiOleh).toBe(1);
    expect(res.body.data.participants[0].hadir).toBe(false);
  });

  it("admin still sees the marks before confirmation", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(UNCONFIRMED());
    const res = await as("admin")(request(app).get("/api/events/1/participants"));
    expect(res.status).toBe(200);
    expect(res.body.data[0].hadir).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// F5a: event drawing (randomize / save-teams) at the route level
// ---------------------------------------------------------------------------
describe("F5a: event drawing routes", () => {
  const asAdmin = (req) => req.set("Authorization", `Bearer ${TOKENS.admin()}`);
  const footballEvent = (participants) => ({
    ...JSON.parse(JSON.stringify(EVENT)),
    jenis: "football",
    formasi: "1-0-0",
    jumlahTim: 2,
    jumlahGk: 1,
    jumlahDef: 1,
    jumlahMid: 0,
    jumlahFw: 0,
    participants,
  });

  it("POST /api/events/:id/randomize returns { teams, cadangan } without noHp", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(
      footballEvent([
        { id: 1, playerId: 1, posisiUntukEvent: "GK", player: PLAYERS[0] },
        { id: 2, playerId: 2, posisiUntukEvent: "DEF", player: PLAYERS[1] },
        { id: 3, playerId: 3, posisiUntukEvent: null, player: PLAYERS[2] },
      ]),
    );
    const res = await asAdmin(request(app).post("/api/events/1/randomize"));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(["cadangan", "teams"]);
    expect(res.body.data.teams).toHaveLength(2);
    expect(res.body.data.cadangan.map((p) => p.id)).toEqual([3]);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("noHp");
    for (const p of PLAYERS) expect(text).not.toContain(p.noHp);
  });

  it("POST /api/events/:id/save-teams with { teams: [] } -> 400, nothing written", async () => {
    fakePrisma.teamAssignment.deleteMany.mockClear();
    fakePrisma.teamAssignment.createMany.mockClear();
    const res = await asAdmin(request(app).post("/api/events/1/save-teams").send({ teams: [] }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "At least one team is required." });
    expect(fakePrisma.teamAssignment.deleteMany).not.toHaveBeenCalled();
    expect(fakePrisma.teamAssignment.createMany).not.toHaveBeenCalled();
  });

  it("POST /api/events/:id/save-teams with a non-participant -> 400", async () => {
    const res = await asAdmin(request(app).post("/api/events/1/save-teams").send({ teams: VALID_SAVE_TEAMS }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Player 1 is not a participant of this event." });
  });

  it("POST /api/events/:id/save-teams success -> GET /teams format, open event closed", async () => {
    fakePrisma.event.update.mockClear();
    fakePrisma.eventParticipant.findMany.mockResolvedValueOnce([
      { playerId: 1, player: { id: 1, nama: "Pemain 1", skillPot: 1 } },
    ]);
    const res = await asAdmin(request(app).post("/api/events/1/save-teams").send({ teams: VALID_SAVE_TEAMS }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: [
        { teamNumber: 1, teamColor: "Merah", players: { GK: [{ id: 1, nama: "Pemain 1", skillPot: 1, pot: 1 }], DEF: [], MID: [], FW: [] } },
      ],
    });
    expect(fakePrisma.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { status: "closed" } });
  });
});

// ---------------------------------------------------------------------------
// F5a (penguji): route-level gaps for save-teams / GET teams
// ---------------------------------------------------------------------------
describe("F5a: save-teams / teams route gaps", () => {
  const asAdmin = (req) => req.set("Authorization", `Bearer ${TOKENS.admin()}`);
  const asMember = (req) => req.set("Authorization", `Bearer ${TOKENS.member()}`);

  it("raw JSON with a '__proto__' position key -> 400, nothing written, prototype not polluted", async () => {
    fakePrisma.teamAssignment.deleteMany.mockClear();
    fakePrisma.teamAssignment.createMany.mockClear();
    fakePrisma.eventParticipant.findMany.mockResolvedValueOnce([
      { playerId: 1, player: { id: 1, nama: "Pemain 1", skillPot: 1 } },
    ]);
    const raw =
      '{"teams":[{"teamId":1,"teamColor":"Merah","players":{"__proto__":[{"id":1}],"GK":[]}},' +
      '{"teamId":2,"teamColor":"Hitam","players":{"GK":[]}}]}';
    const res = await asAdmin(request(app).post("/api/events/1/save-teams"))
      .set("Content-Type", "application/json")
      .send(raw);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Unknown position. Allowed: GK, DEF, MID, FW." });
    expect(fakePrisma.teamAssignment.deleteMany).not.toHaveBeenCalled();
    expect(fakePrisma.teamAssignment.createMany).not.toHaveBeenCalled();
    expect({}.GK).toBeUndefined();
  });

  it("malformed JSON body -> 4xx, never 500", async () => {
    const res = await asAdmin(request(app).post("/api/events/1/save-teams"))
      .set("Content-Type", "application/json")
      .send('{"teams":[');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  it("{ teams: \"x\" } / { } -> 400 Invalid teams data", async () => {
    for (const body of [{ teams: "x" }, {}, { teams: null }]) {
      const res = await asAdmin(request(app).post("/api/events/1/save-teams")).send(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Invalid teams data." });
    }
  });

  // Regression: in Express 5 req.body is undefined when no JSON body is sent;
  // the route must fall back to {} and answer 400, not crash with 500.
  it("save-teams without a JSON body -> 400 Invalid teams data", async () => {
    const res = await asAdmin(request(app).post("/api/events/1/save-teams"));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid teams data." });
    const res2 = await asAdmin(request(app).post("/api/events/1/save-teams"))
      .set("Content-Type", "text/plain")
      .send("teams");
    expect(res2.status).toBe(400);
    expect(res2.body).toEqual({ error: "Invalid teams data." });
  });

  it("admin write routes without a JSON body never crash with 500", async () => {
    const calls = [
      () => request(app).post("/api/players"),
      () => request(app).put("/api/players/1"),
      () => request(app).post("/api/players/1/account"),
      () => request(app).post("/api/events"),
      () => request(app).put("/api/events/1"),
      () => request(app).put("/api/events/1/attendance"),
      () => request(app).post("/api/users"),
    ];
    for (const make of calls) {
      const res = await asAdmin(make());
      expect(res.status).toBeLessThan(500);
      if (res.status >= 400) expect(typeof res.body.error).toBe("string");
    }
  });

  it("save-teams with a non-numeric id -> 404", async () => {
    const res = await asAdmin(request(app).post("/api/events/abc/save-teams")).send({ teams: VALID_SAVE_TEAMS });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Event not found" });
  });

  it("member cannot save teams or randomize (403), nothing written", async () => {
    fakePrisma.teamAssignment.deleteMany.mockClear();
    const a = await asMember(request(app).post("/api/events/1/save-teams")).send({ teams: VALID_SAVE_TEAMS });
    const b = await asMember(request(app).post("/api/events/1/randomize"));
    expect(a.status).toBe(403);
    expect(b.status).toBe(403);
    expect(fakePrisma.teamAssignment.deleteMany).not.toHaveBeenCalled();
  });

  it("GET /api/events/:id/teams as member: only id/nama/skillPot per player, no noHp", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({
      ...JSON.parse(JSON.stringify(EVENT)),
      status: "closed",
      assignments: [
        { teamNumber: 1, teamColor: "Merah", posisi: "GK", player: PLAYERS[0] },
        { teamNumber: 2, teamColor: "Hitam", posisi: "DEF", player: PLAYERS[1] },
      ],
    });
    const res = await asMember(request(app).get("/api/events/1/teams"));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    for (const t of res.body.data) {
      for (const p of Object.values(t.players).flat()) {
        expect(Object.keys(p).sort()).toEqual(["id", "nama", "skillPot"]);
      }
    }
    const text = JSON.stringify(res.body);
    for (const p of PLAYERS) expect(text).not.toContain(p.noHp);
  });
});

// ---------------------------------------------------------------------------
// F5b: matches, goals/cards and MOTM routes (ROUTES rows are above)
// ---------------------------------------------------------------------------
describe("F5b: pertandingan routes", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const F5B_ROUTES = [
    ["get", "/api/events/1/pertandingan", "member"],
    ["post", "/api/events/1/pertandingan", "kelolaEvent"],
    ["post", "/api/events/1/pertandingan/round-robin", "kelolaEvent"],
    ["put", "/api/events/1/pertandingan/1", "kelolaEvent"],
    ["delete", "/api/events/1/pertandingan/1", "kelolaEvent"],
    ["post", "/api/events/1/pertandingan/1/kejadian", "kelolaEvent"],
    ["delete", "/api/events/1/pertandingan/1/kejadian/1", "kelolaEvent"],
    ["put", "/api/events/1/motm", "kelolaEvent"],
    ["get", "/api/events/1/motm/voting", "member"],
    ["post", "/api/events/1/motm/vote", "member"],
    ["post", "/api/events/1/motm/voting/tutup", "kelolaEvent"],
  ];
  const PLAYED = () => ({
    ...JSON.parse(JSON.stringify(EVENT)),
    status: "closed",
    jenis: "football",
    tglEvent: "2026-01-01T00:00:00.000Z",
  });

  it("ROUTES contains every F5b route with the right access", () => {
    const rows = ROUTES.filter((r) => /\/(pertandingan|motm)(\/|$)/.test(r.path)).map((r) => [r.method, r.path, r.access]);
    expect(rows.sort()).toEqual([...F5B_ROUTES].sort());
  });

  it("GET on a draft event as member -> 404; as admin -> 200", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...PLAYED(), status: "draft" });
    const m = await as("member")(request(app).get("/api/events/1/pertandingan"));
    expect(m.status).toBe(404);
    expect(m.body).toEqual({ error: "Event not found" });
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...PLAYED(), status: "draft" });
    const a = await as("admin")(request(app).get("/api/events/1/pertandingan"));
    expect(a.status).toBe(200);
  });

  it("GET as member: players only { id, nama } even if the DB returned more (no noHp / skillPot)", async () => {
    const full = (i) => ({ ...PLAYERS[i - 1] });
    fakePrisma.event.findUnique.mockResolvedValueOnce(PLAYED());
    fakePrisma.pertandingan.findMany.mockResolvedValueOnce([
      {
        id: 1, eventId: 1, urutan: 1, timA: 1, timB: 2, status: "terjadwal", waktuMulai: null,
        kejadian: [
          { id: 1, jenis: "gol", tim: 1, playerId: 1, assistPlayerId: 2, bunuhDiri: false, menit: 5, player: full(1), assistPlayer: full(2) },
        ],
      },
    ]);
    fakePrisma.teamAssignment.findMany.mockResolvedValueOnce([
      { playerId: 1, teamNumber: 1, teamColor: "Merah", player: full(1) },
      { playerId: 2, teamNumber: 1, teamColor: "Merah", player: full(2) },
      { playerId: 3, teamNumber: 2, teamColor: "Hitam", player: full(3) },
    ]);
    fakePrisma.motmEvent.findUnique.mockResolvedValueOnce({ playerId: 3, player: full(3) });
    const res = await as("member")(request(app).get("/api/events/1/pertandingan"));
    expect(res.status).toBe(200);
    expect(res.body.data.pertandingan[0]).toMatchObject({ skorA: 1, skorB: 0 });
    expect(res.body.data.pertandingan[0].kejadian[0].pemain).toEqual({ id: 1, nama: "Pemain 1" });
    expect(res.body.data.motm).toEqual({ id: 3, nama: "Pemain 3" });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("noHp");
    expect(text).not.toContain("skillPot");
    for (const p of PLAYERS) expect(text).not.toContain(p.noHp);
  });

  it.each([
    ["get", "/api/events/abc/pertandingan"],
    ["put", "/api/events/1/pertandingan/1x"],
    ["delete", "/api/events/1/pertandingan/1/kejadian/abc"],
  ])("%s %s with a non-integer id -> 404 { error }", async (method, path) => {
    const res = await as("admin")(request(app)[method](path).send({ status: "selesai" }));
    expect(res.status).toBe(404);
    expect(Object.keys(res.body)).toEqual(["error"]);
  });

  it("IDOR: PUT a match that belongs to another event -> 404, nothing written", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(PLAYED());
    fakePrisma.pertandingan.findUnique.mockResolvedValueOnce({ id: 7, eventId: 2, urutan: 1, timA: 1, timB: 2, status: "terjadwal" });
    fakePrisma.pertandingan.update.mockClear();
    const res = await as("admin")(request(app).put("/api/events/1/pertandingan/7").send({ status: "selesai" }));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Match not found" });
    expect(fakePrisma.pertandingan.update).not.toHaveBeenCalled();
  });

  it("POST a match on an open event -> 409 { error }", async () => {
    fakePrisma.pertandingan.create.mockClear();
    const res = await as("admin")(request(app).post("/api/events/1/pertandingan").send({ timA: 1, timB: 2 }));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Matches can only be scheduled for events with status closed or completed." });
    expect(fakePrisma.pertandingan.create).not.toHaveBeenCalled();
  });

  it("POST save-teams when the event has matches -> 409", async () => {
    fakePrisma.pertandingan.count.mockResolvedValueOnce(2);
    fakePrisma.teamAssignment.createMany.mockClear();
    const res = await as("admin")(request(app).post("/api/events/1/save-teams").send({ teams: VALID_SAVE_TEAMS }));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Teams cannot be saved again because this event already has matches." });
    expect(fakePrisma.teamAssignment.createMany).not.toHaveBeenCalled();
  });

  it("DELETE event with matches -> 409; DELETE participant with matches -> 409", async () => {
    fakePrisma.pertandingan.count.mockResolvedValueOnce(1);
    const del = await as("admin")(request(app).delete("/api/events/1"));
    expect(del.status).toBe(409);
    expect(del.body.error).toMatch(/cannot be deleted/);

    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 1, eventId: 1, playerId: 1, hadir: null });
    fakePrisma.pertandingan.count.mockResolvedValueOnce(1);
    const rm = await as("admin")(request(app).delete("/api/events/1/participants/1"));
    expect(rm.status).toBe(409);
  });

  it("PUT event jumlahTim with matches -> 409", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(PLAYED());
    fakePrisma.pertandingan.count.mockResolvedValueOnce(1);
    fakePrisma.event.update.mockClear();
    const res = await as("admin")(request(app).put("/api/events/1").send({ jumlahTim: 3, updatedAtAwal: EVENT.updatedAt }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBeUndefined(); // the match guard, not the stale form check
    expect(fakePrisma.event.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Dokumentasi event: links to photos/videos (ROUTES rows are above)
// ---------------------------------------------------------------------------
describe("Dokumentasi: dokumentasi routes", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const DOK_ROUTES = [
    ["get", "/api/events/1/dokumentasi", "member"],
    ["post", "/api/events/1/dokumentasi", "kelolaEvent"],
    ["put", "/api/events/1/dokumentasi/1", "kelolaEvent"],
    ["delete", "/api/events/1/dokumentasi/1", "kelolaEvent"],
  ];
  const ROW = (over = {}) => ({
    id: 1,
    eventId: 1,
    url: "https://photos.example.com/album",
    judul: "Album Dummy",
    jenis: "foto",
    urutan: 1,
    dibuatOleh: 1,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...over,
  });

  it("ROUTES contains every dokumentasi route with the right access", () => {
    const rows = ROUTES.filter((r) => /\/dokumentasi(\/|$)/.test(r.path)).map((r) => [r.method, r.path, r.access]);
    expect(rows.sort()).toEqual([...DOK_ROUTES].sort());
  });

  it("member cannot write (403), nothing written", async () => {
    fakePrisma.dokumentasiEvent.create.mockClear();
    fakePrisma.dokumentasiEvent.update.mockClear();
    fakePrisma.dokumentasiEvent.delete.mockClear();
    const a = await as("member")(request(app).post("/api/events/1/dokumentasi")).send({ url: "https://a.example.com/" });
    const b = await as("member")(request(app).put("/api/events/1/dokumentasi/1")).send({ judul: "X" });
    const c = await as("member")(request(app).delete("/api/events/1/dokumentasi/1"));
    expect([a.status, b.status, c.status]).toEqual([403, 403, 403]);
    expect(fakePrisma.dokumentasiEvent.create).not.toHaveBeenCalled();
    expect(fakePrisma.dokumentasiEvent.update).not.toHaveBeenCalled();
    expect(fakePrisma.dokumentasiEvent.delete).not.toHaveBeenCalled();
  });

  it("GET on a draft event as member -> 404; as admin -> 200", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...JSON.parse(JSON.stringify(EVENT)), status: "draft" });
    const m = await as("member")(request(app).get("/api/events/1/dokumentasi"));
    expect(m.status).toBe(404);
    expect(m.body).toEqual({ error: "Event not found" });
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...JSON.parse(JSON.stringify(EVENT)), status: "draft" });
    const a = await as("admin")(request(app).get("/api/events/1/dokumentasi"));
    expect(a.status).toBe(200);
    expect(a.body).toEqual({ data: [] });
  });

  it("GET as member: items without dibuatOleh; admin gets dibuatOleh", async () => {
    fakePrisma.dokumentasiEvent.findMany.mockResolvedValueOnce([ROW()]);
    const m = await as("member")(request(app).get("/api/events/1/dokumentasi"));
    expect(m.status).toBe(200);
    expect(Object.keys(m.body.data[0]).sort()).toEqual(["createdAt", "id", "jenis", "judul", "url", "urutan"]);
    fakePrisma.dokumentasiEvent.findMany.mockResolvedValueOnce([ROW()]);
    const a = await as("admin")(request(app).get("/api/events/1/dokumentasi"));
    expect(a.body.data[0].dibuatOleh).toBe(1);
  });

  it("POST as admin -> 201 { data: [item] }", async () => {
    fakePrisma.dokumentasiEvent.findMany.mockResolvedValueOnce([ROW()]);
    const res = await as("admin")(request(app).post("/api/events/1/dokumentasi")).send({
      url: "https://photos.example.com/album",
      jenis: "foto",
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toHaveLength(1);
  });

  it.each([
    ["post", "/api/events/1/dokumentasi", { url: "javascript:alert(1)" }, 400, "url must be a valid https link."],
    ["post", "/api/events/1/dokumentasi", [{ url: "https://a.example.com/" }], 400, "Request body must be an object."],
    ["put", "/api/events/1/dokumentasi/1", { eventId: 2 }, 400, "Nothing to update."],
    ["get", "/api/events/abc/dokumentasi", undefined, 404, "Event not found"],
    ["get", "/api/events/2147483648/dokumentasi", undefined, 404, "Event not found"],
    ["put", "/api/events/1/dokumentasi/1x", { judul: "X" }, 404, "Documentation link not found"],
    ["delete", "/api/events/1/dokumentasi/2147483648", undefined, 404, "Documentation link not found"],
  ])("%s %s -> %i { error }", async (method, path, body, status, error) => {
    let req = as("admin")(request(app)[method](path));
    if (body !== undefined) req = req.send(body);
    const res = await req;
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error });
  });

  it("POST at the limit (20) -> 409, nothing written", async () => {
    fakePrisma.dokumentasiEvent.count.mockResolvedValueOnce(20);
    fakePrisma.dokumentasiEvent.create.mockClear();
    const res = await as("admin")(request(app).post("/api/events/1/dokumentasi")).send({ url: "https://a.example.com/" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "An event can have at most 20 documentation links." });
    expect(fakePrisma.dokumentasiEvent.create).not.toHaveBeenCalled();
  });

  it("IDOR: PUT / DELETE a link of another event -> 404, nothing written", async () => {
    fakePrisma.dokumentasiEvent.update.mockClear();
    fakePrisma.dokumentasiEvent.delete.mockClear();
    fakePrisma.dokumentasiEvent.findUnique.mockResolvedValueOnce(ROW({ id: 7, eventId: 2 }));
    const put = await as("admin")(request(app).put("/api/events/1/dokumentasi/7")).send({ judul: "X" });
    fakePrisma.dokumentasiEvent.findUnique.mockResolvedValueOnce(ROW({ id: 7, eventId: 2 }));
    const del = await as("admin")(request(app).delete("/api/events/1/dokumentasi/7"));
    expect(put.status).toBe(404);
    expect(del.status).toBe(404);
    expect(put.body).toEqual({ error: "Documentation link not found" });
    expect(fakePrisma.dokumentasiEvent.update).not.toHaveBeenCalled();
    expect(fakePrisma.dokumentasiEvent.delete).not.toHaveBeenCalled();
  });

  it("P2002 on create -> 409 duplicate, no Prisma detail leaks", async () => {
    const err = new Error("Unique constraint failed on dokumentasi_event_event_id_url_key");
    err.code = "P2002";
    fakePrisma.dokumentasiEvent.create.mockRejectedValueOnce(err);
    const res = await as("admin")(request(app).post("/api/events/1/dokumentasi")).send({ url: "https://a.example.com/" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "This link is already saved for this event." });
  });

  it("K6: old endpoints do not read dokumentasiEvent", async () => {
    for (const fn of ["findMany", "findUnique", "findFirst", "count", "aggregate"]) {
      fakePrisma.dokumentasiEvent[fn].mockClear();
    }
    await as("admin")(request(app).get("/api/events"));
    await as("admin")(request(app).get("/api/events/1"));
    await as("member")(request(app).get("/api/me/profile"));
    await as("admin")(request(app).delete("/api/events/1"));
    for (const fn of ["findMany", "findUnique", "findFirst", "count", "aggregate"]) {
      expect(fakePrisma.dokumentasiEvent[fn]).not.toHaveBeenCalled();
    }
  });
});

// ---------------------------------------------------------------------------
// HTM + status bayar: PUT /api/events/:id/participants/:participantId/pembayaran
// (ROUTES row is above). Dummy data only.
// ---------------------------------------------------------------------------
describe("Pembayaran peserta: route and old endpoints", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const PATH = "/api/events/1/participants/1/pembayaran";
  const OPEN_EVENT = {
    ...EVENT,
    jenis: "football",
    status: "open",
    tglEvent: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    batasDaftar: null,
    formasi: "2-2-1",
  };
  const PESERTA = (over = {}) => ({
    id: 1,
    eventId: 1,
    playerId: 1,
    posisiUntukEvent: "GK",
    didaftarkanOleh: "admin",
    sudahBayar: false,
    catatan: null,
    bayarDitandaiPada: null,
    bayarDitandaiOleh: null,
    ...over,
  });
  const reset = () => {
    for (const fn of ["findUnique", "create", "update", "delete"]) fakePrisma.eventParticipant[fn].mockClear();
    fakePrisma.event.findUnique.mockClear();
  };

  it("ROUTES contains the pembayaran route as ubahPembayaran (admin + keuangan)", () => {
    const rows = ROUTES.filter((r) => /\/pembayaran$/.test(r.path)).map((r) => [r.method, r.path, r.access]);
    expect(rows).toEqual([["put", PATH, "ubahPembayaran"]]);
  });

  it("without token -> 401; member -> 403; nothing read or written", async () => {
    reset();
    const a = await request(app).put(PATH).send({ sudahBayar: true });
    const b = await as("member")(request(app).put(PATH)).send({ sudahBayar: true });
    const c = await as("linkedMember")(request(app).put(PATH)).send({ catatan: "Lunas" });
    expect([a.status, b.status, c.status]).toEqual([401, 403, 403]);
    expect(fakePrisma.eventParticipant.findUnique).not.toHaveBeenCalled();
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("admin -> 200 { success, data } with payment fields; bayarDitandaiOleh = admin id", async () => {
    reset();
    fakePrisma.eventParticipant.findUnique
      .mockResolvedValueOnce(PESERTA())
      .mockResolvedValueOnce(PESERTA({ sudahBayar: true, catatan: "Transfer", bayarDitandaiOleh: 1, player: PLAYERS[0] }));
    const res = await as("admin")(request(app).put(PATH)).send({ sudahBayar: true, catatan: "  Transfer  ", bayarDitandaiOleh: 99 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ id: 1, sudahBayar: true, catatan: "Transfer", bayarDitandaiOleh: 1 });
    const { data } = fakePrisma.eventParticipant.update.mock.calls[0][0];
    expect(Object.keys(data).sort()).toEqual(["bayarDitandaiOleh", "bayarDitandaiPada", "catatan", "sudahBayar"]);
    expect(data.bayarDitandaiOleh).toBe(1);
    expect(data.catatan).toBe("Transfer");
  });

  it.each([
    [PATH, { sudahBayar: "true" }, 400, "sudahBayar must be true or false."],
    [PATH, { eventId: 2 }, 400, "Nothing to update. Send sudahBayar and/or catatan."],
    [PATH, [{ sudahBayar: true }], 400, "Request body must be an object."],
    ["/api/events/abc/participants/1/pembayaran", { sudahBayar: true }, 404, "Event not found"],
    ["/api/events/1/participants/2147483648/pembayaran", { sudahBayar: true }, 404, "Participant not found"],
    ["/api/events/1/participants/1x/pembayaran", { sudahBayar: true }, 404, "Participant not found"],
  ])("PUT %s %j -> %i { error }", async (path, body, status, error) => {
    reset();
    const res = await as("admin")(request(app).put(path)).send(body);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error });
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("IDOR: participant of another event -> 404, nothing written", async () => {
    reset();
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce(PESERTA({ eventId: 2 }));
    const res = await as("admin")(request(app).put(PATH)).send({ sudahBayar: true });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Participant not found" });
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("mass assignment: sudahBayar / catatan in old endpoints never reach the data", async () => {
    reset();
    // Self-registration.
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
    const r1 = await as("linkedMember")(request(app).post("/api/events/1/registration")).send({
      posisi: "DEF", sudahBayar: true, catatan: "x", bayarDitandaiOleh: 7,
    });
    expect(r1.status).toBe(201);
    expect(fakePrisma.eventParticipant.create.mock.calls[0][0].data).toEqual({
      eventId: 1, playerId: 1, posisiUntukEvent: "DEF", didaftarkanOleh: "self",
    });
    // Admin add participant.
    fakePrisma.eventParticipant.create.mockClear();
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
    const r2 = await as("admin")(request(app).post("/api/events/1/participants")).send({
      playerId: 2, posisiUntukEvent: "DEF", sudahBayar: true, catatan: "x",
    });
    expect(r2.status).toBe(201);
    expect(fakePrisma.eventParticipant.create.mock.calls[0][0].data).toEqual({
      eventId: 1, playerId: 2, posisiUntukEvent: "DEF", didaftarkanOleh: "admin",
    });
    // Admin move participant (old PUT /participants/:participantId).
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce(PESERTA({ posisiUntukEvent: "DEF" }));
    const r3 = await as("admin")(request(app).put("/api/events/1/participants/1")).send({
      posisiUntukEvent: "DEF", sudahBayar: true, catatan: "x",
    });
    expect(r3.status).toBe(200);
    expect(fakePrisma.eventParticipant.update.mock.calls[0][0].data).toEqual({ posisiUntukEvent: "DEF" });
  });

  it("GET /quota: own sudahBayar only, no catatan, nothing about others", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce({
      ...OPEN_EVENT,
      participants: [
        { id: 1, playerId: 1, posisiUntukEvent: "GK", didaftarkanOleh: "self", sudahBayar: true },
        { id: 2, playerId: 2, posisiUntukEvent: "DEF", didaftarkanOleh: "self", sudahBayar: false },
      ],
      _count: { assignments: 0 },
    });
    const res = await as("linkedMember")(request(app).get("/api/events/1/quota"));
    expect(res.status).toBe(200);
    expect(res.body.data.terdaftarSaya).toEqual({ posisi: "GK", didaftarkanOleh: "self", sudahBayar: true, htmSaya: null });
    expect(res.body.data).not.toHaveProperty("participants");
    expect(JSON.stringify(res.body)).not.toContain("catatan");
  });

  it("DELETE /registration when already paid -> 409, nothing deleted", async () => {
    reset();
    fakePrisma.event.findUnique.mockResolvedValueOnce({ ...OPEN_EVENT });
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce(PESERTA({ didaftarkanOleh: "self", sudahBayar: true }));
    const res = await as("linkedMember")(request(app).delete("/api/events/1/registration"));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Your payment is already recorded; contact the admin to cancel." });
    expect(fakePrisma.eventParticipant.delete).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Pot per event + warna (bagian B): PUT /api/events/:id/pot,
// POST /api/events/:id/randomize { warna }, pot in team responses (B9).
// ROUTES row is above. Dummy data only.
// ---------------------------------------------------------------------------
describe("Pot per event and randomize warna: routes", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const PATH = "/api/events/1/pot";
  const reset = () => {
    for (const fn of ["findMany", "update", "updateMany"]) fakePrisma.eventParticipant[fn].mockClear();
    fakePrisma.player.update.mockClear();
    fakePrisma.player.updateMany.mockClear();
  };

  it("ROUTES contains the pot route as kelolaEvent (admin + eo)", () => {
    const rows = ROUTES.filter((r) => /\/pot$/.test(r.path)).map((r) => [r.method, r.path, r.access]);
    expect(rows).toEqual([["put", PATH, "kelolaEvent"]]);
  });

  it("without token -> 401; member and linked member -> 403; nothing read or written", async () => {
    reset();
    const body = { pot: [{ participantId: 1, pot: 2 }] };
    const a = await request(app).put(PATH).send(body);
    const b = await as("member")(request(app).put(PATH)).send(body);
    const c = await as("linkedMember")(request(app).put(PATH)).send(body);
    expect([a.status, b.status, c.status]).toEqual([401, 403, 403]);
    expect(fakePrisma.eventParticipant.findMany).not.toHaveBeenCalled();
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
    expect(fakePrisma.eventParticipant.updateMany).not.toHaveBeenCalled();
  });

  it("admin -> 200 { success, data }; only potUntukEvent written, players.skill_pot untouched", async () => {
    reset();
    fakePrisma.eventParticipant.findMany
      .mockResolvedValueOnce([{ id: 1, eventId: 1, potUntukEvent: null }])
      .mockResolvedValueOnce([{ id: 1, eventId: 1, playerId: 1, potUntukEvent: 4, player: { skillPot: 1 } }]);
    fakePrisma.eventParticipant.updateMany.mockResolvedValueOnce({ count: 1 });
    const res = await as("admin")(request(app).put(PATH)).send({ pot: [{ participantId: 1, pot: 4, skillPot: 5 }] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: [{ participantId: 1, playerId: 1, potUntukEvent: 4, potEfektif: 4 }],
    });
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
    expect(fakePrisma.eventParticipant.updateMany).toHaveBeenCalledTimes(1);
    expect(fakePrisma.eventParticipant.updateMany.mock.calls[0][0]).toEqual({
      where: { id: { in: [1] }, eventId: 1 },
      data: { potUntukEvent: 4 },
    });
    expect(fakePrisma.player.update).not.toHaveBeenCalled();
    expect(fakePrisma.player.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    [{ pot: [] }, 400],
    [[{ participantId: 1, pot: 1 }], 400],
    [{ pot: [{ participantId: 1, pot: 6 }] }, 400],
    [{ pot: [{ participantId: "1", pot: 1 }] }, 400],
    [{ pot: [{ participantId: 1, pot: 1 }, { participantId: 1, pot: 2 }] }, 400],
  ])("PUT /pot %j -> %i { error }, nothing written", async (body, status) => {
    reset();
    const res = await as("admin")(request(app).put(PATH)).send(body);
    expect(res.status).toBe(status);
    expect(Object.keys(res.body)).toEqual(["error"]);
    expect(fakePrisma.eventParticipant.update).not.toHaveBeenCalled();
    expect(fakePrisma.eventParticipant.updateMany).not.toHaveBeenCalled();
  });

  it("PUT /api/events/abc/pot -> 404 Event not found", async () => {
    const res = await as("admin")(request(app).put("/api/events/abc/pot")).send({ pot: [{ participantId: 1, pot: 1 }] });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Event not found" });
  });

  it("POST /randomize with warna: colors in order, stored names; invalid -> 400", async () => {
    fakePrisma.teamColor.findMany.mockResolvedValueOnce([{ colorName: "Merah" }, { colorName: "Hitam" }, { colorName: "Putih" }]);
    const ok = await as("admin")(request(app).post("/api/events/1/randomize")).send({ warna: ["putih", " HITAM "] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.teams.map((t) => t.teamColor)).toEqual(["Putih", "Hitam"]);
    const pemain = ok.body.data.teams.flatMap((t) => Object.values(t.players).flat());
    expect(pemain).toHaveLength(1);
    expect(pemain[0]).toMatchObject({ id: 1, skillPot: 1, pot: 1 });
    expect(JSON.stringify(ok.body)).not.toContain("noHp");

    const bad = await as("admin")(request(app).post("/api/events/1/randomize")).send({ warna: ["Merah"] });
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: "warna must have exactly one color per team (2)." });
  });

  it("GET /teams: admin gets the effective pot, member does not (B9)", async () => {
    const row = () => ({
      ...EVENT,
      participants: [
        { id: 1, eventId: 1, playerId: 1, posisiUntukEvent: "GK", potUntukEvent: 3, player: PLAYERS[0] },
        { id: 2, eventId: 1, playerId: 2, posisiUntukEvent: "DEF", potUntukEvent: null, player: PLAYERS[1] },
      ],
      assignments: [
        { teamNumber: 1, teamColor: "Merah", posisi: "GK", player: PLAYERS[0] },
        { teamNumber: 2, teamColor: "Hitam", posisi: "DEF", player: PLAYERS[1] },
      ],
    });
    fakePrisma.event.findUnique.mockResolvedValueOnce(row());
    const a = await as("admin")(request(app).get("/api/events/1/teams"));
    expect(a.status).toBe(200);
    expect(a.body.data[0].players.GK[0]).toEqual({ id: 1, nama: "Pemain 1", skillPot: 1, pot: 3 });
    expect(a.body.data[1].players.DEF[0]).toEqual({ id: 2, nama: "Pemain 2", skillPot: 2, pot: 2 });

    fakePrisma.event.findUnique.mockResolvedValueOnce(row());
    const m = await as("member")(request(app).get("/api/events/1/teams"));
    expect(m.status).toBe(200);
    expect(m.body.data[0].players.GK[0]).toEqual({ id: 1, nama: "Pemain 1", skillPot: 1 });
    expect(JSON.stringify(m.body)).not.toMatch(/"pot"|potUntukEvent/);

    fakePrisma.event.findUnique.mockResolvedValueOnce(row());
    const e = await as("member")(request(app).get("/api/events/1"));
    expect(e.status).toBe(200);
    expect(JSON.stringify(e.body)).not.toMatch(/"pot"|potUntukEvent/);
    expect(e.body.data.participants[0]).not.toHaveProperty("potUntukEvent");

    fakePrisma.event.findUnique.mockResolvedValueOnce(row());
    const p = await as("member")(request(app).get("/api/events/1/participants"));
    expect(JSON.stringify(p.body)).not.toContain("potUntukEvent");
  });
});

// ---------------------------------------------------------------------------
// Keuangan event + jurnal (rencana 2026-12-21; staff roles 2026-12-27):
// reads lihatLaporanKeuangan, writes and posting kelolaKeuangan
// ---------------------------------------------------------------------------
describe("Keuangan: keuangan routes", () => {
  const as = (t) => (req) => req.set("Authorization", `Bearer ${TOKENS[t]()}`);
  const EXPECTED = [
    ["get", "/api/events/1/keuangan", "lihatLaporanKeuangan"],
    ["post", "/api/events/1/keuangan", "kelolaKeuangan"],
    ["put", "/api/events/1/keuangan/1", "kelolaKeuangan"],
    ["delete", "/api/events/1/keuangan/1", "kelolaKeuangan"],
    ["post", "/api/events/1/keuangan/posting", "kelolaKeuangan"],
    ["post", "/api/events/1/keuangan/batal-posting", "kelolaKeuangan"],
  ];

  it("ROUTES contains every keuangan route with the right capability", () => {
    const rows = ROUTES.filter((r) => /\/keuangan(\/|$|\?)/.test(r.path)).map((r) => [r.method, r.path.split("?")[0], r.access]);
    for (const e of EXPECTED) expect(rows).toContainEqual(e);
    expect(rows).toContainEqual(["get", "/api/keuangan/ringkasan", "lihatLaporanKeuangan"]);
    expect(rows).toContainEqual(["get", "/api/keuangan/jurnal", "lihatLaporanKeuangan"]);
    // Reads only for lihatLaporanKeuangan; every write needs kelolaKeuangan.
    expect(rows.every((r) => (r[0] === "get" ? r[2] === "lihatLaporanKeuangan" : r[2] === "kelolaKeuangan"))).toBe(true);
  });

  it("eo gets 403 on every keuangan route; pengurus 403 on writes", async () => {
    fakePrisma.rekapKeuanganEvent.create.mockClear();
    fakePrisma.jurnal.create.mockClear();
    const e1 = await as("eo")(request(app).get("/api/keuangan/ringkasan"));
    const e2 = await as("eo")(request(app).post("/api/events/1/keuangan")).send({ kategori: "donasi", jumlah: 1 });
    const p1 = await as("pengurus")(request(app).post("/api/events/1/keuangan")).send({ kategori: "donasi", jumlah: 1 });
    const p2 = await as("pengurus")(request(app).post("/api/events/1/keuangan/posting"));
    expect([e1.status, e2.status, p1.status, p2.status]).toEqual([403, 403, 403, 403]);
    expect(fakePrisma.rekapKeuanganEvent.create).not.toHaveBeenCalled();
    expect(fakePrisma.jurnal.create).not.toHaveBeenCalled();
  });

  it("member gets 403 and nothing is written", async () => {
    fakePrisma.rekapKeuanganEvent.create.mockClear();
    fakePrisma.jurnal.create.mockClear();
    const a = await as("member")(request(app).post("/api/events/1/keuangan")).send({ kategori: "donasi", jumlah: 1 });
    const b = await as("member")(request(app).post("/api/events/1/keuangan/posting"));
    const c = await as("member")(request(app).get("/api/keuangan/ringkasan"));
    expect([a.status, b.status, c.status]).toEqual([403, 403, 403]);
    expect(fakePrisma.rekapKeuanganEvent.create).not.toHaveBeenCalled();
    expect(fakePrisma.jurnal.create).not.toHaveBeenCalled();
  });

  it("admin: posting an event that is not completed -> 409 { error }", async () => {
    const res = await as("admin")(request(app).post("/api/events/1/keuangan/posting"));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Event belum selesai (status completed)." });
  });
});
