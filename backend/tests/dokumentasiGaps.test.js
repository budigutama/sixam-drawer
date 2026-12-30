/**
 * Dokumentasi T3 (penguji): gap tests for event documentation links that are
 * not covered by dokumentasiService.test.js, dokumentasiDb.test.js or the
 * dokumentasi block of accessControl.test.js.
 *
 * Part 1 drives the service directly with a fake Prisma that MODELS the
 * event row lock (SELECT ... FOR UPDATE): concurrent transactions on the same
 * event run one after the other, and every fake call yields to the event loop
 * so that an unlocked check-then-write would interleave.
 * Part 2 loads server.js with a stateful fake Prisma in require.cache (same
 * technique as accessControl.test.js / pertandinganGaps.test.js) for HTTP
 * bodies, URLs, IDOR, odd ids, privacy, mustChangePassword, Prisma error
 * mapping and K6 (old endpoints never touch dokumentasi_event).
 * No database, no network. All data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// Fake Prisma for server.js (Part 2). Installed BEFORE any service is loaded.
// Every model call is logged as { model, method, args }.
// ---------------------------------------------------------------------------
const httpLog = [];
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
            httpLog.push({ model: name, method, args });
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
const httpRaw = vi.fn(async (strings, ...values) => {
  httpLog.push({ model: "$raw", method: "raw", args: [Array.isArray(strings) ? strings.join("?") : String(strings), values] });
  return [];
});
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
      if (["$queryRaw", "$executeRaw", "$queryRawUnsafe", "$executeRawUnsafe"].includes(prop)) return httpRaw;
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

const dokumentasiService = require("../services/dokumentasiService.js");
const { GENERIC_SERVER_ERROR, GENERIC_BUSY, GENERIC_INVALID_INPUT } = require("../services/errors.js");
const { MSG, MAKS_LINK, tambahDokumentasi, ubahDokumentasi, hapusDokumentasi } = dokumentasiService;

const ADMIN = { id: 1, role: "admin", playerId: null };

async function galat(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error("expected a rejection");
}

function prismaError(code, message = `prisma ${code}`) {
  const e = new Error(message);
  e.code = code;
  return e;
}

// ===========================================================================
// PART 1: concurrency with a fake that models the event row lock
// ===========================================================================
const tick = () => new Promise((r) => setImmediate(r));

/**
 * @param {object} o
 * @param {boolean} o.withLock  false = $queryRaw does not block (control)
 * @param {boolean} o.unique    true = create/update enforce UNIQUE(eventId,url) with P2002
 */
function makeLockedDb({ docs = [], withLock = true, unique = true } = {}) {
  const state = { docs: docs.map((d) => ({ ...d })), nextId: 100, order: [] };
  const events = new Map([
    [1, { id: 1, judul: "Event Dummy", jenis: "football", status: "closed" }],
    [2, { id: 2, judul: "Event Dua", jenis: "non_football", status: "open" }],
  ]);
  const tails = new Map(); // eventId -> promise that resolves when the last holder releases
  const cocok = (d, w = {}) =>
    (w.eventId === undefined || d.eventId === w.eventId) &&
    (w.url === undefined || d.url === w.url) &&
    !(w.NOT && d.id === w.NOT.id);
  const cekUnik = (row) => {
    if (unique && state.docs.some((d) => d !== row && d.eventId === row.eventId && d.url === row.url)) {
      throw prismaError("P2002", "Unique constraint failed on the fields: (`event_id`,`url`)");
    }
  };
  const model = {
    findMany: async ({ where: w }) => {
      await tick();
      return state.docs.filter((d) => cocok(d, w)).map((d) => ({ ...d }));
    },
    findUnique: async ({ where: w }) => {
      await tick();
      const d = state.docs.find((x) => x.id === w.id);
      return d ? { ...d } : null;
    },
    findFirst: async ({ where: w }) => {
      await tick();
      const d = state.docs.find((x) => cocok(x, w));
      return d ? { id: d.id } : null;
    },
    count: async ({ where: w }) => {
      await tick();
      return state.docs.filter((d) => cocok(d, w)).length;
    },
    aggregate: async ({ where: w }) => {
      await tick();
      const rows = state.docs.filter((d) => cocok(d, w));
      return { _max: { urutan: rows.length ? Math.max(...rows.map((d) => d.urutan)) : null } };
    },
    create: async ({ data }) => {
      await tick();
      const row = { id: state.nextId++, createdAt: new Date(0), updatedAt: new Date(0), ...data };
      cekUnik(row);
      state.docs.push(row);
      return { ...row };
    },
    update: async ({ where: w, data }) => {
      await tick();
      const d = state.docs.find((x) => x.id === w.id);
      if (!d) throw prismaError("P2025");
      if (unique && data.url !== undefined && state.docs.some((x) => x !== d && x.eventId === d.eventId && x.url === data.url)) {
        throw prismaError("P2002");
      }
      Object.assign(d, data);
      return { ...d };
    },
    delete: async ({ where: w }) => {
      await tick();
      const i = state.docs.findIndex((x) => x.id === w.id);
      if (i < 0) throw prismaError("P2025");
      return state.docs.splice(i, 1)[0];
    },
  };

  const prisma = {
    dokumentasiEvent: model,
    event: { findUnique: async ({ where: w }) => (events.has(w.id) ? { ...events.get(w.id) } : null) },
    $transaction: async (fn) => {
      let release = null;
      const tx = {
        dokumentasiEvent: model,
        event: prisma.event,
        $queryRaw: async (_strings, eventId) => {
          if (withLock) {
            const prev = tails.get(eventId) || Promise.resolve();
            let rel;
            const mine = new Promise((r) => {
              rel = r;
            });
            tails.set(eventId, prev.then(() => mine));
            await prev;
            release = rel;
          }
          await tick();
          return [{ id: eventId }];
        },
      };
      try {
        return await fn(tx);
      } finally {
        if (release) release();
      }
    },
  };
  return { prisma, state };
}

