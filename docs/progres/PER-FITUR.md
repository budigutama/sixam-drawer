# Progres per fitur — Team Drawer (Six A.M. Fun Football)

| Atribut | Nilai |
| --- | --- |
| Versi | **v2, 2026-12-13** (v1 2026-12-13 dari `94c705d`; ringkasan perubahan di bagian 6) |
| Penyusun | dokumentator |
| Acuan | [BRD.md](../BRD.md) (BR-01 s.d. BR-23), [FSD.md](../FSD.md) (FR-01 s.d. FR-73), Peta fitur di `CLAUDE.md` (versi `origin/main` `f5d80a4`, sudah memuat status F3) |
| Kode yang diverifikasi | `origin/main` = `f5d80a4` (PR #7 F3 `2866fb8`, PR #8 config dummy `f5d80a4`). Dibaca dari checkout `docs/progres-per-fitur` = `9311bb4` (merge `origin/main`); `git diff --stat origin/main HEAD` hanya berisi file `docs/`, jadi kode sama dengan `f5d80a4`. Branch lokal `main` masih `94c705d` (tertinggal 11 commit dari `origin/main`) |
| Tes yang dijalankan | `npx vitest run` di `backend/`: 16 file, 1018 tes lulus (dijalankan dokumentator 2026-12-13 di `9311bb4`); lint/build frontend tidak dijalankan |
| Branch lain | Diperiksa hanya dengan perintah baca git (`git branch -r`, `git rev-list --count`, `git log origin/main..origin/<branch>`); tidak di-checkout |

> Riwayat versi: v0 (dari `05345b2`) tersimpan di cadangan pemilik (`team-drawer-backup-2026-12-13/files/docs/progres/PER-FITUR.md`)
> dan `stash@{0}`. v1 (dari `94c705d`, total 39%, perkiraan dengan F3 54%) ada di riwayat git (`b29ee84`). Angka v1 tetap
> ditampilkan di kolom "v1" pada tabel 1.1 dan 1.2 sebagai pembanding.

## A. Ringkasan progres dan URL fitur (ditambahkan 2026-12-13; angka diperbarui ke v2)

> Bagian ini ditambahkan di atas bagian 0-6 tanpa mengubah isinya; penomoran bagian lama tetap (bagian baru memakai huruf A
> agar rujukan "PER-FITUR bagian 4/5" di LOG dan README tetap benar).
>
> **Koreksi status merge F3 (diperiksa 2026-12-13 dengan `git log`/`git merge-base`, baca saja):** `feat/event-f3` (`6745d7e`)
> sudah di-merge ke `origin/main` lewat PR #7 (`2866fb8`, 2026-12-13 00:20 +0700); `origin/main` kini `f5d80a4` (juga PR #8
> `chore/config-dummy`). Branch `main` lokal masih `94c705d`. Branch `docs/progres-per-fitur` (`9311bb4`) sudah memuat
> `origin/main`, jadi working copy berisi kode F3. Commit yang sedang berjalan di prod: **belum diketahui**.
>
> **Update v2 (2026-12-13):** bagian 1-5 kini dihitung dari `origin/main` `f5d80a4`, jadi F3 bukan lagi "belum di-merge".
> Kolom Status dan Progres di A.2 diganti angka v2; angka v1 ada di bagian 1.1. Tanda **(F3)** kini berarti "ada sejak
> `f5d80a4` (PR #7)"; di prod baru berlaku setelah deploy commit tersebut (status deploy: belum diketahui).

### A.1 URL dasar

| Lingkungan | URL | Keterangan |
| --- | --- | --- |
| Prod | https://sixam-drawer.vercel.app | Dicek koordinator 2026-12-13 (bukan dokumentator): halaman login tampil, `/api/login` merespons normal, endpoint lain 401 tanpa login. Deploy lewat `vercel.json`: semua path diteruskan ke `backend/server.js`, yang melayani `backend/public/` dan fallback SPA ke `index.html`, jadi route frontend bisa dibuka langsung |
| Lokal (backend + hasil build) | http://localhost:3001 | `cd backend && npm run dev`; melayani API dan `backend/public/` |
| Lokal (Vite dev) | http://localhost:5173 | `cd frontend && npm run dev`; API ke `VITE_API_URL` atau `/api` (`api.js` baris 4) |

### A.2 Tabel ringkas per fitur

Sumber: route di `frontend/src/App.jsx` (`<Routes>`; `main.jsx` hanya membungkus `BrowserRouter`), menu di header `App.jsx`,
guard `ProtectedRoute` (`adminOnly`, `allowMustChange`), `isAdmin` di halaman, dan `memberOnly` (= `requireAuth`) /
`adminOnly` (= `requireAuth` + `requireRole(admin)`) di `backend/server.js`. Kolom "Progres %" = v2 (`f5d80a4`, bagian 1.1).
Tanda **(F3)** = halaman/endpoint/kemampuan yang ada sejak F3 (`f5d80a4`), tidak ada di `94c705d`. Route F3 tidak menambah
path halaman baru; `App.jsx` sama di `94c705d` dan `9311bb4` (`git diff`). Prefix prod: `https://sixam-drawer.vercel.app`.

| No | Fitur | Status | Progres % | URL halaman | Peran | Endpoint API utama |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Manajemen user dan login | [sebagian] | 83 | | | |
| 1.1 | Login username + password hash | [ada] | 100 | https://sixam-drawer.vercel.app/login | publik | `POST /api/login`; `GET /api/me` |
| 1.2 | Hak akses per peran dicek di server | [ada] | 100 | - (berlaku di semua halaman lewat `ProtectedRoute`) | admin, member | Semua `/api/*` memakai `requireAuth`/`requireRole`, kecuali `POST /api/login` dan `GET /api/config/formations`, `/colors`, `/positions` (tanpa auth) |
| 1.3 | Admin tambah, nonaktifkan, reset password user | [ada] | 100 | https://sixam-drawer.vercel.app/users | admin | `GET`/`POST /api/users`; `PATCH /api/users/:id`; `POST /api/users/:id/reset-password` |
| 1.4 | Logout / ganti / reset password mencabut sesi | [ada] | 100 | https://sixam-drawer.vercel.app/profile (form ganti password); https://sixam-drawer.vercel.app/change-password; tombol Logout di header | admin, member | `POST /api/logout`; `POST /api/me/password`; `POST /api/users/:id/reset-password` |
| 1.5 | Wajib ganti password | [ada] | 100 | https://sixam-drawer.vercel.app/change-password | admin, member | `POST /api/me/password` (server membalas 403 `MUST_CHANGE_PASSWORD` di endpoint lain) |
| 1.6 | Rate limit percobaan login | [rencana] | 0 | - | - | - |
| 2 | Manajemen member | [sebagian] | 60 | | | |
| 2.1 | Registrasi member (data pemain) | [ada] | 100 | https://sixam-drawer.vercel.app/players | admin (kelola); member (lihat, tanpa `noHp`) | `GET`/`POST /api/players`; `GET`/`PUT`/`DELETE /api/players/:id`; `GET /api/players-stats` |
| 2.2 | Akun user per member + Profil Saya | [ada] | 100 | https://sixam-drawer.vercel.app/players (buat akun); https://sixam-drawer.vercel.app/profile | admin (buat akun); admin, member (profil) | `POST /api/players/:id/account`; `GET /api/me/profile` |
| 2.3 | Member join / batal event | [ada] | 100 | https://sixam-drawer.vercel.app/events; https://sixam-drawer.vercel.app/profile (batal) **(F3)** | member (panel daftar hanya untuk non-admin; server: user login yang tertaut pemain) | `POST`/`DELETE /api/events/:id/registration` **(F3)** |
| 2.4 | Poin kehadiran + riwayat poin | [rencana] | 0 | - | - | - |
| 2.5 | Leaderboard poin | [rencana] | 0 | - | - | - |
| 3 | Event komunitas | [sebagian] | 53 | | | |
| 3.1.1 | Data event (tanggal, nama, jumlah tim, formasi, poin) | [ada] | 100 | https://sixam-drawer.vercel.app/events | admin (buat, ubah, hapus); member (lihat; event `draft` tidak tampil, F3) | `GET`/`POST /api/events`; `GET`/`PUT`/`DELETE /api/events/:id`; `GET /api/config/formations` |
| 3.1.2 | Kuota per posisi = formasi x jumlah tim | [ada] | 100 | https://sixam-drawer.vercel.app/events | admin (ringkasan kuota); member (kuota di panel daftar, F3) | `GET /api/events/:id/quota` **(F3)**; `GET /api/config/formations` |
| 3.1.3 | Member daftar pilih posisi; posisi penuh ditolak | [ada] | 100 | https://sixam-drawer.vercel.app/events **(F3)** | member (daftar sendiri); admin (tambah/pindah peserta) | `POST /api/events/:id/registration` **(F3)**; `GET`/`POST /api/events/:id/participants`; `PUT`/`DELETE /api/events/:eventId/participants/:participantId` |
| 3.1.4 | Drawing tim (pot + warna jersey) | [sebagian] | 80 | https://sixam-drawer.vercel.app/events (tombol acak); https://sixam-drawer.vercel.app/results | admin (acak); member (`/results` hanya baca) | `POST /api/events/:id/randomize`; `POST /api/events/:id/save-teams` (tidak dipanggil UI); `GET /api/events/:id/teams`; `GET /api/config/colors` |
| 3.1.5 | Jumlah pertandingan dan jadwal | [rencana] | 0 | - | - | - |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) | [rencana] | 0 | - | - | - |
| 3.1.7 | Link dokumentasi event | [rencana] | 0 | - | - | - |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | 50 | https://sixam-drawer.vercel.app/events; https://sixam-drawer.vercel.app/profile (riwayat event milik member) | admin, member | `GET /api/events` (filter `status`, `jenis`, paginasi); `GET /api/events/:id`; `GET /api/events/:id/teams`; `GET /api/me/profile` |
| 3.2.1 | Data event non-football | [ada] | 100 | https://sixam-drawer.vercel.app/events **(F3)** | admin (buat); member (lihat) | `POST /api/events`, `PUT /api/events/:id` dengan `jenis = non_football` **(F3)** |
| 3.2.2 | Member mendaftar (non-football) | [ada] | 100 | https://sixam-drawer.vercel.app/events **(F3)** | member | `POST`/`DELETE /api/events/:id/registration` **(F3)** |
| 3.2.3 | Link dokumentasi (non-football) | [rencana] | 0 | - | - | - |
| 3.3 | Kehadiran + poin otomatis | [rencana] | 0 | - | - | - |
| 4 | Pengacakan tim generik | [ada] | 80 | https://sixam-drawer.vercel.app/ (Configuration); https://sixam-drawer.vercel.app/results | admin (`/`, acak, acak ulang); member (`/results` hanya baca) | `GET`/`POST /api/config`; `POST /api/randomize` |
| 5 | Pre-order merchandise | [rencana] | 0 | | | |
| 5.1 | Katalog merchandise | [rencana] | 0 | - | - | - |
| 5.2 | Member memesan | [rencana] | 0 | - | - | - |
| 5.3 | Status pesanan | [rencana] | 0 | - | - | - |
| 5.4 | Rekap per barang dan ukuran | [rencana] | 0 | - | - | - |
| | **Total** | [sebagian] | **54** (v1: 39) | | | |

