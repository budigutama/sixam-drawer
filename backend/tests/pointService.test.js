/**
 * F4: attendance (kehadiran), point ledger reconciliation and leaderboard.
 * No database: an in-memory fake Prisma client keeps events, participants and
 * ledger rows so idempotence and corrections are checked on real sums.
 * All names are dummy data.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import pointService from "../services/pointService";
import eventService from "../services/eventService";
import registrationService from "../services/registrationService";

const {
  cekBolehTandaiKehadiran,
  hitungDeltaKehadiran,
  parseKehadiranBody,
  parseLeaderboardQuery,
  tahunWib,
  rentangTahun,
  susunLeaderboard,
  getKehadiran,
  tandaiKehadiran,
  konfirmasiKehadiran,
  getLeaderboard,
  MSG,
  ALASAN,
} = pointService;

const NOW = new Date("2026-06-10T12:00:00Z");
const PAST = new Date("2026-06-07T23:00:00Z"); // Minggu 06:00 WIB
const FUTURE = new Date("2026-06-20T23:00:00Z");
const ADMIN = { id: 1, role: "admin", playerId: null };

const eventDummy = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  status: "closed",
  tglEvent: PAST,
  batasDaftar: null,
  nilaiPoin: 10,
  kuota: null,
  jumlahTim: 2,
  formasi: "2-2-1",
  jumlahGk: 1,
  jumlahDef: 2,
  jumlahMid: 2,
  jumlahFw: 1,
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  ...over,
});

const pesertaDummy = (id, playerId, over = {}) => ({
  id,
  eventId: 1,
  playerId,
  posisiUntukEvent: "MID",
  hadir: null,
  hadirDitandaiPada: null,
  hadirDitandaiOleh: null,
  ...over,
});

const PLAYERS = {
  11: { id: 11, nama: "Pemain Satu", isActive: true },
  12: { id: 12, nama: "Pemain Dua", isActive: true },
  13: { id: 13, nama: "Pemain Tiga", isActive: true },
};

/**
 * In-memory fake. Supports the calls made by pointService, eventService
 * (update/delete) and registrationService (remove/cancel).
 */
