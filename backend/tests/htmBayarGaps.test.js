/**
 * T4 bagian A (penguji): gap tests for HTM + status bayar + catatan
 * (plan docs/rencana/2026-12-14-form-event-htm-bayar.md, A1-A16, Risiko 2/7,
 * tabel Tes baris "Celah"). Only what eventHtm, attendancePrivacy,
 * pembayaranPeserta, registrationService, memberService and accessControl do
 * NOT already cover:
 *
 * Part 1 (HTTP, server.js with a stateful fake Prisma in require.cache):
 * - payment fields never reach a member through ANY old member endpoint
 *   (the fake returns full rows, ignoring `select`, i.e. the worst case);
 * - own sudahBayar only in /quota and /api/me/profile, never catatan;
 * - mass assignment through POST/PUT event, attendance, confirm;
 * - hostile bodies on the pembayaran route (__proto__, constructor, JSON
 *   primitives, wrong content type, duplicate keys, wrong types, unicode);
 * - IDOR and odd ids over HTTP;
 * - htm changes never touch participants or points; admin may remove a
 *   participant who already paid (A15).
 * Part 2 (service level): pay vs cancel / admin remove with a fake that
 *   MODELS the event row lock (SELECT ... FOR UPDATE), plus a no-lock control.
 *
 * No database, no network, no prisma CLI. Dummy data only.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);

const PAY_KEYS = ["sudahBayar", "catatan", "bayarDitandaiPada", "bayarDitandaiOleh"];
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
const S = { events: new Map(), participants: [], assignments: [], players: [], nextId: 900 };

const FUTURE = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
const PAST = "2026-06-07T00:00:00.000Z";
const CONFIRMED_AT = "2026-06-08T03:00:00.000Z";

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
  ...over,
});

function seed() {
  S.players = [1, 2, 3].map(playerRow);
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
        htm: 30000,
        kehadiranDikonfirmasiPada: CONFIRMED_AT,
        kehadiranDikonfirmasiOleh: 1,
      }),
    ],
  ]);
  const paid = { sudahBayar: true, bayarDitandaiPada: "2026-06-01T00:00:00.000Z", bayarDitandaiOleh: 1 };
  S.participants = [
    pesertaRow({ id: 11, eventId: 1, playerId: 1, ...paid, catatan: "RAHASIA-ADMIN-11" }),
    pesertaRow({ id: 12, eventId: 1, playerId: 2, posisiUntukEvent: "DEF", ...paid, catatan: "RAHASIA-ADMIN-12" }),
    pesertaRow({ id: 13, eventId: 1, playerId: 3, posisiUntukEvent: "GK", didaftarkanOleh: "admin" }),
    pesertaRow({ id: 21, eventId: 2, playerId: 2, posisiUntukEvent: null, ...paid, catatan: "RAHASIA-ADMIN-21" }),
    pesertaRow({ id: 31, eventId: 3, playerId: 1, hadir: true, ...paid, catatan: "RAHASIA-ADMIN-31" }),
    pesertaRow({ id: 32, eventId: 3, playerId: 2, hadir: false, posisiUntukEvent: "DEF", catatan: "RAHASIA-ADMIN-32" }),
  ];
  S.assignments = [
    { id: 1, eventId: 3, playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "MID" },
    { id: 2, eventId: 3, playerId: 2, teamNumber: 2, teamColor: "Hitam", posisi: "DEF" },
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
    findMany: async ({ where = {} } = {}) =>
      S.participants.filter((p) => where.eventId === undefined || p.eventId === where.eventId).map((p) => ({ ...p })),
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

const pembayaranService = require("../services/pembayaranService.js");
const registrationService = require("../services/registrationService.js");
const { MSG } = pembayaranService;

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-htm-bayar-gaps";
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
function expectNoPaymentLeak(body, { allowSudahBayar = false } = {}) {
  const keys = allKeys(body);
  for (const k of PAY_KEYS) {
    if (k === "sudahBayar" && allowSudahBayar) continue;
    expect(keys.has(k), `member response contains ${k}`).toBe(false);
  }
  expect(JSON.stringify(body)).not.toContain("RAHASIA-ADMIN");
}
/** Writes (any model) whose data carries a payment field. */
function paymentWrites() {
  return log.filter((c) => {
    if (!WRITE_METHODS.includes(c.method)) return false;
    const arg = c.args[0] || {};
    const datas = Array.isArray(arg.data) ? arg.data : [arg.data || {}];
    return datas.some((d) => d && PAY_KEYS.some((k) => Object.prototype.hasOwnProperty.call(d, k)));
  });
}
const participantWrites = () =>
  log.filter((c) => c.model === "eventParticipant" && WRITE_METHODS.includes(c.method));

