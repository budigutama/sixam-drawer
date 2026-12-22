/**
 * T9 bagian B (penguji): gap tests for pot per event + warna in the drawing
 * (plan docs/rencana/2026-12-14-form-event-htm-bayar.md, B3-B10, Endpoint 7-8,
 * Risiko 1-2, 7, 9). Only what potEvent, randomizerService, saveTeams,
 * teamsF5aGaps, attendancePrivacy, accessControl and participantPrivacyGuard
 * do NOT already cover:
 *
 * Part 1 (HTTP, server.js with a stateful fake Prisma in require.cache; the
 * fake ignores `select` and returns full rows, i.e. the worst case):
 * - potUntukEvent / pot never reach a member through ANY member endpoint,
 *   including `.teams` of GET /api/events/:id and the registration response;
 * - potUntukEvent cannot be written through any old endpoint (mass assignment);
 * - players.skill_pot never changes through PUT /pot, randomize, save-teams;
 * - hostile bodies on PUT /pot (raw JSON: __proto__, nested arrays, odd ids,
 *   odd pots, duplicates through 11 vs 11.0, 501 items, wrong content type);
 * - warna on randomize: inactive, case/space, homoglyph/zero-width, objects,
 *   __proto__, broken jumlahTim/formasi, non-football, order to team 1..n,
 *   old behavior without warna;
 * - member / linkedMember 403 on PUT /pot and randomize (with bodies).
 * Part 2 (service level): seeded distribution by effective pot.
 * Part 3 (service level): PUT pot vs remove participant / cancel registration
 *   with a fake that MODELS the event row lock, plus a no-lock control.
 *
 * No database, no network, no prisma CLI. Dummy data only.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);

const POT_KEYS = ["potUntukEvent", "pot"];
const WRITE_METHODS = ["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany"];
const tick = () => new Promise((r) => setImmediate(r));

function prismaError(code, message = `prisma ${code}`) {
  const e = new Error(message);
  e.code = code;
  return e;
}

// ---------------------------------------------------------------------------
// Stateful fake Prisma for server.js. Installed BEFORE any service is loaded.
// ---------------------------------------------------------------------------
const log = [];
const S = { events: new Map(), participants: [], assignments: [], players: [], colors: [], nextId: 900 };

const FUTURE = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
const PAST = "2026-06-07T00:00:00.000Z";
const CONFIRMED_AT = "2026-06-08T03:00:00.000Z";
// Master pots: distinct from every event pot below, so a leak or a mix-up is visible.
const MASTER_POT = { 1: 2, 2: 3, 3: 1, 4: 2, 5: 5 };

const playerRow = (id) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `08000000000${id}`,
  posisiDefault: "MID",
  skillPot: MASTER_POT[id],
  isActive: true,
  tglBergabung: "2026-01-01T00:00:00.000Z",
});
const eventRow = (over = {}) => ({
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
  tglEvent: FUTURE,
  batasDaftar: null,
  nilaiPoin: 10,
  htm: 50000,
  notes: null,
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  ...over,
});
// Every participant row carries ALL columns, like a Prisma `include`.
const pesertaRow = (over = {}) => ({
  id: 11,
  eventId: 1,
  playerId: 1,
  posisiUntukEvent: "MID",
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
  S.players = [1, 2, 3, 4, 5].map(playerRow);
  S.events = new Map([
    [1, eventRow()],
    [2, eventRow({ id: 2, judul: "Touring Dummy", jenis: "non_football", jenisKegiatan: "Touring", formasi: null, jumlahTim: null })],
    [
      3,
      eventRow({
        id: 3,
        judul: "Fun Football Selesai",
        status: "completed",
        tglEvent: PAST,
        kehadiranDikonfirmasiPada: CONFIRMED_AT,
        kehadiranDikonfirmasiOleh: 1,
      }),
    ],
    [4, eventRow({ id: 4, judul: "Fun Football Baru" })],
    [5, eventRow({ id: 5, judul: "Tanpa Jumlah Tim", jumlahTim: null })],
    [6, eventRow({ id: 6, judul: "Formasi Rusak", formasi: "rusak" })],
    [7, eventRow({ id: 7, judul: "Tiga Tim", formasi: "1-1-0", jumlahTim: 3 })],
  ]);
  S.participants = [
    pesertaRow({ id: 11, eventId: 1, playerId: 1, posisiUntukEvent: "MID", potUntukEvent: 5 }),
    pesertaRow({ id: 12, eventId: 1, playerId: 2, posisiUntukEvent: "DEF" }),
    pesertaRow({ id: 13, eventId: 1, playerId: 3, posisiUntukEvent: "GK", potUntukEvent: 4 }),
    pesertaRow({ id: 14, eventId: 1, playerId: 4, posisiUntukEvent: "DEF", potUntukEvent: 4 }),
    pesertaRow({ id: 21, eventId: 2, playerId: 2, posisiUntukEvent: null, potUntukEvent: 4 }),
    pesertaRow({ id: 31, eventId: 3, playerId: 1, hadir: true, potUntukEvent: 4 }),
    pesertaRow({ id: 32, eventId: 3, playerId: 2, hadir: false, posisiUntukEvent: "DEF", potUntukEvent: 5 }),
    pesertaRow({ id: 71, eventId: 7, playerId: 1, posisiUntukEvent: "GK" }),
    pesertaRow({ id: 72, eventId: 7, playerId: 2, posisiUntukEvent: "DEF" }),
    pesertaRow({ id: 73, eventId: 7, playerId: 3, posisiUntukEvent: "MID" }),
  ];
  S.assignments = [
    { id: 1, eventId: 3, playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "MID" },
    { id: 2, eventId: 3, playerId: 2, teamNumber: 2, teamColor: "Hitam", posisi: "DEF" },
  ];
  S.colors = [
    { id: 1, colorName: "Merah", isActive: true, displayOrder: 1 },
    { id: 2, colorName: "Hitam", isActive: true, displayOrder: 2 },
    { id: 3, colorName: "Putih", isActive: true, displayOrder: 3 },
    { id: 4, colorName: "Biru", isActive: true, displayOrder: 4 },
    { id: 5, colorName: "Kuning", isActive: false, displayOrder: 5 },
  ];
  S.nextId = 900;
}

const withPlayer = (row) => ({ ...row, player: { ...S.players.find((p) => p.id === row.playerId) } });
const participantsOf = (eventId) => S.participants.filter((p) => p.eventId === eventId);
function findParticipant(where = {}) {
  if (where.id !== undefined) return S.participants.find((p) => p.id === where.id) || null;
  if (where.eventId_playerId) {
    const { eventId, playerId } = where.eventId_playerId;
    return S.participants.find((p) => p.eventId === eventId && p.playerId === playerId) || null;
  }
  return null;
}
function fullEvent(ev) {
  return {
    ...ev,
    participants: participantsOf(ev.id).map(withPlayer),
    assignments: S.assignments.filter((a) => a.eventId === ev.id).map(withPlayer),
    _count: {
      participants: participantsOf(ev.id).length,
      assignments: S.assignments.filter((a) => a.eventId === ev.id).length,
    },
  };
}
const wantsPlayer = (args = {}) => Boolean((args.select && args.select.player) || (args.include && args.include.player));

const overrides = {
  event: {
    findUnique: async ({ where, include } = {}) => {
      const ev = S.events.get(where.id);
      if (!ev) return null;
      return include ? fullEvent(ev) : { ...ev };
    },
    // Worst case: list rows also carry full participants.
    findMany: async () => [...S.events.values()].map(fullEvent),
    count: async () => S.events.size,
    create: async ({ data }) => ({ id: S.nextId++, ...data }),
    update: async ({ where, data }) => {
      const ev = S.events.get(where.id);
      if (!ev) throw prismaError("P2025");
      Object.assign(ev, data);
      return { ...ev };
    },
  },
  daftarTungguEvent: daftarTungguKosong(),
  eventParticipant: {
    findUnique: async ({ where, include } = {}) => {
      const p = findParticipant(where);
      if (!p) return null;
      return include && include.player ? withPlayer(p) : { ...p };
    },
    // Ignores `select` (full rows); attaches the player when asked for.
    findMany: async (args = {}) => {
      const where = args.where || {};
      return S.participants
        .filter((p) => where.eventId === undefined || p.eventId === where.eventId)
        .sort((a, b) => a.id - b.id)
        .map((p) => (wantsPlayer(args) ? withPlayer(p) : { ...p }));
    },
    create: async ({ data }) => {
      const row = pesertaRow({ id: S.nextId++, ...data });
      S.participants.push(row);
      return withPlayer(row);
    },
    update: async ({ where, data }) => {
      const p = findParticipant(where);
      if (!p) throw prismaError("P2025");
      Object.assign(p, data);
      return withPlayer(p);
    },
    updateMany: async ({ where = {}, data }) => {
      let count = 0;
      for (const p of S.participants) {
        if (where.eventId !== undefined && p.eventId !== where.eventId) continue;
        if (where.id && where.id.in && !where.id.in.includes(p.id)) continue;
        if (where.hadir === null && p.hadir !== null) continue;
        Object.assign(p, data);
        count += 1;
      }
      return { count };
    },
    delete: async ({ where }) => {
      const i = S.participants.findIndex((p) => p.id === where.id);
      if (i < 0) throw prismaError("P2025");
      return S.participants.splice(i, 1)[0];
    },
    groupBy: async () => [{ playerId: 1, _count: { _all: 1 } }],
  },
  player: {
    findUnique: async ({ where, select } = {}) => {
      const p = S.players.find((x) => x.id === where.id);
      if (!p) return null;
      if (!select || !select.participants) return { ...p };
      // Profile: worst case, full participant rows and full event rows.
      return {
        ...p,
        participants: S.participants
          .filter((x) => x.playerId === p.id)
          .map((x) => ({ ...x, event: fullEvent(S.events.get(x.eventId)) })),
        assignments: S.assignments.filter((a) => a.playerId === p.id).map((a) => ({ ...a })),
      };
    },
    findMany: async () => S.players.map((p) => ({ ...p })),
    count: async () => S.players.length,
  },
  teamAssignment: {
    count: async ({ where = {} } = {}) => S.assignments.filter((a) => a.eventId === where.eventId).length,
    findMany: async ({ where = {} } = {}) =>
      S.assignments.filter((a) => a.eventId === where.eventId).map(withPlayer),
    deleteMany: async ({ where = {} } = {}) => {
      const before = S.assignments.length;
      S.assignments = S.assignments.filter(
        (a) => !(a.eventId === where.eventId && (where.playerId === undefined || a.playerId === where.playerId)),
      );
      return { count: before - S.assignments.length };
    },
    createMany: async ({ data }) => {
      for (const d of data) S.assignments.push({ id: S.nextId++, ...d });
      return { count: data.length };
    },
  },
  teamColor: {
    findMany: async ({ where = {}, take } = {}) => {
      let out = S.colors.filter((c) => where.isActive === undefined || c.isActive === where.isActive);
      out = [...out].sort((a, b) => a.displayOrder - b.displayOrder);
      if (Number.isInteger(take)) out = out.slice(0, take);
      return out.map((c) => ({ ...c }));
    },
  },
  pointTransaction: {
    groupBy: async () => [{ playerId: 1, eventId: 3, _sum: { poin: 10 } }],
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
        return async (arg) => {
          log.push({ model: "$transaction", method: "tx", args: [] });
          return Array.isArray(arg) ? Promise.all(arg) : arg(fakePrisma);
        };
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

const potEventService = require("../services/potEventService.js");
const registrationService = require("../services/registrationService.js");
const randomizerService = require("../services/randomizerService.js");
const { MSG } = potEventService;
const W = randomizerService.WARNA_MSG;

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-drawing-pot-gaps";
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
  expect(randomizerService.db).toBe(fakePrisma);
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

function send(method, path, tokenKey, body) {
  let req = request(app)[method](path);
  if (tokenKey) req = req.set("Authorization", `Bearer ${tokenOf(tokenKey)}`);
  if (body !== undefined) req = req.send(body);
  return req;
}
function sendRaw(method, path, raw, contentType = "application/json") {
  return request(app)
    [method](path)
    .set("Authorization", `Bearer ${tokenOf("admin")}`)
    .set("Content-Type", contentType)
    .send(raw);
}

/** Every key name anywhere in a JSON value. */
function allKeys(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}
function expectNoPotLeak(body) {
  const keys = allKeys(body);
  for (const k of POT_KEYS) expect(keys.has(k), `member response contains ${k}`).toBe(false);
}
const writes = () => log.filter((c) => WRITE_METHODS.includes(c.method));
/** Writes (any model) whose data carries potUntukEvent or skillPot. */
function potWrites() {
  return writes().filter((c) => {
    const arg = c.args[0] || {};
    const datas = Array.isArray(arg.data) ? arg.data : [arg.data || {}];
    return datas.some(
      (d) => d && ["potUntukEvent", "skillPot"].some((k) => Object.prototype.hasOwnProperty.call(d, k)),
    );
  });
}
const playerWrites = () => writes().filter((c) => c.model === "player");
const masterPots = () => Object.fromEntries(S.players.map((p) => [p.id, p.skillPot]));
const potsOf = (eventId) =>
  Object.fromEntries(participantsOf(eventId).map((p) => [p.id, p.potUntukEvent]));
