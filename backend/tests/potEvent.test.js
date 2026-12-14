/**
 * Pot per event (plan docs/rencana/2026-12-14-form-event-htm-bayar.md,
 * bagian B, B5-B9): potEventService.simpanPotEvent and its validators.
 * No database: a fake Prisma client logs every call and whether it happened
 * inside $transaction. Dummy data only.
 */
import { describe, it, expect, vi } from "vitest";
import potEventService from "../services/potEventService";

const { simpanPotEvent, validasiBody, potEfektif, isValidPot, formatPot, groupChanges, MSG, MAX_POT_PER_REQUEST } =
  potEventService;

const event = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  status: "open",
  formasi: "2-2-1",
  jumlahTim: 2,
  kehadiranDikonfirmasiPada: null,
  ...over,
});

// Participants of event 1 (dummy players 501..503) and one of event 2.
const PESERTA = () => [
  { id: 11, eventId: 1, playerId: 501, potUntukEvent: null, skillPot: 2 },
  { id: 12, eventId: 1, playerId: 502, potUntukEvent: 4, skillPot: 3 },
  { id: 13, eventId: 1, playerId: 503, potUntukEvent: null, skillPot: 1 },
  { id: 21, eventId: 2, playerId: 601, potUntukEvent: null, skillPot: 5 },
];

function makeDb({ ev = event(), rows = PESERTA(), updateManyImpl } = {}) {
  const state = { inTx: false, log: [], txOptions: undefined, committed: false };
  const players = new Map(rows.map((r) => [r.playerId, { id: r.playerId, skillPot: r.skillPot }]));
  let data = rows.map(({ skillPot: _s, ...r }) => ({ ...r }));
  let pending = null; // copy changed inside the transaction, applied on commit
  const rec = (name) => state.log.push(`${state.inTx ? "tx" : "db"}:${name}`);
  const current = () => (state.inTx ? pending : data);

  const findMany = vi.fn(async (args) => {
    rec("participant.findMany");
    const where = (args && args.where) || {};
    let out = current().filter((r) => where.eventId === undefined || r.eventId === where.eventId);
    if (args && args.orderBy) out = [...out].sort((a, b) => a.id - b.id);
    const sel = args && args.select;
    return out.map((r) => {
      if (!sel) return { ...r };
      const o = {};
      for (const k of Object.keys(sel)) {
        if (k === "player") o.player = { skillPot: players.get(r.playerId).skillPot };
        else o[k] = r[k];
      }
      return o;
    });
  });
  // Single-row update is no longer used by the pot save (kept to assert so).
  const update = vi.fn(async () => rec("participant.update"));
  const updateMany = vi.fn(async (args) => {
    rec("participant.updateMany");
    if (updateManyImpl) return updateManyImpl(args, pending);
    const where = args.where || {};
    const ids = where.id && where.id.in;
    let count = 0;
    for (const row of current()) {
      if (Array.isArray(ids) && !ids.includes(row.id)) continue;
      if (where.eventId !== undefined && row.eventId !== where.eventId) continue;
      Object.assign(row, args.data);
      count += 1;
    }
    return { count };
  });
  const playerModel = {
    update: vi.fn(async () => rec("player.update")),
    updateMany: vi.fn(async () => rec("player.updateMany")),
  };
  const tx = {
    $queryRaw: vi.fn(async () => {
      rec("lock");
      return ev ? [{ id: ev.id }] : [];
    }),
    event: {
      findUnique: vi.fn(async () => {
        rec("event.findUnique");
        return ev;
      }),
    },
    eventParticipant: { findMany, update, updateMany },
    player: playerModel,
  };
  const prisma = {
    eventParticipant: { findMany, update, updateMany },
    player: playerModel,
    $transaction: vi.fn(async (fn, opts) => {
      state.txOptions = opts;
      state.inTx = true;
      pending = data.map((r) => ({ ...r }));
      try {
        const result = await fn(tx);
        data = pending; // commit
        state.committed = true;
        return result;
      } finally {
        state.inTx = false;
        pending = null;
      }
    }),
  };
  return { prisma, tx, state, players, rows: () => data };
}

