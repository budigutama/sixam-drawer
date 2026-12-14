/**
 * T2 riwayat event (penguji): gap tests for the event search of
 * GET /api/events (plan docs/rencana/2026-12-14-riwayat-event.md, R1-R9).
 * Only what tests/eventSearch.test.js does NOT already cover:
 *
 * Part 1 (HTTP, server.js with a fake Prisma in require.cache). The fake
 * EVALUATES the Prisma `where` (AND/OR/NOT, ILIKE with backslash escape,
 * participants.some, tglEvent ranges) on in-memory rows, so filters are
 * checked end to end: duplicate query params, bracket params, unknown
 * params, draft leaks through q/pemain/status, wildcard escaping, WIB day
 * boundaries, waktu + range, pagination with filters, member privacy.
 * Part 2 (pure, buildEventListQuery / escapeLike): escaping edge cases,
 * length in code points, blank values, dates, enums, viewer variants,
 * where shape invariants over many random combinations.
 *
 * No database, no network, no prisma CLI. Dummy data only.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);

// Fixed clock: 2026-12-14 05:00 UTC = 12:00 WIB.
const NOW = new Date("2026-12-14T05:00:00.000Z");

// ---------------------------------------------------------------------------
// In-memory data (dummy)
// ---------------------------------------------------------------------------
const PLAYERS = [
  { id: 1, nama: "Pemain 1", noHp: "080000000001" },
  { id: 2, nama: "Pemain 2", noHp: "080000000002" },
  { id: 3, nama: "Pemain_Tiga", noHp: "080000000003" },
  { id: 4, nama: "PemainXTiga", noHp: "080000000004" },
];
const ev = (id, judul, over = {}) => ({
  id,
  judul,
  jenis: "football",
  jenisKegiatan: null,
  status: "completed",
  tglEvent: "2026-11-01T00:00:00.000Z",
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  htm: 0,
  nilaiPoin: 10,
  ...over,
});
const EVENTS = [
  ev(1, "Fun Football Pekan 1", { tglEvent: "2026-11-01T00:00:00.000Z", kehadiranDikonfirmasiPada: "2026-11-02T00:00:00.000Z", kehadiranDikonfirmasiOleh: 1 }),
  ev(2, "Touring Dummy", { jenis: "non_football", jenisKegiatan: "Touring Motor", tglEvent: "2026-10-01T00:00:00.000Z" }),
  ev(3, "Draft Rahasia", { status: "draft", tglEvent: "2026-12-20T00:00:00.000Z" }),
  ev(4, "Diskon 100% Jersey", { status: "open", tglEvent: "2026-12-21T00:00:00.000Z" }),
  ev(5, "Laga_Spesial", { status: "closed", tglEvent: "2026-09-01T00:00:00.000Z" }),
  ev(6, "LagaXSpesial", { status: "closed", tglEvent: "2026-08-01T00:00:00.000Z" }),
  // 06:30 WIB on 2026-12-14 (still 2026-12-13 in UTC), before NOW
  ev(7, "Fun Football 14 Des", { tglEvent: "2026-12-13T23:30:00.000Z" }),
  ev(8, "Draft Lain", { status: "draft", jenis: "non_football", jenisKegiatan: "Rahasia Touring", tglEvent: "2026-12-01T00:00:00.000Z" }),
];
const PARTICIPANTS = [
  { eventId: 1, playerId: 1 },
  { eventId: 1, playerId: 2 },
  { eventId: 2, playerId: 3 },
  { eventId: 3, playerId: 1 },
  { eventId: 8, playerId: 4 },
  { eventId: 5, playerId: 4 },
];

// ---------------------------------------------------------------------------
// Minimal evaluator of the Prisma `where` used by the event list
// ---------------------------------------------------------------------------
/** PostgreSQL ILIKE '%' || pattern || '%' with the default backslash escape. */
function ilikeContains(text, pattern) {
  if (text === null || text === undefined) return false;
  let re = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const c = pattern[i];
    if (c === "\\") {
      i += 1;
      if (i >= pattern.length) throw new Error("LIKE pattern must not end with escape character");
      re += pattern[i].replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
    } else if (c === "%") re += "[\\s\\S]*";
    else if (c === "_") re += "[\\s\\S]";
    else re += c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  }
  return new RegExp(`^[\\s\\S]*${re}[\\s\\S]*$`, "iu").test(text);
}

function matchString(value, cond) {
  const keys = Object.keys(cond);
  if (keys.some((k) => !["contains", "mode"].includes(k))) throw new Error(`unknown string op ${keys}`);
  if (cond.mode !== "insensitive") throw new Error("expected insensitive");
  return ilikeContains(value, cond.contains);
}

