/**
 * T3 (penguji), plan docs/rencana/2026-12-18-form-event-htm-gk-min-poin.md.
 * Gap tests for htmGk / minPoin that htmGkMinPoin.test.js does not cover:
 *
 * Part 1 (service, injected fakes):
 * - non_football + htmGk "", "  ", null, 0 on create / update / type change
 *   (the empty string is normalised to null BEFORE the non_football check);
 * - minPoin boundaries and types; registerSelf order of checks (which message
 *   wins), unlinked member, body.playerId ignored; getQuota for unlinked
 *   members, linked admins, negative totals, hidden drafts;
 * - htmUntukPeserta extra edge cases; admin getEventById htmPeserta edges.
 * Part 2 (HTTP, server.js with a fake Prisma in require.cache):
 * - htmPeserta never reaches a member (GET /api/events, /:id, /participants);
 * - poinSaya is always the caller's own (query/body playerId ignored);
 * - PUT/POST event with htmGk "" for non_football over HTTP.
 * Part 3 (frontend/src/format.js, imported directly): parseMinPoinInput,
 *   teksHtmEvent, htmGkBerbeda, htmBerlaku, minPoinEvent.
 * Part 4 (static text checks): event form payload, Beranda member branch.
 *
 * No database, no network, no prisma CLI. Dummy data only ("Pemain 1", ...).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";
import {
  MAX_MIN_POIN as FE_MAX_MIN_POIN,
  parseMinPoinInput,
  teksHtmEvent,
  htmGkBerbeda,
  htmBerlaku,
  minPoinEvent as feMinPoinEvent,
} from "../../frontend/src/format.js";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

// ---------------------------------------------------------------------------
// Fake Prisma for server.js (installed BEFORE any service is loaded).
// ---------------------------------------------------------------------------
const log = [];
const FUTURE_ISO = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
const S = { events: new Map(), participants: [], players: [], poin: new Map(), nextId: 900 };

const playerRow = (id) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `08000000000${id}`,
  posisiDefault: "MID",
  skillPot: 2,
  isActive: true,
  tglBergabung: "2026-01-01T00:00:00.000Z",
});
// The event's updatedAt; PUT /api/events/:id sends it back as updatedAtAwal.
const EVENT_UPDATED_AT = "2025-12-01T00:00:00.123Z";
const eventRow = (over = {}) => ({
  updatedAt: EVENT_UPDATED_AT,
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  jenisKegiatan: null,
  status: "open",
  formasi: "2-2-1",
  jumlahTim: 2,
  jumlahGk: 1,
  jumlahDef: 2,
  jumlahMid: 2,
  jumlahFw: 1,
  kuota: null,
  tglEvent: FUTURE_ISO,
  batasDaftar: null,
  nilaiPoin: 10,
  htm: 65000,
  htmGk: 40000,
  minPoin: null,
  notes: null,
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  ...over,
});
const pesertaRow = (over = {}) => ({
  id: 11,
  eventId: 1,
  playerId: 2,
  posisiUntukEvent: "GK",
  didaftarkanOleh: "self",
  hadir: null,
  hadirDitandaiPada: null,
  hadirDitandaiOleh: null,
  sudahBayar: false,
  catatan: null,
  bayarDitandaiPada: null,
  bayarDitandaiOleh: null,
  potUntukEvent: null,
  ...over,
});

function seed() {
  S.players = [1, 2, 3, 4].map(playerRow);
  S.events = new Map([
    [1, eventRow()],
    [2, eventRow({ id: 2, judul: "Touring Dummy", jenis: "non_football", jenisKegiatan: "Touring", formasi: null, jumlahTim: null, jumlahGk: null, jumlahDef: null, jumlahMid: null, jumlahFw: null, kuota: 5, htm: 30000, htmGk: null })],
    [4, eventRow({ id: 4, judul: "Fun Football Min Poin", minPoin: 50 })],
  ]);
  S.participants = [
    pesertaRow({ id: 11, eventId: 1, playerId: 2, posisiUntukEvent: "GK", sudahBayar: true }),
    pesertaRow({ id: 12, eventId: 1, playerId: 3, posisiUntukEvent: "MID" }),
  ];
  // Ledger totals per player (all time).
  S.poin = new Map([
    [1, 5],
    [2, 100],
    [3, 0],
  ]);
  S.nextId = 900;
}

const withPlayer = (row) => ({ ...row, player: { ...S.players.find((p) => p.id === row.playerId) } });
const participantsOf = (eventId) => S.participants.filter((p) => p.eventId === eventId);
function fullEvent(ev) {
  return {
    ...ev,
    participants: participantsOf(ev.id).map(withPlayer),
    assignments: [],
    _count: { participants: participantsOf(ev.id).length, assignments: 0 },
  };
}

const overrides = {
  event: {
    findUnique: async ({ where, include } = {}) => {
      const ev = S.events.get(where.id);
      if (!ev) return null;
      return include ? fullEvent(ev) : { ...ev };
    },
    findMany: async () => [...S.events.values()].map(fullEvent),
    count: async () => S.events.size,
    create: async ({ data }) => {
      const row = { id: S.nextId++, ...data };
      S.events.set(row.id, row);
      return { ...row };
    },
    update: async ({ where, data }) => {
      const ev = S.events.get(where.id);
      Object.assign(ev, data);
      return { ...ev };
    },
  },
  daftarTungguEvent: daftarTungguKosong(),
  eventParticipant: {
    findUnique: async ({ where } = {}) => {
      if (where.id !== undefined) return S.participants.find((p) => p.id === where.id) || null;
      const { eventId, playerId } = where.eventId_playerId || {};
      return S.participants.find((p) => p.eventId === eventId && p.playerId === playerId) || null;
    },
    findMany: async ({ where = {} } = {}) =>
      S.participants.filter((p) => where.eventId === undefined || p.eventId === where.eventId).map((p) => ({ ...p })),
    count: async ({ where = {} } = {}) => S.participants.filter((p) => p.eventId === where.eventId).length,
    create: async ({ data }) => {
      const row = pesertaRow({ id: S.nextId++, ...data });
      S.participants.push(row);
      return withPlayer(row);
    },
  },
  player: {
    findUnique: async ({ where } = {}) => {
      const p = S.players.find((x) => x.id === where.id);
      return p ? { ...p } : null;
    },
    findMany: async () => S.players.map((p) => ({ ...p })),
  },
  pointTransaction: {
    aggregate: async ({ where = {} } = {}) => ({
      _sum: { poin: S.poin.has(where.playerId) ? S.poin.get(where.playerId) : null },
    }),
  },
};

function makeModel(name) {
  return new Proxy(
    {},
    {
      get(target, method) {
        if (typeof method !== "string") return undefined;
        if (!target[method]) {
          target[method] = vi.fn(async (...args) => {
            log.push({ model: name, method, args });
            const impl = overrides[name] && overrides[name][method];
            if (impl) return impl(...args);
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
}
const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (arg) => (Array.isArray(arg) ? Promise.all(arg) : arg(fakePrisma));
      }
      if (prop.startsWith("$")) {
        return async (...args) => {
          log.push({ model: prop, method: "raw", args });
          return [];
        };
      }
      if (!target[prop]) target[prop] = makeModel(prop);
      return target[prop];
    },
  },
);
{
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
}

const eventService = require("../services/eventService");
const registrationService = require("../services/registrationService");
const { htmUntukPeserta } = require("../services/pembayaranService");
const { normalizeEventInput, MSG_HTM_GK, MSG_HTM_GK_NON_FOOTBALL, MSG_MIN_POIN } = eventService;
const { registerSelf, getQuota, MSG } = registrationService;

const aggregateCalls = () => log.filter((l) => l.model === "pointTransaction" && l.method === "aggregate");

// ===========================================================================
// Part 1: service level
// ===========================================================================
const NOW = new Date("2026-06-01T10:00:00Z");
const FUTURE = "2026-12-20T07:00:00.000Z";

const touringBody = (over = {}) => ({
  judul: "Touring Dummy",
  tglEvent: FUTURE,
  jenis: "non_football",
  jenisKegiatan: "Touring",
  ...over,
});
const footballBody = (over = {}) => ({ judul: "Fun Football Dummy", tglEvent: FUTURE, jumlahTim: 2, formasi: "2-2-1", ...over });
const storedFootball = (over = {}) => ({ ...eventRow({ tglEvent: new Date(FUTURE), htm: 50000, htmGk: 20000 }), ...over });
const storedTouring = (over = {}) =>
  storedFootball({
    id: 2,
    jenis: "non_football",
    jenisKegiatan: "Touring",
    kuota: 3,
    jumlahTim: null,
    formasi: null,
    jumlahGk: null,
    jumlahDef: null,
    jumlahMid: null,
    jumlahFw: null,
    htmGk: null,
    ...over,
  });

function catchError(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  return null;
}
function expect400(fn, message) {
  const err = catchError(fn);
  expect(err, "expected a validation error").toBeTruthy();
  expect(err.status).toBe(400);
  if (message) expect(err.message).toContain(message);
  return err;
}
async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

describe("non_football + htmGk: actual behaviour (suspected contradiction)", () => {
  // buildEventUpdateData turns "" / "  " into null BEFORE the non_football
  // check, so `data.htmGk !== null` only sees real numbers.
  it.each([
    ["", null],
    ["   ", null],
    [null, null],
  ])("create non_football with htmGk %j -> accepted, stored %j", (input, expected) => {
    const { data } = normalizeEventInput(touringBody({ htmGk: input }), null);
    expect(data.htmGk).toBe(expected);
  });

  it.each([0, "0", " 0 ", 1])("create non_football with htmGk %j -> 400 (only for football)", (input) => {
    const err = expect400(() => normalizeEventInput(touringBody({ htmGk: input }), null), MSG_HTM_GK_NON_FOOTBALL);
    expect(err.message).not.toContain(MSG_HTM_GK);
  });

  it("create non_football with an INVALID htmGk -> 400 with the format message (validated first)", () => {
    const err = expect400(() => normalizeEventInput(touringBody({ htmGk: "abc" }), null), MSG_HTM_GK);
    expect(err.message).not.toContain(MSG_HTM_GK_NON_FOOTBALL);
  });

  it.each(["", "   ", null])("update of a non_football event with htmGk %j -> accepted, written null", (input) => {
    const { data } = normalizeEventInput({ htmGk: input }, storedTouring());
    expect(data).toHaveProperty("htmGk", null);
  });

  it("update of a non_football event with htmGk 0 -> 400", () => {
    expect400(() => normalizeEventInput({ htmGk: 0 }, storedTouring()), MSG_HTM_GK_NON_FOOTBALL);
  });

  it.each([
    ["absent", undefined],
    ["''", ""],
    ["'  '", "  "],
    ["null", null],
  ])("football (htmGk 20000) -> non_football with htmGk %s -> cleared to null", (_l, input) => {
    const body = { jenis: "non_football", jenisKegiatan: "Touring" };
    if (input !== undefined) body.htmGk = input;
    const { data, effective } = normalizeEventInput(body, storedFootball({ htmGk: 20000 }));
    expect(data.htmGk).toBeNull();
    expect(effective.htmGk).toBeNull();
  });

  it("football -> non_football with htmGk 0 -> 400", () => {
    expect400(
      () => normalizeEventInput({ jenis: "non_football", jenisKegiatan: "Touring", htmGk: 0 }, storedFootball()),
      MSG_HTM_GK_NON_FOOTBALL,
    );
  });

  it("legacy row without jenis (= football) -> non_football also clears htmGk", () => {
    const { data } = normalizeEventInput({ jenis: "non_football", jenisKegiatan: "Touring" }, storedFootball({ jenis: undefined, htmGk: 1000 }));
    expect(data.htmGk).toBeNull();
  });

  it("frontend payload shape for non_football (htmGk null + minPoin) is accepted on create and update", () => {
    const payload = touringBody({ htm: 30000, htmGk: null, minPoin: 10, kuota: null, notes: "", status: "open", nilaiPoin: 5, batasDaftar: null });
    expect(normalizeEventInput(payload, null).data).toMatchObject({ htmGk: null, minPoin: 10, htm: 30000 });
    expect(normalizeEventInput(payload, storedTouring()).data).toMatchObject({ htmGk: null, minPoin: 10 });
  });
});

describe("updateEvent / createEvent (transaction fake) with htmGk ''", () => {
  let originalDb;
  beforeEach(() => {
    originalDb = eventService.db;
  });
  afterEach(() => {
    eventService.db = originalDb;
  });
  function makeEventDb(event) {
    const tx = {
      $queryRaw: vi.fn(async () => []),
      event: {
        findUnique: vi.fn(async () => event),
        create: vi.fn(async ({ data }) => ({ id: 9, ...data })),
        update: vi.fn(async ({ data }) => ({ ...event, ...data })),
      },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
      teamAssignment: { count: vi.fn(async () => 0) },
      pertandingan: { count: vi.fn(async () => 0) },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
      // Keuangan: no active posting, so event changes are not locked.
      jurnal: { findFirst: vi.fn(async () => null), count: vi.fn(async () => 0) },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: { count: vi.fn(async () => 0), groupBy: vi.fn(async () => []), createMany: vi.fn() },
    };
    return { db: { ...tx, $transaction: vi.fn(async (fn) => fn(tx)) }, tx };
  }

  it("createEvent non_football with htmGk '' stores htmGk null", async () => {
    const { db, tx } = makeEventDb(null);
    eventService.db = db;
    await eventService.createEvent(touringBody({ htmGk: "", minPoin: "" }));
    expect(tx.event.create.mock.calls[0][0].data).toMatchObject({ htmGk: null, minPoin: null });
  });

  it("updateEvent football -> non_football with htmGk '' writes htmGk null", async () => {
    const { db, tx } = makeEventDb(storedFootball({ htmGk: 15000 }));
    eventService.db = db;
    await eventService.updateEvent(1, { jenis: "non_football", jenisKegiatan: "Touring", htmGk: "" });
    expect(tx.event.update.mock.calls[0][0].data.htmGk).toBeNull();
  });
});

describe("minPoin: boundaries and types", () => {
  it.each([
    ["0", 0],
    ["100000", 100000],
    [" 7 ", 7],
    ["007", 7],
    [1, 1],
    [99999, 99999],
  ])("accepts %j -> %j", (input, expected) => {
    expect(normalizeEventInput(footballBody({ minPoin: input }), null).data.minPoin).toBe(expected);
  });

  it.each(["10.0", "1e2", "+5", "0x10", "10 poin", "１０", 1e21, Number.MAX_SAFE_INTEGER, true, Number.NaN, Infinity, -0.5])(
    "refuses %j with 400",
    (input) => {
      expect400(() => normalizeEventInput(footballBody({ minPoin: input }), null), MSG_MIN_POIN);
    },
  );

  it("update with minPoin '' clears it (null)", () => {
    expect(normalizeEventInput({ minPoin: "" }, storedFootball({ minPoin: 30 })).data).toHaveProperty("minPoin", null);
  });

  it("MAX_MIN_POIN is the same on server and frontend (100000)", () => {
    expect(eventService.MAX_MIN_POIN).toBe(100000);
    expect(FE_MAX_MIN_POIN).toBe(eventService.MAX_MIN_POIN);
  });
});

// ---------------------------------------------------------------------------
// registerSelf: order of checks
// ---------------------------------------------------------------------------
const MEMBER = { id: 7, role: "user", playerId: 10, terverifikasi: true };
const pemain = (over = {}) => ({ id: 10, nama: "Pemain 10", posisiDefault: "MID", skillPot: 2, isActive: true, ...over });

function makeRegDb({ event, poin = 0, player = pemain(), participants = [], assignments = 0 } = {}) {
  const tx = {
    $queryRaw: vi.fn(async () => [{ id: event.id }]),
    event: { findUnique: vi.fn(async () => event) },
    player: { findUnique: vi.fn(async () => player) },
    teamAssignment: { count: vi.fn(async () => assignments) },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: {
      findMany: vi.fn(async () => participants),
      create: vi.fn(async ({ data }) => ({ id: 99, ...data, player })),
    },
    pointTransaction: { aggregate: vi.fn(async () => ({ _sum: { poin } })) },
  };
  const prisma = { ...tx, $transaction: vi.fn(async (fn) => fn(tx)) };
  return { tx, prisma, deps: { prisma, now: NOW } };
}
const ev = (over = {}) => storedFootball({ minPoin: 30, ...over });

describe("registerSelf: which rule wins when points are also short", () => {
  it("already registered -> ALREADY_REGISTERED, points not read", async () => {
    const db = makeRegDb({ event: ev(), poin: 0, participants: [{ id: 1, playerId: 10, posisiUntukEvent: "MID" }] });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, MSG.ALREADY_REGISTERED);
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("inactive player -> 400 PLAYER_INACTIVE, points not read", async () => {
    const db = makeRegDb({ event: ev(), poin: 0, player: pemain({ isActive: false }) });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 400, MSG.PLAYER_INACTIVE);
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("deadline passed -> DEADLINE_PASSED, points not read", async () => {
    const db = makeRegDb({ event: ev({ batasDaftar: new Date("2026-05-01T00:00:00Z") }), poin: 0 });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, MSG.DEADLINE_PASSED);
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("teams already drawn -> TEAMS_DRAWN, points not read", async () => {
    const db = makeRegDb({ event: ev(), poin: 0, assignments: 3 });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, MSG.TEAMS_DRAWN);
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("position full AND points short -> the minimum-points message (checked before the quota)", async () => {
    // 2-2-1 x 2 teams: GK quota 2, both taken.
    const participants = [
      { id: 1, playerId: 20, posisiUntukEvent: "GK" },
      { id: 2, playerId: 21, posisiUntukEvent: "GK" },
    ];
    const db = makeRegDb({ event: ev(), poin: 3, participants });
    await expectError(registerSelf(MEMBER, 1, { posisi: "GK" }, db.deps), 409, MSG.MIN_POIN_KURANG(30, 3));
  });

  it("invalid position AND points short -> 409 minimum points (not 400 invalid position)", async () => {
    const db = makeRegDb({ event: ev(), poin: 3 });
    await expectError(registerSelf(MEMBER, 1, { posisi: "XYZ" }, db.deps), 409, MSG.MIN_POIN_KURANG(30, 3));
  });

  it("points enough but position full -> quota error, nothing created", async () => {
    const participants = [
      { id: 1, playerId: 20, posisiUntukEvent: "GK" },
      { id: 2, playerId: 21, posisiUntukEvent: "GK" },
    ];
    const db = makeRegDb({ event: ev(), poin: 30, participants });
    const err = await registerSelf(MEMBER, 1, { posisi: "GK" }, db.deps).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).not.toContain("Poin Anda");
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("member without a linked player -> 400 NOT_LINKED before any transaction", async () => {
    const db = makeRegDb({ event: ev(), poin: 999 });
    await expectError(registerSelf({ id: 8, role: "user", playerId: null }, 1, {}, db.deps), 400, MSG.NOT_LINKED);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("body.playerId is ignored: points are read for the account's own player", async () => {
    const db = makeRegDb({ event: ev(), poin: 30 });
    await registerSelf(MEMBER, 1, { posisi: "DEF", playerId: 99 }, db.deps);
    expect(db.tx.pointTransaction.aggregate).toHaveBeenCalledWith({ where: { playerId: 10 }, _sum: { poin: true } });
    expect(db.tx.eventParticipant.create.mock.calls[0][0].data.playerId).toBe(10);
  });

  it("minPoin at the maximum (100000) and points exactly 100000 -> registered", async () => {
    const db = makeRegDb({ event: ev({ minPoin: 100000 }), poin: 100000 });
    await expect(registerSelf(MEMBER, 1, { posisi: "DEF" }, db.deps)).resolves.toMatchObject({ playerId: 10 });
  });

  it.each([-5, 1.5, "30"])("stored minPoin %j (not a positive integer) -> no requirement", async (minPoin) => {
    const db = makeRegDb({ event: ev({ minPoin }), poin: 0 });
    await expect(registerSelf(MEMBER, 1, { posisi: "DEF" }, db.deps)).resolves.toMatchObject({ playerId: 10 });
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("minPoin 1 with exactly 0 points -> refused with 'poin Anda 0'", async () => {
    const db = makeRegDb({ event: ev({ minPoin: 1 }), poin: 0 });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, MSG.MIN_POIN_KURANG(1, 0));
  });
});

// ---------------------------------------------------------------------------
// getQuota
// ---------------------------------------------------------------------------
describe("getQuota: own points only, unlinked accounts", () => {
  const quotaDeps = (event, participants = [], poin = 0) => {
    const prisma = {
      event: { findUnique: vi.fn(async () => ({ ...event, participants, _count: { assignments: 0 } })) },
      pointTransaction: { aggregate: vi.fn(async () => ({ _sum: { poin } })) },
      daftarTungguEvent: daftarTungguKosong(),
    };
    return { prisma, now: NOW };
  };

  it("member without a linked player: poinSaya / memenuhiMinPoin null, points not read", async () => {
    const deps = quotaDeps(ev(), [], 77);
    const q = await getQuota({ id: 8, role: "user", playerId: null }, 1, deps);
    expect(q).toMatchObject({ minPoin: 30, poinSaya: null, memenuhiMinPoin: null, terdaftarSaya: null });
    expect(deps.prisma.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("playerId given as a string (not an integer) is treated as unlinked", async () => {
    const deps = quotaDeps(ev(), [], 77);
    const q = await getQuota({ id: 8, role: "user", playerId: "10", terverifikasi: true }, 1, deps);
    expect(q.poinSaya).toBeNull();
    expect(deps.prisma.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("admin with a linked player gets their own points", async () => {
    const deps = quotaDeps(ev(), [], 31);
    const q = await getQuota({ id: 1, role: "admin", playerId: 10 }, 1, deps);
    expect(q).toMatchObject({ poinSaya: 31, memenuhiMinPoin: true });
    expect(deps.prisma.pointTransaction.aggregate).toHaveBeenCalledWith({ where: { playerId: 10 }, _sum: { poin: true } });
  });

  it.each([null, 0])("negative own total with minPoin %j -> memenuhiMinPoin true", async (minPoin) => {
    const q = await getQuota(MEMBER, 1, quotaDeps(ev({ minPoin }), [], -4));
    expect(q).toMatchObject({ poinSaya: -4, memenuhiMinPoin: true });
  });

  it("closed event still reports the points rule (independent of statusPendaftaran)", async () => {
    const q = await getQuota(MEMBER, 1, quotaDeps(ev({ status: "closed" }), [], 1));
    expect(q.statusPendaftaran.terbuka).toBe(false);
    expect(q).toMatchObject({ minPoin: 30, poinSaya: 1, memenuhiMinPoin: false });
  });

  it("draft event for a member -> 404 and the ledger is not read", async () => {
    const deps = quotaDeps(ev({ status: "draft" }), [], 5);
    await expectError(getQuota(MEMBER, 1, deps), 404);
    expect(deps.prisma.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("registered with lowercase 'gk' -> htmSaya is the player price (htm)", async () => {
    const participants = [{ id: 1, playerId: 10, posisiUntukEvent: "gk", didaftarkanOleh: "self", sudahBayar: false }];
    const q = await getQuota(MEMBER, 1, quotaDeps(ev({ htm: 65000, htmGk: 40000 }), participants, 50));
    expect(q.terdaftarSaya.htmSaya).toBe(65000);
  });

  it("GK at htm null + htmGk 40000 -> htmSaya 40000", async () => {
    const participants = [{ id: 1, playerId: 10, posisiUntukEvent: "GK", didaftarkanOleh: "self", sudahBayar: false }];
    const q = await getQuota(MEMBER, 1, quotaDeps(ev({ htm: null, htmGk: 40000 }), participants, 50));
    expect(q.terdaftarSaya.htmSaya).toBe(40000);
  });
});

describe("htmUntukPeserta: extra edges", () => {
  it.each([
    [{ jenis: "football", htm: 0, htmGk: 40000 }, "GK", 40000],
    [{ jenis: "football", htm: 65000, htmGk: 0 }, "DEF", 65000],
    [{ htm: null, htmGk: 0 }, "GK", 0], // jenis undefined = football, GK free
    [{ jenis: null, htm: 10, htmGk: 5 }, "GK", 5], // jenis null = football
    [{ jenis: "", htm: 10, htmGk: 5 }, "GK", 5], // jenis "" = football
    [{ jenis: "lainnya", htm: 10, htmGk: 5 }, "GK", 10], // unknown type is not football
    [{ jenis: "football", htm: 10, htmGk: 1.5 }, "GK", 10], // non-integer htmGk ignored
    [{ jenis: "football", htm: 10, htmGk: 5 }, " GK", 10], // posisi not trimmed
    [{ jenis: "football", htm: 10, htmGk: 5 }, undefined, 10],
    [{ jenis: "football", htm: 10, htmGk: 5 }, 1, 10],
    [{ jenis: "non_football", htm: 0, htmGk: 0 }, "GK", 0],
    [[], "GK", null], // array: not an event
    ["event", "GK", null],
  ])("%j / %j -> %j", (event, posisi, expected) => {
    expect(htmUntukPeserta(event, posisi)).toBe(expected);
  });
});

describe("getEventById (admin): htmPeserta edges", () => {
  let originalDb;
  beforeEach(() => {
    originalDb = eventService.db;
  });
  afterEach(() => {
    eventService.db = originalDb;
  });
  const ADMIN = { id: 1, role: "admin" };

  it("football participant with posisi null / 'gk' gets htm; GK gets htmGk 0 (free)", async () => {
    const row = storedFootball({
      htm: 65000,
      htmGk: 0,
      participants: [
        { id: 1, playerId: 1, posisiUntukEvent: null },
        { id: 2, playerId: 2, posisiUntukEvent: "gk" },
        { id: 3, playerId: 3, posisiUntukEvent: "GK" },
      ],
      assignments: [],
    });
    eventService.db = { event: { findUnique: vi.fn(async () => row) } };
    const out = await eventService.getEventById(1, ADMIN);
    expect(out.participants.map((p) => p.htmPeserta)).toEqual([65000, 65000, 0]);
  });

  it("non_football: every participant gets htm even with posisi GK", async () => {
    const row = storedTouring({ htm: 30000, htmGk: 5000, participants: [{ id: 1, playerId: 1, posisiUntukEvent: "GK" }], assignments: [] });
    eventService.db = { event: { findUnique: vi.fn(async () => row) } };
    const out = await eventService.getEventById(2, ADMIN);
    expect(out.participants[0].htmPeserta).toBe(30000);
  });

  it("does not mutate the original participant rows", async () => {
    const participants = [{ id: 1, playerId: 1, posisiUntukEvent: "GK" }];
    const row = storedFootball({ participants, assignments: [] });
    eventService.db = { event: { findUnique: vi.fn(async () => row) } };
    await eventService.getEventById(1, ADMIN);
    expect(participants[0]).not.toHaveProperty("htmPeserta");
  });
});

// ===========================================================================
// Part 2: HTTP (server.js with the fake Prisma)
// ===========================================================================
const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-htm-gk-min-poin-gaps";
const BASE = { isActive: true, passwordHash: "x", mustChangePassword: false, tokenVersion: 0, daftarMandiri: false };
const USERS = {
  admin: { id: 1, username: "admin_dummy", role: "admin", playerId: null, ...BASE },
  member: { id: 2, username: "member_dummy", role: "user", playerId: null, ...BASE },
  linkedMember: { id: 7, username: "member_terhubung", role: "user", playerId: 1, ...BASE },
};
overrides.user = {
  findUnique: async ({ where }) => {
    const u = Object.values(USERS).find((x) => x.id === where.id);
    return u ? { ...u } : null;
  },
};
const tokenOf = (key) => {
  const u = USERS[key];
  return jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: u.tokenVersion }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });
};

let app;
let savedSecret;
beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
  expect(require("../services/database.js")).toBe(fakePrisma);
});
afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});
beforeEach(() => {
  seed();
  log.length = 0;
});

const send = (method, url, who, body) => {
  let r = request(app)[method](url).set("Authorization", `Bearer ${tokenOf(who)}`);
  if (body !== undefined) r = r.send(body);
  return r;
};

describe("HTTP: htmPeserta is admin-only", () => {
  it.each(["member", "linkedMember"])("%s: GET /api/events/1, /participants and the list carry no htmPeserta", async (who) => {
    for (const url of ["/api/events/1", "/api/events/1/participants", "/api/events"]) {
      const res = await send("get", url, who);
      expect(res.status, url).toBe(200);
      expect(JSON.stringify(res.body), url).not.toContain("htmPeserta");
    }
    // The event price itself (htm, htmGk) stays visible.
    const res = await send("get", "/api/events/1", who);
    expect(res.body.data).toMatchObject({ htm: 65000, htmGk: 40000 });
    expect(res.body.data.participants).toHaveLength(2);
  });

  it("admin: /participants carries htmPeserta per registration position (GK 40000, MID 65000)", async () => {
    const res = await send("get", "/api/events/1/participants", "admin");
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.data.map((p) => [p.id, p.htmPeserta]));
    expect(byId).toEqual({ 11: 40000, 12: 65000 });
  });

  it("admin: GET /api/events/1 carries htmPeserta too", async () => {
    const res = await send("get", "/api/events/1", "admin");
    expect(res.body.data.participants.map((p) => p.htmPeserta)).toEqual([40000, 65000]);
  });
});

describe("HTTP: poinSaya is always the caller's own", () => {
  it("linked member with ?playerId=2: own points (5), ledger read only for player 1", async () => {
    const res = await send("get", "/api/events/4/quota?playerId=2", "linkedMember");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ minPoin: 50, poinSaya: 5, memenuhiMinPoin: false, terdaftarSaya: null });
    const ids = aggregateCalls().map((c) => c.args[0].where.playerId);
    expect(ids).toEqual([1]);
  });

  it("unlinked member: poinSaya null, ledger not read", async () => {
    const res = await send("get", "/api/events/4/quota", "member");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ minPoin: 50, poinSaya: null, memenuhiMinPoin: null });
    expect(aggregateCalls()).toHaveLength(0);
  });

  it("POST /registration with body.playerId of a rich player is refused by the caller's own points", async () => {
    const res = await send("post", "/api/events/4/registration", "linkedMember", { posisi: "DEF", playerId: 2 });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).toContain("minimal 50, poin Anda 5");
    expect(S.participants.filter((p) => p.eventId === 4)).toHaveLength(0);
    expect(aggregateCalls().map((c) => c.args[0].where.playerId)).toEqual([1]);
  });

  it("enough points -> 201 and registered as the caller's player", async () => {
    S.poin.set(1, 50);
    const res = await send("post", "/api/events/4/registration", "linkedMember", { posisi: "DEF" });
    expect(res.status).toBe(201);
    expect(S.participants.filter((p) => p.eventId === 4).map((p) => p.playerId)).toEqual([1]);
  });

  it("admin POST /participants is not bound by minPoin (player with 0 points)", async () => {
    const res = await send("post", "/api/events/4/participants", "admin", { playerId: 3, posisiUntukEvent: "GK" });
    expect(res.status).toBe(201);
    expect(aggregateCalls()).toHaveLength(0);
  });
});

describe("HTTP: htmGk '' for non_football over the API", () => {
  it("PUT /api/events/2 {htmGk: ''} -> 200, stored null", async () => {
    const res = await send("put", "/api/events/2", "admin", { htmGk: "", updatedAtAwal: EVENT_UPDATED_AT });
    expect(res.status).toBe(200);
    expect(S.events.get(2).htmGk).toBeNull();
  });

  it("PUT /api/events/2 {htmGk: 0} -> 400, unchanged", async () => {
    const res = await send("put", "/api/events/2", "admin", { htmGk: 0, updatedAtAwal: EVENT_UPDATED_AT });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain("htmGk is only used for football events");
  });

  it("POST /api/events non_football {htmGk: '  ', minPoin: '12'} -> 201 with htmGk null, minPoin 12", async () => {
    const res = await send("post", "/api/events", "admin", touringBody({ tglEvent: FUTURE_ISO, htmGk: "  ", minPoin: "12" }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ htmGk: null, minPoin: 12, jenis: "non_football" });
  });

  it("member cannot change htmGk / minPoin (403)", async () => {
    const res = await send("put", "/api/events/1", "linkedMember", { htmGk: 0, minPoin: 0 });
    expect(res.status).toBe(403);
    expect(S.events.get(1)).toMatchObject({ htmGk: 40000, minPoin: null });
  });
});

// ===========================================================================
// Part 3: frontend/src/format.js
// ===========================================================================
describe("format.js: parseMinPoinInput", () => {
  it.each([
    [null, null],
    [undefined, null],
    ["", null],
    ["   ", null],
    ["0", 0],
    [0, 0],
    [" 25 ", 25],
    [25, 25],
    ["100000", 100000],
    ["007", 7],
  ])("%j -> value %j", (raw, value) => {
    expect(parseMinPoinInput(raw)).toEqual({ value });
  });

  it.each(["100001", 100001, "-1", -1, "1.5", 1.5, "1e3", "+5", "abc", "10 poin", "１０"])("%j -> error", (raw) => {
    const r = parseMinPoinInput(raw);
    expect(r).not.toHaveProperty("value");
    expect(r.error).toContain("100.000");
  });

  it("agrees with the server validation on the same inputs", () => {
    for (const raw of ["", "0", "100000", "100001", "-1", "1.5", "1e3", " 25 ", "abc"]) {
      const fe = parseMinPoinInput(raw);
      const be = catchError(() => normalizeEventInput(footballBody({ minPoin: raw }), null));
      expect(Boolean(fe.error), raw).toBe(Boolean(be));
      if (!be) expect(normalizeEventInput(footballBody({ minPoin: raw }), null).data.minPoin, raw).toBe(fe.value);
    }
  });
});

describe("format.js: teksHtmEvent / htmGkBerbeda", () => {
  it.each([
    [{ htm: 65000, htmGk: 40000 }, "Rp 65.000 · GK: Rp 40.000", true],
    [{ jenis: "football", htm: 65000, htmGk: 65000 }, "Rp 65.000", false],
    [{ jenis: "football", htm: 65000, htmGk: null }, "Rp 65.000", false],
    [{ jenis: "football", htm: 65000, htmGk: undefined }, "Rp 65.000", false],
    [{ jenis: "football", htm: 65000, htmGk: "" }, "Rp 65.000", false],
    [{ jenis: "football", htm: 65000, htmGk: 0 }, "Rp 65.000 · GK: Gratis", true],
    [{ jenis: "football", htm: 0, htmGk: 0 }, "Gratis", false],
    [{ jenis: "football", htm: 0, htmGk: 40000 }, "Gratis · GK: Rp 40.000", true],
    [{ jenis: "non_football", htm: 65000, htmGk: 40000 }, "Rp 65.000", false],
    [{ jenis: "non_football", htm: null, htmGk: null }, "-", false],
    [{ jenis: "football", htm: null, htmGk: null }, "-", false],
    // htm not set but htmGk set: the player price is labelled explicitly.
    [{ jenis: "football", htm: null, htmGk: 40000 }, "Pemain: belum ditentukan · GK: Rp 40.000", true],
    [{ jenis: "football", htm: null, htmGk: 0 }, "Pemain: belum ditentukan · GK: Gratis", true],
    [{ jenis: "football", htm: "65000", htmGk: "40000" }, "Rp 65.000 · GK: Rp 40.000", true],
    [{ jenis: "football", htm: 65000, htmGk: 1.5 }, "Rp 65.000", false],
    [null, "-", false],
    [undefined, "-", false],
  ])("%j -> %j (berbeda %j)", (event, teks, berbeda) => {
    expect(teksHtmEvent(event)).toBe(teks);
    expect(htmGkBerbeda(event)).toBe(berbeda);
  });

  it("htmGkBerbeda matches the server rule: GK pays a different price only when it differs", () => {
    const cases = [
      { jenis: "football", htm: 65000, htmGk: 40000 },
      { jenis: "football", htm: 65000, htmGk: 65000 },
      { jenis: "football", htm: 65000, htmGk: null },
      { jenis: "football", htm: 65000, htmGk: 0 },
      { jenis: "non_football", htm: 65000, htmGk: 40000 },
      { htm: 65000, htmGk: 40000 },
    ];
    for (const e of cases) {
      expect(htmGkBerbeda(e), JSON.stringify(e)).toBe(htmUntukPeserta(e, "GK") !== htmUntukPeserta(e, "DEF"));
    }
  });
});

describe("format.js: htmBerlaku / minPoinEvent", () => {
  it.each([
    [{ htm: 65000, htmSaya: 40000 }, 40000],
    [{ htm: 65000, htmSaya: 0 }, 0],
    [{ htm: 65000, htmSaya: null }, null], // server says: no price for my position
    [{ htm: 65000 }, 65000], // old data without htmSaya
    [{ htm: null }, null],
    [{ htmSaya: "abc", htm: 65000 }, null],
    [null, null],
    [undefined, null],
  ])("htmBerlaku(%j) -> %j", (row, expected) => {
    expect(htmBerlaku(row)).toBe(expected);
  });

  it.each([
    [{ minPoin: 10 }, 10],
    [{ minPoin: 1 }, 1],
    [{ minPoin: "10" }, 10],
    [{ minPoin: 0 }, null],
    [{ minPoin: -5 }, null],
    [{ minPoin: null }, null],
    [{ minPoin: "" }, null],
    [{ minPoin: 10.5 }, null],
    [{}, null],
    [null, null],
  ])("minPoinEvent(%j) -> %j", (event, expected) => {
    expect(feMinPoinEvent(event)).toBe(expected);
  });

  it("frontend minPoinEvent agrees with the server's (null <-> 0) for integer values", () => {
    for (const minPoin of [null, undefined, 0, -1, 1, 30, 100000]) {
      expect(feMinPoinEvent({ minPoin }) ?? 0).toBe(registrationService.minPoinEvent({ minPoin }));
    }
  });
});

// ===========================================================================
// Part 4: static checks of the frontend source
// ===========================================================================
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");
function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}
/** Body of `const nama = (...) => {` up to the matching closing brace. */
function blokArrow(src, nama) {
  const m = src.match(new RegExp(`const ${nama} = \\([^)]*\\) => \\{`));
  if (!m) return null;
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(m.index, i + 1);
  }
  return null;
}

