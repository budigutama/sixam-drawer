/**
 * F5a T2: saveTeamAssignments validation, status transition and response.
 * randomizerService.db is swapped for a fake; no database. Dummy data only.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import randomizerService from "../services/randomizerService";

const MSG = randomizerService.SAVE_MSG;

const EVENT = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  formasi: "2-2-1",
  jumlahTim: 2,
  jumlahGk: 1,
  jumlahDef: 2,
  jumlahMid: 2,
  jumlahFw: 1,
  status: "open",
  kehadiranDikonfirmasiPada: null,
  ...over,
});

// Participants as seen INSIDE the transaction (after the lock).
const TX_PARTICIPANTS = [1, 2, 3, 4].map((id) => ({
  playerId: id,
  player: { id, nama: `Pemain ${id}`, skillPot: (id % 3) + 1 },
}));

function makeDb({ event = EVENT(), participants = TX_PARTICIPANTS, pertandingan = 0 } = {}) {
  const state = { inTx: false, calls: [] };
  const track = (name, impl) =>
    vi.fn(async (...args) => {
      state.calls.push([name, state.inTx]);
      return impl(...args);
    });
  const tx = {
    $queryRaw: track("$queryRaw", async () => []),
    event: { findUnique: track("event.findUnique", async () => event), update: track("event.update", async () => ({})) },
    eventParticipant: { findMany: track("eventParticipant.findMany", async () => participants) },
    teamAssignment: {
      deleteMany: track("teamAssignment.deleteMany", async () => ({})),
      createMany: track("teamAssignment.createMany", async () => ({})),
    },
    // F5b: number of matches of the event (A15)
    pertandingan: { count: track("pertandingan.count", async () => pertandingan) },
  };
  const db = {
    // Top-level client: a different (stale) participant list. Must not be used.
    $queryRaw: vi.fn(async () => []),
    event: { findUnique: vi.fn(async () => event), update: vi.fn(async () => ({})) },
    eventParticipant: { findMany: vi.fn(async () => [...participants, { playerId: 99, player: { id: 99 } }]) },
    teamAssignment: { deleteMany: vi.fn(async () => ({})), createMany: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (fn) => {
      state.inTx = true;
      try {
        return await fn(tx);
      } finally {
        state.inTx = false;
      }
    }),
  };
  return { db, tx, state };
}

const validTeams = () => [
  { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }], DEF: [{ id: 2 }], MID: [], FW: [] } },
  { teamId: 2, teamColor: "Hitam", players: { GK: [{ id: 3 }], DEF: [], MID: [{ id: 4 }], FW: [] } },
];

let saved;
let f;
beforeEach(() => {
  saved = randomizerService.db;
  f = makeDb();
  randomizerService.db = f.db;
});
afterEach(() => {
  randomizerService.db = saved;
});

async function expect400(teams, message) {
  const p = randomizerService.saveTeamAssignments(1, teams);
  await expect(p).rejects.toMatchObject({ name: "ServiceError", status: 400, ...(message ? { message } : {}) });
  expect(f.tx.teamAssignment.deleteMany).not.toHaveBeenCalled();
  expect(f.tx.teamAssignment.createMany).not.toHaveBeenCalled();
  expect(f.tx.event.update).not.toHaveBeenCalled();
}

describe("saveTeamAssignments: validation (nothing written)", () => {
  it("empty teams array -> 400", async () => {
    await expect400([], "At least one team is required.");
  });

  it("number of teams differs from event.jumlahTim -> 400", async () => {
    await expect400([validTeams()[0]], "Number of teams must match the event (expected 2).");
  });

  it("teams without any player -> 400 (would wipe the drawing)", async () => {
    const t = validTeams();
    t[0].players = {};
    t[1].players = { GK: [] };
    await expect400(t, MSG.NO_PLAYERS);
  });

  it("player who is not a participant of this event -> 400", async () => {
    const t = validTeams();
    t[1].players.FW = [{ id: 99 }];
    await expect400(t, "Player 99 is not a participant of this event.");
  });

  it("duplicate player (same or other team) -> 400", async () => {
    const t = validTeams();
    t[1].players.FW = [{ id: 1 }];
    await expect400(t, "Player 1 appears more than once.");
    const t2 = validTeams();
    t2[0].players.DEF = [{ id: 2 }, { id: 2 }];
    await expect400(t2, "Player 2 appears more than once.");
  });

  it("unknown position key -> 400", async () => {
    const t = validTeams();
    t[0].players.CLR = [{ id: 4 }];
    await expect400(t, "Unknown position. Allowed: GK, DEF, MID, FW.");
  });

  it.each([[0], [3], [1.5], ["1"], [null], [undefined]])("teamId %s out of range / not an integer -> 400", async (bad) => {
    const t = validTeams();
    t[1].teamId = bad;
    await expect400(t, "Each teamId must be a unique whole number from 1 to 2.");
  });

  it("duplicate teamId -> 400", async () => {
    const t = validTeams();
    t[1].teamId = 1;
    await expect400(t, MSG.TEAM_ID.replace("{n}", "2"));
  });

  it("duplicate color (case/space-insensitive) -> 400", async () => {
    const t = validTeams();
    t[1].teamColor = " merah ";
    await expect400(t, "Each team must have a different color.");
  });

  it.each([[""], ["   "], ["x".repeat(31)], [null], [5]])("bad color %s -> 400", async (bad) => {
    const t = validTeams();
    t[0].teamColor = bad;
    await expect400(t, "Each team needs a color of 1 to 30 characters.");
  });

  it("player without an integer id -> 400", async () => {
    const t = validTeams();
    t[0].players.FW = [{ id: "1" }];
    await expect400(t, "Each player must have a valid id.");
  });

  it("position value that is not an array -> 400", async () => {
    const t = validTeams();
    t[0].players.FW = { id: 4 };
    await expect400(t, "Invalid teams data.");
  });

  it("malformed body -> 400 before any transaction", async () => {
    for (const bad of [undefined, null, "x", {}, [null], [{ teamId: 1 }], [{ teamId: 1, players: [] }]]) {
      await expect(randomizerService.saveTeamAssignments(1, bad)).rejects.toMatchObject({
        status: 400,
        message: "Invalid teams data.",
      });
    }
    expect(f.db.$transaction).not.toHaveBeenCalled();
  });

  it("non-football event -> 400", async () => {
    f = makeDb({ event: EVENT({ jenis: "non_football", jumlahTim: null }) });
    randomizerService.db = f.db;
    await expect400(validTeams(), "Team drawing is only available for football events.");
  });

  it("unknown event -> 404", async () => {
    f = makeDb({ event: null });
    randomizerService.db = f.db;
    await expect(randomizerService.saveTeamAssignments(1, validTeams())).rejects.toMatchObject({ status: 404 });
  });

  it("validates against participants read in the transaction after the lock", async () => {
    // Player 4 left the event before the lock was taken: the tx list no longer has it.
    f = makeDb({ participants: TX_PARTICIPANTS.filter((p) => p.playerId !== 4) });
    randomizerService.db = f.db;
    await expect400(validTeams(), "Player 4 is not a participant of this event.");
    const names = f.state.calls.map(([n]) => n);
    expect(names.slice(0, 3)).toEqual(["$queryRaw", "event.findUnique", "eventParticipant.findMany"]);
    expect(f.state.calls.every(([, inTx]) => inTx)).toBe(true);
    expect(f.db.eventParticipant.findMany).not.toHaveBeenCalled();
    expect(f.tx.eventParticipant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { eventId: 1 } }),
    );
  });

  it("Prisma P2003 (foreign key) -> 400 with a safe message", async () => {
    f.tx.teamAssignment.createMany.mockRejectedValueOnce(
      Object.assign(new Error("Foreign key constraint failed secret-detail"), { code: "P2003" }),
    );
    await expect(randomizerService.saveTeamAssignments(1, validTeams())).rejects.toMatchObject({
      name: "ServiceError",
      status: 400,
      message: "Player or event no longer exists. Reload and try again.",
    });
  });

  it("other errors propagate unchanged", async () => {
    const boom = new Error("boom");
    f.tx.teamAssignment.deleteMany.mockRejectedValueOnce(boom);
    await expect(randomizerService.saveTeamAssignments(1, validTeams())).rejects.toBe(boom);
  });
});

describe("saveTeamAssignments: success", () => {
  it("writes the validated assignments and returns the GET /teams format", async () => {
    const t = validTeams();
    t[0].teamColor = "  Merah ";
    const result = await randomizerService.saveTeamAssignments(1, t);

    expect(f.tx.teamAssignment.deleteMany).toHaveBeenCalledWith({ where: { eventId: 1 } });
    expect(f.tx.teamAssignment.createMany).toHaveBeenCalledWith({
      data: [
        { eventId: 1, playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK" },
        { eventId: 1, playerId: 2, teamNumber: 1, teamColor: "Merah", posisi: "DEF" },
        { eventId: 1, playerId: 3, teamNumber: 2, teamColor: "Hitam", posisi: "GK" },
        { eventId: 1, playerId: 4, teamNumber: 2, teamColor: "Hitam", posisi: "MID" },
      ],
    });
    expect(result).toEqual([
      {
        teamNumber: 1,
        teamColor: "Merah",
        players: { GK: [{ id: 1, nama: "Pemain 1", skillPot: 2, pot: 2 }], DEF: [{ id: 2, nama: "Pemain 2", skillPot: 3, pot: 3 }], MID: [], FW: [] },
      },
      {
        teamNumber: 2,
        teamColor: "Hitam",
        players: { GK: [{ id: 3, nama: "Pemain 3", skillPot: 1, pot: 1 }], DEF: [], MID: [{ id: 4, nama: "Pemain 4", skillPot: 2, pot: 2 }], FW: [] },
      },
    ]);
  });

  it("teams may be sent in any order; response is sorted by teamNumber", async () => {
    const result = await randomizerService.saveTeamAssignments(1, validTeams().reverse());
    expect(result.map((t) => t.teamNumber)).toEqual([1, 2]);
  });

  it("not every participant must be placed (reserves are simply left out)", async () => {
    const t = validTeams();
    t[1].players.MID = [];
    await randomizerService.saveTeamAssignments(1, t);
    expect(f.tx.teamAssignment.createMany.mock.calls[0][0].data).toHaveLength(3);
  });
});

describe("saveTeamAssignments: status transition (owner decision Q1)", () => {
  it.each(["draft", "open"])("%s -> closed", async (status) => {
    f = makeDb({ event: EVENT({ status }) });
    randomizerService.db = f.db;
    await randomizerService.saveTeamAssignments(1, validTeams());
    expect(f.tx.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { status: "closed" } });
  });

  it.each(["closed", "completed"])("%s stays unchanged", async (status) => {
    f = makeDb({ event: EVENT({ status }) });
    randomizerService.db = f.db;
    await randomizerService.saveTeamAssignments(1, validTeams());
    expect(f.tx.event.update).not.toHaveBeenCalled();
    expect(f.tx.teamAssignment.createMany).toHaveBeenCalled();
  });

  it("event with confirmed attendance can still be saved (F4 rule 7)", async () => {
    f = makeDb({
      event: EVENT({ status: "completed", kehadiranDikonfirmasiPada: new Date("2026-01-01T02:00:00Z"), kehadiranDikonfirmasiOleh: 1 }),
    });
    randomizerService.db = f.db;
    const result = await randomizerService.saveTeamAssignments(1, validTeams());
    expect(result).toHaveLength(2);
    expect(f.tx.teamAssignment.createMany).toHaveBeenCalled();
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });
});

describe("formatTeams: unknown positions are kept in their own bucket", () => {
  it("does not crash on a legacy posisi and keeps the player", () => {
    const players = new Map([
      [1, { nama: "Pemain 1", skillPot: 1 }],
      [2, { nama: "Pemain 2", skillPot: 2 }],
      [3, { nama: "Pemain 3", skillPot: 3 }],
    ]);
    const out = randomizerService.formatTeams(
      [
        { teamNumber: 1, teamColor: "Merah", playerId: 1, posisi: "GK" },
        { teamNumber: 1, teamColor: "Merah", playerId: 2, posisi: "WING" },
        { teamNumber: 1, teamColor: "Merah", playerId: 3, posisi: "__proto__" },
      ],
      players,
    );
    expect(out).toHaveLength(1);
    expect(out[0].players.GK).toEqual([{ id: 1, nama: "Pemain 1", skillPot: 1 }]);
    expect(out[0].players.WING).toEqual([{ id: 2, nama: "Pemain 2", skillPot: 2 }]);
    expect(Object.hasOwn(out[0].players, "__proto__")).toBe(true);
    expect(out[0].players["__proto__"]).toEqual([{ id: 3, nama: "Pemain 3", skillPot: 3 }]);
    expect({}.GK).toBeUndefined();
  });
});

describe("saveTeamAssignments: effective pot in the (admin) response (B9)", () => {
  it("pot = potUntukEvent when set, else skillPot; skillPot unchanged; potUntukEvent selected in tx", async () => {
    f = makeDb({
      participants: [
        { playerId: 1, potUntukEvent: 5, player: { id: 1, nama: "Pemain 1", skillPot: 2 } },
        { playerId: 2, potUntukEvent: null, player: { id: 2, nama: "Pemain 2", skillPot: 3 } },
        { playerId: 3, player: { id: 3, nama: "Pemain 3", skillPot: 1 } },
        { playerId: 4, potUntukEvent: 1, player: { id: 4, nama: "Pemain 4", skillPot: 4 } },
      ],
    });
    randomizerService.db = f.db;
    const result = await randomizerService.saveTeamAssignments(1, validTeams());
    expect(result[0].players.GK).toEqual([{ id: 1, nama: "Pemain 1", skillPot: 2, pot: 5 }]);
    expect(result[0].players.DEF).toEqual([{ id: 2, nama: "Pemain 2", skillPot: 3, pot: 3 }]);
    expect(result[1].players.GK).toEqual([{ id: 3, nama: "Pemain 3", skillPot: 1, pot: 1 }]);
    expect(result[1].players.MID).toEqual([{ id: 4, nama: "Pemain 4", skillPot: 4, pot: 1 }]);
    const select = f.tx.eventParticipant.findMany.mock.calls[0][0].select;
    expect(select.potUntukEvent).toBe(true);
    // Assignments never carry a pot (team_assignments has no pot column).
    for (const a of f.tx.teamAssignment.createMany.mock.calls[0][0].data) {
      expect(Object.keys(a).sort()).toEqual(["eventId", "playerId", "posisi", "teamColor", "teamNumber"]);
    }
  });

  it("formatTeams without withPot keeps the member shape (no pot)", () => {
    const out = randomizerService.formatTeams(
      [{ playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK" }],
      new Map([[1, { id: 1, nama: "Pemain 1", skillPot: 2, pot: 5 }]]),
    );
    expect(out[0].players.GK).toEqual([{ id: 1, nama: "Pemain 1", skillPot: 2 }]);
    const admin = randomizerService.formatTeams(
      [{ playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK" }],
      new Map([[1, { id: 1, nama: "Pemain 1", skillPot: 2, pot: 5 }]]),
      { withPot: true },
    );
    expect(admin[0].players.GK).toEqual([{ id: 1, nama: "Pemain 1", skillPot: 2, pot: 5 }]);
  });

  it("save-teams validation is unchanged: a pot field in the body is ignored", async () => {
    const t = validTeams();
    t[0].players.GK = [{ id: 1, pot: 5, skillPot: 5 }];
    await randomizerService.saveTeamAssignments(1, t);
    expect(f.tx.teamAssignment.createMany.mock.calls[0][0].data[0]).toEqual({
      eventId: 1, playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK",
    });
  });
});
