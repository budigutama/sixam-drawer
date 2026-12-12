# Progres per fitur — Team Drawer (Six A.M. Fun Football)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Penyusun | dokumentator |
| Acuan | [BRD.md](../BRD.md) (BR-01 s.d. BR-23), [FSD.md](../FSD.md) (FR-01 s.d. FR-73), Peta fitur di `CLAUDE.md` (versi di `main`, sudah memuat 1.4-1.6 dari F2) |
| Kode yang diverifikasi | Branch lokal `main` = `origin/main` = `94c705d` (working copy: hanya `backend/config.json` berubah, belum di-commit) |
| Tes yang dijalankan | `npx vitest run` di `backend/`: 14 file, 701 tes lulus (dijalankan dokumentator 2026-12-13) |
| Branch lain | Diperiksa hanya dengan perintah baca git (`git branch -a`, `git log main..<branch>`, `git diff --stat main...<branch>`, `git show`, `git grep`); tidak di-checkout |

> Dokumen ini menggantikan versi 2026-12-13 sebelumnya yang dihitung dari kode `05345b2` (lokal `main` lama,
> tertinggal 31 commit). Versi lama tidak lagi ada di repo; salinannya ada di folder cadangan pemilik
> (`team-drawer-backup-2026-12-13/files/docs/progres/PER-FITUR.md`) dan di `stash@{0}`. Angka versi lama sudah usang.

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
7. Penomoran sub-fitur mengikuti Peta fitur `CLAUDE.md` di `main`. Modul 1 kini punya 6 sub-fitur (1.4-1.6 ditambah
   di `3257b27`), jadi total menjadi **28** sub-fitur (versi lama: 25). Total lama dan baru tidak bisa dibandingkan langsung.

## 1. Ringkasan

### 1.1 Per sub-fitur (`main` = `94c705d`)

| No | Fitur | Status menurut CLAUDE.md | Status terverifikasi dari kode | M/S/E/U/T | Progres (%) | BR/FR terkait |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Manajemen user dan login** | [sebagian] | [sebagian] | | **83** | BR-01 s.d. BR-03 |
| 1.1 | Login username + password hash | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-01; FR-01, FR-02 |
| 1.2 | Hak akses per peran dicek di server | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-02; FR-03, FR-16 |
| 1.3 | Admin tambah, nonaktifkan, reset password user | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-03; FR-04 |
| 1.4 | Logout / ganti / reset password mencabut sesi | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-01, BR-03; FR-05, FR-07 |
| 1.5 | Wajib ganti password (login pertama, setelah reset) | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-03, BR-05; FR-06 |
| 1.6 | Rate limit percobaan login | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-01; tidak ada FR (FSD R-05) |
| 2 | **Manajemen member** | [sebagian] | [sebagian] | | **46** | BR-04 s.d. BR-08 |
| 2.1 | Registrasi member (data pemain) | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-04; FR-10 s.d. FR-13, FR-16, FR-18 |
| 2.2 | Akun user per member + Profil Saya | [ada] | [ada] | 1/1/1/1/1 | 100 | BR-05; FR-14, FR-15, FR-17 |
| 2.3 | Member join / batal event | [rencana] | [rencana] | 1/0,5/0/0/0 | 30 | BR-06; FR-24, FR-41 |
| 2.4 | Poin kehadiran + riwayat poin | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-07; FR-50, FR-52, FR-53 |
| 2.5 | Leaderboard poin | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-08; FR-54 |
| 3 | **Event komunitas** | [sebagian] | [sebagian] | | **23** | BR-09 s.d. BR-18 |
| 3.1 | Event fun football (sub-total) | | [sebagian] | | 34 | BR-09 s.d. BR-16 |
| 3.1.1 | Data event (tanggal, nama, jumlah tim, formasi, poin) | [sebagian] | [sebagian] | 0,5/0,5/0,5/0,5/0,5 | 50 | BR-09; FR-20, FR-31 |
| 3.1.2 | Kuota per posisi = formasi x jumlah tim | [ada] | [sebagian] | 1/1/0,5/0,5/1 | 80 | BR-10; FR-21, FR-22 |
| 3.1.3 | Member daftar pilih posisi; posisi penuh ditolak | [rencana] | [rencana] | 1/0/0/0/0 | 20 | BR-11; FR-23, FR-24 |
| 3.1.4 | Drawing tim (pot + warna jersey) | [ada] | [sebagian] | 1/1/1/0,5/0,5 | 80 | BR-12; FR-25, FR-26, FR-61 |
| 3.1.5 | Jumlah pertandingan dan jadwal | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-13; FR-28 |
| 3.1.6 | Statistik (skor, gol, assist, kartu, MOTM) | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-14; FR-29 |
| 3.1.7 | Link dokumentasi event | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-15; FR-30 |
| 3.1.8 | Riwayat event dapat dicari dan dilihat | [sebagian] | [sebagian] | 0,5/0,5/0,5/0,5/0 | 40 | BR-16; FR-26, FR-27 |
| 3.2 | Event non-football (sub-total) | | [rencana] | | 0 | BR-15, BR-17 |
| 3.2.1 | Data event non-football | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-17; FR-40, FR-50 |
| 3.2.2 | Member mendaftar | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-17, BR-06; FR-41 |
| 3.2.3 | Link dokumentasi | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-15; FR-42 |
| 3.3 | Kehadiran + poin otomatis | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-18, BR-07; FR-51, FR-52 |
| 4 | **Pengacakan tim generik** | [ada] | [ada] | 1/1/1/1/0 | **80** | BR-19; FR-60, FR-62 |
| 5 | **Pre-order merchandise** | [rencana] | [rencana] | | **0** | BR-20 s.d. BR-23 |
| 5.1 | Katalog merchandise | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-20; FR-70 |
| 5.2 | Member memesan | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-21; FR-71 |
| 5.3 | Status pesanan | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-22; FR-72 |
| 5.4 | Rekap per barang dan ukuran | [rencana] | [rencana] | 0/0/0/0/0 | 0 | BR-23; FR-73 |