describe("EventManagementPage.jsx: event form payload", () => {
  const SRC_EM = hapusKomentar(baca("EventManagementPage.jsx"));
  const payload = blokArrow(SRC_EM, "buildEventPayload");

  it("buildEventPayload exists", () => {
    expect(payload).toBeTruthy();
  });

  it("sends htmGk only for football; non_football always null", () => {
    expect(payload).toMatch(/htmGk:\s*football\s*\?\s*parseHtmInput\(eventData\.htmGk\)\.value\s*\?\?\s*null\s*:\s*null/);
  });

  it("sends minPoin parsed by parseMinPoinInput (empty -> null), for both types", () => {
    expect(payload).toMatch(/minPoin:\s*parseMinPoinInput\(eventData\.minPoin\)\.value\s*\?\?\s*null/);
    // Not inside the football-only / non-football branches.
    const ifFootball = payload.slice(payload.indexOf("if (football)"));
    expect(ifFootball).not.toMatch(/minPoin/);
  });

  it("switching to non_football empties the htmGk field", () => {
    const setJenis = blokArrow(SRC_EM, "setJenis");
    expect(setJenis).toMatch(/jenis\s*===\s*"football"\s*\?\s*\{\}\s*:\s*\{\s*htmGk:\s*""\s*\}/);
  });

  it("validateForm checks minPoin with parseMinPoinInput and htmGk only for football", () => {
    const v = blokArrow(SRC_EM, "validateForm");
    expect(v).toMatch(/parseMinPoinInput\(eventData\.minPoin\)/);
    expect(v).toMatch(/if \(football\) \{\s*const htmGk = parseHtmInput\(eventData\.htmGk\)/);
  });

  it("participant page totals come from ringkasanHtm/htmPesertaDari in format.js", () => {
    // Moved from the modal in EventManagementPage to KelolaPesertaPage (plan 2026-12-25).
    const SRC_KP = hapusKomentar(baca("KelolaPesertaPage.jsx"));
    expect(SRC_KP).toMatch(/ringkasanHtm\(participants, event\)/);
    expect(SRC_KP).toMatch(/htmPesertaDari\(p, event\)/);
  });
});

describe("BerandaPage.jsx: points rule without per-event /quota calls", () => {
  const BERANDA = hapusKomentar(baca("BerandaPage.jsx"));
  it("the member cards do not call /quota or getEventQuota (points come from the profile)", () => {
    expect(BERANDA).not.toMatch(/\/quota|getEventQuota/);
    expect(BERANDA).toMatch(/profil\.data\.totalPoin/);
  });
});

describe("format.js: htmPesertaDari / ringkasanHtm (totals in the admin participant modal)", () => {
  let fmt;
  beforeAll(async () => {
    fmt = await import("../../frontend/src/format.js");
  });
  const EVENTS = [
    { jenis: "football", htm: 65000, htmGk: 40000 },
    { jenis: "football", htm: 65000, htmGk: 0 },
    { jenis: "football", htm: 65000, htmGk: null },
    { jenis: "football", htm: null, htmGk: 40000 },
    { jenis: "non_football", htm: 50000, htmGk: null },
    { htm: 30000, htmGk: 10000 },
  ];

  it("without htmPeserta, matches the server rule htmUntukPeserta for every position", () => {
    for (const e of EVENTS) {
      for (const posisi of ["GK", "DEF", "MID", "FW", null]) {
        expect(fmt.htmPesertaDari({ posisiUntukEvent: posisi }, e), JSON.stringify([e, posisi])).toBe(
          htmUntukPeserta(e, posisi),
        );
      }
    }
  });

  it("a numeric htmPeserta from the server wins, including 0", () => {
    const e = { jenis: "football", htm: 65000, htmGk: 40000 };
    expect(fmt.htmPesertaDari({ posisiUntukEvent: "GK", htmPeserta: 0 }, e)).toBe(0);
    expect(fmt.htmPesertaDari({ posisiUntukEvent: "DEF", htmPeserta: 12345 }, e)).toBe(12345);
  });

  it("ringkasanHtm sums per-participant prices by payment status", () => {
    const e = { jenis: "football", htm: 65000, htmGk: 40000 };
    const peserta = [
      { posisiUntukEvent: "GK", sudahBayar: true },
      { posisiUntukEvent: "DEF", sudahBayar: true },
      { posisiUntukEvent: "MID", sudahBayar: false },
      { posisiUntukEvent: "FW" },
      { posisiUntukEvent: "GK", sudahBayar: false, htmPeserta: 0 },
    ];
    const r = fmt.ringkasanHtm(peserta, e);
    expect(r.terkumpul).toBe(40000 + 65000);
    expect(r.belumTerkumpul).toBe(65000 + 65000 + 0);
    expect(r.adaHtm).toBe(true);
  });

  it("ringkasanHtm is safe for empty or missing lists", () => {
    const e = { jenis: "football", htm: 65000, htmGk: null };
    expect(fmt.ringkasanHtm([], e)).toMatchObject({ terkumpul: 0, belumTerkumpul: 0, adaHtm: false });
    expect(() => fmt.ringkasanHtm(null, e)).not.toThrow();
  });
});
