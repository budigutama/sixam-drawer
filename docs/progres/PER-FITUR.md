# Progres per fitur — Team Drawer (Six A.M. Fun Football)

| Atribut | Nilai |
| --- | --- |
| Versi | **v9 parsial, 2026-12-14** (`main` = `53ddeec`, PR #27 bagian B; 3.1.4 pot per event [ada] di kode `main`, verifikasi prod tertunda; 3.1.8 direncanakan; angka tidak berubah, total 84; bagian 1.3d). v8 parsial, 2026-12-14 (Peta fitur `CLAUDE.md` working copy `feat/drawing-pot-event`, belum di-commit; kode `main` = `67753a6`; butir baru 3.4, jadi 29 sub-fitur; total 83 -> 84; bagian 1.3c). v7 parsial, 2026-12-14 (`main` = `67753a6`; hanya HTM/status bayar BR-24/BR-25, bagian 1.3b; angka tidak berubah). v6 parsial, 2026-12-14 (`main` = `64d4cfd`, 1.6; bagian 1.3a). **v5, 2026-12-14** (hanya sub-fitur yang tersentuh F5b dan link dokumentasi: 3.1.5, 3.1.6, 3.1.7, 3.2.3, modul 3, total; hitungan di bagian 1.3). v4, 2026-12-13 (v3 2026-12-13 dari `8dab262`; v2 dari `f5d80a4`; v1 dari `94c705d`; ringkasan perubahan di bagian 6). v4 hanya memperbarui sub-fitur yang tersentuh F5a (3.1.4, 3.1.8, modul 3) dan temuan yang tertutup; bagian lain tetap teks v3 |
| Penyusun | dokumentator |
| Acuan | v8: [BRD.md](../BRD.md) BR-01 s.d. BR-26, [FSD.md](../FSD.md) s.d. FR-73 + FR-08, FR-32 s.d. FR-34, Peta fitur `CLAUDE.md` versi working copy 2026-12-14 (disetujui pemilik, belum di-commit, ikut PR B; 1 [ada], 1.6, 3.1.5-3.1.7, 3.2.3, 3.4 [ada]). Semula: [BRD.md](../BRD.md) (BR-01 s.d. BR-23), [FSD.md](../FSD.md) (FR-01 s.d. FR-73), Peta fitur di `CLAUDE.md` (versi di disk 2026-12-13, sudah memuat status F4: 2.4, 2.5, 3.3 [ada]) |
| Kode yang diverifikasi | **v5: `origin/main` = `c2260bc`** (PR #22 `feat/dokumentasi-event`, 2026-12-14 11:00 +0700; sebelumnya PR #21 `feat/pertandingan-f5b` `61721d9`, 10:16 +0700), dibaca dari checkout `feat/rate-limit-login` (= `c2260bc` + pekerjaan T1 rate limit yang belum di-commit, tidak dinilai). Diperiksa: model di `schema.prisma`, service, route di `server.js`, route `App.jsx`, halaman, dan file tes (keberadaan, bukan isi baris per baris). **v4: `origin/main` = `8eb8ca7`** (PR #13 `docs/progres-f4-update`, 2026-12-13 16:18 +0700; sebelumnya PR #12 `feat/teams-f5a` `ce78924`, 16:16 +0700), dibaca dari checkout `fix/drawing-event-simpan-tampil` = `8eb8ca7`; branch lokal `main` tertinggal 36 commit. v3: `origin/main` = `8dab262` (PR #11 `feat/points-f4`, 2026-12-13 15:46 +0700; sebelumnya PR #10 `docs/progres-f3-update` `86b70eb`, PR #9 `3144ae8`). Dibaca dari checkout `docs/progres-f4-update` = `8dab262` (working copy hanya berubah di `docs/`). Branch lokal `main` masih `94c705d` (tertinggal 25 commit dari `origin/main`) |
| Tes yang dijalankan | v5: tidak dijalankan dokumentator (working tree memuat pekerjaan T1 rate limit yang sedang berjalan); angka dari pesan commit `b7dbc6e`: `npm test` 2538 lulus, lint dan build lulus. v4: `npx vitest run` di `backend/`: **21 file, 1435 tes lulus** (dokumentator 2026-12-13 di `8eb8ca7`). v3: **19 file, 1282 tes lulus** (dijalankan dokumentator 2026-12-13 di `8dab262`, durasi 25,5 dtk); lint/build frontend tidak dijalankan dokumentator |
| Branch lain | Diperiksa hanya dengan perintah baca git (`git branch -r`, `git rev-list --count`, `git log`); tidak di-checkout |

> Riwayat versi: v0 (dari `05345b2`) tersimpan di cadangan pemilik (`team-drawer-backup-2026-12-13/files/docs/progres/PER-FITUR.md`)
> dan `stash@{0}`. v1 (dari `94c705d`, total 39%) ada di riwayat git (`b29ee84`). v2 (dari `f5d80a4`, total 54%) ada di riwayat
> git (`da4a4c3`, PR #10). v3 (dari `8dab262`, total 65%) ada di riwayat git (`8eb8ca7`, PR #13). Angka v3, v2, dan v1 tetap
> ditampilkan sebagai pembanding di tabel 1.1 dan 1.2.

## A. Ringkasan progres dan URL fitur (angka diperbarui ke v5; pembaruan v6 untuk 1.6 di bagian 1.3a; v8 di bagian 1.3c)

> **Update v9 (2026-12-14, `main` = `53ddeec`):** bagian B (pengaturan tim dan pot per event di Drawing Tim; BR-26/FR-34) di `main` lewat PR #27
> (commit `f834982`, termasuk `CLAUDE.md` T10). Status: **[ada] di kode `main`, verifikasi prod tertunda** (metode sama dengan bagian A di v7).
> 3.1.4 tetap 100; total tetap 84. Rencana sisa 3.1.8 (pencarian, paginasi, halaman detail) dibuat, menunggu pemilik; 3.1.8 tetap 50. Rincian di bagian 1.3d.
> **Koreksi + update 2026-12-14 (catatan v9, angka tidak berubah):** rencana riwayat event **disetujui** pemilik 2026-12-14 (semua default Q1-Q12;
> semula tertulis "menunggu"). T1-T6 selesai di `feat/riwayat-event` (belum di-commit, 3540 tes lulus, lint/build lulus). 3.1.8 **dalam pengerjaan**,
> tetap 50 sampai merge. Modul 2 di `CLAUDE.md` -> [ada] disetujui lewat Q12 (bagian 5 no. 1 tertutup).

> **Update v8 (2026-12-14, Peta fitur baru; kode `main` = `67753a6`):** pemilik menyetujui ("lanjutkan") usulan T10 dan sesi utama mengubah
> `CLAUDE.md` di branch `feat/drawing-pot-event` (**belum di-commit**, ikut PR B). Peta fitur kini: modul 1 [ada], 1.6 [ada] (verifikasi prod
> tertunda), 3.1.5-3.1.7 dan 3.2.3 [ada], butir baru **3.4 HTM + status bayar + catatan** [ada], 3.1.4 mencakup pot per event + warna per tim.
> Akibat: jumlah sub-fitur 28 -> **29**; 3.4 dinilai 100 (kode di `main` lewat PR #26, verifikasi prod tertunda); modul 3 = 1250/13 = **96**;
> total = 2430/29 = **84** (v7: 83). 3.1.4 tetap 100 untuk cakupan yang ada di `main`; perluasan pot per event + warna pilihan admin baru ada di
> branch `feat/drawing-pot-event` (belum di-commit, belum PR), dinilai ulang setelah PR B di-merge. Kolom "Status menurut CLAUDE.md" kini
> selaras untuk 1, 1.6, 3.1.5-3.1.7, 3.2.3, 3.4, tetapi teks baru itu baru berlaku di `main` setelah PR B di-merge. Rincian di bagian 1.3c.

> **Update v7 (2026-12-14, `main` = `67753a6`):** HTM event dan status bayar + catatan peserta (bagian A; BR-24/BR-25, FR-32/FR-33) di `main`
> lewat PR #26 (commit `1e3c172`, merge `67753a6`). Status: **[ada] di kode `main`, verifikasi prod tertunda** (metode sama dengan 1.6 di v6):
> uji migrasi `20261218090000_htm_pembayaran_peserta` di Neon `dev` (P1001), log build Production menerapkan migrasi itu, snapshot prod,
> DB Preview, Render, uji browser admin + member **belum terbukti**. Belum bernomor di Peta fitur `CLAUDE.md`, jadi tidak masuk angka modul/total
> (total tetap 83; bagian 1.3b). Bagian B (pot per event + warna di Drawing Tim) di branch `feat/drawing-pot-event`: T7 backend selesai, belum di-commit.

> **Update v6 (2026-12-14, `main` = `64d4cfd`):** rate limit login (1.6) di `main` lewat PR #24 (`38f9343`); T6 form event ringkas
> lewat PR #25 (`64d4cfd`). Perubahan angka: 1.6 0 -> 100; modul 1 83 -> 100; total 80 -> 83 (bagian 1.3a). Angka tidak menilai
> deploy (bagian 0 no. 6): migrasi `20261217090000_login_attempts` di DB prod, 429 di prod, uji kotak hitam `X-Forwarded-For`, snapshot,
> Render, uji Postgres di Neon `dev` (P1001), dan uji browser **belum terbukti**. T6 tidak punya nomor di Peta fitur (BR-26), angka tidak berubah.
> Peta fitur `CLAUDE.md` 1.6 masih [rencana] (bagian 5 no. 24).

> **Update v5 (2026-12-14):** F5b (jadwal, skor, statistik, MOTM; PR #21 `61721d9`) dan link dokumentasi event (PR #22
> `c2260bc`) sudah di `origin/main`. Tanda **(F5b)** dan **(dok)** = halaman/endpoint yang ada sejak commit tersebut. Perubahan
> angka: 3.1.5, 3.1.6, 3.1.7, 3.2.3 masing-masing 0 -> 100; modul 3 63 -> 96; total 65 -> 80 (bagian 1.3). 3.1.8 tetap 50
> (pencarian riwayat dan detail event belum ada). Status deploy: prod menyajikan build terbaru (`index-Cbv1H4ue.js`) dan
> route `/api/events/:id/pertandingan` dan `/api/events/:id/dokumentasi` membalas 401 tanpa token (dicek sesi utama, bukan
> dokumentator). Belum terbukti: migrasi `20261215090000_pertandingan_statistik` dan `20261216090000_dokumentasi_event` di DB
> prod (log build Production), snapshot prod sebelum merge, uji browser, uji DB dev (Neon `dev` P1001). Angka progres tidak
> menilai deploy (bagian 0 no. 6). Peta fitur `CLAUDE.md` masih menulis 3.1.5-3.1.7 dan 3.2.3 [rencana] (bagian 5 no. 20).

> Bagian ini ada di atas bagian 0-6; penomoran bagian lama tetap (bagian baru memakai huruf A agar rujukan
> "PER-FITUR bagian 4/5" di LOG dan README tetap benar).
>
> **Update v4 (2026-12-13):** F5a (simpan dan tampil hasil drawing per event, cadangan, validasi `save-teams`) sudah di
> `origin/main` lewat PR #12 (`ce78924`); `origin/main` kini `8eb8ca7` (PR #13, dokumen). Tanda **(F5a)** = halaman/endpoint/
> kemampuan yang ada sejak `ce78924`. Kolom Progres di A.2 = angka v4. Yang berubah dari v3 hanya 3.1.4 (80 -> 100),
> modul 3 (61 -> 63); total tetap 65. Status deploy F5a ke prod: belum diketahui.
>
> **Update v3 (2026-12-13):** F4 (kehadiran, ledger poin, leaderboard) sudah di `origin/main` lewat PR #11 (`8dab262`).
> Tanda **(F4)** = halaman/endpoint/kemampuan yang ada sejak `8dab262`, tidak ada di `f5d80a4`. Tanda **(F3)** tetap berarti
> "ada sejak `f5d80a4` (PR #7)". Kolom Status dan Progres di A.2 = angka v3; angka v2 dan v1 ada di bagian 1.1.
>
> **Update status deploy (2026-12-13, diverifikasi sesi utama, bukan dokumentator):** prod menyajikan bundel
> `index-D2oSOXRZ.js` = `main` `7a8a6d9` (PR #16). Jadi sidebar (PR #15), menu Results disembunyikan untuk member, dan route
> `/results` `adminOnly` (PR #16) **sudah live di prod**. Deploy PR #16 sempat gagal dan berhasil setelah pemilik Redeploy tanpa
> perubahan; penyebab belum diketahui (dugaan P1002 advisory lock `prisma migrate deploy`), ditindaklanjuti di
> [rencana migrasi deploy aman](../rencana/2026-12-13-migrasi-deploy-aman.md) (menunggu). Kode F4 berjalan di prod
> (`/api/points/leaderboard` membalas 401); keberadaan tabel migrasi F4 di DB prod: belum dibuktikan. Paragraf di bawah tetap sebagai riwayat.
>
> **Status deploy prod: belum diketahui.** Dokumentator tidak membuka atau login ke prod. `vercel.json` `buildCommand`
> menjalankan `prisma migrate deploy`, jadi bila Vercel membangun ulang dari `main`, migrasi F4
> `20261214090000_points_attendance` ikut jalan ke DB yang ada di env deploy; apakah build itu sudah terjadi: belum diketahui.
> Semua kalimat bertanda F3/F4 di bawah hanya berlaku di prod bila prod sudah menjalankan commit tersebut.

### A.1 URL dasar

| Lingkungan | URL | Keterangan |
| --- | --- | --- |
| Prod | https://sixam-drawer.vercel.app | Dicek koordinator 2026-12-13 sebelum F4 di-merge (bukan dokumentator): halaman login tampil, `/api/login` merespons normal, endpoint lain 401 tanpa login. Commit yang berjalan di prod: belum diketahui. Deploy lewat `vercel.json`: semua path diteruskan ke `backend/server.js`, yang melayani `backend/public/` dan fallback SPA ke `index.html`, jadi route frontend bisa dibuka langsung |
| Lokal (backend + hasil build) | http://localhost:3001 | `cd backend && npm run dev`; melayani API dan `backend/public/` |
| Lokal (Vite dev) | http://localhost:5173 | `cd frontend && npm run dev`; API ke `VITE_API_URL` atau `/api` (`api.js` baris 4) |

### A.2 Tabel ringkas per fitur

Sumber: route di `frontend/src/App.jsx` (`<Routes>`; `main.jsx` hanya membungkus `BrowserRouter`), menu di header `App.jsx`,
guard `ProtectedRoute` (`adminOnly`, `allowMustChange`), `isAdmin` di halaman, dan `memberOnly` (= `requireAuth`) /
`adminOnly` (= `requireAuth` + `requireRole(admin)`) di `backend/server.js`. Kolom "Progres %" = v4 (`8eb8ca7`, bagian 1.1).
F5a menambah route `/events/:id/tim` (`ProtectedRoute` tanpa `adminOnly`, `App.jsx` baris 170-176); menu header tidak berubah.
F4 menambah satu route halaman: `/leaderboard` (`ProtectedRoute` tanpa `adminOnly`, `App.jsx` baris 176-183) dan menu
"Leaderboard" untuk semua user login (baris 116). Prefix prod: `https://sixam-drawer.vercel.app`.

| No | Fitur | Status | Progres % | URL halaman | Peran | Endpoint API utama |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Manajemen user dan login | [sebagian] (v6/v8: [ada], 100; verifikasi prod 1.6 tertunda) | 83 | | | |
| 1.1 | Login username + password hash | [ada] | 100 | https://sixam-drawer.vercel.app/login | publik | `POST /api/login`; `GET /api/me` |
| 1.2 | Hak akses per peran dicek di server | [ada] | 100 | - (berlaku di semua halaman lewat `ProtectedRoute`) | admin, member | Semua `/api/*` memakai `requireAuth`/`requireRole`, kecuali `POST /api/login` dan `GET /api/config/formations`, `/colors`, `/positions` (tanpa auth) |
| 1.3 | Admin tambah, nonaktifkan, reset password user | [ada] | 100 | https://sixam-drawer.vercel.app/users | admin | `GET`/`POST /api/users`; `PATCH /api/users/:id`; `POST /api/users/:id/reset-password` |
| 1.4 | Logout / ganti / reset password mencabut sesi | [ada] | 100 | https://sixam-drawer.vercel.app/profile (form ganti password); https://sixam-drawer.vercel.app/change-password; tombol Logout di header | admin, member | `POST /api/logout`; `POST /api/me/password`; `POST /api/users/:id/reset-password` |
| 1.5 | Wajib ganti password | [ada] | 100 | https://sixam-drawer.vercel.app/change-password | admin, member | `POST /api/me/password` (server membalas 403 `MUST_CHANGE_PASSWORD` di endpoint lain) |
| 1.6 | Rate limit percobaan login | **[ada] di `main` (v6, PR #24 `38f9343`; verifikasi prod tertunda)**. Semula: [rencana] (rencana disetujui 2026-12-14; T1 dan T2 selesai di working copy `feat/rate-limit-login` belum di-commit, T3 dan T4 berjalan; update 2026-12-14. Update 2026-12-14: T3, T4, T5 + perbaikan review selesai, 2680 tes lulus, uji Neon `dev` tertunda, belum di-commit) | 0 | - | - | - |
| 2 | Manajemen member | [ada] | 100 | | | |
| 2.1 | Registrasi member (data pemain) | [ada] | 100 | https://sixam-drawer.vercel.app/players | admin (kelola); member (lihat, tanpa `noHp`) | `GET`/`POST /api/players`; `GET`/`PUT`/`DELETE /api/players/:id`; `GET /api/players-stats` |
| 2.2 | Akun user per member + Profil Saya (kini dengan total poin **(F4)**) | [ada] | 100 | https://sixam-drawer.vercel.app/players (buat akun); https://sixam-drawer.vercel.app/profile | admin (buat akun); admin, member yang akunnya tertaut pemain (profil) | `POST /api/players/:id/account`; `GET /api/me/profile` (+ `totalPoin`, `poin`/`hadir` per event **(F4)**) |
| 2.3 | Member join / batal event | [ada] | 100 | https://sixam-drawer.vercel.app/events; https://sixam-drawer.vercel.app/profile (batal) **(F3)** | member (panel daftar hanya untuk non-admin; server: user login yang tertaut pemain) | `POST`/`DELETE /api/events/:id/registration` **(F3)**; batal ditolak 409 setelah kehadiran dikonfirmasi **(F4)** |
| 2.4 | Poin kehadiran + riwayat poin **(F4)** | [ada] | 100 | https://sixam-drawer.vercel.app/profile (total poin + kolom poin per event) **(F4)** | member (poin sendiri); admin (bila akunnya tertaut pemain) | `GET /api/me/profile` (`totalPoin` = `SUM` ledger `point_transactions`; `poin`, `hadir`, `kehadiranDikonfirmasi` per event) **(F4)** |
| 2.5 | Leaderboard poin **(F4)** | [ada] | 100 | https://sixam-drawer.vercel.app/leaderboard **(F4)** | admin, member (lihat; hanya pemain aktif, tanpa `noHp`) | `GET /api/points/leaderboard?periode=semua\|tahun&tahun=YYYY` **(F4)** |
| 3 | Event komunitas | [sebagian] | 96 (v4: 63; v8: 96 dari 13 sub-fitur) | | | |
| 3.1.1 | Data event (tanggal, nama, jumlah tim, formasi, poin; poin kini diberikan **(F4)**) | [ada] | 100 | https://sixam-drawer.vercel.app/events | admin (buat, ubah, hapus); member (lihat; event `draft` tidak tampil, F3) | `GET`/`POST /api/events`; `GET`/`PUT`/`DELETE /api/events/:id` (setelah konfirmasi kehadiran: ubah `nilaiPoin` menulis selisih ledger, ubah `tglEvent`/status ke `draft`/`open` dan hapus event 409 **(F4)**); `GET /api/config/formations` |
| 3.1.2 | Kuota per posisi = formasi x jumlah tim | [ada] | 100 | https://sixam-drawer.vercel.app/events | admin (ringkasan kuota); member (kuota di panel daftar, F3) | `GET /api/events/:id/quota` **(F3)**; `GET /api/config/formations` |
| 3.1.3 | Member daftar pilih posisi; posisi penuh ditolak | [ada] | 100 | https://sixam-drawer.vercel.app/events **(F3)** | member (daftar sendiri); admin (tambah/pindah peserta) | `POST /api/events/:id/registration` **(F3)**; `GET`/`POST /api/events/:id/participants`; `PUT`/`DELETE /api/events/:eventId/participants/:participantId` (hapus setelah konfirmasi hanya bila `hadir !== true` dan tanpa ledger **(F4)**) |
| 3.1.4 | Drawing tim (pot + warna jersey) **(F5a)** | [ada] | 100 | https://sixam-drawer.vercel.app/events/:id/tim (contoh `/events/1/tim`; dibuka dari tombol "Drawing tim" / "Lihat tim" di `/events` dan "Lihat tim" di `/profile`) **(F5a)** | admin (acak, acak ulang, simpan); member (lihat hasil tersimpan, hanya baca) | `POST /api/events/:id/randomize` (`{ teams, cadangan }`); `POST /api/events/:id/save-teams` (dipanggil UI **(F5a)**); `GET /api/events/:id/teams`; `GET /api/config/colors` |
| 3.1.5 | Jumlah pertandingan dan jadwal **(F5b)** | [ada] | 100 | https://sixam-drawer.vercel.app/events/:id/pertandingan (tombol dari `/events`; tautan "Pertandingan" di `/profile`) **(F5b)** | admin (buat manual / round robin, ubah, hapus); member (lihat) | `GET`/`POST /api/events/:id/pertandingan`; `POST /api/events/:id/pertandingan/round-robin`; `PUT`/`DELETE /api/events/:id/pertandingan/:pertandinganId` **(F5b)** |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) **(F5b)** | [ada] | 100 | https://sixam-drawer.vercel.app/events/:id/pertandingan; https://sixam-drawer.vercel.app/profile (statistik pribadi) **(F5b)** | admin (catat kejadian, MOTM); member (lihat; statistik sendiri di profil) | `POST /api/events/:id/pertandingan/:pertandinganId/kejadian`; `DELETE /api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId`; `PUT /api/events/:id/motm`; `GET /api/me/profile` (statistik) **(F5b)** |
| 3.1.7 | Link dokumentasi event **(dok)** | [ada] | 100 | https://sixam-drawer.vercel.app/events/:id/dokumentasi (tautan dari `/events`, halaman pertandingan, dan `/profile`) **(dok)** | admin (tambah, ubah, hapus, urutkan); member (lihat) | `GET`/`POST /api/events/:id/dokumentasi`; `PUT`/`DELETE /api/events/:id/dokumentasi/:dokumentasiId` **(dok)** |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | 50 | https://sixam-drawer.vercel.app/events; https://sixam-drawer.vercel.app/profile (riwayat event milik member, kini dengan hadir + poin **(F4)**); https://sixam-drawer.vercel.app/events/:id/tim (hasil drawing tersimpan **(F5a)**) | admin, member | `GET /api/events` (filter `status`, `jenis`, paginasi; tanpa pencarian teks); `GET /api/events/:id`; `GET /api/events/:id/teams`; `GET /api/me/profile` |
| 3.2.1 | Data event non-football | [ada] | 100 | https://sixam-drawer.vercel.app/events **(F3)** | admin (buat); member (lihat) | `POST /api/events`, `PUT /api/events/:id` dengan `jenis = non_football` **(F3)** |
| 3.2.2 | Member mendaftar (non-football) | [ada] | 100 | https://sixam-drawer.vercel.app/events **(F3)** | member | `POST`/`DELETE /api/events/:id/registration` **(F3)** |
| 3.2.3 | Link dokumentasi (non-football) **(dok)** | [ada] | 100 | https://sixam-drawer.vercel.app/events/:id/dokumentasi **(dok)** | admin (kelola); member (lihat) | sama dengan 3.1.7 **(dok)** |
| 3.4 | HTM event + status bayar + catatan peserta **(v8; PR #26)** | [ada] (kode `main` `67753a6`; verifikasi prod tertunda) | 100 | https://sixam-drawer.vercel.app/events (input HTM di form, kontrol bayar + catatan di modal peserta); https://sixam-drawer.vercel.app/profile (HTM + status bayar milik sendiri) | admin (isi HTM, tandai bayar, catatan); member (lihat HTM, status bayar milik sendiri; catatan tidak terlihat) | `POST`/`PUT /api/events` (`htm`); `PUT /api/events/:id/participants/:participantId/pembayaran`; `GET /api/events/:id/quota` (`terdaftarSaya.sudahBayar`); `GET /api/me/profile` (`htm`, `sudahBayar`) |
| 3.3 | Kehadiran + poin otomatis **(F4)** | [ada] | 100 | https://sixam-drawer.vercel.app/events (tombol "Kehadiran" pada event `closed`/`completed`, panel `AttendancePanel`) **(F4)** | admin (tandai + konfirmasi); member (melihat `hadir` dan poin di `/profile` setelah konfirmasi) | `GET`/`PUT /api/events/:id/attendance`; `POST /api/events/:id/attendance/confirm` **(F4)** |
| 4 | Pengacakan tim generik | [ada] | 80 | https://sixam-drawer.vercel.app/ (Configuration); https://sixam-drawer.vercel.app/results (sejak F5a khusus hasil generik) | admin (`/`, acak, acak ulang); member (`/results` hanya baca; menu tetap tampil walau hasil hanya ada di state navigasi admin). **Update 2026-12-13: `/results` admin saja** (route `adminOnly`, member diarahkan ke `/events`; menu Results disembunyikan untuk member) | `GET`/`POST /api/config`; `POST /api/randomize` |
| 5 | Pre-order merchandise | [rencana] | 0 | | | |
| 5.1 | Katalog merchandise | [rencana] | 0 | - | - | - |
| 5.2 | Member memesan | [rencana] | 0 | - | - | - |
| 5.3 | Status pesanan | [rencana] | 0 | - | - | - |
| 5.4 | Rekap per barang dan ukuran | [rencana] | 0 | - | - | - |
| | **Total** | [sebagian] | **84** (v8, 29 sub-fitur; v7/v6: 83; v5: 80; v4: 65; v3: 65; v2: 54; v1: 39) | | | |

### A.3 Ringkasan per modul

Catatan umum: "bisa dipakai" di bawah berarti kemampuan yang ada di kode `8dab262`. Commit prod belum diketahui; kalimat
bertanda F3/F4 hanya berlaku di prod bila prod sudah menjalankan commit tersebut.

1. **Manajemen user dan login (83%; v2 83%)**: login, cek peran di server, kelola user (`/users`), logout, ganti password, dan
   wajib ganti password sudah bisa dipakai. Yang belum: rate limit percobaan login (1.6; diperiksa ulang di `8dab262`: belum ada).
   Checklist deploy F1/F2 (mis. `JWT_SECRET`, login ulang semua user) belum dikonfirmasi pemilik.
2. **Manajemen member (100%; v2 60%)**: semua 5 sub-fitur kini [ada] menurut kode. Admin mengelola data pemain dan akun
   login; member melihat daftar pemain (tanpa `noHp`), Profil Saya, daftar/batal event (F3), serta (F4) total poin, poin
   dan status hadir per event di `/profile`, dan leaderboard semua waktu / per tahun di `/leaderboard`. Catatan: Peta fitur
   `CLAUDE.md` masih menulis modul 2 [sebagian] (bagian 5 no. 1). Update 2026-12-14: `CLAUDE.md` working copy `feat/riwayat-event` kini [ada] (disetujui lewat Q12, belum di-commit). Penguncian transaksi poin baru teruji dengan simulasi/mock.
3. **Event komunitas (63%; v3 61%; v2 53%)**: admin membuat event football/non-football dengan `nilaiPoin`, kuota, batas daftar, dan
   status, mengelola peserta dengan cek kuota, mengacak tim per event, dan (F4) menandai lalu mengonfirmasi kehadiran sehingga
   poin diberikan otomatis lewat ledger. **v4 (F5a):** hasil drawing per event kini diacak, dipratinjau (dengan cadangan),
   disimpan, dan ditampilkan ke member di `/events/:id/tim`. Masih belum: jadwal, statistik, link dokumentasi, dan pencarian
   riwayat event (F5b/F5c); uji browser F5a dan kunci drawing setelah konfirmasi kehadiran (rencana penutupan, menunggu).
4. **Pengacakan tim generik (80%; v2 80%)**: admin mengatur pot di `/` dan mengacak; hasil tampil di `/results`. Member bisa
   membuka `/results`, tetapi hasil hanya ada di state navigasi (`location.state`), jadi member yang membuka langsung melihat
   "Belum ada hasil pengacakan". Belum ada tes untuk `randomizer.js`.
5. **Pre-order merchandise (0%; v2 0%)**: belum ada halaman, endpoint, maupun model data.

### A.4 Catatan URL

1. Semua URL halaman di A.2 kecuali `/login` butuh login (`ProtectedRoute` mengarahkan ke `/login` bila belum ada sesi).
2. Selama user wajib ganti password, semua halaman kecuali `/change-password` diarahkan ke `/change-password`.
3. Halaman khusus admin: `/` dan `/users` (update 2026-12-13: juga `/results`, branch `feat/sidebar-menu`). Member yang membukanya diarahkan ke halaman awal member (`/events`, `homeFor` di
   `api.js` baris 14). Halaman awal admin: `/`. `/leaderboard` (F4) terbuka untuk admin dan member.
4. Menu header (v3): Configuration (admin), Players, Events, Results, Leaderboard (F4), Kelola User (admin), Profil Saya;
   `/change-password` tidak ada di menu (dibuka otomatis saat wajib ganti password); ganti password biasa ada sebagai form di
   `/profile` (`ChangePasswordForm`). Profil Saya juga punya tautan "Lihat leaderboard" (`ProfilePage.jsx` baris 172).
   Update 2026-12-13 (UI, branch `feat/sidebar-menu`, belum di `main`): menu header diganti sidebar kiri yang bisa disembunyikan
   (☰; desktop `localStorage` `sidebarHidden`; HP ≤ 768px overlay). Isi menu per peran sama (admin 7, member 5); angka progres
   tidak berubah. Rujukan nomor baris `App.jsx` di dokumen ini (mis. temuan 15 "baris 116") usang setelah branch ini di-merge.
   Update 2026-12-13: menu "Results" disembunyikan untuk member ([keputusan](../keputusan/2026-12-13-menu-results-member.md)); menu member kini 4 item, admin 7.
5. v4: satu route frontend berparameter sejak F5a: `/events/:id/tim` (hasil drawing per event). v3 (riwayat): route frontend tidak punya parameter; tidak ada halaman detail per id (mis. `/events/:id`). Detail event, peserta, form, dan
   (F4) panel kehadiran dibuka sebagai tampilan di dalam `/events`. Parameter hanya ada di endpoint API: `:id`, serta
   `:eventId` / `:participantId` pada `/api/events/:eventId/participants/:participantId`; leaderboard memakai query
   `periode` dan `tahun`.
6. Path frontend tak dikenal menampilkan `index.html` (fallback SPA) dengan area kosong karena tidak ada route `*`;
   path `/api/*` tak dikenal membalas 404 JSON tanpa perlu token (`server.js` baris 575).
7. Perbedaan dengan hasil cek prod: kode `server.js` (baris 543-573) membuka `GET /api/config/formations`, `/api/config/colors`,
   dan `/api/config/positions` tanpa auth, jadi ketiganya tidak membalas 401 tanpa login. Belum dicek di prod (dokumentator tidak
   membuka prod).

## 0. Dasar perhitungan

1. Setiap sub-fitur dinilai pada 5 kriteria lapisan:
   1. **M** Model data di `backend/prisma/schema.prisma` mendukung kebutuhan.
   2. **S** Logika di `backend/services/` (atau `backend/randomizer.js` / `server.js`) memenuhi FR.
   3. **E** Endpoint di `backend/server.js` tersedia.
   4. **U** Halaman `frontend/src/*Page.jsx` (atau komponennya, mis. `AttendancePanel.jsx`) memakai endpoint tersebut dengan benar.
   5. **T** Ada tes otomatis di `backend/tests/` yang mencakup logikanya.
2. Nilai per kriteria: 1 = terpenuhi, 0,5 = ada tapi belum memenuhi FR, 0 = belum ada.
3. Progres sub-fitur = jumlah nilai / 5 x 100%.
4. Progres modul = rata-rata sederhana progres sub-fiturnya (tanpa bobot). Progres total = rata-rata semua sub-fitur.
5. Status terverifikasi menilai kemampuan yang bisa dipakai pengguna: [ada] bila FR terkait terpenuhi ujung ke ujung,
   [sebagian] bila sebagian berjalan, [rencana] bila pengguna belum bisa memakainya walaupun fondasi sudah ada.
6. Kriteria tidak menilai kualitas UX, performa, uji browser, atau deploy produksi.
7. Penomoran sub-fitur mengikuti Peta fitur `CLAUDE.md`: **28** sub-fitur (sama dengan v1 dan v2). Metode v3 sama dengan v1/v2.
   Update v8 (2026-12-14): **29** sub-fitur (butir baru 3.4); modul 3 kini 13 sub-fitur. Penomoran mengikuti `CLAUDE.md` working copy yang disetujui pemilik, walau belum di-commit; status tetap dinilai dari kode `main`.
8. Kriteria T diberi 1 bila logika diuji dengan mock/simulasi; uji penguncian di DB nyata (Neon dev) tidak disyaratkan, tetapi
   dicatat sebagai kekurangan (sama dengan perlakuan F3 di v2).

## 1. Ringkasan

### 1.1 Per sub-fitur (v4: `origin/main` = `8eb8ca7`; kolom Status terverifikasi dan M/S/E/U/T = v4)

> v5 (2026-12-14): tabel ini tetap snapshot v4; angka v5 untuk sub-fitur yang berubah ada di bagian 1.3.

| No | Fitur | Status menurut CLAUDE.md | Status terverifikasi dari kode | M/S/E/U/T | Progres v4 `8eb8ca7` (%) | Progres v3 `8dab262` (%) | v2 `f5d80a4` (%) | v1 `94c705d` (%) | BR/FR terkait |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Manajemen user dan login** | [sebagian] | [sebagian] | | **83** | **83** | 83 | 83 | BR-01 s.d. BR-03 |
| 1.1 | Login username + password hash | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-01; FR-01, FR-02 |
| 1.2 | Hak akses per peran dicek di server | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-02; FR-03, FR-16 |
| 1.3 | Admin tambah, nonaktifkan, reset password user | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-03; FR-04 |
| 1.4 | Logout / ganti / reset password mencabut sesi | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-01, BR-03; FR-05, FR-07 |
| 1.5 | Wajib ganti password (login pertama, setelah reset) | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-03, BR-05; FR-06 |
| 1.6 | Rate limit percobaan login | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-01; tidak ada FR (FSD R-05) |
| 2 | **Manajemen member** | [sebagian] | **[ada]** | | **100** | **100** | 60 | 46 | BR-04 s.d. BR-08 |
| 2.1 | Registrasi member (data pemain) | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-04; FR-10 s.d. FR-13, FR-16, FR-18 |
| 2.2 | Akun user per member + Profil Saya | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 100 | BR-05; FR-14, FR-15, FR-17 |
| 2.3 | Member join / batal event | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 30 | BR-06; FR-24, FR-41 |
| 2.4 | Poin kehadiran + riwayat poin | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 0 | 0 | BR-07; FR-50, FR-52, FR-53 |
| 2.5 | Leaderboard poin | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 0 | 0 | BR-08; FR-54 |
| 3 | **Event komunitas** | [sebagian] | [sebagian] | | **63** | **61** | 53 | 23 | BR-09 s.d. BR-18 |
| 3.1 | Event fun football (sub-total) | | [sebagian] | | 69 | 66 | 66 | 34 | BR-09 s.d. BR-16 |
| 3.1.1 | Data event (tanggal, nama, jumlah tim, formasi, poin) | [ada] (poin diberikan setelah konfirmasi) | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 50 | BR-09; FR-20, FR-31 |
| 3.1.2 | Kuota per posisi = formasi x jumlah tim | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 80 | BR-10; FR-21, FR-22 |
| 3.1.3 | Member daftar pilih posisi; posisi penuh ditolak | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 20 | BR-11; FR-23, FR-24 |
| 3.1.4 | Drawing tim (pot + warna jersey) | [ada] | **[ada]** | 1/1/1/1/1 | **100** | 80 | 80 | 80 | BR-12; FR-25, FR-26, FR-61 |
| 3.1.5 | Jumlah pertandingan dan jadwal | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-13; FR-28 |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-14; FR-29 |
| 3.1.7 | Link dokumentasi event | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-15; FR-30 |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | [sebagian] | 0,5/0,5/0,5/0,5/0,5 | 50 | 50 | 50 | 40 | BR-16; FR-26, FR-27 |
| 3.2 | Event non-football (sub-total) | | [sebagian] | | 67 | 67 | 67 | 0 | BR-15, BR-17 |
| 3.2.1 | Data event non-football | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 0 | BR-17; FR-40, FR-50 |
| 3.2.2 | Member mendaftar | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 100 | 0 | BR-17, BR-06; FR-41 |
| 3.2.3 | Link dokumentasi | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-15; FR-42 |
| 3.3 | Kehadiran + poin otomatis | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | 0 | 0 | BR-18, BR-07; FR-51, FR-52 |
| 4 | **Pengacakan tim generik** | [ada] | [ada] | 1/1/1/1/0 | **80** | **80** | 80 | 80 | BR-19; FR-60, FR-62 |
| 5 | **Pre-order merchandise** | [rencana] | [rencana] | | **0** | **0** | 0 | 0 | BR-20 s.d. BR-23 |
| 5.1 | Katalog merchandise | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-20; FR-70 |
| 5.2 | Member memesan | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-21; FR-71 |
| 5.3 | Status pesanan | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-22; FR-72 |
| 5.4 | Rekap per barang dan ukuran | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | 0 | 0 | BR-23; FR-73 |

### 1.2 Progres per modul

| Modul | Sub-fitur | Progres v4 `8eb8ca7` (%) | Progres v3 `8dab262` (%) | Status terverifikasi v4 | v2 `f5d80a4` (%) | v1 `94c705d` (%) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 Manajemen user dan login | 6 | 83 | 83 | [sebagian] (sisa: rate limit) | 83 | 83 |
| 2 Manajemen member | 5 | 100 | **100** | [ada] (CLAUDE.md: [sebagian]) | 60 | 46 |
| 3 Event komunitas | 12 | **63** | 61 | [sebagian] (sisa: jadwal, statistik, dokumentasi, pencarian riwayat; simpan/tampil drawing selesai di F5a) | 53 | 23 |
| 4 Pengacakan tim generik | 1 | 80 | 80 | [ada] | 80 | 80 |
| 5 Pre-order merchandise | 4 | 0 | 0 | [rencana] | 0 | 0 |
| **Total** | **28** | **65** | 65 | [sebagian] | **54** | **39** |

Rincian hitungan v4: modul 3 = (100+100+100+**100**+0+0+0+50+100+100+0+100)/12 = 750/12 = 62,5 (dibulatkan 63);
sub-total 3.1 = 550/8 = 68,75 (dibulatkan 69); sub-total 3.2 tetap 66,7; total = (500+500+750+80+0)/28 = 1830/28 = 65,4
(dibulatkan 65). Selisih dengan v3: hanya 3.1.4 naik 80 -> 100 (U 0,5 -> 1: `save-teams` dipanggil UI dan hasil per event
tampil di `/events/:id/tim`; T 0,5 -> 1: tes jalur sukses `saveTeamAssignments` dan kasus pemain berlebih ada di
`saveTeams.test.js`, `randomizerService.test.js`, `teamsF5aGaps.test.js`). 3.1.8 tetap 50: hasil drawing kini tersimpan dan
bisa dilihat, tetapi pencarian riwayat, jadwal, skor, dan statistik (inti kekurangan tiap lapisan) belum ada, jadi tiap
kriteria tetap 0,5. Modul 4 tetap 80 (`randomizer.js` generik masih tanpa tes).

Rincian hitungan v3: modul 1 = 500/6 = 83,3; modul 2 = (100+100+100+100+100)/5 = 100; modul 3 =
(100+100+100+80+0+0+0+50+100+100+0+100)/12 = 730/12 = 60,8 (dibulatkan 61); sub-total 3.1 = 530/8 = 66,3; sub-total
3.2 = 200/3 = 66,7; total = (500+500+730+80+0)/28 = 1810/28 = 64,6 (dibulatkan 65).

Selisih dengan v2 (1510/28): naik 300 poin persentase dari tiga sub-fitur F4 (2.4, 2.5, 3.3: masing-masing 0 -> 100). Sub-fitur
lain tidak berubah angka; 3.1.1 dan 3.1.8 mendapat tambahan kemampuan F4 (poin benar-benar diberikan; riwayat di profil memuat
hadir + poin), tetapi nilai 3.1.1 sudah 100 dan sisa 3.1.8 (pencarian, jadwal, skor, statistik) belum tersentuh.

### 1.3 Pembaruan v5 (`origin/main` = `c2260bc`, 2026-12-14)

| No | Fitur | Status menurut CLAUDE.md | Status terverifikasi v5 | M/S/E/U/T v5 | Progres v5 (%) | v4 (%) | Bukti (kode) | BR/FR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3.1.5 | Jumlah pertandingan dan jadwal | [rencana] (belum diselaraskan) | [ada] | 1/1/1/1/1 | 100 | 0 | M: `Pertandingan`; S: `pertandinganService.js`; E: 5 route `/api/events/:id/pertandingan*`; U: `EventMatchesPage.jsx` (`/events/:id/pertandingan`); T: `pertandinganService.test.js`, `pertandinganDb.test.js`, `pertandinganGaps.test.js` | BR-13; FR-28 |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) | [rencana] (belum diselaraskan) | [ada] | 1/1/1/1/1 | 100 | 0 | M: `KejadianPertandingan`, `MotmEvent`; S: `pertandinganService.js`, statistik di `memberService.js`; E: route kejadian, `PUT /motm`, `/api/me/profile`; U: `EventMatchesPage.jsx`, `ProfilePage.jsx`; T: sama dengan 3.1.5 | BR-14; FR-29 |
| 3.1.7 | Link dokumentasi event | [rencana] (belum diselaraskan) | [ada] | 1/1/1/1/1 | 100 | 0 | M: `DokumentasiEvent`; S: `dokumentasiService.js`; E: 4 route `/api/events/:id/dokumentasi*`; U: `EventDocsPage.jsx` (`/events/:id/dokumentasi`); T: `dokumentasiService.test.js`, `dokumentasiDb.test.js`, `dokumentasiGaps.test.js` | BR-15; FR-30 |
| 3.2.3 | Link dokumentasi (non-football) | [rencana] (belum diselaraskan) | [ada] | 1/1/1/1/1 | 100 | 0 | Sama dengan 3.1.7 (berlaku untuk semua `jenis`) | BR-15; FR-42 |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | [sebagian] | 0,5/0,5/0,5/0,5/0,5 | 50 | 50 | Jadwal, skor, statistik, dokumentasi kini bisa dilihat per event; pencarian (`eventService.js` tanpa filter teks/tanggal) dan halaman detail event belum. Tidak dinilai ulang per kriteria | BR-16; FR-27, FR-43 |

| Modul | Sub-fitur | Progres v5 `c2260bc` (%) | v4 `8eb8ca7` (%) | Status terverifikasi v5 |
| --- | --- | --- | --- | --- |
| 1 Manajemen user dan login | 6 | 83 | 83 | [sebagian] (sisa: rate limit 1.6, rencana disetujui 2026-12-14) |
| 2 Manajemen member | 5 | 100 | 100 | [ada] |
| 3 Event komunitas | 12 | **96** | 63 | [sebagian] (sisa: pencarian riwayat dan detail event, 3.1.8) |
| 4 Pengacakan tim generik | 1 | 80 | 80 | [ada] |
| 5 Pre-order merchandise | 4 | 0 | 0 | [rencana] |
| **Total** | **28** | **80** | 65 | [sebagian] |

Rincian hitungan v5: modul 3 = (100+100+100+100+**100+100+100**+50+100+100+**100**+100)/12 = 1150/12 = 95,8 (dibulatkan 96);
sub-total 3.1 = (100+100+100+100+100+100+100+50)/8 = 750/8 = 93,75 (dibulatkan 94);
sub-total 3.2 = 300/3 = 100; total = (500+500+1150+80+0)/28 = 2230/28 = 79,6 (dibulatkan 80).
Koreksi hitungan lama: sub-total 3.1 v4 tertulis 550/8 = 69 dan v3 530/8 = 66, padahal jumlah 3.1.1-3.1.8 v4 = 450 (56,25) dan v3 = 430 (53,75);
angka modul 3 dan total v3/v4 tidak terpengaruh. Angka lama di 1.1 dibiarkan sebagai riwayat.
Kriteria U diberi 1 karena halaman memakai endpoint; uji browser dan deploy prod tidak dinilai (bagian 0 no. 6) dan masih belum terbukti.

### 1.3a Pembaruan v6 (`main` = `64d4cfd`, 2026-12-14)

Diperiksa dokumentator dengan `git show 64d4cfd:<file>` (baca saja); tes tidak dijalankan dokumentator (working tree berisi T1 bagian A yang belum di-commit).

| No | Fitur | Status menurut CLAUDE.md | Status terverifikasi v6 | M/S/E/U/T v6 | Progres v6 (%) | v5 (%) | Bukti (kode) | BR/FR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.6 | Rate limit percobaan login | [rencana] (belum diselaraskan) | [ada] (kode `main`; prod belum terverifikasi) | 1/1/1/1/1 | 100 | 0 | M: `login_attempts` (migrasi `20261217090000_login_attempts`); S: `loginRateLimitService.js`, `userService.js` (reset membuka kunci); E: `POST /api/login` (429 + `Retry-After`); U: `LoginPage.jsx`, `api.js`; T: `loginRateLimit.test.js`, `loginRateLimitService.test.js`, `loginRateLimitGaps.test.js` | BR-01; FR-08 |

| Modul | Sub-fitur | Progres v6 `64d4cfd` (%) | v5 `c2260bc` (%) | Status terverifikasi v6 |
| --- | --- | --- | --- | --- |
| 1 Manajemen user dan login | 6 | **100** | 83 | [ada] (kode; verifikasi prod 1.6 tertunda) |
| 2 Manajemen member | 5 | 100 | 100 | [ada] |
| 3 Event komunitas | 12 | 96 | 96 | [sebagian] |
| 4 Pengacakan tim generik | 1 | 80 | 80 | [ada] |
| 5 Pre-order merchandise | 4 | 0 | 0 | [rencana] |
| **Total** | **28** | **83** | 80 | [sebagian] |

Rincian hitungan v6: modul 1 = 600/6 = 100; total = (600+500+1150+80+0)/28 = 2330/28 = 83,2 (dibulatkan 83).
Kriteria T diberi 1 walau SQL belum diuji di Postgres asli (bagian 0 no. 8, dicatat sebagai kekurangan: Neon `dev` P1001).
T6 (form event ringkas, BR-26/FR-34 [sebagian]) dan bagian A (HTM, status bayar; branch `feat/htm-bayar-peserta`, belum di-commit) tidak dinilai: belum bernomor di Peta fitur.

### 1.3b Pembaruan v7 (`main` = `67753a6`, 2026-12-14)

Diperiksa dokumentator dengan `git log` dan `git show --stat 1e3c172` / `67753a6` (baca saja); tes tidak dijalankan dokumentator (angka dari sesi utama: 36 file, 3020 lulus sebelum commit). Fitur di bawah **tidak bernomor** di Peta fitur `CLAUDE.md`, jadi dinilai sebagai catatan dan **tidak** masuk angka modul/total.

| No | Fitur | Status menurut CLAUDE.md | Status terverifikasi v7 | M/S/E/U/T v7 | Bukti (kode) | BR/FR |
| --- | --- | --- | --- | --- | --- | --- |
| (tanpa nomor) | HTM event | belum ada nomor | [ada] (kode `main`; prod belum terverifikasi) | 1/1/1/1/1 | M: `events.htm` (migrasi `20261218090000_htm_pembayaran_peserta`); S: `eventService.js` (`isValidHtm`), `memberService.js`; E: `POST/PUT /api/events`, `/api/me/profile`; U: `EventManagementPage.jsx`, `ProfilePage.jsx`, `format.js`; T: `eventHtm.test.js`, `htmBayarGaps.test.js` | BR-24; FR-32 |
| (tanpa nomor) | Status bayar + catatan peserta | belum ada nomor | [ada] (kode `main`; prod belum terverifikasi) | 1/1/1/1/1 | M: `event_participants.sudah_bayar`, `catatan`, `bayar_ditandai_*`; S: `pembayaranService.js`, `registrationService.js` (409 batal daftar), `attendancePrivacy.js`; E: `PUT /api/events/:id/participants/:participantId/pembayaran`, `/quota`, `/api/me/profile`; U: `EventManagementPage.jsx` (`PembayaranPeserta`), `BayarBadge.jsx`, `ProfilePage.jsx`; T: `pembayaranPeserta.test.js`, `htmBayarGaps.test.js`, `participantPrivacyGuard.test.js` | BR-25; FR-33 |

Angka modul dan total tidak berubah dari v6 (total 83). Kriteria T diberi 1 walau SQL belum diuji di Postgres asli (bagian 0 no. 8; Neon `dev` P1001). BR-26/FR-34 tetap [sebagian]: form ringkas di `main`; backend pot per event (T7) di branch `feat/drawing-pot-event`, belum di-commit; UI T8 berjalan. Update 2026-12-14: T8 (UI Pengaturan Tim + Pot Pemain) dan T9 (tes celah + review) selesai di branch, belum di-commit; dinilai setelah PR B di-merge (3.1.4 sudah 100, jadi angka kemungkinan tidak berubah).

### 1.3c Pembaruan v8 (Peta fitur `CLAUDE.md` baru; kode `main` = `67753a6`, 2026-12-14)

Dasar: `git diff CLAUDE.md` di branch `feat/drawing-pot-event` (perubahan sesi utama, disetujui pemilik "lanjutkan" 2026-12-14, belum di-commit, ikut PR B). Kode dinilai dari `main` = `67753a6` (bukti per kriteria sama dengan 1.3a dan 1.3b); tes tidak dijalankan dokumentator.

| No | Fitur | Status menurut CLAUDE.md (baru) | Status terverifikasi v8 | M/S/E/U/T v8 | Progres v8 (%) | v7 (%) | Catatan | BR/FR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Manajemen user dan login | [ada] (sebelumnya [sebagian]) | [ada] (kode; verifikasi prod 1.6 tertunda) | | 100 | 100 | Kini selaras | BR-01 s.d. BR-03 |
| 1.6 | Rate limit percobaan login | [ada] ("verifikasi prod tertunda") | [ada] (kode `main`; prod belum terverifikasi) | 1/1/1/1/1 | 100 | 100 | Selaras; bukti di 1.3a | BR-01; FR-08 |
| 3.1.4 | Drawing tim (pot + warna jersey; + jumlah tim, warna per tim, pot per event di Drawing Tim) | [ada] (teks diperluas) | [ada] untuk cakupan di `main`; perluasan **belum di `main`** (branch `feat/drawing-pot-event`, belum di-commit) | 1/1/1/1/1 | 100 | 100 | Pot per event (`potUntukEvent`, `potEventService.js`, `PUT /api/events/:id/pot`, `warna` di randomize, UI Pengaturan Tim + Pot Pemain) dinilai ulang setelah PR B di-merge; angka tidak bisa naik (sudah 100). Teks baru dan kodenya masuk `main` bersamaan lewat PR B | BR-12, BR-26; FR-25, FR-26, FR-61, FR-34 |
| 3.1.5 | Jumlah pertandingan dan jadwal | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | Selaras (bagian 5 no. 20 tertutup) | BR-13; FR-28 |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | Selaras | BR-14; FR-29 |
| 3.1.7 | Link dokumentasi event | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | Selaras | BR-15; FR-30 |
| 3.2.3 | Link dokumentasi (non-football) | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | Selaras | BR-15; FR-42 |
| 3.4 | HTM per event, status bayar + catatan per peserta | [ada] (butir baru) | [ada] (kode `main` lewat PR #26 `67753a6`; prod belum terverifikasi) | 1/1/1/1/1 | **100** | (tanpa nomor) | Bukti sama dengan 1.3b; kini masuk angka modul/total | BR-24, BR-25; FR-32, FR-33 |

| Modul | Sub-fitur | Progres v8 (%) | v7/v6 (%) | Status terverifikasi v8 |
| --- | --- | --- | --- | --- |
| 1 Manajemen user dan login | 6 | 100 | 100 | [ada] (kode; verifikasi prod 1.6 tertunda) |
| 2 Manajemen member | 5 | 100 | 100 | [ada] (`CLAUDE.md` masih [sebagian], bagian 5 no. 1; update 2026-12-14: [ada] di `CLAUDE.md` working copy `feat/riwayat-event`, disetujui lewat Q12) |
| 3 Event komunitas | **13** | **96** | 96 | [sebagian] (sisa: 3.1.8 pencarian riwayat dan detail event) |
| 4 Pengacakan tim generik | 1 | 80 | 80 | [ada] |
| 5 Pre-order merchandise | 4 | 0 | 0 | [rencana] |
| **Total** | **29** | **84** | 83 | [sebagian] |

Rincian hitungan v8: modul 3 = (1150 + 100 untuk 3.4)/13 = 1250/13 = 96,2 (dibulatkan 96); total = (600+500+1250+80+0)/29 = 2430/29 = 83,8 (dibulatkan 84).
Kenaikan total 83 -> 84 hanya karena 3.4 (yang sudah [ada] di `main` sejak v7) kini bernomor; tidak ada kode baru di `main` sejak v7.
Verifikasi prod tertunda (tidak dinilai, bagian 0 no. 6): 1.6 (migrasi `20261217090000_login_attempts` di DB prod, 429 di prod, uji `X-Forwarded-For`),
3.4 (migrasi `20261218090000_htm_pembayaran_peserta` di DB prod, DB Preview, Render, uji browser), dan uji Postgres di Neon `dev` (P1001) untuk keduanya.
Pot per event (3.1.4) belum di `main`: syarat PR B (uji migrasi `20261219090000_pot_untuk_event` di Postgres, wajib sebelum merge; uji browser) masih terbuka.

### 1.3d Pembaruan v9 (`main` = `53ddeec`, 2026-12-14)

Diperiksa dokumentator dengan `git log` dan `git show --stat f834982` / `53ddeec` (baca saja); tes tidak dijalankan dokumentator (angka dari sesi utama sebelum commit: 38 file, 3297 lulus; lint/build lulus). Metode sama dengan bagian A di 1.3b: **[ada] di kode `main`, verifikasi prod tertunda**.

| No | Fitur | Status menurut CLAUDE.md (`main`) | Status terverifikasi v9 | M/S/E/U/T v9 | Progres v9 (%) | v8 (%) | Bukti (kode) | BR/FR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3.1.4 | Drawing tim (pot + warna jersey; jumlah tim, warna per tim, pot per event di Drawing Tim) | [ada] (teks T10 kini di `main` lewat `f834982`) | [ada] (kode `main` lewat PR #27 `53ddeec`; prod belum terverifikasi) | 1/1/1/1/1 | 100 | 100 | M: `event_participants.pot_untuk_event` (migrasi `20261219090000_pot_untuk_event`); S: `potEventService.js`, `randomizerService.js` (pot efektif, `warna`), `eventService.js`, `attendancePrivacy.js`; E: `PUT /api/events/:id/pot`, `warna` di `POST /api/events/:id/randomize`; U: `EventTeamsPage.jsx` (Pengaturan Tim, Pot Pemain); T: `potEvent.test.js`, `drawingPotGaps.test.js`, `randomizerService.test.js`, `saveTeams.test.js`, `accessControl.test.js` | BR-12, BR-26; FR-25, FR-26, FR-61, FR-34 |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | [sebagian] (tidak berubah) | 0,5/0,5/0,5/0,5/0,5 | 50 | 50 | Direncanakan: [rencana riwayat event](../rencana/2026-12-14-riwayat-event.md) (disetujui pemilik 2026-12-14, semua default Q1-Q12; koreksi: semula tertulis "usulan, menunggu Q1-Q12"). Update 2026-12-14: **dalam pengerjaan**, T1-T6 selesai di branch `feat/riwayat-event` (belum di-commit); angka tetap 50 sampai merge. Temuan rencana: daftar event di UI hanya pernah memuat 20 event terbaru (frontend tanpa `limit`/`offset`), belum ada pencarian teks/tanggal, belum ada halaman detail `/events/:id` | BR-16; FR-26, FR-27, FR-43 |

Angka modul dan total **tidak berubah** dari v8 (modul 3 = 96, total = 84): 3.1.4 sudah 100 dan 3.1.8 belum dikerjakan.
Selisih v8 "teks `CLAUDE.md` baru hanya di branch" tertutup: `CLAUDE.md` T10 ikut `f834982` dan kini di `main`.
Verifikasi prod tertunda (tidak dinilai, bagian 0 no. 6) untuk pot per event: uji migrasi `20261219090000_pot_untuk_event` di Neon `dev` (P1001; temuan review B no. 1 "wajib sebelum merge" belum terpenuhi saat merge), log build Production menerapkan migrasi itu, snapshot prod, DB Preview, Render, uji browser admin + member.

## 2. Detail per sub-fitur (v3: `origin/main` = `8dab262`; 3.1.4 dan 3.1.8 diperbarui v4 dari `8eb8ca7`)

Sub-fitur yang tidak berubah sejak v2 ditandai "(tidak berubah sejak v2)"; nomor baris diperbarui bila bergeser.

### 1.1 Login username + password hash — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**
   1. `POST /api/login` (`backend/server.js` baris 82): bcrypt terhadap `passwordHash`, hash dummy untuk username tak dikenal, `lastLogin` diperbarui, mengembalikan JWT (`authService.js`).
   2. Seed user dari env (`prisma/seed.js`, `initDatabase`), dibuat dengan `mustChangePassword = true`.
   3. `LoginPage.jsx`, `api.js` (`setSession`).
   4. Tes: `authService.test.js`, `accessControl.test.js`, `seedUsers.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup 1.1.
3. **Risiko**: brute force (lihat 1.6); `JWT_SECRET` wajib di env deploy (FSD R-06).
4. **Langkah berikutnya**: tidak ada.

### 1.2 Hak akses per peran di server — 100% [ada]

1. **Yang sudah ada**: `middleware/auth.js` (`requireAuth`, `requireRole`), `services/roles.js`, `playerPrivacy.js` (`noHp` dibuang untuk non-admin), 404 JSON untuk `/api` tak dikenal (baris 575), route frontend sadar peran (`App.jsx`). F3: event `draft` disembunyikan dari non-admin (404). F4: route attendance `adminOnly`, leaderboard `memberOnly` (baris 419-458); `services/attendancePrivacy.js` menyembunyikan `hadir` dari non-admin sebelum konfirmasi dan tidak pernah mengirim `hadirDitandaiPada`/`hadirDitandaiOleh`/`kehadiranDikonfirmasiOleh`. Tes: `authMiddleware.test.js`, `accessControl.test.js` (termasuk baris `ROUTES` F4), `playerPrivacy.test.js`, `attendancePrivacy.test.js`.
2. **Belum / kekurangan**: CORS masih `origin: true` + `credentials: true` (`server.js` baris 50-57).
3. **Risiko**: FSD R-02 (CORS) tetap terbuka; `POST/DELETE /registration` pada event draft membalas 409, bukan 404 (pertanyaan F3 (c), bagian 5).
4. **Langkah berikutnya**: pemilik menentukan domain; api-dev membatasi origin; penguji menambah tes header CORS.

### 1.3 Admin kelola user — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `GET/POST /api/users`, `PATCH /api/users/:id`, `POST /api/users/:id/reset-password`; `userService.js`; `UserManagementPage.jsx` (`/users`). Tes: `userService.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada.
3. **Risiko**: keputusan terbuka: admin A boleh menonaktifkan pemain milik akun admin B (FSD 2.6 no. 3).
4. **Langkah berikutnya**: pemilik menjawab keputusan terbuka tersebut.

### 1.4 Pencabutan sesi — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `User.tokenVersion`, klaim `tv`; `POST /api/logout`, `POST /api/me/password`, reset password admin menaikkan `tokenVersion`. Tes: `authMiddleware.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada.
3. **Risiko**: setelah deploy F2 semua user wajib login ulang sekali (checklist F2).
4. **Langkah berikutnya**: pemilik mengonfirmasi checklist deploy F2 (status: belum diketahui).

### 1.5 Wajib ganti password — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `User.mustChangePassword`; 403 `MUST_CHANGE_PASSWORD` di server; `ChangePasswordPage.jsx` (`/change-password`), `ChangePasswordForm.jsx`. Tes: `userServiceF2.test.js`, `accessControl.test.js`, `seedUsers.test.js`.
2. **Belum / kekurangan**: user lama di DB produksi tidak otomatis ditandai (FSD R-06).
3. **Risiko**: akun lama dengan password yang pernah tercatat di repo.
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F1 (reset/nonaktifkan akun lama).

### 1.6 Rate limit login — 0% [rencana] (tidak berubah sejak v2)

1. **Yang sudah ada**: tidak ada (diperiksa ulang 2026-12-13 di `8dab262`: tidak ada `rate`/`limit` di `server.js`, `middleware/`, maupun dependency `backend/package.json`).
2. **Belum**: pembatas percobaan login (FSD R-05), tes.
3. **Risiko**: brute force; naik karena jumlah akun member bertambah dan kini ada data poin per member.
4. **Langkah berikutnya**: pemilik memutuskan; perencana menyusun tugas kecil; api-dev + penguji.
5. **Update 2026-12-14 (dalam pengerjaan, angka tetap 0 sampai di-merge)**: T1 (tabel `login_attempts`, migrasi `20261217090000_login_attempts`, fungsi murni) dan T2 (limiter di `POST /api/login`, 429 + `Retry-After`, fail-open, reset password membuka kunci, CORS) selesai di working copy `feat/rate-limit-login`, belum di-commit; `npm test` 31 file, 2630 lulus. Migrasi belum diuji di Neon `dev` (P1001). T3 (tes celah) dan T4 (LoginPage) berjalan.
6. **Update 2026-12-14 (T3-T5, angka tetap 0)**: T3 `loginRateLimitGaps.test.js` (49 tes), T4 `LoginPage.jsx`/`api.js`/`App.css` (pesan 429 dengan perkiraan menit, tombol nonaktif selama request; lint dan build lulus), T5 review: temuan wajib (kunci `u` terkunci lagi setelah kunci habis) diperbaiki dengan tes regresi; `npm test` 32 file, 2680 lulus. Sisa sebelum [ada]: uji SQL di Postgres asli (Neon `dev`, P1001), uji browser, keputusan pemilik temuan no. 3-5, commit, PR, syarat merge.
7. **Update v6 (2026-12-14, angka 0 -> 100)**: di-commit `ed014ec`, di `main` lewat PR #24 (`38f9343`). Tertunda (tidak menurunkan angka, bagian 0 no. 6 dan 8): uji SQL di Neon `dev` (P1001), log build Production menerapkan `20261217090000_login_attempts`, snapshot prod, uji kotak hitam `X-Forwarded-For` dan 429 di prod, Render, uji browser, keputusan temuan no. 3-5. Tidak dianggap terverifikasi di prod.

### 2.1 Registrasi member — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `GET/POST /api/players`, `GET/PUT/DELETE /api/players/:id`, `GET /api/players-stats`; `playerService.js` (validasi, update parsial, nonaktif ikut menonaktifkan akun; `DELETE` = soft delete sehingga FK `RESTRICT` ledger F4 tidak terpicu); `PlayerManagementPage.jsx`. Tes: `partialUpdate.test.js`, `playerDeactivation.test.js`, `playerPrivacy.test.js`.
2. **Belum / kekurangan**: `search` memakai `contains` tanpa `mode: "insensitive"` (`playerService.js` baris 105-108), peka huruf besar/kecil di PostgreSQL.
3. **Risiko**: rendah.
4. **Langkah berikutnya**: api-dev menambah `mode: "insensitive"` + tes (tugas kecil, opsional).

### 2.2 Akun user per member + Profil Saya — 100% [ada]

1. **Yang sudah ada**: `User.playerId` (migrasi `20261212120000_link_user_player`), `POST /api/players/:id/account`, `GET /api/me/profile` (`server.js` baris 119); `memberService.getMyProfile` (F3: status pendaftaran; **F4**: `totalPoin` dari `pointTransaction.groupBy` dan `poin`, `hadir`, `kehadiranDikonfirmasi` per event); `ProfilePage.jsx` (`/profile`; F3 tombol batal; **F4** total poin baris 168, kolom poin baris 217, tautan leaderboard baris 172). Tes: `memberService.test.js` (termasuk "F4: points and attendance in the profile"), `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup 2.2 (v2: poin di profil, kini ada). Akun tanpa `playerId` (mis. admin) mendapat profil `null`.
3. **Risiko**: uji migrasi F2 di produksi: belum diketahui (checklist F2 belum dicentang di rencana).
4. **Langkah berikutnya**: pemilik mengonfirmasi uji migrasi F2.

### 2.3 Member join / batal event — 100% [ada]

1. **Yang sudah ada**: `POST/DELETE /api/events/:id/registration`, `GET /api/events/:id/quota` (`server.js` baris 380-417); `registrationService.registerSelf` / `cancelSelf` (baris 332, 366; `playerId` dari akun; kuota dicek dalam transaksi dengan `lockEvent` = `SELECT ... FOR UPDATE`, baris 273-275); `EventParticipant.didaftarkanOleh` (`admin`/`self`); panel `MemberRegistration` di `EventManagementPage.jsx` (baris 649), batal dari `ProfilePage.jsx`. **F4**: `cancelSelf` ditolak 409 setelah kehadiran dikonfirmasi (keputusan kunci setelah konfirmasi). Tes: `registrationService.test.js`, `eventServiceF3.test.js`, `accessControl.test.js`, `pointServiceGaps.test.js`.
2. **Belum / kekurangan**: penguncian baru teruji dengan mock/simulasi (belum di Neon dev).
3. **Risiko**: bila `DATABASE_URL` deploy memakai pooler Neon, transaksi + `FOR UPDATE` bisa bermasalah (checklist deploy F3 no. 1, F4 no. 3).
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F3/F4 (bagian 5 no. 6 dan 14).

### 2.4 Poin kehadiran + riwayat poin — 100% [ada] (v2: 0%) **(F4)**

1. **Yang sudah ada**
   1. **M**: tabel `point_transactions` (`PointTransaction`: `playerId`, `eventId` nullable, `jenis`, `poin` bisa negatif, `alasan`, `dibuatOleh`, `createdAt`; FK `RESTRICT` ke `players`/`events`, `SET NULL` ke `users`; indeks `(player_id)` dan `(event_id, player_id, jenis)`), migrasi aditif `20261214090000_points_attendance`.
   2. **S**: `services/pointService.js` (595 baris): `hitungDeltaKehadiran`, `rekonsiliasiPoinEvent` (tulis baris selisih saja, dalam transaksi + `lockEvent`); total poin = `SUM(poin)` ledger, tidak disimpan di tabel lain.
   3. **E**: `GET /api/me/profile` membawa `totalPoin` dan poin per event.
   4. **U**: `ProfilePage.jsx` menampilkan total poin dan kolom poin per event (`-` sebelum konfirmasi).
   5. **T**: `pointService.test.js`, `pointServiceGaps.test.js` (dua konfirmasi bersamaan disimulasikan menulis sekali), `memberService.test.js`.
2. **Belum / kekurangan**
   1. Bonus/penalti poin manual (`jenis = 'manual'`) ditunda sesuai keputusan Q4; belum ada endpoint/UI.
   2. Belum ada halaman riwayat transaksi ledger per baris (yang tampil = poin bersih per event); cukup untuk FR-53 menurut FSD v0.8.
   3. Penguncian baris belum diuji di DB nyata; uji browser F4 belum (rencana F4 checklist progres).
3. **Risiko**: tanpa unique constraint, idempotensi bergantung pada semua jalur tulis memakai `lockEvent` (rencana F4 risiko no. 3).
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F4 dan uji browser; bonus manual butuh rencana sendiri.

### 2.5 Leaderboard poin — 100% [ada] (v2: 0%) **(F4)**

1. **Yang sudah ada**: `GET /api/points/leaderboard?periode=semua|tahun&tahun=YYYY` (`memberOnly`, `server.js` baris 449); `pointService.getLeaderboard` / `parseLeaderboardQuery` (tahun 2000-2100, batas tahun WIB dari `tglEvent`) / `susunLeaderboard` (hanya pemain aktif, urut `totalPoin` turun, `jumlahHadir` turun, `nama` naik; seri = rank sama; tanpa `noHp`); `LeaderboardPage.jsx` di `/leaderboard` (pilihan periode + tahun berjalan dan 9 tahun sebelumnya); `getLeaderboard` di `api.js` baris 398-404. Tes: `pointService.test.js` (`parseLeaderboardQuery`, `susunLeaderboard`, `getLeaderboard`), `pointServiceGaps.test.js` (batas tahun WIB, injeksi query), `accessControl.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup BR-08.
3. **Risiko**: leaderboard awal hanya berisi event yang dikonfirmasi admin (tidak ada poin retroaktif, keputusan Q3).
4. **Langkah berikutnya**: tidak ada; admin mengisi event lama secara manual bila perlu.

### 3.1.1 Data event — 100% [ada]

1. **Yang sudah ada**: model `Event` dengan `jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`, `status` (migrasi `20261213090000_event_registration`) dan **F4** `kehadiranDikonfirmasiPada`/`Oleh`; `eventService.validateEventData` per jenis; form `EventManagementPage.jsx` dengan dropdown formasi (`DEFAULT_FORMASI = "4-4-2"` baris 30 hanya nilai awal). **F4**: `nilaiPoin` kini dipakai saat konfirmasi kehadiran; setelah konfirmasi `PUT /api/events/:id` dengan `tglEvent` berbeda atau status ke `draft`/`open` 409, ubah `nilaiPoin` menulis baris selisih (form menampilkan peringatan + dialog, baris 135-137, 270-272, 429-431), input tanggal dan status dikunci (baris 131-133), `DELETE /api/events/:id` 409. Tes: `eventServiceF3.test.js`, `partialUpdate.test.js`, `pointService.test.js` ("eventService.updateEvent on a confirmed event", "delete guards (409)").
2. **Belum / kekurangan**
   1. `jumlahTim` di form tetap memakai `config.jumlah_tim` (baris 240, 500), dan menyimpan event football tetap menulis config global (`saveEvent` baris 253-268) yang juga dipakai pengacakan generik (modul 4).
   2. Aturan kunci setelah konfirmasi masih berstatus "diusulkan" (bagian 5 no. 13).
3. **Risiko**: pertanyaan F3 (a) zona waktu event lama dan (d) event ganda bila config gagal (bagian 5).
4. **Langkah berikutnya**: pemilik menjawab (a), (d), dan keputusan kunci setelah konfirmasi.

### 3.1.2 Kuota per posisi — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `registrationService.hitungKuota` (baris 81), `assertKuotaTersedia`, `assertKuotaCukup`, `assertPenguranganKuota`; admin juga dicek kuota; `GET /api/events/:id/quota`; `QuotaSummary` di `EventManagementPage.jsx` (baris 619). Tes: `registrationService.test.js`, `formationService.test.js`.
2. **Belum / kekurangan**: `formationService.validateParticipants` (baris 62) tetap hanya dipanggil `formationService.test.js` (kode mati).
3. **Risiko**: rendah.
4. **Langkah berikutnya**: reviewer/api-dev memutuskan `validateParticipants` dihapus atau dipertahankan (opsional).

### 3.1.3 Member daftar pilih posisi — 100% [ada]

1. **Yang sudah ada**: `registerSelf` dengan posisi, posisi penuh 409, pendaftaran hanya bila status `open`, sebelum `batasDaftar ?? tglEvent`, dan sebelum hasil drawing tersimpan (`cekPendaftaranTerbuka`, baris 126). **F4**: setelah konfirmasi, admin hanya boleh menghapus peserta yang `hadir !== true` dan tanpa baris ledger (`adminRemoveParticipant` baris 494 + `pointService.assertBolehHapusPeserta`). Tes: `registrationService.test.js`, `pointService.test.js`.
2. **Belum / kekurangan**: uji penguncian nyata di Neon dev (checklist deploy F3 no. 4).
3. **Risiko**: race condition posisi terakhir bila penguncian tidak bekerja di koneksi pooler.
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F3.

### 3.1.4 Drawing tim — 100% [ada] (v4; v3: 80% [sebagian]) **(F5a)**

1. **Yang sudah ada (v4, `8eb8ca7`)**
   1. **M**: `TeamAssignment`, `TeamColor` (tanpa migrasi baru).
   2. **S**: `randomizerService.js`: `assertDrawable` (football + formasi valid), `distributeByPot` menaruh pemain ke tim yang masih ada tempat dengan isi paling sedikit; sisa dan peserta tanpa posisi valid menjadi `cadangan` (baris 98-128); `saveTeamAssignments` memvalidasi setelah `lockEvent` (`validateTeams` baris 299) dan mengubah status `draft`/`open` -> `closed`; `formatTeams` (baris 361).
   3. **E**: `POST /api/events/:id/randomize` -> `{ teams, cadangan }` tanpa `noHp` (`server.js` baris 463), `POST /api/events/:id/save-teams` (baris 475, `req.body || {}`), `GET /api/events/:id/teams` (baris 490, `memberOnly`).
   4. **U**: `EventTeamsPage.jsx` (462 baris) di `/events/:id/tim` (`App.jsx` baris 170-176): admin Acak / Acak ulang -> pratinjau "Belum disimpan", cadangan, "Simpan hasil" dengan dialog, "Peserta tanpa tim"; member hanya-baca atau "Tim belum diumumkan". Fungsi `api.js` `randomizeEventTeams` (baris 447), `saveEventTeams` (baris 457), `getEventTeams` (baris 475). Tautan "Lihat tim" di `/events` (`EventManagementPage.jsx` baris 1080) dan Profil Saya (`ProfilePage.jsx` baris 220).
   5. **T**: `saveTeams.test.js` (jalur sukses + validasi), `randomizerService.test.js` (baris 62 "nothing lost", 89, 145 cadangan), `teamsF5aGaps.test.js` (properti 500 kasus `distributeByPot` baris 814 dan 200 event baris 886: tiap peserta tepat sekali di tim atau `cadangan`; race simpan vs daftar; body jahat), `accessControl.test.js`.
2. **Belum / kekurangan**
   1. Uji browser F5a belum tercatat (checklist deploy F5a no. 6).
   2. (reviewer F4 R5, dibiarkan) Acak/simpan ulang tetap bisa setelah kehadiran dikonfirmasi; tidak ada cek `kehadiranDikonfirmasiPada` di `randomizerService.js`; UI hanya memberi peringatan (`EventTeamsPage.jsx` baris 444). Poin tidak terpengaruh.
   3. Empat aturan simpan tim masih "diusulkan" ([keputusan](../keputusan/2026-12-13-aturan-simpan-tim.md)).
   4. Tidak ada riwayat versi drawing: simpan ulang menimpa hasil lama.
3. **Risiko**: event football lama dengan `formasi` null/rusak ditolak 400 (jumlahnya belum diketahui); simpan pada `draft` membuat event terlihat member (dialog peringatan).
4. **Langkah berikutnya**: [rencana penutupan](../rencana/2026-12-13-penutupan-drawing-event.md) (menunggu persetujuan): T1 konfirmasi tes regresi, T2 uji browser, T3 menu Results member, T4 kunci bersyarat.

Catatan v3 (dipertahankan sebagai riwayat; semuanya tertutup F5a kecuali no. 6 yang tetap dibiarkan):

1. **Yang sudah ada (v3)**: `POST /api/events/:id/randomize` (baris 463), `POST /api/events/:id/save-teams` (baris 475; transaksi + `lockEvent`; non-football 400), `GET /api/events/:id/teams` (baris 489), `GET /api/config/colors`; `randomizerService.js`; tombol acak di `EventManagementPage.jsx`. Tes: `randomizerService.test.js`, `randomizerErrors.test.js`, `eventServiceF3.test.js`.
2. **Belum / kekurangan (v3, `8dab262`)**
   1. `save-teams` tidak dipanggil frontend. **v4: teratasi** (`saveEventTeams`, `api.js` baris 457).
   2. `ResultsPage.jsx` membaca format generik. **v4: teratasi** (hasil per event di `EventTeamsPage.jsx`; `/results` khusus generik).
   3. "Acak ulang" di `/results` memanggil `/api/randomize` generik. **v4: teratasi** untuk event (`randomizeEventTeams`); `/results` memang generik.
   4. `distributeByPot` tidak menempatkan pemain bila tim tujuannya penuh. **v4: teratasi** (`cadangan`).
   5. Belum ada tes jalur sukses `saveTeamAssignments` dan kasus pemain berlebih. **v4: teratasi** (`saveTeams.test.js`, `teamsF5aGaps.test.js`).
   6. (F4, reviewer R5, dibiarkan) Drawing ulang tetap bisa setelah kehadiran dikonfirmasi. **v4: masih berlaku** (T4 bersyarat).

### 3.1.5 Jumlah pertandingan dan jadwal — 0% [rencana] (tidak berubah sejak v2)

> **v5 (2026-12-14): 100% [ada]** di `main` lewat F5b (PR #21 `61721d9`); rincian di bagian 1.3 dan [rencana F5b](../rencana/2026-12-13-pertandingan-f5b.md). Teks di bawah = riwayat v4. Belum terbukti: migrasi di DB prod, uji browser.

1. **Yang sudah ada**: tidak ada.
2. **Belum**: model, endpoint, UI, tes (FR-28).
3. **Risiko**: bergantung pada 3.1.4 (tim harus tersimpan).
4. **Langkah berikutnya**: perencana menyusun rencana F5.

### 3.1.6 Statistik pertandingan — 0% [rencana] (tidak berubah sejak v2)

> **v5 (2026-12-14): 100% [ada]** di `main` lewat F5b (PR #21); statistik/MOTM tanpa poin ([keputusan](../keputusan/2026-12-13-statistik-pertandingan.md)). Teks di bawah = riwayat v4. Terbuka: keputusan pemilik soal `tglEvent` setelah ada statistik/MOTM dan statistik pemain absen (P1); P2; uji browser; uji S2 di DB dev.

1. **Yang sudah ada**: tidak ada.
2. **Belum**: model statistik, endpoint, UI input, tes (FR-29).
3. **Risiko**: bergantung pada 3.1.5. MOTM bisa kelak memakai ledger `jenis = 'manual'` (keputusan Q4), belum diputuskan.
4. **Langkah berikutnya**: rencana F5 (perencana).

### 3.1.7 Link dokumentasi event — 0% [rencana] (tidak berubah sejak v2)

> **v5 (2026-12-14): 100% [ada]** di `main` lewat PR #22 (`c2260bc`); rincian di bagian 1.3 dan [rencana](../rencana/2026-12-14-link-dokumentasi-event.md). Teks di bawah = riwayat v4. Belum terbukti: migrasi di DB prod dan DB dev (P1001), uji browser.

1. **Yang sudah ada**: hanya `notes` bebas.
2. **Belum**: field link, validasi URL, UI (FR-30).
3. **Risiko**: rendah.
4. **Langkah berikutnya**: rencana F5; bisa tugas kecil api-dev + web-dev.

### 3.1.8 Riwayat event — 50% [sebagian] (angka tidak berubah sejak v2; teks diperbarui v4)

1. **Yang sudah ada**: `GET /api/events` (filter `status`, `jenis`, paginasi `limit` <= 100; draft disembunyikan dari member), `GET /api/events/:id`; daftar event dan filter di `EventManagementPage.jsx` (F4: label "Kehadiran dikonfirmasi" untuk admin, baris 1059-1061); riwayat event milik member di `/profile`, kini dengan status hadir dan poin per event (F4). Tes: `eventServiceF3.test.js`, `memberService.test.js`.
2. **Belum / kekurangan**: pencarian event (judul/tanggal; `getAllEvents` hanya menerima `status`, `jenis`, paginasi), jadwal, skor, statistik. ~~hasil drawing kosong karena 3.1.4 tidak menyimpan~~ **v4: teratasi** (hasil drawing tersimpan dan bisa dilihat admin/member di `/events/:id/tim`, tautan dari `/events` dan Profil Saya).
3. **Risiko**: v3: CLAUDE.md 3.1.8 menyebut "hasil drawing tersimpan", kenyataannya tidak dari UI. **v4: kini sesuai kode**; risiko tersisa rendah.
4. **Langkah berikutnya**: rencana F5 (perencana); web-dev halaman detail riwayat.
5. **Update v9 (2026-12-14)**: direncanakan di [rencana riwayat event](../rencana/2026-12-14-riwayat-event.md) (koreksi: disetujui pemilik 2026-12-14, semua default Q1-Q12; semula tertulis "usulan, menunggu Q1-Q12"; tanpa migrasi, tanpa route baru). Temuan tambahan: `fetchEvents` di `EventManagementPage.jsx` tidak mengirim `limit`/`offset` dan mengabaikan `pagination`, jadi hanya 20 event terbaru yang pernah tampil di UI. Angka tetap 50.
6. **Update 2026-12-14 (dalam pengerjaan, branch `feat/riwayat-event`, belum di-commit)**: T1-T6 selesai.
   1. S/E: `buildEventListQuery` di `eventService.js`: `q`, `pemain`, `dari`/`sampai` (WIB, tahun 1900-2999), `waktu`, `urut` + pemutus seri `id`; semua di `where.AND`, non-admin `NOT draft`; `escapeLike` manual untuk `\`, `%`, `_`; tanpa route baru.
   2. U: panel pencarian + paging 20/halaman, filter di URL (`EventManagementPage.jsx`); halaman `/events/:id` (`EventDetailPage.jsx`, `RingkasanPertandingan.jsx`); tautan dari Profil Saya dan halaman Tim/Pertandingan/Dokumentasi.
   3. T: `eventSearch.test.js` (80), `eventSearchGaps.test.js` (147); backend 40 file, 3540 lulus; lint/build lulus.
   4. Belum (syarat sebelum dinilai ulang): verifikasi `escapeLike` di DB dev (P1001, syarat merge), uji browser admin + member, commit, PR, merge. Angka tetap 50 sampai di `main`; perkiraan setelah merge: 100 (dinilai ulang saat itu).

### 3.2.1 dan 3.2.2 Event non-football — 100% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `jenis = non_football`, `jenisKegiatan` wajib, `kuota` opsional (`null` = tanpa batas); pendaftaran member lewat endpoint yang sama tanpa posisi; `randomize`/`save-teams` ditolak 400. F4: kehadiran dan poin berlaku juga untuk non-football (`cekBolehTandaiKehadiran`, `pointService.js` baris 86). Tes: `eventServiceF3.test.js`, `registrationService.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup 3.2.1-3.2.2.
3. **Risiko**: migrasi F3 (DROP NOT NULL) belum dikonfirmasi berjalan di produksi (bagian 5 no. 6).
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F3.

### 3.2.3 Link dokumentasi non-football — 0% [rencana] (tidak berubah sejak v2)

> **v5 (2026-12-14): 100% [ada]**, sama dengan 3.1.7 (berlaku untuk semua `jenis`). Teks di bawah = riwayat v4.

1. **Yang sudah ada**: tidak ada.
2. **Belum**: FR-42.
3. **Risiko**: rendah.
4. **Langkah berikutnya**: F5 bersama 3.1.7.

### 3.3 Kehadiran + poin otomatis — 100% [ada] (v2: 0%) **(F4)**

1. **Yang sudah ada**
   1. **M**: `EventParticipant.hadir` (Boolean?, `null` = belum ditandai), `hadirDitandaiPada`/`Oleh`; `Event.kehadiranDikonfirmasiPada`/`Oleh` (pemicu poin); ledger `point_transactions`.
   2. **S**: `pointService.tandaiKehadiran` (baris 429), `konfirmasiKehadiran` (baris 467; yang belum ditandai menjadi tidak hadir; konfirmasi ulang idempoten; event tanpa peserta 409), `getKehadiran`; syarat: status `closed`/`completed` dan `tglEvent` sudah lewat (`cekBolehTandaiKehadiran`, baris 86); semua tulis dalam transaksi + `lockEvent`.
   3. **E**: `GET /api/events/:id/attendance`, `PUT /api/events/:id/attendance` (body `{ kehadiran: [{ participantId, hadir }] }`), `POST /api/events/:id/attendance/confirm`, semuanya `adminOnly` (`server.js` baris 419-446).
   4. **U**: `AttendancePanel.jsx` (335 baris) dibuka dari tombol "Kehadiran" di `/events` untuk event `closed`/`completed` (`EventManagementPage.jsx` baris 40, 1093-1097, 1126-1130); tombol konfirmasi disabled saat menyimpan; fungsi `api.js` baris 374-395.
   5. **T**: `pointService.test.js` (`tandaiKehadiran / konfirmasiKehadiran`, `getKehadiran`, `delete guards (409)`), `pointServiceGaps.test.js` (82 tes celah menurut LOG), `attendancePrivacy.test.js`, `accessControl.test.js` ("F4: attendance and points routes").
2. **Belum / kekurangan**
   1. Uji browser F4 belum (rencana F4, checklist progres).
   2. Penguncian baris hanya teruji dengan simulasi/mock, belum di DB nyata.
   3. Konfirmasi tidak bisa dibatalkan (by design, keputusan diusulkan).
3. **Risiko**: migrasi F4 tanpa `lock_timeout` (R1); rollback kode ke pra-F4 membuat hapus event berledger 500 (R2); env Preview Vercel bisa memakai DB produksi (README risiko no. 14).
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F4 (no. 1-4, 6-13) dan menjawab keputusan kunci setelah konfirmasi.

### 4 Pengacakan tim generik — 80% [ada] (tidak berubah sejak v2)

1. **Yang sudah ada**: `GET/POST /api/config`, `POST /api/randomize`; `backend/randomizer.js`; model `Config`; `ConfigPage.jsx` (`/`), `ResultsPage.jsx` (`/results`).
2. **Belum / kekurangan**
   1. Tidak ada tes untuk `randomizer.js`.
   2. Pemain melebihi jumlah tim di satu pot/posisi diabaikan.
   3. Data pribadi: `backend/config.json` sudah data dummy (PR #8, `72e009c`). Root `config.json` (CLI Go) dan `backend/team_drawer.db` masih dilacak git; isinya belum diperiksa. Nama lama tetap ada di riwayat git.
3. **Risiko**: pagar pengaman #3 (data dummy) belum dipastikan untuk dua file di atas.
4. **Langkah berikutnya**: penguji menambah tes `randomizer.js` dengan data dummy; pemilik memutuskan root `config.json` dan `backend/team_drawer.db`.

### 5.1 s.d. 5.4 Pre-order merchandise — 0% [rencana] (tidak berubah sejak v2)

1. **Yang sudah ada**: tidak ada model, endpoint, halaman, atau tes.
2. **Belum**: katalog (FR-70), pemesanan (FR-71), status pesanan (FR-72), rekap vendor (FR-73).
3. **Risiko**: upload foto barang butuh penyimpanan file (perlu keputusan); alur pembayaran pre-order belum diputuskan (bagian 5 no. 12).
4. **Langkah berikutnya**: perencana menyusun rencana F6 setelah F5.

## 3. Pekerjaan di branch yang belum di-merge (v3, diperiksa 2026-12-13, baca saja; catatan v4 di bawah)

**Update v4 (2026-12-13, `git rev-list --count origin/main..<branch>`):** semua branch remote = 0 commit di atas `origin/main`
(`8eb8ca7`). Tambahan sejak v3: `feat/teams-f5a` (`483557e`) di `main` lewat PR #12 (`ce78924`); `docs/progres-f4-update`
(`970f5f1`) di `main` lewat PR #13 (`8eb8ca7`). Branch lokal baru `fix/drawing-event-simpan-tampil` = `8eb8ca7` tanpa commit
tambahan (perubahan hanya di `docs/`, belum di-commit). Branch lokal `main` tertinggal 36 commit. Tabel di bawah = keadaan v3.

**Update v5 (2026-12-14, `git rev-list --count origin/main..<branch>`):** semua branch remote 0 commit di atas `origin/main` (`c2260bc`)
kecuali `origin/feat/dokumentasi-event` (1: `1ca0848`, CLAUDE.md yang di-push setelah PR #22 di-merge) dan
`origin/docs/claude-md-akses-f5b` (1: `6a32926`, isi sama dipindah dari `main`). `feat/pertandingan-f5b` di `main` lewat PR #21,
`feat/dokumentasi-event` (sampai `b7dbc6e`) lewat PR #22. Branch kerja baru: `feat/rate-limit-login` (= `c2260bc`, T1 belum di-commit).

### 3.1 Status semua branch remote

| Branch | Commit ujung | Commit di atas `origin/main` (`8dab262`) | Status |
| --- | --- | --- | --- |
| `docs/progres-f4-update` (lokal) | `8dab262` + perubahan `docs/` belum di-commit | 0 | Branch ini; belum ada di remote |
| `feat/points-f4` | `a1e99df` | 0 | Sudah di `main` (PR #11, `8dab262`, 2026-12-13 15:46 +0700) |
| `docs/progres-f3-update` | `da4a4c3` | 0 | Sudah di `main` (PR #10, `86b70eb`) |
| `docs/progres-per-fitur` | `9311bb4` | 0 | Sudah di `main` (PR #9, `3144ae8`) |
| `feat/event-f3` | `6745d7e` | 0 | Sudah di `main` (PR #7, `2866fb8`) |
| `chore/config-dummy` | `72e009c` | 0 | Sudah di `main` (PR #8, `f5d80a4`) |
| `feat/member-f2` | `6692a04` | 0 | Sudah di `main` (PR #4, #5) |
| `feat/auth-f1` | `5e4c204` | 0 | Sudah di `main` (PR #1, #2) |
| `feat/event-form-redesign` | `724285d` | 0 | Sudah di `main` (PR #3) |
| `fix/rebuild-frontend-bundle` | `9c61eeb` | 0 | Sudah di `main` (PR #6) |
| `team-drawer/main` (remote lain) | `05345b2` | 0 | Remote lama (lihat LOG 2026-12-12 soal repo Vercel) |

Catatan: tidak ada branch fitur yang tertunda. Branch lokal `main` (`94c705d`) tertinggal 25 commit dari `origin/main`;
perlu `git pull` oleh pemilik (dokumentator tidak mengubah branch).

### 3.2 Riwayat: `feat/event-f3` (v1) dan `feat/points-f4` (v3), kini sudah di `main`

1. `feat/event-f3`: commit `b642b64` s.d. `6745d7e`, migrasi `20261213090000_event_registration`, di-merge PR #7 (`2866fb8`). Rincian di `b29ee84`.
2. `feat/points-f4`: commit `1de4ca6` (backend), `efd8c9e` (frontend), `751a6d2` (tes celah), `85f2202`, `7dd3306`, `168668f` (perbaikan review), `5baa717` (docs), merge `a1e99df`; di-merge PR #11 (`8dab262`). `git diff --stat f5d80a4 8dab262 -- backend frontend`: 26 file, +4070/-95 (termasuk bundel `backend/public/`). Migrasi aditif `20261214090000_points_attendance`.

## 4. Verifikasi ulang temuan lama (v4, 2026-12-13; kolom v4 ditambah)

| No | Temuan lama | v1 `94c705d` | v2 `f5d80a4` | v3 `8dab262` | v4 `8eb8ca7` | Bukti v3 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `POST /api/events/:id/save-teams` tidak dipanggil frontend | Masih berlaku | Masih berlaku | **Masih berlaku** (F5) | **Teratasi (F5a)**: `saveEventTeams` `api.js` baris 457, dipakai `EventTeamsPage.jsx` baris 189 | grep `save-teams`/`saveTeams` di `frontend/src`: tidak ada |
| 2 | `ResultsPage.jsx` membaca format generik `#CLR`; tidak bisa menampilkan hasil per event | Masih berlaku | Masih berlaku | **Masih berlaku** (F5) | **Teratasi (F5a)**: hasil per event di `EventTeamsPage.jsx` (`/events/:id/tim`); `ResultsPage.jsx` baris 16-23 khusus generik | `ResultsPage.jsx` baris 7-13, 110, 129 |
| 3 | Kuota tidak ditegakkan; `validateParticipants` tidak dipakai | Masih berlaku | Teratasi (kuota); kode mati tersisa | Tidak berubah | Tidak berubah | `formationService.js` baris 62 hanya dipanggil tes |
| 4 | Formasi hardcode `"4-4-2"` di form event | Masih berlaku | Teratasi | Tidak berubah | Tidak berubah | `EventManagementPage.jsx` baris 30 (hanya default) |
| 5 | Pemain bisa tidak dapat tim saat acak per event | Masih berlaku | Masih berlaku | **Masih berlaku** | **Teratasi (F5a)**: sisa -> `cadangan` (`randomizerService.js` baris 98-128); tes properti `teamsF5aGaps.test.js` baris 814, 886 | `randomizerService.js` baris 152 |
| 6 | CORS `origin: true` | Masih berlaku | Masih berlaku | **Masih berlaku** | Masih berlaku (`server.js` baris 52) | `server.js` baris 50-57 (`origin: true`, `credentials: true`) |
| 7 | `updateParticipant` / `removeParticipant` tidak cek `eventId` | Masih berlaku | Teratasi | Tidak berubah | Tidak berubah | `registrationService.js` baris 457, 494 |
| 8 | Pencarian pemain peka huruf besar/kecil | Masih berlaku | Masih berlaku | **Masih berlaku** | Masih berlaku (`playerService.js` baris 107, `contains` tanpa `mode`) | `playerService.js` baris 105-108 |
| 9 | UI tidak menampilkan kuota | Tidak berlaku lagi | Tidak berlaku | Tidak berlaku | Tidak berlaku | `QuotaSummary` (`EventManagementPage.jsx` baris 619) |
| 10 | Tidak ada tes login / `validatePlayerData` / `validateEventData` | Tidak berlaku lagi | Tidak berlaku | Tidak berlaku | Tidak berlaku | `authService.test.js`, `partialUpdate.test.js`, `eventServiceF3.test.js` |
| 11 | "Acak ulang" di `/results` memakai `/api/randomize` generik | Masih berlaku | Masih berlaku | **Masih berlaku** (F5) | **Teratasi (F5a)**: acak ulang per event lewat `randomizeEventTeams` (`api.js` baris 447); `/results` sengaja generik | `ResultsPage.jsx` baris 36 |
| 12 | `backend/config.json` berisi nama pemain | Masih berlaku | Teratasi (file saat ini) | Tidak berubah | Tidak berubah | `72e009c` |
| 13 | Rate limit percobaan login belum ada (Peta fitur 1.6, FSD R-05) | Masih berlaku | Masih berlaku | **Masih berlaku** | Masih berlaku (tidak ada `rate`/`limit` di `server.js`, `middleware/`) | Tidak ada `rate`/`limit` di `server.js`, `middleware/`, `backend/package.json` |
| 14 | (baru v3) Poin hanya teruji simulasi/mock; uji browser F4 belum | - | - | **Terbuka** | Terbuka; ditambah uji browser F5a belum | Rencana F4, checklist progres "Uji di browser (belum)" |
| 15 | (baru v4) Menu "Results" tampil untuk member, padahal hasil generik hanya ada di state navigasi admin; kondisi mati `if (i < 7)` di dalam `for (i < 5)` | - | - | - | **Terbuka** (rencana penutupan T3, opsional). Update 2026-12-13: bagian menu **teratasi** (disembunyikan untuk member, branch `feat/sidebar-menu`, [keputusan](../keputusan/2026-12-13-menu-results-member.md)); `if (i < 7)` masih terbuka. Update 2026-12-13: route `/results` juga `adminOnly`; sisa: `if (i < 7)` dan cabang tampilan member yang kini tidak terjangkau di `ResultsPage.jsx` (sekitar baris 85, 106) | `App.jsx` baris 116; `ResultsPage.jsx` baris 45, 61 |

## 5. Perlu keputusan pemilik (v3; diperbarui v4)

| No | Pertanyaan | Kondisi v3 | Usulan |
| --- | --- | --- | --- |
| 1 | Selaraskan Peta fitur `CLAUDE.md`: 3.1.4 [ada] -> [sebagian]? Teks 3.1.8 "hasil drawing tersimpan"? **Baru v3:** modul 2 masih [sebagian] padahal 2.1-2.5 semuanya [ada] | 3.1.4: hasil drawing tidak tersimpan dari UI dan `/results` salah format. Modul 2: semua sub-fitur [ada] di kode | Ubah 3.1.4 ke [sebagian] sampai F5; ubah modul 2 ke [ada]. Dokumentator tidak mengubah `CLAUDE.md`. **v4:** 3.1.4 dan teks 3.1.8 kini sesuai kode (F5a; `CLAUDE.md` di `9b13ce4` sudah memuat rincian F5a); yang tersisa: modul 2 masih [sebagian] di `CLAUDE.md`. **Tertutup 2026-12-14:** pemilik menyetujui modul 2 -> [ada] lewat Q12 rencana riwayat event; diterapkan sesi utama di `CLAUDE.md` working copy `feat/riwayat-event` (belum di-commit). Q12 juga mencakup 3.1.8 dan modul 3 -> [ada] setelah fitur selesai (diusulkan saat PR) |
| 2 | Tampilan dan penyimpanan hasil drawing per event | Dijadwalkan F5 | Tugas kecil lebih awal karena memengaruhi fitur inti dan penutupan pendaftaran. **v4: selesai lewat F5a (PR #12)**; sisa ditutup oleh [rencana penutupan](../rencana/2026-12-13-penutupan-drawing-event.md) (menunggu persetujuan) |
| 3 | Data pribadi di repo | `backend/config.json` sudah dummy; root `config.json` dan `backend/team_drawer.db` dilacak git, isi belum diperiksa; nama lama ada di riwayat git | Pemilik memutuskan; menulis ulang riwayat git dilarang pagar pengaman #4 tanpa keputusan eksplisit |
| 4 | Rate limit login dan domain CORS | Keduanya masih terbuka di `8dab262` | Pemilik memutuskan, lalu tugas kecil api-dev. **v5 (2026-12-14): rate limit diputuskan** (rencana disetujui, semua default Q1-Q14, [keputusan](../keputusan/2026-12-14-rate-limit-login.md)); CORS masih terbuka |
| 5 | Checklist deploy F1/F2 | Belum dicentang; status di produksi belum diketahui | Pemilik mengonfirmasi |
| 6 | Checklist deploy F3 | F3 di `main` sejak PR #7. Apakah sudah terdeploy: belum diketahui. Checklist belum dicentang | Pemilik menjalankan checklist |
| 7 | F3 (a): koreksi zona waktu event lama | Event lama tampil +7 jam. Kini juga memengaruhi tahun leaderboard bila event lama di sekitar pergantian tahun dikonfirmasi | menunggu |
| 8 | F3 (b): admin tidak terikat status / batas daftar saat menambah atau memindah peserta (hanya kuota) | Tidak berubah | menunggu |
| 9 | F3 (c): `POST/DELETE /registration` pada event `draft` membalas 409 | Tidak berubah | menunggu |
| 10 | F3 (d): event ganda bila `POST /api/config` gagal setelah event tersimpan | `saveEvent` (`EventManagementPage.jsx` baris 253-268) | menunggu. Update 2026-12-14: tidak berlaku lagi di branch `feat/form-event-ringkas` (T6: form event tidak memanggil `POST /api/config`); tertutup setelah PR T6 di-merge. **Update v6: tertutup** (PR #25 `64d4cfd` di `main`) |
| 11 | Q1 aturan poin (F4) | **Terjawab** 2026-12-13: poin setelah admin konfirmasi kehadiran ([keputusan](../keputusan/2026-12-13-waktu-pemberian-poin.md)); Q2-Q4 F4 juga terjawab (leaderboard, event lama, bonus manual ditunda) | Selesai |
| 12 | Pembayaran pre-order (F6; di v2 tertulis "Q2", bukan Q2 F4) | Masih terbuka; BRD 4.2: payment gateway di luar lingkup | Dijawab pemilik sebelum rencana F6 |
| 13 | (baru v3) Aturan kunci setelah konfirmasi kehadiran | Diterapkan di kode sebagai default aman; status "diusulkan" ([keputusan](../keputusan/2026-12-13-kunci-setelah-konfirmasi.md)) | Pemilik mengonfirmasi atau mengoreksi |
| 14 | (baru v3) Checklist deploy F4 + env Preview Vercel | PR #11 sudah di-merge; build dari `main` menjalankan `prisma migrate deploy` (migrasi `20261214090000_points_attendance`). Apakah build/deploy sudah terjadi dan apakah snapshot diambil sebelumnya: belum diketahui. Checklist no. 1-4, 6-13 belum dicentang | Pemilik mengecek log build Vercel, snapshot, dan env Preview; lalu uji browser dan smoke test di DB dev |
| 15 | (baru v4) Rencana penutupan drawing per event: setuju ditutup sebagai "sudah ditangani F5a" + T1-T6? | Menunggu | [rencana](../rencana/2026-12-13-penutupan-drawing-event.md) |
| 16 | (baru v4) Kunci acak/simpan tim (409) setelah konfirmasi kehadiran | Belum ada di kode; UI hanya peringatan | Pemilik memutuskan; bila ya, T4 rencana penutupan |
| 17 | (baru v4) Empat default [aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md) | Berjalan di kode, status diusulkan | Pemilik mengonfirmasi atau mengoreksi |
| 18 | (baru v4) Menu "Results" untuk member; riwayat versi drawing (fitur baru + migrasi) | Menu tampil untuk semua user; simpan ulang menimpa hasil lama | Pemilik memutuskan; riwayat versi butuh rencana terpisah. Update 2026-12-13: menu Results **diputuskan** (disembunyikan untuk member, [keputusan](../keputusan/2026-12-13-menu-results-member.md)); lanjutan route `/results` `adminOnly` dan riwayat versi drawing belum diputuskan. Update 2026-12-13: route `/results` `adminOnly` **diputuskan** (ya); riwayat versi drawing masih belum diputuskan |
| 19 | (baru v4) Status deploy F5a ke prod + snapshot DB sebelumnya | PR #12 di-merge 2026-12-13 16:16 +0700; build/deploy: belum diketahui | Pemilik mengecek log build Vercel; F5a tanpa migrasi |
| 20 | (baru v5) Selaraskan Peta fitur `CLAUDE.md`: 3.1.5, 3.1.6, 3.1.7, 3.2.3 masih [rencana] padahal di `main` [ada]; "Level akses" belum memuat endpoint F5b dan dokumentasi | Teks akses ada di `6a32926` (branch `docs/claude-md-akses-f5b`), belum di `main`; Peta fitur belum diubah | Pemilik/sesi utama mengubah CLAUDE.md (dokumentator tidak mengubah CLAUDE.md). **Tertutup 2026-12-14 (v8):** Peta fitur 3.1.5-3.1.7, 3.2.3 kini [ada] di `CLAUDE.md` working copy `feat/drawing-pot-event` (disetujui pemilik, belum di-commit, ikut PR B); "Level akses" sudah memuat F5b dan dokumentasi |
| 21 | (baru v5) F5b: aturan `tglEvent` setelah ada statistik/MOTM (sisa S3) dan statistik pemain absen (P1) | Masih terbuka setelah merge PR #21 | Pemilik memutuskan |
| 22 | (baru v5) Bukti deploy F5b + dokumentasi: log build Production menerapkan `20261215090000_pertandingan_statistik` dan `20261216090000_dokumentasi_event`; snapshot prod sebelum merge; status Render | Kode ter-deploy (401 tanpa token, build `index-Cbv1H4ue.js`); migrasi di DB prod belum terbukti | Pemilik mengecek log build Vercel dan dashboard Neon/Render |
| 23 | (2026-12-14) Rencana form event ringkas, HTM event, status bayar + catatan peserta (usulan BR-24 s.d. BR-26, FR-32 s.d. FR-34) | Direncanakan, belum ada kode; [rencana](../rencana/2026-12-14-form-event-htm-bayar.md) menunggu Q1-Q16. Bila disetujui, no. 10 (F3 (d)) ikut hilang karena form tidak lagi memanggil `POST /api/config` | Pemilik menyetujui atau mengoreksi; angka progres tidak berubah sampai ada kode (belum ada nomor di Peta fitur `CLAUDE.md`). Update 2026-12-14: **disetujui** (semua default Q1-Q16). T6 selesai di `feat/form-event-ringkas` (commit `6c43e40`, belum PR, belum uji browser): BR-26/FR-34 [sebagian]. Angka progres tidak diubah (belum di `main`, belum bernomor di Peta fitur). Update v6 (2026-12-14): T6 di `main` (PR #25 `64d4cfd`); bagian A di branch `feat/htm-bayar-peserta`: T1 selesai (belum di-commit, migrasi belum diuji di DB dev), T2 berjalan. Update 2026-12-14: T1-T5 bagian A selesai di branch (belum di-commit, 3020 tes lulus), kecuali uji DB dev dan uji browser; angka progres tidak berubah (belum di `main`, belum bernomor di Peta fitur). Update v7 (2026-12-14): bagian A di `main` (PR #26 `67753a6`), [ada] di kode, verifikasi prod tertunda (bagian 1.3b); bagian B T7 selesai di `feat/drawing-pot-event` (belum di-commit); angka tetap. Update 2026-12-14: bagian B T7-T9 dan perbaikan selesai di branch (belum di-commit, 3297 tes lulus); uji migrasi di Neon `dev` dan uji browser belum; angka tetap sampai PR B di-merge |
| 24 | (baru v6) Selaraskan Peta fitur `CLAUDE.md` 1.6 (rate limit) dari [rencana] ke [ada] setelah verifikasi prod, dan beri nomor untuk HTM, status bayar, pot per event (BR-24 s.d. BR-26) | 1.6 di `main` (PR #24), prod belum terverifikasi. Update v7: HTM/status bayar juga di `main` (PR #26); "Level akses" `CLAUDE.md` belum menyebut route pembayaran, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, `htm`/`sudahBayar` di profil; bagian B akan menambah `PUT /api/events/:id/pot`. Update 2026-12-14 (T10): usulan lengkap diajukan sesi utama ke pemilik: Peta fitur 1.6, 3.1.4 (pot dan warna jersey kini diatur di halaman Drawing Tim), nomor untuk HTM/status bayar/pot per event; level akses: route pembayaran, `PUT /api/events/:id/pot`, `warna` di randomize, `potUntukEvent` admin-only. Menunggu keputusan pemilik. **Tertutup 2026-12-14 (v8, T10):** pemilik menyetujui ("lanjutkan"); sesi utama mengubah `CLAUDE.md` di `feat/drawing-pot-event` (belum di-commit, ikut PR B): modul 1 [ada], 1.6 [ada] (verifikasi prod tertunda), 3.1.4 diperluas (pot per event, warna per tim), butir 3.4 HTM + status bayar + catatan [ada], level akses route pembayaran, `PUT /pot`, `warna`, status bayar milik sendiri, catatan privasi peserta dan rate limit login | Tertutup. Sisa: commit `CLAUDE.md` bersama PR B; verifikasi prod 1.6 dan 3.4 |

## 6. Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | v1: dokumen dibuat ulang dari kode `main` = `94c705d` setelah sinkronisasi ke `origin/main`; 28 sub-fitur (Peta fitur 1.4-1.6 baru); bagian branch belum di-merge (`feat/event-f3`) dan verifikasi ulang temuan lama. Versi v0 (dari `05345b2`) tersimpan di cadangan pemilik dan `stash@{0}` | dokumentator |
| 2026-12-13 | Bagian A (URL dan ringkasan per fitur) ditambahkan di working copy, termasuk koreksi status merge F3 | dokumentator (sesi terpisah; belum di-commit saat v2 disusun) |
| 2026-12-13 | v2: dihitung ulang dari `origin/main` = `f5d80a4` (F3 PR #7, config dummy PR #8); 1018 tes lulus. Perubahan angka: 2.3 30->100, 3.1.1 50->100, 3.1.2 80->100, 3.1.3 20->100, 3.1.8 40->50, 3.2.1/3.2.2 0->100; modul 2 46->60, modul 3 23->53, total 39->54. Angka v1 dipertahankan di kolom "v1". Bagian 3: tidak ada branch fitur tertunda; rincian `feat/event-f3` diringkas menjadi catatan sejarah (isi lengkap di `b29ee84`). Bagian 4: temuan 3, 4, 7, 12 teratasi; 1, 2, 5, 6, 8, 11 masih. Bagian 5: no. 6 diganti checklist deploy F3; ditambah F3 (a)-(d), Q1, Q2. Bagian A: kolom Status/Progres diganti angka v2 | dokumentator |
| 2026-12-13 | v3: dihitung ulang dari `origin/main` = `8dab262` (F4 PR #11); `npx vitest run` 19 file, 1282 tes lulus. Perubahan angka: 2.4, 2.5, 3.3 0->100; modul 2 60->100 (status terverifikasi [ada]), modul 3 53->61, total 54->65. Kolom v3 ditambah di 1.1/1.2, v2 dan v1 dipertahankan (kolom "perkiraan v1 bila F3 di-merge" dihapus dari 1.2 karena sudah tergantikan v2; isinya ada di `da4a4c3`). A.2: baris F4 ditandai **(F4)**, URL `/leaderboard`, endpoint attendance/leaderboard, profil poin; nomor baris `server.js` dan `EventManagementPage.jsx` diperbarui. Bagian 3: `feat/points-f4`, `docs/progres-f3-update`, `docs/progres-per-fitur` sudah di `main`. Bagian 4: temuan 1, 2, 5, 6, 8, 11, 13 (rate limit) masih berlaku di `8dab262`; temuan 14 baru. Bagian 5: Q1 terjawab; no. 13 (kunci setelah konfirmasi) dan 14 (checklist deploy F4) baru; no. 1 ditambah modul 2. Status deploy prod: belum diketahui | dokumentator |
| 2026-12-13 | v4: diperbarui dari `origin/main` = `8eb8ca7` (F5a PR #12 `ce78924`, docs PR #13); `npx vitest run` 21 file, 1435 tes lulus. Hanya sub-fitur yang tersentuh F5a: 3.1.4 80->100 (U, T 0,5->1; status [ada]); 3.1.8 tetap 50 (teks diperbarui); modul 3 61->63, sub-total 3.1 66->69, total tetap 65. Kolom v4 ditambah di 1.1, 1.2, dan bagian 4 (v3/v2/v1 dipertahankan). A.2: URL `/events/:id/tim`. Bagian 3: catatan v4 (F5a dan PR #13 di `main`). Bagian 4: temuan 1, 2, 5, 11 teratasi; temuan 15 baru. Bagian 5: no. 1 dan 2 diberi catatan v4; no. 15-19 baru (rencana penutupan). Status deploy prod: belum diketahui | dokumentator |
| 2026-12-13 | Catatan UI di A (menu header -> sidebar kiri, branch `feat/sidebar-menu`); angka progres tidak berubah | dokumentator |
| 2026-12-13 | Menu Results disembunyikan untuk member: catatan di A, temuan 15 (bagian menu teratasi), keputusan no. 18 (bagian menu diputuskan); angka progres tidak berubah | dokumentator |
| 2026-12-13 | Route `/results` admin saja (keputusan pemilik): A.2 baris 4 kolom peran, A.4 no. 3, temuan 15, keputusan no. 18; angka progres tidak berubah | dokumentator |
| 2026-12-14 | v5: diperbarui dari `origin/main` = `c2260bc` (F5b PR #21 `61721d9`, link dokumentasi PR #22 `c2260bc`); tes tidak dijalankan dokumentator (2538 lulus menurut `b7dbc6e`). 3.1.5, 3.1.6, 3.1.7, 3.2.3 0->100 ([ada]); modul 3 63->96; total 65->80; bagian 1.3 baru; koreksi sub-total 3.1 v3/v4; catatan v5 di A, bagian 2, 3, 5 (no. 4, 20-22 baru). Rate limit login (1.6): rencana disetujui, angka tetap 0 | dokumentator |
| 2026-12-14 | Catatan rencana usulan form event ringkas, HTM, status bayar + catatan: bagian 5 no. 23 baru; angka progres tidak berubah | dokumentator |
| 2026-12-14 | Rencana form event/HTM/bayar disetujui; T6 (form event ringkas) selesai di branch: catatan di bagian 5 no. 10 (F3 (d) tidak berlaku lagi di branch) dan no. 23; angka progres tidak berubah | dokumentator |
| 2026-12-14 | v6 (parsial, `main` = `64d4cfd`): 1.6 0->100 ([ada] di kode `main`, verifikasi prod tertunda); modul 1 83->100; total 80->83; bagian 1.3a baru; bagian 5 no. 10 tertutup, no. 23 diperbarui, no. 24 baru. Tes tidak dijalankan dokumentator | dokumentator |
| 2026-12-14 | Bagian A HTM/bayar T3-T5 selesai di branch (belum di-commit): catatan di bagian 5 no. 23; angka progres tidak berubah | dokumentator |
| 2026-12-14 | v7 (parsial, `main` = `67753a6`): HTM dan status bayar (BR-24/BR-25) [ada] di kode `main` lewat PR #26, verifikasi prod tertunda; tanpa nomor di Peta fitur sehingga angka modul/total tetap (83); bagian 1.3b baru; bagian 5 no. 23 dan 24 diperbarui. Tes tidak dijalankan dokumentator | dokumentator |
| 2026-12-14 | Bagian B T8, T9 dan perbaikan selesai di branch `feat/drawing-pot-event` (belum di-commit): catatan di 1.3b, bagian 5 no. 23 dan 24 (usulan T10 `CLAUDE.md`); angka progres tidak berubah | dokumentator |
| 2026-12-14 | v8 (parsial): Peta fitur `CLAUDE.md` baru (T10 disetujui pemilik, diterapkan sesi utama di `feat/drawing-pot-event`, belum di-commit): 29 sub-fitur (3.4 baru, 100, kode `main` PR #26, verifikasi prod tertunda); modul 3 = 1250/13 = 96; total = 2430/29 = 84; 3.1.4 tetap 100 (perluasan pot per event belum di `main`); bagian 1.3c baru, A.2 (baris 1, 3, 3.4, Total), bagian 0 no. 7; bagian 5 no. 20 dan 24 tertutup. Tes tidak dijalankan dokumentator | dokumentator |
| 2026-12-14 | v9 (parsial, `main` = `53ddeec`): PR #27 bagian B (`f834982`, termasuk `CLAUDE.md` T10) di-merge; 3.1.4 pot per event [ada] di kode `main`, verifikasi prod tertunda (metode sama dengan v7); 3.1.8 direncanakan (rencana riwayat event, menunggu Q1-Q12); angka tidak berubah (modul 3 = 96, total = 84); bagian 1.3d baru, catatan v9 di bagian A dan 3.1.8 no. 5. Tes tidak dijalankan dokumentator | dokumentator |
| 2026-12-14 | Koreksi + catatan v9 (angka tidak berubah): rencana riwayat event disetujui pemilik (semua default Q1-Q12; entri sebelumnya menulis "menunggu"); T1-T6 selesai di `feat/riwayat-event` (belum di-commit), 3.1.8 dalam pengerjaan, tetap 50 sampai merge (bagian A, 1.3d, 3.1.8 no. 6); modul 2 `CLAUDE.md` -> [ada] disetujui lewat Q12 (A.3 no. 2, tabel 1.3c, bagian 5 no. 1 tertutup). Tes tidak dijalankan dokumentator | dokumentator |
