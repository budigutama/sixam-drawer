/**
 * F5b T3 (penguji): gap tests for matches / goals / cards / MOTM that are not
 * covered by pertandinganService.test.js, pertandinganDb.test.js or the F5b
 * part of accessControl.test.js.
 *
 * Part 1 drives the services directly with an in-memory fake Prisma that logs
 * every call (lock order, nothing written on errors, extra fields ignored).
 * Part 2 loads server.js with a fake Prisma in require.cache (same technique
 * as accessControl.test.js) for HTTP access, privacy and error mapping.
 * No database, no network. All names / numbers are dummy data.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// Fake Prisma for server.js (Part 2). Installed in require.cache BEFORE any
// service is required, so eventService / playerService / randomizerService
// (which require ./database at load time) never build a real PrismaClient.
// ---------------------------------------------------------------------------
const httpFns = [];
const httpOverrides = {};
function makeHttpModel(name) {
  return new Proxy(
    {},
    {
      get(target, method) {
        if (typeof method !== "string") return undefined;
        if (!target[method]) {
          const fn = vi.fn(async (...args) => {
            const impl = httpOverrides[name] && httpOverrides[name][method];
            if (impl) return impl(...args);
            if (method === "findMany" || method === "groupBy") return [];
            if (method === "count") return 0;
            if (method === "findUnique" || method === "findFirst") return null;
            return {};
          });
          httpFns.push(fn);
          target[method] = fn;
        }
        return target[method];
      },
    },
  );
}
const httpTxOptions = [];
const httpQueryRaw = vi.fn(async () => []);
const fakeHttpPrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (arg, opts) => {
          httpTxOptions.push(opts);
          return Array.isArray(arg) ? Promise.all(arg) : arg(fakeHttpPrisma);
        };
      }
      if (prop === "$queryRaw") return httpQueryRaw;
      if (prop.startsWith("$")) return async () => undefined;
      if (!target[prop]) target[prop] = makeHttpModel(prop);
      return target[prop];
    },
  },
);
{
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeHttpPrisma, children: [], paths: [] };
}

const pertandinganService = require("../services/pertandinganService.js");
const eventService = require("../services/eventService.js");
const randomizerService = require("../services/randomizerService.js");
const registrationService = require("../services/registrationService.js");
const memberService = require("../services/memberService.js");
const { toHttpError, TX_OPTIONS, GENERIC_SERVER_ERROR } = require("../services/errors.js");

const {
  MSG,
  ambilPertandinganEvent,
  buatPertandingan,
  buatRoundRobin,
  ubahPertandingan,
  hapusPertandingan,
  tambahKejadian,
  hapusKejadian,
  setMotm,
} = pertandinganService;

// ===========================================================================
// PART 1: services with a logging fake Prisma
// ===========================================================================
const NOW = new Date("2026-06-10T05:00:00Z");
const PAST = new Date("2026-06-07T23:00:00Z");
const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 2, role: "user", playerId: 11 };

// Full player rows as a careless DB would return them (select ignored): the
// service itself must reduce every player to { id, nama }.
const pemainPenuh = (id) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `08000000${String(id).padStart(4, "0")}`,
  skillPot: (id % 3) + 1,
  posisiDefault: "MID",
  tglBergabung: PAST,
  isActive: true,
});

const eventDummy = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  formasi: "2-2-1",
  jumlahTim: 2,
  status: "closed",
  tglEvent: PAST,
  kehadiranDikonfirmasiPada: null,
  ...over,
});

// Event 1: team 1 = 11, 12; team 2 = 21, 22. Player 13 is a participant
// without a team. Event 2: team 1 = 41, team 2 = 42.
const ASSIGNMENTS = [
  { eventId: 1, playerId: 11, teamNumber: 1, teamColor: "Merah", posisi: "GK" },
  { eventId: 1, playerId: 12, teamNumber: 1, teamColor: "Merah", posisi: "MID" },
  { eventId: 1, playerId: 21, teamNumber: 2, teamColor: "Hitam", posisi: "GK" },
  { eventId: 1, playerId: 22, teamNumber: 2, teamColor: "Hitam", posisi: "FW" },
  { eventId: 2, playerId: 41, teamNumber: 1, teamColor: "Merah", posisi: "GK" },
  { eventId: 2, playerId: 42, teamNumber: 2, teamColor: "Hitam", posisi: "GK" },
];
const PARTICIPANTS = [
  ...ASSIGNMENTS.map((a, i) => ({ id: 100 + i, eventId: a.eventId, playerId: a.playerId, posisiUntukEvent: a.posisi, hadir: null })),
  { id: 199, eventId: 1, playerId: 13, posisiUntukEvent: "DEF", hadir: null },
];
const M1 = { id: 501, eventId: 1, urutan: 1, timA: 1, timB: 2 };
const M_OTHER = { id: 601, eventId: 2, urutan: 1, timA: 1, timB: 2 };

const READ_METHODS = new Set(["findUnique", "findMany", "findFirst", "count", "aggregate"]);
const TX_END = "$transaction:end";
const WRITE_METHODS = new Set(["create", "createMany", "update", "upsert", "delete", "deleteMany"]);

function makeDb({
  events = [eventDummy(), eventDummy({ id: 2, judul: "Event Dua" })],
  assignments = ASSIGNMENTS,
  participants = PARTICIPANTS,
  pertandingan = [],
  kejadian = [],
  motm = [],
} = {}) {
  const log = [];
  const ids = new Set([...assignments.map((a) => a.playerId), ...participants.map((p) => p.playerId)]);
  const players = new Map([...ids].map((id) => [id, pemainPenuh(id)]));
  const s = {
    events: new Map(events.map((e) => [e.id, { ...e }])),
    assignments: assignments.map((a) => ({ ...a })),
    participants: participants.map((p) => ({ ...p })),
    pertandingan: pertandingan.map((p) => ({ status: "terjadwal", waktuMulai: null, ...p })),
    kejadian: kejadian.map((k) => ({ assistPlayerId: null, bunuhDiri: false, menit: null, ...k })),
    motm: new Map(motm.map((m) => [m.eventId, { ...m }])),
    nextId: 1000,
  };
  const withPlayers = (k) => ({
    ...k,
    player: k.playerId ? players.get(k.playerId) : null,
    assistPlayer: k.assistPlayerId ? players.get(k.assistPlayerId) : null,
  });
  const models = {
    $queryRaw: async () => [],
    event: {
      findUnique: async ({ where }) => (s.events.has(where.id) ? { ...s.events.get(where.id) } : null),
      update: async ({ where, data }) => Object.assign(s.events.get(where.id), data),
      delete: async ({ where }) => s.events.delete(where.id),
    },
    teamAssignment: {
      findMany: async ({ where }) =>
        s.assignments.filter((a) => a.eventId === where.eventId).map((a) => ({ ...a, player: players.get(a.playerId) })),
      count: async ({ where }) => s.assignments.filter((a) => a.eventId === where.eventId).length,
      deleteMany: async ({ where }) => {
        s.assignments = s.assignments.filter((a) => !(a.eventId === where.eventId && (where.playerId === undefined || a.playerId === where.playerId)));
        return {};
      },
      createMany: async () => ({}),
    },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: {
      findMany: async ({ where }) =>
        s.participants.filter((p) => p.eventId === where.eventId).map((p) => ({ ...p, player: players.get(p.playerId) })),
      findUnique: async ({ where }) => {
        const k = where.eventId_playerId;
        const p = k
          ? s.participants.find((x) => x.eventId === k.eventId && x.playerId === k.playerId)
          : s.participants.find((x) => x.id === where.id);
        return p ? { ...p } : null;
      },
      delete: async ({ where }) => {
        s.participants = s.participants.filter((p) => p.id !== where.id);
        return {};
      },
    },
    pointTransaction: { count: async () => 0 },
    pertandingan: {
      findMany: async ({ where, include }) =>
        s.pertandingan
          .filter((p) => p.eventId === where.eventId)
          .sort((a, b) => a.urutan - b.urutan)
          .map((p) => ({
            ...p,
            ...(include && include.kejadian ? { kejadian: s.kejadian.filter((k) => k.pertandinganId === p.id).map(withPlayers) } : {}),
          })),
      count: async ({ where }) => s.pertandingan.filter((p) => p.eventId === where.eventId).length,
      findFirst: async ({ where }) => {
        const rows = s.pertandingan.filter((p) => p.eventId === where.eventId).sort((a, b) => b.urutan - a.urutan);
        return rows[0] ? { urutan: rows[0].urutan } : null;
      },
      aggregate: async ({ where }) => {
        const rows = s.pertandingan.filter((p) => p.eventId === where.eventId);
        return { _count: { _all: rows.length }, _max: { urutan: rows.length ? Math.max(...rows.map((p) => p.urutan)) : null } };
      },
      findUnique: async ({ where }) => {
        const p = s.pertandingan.find((x) => x.id === where.id);
        return p ? { ...p } : null;
      },
      create: async ({ data }) => {
        const row = { id: s.nextId++, ...data };
        s.pertandingan.push(row);
        return { ...row };
      },
      createMany: async ({ data }) => {
        for (const d of data) s.pertandingan.push({ id: s.nextId++, ...d });
        return { count: data.length };
      },
      update: async ({ where, data }) => Object.assign(s.pertandingan.find((x) => x.id === where.id), data),
      delete: async ({ where }) => {
        s.pertandingan = s.pertandingan.filter((x) => x.id !== where.id);
        return {};
      },
    },
    kejadianPertandingan: {
      count: async ({ where }) => s.kejadian.filter((k) => k.pertandinganId === where.pertandinganId).length,
      findUnique: async ({ where }) => {
        const k = s.kejadian.find((x) => x.id === where.id);
        return k ? { ...k } : null;
      },
      create: async ({ data }) => {
        const row = { id: s.nextId++, ...data };
        s.kejadian.push(row);
        return { ...row };
      },
      delete: async ({ where }) => {
        s.kejadian = s.kejadian.filter((x) => x.id !== where.id);
        return {};
      },
    },
    motmEvent: {
      findUnique: async ({ where }) => {
        const m = s.motm.get(where.eventId);
        return m ? { ...m, player: players.get(m.playerId) } : null;
      },
      upsert: async ({ where, create, update }) => {
        const m = s.motm.has(where.eventId) ? { ...s.motm.get(where.eventId), ...update } : { ...create };
        s.motm.set(where.eventId, m);
        return m;
      },
      deleteMany: async ({ where }) => ({ count: s.motm.delete(where.eventId) ? 1 : 0 }),
    },
  };
  const client = {};
  for (const [name, val] of Object.entries(models)) {
    if (typeof val === "function") {
      client[name] = vi.fn(async (...a) => {
        log.push(name);
        return val(...a);
      });
    } else {
      client[name] = {};
      for (const [m, f] of Object.entries(val)) {
        client[name][m] = vi.fn(async (...a) => {
          log.push(`${name}.${m}`);
          return f(...a);
        });
      }
    }
  }
  const prisma = {
    ...client,
    $transaction: vi.fn(async (fn) => {
      log.push("$transaction");
      const hasil = await fn(client);
      log.push(TX_END);
      return hasil;
    }),
  };
  const writes = () => log.filter((l) => WRITE_METHODS.has(l.split(".")[1]));
  return { prisma, s, log, writes, deps: { prisma, now: NOW } };
}

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

// Keys that must never appear anywhere in a F5b overview (A16).
const FORBIDDEN_KEYS = ["noHp", "skillPot", "posisi", "posisiDefault", "posisiUntukEvent", "tglBergabung", "isActive", "username", "passwordHash", "account", "user", "hadir"];
const PLAYER_KEYS_PUBLIK = new Set(["id", "nama"]);
const REKAP_KEYS = new Set(["playerId", "nama", "gol", "assist", "golBunuhDiri", "kartuKuning", "kartuMerah", "teamNumber"]);

function allKeys(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, out));
  else if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}

function expectOverviewPrivate(data) {
  const keys = allKeys(data);
  for (const k of FORBIDDEN_KEYS) expect(keys.has(k), `key ${k} leaked`).toBe(false);
  expect(JSON.stringify(data)).not.toMatch(/08000000/);
  for (const m of data.pertandingan) {
    for (const k of m.kejadian) {
      for (const p of [k.pemain, k.assist]) if (p) expect(new Set(Object.keys(p))).toEqual(PLAYER_KEYS_PUBLIK);
    }
  }
  if (data.motm) expect(new Set(Object.keys(data.motm))).toEqual(PLAYER_KEYS_PUBLIK);
  for (const r of data.rekapPemain) for (const k of Object.keys(r)) expect(REKAP_KEYS.has(k), `rekap key ${k}`).toBe(true);
}

// ---------------------------------------------------------------------------
// 1. Privacy of the overview (A16)
// ---------------------------------------------------------------------------
describe("privacy: overview only exposes { id, nama } even if the DB returns full rows", () => {
  const seeded = () =>
    makeDb({
      pertandingan: [M1],
      kejadian: [
        { id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, menit: 3 },
        { id: 2, pertandinganId: 501, jenis: "kartu_kuning", tim: 2, playerId: 22, menit: 9 },
      ],
      motm: [{ eventId: 1, playerId: 21 }],
    });

  it.each([
    ["member", MEMBER],
    ["admin", ADMIN],
  ])("GET as %s", async (_l, viewer) => {
    const data = await ambilPertandinganEvent(viewer, 1, seeded().deps);
    expect(data.pertandingan[0].kejadian).toHaveLength(2);
    expect(data.motm).toEqual({ id: 21, nama: "Pemain 21" });
    expectOverviewPrivate(data);
  });

  it("overview returned by every admin write has the same restricted shape", async () => {
    const results = [];
    let db = seeded();
    results.push(await buatPertandingan(ADMIN, 1, { timA: 2, timB: 1 }, db.deps));
    results.push(await ubahPertandingan(ADMIN, 1, 501, { waktuMulai: "2026-06-08T01:00:00Z" }, db.deps));
    results.push(await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 2, playerId: 21, assistPlayerId: 22 }, db.deps));
    results.push(await hapusKejadian(ADMIN, 1, 501, 2, db.deps));
    results.push(await setMotm(ADMIN, 1, { playerId: 12 }, db.deps));
    results.push(await hapusPertandingan(ADMIN, 1, 1000, db.deps));
    db = makeDb();
    results.push(await buatRoundRobin(ADMIN, 1, { putaran: 2 }, db.deps));
    for (const r of results) expectOverviewPrivate(r);
  });

  it("the event row itself (judul, kuota, batasDaftar ...) is not echoed in the overview", async () => {
    const db = makeDb({ events: [eventDummy({ judul: "Judul Rahasia Dummy", batasDaftar: PAST, nilaiPoin: 7 })] });
    const data = await ambilPertandinganEvent(MEMBER, 1, db.deps);
    expect(Object.keys(data).sort()).toEqual(["bolehDicatat", "eventId", "jenis", "klasemen", "motm", "pertandingan", "rekapPemain", "status", "tim"]);
    expect(JSON.stringify(data)).not.toContain("Judul Rahasia Dummy");
  });
});

// ---------------------------------------------------------------------------
// 2. IDOR and ids from the URL (A11)
// ---------------------------------------------------------------------------
describe("IDOR: ids of another event / match", () => {
  const K = [
    { id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11 },
    { id: 2, pertandinganId: 601, jenis: "gol", tim: 1, playerId: 41 },
  ];

  it("event 2 in the URL cannot touch match 501 of event 1 (PUT / DELETE / kejadian)", async () => {
    const db = makeDb({ pertandingan: [M1, M_OTHER], kejadian: K });
    await expectError(ubahPertandingan(ADMIN, 2, 501, { status: "selesai" }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusPertandingan(ADMIN, 2, 501, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(tambahKejadian(ADMIN, 2, 501, { jenis: "gol", tim: 1 }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 2, 501, 1, db.deps), 404, MSG.MATCH_NOT_FOUND);
    expect(db.writes()).toEqual([]);
  });

  it("own match + kejadian of the other event's match -> 404 (both directions), nothing deleted", async () => {
    const db = makeDb({ pertandingan: [M1, M_OTHER], kejadian: K });
    await expectError(hapusKejadian(ADMIN, 1, 501, 2, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 2, 601, 1, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    expect(db.s.kejadian).toHaveLength(2);
    expect(db.writes()).toEqual([]);
  });

  it("MOTM of event 2 cannot be a player of event 1 and vice versa", async () => {
    const db = makeDb();
    await expectError(setMotm(ADMIN, 2, { playerId: 11 }, db.deps), 400, MSG.MOTM_NOT_IN_EVENT);
    await expectError(setMotm(ADMIN, 1, { playerId: 41 }, db.deps), 400, MSG.MOTM_NOT_IN_EVENT);
    expect(db.writes()).toEqual([]);
  });

  const BAD_IDS = ["-1", "0", "1.5", "1e3", "0x10", "+1", "1 2", "", "abc", "99999999999999999999", "9007199254740993", null, undefined, -1, 0, 1.5, NaN, Infinity];

  it.each(BAD_IDS.map((v) => [`${typeof v} ${String(v)}`, v]))("pertandinganId %s -> 404 before any transaction (PUT/DELETE/kejadian)", async (_l, id) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, id, { status: "selesai" }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusPertandingan(ADMIN, 1, id, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(tambahKejadian(ADMIN, 1, id, { jenis: "gol", tim: 1 }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 1, id, 1, db.deps), 404, MSG.MATCH_NOT_FOUND);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(BAD_IDS.map((v) => [`${typeof v} ${String(v)}`, v]))("kejadianId %s -> 404 before any transaction", async (_l, id) => {
    const db = makeDb({ pertandingan: [M1], kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1 }] });
    await expectError(hapusKejadian(ADMIN, 1, 501, id, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(BAD_IDS.map((v) => [`${typeof v} ${String(v)}`, v]))("eventId %s -> 404 on every write, no lock taken", async (_l, id) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(buatPertandingan(ADMIN, id, { timA: 1, timB: 2 }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(buatRoundRobin(ADMIN, id, { putaran: 1 }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(ubahPertandingan(ADMIN, id, 501, { status: "selesai" }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(hapusPertandingan(ADMIN, id, 501, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(tambahKejadian(ADMIN, id, 501, { jenis: "gol", tim: 1 }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, id, 501, 1, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(setMotm(ADMIN, id, { playerId: 11 }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(ambilPertandinganEvent(ADMIN, id, db.deps), 404, MSG.EVENT_NOT_FOUND);
    expect(db.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("unknown but well-formed ids -> 404 inside the transaction, nothing written", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, 2147483647, { status: "selesai" }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 1, 501, 2147483647, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    await expectError(setMotm(ADMIN, 2147483647, { playerId: null }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    expect(db.writes()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 3. Malicious / malformed bodies
// ---------------------------------------------------------------------------
describe("body: wrong types never reach Prisma", () => {
  it.each([
    [{ timA: ["1"], timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: { a: 1 }, timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: "1.5", timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: "1e0", timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: true, timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: -1, timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: "abc", timB: 2 }, MSG.TIM_A_INVALID],
    [{ timA: 1, timB: null }, MSG.TIM_B_INVALID],
    [{ timA: 1, timB: [2] }, MSG.TIM_B_INVALID],
    [{ timA: 1, timB: 1e21 }, MSG.TEAM_NOT_IN_EVENT],
    [{ timA: "1", timB: " 1 " }, MSG.TEAMS_SAME],
  ])("POST match %j -> 400", async (body, message) => {
    const db = makeDb();
    await expectError(buatPertandingan(ADMIN, 1, body, db.deps), 400, message);
    expect(db.writes()).toEqual([]);
  });

  it.each([["besok"], ["2026-13-01"], ["2026-06-08T25:00:00Z"], ["2026-06-08xyz"], [{}], [[]], [true], [["2026-06-08"]], [{ toString: "2026-06-08" }]])(
    "POST match waktuMulai %j -> 400 before the transaction",
    async (waktuMulai) => {
      const db = makeDb();
      await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2, waktuMulai }, db.deps), 400, MSG.WAKTU_INVALID);
      await expectError(ubahPertandingan(ADMIN, 1, 501, { waktuMulai }, db.deps), 400, MSG.WAKTU_INVALID);
      expect(db.prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  // BUG candidate: a date that does not exist rolls over silently
  // (new Date("2026-02-30") is 2026-03-02) instead of 400 WAKTU_INVALID.
  it("POST match waktuMulai on a non-existent calendar day (2026-02-30) -> 400", async () => {
    const db = makeDb();
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2, waktuMulai: "2026-02-30" }, db.deps), 400, MSG.WAKTU_INVALID);
    expect(db.writes()).toEqual([]);
  });

  it.each([[3], [-1], [0], [true], [[2]], [{}], ["2.0"], [" 3 "], ["1e0"], [2.5], [NaN]])("round robin putaran %j -> 400, no transaction", async (putaran) => {
    const db = makeDb();
    await expectError(buatRoundRobin(ADMIN, 1, { putaran }, db.deps), 400, MSG.PUTARAN_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("round robin putaran ' 2 ' (padded digit string) and 2.0 are accepted", async () => {
    expect((await buatRoundRobin(ADMIN, 1, { putaran: " 2 " }, makeDb().deps)).pertandingan).toHaveLength(2);
    expect((await buatRoundRobin(ADMIN, 1, { putaran: 2.0 }, makeDb().deps)).pertandingan).toHaveLength(2);
  });

  it.each([
    [{ jenis: ["gol"], tim: 1 }, MSG.JENIS_INVALID],
    [{ jenis: "GOL", tim: 1 }, MSG.JENIS_INVALID],
    [{ jenis: null, tim: 1 }, MSG.JENIS_INVALID],
    [{ jenis: "gol", tim: "3" }, MSG.TIM_NOT_IN_MATCH],
    [{ jenis: "gol", tim: 0 }, MSG.TIM_INVALID],
    [{ jenis: "gol", tim: -1 }, MSG.TIM_INVALID],
    [{ jenis: "gol", tim: "1.5" }, MSG.TIM_INVALID],
    [{ jenis: "gol", tim: [1] }, MSG.TIM_INVALID],
    [{ jenis: "gol", tim: { n: 1 } }, MSG.TIM_INVALID],
    [{ jenis: "gol", tim: 1, menit: "12.5" }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: 12.5 }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: "1e1" }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: -1 }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: "-1" }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: 201 }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: "abc" }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: [5] }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: true }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, menit: " " }, MSG.MENIT_INVALID],
    [{ jenis: "gol", tim: 1, playerId: "11abc" }, MSG.PLAYER_ID_INVALID],
    [{ jenis: "gol", tim: 1, playerId: [11] }, MSG.PLAYER_ID_INVALID],
    [{ jenis: "gol", tim: 1, playerId: { id: 11 } }, MSG.PLAYER_ID_INVALID],
    [{ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: "12x" }, MSG.ASSIST_ID_INVALID],
    [{ jenis: "gol", tim: 1, playerId: 11, bunuhDiri: "true" }, MSG.BUNUH_DIRI_INVALID],
    [{ jenis: "gol", tim: 1, playerId: 11, bunuhDiri: 1 }, MSG.BUNUH_DIRI_INVALID],
    [{ jenis: "gol", tim: 1, playerId: 999 }, MSG.PLAYER_NOT_IN_EVENT],
    [{ jenis: "gol", tim: 1, playerId: 13 }, MSG.PLAYER_NOT_IN_EVENT],
    [{ jenis: "gol", tim: 1, playerId: 41 }, MSG.PLAYER_NOT_IN_EVENT],
    [{ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 13 }, MSG.ASSIST_NOT_IN_EVENT],
    // Above INT4: treated as an invalid id (never reaches Prisma).
    [{ jenis: "kartu_merah", tim: 2, playerId: 1e21 }, MSG.PLAYER_ID_INVALID],
  ])("POST kejadian %j -> 400, nothing written", async (body, message) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(tambahKejadian(ADMIN, 1, 501, body, db.deps), 400, message);
    expect(db.writes()).toEqual([]);
  });

  it.each([[0], [200], ["  7 "], ["007"], [null], [""]])("POST kejadian menit %j at the edges is accepted", async (menit) => {
    const db = makeDb({ pertandingan: [M1] });
    await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, menit }, db.deps);
    expect(db.s.kejadian).toHaveLength(1);
    expect(db.s.kejadian[0].menit === null || Number.isInteger(db.s.kejadian[0].menit)).toBe(true);
  });

  it.each([[[{ jenis: "gol", tim: 1 }]], ["gol"], [42], [true], [null]])("kejadian body %j that is not an object -> 400", async (body) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(tambahKejadian(ADMIN, 1, 501, body, db.deps), 400, MSG.BODY_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([[{ playerId: 13 }, 400], [{ playerId: [11] }, 400], [{ playerId: true }, 400], [{ playerId: { id: 11 } }, 400], [{ playerId: -11 }, 400], [[{ playerId: 11 }], 400]])(
    "PUT motm %j -> %i, nothing written",
    async (body, status) => {
      const db = makeDb();
      await expectError(setMotm(ADMIN, 1, body, db.deps), status);
      expect(db.writes()).toEqual([]);
    },
  );

  it.each([[{ timA: [1] }], [{ status: ["selesai"] }], [{ status: "SELESAI" }], [{ status: null }], [{ timB: "2x" }]])("PUT match %j -> 400, nothing written", async (body) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, 501, body, db.deps), 400);
    expect(db.writes()).toEqual([]);
  });

  it.each([[[1, 2]], ["x"], [null]])("PUT match body %j that is not an object -> 400", async (body) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, 501, body, db.deps), 400, MSG.BODY_INVALID);
  });
});

describe("body: extra fields are ignored", () => {
  const EXTRA = { id: 9, eventId: 2, urutan: 99, status: "selesai", dibuatOleh: 77, ditetapkanOleh: 77, pertandinganId: 601, createdAt: "2020-01-01" };

  it("POST match: urutan / eventId / status / dibuatOleh from the body are not used", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await buatPertandingan(ADMIN, 1, { ...EXTRA, timA: 2, timB: 1 }, db.deps);
    expect(db.prisma.pertandingan.create).toHaveBeenCalledWith({
      data: { eventId: 1, urutan: 2, timA: 2, timB: 1, waktuMulai: null, status: "terjadwal", dibuatOleh: 1 },
    });
  });

  it("POST round robin: rows belong to the URL event and the actor", async () => {
    const db = makeDb();
    await buatRoundRobin(ADMIN, 1, { ...EXTRA, putaran: 1 }, db.deps);
    const rows = db.prisma.pertandingan.createMany.mock.calls[0][0].data;
    expect(rows.every((r) => r.eventId === 1 && r.dibuatOleh === 1 && r.status === "terjadwal" && r.waktuMulai === null)).toBe(true);
    expect(rows.map((r) => r.urutan)).toEqual([1]);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["dibuatOleh", "eventId", "status", "timA", "timB", "urutan", "waktuMulai"]);
  });

  it("PUT match: only timA / timB / waktuMulai / status are written", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await ubahPertandingan(ADMIN, 1, 501, { ...EXTRA, status: "terjadwal", waktuMulai: "2026-06-08T01:00:00Z" }, db.deps);
    expect(db.prisma.pertandingan.update).toHaveBeenCalledWith({ where: { id: 501 }, data: { waktuMulai: new Date("2026-06-08T01:00:00Z") } });
    expect(db.s.pertandingan[0]).toMatchObject({ eventId: 1, urutan: 1 });
  });

  it("POST kejadian: pertandinganId / dibuatOleh / id from the body are not used", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await tambahKejadian(ADMIN, 1, 501, { ...EXTRA, jenis: "kartu_kuning", tim: 2, playerId: "22", menit: "45" }, db.deps);
    expect(db.prisma.kejadianPertandingan.create).toHaveBeenCalledWith({
      data: { pertandinganId: 501, jenis: "kartu_kuning", tim: 2, playerId: 22, assistPlayerId: null, bunuhDiri: false, menit: 45, dibuatOleh: 1 },
    });
  });

  it("PUT motm: eventId / ditetapkanOleh from the body are not used", async () => {
    const db = makeDb();
    await setMotm(ADMIN, 1, { ...EXTRA, playerId: 12 }, db.deps);
    expect(db.prisma.motmEvent.upsert).toHaveBeenCalledWith({
      where: { eventId: 1 },
      create: { eventId: 1, playerId: 12, ditetapkanOleh: 1 },
      update: { playerId: 12, ditetapkanOleh: 1 },
    });
    expect(db.s.motm.has(2)).toBe(false);
  });

  it("actor without an integer id is recorded as null, not as a body value", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await tambahKejadian({ id: "1", role: "admin" }, 1, 501, { jenis: "gol", tim: 1, dibuatOleh: 5 }, db.deps);
    expect(db.prisma.kejadianPertandingan.create.mock.calls[0][0].data.dibuatOleh).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 4. Race / order: lock first, guards, repeated calls
// ---------------------------------------------------------------------------
describe("lock is taken before any read in every write", () => {
  const OPS = [
    ["buatPertandingan", (d) => buatPertandingan(ADMIN, 1, { timA: 2, timB: 1 }, d)],
    ["buatRoundRobin", (d) => buatRoundRobin(ADMIN, 2, { putaran: 1 }, d)],
    ["ubahPertandingan", (d) => ubahPertandingan(ADMIN, 1, 502, { timA: 2, timB: 1, status: "selesai" }, d)],
    ["hapusPertandingan", (d) => hapusPertandingan(ADMIN, 1, 502, d)],
    ["tambahKejadian", (d) => tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11 }, d)],
    ["hapusKejadian", (d) => hapusKejadian(ADMIN, 1, 501, 1, d)],
    ["setMotm (set)", (d) => setMotm(ADMIN, 1, { playerId: 11 }, d)],
    ["setMotm (remove)", (d) => setMotm(ADMIN, 1, { playerId: null }, d)],
  ];

  it.each(OPS)("%s: $transaction(TX_OPTIONS) -> $queryRaw (FOR UPDATE) -> reads -> write", async (_n, op) => {
    const db = makeDb({
      events: [eventDummy({ kehadiranDikonfirmasiPada: PAST }), eventDummy({ id: 2 })],
      pertandingan: [M1, { id: 502, eventId: 1, urutan: 2, timA: 1, timB: 2 }],
      kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 12 }],
      motm: [{ eventId: 1, playerId: 21 }],
    });
    await op(db.deps);
    expect(db.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(db.prisma.$transaction.mock.calls[0][1]).toEqual(TX_OPTIONS);
    expect(db.log[0]).toBe("$transaction");
    expect(db.log[1]).toBe("$queryRaw");
    expect(db.log[2]).toBe("event.findUnique");
    // The lock statement is FOR UPDATE on events with the event id bound.
    const [strings, eventId] = db.prisma.$queryRaw.mock.calls[0];
    expect(strings.join("?")).toMatch(/FROM events WHERE id = \? FOR UPDATE/);
    expect(Number.isInteger(eventId)).toBe(true);
    // Exactly one lock, and at least one write after it.
    expect(db.log.filter((l) => l === "$queryRaw")).toHaveLength(1);
    expect(db.writes().length).toBeGreaterThan(0);
    const firstWrite = db.log.findIndex((l) => WRITE_METHODS.has(l.split(".")[1]));
    expect(firstWrite).toBeGreaterThan(1);
    // Every model read comes after the lock.
    const lockAt = db.log.indexOf("$queryRaw");
    db.log.forEach((l, i) => {
      if (READ_METHODS.has(l.split(".")[1])) expect(i).toBeGreaterThan(lockAt);
    });
  });

  it.each(OPS)("%s (S2): validation reads and writes inside the transaction, overview reads after commit", async (_n, op) => {
    const db = makeDb({
      events: [eventDummy({ kehadiranDikonfirmasiPada: PAST }), eventDummy({ id: 2 })],
      pertandingan: [M1, { id: 502, eventId: 1, urutan: 2, timA: 1, timB: 2 }],
      kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 12 }],
      motm: [{ eventId: 1, playerId: 21 }],
    });
    const data = await op(db.deps);
    const end = db.log.indexOf(TX_END);
    expect(end).toBeGreaterThan(1);
    expect(db.log.filter((l) => l === TX_END)).toHaveLength(1);
    // Every write is inside the transaction.
    db.log.forEach((l, i) => {
      if (WRITE_METHODS.has(l.split(".")[1])) expect(i).toBeLessThan(end);
    });
    // After commit: exactly the three overview reads, nothing else.
    expect(db.log.slice(end + 1).sort()).toEqual(["motmEvent.findUnique", "pertandingan.findMany", "teamAssignment.findMany"]);
    // The overview uses the plain client (not tx) and has the usual shape.
    expect(Object.keys(data).sort()).toEqual(["bolehDicatat", "eventId", "jenis", "klasemen", "motm", "pertandingan", "rekapPemain", "status", "tim"]);
    expect(Array.isArray(data.pertandingan)).toBe(true);
  });

  it("S2: an error inside the transaction builds no overview", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 9 }, db.deps), 400, MSG.TEAM_NOT_IN_EVENT);
    expect(db.log).not.toContain(TX_END);
    expect(db.log).not.toContain("pertandingan.findMany");
    expect(db.writes()).toEqual([]);
  });

  it("S2: buatPertandingan reads count and last urutan with one aggregate under the lock", async () => {
    const db = makeDb({ pertandingan: [M1, { id: 502, eventId: 1, urutan: 7, timA: 1, timB: 2 }] });
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    const agg = db.log.indexOf("pertandingan.aggregate");
    expect(agg).toBeGreaterThan(db.log.indexOf("$queryRaw"));
    expect(agg).toBeLessThan(db.log.indexOf(TX_END));
    expect(db.log).not.toContain("pertandingan.count");
    expect(db.log).not.toContain("pertandingan.findFirst");
    expect(db.prisma.pertandingan.aggregate).toHaveBeenCalledWith({
      where: { eventId: 1 },
      _count: { _all: true },
      _max: { urutan: true },
    });
    expect(db.prisma.pertandingan.create.mock.calls[0][0].data.urutan).toBe(8);
  });

  it("no F5b write calls a model method outside the transaction", async () => {
    for (const [, op] of OPS) {
      const db = makeDb({
        pertandingan: [M1, { id: 502, eventId: 1, urutan: 2, timA: 1, timB: 2 }],
        kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 12 }],
      });
      await op(db.deps);
      expect(db.log[0]).toBe("$transaction");
    }
  });
});

describe("guards on older endpoints read the match count under the lock (A13-A15)", () => {
  const withDb = async (svc, prisma, fn) => {
    const saved = svc.db;
    svc.db = prisma;
    try {
      return await fn();
    } finally {
      svc.db = saved;
    }
  };
  const lockBeforeCount = (db) => {
    const lock = db.log.indexOf("$queryRaw");
    const count = db.log.indexOf("pertandingan.count");
    expect(lock).toBeGreaterThan(-1);
    expect(count).toBeGreaterThan(lock);
  };

  it("PUT event jumlahTim", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(withDb(eventService, db.prisma, () => eventService.updateEvent(1, { jumlahTim: 3 }, ADMIN)), 409, MSG.UPDATE_HAS_MATCHES);
    lockBeforeCount(db);
    expect(db.writes()).toEqual([]);
  });

  it("S3: PUT event status open with a MOTM but no matches -> 409, MOTM read under the lock", async () => {
    const db = makeDb({ motm: [{ eventId: 1, playerId: 11 }] });
    await expectError(withDb(eventService, db.prisma, () => eventService.updateEvent(1, { status: "open" }, ADMIN)), 409, MSG.UPDATE_HAS_MOTM);
    const lock = db.log.indexOf("$queryRaw");
    expect(db.log.indexOf("motmEvent.findUnique")).toBeGreaterThan(lock);
    expect(lock).toBeGreaterThan(-1);
    expect(db.writes()).toEqual([]);
    expect(db.s.events.get(1).status).toBe("closed");
  });

  it("S3: PUT event status completed with a MOTM is allowed", async () => {
    const db = makeDb({ motm: [{ eventId: 1, playerId: 11 }] });
    await withDb(eventService, db.prisma, () => eventService.updateEvent(1, { status: "completed" }, ADMIN));
    expect(db.s.events.get(1).status).toBe("completed");
  });

  it("DELETE event", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(withDb(eventService, db.prisma, () => eventService.deleteEvent(1)), 409, MSG.DELETE_HAS_MATCHES);
    lockBeforeCount(db);
    expect(db.s.events.has(1)).toBe(true);
  });

  it("save-teams", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const teams = [
      { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 11 }] } },
      { teamId: 2, teamColor: "Hitam", players: { GK: [{ id: 21 }] } },
    ];
    await expectError(withDb(randomizerService, db.prisma, () => randomizerService.saveTeamAssignments(1, teams)), 409, MSG.SAVE_TEAMS_HAS_MATCHES);
    lockBeforeCount(db);
    expect(db.writes()).toEqual([]);
  });

  it("admin removes a participant", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(registrationService.adminRemoveParticipant(1, 100, db.deps), 409, MSG.PARTICIPANT_HAS_MATCHES);
    lockBeforeCount(db);
    expect(db.writes()).toEqual([]);
  });
});

describe("race / sequence scenarios", () => {
  it("round robin twice in a row: the second call -> 409, schedule unchanged", async () => {
    const db = makeDb();
    const first = await buatRoundRobin(ADMIN, 1, { putaran: 2 }, db.deps);
    expect(first.pertandingan).toHaveLength(2);
    await expectError(buatRoundRobin(ADMIN, 1, { putaran: 1 }, db.deps), 409, MSG.ALREADY_SCHEDULED);
    expect(db.s.pertandingan).toHaveLength(2);
    expect(db.prisma.pertandingan.createMany).toHaveBeenCalledTimes(1);
  });

  it("manual match then round robin -> 409 (no mixing)", async () => {
    const db = makeDb();
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    await expectError(buatRoundRobin(ADMIN, 1, {}, db.deps), 409, MSG.ALREADY_SCHEDULED);
    expect(db.s.pertandingan).toHaveLength(1);
  });

  it("match created -> save-teams 409 -> team numbers and assignments unchanged", async () => {
    const db = makeDb();
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    const before = JSON.stringify(db.s.assignments);
    const saved = randomizerService.db;
    randomizerService.db = db.prisma;
    try {
      await expectError(
        randomizerService.saveTeamAssignments(1, [
          { teamId: 1, teamColor: "Hitam", players: { GK: [{ id: 21 }] } },
          { teamId: 2, teamColor: "Merah", players: { GK: [{ id: 11 }] } },
        ]),
        409,
        MSG.SAVE_TEAMS_HAS_MATCHES,
      );
    } finally {
      randomizerService.db = saved;
    }
    expect(JSON.stringify(db.s.assignments)).toBe(before);
  });

  it("remove a scorer after matches exist -> 409 (guard); the player stays on the team and can still be recorded", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(registrationService.adminRemoveParticipant(1, 100, db.deps), 409, MSG.PARTICIPANT_HAS_MATCHES);
    expect(db.s.participants.some((p) => p.id === 100)).toBe(true);
    expect(db.s.assignments.some((a) => a.eventId === 1 && a.playerId === 11)).toBe(true);
    const data = await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11 }, db.deps);
    expect(data.pertandingan[0].skorA).toBe(1);
  });

  it("member self-cancel after teams + matches -> 409, nothing deleted", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(registrationService.cancelSelf(MEMBER, 1, db.deps), 409);
    expect(db.writes()).toEqual([]);
  });

  it("player row deleted meanwhile (FK P2003 on insert) -> 409 FK message, never 500", async () => {
    const db = makeDb({ pertandingan: [M1] });
    db.prisma.kejadianPertandingan.create.mockRejectedValueOnce(Object.assign(new Error("fk kejadian_pertandingan_player_id_fkey"), { code: "P2003" }));
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11 }, db.deps), 409, MSG.FK);
  });

  it("assignment of the player gone (e.g. legacy data) -> 400 PLAYER_NOT_IN_EVENT, nothing written", async () => {
    const db = makeDb({ pertandingan: [M1], assignments: ASSIGNMENTS.filter((a) => a.playerId !== 11) });
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11 }, db.deps), 400, MSG.PLAYER_NOT_IN_EVENT);
    expect(db.writes()).toEqual([]);
  });

  it("after a kejadian exists the match cannot be deleted or re-paired; deleting the kejadian unlocks it", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1 }, db.deps);
    const kId = db.s.kejadian[0].id;
    await expectError(hapusPertandingan(ADMIN, 1, 501, db.deps), 409, MSG.MATCH_HAS_KEJADIAN);
    await expectError(ubahPertandingan(ADMIN, 1, 501, { timA: 2, timB: 1 }, db.deps), 409, MSG.MATCH_HAS_KEJADIAN);
    await hapusKejadian(ADMIN, 1, 501, kId, db.deps);
    await hapusPertandingan(ADMIN, 1, 501, db.deps);
    expect(db.s.pertandingan).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 5. Prisma error mapping (service level)
// ---------------------------------------------------------------------------
describe("Prisma errors: P2002 / P2003 -> 409, others unchanged (-> 500 generic)", () => {
  const prismaErr = (code, msg = "internal detail SELECT * FROM players") => Object.assign(new Error(msg), { code });

  it.each([
    ["round robin createMany P2002", (db) => db.prisma.pertandingan.createMany, (d) => buatRoundRobin(ADMIN, 2, {}, d), "P2002"],
    ["round robin createMany P2003", (db) => db.prisma.pertandingan.createMany, (d) => buatRoundRobin(ADMIN, 2, {}, d), "P2003"],
    ["PUT match update P2003", (db) => db.prisma.pertandingan.update, (d) => ubahPertandingan(ADMIN, 1, 501, { status: "selesai" }, d), "P2003"],
    ["DELETE match P2003", (db) => db.prisma.pertandingan.delete, (d) => hapusPertandingan(ADMIN, 1, 502, d), "P2003"],
    ["kejadian create P2002", (db) => db.prisma.kejadianPertandingan.create, (d) => tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1 }, d), "P2002"],
    ["kejadian delete P2003", (db) => db.prisma.kejadianPertandingan.delete, (d) => hapusKejadian(ADMIN, 1, 501, 1, d), "P2003"],
    ["motm upsert P2002", (db) => db.prisma.motmEvent.upsert, (d) => setMotm(ADMIN, 1, { playerId: 11 }, d), "P2002"],
    ["motm upsert P2003", (db) => db.prisma.motmEvent.upsert, (d) => setMotm(ADMIN, 1, { playerId: 11 }, d), "P2003"],
  ])("%s -> 409 ServiceError without the Prisma message", async (_l, pick, op, code) => {
    const db = makeDb({
      pertandingan: [M1, { id: 502, eventId: 1, urutan: 2, timA: 1, timB: 2 }],
      kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1 }],
    });
    pick(db).mockRejectedValueOnce(prismaErr(code));
    const err = await op(db.deps).catch((e) => e);
    expect(pick(db)).toHaveBeenCalled();
    expect(err).toMatchObject({ name: "ServiceError", status: 409 });
    expect(err.message).not.toMatch(/SELECT|players/);
    expect(toHttpError(err)).toMatchObject({ status: 409, expected: true });
  });

  it("unexpected error is rethrown as is and maps to 500 'Server error.'", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const boom = new Error("connection to postgres://dummy-host failed");
    db.prisma.kejadianPertandingan.create.mockRejectedValueOnce(boom);
    const err = await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1 }, db.deps).catch((e) => e);
    expect(err).toBe(boom);
    expect(toHttpError(err)).toEqual({ status: 500, message: GENERIC_SERVER_ERROR, expected: false });
  });

  it("P2028 (transaction timeout) is not swallowed as 409; maps to 503", async () => {
    const db = makeDb();
    db.prisma.$transaction.mockRejectedValueOnce(prismaErr("P2028"));
    const err = await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps).catch((e) => e);
    expect(err.code).toBe("P2028");
    expect(toHttpError(err).status).toBe(503);
  });

  it("GET (no transaction): a DB failure is not turned into a ServiceError", async () => {
    const db = makeDb();
    db.prisma.pertandingan.findMany.mockRejectedValueOnce(new Error("secret detail"));
    const err = await ambilPertandinganEvent(ADMIN, 1, db.deps).catch((e) => e);
    expect(err.name).not.toBe("ServiceError");
    expect(toHttpError(err)).toMatchObject({ status: 500, message: GENERIC_SERVER_ERROR });
  });
});

// ---------------------------------------------------------------------------
// 6. Profile: only the account's own player
// ---------------------------------------------------------------------------
describe("profile statistics use only the account's player", () => {
  const profileDb = () => ({
    player: {
      findUnique: vi.fn(async ({ where }) => ({
        ...pemainPenuh(where.id),
        participants: [{ eventId: 1, posisiUntukEvent: "MID", hadir: null, event: { id: 1, judul: "Event A", tglEvent: PAST, status: "closed" } }],
        assignments: [],
      })),
    },
    daftarTungguEvent: daftarTungguKosong(),
    pointTransaction: { groupBy: vi.fn(async () => []) },
    kejadianPertandingan: {
      findMany: vi.fn(async () => [
        // A careless query could also return other players' rows: they must not count.
        { jenis: "gol", playerId: 12, assistPlayerId: null, bunuhDiri: false, pertandingan: { eventId: 1 } },
        { jenis: "kartu_merah", playerId: 12, assistPlayerId: null, bunuhDiri: false, pertandingan: { eventId: 1 } },
        { jenis: "gol", playerId: 11, assistPlayerId: null, bunuhDiri: false, pertandingan: { eventId: 1 } },
      ]),
    },
    motmEvent: { findMany: vi.fn(async () => []) },
  });

  it("rows of other players are not counted and nothing from them is returned", async () => {
    const prisma = profileDb();
    const p = await memberService.getMyProfile({ id: 7, role: "user", playerId: 11 }, { prisma });
    expect(p.statistikTotal).toEqual({ gol: 1, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: 0 });
    expect(JSON.stringify(p)).not.toContain("Pemain 12");
    expect(p.id).toBe(11);
  });

  it.each([[{ playerId: "12" }], [{ playerId: null }], [{ playerId: 1.5 }], [null], [{}]])("user %j without an integer playerId -> null, no query", async (user) => {
    const prisma = profileDb();
    expect(await memberService.getMyProfile(user, { prisma })).toBeNull();
    expect(prisma.player.findUnique).not.toHaveBeenCalled();
    expect(prisma.kejadianPertandingan.findMany).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// PART 2: HTTP (server.js) with the fake Prisma from the top of this file
// ===========================================================================
const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-pertandingan-gaps";
const BASE = { isActive: true, passwordHash: "x", mustChangePassword: false, tokenVersion: 0 };
const USERS = {
  admin: { id: 1, username: "admin_dummy", role: "admin", playerId: null, ...BASE },
  member: { id: 2, username: "member_dummy", role: "user", playerId: null, ...BASE },
  linkedMember: { id: 7, username: "member_terhubung", role: "user", playerId: 1, ...BASE },
  linkedAdmin: { id: 9, username: "admin_terhubung", role: "admin", playerId: 3, ...BASE },
  mustChangeLinked: { id: 10, username: "member_wajibganti", role: "user", playerId: 1, ...BASE, mustChangePassword: true },
  mustChangeAdmin: { id: 11, username: "admin_wajibganti", role: "admin", playerId: null, ...BASE, mustChangePassword: true },
};
const tokenOf = (key) => {
  const u = USERS[key];
  return jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: u.tokenVersion }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
};

const HTTP_PLAYERS = [1, 2, 3].map((id) => pemainPenuh(id));
const PLAYED = () => ({ ...eventDummy(), tglEvent: "2026-01-01T00:00:00.000Z" });
let currentEvent = PLAYED;

const WRITE_ROUTES = [
  ["post", "/api/events/1/pertandingan", { timA: 1, timB: 2 }],
  ["post", "/api/events/1/pertandingan/round-robin", { putaran: 1 }],
  ["put", "/api/events/1/pertandingan/1", { status: "selesai" }],
  ["delete", "/api/events/1/pertandingan/1", undefined],
  ["post", "/api/events/1/pertandingan/1/kejadian", { jenis: "gol", tim: 1 }],
  ["delete", "/api/events/1/pertandingan/1/kejadian/1", undefined],
  ["put", "/api/events/1/motm", { playerId: 1 }],
];
const ALL_ROUTES = [["get", "/api/events/1/pertandingan", undefined], ...WRITE_ROUTES];
const SPOOF = { role: "admin", isAdmin: true, userId: 1, playerId: 2, user: { role: "admin" } };

function send(method, path, tokenKey, body) {
  let req = request(app)[method](path);
  if (tokenKey) req = req.set("Authorization", `Bearer ${tokenOf(tokenKey)}`);
  if (body !== undefined) req = req.send(body);
  return req;
}

let app;
let savedSecret;
beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  Object.assign(httpOverrides, {
    user: {
      findUnique: async ({ where }) => {
        const u = Object.values(USERS).find((x) => x.id === where.id);
        return u ? { ...u } : null;
      },
      count: async () => Object.keys(USERS).length,
    },
    event: { findUnique: async () => currentEvent() },
    teamAssignment: {
      findMany: async () => [
        { playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK", player: HTTP_PLAYERS[0] },
        { playerId: 2, teamNumber: 1, teamColor: "Merah", posisi: "DEF", player: HTTP_PLAYERS[1] },
        { playerId: 3, teamNumber: 2, teamColor: "Hitam", posisi: "MID", player: HTTP_PLAYERS[2] },
      ],
    },
    player: {
      findUnique: async ({ where }) => {
        const p = HTTP_PLAYERS.find((x) => x.id === where.id);
        return p ? { ...p, participants: [], assignments: [] } : null;
      },
    },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
  // The fake must be the instance every service sees.
  expect(require("../services/database.js")).toBe(fakeHttpPrisma);
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

beforeEach(() => {
  currentEvent = PLAYED;
  for (const fn of httpFns) fn.mockClear();
  httpQueryRaw.mockClear();
  httpTxOptions.length = 0;
});

/** Every F5b model call that is not a plain read of the event / user. */
function f5bCalls() {
  const p = fakeHttpPrisma;
  const fns = [
    ...["findMany", "findUnique", "findFirst", "count", "create", "createMany", "update", "delete"].map((m) => p.pertandingan[m]),
    ...["findUnique", "count", "create", "delete"].map((m) => p.kejadianPertandingan[m]),
    ...["findUnique", "upsert", "deleteMany"].map((m) => p.motmEvent[m]),
  ];
  return fns.reduce((n, f) => n + f.mock.calls.length, 0) + httpQueryRaw.mock.calls.length;
}