const flatPlayers = (teams) => teams.flatMap((t) => Object.values(t.players).flat());

// ===========================================================================
// PART 1a: potUntukEvent / pot never reach a member (B9, Risiko 2)
// ===========================================================================
describe("HTTP: potUntukEvent and pot never reach a member (B9, Risiko 2)", () => {
  const MEMBER_GETS = [
    "/api/events",
    "/api/events?status=open",
    "/api/events/1",
    "/api/events/2",
    "/api/events/3",
    "/api/events/7",
    "/api/events/1/participants",
    "/api/events/2/participants",
    "/api/events/3/participants",
    "/api/events/1/teams",
    "/api/events/3/teams",
    "/api/events/1/quota",
    "/api/events/3/quota",
    "/api/events/3/pertandingan",
    "/api/events/3/dokumentasi",
    "/api/players-stats",
    "/api/players",
    "/api/players/1",
    "/api/points/leaderboard",
    "/api/me",
    "/api/me/profile",
  ];

  it.each(MEMBER_GETS.flatMap((p) => [["member", p], ["linkedMember", p]]))(
    "%s GET %s -> 200 without potUntukEvent / pot anywhere in the body",
    async (who, path) => {
      const res = await send("get", path, who);
      expect(res.status).toBe(200);
      expectNoPotLeak(res.body);
    },
  );

  it("non-vacuous: admin gets potUntukEvent and pot from the same fake on the same endpoints", async () => {
    const ev = await send("get", "/api/events/3", "admin");
    expect(ev.status).toBe(200);
    expect(ev.body.data.participants.map((p) => p.potUntukEvent)).toEqual([4, 5]);
    expect(flatPlayers(ev.body.data.teams)).toEqual([
      { id: 1, nama: "Pemain 1", skillPot: 2, pot: 4 },
      { id: 2, nama: "Pemain 2", skillPot: 3, pot: 5 },
    ]);
    const list = await send("get", "/api/events", "admin");
    expect(allKeys(list.body).has("potUntukEvent")).toBe(true);
    const parts = await send("get", "/api/events/1/participants", "admin");
    expect(parts.body.data.find((p) => p.id === 11).potUntukEvent).toBe(5);
  });

  it("GET /api/events/:id `.teams` for a member: same players, only id/nama/skillPot (master), no pot", async () => {
    const res = await send("get", "/api/events/3", "linkedMember");
    expect(res.status).toBe(200);
    expect(res.body.data.teams).toHaveLength(2);
    expect(flatPlayers(res.body.data.teams)).toEqual([
      { id: 1, nama: "Pemain 1", skillPot: 2 },
      { id: 2, nama: "Pemain 2", skillPot: 3 },
    ]);
    // The raw assignments travel too; they never carry a pot or noHp.
    expectNoPotLeak(res.body.data.assignments);
    expect(JSON.stringify(res.body)).not.toContain("noHp");
    // Participants are still there (not an empty list), just without the field.
    expect(res.body.data.participants).toHaveLength(2);
  });

  it("POST /registration (member): body pot keys ignored, response has no pot keys, stored with default", async () => {
    const res = await send("post", "/api/events/4/registration", "linkedMember", {
      posisi: "MID",
      potUntukEvent: 5,
      pot: 5,
      skillPot: 5,
    });
    expect(res.status).toBe(201);
    expectNoPotLeak(res.body);
    expect(res.body.data.player).not.toHaveProperty("noHp");
    const create = log.find((c) => c.model === "eventParticipant" && c.method === "create").args[0];
    expect(create.data).not.toHaveProperty("potUntukEvent");
    expect(create.data).not.toHaveProperty("pot");
    expect(S.participants.find((p) => p.eventId === 4 && p.playerId === 1).potUntukEvent).toBeNull();
    expect(potWrites()).toEqual([]);
    expect(masterPots()).toEqual(MASTER_POT);
  });

  it("a member's OWN row in /participants has no potUntukEvent either", async () => {
    const res = await send("get", "/api/events/1/participants", "linkedMember");
    const own = res.body.data.find((p) => p.playerId === 1);
    expect(own).toBeTruthy();
    expect(own).not.toHaveProperty("potUntukEvent");
  });
});

