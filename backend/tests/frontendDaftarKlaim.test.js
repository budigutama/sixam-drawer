/**
 * T6 (penguji), sisi frontend klaim pemain (docs/rencana/2026-12-28-daftar-klaim-nohp.md, 4a K1-K9, D6).
 * Frontend tidak punya runner tes; modul murni diimpor langsung (ESM), halaman dicek statis.
 * - Nomor HP / username tidak pernah masuk URL (hanya `location.state`).
 * - Semua panggilan lewat api.js; body klaim dan lengkapi pemain hanya kolom allowlist.
 * - Layar klaim tidak merender data pemain; cekNoHpDaftar hanya meneruskan dua boolean.
 * - Tanpa warna hex di style={{}}; build tersalin di backend/public memuat teks layar baru.
 * Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { cekPasswordDaftar, MIN_PASSWORD_DAFTAR } from "../../frontend/src/daftar.js";
import { klaimMenunggu, klaimNomorBerbeda, perluVerifikasi, permintaanAkunKlaim } from "../../frontend/src/saringUser.js";
import { KODE_KLAIM_MENUNGGU_PERSETUJUAN, PESAN_KLAIM_MENUNGGU_PERSETUJUAN } from "../../frontend/src/statusAkun.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const statusAkunBackend = require("../services/statusAkun");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = path.join(ROOT, "frontend", "src");
const PUBLIC = path.join(ROOT, "backend", "public");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

const DAFTAR = hapusKomentar(baca("DaftarPage.jsx"));
const LOGIN = hapusKomentar(baca("LoginPage.jsx"));
const LUPA = hapusKomentar(baca("LupaPasswordPage.jsx"));
const PROFIL = hapusKomentar(baca("ProfilePage.jsx"));
const USER = hapusKomentar(baca("UserManagementPage.jsx"));
const APP = hapusKomentar(baca("App.jsx"));
const API = hapusKomentar(baca("api.js"));
const CSS = fs.readFileSync(path.join(SRC, "App.css"), "utf8");
const PANDUAN = fs.readFileSync(path.join(ROOT, "docs", "panduan", "panduan-admin.html"), "utf8");
const HALAMAN = { DaftarPage: DAFTAR, LoginPage: LOGIN, LupaPasswordPage: LUPA, ProfilePage: PROFIL, UserManagementPage: USER };

/** Isi fungsi yang diekspor dari api.js (sampai fungsi export berikutnya). */
function fungsiApi(nama) {
  const awal = API.indexOf(`export async function ${nama}(`);
  expect(awal, nama).toBeGreaterThanOrEqual(0);
  const sisa = API.slice(awal + 10);
  const akhir = sisa.search(/\nexport /);
  return API.slice(awal, akhir === -1 ? undefined : awal + 10 + akhir);
}