### A.3 Ringkasan per modul

Catatan umum: "di prod" di bawah berarti kemampuan yang ada di kode yang dideploy. Commit prod belum diketahui; kalimat
bertanda F3 hanya berlaku bila prod sudah menjalankan `origin/main` `f5d80a4` atau sesudahnya.

1. **Manajemen user dan login (83%)**: login, cek peran di server, kelola user (`/users`), logout, ganti password, dan wajib
   ganti password sudah bisa dipakai. Yang belum: rate limit percobaan login (1.6). Checklist deploy F1/F2 (mis. `JWT_SECRET`,
   login ulang semua user) belum dikonfirmasi pemilik.
2. **Manajemen member (60%; v1 46%)**: admin bisa mengelola data pemain dan membuat akun login per pemain; member bisa
   melihat daftar pemain (tanpa `noHp`), Profil Saya, dan (F3) daftar/batal event sendiri. Poin kehadiran, riwayat poin, dan
   leaderboard (F4) belum ada.
3. **Event komunitas (53%; v1 23%)**: admin bisa membuat event football/non-football dengan `nilaiPoin`, kuota, batas daftar,
   dan status, mengelola peserta dengan cek kuota, dan mengacak tim per event di `/events`; member bisa mendaftar (F3). Hasil
   drawing tidak tersimpan dari UI dan tampil salah format di `/results` (bagian 2, 3.1.4). Jadwal, statistik, link
   dokumentasi, kehadiran, dan pemberian poin belum ada.
