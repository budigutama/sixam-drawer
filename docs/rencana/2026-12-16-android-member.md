# Rencana: Aplikasi Android untuk member lewat PWA (join event, PO, leaderboard, detail event)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-16 |
| Perencana | perencana (agen); disimpan sesi utama |
| Rujukan | Permintaan pemilik (verbatim): "kita mulai pekerjaan selanjutnya, yaitu membuat android apps untuk member, fitur utama join event, ikut PO, view leader board, dan lihat detail event". BRD lingkup no. 6 ("aplikasi mobile menyusul"), asumsi no. 4 ("mobile memakai API yang sama"). Peta fitur 2.3, 2.5, 3.1.8, 5.2 |
| Keputusan | **Pendekatan A: PWA dari web React yang ada** (manifest + service worker, "Instal aplikasi" / "Tambahkan ke layar utama"). Diputuskan pemilik 2026-12-16 ("oke, coba opsi A") |
| Status persetujuan | **disetujui pemilik 2026-12-16: pendekatan A dan semua default Q1-Q12 ("approve")** |
| Branch | usulan `feat/android-pwa` dari `main` (Q11) |
| Migrasi | **Tidak ada.** Tidak ada tabel, kolom, atau route baru |

## Tujuan

1. Member bisa memasang "aplikasi" Six A.M. Fun Football dari Chrome Android: ikon di layar utama yang terbuka layar penuh (standalone), tanpa bilah alamat.
2. Layar member utama nyaman di HP (lebar 360 px): login (wajib ganti password, pesan 429), daftar dan detail event + join/batal, leaderboard, katalog PO + pesan + pesanan saya, profil dan logout.
3. Tanpa koneksi, aplikasi menampilkan "Tidak ada koneksi internet" dan **tidak pernah menampilkan data lama**. Respons `/api` tidak disimpan di perangkat.
4. Saat ada versi baru, aplikasi menawarkan "Versi baru tersedia - Muat ulang", tanpa memuat ulang diam-diam saat member mengisi form.
5. Tidak ada perubahan backend, skema, `vercel.json`, atau `render.yaml`. Tidak ada biaya atau alat baru di laptop (tanpa JDK/Android SDK).

Di luar lingkup: layar admin khusus HP (admin tetap memakai tampilan web di PWA), drawing, input pertandingan, kehadiran, kelola PO, push notification, data offline, Play Store/TWA (jalur lanjutan), dukungan iOS penuh (hanya catatan).

## Latar: pendekatan lain (ringkas)

| Opsi | Mengapa tidak dipilih sekarang | Kapan dipertimbangkan |
| --- | --- | --- |
| A + TWA | Membungkus PWA yang sama ke Play Store. Butuh akun Google Play Developer USD 25, verifikasi identitas, uji tertutup (sekitar 12 penguji selama 14 hari untuk akun pribadi baru), kebijakan privasi, Data safety, keystore di luar repo, dan `/.well-known/assetlinks.json` (kemungkinan butuh route backend kecil karena `express.static` mengabaikan path ber-titik) | **Jalur lanjutan utama** bila pemilik ingin ada di Play Store. Pekerjaan PWA tidak terbuang |
| B Capacitor | Butuh JDK 17+ dan Android Studio/SDK (beberapa GB; jaringan laptop tidak stabil); versi web dan APK bisa berbeda; Play bisa menolak aplikasi yang hanya WebView | Bila butuh API native |
| C React Native + Expo | Semua layar ditulis ulang; dua basis kode UI berisiko membuat aturan privasi tertinggal | Bila PWA terbukti tidak memadai |
| D Kotlin native | Biaya dan waktu terbesar | Tidak direncanakan |

## Kebutuhan dan batasan