### 1.2 Progres per modul

| Modul | Sub-fitur | Progres `main` (%) | Status terverifikasi | Perkiraan bila `feat/event-f3` di-merge (%) |
| --- | --- | --- | --- | --- |
| 1 Manajemen user dan login | 6 | 83 | [sebagian] (sisa: rate limit) | 83 |
| 2 Manajemen member | 5 | 46 | [sebagian] | 60 |
| 3 Event komunitas | 12 | 23 | [sebagian] | 52 |
| 4 Pengacakan tim generik | 1 | 80 | [ada] | 80 |
| 5 Pre-order merchandise | 4 | 0 | [rencana] | 0 |
| **Total** | **28** | **39** | [sebagian] | **54** |

Rincian hitungan `main`: modul 1 = 500/6; modul 2 = (100+100+30+0+0)/5 = 230/5; modul 3 = (50+80+20+80+0+0+0+40+0+0+0+0)/12
= 270/12; sub-total 3.1 = 270/8; total = (500+230+270+80+0)/28 = 1080/28.

Rincian perkiraan `feat/event-f3` (bagian 3; belum diverifikasi baris per baris): 2.3, 3.1.1, 3.1.2, 3.1.3, 3.2.1, 3.2.2 = 100;
3.1.4 tetap 80; 3.1.8 tetap 40. Modul 2 = 300/5; modul 3 = 620/12; total = (500+300+620+80+0)/28 = 1500/28.

## 2. Detail per sub-fitur (`main` = `94c705d`)

### 1.1 Login username + password hash — 100% [ada]

1. **Yang sudah ada**
   1. `POST /api/login` (`backend/server.js` baris 74): bcrypt terhadap `passwordHash`, hash dummy untuk username tak dikenal, `lastLogin` diperbarui, mengembalikan JWT (`authService.js`).
   2. Seed user dari env (`prisma/seed.js`, `initDatabase`), dibuat dengan `mustChangePassword = true`.
   3. `LoginPage.jsx`, `api.js` (`setSession`).
   4. Tes: `authService.test.js`, `accessControl.test.js`, `seedUsers.test.js`.
2. **Belum / kekurangan**: tidak ada di lingkup 1.1.
3. **Risiko**: brute force (lihat 1.6); `JWT_SECRET` wajib di env deploy (FSD R-06).
4. **Langkah berikutnya**: tidak ada.

### 1.2 Hak akses per peran di server — 100% [ada]

