/**
 * Privacy per capability (rencana 2026-12-27-role-eo-keuangan-pengurus.md,
 * T3, bagian 3.5). What admin, eo, keuangan, pengurus and member see in the
 * service layer. Expectations follow the capability table (3.3) plus P3
 * (eo reads payment status) and P4 (noHp for admin, eo, keuangan):
 * - lihatPembayaran (admin, eo, keuangan): sudahBayar, catatan, bayarDitandai*, htmPeserta
 * - lihatDataPesertaInternal (admin, eo): potUntukEvent, hadirDitandai*,
 *   assignments, kehadiranDikonfirmasiOleh, pot in teams, MOTM tally, dibuatOleh dokumentasi
 * - lihatEventDraft (admin, eo, keuangan); lihatNoHp (admin, eo, keuangan)
 * - kelolaMerchandise (admin, eo): inactive items and catalog admin fields
 * - pengurus: like a member, except the PO and finance reports (no noHp,
 *   no internal order columns, no usernames, no draft events).
 * No database: fakes only. All names and numbers are dummy data.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const {
  eventForViewer,
  participantsForViewer,
  eventListForViewer,
  newParticipantForViewer,
  participantForViewer,
  KOLOM_PESERTA_PEMBAYARAN,
  KOLOM_PESERTA_INTERNAL,
} = require("../services/attendancePrivacy.js");
const { forViewer } = require("../services/playerPrivacy.js");
const { isHiddenFor } = require("../services/registrationService.js");
const eventService = require("../services/eventService.js");
const dokumentasiService = require("../services/dokumentasiService.js");
const merchSvc = require("../services/merchandiseService.js");
const fotoSvc = require("../services/fotoMerchandiseService.js");
const pesananSvc = require("../services/pesananMerchandiseService.js");
const keuangan = require("../services/keuanganService.js");
const { buatFakePrisma } = require("./helpers/fakePrismaMerchandise.js");

const ADMIN = Object.freeze({ id: 1, role: "admin", playerId: null });
const EO = Object.freeze({ id: 2, role: "eo", playerId: 21 });
const KEUANGAN = Object.freeze({ id: 3, role: "keuangan", playerId: 22 });
const PENGURUS = Object.freeze({ id: 4, role: "pengurus", playerId: 23 });
const MEMBER = Object.freeze({ id: 5, role: "user", playerId: 24 });
const SEMUA = { admin: ADMIN, eo: EO, keuangan: KEUANGAN, pengurus: PENGURUS, member: MEMBER };

const NOHP = "080000000011";
const EMAIL = "pemain11@contoh.test";

function pemain() {
  return {
    id: 11,
    nama: "Pemain Sebelas",
    posisiDefault: "MID",
    skillPot: 3,
    noHp: NOHP,
    email: EMAIL,
    tglBergabung: new Date("2026-01-01T00:00:00Z"),
    isActive: true,
  };
}

function peserta(extra = {}) {
  return {
    id: 101,
    eventId: 1,
    playerId: 11,
    posisiUntukEvent: "MID",
    didaftarkanOleh: "self",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    dariDaftarTunggu: false,
    hadir: true,
    hadirDitandaiPada: new Date("2026-12-20T00:00:00Z"),
    hadirDitandaiOleh: 1,
    sudahBayar: true,
    catatan: "Lunas transfer dummy",
    bayarDitandaiPada: new Date("2026-12-02T00:00:00Z"),
    bayarDitandaiOleh: 3,
    potUntukEvent: 2,
    htmPeserta: 50000,
    player: pemain(),
    ...extra,
  };
}

function eventPenuh(extra = {}) {
  return {
    id: 1,
    judul: "Fun Football Dummy",
    status: "closed",
    jenis: "football",
    htm: 50000,
    kehadiranDikonfirmasiPada: null,
    kehadiranDikonfirmasiOleh: null,
    participants: [peserta()],
    assignments: [{ id: 1, teamNumber: 1, posisi: "MID", player: pemain() }],
    ...extra,
  };
}

const KOLOM_BAYAR_SEMUA = [...KOLOM_PESERTA_PEMBAYARAN, "htmPeserta"];

// ---------------------------------------------------------------------------
// attendancePrivacy
// ---------------------------------------------------------------------------
describe("attendancePrivacy per capability", () => {
  it("the groups are the split asked for in the plan", () => {
    expect([...KOLOM_PESERTA_PEMBAYARAN].sort()).toEqual(["bayarDitandaiOleh", "bayarDitandaiPada", "catatan", "sudahBayar"]);
    expect([...KOLOM_PESERTA_INTERNAL].sort()).toEqual(["hadirDitandaiOleh", "hadirDitandaiPada", "potUntukEvent"]);
  });

  it("keuangan sees payment fields but not potUntukEvent, hadir marks or assignments", () => {
    const out = eventForViewer(KEUANGAN, eventPenuh());
    const p = out.participants[0];
    for (const f of KOLOM_BAYAR_SEMUA) expect(p, f).toHaveProperty(f);
    expect(p.sudahBayar).toBe(true);
    for (const f of KOLOM_PESERTA_INTERNAL) expect(p, f).not.toHaveProperty(f);
    expect(out).not.toHaveProperty("assignments");
    expect(out).not.toHaveProperty("kehadiranDikonfirmasiOleh");
    // hadir before confirmation: only kelolaEvent.
    expect(p.hadir).toBeNull();
    // noHp (P4) yes, email and other player fields no.
    expect(p.player).toEqual({ id: 11, nama: "Pemain Sebelas", posisiDefault: "MID", skillPot: 3, noHp: NOHP });
  });

  it("eo sees payment (read, P3), internal data, hadir before confirmation, noHp; not email", () => {
    const out = eventForViewer(EO, eventPenuh());
    const p = out.participants[0];
    for (const f of [...KOLOM_BAYAR_SEMUA, ...KOLOM_PESERTA_INTERNAL]) expect(p, f).toHaveProperty(f);
    expect(p.potUntukEvent).toBe(2);
    expect(p.hadir).toBe(true);
    expect(out).toHaveProperty("assignments");
    expect(out).toHaveProperty("kehadiranDikonfirmasiOleh");
    expect(p.player.noHp).toBe(NOHP);
    const teks = JSON.stringify(out);
    expect(teks).toContain(NOHP);
    expect(teks).not.toContain(EMAIL);
    expect(p.player).not.toHaveProperty("tglBergabung");
  });

  // Reviewer T7: EO gets the raw assignments (lihatDataPesertaInternal) but
  // not kelolaPemain, so assignment players use the participant whitelist.
  it("eo: assignments[].player uses the participant player whitelist (+ noHp), no email/tglBergabung", () => {
    const out = eventForViewer(EO, eventPenuh());
    expect(out.assignments).toHaveLength(1);
    expect(out.assignments[0]).toMatchObject({ id: 1, teamNumber: 1, posisi: "MID" });
    expect(out.assignments[0].player).toEqual({ id: 11, nama: "Pemain Sebelas", posisiDefault: "MID", skillPot: 3, noHp: NOHP });
    expect(out.assignments[0].player).toEqual(out.participants[0].player);
  });

  it("admin (kelolaPemain): assignments[].player stays the full row", () => {
    const e = eventPenuh();
    const out = eventForViewer(ADMIN, e);
    expect(out.assignments[0].player).toEqual(pemain());
  });

  it("assignments without a player object are left as they are", () => {
    const out = eventForViewer(EO, eventPenuh({ assignments: [{ id: 2, teamNumber: 2, posisi: "GK", player: null }] }));
    expect(out.assignments).toEqual([{ id: 2, teamNumber: 2, posisi: "GK", player: null }]);
  });

  it("pengurus is filtered exactly like a member", () => {
    const e = eventPenuh();
    expect(eventForViewer(PENGURUS, e)).toEqual(eventForViewer(MEMBER, e));
    expect(participantsForViewer(PENGURUS, e)).toEqual(participantsForViewer(MEMBER, e));
    const out = eventForViewer(PENGURUS, e);
    const p = out.participants[0];
    for (const f of [...KOLOM_BAYAR_SEMUA, ...KOLOM_PESERTA_INTERNAL]) expect(p, f).not.toHaveProperty(f);
    expect(p.hadir).toBeNull();
    expect(out).not.toHaveProperty("assignments");
    const teks = JSON.stringify(out);
    expect(teks).not.toContain(NOHP);
    expect(teks).not.toContain(EMAIL);
  });

  it("member unchanged: only member-visible columns, hadir after confirmation only", () => {
    const sebelum = participantsForViewer(MEMBER, eventPenuh())[0];
    expect(Object.keys(sebelum).sort()).toEqual(
      ["createdAt", "dariDaftarTunggu", "didaftarkanOleh", "eventId", "hadir", "id", "playerId", "player", "posisiUntukEvent"].sort(),
    );
    expect(sebelum.hadir).toBeNull();
    expect(sebelum.player).toEqual({ id: 11, nama: "Pemain Sebelas", posisiDefault: "MID", skillPot: 3 });
    const sesudah = participantsForViewer(MEMBER, eventPenuh({ kehadiranDikonfirmasiPada: new Date() }))[0];
    expect(sesudah.hadir).toBe(true);
  });

  it("admin still gets the very same objects", () => {
    const e = eventPenuh();
    expect(eventForViewer(ADMIN, e)).toBe(e);
    expect(participantsForViewer(ADMIN, e)).toBe(e.participants);
  });

  it("participantsForViewer and newParticipantForViewer follow the same rules", () => {
    expect(participantsForViewer(KEUANGAN, eventPenuh())[0]).toHaveProperty("sudahBayar", true);
    expect(participantsForViewer(KEUANGAN, eventPenuh())[0]).not.toHaveProperty("potUntukEvent");
    expect(newParticipantForViewer(EO, peserta())).toMatchObject({ sudahBayar: true, potUntukEvent: 2, hadir: true });
    const baru = newParticipantForViewer(PENGURUS, peserta());
    expect(baru).not.toHaveProperty("sudahBayar");
    expect(baru.hadir).toBeNull();
  });

  it("participantForViewer (staff write responses) equals the GET participants view for every role", () => {
    for (const confirmed of [null, new Date("2026-12-21T00:00:00Z")]) {
      const e = eventPenuh({ kehadiranDikonfirmasiPada: confirmed });
      for (const v of [ADMIN, EO, KEUANGAN, PENGURUS, MEMBER]) {
        expect(participantForViewer(v, peserta(), confirmed)).toEqual(participantsForViewer(v, e)[0]);
      }
    }
    // No email / tglBergabung of the player without kelolaPemain; admin unchanged.
    for (const v of [EO, KEUANGAN, PENGURUS, MEMBER]) {
      const p = participantForViewer(v, peserta(), false).player;
      expect(p).not.toHaveProperty("email");
      expect(p).not.toHaveProperty("tglBergabung");
    }
    const row = peserta();
    expect(participantForViewer(ADMIN, row, false)).toBe(row);
    // hadir for keuangan (no kelolaEvent) only after confirmation; unknown = hidden.
    expect(participantForViewer(KEUANGAN, peserta(), false).hadir).toBeNull();
    expect(participantForViewer(KEUANGAN, peserta(), undefined).hadir).toBeNull();
    expect(participantForViewer(KEUANGAN, peserta(), new Date()).hadir).toBe(true);
  });

  it("eventListForViewer strips kehadiranDikonfirmasiOleh for keuangan and pengurus, keeps it for eo", () => {
    const list = { events: [{ id: 1, status: "completed", kehadiranDikonfirmasiOleh: 1 }], pagination: { total: 1 } };
    expect(eventListForViewer(EO, list).events[0]).toHaveProperty("kehadiranDikonfirmasiOleh", 1);
    for (const v of [KEUANGAN, PENGURUS, MEMBER]) {
      expect(eventListForViewer(v, list).events[0]).not.toHaveProperty("kehadiranDikonfirmasiOleh");
    }
  });
});

// ---------------------------------------------------------------------------
// playerPrivacy
// ---------------------------------------------------------------------------
describe("playerPrivacy.forViewer (lihatNoHp; email only kelolaPemain)", () => {
  it.each([
    ["admin", true, true],
    ["eo", true, false],
    ["keuangan", true, false],
    ["pengurus", false, false],
    ["member", false, false],
  ])("%s: noHp %s, email %s", (role, noHp, email) => {
    const out = forViewer(SEMUA[role], [{ id: 11, nama: "Pemain Sebelas", noHp: NOHP, email: EMAIL }]);
    expect("noHp" in out[0]).toBe(noHp);
    expect("email" in out[0]).toBe(email);
  });

  it("unknown or missing role is treated as a member (fail-closed)", () => {
    for (const v of [null, undefined, { id: 9, role: "superadmin" }, { id: 9 }]) {
      expect(forViewer(v, { noHp: NOHP, email: EMAIL })).toEqual({});
    }
  });
});

// ---------------------------------------------------------------------------
// Draft events
// ---------------------------------------------------------------------------
describe("draft events (lihatEventDraft)", () => {
  const draft = { id: 1, status: "draft" };

  it.each([
    ["admin", false],
    ["eo", false],
    ["keuangan", false],
    ["pengurus", true],
    ["member", true],
  ])("isHiddenFor %s -> %s", (role, hidden) => {
    expect(isHiddenFor(SEMUA[role], draft)).toBe(hidden);
    expect(isHiddenFor(SEMUA[role], { id: 1, status: "open" })).toBe(false);
  });

  it("event list query drops drafts for pengurus and member only", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    const adaFilterDraft = (viewer) =>
      JSON.stringify(eventService.buildEventListQuery({}, viewer, now).where).includes('"NOT":{"status":"draft"}');
    expect(adaFilterDraft(ADMIN)).toBe(false);
    expect(adaFilterDraft(EO)).toBe(false);
    expect(adaFilterDraft(KEUANGAN)).toBe(false);
    expect(adaFilterDraft(PENGURUS)).toBe(true);
    expect(adaFilterDraft(MEMBER)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// eventService.getEventById: htmPeserta and pot in teams
// ---------------------------------------------------------------------------
describe("eventService.getEventById per capability", () => {
  const dbAsli = eventService.db;
  afterEach(() => {
    eventService.db = dbAsli;
  });

  function pasang(event) {
    eventService.db = { event: { findUnique: vi.fn(async () => structuredClone(event)) } };
  }

  const dasar = () =>
    eventPenuh({
      participants: [peserta({ htmPeserta: undefined })].map(({ htmPeserta, ...p }) => p),
      assignments: [{ id: 1, teamNumber: 1, teamColor: "Merah", posisi: "MID", player: pemain() }],
    });

  it("htmPeserta with lihatPembayaran (admin, eo, keuangan), not for pengurus/member", async () => {
    for (const [role, ada] of [["admin", true], ["eo", true], ["keuangan", true], ["pengurus", false], ["member", false]]) {
      pasang(dasar());
      const ev = await eventService.getEventById(1, SEMUA[role]);
      expect("htmPeserta" in ev.participants[0], role).toBe(ada);
      if (ada) expect(ev.participants[0].htmPeserta).toBe(50000);
    }
  });

  it("effective pot in teams with lihatDataPesertaInternal (admin, eo), not keuangan/pengurus/member", async () => {
    for (const [role, ada] of [["admin", true], ["eo", true], ["keuangan", false], ["pengurus", false], ["member", false]]) {
      pasang(dasar());
      const ev = await eventService.getEventById(1, SEMUA[role]);
      const entry = ev.teams[0].players.MID[0];
      expect("pot" in entry, role).toBe(ada);
      if (ada) expect(entry.pot).toBe(2);
    }
  });

  it("draft: 404 for pengurus and member, visible for eo and keuangan", async () => {
    for (const role of ["pengurus", "member"]) {
      pasang(dasar());
      eventService.db.event.findUnique = vi.fn(async () => ({ ...dasar(), status: "draft" }));
      await expect(eventService.getEventById(1, SEMUA[role])).rejects.toMatchObject({ status: 404 });
    }
    for (const role of ["eo", "keuangan"]) {
      eventService.db = { event: { findUnique: vi.fn(async () => ({ ...dasar(), status: "draft" })) } };
      await expect(eventService.getEventById(1, SEMUA[role])).resolves.toMatchObject({ status: "draft" });
    }
  });
});

// ---------------------------------------------------------------------------
// Dokumentasi dibuatOleh
// ---------------------------------------------------------------------------
describe("dokumentasi dibuatOleh (lihatDataPesertaInternal)", () => {
  const row = { id: 1, url: "https://contoh.test/album", judul: "Album", jenis: "foto", urutan: 0, createdAt: new Date(), dibuatOleh: 2 };
  it.each([
    ["admin", true],
    ["eo", true],
    ["keuangan", false],
    ["pengurus", false],
    ["member", false],
  ])("%s -> %s", (role, ada) => {
    expect("dibuatOleh" in dokumentasiService.susunItem(row, SEMUA[role])).toBe(ada);
  });
});

// ---------------------------------------------------------------------------
// Merchandise catalog (kelolaMerchandise)
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-15T03:00:00Z");

function isiMerchandise(db) {
  const barang = (id, aktif) => ({
    id,
    nama: `Kaos Dummy ${id}`,
    deskripsi: null,
    fotoUrl: null,
    jenis: "lainnya",
    harga: 100000,
    ukuran: ["S", "M"],
    batasPesan: new Date("2999-01-01T00:00:00Z"),
    aktif,
    dibuatOleh: 1,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
  });
  db.merchandise = [barang(1, true), barang(2, false)];
  db.players = [
    { id: 7, nama: "Pemain Tujuh", noHp: "080000000007", isActive: true },
    { id: 8, nama: "Pemain Delapan", noHp: "080000000008", isActive: true },
  ];
  const dasar = {
    merchandiseId: 1,
    ukuran: "M",
    jumlah: 1,
    hargaSatuan: 100000,
    totalHarga: 100000,
    keterangan: null,
    nomorPunggung: null,
    namaSet: null,
    status: "dibayar",
    dibuatOleh: 5,
    statusDiubahPada: new Date("2026-12-12T00:00:00Z"),
    statusDiubahOleh: 2,
    createdAt: new Date("2026-12-10T00:00:00Z"),
    updatedAt: new Date("2026-12-10T00:00:00Z"),
  };
  db.pesanan = [
    { ...dasar, id: 1, playerId: 7, catatanAdmin: "CATATAN INTERNAL DUMMY" },
    { ...dasar, id: 2, playerId: 8, catatanAdmin: null },
  ];
  db.nextPesananId = 3;
}

function fakeMerch() {
  const fake = buatFakePrisma(vi);
  isiMerchandise(fake.db);
  return { fake, deps: { prisma: fake.prisma, now: NOW } };
}

describe("merchandise catalog per capability", () => {
  it("eo (kelolaMerchandise) sees inactive items and admin fields; pengurus/keuangan/member do not", async () => {
    for (const [role, kelola] of [["admin", true], ["eo", true], ["keuangan", false], ["pengurus", false], ["member", false]]) {
      const { deps } = fakeMerch();
      const list = await merchSvc.daftarMerchandise(SEMUA[role], {}, deps);
      expect(list.map((b) => b.id).sort(), role).toEqual(kelola ? [1, 2] : [1]);
      for (const f of ["aktif", "jumlahPesananAktif", "dibuatOleh", "createdAt", "updatedAt"]) {
        expect(f in list[0], `${role} ${f}`).toBe(kelola);
      }
    }
  });

  it("inactive item detail: eo 200, pengurus 404 like a member", async () => {
    const eo = await merchSvc.ambilMerchandise(EO, "2", fakeMerch().deps);
    expect(eo).toMatchObject({ id: 2, aktif: false });
    for (const v of [PENGURUS, KEUANGAN, MEMBER]) {
      await expect(merchSvc.ambilMerchandise(v, "2", fakeMerch().deps)).rejects.toMatchObject({ status: 404 });
    }
  });

  it("photo of an inactive item: eo passes the aktif check (then no photo), pengurus gets the item 404", async () => {
    await expect(fotoSvc.ambilFoto(EO, "2", undefined, fakeMerch().deps)).rejects.toMatchObject({
      status: 404,
      message: fotoSvc.MSG.FOTO_NOT_FOUND,
    });
    await expect(fotoSvc.ambilFoto(PENGURUS, "2", undefined, fakeMerch().deps)).rejects.toMatchObject({
      status: 404,
      message: fotoSvc.MSG.NOT_FOUND,
    });
  });
});

// ---------------------------------------------------------------------------
// PO report (lihatLaporanPO): noHp only with lihatNoHp, internal columns only
// with kelolaMerchandise
// ---------------------------------------------------------------------------
describe("PO report per capability", () => {
  const KOLOM_INTERNAL = pesananSvc.KOLOM_PESANAN_ADMIN_SAJA;

  it("pengurus: order list without noHp and without internal columns", async () => {
    const out = await pesananSvc.daftarPesananAdmin(PENGURUS, "1", {}, fakeMerch().deps);
    expect(out).toHaveLength(2);
    for (const p of out) {
      for (const f of KOLOM_INTERNAL) expect(p, f).not.toHaveProperty(f);
      expect(Object.keys(p.pemain).sort()).toEqual(["id", "nama"]);
    }
    const teks = JSON.stringify(out);
    for (const t of ["noHp", "080000000007", "080000000008", "CATATAN INTERNAL DUMMY"]) expect(teks).not.toContain(t);
  });

  it("pengurus: rekap (source of the CSV) without noHp", async () => {
    const r = await pesananSvc.rekapPesanan(PENGURUS, "1", fakeMerch().deps);
    expect(r.daftarPemesan).toHaveLength(2);
    for (const d of r.daftarPemesan) expect(Object.keys(d.pemain).sort()).toEqual(["id", "nama"]);
    expect(JSON.stringify(r)).not.toContain("080000000007");
    expect(r.total.jumlah).toBe(2);
  });

  it("eo: noHp and internal columns (kelolaMerchandise + lihatNoHp)", async () => {
    const out = await pesananSvc.daftarPesananAdmin(EO, "1", {}, fakeMerch().deps);
    expect(out[0].pemain.noHp).toBe("080000000007");
    expect(out[0].catatanAdmin).toBe("CATATAN INTERNAL DUMMY");
    expect(Object.keys(out[0]).sort()).toEqual([...pesananSvc.FIELD_PESANAN_ADMIN].sort());
    const r = await pesananSvc.rekapPesanan(EO, "1", fakeMerch().deps);
    expect(r.daftarPemesan[0].pemain).toHaveProperty("noHp");
  });

  // Reviewer T7: the reports of an inactive item are for kelolaMerchandise
  // only; pengurus gets the same 404 as in the catalogue.
  it("inactive item: order list and rekap 404 for pengurus, 200 for eo and admin", async () => {
    for (const v of [PENGURUS, KEUANGAN, MEMBER, null]) {
      await expect(pesananSvc.daftarPesananAdmin(v, "2", {}, fakeMerch().deps)).rejects.toMatchObject({
        status: 404,
        message: pesananSvc.MSG.MERCHANDISE_NOT_FOUND,
      });
      await expect(pesananSvc.rekapPesanan(v, "2", fakeMerch().deps)).rejects.toMatchObject({
        status: 404,
        message: pesananSvc.MSG.MERCHANDISE_NOT_FOUND,
      });
    }
    for (const v of [EO, ADMIN]) {
      await expect(pesananSvc.daftarPesananAdmin(v, "2", {}, fakeMerch().deps)).resolves.toBeInstanceOf(Array);
      const r = await pesananSvc.rekapPesanan(v, "2", fakeMerch().deps);
      expect(r.merchandise.id).toBe(2);
      expect(r.merchandise).not.toHaveProperty("aktif");
    }
  });

  it("active item: pengurus still gets the reports; unknown item 404 for everyone", async () => {
    await expect(pesananSvc.daftarPesananAdmin(PENGURUS, "1", {}, fakeMerch().deps)).resolves.toHaveLength(2);
    for (const v of [PENGURUS, EO, ADMIN]) {
      await expect(pesananSvc.rekapPesanan(v, "99", fakeMerch().deps)).rejects.toMatchObject({ status: 404 });
      await expect(pesananSvc.daftarPesananAdmin(v, "99", {}, fakeMerch().deps)).rejects.toMatchObject({ status: 404 });
    }
  });

  it("fail-closed: keuangan (noHp, no PO capability) and member get no internal columns", async () => {
    const keu = await pesananSvc.daftarPesananAdmin(KEUANGAN, "1", {}, fakeMerch().deps);
    expect(keu[0]).not.toHaveProperty("catatanAdmin");
    expect(keu[0].pemain.noHp).toBe("080000000007");
    const mem = await pesananSvc.daftarPesananAdmin(MEMBER, "1", {}, fakeMerch().deps);
    expect(mem[0]).not.toHaveProperty("catatanAdmin");
    expect(mem[0].pemain).not.toHaveProperty("noHp");
    const memRekap = await pesananSvc.rekapPesanan(null, "1", fakeMerch().deps);
    expect(JSON.stringify(memRekap)).not.toContain("080000000008");
  });
});

// ---------------------------------------------------------------------------
// Finance reports (lihatLaporanKeuangan)
// ---------------------------------------------------------------------------
describe("finance reports per capability", () => {
  const AKUN = [
    { id: 1, kode: "1-100", nama: "Kas", tipe: "aset" },
    { id: 2, kode: "4-100", nama: "Pendapatan HTM", tipe: "pendapatan" },
  ];
  const jurnal = (eventId) => ({
    id: 10 + eventId,
    eventId,
    jenis: "posting",
    tanggal: new Date("2026-12-20T00:00:00Z"),
    keterangan: "Posting dummy",
    membalikJurnalId: null,
    dibatalkanPada: null,
    dibuatPada: new Date("2026-12-20T01:00:00Z"),
    dibuatOleh: 3,
    baris: [],
    event: { id: eventId, judul: `Event ${eventId}` },
  });

  function fakeKeuangan({ status = "completed" } = {}) {
    const prisma = {
      event: {
        findUnique: vi.fn(async () => ({ id: 1, judul: "Event 1", status, jenis: "football", htm: 50000, htmGk: null, tglEvent: new Date("2026-12-20T00:00:00Z") })),
        findMany: vi.fn(async ({ where }) => {
          if (where && where.status === "draft") return [{ id: 5 }];
          if (where && where.id && where.id.in) return where.id.in.map((id) => ({ id, judul: `Event ${id}`, tglEvent: new Date("2026-12-20T00:00:00Z") }));
          return [];
        }),
      },
      eventParticipant: { findMany: vi.fn(async () => []) },
      rekapKeuanganEvent: { findMany: vi.fn(async () => []) },
      jurnal: {
        findMany: vi.fn(async () => [jurnal(1)]),
        count: vi.fn(async () => 1),
      },
      jurnalBaris: {
        findMany: vi.fn(async () => [
          { akunId: 1, debit: 100000, kredit: 0, jurnal: { eventId: 1, tanggal: new Date("2026-12-20T00:00:00Z") } },
          { akunId: 2, debit: 0, kredit: 100000, jurnal: { eventId: 1, tanggal: new Date("2026-12-20T00:00:00Z") } },
          // Lines of a draft event (5): never shown to viewers without lihatEventDraft.
          { akunId: 1, debit: 7000, kredit: 0, jurnal: { eventId: 5, tanggal: new Date("2026-12-20T00:00:00Z") } },
          { akunId: 2, debit: 0, kredit: 7000, jurnal: { eventId: 5, tanggal: new Date("2026-12-20T00:00:00Z") } },
        ]),
      },
      akunKeuangan: { findMany: vi.fn(async () => AKUN) },
      user: { findMany: vi.fn(async () => [{ id: 3, username: "keuangan_dummy" }]) },
    };
    return { prisma, deps: { prisma } };
  }

  it("ambilKeuangan: keuangan sees usernames; pengurus gets null and no user lookup", async () => {
    const k = fakeKeuangan();
    const keu = await keuangan.ambilKeuangan(KEUANGAN, "1", k.deps);
    expect(keu.posting.dipostingOleh).toEqual({ id: 3, username: "keuangan_dummy" });
    expect(keu.jurnal[0].dibuatOleh).toEqual({ id: 3, username: "keuangan_dummy" });

    const p = fakeKeuangan();
    const peng = await keuangan.ambilKeuangan(PENGURUS, "1", p.deps);
    expect(peng.posting).toMatchObject({ jurnalId: 11, dipostingOleh: null });
    expect(peng.jurnal[0].dibuatOleh).toBeNull();
    expect(p.prisma.user.findMany).not.toHaveBeenCalled();
    expect(JSON.stringify(peng)).not.toContain("keuangan_dummy");
  });

  it("ambilKeuangan: draft event 404 for pengurus, visible to keuangan", async () => {
    await expect(keuangan.ambilKeuangan(PENGURUS, "1", fakeKeuangan({ status: "draft" }).deps)).rejects.toMatchObject({
      status: 404,
      message: keuangan.MSG.EVENT_NOT_FOUND,
    });
    await expect(keuangan.ambilKeuangan(KEUANGAN, "1", fakeKeuangan({ status: "draft" }).deps)).resolves.toMatchObject({
      event: { status: "draft" },
    });
  });

  it("daftarJurnal: pengurus skips journals of draft events and gets no usernames", async () => {
    const p = fakeKeuangan();
    const peng = await keuangan.daftarJurnal(PENGURUS, {}, p.deps);
    const where = p.prisma.jurnal.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ eventId: null }, { eventId: { notIn: [5] } }]);
    expect(p.prisma.jurnal.count.mock.calls[0][0].where).toEqual(where);
    expect(peng.items[0].dibuatOleh).toBeNull();

    const k = fakeKeuangan();
    const keu = await keuangan.daftarJurnal(KEUANGAN, {}, k.deps);
    expect(k.prisma.jurnal.findMany.mock.calls[0][0].where).not.toHaveProperty("OR");
    expect(keu.items[0].dibuatOleh).toEqual({ id: 3, username: "keuangan_dummy" });
  });

  it("ringkasan: pengurus does not get draft events; keuangan does", async () => {
    const peng = await keuangan.ringkasan(PENGURUS, {}, fakeKeuangan().deps);
    expect(peng.perEvent.map((e) => e.eventId)).toEqual([1]);
    expect(peng.totalPemasukan).toBe(100000);
    const keu = await keuangan.ringkasan(KEUANGAN, {}, fakeKeuangan().deps);
    expect(keu.perEvent.map((e) => e.eventId).sort()).toEqual([1, 5]);
  });
});
