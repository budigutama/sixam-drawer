/**
 * services/attendancePrivacy.js: attendance fields seen by non-admins.
 * Dummy data only.
 */
import { describe, it, expect } from "vitest";
import attendancePrivacy from "../services/attendancePrivacy";

const {
  participantForMember,
  eventForMember,
  eventForViewer,
  participantsForViewer,
  eventListForViewer,
  newParticipantForViewer,
} = attendancePrivacy;

const ADMIN = { id: 1, role: "admin" };
const MEMBER = { id: 50, role: "user", playerId: 11 };
const CONFIRMED_AT = "2026-06-08T03:00:00.000Z";

const peserta = (over = {}) => ({
  id: 101,
  eventId: 1,
  playerId: 11,
  posisiUntukEvent: "MID",
  hadir: true,
  hadirDitandaiPada: "2026-06-08T02:00:00.000Z",
  hadirDitandaiOleh: 1,
  player: { id: 11, nama: "Pemain 11", noHp: "080000000011" },
  ...over,
});

const event = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  status: "closed",
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  participants: [peserta(), peserta({ id: 102, playerId: 12, hadir: false })],
  ...over,
});

describe("participantForMember", () => {
  it("hides hadir before confirmation and always drops who/when", () => {
    const out = participantForMember(peserta(), false);
    expect(out.hadir).toBeNull();
    expect(out).not.toHaveProperty("hadirDitandaiPada");
    expect(out).not.toHaveProperty("hadirDitandaiOleh");
    expect(out.posisiUntukEvent).toBe("MID");
  });

  it("shows hadir (true/false) after confirmation; a missing mark stays null", () => {
    expect(participantForMember(peserta({ hadir: true }), true).hadir).toBe(true);
    expect(participantForMember(peserta({ hadir: false }), true).hadir).toBe(false);
    expect(participantForMember(peserta({ hadir: null }), true).hadir).toBeNull();
  });

  it("does not add hadir to a row selected without it, and does not mutate input", () => {
    const row = { id: 1, playerId: 2 };
    expect(participantForMember(row, true)).toEqual({ id: 1, playerId: 2 });
    const p = peserta();
    participantForMember(p, false);
    expect(p.hadir).toBe(true);
    expect(p.hadirDitandaiOleh).toBe(1);
  });
});

describe("eventForMember / eventForViewer", () => {
  it("member: drops kehadiranDikonfirmasiOleh, keeps kehadiranDikonfirmasiPada, masks participants", () => {
    const out = eventForViewer(MEMBER, event({ kehadiranDikonfirmasiOleh: 1 }));
    expect(out).not.toHaveProperty("kehadiranDikonfirmasiOleh");
    expect(out.kehadiranDikonfirmasiPada).toBeNull();
    expect(out.participants.map((p) => p.hadir)).toEqual([null, null]);
    expect(out.participants[0].player).not.toHaveProperty("noHp");
  });

  it("member after confirmation sees hadir", () => {
    const out = eventForViewer(MEMBER, event({ kehadiranDikonfirmasiPada: CONFIRMED_AT, kehadiranDikonfirmasiOleh: 1 }));
    expect(out.participants.map((p) => p.hadir)).toEqual([true, false]);
    expect(out.kehadiranDikonfirmasiPada).toBe(CONFIRMED_AT);
    expect(out.participants[0]).not.toHaveProperty("hadirDitandaiOleh");
  });

  it("admin gets the event unchanged", () => {
    const e = event({ kehadiranDikonfirmasiOleh: 1 });
    expect(eventForViewer(ADMIN, e)).toBe(e);
  });

  it("event without participants (list row) and null are handled", () => {
    const out = eventForMember({ id: 1, kehadiranDikonfirmasiOleh: 1 });
    expect(out).toEqual({ id: 1 });
    expect(eventForMember(null)).toBeNull();
  });
});

describe("participantsForViewer", () => {
  it("member: masked list; admin: raw list", () => {
    const e = event();
    expect(participantsForViewer(MEMBER, e).every((p) => p.hadir === null && !("hadirDitandaiOleh" in p))).toBe(true);
    expect(participantsForViewer(ADMIN, e)).toBe(e.participants);
  });

  it("event without participants -> []", () => {
    expect(participantsForViewer(MEMBER, { id: 1 })).toEqual([]);
  });
});

describe("eventListForViewer", () => {
  it("member: strips kehadiranDikonfirmasiOleh from every row and keeps pagination", () => {
    const result = { events: [{ id: 1, kehadiranDikonfirmasiOleh: 1 }, { id: 2 }], pagination: { total: 2, limit: 20, offset: 0 } };
    const out = eventListForViewer(MEMBER, result);
    expect(out.events).toEqual([{ id: 1 }, { id: 2 }]);
    expect(out.pagination).toEqual(result.pagination);
    expect(eventListForViewer(ADMIN, result)).toBe(result);
  });
});