const linkN = (n, eventId = 1) => ({
  id: n,
  eventId,
  url: `https://photos.example.com/album/${n}`,
  judul: `Album ${n}`,
  jenis: "foto",
  urutan: n,
  dibuatOleh: 1,
});
const sembilanBelas = () => Array.from({ length: MAKS_LINK - 1 }, (_, i) => linkN(i + 1));

describe("race: concurrent POSTs with the event lock modelled", () => {
  it(`${MAKS_LINK - 1} links + two concurrent POSTs -> exactly one 201, one 409 LIMIT_REACHED`, async () => {
    const { prisma, state } = makeLockedDb({ docs: sembilanBelas() });
    const hasil = await Promise.allSettled([
      tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/x" }, { prisma }),
      tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/y" }, { prisma }),
    ]);
    const ok = hasil.filter((h) => h.status === "fulfilled");
    const gagal = hasil.filter((h) => h.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(gagal).toHaveLength(1);
    expect(gagal[0].reason.status).toBe(409);
    expect(gagal[0].reason.message).toBe(MSG.LIMIT_REACHED);
    expect(state.docs.filter((d) => d.eventId === 1)).toHaveLength(MAKS_LINK);
    expect(ok[0].value).toHaveLength(MAKS_LINK);
  });

  it(`${MAKS_LINK - 1} links + five concurrent POSTs -> one success, four 409, never more than ${MAKS_LINK}`, async () => {
    const { prisma, state } = makeLockedDb({ docs: sembilanBelas() });
    const hasil = await Promise.allSettled(
      [1, 2, 3, 4, 5].map((i) => tambahDokumentasi(ADMIN, "1", { url: `https://c.example.com/${i}` }, { prisma })),
    );
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    expect(hasil.filter((h) => h.status === "rejected").every((h) => h.reason.status === 409)).toBe(true);
    expect(state.docs).toHaveLength(MAKS_LINK);
    // urutan stays unique and consecutive
    expect(state.docs.map((d) => d.urutan).sort((a, b) => a - b)).toEqual(Array.from({ length: MAKS_LINK }, (_, i) => i + 1));
  });

  it("control: the same race WITHOUT the lock would exceed the limit (proves the fake interleaves)", async () => {
    const { prisma, state } = makeLockedDb({ docs: sembilanBelas(), withLock: false });
    const hasil = await Promise.allSettled([
      tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/x" }, { prisma }),
      tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/y" }, { prisma }),
    ]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(2);
    expect(state.docs).toHaveLength(MAKS_LINK + 1);
  });

  it("concurrent POSTs on DIFFERENT events do not block each other's limit", async () => {
    const docs = [...sembilanBelas(), ...Array.from({ length: MAKS_LINK - 1 }, (_, i) => linkN(200 + i, 2))];
    const { prisma, state } = makeLockedDb({ docs });
    const hasil = await Promise.allSettled([
      tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/x" }, { prisma }),
      tambahDokumentasi(ADMIN, "2", { url: "https://a.example.com/x" }, { prisma }),
    ]);
    expect(hasil.every((h) => h.status === "fulfilled")).toBe(true);
    expect(state.docs.filter((d) => d.eventId === 1)).toHaveLength(MAKS_LINK);
    expect(state.docs.filter((d) => d.eventId === 2)).toHaveLength(MAKS_LINK);
  });

  it("two concurrent POSTs of the same URL (different spelling) -> one 201, one 409 DUPLICATE_URL", async () => {
    const { prisma, state } = makeLockedDb({ unique: false });
    const hasil = await Promise.allSettled([
      tambahDokumentasi(ADMIN, "1", { url: "https://Photos.Example.com" }, { prisma }),
      tambahDokumentasi(ADMIN, "1", { url: "https://photos.example.com:443/" }, { prisma }),
    ]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    const gagal = hasil.find((h) => h.status === "rejected");
    expect(gagal.reason.status).toBe(409);
    expect(gagal.reason.message).toBe(MSG.DUPLICATE_URL);
    expect(state.docs).toHaveLength(1);
  });

  it("same-URL race without the lock is still caught by UNIQUE (P2002 -> 409)", async () => {
    const { prisma, state } = makeLockedDb({ withLock: false, unique: true });
    const hasil = await Promise.allSettled([
      tambahDokumentasi(ADMIN, "1", { url: "https://photos.example.com/" }, { prisma }),
      tambahDokumentasi(ADMIN, "1", { url: "https://photos.example.com/" }, { prisma }),
    ]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    expect(hasil.find((h) => h.status === "rejected").reason.message).toBe(MSG.DUPLICATE_URL);
    expect(state.docs).toHaveLength(1);
  });

  it("PUT url racing a POST of the same url -> exactly one wins, the other 409", async () => {
    const { prisma, state } = makeLockedDb({ docs: [linkN(1)], unique: false });
    const hasil = await Promise.allSettled([
      ubahDokumentasi(ADMIN, "1", "1", { url: "https://d.example.com/sama" }, { prisma }),
      tambahDokumentasi(ADMIN, "1", { url: "https://d.example.com/sama" }, { prisma }),
    ]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    expect(hasil.find((h) => h.status === "rejected").reason.status).toBe(409);
    expect(state.docs.filter((d) => d.url === "https://d.example.com/sama")).toHaveLength(1);
  });

  it("DELETE racing a PUT of the same link -> PUT gets 404, nothing resurrected", async () => {
    const { prisma, state } = makeLockedDb({ docs: [linkN(1), linkN(2)] });
    const [del, put] = await Promise.allSettled([
      hapusDokumentasi(ADMIN, "1", "1", { prisma }),
      ubahDokumentasi(ADMIN, "1", "1", { judul: "Baru" }, { prisma }),
    ]);
    expect(del.status).toBe("fulfilled");
    expect(put.status).toBe("rejected");
    expect(put.reason.status).toBe(404);
    expect(put.reason.message).toBe(MSG.DOC_NOT_FOUND);
    expect(state.docs.map((d) => d.id)).toEqual([2]);
  });

  it("delete at the limit frees one slot: DELETE + POST concurrently at 20 -> both succeed in lock order", async () => {
    const docs = Array.from({ length: MAKS_LINK }, (_, i) => linkN(i + 1));
    const { prisma, state } = makeLockedDb({ docs });
    const [del, post] = await Promise.allSettled([
      hapusDokumentasi(ADMIN, "1", "1", { prisma }),
      tambahDokumentasi(ADMIN, "1", { url: "https://e.example.com/baru" }, { prisma }),
    ]);
    expect(del.status).toBe("fulfilled");
    expect(post.status).toBe("fulfilled");
    expect(state.docs).toHaveLength(MAKS_LINK);
  });
});

describe("service: inherited / prototype properties are not body fields", () => {
  it("PUT ignores fields that only exist on the prototype -> 400 BODY_EMPTY", async () => {
    const { prisma } = makeLockedDb({ docs: [linkN(1)] });
    const body = Object.create({ url: "https://evil.example.com/", judul: "X", urutan: 1 });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "1", body, { prisma }));
    expect(err.status).toBe(400);
    expect(err.message).toBe(MSG.BODY_EMPTY);
  });

  it("PUT with an own hasOwnProperty field still works (no TypeError)", async () => {
    const { prisma, state } = makeLockedDb({ docs: [linkN(1)] });
    await ubahDokumentasi(ADMIN, "1", "1", { hasOwnProperty: 1, judul: "Aman" }, { prisma });
    expect(state.docs[0].judul).toBe("Aman");
  });

  it("POST with a null-prototype body is accepted", async () => {
    const { prisma, state } = makeLockedDb();
    const body = Object.assign(Object.create(null), { url: "https://a.example.com/np" });
    await tambahDokumentasi(ADMIN, "1", body, { prisma });
    expect(state.docs).toHaveLength(1);
  });
});

// ===========================================================================
// PART 2: HTTP (server.js) with the fake Prisma from the top of this file
// ===========================================================================
const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-dokumentasi-gaps";
const BASE = { isActive: true, passwordHash: "x", mustChangePassword: false, tokenVersion: 0 };
const USERS = {
  admin: { id: 1, username: "admin_dummy", role: "admin", playerId: null, ...BASE },
  member: { id: 2, username: "member_dummy", role: "user", playerId: null, ...BASE },
  linkedMember: { id: 7, username: "member_terhubung", role: "user", playerId: 1, ...BASE },
  linkedAdmin: { id: 9, username: "admin_terhubung", role: "admin", playerId: 3, ...BASE },
  mustChangeMember: { id: 10, username: "member_wajibganti", role: "user", playerId: 1, ...BASE, mustChangePassword: true },
  mustChangeAdmin: { id: 11, username: "admin_wajibganti", role: "admin", playerId: null, ...BASE, mustChangePassword: true },
};
const tokenOf = (key) => {
  const u = USERS[key];
  return jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: u.tokenVersion }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });
};

