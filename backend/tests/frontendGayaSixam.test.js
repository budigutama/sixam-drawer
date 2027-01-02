/**
 * Redesign merah-hitam: perbaikan logika dan aturan tampilan yang mudah rusak lagi.
 * Statis/fungsi murni, tanpa render. Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { teksBagikanTim } from "../../frontend/src/drawingTimUx.js";
import { labelWarna } from "../../frontend/src/format.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");
const BERANDA = baca("BerandaPage.jsx");

/** Ambil fungsi panah tingkat modul dari sumber Beranda, lalu jalankan dengan dependensi tiruan. */
function ambil(nama) {
  const awal = BERANDA.indexOf(`const ${nama} = `);
  const akhir = BERANDA.indexOf("\n};", awal) + 3;
  return BERANDA.slice(awal, akhir);
}
const alasan = new Function(
  "kuotaTotal",
  `${ambil("waktuOf")}\n${ambil("alasanTidakBisaDaftar")}\nreturn alasanTidakBisaDaftar;`,
)(() => 21);

describe("Beranda: alasanTidakBisaDaftar", () => {
  const sekarang = new Date("2027-01-01T00:00:00Z").getTime();
  const event = (extra = {}) => ({
    tglEvent: "2027-01-02T23:00:00Z",
    batasDaftar: null,
    _count: { participants: 5, assignments: 0 },
    ...extra,
  });

  it("tanpa batas daftar (null): memakai tanggal event, bukan dianggap sudah ditutup", () => {
    expect(alasan(event(), sekarang)).toBeNull();
    expect(alasan(event({ batasDaftar: undefined }), sekarang)).toBeNull();
  });

  it("batas daftar sudah lewat atau event sudah mulai -> ditutup", () => {
    expect(alasan(event({ batasDaftar: "2026-12-31T00:00:00Z" }), sekarang)).toBe("Pendaftaran ditutup");
    expect(alasan(event({ tglEvent: "2026-12-31T00:00:00Z" }), sekarang)).toBe("Pendaftaran ditutup");
  });

  it("kuota penuh tetap terdeteksi", () => {
    expect(alasan(event({ _count: { participants: 21, assignments: 0 } }), sekarang)).toBe("Kuota penuh");
  });
});

describe("teks bagikan drawing", () => {
  it("nama warna dari database menjadi Bahasa Indonesia, tetap huruf besar", () => {
    const tim = ["red", " WHITE ", "tosca", null].map((teamColor, i) => ({ teamNumber: i + 1, teamColor, players: {} }));
    const baris = teksBagikanTim({ event: { judul: "Uji" }, tim }).split("\n").filter((b) => b.startsWith("TIM"));
    expect(baris).toEqual(["TIM 1 - MERAH", "TIM 2 - PUTIH", "TIM 3 - TOSCA", "TIM 4"]);
  });
});

describe("labelWarna", () => {
  it.each([["red", "Merah"], ["WHITE", "Putih"], ["black", "Hitam"], ["tosca", "tosca"], [null, ""]])("%j -> %j", (a, b) => {
    expect(labelWarna(a)).toBe(b);
  });
});

describe("offline.html: token warna sama dengan index.css", () => {
  // offline.html berdiri sendiri (tanpa CSS aplikasi), jadi tokennya salinan manual.
  const PASANGAN = {
    "--latar": "--warna-latar",
    "--permukaan": "--warna-permukaan",
    "--garis": "--warna-garis",
    "--teks": "--warna-teks",
    "--teks-lemah": "--warna-teks-lemah",
    "--aksen": "--warna-aksen",
    "--aksen-hover": "--warna-aksen-hover",
    "--aksen-teks": "--warna-aksen-teks",
    "--fokus": "--warna-fokus",
    "--bayangan": "--bayangan-2",
  };
  const offline = fs.readFileSync(path.join(SRC, "..", "public", "offline.html"), "utf8");
  const index = baca("index.css");

  /** Token di blok tema; blok dikenali dari selektornya dan berisi color-scheme. */
  function token(css, selektor) {
    const blok = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
      (m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim().endsWith(selektor) && m[2].includes("color-scheme:"),
    );
    expect(blok, selektor).toHaveLength(1);
    return Object.fromEntries([...blok[0][2].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  }

  const luminans = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const kontras = (a, b) => {
    const [x, y] = [luminans(a), luminans(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };

  it.each([
    ["terang", '[data-tema="terang"]'],
    ["gelap", '[data-tema="gelap"]'],
    ["otomatis gelap", ':root:not([data-tema="terang"])'],
  ])("tema %s", (_nama, selektor) => {
    const a = token(offline, selektor);
    const b = token(index, selektor);
    expect(a).toEqual(Object.fromEntries(Object.entries(PASANGAN).map(([o, i]) => [o, b[i]])));
    expect(kontras(a["--aksen-teks"], a["--aksen"])).toBeGreaterThanOrEqual(4.5);
    expect(kontras(a["--aksen-teks"], a["--aksen-hover"])).toBeGreaterThanOrEqual(4.5);
    expect(kontras(a["--teks-lemah"], a["--permukaan"])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("gaya-sixam.css", () => {
  it("HP: semua isi kartu sorotan Beranda dibatasi agar tidak menimpa badge", () => {
    const hp = baca("gaya-sixam.css").split("@media (max-width: 768px)")[1];
    expect(hp).toMatch(/\.beranda-kartu\.beranda-sorotan > \* \{\s*max-width: calc\(100% - 125px\);/);
  });

  it("fieldset bisa menyusut, jadi tabel lebar tidak mendorong halaman keluar layar HP", () => {
    expect(baca("gaya-sixam.css")).toMatch(/\.config-section \{\s*min-width: 0;/);
  });

  it("diimpor setelah App.css dan animasi.css", () => {
    const app = baca("App.jsx");
    expect(app.indexOf('"./gaya-sixam.css"')).toBeGreaterThan(app.indexOf('"./animasi.css"'));
  });
});