// ===========================================================================
// PART 1a: no payment field reaches a member through the old endpoints
// ===========================================================================
describe("HTTP: payment fields never reach a member (A13, Risiko 2)", () => {
  const MEMBER_GETS = [
    "/api/events",
    "/api/events?status=open",
    "/api/events/1",
    "/api/events/2",
    "/api/events/3",
    "/api/events/1/participants",
    "/api/events/2/participants",
    "/api/events/3/participants",
    "/api/events/3/teams",
    "/api/events/3/pertandingan",
    "/api/events/3/dokumentasi",
    "/api/players-stats",
    "/api/players",
    "/api/players/1",
    "/api/points/leaderboard",
    "/api/me",
  ];

  it.each(MEMBER_GETS.flatMap((p) => [["member", p], ["linkedMember", p]]))(
    "%s GET %s -> 200 without sudahBayar/catatan/bayarDitandai*",
    async (who, path) => {
      const res = await send("get", path, who);
      expect(res.status).toBe(200);
      expectNoPaymentLeak(res.body);
    },
  );

  it("the fake really serves the payment data: admin sees it on the same endpoints (non-vacuous)", async () => {
    const a = await send("get", "/api/events/1/participants", "admin");
    expect(a.status).toBe(200);
    expect(a.body.data.find((p) => p.id === 11)).toMatchObject({ sudahBayar: true, catatan: "RAHASIA-ADMIN-11" });
    const list = await send("get", "/api/events", "admin");
    expect(JSON.stringify(list.body)).toContain("RAHASIA-ADMIN");
    // And the member still gets the participants themselves (3 rows), not an empty list.
    const m = await send("get", "/api/events/1/participants", "linkedMember");
    expect(m.body.data).toHaveLength(3);
    const ev = await send("get", "/api/events/1", "linkedMember");
    expect(ev.body.data.participants).toHaveLength(3);
    // htm is public (A2).
    expect(ev.body.data.htm).toBe(50000);
  });

  it("even the member's OWN row in /participants and /events/:id has no sudahBayar (only via /quota and /profile)", async () => {
    const m = await send("get", "/api/events/1/participants", "linkedMember");
    const own = m.body.data.find((p) => p.playerId === 1);
    expect(own).toBeTruthy();
    for (const k of PAY_KEYS) expect(own).not.toHaveProperty(k);
  });

  it("GET /api/events list for a member keeps htm on every event", async () => {
    const res = await send("get", "/api/events", "member");
    expect(res.body.events.map((e) => e.htm)).toEqual([50000, 50000, 30000]);
    expectNoPaymentLeak(res.body);
  });

  it("GET /quota of an event the member is NOT in: terdaftarSaya null, no sudahBayar of others", async () => {
    const res = await send("get", "/api/events/2/quota", "linkedMember");
    expect(res.status).toBe(200);
    expect(res.body.data.terdaftarSaya).toBeNull();
    expectNoPaymentLeak(res.body);
  });

  it("GET /quota as a member without a player: no sudahBayar at all", async () => {
    const res = await send("get", "/api/events/1/quota", "member");
    expect(res.status).toBe(200);
    expect(res.body.data.terdaftarSaya).toBeNull();
    expectNoPaymentLeak(res.body);
  });

  it("GET /quota of an event the member IS in: exactly one sudahBayar (own), nothing else", async () => {
    const res = await send("get", "/api/events/1/quota", "linkedMember");
    expect(res.status).toBe(200);
    expect(res.body.data.terdaftarSaya).toEqual({ posisi: "MID", didaftarkanOleh: "self", sudahBayar: true, htmSaya: 50000 });
    expectNoPaymentLeak(res.body, { allowSudahBayar: true });
    expect(JSON.stringify(res.body).match(/sudahBayar/g)).toHaveLength(1);
  });

  it("GET /api/me/profile: own sudahBayar + htm per event; no catatan/bayarDitandai*/other players' data", async () => {
    const res = await send("get", "/api/me/profile", "linkedMember");
    expect(res.status).toBe(200);
    expectNoPaymentLeak(res.body, { allowSudahBayar: true });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("kehadiranDikonfirmasiOleh");
    const riwayat = Object.values(res.body.data).find((v) => Array.isArray(v) && v.some((x) => x && x.eventId));
    expect(riwayat).toBeTruthy();
    const byEvent = Object.fromEntries(riwayat.map((r) => [r.eventId, r]));
    expect(byEvent[1]).toMatchObject({ htm: 50000, sudahBayar: true });
    expect(byEvent[3]).toMatchObject({ htm: 30000, sudahBayar: true });
    // Event 2 has a PAID participant (another player): not in this profile.
    expect(byEvent[2]).toBeUndefined();
  });

  it("POST /registration response (member): no payment keys at all, not even the default false/null", async () => {
    const res = await send("post", "/api/events/2/registration", "linkedMember", {
      sudahBayar: true,
      catatan: "x",
      bayarDitandaiOleh: 7,
      bayarDitandaiPada: "2020-01-01",
    });
    expect(res.status).toBe(201);
    for (const k of PAY_KEYS) expect(res.body.data).not.toHaveProperty(k);
    expect(res.body.data.player).not.toHaveProperty("noHp");
    // Stored with the defaults, not with the body values.
    const stored = S.participants.find((p) => p.eventId === 2 && p.playerId === 1);
    expect(stored).toMatchObject({ sudahBayar: false, catatan: null, bayarDitandaiOleh: null, bayarDitandaiPada: null });
    expect(paymentWrites()).toEqual([]);
  });
});

