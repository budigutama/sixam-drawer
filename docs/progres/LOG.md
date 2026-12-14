# Log progres

Entri terbaru di paling atas. Entri lama tidak dihapus; koreksi ditambahkan sebagai entri baru.

### 2026-12-14 — api-dev + penguji + web-dev + reviewer + sesi utama — Riwayat event (3.1.8) T1-T6 selesai di branch
- Rencana: rencana/2026-12-14-riwayat-event.md (tugas T1-T6; T7 dokumentasi berjalan)
- Koreksi pencatatan sebelumnya:
  1. Rencana ini **sudah disetujui pemilik 2026-12-14** ("yes approve", semua default Q1-Q12). Entri LOG di bawah ("menunggu persetujuan pemilik Q1-Q12") ditulis sebelum persetujuan; status di `rencana/README.md`, `README.md`, `PER-FITUR.md`, `FSD.md`, `BRD.md` dikoreksi.
  2. Perubahan `CLAUDE.md` modul 2 "Manajemen member" [sebagian] -> [ada] (working copy, oleh sesi utama) **sudah disetujui lewat Q12**. Catatan "apakah pemilik sudah menyetujuinya: belum diketahui" di entri bawah sudah tidak berlaku. Persetujuan Q12 juga mencakup 3.1.8 dan modul 3 -> [ada] setelah fitur selesai; belum diubah, diusulkan saat PR.