describe("HTTP access to F5b routes", () => {
  it.each(WRITE_ROUTES.flatMap(([m, p, b]) => ["member", "linkedMember"].map((t) => [m.toUpperCase(), p, t, m, b])))(
    "%s %s as %s (body spoofs admin) -> 403, service never runs",
    async (_M, path, t, method, body) => {
      const res = await send(method, path, t, body === undefined ? undefined : { ...body, ...SPOOF });
      expect(res.status).toBe(403);
      expect(f5bCalls()).toBe(0);
      expect(httpTxOptions).toHaveLength(0);
    },
  );

  it.each(ALL_ROUTES.map(([m, p, b]) => [m.toUpperCase(), p, m, b]))("%s %s without a token -> 401, service never runs", async (_M, path, method, body) => {
    const res = await send(method, path, null, body);
    expect(res.status).toBe(401);
    expect(f5bCalls()).toBe(0);
  });

  it.each(ALL_ROUTES.flatMap(([m, p, b]) => ["mustChangeLinked", "mustChangeAdmin"].map((t) => [m.toUpperCase(), p, t, m, b])))(
    "%s %s as %s -> 403 MUST_CHANGE_PASSWORD, service never runs",
    async (_M, path, t, method, body) => {
      const res = await send(method, path, t, body);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
      expect(f5bCalls()).toBe(0);
    },
  );

  it.each([["admin"], ["linkedAdmin"], ["member"], ["linkedMember"]])("GET overview as %s -> 200 with data", async (t) => {
    const res = await send("get", "/api/events/1/pertandingan", t);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ eventId: 1, pertandingan: [], motm: null });
  });

  it.each([["linkedAdmin"], ["admin"]])("write as %s is not 401/403 and runs under the event lock", async (t) => {
    const res = await send("post", "/api/events/1/pertandingan", t, { timA: 1, timB: 2 });
    expect(res.status).toBe(201);
    expect(httpQueryRaw).toHaveBeenCalledTimes(1);
    expect(httpTxOptions[0]).toEqual(TX_OPTIONS);
  });

  it.each([["member"], ["linkedMember"]])("draft event: GET as %s -> 404, identical to a missing event", async (t) => {
    currentEvent = () => ({ ...PLAYED(), status: "draft" });
    const draft = await send("get", "/api/events/1/pertandingan", t);
    currentEvent = () => null;
    const missing = await send("get", "/api/events/1/pertandingan", t);
    expect(draft.status).toBe(404);
    expect(draft.body).toEqual(missing.body);
    expect(draft.body).toEqual({ error: "Event not found" });
  });

  it.each([["admin"], ["linkedAdmin"]])("draft event: GET as %s -> 200", async (t) => {
    currentEvent = () => ({ ...PLAYED(), status: "draft" });
    const res = await send("get", "/api/events/1/pertandingan", t);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("draft");
  });

  it("draft event: member write is 403 (role check before the event is loaded)", async () => {
    currentEvent = () => ({ ...PLAYED(), status: "draft" });
    const res = await send("put", "/api/events/1/motm", "linkedMember", { playerId: 1 });
    expect(res.status).toBe(403);
  });
});

