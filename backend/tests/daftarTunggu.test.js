/**
 * Daftar tunggu event (T2, rencana docs/rencana/2026-12-22-cari-pemain-dan-daftar-tunggu.md, Bagian B).
 *
 * - Pure helpers of daftarTungguService (queue order, urutan, slot, promotion choice).
 * - Service functions over a stateful fake Prisma (no database): join only when full, per-position
 *   queues, duplicates, unverified 403, minimum points, deadline / teams-saved refusals for self,
 *   admin bypasses, leave, auto promotion on every path (cancel, remove, move, quota increase),
 *   no promotion after teams saved / closed, inactive skipped, jadikan-peserta, admin add and
 *   self registration remove the waiting entry, /quota and /me/profile fields.
 * - HTTP over server.js with supertest: contract shapes, privacy (no noHp), access.
 * - Migration 20261227090000_daftar_tunggu_event (content + order).
 *
 * The fake is put in require.cache before any service or server.js is loaded. All data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");

// ---------------------------------------------------------------------------
// Stateful fake Prisma
// ---------------------------------------------------------------------------
const FUTURE = new Date("2099-06-10T07:00:00Z");
const NOW = new Date("2099-06-01T10:00:00Z");

let S;

function pemain(id, over = {}) {
  return {
    id,
    nama: `Pemain Dummy ${id}`,
    noHp: `0800000000${String(id).padStart(2, "0")}`,
    email: null,
    tglBergabung: new Date("2026-01-01T00:00:00Z"),
    posisiDefault: "MID",
    skillPot: 2,
    isActive: true,
    ...over,
  };
}

// 2-2-1 x 1 team: GK 1, DEF 2, MID 2, FW 1, total 6
function eventFootball(over = {}) {
  return {
    id: 1,
    judul: "Fun Football Dummy",
    jenis: "football",
    jenisKegiatan: null,
    status: "open",
    tglEvent: FUTURE,
    batasDaftar: null,
    jumlahTim: 1,
    formasi: "2-2-1",
    kuota: null,
    minPoin: null,
    htm: null,
    htmGk: null,
    nilaiPoin: 0,
    kehadiranDikonfirmasiPada: null,
    kehadiranDikonfirmasiOleh: null,
    ...over,
  };
}

function eventTouring(over = {}) {
  return eventFootball({ id: 2, judul: "Touring Dummy", jenis: "non_football", jenisKegiatan: "Touring", jumlahTim: null, formasi: null, kuota: 2, ...over });
}

function reset({ events = [eventFootball()], players, participants = [], tunggu = [], assignments = [], users, poin = {} } = {}) {
  S = {
    events: events.map((e) => ({ ...e })),
    players: (players || Array.from({ length: 20 }, (_, i) => pemain(10 + i))).map((p) => ({ ...p })),
    participants: participants.map((p) => ({ ...p })),
    tunggu: tunggu.map((t) => ({ ...t })),
    assignments: assignments.map((a) => ({ ...a })),
    users: (users || DEFAULT_USERS).map((u) => ({ ...u })),
    poin,
    nextId: 1000,
    locks: 0,
    log: [], // call order: "lock" ($queryRaw FOR UPDATE), "dt:<method>" (daftarTungguEvent)
  };
}

const DEFAULT_USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 10, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
  { id: 3, username: "member_belum", role: "user", isActive: true, playerId: 11, mustChangePassword: false, tokenVersion: 0, daftarMandiri: true, disetujuiPada: null },
  { id: 4, username: "member_lepas", role: "user", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
  { id: 5, username: "member_dua", role: "user", isActive: true, playerId: 12, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
];

/** n participants at `posisi` with player ids starting at `start`. */
function isi(eventId, posisi, n, start) {
  return Array.from({ length: n }, (_, i) => ({
    id: start + i,
    eventId,
    playerId: start + i,
    posisiUntukEvent: posisi,
    didaftarkanOleh: "admin",
    hadir: null,
    sudahBayar: false,
    dariDaftarTunggu: false,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  }));
}

/** Waiting entry. */
function antre(id, eventId, playerId, posisi, menit, oleh = "self") {
  return { id, eventId, playerId, posisi, didaftarkanOleh: oleh, dibuatPada: new Date(Date.UTC(2026, 0, 1, 0, menit)) };
}

const playerById = (id) => S.players.find((p) => p.id === id) || null;
const eventById = (id) => S.events.find((e) => e.id === id) || null;

function cocok(row, where, relasi = {}) {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => {
    if (k in relasi) return cocok(relasi[k](row), v);
    const val = row[k];
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("in" in v) return v.in.includes(val);
      if ("not" in v) return val !== v.not;
      if ("gte" in v) return new Date(val).getTime() >= new Date(v.gte).getTime();
      return false;
    }
    return val === v;
  });
}

function proyeksi(row, select, relasi = {}) {
  if (!row) return row;
  if (!select) return { ...row };
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (!v) continue;
    if (k in relasi) {
      const r = relasi[k](row);
      out[k] = v === true ? { ...r } : proyeksi(r, v.select, {});
    } else {
      out[k] = row[k];
    }
  }
  return out;
}

const RELASI_TUNGGU = { player: (r) => playerById(r.playerId), event: (r) => eventById(r.eventId) };
const RELASI_PESERTA = { player: (r) => playerById(r.playerId), event: (r) => eventById(r.eventId) };

function urutTunggu(list) {
  return [...list].sort((a, b) => a.dibuatPada - b.dibuatPada || a.id - b.id);
}

function p2002() {
  const e = new Error("Unique constraint failed");
  e.code = "P2002";
  return e;
}