const PLAYERS = [1, 2, 3].map((id) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `08000000000${id}`,
  posisiDefault: "GK",
  skillPot: 1,
  isActive: true,
  tglBergabung: new Date("2026-01-01T00:00:00Z"),
}));

const PAST = "2026-01-01T00:00:00.000Z";
const H = { events: new Map(), docs: [], nextId: 500, fail: {} };
// The event's updatedAt; PUT /api/events/:id sends it back as updatedAtAwal.
const EVENT_UPDATED_AT = "2025-12-01T00:00:00.123Z";
const baseEvent = (over = {}) => ({
  updatedAt: EVENT_UPDATED_AT,
  id: 1,
  judul: "Event Dummy",
  jenis: "football",
  status: "closed",
  formasi: "2-2-1",
  jumlahTim: 2,
  tglEvent: PAST,
  batasDaftar: null,
  nilaiPoin: 10,
  kehadiranDikonfirmasiPada: null,
  ...over,
});
const docRow = (over = {}) => ({
  id: 1,
  eventId: 1,
  url: "https://photos.example.com/album/1",
  judul: "Album Dummy",
  jenis: "foto",
  urutan: 1,
  dibuatOleh: 1,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
  ...over,
});
const cocokDoc = (d, w = {}) =>
  (w.eventId === undefined || d.eventId === w.eventId) && (w.url === undefined || d.url === w.url) && !(w.NOT && d.id === w.NOT.id);
const failIf = (m) => {
  if (H.fail[m]) throw H.fail[m];
};

function send(method, path, tokenKey, body) {
  let req = request(app)[method](path);
  if (tokenKey) req = req.set("Authorization", `Bearer ${tokenOf(tokenKey)}`);
  if (body !== undefined) req = req.send(body);
  return req;
}