4. **Pengacakan tim generik (80%)**: admin bisa mengatur pot di `/` dan mengacak; hasil tampil di `/results`. Member bisa
   membuka `/results`, tetapi hasil hanya ada di state navigasi (`location.state`), jadi member yang membuka langsung melihat
   "Belum ada hasil pengacakan". Belum ada tes untuk `randomizer.js`.
5. **Pre-order merchandise (0%)**: belum ada halaman, endpoint, maupun model data; belum bisa dipakai.

### A.4 Catatan URL

1. Semua URL halaman di A.2 kecuali `/login` butuh login (`ProtectedRoute` mengarahkan ke `/login` bila belum ada sesi).
2. Selama user wajib ganti password, semua halaman kecuali `/change-password` diarahkan ke `/change-password`.
3. Halaman khusus admin: `/` dan `/users`. Member yang membukanya diarahkan ke halaman awal member (`/events`, `homeFor` di
   `api.js` baris 14). Halaman awal admin: `/`.
4. Menu header: Configuration (admin), Players, Events, Results, Kelola User (admin), Profil Saya; `/change-password` tidak ada di
   menu (dibuka otomatis saat wajib ganti password); ganti password biasa ada sebagai form di `/profile` (`ChangePasswordForm`).
5. Route frontend tidak punya parameter; tidak ada halaman detail per id (mis. `/events/:id`). Detail event, peserta, dan
   form dibuka sebagai tampilan di dalam `/events`. Parameter hanya ada di endpoint API: `:id`, serta
   `:eventId` / `:participantId` pada `/api/events/:eventId/participants/:participantId`.
6. Path frontend tak dikenal menampilkan `index.html` (fallback SPA) dengan area kosong karena tidak ada route `*`;
   path `/api/*` tak dikenal membalas 404 JSON tanpa perlu token.
7. Perbedaan dengan hasil cek prod: kode `server.js` (baris 491-519) membuka `GET /api/config/formations`, `/api/config/colors`,
   dan `/api/config/positions` tanpa auth, jadi ketiganya tidak membalas 401 tanpa login. Belum dicek di prod (dokumentator tidak
   membuka prod).

## 0. Dasar perhitungan

1. Setiap sub-fitur dinilai pada 5 kriteria lapisan:
   1. **M** Model data di `backend/prisma/schema.prisma` mendukung kebutuhan.
   2. **S** Logika di `backend/services/` (atau `backend/randomizer.js` / `server.js`) memenuhi FR.
   3. **E** Endpoint di `backend/server.js` tersedia.
   4. **U** Halaman `frontend/src/*Page.jsx` memakai endpoint tersebut dengan benar.
   5. **T** Ada tes otomatis di `backend/tests/` yang mencakup logikanya.
2. Nilai per kriteria: 1 = terpenuhi, 0,5 = ada tapi belum memenuhi FR, 0 = belum ada.
3. Progres sub-fitur = jumlah nilai / 5 x 100%.
4. Progres modul = rata-rata sederhana progres sub-fiturnya (tanpa bobot). Progres total = rata-rata semua sub-fitur.
5. Status terverifikasi menilai kemampuan yang bisa dipakai pengguna: [ada] bila FR terkait terpenuhi ujung ke ujung,
   [sebagian] bila sebagian berjalan, [rencana] bila pengguna belum bisa memakainya walaupun fondasi sudah ada.
6. Kriteria tidak menilai kualitas UX, performa, atau deploy produksi.
7. Penomoran sub-fitur mengikuti Peta fitur `CLAUDE.md` di `origin/main`: **28** sub-fitur (sama dengan v1; v0 memakai 25,
   tidak bisa dibandingkan langsung). Metode v2 sama dengan v1.

## 1. Ringkasan

### 1.1 Per sub-fitur (v2: `origin/main` = `f5d80a4`)

