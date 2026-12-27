/**
 * F4 (penguji): gaps not covered by pointService.test.js.
 *
 * No database. A richer in-memory fake Prisma is used:
 * - several events, participants, players and ledger rows;
 * - `where` filters (OR, relation `event`/`event.is`, not/gte/lt/in) are
 *   evaluated, so the leaderboard and profile run on real sums;
 * - $queryRaw `SELECT ... FOR UPDATE` takes a real per-event mutex held until
 *   the transaction ends, and every tx method yields to the event loop, so two
 *   concurrent transactions interleave exactly where a missing lock would hurt;
 * - every write records whether the writer held the event row lock.
 * All names are dummy data ("Pemain ...").
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import pointService from "../services/pointService";
import eventService from "../services/eventService";
import registrationService from "../services/registrationService";
import memberService from "../services/memberService";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const { tandaiKehadiran, konfirmasiKehadiran, getKehadiran, getLeaderboard, MSG, ALASAN } = pointService;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, "..");

const NOW = new Date("2026-06-10T12:00:00Z");
const PAST = new Date("2026-06-07T23:00:00Z"); // Minggu 06:00 WIB
const ADMIN = { id: 1, role: "admin", playerId: null };
const ADMIN2 = { id: 2, role: "admin", playerId: null };

const eventDummy = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  jenisKegiatan: null,
  status: "closed",
  tglEvent: PAST,
  batasDaftar: null,
  nilaiPoin: 10,
  kuota: null,
  jumlahTim: 2,
  formasi: "2-2-1",
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  ...over,
});

const peserta = (id, playerId, over = {}) => ({
  id,
  eventId: 1,
  playerId,
  posisiUntukEvent: "MID",
  didaftarkanOleh: "admin",
  hadir: null,
  hadirDitandaiPada: null,
  hadirDitandaiOleh: null,
  ...over,
});

const pemain = (id, over = {}) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `0800000000${String(id).padStart(2, "0")}`,
  tglBergabung: new Date("2025-01-01T00:00:00Z"),
  posisiDefault: "MID",
  skillPot: 2,
  isActive: true,
  ...over,
});

const tick = () => new Promise((r) => setImmediate(r));
const clone = (v) => structuredClone(v);
const timeOf = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

// ---------------------------------------------------------------------------
// Fake Prisma with row locks
// ---------------------------------------------------------------------------
function makeDb({ events = [eventDummy()], participants = [], ledger = [], players = [11, 12, 13].map((i) => pemain(i)), lockEnabled = true } = {}) {
  const state = {
    events: new Map(events.map((e) => [e.id, { ...e }])),
    participants: participants.map((p) => ({ ...p })),
    ledger: ledger.map((r, i) => ({ id: i + 1, createdAt: NOW, dibuatOleh: null, alasan: null, ...r })),
    players: new Map(players.map((p) => [p.id, { ...p }])),
    nextParticipantId: 1000,
    unlockedWrites: [],
    ledgerWrites: [], // { held: boolean, eventId }
  };
  const locks = new Map();
  let txSeq = 0;

  function matchScalar(val, cond) {
    if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
      for (const op of Object.keys(cond)) {
        if (!["not", "gte", "lt", "in"].includes(op)) throw new Error(`fake: unsupported operator ${op}`);
      }
      if ("not" in cond) {
        if (cond.not === null ? val === null || val === undefined : val === cond.not) return false;
      }
      if ("gte" in cond && !(timeOf(val) >= timeOf(cond.gte))) return false;
      if ("lt" in cond && !(timeOf(val) < timeOf(cond.lt))) return false;
      if ("in" in cond && !cond.in.includes(val)) return false;
      return true;
    }
    if (cond === null) return val === null || val === undefined;
    return val === cond;
  }
  function matchRow(row, where) {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (k === "OR") {
        if (!v.some((w) => matchRow(row, w))) return false;
      } else if (k === "AND") {
        if (!v.every((w) => matchRow(row, w))) return false;
      } else if (k === "user") {
        // to-one relation filter { user: { is: null | where } } (row.user: linked account or absent)
        const u = row.user || null;
        if (v.is === null ? u !== null : !(u && matchRow(u, v.is))) return false;
      } else if (k === "event") {
        const ev = state.events.get(row.eventId);
        if (!ev || !matchRow(ev, v.is || v)) return false;
      } else if (!matchScalar(row[k], v)) {
        return false;
      }
    }
    return true;
  }
  function groupBy(rows, { by, where, _sum, _count }) {
    const key = by[0];
    const groups = new Map();
    for (const r of rows.filter((x) => matchRow(x, where))) {
      const g = groups.get(r[key]) || { [key]: r[key], sum: 0, n: 0 };
      g.sum += r.poin || 0;
      g.n += 1;
      groups.set(r[key], g);
    }
    return [...groups.values()].map((g) => ({
      [key]: g[key],
      ...(_sum ? { _sum: { poin: g.sum } } : {}),
      ...(_count ? { _count: { _all: g.n } } : {}),
    }));
  }
  const withPlayer = (p) => ({ ...p, player: state.players.has(p.playerId) ? { ...state.players.get(p.playerId) } : null });

  async function acquire(ctx, id) {
    if (!ctx) throw new Error("fake: FOR UPDATE outside a transaction");
    if (lockEnabled) {
      for (;;) {
        const l = locks.get(id);
        if (!l || l.owner === ctx) break;
        await l.done;
      }
      if (!locks.has(id)) {
        let resolve;
        const done = new Promise((r) => (resolve = r));
        locks.set(id, { owner: ctx, done, resolve });
      }
    }
    ctx.held.add(id);
  }
  function release(ctx) {
    for (const id of ctx.held) {
      const l = locks.get(id);
      if (l && l.owner === ctx) {
        locks.delete(id);
        l.resolve();
      }
    }
  }
  const snapshotOf = () => ({ participants: clone(state.participants), ledger: clone(state.ledger), events: clone([...state.events]) });
  const noteWrite = (ctx, what, eventId) => {
    if (!ctx || !ctx.held.has(eventId)) state.unlockedWrites.push({ what, eventId });
    // Snapshot lazily at the first write (made under the row lock), so a
    // transaction that fails before writing never clobbers another one.
    if (ctx && !ctx.snapshot) ctx.snapshot = snapshotOf();
  };

  function client(ctx) {
    const y = async () => {
      if (ctx) await tick();
    };
    return {
      $queryRaw: vi.fn(async (_strings, eventId) => {
        await acquire(ctx, eventId);
        await y();
        return state.events.has(eventId) ? [{ id: eventId }] : [];
      }),
      event: {
        findUnique: vi.fn(async ({ where }) => {
          await y();
          const e = state.events.get(where.id);
          return e ? { ...e } : null;
        }),
        update: vi.fn(async ({ where, data }) => {
          await y();
          noteWrite(ctx, "event.update", where.id);
          const e = { ...state.events.get(where.id), ...data };
          state.events.set(where.id, e);
          return { ...e };
        }),
        delete: vi.fn(async ({ where }) => {
          await y();
          noteWrite(ctx, "event.delete", where.id);
          state.events.delete(where.id);
          state.participants = state.participants.filter((p) => p.eventId !== where.id);
          return {};
        }),
      },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: {
        findMany: vi.fn(async ({ where }) => {
          await y();
          return state.participants.filter((p) => matchRow(p, where)).map(withPlayer);
        }),
        findUnique: vi.fn(async ({ where }) => {
          await y();
          const k = where.eventId_playerId;
          const p = k
            ? state.participants.find((x) => x.eventId === k.eventId && x.playerId === k.playerId)
            : state.participants.find((x) => x.id === where.id);
          return p ? { ...p } : null;
        }),
        create: vi.fn(async ({ data }) => {
          await y();
          noteWrite(ctx, "eventParticipant.create", data.eventId);
          const row = { id: state.nextParticipantId++, hadir: null, hadirDitandaiPada: null, hadirDitandaiOleh: null, ...data };
          state.participants.push(row);
          return withPlayer(row);
        }),
        update: vi.fn(async ({ where, data }) => {
          await y();
          const p = state.participants.find((x) => x.id === where.id);
          noteWrite(ctx, "eventParticipant.update", p.eventId);
          Object.assign(p, data);
          return withPlayer(p);
        }),
        updateMany: vi.fn(async ({ where, data }) => {
          await y();
          noteWrite(ctx, "eventParticipant.updateMany", where.eventId);
          const rows = state.participants.filter((p) => matchRow(p, where));
          rows.forEach((p) => Object.assign(p, data));
          return { count: rows.length };
        }),
        delete: vi.fn(async ({ where }) => {
          await y();
          const p = state.participants.find((x) => x.id === where.id);
          if (!p) throw Object.assign(new Error("not found"), { code: "P2025" });
          noteWrite(ctx, "eventParticipant.delete", p.eventId);
          state.participants = state.participants.filter((x) => x.id !== where.id);
          return { id: where.id };
        }),
        groupBy: vi.fn(async (args) => {
          await y();
          return groupBy(state.participants, args);
        }),
        // Keputusan T7 delete guard: paid participants of the event.
        count: vi.fn(async ({ where }) => {
          await y();
          return state.participants.filter((p) => matchRow(p, where)).length;
        }),
      },
      teamAssignment: { count: vi.fn(async () => 0), deleteMany: vi.fn(async () => ({ count: 0 })) },
      player: {
        findUnique: vi.fn(async ({ where, select }) => {
          await y();
          const p = state.players.get(where.id);
          if (!p) return null;
          if (select && select.participants) {
            // Profile select (memberService.PROFILE_SELECT)
            const out = {};
            for (const k of Object.keys(select)) if (select[k] === true) out[k] = p[k];
            out.participants = state.participants
              .filter((x) => x.playerId === p.id)
              .map((x) => ({
                eventId: x.eventId,
                posisiUntukEvent: x.posisiUntukEvent,
                hadir: x.hadir,
                event: { ...state.events.get(x.eventId), _count: { assignments: 0 } },
              }));
            out.assignments = [];
            return out;
          }
          return { ...p };
        }),
        findMany: vi.fn(async ({ where }) => {
          await y();
          return [...state.players.values()]
            .filter((p) => matchRow(p, where))
            .map((p) => ({ id: p.id, nama: p.nama, isActive: p.isActive }));
        }),
      },
      // F5b: no matches / goals / MOTM in these tests
      pertandingan: { count: vi.fn(async () => 0) },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
      // Keuangan: no journal, so delete is not locked.
      jurnal: { findFirst: vi.fn(async () => null), count: vi.fn(async () => 0) },
      // Keputusan T7: no rekap rows, so delete is not locked.
      rekapKeuanganEvent: { count: vi.fn(async () => 0) },
      pointTransaction: {
        groupBy: vi.fn(async (args) => {
          await y();
          return groupBy(state.ledger, args);
        }),
        count: vi.fn(async ({ where }) => {
          await y();
          return state.ledger.filter((r) => matchRow(r, where)).length;
        }),
        createMany: vi.fn(async ({ data }) => {
          await y();
          for (const d of data) {
            state.ledgerWrites.push({ held: Boolean(ctx && ctx.held.has(d.eventId)), eventId: d.eventId });
            noteWrite(ctx, "pointTransaction.createMany", d.eventId);
            state.ledger.push({ id: state.ledger.length + 1, createdAt: NOW, ...d });
          }
          return { count: data.length };
        }),
      },
    };
  }

  const prisma = client(null);
  prisma.$transaction = vi.fn(async (fn) => {
    const ctx = { id: ++txSeq, held: new Set(), snapshot: null };
    try {
      return await fn(client(ctx));
    } catch (err) {
      // Rollback (state as of this transaction's first write).
      if (ctx.snapshot) {
        state.participants = ctx.snapshot.participants;
        state.ledger = ctx.snapshot.ledger;
        state.events = new Map(ctx.snapshot.events);
      }
      throw err;
    } finally {
      release(ctx);
    }
  });

  const saldo = (playerId, eventId = 1) =>
    state.ledger.filter((r) => r.playerId === playerId && r.eventId === eventId).reduce((s, r) => s + r.poin, 0);
  const hadirOf = (participantId) => state.participants.find((p) => p.id === participantId).hadir;
  return { prisma, state, saldo, hadirOf, deps: { prisma, now: NOW } };
}

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

const body = (...pairs) => ({ kehadiran: pairs.map(([participantId, hadir]) => ({ participantId, hadir })) });

let savedDb;
beforeEach(() => {
  savedDb = eventService.db;
});
afterEach(() => {
  eventService.db = savedDb;
});

// ---------------------------------------------------------------------------
// 1. Every ledger write goes through rekonsiliasiPoinEvent under the lock
// ---------------------------------------------------------------------------
describe("ledger writes only under the event row lock (static + runtime)", () => {
  const sources = () => {
    const files = [
      ...fs.readdirSync(path.join(BACKEND, "services")).filter((f) => f.endsWith(".js")).map((f) => path.join("services", f)),
      ...(fs.existsSync(path.join(BACKEND, "middleware"))
        ? fs.readdirSync(path.join(BACKEND, "middleware")).filter((f) => f.endsWith(".js")).map((f) => path.join("middleware", f))
        : []),
      "server.js",
    ];
    return files.map((f) => ({ file: f.replace(/\\/g, "/"), src: fs.readFileSync(path.join(BACKEND, f), "utf8") }));
  };
  const WRITE = /pointTransaction\s*\.\s*(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/g;

  it("only pointService writes point_transactions, with exactly one createMany", () => {
    const hits = sources().flatMap(({ file, src }) => [...src.matchAll(WRITE)].map((m) => `${file}:${m[1]}`));
    expect(hits).toEqual(["services/pointService.js:createMany"]);
  });

  it("that single write sits inside rekonsiliasiPoinEvent", () => {
    const src = fs.readFileSync(path.join(BACKEND, "services/pointService.js"), "utf8");
    const start = src.indexOf("async function rekonsiliasiPoinEvent(");
    const end = src.indexOf("\nasync function ", start + 1);
    expect(start).toBeGreaterThan(-1);
    expect(src.slice(start, end)).toMatch(WRITE);
  });

  it("rekonsiliasiPoinEvent is called only from tandaiKehadiran, konfirmasiKehadiran and eventService.updateEvent", () => {
    const calls = sources().flatMap(({ file, src }) =>
      [...src.matchAll(/rekonsiliasiPoinEvent\s*\(/g)]
        .filter((m) => !/function\s+$/.test(src.slice(Math.max(0, m.index - 20), m.index)))
        .map(() => file),
    );
    expect(calls.sort()).toEqual(["services/eventService.js", "services/pointService.js", "services/pointService.js"]);
  });

  it("raw SQL writes to point_transactions do not exist", () => {
    const hits = sources().filter(({ src }) => /(insert\s+into|update|delete\s+from)\s+"?point_transactions/i.test(src));
    expect(hits.map((h) => h.file)).toEqual([]);
  });

  it("runtime: every ledger row written by mark / confirm / nilaiPoin change was written holding the lock", async () => {
    const db = makeDb({ participants: [peserta(101, 11), peserta(102, 12)] });
    eventService.db = db.prisma;
    await tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps);
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await tandaiKehadiran(ADMIN, 1, body([102, true]), db.deps);
    await eventService.updateEvent(1, { nilaiPoin: 20 }, ADMIN);
    expect(db.state.ledgerWrites.length).toBeGreaterThan(0);
    expect(db.state.ledgerWrites.every((w) => w.held)).toBe(true);
    expect(db.state.unlockedWrites).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 2. Concurrency (two transactions at the same time)
// ---------------------------------------------------------------------------
describe("concurrent requests", () => {
  const dua = () => [peserta(101, 11, { hadir: true }), peserta(102, 12, { hadir: true })];

  it("control: without the row lock the fake really double-counts (proves the test can fail)", async () => {
    const db = makeDb({ participants: dua(), lockEnabled: false });
    await Promise.all([konfirmasiKehadiran(ADMIN, 1, db.deps), konfirmasiKehadiran(ADMIN2, 1, db.deps)]);
    expect(db.saldo(11)).toBe(20);
  });

  it("two confirmations at once -> points written once", async () => {
    const db = makeDb({ participants: dua() });
    const [a, b] = await Promise.all([konfirmasiKehadiran(ADMIN, 1, db.deps), konfirmasiKehadiran(ADMIN2, 1, db.deps)]);
    expect(db.saldo(11)).toBe(10);
    expect(db.saldo(12)).toBe(10);
    expect(db.state.ledger).toHaveLength(2);
    expect(a.transaksiBaru + b.transaksiBaru).toBe(2);
    // The first confirmation wins and is not overwritten.
    expect(db.state.events.get(1).kehadiranDikonfirmasiOleh).toBe(1);
  });

  it("two identical PUTs at once on a confirmed event -> one row", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: false })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await Promise.all([
      tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps),
      tandaiKehadiran(ADMIN2, 1, body([101, true]), db.deps),
    ]);
    expect(db.saldo(11)).toBe(10);
    expect(db.state.ledger).toHaveLength(1);
  });

  it("opposite PUTs at once -> ledger matches the hadir value that won", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: false })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await Promise.all([
      tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps),
      tandaiKehadiran(ADMIN2, 1, body([101, false]), db.deps),
    ]);
    expect(db.saldo(11)).toBe(db.hadirOf(101) ? 10 : 0);
  });

  it("PUT and nilaiPoin change at once -> ledger equals the final target", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: false }), peserta(102, 12, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await Promise.all([
      tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps),
      eventService.updateEvent(1, { nilaiPoin: 30 }, ADMIN2),
    ]);
    expect(db.state.events.get(1).nilaiPoin).toBe(30);
    expect(db.saldo(11)).toBe(30);
    expect(db.saldo(12)).toBe(30);
  });

  it("confirmation and admin remove at once -> either removed before (no points) or 409 after", async () => {
    const db = makeDb({ participants: dua() });
    const [conf, rem] = await Promise.allSettled([
      konfirmasiKehadiran(ADMIN, 1, db.deps),
      registrationService.adminRemoveParticipant(1, 102, db.deps),
    ]);
    expect(conf.status).toBe("fulfilled");
    const stillThere = db.state.participants.some((p) => p.id === 102);
    if (rem.status === "fulfilled") {
      expect(stillThere).toBe(false);
      expect(db.saldo(12)).toBe(0);
    } else {
      expect(rem.reason).toMatchObject({ status: 409, message: MSG.PARTICIPANT_HAS_POINTS });
      expect(db.saldo(12)).toBe(10);
    }
    expect(db.state.unlockedWrites).toEqual([]);
  });

  it("confirmation and deleteEvent at once -> never a deleted event with ledger rows", async () => {
    const db = makeDb({ participants: dua() });
    eventService.db = db.prisma;
    const [conf, del] = await Promise.allSettled([konfirmasiKehadiran(ADMIN, 1, db.deps), eventService.deleteEvent(1)]);
    if (del.status === "fulfilled") {
      expect(conf.status).toBe("rejected");
      expect(db.state.ledger).toEqual([]);
    } else {
      expect(del.reason).toMatchObject({ status: 409 });
      expect(db.state.events.has(1)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Sequences: ledger total always equals the final target
// ---------------------------------------------------------------------------
describe("sequence: mark -> confirm -> correct false -> change nilaiPoin -> correct true", () => {
  it("ledger total = final target at every step, rows have the right alasan", async () => {
    const db = makeDb({ participants: [peserta(101, 11), peserta(102, 12)] });
    eventService.db = db.prisma;

    await tandaiKehadiran(ADMIN, 1, body([101, true], [102, true]), db.deps);
    expect(db.state.ledger).toEqual([]);

    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect([db.saldo(11), db.saldo(12)]).toEqual([10, 10]);

    await tandaiKehadiran(ADMIN, 1, body([101, false]), db.deps);
    expect([db.saldo(11), db.saldo(12)]).toEqual([0, 10]);

    await eventService.updateEvent(1, { nilaiPoin: 25 }, ADMIN);
    expect([db.saldo(11), db.saldo(12)]).toEqual([0, 25]);

    await tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps);
    expect([db.saldo(11), db.saldo(12)]).toEqual([25, 25]);

    // Repeating everything writes nothing new.
    const n = db.state.ledger.length;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await tandaiKehadiran(ADMIN, 1, body([101, true], [102, true]), db.deps);
    await eventService.updateEvent(1, { nilaiPoin: 25 }, ADMIN);
    expect(db.state.ledger).toHaveLength(n);

    expect(db.state.ledger.map((r) => [r.playerId, r.poin, r.alasan])).toEqual([
      [11, 10, ALASAN.KEHADIRAN],
      [12, 10, ALASAN.KEHADIRAN],
      [11, -10, ALASAN.KOREKSI],
      [12, 15, ALASAN.KOREKSI],
      // saldo was 0 again, so this counts as a fresh attendance row
      [11, 25, ALASAN.KEHADIRAN],
    ]);
  });

  it("nilaiPoin as a numeric string from the form is reconciled like a number", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await eventService.updateEvent(1, { nilaiPoin: "12" }, ADMIN);
    expect(db.saldo(11)).toBe(12);
  });

  it("nilaiPoin lowered to 0 after confirmation brings everyone back to 0 (hadir stays)", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true }), peserta(102, 12, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await eventService.updateEvent(1, { nilaiPoin: 0 }, ADMIN);
    expect([db.saldo(11), db.saldo(12)]).toEqual([0, 0]);
    expect(db.hadirOf(101)).toBe(true);
  });

  it("invalid nilaiPoin on a confirmed event -> 400 and the ledger is untouched", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    for (const v of [-5, "abc", 1.5]) {
      await expect(eventService.updateEvent(1, { nilaiPoin: v }, ADMIN)).rejects.toMatchObject({ status: 400 });
    }
    expect(db.saldo(11)).toBe(10);
    expect(db.state.ledger).toHaveLength(1);
  });

  it("status change + nilaiPoin change in one PUT after confirmation: 409 and nothing written", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await expectError(eventService.updateEvent(1, { status: "open", nilaiPoin: 50 }, ADMIN), 409, MSG.STATUS_AFTER_CONFIRM);
    expect(db.state.events.get(1).nilaiPoin).toBe(10);
    expect(db.saldo(11)).toBe(10);
  });

  it("closed <-> completed is still allowed after confirmation", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await eventService.updateEvent(1, { status: "completed" }, ADMIN);
    await eventService.updateEvent(1, { status: "closed" }, ADMIN);
    expect(db.state.events.get(1).status).toBe("closed");
    expect(db.saldo(11)).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// 4. Edge cases: nilaiPoin 0, inactive player, non-football
// ---------------------------------------------------------------------------
describe("edge cases", () => {
  it("nilaiPoin 0: confirmation writes nothing, but attendance counts on the leaderboard", async () => {
    const db = makeDb({ events: [eventDummy({ nilaiPoin: 0 })], participants: [peserta(101, 11, { hadir: true })] });
    const r = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(r.transaksiBaru).toBe(0);
    expect(r.nilaiPoin).toBe(0);
    expect(db.state.ledger).toEqual([]);
    const lb = await getLeaderboard({}, db.deps);
    expect(lb.peringkat).toEqual([{ rank: 1, playerId: 11, nama: "Pemain 11", totalPoin: 0, jumlahHadir: 1 }]);
  });

  it("nilaiPoin null (old event) is treated as 0", async () => {
    const db = makeDb({ events: [eventDummy({ nilaiPoin: null })], participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(db.state.ledger).toEqual([]);
  });

  it("inactive player: points are still recorded, but the player is hidden from the leaderboard", async () => {
    const db = makeDb({
      participants: [peserta(101, 11, { hadir: true }), peserta(102, 12, { hadir: true })],
      players: [pemain(11), pemain(12, { isActive: false })],
    });
    const r = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(db.saldo(12)).toBe(10);
    expect(r.peserta.find((p) => p.playerId === 12)).toMatchObject({ playerAktif: false, poin: 10, hadir: true });
    const lb = await getLeaderboard({}, db.deps);
    expect(lb.peringkat.map((x) => x.playerId)).toEqual([11]);
  });

  it("unverified self-registered player (added by an admin): points recorded, hidden from the leaderboard until verified", async () => {
    const unverified = { daftarMandiri: true, disetujuiPada: null, isActive: true };
    const db = makeDb({
      participants: [peserta(101, 11, { hadir: true }), peserta(102, 12, { hadir: true }), peserta(103, 13, { hadir: true })],
      players: [
        pemain(11),
        pemain(12, { user: unverified }),
        pemain(13, { user: { daftarMandiri: false, disetujuiPada: null, isActive: true } }),
      ],
    });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(db.saldo(12)).toBe(10);
    let lb = await getLeaderboard({}, db.deps);
    expect(lb.peringkat.map((x) => x.playerId).sort()).toEqual([11, 13]);
    // explicit member view: same; admin view (sembunyikanUnverified false): every active player
    lb = await getLeaderboard({}, db.deps, { sembunyikanUnverified: true });
    expect(lb.peringkat.map((x) => x.playerId).sort()).toEqual([11, 13]);
    lb = await getLeaderboard({}, db.deps, { sembunyikanUnverified: false });
    expect(lb.peringkat.map((x) => x.playerId).sort()).toEqual([11, 12, 13]);
    // deactivated but never verified: still hidden
    db.state.players.get(12).user = { ...unverified, isActive: false };
    lb = await getLeaderboard({}, db.deps);
    expect(lb.peringkat.map((x) => x.playerId)).not.toContain(12);
    // admin: only the account is deactivated, the player row is active -> listed
    lb = await getLeaderboard({}, db.deps, { sembunyikanUnverified: false });
    expect(lb.peringkat.map((x) => x.playerId)).toContain(12);
    // verified -> listed
    db.state.players.get(12).user = { ...unverified, disetujuiPada: NOW };
    lb = await getLeaderboard({}, db.deps);
    expect(lb.peringkat.map((x) => x.playerId).sort()).toEqual([11, 12, 13]);
  });

  it("non-football event without positions: mark, confirm and leaderboard", async () => {
    const db = makeDb({
      events: [eventDummy({ jenis: "non_football", jenisKegiatan: "Touring Dummy", formasi: null, jumlahTim: null, nilaiPoin: 7 })],
      participants: [peserta(101, 11, { posisiUntukEvent: null }), peserta(102, 12, { posisiUntukEvent: null })],
    });
    await tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps);
    const r = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(r.peserta.map((p) => p.posisiUntukEvent)).toEqual([null, null]);
    expect(r.ringkasan).toEqual({ total: 2, hadir: 1, tidakHadir: 1, belumDitandai: 0 });
    expect([db.saldo(11), db.saldo(12)]).toEqual([7, 0]);
  });

  it("confirming an event without participants -> 409 (R4), event stays unconfirmed and deletable", async () => {
    const db = makeDb({ participants: [] });
    eventService.db = db.prisma;
    await expectError(konfirmasiKehadiran(ADMIN, 1, db.deps), 409, "Cannot confirm attendance for an event without participants.");
    expect(db.state.events.get(1).kehadiranDikonfirmasiPada ?? null).toBeNull();
    expect(db.state.ledger).toEqual([]);
    expect(db.state.unlockedWrites).toEqual([]);
    await expect(eventService.deleteEvent(1)).resolves.toEqual({ success: true });
  });

  it("re-confirming after every participant was removed -> 409; deleteEvent still 409 (confirmed)", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: false })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await registrationService.adminRemoveParticipant(1, 101, db.deps);
    await expectError(konfirmasiKehadiran(ADMIN, 1, db.deps), 409, MSG.CONFIRM_NO_PARTICIPANTS);
    expect(db.state.events.get(1).kehadiranDikonfirmasiPada).toEqual(NOW);
    await expectError(eventService.deleteEvent(1), 409, MSG.EVENT_HAS_POINTS);
  });

  it("PUT with a valid item followed by an unknown participant rolls back the valid update", async () => {
    const db = makeDb({ participants: [peserta(101, 11)] });
    await expectError(tandaiKehadiran(ADMIN, 1, body([101, true], [999, true]), db.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
    expect(db.hadirOf(101)).toBeNull();
  });

  it("PUT with a huge participantId (beyond INT4) -> 404, no DB error", async () => {
    const db = makeDb({ participants: [peserta(101, 11)] });
    await expectError(tandaiKehadiran(ADMIN, 1, body([3_000_000_000, true]), db.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
  });

  it.each([
    ["no kehadiran key", {}],
    ["kehadiran is an object", { kehadiran: { participantId: 1, hadir: true } }],
    ["participantId 0", body([0, true])],
    ["participantId negative", body([-1, true])],
    ["participantId float", body([1.5, true])],
    ["hadir as string 'true'", { kehadiran: [{ participantId: 1, hadir: "true" }] }],
    ["hadir 1", { kehadiran: [{ participantId: 1, hadir: 1 }] }],
    ["item null", { kehadiran: [null] }],
  ])("bad body (%s) -> 400 before any lock", async (_l, b) => {
    const db = makeDb({ participants: [peserta(1, 11)] });
    await expectError(tandaiKehadiran(ADMIN, 1, b, db.deps), 400);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("exactly 500 items is accepted by the parser", () => {
    const list = Array.from({ length: 500 }, (_, i) => ({ participantId: i + 1, hadir: true }));
    expect(pointService.parseKehadiranBody({ kehadiran: list })).toHaveLength(500);
  });
});

// ---------------------------------------------------------------------------
// 5. Admin adds a participant after confirmation
// ---------------------------------------------------------------------------
describe("participant added after confirmation", () => {
  it("starts unmarked, gets no points until marked; re-confirm makes them absent; mark true gives points", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);

    const added = await registrationService.adminAddParticipant(1, 12, "DEF", db.deps);
    expect(added.hadir).toBeNull();
    expect(db.saldo(12)).toBe(0);

    const view = await getKehadiran(1, db.deps);
    expect(view.kehadiranDikonfirmasi).toBe(true);
    expect(view.ringkasan.belumDitandai).toBe(1);

    const r = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(r.transaksiBaru).toBe(0);
    expect(db.hadirOf(added.id)).toBe(false);

    await tandaiKehadiran(ADMIN, 1, body([added.id, true]), db.deps);
    expect(db.saldo(12)).toBe(10);
    expect(db.saldo(11)).toBe(10);
  });

  it("marking the added participant before re-confirming also gives points right away", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const added = await registrationService.adminAddParticipant(1, 13, "GK", db.deps);
    const r = await tandaiKehadiran(ADMIN, 1, body([added.id, true]), db.deps);
    expect(r.transaksiBaru).toBe(1);
    expect(db.saldo(13)).toBe(10);
  });

  it("a participant added after confirmation (by mistake) can be removed while unmarked and without points (S2)", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const added = await registrationService.adminAddParticipant(1, 12, "DEF", db.deps);
    await expect(registrationService.adminRemoveParticipant(1, added.id, db.deps)).resolves.toEqual({ success: true });
    expect(db.state.participants.map((p) => p.id)).toEqual([101]);
    expect(db.saldo(11)).toBe(10);
    expect(db.state.unlockedWrites).toEqual([]);
  });

  it("added after confirmation and marked hadir true -> 409; corrected to false -> still 409 (ledger rows exist)", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const added = await registrationService.adminAddParticipant(1, 12, "DEF", db.deps);
    await tandaiKehadiran(ADMIN, 1, body([added.id, true]), db.deps);
    await expectError(registrationService.adminRemoveParticipant(1, added.id, db.deps), 409, MSG.PARTICIPANT_HAS_POINTS);
    await tandaiKehadiran(ADMIN, 1, body([added.id, false]), db.deps);
    expect(db.saldo(12)).toBe(0);
    await expectError(registrationService.adminRemoveParticipant(1, added.id, db.deps), 409, MSG.PARTICIPANT_HAS_POINTS);
    expect(db.state.participants.some((p) => p.id === added.id)).toBe(true);
  });

  it("added after confirmation, re-confirmed (hadir false, no rows) -> can be removed", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const added = await registrationService.adminAddParticipant(1, 12, "DEF", db.deps);
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(db.hadirOf(added.id)).toBe(false);
    await expect(registrationService.adminRemoveParticipant(1, added.id, db.deps)).resolves.toEqual({ success: true });
  });

  it("member cancelSelf after confirmation stays 409 even without points", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await registrationService.adminAddParticipant(1, 12, "DEF", db.deps);
    await expect(registrationService.cancelSelf({ id: 7, role: "user", playerId: 12 }, 1, db.deps)).rejects.toMatchObject({ status: 409 });
    expect(db.state.participants.some((p) => p.playerId === 12)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 6. Member profile
// ---------------------------------------------------------------------------
describe("member profile (getMyProfile)", () => {
  const twoEvents = () => [
    eventDummy({ id: 1, judul: "Event Dummy A", nilaiPoin: 10 }),
    eventDummy({ id: 2, judul: "Event Dummy B", nilaiPoin: 5, tglEvent: new Date("2026-06-01T23:00:00Z") }),
  ];

  it("hadir is hidden before confirmation and shown after; totalPoin sums all events", async () => {
    const db = makeDb({
      events: twoEvents(),
      participants: [peserta(101, 11), peserta(102, 12), peserta(201, 11, { eventId: 2 })],
    });
    await tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps);
    await tandaiKehadiran(ADMIN, 2, body([201, true]), db.deps);

    let prof = await memberService.getMyProfile({ id: 50, role: "user", playerId: 11 }, { prisma: db.prisma });
    expect(prof.totalPoin).toBe(0);
    expect(prof.events.map((e) => [e.eventId, e.kehadiranDikonfirmasi, e.hadir, e.poin])).toEqual([
      [1, false, null, 0],
      [2, false, null, 0],
    ]);

    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await konfirmasiKehadiran(ADMIN, 2, db.deps);
    prof = await memberService.getMyProfile({ id: 50, role: "user", playerId: 11 }, { prisma: db.prisma });
    expect(prof.totalPoin).toBe(15);
    expect(prof.events.map((e) => [e.eventId, e.kehadiranDikonfirmasi, e.hadir, e.poin])).toEqual([
      [1, true, true, 10],
      [2, true, true, 5],
    ]);
  });

  it("absent after confirmation shows hadir=false and poin 0; a correction nets to 0", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await tandaiKehadiran(ADMIN, 1, body([101, false]), db.deps);
    const prof = await memberService.getMyProfile({ id: 50, playerId: 11 }, { prisma: db.prisma });
    expect(prof.events[0]).toMatchObject({ hadir: false, poin: 0 });
    expect(prof.totalPoin).toBe(0);
  });

  it("manual ledger rows (eventId null) count in totalPoin but not in any event", async () => {
    const db = makeDb({
      participants: [peserta(101, 11, { hadir: true })],
      ledger: [{ playerId: 11, eventId: null, jenis: "manual", poin: 3 }],
    });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const prof = await memberService.getMyProfile({ id: 50, playerId: 11 }, { prisma: db.prisma });
    expect(prof.totalPoin).toBe(13);
    expect(prof.events[0].poin).toBe(10);
  });

  it("contains only the member's own noHp, never another participant's", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true }), peserta(102, 12, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const prof = await memberService.getMyProfile({ id: 50, playerId: 11 }, { prisma: db.prisma });
    const json = JSON.stringify(prof);
    expect(prof.noHp).toBe(pemain(11).noHp);
    expect(json).not.toContain(pemain(12).noHp);
    expect(json).not.toContain("Pemain 12");
    // Points of other players are not mixed in.
    expect(db.prisma.pointTransaction.groupBy.mock.calls.at(-1)[0].where).toEqual({ playerId: 11 });
  });
});

// ---------------------------------------------------------------------------
// 7. Leaderboard on real ledger rows
// ---------------------------------------------------------------------------
describe("getLeaderboard end-to-end on the fake ledger", () => {
  // 1 Jan 2026 06:00 WIB = 31 Dec 2025 23:00 UTC
  const TAHUN_BARU = new Date("2025-12-31T23:00:00Z");
  // 31 Dec 2025 23:59 WIB = 31 Dec 2025 16:59 UTC
  const AKHIR_TAHUN = new Date("2025-12-31T16:59:00Z");

  async function setup() {
    const db = makeDb({
      events: [
        eventDummy({ id: 1, tglEvent: AKHIR_TAHUN, nilaiPoin: 10 }),
        eventDummy({ id: 2, tglEvent: TAHUN_BARU, nilaiPoin: 20 }),
      ],
      participants: [
        peserta(101, 11, { eventId: 1, hadir: true }),
        peserta(102, 12, { eventId: 1, hadir: true }),
        peserta(201, 11, { eventId: 2, hadir: true }),
      ],
    });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await konfirmasiKehadiran(ADMIN, 2, db.deps);
    return db;
  }

  it("WIB boundary: 31 Dec 23:59 WIB -> old year, 1 Jan 06:00 WIB (31 Dec 23:00 UTC) -> new year", async () => {
    const db = await setup();
    const y2025 = await getLeaderboard({ periode: "tahun", tahun: "2025" }, db.deps);
    expect(y2025.peringkat.map((r) => [r.playerId, r.totalPoin, r.jumlahHadir])).toEqual([
      [11, 10, 1],
      [12, 10, 1],
    ]);
    const y2026 = await getLeaderboard({ periode: "tahun", tahun: "2026" }, db.deps);
    expect(y2026.peringkat.map((r) => [r.playerId, r.totalPoin, r.jumlahHadir])).toEqual([[11, 20, 1]]);
    const semua = await getLeaderboard({}, db.deps);
    expect(semua.peringkat.map((r) => [r.rank, r.playerId, r.totalPoin, r.jumlahHadir])).toEqual([
      [1, 11, 30, 2],
      [2, 12, 10, 1],
    ]);
  });

  it("a correction written in a later year stays in the event's year", async () => {
    const db = await setup();
    const later = { ...db.deps, now: new Date("2026-03-01T00:00:00Z") };
    await tandaiKehadiran(ADMIN, 1, body([102, false]), later);
    const y2025 = await getLeaderboard({ periode: "tahun", tahun: "2025" }, later);
    expect(y2025.peringkat.map((r) => r.playerId)).toEqual([11]);
    const y2026 = await getLeaderboard({ periode: "tahun", tahun: "2026" }, later);
    expect(y2026.peringkat.map((r) => r.playerId)).toEqual([11]);
  });

  it("unconfirmed attendance is not counted as jumlahHadir", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    const lb = await getLeaderboard({}, db.deps);
    expect(lb.peringkat).toEqual([]);
  });

  it("default year follows WIB: now = 31 Dec 2025 18:00 UTC is 2026", async () => {
    const db = await setup();
    const lb = await getLeaderboard({ periode: "tahun" }, { ...db.deps, now: new Date("2025-12-31T18:00:00Z") });
    expect(lb.tahun).toBe(2026);
    expect(lb.peringkat.map((r) => r.totalPoin)).toEqual([20]);
  });

  it("output has only rank, playerId, nama, totalPoin, jumlahHadir (no noHp)", async () => {
    const db = await setup();
    const lb = await getLeaderboard({}, db.deps);
    for (const row of lb.peringkat) expect(Object.keys(row).sort()).toEqual(["jumlahHadir", "nama", "playerId", "rank", "totalPoin"]);
    expect(JSON.stringify(lb)).not.toMatch(/noHp|080000/);
  });

  it.each([
    ["2000", 2000],
    ["2100", 2100],
    [" 2026 ", 2026],
  ])("tahun %j accepted", (t, expected) => {
    expect(pointService.parseLeaderboardQuery({ periode: "tahun", tahun: t }, NOW).tahun).toBe(expected);
  });

  it.each([
    ["2101"],
    ["0999"],
    ["2026;DROP TABLE"],
    ["2026' OR '1'='1"],
    ["+2026"],
    ["-2026"],
    ["2e3"],
    ["２０２６"], // full-width digits
    ["٢٠٢٦"], // Arabic-Indic digits
    [{ $gt: 2000 }],
    [true],
  ])("tahun %j -> 400", (t) => {
    expect(() => pointService.parseLeaderboardQuery({ periode: "tahun", tahun: t }, NOW)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it.each([["SEMUA"], ["Tahun"], [{ toString: () => "semua" }], [null]])("periode %j -> 400", (p) => {
    expect(() => pointService.parseLeaderboardQuery({ periode: p }, NOW)).toThrow(expect.objectContaining({ status: 400 }));
  });

  it("periode=semua with an empty tahun is accepted", () => {
    expect(pointService.parseLeaderboardQuery({ periode: "semua", tahun: "" }, NOW)).toEqual({ periode: "semua", tahun: null });
  });
});

// ---------------------------------------------------------------------------
// 8. Attendance view / draft events / 404 consistency
// ---------------------------------------------------------------------------
describe("attendance view", () => {
  it("admin can view attendance of a draft event (like GET event for admin), but cannot mark it", async () => {
    const db = makeDb({ events: [eventDummy({ status: "draft" })], participants: [peserta(101, 11)] });
    const r = await getKehadiran(1, db.deps);
    expect(r).toMatchObject({ status: "draft", bisaDitandai: false, alasanTidakBisa: MSG.STATUS_NOT_ALLOWED });
    await expectError(tandaiKehadiran(ADMIN, 1, body([101, true]), db.deps), 409, MSG.STATUS_NOT_ALLOWED);
  });

  it("never contains noHp even though the player row has it", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true }), peserta(102, 12)] });
    const r = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const get = await getKehadiran(1, db.deps);
    for (const out of [r, get]) {
      expect(JSON.stringify(out)).not.toMatch(/noHp|080000/);
      expect(Object.keys(out.peserta[0]).sort()).toEqual(
        ["hadir", "hadirDitandaiPada", "nama", "participantId", "playerAktif", "playerId", "poin", "posisiUntukEvent"].sort(),
      );
    }
  });

  it("poin per participant is the net of all ledger rows for this event only", async () => {
    const db = makeDb({
      events: [eventDummy({ id: 1 }), eventDummy({ id: 2 })],
      participants: [peserta(101, 11, { hadir: true }), peserta(201, 11, { eventId: 2, hadir: true })],
    });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await konfirmasiKehadiran(ADMIN, 2, db.deps);
    await tandaiKehadiran(ADMIN, 1, body([101, false]), db.deps);
    const r = await getKehadiran(1, db.deps);
    expect(r.peserta[0].poin).toBe(0);
    expect((await getKehadiran(2, db.deps)).peserta[0].poin).toBe(10);
  });

  it.each([["0"], ["-1"], ["abc"], [""], [undefined]])("event id %j: unknown -> 404", async (id) => {
    const db = makeDb({ events: [] });
    await expectError(getKehadiran(id, db.deps), 404);
    await expectError(konfirmasiKehadiran(ADMIN, id, db.deps), 404);
  });
});

// ---------------------------------------------------------------------------
// 9. Delete / remove / cancel guards
// ---------------------------------------------------------------------------
describe("delete / remove / cancel guards", () => {
  it("deleteEvent: unknown event -> 404; FK error other than P2003 is not turned into 409", async () => {
    const db = makeDb({ events: [] });
    eventService.db = db.prisma;
    await expectError(eventService.deleteEvent(1), 404);

    const db2 = makeDb();
    eventService.db = db2.prisma;
    const tx = db2.prisma.$transaction;
    db2.prisma.$transaction = vi.fn(async (fn, opts) =>
      tx(async (c) => {
        c.event.delete = vi.fn(async () => {
          throw Object.assign(new Error("boom"), { code: "P1001" });
        });
        return fn(c);
      }, opts),
    );
    await expect(eventService.deleteEvent(1)).rejects.toMatchObject({ code: "P1001" });
  });

  it("deleteEvent: P2003 -> ServiceError 409 (maps to HTTP 409, not 500)", async () => {
    // Same CommonJS instance as eventService (an ESM import would load a second copy).
    const { toHttpError } = createRequire(import.meta.url)("../services/errors.js");
    const db = makeDb();
    eventService.db = db.prisma;
    const tx = db.prisma.$transaction;
    db.prisma.$transaction = vi.fn(async (fn, opts) =>
      tx(async (c) => {
        c.event.delete = vi.fn(async () => {
          throw Object.assign(new Error("Foreign key constraint failed"), { code: "P2003" });
        });
        return fn(c);
      }, opts),
    );
    const err = await eventService.deleteEvent(1).catch((e) => e);
    expect(toHttpError(err)).toEqual({ status: 409, message: MSG.EVENT_HAS_POINTS, expected: true });
    expect(db.state.events.has(1)).toBe(true);
  });

  it("deleteEvent of an unconfirmed event with only manual rows of other events still works", async () => {
    const db = makeDb({ ledger: [{ playerId: 11, eventId: 2, jenis: "kehadiran", poin: 10 }, { playerId: 11, eventId: null, jenis: "manual", poin: 2 }] });
    eventService.db = db.prisma;
    await expect(eventService.deleteEvent(1)).resolves.toEqual({ success: true });
  });

  it("adminRemoveParticipant: participant marked hadir but event not confirmed -> allowed", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await expect(registrationService.adminRemoveParticipant(1, 101, db.deps)).resolves.toEqual({ success: true });
  });

  it("adminRemoveParticipant: participant of another event -> 404, nothing removed", async () => {
    const db = makeDb({ events: [eventDummy({ id: 1 }), eventDummy({ id: 2 })], participants: [peserta(201, 11, { eventId: 2 })] });
    await expectError(registrationService.adminRemoveParticipant(1, 201, db.deps), 404, "Participant not found");
    expect(db.state.participants).toHaveLength(1);
  });

  it("adminRemoveParticipant: absent participant (no ledger rows) on a confirmed event -> allowed (S2)", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: false }), peserta(102, 12, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(db.saldo(11)).toBe(0);
    await expect(registrationService.adminRemoveParticipant(1, 101, db.deps)).resolves.toEqual({ success: true });
    expect(db.saldo(12)).toBe(10);
  });

  it("adminRemoveParticipant: present participant on a confirmed event -> 409 with the participant message", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await expectError(registrationService.adminRemoveParticipant(1, 101, db.deps), 409, MSG.PARTICIPANT_HAS_POINTS);
  });

  it("adminRemoveParticipant: another player's points do not block removal", async () => {
    const db = makeDb({
      participants: [peserta(101, 11), peserta(102, 12)],
      ledger: [{ playerId: 12, eventId: 1, jenis: "kehadiran", poin: 10 }],
    });
    await expect(registrationService.adminRemoveParticipant(1, 101, db.deps)).resolves.toEqual({ success: true });
  });

  it("cancelSelf on a confirmed (closed) event -> 409 because registration is closed", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const err = await registrationService.cancelSelf({ id: 50, role: "user", playerId: 11 }, 1, db.deps).catch((e) => e);
    expect(err).toMatchObject({ name: "ServiceError", status: 409 });
    expect(typeof err.message).toBe("string");
    expect(db.state.participants).toHaveLength(1);
  });

  it("cancelSelf on an open event with only another event's points -> allowed", async () => {
    const db = makeDb({
      events: [eventDummy({ id: 1, status: "open", tglEvent: new Date("2026-07-01T00:00:00Z") })],
      participants: [peserta(101, 11)],
      ledger: [{ playerId: 11, eventId: 9, jenis: "kehadiran", poin: 10 }],
    });
    await expect(registrationService.cancelSelf({ id: 50, role: "user", playerId: 11 }, 1, db.deps)).resolves.toEqual({ success: true });
  });
});

// ---------------------------------------------------------------------------
// 10. tglEvent is frozen after confirmation (decision: refuse with 409)
// ---------------------------------------------------------------------------
// Moving the date after confirmation would make every correction fail with
// MSG.NOT_STARTED (future date) or move the points to another leaderboard
// year, so PUT /api/events/:id refuses any tglEvent change once confirmed.
describe("updateEvent: tglEvent after confirmation", () => {
  it("tglEvent moved to the future after confirmation -> 409, nothing written", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await expectError(
      eventService.updateEvent(1, { tglEvent: "2026-07-05T23:00:00.000Z", nilaiPoin: 50 }, ADMIN),
      409,
      MSG.TGL_AFTER_CONFIRM,
    );
    expect(new Date(db.state.events.get(1).tglEvent).getTime()).toBe(PAST.getTime());
    expect(db.state.events.get(1).nilaiPoin).toBe(10);
    expect(db.saldo(11)).toBe(10);
  });

  it("tglEvent moved to an earlier date after confirmation -> 409 as well", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await expectError(eventService.updateEvent(1, { tglEvent: "2025-12-28" }, ADMIN), 409, MSG.TGL_AFTER_CONFIRM);
    expect(new Date(db.state.events.get(1).tglEvent).getTime()).toBe(PAST.getTime());
  });

  it("the same tglEvent (as sent back by the edit form) is still allowed", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    await eventService.updateEvent(1, { tglEvent: PAST.toISOString(), judul: "Fun Football Dummy 2" }, ADMIN);
    expect(db.state.events.get(1).judul).toBe("Fun Football Dummy 2");
    expect(new Date(db.state.events.get(1).tglEvent).getTime()).toBe(PAST.getTime());
    expect(db.saldo(11)).toBe(10);
  });

  it("before confirmation tglEvent can still be changed", async () => {
    const db = makeDb({ participants: [peserta(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await eventService.updateEvent(1, { tglEvent: "2026-06-01T23:00:00.000Z" }, ADMIN);
    expect(new Date(db.state.events.get(1).tglEvent).toISOString()).toBe("2026-06-01T23:00:00.000Z");
  });
});