// ===========================================================================
// PART 1b: mass assignment through old endpoints (Risiko 7)
// ===========================================================================
describe("HTTP: payment fields cannot be written through old endpoints", () => {
  const HOSTILE = {
    sudahBayar: true,
    catatan: "Ditulis lewat endpoint lama",
    bayarDitandaiOleh: 99,
    bayarDitandaiPada: "2020-01-01T00:00:00.000Z",
  };

  it("POST /api/events: payment keys and a nested participants write are dropped; htm kept", async () => {
    const res = await send("post", "/api/events", "admin", {
      judul: "Event Baru Dummy",
      tglEvent: FUTURE,
      jumlahTim: 2,
      formasi: "2-2-1",
      htm: 25000,
      ...HOSTILE,
      participants: { create: [{ playerId: 1, ...HOSTILE }] },
    });
    expect(res.status).toBe(201);
    const { data } = log.find((c) => c.model === "event" && c.method === "create").args[0];
    expect(data.htm).toBe(25000);
    for (const k of [...PAY_KEYS, "participants"]) expect(data).not.toHaveProperty(k);
    expect(paymentWrites()).toEqual([]);
    expect(participantWrites()).toEqual([]);
  });

  it("PUT /api/events/:id (confirmed, completed) with htm + payment keys: only htm is written, no points, participants untouched (A3)", async () => {
    const before = JSON.parse(JSON.stringify(participantsOf(3)));
    const res = await send("put", "/api/events/3", "admin", {
      updatedAtAwal: EVENT_UPDATED_AT,
      htm: 75000,
      ...HOSTILE,
      sudahBayar: false,
      participants: { updateMany: { where: {}, data: { sudahBayar: false } } },
    });
    expect(res.status).toBe(200);
    const upd = log.filter((c) => c.model === "event" && c.method === "update");
    expect(upd).toHaveLength(1);
    expect(upd[0].args[0].data).toEqual({ htm: 75000 });
    expect(participantWrites()).toEqual([]);
    expect(log.some((c) => c.model === "pointTransaction" && WRITE_METHODS.includes(c.method))).toBe(false);
    expect(participantsOf(3)).toEqual(before);
  });

  it.each([[0], [null], [""], ["10000000"]])(
    "PUT /api/events/1 { htm: %j } leaves every sudahBayar/catatan as it was (A3)",
    async (htm) => {
      const before = JSON.parse(JSON.stringify(S.participants));
      const res = await send("put", "/api/events/1", "admin", { htm, updatedAtAwal: EVENT_UPDATED_AT });
      expect(res.status).toBe(200);
      expect(S.participants).toEqual(before);
      expect(participantWrites()).toEqual([]);
    },
  );

  it("PUT /attendance items with payment keys: only hadir/hadirDitandai* are written", async () => {
    const res = await send("put", "/api/events/3/attendance", "admin", {
      kehadiran: [{ participantId: 32, hadir: true, ...HOSTILE }],
    });
    expect(res.status).toBe(200);
    const writes = participantWrites();
    expect(writes.length).toBeGreaterThan(0);
    for (const w of writes) {
      expect(Object.keys(w.args[0].data).sort()).toEqual(["hadir", "hadirDitandaiOleh", "hadirDitandaiPada"]);
    }
    expect(paymentWrites()).toEqual([]);
    expect(S.participants.find((p) => p.id === 32)).toMatchObject({ sudahBayar: false, catatan: "RAHASIA-ADMIN-32" });
    // The admin overview from the attendance endpoint is admin-only anyway.
  });

  it("POST /attendance/confirm does not reset payment status (unmarked -> absent only)", async () => {
    S.participants.find((p) => p.id === 32).hadir = null;
    S.events.get(3).kehadiranDikonfirmasiPada = null;
    S.events.get(3).status = "closed";
    const res = await send("post", "/api/events/3/attendance/confirm", "admin");
    expect(res.status).toBe(200);
    expect(paymentWrites()).toEqual([]);
    expect(S.participants.find((p) => p.id === 31)).toMatchObject({ sudahBayar: true, catatan: "RAHASIA-ADMIN-31" });
  });

  it("PUT /participants/:id (old, move position) response for admin reflects the stored payment, not the body", async () => {
    const res = await send("put", "/api/events/1/participants/13", "admin", { posisiUntukEvent: "GK", ...HOSTILE });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 13, sudahBayar: false, catatan: null, bayarDitandaiOleh: null });
    expect(paymentWrites()).toEqual([]);
  });
});

