/**
 * Kartu "Hasil event terakhir" di Beranda: klasemen akhir dan link dokumentasi
 * (rencana docs/rencana/2026-12-28-beranda-hasil-event.md, T4).
 *
 * Backend tidak punya React, jadi komponen JSX tidak bisa dirender di sini. Yang diuji:
 * - Bagian 1 (perilaku): potongan JS murni yang diambil dari sumber lalu dijalankan dengan tiruan:
 *   loader `muatHasilTerakhir`, syarat tampil klasemen di `KartuHasilTerakhir`, `formatSelisih`,
 *   dan `parseHttpsUrl` (EventDocsPage.jsx). Bila sumber berubah, tes ikut menguji versi baru.
 * - Bagian 2 (statis): JSX KlasemenRingkas / DokumentasiRingkas / DokumentasiLink / DokumentasiList.
 * - Bagian 2b (render): komponen diubah esbuild lalu dirender dengan h() tiruan: keterangan klasemen (D8),
 *   GalatSebagian dan aturan satu tombol "Coba lagi" (D9), DokumentasiLink.
 * - Bagian 3: CSS baru tanpa hex, token terdefinisi.
 * - Bagian 4: build tersalin ke backend/public.
 * Data dummy saja ("Event Dummy 1", "Pemain 1").
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(DIR, "..", "..", "frontend", "src");
const PUBLIC = path.join(DIR, "..", "public");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

/** Isi fungsi tingkat atas `function nama(` sampai fungsi/const/export tingkat atas berikutnya. */
function blokFungsi(src, nama) {
  const re = new RegExp(`\\n(?:export )?(?:async )?function ${nama}\\(`);
  const m = src.match(re);
  if (!m) return null;
  const sisa = src.slice(m.index + 1);
  const akhir = sisa.slice(1).search(/\n(?:export )?(?:async )?function |\nexport |\nconst /);
  return akhir < 0 ? sisa : sisa.slice(0, akhir + 1);
}

/** Satu baris `const nama = ...;` tingkat atas. */
function barisConst(src, nama) {
  const m = src.match(new RegExp(`\\nconst ${nama} = [^\\n]*;`));
  return m ? m[0].trim() : null;
}

const BERANDA_ASLI = baca("BerandaPage.jsx");
const BERANDA = hapusKomentar(BERANDA_ASLI);
const DOCS = hapusKomentar(baca("EventDocsPage.jsx"));
const CSS = baca("App.css");

// ---------------------------------------------------------------------------
// Pabrik fungsi dari sumber (tanpa JSX)
// ---------------------------------------------------------------------------
const IS_FOOTBALL_SRC = barisConst(BERANDA, "isFootball");

function buatMuatHasilTerakhir(srcBeranda = BERANDA) {
  const fn = blokFungsi(srcBeranda, "muatHasilTerakhir");
  if (!fn) throw new Error("muatHasilTerakhir tidak ditemukan");
  // eslint-disable-next-line no-new-func
  return new Function(
    "cariEvent",
    "getEventPertandingan",
    "getEventDokumentasi",
    "console",
    `${IS_FOOTBALL_SRC}\nreturn ${fn.trim()};`,
  );
}

/** Ambil baris turunan data di awal KartuHasilTerakhir (sebelum `return (`) dan jalankan. */
function buatTurunanKartu(srcBeranda = BERANDA) {
  const fn = blokFungsi(srcBeranda, "KartuHasilTerakhir");
  if (!fn) throw new Error("KartuHasilTerakhir tidak ditemukan");
  const awal = fn.indexOf(") {") + 3;
  const akhir = fn.indexOf("return (");
  const badan = fn.slice(awal, akhir);
  // eslint-disable-next-line no-new-func
  return new Function(
    "sumber",
    `${IS_FOOTBALL_SRC}\n${badan}\nreturn { event, ringkasan, galatPertandingan, selesai, klasemen, tampilKlasemen };`,
  );
}

function buatFormatSelisih() {
  const baris = barisConst(BERANDA, "formatSelisih");
  if (!baris) throw new Error("formatSelisih tidak ditemukan");
  // eslint-disable-next-line no-new-func
  return new Function(`${baris}\nreturn formatSelisih;`)();
}

function buatParseHttpsUrl() {
  const fn = blokFungsi(DOCS, "parseHttpsUrl");
  if (!fn) throw new Error("parseHttpsUrl tidak ditemukan");
  // eslint-disable-next-line no-new-func
  return new Function(`return ${fn.trim()};`)();
}

const konsolSenyap = () => ({ error: vi.fn(), log: vi.fn(), warn: vi.fn() });

const EVENT_FOOTBALL = { id: 7, judul: "Event Dummy 1", jenis: "football", tglEvent: "2026-12-20T00:00:00.000Z" };
const EVENT_NON_FOOTBALL = { id: 8, judul: "Touring Dummy", jenis: "non_football", tglEvent: "2026-12-21T00:00:00.000Z" };

const barisKlasemen = (peringkat, teamNumber, poin, selisihGol) => ({
  peringkat,
  teamNumber,
  teamColor: teamNumber === 1 ? "Merah" : "Hitam",
  main: 2,
  menang: 1,
  seri: 0,
  kalah: 1,
  golDicetak: 3,
  golKebobolan: 3,
  selisihGol,
  poin,
});

const PERTANDINGAN_OK = {
  pertandingan: [
    { id: 1, status: "selesai", skorA: 2, skorB: 1 },
    { id: 2, status: "terjadwal" },
  ],
  klasemen: [barisKlasemen(1, 2, 3, 1), barisKlasemen(2, 1, 0, -1)],
  motm: { id: 1, nama: "Pemain 1" },
};