const models = {
  user: {
    findUnique: async ({ where, select }) => proyeksi(S.users.find((u) => u.id === where.id) || null, select),
  },
  event: {
    findUnique: async ({ where, include }) => {
      const ev = eventById(where.id);
      if (!ev) return null;
      const out = { ...ev };
      if (include && include.participants) {
        const sel = include.participants.select;
        out.participants = S.participants
          .filter((p) => p.eventId === ev.id)
          .map((p) => (sel ? proyeksi(p, sel, RELASI_PESERTA) : { ...p, player: { ...playerById(p.playerId) } }));
      }
      if (include && include.assignments) out.assignments = [];
      if (include && include._count) out._count = { assignments: S.assignments.filter((a) => a.eventId === ev.id).length };
      return out;
    },
    update: async ({ where, data }) => {
      const ev = eventById(where.id);
      Object.assign(ev, data);
      return { ...ev };
    },
  },
  player: {
    findUnique: async ({ where }) => (playerById(where.id) ? { ...playerById(where.id) } : null),
  },
  eventParticipant: {
    findMany: async ({ where, select } = {}) =>
      S.participants.filter((p) => cocok(p, where)).map((p) => proyeksi(p, select, RELASI_PESERTA)),
    findUnique: async ({ where }) => {
      let row;
      if (where.eventId_playerId) {
        const { eventId, playerId } = where.eventId_playerId;
        row = S.participants.find((p) => p.eventId === eventId && p.playerId === playerId);
      } else {
        row = S.participants.find((p) => p.id === where.id);
      }
      return row ? { ...row } : null;
    },
    create: async ({ data, include }) => {
      if (S.participants.some((p) => p.eventId === data.eventId && p.playerId === data.playerId)) throw p2002();
      const row = {
        id: S.nextId++,
        hadir: null,
        sudahBayar: false,
        dariDaftarTunggu: false,
        createdAt: new Date(),
        ...data,
      };
      S.participants.push(row);
      return include && include.player ? { ...row, player: { ...playerById(row.playerId) } } : { ...row };
    },
    update: async ({ where, data, include }) => {
      const row = S.participants.find((p) => p.id === where.id);
      Object.assign(row, data);
      return include && include.player ? { ...row, player: { ...playerById(row.playerId) } } : { ...row };
    },
    delete: async ({ where }) => {
      const i = S.participants.findIndex((p) => p.id === where.id);
      if (i < 0) throw Object.assign(new Error("not found"), { code: "P2025" });
      return S.participants.splice(i, 1)[0];
    },
  },
  teamAssignment: {
    count: async ({ where }) => S.assignments.filter((a) => cocok(a, where)).length,
    deleteMany: async ({ where }) => {
      const before = S.assignments.length;
      S.assignments = S.assignments.filter((a) => !cocok(a, where));
      return { count: before - S.assignments.length };
    },
  },
  daftarTungguEvent: {
    findMany: async ({ where, select } = {}) =>
      urutTunggu(S.tunggu.filter((t) => cocok(t, where, RELASI_TUNGGU))).map((t) => proyeksi(t, select, RELASI_TUNGGU)),
    findUnique: async ({ where }) => {
      let row;
      if (where.eventId_playerId) {
        const { eventId, playerId } = where.eventId_playerId;
        row = S.tunggu.find((t) => t.eventId === eventId && t.playerId === playerId);
      } else {
        row = S.tunggu.find((t) => t.id === where.id);
      }
      return row ? { ...row } : null;
    },
    count: async ({ where }) => S.tunggu.filter((t) => cocok(t, where)).length,
    create: async ({ data, select }) => {
      if (S.tunggu.some((t) => t.eventId === data.eventId && t.playerId === data.playerId)) throw p2002();
      const row = { id: S.nextId++, dibuatPada: new Date(Date.UTC(2026, 0, 2) + S.nextId), ...data };
      S.tunggu.push(row);
      return proyeksi(row, select, RELASI_TUNGGU);
    },
    delete: async ({ where }) => {
      const i = S.tunggu.findIndex((t) => t.id === where.id);
      if (i < 0) throw Object.assign(new Error("not found"), { code: "P2025" });
      return S.tunggu.splice(i, 1)[0];
    },
    deleteMany: async ({ where }) => {
      const before = S.tunggu.length;
      S.tunggu = S.tunggu.filter((t) => !cocok(t, where));
      return { count: before - S.tunggu.length };
    },
  },
  pointTransaction: {
    aggregate: async ({ where }) => ({ _sum: { poin: S.poin[where.playerId] ?? null } }),
    count: async () => 0,
    groupBy: async () => [],
  },
};

const defaultFor = (method) => {
  if (method === "findMany" || method === "groupBy") return [];
  if (method === "count") return 0;
  if (method === "findUnique" || method === "findFirst") return null;
  return {};
};

const fakePrisma = new Proxy(
  {},
  {
    get(_t, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (fn) => {
          const snap = structuredClone(S);
          try {
            return await fn(fakePrisma);
          } catch (err) {
            S = snap;
            throw err;
          }
        };
      }
      if (prop === "$queryRaw") {
        return async () => {
          S.locks += 1;
          S.log.push("lock");
          return [];
        };
      }
      if (prop.startsWith("$")) return async () => undefined;
      const impl = models[prop] || {};
      return new Proxy(impl, {
        get(target, method) {
          if (typeof method !== "string") return undefined;
          const fn = target[method] || (async () => defaultFor(method));
          if (prop !== "daftarTungguEvent") return fn;
          return (...args) => {
            S.log.push(`dt:${method}`);
            return fn(...args);
          };
        },
      });
    },
  },
);

// ---------------------------------------------------------------------------
// Load services + server with the fake in place
// ---------------------------------------------------------------------------
const TEST_SECRET = "dummy-jwt-secret-daftar-tunggu";
const dbPath = require.resolve("../services/database.js");
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
// Loaded at collection time (it.each tables use MSG); every one of them gets the fake.
const svc = require("../services/daftarTungguService.js");
const reg = require("../services/registrationService.js");
const eventService = require("../services/eventService.js");
const memberService = require("../services/memberService.js");
let app;
let savedSecret;

beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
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

beforeEach(() => reset());

const deps = () => ({ prisma: fakePrisma, now: NOW });
const MEMBER = { id: 2, role: "user", playerId: 10, terverifikasi: true };
const MEMBER2 = { id: 5, role: "user", playerId: 12, terverifikasi: true };
const ADMIN = { id: 1, role: "admin", playerId: null, terverifikasi: true };
const memberFor = (playerId) => ({ id: 100 + playerId, role: "user", playerId, terverifikasi: true });

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

/** Event 1 with MID full (players 50, 51). */
function midPenuh(over = {}) {
  reset({ participants: isi(1, "MID", 2, 50), ...over });
}