const dokCalls = () => httpLog.filter((c) => c.model === "dokumentasiEvent");
const dokWrites = () => dokCalls().filter((c) => ["create", "update", "delete", "deleteMany", "updateMany", "upsert", "createMany"].includes(c.method));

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
    event: {
      findUnique: async ({ where }) => (H.events.has(where.id) ? { ...H.events.get(where.id), participants: [], assignments: [], teams: [] } : null),
      findMany: async () => [...H.events.values()].map((e) => ({ ...e, _count: { participants: 0, assignments: 0 } })),
    },
    player: {
      findUnique: async ({ where }) => {
        const p = PLAYERS.find((x) => x.id === where.id);
        return p ? { ...p, participants: [], assignments: [] } : null;
      },
      findMany: async () => PLAYERS.map((p) => ({ ...p })),
    },
    dokumentasiEvent: {
      findMany: async ({ where }) => {
        failIf("findMany");
        return H.docs.filter((d) => cocokDoc(d, where)).map((d) => ({ ...d }));
      },
      findUnique: async ({ where }) => {
        const d = H.docs.find((x) => x.id === where.id);
        return d ? { ...d } : null;
      },
      findFirst: async ({ where }) => {
        const d = H.docs.find((x) => cocokDoc(x, where));
        return d ? { id: d.id } : null;
      },
      count: async ({ where }) => H.docs.filter((d) => cocokDoc(d, where)).length,
      aggregate: async ({ where }) => {
        const rows = H.docs.filter((d) => cocokDoc(d, where));
        return { _max: { urutan: rows.length ? Math.max(...rows.map((d) => d.urutan)) : null } };
      },
      create: async ({ data }) => {
        failIf("create");
        const row = { id: H.nextId++, createdAt: "2026-06-02T00:00:00.000Z", updatedAt: "2026-06-02T00:00:00.000Z", ...data };
        H.docs.push(row);
        return { ...row };
      },
      update: async ({ where, data }) => {
        failIf("update");
        const d = H.docs.find((x) => x.id === where.id);
        if (!d) throw prismaError("P2025");
        Object.assign(d, data);
        return { ...d };
      },
      delete: async ({ where }) => {
        failIf("delete");
        const i = H.docs.findIndex((x) => x.id === where.id);
        if (i < 0) throw prismaError("P2025");
        return H.docs.splice(i, 1)[0];
      },
    },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
  expect(require("../services/database.js")).toBe(fakeHttpPrisma);
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

beforeEach(() => {
  H.events = new Map([
    [1, baseEvent()],
    [2, baseEvent({ id: 2, judul: "Event Dua", jenis: "non_football" })],
  ]);
  H.docs = [
    docRow({ id: 1, eventId: 1, url: "https://photos.example.com/album/1", urutan: 1 }),
    docRow({ id: 2, eventId: 1, url: "https://video.example.com/watch?v=dummy", jenis: "video", urutan: 2, judul: null }),
    docRow({ id: 9, eventId: 2, url: "https://drive.example.com/folder/dua", jenis: "lainnya", urutan: 1, dibuatOleh: 4 }),
  ];
  H.nextId = 500;
  H.fail = {};
  httpLog.length = 0;
  httpTxOptions.length = 0;
  for (const fn of httpFns) fn.mockClear();
  httpRaw.mockClear();
});

// ---------------------------------------------------------------------------
describe("HTTP: malicious bodies", () => {
  it("POST with __proto__ / constructor.prototype does not pollute Object.prototype and is ignored", async () => {
    const raw =
      '{"url":"https://a.example.com/pp","__proto__":{"jenis":"video","isAdmin":true,"dibuatOleh":99},' +
      '"constructor":{"prototype":{"polluted":"yes","urutan":999}}}';
    const res = await request(app)
      .post("/api/events/1/dokumentasi")
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "application/json")
      .send(raw);
    expect(res.status).toBe(201);
    expect({}.polluted).toBeUndefined();
    expect({}.isAdmin).toBeUndefined();
    expect({}.jenis).toBeUndefined();
    expect(Object.prototype.urutan).toBeUndefined();
    const created = dokWrites().find((c) => c.method === "create").args[0].data;
    expect(created).toEqual({ eventId: 1, url: "https://a.example.com/pp", judul: null, jenis: "lainnya", urutan: 3, dibuatOleh: 1 });
  });

  it("POST with url only under __proto__ -> 400 URL_REQUIRED (no inherited url)", async () => {
    const res = await request(app)
      .post("/api/events/1/dokumentasi")
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "application/json")
      .send('{"__proto__":{"url":"https://a.example.com/x"}}');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.URL_REQUIRED });
    expect(dokWrites()).toHaveLength(0);
  });

  it("PUT with fields only under __proto__ / constructor -> 400 BODY_EMPTY, nothing written", async () => {
    const res = await request(app)
      .put("/api/events/1/dokumentasi/1")
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "application/json")
      .send('{"__proto__":{"url":"javascript:alert(1)","judul":"X"},"constructor":{"prototype":{"urutan":5}}}');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.BODY_EMPTY });
    expect(dokWrites()).toHaveLength(0);
    expect({}.judul).toBeUndefined();
  });

  it.each([
    ["post", "/api/events/1/dokumentasi", [{ url: "https://a.example.com/" }]],
    ["post", "/api/events/1/dokumentasi", []],
    ["put", "/api/events/1/dokumentasi/1", [{ judul: "X" }]],
    ["put", "/api/events/1/dokumentasi/1", []],
  ])("%s %s with JSON array body %j -> 400 BODY_INVALID", async (method, path, body) => {
    const res = await send(method, path, "admin", body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.BODY_INVALID });
    expect(dokWrites()).toHaveLength(0);
  });

  it.each([
    ["post", "/api/events/1/dokumentasi", MSG.URL_REQUIRED],
    ["put", "/api/events/1/dokumentasi/1", MSG.BODY_EMPTY],
  ])("%s %s without a body / text body -> 400 %s", async (method, path, msg) => {
    const a = await send(method, path, "admin");
    const b = await request(app)[method](path)
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "text/plain")
      .send('{"url":"https://a.example.com/t","judul":"X"}');
    expect([a.status, b.status]).toEqual([400, 400]);
    expect(a.body).toEqual({ error: msg });
    expect(b.body).toEqual({ error: msg });
    expect(dokWrites()).toHaveLength(0);
  });

  it.each([['"https://a.example.com/"'], ["123"], ["null"], ["true"]])(
    "POST with JSON primitive body %s -> 4xx, never 500, nothing written",
    async (raw) => {
      const res = await request(app)
        .post("/api/events/1/dokumentasi")
        .set("Authorization", `Bearer ${tokenOf("admin")}`)
        .set("Content-Type", "application/json")
        .send(raw);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(dokWrites()).toHaveLength(0);
    },
  );

  it("POST with malformed JSON -> 400, never 500, nothing written", async () => {
    const res = await request(app)
      .post("/api/events/1/dokumentasi")
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "application/json")
      .send('{"url": "https://a.example.com/",');
    expect(res.status).toBe(400);
    expect(dokWrites()).toHaveLength(0);
  });

  it("POST: eventId / id / dibuatOleh / urutan / createdAt / updatedAt in the body are ignored", async () => {
    const res = await send("post", "/api/events/2/dokumentasi", "linkedAdmin", {
      url: "https://a.example.com/ign",
      eventId: 1,
      id: 1,
      dibuatOleh: 2,
      urutan: 1,
      createdAt: "2000-01-01T00:00:00.000Z",
      updatedAt: "2000-01-01T00:00:00.000Z",
      event: { connect: { id: 1 } },
    });
    expect(res.status).toBe(201);
    const data = dokWrites().find((c) => c.method === "create").args[0].data;
    // eventId from the path, dibuatOleh from the token (linkedAdmin id 9), urutan = max(1) + 1
    expect(data).toEqual({ eventId: 2, url: "https://a.example.com/ign", judul: null, jenis: "lainnya", urutan: 2, dibuatOleh: 9 });
    // event 1 untouched
    expect(H.docs.filter((d) => d.eventId === 1).map((d) => d.id)).toEqual([1, 2]);
    // response is the list of event 2 only
    expect(res.body.data.map((d) => d.url)).toEqual(["https://drive.example.com/folder/dua", "https://a.example.com/ign"]);
  });

  it("PUT cannot move a link to another event or forge its author", async () => {
    const res = await send("put", "/api/events/1/dokumentasi/1", "admin", {
      judul: "Ganti",
      eventId: 2,
      dibuatOleh: 77,
      id: 9,
      createdAt: "2000-01-01T00:00:00.000Z",
    });
    expect(res.status).toBe(200);
    const call = dokWrites().find((c) => c.method === "update").args[0];
    expect(call).toEqual({ where: { id: 1 }, data: { judul: "Ganti" } });
    expect(H.docs.find((d) => d.id === 1)).toMatchObject({ eventId: 1, dibuatOleh: 1 });
    expect(H.docs.find((d) => d.id === 9).judul).toBe("Album Dummy");
  });

  it("JSON with duplicate keys: last one wins and is still validated", async () => {
    const res = await request(app)
      .post("/api/events/1/dokumentasi")
      .set("Authorization", `Bearer ${tokenOf("admin")}`)
      .set("Content-Type", "application/json")
      .send('{"url":"https://a.example.com/ok","url":"javascript:alert(1)"}');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.URL_INVALID });
    expect(dokWrites()).toHaveLength(0);
  });

  it.each([
    [{ url: { href: "https://a.example.com/" } }, MSG.URL_INVALID],
    [{ url: ["https://a.example.com/"] }, MSG.URL_INVALID],
    [{ url: 1 }, MSG.URL_INVALID],
    [{ url: "https://a.example.com/", judul: { toString: "x" } }, MSG.JUDUL_INVALID],
    [{ url: "https://a.example.com/", jenis: ["foto"] }, MSG.JENIS_INVALID],
    [{ url: "https://a.example.com/", judul: "<script>alert(1)</script>\n" }, null],
  ])("POST body %j -> expected result, never 500", async (body, msg) => {
    const res = await send("post", "/api/events/1/dokumentasi", "admin", body);
    if (msg === null) {
      // trailing newline is trimmed; markup is stored as plain text (frontend renders text)
      expect(res.status).toBe(201);
      expect(res.body.data.find((d) => d.url === "https://a.example.com/").judul).toBe("<script>alert(1)</script>");
    } else {
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: msg });
      expect(dokWrites()).toHaveLength(0);
    }
  });
});