describe("isValidPot / potEfektif / formatPot (pure)", () => {
  it.each([1, 2, 3, 4, 5, null])("pot %j is valid", (v) => expect(isValidPot(v)).toBe(true));
  it.each([0, 6, -1, 2.5, "3", true, undefined, NaN, Infinity, [], {}])("pot %j is invalid", (v) =>
    expect(isValidPot(v)).toBe(false),
  );

  it("effective pot = potUntukEvent ?? player.skillPot", () => {
    expect(potEfektif({ potUntukEvent: 4, player: { skillPot: 1 } })).toBe(4);
    expect(potEfektif({ potUntukEvent: null, player: { skillPot: 1 } })).toBe(1);
    expect(potEfektif({ player: { skillPot: 2 } })).toBe(2);
    expect(potEfektif({ potUntukEvent: null, player: { skillPot: null } })).toBeNull();
    expect(potEfektif({ potUntukEvent: null })).toBeNull();
    expect(potEfektif(null)).toBeNull();
  });

  it("formatPot gives only the four response fields", () => {
    expect(formatPot({ id: 11, eventId: 1, playerId: 501, potUntukEvent: null, player: { skillPot: 2 }, noHp: "x" })).toEqual({
      participantId: 11,
      playerId: 501,
      potUntukEvent: null,
      potEfektif: 2,
    });
  });
});

describe("validasiBody", () => {
  it("valid bulk body with 1..5 and null", () => {
    expect(
      validasiBody({
        pot: [
          { participantId: 1, pot: 1 },
          { participantId: 2, pot: 5 },
          { participantId: 3, pot: null },
        ],
      }),
    ).toEqual([
      { participantId: 1, pot: 1 },
      { participantId: 2, pot: 5 },
      { participantId: 3, pot: null },
    ]);
  });

  it("ignores extra fields per item (no mass assignment)", () => {
    expect(validasiBody({ pot: [{ participantId: 1, pot: 2, skillPot: 5, eventId: 9 }] })).toEqual([
      { participantId: 1, pot: 2 },
    ]);
  });

  it.each([
    ["undefined body", undefined, MSG.BODY_INVALID],
    ["null body", null, MSG.BODY_INVALID],
    ["string body", "x", MSG.BODY_INVALID],
    ["array body", [{ participantId: 1, pot: 1 }], MSG.BODY_INVALID],
    ["no pot", {}, MSG.BODY_INVALID],
    ["pot not array", { pot: { participantId: 1, pot: 1 } }, MSG.BODY_INVALID],
    ["pot empty", { pot: [] }, MSG.BODY_INVALID],
    ["item null", { pot: [null] }, MSG.ITEM_INVALID],
    ["item array", { pot: [[1, 1]] }, MSG.ITEM_INVALID],
    ["participantId missing", { pot: [{ pot: 1 }] }, MSG.ITEM_INVALID],
    ["participantId string", { pot: [{ participantId: "1", pot: 1 }] }, MSG.ITEM_INVALID],
    ["participantId decimal", { pot: [{ participantId: 1.5, pot: 1 }] }, MSG.ITEM_INVALID],
    ["participantId 0", { pot: [{ participantId: 0, pot: 1 }] }, MSG.ITEM_INVALID],
    ["participantId negative", { pot: [{ participantId: -1, pot: 1 }] }, MSG.ITEM_INVALID],
    ["pot missing", { pot: [{ participantId: 1 }] }, MSG.ITEM_INVALID],
    ["pot 0", { pot: [{ participantId: 1, pot: 0 }] }, MSG.ITEM_INVALID],
    ["pot 6", { pot: [{ participantId: 1, pot: 6 }] }, MSG.ITEM_INVALID],
    ["pot decimal", { pot: [{ participantId: 1, pot: 2.5 }] }, MSG.ITEM_INVALID],
    ["pot string", { pot: [{ participantId: 1, pot: "2" }] }, MSG.ITEM_INVALID],
    ["pot boolean", { pot: [{ participantId: 1, pot: true }] }, MSG.ITEM_INVALID],
    ["duplicate participantId", { pot: [{ participantId: 1, pot: 1 }, { participantId: 1, pot: 2 }] }, MSG.DUPLICATE],
  ])("%s -> 400", (_l, body, message) => {
    expect(() => validasiBody(body)).toThrow(expect.objectContaining({ status: 400, message }));
  });

  it("more than the hard cap -> 400 TOO_MANY", () => {
    const pot = Array.from({ length: MAX_POT_PER_REQUEST + 1 }, (_, i) => ({ participantId: i + 1, pot: 1 }));
    expect(() => validasiBody({ pot })).toThrow(expect.objectContaining({ status: 400, message: MSG.TOO_MANY }));
  });
});