function makeDb({ event = eventDummy(), participants = [], ledger = [], players = PLAYERS } = {}) {
  const state = {
    event: event ? { ...event } : null,
    participants: participants.map((p) => ({ ...p })),
    ledger: ledger.map((r, i) => ({ id: i + 1, ...r })),
    inTx: false,
    lockedInTx: [],
    writesOutsideTx: 0,
  };
  const write = () => {
    if (!state.inTx) state.writesOutsideTx += 1;
  };
  const matchLedger = (where = {}) =>
    state.ledger.filter(
      (r) =>
        (where.eventId === undefined || r.eventId === where.eventId) &&
        (where.playerId === undefined || r.playerId === where.playerId) &&
        (where.jenis === undefined || r.jenis === where.jenis),
    );
  const withPlayer = (p) => ({ ...p, player: players[p.playerId] ? { ...players[p.playerId] } : null });

  const tx = {
    $queryRaw: vi.fn(async () => {
      state.lockedInTx.push(state.inTx);
      return state.event ? [{ id: state.event.id }] : [];
    }),
    event: {
      findUnique: vi.fn(async () => (state.event ? { ...state.event } : null)),
      update: vi.fn(async ({ data }) => {
        write();
        state.event = { ...state.event, ...data };
        return { ...state.event };
      }),
      delete: vi.fn(async () => {
        write();
        state.event = null;
        return {};
      }),
    },
    eventParticipant: {
      findMany: vi.fn(async ({ where }) =>
        state.participants.filter((p) => p.eventId === where.eventId).map(withPlayer),
      ),
      // Keputusan T7 delete guard: paid participants of the event.
      count: vi.fn(async ({ where }) =>
        state.participants.filter((p) => p.eventId === where.eventId && (where.sudahBayar === undefined || p.sudahBayar === where.sudahBayar)).length,
      ),
      findUnique: vi.fn(async ({ where }) => {
        if (where.eventId_playerId) {
          const k = where.eventId_playerId;
          return state.participants.find((p) => p.eventId === k.eventId && p.playerId === k.playerId) || null;
        }
        return state.participants.find((p) => p.id === where.id) || null;
      }),
      update: vi.fn(async ({ where, data }) => {
        write();
        const p = state.participants.find((x) => x.id === where.id);
        Object.assign(p, data);
        return { ...p };
      }),
      updateMany: vi.fn(async ({ where, data }) => {
        write();
        const rows = state.participants.filter(
          (p) =>
            p.eventId === where.eventId &&
            (where.hadir === undefined || p.hadir === where.hadir) &&
            (where.id === undefined || where.id.in.includes(p.id)),
        );
        rows.forEach((p) => Object.assign(p, data));
        return { count: rows.length };
      }),
      delete: vi.fn(async ({ where }) => {
        write();
        state.participants = state.participants.filter((p) => p.id !== where.id);
        return { id: where.id };
      }),
    },
    teamAssignment: { count: vi.fn(async () => 0), deleteMany: vi.fn(async () => ({ count: 0 })) },
    // F5b: no matches / goals / MOTM in these tests
    pertandingan: { count: vi.fn(async () => 0) },
    kejadianPertandingan: { findMany: vi.fn(async () => []) },
    motmEvent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    // Keuangan: no journal, so delete is not locked.
    jurnal: { findFirst: vi.fn(async () => null), count: vi.fn(async () => 0) },
    // Keputusan T7: no rekap rows, so delete is not locked.
    rekapKeuanganEvent: { count: vi.fn(async () => 0) },
    pointTransaction: {
      groupBy: vi.fn(async ({ by, where }) => {
        const key = by[0];
        const sums = new Map();
        for (const r of matchLedger(where)) sums.set(r[key], (sums.get(r[key]) || 0) + r.poin);
        return [...sums].map(([k, poin]) => ({ [key]: k, _sum: { poin } }));
      }),
      createMany: vi.fn(async ({ data }) => {
        write();
        for (const d of data) state.ledger.push({ id: state.ledger.length + 1, ...d });
        return { count: data.length };
      }),
      count: vi.fn(async ({ where }) => matchLedger(where).length),
    },
  };
  const prisma = {
    ...tx,
    $transaction: vi.fn(async (fn) => {
      state.inTx = true;
      try {
        return await fn(tx);
      } finally {
        state.inTx = false;
      }
    }),
  };
  const saldo = (playerId, jenis = "kehadiran") =>
    matchLedger({ eventId: 1, playerId, jenis }).reduce((s, r) => s + r.poin, 0);
  return { prisma, tx, state, saldo, deps: { prisma, now: NOW } };
}

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
describe("hitungDeltaKehadiran (pure)", () => {
  const ev = { nilaiPoin: 10 };

  it("new attendance: present -> +nilaiPoin, absent/unmarked -> nothing", () => {
    const d = hitungDeltaKehadiran(ev, [
      { playerId: 11, hadir: true },
      { playerId: 12, hadir: false },
      { playerId: 13, hadir: null },
    ]);
    expect(d).toEqual([{ playerId: 11, delta: 10, sebelum: 0, target: 10 }]);
  });

  it("idempotent: balance already equals target -> no rows", () => {
    const d = hitungDeltaKehadiran(ev, [{ playerId: 11, hadir: true }, { playerId: 12, hadir: false }], new Map([[11, 10]]));
    expect(d).toEqual([]);
  });

  it("correction: present -> absent gives a negative row", () => {
    const d = hitungDeltaKehadiran(ev, [{ playerId: 11, hadir: false }], new Map([[11, 10]]));
    expect(d).toEqual([{ playerId: 11, delta: -10, sebelum: 10, target: 0 }]);
  });

  it("changed nilaiPoin gives the difference (up and down)", () => {
    const saldo = new Map([[11, 10]]);
    expect(hitungDeltaKehadiran({ nilaiPoin: 15 }, [{ playerId: 11, hadir: true }], saldo)[0].delta).toBe(5);
    expect(hitungDeltaKehadiran({ nilaiPoin: 4 }, [{ playerId: 11, hadir: true }], saldo)[0].delta).toBe(-6);
  });

  it("a player with points who is no longer a participant is brought back to 0", () => {
    const d = hitungDeltaKehadiran(ev, [], new Map([[12, 10]]));
    expect(d).toEqual([{ playerId: 12, delta: -10, sebelum: 10, target: 0 }]);
  });

  it("nilaiPoin 0 (old events) gives no rows", () => {
    expect(hitungDeltaKehadiran({ nilaiPoin: 0 }, [{ playerId: 11, hadir: true }])).toEqual([]);
  });
});

describe("cekBolehTandaiKehadiran (pure)", () => {
  it.each([
    ["closed, date passed", { status: "closed" }, true],
    ["completed, date passed", { status: "completed" }, true],
    ["non-football closed", { status: "closed", jenis: "non_football" }, true],
    ["date equals now", { status: "closed", tglEvent: NOW }, true],
    ["open", { status: "open" }, false],
    ["draft", { status: "draft" }, false],
    ["closed but in the future", { status: "closed", tglEvent: FUTURE }, false],
  ])("%s -> %s", (_l, over, boleh) => {
    expect(cekBolehTandaiKehadiran(eventDummy(over), NOW).boleh).toBe(boleh);
  });

  it("reports the reason", () => {
    expect(cekBolehTandaiKehadiran(eventDummy({ status: "open" }), NOW).alasan).toBe(MSG.STATUS_NOT_ALLOWED);
    expect(cekBolehTandaiKehadiran(eventDummy({ tglEvent: FUTURE }), NOW).alasan).toBe(MSG.NOT_STARTED);
  });
});

