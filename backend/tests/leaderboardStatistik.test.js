/**
 * Leaderboard per kategori statistik (docs/rencana/2026-12-21-leaderboard-statistik.md, T1).
 *
 * - services/leaderboardStatistikService.js: pure helpers and the DB function
 *   against a small in-memory fake Prisma whose groupBy / findMany evaluate the
 *   `where` clause (so own goals, draft events and year filters are really
 *   applied, not only asserted).
 * - HTTP: GET /api/leaderboard/statistik over server.js (fake Prisma placed in
 *   require.cache for services/database.js before server.js is required).
 * No database, no network. Dummy data only.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");

const svc = require("../services/leaderboardStatistikService");
const { FILTER_PEMAIN_TERVERIFIKASI } = require("../services/statusAkun");
const { rentangTahun } = require("../services/pointService");

const TEST_SECRET = "dummy-jwt-secret-for-leaderboard-statistik-tests";
const NOW = new Date("2026-12-21T03:00:00Z");
const KOLOM_BARIS = ["jumlah", "jumlahEvent", "nama", "playerId", "rank"];

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
const USER_DEFAULTS = { mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null };
const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, ...USER_DEFAULTS },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 1, ...USER_DEFAULTS },
  // Unverified self-registered account of player 5.
  { id: 3, username: "calon_dummy", role: "user", isActive: true, playerId: 5, ...USER_DEFAULTS, daftarMandiri: true },
  // Self-registered and verified, player 6.
  {
    id: 4,
    username: "terverifikasi_dummy",
    role: "user",
    isActive: true,
    playerId: 6,
    ...USER_DEFAULTS,
    daftarMandiri: true,
    disetujuiPada: new Date("2026-12-01T00:00:00Z"),
  },
  { id: 5, username: "wajibganti_dummy", role: "user", isActive: true, playerId: null, ...USER_DEFAULTS, mustChangePassword: true },
];

const PLAYERS = [
  { id: 1, nama: "Andi Dummy", noHp: "080000000101", email: "andi@example.test", isActive: true },
  { id: 2, nama: "Budi Dummy", noHp: "080000000102", isActive: true },
  { id: 3, nama: "Citra Dummy", noHp: "080000000103", isActive: true },
  { id: 4, nama: "Dedi Dummy", noHp: "080000000104", isActive: false },
  { id: 5, nama: "Eko Dummy", noHp: "080000000105", isActive: true },
  { id: 6, nama: "Fajar Dummy", noHp: "080000000106", isActive: true },
];

const EVENTS = [
  { id: 10, status: "completed", tglEvent: new Date("2026-06-07T23:00:00Z") },
  { id: 11, status: "closed", tglEvent: new Date("2026-11-01T23:00:00Z") },
  { id: 12, status: "draft", tglEvent: new Date("2026-12-01T23:00:00Z") },
  { id: 13, status: "completed", tglEvent: new Date("2025-05-04T23:00:00Z") },
  // 2025-12-31 23:00 UTC = 2026-01-01 06:00 WIB -> year 2026.
  { id: 14, status: "open", tglEvent: new Date("2025-12-31T23:00:00Z") },
];

const PERTANDINGAN = [
  { id: 100, eventId: 10 },
  { id: 101, eventId: 10 },
  { id: 110, eventId: 11 },
  { id: 120, eventId: 12 },
  { id: 130, eventId: 13 },
  { id: 140, eventId: 14 },
];

let kid = 0;
const k = (pertandinganId, jenis, playerId, extra = {}) => ({
  id: ++kid,
  pertandinganId,
  jenis,
  playerId,
  assistPlayerId: null,
  bunuhDiri: false,
  ...extra,
});
const KEJADIAN = [
  // Gol
  k(100, "gol", 1),
  k(101, "gol", 1, { assistPlayerId: 2 }),
  k(110, "gol", 1),
  k(100, "gol", 2, { assistPlayerId: 1 }),
  k(130, "gol", 2),
  k(110, "gol", 3, { assistPlayerId: 2 }),
  k(140, "gol", 3),
  k(101, "gol", 3, { bunuhDiri: true }), // own goal: counts for nobody
  k(120, "gol", 1, { assistPlayerId: 3 }), // draft event: ignored
  k(100, "gol", null), // unknown scorer
  ...Array.from({ length: 5 }, () => k(100, "gol", 4)), // inactive player
  k(110, "gol", 5), // unverified player
  // Kartu
  k(100, "kartu_kuning", 2),
  k(101, "kartu_kuning", 2),
  k(110, "kartu_kuning", 1),
  k(120, "kartu_kuning", 3), // draft
  k(130, "kartu_merah", 3),
  k(120, "kartu_merah", 1), // draft
];

const MOTM = [
  { eventId: 10, playerId: 1 },
  { eventId: 11, playerId: 1 },
  { eventId: 12, playerId: 2 }, // draft
  { eventId: 13, playerId: 3 },
  { eventId: 14, playerId: 6 },
];

// ---------------------------------------------------------------------------
// In-memory fake Prisma that evaluates the where clauses used here
// ---------------------------------------------------------------------------
const RELASI = {
  kejadianPertandingan: { pertandingan: ["pertandingan", (r) => PERTANDINGAN.find((p) => p.id === r.pertandinganId)] },
  pertandingan: { event: ["event", (r) => EVENTS.find((e) => e.id === r.eventId)] },
  motmEvent: { event: ["event", (r) => EVENTS.find((e) => e.id === r.eventId)] },
  player: { user: ["user", (r) => USERS.find((u) => u.playerId === r.id) || null] },
  event: {},
  user: {},
};

const waktu = (v) => (v instanceof Date ? v.getTime() : v);
function cocokNilai(nilai, syarat) {
  if (syarat && typeof syarat === "object" && !(syarat instanceof Date)) {
    return Object.entries(syarat).every(([op, x]) => {
      if (op === "not") return x === null ? nilai !== null && nilai !== undefined : !cocokNilai(nilai, x);
      if (op === "in") return x.includes(nilai);
      if (op === "gte") return waktu(nilai) >= waktu(x);
      if (op === "lt") return waktu(nilai) < waktu(x);
      throw new Error(`fake: unsupported operator ${op}`);
    });
  }
  if (syarat === null) return nilai === null || nilai === undefined;
  return waktu(nilai) === waktu(syarat);
}
function cocok(model, row, where = {}) {
  return Object.entries(where).every(([key, v]) => {
    if (key === "AND") return v.every((w) => cocok(model, row, w));
    if (key === "OR") return v.some((w) => cocok(model, row, w));
    const rel = RELASI[model] && RELASI[model][key];
    if (rel) {
      const [modelLain, ambil] = rel;
      if (!v || typeof v !== "object" || !("is" in v)) throw new Error(`fake: relation filter on ${key} needs is`);
      const lain = ambil(row);
      return v.is === null ? !lain : Boolean(lain) && cocok(modelLain, lain, v.is);
    }
    return cocokNilai(row[key], v);
  });
}
function groupBy(model, rows, { by, where, _count }) {
  if (!_count || _count._all !== true) throw new Error("fake: expected _count._all");
  const grup = new Map();
  for (const r of rows.filter((x) => cocok(model, x, where))) {
    const kunci = JSON.stringify(by.map((b) => r[b]));
    const g = grup.get(kunci) || { ...Object.fromEntries(by.map((b) => [b, r[b]])), _count: { _all: 0 } };
    g._count._all += 1;
    grup.set(kunci, g);
  }
  return [...grup.values()];
}
const pilih = (row, select) =>
  select ? Object.fromEntries(Object.keys(select).filter((x) => select[x]).map((x) => [x, row[x]])) : { ...row };

function buatPrisma() {
  return {
    kejadianPertandingan: { groupBy: vi.fn(async (args) => groupBy("kejadianPertandingan", KEJADIAN, args)) },
    motmEvent: { groupBy: vi.fn(async (args) => groupBy("motmEvent", MOTM, args)) },
    pertandingan: {
      findMany: vi.fn(async ({ where, select }) => PERTANDINGAN.filter((p) => cocok("pertandingan", p, where)).map((p) => pilih(p, select))),
    },
    player: {
      findMany: vi.fn(async ({ where, select }) => PLAYERS.filter((p) => cocok("player", p, where)).map((p) => pilih(p, select))),
    },
    user: {
      findUnique: vi.fn(async ({ where }) => {
        const u = USERS.find((x) => x.id === where.id);
        return u ? { ...u } : null;
      }),
    },
  };
}

const ringkas = (peringkat) => peringkat.map((r) => [r.rank, r.playerId, r.jumlah, r.jumlahEvent]);
const lihat = (query, options = {}, prisma = buatPrisma()) =>
  svc.getLeaderboardStatistik(query, { prisma, now: NOW }, options);
const ADMIN_OPT = { sembunyikanUnverified: false };

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
describe("parseStatistikQuery", () => {
  it("valid kategori + default periode semua", () => {
    for (const kategori of ["gol", "assist", "motm", "kartu_kuning", "kartu_merah"]) {
      expect(svc.parseStatistikQuery({ kategori }, NOW)).toEqual({ kategori, periode: "semua", tahun: null });
    }
  });

  it("periode tahun defaults to the current WIB year", () => {
    expect(svc.parseStatistikQuery({ kategori: "gol", periode: "tahun" }, new Date("2026-12-31T18:00:00Z"))).toEqual({
      kategori: "gol",
      periode: "tahun",
      tahun: 2027,
    });
    expect(svc.parseStatistikQuery({ kategori: "motm", periode: "tahun", tahun: "2025" }, NOW).tahun).toBe(2025);
  });

  it.each([
    [{}],
    [{ kategori: "" }],
    [{ kategori: "poin" }],
    [{ kategori: "GOL" }],
    [{ kategori: ["gol", "assist"] }],
    [{ kategori: { $ne: "x" } }],
    [{ kategori: "gol", periode: "bulan" }],
    [{ kategori: "gol", periode: "tahun", tahun: "20x6" }],
    [{ kategori: "gol", periode: "tahun", tahun: "1999" }],
    [{ kategori: "gol", tahun: "2026" }],
  ])("invalid %j -> 400", (q) => {
    let err;
    try {
      svc.parseStatistikQuery(q, NOW);
    } catch (e) {
      err = e;
    }
    expect(err && err.status).toBe(400);
  });

  it("kategori is checked before periode", () => {
    expect(() => svc.parseStatistikQuery({ kategori: "x", periode: "bulan" }, NOW)).toThrow(svc.MSG.KATEGORI_INVALID);
  });
});

describe("argsKejadian / filterEvent", () => {
  it("gol: own goals and unknown scorers excluded, non-draft events only", () => {
    expect(svc.argsKejadian("gol", null)).toEqual({
      kolom: "playerId",
      args: {
        by: ["playerId", "pertandinganId"],
        where: {
          jenis: "gol",
          bunuhDiri: false,
          playerId: { not: null },
          pertandingan: { is: { event: { is: { status: { not: "draft" } } } } },
        },
        _count: { _all: true },
      },
    });
  });

  it("assist groups by assistPlayerId; cards by playerId and jenis", () => {
    const a = svc.argsKejadian("assist", null);
    expect(a.kolom).toBe("assistPlayerId");
    expect(a.args.by).toEqual(["assistPlayerId", "pertandinganId"]);
    expect(a.args.where).toMatchObject({ jenis: "gol", assistPlayerId: { not: null } });
    for (const jenis of ["kartu_kuning", "kartu_merah"]) {
      const c = svc.argsKejadian(jenis, null);
      expect(c.kolom).toBe("playerId");
      expect(c.args.where).toMatchObject({ jenis, playerId: { not: null } });
      expect(c.args.where.bunuhDiri).toBeUndefined();
    }
  });

  it("year filter on tglEvent (WIB)", () => {
    expect(svc.filterEvent(2026)).toEqual({ status: { not: "draft" }, tglEvent: rentangTahun(2026) });
    expect(svc.argsKejadian("kartu_merah", 2025).args.where.pertandingan.is.event.is).toEqual({
      status: { not: "draft" },
      tglEvent: rentangTahun(2025),
    });
  });

  it("unknown kategori -> 400", () => {
    expect(() => svc.argsKejadian("motm", null)).toThrow(svc.MSG.KATEGORI_INVALID);
  });
});

describe("hitungDariKejadian / hitungDariMotm / susunPeringkatStatistik", () => {
  it("sums counts and counts distinct events", () => {
    const peta = new Map([
      [1, 10],
      [2, 10],
      [3, 11],
    ]);
    const m = svc.hitungDariKejadian(
      [
        { playerId: 7, pertandinganId: 1, _count: { _all: 2 } },
        { playerId: 7, pertandinganId: 2, _count: { _all: 1 } },
        { playerId: 7, pertandinganId: 3, _count: { _all: 1 } },
        { playerId: 8, pertandinganId: 3, _count: { _all: 0 } },
        { playerId: null, pertandinganId: 3, _count: { _all: 4 } },
      ],
      "playerId",
      peta,
    );
    expect([...m]).toEqual([[7, { jumlah: 4, jumlahEvent: 2 }]]);
  });

  it("MOTM: jumlahEvent equals jumlah", () => {
    expect([...svc.hitungDariMotm([{ playerId: 3, _count: { _all: 2 } }])]).toEqual([[3, { jumlah: 2, jumlahEvent: 2 }]]);
  });

  it("order jumlah desc, nama, id; ties share a rank (1,1,3); inactive left out", () => {
    const stat = new Map([
      [1, { jumlah: 5, jumlahEvent: 2 }],
      [2, { jumlah: 5, jumlahEvent: 3 }],
      [3, { jumlah: 2, jumlahEvent: 1 }],
      [4, { jumlah: 9, jumlahEvent: 9 }],
      [5, { jumlah: 2, jumlahEvent: 2 }],
    ]);
    const players = [
      { id: 1, nama: "Bayu Dummy", isActive: true },
      { id: 2, nama: "agus Dummy", isActive: true },
      { id: 3, nama: "Cici Dummy", isActive: true },
      { id: 4, nama: "Nonaktif Dummy", isActive: false },
      { id: 5, nama: "Cici Dummy", isActive: true },
    ];
    expect(svc.susunPeringkatStatistik(players, stat)).toEqual([
      { rank: 1, playerId: 2, nama: "agus Dummy", jumlah: 5, jumlahEvent: 3 },
      { rank: 1, playerId: 1, nama: "Bayu Dummy", jumlah: 5, jumlahEvent: 2 },
      { rank: 3, playerId: 3, nama: "Cici Dummy", jumlah: 2, jumlahEvent: 1 },
      { rank: 3, playerId: 5, nama: "Cici Dummy", jumlah: 2, jumlahEvent: 2 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// DB function (fake Prisma)
// ---------------------------------------------------------------------------
describe("getLeaderboardStatistik", () => {
  it("gol, all time, member: own goals / draft / unknown / inactive / unverified left out", async () => {
    const prisma = buatPrisma();
    const r = await lihat({ kategori: "gol" }, {}, prisma);
    expect(r).toMatchObject({ kategori: "gol", periode: "semua", tahun: null });
    // Andi 3 (events 10, 11); Budi 2 (10, 13); Citra 2 (11, 14), own goal in 101 not counted.
    expect(ringkas(r.peringkat)).toEqual([
      [1, 1, 3, 2],
      [2, 2, 2, 2],
      [2, 3, 2, 2],
    ]);
    const where = prisma.kejadianPertandingan.groupBy.mock.calls[0][0].where;
    expect(where.bunuhDiri).toBe(false);
    expect(where.pertandingan).toEqual({ is: { event: { is: { status: { not: "draft" } } } } });
    const pw = prisma.player.findMany.mock.calls[0][0].where;
    expect(pw.isActive).toBe(true);
    expect(pw.AND).toEqual([FILTER_PEMAIN_TERVERIFIKASI]);
  });

  it("gol, admin: unverified player visible, inactive still hidden", async () => {
    const prisma = buatPrisma();
    const r = await lihat({ kategori: "gol" }, ADMIN_OPT, prisma);
    expect(ringkas(r.peringkat)).toEqual([
      [1, 1, 3, 2],
      [2, 2, 2, 2],
      [2, 3, 2, 2],
      [4, 5, 1, 1],
    ]);
    expect(prisma.player.findMany.mock.calls[0][0].where).toEqual({ id: { in: expect.any(Array) }, isActive: true });
  });

  it("options default is fail-closed (unverified hidden)", async () => {
    const r = await svc.getLeaderboardStatistik({ kategori: "gol" }, { prisma: buatPrisma(), now: NOW });
    expect(r.peringkat.map((x) => x.playerId)).not.toContain(5);
  });

  it("gol per year (WIB): 2026 and 2025", async () => {
    const r26 = await lihat({ kategori: "gol", periode: "tahun", tahun: "2026" });
    expect(r26).toMatchObject({ periode: "tahun", tahun: 2026 });
    expect(ringkas(r26.peringkat)).toEqual([
      [1, 1, 3, 2],
      [2, 3, 2, 2], // event 14: 1 Jan 2026 06:00 WIB
      [3, 2, 1, 1],
    ]);
    const r25 = await lihat({ kategori: "gol", periode: "tahun", tahun: "2025" });
    expect(ringkas(r25.peringkat)).toEqual([[1, 2, 1, 1]]);
    const r24 = await lihat({ kategori: "gol", periode: "tahun", tahun: "2024" });
    expect(r24.peringkat).toEqual([]);
  });

  it("default year for periode=tahun is the current WIB year", async () => {
    const prisma = buatPrisma();
    const r = await lihat({ kategori: "motm", periode: "tahun" }, {}, prisma);
    expect(r.tahun).toBe(2026);
    expect(prisma.motmEvent.groupBy.mock.calls[0][0].where).toEqual({
      event: { is: { status: { not: "draft" }, tglEvent: rentangTahun(2026) } },
    });
  });

  it("assist: per assistPlayerId, draft excluded", async () => {
    const r = await lihat({ kategori: "assist" });
    // Budi: 101 (event 10) + 110 (event 11); Andi: 100. Citra's assist is in the draft event.
    expect(ringkas(r.peringkat)).toEqual([
      [1, 2, 2, 2],
      [2, 1, 1, 1],
    ]);
  });

  it("kartu kuning: two cards in one event -> jumlahEvent 1", async () => {
    const r = await lihat({ kategori: "kartu_kuning" });
    expect(ringkas(r.peringkat)).toEqual([
      [1, 2, 2, 1],
      [2, 1, 1, 1],
    ]);
  });

  it("kartu merah", async () => {
    const r = await lihat({ kategori: "kartu_merah" });
    expect(ringkas(r.peringkat)).toEqual([[1, 3, 1, 1]]);
  });

  it("motm: draft excluded, verified self-registered player visible, shared rank", async () => {
    const prisma = buatPrisma();
    const r = await lihat({ kategori: "motm" }, {}, prisma);
    expect(ringkas(r.peringkat)).toEqual([
      [1, 1, 2, 2],
      [2, 3, 1, 1],
      [2, 6, 1, 1],
    ]);
    expect(prisma.motmEvent.groupBy.mock.calls[0][0]).toEqual({
      by: ["playerId"],
      where: { event: { is: { status: { not: "draft" } } } },
      _count: { _all: true },
    });
    expect(prisma.kejadianPertandingan.groupBy).not.toHaveBeenCalled();
  });

  it("rows carry only rank, playerId, nama, jumlah, jumlahEvent", async () => {
    for (const kategori of svc.VALID_KATEGORI) {
      const r = await lihat({ kategori }, ADMIN_OPT);
      expect(r.peringkat.length).toBeGreaterThan(0);
      for (const row of r.peringkat) expect(Object.keys(row).sort()).toEqual(KOLOM_BARIS);
    }
  });

  it("nothing recorded: no player query, empty list", async () => {
    const prisma = buatPrisma();
    prisma.kejadianPertandingan.groupBy.mockResolvedValueOnce([]);
    const r = await lihat({ kategori: "gol" }, {}, prisma);
    expect(r.peringkat).toEqual([]);
    expect(prisma.pertandingan.findMany).not.toHaveBeenCalled();
    expect(prisma.player.findMany).not.toHaveBeenCalled();
  });

  it("invalid query -> 400 before any query", async () => {
    const prisma = buatPrisma();
    await expect(lihat({ kategori: "poin" }, {}, prisma)).rejects.toMatchObject({ status: 400 });
    expect(prisma.kejadianPertandingan.groupBy).not.toHaveBeenCalled();
    expect(prisma.motmEvent.groupBy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
describe("GET /api/leaderboard/statistik (HTTP)", () => {
  let app;
  let savedSecret;
  const fake = buatPrisma();
  const fakePrisma = new Proxy(fake, {
    get(target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop in target) return target[prop];
      if (prop === "$queryRaw") return async () => [];
      if (prop === "$executeRaw") return async () => 0;
      if (prop.startsWith("$")) return async () => undefined;
      return new Proxy({}, { get: () => async () => null });
    },
  });

  beforeAll(() => {
    savedSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
    const dbPath = require.resolve("../services/database.js");
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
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

  const token = (id) => {
    const u = USERS.find((x) => x.id === id);
    return jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: u.tokenVersion }, TEST_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
  };
  const get = (url, id) => {
    const r = request(app).get(url);
    return id ? r.set("Authorization", `Bearer ${token(id)}`) : r;
  };

  it("401 without token", async () => {
    const res = await get("/api/leaderboard/statistik?kategori=gol");
    expect(res.status).toBe(401);
    expect(typeof res.body.error).toBe("string");
  });

  it("member: 200 with { data: { kategori, periode, tahun, peringkat } }, no noHp/email", async () => {
    const res = await get("/api/leaderboard/statistik?kategori=gol", 2);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["data"]);
    expect(res.body.data).toEqual({
      kategori: "gol",
      periode: "semua",
      tahun: null,
      peringkat: [
        { rank: 1, playerId: 1, nama: "Andi Dummy", jumlah: 3, jumlahEvent: 2 },
        { rank: 2, playerId: 2, nama: "Budi Dummy", jumlah: 2, jumlahEvent: 2 },
        { rank: 2, playerId: 3, nama: "Citra Dummy", jumlah: 2, jumlahEvent: 2 },
      ],
    });
    expect(res.text).not.toMatch(/noHp|email|0800000001/);
  });

  it("unverified member also does not see the unverified player; admin does", async () => {
    for (const id of [2, 3, 4]) {
      const m = await get("/api/leaderboard/statistik?kategori=gol", id);
      expect(m.status).toBe(200);
      expect(m.body.data.peringkat.map((r) => r.playerId)).toEqual([1, 2, 3]);
    }
    const a = await get("/api/leaderboard/statistik?kategori=gol", 1);
    expect(a.status).toBe(200);
    expect(a.body.data.peringkat.map((r) => r.playerId)).toEqual([1, 2, 3, 5]);
    expect(a.text).not.toMatch(/noHp|email/);
  });

  it("year filter over HTTP", async () => {
    const res = await get("/api/leaderboard/statistik?kategori=motm&periode=tahun&tahun=2025", 2);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ kategori: "motm", periode: "tahun", tahun: 2025 });
    expect(ringkas(res.body.data.peringkat)).toEqual([[1, 3, 1, 1]]);
  });

  it.each([
    "/api/leaderboard/statistik",
    "/api/leaderboard/statistik?kategori=poin",
    "/api/leaderboard/statistik?kategori=GOL",
    "/api/leaderboard/statistik?kategori=gol&kategori=assist",
    "/api/leaderboard/statistik?kategori[$ne]=x",
    "/api/leaderboard/statistik?kategori=gol&periode=bulan",
    "/api/leaderboard/statistik?kategori=gol&periode=tahun&tahun=20x6",
    "/api/leaderboard/statistik?kategori=gol&periode=tahun&tahun=2101",
    "/api/leaderboard/statistik?kategori=gol&tahun=2026",
  ])("%s -> 400 { error }", async (url) => {
    const res = await get(url, 2);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body)).toEqual(["error"]);
  });

  it("mustChangePassword member -> 403", async () => {
    const res = await get("/api/leaderboard/statistik?kategori=gol", 5);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
  });
});
