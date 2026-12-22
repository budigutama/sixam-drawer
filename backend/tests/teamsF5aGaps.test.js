/**
 * F5a (penguji): gaps not covered by saveTeams.test.js / randomizerService.test.js.
 * - race between save-teams and member registration / admin removal (in-memory
 *   store with a real FOR UPDATE style lock per event row)
 * - malicious / odd save-teams bodies
 * - event setup edge cases (non_football, draft, invalid jumlahTim, jumlahTim
 *   changed between randomize and save)
 * - GET teams data for members (no noHp, drafts hidden, no attendance fields)
 * - distributeByPot / randomizeEvent properties over many seeded iterations
 * - F4 interaction (ledger untouched, attendance confirmation untouched)
 * No database. Dummy data only ("Pemain N", dummy phone numbers 0800...).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import randomizerService from "../services/randomizerService";
import registrationService from "../services/registrationService";
import eventService from "../services/eventService";
import pointService from "../services/pointService";
import { forViewer } from "../services/playerPrivacy";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const SAVE_MSG = randomizerService.SAVE_MSG;
const REG_MSG = registrationService.MSG;

const NOW = new Date("2026-06-01T00:00:00Z");
const FUTURE = new Date("2026-06-20T23:00:00Z");
const PAST = new Date("2026-05-20T23:00:00Z");

const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 2, role: "user", playerId: null };

const dummyPlayer = (id, over = {}) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `0800000${String(id).padStart(5, "0")}`,
  posisiDefault: "MID",
  skillPot: (id % 3) + 1,
  isActive: true,
  ...over,
});

const baseEvent = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  status: "open",
  tglEvent: FUTURE,
  batasDaftar: null,
  formasi: "2-2-1",
  jumlahTim: 2,
  jumlahGk: 1,
  jumlahDef: 2,
  jumlahMid: 2,
  jumlahFw: 1,
  nilaiPoin: 10,
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  ...over,
});

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * In-memory Prisma-like client. `$queryRaw` (lockEvent's SELECT ... FOR UPDATE)
 * takes an exclusive lock that is released when the transaction ends, so two
 * transactions on the same event really serialize. Every tx call yields, so
 * without the lock the transactions would interleave.
 */
function makeStore({ event = baseEvent(), participants = [], players = [], assignments = [], points = [] } = {}) {
  const s = {
    event: { ...event },
    participants: participants.map((p) => ({ ...p })),
    players: new Map(players.map((p) => [p.id, { ...p }])),
    assignments: assignments.map((a) => ({ ...a })),
    points: [...points],
    log: [],
    modelsTouched: new Set(),
  };
  let nextParticipantId = 1000;
  let lockChain = Promise.resolve();

  const participantOut = (p) => ({ ...p, player: s.players.get(p.playerId) ? { ...s.players.get(p.playerId) } : null });

  function makeTx(ctx, label) {
    const tx = {
      $queryRaw: async () => {
        let release;
        const mine = new Promise((r) => {
          release = r;
        });
        const prev = lockChain;
        lockChain = prev.then(() => mine);
        await prev;
        ctx.release = release;
        s.log.push(`${label}:lock`);
        return [];
      },
      event: {
        findUnique: async ({ where }) => {
          await tick();
          return where.id === s.event.id ? { ...s.event } : null;
        },
        update: async ({ data }) => {
          await tick();
          Object.assign(s.event, data);
          s.log.push(`${label}:event.update:${JSON.stringify(data)}`);
          return { ...s.event };
        },
      },
      player: {
        findUnique: async ({ where }) => {
          await tick();
          const p = s.players.get(where.id);
          return p ? { ...p } : null;
        },
      },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: {
        findMany: async ({ where }) => {
          await tick();
          return s.participants.filter((p) => p.eventId === where.eventId).map(participantOut);
        },
        findUnique: async ({ where }) => {
          await tick();
          let p;
          if (where.id !== undefined) p = s.participants.find((x) => x.id === where.id);
          else {
            const k = where.eventId_playerId;
            p = s.participants.find((x) => x.eventId === k.eventId && x.playerId === k.playerId);
          }
          return p ? { ...p } : null;
        },
        create: async ({ data }) => {
          await tick();
          const row = { id: nextParticipantId++, hadir: null, ...data };
          s.participants.push(row);
          s.log.push(`${label}:participant.create:${data.playerId}`);
          return participantOut(row);
        },
        delete: async ({ where }) => {
          await tick();
          const i = s.participants.findIndex((x) => x.id === where.id);
          if (i < 0) throw Object.assign(new Error("not found"), { code: "P2025" });
          const [row] = s.participants.splice(i, 1);
          s.log.push(`${label}:participant.delete:${row.playerId}`);
          return row;
        },
      },
      teamAssignment: {
        count: async ({ where }) => {
          await tick();
          return s.assignments.filter((a) => a.eventId === where.eventId).length;
        },
        deleteMany: async ({ where }) => {
          await tick();
          s.assignments = s.assignments.filter(
            (a) => !(a.eventId === where.eventId && (where.playerId === undefined || a.playerId === where.playerId)),
          );
          return {};
        },
        createMany: async ({ data }) => {
          await tick();
          // Same FK rule as the database: player and event must exist.
          for (const row of data) {
            if (!s.players.has(row.playerId) || row.eventId !== s.event.id) {
              throw Object.assign(new Error("FK detail"), { code: "P2003" });
            }
          }
          s.assignments.push(...data.map((d) => ({ ...d })));
          s.log.push(`${label}:assignments.create:${data.length}`);
          return { count: data.length };
        },
      },
      // F5b: no matches in these tests (A15 guard reads the count)
      pertandingan: {
        count: async () => {
          await tick();
          return 0;
        },
      },
      motmEvent: {
        findUnique: async () => {
          await tick();
          return null;
        },
      },
      pointTransaction: {
        count: async ({ where }) => {
          await tick();
          return s.points.filter((p) => p.eventId === where.eventId && (where.playerId === undefined || p.playerId === where.playerId)).length;
        },
      },
    };
    // Record which models a transaction touches.
    return new Proxy(tx, {
      get(target, prop) {
        if (typeof prop === "string") s.modelsTouched.add(`${label}:${prop}`);
        return target[prop];
      },
    });
  }

  let txCount = 0;
  const db = {
    $transaction: async (fn) => {
      const ctx = {};
      const label = `tx${++txCount}`;
      try {
        return await fn(makeTx(ctx, label));
      } finally {
        if (ctx.release) ctx.release();
      }
    },
  };
  return { db, s };
}