| No | Kebutuhan / batasan |
| --- | --- |
| K1 | PWA hanya berjalan di HTTPS (atau `localhost`). Prod di Vercel sudah HTTPS. HP di LAN lewat `http://192.168.x.x` tidak bisa memasang SW |
| K2 | Service worker **tidak pernah menyimpan** respons `/api/*` maupun permintaan dengan `Authorization`. Data peserta, status bayar sendiri, dan `noHp` sendiri di `/api/me/profile` tidak boleh tertinggal di HP |
| K3 | Aturan akses dan privasi tetap di server; PWA memakai endpoint dan halaman yang sama dengan web |
| K4 | Frontend memanggil API hanya lewat `frontend/src/api.js` (registrasi SW bukan panggilan API) |
| K5 | `vercel.json`/`render.yaml` tidak diubah. Bila ternyata perlu, berhenti dan minta izin |
| K6 | Tanpa migrasi; `backend/server.js` dan `backend/services/*` tidak berubah |
| K7 | PO bergantung pada PR merchandise (`feat/preorder-merchandise`, `feat/preorder-merchandise-frontend`) yang belum di-merge |

## Temuan kode

| No | Temuan | Lokasi | Akibat |
| --- | --- | --- | --- |
| 1 | Semua layar member sudah ada (Login, ChangePassword, EventManagement, EventDetail, Leaderboard, Profile); PO di PR merchandise | `frontend/src/App.jsx` | Tidak ada layar baru; pekerjaan utama tampilan HP dan lapisan PWA |
| 2 | **Token dan user di `sessionStorage`** (`authToken`, `authUser`) | `frontend/src/api.js` 16-55 (dicek sesi utama) | Di PWA terpasang, hilang saat aplikasi ditutup paksa; member sering login ulang (T3, Q4) |
| 3 | 401 menghapus sesi dan ke `/login`; 403 `MUST_CHANGE_PASSWORD` ke `/change-password`; 429 membawa `retryAfter` | `api.js` 141-219; `App.jsx` 181-196 | Perilaku sesi di PWA sama dengan web |
| 4 | `apiFetch` tidak menangkap galat jaringan (`TypeError: Failed to fetch` naik ke halaman) | `api.js` 160 | T3 menerjemahkannya menjadi pesan Indonesia |
| 5 | Saat load, `GET /api/me` memvalidasi token; galat jaringan membiarkan sesi | `App.jsx` 168-179 | Cocok untuk sinyal putus-sambung |
| 6 | `API_URL` = `VITE_API_URL` atau `/api` relatif | `api.js` 4 | PWA satu origin: tanpa `VITE_API_URL`, tanpa CORS |
| 7 | `express.static(public)` lalu fallback SPA mengirim `index.html` untuk path non-API yang tidak ada | `backend/server.js` 85, 788-791 | File PWA cukup ada di `backend/public/`; bila hilang server membalas HTML 200 (registrasi SW gagal diam-diam), jadi diuji di T5 |
| 8 | `express.static` default `Cache-Control: public, max-age=0` + ETag | Express 5 | `sw.js` dan `index.html` selalu divalidasi ulang; tidak perlu header khusus atau ubah `vercel.json`/`render.yaml` |
| 9 | `vercel.json` mengarahkan semua path ke `backend/server.js` | `vercel.json` | File PWA tersaji lewat Express |
| 10 | `index.html`: `lang="en"`, ikon `/vite.svg` (tidak ada), tanpa `theme-color`/manifest/`apple-touch-icon` | `frontend/index.html` | Diperbaiki di T1 |
| 11 | Vite hanya `plugin-react`; `frontend/public/` disalin apa adanya; aset ber-hash di `dist/assets/` | `frontend/vite.config.js` | `sw.js` statis tidak berubah antar build (pembaruan tidak terdeteksi); lihat Desain 4 |
| 12 | Layout responsif: sidebar overlay di lebar 768 px atau kurang | `App.jsx`, `App.css` | Navigasi bawah dibangun di atasnya (T4) |
| 13 | Logo `Logo badge sixam.png`, `Logo sixam.png`, `logo-sixam1.png`, **ketiganya 1024x1024** (dicek sesi utama) | `frontend/public/` | Cukup untuk ikon 192/512/maskable (Q8) |
| 14 | Rate limit login: `ip` 20 gagal/15 menit; IPv6 /64; IP dari `x-vercel-forwarded-for` | `backend/services/loginRateLimitService.js` | CGNAT seluler: risiko rendah, dipantau, tidak diubah |
| 15 | Frontend tanpa kerangka tes | `frontend/package.json` | Logika SW dan sesi diuji lewat tes penyajian di backend, uji perangkat, review (Q10) |
| 16 | Prod disajikan Vercel dan Render (dua origin) | `vercel.json`, `render.yaml` | Tiap origin = instalasi PWA terpisah dengan sesi terpisah; perlu satu domain resmi (Q2) |

