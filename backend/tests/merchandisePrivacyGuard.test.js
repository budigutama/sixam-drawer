// Guard for merchandise privacy (plan docs/rencana/2026-12-14-preorder-merchandise.md,
// "Privasi dan keamanan").
//
// Both merchandise tables use WHITE lists (explicit selects + responses built
// field by field). This test reads every scalar column of Merchandise and
// PesananMerchandise from the Prisma DMMF and fails for any column that is not
// classified as member-visible or admin-only, so adding a column forces a
// decision. It also checks that member responses never carry admin-only
// columns, other players' data, or noHp. All data is dummy.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const { Prisma } = require("@prisma/client");
const { buatFakePrisma, pasangDiRequireCache } = require("./helpers/fakePrismaMerchandise.js");

const fake = buatFakePrisma(vi);
pasangDiRequireCache(require, fake.prisma);

const merchSvc = require("../services/merchandiseService.js");
const pesananSvc = require("../services/pesananMerchandiseService.js");
const fotoSvc = require("../services/fotoMerchandiseService.js");
const { db } = fake;

const scalarFields = (model) =>
  Prisma.dmmf.datamodel.models
    .find((m) => m.name === model)
    .fields.filter((f) => f.kind === "scalar")
    .map((f) => f.name);

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------
// Merchandise: what a member may receive. `aktif` is selected for members only
// to compute `dibuka` (and members only ever see aktif items), never sent.
const MERCH_MEMBER_VISIBLE = Object.freeze(["id", "nama", "deskripsi", "fotoUrl", "harga", "ukuran", "batasPesan", "jenis"]);
const MERCH_ADMIN_ONLY = Object.freeze(["aktif", "dibuatOleh", "createdAt", "updatedAt"]);
const MERCH_MEMBER_SELECT_COMPUTE_ONLY = Object.freeze(["aktif"]);
// Computed response keys (not columns): dibuka, fotoVersi (= foto.versi).
const MERCH_MEMBER_COMPUTED = Object.freeze(["dibuka", "fotoVersi"]);

// FotoMerchandise (rencana 2026-12-21): only GET /api/merchandise/:id/foto
// sends anything from this table: the bytes (data) with tipe as Content-Type
// and versi as ETag. The rest is never sent (merchandiseId is the URL id).
const FOTO_DIKIRIM = Object.freeze(["tipe", "data", "versi"]);
const FOTO_TIDAK_DIKIRIM = Object.freeze(["merchandiseId", "ukuranByte", "diunggahOleh", "diunggahPada"]);

// Jersey fields: visible to the member who placed the order (and admin).
const PESANAN_JERSEY = ["nomorPunggung", "namaSet"];

const PESANAN_MEMBER_VISIBLE = pesananSvc.KOLOM_PESANAN_MEMBER;
const PESANAN_ADMIN_ONLY = pesananSvc.KOLOM_PESANAN_ADMIN_SAJA;
// The plan names these as admin only; they must stay in the admin list.
const PESANAN_WAJIB_ADMIN = ["catatanAdmin", "dibuatOleh", "statusDiubahOleh"];

function cekKlasifikasi(model, member, admin) {
  const kolom = scalarFields(model);
  it(`${model}: every scalar column is classified`, () => {
    expect(kolom.filter((f) => !member.includes(f) && !admin.includes(f))).toEqual([]);
  });
  it(`${model}: no column is in both lists`, () => {
    expect(member.filter((f) => admin.includes(f))).toEqual([]);
  });
  it(`${model}: the lists only name real columns`, () => {
    for (const f of [...member, ...admin]) expect(kolom).toContain(f);
  });
}

describe("classification from the Prisma DMMF", () => {
  cekKlasifikasi("Merchandise", MERCH_MEMBER_VISIBLE, MERCH_ADMIN_ONLY);
  cekKlasifikasi("PesananMerchandise", PESANAN_MEMBER_VISIBLE, PESANAN_ADMIN_ONLY);
  cekKlasifikasi("FotoMerchandise", FOTO_DIKIRIM, FOTO_TIDAK_DIKIRIM);

  it("jersey order fields are visible to the ordering member, not admin only", () => {
    for (const f of PESANAN_JERSEY) {
      expect(PESANAN_ADMIN_ONLY).not.toContain(f);
      expect(PESANAN_MEMBER_VISIBLE).toContain(f);
    }
  });

  it("plan admin-only order columns are admin only", () => {
    for (const f of PESANAN_WAJIB_ADMIN) {
      expect(PESANAN_ADMIN_ONLY).toContain(f);
      expect(PESANAN_MEMBER_VISIBLE).not.toContain(f);
    }
    expect(MERCH_ADMIN_ONLY).toContain("dibuatOleh");
  });
});

