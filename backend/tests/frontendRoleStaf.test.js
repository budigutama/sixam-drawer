/**
 * T5 (rencana docs/rencana/2026-12-27-role-eo-keuangan-pengurus.md, bagian 3.6), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini:
 * - Bagian 1: frontend/src/peran.js (KAP sama dengan backend, bisa/daftarKapabilitas dengan sesi tiruan,
 *   fallback sesi lama, label role, reset acak hanya member).
 * - Bagian 2: api.js mengekspor helper dan hook (useBisa, useIsStaf).
 * - Bagian 3: pemeriksaan statis JSX (ProtectedRoute perlu, peta route -> kapabilitas, sidebar,
 *   navigasi bawah, Beranda disaring, Profil, Kelola User, tanpa fetch langsung, tanpa warna hex).
 * Data dummy saja.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import {
  KAP,
  PILIHAN_ROLE,
  ROLE,
  SEMUA_KAPABILITAS,
  bisa,
  bolehResetAcak,
  daftarKapabilitas,
  isStaf,
  labelRole,
} from "../../frontend/src/peran.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const kapBackend = require("../services/kapabilitas");
const { VALID_ROLES, ROLES } = require("../services/roles");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

/** Sesi tiruan seperti yang dikirim server (login / GET /me). */
const sesiDari = (role) => ({
  id: 1,
  username: `uji-${role}`,
  role,
  kapabilitas: kapBackend.kapabilitasUntuk({ role }),
});

// ===========================================================================
// Bagian 1: peran.js
// ===========================================================================
describe("peran.js: KAP sama dengan backend", () => {
  it("nilai KAP frontend = KAP backend (nama kunci dan nilai)", () => {
    expect({ ...KAP }).toEqual({ ...kapBackend.KAP });
    expect([...SEMUA_KAPABILITAS]).toEqual([...kapBackend.SEMUA_KAPABILITAS]);
  });

  it("ROLE frontend = ROLES backend", () => {
    expect({ ...ROLE }).toEqual({ ...ROLES });
  });
});

describe("peran.js: bisa dengan sesi tiruan dari server", () => {
  it.each(VALID_ROLES)("role %s: bisa() frontend = bisa() backend untuk setiap kapabilitas", (role) => {
    const sesi = sesiDari(role);
    for (const kap of SEMUA_KAPABILITAS) {
      expect(bisa(sesi, kap), `${role} ${kap}`).toBe(kapBackend.bisa({ role }, kap));
    }
    expect(daftarKapabilitas(sesi)).toEqual(kapBackend.kapabilitasUntuk({ role }));
  });

  it.each([
    ["admin", true],
    ["eo", true],
    ["keuangan", true],
    ["pengurus", true],
    ["user", false],
  ])("isStaf(%s) = %s", (role, harap) => {
    expect(isStaf(sesiDari(role))).toBe(harap);
  });

  it("contoh kunci: EO kelolaEvent tanpa keuangan; keuangan tanpa kelolaEvent; pengurus hanya laporan", () => {
    expect(bisa(sesiDari("eo"), KAP.KELOLA_EVENT)).toBe(true);
    expect(bisa(sesiDari("eo"), KAP.LIHAT_LAPORAN_KEUANGAN)).toBe(false);
    expect(bisa(sesiDari("keuangan"), KAP.KELOLA_EVENT)).toBe(false);
    expect(bisa(sesiDari("keuangan"), KAP.UBAH_PEMBAYARAN)).toBe(true);
    expect(daftarKapabilitas(sesiDari("pengurus"))).toEqual([KAP.LIHAT_LAPORAN_KEUANGAN, KAP.LIHAT_LAPORAN_PO].sort());
    expect(bisa(sesiDari("pengurus"), KAP.KELOLA_USER)).toBe(false);
  });

  it("ubahStatusEventTerkunci hanya admin (rencana 2026-12-29 K2)", () => {
    expect(KAP.UBAH_STATUS_EVENT_TERKUNCI).toBe("ubahStatusEventTerkunci");
    expect(bisa(sesiDari("admin"), KAP.UBAH_STATUS_EVENT_TERKUNCI)).toBe(true);
    for (const role of ["eo", "keuangan", "pengurus", "user"]) {
      expect(bisa(sesiDari(role), KAP.UBAH_STATUS_EVENT_TERKUNCI)).toBe(false);
    }
  });

  it("server adalah sumber kebenaran: kapabilitas dari sesi dipakai apa adanya, bukan dari role", () => {
    // Role eo tetapi server mengirim daftar kosong -> tidak bisa apa-apa.
    expect(bisa({ role: "eo", kapabilitas: [] }, KAP.KELOLA_EVENT)).toBe(false);
    // Admin dengan daftar kosong (mis. server membatasi) -> tidak dianggap punya semua.
    expect(isStaf({ role: "admin", kapabilitas: [] })).toBe(false);
  });

  it("nama kapabilitas tak dikenal atau isian sampah -> false/diabaikan", () => {
    const sesi = { role: "user", kapabilitas: ["kelolaEvent", "superuser", 7, null, { a: 1 }] };
    expect(daftarKapabilitas(sesi)).toEqual(["kelolaEvent"]);
    expect(bisa(sesi, "superuser")).toBe(false);
    expect(bisa(sesiDari("admin"), "tidakAda")).toBe(false);
    expect(bisa(sesiDari("admin"), undefined)).toBe(false);
    expect(bisa(sesiDari("admin"), "__proto__")).toBe(false);
  });
});