// ===========================================================================
// PART 1c: hostile bodies on PUT /pembayaran
// ===========================================================================
describe("HTTP: hostile bodies on PUT /api/events/:id/participants/:participantId/pembayaran", () => {
  const PATH = "/api/events/1/participants/13/pembayaran";
  const updates = () => log.filter((c) => c.model === "eventParticipant" && c.method === "update");
  const protoClean = () => {
    expect({}.sudahBayar).toBeUndefined();
    expect({}.catatan).toBeUndefined();
    expect({}.bayarDitandaiOleh).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, "sudahBayar")).toBe(false);
  };

  it.each([
    ['{"__proto__":{"sudahBayar":true}}'],
    ['{"__proto__":{"catatan":"x"}}'],
    ['{"constructor":{"prototype":{"sudahBayar":true}}}'],
    ['{"prototype":{"sudahBayar":true}}'],
  ])("%s -> 400 BODY_EMPTY, nothing written, prototype not polluted", async (raw) => {
    const res = await sendRaw("put", PATH, raw);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.BODY_EMPTY });
    expect(updates()).toEqual([]);
    protoClean();
  });

  it("__proto__ next to a real field: only the real field is written", async () => {
    const res = await sendRaw("put", PATH, '{"catatan":"Lunas","__proto__":{"sudahBayar":true,"bayarDitandaiOleh":999}}');
    expect(res.status).toBe(200);
    expect(updates()).toHaveLength(1);
    expect(updates()[0].args[0]).toEqual({ where: { id: 13 }, data: { catatan: "Lunas" } });
    expect(S.participants.find((p) => p.id === 13)).toMatchObject({ sudahBayar: false, bayarDitandaiOleh: null });
    protoClean();
  });

  it("sudahBayar true + __proto__.bayarDitandaiOleh: actor id from the token wins", async () => {
    const res = await sendRaw("put", PATH, '{"sudahBayar":true,"__proto__":{"bayarDitandaiOleh":999}}');
    expect(res.status).toBe(200);
    expect(updates()[0].args[0].data.bayarDitandaiOleh).toBe(1);
    protoClean();
  });

  it.each([['"{\\"sudahBayar\\":true}"'], ["5"], ["true"], ["null"], ['"teks"']])(
    "JSON primitive body %s -> 400 Invalid JSON body (strict parser), nothing written",
    async (raw) => {
      const res = await sendRaw("put", PATH, raw);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Invalid JSON body." });
      expect(updates()).toEqual([]);
    },
  );

  it.each([["[]"], ['[{"sudahBayar":true}]'], ['[["sudahBayar",true]]']])(
    "array body %s -> 400 BODY_INVALID",
    async (raw) => {
      const res = await sendRaw("put", PATH, raw);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: MSG.BODY_INVALID });
      expect(updates()).toEqual([]);
    },
  );

  it.each([
    ["text/plain", "sudahBayar=true"],
    ["application/x-www-form-urlencoded", "sudahBayar=true&catatan=x"],
  ])("Content-Type %s -> 400 BODY_INVALID (no parser, body undefined)", async (ct, raw) => {
    const res = await sendRaw("put", PATH, raw, ct);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.BODY_INVALID });
    expect(updates()).toEqual([]);
  });

  it("malformed JSON -> 400 Invalid JSON body", async () => {
    const res = await sendRaw("put", PATH, '{"sudahBayar":tru');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid JSON body." });
  });

  it("duplicate key: JSON.parse keeps the LAST value (documented behaviour)", async () => {
    const res = await sendRaw("put", PATH, '{"sudahBayar":false,"sudahBayar":true}');
    expect(res.status).toBe(200);
    expect(updates()[0].args[0].data.sudahBayar).toBe(true);
  });

  it.each([[1], [0], [null], ["false"], ["1"], [[true]], [{ value: true }]])(
    "sudahBayar %j over HTTP -> 400, nothing written",
    async (v) => {
      const res = await send("put", PATH, "admin", { sudahBayar: v });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: MSG.SUDAH_BAYAR_INVALID });
      expect(updates()).toEqual([]);
    },
  );

  it("valid sudahBayar + invalid catatan -> 400 and NOTHING written (all or nothing)", async () => {
    const res = await send("put", PATH, "admin", { sudahBayar: true, catatan: 5 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.CATATAN_INVALID });
    expect(updates()).toEqual([]);
    expect(S.participants.find((p) => p.id === 13).sudahBayar).toBe(false);
  });

  it.each([
    ["201 ASCII", "a".repeat(201)],
    ["201 emoji", "\u{1F600}".repeat(201)],
    ["101 x (e + combining acute) = 202 code points", "é".repeat(101)],
    ["NUL via JSON escape", "Lunas\u0000"],
    ["ANSI escape", "\u001b[31mLunas"],
    ["RLO bidi override", "Lunas ‮tsefinam"],
    ["LRI isolate", "⁦Lunas⁩"],
    ["paragraph separator", "a b"],
    ["tab", "Lunas\ttransfer"],
  ])("catatan %s over HTTP -> 400, nothing written", async (_l, catatan) => {
    const res = await send("put", PATH, "admin", { catatan });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.CATATAN_INVALID });
    expect(updates()).toEqual([]);
  });

  it.each([
    ["200 emoji (400 UTF-16 units)", "\u{1F600}".repeat(200), 200],
    ["ZWJ family emoji x 40 (5 code points each)", "\u{1F468}‍\u{1F469}‍\u{1F467}".repeat(40), 200],
    ["100 x (e + combining acute)", "é".repeat(100), 200],
    ["200 chars with surrounding spaces/newlines", `  \n${"b".repeat(200)}\r\n  `, 200],
  ])("catatan %s over HTTP -> 200, stored with the expected number of code points", async (_l, catatan, n) => {
    const res = await send("put", PATH, "admin", { catatan });
    expect(res.status).toBe(200);
    const stored = S.participants.find((p) => p.id === 13).catatan;
    expect(Array.from(stored)).toHaveLength(n);
    expect(stored).toBe(stored.trim());
  });

  it("catatan with HTML/script is stored verbatim (UI must render as text) and only for admin", async () => {
    const res = await send("put", PATH, "admin", { catatan: '<img src=x onerror="alert(1)">' });
    expect(res.status).toBe(200);
    expect(res.body.data.catatan).toBe('<img src=x onerror="alert(1)">');
    const m = await send("get", "/api/events/1/participants", "linkedMember");
    expect(JSON.stringify(m.body)).not.toContain("onerror");
  });

  it("very large body -> 413, nothing written", async () => {
    const res = await send("put", PATH, "admin", { catatan: "a".repeat(200), pad: "x".repeat(200 * 1024) });
    expect(res.status).toBe(413);
    expect(updates()).toEqual([]);
  });

  // Findings T4 (fixed after review): invisible-only notes, bidi marks, lone surrogates.
  it.each([["\u200B"], ["\u180E"], ["\u034F"], ["\u200B \u2060\n\uFEFF"], ["\u3164"]])(
    "catatan of only invisible characters %j is treated as empty -> null",
    (v) => {
      expect(pembayaranService.validasiCatatan(v)).toBeNull();
    },
  );

  it("an invisible-only catatan over HTTP clears the note", async () => {
    const res = await send("put", PATH, "admin", { catatan: "\u200B" });
    expect(res.status).toBe(200);
    expect(res.body.data.catatan).toBeNull();
  });

  it.each([["a\u200Eb"], ["a\u200Fb"], ["a\u061Cb"]])("bidi mark in %j -> 400", (v) => {
    expect(() => pembayaranService.validasiCatatan(v)).toThrow(MSG.CATATAN_INVALID);
  });

  it.each([["\uD800"], ["a\uDC00b"], ["x\uD83D"]])("lone surrogate in %j -> 400", (v) => {
    expect(() => pembayaranService.validasiCatatan(v)).toThrow(MSG.CATATAN_INVALID);
  });

  it("visible text with ZWJ emoji and a valid surrogate pair is still accepted", () => {
    expect(pembayaranService.validasiCatatan("Lunas \u{1F468}\u200D\u{1F469}\u200D\u{1F467} ok")).toBe(
      "Lunas \u{1F468}\u200D\u{1F469}\u200D\u{1F467} ok",
    );
  });
});