// ===========================================================================
// PART 1b: mass assignment of potUntukEvent / skillPot through old endpoints
// ===========================================================================
describe("HTTP: potUntukEvent cannot be written through old endpoints (Risiko 7)", () => {
  const HOSTILE = { potUntukEvent: 5, pot: 5, skillPot: 5 };
  it.each([
    ["post", "/api/events/4/participants", { playerId: 2, posisiUntukEvent: "DEF", ...HOSTILE }],
    ["put", "/api/events/1/participants/12", { posisiUntukEvent: "MID", ...HOSTILE }],
    ["put", "/api/events/1/participants/12/pembayaran", { sudahBayar: true, ...HOSTILE }],
    ["put", "/api/events/1", { judul: "Ubah Dummy", ...HOSTILE, participants: { updateMany: { where: {}, data: HOSTILE } } }],
    ["put", "/api/events/3/attendance", { kehadiran: [{ participantId: 31, hadir: true, ...HOSTILE }] }],
    ["post", "/api/events/1/save-teams", { teams: [], ...HOSTILE }],
    ["post", "/api/events/1/randomize", { ...HOSTILE }],
  ])("admin %s %s with pot keys: no write carries potUntukEvent/skillPot", async (method, path, body) => {
    const before = potsOf(1);
    const res = await send(method, path, "admin", body);
    expect(res.status).toBeLessThan(500);
    expect(potWrites()).toEqual([]);
    expect(potsOf(1)).toEqual(before);
    expect(masterPots()).toEqual(MASTER_POT);
  });
});

