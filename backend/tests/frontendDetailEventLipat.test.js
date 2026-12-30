/**
 * Tugas 4 rencana docs/rencana/2026-12-26-detail-event-collapse.md, sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji statis dari sini:
 * - SectionLipat.jsx: tombol ARIA (aria-expanded, aria-controls = id isi), isi `hidden`, chevron aria-hidden,
 *   tombol hanya bila bisa dilipat, tanpa fetch dan tanpa warna hex.
 * - EventDetailPage.jsx: PesertaEvent dan TimEvent memakai SectionLipat, default tertutup, ringkasan di luar isi
 *   yang dilipat; pot tidak lagi tampil di kartu tim.
 * - App.css: aturan .section-lipat-* tanpa warna hex.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

/** Potong sumber dari `function nama(` sampai deklarasi tingkat atas berikutnya. */
function potongFungsi(src, nama) {
  const awal = src.search(new RegExp(`^(export\\s+(default\\s+)?)?function\\s+${nama}\\s*\\(`, "m"));
  if (awal < 0) throw new Error(`fungsi ${nama} tidak ditemukan`);
  const sisa = src.slice(awal + 1);
  const akhirRel = sisa.search(/^(export\s|function\s|const\s|let\s)/m);
  return akhirRel < 0 ? src.slice(awal) : src.slice(awal, awal + 1 + akhirRel);
}

const HEX = /#[0-9a-fA-F]{3,8}\b/;

