/* eslint-env serviceworker */
/*
 * SW PEMBERSIH untuk rollback. TIDAK ikut build dan TIDAK diimpor aplikasi.
 *
 * Pakai hanya bila service worker bermasalah (mis. member terjebak di versi lama)
 * dan kode PWA di-revert. Karena browser tetap memeriksa `/sw.js` yang lama
 * terdaftar, revert saja tidak cukup: `/sw.js` harus tetap tersaji dengan isi ini.
 *
 * Langkah:
 * 1. Revert kode PWA seperti biasa.
 * 2. Salin file ini menjadi `backend/public/sw.js` (harus di root, nama `sw.js`),
 *    lalu deploy. Jangan sertakan registrasi baru di aplikasi.
 * 3. Saat browser memeriksa pembaruan (navigasi berikutnya), SW ini terpasang,
 *    langsung aktif, menghapus semua cache `sixam-*`, melepas registrasinya, lalu
 *    memuat ulang jendela yang dikendalikannya agar lepas dari SW.
 * 4. Biarkan tersaji beberapa minggu, baru hapus `sw.js` dari `backend/public/`.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("sixam-"))
          .map((key) => caches.delete(key)),
      );
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: "window" });
      windows.forEach((client) => {
        if ("navigate" in client) client.navigate(client.url);
      });
    })(),
  );
});