| No | Fitur | Status menurut CLAUDE.md | Status terverifikasi dari kode | M/S/E/U/T | Progres v2 (%) | v1 `94c705d` (%) | BR/FR terkait |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Manajemen user dan login** | [sebagian] | [sebagian] | | **83** | 83 | BR-01 s.d. BR-03 |
| 1.1 | Login username + password hash | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-01; FR-01, FR-02 |
| 1.2 | Hak akses per peran dicek di server | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-02; FR-03, FR-16 |
| 1.3 | Admin tambah, nonaktifkan, reset password user | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-03; FR-04 |
| 1.4 | Logout / ganti / reset password mencabut sesi | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-01, BR-03; FR-05, FR-07 |
| 1.5 | Wajib ganti password (login pertama, setelah reset) | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-03, BR-05; FR-06 |
| 1.6 | Rate limit percobaan login | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-01; tidak ada FR (FSD R-05) |
| 2 | **Manajemen member** | [sebagian] | [sebagian] | | **60** | 46 | BR-04 s.d. BR-08 |
| 2.1 | Registrasi member (data pemain) | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-04; FR-10 s.d. FR-13, FR-16, FR-18 |
| 2.2 | Akun user per member + Profil Saya | [ada] | [ada] | 1/1/1/1/1 | 100 | 100 | BR-05; FR-14, FR-15, FR-17 |
| 2.3 | Member join / batal event | [ada] | [ada] | 1/1/1/1/1 | 100 | 30 | BR-06; FR-24, FR-41 |
| 2.4 | Poin kehadiran + riwayat poin | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-07; FR-50, FR-52, FR-53 |
| 2.5 | Leaderboard poin | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-08; FR-54 |
| 3 | **Event komunitas** | [sebagian] | [sebagian] | | **53** | 23 | BR-09 s.d. BR-18 |
| 3.1 | Event fun football (sub-total) | | [sebagian] | | 66 | 34 | BR-09 s.d. BR-16 |
| 3.1.1 | Data event (tanggal, nama, jumlah tim, formasi, poin) | [ada] (poin baru disimpan) | [ada] | 1/1/1/1/1 | 100 | 50 | BR-09; FR-20, FR-31 |
| 3.1.2 | Kuota per posisi = formasi x jumlah tim | [ada] | [ada] | 1/1/1/1/1 | 100 | 80 | BR-10; FR-21, FR-22 |
| 3.1.3 | Member daftar pilih posisi; posisi penuh ditolak | [ada] | [ada] | 1/1/1/1/1 | 100 | 20 | BR-11; FR-23, FR-24 |
| 3.1.4 | Drawing tim (pot + warna jersey) | [ada] | [sebagian] | 1/1/1/0,5/0,5 | 80 | 80 | BR-12; FR-25, FR-26, FR-61 |
| 3.1.5 | Jumlah pertandingan dan jadwal | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-13; FR-28 |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-14; FR-29 |
| 3.1.7 | Link dokumentasi event | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-15; FR-30 |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | [sebagian] | 0,5/0,5/0,5/0,5/0,5 | 50 | 40 | BR-16; FR-26, FR-27 |
| 3.2 | Event non-football (sub-total) | | [sebagian] | | 67 | 0 | BR-15, BR-17 |
| 3.2.1 | Data event non-football | [ada] | [ada] | 1/1/1/1/1 | 100 | 0 | BR-17; FR-40, FR-50 |
| 3.2.2 | Member mendaftar | [ada] | [ada] | 1/1/1/1/1 | 100 | 0 | BR-17, BR-06; FR-41 |
| 3.2.3 | Link dokumentasi | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-15; FR-42 |
| 3.3 | Kehadiran + poin otomatis | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-18, BR-07; FR-51, FR-52 |
| 4 | **Pengacakan tim generik** | [ada] | [ada] | 1/1/1/1/0 | **80** | 80 | BR-19; FR-60, FR-62 |
| 5 | **Pre-order merchandise** | [rencana] | [rencana] | | **0** | 0 | BR-20 s.d. BR-23 |
| 5.1 | Katalog merchandise | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-20; FR-70 |
| 5.2 | Member memesan | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-21; FR-71 |
| 5.3 | Status pesanan | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-22; FR-72 |
| 5.4 | Rekap per barang dan ukuran | [rencana] | [rencana] | 0/0/0/0/0 | 0 | 0 | BR-23; FR-73 |

### 1.2 Progres per modul

| Modul | Sub-fitur | Progres v2 `f5d80a4` (%) | Status terverifikasi | v1 `94c705d` (%) | Perkiraan v1 bila F3 di-merge (%) |
| --- | --- | --- | --- | --- | --- |
| 1 Manajemen user dan login | 6 | 83 | [sebagian] (sisa: rate limit) | 83 | 83 |
| 2 Manajemen member | 5 | 60 | [sebagian] (sisa: poin, leaderboard; F4) | 46 | 60 |
| 3 Event komunitas | 12 | 53 | [sebagian] | 23 | 52 |
| 4 Pengacakan tim generik | 1 | 80 | [ada] | 80 | 80 |
| 5 Pre-order merchandise | 4 | 0 | [rencana] | 0 | 0 |
| **Total** | **28** | **54** | [sebagian] | **39** | **54** |

Rincian hitungan v2: modul 1 = 500/6; modul 2 = (100+100+100+0+0)/5 = 300/5; modul 3 =
(100+100+100+80+0+0+0+50+100+100+0+0)/12 = 630/12 = 52,5 (dibulatkan 53); sub-total 3.1 = 530/8; sub-total 3.2 = 200/3;
total = (500+300+630+80+0)/28 = 1510/28 = 53,9.

Selisih dengan perkiraan v1 (1500/28): 3.1.8 naik 40 -> 50 karena kini ada tes `getAllEvents` (filter `jenis`/`status`,
draft disembunyikan) dan `getEventById` di `eventServiceF3.test.js`, serta filter `jenis` di service/UI. Angka lain sesuai
perkiraan v1.

## 2. Detail per sub-fitur (v2: `origin/main` = `f5d80a4`)

Sub-fitur yang tidak berubah sejak v1 ditandai "(tidak berubah sejak v1)"; nomor baris diperbarui bila bergeser.

### 1.1 Login username + password hash — 100% [ada] (tidak berubah sejak v1)

1. **Yang sudah ada**
   1. `POST /api/login` (`backend/server.js` baris 75): bcrypt terhadap `passwordHash`, hash dummy untuk username tak dikenal, `lastLogin` diperbarui, mengembalikan JWT (`authService.js`).
   2. Seed user dari env (`prisma/seed.js`, `initDatabase`), dibuat dengan `mustChangePassword = true`.
   3. `LoginPage.jsx`, `api.js` (`setSession`).
   4. Tes: `authService.test.js`, `accessControl.test.js`, `seedUsers.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup 1.1.
3. **Risiko**: brute force (lihat 1.6); `JWT_SECRET` wajib di env deploy (FSD R-06).
4. **Langkah berikutnya**: tidak ada.

### 1.2 Hak akses per peran di server — 100% [ada]

1. **Yang sudah ada**: `middleware/auth.js` (`requireAuth`, `requireRole`), `services/roles.js`, `playerPrivacy.js` (`noHp` dibuang untuk non-admin), 404 JSON untuk `/api` tak dikenal (baris 523), route frontend sadar peran (`App.jsx`). F3: event `draft` disembunyikan dari non-admin (404). Tes: `authMiddleware.test.js`, `accessControl.test.js` (688 tes), `playerPrivacy.test.js`.
2. **Belum / kekurangan**: CORS masih `origin: true` + `credentials: true` (`server.js` baris 44-49).
3. **Risiko**: FSD R-02 (CORS) tetap terbuka; `POST/DELETE /registration` pada event draft membalas 409, bukan 404 (pertanyaan F3 (c), bagian 5).
4. **Langkah berikutnya**: pemilik menentukan domain; api-dev membatasi origin; penguji menambah tes header CORS.

### 1.3 Admin kelola user — 100% [ada] (tidak berubah sejak v1)

1. **Yang sudah ada**: `GET/POST /api/users`, `PATCH /api/users/:id`, `POST /api/users/:id/reset-password`; `userService.js`; `UserManagementPage.jsx` (`/users`). Tes: `userService.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada.
3. **Risiko**: keputusan terbuka: admin A boleh menonaktifkan pemain milik akun admin B (FSD 2.6 no. 3).
4. **Langkah berikutnya**: pemilik menjawab keputusan terbuka tersebut.

