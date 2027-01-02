/**
 * T5 (rencana docs/rencana/2026-12-16-android-member.md, bagian Tes, K2, Desain 2):
 * penyajian file PWA dari backend/public/ dan perilaku service worker.
 *
 * Bagian 1 (HTTP): server.js dimuat dengan fake Prisma di require.cache (pola
 * sama dengan errorHandler.test.js), jadi tidak ada koneksi DB.
 * Bagian 2 (statis): pemeriksaan teks backend/public/sw.js.
 * Bagian 3 (perilaku): isi sw.js dijalankan di sandbox `vm` dengan tiruan
 * self, caches, fetch, Request, Response; event fetch/install/activate/message
 * dikirim secara manual.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const { fileURLToPath } = require("url");
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const SW_PATH = path.join(PUBLIC_DIR, "sw.js");
const SW_SOURCE = fs.readFileSync(SW_PATH, "utf8");

// ---------------------------------------------------------------------------
// Fake Prisma: semua method mengembalikan nilai kosong; tidak ada jaringan.
// ---------------------------------------------------------------------------
const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop === "$transaction") return async (fn) => (Array.isArray(fn) ? Promise.all(fn) : fn(fakePrisma));
      if (prop === "$queryRaw") return async () => [];
      if (prop === "$executeRaw") return async () => 0;
      if (prop.startsWith("$")) return async () => [];
      if (!target[prop]) {
        target[prop] = new Proxy(
          {},
          {
            get() {
              return async () => null;
            },
          },
        );
      }
      return target[prop];
    },
  },
);

let app;

beforeAll(() => {
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
});

afterAll(() => {
  vi.restoreAllMocks();
});

// supertest: kumpulkan body biner (PNG) sebagai Buffer.
function binaryParser(res, cb) {
  const chunks = [];
  res.on("data", (c) => chunks.push(Buffer.from(c)));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}

// Baca lebar/tinggi dari chunk IHDR PNG.
function pngSize(buf) {
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buf.subarray(0, 8).equals(SIG)).toBe(true);
  expect(buf.toString("ascii", 12, 16)).toBe("IHDR");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function looksLikeHtml(text) {
  return /<!doctype html|<html/i.test(String(text).slice(0, 500));
}

// ===========================================================================
// Bagian 1: penyajian HTTP
// ===========================================================================
describe("PWA: penyajian file statis", () => {
  it("/sw.js 200, Content-Type JavaScript, bukan fallback index.html", async () => {
    const res = await request(app).get("/sw.js");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/javascript/);
    expect(res.headers["content-type"]).not.toMatch(/html/);
    expect(looksLikeHtml(res.text)).toBe(false);
    expect(res.text).toContain("addEventListener");
    expect(res.text).toBe(SW_SOURCE);
  });

  describe("/manifest.webmanifest", () => {
    let manifest;
    let res;

    beforeAll(async () => {
      res = await request(app).get("/manifest.webmanifest").buffer(true).parse((r, cb) => {
        let data = "";
        r.setEncoding("utf8");
        r.on("data", (c) => (data += c));
        r.on("end", () => cb(null, data));
      });
      manifest = JSON.parse(res.body);
    });

    it("200, bukan HTML, JSON valid", () => {
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).not.toMatch(/html/);
      expect(looksLikeHtml(res.body)).toBe(false);
      expect(typeof manifest).toBe("object");
    });

    it("isi wajib sesuai rencana", () => {
      expect(manifest.name).toBe("6AM Football Community");
      expect(manifest.short_name).toBe("6AM Football");
      // Rencana 2026-12-18 (drawing tim + dashboard): aplikasi dibuka di Beranda (/).
      expect(manifest.start_url).toBe("/");
      expect(manifest.scope).toBe("/");
      expect(manifest.id).toBe("/");
      expect(manifest.display).toBe("standalone");
      expect(manifest.lang).toBe("id");
    });

    it("ikon 192 any, 512 any, 512 maskable", () => {
      const icons = manifest.icons || [];
      const has = (size, purpose) =>
        icons.some((i) => String(i.sizes).split(/\s+/).includes(size) && String(i.purpose || "any").split(/\s+/).includes(purpose));
      expect(has("192x192", "any")).toBe(true);
      expect(has("512x512", "any")).toBe(true);
      expect(has("512x512", "maskable")).toBe(true);
    });

    it("setiap src ikon tersaji 200 image/png (bukan HTML) dengan ukuran PNG sesuai `sizes`", async () => {
      expect(manifest.icons.length).toBeGreaterThan(0);
      for (const icon of manifest.icons) {
        const r = await request(app).get(icon.src).buffer(true).parse(binaryParser);
        expect(r.status, icon.src).toBe(200);
        expect(r.headers["content-type"], icon.src).toMatch(/^image\/png/);
        const { width, height } = pngSize(r.body);
        expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
      }
    });
  });

  it("/icons/apple-touch-icon-180.png 200 image/png berukuran 180x180", async () => {
    const r = await request(app).get("/icons/apple-touch-icon-180.png").buffer(true).parse(binaryParser);
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^image\/png/);
    expect(pngSize(r.body)).toEqual({ width: 180, height: 180 });
  });

  it("/offline.html 200 text/html berisi 'Tidak ada koneksi internet'", async () => {
    const r = await request(app).get("/offline.html");
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^text\/html/);
    expect(r.text).toContain("Tidak ada koneksi internet");
  });

  it.each(["/", "/index.html"])("%s memuat link manifest, theme-color, lang=\"id\"", async (p) => {
    const r = await request(app).get(p);
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^text\/html/);
    expect(r.text).toMatch(/<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"/);
    expect(r.text).toMatch(/<meta\s+name="theme-color"/);
    expect(r.text).toMatch(/<html[^>]*\slang="id"/);
  });

  it.each(["/events", "/drawing", "/results"])("rute SPA (%s) tetap mendapat index.html", async (p) => {
    const r = await request(app).get(p);
    expect(r.status).toBe(200);
    expect(r.text).toContain('rel="manifest"');
  });

  it("manifest sumber (frontend/public) sama dengan yang disajikan (backend/public)", () => {
    const src = JSON.parse(
      fs.readFileSync(path.join(PUBLIC_DIR, "..", "..", "frontend", "public", "manifest.webmanifest"), "utf8"),
    );
    const built = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, "manifest.webmanifest"), "utf8"));
    expect(built).toEqual(src);
    expect(src.start_url).toBe("/");
  });

  it("/api/tidak-ada-xyz tetap 404 JSON, bukan HTML", async () => {
    const r = await request(app).get("/api/tidak-ada-xyz");
    expect(r.status).toBe(404);
    expect(r.headers["content-type"]).toMatch(/application\/json/);
    expect(looksLikeHtml(r.text)).toBe(false);
    expect(r.body).toEqual({ error: "Not found." });
  });
});

// ===========================================================================
// Bagian 2: pemeriksaan statis isi sw.js
// ===========================================================================
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}
const SW_CODE = stripComments(SW_SOURCE);

// Potongan kode dari `startMarker` sampai awal blok tingkat atas berikutnya.
function topLevelBlock(code, startMarker) {
  const start = code.indexOf(startMarker);
  if (start < 0) return null;
  const rest = code.slice(start + startMarker.length);
  const next = rest.search(/\n(?:self\.addEventListener|async function|function|const )/);
  return code.slice(start, start + startMarker.length + (next < 0 ? rest.length : next));
}

function indicesOf(code, needle) {
  const out = [];
  let i = code.indexOf(needle);
  while (i >= 0) {
    out.push(i);
    i = code.indexOf(needle, i + 1);
  }
  return out;
}

describe("PWA: isi sw.js (statis)", () => {
  it("mengecualikan /api lewat isApiPath dan dipakai di handler fetch", () => {
    expect(SW_CODE).toMatch(/function isApiPath\(/);
    expect(SW_CODE).toMatch(/"\/api\/"/);
    const fetchBlock = topLevelBlock(SW_CODE, 'self.addEventListener("fetch"');
    expect(fetchBlock).not.toBeNull();
    expect(fetchBlock).toMatch(/if \(isApiPath\(url\.pathname\)\) return;/);
  });

  it("memeriksa header Authorization dan tidak menangani permintaan ber-token", () => {
    const fetchBlock = topLevelBlock(SW_CODE, 'self.addEventListener("fetch"');
    expect(fetchBlock).toMatch(/request\.headers\.has\("Authorization"\)\) return;/);
  });

  it("skipWaiting() hanya dipanggil di handler pesan SKIP_WAITING", () => {
    const calls = indicesOf(SW_CODE, "skipWaiting(");
    expect(calls.length).toBe(1);
    const msgBlock = topLevelBlock(SW_CODE, 'self.addEventListener("message"');
    expect(msgBlock).not.toBeNull();
    expect(msgBlock).toContain("skipWaiting(");
    expect(msgBlock).toContain('"SKIP_WAITING"');
    const installBlock = topLevelBlock(SW_CODE, 'self.addEventListener("install"');
    expect(installBlock).not.toContain("skipWaiting(");
    expect(SW_CODE).not.toMatch(/clients\.claim\(/);
  });

  it("cache.put hanya di jalur aset /assets/", () => {
    const puts = indicesOf(SW_CODE, ".put(");
    expect(puts.length).toBe(1);
    // Satu-satunya put ada di simpanKeCache, dan simpanKeCache hanya dipanggil dari assetCacheFirst.
    const simpanFn = topLevelBlock(SW_CODE, "async function simpanKeCache(");
    expect(simpanFn).toContain("cache.put(");
    const simpanCalls = indicesOf(SW_CODE, "simpanKeCache(").filter(
      (i) => !SW_CODE.slice(Math.max(0, i - 20), i).includes("function"),
    );
    expect(simpanCalls.length).toBe(1);
    const assetFn = topLevelBlock(SW_CODE, "async function assetCacheFirst(");
    expect(assetFn).toContain("simpanKeCache(");
    // assetCacheFirst hanya dipanggil dari cabang startsWith("/assets/").
    const callSites = indicesOf(SW_CODE, "assetCacheFirst(").filter(
      (i) => !SW_CODE.slice(Math.max(0, i - 20), i).includes("function"),
    );
    expect(callSites.length).toBe(1);
    const before = SW_CODE.slice(Math.max(0, callSites[0] - 200), callSites[0]);
    expect(before).toMatch(/url\.pathname\.startsWith\("\/assets\/"\)/);
    // Tidak ada penulisan cache lain (add/addAll hanya di install).
    const addAll = indicesOf(SW_CODE, ".addAll(");
    expect(addAll.length).toBe(1);
    expect(topLevelBlock(SW_CODE, 'self.addEventListener("install"')).toContain(".addAll(");
  });

  it("BUILD_ID dan PRECACHE_URLS terisi, bukan placeholder template", () => {
    const m = SW_CODE.match(/const BUILD_ID = "([^"]*)";/);
    expect(m).not.toBeNull();
    expect(m[1]).toMatch(/^[A-Za-z0-9._-]{6,}$/);
    expect(m[1]).not.toMatch(/SIXAM|__/);
    expect(SW_CODE).not.toContain("__SIXAM_");
    const p = SW_CODE.match(/const PRECACHE_URLS = (\[[^\n]*\]);/);
    expect(p).not.toBeNull();
    const urls = JSON.parse(p[1]);
    expect(urls).toContain("/offline.html");
    expect(urls).toContain("/manifest.webmanifest");
    expect(urls.some((u) => u.startsWith("/api"))).toBe(false);
  });

  it("setiap URL precache benar-benar tersaji 200 dan bukan fallback HTML (kecuali offline.html)", async () => {
    const urls = JSON.parse(SW_CODE.match(/const PRECACHE_URLS = (\[[^\n]*\]);/)[1]);
    for (const u of urls) {
      const r = await request(app).get(u).buffer(true).parse(binaryParser);
      expect(r.status, u).toBe(200);
      if (u !== "/offline.html") {
        expect(r.headers["content-type"], u).not.toMatch(/text\/html/);
      }
    }
  });
});

// ===========================================================================
// Bagian 3: perilaku SW di sandbox vm
// ===========================================================================
const ORIGIN = "https://app.contoh.test";

class FakeHeaders {
  constructor(init = {}) {
    this.map = new Map();
    for (const [k, v] of Object.entries(init)) this.map.set(k.toLowerCase(), String(v));
  }
  has(k) {
    return this.map.has(k.toLowerCase());
  }
  get(k) {
    const v = this.map.get(k.toLowerCase());
    return v === undefined ? null : v;
  }
}

class FakeRequest {
  constructor(url, init = {}) {
    this.url = String(url);
    this.method = init.method || "GET";
    this.mode = init.mode || "cors";
    this.cache = init.cache || "default";
    this.headers = new FakeHeaders(init.headers || {});
  }
}

class FakeResponse {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status === undefined ? 200 : init.status;
    this.ok = this.status >= 200 && this.status < 300;
    this.type = init.type || "basic";
    this.headers = new FakeHeaders(init.headers || {});
  }
  clone() {
    return new FakeResponse(this.body, {
      status: this.status,
      type: this.type,
      headers: Object.fromEntries(this.headers.map),
    });
  }
}

function keyOf(req) {
  const u = typeof req === "string" ? req : req.url;
  return new URL(u, ORIGIN).href;
}

function createSw({ existingCaches = [], fetchImpl, cacheError = null } = {}) {
  const store = new Map(); // nama cache -> Map(url -> response)
  for (const n of existingCaches) store.set(n, new Map());
  const log = { put: [], addAll: [], deleted: [], skipWaiting: 0, fetch: [] };

  function makeCache(name) {
    const entries = store.get(name);
    return {
      async match(req) {
        if (cacheError === "match") throw new Error("cache rusak");
        return entries.get(keyOf(req)) || undefined;
      },
      async put(req, res) {
        if (cacheError === "put") throw new Error("QuotaExceededError");
        log.put.push({ cache: name, url: keyOf(req) });
        entries.set(keyOf(req), res);
      },
      async addAll(reqs) {
        for (const r of reqs) {
          log.addAll.push({ cache: name, url: keyOf(r), cacheMode: r.cache });
          entries.set(keyOf(r), new FakeResponse(`precache:${keyOf(r)}`, { headers: { "Content-Type": "text/html" } }));
        }
      },
    };
  }

  const caches = {
    async open(name) {
      if (cacheError === "open") throw new Error("cache tidak tersedia");
      if (!store.has(name)) store.set(name, new Map());
      return makeCache(name);
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name) {
      log.deleted.push(name);
      return store.delete(name);
    },
  };

  const listeners = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    skipWaiting() {
      log.skipWaiting += 1;
      return Promise.resolve();
    },
  };

  const fetch = async (req) => {
    log.fetch.push(keyOf(req));
    return fetchImpl(req);
  };

  const context = vm.createContext({
    self,
    caches,
    fetch,
    Request: FakeRequest,
    Response: FakeResponse,
    URL,
    Promise,
    console: { log() {}, warn() {}, error() {} },
  });
  vm.runInContext(SW_SOURCE, context, { filename: "sw.js" });

  function dispatch(type, extra = {}) {
    let responded = null;
    const waits = [];
    const event = {
      ...extra,
      respondWith(p) {
        if (responded) throw new Error("respondWith dua kali");
        responded = Promise.resolve(p);
      },
      waitUntil(p) {
        waits.push(Promise.resolve(p));
      },
    };
    for (const fn of listeners[type] || []) fn(event);
    return { responded: () => responded, settled: () => Promise.all(waits) };
  }

  const cacheName = () => [...store.keys()].find((k) => k.startsWith("sixam-") && !existingCaches.includes(k));

  return { dispatch, log, store, caches, cacheName };
}

const okJs = () => new FakeResponse("console.log(1)", { headers: { "Content-Type": "application/javascript" } });
const BUILD_ID = SW_CODE.match(/const BUILD_ID = "([^"]*)";/)[1];
const CURRENT_CACHE = `sixam-${BUILD_ID}`;

function fetchEvent(sw, pathOrUrl, init = {}) {
  const url = new URL(pathOrUrl, ORIGIN).href;
  return sw.dispatch("fetch", { request: new FakeRequest(url, init) });
}

describe("PWA: perilaku sw.js (sandbox vm)", () => {
  it("GET /api/events: tidak respondWith, tidak cache.put", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    const ev = fetchEvent(sw, "/api/events");
    expect(ev.responded()).toBeNull();
    expect(sw.log.put).toEqual([]);
  });

  it("GET /api/me/profile ber-Authorization (navigasi juga): tidak ditangani", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    expect(fetchEvent(sw, "/api/me/profile", { headers: { Authorization: "Bearer dummy" } }).responded()).toBeNull();
    expect(fetchEvent(sw, "/api", { mode: "navigate" }).responded()).toBeNull();
    expect(sw.log.put).toEqual([]);
  });

  it("GET /assets/x.js sukses: respondWith + cache.put sekali; permintaan kedua dari cache", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    const ev = fetchEvent(sw, "/assets/x.js");
    expect(ev.responded()).not.toBeNull();
    const res = await ev.responded();
    expect(res.status).toBe(200);
    await ev.settled(); // put berjalan lewat event.waitUntil
    expect(sw.log.put).toEqual([{ cache: CURRENT_CACHE, url: `${ORIGIN}/assets/x.js` }]);
    expect(sw.log.fetch.length).toBe(1);

    const ev2 = fetchEvent(sw, "/assets/x.js");
    const res2 = await ev2.responded();
    expect(res2.body).toBe("console.log(1)");
    expect(sw.log.fetch.length).toBe(1); // tidak ke jaringan lagi
    expect(sw.log.put.length).toBe(1);
  });

  it("GET /assets/x.js dengan respons text/html (fallback SPA): tidak cache.put", async () => {
    const sw = createSw({
      fetchImpl: async () => new FakeResponse("<!doctype html>", { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    });
    const res = await fetchEvent(sw, "/assets/x.js").responded();
    expect(res.headers.get("Content-Type")).toMatch(/text\/html/);
    expect(sw.log.put).toEqual([]);
  });

  it("GET /assets/x.js gagal (404) atau opaque: tidak cache.put", async () => {
    const sw = createSw({ fetchImpl: async () => new FakeResponse("x", { status: 404, headers: { "Content-Type": "application/javascript" } }) });
    const ev = fetchEvent(sw, "/assets/a.js");
    await ev.responded();
    await ev.settled();
    const sw2 = createSw({ fetchImpl: async () => new FakeResponse("x", { type: "opaque", headers: { "Content-Type": "application/javascript" } }) });
    const ev2 = fetchEvent(sw2, "/assets/b.js");
    await ev2.responded();
    await ev2.settled();
    expect(sw.log.put).toEqual([]);
    expect(sw2.log.put).toEqual([]);
  });

  it("GET /assets/x.js 206 (sebagian): diteruskan tetapi tidak cache.put", async () => {
    const sw = createSw({ fetchImpl: async () => new FakeResponse("x", { status: 206, headers: { "Content-Type": "application/javascript" } }) });
    const ev = fetchEvent(sw, "/assets/c.js");
    expect((await ev.responded()).status).toBe(206);
    await ev.settled();
    expect(sw.log.put).toEqual([]);
  });

  it.each(["open", "match", "put"])("Cache Storage melempar saat %s: aset tetap dilayani dari jaringan", async (cacheError) => {
    const sw = createSw({ fetchImpl: async () => okJs(), cacheError });
    const ev = fetchEvent(sw, "/assets/x.js");
    const res = await ev.responded();
    expect(res.status).toBe(200);
    expect(res.body).toBe("console.log(1)");
    await expect(ev.settled()).resolves.toBeDefined();
  });

  it("navigasi online: respons jaringan diteruskan dan tidak disimpan", async () => {
    const sw = createSw({ fetchImpl: async () => new FakeResponse("<html>", { headers: { "Content-Type": "text/html" } }) });
    const res = await fetchEvent(sw, "/events", { mode: "navigate" }).responded();
    expect(res.body).toBe("<html>");
    expect(sw.log.put).toEqual([]);
  });

  it("navigasi offline (fetch reject): respons offline.html dari cache precache", async () => {
    const sw = createSw({
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const install = sw.dispatch("install");
    await install.settled();
    const res = await fetchEvent(sw, "/events/12", { mode: "navigate" }).responded();
    expect(res.body).toBe(`precache:${ORIGIN}/offline.html`);
    expect(sw.log.put).toEqual([]);
  });

  it("navigasi offline tanpa precache: fallback teks 503", async () => {
    const sw = createSw({
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const res = await fetchEvent(sw, "/profile", { mode: "navigate" }).responded();
    expect(res.status).toBe(503);
    expect(res.body).toContain("Tidak ada koneksi internet");
  });

  it("Authorization ke path non-API (aset, navigasi, precache): tidak ditangani", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    const h = { headers: { Authorization: "Bearer dummy" } };
    expect(fetchEvent(sw, "/assets/x.js", h).responded()).toBeNull();
    expect(fetchEvent(sw, "/events", { ...h, mode: "navigate" }).responded()).toBeNull();
    expect(fetchEvent(sw, "/manifest.webmanifest", h).responded()).toBeNull();
    expect(sw.log.put).toEqual([]);
  });

  it("POST (aset maupun API): tidak ditangani", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    expect(fetchEvent(sw, "/assets/x.js", { method: "POST" }).responded()).toBeNull();
    expect(fetchEvent(sw, "/api/login", { method: "POST" }).responded()).toBeNull();
    expect(fetchEvent(sw, "/events", { method: "POST", mode: "navigate" }).responded()).toBeNull();
  });

  it("origin lain: tidak ditangani", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    expect(fetchEvent(sw, "https://foto.lain.test/assets/x.js").responded()).toBeNull();
    expect(fetchEvent(sw, "https://foto.lain.test/album", { mode: "navigate" }).responded()).toBeNull();
    expect(sw.log.put).toEqual([]);
  });

  it("path lain yang bukan aset/precache (mis. /favicon.ico, /sw.js): tidak ditangani", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    expect(fetchEvent(sw, "/favicon.ico").responded()).toBeNull();
    expect(fetchEvent(sw, "/sw.js").responded()).toBeNull();
  });

  it("precache (ikon) dilayani dari cache tanpa menulis ulang", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    await sw.dispatch("install").settled();
    const res = await fetchEvent(sw, "/icons/icon-192.png").responded();
    expect(res.body).toBe(`precache:${ORIGIN}/icons/icon-192.png`);
    expect(sw.log.fetch).toEqual([]);
    expect(sw.log.put).toEqual([]);
  });

  it("install: precache dengan cache 'reload', tanpa /api, tidak memanggil skipWaiting", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    await sw.dispatch("install").settled();
    expect(sw.log.skipWaiting).toBe(0);
    expect(sw.log.addAll.length).toBeGreaterThan(0);
    for (const a of sw.log.addAll) {
      expect(a.cache).toBe(CURRENT_CACHE);
      expect(a.cacheMode).toBe("reload");
      expect(new URL(a.url).pathname.startsWith("/api")).toBe(false);
    }
  });

  it("pesan SKIP_WAITING memanggil skipWaiting; pesan lain tidak", async () => {
    const sw = createSw({ fetchImpl: async () => okJs() });
    sw.dispatch("message", { data: { type: "LAIN" } });
    sw.dispatch("message", { data: null });
    sw.dispatch("message", { data: "SKIP_WAITING" });
    expect(sw.log.skipWaiting).toBe(0);
    sw.dispatch("message", { data: { type: "SKIP_WAITING" } });
    expect(sw.log.skipWaiting).toBe(1);
  });

  it("activate: menghapus cache sixam-* lama, mempertahankan cache saat ini dan milik pihak lain", async () => {
    const sw = createSw({
      existingCaches: ["sixam-lama111", "sixam-lama222", "workbox-precache-v2", "cache-pihak-lain", "sixamx-bukan-milik"],
      fetchImpl: async () => okJs(),
    });
    await sw.dispatch("install").settled();
    await sw.dispatch("activate").settled();
    expect(sw.log.deleted.sort()).toEqual(["sixam-lama111", "sixam-lama222"]);
    const sisa = await sw.caches.keys();
    expect(sisa).toContain(CURRENT_CACHE);
    expect(sisa).toContain("workbox-precache-v2");
    expect(sisa).toContain("cache-pihak-lain");
    expect(sisa).toContain("sixamx-bukan-milik");
    expect(sw.log.skipWaiting).toBe(0);
  });
});

// Penjaga hasil build setelah merge: konflik backend/public pernah diselesaikan dengan
// menempelkan dua index.html sehingga dua bundle lama dan baru termuat bersamaan.
describe("Build frontend di backend/public utuh", () => {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
  const assetsDir = path.join(PUBLIC_DIR, "assets");
  const assetFiles = fs.readdirSync(assetsDir);

  it("index.html hanya satu dokumen dengan satu bundle JS dan satu CSS", () => {
    expect(html.match(/<!doctype html>/gi) || []).toHaveLength(1);
    expect(html.match(/<html[\s>]/gi) || []).toHaveLength(1);
    expect(html.match(/<script\b[^>]*type="module"[^>]*src="\/assets\/[^"]+\.js"/g) || []).toHaveLength(1);
    expect(html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="\/assets\/[^"]+\.css"/g) || []).toHaveLength(1);
  });

  it("aset yang dirujuk index.html ada, dan tidak ada bundle index-* yatim", () => {
    const dirujuk = [...html.matchAll(/\/assets\/([^"]+)"/g)].map((m) => m[1]);
    for (const f of dirujuk) expect(assetFiles, f).toContain(f);
    const bundle = assetFiles.filter((f) => /^index-.*\.(js|css)$/.test(f));
    expect(bundle.sort()).toEqual(dirujuk.filter((f) => /^index-/.test(f)).sort());
  });
});

// Precache diunduh setiap HP saat aplikasi dipasang/diperbarui: jaga tetap kecil.
describe("PWA: ukuran file precache", () => {
  it("setiap file precache ada di backend/public dan < 512 KB", () => {
    const urls = JSON.parse(SW_CODE.match(/const PRECACHE_URLS = (\[[^\n]*\]);/)[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) {
      const file = path.join(PUBLIC_DIR, decodeURIComponent(u));
      expect(fs.existsSync(file), u).toBe(true);
      expect(fs.statSync(file).size, u).toBeLessThan(512 * 1024);
    }
  });
});
