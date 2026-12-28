# Rencana: Dokumentasi dan klasemen di kartu "Hasil event terakhir" (Beranda)

Tanggal: 2026-12-28 · Branch: `feat/beranda-hasil-event` · Status: **disetujui 2026-12-28 (semua default)**

## Latar

Kartu "Hasil event terakhir" di Beranda (`/`) menampilkan judul, tanggal, maksimal 4 skor pertandingan selesai, MOTM,
dan tombol "Lihat detail". Pemilik minta tambahan: (1) link dokumentasi event, (2) klasemen akhir antar tim. Beranda
hanya memakai endpoint yang sudah ada.

## Temuan kode

- `muatHasilTerakhir` (`frontend/src/BerandaPage.jsx:202-214`): `cariEvent({ status: "completed", limit: 1 })`, lalu
  `getEventPertandingan` untuk football (try/catch). `non_football` -> `pertandingan: null`.
- `KartuHasilTerakhir` (`BerandaPage.jsx:672-710`) hanya dirender di `BerandaMember`; dashboard staf (`BerandaAdmin`)
  tidak menampilkannya. Galat per kartu lewat `useMuat`/`Kartu` (`:115-139`, `:222-246`).
- Dokumentasi: `GET /api/events/:id/dokumentasi` (`dokumentasiService.ambilDokumentasi`), item
  `{ id, url, judul|null, jenis: foto|video|lainnya, urutan, createdAt }` (+ `dibuatOleh` hanya untuk
  `lihatDataPesertaInternal`). Server hanya menyimpan URL `https://` (`validasiUrl`). Frontend: `getEventDokumentasi`
  (`api.js:1159`); `EventDocsPage.jsx` punya `parseHttpsUrl` dan `DokumentasiLink` (belum diekspor).
- Klasemen sudah dihitung server (`hitungKlasemen`, `pertandinganService.js:289-333`) dan ikut di respons
  `GET /api/events/:id/pertandingan` sebagai `klasemen` (`:805`), baris
  `{ peringkat, teamNumber, teamColor, main, menang, seri, kalah, golDicetak, golKebobolan, selisihGol, poin }`, tanpa
  data pribadi. `KlasemenPanel.jsx` (10 kolom) terlalu lebar untuk kartu HP.
- Tes statis Beranda (`backend/tests/frontendDrawingBeranda.test.js:350-487`) mengunci daftar impor, `IZIN` loader
  member, pola endpoint, dan kolom terlarang; wajib diperbarui.

## Keputusan desain

- **D1.** Klasemen dari respons server; tanpa perubahan backend, migrasi, atau route baru.
- **D2.** Komponen `KlasemenRingkas` di `BerandaPage.jsx`: kolom `#`, Tim, M, S, K, SG (dengan +), Poin; `data-table` di
  dalam `table-wrapper`. `KlasemenPanel` tidak diubah.
- **D3.** Warna tim tetap teks ("Tim 2 (Kuning)"), tanpa request warna tambahan.
- **D4.** Dokumentasi maksimal 3 link (badge jenis, judul atau hostname, hostname), lalu "Dan N link lain" ke `/events/:id`.
  Pakai ulang `DokumentasiLink`/`parseHttpsUrl` (diekspor dari `EventDocsPage.jsx`); `target="_blank"`,
  `rel="noopener noreferrer"`; `dibuatOleh` tidak dirender.
- **D5.** `muatHasilTerakhir` memuat pertandingan (football) dan dokumentasi (semua jenis) dengan `Promise.allSettled`;
  galat per bagian ("Dokumentasi gagal dimuat." / "Skor gagal dimuat."), bagian lain tetap tampil. +1 request paralel.
- **D6.** Kosong: tanpa dokumentasi -> bagian disembunyikan; tanpa pertandingan selesai -> skor dan klasemen disembunyikan;
  klasemen hanya bila >= 2 baris dan ada pertandingan selesai; `non_football` tanpa skor/klasemen/MOTM, dokumentasi tetap.
- **D7.** Warna hanya token CSS (kelas baru `.beranda-klasemen`, `.beranda-dokumentasi`), tanpa hex di JSX.

## Pertanyaan terbuka (default disetujui)

1. Kartu di dashboard staf: tidak (tugas lanjutan bila diminta).
2. Event yang dipilih: tetap `completed`.
3. Titik warna jersey: tidak, cukup teks.
4. Jumlah link dokumentasi di kartu: 3.
5. Kolom klasemen: `#`, Tim, M, S, K, SG, Poin.

## Tugas