## Desain

### 1. Manifest dan ikon (T1)

- `frontend/public/manifest.webmanifest`: `name` "Six A.M. Fun Football", `short_name` "6AM FF" (Q1), `lang: "id"`, `start_url: "/events"`, `scope: "/"`, `display: "standalone"`, `orientation: "portrait"`, `theme_color`/`background_color` dari tema `App.css`, ikon 192 + 512 (`any`) + 512 `maskable`.
- `frontend/public/icons/`: `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon-180.png` (area aman maskable 80%).
- `frontend/index.html`: `lang="id"`, judul, `<link rel="manifest">`, `<meta name="theme-color">`, ikon PNG (buang `/vite.svg`), `apple-touch-icon`, `viewport-fit=cover`.

### 2. Service worker: strategi cache (T2)

| Permintaan | Strategi | Disimpan? |
| --- | --- | --- |
| `/api/*` (semua method) | Langsung ke network; SW tidak memanggil `respondWith` | **Tidak pernah** |
| Non-GET apa pun | Network | Tidak |
| Dengan header `Authorization` | Network | Tidak |
| Navigasi (HTML, rute SPA) | Network-first; gagal jaringan -> `offline.html` | `index.html` tidak disimpan |
| `/assets/*` (ber-hash) | Cache-first | Ya, cache ber-versi |
| Ikon, manifest, `offline.html`, logo | Precache saat `install` | Ya |
| Origin lain (foto PO di host luar, link dokumentasi) | Tidak disentuh SW | Tidak |

- Nama cache memakai ID build (`sixam-<buildId>`); saat `activate`, cache `sixam-*` lain dihapus.
- Logout tidak perlu membersihkan cache (hanya aset publik); diverifikasi di T5/T6.
- Rollback: siapkan (tidak dikirim) `sw.js` "pembersih" yang menghapus cache `sixam-*` lalu `self.registration.unregister()`.

### 3. Pembaruan versi (T2)

1. Registrasi di `frontend/src/pwa.js`, hanya di build produksi (`import.meta.env.PROD`) dan bila `"serviceWorker" in navigator`.
2. SW baru tidak `skipWaiting()` otomatis; menunggu `waiting`.
3. Saat `registration.waiting` ada (cek saat load, `updatefound`, dan `registration.update()` pada `visibilitychange`), tampilkan banner "Versi baru tersedia." dengan "Muat ulang" dan "Nanti".
4. "Muat ulang" -> `postMessage({ type: "SKIP_WAITING" })` -> `skipWaiting()` -> `controllerchange` -> `location.reload()` sekali (dengan penjaga).
5. "Nanti" menyembunyikan banner; versi baru aktif saat semua jendela ditutup.
6. Banner `PembaruanAplikasi.jsx`, `role="status"`, Bahasa Indonesia.

### 4. Build Vite (T2)

`sw.js` statis di `frontend/public/` sama isinya di setiap build, sehingga pembaruan tidak terdeteksi.

| Pilihan | Cara | Dependency baru |
| --- | --- | --- |
| **M (default): manual + plugin kecil di `vite.config.js`** | `frontend/src/sw/sw-template.js` tulis tangan; plugin inline (sekitar 30-50 baris) menulis `dist/sw.js` dengan `BUILD_ID` (hash bundle) dan daftar precache | Tidak ada |
| P: `vite-plugin-pwa` (Workbox) | `registerType: "prompt"`, `navigateFallbackDenylist: [/^\/api/]`, tanpa runtime cache `/api` | Ya (unduhan npm; jaringan laptop tidak stabil) |

Dampak: build menghasilkan `dist/sw.js`, manifest, ikon, `offline.html`; disalin ke `backend/public/` seperti biasa (T7), `sw.js` harus di root. `vercel.json`/`render.yaml`/`.gitignore` tidak berubah. Bila Vercel/Render menyajikan `sw.js` dengan cache panjang atau MIME salah, berhenti dan laporkan.

### 5. HTTPS dan domain