describe("HTTP privacy", () => {
  it("GET overview as linked member: players only { id, nama }, no noHp / skillPot / posisi anywhere", async () => {
    fakeHttpPrisma.pertandingan.findMany.mockResolvedValueOnce([
      {
        id: 1, eventId: 1, urutan: 1, timA: 1, timB: 2, status: "selesai", waktuMulai: null,
        kejadian: [
          { id: 1, jenis: "gol", tim: 1, playerId: 1, assistPlayerId: 2, bunuhDiri: false, menit: 5, player: HTTP_PLAYERS[0], assistPlayer: HTTP_PLAYERS[1], dibuatOleh: 1 },
          { id: 2, jenis: "kartu_kuning", tim: 2, playerId: 3, assistPlayerId: null, bunuhDiri: false, menit: 8, player: HTTP_PLAYERS[2], assistPlayer: null, dibuatOleh: 1 },
        ],
      },
    ]);
    fakeHttpPrisma.motmEvent.findUnique.mockResolvedValueOnce({ eventId: 1, playerId: 3, ditetapkanOleh: 1, player: HTTP_PLAYERS[2] });
    const res = await send("get", "/api/events/1/pertandingan", "linkedMember");
    expect(res.status).toBe(200);
    expectOverviewPrivate(res.body.data);
    expect(allKeys(res.body).has("dibuatOleh")).toBe(false);
    expect(allKeys(res.body).has("ditetapkanOleh")).toBe(false);
  });

  it("GET /api/me/profile?playerId=2&id=2 (and a body) only queries the account's player (1)", async () => {
    const res = await request(app)
      .get("/api/me/profile?playerId=2&id=2&userId=1")
      .set("Authorization", `Bearer ${tokenOf("linkedMember")}`)
      .send({ playerId: 2 });
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(1);
    for (const [arg] of fakeHttpPrisma.player.findUnique.mock.calls) expect(arg.where).toEqual({ id: 1 });
    expect(fakeHttpPrisma.kejadianPertandingan.findMany.mock.calls[0][0].where).toEqual({ OR: [{ playerId: 1 }, { assistPlayerId: 1 }] });
    expect(fakeHttpPrisma.motmEvent.findMany.mock.calls[0][0].where).toEqual({ playerId: 1 });
    expect(res.body.data.statistikTotal).toEqual({ gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: 0 });
    expect(JSON.stringify(res.body)).not.toContain("080000000002");
  });

  it("GET /api/me/profile for an unlinked admin -> data null, no statistics query", async () => {
    const res = await send("get", "/api/me/profile", "admin");
    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
    expect(fakeHttpPrisma.kejadianPertandingan.findMany).not.toHaveBeenCalled();
    expect(fakeHttpPrisma.motmEvent.findMany).not.toHaveBeenCalled();
  });
});