/** Cabang JSX `langkah === "<nama>"` di DaftarPage sampai cabang berikutnya. */
function cabangDaftar(nama) {
  const awal = DAFTAR.indexOf(`langkah === "${nama}") {`);
  expect(awal, nama).toBeGreaterThanOrEqual(0);
  const sisa = DAFTAR.slice(awal + 1);
  const akhir = sisa.search(/\} else (if )?[({]/);
  return DAFTAR.slice(awal, awal + 1 + akhir);
}

// ---------------------------------------------------------------------------
describe("modul murni klaim", () => {
  it("kode klaim frontend sama dengan backend", () => {
    expect(KODE_KLAIM_MENUNGGU_PERSETUJUAN).toBe(statusAkunBackend.KODE_KLAIM_MENUNGGU);
    expect(PESAN_KLAIM_MENUNGGU_PERSETUJUAN).toMatch(/menunggu persetujuan admin/i);
  });

  it("saringUser.klaimMenunggu: hanya akun belum diverifikasi dengan klaimPemain === true", () => {
    const unverified = { isActive: true, daftarMandiri: true, disetujuiPada: null, status: "unverified" };
    const kasus = [
      [{ ...unverified, klaimPemain: true }],
      [{ ...unverified, klaimPemain: false }],
      [{ ...unverified, klaimPemain: "true" }],
      [{ ...unverified, klaimPemain: 1 }],
      [{ ...unverified }],
      [{ isActive: true, daftarMandiri: true, disetujuiPada: "2026-12-28T00:00:00Z", status: "aktif", klaimPemain: true }],
      [{ isActive: true, daftarMandiri: false, disetujuiPada: null, status: "aktif", klaimPemain: true }],
      [null],
      [undefined],
    ];
    for (const [u] of kasus) {
      const harap = Boolean(u) && perluVerifikasi(u) && u.klaimPemain === true;
      expect(klaimMenunggu(u), JSON.stringify(u)).toBe(harap);
    }
    expect(klaimMenunggu({ ...unverified, klaimPemain: true })).toBe(true);
    expect(klaimMenunggu({ ...unverified, klaimPemain: "true" })).toBe(false);
  });

  it("cekPasswordDaftar: minimal, ulangi, tipe salah", () => {
    const p = "p".repeat(MIN_PASSWORD_DAFTAR);
    expect(cekPasswordDaftar({ password: p, ulangiPassword: p })).toBe("");
    expect(cekPasswordDaftar({ password: p.slice(1), ulangiPassword: p.slice(1) })).not.toBe("");
    expect(cekPasswordDaftar({ password: p, ulangiPassword: p + "x" })).not.toBe("");
    expect(cekPasswordDaftar({ password: ["x".repeat(20)], ulangiPassword: ["x".repeat(20)] })).not.toBe("");
    expect(cekPasswordDaftar()).not.toBe("");
  });
});

// ---------------------------------------------------------------------------
describe("nomor HP dan username tidak masuk URL", () => {
  it.each(Object.keys(HALAMAN))("%s: tanpa query ?noHp / ?username / ?pesan dan tanpa useSearchParams untuk nomor", (nama) => {
    const src = HALAMAN[nama];
    expect(src).not.toMatch(/[?&](noHp|username|nohp|nomor|pesan)=/i);
    expect(src).not.toMatch(/location\.search/);
    if (nama !== "UserManagementPage") expect(src).not.toMatch(/useSearchParams/);
  });

  it("DaftarPage: tautan Masuk / Lupa password membawa nomor lewat state, `to` tanpa nomor", () => {
    expect(DAFTAR).toMatch(/to="\/login"\s+state=\{\{\s*username:\s*nomorKanonik\s*\}\}/);
    expect(DAFTAR).toMatch(/to="\/lupa-password"\s+state=\{\{\s*noHp:\s*nomorKanonik\s*\}\}/);
    // no template-string `to` (a number could be appended to the path)
    expect(DAFTAR).not.toMatch(/to=\{`/);
    expect(DAFTAR).not.toMatch(/navigate\(/);
  });

  it("LoginPage / LupaPasswordPage membaca isian awal dari location.state (string saja)", () => {
    expect(LOGIN).toMatch(/teksState\(location\.state, "username"\)/);
    expect(LOGIN).toMatch(/typeof nilai === "string"/);
    expect(LUPA).toMatch(/typeof location\.state\?\.noHp === "string"/);
  });

  it("App.jsx: pesan logout klaim lewat state, bukan URL", () => {
    expect(APP).toMatch(/navigate\("\/login", pesan \? \{ replace: true, state: \{ pesan \} \}/);
    expect(APP).not.toMatch(/\/login\?/);
  });

  it("password tidak pernah dibawa di state navigasi atau URL", () => {
    for (const [nama, src] of Object.entries(HALAMAN)) {
      expect(src, nama).not.toMatch(/state=\{\{[^}]*password/i);
      expect(src, nama).not.toMatch(/state:\s*\{[^}]*password/i);
    }
  });
});

// ---------------------------------------------------------------------------
describe("panggilan API lewat api.js", () => {
  it.each(Object.keys(HALAMAN))("%s: tanpa fetch()/axios/XMLHttpRequest langsung", (nama) => {
    const src = HALAMAN[nama];
    expect(src).not.toMatch(/\bfetch\(/);
    expect(src).not.toMatch(/axios|XMLHttpRequest/);
    expect(src).not.toMatch(/["'`]\/api\/daftar/);
  });

  it("DaftarPage mengimpor klaimAkunPemain dan cekNoHpDaftar dari ./api", () => {
    expect(DAFTAR).toMatch(/import \{[^}]*\bklaimAkunPemain\b[^}]*\} from "\.\/api"/);
    expect(DAFTAR).toMatch(/import \{[^}]*\bcekNoHpDaftar\b[^}]*\} from "\.\/api"/);
  });

  it("api.js klaimAkunPemain: POST /daftar/klaim dengan body persis { noHp, password }", () => {
    const f = fungsiApi("klaimAkunPemain");
    expect(f).toMatch(/apiJson\("\/daftar\/klaim", \{ method: "POST", body: \{ noHp, password \} \}\)/);
    expect(f).not.toMatch(/\.\.\./); // no spread of caller data into the body
    expect(f).not.toMatch(/playerId|role|nama|username/);
  });

  it("DaftarPage memanggil klaimAkunPemain hanya dengan noHp (dinormalisasi) dan password", () => {
    const m = DAFTAR.match(/klaimAkunPemain\(\{([^}]*)\}\)/);
    expect(m).toBeTruthy();
    const kunci = m[1].split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean).sort();
    expect(kunci).toEqual(["noHp", "password"]);
  });

  it("api.js cekNoHpDaftar: hanya dua boolean; bisaKlaim hanya bila terdaftar", () => {
    const f = fungsiApi("cekNoHpDaftar");
    expect(f).toMatch(/return \{ terdaftar, bisaKlaim: terdaftar && data\?\.bisaKlaim === true \}/);
    expect(f).not.toMatch(/return data\b/);
  });

  it("api.js lengkapiDataPemain: body hanya nama, posisiDefault, email opsional", () => {
    const f = fungsiApi("lengkapiDataPemain");
    expect(f).toMatch(/const body = \{ nama, posisiDefault \}/);
    expect(f).toMatch(/if \(email\) body\.email = email/);
    expect(f).toMatch(/apiJson\("\/me\/pemain", \{ method: "POST", body \}\)/);
    expect(f).not.toMatch(/noHp|skillPot|playerId|\.\.\./);
  });

  it("ProfilePage memanggil lengkapiDataPemain tanpa noHp / skillPot / playerId", () => {
    const m = PROFIL.match(/lengkapiDataPemain\(\{([\s\S]*?)\}\)/);
    expect(m).toBeTruthy();
    const kunci = m[1].split(",").map((x) => x.trim().split(":")[0].trim()).filter(Boolean).sort();
    expect(kunci).toEqual(["email", "nama", "posisiDefault"]);
  });

  it("api.js: 401 dengan code klaim menghapus sesi dan mengirim LOGOUT_EVENT dengan pesan", () => {
    const awal = API.indexOf("if (res.status === 401 && token)");
    expect(awal).toBeGreaterThanOrEqual(0);
    const blok = API.slice(awal, awal + 900);
    expect(blok.indexOf("clearSession()")).toBeLessThan(blok.indexOf("KODE_KLAIM_MENUNGGU_PERSETUJUAN"));
    expect(blok).toMatch(/new CustomEvent\(LOGOUT_EVENT, \{ detail: \{ pesan: PESAN_KLAIM_MENUNGGU_PERSETUJUAN \} \}\)/);
  });

  it("LoginPage: 403 klaim ditangani sebelum 429/password salah dan tidak menyimpan sesi", () => {
    const i = LOGIN.indexOf("KODE_KLAIM_MENUNGGU_PERSETUJUAN)");
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(LOGIN.indexOf("status === 429"));
  });
});