const DOK = (id, jenis = "foto") => ({ id, url: `https://contoh.test/album-${id}`, judul: `Album ${id}`, jenis, urutan: id });

// ===========================================================================
// Bagian 1: perilaku
// ===========================================================================
describe("muatHasilTerakhir (dijalankan dari sumber dengan tiruan API)", () => {
  const muat = buatMuatHasilTerakhir();

  it("event football: pertandingan dan dokumentasi dimuat paralel, tanpa galat", async () => {
    const cariEvent = vi.fn().mockResolvedValue({ events: [EVENT_FOOTBALL] });
    const getEventPertandingan = vi.fn().mockResolvedValue(PERTANDINGAN_OK);
    const getEventDokumentasi = vi.fn().mockResolvedValue([DOK(1)]);
    const fn = muat(cariEvent, getEventPertandingan, getEventDokumentasi, konsolSenyap());
    const hasil = await fn();
    expect(cariEvent).toHaveBeenCalledWith({ status: "completed", limit: 1 });
    expect(getEventPertandingan).toHaveBeenCalledWith(7);
    expect(getEventDokumentasi).toHaveBeenCalledWith(7);
    expect(hasil).toEqual({
      event: EVENT_FOOTBALL,
      pertandingan: PERTANDINGAN_OK,
      galatPertandingan: "",
      dokumentasi: [DOK(1)],
      galatDokumentasi: "",
    });
  });

  it("kedua request dimulai sebelum salah satunya selesai (paralel)", async () => {
    let selesaikanPertandingan;
    const getEventPertandingan = vi.fn(() => new Promise((r) => (selesaikanPertandingan = r)));
    const getEventDokumentasi = vi.fn().mockResolvedValue([]);
    const fn = muat(vi.fn().mockResolvedValue({ events: [EVENT_FOOTBALL] }), getEventPertandingan, getEventDokumentasi, konsolSenyap());
    const janji = fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(getEventPertandingan).toHaveBeenCalledTimes(1);
    expect(getEventDokumentasi).toHaveBeenCalledTimes(1);
    selesaikanPertandingan(PERTANDINGAN_OK);
    expect((await janji).pertandingan).toBe(PERTANDINGAN_OK);
  });

  it("dokumentasi gagal: skor tetap ada, pesan 'Dokumentasi gagal dimuat.'", async () => {
    const konsol = konsolSenyap();
    const fn = muat(
      vi.fn().mockResolvedValue({ events: [EVENT_FOOTBALL] }),
      vi.fn().mockResolvedValue(PERTANDINGAN_OK),
      vi.fn().mockRejectedValue(new Error("500")),
      konsol,
    );
    const hasil = await fn();
    expect(hasil.pertandingan).toBe(PERTANDINGAN_OK);
    expect(hasil.galatPertandingan).toBe("");
    expect(hasil.dokumentasi).toEqual([]);
    expect(hasil.galatDokumentasi).toBe("Dokumentasi gagal dimuat.");
    expect(konsol.error).toHaveBeenCalledTimes(1);
  });

  it("pertandingan gagal: dokumentasi tetap ada, pesan 'Skor gagal dimuat.'", async () => {
    const fn = muat(
      vi.fn().mockResolvedValue({ events: [EVENT_FOOTBALL] }),
      vi.fn().mockRejectedValue(new Error("500")),
      vi.fn().mockResolvedValue([DOK(1), DOK(2)]),
      konsolSenyap(),
    );
    const hasil = await fn();
    expect(hasil.pertandingan).toBeNull();
    expect(hasil.galatPertandingan).toBe("Skor gagal dimuat.");
    expect(hasil.dokumentasi).toHaveLength(2);
    expect(hasil.galatDokumentasi).toBe("");
  });

  it("keduanya gagal: loader tidak melempar (kartu tetap menampilkan event)", async () => {
    const fn = muat(
      vi.fn().mockResolvedValue({ events: [EVENT_FOOTBALL] }),
      vi.fn().mockRejectedValue(new Error("x")),
      vi.fn().mockRejectedValue(new Error("y")),
      konsolSenyap(),
    );
    const hasil = await fn();
    expect(hasil.event).toBe(EVENT_FOOTBALL);
    expect(hasil.galatPertandingan).toBe("Skor gagal dimuat.");
    expect(hasil.galatDokumentasi).toBe("Dokumentasi gagal dimuat.");
  });

  it("non_football: pertandingan tidak diminta, dokumentasi tetap dimuat", async () => {
    const getEventPertandingan = vi.fn();
    const getEventDokumentasi = vi.fn().mockResolvedValue([DOK(1, "video")]);
    const fn = muat(vi.fn().mockResolvedValue({ events: [EVENT_NON_FOOTBALL] }), getEventPertandingan, getEventDokumentasi, konsolSenyap());
    const hasil = await fn();
    expect(getEventPertandingan).not.toHaveBeenCalled();
    expect(getEventDokumentasi).toHaveBeenCalledWith(8);
    expect(hasil.pertandingan).toBeNull();
    expect(hasil.galatPertandingan).toBe("");
    expect(hasil.dokumentasi).toEqual([DOK(1, "video")]);
  });

  it("event tanpa jenis dianggap football (sama dengan isFootball)", async () => {
    const getEventPertandingan = vi.fn().mockResolvedValue(PERTANDINGAN_OK);
    const fn = muat(
      vi.fn().mockResolvedValue({ events: [{ id: 9, judul: "Event Dummy 2" }] }),
      getEventPertandingan,
      vi.fn().mockResolvedValue([]),
      konsolSenyap(),
    );
    await fn();
    expect(getEventPertandingan).toHaveBeenCalledWith(9);
  });

  it("belum ada event completed: tidak ada request lanjutan, bentuk hasil tetap lengkap", async () => {
    const getEventPertandingan = vi.fn();
    const getEventDokumentasi = vi.fn();
    const fn = muat(vi.fn().mockResolvedValue({ events: [] }), getEventPertandingan, getEventDokumentasi, konsolSenyap());
    const hasil = await fn();
    expect(getEventPertandingan).not.toHaveBeenCalled();
    expect(getEventDokumentasi).not.toHaveBeenCalled();
    expect(hasil).toEqual({ event: null, pertandingan: null, galatPertandingan: "", dokumentasi: [], galatDokumentasi: "" });
  });

  it("dokumentasi bukan array (respons aneh) menjadi []", async () => {
    const fn = muat(
      vi.fn().mockResolvedValue({ events: [EVENT_NON_FOOTBALL] }),
      vi.fn(),
      vi.fn().mockResolvedValue({ data: "bukan array" }),
      konsolSenyap(),
    );
    const hasil = await fn();
    expect(hasil.dokumentasi).toEqual([]);
    expect(hasil.galatDokumentasi).toBe("");
  });

  it("cariEvent gagal tetap dilempar (ditangani useMuat sebagai galat kartu)", async () => {
    const fn = muat(vi.fn().mockRejectedValue(new Error("jaringan")), vi.fn(), vi.fn(), konsolSenyap());
    await expect(fn()).rejects.toThrow("jaringan");
  });

  it("sumber memakai Promise.allSettled, bukan Promise.all atau try/catch berurutan", () => {
    const fn = blokFungsi(BERANDA, "muatHasilTerakhir");
    expect(fn).toContain("Promise.allSettled(");
    expect(fn).not.toMatch(/Promise\.all\(/);
    expect(fn).not.toMatch(/await getEventPertandingan|await getEventDokumentasi/);
  });
});

describe("KartuHasilTerakhir: syarat tampil klasemen (baris turunan dijalankan dari sumber)", () => {
  const turunan = buatTurunanKartu();
  const sumber = (event, pertandingan, extra = {}) => ({ data: { event, pertandingan, dokumentasi: [], ...extra } });

  it("football, >= 2 baris klasemen dan ada pertandingan selesai: klasemen tampil, apa adanya dari server", () => {
    const h = turunan(sumber(EVENT_FOOTBALL, PERTANDINGAN_OK));
    expect(h.tampilKlasemen).toBe(true);
    expect(h.klasemen).toBe(PERTANDINGAN_OK.klasemen);
    expect(h.selesai.map((m) => m.id)).toEqual([1]);
  });

  it("hanya 1 baris klasemen: disembunyikan", () => {
    const h = turunan(sumber(EVENT_FOOTBALL, { ...PERTANDINGAN_OK, klasemen: [barisKlasemen(1, 1, 3, 1)] }));
    expect(h.tampilKlasemen).toBe(false);
  });

  it("tanpa pertandingan selesai: disembunyikan walau klasemen berisi", () => {
    const h = turunan(
      sumber(EVENT_FOOTBALL, { ...PERTANDINGAN_OK, pertandingan: [{ id: 2, status: "terjadwal" }] }),
    );
    expect(h.selesai).toEqual([]);
    expect(h.tampilKlasemen).toBe(false);
  });

  it("klasemen tidak ada / bukan array: disembunyikan tanpa error", () => {
    expect(turunan(sumber(EVENT_FOOTBALL, { pertandingan: PERTANDINGAN_OK.pertandingan })).tampilKlasemen).toBe(false);
    expect(
      turunan(sumber(EVENT_FOOTBALL, { pertandingan: PERTANDINGAN_OK.pertandingan, klasemen: "x" })).tampilKlasemen,
    ).toBe(false);
    expect(turunan(sumber(EVENT_FOOTBALL, null)).tampilKlasemen).toBe(false);
  });

  it("non_football: ringkasan diabaikan walau data pertandingan ada (tanpa skor/klasemen/MOTM)", () => {
    const h = turunan(sumber(EVENT_NON_FOOTBALL, PERTANDINGAN_OK, { galatPertandingan: "Skor gagal dimuat." }));
    expect(h.ringkasan).toBeNull();
    expect(h.tampilKlasemen).toBe(false);
    expect(h.selesai).toEqual([]);
    expect(h.galatPertandingan).toBe("");
  });

  it("sumber tanpa data (memuat): tidak melempar", () => {
    const h = turunan({ data: null });
    expect(h.event).toBeUndefined();
    expect(h.tampilKlasemen).toBe(false);
  });

  it("tidak ada perhitungan poin klasemen lokal di BerandaPage", () => {
    expect(BERANDA).not.toMatch(/hitungKlasemen/);
    expect(BERANDA).not.toMatch(/menang\s*\*\s*3|\*\s*3\s*\+|poin\s*\+=|poin:\s*\w+\.menang/);
    expect(BERANDA).not.toMatch(/klasemen\.sort\(|\.sort\([^)]*poin/);
    const fn = blokFungsi(BERANDA, "KlasemenRingkas");
    expect(fn).toContain("klasemen.map(");
    expect(fn).toContain("{r.poin}");
    expect(fn).toContain("{r.peringkat}");
  });
});

describe("formatSelisih (SG dengan tanda +)", () => {
  const f = buatFormatSelisih();
  it.each([
    [3, "+3"],
    [1, "+1"],
    [0, "0"],
    [-2, "-2"],
    [null, "0"],
    [undefined, "0"],
  ])("%s -> %s", (n, harap) => {
    expect(f(n)).toBe(harap);
  });
});

describe("parseHttpsUrl (EventDocsPage.jsx): hanya https yang menjadi tautan", () => {
  const p = buatParseHttpsUrl();
  it("https valid diterima dengan hostname", () => {
    const u = p("https://contoh.test/album");
    expect(u).not.toBeNull();
    expect(u.hostname).toBe("contoh.test");
  });
  it.each([
    "http://contoh.test/album",
    "javascript:alert(1)",
    "data:text/html,halo",
    "ftp://contoh.test",
    "bukan url",
    "",
    null,
    undefined,
    123,
  ])("%s ditolak", (url) => {
    expect(p(url)).toBeNull();
  });
});

// ===========================================================================
// Bagian 2: statis JSX
// ===========================================================================
describe("KlasemenRingkas: kolom #, Tim, M, S, K, SG, Poin", () => {
  const fn = blokFungsi(BERANDA, "KlasemenRingkas");

  it("ada, berjudul 'Klasemen akhir', memakai table-wrapper + data-table", () => {
    expect(fn).not.toBeNull();
    expect(fn).toContain("<h4>Klasemen akhir</h4>");
    expect(fn).toMatch(/className="beranda-klasemen"/);
    expect(fn).toMatch(/className="table-wrapper"[\s\S]*className="data-table"/);
  });

  it("header kolom tepat urut #, Tim, M, S, K, SG, Poin", () => {
    const th = [...fn.matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((m) => m[1].trim());
    expect(th).toEqual(["#", "Tim", "M", "S", "K", "SG", "Poin"]);
  });

  it("sel baris urut peringkat, tim, menang, seri, kalah, selisih (formatSelisih), poin", () => {
    const tbody = fn.slice(fn.indexOf("<tbody>"));
    const td = [...tbody.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    const sel = td.map((isi) => {
      const m = isi.match(/\{(r\.\w+|namaTim\([^)]*\)|formatSelisih\([^)]*\))\}/);
      return m ? m[1] : isi.trim();
    });
    expect(sel).toEqual([
      "r.peringkat",
      "namaTim(r.teamNumber, r.teamColor)",
      "r.menang",
      "r.seri",
      "r.kalah",
      "formatSelisih(r.selisihGol)",
      "r.poin",
    ]);
  });

  it("KartuHasilTerakhir merender KlasemenRingkas hanya lewat tampilKlasemen", () => {
    const kartu = blokFungsi(BERANDA, "KartuHasilTerakhir");
    expect(kartu).toMatch(/\{tampilKlasemen && <KlasemenRingkas klasemen=\{klasemen\} \/>\}/);
    expect(kartu.split("<KlasemenRingkas").length - 1).toBe(1);
  });
});

describe("DokumentasiRingkas: maksimal 3 link lewat DokumentasiLink", () => {
  const fn = blokFungsi(BERANDA, "DokumentasiRingkas");

  it("impor DokumentasiLink dan BadgeJenisDokumentasi dari ./EventDocsPage", () => {
    expect(BERANDA).toMatch(
      /import\s*\{\s*(BadgeJenisDokumentasi,\s*DokumentasiLink|DokumentasiLink,\s*BadgeJenisDokumentasi)\s*\}\s*from\s*"\.\/EventDocsPage"/,
    );
  });

  it("batas 3, slice(0, batas), sisa = total - batas, tautan 'Dan N link lain' ke /events/:id", () => {
    expect(BERANDA).toMatch(/\nconst MAKS_DOKUMENTASI_BERANDA = 3;/);
    expect(fn).toContain("items.slice(0, MAKS_DOKUMENTASI_BERANDA).map(");
    expect(fn).toContain("const sisa = items.length - MAKS_DOKUMENTASI_BERANDA;");
    expect(fn).toMatch(/\{sisa > 0 && \(/);
    expect(fn).toMatch(/<Link to=\{`\/events\/\$\{eventId\}`\}>Dan \{sisa\} link lain<\/Link>/);
  });

  it("setiap item: badge jenis + DokumentasiLink, tanpa <a> atau href sendiri", () => {
    expect(fn).toContain("<BadgeJenisDokumentasi jenis={item.jenis} />");
    expect(fn).toContain("<DokumentasiLink item={item} />");
    expect(fn).not.toMatch(/<a\b|href=/);
    expect(fn).not.toMatch(/item\.url/);
  });

  it("kosong -> null (disembunyikan); galat -> pesan di bagian itu", () => {
    expect(fn).toMatch(/if \(!items\.length\) return null;/);
    expect(fn).toMatch(/if \(galat\)[\s\S]*\{galat\}/);
    // galat diperiksa lebih dulu daripada kosong (dokumentasi [] saat gagal).
    expect(fn.indexOf("if (galat)")).toBeLessThan(fn.indexOf("if (!items.length)"));
  });

  it("KartuHasilTerakhir mengoper eventId, dokumentasi, dan galatDokumentasi (football maupun non_football)", () => {
    const kartu = blokFungsi(BERANDA, "KartuHasilTerakhir");
    expect(kartu).toMatch(/<DokumentasiRingkas[\s\S]*?eventId=\{event\.id\}/);
    expect(kartu).toMatch(/items=\{sumber\.data\?\.dokumentasi \|\| \[\]\}/);
    expect(kartu).toMatch(/galat=\{sumber\.data\?\.galatDokumentasi \|\| ""\}/);
    // Tidak dibungkus syarat football.
    const sebelum = kartu.slice(0, kartu.indexOf("<DokumentasiRingkas"));
    expect(sebelum.slice(-80)).not.toMatch(/football\s*&&|ringkasan\s*&&/);
  });

  it("tidak ada dibuatOleh, judul pembuat, atau createdAt di kartu", () => {
    for (const n of ["DokumentasiRingkas", "KartuHasilTerakhir", "KlasemenRingkas", "muatHasilTerakhir"]) {
      const b = blokFungsi(BERANDA, n);
      expect(b, n).not.toMatch(/dibuatOleh|createdAt|username/);
    }
    expect(BERANDA).not.toContain("dibuatOleh");
  });
});

describe("EventDocsPage.jsx: DokumentasiLink dan badge dipakai bersama", () => {
  it("DokumentasiLink diekspor, tautan target=_blank + rel=noopener noreferrer, href dari parseHttpsUrl", () => {
    const fn = blokFungsi(DOCS, "DokumentasiLink");
    expect(fn).toMatch(/^export function DokumentasiLink\(/);
    expect(fn).toContain("const parsed = parseHttpsUrl(item.url);");
    expect(fn).toMatch(/if \(!parsed\)/);
    const a = fn.match(/<a\b[^>]*>/g);
    expect(a).toHaveLength(1);
    expect(a[0]).toContain("href={parsed.href}");
    expect(a[0]).toContain('target="_blank"');
    expect(a[0]).toContain('rel="noopener noreferrer"');
    // Cabang tidak valid tanpa tautan: diuji dengan merender DokumentasiLink (Bagian 2b).
  });

  it("BadgeJenisDokumentasi diekspor dengan kelas dan label yang sama seperti sebelumnya", () => {
    const fn = blokFungsi(DOCS, "BadgeJenisDokumentasi");
    expect(fn).toMatch(/^export function BadgeJenisDokumentasi\(\{ jenis \}\)/);
    expect(fn).toContain('className={`badge doc-jenis doc-jenis-${jenis}`}');
    expect(fn).toContain('{JENIS_LABEL[jenis] || "Lainnya"}');
  });

  it("DokumentasiList (halaman detail/dokumentasi) memakai badge dan DokumentasiLink yang sama", () => {
    const fn = blokFungsi(DOCS, "DokumentasiList");
    expect(fn).toContain("<BadgeJenisDokumentasi jenis={item.jenis} />");
    expect(fn).toContain("<DokumentasiLink item={item} />");
    // Tidak ada salinan markup badge lama di daftar.
    expect(fn).not.toContain("doc-jenis-");
    // Markup badge hanya di satu tempat di file.
    expect(DOCS.split("badge doc-jenis").length - 1).toBe(1);
  });
});

describe("Tanpa warna hex di style JSX", () => {
  it.each(["BerandaPage.jsx", "EventDocsPage.jsx"])("%s tidak menulis hex di style={{", (nama) => {
    const src = hapusKomentar(baca(nama));
    const styles = [...src.matchAll(/style=\{\{([\s\S]*?)\}\}/g)].map((m) => m[1]);
    for (const s of styles) expect(s, nama).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
  it("komponen baru di BerandaPage tidak memakai style inline sama sekali", () => {
    for (const n of ["KlasemenRingkas", "GalatSebagian", "DokumentasiRingkas", "KartuHasilTerakhir"]) {
      expect(blokFungsi(BERANDA, n), n).not.toMatch(/style=\{/);
    }
  });
});

// ===========================================================================
// Bagian 2b: komponen dirender (JSX diubah esbuild, h() tiruan tanpa React)
// D8 keterangan klasemen, D9 galat sebagian + "Coba lagi" (rencana, Tambahan).
// ===========================================================================
// esbuild ikut terpasang lewat vitest -> vite; dipakai hanya untuk mengubah JSX menjadi panggilan h().
const esbuild = require("esbuild");
const FRAG = Symbol("Frag");
const h = (type, props, ...anak) => ({ type, props: props || {}, anak });

/** Render pohon h(): komponen fungsi dipanggil, hasil menjadi node {type, props, children} atau string. */
function render(n) {
  if (n == null || n === false || n === true || n === "") return [];
  if (Array.isArray(n)) return n.flatMap(render);
  if (typeof n !== "object") return [String(n)];
  const { type, props, anak } = n;
  if (type === FRAG) return anak.flatMap(render);
  if (typeof type === "function") {
    return render(type({ ...props, children: anak.length <= 1 ? anak[0] : anak }));
  }
  return [{ type, props, children: anak.flatMap(render) }];
}
function semuaNode(pohon, hasil = [], leluhur = []) {
  for (const n of pohon) {
    if (typeof n === "string") continue;
    hasil.push({ node: n, leluhur });
    semuaNode(n.children, hasil, [...leluhur, n]);
  }
  return hasil;
}
const teks = (n) => (typeof n === "string" ? n : n.children.map(teks).join(""));
const punyaKelas = (n, k) => String(n.props.className || "").split(/\s+/).includes(k);
const tombolCobaLagi = (pohon) =>
  semuaNode(pohon).filter(({ node }) => node.type === "button" && teks(node).trim() === "Coba lagi");
const KETERANGAN_KLASEMEN = "M menang, S seri, K kalah, SG selisih gol";

function buatKomponen(srcBeranda = BERANDA, srcDocs = DOCS) {
  const bagian = [
    barisConst(srcBeranda, "isFootball"),
    barisConst(srcBeranda, "namaTim"),
    barisConst(srcBeranda, "formatSelisih"),
    barisConst(srcBeranda, "MAKS_DOKUMENTASI_BERANDA"),
    ...["Kartu", "KlasemenRingkas", "GalatSebagian", "DokumentasiRingkas", "KartuHasilTerakhir"].map((n) => {
      const b = blokFungsi(srcBeranda, n);
      if (!b) throw new Error(`${n} tidak ditemukan`);
      return b;
    }),
    blokFungsi(srcDocs, "parseHttpsUrl"),
    blokFungsi(srcDocs, "DokumentasiLink").replace(/^export /, ""),
  ];
  for (const b of bagian) if (!b) throw new Error("potongan sumber tidak ditemukan");
  const kode = esbuild.transformSync(bagian.join("\n"), { loader: "jsx", jsxFactory: "h", jsxFragment: "Frag" }).code;
  // eslint-disable-next-line no-new-func
  return new Function(
    "h",
    "Frag",
    "Link",
    "BadgeJenisDokumentasi",
    "formatTanggal",
    "labelWarna",
    `${kode}\nreturn { Kartu, KlasemenRingkas, GalatSebagian, DokumentasiRingkas, KartuHasilTerakhir, DokumentasiLink };`,
  )(
    h,
    FRAG,
    ({ to, children }) => h("Link", { to }, children),
    ({ jenis }) => h("badge", { jenis }),
    (v) => String(v),
    (v) => v,
  );
}

const K = buatKomponen();
const sumberKartu = (data, extra = {}) => ({ memuat: false, galat: "", data, cobaLagi: vi.fn(), ...extra });
const dataKartu = (extra = {}) => ({
  event: EVENT_FOOTBALL,
  pertandingan: PERTANDINGAN_OK,
  galatPertandingan: "",
  dokumentasi: [DOK(1)],
  galatDokumentasi: "",
  ...extra,
});
const renderKartu = (sumber) => render(h(K.KartuHasilTerakhir, { sumber }));
const diDalamKelas = (entri, k) => entri.leluhur.some((n) => punyaKelas(n, k));

describe("D8: keterangan singkatan di bawah tabel klasemen", () => {
  it("KlasemenRingkas merender p.form-hint dengan teks persis, setelah table-wrapper", () => {
    const pohon = render(h(K.KlasemenRingkas, { klasemen: PERTANDINGAN_OK.klasemen }));
    const akar = pohon[0];
    expect(punyaKelas(akar, "beranda-klasemen")).toBe(true);
    const iWrapper = akar.children.findIndex((n) => typeof n !== "string" && punyaKelas(n, "table-wrapper"));
    const iHint = akar.children.findIndex((n) => typeof n !== "string" && punyaKelas(n, "form-hint"));
    expect(iWrapper).toBeGreaterThanOrEqual(0);
    expect(iHint).toBeGreaterThan(iWrapper);
    expect(akar.children[iHint].type).toBe("p");
    expect(teks(akar.children[iHint])).toBe(KETERANGAN_KLASEMEN);
  });

  it("tampil di kartu hanya bersama tabel (tampilKlasemen)", () => {
    const ada = semuaNode(renderKartu(sumberKartu(dataKartu())));
    expect(ada.filter(({ node }) => node.type === "table")).toHaveLength(1);
    expect(ada.filter(({ node }) => teks(node) === KETERANGAN_KLASEMEN && node.type === "p")).toHaveLength(1);

    const tanpaSelesai = dataKartu({ pertandingan: { ...PERTANDINGAN_OK, pertandingan: [{ id: 2, status: "terjadwal" }] } });
    for (const data of [tanpaSelesai, dataKartu({ event: EVENT_NON_FOOTBALL }), dataKartu({ pertandingan: null })]) {
      const pohon = renderKartu(sumberKartu(data));
      expect(JSON.stringify(pohon)).not.toContain(KETERANGAN_KLASEMEN);
      expect(semuaNode(pohon).some(({ node }) => node.type === "table")).toBe(false);
    }
  });

  it("teks hanya ditulis sekali di sumber, di dalam KlasemenRingkas", () => {
    expect(BERANDA.split(KETERANGAN_KLASEMEN).length - 1).toBe(1);
    expect(blokFungsi(BERANDA, "KlasemenRingkas")).toContain(`<p className="form-hint">${KETERANGAN_KLASEMEN}</p>`);
  });
});

describe("D9: GalatSebagian (pesan + 'Coba lagi' opsional)", () => {
  it("dengan cobaLagi: pesan dan satu tombol type=button 'Coba lagi' yang memanggil cobaLagi", () => {
    const cobaLagi = vi.fn();
    const pohon = render(h(K.GalatSebagian, { pesan: "Skor gagal dimuat.", cobaLagi }));
    expect(punyaKelas(pohon[0], "beranda-galat-sebagian")).toBe(true);
    expect(teks(pohon[0])).toContain("Skor gagal dimuat.");
    const tombol = tombolCobaLagi(pohon);
    expect(tombol).toHaveLength(1);
    expect(tombol[0].node.props.type).toBe("button");
    tombol[0].node.props.onClick();
    expect(cobaLagi).toHaveBeenCalledTimes(1);
  });

  it.each([null, undefined, ""])("cobaLagi %s: pesan saja, tanpa tombol", (cobaLagi) => {
    const pohon = render(h(K.GalatSebagian, { pesan: "Dokumentasi gagal dimuat.", cobaLagi }));
    expect(teks(pohon[0])).toBe("Dokumentasi gagal dimuat.");
    expect(semuaNode(pohon).some(({ node }) => node.type === "button")).toBe(false);
  });

  it("tidak memakai style inline dan tidak membuat request sendiri", () => {
    const fn = blokFungsi(BERANDA, "GalatSebagian");
    expect(fn).not.toMatch(/style=\{|fetch\(|axios|XMLHttpRequest|useEffect|await /);
  });
});

describe("D9: tombol 'Coba lagi' di KartuHasilTerakhir (dirender dari sumber)", () => {
  it("tanpa galat sebagian: tidak ada tombol", () => {
    expect(tombolCobaLagi(renderKartu(sumberKartu(dataKartu())))).toHaveLength(0);
  });

  it("hanya dokumentasi gagal: satu tombol di bagian dokumentasi, memanggil sumber.cobaLagi", () => {
    const sumber = sumberKartu(dataKartu({ dokumentasi: [], galatDokumentasi: "Dokumentasi gagal dimuat." }));
    const pohon = renderKartu(sumber);
    const tombol = tombolCobaLagi(pohon);
    expect(tombol).toHaveLength(1);
    expect(diDalamKelas(tombol[0], "beranda-dokumentasi")).toBe(true);
    expect(tombol[0].node.props.type).toBe("button");
    expect(tombol[0].node.props.onClick).toBe(sumber.cobaLagi);
    // Skor tetap tampil.
    expect(semuaNode(pohon).some(({ node }) => punyaKelas(node, "beranda-skor"))).toBe(true);
  });

  it("hanya skor gagal: satu tombol di bagian skor (bukan dokumentasi), dokumentasi tetap tampil", () => {
    const sumber = sumberKartu(dataKartu({ pertandingan: null, galatPertandingan: "Skor gagal dimuat." }));
    const pohon = renderKartu(sumber);
    const tombol = tombolCobaLagi(pohon);
    expect(tombol).toHaveLength(1);
    expect(diDalamKelas(tombol[0], "beranda-dokumentasi")).toBe(false);
    const galat = tombol[0].leluhur.find((n) => punyaKelas(n, "beranda-galat-sebagian"));
    expect(galat).toBeDefined();
    expect(teks(galat)).toContain("Skor gagal dimuat.");
    tombol[0].node.props.onClick();
    expect(sumber.cobaLagi).toHaveBeenCalledTimes(1);
    expect(semuaNode(pohon).some(({ node }) => punyaKelas(node, "beranda-dokumentasi-daftar"))).toBe(true);
  });

  it("skor DAN dokumentasi gagal: tepat satu tombol, di dokumentasi; skor hanya pesan", () => {
    const sumber = sumberKartu(
      dataKartu({ pertandingan: null, galatPertandingan: "Skor gagal dimuat.", dokumentasi: [], galatDokumentasi: "Dokumentasi gagal dimuat." }),
    );
    const pohon = renderKartu(sumber);
    const tombol = tombolCobaLagi(pohon);
    expect(tombol).toHaveLength(1);
    expect(diDalamKelas(tombol[0], "beranda-dokumentasi")).toBe(true);
    expect(tombol[0].node.props.onClick).toBe(sumber.cobaLagi);
    const galatSkor = semuaNode(pohon).filter(
      ({ node, leluhur }) => punyaKelas(node, "beranda-galat-sebagian") && !leluhur.some((n) => punyaKelas(n, "beranda-dokumentasi")),
    );
    expect(galatSkor).toHaveLength(1);
    expect(teks(galatSkor[0].node)).toBe("Skor gagal dimuat.");
  });

  it("non_football: galat skor diabaikan; galat dokumentasi tetap mendapat tombol", () => {
    const tanpa = renderKartu(sumberKartu(dataKartu({ event: EVENT_NON_FOOTBALL, galatPertandingan: "Skor gagal dimuat." })));
    expect(tombolCobaLagi(tanpa)).toHaveLength(0);
    expect(JSON.stringify(tanpa)).not.toContain("Skor gagal dimuat.");
    const docGagal = renderKartu(
      sumberKartu(dataKartu({ event: EVENT_NON_FOOTBALL, dokumentasi: [], galatDokumentasi: "Dokumentasi gagal dimuat." })),
    );
    const tombol = tombolCobaLagi(docGagal);
    expect(tombol).toHaveLength(1);
    expect(diDalamKelas(tombol[0], "beranda-dokumentasi")).toBe(true);
  });

  it("galat seluruh kartu (sumber.galat): hanya tombol bawaan Kartu, bukan galat sebagian", () => {
    const pohon = renderKartu(sumberKartu(null, { galat: "Gagal memuat." }));
    expect(tombolCobaLagi(pohon)).toHaveLength(1);
    expect(JSON.stringify(pohon)).not.toContain("beranda-galat-sebagian");
  });

  it("sumber: setiap cobaLagi= di kartu berasal dari sumber.cobaLagi; GalatSebagian dipakai di kedua bagian", () => {
    const kartu = blokFungsi(BERANDA, "KartuHasilTerakhir");
    const nilai = [...kartu.matchAll(/cobaLagi=\{([^}]*)\}/g)].map((m) => m[1]);
    expect(nilai.length).toBeGreaterThanOrEqual(2);
    for (const v of nilai) expect(v).toContain("sumber.cobaLagi");
    expect(kartu).toMatch(/<GalatSebagian pesan=\{galatPertandingan\}/);
    expect(blokFungsi(BERANDA, "DokumentasiRingkas")).toMatch(/<GalatSebagian pesan=\{galat\} cobaLagi=\{cobaLagi\} \/>/);
  });

  it("tidak ada request baru di luar api.js", () => {
    expect(BERANDA).not.toMatch(/\bfetch\(|axios|XMLHttpRequest/);
    for (const n of ["GalatSebagian", "DokumentasiRingkas", "KartuHasilTerakhir", "KlasemenRingkas"]) {
      expect(blokFungsi(BERANDA, n), n).not.toMatch(/\bget[A-Z]\w*\(|cariEvent\(|useEffect|await /);
    }
  });
});

describe("DokumentasiLink dirender: hanya https menjadi <a>", () => {
  it("https valid: tepat satu <a> dengan href, target _blank, rel noopener noreferrer", () => {
    const a = semuaNode(render(h(K.DokumentasiLink, { item: DOK(1) }))).filter(({ node }) => node.type === "a");
    expect(a).toHaveLength(1);
    expect(a[0].node.props).toMatchObject({ href: "https://contoh.test/album-1", target: "_blank", rel: "noopener noreferrer" });
  });
  it.each(["http://contoh.test/x", "javascript:alert(1)", "", null])("%s: tanpa <a>", (url) => {
    const pohon = render(h(K.DokumentasiLink, { item: { id: 1, url, judul: "Album 1" } }));
    expect(semuaNode(pohon).some(({ node }) => node.type === "a" || node.props.href)).toBe(false);
  });
});

// ===========================================================================
// Bagian 3: CSS
// ===========================================================================
describe("App.css: kelas baru kartu hasil event", () => {
  const mulai = CSS.indexOf('/* Kartu "Hasil event terakhir"');
  const potong = () => {
    expect(mulai).toBeGreaterThanOrEqual(0);
    const akhir = CSS.indexOf("@media", mulai);
    return CSS.slice(mulai, akhir < 0 ? undefined : akhir);
  };

  it("mendefinisikan .beranda-klasemen, .beranda-dokumentasi, .beranda-dokumentasi-daftar", () => {
    const blok = potong();
    for (const k of [".beranda-klasemen", ".beranda-dokumentasi", ".beranda-dokumentasi-daftar", ".beranda-galat-sebagian"]) {
      expect(blok, k).toContain(k);
    }
  });

  it(".beranda-galat-sebagian hanya tata letak (tanpa warna, latar, atau border)", () => {
    // Aturan kelas itu sendiri (bukan hanya turunannya) ada.
    expect(potong()).toMatch(/\n\.beranda-galat-sebagian\s*\{[^}]*display:\s*flex/);
    const aturan = [...potong().matchAll(/\.beranda-galat-sebagian[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(aturan.length).toBeGreaterThan(0);
    for (const isi of aturan) {
      expect(isi).not.toMatch(/(^|[;\s])(color|background[\w-]*|border[\w-]*|fill|box-shadow)\s*:/);
      expect(isi).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
    }
  });

  it("tanpa hex/rgb literal; semua var(--...) terdefinisi di index.css", () => {
    const blok = potong();
    expect(blok).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(blok).not.toMatch(/\brgba?\(|\bhsla?\(/);
    const indexCss = baca("index.css");
    const token = [...new Set([...blok.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))];
    expect(token.length).toBeGreaterThan(0);
    for (const t of token) expect(indexCss, t).toMatch(new RegExp(`${t}:`));
  });

  it("tabel klasemen tidak melebar: wrapper dibatasi max-width 100% dan min-width 0", () => {
    const blok = potong();
    expect(blok).toMatch(/\.beranda-klasemen \.table-wrapper\s*\{[^}]*max-width:\s*100%/);
    expect(blok).toMatch(/\.beranda-klasemen,\s*\n\.beranda-dokumentasi\s*\{[^}]*min-width:\s*0/);
  });
});

// ===========================================================================
// Bagian 4: build tersalin
// ===========================================================================
describe("build frontend tersalin ke backend/public", () => {
  const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
  const mJs = html.match(/assets\/(index-[\w-]+\.js)/);
  const mCss = html.match(/assets\/(index-[\w-]+\.css)/);

  it("index.html merujuk tepat satu bundle index-*.js yang ada", () => {
    expect(mJs).not.toBeNull();
    expect(html.match(/assets\/index-[\w-]+\.js/g)).toHaveLength(1);
    expect(fs.existsSync(path.join(PUBLIC, "assets", mJs[1]))).toBe(true);
  });

  it("bundle JS memuat teks baru kartu hasil event", () => {
    const js = fs.readFileSync(path.join(PUBLIC, "assets", mJs[1]), "utf8");
    for (const t of [
      "Klasemen akhir",
      "Dokumentasi gagal dimuat.",
      "Skor gagal dimuat.",
      "link lain",
      "beranda-dokumentasi-daftar",
      "M menang, S seri, K kalah, SG selisih gol",
      "beranda-galat-sebagian",
    ]) {
      expect(js, t).toContain(t);
    }
    expect(js).toContain("allSettled");
  });

  it("bundle CSS memuat kelas baru", () => {
    expect(mCss).not.toBeNull();
    const css = fs.readFileSync(path.join(PUBLIC, "assets", mCss[1]), "utf8");
    for (const k of [".beranda-klasemen", ".beranda-dokumentasi", ".beranda-dokumentasi-daftar", ".beranda-galat-sebagian"]) {
      expect(css, k).toContain(k);
    }
  });
});

// Kunci: sumber asli (dengan komentar) memang berisi komponen ini, bukan hanya hasil hapusKomentar.
it("BerandaPage.jsx asli memuat KlasemenRingkas dan DokumentasiRingkas", () => {
  expect(BERANDA_ASLI).toContain("function KlasemenRingkas(");
  expect(BERANDA_ASLI).toContain("function DokumentasiRingkas(");
  expect(BERANDA_ASLI).toContain("function GalatSebagian(");
});
