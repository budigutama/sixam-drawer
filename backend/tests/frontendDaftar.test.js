/**
 * T2 (rencana docs/rencana/2026-12-19-daftar-member-mandiri.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendDrawingBeranda.test.js):
 * - Bagian 1: frontend/src/daftar.js (validasi nomor HP, isian, teks 429), diimpor langsung (ESM).
 *   Normalisasi nomor HP dibandingkan dengan backend/services/nomorHp.js.
 * - Bagian 2: helper saring "Menunggu persetujuan" di frontend/src/saringUser.js.
 * - Bagian 3: cek statis teks App.jsx, LoginPage.jsx, DaftarPage.jsx, UserManagementPage.jsx, api.js.
 * Data dummy saja (nomor 0812000000xx, "Pemain Uji").
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import {
  MAKS_NAMA_DAFTAR,
  PESAN_NO_HP_TIDAK_VALID,
  POSISI_DAFTAR,
  cekIsianDaftar,
  cekNoHp,
  normalisasiNoHp,
  teksCobaLagi,
} from "../../frontend/src/daftar.js";
import { hitungMenunggu, menungguPersetujuan, saringUserLengkap } from "../../frontend/src/saringUser.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const nomorHpBackend = require("../services/nomorHp");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = path.join(ROOT, "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

// --- Bagian 1: daftar.js ---

describe("daftar.js: normalisasiNoHp", () => {
  it("menerima 08..., 628..., +628... dengan spasi/tanda hubung, hasil kanonik 08...", () => {
    expect(normalisasiNoHp("081200000001")).toBe("081200000001");
    expect(normalisasiNoHp("6281200000001")).toBe("081200000001");
    expect(normalisasiNoHp("+6281200000001")).toBe("081200000001");
    expect(normalisasiNoHp(" +62 812-0000-0001 ")).toBe("081200000001");
  });

  it("menolak bentuk yang tidak valid", () => {
    for (const x of ["", "0812", "0712345678", "08123456789012345", "08abc0000000", "+1 555 0000", null, 81200000001]) {
      expect(normalisasiNoHp(x), String(x)).toBeNull();
    }
    expect(normalisasiNoHp("0".repeat(33))).toBeNull();
  });

  it("sama persis dengan backend/services/nomorHp.js untuk contoh-contoh ini", () => {
    const contoh = [
      "081200000001",
      "6281200000001",
      "+6281200000001",
      "0812 0000 0001",
      "0812-0000-0001",
      "08120000",
      "0812000000",
      "081200000000001",
      "0812000000000001",
      "62",
      "+62",
      "+620812000000",
      "0712345678",
      " 081200000001 ",
      "08 12 00 00 00 01",
      "x".repeat(40),
    ];
    for (const c of contoh) expect(normalisasiNoHp(c), c).toBe(nomorHpBackend.normalisasiNoHp(c));
    expect(PESAN_NO_HP_TIDAK_VALID).toBe(nomorHpBackend.PESAN_TIDAK_VALID);
  });
});

describe("daftar.js: cekNoHp", () => {
  it("kosong -> wajib diisi, tidak valid -> pesan format, valid -> ''", () => {
    expect(cekNoHp("")).toBe("Nomor HP wajib diisi.");
    expect(cekNoHp("   ")).toBe("Nomor HP wajib diisi.");
    expect(cekNoHp(undefined)).toBe("Nomor HP wajib diisi.");
    expect(cekNoHp("12345")).toBe(PESAN_NO_HP_TIDAK_VALID);
    expect(cekNoHp("+6281200000001")).toBe("");
  });
});

describe("daftar.js: cekIsianDaftar", () => {
  const valid = { nama: "Pemain Uji", posisiDefault: "MID", password: "rahasia123", ulangiPassword: "rahasia123" };

  it("isian valid -> ''", () => {
    expect(cekIsianDaftar(valid)).toBe("");
    for (const pos of POSISI_DAFTAR) expect(cekIsianDaftar({ ...valid, posisiDefault: pos })).toBe("");
  });

  it("nama wajib dan maksimal 100 karakter (per code point)", () => {
    expect(cekIsianDaftar({ ...valid, nama: "   " })).toBe("Nama wajib diisi.");
    expect(cekIsianDaftar({ ...valid, nama: "a".repeat(MAKS_NAMA_DAFTAR) })).toBe("");
    expect(cekIsianDaftar({ ...valid, nama: "a".repeat(MAKS_NAMA_DAFTAR + 1) })).toMatch(/maksimal 100/);
    // Emoji = 1 code point (2 unit UTF-16): 100 emoji tetap valid.
    expect(cekIsianDaftar({ ...valid, nama: "\u{1F600}".repeat(MAKS_NAMA_DAFTAR) })).toBe("");
  });

  it("posisi harus GK/DEF/MID/FW", () => {
    expect(cekIsianDaftar({ ...valid, posisiDefault: "" })).toBe("Pilih posisi favorit.");
    expect(cekIsianDaftar({ ...valid, posisiDefault: "ST" })).toBe("Pilih posisi favorit.");
  });

  it("password minimal 8 dan harus sama dengan ulangi password", () => {
    expect(cekIsianDaftar({ ...valid, password: "1234567", ulangiPassword: "1234567" })).toMatch(/minimal 8/);
    expect(cekIsianDaftar({ ...valid, ulangiPassword: "rahasia124" })).toMatch(/tidak sama/);
  });

  it("tanpa argumen tidak melempar", () => {
    expect(cekIsianDaftar()).toBe("Nama wajib diisi.");
  });
});

describe("daftar.js: teksCobaLagi", () => {
  it("detik dibulatkan ke atas ke menit, minimal 1", () => {
    expect(teksCobaLagi(1)).toMatch(/sekitar 1 menit/);
    expect(teksCobaLagi(60)).toMatch(/sekitar 1 menit/);
    expect(teksCobaLagi(61)).toMatch(/sekitar 2 menit/);
    expect(teksCobaLagi(3600)).toMatch(/sekitar 60 menit/);
  });

  it("detik tidak diketahui -> pesan umum", () => {
    for (const x of [null, undefined, 0, -5, "abc", NaN]) {
      expect(teksCobaLagi(x)).toBe("Terlalu banyak percobaan. Silakan coba lagi nanti.");
    }
  });
});

// --- Bagian 2: saringUser.js ---

describe("saringUser.js: menunggu persetujuan", () => {
  const USERS = [
    { id: 1, username: "admin.uji", isActive: true },
    { id: 2, username: "081200000001", isActive: false, menungguPersetujuan: true, player: { nama: "Pemain Uji" } },
    { id: 3, username: "081200000002", isActive: false, daftarMandiri: true, menungguPersetujuan: false },
    { id: 4, username: "081200000003", isActive: false, menungguPersetujuan: true, player: { nama: "Pemain Dua" } },
  ];
  const ids = (arr) => arr.map((u) => u.id);

  it("hanya flag server menungguPersetujuan === true yang dihitung", () => {
    expect(menungguPersetujuan(USERS[1])).toBe(true);
    expect(menungguPersetujuan(USERS[2])).toBe(false);
    expect(menungguPersetujuan(null)).toBe(false);
    expect(menungguPersetujuan({ menungguPersetujuan: "true" })).toBe(false);
    expect(hitungMenunggu(USERS)).toBe(2);
    expect(hitungMenunggu(null)).toBe(0);
  });

  it("saringUserLengkap menggabungkan kata kunci dan saring menunggu", () => {
    expect(ids(saringUserLengkap(USERS, ""))).toEqual([1, 2, 3, 4]);
    expect(ids(saringUserLengkap(USERS, "", true))).toEqual([2, 4]);
    expect(ids(saringUserLengkap(USERS, "dua", true))).toEqual([4]);
    expect(ids(saringUserLengkap(USERS, "admin", true))).toEqual([]);
    expect(ids(saringUserLengkap(undefined, "", true))).toEqual([]);
  });
});

// --- Bagian 3: statis ---

const APP = hapusKomentar(baca("App.jsx"));
const LOGIN = hapusKomentar(baca("LoginPage.jsx"));
const DAFTAR = hapusKomentar(baca("DaftarPage.jsx"));
const KEPALA = hapusKomentar(baca("KepalaKomunitas.jsx"));
const USER = hapusKomentar(baca("UserManagementPage.jsx"));
const API = hapusKomentar(baca("api.js"));

function blokRoute(src, p) {
  const re = new RegExp(`<Route\\s+path=\\{?["']${p.replace(/[/]/g, "\\/")}["']\\}?`);
  const m = src.match(re);
  if (!m) return null;
  const sisa = src.slice(m.index + 6);
  const akhir = sisa.search(/<Route[\s>]|<\/Routes>/);
  return src.slice(m.index, m.index + 6 + (akhir < 0 ? sisa.length : akhir));
}

describe("App.jsx: rute publik /daftar", () => {
  it("ada tepat sekali, merender DaftarPage tanpa ProtectedRoute, user login dialihkan", () => {
    const blok = blokRoute(APP, "/daftar");
    expect(blok).not.toBeNull();
    expect(APP.split('path="/daftar"').length - 1).toBe(1);
    expect(blok).toMatch(/<DaftarPage\s*\/>/);
    expect(blok).not.toMatch(/ProtectedRoute/);
    expect(blok).toMatch(/<Navigate to=\{landingFor\(user\)\} replace \/>/);
  });

  it("/daftar memakai tata letak halaman login (tanpa sidebar)", () => {
    expect(APP).toMatch(/isLoginPage\s*=\s*location\.pathname === "\/login" \|\| location\.pathname === "\/daftar"/);
  });
});

describe("Login dan Daftar: judul, logo, tautan", () => {
  it("logo + judul 6AM Football Community dipakai di Login dan Daftar", () => {
    expect(KEPALA).toContain('src="/icons/icon-192.png"');
    expect(KEPALA).toContain('alt="Logo 6AM Football Community"');
    expect(KEPALA).toContain("<h2>6AM Football Community</h2>");
    expect(LOGIN).toContain("<KepalaKomunitas />");
    expect(DAFTAR).toContain("<KepalaKomunitas />");
    expect(LOGIN).not.toContain("Team Drawer");
  });

  it("login menautkan ke /daftar dan menangani 403 MENUNGGU_PERSETUJUAN", () => {
    expect(LOGIN).toMatch(/<Link to="\/daftar">Daftar sebagai member<\/Link>/);
    expect(LOGIN).toContain('"MENUNGGU_PERSETUJUAN"');
    expect(LOGIN).toMatch(/status === 403 && data\?\.code === MENUNGGU_PERSETUJUAN_CODE/);
    // 429 tetap dicek lebih dulu.
    expect(LOGIN.indexOf("status === 429")).toBeLessThan(LOGIN.indexOf("status === 403"));
  });

  it("judul tab dan nama PWA tetap Six A.M. Fun Football", () => {
    const html = fs.readFileSync(path.join(ROOT, "frontend", "index.html"), "utf8");
    expect(html).toMatch(/<title>Six A\.M\. Fun Football<\/title>/);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, "frontend", "public", "manifest.webmanifest"), "utf8"),
    );
    expect(manifest.name).toBe("Six A.M. Fun Football");
  });

  it("isian nomor HP memakai inputMode tel dan autocomplete tel", () => {
    expect(DAFTAR).toMatch(/type="tel"\s+inputMode="tel"\s+autoComplete="tel"/);
  });
});

describe("API daftar dan setujui lewat api.js", () => {
  it.each(["DaftarPage.jsx", "LoginPage.jsx", "UserManagementPage.jsx", "KepalaKomunitas.jsx", "daftar.js"])(
    "%s tidak memanggil fetch langsung",
    (f) => {
      const src = hapusKomentar(baca(f));
      expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
      expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
      expect(src).not.toMatch(/["'`]\/api\//);
    },
  );

  it("api.js: endpoint daftar, cek nomor, dan setujui", () => {
    expect(API).toMatch(/apiJson\("\/daftar\/cek-nohp", \{ method: "POST", body: \{ noHp \} \}\)/);
    expect(API).toMatch(/apiJson\("\/daftar", \{\s*method: "POST",\s*body: \{ noHp, nama, posisiDefault, password \},/);
    expect(API).toMatch(/apiJson\(`\/users\/\$\{encodeURIComponent\(id\)\}\/setujui`, \{ method: "POST" \}\)/);
  });

  it("DaftarPage hanya mengirim field allowlist (tanpa role/skillPot/isActive/playerId)", () => {
    const m = DAFTAR.match(/daftarMember\(\{([^}]*)\}\)/);
    expect(m).not.toBeNull();
    const kunci = m[1].split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean).sort();
    expect(kunci).toEqual(["nama", "noHp", "password", "posisiDefault"]);
    for (const f of ["skillPot", "isActive", "playerId"]) expect(DAFTAR, f).not.toContain(f);
  });
});

describe("Kelola User: saring dan tombol Setujui", () => {
  it("saring dibaca dari ?filter=menunggu", () => {
    expect(USER).toContain('const FILTER_MENUNGGU = "menunggu"');
    expect(USER).toMatch(/searchParams\.get\("filter"\) === FILTER_MENUNGGU/);
  });

  it("tombol Setujui hanya di cabang menunggu, dengan ikon setujui dan label aksesibel", () => {
    const i = USER.indexOf("{menunggu ? (", USER.indexOf("aksi-ikon"));
    expect(i).toBeGreaterThan(-1);
    const cabang = USER.slice(i, USER.indexOf(") : (", i));
    expect(cabang).toContain("handleSetujui(user)");
    expect(cabang).toContain('<IkonAksi nama="setujui" />');
    expect(cabang).toContain('title="Setujui pendaftaran"');
    expect(cabang).toContain("aria-label={`Setujui pendaftaran ${user.username}`}");
    expect(USER.split("handleSetujui(user)").length - 1).toBe(1);
    expect(USER).toMatch(/if \(\s*!confirm\(\s*`Setujui pendaftaran/);
  });

  it("tombol Tolak hanya di cabang menunggu, dengan konfirmasi hapus permanen", () => {
    const i = USER.indexOf("{menunggu ? (", USER.indexOf("aksi-ikon"));
    const cabang = USER.slice(i, USER.indexOf(") : (", i));
    expect(cabang).toContain("handleTolak(user)");
    expect(cabang).toContain('<IkonAksi nama="tolak" />');
    expect(cabang).toContain('title="Tolak pendaftaran"');
    expect(cabang).toContain("aria-label={`Tolak pendaftaran ${user.username}`}");
    expect(USER.split("handleTolak(user)").length - 1).toBe(1);
    expect(USER).toContain("confirm(`Pendaftaran ${user.username} akan dihapus permanen. Lanjutkan?`)");
    expect(USER).toMatch(/await tolakUser\(user\.id\)/);
  });

  it("baris menunggu tidak menawarkan aksi berbasis PATCH (peran, aktif/nonaktif, hubungkan/lepas pemain)", () => {
    expect(USER).toContain("disabled={self || menunggu}");
    expect(USER).toContain("{menunggu ? null : user.playerId ? (");
    // Toggle aktif hanya di cabang bukan-menunggu.
    const i = USER.indexOf("{menunggu ? (", USER.indexOf("aksi-ikon"));
    const cabang = USER.slice(i, USER.indexOf(") : (", i));
    expect(cabang).not.toContain("handleToggleActive");
  });

  it("petunjuk cek nomor HP sebelum menyetujui", () => {
    expect(USER).toContain("Pastikan nomor HP benar milik pendaftar (mis. cek lewat WhatsApp) sebelum menyetujui.");
  });

  it("api.js: tolakUser memanggil POST /users/:id/tolak", () => {
    expect(API).toMatch(/export async function tolakUser\(id\)/);
    expect(API).toMatch(/apiJson\(`\/users\/\$\{encodeURIComponent\(id\)\}\/tolak`, \{ method: "POST" \}\)/);
  });

  it("ikon tolak ada di ikonAksi.jsx", () => {
    expect(baca("ikonAksi.jsx")).toMatch(/\n\s+tolak: \(/);
  });

  it("ikon setujui ada di ikonAksi.jsx", () => {
    expect(baca("ikonAksi.jsx")).toMatch(/\n\s+setujui: \(/);
  });
});