const ids = (list) => list.map((x) => x.playerId);
const tungguEvent = (eventId = 1) => urutTunggu(S.tunggu.filter((t) => t.eventId === eventId));

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
describe("pure helpers", () => {
  it("susunAntrean: order dibuatPada then id, urutan per posisi (football)", () => {
    const list = svc.susunAntrean(eventFootball(), [
      antre(5, 1, 20, "MID", 3),
      antre(4, 1, 21, "DEF", 1),
      antre(3, 1, 22, "MID", 1),
      antre(2, 1, 23, "MID", 3),
    ]);
    expect(list.map((e) => [e.id, e.posisi, e.urutan])).toEqual([
      [3, "MID", 1], // same dibuatPada as id 4: id breaks the tie
      [4, "DEF", 1],
      [2, "MID", 2],
      [5, "MID", 3],
    ]);
  });

  it("susunAntrean: one queue for non-football", () => {
    const list = svc.susunAntrean(eventTouring(), [antre(1, 2, 20, null, 2), antre(2, 2, 21, "MID", 1)]);
    expect(list.map((e) => [e.id, e.urutan])).toEqual([
      [2, 1],
      [1, 2],
    ]);
  });

  it("adaSlot: per position, total, no formation, non-football kuota null", () => {
    expect(svc.adaSlot(eventFootball(), isi(1, "MID", 1, 50), "MID")).toBe(true);
    expect(svc.adaSlot(eventFootball(), isi(1, "MID", 2, 50), "MID")).toBe(false);
    expect(svc.adaSlot(eventFootball(), isi(1, "MID", 2, 50), "DEF")).toBe(true);
    expect(svc.adaSlot(eventFootball({ formasi: null }), [], "MID")).toBe(false);
    expect(svc.adaSlot(eventTouring(), isi(2, null, 2, 50), null)).toBe(false);
    expect(svc.adaSlot(eventTouring({ kuota: null }), isi(2, null, 99, 50), null)).toBe(true);
  });

  it("pilihYangNaik: FIFO per position, inactive skipped and removed, counts promotions in", () => {
    const entries = [
      { ...antre(1, 1, 20, "MID", 1), player: { id: 20, isActive: false } },
      { ...antre(2, 1, 21, "MID", 2), player: { id: 21, isActive: true } },
      { ...antre(3, 1, 22, "MID", 3), player: { id: 22, isActive: true } },
      { ...antre(4, 1, 23, "FW", 4), player: { id: 23, isActive: true } },
    ];
    // MID: 1 free slot, FW: full
    const { naik, hapus } = svc.pilihYangNaik(eventFootball(), [...isi(1, "MID", 1, 50), ...isi(1, "FW", 1, 60)], entries);
    expect(naik.map((n) => [n.entri.id, n.posisi])).toEqual([[2, "MID"]]);
    expect(hapus.map((e) => e.id)).toEqual([1]);
  });

  it("pilihYangNaik: an entry whose player is already a participant is removed", () => {
    const { naik, hapus } = svc.pilihYangNaik(eventFootball(), isi(1, "MID", 1, 50), [
      { ...antre(1, 1, 50, "MID", 1), player: { id: 50, isActive: true } },
      { ...antre(2, 1, 21, "MID", 2), player: { id: 21, isActive: true } },
    ]);
    expect(hapus.map((e) => e.id)).toEqual([1]);
    expect(naik.map((n) => n.entri.id)).toEqual([2]);
  });

  it("bolehNaikOtomatis: not after teams saved or closed/completed", () => {
    expect(svc.bolehNaikOtomatis(eventFootball(), false)).toBe(true);
    expect(svc.bolehNaikOtomatis(eventFootball({ status: "draft" }), false)).toBe(true);
    expect(svc.bolehNaikOtomatis(eventFootball(), true)).toBe(false);
    expect(svc.bolehNaikOtomatis(eventFootball({ status: "closed" }), false)).toBe(false);
    expect(svc.bolehNaikOtomatis(eventFootball({ status: "completed" }), false)).toBe(false);
  });

  it("bolehNaikOtomatis: not at or after the deadline (batasDaftar ?? tglEvent)", () => {
    const batas = new Date("2099-06-05T00:00:00Z");
    expect(svc.bolehNaikOtomatis(eventFootball({ batasDaftar: batas }), false, new Date(batas.getTime() - 1))).toBe(true);
    expect(svc.bolehNaikOtomatis(eventFootball({ batasDaftar: batas }), false, batas)).toBe(false);
    expect(svc.bolehNaikOtomatis(eventFootball({ batasDaftar: batas }), false, new Date("2099-06-06T00:00:00Z"))).toBe(false);
    expect(svc.bolehNaikOtomatis(eventFootball(), false, FUTURE)).toBe(false); // batasDaftar null -> tglEvent
    expect(svc.bolehNaikOtomatis(eventFootball({ tglEvent: null }), false, NOW)).toBe(false);
  });

  it("ringkasDaftarTunggu: per position for football, null for non-football", () => {
    const e = [antre(1, 1, 20, "MID", 1), antre(2, 1, 21, "MID", 2), antre(3, 1, 22, "GK", 3)];
    expect(svc.ringkasDaftarTunggu(eventFootball(), e)).toEqual({ total: 3, perPosisi: { GK: 1, DEF: 0, MID: 2, FW: 0 } });
    expect(svc.ringkasDaftarTunggu(eventTouring(), e)).toEqual({ total: 3, perPosisi: null });
  });
});