// ---------------------------------------------------------------------------
describe("HTTP: dangerous URLs via PUT", () => {
  const BERBAHAYA = [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "javascript://example.com/%0Aalert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\u0000script:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com/x",
    "blob:https://example.com/uuid",
    "http://example.com/",
    "ws://example.com/",
    "wss://example.com/",
    "about:blank",
    "chrome://settings",
    "intent://scan#Intent;scheme=zxing;end",
    "//evil.example/",
    "/relative/path",
    "HTTPS://example.com/",
    "https:/example.com",
    "https:example.com",
    "https:\\\\evil.example",
    "https://user:pass@example.com/",
    "https://example.com@evil.example/",
    // unicode tricks
    "​https://example.com/",
    "ht​tps://example.com/",
    "https://exa​mple.com/",
    "https://example.com/‮gpj.exe",
    "https://example.com/⁦x",
    "﻿https://example.com/",
    " https://example.com/",
    "https://example.com/　",
    "https://example.com/ ",
    "https：//example.com/",
    "ｈttps://example.com/",
    "https://example.com＼@evil.example/",
    "https://\u0000example.com/",
    "https://example.com/\u0085",
  ];

  it.each(BERBAHAYA.map((u) => [JSON.stringify(u), u]))("PUT url %s -> 400, nothing written", async (_label, url) => {
    const res = await send("put", "/api/events/1/dokumentasi/1", "admin", { url });
    expect(res.status).toBe(400);
    expect([MSG.URL_INVALID, MSG.URL_REQUIRED]).toContain(res.body.error);
    expect(Object.keys(res.body)).toEqual(["error"]);
    expect(dokWrites()).toHaveLength(0);
    expect(H.docs.find((d) => d.id === 1).url).toBe("https://photos.example.com/album/1");
  });

  it("PUT url that is too long after normalization -> 400 URL_TOO_LONG", async () => {
    const awal = "https://example.com/";
    const url = awal + "a".repeat(2048 - awal.length - 1) + "é"; // 2048 raw, longer as href
    const res = await send("put", "/api/events/1/dokumentasi/1", "admin", { url });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.URL_TOO_LONG });
    expect(dokWrites()).toHaveLength(0);
  });

  it.each([
    ["https://PHOTOS.example.com/album/1"],
    ["https://photos.example.com:443/album/1"],
    ["https://photos.example.com/x/../album/1"],
    ["https://photos.example.com/./album/./1"],
    ["https://%70hotos.example.com/album/1"],
    ["https://photos．example．com/album/1"],
    ["https://ｐhotos.example.com/album/1"],
    ["https://photos.example.com./album/1".replace("com.", "com")],
  ])("PUT link 2 to %s (normalizes to link 1's url) -> 409 DUPLICATE_URL", async (url) => {
    const res = await send("put", "/api/events/1/dokumentasi/2", "admin", { url });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: MSG.DUPLICATE_URL });
    expect(dokWrites()).toHaveLength(0);
  });

  it("PUT link 1 to the same url in another spelling is not a duplicate of itself (200, stored normalized)", async () => {
    const res = await send("put", "/api/events/1/dokumentasi/1", "admin", { url: "https://PHOTOS.example.com:443/album/1" });
    expect(res.status).toBe(200);
    expect(H.docs.find((d) => d.id === 1).url).toBe("https://photos.example.com/album/1");
  });

  it("PUT to the url of a link in ANOTHER event is allowed (UNIQUE is per event)", async () => {
    const res = await send("put", "/api/events/1/dokumentasi/2", "admin", { url: "https://drive.example.com/folder/dua" });
    expect(res.status).toBe(200);
    expect(H.docs.find((d) => d.id === 2).url).toBe("https://drive.example.com/folder/dua");
  });

  it("IDN / homoglyph hosts are stored as punycode (visible as xn--)", async () => {
    const res = await send("put", "/api/events/1/dokumentasi/1", "admin", { url: "https://exаmple.com/album" });
    expect(res.status).toBe(200);
    expect(H.docs.find((d) => d.id === 1).url).toMatch(/^https:\/\/xn--/);
  });

  it("POST of a dangerous url to an event at the limit -> 400 (validation first), not 409", async () => {
    H.docs = Array.from({ length: MAKS_LINK }, (_, i) => docRow({ id: i + 1, url: `https://a.example.com/${i}`, urutan: i + 1 }));
    const res = await send("post", "/api/events/1/dokumentasi", "admin", { url: "javascript:alert(1)" });
    expect(res.status).toBe(400);
    expect(httpRaw).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
describe("HTTP: IDOR across events (both directions)", () => {
  it.each([
    ["put", "/api/events/1/dokumentasi/9", { judul: "Bajak" }, 9],
    ["delete", "/api/events/1/dokumentasi/9", undefined, 9],
    ["put", "/api/events/2/dokumentasi/1", { judul: "Bajak" }, 1],
    ["delete", "/api/events/2/dokumentasi/1", undefined, 1],
    ["put", "/api/events/2/dokumentasi/2", { url: "https://evil.example.com/" }, 2],
  ])("%s %s (link of the other event) -> 404 DOC_NOT_FOUND, untouched, no data of either event", async (method, path, body, id) => {
    const before = JSON.parse(JSON.stringify(H.docs));
    const res = await send(method, path, "admin", body);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.DOC_NOT_FOUND });
    expect(dokWrites()).toHaveLength(0);
    expect(H.docs).toEqual(before);
    expect(H.docs.some((d) => d.id === id)).toBe(true);
  });

  it("IDOR to a link of an unknown event -> 404 EVENT_NOT_FOUND, no link read", async () => {
    const res = await send("delete", "/api/events/77/dokumentasi/1", "admin");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.EVENT_NOT_FOUND });
    expect(dokCalls()).toHaveLength(0);
    expect(H.docs).toHaveLength(3);
  });

  it("member cannot read the links of a draft event by id, even when the link id is known", async () => {
    H.events.set(2, baseEvent({ id: 2, status: "draft" }));
    const res = await send("get", "/api/events/2/dokumentasi", "linkedMember");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.EVENT_NOT_FOUND });
    expect(JSON.stringify(res.body)).not.toContain("drive.example.com");
    expect(dokCalls()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
describe("HTTP: odd ids never give 500", () => {
  const EVENT_IDS = [
    "abc", "0", "-1", "1.0", "1e3", "0x1", "+1", "%201", "1%20", "%00", "1%00", "NaN", "Infinity",
    "2147483648", "99999999999999999999999999", "9".repeat(400), "%EF%BC%91", "%D9%A1", "%E2%80%8B1",
    "1,2", "%5B1%5D", "1%2F2", "null", "undefined", "__proto__", "constructor", "-0",
  ];
  const DOC_IDS = [...EVENT_IDS, "toString", "hasOwnProperty"];

  it.each(EVENT_IDS.flatMap((id) => [["get", id], ["post", id]]))("%s /api/events/%s/dokumentasi -> 4xx, no tx", async (method, id) => {
    const res = await send(method, `/api/events/${id}/dokumentasi`, "admin", method === "post" ? { url: "https://a.example.com/z" } : undefined);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(httpTxOptions).toHaveLength(0);
    expect(dokWrites()).toHaveLength(0);
  });

  it.each(DOC_IDS.flatMap((id) => [["put", id], ["delete", id]]))("%s /api/events/1/dokumentasi/%s -> 404, no tx", async (method, id) => {
    const res = await send(method, `/api/events/1/dokumentasi/${id}`, "admin", method === "put" ? { judul: "X" } : undefined);
    expect(res.status).toBe(404);
    expect(httpTxOptions).toHaveLength(0);
    expect(dokWrites()).toHaveLength(0);
  });

  it("malformed percent-encoding in the path -> 4xx, never 500", async () => {
    const a = await send("get", "/api/events/%E0%A4%A/dokumentasi", "admin");
    const b = await send("delete", "/api/events/1/dokumentasi/%", "admin");
    for (const r of [a, b]) {
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
    }
    expect(dokWrites()).toHaveLength(0);
  });

  it("max INT4 ids reach the lookup and answer 404 (not found), not 500", async () => {
    const res = await send("delete", "/api/events/1/dokumentasi/2147483647", "admin");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: MSG.DOC_NOT_FOUND });
    expect(dokCalls().find((c) => c.method === "findUnique").args[0]).toEqual({ where: { id: 2147483647 } });
  });
});

