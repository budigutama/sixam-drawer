/**
 * F5b T2: transactional functions of pertandinganService (A1-A16, D1-D7)
 * and the guards on older endpoints (A13-A15) + profile stats.
 * In-memory fake Prisma; no database. All names / numbers are dummy data.
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);
// Same CommonJS instances as the services use.
const pertandinganService = require("../services/pertandinganService.js");
const eventService = require("../services/eventService.js");
const randomizerService = require("../services/randomizerService.js");
const registrationService = require("../services/registrationService.js");
const memberService = require("../services/memberService.js");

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
  hitungStatistikPemain,
  ubahanEventBerisiko,
  MAX_PERTANDINGAN_PER_EVENT,
  MAX_KEJADIAN_PER_PERTANDINGAN,
} = pertandinganService;

const NOW = new Date("2026-06-10T05:00:00Z");
const PAST = new Date("2026-06-07T23:00:00Z");
const FUTURE = new Date("2026-06-20T23:00:00Z");

const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 2, role: "user", playerId: 11 };

// Dummy players; noHp / skillPot must never appear in a response.
const pemain = (id) => ({ id, nama: `Pemain ${id}`, noHp: `08000000${String(id).padStart(4, "0")}`, skillPot: (id % 3) + 1 });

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

// Event 1: team 1 = players 11, 12; team 2 = players 21, 22; team 3 = player 31.
const ASSIGNMENTS = [
  { eventId: 1, playerId: 11, teamNumber: 1, teamColor: "Merah" },
  { eventId: 1, playerId: 12, teamNumber: 1, teamColor: "Merah" },
  { eventId: 1, playerId: 21, teamNumber: 2, teamColor: "Hitam" },
  { eventId: 1, playerId: 22, teamNumber: 2, teamColor: "Hitam" },
  { eventId: 1, playerId: 31, teamNumber: 3, teamColor: "Putih" },
  // Event 2 (for IDOR checks)
  { eventId: 2, playerId: 41, teamNumber: 1, teamColor: "Merah" },
  { eventId: 2, playerId: 42, teamNumber: 2, teamColor: "Hitam" },
];

function applySelect(row, select) {
  if (!select) return { ...row };
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (v === true) out[k] = row[k];
    else if (v && typeof v === "object" && v.select) out[k] = row[k] ? applySelect(row[k], v.select) : null;
  }
  return out;
}

/**
 * Fake Prisma with the models pertandinganService uses. `tx` is the
 * transaction client; the top-level client records reads only.
 */
function makeDb({
  events = [eventDummy(), eventDummy({ id: 2, judul: "Event Dua" })],
  assignments = ASSIGNMENTS,
  participants = null,
  pertandingan = [],
  kejadian = [],
  motm = [],
} = {}) {
  const players = new Map();
  for (const a of assignments) players.set(a.playerId, pemain(a.playerId));
  const state = {
    events: new Map(events.map((e) => [e.id, { ...e }])),
    assignments: assignments.map((a) => ({ ...a })),
    participants: (participants || assignments.map((a) => ({ eventId: a.eventId, playerId: a.playerId, hadir: null }))).map((p) => ({ ...p })),
    pertandingan: pertandingan.map((p) => ({ status: "terjadwal", waktuMulai: null, ...p })),
    kejadian: kejadian.map((k) => ({ assistPlayerId: null, bunuhDiri: false, menit: null, ...k })),
    motm: new Map(motm.map((m) => [m.eventId, { ...m }])),
    nextId: 1000,
    inTx: false,
    locked: [],
    writesOutsideTx: 0,
    aggregateInTx: [],
  };
  const write = () => {
    if (!state.inTx) state.writesOutsideTx += 1;
  };
  const withPlayers = (k) => ({
    ...k,
    player: k.playerId ? players.get(k.playerId) : null,
    assistPlayer: k.assistPlayerId ? players.get(k.assistPlayerId) : null,
  });

  const client = {
    $queryRaw: vi.fn(async (_s, eventId) => {
      state.locked.push({ eventId, inTx: state.inTx });
      return [];
    }),
    event: {
      findUnique: vi.fn(async ({ where }) => (state.events.has(where.id) ? { ...state.events.get(where.id) } : null)),
    },
    teamAssignment: {
      findMany: vi.fn(async ({ where, select }) =>
        state.assignments
          .filter((a) => a.eventId === where.eventId)
          .map((a) => applySelect({ ...a, player: players.get(a.playerId) }, select)),
      ),
    },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: {
      findMany: vi.fn(async ({ where, select }) =>
        state.participants.filter((p) => p.eventId === where.eventId).map((p) => applySelect(p, select)),
      ),
    },
    pertandingan: {
      findMany: vi.fn(async ({ where, include }) =>
        state.pertandingan
          .filter((p) => p.eventId === where.eventId)
          .sort((a, b) => a.urutan - b.urutan)
          .map((p) => ({
            ...p,
            ...(include && include.kejadian
              ? {
                  kejadian: state.kejadian
                    .filter((k) => k.pertandinganId === p.id)
                    .map((k) => applySelect(withPlayers(k), include.kejadian.select)),
                }
              : {}),
          })),
      ),
      count: vi.fn(async ({ where }) => state.pertandingan.filter((p) => p.eventId === where.eventId).length),
      findFirst: vi.fn(async ({ where }) => {
        const rows = state.pertandingan.filter((p) => p.eventId === where.eventId).sort((a, b) => b.urutan - a.urutan);
        return rows[0] ? { urutan: rows[0].urutan } : null;
      }),
      aggregate: vi.fn(async ({ where }) => {
        state.aggregateInTx.push(state.inTx);
        const rows = state.pertandingan.filter((p) => p.eventId === where.eventId);
        return { _count: { _all: rows.length }, _max: { urutan: rows.length ? Math.max(...rows.map((p) => p.urutan)) : null } };
      }),
      findUnique: vi.fn(async ({ where }) => {
        const p = state.pertandingan.find((x) => x.id === where.id);
        return p ? { ...p } : null;
      }),
      create: vi.fn(async ({ data }) => {
        write();
        const row = { id: state.nextId++, ...data };
        state.pertandingan.push(row);
        return { ...row };
      }),
      createMany: vi.fn(async ({ data }) => {
        write();
        for (const d of data) state.pertandingan.push({ id: state.nextId++, ...d });
        return { count: data.length };
      }),
      update: vi.fn(async ({ where, data }) => {
        write();
        const p = state.pertandingan.find((x) => x.id === where.id);
        Object.assign(p, data);
        return { ...p };
      }),
      delete: vi.fn(async ({ where }) => {
        write();
        state.pertandingan = state.pertandingan.filter((x) => x.id !== where.id);
        return { id: where.id };
      }),
    },
    kejadianPertandingan: {
      count: vi.fn(async ({ where }) => state.kejadian.filter((k) => k.pertandinganId === where.pertandinganId).length),
      findUnique: vi.fn(async ({ where }) => {
        const k = state.kejadian.find((x) => x.id === where.id);
        return k ? { ...k } : null;
      }),
      create: vi.fn(async ({ data }) => {
        write();
        const row = { id: state.nextId++, ...data };
        state.kejadian.push(row);
        return { ...row };
      }),
      delete: vi.fn(async ({ where }) => {
        write();
        state.kejadian = state.kejadian.filter((x) => x.id !== where.id);
        return { id: where.id };
      }),
    },
    motmEvent: {
      findUnique: vi.fn(async ({ where, select }) => {
        const m = state.motm.get(where.eventId);
        return m ? applySelect({ ...m, player: players.get(m.playerId) }, select) : null;
      }),
      upsert: vi.fn(async ({ where, create, update }) => {
        write();
        const m = state.motm.has(where.eventId) ? { ...state.motm.get(where.eventId), ...update } : { ...create };
        state.motm.set(where.eventId, m);
        return m;
      }),
      deleteMany: vi.fn(async ({ where }) => {
        write();
        const n = state.motm.delete(where.eventId) ? 1 : 0;
        return { count: n };
      }),
    },
  };
  const prisma = {
    ...client,
    $transaction: vi.fn(async (fn) => {
      state.inTx = true;
      try {
        return await fn(client);
      } finally {
        state.inTx = false;
      }
    }),
  };
  return { prisma, state, deps: { prisma, now: NOW } };
}

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