- Yang dikerjakan:
  1. **T1 (api-dev)**: `GET /api/events` menerima `q` (maks. 100, `judul`/`jenisKegiatan`), `pemain` (maks. 60, hanya `player.nama`), `dari`/`sampai` (`YYYY-MM-DD` WIB, `sampai` inklusif), `waktu` (`lalu`/`akan`), `urut` (`terbaru`/`terlama`, pemutus seri `id`). `buildEventListQuery` di `services/eventService.js`: semua syarat di `where.AND`, non-admin selalu `NOT draft`, `count` memakai `where` yang sama. `escapeLike` meng-escape `\`, `%`, `_` manual (scan binary Prisma 5.22: tidak ada `ESCAPE` pada `ILIKE` PostgreSQL). NUL ditolak. Tes baru `eventSearch.test.js` (80 tes); `eventServiceF3.test.js` dan `accessControl.test.js` disesuaikan ke bentuk `AND`; baris `ROUTES` `/api/events?q=x`.
  2. **T2 (penguji)**: `eventSearchGaps.test.js` (147 tes): parameter ganda/kurung, 15 probe kebocoran draft, wildcard literal end-to-end dengan evaluator Prisma palsu, `noHp`, tanggal, paging, uji acak 500 kombinasi. Bug ditemukan: tahun 0000/9999 lolos validasi tetapi menghasilkan ISO bukan 4 digit yang tidak bisa dikirim ke Prisma. Diperbaiki sesi utama: tahun dibatasi 1900-2999 (`TANGGAL_INVALID`), tes diperbarui.
  3. **T3 (web-dev)**: panel pencarian + paging 20/halaman di `EventManagementPage.jsx`, `cariEvent` di `api.js`, filter di URL (`useSearchParams`, parameter `hal`), `AbortController` untuk race condition, terjemahan 6 pesan galat.
  4. **T4 + T5 (web-dev)**: halaman `/events/:id` (`EventDetailPage.jsx`, `RingkasanPertandingan.jsx`), `getEventDetail` di `api.js`, tautan Detail di kartu event dan Profil Saya, "Ringkasan event" di halaman Tim/Pertandingan/Dokumentasi. Kolom bayar dan pot hanya admin; kehadiran hanya setelah konfirmasi; draft -> "Event tidak ditemukan"; `kembaliKe` hanya `/profile` atau `/events?...`.
  5. **T6 (reviewer)**: tanpa temuan wajib. Diperbaiki web-dev: dropdown tidak kembali diam-diam saat isian lain tidak valid (pesan menunjuk isian, `aria-invalid`), tanggal di daftar dan detail memakai WIB, `role` status/alert untuk pesan memuat/galat, `hal` di luar jangkauan dialihkan.
- File berubah (kode, belum di-commit): `backend/services/eventService.js`, `backend/tests/eventSearch.test.js` (baru), `backend/tests/eventSearchGaps.test.js` (baru), `backend/tests/eventServiceF3.test.js`, `backend/tests/accessControl.test.js`, `frontend/src/EventManagementPage.jsx`, `frontend/src/EventDetailPage.jsx` (baru), `frontend/src/RingkasanPertandingan.jsx` (baru), `frontend/src/api.js`, `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/ProfilePage.jsx`, `frontend/src/EventTeamsPage.jsx`, `frontend/src/EventMatchesPage.jsx`, `frontend/src/EventDocsPage.jsx`, `backend/public/` (`index-nhNzDZIJ.js`, `index-BdK1IFc0.css` menggantikan `index-CN0swy0U.js`, `index-BoWPtpqv.css`). `CLAUDE.md` (modul 2 [ada], sesi utama). Tidak ada migrasi, tidak ada route baru.
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/2026-12-14-riwayat-event.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/FSD.md` (v0.11.18), `docs/BRD.md` (v0.7.9)
- Tes / lint / build: lulus. Backend 40 file, 3540 tes lulus; satu tes lama `loginRateLimit` sempat flaky (5091 ms > batas 5000 ms) di satu run, lulus di run lain. Frontend lint dan build lulus. Angka dari sesi utama; tidak dijalankan dokumentator.
- Status: sebagian (T1-T6 selesai di branch; belum commit, belum PR, belum merge). 3.1.8 tetap "dalam pengerjaan" / [sebagian] sampai merge.
- Tindak lanjut:
  1. Verifikasi `escapeLike` (`%`, `_`, `\`) di DB dev: **syarat merge**; Neon `dev` masih P1001. Pertimbangkan mengunci versi Prisma (kini `^5.22.0`).
  2. Uji browser admin dan member (desktop dan layar sempit).
  3. Kandidat tugas terpisah: `GET /api/events/:id` mengirim `skillPot`, `tglBergabung`, `isActive` pemain lain ke member (masalah lama, tidak ditampilkan halaman).
  4. `formatDateTime` di halaman lain masih zona browser; `waktu`/`urut` tidak di-trim (konsisten dengan `status`/`jenis`).
  5. Saat PR: sesi utama mengubah `CLAUDE.md` 3.1.8 dan modul 3 -> [ada] (disetujui lewat Q12), lalu commit + PR; manusia yang merge.
  6. Pantau tes `loginRateLimit` yang flaky (batas waktu 5000 ms).

### 2026-12-14 — perencana + sesi utama + dokumentator — Rencana riwayat event (3.1.8): pencarian, paginasi, halaman detail
- Koreksi 2026-12-14 (ditambahkan kemudian): rencana sudah disetujui pemilik 2026-12-14 (semua default Q1-Q12), dan perubahan `CLAUDE.md` modul 2 -> [ada] sudah disetujui lewat Q12. Lihat entri di atas.
- Rencana: rencana/2026-12-14-riwayat-event.md (baru; status **usulan, menunggu persetujuan pemilik Q1-Q12**; isi rencana tidak diubah dokumentator)
- Yang dikerjakan:
  1. Perencana menyusun rencana sisa 3.1.8 (dan FR-43 untuk non-football); sesi utama menyimpannya. Branch `feat/riwayat-event` sudah dibuat dari `main` `53ddeec`.
  2. Temuan utama (dicek ulang sesi utama):
     1. Halaman Event hanya pernah memuat **20 event terbaru**: `fetchEvents` di `EventManagementPage.jsx` tidak mengirim `limit`/`offset` dan mengabaikan `pagination`, jadi event lama tidak bisa dibuka dari UI.
     2. Belum ada pencarian teks maupun rentang tanggal (`getAllEvents` hanya `status`, `jenis`, `limit`, `offset`); urutan `tglEvent desc` tanpa pemutus seri.
     3. Belum ada halaman detail event (route frontend `/events/:id` tidak ada; yang ada `/tim`, `/pertandingan`, `/dokumentasi`).
  3. Isi usulan: **tanpa migrasi dan tanpa route baru**. `GET /api/events` diperluas dengan `q`, `pemain` (hanya `nama`, tidak pernah `noHp`), `dari`, `sampai` (tanggal WIB), `waktu` (`lalu`/`akan`), `urut` (`terbaru`/`terlama`, urutan kedua `id`); semua syarat lewat `where.AND` agar draft tidak bocor ke member; bentuk respons tetap. Daftar event mendapat panel pencarian, filter di query string URL, dan paginasi. Halaman baru `/events/:id` (admin + member) memakai `GET /api/events/:id`, `/pertandingan`, `/dokumentasi` yang sudah ada.
  4. Tugas T1-T7 (api-dev, penguji, web-dev, reviewer, dokumentator); semua belum mulai.
  5. Q12 meminta keputusan pemilik soal Peta fitur `CLAUDE.md` (modul 2 ke [ada]; setelah fitur selesai 3.1.8 dan modul 3 ke [ada]); hanya usulan, `CLAUDE.md` tidak diubah.
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/BRD.md` (v0.7.8), `docs/FSD.md` (v0.11.17). File rencana dibuat sesi utama (untracked, belum di-commit).
- Tes / lint / build: tidak relevan (belum ada kode).
- Perbedaan dokumen vs kode / CLAUDE.md: saat dicek dokumentator (`git diff CLAUDE.md`), working copy `feat/riwayat-event` mengubah Peta fitur modul 2 "Manajemen member" [sebagian] -> [ada] (belum di-commit; bukan oleh dokumentator). Ini sama dengan usulan Q12 bagian pertama dan PER-FITUR bagian 5 no. 1; apakah pemilik sudah menyetujuinya: belum diketahui (rencana masih "menunggu Q1-Q12"). Dokumen lain tidak diubah karena hal ini. (Koreksi 2026-12-14: sudah disetujui pemilik lewat Q12.)
- Status: selesai (pencatatan rencana). Rencana: menunggu persetujuan. (Koreksi 2026-12-14: disetujui pemilik, semua default Q1-Q12.)
- Tindak lanjut:
  1. Pemilik menjawab Q1-Q12.
  2. Setelah disetujui: T1 (api-dev) dan T4 (web-dev) boleh paralel; dokumentator dipanggil per tugas.
  3. BR-16, FR-26, FR-27, FR-43 tetap [sebagian]/[rencana] sampai PR di-merge; tidak ada yang ditandai [ada].

### 2026-12-14 — pemilik + dokumentator — PR #27 (bagian B, pot per event di Drawing Tim) di-merge ke `main`
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (bagian B: T7-T10)
- Yang dikerjakan:
  1. Sesi utama meng-commit bagian B di `feat/drawing-pot-event`: `f834982` "feat(drawing): pengaturan tim dan pot per event di Drawing Tim (bagian B)", 29 file (+3749/-180), **termasuk `CLAUDE.md` (T10)**. Pemilik me-merge lewat PR #27 (merge `53ddeec`, parent `67753a6` + `f834982`). Dicek dokumentator dengan `git log` dan `git show --stat` (baca saja).
  2. Status: BR-26/FR-34 (pengaturan tim dan pot per event di Drawing Tim) **[ada] di kode `main`, verifikasi prod tertunda** (metode sama dengan bagian A / PR #26).
  3. Peta fitur `CLAUDE.md` versi T10 kini ada di `main` (modul 1 [ada], 1.6 [ada], 3.1.4 diperluas, 3.1.5-3.1.7 dan 3.2.3 [ada], 3.4 [ada]); selisih "teks hanya di branch" di entri T10 sebelumnya tertutup.
  4. Rencana form event/HTM/bayar: **selesai kecuali verifikasi**.
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/progres/PER-FITUR.md` (v9 parsial, bagian 1.3d), `docs/README.md`, `docs/BRD.md` (v0.7.7), `docs/FSD.md` (v0.11.16)
- Tes / lint / build: tidak dijalankan dokumentator. Angka terakhir dari sesi utama sebelum commit: `npm test` 38 file, 3297 lulus; lint/build lulus.
- Status: selesai (merge). Verifikasi: tertunda.
- Tindak lanjut (belum terbukti):
  1. Uji migrasi `20261219090000_pot_untuk_event` (dan `20261218090000_htm_pembayaran_peserta`) di Neon `dev`: terblokir P1001. Temuan review B no. 1 menyebutnya "wajib sebelum merge"; PR sudah di-merge tanpa bukti itu. Persetujuan pemilik atas P1001: belum diketahui.
  2. Log build Production menerapkan `20261219090000_pot_untuk_event`; snapshot prod sebelum merge; DB Preview dimigrasi sebelum Preview diuji; status Render: belum diketahui.
  3. Uji browser admin + member (Pengaturan Tim, Pot Pemain, kunci saat ada pertandingan; juga T3/T6 bagian A): belum.
  4. Apakah deskripsi PR #27 memuat syarat merge dan Risiko 1: belum diketahui.

### 2026-12-14 — pemilik + sesi utama + dokumentator — T10 selesai: pembaruan CLAUDE.md disetujui
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (tugas T10)
- Yang dikerjakan:
  1. Pemilik menyetujui usulan pembaruan `CLAUDE.md` ("lanjutkan", 2026-12-14). Sesi utama mengubah `CLAUDE.md` di branch `feat/drawing-pot-event`; **belum di-commit**, ikut PR B (dicek dokumentator dengan `git status` dan `git diff CLAUDE.md`). Dokumentator tidak mengubah `CLAUDE.md` maupun kode.
  2. Isi perubahan `CLAUDE.md`:
     1. Peta fitur: modul 1 [sebagian] -> [ada]; 1.6 rate limit [rencana] -> [ada] (`services/loginRateLimitService.js`, `login_attempts`; verifikasi prod tertunda).
     2. 3.1.4 ditambah: jumlah tim, warna per tim, dan pot per event (`potUntukEvent`, `services/potEventService.js`) diatur di halaman Drawing Tim; `skillPot` master tidak berubah.
     3. 3.1.5 dan 3.1.6 [ada] (`services/pertandinganService.js`); 3.1.7 dan 3.2.3 [ada] (`services/dokumentasiService.js`).
     4. Butir baru 3.4: HTM per event, status bayar + catatan per peserta [ada] (`Event.htm`, `services/pembayaranService.js`).
     5. Modul 3 tetap [sebagian] karena 3.1.8; modul 2 tetap [sebagian] (tidak diubah, lihat PER-FITUR bagian 5 no. 1).
     6. Level akses: admin `PUT /api/events/:id/participants/:participantId/pembayaran`, `PUT /api/events/:id/pot`, `warna` opsional di `POST /api/events/:id/randomize`; member hanya status bayar miliknya (`terdaftarSaya.sudahBayar` di `/quota`, `htm`/`sudahBayar` di `/api/me/profile`), batal daftar setelah bayar 409.
     7. Catatan baru: privasi peserta (`ADMIN_ONLY_PARTICIPANT_FIELDS` di `attendancePrivacy.js`, tes penjaga `participantPrivacyGuard.test.js`) dan rate limit login (per username+IP, per IP, per username; 429 + `Retry-After`; reset password membuka kunci).
  3. PER-FITUR v8 dihitung ulang: 29 sub-fitur (3.4 baru = 100, kode di `main` lewat PR #26, verifikasi prod tertunda); modul 3 = 1250/13 = 96; total = 2430/29 = 84 (v7: 83). 3.1.4 tetap 100: perluasan pot per event + warna per tim baru di branch, dinilai ulang setelah PR B di-merge.
  4. Butir "usulan CLAUDE.md menunggu pemilik" ditutup: entri LOG sebelumnya tindak lanjut no. 4 (lewat entri ini), PER-FITUR bagian 5 no. 20 dan 24, README, rencana T10.
- File berubah (docs): `docs/progres/LOG.md`, `docs/progres/PER-FITUR.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/BRD.md` (v0.7.6), `docs/FSD.md` (v0.11.15)
- File berubah (di luar docs, oleh sesi utama, belum di-commit): `CLAUDE.md`
- Tes / lint / build: tidak relevan (hanya dokumen); tidak dijalankan dokumentator. Angka terakhir dari sesi utama: `npm test` 38 file, 3297 lulus; lint/build lulus.
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Teks 3.1.4 baru (pot per event, warna per tim) dan butir level akses `PUT /pot`/`warna` menggambarkan kode di `feat/drawing-pot-event`, belum di `main`. Keduanya masuk `main` bersamaan lewat PR B, jadi tidak ada selisih di `main` asalkan `CLAUDE.md` ikut commit PR B.
  2. 1.6 dan 3.4 ditulis [ada] di `CLAUDE.md`; verifikasi prod keduanya masih tertunda (dicatat di teks 1.6; 3.4 tanpa catatan itu di `CLAUDE.md`, dicatat di PER-FITUR 1.3c).
  3. Modul 2 masih [sebagian] di `CLAUDE.md` padahal 2.1-2.5 [ada] (temuan lama, PER-FITUR bagian 5 no. 1); tidak diubah dokumentator.
- Status: selesai (T10). Rencana form event/HTM/bayar: semua tugas T1-T10 selesai; tersisa uji migrasi di Postgres, uji browser, commit/PR B, syarat merge.
- Tindak lanjut:
  1. Sesi utama: commit `CLAUDE.md` bersama PR B (agen tidak merge).
  2. Saat Neon `dev` terjangkau: uji migrasi `20261218090000_htm_pembayaran_peserta` dan `20261219090000_pot_untuk_event` (wajib sebelum merge PR B).
  3. Pemilik: verifikasi prod 1.6 dan 3.4 (log build Production, snapshot, Preview, Render, uji browser).
  4. Setelah PR B di-merge: FR-34/BR-26 bisa [ada] di kode `main`; PER-FITUR 3.1.4 dinilai ulang (angka tetap 100).

### 2026-12-14 — web-dev + penguji + reviewer + api-dev + sesi utama + dokumentator — Bagian B: T8, T9 dan perbaikan
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (tugas T8, T9; bagian "Hasil T8, T9 dan perbaikan bagian B")
- Yang dikerjakan (branch `feat/drawing-pot-event`, belum di-commit):
  1. T8 (web-dev): `frontend/src/EventTeamsPage.jsx`, `frontend/src/api.js`, `frontend/src/App.css`.
     1. `api.js`: `simpanPotEvent`, `randomizeEventTeams(eventId, { warna })`, `ubahJumlahTimEvent`, terjemahan `potEventService.MSG` dan `WARNA_MSG`, regex untuk pesan COUNT.
     2. Halaman Drawing Tim (admin, football), bagian "Pengaturan Tim": jumlah tim 2..10 + simpan; warna per tim dari warna aktif (default urutan `displayOrder`), validasi semua terisi dan unik; `warna` tidak dikirim bila warna aktif kurang atau gagal dimuat.
     3. Bagian "Pot Pemain": peserta per posisi dengan kapasitas formasi x jumlah tim; kelompok "Tanpa posisi valid" (= cadangan); kolom pot master dan pot event ("Ikut master (n)" / 1..5); baris berubah disorot; "Simpan pot (n)" hanya mengirim baris berubah; "Batalkan perubahan".
     4. Acak: simpan pot yang berubah dulu, lalu randomize dengan `warna`. Kartu tim/cadangan menampilkan `pot ?? skillPot`. Penjaga klik ganda. Semua kontrol dikunci saat event sudah punya pertandingan. Member tidak melihat bagian ini.
  2. T9 tes celah (penguji): `backend/tests/drawingPotGaps.test.js`, 140 tes (fake Prisma mengabaikan `select`):
     1. Tidak ada kebocoran `potUntukEvent`/`pot` di 21 endpoint untuk member dan linkedMember.
     2. Mass assignment pot/`skillPot` lewat 7 endpoint lama tidak tertulis; `skillPot` master tidak berubah di alur PUT pot -> randomize -> save-teams.
     3. 28 body jahat `PUT /pot` -> 400 tanpa tulis/pollution; `warna` jahat (homoglyph, fullwidth, zero-width, `__proto__`, dll.) -> 400.
     4. Distribusi pot efektif seimbang (300 seed); balapan dengan lock dimodelkan.
     5. Bug: cek TOO_MANY sebelum cek keanggotaan menutupi 404 (sama dengan temuan review no. 7).
  3. T9 review B (reviewer): tidak ada bug pasti, tidak ada kebocoran, `PUT /pot` atomik. Temuan:

| No | Jenis | Temuan | Tindak lanjut |
| --- | --- | --- | --- |
| 1 | wajib sebelum merge | Migrasi `20261219090000_pot_untuk_event` belum pernah jalan di Postgres; risiko P2022 karena `include participants` memilih semua kolom | Terbuka: uji di Neon `dev` (P1001) + syarat merge no. 3-4 |
| 2 | saran | Pratinjau basi tidak ditandai setelah pot disimpan; "Simpan hasil" tetap aktif | Diperbaiki (web-dev) |
| 3 | saran | Kunci tidak berlaku bila `GET /pertandingan` gagal | Diperbaiki (web-dev) |
| 4 | saran | Satu `update` per baris bisa lambat (500 item, timeout 10 s) | Diperbaiki (api-dev): `updateMany` per nilai pot |
| 5 | saran | Galat 404 peserta tidak memuat ulang data | Diperbaiki (web-dev) |
| 6 | nit | "Batalkan perubahan" tidak ikut terkunci | Diperbaiki (web-dev) |
| 7 | nit | TOO_MANY 400 menutupi 404 | Diperbaiki (api-dev + sesi utama) |
| 8 | nit | Status pertandingan hanya dibaca saat halaman dimuat (perilaku lama) | Dicatat saja |

  4. Perbaikan:
     1. Frontend (web-dev): pratinjau mencatat pengaturan yang dipakai (jumlah tim, warna, pot efektif per peserta); bila berbeda, "Simpan hasil" nonaktif dengan pesan "Pengaturan berubah sejak pratinjau dibuat. Klik Acak ulang."; status pertandingan yang gagal dimuat mengunci semua kontrol dengan peringatan "Status pertandingan tidak bisa dimuat." dan tombol "Coba lagi"; galat 404/400 saat simpan pot memuat ulang event dan mempertahankan perubahan pot yang masih valid; "Batalkan perubahan" ikut terkunci.
     2. Backend (api-dev), `potEventService.js`: cek keanggotaan lebih dulu (404 tanpa tulis); cek TOO_MANY di dalam transaksi dihapus; penulisan dikelompokkan per nilai pot dengan `updateMany({ where: { id: { in }, eventId } })`, maks. 6 query; `count !== ids.length` -> 404 + rollback; fungsi murni `groupChanges`; tes disesuaikan + describe "grouped writes".
     3. Sesi utama: pesan `TOO_MANY` kini "The list has too many items (at most 500)." (hanya untuk batas 500 sebelum transaksi), terjemahan "Data pot terlalu banyak (maksimal 500)..." di `api.js` dan konstanta di `EventTeamsPage.jsx`.
  5. Sesi utama: lint dan build frontend lulus; build disalin ke `backend/public/` (aset baru `index-CN0swy0U.js`, `index-BoWPtpqv.css`; `index-C_oR5eNQ.js` dan `index-Do1Hecy-.css` keluar; staged, dicek dokumentator dengan `git status`).
- File berubah (kode, belum di-commit; sumber `git status`): T7 seperti entri sebelumnya, ditambah `frontend/src/EventTeamsPage.jsx`, `frontend/src/api.js`, `frontend/src/App.css`, `backend/tests/drawingPotGaps.test.js` (baru), `backend/services/potEventService.js` (perbaikan), `backend/tests/potEvent.test.js` (disesuaikan), `backend/public/index.html`, `backend/public/assets/`
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/FSD.md` (v0.11.14), `docs/BRD.md` (v0.7.5), `docs/progres/PER-FITUR.md`
- Tes / lint / build: lulus menurut sesi utama: `npm test` backend 38 file, 3297 lulus; lint dan build frontend lulus. Tidak dijalankan ulang dokumentator. Catatan: satu tes `loginRateLimit` gagal sekali di run penuh reviewer (kemungkinan timeout), lulus saat diulang, tidak muncul di 3 run berikutnya. Migrasi `20261219090000_pot_untuk_event` di Neon `dev`: belum (P1001). Uji browser admin + member: belum.
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Rencana Risiko 9 dan rincian T7 no. 3 menyebut "beberapa `update`"/"hanya baris yang berubah di-update"; kini penulisan memakai `updateMany` per nilai pot (maks. 6 query). Tetap hanya baris berubah; rincian, bukan perubahan aturan.
  2. Rincian T7 no. 1 menyebut maks. jumlah peserta dicek; kini cek TOO_MANY di dalam transaksi dihapus, yang tersisa batas 500 sebelum transaksi plus cek keanggotaan dan duplikat (jumlah item unik milik event otomatis <= jumlah peserta).
  3. `CLAUDE.md` belum menyebut route bagian A/B (lihat entri sebelumnya no. 4). Usulan T10 (Peta fitur 1.6, 3.1.4, nomor untuk HTM/bayar/pot per event; level akses: route pembayaran, `PUT /api/events/:id/pot`, `warna` di randomize, `potUntukEvent` admin-only) diajukan sesi utama ke pemilik; tidak diubah dokumentator.
- Status: sebagian (T7-T9 selesai kecuali uji DB dev dan uji browser; belum di-commit; T10 tersisa: usulan CLAUDE.md)
- Tindak lanjut:
  1. Saat Neon `dev` terjangkau: `migrate dev` untuk `20261218090000_htm_pembayaran_peserta` lalu `20261219090000_pot_untuk_event` (tolak tawaran reset), uji CHECK dan `PUT /pot` dengan data dummy, bersihkan. Wajib sebelum merge (review no. 1).
  2. Uji browser admin + member (Pengaturan Tim, Pot Pemain, pratinjau basi, kunci saat ada pertandingan, member tidak melihat pot).
  3. Commit dan PR B (oleh sesi utama; agen tidak merge). Syarat merge PR A dan B: snapshot prod, DB Preview dimigrasi sebelum Preview diuji, log build Production menerapkan migrasi, Render.
  4. Pemilik: putuskan usulan T10 pembaruan `CLAUDE.md`.
  5. BR-26/FR-34 tetap [sebagian] sampai PR B di-merge; setelah merge bisa [ada] di kode `main` dengan verifikasi prod tertunda.

### 2026-12-14 — pemilik + api-dev + sesi utama + dokumentator — PR #26 (bagian A) di-merge; bagian B dimulai, T7 selesai
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (checklist commit/PR bagian A; tugas T7; T8 dan T9 berjalan)
- Yang dikerjakan:
  1. Bagian A di-commit `1e3c172` (branch `feat/htm-bayar-peserta`) dan di-merge pemilik ke `main` lewat PR #26 (merge `67753a6`; dicek dokumentator dengan `git log`/`git show --stat`). BR-24/BR-25 dan FR-32/FR-33 kini **[ada] di kode `main`, verifikasi prod tertunda** (metode yang sama dengan 1.6 rate limit).
  2. Syarat merge PR A yang belum terverifikasi (tertunda): uji migrasi `20261218090000_htm_pembayaran_peserta` di Neon `dev` (P1001), log build Production menerapkan migrasi itu, snapshot prod, DB Preview dimigrasi sebelum Preview diuji, status Render, uji browser admin + member. Pesan commit `1e3c172` sendiri mencatat "Migrasi belum diuji di DB dev (tidak terjangkau)".
  3. Pemilik: "lanjutkan" -> bagian B dimulai di branch `feat/drawing-pot-event` dari `main` `67753a6`. Neon `dev` masih P1001.
  4. T7 (api-dev), belum di-commit:
     1. `schema.prisma` +4 baris: `EventParticipant.potUntukEvent Int? @map("pot_untuk_event")`.
     2. Migrasi `20261219090000_pot_untuk_event` dibuat offline (`prisma migrate diff`): `ADD COLUMN pot_untuk_event INTEGER` + CHECK `event_participants_pot_untuk_event_check` (NULL atau 1..5). Belum diterapkan/diuji di DB dev.
     3. `attendancePrivacy.js`: `potUntukEvent` admin-only (B9); tes penjaga privasi `participantPrivacyGuard.test.js` tetap lulus.
     4. `services/potEventService.js` baru + route `PUT /api/events/:id/pot` (`adminOnly`): body `{ pot: [{ participantId, pot: 1..5 | null }] }`, key `pot` per item wajib eksplisit; duplikat `participantId` 400; maks. 500 item (dicek sebelum transaksi) dan maks. jumlah peserta; event non-football 400; event tidak ada 404; satu peserta bukan milik event -> 404 tanpa menulis apa pun; transaksi + `lockEvent`; hanya baris yang berubah di-update; respons dibaca setelah commit berisi SEMUA peserta event `{ participantId, playerId, potUntukEvent, potEfektif }`; `skillPot` master tidak disentuh.
     5. `randomizerService.js`: pot efektif `potUntukEvent ?? skillPot` untuk `distributeByPot`; pemain di tim dan cadangan membawa `pot` dan `skillPot`. `warna` opsional di `POST /api/events/:id/randomize`: panjang = `jumlahTim`, string 1..30 setelah trim, unik tak peka huruf besar, harus warna aktif `team_colors` (dicocokkan tak peka huruf besar, nama tersimpan yang dipakai), berurutan ke tim 1..n; tanpa `warna` perilaku lama; `warna: null` -> 400. Pesan baru di `WARNA_MSG`.
     6. `eventService.js`: `pot` efektif di tim tersimpan (`GET /api/events/:id/teams`, `.teams` di `GET /api/events/:id`, respons `save-teams`) hanya untuk admin.
  5. Keputusan B8 (api-dev, sesuai rencana): server tetap mengizinkan ubah pot walau event sudah punya pertandingan, kehadiran dikonfirmasi, atau `completed` (pot hanya memengaruhi drawing berikutnya; `save-teams` sudah 409 saat ada pertandingan).
- File berubah (kode, belum di-commit; sumber `git status`): `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261219090000_pot_untuk_event/` (baru), `backend/server.js`, `backend/services/attendancePrivacy.js`, `backend/services/eventService.js`, `backend/services/randomizerService.js`, `backend/services/potEventService.js` (baru), `backend/tests/potEvent.test.js` (baru), `backend/tests/accessControl.test.js`, `backend/tests/attendancePrivacy.test.js`, `backend/tests/randomizerService.test.js`, `backend/tests/saveTeams.test.js`, `backend/tests/teamsF5aGaps.test.js`
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/FSD.md` (v0.11.13), `docs/BRD.md` (v0.7.4), `docs/progres/PER-FITUR.md` (v7 parsial)
- Tes / lint / build: `npm test` 37 file, 3152 lulus (+132; dicek ulang sesi utama, tidak dijalankan dokumentator): `potEvent.test.js` 79 tes baru, `randomizerService.test.js` +28, `saveTeams.test.js` +3, `attendancePrivacy.test.js` +3, `accessControl.test.js` (baris `ROUTES` + 19 tes HTTP); 4 tes lama diperbarui karena bentuk respons sengaja bertambah `pot`. Lint/build frontend: tidak relevan untuk T7 (tanpa perubahan frontend). Migrasi `20261219090000_pot_untuk_event` di DB dev: belum (P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. `POST /api/events/:id/randomize` (pratinjau) tidak diblokir server saat event sudah punya pertandingan (perilaku lama, bukan dari T7); yang 409 hanya `save-teams`. Rencana B8 mengandalkan UI (T8) untuk menonaktifkan. Dicatat, tidak diubah.
  2. Efek samping B9: `pot` yang tampil di tim tersimpan dihitung dari pot sekarang (`potUntukEvent ?? skillPot` saat dibaca), **bukan** pot saat drawing, karena `team_assignments` tidak menyimpan pot. Bila admin mengubah pot setelah simpan tim, angka di tim tersimpan ikut berubah.
  3. Rencana endpoint no. 7 menyebut maks. = jumlah peserta; implementasi juga memasang batas keras 500 item sebelum transaksi, dan key `pot` per item wajib ada (bukan default `null`). Rincian, bukan perubahan aturan.
  4. `CLAUDE.md` "Catatan yang diketahui" belum menyebut route bagian A (`PUT .../pembayaran`, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, `htm`/`sudahBayar` di profil) maupun `PUT /api/events/:id/pot`, `potUntukEvent` admin-only, dan `warna` di randomize; Peta fitur 3.1.4 masih menyebut pot dan warna jersey (kini sebagian ada di backend, UI belum) dan belum punya nomor untuk HTM/status bayar. **Usulan untuk pemilik** (PER-FITUR bagian 5 no. 24); tidak diubah dokumentator.
- Status: sebagian (bagian A di `main`, verifikasi prod tertunda; T7 selesai, belum di-commit; T8 dan T9 berjalan; T10 berjalan per tugas)
- Tindak lanjut:
  1. Pemilik: cek log build Production (`vercel-build: migrate deploy ...` menerapkan `20261218090000_htm_pembayaran_peserta`), snapshot prod, DB Preview, status Render; selama belum terbukti, risiko P2022 di semua endpoint event/peserta (README Risiko no. 21) tetap terbuka.
  2. Uji browser bagian A (admin + member) dan T6.
  3. Saat Neon `dev` terjangkau: `migrate dev` untuk `20261218090000_htm_pembayaran_peserta` lalu `20261219090000_pot_untuk_event` (tolak tawaran reset), uji CHECK dengan data dummy, bersihkan.
  4. Selesaikan T8 (UI Pengaturan Tim + Pot Pemain; nonaktifkan acak/ubah pot saat ada pertandingan) dan T9 (tes celah + review B), lalu commit dan PR B. Syarat merge PR B no. 3 (DB Preview dimigrasi sebelum Preview diuji) wajib: kolom baru di `event_participants` lagi.

### 2026-12-14 — web-dev + penguji + reviewer + sesi utama + dokumentator — Bagian A HTM/bayar: T3, T4, T5 dan perbaikan
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (tugas T3, T4, T5; bagian "Hasil T3, T4, T5 dan perbaikan bagian A")
- Yang dikerjakan (branch `feat/htm-bayar-peserta`, belum di-commit):
  1. T3 (web-dev):
     1. `frontend/src/api.js`: `ubahPembayaranPeserta`, terjemahan pesan baru, pesan `htm` di `VALIDATION_PHRASES`.
     2. `frontend/src/format.js` baru (`MAX_HTM`, `formatRupiah`, `parseHtmInput`); `frontend/src/BayarBadge.jsx` baru.
     3. `EventManagementPage.jsx`: input "HTM (Rp)" untuk semua jenis event + pratinjau; HTM di kartu event, panel daftar member, dan modal peserta; badge bayar milik sendiri di panel daftar; tombol Batalkan diganti teks "hubungi admin" bila sudah bayar.
     4. Modal peserta admin: komponen `PembayaranPeserta` (checkbox langsung simpan, cegah klik ganda, rollback bila gagal; textarea catatan disimpan saat blur/tombol bila berubah); ringkasan "Sudah bayar x / y" dan "Terkumpul (perkiraan)" bila `htm > 0`; konfirmasi khusus saat menghapus peserta yang sudah bayar. Member tidak melihat kontrol bayar. Catatan dirender sebagai teks (tanpa `dangerouslySetInnerHTML`).
     5. `ProfilePage.jsx`: kolom HTM dan Pembayaran di riwayat event. `App.css` disesuaikan.
  2. T5 (reviewer): tidak ada bug pasti/wajib; semua jalur kebocoran ke member dicek aman. Temuan: (1) T4 belum ada saat review; (2) daftar hitam privasi rapuh; (3) badge "Belum bayar" muncul untuk event gratis/lama; (4) state `PembayaranPeserta` tidak sinkron saat data dimuat ulang; (5) nit: respons dibaca setelah commit bisa 404 bila baris terhapus tepat setelahnya; (6) nit: `maxLength` textarea menghitung UTF-16; (7) nit: indentasi skema; (8) perlu dicek: risiko P2022 bila kode jalan sebelum migrasi (syarat merge no. 2-5).
  3. Perbaikan temuan T5 (sesi utama):
     1. (2) Tes penjaga baru `backend/tests/participantPrivacyGuard.test.js`: membaca kolom `EventParticipant` dari `Prisma.dmmf` dan gagal bila ada kolom yang belum diklasifikasikan terlihat-member atau admin-only (terbukti gagal saat `catatan` dihapus dari daftar hitam).
     2. (3) `BayarBadge` menerima `htm`: "Sudah bayar" selalu tampil; "Belum bayar" hanya bila `htm > 0`; selain itu "-".
     3. (4) `PembayaranPeserta` diberi `key` dari id + `sudahBayar` + `catatan`, sehingga remount saat data server berubah.
     4. (6) `maxLength` textarea dihapus (batas tetap di server).
     5. (7) Tata letak `schema.prisma` dikembalikan; diff kini hanya 10 baris tambahan (`prisma format` tidak dipakai karena mengubah seluruh file). Ini menutup catatan indentasi di entri T1.
     6. (5) dicatat saja, tidak diubah.
  4. T4 (penguji): `backend/tests/htmBayarGaps.test.js`, tes HTTP dengan fake Prisma yang mengabaikan `select` (kondisi terburuk):
     1. Privasi: 16 GET x 2 jenis member, `/quota`, profil, respons `POST /registration`.
     2. Mass assignment lewat `POST/PUT /api/events`, attendance, confirm, dan route peserta lama.
     3. Body jahat ke endpoint pembayaran: `__proto__`, primitif, array, content-type, 413, nilai `sudahBayar` aneh, catatan panjang/kontrol/bidi/emoji/combining.
     4. IDOR dan 21 bentuk id aneh; hapus/batal saat sudah bayar; balapan dengan kunci baris dimodelkan, termasuk tes kontrol tanpa kunci yang membuktikan kunci mencegah hilangnya data bayar.
     5. Hasil: tidak ada kebocoran, mass assignment, atau bug keamanan. Id dengan nol di depan (`"01"`) diterima sebagai id kanonik; dibiarkan (event tetap dicek, tidak ada celah IDOR).
  5. Perbaikan 3 temuan ringan T4 pada validasi `catatan` (sesi utama, `pembayaranService.js`, disamakan di frontend):
     1. Catatan yang hanya berisi karakter tak terlihat (spasi, Cf seperti U+200B, U+034F, filler Hangul) dianggap kosong -> `null`.
     2. Bidi mark U+061C, U+200E, U+200F ditolak 400.
     3. Surrogate tunggal ditolak 400 (regex `\p{Cs}` dengan flag `u`, bukan `isWellFormed`, agar aman untuk Node lama).
     4. Ketiga `it.todo` diganti tes nyata.
  6. Sesi utama: lint dan build frontend lulus; build disalin ke `backend/public/` (aset baru `index-C_oR5eNQ.js`, `index-Do1Hecy-.css`; `index-bU3vLqmq.js` dan `index-BECrgMDF.css` keluar; staged, dicek dokumentator dengan `git status`).
- File berubah (kode, belum di-commit; sumber `git status`): T1/T2 seperti entri sebelumnya, ditambah `frontend/src/api.js`, `frontend/src/EventManagementPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/App.css`, `frontend/src/format.js` (baru), `frontend/src/BayarBadge.jsx` (baru), `backend/tests/htmBayarGaps.test.js` (baru), `backend/tests/participantPrivacyGuard.test.js` (baru), `backend/services/pembayaranService.js` (perbaikan catatan), `backend/prisma/schema.prisma` (tata letak), `backend/public/index.html`, `backend/public/assets/`
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.12), `docs/BRD.md` (v0.7.3), `docs/README.md`, `docs/progres/PER-FITUR.md`
- Tes / lint / build: lulus menurut sesi utama: `npm test` backend 36 file, 3020 lulus; lint dan build frontend lulus. Tidak dijalankan ulang dokumentator. Migrasi `20261218090000_htm_pembayaran_peserta` di Neon `dev`: belum (P1001). Uji browser admin + member: belum.
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. `CLAUDE.md` "Catatan yang diketahui" (level akses) belum menyebut route `PUT /api/events/:id/participants/:participantId/pembayaran`, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, dan `htm`/`sudahBayar` di `/api/me/profile`; Peta fitur belum punya nomor untuk HTM dan status bayar. **Usulan sudah diajukan sesi utama ke pemilik**; tidak diubah dokumentator.
  2. Rencana A9 ("tanpa karakter kontrol") kini diterapkan lebih ketat: juga menolak bidi mark U+061C/U+200E/U+200F dan surrogate tunggal, dan menganggap catatan berisi karakter tak terlihat saja sebagai kosong. Rincian, bukan perubahan aturan.
  3. Rencana A13 menyebut daftar hitam; kini dilengkapi tes penjaga berbasis `Prisma.dmmf` (bukan perubahan ke daftar putih, Risiko 2 tetap tercatat sebagai usulan jangka panjang).
- Status: sebagian (T1-T5 selesai kecuali uji DB dev dan uji browser; belum di-commit; T7-T10 belum)
- Tindak lanjut:
  1. Uji browser admin + member (HTM di form/kartu/panel/profil, checkbox bayar dan catatan, konfirmasi hapus peserta yang sudah bayar, member tidak melihat kontrol bayar).
  2. Saat Neon `dev` terjangkau: `migrate dev` untuk `20261218090000_htm_pembayaran_peserta` (tolak tawaran reset), uji CHECK, default, dan endpoint pembayaran dengan data dummy, lalu bersihkan.
  3. Commit dan PR A (oleh sesi utama; agen tidak merge). Syarat merge: snapshot prod, migrasi diuji di DB dev (atau P1001 disetujui pemilik), DB Preview dimigrasi sebelum Preview diuji, log build Production menerapkan migrasi, status Render.
  4. Pemilik: putuskan usulan pembaruan `CLAUDE.md` (level akses + Peta fitur).
  5. FR-32/FR-33 dan BR-24/BR-25 tetap [rencana] sampai PR A di-merge.

### 2026-12-14 — api-dev + sesi utama + dokumentator — Bagian A HTM/bayar: T2 endpoint pembayaran selesai
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (tugas T2; T3 dan T4 berjalan)
- Yang dikerjakan (api-dev, branch `feat/htm-bayar-peserta`, belum di-commit):
  1. `services/pembayaranService.js` baru: `ubahPembayaran`, validator body, `MSG`. Route `PUT /api/events/:id/participants/:participantId/pembayaran` (`adminOnly`) di `server.js`, respons `{ success, data: participant }`.
  2. Aturan endpoint (keputusan desain kecil api-dev):
     1. Validasi body sebelum transaksi. Body bukan objek -> 400; tanpa `sudahBayar` dan `catatan` -> 400 `Nothing to update. Send sudahBayar and/or catatan.`; field lain diabaikan (pola `dokumentasiService`).
     2. `sudahBayar` hanya boolean. `catatan`: `null` menghapus; `\r\n` -> `\n`; trim; kosong -> `null`; maks. 200 code point; tolak C0 kecuali `\n`, DEL, C1, U+2028/U+2029, bidi U+202A-202E dan U+2066-2069.
     3. Id URL tidak valid, < 1, atau > 2147483647 -> 404 tanpa transaksi. Dalam transaksi: `lockEvent` -> baca peserta (bukan milik event -> 404, IDOR) -> update. P2025 -> 404.
     4. `bayarDitandaiPada`/`bayarDitandaiOleh` hanya ditulis saat `sudahBayar` berubah. Tanpa perubahan -> update tidak dipanggil, 200 dengan baris sekarang. Respons dibaca setelah commit (pelajaran S2).
     5. Tidak ada cek status event atau konfirmasi kehadiran (A12).
  3. `registrationService.js`: `MSG.ALREADY_PAID`; `cancelSelf` -> 409 `Your payment is already recorded; contact the admin to cancel.` bila sudah bayar. Dicek dalam transaksi setelah `lockEvent` dan setelah cek pendaftaran terbuka, sebelum cek poin; jadi event yang pendaftarannya sudah tutup tetap memberi 409 lama. `getQuota`: `terdaftarSaya.sudahBayar`.
  4. `memberService.js`: `PROFILE_SELECT` + `participants.sudahBayar` dan `event.htm`; riwayat event di `/api/me/profile` mengeluarkan `htm` dan `sudahBayar` (milik sendiri), tanpa `catatan`/`bayarDitandai*`.
  5. Mass assignment `sudahBayar`/`catatan` lewat endpoint lama tidak mungkin dan kini dites lewat HTTP.
  6. Sesi utama menjalankan ulang `npm test`. T3 (web-dev, frontend A) dan T4 (penguji, `htmBayarGaps.test.js`) sedang berjalan paralel.
- File berubah (kode, belum di-commit; sumber `git status`/`git diff --stat`): `backend/services/pembayaranService.js` (baru), `backend/server.js`, `backend/services/registrationService.js`, `backend/services/memberService.js`, `backend/tests/pembayaranPeserta.test.js` (baru, 67 tes), `backend/tests/accessControl.test.js` (baris `ROUTES` + 9 kasus), `backend/tests/registrationService.test.js` (+5), `backend/tests/memberService.test.js` (+2). Tambahan dari T1 masih belum di-commit (lihat entri sebelumnya). `frontend/src/api.js` juga sudah berubah di working copy (T3 berjalan; belum dicatat isinya).
- File berubah (docs): `docs/progres/LOG.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/FSD.md`, `docs/README.md`
- Tes / lint / build: `npm test` 34 file, 2878 lulus (+100 tes dari 2778; dicek ulang sesi utama, tidak dijalankan dokumentator). Lint/build frontend: belum (T3 berjalan). Migrasi `20261218090000_htm_pembayaran_peserta` di DB dev: belum diterapkan/diuji (P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. `CLAUDE.md` "Catatan yang diketahui" (level akses) belum menyebut route admin baru `PUT /api/events/:id/participants/:participantId/pembayaran`, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, serta `htm`/`sudahBayar` di `/api/me/profile`. **Usulan untuk pemilik** setelah merge (T10). Tidak diubah dokumentator.
  2. Rencana A9 menyebut "tanpa karakter kontrol (newline boleh)"; implementasi lebih ketat (juga menolak DEL, C1, U+2028/2029, bidi) dan menghitung 200 dalam code point. Bukan perubahan aturan, dicatat sebagai rincian.
  3. Body tanpa kedua field dan body bukan objek -> 400 (rencana: "minimal satu"); field tak dikenal diabaikan, tidak ditolak.
- Status: sebagian (T1 dan T2 selesai, belum di-commit; T3 dan T4 berjalan; T5, T7-T10 belum)
- Tindak lanjut:
  1. Selesaikan T3 (lint, build, salin ke `backend/public/`, uji browser admin + member) dan T4; lalu T5 review, perbaikan, commit, PR A.
  2. Saat Neon `dev` terjangkau: `migrate dev` untuk `20261218090000_htm_pembayaran_peserta` (tolak tawaran reset), uji CHECK, default, dan endpoint pembayaran dengan data dummy, lalu bersihkan.
  3. Syarat merge PR A no. 3 (DB Preview/dev dimigrasi sebelum Preview diuji) tetap wajib.
  4. FR-32/FR-33 tetap [rencana] sampai frontend selesai dan PR A di-merge.

### 2026-12-14 — pemilik + api-dev + sesi utama + dokumentator — PR #24 dan #25 di-merge; bagian A HTM/bayar: T1 selesai
- Rencana: rencana/2026-12-14-rate-limit-login.md (checklist commit/PR/syarat merge); rencana/2026-12-14-form-event-htm-bayar.md (T6 PR; tugas T1; T2 berjalan)
- Yang dikerjakan:
  1. Pemilik me-merge PR #24 `feat/rate-limit-login` (merge `38f9343`, commit fitur `ed014ec`) lalu PR #25 `feat/form-event-ringkas` (merge `64d4cfd`, commit `6c43e40` + docs `3e43f14`) ke `main` (dicek dokumentator dengan `git show --stat`). Rate limit login (1.6, FR-08) dan T6 form event ringkas (BR-26/FR-34 [sebagian]) kini ada di `main`.
  2. Pemilik: "sudah merge rate limit, lanjutkan bagian A". Branch `feat/htm-bayar-peserta` dibuat dari `main` `64d4cfd`. Neon `dev` masih P1001 (dicek dengan `prisma migrate status`).
  3. T1 bagian A (api-dev), belum di-commit:
     1. `schema.prisma`: `Event.htm Int?`; `EventParticipant.sudahBayar Boolean @default(false)`, `catatan String? @db.VarChar(200)`, `bayarDitandaiPada DateTime?`, `bayarDitandaiOleh Int?` (tanpa FK).
     2. Migrasi `20261218090000_htm_pembayaran_peserta` dibuat offline dengan `prisma migrate diff`: hanya `ADD COLUMN` + CHECK `events_htm_check` (0..10.000.000) dan `event_participants_catatan_check` (`btrim` 1..200). Belum diterapkan/diuji di DB dev.
     3. `eventService.js`: validasi `htm` (`isValidHtm`: bulat atau string digit 0..10.000.000; `null`/`""`/spasi -> `NULL`; tolak minus, plus, desimal, "50.000", "1e3", boolean, NaN, array, objek; pesan `htm must be a whole number from 0 to 10000000 (or empty).`); tidak ikut kunci F4/F5b.
     4. `attendancePrivacy.js`: daftar hitam bertambah `sudahBayar`, `catatan`, `bayarDitandaiPada`, `bayarDitandaiOleh`; `htm` tetap terlihat.
  4. T2 (endpoint pembayaran, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, profil, `ROUTES`) sedang berjalan.
  5. Dokumentator: checklist rate limit (commit, PR, syarat merge tertunda) dan rencana HTM (progres, checklist T1, catatan A1); FSD v0.11.10; BRD v0.7.2; PER-FITUR v6 parsial (1.6 0 -> 100, modul 1 83 -> 100, total 80 -> 83; bagian 5 no. 10 tertutup, no. 24 baru); README; indeks rencana.
- File berubah (kode, belum di-commit; sumber `git status`): `backend/prisma/schema.prisma`, `backend/services/attendancePrivacy.js`, `backend/services/eventService.js`, `backend/tests/attendancePrivacy.test.js`, `backend/prisma/migrations/20261218090000_htm_pembayaran_peserta/` (baru), `backend/tests/eventHtm.test.js` (baru)
- File berubah (docs): `docs/progres/LOG.md`, `docs/progres/PER-FITUR.md`, `docs/rencana/2026-12-14-rate-limit-login.md`, `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/FSD.md`, `docs/BRD.md`
- Tes / lint / build: `npm test` 33 file, 2778 lulus (`eventHtm.test.js` 91 tes baru, `attendancePrivacy.test.js` +7; dicek ulang sesi utama, tidak dijalankan dokumentator). Lint/build frontend tidak relevan (tanpa perubahan frontend). Migrasi di DB dev: belum (P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Peta fitur `CLAUDE.md` 1.6 masih [rencana], padahal kode rate limit sudah di `main`. **Usulan untuk pemilik**: ubah ke [ada] (dengan catatan `login_attempts`, 429 + `Retry-After`) setelah verifikasi prod. Tidak diubah dokumentator.
  2. `schema.prisma` di T1 mengubah indentasi baris `event Event @relation(...)` di model `EventParticipant` (kosmetik, bukan perubahan skema); terlihat di `git diff`.
  3. Rencana T1 menyebut tes di `eventServiceF3.test.js`; api-dev memakai file baru `eventHtm.test.js` (alternatif yang diizinkan tabel Tes rencana).
  4. Peta fitur 3.1.4 di `CLAUDE.md` masih menyebut admin menentukan pot dan warna jersey; belum ada di kode (T7/T8). Tetap seperti catatan entri sebelumnya.
- Status: sebagian (rate limit dan T6 di `main`, verifikasi tertunda; T1 selesai belum di-commit; T2 berjalan; T3-T5, T7-T10 belum)
- Tindak lanjut:
  1. Syarat merge rate limit yang belum terverifikasi (tertunda): uji Postgres di Neon `dev` (P1001), log build Production menerapkan `20261217090000_login_attempts`, snapshot prod, uji kotak hitam `X-Forwarded-For` dan satu 429 di prod dengan akun dummy, status Render, uji browser, keputusan temuan no. 3-5. 1.6 **tidak** ditandai terverifikasi di prod.
  2. Uji browser T6 (tab Network tanpa `/api/config`, config halaman `/` tidak berubah, kuota mengikuti jumlah tim); cek R1/R2 di DB dev saat terjangkau.
  3. Saat Neon `dev` terjangkau: `migrate status`, `migrate dev` untuk `20261218090000_htm_pembayaran_peserta` (tolak tawaran reset), uji CHECK dan default dengan data dummy, lalu bersihkan.
  4. Selesaikan T2, lalu T3 dan T4 paralel, T5 review, PR A. Syarat merge PR A no. 3 (DB Preview/dev dimigrasi sebelum Preview diuji) wajib karena kolom baru di tabel lama.
  5. Pemilik: putuskan pembaruan Peta fitur `CLAUDE.md` 1.6 (usulan di atas).

### 2026-12-14 — pemilik + web-dev + reviewer + sesi utama + dokumentator — Rencana form event/HTM/bayar disetujui; T6 form event ringkas selesai
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (persetujuan; tugas T6; bagian "Progres tugas" dan "Hasil T6 dan review")
- Yang dikerjakan:
  1. Pemilik menyetujui rencana dengan semua default Q1-Q16 ("lanjutkan", 2026-12-14); status di file rencana diubah sesi utama menjadi disetujui.
  2. Branch `feat/form-event-ringkas` dibuat di atas `feat/rate-limit-login` (`ed014ec`, belum di-merge) karena perubahan dokumen bergantung padanya; setelah rate limit di-merge, PR ini hanya berisi perubahannya sendiri (Q13).
  3. T6 (web-dev): `frontend/src/EventManagementPage.jsx` (+33/-212; dicek dokumentator dengan `git diff --stat`). Dihapus Team Settings, Player Pots, state `config`, `GET/POST /api/config` dari form, helper `COLOR_OPTIONS`/`adjustArrayToSize`/`adjustPotsToTeamCount`/`deepCopy`, handler terkait, layar "Memuat konfigurasi...". Ditambah input "Jumlah Tim *" (football, 2..10, default 2 event baru, nilai tersimpan saat edit), validasi klien, `jumlahTim` di payload, teks bantuan kuota. `GET /api/config/formations` tetap; `ConfigPage.jsx`, route `/api/config`, dan config global tidak diubah.
  4. Sesi utama: lint dan build lulus, build disalin ke `backend/public/` (aset baru `index-bU3vLqmq.js`, `index-Bm-lH1KZ.js` dihapus, `index.html` diubah). Tidak ada perubahan backend; pesan 409 kapasitas/formasi sudah diterjemahkan di `api.js`.
  5. Review T6: tanpa temuan wajib. Perlu dicek: R1 event football lama `jumlahTim` NULL yang sudah punya pertandingan mendapat 409 saat diedit (form mengirim default 2; bukan regresi, kode lama mengirim config global 3; server mewajibkan `jumlahTim`, `eventService.js` sekitar baris 169-171), R2 event lama dengan `jumlahTim` di luar 2..10 harus dibetulkan sebelum disimpan. Nit: R3 input Jumlah Tim/Formasi masih aktif walau ada pertandingan (server tetap 409; bisa di T8), R4 teks bantuan kuota satu baris panjang.
  6. Dokumentator: bagian progres + hasil T6 di rencana; FSD v0.11.9 (3.13, FR-34 [sebagian]); BRD v0.7.1 (status disetujui, BR-26 [sebagian]); PER-FITUR bagian 5 no. 10 dan 23; README; indeks rencana.
- File berubah (kode, belum di-commit; sumber `git status`): `frontend/src/EventManagementPage.jsx`, `backend/public/index.html`, `backend/public/assets/index-bU3vLqmq.js` (baru, staged), `backend/public/assets/index-Bm-lH1KZ.js` (dihapus, staged)
- File berubah (docs): `docs/rencana/2026-12-14-form-event-htm-bayar.md`, `docs/rencana/README.md`, `docs/BRD.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: lint dan build frontend lulus (menurut sesi utama, tidak dijalankan ulang dokumentator); `npm test` backend tidak relevan (tanpa perubahan backend). Uji browser: belum.
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Peta fitur 3.1.4 di `CLAUDE.md` masih menyebut "admin menentukan pot pemain dan warna jersey"; di kode admin belum bisa (T7/T8 belum mulai). Tidak diubah dokumentator.
  2. Peta fitur `CLAUDE.md` belum punya nomor untuk HTM, status bayar, dan pot per event (BR-24 s.d. BR-26); diajukan ke pemilik di T10.
  3. Catatan PER-FITUR bagian 5 no. 10 (F3 (d)) tidak berlaku lagi di branch ini; tertutup di `main` setelah PR T6 di-merge.
  4. Belum ada catatan keputusan di `docs/keputusan/` untuk persetujuan Q1-Q16 (dianjurkan entri LOG sebelumnya).
- Status: sebagian (T6 selesai kecuali uji browser; belum di-commit; T1-T5, T7-T10 belum mulai, bagian A/B menunggu PR rate limit di-merge sesuai Q13)
- Tindak lanjut:
  1. Uji browser T6: buat/edit event football tanpa panggilan `/api/config` (tab Network), config di halaman `/` tidak berubah, kuota mengikuti jumlah tim.
  2. Saat Neon `dev` terjangkau (saat ini P1001): cek event football dengan `jumlahTim` NULL yang punya pertandingan, dan `jumlahTim` di luar 2..10 (R1, R2).
  3. Commit dan PR T6; deskripsi PR menyebut Risiko 6 (admin mengatur pot generik lewat halaman `/`, bukan form event).
  4. Setelah PR rate limit di-merge: mulai T1 (bagian A) dari `main`.
  5. Catat keputusan persetujuan Q1-Q16 di `docs/keputusan/` bila diminta sesi utama.
- Koreksi (2026-12-14, dokumentator): selama entri ini ditulis, sesi utama membuat commit `6c43e40` "feat(event): form event tanpa Team Settings/Player Pots (T6)" (kode T6, build `backend/public/`, dan versi awal perubahan docs termasuk entri ini). Jadi "belum di-commit" di atas sudah usang; T6 sudah di-commit, belum PR. Penyesuaian docs sesudahnya (BRD v0.7.1, FSD v0.11.9 final, README, PER-FITUR, indeks rencana, checklist commit di rencana) belum di-commit. Tindak lanjut no. 3 tinggal PR.

### 2026-12-14 — perencana + dokumentator — Rencana form event ringkas, HTM, status bayar + catatan peserta (usulan)
- Rencana: rencana/2026-12-14-form-event-htm-bayar.md (seluruh rencana; T1-T10 belum mulai)
- Yang dikerjakan:
  1. Perencana menyusun rencana atas permintaan pemilik 2026-12-14 (3 poin): (1) form buat event tanpa "Team Settings" dan "Player Pots", pengaturan tim dan pot dilakukan saat Drawing Tim dengan pot terisi dari peserta terdaftar; (2) field HTM (harga tiket masuk) di data event; (3) penanda sudah/belum bayar + catatan (remark) per peserta. File rencana disimpan sesi utama; isinya tidak diubah dokumentator.
  2. Ringkasan usulan: bagian A (HTM + bayar, migrasi `20261218090000_htm_pembayaran_peserta`, endpoint baru `PUT /api/events/:id/participants/:participantId/pembayaran`) dan bagian B (form ringkas T6 tanpa backend; Pengaturan Tim + Pot Pemain di `/events/:id/tim`, migrasi `20261219090000_pot_untuk_event`, endpoint baru `PUT /api/events/:id/pot`, `warna` opsional di `POST /api/events/:id/randomize`). Kedua migrasi ALTER aditif ke tabel lama `events`/`event_participants` (berbeda dari pola tabel baru sebelumnya; Q12).
  3. Temuan penting (temuan 1, 2, 6 dicek ulang sesi utama; dokumentator mengecek dengan grep baca saja):
     1. Team Settings/Player Pots di form event (`EventManagementPage.jsx`) hanya membaca dan menimpa config global pengacakan generik (`jumlah_tim`, `clr`, `gk`, `pots` lewat `GET/POST /api/config`) dan **tidak dipakai** drawing per event.
     2. Drawing per event (`randomizerService.randomizeEvent`) sudah memakai peserta terdaftar, pot dari `skillPot` master, dan warna dari `team_colors` aktif.
     3. Privasi peserta untuk member memakai **daftar hitam** `ADMIN_ONLY_PARTICIPANT_FIELDS` di `attendancePrivacy.js` (saat ini hanya `hadirDitandaiPada`, `hadirDitandaiOleh`), sehingga kolom baru di `event_participants` (`sudahBayar`, `catatan`, `bayarDitandai*`, `potUntukEvent`) bisa bocor ke member bila tidak ditambahkan.
     4. Kolom baru di tabel lama: bila kode baru jalan di DB yang belum dimigrasi, semua endpoint event/peserta/kuota/profil/drawing gagal 500 (P2022).
  4. Dokumentator: baris indeks rencana, kebutuhan usulan BR-24 s.d. BR-26 di BRD, FSD 3.13 dengan usulan FR-32 s.d. FR-34 [rencana], catatan README dan PER-FITUR. Tidak ada yang ditandai [ada].
- File berubah (kode): tidak ada.
- File berubah (docs): `docs/rencana/README.md`, `docs/BRD.md` (v0.7), `docs/FSD.md` (v0.11.8), `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`. `docs/rencana/2026-12-14-form-event-htm-bayar.md` masih untracked di branch `feat/rate-limit-login`, isinya tidak diubah.
- Tes / lint / build: tidak relevan (hanya rencana).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Peta fitur `CLAUDE.md` belum punya nomor untuk HTM, status bayar, dan pot per event; BRD memakai nomor usulan BR-24 s.d. BR-26 dengan rujukan sub-fitur terkait (3.1.1, 3.1.4, 3.2.1). Pembaruan CLAUDE.md (peta fitur, level akses) diajukan ke pemilik setelah disetujui (T10), tidak diubah dokumentator.
  2. Peta fitur 3.1.4 menyebut "admin menentukan pot pemain dan warna jersey", padahal di kode drawing per event pot diambil dari `skillPot` master dan warna diacak dari `team_colors`; admin belum bisa memilih keduanya per event (temuan 2 rencana).
- Status: selesai (perencanaan); rencana **menunggu persetujuan pemilik (Q1-Q16)**
- Tindak lanjut:
  1. Pemilik menjawab Q1-Q16 (terutama Q11 pot disimpan vs sementara, Q12 kolom di tabel lama vs tabel terpisah, Q13 urutan PR).
  2. Setelah disetujui: catat keputusan di `docs/keputusan/`, buat branch dari `main` setelah PR `feat/rate-limit-login` di-merge, bawa file rencana ke branch itu.
  3. Uji migrasi di Neon `dev` (saat ini P1001); jangan memakai DB lain.

### 2026-12-14 — penguji + web-dev + reviewer + sesi utama + dokumentator — Rate limit login: T3, T4, T5 dan perbaikan review
- Rencana: rencana/2026-12-14-rate-limit-login.md (tugas T3, T4, T5; bagian "Hasil T3, T4, T5 dan perbaikan review")
- Yang dikerjakan:
  1. T3 (penguji): `backend/tests/loginRateLimitGaps.test.js`, 49 tes: urutan cek (terkunci -> tanpa lookup user/bcrypt), bypass username (spasi unicode, kapitalisasi, non-string, > 5000 karakter, `__proto__`), pemalsuan header IP per lingkungan (lokal/Vercel/Render), IPv6 /64, `::ffff:`, fail-open (driver aneh, log tanpa data mentah), pesan 429 generik, normalisasi `Retry-After`, reset admin membuka `ui` + `u` (bukan `ip`), pembersihan 2%, `JWT_SECRET` kosong/rotasi. Menemukan bug yang sama dengan temuan review no. 1.
  2. T4 (web-dev): `api.js` (konstanta `TOO_MANY_REQUESTS_MESSAGE` = "Terlalu banyak percobaan login. Silakan coba lagi nanti.", `getRetryAfterSeconds`, `ApiError.retryAfter`, fallback 429); `LoginPage.jsx` (429 dicek sebelum cabang password salah, pesan "...coba lagi dalam sekitar N menit." dengan N = max(1, ceil(detik/60)), tombol "Masuk" nonaktif + "Memproses..." selama request, `useRef` cegah klik ganda, respons non-JSON aman); `App.css` (gaya tombol nonaktif). Sesi utama: lint dan build lulus, build disalin ke `backend/public/` (aset lama `git rm`; baru `index-Bm-lH1KZ.js`, `index-BECrgMDF.css`).
  3. T5 (reviewer): tidak ada injeksi SQL, kebocoran data, enumerasi user, atau pelanggaran CLAUDE.md. Temuan: (1) WAJIB: kunci `u` langsung terkunci lagi setelah 30 menit karena jendela 60 menit belum habis (31 -> 32 > 30); (2) syarat merge: SQL belum pernah jalan di Postgres asli; (3) Render memakai entri pertama XFF yang bisa dipalsukan (Q10), dan bila env `VERCEL` tidak terbaca IP jatuh ke socket proxy (satu ember `ip` bersama); (4) DoS kunci akun lewat `u` (31 percobaan), admin tunggal terkunci harus menunggu karena tidak bisa reset password sendiri; (5) klik berulang saat terkunci tetap menaikkan `ip`/`u` (bisa mengunci user lain di NAT yang sama); (6) fail-open saat P2024 (risiko A10 diterima). Nit: rotasi IPv6 /48; `TIMESTAMP(3)` tanpa zona (asumsi session UTC); `baruTerkunci` bisa log dobel; `catatSukses` memperbarui baris terkunci; reset tidak membuka kunci `ip` (sesuai desain); username beda kapitalisasi berbagi ember `u`.
  4. Perbaikan temuan no. 1 (sesi utama): di `sqlCatatPercobaan` syarat reset jendela menjadi `jendela habis OR terkunci_sampai <= now()`; emulator tes disamakan; tes regresi di `loginRateLimit.test.js` (terbukti gagal tanpa perbaikan) dan asersi bentuk SQL di `loginRateLimitService.test.js`. Efek samping: laju tebakan per username kira-kira 30 per (waktu mencapai 31 + 30 menit).
  5. Dokumentator: bagian hasil + tabel temuan + catatan A3 di rencana, checklist T3/T4/T5 dicentang; FSD v0.11.7 (FR-08, 1.7); PER-FITUR 1.6; README; indeks rencana. Status 1.6 tetap [rencana] (dalam pengerjaan), angka progres tetap 0.
- File berubah (kode, belum di-commit; sumber `git status`): T1/T2 seperti entri sebelumnya, ditambah `backend/tests/loginRateLimitGaps.test.js` (baru), `backend/services/loginRateLimitService.js` dan dua file tes rate limit (perbaikan no. 1), `frontend/src/api.js`, `frontend/src/LoginPage.jsx`, `frontend/src/App.css`, `backend/public/index.html`, `backend/public/assets/` (staged: `index-Bm-lH1KZ.js`, `index-BECrgMDF.css` baru; `index-Cbv1H4ue.js`, `index-DLEz2EPk.css` dihapus)
- File berubah (docs): `docs/rencana/2026-12-14-rate-limit-login.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.7), `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus menurut sesi utama: `npm test` backend 32 file, 2680 tes; lint dan build frontend lulus. Tidak dijalankan ulang dokumentator. Uji Postgres asli (Neon `dev`): belum, P1001. Uji browser: belum.
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Aturan A3 di rencana berubah karena perbaikan no. 1 (kunci kedaluwarsa memulai jendela baru); dicatat sebagai catatan A3, tabel A1-A15 asli tidak diubah.
  2. T4 mengubah `frontend/src/App.css` yang tidak ada di daftar file tugas T4.
  3. Jumlah 49 tes T3 dari ringkasan; dokumentator menghitung 39 kemunculan `it(` di file (sisanya kemungkinan `it.each`), tidak dihitung ulang.
  4. `git status` menampilkan aset JS sebagai rename `index-Cbv1H4ue.js -> index-Bm-lH1KZ.js` (deteksi rename git atas `git rm` + tambah), bukan perubahan isi.
  5. Peta fitur 1.6 di CLAUDE.md tetap [rencana]: sesuai, belum di-merge.
- Status: sebagian (T3, T4, T5 dan perbaikan wajib selesai; uji Neon `dev` dan uji browser tertunda; belum di-commit)
- Tindak lanjut:
  1. Pemilik: putuskan temuan no. 3 (XFF Render, env `VERCEL`), no. 4 (jalur pemulihan admin tunggal terkunci), no. 5 (klik berulang saat terkunci).
  2. Saat Neon `dev` terjangkau: `migrate status`, `migrate dev` (tolak tawaran reset), uji SQL `catatPercobaan` di Postgres asli termasuk skenario kunci kedaluwarsa, paralel, `retryAfter`, pembersihan; data dummy dibersihkan.
  3. Uji browser: 6x password salah -> pesan 429 dengan perkiraan menit; tombol nonaktif selama request.
  4. Pertimbangkan merapikan `console.error("Login error:", error)` lama di route login (catatan penguji) sebagai tugas kecil terpisah.
  5. Commit di `feat/rate-limit-login`, PR, lalu syarat merge no. 1-9; CLAUDE.md 1.6 setelah merge oleh sesi utama/pemilik (Q14).

### 2026-12-14 — api-dev + dokumentator — Rate limit login: T1 dan T2 selesai
- Rencana: rencana/2026-12-14-rate-limit-login.md (tugas T1, T2; bagian "Hasil T1 dan T2")
- Yang dikerjakan:
  1. T1: model Prisma `LoginAttempt` (`login_attempts`: `kunci` VarChar(64) PK, `jenis` VarChar(8), `usernameHash` VarChar(64)?, `jumlahGagal`, `jendelaMulai`, `terkunciSampai`?, `diperbaruiPada`; index `usernameHash` dan `diperbaruiPada`; tanpa relasi). Migrasi `20261217090000_login_attempts` dengan 4 CHECK (panjang `kunci` 64; `jenis` IN ('ui','ip','u'); `jumlah_gagal >= 0`; `username_hash` NULL atau panjang 64); isi SQL dicek dokumentator.
  2. T1: fungsi murni `ATURAN` (`ui` 5/15 mnt -> kunci 15 mnt; `ip` 20/15 mnt -> 15 mnt; `u` 30/60 mnt -> 30 mnt), `normalisasiUsername`, `normalisasiIp` (IPv4; `::ffff:` -> IPv4; IPv6 -> /64), `clientIp` per lingkungan (Vercel `x-vercel-forwarded-for` -> `x-real-ip` -> `x-forwarded-for`; Render `x-forwarded-for`; lokal socket; null tanpa fallback ke socket proxy), `buatKunci` (HMAC-SHA256, kunci turunan `JWT_SECRET`), `kunciUntukPercobaan`, `putusan`.
  3. T2: fungsi DB `catatPercobaan` (satu query CTE + `INSERT ... ON CONFLICT DO UPDATE`; baris terkunci tidak diubah; `RETURNING` terkunci/`retryAfter`/baru terkunci), `catatSukses`, `hapusUntukUsername`, `bersihkan` (peluang 2%, baris > 24 jam). Hanya `Prisma.sql`/`$queryRaw`/`$executeRaw`; 0 `RawUnsafe`/`Prisma.raw` (dicek dokumentator dengan grep).
  4. T2: `POST /api/login` menghitung sebelum lookup user dan bcrypt; terkunci -> 429 + `Retry-After` + `{ success: false, error, retryAfter }` walau password benar; sukses -> `catatSukses`; pembersihan setelah percobaan non-429; fail-open bila DB galat (log hanya kode galat). `kunciUntukLogin` mengembalikan `[]` bila `JWT_SECRET` kosong. CORS `exposedHeaders: ["Retry-After"]`. `resetPassword` admin membuka kunci username (try/catch).
  5. Dokumentator: checklist T1/T2 dicentang, T3/T4 ditandai berjalan, bagian "Hasil T1 dan T2" di rencana; FSD v0.11.6 (catatan FR-08 dan 1.7); PER-FITUR 1.6; README; indeks rencana. Status fitur 1.6 tetap [rencana] (dalam pengerjaan), angka progres tetap 0.
- File berubah (kode, belum di-commit; sumber `git status`): `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261217090000_login_attempts/` (baru), `backend/services/loginRateLimitService.js` (baru), `backend/server.js`, `backend/services/userService.js`, `backend/tests/loginRateLimitService.test.js` (baru), `backend/tests/loginRateLimit.test.js` (baru), `backend/tests/userServiceF2.test.js`, `backend/tests/accessControl.test.js`, `backend/tests/errorHandler.test.js`
- File berubah (docs): `docs/rencana/2026-12-14-rate-limit-login.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.6), `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus menurut api-dev: `npm test` backend 31 file, 2630 tes (`loginRateLimitService.test.js` 42 tes fungsi murni + 23 tes unit DB; `loginRateLimit.test.js` 24 tes HTTP; +3 tes `userServiceF2.test.js`). Tidak dijalankan ulang dokumentator. Lint/build frontend: tidak relevan untuk T1/T2. Uji Postgres nyata: belum (Neon `dev` P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Di luar rencana: `kunciUntukLogin` mengembalikan `[]` bila `JWT_SECRET` kosong, artinya limiter diam-diam nonaktif. Di prod `JWT_SECRET` wajib ada untuk login, jadi dampaknya kecil; perlu dikonfirmasi reviewer (T5).
  2. Rencana A2 menyebut satu `INSERT ... VALUES ... ON CONFLICT`; implementasi memakai CTE + `INSERT ... ON CONFLICT` dalam satu query (setara, dicatat saja).
  3. Peta fitur 1.6 di CLAUDE.md tetap [rencana]: sesuai, belum di-merge.
- Status: sebagian (T1, T2 selesai; migrasi belum diuji di DB; belum di-commit)
- Tindak lanjut:
  1. Penguji T3 (`tests/loginRateLimitGaps.test.js`) dan web-dev T4 (LoginPage 429, tombol nonaktif, `api.js`, build) sedang berjalan.
  2. Saat Neon `dev` terjangkau: `migrate status`, lalu `migrate dev` (tolak tawaran reset), uji `ON CONFLICT` paralel, `retryAfter`, pembersihan dengan data dummy.
  3. Commit di `feat/rate-limit-login` setelah T3/T4; lalu T5 review, T6 dokumentasi, PR dan syarat merge no. 1-9.

### 2026-12-14 — perencana + pemilik + api-dev + dokumentator — Rencana rate limit login disetujui, T1 mulai
- Rencana: rencana/2026-12-14-rate-limit-login.md (persetujuan; tugas T1 mulai)
- Yang dikerjakan:
  1. Pemilik menyetujui rencana rate limit percobaan login (Peta fitur 1.6) dengan semua default Q1-Q14. Sesi utama menyesuaikan Q12 (uji migrasi di Neon `dev`) dan Q13 (tidak relevan, F5b dan dokumentasi sudah di `main`).
  2. Branch `feat/rate-limit-login` dibuat dari `origin/main` `c2260bc`. Ringkasan: tabel baru `login_attempts` (migrasi aditif `20261217090000_login_attempts`), kunci HMAC `ui`/`ip`/`u` (ambang 5/15 mnt, 20/15 mnt, 30/60 mnt), 429 generik + `Retry-After`, fail-open, reset password admin membuka kunci, tanpa route baru.
  3. api-dev T1 mulai (skema, migrasi, fungsi murni + tes). Per `git status` saat dokumentator bekerja: `backend/prisma/schema.prisma` diubah (model `LoginAttempt`) dan folder migrasi `20261217090000_login_attempts/` baru, keduanya belum di-commit; hasil tes T1: belum diketahui.
  4. Dokumentator: keputusan baru, baris indeks, FSD usulan FR-08 + bagian 1.7 + update R-05, README, PER-FITUR (1.6 dan bagian 5 no. 4). Isi file rencana tidak diubah.
- File berubah (docs): `docs/keputusan/2026-12-14-rate-limit-login.md` (baru), `docs/keputusan/README.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.5), `docs/BRD.md` (v0.6.3, BR-01), `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`. `docs/rencana/2026-12-14-rate-limit-login.md` masih untracked, isinya tidak diubah.
- Tes / lint / build: belum dijalankan untuk T1 (belum diketahui).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Q14 menyebut "dokumentator" mengubah CLAUDE.md setelah merge, padahal aturan agen dokumentator melarang mengubah CLAUDE.md sendiri. Dicatat di keputusan: perubahan CLAUDE.md dilakukan sesi utama/manusia dengan izin pemilik; dokumentator hanya menyiapkan usulan teks.
  2. FSD R-05 lama menyebut mitigasi `express-rate-limit`; keputusan memilih tabel DB tanpa dependency baru (dicatat sebagai update di R-05).
- Status: sebagian (rencana disetujui; T1 berjalan)
- Tindak lanjut:
  1. api-dev menyelesaikan T1, termasuk `migrate status` lalu `migrate dev` ke Neon `dev` bila terjangkau (tolak tawaran reset).
  2. T2-T6 sesuai rencana; syarat merge no. 1-9 (termasuk uji 429 di Production dengan akun dummy).
  3. Jaringan laptop ke GitHub/Vercel sering putus (timeout port 443); push, PR, dan cek prod bisa tertunda.

### 2026-12-14 — pemilik + sesi utama + dokumentator — F5b (PR #21) dan link dokumentasi (PR #22) di-merge ke `main`
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (push/PR/merge; T7 sebagian), rencana/2026-12-14-link-dokumentasi-event.md (PR; T6 sebagian)
- Yang dikerjakan:
  1. Pemilik me-merge PR #21 `feat/pertandingan-f5b` ke `main` (`61721d9`, 2026-12-14 10:16 +0700) lalu PR #22 `feat/dokumentasi-event` (`c2260bc`, 11:00 +0700). PR #22 memuat `4e1f0b5` dan perbaikan T5 `b7dbc6e` (2538 tes lulus, lint dan build lulus menurut pesan commit). Sumber: `git log --graph`.
  2. Sesi utama: prod Vercel menyajikan build terbaru (`index-Cbv1H4ue.js`); `/api/events/:id/pertandingan` dan `/api/events/:id/dokumentasi` membalas 401 tanpa token, artinya kode ter-deploy. 401 terjadi sebelum query DB, jadi keberadaan tabel baru di DB prod belum terbukti.
  3. Belum terbukti: log build Production menerapkan `20261215090000_pertandingan_statistik` dan `20261216090000_dokumentasi_event`; snapshot prod sebelum merge; uji browser (F5b dan dokumentasi); uji DB dev (Neon `dev` P1001: uji S2 F5b, migrasi + uji dokumentasi); status Render; keputusan F5b yang masih terbuka (`tglEvent` setelah statistik/MOTM; statistik pemain absen, P1).
  4. Commit CLAUDE.md `1ca0848` (endpoint F5b + dokumentasi di "Level akses") di-push ke `feat/dokumentasi-event` setelah PR #22 di-merge, jadi tidak ikut `main`. Dipindah ke branch `docs/claude-md-akses-f5b` (`6a32926`, dari `main`); menurut ringkasan sesi utama push gagal karena jaringan dan akan dicoba lagi.
  5. Dokumentator: rencana F5b dan dokumentasi diberi bagian "Status merge dan deploy" + checklist; status FR-28, FR-29, FR-30, FR-42 dan BR-13, BR-14, BR-15 menjadi [ada] dengan catatan verifikasi prod tertunda; PER-FITUR v5 (3.1.5, 3.1.6, 3.1.7, 3.2.3 0 -> 100; modul 3 63 -> 96; total 65 -> 80); README dan indeks rencana.
- File berubah (kode): tidak ada oleh dokumentator. Merge di `main`: lihat `git show --stat 61721d9`, `c2260bc`.
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/rencana/2026-12-14-link-dokumentasi-event.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.5), `docs/BRD.md` (v0.6.3), `docs/README.md`, `docs/progres/PER-FITUR.md` (v5), `docs/progres/LOG.md`
- Tes / lint / build: lulus menurut `b7dbc6e` (2538 tes); tidak dijalankan ulang dokumentator (working tree memuat T1 rate limit). Uji browser: belum. Uji DB dev: belum (P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Peta fitur `CLAUDE.md` masih menulis 3.1.5, 3.1.6, 3.1.7 dan 3.2.3 [rencana], padahal kodenya sudah di `main`; "Catatan yang diketahui" belum memuat endpoint F5b, dokumentasi, dan handler galat global. Tidak diubah dokumentator (PER-FITUR bagian 5 no. 20).
  2. Status push `docs/claude-md-akses-f5b`: ringkasan menyebut push gagal, tetapi ref lokal `origin/docs/claude-md-akses-f5b` = `6a32926` ada dan branch lokal melacaknya, tanda push (mungkin percobaan ulang) sudah berhasil. Belum dicek di GitHub; PR untuk branch ini: belum diketahui.
  3. `origin/feat/dokumentasi-event` kini 1 commit di atas `main` (`1ca0848`); jangan dipakai ulang sebagai dasar PR agar CLAUDE.md tidak masuk dua kali.
  4. Koreksi PER-FITUR: sub-total 3.1 v4 tertulis 550/8 = 69 (dan v3 530/8 = 66), seharusnya 450/8 = 56,25 (v3 430/8 = 53,75); modul 3 dan total tidak terpengaruh. Angka lama dibiarkan sebagai riwayat, koreksi di bagian 1.3.
  5. Entri LOG sebelumnya (perbaikan T5 "belum di-commit") kini usang: sudah di `b7dbc6e`.
- Status: selesai (merge); sebagian (syarat merge dan verifikasi prod belum terbukti)
- Tindak lanjut:
  1. Pemilik: cek log build Production (`vercel-build: migrate deploy (sumber: ...)`, dua migrasi diterapkan), status Render, dan apakah snapshot prod sempat diambil.
  2. Uji browser admin + member untuk `/events/:id/pertandingan`, `/events/:id/dokumentasi`, dan statistik di Profil Saya.
  3. Saat Neon `dev` terjangkau: terapkan migrasi dokumentasi (ikut `migrate dev` T1 rate limit), uji S2 F5b, uji DB dokumentasi.
  4. Pemilik: putuskan `tglEvent` setelah ada statistik/MOTM dan statistik pemain absen (P1).
  5. Verifikasi push `docs/claude-md-akses-f5b` di GitHub, buat PR (manusia merge); setelah itu sesi utama/pemilik menyelaraskan Peta fitur CLAUDE.md 3.1.5-3.1.7 dan 3.2.3.

### 2026-12-14 — api-dev + reviewer + web-dev + sesi utama + dokumentator — Link dokumentasi: commit `4e1f0b5`, handler galat global, review T5 dan perbaikan
- Rencana: rencana/2026-12-14-link-dokumentasi-event.md (perbaikan T3 (a)/(b), tugas T5; bagian "Hasil T5")
- Yang dikerjakan:
  1. Sudah di-commit dan di-push sebelumnya: `4e1f0b5` di `feat/dokumentasi-event` (terverifikasi `git branch -vv`: melacak `origin/feat/dokumentasi-event`), berisi T1-T4 + perbaikan T3. PR belum dibuat (bertumpuk di F5b).
  2. Perbaikan T3 (b): `urutan` POST = min(maks + 1, 1000).
  3. Perbaikan T3 (a): middleware galat global `mapUnhandledError` di `server.js`: JSON rusak 400 "Invalid JSON body.", body terlalu besar 413 "Request body too large.", parameter rusak 400 "Invalid request data.", 404 "Not found.", 4xx lain dari body-parser/router mempertahankan status dengan "Invalid request data.", selain itu 500 "Server error."; tanpa stack/`err.message`. Tes `errorHandler.test.js` 26 tes. Terjemahan dua pesan baru di `api.js` (sesi utama).
  4. Reviewer T5: tidak ada temuan kritis/tinggi, tidak ada pemblokir merge dari sisi kode; `migrate diff` offline cocok dengan `migration.sql`. Temuan: S1 daftar admin basi setelah galat server -> 409 membingungkan; S2 naik/turun dengan tukar 2 PUT salah posisi saat `urutan` kembar dan setengah jadi bila gagal; R1 `judul` menerima zero-width; R2 host internal diterima (dicatat, bukan SSRF karena server tidak mengambil URL); R3 `href` mentah; R4 cek panjang klien beda dengan server; R5 `ServiceError` di luar try/catch route kehilangan pesan di handler global (catatan untuk middleware async); R6 CLAUDE.md belum memuat F5b dan dokumentasi (menunggu izin pemilik); R7 asset build sudah ikut `4e1f0b5`.
  5. Perbaikan (belum di-commit): web-dev S1 (`load()` pada 404/409/5xx/galat jaringan + catatan "Data mungkin sudah tersimpan; daftar dimuat ulang."), S2 (renumber 1..n, PUT hanya item berubah, `load()` sekali bila gagal), R3 (`href={parsed.href}`), R4 (panjang dari `new URL(u).href`, `maxLength` input URL dihapus), cegah klik ganda (`runningRef`). api-dev R1: `judul` menolak U+200B-U+200F, U+2060-U+2064, U+2066-U+206F, U+FEFF (sebelum trim) dan `judul` hanya karakter kosong tak terlihat; akibatnya emoji gabungan ZWJ ditolak di `judul` (emoji tunggal boleh).
  6. Sesi utama: lint dan build lulus; build disalin ke `backend/public/` (`index-Cbv1H4ue.js`, `index-DLEz2EPk.css`).
- File berubah (kode, sudah di `4e1f0b5`; sumber `git show --stat`): migrasi `20261216090000_dokumentasi_event`, `schema.prisma`, `server.js`, `services/dokumentasiService.js`, `tests/accessControl.test.js`, `tests/dokumentasiDb.test.js`, `tests/dokumentasiGaps.test.js`, `tests/dokumentasiService.test.js`, `tests/errorHandler.test.js`, `frontend/src/` (`App.css`, `App.jsx`, `EventDocsPage.jsx`, `EventManagementPage.jsx`, `EventMatchesPage.jsx`, `ProfilePage.jsx`, `api.js`), `backend/public/`, serta dokumen `docs/` sebelumnya.
- File berubah (kode, belum di-commit; sumber `git status`): `backend/services/dokumentasiService.js`, `backend/tests/dokumentasiService.test.js`, `frontend/src/EventDocsPage.jsx`, `backend/public/index.html`, `backend/public/assets/index-Cbv1H4ue.js` (baru, untracked), `backend/public/assets/index-CYczX74S.js` (dihapus, staged)
- File berubah (docs): `docs/rencana/2026-12-14-link-dokumentasi-event.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.4), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm test` 29 file, 2538 tes; lint dan build frontend lulus (sesi utama). Uji browser: belum. Uji DB dev: belum (Neon `dev` P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Entri T3/T4 dan FSD 3.12 no. 7 mencatat asset `index-D7gWs13n.js`; yang ikut commit `4e1f0b5` adalah `index-CYczX74S.js` (build ulang). Dikoreksi lewat anotasi di rencana "Hasil T4" no. 8 dan FSD 3.12 no. 7.
  2. Entri sebelumnya menulis T1-T4 "belum di-commit"; kini sudah di `4e1f0b5`.
  3. CLAUDE.md "Catatan yang diketahui" belum memuat F5b, endpoint dokumentasi, maupun handler galat global (R6); tidak diubah dokumentator, menunggu izin pemilik.
  4. Jumlah 26 tes `errorHandler.test.js` dari ringkasan; file memuat 15 blok `it` termasuk 3 `it.each`, konsisten tapi tidak dihitung ulang dokumentator.
- Status: sebagian (T5 dan perbaikan selesai; perbaikan belum di-commit; uji browser dan DB dev terbuka)
- Tindak lanjut:
  1. Commit perbaikan T5 (manusia/sesi utama).
  2. Uji browser admin + member, termasuk muat ulang setelah galat (S1) dan naik/turun (S2).
  3. Terapkan migrasi dan uji DB dev saat Neon `dev` terjangkau.
  4. PR setelah F5b di `main`, lalu syarat merge di rencana.
  5. Pemilik: putuskan pembaruan CLAUDE.md (R6).

### 2026-12-14 — penguji + web-dev + sesi utama + dokumentator — Link dokumentasi T3 tes celah dan T4 frontend
- Rencana: rencana/2026-12-14-link-dokumentasi-event.md (tugas T3, T4; bagian "Hasil T3", "Hasil T4")
- Yang dikerjakan:
  1. Penguji T3: `backend/tests/dokumentasiGaps.test.js`, 251 tes baru, semua lulus; tidak ada bug fitur dokumentasi. Cakupan: balapan dengan fake yang memodelkan lock (19 link + 2 POST -> satu 201, satu 409; 5 POST; kontrol tanpa lock membuktikan fake bisa saling menyela; URL sama beda penulisan; PUT vs POST; DELETE vs PUT), body jahat (`__proto__`, array, JSON rusak, field palsu diabaikan), 40 URL berbahaya lewat PUT (trik unicode, duplikat setelah normalisasi), IDOR dua arah, sekitar 150 id aneh (tidak pernah 500), privasi respons, `mustChangePassword`, pemetaan galat Prisma lewat HTTP tanpa bocor detail, K6 (14 endpoint lama tidak menyentuh `dokumentasiEvent`; tabel belum ada (P2021) -> endpoint lama tetap 200).
  2. Temuan T3: (a) global, sudah ada sebelumnya: JSON rusak dan decode parameter gagal dibalas HTML oleh handler bawaan Express, dengan stack trace di luar production; (b) POST bisa menghasilkan `urutan` 1001 padahal PUT dibatasi 1..1000; (c) daftar dibaca setelah commit, bila baca gagal klien dapat 500 padahal data tersimpan dan POST ulang menjadi 409 `DUPLICATE_URL` (konsekuensi sengaja pelajaran S2); (d) `parseId` menerima `"01"` (tidak berbahaya). Tindakan: api-dev sedang memperbaiki (a) dengan error middleware JSON global dan (b) dengan batas min(maks + 1, 1000); (c) dan (d) dicatat saja.
  3. Web-dev T4: `EventDocsPage.jsx` baru di `/events/:id/dokumentasi` (daftar untuk semua user login; admin tambah/ubah/hapus, naik/turun dengan tukar `urutan` lewat 2 PUT, penanda x/20, form disembunyikan saat 20 link); `DokumentasiList` diekspor. `parseHttpsUrl` cek ulang `https` di klien; tautan `target="_blank" rel="noopener noreferrer"`; URL tidak valid tampil sebagai teks; tanpa `dangerouslySetInnerHTML`/iframe/img. Tautan "Dokumentasi" di `EventManagementPage` (semua event), `EventMatchesPage`, `ProfilePage` (event bukan draft). `api.js`: 4 fungsi + 12 terjemahan (dicek script, lengkap). CSS responsif.
  4. Sesi utama: lint dan build frontend, salin build ke `backend/public/` (`index-D7gWs13n.js`, `index-DLEz2EPk.css`); asset lama `index-CYkvu1mA.js`, `index-DX4cmMFX.css` dihapus dengan `git rm` (terlihat di `git status` sebagai `D` staged).
- File berubah (kode, belum di-commit; sumber `git status`): `backend/tests/dokumentasiGaps.test.js` (baru), `frontend/src/EventDocsPage.jsx` (baru), `frontend/src/api.js`, `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/EventManagementPage.jsx`, `frontend/src/EventMatchesPage.jsx`, `frontend/src/ProfilePage.jsx`, `backend/public/index.html`, `backend/public/assets/` (asset baru; 2 asset lama dihapus)
- File berubah (docs): `docs/rencana/2026-12-14-link-dokumentasi-event.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.3, 3.12 no. 6-7), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: `npm test` backend lulus (28 file, 2507 tes). Lint dan build frontend lulus (sesi utama). Uji browser: belum. Uji DB dev: belum (Neon `dev` P1001; migrasi belum diterapkan).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. FSD header Versi tertulis 0.11 padahal riwayat sudah 0.11.2; dikoreksi menjadi 0.11.3 (dicatat di riwayat FSD).
  2. CLAUDE.md "Catatan yang diketahui" belum menyebut F5b maupun endpoint/halaman dokumentasi; tidak diubah dokumentator.
  3. Temuan (a) menyangkut seluruh API (bukan hanya dokumentasi); bila perbaikan api-dev mengubah bentuk respons galat global, FSD bagian 0 perlu diperbarui setelahnya.
- Status: selesai (T3, T4); sub-tugas uji browser admin + member dan uji DB dev tetap terbuka
- Tindak lanjut:
  1. api-dev: perbaikan temuan (a) dan (b), dengan tes; catat hasilnya.
  2. Reviewer T5, lalu perbaikan, lalu T6.
  3. Uji browser admin + member; terapkan migrasi ke DB dev saat Neon `dev` terjangkau.
  4. Branch tidak di-merge sebelum F5b di `main`.

### 2026-12-14 — sesi utama + api-dev + dokumentator — Link dokumentasi T2: service DB, 4 route, koreksi CHECK `url`
- Rencana: rencana/2026-12-14-link-dokumentasi-event.md (tugas T2; bagian "Hasil T2")
- Yang dikerjakan:
  1. Koreksi migrasi (sesi utama, menindaklanjuti temuan dokumentator di entri T1): CHECK `dokumentasi_event_url_https_check` di `20261216090000_dokumentasi_event` diubah dari `url ~* '^https://'` menjadi `url ~ '^https://'` (peka huruf besar), sama dengan validasi service. Aman: migrasi belum diterapkan di DB mana pun dan belum di-commit (diverifikasi di `migration.sql` baris 29). Koreksi untuk entri T1 no. 2 dan perbedaan no. 2: tidak berlaku lagi.
  2. api-dev T2: `ambilDokumentasi`, `tambahDokumentasi`, `ubahDokumentasi`, `hapusDokumentasi` dengan `$transaction(TX_OPTIONS)` -> `lockEvent` -> cek -> tulis; daftar respons dibaca setelah commit. POST: batas 20 -> 409 `LIMIT_REACHED`, duplikat -> 409 `DUPLICATE_URL`, `urutan` = maks + 1 via aggregate, 201. PUT: cek duplikat hanya bila `url` berubah (baris sendiri dikecualikan), tanpa field -> 400 `BODY_EMPTY`, `jenis: null` -> `lainnya`. IDOR -> 404 `DOC_NOT_FOUND`. P2002 -> 409, P2025 -> 404, P2003 -> 404 event, P2028 -> 503. Draft 404 untuk member.
  3. 4 route di `server.js` (GET `memberOnly`; POST/PUT/DELETE `adminOnly`). `parseId` ketat: angka atau string digit 1..2147483647, tanpa trim.
  4. Endpoint lama tidak disentuh (K6), dibuktikan tes.
- File berubah (kode, belum di-commit; sumber `git status`): `backend/services/dokumentasiService.js`, `backend/server.js`, `backend/tests/dokumentasiDb.test.js` (baru), `backend/tests/accessControl.test.js`, `backend/prisma/migrations/20261216090000_dokumentasi_event/migration.sql`. Catatan: `frontend/src/api.js` juga sudah berubah di working copy (T4 web-dev berjalan; isi belum dicatat).
- File berubah (docs): `docs/rencana/2026-12-14-link-dokumentasi-event.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.2, bagian 3.12 baru), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: `npm test` backend lulus (27 file, 2256 tes; dijalankan sesi utama), termasuk 68 tes baru `dokumentasiDb.test.js` dan 4 baris `ROUTES` + blok `DOK_ROUTES` di `accessControl.test.js`. Lint/build frontend: belum (T4 berjalan). Uji DB dev: belum (Neon `dev` P1001; migrasi belum diterapkan).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. `MSG.BODY_INVALID` "Request body must be an object." (400) ada di kode, tidak ada di tabel MSG rencana (11 kunci). Dicatat di rencana "Hasil T2" dan FSD 3.12; butuh terjemahan di `api.js` (T4).
  2. Tabel Model data rencana masih menulis `~*`; diberi anotasi koreksi, isi asli tidak dihapus.
  3. CLAUDE.md "Catatan yang diketahui" belum menyebut F5b maupun endpoint dokumentasi (wajib `ROUTES`, akses member/admin); tidak diubah dokumentator.
- Status: selesai (T2); sub-tugas uji DB dev terblokir (jaringan)
- Tindak lanjut:
  1. Penguji T3 (`dokumentasiGaps.test.js`) dan web-dev T4 (`EventDocsPage`, tautan, `api.js` termasuk terjemahan `BODY_INVALID`) sedang berjalan.
  2. Terapkan migrasi ke DB dev dengan `npx prisma migrate dev` saat Neon `dev` terjangkau, lalu uji CHECK (termasuk `HTTPS://` ditolak), UNIQUE, CASCADE, waktu transaksi dengan data dummy "Uji Dokumentasi".
  3. T5 review, T6 dokumentasi; branch tidak di-merge sebelum F5b di `main`.

### 2026-12-14 — api-dev + sesi utama + dokumentator — Link dokumentasi T1: skema, migrasi offline, validasi murni
- Rencana: rencana/2026-12-14-link-dokumentasi-event.md (tugas T1; bagian "Hasil T1")
- Yang dikerjakan:
  1. Model `DokumentasiEvent` (`dokumentasi_event`): FK `event_id` ke `events` ON DELETE CASCADE, UNIQUE (`event_id`, `url`), INDEX (`event_id`, `urutan`), relasi balik `Event.dokumentasi`.
  2. Migrasi `20261216090000_dokumentasi_event` dibuat offline: CREATE TABLE, 2 index, FK, 5 CHECK (panjang `url` <= 2048, `url ~* '^https://'`, `judul` NULL atau 1..120 setelah `btrim`, `jenis` foto/video/lainnya, `urutan >= 1`). Tidak ada ALTER tabel lama. Indeks terpisah `event_id` tidak dibuat (dua indeks gabungan sudah diawali `event_id`).
  3. `services/dokumentasiService.js`: konstanta, `MSG` 11 kunci sesuai rencana, `validasiUrl`, `validasiJudul`, `validasiJenis`, `validasiUrutan`, `susunItem`. Lebih ketat dari teks rencana (diterima sesi utama sebagai default aman): backslash di URL ditolak, karakter zero-width/bidi/kontrol ditolak, `judul` tanpa newline, awalan persis `https://` huruf kecil, string mentah > 8192 langsung ditolak.
  4. Tes unit `tests/dokumentasiService.test.js`: 38 tes.
  5. Migrasi **belum diterapkan** ke DB dev: Neon branch `dev` tidak bisa dihubungi (P1001). T2 dimulai dengan tes mock.
- File berubah (kode, belum di-commit; sumber `git status`): `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261216090000_dokumentasi_event/migration.sql` (baru), `backend/services/dokumentasiService.js` (baru), `backend/tests/dokumentasiService.test.js` (baru)
- File berubah (docs): `docs/rencana/2026-12-14-link-dokumentasi-event.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.11.1), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: `npm test` backend lulus (26 file, 2120 tes; dijalankan sesi utama). Lint/build frontend: tidak relevan (tanpa perubahan frontend). Migrasi di DB dev: belum (P1001).
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. Rencana (tabel Model data) menyebut INDEX untuk `event_id`; kode tidak membuat indeks terpisah (alasan di atas). Dicatat di rencana "Hasil T1", rencana tidak diubah isinya.
  2. CHECK DB `url ~* '^https://'` tidak peka huruf besar, sedangkan service menolak `HTTPS://` (sesuai A3 rencana). Lapis DB lebih longgar dari service; bukan celah selama semua tulis lewat service.
  3. CLAUDE.md "Catatan yang diketahui" belum menyebut F5b maupun dokumentasi event; tidak diubah dokumentator.
- Status: selesai (T1); sub-tugas migrasi DB dev terblokir (jaringan)
- Tindak lanjut:
  1. api-dev T2 (service DB, 4 route, `ROUTES`) sedang berjalan dengan tes mock.
  2. Terapkan migrasi ke DB dev dengan `npx prisma migrate dev` saat Neon `dev` terjangkau (setelah `prisma migrate status` menunjukkan migrasi F5b ada), lalu uji CHECK/UNIQUE/CASCADE dengan data dummy.
  3. Push dan PR F5b masih menunggu jaringan; branch ini tidak di-merge sebelum F5b di `main`.

### 2026-12-14 — perencana + pemilik + sesi utama + dokumentator — Rencana link dokumentasi event disetujui, branch dibuat, T1 mulai
- Rencana: rencana/2026-12-14-link-dokumentasi-event.md (persetujuan; tugas T1 mulai)
- Yang dikerjakan:
  1. Perencana menulis rencana rinci link dokumentasi event (fitur 3.1.7, 3.2.3; BR-15; FR-30, FR-42): tabel baru `dokumentasi_event`, migrasi aditif `20261216090000_dokumentasi_event` (wajib setelah `20261215090000_pertandingan_statistik`), 4 endpoint `/api/events/:id/dokumentasi*`, halaman `/events/:id/dokumentasi`, aturan A1-A12, tugas T1-T6.
  2. Pemilik menyetujui rencana pada 2026-12-14 dengan semua default Q1-Q11 (hanya `https`, 20 link per event, CASCADE, tidak terkunci setelah konfirmasi, halaman sendiri, branch bertumpuk, merge setelah F5b). Dicatat di keputusan baru.
  3. Branch `feat/dokumentasi-event` dibuat dari `feat/pertandingan-f5b` (`f8d28b1`; sumber `git branch`/`git log`).
  4. api-dev mulai T1 (skema, migrasi, fungsi murni validasi + `MSG`, tes unit). Hasil: belum diketahui.
- File berubah (kode): tidak ada. File rencana masih untracked (`git status`).
- File berubah (docs): `docs/rencana/2026-12-14-link-dokumentasi-event.md` (dibuat perencana, tidak diubah dokumentator), `docs/rencana/README.md`, `docs/keputusan/2026-12-14-link-dokumentasi-event.md` (baru), `docs/keputusan/README.md`, `docs/FSD.md` (v0.11), `docs/BRD.md` (v0.6.2), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan (hanya dokumen)
- Perbedaan dokumen vs kode / CLAUDE.md: CLAUDE.md "Catatan yang diketahui" belum menyebut F5b maupun rencana dokumentasi; tidak diubah dokumentator.
- Status: selesai (persetujuan dan pencatatan); T1 berjalan
- Tindak lanjut:
  1. api-dev T1, lalu migrasi ke DB dev (setelah `prisma migrate status` menunjukkan migrasi F5b ada), lalu T2.
  2. Branch ini tidak di-merge ke `main` sebelum F5b; F5b masih menunggu push/PR (jaringan).

### 2026-12-14 — reviewer + api-dev + web-dev + sesi utama + dokumentator — F5b T6: review dan perbaikan, commit `4e70968`
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (tugas T6; bagian "Hasil T6")
- Yang dikerjakan:
  1. Reviewer T6: tidak ada temuan kritis/tinggi. Sedang: S1 (endpoint lama `GET /api/me/profile`, `DELETE` event, `save-teams`, hapus peserta admin, `PUT` event bila `jumlahTim`/formasi/`jenis`/status mundur, plus semua route F5b -> 500 bila migrasi F5b belum ada di DB tujuan, termasuk deploy Preview bila DB-nya belum dimigrasi; bergantung cek T0 `DATABASE_URL` Preview), S2 (`susunRingkasan` di dalam transaksi), S3 (event ber-MOTM tanpa pertandingan bisa kembali ke `draft`/`open`; `tglEvent` bisa dipindah ke masa depan setelah statistik ada). Rendah: R1 tahun 0000-9999, R2 baca GET tanpa transaksi (kosmetik), R3 pilihan tim basi di `SchedulePanel`, R4 form ubah mereset detik. Perlu dicek: P1 pemain ditandai tidak hadir setelah statistiknya tercatat; P2 rekap hanya menghitung pemain di `team_assignments`.
  2. api-dev: S2 (ringkasan dibangun setelah commit dengan client biasa; `buatPertandingan` satu aggregate), S3 bagian status (helper `assertBolehUbahEvent`; `MSG.UPDATE_HAS_MOTM` -> 409), R1 (tahun 2000-2100, `WAKTU_INVALID`).
  3. web-dev: R3 dan R4 (form ubah hanya mengirim field yang berubah; tanpa perubahan tidak ada request).
  4. Sesi utama: terjemahan `UPDATE_HAS_MOTM` di `api.js`; semua `MSG` F5b sudah diterjemahkan.
  5. Tidak diperbaiki: R2 (diterima), S1 (lewat syarat merge), aturan `tglEvent` dan P1 (menunggu pemilik; usulan: `tglEvent` ke masa depan ditolak 409 setelah ada statistik/MOTM; statistik pemain absen dibiarkan dengan peringatan saat konfirmasi kehadiran). P2: belum ditindaklanjuti.
  6. Uji ulang ke DB dev dengan batas transaksi normal 10 s (bukti S2/U1): gagal, DB dev tidak bisa dihubungi (P1001); tidak ada data yang dibuat. Hasil S2 di DB: belum diketahui.
  7. Commit `4e70968` di `feat/pertandingan-f5b` (T3-T6 + perbaikan + docs). Push gagal: github.com tidak terjangkau dari laptop (port 443 timeout); branch belum ada di GitHub, PR belum dibuat.
- File berubah (kode, isi commit `4e70968` menurut `git show --stat`, gabungan T3-T6): `backend/services/eventService.js`, `backend/services/pertandinganService.js`, `backend/tests/pertandinganDb.test.js`, `backend/tests/pertandinganGaps.test.js`, `frontend/src/App.css`, `frontend/src/App.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/EventMatchesPage.jsx`, `frontend/src/EventTeamsPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/api.js`, `backend/public/index.html`, `backend/public/assets/` (`index-CYkvu1mA.js` baru, `index-D2oSOXRZ.js` dihapus, css menjadi `index-DX4cmMFX.css`); juga `docs/` termasuk `docs/keputusan/2026-12-13-statistik-pertandingan.md`
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.10.11), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm test` backend 25 file, 2082 lulus; `npm run lint` dan `npm run build` frontend lulus. Uji browser: belum. Uji DB dev: gagal dijalankan (P1001).
- Perbedaan dokumen vs kode / CLAUDE.md: CLAUDE.md "Catatan yang diketahui" belum menyebut F5b (endpoint, guard 409 termasuk `UPDATE_HAS_MOTM`, aturan `waktuMulai` WIB dan tahun 2000-2100); butuh izin pemilik, tidak diubah dokumentator.
- Status: selesai (T6 + perbaikan); push terblokir (jaringan)
- Tindak lanjut:
  1. Pemilik: putuskan aturan `tglEvent` setelah ada statistik/MOTM dan P1 (pemain absen dengan statistik).
  2. P2 rekap pemain di luar `team_assignments`.
  3. Ulangi uji S2 di DB dev (timeout 10 s) saat DB dev terjangkau.
  4. Push `feat/pertandingan-f5b` dan buat PR saat jaringan pulih (manusia yang merge).
  5. Uji browser T4/T5; T7 dokumentasi akhir; batas id INT4 di service lama; syarat merge no. 1-5 dan 7 (S1, termasuk cek DB Preview T0).
  6. Izin pemilik untuk memperbarui CLAUDE.md dengan catatan F5b.

### 2026-12-14 — sesi utama + web-dev + dokumentator — F5b: uji service di DB dev 19/19 lulus, T4/T5 frontend selesai
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (T2 sub-tugas "Uji di DB dev", T4, T5; T6 berjalan)
- Yang dikerjakan:
  1. Uji service F5b ke branch Neon `dev` (sesi utama, skrip di luar repo, data dummy "Uji F5b"): **19/19 lulus**, sisa data dummy 0. Skenario: round robin 2 putaran + 409 kedua kali; skor dengan gol bunuh diri 2-0; pemain hanya `{ id, nama }`; ganti tim setelah kejadian 409; I1 (jam dan status bisa diubah); I3 (`"2026-12-01 07:30"` = `00:30Z`); `2026-02-30` 400; hapus pertandingan berisi kejadian 409; MOTM create/update via `upsert`; MOTM `""` 400; id > INT4 404; rekap terisi; CHECK `tim_a <> tim_b`, `menit`, assist hanya `gol` menolak; UNIQUE (`event_id`, `urutan`) P2002; FK `Restrict` hapus event P2003; hapus kejadian lalu pertandingan berhasil. Daftar persis 19 baris ada di rencana (bagian "Hasil uji service F5b di DB dev"); CHECK yang diuji langsung baru 3 dari 13.
  2. Temuan U1 (risiko): percobaan pertama gagal P2028 (timeout). Latensi laptop -> Neon us-east-1 sekitar 245 ms per query; satu transaksi tulis F5b menjalankan puluhan query (>10 s, `TX_OPTIONS` `timeout` 10 s), lalu koneksi terputus dan data dummy sempat tertinggal (sudah dibersihkan). Uji ulang memakai timeout lebih panjang **hanya di skrip uji**. Dampak: backend lokal (`npm run dev`) ke Neon bisa membalas 503 untuk tulis F5b. Prod: fungsi Vercel di `iad1` (header `X-Vercel-Id`), dekat DB, diperkirakan aman (belum diukur).
  3. web-dev T4/T5: `EventMatchesPage.jsx` baru di `/events/:id/pertandingan` (semua yang login; tulis hanya admin; round robin 1/2 putaran, jadwal manual, ubah tim/jam dengan tim terkunci bila ada kejadian, tandai selesai/terjadwal, hapus, tambah/hapus gol/kartu sesuai D1, MOTM set/ganti/hapus kirim `null`, rekap pemain, waktu dikirim `+07:00` dan ditampilkan WIB); tautan dari `EventTeamsPage` (simpan/acak dikunci bila ada pertandingan) dan `EventManagementPage` (tombol Pertandingan untuk football dengan tim tersimpan, `closed`/`completed`); `ProfilePage` statistik total + per event; `api.js` 8 fungsi baru + `translateError` semua `MSG` F5b termasuk `CONFLICT`; `App.css` bagian F5b; build disalin ke `backend/public/` (`index-C-fmSCJZ.js`, `index-DX4cmMFX.css`).
- File berubah (kode, belum di-commit; sumber `git status`): `frontend/src/EventMatchesPage.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/EventTeamsPage.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/api.js`, `backend/public/index.html`, `backend/public/assets/` (asset baru; `index-D2oSOXRZ.js` dan `index-DO1tmKvk.css` terhapus dan sudah di-stage). Juga masih belum di-commit dari langkah sebelumnya: `backend/services/pertandinganService.js`, `backend/tests/pertandinganGaps.test.js`.
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.10.10), `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm run lint` dan `npm run build` frontend lulus; `npm test` backend 2056 lulus (dijalankan sesi utama). Uji service DB dev 19/19 lulus. Uji browser: belum.
- Perbedaan dokumen vs kode / CLAUDE.md: (1) CLAUDE.md "Catatan yang diketahui" belum menyebut endpoint dan halaman F5b; tidak diubah dokumentator, dilaporkan. (2) Asset prod `index-D2oSOXRZ.js` (live di prod per catatan README) dihapus dari working copy; wajar untuk build baru, dicatat agar commit menyertakan asset baru.
- Status: selesai (uji DB dev, T4, T5); T6 reviewer sedang berjalan
- Tindak lanjut:
  1. Reviewer T6: nilai U1 (jumlah query per transaksi tulis F5b vs `TX_OPTIONS`); keputusan perbaikan menunggu hasil review.
  2. Celah frontend W1: list event tidak memuat jumlah pertandingan, tombol "Drawing tim" di list tidak dikunci (ditahan `EventTeamsPage` + 409 server).
  3. Celah frontend W2: pemain absen (A9) tidak difilter di dropdown (ditolak server).
  4. Uji browser T4/T5; T7 dokumentasi akhir; batas id INT4 di `eventService`/`registrationService`; syarat merge deploy no. 1-5 dan 7; commit dan PR oleh sesi utama/manusia.

### 2026-12-13 — api-dev + pemilik + dokumentator — F5b: perbaikan temuan T3 no. 1-4, I3 diterapkan, migrasi di DB dev
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (tugas T3 sub-tugas perbaikan, T1 sub-tugas migrasi DB dev)
- Yang dikerjakan:
  1. Temuan 1: `parseWaktuMulai` parse manual; tanggal/jam yang tidak ada -> 400 `WAKTU_INVALID`. Format diterima `YYYY-MM-DD` atau `YYYY-MM-DD[T| ]HH:mm[:ss[.fff]]` + opsional `Z` / `+HH:mm` / `+HHmm`; bentuk seperti `2026-06-08T10` dan `20260608` kini ditolak.
  2. I3: tanpa offset dibaca WIB (+07:00), tidak bergantung TZ server; dites dengan TZ `UTC`, `Asia/Jakarta`, `America/New_York`.
  3. Temuan 2: `MAX_ID` = 2147483647; id path di atas batas -> 404, id body -> 400. Hanya di `pertandinganService`.
  4. Temuan 3: P2002 hanya round robin memakai `MSG.ALREADY_SCHEDULED`; lainnya `MSG.CONFLICT` baru ("The data was changed at the same time. Reload and try again.").
  5. Temuan 4: MOTM `playerId: ""` -> 400 `MOTM_BODY_INVALID`; hanya `null` menghapus.
  6. I1: perilaku sudah sesuai, kini ada tesnya. Satu ekspektasi tes lama diubah: `playerId` `1e21` kini `PLAYER_ID_INVALID` (tetap 400).
  7. DB dev: pemilik mengonfirmasi endpoint (berganti dari yang dicatat sebelumnya) adalah branch Neon `dev`. Migrasi `20261215090000_pertandingan_statistik` diterapkan dengan `npx prisma migrate dev`: berhasil, "Database schema is up to date", tanpa migrasi tambahan, 13 CHECK terpasang (8 di `kejadian_pertandingan`, 5 di `pertandingan`), tabel baru kosong. Host masih lewat pooler, migrasi tetap berhasil.
- File berubah (kode, belum di-commit; sumber `git status`): `backend/services/pertandinganService.js`, `backend/tests/pertandinganGaps.test.js` (baru dari T3, kini ditambah tes perbaikan)
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/FSD.md` (v0.10.9), `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm test` backend 25 file, 2056 tes lulus (dijalankan sesi utama). Lint/build frontend tidak relevan (tanpa perubahan frontend).
- Perbedaan dokumen vs kode / CLAUDE.md: (1) CLAUDE.md "Catatan yang diketahui" belum menyebut endpoint F5b dan aturan `waktuMulai` WIB; tidak diubah dokumentator, dilaporkan. (2) Batas id INT4 belum ada di `eventService` / `registrationService` (risiko 500 tetap ada di endpoint lama).
- Status: selesai (perbaikan T3 + migrasi DB dev); uji service F5b ke DB dev belum
- Tindak lanjut:
  1. web-dev: T4/T5 sedang berjalan (`EventMatchesPage`, tautan, kunci simpan tim, statistik Profil, `translateError` termasuk `MSG.CONFLICT` dan `MOTM_BODY_INVALID`); kirim `waktuMulai` ISO lengkap dengan offset.
  2. Uji service F5b ke DB dev: 13 CHECK, P2003 -> 409, sintaks Prisma, UNIQUE (`event_id`, `urutan`) bersamaan.
  3. Tugas terpisah: batas id INT4 di `eventService` / `registrationService`.
  4. Commit perubahan api-dev oleh sesi utama/manusia; syarat merge deploy no. 1-5 dan 7 tetap terbuka.