// ---------------------------------------------------------------------------
// Join (self)
// ---------------------------------------------------------------------------
describe("masukSendiri (member)", () => {
  it("refuses while the position still has a slot", async () => {
    reset({ participants: isi(1, "MID", 1, 50) });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 409, svc.MSG.MASIH_ADA_SLOT);
    expect(S.tunggu).toEqual([]);
  });

  it("joins when the position is full; queues are per position", async () => {
    reset({ participants: [...isi(1, "MID", 2, 50), ...isi(1, "DEF", 2, 60)] });
    const a = await svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps());
    expect(a).toMatchObject({ urutan: 1, posisi: "MID", player: { id: 10, nama: "Pemain Dummy 10" }, didaftarkanOleh: "self" });
    expect(Object.keys(a).sort()).toEqual(["dibuatPada", "didaftarkanOleh", "id", "player", "posisi", "urutan"]);
    expect(a.player).not.toHaveProperty("noHp");
    const b = await svc.masukSendiri(MEMBER2, 1, { posisi: "MID" }, deps());
    expect(b.urutan).toBe(2);
    const c = await svc.masukSendiri(memberFor(13), 1, { posisi: "DEF" }, deps());
    expect(c).toMatchObject({ urutan: 1, posisi: "DEF" });
    expect(S.locks).toBe(3);
  });

  it("posisi defaults to the player's posisiDefault", async () => {
    midPenuh();
    const e = await svc.masukSendiri(MEMBER, 1, {}, deps());
    expect(e.posisi).toBe("MID");
  });

  it("body playerId is ignored: the caller's own player joins", async () => {
    midPenuh();
    await svc.masukSendiri(MEMBER, 1, { posisi: "MID", playerId: 15 }, deps());
    expect(ids(S.tunggu)).toEqual([10]);
  });

  it("already on the waiting list -> 409", async () => {
    midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1)] });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 409, svc.MSG.SUDAH_DI_DAFTAR_TUNGGU_SAYA);
  });

  it("already a participant -> 409", async () => {
    reset({ participants: [...isi(1, "MID", 2, 50), { ...isi(1, "DEF", 1, 10)[0] }] });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 409, svc.MSG.SUDAH_PESERTA_SAYA);
  });

  it("unverified account -> 403 BELUM_TERVERIFIKASI, nothing read", async () => {
    midPenuh();
    const before = S.locks;
    await expect(svc.masukSendiri({ id: 3, role: "user", playerId: 11, terverifikasi: false }, 1, { posisi: "MID" }, deps())).rejects.toMatchObject({
      status: 403,
      code: "BELUM_TERVERIFIKASI",
    });
    expect(S.locks).toBe(before);
  });

  it("no linked player -> 400", async () => {
    await expectError(svc.masukSendiri({ id: 4, role: "user", playerId: null, terverifikasi: true }, 1, {}, deps()), 400);
  });

  it("minimum points not met -> 409; met -> joins", async () => {
    midPenuh({ events: [eventFootball({ minPoin: 30 })], poin: { 10: 29, 12: 30 } });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 409, reg.MSG.MIN_POIN_KURANG(30, 29));
    await expect(svc.masukSendiri(MEMBER2, 1, { posisi: "MID" }, deps())).resolves.toMatchObject({ urutan: 1 });
  });

  it.each([
    ["deadline passed", { events: [eventFootball({ batasDaftar: new Date("2099-05-01T00:00:00Z") })] }, reg.MSG.DEADLINE_PASSED],
    ["status closed", { events: [eventFootball({ status: "closed" })] }, reg.MSG.NOT_OPEN],
    ["teams saved", { assignments: [{ eventId: 1, playerId: 50 }] }, reg.MSG.TEAMS_DRAWN],
  ])("%s -> 409, nothing written", async (_l, over, msg) => {
    midPenuh(over);
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 409, msg);
    expect(S.tunggu).toEqual([]);
  });

  it("draft event: member -> 404 Event not found (hidden); linked admin -> 409 not open", async () => {
    midPenuh({ events: [eventFootball({ status: "draft" })] });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 404, "Event not found");
    const linkedAdmin = { id: 9, role: "admin", playerId: 10, terverifikasi: true };
    await expectError(svc.masukSendiri(linkedAdmin, 1, { posisi: "MID" }, deps()), 409, reg.MSG.NOT_OPEN);
    expect(S.tunggu).toEqual([]);
  });

  it("inactive player -> 400", async () => {
    midPenuh({ players: [pemain(10, { isActive: false })] });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 400, reg.MSG.PLAYER_INACTIVE);
  });

  it("invalid posisi -> 400; event without formation -> 400", async () => {
    midPenuh();
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "XX" }, deps()), 400, reg.MSG.INVALID_POSITION);
    reset({ events: [eventFootball({ formasi: null })] });
    await expectError(svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps()), 400, reg.MSG.NO_FORMATION);
  });

  it("non-football: joins only when kuota is full (posisi null); kuota null never full", async () => {
    reset({ events: [eventTouring()], participants: isi(2, null, 1, 50) });
    await expectError(svc.masukSendiri(MEMBER, 2, {}, deps()), 409, svc.MSG.MASIH_ADA_SLOT_EVENT);
    reset({ events: [eventTouring()], participants: isi(2, null, 2, 50) });
    await expect(svc.masukSendiri(MEMBER, 2, { posisi: "MID" }, deps())).resolves.toMatchObject({ posisi: null, urutan: 1 });
    reset({ events: [eventTouring({ kuota: null })], participants: isi(2, null, 9, 50) });
    await expectError(svc.masukSendiri(MEMBER, 2, {}, deps()), 409, svc.MSG.MASIH_ADA_SLOT_EVENT);
  });

  it("missing event -> 404", async () => {
    await expectError(svc.masukSendiri(MEMBER, 99, {}, deps()), 404);
  });
});

// ---------------------------------------------------------------------------
// Join (admin), leave, admin delete
// ---------------------------------------------------------------------------
describe("masukOlehAdmin / keluarSendiri / hapusOlehAdmin", () => {
  it("admin is not bound by deadline, minimum points or saved teams", async () => {
    midPenuh({
      events: [eventFootball({ status: "closed", batasDaftar: new Date("2000-01-01T00:00:00Z"), minPoin: 500 })],
      assignments: [{ eventId: 1, playerId: 50 }],
    });
    const e = await svc.masukOlehAdmin(1, { playerId: 10, posisi: "MID" }, deps());
    expect(e).toMatchObject({ urutan: 1, posisi: "MID", didaftarkanOleh: "admin", player: { id: 10 } });
  });

  it("admin: still refuses with a free slot, duplicates, participants, inactive and unknown players", async () => {
    reset({ participants: isi(1, "MID", 1, 50) });
    await expectError(svc.masukOlehAdmin(1, { playerId: 10, posisi: "MID" }, deps()), 409, svc.MSG.MASIH_ADA_SLOT);
    midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1)], players: [pemain(10), pemain(13, { isActive: false }), pemain(50), pemain(51)] });
    await expectError(svc.masukOlehAdmin(1, { playerId: 10, posisi: "MID" }, deps()), 409, svc.MSG.SUDAH_DI_DAFTAR_TUNGGU);
    await expectError(svc.masukOlehAdmin(1, { playerId: 50, posisi: "MID" }, deps()), 409, svc.MSG.SUDAH_PESERTA);
    await expectError(svc.masukOlehAdmin(1, { playerId: 13, posisi: "MID" }, deps()), 400, reg.MSG.PLAYER_INACTIVE);
    await expectError(svc.masukOlehAdmin(1, { playerId: 77, posisi: "MID" }, deps()), 404);
    await expectError(svc.masukOlehAdmin(1, { posisi: "MID" }, deps()), 404);
  });

  it("member leaves own entry any time (also after teams saved); 404 when not waiting", async () => {
    midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 1, 12, "MID", 2)], assignments: [{ eventId: 1, playerId: 50 }] });
    await expect(svc.keluarSendiri(MEMBER, 1, deps())).resolves.toEqual({ success: true });
    expect(ids(S.tunggu)).toEqual([12]);
    await expectError(svc.keluarSendiri(MEMBER, 1, deps()), 404, svc.MSG.TIDAK_DI_DAFTAR_TUNGGU);
  });

  it("keluarSendiri: draft event -> 404 for a member (entry kept); missing event -> 404", async () => {
    midPenuh({ events: [eventFootball({ status: "draft" })], tunggu: [antre(1, 1, 10, "MID", 1)] });
    await expectError(svc.keluarSendiri(MEMBER, 1, deps()), 404, "Event not found");
    expect(S.tunggu).toHaveLength(1);
    const linkedAdmin = { id: 9, role: "admin", playerId: 10, terverifikasi: true };
    await expect(svc.keluarSendiri(linkedAdmin, 1, deps())).resolves.toEqual({ success: true });
    await expectError(svc.keluarSendiri(MEMBER, 99, deps()), 404, "Event not found");
  });

  it("admin deletes any entry of this event; another event's entry -> 404", async () => {
    reset({ events: [eventFootball(), eventTouring()], tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 2, 12, null, 2)] });
    await expect(svc.hapusOlehAdmin(1, 1, deps())).resolves.toEqual({ success: true });
    await expectError(svc.hapusOlehAdmin(1, 2, deps()), 404, svc.MSG.ENTRI_TIDAK_ADA);
    await expectError(svc.hapusOlehAdmin(1, "abc", deps()), 404);
    expect(ids(S.tunggu)).toEqual([12]);
  });
});

