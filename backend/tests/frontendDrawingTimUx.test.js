/**
 * T1 (rencana docs/rencana/2026-12-21-drawing-tim-ux.md): UX halaman Drawing Tim event.
 *
 * Frontend tidak punya runner tes, jadi modul murni diuji dari sini:
 * - Bagian 1: frontend/src/drawingTimUx.js (teksBagikanTim, counter acak, status lipat,
 *   ringkasan pot, kurangiGerak, salinTeks/bagikanTeks/tautanWhatsApp) dengan storage,
 *   navigator, dan document tiruan.
 * - Bagian 2: pemeriksaan statis EventTeamsPage.jsx dan App.css.
 * Data dummy saja ("Pemain 1", ...).
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";
import {
  KUNCI_POT_DILIPAT,
  bacaAcakKe,
  bandingPotPeserta,
  bacaDisimpanDari,
  bacaPotDilipat,
  bagikanTeks,
  catatDisimpanDari,
  kunciAcakKe,
  kunciDisimpanDari,
  kurangiGerak,
  naikkanAcakKe,
  potTersimpan,
  resetAcakKe,
  ringkasanPot,
  salinTeks,
  selangPengundian,
  simpanPotDilipat,
  tautanWhatsApp,
  teksBagikanTim,
  timSebagian,
  urutanPengundian,
} from "../../frontend/src/drawingTimUx.js";
import { formatTanggalWaktuWib } from "../../frontend/src/format.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function buatStorage({ lempar = false } = {}) {
  const map = new Map();
  return {
    map,
    getItem(k) {
      if (lempar) throw new Error("SecurityError");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (lempar) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem(k) {
      if (lempar) throw new Error("SecurityError");
      map.delete(k);
    },
  };
}

// ===========================================================================
// Bagian 1: modul murni
// ===========================================================================
describe("teksBagikanTim", () => {
  const event = { judul: "Fun Football Sabtu", tglEvent: "2026-12-26T23:00:00.000Z" };
  const tim = [
    {
      teamNumber: 2,
      teamColor: "Hitam",
      players: {
        GK: [{ id: 5, nama: "Pemain 5", noHp: "0800000005", pot: 2 }],
        DEF: [],
        MID: [{ id: 6, nama: "Pemain 6" }],
        FW: [{ id: 7, nama: "Pemain 7" }, { id: 8, nama: "Pemain 8" }],
      },
    },
    {
      teamNumber: 1,
      teamColor: "Merah",
      players: {
        FW: [{ id: 4, nama: "Pemain 4" }],
        MID: [{ id: 3, nama: "Pemain 3" }],
        DEF: [{ id: 2, nama: "Pemain 2" }, { id: 9, nama: "Pemain 9" }],
        GK: [{ id: 1, nama: "Pemain 1" }],
      },
    },
  ];

  it("format lengkap: judul kapital + tanggal, acak ke-N, tim urut nomor, posisi GK-DEF-MID-FW", () => {
    const teks = teksBagikanTim({ event, tim, acakKe: 3 });
    expect(teks.split("\n")).toEqual([
      `FUN FOOTBALL SABTU - ${formatTanggalWaktuWib(event.tglEvent)}`,
      "Hasil drawing tim (acak ke-3)",
      "",
      "TIM 1 - MERAH",
      "GK: Pemain 1",
      "DEF: Pemain 2, Pemain 9",
      "MID: Pemain 3",
      "FW: Pemain 4",
      "",
      "TIM 2 - HITAM",
      "GK: Pemain 5",
      "MID: Pemain 6",
      "FW: Pemain 7, Pemain 8",
    ]);
  });

  it("tanggal memakai helper format WIB yang sudah ada", () => {
    expect(teksBagikanTim({ event, tim: [] }).split("\n")[0]).toContain("WIB");
  });

  it("tanpa acakKe (atau 0/null/tidak valid): baris kedua tanpa nomor acak", () => {
    for (const acakKe of [undefined, null, 0, -1, "x"]) {
      expect(teksBagikanTim({ event, tim, acakKe }).split("\n")[1]).toBe("Hasil drawing tim");
    }
  });

  it("posisi kosong dilewati dan tidak ada nomor HP / pot di teks", () => {
    const teks = teksBagikanTim({ event, tim, acakKe: 1 });
    expect(teks).not.toMatch(/DEF:\s*$/m);
    expect(teks).not.toContain("0800000005");
    expect(teks).not.toMatch(/pot/i);
  });

  it("event tanpa tanggal dan tim tanpa warna tetap rapi", () => {
    const teks = teksBagikanTim({
      event: { judul: "Event Dummy" },
      tim: [{ teamId: 1, players: { GK: [{ nama: "Pemain 1" }] } }],
    });
    expect(teks.split("\n")).toEqual(["EVENT DUMMY", "Hasil drawing tim", "", "TIM 1", "GK: Pemain 1"]);
  });
});

describe("pengundian: urutanPengundian, selangPengundian, timSebagian", () => {
  const p = (id) => ({ id, nama: `Pemain ${id}` });
  const TIM = [
    { teamId: 1, players: { GK: [p(1)], DEF: [p(2), p(3)], MID: [p(4)], FW: [] } },
    { teamId: 2, players: { GK: [p(5)], DEF: [p(6)], MID: [p(7), p(8)], FW: [p(9)], LAMA: [p(10)] } },
  ];

  it("per posisi GK, DEF, MID, FW, lalu posisi lain; bergiliran antar tim", () => {
    expect(urutanPengundian(TIM).map((u) => `${u.posisi}:${u.tim}:${u.id}`)).toEqual([
      "GK:0:1",
      "GK:1:5",
      "DEF:0:2",
      "DEF:1:6",
      "DEF:0:3",
      "MID:0:4",
      "MID:1:7",
      "MID:1:8",
      "FW:1:9",
      "LAMA:1:10",
    ]);
  });

  it("input kosong/rusak aman", () => {
    expect(urutanPengundian(null)).toEqual([]);
    expect(urutanPengundian([{ teamId: 1 }])).toEqual([]);
  });

  it("selang: min(180, 5000/n), minimal 40, 0 bila kosong", () => {
    expect(selangPengundian(10)).toBe(180);
    expect(selangPengundian(30)).toBe(166);
    expect(selangPengundian(1000)).toBe(40);
    expect(selangPengundian(0)).toBe(0);
    expect(selangPengundian(undefined)).toBe(0);
  });

  it("timSebagian hanya memuat n pemain pertama dari urutan, bentuk data tetap", () => {
    const urutan = urutanPengundian(TIM);
    const sebagian = timSebagian(TIM, urutan, 3);
    expect(sebagian[0].players).toEqual({ GK: [p(1)], DEF: [p(2)], MID: [], FW: [] });
    expect(sebagian[1].players.GK).toEqual([p(5)]);
    expect(sebagian[1].players.MID).toEqual([]);
    expect(sebagian[0].teamId).toBe(1);
    expect(timSebagian(TIM, urutan, urutan.length)).toEqual(TIM);
    expect(timSebagian(TIM, urutan, 0).every((t) => Object.values(t.players).every((a) => a.length === 0))).toBe(true);
  });
});

describe("urutan Pot Pemain: potTersimpan + bandingPotPeserta", () => {
  const ep = (nama, skillPot, potUntukEvent = null) => ({ potUntukEvent, player: { nama, skillPot } });

  it("pot event menang atas master; tanpa keduanya -> null", () => {
    expect(potTersimpan(ep("A", 3))).toBe(3);
    expect(potTersimpan(ep("A", 3, 1))).toBe(1);
    expect(potTersimpan(ep("A", null))).toBeNull();
    expect(potTersimpan(null)).toBeNull();
  });

  it("urut pot naik, tanpa pot di akhir, pot sama urut nama", () => {
    const list = [ep("Dodi", 2), ep("budi", 1, 3), ep("Andi", 2), ep("Eko", null), ep("Caca", 4, 1)];
    expect([...list].sort(bandingPotPeserta).map((x) => x.player.nama)).toEqual(["Caca", "Andi", "Dodi", "budi", "Eko"]);
  });

  it("halaman mengurutkan kolom pot dengan bandingPotPeserta (pot tersimpan, bukan pilihan belum disimpan)", () => {
    expect(PAGE).toMatch(/\.sort\(bandingPotPeserta\)/);
    expect(UX).not.toMatch(/potEdits/);
  });
});

describe("counter Acak ke-N (sessionStorage per event)", () => {
  it("baca default 0, naik 1 per acak, reset ke 0", () => {
    const s = buatStorage();
    expect(bacaAcakKe(7, s)).toBe(0);
    expect(naikkanAcakKe(7, s)).toBe(1);
    expect(naikkanAcakKe(7, s)).toBe(2);
    expect(bacaAcakKe(7, s)).toBe(2);
    expect(s.map.get(kunciAcakKe(7))).toBe("2");
    expect(bacaAcakKe(8, s)).toBe(0);
    expect(resetAcakKe(7, s)).toBe(0);
    expect(bacaAcakKe(7, s)).toBe(0);
    expect(s.map.has(kunciAcakKe(7))).toBe(false);
  });

  it("kunci berisi id event", () => {
    expect(kunciAcakKe(12)).toBe("drawingTim.acakKe.12");
    expect(kunciDisimpanDari(12)).toBe("drawingTim.disimpanDariAcak.12");
  });

  it("nilai rusak dibaca 0", () => {
    const s = buatStorage();
    for (const v of ["abc", "-3", "1.5", ""]) {
      s.map.set(kunciAcakKe(1), v);
      expect(bacaAcakKe(1, s)).toBe(0);
    }
  });

  it("storage melempar / tidak ada: tidak error", () => {
    const s = buatStorage({ lempar: true });
    expect(bacaAcakKe(1, s)).toBe(0);
    expect(naikkanAcakKe(1, s)).toBe(1);
    expect(resetAcakKe(1, s)).toBe(0);
    expect(bacaAcakKe(1, null)).toBe(0);
  });

  it("Disimpan dari acak ke-N: dicatat, dibaca, N kosong menghapus", () => {
    const s = buatStorage();
    expect(bacaDisimpanDari(3, s)).toBe(null);
    expect(catatDisimpanDari(3, 4, s)).toBe(4);
    expect(bacaDisimpanDari(3, s)).toBe(4);
    expect(catatDisimpanDari(3, 0, s)).toBe(null);
    expect(bacaDisimpanDari(3, s)).toBe(null);
  });
});

describe("status lipat Pot Pemain (localStorage)", () => {
  it("default terbuka; simpan dan baca", () => {
    const s = buatStorage();
    expect(KUNCI_POT_DILIPAT).toBe("drawingTim.potDilipat");
    expect(bacaPotDilipat(s)).toBe(false);
    expect(simpanPotDilipat(true, s)).toBe(true);
    expect(bacaPotDilipat(s)).toBe(true);
    expect(simpanPotDilipat(false, s)).toBe(false);
    expect(bacaPotDilipat(s)).toBe(false);
  });

  it("storage melempar: default terbuka tanpa error", () => {
    const s = buatStorage({ lempar: true });
    expect(bacaPotDilipat(s)).toBe(false);
    expect(simpanPotDilipat(true, s)).toBe(true);
  });
});

describe("ringkasanPot", () => {
  it("N pemain, M pot diubah (+ belum disimpan bila ada)", () => {
    expect(ringkasanPot({ jumlahPemain: 12, jumlahDiubah: 3 })).toBe("12 pemain, 3 pot diubah");
    expect(ringkasanPot({ jumlahPemain: 12, jumlahDiubah: 3, jumlahBelumDisimpan: 2 })).toBe(
      "12 pemain, 3 pot diubah, 2 belum disimpan"
    );
    expect(ringkasanPot()).toBe("0 pemain, 0 pot diubah");
  });
});

describe("kurangiGerak", () => {
  it("membaca prefers-reduced-motion lewat matchMedia", () => {
    const win = (matches) => ({ matchMedia: vi.fn(() => ({ matches })) });
    const w = win(true);
    expect(kurangiGerak(w)).toBe(true);
    expect(w.matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(kurangiGerak(win(false))).toBe(false);
    expect(kurangiGerak({})).toBe(false);
    expect(kurangiGerak(undefined)).toBe(false);
  });
});

describe("bagikan / salin", () => {
  it("tautanWhatsApp meng-encode teks", () => {
    expect(tautanWhatsApp("A & B\nC")).toBe("https://wa.me/?text=A%20%26%20B%0AC");
  });

  it("navigator.share dipakai bila ada", async () => {
    const nav = { share: vi.fn(async () => {}), clipboard: { writeText: vi.fn() } };
    expect(await bagikanTeks({ title: "T", text: "isi" }, { nav })).toBe("dibagikan");
    expect(nav.share).toHaveBeenCalledWith({ title: "T", text: "isi" });
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("AbortError (dibatalkan pengguna) diabaikan, tidak menyalin", async () => {
    const err = Object.assign(new Error("batal"), { name: "AbortError" });
    const nav = { share: vi.fn(async () => Promise.reject(err)), clipboard: { writeText: vi.fn() } };
    expect(await bagikanTeks({ title: "T", text: "isi" }, { nav })).toBe("batal");
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("share gagal (bukan AbortError) atau tidak ada: salin ke clipboard", async () => {
    const nav1 = {
      share: vi.fn(async () => Promise.reject(new Error("NotAllowed"))),
      clipboard: { writeText: vi.fn(async () => {}) },
    };
    expect(await bagikanTeks({ title: "T", text: "isi" }, { nav: nav1 })).toBe("disalin");
    expect(nav1.clipboard.writeText).toHaveBeenCalledWith("isi");

    const nav2 = { clipboard: { writeText: vi.fn(async () => {}) } };
    expect(await bagikanTeks({ title: "T", text: "isi" }, { nav: nav2 })).toBe("disalin");
  });

  function docTiruan(hasilCopy) {
    const body = { anak: [], appendChild: vi.fn((el) => body.anak.push(el)), removeChild: vi.fn() };
    return {
      body,
      createElement: vi.fn(() => ({ value: "", style: {}, setAttribute: vi.fn(), select: vi.fn() })),
      execCommand: vi.fn(() => hasilCopy),
    };
  }

  it("fallback textarea + execCommand bila clipboard tidak ada/gagal", async () => {
    const doc = docTiruan(true);
    expect(await salinTeks("isi", { nav: {}, doc })).toBe(true);
    expect(doc.createElement).toHaveBeenCalledWith("textarea");
    expect(doc.execCommand).toHaveBeenCalledWith("copy");
    expect(doc.body.anak[0].value).toBe("isi");
    expect(doc.body.removeChild).toHaveBeenCalled();

    const navGagal = { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error("x"))) } };
    expect(await salinTeks("isi", { nav: navGagal, doc: docTiruan(true) })).toBe(true);
  });

  it("semua cara gagal: 'gagal'", async () => {
    expect(await bagikanTeks({ title: "T", text: "isi" }, { nav: {}, doc: docTiruan(false) })).toBe("gagal");
    expect(await bagikanTeks({ title: "T", text: "isi" }, { nav: {}, doc: undefined })).toBe("gagal");
  });
});

// ===========================================================================
// Bagian 2: pemeriksaan statis
// ===========================================================================
function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

const PAGE = hapusKomentar(baca("EventTeamsPage.jsx"));
const UX = hapusKomentar(baca("drawingTimUx.js"));
const CSS = baca("App.css");

/**
 * Potongan JSX dari `<tag ... className=...kelas...` sampai penutup tag dengan nama sama (tingkat dangkal).
 * className boleh string atau ekspresi (ternary, template). Nama kelas harus utuh: "pot-bar" tidak
 * cocok dengan "pot-bar-simpan".
 */