### 2026-12-13 — pemilik + dokumentator — F5b: keputusan I1 dan I3 diterima
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (tugas T2/T3, pertanyaan I1 dan I3)
- Yang dikerjakan:
  1. I1 diterima: `waktuMulai` dan `status` pertandingan tetap boleh diubah setelah ada gol/kartu; A3 hanya mengunci ganti `timA` / `timB`. Kode `faeeffa` sudah sesuai.
  2. I3 diterima: `waktuMulai` tanpa offset dibaca sebagai WIB (+07:00), tidak bergantung zona waktu server; input dengan offset dihormati; frontend disarankan mengirim ISO lengkap. Diterapkan api-dev bersama perbaikan temuan T3 no. 1-4.
- File berubah: `docs/keputusan/2026-12-13-statistik-pertandingan.md`, `docs/keputusan/README.md`, `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/FSD.md` (v0.10.8), `docs/progres/LOG.md`
- Tes / lint / build: tidak relevan (hanya dokumen)
- Status: selesai (keputusan dicatat); penerapan I3 di kode: belum diketahui
- Tindak lanjut:
  1. api-dev: terapkan I3 + tes (tanpa offset, `Z`, offset lain) bersama perbaikan temuan T3, lalu lapor ke dokumentator.
  2. web-dev (T4): kirim `waktuMulai` sebagai ISO 8601 lengkap dengan offset.

