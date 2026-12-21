/**
 * T2 (rencana docs/rencana/2026-12-21-leaderboard-statistik.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendKeuangan.test.js):
 * - Bagian 1: frontend/src/leaderboardKategori.js (daftar kategori, parse URL, teks "Peringkat Anda").
 * - Bagian 2: api.js dengan fetch tiruan (path dan query getLeaderboardStatistik).
 * - Bagian 3: pemeriksaan statis JSX (tab ber-role, useSearchParams, tanpa fetch langsung, tanpa hex).
 * - Bagian 4: bundle di backend/public memuat halaman ini.
 * Data dummy saja ("Pemain A").
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  KATEGORI_DEFAULT,
  KATEGORI_LEADERBOARD,
  KATEGORI_STATISTIK,
  infoKategori,
  nilaiBaris,
  nilaiSekunder,
  parseKategori,
  teksJumlah,
  teksPeringkatSaya,
} from "../../frontend/src/leaderboardKategori.js";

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
// Bagian 1: leaderboardKategori.js
// ===========================================================================
describe("leaderboardKategori: daftar dan label", () => {
  it("urutan tab sesuai rencana", () => {
    expect(KATEGORI_LEADERBOARD.map((k) => k.kode)).toEqual([
      "poin",
      "gol",
      "assist",
      "motm",
      "kartu_kuning",
      "kartu_merah",
    ]);
    expect(KATEGORI_LEADERBOARD.map((k) => k.label)).toEqual([
      "Poin",
      "Gol",
      "Assist",
      "MOTM",
      "Kartu Kuning",
      "Kartu Merah",
    ]);
    expect(KATEGORI_DEFAULT).toBe("poin");
  });

  it("kategori statistik = kontrak endpoint (tanpa poin)", () => {
    expect(KATEGORI_STATISTIK).toEqual(["gol", "assist", "motm", "kartu_kuning", "kartu_merah"]);
  });

  it("kolom nilai dan kolom sekunder per kategori", () => {
    expect(infoKategori("poin")).toMatchObject({ kolom: "Poin", kolomSekunder: "Jumlah Hadir" });
    for (const k of KATEGORI_STATISTIK) expect(infoKategori(k).kolomSekunder).toBe("Jumlah Event");
    expect(infoKategori("kartu_kuning").kolom).toBe("Kartu Kuning");
    expect(infoKategori("tidak_ada").kode).toBe("poin");
  });

  it("setiap kategori punya teks kosong, teks belum ada, dan ikon berbeda", () => {
    const ikon = new Set();
    for (const k of KATEGORI_LEADERBOARD) {
      expect(k.kosong).toMatch(/periode ini/);
      expect(k.belumAda).toMatch(/^Anda /);
      ikon.add(k.ikon);
    }
    expect(ikon.size).toBe(KATEGORI_LEADERBOARD.length);
  });
});

describe("leaderboardKategori: parseKategori", () => {
  it.each(["poin", "gol", "assist", "motm", "kartu_kuning", "kartu_merah"])("%s diterima", (k) => {
    expect(parseKategori(k)).toBe(k);
  });

  it.each([null, undefined, "", "GOL", " gol", "kartu-kuning", "x", 1, {}, ["gol"]])("%j -> poin", (v) => {
    expect(parseKategori(v)).toBe("poin");
  });
});

describe("leaderboardKategori: nilai baris dan teks", () => {
  const barisPoin = { rank: 2, playerId: 5, nama: "Pemain A", totalPoin: 120, jumlahHadir: 12 };
  const barisStat = { rank: 3, playerId: 5, nama: "Pemain A", jumlah: 7, jumlahEvent: 4 };

  it("nilaiBaris/nilaiSekunder membaca field sesuai kategori", () => {
    expect(nilaiBaris("poin", barisPoin)).toBe(120);
    expect(nilaiSekunder("poin", barisPoin)).toBe(12);
    expect(nilaiBaris("gol", barisStat)).toBe(7);
    expect(nilaiSekunder("gol", barisStat)).toBe(4);
    expect(nilaiBaris("gol", null)).toBe(0);
    expect(nilaiBaris("gol", { jumlah: "abc" })).toBe(0);
  });

  it("teksJumlah per kategori", () => {
    expect(teksJumlah("poin", 120)).toBe("120 poin");
    expect(teksJumlah("gol", 7)).toBe("7 gol");
    expect(teksJumlah("assist", 3)).toBe("3 assist");
    expect(teksJumlah("motm", 2)).toBe("2 kali MOTM");
    expect(teksJumlah("kartu_kuning", 1)).toBe("1 kartu kuning");
    expect(teksJumlah("kartu_merah", 1)).toBe("1 kartu merah");
    expect(teksJumlah("aneh", 5)).toBe("5 poin");
  });

  it("teksPeringkatSaya: dengan baris sendiri", () => {
    expect(teksPeringkatSaya("gol", barisStat)).toBe("Peringkat Anda: #3 dengan 7 gol.");
    expect(teksPeringkatSaya("motm", { ...barisStat, jumlah: 2 })).toBe("Peringkat Anda: #3 dengan 2 kali MOTM.");
    expect(teksPeringkatSaya("kartu_kuning", barisStat)).toBe("Peringkat Anda: #3 dengan 7 kartu kuning.");
    // Teks tab Poin sama dengan sebelumnya.
    expect(teksPeringkatSaya("poin", barisPoin)).toBe("Peringkat Anda: #2 dengan 120 poin.");
  });

  it("teksPeringkatSaya: tanpa baris -> teks belum ada per kategori", () => {
    expect(teksPeringkatSaya("poin", null)).toBe("Anda belum punya poin pada periode ini.");
    expect(teksPeringkatSaya("gol", undefined)).toBe(infoKategori("gol").belumAda);
    expect(teksPeringkatSaya("kartu_merah", null)).toMatch(/kartu merah/);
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

function respons(status, body) {
  const teks = body === undefined ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => JSON.parse(teks),
    clone() {
      return respons(status, body);
    },
  };
}

describe("api.js: getLeaderboardStatistik", () => {
  let api;
  let fetchMock;

  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("window", {
      sessionStorage: storageTiruan({ authToken: "token-dummy", authUser: JSON.stringify({ id: 2, role: "user" }) }),
      localStorage: storageTiruan(),
      addEventListener: () => {},
      dispatchEvent: () => true,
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
      auth: new Headers(init?.headers).get("Authorization"),
    };
  };

  it("semua waktu: GET dengan kategori dan periode, tanpa tahun; membuka { data }", async () => {
    const isi = {
      kategori: "gol",
      periode: "semua",
      tahun: null,
      peringkat: [{ rank: 1, playerId: 5, nama: "Pemain A", jumlah: 7, jumlahEvent: 4 }],
    };
    fetchMock.mockResolvedValueOnce(respons(200, { data: isi }));
    expect(await api.getLeaderboardStatistik("gol", "semua")).toEqual(isi);
    expect(panggilan(0)).toMatchObject({ method: "GET", auth: "Bearer token-dummy" });
    expect(panggilan(0).url).toMatch(/\/leaderboard\/statistik\?kategori=gol&periode=semua$/);
  });

  it("per tahun: tahun ikut di query", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { peringkat: [] } }));
    await api.getLeaderboardStatistik("kartu_kuning", "tahun", 2026);
    expect(panggilan(0).url).toMatch(/\/leaderboard\/statistik\?kategori=kartu_kuning&periode=tahun&tahun=2026$/);
  });

  it("periode semua mengabaikan tahun; default periode = semua", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: {} }));
    await api.getLeaderboardStatistik("assist", "semua", 2025);
    expect(panggilan(0).url).toMatch(/\?kategori=assist&periode=semua$/);
    fetchMock.mockResolvedValueOnce(respons(200, { data: {} }));
    await api.getLeaderboardStatistik("motm");
    expect(panggilan(1).url).toMatch(/\?kategori=motm&periode=semua$/);
  });

  it("galat 400 dilempar dengan status", async () => {
    fetchMock.mockResolvedValueOnce(respons(400, { error: "kategori tidak valid" }));
    await expect(api.getLeaderboardStatistik("x", "semua")).rejects.toMatchObject({ status: 400 });
  });

  it("getLeaderboard (tab Poin) tetap memakai endpoint lama", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { peringkat: [] } }));
    await api.getLeaderboard("tahun", 2026);
    expect(panggilan(0).url).toMatch(/\/points\/leaderboard\?periode=tahun&tahun=2026$/);
  });
});

// ===========================================================================
// Bagian 3: pemeriksaan statis
// ===========================================================================
const PAGE = hapusKomentar(baca("LeaderboardPage.jsx"));
const MODUL = hapusKomentar(baca("leaderboardKategori.js"));
const API = hapusKomentar(baca("api.js"));

describe("Statis: halaman Leaderboard", () => {
  it("judul Leaderboard (bukan Leaderboard Poin)", () => {
    expect(PAGE).toMatch(/<h2>Leaderboard<\/h2>/);
    expect(PAGE).not.toMatch(/Leaderboard Poin/);
  });

  it("tab ber-role tablist/tab dengan aria-selected dan navigasi panah", () => {
    expect(PAGE).toMatch(/role="tablist"/);
    expect(PAGE).toMatch(/role="tab"/);
    expect(PAGE).toMatch(/aria-selected=\{aktif\}/);
    expect(PAGE).toMatch(/role="tabpanel"/);
    expect(PAGE).toMatch(/ArrowRight/);
    expect(PAGE).toMatch(/KATEGORI_LEADERBOARD\.map\(/);
  });

  it("kategori disimpan di URL lewat useSearchParams dan diparse", () => {
    expect(PAGE).toMatch(/import \{ useSearchParams \} from "react-router-dom"/);
    expect(PAGE).toMatch(/parseKategori\(searchParams\.get\("kategori"\)\)/);
    expect(PAGE).toMatch(/setSearchParams\(/);
  });

  it("tab Poin memakai getLeaderboard, lainnya getLeaderboardStatistik; ada flag batal", () => {
    expect(PAGE).toMatch(/getLeaderboard\(periode, tahunParam\)/);
    expect(PAGE).toMatch(/getLeaderboardStatistik\(kategori, periode, tahunParam\)/);
    expect(PAGE).toMatch(/let cancelled = false/);
    expect(PAGE).toMatch(/cancelled = true/);
  });

  it("kolom sekunder tetap disembunyikan di layar sempit", () => {
    expect(PAGE).toMatch(/className="num kolom-opsional">\{info\.kolomSekunder\}/);
    expect(baca("App.css")).toMatch(/\.tabel-leaderboard \.kolom-opsional\s*\{\s*display: none;/);
  });

  it.each([
    ["LeaderboardPage.jsx", PAGE],
    ["leaderboardKategori.js", MODUL],
  ])("%s tanpa fetch langsung dan tanpa URL", (_, src) => {
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
    expect(src).not.toMatch(/https?:\/\//);
  });

  it("tanpa style inline dan tanpa warna hex", () => {
    expect(PAGE).not.toMatch(/style=\{/);
    expect(PAGE).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(MODUL).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("api.js: getLeaderboardStatistik dengan path kontrak", () => {
    expect(API).toMatch(/export async function getLeaderboardStatistik\(/);
    expect(API).toContain("`/leaderboard/statistik?${params}`");
  });

  it("CSS tab leaderboard memakai token (kartu kuning/merah), tanpa hex, bisa digeser horizontal", () => {
    const css = baca("App.css");
    const i = css.indexOf("/* Tab kategori leaderboard");
    expect(i).toBeGreaterThan(-1);
    const j = css.indexOf(".data-table tbody tr.leaderboard-me", i);
    const blok = css.slice(i, j);
    expect(blok).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(blok).toMatch(/overflow-x: auto/);
    expect(blok).toMatch(/var\(--warna-kartu-kuning\)/);
    expect(blok).toMatch(/var\(--warna-kartu-merah\)/);
    const tokens = baca("index.css");
    expect(tokens).toMatch(/--warna-kartu-kuning:/);
    expect(tokens).toMatch(/--warna-kartu-merah:/);
  });
});

// ===========================================================================
// Bagian 4: build
// ===========================================================================
describe("Statis: build", () => {
  it("backend/public memuat bundle yang berisi leaderboard statistik", () => {
    const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
    const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
    const m = html.match(/assets\/(index-[\w-]+\.js)/);
    expect(m).not.toBeNull();
    const js = fs.readFileSync(path.join(pub, "assets", m[1]), "utf8");
    expect(js).toContain("/leaderboard/statistik");
    expect(js).toContain("Kategori leaderboard");
    expect(js).toContain("kali MOTM");
  });
});