### 1.4 Pencabutan sesi — 100% [ada] (tidak berubah sejak v1)

1. **Yang sudah ada**: `User.tokenVersion`, klaim `tv`; `POST /api/logout`, `POST /api/me/password`, reset password admin menaikkan `tokenVersion`. Tes: `authMiddleware.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada.
3. **Risiko**: setelah deploy F2 semua user wajib login ulang sekali (checklist F2).
4. **Langkah berikutnya**: pemilik mengonfirmasi checklist deploy F2 (status: belum diketahui).

### 1.5 Wajib ganti password — 100% [ada] (tidak berubah sejak v1)

1. **Yang sudah ada**: `User.mustChangePassword`; 403 `MUST_CHANGE_PASSWORD` di server; `ChangePasswordPage.jsx` (`/change-password`), `ChangePasswordForm.jsx`. Tes: `userServiceF2.test.js`, `accessControl.test.js`, `seedUsers.test.js`.
2. **Belum / kekurangan**: user lama di DB produksi tidak otomatis ditandai (FSD R-06).
3. **Risiko**: akun lama dengan password yang pernah tercatat di repo.
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F1 (reset/nonaktifkan akun lama).

### 1.6 Rate limit login — 0% [rencana] (tidak berubah sejak v1)

1. **Yang sudah ada**: tidak ada.
2. **Belum**: pembatas percobaan login (FSD R-05), tes.
3. **Risiko**: brute force; naik karena jumlah akun member bertambah.
4. **Langkah berikutnya**: pemilik memutuskan; perencana menyusun tugas kecil; api-dev + penguji.

### 2.1 Registrasi member — 100% [ada] (tidak berubah sejak v1)

1. **Yang sudah ada**: `GET/POST /api/players`, `GET/PUT/DELETE /api/players/:id`, `GET /api/players-stats`; `playerService.js` (validasi, update parsial, nonaktif ikut menonaktifkan akun); `PlayerManagementPage.jsx`. Tes: `partialUpdate.test.js`, `playerDeactivation.test.js`, `playerPrivacy.test.js`.
2. **Belum / kekurangan**: `search` memakai `contains` tanpa `mode: "insensitive"` (`playerService.js` baris 105-108), peka huruf besar/kecil di PostgreSQL.
3. **Risiko**: rendah.
4. **Langkah berikutnya**: api-dev menambah `mode: "insensitive"` + tes (tugas kecil, opsional).

### 2.2 Akun user per member — 100% [ada]

1. **Yang sudah ada**: `User.playerId` (migrasi `20261212120000_link_user_player`), `POST /api/players/:id/account`, `GET /api/me/profile`; `memberService.js` (F3: riwayat event memuat status pendaftaran); `ProfilePage.jsx` (`/profile`, F3: tombol batal pendaftaran). Tes: `memberService.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: poin di profil (menunggu F4).
3. **Risiko**: uji migrasi F2 di produksi: belum diketahui (checklist F2 belum dicentang di rencana).
4. **Langkah berikutnya**: pemilik mengonfirmasi uji migrasi F2.

### 2.3 Member join / batal event — 100% [ada] (v1: 30%)

1. **Yang sudah ada**: `POST/DELETE /api/events/:id/registration`, `GET /api/events/:id/quota` (`server.js` baris 373-404); `registrationService.registerSelf` / `cancelSelf` (`playerId` dari akun, bukan body; kuota dicek dalam transaksi dengan `lockEvent` = `SELECT ... FOR UPDATE`, baris 273-275); `EventParticipant.didaftarkanOleh` (`admin`/`self`); panel `MemberRegistration` di `EventManagementPage.jsx` (baris 604), batal dari `ProfilePage.jsx` (`cancelEventRegistration`); fungsi `api.js` baris 325-341. Tes: `registrationService.test.js` (66), `eventServiceF3.test.js` (56), `accessControl.test.js`.
2. **Belum / kekurangan**: penguncian baru teruji dengan mock (belum di Neon dev).
3. **Risiko**: bila `DATABASE_URL` deploy memakai pooler Neon, transaksi + `FOR UPDATE` bisa bermasalah (checklist deploy F3 no. 1).
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F3 (bagian 5 no. 6).

### 2.4 Poin kehadiran + riwayat poin — 0% [rencana]

1. **Yang sudah ada**: hanya fondasi: `Event.nilaiPoin` (F3, default 0). Tidak ada tabel kehadiran/poin.
2. **Belum**: FR-50 (pemberian), FR-52, FR-53.
3. **Risiko**: bergantung pada kehadiran (3.3); aturan poin belum diputuskan (Q1, bagian 5).
4. **Langkah berikutnya**: perencana menyusun rencana F4 (sedang direncanakan per 2026-12-13).

### 2.5 Leaderboard poin — 0% [rencana] (tidak berubah sejak v1)

1. **Yang sudah ada**: tidak ada.
2. **Belum**: endpoint dan halaman leaderboard.
3. **Risiko**: bergantung pada 2.4.
4. **Langkah berikutnya**: bagian rencana F4 (perencana).

### 3.1.1 Data event — 100% [ada] (v1: 50%)

1. **Yang sudah ada**: model `Event` dengan `jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`, `status` (migrasi `20261213090000_event_registration`); `eventService.validateEventData` per jenis (batas `nilaiPoin` 0..100000, `batasDaftar` <= `tglEvent`); form `EventManagementPage.jsx` dengan dropdown formasi dari `GET /api/config/formations` (`DEFAULT_FORMASI = "4-4-2"` baris 29 hanya nilai awal), validasi klien selaras server; event disimpan sebelum config. Tes: `eventServiceF3.test.js`, `partialUpdate.test.js`.
2. **Belum / kekurangan**
   1. `nilaiPoin` hanya disimpan; pemberian poin di F4.
   2. `jumlahTim` di form tetap memakai `config.jumlah_tim` (baris 225), dan menyimpan event football tetap menulis config global (`POST /api/config`, baris 244-251) yang juga dipakai pengacakan generik (modul 4).
3. **Risiko**: pertanyaan F3 (a) zona waktu event lama dan (d) event ganda bila config gagal (bagian 5).
4. **Langkah berikutnya**: pemilik menjawab (a) dan (d).