### 2026-12-13 — penguji — F5b T3: tes celah pertandingan (4 temuan, perbaikan oleh api-dev berjalan)
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (tugas T3)
- Yang dikerjakan:
  1. File tes baru `backend/tests/pertandinganGaps.test.js` (277 tes, mock Prisma + HTTP): akses per peran lewat HTTP, privasi pemain hanya `{ id, nama }`, IDOR dan id aneh, body jahat / tipe salah / field tambahan, urutan `lockEvent` sebelum baca dan transaksi, guard kode lama A13-A15 di bawah lock, skenario balapan, pemetaan galat Prisma (P2002/P2003 -> 409, lainnya -> 500 generik), statistik profil hanya milik akun sendiri.
  2. `ROUTES` di `accessControl.test.js` tidak diubah di T3 (route F5b sudah ditambahkan di T2; `git status` tidak menunjukkan perubahan file itu).
- Temuan:

  | No | Jenis | Temuan | Tindakan |
  | --- | --- | --- | --- |
  | 1 | Bug (rendah) | `waktuMulai` dengan tanggal yang tidak ada (contoh `2026-02-30`) diterima dan bergeser ke 2026-03-02 | api-dev memperbaiki (sedang berjalan); 1 tes sengaja gagal sampai diperbaiki |
  | 2 | Risiko | id > 2147483647 bisa menghasilkan 500 (overflow INT4); pola yang sama sudah ada sebelumnya di `eventService` dan `registrationService` | api-dev menambah batas id hanya di `pertandinganService`; `eventService`/`registrationService` jadi tindak lanjut terpisah |
  | 3 | Minor | Semua P2002 memakai pesan `ALREADY_SCHEDULED`, walau penyebab UNIQUE bisa lain | api-dev memperbaiki (sedang berjalan) |
  | 4 | Minor | `PUT /api/events/:id/motm` dengan `playerId: ""` menghapus MOTM, padahal rencana hanya `null`; `waktuMulai` tanpa zona waktu ditafsirkan menurut zona waktu server | api-dev memperbaiki perilaku `""` (sedang berjalan); zona waktu `waktuMulai` dicatat sebagai pertanyaan terbuka |
- File berubah: `backend/tests/pertandinganGaps.test.js` (baru, belum di-commit)
- Tes / lint / build: `npm test` 2003 lulus, 1 gagal (sengaja, temuan no. 1); `npm run lint` frontend lulus; build frontend: belum diketahui
- Status DB dev: koneksi ke endpoint Neon branch dev (host masih `-pooler`) berhasil; 5 migrasi lama sudah ada, `20261215090000_pertandingan_statistik` belum diterapkan. Menunggu konfirmasi pemilik bahwa endpoint itu branch `dev` dan `-pooler` dihapus dari host. Pemilik memilih opsi A (branch Neon `dev`); SQL Server lokal ditolak (tidak kompatibel dengan skema PostgreSQL); opsi B (PostgreSQL lokal) dibatalkan.
- Status: sebagian (T3 selesai ditulis; menunggu perbaikan temuan 1-4 agar semua tes lulus)
- Tindak lanjut:
  1. api-dev: perbaiki temuan 1-4, lalu `npm test` harus lulus penuh; catat di LOG.
  2. Tugas terpisah: batas id INT4 di `eventService` dan `registrationService`.
  3. Pemilik: jawab I1 (`waktuMulai`/`status` pertandingan boleh diubah setelah ada gol/kartu? rekomendasi: boleh) dan I3 baru (zona waktu `waktuMulai` tanpa offset).
  4. Pemilik: konfirmasi endpoint dev dan host non-pooler, lalu `npx prisma migrate dev` dan uji di DB dev (daftar "Perlu diuji di DB dev" di rencana).

### 2026-12-13 — api-dev + dokumentator — F5b T2 selesai: endpoint jadwal, kejadian, MOTM, statistik profil, guard 409
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (tugas T2)
- Yang dikerjakan:
  1. Route baru di `backend/server.js` (dicek dokumentator): `GET /api/events/:id/pertandingan` (`memberOnly`; `draft` -> 404 untuk member), `POST /api/events/:id/pertandingan`, `POST .../round-robin` (`putaran?: 1|2`; 409 bila sudah ada pertandingan / melebihi 50), `PUT` dan `DELETE .../:pertandinganId` (hapus 409 bila ada kejadian), `POST .../:pertandinganId/kejadian`, `DELETE .../kejadian/:kejadianId`, `PUT /api/events/:id/motm` (`adminOnly`). Semua tulis membalas `{ data: ringkasan }`; galat `{ error }`; id bukan bilangan bulat positif atau milik event lain -> 404; transaksi + `lockEvent`; P2002/P2003 -> 409. Bentuk ringkasan di rencana bagian "Hasil T2" dan FSD 3.11.
  2. `GET /api/me/profile`: statistik per event `{ gol, assist, golBunuhDiri, kartuKuning, kartuMerah, motm: boolean }` + `statistikTotal` (`motm` = jumlah), hanya data diri sendiri (`memberService.js`).
  3. Guard kode lama: `save-teams` 409 bila ada pertandingan (dicek setelah lock); `PUT` event 409 bila ada pertandingan dan `jumlahTim`/formasi/`jenis` berubah atau status ke `draft`/`open`; `DELETE` event 409 bila ada pertandingan/MOTM (P2003 tetap 409 pesan `EVENT_HAS_POINTS`); hapus peserta admin 409 bila event punya pertandingan atau pemain itu MOTM (sesuai A14).
  4. Tes: `tests/pertandinganDb.test.js` (baru), `ROUTES` di `accessControl.test.js` ditambah, mock tes lama diperbarui.
  5. Dokumentator: rencana F5b (Hasil T2, risiko no. 5, syarat merge no. 7, checklist), FSD v0.10.7 (bagian 3.11, update FR-28/FR-29), indeks rencana.
- File berubah (kode, commit lokal `faeeffa`, belum di-push; sumber `git show --stat`): `backend/server.js`, `backend/services/eventService.js`, `backend/services/memberService.js`, `backend/services/pertandinganService.js`, `backend/services/randomizerService.js`, `backend/services/registrationService.js`, `backend/tests/accessControl.test.js`, `backend/tests/eventServiceF3.test.js`, `backend/tests/memberService.test.js`, `backend/tests/pertandinganDb.test.js` (baru), `backend/tests/pointService.test.js`, `backend/tests/pointServiceGaps.test.js`, `backend/tests/registrationService.test.js`, `backend/tests/saveTeams.test.js`, `backend/tests/teamsF5aGaps.test.js`. T1 sudah di-commit `a8f01bb`.
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/rencana/README.md`, `docs/FSD.md` (v0.10.7), `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm test` backend 24 file, 1727 tes lulus (diverifikasi sesi utama; Prisma di-mock). Lint/build frontend tidak relevan (tanpa perubahan frontend).
- Perbedaan dokumen vs kode / desain: (1) **Risiko deploy meluas**: endpoint lama (`/api/me/profile`, `DELETE` event, `PUT` event bila field berisiko berubah, `save-teams`, hapus peserta) kini membaca tabel F5b, jadi 500 bila kode aktif sebelum migrasi diterapkan. Ini bertentangan dengan maksud desain awal (temuan no. 7: MOTM di tabel terpisah agar hanya endpoint F5b terdampak) dan dengan syarat rollback no. 6 ("tabel baru tidak dibaca kode lama" kini hanya benar untuk kode sebelum F5b). (2) Interpretasi I1: A3 ("ubah/hapus pertandingan hanya bila belum punya kejadian") diterapkan hanya untuk ganti `timA`/`timB`; `waktuMulai` dan `status` tetap boleh diubah walau ada kejadian; menunggu konfirmasi pemilik. (3) Pesan galat baru di `pertandinganService.MSG` berbahasa Inggris, belum ada di `translateError` (T5). (4) CLAUDE.md "Catatan yang diketahui" belum menyebut endpoint F5b di level akses; tidak diubah dokumentator, dilaporkan.
- Status: selesai (T2); uji DB dev belum
- Tindak lanjut: (1) pemilik mengonfirmasi I1; (2) setelah migrasi diterapkan di DB dev: uji 13 CHECK menolak, FK `Restrict` -> P2003 -> 409, sintaks Prisma (nested `include`/`select`, `upsert`, `orderBy` array, filter relasi), UNIQUE (`event_id`, `urutan`) saat round robin/buat bersamaan; (3) T3 penguji (sedang berjalan di `backend/tests/`); (4) T5 menambahkan `MSG` ke `translateError`; (5) syarat merge: snapshot Neon prod, bukti log Production `vercel-build: migrate deploy` wajib, migrasi diterapkan sebelum kode F5b melayani trafik (syarat no. 7); (6) push branch dan PR oleh manusia.

### 2026-12-13 — api-dev + dokumentator — F5b T1 selesai: skema, migrasi `pertandingan_statistik`, fungsi murni
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (tugas T1)
- Yang dikerjakan:
  1. `schema.prisma`: model `Pertandingan`, `KejadianPertandingan`, `MotmEvent`; FK `onDelete: Restrict`; relasi balik di `Event` dan `Player` tanpa kolom SQL baru di tabel lama.
  2. Migrasi `20261215090000_pertandingan_statistik` dibuat offline (`prisma migrate diff --from-schema-datamodel/--to-schema-datamodel`): hanya CREATE TABLE/INDEX/ADD CONSTRAINT untuk 3 tabel baru + 13 CHECK manual (jumlah CHECK dicek dokumentator lewat isi file).
  3. `services/pertandinganService.js` (fungsi murni, `MSG` Inggris): `buatJadwalRoundRobin`, `hitungSkor`, `validasiKejadian`, `rekapPemain`, `cekBatasPertandingan`; `tests/pertandinganService.test.js` (45 tes).
  4. Keputusan desain D1-D7 dicatat di rencana: `tim` di kejadian = tim yang dihitung (skor = jumlah gol per `tim`; gol bunuh diri: pemain dari tim lawan; kartu: tim pemain); assist hanya bila pencetak diketahui; gol bunuh diri dan kartu wajib pemain (juga CHECK); setelah konfirmasi kehadiran hanya `hadir === false` ditolak (`null` tidak); pelanggaran batas -> 409; `jumlahTim` 10 x round robin 2 putaran = 90 > batas 50, jadi T2 wajib memanggil `cekBatasPertandingan`.
  5. `prisma generate` selesai setelah sesi utama menghentikan backend lokal miliknya sendiri (`node server.js` port 3001) yang mengunci engine.
  6. DB dev: pemilik membuat branch Neon `dev` dan memasangnya di `backend/.env`. `prisma migrate status` (baca saja, sesi utama) terhubung ke host `-pooler`; 5 migrasi lama ada, hanya `20261215090000_pertandingan_statistik` pending.
- File berubah (kode, belum di-commit): `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261215090000_pertandingan_statistik/migration.sql` (baru), `backend/services/pertandinganService.js` (baru), `backend/tests/pertandinganService.test.js` (baru)
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/rencana/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm test` backend 23 file, 1515 tes lulus (diverifikasi sesi utama). Lint/build frontend tidak relevan (tanpa perubahan frontend).
- Perbedaan dokumen vs kode: (1) cara pembuatan migrasi berbeda dari tabel Tugas (`migrate dev --create-only` di DB dev) karena dibuat offline; dicatat di rencana. (2) Rencana "Model data" belum menyebut CHECK tambahan D2-D4 (kartu wajib pemain, assist butuh pencetak, bunuh diri wajib pemain); kini ada di "Keputusan desain T1". (3) FSD belum diperbarui di entri ini (status fitur tetap [rencana] sampai route T2 ada).
- Status: selesai (T1); penerapan migrasi ke DB dev terblokir menunggu pemilik
- Tindak lanjut: (1) pemilik mengonfirmasi endpoint di `backend/.env` milik branch Neon `dev` (bukan prod) dan mengganti host ke non-pooler, lalu `npx prisma migrate dev` di DB dev; pastikan tidak ada migrasi tambahan yang diminta (cek kecocokan SQL offline); (2) commit T1 oleh manusia/sesi utama; (3) T2 (api-dev) mengikuti D1-D7, terutama `cekBatasPertandingan` untuk round robin; (4) syarat merge deploy no. 1-5 tetap terbuka.