// ===========================================================================
// PART 1d: IDOR and odd ids over HTTP (A11)
// ===========================================================================
describe("HTTP: IDOR and odd ids on the pembayaran route", () => {
  const updates = () => log.filter((c) => c.model === "eventParticipant" && c.method === "update");

  it.each([
    ["/api/events/1/participants/21/pembayaran", "Participant not found"], // 21 belongs to event 2
    ["/api/events/2/participants/11/pembayaran", "Participant not found"], // 11 belongs to event 1
    ["/api/events/3/participants/12/pembayaran", "Participant not found"],
    ["/api/events/999/participants/11/pembayaran", "Event not found"],
    ["/api/events/2147483647/participants/11/pembayaran", "Event not found"],
    ["/api/events/1/participants/2147483647/pembayaran", "Participant not found"],
    ["/api/events/0/participants/11/pembayaran", "Event not found"],
    ["/api/events/-1/participants/11/pembayaran", "Event not found"],
    ["/api/events/1e0/participants/11/pembayaran", "Event not found"],
    ["/api/events/1.0/participants/11/pembayaran", "Event not found"],
    ["/api/events/0x1/participants/11/pembayaran", "Event not found"],
    ["/api/events/+1/participants/11/pembayaran", "Event not found"],
    ["/api/events/%EF%BC%91/participants/11/pembayaran", "Event not found"], // fullwidth digit one
    ["/api/events/%00/participants/11/pembayaran", "Event not found"],
    ["/api/events/99999999999999999999/participants/11/pembayaran", "Event not found"],
    ["/api/events/1/participants/0/pembayaran", "Participant not found"],
    ["/api/events/1/participants/-11/pembayaran", "Participant not found"],
    ["/api/events/1/participants/1e3/pembayaran", "Participant not found"],
    ["/api/events/1/participants/11.0/pembayaran", "Participant not found"],
    ["/api/events/1/participants/11%20/pembayaran", "Participant not found"],
    ["/api/events/1/participants/null/pembayaran", "Participant not found"],
  ])("PUT %s -> 404 %s, nothing written", async (path, error) => {
    const res = await send("put", path, "admin", { sudahBayar: true });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error });
    expect(updates()).toEqual([]);
  });

  it("malformed percent-encoding in the id -> 400, nothing written", async () => {
    const res = await send("put", "/api/events/%E0%A4%A/participants/11/pembayaran", "admin", { sudahBayar: true });
    expect(res.status).toBe(400);
    expect(updates()).toEqual([]);
  });

  it("leading zeros ('01', '011') and %31 resolve to the canonical id; the event check still applies", async () => {
    // Same resource, no bypass: documented so a reviewer can decide whether
    // leading zeros should be 404 instead.
    const a = await send("put", "/api/events/01/participants/013/pembayaran", "admin", { catatan: "Nol di depan" });
    expect(a.status).toBe(200);
    expect(S.participants.find((p) => p.id === 13).catatan).toBe("Nol di depan");
    const b = await send("put", "/api/events/%31/participants/13/pembayaran", "admin", { sudahBayar: true });
    expect(b.status).toBe(200);
    const c = await send("put", "/api/events/02/participants/011/pembayaran", "admin", { sudahBayar: true });
    expect(c.status).toBe(404);
  });

  it("the lock is taken on the URL event, and the update targets only the URL participant id", async () => {
    const res = await send("put", "/api/events/1/participants/12/pembayaran", "admin", { sudahBayar: false });
    expect(res.status).toBe(200);
    const lock = log.find((c) => c.model === "$queryRaw");
    expect(lock.args.slice(1)).toEqual([1]);
    expect(updates()).toHaveLength(1);
    expect(updates()[0].args[0].where).toEqual({ id: 12 });
    // Others untouched.
    expect(S.participants.find((p) => p.id === 11).sudahBayar).toBe(true);
    expect(S.participants.find((p) => p.id === 21).sudahBayar).toBe(true);
  });

  it("member with a linked player cannot mark their OWN participation as paid (403)", async () => {
    const res = await send("put", "/api/events/1/participants/11/pembayaran", "linkedMember", { sudahBayar: false });
    expect(res.status).toBe(403);
    expect(updates()).toEqual([]);
    expect(S.participants.find((p) => p.id === 11).sudahBayar).toBe(true);
  });
});