### 3.1.2 Kuota per posisi — 100% [ada] (v1: 80%)

1. **Yang sudah ada**: `registrationService.hitungKuota` (baris 81), `assertKuotaTersedia`, `assertKuotaCukup`, `assertPenguranganKuota` (kuota tidak boleh turun di bawah jumlah peserta); admin juga dicek kuota (`adminAddParticipant`, `adminUpdateParticipant`); `GET /api/events/:id/quota`; `QuotaSummary` di `EventManagementPage.jsx` (baris 574). Tes: `registrationService.test.js`, `formationService.test.js`.
2. **Belum / kekurangan**: `formationService.validateParticipants` (baris 62) tetap tidak dipanggil kode aplikasi (hanya di `formationService.test.js`); kini kode mati karena diganti `hitungKuota`.
3. **Risiko**: rendah.
4. **Langkah berikutnya**: reviewer/api-dev memutuskan `validateParticipants` dihapus atau dipertahankan (tugas kecil, opsional).

### 3.1.3 Member daftar pilih posisi — 100% [ada] (v1: 20%)

1. **Yang sudah ada**: `registerSelf` dengan posisi (default posisi pemain), posisi penuh 409, pendaftaran hanya bila status `open`, sebelum `batasDaftar ?? tglEvent`, dan sebelum hasil drawing tersimpan (`cekPendaftaranTerbuka`, baris 126). Tes: `registrationService.test.js`.
2. **Belum / kekurangan**: uji penguncian nyata di Neon dev (checklist deploy F3 no. 4).
3. **Risiko**: race condition posisi terakhir bila penguncian tidak bekerja di koneksi pooler.
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F3.

### 3.1.4 Drawing tim — 80% [sebagian] (CLAUDE.md: [ada])

1. **Yang sudah ada**: `POST /api/events/:id/randomize`, `POST /api/events/:id/save-teams` (F3: dalam transaksi + `lockEvent`; non-football 400), `GET /api/events/:id/teams`, `GET /api/config/colors`; `randomizerService.js`; tombol acak di `EventManagementPage.jsx`. Tes: `randomizerService.test.js` (4), `randomizerErrors.test.js` (2), `eventServiceF3.test.js` (`randomizeEvent` non-football/football, `saveTeamAssignments` jalur error).
2. **Belum / kekurangan**
   1. `save-teams` tidak dipanggil frontend (grep `frontend/src`: tidak ada); hasil drawing tidak tersimpan dari UI, sehingga status `completed` dan penutupan pendaftaran karena "hasil drawing tersimpan" tidak pernah terjadi dari UI.
   2. `ResultsPage.jsx` membaca format generik (`team.players["#CLR"]` baris 110, `team.players[pos]` dengan `#GK` dkk. baris 129), sedangkan drawing per event mengirim `teamColor` dan `players.GK/DEF/MID/FW`.
   3. "Acak ulang" di `/results` memanggil `/api/randomize` generik (baris 36).
   4. `distributeByPot` tidak menempatkan pemain bila tim tujuannya penuh (`randomizerService.js` baris 152); pemain itu tidak masuk tim mana pun dan tidak dilaporkan. Dengan kuota F3 risiko ini berkurang, tetapi pot yang tidak merata tetap bisa memicunya.
   5. Belum ada tes jalur sukses `saveTeamAssignments` dan kasus pemain berlebih.
3. **Risiko**: admin mengira hasil drawing tersimpan.
4. **Langkah berikutnya**: dijadwalkan di F5 (tampilan + simpan hasil drawing per event). Usulan tetap: tugas kecil lebih awal untuk web-dev (ResultsPage format event + tombol Simpan) dan penguji.

### 3.1.5 Jumlah pertandingan dan jadwal — 0% [rencana] (tidak berubah sejak v1)

1. **Yang sudah ada**: tidak ada.
2. **Belum**: model, endpoint, UI, tes (FR-28).
3. **Risiko**: bergantung pada 3.1.4 (tim harus tersimpan).
4. **Langkah berikutnya**: perencana menyusun rencana F5.

### 3.1.6 Statistik pertandingan — 0% [rencana] (tidak berubah sejak v1)

1. **Yang sudah ada**: tidak ada.
2. **Belum**: model statistik, endpoint, UI input, tes (FR-29).
3. **Risiko**: bergantung pada 3.1.5.
4. **Langkah berikutnya**: rencana F5 (perencana).

### 3.1.7 Link dokumentasi event — 0% [rencana] (tidak berubah sejak v1)

1. **Yang sudah ada**: hanya `notes` bebas.
2. **Belum**: field link, validasi URL, UI (FR-30).
3. **Risiko**: rendah.
4. **Langkah berikutnya**: rencana F5; bisa tugas kecil api-dev + web-dev.

### 3.1.8 Riwayat event — 50% [sebagian] (v1: 40%)

1. **Yang sudah ada**: `GET /api/events` (filter `status`, `jenis`, paginasi `limit` <= 100; draft disembunyikan dari member), `GET /api/events/:id`; daftar event dan filter di `EventManagementPage.jsx`; riwayat event milik member di `/profile`. Tes: `eventServiceF3.test.js` (`getAllEvents` filter dan draft, `getEventById` draft).
2. **Belum / kekurangan**: pencarian event (judul/tanggal), jadwal, skor, statistik; hasil drawing kosong karena 3.1.4 tidak menyimpan.
3. **Risiko**: CLAUDE.md 3.1.8 menyebut "hasil drawing tersimpan", kenyataannya tidak dari UI.
4. **Langkah berikutnya**: rencana F5 (perencana); web-dev halaman detail riwayat.

### 3.2.1 dan 3.2.2 Event non-football — 100% [ada] (v1: 0%)