// ---------------------------------------------------------------------------
// Auto promotion on every path that opens a slot
// ---------------------------------------------------------------------------
describe("auto promotion (P1)", () => {
  const dua = () => [antre(1, 1, 10, "MID", 1, "self"), antre(2, 1, 12, "MID", 2, "admin")];

  it("member cancels -> first MID waiter becomes participant (self, dariDaftarTunggu)", async () => {
    reset({ participants: [...isi(1, "MID", 1, 50), ...isi(1, "MID", 1, 13)], tunggu: dua() });
    await reg.cancelSelf(memberFor(13), 1, deps());
    const naik = S.participants.find((p) => p.playerId === 10);
    expect(naik).toMatchObject({ eventId: 1, posisiUntukEvent: "MID", didaftarkanOleh: "self", dariDaftarTunggu: true });
    expect(ids(tungguEvent())).toEqual([12]);
    expect(await svc.getDaftarTunggu(ADMIN, 1, deps())).toMatchObject([{ urutan: 1, player: { id: 12 } }]);
  });

  it("admin removes a participant -> promotion keeps the entry's didaftarkanOleh", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 12, "MID", 1, "admin")] });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.participants.find((p) => p.playerId === 12)).toMatchObject({ didaftarkanOleh: "admin", dariDaftarTunggu: true });
    expect(S.tunggu).toEqual([]);
  });

  it("admin moves a participant MID -> FW -> the MID waiter is promoted, FW waiter is not", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 1, 12, "FW", 0)] });
    const moved = await reg.adminUpdateParticipant(1, 50, "FW", deps());
    expect(moved).toMatchObject({ id: 50, posisiUntukEvent: "FW" });
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ posisiUntukEvent: "MID", dariDaftarTunggu: true });
    expect(ids(tungguEvent())).toEqual([12]);
  });

  it("raising jumlahTim fills every new slot in queue order", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 1, 12, "MID", 2), antre(3, 1, 13, "MID", 3)] });
    await eventService.updateEvent(1, { jumlahTim: 2 }); // MID 2 -> 4
    expect(S.participants.filter((p) => p.dariDaftarTunggu).map((p) => p.playerId)).toEqual([10, 12]);
    expect(ids(tungguEvent())).toEqual([13]);
  });

  it("raising formasi promotes; a change without capacity fields does not touch the queue", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await eventService.updateEvent(1, { judul: "Judul Dummy Baru" });
    expect(S.tunggu).toHaveLength(1);
    await eventService.updateEvent(1, { formasi: "2-3-1" });
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ dariDaftarTunggu: true });
  });

  it("non-football: raising kuota promotes in one queue", async () => {
    reset({ events: [eventTouring()], participants: isi(2, null, 2, 50), tunggu: [antre(1, 2, 10, null, 1), antre(2, 2, 12, null, 2)] });
    await eventService.updateEvent(2, { kuota: 3 });
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ posisiUntukEvent: null, dariDaftarTunggu: true });
    expect(ids(tungguEvent(2))).toEqual([12]);
  });

  it("reopening a closed event (closed -> open) fills free slots", async () => {
    reset({ events: [eventFootball({ status: "closed" })], participants: isi(1, "MID", 1, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await eventService.updateEvent(1, { status: "open" });
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ dariDaftarTunggu: true });
    expect(S.tunggu).toEqual([]);
  });

  it("kapasitasBerubah: only kuota / formasi / jumlahTim that differ", () => {
    const ev = eventFootball();
    expect(eventService.kapasitasBerubah(ev, { judul: "x" })).toBe(false);
    expect(eventService.kapasitasBerubah(ev, { jumlahTim: 1, formasi: "2-2-1" })).toBe(false);
    expect(eventService.kapasitasBerubah(ev, { jumlahTim: 2 })).toBe(true);
    expect(eventService.kapasitasBerubah(eventTouring(), { kuota: 5 })).toBe(true);
  });

  it("jenis cannot change while the event has a waiting list", async () => {
    reset({ tunggu: [antre(1, 1, 10, "MID", 1)] });
    await expectError(eventService.updateEvent(1, { jenis: "non_football", jenisKegiatan: "Touring" }), 409, eventService.MSG_JENIS_DAFTAR_TUNGGU);
  });

  it("past the registration deadline: admin removes a participant -> no promotion", async () => {
    reset({
      events: [eventFootball({ batasDaftar: new Date("2099-05-31T00:00:00Z") })], // NOW is 2099-06-01
      participants: isi(1, "MID", 2, 50),
      tunggu: [antre(1, 1, 10, "MID", 1)],
    });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.participants.some((p) => p.playerId === 10)).toBe(false);
    expect(S.tunggu).toHaveLength(1);
  });

  it("before the registration deadline: admin removes a participant -> promotion", async () => {
    reset({
      events: [eventFootball({ batasDaftar: new Date("2099-06-02T00:00:00Z") })],
      participants: isi(1, "MID", 2, 50),
      tunggu: [antre(1, 1, 10, "MID", 1)],
    });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ dariDaftarTunggu: true });
  });

  it("past the deadline: moving a participant / raising jumlahTim does not promote", async () => {
    const lewat = { batasDaftar: new Date("2099-05-31T00:00:00Z") };
    reset({ events: [eventFootball(lewat)], participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await reg.adminUpdateParticipant(1, 50, "FW", deps());
    expect(S.tunggu).toHaveLength(1);
    // updateEvent uses the real clock: a deadline in the past (2000) blocks it too.
    reset({ events: [eventFootball({ batasDaftar: new Date("2000-01-01T00:00:00Z") })], participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await eventService.updateEvent(1, { jumlahTim: 2 });
    expect(S.tunggu).toHaveLength(1);
  });

  it("status open -> draft fills free slots (draft is before the teams and the deadline)", async () => {
    reset({ participants: isi(1, "MID", 1, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await eventService.updateEvent(1, { status: "draft" });
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ dariDaftarTunggu: true });
    expect(S.tunggu).toEqual([]);
  });

  it("status draft -> open fills free slots; a full position stays queued", async () => {
    reset({
      events: [eventFootball({ status: "draft" })],
      participants: [...isi(1, "MID", 1, 50), ...isi(1, "FW", 1, 60)],
      tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 1, 12, "FW", 2)],
    });
    await eventService.updateEvent(1, { status: "open" });
    expect(S.participants.find((p) => p.playerId === 10)).toMatchObject({ posisiUntukEvent: "MID", dariDaftarTunggu: true });
    expect(ids(tungguEvent())).toEqual([12]);
  });

  it("no promotion after teams are saved (admin removes a participant)", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)], assignments: [{ eventId: 1, playerId: 51 }] });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.participants.some((p) => p.playerId === 10)).toBe(false);
    expect(S.tunggu).toHaveLength(1);
  });

  it.each(["closed", "completed"])("no promotion on a %s event", async (status) => {
    reset({ events: [eventFootball({ status })], participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.tunggu).toHaveLength(1);
    expect(S.participants.some((p) => p.playerId === 10)).toBe(false);
  });

  it("first waiter inactive -> skipped and removed, the next one is promoted", async () => {
    reset({
      players: [pemain(10, { isActive: false }), pemain(12), pemain(50), pemain(51)],
      participants: isi(1, "MID", 2, 50),
      tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 1, 12, "MID", 2)],
    });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.participants.some((p) => p.playerId === 10)).toBe(false);
    expect(S.participants.find((p) => p.playerId === 12)).toMatchObject({ dariDaftarTunggu: true });
    expect(S.tunggu).toEqual([]);
  });

  it("minimum points are not checked again on promotion", async () => {
    reset({ events: [eventFootball({ minPoin: 100 })], participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)], poin: { 10: 0 } });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.participants.some((p) => p.playerId === 10)).toBe(true);
  });

  it("a refused cancel (teams saved) changes nothing", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)], assignments: [{ eventId: 1, playerId: 50 }] });
    await expectError(reg.cancelSelf(memberFor(50), 1, deps()), 409, reg.MSG.TEAMS_DRAWN);
    expect(S.participants).toHaveLength(2);
    expect(S.tunggu).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Manual promotion, admin add, self registration
