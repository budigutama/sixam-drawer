/**
 * T6 (rencana docs/rencana/2026-12-30-animasi-tombol-ikon.md).
 *
 * - Bagian 1: token gerak di index.css.
 * - Bagian 2: aturan animasi.css (token durasi, properti yang boleh bergerak, infinite hanya untuk spinner,
 *   tanpa hex, reduced-motion, keyframes) dan urutan impornya.
 * - Bagian 3: ikonAksi.jsx dan hasil build di backend/public.
 * - Bagian 4: perilaku animasiIkon.js dengan dokumen tiruan.
 * - Bagian 5: aturan gerak yang sama untuk gaya-sixam.css, plus tombol miring (clip-path) tanpa transform.
 * Bagian 1-3 dan 5 cek teks, bukan render: tampilan sebenarnya tetap perlu dicek manual.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import { mulaiAnimasiIkon } from "../../frontend/src/animasiIkon.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC = path.join(ROOT, "backend", "public");
const bacaSrc = (nama) => fs.readFileSync(path.join(ROOT, "frontend", "src", nama), "utf8");

// ---------------------------------------------------------------------------
// Pengurai CSS kecil: cukup untuk file tanpa kurung kurawal di dalam string.
// Hasil: [{ kepala, deklarasi: [[properti, nilai]], anak: [...] }]
// ---------------------------------------------------------------------------
function uraiCss(css) {
  const akar = { kepala: "", deklarasi: [], anak: [] };
  const tumpukan = [akar];
  let teks = "";
  const simpanDeklarasi = () => {
    const isi = teks.trim();
    teks = "";
    if (!isi) return;
    const i = isi.indexOf(":");
    tumpukan.at(-1).deklarasi.push([isi.slice(0, i).trim(), isi.slice(i + 1).trim()]);
  };
  for (const c of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (c === "{") {
      const blok = { kepala: teks.trim().replace(/\s+/g, " "), deklarasi: [], anak: [] };
      teks = "";
      tumpukan.at(-1).anak.push(blok);
      tumpukan.push(blok);
    } else if (c === "}") {
      simpanDeklarasi();
      tumpukan.pop();
      if (tumpukan.length === 0) throw new Error("CSS: kurung kurawal tutup berlebih");
    } else if (c === ";") {
      simpanDeklarasi();
    } else {
      teks += c;
    }
  }
  if (tumpukan.length !== 1) throw new Error("CSS: kurung kurawal tidak seimbang");
  return akar.anak;
}

const ratakan = (blok) => blok.flatMap((b) => [b, ...ratakan(b.anak)]);
/** Pisah di koma teratas; koma di dalam kurung (cubic-bezier) diabaikan. */
const pisahKoma = (nilai) => nilai.split(/,(?![^(]*\))/).map((s) => s.trim());

/** Pisah di koma teratas dengan menghitung kurung (selektor bisa bersarang: `:where(a:not(:disabled), b)`). */
function pisahSelektor(teks) {
  const hasil = [""];
  let dalam = 0;
  for (const c of teks) {
    if (c === "(") dalam += 1;
    if (c === ")") dalam -= 1;
    if (c === "," && dalam === 0) hasil.push("");
    else hasil[hasil.length - 1] += c;
  }
  return hasil.map((s) => s.trim());
}

/** Selektor tunggal; `:where(a, b):hover` di awal dijabarkan menjadi `a:hover`, `b:hover`. */
const jabarkan = (kepala) =>
  pisahSelektor(kepala).flatMap((s) => {
    const m = s.match(/^:(?:where|is)\(((?:[^()]|\([^()]*\))*)\)(.*)$/);
    return m ? pisahSelektor(m[1]).map((x) => x + m[2]) : [s];
  });

/**
 * `::before` absolut memakai tombol sebagai acuan hanya selama tombol punya transform. Tanpa itu
 * acuannya leluhur dan ia bisa menutupi layar. Mengembalikan daftar pelanggaran.
 */