describe("HTTP ids and bodies", () => {
  it.each([
    ["get", "/api/events/-1/pertandingan"],
    ["get", "/api/events/1.5/pertandingan"],
    ["get", "/api/events/99999999999999999999/pertandingan"],
    ["post", "/api/events/0/pertandingan"],
    ["post", "/api/events/1e3/pertandingan/round-robin"],
    ["put", "/api/events/1/pertandingan/-5"],
    ["put", "/api/events/1/pertandingan/2.5"],
    ["put", "/api/events/1/pertandingan/99999999999999999999"],
    ["delete", "/api/events/1/pertandingan/0x1"],
    ["post", "/api/events/1/pertandingan/1.0/kejadian"],
    ["delete", "/api/events/1/pertandingan/1/kejadian/-1"],
    ["delete", "/api/events/1/pertandingan/1/kejadian/1.5"],
    ["delete", "/api/events/1/pertandingan/1/kejadian/99999999999999999999"],
    ["put", "/api/events/abc/motm"],
  ])("%s %s as admin -> 404 { error }, no lock", async (method, path) => {
    const res = await send(method, path, "admin", { status: "selesai", putaran: 1, jenis: "gol", tim: 1, playerId: 1, timA: 1, timB: 2 });
    expect(res.status).toBe(404);
    expect(Object.keys(res.body)).toEqual(["error"]);
    expect(httpQueryRaw).not.toHaveBeenCalled();
  });

  it.each([
    ["post", "/api/events/1/pertandingan", [1, 2]],
    ["post", "/api/events/1/pertandingan/round-robin", [{ putaran: 1 }]],
    ["put", "/api/events/1/pertandingan/1", ["selesai"]],
    ["post", "/api/events/1/pertandingan/1/kejadian", [{ jenis: "gol", tim: 1 }]],
    ["put", "/api/events/1/motm", [1]],
  ])("%s %s with a JSON array body -> 400, nothing written", async (method, path, body) => {
    const res = await send(method, path, "admin", body);
    expect(res.status).toBe(400);
    expect(fakeHttpPrisma.pertandingan.create).not.toHaveBeenCalled();
    expect(fakeHttpPrisma.pertandingan.createMany).not.toHaveBeenCalled();
    expect(fakeHttpPrisma.kejadianPertandingan.create).not.toHaveBeenCalled();
    expect(fakeHttpPrisma.motmEvent.upsert).not.toHaveBeenCalled();
  });

  it.each([
    ["post", "/api/events/1/pertandingan"],
    ["put", "/api/events/1/motm"],
    ["post", "/api/events/1/pertandingan/1/kejadian"],
  ])("%s %s with malformed JSON -> 4xx, never 500", async (method, path) => {
    const res = await request(app)[method](path)
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "application/json")
      .send('{"timA": 1,');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

describe("HTTP error mapping", () => {
  const prismaErr = (code) => Object.assign(new Error("Invalid `prisma.pertandingan.create()` invocation: secret SQL detail"), { code });

  it.each([
    ["P2002", 409],
    ["P2003", 409],
    ["P2028", 503],
    ["P2025", 404],
  ])("POST match: Prisma %s -> %i without Prisma details", async (code, status) => {
    fakeHttpPrisma.pertandingan.create.mockRejectedValueOnce(prismaErr(code));
    const res = await send("post", "/api/events/1/pertandingan", "admin", { timA: 1, timB: 2 });
    expect(res.status).toBe(status);
    expect(Object.keys(res.body)).toEqual(["error"]);
    expect(res.text).not.toMatch(/prisma|SQL|invocation/i);
  });

  it("PrismaClientValidationError -> 400 generic message", async () => {
    const e = new Error("Argument `id`: Invalid value provided. secret");
    e.name = "PrismaClientValidationError";
    fakeHttpPrisma.motmEvent.upsert.mockRejectedValueOnce(e);
    const res = await send("put", "/api/events/1/motm", "admin", { playerId: 1 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid request data." });
  });

  it.each([
    ["get", "/api/events/1/pertandingan", undefined, () => fakeHttpPrisma.pertandingan.findMany],
    ["post", "/api/events/1/pertandingan/1/kejadian", { jenis: "gol", tim: 1 }, () => fakeHttpPrisma.pertandingan.findUnique],
    ["delete", "/api/events/1/pertandingan/1/kejadian/1", undefined, () => fakeHttpPrisma.pertandingan.findUnique],
    ["put", "/api/events/1/motm", { playerId: null }, () => fakeHttpPrisma.motmEvent.deleteMany],
  ])("%s %s: unexpected error -> 500 'Server error.' with no detail", async (method, path, body, pick) => {
    pick().mockRejectedValueOnce(new Error("connect ECONNREFUSED postgres://dummy-user:dummy-pass@dummy-host/db"));
    const res = await send(method, path, "admin", body);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error." });
    expect(res.text).not.toMatch(/postgres|ECONNREFUSED|dummy-pass/);
  });
});

// ===========================================================================
// Fixes after T3 (waktuMulai calendar check, INT4 ids, P2002 message, MOTM "")
// ===========================================================================
describe("fix: waktuMulai must be a real calendar date/time", () => {
  it.each([
    ["2026-02-30"],
    ["2026-02-29"],
    ["2100-02-29"],
    ["2026-04-31"],
    ["2026-00-10"],
    ["2026-06-00"],
    ["2026-06-31T10:00:00Z"],
    ["2026-06-08T24:00"],
    ["2026-06-08T10:60"],
    ["2026-06-08T10:00:60Z"],
    // R1: year outside 2000-2100
    ["0000-01-01"],
    ["1999-12-31T23:59:59Z"],
    ["2101-01-01"],
    ["9999-12-31 10:00"],
  ])("%s -> 400 on POST and PUT, no transaction", async (waktuMulai) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2, waktuMulai }, db.deps), 400, MSG.WAKTU_INVALID);
    await expectError(ubahPertandingan(ADMIN, 1, 501, { waktuMulai }, db.deps), 400, MSG.WAKTU_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-06-08xyz"],
    ["2026-06-08T10"],
    ["2026-06-08T10:00+24:00"],
    ["2026-06-08T10:00+07:60"],
    ["2026-06-08Z"],
    ["20260608"],
  ])("malformed %s -> 400", async (waktuMulai) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2, waktuMulai }, db.deps), 400, MSG.WAKTU_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    // with Z / offset: kept as given
    ["2026-12-31T23:59:59Z", "2026-12-31T23:59:59.000Z"],
    ["2026-06-08T00:30:00+07:00", "2026-06-07T17:30:00.000Z"],
    ["2026-06-08T10:00:00.5-0530", "2026-06-08T15:30:00.500Z"],
    ["2026-06-08T01:00:00.000Z", "2026-06-08T01:00:00.000Z"],
    // without offset: WIB (UTC+7), I3
    ["2026-06-08", "2026-06-07T17:00:00.000Z"],
    ["2026-06-08 10:00", "2026-06-08T03:00:00.000Z"],
    ["2026-06-08T10:00", "2026-06-08T03:00:00.000Z"],
    ["2026-06-08T06:15:30", "2026-06-07T23:15:30.000Z"],
    ["2028-02-29", "2028-02-28T17:00:00.000Z"],
    ["2000-02-29 23:59", "2000-02-29T16:59:00.000Z"],
    // R1: year bounds are inclusive (written year, before the offset)
    ["2000-01-01", "1999-12-31T17:00:00.000Z"],
    ["2100-12-31T23:59:59Z", "2100-12-31T23:59:59.000Z"],
  ])("%s is accepted as %s on POST and PUT", async (waktuMulai, iso) => {
    const db = makeDb({ pertandingan: [M1] });
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2, waktuMulai }, db.deps);
    const baru = db.s.pertandingan.find((p) => p.id !== 501);
    expect(baru.waktuMulai).toBeInstanceOf(Date);
    expect(baru.waktuMulai.toISOString()).toBe(iso);
    await ubahPertandingan(ADMIN, 1, 501, { waktuMulai }, db.deps);
    expect(db.s.pertandingan.find((p) => p.id === 501).waktuMulai.toISOString()).toBe(iso);
  });
});