1. Instal dari **satu domain resmi** (Q2); domain Render bila aktif = instalasi terpisah.
2. Uji HP di URL Preview Vercel (HTTPS). Deployment Protection bisa menghalangi manifest/SW; pakai bypass oleh pemilik atau uji di prod hanya dengan akun pemilik (Q12).
3. Lokal: `npm run build` + `npm run preview` (localhost aman) dengan DevTools mode perangkat.

### 6. Tampilan HP (T4)

- **Navigasi bawah** untuk member di lebar 768 px atau kurang atau `display-mode: standalone`: Event (`/events`), Leaderboard (`/leaderboard`), PO (`/merchandise`, hanya bila route ada), Profil (`/profile`). Ikon + label, `aria-current="page"`, target sentuh minimal 44 px, `env(safe-area-inset-bottom)`. Logout di halaman Profil. Admin tetap memakai sidebar. Disembunyikan saat `mustChangePassword`.

| Layar | Penyesuaian |
| --- | --- |
| Login | Satu kolom, `autocomplete`, pesan 429 terlihat tanpa gulir |
| Ganti password | Satu kolom, tombol lebar penuh |
| Daftar event | Kartu satu kolom, panel filter bisa dilipat, tombol paging besar |
| Detail event | Tombol "Daftar"/"Batalkan" menempel di bawah bila pendaftaran dibuka; pilih posisi sebagai tombol; tabel bisa digulir horizontal; tambahkan join/batal bila belum ada (Q6) |
| Leaderboard | Peringkat, nama, poin; kolom lain disembunyikan di layar sempit |
| PO | Kartu satu kolom; kontrol ukuran/jumlah besar; pesanan saya sebagai kartu (setelah merge) |
| Profil | Data diri, poin, riwayat sebagai kartu; tombol Logout |

### 7. Offline (T2, T3)

1. Navigasi tanpa koneksi -> `offline.html` ("Tidak ada koneksi internet. Periksa koneksi lalu coba lagi." + "Coba lagi").
2. Koneksi putus saat aplikasi terbuka: `apiFetch` melempar `ApiError` (status 0, `code: "NETWORK"`) dengan pesan di atas; sesi **tidak** dihapus; tidak ada data cache.
3. Banner opsional "Anda sedang offline" (`navigator.onLine`).
4. Aksi tulis tidak diantrekan.

### 8. Penyimpanan token (T3)

- Opsi "Ingat saya di perangkat ini" di `LoginPage`: dicentang -> `localStorage`, tidak -> `sessionStorage` (Q4). Default tercentang di mode standalone, tidak di browser biasa.
- `getToken`/`getUser` membaca `sessionStorage` lalu `localStorage`; `setSession` menulis ke penyimpanan terpilih (penanda `authPersist`); `clearSession` (logout, 401) menghapus **keduanya**; `changeOwnPassword` menulis token baru ke penyimpanan yang sama; event `storage` disinkronkan.
- Risiko: XSS bisa membaca token, `localStorage` bertahan sampai 7 hari. Mitigasi: tanpa `dangerouslySetInnerHTML` (dicek reviewer), pencabutan lewat `tokenVersion`, admin bisa reset/nonaktifkan akun bila HP hilang, CSP sebagai tindak lanjut.

### 9. iOS (catatan)

Instal lewat Bagikan -> "Tambahkan ke Layar Utama"; penyimpanan terpisah dari Safari; Web Push hanya iOS 16.4+ untuk aplikasi terpasang. Uji iOS bukan syarat merge.

## Backend

Nol perubahan kode backend. Satu-satunya file backend baru: tes `backend/tests/pwaStatic.test.js` (T5).

## Tes