function pelanggaranBefore(blokAkar) {
  const semua = [];
  const kumpulkan = (blok, media) => {
    for (const b of blok) {
      if (b.kepala.startsWith("@keyframes ")) continue;
      if (b.kepala.startsWith("@")) kumpulkan(b.anak, `${media}${b.kepala} `);
      else for (const s of jabarkan(b.kepala)) semua.push({ media, s, d: Object.fromEntries(b.deklarasi) });
    }
  };
  kumpulkan(blokAkar, "");
  // Selektor tanpa `:not(:disabled)` lebih luas, jadi tetap mencakup pasangannya.
  const longgar = (s) => s.replace(":not(:disabled)", "");
  const salah = [];
  for (const { media, s, d } of semua) {
    if (s.endsWith("::before") && d.position === "absolute") {
      const induk = s.slice(0, -"::before".length);
      const aman = semua.some(
        (r) =>
          r.media === media && [induk, longgar(induk)].includes(r.s) && r.d.transform && r.d.transform !== "none",
      );
      if (!aman) salah.push(`${s}: tanpa pasangan transform`);
    }
    if (d.transform === "none" && /:(hover|active)/.test(s) && !s.includes("::")) {
      const mati = semua.some((r) => r.media === media && r.s === `${s}::before` && r.d.content === "none");
      if (!mati) salah.push(`${s}: transform none tanpa ::before content none`);
    }
  }
  return salah;
}

const REDUCE = "@media (prefers-reduced-motion: reduce)";
const animasiCss = bacaSrc("animasi.css");
const blokAtas = uraiCss(animasiCss);
const blokReduce = blokAtas.filter((b) => b.kepala === REDUCE);
const semuaKeyframes = ratakan(blokAtas).filter((b) => b.kepala.startsWith("@keyframes "));
// Aturan biasa: tanpa keyframes dan tanpa blok reduced-motion (0.01ms memang literal di sana).
const aturan = ratakan(
  blokAtas.filter((b) => b.kepala !== REDUCE && !b.kepala.startsWith("@keyframes ")),
);
const deklarasiAturan = aturan.flatMap((b) => b.deklarasi.map(([p, v]) => [b.kepala, p, v]));