1. **Yang sudah ada**: `jenis = non_football`, `jenisKegiatan` wajib, `kuota` opsional (`null` = tanpa batas), kolom football nullable; pendaftaran member lewat endpoint yang sama tanpa posisi; `randomize`/`save-teams` ditolak 400. Tes: `eventServiceF3.test.js`, `registrationService.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup 3.2.1-3.2.2.
3. **Risiko**: migrasi F3 (DROP NOT NULL) belum dikonfirmasi berjalan di produksi (bagian 5 no. 6).
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F3.

### 3.2.3 Link dokumentasi non-football — 0% [rencana]

1. **Yang sudah ada**: tidak ada.
2. **Belum**: FR-42.
3. **Risiko**: rendah.
4. **Langkah berikutnya**: F5 bersama 3.1.7.

### 3.3 Kehadiran + poin otomatis — 0% [rencana]

1. **Yang sudah ada**: tidak ada (hanya `Event.nilaiPoin` sebagai fondasi).
2. **Belum**: tandai hadir, poin satu kali per member per event (FR-51, FR-52).
3. **Risiko**: poin ganda tanpa constraint unik; aturan poin belum diputuskan (Q1).
4. **Langkah berikutnya**: rencana F4 (sedang direncanakan perencana), lalu api-dev, web-dev, penguji.

### 4 Pengacakan tim generik — 80% [ada]

1. **Yang sudah ada**: `GET/POST /api/config`, `POST /api/randomize`; `backend/randomizer.js`; model `Config`; `ConfigPage.jsx` (`/`), `ResultsPage.jsx` (`/results`).
2. **Belum / kekurangan**
   1. Tidak ada tes untuk `randomizer.js`.
   2. Pemain melebihi jumlah tim di satu pot/posisi diabaikan.
   3. Data pribadi: `backend/config.json` sudah data dummy di `origin/main` (PR #8, `72e009c`). Root `config.json` (CLI Go, commit terakhir `b16ae60`) dan `backend/team_drawer.db` (commit terakhir `d68c765`) masih dilacak git; isinya belum diperiksa. Nama lama tetap ada di riwayat git.
3. **Risiko**: pagar pengaman #3 (data dummy) belum dipastikan untuk dua file di atas.
4. **Langkah berikutnya**: penguji menambah tes `randomizer.js` dengan data dummy; pemilik memutuskan root `config.json` dan `backend/team_drawer.db`.

### 5.1 s.d. 5.4 Pre-order merchandise — 0% [rencana] (tidak berubah sejak v1)

1. **Yang sudah ada**: tidak ada model, endpoint, halaman, atau tes.
2. **Belum**: katalog (FR-70), pemesanan (FR-71), status pesanan (FR-72), rekap vendor (FR-73).
3. **Risiko**: upload foto barang butuh penyimpanan file (BRD 4.2 hanya mengecualikan file dokumentasi event; perlu keputusan); alur pembayaran pre-order belum diputuskan (Q2).
4. **Langkah berikutnya**: perencana menyusun rencana F6 setelah F4-F5.

## 3. Pekerjaan di branch yang belum di-merge (v2, diperiksa 2026-12-13, baca saja)

### 3.1 Status semua branch remote

| Branch | Commit ujung | Commit di atas `origin/main` | Status |
| --- | --- | --- | --- |
| `docs/progres-per-fitur` | `9311bb4` | 2 (`b29ee84`, `9311bb4`) | **Belum di-merge**; hanya `docs/` (`git diff --stat origin/main HEAD`: FSD, README, LOG, PER-FITUR). Branch ini |
| `feat/event-f3` | `6745d7e` | 0 | Sudah di `main` (PR #7, `2866fb8`) |
| `chore/config-dummy` | `72e009c` | 0 | Sudah di `main` (PR #8, `f5d80a4`) |
| `feat/member-f2` | `6692a04` (lokal `e27b566`) | 0 | Sudah di `main` (PR #4, #5) |
| `feat/auth-f1` | `5e4c204` | 0 | Sudah di `main` (PR #1, #2) |
| `feat/event-form-redesign` | `724285d` | 0 | Sudah di `main` (PR #3) |
| `fix/rebuild-frontend-bundle` | `9c61eeb` | 0 | Sudah di `main` (PR #6) |
| `team-drawer/main` (remote lain) | `05345b2` | 0 | Remote lama (lihat LOG 2026-12-12 soal repo Vercel) |

Catatan: tidak ada branch fitur yang tertunda. Branch lokal `main` (`94c705d`) tertinggal 11 commit dari `origin/main`;
perlu `git pull` oleh pemilik (dokumentator tidak mengubah branch).

### 3.2 Riwayat: `feat/event-f3` (v1, kini sudah di `main`)

Isi v1 bagian ini (rincian commit, migrasi, endpoint, perkiraan) tetap berlaku sebagai catatan sejarah; ringkasnya:
commit `b642b64` s.d. `6745d7e`, 34 file +4783/-508, migrasi `20261213090000_event_registration`, endpoint `GET /quota`,
`POST/DELETE /registration`, service `registrationService.js`. Di-merge lewat PR #7 (`2866fb8`, 2026-12-13 00:20 +0700).
Perkiraan v1 (total 54%) terbukti sama dengan hitungan v2 (54%), dengan selisih kecil di 3.1.8 (bagian 1.2).

## 4. Verifikasi ulang temuan lama (v2, 2026-12-13)

| No | Temuan lama | v1 `main` (`94c705d`) | v2 `origin/main` (`f5d80a4`) | Bukti v2 |
| --- | --- | --- | --- | --- |
| 1 | `POST /api/events/:id/save-teams` tidak dipanggil frontend | Masih berlaku | **Masih berlaku** (dijadwalkan F5) | Tidak ada `save-teams` di `frontend/src` (grep) |
| 2 | `ResultsPage.jsx` membaca format generik `#CLR`; tidak bisa menampilkan hasil per event | Masih berlaku | **Masih berlaku** (dijadwalkan F5) | `ResultsPage.jsx` baris 110, 129 |
| 3 | Kuota tidak ditegakkan; `validateParticipants` tidak dipakai | Masih berlaku | **Teratasi** untuk kuota (`hitungKuota` di semua jalur daftar/admin); `validateParticipants` tinggal kode mati | `registrationService.js` baris 81, 159, 183; `formationService.js` baris 62 hanya dipanggil tes |
| 4 | Formasi hardcode `"4-4-2"` di form event | Masih berlaku | **Teratasi** (dropdown; `"4-4-2"` hanya default) | `EventManagementPage.jsx` baris 29, 121, 376-379 |
| 5 | Pemain bisa tidak dapat tim saat acak per event | Masih berlaku | **Masih berlaku** | `randomizerService.js` baris 152 |
| 6 | CORS `origin: true` | Masih berlaku | **Masih berlaku** | `server.js` baris 44-49 |
| 7 | `updateParticipant` / `removeParticipant` tidak cek `eventId` (FSD 3.7 no. 5) | Masih berlaku | **Teratasi** (404 bila peserta bukan milik `:eventId`) | `registrationService.js` baris 455 (`adminUpdateParticipant`), 483 (`adminRemoveParticipant`) |
| 8 | Pencarian pemain peka huruf besar/kecil | Masih berlaku | **Masih berlaku** | `playerService.js` baris 105-108 |
| 9 | UI tidak menampilkan kuota | Tidak berlaku lagi | Tidak berlaku | `QuotaSummary` (`EventManagementPage.jsx` baris 574) |
| 10 | Tidak ada tes login / `validatePlayerData` / `validateEventData` | Tidak berlaku lagi | Tidak berlaku | `authService.test.js`, `partialUpdate.test.js`, `eventServiceF3.test.js` |
| 11 | "Acak ulang" di `/results` memakai `/api/randomize` generik (v1 hanya di detail 3.1.4) | Masih berlaku | **Masih berlaku** (F5) | `ResultsPage.jsx` baris 36 |
| 12 | `backend/config.json` berisi nama pemain | Masih berlaku (dummy belum di-commit) | **Teratasi** di file saat ini (PR #8); riwayat git tetap memuat nama lama | `72e009c` |

## 5. Perlu keputusan pemilik (v2)

| No | Pertanyaan | Kondisi v2 | Usulan |
| --- | --- | --- | --- |
| 1 | Turunkan Peta fitur 3.1.4 di CLAUDE.md dari [ada] ke [sebagian]? Koreksi teks 3.1.8 "hasil drawing tersimpan"? | 3.1.2 kini sesuai ([ada]). 3.1.4: hasil drawing tidak tersimpan dari UI dan tampilan hasil per event salah format | Ubah 3.1.4 ke [sebagian] dengan catatan sampai F5 |
| 2 | Tampilan dan penyimpanan hasil drawing per event | Dijadwalkan F5 | Tugas kecil lebih awal karena memengaruhi fitur inti dan penutupan pendaftaran |
| 3 | Data pribadi di repo | `backend/config.json` sudah dummy (PR #8); root `config.json` dan `backend/team_drawer.db` dilacak git, isi belum diperiksa; nama lama ada di riwayat git | Pemilik memutuskan; menulis ulang riwayat git dilarang pagar pengaman #4 tanpa keputusan eksplisit |
| 4 | Rate limit login dan domain CORS | Keduanya terbuka | Pemilik memutuskan, lalu tugas kecil api-dev |
| 5 | Checklist deploy F1/F2 | Belum dicentang di rencana; status di produksi belum diketahui | Pemilik mengonfirmasi |
| 6 | Checklist deploy F3 (v1: "Merge F3") | F3 sudah di `main` (PR #7). `vercel.json` `buildCommand` menjalankan `npx prisma migrate deploy`, jadi migrasi `20261213090000_event_registration` jalan saat build Vercel berikutnya dari `main`. Apakah sudah terdeploy: belum diketahui. Checklist (cek `DATABASE_URL` direct vs pooler / `directUrl`, snapshot, uji migrasi, uji penguncian, uji manual) belum dicentang | Pemilik menjalankan checklist; bila build belum jalan, lakukan snapshot dulu |
| 7 | F3 (a): koreksi zona waktu event lama sekali jalan atau dibiarkan? | Event lama tampil +7 jam; yang berjam tengah malam UTC menutup pendaftaran pukul 07:00 WIB | menunggu (rencana F3) |
| 8 | F3 (b): admin tidak terikat status / batas daftar saat menambah atau memindah peserta (hanya kuota). Konfirmasi? | `adminAddParticipant`, `adminUpdateParticipant` | menunggu |
| 9 | F3 (c): `POST/DELETE /registration` pada event `draft` membalas 409, membocorkan keberadaan draft. Ubah ke 404? | GET sudah 404 untuk draft | menunggu |
| 10 | F3 (d): bila `POST /api/events` berhasil tetapi `POST /api/config` gagal, simpan ulang membuat event kedua. Perlu diperbaiki? | `saveEvent` (`EventManagementPage.jsx` baris 238-253) | menunggu |
| 11 | Q1 aturan poin (F4) | Masih terbuka per 2026-12-13 (disampaikan koordinator); rincian pertanyaan belum tercatat di `docs/` | Dijawab pemilik sebelum rencana F4 disetujui |
| 12 | Q2 pembayaran pre-order (F6) | Masih terbuka per 2026-12-13 (disampaikan koordinator); BRD 4.2: payment gateway di luar lingkup, status "dibayar" diisi admin manual. Rincian pertanyaan belum tercatat di `docs/` | Dijawab pemilik sebelum rencana F6 |

## 6. Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | v1: dokumen dibuat ulang dari kode `main` = `94c705d` setelah sinkronisasi ke `origin/main`; 28 sub-fitur (Peta fitur 1.4-1.6 baru); bagian branch belum di-merge (`feat/event-f3`) dan verifikasi ulang temuan lama. Versi v0 (dari `05345b2`) tersimpan di cadangan pemilik dan `stash@{0}` | dokumentator |
| 2026-12-13 | Bagian A (URL dan ringkasan per fitur) ditambahkan di working copy, termasuk koreksi status merge F3 | dokumentator (sesi terpisah; belum di-commit saat v2 disusun) |
| 2026-12-13 | v2: dihitung ulang dari `origin/main` = `f5d80a4` (F3 PR #7, config dummy PR #8); 1018 tes lulus. Perubahan angka: 2.3 30->100, 3.1.1 50->100, 3.1.2 80->100, 3.1.3 20->100, 3.1.8 40->50, 3.2.1/3.2.2 0->100; modul 2 46->60, modul 3 23->53, total 39->54. Angka v1 dipertahankan di kolom "v1". Bagian 3: tidak ada branch fitur tertunda; rincian `feat/event-f3` diringkas menjadi catatan sejarah (isi lengkap di `b29ee84`). Bagian 4: temuan 3, 4, 7, 12 teratasi; 1, 2, 5, 6, 8, 11 masih. Bagian 5: no. 6 diganti checklist deploy F3; ditambah F3 (a)-(d), Q1, Q2. Bagian A: kolom Status/Progres diganti angka v2 | dokumentator |