// ---------------------------------------------------------------------------
// White-list selects
// ---------------------------------------------------------------------------
describe("white-list selects", () => {
  it("Merchandise SELECT_MEMBER: member-visible columns (+ aktif for dibuka, foto.versi) only", () => {
    for (const k of Object.keys(merchSvc.SELECT_MEMBER)) {
      if (k === "foto") continue;
      expect([...MERCH_MEMBER_VISIBLE, ...MERCH_MEMBER_SELECT_COMPUTE_ONLY]).toContain(k);
    }
    expect(merchSvc.SELECT_MEMBER).not.toHaveProperty("dibuatOleh");
  });

  it("catalog selects read only foto.versi, never the image bytes", () => {
    expect(merchSvc.SELECT_MEMBER.foto).toEqual({ select: { versi: true } });
    expect(merchSvc.SELECT_ADMIN.foto).toEqual({ select: { versi: true } });
    expect(JSON.stringify(merchSvc.SELECT_ADMIN)).not.toContain("data");
  });

  it("source: only fotoMerchandiseService reads foto data, and only in ambilFoto", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const dir = path.join(__dirname, "..", "services");
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      if (f === "fotoMerchandiseService.js") continue;
      expect(src, f).not.toMatch(/fotoMerchandise\s*\.\s*find/);
    }
    const src = fs.readFileSync(path.join(dir, "fotoMerchandiseService.js"), "utf8");
    expect(src.match(/data: true/g)).toHaveLength(1);
    const start = src.indexOf("async function ambilFoto(");
    expect(src.indexOf("data: true")).toBeGreaterThan(start);
  });

  it("PesananMerchandise member select: member columns + merchandise {id,nama,fotoUrl,batasPesan}, no player", () => {
    const sel = pesananSvc.SELECT_PESANAN_MEMBER;
    const skalar = Object.keys(sel).filter((k) => k !== "merchandise");
    expect(skalar.sort()).toEqual([...PESANAN_MEMBER_VISIBLE].sort());
    expect(Object.keys(sel.merchandise.select).sort()).toEqual(["batasPesan", "fotoUrl", "id", "nama"]);
    expect(sel).not.toHaveProperty("player");
  });

  it("PesananMerchandise admin select: player limited to {id, nama, noHp}", () => {
    expect(pesananSvc.SELECT_PESANAN_ADMIN.player).toEqual({ select: { id: true, nama: true, noHp: true } });
  });
});

// ---------------------------------------------------------------------------
// Builders: a full row (every column + relations) filtered per role
// ---------------------------------------------------------------------------
describe("response builders", () => {
  const NOW = new Date("2026-12-15T03:00:00Z");

  it("Merchandise member item has member-visible keys (+ dibuka) only", () => {
    const row = Object.fromEntries(scalarFields("Merchandise").map((f) => [f, `nilai-${f}`]));
    row.aktif = true;
    row.ukuran = ["M"];
    row.batasPesan = new Date("2999-01-01T00:00:00Z");
    row.foto = { versi: "0123456789abcdef", data: "BYTES-RAHASIA", diunggahOleh: 1 };
    const out = merchSvc.susunItem(row, { id: 2, role: "user" }, NOW);
    expect(out.fotoVersi).toBe("0123456789abcdef");
    expect(JSON.stringify(out)).not.toContain("BYTES-RAHASIA");
    for (const f of MERCH_ADMIN_ONLY) expect(out).not.toHaveProperty(f);
    for (const k of Object.keys(out)) expect([...MERCH_MEMBER_VISIBLE, ...MERCH_MEMBER_COMPUTED]).toContain(k);
  });

  it("PesananMerchandise member view drops admin columns, player and noHp", () => {
    const row = Object.fromEntries(scalarFields("PesananMerchandise").map((f) => [f, `nilai-${f}`]));
    row.status = "dipesan";
    row.player = { id: 7, nama: "Pemain Dummy", noHp: "080000000007" };
    row.merchandise = {
      id: 1,
      nama: "Kaos Dummy",
      fotoUrl: null,
      batasPesan: new Date("2999-01-01T00:00:00Z"),
      dibuatOleh: 1,
      aktif: false,
    };
    const out = pesananSvc.susunPesananMember(row, NOW);
    expect(Object.keys(out).sort()).toEqual([...pesananSvc.FIELD_PESANAN_MEMBER].sort());
    for (const f of PESANAN_ADMIN_ONLY) expect(out).not.toHaveProperty(f);
    expect(Object.keys(out.merchandise).sort()).toEqual(["fotoUrl", "id", "nama"]);
    const teks = JSON.stringify(out);
    expect(teks).not.toContain("noHp");
    expect(teks).not.toContain("080000000007");
  });
});

