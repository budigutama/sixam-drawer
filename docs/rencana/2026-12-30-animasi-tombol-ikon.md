# Rencana: animasi tombol dan ikon (UI animation)

Tanggal: 2026-12-30
Status: **disetujui 2026-12-30 (semua default; PR 1 = T1-T4, T6, T7; PR 2 = T5)**
Permintaan pemilik: "ubah semua tombol dan icon yang relevan menjadi ui animation".

## Ringkasan

Menambah animasi halus memakai CSS murni (transition, @keyframes, hanya `transform`/`opacity`) di satu file baru
`frontend/src/animasi.css`, dengan token durasi/easing di `index.css`. Tidak ada dependency baru dan tidak ada perubahan
backend, skema, atau API. Semua animasi mati atau sangat minimal saat `prefers-reduced-motion: reduce`.

## Kondisi sekarang (singkat)

- Sudah ada transisi warna di tombol (`App.css:60-64`), kartu yang terangkat saat hover (`.event-card`/`.player-card`
  `App.css:846-862`, `.pot-card` `:653-660`), chevron berputar (`.section-lipat-chevron` `App.css:5409-5421`,
  `.pot-chevron` `:4226-4238`), backdrop sidebar fade (`:397-410`), dan animasi drawing (`:4341-4381`, `:5303-5313`).
- Blok reduced-motion tersebar di 5 tempat (`App.css:572`, `:2902`, `:3502`, `:4422`, `:5346`), dan masing-masing
  hanya menyebut selektor tertentu. Belum ada token durasi/easing; durasi ditulis langsung (0.15s/0.2s).
- Belum ada indikator loading visual: tombol hanya mengganti teks ("Menyimpan...", "Memproses...").

## 1. Inventaris

### A. Ikon aksi kartu/tabel (`frontend/src/ikonAksi.jsx`, kelas `.tombol-ikon.ikon-aksi` `App.css:3770`, `.ikon-bahaya` `:3780`)
- Kartu event `EventManagementPage.jsx`: detail 1424/1620, keuangan 1435/1631, ubahStatus 1448, pensil 1500,
  peserta 1513, tim 1528, pertandingan 1539, dokumentasi 1549, gembokBuka 1561, kunci 1573, kehadiran 1585,
  selesai 1597, sampah 1608.
- Tabel pemain `PlayerManagementPage.jsx`: pensil 439, tambahOrang 449, sampah 459.
- Kelola User `UserManagementPage.jsx`: verifikasi 819/830, tolak 841, blokir/centang 855, kunci 866,
  tautanPutus 879, tautan 890.

### B. Tombol primer/sekunder/bahaya/teks (`App.css:40-157`)
- `.tombol-utama`/`.primary-action`, `.tombol-sekunder`, `.tombol-bahaya`, `.tombol-teks`, `.tombol-ikon`,
  `:where(button)`, tautan-tombol `.detail-admin-actions .event-actions a`, `.beranda-aksi a`, `.beranda-pintasan a`.
- Lainnya: `.tombol-kecil` (`:4994`), `.tombol-tautan-wa` (`:4762`), `.logout-button` (`:495`).

### C. Navigasi
- Navigasi bawah `NavigasiBawah.jsx:75-90`; CSS `.nav-bawah-tab` `App.css:2151-2203`, `.nav-bawah-ikon` `:2181-2197`.
- Sidebar `App.jsx` (NavLink `navClass`, sekitar 500-540), `.sidebar-link` `App.css:440-469`;
  hamburger `.sidebar-toggle` `App.jsx:566-576`, `App.css:525-547`.

### D. Toggle tema
- `PilihTema.jsx:9-37` (segmen radio, `App.css:300-331`) dan `TombolTema` `PilihTema.jsx:40-57`
  (`.tombol-tema-ikon` `App.css:346`).

### E. Collapse/expand
- `SectionLipat.jsx:28-47` (`.section-lipat-chevron`, isi `hidden`), pot di drawing tim (`.pot-chevron`).

### F. Loading/sukses
- Teks loading di tombol, antara lain: `AttendancePanel.jsx:278,325`, `ChangePasswordForm.jsx:95`,
  `DaftarPage.jsx:258,366`, `EventDetailPage.jsx:670,681`, `EventManagementPage.jsx:555,564`,
  `EventMatchesPage.jsx:310,403,514,757`, `EventTeamsPage.jsx:375,1051`, `PembaruanAplikasi.jsx:43`.