describe("newParticipantForViewer", () => {
  it("member: no hadir marks and no noHp in the registration response", () => {
    const out = newParticipantForViewer(MEMBER, peserta({ hadir: null, hadirDitandaiPada: null, hadirDitandaiOleh: null }));
    expect(out.hadir).toBeNull();
    expect(out).not.toHaveProperty("hadirDitandaiOleh");
    expect(out).not.toHaveProperty("hadirDitandaiPada");
    expect(out.player).not.toHaveProperty("noHp");
  });
});

// ---------------------------------------------------------------------------
// A13: payment status and admin note are admin only; htm is public
// ---------------------------------------------------------------------------
describe("payment fields (A13)", () => {
  const BAYAR_FIELDS = ["sudahBayar", "catatan", "bayarDitandaiPada", "bayarDitandaiOleh"];
  const bayar = (over = {}) =>
    peserta({
      sudahBayar: true,
      catatan: "Catatan dummy\nbaris dua",
      bayarDitandaiPada: "2026-06-07T02:00:00.000Z",
      bayarDitandaiOleh: 1,
      ...over,
    });
  const eventBayar = (over = {}) =>
    event({
      htm: 50000,
      participants: [bayar(), bayar({ id: 102, playerId: 12, sudahBayar: false, catatan: null })],
      ...over,
    });
  const expectNoPaymentFields = (row) => {
    for (const f of BAYAR_FIELDS) expect(row).not.toHaveProperty(f);
  };
  const expectPaymentFields = (row) => {
    for (const f of BAYAR_FIELDS) expect(row).toHaveProperty(f);
  };

  it("the blacklist lists all four payment fields", () => {
    for (const f of BAYAR_FIELDS) expect(attendancePrivacy.ADMIN_ONLY_PARTICIPANT_FIELDS).toContain(f);
    expect(attendancePrivacy.ADMIN_ONLY_EVENT_FIELDS).not.toContain("htm");
  });

  it("participantForMember drops payment fields before and after confirmation", () => {
    expectNoPaymentFields(participantForMember(bayar(), false));
    expectNoPaymentFields(participantForMember(bayar(), true));
    // falsy values are dropped too, not only true / filled ones
    expectNoPaymentFields(participantForMember(bayar({ sudahBayar: false, catatan: null, bayarDitandaiPada: null, bayarDitandaiOleh: null }), false));
  });

  it("eventForViewer: member gets htm but no payment fields; admin gets everything", () => {
    for (const confirmedAt of [null, CONFIRMED_AT]) {
      const out = eventForViewer(MEMBER, eventBayar({ kehadiranDikonfirmasiPada: confirmedAt }));
      expect(out.htm).toBe(50000);
      out.participants.forEach(expectNoPaymentFields);
    }
    const e = eventBayar();
    const admin = eventForViewer(ADMIN, e);
    expect(admin.htm).toBe(50000);
    admin.participants.forEach(expectPaymentFields);
    expect(admin.participants[0].catatan).toBe("Catatan dummy\nbaris dua");
  });

  it("participantsForViewer: member without payment fields, admin with them", () => {
    participantsForViewer(MEMBER, eventBayar()).forEach(expectNoPaymentFields);
    participantsForViewer(ADMIN, eventBayar()).forEach(expectPaymentFields);
  });

  it("eventListForViewer: htm stays visible for members (htm 0 and null too)", () => {
    const result = {
      events: [
        { id: 1, htm: 25000, kehadiranDikonfirmasiOleh: 1 },
        { id: 2, htm: 0 },
        { id: 3, htm: null },
      ],
      pagination: { total: 3, limit: 20, offset: 0 },
    };
    const out = eventListForViewer(MEMBER, result);
    expect(out.events.map((e) => e.htm)).toEqual([25000, 0, null]);
  });

  it("newParticipantForViewer: member without payment fields, admin with them", () => {
    const row = bayar({ sudahBayar: false, catatan: null, bayarDitandaiPada: null, bayarDitandaiOleh: null });
    expectNoPaymentFields(newParticipantForViewer(MEMBER, row));
    expectPaymentFields(newParticipantForViewer(ADMIN, row));
  });

  it("does not mutate the input rows", () => {
    const e = eventBayar();
    eventForViewer(MEMBER, e);
    expectPaymentFields(e.participants[0]);
    expect(e.participants[0].sudahBayar).toBe(true);
  });
});