describe("peran.js: fallback sesi lama tanpa kapabilitas", () => {
  it("admin tanpa field kapabilitas -> semua kapabilitas", () => {
    const sesi = { id: 1, role: "admin" };
    expect(daftarKapabilitas(sesi)).toEqual([...SEMUA_KAPABILITAS]);
    for (const kap of SEMUA_KAPABILITAS) expect(bisa(sesi, kap)).toBe(true);
    expect(isStaf(sesi)).toBe(true);
  });

  it.each(["eo", "keuangan", "pengurus", "user", "", "tamu", "__proto__", undefined])(
    "role %s tanpa field kapabilitas -> tidak ada kapabilitas",
    (role) => {
      const sesi = { id: 2, role };
      expect(daftarKapabilitas(sesi)).toEqual([]);
      for (const kap of SEMUA_KAPABILITAS) expect(bisa(sesi, kap)).toBe(false);
      expect(isStaf(sesi)).toBe(false);
    }
  );

  it.each([null, undefined, "admin", 5])("user %s -> tidak ada kapabilitas", (user) => {
    expect(daftarKapabilitas(user)).toEqual([]);
    expect(bisa(user, KAP.KELOLA_EVENT)).toBe(false);
    expect(isStaf(user)).toBe(false);
  });

  it("kapabilitas bukan array (rusak) pada admin -> fallback role", () => {
    expect(bisa({ role: "admin", kapabilitas: "kelolaEvent" }, KAP.KELOLA_USER)).toBe(true);
    expect(bisa({ role: "eo", kapabilitas: "kelolaEvent" }, KAP.KELOLA_EVENT)).toBe(false);
  });

  it("daftarKapabilitas mengembalikan salinan (mengubahnya tidak mengubah SEMUA_KAPABILITAS)", () => {
    const d = daftarKapabilitas({ role: "admin" });
    d.push("x");
    expect(SEMUA_KAPABILITAS).not.toContain("x");
  });
});

describe("peran.js: label role dan reset acak", () => {
  it("PILIHAN_ROLE berisi lima role valid server dengan label Indonesia", () => {
    expect(PILIHAN_ROLE.map((r) => r.value).sort()).toEqual([...VALID_ROLES].sort());
    expect(PILIHAN_ROLE.map((r) => [r.value, r.label])).toEqual([
      ["admin", "Admin"],
      ["eo", "EO"],
      ["keuangan", "Keuangan"],
      ["pengurus", "Pengurus"],
      ["user", "Member"],
    ]);
  });

  it.each([
    ["admin", "Admin"],
    ["eo", "EO"],
    ["keuangan", "Keuangan"],
    ["pengurus", "Pengurus"],
    ["user", "Member"],
    ["tamu", "Member"],
    [undefined, "Member"],
    ["", "Member"],
  ])("labelRole(%s) = %s", (role, label) => {
    expect(labelRole(role)).toBe(label);
  });

  it.each([
    ["user", true],
    ["admin", false],
    ["eo", false],
    ["keuangan", false],
    ["pengurus", false],
    ["tamu", false],
  ])("bolehResetAcak(role %s) = %s (sama dengan server)", (role, harap) => {
    expect(bolehResetAcak({ id: 3, role })).toBe(harap);
  });

  it("bolehResetAcak(null) = false", () => {
    expect(bolehResetAcak(null)).toBe(false);
  });

  it("aturan server bolehResetAcak juga hanya role user (komentar dan kode userService)", () => {
    const svc = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "services", "userService.js"), "utf8");
    expect(svc).toMatch(/function bolehResetAcak\(user\)\s*\{\s*return Boolean\(user\) && user\.role === ROLES\.MEMBER;/);
  });
});