- Banner "Versi baru tersedia" `PembaruanAplikasi.jsx:34`, `App.css:2039-2083`.

### G. Dialog
- `.modal-overlay`/`.modal` `App.css:897-944`, dipakai di `AttendancePanel.jsx:141,295`,
  `EventTeamsPage.jsx:1422`, `MerchandisePage.jsx:248,791`, `PlayerManagementPage.jsx:481,538`,
  `UserManagementPage.jsx:921,968,1009`. (`.acak-overlay` drawing sudah punya animasi sendiri dan tidak diubah.)
- Dialog sebaris `.dialog-ubah-status` di kartu event (`App.css:3807`).

## 2. Usulan animasi

### Token (di blok `:root` bersama `index.css:21-37`, BUKAN di blok tema)
`--durasi-instan: 80ms; --durasi-cepat: 150ms; --durasi-sedang: 220ms; --durasi-lambat: 320ms;`
`--easing-standar: cubic-bezier(0.2, 0, 0, 1); --easing-keluar: cubic-bezier(0.3, 0, 0.8, 0.15);`
`--easing-pantul: cubic-bezier(0.34, 1.56, 0.64, 1);`
Catatan: tes `frontendTemaTampilan.test.js:478` membandingkan token antar blok tema; token di `:root` bersama tidak
ikut dibandingkan.

### Per kelompok (semua di `animasi.css`, diimpor di `App.jsx` setelah `App.css`)
| Kelompok | Animasi |
| --- | --- |
| B. Tombol | Tekan: `:active:not(:disabled)` `scale(0.96)` `--durasi-instan`. Hover (hanya `@media (hover: hover)`, agar tidak "nyangkut" di Android): tombol utama/bahaya `translateY(-1px)`. `transition` menggabungkan daftar warna lama + `transform`. Disabled: tanpa gerak. |
| A. Ikon aksi | Tombol: tekan `scale(0.92)`. Ikon (hover pada perangkat hover, dan sekali saat `:active`): sampah bergoyang (rotate ±8deg, 2 ayunan, tutup ikut terangkat); gembokBuka/kunci membuka: belenggu `translateY(-2px)`; pensil miring (rotate -12deg); ubahStatus berputar 180deg; detail berkedip (mata `scaleY` 1 ke 0.2 ke 1); keuangan koin melompat; selesai bendera berkibar (skewY kecil); centang/kehadiran/verifikasi `scale` pop 1 ke 1.15 ke 1 (opsi "menggambar" lihat pertanyaan 5); peserta/tim/pertandingan/dokumentasi naik 2px (bola berputar 90deg). Sekali jalan, 300-450ms, tanpa ulang. |
| C. Navigasi bawah | Saat tab menjadi `.aktif`: pil kuning `scaleX(0.6 ke 1)` + opacity, ikon memantul sekali `translateY(0, -3px, 0)` dengan `--easing-pantul`. Tekan: `scale(0.94)`. |
| C. Sidebar | Tautan hover `translateX(2px)`; hamburger tekan `scale(0.92)`. Transisi buka sidebar yang sudah ada tetap. |
| D. Tema | `TombolTema`: ikon berputar + fade saat berganti (`key={pilihan}` pada span ikon agar animasi diputar ulang). Segmen terpilih: pop `scale(0.96 ke 1)`. |
| E. Collapse | Chevron: ganti durasi/easing ke token. Saat dibuka: `.section-lipat-isi:not([hidden])` fade + `translateY(-4px ke 0)` sekali. Tinggi tidak dianimasikan (isi memakai atribut `hidden`). |
| F. Loading | Kelas `.sedang-memuat` + `aria-busy="true"` pada tombol yang sedang memproses: spinner kecil `::before` (border bulat, `rotate` 360deg, `linear infinite`, 0.8s). Teks "Menyimpan..." tetap ada (pembaca layar dan reduced-motion). |
| F. Banner pembaruan | Masuk dari bawah: `translate(-50%, 16px) ke translate(-50%, 0)` + opacity; keyframes WAJIB memuat `translateX(-50%)` (`App.css:2043`). |
| G. Dialog | `.modal-overlay` fade `--durasi-cepat`; `.modal` `opacity 0 ke 1` + `scale(0.96 ke 1)` `--durasi-sedang`. Hanya animasi masuk (dialog dilepas dari DOM saat ditutup; animasi keluar butuh JS, tidak termasuk). `.dialog-ubah-status`: fade + `translateY(-4px)`. |