### 2026-12-13 — pemilik + dokumentator — F5b disetujui (semua default Q1-Q13, K1-K2); T1 mulai
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (persetujuan; tugas T1 sedang berjalan)
- Yang dikerjakan:
  1. Pemilik menyetujui rencana F5b pada 2026-12-13 dengan semua default Q1-Q13 (antara lain: statistik/MOTM tanpa poin, round robin + manual, skor dari kejadian `gol`, satu MOTM per event, statistik tidak dikunci, hapus event berjadwal 409, tanpa klasemen).
  2. K1: keputusan aturan simpan tim diterima. K2: keputusan kunci setelah konfirmasi diterima, no. 7 (drawing ulang dibiarkan) dibatasi A15 (`save-teams` 409 bila event punya pertandingan).
  3. Branch `feat/pertandingan-f5b` dibuat dari `docs/rencana-f5b` (`8339f6a`). T1 (skema, migrasi `pertandingan_statistik`, fungsi murni + tes) sedang dikerjakan api-dev.
  4. Catatan T1: SQL migrasi dibuat offline dengan `prisma migrate diff` antar file skema, tanpa koneksi DB, karena belum dipastikan `DATABASE_URL` lokal = DB dev. Ini berbeda dari cara di rencana (`migrate dev --create-only` di DB dev); penerapan ke DB dev dilakukan pemilik. Per `git status` saat entri ini ditulis: `backend/prisma/schema.prisma` berubah dan folder `backend/prisma/migrations/20261215090000_pertandingan_statistik/` baru (belum di-commit, isi belum diperiksa dokumentator).
  5. Dokumentator: keputusan baru `statistik-pertandingan` (Q1-Q13, diterima); dua keputusan lama diberi catatan penerimaan (teks lama tidak dihapus); status persetujuan di rencana F5b, rencana induk, indeks, README, FSD diperbarui.
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md`, `docs/rencana/2026-12-13-drawing-jadwal-statistik.md`, `docs/rencana/README.md`, `docs/keputusan/2026-12-13-statistik-pertandingan.md` (baru), `docs/keputusan/2026-12-13-aturan-simpan-tim.md`, `docs/keputusan/2026-12-13-kunci-setelah-konfirmasi.md`, `docs/keputusan/README.md`, `docs/README.md`, `docs/FSD.md` (v0.10.6), `docs/progres/LOG.md`
- Tes / lint / build: belum diketahui (T1 masih berjalan; tidak dijalankan dokumentator)
- Status: sebagian (rencana disetujui; T1 berjalan, T2-T7 belum mulai)
- Tindak lanjut: (1) api-dev melaporkan hasil T1 (nama folder migrasi, file berubah, hasil `npm test`) ke dokumentator; (2) pemilik menerapkan migrasi ke DB dev (bukan produksi) dan memastikan `DATABASE_URL` lokal = DB dev; (3) karena SQL dibuat offline, CHECK manual dan kecocokan dengan skema perlu diverifikasi saat diterapkan di DB dev (mis. `prisma migrate status` / `migrate dev` tidak meminta migrasi tambahan); (4) syarat merge deploy no. 1-5 tetap terbuka; (5) BRD tidak diubah (tidak ada kebutuhan bisnis baru).

### 2026-12-13 — perencana + dokumentator — Rencana rinci F5b: jadwal pertandingan, skor, statistik, MOTM (menunggu)
- Rencana: rencana/2026-12-13-pertandingan-f5b.md (baru, status **menunggu** persetujuan pemilik; induk: rencana/2026-12-13-drawing-jadwal-statistik.md baris F5b)
- Yang dikerjakan:
  1. Perencana menyusun rencana F5b (Peta fitur 3.1.5, 3.1.6, dampak 3.1.8; BR-13, BR-14, BR-16; FR-27, FR-28, FR-29): migrasi aditif `pertandingan_statistik` (tabel `pertandingan`, `kejadian_pertandingan`, `motm_event`; CHECK manual lewat `migrate dev --create-only` di DB dev; tanpa kolom baru di tabel lama), aturan A1-A16, 9 endpoint (termasuk round robin dan statistik di `GET /api/me/profile`), halaman `EventMatchesPage.jsx` di `/events/:id/pertandingan`, tugas T1-T7, risiko, syarat merge deploy, pertanyaan Q1-Q13 dengan default, dan konfirmasi K1-K2 (keputusan aturan simpan tim; kunci setelah konfirmasi no. 7 dibatasi A15).
  2. Usulan awal di rencana induk (`statistik_pertandingan`, kolom `events.motm_player_id`) digantikan; alasan: kolom baru di `events` membuat semua query `prisma.event` gagal bila migrasi belum jalan.
  3. Dokumentator mengecek ulang temuan kode no. 1-6 dan 8 di branch `docs/rencana-f5b`: tidak ada model tim di `schema.prisma`; `deleteMany` + `createMany` di `randomizerService.js` ~235; `lockEvent` (`registrationService.js` ~273) dan `TX_OPTIONS` (`errors.js` ~33); `updateEvent` (`eventService.js`) masih menerima `jumlahTim`; `adminRemoveParticipant` (`registrationService.js` ~502) menghapus penugasan tim (~307); `translateError` di `frontend/src/api.js`; `render.yaml` `buildCommand: npm install && npm run build`. No. 7 dan 9 (dampak kolom baru, bukti `vercel-build`) dari analisis perencana.
- File berubah (docs): `docs/rencana/2026-12-13-pertandingan-f5b.md` (baru), `docs/rencana/2026-12-13-drawing-jadwal-statistik.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/FSD.md` (v0.10.5), `docs/progres/LOG.md`
- Tes / lint / build: tidak relevan (belum ada kode)
- Status: menunggu persetujuan
- Tindak lanjut: (1) pemilik menyetujui/menolak F5b dan menjawab Q1-Q13, K1-K2; (2) syarat merge: snapshot Neon prod, migrasi diuji di DB dev dan branch Neon dari snapshot prod, bukti log Production `vercel-build: migrate deploy (sumber: ..., pooler: ...)` (dari LOG sebelumnya masih terbuka), status Render; (3) setelah disetujui: branch `feat/pertandingan-f5b`, mulai T1; BRD tidak diubah karena tidak ada kebutuhan bisnis baru (BR-13/14/16 tetap [rencana]/[sebagian]).

### 2026-12-13 — sesi utama + dokumentator — `CLAUDE.md` dan `.env.example` diselaraskan dengan migrasi deploy; PR #18 dan #19 di-merge
- Rencana: rencana/2026-12-13-migrasi-deploy-aman.md (tugas T6; status setelah merge)
- Yang dikerjakan:
  1. PR #18 (`cdc7022`, merge `46999b7`) dan PR #19 (`a650ea3` perbaikan review, merge `8c1da4b`) sudah di-merge ke `main` (sumber: `git log`). Ini mengoreksi teks lama "belum di-merge" / "perbaikan review belum di-commit" di entri bawah dan di README; teks lama dibiarkan, diberi catatan update.
  2. Sesi utama memastikan prod hidup setelah PR #18: `/` dan `/api/config/formations` membalas 200.
  3. Atas izin pemilik 2026-12-13, sesi utama mengubah di branch `docs/claude-md-migrasi` (dari `origin/main` `8c1da4b`, belum di-commit): `CLAUDE.md` bagian Perintah (kalimat lama `npm install --ignore-scripts` + "`postinstall` menjalankan `prisma migrate deploy`" diganti: `npm install` biasa, `postinstall` hanya `prisma generate`; migrasi Vercel hanya lewat `vercel-build` saat `VERCEL_ENV=production` dengan `DIRECT_URL` bila ada; Preview/lokal tidak migrate; Render masih migrate lewat `build`; jangan jalankan `npm run build` di `backend/` lokal) dan `backend/.env.example` (komentar `# DIRECT_URL=`, khusus deploy Vercel Production, kosongkan di lokal). Diverifikasi dokumentator lewat `git diff CLAUDE.md backend/.env.example`.
  4. Dokumentator: T6 `CLAUDE.md` dan `.env.example` dicentang di rencana; status, update risiko, indeks rencana, dan README Risiko no. 10/14 diberi catatan update.
- File berubah (di luar docs, oleh sesi utama, belum di-commit): `CLAUDE.md`, `backend/.env.example`
- File berubah (docs): `docs/rencana/2026-12-13-migrasi-deploy-aman.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak relevan (hanya dokumentasi dan komentar); tidak dijalankan dokumentator
- Perbedaan dokumen vs kode: perbedaan no. 1 dan 2 di entri "Migrasi database hanya di build Production" (`CLAUDE.md` baris 75 basi, `DIRECT_URL` belum di `.env.example`) selesai di branch ini setelah di-commit dan di-merge. Checklist deploy F3 no. 1 (`rencana/2026-12-12-pendaftaran-event.md`) masih belum dicentang, menunggu T0.
- Status: sebagian (T6 lengkap setelah commit/merge branch ini; T0 dan konfirmasi log Production terbuka; hasil T4 belum diketahui)
- Tindak lanjut: (1) commit, PR, dan merge branch `docs/claude-md-migrasi` oleh manusia; (2) pemilik mengonfirmasi log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan melaporkan sumbernya; (3) pemilik menjalankan T0 (Root Directory, env Preview vs Production, host `-pooler`, isi `DIRECT_URL` Production, snapshot Neon); (4) laporkan hasil T4 (log Preview) bila ada.

### 2026-12-13 — api-dev + reviewer + dokumentator — Migrasi database hanya di build Production (`vercel-build`)
- Rencana: rencana/2026-12-13-migrasi-deploy-aman.md (tugas T1, T2, T3, T5; T6 sebagian)
- Izin pemilik 2026-12-13: boleh ubah `vercel.json` dan `postinstall`, serta menambah `vercel-build` (wajib agar migrasi prod tetap jalan). `CLAUDE.md` tidak diizinkan. Default untuk pertanyaan yang belum dijawab: `DIRECT_URL` lewat script dengan fallback `DATABASE_URL` + peringatan; `render.yaml` tidak disentuh; Preview tanpa migrate.
- Yang dikerjakan:
  1. api-dev (`cdc7022`, sudah di-push): `backend/scripts/vercel-build.js` (fungsi murni `planMigration`; migrate hanya `VERCEL_ENV=production`; `DIRECT_URL` bila ada, fallback `DATABASE_URL` + peringatan; URL tidak dicetak; exit code diteruskan), script `"vercel-build"` di `backend/package.json`, `postinstall` hanya `npx prisma generate`, `buildCommand` dihapus dari `vercel.json`, komentar `.github/workflows/ci.yml`, tes `backend/tests/vercelBuild.test.js`.
  2. reviewer: tidak ada bug pasti; script tidak mencetak URL; Prisma sendiri mencetak host/nama DB (bukan password) di log build, sudah terjadi sebelumnya. Keyakinan sedang-tinggi `@vercel/node` memanggil `vercel-build` (dari ingatan kode builder, belum terverifikasi).
  3. Perbaikan dari review (belum di-commit, akan di-push): `VERCEL=1` tanpa `VERCEL_ENV` -> exit 1 dengan pesan aktifkan "Automatically expose System Environment Variables"; prisma dijalankan lewat `process.execPath` + `require.resolve("prisma/build/index.js")` tanpa shell, error hanya mencatat `error.code`/signal; `prisma generate` dijalankan sebelum `migrate deploy` di production; tes tambahan.
  4. Dokumentator: rencana disalin dari `origin/docs/rencana-migrasi-deploy` (belum di-merge ke `main`) lalu diperbarui (status, konfigurasi setelah perubahan, tabel pesan penanda log, jawaban/default pertanyaan, update risiko, checklist).
- Fakta diverifikasi dokumentator dari `git show --stat cdc7022`, `git diff cdc7022~1 cdc7022`, `git diff --stat` (working copy: `backend/scripts/vercel-build.js`, `backend/tests/vercelBuild.test.js`), dan isi `vercel.json`, `backend/package.json`, `backend/vercel.json`, `backend/scripts/vercel-build.js`.
- File berubah (kode): `backend/scripts/vercel-build.js` (baru), `backend/package.json`, `vercel.json`, `.github/workflows/ci.yml`, `backend/tests/vercelBuild.test.js` (baru) di `cdc7022`; `backend/scripts/vercel-build.js` dan `backend/tests/vercelBuild.test.js` diubah lagi (belum di-commit).
- File berubah (docs): `docs/rencana/2026-12-13-migrasi-deploy-aman.md` (baru di branch ini), `docs/rencana/README.md`, `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus. `npm test` backend 22 file, 1470 tes lulus. Uji manual tanpa koneksi DB: `VERCEL_ENV=preview` -> `skip`, exit 0; tanpa env -> `skip`, exit 0; `VERCEL=1` tanpa `VERCEL_ENV` -> ERROR, exit 1. Lint/build frontend: tidak relevan (tanpa perubahan frontend).
- Perbedaan dokumen vs kode (dilaporkan):
  1. `CLAUDE.md` baris 75 masih menulis "`postinstall` menjalankan `prisma migrate deploy`"; di branch ini sudah basi (`postinstall` hanya `prisma generate`). Menunggu izin pemilik; dokumentator tidak mengubah `CLAUDE.md`.
  2. `backend/.env.example` belum memuat `DIRECT_URL` (T6, menunggu).
  3. `backend/package.json` `build` masih `prisma generate && prisma migrate deploy` (dipakai Render); sesuai default "render.yaml tidak disentuh", tetapi Risiko README no. 14 yang menyebut `build` tetap berlaku untuk Render.
  4. Rencana dan entri LOG/README dari branch `docs/rencana-migrasi-deploy` (entri "Rencana migrasi database lebih aman saat deploy (menunggu)" dan "Insiden deploy Vercel PR #16") belum ada di branch ini. File `docs/rencana/2026-12-13-migrasi-deploy-aman.md` ada di kedua branch, dan `docs/README.md`, `docs/rencana/README.md`, `docs/progres/LOG.md` diubah di kedua branch: kemungkinan konflik saat merge. Saat menyelesaikan konflik, simpan gabungan: entri LOG kedua branch dipertahankan, dan untuk file rencana pakai versi branch ini (lebih baru).
- Status: sebagian (T1-T3, T5 selesai; T0, T4 menunggu pemilik; T6 sebagian)
- Tindak lanjut: (1) commit dan push perbaikan review; (2) pemilik menjalankan T0 (Root Directory, `DATABASE_URL` Preview vs Production, error asli PR #16, isi `DIRECT_URL` Production, snapshot Neon); (3) T4: log build Preview harus memuat `vercel-build: skip migrate (VERCEL_ENV=preview)` sebelum merge; (4) PR ke `main`, review dan merge oleh manusia; (5) setelah merge, cek log Production memuat `vercel-build: migrate deploy (sumber: ...)`; (6) izin pemilik untuk `CLAUDE.md` baris 75 dan `DIRECT_URL` di `backend/.env.example`.
### 2026-12-13 — perencana + dokumentator — Rencana migrasi database lebih aman saat deploy (menunggu)
- Rencana: rencana/2026-12-13-migrasi-deploy-aman.md (baru, status **menunggu** persetujuan pemilik; mengubah `vercel.json` dan script `backend/package.json`, yang menurut `CLAUDE.md` butuh izin)
- Yang dikerjakan: rencana T0-T6 dicatat: T0 pra-cek dashboard oleh pemilik (Root Directory, `DATABASE_URL` Preview vs Production + host `-pooler`, log build PR #16, `DIRECT_URL` Production, snapshot); T1 `backend/scripts/vercel-build.js` + script `vercel-build` (migrate hanya `VERCEL_ENV=production`, `DIRECT_URL` dengan fallback `DATABASE_URL` + peringatan, tanpa mencetak URL, fungsi murni `planMigration` diuji di `backend/tests/vercelBuild.test.js`); T2 `postinstall` hanya `prisma generate`; T3 hapus `buildCommand` `vercel.json`; T4 verifikasi Preview via log; T5 reviewer; T6 dokumentasi. Enam pertanyaan untuk pemilik dicatat di file rencana. Checklist deploy F3 no. 1 dan README Risiko no. 10/14 ditautkan ke rencana ini.
- Fakta diverifikasi dokumentator dari repo `7a8a6d9`: `vercel.json` root punya `buildCommand` dengan `prisma migrate deploy` + `builds` legacy `@vercel/node`; `backend/vercel.json` ada (tanpa `buildCommand`); `backend/package.json` `postinstall` dan `build` sama-sama `prisma generate && prisma migrate deploy`; `render.yaml` `rootDir: backend` dengan DB Render sendiri; `schema.prisma` tanpa `directUrl`; `backend/scripts/` belum ada.
- File berubah: hanya `docs/` (lihat entri insiden di bawah); tidak ada perubahan kode.
- Tes / lint / build: tidak relevan (belum ada kode)
- Status: menunggu persetujuan
- Tindak lanjut: pemilik menjawab pertanyaan no. 1-6 dan menjalankan T0; tanpa izin, T1-T3 tidak dikerjakan.

### 2026-12-13 — sesi utama + dokumentator — Insiden deploy Vercel PR #16 gagal; sidebar dan `/results` adminOnly live di prod
- Rencana: rencana/2026-12-13-sidebar-menu.md (penutup: commit/PR/merge); rencana/2026-12-13-migrasi-deploy-aman.md (pemicu)
- Yang dikerjakan:
  1. PR #15 (`75a5020`, 22:16 +0700) dan PR #16 (`7a8a6d9`, 22:19 +0700) di-merge ke `main` oleh pemilik. PR #16 hanya mengubah `frontend/src/App.jsx`, `backend/public/` (bundel `index-D1hsqd23.js` -> `index-D2oSOXRZ.js`), dan `docs/`.
  2. Deploy Vercel untuk PR #16 gagal; pemilik menekan Redeploy tanpa perubahan dan berhasil.
  3. Sesi utama memverifikasi prod kini menyajikan `index-D2oSOXRZ.js` (= `main` `7a8a6d9`); sebelumnya `index-D1hsqd23.js` (PR #15). Jadi sidebar, menu Results disembunyikan untuk member, dan route `/results` `adminOnly` sudah live di prod.
  4. Log error build gagal tidak terlihat. Baris yang terlihat hanya peringatan: `builds` di `vercel.json` membuat Build Settings dashboard tidak berlaku; `engines` node `>=18.0.0` auto-upgrade; `npm warn Unknown env config "cache-dir"` (sumber tidak ditemukan di `.npmrc`/env Windows di laptop; tidak berbahaya).
  5. Penyebab: belum diketahui. Dugaan (belum terbukti): tabrakan advisory lock `prisma migrate deploy` (P1002) antar build bersamaan.
  6. Sesi utama: `/api/points/leaderboard` di prod membalas 401, jadi kode F4 berjalan di prod; keberadaan tabel migrasi F4 di DB prod belum dibuktikan.
- Perbedaan dokumen vs kode (dilaporkan):
  1. Rencana sidebar, `docs/README.md`, dan indeks rencana menulis T6 "belum di-commit"; kenyataannya sudah di-commit `f540a0b` dan di-merge (PR #16). Dikoreksi lewat catatan update.
  2. `CLAUDE.md` bagian Perintah dan "Install dependency backend" menyebut `postinstall` menjalankan `prisma migrate deploy`; benar untuk kode saat ini, perlu diubah bila rencana migrasi deploy disetujui (T6, atas izin pemilik). Dokumentator tidak mengubah `CLAUDE.md`.
- File berubah (docs): `docs/rencana/2026-12-13-migrasi-deploy-aman.md` (baru), `docs/rencana/README.md`, `docs/rencana/2026-12-13-sidebar-menu.md`, `docs/rencana/2026-12-12-pendaftaran-event.md`, `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan dokumentator (hasil T6 sidebar: lihat entri "Route `/results` khusus admin" di bawah)
- Status: selesai (sidebar live); penyebab insiden belum diketahui
- Tindak lanjut: uji login sungguhan di prod (admin 7 menu, member 4 menu, member ke `/results` diarahkan ke `/events`); log error asli build PR #16 (T0c rencana migrasi deploy).

### 2026-12-13 — sesi utama + dokumentator — Route `/results` khusus admin
- Rencana: rencana/2026-12-13-sidebar-menu.md (tugas T6, baru); rencana/2026-12-13-penutupan-drawing-event.md (tugas T3)
- Yang dikerjakan: keputusan pemilik 2026-12-13 atas opsi lanjutan di `keputusan/2026-12-13-menu-results-member.md`: route `/results` dijadikan `<ProtectedRoute adminOnly>` di `frontend/src/App.jsx`. Member yang membuka `/results` diarahkan ke `homeFor(member)` = `/events`; admin tetap di `/results`. Akses server tidak berubah (`POST /api/randomize` sudah admin). Dokumentator: keputusan (bagian "Keputusan lanjutan", status diterima), indeks keputusan (item ditunda ditandai diputuskan), rencana sidebar T6 [x] + pertanyaan no. 4 terjawab, rencana penutupan T3 (sub-tugas route [x], sub-tugas baru pembersihan [ ]), FSD v0.10.4 (1.2a, 1.5, 6.5: hak akses halaman `/results` = admin), PER-FITUR A.2 baris 4 (peran `/results`: admin saja) + A.4 + temuan 15 + keputusan 18 + riwayat, `docs/README.md`, indeks rencana. Fakta diverifikasi dari `git diff frontend/src/App.jsx` (baris 253), `ProtectedRoute` (`App.jsx` baris 97-98), `ResultsPage.jsx` baris 61, 85, 106, `git show --stat 29eeaa5`, dan isi `backend/public/assets/`.
- Perbedaan dokumen vs kode (dilaporkan):
  1. Dokumen menulis perubahan T5 (menu Results disembunyikan) "belum di-commit"; kenyataannya sudah di-commit `29eeaa5`. Dikoreksi lewat catatan update, teks lama tidak dihapus.
  2. Header FSD menulis Versi 0.10.2 padahal riwayat sudah 0.10.3; kini 0.10.4.
  3. `CLAUDE.md` "Catatan yang diketahui" tidak menyebut hak akses halaman frontend; tidak perlu diubah. Dokumentator tidak mengubah `CLAUDE.md`.
- File berubah (kode, oleh sesi utama, belum di-commit): `frontend/src/App.jsx` (route `/results` `adminOnly`), `backend/public/index.html`, `backend/public/assets/index-D2oSOXRZ.js` (baru), `backend/public/assets/index-D1hsqd23.js` (dihapus); CSS tetap `index-DO1tmKvk.css`.
- File berubah (docs): `docs/keputusan/2026-12-13-menu-results-member.md`, `docs/keputusan/README.md`, `docs/rencana/2026-12-13-sidebar-menu.md`, `docs/rencana/2026-12-13-penutupan-drawing-event.md`, `docs/rencana/README.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus (sesi utama): `npm run lint` lulus, `npm run build` lulus, `npm test` backend 21 file, 1435 tes lulus. Cek Edge headless (sesi palsu, API dimatikan, tanpa DB): member ke `/results` berakhir di `/events`; admin tetap di `/results`.
- Status: selesai (route); T3 rencana penutupan tetap sebagian
- Tindak lanjut: (1) bersihkan cabang tampilan member yang kini tidak terjangkau di `ResultsPage.jsx` (`isAdmin ? ... : ...` sekitar baris 85, `isAdmin &&` sekitar baris 106) bersama kondisi mati `if (i < 7)` (baris 61); (2) commit T6, PR ke `main`, review dan merge oleh manusia; (3) uji login sungguhan ke backend (DB dev).

### 2026-12-13 — dokumentator — Keputusan menu Results untuk member ditutup
- Rencana: rencana/2026-12-13-sidebar-menu.md (tugas T5, baru); rencana/2026-12-13-penutupan-drawing-event.md (tugas T3, bagian menu)
- Yang dikerjakan: keputusan baru `keputusan/2026-12-13-menu-results-member.md` (diterima); indeks keputusan (baris baru, item ditunda ditandai diputuskan, item ditunda baru "route `/results` `adminOnly`?"); rencana sidebar T5 + pertanyaan no. 4 + riwayat; rencana penutupan T3 dipecah (menu [x], `if (i < 7)` [ ]) dan pertanyaan no. 4 terjawab; FSD v0.10.3 (1.5: member 4 item); `docs/README.md`, indeks rencana, PER-FITUR (A, temuan 15, keputusan 18) diberi catatan. Fakta diverifikasi dari `git diff frontend/src/App.jsx`, `App.jsx` baris 251-254 (route `/results` tanpa `adminOnly`), `ResultsPage.jsx` baris 45 dan 61, dan isi `backend/public/assets/`.
- Perbedaan dokumen vs kode (dilaporkan):
  1. Rencana sidebar, `docs/README.md`, dan indeks rencana menulis T1-T4 "di-stage, belum di-commit"; kenyataannya sudah di-commit `fec336f`. Dikoreksi lewat catatan update, teks lama tidak dihapus.
  2. Rencana sidebar "Hasil" no. 4 dan LOG entri web-dev di bawah menulis "member 5 item": benar sebelum T5, kini 4 item.
  3. Rencana penutupan T3 merujuk "menu baris 116"; kini menu ada di blok `NavLink` sidebar `App.jsx` (sekitar baris 334-339).
  4. Peta fitur dan "Catatan yang diketahui" di `CLAUDE.md` tidak menyebut menu per peran; tidak perlu diubah. Dokumentator tidak mengubah `CLAUDE.md`.
- File berubah (kode, oleh sesi utama, belum di-commit): `frontend/src/App.jsx` (`NavLink` `/results` dibungkus `isAdmin &&` + komentar), `backend/public/index.html`, `backend/public/assets/index-D1hsqd23.js` (baru), `backend/public/assets/index-hvo9Gr5b.js` (dihapus); CSS tetap `index-DO1tmKvk.css`. Route `/results` tidak diubah.
- File berubah (docs): `docs/keputusan/2026-12-13-menu-results-member.md` (baru), `docs/keputusan/README.md`, `docs/rencana/2026-12-13-sidebar-menu.md`, `docs/rencana/2026-12-13-penutupan-drawing-event.md`, `docs/rencana/README.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: lulus (sesi utama): `npm run lint` lulus, `npm run build` lulus, `npm test` backend 21 file, 1435 tes lulus
- Status: selesai (menu); T3 rencana penutupan sebagian (`if (i < 7)` masih terbuka)
- Tindak lanjut: pemilik memutuskan apakah route `/results` dijadikan `adminOnly`; hapus `if (i < 7)` di `ResultsPage.jsx`; commit perubahan T5, PR ke `main`, uji login sungguhan (member melihat 4 menu).

### 2026-12-13 — dokumentator — Dokumentasi navigasi sidebar
- Rencana: rencana/2026-12-13-sidebar-menu.md (tugas T4, bagian dokumentasi)
- Yang dikerjakan: file rencana baru (disetujui, T1-T4 dicentang); baris baru di indeks rencana dan `docs/README.md`; FSD v0.10.2 catatan navigasi sidebar di 1.5; keputusan ditunda "menu Results untuk member" di indeks keputusan; catatan UI di PER-FITUR bagian A tanpa mengubah angka. Fakta diverifikasi dari `git diff --cached` dan `App.jsx` (`SIDEBAR_HIDDEN_KEY = "sidebarHidden"`, state `mobileOpen`, `NavLink`, `aria-label` "Buka menu"/"Tutup menu") serta `App.css` (`max-width: 1280px` di `.app-main`, `@media (max-width: 768px)`).
- Perbedaan dokumen vs kode (dilaporkan):
  1. PER-FITUR temuan 15 dan rencana penutupan T3 merujuk `App.jsx` baris 116 untuk menu Results; setelah branch ini di-merge, menu ada di blok `NavLink` sidebar (sekitar baris 334 di working copy). Dicatat di PER-FITUR, teks lama tidak diubah.
  2. FSD 1.5 baris `App.jsx` masih menyebut label "(Admin)"/"(Member)" di header; kini label peran ada di kaki sidebar. Dicatat lewat v0.10.2, teks lama tidak dihapus.
- File berubah: `docs/rencana/2026-12-13-sidebar-menu.md` (baru), `docs/rencana/README.md`, `docs/FSD.md`, `docs/README.md`, `docs/keputusan/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan dokumentator (hasil web-dev dicatat di entri bawah)
- Status: selesai
- Tindak lanjut: lihat entri web-dev/reviewer di bawah.

### 2026-12-13 — web-dev + reviewer — Menu atas diganti sidebar kiri yang bisa disembunyikan
- Rencana: rencana/2026-12-13-sidebar-menu.md (tugas T1-T4); disetujui pemilik 2026-12-13 dengan default: sidebar hilang penuh saat di-hide, label menu tetap, menu "Results" tetap tampil untuk member (keputusan menu Results masih terbuka).
- Yang dikerjakan:
  1. T1: sidebar kiri dengan `NavLink` (menu aktif ditandai); `/login` tanpa sidebar. Logika menu per peran dan `mustChangePassword` tidak berubah.
  2. T2: tombol ☰ hide/show; preferensi desktop di `localStorage` `sidebarHidden`.
  3. T3: HP ≤ 768px: tertutup default, overlay saat ☰, tertutup saat navigasi, klik backdrop, atau Escape.
  4. T4: build frontend disalin ke `backend/public/`; review.
  5. Perbaikan dari reviewer: (1) overlay HP terbuka lagi setelah logout/login, Back/Forward, resize: diganti boolean `mobileOpen` yang di-reset saat pindah halaman/logout/ganti mode; (2) rata teks konten sempat berubah ke kiri: dikembalikan rata tengah; (3) batas lebar 1280px sempat hilang: dikembalikan di `.app-main`; plus `.login-card` `box-sizing: border-box`, fokus pindah ke menu saat overlay dibuka dan kembali ke ☰ setelah Escape, `aria-label` "Buka menu"/"Tutup menu".
  6. Reviewer: tidak ada masalah keamanan. Saran tidak dikerjakan: focus trap/`inert` saat overlay terbuka; ikon tab `/vite.svg` tidak ada (sudah ada sebelumnya).
- File berubah: `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/index.css`, `backend/public/index.html`, `backend/public/assets/index-hvo9Gr5b.js` (baru), `backend/public/assets/index-DO1tmKvk.css` (baru), `backend/public/assets/index-sXXLjGwz.js` dan `index-Gz-dosoG.css` (dihapus). Semua di-stage di branch `feat/sidebar-menu` (dari `origin/main` = `c1c28d2`), belum di-commit.
- Tes / lint / build: lulus. `npm run lint` 0 error/warning; `npm run build` berhasil; `npm test` backend 21 file, 1435 tes lulus. Cek visual sesi utama (Edge headless + emulasi perangkat, data API dimatikan, sesi palsu, tanpa DB): sidebar desktop terbuka/tersembunyi, menu admin 7 item vs member 5 item, menu aktif ditandai, HP 390px tertutup default dan overlay saat ☰, login HP tanpa overflow (`scrollWidth` = 390).
- Status: selesai (menunggu commit, PR, dan merge oleh manusia)
- Tindak lanjut: uji dengan login sungguhan ke backend (DB dev); keputusan menu Results untuk member; pertimbangkan focus trap/`inert` dan ikon tab.

### 2026-12-13 — dokumentator — Rencana penutupan drawing per event dicatat; PER-FITUR v4
- Rencana: rencana/2026-12-13-penutupan-drawing-event.md (tugas T6, sebagian: PER-FITUR v4)
- Yang dikerjakan:
  1. File rencana baru (status menunggu), indeks rencana dan `docs/README.md` diperbarui.
  2. PER-FITUR v4 dari `origin/main` = `8eb8ca7`: 3.1.4 80 -> 100 [ada] (U dan T 0,5 -> 1); 3.1.8 tetap 50 (hasil drawing kini tersimpan dan terlihat, tetapi pencarian, jadwal, skor, statistik belum); modul 3 61 -> 63; total tetap 65 (1830/28 = 65,4). Temuan lama 1, 2, 5, 11 teratasi; temuan 15 baru (menu Results member, `if (i < 7)`); keputusan no. 15-19 baru.
  3. FSD v0.10.1: catatan bahwa F5a sudah di `main` (PR #12, `ce78924`); status FR tidak berubah.
  4. Verifikasi dari kode `8eb8ca7` (bukan hanya ringkasan): `api.js` `saveEventTeams` baris 457; route `/events/:id/tim` `App.jsx` baris 170-176; `randomizerService.js` `cadangan` baris 98-128; tidak ada cek `kehadiranDikonfirmasiPada` di `randomizerService.js`; `ResultsPage.jsx` baris 61 `if (i < 7)` di dalam `for (i < 5)`; `npx vitest run`: 21 file, 1435 tes lulus.
- Perbedaan dokumen vs kode (dilaporkan):
  1. PER-FITUR v3 (dari `8dab262`) di-merge lewat PR #13 setelah F5a (PR #12) masuk `main`, jadi sudah usang saat merge (3.1.4 tertulis 80% dan "save-teams tidak dipanggil UI"). Dikoreksi di v4.
  2. FSD 3.10 dan FR-25/26/61 masih menulis "branch `feat/teams-f5a`, belum di `main`"; dikoreksi lewat catatan v0.10.1 (teks lama tidak dihapus).
  3. Peta fitur `CLAUDE.md`: modul 2 masih [sebagian] padahal 2.1-2.5 [ada]. Dokumentator tidak mengubah `CLAUDE.md` (pertanyaan terbuka no. 6 rencana penutupan).
  4. Tugas T1 rencana (tes "tidak ada peserta hilang") tampaknya sudah tercakup: `randomizerService.test.js` baris 62, `teamsF5aGaps.test.js` baris 814 dan 886.
- File berubah: `docs/rencana/2026-12-13-penutupan-drawing-event.md` (baru), `docs/rencana/README.md`, `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`, `docs/FSD.md`, `docs/README.md`
- Tes / lint / build: `npx vitest run` di `backend/` lulus (21 file, 1435 tes, `8eb8ca7`); lint/build frontend tidak dijalankan dokumentator
- Status: selesai
- Tindak lanjut: pemilik menjawab 7 pertanyaan terbuka rencana penutupan; setelah disetujui, T1-T5 dijalankan dan dicatat.

### 2026-12-13 — perencana — Rencana penutupan "perbaiki simpan dan tampil hasil drawing per event"
- Rencana: rencana/2026-12-13-penutupan-drawing-event.md (semua tugas)
- Yang dikerjakan: menelaah permintaan pemilik terhadap kode `8eb8ca7`. Kesimpulan (diverifikasi sesi utama): temuan lama 1 (`save-teams` tidak dipanggil UI), 2 (`ResultsPage` format generik untuk event), 3 (acak ulang generik), 4 (pemain hilang saat tim penuh) sudah ditangani F5a (PR #12, `ce78924`); tidak perlu migrasi. Disusun rencana penutupan T1-T6: T1 tes regresi bila belum ada, T2 uji browser checklist F5a di DB dev, T3 (opsional) menu Results member + hapus `if (i < 7)`, T4 (bersyarat) kunci acak/simpan 409 setelah konfirmasi kehadiran, T5 review, T6 dokumentasi.
- File berubah: tidak ada (perencanaan)
- Tes / lint / build: sesi utama: `npm test` backend di `8eb8ca7` 21 file, 1435 tes lulus
- Status: selesai (rencana menunggu persetujuan pemilik)
- Tindak lanjut: pemilik menjawab pertanyaan terbuka (setuju penutupan; kunci setelah konfirmasi; 4 default aturan simpan tim; menu Results member; riwayat versi drawing; selaraskan `CLAUDE.md`; status deploy F5a + snapshot DB).

### 2026-12-13 — dokumentator — Dokumentasi hasil F5a (drawing dan hasil tim per event)
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T7)
- Yang dikerjakan:
  1. Rencana F5: T1-T7 dicentang dengan commit; ringkasan kontrak akhir; checklist deploy F5a no. 1-7 (merge F4 dulu, env Preview Vercel, query read-only DB dev untuk formasi null/rusak, posisi non-standar di `team_assignments`, warna aktif vs `jumlahTim` maksimum, uji manual admin/member dummy).
  2. Keputusan baru `keputusan/2026-12-13-aturan-simpan-tim.md` (diusulkan, empat default Claude); keputusan status setelah simpan tim diberi konsekuensi no. 4-6 (draft jadi terlihat member); indeks keputusan dan rencana diperbarui.
  3. FSD v0.10: FR-25, FR-26, FR-61 [ada] di branch `feat/teams-f5a`; bagian 3.10 baru (kontrak randomize/save-teams, 14 pesan galat, cadangan, hapus peserta menghapus penugasan tim, halaman); 6.2 per event no. 5-8; catatan 3.7 teratasi; koreksi 5.1. README: status, rencana aktif, risiko no. 17-18, keputusan no. 16.
  4. CLAUDE.md (atas permintaan agen utama): Peta fitur 3.1.4 diberi rincian F5a; Catatan yang diketahui: butir baru "Drawing tim (F5a)".
- Perbedaan dokumen vs kode (dilaporkan):
  1. Rencana F5a menulis respons `save-teams` `{ data: assignments[] }` dan galat "400/409"; di kode `data` = format `GET /teams` dan semua galat validasi 400.
  2. Rencana menulis kapasitas "formasi x jumlah tim"; implementasi awal (`aa64523`) masih memakai kolom `jumlah*`, baru disamakan dengan formasi di `66a34ce`.
  3. Cadangan di respons API tidak membawa field alasan; alasan disusun di frontend dari `posisiUntukEvent`.
  4. Dokumen rencana dan keputusan F5a awal ikut ter-commit di `aa64523` (commit api-dev), bukan commit dokumentasi terpisah.
  5. BRD tidak diubah: BR-12 sudah [ada] sejak v0.1, tidak ada kebutuhan bisnis baru.
- File berubah: `docs/rencana/2026-12-13-drawing-jadwal-statistik.md`, `docs/rencana/README.md`, `docs/keputusan/2026-12-13-aturan-simpan-tim.md` (baru), `docs/keputusan/2026-12-13-status-setelah-simpan-tim.md`, `docs/keputusan/README.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/LOG.md`, `CLAUDE.md`
- Tes / lint / build: tidak dijalankan dokumentator; hasil agen: 1435 tes lulus (21 file, 0 skip), lint 0/0, build sukses
- Status: selesai
- Tindak lanjut: pemilik menjawab keputusan aturan simpan tim, merge F4, cek env Preview Vercel, jalankan checklist deploy F5a, uji browser, lalu PR F5a.

### 2026-12-13 — api-dev — Perbaikan review F5a backend (`66a34ce`)
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T1, T2, perbaikan pasca-review T6 dan temuan T3)
- Yang dikerjakan:
  1. `req.body || {}` di `save-teams` dan route tulis lain; tanpa body -> 400, bukan 500 (bug penguji).
  2. Hapus peserta oleh admin dan `cancelSelf` menghapus penugasan tim pemain itu di transaksi yang sama; `adminRemoveParticipant` membaca peserta setelah `lockEvent` (bug penguji; keputusan default Claude, dicatat di `keputusan/2026-12-13-aturan-simpan-tim.md` no. 4).
  3. `assertDrawable` dan kapasitas randomize memakai formasi lewat `footballLayout` (sumber sama dengan kuota; reviewer S2). Akibat: event football lama dengan formasi null/rusak ditolak 400.
  4. `formatTeams` tahan posisi tak dikenal (reviewer R3).
- File berubah: `backend/server.js`, `backend/services/randomizerService.js`, `backend/services/registrationService.js`, `backend/tests/accessControl.test.js`, `backend/tests/pointService.test.js`, `backend/tests/pointServiceGaps.test.js`, `backend/tests/randomizerService.test.js`, `backend/tests/registrationService.test.js`, `backend/tests/saveTeams.test.js`, `backend/tests/teamsF5aGaps.test.js`
- Tes / lint / build: lulus (1435 tes / 21 file, 0 skip; lint 0/0; build sukses)
- Status: selesai
- Tindak lanjut: query read-only di DB dev untuk event dengan formasi null/rusak (checklist deploy F5a no. 3).

### 2026-12-13 — web-dev — Perbaikan review F5a frontend (`1eb8ee5`)
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T4, T5, perbaikan pasca-review T6)
- Yang dikerjakan: dialog konfirmasi simpan juga untuk `draft`/`open` (pendaftaran ditutup; draft jadi terlihat member; S1); daftar "Peserta tanpa tim" untuk admin (S3); "Buka Pendaftaran" disembunyikan bila sudah ada tim (R2); peringatan bila warna aktif kurang dari `jumlahTim` (R1); posisi non-standar tetap dirender (R3).
- File berubah: `frontend/src/EventTeamsPage.jsx`, `frontend/src/EventManagementPage.jsx`, bundel `backend/public/`
- Tes / lint / build: lint 0/0, build sukses
- Status: selesai
- Tindak lanjut: uji browser.

### 2026-12-13 — reviewer — Review F5a
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T6)
- Yang dikerjakan: review keamanan, validasi, privasi, lock. Tidak ada temuan kritis/tinggi.
  1. Sedang: S1 simpan pada `draft` membuat event terlihat member tanpa konfirmasi (`1eb8ee5`); S2 kapasitas randomize dari kolom `jumlah*` berbeda dengan kuota (formasi) (`66a34ce`); S3 peserta tanpa tim tidak terlihat (`1eb8ee5`).
  2. Rendah: R1 warna aktif < `jumlahTim` (`1eb8ee5`); R2 tombol Buka Pendaftaran menyesatkan setelah tim disimpan (`1eb8ee5`); R3 posisi lama non-standar (`1eb8ee5`, `66a34ce`); R4 pemain nonaktif ikut diacak (dibiarkan); R6 performa `GET /teams` (dibiarkan).
- File berubah: tidak ada (review)
- Tes / lint / build: tidak tercatat terpisah
- Status: selesai
- Tindak lanjut: R4, R6 dibiarkan; simpan pada draft masuk keputusan diusulkan.

### 2026-12-13 — penguji — Tes F5a (`fb19223`)
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T3)
- Yang dikerjakan: 90 tes baru: matriks akses route drawing (`noHp` tidak bocor), race simpan tim vs pendaftaran, body jahat (termasuk `__proto__`), properti 500 kasus `distributeByPot` dan 200 event acak, interaksi dengan F4.
- Bug ditemukan: (1) `save-teams` tanpa body -> 500; (2) peserta yang dihapus setelah simpan tetap ada di tim, dan peserta dibaca sebelum lock. Keduanya diperbaiki `66a34ce`.
- File berubah: `backend/tests/accessControl.test.js`, `backend/tests/teamsF5aGaps.test.js` (baru)
- Tes / lint / build: tes baru menangkap 2 bug di atas (lulus setelah `66a34ce`)
- Status: selesai
- Tindak lanjut: -

### 2026-12-13 — web-dev — Halaman tim per event (`4ed9c76`)
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T4, T5)
- Yang dikerjakan: `EventTeamsPage` di `/events/:id/tim`: admin Acak / Acak ulang -> pratinjau "Belum disimpan", cadangan dengan alasan, "Simpan hasil" dengan dialog; member melihat hasil tersimpan hanya-baca atau "Tim belum diumumkan". Tombol "Drawing tim" dan "Lihat tim" di `EventManagementPage`; "Simpan & Randomize" menjadi "Simpan & Drawing tim" -> `/events/:id/tim`; `ResultsPage` hanya generik; tautan "Lihat tim" di Profil Saya; fungsi API di `api.js`.
- File berubah: `frontend/src/EventTeamsPage.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/ResultsPage.jsx`, `frontend/src/api.js`, bundel `backend/public/`
- Tes / lint / build: lint dan build lulus (rincian angka: belum diketahui)
- Status: selesai
- Tindak lanjut: perbaikan review di `1eb8ee5`; uji browser.

