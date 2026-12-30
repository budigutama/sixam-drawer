/**
 * Spinner tombol (frontend/src/sedangMemuat.js). Aturan CSS-nya diuji di frontendAnimasi.test.js.
 * Cek JSX di sini statis (teks), bukan render.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { propMemuat } from "../../frontend/src/sedangMemuat.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) =>
  fs.readFileSync(path.join(SRC, nama), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** Tag pembuka <button ...>; `>` di dalam {...} (mis. `=>`) atau "..." bukan penutup tag. */
function tombolPembuka(src) {
  return [...src.matchAll(/<button\b/g)].map(({ index }) => {
    let dalam = 0;
    let kutip = false;
    for (let i = index; i < src.length; i++) {
      const c = src[i];
      if (c === '"' && dalam === 0) kutip = !kutip;
      if (kutip) continue;
      if (c === "{") dalam++;
      else if (c === "}") dalam--;
      else if (c === ">" && dalam === 0) return src.slice(index, i + 1);
    }
    throw new Error("tag <button> tidak ditutup");
  });
}

/** Satu-satunya tombol yang memuat `teks`. */
function cariTombol(src, teks) {
  const cocok = tombolPembuka(src).filter((t) => t.includes(teks));
  expect(cocok, teks).toHaveLength(1);
  return cocok[0];
}

/** Hitung argumen pertama propMemuat(...) dengan nilai state `k`. */
function berputar(tag, k) {
  const syarat = tag.match(/propMemuat\(([^,]+)[,)]/)[1];
  return new Function(...Object.keys(k), `return ${syarat};`)(...Object.values(k));
}

const klasGanda = (tag) => tag.includes("{...propMemuat(") && /\sclassName=/.test(tag);

describe("propMemuat", () => {
  it.each([
    [true, "primary-action", { className: "primary-action sedang-memuat", "aria-busy": true }],
    [true, undefined, { className: "sedang-memuat", "aria-busy": true }],
    [false, "primary-action", { className: "primary-action" }],
    [false, undefined, { className: undefined }],
    [undefined, "mt-2", { className: "mt-2" }],
  ])("aktif=%s kelas=%s", (aktif, kelas, hasil) => {
    expect(propMemuat(aktif, kelas)).toStrictEqual(hasil);
  });
});

