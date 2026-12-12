import { describe, it, expect, vi } from "vitest";
import memberService from "../services/memberService";

const { getMyProfile, buildEventHistory } = memberService;

const d = (s) => new Date(s);

describe("buildEventHistory", () => {
  it("joins team assignment per event and sorts by tglEvent desc", () => {
    const participants = [
      { eventId: 1, posisiUntukEvent: "GK", event: { id: 1, judul: "Event A", tglEvent: d("2026-01-01"), status: "completed" } },
      { eventId: 3, posisiUntukEvent: "MID", event: { id: 3, judul: "Event C", tglEvent: d("2026-03-01"), status: "draft" } },
      { eventId: 2, posisiUntukEvent: "DEF", event: { id: 2, judul: "Event B", tglEvent: d("2026-02-01"), status: "completed" } },
    ];
    const assignments = [
      { eventId: 1, teamNumber: 2, teamColor: "Merah", posisi: "GK" },
      { eventId: 2, teamNumber: 1, teamColor: "Hitam", posisi: "MID" },
    ];
    const h = buildEventHistory(participants, assignments);
    expect(h.map((e) => e.judul)).toEqual(["Event C", "Event B", "Event A"]);
    expect(h[0]).toEqual({
      eventId: 3, judul: "Event C", tglEvent: d("2026-03-01"), status: "draft", jenis: "football",
      posisiUntukEvent: "MID", pendaftaranTerbuka: false, tim: null,
    });
    expect(h[1].tim).toEqual({ teamNumber: 1, teamColor: "Hitam", posisi: "MID" });
    expect(h[2].tim).toEqual({ teamNumber: 2, teamColor: "Merah", posisi: "GK" });
  });

  it("handles empty / missing input", () => {
    expect(buildEventHistory()).toEqual([]);
    expect(buildEventHistory([], undefined)).toEqual([]);
  });
});

describe("getMyProfile", () => {
  const playerRow = {
    id: 4, nama: "Pemain Dummy", noHp: "080000000004", tglBergabung: d("2025-05-01"),
    posisiDefault: "MID", skillPot: 2, isActive: true,
    participants: [
      { eventId: 1, posisiUntukEvent: "MID", event: { id: 1, judul: "Event A", tglEvent: d("2026-01-01"), status: "completed" } },
    ],
    assignments: [{ eventId: 1, teamNumber: 1, teamColor: "Merah", posisi: "MID" }],
  };

  it("returns null without a linked player, without touching the DB", async () => {
    const prisma = { player: { findUnique: vi.fn() } };
    expect(await getMyProfile({ id: 1, playerId: null }, { prisma })).toBeNull();
    expect(await getMyProfile({ id: 1 }, { prisma })).toBeNull();
    expect(await getMyProfile(undefined, { prisma })).toBeNull();
    expect(prisma.player.findUnique).not.toHaveBeenCalled();
  });

  it("loads only req.user.playerId and includes noHp and event history", async () => {
    const prisma = { player: { findUnique: vi.fn(async () => playerRow) } };
    const profile = await getMyProfile({ id: 9, playerId: 4 }, { prisma });
    expect(prisma.player.findUnique.mock.calls[0][0].where).toEqual({ id: 4 });
    expect(profile).toMatchObject({ id: 4, nama: "Pemain Dummy", noHp: "080000000004", posisiDefault: "MID" });
    expect(profile).not.toHaveProperty("participants");
    expect(profile).not.toHaveProperty("assignments");
    expect(profile.events).toEqual([
      {
        eventId: 1, judul: "Event A", tglEvent: d("2026-01-01"), status: "completed", jenis: "football",
        posisiUntukEvent: "MID", pendaftaranTerbuka: false, tim: { teamNumber: 1, teamColor: "Merah", posisi: "MID" },
      },
    ]);
  });

  it("returns null when the linked player row no longer exists", async () => {
    const prisma = { player: { findUnique: vi.fn(async () => null) } };
    expect(await getMyProfile({ id: 9, playerId: 4 }, { prisma })).toBeNull();
  });
});

describe("buildEventHistory pendaftaranTerbuka (F3)", () => {
  const now = d("2026-06-01T10:00:00Z");
  const ev = (over) => ({ id: 5, judul: "Event Dummy", tglEvent: d("2026-06-10"), status: "open", ...over });

  it("true while the event is open, before the deadline and without teams", () => {
    const [h] = buildEventHistory([{ eventId: 5, posisiUntukEvent: "DEF", event: ev() }], [], now);
    expect(h.pendaftaranTerbuka).toBe(true);
  });

  it("false when closed, past batasDaftar, or teams are drawn", () => {
    const cases = [
      ev({ status: "closed" }),
      ev({ batasDaftar: d("2026-05-31") }),
      ev({ _count: { assignments: 4 } }),
    ];
    for (const event of cases) {
      const [h] = buildEventHistory([{ eventId: 5, posisiUntukEvent: "DEF", event }], [], now);
      expect(h.pendaftaranTerbuka).toBe(false);
    }
  });

  it("non-football events report jenis and a null position", () => {
    const [h] = buildEventHistory(
      [{ eventId: 5, posisiUntukEvent: null, event: ev({ jenis: "non_football", _count: { assignments: 0 } }) }],
      [],
      now,
    );
    expect(h.jenis).toBe("non_football");
    expect(h.posisiUntukEvent).toBeNull();
    expect(h.pendaftaranTerbuka).toBe(true);
  });
});