// ---------------------------------------------------------------------------
describe("jadikanPeserta and other paths that end a waiting entry", () => {
  it("jadikan-peserta works after teams are saved when a slot exists", async () => {
    reset({
      events: [eventFootball({ status: "closed" })],
      participants: isi(1, "MID", 1, 50),
      tunggu: [antre(1, 1, 10, "MID", 1, "self")],
      assignments: [{ eventId: 1, playerId: 50 }],
    });
    const p = await svc.jadikanPeserta(1, 1, deps());
    expect(p).toMatchObject({ playerId: 10, posisiUntukEvent: "MID", didaftarkanOleh: "self", dariDaftarTunggu: true, player: { id: 10 } });
    expect(S.tunggu).toEqual([]);
  });

  it("jadikan-peserta: no slot -> 409, entry kept; other event / unknown entry -> 404; inactive -> 400", async () => {
    midPenuh({ events: [eventFootball(), eventTouring()], tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 2, 12, null, 1)] });
    await expectError(svc.jadikanPeserta(1, 1, deps()), 409, svc.MSG.TIDAK_ADA_SLOT);
    expect(S.tunggu).toHaveLength(2);
    await expectError(svc.jadikanPeserta(1, 2, deps()), 404, svc.MSG.ENTRI_TIDAK_ADA);
    await expectError(svc.jadikanPeserta(1, 999, deps()), 404);
    reset({ players: [pemain(10, { isActive: false })], tunggu: [antre(1, 1, 10, "MID", 1)] });
    await expectError(svc.jadikanPeserta(1, 1, deps()), 400, reg.MSG.PLAYER_INACTIVE);
  });

  it("jadikan-peserta may skip the queue order (admin decision)", async () => {
    reset({ participants: isi(1, "MID", 1, 50), tunggu: [antre(1, 1, 10, "MID", 1), antre(2, 1, 12, "MID", 2)] });
    await svc.jadikanPeserta(1, 2, deps());
    expect(S.participants.some((p) => p.playerId === 12)).toBe(true);
    expect(ids(S.tunggu)).toEqual([10]);
  });

  it("admin adds a waiting player as participant -> entry removed in the same tx, dariDaftarTunggu true", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    const p = await reg.adminAddParticipant(1, 10, "DEF", deps());
    expect(p).toMatchObject({ playerId: 10, posisiUntukEvent: "DEF", didaftarkanOleh: "admin", dariDaftarTunggu: true });
    expect(S.tunggu).toEqual([]);
  });

  it("admin adds a player who is not waiting -> dariDaftarTunggu false", async () => {
    const p = await reg.adminAddParticipant(1, 10, "DEF", deps());
    expect(p.dariDaftarTunggu).toBe(false);
  });

  it("admin add refused (position full) keeps the waiting entry", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    await expectError(reg.adminAddParticipant(1, 10, "MID", deps()), 409);
    expect(S.tunggu).toHaveLength(1);
  });

  it("a waiting member registering for another position with room leaves the queue", async () => {
    reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] });
    const p = await reg.registerSelf(MEMBER, 1, { posisi: "DEF" }, deps());
    expect(p).toMatchObject({ playerId: 10, posisiUntukEvent: "DEF", dariDaftarTunggu: true });
    expect(S.tunggu).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// /quota and /me/profile