// ---------------------------------------------------------------------------
describe("layar klaim tidak merender data pemain", () => {
  it("cabang klaim dan klaimSelesai: tanpa nama/email/poin/id pemain", () => {
    for (const nama of ["klaim", "klaimSelesai"]) {
      const c = cabangDaftar(nama);
      expect(c, nama).not.toMatch(/\.nama\b|\bplayer\b|\.email\b|poin|playerId|skillPot|hasil\?\.(?!username)/);
    }
  });

  it("cabang terdaftar tidak membedakan punya akun / punya pemain (tanpa bisaKlaim, tanpa hasil server)", () => {
    const c = cabangDaftar("terdaftar");
    expect(c).not.toMatch(/bisaKlaim|hasil\?|punyaAkun|punyaPemain/);
    expect(c).toMatch(/Sudah punya akun\? Masuk/);
    expect(c).toMatch(/Lupa password\?/);
  });

  it("DaftarPage hanya membaca terdaftar dan bisaKlaim dari cek-nohp", () => {
    const m = DAFTAR.match(/const \{([^}]*)\} = await cekNoHpDaftar/);
    expect(m).toBeTruthy();
    expect(m[1].split(",").map((x) => x.trim()).sort()).toEqual(["bisaKlaim", "terdaftar"]);
  });

  it("password klaim dikosongkan setelah kirim (sukses atau gagal)", () => {
    const awal = DAFTAR.indexOf("const handleKlaim");
    const blok = DAFTAR.slice(awal, DAFTAR.indexOf("const handleDaftar"));
    expect(blok).toMatch(/finally \{\s*setPassword\(""\);\s*setUlangi\(""\);/);
    // 409 -> layar gabungan Masuk / Lupa password, galat lain dilempar ulang
    expect(blok).toMatch(/if \(err\?\.status !== 409\) throw err;\s*setLangkah\("terdaftar"\)/);
  });

  it("UserManagementPage: No. HP pemain hanya di cabang klaim (halaman admin)", () => {
    const pakai = USER.match(/user\.player\?\.noHp/g) || [];
    expect(pakai.length).toBeGreaterThan(0);
    for (const m of USER.matchAll(/user\.player\?\.noHp/g)) {
      const konteks = USER.slice(Math.max(0, m.index - 400), m.index);
      expect(konteks).toMatch(/klaim/i);
    }
  });
});

