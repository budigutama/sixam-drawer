import { describe, it, expect, vi } from "vitest";
import memberService from "../services/memberService";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const { getMyProfile, buildEventHistory, PROFILE_SELECT } = memberService;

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
      posisiUntukEvent: "MID", pendaftaranTerbuka: false, kehadiranDikonfirmasi: false, hadir: null, poin: 0, tim: null,
      htm: null, htmSaya: null, sudahBayar: false,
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
    const prisma = {
      player: { findUnique: vi.fn(async () => playerRow) },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findMany: vi.fn(async () => []) },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: { groupBy: vi.fn(async () => []) },
    };
    const profile = await getMyProfile({ id: 9, playerId: 4 }, { prisma });
    expect(prisma.player.findUnique.mock.calls[0][0].where).toEqual({ id: 4 });
    expect(profile).toMatchObject({ id: 4, nama: "Pemain Dummy", noHp: "080000000004", posisiDefault: "MID" });
    expect(profile).not.toHaveProperty("participants");
    expect(profile).not.toHaveProperty("assignments");
    expect(profile.events).toEqual([
      {
        eventId: 1, judul: "Event A", tglEvent: d("2026-01-01"), status: "completed", jenis: "football",
        posisiUntukEvent: "MID", pendaftaranTerbuka: false, kehadiranDikonfirmasi: false, hadir: null, poin: 0,
        tim: { teamNumber: 1, teamColor: "Merah", posisi: "MID" },
        htm: null, htmSaya: null, sudahBayar: false,
        // F5b
        statistik: { gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: false },
      },
    ]);
    expect(profile.totalPoin).toBe(0);
    expect(profile.statistikTotal).toEqual({ gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm: 0 });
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

describe("F4: points and attendance in the profile", () => {
  const confirmed = d("2026-02-02T10:00:00Z");
  const playerRow = {
    id: 4, nama: "Pemain Dummy", noHp: "080000000004", tglBergabung: d("2025-05-01"),
    posisiDefault: "MID", skillPot: 2, isActive: true,
    participants: [
      { eventId: 1, posisiUntukEvent: "MID", hadir: true, event: { id: 1, judul: "Event A", tglEvent: d("2026-02-01"), status: "completed", kehadiranDikonfirmasiPada: confirmed } },
      { eventId: 2, posisiUntukEvent: null, hadir: false, event: { id: 2, judul: "Touring B", tglEvent: d("2026-03-01"), status: "closed", jenis: "non_football", kehadiranDikonfirmasiPada: confirmed } },
      // marked but not confirmed yet: hadir stays hidden
      { eventId: 3, posisiUntukEvent: "DEF", hadir: true, event: { id: 3, judul: "Event C", tglEvent: d("2026-04-01"), status: "closed", kehadiranDikonfirmasiPada: null } },
    ],
    assignments: [],
  };

  it("adds totalPoin (all ledger rows) and poin/hadir per event", async () => {
    const prisma = {
      player: { findUnique: vi.fn(async () => playerRow) },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findMany: vi.fn(async () => []) },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: {
        groupBy: vi.fn(async () => [
          { eventId: 1, _sum: { poin: 10 } },
          { eventId: 2, _sum: { poin: 0 } },
          { eventId: null, _sum: { poin: 5 } }, // future 'manual' rows without event
        ]),
      },
    };
    const profile = await getMyProfile({ id: 9, playerId: 4 }, { prisma });
    expect(prisma.pointTransaction.groupBy.mock.calls[0][0]).toMatchObject({ by: ["eventId"], where: { playerId: 4 } });
    expect(profile.totalPoin).toBe(15);
    const byId = Object.fromEntries(profile.events.map((e) => [e.eventId, e]));
    expect(byId[1]).toMatchObject({ kehadiranDikonfirmasi: true, hadir: true, poin: 10 });
    expect(byId[2]).toMatchObject({ kehadiranDikonfirmasi: true, hadir: false, poin: 0, jenis: "non_football" });
    expect(byId[3]).toMatchObject({ kehadiranDikonfirmasi: false, hadir: null, poin: 0 });
  });

  it("buildEventHistory defaults poin to 0 without a points map", () => {
    const [h] = buildEventHistory([playerRow.participants[0]], []);
    expect(h.poin).toBe(0);
    expect(h.hadir).toBe(true);
  });
});

describe("HTM + status bayar in the profile (A13, Q10)", () => {
  it("PROFILE_SELECT selects htm and own sudahBayar, never catatan / bayarDitandai*", () => {
    const sel = PROFILE_SELECT.participants.select;
    expect(sel.sudahBayar).toBe(true);
    expect(sel.event.select.htm).toBe(true);
    for (const k of ["catatan", "bayarDitandaiPada", "bayarDitandaiOleh"]) {
      expect(sel).not.toHaveProperty(k);
    }
    expect(JSON.stringify(PROFILE_SELECT)).not.toContain("catatan");
    expect(JSON.stringify(PROFILE_SELECT)).not.toContain("bayarDitandai");
  });

  it("events carry htm and sudahBayar; catatan is dropped even if present", async () => {
    const prisma = {
      player: {
        findUnique: vi.fn(async () => ({
          id: 4, nama: "Pemain Dummy", noHp: "080000000004", tglBergabung: d("2025-05-01"),
          posisiDefault: "MID", skillPot: 2, isActive: true,
          participants: [
            {
              eventId: 1, posisiUntukEvent: "MID", sudahBayar: true,
              // Not selected in real use; must not leak even if a row carries it.
              catatan: "Catatan admin dummy", bayarDitandaiOleh: 1,
              event: { id: 1, judul: "Event A", tglEvent: d("2026-01-01"), status: "completed", htm: 50000 },
            },
            {
              eventId: 2, posisiUntukEvent: null,
              event: { id: 2, judul: "Touring Dummy", tglEvent: d("2026-02-01"), status: "closed", jenis: "non_football", htm: 0 },
            },
            {
              eventId: 3, posisiUntukEvent: "GK", sudahBayar: false,
              event: { id: 3, judul: "Event C", tglEvent: d("2026-03-01"), status: "open", htm: null },
            },
          ],
          assignments: [],
        })),
      },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findMany: vi.fn(async () => []) },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: { groupBy: vi.fn(async () => []) },
    };
    const profile = await getMyProfile({ id: 9, playerId: 4 }, { prisma });
    expect(prisma.player.findUnique.mock.calls[0][0].select).toBe(PROFILE_SELECT);
    const byId = Object.fromEntries(profile.events.map((e) => [e.eventId, e]));
    expect(byId[1]).toMatchObject({ htm: 50000, sudahBayar: true });
    expect(byId[2]).toMatchObject({ htm: 0, sudahBayar: false });
    expect(byId[3]).toMatchObject({ htm: null, sudahBayar: false });
    const text = JSON.stringify(profile);
    expect(text).not.toContain("catatan");
    expect(text).not.toContain("Catatan admin dummy");
    expect(text).not.toContain("bayarDitandai");
  });
});