1. **Yang sudah ada**: `middleware/auth.js` (`requireAuth`, `requireRole`), `services/roles.js`, `playerPrivacy.js` (`noHp` dibuang untuk non-admin), 404 JSON untuk `/api` tak dikenal (baris 483), route frontend sadar peran (`App.jsx`). Tes: `authMiddleware.test.js`, `accessControl.test.js` (558 tes), `playerPrivacy.test.js`.
2. **Belum / kekurangan**: CORS masih `origin: true` + `credentials: true` (`server.js` baris 42-48).
3. **Risiko**: FSD R-02 (CORS) tetap terbuka.
4. **Langkah berikutnya**: pemilik menentukan domain; api-dev membatasi origin; penguji menambah tes header CORS.

### 1.3 Admin kelola user — 100% [ada]

1. **Yang sudah ada**: `GET/POST /api/users`, `PATCH /api/users/:id`, `POST /api/users/:id/reset-password`; `userService.js`; `UserManagementPage.jsx` (`/users`). Tes: `userService.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada.
3. **Risiko**: keputusan terbuka: admin A boleh menonaktifkan pemain milik akun admin B (FSD 2.6 no. 3).
4. **Langkah berikutnya**: pemilik menjawab keputusan terbuka tersebut.

### 1.4 Pencabutan sesi — 100% [ada]

1. **Yang sudah ada**: `User.tokenVersion`, klaim `tv`; `POST /api/logout`, `POST /api/me/password`, reset password admin menaikkan `tokenVersion`. Tes: `authMiddleware.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: tidak ada.
3. **Risiko**: setelah deploy F2 semua user wajib login ulang sekali (checklist F2).
4. **Langkah berikutnya**: pemilik mengonfirmasi checklist deploy F2 (status: belum diketahui).

### 1.5 Wajib ganti password — 100% [ada]

1. **Yang sudah ada**: `User.mustChangePassword`; 403 `MUST_CHANGE_PASSWORD` di server; `ChangePasswordPage.jsx` (`/change-password`), `ChangePasswordForm.jsx`. Tes: `userServiceF2.test.js`, `accessControl.test.js`, `seedUsers.test.js`.
2. **Belum / kekurangan**: user lama di DB produksi tidak otomatis ditandai (FSD R-06).
3. **Risiko**: akun lama dengan password yang pernah tercatat di repo.
4. **Langkah berikutnya**: pemilik menjalankan checklist deploy F1 (reset/nonaktifkan akun lama).

### 1.6 Rate limit login — 0% [rencana]

1. **Yang sudah ada**: tidak ada.
2. **Belum**: pembatas percobaan login (FSD R-05), tes.
3. **Risiko**: brute force; naik karena jumlah akun member bertambah.
4. **Langkah berikutnya**: pemilik memutuskan; perencana menyusun tugas kecil; api-dev + penguji.

### 2.1 Registrasi member — 100% [ada]

1. **Yang sudah ada**: `GET/POST /api/players`, `GET/PUT/DELETE /api/players/:id`, `GET /api/players-stats`; `playerService.js` (validasi, update parsial, nonaktif ikut menonaktifkan akun); `PlayerManagementPage.jsx`. Tes: `partialUpdate.test.js` (`validatePlayerData`, `buildPlayerUpdateData`), `playerDeactivation.test.js`, `playerPrivacy.test.js`.
2. **Belum / kekurangan**: `search` memakai `contains` tanpa `mode: "insensitive"` (`playerService.js` baris 105-107), peka huruf besar/kecil di PostgreSQL.
3. **Risiko**: rendah.
4. **Langkah berikutnya**: api-dev menambah `mode: "insensitive"` + tes (tugas kecil, opsional).

### 2.2 Akun user per member — 100% [ada]

1. **Yang sudah ada**: `User.playerId` (migrasi `20261212120000_link_user_player`), `POST /api/players/:id/account`, `GET /api/me/profile`; `memberService.js`; `ProfilePage.jsx` (`/profile`). Tes: `memberService.test.js`, `userServiceF2.test.js`.
2. **Belum / kekurangan**: poin di profil (menunggu F4).
3. **Risiko**: migrasi F2 di produksi: status uji belum diketahui (checklist F2 belum dicentang di rencana).
4. **Langkah berikutnya**: pemilik mengonfirmasi uji migrasi F2.

### 2.3 Member join / batal event — 30% [rencana]

1. **Yang sudah ada**: model `EventParticipant`; `eventService.addParticipant` / `removeParticipant` hanya untuk admin.
2. **Belum**: endpoint daftar/batal diri sendiri, UI member, tes.
3. **Risiko**: tidak ada di `main`.
4. **Langkah berikutnya**: sudah selesai di `feat/event-f3` (bagian 3); pemilik menjalankan checklist deploy F3 lalu review dan merge PR.