## 3. Aksesibilitas (wajib)
- Satu blok global di akhir `animasi.css`:
  `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important;
  animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }`
  plus pengecualian spinner: tidak berputar, tampil statis (teks loading tetap memberi tahu). Blok lama di
  `App.css` dibiarkan (tidak bertentangan).
- Animasi hanya saat hover/tekan/perubahan status, bukan saat fokus; cincin `:focus-visible` (`App.css:199`) tidak
  diubah, dan `transform` tidak memotong `outline`.
- Tidak ada `infinite` kecuali spinner `.sedang-memuat`.
- Ikon tetap `aria-hidden`; nama aksi tetap di `aria-label`/`title`.

## 4. Performa (HP Android/PWA)
- Hanya `transform` dan `opacity`; tanpa `transition: all`; tidak menganimasikan width/height/top/left/margin/
  box-shadow/filter.
- Bagian SVG memakai `transform-box: fill-box; transform-origin: center` (atau titik engsel khusus untuk tutup sampah/belenggu).
- `will-change` tidak dipasang permanen; animasi pendek dan sekali jalan.
- CSS ikut bundle Vite `/assets/index-*.css` (sudah di-precache); tidak ada aset baru.

## 5. Tugas

| # | Agen | Tujuan | File | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | web-dev | Token durasi/easing + kerangka `animasi.css` (blok reduced-motion global, tombol tekan/hover B) | `frontend/src/index.css`, `frontend/src/animasi.css` (baru), `frontend/src/App.jsx` (import) | lint + build; cek manual tombol di dua tema |
| T2 | web-dev | Ikon aksi: kelas `ikon-${nama}` di `<svg>` dan kelas bagian (mis. `ikon-tutup`, `ikon-belenggu`, `ikon-bola`) di path yang digerakkan; keyframes per ikon | `frontend/src/ikonAksi.jsx`, `animasi.css` | build; cek kartu event, Pemain, Kelola User |
| T3 | web-dev | Navigasi bawah, sidebar, toggle tema (`key={pilihan}` di ikon `TombolTema`) | `animasi.css`, `frontend/src/PilihTema.jsx` | cek manual di HP/devtools 360px |
| T4 | web-dev | Collapse (chevron token + fade isi), dialog/modal, `.dialog-ubah-status`, banner pembaruan | `animasi.css` | cek detail event, modal kehadiran, banner (simulasi) |
| T5 | web-dev | Spinner loading: kelas `.sedang-memuat` + `aria-busy` di tombol loading (daftar F); teks tidak diubah | `animasi.css`, file JSX di inventaris F | build; tes statis T6 |
| T6 | penguji | Tes statis baru `backend/tests/frontendAnimasi.test.js` (rincian di bawah); jalankan `npm test`, lint, build + salin ke `backend/public/` | `backend/tests/frontendAnimasi.test.js` | `cd backend && npm test` |
| T7 | reviewer | Review: hanya transform/opacity, reduced-motion efektif, fokus keyboard, tanpa hex baru, `backend/public/` hasil build bersih (pelajaran 2026-12-18) | - | checklist |

Isi tes T6:
1. `index.css`: blok `:root` pertama (bentuk/jarak) mendefinisikan `--durasi-cepat`, `--durasi-sedang`, `--durasi-lambat`,
   `--easing-standar`, `--easing-pantul`; token itu tidak muncul di blok tema.
2. `animasi.css`: ada `@media (prefers-reduced-motion: reduce)` yang menyetel `animation-duration` dan
   `transition-duration`.
3. `animasi.css`: setiap deklarasi `transition`/`animation` memakai `var(--durasi-` (tanpa detik/milidetik literal)
   dan properti transisi hanya `transform`/`opacity`/warna lama; tidak ada `transition: all`.
