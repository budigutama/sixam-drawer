import { describe, it, expect } from "vitest";
import playerPrivacy from "../services/playerPrivacy";

const { stripPrivatePlayerFields, forViewer } = playerPrivacy;
const date = new Date("2024-01-01T00:00:00Z");
const player = { id: 1, nama: "Pemain Dummy", noHp: "081200000000", tglBergabung: date };

describe("playerPrivacy", () => {
  it("removes noHp from a single player and keeps dates intact", () => {
    const out = stripPrivatePlayerFields(player);
    expect(out).not.toHaveProperty("noHp");
    expect(out.tglBergabung).toBe(date);
    expect(player).toHaveProperty("noHp"); // input not mutated
  });

  it("removes noHp from nested event data", () => {
    const event = { id: 9, participants: [{ id: 1, player }], assignments: [{ player }] };
    const out = stripPrivatePlayerFields(event);
    expect(out.participants[0].player).not.toHaveProperty("noHp");
    expect(out.assignments[0].player).not.toHaveProperty("noHp");
  });

  it("keeps noHp for admins only", () => {
    expect(forViewer({ role: "admin" }, [player])[0]).toHaveProperty("noHp");
    expect(forViewer({ role: "user" }, [player])[0]).not.toHaveProperty("noHp");
    expect(forViewer(undefined, [player])[0]).not.toHaveProperty("noHp");
  });
});