// ---------------------------------------------------------------------------
describe("getQuota and getMyProfile additions", () => {
  it("quota: daftarTungguSaya { id, posisi, urutan } and counts per position", async () => {
    midPenuh({ tunggu: [antre(7, 1, 12, "MID", 1), antre(8, 1, 10, "MID", 2), antre(9, 1, 13, "GK", 3)] });
    const q = await reg.getQuota(MEMBER, 1, deps());
    expect(q.daftarTungguSaya).toEqual({ id: 8, posisi: "MID", urutan: 2 });
    expect(q.daftarTunggu).toEqual({ total: 3, perPosisi: { GK: 1, DEF: 0, MID: 2, FW: 0 } });
    const other = await reg.getQuota(memberFor(40), 1, deps());
    expect(other.daftarTungguSaya).toBeNull();
    const unlinked = await reg.getQuota({ id: 4, role: "user", playerId: null }, 1, deps());
    expect(unlinked.daftarTungguSaya).toBeNull();
    expect(JSON.stringify(q)).not.toContain("Pemain Dummy");
  });

  it("quota: non-football perPosisi null", async () => {
    reset({ events: [eventTouring()], tunggu: [antre(1, 2, 10, null, 1)] });
    const q = await reg.getQuota(MEMBER, 2, deps());
    expect(q.daftarTungguSaya).toEqual({ id: 1, posisi: null, urutan: 1 });
    expect(q.daftarTunggu).toEqual({ total: 1, perPosisi: null });
  });

  it("profile: own waiting entries of upcoming non-draft events only, soonest first", async () => {
    reset({
      events: [
        eventFootball({ id: 1, tglEvent: new Date("2099-07-01T00:00:00Z") }),
        eventFootball({ id: 3, judul: "Event Lewat", tglEvent: new Date("2000-01-01T00:00:00Z") }),
        eventFootball({ id: 4, judul: "Event Draft", status: "draft" }),
        eventTouring({ id: 5, judul: "Touring Dulu", tglEvent: new Date("2099-06-20T00:00:00Z") }),
      ],
      tunggu: [
        antre(1, 1, 12, "MID", 1),
        antre(2, 1, 10, "MID", 2),
        antre(3, 3, 10, "MID", 1),
        antre(4, 4, 10, "MID", 1),
        antre(5, 5, 10, null, 1),
      ],
    });
    const profile = await memberService.getMyProfile(MEMBER, { prisma: fakePrisma, now: NOW });
    expect(profile.daftarTunggu).toEqual([
      { eventId: 5, judul: "Touring Dulu", tglEvent: new Date("2099-06-20T00:00:00Z"), status: "open", posisi: null, urutan: 1 },
      { eventId: 1, judul: "Fun Football Dummy", tglEvent: new Date("2099-07-01T00:00:00Z"), status: "open", posisi: "MID", urutan: 2 },
    ]);
  });

  it("profile: empty list when not waiting", async () => {
    const profile = await memberService.getMyProfile(MEMBER, { prisma: fakePrisma, now: NOW });
    expect(profile.daftarTunggu).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// HTTP (server.js)
// ---------------------------------------------------------------------------
const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, TEST_SECRET, { algorithm: "HS256", expiresIn: "1h" });
const as = (userId) => (req) => req.set("Authorization", `Bearer ${token(DEFAULT_USERS.find((u) => u.id === userId))}`);

describe("HTTP routes", () => {
  it("GET /daftar-tunggu: sorted GK, DEF, MID, FW then urutan; no noHp; contract shape", async () => {
    midPenuh({ tunggu: [antre(1, 1, 12, "MID", 1), antre(2, 1, 13, "GK", 5), antre(3, 1, 14, "MID", 0), antre(4, 1, 15, "DEF", 9)] });
    const res = await as(2)(request(app).get("/api/events/1/daftar-tunggu"));
    expect(res.status).toBe(200);
    expect(res.body.data.map((e) => [e.posisi, e.urutan, e.player.id])).toEqual([
      ["GK", 1, 13],
      ["DEF", 1, 15],
      ["MID", 1, 14],
      ["MID", 2, 12],
    ]);
    expect(res.body.data[0]).toEqual({
      id: 2,
      urutan: 1,
      posisi: "GK",
      player: { id: 13, nama: "Pemain Dummy 13" },
      didaftarkanOleh: "self",
      dibuatPada: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toContain("noHp");
    expect(JSON.stringify(res.body)).not.toContain("08000000");
  });

  it("GET /daftar-tunggu on a draft: member 404, admin 200", async () => {
    reset({ events: [eventFootball({ status: "draft" })] });
    expect((await as(2)(request(app).get("/api/events/1/daftar-tunggu"))).status).toBe(404);
    expect((await as(1)(request(app).get("/api/events/1/daftar-tunggu"))).status).toBe(200);
  });

  it("POST /daftar-tunggu (member) -> 201 { data: entri }; body playerId ignored", async () => {
    midPenuh();
    const res = await as(2)(request(app).post("/api/events/1/daftar-tunggu").send({ posisi: "MID", playerId: 12 }));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ urutan: 1, posisi: "MID", player: { id: 10 }, didaftarkanOleh: "self" });
    expect(ids(S.tunggu)).toEqual([10]);
  });

  it("POST /daftar-tunggu with a free slot -> 409 { error }", async () => {
    const res = await as(2)(request(app).post("/api/events/1/daftar-tunggu").send({ posisi: "MID" }));
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: svc.MSG.MASIH_ADA_SLOT });
  });

  it("POST /daftar-tunggu as unverified member -> 403 BELUM_TERVERIFIKASI", async () => {
    midPenuh();
    const res = await as(3)(request(app).post("/api/events/1/daftar-tunggu").send({ posisi: "MID" }));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("BELUM_TERVERIFIKASI");
  });

  it("DELETE /daftar-tunggu (member) -> 200 { data: { success: true } }; again 404", async () => {
    midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1)] });
    const res = await as(2)(request(app).delete("/api/events/1/daftar-tunggu").send({ playerId: 12 }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { success: true } });
    expect((await as(2)(request(app).delete("/api/events/1/daftar-tunggu"))).status).toBe(404);
  });

  it("admin routes: add 201, jadikan-peserta 201 { data: participant }, delete 200", async () => {
    midPenuh();
    const add = await as(1)(request(app).post("/api/events/1/daftar-tunggu/admin").send({ playerId: 12, posisi: "MID" }));
    expect(add.status).toBe(201);
    expect(add.body.data).toMatchObject({ urutan: 1, didaftarkanOleh: "admin", player: { id: 12 } });
    const add2 = await as(1)(request(app).post("/api/events/1/daftar-tunggu/admin").send({ playerId: 13, posisi: "MID" }));
    expect(add2.body.data.urutan).toBe(2);
    // Free a MID slot after teams are saved: no auto promotion, admin promotes manually.
    S.assignments.push({ eventId: 1, playerId: 51 });
    await reg.adminRemoveParticipant(1, 50, deps());
    expect(S.tunggu).toHaveLength(2);
    const naik = await as(1)(request(app).post(`/api/events/1/daftar-tunggu/${add.body.data.id}/jadikan-peserta`));
    expect(naik.status).toBe(201);
    expect(naik.body.data).toMatchObject({ playerId: 12, dariDaftarTunggu: true, posisiUntukEvent: "MID" });
    const full = await as(1)(request(app).post(`/api/events/1/daftar-tunggu/${add2.body.data.id}/jadikan-peserta`));
    expect(full.status).toBe(409);
    const del = await as(1)(request(app).delete(`/api/events/1/daftar-tunggu/${add2.body.data.id}`));
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ data: { success: true } });
    expect(S.tunggu).toEqual([]);
  });

  it.each([
    ["post", "/api/events/1/daftar-tunggu/admin", { playerId: 12, posisi: "MID" }],
    ["delete", "/api/events/1/daftar-tunggu/1", undefined],
    ["post", "/api/events/1/daftar-tunggu/1/jadikan-peserta", undefined],
  ])("member %s %s -> 403, nothing changed", async (method, url, body) => {
    midPenuh({ tunggu: [antre(1, 1, 13, "MID", 1)] });
    let req = as(2)(request(app)[method](url));
    if (body) req = req.send(body);
    const res = await req;
    expect(res.status).toBe(403);
    expect(S.tunggu).toHaveLength(1);
  });

  it("participants list carries dariDaftarTunggu for members (no noHp)", async () => {
    reset({ participants: [{ ...isi(1, "MID", 1, 12)[0], dariDaftarTunggu: true }] });
    const res = await as(2)(request(app).get("/api/events/1/participants"));
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ playerId: 12, dariDaftarTunggu: true });
    expect(res.body.data[0].player).not.toHaveProperty("noHp");
  });

  it("GET /quota over HTTP has daftarTungguSaya and daftarTunggu", async () => {
    midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1)] });
    const res = await as(2)(request(app).get("/api/events/1/quota"));
    expect(res.status).toBe(200);
    expect(res.body.data.daftarTungguSaya).toEqual({ id: 1, posisi: "MID", urutan: 1 });
    expect(res.body.data.daftarTunggu).toEqual({ total: 1, perPosisi: { GK: 0, DEF: 0, MID: 1, FW: 0 } });
  });
});