// ---------------------------------------------------------------------------
describe("HTTP: member response privacy", () => {
  const KEYS_MEMBER = ["createdAt", "id", "jenis", "judul", "url", "urutan"];

  it.each([["member"], ["linkedMember"]])("GET as %s: only whitelisted keys, even when the DB returns extra data", async (t) => {
    H.docs[0] = {
      ...H.docs[0],
      event: { id: 1, judul: "Event Dummy", status: "draft" },
      user: { id: 1, username: "admin_dummy", passwordHash: "x" },
      player: PLAYERS[0],
      noHp: "080000000001",
      passwordHash: "x",
    };
    const res = await send("get", "/api/events/1/dokumentasi", t);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["data"]);
    expect(res.body.data).toHaveLength(2);
    for (const item of res.body.data) expect(Object.keys(item).sort()).toEqual(KEYS_MEMBER);
    const text = JSON.stringify(res.body);
    for (const bocor of ["dibuatOleh", "eventId", "updatedAt", "noHp", "080000000001", "passwordHash", "admin_dummy", "Pemain 1"]) {
      expect(text).not.toContain(bocor);
    }
    // only event 1's links
    expect(text).not.toContain("drive.example.com");
  });

  it("GET as admin: dibuatOleh present but no eventId / updatedAt / joined data", async () => {
    H.docs[0] = { ...H.docs[0], player: PLAYERS[0] };
    const res = await send("get", "/api/events/1/dokumentasi", "admin");
    expect(res.status).toBe(200);
    for (const item of res.body.data) expect(Object.keys(item).sort()).toEqual([...KEYS_MEMBER, "dibuatOleh"].sort());
    expect(JSON.stringify(res.body)).not.toContain("080000000001");
  });

  it("member GET does not read users or players (A12)", async () => {
    await send("get", "/api/events/1/dokumentasi", "linkedMember");
    const models = new Set(httpLog.map((c) => c.model));
    expect(models.has("player")).toBe(false);
    expect(models.has("eventParticipant")).toBe(false);
    // user.findUnique is the auth middleware only
    expect(httpLog.filter((c) => c.model === "user").every((c) => c.method === "findUnique")).toBe(true);
  });

  it("member GET with ?include / ?select query params gets the same safe list", async () => {
    const res = await send("get", "/api/events/1/dokumentasi?include=event&select=dibuatOleh&eventId=2", "member");
    expect(res.status).toBe(200);
    expect(res.body.data.map((d) => d.id)).toEqual([1, 2]);
    expect(JSON.stringify(res.body)).not.toContain("dibuatOleh");
    expect(dokCalls().find((c) => c.method === "findMany").args[0].where).toEqual({ eventId: 1 });
  });
});