- **T1 (web-dev)** Loader `allSettled` + ekspor `DokumentasiLink` dan label jenis dari `EventDocsPage.jsx` (tanpa ubah perilaku).
- **T2 (web-dev)** `KlasemenRingkas` + CSS; tidak melebarkan halaman di 360px; urutan sama dengan halaman detail.
- **T3 (web-dev)** Dokumentasi di kartu (D4), football dan non_football.
- **T4 (penguji)** Perbarui `frontendDrawingBeranda.test.js` (impor, `IZIN`, pola GET `/events/${eventId}/dokumentasi`,
  `dibuatOleh` terlarang); tes baru `frontendBerandaHasilEvent.test.js` (membaca `.klasemen` tanpa hitung lokal,
  `DokumentasiLink`, `Promise.allSettled`, tanpa hex, kasus kosong). Build disalin, satu bundle `index-*`.
- **T5 (reviewer)** Privasi, keamanan link, token warna, kasus kosong; lint, build, `npm test`.

## Risiko

- Tanpa migrasi atau perubahan backend.
- Link eksternal: server hanya https, klien cek ulang, `noopener noreferrer`, hostname terlihat.
- `dibuatOleh` bisa ada di respons untuk staf; kartu tidak merendernya (dikunci tes).
- Ekspor dari `EventDocsPage.jsx` menyentuh halaman detail/dokumentasi; ekspor saja.
- `backend/public/` di-build ulang dan disalin (pelajaran 2026-12-18).

## Tambahan (disetujui 2026-12-28, dari saran reviewer)

- **D8.** Keterangan kecil (`form-hint`) di bawah tabel klasemen ringkas: "M menang, S seri, K kalah, SG selisih gol".
- **D9.** Galat sebagian (skor atau dokumentasi gagal dimuat) mendapat tombol "Coba lagi" yang memuat ulang kartu
  (`sumber.cobaLagi` dari `useMuat`).
- **T6 (web-dev)** D8 dan D9 di `BerandaPage.jsx` (token CSS saja). **T7 (penguji)** tes untuk D8/D9; status tiruan
  `"dijadwalkan"` diganti `"terjadwal"`. **T8 (reviewer)** review tambahan.

## Hasil

Status 2026-12-28: T1-T5 selesai; uji visual di HP (~360px) tertunda.

- **web-dev (T1-T3):** `BerandaPage.jsx` (loader `allSettled`, `KlasemenRingkas`, `DokumentasiRingkas`),
  `EventDocsPage.jsx` (ekspor `DokumentasiLink`, komponen baru `BadgeJenisDokumentasi` menggantikan ekspor `JENIS_LABEL`
  karena aturan eslint `react-refresh/only-export-components`), `App.css`. Kolom M = Menang, sama dengan `KlasemenPanel`.
- **penguji (T4):** `frontendBerandaHasilEvent.test.js` baru (57 tes, loader dan syarat tampil dijalankan dari sumber),
  4 tes `frontendDrawingBeranda.test.js` diperketat (`IZIN`, pola GET dokumentasi, `dibuatOleh` terlarang). 22 mutasi
  tertangkap semua.
- **reviewer (T5):** tidak ada bug, masalah keamanan, atau kebocoran privasi. Saran: tombol "Coba lagi" untuk galat
  sebagian, keterangan "M menang, S seri, K kalah, SG selisih gol" di bawah tabel, tes memakai status tiruan
  `"dijadwalkan"` (server `"terjadwal"`), sebagian regex tes bergantung format kode.
- **Cek akhir:** lint bersih, build tanpa warning CSS (bundle `index-D1jeO4lo.js` / `index-COdkHTOw.css`, satu `<html`),
  `npx vitest run --maxWorkers=4 --minWorkers=1`: 83 file, 8134 tes lulus.

Tambahan T6-T8 (2026-12-28, branch `feat/beranda-hasil-event-2`):

- **web-dev (T6):** D8 keterangan di `KlasemenRingkas`; D9 komponen `GalatSebagian` dengan tombol "Coba lagi"
  (`sumber.cobaLagi`); bila skor dan dokumentasi sama-sama gagal hanya satu tombol, di bagian dokumentasi. CSS
  `.beranda-galat-sebagian` (tata letak saja).
- **penguji (T7):** `frontendBerandaHasilEvent.test.js` jadi 79 tes; potongan JSX dirender lewat `esbuild.transformSync`
  dan `h()` tiruan. 25 mutasi tertangkap.
- **reviewer (T8):** tidak ada bug. Saran: `role="status"` pada galat sebagian; `esbuild` bukan dependensi langsung
  backend (datang lewat vitest -> vite; berisiko saat upgrade ke vite 8), pertimbangkan devDependency; sebagian asersi
  string tes bisa dilonggarkan.
- **Cek akhir:** lint bersih, build (bundle `index-C1lTdGd7.js` / `index-DiwRqoqX.css`, satu `<html`),
  `npx vitest run --maxWorkers=4 --minWorkers=1`: 83 file, 8156 tes lulus.