function matchEvent(row, where) {
  for (const [key, cond] of Object.entries(where)) {
    let ok;
    switch (key) {
      case "AND":
        ok = cond.every((w) => matchEvent(row, w));
        break;
      case "OR":
        ok = cond.some((w) => matchEvent(row, w));
        break;
      case "NOT":
        ok = !matchEvent(row, cond);
        break;
      case "status":
      case "jenis":
        if (typeof cond !== "string") throw new Error(`unexpected ${key} op`);
        ok = row[key] === cond;
        break;
      case "judul":
      case "jenisKegiatan":
        ok = matchString(row[key], cond);
        break;
      case "tglEvent": {
        const t = new Date(row.tglEvent).getTime();
        const ks = Object.keys(cond);
        if (ks.some((k) => !["gte", "lt"].includes(k))) throw new Error(`unknown date op ${ks}`);
        ok = (!cond.gte || t >= cond.gte.getTime()) && (!cond.lt || t < cond.lt.getTime());
        break;
      }
      case "participants": {
        const nameCond = cond.some.player.nama;
        if (Object.keys(cond.some).length !== 1 || Object.keys(cond.some.player).length !== 1) {
          throw new Error("participants filter must only touch player.nama");
        }
        ok = PARTICIPANTS.filter((p) => p.eventId === row.id).some((p) =>
          matchString(PLAYERS.find((x) => x.id === p.playerId).nama, nameCond),
        );
        break;
      }
      default:
        throw new Error(`unexpected where key ${key}`);
    }
    if (!ok) return false;
  }
  return true;
}

function sortRows(rows, orderBy) {
  return [...rows].sort((a, b) => {
    for (const o of orderBy) {
      const [k, dir] = Object.entries(o)[0];
      const va = k === "tglEvent" ? new Date(a[k]).getTime() : a[k];
      const vb = k === "tglEvent" ? new Date(b[k]).getTime() : b[k];
      if (va !== vb) return (va < vb ? -1 : 1) * (dir === "asc" ? 1 : -1);
    }
    return 0;
  });
}

// ---------------------------------------------------------------------------
// Fake Prisma for server.js. Installed BEFORE any service is loaded.
// ---------------------------------------------------------------------------
const calls = [];
const overrides = {
  event: {
    findMany: async (args = {}) => {
      const rows = sortRows(EVENTS.filter((r) => matchEvent(r, args.where || {})), args.orderBy || []);
      return rows.slice(args.skip || 0, (args.skip || 0) + (args.take ?? rows.length)).map((r) => ({
        ...r,
        // Like the real include: only _count, no participant rows.
        _count: { participants: PARTICIPANTS.filter((p) => p.eventId === r.id).length, assignments: 0 },
      }));
    },
    count: async (args = {}) => EVENTS.filter((r) => matchEvent(r, args.where || {})).length,
  },
};

const BASE = { isActive: true, passwordHash: "x", mustChangePassword: false, tokenVersion: 0 };
const USERS = {
  admin: { id: 1, username: "admin_dummy", role: "admin", playerId: null, ...BASE },
  member: { id: 2, username: "member_dummy", role: "user", playerId: null, ...BASE },
  linkedMember: { id: 7, username: "member_terhubung", role: "user", playerId: 1, ...BASE },
  mustChange: { id: 8, username: "member_baru", role: "user", playerId: null, ...BASE, mustChangePassword: true },
};
overrides.user = {
  findUnique: async ({ where }) => {
    const u = Object.values(USERS).find((x) => x.id === where.id);
    return u ? { ...u } : null;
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
            calls.push({ model: name, method, args });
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
      if (prop.startsWith("$")) return async () => [];
      if (!target[prop]) target[prop] = makeModel(prop);
      return target[prop];
    },
  },
);
{
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
}

const eventService = require("../services/eventService.js");
const { toHttpError } = require("../services/errors.js");
const MSG = eventService.SEARCH_MSG;
const { buildEventListQuery, escapeLike } = eventService;

// ---------------------------------------------------------------------------
// Auth / app
// ---------------------------------------------------------------------------
const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-event-search-gaps";
const tokenOf = (key) => {
  const u = USERS[key];
  return jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: u.tokenVersion }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });
};

let app;
let savedSecret;
let savedNow;
beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
  expect(require("../services/database.js")).toBe(fakePrisma);
  expect(eventService.db).toBe(fakePrisma);
  savedNow = eventService.now;
  eventService.now = () => NOW;
});
afterAll(() => {
  eventService.now = savedNow;
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});
beforeEach(() => {
  calls.length = 0;
});