describe("simpanPotEvent", () => {
  it("bulk valid: writes only changed rows, in one transaction after lockEvent, TX_OPTIONS", async () => {
    const f = makeDb();
    const data = await simpanPotEvent("1", {
      pot: [
        { participantId: 11, pot: 5 }, // null -> 5
        { participantId: 12, pot: null }, // 4 -> null (follow master)
        { participantId: 13, pot: null }, // unchanged
      ],
    }, { prisma: f.prisma });

    expect(f.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(f.state.txOptions).toEqual({ maxWait: 5000, timeout: 10000 });
    expect(f.state.log).toEqual([
      "tx:lock",
      "tx:event.findUnique",
      "tx:participant.findMany",
      "tx:participant.updateMany",
      "tx:participant.updateMany",
      "db:participant.findMany", // response read after commit (S2)
    ]);
    expect(f.tx.eventParticipant.update).not.toHaveBeenCalled();
    expect(f.tx.eventParticipant.updateMany.mock.calls.map((c) => c[0])).toEqual([
      { where: { id: { in: [11] }, eventId: 1 }, data: { potUntukEvent: 5 } },
      { where: { id: { in: [12] }, eventId: 1 }, data: { potUntukEvent: null } },
    ]);
    expect(data).toEqual([
      { participantId: 11, playerId: 501, potUntukEvent: 5, potEfektif: 5 },
      { participantId: 12, playerId: 502, potUntukEvent: null, potEfektif: 3 },
      { participantId: 13, playerId: 503, potUntukEvent: null, potEfektif: 1 },
    ]);
  });

  it("the lock is a parameterized SELECT ... FOR UPDATE on the event row", async () => {
    const f = makeDb();
    await simpanPotEvent(1, { pot: [{ participantId: 11, pot: 2 }] }, { prisma: f.prisma });
    const [strings, ...values] = f.tx.$queryRaw.mock.calls[0];
    expect(strings.join("?")).toMatch(/SELECT id FROM events WHERE id = \? FOR UPDATE/);
    expect(values).toEqual([1]);
  });

  it("response is read after commit and lists every participant of the event (ordered by id)", async () => {
    const f = makeDb();
    const data = await simpanPotEvent(1, { pot: [{ participantId: 13, pot: 3 }] }, { prisma: f.prisma });
    expect(f.state.committed).toBe(true);
    const last = f.prisma.eventParticipant.findMany.mock.calls.at(-1)[0];
    expect(last.where).toEqual({ eventId: 1 });
    expect(last.orderBy).toEqual({ id: "asc" });
    expect(data.map((d) => d.participantId)).toEqual([11, 12, 13]);
    expect(data.find((d) => d.participantId === 13)).toEqual({ participantId: 13, playerId: 503, potUntukEvent: 3, potEfektif: 3 });
    expect(JSON.stringify(data)).not.toContain("601");
  });

  it.each([1, 2, 3, 4, 5, null])("pot %j is stored as given", async (pot) => {
    const f = makeDb();
    const data = await simpanPotEvent(1, { pot: [{ participantId: 12, pot }] }, { prisma: f.prisma });
    expect(f.rows().find((r) => r.id === 12).potUntukEvent).toBe(pot);
    expect(data.find((d) => d.participantId === 12).potEfektif).toBe(pot ?? 3);
  });

  it("does not change the master players.skill_pot", async () => {
    const f = makeDb();
    await simpanPotEvent(1, { pot: [{ participantId: 11, pot: 5, skillPot: 5 }] }, { prisma: f.prisma });
    expect(f.prisma.player.update).not.toHaveBeenCalled();
    expect(f.prisma.player.updateMany).not.toHaveBeenCalled();
    expect(f.players.get(501).skillPot).toBe(2);
    expect(f.tx.eventParticipant.updateMany).toHaveBeenCalled();
    for (const [args] of f.tx.eventParticipant.updateMany.mock.calls) {
      expect(Object.keys(args.data)).toEqual(["potUntukEvent"]);
    }
  });

  it("duplicate participantId -> 400 before any database call", async () => {
    const f = makeDb();
    await expect(
      simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }, { participantId: 11, pot: 2 }] }, { prisma: f.prisma }),
    ).rejects.toMatchObject({ status: 400, message: MSG.DUPLICATE });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
    expect(f.state.log).toEqual([]);
  });

  it("participant of another event -> 404 and NOTHING written (checked before any update)", async () => {
    const f = makeDb();
    await expect(
      simpanPotEvent(1, {
        pot: [
          { participantId: 11, pot: 5 },
          { participantId: 12, pot: 1 },
          { participantId: 21, pot: 2 }, // event 2
        ],
      }, { prisma: f.prisma }),
    ).rejects.toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
    expect(f.state.committed).toBe(false);
    expect(f.rows().map((r) => r.potUntukEvent)).toEqual([null, 4, null, null]);
  });

  it("unknown participant id (also > INT4) -> 404, nothing written", async () => {
    for (const participantId of [999, 2147483648]) {
      const f = makeDb();
      await expect(
        simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }, { participantId, pot: 1 }] }, { prisma: f.prisma }),
      ).rejects.toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
      expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
    }
  });

  it("a row returned with another eventId is not trusted (explicit eventId check)", async () => {
    const f = makeDb();
    f.tx.eventParticipant.findMany = vi.fn(async () => [
      { id: 11, eventId: 1, potUntukEvent: null },
      { id: 21, eventId: 2, potUntukEvent: null },
    ]);
    await expect(
      simpanPotEvent(1, { pot: [{ participantId: 21, pot: 1 }] }, { prisma: f.prisma }),
    ).rejects.toMatchObject({ status: 404 });
    expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
  });

  it("more items than the event has participants -> 404 Participant not found (membership first), nothing written", async () => {
    const f = makeDb({ rows: PESERTA().slice(0, 2) });
    await expect(
      simpanPotEvent(1, {
        pot: [
          { participantId: 11, pot: 1 },
          { participantId: 12, pot: 1 },
          { participantId: 13, pot: 1 },
        ],
      }, { prisma: f.prisma }),
    ).rejects.toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
    expect(f.state.committed).toBe(false);
  });

  it("event without participants -> 404 Participant not found, nothing written", async () => {
    const f = makeDb({ rows: [] });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toMatchObject({
      status: 404,
      message: MSG.PARTICIPANT_NOT_FOUND,
    });
    expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
  });

  it("exactly the number of participants is allowed", async () => {
    const f = makeDb();
    const data = await simpanPotEvent(1, {
      pot: [
        { participantId: 11, pot: 1 },
        { participantId: 12, pot: 1 },
        { participantId: 13, pot: 1 },
      ],
    }, { prisma: f.prisma });
    expect(data.map((d) => d.potEfektif)).toEqual([1, 1, 1]);
  });

  it("non-football event -> 400, nothing read or written after the lock", async () => {
    const f = makeDb({ ev: event({ jenis: "non_football" }) });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toMatchObject({
      status: 400,
      message: MSG.NOT_FOOTBALL,
    });
    expect(f.state.log).toEqual(["tx:lock", "tx:event.findUnique"]);
  });

  it("event without jenis counts as football (legacy rows)", async () => {
    const f = makeDb({ ev: event({ jenis: undefined }) });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).resolves.toHaveLength(3);
  });

  it("missing event -> 404", async () => {
    const f = makeDb({ ev: null });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toMatchObject({
      status: 404,
      message: "Event not found",
    });
    expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
  });

  it.each(["abc", "1x", "0", "-1", "1.5", "2147483648", "", undefined, null, 1.5])(
    "event id %j -> 404 without a transaction",
    async (id) => {
      const f = makeDb();
      await expect(simpanPotEvent(id, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toMatchObject({
        status: 404,
        message: MSG.EVENT_NOT_FOUND,
      });
      expect(f.prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it("invalid body -> 400 without a transaction", async () => {
    const f = makeDb();
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 9 }] }, { prisma: f.prisma })).rejects.toMatchObject({
      status: 400,
    });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("not locked by attendance confirmation, status completed, or matches (B8)", async () => {
    const f = makeDb({
      ev: event({ status: "completed", kehadiranDikonfirmasiPada: new Date("2026-12-01T00:00:00Z") }),
    });
    f.tx.pertandingan = { count: vi.fn(async () => 3) };
    const data = await simpanPotEvent(1, { pot: [{ participantId: 11, pot: 4 }] }, { prisma: f.prisma });
    expect(data[0].potUntukEvent).toBe(4);
    expect(f.tx.pertandingan.count).not.toHaveBeenCalled();
  });

  it("no change at all -> no update, 200 with current rows", async () => {
    const f = makeDb();
    const data = await simpanPotEvent(1, { pot: [{ participantId: 12, pot: 4 }, { participantId: 11, pot: null }] }, {
      prisma: f.prisma,
    });
    expect(f.tx.eventParticipant.updateMany).not.toHaveBeenCalled();
    expect(data[1]).toEqual({ participantId: 12, playerId: 502, potUntukEvent: 4, potEfektif: 4 });
  });

  it("P2025 during the updateMany -> 404", async () => {
    const f = makeDb({
      updateManyImpl: async () => {
        const err = new Error("gone");
        err.code = "P2025";
        throw err;
      },
    });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toMatchObject({
      status: 404,
      message: MSG.PARTICIPANT_NOT_FOUND,
    });
  });

  it("other errors (P2028 timeout) are passed through unchanged", async () => {
    const f = makeDb();
    const err = Object.assign(new Error("timeout"), { code: "P2028" });
    f.prisma.$transaction = vi.fn(async () => {
      throw err;
    });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toBe(err);
  });

  it("the response never contains player data other than the pot fields", async () => {
    const f = makeDb();
    const data = await simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma });
    for (const d of data) expect(Object.keys(d).sort()).toEqual(["participantId", "playerId", "potEfektif", "potUntukEvent"]);
    const sel = f.prisma.eventParticipant.findMany.mock.calls.at(-1)[0].select;
    expect(sel.player).toEqual({ select: { skillPot: true } });
  });
});