describe("fix I3: waktuMulai without offset is WIB, independent of the server TZ", () => {
  const { parseWaktuMulai } = pertandinganService;
  let tzAwal;
  beforeAll(() => {
    tzAwal = process.env.TZ;
  });
  afterAll(() => {
    if (tzAwal === undefined) delete process.env.TZ;
    else process.env.TZ = tzAwal;
  });

  it.each([["UTC"], ["Asia/Jakarta"], ["America/New_York"]])("TZ=%s gives the same instants", (tz) => {
    process.env.TZ = tz;
    expect(parseWaktuMulai("2026-06-08 10:00").toISOString()).toBe("2026-06-08T03:00:00.000Z");
    expect(parseWaktuMulai("2026-06-08T10:00").toISOString()).toBe("2026-06-08T03:00:00.000Z");
    expect(parseWaktuMulai("2026-06-08").toISOString()).toBe("2026-06-07T17:00:00.000Z");
    expect(parseWaktuMulai("2026-06-08T10:00:00Z").toISOString()).toBe("2026-06-08T10:00:00.000Z");
    expect(parseWaktuMulai("2026-06-08T10:00:00+07:00").toISOString()).toBe("2026-06-08T03:00:00.000Z");
    expect(() => parseWaktuMulai("2026-02-30")).toThrow(MSG.WAKTU_INVALID);
    expect(() => parseWaktuMulai("2026-06-08 25:00")).toThrow(MSG.WAKTU_INVALID);
  });

  it("empty -> null, a valid Date is returned as is", () => {
    expect(parseWaktuMulai("")).toBeNull();
    expect(parseWaktuMulai(null)).toBeNull();
    const d = new Date("2026-06-08T03:00:00Z");
    expect(parseWaktuMulai(d)).toBe(d);
  });
});

