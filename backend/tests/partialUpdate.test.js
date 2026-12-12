import { describe, it, expect } from "vitest";
import playerService from "../services/playerService";
import eventService from "../services/eventService";

const { buildPlayerUpdateData } = playerService;
const { buildEventUpdateData } = eventService;

describe("buildPlayerUpdateData (partial update)", () => {
  it("does not touch noHp when the field is missing", () => {
    const data = buildPlayerUpdateData({ nama: "Pemain Dummy" });
    expect(data).toEqual({ nama: "Pemain Dummy" });
    expect(data).not.toHaveProperty("noHp");
  });

  it("clears noHp with an empty string, whitespace or null", () => {
    expect(buildPlayerUpdateData({ noHp: "" })).toEqual({ noHp: null });
    expect(buildPlayerUpdateData({ noHp: "   " })).toEqual({ noHp: null });
    expect(buildPlayerUpdateData({ noHp: null })).toEqual({ noHp: null });
  });

  it("sets a trimmed noHp when given", () => {
    expect(buildPlayerUpdateData({ noHp: " 080000000009 " })).toEqual({ noHp: "080000000009" });
  });

  it("an empty body changes nothing", () => {
    expect(buildPlayerUpdateData({})).toEqual({});
  });

  it("only includes fields that are present", () => {
    expect(buildPlayerUpdateData({ isActive: false })).toEqual({ isActive: false });
    expect(buildPlayerUpdateData({ skillPot: 3 })).toEqual({ skillPot: 3 });
    expect(buildPlayerUpdateData({ posisiDefault: "MID" })).toEqual({ posisiDefault: "MID" });
    const d = buildPlayerUpdateData({ tglBergabung: "2024-01-02" });
    expect(Object.keys(d)).toEqual(["tglBergabung"]);
    expect(d.tglBergabung).toBeInstanceOf(Date);
  });

  it("trims nama", () => {
    expect(buildPlayerUpdateData({ nama: "  Pemain Dummy  " })).toEqual({ nama: "Pemain Dummy" });
  });
});

describe("validatePlayerData", () => {
  it("throws a 400 ServiceError with the original message", () => {
    try {
      playerService.validatePlayerData({ noHp: "123" });
      throw new Error("should have thrown");
    } catch (err) {
      expect(err.name).toBe("ServiceError");
      expect(err.status).toBe(400);
      expect(err.message).toBe("Invalid phone number format. Must start with 08 or +62");
    }
  });

  it("rejects non-string nama / noHp instead of crashing", () => {
    expect(() => playerService.validatePlayerData({ nama: 123 })).toThrow("Nama is required");
    expect(() => playerService.validatePlayerData({ noHp: 81234567890 })).toThrow(/phone number/);
  });

  it("accepts null / empty noHp (clearing)", () => {
    expect(() => playerService.validatePlayerData({ noHp: null })).not.toThrow();
    expect(() => playerService.validatePlayerData({ noHp: "" })).not.toThrow();
  });
});

describe("buildEventUpdateData (partial update)", () => {
  it("does not include notes or other fields when missing", () => {
    expect(buildEventUpdateData({ judul: "Event Dummy" })).toEqual({ judul: "Event Dummy" });
    expect(buildEventUpdateData({})).toEqual({});
  });

  it("writes notes when sent, including clearing", () => {
    expect(buildEventUpdateData({ notes: "catatan" })).toEqual({ notes: "catatan" });
    expect(buildEventUpdateData({ notes: "" })).toEqual({ notes: "" });
    expect(buildEventUpdateData({ notes: null })).toEqual({ notes: null });
  });

  it("derives position counts from formasi", () => {
    expect(buildEventUpdateData({ formasi: "4-4-2" })).toEqual({
      formasi: "4-4-2",
      jumlahGk: 1,
      jumlahDef: 4,
      jumlahMid: 4,
      jumlahFw: 2,
    });
  });
});

describe("validateEventData", () => {
  it("formation errors are 400 ServiceErrors with the formation message", () => {
    try {
      eventService.validateEventData({ formasi: "4-4" });
      throw new Error("should have thrown");
    } catch (err) {
      expect(err.name).toBe("ServiceError");
      expect(err.status).toBe(400);
      expect(err.message).toBe('Invalid formation format. Expected: DEF-MID-FW (e.g., "4-4-2")');
    }
  });

  it("rejects a non-string judul instead of crashing", () => {
    expect(() => eventService.validateEventData({ judul: 5 })).toThrow("Judul is required");
  });
});