// ===========================================================================
// Bagian 2: api.js
// ===========================================================================
describe("api.js: helper dan hook kapabilitas", () => {
  let api;
  beforeEach(async () => {
    vi.stubGlobal("window", undefined);
    api = await import("../../frontend/src/api.js");
  });

  it("mengekspor bisa, isStaf, labelRole, KAP (dari peran.js), useBisa, useIsStaf, useIsAdmin", () => {
    expect(api.bisa).toBe(bisa);
    expect(api.isStaf).toBe(isStaf);
    expect(api.labelRole).toBe(labelRole);
    expect(api.KAP).toBe(KAP);
    expect(typeof api.useBisa).toBe("function");
    expect(typeof api.useIsStaf).toBe("function");
    expect(typeof api.useIsAdmin).toBe("function");
  });

  it("useBisa memakai bisa(useCurrentUser(), kap)", () => {
    const API = hapusKomentar(baca("api.js"));
    expect(API).toMatch(/export function useBisa\(kap\)\s*\{\s*return bisa\(useCurrentUser\(\), kap\);\s*\}/);
    expect(API).toMatch(/export function useIsStaf\(\)\s*\{\s*return isStaf\(useCurrentUser\(\)\);\s*\}/);
  });
});

// ===========================================================================
// Bagian 3: pemeriksaan statis
// ===========================================================================
const APP = hapusKomentar(baca("App.jsx"));
const BERANDA = hapusKomentar(baca("BerandaPage.jsx"));
const PROFIL = hapusKomentar(baca("ProfilePage.jsx"));
const USERS = hapusKomentar(baca("UserManagementPage.jsx"));
const PERAN = hapusKomentar(baca("peran.js"));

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

function blokFungsi(src, nama) {
  const re = new RegExp(`\\n(?:export )?(?:async )?function ${nama}\\(`);
  const m = src.match(re);
  if (!m) return null;
  const sisa = src.slice(m.index + 1);
  const akhir = sisa.slice(1).search(/\n(?:export )?(?:async )?function |\nexport |\nconst /);
  return akhir < 0 ? sisa : sisa.slice(0, akhir + 1);
}

/**
 * Peta route -> pembatas. "perlu:<kap>" = ProtectedRoute perlu={KAP.X}; "admin" = adminOnly;
 * "login" = cukup login (halaman juga dipakai member: isi staf diatur di dalam halaman, T6).
 * Server tetap memeriksa setiap endpoint.
 */
const PETA_ROUTE = {
  "/": "login",
  "/drawing": `perlu:${KAP.DRAWING_GENERIK}`,
  "/players": "login",
  "/events": "login",
  "/events/:id": "login",
  "/events/:id/peserta": "login",
  "/events/:id/tim": "login",
  "/events/:id/pertandingan": "login",
  "/events/:id/dokumentasi": "login",
  "/events/:id/keuangan": `perlu:${KAP.LIHAT_LAPORAN_KEUANGAN}`,
  "/leaderboard": "login",
  "/merchandise": "login",
  "/merchandise/pesanan-saya": "login",
  "/merchandise/:id/pesanan": `perlu:${KAP.LIHAT_LAPORAN_PO}`,
  "/keuangan": `perlu:${KAP.LIHAT_LAPORAN_KEUANGAN}`,
  "/profile": "login",
  "/users": "admin",
};

function pembatasRoute(blok) {
  const m = blok.match(/<ProtectedRoute([^>]*)>/);
  if (!m) return null;
  const attr = m[1];
  const perlu = attr.match(/perlu=\{KAP\.(\w+)\}/);
  if (perlu) return `perlu:${KAP[perlu[1]]}`;
  if (/\badminOnly\b/.test(attr)) return "admin";
  return "login";
}