### 2026-12-13 — api-dev — Backend F5a (`aa64523`)
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (tugas T1, T2)
- Yang dikerjakan:
  1. `distributeByPot` menaruh pemain ke tim yang masih ada tempat dengan isi paling sedikit; sisa + peserta tanpa posisi valid = `cadangan`.
  2. `POST /api/events/:id/randomize` -> `{ teams, cadangan }` tanpa `noHp` (pemain `{ id, nama, skillPot, posisiDefault }`; cadangan + `posisiUntukEvent`).
  3. `save-teams` divalidasi ketat setelah `lockEvent` (jumlah tim = `jumlahTim`, `teamId` 1..n unik, warna 1-30 unik, posisi GK/DEF/MID/FW, pemain harus peserta dan unik, minimal satu pemain, `P2003` -> 400); status `draft`/`open` -> `closed`, `closed`/`completed` tetap; respons = format `GET /teams`. Komentar `pointService.js` diperbarui.
- File berubah: `backend/server.js`, `backend/services/randomizerService.js`, `backend/services/pointService.js`, `backend/tests/accessControl.test.js`, `backend/tests/eventServiceF3.test.js`, `backend/tests/randomizerService.test.js`, `backend/tests/saveTeams.test.js` (baru); commit ini juga memuat dokumen rencana/keputusan F5a awal di `docs/`
- Tes / lint / build: lulus (angka per commit: belum diketahui)
- Status: selesai
- Tindak lanjut: perbaikan review di `66a34ce`.

### 2026-12-13 — perencana + pemilik — Rencana F5 (drawing, jadwal, statistik) dan keputusan F5a
- Rencana: rencana/2026-12-13-drawing-jadwal-statistik.md (F5a T1-T7)
- Yang dikerjakan:
  1. Perencana memecah F5: F5a drawing dan hasil tim per event (tanpa migrasi) **disetujui pemilik 2026-12-13**; F5b jadwal + skor + statistik + MOTM (tabel aditif `pertandingan`, `statistik_pertandingan`, `events.motm_player_id`; `save-teams` 409 bila sudah ada pertandingan) dan F5c link dokumentasi + pencarian riwayat + detail event (`dokumentasi_event`; hanya `https`, maks. 2048, tanpa upload) masih usulan.
  2. Temuan kode dasar F5a: `save-teams` tidak dipanggil UI; `ResultsPage` membaca format generik dan "acak ulang" memanggil pengacakan generik; `saveTeamAssignments` percaya body klien (`{ teams: [] }` menghapus semua assignment dan set `completed`, `playerId`/duplikat/posisi tidak dicek, `P2003` jadi 500); `distributeByPot` membuang pemain walau tim lain masih ada tempat; `randomizeEvent` mengirim `noHp`. Dicek dokumentator terhadap `a1e99df` (lokasi kode cocok).
  3. Keputusan pemilik: `keputusan/2026-12-13-status-setelah-simpan-tim.md` (`draft`/`open` -> `closed`, admin menandai `completed` sendiri), `keputusan/2026-12-13-peserta-cadangan.md`, `keputusan/2026-12-13-branch-f5a-stacked.md`. Pertanyaan "statistik memberi poin atau tidak" ditunda ke perencanaan F5b.
  4. Tugas: T1, T2 api-dev; T3 penguji; T4 (`EventTeamsPage` `/events/:id/tim`), T5 web-dev; T6 reviewer; T7 dokumentator. Semua belum mulai.
  5. Branch `feat/teams-f5a` stacked dari `feat/points-f4` (`a1e99df`); base PR diganti ke `main` setelah F4 di-merge; update via merge.
- Perbedaan dokumen vs kode (dilaporkan):
  1. FSD 5.1 dan komentar `backend/services/pointService.js` menyebut `save-teams` men-set `completed`; setelah T2 tidak lagi benar.
  2. CLAUDE.md "Catatan yang diketahui" belum memuat perilaku status setelah simpan tim dan cadangan; tidak diubah dokumentator.
- File berubah: `docs/rencana/2026-12-13-drawing-jadwal-statistik.md` (baru), `docs/rencana/README.md`, `docs/keputusan/2026-12-13-status-setelah-simpan-tim.md` (baru), `docs/keputusan/2026-12-13-peserta-cadangan.md` (baru), `docs/keputusan/2026-12-13-branch-f5a-stacked.md` (baru), `docs/keputusan/README.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan (perencanaan)
- Status: selesai (rencana); F5a belum mulai
- Tindak lanjut: api-dev mengerjakan T1-T2 (sedang berjalan paralel); pemilik mengecek env Preview Vercel sebelum push `feat/teams-f5a` (README risiko no. 14, 16); persetujuan F5b/F5c menunggu pemilik.

### 2026-12-13 — dokumentator — Dokumentasi hasil F4 (kehadiran, poin, leaderboard)
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T7, bagian dokumentasi)
- Yang dikerjakan:
  1. Rencana F4: T1-T7 dicentang dengan commit; hasil T1 dicatat; checklist deploy no. 6-13 ditambah (env Preview Vercel, uji migrasi di Neon dev, jam sepi, log migrasi, smoke test di dev, rollback tanpa drop ledger, event lama).
  2. Rencana F3: "PR ke `main`" dicentang (PR #7, `2866fb8`).
  3. Keputusan baru `keputusan/2026-12-13-kunci-setelah-konfirmasi.md` (diusulkan; default aman oleh Claude, menunggu pemilik); indeks keputusan diperbarui.
  4. FSD v0.8: FR-50 s.d. FR-54 [ada] di branch `feat/points-f4`; endpoint, aturan rekonsiliasi, privasi kehadiran, model data, halaman. BRD v0.6: BR-07, BR-08, BR-18 [ada] di branch. README: status dan risiko no. 14-15.
  5. CLAUDE.md: Peta fitur 2.4, 2.5, 3.3 menjadi [ada]; Catatan yang diketahui: level akses route F4 dan aturan kunci setelah konfirmasi (atas permintaan agen utama).
- Perbedaan dokumen vs kode (dilaporkan):
  1. Rencana F4 menyebut kolom ledger `jumlah`; di kode bernama `poin`, ditambah `alasan`, dan `event_id` nullable.
  2. Nama migrasi `20261214090000_...` bertanggal 2026-12-14, sehari setelah tanggal kerja 2026-12-13 (hanya penamaan; urutan migrasi tetap benar).
  3. CLAUDE.md Peta fitur 3.1.1 masih menulis "poin baru disimpan, diberikan di F4"; kini sudah diberikan (di branch). Tidak diubah karena di luar butir yang diminta.
- File berubah: `docs/rencana/2026-12-13-kehadiran-poin.md`, `docs/rencana/2026-12-12-pendaftaran-event.md`, `docs/rencana/README.md`, `docs/keputusan/2026-12-13-kunci-setelah-konfirmasi.md` (baru), `docs/keputusan/README.md`, `docs/FSD.md`, `docs/BRD.md`, `docs/README.md`, `docs/progres/LOG.md`, `CLAUDE.md`
- Tes / lint / build: tidak dijalankan dokumentator; hasil agen: 1282 tes lulus (19 file), lint 0/0, build sukses
- Status: selesai
- Tindak lanjut: pemilik mengecek env Preview Vercel (risiko README no. 14), menjalankan checklist deploy F4, menjawab keputusan kunci setelah konfirmasi, lalu membuat/merge PR ke `main`.

### 2026-12-13 — api-dev + web-dev — Perbaikan review F4 (`7dd3306`, `168668f`)
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T5, T2/T3, perbaikan pasca-review T7)
- Yang dikerjakan:
  1. web-dev `7dd3306`: S1 hint + dialog konfirmasi saat `nilaiPoin` diubah pada event terkonfirmasi; input tanggal dikunci setelah konfirmasi; R3 tombol konfirmasi disabled dan klik overlay diabaikan saat menyimpan; R8 tahun leaderboard default dihitung dalam WIB.
  2. api-dev `168668f`: S2 (keputusan diambil Claude) admin boleh hapus peserta setelah konfirmasi bila `hadir !== true` dan tidak ada baris ledger untuk peserta itu di event tersebut; `cancelSelf` dan `deleteEvent` tetap 409. R4 konfirmasi event tanpa peserta 409. R6 penulisan kehadiran maksimal dua `updateMany`.
- File berubah: `7dd3306`: `frontend/src/AttendancePanel.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/LeaderboardPage.jsx`, `frontend/src/api.js`, bundel `backend/public/`; `168668f`: `backend/services/pointService.js`, `backend/services/registrationService.js`, `backend/tests/pointService.test.js`, `backend/tests/pointServiceGaps.test.js`
- Tes / lint / build: lulus (1282 tes / 19 file; lint 0 error 0 warning; build sukses)
- Status: selesai
- Tindak lanjut: keputusan `keputusan/2026-12-13-kunci-setelah-konfirmasi.md` menunggu pemilik; uji di browser belum.

### 2026-12-13 — reviewer — Review F4
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T7)
- Yang dikerjakan: review keamanan, transaksi, migrasi. Tidak ada temuan kritis/tinggi.
  1. Sedang: S1 ubah `nilaiPoin` setelah konfirmasi tanpa peringatan (ditangani `7dd3306`); S2 peserta yang ditambah setelah konfirmasi tidak bisa dihapus (ditangani `168668f`).
  2. Rendah: R1 migrasi tanpa `lock_timeout` (deploy jam sepi; checklist no. 9); R2 rollback kode ke pra-F4 membuat hapus event 500 bila ada ledger (jangan drop tabel; checklist no. 12); R3 klik ganda tombol konfirmasi (`7dd3306`); R4 konfirmasi tanpa peserta (`168668f`); R5 drawing ulang setelah konfirmasi (dibiarkan, poin tidak terpengaruh); R6 update per peserta (`168668f`); R7 list event membocorkan `kehadiranDikonfirmasiOleh` (sudah ditutup `85f2202`); R8 tahun leaderboard dari jam browser (`7dd3306`).
  3. Risiko deploy baru (PENTING): `vercel.json` `buildCommand` dan `backend/package.json` `postinstall`/`build` menjalankan `prisma migrate deploy` setiap build (diverifikasi dokumentator). Bila env Preview Vercel memakai `DATABASE_URL` produksi, push branch sebelum merge sudah memigrasi produksi; migrasi F2/F3 mungkin sudah jalan saat branch-nya di-push (belum diketahui).
- File berubah: tidak ada (review)
- Tes / lint / build: tidak tercatat terpisah
- Status: selesai
- Tindak lanjut: pemilik mengecek env Preview Vercel.

### 2026-12-13 — api-dev — Perbaikan privasi kehadiran dan kunci `tglEvent` (`85f2202`)
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T2/T3, perbaikan temuan penguji)
- Yang dikerjakan:
  1. `services/attendancePrivacy.js` (baru): untuk non-admin, `hadir` = `null` sebelum konfirmasi; `hadirDitandaiPada`, `hadirDitandaiOleh`, `kehadiranDikonfirmasiOleh` tidak pernah dikirim (list event, detail, participants, registration).
  2. `PUT /api/events/:id` menolak perubahan `tglEvent` (409) setelah konfirmasi; tanggal sama diizinkan. Keputusan pengaman diambil Claude, bisa dikoreksi pemilik.
- File berubah: `backend/services/attendancePrivacy.js` (baru), `backend/server.js`, `backend/services/eventService.js`, `backend/services/pointService.js`, `backend/tests/attendancePrivacy.test.js` (baru), `backend/tests/accessControl.test.js`, `backend/tests/pointServiceGaps.test.js`, `frontend/src/api.js`
- Tes / lint / build: lulus (menurut ringkasan agen)
- Status: selesai
- Tindak lanjut: tidak ada.

### 2026-12-13 — penguji — Tes celah F4 (`751a6d2`)
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T4)
- Yang dikerjakan: 82 tes celah, termasuk simulasi transaksi bersamaan (dua konfirmasi bersamaan menulis poin sekali), batas tahun WIB, injeksi query leaderboard, dan tabel `ROUTES` untuk route F4.
- Temuan bug: (1) member bisa melihat tanda hadir sebelum konfirmasi lewat `GET /api/events/:id` dan `/participants`; (2) `tglEvent` bisa diubah setelah konfirmasi. Keduanya diperbaiki di `85f2202`.
- File berubah: `backend/tests/pointServiceGaps.test.js`, `backend/tests/accessControl.test.js`
- Tes / lint / build: lulus (setelah perbaikan)
- Status: selesai
- Tindak lanjut: penguncian baris hanya teruji dengan simulasi/mock, belum di DB nyata.

### 2026-12-13 — web-dev — UI kehadiran, poin di profil, leaderboard (`efd8c9e`)
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T5, T6)
- Yang dikerjakan:
  1. `AttendancePanel.jsx`: modal kehadiran admin, tombol "Konfirmasi & beri poin" dengan dialog; badge "Kehadiran dikonfirmasi" di kartu event.
  2. Profil Saya: total poin dan kolom kehadiran/poin per event.
  3. `LeaderboardPage.jsx` + menu `/leaderboard` (semua waktu / per tahun).
- File berubah: `frontend/src/AttendancePanel.jsx`, `frontend/src/LeaderboardPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/api.js`, bundel `backend/public/`
- Tes / lint / build: lulus (menurut ringkasan agen)
- Status: selesai
- Tindak lanjut: uji di browser belum.

### 2026-12-13 — api-dev — Backend kehadiran, ledger poin, leaderboard (`1de4ca6`)
- Rencana: rencana/2026-12-13-kehadiran-poin.md (tugas T1, T2, T3)
- Yang dikerjakan:
  1. Migrasi aditif `20261214090000_points_attendance`: `event_participants.hadir`/`hadir_ditandai_pada`/`hadir_ditandai_oleh`; `events.kehadiran_dikonfirmasi_pada`/`_oleh`; tabel `point_transactions` (FK `RESTRICT` ke `players`/`events`, `SET NULL` ke `users`).
  2. `services/pointService.js`: rekonsiliasi delta dalam transaksi + `lockEvent`; tandai hadir hanya event `closed`/`completed` dan `tglEvent` sudah lewat; konfirmasi mengisi `null` -> `false`; total = `SUM` ledger; leaderboard hanya pemain aktif dengan poin > 0 atau hadir > 0, urut `totalPoin`, `jumlahHadir`, `nama`, rank kompetisi (1, 1, 3), batas tahun WIB dari `tglEvent` (transaksi tanpa event memakai `created_at`).
  3. Endpoint: `GET/PUT /api/events/:id/attendance`, `POST /api/events/:id/attendance/confirm` (admin), `GET /api/points/leaderboard?periode=semua|tahun&tahun=` (member). `/api/me/profile` + `totalPoin`, poin/hadir per event (`hadir` `null` sampai konfirmasi).
  4. Setelah konfirmasi: status tidak bisa kembali ke `draft`/`open` (409); perubahan `nilaiPoin` menulis baris selisih; `deleteEvent` 409; `cancelSelf` 409.
- File berubah: `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261214090000_points_attendance/migration.sql`, `backend/services/pointService.js`, `backend/services/eventService.js`, `backend/services/registrationService.js`, `backend/services/memberService.js`, `backend/server.js`, `backend/tests/pointService.test.js` (baru), `backend/tests/accessControl.test.js`, `backend/tests/eventServiceF3.test.js`, `backend/tests/memberService.test.js`, `backend/tests/registrationService.test.js`, dokumen rencana/keputusan F4
- Tes / lint / build: lulus (menurut ringkasan agen)
- Status: selesai
- Tindak lanjut: migrasi belum dijalankan ke DB mana pun.

### 2026-12-13 — perencana — Rencana F4 (kehadiran, poin, leaderboard) dibuat dan disetujui; keputusan Q1-Q4
- Rencana: rencana/2026-12-13-kehadiran-poin.md (T1-T7)
- Yang dikerjakan (menurut ringkasan agen utama; dicatat dokumentator):
  1. Rencana F4 dibuat dan disetujui pemilik 2026-12-13. Branch `feat/points-f4` dari `main` = `3144ae8`.
  2. Desain: skema aditif (`event_participants.hadir`/`hadir_ditandai_pada`/`hadir_ditandai_oleh`; `events.kehadiran_dikonfirmasi_pada`/`_oleh`; tabel ledger `point_transactions` dengan FK `RESTRICT` ke `players`/`events`, `dibuat_oleh` `SET NULL` ke `users`, `jenis` `'kehadiran'` | `'manual'`). Total poin = `SUM` ledger. Idempotensi lewat rekonsiliasi delta dalam transaksi + `lockEvent` (bukan unique constraint). Pemicu poin = `kehadiranDikonfirmasiPada` karena `completed` sudah dipakai `save-teams`.
  3. Endpoint direncanakan: `GET/PUT /api/events/:id/attendance`, `POST /api/events/:id/attendance/confirm` (admin), `GET /api/points/leaderboard` (member), perluasan `/api/me/profile`, rekonsiliasi di `PUT /api/events/:id`, 409 di DELETE event/peserta.
  4. Keputusan pemilik: Q1 poin setelah konfirmasi kehadiran; Q2 aturan leaderboard; Q3 tanpa poin retroaktif otomatis; Q4 bonus poin manual ditunda.
- Perbedaan dokumen/CLAUDE.md vs kode (tidak diubah, dilaporkan):
  1. Label "Q1"-"Q4" tidak ditemukan di dokumen `docs/` sebelumnya (pertanyaan dari perencana); kini tercatat di file keputusan 2026-12-13.
  2. Saat ini `EventParticipant`, `TeamAssignment` memakai `onDelete: Cascade` ke `players`/`events` dan ada `DELETE /api/players/:id`; FK `RESTRICT` F4 akan membuat hapus pemain berpoin gagal. Penanganannya belum diketahui (pertanyaan terbuka no. 2 di rencana F4).
  3. README dan BRD di `main` masih menyebut F3 "di branch `feat/event-f3`, belum di-merge", padahal F3 sudah di `main` (PR #7, `2866fb8`); hanya ditambah catatan di README.
- File berubah: `docs/rencana/2026-12-13-kehadiran-poin.md` (baru), `docs/keputusan/2026-12-13-waktu-pemberian-poin.md` (baru), `docs/keputusan/2026-12-13-leaderboard.md` (baru), `docs/keputusan/2026-12-13-poin-event-lama.md` (baru), `docs/keputusan/2026-12-13-bonus-poin-manual.md` (baru), `docs/keputusan/README.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/BRD.md`, `docs/FSD.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak berlaku (tahap rencana)
- Status: selesai (rencana disetujui; T1-T7 belum mulai)
- Tindak lanjut: api-dev mulai T1 (skema + migrasi); pemilik menyiapkan uji migrasi di Neon dev + snapshot produksi sebelum merge.