describe("grouped writes (one updateMany per new pot value)", () => {
  // Dummy event 1 with 7 participants (ids 31..37), pot values mixed.
  const BANYAK = () => [
    { id: 31, eventId: 1, playerId: 701, potUntukEvent: null, skillPot: 1 },
    { id: 32, eventId: 1, playerId: 702, potUntukEvent: 2, skillPot: 2 },
    { id: 33, eventId: 1, playerId: 703, potUntukEvent: 3, skillPot: 3 },
    { id: 34, eventId: 1, playerId: 704, potUntukEvent: null, skillPot: 4 },
    { id: 35, eventId: 1, playerId: 705, potUntukEvent: 5, skillPot: 5 },
    { id: 36, eventId: 1, playerId: 706, potUntukEvent: 1, skillPot: 1 },
    { id: 37, eventId: 1, playerId: 707, potUntukEvent: 4, skillPot: 2 },
  ];

  it("5 changed rows with 3 distinct new values -> exactly 3 updateMany with the right ids and eventId", async () => {
    const f = makeDb({ rows: BANYAK() });
    const data = await simpanPotEvent(1, {
      pot: [
        { participantId: 31, pot: 4 }, // null -> 4
        { participantId: 32, pot: null }, // 2 -> null
        { participantId: 33, pot: 4 }, // 3 -> 4
        { participantId: 34, pot: 1 }, // null -> 1
        { participantId: 35, pot: null }, // 5 -> null
        { participantId: 36, pot: 1 }, // unchanged
        { participantId: 37, pot: 4 }, // unchanged
      ],
    }, { prisma: f.prisma });

    const calls = f.tx.eventParticipant.updateMany.mock.calls.map((c) => c[0]);
    expect(calls).toEqual([
      { where: { id: { in: [34] }, eventId: 1 }, data: { potUntukEvent: 1 } },
      { where: { id: { in: [31, 33] }, eventId: 1 }, data: { potUntukEvent: 4 } },
      { where: { id: { in: [32, 35] }, eventId: 1 }, data: { potUntukEvent: null } },
    ]);
    // Unchanged rows (36, 37) are never sent.
    const sent = calls.flatMap((c) => c.where.id.in);
    expect(sent).not.toContain(36);
    expect(sent).not.toContain(37);
    expect(f.tx.eventParticipant.update).not.toHaveBeenCalled();
    expect(data.map((d) => d.potUntukEvent)).toEqual([4, null, 4, 1, null, 1, 4]);
  });

  it("at most 6 queries (1..5 and null) even for 500 changed rows", async () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({
      id: 1000 + i,
      eventId: 1,
      playerId: 9000 + i,
      potUntukEvent: null,
      skillPot: 3,
    }));
    // Half start at 2 so that null is also a changing target value.
    for (let i = 0; i < 250; i += 1) rows[i].potUntukEvent = 2;
    const f = makeDb({ rows });
    const values = [1, 2, 3, 4, 5, null];
    const pot = rows.map((r, i) => ({ participantId: r.id, pot: values[i % 6] }));
    await simpanPotEvent(1, { pot }, { prisma: f.prisma });
    const calls = f.tx.eventParticipant.updateMany.mock.calls.map((c) => c[0]);
    expect(calls.length).toBe(6);
    expect(calls.map((c) => c.data.potUntukEvent)).toEqual([1, 2, 3, 4, 5, null]);
    for (const c of calls) expect(c.where.eventId).toBe(1);
    const total = calls.reduce((n, c) => n + c.where.id.in.length, 0);
    const changed = pot.filter((p, i) => (rows[i].potUntukEvent ?? null) !== p.pot).length;
    expect(total).toBe(changed);
  });

  it("count lower than expected -> 404 and the transaction is rolled back (no row changed)", async () => {
    const f = makeDb({
      rows: BANYAK(),
      updateManyImpl: async (args, pending) => {
        // First group applies; the second reports a vanished row.
        const ids = args.where.id.in;
        if (args.data.potUntukEvent === null) return { count: ids.length - 1 };
        for (const r of pending) if (ids.includes(r.id)) Object.assign(r, args.data);
        return { count: ids.length };
      },
    });
    await expect(
      simpanPotEvent(1, {
        pot: [
          { participantId: 31, pot: 4 },
          { participantId: 32, pot: null },
          { participantId: 35, pot: null },
        ],
      }, { prisma: f.prisma }),
    ).rejects.toMatchObject({ status: 404, message: MSG.PARTICIPANT_NOT_FOUND });
    expect(f.tx.eventParticipant.updateMany).toHaveBeenCalledTimes(2);
    expect(f.state.committed).toBe(false);
    expect(f.rows().map((r) => r.potUntukEvent)).toEqual([null, 2, 3, null, 5, 1, 4]);
    // No response read after a failed transaction.
    expect(f.state.log.filter((x) => x.startsWith("db:"))).toEqual([]);
  });

  it("missing updateMany result -> 404 (treated as count 0)", async () => {
    const f = makeDb({ updateManyImpl: async () => undefined });
    await expect(simpanPotEvent(1, { pot: [{ participantId: 11, pot: 1 }] }, { prisma: f.prisma })).rejects.toMatchObject({
      status: 404,
    });
    expect(f.state.committed).toBe(false);
  });

  it("groupChanges (pure): skips unchanged, groups by value, order 1..5 then null, ids in request order", () => {
    const byId = new Map([
      [1, { id: 1, potUntukEvent: null }],
      [2, { id: 2, potUntukEvent: 3 }],
      [3, { id: 3, potUntukEvent: 3 }],
      [4, { id: 4, potUntukEvent: undefined }],
    ]);
    expect(
      groupChanges(
        [
          { participantId: 3, pot: null },
          { participantId: 1, pot: 5 },
          { participantId: 2, pot: 3 },
          { participantId: 4, pot: null },
        ],
        byId,
      ),
    ).toEqual([
      { pot: 5, ids: [1] },
      { pot: null, ids: [3] },
    ]);
    expect(groupChanges([{ participantId: 2, pot: 3 }], byId)).toEqual([]);
  });
});
