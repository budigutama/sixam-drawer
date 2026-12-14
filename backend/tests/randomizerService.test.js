import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import randomizerService from "../services/randomizerService";

// Dummy players only: never use real participant data in tests.
const dummy = (id, skillPot) => ({ id, nama: `Pemain ${id}`, skillPot });

const emptyTeams = (n) =>
  Array.from({ length: n }, (_, i) => ({
    teamId: i + 1,
    teamColor: `color-${i + 1}`,
    players: { GK: [], DEF: [], MID: [], FW: [] },
  }));

describe("shuffleArray", () => {
  it("keeps the same elements and does not mutate the input", () => {
    const input = [1, 2, 3, 4, 5];
    const out = randomizerService.shuffleArray(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("distributeByPot", () => {
  it("gives each team one player from each pot", () => {
    const teams = emptyTeams(3);
    const players = { DEF: [dummy(1, 1), dummy(2, 1), dummy(3, 1), dummy(4, 2), dummy(5, 2), dummy(6, 2)] };

    randomizerService.distributeByPot(teams, players, "DEF", 2);

    for (const team of teams) {
      const pots = team.players.DEF.map((p) => p.skillPot).sort();
      expect(pots).toEqual([1, 2]);
    }
  });

  it("never puts more players in a team than the formation allows", () => {
    const teams = emptyTeams(2);
    const players = { FW: [1, 2, 3, 4, 5, 6].map((id) => dummy(id, 1)) };

    randomizerService.distributeByPot(teams, players, "FW", 1);

    for (const team of teams) {
      expect(team.players.FW.length).toBeLessThanOrEqual(1);
    }
  });

  it("does not place the same player twice", () => {
    const teams = emptyTeams(3);
    const players = { MID: [1, 2, 3, 4, 5, 6].map((id) => dummy(id, (id % 2) + 1)) };

    randomizerService.distributeByPot(teams, players, "MID", 2);

    const ids = teams.flatMap((t) => t.players.MID.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---------------------------------------------------------------------------
// F5a T1: no player lost while a team has room; overflow -> cadangan
// ---------------------------------------------------------------------------
describe("distributeByPot (F5a)", () => {
  it("2 teams, DEF 4/team, pot sizes 3 + 5: all 8 placed, 4 per team, nothing lost", () => {
    for (let run = 0; run < 200; run++) {
      const teams = emptyTeams(2);
      const players = {
        DEF: [
          ...[1, 2, 3].map((id) => dummy(id, 1)),
          ...[4, 5, 6, 7, 8].map((id) => dummy(id, 2)),
        ],
      };
      const sisa = randomizerService.distributeByPot(teams, players, "DEF", 4);
      expect(sisa).toEqual([]);
      expect(teams.map((t) => t.players.DEF.length)).toEqual([4, 4]);
      const ids = teams.flatMap((t) => t.players.DEF.map((p) => p.id)).sort((a, b) => a - b);
      expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    }
  });

  it("spreads a pot evenly across teams (counts differ by at most 1)", () => {
    for (let run = 0; run < 100; run++) {
      const teams = emptyTeams(3);
      const players = { MID: [1, 2, 3, 4, 5, 6, 7].map((id) => dummy(id, 1)) };
      randomizerService.distributeByPot(teams, players, "MID", 5);
      const counts = teams.map((t) => t.players.MID.length);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  it("returns players over capacity as overflow", () => {
    const teams = emptyTeams(2);
    const players = { FW: [1, 2, 3, 4, 5].map((id) => dummy(id, (id % 3) + 1)) };
    const sisa = randomizerService.distributeByPot(teams, players, "FW", 2);
    expect(teams.map((t) => t.players.FW.length)).toEqual([2, 2]);
    expect(sisa).toHaveLength(1);
    const all = [...teams.flatMap((t) => t.players.FW), ...sisa].map((p) => p.id).sort();
    expect(all).toEqual([1, 2, 3, 4, 5]);
  });

  it("capacity 0 / null puts everyone in overflow", () => {
    const teams = emptyTeams(2);
    const sisa = randomizerService.distributeByPot(teams, { GK: [dummy(1, 1)] }, "GK", 0);
    expect(sisa.map((p) => p.id)).toEqual([1]);
    expect(teams.every((t) => t.players.GK.length === 0)).toBe(true);
  });
});

describe("randomizeEvent (F5a)", () => {
  let saved;
  beforeEach(() => {
    saved = randomizerService.db;
  });
  afterEach(() => {
    randomizerService.db = saved;
  });

  // Dummy player with a dummy phone number, to prove it is never sent.
  const pl = (id, skillPot, posisiDefault = "DEF") => ({
    id,
    nama: `Pemain ${id}`,
    noHp: `08000000${String(id).padStart(4, "0")}`,
    skillPot,
    posisiDefault,
    isActive: true,
  });
  const part = (id, posisi, skillPot = 1) => ({ id: 100 + id, posisiUntukEvent: posisi, player: pl(id, skillPot) });

  const fakeDb = (event) => ({
    event: { findUnique: vi.fn(async () => event) },
    teamColor: { findMany: vi.fn(async () => [{ colorName: "Merah" }, { colorName: "Hitam" }]) },
  });

  // 2 teams, formation 1 GK + 1 DEF per team.
  const EVENT = (participants) => ({
    id: 1,
    jenis: "football",
    formasi: "1-0-0",
    jumlahTim: 2,
    jumlahGk: 1,
    jumlahDef: 1,
    jumlahMid: 0,
    jumlahFw: 0,
    participants,
  });

  it("over capacity and invalid positions -> cadangan; output has only public fields", async () => {
    randomizerService.db = fakeDb(
      EVENT([
        part(1, "GK"),
        part(2, "GK"),
        part(3, "GK"), // over capacity
        part(4, "DEF"),
        part(5, "DEF", 2),
        part(6, null), // no position
        part(7, "XYZ"), // unknown position
        part(8, "MID"), // formation has 0 MID
      ]),
    );
    const { teams, cadangan } = await randomizerService.randomizeEvent(1);

    expect(teams).toHaveLength(2);
    expect(teams.map((t) => t.teamColor).sort()).toEqual(["Hitam", "Merah"]);
    for (const t of teams) {
      expect(t.players.GK).toHaveLength(1);
      expect(t.players.DEF).toHaveLength(1);
      for (const p of Object.values(t.players).flat()) {
        expect(Object.keys(p).sort()).toEqual(["id", "nama", "posisiDefault", "pot", "skillPot"]);
      }
    }
    // Exactly one of the three GKs is a reserve, plus the three without a usable position.
    const gkReserves = cadangan.filter((p) => p.posisiUntukEvent === "GK");
    expect(gkReserves).toHaveLength(1);
    expect([1, 2, 3]).toContain(gkReserves[0].id);
    expect(cadangan.filter((p) => p.posisiUntukEvent !== "GK").map((p) => p.id).sort()).toEqual([6, 7, 8]);
    expect(cadangan).toHaveLength(4);
    expect(cadangan.find((p) => p.id === 6).posisiUntukEvent).toBeNull();
    expect(cadangan.find((p) => p.id === 7).posisiUntukEvent).toBe("XYZ");
    expect(cadangan.find((p) => p.id === 8).posisiUntukEvent).toBe("MID");
    for (const p of cadangan) {
      expect(Object.keys(p).sort()).toEqual(["id", "nama", "posisiDefault", "posisiUntukEvent", "pot", "skillPot"]);
    }

    // Every participant is either in a team or a reserve, exactly once.
    const all = [...teams.flatMap((t) => Object.values(t.players).flat()), ...cadangan].map((p) => p.id);
    expect(all.sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    const text = JSON.stringify({ teams, cadangan });
    expect(text).not.toContain("noHp");
    expect(text).not.toContain("080000");
    expect(text).not.toContain("participantId");
    expect(text).not.toContain("isActive");
  });

  it("falls back to 'Tim N' when there are fewer active colors than teams", async () => {
    const db = fakeDb(EVENT([part(1, "GK")]));
    db.teamColor.findMany = vi.fn(async () => [{ colorName: "Merah" }]);
    randomizerService.db = db;
    const { teams } = await randomizerService.randomizeEvent(1);
    expect(teams[0].teamColor).toBe("Merah");
    expect(teams[1].teamColor).toBe("Tim 2");
  });
});

// ---------------------------------------------------------------------------
// Bagian B: effective pot (B7) and admin-chosen colors `warna` (B4).
// Dummy data only.
// ---------------------------------------------------------------------------
describe("randomizeEvent: effective pot and warna (bagian B)", () => {
  let saved;
  beforeEach(() => {
    saved = randomizerService.db;
  });
  afterEach(() => {
    randomizerService.db = saved;
    vi.restoreAllMocks();
  });

  const pl = (id, skillPot) => ({ id, nama: `Pemain ${id}`, noHp: "080000000000", skillPot, posisiDefault: "DEF" });
  const part = (id, posisi, skillPot, potUntukEvent) => ({
    id: 100 + id,
    eventId: 1,
    playerId: id,
    posisiUntukEvent: posisi,
    ...(potUntukEvent !== undefined ? { potUntukEvent } : {}),
    player: pl(id, skillPot),
  });
  const ACTIVE = [{ colorName: "Merah" }, { colorName: "Hitam" }, { colorName: "Putih" }, { colorName: "Biru" }];
  const fakeDb = (event, active = ACTIVE) => ({
    event: { findUnique: vi.fn(async () => event) },
    teamColor: { findMany: vi.fn(async () => active) },
  });
  const EVENT = (participants, over = {}) => ({
    id: 1,
    jenis: "football",
    formasi: "2-0-0",
    jumlahTim: 2,
    participants,
    ...over,
  });

  it("publicPlayer has pot = potUntukEvent ?? skillPot, and still skillPot", async () => {
    randomizerService.db = fakeDb(
      EVENT([part(1, "DEF", 1, 4), part(2, "DEF", 2, null), part(3, "DEF", 3), part(4, "XYZ", 2, 5)]),
    );
    const { teams, cadangan } = await randomizerService.randomizeEvent(1);
    const all = teams.flatMap((t) => t.players.DEF);
    const byId = Object.fromEntries(all.map((p) => [p.id, p]));
    expect(byId[1]).toMatchObject({ skillPot: 1, pot: 4 });
    expect(byId[2]).toMatchObject({ skillPot: 2, pot: 2 });
    expect(byId[3]).toMatchObject({ skillPot: 3, pot: 3 });
    expect(cadangan).toEqual([
      { id: 4, nama: "Pemain 4", skillPot: 2, pot: 5, posisiDefault: "DEF", posisiUntukEvent: "XYZ" },
    ]);
    expect(JSON.stringify({ teams, cadangan })).not.toMatch(/noHp|potUntukEvent/);
  });

  it("distributeByPot groups by the effective pot, not the master skillPot", async () => {
    // Master pots say players 1,2 are pot 1 and 3,4 pot 2 (fair split = one
    // of {1,2} per team). Event pots say 1,3 are pot 1 and 2,4 pot 2, so the
    // fair split by effective pot is one of {1,3} per team in every run.
    for (let i = 0; i < 40; i++) {
      randomizerService.db = fakeDb(
        EVENT([part(1, "DEF", 1, 1), part(2, "DEF", 1, 2), part(3, "DEF", 2, 1), part(4, "DEF", 2, 2)]),
      );
      const { teams } = await randomizerService.randomizeEvent(1);
      for (const t of teams) {
        const ids = t.players.DEF.map((p) => p.id);
        expect(ids).toHaveLength(2);
        expect(ids.filter((id) => id === 1 || id === 3)).toHaveLength(1);
        expect(t.players.DEF.map((p) => p.pot).sort()).toEqual([1, 2]);
      }
    }
  });

  it("distributeByPot reads `pot` when present and falls back to skillPot", () => {
    const players = { MID: [{ id: 1, skillPot: 1, pot: 3 }, { id: 2, skillPot: 3 }, { id: 3, skillPot: 1, pot: 1 }] };
    const teams = emptyTeams(3);
    vi.spyOn(randomizerService, "shuffleArray").mockImplementation((a) => [...a]);
    randomizerService.distributeByPot(teams, players, "MID", 1);
    // pot 1 first (id 3), then pot 3 (ids 1 and 2, in order).
    expect(teams.map((t) => t.players.MID.map((p) => p.id))).toEqual([[3], [1], [2]]);
  });

  it("without warna: old behavior (active colors, take jumlahTim, shuffled)", async () => {
    const db = fakeDb(EVENT([part(1, "DEF", 1)]), [{ colorName: "Merah" }, { colorName: "Hitam" }]);
    randomizerService.db = db;
    for (const body of [undefined, {}, { lain: 1 }, null, [], "x"]) {
      const { teams } = await randomizerService.randomizeEvent(1, body);
      expect(teams.map((t) => t.teamColor).sort()).toEqual(["Hitam", "Merah"]);
    }
    expect(db.teamColor.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { displayOrder: "asc" },
      take: 2,
    });
  });

  it("with warna: given in order to team 1..n, stored names (case-insensitive, trimmed)", async () => {
    const db = fakeDb(EVENT([part(1, "DEF", 1), part(2, "DEF", 2), part(3, "DEF", 1), part(4, "DEF", 2)]));
    randomizerService.db = db;
    for (let i = 0; i < 10; i++) {
      const { teams } = await randomizerService.randomizeEvent(1, { warna: ["  putih ", "MERAH"] });
      expect(teams.map((t) => [t.teamId, t.teamColor])).toEqual([[1, "Putih"], [2, "Merah"]]);
    }
    // Active colors only, no `take` limit.
    const args = db.teamColor.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ isActive: true });
    expect(args).not.toHaveProperty("take");
  });

  it("with warna: players are still shuffled", async () => {
    randomizerService.db = fakeDb(EVENT([part(1, "DEF", 1), part(2, "DEF", 1), part(3, "DEF", 1), part(4, "DEF", 1)]));
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const { teams } = await randomizerService.randomizeEvent(1, { warna: ["Merah", "Hitam"] });
      seen.add(teams[0].players.DEF.map((p) => p.id).sort().join(","));
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  const W = randomizerService.WARNA_MSG;
  it.each([
    ["not an array (string)", "Merah", W.INVALID],
    ["not an array (object)", { 0: "Merah", 1: "Hitam" }, W.INVALID],
    ["null", null, W.INVALID],
    ["empty list", [], "warna must have exactly one color per team (2)."],
    ["too short", ["Merah"], "warna must have exactly one color per team (2)."],
    ["too long", ["Merah", "Hitam", "Putih"], "warna must have exactly one color per team (2)."],
    ["non-string item (number)", ["Merah", 1], W.ITEM],
    ["non-string item (null)", [null, "Merah"], W.ITEM],
    ["non-string item (object)", [{ colorName: "Merah" }, "Hitam"], W.ITEM],
    ["empty item", ["", "Merah"], W.ITEM],
    ["blank item", ["   ", "Merah"], W.ITEM],
    ["item over 30 characters", ["M".repeat(31), "Merah"], W.ITEM],
    ["duplicate", ["Merah", "Merah"], W.DUPLICATE],
    ["duplicate, different case", ["Merah", " mErAh"], W.DUPLICATE],
    ["not an active color", ["Merah", "Ungu"], W.NOT_ACTIVE],
  ])("warna %s -> 400", async (_l, warna, message) => {
    randomizerService.db = fakeDb(EVENT([part(1, "DEF", 1)]));
    await expect(randomizerService.randomizeEvent(1, { warna })).rejects.toMatchObject({ status: 400, message });
  });

  it("an inactive color (not returned by the active query) is rejected", async () => {
    const db = fakeDb(EVENT([part(1, "DEF", 1)]), [{ colorName: "Merah" }]);
    randomizerService.db = db;
    await expect(randomizerService.randomizeEvent(1, { warna: ["Merah", "Hitam"] })).rejects.toMatchObject({
      status: 400,
      message: W.NOT_ACTIVE,
    });
    expect(db.teamColor.findMany.mock.calls[0][0].where).toEqual({ isActive: true });
  });

  it("event errors come first: missing event 404, non-football 400 (warna not checked)", async () => {
    randomizerService.db = fakeDb(null);
    await expect(randomizerService.randomizeEvent(1, { warna: "x" })).rejects.toMatchObject({ status: 404 });
    randomizerService.db = fakeDb(EVENT([], { jenis: "non_football" }));
    await expect(randomizerService.randomizeEvent(1, { warna: "x" })).rejects.toMatchObject({
      status: 400,
      message: randomizerService.NOT_FOOTBALL_MSG,
    });
  });
});