function expectNoPrivateFields(data) {
  const text = JSON.stringify(data);
  expect(text).not.toContain("noHp");
  expect(text).not.toContain("skillPot");
  expect(text).not.toMatch(/08000000/);
}

const M1 = { id: 501, eventId: 1, urutan: 1, timA: 1, timB: 2 };
const M_OTHER = { id: 601, eventId: 2, urutan: 1, timA: 1, timB: 2 };

// ---------------------------------------------------------------------------
// GET overview
// ---------------------------------------------------------------------------
describe("ambilPertandinganEvent (GET)", () => {
  it("computes score from goals (own goal counts for tim), rekap, MOTM; only { id, nama } of players", async () => {
    const db = makeDb({
      pertandingan: [M1, { id: 502, eventId: 1, urutan: 2, timA: 2, timB: 3 }],
      kejadian: [
        { id: 2, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, menit: 30 },
        { id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 21, bunuhDiri: true, menit: 10 },
        { id: 3, pertandinganId: 501, jenis: "gol", tim: 2, playerId: null, menit: null },
        { id: 4, pertandinganId: 501, jenis: "kartu_kuning", tim: 2, playerId: 22, menit: 40 },
      ],
      motm: [{ eventId: 1, playerId: 11 }],
    });
    const data = await ambilPertandinganEvent(MEMBER, "1", db.deps);
    expect(data.eventId).toBe(1);
    expect(data.bolehDicatat).toBe(true);
    expect(data.tim).toEqual([
      { teamNumber: 1, teamColor: "Merah" },
      { teamNumber: 2, teamColor: "Hitam" },
      { teamNumber: 3, teamColor: "Putih" },
    ]);
    const [m1, m2] = data.pertandingan;
    expect(m1).toMatchObject({ id: 501, urutan: 1, timA: 1, timB: 2, warnaA: "Merah", warnaB: "Hitam", skorA: 2, skorB: 1, status: "terjadwal" });
    expect(m2).toMatchObject({ id: 502, skorA: 0, skorB: 0, kejadian: [] });
    // Ordered by menit (null last), then id.
    expect(m1.kejadian.map((k) => k.id)).toEqual([1, 2, 4, 3]);
    expect(m1.kejadian[1]).toEqual({
      id: 2, jenis: "gol", tim: 1, menit: 30, bunuhDiri: false,
      pemain: { id: 11, nama: "Pemain 11" }, assist: { id: 12, nama: "Pemain 12" },
    });
    expect(m1.kejadian[3].pemain).toBeNull();
    const rekap = Object.fromEntries(data.rekapPemain.map((r) => [r.playerId, r]));
    expect(rekap[11]).toMatchObject({ gol: 1, assist: 0, teamNumber: 1 });
    expect(rekap[12]).toMatchObject({ assist: 1 });
    expect(rekap[21]).toMatchObject({ gol: 0, golBunuhDiri: 1, teamNumber: 2 });
    expect(rekap[22]).toMatchObject({ kartuKuning: 1 });
    expect(data.motm).toEqual({ id: 11, nama: "Pemain 11" });
    expectNoPrivateFields(data);
  });

  it("member: draft event -> 404 (same as missing); admin sees it", async () => {
    const db = makeDb({ events: [eventDummy({ status: "draft" })] });
    await expectError(ambilPertandinganEvent(MEMBER, 1, db.deps), 404, "Event not found");
    await expect(ambilPertandinganEvent(ADMIN, 1, db.deps)).resolves.toMatchObject({ eventId: 1, pertandingan: [] });
  });

  it.each([["999"], ["abc"], ["1abc"], ["-1"], ["1.5"], [""]])("event id %s -> 404", async (id) => {
    const db = makeDb();
    await expectError(ambilPertandinganEvent(ADMIN, id, db.deps), 404, "Event not found");
  });

  it("bolehDicatat is false before the event date", async () => {
    const db = makeDb({ events: [eventDummy({ tglEvent: FUTURE })] });
    expect((await ambilPertandinganEvent(ADMIN, 1, db.deps)).bolehDicatat).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Create one match
// ---------------------------------------------------------------------------
describe("buatPertandingan", () => {
  it("creates the next urutan inside the transaction after the lock and returns the overview", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const data = await buatPertandingan(ADMIN, "1", { timA: 2, timB: "3", waktuMulai: "2026-06-08T00:30:00Z" }, db.deps);
    expect(db.state.locked).toEqual([{ eventId: 1, inTx: true }]);
    expect(db.state.writesOutsideTx).toBe(0);
    expect(db.prisma.$transaction.mock.calls[0][1]).toEqual({ maxWait: 5000, timeout: 10000 });
    expect(db.prisma.pertandingan.create).toHaveBeenCalledWith({
      data: {
        eventId: 1, urutan: 2, timA: 2, timB: 3, waktuMulai: new Date("2026-06-08T00:30:00Z"),
        status: "terjadwal", dibuatOleh: 1,
      },
    });
    expect(data.pertandingan.map((p) => p.urutan)).toEqual([1, 2]);
    // S2: count + last urutan in one aggregate inside the transaction.
    expect(db.state.aggregateInTx).toEqual([true]);
  });

  it("S2: the overview is built after commit with the plain client", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const findManyInTx = [];
    db.prisma.pertandingan.findMany.mockImplementation(async () => {
      findManyInTx.push(db.state.inTx);
      return [];
    });
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    expect(findManyInTx).toEqual([false]);
  });

  it("S2: an empty event starts at urutan 1 (aggregate _max null)", async () => {
    const db = makeDb();
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    expect(db.prisma.pertandingan.create.mock.calls[0][0].data.urutan).toBe(1);
  });

  it("a pair may play more than once (Q3)", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    expect(db.state.pertandingan).toHaveLength(2);
  });

  it("works before the event date (scheduling is not recording)", async () => {
    const db = makeDb({ events: [eventDummy({ tglEvent: FUTURE })] });
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    expect(db.state.pertandingan).toHaveLength(1);
  });

  it.each([
    [{ timA: 1, timB: 1 }, 400, MSG.TEAMS_SAME],
    [{ timA: 1, timB: 4 }, 400, MSG.TEAM_NOT_IN_EVENT],
    [{ timA: 0, timB: 2 }, 400, MSG.TIM_A_INVALID],
    [{ timA: 1 }, 400, MSG.TIM_B_INVALID],
    [{ timA: 1, timB: 2, waktuMulai: "besok" }, 400, MSG.WAKTU_INVALID],
    [{ timA: 1, timB: 2, waktuMulai: 12345 }, 400, MSG.WAKTU_INVALID],
  ])("bad body %j -> %i (A2)", async (body, status, message) => {
    const db = makeDb();
    await expectError(buatPertandingan(ADMIN, 1, body, db.deps), status, message);
    expect(db.prisma.pertandingan.create).not.toHaveBeenCalled();
  });

  it("body that is not an object -> 400", async () => {
    const db = makeDb();
    await expectError(buatPertandingan(ADMIN, 1, null, db.deps), 400);
    await expectError(buatPertandingan(ADMIN, 1, [1, 2], db.deps), 400);
  });

  it.each([
    [{ jenis: "non_football" }, 400, MSG.NOT_FOOTBALL],
    [{ status: "open" }, 409, MSG.STATUS_NOT_ALLOWED],
    [{ status: "draft" }, 409, MSG.STATUS_NOT_ALLOWED],
  ])("A1: event %j -> %i", async (over, status, message) => {
    const db = makeDb({ events: [eventDummy(over)] });
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps), status, message);
    expect(db.state.pertandingan).toHaveLength(0);
  });

  it("A1: no saved teams -> 409", async () => {
    const db = makeDb({ assignments: [] });
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps), 409, MSG.NO_TEAMS);
  });

  it("completed event is allowed", async () => {
    const db = makeDb({ events: [eventDummy({ status: "completed" })] });
    await buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps);
    expect(db.state.pertandingan).toHaveLength(1);
  });

  it(`A12/D6: the ${MAX_PERTANDINGAN_PER_EVENT + 1}th match -> 409, nothing written`, async () => {
    const full = Array.from({ length: MAX_PERTANDINGAN_PER_EVENT }, (_, i) => ({ id: 700 + i, eventId: 1, urutan: i + 1, timA: 1, timB: 2 }));
    const db = makeDb({ pertandingan: full });
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps), 409, MSG.TOO_MANY_MATCHES);
    expect(db.prisma.pertandingan.create).not.toHaveBeenCalled();
  });

  it("unknown event -> 404", async () => {
    const db = makeDb();
    await expectError(buatPertandingan(ADMIN, 99, { timA: 1, timB: 2 }, db.deps), 404, "Event not found");
  });

  it("Prisma P2002 (urutan taken) -> 409, P2003 -> 409 (never 500)", async () => {
    const db = makeDb();
    db.prisma.pertandingan.create.mockRejectedValueOnce(Object.assign(new Error("unique secret"), { code: "P2002" }));
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps), 409);
    db.prisma.pertandingan.create.mockRejectedValueOnce(Object.assign(new Error("fk secret"), { code: "P2003" }));
    await expectError(buatPertandingan(ADMIN, 1, { timA: 1, timB: 2 }, db.deps), 409, MSG.FK);
  });
});