/** GET /api/events with a raw query string (not re-encoded by supertest). */
function list(tokenKey, rawQuery = "") {
  let req = request(app).get(`/api/events${rawQuery ? `?${rawQuery}` : ""}`);
  if (tokenKey) req = req.set("Authorization", `Bearer ${tokenOf(tokenKey)}`);
  return req;
}
const eventCalls = (method) => calls.filter((c) => c.model === "event" && c.method === method);
const lastWhere = () => eventCalls("findMany").at(-1).args[0].where;
const ids = (res) => res.body.events.map((e) => e.id);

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

// ===========================================================================
// Part 1: HTTP
// ===========================================================================
describe("HTTP: duplicate query parameters become arrays -> 400, never 500", () => {
  it.each([
    ["q=a&q=b", MSG.Q_INVALID],
    ["pemain=a&pemain=b", MSG.PEMAIN_INVALID],
    ["dari=2026-01-01&dari=2026-02-01", MSG.TANGGAL_INVALID],
    ["sampai=2026-01-01&sampai=2026-02-01", MSG.TANGGAL_INVALID],
    ["waktu=lalu&waktu=akan", MSG.WAKTU_INVALID],
    ["urut=terbaru&urut=terlama", MSG.URUT_INVALID],
    ["q=a&q=", MSG.Q_INVALID],
  ])("?%s -> 400 with the plan message, no query", async (qs, message) => {
    for (const who of ["admin", "member"]) {
      calls.length = 0;
      const res = await list(who, qs);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: message });
      expect(eventCalls("findMany")).toHaveLength(0);
      expect(eventCalls("count")).toHaveLength(0);
    }
  });

  it("?status=open&status=draft and ?jenis twice -> 400 (old params are safe too)", async () => {
    for (const qs of ["status=open&status=draft", "jenis=football&jenis=non_football"]) {
      const res = await list("member", qs);
      expect(res.status).toBe(400);
      expect(eventCalls("findMany")).toHaveLength(0);
    }
  });

  it("?limit twice (array) falls back to the default limit, not an error", async () => {
    const res = await list("admin", "limit=1&limit=2");
    expect(res.status).toBe(200);
    expect(res.body.pagination.limit).toBe(20);
  });
});

describe("HTTP: bracket and unknown parameters", () => {
  const BASELINE_MEMBER = { AND: [{ NOT: { status: "draft" } }] };

  it.each([
    "pemain[noHp]=080000000001",
    "pemain[nama]=Pemain",
    "q[]=x",
    "q[$ne]=x",
    "where[status]=draft",
    "AND=x&OR=y&NOT=z",
    "tglEvent=2026-01-01&judul=Draft&participants=x",
    "foo=bar&q2=Draft",
    "__proto__[status]=draft&constructor=x",
  ])("member ?%s -> ignored: 200 and the same where as no filter", async (qs) => {
    const res = await list("member", qs);
    expect(res.status).toBe(200);
    expect(lastWhere()).toEqual(BASELINE_MEMBER);
    expect(ids(res)).not.toContain(3);
    expect(ids(res)).not.toContain(8);
  });

  it("admin with only unknown params -> where {}", async () => {
    const res = await list("admin", "foo=1&pemain[noHp]=0800&q[]=x");
    expect(res.status).toBe(200);
    expect(lastWhere()).toEqual({});
  });
});

describe("HTTP: drafts never reach a member through any filter (R7)", () => {
  const DRAFT_PROBES = [
    "status=draft",
    "status=draft&q=Draft",
    "q=Draft",
    "q=Rahasia",
    "q=Rahasia%20Touring&jenis=non_football",
    "pemain=Pemain%201",
    "pemain=Pemain%201&status=draft",
    "pemain=PemainXTiga",
    "dari=2026-12-20&sampai=2026-12-20",
    "waktu=akan&status=draft",
    "q=%25",
    "q=_",
    "pemain=%25",
    "urut=terlama&limit=100",
    "offset=0&limit=100&q=a",
  ];

  it.each(DRAFT_PROBES)("member/linkedMember ?%s -> no draft event, total excludes drafts", async (qs) => {
    for (const who of ["member", "linkedMember"]) {
      const res = await list(who, qs);
      expect(res.status).toBe(200);
      expect(ids(res)).not.toContain(3);
      expect(ids(res)).not.toContain(8);
      for (const e of res.body.events) expect(e.status).not.toBe("draft");
      expect(res.body.pagination.total).toBe(res.body.events.length);
    }
  });

  it("the same probes DO find drafts for admin (the filter itself works)", async () => {
    expect(ids(await list("admin", "status=draft&q=Draft"))).toEqual([3, 8]);
    expect(ids(await list("admin", "pemain=Pemain%201"))).toEqual([3, 1]);
    expect(ids(await list("admin", "q=Rahasia"))).toEqual([3, 8]);
  });

  it("member ?pemain=Pemain 1: total is 1 (no hint that a draft with that player exists)", async () => {
    const res = await list("member", "pemain=Pemain%201");
    expect(ids(res)).toEqual([1]);
    expect(res.body.pagination.total).toBe(1);
  });
});