describe("pot per event (bagian B, B9): potUntukEvent is admin only", () => {
  const row = (over = {}) => ({ id: 201, eventId: 1, playerId: 11, posisiUntukEvent: "DEF", potUntukEvent: 4, ...over });
  const ev = () => ({ id: 1, status: "open", kehadiranDikonfirmasiPada: null, participants: [row(), row({ id: 202, playerId: 12, potUntukEvent: null })] });

  it("is in ADMIN_ONLY_PARTICIPANT_FIELDS", () => {
    expect(attendancePrivacy.ADMIN_ONLY_PARTICIPANT_FIELDS).toContain("potUntukEvent");
  });

  it("members never get it from any viewer helper (also when null)", () => {
    const checks = [
      participantForMember(row(), true),
      participantForMember(row({ potUntukEvent: null }), false),
      ...eventForViewer(MEMBER, ev()).participants,
      ...participantsForViewer(MEMBER, ev()),
      ...eventListForViewer(MEMBER, { events: [ev()] }).events[0].participants,
      newParticipantForViewer(MEMBER, row()),
    ];
    for (const p of checks) expect(p).not.toHaveProperty("potUntukEvent");
  });

  it("admins still get it", () => {
    expect(eventForViewer(ADMIN, ev()).participants.map((p) => p.potUntukEvent)).toEqual([4, null]);
    expect(participantsForViewer(ADMIN, ev())[0].potUntukEvent).toBe(4);
    expect(newParticipantForViewer(ADMIN, row()).potUntukEvent).toBe(4);
  });
});

describe("player fields inside event participants (member whitelist)", () => {
  const fullPlayer = {
    id: 11,
    nama: "Pemain 11",
    noHp: "080000000011",
    tglBergabung: "2025-01-01T00:00:00.000Z",
    posisiDefault: "MID",
    skillPot: 3,
    isActive: true,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-06-01T00:00:00.000Z",
  };
  const MEMBER_PLAYER = { id: 11, nama: "Pemain 11", posisiDefault: "MID", skillPot: 3 };
  const assignment = { id: 9, eventId: 1, playerId: 11, teamNumber: 1, teamColor: "Merah", posisi: "MID", player: fullPlayer };
  const ev = () =>
    event({
      participants: [peserta({ player: { ...fullPlayer } })],
      assignments: [assignment],
      teams: [{ teamNumber: 1, teamColor: "Merah", players: { GK: [], DEF: [], MID: [{ id: 11, nama: "Pemain 11", skillPot: 3 }], FW: [] } }],
    });

  it("participantForMember keeps only id, nama, posisiDefault, skillPot", () => {
    expect(participantForMember(peserta({ player: { ...fullPlayer } }), true).player).toEqual(MEMBER_PLAYER);
  });

  it("eventForViewer (GET /api/events/:id): member gets whitelisted players and no raw assignments", () => {
    const out = eventForViewer(MEMBER, ev());
    expect(out.participants[0].player).toEqual(MEMBER_PLAYER);
    expect(out).not.toHaveProperty("assignments");
    expect(out.teams).toEqual(ev().teams);
    expect(JSON.stringify(out)).not.toMatch(/tglBergabung|isActive|noHp|"createdAt"|"updatedAt"/);
  });

  it("participantsForViewer and newParticipantForViewer: member gets whitelisted players", () => {
    expect(participantsForViewer(MEMBER, ev())[0].player).toEqual(MEMBER_PLAYER);
    expect(newParticipantForViewer(MEMBER, peserta({ player: { ...fullPlayer } })).player).toEqual(MEMBER_PLAYER);
  });

  it("a participant without player, or with player null, is left as is", () => {
    const tanpa = peserta();
    delete tanpa.player;
    expect(participantForMember(tanpa, false)).not.toHaveProperty("player");
    expect(participantForMember(peserta({ player: null }), false).player).toBeNull();
  });

  it("admins still get full player rows and the assignments table", () => {
    const out = eventForViewer(ADMIN, ev());
    expect(out.participants[0].player).toEqual(fullPlayer);
    expect(out.assignments).toEqual([assignment]);
    expect(participantsForViewer(ADMIN, ev())[0].player).toEqual(fullPlayer);
  });

  it("does not mutate the input", () => {
    const input = ev();
    const before = JSON.stringify(input);
    eventForViewer(MEMBER, input);
    participantsForViewer(MEMBER, input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("htmPeserta (harga per peserta, field hitungan khusus admin)", () => {
  it("terdaftar sebagai field hitungan admin-only dan dibuang untuk member", () => {
    expect(attendancePrivacy.ADMIN_ONLY_COMPUTED_PARTICIPANT_FIELDS).toContain("htmPeserta");
    const out = attendancePrivacy.participantForMember(
      { id: 1, playerId: 2, posisiUntukEvent: "GK", htmPeserta: 40000, sudahBayar: true },
      true,
    );
    expect(out).not.toHaveProperty("htmPeserta");
    expect(out).not.toHaveProperty("sudahBayar");
    expect(out).toMatchObject({ id: 1, playerId: 2, posisiUntukEvent: "GK" });
  });

  it("member yang melihat event dengan peserta ber-htmPeserta tidak menerimanya", () => {
    const event = { id: 1, kehadiranDikonfirmasiPada: null, participants: [{ id: 1, htmPeserta: 65000 }] };
    const member = { id: 9, role: "user", playerId: 3 };
    const peserta = attendancePrivacy.participantsForViewer(member, event);
    expect(peserta[0]).not.toHaveProperty("htmPeserta");
    expect(attendancePrivacy.participantsForViewer({ id: 1, role: "admin" }, event)[0].htmPeserta).toBe(65000);
  });
});