// ---------------------------------------------------------------------------
// Migration
// ---------------------------------------------------------------------------
describe("migration 20261227090000_daftar_tunggu_event", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261227090000_daftar_tunggu_event";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  it("comes right after keuangan_jurnal", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261226090000_keuangan_jurnal") + 1);
  });

  // Git menyimpan migrasi sebagai LF; checkout Windows (core.autocrlf=true) memberi CRLF, CI Linux LF.
  it("akhir baris konsisten (semua CRLF atau semua LF, tidak campur)", () => {
    const crlf = sql.split("\r\n").length - 1;
    const lf = sql.split("\n").length - 1;
    const crTunggal = sql.split("\r").length - 1 - crlf;
    expect(lf).toBeGreaterThan(0);
    expect(crTunggal).toBe(0);
    expect([0, lf]).toContain(crlf);
  });

  it("only adds: one new column with a default, one new table; nothing dropped or deleted", () => {
    expect(statements.some((s) => /^(DROP|DELETE|UPDATE|TRUNCATE|INSERT)\b/i.test(s))).toBe(false);
    expect(statements.some((s) => /DROP /i.test(s))).toBe(false);
    expect(statements).toContain(`ALTER TABLE "event_participants" ADD COLUMN "dari_daftar_tunggu" BOOLEAN NOT NULL DEFAULT false`);
    const created = statements.filter((s) => s.startsWith("CREATE TABLE")).map((s) => s.match(/^CREATE TABLE "([^"]+)"/)[1]);
    expect(created).toEqual(["daftar_tunggu_event"]);
    const altered = statements.filter((s) => s.startsWith("ALTER TABLE")).map((s) => s.match(/^ALTER TABLE "([^"]+)"/)[1]);
    expect([...new Set(altered)].sort()).toEqual(["daftar_tunggu_event", "event_participants"]);
  });

  it("unique (event_id, player_id), queue index, FKs cascade", () => {
    expect(statements).toContain(`CREATE UNIQUE INDEX "daftar_tunggu_event_event_id_player_id_key" ON "daftar_tunggu_event"("event_id", "player_id")`);
    expect(statements).toContain(`CREATE INDEX "daftar_tunggu_event_event_id_dibuat_pada_id_idx" ON "daftar_tunggu_event"("event_id", "dibuat_pada", "id")`);
    expect(statements).toContain(
      `ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    expect(statements).toContain(
      `ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
  });

  it("has the hand-written CHECK constraints", () => {
    expect(statements).toContain(
      `ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_posisi_check" CHECK ("posisi" IS NULL OR "posisi" IN ('GK', 'DEF', 'MID', 'FW'))`,
    );
    expect(statements).toContain(
      `ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_didaftarkan_oleh_check" CHECK ("didaftarkan_oleh" IN ('self', 'admin'))`,
    );
  });
});

// ---------------------------------------------------------------------------
// Guard: every write path locks the event row before touching the waiting list
// ---------------------------------------------------------------------------
describe("lockEvent before daftarTungguEvent (race guard)", () => {
  const linkedAdmin = { id: 9, role: "admin", playerId: 10, terverifikasi: true };
  const cases = [
    ["masukSendiri", () => midPenuh(), () => svc.masukSendiri(MEMBER, 1, { posisi: "MID" }, deps())],
    ["keluarSendiri", () => midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1)] }), () => svc.keluarSendiri(MEMBER, 1, deps())],
    ["masukOlehAdmin", () => midPenuh(), () => svc.masukOlehAdmin(1, { playerId: 10, posisi: "MID" }, deps())],
    ["hapusOlehAdmin", () => midPenuh({ tunggu: [antre(1, 1, 10, "MID", 1)] }), () => svc.hapusOlehAdmin(1, 1, deps())],
    ["jadikanPeserta", () => reset({ participants: isi(1, "MID", 1, 50), tunggu: [antre(1, 1, 10, "MID", 1)] }), () => svc.jadikanPeserta(1, 1, deps())],
    ["cancelSelf", () => reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] }), () => reg.cancelSelf(memberFor(50), 1, deps())],
    ["adminRemoveParticipant", () => reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] }), () => reg.adminRemoveParticipant(1, 50, deps())],
    ["adminUpdateParticipant", () => reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] }), () => reg.adminUpdateParticipant(1, 50, "FW", deps())],
    ["adminAddParticipant", () => reset({ tunggu: [antre(1, 1, 10, "MID", 1)] }), () => reg.adminAddParticipant(1, 10, "DEF", deps())],
    ["registerSelf", () => reset({ tunggu: [antre(1, 1, 10, "MID", 1)] }), () => reg.registerSelf(linkedAdmin, 1, { posisi: "DEF" }, deps())],
    ["updateEvent", () => reset({ participants: isi(1, "MID", 2, 50), tunggu: [antre(1, 1, 10, "MID", 1)] }), () => eventService.updateEvent(1, { jumlahTim: 2 })],
  ];

  it.each(cases)("%s: lock first, then the waiting list", async (_name, setup, run) => {
    setup();
    await run();
    const firstLock = S.log.indexOf("lock");
    const firstDt = S.log.findIndex((x) => x.startsWith("dt:"));
    expect(firstLock).toBeGreaterThanOrEqual(0);
    expect(firstDt).toBeGreaterThan(firstLock);
  });
});