describe("parseKehadiranBody (pure)", () => {
  it("accepts a valid list", () => {
    expect(parseKehadiranBody({ kehadiran: [{ participantId: 1, hadir: true }, { participantId: 2, hadir: false }] })).toEqual([
      { participantId: 1, hadir: true },
      { participantId: 2, hadir: false },
    ]);
  });

  it.each([
    ["no body", undefined],
    ["not a list", { kehadiran: "x" }],
    ["empty list", { kehadiran: [] }],
    ["string id", { kehadiran: [{ participantId: "1", hadir: true }] }],
    ["hadir not boolean", { kehadiran: [{ participantId: 1, hadir: "ya" }] }],
    ["hadir null", { kehadiran: [{ participantId: 1, hadir: null }] }],
    ["duplicate id", { kehadiran: [{ participantId: 1, hadir: true }, { participantId: 1, hadir: false }] }],
    ["too many", { kehadiran: Array.from({ length: 501 }, (_, i) => ({ participantId: i + 1, hadir: true })) }],
  ])("%s -> 400", (_l, body) => {
    expect(() => parseKehadiranBody(body)).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe("parseLeaderboardQuery / year boundaries (pure)", () => {
  it("defaults to periode=semua", () => {
    expect(parseLeaderboardQuery({}, NOW)).toEqual({ periode: "semua", tahun: null });
    expect(parseLeaderboardQuery(undefined, NOW)).toEqual({ periode: "semua", tahun: null });
  });

  it("periode=tahun uses tahun or the current WIB year", () => {
    expect(parseLeaderboardQuery({ periode: "tahun", tahun: "2025" }, NOW)).toEqual({ periode: "tahun", tahun: 2025 });
    expect(parseLeaderboardQuery({ periode: "tahun" }, NOW)).toEqual({ periode: "tahun", tahun: 2026 });
    // 31 Dec 2026 18:00 UTC is already 1 Jan 2027 in WIB
    expect(parseLeaderboardQuery({ periode: "tahun" }, new Date("2026-12-31T18:00:00Z")).tahun).toBe(2027);
  });

  it.each([
    [{ periode: "bulan" }],
    [{ periode: ["semua", "tahun"] }],
    [{ periode: "tahun", tahun: "26" }],
    [{ periode: "tahun", tahun: "1999" }],
    [{ periode: "tahun", tahun: "2026.5" }],
    [{ periode: "tahun", tahun: ["2025", "2026"] }],
    [{ tahun: "2026" }],
  ])("%o -> 400", (q) => {
    expect(() => parseLeaderboardQuery(q, NOW)).toThrow(expect.objectContaining({ status: 400 }));
  });

  it("a 06:00 WIB match on 1 January belongs to the new year", () => {
    const kickoff = new Date("2025-12-31T23:00:00Z");
    expect(tahunWib(kickoff)).toBe(2026);
    const r = rentangTahun(2026);
    expect(kickoff >= r.gte && kickoff < r.lt).toBe(true);
    expect(r.gte.toISOString()).toBe("2025-12-31T17:00:00.000Z");
    expect(r.lt.toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });
});

describe("susunLeaderboard (pure)", () => {
  const players = [
    { id: 1, nama: "Delta Dummy", isActive: true },
    { id: 2, nama: "alpha Dummy", isActive: true },
    { id: 3, nama: "Charlie Dummy", isActive: true },
    { id: 4, nama: "Bravo Dummy", isActive: true },
    { id: 5, nama: "Nonaktif Dummy", isActive: false },
    { id: 6, nama: "Nol Dummy", isActive: true },
  ];
  const poin = new Map([[1, 30], [2, 20], [3, 20], [4, 20], [5, 100], [6, 0]]);
  const hadir = new Map([[1, 3], [2, 2], [3, 2], [4, 1], [5, 9]]);

  it("orders by totalPoin, jumlahHadir, nama and shares ranks on ties (1,2,2,4)", () => {
    const lb = susunLeaderboard(players, poin, hadir);
    expect(lb).toEqual([
      { rank: 1, playerId: 1, nama: "Delta Dummy", totalPoin: 30, jumlahHadir: 3 },
      { rank: 2, playerId: 2, nama: "alpha Dummy", totalPoin: 20, jumlahHadir: 2 },
      { rank: 2, playerId: 3, nama: "Charlie Dummy", totalPoin: 20, jumlahHadir: 2 },
      { rank: 4, playerId: 4, nama: "Bravo Dummy", totalPoin: 20, jumlahHadir: 1 },
    ]);
  });

  it("competition ranking 1,1,3", () => {
    const lb = susunLeaderboard(
      [{ id: 1, nama: "A Dummy" }, { id: 2, nama: "B Dummy" }, { id: 3, nama: "C Dummy" }],
      new Map([[1, 10], [2, 10], [3, 5]]),
      new Map([[1, 1], [2, 1], [3, 1]]),
    );
    expect(lb.map((r) => r.rank)).toEqual([1, 1, 3]);
  });

  it("inactive players are left out", () => {
    expect(susunLeaderboard(players, poin, hadir).some((r) => r.playerId === 5)).toBe(false);
  });

  it("players with 0 points and 0 attendance are left out; present at a 0-point event is listed", () => {
    const lb = susunLeaderboard(
      [{ id: 6, nama: "Nol Dummy" }, { id: 7, nama: "Hadir Dummy" }],
      new Map([[6, 0]]),
      new Map([[7, 1]]),
    );
    expect(lb).toEqual([{ rank: 1, playerId: 7, nama: "Hadir Dummy", totalPoin: 0, jumlahHadir: 1 }]);
  });
});

describe("kelompokkanPerubahanKehadiran", () => {
  const byId = new Map([
    [1, { hadir: null }],
    [2, { hadir: true }],
    [3, { hadir: false }],
    [4, { hadir: null }],
  ]);
  it("groups changed items by hadir, skips unchanged and unknown ids, sorts ids", () => {
    const items = [
      { participantId: 4, hadir: true },
      { participantId: 2, hadir: true },
      { participantId: 3, hadir: true },
      { participantId: 1, hadir: false },
      { participantId: 99, hadir: true },
    ];
    expect(pointService.kelompokkanPerubahanKehadiran(items, byId)).toEqual([
      [true, [3, 4]],
      [false, [1]],
    ]);
  });
  it("returns [] when nothing changes or no input", () => {
    expect(pointService.kelompokkanPerubahanKehadiran([{ participantId: 2, hadir: true }], byId)).toEqual([]);
    expect(pointService.kelompokkanPerubahanKehadiran(undefined, byId)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Transactional flows (in-memory fake)
// ---------------------------------------------------------------------------
describe("tandaiKehadiran / konfirmasiKehadiran", () => {
  const tigaPeserta = () => [pesertaDummy(101, 11), pesertaDummy(102, 12), pesertaDummy(103, 13)];

  it("marking before confirmation writes no points; confirm gives points and null -> false", async () => {
    const db = makeDb({ participants: tigaPeserta() });
    const r1 = await tandaiKehadiran(ADMIN, "1", { kehadiran: [{ participantId: 101, hadir: true }, { participantId: 102, hadir: false }] }, db.deps);
    expect(r1.transaksiBaru).toBe(0);
    expect(db.state.ledger).toEqual([]);
    expect(db.state.participants.find((p) => p.id === 101)).toMatchObject({ hadir: true, hadirDitandaiPada: NOW, hadirDitandaiOleh: 1 });

    const r2 = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(r2.transaksiBaru).toBe(1);
    expect(r2.kehadiranDikonfirmasi).toBe(true);
    expect(r2.ringkasan).toEqual({ total: 3, hadir: 1, tidakHadir: 2, belumDitandai: 0 });
    expect(db.state.participants.find((p) => p.id === 103).hadir).toBe(false);
    expect(db.state.event).toMatchObject({ kehadiranDikonfirmasiPada: NOW, kehadiranDikonfirmasiOleh: 1 });
    expect(db.state.ledger).toEqual([
      { id: 1, playerId: 11, eventId: 1, jenis: "kehadiran", poin: 10, alasan: ALASAN.KEHADIRAN, dibuatOleh: 1 },
    ]);
    expect(r2.peserta.find((p) => p.participantId === 101).poin).toBe(10);
    expect(db.state.lockedInTx.every(Boolean)).toBe(true);
    expect(db.state.writesOutsideTx).toBe(0);
  });

  it("confirming twice is idempotent (no new rows, original confirmation kept)", async () => {
    const db = makeDb({ participants: [pesertaDummy(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const later = { ...db.deps, now: new Date("2026-06-11T00:00:00Z") };
    const r = await konfirmasiKehadiran({ id: 2, role: "admin" }, 1, later);
    expect(r.transaksiBaru).toBe(0);
    expect(db.state.ledger).toHaveLength(1);
    expect(db.state.event).toMatchObject({ kehadiranDikonfirmasiPada: NOW, kehadiranDikonfirmasiOleh: 1 });
  });

  it("double-click on mark after confirmation writes only once", async () => {
    const db = makeDb({ participants: tigaPeserta() });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    const body = { kehadiran: [{ participantId: 102, hadir: true }] };
    await tandaiKehadiran(ADMIN, 1, body, db.deps);
    await tandaiKehadiran(ADMIN, 1, body, db.deps);
    expect(db.saldo(12)).toBe(10);
    expect(db.state.ledger).toHaveLength(1);
  });

  it("correction after confirmation: present -> absent writes a negative row, and back again", async () => {
    const db = makeDb({ participants: [pesertaDummy(101, 11, { hadir: true })] });
    await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(db.saldo(11)).toBe(10);

    const r = await tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: false }] }, db.deps);
    expect(r.transaksiBaru).toBe(1);
    expect(db.state.ledger[1]).toMatchObject({ playerId: 11, poin: -10, alasan: ALASAN.KOREKSI });
    expect(db.saldo(11)).toBe(0);

    await tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: true }] }, db.deps);
    expect(db.saldo(11)).toBe(10);
    expect(db.state.ledger.map((x) => x.poin)).toEqual([10, -10, 10]);
  });

  it("non-football events can be marked and confirmed", async () => {
    const db = makeDb({
      event: eventDummy({ jenis: "non_football", jenisKegiatan: "Touring", jumlahTim: null, formasi: null, nilaiPoin: 25 }),
      participants: [pesertaDummy(101, 11, { posisiUntukEvent: null })],
    });
    await tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: true }] }, db.deps);
    const r = await konfirmasiKehadiran(ADMIN, 1, db.deps);
    expect(r.jenis).toBe("non_football");
    expect(db.saldo(11)).toBe(25);
  });

  it.each([
    ["open event", eventDummy({ status: "open" }), MSG.STATUS_NOT_ALLOWED],
    ["draft event", eventDummy({ status: "draft" }), MSG.STATUS_NOT_ALLOWED],
    ["event in the future", eventDummy({ tglEvent: FUTURE }), MSG.NOT_STARTED],
  ])("%s -> 409, nothing written", async (_l, event, msg) => {
    const db = makeDb({ event, participants: tigaPeserta() });
    await expectError(tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: true }] }, db.deps), 409, msg);
    await expectError(konfirmasiKehadiran(ADMIN, 1, db.deps), 409, msg);
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
    expect(db.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
    expect(db.state.ledger).toEqual([]);
  });

  it("participant of another event -> 404 and nothing is written (even valid items)", async () => {
    const db = makeDb({ participants: [pesertaDummy(101, 11), pesertaDummy(201, 12, { eventId: 2 })] });
    await expectError(
      tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: true }, { participantId: 201, hadir: true }] }, db.deps),
      404,
      MSG.PARTICIPANT_NOT_FOUND,
    );
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("confirming an event without participants -> 409, nothing written", async () => {
    const db = makeDb({ participants: [pesertaDummy(201, 11, { eventId: 2 })] });
    await expectError(konfirmasiKehadiran(ADMIN, 1, db.deps), 409, MSG.CONFIRM_NO_PARTICIPANTS);
    expect(MSG.CONFIRM_NO_PARTICIPANTS).toBe("Cannot confirm attendance for an event without participants.");
    expect(db.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
    expect(db.tx.event.update).not.toHaveBeenCalled();
    expect(db.state.event.kehadiranDikonfirmasiPada).toBeNull();
    expect(db.state.ledger).toEqual([]);
    expect(db.state.lockedInTx).toEqual([true]);
  });

  it("confirming without participants: status/date errors are reported first", async () => {
    const db = makeDb({ event: eventDummy({ status: "open" }) });
    await expectError(konfirmasiKehadiran(ADMIN, 1, db.deps), 409, MSG.STATUS_NOT_ALLOWED);
  });

  it("marking uses at most two updateMany calls grouped by hadir, scoped to the event", async () => {
    const db = makeDb({
      participants: [
        pesertaDummy(101, 11),
        pesertaDummy(102, 12),
        pesertaDummy(103, 13, { hadir: true, hadirDitandaiPada: PAST, hadirDitandaiOleh: 9 }),
        pesertaDummy(104, 14),
      ],
    });
    await tandaiKehadiran(
      ADMIN,
      1,
      {
        kehadiran: [
          { participantId: 104, hadir: true },
          { participantId: 102, hadir: false },
          { participantId: 103, hadir: true }, // unchanged -> not written
          { participantId: 101, hadir: true },
        ],
      },
      db.deps,
    );
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
    const calls = db.tx.eventParticipant.updateMany.mock.calls.map(([a]) => a);
    expect(calls).toEqual([
      { where: { id: { in: [101, 104] }, eventId: 1 }, data: { hadir: true, hadirDitandaiPada: NOW, hadirDitandaiOleh: 1 } },
      { where: { id: { in: [102] }, eventId: 1 }, data: { hadir: false, hadirDitandaiPada: NOW, hadirDitandaiOleh: 1 } },
    ]);
    expect(db.state.participants.find((p) => p.id === 103)).toMatchObject({ hadirDitandaiPada: PAST, hadirDitandaiOleh: 9 });
    expect(db.state.writesOutsideTx).toBe(0);
  });

  it("marking with only unchanged values writes nothing", async () => {
    const db = makeDb({ participants: [pesertaDummy(101, 11, { hadir: false })] });
    const r = await tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: false }] }, db.deps);
    expect(r.transaksiBaru).toBe(0);
    expect(db.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
  });

  it("only one hadir value changed -> exactly one updateMany", async () => {
    const db = makeDb({ participants: [pesertaDummy(101, 11), pesertaDummy(102, 12)] });
    await tandaiKehadiran(ADMIN, 1, { kehadiran: [{ participantId: 101, hadir: false }, { participantId: 102, hadir: false }] }, db.deps);
    expect(db.tx.eventParticipant.updateMany).toHaveBeenCalledTimes(1);
    expect(db.tx.eventParticipant.updateMany.mock.calls[0][0].where).toEqual({ id: { in: [101, 102] }, eventId: 1 });
  });

  it("unknown event -> 404; bad id -> 404", async () => {
    await expectError(konfirmasiKehadiran(ADMIN, 1, makeDb({ event: null }).deps), 404, "Event not found");
    await expectError(getKehadiran("abc", makeDb().deps), 404, "Event not found");
  });
});