const P = (id, posisi) => ({ id: 100 + id, eventId: 1, playerId: id, posisiUntukEvent: posisi, didaftarkanOleh: "admin", hadir: null });

// 4 participants: 2 GK, 1 DEF, 1 MID. Player 5 (unregistered member) wants FW.
const PLAYERS = [1, 2, 3, 4, 5, 6].map((id) => dummyPlayer(id));
const PARTICIPANTS = [P(1, "GK"), P(2, "DEF"), P(3, "GK"), P(4, "MID")];

const teamsBody = () => [
  { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }], DEF: [{ id: 2 }], MID: [], FW: [] } },
  { teamId: 2, teamColor: "Hitam", players: { GK: [{ id: 3 }], DEF: [], MID: [{ id: 4 }], FW: [] } },
];

let savedRandDb;
beforeEach(() => {
  savedRandDb = randomizerService.db;
});
afterEach(() => {
  randomizerService.db = savedRandDb;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Race: save-teams vs. registration / removal
// ---------------------------------------------------------------------------
describe("F5a race: save-teams and registration share the event row lock", () => {
  const member5 = { id: 50, role: "user", playerId: 5, terverifikasi: true };

  it("save first, member registers concurrently -> registration refused (409), not counted, not in teams", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;

    const [save, reg] = await Promise.allSettled([
      randomizerService.saveTeamAssignments(1, teamsBody()),
      registrationService.registerSelf(member5, "1", { posisi: "FW" }, { prisma: db, now: NOW }),
    ]);

    expect(save.status).toBe("fulfilled");
    expect(reg.status).toBe("rejected");
    expect(reg.reason).toMatchObject({ status: 409 });
    // Save moved the event to closed, so the registration sees a closed event.
    expect(reg.reason.message).toBe(REG_MSG.NOT_OPEN);
    expect(s.participants.map((p) => p.playerId)).toEqual([1, 2, 3, 4]);
    expect(s.event.status).toBe("closed");
    // Serialized: the registration's lock comes after the whole save.
    const i = s.log.indexOf("tx2:lock");
    expect(i).toBeGreaterThan(s.log.findIndex((l) => l.startsWith("tx1:assignments.create")));
    expect(i).toBeGreaterThan(s.log.findIndex((l) => l.startsWith("tx1:event.update")));
  });

  it("closed event reopened by admin after save -> registration still refused (TEAMS_DRAWN)", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, teamsBody());
    s.event.status = "open"; // admin edits status back to open

    await expect(
      registrationService.registerSelf(member5, "1", { posisi: "FW" }, { prisma: db, now: NOW }),
    ).rejects.toMatchObject({ status: 409, message: REG_MSG.TEAMS_DRAWN });
    // Cancel of an existing participant is refused as well.
    const member1 = { id: 51, role: "user", playerId: 1, terverifikasi: true };
    await expect(registrationService.cancelSelf(member1, "1", { prisma: db, now: NOW })).rejects.toMatchObject({
      status: 409,
      message: REG_MSG.TEAMS_DRAWN,
    });
    expect(s.participants).toHaveLength(4);
  });

  it("registration first, save concurrently -> save sees the new participant (validated inside the lock)", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    const body = teamsBody();
    body[0].players.FW = [{ id: 5 }]; // admin's body already places player 5

    const [reg, save] = await Promise.allSettled([
      registrationService.registerSelf(member5, "1", { posisi: "FW" }, { prisma: db, now: NOW }),
      randomizerService.saveTeamAssignments(1, body),
    ]);
    expect(reg.status).toBe("fulfilled");
    expect(save.status).toBe("fulfilled");
    expect(s.assignments.map((a) => a.playerId).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("registration first, save body without the newcomer -> saved, newcomer stays a reserve (not assigned)", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    const [reg, save] = await Promise.allSettled([
      registrationService.registerSelf(member5, "1", { posisi: "FW" }, { prisma: db, now: NOW }),
      randomizerService.saveTeamAssignments(1, teamsBody()),
    ]);
    expect(reg.status).toBe("fulfilled");
    expect(save.status).toBe("fulfilled");
    expect(s.participants.map((p) => p.playerId)).toContain(5);
    expect(s.assignments.map((a) => a.playerId)).not.toContain(5);
  });

  it("participant removed by admin between randomize and save -> save 400 'not a participant', nothing written", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;

    // Participant id 104 = player 4. Removal commits before the save takes the lock.
    await registrationService.adminRemoveParticipant("1", "104", { prisma: db });
    const [save] = await Promise.allSettled([randomizerService.saveTeamAssignments(1, teamsBody())]);
    expect(save.status).toBe("rejected");
    expect(save.reason).toMatchObject({ status: 400, message: "Player 4 is not a participant of this event." });
    expect(s.assignments).toEqual([]);
    expect(s.event.status).toBe("open");
  });

  it("player deleted entirely before createMany (FK) -> 400 safe message, no detail leaked", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    s.players.delete(4); // participant row still there (stale), player gone
    await expect(randomizerService.saveTeamAssignments(1, teamsBody())).rejects.toMatchObject({
      status: 400,
      message: SAVE_MSG.FK,
    });
  });

  // Decision: removing a participant (admin) or cancelling (member) also deletes
  // that player's TeamAssignment for the event, in the same transaction, after
  // lockEvent. A former participant never stays in the saved teams.
  it("removing a participant after save also removes their team assignment", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, teamsBody());
    const before = s.assignments.length;
    await registrationService.adminRemoveParticipant("1", "104", { prisma: db });
    expect(s.participants.map((p) => p.playerId)).not.toContain(4);
    expect(s.assignments.map((a) => a.playerId)).not.toContain(4);
    expect(s.assignments).toHaveLength(before - 1);
  });

  // Race form: removal and save started together. Both take the event lock
  // first, so either the save sees player 4 gone (400) or the removal deletes
  // the assignment the save just wrote.
  it("concurrent removal + save never leaves a non-participant in the saved teams", async () => {
    for (const order of ["remove-first", "save-first"]) {
      const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
      randomizerService.db = db;
      const remove = () => registrationService.adminRemoveParticipant("1", "104", { prisma: db });
      const save = () => randomizerService.saveTeamAssignments(1, teamsBody());
      const results = await Promise.allSettled(order === "remove-first" ? [remove(), save()] : [save(), remove()]);
      const removal = order === "remove-first" ? results[0] : results[1];
      expect(removal.status).toBe("fulfilled");
      const participantIds = s.participants.map((p) => p.playerId);
      expect(participantIds).not.toContain(4);
      for (const a of s.assignments) expect(participantIds).toContain(a.playerId);
    }
  });

  it("removal reads the participant only after the event lock", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    await registrationService.adminRemoveParticipant("1", "104", { prisma: db });
    const tx = s.log.filter((l) => l.startsWith("tx1:"));
    expect(tx[0]).toBe("tx1:lock");
    expect(s.modelsTouched.has("tx1:teamAssignment")).toBe(true);
  });

  it("member cancel deletes only this event's assignment of that player (other events untouched)", async () => {
    const other = { eventId: 2, playerId: 5, teamNumber: 1, teamColor: "Merah", posisi: "FW" };
    const { db, s } = makeStore({
      participants: [...PARTICIPANTS, { ...P(5, "FW"), didaftarkanOleh: "self" }],
      players: PLAYERS,
      assignments: [other],
    });
    await registrationService.cancelSelf({ id: 9, role: "user", playerId: 5, terverifikasi: true }, "1", { prisma: db, now: NOW });
    expect(s.participants.map((p) => p.playerId)).not.toContain(5);
    expect(s.assignments).toEqual([other]);
  });

  it("member cancel after teams are saved is still refused (409), participant and assignment kept", async () => {
    const { db, s } = makeStore({
      participants: [...PARTICIPANTS, { ...P(5, "FW"), didaftarkanOleh: "self" }],
      players: PLAYERS,
    });
    randomizerService.db = db;
    s.event.status = "open";
    const body = teamsBody();
    body[0].players.FW = [{ id: 5 }];
    await randomizerService.saveTeamAssignments(1, body);
    s.event.status = "open"; // even if an admin re-opened it, saved teams block cancelling
    await expect(
      registrationService.cancelSelf({ id: 9, role: "user", playerId: 5, terverifikasi: true }, "1", { prisma: db, now: NOW }),
    ).rejects.toMatchObject({ status: 409 });
    expect(s.participants.map((p) => p.playerId)).toContain(5);
    expect(s.assignments.map((a) => a.playerId)).toContain(5);
  });
});