| Lapisan | Cara | Isi minimal |
| --- | --- | --- |
| Backend (supertest) | `backend/tests/pwaStatic.test.js` | `/sw.js` 200 JavaScript bukan HTML; `/manifest.webmanifest` 200 bukan HTML + isi wajib; ikon 200 `image/png`; `/offline.html` 200; `/api/tidak-ada` tetap 404 JSON; teks `sw.js` mengecualikan `/api` dan tidak `cache.put` untuk `/api`/`Authorization` |
| Regresi | `cd backend && npm test` | Semua lulus |
| Frontend | lint, build | Lulus; `BUILD_ID` berbeda antar build setelah perubahan kode |
| Desktop | `npm run preview` + DevTools/Lighthouse | Installable, SW aktif, Cache Storage tanpa `/api`, mode Offline -> `offline.html` |
| Android (pemilik) | checklist | (1) Instal, ikon, standalone. (2) Login dummy, wajib ganti password, 429. (3) Event: filter, paging, detail, join, penuh ditolak, batal. (4) Leaderboard. (5) PO (bila di-merge). (6) Logout; tombol Kembali tidak menampilkan data. (7) Tutup paksa lalu buka: sesi sesuai Q4. (8) Logout di perangkat lain -> 401 -> login. (9) Mode pesawat saat buka -> offline; saat terbuka -> pesan tanpa logout. (10) Cache Storage tanpa `/api`. (11) Deploy baru -> banner, "Muat ulang", "Nanti". (12) Navigasi bawah, safe area, 360 px, rotasi |

## Tugas

| # | Tugas | Agen | File | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Manifest, ikon, meta `index.html` (Desain 1) | web-dev | `frontend/public/manifest.webmanifest`, `frontend/public/icons/*`, `frontend/index.html` | lint, build, DevTools Manifest |
| T2 | SW + build + pembaruan (Desain 2-4, 7): `src/sw/sw-template.js`, plugin di `vite.config.js`, `public/offline.html`, `src/pwa.js`, `src/PembaruanAplikasi.jsx`, `main.jsx`, `App.jsx`; catatan SW pembersih | web-dev | file tersebut | lint, build, `npm run preview` + DevTools |
| T3 | Sesi "Ingat saya" + pesan galat jaringan + banner offline opsional (Desain 7-8) | web-dev | `src/api.js`, `src/LoginPage.jsx`, `src/App.jsx` | lint, build, uji manual |
| T4 | Tampilan HP + navigasi bawah + join/batal di detail (Desain 6) | web-dev | `App.jsx`, `App.css`, `ProfilePage.jsx`, mungkin `EventDetailPage.jsx`, `LeaderboardPage.jsx`, `EventManagementPage.jsx`, halaman PO | lint, build, DevTools 360x800 / 412x915 |
| T5 | Tes penyajian PWA + checklist Android | penguji | `backend/tests/pwaStatic.test.js` | `npm test` |
| T6 | Review | reviewer | baca saja | laporan |
| T7 | Perbaikan + build + salin ke `backend/public/` sekali di akhir (`sw.js` di root); ulang T5 | web-dev | `backend/public/` | `npm test`, lint, build |

Urutan: T1 -> T2 -> T3 dan T4 (berurutan bila bentrok di `App.jsx`) -> T5 -> T6 -> T7 -> uji Android pemilik -> PR. Tab PO dipasang setelah PR merchandise di-merge atau disembunyikan bila route belum ada (Q11).

Dokumentasi: dokumentator **dijeda**. Usulan pembaruan `CLAUDE.md` (peta fitur mobile PWA, perintah uji PWA, aturan "SW tidak meng-cache `/api`") diajukan ke pemilik.

## Kriteria selesai

1. Domain resmi bisa dipasang dari Chrome Android sebagai aplikasi standalone dengan nama, ikon, dan warna Six A.M.
2. Member bisa login, melihat dan join/batal event, leaderboard, PO (bila di-merge), profil, logout, dengan navigasi bawah di 360 px.
3. Sesi setelah aplikasi ditutup sesuai Q4; logout dan 401 menghapus semua sesi lokal.
4. Cache perangkat hanya aset publik; tanpa koneksi tampil pesan, bukan data lama.
5. Versi baru memunculkan banner dan berpindah versi tanpa reload paksa.
6. `npm test`, lint, build lulus; build disalin; checklist Android dijalankan.

## Syarat merge

1. Tidak ada migrasi atau perubahan backend selain tes; `vercel.json`/`render.yaml` tidak berubah.
2. Checklist Android di URL HTTPS dengan akun dummy di DB dev (Preview), atau oleh pemilik dengan akunnya di prod (Q12). Agen tidak terhubung ke DB prod.
3. Review T6 tanpa temuan wajib.
4. Rollback: revert kode **ditambah** SW pembersih bila SW bermasalah.
5. Render dicek. Agen tidak merge dan tidak push ke `main`.