describe("getKehadiran", () => {
  it("lists participants with hadir and net points, sorted by nama, without noHp", async () => {
    const db = makeDb({
      event: eventDummy({ kehadiranDikonfirmasiPada: NOW }),
      participants: [pesertaDummy(101, 11, { hadir: true }), pesertaDummy(102, 12, { hadir: false })],
      ledger: [{ playerId: 11, eventId: 1, jenis: "kehadiran", poin: 10 }],
    });
    const r = await getKehadiran("1", db.deps);
    expect(r).toMatchObject({ eventId: 1, nilaiPoin: 10, bisaDitandai: true, alasanTidakBisa: null, kehadiranDikonfirmasi: true });
    expect(r.peserta.map((p) => [p.nama, p.hadir, p.poin])).toEqual([
      ["Pemain Dua", false, 0],
      ["Pemain Satu", true, 10],
    ]);
    expect(JSON.stringify(r)).not.toContain("noHp");
  });
});

describe("eventService.updateEvent on a confirmed event", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  const confirmedDb = () =>
    makeDb({
      event: eventDummy({ kehadiranDikonfirmasiPada: NOW, kehadiranDikonfirmasiOleh: 1 }),
      participants: [pesertaDummy(101, 11, { hadir: true }), pesertaDummy(102, 12, { hadir: false })],
      ledger: [{ playerId: 11, eventId: 1, jenis: "kehadiran", poin: 10 }],
    });

  it("changing nilaiPoin writes difference rows in the same transaction", async () => {
    const db = confirmedDb();
    eventService.db = db.prisma;
    await eventService.updateEvent(1, { nilaiPoin: 15 }, ADMIN);
    expect(db.state.ledger).toHaveLength(2);
    expect(db.state.ledger[1]).toMatchObject({ playerId: 11, poin: 5, alasan: ALASAN.KOREKSI, dibuatOleh: 1 });
    expect(db.saldo(11)).toBe(15);
    expect(db.saldo(12)).toBe(0);
    expect(db.state.writesOutsideTx).toBe(0);

    await eventService.updateEvent(1, { nilaiPoin: 5 }, ADMIN);
    expect(db.saldo(11)).toBe(5);
  });

  it("same nilaiPoin or other fields -> no ledger rows", async () => {
    const db = confirmedDb();
    eventService.db = db.prisma;
    await eventService.updateEvent(1, { nilaiPoin: 10, judul: "Judul Baru Dummy" }, ADMIN);
    expect(db.state.ledger).toHaveLength(1);
    expect(db.tx.pointTransaction.createMany).not.toHaveBeenCalled();
  });

  it("an unconfirmed event never gets points from a nilaiPoin change", async () => {
    const db = makeDb({ participants: [pesertaDummy(101, 11, { hadir: true })] });
    eventService.db = db.prisma;
    await eventService.updateEvent(1, { nilaiPoin: 50 }, ADMIN);
    expect(db.state.ledger).toEqual([]);
  });

  it("status back to open/draft after confirmation -> 409", async () => {
    const db = confirmedDb();
    eventService.db = db.prisma;
    await expectError(eventService.updateEvent(1, { status: "open" }, ADMIN), 409, MSG.STATUS_AFTER_CONFIRM);
    await expectError(eventService.updateEvent(1, { status: "draft" }, ADMIN), 409, MSG.STATUS_AFTER_CONFIRM);
    await expect(eventService.updateEvent(1, { status: "completed" }, ADMIN)).resolves.toBeTruthy();
  });
});