// ---------------------------------------------------------------------------
// Event setup edge cases
// ---------------------------------------------------------------------------
describe("F5a event edge cases", () => {
  const randDb = (event) => ({
    event: { findUnique: vi.fn(async () => event) },
    teamColor: { findMany: vi.fn(async () => [{ colorName: "Merah" }, { colorName: "Hitam" }, { colorName: "Putih" }]) },
  });
  const withParts = (over = {}) => ({
    ...baseEvent(over),
    participants: PARTICIPANTS.map((p) => ({ ...p, player: dummyPlayer(p.playerId) })),
  });

  it.each([[null], [0], [-1], [1.5], ["2"], [undefined], [NaN]])(
    "randomize with jumlahTim %s -> 400, colors never queried",
    async (jumlahTim) => {
      const db = randDb(withParts({ jumlahTim }));
      randomizerService.db = db;
      await expect(randomizerService.randomizeEvent(1)).rejects.toMatchObject({
        status: 400,
        message: "Event has no valid formation or number of teams.",
      });
      expect(db.teamColor.findMany).not.toHaveBeenCalled();
    },
  );

  it.each([[null], [0], [-1], [1.5], ["2"]])("save with jumlahTim %s -> 400 inside the lock, nothing written", async (jumlahTim) => {
    const { db, s } = makeStore({ event: baseEvent({ jumlahTim }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await expect(randomizerService.saveTeamAssignments(1, teamsBody())).rejects.toMatchObject({
      status: 400,
      message: "Event has no valid formation or number of teams.",
    });
    expect(s.assignments).toEqual([]);
    expect(s.event.status).toBe("open");
  });

  // Capacity source = formasi (same as the registration quota), not the
  // jumlahGk/Def/Mid/Fw columns which can be null on older events.
  it("formasi set but jumlah* columns null -> capacity from formasi, nobody wrongly a reserve", async () => {
    const parts = [P(1, "GK"), P(2, "DEF"), P(3, "GK"), P(4, "MID"), P(5, "FW"), P(6, "DEF")];
    const ev = {
      ...baseEvent({ formasi: "2-2-1", jumlahGk: null, jumlahDef: null, jumlahMid: null, jumlahFw: null }),
      participants: parts.map((p) => ({ ...p, player: dummyPlayer(p.playerId) })),
    };
    randomizerService.db = randDb(ev);
    const { teams, cadangan } = await randomizerService.randomizeEvent(1);
    expect(cadangan).toEqual([]);
    const placed = teams.flatMap((t) => Object.values(t.players).flat().map((pl) => pl.id));
    expect(placed.sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("columns disagree with formasi -> formasi wins (same as registration quota)", async () => {
    // formasi 1-0-0: 1 GK + 1 DEF per team; columns claim 2 DEF.
    const parts = [P(1, "GK"), P(2, "DEF"), P(3, "DEF"), P(4, "DEF")];
    const ev = {
      ...baseEvent({ formasi: "1-0-0", jumlahDef: 2, jumlahMid: 2, jumlahFw: 1 }),
      participants: parts.map((p) => ({ ...p, player: dummyPlayer(p.playerId) })),
    };
    randomizerService.db = randDb(ev);
    const { teams, cadangan } = await randomizerService.randomizeEvent(1);
    for (const t of teams) expect(t.players.DEF.length).toBeLessThanOrEqual(1);
    expect(cadangan.map((c) => c.id)).toHaveLength(1);
  });

  it.each([[null], [undefined], [""], ["abc"], ["4-4"], ["4-4-2-1"], ["x-4-2"], ["-1-4-2"], [442]])(
    "randomize with broken formasi %s -> 400 existing message, colors never queried",
    async (formasi) => {
      const db = randDb(withParts({ formasi }));
      randomizerService.db = db;
      await expect(randomizerService.randomizeEvent(1)).rejects.toMatchObject({
        status: 400,
        message: "Event has no valid formation or number of teams.",
      });
      expect(db.teamColor.findMany).not.toHaveBeenCalled();
    },
  );

  it("save with broken formasi -> 400 inside the lock, nothing written", async () => {
    const { db, s } = makeStore({ event: baseEvent({ formasi: "rusak" }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await expect(randomizerService.saveTeamAssignments(1, teamsBody())).rejects.toMatchObject({
      status: 400,
      message: "Event has no valid formation or number of teams.",
    });
    expect(s.assignments).toEqual([]);
    expect(s.event.status).toBe("open");
  });

  it("non_football: randomize 400 and save 400, event untouched", async () => {
    randomizerService.db = randDb(withParts({ jenis: "non_football", jumlahTim: null }));
    await expect(randomizerService.randomizeEvent(1)).rejects.toMatchObject({ status: 400, message: randomizerService.NOT_FOOTBALL_MSG });

    // Even with a jumlahTim left over from a football past, non_football wins.
    const { db, s } = makeStore({ event: baseEvent({ jenis: "non_football" }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await expect(randomizerService.saveTeamAssignments(1, teamsBody())).rejects.toMatchObject({
      status: 400,
      message: randomizerService.NOT_FOOTBALL_MSG,
    });
    expect(s.assignments).toEqual([]);
    expect(s.event.status).toBe("open");
  });

  it("missing jenis is treated as football (legacy rows)", async () => {
    randomizerService.db = randDb(withParts({ jenis: undefined }));
    const { teams } = await randomizerService.randomizeEvent(1);
    expect(teams).toHaveLength(2);
  });

  it("draft event: admin may randomize and save; status becomes closed", async () => {
    randomizerService.db = randDb(withParts({ status: "draft" }));
    const { teams } = await randomizerService.randomizeEvent(1);
    expect(teams).toHaveLength(2);

    const { db, s } = makeStore({ event: baseEvent({ status: "draft" }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, teamsBody());
    expect(s.event.status).toBe("closed");
  });

  it.each([[NaN], [undefined], ["1"], [1.5]])("randomize/save with eventId %s -> 404 without touching the db", async (id) => {
    const db = { event: { findUnique: vi.fn() }, $transaction: vi.fn() };
    randomizerService.db = db;
    await expect(randomizerService.randomizeEvent(id)).rejects.toMatchObject({ status: 404 });
    await expect(randomizerService.saveTeamAssignments(id, teamsBody())).rejects.toMatchObject({ status: 404 });
    expect(db.event.findUnique).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("jumlahTim changed between randomize and save -> 400 team count, nothing written", async () => {
    randomizerService.db = randDb(withParts({ jumlahTim: 2 }));
    const { teams } = await randomizerService.randomizeEvent(1);

    const { db, s } = makeStore({ event: baseEvent({ jumlahTim: 3 }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await expect(randomizerService.saveTeamAssignments(1, teams)).rejects.toMatchObject({
      status: 400,
      message: "Number of teams must match the event (expected 3).",
    });
    expect(s.assignments).toEqual([]);
  });

  it("randomize -> save round trip: body from randomize is accepted; reserves are not assigned", async () => {
    // Formation 1 GK per team, 2 teams: 3 GKs -> one is a reserve.
    const event = baseEvent({ jumlahDef: 1, jumlahMid: 1, jumlahFw: 0, formasi: "1-1-0" });
    const parts = [P(1, "GK"), P(2, "DEF"), P(3, "GK"), P(4, "MID"), P(5, "GK"), P(6, null)];
    randomizerService.db = randDb({ ...event, participants: parts.map((p) => ({ ...p, player: dummyPlayer(p.playerId) })) });
    const { teams, cadangan } = await randomizerService.randomizeEvent(1);
    expect(cadangan.map((p) => p.id)).toContain(6);
    expect(cadangan).toHaveLength(2);

    // Send it back exactly like a client would (JSON round trip, extra fields included).
    const body = JSON.parse(JSON.stringify(teams));
    const { db, s } = makeStore({ event, participants: parts, players: PLAYERS });
    randomizerService.db = db;
    const saved = await randomizerService.saveTeamAssignments(1, body);

    const placed = teams.flatMap((t) => Object.values(t.players).flat()).map((p) => p.id).sort();
    expect(s.assignments.map((a) => a.playerId).sort()).toEqual(placed);
    for (const r of cadangan) expect(s.assignments.map((a) => a.playerId)).not.toContain(r.id);
    expect(saved.map((t) => t.teamColor).sort()).toEqual(teams.map((t) => t.teamColor).sort());
    expect(JSON.stringify(saved)).not.toContain("noHp");
    expect(JSON.stringify(saved)).not.toContain("0800000");
  });
});

// ---------------------------------------------------------------------------
// Malicious / odd bodies
// ---------------------------------------------------------------------------
describe("F5a save-teams: malicious and odd bodies", () => {
  let store;
  beforeEach(() => {
    store = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = store.db;
  });

  async function expect400(teams, message) {
    await expect(randomizerService.saveTeamAssignments(1, teams)).rejects.toMatchObject({
      name: "ServiceError",
      status: 400,
      ...(message ? { message } : {}),
    });
    expect(store.s.assignments).toEqual([]);
    expect(store.s.event.status).toBe("open");
  }

  it("players with an own '__proto__' key (from JSON.parse) -> 400 position, prototype not polluted", async () => {
    const t = JSON.parse(
      '[{"teamId":1,"teamColor":"Merah","players":{"__proto__":[{"id":1}],"GK":[]}},{"teamId":2,"teamColor":"Hitam","players":{"GK":[{"id":3}]}}]',
    );
    await expect400(t, SAVE_MSG.POSITION);
    expect({}.GK).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("0");
  });

  it("players with 'constructor' / 'toString' / 'hasOwnProperty' keys -> 400 position", async () => {
    for (const key of ["constructor", "toString", "hasOwnProperty", "prototype"]) {
      const t = teamsBody();
      t[0].players[key] = [{ id: 2 }];
      await expect400(t, SAVE_MSG.POSITION);
    }
  });

  it("team-level '__proto__' (JSON.parse) does not supply teamId -> 400", async () => {
    const t = JSON.parse(
      '[{"__proto__":{"teamId":1,"teamColor":"Merah"},"players":{"GK":[{"id":1}]}},{"teamId":2,"teamColor":"Hitam","players":{"GK":[{"id":3}]}}]',
    );
    await expect400(t, "Each teamId must be a unique whole number from 1 to 2.");
  });

  it("inherited players keys are ignored (only own keys count)", async () => {
    const t = teamsBody();
    t[1].players = Object.assign(Object.create({ FW: [{ id: 99 }] }), t[1].players);
    await randomizerService.saveTeamAssignments(1, t);
    expect(store.s.assignments.map((a) => a.playerId)).not.toContain(99);
  });

  it.each([
    ["string '1'", "1"],
    ["float 1.5", 1.5],
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["boolean", true],
    ["array [1]", [1]],
    ["object", { valueOf: () => 1 }],
    ["missing", undefined],
  ])("player id %s -> 400 invalid id", async (_label, id) => {
    const t = teamsBody();
    t[0].players.FW = [{ id }];
    await expect400(t, SAVE_MSG.PLAYER_ID);
  });

  it.each([[null], ["x"], [1], [[1]]])("player entry %s (not an object) -> 400 invalid id", async (entry) => {
    const t = teamsBody();
    t[0].players.FW = [entry];
    await expect400(t, SAVE_MSG.PLAYER_ID);
  });

  it.each([[0], [-1], [2 ** 31], [Number.MAX_SAFE_INTEGER]])("player id %s (integer, not a participant) -> 400 not a participant", async (id) => {
    const t = teamsBody();
    t[0].players.FW = [{ id }];
    await expect400(t, `Player ${id} is not a participant of this event.`);
  });

  it("player 5 exists but is not a participant of this event -> 400", async () => {
    const t = teamsBody();
    t[0].players.FW = [{ id: 5 }];
    await expect400(t, "Player 5 is not a participant of this event.");
  });

  it.each([["gk"], ["Gk"], ["GK "], [" GK"], ["GOALKEEPER"], ["CB"], [""]])("position key %j -> 400", async (key) => {
    const t = teamsBody();
    t[0].players[key] = [{ id: 2 }];
    delete t[0].players.DEF;
    await expect400(t, SAVE_MSG.POSITION);
  });

  it("teamColor with HTML/script (<= 30 chars) is stored verbatim (trimmed); escaping is the client's job", async () => {
    const t = teamsBody();
    t[0].teamColor = "<script>alert(1)</script>"; // 25 chars
    const res = await randomizerService.saveTeamAssignments(1, t);
    expect(store.s.assignments.filter((a) => a.teamNumber === 1).every((a) => a.teamColor === "<script>alert(1)</script>")).toBe(true);
    expect(res[0].teamColor).toBe("<script>alert(1)</script>");
  });

  it("teamColor with HTML over 30 chars -> 400", async () => {
    const t = teamsBody();
    t[0].teamColor = '<img src=x onerror="alert(1)">!'; // 31 chars
    expect(t[0].teamColor.length).toBe(31);
    await expect400(t, SAVE_MSG.COLOR);
  });

  it("teamColor exactly 30 chars after trim is accepted", async () => {
    const t = teamsBody();
    t[0].teamColor = `  ${"a".repeat(30)}  `;
    await randomizerService.saveTeamAssignments(1, t);
    expect(store.s.assignments[0].teamColor).toBe("a".repeat(30));
  });

  it("teamColor objects / arrays -> 400", async () => {
    for (const bad of [{ toString: () => "Merah" }, ["Merah"], true]) {
      const t = teamsBody();
      t[0].teamColor = bad;
      await expect400(t, SAVE_MSG.COLOR);
    }
  });

  it("very large arrays are refused quickly and nothing is written", async () => {
    // 10 000 teams
    const many = Array.from({ length: 10000 }, (_, i) => ({ teamId: i + 1, teamColor: `W${i}`, players: {} }));
    await expect400(many, "Number of teams must match the event (expected 2).");

    // 10 000 players that are not participants
    const t = teamsBody();
    t[0].players.FW = Array.from({ length: 10000 }, (_, i) => ({ id: 10000 + i }));
    await expect400(t, "Player 10000 is not a participant of this event.");

    // 10 000 copies of the same participant
    const t2 = teamsBody();
    t2[0].players.FW = Array.from({ length: 10000 }, () => ({ id: 4 }));
    t2[1].players.MID = [];
    await expect400(t2, "Player 4 appears more than once.");
  });

  it("extra fields in the body cannot override eventId / teamNumber / posisi", async () => {
    const t = teamsBody();
    t[0].eventId = 999;
    t[0].teamNumber = 2;
    t[0].status = "completed";
    t[0].players.GK = [{ id: 1, eventId: 999, teamNumber: 2, posisi: "FW", teamColor: "Hitam", noHp: "080000099999" }];
    await randomizerService.saveTeamAssignments(1, t);
    const a1 = store.s.assignments.find((a) => a.playerId === 1);
    expect(a1).toEqual({ eventId: 1, playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK" });
    expect(store.s.event.status).toBe("closed"); // from open, not "completed" from the body
  });

  it("position in body may differ from posisiUntukEvent (api-dev decision)", async () => {
    const t = teamsBody();
    t[0].players.GK = [];
    t[0].players.FW = [{ id: 1 }]; // registered as GK
    await randomizerService.saveTeamAssignments(1, t);
    expect(store.s.assignments.find((a) => a.playerId === 1).posisi).toBe("FW");
  });

  it("all teams present but every list empty -> 400 NO_PLAYERS (api-dev decision)", async () => {
    const t = teamsBody().map((x) => ({ ...x, players: { GK: [], DEF: [], MID: [], FW: [] } }));
    await expect400(t, SAVE_MSG.NO_PLAYERS);
  });

  it("re-saving replaces the previous drawing (old rows deleted first)", async () => {
    await randomizerService.saveTeamAssignments(1, teamsBody());
    const t = teamsBody();
    t[1].players.MID = [];
    await randomizerService.saveTeamAssignments(1, t);
    expect(store.s.assignments.map((a) => a.playerId).sort()).toEqual([1, 2, 3]);
  });
});

// ---------------------------------------------------------------------------
// GET /api/events/:id/teams data for members (service level)
// ---------------------------------------------------------------------------
describe("F5a GET teams for members (eventService.getEventById + forViewer)", () => {
  let savedEvDb;
  beforeEach(() => {
    savedEvDb = eventService.db;
  });
  afterEach(() => {
    eventService.db = savedEvDb;
  });

  const eventRow = (over = {}) => ({
    ...baseEvent(over),
    participants: [
      { ...P(1, "GK"), hadir: true, hadirDitandaiOleh: 1, player: dummyPlayer(1) },
      { ...P(2, "DEF"), hadir: false, hadirDitandaiOleh: 1, player: dummyPlayer(2) },
    ],
    assignments: [
      { eventId: 1, playerId: 1, teamNumber: 1, teamColor: "Merah", posisi: "GK", player: dummyPlayer(1) },
      { eventId: 1, playerId: 2, teamNumber: 2, teamColor: "Hitam", posisi: "DEF", player: dummyPlayer(2) },
    ],
  });

  it("teams carry only id, nama, skillPot (no noHp, no attendance)", async () => {
    eventService.db = { event: { findUnique: vi.fn(async () => eventRow({ status: "closed", kehadiranDikonfirmasiPada: PAST })) } };
    const event = await eventService.getEventById("1", MEMBER);
    const teams = forViewer(MEMBER, event.teams);
    expect(teams).toHaveLength(2);
    for (const t of teams) {
      expect(Object.keys(t).sort()).toEqual(["players", "teamColor", "teamNumber"]);
      for (const p of Object.values(t.players).flat()) {
        expect(Object.keys(p).sort()).toEqual(["id", "nama", "skillPot"]);
      }
    }
    expect(JSON.stringify(teams)).not.toMatch(/noHp|0800000|hadir|kehadiran/);
  });

  it("draft event -> 404 for a member and anonymous viewer; admin sees it", async () => {
    eventService.db = { event: { findUnique: vi.fn(async () => eventRow({ status: "draft" })) } };
    await expect(eventService.getEventById("1", MEMBER)).rejects.toMatchObject({ status: 404, message: "Event not found" });
    await expect(eventService.getEventById("1", null)).rejects.toMatchObject({ status: 404 });
    const ev = await eventService.getEventById("1", ADMIN);
    expect(ev.teams).toHaveLength(2);
  });

  it("event without assignments -> teams undefined (route sends [])", async () => {
    eventService.db = { event: { findUnique: vi.fn(async () => ({ ...eventRow(), assignments: [] })) } };
    const ev = await eventService.getEventById("1", MEMBER);
    expect(forViewer(MEMBER, ev.teams || [])).toEqual([]);
  });

  it("save response has the same shape as GET teams (admin: with pot; member: without pot, B9)", async () => {
    const { db } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    const saved = await randomizerService.saveTeamAssignments(1, teamsBody());

    const assignments = saved.flatMap((t) =>
      Object.entries(t.players).flatMap(([posisi, ps]) =>
        ps.map((p) => ({ eventId: 1, playerId: p.id, teamNumber: t.teamNumber, teamColor: t.teamColor, posisi, player: dummyPlayer(p.id) })),
      ),
    );
    eventService.db = { event: { findUnique: vi.fn(async () => ({ ...eventRow({ status: "closed" }), assignments })) } };
    const evAdmin = await eventService.getEventById("1", ADMIN);
    expect(evAdmin.teams).toEqual(saved);
    const ev = await eventService.getEventById("1", MEMBER);
    const tanpaPot = saved.map((t) => ({
      ...t,
      players: Object.fromEntries(
        Object.entries(t.players).map(([pos, ps]) => [pos, ps.map(({ pot, ...rest }) => rest)]),
      ),
    }));
    expect(forViewer(MEMBER, ev.teams)).toEqual(tanpaPot);
  });
});

// ---------------------------------------------------------------------------
// Properties (seeded pseudo-random, many iterations)
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("F5a properties: distributeByPot", () => {
  const POTS = [1, 2, 3, 4, null, undefined];

  it("over 500 seeded cases: each player exactly once, capacity respected, counts within 1, overflow only when full", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const rnd = mulberry32(seed);
      vi.spyOn(Math, "random").mockImplementation(rnd);
      const nTeams = 1 + Math.floor(rnd() * 5);
      const cap = Math.floor(rnd() * 5); // 0..4
      const nPlayers = Math.floor(rnd() * (nTeams * cap + 6));
      const players = Array.from({ length: nPlayers }, (_, i) => ({
        id: i + 1,
        nama: `Pemain ${i + 1}`,
        skillPot: POTS[Math.floor(rnd() * POTS.length)],
      }));
      const teams = Array.from({ length: nTeams }, (_, i) => ({
        teamId: i + 1,
        teamColor: `c${i}`,
        players: { GK: [], DEF: [], MID: [], FW: [] },
      }));

      const overflow = randomizerService.distributeByPot(teams, { DEF: players }, "DEF", cap);
      const ctx = `seed ${seed}: teams ${nTeams}, cap ${cap}, players ${nPlayers}`;

      const placed = teams.flatMap((t) => t.players.DEF);
      const all = [...placed, ...overflow].map((p) => p.id).sort((a, b) => a - b);
      expect(all, ctx).toEqual(players.map((p) => p.id));

      const counts = teams.map((t) => t.players.DEF.length);
      expect(Math.max(...counts), ctx).toBeLessThanOrEqual(cap);
      expect(Math.max(...counts) - Math.min(...counts), ctx).toBeLessThanOrEqual(1);
      expect(overflow.length, ctx).toBe(Math.max(0, nPlayers - nTeams * cap));
      if (nPlayers <= nTeams * cap) expect(overflow, ctx).toEqual([]);
      // Other positions untouched.
      for (const t of teams) expect(t.players.GK.length + t.players.MID.length + t.players.FW.length, ctx).toBe(0);
      vi.restoreAllMocks();
    }
  });

  it("over 300 seeded cases: when capacity allows, each pot is spread so per-team pot counts differ by at most 1", () => {
    // Single pot only: with the greedy fewest-first rule this must hold.
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = mulberry32(seed * 7919);
      vi.spyOn(Math, "random").mockImplementation(rnd);
      const nTeams = 2 + Math.floor(rnd() * 4);
      const nPlayers = Math.floor(rnd() * nTeams * 3);
      const players = Array.from({ length: nPlayers }, (_, i) => ({ id: i + 1, skillPot: 2 }));
      const teams = Array.from({ length: nTeams }, () => ({ players: { GK: [], DEF: [], MID: [], FW: [] } }));
      const overflow = randomizerService.distributeByPot(teams, { MID: players }, "MID", 3);
      expect(overflow).toEqual([]);
      const counts = teams.map((t) => t.players.MID.length);
      expect(Math.max(...counts) - Math.min(...counts), `seed ${seed}`).toBeLessThanOrEqual(1);
      vi.restoreAllMocks();
    }
  });

  it("does not mutate the input player list", () => {
    const players = [1, 2, 3].map((id) => ({ id, skillPot: 1 }));
    const copy = JSON.parse(JSON.stringify(players));
    const teams = [{ players: { GK: [], DEF: [], MID: [], FW: [] } }];
    randomizerService.distributeByPot(teams, { FW: players }, "FW", 1);
    expect(players).toEqual(copy);
  });

  it.each([[-1], [1.5], ["2"], [NaN], [undefined]])("invalid capacity %s is treated as 0 (all overflow)", (cap) => {
    const players = [1, 2].map((id) => ({ id, skillPot: 1 }));
    const teams = [{ players: { GK: [], DEF: [], MID: [], FW: [] } }];
    expect(randomizerService.distributeByPot(teams, { FW: players }, "FW", cap)).toHaveLength(2);
    expect(teams[0].players.FW).toEqual([]);
  });
});

describe("F5a properties: randomizeEvent", () => {
  const POS = ["GK", "DEF", "MID", "FW", null, "XYZ", "gk"];

  it("over 200 seeded events: every participant exactly once in teams or cadangan, no noHp, caps respected", async () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rnd = mulberry32(seed * 104729);
      vi.spyOn(Math, "random").mockImplementation(rnd);
      const jumlahTim = 1 + Math.floor(rnd() * 4);
      const per = { GK: 1, DEF: Math.floor(rnd() * 4), MID: Math.floor(rnd() * 4), FW: Math.floor(rnd() * 3) };
      const n = Math.floor(rnd() * 30);
      const participants = Array.from({ length: n }, (_, i) => ({
        id: 500 + i,
        posisiUntukEvent: POS[Math.floor(rnd() * POS.length)],
        player: dummyPlayer(i + 1, { skillPot: 1 + Math.floor(rnd() * 4) }),
      }));
      randomizerService.db = {
        event: {
          findUnique: async () =>
            baseEvent({
              jumlahTim,
              formasi: `${per.DEF}-${per.MID}-${per.FW}`,
              jumlahGk: per.GK,
              jumlahDef: per.DEF,
              jumlahMid: per.MID,
              jumlahFw: per.FW,
              participants,
            }),
        },
        teamColor: { findMany: async () => [{ colorName: "Merah" }, { colorName: "Hitam" }] },
      };
      const { teams, cadangan } = await randomizerService.randomizeEvent(1);
      const ctx = `seed ${seed}`;

      expect(teams, ctx).toHaveLength(jumlahTim);
      const placedIds = teams.flatMap((t) => Object.values(t.players).flat()).map((p) => p.id);
      const all = [...placedIds, ...cadangan.map((p) => p.id)].sort((a, b) => a - b);
      expect(all, ctx).toEqual(participants.map((p) => p.player.id));

      for (const pos of ["GK", "DEF", "MID", "FW"]) {
        const counts = teams.map((t) => t.players[pos].length);
        expect(Math.max(...counts), ctx).toBeLessThanOrEqual(per[pos]);
        expect(Math.max(...counts) - Math.min(...counts), ctx).toBeLessThanOrEqual(1);
        const registered = participants.filter((p) => p.posisiUntukEvent === pos).length;
        const reservesHere = cadangan.filter((p) => p.posisiUntukEvent === pos).length;
        expect(reservesHere, ctx).toBe(Math.max(0, registered - per[pos] * jumlahTim));
        // Everyone placed in a team at `pos` registered for `pos`.
        for (const pl of teams.flatMap((t) => t.players[pos])) {
          expect(participants.find((p) => p.player.id === pl.id).posisiUntukEvent, ctx).toBe(pos);
        }
      }
      // Invalid/missing positions always end up as reserves.
      const invalid = participants.filter((p) => !["GK", "DEF", "MID", "FW"].includes(p.posisiUntukEvent));
      for (const p of invalid) expect(cadangan.map((c) => c.id), ctx).toContain(p.player.id);
      // Team colors unique.
      expect(new Set(teams.map((t) => t.teamColor)).size, ctx).toBe(jumlahTim);
      expect(JSON.stringify({ teams, cadangan }), ctx).not.toMatch(/noHp|0800000/);
      vi.restoreAllMocks();
    }
  });
});

// ---------------------------------------------------------------------------
// F4 interaction
// ---------------------------------------------------------------------------
describe("F5a x F4: save-teams and attendance / points", () => {
  it("save touches only the event lock, event, participants, team assignments and the match count (no point ledger)", async () => {
    const { db, s } = makeStore({
      event: baseEvent({ status: "completed", tglEvent: PAST, kehadiranDikonfirmasiPada: PAST, kehadiranDikonfirmasiOleh: 1 }),
      participants: PARTICIPANTS.map((p) => ({ ...p, hadir: true })),
      players: PLAYERS,
      points: [{ eventId: 1, playerId: 1, jumlah: 10 }],
    });
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, teamsBody());
    const models = [...s.modelsTouched].map((m) => m.split(":")[1]);
    expect(new Set(models)).toEqual(new Set(["$queryRaw", "event", "eventParticipant", "teamAssignment", "pertandingan"]));
    expect(s.points).toEqual([{ eventId: 1, playerId: 1, jumlah: 10 }]);
    // Attendance confirmation and marks untouched.
    expect(s.event.kehadiranDikonfirmasiPada).toBe(PAST);
    expect(s.event.kehadiranDikonfirmasiOleh).toBe(1);
    expect(s.event.status).toBe("completed");
    expect(s.participants.every((p) => p.hadir === true)).toBe(true);
  });

  it("open -> closed by save: the only event field written is status", async () => {
    const { db, s } = makeStore({ participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, teamsBody());
    const updates = s.log.filter((l) => l.includes("event.update"));
    expect(updates).toEqual(['tx1:event.update:{"status":"closed"}']);
  });

  it("after save (open -> closed) attendance may be marked once the event date has arrived", async () => {
    const { db, s } = makeStore({ event: baseEvent({ tglEvent: PAST }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    expect(pointService.cekBolehTandaiKehadiran(s.event, NOW).boleh).toBe(false); // open: not yet
    await randomizerService.saveTeamAssignments(1, teamsBody());
    expect(pointService.cekBolehTandaiKehadiran(s.event, NOW)).toEqual({ boleh: true });
  });

  it.each(["closed", "completed"])("%s event stays markable after save", async (status) => {
    const { db, s } = makeStore({ event: baseEvent({ status, tglEvent: PAST }), participants: PARTICIPANTS, players: PLAYERS });
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, teamsBody());
    expect(s.event.status).toBe(status);
    expect(pointService.cekBolehTandaiKehadiran(s.event, NOW)).toEqual({ boleh: true });
  });
});