describe("fix I1: only timA / timB are locked once a match has goals/cards", () => {
  const K = [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11 }];

  it("waktuMulai and status (selesai, back to terjadwal) can still be changed", async () => {
    const db = makeDb({ pertandingan: [M1], kejadian: K });
    await ubahPertandingan(ADMIN, 1, 501, { waktuMulai: "2026-06-08 07:00" }, db.deps);
    await ubahPertandingan(ADMIN, 1, 501, { status: "selesai" }, db.deps);
    expect(db.s.pertandingan[0]).toMatchObject({ status: "selesai" });
    expect(db.s.pertandingan[0].waktuMulai.toISOString()).toBe("2026-06-08T00:00:00.000Z");
    await ubahPertandingan(ADMIN, 1, 501, { status: "terjadwal", waktuMulai: "" }, db.deps);
    expect(db.s.pertandingan[0]).toMatchObject({ status: "terjadwal", waktuMulai: null, timA: 1, timB: 2 });
    expect(db.s.kejadian).toHaveLength(1);
  });

  it("sending the same timA/timB with waktuMulai/status is allowed; changing a team is 409 with nothing written", async () => {
    const db = makeDb({ pertandingan: [M1], kejadian: K });
    await ubahPertandingan(ADMIN, 1, 501, { timA: 1, timB: "2", status: "selesai" }, db.deps);
    expect(db.s.pertandingan[0]).toMatchObject({ status: "selesai", timA: 1, timB: 2 });
    const sebelum = db.writes().length;
    await expectError(ubahPertandingan(ADMIN, 1, 501, { timA: 2, timB: 1, status: "terjadwal" }, db.deps), 409, MSG.MATCH_HAS_KEJADIAN);
    expect(db.writes().length).toBe(sebelum);
    expect(db.s.pertandingan[0]).toMatchObject({ status: "selesai", timA: 1, timB: 2 });
  });
});