describe("HTTP: wildcards are literal end to end", () => {
  it("?q=100%25 matches only the title with a literal '100%'", async () => {
    expect(ids(await list("admin", "q=100%25"))).toEqual([4]);
  });

  it("?q=%25 (a lone %) matches only titles containing '%', not everything", async () => {
    expect(ids(await list("admin", "q=%25"))).toEqual([4]);
  });

  it("?q=Laga_ matches 'Laga_Spesial' but not 'LagaXSpesial'", async () => {
    expect(ids(await list("admin", "q=Laga_"))).toEqual([5]);
  });

  it("?q=_ matches only titles with an underscore", async () => {
    expect(ids(await list("admin", "q=_"))).toEqual([5]);
  });

  it("?pemain=Pemain_ matches 'Pemain_Tiga' only, not 'PemainXTiga' or 'Pemain 1'", async () => {
    expect(ids(await list("admin", "pemain=Pemain_"))).toEqual([2]);
  });

  it("?q=%5C (backslash) matches nothing here and does not break the pattern", async () => {
    const res = await list("admin", "q=%5C");
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([]);
  });

  it("q is case-insensitive and also matches jenisKegiatan", async () => {
    expect(ids(await list("admin", "q=touring%20MOTOR"))).toEqual([2]);
    expect(ids(await list("member", "q=FUN%20football"))).toEqual([7, 1]);
  });
});

describe("HTTP: pemain only searches names, never noHp", () => {
  it.each(["080000000001", "0800", "%2B62800"])("?pemain=%s -> no events, where has no noHp", async (qs) => {
    const res = await list("admin", `pemain=${qs}`);
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([]);
    expect(allKeys(lastWhere()).has("noHp")).toBe(false);
  });

  it("list rows are fetched with include {_count} only (no participants/player rows)", async () => {
    await list("member", "pemain=Pemain");
    const args = eventCalls("findMany").at(-1).args[0];
    expect(args.include).toEqual({ _count: { select: { participants: true, assignments: true } } });
    expect(args).not.toHaveProperty("select");
  });

  it("member response has no participants, noHp or admin-only event fields (R9)", async () => {
    const res = await list("linkedMember", "pemain=Pemain%201");
    expect(res.status).toBe(200);
    for (const e of res.body.events) {
      expect(e).not.toHaveProperty("participants");
      expect(e).not.toHaveProperty("assignments");
      expect(Object.keys(e._count).sort()).toEqual(["assignments", "participants"]);
    }
    const keys = allKeys(res.body);
    for (const k of ["player", "nama", "noHp","kehadiranDikonfirmasiOleh", "sudahBayar", "catatan", "potUntukEvent"]) {
      expect(keys.has(k), `member list contains ${k}`).toBe(false);
    }
    expect(JSON.stringify(res.body)).not.toContain("08000000000");
  });

  it("admin still gets kehadiranDikonfirmasiOleh (unchanged)", async () => {
    const res = await list("admin", "pemain=Pemain%201&status=completed");
    expect(res.body.events[0]).toHaveProperty("kehadiranDikonfirmasiOleh", 1);
  });
});

describe("HTTP: text edge cases", () => {
  it("?q=a%00b (NUL) -> 400 Q_INVALID; ?pemain=%00 -> 400 PEMAIN_INVALID", async () => {
    expect((await list("admin", "q=a%00b")).body).toEqual({ error: MSG.Q_INVALID });
    expect((await list("admin", "pemain=%00")).body).toEqual({ error: MSG.PEMAIN_INVALID });
    expect(eventCalls("findMany")).toHaveLength(0);
  });

  it("malformed percent-encoding does not crash (no 500)", async () => {
    for (const qs of ["q=%E0%A4%A", "q=%", "q=%ZZ", "pemain=%C3"]) {
      const res = await list("admin", qs);
      expect([200, 400]).toContain(res.status);
    }
  });

  it("'+' and %20 both decode to a space and are trimmed", async () => {
    await list("admin", "q=++Fun+Football++");
    expect(lastWhere().AND[0].OR[0].judul.contains).toBe("Fun Football");
  });

  it("q of 100 '%' (200 chars after escaping) is accepted", async () => {
    const res = await list("admin", `q=${"%25".repeat(100)}`);
    expect(res.status).toBe(200);
    expect(lastWhere().AND[0].OR[0].judul.contains).toHaveLength(200);
  });

  it("q of 101 characters over HTTP -> 400", async () => {
    expect((await list("admin", `q=${"a".repeat(101)}`)).status).toBe(400);
  });

  it("empty values are ignored: ?q=&pemain=&dari=&sampai=&waktu=&urut=", async () => {
    const res = await list("admin", "q=&pemain=&dari=&sampai=&waktu=&urut=&status=&jenis=");
    expect(res.status).toBe(200);
    expect(lastWhere()).toEqual({});
  });
});