describe("delete guards (409)", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  it("deleteEvent: confirmed -> 409, ledger rows -> 409, otherwise deleted", async () => {
    const confirmed = makeDb({ event: eventDummy({ kehadiranDikonfirmasiPada: NOW }) });
    eventService.db = confirmed.prisma;
    await expectError(eventService.deleteEvent(1), 409, MSG.EVENT_HAS_POINTS);
    expect(confirmed.tx.event.delete).not.toHaveBeenCalled();

    const withRows = makeDb({ ledger: [{ playerId: 11, eventId: 1, jenis: "kehadiran", poin: 10 }] });
    eventService.db = withRows.prisma;
    await expectError(eventService.deleteEvent(1), 409, MSG.EVENT_HAS_POINTS);

    const clean = makeDb();
    eventService.db = clean.prisma;
    await expect(eventService.deleteEvent(1)).resolves.toEqual({ success: true });
    expect(clean.state.lockedInTx).toEqual([true]);
  });

  it("deleteEvent: FK violation (P2003) -> 409", async () => {
    const db = makeDb();
    db.tx.event.delete.mockRejectedValueOnce(Object.assign(new Error("fk"), { code: "P2003" }));
    eventService.db = db.prisma;
    await expectError(eventService.deleteEvent(1), 409, MSG.EVENT_HAS_POINTS);
  });

  it("adminRemoveParticipant: confirmed event, participant hadir true -> 409 (even without ledger rows)", async () => {
    const confirmed = makeDb({
      event: eventDummy({ kehadiranDikonfirmasiPada: NOW, nilaiPoin: 0 }),
      participants: [pesertaDummy(101, 11, { hadir: true })],
    });
    await expectError(registrationService.adminRemoveParticipant(1, 101, confirmed.deps), 409, MSG.PARTICIPANT_HAS_POINTS);
    expect(confirmed.tx.eventParticipant.delete).not.toHaveBeenCalled();
    expect(confirmed.state.participants).toHaveLength(1);
  });

  it.each([
    ["unmarked (hadir null)", null],
    ["absent (hadir false)", false],
  ])("adminRemoveParticipant: confirmed event, %s and no ledger rows -> removed under the lock", async (_l, hadir) => {
    const db = makeDb({
      event: eventDummy({ kehadiranDikonfirmasiPada: NOW }),
      participants: [pesertaDummy(101, 11, { hadir }), pesertaDummy(102, 12, { hadir: true })],
      ledger: [{ playerId: 12, eventId: 1, jenis: "kehadiran", poin: 10 }],
    });
    await expect(registrationService.adminRemoveParticipant(1, 101, db.deps)).resolves.toEqual({ success: true });
    expect(db.state.participants.map((p) => p.id)).toEqual([102]);
    expect(db.state.ledger).toHaveLength(1);
    expect(db.state.lockedInTx).toEqual([true]);
    expect(db.state.writesOutsideTx).toBe(0);
  });

  it.each([
    ["net 0 (+10 / -10)", [10, -10]],
    ["positive", [10]],
  ])("adminRemoveParticipant: confirmed event, hadir false but ledger rows %s -> 409", async (_l, poins) => {
    const db = makeDb({
      event: eventDummy({ kehadiranDikonfirmasiPada: NOW }),
      participants: [pesertaDummy(101, 11, { hadir: false })],
      ledger: poins.map((poin) => ({ playerId: 11, eventId: 1, jenis: "kehadiran", poin })),
    });
    await expectError(registrationService.adminRemoveParticipant(1, 101, db.deps), 409, MSG.PARTICIPANT_HAS_POINTS);
    expect(db.tx.eventParticipant.delete).not.toHaveBeenCalled();
  });

  it("adminRemoveParticipant: ledger rows of another event do not block removal on a confirmed event", async () => {
    const db = makeDb({
      event: eventDummy({ kehadiranDikonfirmasiPada: NOW }),
      participants: [pesertaDummy(101, 11, { hadir: false })],
      ledger: [{ playerId: 11, eventId: 2, jenis: "kehadiran", poin: 10 }],
    });
    await expect(registrationService.adminRemoveParticipant(1, 101, db.deps)).resolves.toEqual({ success: true });
  });

  it("adminRemoveParticipant: unconfirmed event, participant with points -> 409; without -> removed", async () => {

    const withRows = makeDb({
      participants: [pesertaDummy(101, 11), pesertaDummy(102, 12)],
      ledger: [{ playerId: 11, eventId: 1, jenis: "kehadiran", poin: 10 }],
    });
    await expectError(registrationService.adminRemoveParticipant(1, 101, withRows.deps), 409, MSG.PARTICIPANT_HAS_POINTS);
    // Another participant without points can still be removed.
    await expect(registrationService.adminRemoveParticipant(1, 102, withRows.deps)).resolves.toEqual({ success: true });
    expect(withRows.state.lockedInTx.every(Boolean)).toBe(true);
  });

  it("cancelSelf: member with points from the event -> 409", async () => {
    const db = makeDb({
      event: eventDummy({ status: "open", tglEvent: FUTURE }),
      participants: [pesertaDummy(101, 11)],
      ledger: [{ playerId: 11, eventId: 1, jenis: "kehadiran", poin: 10 }],
    });
    await expectError(
      registrationService.cancelSelf({ id: 5, role: "user", playerId: 11 }, 1, db.deps),
      409,
      MSG.PARTICIPANT_HAS_POINTS,
    );
    expect(db.tx.eventParticipant.delete).not.toHaveBeenCalled();
  });
});