describe("fix: ids above INT4 (2147483647) are invalid ids", () => {
  const BESAR = [2147483648, "2147483648", 9007199254740991];

  it.each(BESAR.map((v) => [v]))("path id %j -> 404, no lock", async (id) => {
    const db = makeDb({ pertandingan: [M1], kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1 }] });
    await expectError(buatPertandingan(ADMIN, id, { timA: 1, timB: 2 }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(ambilPertandinganEvent(ADMIN, id, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(setMotm(ADMIN, id, { playerId: 11 }, db.deps), 404, MSG.EVENT_NOT_FOUND);
    await expectError(ubahPertandingan(ADMIN, 1, id, { status: "selesai" }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusPertandingan(ADMIN, 1, id, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(tambahKejadian(ADMIN, 1, id, { jenis: "gol", tim: 1 }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 1, 501, id, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    expect(db.prisma.$queryRaw).not.toHaveBeenCalled();
    expect(db.writes()).toEqual([]);
  });

  it.each(BESAR.map((v) => [v]))("body playerId / assistPlayerId %j -> 400, nothing written", async (id) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: id }, db.deps), 400, MSG.PLAYER_ID_INVALID);
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11, assistPlayerId: id }, db.deps), 400, MSG.ASSIST_ID_INVALID);
    await expectError(setMotm(ADMIN, 1, { playerId: id }, db.deps), 400, MSG.MOTM_BODY_INVALID);
    expect(db.writes()).toEqual([]);
  });

  it("2147483647 is still a well-formed id (reaches the normal checks)", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 2147483647 }, db.deps), 400, MSG.PLAYER_NOT_IN_EVENT);
    await expectError(setMotm(ADMIN, 1, { playerId: "2147483647" }, db.deps), 400, MSG.MOTM_NOT_IN_EVENT);
    expect(db.writes()).toEqual([]);
  });

  it("MAX_ID is exported as 2147483647", () => {
    expect(pertandinganService.MAX_ID).toBe(2147483647);
  });
});