describe("HTTP: dates, waktu, sorting and pagination with filters", () => {
  it("dari=sampai=2026-12-14 includes an event at 06:30 WIB (2026-12-13 UTC)", async () => {
    expect(ids(await list("member", "dari=2026-12-14&sampai=2026-12-14"))).toEqual([7]);
  });

  it("sampai=2026-12-13 excludes that event; dari=2026-12-14 alone includes it", async () => {
    expect(ids(await list("admin", "sampai=2026-12-13"))).not.toContain(7);
    expect(ids(await list("admin", "dari=2026-12-14&waktu=lalu"))).toEqual([7]);
  });

  it("dates with surrounding spaces are accepted", async () => {
    const res = await list("admin", "dari=%202026-12-14%20&sampai=+2026-12-14+");
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([7]);
  });

  it("waktu + range are both applied (AND), e.g. akan + range in the past -> empty", async () => {
    const res = await list("admin", "waktu=akan&dari=2026-01-01&sampai=2026-11-30");
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([]);
    expect(res.body.pagination.total).toBe(0);
    const tglConds = lastWhere().AND.filter((c) => c.tglEvent);
    expect(tglConds).toHaveLength(2);
  });

  it("waktu=lalu for member: past non-draft events only, newest first", async () => {
    expect(ids(await list("member", "waktu=lalu"))).toEqual([7, 1, 2, 5, 6]);
  });

  it("urut=terlama + limit/offset pages through the filtered set; total = filtered count", async () => {
    const p1 = await list("member", "waktu=lalu&urut=terlama&limit=2&offset=0");
    const p2 = await list("member", "waktu=lalu&urut=terlama&limit=2&offset=2");
    const p3 = await list("member", "waktu=lalu&urut=terlama&limit=2&offset=4");
    expect([...ids(p1), ...ids(p2), ...ids(p3)]).toEqual([6, 5, 2, 1, 7]);
    for (const p of [p1, p2, p3]) expect(p.body.pagination).toMatchObject({ total: 5, limit: 2 });
    expect(p3.body.pagination.offset).toBe(4);
  });

  it("limit out of range is clamped while filters still apply", async () => {
    const big = await list("member", "q=Fun&limit=1000");
    expect(big.body.pagination.limit).toBe(100);
    expect(ids(big)).toEqual([7, 1]);
    const zero = await list("member", "q=Fun&limit=0&offset=-5");
    expect(zero.body.pagination).toEqual({ total: 2, limit: 1, offset: 0 });
    expect(ids(zero)).toEqual([7]);
  });

  it("offset beyond the filtered total -> empty page, total unchanged", async () => {
    const res = await list("member", "q=Fun&offset=50");
    expect(res.body).toEqual({ events: [], pagination: { total: 2, limit: 20, offset: 50 } });
  });

  it("invalid date over HTTP -> 400, even when other params are fine", async () => {
    for (const qs of ["dari=2026-1-5", "sampai=2026-12-14T00:00", "dari=2026-12-15&sampai=2026-12-14&q=Fun"]) {
      const res = await list("member", qs);
      expect(res.status).toBe(400);
      expect(eventCalls("findMany")).toHaveLength(0);
    }
  });
});

describe("HTTP: access", () => {
  it("no token -> 401 even with search params, no event query", async () => {
    const res = await list(null, "q=Fun&pemain=Pemain");
    expect(res.status).toBe(401);
    expect(eventCalls("findMany")).toHaveLength(0);
  });

  it("mustChangePassword member -> 403 even with search params", async () => {
    const res = await list("mustChange", "q=Fun");
    expect(res.status).toBe(403);
    expect(eventCalls("findMany")).toHaveLength(0);
  });

  it("validation errors are 'expected' (not logged as server errors)", async () => {
    let err;
    try {
      buildEventListQuery({ q: ["a"] }, null, NOW);
    } catch (e) {
      err = e;
    }
    expect(toHttpError(err)).toEqual({ status: 400, message: MSG.Q_INVALID, expected: true });
  });
});

// ===========================================================================
// Part 2: pure
// ===========================================================================
const ADMIN = { id: 1, role: "admin" };
const MEMBER = { id: 2, role: "user" };
const build = (opts, viewer = ADMIN) => buildEventListQuery(opts, viewer, NOW);
const expect400 = (opts, message, viewer = ADMIN) => {
  expect(() => build(opts, viewer)).toThrow(expect.objectContaining({ status: 400, message }));
};