// ---------------------------------------------------------------------------
describe("index.css: token gerak", () => {
  const blok = ratakan(uraiCss(bacaSrc("index.css")));
  const TOKEN = [
    "--durasi-instan",
    "--durasi-cepat",
    "--durasi-sedang",
    "--durasi-lambat",
    "--durasi-ikon",
    "--easing-standar",
    "--easing-pantul",
  ];

  it("blok :root bersama (pertama) mendefinisikan semua token", () => {
    const root = blok.find((b) => b.kepala === ":root");
    const vars = Object.fromEntries(root.deklarasi);
    expect(vars).toHaveProperty("--radius-kecil"); // benar blok bentuk/jarak
    for (const t of TOKEN) {
      expect(vars[t], t).toMatch(t.startsWith("--durasi-") ? /^\d+ms$/ : /^cubic-bezier\(.+\)$/);
    }
  });

  it("token gerak tidak didefinisikan di blok tema mana pun", () => {
    const tema = blok.filter((b) => b.kepala.includes("data-tema"));
    expect(tema.length).toBeGreaterThanOrEqual(3);
    const bocor = tema.flatMap((b) => b.deklarasi.map(([p]) => p)).filter((p) => /^--(durasi|easing)-/.test(p));
    expect(bocor).toEqual([]);
  });

  it("setiap token --durasi-/--easing- yang dipakai animasi.css ada definisinya", () => {
    const dipakai = new Set([...animasiCss.matchAll(/var\((--(?:durasi|easing)-[\w-]+)/g)].map((m) => m[1]));
    expect(dipakai.size).toBeGreaterThan(0);
    expect([...dipakai].filter((t) => !TOKEN.includes(t))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("animasi.css: aturan gerak", () => {
  it("diimpor App.jsx setelah App.css (urutan kaskade)", () => {
    const app = bacaSrc("App.jsx");
    const iApp = app.indexOf('import "./App.css"');
    expect(iApp).toBeGreaterThanOrEqual(0);
    expect(app.indexOf('import "./animasi.css"')).toBeGreaterThan(iApp);
  });

  it("satu blok reduced-motion global di akhir file mematikan animasi dan transisi", () => {
    expect(blokReduce).toHaveLength(1);
    expect(blokAtas.at(-1)).toBe(blokReduce[0]);
    const [semua] = blokReduce[0].anak;
    expect(semua.kepala).toBe("*, *::before, *::after");
    expect(Object.fromEntries(semua.deklarasi)).toMatchObject({
      "animation-duration": "0.01ms !important",
      "animation-iteration-count": "1 !important",
      "transition-duration": "0.01ms !important",
    });
  });

  it("setiap transition/animation memakai var(--durasi-...), tanpa waktu literal", () => {
    const gerak = deklarasiAturan.filter(([, p]) => /^(transition|animation)(-duration|-delay)?$/.test(p));
    expect(gerak.length).toBeGreaterThan(10);
    const salah = gerak.filter(
      ([, , v]) => /(^|[\s,(])[\d.]+m?s\b/.test(v) || pisahKoma(v).some((x) => !x.includes("var(--durasi-")),
    );
    expect(salah).toEqual([]);
  });

  it("transisi hanya transform/opacity/warna lama; tidak ada `all`", () => {
    const BOLEH = ["transform", "opacity", "background-color", "border-color", "color", "box-shadow"];
    const properti = deklarasiAturan
      .filter(([, p]) => p === "transition" || p === "transition-property")
      .flatMap(([, , v]) => pisahKoma(v).map((x) => x.split(/\s+/)[0]));
    expect(properti).toContain("transform");
    expect(properti.filter((p) => !BOLEH.includes(p))).toEqual([]);
  });

  it("tombol mempertahankan transisi warna lama dari App.css", () => {
    const tombol = aturan.find((b) => b.kepala.startsWith(":where(button), .tombol-sekunder"));
    const properti = pisahKoma(Object.fromEntries(tombol.deklarasi).transition).map((x) => x.split(/\s+/)[0]);
    expect(properti).toEqual(
      expect.arrayContaining(["background-color", "border-color", "color", "box-shadow", "transform"]),
    );
  });

  it("`infinite` tepat satu: spinner .sedang-memuat::after, durasi token, dimatikan reduced-motion", () => {
    const tanpaHenti = ratakan(blokAtas).flatMap((b) =>
      b.deklarasi.filter(([, v]) => /\binfinite\b/.test(v)).map(([p, v]) => [b.kepala, p, v]),
    );
    expect(tanpaHenti).toHaveLength(1);
    const [[kepala, properti, nilai]] = tanpaHenti;
    expect([kepala, properti]).toEqual([".sedang-memuat::after", "animation"]);
    expect(nilai).toContain("var(--durasi-");
    // Blok global mencakup ::after dengan !important; spinner tidak boleh menandinginya.
    const global = blokReduce[0].anak.find((b) => pisahSelektor(b.kepala).includes("*::after"));
    expect(Object.fromEntries(global.deklarasi)["animation-iteration-count"]).toBe("1 !important");
    const spinner = ratakan(blokAtas).filter((b) => b.kepala.includes(".sedang-memuat"));
    expect(spinner.flatMap((b) => b.deklarasi).filter(([, v]) => v.includes("!important"))).toEqual([]);
  });

  it("spinner hanya memakai ::after; ::before milik lapisan area klik", () => {
    const milik = ratakan(blokAtas).filter((b) => b.kepala.includes(".sedang-memuat"));
    const selektor = milik.flatMap((b) => jabarkan(b.kepala)).filter((s) => s.includes(".sedang-memuat"));
    expect(selektor).toContain(".sedang-memuat::after");
    expect(selektor.filter((s) => s.includes("::before"))).toEqual([]);
    // Satu-satunya aturan pada tombolnya sendiri: spinner tidak turun ke baris kedua.
    const tombol = milik.filter((b) => jabarkan(b.kepala).some((s) => !s.endsWith("::after")));
    expect(tombol.map((b) => [b.kepala, b.deklarasi])).toEqual([[".sedang-memuat", [["white-space", "nowrap"]]]]);
  });

  it("tanpa warna literal (hex/rgb/hsl)", () => {
    const nilai = ratakan(blokAtas).flatMap((b) => b.deklarasi);
    expect(nilai.filter(([, v]) => /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i.test(v))).toEqual([]);
  });

  it("aturan :hover yang menggerakkan elemen hanya di dalam @media (hover: hover)", () => {
    const hoverDi = (blok, dalamMedia) =>
      blok.flatMap((b) => [
        ...(b.kepala.includes(":hover") && !dalamMedia ? [b.kepala] : []),
        ...hoverDi(b.anak, dalamMedia || b.kepala.includes("(hover: hover)")),
      ]);
    expect(aturan.some((b) => b.kepala.includes(":hover"))).toBe(true);
    expect(hoverDi(blokAtas, false)).toEqual([]);
  });
});

describe("animasi.css: ::before tombol tidak menutupi layar", () => {
  const TEKAN = `button:active:not(:disabled)`;
  const cek = (css) => pelanggaranBefore(uraiCss(css));
  const media = (isi, kondisi = "(hover: hover)") => `@media ${kondisi} { ${isi} }`;
  const absolut = (s) => `${s}::before { content: ""; position: absolute; inset: -2px; }`;

  it("animasi.css: setiap ::before absolut punya transform, setiap transform none mematikan ::before", () => {
    // Pastikan pemeriksaan benar-benar menemukan aturannya.
    expect(aturan.some((b) => b.kepala.endsWith("::before") && Object.fromEntries(b.deklarasi).position)).toBe(true);
    expect(deklarasiAturan.some(([, p, v]) => p === "transform" && v === "none")).toBe(true);
    expect(pelanggaranBefore(blokAtas)).toEqual([]);
  });

  it("pemeriksa menerima pasangan yang benar", () => {
    expect(cek(media(`${TEKAN} { transform: scale(0.96); } ${absolut(TEKAN)}`))).toEqual([]);
    expect(cek(`.a:active { transform: scale(0.9); } ${absolut(":where(.a):active:not(:disabled)")}`)).toEqual([]);
    expect(cek(`.a:hover { transform: none; } .a:hover::before { content: none; }`)).toEqual([]);
  });

  it.each([
    ["tanpa transform", media(absolut(TEKAN))],
    ["transform none", `.a { transform: none; } ${absolut(".a")}`],
    ["media berbeda", media(`${TEKAN} { transform: scale(0.96); }`) + media(absolut(TEKAN), "(width > 1px)")],
    ["keadaan berbeda", `.a:hover { transform: scale(0.9); } ${absolut(".a:active")}`],
    ["satu selektor di :where terlewat", `.a:active { transform: scale(0.9); } ${absolut(":where(.a, .b):active")}`],
    ["transform hanya untuk yang aktif", `.a:not(:disabled) { transform: scale(0.9); } ${absolut(".a")}`],
    ["transform none tanpa content none", `.a:hover { transform: none; }`],
    ["content none di selektor lain", `.a:hover, .b:hover { transform: none; } .a:hover::before { content: none; }`],
    ["content none di media lain", `.a:active { transform: none; } ${media(".a:active::before { content: none; }")}`],
  ])("pemeriksa menolak: %s", (_nama, css) => {
    expect(cek(css)).toHaveLength(1);
  });

  it(".sidebar-link tidak bergeser saat hover", () => {
    const sidebar = deklarasiAturan.filter(([kepala]) => /\.sidebar-link(?![\w-])/.test(kepala));
    expect(sidebar.length).toBeGreaterThan(0);
    expect(sidebar.filter(([, p, v]) => /^(transform|translate)$/.test(p) || /\btransform\b/.test(v))).toEqual([]);
  });
});

describe("animasi.css: keyframes", () => {
  it("hanya menganimasikan transform dan opacity", () => {
    expect(semuaKeyframes.length).toBeGreaterThan(5);
    const salah = semuaKeyframes.flatMap((k) =>
      k.anak.flatMap((langkah) =>
        langkah.deklarasi.filter(([p]) => !["transform", "opacity"].includes(p)).map(([p]) => `${k.kepala}: ${p}`),
      ),
    );
    expect(salah).toEqual([]);
  });

  it("setiap nama animasi yang dipakai punya keyframes, dan sebaliknya", () => {
    const ada = semuaKeyframes.map((k) => k.kepala.split(" ")[1]);
    const dipakai = deklarasiAturan
      .filter(([, p]) => p === "animation" || p === "--gerak")
      .flatMap(([, , v]) => pisahKoma(v).map((x) => x.split(/\s+/)[0]))
      .filter((n) => n !== "none" && n !== "var(--gerak)");
    expect(new Set(ada).size).toBe(ada.length);
    expect([...new Set(dipakai)].sort()).toEqual([...ada].sort());
  });

  it("banner pembaruan tetap di tengah: -50% di awal dan akhir keyframes", () => {
    const banner = aturan.find((b) => b.kepala === ".pembaruan-aplikasi");
    const nama = Object.fromEntries(banner.deklarasi).animation.split(/\s+/)[0];
    const k = semuaKeyframes.find((b) => b.kepala === `@keyframes ${nama}`);
    const transform = (...kepala) =>
      Object.fromEntries(k.anak.find((l) => kepala.includes(l.kepala))?.deklarasi ?? []).transform;
    expect(transform("from", "0%")).toMatch(/translate(X\(-50%\)|\(-50%)/);
    expect(transform("to", "100%")).toMatch(/translate(X\(-50%\)|\(-50%)/);
  });
});

// ---------------------------------------------------------------------------
describe("gaya-sixam.css: aturan gerak", () => {
  const TOMBOL_MIRING = [
    ".primary-action",
    ".tombol-utama",
    ".merch-actions button.merch-pesan",
    ".beranda-sorotan .beranda-aksi a",
  ];
  const akar = uraiCss(bacaSrc("gaya-sixam.css"));
  const semua = ratakan(akar);
  const keyframes = semua.filter((b) => b.kepala.startsWith("@keyframes "));
  const biasa = ratakan(akar.filter((b) => !b.kepala.startsWith("@keyframes ")));
  const deklarasi = biasa.flatMap((b) => b.deklarasi.map(([p, v]) => [b.kepala, p, v]));

  it("transition/animation memakai token durasi, tanpa waktu literal dan tanpa infinite", () => {
    const gerak = deklarasi.filter(
      ([, p, v]) => /^(transition|animation)(-duration|-delay)?$/.test(p) && v !== "none",
    );
    expect(gerak.length).toBeGreaterThan(0);
    const salah = gerak.filter(
      ([, , v]) =>
        /(^|[\s,(])[\d.]+m?s\b|\binfinite\b/.test(v) || pisahKoma(v).some((x) => !x.includes("var(--durasi-")),
    );
    expect(salah).toEqual([]);
  });

  it("transisi hanya transform/opacity/warna; keyframes hanya transform/opacity", () => {
    const BOLEH = ["transform", "opacity", "background-color", "border-color", "color", "box-shadow"];
    const properti = deklarasi
      .filter(([, p, v]) => /^transition(-property)?$/.test(p) && v !== "none")
      .flatMap(([, , v]) => pisahKoma(v).map((x) => x.split(/\s+/)[0]));
    expect(properti.filter((p) => !BOLEH.includes(p))).toEqual([]);
    expect(keyframes.length).toBeGreaterThan(0);
    const diKeyframes = keyframes.flatMap((k) => k.anak.flatMap((l) => l.deklarasi.map(([p]) => p)));
    expect(diKeyframes.filter((p) => !["transform", "opacity"].includes(p))).toEqual([]);
  });

  it("gerak saat :hover hanya di dalam @media (hover: hover)", () => {
    const bocor = (blok, dalam) =>
      blok.flatMap((b) => [
        ...(!dalam && b.kepala.includes(":hover") && b.deklarasi.some(([p, v]) => p === "transform" && v !== "none")
          ? [b.kepala]
          : []),
        ...bocor(b.anak, dalam || b.kepala.includes("(hover: hover)")),
      ]);
    expect(bocor(akar, false)).toEqual([]);
  });

  it("semua tombol ber-clip-path miring: transform none dan ::before mati saat hover dan tekan", () => {
    const AKHIRAN = ":is(:hover, :active):not(:disabled)";
    const miring = biasa.find((b) => jabarkan(b.kepala).includes(".primary-action") && b.deklarasi.some(([p]) => p === "clip-path"));
    expect(jabarkan(miring.kepala)).toEqual(TOMBOL_MIRING);
    // Di tingkat teratas (bukan dalam @media): berlaku juga untuk tekan di layar sentuh.
    const aturanAkhiran = (akhiran, properti) =>
      akar
        .filter((b) => Object.fromEntries(b.deklarasi)[properti] === "none")
        .flatMap((b) => jabarkan(b.kepala))
        .filter((s) => s.endsWith(akhiran));
    expect(aturanAkhiran(AKHIRAN, "transform")).toEqual(TOMBOL_MIRING.map((s) => s + AKHIRAN));
    expect(aturanAkhiran(`${AKHIRAN}::before`, "content")).toEqual(TOMBOL_MIRING.map((s) => `${s}${AKHIRAN}::before`));
    // animasi.css memakai :where() (spesifisitas nol) untuk tombol ini, jadi aturan di atas selalu menang.
    const tandingan = aturan.filter(
      (b) =>
        /:(hover|active)/.test(b.kepala) &&
        /\.(primary-action|tombol-utama|merch-pesan|beranda-aksi)/.test(b.kepala) &&
        !b.kepala.startsWith(":where("),
    );
    expect(tandingan.map((b) => b.kepala)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("ikonAksi.jsx dan hasil build", () => {
  const jsx = bacaSrc("ikonAksi.jsx");

  it("IkonAksi memberi kelas ikon-animasi dan ikon-${nama} pada <svg>, tetap aria-hidden", () => {
    expect(jsx).toMatch(/<svg \{\.\.\.svgProps\} className=\{`ikon-animasi ikon-\$\{nama\}`\}>/);
    expect(jsx).toMatch(/"aria-hidden": true/);
  });

  it("setiap kelas .ikon-* di animasi.css cocok dengan nama ikon atau kelas bagian di JSX", () => {
    const nama = [...jsx.matchAll(/^ {2}(\w+): \($/gm)].map((m) => `ikon-${m[1]}`);
    const bagian = [...jsx.matchAll(/className="([^"]+)"/g)].flatMap((m) => m[1].split(" "));
    expect(nama).toContain("ikon-sampah");
    const kenal = new Set([...nama, ...bagian, "ikon-animasi", "ikon-berjalan", "ikon-aksi"]);
    const selektor = aturan.flatMap((b) => [...b.kepala.matchAll(/\.(ikon-\w+)/g)].map((m) => m[1]));
    expect([...new Set(selektor)].filter((k) => !kenal.has(k))).toEqual([]);
  });

  it("CSS yang dirujuk backend/public/index.html memuat animasi dan reduced-motion", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    const berkas = [...html.matchAll(/href="\/(assets\/index-[^"]+\.css)"/g)].map((m) => m[1]);
    expect(berkas).toHaveLength(1);
    const css = fs.readFileSync(path.join(PUBLIC, berkas[0]), "utf8");
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/animation-duration:\s*0?\.01ms\s*!important/);
    for (const k of semuaKeyframes) expect(css).toContain(k.kepala);
  });
});

// ---------------------------------------------------------------------------
describe("animasiIkon.js: animasi sekali putar di layar sentuh", () => {
  let pendengar;
  let perangkatHover;

  beforeEach(() => {
    pendengar = {};
    perangkatHover = false;
    vi.stubGlobal("document", {
      addEventListener: (jenis, fn, opsi) => {
        (pendengar[jenis] ??= []).push({ fn, opsi });
      },
    });
    vi.stubGlobal("window", { matchMedia: vi.fn(() => ({ matches: perangkatHover })) });
    mulaiAnimasiIkon();
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Tombol berisi satu ikon; `path` = bagian di dalam svg. */
  function buatTombol({ disabled = false, denganIkon = true } = {}) {
    const kelas = new Set(["ikon-animasi", "ikon-sampah"]);
    const svg = { classList: { add: (k) => kelas.add(k), remove: (k) => kelas.delete(k) } };
    const tombol = {
      disabled,
      querySelector: (s) => (denganIkon && s === ".ikon-animasi" ? svg : null),
    };
    const closest = (s) => {
      if (s === "button, a") return tombol;
      if (s === ".ikon-berjalan") return kelas.has("ikon-berjalan") ? svg : null;
      throw new Error(`selektor tak terduga: ${s}`);
    };
    svg.closest = closest;
    return { path: { closest }, svg, berjalan: () => kelas.has("ikon-berjalan"), kelas };
  }

  function kirim(jenis, target) {
    const e = { target, preventDefault: vi.fn(), stopPropagation: vi.fn(), stopImmediatePropagation: vi.fn() };
    for (const { fn } of pendengar[jenis]) fn(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(e.stopPropagation).not.toHaveBeenCalled();
    expect(e.stopImmediatePropagation).not.toHaveBeenCalled();
  }

  it("mendaftar pointerdown (passive), animationend, dan animationcancel, masing-masing satu", () => {
    expect(Object.keys(pendengar).sort()).toEqual(["animationcancel", "animationend", "pointerdown"]);
    for (const daftar of Object.values(pendengar)) expect(daftar).toHaveLength(1);
    expect(pendengar.pointerdown[0].opsi).toMatchObject({ passive: true });
  });

  it("sentuhan memasang kelas; animationend dari svg atau bagiannya melepasnya", () => {
    for (const sumber of ["svg", "path"]) {
      const t = buatTombol();
      kirim("pointerdown", t.path);
      expect(t.berjalan()).toBe(true);
      kirim("animationend", t[sumber]);
      expect([...t.kelas]).toEqual(["ikon-animasi", "ikon-sampah"]);
    }
  });

  it("animationcancel (tombol disembunyikan di tengah putaran) melepas kelas dan bisa diputar lagi", () => {
    for (const sumber of ["svg", "path"]) {
      const t = buatTombol();
      kirim("pointerdown", t.path);
      kirim("animationcancel", t[sumber]);
      expect([...t.kelas]).toEqual(["ikon-animasi", "ikon-sampah"]);
      kirim("pointerdown", t.path);
      expect(t.berjalan()).toBe(true);
    }
  });

  it("ketukan ulang: saat masih berjalan tetap satu putaran, sesudah selesai diputar lagi", () => {
    const t = buatTombol();
    kirim("pointerdown", t.path);
    kirim("pointerdown", t.path);
    kirim("animationend", t.svg);
    expect(t.berjalan()).toBe(false);
    kirim("animationend", t.path); // bagian kedua selesai belakangan: tidak error
    kirim("pointerdown", t.path);
    expect(t.berjalan()).toBe(true);
  });

  it("tombol nonaktif tidak dianimasikan", () => {
    const t = buatTombol({ disabled: true });
    kirim("pointerdown", t.path);
    expect(t.berjalan()).toBe(false);
  });

  it("perangkat ber-mouse memakai :hover, kelas tidak dipasang; syarat media sama dengan animasi.css", () => {
    perangkatHover = true;
    const t = buatTombol();
    kirim("pointerdown", t.path);
    expect(t.berjalan()).toBe(false);
    const [[kueri]] = window.matchMedia.mock.calls;
    const mediaHover = blokAtas.find((b) => b.anak.some((a) => /:hover.*\.ikon-animasi/.test(a.kepala)));
    expect(mediaHover.kepala).toBe(`@media ${kueri}`);
  });

  it("target tanpa tombol, tanpa ikon, atau tanpa closest (document) diabaikan", () => {
    const tanpaIkon = buatTombol({ denganIkon: false });
    for (const target of [tanpaIkon.path, { closest: () => null }, {}]) {
      expect(() => kirim("pointerdown", target)).not.toThrow();
      expect(() => kirim("animationend", target)).not.toThrow();
    }
    expect(tanpaIkon.berjalan()).toBe(false);
  });

  it("browser tanpa matchMedia tetap memasang kelas", () => {
    vi.stubGlobal("window", {});
    const t = buatTombol();
    kirim("pointerdown", t.path);
    expect(t.berjalan()).toBe(true);
  });

  it("main.jsx memanggil mulaiAnimasiIkon", () => {
    expect(bacaSrc("main.jsx")).toMatch(/^mulaiAnimasiIkon\(\);/m);
  });
});