describe("getLeaderboard", () => {
  function lbDb({ poinRows = [], hadirRows = [], players = [] } = {}) {
    return {
      pointTransaction: { groupBy: vi.fn(async () => poinRows) },
      eventParticipant: { groupBy: vi.fn(async () => hadirRows) },
      // Honors the isActive filter like the database would.
      player: {
        findMany: vi.fn(async ({ where }) =>
          players.filter((p) => where.id.in.includes(p.id) && (where.isActive === undefined || p.isActive === where.isActive)),
        ),
      },
    };
  }

  it("all time: sums per player, inactive players left out, ties share a rank", async () => {
    const prisma = lbDb({
      poinRows: [
        { playerId: 11, _sum: { poin: 20 } },
        { playerId: 12, _sum: { poin: 20 } },
        { playerId: 13, _sum: { poin: 10 } },
        { playerId: 14, _sum: { poin: 99 } },
      ],
      hadirRows: [
        { playerId: 11, _count: { _all: 2 } },
        { playerId: 12, _count: { _all: 2 } },
        { playerId: 13, _count: { _all: 1 } },
        { playerId: 14, _count: { _all: 9 } },
      ],
      players: [
        { id: 11, nama: "Pemain Satu", isActive: true },
        { id: 12, nama: "Pemain Dua", isActive: true },
        { id: 13, nama: "Pemain Tiga", isActive: true },
        { id: 14, nama: "Pemain Nonaktif", isActive: false },
      ],
    });
    const r = await getLeaderboard({}, { prisma, now: NOW });
    expect(r.periode).toBe("semua");
    expect(r.tahun).toBeNull();
    expect(r.peringkat).toEqual([
      { rank: 1, playerId: 12, nama: "Pemain Dua", totalPoin: 20, jumlahHadir: 2 },
      { rank: 1, playerId: 11, nama: "Pemain Satu", totalPoin: 20, jumlahHadir: 2 },
      { rank: 3, playerId: 13, nama: "Pemain Tiga", totalPoin: 10, jumlahHadir: 1 },
    ]);
    expect(prisma.pointTransaction.groupBy.mock.calls[0][0].where).toEqual({});
    expect(prisma.eventParticipant.groupBy.mock.calls[0][0].where).toEqual({
      hadir: true,
      event: { kehadiranDikonfirmasiPada: { not: null } },
    });
    expect(prisma.player.findMany.mock.calls[0][0].where.isActive).toBe(true);
  });

  it("per year: filters by event tglEvent (or createdAt without an event) in WIB", async () => {
    const prisma = lbDb();
    const r = await getLeaderboard({ periode: "tahun", tahun: "2025" }, { prisma, now: NOW });
    expect(r).toEqual({ periode: "tahun", tahun: 2025, peringkat: [] });
    const rentang = rentangTahun(2025);
    expect(prisma.pointTransaction.groupBy.mock.calls[0][0].where).toEqual({
      OR: [
        { eventId: { not: null }, event: { is: { tglEvent: rentang } } },
        { eventId: null, createdAt: rentang },
      ],
    });
    expect(prisma.eventParticipant.groupBy.mock.calls[0][0].where).toEqual({
      hadir: true,
      event: { kehadiranDikonfirmasiPada: { not: null }, tglEvent: rentang },
    });
    // No ledger and no attendance: players are not queried at all.
    expect(prisma.player.findMany).not.toHaveBeenCalled();
  });

  it("invalid query -> 400 before touching the database", async () => {
    const prisma = lbDb();
    await expectError(getLeaderboard({ periode: "minggu" }, { prisma, now: NOW }), 400, MSG.PERIODE_INVALID);
    expect(prisma.pointTransaction.groupBy).not.toHaveBeenCalled();
  });
});
