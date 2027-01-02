/**
 * T2 (rencana docs/rencana/2026-12-19-daftar-member-mandiri.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendDrawingBeranda.test.js):
 * - Bagian 1: frontend/src/daftar.js (validasi nomor HP, isian, teks 429), diimpor langsung (ESM).
 *   Normalisasi nomor HP dibandingkan dengan backend/services/nomorHp.js.
 * - Bagian 2: helper status akun dan saring "Unverified" di frontend/src/saringUser.js,
 *   status member di frontend/src/statusAkun.js, email di frontend/src/email.js
 *   (rencana 2026-12-20, dibandingkan dengan backend/services/statusAkun.js dan emailPemain.js).
 * - Bagian 3: cek statis teks App.jsx, LoginPage.jsx, DaftarPage.jsx, UserManagementPage.jsx, api.js,
 *   serta tombol daftar event / pesan merchandise untuk akun belum terverifikasi.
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
import {
  FILTER_UNVERIFIED,
  LABEL_STATUS_USER,
  filterUnverified,
  hitungPerluVerifikasi,
  perluVerifikasi,
  saringUserLengkap,
  statusUser,
} from "../../frontend/src/saringUser.js";
import {
  ALASAN_BELUM_TERVERIFIKASI,
  KODE_BELUM_TERVERIFIKASI,
  PESAN_BELUM_TERVERIFIKASI,
  belumTerverifikasi,
  galatBelumTerverifikasi,
} from "../../frontend/src/statusAkun.js";
import { MAKS_EMAIL, PESAN_EMAIL_TIDAK_VALID, cekEmail, normalisasiEmail } from "../../frontend/src/email.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const nomorHpBackend = require("../services/nomorHp");
const statusAkunBackend = require("../services/statusAkun");
const emailBackend = require("../services/emailPemain");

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

// --- Bagian 2: saringUser.js, statusAkun.js, email.js ---

describe("saringUser.js: status akun dan saring Unverified", () => {
  const T = "2026-12-20T00:00:00.000Z";
  const USERS = [
    { id: 1, username: "admin.uji", isActive: true, daftarMandiri: false, disetujuiPada: null, status: "aktif" },
    { id: 2, username: "081200000001", isActive: true, daftarMandiri: true, disetujuiPada: null, status: "unverified", player: { nama: "Pemain Uji" } },
    { id: 3, username: "081200000002", isActive: true, daftarMandiri: true, disetujuiPada: T, status: "aktif" },
    { id: 4, username: "081200000003", isActive: false, daftarMandiri: true, disetujuiPada: null, status: "nonaktif", player: { nama: "Pemain Dua" } },
    { id: 5, username: "member.uji", isActive: false, daftarMandiri: false, disetujuiPada: null, status: "nonaktif" },
  ];
  const ids = (arr) => arr.map((u) => u.id);

  it("perluVerifikasi = daftarMandiri && !disetujuiPada, aktif maupun nonaktif", () => {
    expect(USERS.map(perluVerifikasi)).toEqual([false, true, false, true, false]);
    expect(perluVerifikasi(null)).toBe(false);
    expect(perluVerifikasi({ daftarMandiri: "true", disetujuiPada: null })).toBe(false);
    expect(hitungPerluVerifikasi(USERS)).toBe(2);
    expect(hitungPerluVerifikasi(null)).toBe(0);
  });

  it("statusUser memakai status dari server", () => {
    expect(USERS.map(statusUser)).toEqual(["aktif", "unverified", "aktif", "nonaktif", "nonaktif"]);
    expect(LABEL_STATUS_USER).toEqual({ unverified: "Unverified", aktif: "Aktif", nonaktif: "Nonaktif" });
  });

  it("tanpa status dari server, statusUser sama dengan backend statusAkun", () => {
    const contoh = [
      { isActive: true, daftarMandiri: true, disetujuiPada: null },
      { isActive: true, daftarMandiri: true },
      { isActive: true, daftarMandiri: true, disetujuiPada: T },
      { isActive: true, daftarMandiri: false, disetujuiPada: null },
      { isActive: false, daftarMandiri: true, disetujuiPada: null },
      { isActive: false, daftarMandiri: false },
      { daftarMandiri: true },
      { isActive: true, daftarMandiri: true, status: "lain" },
    ];
    for (const u of contoh) expect(statusUser(u), JSON.stringify(u)).toBe(statusAkunBackend.statusAkun(u));
    for (const u of contoh) {
      expect(perluVerifikasi(u), JSON.stringify(u)).toBe(statusAkunBackend.belumDiverifikasi(u));
    }
    expect(statusUser(null)).toBe("nonaktif");
  });

  it("?filter=unverified, dan alias lama ?filter=menunggu", () => {
    expect(FILTER_UNVERIFIED).toBe("unverified");
    expect(filterUnverified("unverified")).toBe(true);
    expect(filterUnverified("menunggu")).toBe(true);
    for (const x of [null, undefined, "", "aktif", "UNVERIFIED"]) expect(filterUnverified(x), String(x)).toBe(false);
  });

  it("saringUserLengkap menggabungkan kata kunci dan saring Unverified", () => {
    expect(ids(saringUserLengkap(USERS, ""))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(saringUserLengkap(USERS, "", true))).toEqual([2, 4]);
    expect(ids(saringUserLengkap(USERS, "dua", true))).toEqual([4]);
    expect(ids(saringUserLengkap(USERS, "admin", true))).toEqual([]);
    expect(ids(saringUserLengkap(undefined, "", true))).toEqual([]);
  });
});

describe("statusAkun.js: member belum terverifikasi", () => {
  it("hanya terverifikasi === false yang dianggap belum terverifikasi", () => {
    expect(belumTerverifikasi({ terverifikasi: false })).toBe(true);
    expect(belumTerverifikasi({ terverifikasi: true })).toBe(false);
    // Sesi lama tanpa field: dianggap terverifikasi (server tetap penentu).
    expect(belumTerverifikasi({ role: "user" })).toBe(false);
    expect(belumTerverifikasi(null)).toBe(false);
    expect(belumTerverifikasi({ terverifikasi: "false" })).toBe(false);
  });

  it("kode dan pesan sama dengan server; banner berisi alasan lengkap", () => {
    expect(KODE_BELUM_TERVERIFIKASI).toBe(statusAkunBackend.KODE_BELUM_TERVERIFIKASI);
    expect(PESAN_BELUM_TERVERIFIKASI).toBe(
      "Akun Anda belum diverifikasi admin. Anda belum bisa mendaftar event dan memesan merchandise. " +
        "Hubungi admin untuk verifikasi.",
    );
    expect(ALASAN_BELUM_TERVERIFIKASI).toBe("Akun belum diverifikasi");
  });

  it("galatBelumTerverifikasi hanya untuk 403 dengan code BELUM_TERVERIFIKASI", () => {
    expect(galatBelumTerverifikasi({ status: 403, data: { code: "BELUM_TERVERIFIKASI" } })).toBe(true);
    expect(galatBelumTerverifikasi({ status: 403, data: { code: "MUST_CHANGE_PASSWORD" } })).toBe(false);
    expect(galatBelumTerverifikasi({ status: 409, data: { code: "BELUM_TERVERIFIKASI" } })).toBe(false);
    expect(galatBelumTerverifikasi(null)).toBe(false);
  });
});

describe("email.js: cermin backend/services/emailPemain.js", () => {
  const versiFrontend = (c) => {
    const frontend = normalisasiEmail(c);
    // Frontend: "" = kosong (backend null), null = tidak valid (backend melempar 400).
    return frontend === null ? "GALAT" : frontend === "" ? null : frontend;
  };

  it("hasil sama dengan backend untuk contoh-contoh ini", () => {
    const contoh = [
      "",
      "   ",
      "pemain.uji@contoh.com",
      "  Pemain.Uji@Contoh.COM  ",
      "a@b.co",
      "tanpa-at.contoh.com",
      "a@b",
      "a @b.com",
      "a@@b.com",
      "@contoh.com",
      `${"a".repeat(MAKS_EMAIL - 10)}@contoh.id`,
      `${"a".repeat(MAKS_EMAIL)}@contoh.id`,
      null,
      undefined,
    ];
    for (const c of contoh) {
      let backend;
      try {
        backend = emailBackend.normalisasiEmail(c);
      } catch {
        backend = "GALAT";
      }
      expect(versiFrontend(c), String(c)).toBe(backend);
    }
  });

  it("cekEmail: kosong boleh, tidak valid -> pesan server", () => {
    expect(cekEmail("")).toBe("");
    expect(cekEmail(undefined)).toBe("");
    expect(cekEmail("pemain.uji@contoh.com")).toBe("");
    expect(cekEmail("bukan-email")).toBe(PESAN_EMAIL_TIDAK_VALID);
    expect(cekEmail(123)).toBe(PESAN_EMAIL_TIDAK_VALID);
    expect(PESAN_EMAIL_TIDAK_VALID).toBe("Email tidak valid.");
    expect(MAKS_EMAIL).toBe(254);
  });
});

// --- Bagian 3: statis ---

const APP = hapusKomentar(baca("App.jsx"));
const LOGIN = hapusKomentar(baca("LoginPage.jsx"));
const DAFTAR = hapusKomentar(baca("DaftarPage.jsx"));
const KEPALA = hapusKomentar(baca("KepalaKomunitas.jsx"));
const USER = hapusKomentar(baca("UserManagementPage.jsx"));
const API = hapusKomentar(baca("api.js"));
const BERANDA = hapusKomentar(baca("BerandaPage.jsx"));
const PROFIL = hapusKomentar(baca("ProfilePage.jsx"));
const DETAIL = hapusKomentar(baca("EventDetailPage.jsx"));
const EVENTS = hapusKomentar(baca("EventManagementPage.jsx"));
const MERCH = hapusKomentar(baca("MerchandisePage.jsx"));
const BANNER = hapusKomentar(baca("BannerBelumTerverifikasi.jsx"));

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

  it("login menautkan ke /daftar; penanganan 403 MENUNGGU_PERSETUJUAN sudah dihapus", () => {
    expect(LOGIN).toMatch(/<Link to="\/daftar">Daftar sebagai member<\/Link>/);
    // Hanya code klaim pemain (rencana 2026-12-28, K3) yang boleh ditangani; pesannya di statusAkun.js.
    expect(LOGIN).not.toMatch(/(?<!KLAIM_)MENUNGGU_PERSETUJUAN|menunggu persetujuan/i);
    expect(LOGIN).not.toContain("status === 403");
    expect(LOGIN).toContain("status === 429");
  });

  it("judul tab, nama PWA, dan judul aplikasi memakai 6AM Football Community", () => {
    const html = fs.readFileSync(path.join(ROOT, "frontend", "index.html"), "utf8");
    expect(html).toMatch(/<title>6AM Football Community<\/title>/);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, "frontend", "public", "manifest.webmanifest"), "utf8"),
    );
    expect(manifest.name).toBe("6AM Football Community");
    expect(APP).toContain('<span className="topbar-title">6AM Football Community</span>');
    expect(APP).toContain('<span className="sidebar-title">6AM Football Community</span>');
    expect(APP).toContain('alt="6AM Football Community"');
  });

  it("isian nomor HP memakai inputMode tel dan autocomplete tel", () => {
    expect(DAFTAR).toMatch(/type="tel"\s+inputMode="tel"\s+autoComplete="tel"/);
  });

  it("isian email opsional memakai type/inputMode/autocomplete email dan dicek cekEmail", () => {
    expect(DAFTAR).toMatch(/type="email"\s+inputMode="email"\s+autoComplete="email"/);
    expect(DAFTAR).toContain("Email (opsional)");
    expect(DAFTAR).toMatch(/cekIsianDaftar\([^)]*\) \|\| cekEmail\(email\)/);
    expect(DAFTAR).toContain("email: normalisasiEmail(email) || undefined");
  });

  it("layar sukses: bisa langsung login, event dan PO menunggu verifikasi", () => {
    expect(DAFTAR).toContain("Akun sudah dibuat dan bisa langsung login dengan username:");
    expect(DAFTAR).toContain("Untuk ikut event dan PO, tunggu verifikasi admin.");
    // Hanya layar sukses daftar biasa; layar klaim pemain (rencana 2026-12-28, K3) memang menunggu persetujuan.
    const selesai = DAFTAR.slice(DAFTAR.indexOf('langkah === "selesai"'), DAFTAR.indexOf("} else if", DAFTAR.indexOf('langkah === "selesai"')));
    expect(selesai).toContain("Akun sudah dibuat dan bisa langsung login dengan username:");
    expect(selesai).not.toMatch(/menunggu persetujuan|Setelah disetujui/i);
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
    expect(API).toMatch(/const body = \{ noHp, nama, posisiDefault, password \};\s*if \(email\) body\.email = email;/);
    expect(API).toMatch(/apiJson\("\/daftar", \{ method: "POST", body \}\)/);
    expect(API).toMatch(/apiJson\(`\/users\/\$\{encodeURIComponent\(id\)\}\/setujui`, \{ method: "POST" \}\)/);
  });

  it("DaftarPage hanya mengirim field allowlist (tanpa role/skillPot/isActive/playerId)", () => {
    const m = DAFTAR.match(/daftarMember\(\{([^}]*)\}\)/);
    expect(m).not.toBeNull();
    const kunci = m[1].split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean).sort();
    expect(kunci).toEqual(["email", "nama", "noHp", "password", "posisiDefault"]);
    for (const f of ["skillPot", "isActive", "playerId"]) expect(DAFTAR, f).not.toContain(f);
  });
});

describe("Kelola User: status, saring Unverified, tombol Verifikasi", () => {
  it("saring dibaca dari ?filter= lewat filterUnverified (unverified, alias menunggu)", () => {
    expect(USER).toMatch(/const hanyaUnverified = filterUnverified\(searchParams\.get\("filter"\)\)/);
    expect(USER).toContain("next.set(\"filter\", FILTER_UNVERIFIED)");
    expect(USER).not.toMatch(/Menunggu persetujuan|menungguPersetujuan/);
  });

  it("chip saring Unverified dengan jumlah dari hitungPerluVerifikasi", () => {
    expect(USER).toMatch(/aria-pressed=\{hanyaUnverified\}\s+onClick=\{toggleUnverified\}\s*>\s*Unverified/);
    expect(USER).toContain("hitungPerluVerifikasi(users)");
    expect(USER).toContain("saringUserLengkap(users, cari, hanyaUnverified, hanyaMintaReset)");
  });

  it("kolom Status: badge dari statusUser + LABEL_STATUS_USER", () => {
    expect(USER).toContain("const status = statusUser(user);");
    expect(USER).toContain("{LABEL_STATUS_USER[status]}");
    expect(USER).toMatch(/\[STATUS_USER\.UNVERIFIED\]: "badge badge-peringatan"/);
    expect(USER).toMatch(/\[STATUS_USER\.AKTIF\]: "badge badge-sukses"/);
    expect(USER).toMatch(/\[STATUS_USER\.NONAKTIF\]: "badge badge-netral"/);
  });

  const cabangVerifikasi = () => {
    const i = USER.indexOf("{belumVerifikasi && (", USER.indexOf("aksi-ikon"));
    expect(i).toBeGreaterThan(-1);
    return USER.slice(i, USER.indexOf("</>", i));
  };

  it("tombol Verifikasi hanya di cabang belumVerifikasi, dengan ikon dan label aksesibel", () => {
    const cabang = cabangVerifikasi();
    expect(cabang).toContain("handleVerifikasi(user)");
    expect(cabang).toContain('<IkonAksi nama="verifikasi" />');
    expect(cabang).toContain('title="Verifikasi akun"');
    expect(cabang).toContain("aria-label={`Verifikasi akun ${user.username}`}");
    expect(USER.split("handleVerifikasi(user)").length - 1).toBe(1);
    expect(USER).toMatch(/if \(\s*!confirm\(\s*`Verifikasi akun/);
    expect(USER).toContain("await setujuiUser(user.id)");
    expect(USER).toContain("const belumVerifikasi = perluVerifikasi(user);");
  });

  it("tombol Tolak hanya di cabang belumVerifikasi, dengan konfirmasi hapus permanen", () => {
    const cabang = cabangVerifikasi();
    expect(cabang).toContain("handleTolak(user)");
    expect(cabang).toContain('<IkonAksi nama="tolak" />');
    expect(cabang).toContain('title="Tolak pendaftaran"');
    expect(cabang).toContain("aria-label={`Tolak pendaftaran ${user.username}`}");
    expect(USER.split("handleTolak(user)").length - 1).toBe(1);
    expect(USER).toContain("confirm(`Pendaftaran ${user.username} akan dihapus permanen. Lanjutkan?`)");
    expect(USER).toMatch(/await tolakUser\(user\.id\)/);
  });

  it("toggle aktif/nonaktif tersedia untuk semua baris; peran dan hubungkan/lepas pemain tidak untuk belum diverifikasi", () => {
    expect(cabangVerifikasi()).not.toContain("handleToggleActive");
    expect(USER.split("onClick={() => handleToggleActive(user)}").length - 1).toBe(1);
    // Toggle berada di luar cabang belumVerifikasi (bukan bagian dari ternary).
    expect(USER).not.toMatch(/belumVerifikasi \? \(\s*<>/);
    expect(USER).toContain("disabled={self || belumVerifikasi}");
    expect(USER).toContain('"Verifikasi akun dulu untuk mengubah peran"');
    expect(USER).toContain("{belumVerifikasi ? null : user.playerId ? (");
  });

  it("petunjuk cek nomor HP sebelum memverifikasi", () => {
    expect(USER).toContain("Pastikan nomor HP benar milik pendaftar (mis. cek lewat WhatsApp) sebelum memverifikasi.");
  });

  it("api.js: tolakUser memanggil POST /users/:id/tolak", () => {
    expect(API).toMatch(/export async function tolakUser\(id\)/);
    expect(API).toMatch(/apiJson\(`\/users\/\$\{encodeURIComponent\(id\)\}\/tolak`, \{ method: "POST" \}\)/);
  });

  it("ikon tolak dan verifikasi ada di ikonAksi.jsx (setujui sudah diganti)", () => {
    const ikon = baca("ikonAksi.jsx");
    expect(ikon).toMatch(/\n\s+tolak: \(/);
    expect(ikon).toMatch(/\n\s+verifikasi: \(/);
    expect(ikon).not.toMatch(/\n\s+setujui: \(/);
  });
});

describe("Member belum terverifikasi: sesi, banner, tombol nonaktif", () => {
  it("api.js: 403 BELUM_TERVERIFIKASI menandai sesi, bukan logout", () => {
    const blok = API.slice(API.indexOf("export async function apiFetch"), API.indexOf("export async function apiJson"));
    expect(blok).toMatch(
      /if \(data\?\.code === MUST_CHANGE_PASSWORD_CODE\) \{\s*markMustChangePassword\(\);\s*\} else if \(data\?\.code === KODE_BELUM_TERVERIFIKASI\) \{\s*markBelumTerverifikasi\(\);\s*\}/,
    );
    // Hanya 401 yang menghapus sesi.
    expect(blok.split("clearSession()").length - 1).toBe(1);
    expect(blok).toMatch(/if \(res\.status === 401 && token\) \{\s*clearSession\(\);/);
    const tandai = API.slice(API.indexOf("function markBelumTerverifikasi"), API.indexOf("export function useCurrentUser"));
    expect(tandai).toContain("setSession(null, { ...user, terverifikasi: false })");
    expect(tandai).not.toMatch(/clearSession|LOGOUT_EVENT/);
  });

  it("App.jsx menyegarkan /me saat dimuat dan saat aplikasi kembali terlihat", () => {
    expect(APP).toContain("segarkanSesi()");
    expect(APP).toMatch(/addEventListener\("visibilitychange", onTerlihat\)/);
    expect(APP).toMatch(/removeEventListener\("visibilitychange", onTerlihat\)/);
    const fn = API.slice(API.indexOf("export async function segarkanSesi"));
    expect(fn).toMatch(/apiJson\("\/me"\)/);
  });

  it("banner dipakai di Beranda member dan Profil Saya", () => {
    expect(BANNER).toContain("{PESAN_BELUM_TERVERIFIKASI}");
    expect(BERANDA).toMatch(/\{belumVerifikasi && <BannerBelumTerverifikasi \/>\}/);
    expect(PROFIL).toMatch(/\{belumTerverifikasi\(user\) && <BannerBelumTerverifikasi \/>\}/);
  });

  it("tombol Daftar event nonaktif untuk akun belum terverifikasi (detail event dan daftar event)", () => {
    for (const [nama, src] of [["EventDetailPage", DETAIL], ["EventManagementPage", EVENTS]]) {
      expect(src, nama).toContain("const belumVerifikasi = belumTerverifikasi(user);");
      expect(src, nama).toMatch(/disabled=\{(mengirim|loading) \|\| belumVerifikasi \|\| poinKurang/);
      expect(src, nama).toContain("ALASAN_BELUM_TERVERIFIKASI");
      expect(src, nama).toContain("PESAN_BELUM_TERVERIFIKASI");
    }
  });

  it("tombol Pesan merchandise nonaktif untuk akun belum terverifikasi", () => {
    expect(MERCH).toContain("const belumVerifikasi = belumTerverifikasi(user);");
    expect(MERCH).toContain("disabled={busy || belumVerifikasi}");
    expect(MERCH).toContain("belumVerifikasi={belumVerifikasi}");
    expect(MERCH).toContain("{belumVerifikasi ? ALASAN_BELUM_TERVERIFIKASI : \"Pesan\"}");
  });

  it("Beranda: event terbuka diberi alasan 'Akun belum diverifikasi'", () => {
    expect(BERANDA).toContain("(belumVerifikasi ? ALASAN_BELUM_TERVERIFIKASI : null)");
  });

  it("Profil Saya menampilkan email sendiri (atau -)", () => {
    expect(PROFIL).toContain("<strong>Email:</strong> {profile.email || \"-\"}");
  });
});