// ---------------------------------------------------------------------------
// Round robin
// ---------------------------------------------------------------------------
describe("buatRoundRobin", () => {
  it("3 teams, 2 legs -> 6 matches numbered 1..6 with every pair twice", async () => {
    const db = makeDb();
    const data = await buatRoundRobin(ADMIN, 1, { putaran: 2 }, db.deps);
    expect(db.prisma.pertandingan.createMany).toHaveBeenCalledTimes(1);
    expect(data.pertandingan.map((p) => p.urutan)).toEqual([1, 2, 3, 4, 5, 6]);
    const pairs = data.pertandingan.map((p) => [p.timA, p.timB].sort().join("-")).sort();
    expect(pairs).toEqual(["1-2", "1-2", "1-3", "1-3", "2-3", "2-3"]);
    expect(db.state.pertandingan.every((p) => p.dibuatOleh === 1 && p.status === "terjadwal")).toBe(true);
    expect(db.state.locked).toEqual([{ eventId: 1, inTx: true }]);
  });

  it("putaran defaults to 1 and accepts '2'", async () => {
    const a = makeDb();
    expect((await buatRoundRobin(ADMIN, 1, {}, a.deps)).pertandingan).toHaveLength(3);
    const b = makeDb();
    expect((await buatRoundRobin(ADMIN, 1, { putaran: "2" }, b.deps)).pertandingan).toHaveLength(6);
  });

  it.each([[3], [0], ["x"], [1.5]])("putaran %s -> 400", async (putaran) => {
    const db = makeDb();
    await expectError(buatRoundRobin(ADMIN, 1, { putaran }, db.deps), 400, MSG.PUTARAN_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("event that already has matches -> 409, nothing written", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(buatRoundRobin(ADMIN, 1, { putaran: 1 }, db.deps), 409, MSG.ALREADY_SCHEDULED);
    expect(db.prisma.pertandingan.createMany).not.toHaveBeenCalled();
  });

  it("D7: 10 teams x 2 legs = 90 matches -> 409 (limit 50), nothing written; 1 leg (45) is fine", async () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ eventId: 1, playerId: 100 + i, teamNumber: i + 1, teamColor: `Warna ${i + 1}` }));
    const db = makeDb({ assignments: ten });
    await expectError(buatRoundRobin(ADMIN, 1, { putaran: 2 }, db.deps), 409, MSG.TOO_MANY_MATCHES);
    expect(db.prisma.pertandingan.createMany).not.toHaveBeenCalled();
    const data = await buatRoundRobin(ADMIN, 1, { putaran: 1 }, db.deps);
    expect(data.pertandingan).toHaveLength(45);
  });

  it("A1 applies (non-football 400, open 409, no teams 409)", async () => {
    await expectError(buatRoundRobin(ADMIN, 1, {}, makeDb({ events: [eventDummy({ jenis: "non_football" })] }).deps), 400);
    await expectError(buatRoundRobin(ADMIN, 1, {}, makeDb({ events: [eventDummy({ status: "open" })] }).deps), 409);
    await expectError(buatRoundRobin(ADMIN, 1, {}, makeDb({ assignments: [] }).deps), 409, MSG.NO_TEAMS);
  });
});