## Risiko

1. SW salah membuat member terjebak di versi lama: `index.html` tidak di-cache, `BUILD_ID`, tanpa `skipWaiting` otomatis, SW pembersih, uji pembaruan.
2. Kebocoran data lewat cache: K2, tes T5, review T6.
3. Token di `localStorage`: risiko XSS dan HP bersama lebih lama (Desain 8).
4. Tanpa cache API, aplikasi tidak berguna tanpa koneksi (diterima).
5. PR merchandise belum di-merge: PO tertunda.
6. Dua origin (Vercel, Render): satu domain resmi (Q2).
7. Uji Preview: Deployment Protection dan DB Preview harus DB dev.
8. Rate limit CGNAT: rendah, dipantau.
9. Tidak di Play Store: perlu panduan instal (Q3); jalur TWA tersedia.
10. iOS berbeda; bukan syarat merge.
11. Cold start Vercel/Neon di seluler.
12. Plugin di `vite.config.js` bisa merusak build: lint/build/preview + tes T5.

## Pertanyaan untuk pemilik (default usulan)

Tanda **(utama)** = paling mengubah hasil.

| No | Pertanyaan | Default usulan |
| --- | --- | --- |
| Q1 | Nama aplikasi di layar HP | `name` "Six A.M. Fun Football", `short_name` "6AM FF" |
| Q2 **(utama)** | Domain resmi untuk instal (Vercel atau Render)? | Domain produksi Vercel; Render tidak dipromosikan |
| Q3 | Panduan instal bergambar untuk grup member? | Ya, satu halaman singkat setelah uji Android |
| Q4 **(utama)** | Tetap login setelah aplikasi ditutup ("Ingat saya", `localStorage` sampai 7 hari)? | Ya; tercentang di mode aplikasi terpasang, tidak di browser biasa |
| Q5 | Umur token tetap 7 hari tanpa refresh? | Ya |
| Q6 | Join/batal juga dari halaman detail event? | Ya, bila belum ada |
| Q7 | Navigasi bawah: Event, Leaderboard, PO, Profil; Players tidak di navigasi bawah; Logout di Profil? | Ya |
| Q8 | Ikon dari `frontend/public/Logo badge sixam.png` (1024x1024)? | Ya |
| Q9 **(utama, teknis)** | SW manual + plugin kecil di `vite.config.js`, atau `vite-plugin-pwa`? | Manual (M) |
| Q10 | Tambah Vitest frontend? | Tidak sekarang |
| Q11 | Mulai sekarang dari `main` atau setelah PR merchandise di-merge? | T1-T3 sekarang; PO di T4 setelah merge |
| Q12 | Siapa menguji di HP Android? Preview Vercel memakai DB dev dan bisa diakses tanpa Deployment Protection? | Pemilik, akun dummy di Preview ber-DB dev; bila tidak bisa, di prod dengan akun pemilik |

Jalur lanjutan (rencana terpisah): TWA ke Play Store, Web Push, CSP.

## Checklist progres

- [x] Pendekatan A (PWA) diputuskan pemilik (2026-12-16)
- [x] Jawaban Q1-Q12: semua default disetujui (2026-12-16)
- [ ] Branch `feat/android-pwa` dari `main`
- [ ] T1 manifest + ikon (web-dev)
- [ ] T2 service worker + build + prompt versi baru (web-dev)
- [ ] T3 sesi "Ingat saya" + pesan offline (web-dev)
- [ ] T4 tampilan HP + navigasi bawah (web-dev)
- [ ] T5 tes penyajian + checklist Android (penguji)
- [ ] T6 review (reviewer)
- [ ] T7 perbaikan + salin build (web-dev)
- [ ] Uji Android (pemilik)
- [ ] Usulan `CLAUDE.md` ke pemilik
- [ ] Commit + PR (agen tidak merge)

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-16 | Rencana dibuat; pendekatan A (PWA) sudah diputuskan pemilik, rincian Q1-Q12 menunggu | perencana; disimpan sesi utama |
| 2026-12-16 | Disetujui pemilik: semua default Q1-Q12 | sesi utama |
