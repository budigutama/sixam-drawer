/**
 * Statistik pertandingan member di Beranda (kartu "Statistik Pertandingan").
 *
 * - frontend/src/statistikPemain.js diimpor langsung (modul murni).
 * - Pemeriksaan statis BerandaPage.jsx dan ProfilePage.jsx: kartu hanya di beranda member,
 *   memakai /me/profile yang sudah dimuat (tanpa endpoint baru), daftar kolom dipakai bersama.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import {
  STATISTIK_FIELDS,
  STATISTIK_TOTAL_FIELDS,
  nilaiStatistik,
} from "../../frontend/src/statistikPemain.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = path.join(ROOT, "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

describe("statistikPemain.js", () => {
  it("urutan kotak sama dengan Profil Saya: gol, assist, gol bunuh diri, kartu, MOTM", () => {
    expect(STATISTIK_TOTAL_FIELDS.map((f) => f.key)).toEqual([
      "gol",
      "assist",
      "golBunuhDiri",
      "kartuKuning",
      "kartuMerah",
      "motm",
    ]);
    expect(STATISTIK_TOTAL_FIELDS.map((f) => f.label)).toEqual([
      "Gol",
      "Assist",
      "Gol bunuh diri",
      "Kartu kuning",
      "Kartu merah",
      "MOTM",
    ]);
  });

  it("STATISTIK_FIELDS tanpa MOTM (MOTM per event berupa badge)", () => {
    expect(STATISTIK_FIELDS.map((f) => f.key)).not.toContain("motm");
    expect(STATISTIK_FIELDS).toHaveLength(5);
  });

  it("daftar dibekukan", () => {
    expect(Object.isFrozen(STATISTIK_FIELDS)).toBe(true);
    expect(Object.isFrozen(STATISTIK_TOTAL_FIELDS)).toBe(true);
  });

  it("nilaiStatistik: angka bulat >= 0 apa adanya", () => {
    const total = { gol: 7, assist: 0, motm: 2 };
    expect(nilaiStatistik(total, "gol")).toBe(7);
    expect(nilaiStatistik(total, "assist")).toBe(0);
    expect(nilaiStatistik(total, "motm")).toBe(2);
  });

  it.each([
    ["total null", null, "gol"],
    ["total undefined", undefined, "gol"],
    ["kunci tidak ada", {}, "gol"],
    ["negatif", { gol: -1 }, "gol"],
    ["pecahan", { gol: 1.5 }, "gol"],
    ["string", { gol: "3" }, "gol"],
    ["NaN", { gol: NaN }, "gol"],
    ["Infinity", { gol: Infinity }, "gol"],
    ["bukan objek", 5, "gol"],
  ])("nilaiStatistik: %s -> 0", (_, total, key) => {
    expect(nilaiStatistik(total, key)).toBe(0);
  });
});

describe("BerandaPage.jsx: kartu Statistik Pertandingan member", () => {
  const src = baca("BerandaPage.jsx");
  const member = src.slice(src.indexOf("function BerandaMember("), src.indexOf("function BerandaPage("));
  const admin = src.slice(src.indexOf("function BerandaAdmin("), src.indexOf("function KartuSapaan("));
  const kartu = src.slice(src.indexOf("function KartuStatistikSaya("), src.indexOf("function KartuEventSaya("));

  it("kartu ada dan dipasang di beranda member setelah Poin saya", () => {
    expect(kartu.length).toBeGreaterThan(0);
    expect(member).toContain("<KartuStatistikSaya profil={profil} />");
    expect(member.indexOf("<KartuSapaan")).toBeLessThan(member.indexOf("<KartuStatistikSaya"));
  });

  it("tidak ada di beranda admin", () => {
    expect(admin).not.toContain("KartuStatistikSaya");
  });

  it("memakai profil /me/profile yang sudah dimuat, tanpa endpoint atau fetch baru", () => {
    expect(member.match(/useMuat\(getMyProfile\)/g)).toHaveLength(1);
    expect(kartu).toContain("statistikTotal");
    expect(kartu).not.toMatch(/\bfetch\(|apiJson|useMuat/);
  });

  it("menampilkan semua kotak dari daftar bersama dengan nilai aman", () => {
    expect(src).toContain('from "./statistikPemain"');
    expect(kartu).toContain("STATISTIK_TOTAL_FIELDS.map");
    expect(kartu).toContain("nilaiStatistik(");
    expect(kartu).toContain('className="stat-grid"');
    expect(kartu).toContain('judul="Statistik Pertandingan"');
  });

  it("status muat/galat lewat Kartu, disembunyikan bila akun tanpa data pemain", () => {
    expect(kartu).toContain("sumber={profil}");
    expect(kartu).toMatch(/!profil\.memuat && !profil\.galat && !profil\.data\) return null/);
  });

  it("tautan ke leaderboard gol dan Profil Saya", () => {
    expect(kartu).toContain('to="/leaderboard?kategori=gol"');
    expect(kartu).toContain('to="/profile"');
  });

  it("tanpa warna hex atau style inline", () => {
    expect(kartu).not.toMatch(/style=\{\{/);
    expect(kartu).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("ProfilePage.jsx memakai daftar bersama", () => {
  const src = baca("ProfilePage.jsx");

  it("impor dari statistikPemain, tanpa daftar lokal ganda", () => {
    expect(src).toContain('from "./statistikPemain"');
    expect(src).not.toMatch(/const STATISTIK_FIELDS\s*=/);
    expect(src).toContain("STATISTIK_TOTAL_FIELDS.map");
    expect(src).toContain("nilaiStatistik(profile.statistikTotal, f.key)");
  });
});

describe("build backend/public berisi kartu baru", () => {
  it("bundle index-*.js memuat teks kartu", () => {
    const dir = path.join(ROOT, "backend", "public", "assets");
    const js = fs.readdirSync(dir).filter((f) => /^index-.*\.js$/.test(f));
    expect(js).toHaveLength(1);
    const isi = fs.readFileSync(path.join(dir, js[0]), "utf8");
    expect(isi).toContain("Rincian per event ada di ");
    expect(isi).toContain("/leaderboard?kategori=gol");
  });
});
