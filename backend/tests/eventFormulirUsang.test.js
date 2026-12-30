/**
 * Formulir event usang (rencana 2026-12-31, T1): PUT /api/events/:id carries
 * `updatedAtAwal`; the server compares it with the row read under the lock.
 *
 * No database: an in-memory fake Prisma replaces services/database.js in
 * require.cache before server.js loads. As @updatedAt does, event.update always
 * raises updatedAt. Dummy data only.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const { daftarTungguKosong } = require("./helpers/fakeDaftarTunggu.js");

const SECRET = "dummy-secret-formulir-usang";
const LAMPAU = new Date("2026-01-04T23:00:00.000Z");
const DEPAN = new Date("2099-01-04T23:00:00.000Z");
const AWAL = new Date("2026-02-01T03:04:05.678Z");
const ADMIN = { id: 1, role: "admin", playerId: null };
const ROLE_ID = { admin: 1, eo: 2, keuangan: 3, pengurus: 4, user: 5 };

let app;
let eventService;
let pointService;
let randomizerService;
let registrationService;
let savedSecret;
let s; // state
let sebelumKunci; // hook: runs while waiting for the row lock

const geser = (ms) => new Date(s.event.updatedAt.getTime() + ms);

function reset(event = {}, over = {}) {
  sebelumKunci = null;
  s = {
    event: {
      id: 1, judul: "Fun Football Dummy", jenis: "football", jenisKegiatan: null, status: "closed",
      tglEvent: LAMPAU, batasDaftar: null, nilaiPoin: 10, minPoin: null, kuota: null, jumlahTim: 2,
      formasi: "2-2-1", htm: 50000, htmGk: null, notes: "Catatan dummy",
      kehadiranDikonfirmasiPada: null, kehadiranDikonfirmasiOleh: null, updatedAt: AWAL, ...event,
    },
    participants: [
      { id: 101, eventId: 1, playerId: 11, posisiUntukEvent: "MID", hadir: true },
      { id: 102, eventId: 1, playerId: 12, posisiUntukEvent: "DEF", hadir: null },
    ],
    ledger: [],
    assignments: [],
    tunggu: [],
    ...over,
  };
}

const pemain = (id) => ({ id, nama: `Pemain ${id}`, posisiDefault: "MID", skillPot: 2, isActive: true });

const fake = {
  $queryRaw: vi.fn(async () => {
    if (sebelumKunci) sebelumKunci();
    return [];
  }),
  $executeRaw: vi.fn(async () => 0),
  $transaction: async (fn) => fn(fake),
  user: {
    findUnique: async ({ where }) => {
      const role = Object.keys(ROLE_ID).find((r) => ROLE_ID[r] === where.id);
      return role
        ? { id: where.id, username: `${role}_dummy`, role, isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false }
        : null;
    },
  },
  player: { findUnique: async ({ where }) => pemain(where.id), findMany: async () => s.participants.map((p) => pemain(p.playerId)) },
  event: {
    findUnique: vi.fn(async () => ({ ...s.event })),
    update: vi.fn(async ({ data }) => {
      s.event = { ...s.event, ...data, updatedAt: geser(1000) };
      return { ...s.event };
    }),
  },
  eventParticipant: {
    findMany: async () => s.participants.map((p) => ({ ...p, player: pemain(p.playerId) })),
    findUnique: async () => null,
    count: async () => s.participants.length,
    create: vi.fn(async ({ data }) => {
      const row = { id: 100 + data.playerId, hadir: null, ...data };
      s.participants.push(row);
      return { ...row, player: pemain(data.playerId) };
    }),
    updateMany: async ({ where, data }) => {
      const kena = s.participants.filter((p) => (where.id ? where.id.in.includes(p.id) : p.hadir === where.hadir));
      kena.forEach((p) => Object.assign(p, data));
      return { count: kena.length };
    },
  },
  daftarTungguEvent: {
    ...daftarTungguKosong(),
    findMany: async () => s.tunggu.map((t) => ({ ...t, player: pemain(t.playerId) })),
    count: async () => s.tunggu.length,
    delete: async ({ where }) => {
      s.tunggu = s.tunggu.filter((t) => t.id !== where.id);
      return {};
    },
    deleteMany: async ({ where }) => {
      const n = s.tunggu.length;
      s.tunggu = s.tunggu.filter((t) => !(where.id === t.id || (where.id && where.id.in && where.id.in.includes(t.id)) || where.playerId === t.playerId));
      return { count: n - s.tunggu.length };
    },
  },
  teamAssignment: {
    count: async () => s.assignments.length,
    deleteMany: async () => ({ count: 0 }),
    createMany: async ({ data }) => {
      s.assignments = data;
      return { count: data.length };
    },
  },
  pertandingan: { count: async () => 0 },
  kejadianPertandingan: { findMany: async () => [] },
  motmEvent: { findUnique: async () => null, findMany: async () => [] },
  jurnal: { findFirst: async () => null, count: async () => 0 },
  rekapKeuanganEvent: { count: async () => 0 },
  pointTransaction: {
    count: async () => s.ledger.length,
    groupBy: async () => {
      const m = new Map();
      s.ledger.forEach((r) => m.set(r.playerId, (m.get(r.playerId) || 0) + r.poin));
      return [...m].map(([playerId, poin]) => ({ playerId, _sum: { poin } }));
    },
    createMany: vi.fn(async ({ data }) => {
      s.ledger.push(...data);
      return { count: data.length };
    }),
  },
};

beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = SECRET;
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
  eventService = require("../services/eventService.js");
  pointService = require("../services/pointService.js");
  randomizerService = require("../services/randomizerService.js");
  registrationService = require("../services/registrationService.js");
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

beforeEach(() => {
  reset();
  fake.event.update.mockClear();
  fake.pointTransaction.createMany.mockClear();
});

const token = (role) => jwt.sign({ sub: String(ROLE_ID[role]), role, tv: 0 }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
const put = (body, role = "eo") => request(app).put("/api/events/1").set("Authorization", `Bearer ${token(role)}`).send(body);

function expectDitolak(res, pesan) {
  expect(res.status).toBe(409);
  expect(res.body).toEqual({ error: pesan, code: "EVENT_BERUBAH" });
  expect(fake.event.update).not.toHaveBeenCalled();
  expect(fake.pointTransaction.createMany).not.toHaveBeenCalled();
}

const DIKONFIRMASI = { kehadiranDikonfirmasiPada: LAMPAU, kehadiranDikonfirmasiOleh: 1 };
const LEDGER = () => [{ playerId: 11, eventId: 1, poin: 10 }];

describe("pembanding sama", () => {
  it("ISO string: saved, updatedAtAwal never written, response has the new updatedAt", async () => {
    const res = await put({ judul: "Judul Baru", updatedAtAwal: AWAL.toISOString() });
    expect(res.status).toBe(200);
    expect(fake.event.update).toHaveBeenCalledTimes(1);
    expect(fake.event.update.mock.calls[0][0].data).toEqual({ judul: "Judul Baru" });
    expect(res.body.data).toMatchObject({ id: 1, judul: "Judul Baru", updatedAt: s.event.updatedAt.toISOString() });
    expect(res.body.data.updatedAt).not.toBe(AWAL.toISOString());
    expect(res.body.data).not.toHaveProperty("updatedAtAwal");
  });

  it("a Date with the same milliseconds is equal", async () => {
    await expect(eventService.updateEvent(1, { judul: "X", updatedAtAwal: new Date(AWAL) }, ADMIN)).resolves.toMatchObject({ judul: "X" });
  });

  it("updatedAt from the response is accepted by the next save", async () => {
    const a = await put({ status: "completed", updatedAtAwal: AWAL.toISOString() });
    const b = await put({ notes: "Lagi", updatedAtAwal: a.body.data.updatedAt });
    expect([a.status, b.status]).toEqual([200, 200]);
  });

  it("points adjusted after event.update: response still has the stored updatedAt", async () => {
    reset(DIKONFIRMASI, { ledger: LEDGER() });
    const res = await put({ nilaiPoin: 15, updatedAtAwal: AWAL.toISOString() });
    expect(res.status).toBe(200);
    expect(s.ledger.map((r) => r.poin)).toEqual([10, 5]);
    expect(res.body.data).toMatchObject({ nilaiPoin: 15, updatedAt: s.event.updatedAt.toISOString() });
  });

  it("waiting list filled after event.update: response still has the stored updatedAt", async () => {
    reset(
      { status: "open", tglEvent: DEPAN, jenis: "non_football", jenisKegiatan: "Touring", formasi: null, jumlahTim: null, kuota: 2 },
      { tunggu: [{ id: 1, eventId: 1, playerId: 13, posisi: null, createdAt: LAMPAU }] },
    );
    const res = await put({ kuota: 3, updatedAtAwal: AWAL.toISOString() });
    expect(res.status).toBe(200);
    expect(s.participants.map((p) => p.playerId)).toContain(13);
    expect(res.body.data).toMatchObject({ kuota: 3, updatedAt: s.event.updatedAt.toISOString() });
  });
});

describe("pembanding berbeda -> 409 EVENT_BERUBAH, nothing written", () => {
  it.each([-1, 1])("differs by %d ms", async (ms) => {
    expectDitolak(await put({ judul: "X", updatedAtAwal: geser(ms).toISOString() }), eventService.MSG_EVENT_BERUBAH);
  });

  it.each(["closed", "open", "draft"])("celah (a): event Selesai, stale screen sends status %s", async (status) => {
    reset({ status: "completed", updatedAt: new Date(AWAL.getTime() + 60000) });
    expectDitolak(await put({ status, updatedAtAwal: AWAL.toISOString() }), eventService.MSG_EVENT_BERUBAH);
    expect(s.event.status).toBe("completed");
  });

  it.each([{ nilaiPoin: 5 }, { judul: "Lama" }, { notes: "Lama" }, { htm: 1000 }])("celah (b): confirmed event, stale %o", async (isi) => {
    reset({ ...DIKONFIRMASI, updatedAt: new Date(AWAL.getTime() + 60000) }, { ledger: LEDGER() });
    expectDitolak(await put({ ...isi, updatedAtAwal: AWAL.toISOString() }), eventService.MSG_EVENT_BERUBAH);
    expect(s.ledger).toEqual(LEDGER());
  });

  it("compares with the row read under the lock (changed just before the lock was granted)", async () => {
    sebelumKunci = () => {
      s.event.updatedAt = new Date(AWAL.getTime() + 5);
    };
    expectDitolak(await put({ judul: "X", updatedAtAwal: AWAL.toISOString() }), eventService.MSG_EVENT_BERUBAH);
  });

  it("is checked before the other rules (invalid body still gets the stale message)", async () => {
    expectDitolak(await put({ judul: "", updatedAtAwal: geser(-1).toISOString() }), eventService.MSG_EVENT_BERUBAH);
  });
});

describe("pembanding kosong / tidak sah lewat route -> 409 pesan versi lama", () => {
  it.each([
    ["missing", {}],
    ["null", { updatedAtAwal: null }],
    ["empty", { updatedAtAwal: "" }],
    ["text", { updatedAtAwal: "bukan tanggal" }],
    ["impossible date", { updatedAtAwal: "2026-99-99T00:00:00.000Z" }],
    ["number", { updatedAtAwal: AWAL.getTime() }],
    ["array", { updatedAtAwal: [AWAL.toISOString()] }],
    ["object", { updatedAtAwal: {} }],
  ])("%s", async (_n, isi) => {
    expectDitolak(await put({ judul: "X", ...isi }), eventService.MSG_APLIKASI_LAMA);
  });

  it("no body at all", async () => {
    const res = await request(app).put("/api/events/1").set("Authorization", `Bearer ${token("admin")}`);
    expectDitolak(res, eventService.MSG_APLIKASI_LAMA);
  });

  it.each(["keuangan", "pengurus", "user"])("role %s stays 403, with or without updatedAtAwal", async (role) => {
    for (const isi of [{}, { updatedAtAwal: AWAL.toISOString() }]) {
      const res = await put({ judul: "X", ...isi }, role);
      expect(res.status).toBe(403);
      expect(res.body.code).not.toBe("EVENT_BERUBAH");
    }
    expect(fake.event.update).not.toHaveBeenCalled();
  });
});

describe("tulisan lain terhadap formulir yang terbuka", () => {
  it("a new participant does not change updatedAt: the form can still be saved", async () => {
    reset({ status: "open", tglEvent: DEPAN });
    await registrationService.adminAddParticipant(1, 13, "DEF", { prisma: fake });
    expect(s.participants).toHaveLength(3);
    expect(s.event.updatedAt).toEqual(AWAL);
    expect((await put({ judul: "X", updatedAtAwal: AWAL.toISOString() })).status).toBe(200);
  });

  it("saving teams on an open event makes the old form stale", async () => {
    reset({ status: "open", tglEvent: DEPAN });
    await randomizerService.saveTeamAssignments(1, [
      { teamId: 1, teamColor: "Merah", players: { MID: [{ id: 11 }] } },
      { teamId: 2, teamColor: "Hitam", players: { DEF: [{ id: 12 }] } },
    ]);
    expect(s.event.status).toBe("closed");
    fake.event.update.mockClear();
    expectDitolak(await put({ status: "open", updatedAtAwal: AWAL.toISOString() }), eventService.MSG_EVENT_BERUBAH);
  });

  it("the first attendance confirmation makes the old form stale", async () => {
    await pointService.konfirmasiKehadiran(ADMIN, 1, { prisma: fake });
    expect(s.event.kehadiranDikonfirmasiPada).not.toBeNull();
    const ledger = [...s.ledger];
    fake.event.update.mockClear();
    fake.pointTransaction.createMany.mockClear();
    expectDitolak(await put({ nilaiPoin: 50, updatedAtAwal: AWAL.toISOString() }), eventService.MSG_EVENT_BERUBAH);
    expect(s.ledger).toEqual(ledger);
  });
});
