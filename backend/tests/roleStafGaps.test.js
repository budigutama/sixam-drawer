/**
 * T4 (rencana 2026-12-27-role-eo-keuangan-pengurus.md): cross-role gap tests
 * for the staff roles eo, keuangan and pengurus, over HTTP (server.js +
 * middleware/auth.js) with a stateful fake Prisma in require.cache.
 *
 * accessControl.test.js already checks the status code of every route for
 * the five roles. This file looks at what that matrix does not:
 * - a refused staff request never reaches a service (no DB call besides the
 *   auth lookup, nothing written);
 * - the allowed flows per role, and the rules that still apply to them
 *   (sudahBayar after posting stays 409 for keuangan too);
 * - report bodies for pengurus over HTTP (no noHp, no username, no internal
 *   columns, no draft events), i.e. the wiring req.user -> service;
 * - role demotion and unknown roles in the DB, staff as members (own
 *   registration / profile), random reset of staff accounts.
 *
 * No database. All names, usernames and numbers are dummy data.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const { buatFakePrisma, pasangDiRequireCache } = require("./helpers/fakePrismaMerchandise.js");

const fake = buatFakePrisma(vi);
const { db, log, models } = fake;

const TEST_SECRET = "dummy-jwt-secret-role-staf-gaps";

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
const DASAR_USER = { isActive: true, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false };
const USERS_AWAL = [
  { id: 1, username: "admin_dummy", role: "admin", playerId: null },
  { id: 2, username: "member_dummy", role: "user", playerId: 24 },
  { id: 10, username: "eo_dummy", role: "eo", playerId: 21 },
  { id: 11, username: "keuangan_dummy", role: "keuangan", playerId: 22 },
  { id: 12, username: "pengurus_dummy", role: "pengurus", playerId: 23 },
  { id: 13, username: "eo_tanpa_pemain", role: "eo", playerId: null },
  { id: 14, username: "keuangan_tanpa_pemain", role: "keuangan", playerId: null },
  { id: 15, username: "pengurus_tanpa_pemain", role: "pengurus", playerId: null },
  { id: 16, username: "superadmin_dummy", role: "superadmin", playerId: null },
].map((u) => ({ ...DASAR_USER, ...u }));

const ID = { admin: 1, member: 2, eo: 10, keuangan: 11, pengurus: 12, eoTanpa: 13, keuTanpa: 14, pengTanpa: 15, superadmin: 16 };

const pemain = (id) => ({
  id,
  nama: `Pemain ${id}`,
  noHp: `0800000000${id}`,
  email: `pemain${id}@contoh.test`,
  posisiDefault: "MID",
  skillPot: 2,
  tglBergabung: new Date("2026-01-01T00:00:00Z"),
  isActive: true,
});
const PEMAIN_IDS = [21, 22, 23, 24, 31, 32];

const HARI = 24 * 3600 * 1000;
const EVENT_OPEN = () => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  status: "open",
  formasi: "2-2-1",
  jumlahTim: 2,
  tglEvent: new Date(Date.now() + 7 * HARI),
  batasDaftar: null,
  htm: 50000,
  htmGk: null,
  minPoin: 0,
  nilaiPoin: 10,
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
});

const tokenUntuk = (id) => {
  const u = USERS_AWAL.find((x) => x.id === id);
  return jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });
};

function panggil(id, method, path, body) {
  let req = request(app)[method](path).set("Authorization", `Bearer ${tokenUntuk(id)}`);
  if (body !== undefined) req = req.send(body);
  return req;
}

const PESAN_403 = { error: "You do not have permission to perform this action." };
const RE_TULIS = /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)$/;

/** Every fake DB call except the auth lookup of the token's user. */
const panggilanSelainAuth = () => log.filter((e) => e.op !== "user.findUnique").map((e) => e.op);
/** Every write call that went through the logging fake. */
const panggilanTulis = () => log.map((e) => e.op).filter((op) => RE_TULIS.test(op));

// ---------------------------------------------------------------------------
// Load server.js with the fake in place
// ---------------------------------------------------------------------------
let app;
let savedSecret;

beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  pasangDiRequireCache(require, fake.prisma);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

beforeEach(() => {
  fake.reset();
  // Back to the logging default implementation of the shared fake (Vitest 3:
  // mockReset restores the function given to vi.fn).
  for (const model of Object.values(models)) {
    for (const fn of Object.values(model)) if (fn && fn.mockReset) fn.mockReset();
  }
  db.users = USERS_AWAL.map((u) => ({ ...u }));
  db.players = PEMAIN_IDS.map(pemain);
});