// ---------------------------------------------------------------------------
describe("HTTP: mustChangePassword blocks every dokumentasi route", () => {
  const ROUTES = [
    ["get", "/api/events/1/dokumentasi", undefined],
    ["post", "/api/events/1/dokumentasi", { url: "https://a.example.com/mcp" }],
    ["put", "/api/events/1/dokumentasi/1", { judul: "X" }],
    ["delete", "/api/events/1/dokumentasi/1", undefined],
  ];
  it.each(ROUTES.flatMap(([m, p, b]) => ["mustChangeMember", "mustChangeAdmin"].map((t) => [m.toUpperCase(), p, t, m, b])))(
    "%s %s as %s -> 403 MUST_CHANGE_PASSWORD, service never runs",
    async (_M, path, t, method, body) => {
      const res = await send(method, path, t, body);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("MUST_CHANGE_PASSWORD");
      expect(dokCalls()).toHaveLength(0);
      expect(httpRaw).not.toHaveBeenCalled();
      expect(H.docs).toHaveLength(3);
    },
  );
});

// ---------------------------------------------------------------------------
describe("HTTP: Prisma errors are mapped without leaking details", () => {
  const BOCOR = /prisma|dokumentasi_event|constraint|unique|P20\d\d|SELECT|stack|at\s|\.js/i;
  const validation = () => {
    const e = new Error("Invalid `prisma.dokumentasiEvent.create()` invocation: Argument url ...");
    e.name = "PrismaClientValidationError";
    return e;
  };
  const CASES = [
    ["post", "/api/events/1/dokumentasi", { url: "https://a.example.com/e1" }, "create", prismaError("P2002", "Unique constraint failed on the fields: (`event_id`,`url`) dokumentasi_event"), 409, MSG.DUPLICATE_URL],
    ["post", "/api/events/1/dokumentasi", { url: "https://a.example.com/e2" }, "create", prismaError("P2003", "Foreign key constraint failed on the field: `dokumentasi_event_event_id_fkey`"), 404, MSG.EVENT_NOT_FOUND],
    ["post", "/api/events/1/dokumentasi", { url: "https://a.example.com/e3" }, "create", prismaError("P2028", "Transaction API error: SELECT id FROM events FOR UPDATE timed out"), 503, GENERIC_BUSY],
    ["post", "/api/events/1/dokumentasi", { url: "https://a.example.com/e4" }, "create", prismaError("P2010", "Raw query failed. new row for relation \"dokumentasi_event\" violates check constraint"), 500, GENERIC_SERVER_ERROR],
    ["post", "/api/events/1/dokumentasi", { url: "https://a.example.com/e5" }, "create", validation(), 400, GENERIC_INVALID_INPUT],
    ["put", "/api/events/1/dokumentasi/1", { url: "https://a.example.com/e6" }, "update", prismaError("P2002", "Unique constraint failed dokumentasi_event_event_id_url_key"), 409, MSG.DUPLICATE_URL],
    ["put", "/api/events/1/dokumentasi/1", { judul: "X" }, "update", prismaError("P2025", "An operation failed because it depends on one or more records that were required but not found."), 404, MSG.DOC_NOT_FOUND],
    ["put", "/api/events/1/dokumentasi/1", { judul: "X" }, "update", new TypeError("Cannot read properties of undefined (reading 'x') at dokumentasiService.js:1"), 500, GENERIC_SERVER_ERROR],
    ["delete", "/api/events/1/dokumentasi/1", undefined, "delete", prismaError("P2025", "Record to delete does not exist."), 404, MSG.DOC_NOT_FOUND],
    ["delete", "/api/events/1/dokumentasi/1", undefined, "delete", prismaError("P2028", "Transaction already closed"), 503, GENERIC_BUSY],
    ["get", "/api/events/1/dokumentasi", undefined, "findMany", prismaError("P2021", "The table `public.dokumentasi_event` does not exist in the current database."), 500, GENERIC_SERVER_ERROR],
  ];

  it.each(CASES.map((c) => [c[0].toUpperCase(), c[1], c[3], c[4].code || c[4].name, ...c]))(
    "%s %s: %s throws %s -> mapped, body has only a safe message",
    async (_M, _p, _f, _c, method, path, body, fn, err, status, msg) => {
      H.fail[fn] = err;
      const res = await send(method, path, "admin", body);
      expect(res.status).toBe(status);
      expect(res.body).toEqual({ error: msg });
      expect(res.text).not.toMatch(BOCOR);
    },
  );

  it("error after commit while reading the list (POST) -> generic 500, no detail", async () => {
    H.fail.findMany = prismaError("P1001", "Can't reach database server at `dummy-host.example:5432`");
    const res = await send("post", "/api/events/1/dokumentasi", "admin", { url: "https://a.example.com/after" });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: GENERIC_SERVER_ERROR });
    expect(res.text).not.toContain("dummy-host");
  });

  it("lock query failure -> generic 500, nothing written", async () => {
    httpRaw.mockImplementationOnce(async () => {
      throw prismaError("P2010", "Raw query failed. Code: `40P01`. Message: `deadlock detected on events`");
    });
    const res = await send("delete", "/api/events/1/dokumentasi/1", "admin");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: GENERIC_SERVER_ERROR });
    expect(res.text).not.toMatch(/deadlock|40P01/);
    expect(dokWrites()).toHaveLength(0);
    expect(H.docs).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