// ---------------------------------------------------------------------------
// Update / delete a match
// ---------------------------------------------------------------------------
describe("ubahPertandingan", () => {
  it("IDOR: a match of another event -> 404, nothing written (A11)", async () => {
    const db = makeDb({ pertandingan: [M1, M_OTHER] });
    await expectError(ubahPertandingan(ADMIN, 1, 601, { timA: 2, timB: 1 }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(ubahPertandingan(ADMIN, 1, 9999, { status: "selesai" }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(ubahPertandingan(ADMIN, 1, "abc", { status: "selesai" }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    expect(db.prisma.pertandingan.update).not.toHaveBeenCalled();
    expect(db.state.pertandingan.find((p) => p.id === 601)).toMatchObject({ timA: 1, timB: 2, eventId: 2 });
  });

  it("changes teams and waktuMulai while there are no goals/cards", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await ubahPertandingan(ADMIN, 1, 501, { timB: 3, waktuMulai: "" }, db.deps);
    expect(db.prisma.pertandingan.update).toHaveBeenCalledWith({ where: { id: 501 }, data: { timA: 1, timB: 3, waktuMulai: null } });
  });

  it("A3: changing teams of a match with goals/cards -> 409; waktuMulai still allowed", async () => {
    const db = makeDb({ pertandingan: [M1], kejadian: [{ id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11 }] });
    await expectError(ubahPertandingan(ADMIN, 1, 501, { timA: 3 }, db.deps), 409, MSG.MATCH_HAS_KEJADIAN);
    expect(db.prisma.pertandingan.update).not.toHaveBeenCalled();
    await ubahPertandingan(ADMIN, 1, 501, { waktuMulai: "2026-06-08T01:00:00Z" }, db.deps);
    expect(db.prisma.pertandingan.update).toHaveBeenCalledTimes(1);
  });

  it("A2 on update: team outside the event or same team -> 400", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, 501, { timB: 9 }, db.deps), 400, MSG.TEAM_NOT_IN_EVENT);
    await expectError(ubahPertandingan(ADMIN, 1, 501, { timB: 1 }, db.deps), 400, MSG.TEAMS_SAME);
  });

  it("A4: status selesai before the event date -> 409; after -> saved; back to terjadwal allowed", async () => {
    const early = makeDb({ events: [eventDummy({ tglEvent: FUTURE })], pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, 501, { status: "selesai" }, early.deps), 409, MSG.NOT_PLAYED_YET);
    const db = makeDb({ pertandingan: [M1] });
    const data = await ubahPertandingan(ADMIN, 1, 501, { status: "selesai" }, db.deps);
    expect(data.pertandingan[0].status).toBe("selesai");
    const back = await ubahPertandingan(ADMIN, 1, 501, { status: "terjadwal" }, db.deps);
    expect(back.pertandingan[0].status).toBe("terjadwal");
  });

  it("bad status / empty body -> 400 before the transaction", async () => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(ubahPertandingan(ADMIN, 1, 501, { status: "batal" }, db.deps), 400, MSG.STATUS_INVALID);
    await expectError(ubahPertandingan(ADMIN, 1, 501, {}, db.deps), 400, MSG.NOTHING_TO_UPDATE);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe("hapusPertandingan", () => {
  it("deletes a match without goals/cards (under the lock)", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const data = await hapusPertandingan(ADMIN, 1, "501", db.deps);
    expect(data.pertandingan).toEqual([]);
    expect(db.state.locked).toEqual([{ eventId: 1, inTx: true }]);
  });

  it("A3: match with goals/cards -> 409", async () => {
    const db = makeDb({ pertandingan: [M1], kejadian: [{ id: 1, pertandinganId: 501, jenis: "kartu_merah", tim: 2, playerId: 21 }] });
    await expectError(hapusPertandingan(ADMIN, 1, 501, db.deps), 409, MSG.MATCH_HAS_KEJADIAN);
    expect(db.prisma.pertandingan.delete).not.toHaveBeenCalled();
  });

  it("IDOR: match of another event -> 404, not deleted", async () => {
    const db = makeDb({ pertandingan: [M1, M_OTHER] });
    await expectError(hapusPertandingan(ADMIN, 1, 601, db.deps), 404, MSG.MATCH_NOT_FOUND);
    expect(db.state.pertandingan).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Goals / cards
// ---------------------------------------------------------------------------
describe("tambahKejadian", () => {
  it("adds a goal with assist; score and rekap follow", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const data = await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, menit: "12" }, db.deps);
    expect(db.prisma.kejadianPertandingan.create).toHaveBeenCalledWith({
      data: { pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, bunuhDiri: false, menit: 12, dibuatOleh: 1 },
    });
    expect(data.pertandingan[0]).toMatchObject({ skorA: 1, skorB: 0 });
    expect(db.state.locked).toEqual([{ eventId: 1, inTx: true }]);
    expect(db.state.writesOutsideTx).toBe(0);
    expectNoPrivateFields(data);
  });

  it("A7: goal without scorer counts for the score", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const data = await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 2 }, db.deps);
    expect(data.pertandingan[0]).toMatchObject({ skorA: 0, skorB: 1 });
  });

  it("A6/D1: own goal by a player of the other team counts for tim", async () => {
    const db = makeDb({ pertandingan: [M1] });
    const data = await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 21, bunuhDiri: true }, db.deps);
    expect(data.pertandingan[0]).toMatchObject({ skorA: 1, skorB: 0 });
    expect(data.rekapPemain.find((r) => r.playerId === 21)).toMatchObject({ gol: 0, golBunuhDiri: 1 });
  });

  it.each([
    [{ jenis: "gol", tim: 1, playerId: 21 }, MSG.PLAYER_WRONG_TEAM],
    [{ jenis: "gol", tim: 1, playerId: 11, bunuhDiri: true }, MSG.OWN_GOAL_WRONG_TEAM],
    [{ jenis: "gol", tim: 1, playerId: 31 }, MSG.PLAYER_WRONG_TEAM],
    [{ jenis: "gol", tim: 1, playerId: 41 }, MSG.PLAYER_NOT_IN_EVENT],
    [{ jenis: "gol", tim: 3, playerId: 31 }, MSG.TIM_NOT_IN_MATCH],
    [{ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 21 }, MSG.ASSIST_WRONG_TEAM],
    [{ jenis: "kartu_kuning", tim: 1 }, MSG.KARTU_NEEDS_PLAYER],
    [{ jenis: "penalti", tim: 1, playerId: 11 }, MSG.JENIS_INVALID],
  ])("A5/A6/D2-D4: %j -> 400", async (body, message) => {
    const db = makeDb({ pertandingan: [M1] });
    await expectError(tambahKejadian(ADMIN, 1, 501, body, db.deps), 400, message);
    expect(db.prisma.kejadianPertandingan.create).not.toHaveBeenCalled();
  });

  it("A4: before the event date -> 409", async () => {
    const db = makeDb({ events: [eventDummy({ tglEvent: FUTURE })], pertandingan: [M1] });
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1 }, db.deps), 409, MSG.NOT_PLAYED_YET);
  });

  it("A9/D5: after confirmation hadir=false is refused, hadir=null is allowed", async () => {
    const participants = ASSIGNMENTS.map((a) => ({ eventId: a.eventId, playerId: a.playerId, hadir: a.playerId === 12 ? false : a.playerId === 11 ? null : true }));
    const db = makeDb({ events: [eventDummy({ kehadiranDikonfirmasiPada: PAST })], pertandingan: [M1], participants });
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 12 }, db.deps), 400, MSG.PLAYER_ABSENT);
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12 }, db.deps), 400, MSG.ASSIST_ABSENT);
    await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11 }, db.deps);
    expect(db.state.kejadian).toHaveLength(1);
  });

  it("A9 does not apply before confirmation (hadir=false not yet final)", async () => {
    const participants = ASSIGNMENTS.map((a) => ({ eventId: a.eventId, playerId: a.playerId, hadir: false }));
    const db = makeDb({ pertandingan: [M1], participants });
    await tambahKejadian(ADMIN, 1, 501, { jenis: "kartu_merah", tim: 2, playerId: 22 }, db.deps);
    expect(db.state.kejadian).toHaveLength(1);
  });

  it("A10/Q8: allowed on a finished match of a completed, confirmed event", async () => {
    const db = makeDb({
      events: [eventDummy({ status: "completed", kehadiranDikonfirmasiPada: PAST })],
      pertandingan: [{ ...M1, status: "selesai" }],
    });
    await tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 1, playerId: 11 }, db.deps);
    expect(db.state.kejadian).toHaveLength(1);
  });

  it(`A12: the ${MAX_KEJADIAN_PER_PERTANDINGAN + 1}th goal/card -> 409`, async () => {
    const kejadian = Array.from({ length: MAX_KEJADIAN_PER_PERTANDINGAN }, (_, i) => ({ id: i + 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: null }));
    const db = makeDb({ pertandingan: [M1], kejadian });
    await expectError(tambahKejadian(ADMIN, 1, 501, { jenis: "gol", tim: 2 }, db.deps), 409, MSG.TOO_MANY_KEJADIAN);
    expect(db.prisma.kejadianPertandingan.create).not.toHaveBeenCalled();
  });

  it("IDOR: match of another event -> 404, nothing written", async () => {
    const db = makeDb({ pertandingan: [M1, M_OTHER] });
    await expectError(tambahKejadian(ADMIN, 1, 601, { jenis: "gol", tim: 1 }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    // Also through the other event id: match 501 is not in event 2.
    await expectError(tambahKejadian(ADMIN, 2, 501, { jenis: "gol", tim: 1 }, db.deps), 404, MSG.MATCH_NOT_FOUND);
    expect(db.prisma.kejadianPertandingan.create).not.toHaveBeenCalled();
  });
});