// ===========================================================================
// (a) SectionLipat.jsx
// ===========================================================================
describe("SectionLipat.jsx", () => {
  const src = hapusKomentar(baca("SectionLipat.jsx"));

  it("export default fungsi SectionLipat dengan prop id, judul, terbuka, onUbah, ringkasan, bisaDilipat", () => {
    expect(src).toMatch(/export\s+default\s+function\s+SectionLipat\s*\(/);
    for (const prop of ["id", "judul", "terbuka", "onUbah", "ringkasan", "bisaDilipat"]) {
      expect(src).toMatch(new RegExp(`\\b${prop}\\b`));
    }
  });

  it("tombol asli type=button dengan aria-expanded dan aria-controls={id}", () => {
    // Atribut tombol sampai elemen anak pertama (`=>` di onClick membuat `[\s\S]*?>` berhenti terlalu dini).
    const tombol = src.match(/<button[\s\S]*?(?=<span)/);
    expect(tombol).not.toBeNull();
    expect(tombol[0]).toMatch(/type="button"/);
    expect(tombol[0]).toMatch(/aria-expanded=\{/);
    expect(tombol[0]).toMatch(/aria-controls=\{id\}/);
    expect(tombol[0]).toMatch(/onClick=\{[^}]*onUbah\(/);
  });

  it("aria-expanded mengikuti status yang sama dengan atribut hidden isi", () => {
    const expanded = src.match(/aria-expanded=\{!\s*(\w+)\s*\}/);
    const hidden = src.match(/hidden=\{\s*(\w+)\s*\}/);
    expect(expanded).not.toBeNull();
    expect(hidden).not.toBeNull();
    expect(expanded[1]).toBe(hidden[1]);
  });

  it("isi memakai id={id} dan hidden=, bukan dibuang dari DOM", () => {
    const isi = src.match(/<div[^>]*id=\{id\}[^>]*>/);
    expect(isi).not.toBeNull();
    expect(isi[0]).toMatch(/hidden=\{/);
    expect(isi[0]).toMatch(/section-lipat-isi/);
  });

  it("chevron dekoratif aria-hidden di dalam tombol", () => {
    const tombolBlok = src.match(/<button[\s\S]*?<\/button>/);
    expect(tombolBlok).not.toBeNull();
    expect(tombolBlok[0]).toMatch(/section-lipat-chevron[^>]*aria-hidden="true"|aria-hidden="true"[^>]*section-lipat-chevron/);
  });

  it("tombol dan pembungkus isi hanya dirender bila bisaDilipat", () => {
    // Kedua cabang berbentuk `bisaDilipat ? (<...>) : (...)`.
    expect(src).toMatch(/bisaDilipat\s*\?\s*\(\s*<button/);
    expect(src).toMatch(/bisaDilipat\s*\?\s*\(\s*<div[^>]*id=\{id\}/);
    // Tertutup hanya mungkin bila bisa dilipat.
    expect(src).toMatch(/bisaDilipat\s*&&\s*!\s*terbuka/);
  });

  it("ringkasan dirender di luar pembungkus isi yang dilipat", () => {
    const iRingkasan = src.indexOf("{ringkasan}");
    const iIsi = src.search(/<div[^>]*id=\{id\}/);
    expect(iRingkasan).toBeGreaterThan(-1);
    expect(iIsi).toBeGreaterThan(-1);
    expect(iRingkasan).toBeLessThan(iIsi);
  });

  it("tanpa fetch langsung dan tanpa warna hex", () => {
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(HEX);
  });
});

// ===========================================================================
// (b) PesertaEvent dan TimEvent di EventDetailPage.jsx
// ===========================================================================
describe("EventDetailPage.jsx: section Peserta dan Tim bisa dilipat", () => {
  const src = hapusKomentar(baca("EventDetailPage.jsx"));
  const peserta = potongFungsi(src, "PesertaEvent");
  const tim = potongFungsi(src, "TimEvent");
  const timCard = potongFungsi(src, "TimCard");

  it("mengimpor SectionLipat dari ./SectionLipat", () => {
    expect(src).toMatch(/import\s+SectionLipat\s+from\s+["']\.\/SectionLipat(\.jsx)?["']/);
  });

  for (const [nama, potongan, idIsi] of [
    ["PesertaEvent", () => peserta, "detail-peserta-isi"],
    ["TimEvent", () => tim, "detail-tim-isi"],
  ]) {
    describe(nama, () => {
      it("memakai SectionLipat dengan id isi sendiri", () => {
        const s = potongan();
        const el = s.match(/<SectionLipat[\s\S]*?>/);
        expect(el).not.toBeNull();
        expect(el[0]).toContain(`id="${idIsi}"`);
        expect(s).toMatch(/<\/SectionLipat>/);
        expect(s).not.toMatch(/<fieldset/);
      });

      it("default tertutup: useState(false) dihubungkan ke terbuka/onUbah", () => {
        const s = potongan();
        const st = s.match(/const\s+\[\s*(\w+)\s*,\s*(\w+)\s*\]\s*=\s*useState\(\s*false\s*\)/);
        expect(st).not.toBeNull();
        const el = s.match(/<SectionLipat[\s\S]*?>/)[0];
        expect(el).toContain(`terbuka={${st[1]}}`);
        expect(el).toContain(`onUbah={${st[2]}}`);
      });

      it("ringkasan lewat prop dan bisaDilipat bergantung pada adanya data", () => {
        const el = potongan().match(/<SectionLipat[\s\S]*?>/)[0];
        expect(el).toMatch(/ringkasan=\{\w+\}/);
        expect(el).toMatch(/bisaDilipat=\{\w+\}/);
      });
    });
  }

  it("id isi peserta dan tim berbeda dan masing-masing hanya muncul sekali", () => {
    expect(src.match(/detail-peserta-isi/g)).toHaveLength(1);
    expect(src.match(/detail-tim-isi/g)).toHaveLength(1);
  });

  it("PesertaEvent: tombol tidak dirender bila tidak ada peserta", () => {
    const def = peserta.match(/const\s+(\w+)\s*=\s*peserta\.length\s*>\s*0/);
    expect(def).not.toBeNull();
    expect(peserta).toContain(`bisaDilipat={${def[1]}}`);
  });

  it("PesertaEvent: badge GK/DEF/MID/FW, Hadir, Sudah bayar ada di prop ringkasan, bukan di isi", () => {
    const nama = peserta.match(/ringkasan=\{(\w+)\}/)[1];
    const iDef = peserta.search(new RegExp(`const\\s+${nama}\\s*=`));
    const iReturn = peserta.search(/return\s*\(\s*<SectionLipat/);
    expect(iDef).toBeGreaterThan(-1);
    expect(iReturn).toBeGreaterThan(iDef);
    const ringkasan = peserta.slice(iDef, iReturn);
    expect(ringkasan).toMatch(/perPosisi\.map/);
    expect(ringkasan).toMatch(/Hadir\s*\{hadir\}/);
    expect(ringkasan).toMatch(/Sudah bayar\s*\{sudahBayar\}/);
    // "Sudah bayar" hanya untuk yang punya kapabilitas lihatPembayaran (admin, EO, keuangan).
    expect(ringkasan).toMatch(/lihatPembayaran\s*&&\s*\(\s*<span[^>]*>\s*Sudah bayar/);

    const isi = peserta.slice(peserta.search(/<SectionLipat/));
    expect(isi).not.toMatch(/perPosisi\.map/);
    expect(isi).not.toMatch(/Hadir\s*\{hadir\}/);
    expect(isi).not.toMatch(/Sudah bayar\s*\{sudahBayar\}/);
    // Tabel peserta tetap di isi yang dilipat.
    expect(isi).toMatch(/<table/);
  });

  it("PesertaEvent: POSISI_LIST berisi GK, DEF, MID, FW", () => {
    expect(src).toMatch(/const\s+POSISI_LIST\s*=\s*\[\s*"GK"\s*,\s*"DEF"\s*,\s*"MID"\s*,\s*"FW"\s*\]/);
  });

  it("TimEvent: tombol tidak dirender bila tim belum disimpan", () => {
    const def = tim.match(/const\s+(\w+)\s*=\s*teams\.length\s*>\s*0/);
    expect(def).not.toBeNull();
    expect(tim).toContain(`bisaDilipat={${def[1]}}`);
  });

  it("TimEvent: kartu tim dirender di dalam SectionLipat tanpa prop showPot", () => {
    const isi = tim.slice(tim.search(/<SectionLipat/));
    expect(isi).toMatch(/<TimCard\b/);
    expect(tim).not.toMatch(/showPot/);
  });

  it("TimEvent: tautan drawing tim hanya untuk kelolaEvent dan event belum Selesai (rencana 2026-12-30, M4)", () => {
    const panggil = src.match(/<TimEvent\b[\s\S]*?\/>/g) || [];
    expect(panggil).toHaveLength(1);
    expect(panggil[0]).toContain("kelolaEvent={bisaKelolaEvent && !eventSelesai}");
    // Di dalam komponen, satu-satunya tautan /tim ada di cabang kelolaEvent; selain itu teks peran lain.
    expect(tim).toMatch(/\{kelolaEvent \? \(\s*<>[\s\S]*?<Link to=\{`\/events\/\$\{eventId\}\/tim`\}>drawing tim<\/Link>[\s\S]*?<\/>\s*\) : \(\s*"Tim belum diumumkan\."\s*\)\}/);
    expect(tim.match(/<Link\b/g)).toHaveLength(1);
  });

  it("TimCard: hanya nama pemain, tanpa pot", () => {
    expect(timCard).toMatch(/function\s+TimCard\s*\(\s*\{\s*team\s*,\s*colorMap\s*\}\s*\)/);
    expect(timCard).not.toMatch(/\bpot\b/i);
  });

  it("PesertaEvent dan TimEvent tidak memanggil fetch langsung", () => {
    expect(peserta).not.toMatch(/\bfetch\s*\(/);
    expect(tim).not.toMatch(/\bfetch\s*\(/);
  });
});

// ===========================================================================
// (c) Pot tidak lagi muncul di halaman detail event
// ===========================================================================
describe("EventDetailPage.jsx: pot dihapus", () => {
  const src = hapusKomentar(baca("EventDetailPage.jsx"));

  it("tanpa showPot, '(Pot {', dan p.pot", () => {
    expect(src).not.toMatch(/showPot/);
    expect(src).not.toContain("(Pot {");
    expect(src).not.toMatch(/\bp\.pot\b/);
  });
});

// ===========================================================================
// (d) CSS
// ===========================================================================
describe("App.css: .section-lipat-*", () => {
  const css = baca("App.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const aturan = [...css.matchAll(/([^{}]*\.section-lipat[^{}]*)\{([^}]*)\}/g)];

  it("ada aturan untuk judul, tombol, chevron, dan status tertutup", () => {
    const selektor = aturan.map((m) => m[1]).join("\n");
    for (const kelas of [
      ".section-lipat-judul",
      ".section-lipat-tombol",
      ".section-lipat-chevron",
      ".section-lipat-tertutup",
    ]) {
      expect(selektor).toContain(kelas);
    }
  });

  it("chevron berputar saat tertutup", () => {
    const tertutup = aturan.find((m) => /\.section-lipat-tertutup\s+\.section-lipat-chevron/.test(m[1]));
    expect(tertutup).toBeDefined();
    expect(tertutup[2]).toMatch(/transform\s*:/);
  });

  it("tanpa warna hex; warna lewat token CSS", () => {
    expect(aturan.length).toBeGreaterThan(0);
    for (const [, sel, isi] of aturan) {
      expect(isi, sel.trim()).not.toMatch(HEX);
    }
    const tombol = aturan.find((m) => /\.section-lipat-tombol\s*$/.test(m[1].trim()));
    expect(tombol[2]).toMatch(/color\s*:\s*var\(--warna-/);
  });
});
