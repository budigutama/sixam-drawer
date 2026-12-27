// Guard for the participant privacy filter (review bagian A, finding 2).
//
// attendancePrivacy hides admin-only participant fields with a blacklist, and
// getEventById includes participants with all columns. A new column on
// EventParticipant would therefore reach members unless it is added to
// ADMIN_ONLY_PARTICIPANT_FIELDS. This test fails for any column that is not
// classified below, so adding a column forces a decision.
//
// Since the staff roles (rencana 2026-12-27, T3) the restricted columns are
// split per capability: KOLOM_PESERTA_PEMBAYARAN (lihatPembayaran) and
// KOLOM_PESERTA_INTERNAL (lihatDataPesertaInternal). Every restricted column
// must be in exactly one group, and ADMIN_ONLY_PARTICIPANT_FIELDS must be
// exactly their union.
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { Prisma } = require("@prisma/client");
const {
  ADMIN_ONLY_PARTICIPANT_FIELDS,
  KOLOM_PESERTA_PEMBAYARAN,
  KOLOM_PESERTA_INTERNAL,
  participantForMember,
  participantUntukIzin,
} = require("../services/attendancePrivacy");

// Columns a member may see on another participant's row. `hadir` is shown
// only after confirmation (handled separately by participantForMember).
const MEMBER_VISIBLE = Object.freeze([
  "id",
  "eventId",
  "playerId",
  "posisiUntukEvent",
  "didaftarkanOleh",
  "createdAt",
  "hadir",
  // Daftar tunggu (rencana 2026-12-22): origin of the registration, shown to members.
  "dariDaftarTunggu",
]);

const scalarFields = Prisma.dmmf.datamodel.models
  .find((m) => m.name === "EventParticipant")
  .fields.filter((f) => f.kind === "scalar")
  .map((f) => f.name);

describe("EventParticipant privacy guard", () => {
  it("every scalar column is classified as member-visible or admin-only", () => {
    const unclassified = scalarFields.filter(
      (f) => !MEMBER_VISIBLE.includes(f) && !ADMIN_ONLY_PARTICIPANT_FIELDS.includes(f),
    );
    expect(unclassified).toEqual([]);
  });

  it("no column is in both lists", () => {
    expect(MEMBER_VISIBLE.filter((f) => ADMIN_ONLY_PARTICIPANT_FIELDS.includes(f))).toEqual([]);
  });

  it("the lists only name real columns", () => {
    for (const f of [...MEMBER_VISIBLE, ...ADMIN_ONLY_PARTICIPANT_FIELDS]) {
      expect(scalarFields).toContain(f);
    }
  });

  it("ADMIN_ONLY_PARTICIPANT_FIELDS is exactly the union of the capability groups", () => {
    expect([...ADMIN_ONLY_PARTICIPANT_FIELDS].sort()).toEqual([...KOLOM_PESERTA_PEMBAYARAN, ...KOLOM_PESERTA_INTERNAL].sort());
  });

  it("every restricted column is in exactly one capability group", () => {
    expect(KOLOM_PESERTA_PEMBAYARAN.filter((f) => KOLOM_PESERTA_INTERNAL.includes(f))).toEqual([]);
    for (const f of ADMIN_ONLY_PARTICIPANT_FIELDS) {
      const n = [KOLOM_PESERTA_PEMBAYARAN, KOLOM_PESERTA_INTERNAL].filter((g) => g.includes(f)).length;
      expect(n, f).toBe(1);
    }
  });

  it("a full row filtered per capability keeps only member-visible columns plus the granted group", () => {
    const row = Object.fromEntries(scalarFields.map((f) => [f, `nilai-${f}`]));
    const dasar = { pembayaran: false, internal: false, hadirSebelumKonfirmasi: false, pemainLengkap: false, noHp: false };
    const bayar = participantUntukIzin(row, true, { ...dasar, pembayaran: true });
    for (const f of Object.keys(bayar)) expect([...MEMBER_VISIBLE, ...KOLOM_PESERTA_PEMBAYARAN]).toContain(f);
    for (const f of KOLOM_PESERTA_PEMBAYARAN) expect(bayar).toHaveProperty(f);
    const internal = participantUntukIzin(row, true, { ...dasar, internal: true });
    for (const f of Object.keys(internal)) expect([...MEMBER_VISIBLE, ...KOLOM_PESERTA_INTERNAL]).toContain(f);
    for (const f of KOLOM_PESERTA_INTERNAL) expect(internal).toHaveProperty(f);
  });

  it("a full row filtered for a member keeps only member-visible columns", () => {
    const row = Object.fromEntries(scalarFields.map((f) => [f, `nilai-${f}`]));
    const out = participantForMember(row, true);
    for (const f of ADMIN_ONLY_PARTICIPANT_FIELDS) expect(out).not.toHaveProperty(f);
    for (const f of Object.keys(out)) expect(MEMBER_VISIBLE).toContain(f);
  });
});