// ===========================================================================
// PART 1c: players.skill_pot never changes (B6, Q11)
// ===========================================================================
describe("HTTP: master skillPot is never changed by PUT /pot, randomize, save-teams", () => {
  it("full flow PUT pot -> randomize -> save-teams -> GET teams: only potUntukEvent written; no player write", async () => {
    const put = await send("put", "/api/events/1/pot", "admin", {
      pot: [
        { participantId: 11, pot: 1 },
        { participantId: 12, pot: 5 },
        { participantId: 13, pot: null },
      ],
    });
    expect(put.status).toBe(200);
    expect(potsOf(1)).toEqual({ 11: 1, 12: 5, 13: null, 14: 4 });

    log.length = 0;
    const rnd = await send("post", "/api/events/1/randomize", "admin", { warna: ["Putih", "Merah"] });
    expect(rnd.status).toBe(200);
    // Randomize is read only: nothing written at all.
    expect(writes()).toEqual([]);
    const byId = Object.fromEntries(flatPlayers(rnd.body.data.teams).map((p) => [p.id, p]));
    expect(byId[1]).toMatchObject({ skillPot: 2, pot: 1 });
    expect(byId[2]).toMatchObject({ skillPot: 3, pot: 5 });
    expect(byId[3]).toMatchObject({ skillPot: 1, pot: 1 });
    expect(byId[4]).toMatchObject({ skillPot: 2, pot: 4 });

    log.length = 0;
    const teams = rnd.body.data.teams.map((t) => ({ teamId: t.teamId, teamColor: t.teamColor, players: t.players }));
    const save = await send("post", "/api/events/1/save-teams", "admin", { teams });
    expect(save.status).toBe(200);
    expect(potWrites()).toEqual([]);
    expect(playerWrites()).toEqual([]);
    const createMany = log.find((c) => c.model === "teamAssignment" && c.method === "createMany").args[0];
    for (const d of createMany.data) {
      expect(Object.keys(d).sort()).toEqual(["eventId", "playerId", "posisi", "teamColor", "teamNumber"]);
    }

    expect(masterPots()).toEqual(MASTER_POT);
    expect(potsOf(1)).toEqual({ 11: 1, 12: 5, 13: null, 14: 4 });
    const g = await send("get", "/api/events/1/teams", "admin");
    expect(Object.fromEntries(flatPlayers(g.body.data).map((p) => [p.id, [p.skillPot, p.pot]]))).toEqual({
      1: [2, 1],
      2: [3, 5],
      3: [1, 1],
      4: [2, 4],
    });
  });

  it("saved teams show the CURRENT effective pot: a pot change after save-teams is visible in GET teams (admin)", async () => {
    // Documents B8/B9 as implemented: pot is not stored with the assignment.
    await send("post", "/api/events/1/save-teams", "admin", {
      teams: [
        { teamId: 1, teamColor: "Merah", players: { MID: [{ id: 1 }] } },
        { teamId: 2, teamColor: "Hitam", players: { DEF: [{ id: 2 }] } },
      ],
    });
    const a = await send("get", "/api/events/1/teams", "admin");
    expect(flatPlayers(a.body.data).find((p) => p.id === 1).pot).toBe(5);
    await send("put", "/api/events/1/pot", "admin", { pot: [{ participantId: 11, pot: 2 }] });
    const b = await send("get", "/api/events/1/teams", "admin");
    expect(flatPlayers(b.body.data).find((p) => p.id === 1).pot).toBe(2);
    expect(masterPots()).toEqual(MASTER_POT);
  });

  it("PUT /pot on an event that already has matches or is confirmed still writes only potUntukEvent", async () => {
    const res = await send("put", "/api/events/3/pot", "admin", { pot: [{ participantId: 31, pot: 1 }] });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { participantId: 31, playerId: 1, potUntukEvent: 1, potEfektif: 1 },
      { participantId: 32, playerId: 2, potUntukEvent: 5, potEfektif: 5 },
    ]);
    expect(playerWrites()).toEqual([]);
    expect(masterPots()).toEqual(MASTER_POT);
  });
});

