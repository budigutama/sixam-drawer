/**
 * T3 (rencana docs/rencana/2026-12-18-drawing-tim-dan-dashboard.md).
 *
 * Frontend tidak punya runner tes, jadi modul frontend yang murni diuji dari sini:
 * - Bagian 1: frontend/src/penyimpananDrawing.js diimpor langsung (ESM) dengan
 *   `window` tiruan (vi.stubGlobal); tidak ada React/DOM.
 * - Bagian 2: homeFor dan clearSession dari frontend/src/api.js (api.js hanya memasang
 *   listener `storage` bila `window` ada, jadi aman diimpor di Node).
 * - Bagian 3: pemeriksaan statis teks App.jsx, BerandaPage.jsx, NavigasiBawah.jsx dan
 *   file baru (akses admin-only, redirect /results, tanpa fetch langsung).
 * Data dummy saja ("Pemain 1", ...).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  HASIL_DRAWING_KEY,
  bacaHasilDrawing,
  hapusHasilDrawing,
  hasilDrawingValid,
  simpanHasilDrawing,
} from "../../frontend/src/penyimpananDrawing.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

// sessionStorage tiruan berbasis Map.
function buatStorage({ lemparSaat = null } = {}) {
  const map = new Map();
  const log = { set: 0, remove: 0 };
  return {
    map,
    log,
    getItem(k) {
      if (lemparSaat === "get") throw new Error("SecurityError");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (lemparSaat === "set") throw new Error("QuotaExceededError");
      log.set += 1;
      map.set(k, String(v));
    },
    removeItem(k) {
      if (lemparSaat === "remove") throw new Error("SecurityError");
      log.remove += 1;
      map.delete(k);
    },
  };
}

const timContoh = () => [
  {
    teamId: 1,
    players: { "#CLR": ["Merah"], "#GK": ["Pemain 1"], "#DEF": ["Pemain 2"], "#MID": [], "#FW": ["Pemain 3"] },
  },
  {
    teamId: 2,
    players: { "#CLR": ["Hitam"], "#GK": ["Pemain 4"], "#DEF": ["Pemain 5"], "#MID": [], "#FW": ["Pemain 6"] },
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

// ===========================================================================
// Bagian 1: penyimpananDrawing.js
// ===========================================================================
describe("penyimpananDrawing: hasilDrawingValid", () => {
  it("menerima hasil /randomize generik", () => {
    expect(hasilDrawingValid(timContoh())).toBe(true);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["objek, bukan array", { teamId: 1 }],
    ["array kosong", []],
    ["elemen null", [null]],
    ["elemen string", ["Pemain 1"]],
    ["players tidak ada", [{ teamId: 1 }]],
    ["players array", [{ teamId: 1, players: [["Pemain 1"]] }]],
    ["tanpa #CLR", [{ teamId: 1, players: { "#GK": ["Pemain 1"] } }]],
    ["nilai posisi bukan array", [{ teamId: 1, players: { "#CLR": ["Merah"], "#GK": "Pemain 1" } }]],
    // Format tim per event (/events/:id/tim) berbeda dan harus ditolak.
    ["format tim per event", [{ teamId: 1, teamColor: "Merah", players: { GK: [], DEF: [], MID: [], FW: [] } }]],
  ])("menolak %s", (_label, nilai) => {
    expect(hasilDrawingValid(nilai)).toBe(false);
  });

  it("satu tim rusak di antara tim valid membuat seluruh hasil ditolak", () => {
    const tim = timContoh();
    tim.push({ teamId: 3, players: { "#GK": [] } });
    expect(hasilDrawingValid(tim)).toBe(false);
  });
});

describe("penyimpananDrawing: simpan/baca/hapus dengan sessionStorage tiruan", () => {
  let store;
  beforeEach(() => {
    store = buatStorage();
    vi.stubGlobal("window", { sessionStorage: store });
  });

  it("simpan lalu baca mengembalikan data yang sama (round-trip JSON)", () => {
    simpanHasilDrawing(timContoh());
    expect(store.map.has(HASIL_DRAWING_KEY)).toBe(true);
    expect(JSON.parse(store.map.get(HASIL_DRAWING_KEY))).toEqual(timContoh());
    expect(bacaHasilDrawing()).toEqual(timContoh());
  });

  it("kunci yang dipakai adalah 'drawingTimHasil'", () => {
    expect(HASIL_DRAWING_KEY).toBe("drawingTimHasil");
  });

  it("baca tanpa data -> null", () => {
    expect(bacaHasilDrawing()).toBeNull();
  });

  it("baca string kosong -> null", () => {
    store.map.set(HASIL_DRAWING_KEY, "");
    expect(bacaHasilDrawing()).toBeNull();
  });

  it.each(["{rusak", "undefined", "[1,2", "\u0000"])("JSON rusak (%j) -> null, tidak melempar", (raw) => {
    store.map.set(HASIL_DRAWING_KEY, raw);
    expect(() => bacaHasilDrawing()).not.toThrow();
    expect(bacaHasilDrawing()).toBeNull();
  });

  it.each([
    ["null", "null"],
    ["angka", "42"],
    ["objek", '{"teamId":1}'],
    ["array kosong", "[]"],
    ["format tim per event", JSON.stringify([{ teamId: 1, players: { GK: [] } }])],
  ])("JSON valid tetapi bentuk tidak dikenal (%s) -> null", (_l, raw) => {
    store.map.set(HASIL_DRAWING_KEY, raw);
    expect(bacaHasilDrawing()).toBeNull();
  });

  it.each([
    ["null", null],
    ["array kosong", []],
    ["bentuk salah", [{ teamId: 1 }]],
  ])("simpan nilai tidak valid (%s) menghapus hasil lama, tidak menulis", (_l, nilai) => {
    simpanHasilDrawing(timContoh());
    const setSebelum = store.log.set;
    simpanHasilDrawing(nilai);
    expect(store.map.has(HASIL_DRAWING_KEY)).toBe(false);
    expect(store.log.set).toBe(setSebelum);
    expect(bacaHasilDrawing()).toBeNull();
  });

  it("hapus menghilangkan hasil; hapus saat kosong tidak melempar", () => {
    simpanHasilDrawing(timContoh());
    hapusHasilDrawing();
    expect(store.map.has(HASIL_DRAWING_KEY)).toBe(false);
    expect(() => hapusHasilDrawing()).not.toThrow();
  });

  it("hapus tidak menyentuh kunci lain (mis. token sesi)", () => {
    store.map.set("authToken", "token-dummy");
    simpanHasilDrawing(timContoh());
    hapusHasilDrawing();
    expect(store.map.get("authToken")).toBe("token-dummy");
  });
});

describe("penyimpananDrawing: sessionStorage tidak tersedia atau melempar", () => {
  it("tanpa `window` sama sekali (Node): semua fungsi aman", () => {
    vi.stubGlobal("window", undefined);
    expect(bacaHasilDrawing()).toBeNull();
    expect(() => simpanHasilDrawing(timContoh())).not.toThrow();
    expect(() => hapusHasilDrawing()).not.toThrow();
  });

  it("window.sessionStorage null: semua fungsi aman", () => {
    vi.stubGlobal("window", { sessionStorage: null });
    expect(bacaHasilDrawing()).toBeNull();
    expect(() => simpanHasilDrawing(timContoh())).not.toThrow();
    expect(() => hapusHasilDrawing()).not.toThrow();
  });

  it("akses window.sessionStorage melempar (mode privat/diblokir): semua fungsi aman", () => {
    const w = {};
    Object.defineProperty(w, "sessionStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
    vi.stubGlobal("window", w);
    expect(bacaHasilDrawing()).toBeNull();
    expect(() => simpanHasilDrawing(timContoh())).not.toThrow();
    expect(() => hapusHasilDrawing()).not.toThrow();
  });

  it.each(["get", "set", "remove"])("method storage melempar saat %s: tidak melempar ke pemanggil", (lemparSaat) => {
    const store = buatStorage({ lemparSaat });
    store.map.set(HASIL_DRAWING_KEY, JSON.stringify(timContoh()));
    vi.stubGlobal("window", { sessionStorage: store });
    expect(() => bacaHasilDrawing()).not.toThrow();
    expect(() => simpanHasilDrawing(timContoh())).not.toThrow();
    expect(() => simpanHasilDrawing(null)).not.toThrow();
    expect(() => hapusHasilDrawing()).not.toThrow();
    if (lemparSaat === "get") expect(bacaHasilDrawing()).toBeNull();
  });
});

// ===========================================================================
// Bagian 2: api.js (homeFor, clearSession)
// ===========================================================================
describe("api.js: homeFor dan clearSession", () => {
  let api;
  beforeEach(async () => {
    vi.stubGlobal("window", undefined);
    api = await import("../../frontend/src/api.js");
  });

  it.each([
    ["admin", { role: "admin", username: "admin1" }],
    ["member", { role: "user", username: "pemain1", playerId: 1 }],
    ["member wajib ganti password", { role: "user", mustChangePassword: true }],
    ["null", null],
    ["undefined", undefined],
  ])("homeFor(%s) -> '/'", (_l, user) => {
    expect(api.homeFor(user)).toBe("/");
  });

  it("clearSession (dipakai logout) ikut menghapus hasil Drawing Tim", () => {
    const session = buatStorage();
    const local = buatStorage();
    session.map.set("authToken", "token-dummy");
    vi.stubGlobal("window", { sessionStorage: session, localStorage: local });
    simpanHasilDrawing(timContoh());
    expect(session.map.has(HASIL_DRAWING_KEY)).toBe(true);
    api.clearSession();
    expect(session.map.has(HASIL_DRAWING_KEY)).toBe(false);
    expect(session.map.has("authToken")).toBe(false);
  });
});

// ===========================================================================
// Bagian 3: pemeriksaan statis
// ===========================================================================
function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

const APP = hapusKomentar(baca("App.jsx"));
const BERANDA = hapusKomentar(baca("BerandaPage.jsx"));
const NAV = hapusKomentar(baca("NavigasiBawah.jsx"));

/** Potongan teks satu <Route ...> (dari `<Route` sampai `<Route` berikutnya atau `</Routes>`). */
function blokRoute(src, pathLiteral) {
  const re = new RegExp(`<Route\\s+path=\\{?["']${pathLiteral.replace(/[/]/g, "\\/")}["']\\}?`);
  const m = src.match(re);
  if (!m) return null;
  const mulai = m.index;
  const sisa = src.slice(mulai + 6);
  const akhir = sisa.search(/<Route[\s>]|<\/Routes>/);
  return src.slice(mulai, mulai + 6 + (akhir < 0 ? sisa.length : akhir));
}

