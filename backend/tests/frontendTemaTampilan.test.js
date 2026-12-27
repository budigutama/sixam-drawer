/**
 * T5 (rencana docs/rencana/2026-12-18-tampilan-segar-dan-tabel-pemain.md).
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendDrawingBeranda.test.js):
 * - Bagian 1: frontend/src/tema.js diimpor langsung (ESM) dengan window/document/localStorage
 *   tiruan. Modul punya state (pilihan di memori), jadi tiap tes memuat ulang modul.
 * - Bagian 2: skrip awal tema di frontend/index.html dan backend/public/index.html
 *   (statis + dijalankan di sandbox `vm`), dua meta theme-color, konsistensi warna dengan
 *   tema.js, index.css, dan manifest.
 * - Bagian 3: statis JSX: tidak ada warna literal di style={...}; file baru tanpa fetch langsung.
 * - Bagian 4: statis privasi tabel pemain (PlayerManagementPage.jsx): kolom/aksi admin hanya
 *   di cabang `isAdmin`. Keterbatasan: ini cek teks, bukan render. Perlindungan sebenarnya ada
 *   di backend (noHp dibuang forViewer, `account` hanya bila includeAccount admin).
 * Data dummy saja ("Pemain 1", ...).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { fileURLToPath } = require("url");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = path.join(ROOT, "frontend", "src");
const baca = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
const bacaSrc = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

// ---------------------------------------------------------------------------
// Tiruan DOM/Storage
// ---------------------------------------------------------------------------
function buatStorage({ awal = {}, lemparSaat = [] } = {}) {
  const map = new Map(Object.entries(awal));
  const log = { get: 0, set: [], remove: [] };
  return {
    map,
    log,
    getItem(k) {
      log.get += 1;
      if (lemparSaat.includes("get")) throw new Error("SecurityError");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (lemparSaat.includes("set")) throw new Error("QuotaExceededError");
      log.set.push([k, String(v)]);
      map.set(k, String(v));
    },
    removeItem(k) {
      if (lemparSaat.includes("remove")) throw new Error("SecurityError");
      log.remove.push(k);
      map.delete(k);
    },
  };
}

function buatElemen(attrs = {}) {
  const a = new Map(Object.entries(attrs));
  return {
    attrs: a,
    getAttribute: (k) => (a.has(k) ? a.get(k) : null),
    setAttribute: (k, v) => a.set(k, String(v)),
    removeAttribute: (k) => a.delete(k),
    hasAttribute: (k) => a.has(k),
  };
}

const MEDIA_TERANG = "(prefers-color-scheme: light)";
const MEDIA_GELAP = "(prefers-color-scheme: dark)";

function buatDokumen() {
  const root = buatElemen();
  const metas = [
    buatElemen({ name: "theme-color", content: "#f6f8fb", media: MEDIA_TERANG }),
    buatElemen({ name: "theme-color", content: "#0f1623", media: MEDIA_GELAP }),
  ];
  const lain = buatElemen({ name: "description", content: "x" });
  return {
    documentElement: root,
    metas,
    lain,
    querySelectorAll(sel) {
      if (sel === 'meta[name="theme-color"]') return metas;
      throw new Error(`selector tak terduga: ${sel}`);
    },
  };
}

function buatWindow(storage, { storageMelempar = false } = {}) {
  const listeners = {};
  const win = {
    listeners,
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    removeEventListener() {},
    matchMedia: (q) => ({ matches: q.includes("dark"), media: q, addEventListener() {}, removeEventListener() {} }),
  };
  if (storageMelempar) {
    Object.defineProperty(win, "localStorage", {
      get() {
        throw new Error("SecurityError: akses storage ditolak");
      },
    });
  } else {
    win.localStorage = storage;
  }
  return win;
}

/** Muat ulang tema.js (state modul bersih) dengan global tiruan. */
async function muatTema({ storage = buatStorage(), storageMelempar = false, tanpaWindow = false } = {}) {
  vi.resetModules();
  const doc = buatDokumen();
  let win = null;
  if (!tanpaWindow) {
    win = buatWindow(storage, { storageMelempar });
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
  }
  const mod = await import("../../frontend/src/tema.js");
  return { mod, doc, win, storage };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ===========================================================================
// Bagian 1: tema.js
// ===========================================================================
describe("tema.js: konstanta", () => {
  it("kunci, urutan pilihan, label, dan warna theme-color", async () => {
    const { mod } = await muatTema();
    expect(mod.KUNCI_TEMA).toBe("temaTampilan");
    expect(mod.PILIHAN_TEMA).toEqual(["otomatis", "terang", "gelap"]);
    expect(mod.LABEL_TEMA).toEqual({ otomatis: "Otomatis", terang: "Terang", gelap: "Gelap" });
    expect(mod.WARNA_THEME_COLOR).toEqual({ terang: "#f6f8fb", gelap: "#0f1623" });
  });
});

describe("tema.js: bacaTema", () => {
  it("belum ada pilihan -> otomatis", async () => {
    const { mod } = await muatTema();
    expect(mod.bacaTema()).toBe("otomatis");
  });

  it.each(["terang", "gelap", "otomatis"])("nilai tersimpan valid %s dibaca apa adanya", async (v) => {
    const { mod } = await muatTema({ storage: buatStorage({ awal: { temaTampilan: v } }) });
    expect(mod.bacaTema()).toBe(v);
  });

  it.each([["TERANG"], [" gelap"], ["gelap "], ["dark"], ["light"], [""], ["null"], ['"gelap"'], ["<img src=x>"]])(
    "nilai sampah %j -> otomatis",
    async (v) => {
      const { mod } = await muatTema({ storage: buatStorage({ awal: { temaTampilan: v } }) });
      expect(mod.bacaTema()).toBe("otomatis");
    },
  );

  it("getItem melempar -> otomatis, tidak throw", async () => {
    const { mod } = await muatTema({ storage: buatStorage({ lemparSaat: ["get"] }) });
    expect(() => mod.bacaTema()).not.toThrow();
    expect(mod.bacaTema()).toBe("otomatis");
  });

  it("window.localStorage (getter) melempar -> otomatis, tidak throw", async () => {
    const { mod } = await muatTema({ storageMelempar: true });
    expect(mod.bacaTema()).toBe("otomatis");
  });

  it("localStorage tidak ada (undefined) -> otomatis", async () => {
    const { mod } = await muatTema({ storage: undefined });
    expect(mod.bacaTema()).toBe("otomatis");
  });

  it("tanpa window/document sama sekali (SSR/Node) -> otomatis; terapkan/simpan/mulai tidak throw", async () => {
    const { mod } = await muatTema({ tanpaWindow: true });
    expect(mod.bacaTema()).toBe("otomatis");
    expect(() => mod.terapkanTema("gelap")).not.toThrow();
    expect(() => mod.simpanTema("gelap")).not.toThrow();
    expect(() => mod.mulaiTema()).not.toThrow();
    expect(mod.bacaTema()).toBe("gelap");
  });
});

describe("tema.js: simpanTema + terapkanTema", () => {
  it("terang: simpan ke storage, pasang data-tema, kedua meta theme-color terang", async () => {
    const { mod, doc, storage } = await muatTema();
    expect(mod.simpanTema("terang")).toBe("terang");
    expect(storage.map.get("temaTampilan")).toBe("terang");
    expect(doc.documentElement.getAttribute("data-tema")).toBe("terang");
    expect(doc.metas.map((m) => m.getAttribute("content"))).toEqual(["#f6f8fb", "#f6f8fb"]);
    expect(mod.bacaTema()).toBe("terang");
  });

  it("gelap: simpan, pasang data-tema, kedua meta theme-color gelap", async () => {
    const { mod, doc, storage } = await muatTema();
    mod.simpanTema("gelap");
    expect(storage.map.get("temaTampilan")).toBe("gelap");
    expect(doc.documentElement.getAttribute("data-tema")).toBe("gelap");
    expect(doc.metas.map((m) => m.getAttribute("content"))).toEqual(["#0f1623", "#0f1623"]);
    // atribut lain pada meta (media) tidak diubah
    expect(doc.metas.map((m) => m.getAttribute("media"))).toEqual([MEDIA_TERANG, MEDIA_GELAP]);
  });

  it("otomatis: menghapus kunci storage dan atribut data-tema; meta kembali ke warna media-nya", async () => {
    const { mod, doc, storage } = await muatTema({ storage: buatStorage({ awal: { temaTampilan: "gelap" } }) });
    mod.simpanTema("gelap");
    mod.simpanTema("otomatis");
    expect(storage.map.has("temaTampilan")).toBe(false);
    expect(storage.log.remove).toEqual(["temaTampilan"]);
    expect(storage.log.set.filter(([, v]) => v === "otomatis")).toEqual([]);
    expect(doc.documentElement.hasAttribute("data-tema")).toBe(false);
    expect(doc.metas.map((m) => m.getAttribute("content"))).toEqual(["#f6f8fb", "#0f1623"]);
    expect(mod.bacaTema()).toBe("otomatis");
  });

  it("nilai tidak valid -> diperlakukan otomatis (kunci dihapus, tidak menyimpan sampah)", async () => {
    const { mod, doc, storage } = await muatTema({ storage: buatStorage({ awal: { temaTampilan: "terang" } }) });
    expect(mod.simpanTema("ungu")).toBe("otomatis");
    expect(mod.simpanTema(undefined)).toBe("otomatis");
    expect(storage.map.has("temaTampilan")).toBe(false);
    expect(storage.log.set).toEqual([]);
    expect(doc.documentElement.hasAttribute("data-tema")).toBe(false);
  });

  it("setItem melempar: tidak throw, pilihan tetap berlaku di memori dan di dokumen", async () => {
    const { mod, doc } = await muatTema({ storage: buatStorage({ lemparSaat: ["set"] }) });
    expect(() => mod.simpanTema("gelap")).not.toThrow();
    expect(mod.bacaTema()).toBe("gelap");
    expect(doc.documentElement.getAttribute("data-tema")).toBe("gelap");
  });

  it("removeItem melempar saat kembali ke otomatis: memori menang atas nilai lama di storage", async () => {
    const storage = buatStorage({ awal: { temaTampilan: "gelap" }, lemparSaat: ["remove"] });
    const { mod, doc } = await muatTema({ storage });
    expect(() => mod.simpanTema("otomatis")).not.toThrow();
    expect(storage.map.get("temaTampilan")).toBe("gelap"); // gagal terhapus
    expect(mod.bacaTema()).toBe("otomatis");
    expect(doc.documentElement.hasAttribute("data-tema")).toBe(false);
  });

  it("storage getter melempar: simpan tetap berlaku di memori", async () => {
    const { mod, doc } = await muatTema({ storageMelempar: true });
    expect(() => mod.simpanTema("terang")).not.toThrow();
    expect(mod.bacaTema()).toBe("terang");
    expect(doc.documentElement.getAttribute("data-tema")).toBe("terang");
  });

  it("terapkanTema menerima dokumen eksplisit dan aman untuk dokumen tanpa documentElement", async () => {
    const { mod } = await muatTema();
    const lain = buatDokumen();
    mod.terapkanTema("gelap", lain);
    expect(lain.documentElement.getAttribute("data-tema")).toBe("gelap");
    expect(() => mod.terapkanTema("gelap", {})).not.toThrow();
    expect(() => mod.terapkanTema("gelap", null)).not.toThrow();
  });

  it("terapkanTema tanpa meta theme-color tidak throw", async () => {
    const { mod } = await muatTema();
    const doc = { documentElement: buatElemen(), querySelectorAll: () => [] };
    expect(() => mod.terapkanTema("terang", doc)).not.toThrow();
    expect(doc.documentElement.getAttribute("data-tema")).toBe("terang");
  });

  it("terapkanTema dengan nilai sampah = otomatis (atribut dihapus)", async () => {
    const { mod, doc } = await muatTema();
    doc.documentElement.setAttribute("data-tema", "gelap");
    mod.terapkanTema("<script>");
    expect(doc.documentElement.hasAttribute("data-tema")).toBe(false);
  });
});

describe("tema.js: temaBerikutnya", () => {
  it("memutar otomatis -> terang -> gelap -> otomatis", async () => {
    const { mod } = await muatTema();
    expect(mod.temaBerikutnya("otomatis")).toBe("terang");
    expect(mod.temaBerikutnya("terang")).toBe("gelap");
    expect(mod.temaBerikutnya("gelap")).toBe("otomatis");
  });

  it("nilai tidak valid dianggap otomatis -> terang", async () => {
    const { mod } = await muatTema();
    expect(mod.temaBerikutnya("x")).toBe("terang");
    expect(mod.temaBerikutnya(null)).toBe("terang");
  });

  it("tiga kali putar kembali ke awal untuk semua pilihan", async () => {
    const { mod } = await muatTema();
    for (const p of mod.PILIHAN_TEMA) {
      expect(mod.temaBerikutnya(mod.temaBerikutnya(mod.temaBerikutnya(p)))).toBe(p);
    }
  });
});

describe("tema.js: mulaiTema dan sinkron antar-tab (event storage)", () => {
  it("mulaiTema menerapkan pilihan tersimpan dan memasang satu listener storage", async () => {
    const { mod, doc, win } = await muatTema({ storage: buatStorage({ awal: { temaTampilan: "gelap" } }) });
    mod.mulaiTema();
    mod.mulaiTema();
    expect(doc.documentElement.getAttribute("data-tema")).toBe("gelap");
    expect(win.listeners.storage).toHaveLength(1);
  });

  it("tab lain mengubah temaTampilan -> dokumen ikut berubah (memori lokal diabaikan)", async () => {
    const storage = buatStorage();
    const { mod, doc, win } = await muatTema({ storage });
    mod.mulaiTema();
    mod.simpanTema("terang");
    storage.map.set("temaTampilan", "gelap"); // ditulis tab lain
    win.listeners.storage[0]({ key: "temaTampilan" });
    expect(mod.bacaTema()).toBe("gelap");
    expect(doc.documentElement.getAttribute("data-tema")).toBe("gelap");
  });

  it("kunci lain diabaikan; storage dibersihkan (key null) -> otomatis", async () => {
    const storage = buatStorage();
    const { mod, doc, win } = await muatTema({ storage });
    mod.mulaiTema();
    mod.simpanTema("gelap");
    storage.map.set("temaTampilan", "terang");
    win.listeners.storage[0]({ key: "token" });
    expect(mod.bacaTema()).toBe("gelap");
    storage.map.clear();
    win.listeners.storage[0]({ key: null });
    expect(mod.bacaTema()).toBe("otomatis");
    expect(doc.documentElement.hasAttribute("data-tema")).toBe(false);
  });
});

// ===========================================================================
// Bagian 2: skrip awal di index.html, meta theme-color, konsistensi warna
// ===========================================================================
const HTML = {
  "frontend/index.html": baca("frontend", "index.html"),
  "backend/public/index.html": baca("backend", "public", "index.html"),
};

/** Isi <script> inline (tanpa src) di <head>. */
function skripInline(html) {
  const head = html.slice(0, html.indexOf("</head>"));
  return [...head.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

function skripTema(html) {
  const s = skripInline(html).filter((x) => x.includes("temaTampilan"));
  expect(s).toHaveLength(1);
  return s[0];
}

/** Jalankan skrip awal di vm dengan tiruan; kembalikan dokumen. */
function jalankanSkrip(kode, { nilai = null, lempar = false, getterLempar = false, tanpaStorage = false } = {}) {
  const doc = buatDokumen();
  const win = {};
  if (getterLempar) {
    Object.defineProperty(win, "localStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
  } else if (!tanpaStorage) {
    win.localStorage = {
      getItem(k) {
        if (lempar) throw new Error("SecurityError");
        return k === "temaTampilan" ? nilai : null;
      },
    };
  }
  const ctx = vm.createContext({ window: win, document: doc });
  vm.runInContext(kode, ctx, { timeout: 1000 });
  return doc;
}

describe.each(Object.keys(HTML))("%s: skrip awal tema", (nama) => {
  const html = HTML[nama];
  const kode = skripTema(html);

  it("ada di <head>, sebelum bundle/entry module", () => {
    const posSkrip = html.indexOf("temaTampilan");
    const posModule = html.search(/<script\b[^>]*type="module"/);
    expect(posSkrip).toBeGreaterThan(0);
    expect(posModule).toBeGreaterThan(posSkrip);
    expect(posSkrip).toBeLessThan(html.indexOf("</head>"));
  });

  it("dibungkus try/catch dan hanya menerima 'terang'/'gelap'", () => {
    expect(kode).toMatch(/try\s*\{[\s\S]*localStorage[\s\S]*\}\s*catch\s*\(/);
    expect(kode).toMatch(/t\s*!==\s*"terang"\s*&&\s*t\s*!==\s*"gelap"/);
    // Nilai storage tidak pernah ditulis ke HTML (innerHTML/document.write).
    expect(kode).not.toMatch(/innerHTML|document\.write|eval\(/);
  });

  it.each([
    ["storage getItem melempar", { lempar: true }],
    ["getter localStorage melempar", { getterLempar: true }],
    ["localStorage tidak ada", { tanpaStorage: true }],
    ["belum ada pilihan (null)", { nilai: null }],
    ["otomatis", { nilai: "otomatis" }],
    ["sampah 'dark'", { nilai: "dark" }],
    ["sampah 'GELAP'", { nilai: "GELAP" }],
    ["sampah berisi tanda kutip", { nilai: '"><script>alert(1)</script>' }],
    ["string kosong", { nilai: "" }],
  ])("%s: tidak throw, tidak memasang atribut, meta tidak diubah", (_n, opsi) => {
    const doc = jalankanSkrip(kode, opsi);
    expect(doc.documentElement.hasAttribute("data-tema")).toBe(false);
    expect(doc.metas.map((m) => m.getAttribute("content"))).toEqual(["#f6f8fb", "#0f1623"]);
  });

  it.each([
    ["terang", "#f6f8fb"],
    ["gelap", "#0f1623"],
  ])("nilai valid %s: memasang data-tema dan semua meta theme-color = %s", (nilai, warna) => {
    const doc = jalankanSkrip(kode, { nilai });
    expect(doc.documentElement.getAttribute("data-tema")).toBe(nilai);
    expect(doc.metas.map((m) => m.getAttribute("content"))).toEqual([warna, warna]);
  });

  it("dua meta theme-color dengan media light/dark dan warna sama dengan tema.js", () => {
    const metas = [...html.matchAll(/<meta\b[^>]*name="theme-color"[^>]*>/g)].map((m) => m[0]);
    expect(metas).toHaveLength(2);
    const ambil = (tag, a) => (tag.match(new RegExp(`${a}="([^"]*)"`)) || [])[1];
    const peta = Object.fromEntries(metas.map((t) => [ambil(t, "media"), ambil(t, "content")]));
    expect(peta).toEqual({ [MEDIA_TERANG]: "#f6f8fb", [MEDIA_GELAP]: "#0f1623" });
  });
});

describe("Konsistensi tema antar-file", () => {
  it("skrip awal sama persis di frontend/index.html dan backend/public/index.html", () => {
    expect(skripTema(HTML["backend/public/index.html"])).toBe(skripTema(HTML["frontend/index.html"]));
  });

  it("warna di skrip awal = WARNA_THEME_COLOR di tema.js", async () => {
    const { mod } = await muatTema();
    const kode = skripTema(HTML["frontend/index.html"]);
    expect(kode).toContain(`"${mod.WARNA_THEME_COLOR.gelap}"`);
    expect(kode).toContain(`"${mod.WARNA_THEME_COLOR.terang}"`);
  });

  const CSS = hapusKomentar(bacaSrc("index.css"));

  /** Deklarasi --var dari blok pertama yang selektornya cocok. */
  function varsBlok(reSelektor) {
    const m = CSS.match(reSelektor);
    expect(m, String(reSelektor)).not.toBeNull();
    const awal = CSS.indexOf("{", m.index) + 1;
    let d = 1;
    let i = awal;
    for (; i < CSS.length && d > 0; i++) {
      if (CSS[i] === "{") d++;
      else if (CSS[i] === "}") d--;
    }
    const isi = CSS.slice(awal, i - 1);
    return Object.fromEntries([...isi.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
  }

  it("index.css: --warna-latar tiap tema = WARNA_THEME_COLOR", () => {
    const terang = varsBlok(/:root,\s*\[data-tema="terang"\]\s*\{/);
    const gelap = varsBlok(/\[data-tema="gelap"\]\s*\{/);
    expect(terang["--warna-latar"]).toBe("#f6f8fb");
    expect(gelap["--warna-latar"]).toBe("#0f1623");
  });

  it("index.css: token gelap otomatis (@media dark) identik dengan [data-tema=\"gelap\"]", () => {
    const gelap = varsBlok(/\[data-tema="gelap"\]\s*\{/);
    const otomatis = varsBlok(/:root:not\(\[data-tema="terang"\]\)\s*\{/);
    expect(Object.keys(gelap).length).toBeGreaterThan(10);
    expect(otomatis).toEqual(gelap);
  });

  it("index.css: tema terang dan gelap mendefinisikan token yang sama", () => {
    const terang = varsBlok(/:root,\s*\[data-tema="terang"\]\s*\{/);
    const gelap = varsBlok(/\[data-tema="gelap"\]\s*\{/);
    expect(Object.keys(gelap).sort()).toEqual(Object.keys(terang).sort());
  });

  it("manifest: theme_color dan background_color terang, sama di frontend dan backend", () => {
    const f = JSON.parse(baca("frontend", "public", "manifest.webmanifest"));
    const b = JSON.parse(baca("backend", "public", "manifest.webmanifest"));
    expect(f.theme_color).toBe("#f6f8fb");
    expect(f.background_color).toBe("#f6f8fb");
    expect(b).toEqual(f);
  });

  it("offline.html sama di frontend/public dan backend/public, punya dua meta theme-color", () => {
    const f = baca("frontend", "public", "offline.html");
    expect(baca("backend", "public", "offline.html")).toBe(f);
    expect([...f.matchAll(/<meta\b[^>]*name="theme-color"[^>]*>/g)]).toHaveLength(2);
  });

  it("main.jsx memanggil mulaiTema; PilihTema dipakai di Profil dan TombolTema di App", () => {
    expect(hapusKomentar(bacaSrc("main.jsx"))).toMatch(/\bmulaiTema\(\)/);
    expect(hapusKomentar(bacaSrc("ProfilePage.jsx"))).toMatch(/<PilihTema\b/);
    expect(hapusKomentar(bacaSrc("App.jsx"))).toMatch(/<TombolTema\b/);
  });
});

// ===========================================================================
// Bagian 3: statis JSX (warna literal di style, fetch langsung)
// ===========================================================================

/** Indeks penutup untuk pembuka di `buka` (menghitung {} () [] kasar, melewati string). */
function cariPenutup(src, buka) {
  const pasangan = { "{": "}", "(": ")", "[": "]" };
  const tumpuk = [];
  let i = buka;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const j = src.indexOf(c, i + 1);
      i = j < 0 ? src.length : j + 1;
      continue;
    }
    if (c === "`") {
      // template literal: lewati teks, tapi ${...} dihitung sebagai blok
      i++;
      while (i < src.length && src[i] !== "`") {
        if (src[i] === "$" && src[i + 1] === "{") {
          const t = cariPenutup(src, i + 1);
          i = t + 1;
        } else i++;
      }
      i++;
      continue;
    }
    if (pasangan[c]) tumpuk.push(pasangan[c]);
    else if (c === "}" || c === ")" || c === "]") {
      if (tumpuk.pop() !== c) throw new Error(`kurung tidak seimbang di ${i}`);
      if (tumpuk.length === 0) return i;
    }
    i++;
  }
  throw new Error(`tidak ada penutup untuk ${buka}`);
}

/** Semua ekspresi style={...} di teks JSX. */
function ekspresiStyle(src) {
  const hasil = [];
  const re = /\bstyle=\{/g;
  let m;
  while ((m = re.exec(src))) {
    const buka = m.index + m[0].length - 1;
    const tutup = cariPenutup(src, buka);
    const baris = src.slice(0, m.index).split("\n").length;
    hasil.push({ baris, teks: src.slice(buka + 1, tutup) });
  }
  return hasil;
}

const KUNCI_WARNA = /^(color|background\w*|border\w*|outline\w*|fill|stroke|\w*Shadow|caretColor|accentColor|textDecorationColor)$/;
// Sumber warna yang sah: data warna tim/jersey (variabel), bukan literal.
const SUMBER_DATA_WARNA = /\b(warna|teamColor|color|resolveColor|warnaTim)\b/;

/** Pelanggaran warna literal di satu ekspresi style. */
function pelanggaranStyle(teks) {
  const masalah = [];
  if (/#[0-9a-fA-F]{3,8}\b/.test(teks)) masalah.push("hex literal");
  if (/\b(rgba?|hsla?|hwb|lab|lch|oklch|color-mix)\s*\(/.test(teks)) masalah.push("fungsi warna literal");
  if (/\bvar\(--/.test(teks)) {
    // token CSS di style boleh, tapi tidak pernah dipakai sekarang; lebih baik kelas
  }
  // Setiap properti warna harus memakai variabel data warna, bukan string literal.
  const re = /([A-Za-z]+)\s*:\s*/g;
  let m;
  while ((m = re.exec(teks))) {
    if (!KUNCI_WARNA.test(m[1])) continue;
    let i = m.index + m[0].length;
    let d = 0;
    let nilai = "";
    while (i < teks.length) {
      const c = teks[i];
      if ("({[".includes(c)) d++;
      if (")}]".includes(c)) {
        if (d === 0) break;
        d--;
      }
      if (c === "," && d === 0) break;
      if (c === "`") {
        const j = teks.indexOf("`", i + 1);
        nilai += teks.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      nilai += c;
      i++;
    }
    nilai = nilai.trim();
    if (/^["']/.test(nilai)) masalah.push(`${m[1]}: string literal ${nilai}`);
    else if (/^`[^$]*`$/.test(nilai)) masalah.push(`${m[1]}: template tanpa variabel ${nilai}`);
    else if (!SUMBER_DATA_WARNA.test(nilai)) masalah.push(`${m[1]}: bukan dari data warna (${nilai})`);
  }
  return masalah;
}

function semuaJsx(dir = SRC) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...semuaJsx(p));
    else if (/\.jsx$/.test(e.name)) out.push(path.relative(SRC, p));
  }
  return out.sort();
}

describe("Detektor warna inline (uji diri)", () => {
  it.each([
    ['<div style={{ color: "#fff" }} />'],
    ['<div style={{ backgroundColor: "#646cff", padding: 4 }} />'],
    ["<div style={{ border: `1px solid #333` }} />"],
    ['<div style={{ color: "red" }} />'],
    ["<div style={{ background: 'tomato' }} />"],
    ['<div style={{ color: "rgb(1, 2, 3)" }} />'],
    ["<div style={{ boxShadow: `0 0 4px rgba(0,0,0,.3)` }} />"],
    ["<div style={ok ? { color: '#4ade80' } : undefined} />"],
    ['<div style={{ borderTop: "5px solid black" }} />'],
    ["<div style={{ color: lainnya }} />"],
  ])("menolak %s", (jsx) => {
    const ex = ekspresiStyle(jsx);
    expect(ex).toHaveLength(1);
    expect(pelanggaranStyle(ex[0].teks).length).toBeGreaterThan(0);
  });

  it.each([
    ["<div style={{ borderTop: `5px solid ${warna}` }} />"],
    ["<span style={{ backgroundColor: warna }} />"],
    ["<span style={{ backgroundColor: tim.teamColor }} />"],
    ["<span style={{ backgroundColor: resolveColor(warnaTim(k.tim), colorMap) }} />"],
    ["<span style={color ? { backgroundColor: color } : undefined} />"],
    ["<div style={{ top: posisi.top, left: posisi.left }} />"],
    ['<img style={status === "gagal" ? { display: "none" } : undefined} />'],
  ])("menerima %s", (jsx) => {
    const ex = ekspresiStyle(jsx);
    expect(ex).toHaveLength(1);
    expect(pelanggaranStyle(ex[0].teks)).toEqual([]);
  });
});

describe("JSX frontend/src: tidak ada warna literal di style={...}", () => {
  const files = semuaJsx();

  it("daftar file JSX terbaca (termasuk file baru PilihTema.jsx)", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files).toContain("PilihTema.jsx");
    expect(files).toContain("PlayerManagementPage.jsx");
  });

  it.each(files)("%s", (f) => {
    const src = hapusKomentar(bacaSrc(f));
    const temuan = [];
    for (const { baris, teks } of ekspresiStyle(src)) {
      for (const p of pelanggaranStyle(teks)) temuan.push(`~baris ${baris}: ${p} :: ${teks.trim()}`);
    }
    expect(temuan).toEqual([]);
  });
});

describe("File baru: tanpa fetch langsung", () => {
  it.each(["tema.js", "PilihTema.jsx", "PlayerManagementPage.jsx"])("%s", (f) => {
    const src = hapusKomentar(bacaSrc(f));
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
  });

  it("tema.js dan PilihTema.jsx hanya mengimpor react dan modul lokal", () => {
    for (const f of ["tema.js", "PilihTema.jsx"]) {
      const impor = [...bacaSrc(f).matchAll(/from\s+"([^"]+)"/g)].map((x) => x[1]);
      for (const i of impor) expect(i === "react" || i.startsWith("./"), `${f}: ${i}`).toBe(true);
    }
  });
});

// ===========================================================================
// Bagian 4: privasi tabel pemain (statis)
// ===========================================================================
describe("PlayerManagementPage.jsx: kolom/aksi admin hanya di cabang isAdmin", () => {
  const SRC_PM = hapusKomentar(bacaSrc("PlayerManagementPage.jsx"));
  const awalKomponen = SRC_PM.indexOf("function PlayerManagementPage(");
  const awalReturn = SRC_PM.indexOf("\n  return (", awalKomponen);
  const tutupReturn = cariPenutup(SRC_PM, SRC_PM.indexOf("(", awalReturn));
  const JSX = SRC_PM.slice(awalReturn, tutupReturn + 1);

  /** Rentang {isAdmin && ...} di JSX halaman. */
  const rentangAdmin = [];
  {
    const re = /\{\s*isAdmin\s*&&/g;
    let m;
    while ((m = re.exec(JSX))) rentangAdmin.push([m.index, cariPenutup(JSX, m.index)]);
  }
  const diAdmin = (i) => rentangAdmin.some(([a, b]) => i > a && i < b);

  /** Semua posisi pola di JSX yang TIDAK berada di dalam cabang isAdmin. */
  function bocor(re) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    return [...JSX.matchAll(g)].filter((m) => !diAdmin(m.index)).map((m) => {
      const baris = JSX.slice(0, m.index).split("\n").length;
      return `${m[0]} (baris JSX ke-${baris})`;
    });
  }

  it("struktur dikenali: isAdmin dari useIsAdmin, ada cabang admin di JSX", () => {
    expect(SRC_PM).toMatch(/const\s+isAdmin\s*=\s*useIsAdmin\(\)/);
    expect(awalKomponen).toBeGreaterThan(0);
    expect(rentangAdmin.length).toBeGreaterThanOrEqual(8);
    // isAdmin tidak di-reassign / dibalik
    expect([...SRC_PM.matchAll(/\bisAdmin\s*=(?!=)/g)]).toHaveLength(1);
    expect(JSX).not.toMatch(/!\s*isAdmin|isAdmin\s*\|\|/);
  });

  it.each([
    ["noHp", /noHp/],
    ["header No. HP", /No\.\s*HP/],
    ["email pemain", /player\.email|formData\.email/],
    ["header Email", /<th[^>]*>\s*Email\s*</],
    ["header Akun", /<th[^>]*>\s*Akun\s*</],
    ["header Aksi", /<th[^>]*>\s*Aksi\s*</],
    ["data akun (player.account)", /\bplayer\.account\b/],
    ["tombol tambah", /handleAddClick|Tambah Pemain/],
    ["tombol edit", /handleEditClick/],
    ["tombol hapus", /handleDelete/],
    ["tombol/modal buat akun", /openAccountModal|handleCreateAccount|Buat akun|Buat Akun/],
    ["tombol ikon aksi", /className="aksi-ikon"/],
    ["modal tambah/ubah", /showModal\s*&&/],
    ["modal akun", /accountTarget\s*&&/],
  ])("%s hanya muncul di dalam {isAdmin && ...}", (_n, re) => {
    expect([...JSX.matchAll(new RegExp(re.source, "g"))].length, "pola harus ada").toBeGreaterThan(0);
    expect(bocor(re)).toEqual([]);
  });

  it("jumlah kolom header = jumlah sel per baris, untuk member maupun admin", () => {
    const thead = JSX.slice(JSX.indexOf("<thead>"), JSX.indexOf("</thead>"));
    const awalThead = JSX.indexOf("<thead>");
    const tbodyAwal = JSX.indexOf("<tbody>");
    const tbody = JSX.slice(tbodyAwal, JSX.indexOf("</tbody>"));
    const hitung = (teks, offset, re) => {
      const semua = [...teks.matchAll(re)];
      const admin = semua.filter((m) => diAdmin(offset + m.index)).length;
      return { umum: semua.length - admin, admin };
    };
    const h = hitung(thead, awalThead, /<th\b|<HeaderUrut\b/g);
    // <td di dalam baris: hanya level pertama (td bersarang tidak ada)
    const d = hitung(tbody, tbodyAwal, /<td\b/g);
    expect(h).toEqual({ umum: 5, admin: 4 });
    expect(d).toEqual(h);
  });

  it("tombol ikon Edit/Buat akun/Hapus ada tepat sekali dan hanya di cabang admin", () => {
    for (const re of [/aria-label=\{`Edit \$\{player\.nama\}`\}/g, /aria-label=\{`Buat akun untuk \$\{player\.nama\}`\}/g, /aria-label=\{`Hapus \$\{player\.nama\}`\}/g]) {
      const pemakaian = [...SRC_PM.matchAll(re)];
      expect(pemakaian, re.source).toHaveLength(1);
      expect(diAdmin(pemakaian[0].index - awalReturn), re.source).toBe(true);
    }
    // Menu "⋯" lama sudah dihapus; tidak boleh muncul lagi di luar cabang admin.
    expect(SRC_PM).not.toMatch(/MenuAksiPemain/);
  });

  it("backend: GET /api/players mengirim account hanya untuk admin dan noHp lewat forViewer", () => {
    const server = baca("backend", "server.js");
    const blok = server.slice(server.indexOf('app.get("/api/players",'), server.indexOf("// Get player by ID"));
    // Rencana 2026-12-27 (T2): kelolaUser is an admin-only capability (staff never get it).
    expect(blok).toMatch(/includeAccount:\s*bisa\(req\.user,\s*KAP\.KELOLA_USER\)\s*,/);
    expect(blok).toMatch(/forViewer\(req\.user,\s*players\)/);
  });
});