// ===========================================================================
// PART 1d: hostile bodies on PUT /api/events/:id/pot (raw JSON)
// ===========================================================================
describe("HTTP: hostile bodies on PUT /api/events/:id/pot", () => {
  const PATH = "/api/events/1/pot";
  const expectUnchanged = () => {
    expect(potWrites()).toEqual([]);
    expect(potsOf(1)).toEqual({ 11: 5, 12: null, 13: 4, 14: 4 });
    expect(masterPots()).toEqual(MASTER_POT);
    expect({}.pot).toBeUndefined();
    expect({}.isAdmin).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("participantId");
  };

  it.each([
    ["__proto__ carries pot (top level)", '{"__proto__":{"pot":[{"participantId":11,"pot":1}]}}', MSG.BODY_INVALID],
    ["constructor.prototype carries pot", '{"constructor":{"prototype":{"pot":[{"participantId":11,"pot":1}]}}}', MSG.BODY_INVALID],
    ["pot inside __proto__ of an item", '{"pot":[{"participantId":11,"__proto__":{"pot":1}}]}', MSG.ITEM_INVALID],
    ["participantId inside __proto__ of an item", '{"pot":[{"__proto__":{"participantId":11},"pot":1}]}', MSG.ITEM_INVALID],
    ["nested array", '{"pot":[[{"participantId":11,"pot":1}]]}', MSG.ITEM_INVALID],
    ["array of arrays of arrays", '{"pot":[[[11,1]]]}', MSG.ITEM_INVALID],
    ["pot as object with length", '{"pot":{"length":1,"0":{"participantId":11,"pot":1}}}', MSG.BODY_INVALID],
    ["item null", '{"pot":[null]}', MSG.ITEM_INVALID],
    ["item string", '{"pot":["11:1"]}', MSG.ITEM_INVALID],
    ["item without pot key", '{"pot":[{"participantId":11}]}', MSG.ITEM_INVALID],
    ["participantId string", '{"pot":[{"participantId":"11","pot":1}]}', MSG.ITEM_INVALID],
    ["participantId float", '{"pot":[{"participantId":11.5,"pot":1}]}', MSG.ITEM_INVALID],
    ["participantId negative", '{"pot":[{"participantId":-11,"pot":1}]}', MSG.ITEM_INVALID],
    ["participantId -0", '{"pot":[{"participantId":-0,"pot":1}]}', MSG.ITEM_INVALID],
    ["participantId null", '{"pot":[{"participantId":null,"pot":1}]}', MSG.ITEM_INVALID],
    ["participantId boolean", '{"pot":[{"participantId":true,"pot":1}]}', MSG.ITEM_INVALID],
    ["pot \"3\"", '{"pot":[{"participantId":11,"pot":"3"}]}', MSG.ITEM_INVALID],
    ["pot 3.5", '{"pot":[{"participantId":11,"pot":3.5}]}', MSG.ITEM_INVALID],
    ["pot 0", '{"pot":[{"participantId":11,"pot":0}]}', MSG.ITEM_INVALID],
    ["pot 6", '{"pot":[{"participantId":11,"pot":6}]}', MSG.ITEM_INVALID],
    ["pot true", '{"pot":[{"participantId":11,"pot":true}]}', MSG.ITEM_INVALID],
    ["pot []", '{"pot":[{"participantId":11,"pot":[]}]}', MSG.ITEM_INVALID],
    ["pot {}", '{"pot":[{"participantId":11,"pot":{}}]}', MSG.ITEM_INVALID],
    ["pot 1e400 (Infinity)", '{"pot":[{"participantId":11,"pot":1e400}]}', MSG.ITEM_INVALID],
    ["duplicate via 11 and 11.0", '{"pot":[{"participantId":11,"pot":1},{"participantId":11.0,"pot":2}]}', MSG.DUPLICATE],
    ["duplicate via 11 and 1.1e1", '{"pot":[{"participantId":11,"pot":1},{"participantId":1.1e1,"pot":2}]}', MSG.DUPLICATE],
    ["string \"11\" next to number 11 (string rejected first)", '{"pot":[{"participantId":"11","pot":1},{"participantId":11,"pot":2}]}', MSG.ITEM_INVALID],
    ["valid, valid, then one bad item", '{"pot":[{"participantId":11,"pot":1},{"participantId":12,"pot":2},{"participantId":13,"pot":9}]}', MSG.ITEM_INVALID],
  ])("%s -> 400, no transaction, nothing written", async (_l, raw, message) => {
    const res = await sendRaw("put", PATH, raw);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(log.some((c) => c.model === "$transaction" || c.method === "raw")).toBe(false);
    expectUnchanged();
  });

  it("a __proto__ next to a valid list does not pollute Object.prototype and is ignored", async () => {
    const res = await sendRaw("put", PATH, '{"pot":[{"participantId":11,"pot":3,"__proto__":{"isAdmin":true}}],"__proto__":{"pot":[]}}');
    expect(res.status).toBe(200);
    expect(potsOf(1)[11]).toBe(3);
    expect({}.isAdmin).toBeUndefined();
    expect({}.pot).toBeUndefined();
    expect(masterPots()).toEqual(MASTER_POT);
  });

  it("whole-number spellings 11.0 / 3.0 / 1e0 are the numbers 11 / 3 / 1 (JSON has one number type)", async () => {
    const res = await sendRaw("put", PATH, '{"pot":[{"participantId":11.0,"pot":3.0},{"participantId":12,"pot":1e0}]}');
    expect(res.status).toBe(200);
    expect(potsOf(1)).toMatchObject({ 11: 3, 12: 1 });
  });

  it.each([
    ["INT4 max + 1", "2147483648"],
    ["1e300", "1e300"],
    ["above Number.MAX_SAFE_INTEGER", "9007199254740993"],
  ])("participantId %s -> 404 Participant not found, nothing written", async (_l, id) => {
    const res = await sendRaw("put", PATH, `{"pot":[{"participantId":11,"pot":1},{"participantId":${id},"pot":2}]}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.PARTICIPANT_NOT_FOUND });
    expectUnchanged();
  });

  it("participant of ANOTHER event placed last after valid items -> 404 and the valid items are not written", async () => {
    const res = await send("put", PATH, "admin", {
      pot: [
        { participantId: 11, pot: 1 },
        { participantId: 12, pot: 2 },
        { participantId: 31, pot: 3 },
      ],
    });
    expect(res.status).toBe(404);
    expectUnchanged();
    expect(S.participants.find((p) => p.id === 31).potUntukEvent).toBe(4);
  });

  it("501 items -> 400 TOO_MANY before any database call", async () => {
    const pot = Array.from({ length: 501 }, (_, i) => ({ participantId: i + 1, pot: 1 }));
    const res = await send("put", PATH, "admin", { pot });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.TOO_MANY });
    expect(log).toEqual(log.filter((c) => c.model === "user"));
    expectUnchanged();
  });

  it("500 items on an event with 4 participants -> 404 Participant not found after the lock, nothing written", async () => {
    const pot = Array.from({ length: 500 }, (_, i) => ({ participantId: i + 1, pot: 1 }));
    const res = await send("put", PATH, "admin", { pot });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.PARTICIPANT_NOT_FOUND });
    expect(log.some((c) => c.method === "raw")).toBe(true);
    expectUnchanged();
  });

  it.each([
    ["text/plain", '{"pot":[{"participantId":11,"pot":1}]}', "text/plain"],
    ["form encoded", "pot[0][participantId]=11&pot[0][pot]=1", "application/x-www-form-urlencoded"],
  ])("wrong content type (%s) -> 400, nothing written", async (_l, raw, type) => {
    const res = await sendRaw("put", PATH, raw, type);
    expect(res.status).toBe(400);
    expectUnchanged();
  });

  it.each(["null", '"x"', "1", "true"])("JSON primitive body %s -> 400, nothing written", async (raw) => {
    const res = await sendRaw("put", PATH, raw);
    expect(res.status).toBe(400);
    expectUnchanged();
  });

  it("non-football event -> 400 even with a valid list; participant row untouched", async () => {
    const res = await send("put", "/api/events/2/pot", "admin", { pot: [{ participantId: 21, pot: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.NOT_FOOTBALL });
    expect(S.participants.find((p) => p.id === 21).potUntukEvent).toBe(4);
    expect(potWrites()).toEqual([]);
  });
});

// ===========================================================================
// PART 1e: warna on POST /api/events/:id/randomize (B4)
// ===========================================================================
describe("HTTP: warna on POST /api/events/:id/randomize (B4)", () => {
  const PATH = "/api/events/1/randomize";
  const colorsOf = (res) => res.body.data.teams.map((t) => t.teamColor);

  it.each([
    ["inactive color", ["Merah", "Kuning"], W.NOT_ACTIVE],
    ["inactive color, other case", ["Merah", " kUnInG "], W.NOT_ACTIVE],
    ["Cyrillic homoglyph (М U+041C)", ["Мerah", "Hitam"], W.NOT_ACTIVE],
    ["Latin homoglyph with Greek omicron", ["Merah", "Hitamο"], W.NOT_ACTIVE],
    ["fullwidth letters", ["Ｍｅｒａｈ", "Hitam"], W.NOT_ACTIVE],
    ["zero-width space inside", ["Me​rah", "Hitam"], W.NOT_ACTIVE],
    ["zero-width space at the end (not trimmed)", ["Merah​", "Hitam"], W.NOT_ACTIVE],
    ["combining accent", ["Meráh", "Hitam"], W.NOT_ACTIVE],
    ["__proto__ / constructor as names", ["__proto__", "constructor"], W.NOT_ACTIVE],
    ["toString / hasOwnProperty as names", ["toString", "hasOwnProperty"], W.NOT_ACTIVE],
    ["objects in the array", [{ colorName: "Merah" }, { colorName: "Hitam" }], W.ITEM],
    ["object with toString", [{ toString: "Merah" }, "Hitam"], W.ITEM],
    ["nested arrays", [["Merah"], ["Hitam"]], W.ITEM],
    ["booleans", [true, false], W.ITEM],
    ["duplicate after trim + case", ["Merah", "\tMERAH\n"], W.DUPLICATE],
    ["one per team, but 3 for 2 teams", ["Merah", "Hitam", "Putih"], "warna must have exactly one color per team (2)."],
  ])("warna %s -> 400 with a clear message", async (_l, warna, message) => {
    const res = await send("post", PATH, "admin", { warna });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    expect(writes()).toEqual([]);
    expect({}.Merah).toBeUndefined();
  });

  it("warna as an object keyed like an array or with __proto__ -> 400 INVALID (raw JSON)", async () => {
    for (const raw of ['{"warna":{"0":"Merah","1":"Hitam","length":2}}', '{"warna":{"__proto__":["Merah","Hitam"]}}']) {
      const res = await sendRaw("post", PATH, raw);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: W.INVALID });
    }
  });

  it("warna hidden in a top-level __proto__ is not read (old behavior), no pollution", async () => {
    const res = await sendRaw("post", PATH, '{"__proto__":{"warna":["Kuning","Kuning"]}}');
    expect(res.status).toBe(200);
    expect(colorsOf(res).sort()).toEqual(["Hitam", "Merah"]);
    expect({}.warna).toBeUndefined();
  });

  it("different case / surrounding spaces / NBSP map to the stored names", async () => {
    const res = await send("post", PATH, "admin", { warna: ["   hItAm ", "PUTIH"] });
    expect(res.status).toBe(200);
    expect(colorsOf(res)).toEqual(["Hitam", "Putih"]);
  });

  it("colors go to team 1..n in the given order on every run (3 teams), players still shuffled", async () => {
    const seenFirstGk = new Set();
    for (let i = 0; i < 25; i += 1) {
      const res = await send("post", "/api/events/7/randomize", "admin", { warna: ["Biru", "Merah", "Putih"] });
      expect(res.status).toBe(200);
      expect(res.body.data.teams.map((t) => [t.teamId, t.teamColor])).toEqual([
        [1, "Biru"],
        [2, "Merah"],
        [3, "Putih"],
      ]);
      const gkTeam = res.body.data.teams.find((t) => t.players.GK.length > 0);
      seenFirstGk.add(gkTeam.teamId);
    }
    // The single GK did not always land in team 1.
    expect(seenFirstGk.size).toBeGreaterThan(1);
  });

  it("without warna (no body, {}, other keys): old query (active, displayOrder, take n), no warna validation", async () => {
    for (const body of [undefined, {}, { colors: ["Kuning", "Kuning"] }, { Warna: ["x"] }]) {
      log.length = 0;
      const res = await send("post", PATH, "admin", body);
      expect(res.status).toBe(200);
      expect(colorsOf(res).sort()).toEqual(["Hitam", "Merah"]);
      const q = log.find((c) => c.model === "teamColor").args[0];
      expect(q).toMatchObject({ where: { isActive: true }, take: 2 });
    }
  });

  it("jumlahTim null or formasi broken -> 400 about the event, warna (even wrong length) not checked, no color query", async () => {
    for (const id of [5, 6]) {
      log.length = 0;
      const res = await send("post", `/api/events/${id}/randomize`, "admin", { warna: ["Merah"] });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Event has no valid formation or number of teams." });
      expect(log.some((c) => c.model === "teamColor")).toBe(false);
    }
  });

  it("non-football event with a valid-looking warna -> 400 NOT_FOOTBALL, no color query", async () => {
    const res = await send("post", "/api/events/2/randomize", "admin", { warna: ["Merah", "Hitam"] });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: randomizerService.NOT_FOOTBALL_MSG });
    expect(log.some((c) => c.model === "teamColor")).toBe(false);
  });

  it("3-team event: 2 colors -> 400 COUNT (3)", async () => {
    const res = await send("post", "/api/events/7/randomize", "admin", { warna: ["Merah", "Hitam"] });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "warna must have exactly one color per team (3)." });
  });

  it("an active color stored with odd case/spaces is matched and returned as stored", async () => {
    S.colors.push({ id: 6, colorName: " Hijau Tua ", isActive: true, displayOrder: 6 });
    const res = await send("post", PATH, "admin", { warna: ["hijau tua", "Merah"] });
    expect(res.status).toBe(200);
    expect(colorsOf(res)).toEqual([" Hijau Tua ", "Merah"]);
  });
});

// ===========================================================================
// PART 1f: access (member / linkedMember) on PUT /pot and randomize
// ===========================================================================
describe("HTTP: member and linked member are 403 on PUT /pot and randomize (with real bodies)", () => {
  it.each([
    ["member", "put", "/api/events/1/pot", { pot: [{ participantId: 11, pot: 1 }] }],
    ["linkedMember", "put", "/api/events/1/pot", { pot: [{ participantId: 11, pot: 1 }] }],
    ["linkedMember", "put", "/api/events/1/pot", { pot: [{ participantId: 11, pot: "bad" }] }],
    ["member", "post", "/api/events/1/randomize", { warna: ["Merah", "Hitam"] }],
    ["linkedMember", "post", "/api/events/1/randomize", { warna: ["Merah", "Hitam"] }],
    ["linkedMember", "post", "/api/events/1/randomize", undefined],
  ])("%s %s %s -> 403, no event/participant/color access, nothing written", async (who, method, path, body) => {
    const res = await send(method, path, who, body);
    expect(res.status).toBe(403);
    expect(log.filter((c) => c.model !== "user")).toEqual([]);
    expect(potsOf(1)).toEqual({ 11: 5, 12: null, 13: 4, 14: 4 });
  });

  it("without a token -> 401 on both", async () => {
    const a = await send("put", "/api/events/1/pot", null, { pot: [{ participantId: 11, pot: 1 }] });
    const b = await send("post", "/api/events/1/randomize", null, { warna: ["Merah", "Hitam"] });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(log).toEqual([]);
  });
});

// ===========================================================================
// PART 2: distribution by effective pot stays balanced (B7), seeded
// ===========================================================================
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("randomizeEvent: effective-pot distribution stays balanced over seeded runs (B7)", () => {
  // 3 teams, formation "3-2-0": GK 1, DEF 3, MID 2 per team.
  // DEF: master pots 1,2,3,1,2,3,... but event pots 1,1,1,2,2,2,3,3,3.
  // MID: event pot 5 for four players, master pot 3 (no override) for two.
  const DEF_MASTER = [1, 2, 3, 1, 2, 3, 1, 2, 3];
  const DEF_EVENT = [1, 1, 1, 2, 2, 2, 3, 3, 3];
  const MID_EVENT = [5, 5, 5, 5, null, null];
  function buildEvent() {
    const participants = [];
    let id = 100;
    const add = (posisi, skillPot, potUntukEvent) => {
      id += 1;
      participants.push({
        id,
        eventId: 9,
        playerId: id,
        posisiUntukEvent: posisi,
        potUntukEvent,
        player: { id, nama: `Pemain ${id}`, noHp: "080000000000", skillPot, posisiDefault: posisi },
      });
    };
    [2, 4, 1].forEach((m, i) => add("GK", m, i === 0 ? 5 : null));
    DEF_MASTER.forEach((m, i) => add("DEF", m, DEF_EVENT[i]));
    MID_EVENT.forEach((e) => add("MID", 3, e));
    return { id: 9, jenis: "football", formasi: "3-2-0", jumlahTim: 3, status: "open", participants };
  }

  it("300 seeded runs: per team, each effective pot differs by at most 1; DEF gets exactly one of 1/2/3; master pots never consulted or changed", async () => {
    const original = randomizerService.db;
    const ev = buildEvent();
    const masterBefore = ev.participants.map((p) => p.player.skillPot);
    const db = {
      event: { findUnique: vi.fn(async () => ev) },
      teamColor: { findMany: vi.fn(async () => [{ colorName: "Merah" }, { colorName: "Hitam" }, { colorName: "Putih" }]) },
    };
    const randomSpy = vi.spyOn(Math, "random");
    let masterSplitNotBalanced = 0;
    try {
      randomizerService.db = db;
      for (let seed = 1; seed <= 300; seed += 1) {
        randomSpy.mockImplementation(mulberry32(seed));
        const { teams, cadangan } = await randomizerService.randomizeEvent(9, { warna: ["Merah", "Hitam", "Putih"] });
        expect(cadangan).toEqual([]);
        for (const pos of ["GK", "DEF", "MID"]) {
          const pots = new Set(ev.participants.filter((p) => p.posisiUntukEvent === pos).map((p) => p.potUntukEvent ?? p.player.skillPot));
          for (const pot of pots) {
            const counts = teams.map((t) => t.players[pos].filter((p) => p.pot === pot).length);
            expect(Math.max(...counts) - Math.min(...counts), `seed ${seed} ${pos} pot ${pot}`).toBeLessThanOrEqual(1);
          }
        }
        for (const t of teams) {
          expect(t.players.DEF.map((p) => p.pot).sort()).toEqual([1, 2, 3]);
          expect(t.players.MID).toHaveLength(2);
          if (t.players.DEF.map((p) => p.skillPot).sort().join() !== "1,2,3") masterSplitNotBalanced += 1;
        }
        expect(JSON.stringify(teams)).not.toMatch(/noHp|potUntukEvent/);
      }
    } finally {
      randomizerService.db = original;
      randomSpy.mockRestore();
    }
    // Non-vacuous: the master pots alone would NOT give a balanced split.
    expect(masterSplitNotBalanced).toBeGreaterThan(0);
    expect(ev.participants.map((p) => p.player.skillPot)).toEqual(masterBefore);
  });
});

// ===========================================================================
// PART 3: PUT pot vs remove participant / cancel registration (lockEvent)
// ===========================================================================
const NOW = new Date("2026-12-20T10:00:00Z");
const MEMBER = { id: 7, role: "user", playerId: 501, terverifikasi: true };

/**
 * @param {{withLock?: boolean}} o
 * withLock false = $queryRaw does not block (control: shows what the lock prevents).
 */
function makeRaceDb({ withLock = true } = {}) {
  const st = {
    event: {
      id: 1,
      judul: "Fun Football Dummy",
      jenis: "football",
      status: "open",
      formasi: "2-2-1",
      jumlahTim: 2,
      tglEvent: new Date("2026-12-27T07:00:00Z"),
      batasDaftar: null,
      kehadiranDikonfirmasiPada: null,
    },
    rows: [
      pesertaRow({ id: 11, eventId: 1, playerId: 501, potUntukEvent: null }),
      pesertaRow({ id: 12, eventId: 1, playerId: 502, posisiUntukEvent: "DEF", potUntukEvent: 2 }),
    ],
    skillPot: { 501: 3, 502: 1 },
    order: [],
    gates: {},
    updates: 0,
  };
  let tail = Promise.resolve();

  function pause(key) {
    const g = st.gates[key];
    if (!g) return null;
    delete st.gates[key];
    g.reached();
    return g.wait;
  }

  function models(label) {
    const participant = {
      findUnique: async ({ where } = {}) => {
        await tick();
        let r = null;
        if (where.id !== undefined) r = st.rows.find((x) => x.id === where.id) || null;
        else if (where.eventId_playerId) {
          const { eventId, playerId } = where.eventId_playerId;
          r = st.rows.find((x) => x.eventId === eventId && x.playerId === playerId) || null;
        }
        const snap = r ? { ...r } : null;
        st.order.push(`${label}:read`);
        const w = pause(`${label}:afterRead`);
        if (w) await w;
        return snap;
      },
      findMany: async ({ where = {}, select } = {}) => {
        await tick();
        const out = st.rows
          .filter((x) => x.eventId === where.eventId)
          .map((x) => ({ ...x, ...(select && select.player ? { player: { skillPot: st.skillPot[x.playerId] } } : {}) }));
        st.order.push(`${label}:read`);
        const w = pause(`${label}:afterRead`);
        if (w) await w;
        return out;
      },
      update: async ({ where, data }) => {
        await tick();
        const r = st.rows.find((x) => x.id === where.id);
        if (!r) throw prismaError("P2025");
        Object.assign(r, data);
        st.updates += 1;
        st.order.push(`${label}:update`);
        return { ...r };
      },
      // st.updates counts rows actually changed; one order entry per query.
      updateMany: async ({ where = {}, data }) => {
        await tick();
        let count = 0;
        for (const r of st.rows) {
          if (where.eventId !== undefined && r.eventId !== where.eventId) continue;
          if (where.id && where.id.in && !where.id.in.includes(r.id)) continue;
          Object.assign(r, data);
          count += 1;
        }
        st.updates += count;
        st.order.push(`${label}:update`);
        return { count };
      },
      delete: async ({ where }) => {
        await tick();
        const i = st.rows.findIndex((x) => x.id === where.id);
        if (i < 0) throw prismaError("P2025");
        st.order.push(`${label}:delete`);
        return st.rows.splice(i, 1)[0];
      },
    };
    return {
      event: { findUnique: async ({ where }) => (await tick(), st.event.id === where.id ? { ...st.event } : null) },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: participant,
      teamAssignment: { count: async () => 0, deleteMany: async () => ({ count: 0 }) },
      pointTransaction: { count: async () => 0 },
      pertandingan: { count: async () => 0 },
      motmEvent: { findUnique: async () => null },
      player: { update: vi.fn(), updateMany: vi.fn() },
    };
  }

  function client(label) {
    const base = models(label);
    return {
      ...base,
      $transaction: async (fn) => {
        let release = () => {};
        const tx = {
          ...base,
          $queryRaw: async () => {
            st.order.push(`${label}:lock-wait`);
            if (withLock) {
              const prev = tail;
              let rel;
              const mine = new Promise((r) => (rel = r));
              tail = prev.then(() => mine);
              await prev;
              release = rel;
            }
            st.order.push(`${label}:lock`);
            await tick();
            return [{ id: 1 }];
          },
        };
        try {
          return await fn(tx);
        } finally {
          st.order.push(`${label}:end`);
          release();
        }
      },
    };
  }

  function gate(key) {
    const g = {};
    g.reachedP = new Promise((r) => (g.reached = r));
    g.wait = new Promise((r) => (g.release = r));
    st.gates[key] = g;
    return g;
  }

  return { st, client, gate };
}

const settle = async (n = 30) => {
  for (let i = 0; i < n; i += 1) await tick();
};

describe("Race: PUT pot vs admin remove participant (lockEvent)", () => {
  it("pot holds the lock -> remove waits, pot writes, then remove deletes the row; both succeed", async () => {
    const db = makeRaceDb();
    const g = db.gate("pot:afterRead");
    const pot = potEventService.simpanPotEvent("1", { pot: [{ participantId: 11, pot: 5 }] }, { prisma: db.client("pot") });
    await g.reachedP;
    const remove = registrationService.adminRemoveParticipant("1", "11", { prisma: db.client("remove") });
    await settle();
    expect(db.st.order).toContain("remove:lock-wait");
    expect(db.st.order).not.toContain("remove:lock");
    g.release();
    const [rp, rr] = await Promise.allSettled([pot, remove]);
    expect(rp.status).toBe("fulfilled");
    expect(rr.status).toBe("fulfilled");
    expect(db.st.order.indexOf("pot:update")).toBeLessThan(db.st.order.indexOf("remove:delete"));
    expect(db.st.order.indexOf("remove:lock")).toBeGreaterThan(db.st.order.indexOf("pot:end"));
    expect(db.st.rows.map((r) => r.id)).toEqual([12]);
    expect(db.st.skillPot).toEqual({ 501: 3, 502: 1 });
  });

  it("remove holds the lock -> pot waits, then 404; nothing updated, the other row untouched", async () => {
    const db = makeRaceDb();
    const g = db.gate("remove:afterRead");
    const remove = registrationService.adminRemoveParticipant("1", "11", { prisma: db.client("remove") });
    await g.reachedP;
    const pot = potEventService.simpanPotEvent("1", { pot: [{ participantId: 11, pot: 5 }] }, { prisma: db.client("pot") });
    await settle();
    expect(db.st.order).not.toContain("pot:lock");
    g.release();
    const [rr, rp] = await Promise.allSettled([remove, pot]);
    expect(rr.status).toBe("fulfilled");
    expect(rp.status).toBe("rejected");
    expect(rp.reason).toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(db.st.updates).toBe(0);
    expect(db.st.rows).toEqual([expect.objectContaining({ id: 12, potUntukEvent: 2 })]);
  });

  it("admin sends a pot for EVERY participant while one is removed -> 404 Participant not found, nothing written", async () => {
    // Frontend sends only changed pots (EventTeamsPage potPerubahan); when the
    // admin changed all of them and one participant is removed meanwhile, the
    // membership check (before any write) reports the missing participant.
    const db = makeRaceDb();
    const g = db.gate("remove:afterRead");
    const remove = registrationService.adminRemoveParticipant("1", "11", { prisma: db.client("remove") });
    await g.reachedP;
    const pot = potEventService.simpanPotEvent(
      "1",
      { pot: [{ participantId: 12, pot: 4 }, { participantId: 11, pot: 5 }] },
      { prisma: db.client("pot") },
    );
    await settle();
    g.release();
    const [rr, rp] = await Promise.allSettled([remove, pot]);
    expect(rr.status).toBe("fulfilled");
    expect(rp.status).toBe("rejected");
    expect(rp.reason).toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(db.st.updates).toBe(0);
    expect(db.st.order.filter((x) => x.startsWith("pot:update"))).toEqual([]);
    expect(db.st.rows).toEqual([expect.objectContaining({ id: 12, potUntukEvent: 2 })]);
  });

  it("no race: 4 own participants + 1 of another event -> 404 Participant not found, nothing written", async () => {
    const res = await send("put", "/api/events/1/pot", "admin", {
      pot: [11, 12, 13, 14, 31].map((participantId) => ({ participantId, pot: 1 })),
    });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.PARTICIPANT_NOT_FOUND });
    expect(potWrites()).toEqual([]);
  });

  it("CONTROL without the lock: the same interleaving reaches the update of a deleted row (updateMany count 0 -> 404)", async () => {
    const db = makeRaceDb({ withLock: false });
    const g = db.gate("pot:afterRead");
    const pot = potEventService.simpanPotEvent(
      "1",
      { pot: [{ participantId: 12, pot: 4 }, { participantId: 11, pot: 5 }] },
      { prisma: db.client("pot") },
    );
    await g.reachedP;
    await registrationService.adminRemoveParticipant("1", "11", { prisma: db.client("remove") });
    g.release();
    await expect(pot).rejects.toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    // Without a real transaction the first group (pot 4 -> [12]) was already
    // written; the second (pot 5 -> [11]) reports count 0 -> 404, and only
    // the DB rollback would undo the first. With the lock it never starts.
    expect(db.st.updates).toBe(1);
  });
});

describe("Race: PUT pot vs member cancel registration (lockEvent)", () => {
  it("cancel holds the lock -> pot waits, then 404; nothing updated", async () => {
    const db = makeRaceDb();
    const g = db.gate("cancel:afterRead");
    const cancel = registrationService.cancelSelf(MEMBER, "1", { prisma: db.client("cancel"), now: NOW });
    await g.reachedP;
    const pot = potEventService.simpanPotEvent("1", { pot: [{ participantId: 11, pot: 5 }] }, { prisma: db.client("pot") });
    await settle();
    expect(db.st.order).not.toContain("pot:lock");
    g.release();
    const [rc, rp] = await Promise.allSettled([cancel, pot]);
    expect(rc.status).toBe("fulfilled");
    expect(rp.reason).toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(db.st.updates).toBe(0);
  });

  it("pot holds the lock -> cancel waits, then succeeds; the pot write is gone with the row", async () => {
    const db = makeRaceDb();
    const g = db.gate("pot:afterRead");
    const pot = potEventService.simpanPotEvent("1", { pot: [{ participantId: 11, pot: 5 }] }, { prisma: db.client("pot") });
    await g.reachedP;
    const cancel = registrationService.cancelSelf(MEMBER, "1", { prisma: db.client("cancel"), now: NOW });
    await settle();
    expect(db.st.order).not.toContain("cancel:lock");
    g.release();
    const [rp, rc] = await Promise.allSettled([pot, cancel]);
    expect(rp.status).toBe("fulfilled");
    expect(rc.status).toBe("fulfilled");
    expect(db.st.rows.map((r) => r.id)).toEqual([12]);
  });
});

describe("Race: two admins PUT pot at once", () => {
  it("serialized: the second reads the first's value; same value -> no second update; last writer wins otherwise", async () => {
    const db = makeRaceDb();
    const g = db.gate("a:afterRead");
    const a = potEventService.simpanPotEvent("1", { pot: [{ participantId: 11, pot: 5 }] }, { prisma: db.client("a") });
    await g.reachedP;
    const b = potEventService.simpanPotEvent(
      "1",
      { pot: [{ participantId: 11, pot: 5 }, { participantId: 12, pot: null }] },
      { prisma: db.client("b") },
    );
    await settle();
    expect(db.st.order).not.toContain("b:lock");
    g.release();
    const [ra, rb] = await Promise.all([a, b]);
    // a: one update (11). b: 11 already 5 -> skipped; 12: 2 -> null.
    expect(db.st.updates).toBe(2);
    expect(db.st.order.filter((x) => x.endsWith(":update"))).toEqual(["a:update", "b:update"]);
    expect(rb).toEqual([
      { participantId: 11, playerId: 501, potUntukEvent: 5, potEfektif: 5 },
      { participantId: 12, playerId: 502, potUntukEvent: null, potEfektif: 1 },
    ]);
    expect(ra.find((r) => r.participantId === 11).potUntukEvent).toBe(5);
    expect(db.st.skillPot).toEqual({ 501: 3, 502: 1 });
  });
});