describe("fix: P2002 message depends on the operation", () => {
  const unik = () => Object.assign(new Error("Unique constraint failed secret"), { code: "P2002" });

  it("round robin createMany -> 409 ALREADY_SCHEDULED", async () => {
    const db = makeDb();
    db.prisma.pertandingan.createMany.mockRejectedValueOnce(unik());
    await expectError(buatRoundRobin(ADMIN, 1, {}, db.deps), 409, MSG.ALREADY_SCHEDULED);
  });

  it.each([
    ["POST match create", (db) => db.prisma.pertandingan.create, (d) => buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, d)],
    ["PUT match update", (db) => db.prisma.pertandingan.update, (d) => ubahPertandingan(ADMIN, 1, 501, { status: "selesai" }, d)],
    ["kejadian create", (db) => db.prisma.kejadianPertandingan.create, (d) => tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1 }, d)],
    ["motm upsert", (db) => db.prisma.motmEvent.upsert, (d) => setMotm(ADMIN, 1, { playerId: 11 }, d)],
  ])("%s -> 409 MSG.CONFLICT (not ALREADY_SCHEDULED)", async (_l, pick, op) => {
    const db = makeDb({ pertandingan: [M1] });
    pick(db).mockRejectedValueOnce(unik());
    await expectError(op(db.deps), 409, MSG.CONFLICT);
    expect(MSG.CONFLICT).not.toBe(MSG.ALREADY_SCHEDULED);
  });
});

describe("fix: PUT motm only removes with null", () => {
  it.each([[""], [" "], [undefined], [0], ["0"]])("playerId %j -> 400, MOTM kept, no transaction", async (playerId) => {
    const db = makeDb({ motm: [{ eventId: 1, playerId: 11 }] });
    await expectError(setMotm(ADMIN, 1, { playerId }, db.deps), 400, MSG.MOTM_BODY_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
    expect(db.writes()).toEqual([]);
    expect(db.s.motm.get(1)).toMatchObject({ playerId: 11 });
  });

  it("playerId null still removes the MOTM", async () => {
    const db = makeDb({ motm: [{ eventId: 1, playerId: 11 }] });
    const res = await setMotm(ADMIN, 1, { playerId: null }, db.deps);
    expect(res.motm).toBeNull();
    expect(db.s.motm.has(1)).toBe(false);
  });

  it("HTTP PUT /api/events/1/motm { playerId: \"\" } -> 400 { error }, nothing deleted", async () => {
    const res = await send("put", "/api/events/1/motm", "admin", { playerId: "" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.MOTM_BODY_INVALID });
    expect(fakeHttpPrisma.motmEvent.deleteMany).not.toHaveBeenCalled();
  });
});