describe("escapeLike edge cases", () => {
  it.each([
    ["\\\\", "\\\\\\\\"],
    ["\\%", "\\\\\\%"],
    ["\\_", "\\\\\\_"],
    ["%%__", "\\%\\%\\_\\_"],
    ["a\\%b_c\\", "a\\\\\\%b\\_c\\\\"],
    ["", ""],
  ])("escapeLike(%j) -> %j", (input, expected) => {
    expect(escapeLike(input)).toBe(expected);
  });

  it.each(["Lapangan Café", "\u{1F600} gol \u{1F3C6}", "é", "你好", "Ä Ö Ü", "​", "[a-z]*.?+()|^$"])(
    "%j has no wildcards -> unchanged (regex specials too)",
    (input) => {
      expect(escapeLike(input)).toBe(input);
    },
  );

  it("an escaped text matches itself literally and nothing looser (ILIKE model)", () => {
    const samples = ["100%", "a_b", "x\\y", "\\%_", "%", "_", "\\", "50%_off\\", "Pemain \u{1F600}"];
    for (const s of samples) {
      const p = escapeLike(s);
      expect(ilikeContains(`pre ${s} post`, p), s).toBe(true);
      expect(ilikeContains(s.toUpperCase(), p), s).toBe(true);
      // Replace every wildcard char by another char: must no longer match.
      const mutated = s.replace(/[%_\\]/g, "Z");
      if (mutated !== s) expect(ilikeContains(mutated, p), s).toBe(false);
    }
  });

  it("the escaped pattern never ends with a lone escape character", () => {
    for (const s of ["\\", "a\\", "\\\\\\", "%\\"]) {
      expect(() => ilikeContains("x", escapeLike(s))).not.toThrow();
    }
  });
});

describe("text length and blanks (R1, R2)", () => {
  it("pemain of 60 '%' or '_' is accepted (limit checked before escaping)", () => {
    const where = build({ pemain: "_".repeat(60) });
    expect(where.where.AND[0].participants.some.player.nama.contains).toBe("\\_".repeat(60));
    expect(() => build({ pemain: "%".repeat(60) })).not.toThrow();
  });

  it("q of 100 backslashes is accepted", () => {
    expect(build({ q: "\\".repeat(100) }).where.AND[0].OR[0].judul.contains).toHaveLength(200);
  });

  it("length counts code points: 50 x 'e+combining accent' (100 code points) ok, 51 -> 400", () => {
    expect(() => build({ q: "é".repeat(50) })).not.toThrow();
    expect400({ q: "é".repeat(51) }, MSG.Q_INVALID);
  });

  it("pemain of 60 emoji ok, 61 emoji -> 400", () => {
    expect(() => build({ pemain: "\u{1F600}".repeat(60) })).not.toThrow();
    expect400({ pemain: "\u{1F600}".repeat(61) }, MSG.PEMAIN_INVALID);
  });

  it("anything a browser maxLength=100 allows (<= 100 UTF-16 units) is accepted", () => {
    for (const s of ["\u{1F600}".repeat(50), `${"a".repeat(98)}\u{1F600}`, "é".repeat(100)]) {
      expect(s.length).toBeLessThanOrEqual(100);
      expect(() => build({ q: s })).not.toThrow();
    }
  });

  it("NUL is rejected for pemain too, also at the edge (trim does not remove NUL)", () => {
    expect400({ pemain: "Pemain\u0000" }, MSG.PEMAIN_INVALID);
    expect400({ q: "\u0000" }, MSG.Q_INVALID);
    expect400({ q: " \u0000 " }, MSG.Q_INVALID);
  });

  it("Unicode whitespace only (NBSP, BOM, ideographic space) is blank -> ignored", () => {
    expect(build({ q: " ﻿　", pemain: " " }).where).toEqual({});
  });

  it("q/pemain null -> ignored", () => {
    expect(build({ q: null, pemain: null }).where).toEqual({});
  });

  it("q is trimmed but inner spacing is kept", () => {
    expect(build({ q: "  Fun   Football  " }).where.AND[0].OR[0].judul.contains).toBe("Fun   Football");
  });
});