// ---------------------------------------------------------------------------
describe("gaya dan build", () => {
  it.each(Object.keys(HALAMAN))("%s: tanpa warna hex di style={{}}", (nama) => {
    const blok = HALAMAN[nama].match(/style=\{\{[\s\S]*?\}\}/g) || [];
    for (const b of blok) expect(b, nama).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("build tersalin: index.html satu bundle yang ada, memuat teks layar klaim terbaru", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    const bundle = [...html.matchAll(/assets\/(index-[\w-]+\.js)/g)].map((m) => m[1]);
    expect(bundle).toHaveLength(1);
    const js = fs.readFileSync(path.join(PUBLIC, "assets", bundle[0]), "utf8");
    for (const teks of [
      "Buat akun untuk nomor ini",
      "Akun dibuat dan menunggu persetujuan admin",
      "Sudah punya akun? Masuk",
      "/daftar/klaim",
      "KLAIM_MENUNGGU_PERSETUJUAN",
      "Klaim pemain",
      "Lengkapi data pemain",
      "/me/pemain",
      "No. HP pemain tercatat",
    ]) {
      expect(js, teks).toContain(teks);
    }
    // the bundle never builds a URL with the number
    expect(js).not.toMatch(/[?&]noHp=/);
  });
});

// ---------------------------------------------------------------------------
// Rencana 4b (K10-K12): penanda klaim di Kelola User dan panduan admin
// ---------------------------------------------------------------------------
/** Nilai string konstanta `const NAMA = "..."` di UserManagementPage. */
function konstantaUser(nama) {
  const m = USER.match(new RegExp(`const ${nama} =\\s*"([^"]*)"`));
  expect(m, nama).toBeTruthy();
  return m[1];
}

/** Ambil blok JSX seimbang mulai dari indeks `(` pertama sesudah `awal`. */
function blokKurung(src, awal) {
  const buka = src.indexOf("(", awal);
  let d = 0;
  for (let i = buka; i < src.length; i++) {
    if (src[i] === "(") d++;
    else if (src[i] === ")" && --d === 0) return src.slice(buka, i + 1);
  }
  throw new Error("kurung tidak seimbang");
}

describe("4b helper murni saringUser", () => {
  const unverified = { isActive: true, daftarMandiri: true, disetujuiPada: null, status: "unverified" };

  it.each([
    ["klaim menunggu + flag true", { ...unverified, klaimPemain: true, klaimNomorBerbeda: true }, true],
    ["klaim menunggu + flag false", { ...unverified, klaimPemain: true, klaimNomorBerbeda: false }, false],
    ["klaim menunggu tanpa flag (respons lama)", { ...unverified, klaimPemain: true }, false],
    ["flag string 'true'", { ...unverified, klaimPemain: true, klaimNomorBerbeda: "true" }, false],
    ["flag 1", { ...unverified, klaimPemain: true, klaimNomorBerbeda: 1 }, false],
    ["bukan klaim + flag true", { ...unverified, klaimPemain: false, klaimNomorBerbeda: true }, false],
    ["klaim sudah diverifikasi + flag true", { ...unverified, status: "aktif", disetujuiPada: "2026-12-28T00:00:00Z", klaimPemain: true, klaimNomorBerbeda: true }, false],
    ["akun buatan admin + flag true", { isActive: true, daftarMandiri: false, disetujuiPada: null, klaimPemain: true, klaimNomorBerbeda: true }, false],
    ["klaim nonaktif belum diverifikasi + flag true", { ...unverified, isActive: false, status: "nonaktif", klaimPemain: true, klaimNomorBerbeda: true }, true],
    ["null", null, false],
    ["undefined", undefined, false],
  ])("klaimNomorBerbeda: %s -> %s", (_n, u, harap) => {
    expect(klaimNomorBerbeda(u)).toBe(harap);
  });

  it.each([
    ["akunKlaimMenunggu true", { id: 1, akunKlaimMenunggu: true }, true],
    ["akunKlaimMenunggu false", { id: 1, akunKlaimMenunggu: false }, false],
    ["tanpa kolom (respons lama)", { id: 1 }, false],
    ["string 'true'", { id: 1, akunKlaimMenunggu: "true" }, false],
    ["1", { id: 1, akunKlaimMenunggu: 1 }, false],
    ["null", null, false],
    ["undefined", undefined, false],
  ])("permintaanAkunKlaim: %s -> %s", (_n, p, harap) => {
    expect(permintaanAkunKlaim(p)).toBe(harap);
  });

  it("helper tidak memutasi masukan", () => {
    const u = Object.freeze({ ...unverified, klaimPemain: true, klaimNomorBerbeda: true });
    const p = Object.freeze({ akunKlaimMenunggu: true });
    expect(klaimNomorBerbeda(u)).toBe(true);
    expect(permintaanAkunKlaim(p)).toBe(true);
  });
});

describe("4b UserManagementPage: Verifikasi, badge, petunjuk K11", () => {
  it("helper diimpor dari ./saringUser", () => {
    expect(USER).toMatch(/import \{[^}]*\bklaimNomorBerbeda\b[^}]*\} from "\.\/saringUser"/);
    expect(USER).toMatch(/import \{[^}]*\bpermintaanAkunKlaim\b[^}]*\} from "\.\/saringUser"/);
  });

  it("pesan K10 di UI sejalan dengan pesan 409 server (tanpa nomor HP)", () => {
    const pesan = konstantaUser("PESAN_KLAIM_NOMOR_BERBEDA");
    expect(pesan).toMatch(/No\. HP pemain berubah sejak klaim/);
    expect(pesan).toMatch(/tolak klaim ini/);
    expect(pesan).not.toMatch(/\d{4}/);
  });

  it("tombol Verifikasi untuk nomorBerbeda: cabang terpisah, disabled tetap, tanpa onClick, title/aria-label alasan", () => {
    const i = USER.indexOf("{nomorBerbeda ? (");
    expect(i).toBeGreaterThanOrEqual(0);
    const cabang = blokKurung(USER, i);
    expect(cabang).toMatch(/<button[\s>]/);
    expect(cabang).not.toMatch(/onClick/);
    expect(cabang).toMatch(/\bdisabled\s*\n|\bdisabled\s*>|\bdisabled\s+(?=[a-zA-Z])/);
    expect(cabang).not.toMatch(/disabled=\{/);
    expect(cabang).toMatch(/title=\{PESAN_KLAIM_NOMOR_BERBEDA\}/);
    expect(cabang).toMatch(/aria-label=\{`Verifikasi akun \$\{user\.username\} tidak tersedia: \$\{PESAN_KLAIM_NOMOR_BERBEDA\}`\}/);
    // cabang lain tetap Verifikasi biasa
    const lain = blokKurung(USER, i + cabang.length + 1);
    expect(lain).toMatch(/onClick=\{\(\) => handleVerifikasi\(user\)\}/);
    // nomorBerbeda dihitung dari helper, dan hanya ada satu pemanggil handleVerifikasi
    expect(USER).toMatch(/const nomorBerbeda = klaimNomorBerbeda\(user\)/);
    expect((USER.match(/handleVerifikasi\(/g) || []).length).toBe(1); // satu-satunya pemanggil: onClick cabang biasa
  });

  it("handleVerifikasi menolak klaimNomorBerbeda sebelum confirm dan sebelum setujuiUser", () => {
    const awal = USER.indexOf("const handleVerifikasi = async (user) => {");
    expect(awal).toBeGreaterThanOrEqual(0);
    const blok = USER.slice(awal, USER.indexOf("\n  };", awal));
    const iCek = blok.indexOf("if (klaimNomorBerbeda(user)) {");
    expect(iCek).toBeGreaterThan(0);
    expect(iCek).toBeLessThan(blok.indexOf("confirm("));
    expect(iCek).toBeLessThan(blok.indexOf("setujuiUser("));
    const cabang = blok.slice(iCek, blok.indexOf("\n    }", iCek));
    expect(cabang).toMatch(/return;/);
    expect(cabang).not.toMatch(/setujuiUser|confirm/);
  });

  it("badge 'No. HP berubah' dan peringatan hanya bila nomorBerbeda", () => {
    const badge = USER.indexOf("No. HP berubah\n");
    expect(badge).toBeGreaterThan(0);
    expect(USER.slice(Math.max(0, badge - 250), badge)).toMatch(/\{nomorBerbeda && \(\s*<span className="badge badge-bahaya"/);
    const i = USER.indexOf("peringatan-klaim-nomor");
    expect(USER.slice(Math.max(0, i - 120), i)).toMatch(/\{nomorBerbeda && \(\s*<p /);
  });

  it("petunjuk K11 hanya tampil bila akunKlaimMenunggu (resetAkunKlaim / permintaanAkunKlaim)", () => {
    expect(USER).toMatch(/const resetAkunKlaim = permintaanAkunKlaim\(permintaan\)/);
    const pakai = [...USER.matchAll(/PETUNJUK_K11\b/g)].map((m) => m.index).filter((i) => !/const $/.test(USER.slice(i - 6, i)));
    expect(pakai.length).toBeGreaterThanOrEqual(3); // badge title, baris, dialog setujui reset
    for (const i of pakai) {
      const konteks = USER.slice(Math.max(0, i - 260), i);
      expect(konteks, USER.slice(i - 80, i + 20)).toMatch(/resetAkunKlaim && \(|permintaanAkunKlaim\(permintaan\) \?/);
    }
    // teks "Akun klaim menunggu" juga hanya di cabang bersyarat
    for (const m of USER.matchAll(/Akun klaim menunggu/g)) {
      const konteks = USER.slice(Math.max(0, m.index - 260), m.index);
      expect(konteks).toMatch(/resetAkunKlaim && \(|permintaanAkunKlaim\(permintaan\) \?/);
    }
  });

  it("dialog setujui reset menambahkan petunjuk K11 untuk akun klaim sebelum memanggil API", () => {
    const awal = USER.indexOf("const handleSetujuiReset = async (user, permintaan) => {");
    const blok = USER.slice(awal, USER.indexOf("\n  };", awal));
    expect(blok).toMatch(/const pesanKlaim = permintaanAkunKlaim\(permintaan\) \? `[^`]*\$\{PETUNJUK_K11\}` : ""/);
    expect(blok.indexOf("pesanKlaim,")).toBeLessThan(blok.indexOf("setujuiPermintaanReset("));
  });

  it("isi petunjuk K11: reset dulu, lalu setujui klaim (urutan)", () => {
    const t = konstantaUser("PETUNJUK_K11");
    expect(t.indexOf("reset")).toBeLessThan(t.indexOf("klaim"));
    expect(t).toMatch(/dulu/);
    expect(t).not.toMatch(/\d{4}/);
  });

  it("App.css .peringatan-klaim-nomor memakai token warna, tanpa hex", () => {
    const m = CSS.match(/\.peringatan-klaim-nomor\s*\{([^}]*)\}/);
    expect(m).toBeTruthy();
    expect(m[1]).toMatch(/var\(--warna-/);
    expect(m[1]).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("4b panduan admin: subbagian Klaim pemain", () => {
  const awal = PANDUAN.indexOf("<h3>Klaim pemain</h3>");
  const bagian = PANDUAN.slice(awal, PANDUAN.indexOf("<h3>", awal + 5));

  it("ada subbagian dengan label No. HP berubah dan prosedur K11", () => {
    expect(awal).toBeGreaterThan(0);
    expect(bagian).toMatch(/No\. HP berubah/);
    expect(bagian).toMatch(/Akun klaim menunggu/);
    expect(bagian).toMatch(/Lupa password/);
    // K11: reset dulu, sesudah itu setujui klaim
    const iReset = bagian.indexOf("Setujui reset ini dulu");
    expect(iReset).toBeGreaterThan(0);
    const iKlaim = bagian.indexOf("setujui klaimnya", iReset);
    expect(iKlaim).toBeGreaterThan(iReset);
  });

  it("nomor HP di subbagian hanya pola dummy 0812 0000 ....", () => {
    const nomor = bagian.match(/(\+62|\b62|\b0)8[\d\s.-]{7,16}\d/g) || [];
    expect(nomor.length).toBeGreaterThan(0);
    for (const n of nomor) expect(n).toMatch(/^0812 0000 \d{4}$/);
  });

  it("seluruh panduan: semua nomor berbentuk HP adalah dummy 0812 0000 ....", () => {
    const nomor = PANDUAN.match(/(?<![\d.])(\+62|62|0)8\d{2}[\s-]?\d{4}[\s-]?\d{2,6}(?![\d])/g) || [];
    for (const n of nomor) expect(n.replace(/[\s-]/g, ""), n).toMatch(/^(\+62|62|0)812?0000\d{2,6}$|^08120000\d{4}$/);
  });
});

describe("4b build tersalin memuat teks K10-K12", () => {
  it("bundle memuat 'No. HP berubah', 'Akun klaim menunggu', pesan K10 dan petunjuk K11", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    const bundle = [...html.matchAll(/assets\/(index-[\w-]+\.js)/g)].map((m) => m[1]);
    expect(bundle).toHaveLength(1);
    const js = fs.readFileSync(path.join(PUBLIC, "assets", bundle[0]), "utf8");
    for (const teks of ["No. HP berubah", "Akun klaim menunggu", "klaimNomorBerbeda", "akunKlaimMenunggu", konstantaUser("PETUNJUK_K11")]) {
      expect(js, teks).toContain(teks);
    }
    // pesan K10 bisa di-escape (em dash) oleh minifier: cek bagian ASCII-nya
    expect(js).toContain("No. HP pemain berubah sejak klaim");
  });
});