describe("hapusKejadian", () => {
  const K = [
    { id: 1, pertandinganId: 501, jenis: "gol", tim: 1, playerId: 11 },
    { id: 2, pertandinganId: 601, jenis: "gol", tim: 1, playerId: 41 },
    { id: 3, pertandinganId: 502, jenis: "gol", tim: 2, playerId: 21 },
  ];
  const M2 = { id: 502, eventId: 1, urutan: 2, timA: 1, timB: 2 };

  it("deletes a goal of this match", async () => {
    const db = makeDb({ pertandingan: [M1, M2, M_OTHER], kejadian: K });
    const data = await hapusKejadian(ADMIN, 1, 501, 1, db.deps);
    expect(data.pertandingan[0]).toMatchObject({ skorA: 0, kejadian: [] });
    expect(db.state.kejadian.map((k) => k.id)).toEqual([2, 3]);
  });

  it("IDOR: kejadian of another match (same or other event) -> 404, nothing deleted", async () => {
    const db = makeDb({ pertandingan: [M1, M2, M_OTHER], kejadian: K });
    await expectError(hapusKejadian(ADMIN, 1, 501, 3, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 1, 501, 2, db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 1, 601, 2, db.deps), 404, MSG.MATCH_NOT_FOUND);
    await expectError(hapusKejadian(ADMIN, 1, 501, "x", db.deps), 404, MSG.KEJADIAN_NOT_FOUND);
    expect(db.prisma.kejadianPertandingan.delete).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// MOTM
// ---------------------------------------------------------------------------
describe("setMotm", () => {
  it("sets, replaces and removes the MOTM", async () => {
    const db = makeDb();
    let data = await setMotm(ADMIN, 1, { playerId: 11 }, db.deps);
    expect(data.motm).toEqual({ id: 11, nama: "Pemain 11" });
    data = await setMotm(ADMIN, 1, { playerId: "21" }, db.deps);
    expect(data.motm).toEqual({ id: 21, nama: "Pemain 21" });
    expect(db.prisma.motmEvent.upsert).toHaveBeenLastCalledWith({
      where: { eventId: 1 },
      create: { eventId: 1, playerId: 21, ditetapkanOleh: 1 },
      update: { playerId: 21, ditetapkanOleh: 1 },
    });
    data = await setMotm(ADMIN, 1, { playerId: null }, db.deps);
    expect(data.motm).toBeNull();
    expect(db.state.locked.every((l) => l.inTx)).toBe(true);
    expectNoPrivateFields(data);
  });

  it("A8: player without a team in this event -> 400", async () => {
    const db = makeDb();
    await expectError(setMotm(ADMIN, 1, { playerId: 41 }, db.deps), 400, MSG.MOTM_NOT_IN_EVENT);
    await expectError(setMotm(ADMIN, 1, { playerId: 999 }, db.deps), 400, MSG.MOTM_NOT_IN_EVENT);
    expect(db.prisma.motmEvent.upsert).not.toHaveBeenCalled();
  });

  it("A9: absent after confirmation -> 400", async () => {
    const participants = ASSIGNMENTS.map((a) => ({ eventId: a.eventId, playerId: a.playerId, hadir: a.playerId !== 11 }));
    const db = makeDb({ events: [eventDummy({ kehadiranDikonfirmasiPada: PAST })], participants });
    await expectError(setMotm(ADMIN, 1, { playerId: 11 }, db.deps), 400, MSG.MOTM_ABSENT);
    await setMotm(ADMIN, 1, { playerId: 12 }, db.deps);
  });

  it("A4: before the event date or on an open event -> 409", async () => {
    await expectError(setMotm(ADMIN, 1, { playerId: 11 }, makeDb({ events: [eventDummy({ tglEvent: FUTURE })] }).deps), 409, MSG.NOT_PLAYED_YET);
    await expectError(setMotm(ADMIN, 1, { playerId: 11 }, makeDb({ events: [eventDummy({ status: "open" })] }).deps), 409);
  });

  it.each([[{}], [{ playerId: 0 }], [{ playerId: "abc" }], [{ playerId: 1.5 }], [null]])("bad body %j -> 400", async (body) => {
    const db = makeDb();
    await expectError(setMotm(ADMIN, 1, body, db.deps), 400, MSG.MOTM_BODY_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Guards on older endpoints (A13-A15)
// ---------------------------------------------------------------------------
function guardDb({ event = eventDummy(), pertandinganCount = 0, motm = null, participant = null } = {}) {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    event: {
      findUnique: vi.fn(async () => event),
      update: vi.fn(async ({ data }) => ({ ...event, ...data })),
      delete: vi.fn(async () => ({})),
    },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: {
      findMany: vi.fn(async () => (participant ? [participant] : [])),
      findUnique: vi.fn(async () => participant),
      delete: vi.fn(async () => ({})),
      // Keputusan T7 delete guard: paid participants.
      count: vi.fn(async ({ where }) => (participant && participant.sudahBayar === true && where.sudahBayar === true ? 1 : 0)),
    },
    teamAssignment: { deleteMany: vi.fn(async () => ({})), createMany: vi.fn(async () => ({})) },
    pointTransaction: { count: vi.fn(async () => 0) },
    pertandingan: { count: vi.fn(async () => pertandinganCount) },
    motmEvent: { findUnique: vi.fn(async () => motm) },
    // Keuangan: no journal, so delete is not locked.
    jurnal: { findFirst: vi.fn(async () => null), count: vi.fn(async () => 0) },
    // Keputusan T7: no rekap rows, so delete is not locked.
    rekapKeuanganEvent: { count: vi.fn(async () => 0) },
  };
  const prisma = { ...tx, $transaction: vi.fn(async (fn) => fn(tx)) };
  return { prisma, tx };
}

describe("ubahanEventBerisiko (A13, pure)", () => {
  const ev = eventDummy({ jumlahTim: 2, formasi: "2-2-1" });
  it.each([
    [{ jumlahTim: 3 }, "football", true],
    [{ jumlahTim: 2 }, "football", false],
    [{ formasi: "3-2-1" }, "football", true],
    [{ formasi: "2-2-1" }, "football", false],
    [{}, "non_football", true],
    [{ status: "open" }, "football", true],
    [{ status: "draft" }, "football", true],
    [{ status: "completed" }, "football", false],
    [{ judul: "Baru", nilaiPoin: 5 }, "football", false],
  ])("%j (jenis %s) -> %s", (data, jenis, expected) => {
    expect(ubahanEventBerisiko(ev, data, jenis)).toBe(expected);
  });
});

describe("A13: PUT /api/events/:id with matches", () => {
  const withDb = async (f, body) => {
    const saved = eventService.db;
    eventService.db = f.prisma;
    try {
      return await eventService.updateEvent(1, body, ADMIN);
    } finally {
      eventService.db = saved;
    }
  };

  it.each([[{ jumlahTim: 3 }], [{ formasi: "3-2-1" }], [{ status: "open" }], [{ status: "draft" }], [{ jenis: "non_football", jenisKegiatan: "Touring" }]])(
    "%j -> 409, not saved",
    async (body) => {
      const f = guardDb({ pertandinganCount: 2 });
      await expectError(withDb(f, body), 409, body.jenis ? undefined : MSG.UPDATE_HAS_MATCHES);
      expect(f.tx.event.update).not.toHaveBeenCalled();
    },
  );

  it.each([[{ status: "open" }], [{ status: "draft" }], [{ jumlahTim: 3 }], [{ formasi: "3-2-1" }]])(
    "S3: MOTM without matches, %j -> 409 UPDATE_HAS_MOTM, not saved",
    async (body) => {
      const f = guardDb({ pertandinganCount: 0, motm: { eventId: 1, playerId: 11 } });
      await expectError(withDb(f, body), 409, MSG.UPDATE_HAS_MOTM);
      expect(f.tx.motmEvent.findUnique).toHaveBeenCalledWith({ where: { eventId: 1 } });
      expect(f.tx.event.update).not.toHaveBeenCalled();
    },
  );

  it("S3: MOTM without matches still allows judul / status completed / tglEvent", async () => {
    const f = guardDb({ pertandinganCount: 0, motm: { eventId: 1, playerId: 11 } });
    await withDb(f, { judul: "Judul Baru", status: "completed", tglEvent: "2026-06-09" });
    expect(f.tx.event.update).toHaveBeenCalled();
  });

  it("S3: no matches and no MOTM -> status open allowed", async () => {
    const f = guardDb({ pertandinganCount: 0, motm: null });
    await withDb(f, { status: "open" });
    expect(f.tx.event.update).toHaveBeenCalled();
  });

  it("judul / status completed are still allowed with matches", async () => {
    const f = guardDb({ pertandinganCount: 2 });
    await withDb(f, { judul: "Judul Baru", status: "completed" });
    expect(f.tx.event.update).toHaveBeenCalled();
  });

  it("without matches the same change passes (count read inside the transaction)", async () => {
    const f = guardDb({ pertandinganCount: 0 });
    await withDb(f, { jumlahTim: 3 });
    expect(f.tx.pertandingan.count).toHaveBeenCalledWith({ where: { eventId: 1 } });
    expect(f.tx.event.update).toHaveBeenCalled();
  });
});

describe("A14: DELETE /api/events/:id with matches or MOTM", () => {
  const del = async (f) => {
    const saved = eventService.db;
    eventService.db = f.prisma;
    try {
      return await eventService.deleteEvent(1);
    } finally {
      eventService.db = saved;
    }
  };

  it("matches -> 409, not deleted", async () => {
    const f = guardDb({ pertandinganCount: 1 });
    await expectError(del(f), 409, MSG.DELETE_HAS_MATCHES);
    expect(f.tx.event.delete).not.toHaveBeenCalled();
  });

  it("MOTM only -> 409, not deleted", async () => {
    const f = guardDb({ motm: { eventId: 1, playerId: 11 } });
    await expectError(del(f), 409, MSG.DELETE_HAS_MATCHES);
    expect(f.tx.event.delete).not.toHaveBeenCalled();
  });

  it("none -> deleted; P2003 from a late FK -> 409", async () => {
    const f = guardDb();
    await expect(del(f)).resolves.toEqual({ success: true });
    f.tx.event.delete.mockRejectedValueOnce(Object.assign(new Error("fk pertandingan"), { code: "P2003" }));
    await expectError(del(f), 409);
  });
});

describe("A14: admin removes a participant", () => {
  const P = { id: 77, eventId: 1, playerId: 11, hadir: null };

  it("event has matches -> 409, participant and assignment kept", async () => {
    const f = guardDb({ pertandinganCount: 1, participant: P });
    await expectError(registrationService.adminRemoveParticipant(1, 77, { prisma: f.prisma }), 409, MSG.PARTICIPANT_HAS_MATCHES);
    expect(f.tx.eventParticipant.delete).not.toHaveBeenCalled();
    expect(f.tx.teamAssignment.deleteMany).not.toHaveBeenCalled();
  });

  it("player is the MOTM -> 409; another player's MOTM does not block", async () => {
    const f = guardDb({ motm: { eventId: 1, playerId: 11 }, participant: P });
    await expectError(registrationService.adminRemoveParticipant(1, 77, { prisma: f.prisma }), 409, MSG.PARTICIPANT_HAS_MATCHES);
    const g = guardDb({ motm: { eventId: 1, playerId: 12 }, participant: P });
    await expect(registrationService.adminRemoveParticipant(1, 77, { prisma: g.prisma })).resolves.toEqual({ success: true });
  });
});

describe("A15: save-teams with matches", () => {
  it("-> 409, nothing written, status unchanged", async () => {
    const f = guardDb({
      event: eventDummy({ status: "closed" }),
      pertandinganCount: 3,
      participant: { playerId: 11, player: { id: 11, nama: "Pemain 11", skillPot: 1 } },
    });
    const saved = randomizerService.db;
    randomizerService.db = f.prisma;
    try {
      await expectError(
        randomizerService.saveTeamAssignments(1, [
          { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 11 }] } },
          { teamId: 2, teamColor: "Hitam", players: {} },
        ]),
        409,
        MSG.SAVE_TEAMS_HAS_MATCHES,
      );
    } finally {
      randomizerService.db = saved;
    }
    expect(f.tx.teamAssignment.deleteMany).not.toHaveBeenCalled();
    expect(f.tx.teamAssignment.createMany).not.toHaveBeenCalled();
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Profile stats
// ---------------------------------------------------------------------------
describe("hitungStatistikPemain (pure)", () => {
  it("counts goals, own goals, assists, cards and MOTM per event and in total", () => {
    const rows = [
      { jenis: "gol", playerId: 11, assistPlayerId: null, bunuhDiri: false, pertandingan: { eventId: 1 } },
      { jenis: "gol", playerId: 11, assistPlayerId: null, bunuhDiri: true, pertandingan: { eventId: 1 } },
      { jenis: "gol", playerId: 12, assistPlayerId: 11, bunuhDiri: false, pertandingan: { eventId: 2 } },
      { jenis: "kartu_kuning", playerId: 11, pertandingan: { eventId: 2 } },
      { jenis: "kartu_merah", playerId: 11, pertandingan: { eventId: 2 } },
      // other player's card: ignored
      { jenis: "kartu_kuning", playerId: 12, pertandingan: { eventId: 2 } },
    ];
    const { perEvent, total } = hitungStatistikPemain(11, rows, [{ eventId: 2 }, { eventId: 2 }]);
    expect(perEvent.get(1)).toEqual({ gol: 1, assist: 0, golBunuhDiri: 1, kartuKuning: 0, kartuMerah: 0, motm: false });
    expect(perEvent.get(2)).toEqual({ gol: 0, assist: 1, golBunuhDiri: 0, kartuKuning: 1, kartuMerah: 1, motm: true });
    expect(total).toEqual({ gol: 1, assist: 1, golBunuhDiri: 1, kartuKuning: 1, kartuMerah: 1, motm: 1 });
  });
});

describe("getMyProfile statistics", () => {
  it("adds statistik per event and statistikTotal from the member's own rows only", async () => {
    const prisma = {
      player: {
        findUnique: vi.fn(async () => ({
          id: 11, nama: "Pemain 11", noHp: "080000000011", tglBergabung: PAST, posisiDefault: "MID", skillPot: 2, isActive: true,
          participants: [
            { eventId: 1, posisiUntukEvent: "MID", hadir: true, event: { id: 1, judul: "Event A", tglEvent: PAST, status: "completed" } },
            { eventId: 2, posisiUntukEvent: "MID", hadir: null, event: { id: 2, judul: "Event B", tglEvent: NOW, status: "closed" } },
          ],
          assignments: [],
        })),
      },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: { groupBy: vi.fn(async () => []) },
      kejadianPertandingan: {
        findMany: vi.fn(async () => [
          { jenis: "gol", playerId: 11, assistPlayerId: 12, bunuhDiri: false, pertandingan: { eventId: 1 } },
          { jenis: "gol", playerId: 12, assistPlayerId: 11, bunuhDiri: false, pertandingan: { eventId: 1 } },
        ]),
      },
      motmEvent: { findMany: vi.fn(async () => [{ eventId: 1 }]) },
    };
    const profile = await memberService.getMyProfile({ id: 50, role: "user", playerId: 11 }, { prisma });
    expect(prisma.kejadianPertandingan.findMany.mock.calls[0][0].where).toEqual({ OR: [{ playerId: 11 }, { assistPlayerId: 11 }] });
    expect(prisma.motmEvent.findMany.mock.calls[0][0].where).toEqual({ playerId: 11 });
    const byId = Object.fromEntries(profile.events.map((e) => [e.eventId, e]));
    expect(byId[1].statistik).toEqual({ gol: 1, assist: 1, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: true });
    expect(byId[2].statistik).toEqual({ gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: false });
    expect(profile.statistikTotal).toEqual({ gol: 1, assist: 1, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: 1 });
  });
});