function blokKelas(src, kelas) {
  const i = src.search(
    new RegExp(`className=(?:"[^"]*?|\\{(?:[^{}]|\\{[^{}]*\\})*?)(?<![\\w-])${kelas}(?![\\w-])`),
  );
  if (i < 0) return null;
  const mulai = src.lastIndexOf("<", i);
  const tag = src.slice(mulai + 1).match(/^\w+/)[0];
  let d = 0;
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = mulai;
  let m;
  while ((m = re.exec(src))) {
    if (m[0].startsWith("</")) d--;
    else d++;
    if (d === 0) return src.slice(mulai, m.index + m[0].length);
  }
  return src.slice(mulai);
}

describe("EventTeamsPage.jsx: tata letak tombol", () => {
  it("kepala halaman tidak lagi berisi tombol Acak", () => {
    const kepala = blokKelas(PAGE, "page-header");
    expect(kepala).toBeTruthy();
    expect(kepala).not.toMatch(/handleRandomize|<button/);
  });

  it("tombol Acak / Acak ulang ada di kepala section Pratinjau (rencana 2026-12-25), bukan di bar Pot", () => {
    const pot = blokKelas(PAGE, "pot-section");
    const bar = blokKelas(pot, "pot-bar");
    // Div pembungkusnya (kelas ternary), bukan tombol pot-bar-simpan di dalamnya.
    expect(bar).toMatch(/^<div className=\{potBelumDisimpan \? "pot-bar pot-bar-aktif" : "pot-bar"\}>/);
    expect(bar).toMatch(/<\/div>$/);
    expect(bar.match(/<button\b/g)).toHaveLength(1);
    expect(bar).toMatch(/onClick=\{handleSimpanPot\}/);
    expect(bar).not.toMatch(/handleRandomize/);
    const pratinjau = blokKelas(PAGE, "pratinjau-section");
    expect(pratinjau).toBeTruthy();
    const kepala = blokKelas(pratinjau, "pratinjau-kepala");
    const iAcak = kepala.indexOf("onClick={handleRandomize}");
    const iSimpan = kepala.indexOf("onClick={handleSave}");
    expect(iAcak).toBeGreaterThan(-1);
    expect(iSimpan).toBeGreaterThan(iAcak);
    expect(kepala).toMatch(/\? "Acak ulang"\s*: "Acak"/);
    // Section Pratinjau selalu tampil untuk kelolaEvent (admin, EO) di event football (kosong: "Belum diacak").
    expect(PAGE).toMatch(/\{bisaKelolaEvent && football && \(\s*<fieldset className="config-section pratinjau-section/);
    expect(pratinjau).toMatch(/Belum diacak/);
    // Satu tombol Acak di halaman; overlay memakai prop onAcakUlang.
    expect(PAGE.match(/onClick=\{handleRandomize\}/g)).toHaveLength(1);
    expect(PAGE).toMatch(/onAcakUlang=\{handleRandomize\}/);
  });

  it("baris aksi berada di luar isi yang dilipat (tetap terlihat saat dilipat)", () => {
    const pot = blokKelas(PAGE, "pot-section");
    const iIsi = pot.indexOf('id="pot-pemain-isi"');
    const iBar = pot.indexOf('className={potBelumDisimpan ? "pot-bar');
    expect(iIsi).toBeGreaterThan(-1);
    expect(iBar).toBeGreaterThan(iIsi);
    // div isi (termasuk div di dalamnya) sudah ditutup sebelum baris aksi dimulai.
    const potongan = pot.slice(pot.lastIndexOf("<div", iIsi), pot.lastIndexOf("<div", iBar));
    const buka = (potongan.match(/<div\b/g) || []).length;
    const tutup = (potongan.match(/<\/div>/g) || []).length;
    expect(tutup).toBe(buka);
  });
});

describe("EventTeamsPage.jsx: Pot Pemain bisa dilipat", () => {
  it("judul berupa tombol dengan aria-expanded dan aria-controls ke isi", () => {
    expect(PAGE).toMatch(/aria-expanded=\{!potDilipat\}/);
    expect(PAGE).toMatch(/aria-controls="pot-pemain-isi"/);
    expect(PAGE).toMatch(/id="pot-pemain-isi" className="pot-isi" hidden=\{potDilipat\}/);
    expect(PAGE).toMatch(/className="pot-chevron"/);
  });

  it("status lipat dibaca/disimpan lewat helper localStorage dan ringkasan tampil saat dilipat", () => {
    expect(PAGE).toMatch(/useState\(\(\) => bacaPotDilipat\(\)\)/);
    expect(PAGE).toMatch(/simpanPotDilipat\(/);
    expect(PAGE).toMatch(/ringkasanPot\(/);
  });
});

describe("EventTeamsPage.jsx: animasi acak", () => {
  it("overlay 'Mengacak tim...' dengan durasi minimal dan menghormati prefers-reduced-motion", () => {
    expect(PAGE).toMatch(/Mengacak tim\.\.\./);
    expect(PAGE).toMatch(/DURASI_ANIMASI_MS = 1000/);
    expect(PAGE).toMatch(/kurangiGerak\(\)/);
    expect(PAGE).toMatch(/clearInterval\(/);
    expect(PAGE).toMatch(/clearTimeout\(/);
  });

  it("CSS mematikan animasi saat prefers-reduced-motion", () => {
    const blok = [...CSS.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    expect(blok.some((b) => /\.acak-nama/.test(b) && /\.acak-muncul > \.team-card/.test(b) && /animation: none/.test(b))).toBe(
      true
    );
  });

  it("baris Simpan pot menempel di bawah layar di HP (safe-area) hanya saat ada pot belum disimpan", () => {
    expect(CSS).toMatch(/\.pot-bar\.pot-bar-aktif \{\s*position: sticky;[\s\S]*?env\(safe-area-inset-bottom\)/);
    expect(PAGE).toMatch(/className=\{potBelumDisimpan \? "pot-bar pot-bar-aktif" : "pot-bar"\}/);
  });
});

describe("EventTeamsPage.jsx: pengundian dan pratinjau melayang (rencana 2026-12-25)", () => {
  const i = PAGE.indexOf("function OverlayAcak(");
  const OVERLAY = PAGE.slice(i, PAGE.indexOf("const alasanCadangan", i));

  it("tiga tahap: kocok (tanpa hasil), undi (urutanPengundian + timSebagian), selesai", () => {
    expect(i).toBeGreaterThan(-1);
    expect(OVERLAY).toMatch(
      /const tahap = !hasil \? "kocok" : !beranimasi \|\| dilewati \|\| tampil >= urutan\.length \? "selesai" : "undi";/
    );
    expect(OVERLAY).toMatch(/urutanPengundian\(hasil\.teams\)/);
    expect(OVERLAY).toMatch(/timSebagian\(hasil\.teams, urutan, tampil\)/);
    expect(OVERLAY).toMatch(/setInterval\(\(\) => setTampil\(\(n\) => n \+ 1\), selangPengundian\(urutan\.length\)\)/);
    expect((OVERLAY.match(/clearInterval\(interval\)/g) || []).length).toBe(2);
  });

  it("Lewati saat undi; Tutup / Acak ulang / Simpan hasil saat selesai; Esc dan klik luar hanya saat selesai", () => {
    expect(OVERLAY).toMatch(/onClick=\{\(\) => setDilewati\(true\)\}[\s\S]*?Lewati/);
    expect(OVERLAY).toMatch(/onClick=\{onTutup\}/);
    expect(OVERLAY).toMatch(/onClick=\{onAcakUlang\}/);
    expect(OVERLAY).toMatch(/onClick=\{onSimpan\}/);
    expect(OVERLAY).toMatch(/if \(tahap !== "selesai" \|\| konfirmasiTerbuka\) return undefined;[\s\S]*?"Escape"/);
    expect(OVERLAY).toMatch(/role="dialog"/);
  });

  it("hasil API dimasukkan ke overlay; gagal menutup overlay; simpan berhasil menutup overlay", () => {
    expect(PAGE).toMatch(/setAnimasi\(\(a\) => \(a \? \{ \.\.\.a, hasil \} : a\)\)/);
    expect(PAGE).toMatch(/setError\(err\.message\);\s*setAnimasi\(null\);/);
    expect(PAGE).toMatch(/setSaved\(hasil\);\s*setAnimasi\(null\);/);
    expect(PAGE).toMatch(/key=\{animasi\.nomor\}/);
    // Overlay hasil yang terbuka tidak membuat halaman sibuk (tombol di overlay tetap aktif).
    expect(PAGE).toMatch(/Boolean\(animasi && !animasi\.hasil\)/);
  });

  it("Pot Pemain berupa kolom per posisi (GK, DEF, MID, FW), tanpa tabel lama", () => {
    expect(PAGE).toMatch(/const kolomPot = \[\.\.\.POSISI_LIST, null\]/);
    expect(PAGE).toMatch(/\.filter\(\(k\) => k\.pos \|\| k\.rows\.length > 0\)/);
    expect(PAGE).toMatch(/className="pot-grid"/);
    expect(PAGE).not.toMatch(/pot-table/);
    expect(PAGE).toMatch(/Master \(\{master \?\? "-"\}\)/);
  });

  it("review: galat tampil di overlay, kocok statis saat gerak dikurangi, Esc/klik luar diabaikan saat konfirmasi", () => {
    expect(OVERLAY).toMatch(/\{error && \(\s*<p className="login-error acak-galat" role="alert">/);
    expect(PAGE).toMatch(/error=\{error\}\s*konfirmasiTerbuka=\{showConfirm\}/);
    expect(OVERLAY).toMatch(/if \(!beranimasi \|\| tahap !== "kocok"/);
    expect(OVERLAY).toMatch(/if \(tahap !== "selesai" \|\| konfirmasiTerbuka\) return undefined;/);
    expect(OVERLAY).toMatch(/if \(selesai && !saving && !konfirmasiTerbuka\) onTutup\(\);/);
  });

  it("review: fokus masuk ke panel, Tab dijebak di panel, fokus kembali saat ditutup, status sr-only", () => {
    expect(OVERLAY).toMatch(/panelRef\.current\?\.focus\(\)/);
    expect(OVERLAY).toMatch(/asal\.focus\(\)/);
    expect((OVERLAY.match(/onKeyDown=\{jebakTab\}/g) || []).length).toBe(2);
    expect((OVERLAY.match(/role="dialog"/g) || []).length).toBe(2);
    expect(PAGE).toMatch(/nomorOverlayRef\.current \+= 1;/);
    expect(OVERLAY).toMatch(/className="sr-only" role="status"/);
    // Hasil acak di overlay hanya nama pemain (tanpa pot).
    expect(OVERLAY).toMatch(/<TeamCard\s+key=\{team\.teamId\}/);
    expect(OVERLAY).not.toMatch(/showPot/);
    // Pratinjau, cadangan, dan hasil tersimpan juga tanpa pot.
    expect(PAGE).not.toMatch(/showPot|potPemain|\(Pot \{/);
    expect(OVERLAY).not.toMatch(/aria-live=\{selesai/);
  });

  it("CSS: kolom pot responsif lewat container query di .pot-isi, bukan pembungkus halaman", () => {
    expect(CSS).toMatch(/\.pot-isi \{\s*container-type: inline-size;/);
    expect(CSS).not.toMatch(/\.drawing-tim \{\s*container-type/);
    expect(CSS).toMatch(/@container \(max-width: 900px\)/);
    expect(CSS).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.player-list li\.pemain-baru \{\s*animation: none;/);
  });
});

describe("EventTeamsPage.jsx: counter dan Bagikan", () => {
  it("counter Acak ke-N dan Disimpan dari acak ke-N", () => {
    expect(PAGE).toMatch(/Acak ke-\{acakKe\}/);
    expect(PAGE).toMatch(/Disimpan dari acak ke-\{disimpanDari\}/);
    expect(PAGE).toMatch(/naikkanAcakKe\(id\)/);
    // reset setelah simpan hasil dan saat jumlah tim diubah
    expect((PAGE.match(/resetAcakKe\(id\)/g) || []).length).toBeGreaterThanOrEqual(2);
  });

  it("Bagikan hanya untuk hasil tersimpan, memakai teksBagikanTim + bagikanTeks + tautan WhatsApp", () => {
    expect(PAGE).toMatch(/teksBagikanTim\(\{ event, tim: saved, acakKe: disimpanDari \}\)/);
    expect(PAGE).toMatch(/disabled=\{saved\.length === 0 \|\| membagikan\}/);
    expect(PAGE).toMatch(/Buka WhatsApp/);
    expect(PAGE).toMatch(/target="_blank" rel="noopener noreferrer"/);
  });

  it("drawingTimUx.js memakai navigator.share dengan fallback clipboard dan textarea", () => {
    expect(UX).toMatch(/nav\.share\(\{ title, text \}\)/);
    expect(UX).toMatch(/AbortError/);
    expect(UX).toMatch(/clipboard\.writeText/);
    expect(UX).toMatch(/execCommand\?\.\("copy"\)/);
    expect(UX).toMatch(/https:\/\/wa\.me\/\?text=/);
  });
});

describe("API hanya lewat api.js", () => {
  it.each([
    ["EventTeamsPage.jsx", PAGE],
    ["drawingTimUx.js", UX],
  ])("%s tidak memanggil fetch / XMLHttpRequest / axios langsung", (_f, src) => {
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
  });
});