// ---------------------------------------------------------------------------
// HTTP: member responses (routes 1, 2, 6, 7, 8)
// ---------------------------------------------------------------------------
describe("member HTTP responses", () => {
  const SECRET = "dummy-jwt-secret-for-merch-privacy";
  const USERS = [
    { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
    { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: 7, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
    { id: 3, username: "pengurus_dummy", role: "pengurus", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
    { id: 4, username: "eo_dummy", role: "eo", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false },
  ];
  let app;
  let savedSecret;
  const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
  const asMember = (r) => r.set("Authorization", `Bearer ${token(USERS[1])}`);

  const TERLARANG = [
    "catatanAdmin",
    "dibuatOleh",
    "statusDiubahOleh",
    "statusDiubahPada",
    "playerId",
    "noHp",
    "080000000007",
    "080000000008",
    "RAHASIA ADMIN",
    "PUNYA ORANG LAIN",
  ];
  const cekBersih = (body) => {
    const teks = JSON.stringify(body);
    for (const t of TERLARANG) expect(teks, `response contains ${t}`).not.toContain(t);
  };

  beforeAll(() => {
    savedSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = SECRET;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    app = require("../server.js");
  });

  afterAll(() => {
    if (savedSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = savedSecret;
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    fake.reset();
    db.users = USERS;
    db.players = [
      { id: 7, nama: "Pemain Tujuh", noHp: "080000000007", isActive: true },
      { id: 8, nama: "Pemain Delapan", noHp: "080000000008", isActive: true },
    ];
    db.merchandise = [
      {
        id: 1,
        nama: "Kaos Dummy",
        deskripsi: null,
        fotoUrl: null,
        harga: 100000,
        ukuran: ["S", "M"],
        batasPesan: new Date("2999-01-01T00:00:00Z"),
        aktif: true,
        dibuatOleh: 1,
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      },
    ];
    const dasar = {
      merchandiseId: 1,
      ukuran: "M",
      jumlah: 1,
      hargaSatuan: 100000,
      totalHarga: 100000,
      status: "dipesan",
      dibuatOleh: 2,
      statusDiubahPada: new Date("2026-12-12T00:00:00Z"),
      statusDiubahOleh: 1,
      createdAt: new Date("2026-12-10T00:00:00Z"),
      updatedAt: new Date("2026-12-10T00:00:00Z"),
    };
    db.pesanan = [
      { ...dasar, id: 1, playerId: 7, keterangan: null, catatanAdmin: "RAHASIA ADMIN" },
      { ...dasar, id: 2, playerId: 8, keterangan: "PUNYA ORANG LAIN", catatanAdmin: "RAHASIA ADMIN" },
    ];
    db.nextPesananId = 3;
  });

  it("katalog list and detail", async () => {
    const list = await asMember(request(app).get("/api/merchandise"));
    expect(list.status).toBe(200);
    cekBersih(list.body);
    const detail = await asMember(request(app).get("/api/merchandise/1"));
    expect(detail.status).toBe(200);
    cekBersih(detail.body);
    expect(JSON.stringify(list.body)).not.toContain("jumlahPesananAktif");
  });

  it("create, own list and cancel", async () => {
    const dibuat = await asMember(request(app).post("/api/merchandise/1/pesanan").send({ ukuran: "S", jumlah: 1 }));
    expect(dibuat.status).toBe(201);
    cekBersih(dibuat.body);

    const saya = await asMember(request(app).get("/api/me/pesanan-merchandise"));
    expect(saya.status).toBe(200);
    expect(saya.body.data.map((p) => p.id).sort()).toEqual([1, 3]);
    cekBersih(saya.body);

    const batal = await asMember(request(app).post("/api/me/pesanan-merchandise/1/batal"));
    expect(batal.status).toBe(200);
    cekBersih(batal.body);
  });

  // PO report (rencana 2026-12-27, T3): pengurus has lihatLaporanPO but not
  // lihatNoHp / kelolaMerchandise, so routes 9 and 12 must drop noHp and the
  // internal order columns. Checks that server.js passes req.user through.
  it("pengurus PO report (list + rekap): no noHp, no internal order columns", async () => {
    const asPengurus = (r) => r.set("Authorization", `Bearer ${token(USERS[2])}`);
    const list = await asPengurus(request(app).get("/api/merchandise/1/pesanan"));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    const rekap = await asPengurus(request(app).get("/api/merchandise/1/rekap"));
    expect(rekap.status).toBe(200);
    expect(rekap.body.data.daftarPemesan).toHaveLength(2);
    for (const body of [list.body, rekap.body]) {
      const teks = JSON.stringify(body);
      for (const t of ["noHp", "080000000007", "080000000008", "RAHASIA ADMIN", "catatanAdmin", "statusDiubahOleh", "dibuatOleh"]) {
        expect(teks, `response contains ${t}`).not.toContain(t);
      }
    }
  });

  it("eo PO report keeps noHp and internal order columns", async () => {
    const asEo = (r) => r.set("Authorization", `Bearer ${token(USERS[3])}`);
    const list = await asEo(request(app).get("/api/merchandise/1/pesanan"));
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).toContain("080000000007");
    expect(list.body.data[0]).toHaveProperty("catatanAdmin");
    const rekap = await asEo(request(app).get("/api/merchandise/1/rekap"));
    expect(JSON.stringify(rekap.body)).toContain("080000000008");
  });

  it("someone else's order cannot be probed: 404 with the same body as a missing id", async () => {
    const lain = await asMember(request(app).post("/api/me/pesanan-merchandise/2/batal"));
    const tidakAda = await asMember(request(app).post("/api/me/pesanan-merchandise/999/batal"));
    expect(lain.status).toBe(404);
    expect(lain.body).toEqual(tidakAda.body);
    cekBersih(lain.body);
  });
});