### 2.4 Poin kehadiran + riwayat poin — 0% [rencana]

1. **Yang sudah ada**: tidak ada (tidak ada `nilaiPoin` di `main`, tidak ada tabel kehadiran/poin).
2. **Belum**: FR-50, FR-52, FR-53.
3. **Risiko**: bergantung pada `nilaiPoin` (F3) dan kehadiran (3.3).
4. **Langkah berikutnya**: perencana menyusun rencana F4 setelah F3 di-merge.

### 2.5 Leaderboard poin — 0% [rencana]

1. **Yang sudah ada**: tidak ada.
2. **Belum**: endpoint dan halaman leaderboard.
3. **Risiko**: bergantung pada 2.4.
4. **Langkah berikutnya**: bagian rencana F4 (perencana).

### 3.1.1 Data event — 50% [sebagian]

1. **Yang sudah ada**: `GET/POST /api/events`, `GET/PUT/DELETE /api/events/:id`; `eventService.validateEventData`; model `Event`; form di `EventManagementPage.jsx` (redesign: warna jersey, kiper, pot). Tes: `partialUpdate.test.js` (`validateEventData`, `buildEventUpdateData`).
2. **Belum / kekurangan**
   1. Nilai poin event belum ada (FR-31).
   2. Form mengirim `formasi: "4-4-2"` tetap (`EventManagementPage.jsx` baris 120 dan 171).
   3. `jumlahTim` diambil dari config generik (`config.jumlah_tim`, baris 119 dan 170), dan menyimpan event juga menimpa config global (`POST /api/config`).
3. **Risiko**: event dengan formasi lain tidak bisa dibuat dari UI; kuota (3.1.2) ikut salah.
4. **Langkah berikutnya**: diperbaiki di `feat/event-f3` (dropdown formasi, `nilaiPoin`, event disimpan sebelum config). Merge F3.

### 3.1.2 Kuota per posisi — 80% [sebagian] (CLAUDE.md: [ada])

1. **Yang sudah ada**: `formationService.parseFormation` dan `validateParticipants`; `Event.jumlahGk/Def/Mid/Fw`; `GET /api/config/formations`; panel "Kebutuhan" di kelola peserta menampilkan jumlah peserta / kuota per posisi (`EventManagementPage.jsx` baris 645-649). Tes: `formationService.test.js` (5 tes).
2. **Belum / kekurangan**: `validateParticipants` tidak dipanggil di mana pun; `addParticipant` tidak mengecek kuota.
3. **Risiko**: peserta melebihi kuota lalu tidak mendapat tim saat drawing (lihat 3.1.4).
4. **Langkah berikutnya**: F3 menegakkan kuota lewat `registrationService.hitungKuota`; reviewer memutuskan `validateParticipants` dihapus atau dipakai.

### 3.1.3 Member daftar pilih posisi — 20% [rencana]

1. **Yang sudah ada**: `EventParticipant.posisiUntukEvent`; admin menambah peserta dengan posisi.
2. **Belum**: pendaftaran oleh member, cek kuota, penolakan posisi penuh, tes.
3. **Risiko**: race condition posisi terakhir (F3 memakai `SELECT ... FOR UPDATE`; teruji hanya dengan mock).
4. **Langkah berikutnya**: selesai di `feat/event-f3`; pemilik uji penguncian di Neon dev (checklist F3 no. 4).

### 3.1.4 Drawing tim — 80% [sebagian] (CLAUDE.md: [ada])

1. **Yang sudah ada**: `POST /api/events/:id/randomize`, `POST /api/events/:id/save-teams`, `GET /api/events/:id/teams`, `GET /api/config/colors`; `randomizerService.js`; tombol acak di `EventManagementPage.jsx` (baris 488-497). Tes: `randomizerService.test.js` (4), `randomizerErrors.test.js` (2).
2. **Belum / kekurangan**
   1. `save-teams` tidak dipanggil frontend; hasil drawing tidak tersimpan dari UI.
   2. `ResultsPage.jsx` membaca format generik (`team.players["#CLR"]`, `team.players["#GK"]`, baris 110 dan 129), sedangkan drawing per event mengirim `teamColor` dan `players.GK/DEF/MID/FW`; `fromEvent: true` di state tidak dibaca. Akibat dari pembacaan kode: warna jatuh ke `"grey"` dan daftar pemain per posisi kosong.
   3. "Acak ulang" di `/results` memanggil `/api/randomize` generik (baris 36).
   4. `distributeByPot` tidak menempatkan pemain bila tim tujuannya penuh (`randomizerService.js` baris 124); pemain itu tidak masuk tim mana pun dan tidak dilaporkan.
