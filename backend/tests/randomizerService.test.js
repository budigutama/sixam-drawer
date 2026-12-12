import { describe, it, expect } from "vitest";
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
