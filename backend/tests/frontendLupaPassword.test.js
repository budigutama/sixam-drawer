/**
 * T2 (rencana docs/rencana/2026-12-23-lupa-password.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendDaftarTunggu.test.js):
 * - Bagian 1: modul murni frontend/src/lupaPassword.js dan saring permintaan reset di saringUser.js.
 * - Bagian 2: api.js dengan fetch tiruan (endpoint publik tanpa token, endpoint admin, reset acak).
 * - Bagian 3: pemeriksaan statis JSX (rute publik, tautan di login, Kelola User, Beranda, tanpa fetch
 *   langsung, tanpa warna hex) dan build di backend/public.
 * Data dummy saja ("Pemain Uji A", nomor 0812000000xx).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  PESAN_PERMINTAAN_TERKIRIM,
  PESAN_TERLALU_BANYAK_PERMINTAAN,
  noHpAkun,
  nomorWhatsApp,
  tautanWhatsAppKe,
  teksPesanPasswordSementara,
} from "../../frontend/src/lupaPassword.js";
import {
  FILTER_MINTA_RESET,
  filterMintaReset,
  hitungPermintaanReset,
  mintaResetPassword,
  saringUserLengkap,
} from "../../frontend/src/saringUser.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

// ===========================================================================
// Bagian 1: modul murni
// ===========================================================================
describe("lupaPassword: nomor WhatsApp", () => {
  it.each([
    ["081200000001", "6281200000001"],
    ["+6281200000001", "6281200000001"],
    ["6281200000001", "6281200000001"],
    [" 0812-0000-0001 ", "6281200000001"],
    ["+62 812 0000 0001", "6281200000001"],
  ])("%s -> %s", (masuk, keluar) => {
    expect(nomorWhatsApp(masuk)).toBe(keluar);
  });

  it.each([null, undefined, "", "abc", "0712345678", "08123", 81200000001, "admin"])("%s -> null", (masuk) => {
    expect(nomorWhatsApp(masuk)).toBeNull();
  });

  it("noHpAkun: noHp pemain dulu, lalu username bila nomor HP, selain itu null", () => {
    expect(noHpAkun("081200000002", "081200000003")).toBe("081200000002");
    expect(noHpAkun(null, "081200000003")).toBe("081200000003");
    expect(noHpAkun("", "pemainuji")).toBeNull();
    expect(noHpAkun(undefined, undefined)).toBeNull();
  });
});

describe("lupaPassword: tautan wa.me dan teks pesan", () => {
  const teks = teksPesanPasswordSementara({
    nama: "Pemain Uji A",
    username: "081200000001",
    passwordSementara: "123456",
    linkAplikasi: "https://contoh.test",
  });

  it("teks berisi sapaan nama, username, password, link aplikasi, dan wajib ganti password", () => {
    expect(teks).toContain("Halo Pemain Uji A,");
    expect(teks).toContain("Username: 081200000001");
    expect(teks).toContain("Password sementara: 123456");
    expect(teks).toContain("https://contoh.test");
    expect(teks).toMatch(/wajib membuat password baru/);
  });

  it("tanpa nama -> sapaan umum; tanpa link -> baris link tidak ada", () => {
    const t = teksPesanPasswordSementara({ nama: null, username: "pemainuji", passwordSementara: "654321" });
    expect(t.startsWith("Halo,")).toBe(true);
    expect(t).toContain("654321");
    expect(t).not.toContain("Login di:");
  });

  it("tautan dengan nomor dinormalisasi ke 62..., teks di-encode", () => {
    const url = tautanWhatsAppKe("081200000001", teks);
    expect(url.startsWith("https://wa.me/6281200000001?text=")).toBe(true);
    expect(decodeURIComponent(url.split("?text=")[1])).toBe(teks);
    expect(tautanWhatsAppKe("+6281200000001", "x")).toBe("https://wa.me/6281200000001?text=x");
  });

  it("nomor null/tidak valid -> wa.me tanpa nomor", () => {
    expect(tautanWhatsAppKe(null, "a b")).toBe("https://wa.me/?text=a%20b");
    expect(tautanWhatsAppKe("pemainuji", "a")).toBe("https://wa.me/?text=a");
  });

  it("pesan tetap sesuai kontrak", () => {
    expect(PESAN_PERMINTAAN_TERKIRIM).toBe(
      "Permintaan terkirim. Admin akan mengirim password baru lewat WhatsApp ke nomor ini."
    );
    expect(PESAN_TERLALU_BANYAK_PERMINTAAN).toMatch(/^Terlalu banyak permintaan, coba lagi nanti/);
  });
});

describe("saringUser: permintaan reset password", () => {
  const USERS = [
    { id: 1, username: "adminuji", permintaanResetMenunggu: false },
    { id: 2, username: "081200000001", permintaanResetMenunggu: true, player: { nama: "Pemain Uji A" } },
    { id: 3, username: "081200000002" },
    { id: 4, username: "081200000003", permintaanResetMenunggu: true, daftarMandiri: true, disetujuiPada: null },
  ];
  const ids = (arr) => arr.map((u) => u.id);

  it("filter ?filter=reset-password", () => {
    expect(FILTER_MINTA_RESET).toBe("reset-password");
    expect(filterMintaReset("reset-password")).toBe(true);
    expect(filterMintaReset("unverified")).toBe(false);
    expect(filterMintaReset(null)).toBe(false);
  });

  it("mintaResetPassword hanya bila permintaanResetMenunggu === true", () => {
    expect(USERS.map(mintaResetPassword)).toEqual([false, true, false, true]);
    expect(mintaResetPassword(null)).toBe(false);
    expect(mintaResetPassword({ permintaanResetMenunggu: "true" })).toBe(false);
  });

  it("hitung dan saring", () => {
    expect(hitungPermintaanReset(USERS)).toBe(2);
    expect(hitungPermintaanReset(null)).toBe(0);
    expect(ids(saringUserLengkap(USERS, "", false, true))).toEqual([2, 4]);
    expect(ids(saringUserLengkap(USERS, "pemain uji", false, true))).toEqual([2]);
    expect(ids(saringUserLengkap(USERS, "", true, true))).toEqual([4]);
    expect(ids(saringUserLengkap(USERS, ""))).toEqual([1, 2, 3, 4]);
  });
});

// ===========================================================================
// Bagian 2: api.js dengan fetch tiruan
// ===========================================================================
function storageTiruan(isi = {}) {
  const map = new Map(Object.entries(isi));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function respons(status, body, headers = {}) {
  const teks = body === undefined ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => JSON.parse(teks),
    clone() {
      return respons(status, body, headers);
    },
  };
}

describe("api.js: lupa password", () => {
  let api;
  let fetchMock;
  let dispatch;
  let session;

  beforeEach(async () => {
    vi.resetModules();
    session = storageTiruan({ authToken: "token-dummy", authUser: JSON.stringify({ id: 1, role: "admin" }) });
    dispatch = vi.fn(() => true);
    vi.stubGlobal("window", {
      sessionStorage: session,
      localStorage: storageTiruan(),
      addEventListener: () => {},
      dispatchEvent: dispatch,
    });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    api = await import("../../frontend/src/api.js");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const panggilan = (i = 0) => {
    const [url, init] = fetchMock.mock.calls[i];
    return {
      url: String(url),
      method: init?.method || "GET",
      body: init?.body ? JSON.parse(init.body) : undefined,
      auth: new Headers(init?.headers).get("Authorization"),
      tanpaToken: init?.tanpaToken,
    };
  };

  it("ajukanLupaPassword: POST /lupa-password {noHp} TANPA Authorization meski ada token", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { pesan: "Permintaan terkirim. Uji." } }));
    await expect(api.ajukanLupaPassword("081200000001")).resolves.toEqual({ pesan: "Permintaan terkirim. Uji." });
    const p = panggilan();
    expect(p.url).toMatch(/\/lupa-password$/);
    expect(p.method).toBe("POST");
    expect(p.body).toEqual({ noHp: "081200000001" });
    expect(p.auth).toBeNull();
    expect(p.tanpaToken).toBeUndefined();
  });

  it("ajukanLupaPassword: 401 tidak menghapus sesi / logout", async () => {
    fetchMock.mockResolvedValueOnce(respons(401, { error: "x" }));
    await expect(api.ajukanLupaPassword("081200000001")).rejects.toMatchObject({ status: 401 });
    expect(session.getItem("authToken")).toBe("token-dummy");
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("ajukanLupaPassword: 400 dan 429 (retryAfter) dilempar", async () => {
    fetchMock.mockResolvedValueOnce(respons(400, { error: "Nomor HP tidak valid." }));
    await expect(api.ajukanLupaPassword("1")).rejects.toMatchObject({ status: 400 });
    fetchMock.mockResolvedValueOnce(respons(429, { error: "Too many", retryAfter: 120 }, { "Retry-After": "120" }));
    await expect(api.ajukanLupaPassword("081200000001")).rejects.toMatchObject({ status: 429, retryAfter: 120 });
  });

  it("ajukanLupaPassword: respons tanpa pesan -> pesan kosong (halaman memakai teks cadangan)", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, {}));
    await expect(api.ajukanLupaPassword("081200000001")).resolves.toEqual({ pesan: "" });
  });

  it("admin: daftar, setujui, tolak permintaan (dengan token)", async () => {
    const item = { id: 9, dibuatPada: "2026-12-23T01:00:00Z", user: { id: 2, username: "081200000001" }, pemain: null };
    fetchMock.mockResolvedValueOnce(respons(200, { data: [item] }));
    await expect(api.getPermintaanResetPassword()).resolves.toEqual([item]);
    expect(panggilan(0)).toMatchObject({ method: "GET", auth: "Bearer token-dummy" });
    expect(panggilan(0).url).toMatch(/\/permintaan-reset-password$/);

    const hasil = { passwordSementara: "123456", username: "081200000001", nama: null, noHp: null };
    fetchMock.mockResolvedValueOnce(respons(200, { data: hasil }));
    await expect(api.setujuiPermintaanReset(9)).resolves.toEqual(hasil);
    expect(panggilan(1).url).toMatch(/\/permintaan-reset-password\/9\/setujui$/);
    expect(panggilan(1)).toMatchObject({ method: "POST", auth: "Bearer token-dummy" });

    fetchMock.mockResolvedValueOnce(respons(200, { data: { id: 9, status: "ditolak" } }));
    await expect(api.tolakPermintaanReset(9)).resolves.toEqual({ id: 9, status: "ditolak" });
    expect(panggilan(2).url).toMatch(/\/permintaan-reset-password\/9\/tolak$/);
  });

  it("resetPasswordUser: manual kirim {password}; acak kirim body tanpa password", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { success: true }));
    await expect(api.resetPasswordUser(2, "password-dummy-baru")).resolves.toEqual({ passwordSementara: null });
    expect(panggilan(0).url).toMatch(/\/users\/2\/reset-password$/);
    expect(panggilan(0).body).toEqual({ password: "password-dummy-baru" });

    fetchMock.mockResolvedValueOnce(respons(200, { success: true, data: { passwordSementara: "654321" } }));
    await expect(api.resetPasswordUser(2)).resolves.toEqual({ passwordSementara: "654321" });
    expect(panggilan(1).body).not.toHaveProperty("password");
  });
});

// ===========================================================================
// Bagian 3: statis
// ===========================================================================
const APP = hapusKomentar(baca("App.jsx"));
const LOGIN = hapusKomentar(baca("LoginPage.jsx"));
const LUPA = hapusKomentar(baca("LupaPasswordPage.jsx"));
const USER = hapusKomentar(baca("UserManagementPage.jsx"));
const BERANDA = hapusKomentar(baca("BerandaPage.jsx"));

function blokRoute(src, p) {
  const re = new RegExp(`<Route\\s+path=\\{?["']${p.replace(/[/]/g, "\\/")}["']\\}?`);
  const m = src.match(re);
  if (!m) return null;
  const sisa = src.slice(m.index + 6);
  const akhir = sisa.search(/<Route[\s>]|<\/Routes>/);
  return src.slice(m.index, m.index + 6 + (akhir < 0 ? sisa.length : akhir));
}

describe("Statis: rute dan halaman /lupa-password", () => {
  it("rute publik ada tepat sekali, tanpa ProtectedRoute, user login dialihkan", () => {
    const blok = blokRoute(APP, "/lupa-password");
    expect(blok).not.toBeNull();
    expect(APP.split('path="/lupa-password"').length - 1).toBe(1);
    expect(blok).toMatch(/<LupaPasswordPage\s*\/>/);
    expect(blok).not.toMatch(/ProtectedRoute/);
    expect(blok).toMatch(/<Navigate to=\{landingFor\(user\)\} replace \/>/);
  });

  it("memakai tata letak halaman login (tanpa sidebar)", () => {
    expect(APP).toMatch(/isLoginPage\s*=[^;]*location\.pathname === "\/lupa-password"/);
  });

  it("halaman login punya tautan Lupa password?", () => {
    expect(LOGIN).toMatch(/<Link to="\/lupa-password">Lupa password\?<\/Link>/);
  });

  it("halaman: logo komunitas, satu isian nomor HP, tombol Kirim permintaan, tautan ke login", () => {
    expect(LUPA).toContain("<KepalaKomunitas />");
    expect(LUPA.match(/<input\b/g)).toHaveLength(1);
    expect(LUPA).toContain('type="tel"');
    expect(LUPA).toContain("Kirim permintaan");
    expect(LUPA).toContain('to="/login"');
    expect(LUPA).toContain("ajukanLupaPassword(");
    expect(LUPA).toContain("pesan || PESAN_PERMINTAAN_TERKIRIM");
    expect(LUPA).toMatch(/status === 429\) return PESAN_TERLALU_BANYAK_PERMINTAAN/);
    // Form disembunyikan setelah terkirim.
    expect(LUPA).toMatch(/\{terkirim \? \(/);
    for (const f of ["password-sementara", "passwordSementara", "getToken"]) expect(LUPA, f).not.toContain(f);
  });

  it("api.js: endpoint publik memakai tanpaToken, endpoint admin dengan path kontrak", () => {
    const API = hapusKomentar(baca("api.js"));
    expect(API).toMatch(/apiJson\("\/lupa-password", \{ method: "POST", body: \{ noHp \}, tanpaToken: true \}\)/);
    expect(API).toMatch(/const token = tanpaToken \? null : getToken\(\);/);
    for (const nama of [
      "ajukanLupaPassword",
      "getPermintaanResetPassword",
      "setujuiPermintaanReset",
      "tolakPermintaanReset",
      "resetPasswordUser",
    ]) {
      expect(API).toMatch(new RegExp(`export async function ${nama}\\(`));
    }
  });
});

describe("Statis: Kelola User dan Beranda", () => {
  it("Kelola User: saring, badge, Setujui/Tolak dengan konfirmasi, modal password + WhatsApp", () => {
    expect(USER).toContain('const hanyaMintaReset = filterMintaReset(searchParams.get("filter"));');
    expect(USER).toMatch(/aria-pressed=\{hanyaMintaReset\}\s+onClick=\{toggleMintaReset\}\s*>\s*Minta reset password/);
    expect(USER).toContain("hitungPermintaanReset(users)");
    expect(USER).toMatch(/className="badge badge-peringatan"[\s\S]{0,500}>\s*Minta reset password\s*<\/span>/);
    expect(USER).toContain("getPermintaanResetPassword()");
    for (const fn of ["handleSetujuiReset", "handleTolakReset"]) {
      const i = USER.indexOf(`const ${fn} = async`);
      expect(i, fn).toBeGreaterThan(-1);
      expect(USER.slice(i, i + 400), fn).toContain("confirm(");
    }
    expect(USER).toContain("setujuiPermintaanReset(permintaan.id)");
    expect(USER).toContain("tolakPermintaanReset(permintaan.id)");
    expect(USER).toContain("Buat password acak 6 digit");
    expect(USER).toContain("resetPasswordUser(target.id)");
    expect(USER).toContain("{sandiSementara.passwordSementara}");
    expect(USER).toContain("Kirim via WhatsApp");
    expect(USER).toContain("linkAplikasi: window.location.origin");
    expect(USER).toMatch(/tautanWhatsAppKe\(\s*sandiSementara\.noHp/);
    expect(USER).toContain('rel="noopener noreferrer"');
  });

  it("Beranda admin: jumlah permintaan reset di Perlu tindakan, tautan ke saring Kelola User", () => {
    expect(BERANDA).toContain("mintaReset: hitungPermintaanReset(users)");
    expect(BERANDA).toContain("permintaan reset password");
    expect(BERANDA).toContain('to="/users?filter=reset-password"');
  });

  it.each(["LupaPasswordPage.jsx", "lupaPassword.js", "UserManagementPage.jsx", "LoginPage.jsx"])(
    "%s tanpa fetch langsung, tanpa URL /api, tanpa warna hex",
    (f) => {
      const src = hapusKomentar(baca(f));
      expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
      expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
      expect(src).not.toMatch(/["'`]\/api\//);
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src).not.toMatch(/style=\{/);
    }
  );

  it("CSS lupa password memakai token warna, bukan hex", () => {
    const css = baca("App.css");
    const i = css.indexOf("/* --- Lupa password (rencana 2026-12-23)");
    expect(i).toBeGreaterThan(-1);
    const blok = css.slice(i, css.indexOf("\n/* ---", i + 10) > -1 ? css.indexOf("\n/* ---", i + 10) : undefined);
    expect(blok).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(blok).toMatch(/var\(--warna-/);
  });
});

describe("Statis: build", () => {
  it("backend/public memuat bundle yang berisi halaman lupa password", () => {
    const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
    const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
    const m = html.match(/assets\/(index-[\w-]+\.js)/);
    expect(m).not.toBeNull();
    const js = fs.readFileSync(path.join(pub, "assets", m[1]), "utf8");
    expect(js).toContain("/lupa-password");
    expect(js).toContain("/permintaan-reset-password");
    expect(js).toContain("Buat password acak 6 digit");
  });
});