// ===========================================================================
// PART 1e: admin remove / member cancel around payment (A14, A15) over HTTP
// ===========================================================================
describe("HTTP: remove / cancel when already paid", () => {
  it("admin DELETE /participants/:id of a PAID participant -> 200, row (and its payment) gone (A15)", async () => {
    const res = await send("delete", "/api/events/1/participants/12", "admin");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(S.participants.find((p) => p.id === 12)).toBeUndefined();
    // After removal, marking payment is a 404.
    const pay = await send("put", "/api/events/1/participants/12/pembayaran", "admin", { sudahBayar: true });
    expect(pay.status).toBe(404);
    expect(pay.body).toEqual({ error: "Participant not found" });
  });

  it("admin unmarks payment -> the member may cancel; re-register starts unpaid", async () => {
    const unmark = await send("put", "/api/events/1/participants/11/pembayaran", "admin", { sudahBayar: false });
    expect(unmark.status).toBe(200);
    const cancel = await send("delete", "/api/events/1/registration", "linkedMember");
    expect(cancel.status).toBe(200);
    expect(S.participants.find((p) => p.id === 11)).toBeUndefined();
    const again = await send("post", "/api/events/1/registration", "linkedMember", { posisi: "MID", sudahBayar: true });
    expect(again.status).toBe(201);
    expect(S.participants.find((p) => p.eventId === 1 && p.playerId === 1)).toMatchObject({
      sudahBayar: false,
      catatan: null,
    });
  });

  it("changing only catatan does not unlock the cancel: still 409 while sudahBayar is true", async () => {
    const note = await send("put", "/api/events/1/participants/11/pembayaran", "admin", { catatan: null });
    expect(note.status).toBe(200);
    const cancel = await send("delete", "/api/events/1/registration", "linkedMember");
    expect(cancel.status).toBe(409);
    expect(cancel.body).toEqual({ error: "Your payment is already recorded; contact the admin to cancel." });
    expect(S.participants.find((p) => p.id === 11)).toBeTruthy();
  });
});