describe("dates (R3)", () => {
  it.each([
    "2026-1-5",
    "2026-01-5",
    "26-01-05",
    "2026-12-14T00:00",
    "2026-12-14 00:00",
    "2026/12/14",
    "+02026-01-01",
    "２０２６-01-01",
    "2026-12-14x",
    "x2026-12-14",
    "2026-12-14́",
  ])("dari %j -> 400", (dari) => {
    expect400({ dari }, MSG.TANGGAL_INVALID);
    expect400({ sampai: dari }, MSG.TANGGAL_INVALID);
  });

  it.each([
    ["number", 20260101],
    ["Date object", new Date("2026-01-01T00:00:00Z")],
    ["boolean", true],
    ["object", { y: 2026 }],
  ])("non-string %s -> 400", (_l, value) => {
    expect400({ dari: value }, MSG.TANGGAL_INVALID);
    expect400({ sampai: value }, MSG.TANGGAL_INVALID);
  });

  it("null dari/sampai -> ignored", () => {
    expect(build({ dari: null, sampai: null }).where).toEqual({});
  });

  it("trailing newline / tab is trimmed and accepted", () => {
    expect(build({ dari: "2026-12-14\n" }).where).toEqual({
      AND: [{ tglEvent: { gte: new Date("2026-12-13T17:00:00.000Z") } }],
    });
    expect(() => build({ sampai: "\t2026-12-14" })).not.toThrow();
  });

  it("dari one day before sampai is fine; WIB days are exactly 24h apart", () => {
    const { where } = build({ dari: "2026-12-13", sampai: "2026-12-14" });
    const r = where.AND[0].tglEvent;
    expect(r.lt.getTime() - r.gte.getTime()).toBe(2 * 24 * 3600 * 1000);
  });

  it("dari > sampai across a year boundary -> 400", () => {
    expect400({ dari: "2027-01-01", sampai: "2026-12-31" }, MSG.RENTANG_INVALID);
  });

  it("dari/sampai produce a single tglEvent condition (not two)", () => {
    const { where } = build({ dari: "2026-01-01", sampai: "2026-01-31" });
    expect(where.AND).toHaveLength(1);
  });

  it("returned Date objects are fresh (mutating one does not affect the next call)", () => {
    const a = build({ dari: "2026-01-01" }).where.AND[0].tglEvent.gte;
    a.setFullYear(1999);
    expect(build({ dari: "2026-01-01" }).where.AND[0].tglEvent.gte).toEqual(new Date("2025-12-31T17:00:00.000Z"));
  });

  // Prisma 5.22 sends a DateTime as Date#toISOString(). For sampai=9999-12-31
  // the bound would be 10000-01-01 ("+010000-01-01T..."), and for
  // dari=0000-01-01 it would be "-000001-12-31T17:00Z": not 4-digit RFC 3339.
  // Years are therefore limited to 1900-2999.
  it.each([
    ["dari", "0000-01-01"],
    ["sampai", "9999-12-31"],
    ["dari", "1899-12-31"],
    ["sampai", "3000-01-01"]
  ])("%s=%s (year out of range) -> 400", (key, value) => {
    expect400({ [key]: value }, MSG.TANGGAL_INVALID);
    expect400({ [key]: value }, MSG.TANGGAL_INVALID, MEMBER);
  });

  it("boundary years 1900 and 2999 map to RFC 3339 bounds with a 4-digit year", () => {
    const rfc3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    const s = build({ sampai: "2999-12-31" }).where.AND[0].tglEvent.lt.toISOString();
    const d = build({ dari: "1900-01-01" }).where.AND[0].tglEvent.gte.toISOString();
    expect(s).toMatch(rfc3339);
    expect(d).toMatch(rfc3339);
  });
});

describe("waktu and urut (R4, R5)", () => {
  it.each([" lalu", "lalu ", "Akan", "past", "1", "true"])("waktu %j -> 400 (enum is not trimmed)", (waktu) => {
    expect400({ waktu }, MSG.WAKTU_INVALID);
  });

  it.each([" terbaru", "TERLAMA", "asc", "desc", "terbaru,terlama"])("urut %j -> 400", (urut) => {
    expect400({ urut }, MSG.URUT_INVALID);
  });

  it("waktu/urut whitespace-only is NOT blank (unlike q) -> 400", () => {
    expect400({ waktu: "  " }, MSG.WAKTU_INVALID);
    expect400({ urut: " " }, MSG.URUT_INVALID);
  });

  it.each([
    ["number", 1],
    ["object", { a: 1 }],
    ["boolean", false],
  ])("waktu/urut %s -> 400", (_l, v) => {
    expect400({ waktu: v }, MSG.WAKTU_INVALID);
    expect400({ urut: v }, MSG.URUT_INVALID);
  });

  it("waktu/urut null -> ignored / default", () => {
    const r = build({ waktu: null, urut: null });
    expect(r.where).toEqual({});
    expect(r.orderBy).toEqual([{ tglEvent: "desc" }, { id: "desc" }]);
  });

  it("waktu=lalu and waktu bound use exactly the passed now (same instant)", () => {
    const { where } = build({ waktu: "lalu" });
    expect(where.AND[0].tglEvent.lt.getTime()).toBe(NOW.getTime());
  });

  it("urut does not change the where", () => {
    expect(build({ q: "x", urut: "terlama" }).where).toEqual(build({ q: "x" }).where);
  });
});