describe("pemakaian propMemuat di JSX", () => {
  const halaman = fs.readdirSync(SRC).filter((f) => f.endsWith(".jsx")).map((f) => [f, baca(f)]);

  it("selalu disebar di <button>, tanpa className kedua yang saling menimpa", () => {
    const tag = halaman.flatMap(([f, src]) => tombolPembuka(src).map((t) => [f, t]));
    const memakai = tag.filter(([, t]) => t.includes("{...propMemuat("));
    // Semua pemanggilan terbaca oleh pengurai tag (tidak ada yang lolos dari pemeriksaan).
    const panggilan = halaman.reduce((n, [, src]) => n + (src.match(/propMemuat\(/g) || []).length, 0);
    expect(panggilan).toBeGreaterThan(0);
    expect(memakai).toHaveLength(panggilan);
    expect(memakai.filter(([, t]) => klasGanda(t))).toEqual([]);
  });

  it("pemeriksa menemukan className ganda sebelum maupun sesudah propMemuat", () => {
    const [a, b, c] = tombolPembuka(
      `<button className="x" onClick={() => f()} {...propMemuat(m)}>A</button>
       <button {...propMemuat(m, "y")} title="a > b" className={z}>B</button>
       <button onClick={() => f()} {...propMemuat(m, "y")}>C</button>`,
    );
    expect([a, b, c].map(klasGanda)).toEqual([true, true, false]);
  });
});

describe("formulir event: satu `loading`, spinner hanya di tombol yang ditekan", () => {
  const src = baca("EventManagementPage.jsx");
  const simpan = cariTombol(src, "handleSave(e)");
  const drawing = cariTombol(src, "handleSaveAndRandomize()");
  const muat = cariTombol(src, "handleMuatTerbaru");

  it("klik menandai tombolnya sebelum menyimpan", () => {
    expect(simpan).toMatch(/setKeDrawing\(false\);\s*handleSave\(e\)/);
    expect(drawing).toMatch(/setKeDrawing\(true\);\s*handleSaveAndRandomize\(\)/);
  });

  it.each([
    ["diam", { loading: false, memuatTerbaru: false, keDrawing: false }, [false, false, false]],
    ["diam setelah drawing gagal", { loading: false, memuatTerbaru: false, keDrawing: true }, [false, false, false]],
    ["Simpan", { loading: true, memuatTerbaru: false, keDrawing: false }, [true, false, false]],
    ["Simpan & Drawing tim", { loading: true, memuatTerbaru: false, keDrawing: true }, [false, true, false]],
    ["Muat data terbaru", { loading: true, memuatTerbaru: true, keDrawing: false }, [false, false, true]],
    ["Muat setelah drawing gagal", { loading: true, memuatTerbaru: true, keDrawing: true }, [false, false, true]],
  ])("%s", (_nama, keadaan, hasil) => {
    expect([simpan, drawing, muat].map((t) => berputar(t, keadaan))).toEqual(hasil);
  });
});

describe("Drawing Tim: spinner simpan pot mengikuti tombol yang diklik (potDariAcak)", () => {
  const src = baca("EventTeamsPage.jsx");
  const simpanPot = cariTombol(src, "onClick={handleSimpanPot}");
  const acak = cariTombol(src, "onClick={handleRandomize}");
  const isi = (awal, akhir) => {
    const i = src.indexOf(awal);
    const j = src.indexOf(akhir, i);
    expect(i, awal).toBeGreaterThan(-1);
    expect(j, akhir).toBeGreaterThan(i);
    return src.slice(i, j);
  };

  it.each([
    ["Simpan pot", { savingPot: true, randomizing: false, potDariAcak: false }, [true, false]],
    ["Acak: menyimpan pot dulu", { savingPot: true, randomizing: false, potDariAcak: true }, [false, true]],
    ["Acak: mengacak", { savingPot: false, randomizing: true, potDariAcak: true }, [false, true]],
    ["setelah simpan pot dari Acak gagal", { savingPot: false, randomizing: false, potDariAcak: true }, [false, false]],
    ["diam", { savingPot: false, randomizing: false, potDariAcak: false }, [false, false]],
  ])("%s", (_nama, keadaan, hasil) => {
    expect([simpanPot, acak].map((t) => berputar(t, keadaan))).toEqual(hasil);
  });

  it("kedua klik menyetel penanda sebelum simpanPot; savingPot selalu dilepas, juga saat gagal", () => {
    expect(isi("const handleSimpanPot =", "const handleSimpanJumlahTim =")).toMatch(
      /setPotDariAcak\(false\);[\s\S]*await simpanPot\(\)/,
    );
    expect(isi("const handleRandomize =", "const doSave =")).toMatch(
      /setPotDariAcak\(true\);[\s\S]*await simpanPot\(\)/,
    );
    expect(isi("const simpanPot =", "const handleSimpanPot =")).toMatch(/finally \{\s*setSavingPot\(false\);\s*\}/);
  });
});

describe("Pemain: modal Buat Akun terkunci selama menyimpan", () => {
  const src = baca("PlayerManagementPage.jsx");

  it.each(["onClick={closeAccountModal}", "onClick={() => openAccountModal(player)}"])(
    "tombol %s nonaktif saat accountSaving",
    (klik) => {
      expect(cariTombol(src, klik)).toMatch(/\sdisabled=\{accountSaving\}/);
    },
  );

  it("klik latar diabaikan saat accountSaving, dan tidak ada jalan tutup lain", () => {
    const awal = src.indexOf("{bisaKelolaUser && accountTarget && (");
    expect(awal).toBeGreaterThan(-1);
    const latar = src.slice(awal, src.indexOf('<div className="modal"', awal));
    const badan = latar.match(/onClick=\{\(\) => \{([\s\S]*?)\}\}/)[1];
    const ditutup = (accountSaving) => {
      let n = 0;
      new Function("accountSaving", "closeAccountModal", badan)(accountSaving, () => n++);
      return n;
    };
    expect([ditutup(true), ditutup(false)]).toEqual([0, 1]);
    // Definisi, tutup setelah berhasil, klik latar, tombol Batal.
    expect(src.match(/\bcloseAccountModal\b/g)).toHaveLength(4);
  });
});