3. **Risiko**: admin mengira hasil drawing tersimpan; status event tidak pernah `completed` dari UI.
4. **Langkah berikutnya**: F3 menundanya ke F5. Usulan tugas kecil lebih awal: web-dev (ResultsPage format event + tombol Simpan ke `save-teams`), api-dev (penanganan pemain berlebih), penguji (tes `randomizeEvent` + `saveTeamAssignments`).

### 3.1.5 Jumlah pertandingan dan jadwal — 0% [rencana]

1. **Yang sudah ada**: tidak ada.
2. **Belum**: model, endpoint, UI, tes (FR-28).
3. **Risiko**: bergantung pada 3.1.4 (tim harus tersimpan).
4. **Langkah berikutnya**: perencana menyusun rencana F5.

### 3.1.6 Statistik pertandingan — 0% [rencana]

1. **Yang sudah ada**: tidak ada.
2. **Belum**: model statistik, endpoint, UI input, tes (FR-29).
3. **Risiko**: bergantung pada 3.1.5.
4. **Langkah berikutnya**: rencana F5 (perencana).

### 3.1.7 Link dokumentasi event — 0% [rencana]

1. **Yang sudah ada**: hanya `notes` bebas.
2. **Belum**: field link, validasi URL, UI (FR-30).
3. **Risiko**: rendah.
4. **Langkah berikutnya**: rencana F5; bisa tugas kecil api-dev + web-dev.

### 3.1.8 Riwayat event — 40% [sebagian]

1. **Yang sudah ada**: `GET /api/events` (filter `status`, paginasi), `GET /api/events/:id`; daftar event di `EventManagementPage.jsx`; riwayat event milik member di `/profile`.
2. **Belum / kekurangan**: pencarian event, jadwal, skor, statistik; hasil drawing kosong karena 3.1.4 tidak menyimpan; tidak ada tes `getEvents` / `getEventById`.
3. **Risiko**: CLAUDE.md menyebut "hasil drawing tersimpan", kenyataannya tidak dari UI.
4. **Langkah berikutnya**: rencana F5 (perencana); web-dev halaman detail riwayat.

### 3.2.1 s.d. 3.2.3 Event non-football — 0% [rencana]

1. **Yang sudah ada**: tidak ada di `main`.
2. **Belum**: `jenis`, `jenisKegiatan`, `kuota`, nilai poin, pendaftaran, link dokumentasi.
3. **Risiko**: migrasi F3 membuat kolom football nullable; kode lama harus aman terhadap `null`.
4. **Langkah berikutnya**: 3.2.1 dan 3.2.2 selesai di `feat/event-f3`; 3.2.3 di F5 bersama 3.1.7.

### 3.3 Kehadiran + poin otomatis — 0% [rencana]

1. **Yang sudah ada**: tidak ada.
2. **Belum**: tandai hadir, poin satu kali per member per event (FR-51, FR-52).
3. **Risiko**: poin ganda tanpa constraint unik.
4. **Langkah berikutnya**: rencana F4 (perencana), lalu api-dev, web-dev, penguji.

### 4 Pengacakan tim generik — 80% [ada]

1. **Yang sudah ada**: `GET/POST /api/config`, `POST /api/randomize`; `backend/randomizer.js`; model `Config`; `ConfigPage.jsx` (`/`), `ResultsPage.jsx` (`/results`).
2. **Belum / kekurangan**
   1. Tidak ada tes untuk `randomizer.js`.
   2. Pemain melebihi jumlah tim di satu pot/posisi diabaikan.
   3. `backend/config.json` di `main` (commit) masih memuat nama pemain; di working copy sudah diganti data dummy (struktur sama, belum di-commit). `config.json` di root (CLI Go, dilacak git, commit terakhir `b16ae60`) belum diperiksa ulang; `backend/team_drawer.db` dilacak git, isinya belum diperiksa.