describe("validation order and viewers", () => {
  it("the first invalid parameter wins: status before q before dates before waktu before urut", () => {
    expect(() => build({ status: "x", q: ["a"] })).toThrow(/status must be one of/);
    expect400({ q: ["a"], pemain: ["b"] }, MSG.Q_INVALID);
    expect400({ pemain: ["b"], dari: "x" }, MSG.PEMAIN_INVALID);
    expect400({ dari: "x", waktu: "x" }, MSG.TANGGAL_INVALID);
    expect400({ waktu: "x", urut: "x" }, MSG.WAKTU_INVALID);
  });

  it("does not mutate the options object", () => {
    const opts = Object.freeze({ q: " a ", pemain: " b ", dari: "2026-01-01", waktu: "lalu" });
    expect(() => build(opts)).not.toThrow();
    expect(opts.q).toBe(" a ");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["string", "q=Draft"],
    ["array", ["status", "draft"]],
    ["number", 5],
  ])("options %s -> treated as no filter (member still gets NOT draft)", (_l, opts) => {
    expect(buildEventListQuery(opts, MEMBER, NOW).where).toEqual({ AND: [{ NOT: { status: "draft" } }] });
  });

  it.each([
    ["role ADMIN (wrong case)", { id: 1, role: "ADMIN" }],
    ["role 'admin ' (space)", { id: 1, role: "admin " }],
    ["role array", { id: 1, role: ["admin"] }],
    ["string 'admin'", "admin"],
    ["isAdmin flag only", { id: 1, isAdmin: true, role: "user" }],
    ["empty object", {}],
  ])("viewer %s is not admin -> NOT draft required", (_l, viewer) => {
    const { where } = buildEventListQuery({ status: "draft" }, viewer, NOW);
    expect(where.AND).toContainEqual({ NOT: { status: "draft" } });
  });

  it("getAllEvents(null options) works and keeps defaults", async () => {
    const saved = eventService.db;
    const findMany = vi.fn(async () => []);
    const count = vi.fn(async () => 0);
    eventService.db = { event: { findMany, count } };
    try {
      const r = await eventService.getAllEvents(null, MEMBER);
      expect(r.pagination).toEqual({ total: 0, limit: 20, offset: 0 });
      expect(findMany.mock.calls[0][0].where).toEqual({ AND: [{ NOT: { status: "draft" } }] });
    } finally {
      eventService.db = saved;
    }
  });
});

describe("where shape invariants over random combinations (R7, R8)", () => {
  // Deterministic PRNG (mulberry32) so failures are reproducible.
  function rng(seed) {
    let a = seed;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const CHOICES = {
    status: [undefined, "", "draft", "open", "closed", "completed"],
    jenis: [undefined, "", "football", "non_football"],
    q: [undefined, "", "  ", "Draft", "%", "_", "a\\b", "OR"],
    pemain: [undefined, "", "Pemain 1", "%", "noHp"],
    dari: [undefined, "", "2026-01-01", "2026-12-14"],
    sampai: [undefined, "", "2026-12-14", "2026-12-31"],
    waktu: [undefined, "", "lalu", "akan"],
    urut: [undefined, "", "terbaru", "terlama"],
  };

  it("500 random valid combos: only AND at top level, member always has NOT draft, admin never", () => {
    const rand = rng(20261214);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    for (let i = 0; i < 500; i += 1) {
      const opts = {};
      for (const [k, vals] of Object.entries(CHOICES)) {
        const v = pick(vals);
        if (v !== undefined) opts[k] = v;
      }
      for (const viewer of [ADMIN, MEMBER, null]) {
        const { where } = buildEventListQuery(opts, viewer, NOW);
        const top = Object.keys(where);
        expect(top.every((k) => k === "AND"), JSON.stringify(opts)).toBe(true);
        const and = where.AND || [];
        for (const c of and) expect(Object.keys(c)).toHaveLength(1);
        const nots = and.filter((c) => c.NOT);
        if (viewer === ADMIN) {
          expect(nots, JSON.stringify(opts)).toHaveLength(0);
        } else {
          expect(nots, JSON.stringify(opts)).toEqual([{ NOT: { status: "draft" } }]);
          // A draft row can never satisfy the where.
          expect(matchEvent({ ...EVENTS[2] }, where), JSON.stringify(opts)).toBe(false);
          expect(matchEvent({ ...EVENTS[7] }, where), JSON.stringify(opts)).toBe(false);
        }
        expect(allKeys(where).has("noHp")).toBe(false);
        // OR only appears as the q condition on judul/jenisKegiatan.
        for (const c of and.filter((x) => x.OR)) {
          expect(c.OR.map((o) => Object.keys(o)[0])).toEqual(["judul", "jenisKegiatan"]);
        }
      }
    }
  });
});