// ===========================================================================
// PART 2: pay vs cancel / admin remove with a fake that models the row lock
// ===========================================================================
const NOW = new Date("2026-12-20T10:00:00Z");
const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 7, role: "user", playerId: 501, terverifikasi: true };

/**
 * @param {{withLock?: boolean, sudahBayar?: boolean}} o
 * withLock false = $queryRaw does not block (control: shows what the lock prevents).
 */
function makeRaceDb({ withLock = true, sudahBayar = false } = {}) {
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
      htm: 50000,
      kehadiranDikonfirmasiPada: null,
    },
    rows: [pesertaRow({ id: 11, eventId: 1, playerId: 501, sudahBayar })],
    order: [],
    gates: {},
    updates: 0,
  };
  let tail = Promise.resolve();

  function models(label) {
    const participant = {
      findUnique: async ({ where, include } = {}) => {
        await tick();
        let r = null;
        if (where.id !== undefined) r = st.rows.find((x) => x.id === where.id) || null;
        else if (where.eventId_playerId) {
          const { eventId, playerId } = where.eventId_playerId;
          r = st.rows.find((x) => x.eventId === eventId && x.playerId === playerId) || null;
        }
        // Snapshot at read time (what a real SELECT returns), then maybe pause.
        const snap = r ? { ...r } : null;
        st.order.push(`${label}:read`);
        const g = st.gates[`${label}:afterRead`];
        if (g) {
          delete st.gates[`${label}:afterRead`];
          g.reached();
          await g.wait;
        }
        if (!snap) return null;
        return include && include.player ? { ...snap, player: { id: snap.playerId, nama: "Pemain Dummy" } } : snap;
      },
      findMany: async ({ where = {} } = {}) => {
        await tick();
        return st.rows.filter((x) => x.eventId === where.eventId).map((x) => ({ ...x }));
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
      delete: async ({ where }) => {
        await tick();
        const i = st.rows.findIndex((x) => x.id === where.id);
        if (i < 0) throw prismaError("P2025");
        st.order.push(`${label}:delete`);
        return st.rows.splice(i, 1)[0];
      },
    };
    return {
      event: {
        findUnique: async ({ where }) => {
          await tick();
          return st.event && st.event.id === where.id ? { ...st.event } : null;
        },
      },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: participant,
      teamAssignment: { count: async () => 0, deleteMany: async () => ({ count: 0 }) },
      pointTransaction: { count: async () => 0 },
      pertandingan: { count: async () => 0 },
      motmEvent: { findUnique: async () => null },
      // Keuangan: no journal, so sudahBayar and delete are not locked.
      jurnal: { findFirst: async () => null, count: async () => 0 },
    };
  }

  /** Prisma-like client for one caller; all callers share the state and the lock. */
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

describe("Race: mark as paid vs member cancel (A11, A14)", () => {
  it("pay holds the lock -> cancel waits, then sees sudahBayar true -> 409; the paid row stays", async () => {
    const db = makeRaceDb();
    const g = db.gate("pay:afterRead");
    const pay = pembayaranService.ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, { prisma: db.client("pay"), now: NOW });
    await g.reachedP;
    const cancel = registrationService.cancelSelf(MEMBER, "1", { prisma: db.client("cancel"), now: NOW });
    await settle();
    expect(db.st.order).toContain("cancel:lock-wait");
    expect(db.st.order).not.toContain("cancel:lock");
    g.release();
    const [rp, rc] = await Promise.allSettled([pay, cancel]);
    expect(rp.status).toBe("fulfilled");
    expect(rp.value).toMatchObject({ id: 11, sudahBayar: true });
    expect(rc.status).toBe("rejected");
    expect(rc.reason).toMatchObject({ status: 409, message: registrationService.MSG.ALREADY_PAID });
    expect(db.st.rows).toHaveLength(1);
    expect(db.st.rows[0].sudahBayar).toBe(true);
    expect(db.st.order.indexOf("cancel:lock")).toBeGreaterThan(db.st.order.indexOf("pay:end"));
  });

  it("cancel holds the lock -> pay waits, then finds no participant -> 404; nothing updated", async () => {
    const db = makeRaceDb();
    const g = db.gate("cancel:afterRead");
    const cancel = registrationService.cancelSelf(MEMBER, "1", { prisma: db.client("cancel"), now: NOW });
    await g.reachedP;
    const pay = pembayaranService.ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, { prisma: db.client("pay"), now: NOW });
    await settle();
    expect(db.st.order).not.toContain("pay:lock");
    g.release();
    const [rc, rp] = await Promise.allSettled([cancel, pay]);
    expect(rc.status).toBe("fulfilled");
    expect(rp.status).toBe("rejected");
    expect(rp.reason).toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(db.st.rows).toEqual([]);
    expect(db.st.updates).toBe(0);
  });

  it("CONTROL without the lock: the same interleaving loses a recorded payment (proves the fake is sensitive)", async () => {
    const db = makeRaceDb({ withLock: false });
    const g = db.gate("cancel:afterRead");
    const cancel = registrationService.cancelSelf(MEMBER, "1", { prisma: db.client("cancel"), now: NOW });
    await g.reachedP;
    const pay = await pembayaranService.ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, {
      prisma: db.client("pay"),
      now: NOW,
    });
    expect(pay.sudahBayar).toBe(true); // admin was told "paid"
    g.release();
    await expect(cancel).resolves.toEqual({ success: true }); // stale read: sudahBayar false
    expect(db.st.rows).toEqual([]); // ...and the paid row is gone
  });

  it("unmark (true -> false) holding the lock -> cancel waits, then succeeds", async () => {
    const db = makeRaceDb({ sudahBayar: true });
    const g = db.gate("pay:afterRead");
    const unmark = pembayaranService.ubahPembayaran(ADMIN, "1", "11", { sudahBayar: false }, {
      prisma: db.client("pay"),
      now: NOW,
    });
    await g.reachedP;
    const cancel = registrationService.cancelSelf(MEMBER, "1", { prisma: db.client("cancel"), now: NOW });
    await settle();
    g.release();
    const [ru, rc] = await Promise.allSettled([unmark, cancel]);
    expect(ru.status).toBe("fulfilled");
    expect(rc.status).toBe("fulfilled");
    expect(db.st.rows).toEqual([]);
  });

  it("two admins mark at once: serialized; bayarDitandai* written once, second is a no-op", async () => {
    const db = makeRaceDb();
    const g = db.gate("a:afterRead");
    const a = pembayaranService.ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, { prisma: db.client("a"), now: NOW });
    await g.reachedP;
    const later = new Date("2026-12-20T10:05:00Z");
    const b = pembayaranService.ubahPembayaran({ id: 2, role: "admin" }, "1", "11", { sudahBayar: true }, {
      prisma: db.client("b"),
      now: later,
    });
    await settle();
    g.release();
    await Promise.all([a, b]);
    expect(db.st.updates).toBe(1);
    expect(db.st.rows[0]).toMatchObject({ sudahBayar: true, bayarDitandaiOleh: 1, bayarDitandaiPada: NOW });
  });
});