// ---------------------------------------------------------------------------
// Refused requests never reach a service
// ---------------------------------------------------------------------------
const RUTE = {
  tambahPeserta: ["post", "/api/events/1/participants", { playerId: 31, posisiUntukEvent: "MID" }],
  ubahPosisi: ["put", "/api/events/1/participants/1", { posisiUntukEvent: "DEF" }],
  hapusPeserta: ["delete", "/api/events/1/participants/1"],
  buatEvent: ["post", "/api/events", { judul: "Event Dummy", tglEvent: "2999-01-01" }],
  ubahEvent: ["put", "/api/events/1", { judul: "Event Dummy" }],
  hapusEvent: ["delete", "/api/events/1"],
  pot: ["put", "/api/events/1/pot", { pot: [{ participantId: 1, pot: 2 }] }],
  randomize: ["post", "/api/events/1/randomize", {}],
  saveTeams: ["post", "/api/events/1/save-teams", { teams: [{ teamId: 1, teamColor: "Merah", players: {} }] }],
  tandaiHadir: ["put", "/api/events/1/attendance", { kehadiran: [{ participantId: 1, hadir: true }] }],
  konfirmasiHadir: ["post", "/api/events/1/attendance/confirm"],
  tambahPertandingan: ["post", "/api/events/1/pertandingan", { timA: 1, timB: 2 }],
  roundRobin: ["post", "/api/events/1/pertandingan/round-robin", { putaran: 1 }],
  kejadian: ["post", "/api/events/1/pertandingan/1/kejadian", { jenis: "gol", tim: 1 }],
  motmManual: ["put", "/api/events/1/motm", { playerId: 31 }],
  tutupVoting: ["post", "/api/events/1/motm/voting/tutup", {}],
  dokumentasi: ["post", "/api/events/1/dokumentasi", { url: "https://contoh.test/album" }],
  daftarTungguAdmin: ["post", "/api/events/1/daftar-tunggu/admin", { playerId: 31, posisi: "DEF" }],
  pembayaran: ["put", "/api/events/1/participants/1/pembayaran", { sudahBayar: true }],
  tambahKeuangan: ["post", "/api/events/1/keuangan", { kategori: "donasi", jumlah: 10000 }],
  ubahKeuangan: ["put", "/api/events/1/keuangan/1", { jumlah: 20000 }],
  hapusKeuangan: ["delete", "/api/events/1/keuangan/1"],
  posting: ["post", "/api/events/1/keuangan/posting"],
  batalPosting: ["post", "/api/events/1/keuangan/batal-posting"],
  lihatKeuanganEvent: ["get", "/api/events/1/keuangan"],
  ringkasan: ["get", "/api/keuangan/ringkasan"],
  jurnal: ["get", "/api/keuangan/jurnal"],
  buatMerch: ["post", "/api/merchandise", { nama: "Kaos Dummy", harga: 100000, ukuran: ["M"], batasPesan: "2999-01-01" }],
  ubahMerch: ["put", "/api/merchandise/1", { nama: "Kaos Dummy 2" }],
  hapusMerch: ["delete", "/api/merchandise/1"],
  hapusFotoMerch: ["delete", "/api/merchandise/1/foto"],
  statusPesanan: ["post", "/api/merchandise/1/pesanan/status", { pesananIds: [1], dari: "dipesan", ke: "dibayar" }],
  ubahPesanan: ["put", "/api/merchandise/1/pesanan/1", { status: "dibayar", dari: "dipesan" }],
  laporanPO: ["get", "/api/merchandise/1/pesanan"],
  rekapPO: ["get", "/api/merchandise/1/rekap"],
  configGet: ["get", "/api/config"],
  randomizeGenerik: ["post", "/api/randomize", {}],
  configPost: ["post", "/api/config", { teams: 2 }],
  tambahPemain: ["post", "/api/players", { nama: "Pemain 99", posisiDefault: "MID", skillPot: 1 }],
  ubahPemain: ["put", "/api/players/31", { nama: "Pemain 31b" }],
  akunPemain: ["post", "/api/players/31/account", { username: "akun_dummy", password: "password-dummy-3" }],
  daftarUser: ["get", "/api/users"],
  buatUser: ["post", "/api/users", { username: "baru_dummy", password: "password-dummy-1", role: "eo" }],
  ubahRoleUser: ["patch", "/api/users/2", { role: "eo" }],
  resetAcak: ["post", "/api/users/2/reset-password", { acak: true }],
  permintaanReset: ["get", "/api/permintaan-reset-password"],
};

const DITOLAK = {
  keuangan: [
    "tambahPeserta", "ubahPosisi", "hapusPeserta", "buatEvent", "ubahEvent", "hapusEvent", "pot", "randomize",
    "saveTeams", "tandaiHadir", "konfirmasiHadir", "tambahPertandingan", "roundRobin", "kejadian", "motmManual",
    "tutupVoting", "dokumentasi", "daftarTungguAdmin", "buatMerch", "ubahMerch", "hapusMerch", "hapusFotoMerch",
    "statusPesanan", "ubahPesanan", "laporanPO", "rekapPO", "configGet", "randomizeGenerik",
    "configPost", "tambahPemain", "ubahPemain", "akunPemain", "daftarUser", "buatUser", "ubahRoleUser", "resetAcak",
    "permintaanReset",
  ],
  eo: [
    "pembayaran", "tambahKeuangan", "ubahKeuangan", "hapusKeuangan", "posting", "batalPosting",
    "lihatKeuanganEvent", "ringkasan", "jurnal", "configPost", "tambahPemain", "ubahPemain", "akunPemain",
    "daftarUser", "buatUser", "ubahRoleUser", "resetAcak", "permintaanReset",
  ],
  // Pengurus: every staff route except the two reports (lihatLaporanKeuangan, lihatLaporanPO).
  pengurus: Object.keys(RUTE).filter((k) => !["lihatKeuanganEvent", "ringkasan", "jurnal", "laporanPO", "rekapPO"].includes(k)),
  // Unknown role in the DB: member only (fail-closed), so every staff route.
  superadmin: Object.keys(RUTE),
};

describe("refused staff requests: 403 before any service work", () => {
  const kasus = Object.entries(DITOLAK).flatMap(([role, daftar]) => daftar.map((k) => [role, k]));
  it.each(kasus)("%s: %s -> 403, no DB call besides auth, nothing written", async (role, k) => {
    const [method, path, body] = RUTE[k];
    const res = await panggil(ID[role], method, path, body);
    expect(res.status).toBe(403);
    expect(res.body).toEqual(PESAN_403);
    expect(panggilanSelainAuth()).toEqual([]);
    expect(panggilanTulis()).toEqual([]);
  });

  it("the lists match the plan: keuangan refused on drawing, attendance, matches and merchandise", () => {
    for (const k of ["tambahPeserta", "randomize", "saveTeams", "konfirmasiHadir", "tambahPertandingan", "buatMerch", "statusPesanan"]) {
      expect(DITOLAK.keuangan).toContain(k);
    }
    for (const k of ["pembayaran", "posting", "batalPosting", "lihatKeuanganEvent", "ringkasan", "jurnal"]) {
      expect(DITOLAK.eo).toContain(k);
    }
    expect(DITOLAK.pengurus).toContain("pembayaran");
    expect(DITOLAK.pengurus).toContain("buatMerch");
    expect(DITOLAK.pengurus).not.toContain("laporanPO");
  });
});

