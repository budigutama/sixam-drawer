import { describe, it, expect } from "vitest";
import formationService from "../services/formationService";

describe("parseFormation", () => {
  it("parses DEF-MID-FW and always adds one GK", () => {
    expect(formationService.parseFormation("4-4-2")).toEqual({
      GK: 1,
      DEF: 4,
      MID: 4,
      FW: 2,
      total: 11,
    });
  });

  it("rejects a formation without three parts", () => {
    expect(() => formationService.parseFormation("4-4")).toThrow(/Invalid formation/);
  });

  it("rejects non-numeric parts", () => {
    expect(() => formationService.parseFormation("4-x-2")).toThrow(/valid numbers/);
  });
});

describe("validateParticipants", () => {
  const make = (pos, n) => Array.from({ length: n }, () => ({ posisiUntukEvent: pos }));

  it("is valid when every position has enough players", () => {
    const participants = [...make("GK", 2), ...make("DEF", 4), ...make("MID", 4), ...make("FW", 2)];
    const result = formationService.validateParticipants(participants, "2-2-1", 2);
    expect(result.isValid).toBe(true);
    expect(result.totalRequired).toBe(12);
  });

  it("reports the missing positions", () => {
    const participants = [...make("GK", 1), ...make("DEF", 4), ...make("MID", 4), ...make("FW", 2)];
    const result = formationService.validateParticipants(participants, "2-2-1", 2);
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain("Need 2 GK but only have 1");
  });
});
