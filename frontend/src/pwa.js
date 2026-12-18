// Registrasi service worker PWA dan status "versi baru tersedia".
// Rencana: docs/rencana/2026-12-16-android-member.md, Desain 3.
//
// Bukan panggilan API: SW hanya mengurus aset publik; semua panggilan API tetap
// lewat src/api.js dan tidak pernah di-cache SW.

const SW_URL = "/sw.js";

// status: "none" (tidak ada pembaruan), "waiting" (SW baru menunggu),
// "activated" (SW baru sudah aktif dari tab lain; halaman ini perlu dimuat ulang).
// seq naik setiap kali ada pembaruan baru, agar banner yang ditutup bisa muncul lagi.
let snapshot = { status: "none", seq: 0 };
let waitingWorker = null;
let registrasi = null;
let reloadRequested = false;
let reloaded = false;
const listeners = new Set();
// Worker yang sudah dipasangi pemantau statechange (agar tidak dipasang dua kali).
const dipantau = new WeakSet();

function setSnapshot(status) {
  snapshot = { status, seq: snapshot.seq + 1 };
  listeners.forEach((listener) => listener());
}

function setWaiting(worker) {
  if (!worker || worker === waitingWorker) return;
  waitingWorker = worker;
  setSnapshot("waiting");
}

export function subscribePembaruan(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPembaruan() {
  return snapshot;
}

// Penjaga: halaman ini dimuat ulang paling banyak sekali.
function muatUlangSekali() {
  if (reloaded) return;
  reloaded = true;
  window.location.reload();
}

// Worker yang ditunggu tergantikan versi lebih baru (redundant): lanjutkan ke
// worker yang sekarang menunggu, atau bila tidak ada, cukup muat ulang biasa.
function lanjutkanSetelahRedundan() {
  const baru = registrasi?.waiting;
  if (baru && baru !== waitingWorker && baru.state !== "redundant") {
    aktifkanWorker(baru);
  } else {
    muatUlangSekali();
  }
}

function aktifkanWorker(worker) {
  if (!worker) {
    muatUlangSekali();
    return;
  }
  waitingWorker = worker;
  if (worker.state === "activated") {
    muatUlangSekali();
    return;
  }
  if (worker.state === "redundant") {
    lanjutkanSetelahRedundan();
    return;
  }
  if (!dipantau.has(worker)) {
    dipantau.add(worker);
    // Pantau worker langsung, bukan hanya controllerchange: halaman yang belum
    // dikendalikan SW (kunjungan pertama, Ctrl+Shift+R; sengaja tanpa clients.claim)
    // tidak pernah menerima controllerchange.
    worker.addEventListener("statechange", () => {
      if (!reloadRequested) return;
      if (worker.state === "activated") muatUlangSekali();
      else if (worker.state === "redundant") lanjutkanSetelahRedundan();
    });
  }
  worker.postMessage({ type: "SKIP_WAITING" });
}

// Dipanggil tombol "Muat ulang": minta SW baru aktif, lalu reload sekali saat
// worker itu "activated" atau saat controllerchange (mana yang lebih dulu).
// Bila SW baru sudah aktif (dari tab lain), reload langsung. Komponen banner
// memasang fallback bila reload tidak terjadi dalam beberapa detik.
export function terapkanPembaruan() {
  if (snapshot.status === "activated") {
    muatUlangSekali();
    return;
  }
  reloadRequested = true;
  aktifkanWorker(waitingWorker ?? registrasi?.waiting ?? null);
}

function pantauRegistrasi(registration) {
  registrasi = registration;
  // SW baru dianggap "pembaruan" hanya bila sudah ada versi aktif sebelumnya;
  // pemasangan pertama langsung aktif tanpa banner.
  const cekWaiting = () => {
    if (registration.waiting && registration.active) {
      setWaiting(registration.waiting);
    }
  };

  cekWaiting();

  registration.addEventListener("updatefound", () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener("statechange", () => {
      if (installing.state === "installed") cekWaiting();
    });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    registration
      .update()
      .then(cekWaiting)
      .catch(() => {
        // Offline atau server tidak terjangkau: coba lagi saat terlihat berikutnya.
      });
  });
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    if (reloadRequested) {
      // Reload hanya sekali dan hanya bila member menekan "Muat ulang".
      muatUlangSekali();
      return;
    }
    // SW baru diaktifkan dari tab/jendela lain: jangan reload diam-diam
    // (member mungkin sedang mengisi form); tawarkan lewat banner.
    if (snapshot.status !== "activated") setSnapshot("activated");
  });

  const daftar = () => {
    navigator.serviceWorker
      .register(SW_URL, { scope: "/" })
      .then(pantauRegistrasi)
      .catch((err) => {
        console.warn("Registrasi service worker gagal:", err);
      });
  };

  if (document.readyState === "complete") daftar();
  else window.addEventListener("load", daftar, { once: true });
}