4. `animasi.css`: kata `infinite` hanya di aturan `.sedang-memuat`.
5. `animasi.css`: tanpa warna hex (warna hanya `var(--warna-...)`).
6. `ikonAksi.jsx`: `IkonAksi` merender `className` berisi `ikon-${nama}`.
7. Build `backend/public/assets/index-*.css` memuat `prefers-reduced-motion` dan salah satu keyframes baru
   (mis. `ikon-goyang`).
8. Tes hex-di-JSX yang sudah ada (`frontendTemaTampilan.test.js` sekitar baris 614) tetap lulus.

## Risiko
- Skema Prisma/data/API/keamanan: tidak ada.
- Deploy: hanya bundle frontend; wajib build ulang dan salin `frontend/dist/*` ke `backend/public/` (hapus bundle
  `index-*` lama). `vercel.json`/`render.yaml` tidak disentuh. Pengguna PWA mendapat banner "Versi baru tersedia".
- Kaskade CSS: `animasi.css` menimpa `transition` tombol lama, jadi daftar warna lama harus ditulis ulang agar
  transisi warna tidak hilang.
- `transform` saat hover pada tombol membuat stacking context baru; periksa dropdown/tooltip di dekat kartu.
- Banner pembaruan: keyframes tanpa `translateX(-50%)` akan menggeser banner.
- T5 menyentuh banyak file JSX (sekitar 10 file); bisa dipecah per halaman bila PR terlalu besar.

## Pertanyaan untuk pemilik (default yang direkomendasikan dalam kurung)
1. Tingkat animasi: halus atau mencolok? (**halus**: 150-320ms, gerak 1-3px, scale 0.92-1.15)
2. Termasuk animasi masuk halaman/kartu (stagger saat daftar event/pemain muncul)? (**tidak** untuk tahap ini;
   cukup animasi drawing yang sudah ada)
3. Ikon animasi berbasis file (Lottie) atau CSS? (**CSS**: tanpa dependency, ringan, ikut tema dan warna token)
4. Cakupan: semua halaman sekaligus, atau kartu event + navigasi dulu? (**bertahap**: PR 1 = T1-T4 + T6/T7
   (tombol, ikon, navigasi, tema, collapse, dialog, banner); PR 2 = T5 spinner loading)
5. Centang "menggambar" (stroke-dashoffset, bukan transform/opacity, tapi hanya repaint SVG 20px): boleh?
   (**tidak**; pakai scale-pop agar aturan transform/opacity konsisten)
6. Hover hanya di perangkat ber-mouse (`hover: hover`), sedangkan di HP cukup efek tekan? (**ya**)

## Hasil (PR 1: T1-T4, T6, T7)
- Selesai 2026-12-30. Suite backend 8831 tes lulus, lint bersih, build sama dengan `backend/public/`.
- Penyimpangan: token `--durasi-ikon` (420ms) ditambah; `--easing-keluar` tidak dibuat; ikon di layar sentuh diputar lewat
  kelas `ikon-berjalan` (`frontend/src/animasiIkon.js`), bukan `:active`; `.sidebar-link` tidak bergeser saat hover (bergetar).
- Klik di tepi tombol yang mengecil: area klik dikembalikan dengan `::before` transparan. Setiap `transform: none` baru pada
  tombol tekan/hover wajib disertai `::before { content: none; }`, kalau tidak lapisan itu menutupi layar (dikunci tes).
  `.pot-bar button` dan `.pendaftaran-aksi button` tidak bergerak karena `overflow: hidden`.
- Belum dicek: halaman setelah login, dua tema, dan HP Android asli.
- Berikutnya: PR 2 = T5 (spinner loading).

## Hasil (PR 2: T5)
- Selesai 2026-12-31. 63 tombol memakai `propMemuat(aktif, kelas)` (`frontend/src/sedangMemuat.js`): kelas `sedang-memuat` +
  `aria-busy`; spinner `::after` di `animasi.css`, satu-satunya `infinite`. Suite backend 9045 tes lulus, lint bersih.
- Tombol yang berbagi satu state loading memakai penanda kecil (`keDrawing`, `menutup`, `massal`, `aksi`, `potDariAcak`).
- Ikut diperbaiki: modal Buat Akun tidak bisa ditutup atau diganti selama menyimpan.
- Belum punya spinner: tombol ikon, tombol per baris, dan beberapa tombol simpan tanpa teks loading (state bersama).
- Belum dicek: halaman setelah login, tema gelap, dan HP Android asli.
