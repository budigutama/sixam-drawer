/* eslint-env serviceworker */
/*
 * Service worker Six A.M. Fun Football (PWA member).
 *
 * File ini adalah TEMPLATE. Plugin `sixamServiceWorker` di `frontend/vite.config.js`
 * membacanya saat `npm run build`, mengganti dua penanda di bawah, lalu menulis
 * hasilnya ke `dist/sw.js`. File ini tidak diimpor oleh aplikasi dan tidak ada di
 * `npm run dev` (dev tidak memakai service worker).
 *
 * Aturan (rencana docs/rencana/2026-12-16-android-member.md, Desain 2, K2):
 * - `/api/*`, permintaan non-GET, dan permintaan ber-header Authorization TIDAK
 *   ditangani (tanpa respondWith) dan TIDAK PERNAH disimpan di cache.
 * - Navigasi (HTML/rute SPA): network-first; bila jaringan gagal -> offline.html.
 *   index.html tidak pernah disimpan, jadi tidak ada halaman/data lama.
 * - `/assets/*` (nama ber-hash dari Vite): cache-first di cache ber-versi.
 * - Ikon, manifest, offline.html, logo: di-precache saat install.
 * - Origin lain (foto di host luar, link dokumentasi): tidak disentuh.
 * - Tidak ada skipWaiting otomatis; hanya saat menerima pesan {type: "SKIP_WAITING"}
 *   dari halaman (tombol "Muat ulang" di banner PembaruanAplikasi).
 *
 * Rollback: lihat `frontend/src/sw/sw-pembersih.js`.
 */

// Diganti plugin build: string hash isi bundle (berubah bila kode berubah).
const BUILD_ID = "93074fab95f0127a";
// Diganti plugin build: array URL publik untuk precache.
const PRECACHE_URLS = ["/offline.html","/manifest.webmanifest","/icons/icon-192.png","/icons/icon-512.png","/icons/icon-maskable-512.png","/icons/apple-touch-icon-180.png","/Logo%20sixam.png"];

const CACHE_PREFIX = "sixam-";
const CACHE_NAME = CACHE_PREFIX + BUILD_ID;
const OFFLINE_URL = "/offline.html";

function isApiPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // cache: "reload" agar precache tidak mengambil salinan HTTP cache yang basi.
      cache.addAll(
        PRECACHE_URLS.map((url) => new Request(url, { cache: "reload" })),
      ),
    ),
  );
  // Sengaja TIDAK memanggil self.skipWaiting() di sini.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function offlineResponse() {
  const cached = await cocokkanCache(OFFLINE_URL);
  if (cached) return cached;
  return new Response(
    "Tidak ada koneksi internet. Periksa koneksi lalu coba lagi.",
    {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    },
  );
}

async function navigationNetworkFirst(request) {
  try {
    // Respons navigasi TIDAK disimpan ke cache.
    return await fetch(request);
  } catch {
    return offlineResponse();
  }
}

// Cari di cache tanpa pernah melempar: galat Cache Storage (kuota, storage rusak,
// mode privat) dianggap "tidak ada di cache" sehingga permintaan jatuh ke jaringan.
async function cocokkanCache(request) {
  try {
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(request);
  } catch {
    return undefined;
  }
}

// Hanya respons penuh (200, bukan 206 sebagian) dari origin sendiri yang benar-benar
// aset (bukan fallback HTML SPA untuk aset yang sudah tidak ada) yang boleh disimpan.
function layakDisimpan(response) {
  const contentType = response.headers.get("Content-Type") || "";
  return (
    response.status === 200 &&
    response.type === "basic" &&
    !contentType.includes("text/html")
  );
}

async function simpanKeCache(request, response) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch {
    // Mis. QuotaExceededError: abaikan, aset tetap dilayani dari jaringan.
  }
}

async function assetCacheFirst(event) {
  const request = event.request;
  const cached = await cocokkanCache(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (layakDisimpan(response)) {
    // Simpan di latar belakang: respons tidak menunggu (dan tidak gagal karena) cache.
    event.waitUntil(simpanKeCache(request, response.clone()));
  }
  return response;
}

async function precacheFirst(request) {
  const cached = await cocokkanCache(request);
  if (cached) return cached;
  // Tidak menulis ulang ke cache: isi precache hanya diisi saat install.
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Non-GET: biarkan ke jaringan apa adanya.
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Origin lain: tidak disentuh.
  if (url.origin !== self.location.origin) return;

  // API dan permintaan ber-token: tidak pernah ditangani atau disimpan.
  if (isApiPath(url.pathname)) return;
  if (request.headers.has("Authorization")) return;

  if (request.mode === "navigate") {
    event.respondWith(navigationNetworkFirst(request));
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(assetCacheFirst(event));
    return;
  }

  if (PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(precacheFirst(request));
  }
  // Selain itu: tidak ditangani, browser memakai jaringan seperti biasa.
});