### 2026-12-13 — dokumentator — PER-FITUR v2 dari `origin/main` `f5d80a4` (setelah F3 dan config dummy)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (pasca T8: status merge dan deploy F3); tidak ada file rencana untuk pelaporan progres
- Yang dikerjakan:
  1. `progres/PER-FITUR.md` v2 dihitung ulang dari kode `origin/main` = `f5d80a4` (metode M/S/E/U/T sama, 28 sub-fitur). Hasil: modul 1 = 83%, modul 2 = 60% (v1 46), modul 3 = 53% (v1 23), modul 4 = 80%, modul 5 = 0%, total 54% (v1 39). Naik: 2.3, 3.1.1, 3.1.2, 3.1.3, 3.2.1, 3.2.2 ke 100; 3.1.8 40 -> 50 (tes `getAllEvents`/`getEventById` dan filter `jenis`). Angka v1 dipertahankan di kolom pembanding.
  2. Branch (baca saja, `git branch -r`, `git rev-list --count origin/main..origin/<branch>`): semua branch fitur 0 commit di atas `origin/main`; `feat/event-f3` sudah di `main` lewat PR #7 (`2866fb8`), `chore/config-dummy` lewat PR #8 (`f5d80a4`). Yang tertunda hanya `docs/progres-per-fitur` (2 commit, hanya `docs/`). Branch lokal `main` masih `94c705d` (tertinggal 11 commit).
  3. Verifikasi temuan lama: teratasi oleh F3: cek `eventId` peserta (`registrationService.js` baris 455, 483), dropdown formasi, kuota ditegakkan (`hitungKuota`; `validateParticipants` tinggal kode mati); `backend/config.json` dummy (PR #8). Masih: `save-teams` tidak dipanggil UI, `ResultsPage.jsx` format generik dan "acak ulang" generik (F5), pemain berlebih di `distributeByPot`, CORS, pencarian pemain peka huruf.
  4. Keputusan terbuka di PER-FITUR bagian 5: ditambah pertanyaan F3 (a)-(d), Q1 aturan poin (F4) dan Q2 pembayaran pre-order (F6) (rincian Q1/Q2 belum tercatat di `docs/`); "Merge F3" diganti checklist deploy F3.
  5. Bagian A di PER-FITUR (URL dan ringkasan per fitur) ditemukan sebagai perubahan belum di-commit di working copy (dari sesi dokumentator lain); dipertahankan, kolom Status/Progres diperbarui ke v2, dan dicatat di riwayat dokumen.
  6. Merge `origin/main` ke `docs/progres-per-fitur` (`9311bb4`, oleh pemilik/agen utama): konflik `docs/FSD.md` dan `docs/progres/LOG.md` diselesaikan dengan menyimpan kedua sisi (menurut ringkasan koordinator; `git show 9311bb4` mencatat konflik di kedua file).
- Status deploy F3: F3 sudah di `main` (PR #7). `vercel.json` `buildCommand` menjalankan `npx prisma migrate deploy`, jadi migrasi `20261213090000_event_registration` jalan saat build Vercel dari `main`. Apakah build/deploy sudah terjadi: belum diketahui. Checklist deploy F3 (rencana F3; README Risiko no. 9) belum dicentang, menunggu pemilik.
- Perbedaan dokumen/CLAUDE.md vs kode (tidak diubah, dilaporkan):
  1. CLAUDE.md Peta fitur 3.1.4 [ada]: dari kode [sebagian] (hasil drawing tidak tersimpan dari UI, tampilan per event salah format). 3.1.8 "hasil drawing tersimpan": tidak dari UI.
  2. CLAUDE.md "sebelum tim diacak/disimpan" dan "draft tidak terlihat oleh member" masih berbeda tipis dengan kode (lihat entri dokumentator "Dokumentasi hasil F3" no. 1-2 di bawah).
  3. `rencana/2026-12-12-pendaftaran-event.md` masih menulis checklist "PR ke `main` (menunggu pemilik)"; PR #7 sudah di-merge. Tidak diubah di tugas ini (di luar lingkup yang diminta); perlu dicentang pada pembaruan berikutnya.
- File berubah: `docs/progres/PER-FITUR.md`, `docs/progres/LOG.md`, `docs/README.md`
- Tes / lint / build: `npx vitest run` backend 16 file / 1018 tes lulus (dijalankan dokumentator di `9311bb4`); lint/build frontend tidak dijalankan
- Status: selesai
- Tindak lanjut: pemilik menjalankan checklist deploy F3 dan menjawab F3 (a)-(d), Q1, Q2; pemilik `git pull` branch lokal `main`; perencana melanjutkan rencana F4 (kehadiran dan poin).

### 2026-12-13 — dokumentator — Progres per fitur dibuat ulang dari `main` (`94c705d`)
- Rencana: tidak ada file rencana (pelaporan progres)
- Yang dikerjakan:
  1. `progres/PER-FITUR.md` dibuat ulang dari kode `main` = `94c705d` (metode M/S/E/U/T, 28 sub-fitur mengikuti Peta fitur CLAUDE.md di `main`). Hasil: modul 1 = 83%, modul 2 = 46%, modul 3 = 23%, modul 4 = 80%, modul 5 = 0%, total 39%. Perkiraan bila `feat/event-f3` di-merge: total 54%.
  2. Branch diperiksa (baca saja): hanya `feat/event-f3` (8 commit, ujung `6745d7e`, sama dengan `origin/feat/event-f3`) yang belum di-merge; `feat/auth-f1`, `feat/member-f2`, `feat/event-form-redesign`, `fix/rebuild-frontend-bundle` 0 commit di atas `main`.
  3. Verifikasi ulang temuan lama (rincian di PER-FITUR bagian 4). Masih berlaku di `main`: `save-teams` tidak dipanggil frontend; `ResultsPage.jsx` membaca format generik `#CLR`; `validateParticipants` tidak dipakai; formasi hardcode `"4-4-2"` (teratasi di `feat/event-f3`); pemain bisa tidak dapat tim saat acak per event; CORS `origin: true`; `updateParticipant`/`removeParticipant` tanpa cek `eventId`. Tidak berlaku lagi: UI tanpa tampilan kuota, tidak ada tes login/validasi.
  4. `docs/README.md` menautkan PER-FITUR; FSD v0.4.2 hanya menambah catatan status merge (lihat perbedaan no. 1).
- Perbedaan dokumen/CLAUDE.md vs kode (tidak diubah, dilaporkan):
  1. README, BRD, FSD, dan `rencana/README.md` di `main` masih menyebut F1/F2 "di branch, belum di-merge" (dan `rencana/README.md` menulis F2 "T1-T7 belum dimulai"), padahal F1/F2 sudah di `main` (PR #1, #2, #4, #5). Branch `feat/event-f3` sudah memuat koreksinya; di `main` hanya ditambah catatan agar tidak bentrok saat F3 di-merge.
  2. CLAUDE.md Peta fitur 3.1.2 [ada] dan 3.1.4 [ada]: dari kode [sebagian]. 3.1.8 "hasil drawing tersimpan": tidak dari UI.
  3. CLAUDE.md 1.4-1.6 tidak punya BR sendiri di BRD (dipetakan ke BR-01/BR-03/BR-05); rate limit (1.6) belum punya FR.
- File berubah: `docs/progres/PER-FITUR.md` (baru), `docs/progres/LOG.md`, `docs/README.md`, `docs/FSD.md`
- Tes / lint / build: `npx vitest run` backend 14 file / 701 tes lulus (dijalankan dokumentator); lint/build tidak dijalankan
- Status: selesai
- Tindak lanjut: pemilik menjawab keputusan di PER-FITUR bagian 5; saat merge F3, konflik dokumen (LOG, README, FSD) diselesaikan dengan menyimpan kedua sisi.

### 2026-12-13 — agen utama — Sinkronisasi `main` lokal ke `origin/main`; `backend/config.json` diganti data dummy
- Rencana: tidak ada file rencana (pemeliharaan repo lokal)
- Yang dikerjakan / fakta (menurut ringkasan agen utama, diverifikasi dokumentator dengan `git log`, `git status`, `git stash list`):
  1. `main` lokal di-fast-forward dari `05345b2` ke `origin/main` `94c705d`. Tidak ada riwayat git yang diubah (tanpa reset, rebase, atau force push).
  2. Perubahan lokal sebelum sinkronisasi dicadangkan di folder `team-drawer-backup-2026-12-13/files/` milik pemilik (di luar repo) dan di `stash@{0}` ("lokal sebelum sinkron origin/main 2026-12-13"). Termasuk dokumen `docs/` lama buatan dokumentator (BRD, FSD, README, LOG, PER-FITUR versi `05345b2`); dokumen itu digantikan versi `origin/main`.
  3. `backend/config.json` kembali diganti data dummy: struktur sama dengan versi `origin/main` (kunci `jumlah_tim`, `clr`, `gk`, `pots`; 3 kiper; 5 pot dengan jumlah pemain per posisi sama, total 33 nama). Belum di-commit.
  4. `npm install --ignore-scripts` lalu `npx prisma generate` dijalankan di `backend/` (tanpa `postinstall`, jadi tanpa `prisma migrate deploy`).
- File berubah: `backend/config.json` (working copy, belum di-commit)
- Tes / lint / build: backend `npm test` 14 file / 701 tes lulus; lint/build frontend: belum diketahui
- Status: selesai (perubahan `config.json` belum di-commit)
- Tindak lanjut:
  1. Commit `backend/config.json` lewat branch + PR (pemilik); nama lama tetap ada di riwayat git.
  2. `backend/team_drawer.db` dilacak git; isinya belum diperiksa.
  3. `config.json` di root (CLI Go, dilacak git) belum diperiksa ulang; versi lama tercatat masih berisi nama asli.
  4. Pemilik memutuskan kapan `stash@{0}` dan folder cadangan boleh dibuang (dokumentator tidak menghapusnya).

### 2026-12-13 — dokumentator — Dokumentasi hasil F3 (pendaftaran event)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T8)
- Yang dikerjakan:
  1. Checklist rencana F3: T1-T7 dicentang dengan commit, T8 selesai, checklist deploy F3 dan pertanyaan terbuka untuk pemilik (a)-(d) ditambahkan.
  2. FSD v0.6: FR-20, FR-22, FR-23, FR-24, FR-40, FR-41 menjadi [ada] (branch `feat/event-f3`), FR-50 [sebagian]; endpoint F3 lengkap, model `Event` / `EventParticipant` baru, aturan validasi dan pendaftaran, halaman frontend; catatan 3.7 diperbarui.
  3. BRD v0.4: BR-06, BR-09, BR-11, BR-17 [ada] di branch `feat/event-f3` (BR-09: nilai poin disimpan; pemberian poin tetap BR-07/BR-18, F4), selaras CLAUDE.md Peta fitur 3.1.1.
  4. `docs/README.md`: status modul, risiko (no. 8 teratasi, migrasi F3, `directUrl`, zona waktu), rencana aktif; `rencana/README.md` diperbarui.
- Verifikasi fakta: kode di `feat/event-f3` s.d. `01f49fc`; `npx vitest run` di backend: 16 file / 1018 tes lulus (dijalankan dokumentator 2026-12-13, hanya baca). `backend/public/index.html` merujuk `index-B5fNE4W3.js` dan `index-Cv-PITW6.css`, keduanya ada.
- Perbedaan dokumen/CLAUDE.md vs kode (tidak diubah dokumentator, dilaporkan ke koordinator):
  1. CLAUDE.md "Pendaftaran event ... sebelum tim diacak/disimpan": kode (`cekPendaftaranTerbuka`) hanya menutup pendaftaran bila hasil drawing TERSIMPAN (`TeamAssignment` ada); mengacak tanpa menyimpan tidak menutup pendaftaran.
  2. CLAUDE.md "Event `draft` tidak terlihat oleh member": benar untuk GET (404), tetapi `POST/DELETE /api/events/:id/registration` pada event draft membalas 409 `"Registration for this event is not open."` (lihat pertanyaan terbuka (c) di rencana F3).
  3. `schema.prisma` hanya punya `url = env("DATABASE_URL")`, tanpa `directUrl`; apakah `DATABASE_URL` deploy memakai host pooler Neon: belum diketahui.
- File berubah: `docs/progres/LOG.md`, `docs/rencana/2026-12-12-pendaftaran-event.md`, `docs/rencana/README.md`, `docs/FSD.md`, `docs/BRD.md`, `docs/README.md`
- Tes / lint / build: backend 1018 tes lulus (verifikasi); lint/build frontend tidak dijalankan dokumentator
- Status: selesai
- Tindak lanjut: pemilik menjalankan checklist deploy F3 dan menjawab pertanyaan terbuka (a)-(d); koordinator mempertimbangkan koreksi CLAUDE.md poin 1-2 di atas.

### 2026-12-13 — web-dev — Perbaikan review F3 di frontend (`01f49fc`)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T5/T6, perbaikan pasca-review T7)
- Yang dikerjakan:
  1. `saveEvent`: event (`POST`/`PUT /api/events`) disimpan dulu, config tim (`POST /api/config`, hanya football) sesudahnya; bila config gagal muncul pesan "Event tersimpan, tetapi konfigurasi tim gagal disimpan."
  2. Validasi klien selaras server: `nilaiPoin` 0..100000, `kuota` 1..10000, `batasDaftar` <= `tglEvent` (atribut `max` di input).
  3. `api.js`: terjemahan 503 ("Server sedang sibuk, silakan coba lagi."), pesan `batasDaftar`, dan pola batas angka `nilaiPoin` / `kuota`.
  4. CLAUDE.md diperbarui koordinator untuk F3 (Peta fitur 2.3, 3.1.1-3.1.3, 3.2.1-3.2.2 dan catatan pendaftaran event) di commit yang sama.
- File berubah: `frontend/src/EventManagementPage.jsx`, `frontend/src/api.js`, `CLAUDE.md`
- Tes / lint / build: lint/build belum diketahui (tidak tercatat di ringkasan). Bundel `backend/public` tidak berubah di commit ini, tetapi bundel dari `a163ffd` (`index-B5fNE4W3.js`) sudah memuat teks baru `01f49fc` (dicek dokumentator dengan grep)
- Status: selesai
- Tindak lanjut: pertanyaan terbuka (d) di rencana F3 (POST event berhasil tetapi `/config` gagal -> form tetap mode "buat", simpan ulang membuat event kedua).

### 2026-12-13 — api-dev — Perbaikan temuan review F3 (`a163ffd`)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T2/T3, perbaikan pasca-review T7)
- Yang dikerjakan:
  1. `updateEvent` hanya menolak (409) bila kapasitas TURUN di bawah jumlah peserta (`assertPenguranganKuota`); event lama yang sudah over-kuota tetap bisa diedit (judul, status, notes).
  2. `TX_OPTIONS` (`maxWait` 5 s, `timeout` 10 s) untuk semua transaksi interaktif; P2028 -> 503 `"Server is busy, please try again."` (`errors.js`).
  3. `saveTeamAssignments` dalam transaksi dengan lock baris event yang sama (`lockEvent`).
  4. Batas nilai: `nilaiPoin` 0..100000, `kuota` 1..10000; tanggal ketat (harus string berawalan `YYYY-MM-DD` atau `Date`; angka ditolak); `batasDaftar` <= `tglEvent` (pada update hanya dicek bila salah satu tanggal berubah).
  5. Event `draft` disembunyikan dari non-admin (404 di `GET /api/events/:id`, `/participants`, `/teams`, `/quota`; tidak muncul di `GET /api/events`); `limit` maksimal 100.
  6. Duplikat peserta oleh admin -> 409 `"Player is already a participant in this event"` (sebelumnya 400).
- File berubah: `backend/server.js`, `backend/services/errors.js`, `backend/services/eventService.js`, `backend/services/randomizerService.js`, `backend/services/registrationService.js`, `backend/tests/accessControl.test.js`, `backend/tests/errors.test.js`, `backend/tests/eventServiceF3.test.js`, `backend/tests/registrationService.test.js`, `backend/public/*` (bundel `index-B5fNE4W3.js`)
- Tes / lint / build: lulus (1018 tes; diverifikasi ulang dokumentator 2026-12-13: 16 file / 1018 tes)
- Status: selesai
- Tindak lanjut: pertanyaan terbuka (b) dan (c) di rencana F3.

### 2026-12-13 — agen utama — Merge `origin/main` ke `feat/event-f3` (`58a4b5f`)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (sinkronisasi branch, temuan HARUS reviewer)
- Yang dikerjakan / fakta:
  1. `origin/main` (`94c705d`) di-merge ke `feat/event-f3`. `main` sudah berisi F1, F2 (PR #4 `08d24ec`, PR #5 `94c705d`) dan perbaikan bundel (PR #6 `217df5d`, termasuk `e27b566`).
  2. Konflik `docs/progres/LOG.md` diselesaikan dengan menyimpan kedua sisi.
  3. Risiko no. 8 di `docs/README.md` (CSS hilang / bundel tanpa UI F2 di `main`) kini teratasi di `main`.
- File berubah: `docs/progres/LOG.md` (hasil merge)
- Tes / lint / build: belum diketahui
- Status: selesai
- Tindak lanjut: tidak ada.

### 2026-12-13 — reviewer — Review F3 (T7)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T7)
- Temuan HARUS:
  1. `updateEvent` selalu mengecek kuota, sehingga event lama yang sudah over-kuota tidak bisa diedit sama sekali. -> diperbaiki `a163ffd`.
  2. `directUrl` / pooler Neon untuk `prisma migrate deploy`: `SELECT ... FOR UPDATE` dan migrasi butuh koneksi direct; perlu dicek pemilik (masuk checklist deploy F3).
  3. Merge `origin/main` ke branch. -> `58a4b5f`.
  4. CLAUDE.md belum memuat F3. -> diperbarui koordinator di `01f49fc`.
- Saran: timeout transaksi dan P2028; `saveTeamAssignments` tanpa lock; batas nilai dan validasi tanggal; event `draft` terlihat member; duplikat peserta admin 400 vs 409; urutan simpan config sebelum event. -> semua ditangani di `a163ffd` dan `01f49fc`.
- File berubah: tidak ada (review)
- Tes / lint / build: belum diketahui
- Status: selesai
- Tindak lanjut: no. 2 menunggu pemilik.

### 2026-12-13 — web-dev — UI F3: form event dan pendaftaran member (`5d463c2`)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T5, T6)
- Yang dikerjakan:
  1. Form event (di dalam redesign form milik pemilik): jenis (dikunci bila sudah ada peserta), jenis kegiatan, nilai poin, kuota, status, batas daftar.
  2. Dropdown formasi dari `GET /api/config/formations` (bentuk `{ value, label }`), tidak lagi `"4-4-2"` tetap.
  3. Filter daftar event per status dan jenis; tombol buka (draft/closed -> open) dan tutup (open -> closed) pendaftaran.
  4. Kelola peserta dengan ringkasan kuota per posisi; panel pendaftaran member (pilih posisi, sisa kuota, daftar/batal); tombol "Batalkan" di Profil Saya selama pendaftaran terbuka.
  5. Tanggal kini dikirim sebagai ISO dari input `datetime-local` (waktu lokal browser) dan ditampilkan dalam waktu lokal.
- File berubah: `frontend/src/EventManagementPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/api.js`, `frontend/src/App.css`, `backend/public/*` (bundel `index-B0Eheq4v.js`, `index-Cv-PITW6.css`)
- Tes / lint / build: belum diketahui (tidak tercatat di ringkasan)
- Status: selesai
- Tindak lanjut: pertanyaan terbuka (a) zona waktu event lama di rencana F3.

### 2026-12-13 — penguji — Tes akses dan IDOR route pendaftaran (`a0814d2`)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T4)
- Yang dikerjakan: `ROUTES` untuk `GET /api/events/:id/quota` dan `POST/DELETE /api/events/:id/registration`; IDOR / spoofing `playerId` di body (diabaikan); privasi `/quota` (hanya jumlah, tanpa data peserta lain); admin yang punya `playerId` mendaftar diri sendiri; jendela pendaftaran (status, batas daftar).
- File berubah: `backend/tests/accessControl.test.js`
- Tes / lint / build: lulus (936 tes)
- Status: selesai
- Tindak lanjut: batasan: penguncian `SELECT ... FOR UPDATE` hanya teruji dengan mock; uji dua pendaftaran bersamaan di Neon dev masuk checklist deploy F3.

### 2026-12-13 — api-dev — Backend F3: skema, migrasi, pendaftaran dan kuota (`5d86634`, commit 2026-12-12 23:58 +0700)
- Rencana: rencana/2026-12-12-pendaftaran-event.md (tugas T1, T2, T3)
- Yang dikerjakan:
  1. Skema + migrasi aditif `20261213090000_event_registration`: `Event.jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`; kolom football menjadi nullable; `EventParticipant.didaftarkanOleh`, `posisiUntukEvent` nullable; index `events_jenis_idx`.
  2. Status `draft` / `open` / `closed` / `completed`; validasi per jenis.
  3. `registrationService`: `hitungKuota` (per posisi untuk football, per event untuk non-football); daftar/batal dan tambah/pindah peserta oleh admin dalam transaksi dengan `SELECT ... FOR UPDATE` pada baris event; P2002 -> 409.
  4. Cek peserta milik `eventId` di path (PUT/DELETE peserta); event non-football tidak bisa diacak (400).
  5. Profil member: riwayat event ditambah `jenis` dan `pendaftaranTerbuka`.
- File berubah: `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261213090000_event_registration/migration.sql`, `backend/server.js`, `backend/services/eventService.js`, `backend/services/formationService.js`, `backend/services/memberService.js`, `backend/services/randomizerService.js`, `backend/services/registrationService.js` (baru), `backend/tests/accessControl.test.js`, `backend/tests/eventServiceF3.test.js` (baru), `backend/tests/memberService.test.js`, `backend/tests/registrationService.test.js` (baru)
- Tes / lint / build: lulus (840 tes)
- Status: selesai
- Tindak lanjut: migrasi wajib diuji pemilik di Neon dev dan branch dari snapshot produksi.

### 2026-12-12 — dokumentator — Rencana dan keputusan F3; perbedaan status `main`
- Rencana: rencana/2026-12-12-pendaftaran-event.md (pencatatan rencana; T8 belum dimulai)
- Yang dikerjakan:
  1. Rencana F3 dibuat (status disetujui 2026-12-12), tiga keputusan baru (pembukaan pendaftaran, pembatalan pendaftaran, posisi dan kuota), bagian F3 di keputusan hak akses.
  2. FSD v0.5: FR-20, FR-22, FR-23 diberi update [rencana] F3; FR-24, FR-40, FR-41 merujuk rencana F3; FR-50 sebagian di F3; bagian 3.8 baru.
  3. Indeks `rencana/README.md`, `keputusan/README.md`, `docs/README.md` (rencana aktif F3, risiko no. 8 dan 9).
- Perbedaan dokumen vs git (dicek dari ref lokal `origin/main`, tanpa fetch):
  1. `origin/main` sudah memuat PR #4 dari `feat/member-f2` (`08d24ec`, 2026-12-12 23:30 +0700), dengan parent `a99a4d3`. Jadi F2 sudah di `main`, tetapi TANPA `e27b566` (entri LOG F2 dan bundel frontend yang dipulihkan). Pilihan "ikut merge F2" di entri agen utama di bawah tidak lagi berlaku apa adanya; perbaikan perlu PR lanjutan dari `feat/member-f2` (`e27b566`) atau branch hotfix.
  2. Karena itu `main` kini memuat migrasi `20261212120000_link_user_player` dan backend F2, sementara `backend/public` masih bundel `index-CTMklPTl.js` tanpa UI F2 dan merujuk CSS `index-DlNtPzHH.css` yang tidak ada (`main` hanya punya `index-CaUH8rzG.css`). Status deploy Vercel dan migrasi produksi: belum diketahui.
  3. `docs/progres/LOG.md` di `main` tidak memuat 10 entri F2.
  4. CLAUDE.md Peta fitur 2.3 dan 3.1.3 masih [rencana] (sesuai, F3 belum dikerjakan). Tidak diubah dokumentator.
- File berubah: `docs/rencana/2026-12-12-pendaftaran-event.md` (baru), `docs/keputusan/2026-12-12-pembukaan-pendaftaran.md` (baru), `docs/keputusan/2026-12-12-pembatalan-pendaftaran.md` (baru), `docs/keputusan/2026-12-12-posisi-dan-kuota.md` (baru), `docs/keputusan/2026-12-12-hak-akses-member.md`, `docs/keputusan/README.md`, `docs/rencana/README.md`, `docs/README.md`, `docs/FSD.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan (hanya dokumentasi)
- Status: selesai
- Tindak lanjut: pemilik memutuskan perbaikan `main` (PR lanjutan dari `feat/member-f2` atau hotfix) dan memastikan status deploy/migrasi produksi F2.

### 2026-12-12 — agen utama — Status merge F1/F2/redesign ke `main` dan risiko bundel frontend
- Rencana: rencana/2026-12-12-autentikasi-server.md, rencana/2026-12-12-akun-member.md (sinkronisasi branch, bukan tugas bernomor)
- Yang dikerjakan / fakta:
  1. F1 sudah di-merge ke `main` lewat PR #1 (`b0378f4`) dan PR #2 (`54f164f`).
  2. Redesign form event (PR #3, `2e89076`) masuk `main`.
  3. `main` di-merge ke `feat/member-f2` (`a99a4d3`) oleh pemilik.
  4. Merge itu menghilangkan 10 entri LOG F2 dan meninggalkan `backend/public/index.html` yang merujuk bundel tanpa UI F2 serta CSS `index-DlNtPzHH.css` yang tidak ada. Dipulihkan di `e27b566` dan di-push ke `feat/member-f2`.
  5. `origin/main` masih merujuk CSS yang tidak ada (`backend/public/index.html`): risiko tampilan produksi tanpa CSS bila Vercel deploy dari `main`.
- File berubah: tidak ada di entri ini (lihat entri `e27b566` di bawah)
- Tes / lint / build: belum diketahui
- Status: sebagian (menunggu keputusan pemilik)
- Tindak lanjut: pemilik memilih branch hotfix untuk `main` atau ikut merge F2. Koreksi dokumentator (entri di atas): PR #4 sudah me-merge `a99a4d3` ke `main` tanpa `e27b566`.

### 2026-12-12 — perencana — Rencana F3 pendaftaran event disetujui
- Rencana: rencana/2026-12-12-pendaftaran-event.md (T1-T8)
- Yang dikerjakan: rencana F3 (pendaftaran member + kuota, event non-football, `nilaiPoin` disimpan, status `draft` -> `open` -> `closed` -> `completed`), disetujui pemilik 2026-12-12. Keputusan: pembukaan pendaftaran, pembatalan pendaftaran, posisi dan kuota, tambahan F3 hak akses member.
- File berubah: dokumen di `docs/` (dicatat dokumentator)
- Tes / lint / build: tidak berlaku
- Status: selesai
- Tindak lanjut: api-dev mulai T1-T3 di branch `feat/event-f3`; migrasi `20261213090000_event_registration` wajib diuji pemilik di Neon dev + snapshot produksi sebelum merge.

### 2026-12-12 — agen utama — Pulihkan entri LOG F2 dan bundel frontend setelah merge `main`
- Konteks: merge `a99a4d3` (main -> feat/member-f2) menyelesaikan konflik `docs/progres/LOG.md` dengan versi `main`, sehingga 10 entri F2 hilang; `backend/public/index.html` merujuk bundel dari `main` (tanpa UI F2) dan CSS `index-DlNtPzHH.css` yang tidak ada.
- Yang dikerjakan: entri F2 dipulihkan dari `d6a26c7` (entri baru dari `main` tetap ada); frontend di-build ulang dari source saat ini (F1 + F2 + redesign form event) dan disalin ke `backend/public`.
- Tes / lint / build: lihat commit.
- Status: selesai

### 2026-12-12 — agen utama — Perbaikan tampilan produksi rusak setelah deploy (rebuild bundle frontend)
- Rencana: tidak ada file rencana (perbaikan bug; dikerjakan langsung oleh agen utama, tanpa subagen)
- Masalah:
  1. Setelah PR #4 (`feat/member-f2`) di-merge, `backend/public/index.html` merujuk `assets/index-DlNtPzHH.css` yang tidak ada di `main` (situs tampil tanpa CSS).
  2. `index.html` juga merujuk `assets/index-CTMklPTl.js`, yaitu build redesign event yang belum memuat perubahan frontend F2.
  3. File build F2 yang benar sebenarnya ada tetapi tidak dipakai: konflik merge di `index.html` diselesaikan dengan sisi yang salah.
- Yang dikerjakan:
  1. Frontend di-build ulang dari `main` dan isi `backend/public` diganti: asset baru `index-DviQPng5.js` + `index-CaUH8rzG.css`.
  2. Asset usang `index-CTMklPTl.js` dan `index-DDMsQ4QQ.js` dihapus; `index.html` kini hanya merujuk file yang ada.
- File berubah: `backend/public/*` (hasil build)
- Tes / lint / build: lulus (lint frontend bersih; build frontend OK; backend `npm test` 14 file / 701 tes lulus)
- Status: selesai (commit `cf97deb` di branch `fix/rebuild-frontend-bundle`, belum di-push; PR belum dibuat)
- Konteks lain dari deploy hari yang sama:
  1. Vercel kemungkinan terhubung ke repo GitHub lain (`team-drawer`), bukan `sixam-drawer`, sehingga merge tidak ter-deploy; sudah diperbaiki oleh pemilik.
  2. Login gagal sampai `JWT_SECRET` di-set di env Vercel lalu redeploy.
- Tindak lanjut:
  1. Push branch dan buat PR ke `main` (oleh pemilik).
  2. Bundle yang di-commit di `backend/public` mudah usang atau rusak saat merge; pertimbangkan cek CI bahwa `index.html` hanya merujuk asset yang ada, atau build frontend saat build Vercel alih-alih meng-commit hasil build.

### 2026-12-12 — agen utama — Port redesign form event ke auth server-side (F1)
- Rencana: tidak ada file rencana (integrasi pekerjaan yang sudah ada, bukan fitur baru; dikerjakan langsung oleh agen utama, tanpa subagen)
- Konteks: redesign form event adalah pekerjaan belum di-commit sejak 2026-03-28 di checkout `main` lokal pemilik. Disimpan sebagai commit `78e097e` di branch `feat/event-form-redesign` (sudah di-push ke origin). Isinya pada form event: warna jersey, kiper per tim, pot pemain yang menyesuaikan jumlah tim, dan memuat `/config` lengkap.
- Yang dikerjakan:
  1. Merge `origin/main` (`54f164f`, sudah memuat F1 PR #1 dan #2) ke branch.
  2. Konflik di `frontend/src/EventManagementPage.jsx` diselesaikan dengan mempertahankan redesign lalu menerapkan ulang perubahan auth dari `main`:
     1. Ke-15 panggilan API memakai `apiFetch` dan `API_URL` bersama dari `./api`.
     2. Kontrol khusus admin disembunyikan lewat `useIsAdmin` (buat/edit/acak/hapus event, tambah/hapus peserta), sama seperti `main`.
     3. `fetchEvents` / `fetchPlayers` dibungkus `useCallback`.
  3. Bundle `backend/public` di-build ulang (`index-CTMklPTl.js`).
- File berubah: `frontend/src/EventManagementPage.jsx`, `backend/public/*` (hasil build)
- Tes / lint / build: lulus (lint frontend 0 error 0 warning; build frontend OK; backend `npm test` 10 file / 395 tes lulus). Belum dites di browser.
- Status: sebagian (merge commit `d59436b`, belum di-push; PR belum dibuat)
- Tindak lanjut:
  1. Push branch dan buat PR ke `main` (oleh pemilik); uji manual di browser.
  2. Untuk review (perilaku redesign sendiri, tidak diubah oleh port):
     1. Menyimpan event juga menimpa config global (`POST /api/config`).
     2. `formasi` di-hardcode `"4-4-2"` pada payload event.

### 2026-12-12 — dokumentator — Koreksi status F2: CLAUDE.md selaras, perbaikan pasca-review selesai
- Rencana: rencana/2026-12-12-akun-member.md (tugas T7)
- Koreksi atas entri "dokumentator — Dokumentasi hasil F2 (akun member)" di bawah:
  1. Perbedaan no. 1 ("CLAUDE.md belum mencerminkan F2") sudah tidak berlaku. CLAUDE.md diperbarui koordinator di commit `3257b27` dan sekarang selaras dengan F2: Peta fitur 1.4, 1.5, 2.1, 2.2 [ada]; akses member tidak lagi "hanya GET"; klaim `tv`, `mustChangePassword`, `/api/me/profile`, `/api/me/password`, `/api/logout`, aturan nonaktif pemain. Diverifikasi dari isi CLAUDE.md di `HEAD`.
  2. Perbedaan no. 3 dan status "sedang dikerjakan" di entri api-dev dan reviewer: ketiga perbaikan sudah selesai (entri di bawah ini).
- Yang dikerjakan: rencana F2 (T7, perbaikan kecil, CLAUDE.md dicentang; tabel temuan review diperbarui), FSD v0.4.1, README.
- File berubah: `docs/rencana/2026-12-12-akun-member.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan (hanya dokumentasi)
- Status: selesai
- Tindak lanjut: pemilik menentukan urutan merge, menguji migrasi, dan memutuskan kasus admin A vs pemain admin B.

### 2026-12-12 — web-dev — Sembunyikan reset password akun sendiri di Kelola User
- Rencana: rencana/2026-12-12-akun-member.md (tindak lanjut temuan review T6 no. 7)
- Yang dikerjakan:
  1. `UserManagementPage.jsx`: tombol Reset Password tidak tampil di kartu akun sendiri; diganti tautan "Ganti password Anda lewat Profil Saya" (`/profile`).
  2. `api.js`: terjemahan pesan `"Use your profile to change your own password."` dan `"Not found."` ("Data tidak ditemukan.").
  3. Bundle `backend/public` di-build ulang (`index-DDMsQ4QQ.js` menggantikan `index-BfrvkC4f.js`).
- File berubah: `frontend/src/UserManagementPage.jsx`, `frontend/src/api.js`, `backend/public/index.html`, `backend/public/assets/*` (commit `923daba`)
- Tes / lint / build: lulus (lint frontend 0 error 0 warning; build sukses; backend 701 tes)
- Status: selesai
- Tindak lanjut: tidak ada.

### 2026-12-12 — api-dev — Perbaikan pasca-review F2 + CLAUDE.md
- Rencana: rencana/2026-12-12-akun-member.md (tindak lanjut temuan review T6 no. 3, 6, 7, 8)
- Yang dikerjakan:
  1. `server.js`: `app.use("/api", ...)` setelah semua route API membalas 404 `{ error: "Not found." }` untuk `/api` tak dikenal; tanpa middleware auth, jadi selalu 404 meski tanpa token. SPA fallback hanya untuk path non-API.
  2. `userService.resetPassword(actor, id, password)`: target = diri sendiri -> 400 `"Use your profile to change your own password."`.
  3. User seed (`initDatabase` di `server.js` dan `prisma/seed.js`) dibuat dengan `mustChangePassword = true`, hanya saat dibuat (user yang sudah ada tidak diubah).
  4. CLAUDE.md diperbarui untuk F2 (oleh koordinator, dalam commit yang sama).
- File berubah: `CLAUDE.md`, `backend/server.js`, `backend/services/userService.js`, `backend/prisma/seed.js`, `backend/tests/accessControl.test.js`, `backend/tests/seedUsers.test.js` (baru), `backend/tests/userServiceF2.test.js` (commit `3257b27`)
- Tes / lint / build: lulus (backend 701 tes)
- Status: selesai
- Tindak lanjut: user lama di DB produksi tidak otomatis wajib ganti password; checklist deploy F1 (R-06) tetap berlaku.

### 2026-12-12 — dokumentator — Dokumentasi hasil F2 (akun member)
- Rencana: rencana/2026-12-12-akun-member.md (tugas T7)
- Yang dikerjakan:
  1. Rencana F2: T1-T6 dicentang, T7 berjalan; pertanyaan terbuka no. 1 dijawab, no. 4-6 ditambah; checklist deploy F2 diperbarui; tabel temuan review T6.
  2. Koreksi `keputusan/2026-12-12-pencabutan-token.md`: klaim JWT `tv` (bukan `tokenVersion`); token tanpa `tv` -> 401, semua user login ulang sekali setelah deploy F2. Isi lama tidak dihapus.
  3. Catatan implementasi di `keputusan/2026-12-12-nonaktif-pemain-dan-akun.md` (400 untuk pemain milik akun sendiri; pertanyaan admin A vs pemain admin B).
  4. FSD v0.4: FR-14, FR-15 [ada] (branch `feat/member-f2`); endpoint, model data `User`, halaman `/profile` dan `/change-password`; R-04 teratasi setelah F2 dideploy. BRD v0.3: BR-04, BR-05 [ada]. README: status modul, rencana aktif, risiko.
  5. Fakta diverifikasi dari `backend/server.js`, `middleware/auth.js`, `services/authService.js`, `userService.js`, `playerService.js`, `memberService.js`, `prisma/schema.prisma`, migrasi `20261212120000_link_user_player`, `frontend/src/api.js`, `App.jsx`, `ProfilePage.jsx`, `ChangePasswordPage.jsx`, `ChangePasswordForm.jsx`, `PlayerManagementPage.jsx`, `UserManagementPage.jsx`, dan `git log feat/auth-f1..HEAD`.
- Perbedaan dokumen vs kode / CLAUDE.md:
  1. CLAUDE.md "Catatan yang diketahui" masih menyebut member hanya GET dan belum menyebut `GET /api/me/profile`, `POST /api/me/password`, `POST /api/logout`, klaim `tv`, dan `mustChangePassword`. Peta fitur 1.4 dan 2.2 masih [rencana]. Sedang diperbarui koordinator (dokumentator tidak mengubah CLAUDE.md).
  2. Rencana F2 menyebut `POST /api/users` tidak berubah; di kode `createUser` kini juga menyetel `mustChangePassword = true` (akun buatan admin wajib ganti password). Dicatat di FSD.
  3. Kode saat dokumentasi ditulis: `/api/...` tak dikenal masih dibalas `index.html`, admin masih bisa me-reset password sendiri, seed belum `mustChangePassword = true`. Perbaikan sedang dikerjakan api-dev; FSD menandainya "sedang dikerjakan".
- File berubah: `docs/keputusan/2026-12-12-pencabutan-token.md`, `docs/keputusan/2026-12-12-nonaktif-pemain-dan-akun.md`, `docs/rencana/2026-12-12-akun-member.md`, `docs/FSD.md`, `docs/BRD.md`, `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan (hanya dokumentasi)
- Status: selesai
- Tindak lanjut:
  1. Dokumentator: catat hasil perbaikan kecil api-dev setelah selesai (status FSD, LOG).
  2. Pemilik: urutan merge F1/F2, uji migrasi, keputusan admin A vs pemain admin B.

### 2026-12-12 — agen utama — Merge `feat/auth-f1` ke `feat/member-f2`
- Rencana: rencana/2026-12-12-akun-member.md (sinkronisasi branch; temuan review T6 no. 2)
- Yang dikerjakan:
  1. Merge `feat/auth-f1` ke `feat/member-f2` (commit `050c5ec`, merge biasa, bukan rebase); menarik `ebc9154` (perbaikan warning lint react-hooks/exhaustive-deps) dan `5e4c204` (entri LOG).
  2. Konflik diselesaikan di `frontend/src/PlayerManagementPage.jsx`, `docs/progres/LOG.md`, dan `backend/public/index.html` (bundle di-build ulang, asset `index-BfrvkC4f.js` menggantikan `index-DW6xPop6.js`).
- File berubah: `frontend/src/ConfigPage.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/PlayerManagementPage.jsx`, `backend/public/index.html`, `backend/public/assets/*`, `docs/progres/LOG.md`
- Tes / lint / build: lulus (lint frontend 0 error 0 warning; backend 633 tes lulus; build OK)
- Status: selesai
- Tindak lanjut: urutan merge ke `main` diputuskan pemilik.

### 2026-12-12 — reviewer — Review keamanan F2
- Rencana: rencana/2026-12-12-akun-member.md (tugas T6)
- Yang dikerjakan:
  1. Review semua file F2: tidak ditemukan bug logika.
  2. Harus sebelum merge: sinkron dengan F1 (selesai di `050c5ec`), perbarui CLAUDE.md, koreksi dokumen pencabutan token (klaim `tv`), uji migrasi di Neon dev + snapshot produksi.
  3. Saran: 404 JSON untuk path `/api` tak dikenal (saat ini SPA fallback mengirim `index.html`); admin tidak boleh me-reset password sendiri lewat `/api/users/:id/reset-password`; user seed dibuat dengan `mustChangePassword = true`.
  4. Perlu keputusan pemilik: admin A boleh menonaktifkan pemain yang terhubung ke akun admin B, dan akun B ikut nonaktif.
- File berubah: tidak ada (review)
- Tes / lint / build: lulus (633 tes backend; lint dan build frontend lulus)
- Status: selesai
- Tindak lanjut: saran no. 3 sedang dikerjakan api-dev; no. 4 menunggu pemilik; CLAUDE.md oleh koordinator.

### 2026-12-12 — web-dev — UI akun member: profil, ganti password wajib, kelola akun pemain
- Rencana: rencana/2026-12-12-akun-member.md (tugas T4, T5)
- Yang dikerjakan:
  1. `ProfilePage.jsx` baru (`/profile`, menu "Profil Saya"): akun, data pemain termasuk `noHp` sendiri, riwayat event (judul, tanggal, status, posisi, tim), form ganti password.
  2. `ChangePasswordPage.jsx` baru (`/change-password`) dan `ChangePasswordForm.jsx` (komponen bersama): ganti password wajib; selama `mustChangePassword` semua route lain diarahkan ke sini dan menu disembunyikan.
  3. `api.js`: `logout()` memanggil `POST /api/logout`; `changeOwnPassword()` menyimpan token baru; 403 `MUST_CHANGE_PASSWORD` memicu event `auth:must-change-password`; terjemahan pesan galat.
  4. `PlayerManagementPage.jsx`: kolom akun (username, aktif/nonaktif atau "Belum punya akun"), tombol "Buat akun" (`POST /api/players/:id/account`), konfirmasi nonaktif pemain menyebut akun ikut nonaktif.
  5. `UserManagementPage.jsx`: kolom pemain terhubung, badge wajib ganti password, "Hubungkan ke pemain" / "Lepas pemain" (`PATCH /api/users/:id` `playerId`).
  6. `App.jsx`, `LoginPage.jsx`: redirect setelah login ke `/change-password` bila wajib; route `ProtectedRoute allowMustChange`.
- File berubah: `frontend/src/ProfilePage.jsx` (baru), `frontend/src/ChangePasswordPage.jsx` (baru), `frontend/src/ChangePasswordForm.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/LoginPage.jsx`, `frontend/src/PlayerManagementPage.jsx`, `frontend/src/UserManagementPage.jsx`, `frontend/src/api.js`, `backend/public/*` (commit `536c96e`)
- Tes / lint / build: lulus (lint dan build frontend; hasil akhir setelah merge `050c5ec`: lint 0 warning)
- Status: selesai
- Tindak lanjut: uji manual oleh pemilik pada smoke test deploy F2.

### 2026-12-12 — penguji — Tes akses route F2
- Rencana: rencana/2026-12-12-akun-member.md (tugas T3)
- Yang dikerjakan:
  1. `accessControl.test.js`: route F2 ditambahkan ke tabel `ROUTES`; matriks akses untuk `GET /api/me/profile`, `POST /api/me/password`, `POST /api/logout`, `POST /api/players/:id/account`.
  2. Tes 403 `MUST_CHANGE_PASSWORD` dan route yang dikecualikan, penolakan token dengan `tv` lama / tanpa `tv`, dan privasi profil (`noHp` hanya milik sendiri).
- File berubah: `backend/tests/accessControl.test.js` (commit `2ed0ee1`)
- Tes / lint / build: lulus (backend 633 tes)
- Status: selesai
- Tindak lanjut: route baru berikutnya tetap wajib masuk tabel `ROUTES`.

### 2026-12-12 — api-dev — Backend F2: relasi Player-User, wajib ganti password, pencabutan token
- Rencana: rencana/2026-12-12-akun-member.md (tugas T1, T2)
- Yang dikerjakan:
  1. Skema: `User.playerId` (`Int?` `@unique`, FK `ON DELETE SET NULL`), `mustChangePassword` (default `false`), `tokenVersion` (default `0`); migrasi `20261212120000_link_user_player`.
  2. `authService`: JWT `{ sub, username, role, tv }`; `changeOwnPassword` (cek password lama, kosongkan `mustChangePassword`, naikkan `tokenVersion`, token baru); `logout` (naikkan `tokenVersion`); `toSessionUser` menambah `playerId`, `mustChangePassword`.
  3. `middleware/auth.js`: token tanpa `tv` atau `tv` != DB -> 401; selama `mustChangePassword` hanya `GET /api/me`, `POST /api/me/password`, `POST /api/logout` yang lolos, lainnya 403 `code: "MUST_CHANGE_PASSWORD"`.
  4. `userService`: `createAccountForPlayer` (pemain harus ada 404, aktif 400, belum punya akun 409); `PATCH /api/users/:id` menerima `playerId` (hubungkan / `null` = lepas); `createUser` dan `resetPassword` menyetel `mustChangePassword = true`; reset menaikkan `tokenVersion`; daftar user memuat `player { id, nama }`.
  5. `playerService`: nonaktif pemain ikut menonaktifkan akun (satu transaksi); admin tidak bisa menonaktifkan pemain yang terhubung ke akunnya sendiri (400); daftar pemain untuk admin memuat `account`.
  6. `memberService` baru: `GET /api/me/profile` (data pemain sendiri termasuk `noHp` + riwayat event dan tim).
- File berubah: `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261212120000_link_user_player/migration.sql` (baru), `backend/server.js`, `backend/middleware/auth.js`, `backend/services/authService.js`, `backend/services/userService.js`, `backend/services/playerService.js`, `backend/services/memberService.js` (baru), `backend/tests/accessControl.test.js`, `backend/tests/authMiddleware.test.js`, `backend/tests/authService.test.js`, `backend/tests/memberService.test.js` (baru), `backend/tests/playerDeactivation.test.js` (baru), `backend/tests/userServiceF2.test.js` (baru) (commit `9c4ee0f`)
- Tes / lint / build: lulus (hasil akhir 633 tes backend setelah `2ed0ee1` dan merge `050c5ec`); migrasi belum diuji di DB nyata
- Status: selesai; perbaikan kecil pasca-review sedang dikerjakan (404 JSON untuk `/api` tak dikenal, larangan reset password sendiri, seed `mustChangePassword = true`)
- Tindak lanjut: pemilik menguji migrasi di Neon dev dan snapshot produksi.

### 2026-12-12 — perencana — Rencana F2 akun member (disetujui)
- Rencana: rencana/2026-12-12-akun-member.md (T1-T7)
- Yang dikerjakan:
  1. Rencana F2: relasi `Player` <-> `User`, tampilan dan profil member (data diri + riwayat event), wajib ganti password saat login pertama, pencabutan token. Disetujui pemilik 2026-12-12.
  2. Skema aditif: `User.playerId` (`Int?` `@unique`, FK ke `players`, `ON DELETE SET NULL`), `User.mustChangePassword` (default `false`), `User.tokenVersion` (default `0`); migrasi `20261212120000_link_user_player` dibuat offline dengan `prisma migrate diff`.
  3. Tugas: T1 skema + migrasi (api-dev), T2 service + endpoint (api-dev), T3 tes akses (penguji), T4 UI admin (web-dev), T5 UI member `/profile` (web-dev), T6 review keamanan (reviewer), T7 dokumentasi (dokumentator).
  4. Branch `feat/member-f2` bertumpuk di atas `feat/auth-f1`; perubahan F1 ditarik dengan merge, bukan rebase.
  5. Keputusan baru: `keputusan/2026-12-12-pembuatan-akun-member.md`, `keputusan/2026-12-12-pencabutan-token.md`, `keputusan/2026-12-12-nonaktif-pemain-dan-akun.md`; tambahan F2 di `keputusan/2026-12-12-hak-akses-member.md`.
  6. Dokumentator: FSD v0.3 (FR-14, FR-15 tetap [rencana] dengan rujukan rencana F2; update R-04, R-05; catatan 1.6), README, indeks rencana dan keputusan, peta fase di rencana F1.
- Perbedaan dokumen vs CLAUDE.md:
  1. CLAUDE.md (Aturan kerja) meminta migrasi dibuat dengan `npx prisma migrate dev` di DB dev; F2 membuat migrasi offline dengan `prisma migrate diff` karena tidak ada DB dev. Kompensasi: uji wajib oleh pemilik di branch Neon dev dan snapshot produksi sebelum merge. CLAUDE.md tidak diubah dokumentator.
  2. CLAUDE.md "Catatan yang diketahui" menyebut member hanya GET; F2 menambah `POST /api/me/password` dan `POST /api/logout` untuk member (akun sendiri). Perlu diperbarui di CLAUDE.md setelah F2 selesai.
  3. Isi kode F2 (backend sedang dikerjakan agen lain secara paralel) belum diperiksa; endpoint dan model data FSD baru ditulis setelah T1/T2 selesai.
- File berubah: tidak ada file kode (rencana; file dokumentasi ditulis oleh dokumentator)
- Tes / lint / build: tidak berlaku
- Status: selesai
- Tindak lanjut:
  1. Pemilik: uji migrasi `20261212120000_link_user_player` di branch Neon dev dan snapshot DB produksi sebelum merge (merge = `migrate deploy` ke produksi).
  2. Pemilik: rate limit login (R-05) makin mendesak karena akun bertambah; domain CORS (R-02) masih terbuka.
  3. api-dev: tetapkan daftar endpoint yang dikecualikan dari 403 `MUST_CHANGE_PASSWORD` dan perilaku token lama tanpa `tokenVersion`.

### 2026-12-12 — agen utama — Perbaikan warning lint frontend (react-hooks/exhaustive-deps)
- Rencana: tidak ada file rencana (perbaikan lint di branch `feat/auth-f1`; dikerjakan langsung oleh agen utama, tanpa subagen web-dev)
- Konteks: sebelumnya pada hari yang sama tes/lint/build sudah diverifikasi pada `4b0ba04` dan PR `feat/auth-f1` -> `main` disiapkan (link compare diberikan ke pemilik; `gh` CLI tidak terpasang sehingga PR belum dibuat oleh agen).
- Yang dikerjakan:
  1. `ConfigPage.jsx`: helper murni `adjustArrayToSize` / `adjustPotsToTeamCount` dipindah ke module scope.
  2. `EventManagementPage.jsx` dan `PlayerManagementPage.jsx`: fungsi fetch dibungkus `useCallback` (kunci `statusFilter` / `filters`) dan dipakai sebagai dependency effect.
  3. Bundle `backend/public` di-build ulang (asset baru `index-CKMnQPFg.js` menggantikan `index-DItpgzlX.js`).
  4. Tidak ada perubahan perilaku.
- File berubah: `frontend/src/ConfigPage.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/PlayerManagementPage.jsx`, `backend/public/*` (hasil build)
- Tes / lint / build: lulus (lint frontend 0 error 0 warning, sebelumnya 3 warning; build frontend OK; backend `npm test` 10 file / 395 tes lulus)
- Status: selesai (commit `ebc9154`, belum di-push)
- Tindak lanjut:
  1. Push `feat/auth-f1` dan buat PR ke `main` (oleh pemilik).
  2. Sebelum deploy: set `JWT_SECRET` di env Vercel.

### 2026-12-12 — dokumentator — Dokumentasi hasil F1 (auth server-side)
- Rencana: rencana/2026-12-12-autentikasi-server.md (semua tugas)
- Yang dikerjakan:
  1. Membuat file rencana F1 dan tiga catatan keputusan (metode autentikasi, pemetaan peran, hak akses member).
  2. BRD v0.2: BR-02 dan BR-03 [ada]; batasan no. 4 diperbarui, no. 5 ditambah.
  3. FSD v0.2: FR-03, FR-04 [ada]; FR-16 baru; alur login/kelola user baru; endpoint `/api/me` dan `/api/users`; kolom Akses di semua tabel endpoint; R-01 teratasi, R-02 tetap, R-04 s.d. R-06 baru; catatan 3.7 no. 6 teratasi.
  4. `docs/README.md`: status modul 1 dan 2, risiko + checklist deploy, rencana aktif, keputusan terbaru.
  5. Fakta diverifikasi dari `backend/server.js`, `backend/middleware/auth.js`, `backend/services/*.js`, `frontend/src/api.js`, `App.jsx`, `UserManagementPage.jsx`, dan `git log main..HEAD`.
- Catatan CLAUDE.md di branch `feat/auth-f1`:
  1. Commit `1e37d45` sudah memperbarui CLAUDE.md: Peta fitur 1, 1.2, 1.3 menjadi [ada]; "Catatan yang diketahui" diganti dengan catatan auth (JWT HS256 7 hari, `requireAuth` membaca ulang role/`isActive`, role `user` = member, member hanya GET, aturan tabel `ROUTES`, `noHp`, `api.js`).
  2. Working copy CLAUDE.md di worktree masih punya perubahan belum di-commit (3 baris aturan "Dokumentasi" yang memanggil agen dokumentator). Folder `docs/` dan `.claude/agents/dokumentator.md` juga belum dilacak git. Tidak diubah oleh dokumentator.
- Perbedaan dokumen vs kode yang ditemukan:
  1. CLAUDE.md menyebut "Member hanya GET", tetapi tidak menyebut route publik tanpa token: `POST /api/login`, `GET /api/config/formations`, `GET /api/config/colors`, `GET /api/config/positions` (tercatat publik di `accessControl.test.js`). Sudah dicatat di FSD dan keputusan hak akses.
  2. Peta fitur 1 di CLAUDE.md [ada], sedangkan FSD FR-05 (logout mencabut sesi) tetap [sebagian] karena JWT stateless (R-04).
  3. Status [ada] untuk F1 baru berlaku di branch `feat/auth-f1`; `main` dan produksi belum memuat perubahan ini.
- File berubah: `docs/rencana/2026-12-12-autentikasi-server.md` (baru), `docs/keputusan/2026-12-12-metode-autentikasi.md` (baru), `docs/keputusan/2026-12-12-pemetaan-peran.md` (baru), `docs/keputusan/2026-12-12-hak-akses-member.md` (baru), `docs/rencana/README.md`, `docs/keputusan/README.md`, `docs/BRD.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/LOG.md`
- Tes / lint / build: tidak dijalankan (hanya dokumentasi)
- Status: selesai
- Tindak lanjut:
  1. Tindak lanjut no. 2 (istilah peran) dan no. 3 (rencana auth) dari entri inisialisasi sudah terjawab; penanganan nama pemain di `backend/config.json` masih menunggu pemilik.
  2. Pemilik: buat PR `feat/auth-f1`, putuskan rate limit login dan domain CORS, jalankan checklist deploy.

### 2026-12-12 — reviewer — Review keamanan F1 dan perbaikan temuan
- Rencana: rencana/2026-12-12-autentikasi-server.md (tugas T6)
- Yang dikerjakan:
  1. Review: tidak ditemukan celah autentikasi/otorisasi pada route.
  2. Temuan yang diperbaiki (commit `1e37d45`):
     1. Enumerasi username lewat waktu respons login: login membandingkan password dengan hash bcrypt dummy bila username tidak ada atau user nonaktif.
     2. `error.message` internal bocor ke klien: `services/errors.js` (`ServiceError`, `toHttpError`) memetakan galat tak terduga ke pesan generik; detail hanya di log server.
     3. Update parsial pemain/event menghapus field yang tidak dikirim (mis. `noHp`): diperbaiki di `playerService` / `eventService`.
     4. Validasi username 3-32 karakter `[A-Za-z0-9._-]` dan password 8-72 byte.
     5. `api.js` hanya memasang token untuk request ke `API_URL`.
     6. Efek samping: `POST /api/events/:id/randomize` kini 404 untuk event tidak ada (FSD 3.7 no. 6 teratasi).
  3. Temuan ditunda:
     1. Rate limit login (butuh `express-rate-limit`, menunggu keputusan pemilik).
     2. CORS `origin: true` (menunggu keputusan domain).
     3. Token tidak dicabut saat reset password (butuh `tokenVersion` + migrasi).
     4. `updateParticipant` / `removeParticipant` tidak mengecek `eventId`.
- File berubah: `CLAUDE.md`, `backend/server.js`, `backend/services/authService.js`, `backend/services/errors.js` (baru), `backend/services/eventService.js`, `backend/services/playerService.js`, `backend/services/randomizerService.js`, `backend/services/userService.js`, `backend/tests/accessControl.test.js`, `backend/tests/authService.test.js`, `backend/tests/errors.test.js` (baru), `backend/tests/partialUpdate.test.js` (baru), `backend/tests/randomizerErrors.test.js` (baru), `backend/tests/userService.test.js`, `frontend/src/api.js`, `backend/public/` (build ulang)
- Tes / lint / build: lulus (395 tes backend; lint frontend 0 error, 3 warning lama; build sukses)
- Status: selesai (temuan ditunda tercatat di FSD R-02, R-04, R-05 dan 3.7 no. 5)
- Tindak lanjut: keputusan pemilik untuk empat temuan ditunda; branch `feat/auth-f1` sudah di-push ke origin, PR belum dibuat.

### 2026-12-12 — web-dev — Klien API frontend, route sadar peran, halaman Kelola User
- Rencana: rencana/2026-12-12-autentikasi-server.md (tugas T3, T4 bagian frontend)
- Yang dikerjakan:
  1. `frontend/src/api.js`: `apiFetch`/`apiJson` memasang `Authorization: Bearer`, logout otomatis saat 401 (event `auth:logout`), token hanya dikirim ke `API_URL`; hook `useCurrentUser`, `useIsAdmin`.
  2. `App.jsx`: `ProtectedRoute` sadar peran (`/` dan `/users` admin-only; member diarahkan ke `/events`), validasi sesi via `/api/me`, menu per peran.
  3. Tombol aksi (tambah/ubah/hapus, peserta, acak) disembunyikan untuk member di halaman Players, Events, Results, Configuration.
  4. `UserManagementPage.jsx` baru: daftar, tambah, ubah peran, aktif/nonaktif, reset password.
  5. Build frontend disalin ke `backend/public/`.
- File berubah: `frontend/src/api.js` (baru), `frontend/src/UserManagementPage.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/LoginPage.jsx`, `frontend/src/ConfigPage.jsx`, `frontend/src/EventManagementPage.jsx`, `frontend/src/PlayerManagementPage.jsx`, `frontend/src/ResultsPage.jsx`, `backend/public/index.html`, `backend/public/assets/*` (commit `d915187`)
- Tes / lint / build: lulus (lint 0 error, 3 warning lama; build sukses; hasil akhir setelah `1e37d45`)
- Status: selesai
- Tindak lanjut: tidak ada di luar checklist deploy (semua user login ulang).

### 2026-12-12 — penguji — Tes hak akses berbasis tabel untuk semua route
- Rencana: rencana/2026-12-12-autentikasi-server.md (tugas T5)
- Yang dikerjakan:
  1. `backend/tests/accessControl.test.js`: tabel `ROUTES` (akses `public` / `member` / `admin`) untuk semua route; menguji 401 tanpa token/token tidak valid, 403 untuk member di route admin, `noHp` tidak terkirim ke non-admin, dan perilaku login.
  2. Menambah `supertest` sebagai devDependency.
- File berubah: `backend/tests/accessControl.test.js` (baru), `backend/package.json`, `backend/package-lock.json` (commit `3d9f1f0`; diperluas di `1e37d45`)
- Tes / lint / build: lulus (bagian dari 395 tes backend)
- Status: selesai
- Tindak lanjut: setiap route baru wajib ditambahkan ke tabel `ROUTES` (sudah dicatat di CLAUDE.md).

### 2026-12-12 — api-dev — Auth JWT server-side, peran, dan API kelola user
- Rencana: rencana/2026-12-12-autentikasi-server.md (tugas T1, T2, T4 bagian backend)
- Yang dikerjakan:
  1. `services/authService.js`: login bcrypt, sign/verify JWT HS256 7 hari dari `JWT_SECRET` (tanpa default).
  2. `middleware/auth.js`: `requireAuth` (verifikasi Bearer, lalu membaca ulang `isActive` dan `role` dari DB) dan `requireRole`.
  3. `services/roles.js`: `ROLES.ADMIN = "admin"`, `ROLES.MEMBER = "user"`.
  4. `services/playerPrivacy.js`: `noHp` dibuang dari respons untuk non-admin (`forViewer`).
  5. `services/userService.js` + endpoint `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id`, `POST /api/users/:id/reset-password`; `GET /api/me`; `POST /api/login` mengembalikan `token`.
  6. Semua route di `server.js` diberi akses `memberOnly` / `adminOnly`; route referensi `/api/config/formations|colors|positions` tetap publik.
- File berubah: `backend/middleware/auth.js` (baru), `backend/services/authService.js` (baru), `backend/services/roles.js` (baru), `backend/services/playerPrivacy.js` (baru), `backend/services/userService.js` (baru), `backend/server.js`, `backend/.env.example`, `backend/package.json`, `backend/package-lock.json`, `backend/tests/authMiddleware.test.js`, `backend/tests/authService.test.js`, `backend/tests/playerPrivacy.test.js`, `backend/tests/userService.test.js` (commit `18eaed3`)
- Tes / lint / build: lulus (hasil akhir 395 tes backend setelah `1e37d45`); tidak ada migrasi skema
- Status: selesai
- Tindak lanjut: isi `JWT_SECRET` di setiap lingkungan (checklist deploy).

### 2026-12-12 — perencana — Rencana F1 autentikasi server-side (disetujui)
- Rencana: rencana/2026-12-12-autentikasi-server.md (T1-T6)
- Yang dikerjakan:
  1. Menyusun peta fase F1-F6 (F1 auth + peran + kelola user; F2 akun member; F3 pendaftaran event + kuota; F4 kehadiran, poin, leaderboard; F5 pertandingan, statistik, dokumentasi, riwayat; F6 pre-order).
  2. Merinci tugas F1: T1 authService, T2 middleware + login + `/api/me`, T3 klien API frontend, T4 kelola user, T5 tes hak akses, T6 review keamanan.
  3. Rencana disetujui pemilik 2026-12-12, beserta tiga keputusan: `keputusan/2026-12-12-metode-autentikasi.md`, `keputusan/2026-12-12-pemetaan-peran.md`, `keputusan/2026-12-12-hak-akses-member.md`.
  4. Konteks: commit `40fd331` (setup agentic: CLAUDE.md, sub-agen, pagar pengaman, tes awal, CI) menjadi dasar branch `feat/auth-f1`.
- File berubah: tidak ada file kode (rencana; file rencana ditulis oleh dokumentator)
- Tes / lint / build: tidak berlaku
- Status: selesai
- Tindak lanjut: pelaksanaan oleh api-dev, web-dev, penguji, reviewer (entri di atas).

### 2026-12-12 — dokumentator — Inisialisasi dokumentasi (BRD, FSD)
- Rencana: tidak ada (inisialisasi dokumentasi)
- Yang dikerjakan:
  1. Membuat `docs/BRD.md` (BR-01 s.d. BR-23) dari CLAUDE.md.
  2. Membuat `docs/FSD.md` per modul dari kode nyata (`backend/server.js`, `backend/services/`, `backend/randomizer.js`, `backend/prisma/schema.prisma`, `frontend/src/*Page.jsx`).
  3. Membuat `docs/README.md`, `docs/rencana/README.md`, `docs/keputusan/README.md`, dan log ini.
- Kondisi git saat dokumentasi ditulis:
  1. Branch aktif `main`; commit terakhir `05345b2` (Redesign create event form ...). Ada branch lokal `feat/auth-f1` (tercatat di worktree lain).
  2. Perubahan belum di-commit (modified): `.gitignore`, `backend/config.json`, `backend/package-lock.json`, `backend/package.json`, `backend/prisma/seed.js`, `backend/public/index.html`, `backend/server.js`, `frontend/package.json`, `frontend/src/EventManagementPage.jsx`; terhapus: `backend/public/assets/index-DbwYn10e.js`.
  3. Belum dilacak (untracked): `.claude/`, `.github/`, `Agentic AI untuk proyek web & mobile.md`, `CLAUDE.md`, `_ul`, `backend/.env.example`, `backend/public/assets/index-DaZIG-W_.js`, `backend/tests/`, `frontend/.eslintrc.cjs`; ditambah `docs/` dari entri ini.
  4. FSD mendokumentasikan working copy (termasuk perubahan belum di-commit), bukan hanya commit `05345b2`.
- Perbedaan CLAUDE.md vs kode yang ditemukan:
  1. Peran: CLAUDE.md memakai `member`, kode/skema memakai `role` `user` (default `"user"`, seed `admin` dan `user`).
  2. Peta fitur 3.1.8 menyebut "event dan hasil drawing tersimpan": event tersimpan, tetapi endpoint `POST /api/events/:id/save-teams` tidak dipanggil frontend, sehingga hasil drawing belum tersimpan dari UI.
  3. Peta fitur 3.1.1 menyebut formasi tim sebagai data event: form event di frontend mengirim `formasi: "4-4-2"` tetap tanpa pilihan, dan `jumlahTim` diambil dari config generik.
  4. Peta fitur 3.1.4 [ada] (drawing tim per event): `ResultsPage.jsx` hanya membaca format generik (`#CLR`, `#GK`, nama string), sedangkan `/api/events/:id/randomize` mengembalikan `teamColor` dan objek pemain per `GK/DEF/MID/FW`; tampilan hasil drawing per event kemungkinan kosong/salah, dan "acak ulang" memanggil `/api/randomize` generik. Tombol "Simpan & Acak" di form event juga memakai pengacakan generik, bukan peserta event.
  5. Peta fitur 3.1.2 [ada]: `formationService.validateParticipants` ada dan dites, tetapi belum dipanggil endpoint mana pun; `addParticipant` tidak mengecek kuota.
  6. Peta fitur 3.1.1 menyebut "nama event"; field di kode adalah `judul`.
  7. Pengacakan per event: pemain yang tim tujuannya sudah penuh tidak ditempatkan ke tim lain (bisa tidak masuk tim mana pun).
  8. `backend/config.json` (dilacak git) berisi daftar nama pemain yang tampaknya asli; berpotensi bertentangan dengan pagar pengaman #3 (data dummy). Nama tidak disalin ke dokumen.
  9. `backend/package.json` script `build` juga menjalankan `prisma migrate deploy` (selain `postinstall`), relevan bagi pagar pengaman #1.
- File berubah: `docs/BRD.md`, `docs/FSD.md`, `docs/README.md`, `docs/progres/LOG.md`, `docs/rencana/README.md`, `docs/keputusan/README.md`
- Tes / lint / build: tidak dijalankan (hanya dokumentasi)
- Status: selesai
- Tindak lanjut:
  1. Pemilik memutuskan apakah Peta fitur 3.1.2 dan 3.1.4 di CLAUDE.md perlu diturunkan ke [sebagian].
  2. Pemilik memutuskan istilah peran (`member` vs `user`) dan penanganan nama pemain di `backend/config.json`.
  3. Rencana autentikasi server-side (FR-03) perlu dibuat; branch `feat/auth-f1` sudah ada, isinya belum diperiksa.