describe("App.jsx: ProtectedRoute perlu", () => {
  it("ProtectedRoute menerima prop perlu dan tetap mendukung adminOnly", () => {
    const fn = blokFungsi(APP, "ProtectedRoute");
    expect(fn).toMatch(/function ProtectedRoute\(\{[^}]*\badminOnly = false\b[^}]*\bperlu = null\b[^}]*\}\)/);
    expect(fn).toMatch(/if \(adminOnly && user\.role !== "admin"\) \{\s*return <Navigate to=\{homeFor\(user\)\} replace \/>;/);
    expect(fn).toMatch(/if \(perlu && !bisa\(user, perlu\)\) \{\s*return <Navigate to=\{homeFor\(user\)\} replace \/>;/);
    // Cek login dan wajib ganti password tetap lebih dulu.
    expect(fn.indexOf("!user || !getToken()")).toBeLessThan(fn.indexOf("perlu && !bisa"));
    expect(fn.indexOf("user.mustChangePassword && !allowMustChange")).toBeLessThan(fn.indexOf("perlu && !bisa"));
  });

  it("semua KAP.X yang dipakai App.jsx ada di KAP", () => {
    const dipakai = [...APP.matchAll(/KAP\.(\w+)/g)].map((m) => m[1]);
    expect(dipakai.length).toBeGreaterThan(0);
    for (const k of dipakai) expect(KAP[k], k).toBeDefined();
  });

  it("perlu hanya ditulis dengan KAP.X (bukan string bebas)", () => {
    expect(APP).not.toMatch(/perlu="/);
    for (const m of APP.matchAll(/<ProtectedRoute[^>]*perlu=([^\s>]+)/g)) expect(m[1]).toMatch(/^\{KAP\.\w+\}$/);
  });
});

describe("App.jsx: peta route -> kapabilitas", () => {
  it.each(Object.entries(PETA_ROUTE))("%s -> %s", (p, harap) => {
    const blok = blokRoute(APP, p);
    expect(blok, p).not.toBeNull();
    expect(pembatasRoute(blok)).toBe(harap);
    expect(APP.split(`path="${p}"`).length - 1, p).toBe(1);
  });

  it("setiap route ber-ProtectedRoute tercatat di peta (route baru wajib digolongkan)", () => {
    const semua = [...APP.matchAll(/<Route\s+path="([^"]+)"\s*element=\{\s*<ProtectedRoute(?![^>]*allowMustChange)/g)].map((m) => m[1]);
    expect(semua.sort()).toEqual(Object.keys(PETA_ROUTE).sort());
  });

  it("tidak ada lagi adminOnly selain /users", () => {
    expect(APP.match(/<ProtectedRoute adminOnly>/g)).toHaveLength(1);
  });
});