/** Isi fungsi tingkat atas `function nama(` sampai fungsi tingkat atas berikutnya. */
function blokFungsi(src, nama) {
  const re = new RegExp(`\\n(?:export )?(?:async )?function ${nama}\\(`);
  const m = src.match(re);
  if (!m) return null;
  const sisa = src.slice(m.index + 1);
  const akhir = sisa.slice(1).search(/\n(?:export )?(?:async )?function |\nexport |\nconst /);
  return akhir < 0 ? sisa : sisa.slice(0, akhir + 1);
}

describe("App.jsx: rute", () => {
  // Rencana 2026-12-27: /users tetap adminOnly; /drawing pindah ke kapabilitas drawingGenerik (admin + EO).
  it.each([
    ["/drawing", /<ProtectedRoute\s+perlu=\{KAP\.DRAWING_GENERIK\}\s*>/],
    ["/users", /<ProtectedRoute\s+adminOnly\s*>/],
  ])("%s dibungkus ProtectedRoute yang membatasi akses", (p, re) => {
    const blok = blokRoute(APP, p);
    expect(blok, p).not.toBeNull();
    expect(blok).toMatch(re);
    // Rute muncul tepat sekali (tidak ada definisi kedua tanpa pembatas).
    expect(APP.split(`path="${p}"`).length - 1).toBe(1);
  });

  it("/drawing merender DrawingTimPage", () => {
    expect(blokRoute(APP, "/drawing")).toMatch(/<DrawingTimPage\s*\/>/);
  });

  it("/results hanya redirect ke /drawing (replace), bukan halaman", () => {
    const blok = blokRoute(APP, "/results");
    expect(blok).not.toBeNull();
    expect(blok).toMatch(/<Navigate\s+to="\/drawing"\s+replace\s*\/>/);
    expect(blok).not.toMatch(/Page\s*\/>/);
    expect(APP).not.toMatch(/ResultsPage|ConfigPage/);
  });

  it("/ adalah BerandaPage untuk semua yang login (ProtectedRoute tanpa adminOnly)", () => {
    const blok = blokRoute(APP, "/");
    expect(blok).not.toBeNull();
    expect(blok).toMatch(/<ProtectedRoute\s*>/);
    expect(blok).not.toMatch(/adminOnly/);
    expect(blok).toMatch(/<BerandaPage\s*\/>/);
  });

  it("ProtectedRoute adminOnly menolak non-admin ke homeFor(user)", () => {
    const fn = blokFungsi(APP, "ProtectedRoute");
    expect(fn).toMatch(/adminOnly\s*&&\s*user\.role\s*!==\s*"admin"/);
    expect(fn).toMatch(/<Navigate\s+to=\{homeFor\(user\)\}\s+replace/);
  });

  it("menu sidebar: tidak ada lagi tautan ke /results atau Configuration; ada Drawing Tim dan Beranda", () => {
    expect(APP).not.toMatch(/to="\/results"/);
    expect(APP).not.toMatch(/>\s*Configuration\s*</);
    expect(APP).not.toMatch(/>\s*Results\s*</);
    expect(APP).toMatch(/to="\/drawing"/);
    expect(APP).toMatch(/Drawing Tim/);
    expect(APP).toMatch(/Beranda/);
  });

  it("file lama ConfigPage.jsx dan ResultsPage.jsx sudah tidak ada", () => {
    expect(fs.existsSync(path.join(SRC, "ConfigPage.jsx"))).toBe(false);
    expect(fs.existsSync(path.join(SRC, "ResultsPage.jsx"))).toBe(false);
  });
});