// ---------------------------------------------------------------------------
// Keuangan: payment allowed, posting lock still applies
// ---------------------------------------------------------------------------
describe("keuangan: ubah pembayaran", () => {
  const PATH = "/api/events/1/participants/1/pembayaran";
  const peserta = (extra = {}) => ({
    id: 1,
    eventId: 1,
    playerId: 31,
    posisiUntukEvent: "MID",
    didaftarkanOleh: "admin",
    sudahBayar: false,
    catatan: null,
    bayarDitandaiPada: null,
    bayarDitandaiOleh: null,
    ...extra,
  });

  function siapkan({ postingAktif }) {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.findUnique
      .mockResolvedValueOnce(peserta())
      .mockResolvedValueOnce(peserta({ sudahBayar: true, catatan: "Lunas dummy", bayarDitandaiOleh: ID.keuangan, player: pemain(31) }));
    fake.prisma.eventParticipant.update.mockImplementation(async ({ data }) => peserta(data));
    fake.prisma.jurnal.findFirst.mockImplementation(async () => (postingAktif ? { id: 99 } : null));
  }

  it("keuangan -> 200; bayarDitandaiOleh is the keuangan account, body ids ignored", async () => {
    siapkan({ postingAktif: false });
    const res = await panggil(ID.keuangan, "put", PATH, { sudahBayar: true, catatan: "Lunas dummy", bayarDitandaiOleh: 1 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 1, sudahBayar: true });
    const { where, data } = fake.prisma.eventParticipant.update.mock.calls[0][0];
    expect(where).toEqual({ id: 1 });
    expect(data).toMatchObject({ sudahBayar: true, catatan: "Lunas dummy", bayarDitandaiOleh: ID.keuangan });
    // The row lock was taken first (lockEvent).
    expect(log.some((e) => e.op === "lock" && e.values.includes(1))).toBe(true);
  });

  it("keuangan changing sudahBayar after posting -> 409, nothing written", async () => {
    siapkan({ postingAktif: true });
    const res = await panggil(ID.keuangan, "put", PATH, { sudahBayar: true });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: require("../services/keuanganService.js").MSG.BAYAR_SUDAH_DIPOSTING });
    expect(fake.prisma.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("keuangan changing only catatan after posting is still allowed (200)", async () => {
    siapkan({ postingAktif: true });
    const res = await panggil(ID.keuangan, "put", PATH, { catatan: "Catatan dummy" });
    expect(res.status).toBe(200);
    expect(fake.prisma.eventParticipant.update.mock.calls[0][0].data).toEqual({ catatan: "Catatan dummy" });
  });

  // Fixed (found in T4): the response was the raw participant row with
  // `include: { player: true }`, so keuangan received the player's email and
  // tglBergabung. Plan T3: email of other players only with kelolaPemain.
  // Now filtered like GET participants (pembayaranService.ubahPembayaranUntukViewer).
  it("keuangan does not get the player's email in the pembayaran response", async () => {
    siapkan({ postingAktif: false });
    const res = await panggil(ID.keuangan, "put", PATH, { sudahBayar: true });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("pemain31@contoh.test");
  });

  it("keuangan: pembayaran response player = id, nama, posisiDefault, skillPot, noHp (same as GET participants)", async () => {
    siapkan({ postingAktif: false });
    const res = await panggil(ID.keuangan, "put", PATH, { sudahBayar: true });
    expect(res.status).toBe(200);
    expect(res.body.data.player).toEqual({ id: 31, nama: "Pemain 31", posisiDefault: "MID", skillPot: 2, noHp: "080000000031" });
    // lihatPembayaran: payment columns stay; no internal columns (no lihatDataPesertaInternal).
    expect(res.body.data).toMatchObject({ sudahBayar: true, catatan: "Lunas dummy" });
    expect(res.body.data).not.toHaveProperty("hadirDitandaiPada");
    expect(res.body.data).not.toHaveProperty("potUntukEvent");
  });

  it("keuangan: hadir in the pembayaran response follows the attendance confirmation", async () => {
    // Not confirmed: hadir hidden (keuangan has no kelolaEvent).
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.findUnique
      .mockResolvedValueOnce(peserta({ hadir: true }))
      .mockResolvedValueOnce(peserta({ hadir: true, potUntukEvent: 1, hadirDitandaiPada: new Date(), player: pemain(31) }));
    fake.prisma.jurnal.findFirst.mockImplementation(async () => null);
    const belum = await panggil(ID.keuangan, "put", PATH, { catatan: "Catatan dummy" });
    expect(belum.status).toBe(200);
    expect(belum.body.data.hadir).toBeNull();

    // Confirmed: hadir visible, like GET participants.
    fake.prisma.event.findUnique.mockImplementation(async () => ({ ...EVENT_OPEN(), kehadiranDikonfirmasiPada: new Date() }));
    fake.prisma.eventParticipant.findUnique
      .mockResolvedValueOnce(peserta({ hadir: true }))
      .mockResolvedValueOnce(peserta({ hadir: true, player: pemain(31) }));
    const sudah = await panggil(ID.keuangan, "put", PATH, { catatan: "Catatan dummy" });
    expect(sudah.status).toBe(200);
    expect(sudah.body.data.hadir).toBe(true);
  });

  it("admin still gets the full row in the pembayaran response", async () => {
    siapkan({ postingAktif: false });
    const res = await panggil(ID.admin, "put", PATH, { sudahBayar: true });
    expect(res.status).toBe(200);
    expect(res.body.data.player).toMatchObject({ email: "pemain31@contoh.test", noHp: "080000000031", isActive: true });
    expect(res.body.data.player).toHaveProperty("tglBergabung");
  });
});

// ---------------------------------------------------------------------------
// EO: event, participants and merchandise are allowed
// ---------------------------------------------------------------------------
describe("eo: kelola event, peserta, merchandise", () => {
  it("POST /api/events -> 201 and the event is created", async () => {
    fake.prisma.event.create.mockImplementation(async ({ data }) => ({ id: 7, ...data }));
    const res = await panggil(ID.eo, "post", "/api/events", {
      judul: "Event Dummy EO",
      tglEvent: "2999-01-01",
      formasi: "2-2-1",
      jumlahTim: 2,
    });
    expect(res.status).toBe(201);
    expect(fake.prisma.event.create).toHaveBeenCalledTimes(1);
    expect(fake.prisma.event.create.mock.calls[0][0].data).toMatchObject({ judul: "Event Dummy EO", status: "draft" });
  });

  it("POST /api/events/1/participants -> 201, added as 'admin' for player 31", async () => {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.create.mockImplementation(async ({ data }) => ({ id: 5, ...data, player: pemain(31) }));
    const res = await panggil(ID.eo, "post", "/api/events/1/participants", { playerId: 31, posisiUntukEvent: "MID" });
    expect(res.status).toBe(201);
    expect(fake.prisma.eventParticipant.create.mock.calls[0][0].data).toMatchObject({
      eventId: 1,
      playerId: 31,
      posisiUntukEvent: "MID",
      didaftarkanOleh: "admin",
    });
  });

  // Fixed (found in T4): POST /api/events/:id/participants returned the raw
  // row with `include: { player: true }`; EO got email and tglBergabung of the
  // player. Same fix for PUT participants and jadikan-peserta (tests below).
  it("eo does not get the player's email when adding a participant", async () => {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.create.mockImplementation(async ({ data }) => ({ id: 5, ...data, player: pemain(31) }));
    const res = await panggil(ID.eo, "post", "/api/events/1/participants", { playerId: 31, posisiUntukEvent: "MID" });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain("pemain31@contoh.test");
  });

  it("POST /api/merchandise -> 201, and the inactive item is visible to eo afterwards", async () => {
    const res = await panggil(ID.eo, "post", "/api/merchandise", {
      nama: "Kaos Dummy EO",
      harga: 100000,
      ukuran: ["M"],
      batasPesan: "2999-01-01",
    });
    expect(res.status).toBe(201);
    expect(db.merchandise).toHaveLength(1);
    const id = db.merchandise[0].id;
    db.merchandise[0].aktif = false;
    expect((await panggil(ID.eo, "get", `/api/merchandise/${id}`)).status).toBe(200);
    expect((await panggil(ID.pengurus, "get", `/api/merchandise/${id}`)).status).toBe(404);
  });

  it("eo reads payment status (P3) but cannot change it", async () => {
    fake.prisma.event.findUnique.mockImplementation(async () => ({
      ...EVENT_OPEN(),
      participants: [{ id: 1, eventId: 1, playerId: 31, posisiUntukEvent: "MID", sudahBayar: true, catatan: "Lunas dummy", player: pemain(31) }],
      assignments: [],
    }));
    const lihat = await panggil(ID.eo, "get", "/api/events/1/participants");
    expect(lihat.status).toBe(200);
    expect(lihat.body.data[0]).toMatchObject({ sudahBayar: true, catatan: "Lunas dummy" });
    const ubah = await panggil(ID.eo, "put", "/api/events/1/participants/1/pembayaran", { sudahBayar: false });
    expect(ubah.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// Staff write responses are filtered like the GETs (plan T3): no email,
// tglBergabung, isActive, ... of other players without kelolaPemain.
// ---------------------------------------------------------------------------
describe("staff write responses: participant rows filtered per viewer", () => {
  const PLAYER_EO = { id: 31, nama: "Pemain 31", posisiDefault: "MID", skillPot: 2, noHp: "080000000031" };

  it("POST participants: eo gets the GET view of the player; admin gets the full row", async () => {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.create.mockImplementation(async ({ data }) => ({ id: 5, ...data, potUntukEvent: null, player: pemain(31) }));
    const eo = await panggil(ID.eo, "post", "/api/events/1/participants", { playerId: 31, posisiUntukEvent: "MID" });
    expect(eo.status).toBe(201);
    expect(eo.body.data.player).toEqual(PLAYER_EO);
    expect(eo.body.data).toMatchObject({ id: 5, eventId: 1, playerId: 31, posisiUntukEvent: "MID" });

    const admin = await panggil(ID.admin, "post", "/api/events/1/participants", { playerId: 32, posisiUntukEvent: "MID" });
    expect(admin.status).toBe(201);
    expect(admin.body.data.player).toMatchObject({ email: "pemain31@contoh.test", isActive: true });
    expect(admin.body.data.player).toHaveProperty("tglBergabung");
  });

  function siapkanUbahPosisi() {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.findUnique.mockImplementation(async () => ({
      id: 1, eventId: 1, playerId: 31, posisiUntukEvent: "MID", sudahBayar: false,
    }));
    fake.prisma.eventParticipant.update.mockImplementation(async ({ data }) => ({
      id: 1, eventId: 1, playerId: 31, sudahBayar: false, catatan: null, potUntukEvent: 3, hadir: null, ...data, player: pemain(31),
    }));
  }

  it("PUT participants/:id: eo gets no email / tglBergabung / isActive of the player", async () => {
    siapkanUbahPosisi();
    const res = await panggil(ID.eo, "put", "/api/events/1/participants/1", { posisiUntukEvent: "DEF" });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("pemain31@contoh.test");
    expect(res.body.data.player).toEqual(PLAYER_EO);
    // EO keeps what it sees in GET participants: payment (read-only) and pot.
    expect(res.body.data).toMatchObject({ posisiUntukEvent: "DEF", sudahBayar: false, potUntukEvent: 3 });
  });

  it("PUT participants/:id: admin still gets the full row", async () => {
    siapkanUbahPosisi();
    const res = await panggil(ID.admin, "put", "/api/events/1/participants/1", { posisiUntukEvent: "DEF" });
    expect(res.status).toBe(200);
    expect(res.body.data.player).toMatchObject({ email: "pemain31@contoh.test", isActive: true });
  });

  function siapkanJadikanPeserta() {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.daftarTungguEvent.findUnique.mockImplementation(async () => ({
      id: 7, eventId: 1, playerId: 31, posisi: "MID", didaftarkanOleh: "self",
    }));
    fake.prisma.eventParticipant.create.mockImplementation(async ({ data }) => ({ id: 9, ...data, player: pemain(31) }));
  }

  it("POST daftar-tunggu/:entriId/jadikan-peserta: eo gets no email of the player", async () => {
    siapkanJadikanPeserta();
    const res = await panggil(ID.eo, "post", "/api/events/1/daftar-tunggu/7/jadikan-peserta");
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain("pemain31@contoh.test");
    expect(res.body.data.player).toEqual(PLAYER_EO);
    expect(res.body.data).toMatchObject({ id: 9, playerId: 31, dariDaftarTunggu: true });
  });

  it("POST daftar-tunggu/:entriId/jadikan-peserta: admin still gets the full row", async () => {
    siapkanJadikanPeserta();
    const res = await panggil(ID.admin, "post", "/api/events/1/daftar-tunggu/7/jadikan-peserta");
    expect(res.status).toBe(201);
    expect(res.body.data.player).toMatchObject({ email: "pemain31@contoh.test", isActive: true });
  });

  it("POST registration (staff registering themselves): no email in the response", async () => {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.create.mockImplementation(async ({ data }) => ({ id: 11, ...data, player: pemain(21) }));
    const res = await panggil(ID.eo, "post", "/api/events/1/registration", { posisi: "MID" });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain("pemain21@contoh.test");
    expect(res.body.data.player).not.toHaveProperty("tglBergabung");
  });
});

// ---------------------------------------------------------------------------
// Pengurus: read-only reports over HTTP
// ---------------------------------------------------------------------------
describe("pengurus: laporan PO and keuangan over HTTP", () => {
  function isiPO() {
    db.merchandise = [{
      id: 1, nama: "Kaos Dummy", deskripsi: null, fotoUrl: null, jenis: "lainnya", harga: 100000, ukuran: ["S", "M"],
      batasPesan: new Date("2999-01-01T00:00:00Z"), aktif: true, dibuatOleh: 1,
      createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"),
    }];
    const dasar = {
      merchandiseId: 1, ukuran: "M", jumlah: 1, hargaSatuan: 100000, totalHarga: 100000, keterangan: null,
      nomorPunggung: null, namaSet: null, status: "dibayar", dibuatOleh: 2,
      statusDiubahPada: new Date("2026-12-12T00:00:00Z"), statusDiubahOleh: 10,
      createdAt: new Date("2026-12-10T00:00:00Z"), updatedAt: new Date("2026-12-10T00:00:00Z"),
    };
    db.pesanan = [
      { ...dasar, id: 1, playerId: 31, catatanAdmin: "CATATAN INTERNAL DUMMY" },
      { ...dasar, id: 2, playerId: 32, catatanAdmin: null },
    ];
  }

  it("GET pesanan and rekap: 200, no noHp, no internal columns (pengurus); eo gets noHp", async () => {
    isiPO();
    const daftar = await panggil(ID.pengurus, "get", "/api/merchandise/1/pesanan");
    const rekap = await panggil(ID.pengurus, "get", "/api/merchandise/1/rekap");
    expect([daftar.status, rekap.status]).toEqual([200, 200]);
    expect(daftar.body.data).toHaveLength(2);
    for (const p of daftar.body.data) {
      expect(Object.keys(p.pemain).sort()).toEqual(["id", "nama"]);
      for (const f of ["playerId", "catatanAdmin", "dibuatOleh", "statusDiubahPada", "statusDiubahOleh", "updatedAt"]) {
        expect(p, f).not.toHaveProperty(f);
      }
    }
    const teks = JSON.stringify([daftar.body, rekap.body]);
    for (const t of ["noHp", "080000000031", "080000000032", "CATATAN INTERNAL DUMMY", "member_dummy", "eo_dummy"]) {
      expect(teks).not.toContain(t);
    }
    const eo = await panggil(ID.eo, "get", "/api/merchandise/1/pesanan");
    expect(eo.body.data[0].pemain.noHp).toBe("080000000031");
  });

  function siapkanKeuangan(status = "completed") {
    fake.prisma.event.findUnique.mockImplementation(async () => ({
      id: 1, judul: "Event 1", status, jenis: "football", htm: 50000, htmGk: null, tglEvent: new Date("2026-12-20T00:00:00Z"),
    }));
    fake.prisma.event.findMany.mockImplementation(async ({ where } = {}) => {
      if (where && where.status === "draft") return [{ id: 5 }];
      if (where && where.id && where.id.in) return where.id.in.map((id) => ({ id, judul: `Event ${id}`, tglEvent: new Date("2026-12-20T00:00:00Z") }));
      return [];
    });
    fake.prisma.jurnal.findMany.mockImplementation(async () => [{
      id: 11, eventId: 1, jenis: "posting", tanggal: new Date("2026-12-20T00:00:00Z"), keterangan: "Posting dummy",
      membalikJurnalId: null, dibatalkanPada: null, dibuatPada: new Date("2026-12-20T01:00:00Z"), dibuatOleh: 11,
      baris: [], event: { id: 1, judul: "Event 1" },
    }]);
    fake.prisma.jurnal.count.mockImplementation(async () => 1);
    fake.prisma.jurnalBaris.findMany.mockImplementation(async () => [
      { akunId: 1, debit: 100000, kredit: 0, jurnal: { eventId: 1, tanggal: new Date("2026-12-20T00:00:00Z") } },
      { akunId: 2, debit: 0, kredit: 100000, jurnal: { eventId: 1, tanggal: new Date("2026-12-20T00:00:00Z") } },
      { akunId: 1, debit: 7000, kredit: 0, jurnal: { eventId: 5, tanggal: new Date("2026-12-20T00:00:00Z") } },
      { akunId: 2, debit: 0, kredit: 7000, jurnal: { eventId: 5, tanggal: new Date("2026-12-20T00:00:00Z") } },
    ]);
    fake.prisma.akunKeuangan.findMany.mockImplementation(async () => [
      { id: 1, kode: "1-100", nama: "Kas", tipe: "aset" },
      { id: 2, kode: "4-100", nama: "Pendapatan HTM", tipe: "pendapatan" },
    ]);
    fake.prisma.user.findMany.mockImplementation(async () => [{ id: 11, username: "keuangan_dummy" }]);
  }

  it("GET /api/events/1/keuangan, ringkasan, jurnal: 200 without usernames; no user lookup", async () => {
    siapkanKeuangan();
    const ev = await panggil(ID.pengurus, "get", "/api/events/1/keuangan");
    const rk = await panggil(ID.pengurus, "get", "/api/keuangan/ringkasan");
    const jr = await panggil(ID.pengurus, "get", "/api/keuangan/jurnal");
    expect([ev.status, rk.status, jr.status]).toEqual([200, 200, 200]);
    expect(ev.body.data.posting).toMatchObject({ jurnalId: 11, dipostingOleh: null });
    expect(jr.body.data.items[0].dibuatOleh).toBeNull();
    expect(rk.body.data.perEvent.map((e) => e.eventId)).toEqual([1]);
    expect(JSON.stringify([ev.body, rk.body, jr.body])).not.toContain("keuangan_dummy");
    expect(fake.prisma.user.findMany).not.toHaveBeenCalled();
  });

  it("the same reports for keuangan carry usernames and draft events (wiring of req.user)", async () => {
    siapkanKeuangan();
    const ev = await panggil(ID.keuangan, "get", "/api/events/1/keuangan");
    const rk = await panggil(ID.keuangan, "get", "/api/keuangan/ringkasan");
    expect(ev.body.data.posting.dipostingOleh).toEqual({ id: 11, username: "keuangan_dummy" });
    expect(rk.body.data.perEvent.map((e) => e.eventId).sort()).toEqual([1, 5]);
  });

  it("finance of a draft event: pengurus 404, keuangan 200", async () => {
    siapkanKeuangan("draft");
    expect((await panggil(ID.pengurus, "get", "/api/events/1/keuangan")).status).toBe(404);
    expect((await panggil(ID.keuangan, "get", "/api/events/1/keuangan")).status).toBe(200);
  });

  it("draft events: pengurus gets 404 on detail and the list query drops drafts; eo/keuangan see them", async () => {
    fake.prisma.event.findUnique.mockImplementation(async () => ({ ...EVENT_OPEN(), status: "draft", participants: [], assignments: [] }));
    for (const id of [ID.pengurus, ID.pengTanpa, ID.superadmin, ID.member]) {
      expect((await panggil(id, "get", "/api/events/1")).status, String(id)).toBe(404);
      expect((await panggil(id, "get", "/api/events/1/participants")).status, String(id)).toBe(404);
    }
    for (const id of [ID.eo, ID.keuangan]) {
      expect((await panggil(id, "get", "/api/events/1")).status, String(id)).toBe(200);
    }
    fake.prisma.event.findMany.mockClear();
    await panggil(ID.pengurus, "get", "/api/events");
    const where = JSON.stringify(fake.prisma.event.findMany.mock.calls[0][0].where);
    expect(where).toContain('"NOT":{"status":"draft"}');
    fake.prisma.event.findMany.mockClear();
    await panggil(ID.keuangan, "get", "/api/events");
    expect(JSON.stringify(fake.prisma.event.findMany.mock.calls[0][0].where || {})).not.toContain('"status":"draft"');
  });

  it("pengurus sees no noHp of other players in /api/players", async () => {
    fake.prisma.player.findMany.mockImplementation(async () => [pemain(31), pemain(32)]);
    const res = await panggil(ID.pengurus, "get", "/api/players");
    expect(res.status).toBe(200);
    const teks = JSON.stringify(res.body);
    expect(teks).not.toContain("080000000031");
    expect(teks).not.toContain("pemain31@contoh.test");
    const keu = await panggil(ID.keuangan, "get", "/api/players");
    expect(JSON.stringify(keu.body)).toContain("080000000031");
  });
});

// ---------------------------------------------------------------------------
// Role read from the DB on every request
// ---------------------------------------------------------------------------
describe("role changes apply to the next request (old token)", () => {
  const RUTE_KELOLA = ["get", "/api/events/1/attendance"];

  it("eo demoted to 'user' in the DB -> 403 on kelolaEvent with the same token", async () => {
    const token = tokenUntuk(ID.eo);
    const sebelum = await request(app).get(RUTE_KELOLA[1]).set("Authorization", `Bearer ${token}`);
    expect(sebelum.status).not.toBe(401);
    expect(sebelum.status).not.toBe(403);

    db.users.find((u) => u.id === ID.eo).role = "user";
    log.length = 0;
    const sesudah = await request(app).get(RUTE_KELOLA[1]).set("Authorization", `Bearer ${token}`);
    expect(sesudah.status).toBe(403);
    expect(sesudah.body).toEqual(PESAN_403);
    expect(panggilanSelainAuth()).toEqual([]);

    const me = await request(app).get("/api/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ role: "user", kapabilitas: [] });
    // Member reads still work.
    expect((await request(app).get("/api/events").set("Authorization", `Bearer ${token}`)).status).toBe(200);
  });

  it("eo moved to keuangan: kelolaEvent 403, ubahPembayaran reachable", async () => {
    const token = tokenUntuk(ID.eo);
    db.users.find((u) => u.id === ID.eo).role = "keuangan";
    const a = await request(app).get(RUTE_KELOLA[1]).set("Authorization", `Bearer ${token}`);
    const b = await request(app).put("/api/events/1/participants/1/pembayaran").set("Authorization", `Bearer ${token}`).send({ sudahBayar: true });
    expect(a.status).toBe(403);
    // Not 403: the fake has no event, so the service answers 404.
    expect(b.status).toBe(404);
  });

  it("a deactivated staff account -> 401 with the old token", async () => {
    const token = tokenUntuk(ID.keuangan);
    db.users.find((u) => u.id === ID.keuangan).isActive = false;
    expect((await request(app).get("/api/keuangan/ringkasan").set("Authorization", `Bearer ${token}`)).status).toBe(401);
  });

  it("unknown role 'superadmin' in the DB: member routes work, /api/me has no capability", async () => {
    const me = await panggil(ID.superadmin, "get", "/api/me");
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ role: "superadmin", kapabilitas: [] });
    expect((await panggil(ID.superadmin, "get", "/api/events")).status).toBe(200);
  });

  it("unknown role gets no noHp of other players (like a member)", async () => {
    fake.prisma.player.findMany.mockImplementation(async () => [pemain(31)]);
    const res = await panggil(ID.superadmin, "get", "/api/players");
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("080000000031");
  });
});

// ---------------------------------------------------------------------------
// Staff are members too
// ---------------------------------------------------------------------------
describe("staff as members: own registration and profile", () => {
  function siapkanPendaftaran() {
    fake.prisma.event.findUnique.mockImplementation(async () => EVENT_OPEN());
    fake.prisma.eventParticipant.create.mockImplementation(async ({ data }) => ({
      id: 50, ...data, createdAt: new Date(), player: pemain(data.playerId),
    }));
  }

  it.each([
    ["eo", 21],
    ["keuangan", 22],
    ["pengurus", 23],
  ])("%s with playerId %s registers self (201, 'self', body playerId ignored)", async (role, playerId) => {
    siapkanPendaftaran();
    const res = await panggil(ID[role], "post", "/api/events/1/registration", { posisi: "MID", playerId: 31 });
    expect(res.status).toBe(201);
    expect(fake.prisma.eventParticipant.create.mock.calls[0][0].data).toMatchObject({
      eventId: 1,
      playerId,
      posisiUntukEvent: "MID",
      didaftarkanOleh: "self",
    });
  });

  it("pengurus' own registration response has no payment or internal fields", async () => {
    siapkanPendaftaran();
    const res = await panggil(ID.pengurus, "post", "/api/events/1/registration", { posisi: "MID" });
    expect(res.status).toBe(201);
    for (const f of ["sudahBayar", "catatan", "potUntukEvent", "hadirDitandaiOleh"]) {
      expect(res.body.data, f).not.toHaveProperty(f);
    }
  });

  it.each([
    ["eoTanpa"],
    ["keuTanpa"],
    ["pengTanpa"],
  ])("staff without a player (%s): registration 400 NOT_LINKED, nothing written", async (k) => {
    siapkanPendaftaran();
    const res = await panggil(ID[k], "post", "/api/events/1/registration", { posisi: "MID" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Your account is not linked to a player." });
    expect(fake.prisma.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("staff without a player: /api/me/profile -> { data: null, belumAdaPemain: true } like an admin without a player", async () => {
    for (const k of ["eoTanpa", "keuTanpa", "pengTanpa", "admin"]) {
      const res = await panggil(ID[k], "get", "/api/me/profile");
      expect(res.status, k).toBe(200);
      expect(res.body, k).toEqual({ data: null, belumAdaPemain: true });
    }
    expect(fake.prisma.player.findUnique).not.toHaveBeenCalled();
  });

  it("staff with a player: /api/me/profile reads only the own player (own noHp)", async () => {
    fake.prisma.player.findUnique.mockImplementation(async ({ where }) => ({ ...pemain(where.id), participants: [] }));
    const res = await panggil(ID.pengurus, "get", "/api/me/profile");
    expect(res.status).toBe(200);
    expect(fake.prisma.player.findUnique.mock.calls[0][0].where).toEqual({ id: 23 });
    expect(res.body.data).toMatchObject({ id: 23, noHp: "080000000023" });
  });

  it("staff without a player: own PO order 400, not someone else's player", async () => {
    isiBarangAktif();
    const res = await panggil(ID.eoTanpa, "post", "/api/merchandise/1/pesanan", { ukuran: "M", jumlah: 1 });
    expect(res.status).toBe(400);
    expect(db.pesanan).toHaveLength(0);
  });

  it("staff with a player orders for themself (playerId from the account)", async () => {
    isiBarangAktif();
    const res = await panggil(ID.keuangan, "post", "/api/merchandise/1/pesanan", { ukuran: "M", jumlah: 1, playerId: 31 });
    expect(res.status).toBe(201);
    expect(db.pesanan).toHaveLength(1);
    expect(db.pesanan[0].playerId).toBe(22);
  });

  function isiBarangAktif() {
    db.merchandise = [{
      id: 1, nama: "Kaos Dummy", deskripsi: null, fotoUrl: null, jenis: "lainnya", harga: 100000, ukuran: ["M"],
      batasPesan: new Date("2999-01-01T00:00:00Z"), aktif: true, dibuatOleh: 1,
      createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"),
    }];
  }
});

// ---------------------------------------------------------------------------
// Staff accounts and user management
// ---------------------------------------------------------------------------
describe("staff accounts: random reset and /api/users", () => {
  it.each([["eo"], ["keuangan"], ["pengurus"], ["eoTanpa"]])(
    "admin random reset of a %s account -> 409, nothing written",
    async (k) => {
      const res = await panggil(ID.admin, "post", `/api/users/${ID[k]}/reset-password`, { acak: true });
      expect(res.status).toBe(409);
      expect(res.body).not.toHaveProperty("data");
      expect(fake.prisma.user.updateMany).not.toHaveBeenCalled();
      expect(fake.prisma.user.update).not.toHaveBeenCalled();
      expect(panggilanTulis()).toEqual([]);
    },
  );

  it("random reset of a member still passes the role check (contrast)", async () => {
    fake.prisma.user.updateMany.mockImplementation(async () => ({ count: 1 }));
    const res = await panggil(ID.admin, "post", `/api/users/${ID.member}/reset-password`, { acak: true });
    expect(res.status).toBe(200);
    expect(res.body.data.passwordSementara).toMatch(/^\d{6}$/);
    expect(fake.prisma.user.updateMany.mock.calls[0][0].where).toEqual({ id: ID.member, role: "user" });
  });

  it("staff cannot list, create, change or reset users (403) and cannot reset themselves either", async () => {
    for (const k of ["eo", "keuangan", "pengurus", "superadmin"]) {
      const res = await Promise.all([
        panggil(ID[k], "get", "/api/users"),
        panggil(ID[k], "patch", `/api/users/${ID[k]}`, { role: "admin" }),
        panggil(ID[k], "post", `/api/users/${ID[k]}/reset-password`, { acak: true }),
        panggil(ID[k], "post", "/api/users", { username: "x_dummy", password: "password-dummy-1", role: "admin" }),
      ]);
      expect(res.map((r) => r.status), k).toEqual([403, 403, 403, 403]);
    }
    expect(panggilanTulis()).toEqual([]);
    expect(db.users.find((u) => u.id === ID.eo).role).toBe("eo");
  });
});

// ---------------------------------------------------------------------------
// Reviewer T7 fixes over HTTP
// ---------------------------------------------------------------------------
describe("T7: generic drawing without saving (POST /api/randomize { config })", () => {
  const KONFIG = () => ({
    jumlah_tim: 2,
    clr: ["red", "black"],
    gk: ["Kiper A", "Kiper B"],
    pots: [
      { name: "Pot 1", players: { "#DEF": ["Bek 01", "Bek 02"], "#MID": ["Gelandang 01", "Gelandang 02"] } },
      { name: "Pot 2", players: { "#FW": ["Penyerang 01", "Penyerang 02"] } },
    ],
  });

  it("eo: config in the body -> 200 teams from that config, config table never read or written", async () => {
    const res = await panggil(ID.eo, "post", "/api/randomize", { config: KONFIG() });
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    const semua = res.body.flatMap((t) => Object.values(t.players).flat()).sort();
    expect(semua).toEqual(
      ["Bek 01", "Bek 02", "Gelandang 01", "Gelandang 02", "Penyerang 01", "Penyerang 02", "Kiper A", "Kiper B", "red", "black"].sort(),
    );
    expect(panggilanSelainAuth().filter((op) => op.startsWith("config."))).toEqual([]);
    expect(panggilanTulis()).toEqual([]);
  });

  it("admin may use the same body; nothing is saved either", async () => {
    const res = await panggil(ID.admin, "post", "/api/randomize", { config: KONFIG() });
    expect(res.status).toBe(200);
    expect(panggilanTulis()).toEqual([]);
  });

  it("eo: without config in the body the stored config is used (old behaviour)", async () => {
    fake.prisma.config.findUnique.mockImplementation(async () => ({ key: "main", value: JSON.stringify(KONFIG()) }));
    const res = await panggil(ID.eo, "post", "/api/randomize", {});
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(fake.prisma.config.findUnique).toHaveBeenCalledTimes(1);
    expect(panggilanTulis()).toEqual([]);
  });

  it.each([
    ["config not an object", { config: [1] }],
    ["config null", { config: null }],
    ["unknown key", { config: { ...KONFIG(), users: [] } }],
    ["jumlah_tim string", { config: { ...KONFIG(), jumlah_tim: "2" } }],
    ["jumlah_tim 0", { config: { ...KONFIG(), jumlah_tim: 0 } }],
    ["jumlah_tim 21", { config: { ...KONFIG(), jumlah_tim: 21 } }],
    ["jumlah_tim 1.5", { config: { ...KONFIG(), jumlah_tim: 1.5 } }],
    ["clr missing", { config: { ...KONFIG(), clr: undefined } }],
    ["clr longer than jumlah_tim", { config: { ...KONFIG(), clr: ["red", "black", "white"] } }],
    ["gk item not a string", { config: { ...KONFIG(), gk: ["Kiper A", 7] } }],
    ["gk item too long", { config: { ...KONFIG(), gk: ["x".repeat(101)] } }],
    ["pots empty", { config: { ...KONFIG(), pots: [] } }],
    ["pots too many", { config: { ...KONFIG(), pots: Array.from({ length: 21 }, () => ({ name: "P", players: {} })) } }],
    ["pot without name", { config: { ...KONFIG(), pots: [{ players: {} }] } }],
    ["pot extra key", { config: { ...KONFIG(), pots: [{ name: "P", players: {}, x: 1 }] } }],
    ["players array", { config: { ...KONFIG(), pots: [{ name: "P", players: [] }] } }],
    ["unknown position", { config: { ...KONFIG(), pots: [{ name: "P", players: { "#ST": ["A"] } }] } }],
    ["__proto__ position", { config: { ...KONFIG(), pots: [JSON.parse('{"name":"P","players":{"__proto__":["A"]}}')] } }],
    ["position list too long", { config: { ...KONFIG(), pots: [{ name: "P", players: { "#MID": ["A", "B", "C"] } }] } }],
    ["position item object", { config: { ...KONFIG(), pots: [{ name: "P", players: { "#MID": [{ nama: "A" }] } }] } }],
  ])("eo: %s -> 400 { error }, no DB call besides auth", async (_label, body) => {
    const res = await panggil(ID.eo, "post", "/api/randomize", body);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body)).toEqual(["error"]);
    expect(typeof res.body.error).toBe("string");
    expect(panggilanSelainAuth()).toEqual([]);
  });

  it("body that is not an object (JSON array) -> 400", async () => {
    const res = await panggil(ID.eo, "post", "/api/randomize", [1, 2]);
    expect(res.status).toBe(400);
    expect(panggilanSelainAuth()).toEqual([]);
  });

  it("eo: POST /api/config stays 403 (saving is admin-only), nothing written", async () => {
    const res = await panggil(ID.eo, "post", "/api/config", KONFIG());
    expect(res.status).toBe(403);
    expect(res.body).toEqual(PESAN_403);
    expect(panggilanTulis()).toEqual([]);
  });

  it("keuangan and pengurus still get 403 on POST /api/randomize, even with a valid config", async () => {
    for (const k of ["keuangan", "pengurus", "member"]) {
      const res = await panggil(ID[k], "post", "/api/randomize", { config: KONFIG() });
      expect(res.status, k).toBe(403);
    }
  });
});

describe("T7: promotion of an account with a temporary password", () => {
  it("admin PATCH role user -> eo while the 6-digit password is valid: 409, nothing written", async () => {
    db.users.find((u) => u.id === ID.member).passwordSementaraSampai = new Date(Date.now() + 24 * 3600 * 1000);
    const res = await panggil(ID.admin, "patch", `/api/users/${ID.member}`, { role: "eo" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/reset password manual dulu/i);
    expect(panggilanTulis()).toEqual([]);
  });
});

// The route now wraps the body with forViewer like PUT .../pesanan/:id
// (defense in depth; the body itself only carries a count).
describe("T7: bulk order status response goes through forViewer", () => {
  it("eo: POST .../pesanan/status on an inactive item -> 200 { data: { diubah } }", async () => {
    db.merchandise = [{
      id: 1, nama: "Kaos Dummy", deskripsi: null, fotoUrl: null, jenis: "lainnya", harga: 100000, ukuran: ["M"],
      batasPesan: new Date("2999-01-01T00:00:00Z"), aktif: false, dibuatOleh: 1,
      createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"),
    }];
    db.pesanan = [{
      id: 1, merchandiseId: 1, playerId: 31, ukuran: "M", jumlah: 1, hargaSatuan: 100000, totalHarga: 100000,
      keterangan: null, nomorPunggung: null, namaSet: null, status: "dipesan", catatanAdmin: null, dibuatOleh: 2,
      statusDiubahPada: null, statusDiubahOleh: null,
      createdAt: new Date("2026-12-10T00:00:00Z"), updatedAt: new Date("2026-12-10T00:00:00Z"),
    }];
    const res = await panggil(ID.eo, "post", "/api/merchandise/1/pesanan/status", { pesananIds: [1], dari: "dipesan", ke: "dibayar" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { diubah: 1 } });
    expect(db.pesanan[0].status).toBe("dibayar");
  });
});

describe("T7: PO reports of an inactive item", () => {
  it("pengurus 404 { error } on pesanan and rekap of an inactive item; eo 200", async () => {
    db.merchandise = [{
      id: 1, nama: "Kaos Dummy", deskripsi: null, fotoUrl: null, jenis: "lainnya", harga: 100000, ukuran: ["M"],
      batasPesan: new Date("2999-01-01T00:00:00Z"), aktif: false, dibuatOleh: 1,
      createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"),
    }];
    for (const path of ["/api/merchandise/1/pesanan", "/api/merchandise/1/rekap"]) {
      const peng = await panggil(ID.pengurus, "get", path);
      expect(peng.status, path).toBe(404);
      expect(Object.keys(peng.body)).toEqual(["error"]);
      expect((await panggil(ID.eo, "get", path)).status, path).toBe(200);
    }
  });
});