describe("App.jsx: sidebar, navigasi bawah, label role", () => {
  it("menu Drawing Tim, Keuangan, Kelola User dibatasi per kapabilitas", () => {
    expect(APP).toMatch(/const bisaDrawing = bisa\(user, KAP\.DRAWING_GENERIK\);/);
    expect(APP).toMatch(/const bisaLaporanKeuangan = bisa\(user, KAP\.LIHAT_LAPORAN_KEUANGAN\);/);
    expect(APP).toMatch(/\{bisaDrawing && \(\s*<NavLink to="\/drawing"/);
    expect(APP).toMatch(/\{bisaLaporanKeuangan && \(\s*<NavLink to="\/keuangan"/);
    expect(APP).toMatch(/\{isAdmin && \(\s*<NavLink to="\/users"/);
    expect(APP.split('<NavLink to="/drawing"').length - 1).toBe(1);
    expect(APP.split('<NavLink to="/keuangan"').length - 1).toBe(1);
    expect(APP.split('<NavLink to="/users"').length - 1).toBe(1);
  });

  it("navigasi bawah hanya untuk akun tanpa kapabilitas staf", () => {
    expect(APP).toMatch(/const staf = isStaf\(user\);/);
    expect(APP).toMatch(/const navBawah = Boolean\(user\) && !staf && !mustChangePassword && \(isMobile \|\| isStandalone\);/);
  });

  it("label role di sidebar dari labelRole", () => {
    expect(APP).toMatch(/const roleLabel = labelRole\(user\?\.role\);/);
    expect(APP).not.toMatch(/\? "Admin" : "Member"/);
  });
});

describe("ProfilePage.jsx: label peran", () => {
  it("Peran memakai labelRole (lima role), bukan ternary admin/member", () => {
    expect(PROFIL).toMatch(/<strong>Peran:<\/strong> \{labelRole\(user\?\.role\)\}/);
    expect(PROFIL).not.toMatch(/\? "Admin" : "Member"/);
  });
});

describe("UserManagementPage.jsx: pilihan role dan reset acak", () => {
  it("pilihan role dari PILIHAN_ROLE (lima nilai) dan label dari labelRole", () => {
    expect(USERS).toMatch(/import \{ PILIHAN_ROLE, bolehResetAcak, labelRole \} from "\.\/peran";/);
    expect(USERS).toMatch(/const ROLE_OPTIONS = PILIHAN_ROLE;/);
    expect(USERS).toMatch(/const roleLabel = labelRole;/);
    expect(USERS).not.toMatch(/\{ value: "admin", label: "Admin" \}/);
    // Dua select (tambah user + ubah peran) memakai ROLE_OPTIONS.
    expect(USERS.match(/ROLE_OPTIONS\.map\(/g)).toHaveLength(2);
  });

  it("opsi reset acak 6 digit hanya untuk role user (bolehResetAcak), juga dijaga di handler", () => {
    expect(USERS).not.toMatch(/resetTarget\.role !== "admin"/);
    expect(USERS.match(/\{bolehResetAcak\(resetTarget\) && /g)).toHaveLength(2);
    expect(USERS).toMatch(/\{bolehResetAcak\(resetTarget\) && <div className="reset-acak">/);
    const handler = USERS.slice(USERS.indexOf("const handleResetAcak"));
    expect(handler.slice(0, 300)).toMatch(/if \(!bolehResetAcak\(target\)\) return;/);
  });
});

describe("BerandaPage.jsx: dashboard staf disaring per kapabilitas", () => {
  const ADMIN = () => blokFungsi(BERANDA, "BerandaAdmin");

  it("staf -> BerandaAdmin, member -> BerandaMember", () => {
    expect(blokFungsi(BERANDA, "BerandaPage")).toMatch(/isStaf\(user\) \? <BerandaAdmin user=\{user\} \/> : <BerandaMember user=\{user\} \/>/);
  });

  it("useMuat menerima aktif; muat tidak dipanggil bila aktif false", () => {
    const fn = blokFungsi(BERANDA, "useMuat");
    expect(fn).toMatch(/function useMuat\(muat, aktif = true\)/);
    expect(fn).toMatch(/if \(!aktif\) return undefined;/);
    expect(fn.indexOf("if (!aktif) return undefined;")).toBeLessThan(fn.indexOf("muat()"));
    expect(fn).toMatch(/\[muat, aktif, versi\]/);
  });

  it("Perlu tindakan (kehadiran) hanya kelolaEvent; GET /users hanya kelolaUser", () => {
    const a = ADMIN();
    expect(a).toContain("const bisaKelolaEvent = bisa(user, KAP.KELOLA_EVENT);");
    expect(a).toContain("useMuat(muatPerluTindakan, bisaKelolaEvent)");
    expect(a).toContain("useMuat(muatBelumDiverifikasi, bisaKelolaUser)");
    expect(a).toMatch(/\{bisaKelolaEvent && \(\s*<Kartu\s+judul="Perlu tindakan"/);
  });

  describe("muatPerluTindakan: hanya event Ditutup (rencana 2026-12-30, M1)", () => {
    const SRC_MUAT = blokFungsi(BERANDA, "muatPerluTindakan");
    /** Jalankan muatPerluTindakan dari sumber dengan cariEvent tiruan. */
    const jalankan = async (events, total = events.length) => {
      const cariEvent = vi.fn(async () => ({ events, pagination: { total } }));
      const waktuOf = (t) => (t ? new Date(t).getTime() : null);
      const fn = new Function("cariEvent", "BATAS_HALAMAN_EVENT", "waktuOf", `${SRC_MUAT}\nreturn muatPerluTindakan;`)(cariEvent, 100, waktuOf);
      return { hasil: await fn(), cariEvent };
    };
    const acara = (id, over = {}) => ({
      id, judul: `Event Uji ${id}`, status: "closed", tglEvent: `2026-12-0${id}T07:00:00Z`,
      kehadiranDikonfirmasiPada: null, _count: { participants: 2 }, ...over,
    });

    it("satu permintaan: status closed, waktu lalu; completed tidak diminta", async () => {
      const { cariEvent } = await jalankan([]);
      expect(cariEvent.mock.calls).toEqual([[{ waktu: "lalu", status: "closed", limit: 100 }]]);
      expect(SRC_MUAT).not.toMatch(/completed/);
    });

    it("event tanpa peserta atau sudah dikonfirmasi dibuang; terbaru lebih dulu", async () => {
      const { hasil } = await jalankan([
        acara(1), acara(2, { _count: { participants: 0 } }), acara(3),
        acara(4, { kehadiranDikonfirmasiPada: "2026-12-05T00:00:00Z" }), acara(5, { _count: undefined }),
      ]);
      expect(hasil.events.map((e) => e.id)).toEqual([3, 1]);
      expect(hasil.terpotong).toBe(false);
    });

    it("terpotong hanya bila total melebihi yang diterima", async () => {
      expect((await jalankan([acara(1)], 1)).hasil.terpotong).toBe(false);
      expect((await jalankan([acara(1)], 2)).hasil.terpotong).toBe(true);
    });

    it("teks kosong menyebut event Ditutup yang sudah lewat; tautan event lain memakai saringan yang sama", () => {
      expect(BERANDA).toContain("Tidak ada event Ditutup yang sudah lewat dan kehadirannya belum dikonfirmasi.");
      expect(BERANDA).toContain('<Link to="/events?waktu=lalu&status=closed">Event</Link>');
      expect(BERANDA).not.toContain('to="/events?waktu=lalu"');
      expect(BERANDA).not.toContain("Tidak ada event lewat yang kehadirannya belum dikonfirmasi.");
    });
  });

  it("tautan Drawing Tim per event hanya kelolaEvent", () => {
    expect(ADMIN()).toMatch(/\{bisaKelolaEvent && isFootball\(event\) && \(\s*<Link to=\{`\/events\/\$\{event\.id\}\/tim`\}>Drawing Tim<\/Link>/);
  });

  it("pintasan per kapabilitas", () => {
    const a = ADMIN();
    expect(a).toMatch(/bisaKelolaEvent && \{ ke: "\/events", label: "Buat event" \}/);
    expect(a).toMatch(/bisa\(user, KAP\.DRAWING_GENERIK\) && \{ ke: "\/drawing", label: "Drawing Tim" \}/);
    expect(a).toMatch(/bisa\(user, KAP\.KELOLA_PEMAIN\) && \{ ke: "\/players", label: "Kelola pemain" \}/);
    expect(a).toMatch(/bisaKelolaUser && \{ ke: "\/users", label: "Kelola user" \}/);
    expect(a).toMatch(/bisa\(user, KAP\.LIHAT_LAPORAN_KEUANGAN\) && \{ ke: "\/keuangan", label: "Laporan keuangan" \}/);
    // Tidak ada lagi tautan pintasan statis tanpa syarat.
    expect(a).not.toMatch(/<Link to="\/(drawing|players|users|keuangan)">/);
  });

  it("semua KAP.X yang dipakai BerandaPage ada di KAP", () => {
    for (const m of BERANDA.matchAll(/KAP\.(\w+)/g)) expect(KAP[m[1]], m[1]).toBeDefined();
  });
});

describe("Statis: API hanya lewat api.js, warna lewat token", () => {
  const FILES = ["App.jsx", "BerandaPage.jsx", "ProfilePage.jsx", "UserManagementPage.jsx", "peran.js"];

  it.each(FILES)("%s tanpa fetch langsung", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
    expect(src).not.toMatch(/https?:\/\//);
  });

  it.each(FILES)("%s tanpa warna hex", (f) => {
    expect(hapusKomentar(baca(f))).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("peran.js murni: tanpa import React, DOM, atau api.js", () => {
    expect(PERAN).not.toMatch(/\bimport\b/);
    expect(PERAN).not.toMatch(/\bwindow\b|\bdocument\b|localStorage|sessionStorage/);
  });
});