describe("Race: mark as paid vs admin remove (A15)", () => {
  it("pay holds the lock -> admin remove waits, then removes the PAID participant (allowed)", async () => {
    const db = makeRaceDb();
    const g = db.gate("pay:afterRead");
    const pay = pembayaranService.ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, { prisma: db.client("pay"), now: NOW });
    await g.reachedP;
    const remove = registrationService.adminRemoveParticipant("1", "11", { prisma: db.client("remove") });
    await settle();
    expect(db.st.order).not.toContain("remove:lock");
    g.release();
    const [rp, rr] = await Promise.allSettled([pay, remove]);
    expect(rp.status).toBe("fulfilled");
    expect(rr.status).toBe("fulfilled");
    expect(db.st.rows).toEqual([]);
  });

  it("remove holds the lock -> pay waits, then 404", async () => {
    const db = makeRaceDb({ sudahBayar: true });
    const g = db.gate("remove:afterRead");
    const remove = registrationService.adminRemoveParticipant("1", "11", { prisma: db.client("remove") });
    await g.reachedP;
    const pay = pembayaranService.ubahPembayaran(ADMIN, "1", "11", { catatan: "Refund" }, { prisma: db.client("pay"), now: NOW });
    await settle();
    g.release();
    const [rr, rp] = await Promise.allSettled([remove, pay]);
    expect(rr.status).toBe("fulfilled");
    expect(rp.reason).toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(db.st.updates).toBe(0);
  });
});