describe("K6: old endpoints never touch dokumentasi_event", () => {
  /** No call on the dokumentasiEvent model and no query arg / raw SQL mentioning it. */
  function expectNoDokumentasi() {
    expect(dokCalls()).toEqual([]);
    for (const c of httpLog) {
      expect(JSON.stringify(c.args) || "").not.toMatch(/dokumentasi/i);
    }
  }

  beforeEach(() => {
    Object.assign(httpOverrides, {
      eventParticipant: {
        findMany: async () => [{ id: 1, eventId: 1, playerId: 1, posisiUntukEvent: "GK", hadir: null, player: { ...PLAYERS[0] } }],
      },
    });
  });
  afterAll(() => {
    delete httpOverrides.eventParticipant;
  });

  it.each([
    ["get", "/api/events", "admin", undefined],
    ["get", "/api/events", "member", undefined],
    ["get", "/api/events/1", "admin", undefined],
    ["get", "/api/events/1", "linkedMember", undefined],
    ["put", "/api/events/1", "admin", { judul: "Event Dummy Baru", updatedAtAwal: EVENT_UPDATED_AT }],
    ["delete", "/api/events/1", "admin", undefined],
    ["get", "/api/me/profile", "linkedMember", undefined],
    ["get", "/api/me/profile", "linkedAdmin", undefined],
    ["post", "/api/events/1/save-teams", "admin", { teams: [{ teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }] } }, { teamId: 2, teamColor: "Hitam", players: { GK: [] } }] }],
    ["get", "/api/events/1/attendance", "admin", undefined],
    ["put", "/api/events/1/attendance", "admin", { kehadiran: [{ participantId: 1, hadir: true }] }],
    ["post", "/api/events/1/attendance/confirm", "admin", undefined],
    ["get", "/api/events/1/teams", "member", undefined],
    ["get", "/api/events/1/participants", "member", undefined],
  ])("%s %s as %s does not call or include dokumentasiEvent", async (method, path, t, body) => {
    const res = await send(method, path, t, body);
    // 200 = the whole handler ran (not cut short by a 4xx), so the proof covers the full path.
    expect(res.status).toBe(200);
    expect(httpLog.length).toBeGreaterThan(0);
    expectNoDokumentasi();
  });

  it("DELETE /api/events/:id relies on FK CASCADE: no deleteMany on dokumentasiEvent even with links present", async () => {
    expect(H.docs.filter((d) => d.eventId === 1)).toHaveLength(2);
    await send("delete", "/api/events/1", "admin");
    expect(dokWrites()).toEqual([]);
  });

  it("old endpoints still work when every dokumentasiEvent call would throw (table missing before migration)", async () => {
    const saved = httpOverrides.dokumentasiEvent;
    const boom = async () => {
      throw prismaError("P2021", "The table `public.dokumentasi_event` does not exist");
    };
    httpOverrides.dokumentasiEvent = new Proxy({}, { get: () => boom });
    try {
      const statuses = [];
      for (const [m, p, t] of [
        ["get", "/api/events", "admin"],
        ["get", "/api/events/1", "member"],
        ["get", "/api/me/profile", "linkedMember"],
      ]) {
        statuses.push((await send(m, p, t)).status);
      }
      expect(statuses).toEqual([200, 200, 200]);
      // and the new route fails safely
      const res = await send("get", "/api/events/1/dokumentasi", "admin");
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: GENERIC_SERVER_ERROR });
    } finally {
      httpOverrides.dokumentasiEvent = saved;
    }
  });
});