describe("NavigasiBawah.jsx: tab member", () => {
  it("urutan tab Beranda / Event / Leaderboard / PO / Profil, Beranda memakai end", () => {
    const m = NAV.match(/const TAB_MEMBER = \[([\s\S]*?)\];/);
    expect(m).not.toBeNull();
    const tabs = [...m[1].matchAll(/to:\s*"([^"]+)",\s*label:\s*"([^"]+)"/g)].map((x) => [x[1], x[2]]);
    expect(tabs).toEqual([
      ["/", "Beranda"],
      ["/events", "Event"],
      ["/leaderboard", "Leaderboard"],
      ["/merchandise", "PO"],
      ["/profile", "Profil"],
    ]);
    expect(m[1]).toMatch(/to:\s*"\/"[^}]*end:\s*true/);
    expect(m[1]).not.toMatch(/\/drawing|\/users|\/results/);
  });
});

describe("BerandaPage.jsx: cabang member hanya memakai endpoint terlihat-member", () => {
  const ADMIN_ONLY = ["/attendance", "/config", "/users", "/randomize", "pembayaran", "save-teams", "/account"];

  const BLOK_MEMBER = () =>
    [
      "BerandaMember",
      "KartuSapaan",
      "KartuEventSaya",
      "KartuEventTerbuka",
      "KartuHasilTerakhir",
      "KlasemenRingkas",
      "DokumentasiRingkas",
      "KartuLeaderboard",
      "DaftarLeaderboard",
      "Kartu",
      "useMuat",
      "muatLeaderboard",
      "muatEventTerbuka",
      "muatHasilTerakhir",
    ].map((n) => {
      const b = blokFungsi(BERANDA, n);
      expect(b, n).not.toBeNull();
      return b;
    });

  it("tidak ada string endpoint admin-only di komponen/loader cabang member", () => {
    const member = BLOK_MEMBER().join("\n");
    for (const s of ADMIN_ONLY) expect(member, s).not.toContain(s);
  });

  it("di luar cabang member, /users hanya muncul sebagai tautan admin (bukan panggilan API)", () => {
    for (const s of ADMIN_ONLY) {
      const kemunculan = BERANDA.split(s).length - 1;
      if (s === "/users") {
        // Pintasan "Kelola user" (hanya bila kelolaUser, rencana 2026-12-27) + tautan "Verifikasi member"
        // (rencana 2026-12-19/20) + "Tinjau permintaan" reset password (rencana 2026-12-23), semuanya di BerandaAdmin.
        expect(kemunculan).toBe(3);
        const admin = blokFungsi(BERANDA, "BerandaAdmin");
        expect(admin).toMatch(/bisaKelolaUser && \{ ke: "\/users", label: "Kelola user" \}/);
        expect(admin).toContain('to="/users?filter=unverified"');
        expect(admin).toContain('to="/users?filter=reset-password"');
      } else {
        expect(kemunculan, s).toBe(0);
      }
    }
  });

  it("impor dari ./api hanya fungsi baca yang diketahui", () => {
    const m = BERANDA.match(/import\s*\{([^}]*)\}\s*from\s*"\.\/api"/);
    expect(m).not.toBeNull();
    const nama = m[1].split(",").map((s) => s.trim()).filter(Boolean).sort();
    expect(nama).toEqual(
      [
        "cariEvent",
        "getEventDokumentasi",
        "getEventPertandingan",
        "getLeaderboard",
        "getMyProfile",
        "getPlayers",
        "getUsers",
        "isNetworkError",
        "isStaf",
        "KAP",
        "bisa",
        "NETWORK_ERROR_MESSAGE",
        "useCurrentUser",
      ].sort(),
    );
  });

  it("getUsers (admin-only) hanya dipanggil muatBelumDiverifikasi, dan itu hanya dimuat BerandaAdmin", () => {
    expect([...BERANDA.matchAll(/getUsers\(/g)].length).toBe(1);
    const muat = blokFungsi(BERANDA, "muatBelumDiverifikasi");
    expect(muat).toContain("const users = await getUsers();");
    expect(muat).toContain("belumVerifikasi: hitungPerluVerifikasi(users)");
    expect(muat).toContain("mintaReset: hitungPermintaanReset(users)");
    // Hanya dimuat bila punya kelolaUser (admin); staf lain tidak memanggil GET /users.
    expect(BERANDA.split("useMuat(muatBelumDiverifikasi").length - 1).toBe(1);
    expect(blokFungsi(BERANDA, "BerandaAdmin")).toContain("useMuat(muatBelumDiverifikasi, bisaKelolaUser)");
    expect(blokFungsi(BERANDA, "BerandaAdmin")).toContain("const bisaKelolaUser = bisa(user, KAP.KELOLA_USER);");
    expect(blokFungsi(BERANDA, "BerandaAdmin")).toContain("member belum diverifikasi");
    const member = BLOK_MEMBER().join("\n");
    expect(member).not.toMatch(/getUsers|muatBelumDiverifikasi|hitungPerluVerifikasi|hitungPermintaanReset/);
  });

  it("BerandaPage memilih cabang dari isStaf(user) (dashboard staf disaring per kapabilitas)", () => {
    const fn = blokFungsi(BERANDA, "BerandaPage");
    expect(fn).toMatch(/isStaf\(user\)\s*\?\s*<BerandaAdmin[^>]*\/>\s*:\s*<BerandaMember/);
  });

  it("BerandaMember hanya memuat getMyProfile, muatLeaderboard, muatEventTerbuka, muatHasilTerakhir", () => {
    const fn = blokFungsi(BERANDA, "BerandaMember");
    expect(fn).not.toBeNull();
    const dimuat = [...fn.matchAll(/useMuat\((\w+)\)/g)].map((x) => x[1]).sort();
    expect(dimuat).toEqual(["getMyProfile", "muatEventTerbuka", "muatHasilTerakhir", "muatLeaderboard"]);
    expect(fn).not.toMatch(/getPlayers|muatRingkasanAdmin|muatPerluTindakan|muatEventMendatang|BerandaAdmin/);
  });

  it("loader cabang member tidak memanggil getPlayers (daftar pemain) dan hanya API terlihat-member", () => {
    const IZIN = new Set(["cariEvent", "getLeaderboard", "getEventPertandingan", "getEventDokumentasi", "getMyProfile"]);
    for (const nama of ["muatLeaderboard", "muatEventTerbuka", "muatHasilTerakhir"]) {
      const fn = blokFungsi(BERANDA, nama);
      expect(fn, nama).not.toBeNull();
      const dipanggil = [
        ...fn.matchAll(/\b(cariEvent|getLeaderboard|getEventPertandingan|getEventDokumentasi|getMyProfile|getPlayers|getUsers)\(/g),
      ].map(
        (x) => x[1],
      );
      expect(dipanggil.length, nama).toBeGreaterThan(0);
      for (const d of dipanggil) expect(IZIN.has(d), `${nama} -> ${d}`).toBe(true);
    }
    // getPlayers hanya di ringkasan admin.
    const pemanggilGetPlayers = [...BERANDA.matchAll(/getPlayers\(/g)].length;
    expect(pemanggilGetPlayers).toBe(1);
    expect(blokFungsi(BERANDA, "muatRingkasanAdmin")).toContain("getPlayers(");
    // getEventDokumentasi (rencana 2026-12-28) hanya dipanggil loader hasil event terakhir.
    expect([...BERANDA.matchAll(/getEventDokumentasi\(/g)].length).toBe(1);
    expect(blokFungsi(BERANDA, "muatHasilTerakhir")).toContain("getEventDokumentasi(event.id)");
  });

  it("komponen member tidak menampilkan kolom admin-only (catatan, potUntukEvent, bayarDitandai, hadirDitandai, noHp, dibuatOleh)", () => {
    const nama = [
      "KartuSapaan",
      "KartuEventSaya",
      "KartuEventTerbuka",
      "KartuHasilTerakhir",
      "KlasemenRingkas",
      "DokumentasiRingkas",
      "BerandaMember",
      "muatHasilTerakhir",
    ];
    const blok = nama.map((n) => {
      const b = blokFungsi(BERANDA, n);
      expect(b, n).not.toBeNull();
      return b;
    });
    const member = blok.join("\n");
    // dibuatOleh (dokumentasi) dikirim server hanya ke lihatDataPesertaInternal; kartu member tidak merendernya.
    for (const f of ["catatan", "potUntukEvent", "bayarDitandai", "hadirDitandai", "noHp", "dibuatOleh"]) {
      expect(member, f).not.toContain(f);
    }
  });

  it("fungsi api.js yang dipakai cabang member menembak endpoint terlihat-member", () => {
    const API = hapusKomentar(baca("api.js"));
    const harap = {
      getMyProfile: /apiJson\("\/me\/profile"\)/,
      getLeaderboard: /apiJson\(`\/points\/leaderboard\?\$\{params\}`\)/,
      getEventPertandingan: /apiJson\(`\/events\/\$\{eventId\}\/pertandingan`\)/,
      getEventDokumentasi: /apiJson\(`\/events\/\$\{eventId\}\/dokumentasi`\)/,
      cariEvent: /apiJson\(qs \? `\/events\?\$\{qs\}` : "\/events", options\)/,
    };
    for (const [nama, re] of Object.entries(harap)) {
      const fn = blokFungsi(API, nama);
      expect(fn, nama).not.toBeNull();
      expect(fn, nama).toMatch(re);
      // Hanya GET (tanpa method lain).
      expect(fn, nama).not.toMatch(/method:/);
    }
  });
});

describe("File frontend baru: API hanya lewat api.js", () => {
  const FILE_BARU = [
    "BerandaPage.jsx",
    "DrawingTimPage.jsx",
    "HasilDrawing.jsx",
    "PengaturanDrawing.jsx",
    "penyimpananDrawing.js",
    "NavigasiBawah.jsx",
    "App.jsx",
  ];

  it.each(FILE_BARU)("%s tidak memanggil fetch( / XMLHttpRequest / axios langsung", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
  });

  it.each(["DrawingTimPage.jsx", "HasilDrawing.jsx", "PengaturanDrawing.jsx"])(
    "%s hanya mengimpor API dari ./api",
    (f) => {
      const src = baca(f);
      const impor = [...src.matchAll(/from\s+"([^"]+)"/g)].map((x) => x[1]);
      for (const i of impor) {
        // Paket pihak ketiga hanya React/router; sisanya modul lokal (komponen, ./api, ...).
        expect(["react", "react-router-dom"].includes(i) || i.startsWith("./"), `${f}: ${i}`).toBe(true);
        expect(i, `${f}: ${i}`).not.toMatch(/axios|ky|swr|query/i);
      }
    },
  );
});

describe("PengaturanDrawing.jsx: Acak Tim tanpa menyimpan (EO tidak boleh POST /config)", () => {
  // Rencana 2026-12-27: /randomize memakai kapabilitas drawingGenerik (admin + EO), POST /config tetap adminOnly.
  const PD = hapusKomentar(baca("PengaturanDrawing.jsx").replace(/\r\n/g, "\n"));
  const API = hapusKomentar(baca("api.js").replace(/\r\n/g, "\n"));

  /** Isi arrow function `const nama = async () => { ... };` (sampai baris `  };`). */
  const blokHandler = (nama) => {
    const awal = PD.indexOf(`const ${nama} = async () => {`);
    if (awal < 0) return null;
    const akhir = PD.indexOf("\n  };", awal);
    return PD.slice(awal, akhir);
  };

  it("handleAcak tidak memanggil simpan() / simpanKonfigurasiDrawing dan mengirim config eksplisit", () => {
    const fn = blokHandler("handleAcak");
    expect(fn).not.toBeNull();
    expect(fn).not.toMatch(/\bsimpan\(|simpanKonfigurasiDrawing|handleSimpan/);
    expect(fn).toMatch(/acakTimDrawing\(untukAcak\(config, n\)\)/);
    // simpanKonfigurasiDrawing hanya dipanggil di fungsi simpan (dipakai tombol Simpan).
    expect([...PD.matchAll(/simpanKonfigurasiDrawing\(/g)].length).toBe(1);
    expect([...PD.matchAll(/\bsimpan\(\)/g)].length).toBe(1);
    expect(blokHandler("handleSimpan")).toMatch(/await simpan\(\)/);
  });

  it("untukAcak hanya mengirim jumlah_tim, clr, gk, pots ({ name, players })", () => {
    const m = PD.match(/const untukAcak = \(config, n\) => \{([\s\S]*?)\n\};/);
    expect(m).not.toBeNull();
    expect(m[1]).toMatch(/const \{ jumlah_tim, clr, gk, pots \} = untukDisimpan\(config, n\);/);
    expect(m[1]).toMatch(/return \{ jumlah_tim, clr, gk, pots: pots\.map\(\(\{ name, players \}\) => \(\{ name, players \}\)\) \};/);
    expect(m[1]).not.toMatch(/\.\.\./);
  });

  it("api.acakTimDrawing(config) mengirim { config } ke POST /randomize, tidak ke /config", () => {
    const fn = blokFungsi(API, "acakTimDrawing");
    expect(fn).not.toBeNull();
    expect(fn).toMatch(/export async function acakTimDrawing\(config\)/);
    expect(fn).toMatch(/if \(config\) init\.body = \{ config \};/);
    expect(fn).toMatch(/apiJson\("\/randomize", init\)/);
    expect(fn).not.toMatch(/"\/config"/);
  });

  it("tombol Simpan hanya di cabang {bisaSimpan && ...}; bisaSimpan = useIsAdmin()", () => {
    expect(PD).toMatch(/const bisaSimpan = useIsAdmin\(\);/);
    const buka = PD.indexOf("{bisaSimpan && (");
    expect(buka).toBeGreaterThan(-1);
    const isi = PD.slice(buka, PD.indexOf("\n        )}", buka));
    expect(isi).toMatch(/onClick=\{handleSimpan\}/);
    expect([...PD.matchAll(/onClick=\{handleSimpan\}/g)].length).toBe(1);
    // Tombol Acak Tim tetap untuk semua yang bisa membuka /drawing.
    expect(PD).toMatch(/onClick=\{handleAcak\}/);
  });

  it("ada petunjuk bahwa pengaturan tidak disimpan untuk non-admin; tanpa warna hex di JSX", () => {
    expect(PD).toMatch(/Pengaturan hanya dipakai untuk mengacak dan tidak disimpan/);
    expect(PD).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