3. **Risiko**: pagar pengaman #3 (data dummy) belum terpenuhi di repo; nama lama tetap ada di riwayat git.
4. **Langkah berikutnya**: pemilik commit `backend/config.json` lewat branch + PR; penguji menambah tes `randomizer.js` dengan data dummy; pemilik memutuskan root `config.json` dan `backend/team_drawer.db`.

### 5.1 s.d. 5.4 Pre-order merchandise — 0% [rencana]

1. **Yang sudah ada**: tidak ada model, endpoint, halaman, atau tes.
2. **Belum**: katalog (FR-70), pemesanan (FR-71), status pesanan (FR-72), rekap vendor (FR-73).
3. **Risiko**: upload foto barang butuh penyimpanan file (BRD 4.2 hanya mengecualikan file dokumentasi event; perlu keputusan).
4. **Langkah berikutnya**: perencana menyusun rencana F6 setelah F3-F5.

## 3. Pekerjaan di branch yang belum di-merge (diperiksa 2026-12-13, baca saja)

### 3.1 Status semua branch

| Branch | Commit ujung | Commit di atas `main` | Status |
| --- | --- | --- | --- |
| `feat/event-f3` (lokal = `origin/feat/event-f3`) | `6745d7e` (2026-12-13) | 8 | **Belum di-merge**; rincian 3.2 |
| `feat/auth-f1` | `5e4c204` | 0 | Sudah di `main` (PR #1, #2) |
| `feat/member-f2` (lokal `e27b566`, origin `6692a04`) | | 0 | Sudah di `main` (PR #4, #5) |
| `feat/event-form-redesign` | `724285d` | 0 | Sudah di `main` (PR #3) |
| `fix/rebuild-frontend-bundle` | `9c61eeb` | 0 | Sudah di `main` (PR #6) |
| `team-drawer/main` (remote lain) | `05345b2` | 0 | Tertinggal 31 commit dari `main`; remote lama (lihat LOG 2026-12-12 soal repo Vercel) |

### 3.2 `feat/event-f3` (F3: pendaftaran event, kuota, non-football, nilai poin)

| Atribut | Nilai |
| --- | --- |
| Commit | `b642b64` (rencana), `5d86634` (skema + service), `a0814d2` (tes akses), `5d463c2` (UI), `58a4b5f` (merge `origin/main`), `a163ffd` (perbaikan review), `01f49fc` (perbaikan frontend + CLAUDE.md), `6745d7e` (dokumen) |
| Perubahan | 34 file, +4783 / -508 baris (`git diff --stat main...feat/event-f3`) |
| Migrasi | `20261213090000_event_registration` (Event: `jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`; kolom football nullable; status `draft`/`open`/`closed`/`completed`) |
| Endpoint baru | `GET /api/events/:id/quota`, `POST /api/events/:id/registration`, `DELETE /api/events/:id/registration` |
| Service / tes baru | `registrationService.js` (`hitungKuota`, `lockEvent`, `SELECT ... FOR UPDATE`); `registrationService.test.js`, `eventServiceF3.test.js` |
| Rencana | `docs/rencana/2026-12-12-pendaftaran-event.md` di branch: disetujui 2026-12-12; T1-T8 tercentang |
| Hasil tes (menurut LOG branch) | 16 file / 1018 tes lulus (diverifikasi dokumentator di branch, 2026-12-13); lint/build `01f49fc`: belum diketahui |
| Sisa | Checklist deploy F3 (cek `directUrl`/host pooler Neon, snapshot, uji migrasi, uji penguncian, uji manual), pertanyaan terbuka (a)-(d), PR ke `main` |

Sub-fitur yang tercakup (perkiraan, dari diff dan dokumen branch):

| Peta fitur | FR | Perkiraan di branch | Catatan |
| --- | --- | --- | --- |
| 2.3 | FR-24, FR-41 | 100 | Daftar/batal diri sendiri, batal juga dari Profil Saya |
| 3.1.1 | FR-20, FR-31 | 100 | Dropdown formasi (`DEFAULT_FORMASI = "4-4-2"` hanya nilai awal), `nilaiPoin` disimpan; pemberian poin di F4 |
| 3.1.2 | FR-22 | 100 | Kuota ditegakkan lewat `hitungKuota`; `validateParticipants` tetap tidak dipakai |
| 3.1.3 | FR-23, FR-24 | 100 | Posisi penuh 409 |
| 3.1.4 | FR-26, FR-61 | 80 (tetap) | `save-teams` dalam transaksi + lock, non-football ditolak 400; masalah UI dan pemain berlebih tetap |
| 3.2.1, 3.2.2 | FR-40, FR-41 | 100 | `jenis = non_football`, `kuota` opsional, tidak bisa diacak |

## 4. Verifikasi ulang temuan lama (2026-12-13)

| No | Temuan lama | `main` (`94c705d`) | `feat/event-f3` (`6745d7e`) | Bukti |
| --- | --- | --- | --- | --- |
| 1 | `POST /api/events/:id/save-teams` tidak dipanggil frontend | **Masih berlaku** | **Masih berlaku** | Tidak ada `save-teams` di `frontend/src` (grep) |
| 2 | `ResultsPage.jsx` membaca format generik `#CLR` | **Masih berlaku** | **Masih berlaku** | `ResultsPage.jsx` baris 110, 129 (sama di kedua branch) |
| 3 | `formationService.validateParticipants` tidak dipakai | **Masih berlaku** | **Masih berlaku** (diganti `hitungKuota`) | Hanya definisi di `formationService.js` |
| 4 | Formasi hardcode `"4-4-2"` di form event | **Masih berlaku** | Teratasi (dropdown; `"4-4-2"` hanya default) | `EventManagementPage.jsx` baris 120, 171 di `main` |
| 5 | Pemain bisa tidak dapat tim saat acak per event | **Masih berlaku** | **Masih berlaku** | `randomizerService.js` baris 124 (`main`), 152 (F3) |
| 6 | CORS `origin: true` | **Masih berlaku** | **Masih berlaku** | `server.js` baris 42-48 (`main`), 45 (F3) |
| 7 | `updateParticipant` / `removeParticipant` tidak cek `eventId` (FSD 3.7 no. 5) | **Masih berlaku** | Teratasi menurut dokumen F3 | `eventService.js` `where: { id }` saja di `main` |
| 8 | Pencarian pemain peka huruf besar/kecil | **Masih berlaku** | belum diketahui | `playerService.js` baris 105-107 |
| 9 | UI tidak menampilkan kuota | Tidak berlaku lagi | Tidak berlaku | Panel "Kebutuhan" di `EventManagementPage.jsx` baris 645-649 |
| 10 | Tidak ada tes login / `validatePlayerData` / `validateEventData` | Tidak berlaku lagi | Tidak berlaku | `authService.test.js`, `partialUpdate.test.js` |

## 5. Perlu keputusan pemilik

| No | Pertanyaan | Kondisi | Usulan |
| --- | --- | --- | --- |
| 1 | Turunkan Peta fitur 3.1.2 dan 3.1.4 di CLAUDE.md dari [ada] ke [sebagian]? | 3.1.2: kuota tidak ditegakkan di `main`. 3.1.4: hasil drawing tidak tersimpan dari UI dan tampilan hasil per event salah format, di semua branch | Ubah ke [sebagian] dengan catatan; 3.1.2 bisa kembali [ada] setelah F3 di-merge |
| 2 | Tampilan dan penyimpanan hasil drawing per event | F3 menundanya ke F5 | Tugas kecil lebih awal karena memengaruhi fitur inti |
| 3 | Data pribadi di repo | `backend/config.json` dummy belum di-commit; root `config.json` dan `backend/team_drawer.db` dilacak git, isi belum diperiksa; nama lama ada di riwayat git | Pemilik memutuskan; menulis ulang riwayat git dilarang pagar pengaman #4 tanpa keputusan eksplisit |
| 4 | Rate limit login dan domain CORS | Keduanya terbuka | Pemilik memutuskan, lalu tugas kecil api-dev |
| 5 | Checklist deploy F1/F2 | Belum dicentang di rencana; status di produksi belum diketahui | Pemilik mengonfirmasi |
| 6 | Merge F3 | Checklist deploy F3 dan pertanyaan (a)-(d) di rencana F3 belum selesai | Pemilik menjalankan checklist, review, dan merge |

## 6. Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Dokumen dibuat ulang dari kode `main` = `94c705d` setelah sinkronisasi ke `origin/main`; 28 sub-fitur (Peta fitur 1.4-1.6 baru); bagian branch belum di-merge (`feat/event-f3`) dan verifikasi ulang temuan lama. Versi lama (dari `05345b2`) tersimpan di cadangan pemilik dan `stash@{0}` | dokumentator |
