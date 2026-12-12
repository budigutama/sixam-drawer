import { describe, it, expect } from "vitest";
import randomizerService from "../services/randomizerService";

describe("randomizerService input errors", () => {
  it("randomizeEvent with a non-integer id -> 404 'Event not found'", async () => {
    await expect(randomizerService.randomizeEvent(NaN)).rejects.toMatchObject({
      name: "ServiceError",
      status: 404,
      message: "Event not found",
    });
  });

  it("saveTeamAssignments rejects invalid teams with 400", async () => {
    for (const teams of [undefined, null, "x", [null], [{ teamId: 1 }]]) {
      await expect(randomizerService.saveTeamAssignments(1, teams)).rejects.toMatchObject({
        name: "ServiceError",
        status: 400,
      });
    }
  });
});
