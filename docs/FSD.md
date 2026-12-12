# Functional Specification Document (FSD) — Team Drawer (Six A.M. Fun Football)

| Atribut | Nilai |
| --- | --- |
| Versi | 0.3 |
| Tanggal | 2026-12-12 |
| Acuan | [BRD.md](BRD.md) |
| Sumber kode | `backend/server.js`, `backend/services/`, `backend/randomizer.js`, `backend/prisma/schema.prisma`, `frontend/src/*Page.jsx` (v0.1: branch `main`, termasuk perubahan belum di-commit per 2026-12-12; v0.2: branch `feat/auth-f1` s.d. commit `1e37d45`, ditambah `backend/middleware/auth.js`, `frontend/src/api.js`) |

Status: **[ada]** sudah berjalan, **[sebagian]** ada tapi belum lengkap, **[rencana]** belum dibuat.

## 0. Gambaran teknis

| Lapisan | Teknologi | Catatan |
| --- | --- | --- |
| Backend | Express 5 + Prisma 5 (PostgreSQL/Neon) | Entry `backend/server.js`, port 3001; juga menyajikan build frontend dari `backend/public/` |
| Frontend | React 18 + Vite + react-router | Base URL API: `VITE_API_URL` atau `/api` |
| Tes | Vitest + supertest (`backend/tests/`) | v0.2: 395 tes lulus, termasuk `accessControl.test.js` (tabel semua route), `authService`, `authMiddleware`, `userService`, `playerPrivacy`, `errors`, `partialUpdate`, `randomizerErrors`, `formationService`, `randomizerService` |
| Auth | JWT HS256 7 hari (`jsonwebtoken`), header `Authorization: Bearer <token>` | Secret dari env `JWT_SECRET`, tanpa default; lihat `keputusan/2026-12-12-metode-autentikasi.md` |

Format respons umum: sukses `{ data: ... }` (kecuali disebut lain), gagal `{ error: "<pesan>" }` dengan
status 400 (validasi), 401 (tanpa token / token tidak valid / user nonaktif), 403 (peran tidak cukup),
404 (tidak ditemukan), 409 (konflik, mis. username sudah dipakai), atau 500 (server).
Sejak v0.2 pesan 500 bersifat generik (`"Server error."`); detail galat hanya dicatat di log server
(`backend/services/errors.js`, `toHttpError`).

### Level akses endpoint (sejak v0.2)

| Akses | Arti | Middleware |
| --- | --- | --- |
| publik | tanpa token | tidak ada |
| member | semua user aktif yang login (admin juga); di DB role `user` = member | `requireAuth` |
| admin | hanya role `admin` | `requireAuth` + `requireRole("admin")` |

`requireAuth` memverifikasi token lalu membaca ulang `role` dan `isActive` dari DB pada setiap request,
sehingga perubahan peran dan penonaktifan langsung berlaku. Untuk non-admin, field `noHp` pemain dibuang dari
semua respons (`backend/services/playerPrivacy.js`, `forViewer`). Rujukan:
`keputusan/2026-12-12-hak-akses-member.md`, `keputusan/2026-12-12-pemetaan-peran.md`.

### Risiko dan catatan keamanan (berlaku untuk semua modul)

| No | Risiko | Dampak | Mitigasi yang direncanakan / status |
| --- | --- | --- | --- |
| R-01 | **Endpoint API belum punya autentikasi server-side.** Login hanya mengembalikan `{ success, user }`; tidak ada token/sesi. Frontend hanya menyimpan `sessionStorage.authenticated = "true"`. | Siapa pun yang tahu URL dapat membaca/mengubah/menghapus member, event, dan config lewat API. | FR-03 (hak akses per peran di server). Jangan anggap endpoint aman. **Teratasi 2026-12-12 di branch `feat/auth-f1`** (JWT + `requireAuth`/`requireRole` di semua route, dites `accessControl.test.js`); berlaku di produksi setelah merge dan deploy. |
| R-02 | CORS `origin: true` (semua origin diizinkan, dengan credentials). | Memperbesar dampak R-01. | Batasi origin saat FR-03 dikerjakan. **Tetap terbuka** per 2026-12-12: menunggu keputusan domain dari pemilik. |
| R-03 | Data pemain dan config tersimpan di DB tanpa kontrol akses; `backend/config.json` di repo berisi daftar nama pemain. | Kebocoran data pribadi. | Ganti dengan data dummy / pindahkan ke DB; perlu keputusan pemilik. Sebagian teratasi 2026-12-12: kontrol akses ada, `noHp` disembunyikan dari non-admin; isi `config.json` belum diputuskan. |
| R-04 | Token tidak dicabut saat reset password; token lama berlaku sampai kedaluwarsa (7 hari). | Akun yang dicuri tetap bisa dipakai sampai token habis, kecuali user dinonaktifkan. | Ditunda: butuh `tokenVersion` + migrasi skema. Update 2026-12-12: direncanakan di F2 (`keputusan/2026-12-12-pencabutan-token.md`); selesai setelah F2 di-merge. |
| R-05 | Belum ada rate limit pada `POST /api/login`. | Tebak password (brute force). | Ditunda: butuh `express-rate-limit`, menunggu keputusan pemilik. Update 2026-12-12: risiko naik karena F2 menambah akun member. |
| R-06 | Akun yang mungkin masih memakai password lama yang pernah tercatat di repo; field `users` lama mungkin masih ada di baris config `main` di DB. | Akses tidak sah. | Checklist deploy di `rencana/2026-12-12-autentikasi-server.md` (reset/nonaktifkan akun, simpan Configuration sekali). |

## 1. Modul User & login

### 1.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-01 | Login dengan username dan password; password dicek dengan bcrypt terhadap `passwordHash`; user nonaktif ditolak; `lastLogin` diperbarui saat berhasil. | BR-01 | [ada] |
| FR-02 | Seed user awal saat tabel `users` kosong; password hanya dari env `SEED_ADMIN_PASSWORD` / `SEED_USER_PASSWORD` (dilewati bila tidak di-set). | BR-01 | [ada] |
| FR-03 | Autentikasi server-side (JWT) dan otorisasi per peran pada setiap endpoint; `GET /api/me` mengembalikan user dari DB. | BR-02 | [ada] (branch `feat/auth-f1`) |
| FR-04 | Admin melihat daftar user, menambah user, mengubah peran, menonaktifkan/mengaktifkan, dan me-reset password user. Admin tidak bisa menonaktifkan diri sendiri atau melepas peran admin sendiri. | BR-03 | [ada] (branch `feat/auth-f1`) |
| FR-05 | Logout menghapus sesi. Sejak v0.2 menghapus token dan user di `sessionStorage`; frontend logout otomatis bila API membalas 401. Token JWT tidak dicabut di server (stateless, lihat R-04). | BR-01 | [sebagian] |

### 1.2 Alur pengguna (v0.1, sebelum F1; disimpan sebagai riwayat)

1. Pengguna membuka `/login`, mengisi username dan password.
2. Frontend memanggil `POST /api/login`.
3. Bila `success: true`, frontend menyimpan `sessionStorage.authenticated = "true"` dan pindah ke `/`.
4. Semua route lain dibungkus `ProtectedRoute` yang hanya mengecek `sessionStorage` (tidak ada pembedaan peran).

### 1.2a Alur pengguna (v0.2, sejak F1)

1. Pengguna membuka `/login`, mengisi username dan password; frontend memanggil `POST /api/login`.
2. Server: cek `JWT_SECRET` (bila kosong -> 500), cari user, bandingkan bcrypt. Untuk username tidak dikenal
   atau user nonaktif, server tetap menjalankan bcrypt terhadap hash dummy agar waktu respons tidak membocorkan
   username yang ada. Bila cocok: perbarui `lastLogin`, kembalikan `{ success: true, user, token }`.
3. Frontend (`api.js`, `setSession`) menyimpan `authToken` dan `authUser` di `sessionStorage`, lalu pindah ke
   halaman awal per peran: admin ke `/`, member ke `/events`.
4. Setiap panggilan API lewat `apiFetch`/`apiJson` memasang `Authorization: Bearer <token>`; token hanya dikirim
   ke `API_URL` (URL absolut lain ditolak).
5. Saat aplikasi dimuat, frontend memanggil `GET /api/me` untuk memvalidasi token dan memperbarui data user.
6. Bila API membalas 401, sesi dihapus, event `auth:logout` dikirim, dan pengguna diarahkan ke `/login`.
   Respons 403 ditampilkan sebagai pesan "Anda tidak punya izin untuk melakukan aksi ini." (bila server tidak memberi pesan).
7. `ProtectedRoute` mengecek user + token; route `adminOnly` (`/` dan `/users`) mengarahkan member ke `/events`.
8. Logout: `clearSession()` menghapus `authToken`, `authUser`, dan flag lama `authenticated`.

### 1.2b Alur kelola user (admin)

1. Admin membuka `/users` (menu "Kelola User", hanya tampil untuk admin).
2. Daftar user dimuat dari `GET /api/users` (tanpa `passwordHash`).
3. Tambah user: isi username, password, peran (Admin / Member) -> `POST /api/users`.
4. Ubah peran atau aktif/nonaktif -> `PATCH /api/users/:id`.
5. Reset password: isi password baru -> `POST /api/users/:id/reset-password`.

### 1.2c Aturan validasi user (`userService`)

1. `username` wajib, di-trim, panjang 3-32 karakter, hanya `[A-Za-z0-9._-]`; unik (409 bila sudah dipakai).
2. `password` minimal 8 karakter dan maksimal 72 byte UTF-8 (batas bcrypt).
3. `role` harus `admin` atau `user` (member); default `user`.
4. `PATCH` minimal berisi `isActive` (boolean) dan/atau `role`; selain itu 400.
5. Admin tidak boleh menonaktifkan akun sendiri atau mengubah perannya sendiri menjadi non-admin.
6. `:id` harus bilangan bulat positif; user tidak ada -> 404.
7. Password di-hash bcrypt cost 10; `passwordHash` tidak pernah dikirim ke klien.

### 1.3 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/login` | publik | `{ username, password }` | `{ success: true, user: { id, username, role }, token }` atau `{ success: false }`; 500 `{ success: false, error: "Server error." }` (termasuk bila `JWT_SECRET` kosong) | [ada] (v0.2: ditambah `token`) |
| GET | `/api/me` | member | header `Authorization` | `{ user: { id, username, role } }` (dari DB) | [ada] (baru v0.2) |
| GET | `/api/users` | admin | | `{ data: [{ id, username, role, isActive, createdAt, lastLogin }] }` urut username | [ada] (baru v0.2) |
| POST | `/api/users` | admin | `{ username, password, role? }` | 201 `{ data: User publik }`; 409 bila username dipakai | [ada] (baru v0.2) |
| PATCH | `/api/users/:id` | admin | `{ isActive?, role? }` | `{ data: User publik }` | [ada] (baru v0.2) |
| POST | `/api/users/:id/reset-password` | admin | `{ password }` | `{ success: true }` | [ada] (baru v0.2) |

Respons galat auth: 401 `{ error: "Authentication required." }`, `"Invalid or expired token."`, atau
`"User is not active or no longer exists."`; 403 `{ error: "You do not have permission to perform this action." }`;
500 `{ error: "Server auth is not configured." }` bila `JWT_SECRET` kosong.

### 1.4 Model data: `User` (tabel `users`)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| id | Int, PK autoincrement | |
| username | String, unique | |
| passwordHash | String (`password_hash`) | bcrypt, cost 10 |
| role | String, default `"user"` | `admin` atau `user` (= member, `services/roles.js`) |
| isActive | Boolean, default true | |
| createdAt | DateTime | |
| lastLogin | DateTime? | |

### 1.5 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `LoginPage.jsx` | `/login` | Form login, pesan "Username atau password salah!"; menyimpan token lewat `setSession` |
| `App.jsx` | semua | `ProtectedRoute` sadar peran (`/` dan `/users` admin-only), validasi sesi via `/api/me`, navigasi per peran (menu Configuration dan Kelola User hanya untuk admin, label "(Admin)"/"(Member)"), tombol Logout |
| `UserManagementPage.jsx` | `/users` | Daftar user, tambah user, ubah peran, aktif/nonaktif, reset password (admin) |
| `api.js` (modul, bukan halaman) | - | `apiFetch`/`apiJson` (Bearer, logout saat 401, token hanya ke `API_URL`), `useCurrentUser`, `useIsAdmin` |

### 1.6 Catatan

1. Peran di kode bernama `user`, sedangkan BRD/CLAUDE.md memakai istilah `member`. Belum ada relasi `User` ke `Player`.
   - Update 2026-12-12: diputuskan role DB tetap `user` dan dipetakan sebagai member di `backend/services/roles.js` (`keputusan/2026-12-12-pemetaan-peran.md`). Relasi `User`-`Player` direncanakan di fase F2.
   - Update 2026-12-12: rencana F2 disetujui (`rencana/2026-12-12-akun-member.md`): `User.playerId` (`Int?` `@unique`, FK ke `players`, `ON DELETE SET NULL`), `mustChangePassword`, `tokenVersion`; migrasi `20261212120000_link_user_player`. Model data 1.4 diperbarui setelah T1 selesai.
2. Tidak ada perubahan skema di F1 (`User` tetap seperti tabel 1.4).

## 2. Modul Member

### 2.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-10 | Admin melihat daftar pemain dengan filter `posisi`, `isActive`, `skillPot`, `search` (nama). Urutan: skillPot, posisiDefault, nama. | BR-04 | [ada] |
| FR-11 | Admin menambah dan mengubah pemain: `nama`, `noHp`, `tglBergabung`, `posisiDefault`, `skillPot`, `isActive`. | BR-04 | [ada] |
| FR-12 | Hapus pemain bersifat soft delete (`isActive = false`). | BR-04 | [ada] |
| FR-13 | Statistik pemain aktif: total, jumlah per posisi, jumlah per pot. | BR-04 | [ada] |
| FR-14 | Data pemain terhubung ke akun user (satu member satu akun) dengan tampilan khusus member (profil, poin). | BR-05 | [rencana] (F2, `rencana/2026-12-12-akun-member.md`, disetujui 2026-12-12; poin menyusul di F4) |
| FR-15 | Member melihat profil sendiri. | BR-05 | [rencana] (F2, `rencana/2026-12-12-akun-member.md`, disetujui 2026-12-12: data diri termasuk `noHp` sendiri + riwayat event, hanya baca) |
| FR-16 | Member (non-admin) dapat melihat daftar/detail pemain dan statistik tanpa `noHp`; tambah/ubah/hapus hanya admin (tombol aksi disembunyikan di UI untuk member). | BR-02, BR-04 | [ada] (branch `feat/auth-f1`) |

### 2.2 Aturan validasi (`playerService.validatePlayerData`)

1. `nama` wajib (bila dikirim) dan tidak boleh kosong setelah trim.
2. `posisiDefault` harus salah satu `GK`, `DEF`, `MID`, `FW`.
3. `skillPot` 1 sampai 5; default 1.
4. `noHp` opsional, unik; format regex `^(08|\+62)\d{8,12}$` (contoh dummy: `081234567890`).
5. Pesan galat digabung dengan koma dan dikembalikan sebagai 400.

### 2.3 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/players` | member | query: `posisi`, `isActive`, `skillPot`, `search` | `{ data: Player[] }` | [ada] |
| GET | `/api/players/:id` | member | | `{ data: Player }`; 404 bila tidak ada | [ada] |
| POST | `/api/players` | admin | `{ nama, noHp?, tglBergabung, posisiDefault, skillPot?, isActive? }` | 201 `{ data: Player }` | [ada] |
| PUT | `/api/players/:id` | admin | field yang sama (parsial) | `{ data: Player }` | [ada] |
| DELETE | `/api/players/:id` | admin | | `{ success: true }` (soft delete) | [ada] |
| GET | `/api/players-stats` | member | | `{ data: { total, byPosition, byPot } }` | [ada] |

### 2.4 Model data: `Player` (tabel `players`)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| id | Int, PK | |
| nama | String | |
| noHp | String?, unique (`no_hp`) | |
| tglBergabung | DateTime (`tgl_bergabung`) | |
| posisiDefault | String (`posisi_default`) | GK / DEF / MID / FW |
| skillPot | Int, default 1 (`skill_pot`) | 1-5 |
| isActive | Boolean, default true | |
| createdAt, updatedAt | DateTime | |
| Relasi | `participants` (EventParticipant[]), `assignments` (TeamAssignment[]) | |

### 2.5 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `PlayerManagementPage.jsx` | `/players` | Daftar, filter, statistik, form tambah/ubah, nonaktifkan pemain (aksi ubah hanya untuk admin sejak v0.2) |

### 2.6 Catatan

1. `search` memakai `contains` Prisma tanpa `mode: "insensitive"`; di PostgreSQL pencarian peka huruf besar/kecil.
2. Sejak v0.2 `PUT /api/players/:id` bersifat parsial sungguhan: field yang tidak dikirim (mis. `noHp`) tidak lagi terhapus (temuan review, dites `partialUpdate.test.js`).

## 3. Modul Event fun football

### 3.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-20 | Admin membuat, mengubah, menghapus event: `judul`, `tglEvent`, `jumlahTim`, `formasi`, `notes`. Status awal `draft`. | BR-09 | [sebagian] (nilai poin belum ada) |
| FR-21 | Formasi `DEF-MID-FW` di-parse menjadi `jumlahGk` (selalu 1), `jumlahDef`, `jumlahMid`, `jumlahFw`. | BR-10 | [ada] |
| FR-22 | Validasi kecukupan peserta per posisi terhadap formasi x jumlah tim (`formationService.validateParticipants`). | BR-10 | [sebagian] (fungsi ada dan dites, belum dipanggil endpoint mana pun) |
| FR-23 | Admin menambah, mengubah posisi, dan menghapus peserta event (satu pemain satu kali per event). Posisi default = `posisiDefault` pemain. | BR-06, BR-11 | [sebagian] (oleh admin, tanpa cek kuota) |
| FR-24 | Member mendaftar sendiri dengan memilih posisi; ditolak bila kuota posisi penuh; member dapat membatalkan. | BR-06, BR-11 | [rencana] |
| FR-25 | Drawing tim per event dari peserta (lihat Modul 6, FR-61). | BR-12 | [ada] |
| FR-26 | Simpan hasil drawing ke `TeamAssignment` dan ubah status event menjadi `completed`. | BR-12, BR-16 | [sebagian] (endpoint ada, belum dipanggil frontend) |
| FR-27 | Daftar event dengan filter `status` dan paginasi (`limit` default 20, `offset`), urut `tglEvent` desc; detail event berisi peserta dan tim. | BR-16 | [sebagian] (belum ada pencarian, jadwal, skor, statistik) |
| FR-28 | Jumlah pertandingan dan jadwal (Tim A vs Tim B). | BR-13 | [rencana] |
| FR-29 | Input statistik: skor, pencetak gol, assist, kartu kuning, kartu merah, MOTM. | BR-14 | [rencana] |
| FR-30 | Simpan link dokumentasi event (foto/video). | BR-15 | [rencana] |
| FR-31 | Nilai poin per event. | BR-09, BR-07 | [rencana] |

### 3.2 Alur pengguna (saat ini)

1. Admin membuka `/events`, melihat daftar event (judul, tanggal, jumlah peserta).
2. "Buat Event" membuka `EventFormPage`: isian `judul` (wajib), `tglEvent`, `notes`, ditambah editor config
   (jumlah tim, warna, GK, pot) yang sama dengan halaman Configuration.
3. "Simpan" menyimpan config (`POST /api/config`) lalu event (`POST`/`PUT /api/events`) dengan
   `formasi` tetap `"4-4-2"` dan `jumlahTim = config.jumlah_tim`.
4. "Simpan & Acak" melakukan langkah 3 lalu memanggil pengacakan generik `POST /api/randomize`
   (berbasis config, bukan peserta event) dan membuka `/results`.
5. Dari daftar, admin dapat membuka peserta event, menambah/menghapus peserta, dan menekan tombol acak
   yang memanggil `POST /api/events/:id/randomize` lalu membuka `/results`.

### 3.3 Aturan validasi (`eventService.validateEventData`)

1. `judul` wajib bila dikirim, maksimal 200 karakter.
2. `jumlahTim` 2 sampai 10.
3. `formasi` harus 3 bagian angka non-negatif dipisah `-` (contoh `4-4-2`).
4. Tambah peserta: pemain harus ada; pasangan (`eventId`, `playerId`) unik.

### 3.4 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/events` | member | query: `status`, `limit`, `offset` | `{ events: Event[] (+_count.participants, _count.assignments), pagination: { total, limit, offset } }` (tanpa pembungkus `data`) | [ada] |
| GET | `/api/events/:id` | member | | `{ data: Event + participants[].player + assignments[].player + teams? }` | [ada] |
| POST | `/api/events` | admin | `{ judul, tglEvent, jumlahTim, formasi, notes? }` | 201 `{ data: Event }` | [ada] |
| PUT | `/api/events/:id` | admin | field parsial yang sama | `{ data: Event }` | [ada] |
| DELETE | `/api/events/:id` | admin | | `{ success: true }` (cascade peserta dan assignment) | [ada] |
| GET | `/api/events/:id/participants` | member | | `{ data: EventParticipant[] (+player) }` | [ada] |
| POST | `/api/events/:id/participants` | admin | `{ playerId, posisiUntukEvent? }` | 201 `{ data: EventParticipant }` | [ada] |
| PUT | `/api/events/:eventId/participants/:participantId` | admin | `{ posisiUntukEvent }` | `{ data: EventParticipant }` | [ada] |
| DELETE | `/api/events/:eventId/participants/:participantId` | admin | | `{ success: true }` | [ada] |
| POST | `/api/events/:id/randomize` | admin | | `{ data: { teams } }` | [ada] |
| POST | `/api/events/:id/save-teams` | admin | `{ teams }` | `{ data: assignments[], success: true }` | [ada] |
| GET | `/api/events/:id/teams` | member | | `{ data: teams[] }` (`[{ teamNumber, teamColor, players: { GK, DEF, MID, FW: [{ id, nama, skillPot }] } }]`) | [ada] |
| GET | `/api/config/formations` | publik | | `{ data: [{ value, label, total }] }` (9 formasi, termasuk `2-3-1` dan `2-2-1`) | [ada] |
| GET | `/api/config/colors` | publik | | `{ data: TeamColor[] }` aktif, urut `displayOrder` | [ada] |
| GET | `/api/config/positions` | publik | | `{ data: [{ value: GK/DEF/MID/FW, label }] }` | [ada] |

### 3.5 Model data

**`Event` (tabel `events`)**

| Field | Tipe | Keterangan |
| --- | --- | --- |
| id | Int, PK | |
| judul | String | Nama event |
| tglEvent | DateTime (`tgl_event`) | |
| jumlahTim | Int (`jumlah_tim`) | |
| formasi | String | contoh `4-4-2` |
| jumlahGk, jumlahDef, jumlahMid, jumlahFw | Int | Turunan formasi (per tim) |
| status | String, default `draft` | `draft`, `completed` |
| notes | String? | |
| createdAt, updatedAt | DateTime | |

**`EventParticipant` (tabel `event_participants`)**: `id`, `eventId`, `playerId`, `posisiUntukEvent`,
`createdAt`; unique (`eventId`, `playerId`); cascade delete dari Event dan Player.

**`TeamAssignment` (tabel `team_assignments`)**: `id`, `eventId`, `playerId`, `teamNumber`, `teamColor`,
`posisi`, `createdAt`; cascade delete dari Event dan Player.

**`TeamColor` (tabel `team_colors`)**: `id`, `colorName` (unique), `hexCode`, `isActive`, `displayOrder`.

Belum ada di skema: nilai poin event, jenis event, link dokumentasi, pertandingan/jadwal, statistik, kehadiran.

### 3.6 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `EventManagementPage.jsx` | `/events` | Daftar event, form buat/ubah event (`EventFormPage`), kelola peserta, tombol acak (sejak v0.2 tombol buat/ubah/hapus/peserta/acak hanya untuk admin; member hanya melihat) |
| `ResultsPage.jsx` | `/results` | Menampilkan hasil pengacakan dan tombol acak ulang (acak ulang hanya untuk admin sejak v0.2) |

### 3.7 Catatan

1. Form event mengirim `formasi: "4-4-2"` tetap; tidak ada pilihan formasi di UI walaupun `/api/config/formations` tersedia.
2. "Simpan & Acak" memakai pengacakan generik berbasis config, bukan peserta event.
3. `ResultsPage` membaca struktur generik (`players["#CLR"]`, `players["#GK"]`, nama sebagai string), sedangkan
   `/api/events/:id/randomize` mengembalikan `teamColor` di level tim dan `players.GK/DEF/MID/FW` berisi objek pemain.
   Hasil drawing per event kemungkinan tidak tampil dengan benar; tombol acak ulang di `/results` selalu memanggil `/api/randomize` generik.
4. `/api/events/:id/save-teams` tidak dipanggil frontend, sehingga hasil drawing belum tersimpan dari UI.
5. `updateParticipant` dan `removeParticipant` tidak memeriksa bahwa peserta milik `eventId` di path.
   Masih terbuka per 2026-12-12 (temuan review F1 ditunda; dampak terbatas karena endpoint admin-only).
6. `POST /api/events/:id/randomize` membalas 500 untuk event yang tidak ditemukan (bukan 404).
   **Teratasi 2026-12-12** (commit `1e37d45`): `randomizerService` melempar `notFoundError`, endpoint membalas 404 (dites `randomizerErrors.test.js`).

## 4. Modul Event non-football

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-40 | Admin membuat event non-football: tanggal, nama event, jenis kegiatan (misalnya touring, jalan-jalan), nilai poin, kuota peserta opsional. | BR-17 | [rencana] |
| FR-41 | Member mendaftar dan membatalkan pendaftaran; ditolak bila kuota (jika ada) penuh. | BR-17, BR-06 | [rencana] |
| FR-42 | Simpan link dokumentasi event. | BR-15 | [rencana] |
| FR-43 | Riwayat event non-football dapat dicari dan dilihat. | BR-16 | [rencana] |

Endpoint, model data, dan halaman: belum ada; akan ditentukan di rencana fitur.

## 5. Modul Poin

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-50 | Setiap event memiliki nilai poin. | BR-07, BR-09, BR-17 | [rencana] |
| FR-51 | Setelah event selesai, admin menandai kehadiran peserta. | BR-18 | [rencana] |
| FR-52 | Poin diberikan otomatis ke peserta yang hadir; satu kali per member per event. | BR-07, BR-18 | [rencana] |
| FR-53 | Member melihat total poin dan riwayat poin per event. | BR-07 | [rencana] |
| FR-54 | Leaderboard poin member. | BR-08 | [rencana] |

Endpoint, model data, dan halaman: belum ada.

## 6. Modul Pengacakan tim

### 6.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-60 | Pengacakan generik dari config (`jumlah_tim`, `clr`, `gk`, `pots`) tanpa membuat event. | BR-19 | [ada] |
| FR-61 | Pengacakan per event dari peserta: dikelompokkan per `posisiUntukEvent`, lalu per `skillPot`; tiap pot dibagi round-robin ke urutan tim yang diacak; kapasitas per tim mengikuti formasi; warna dari `TeamColor` aktif (diambil sebanyak `jumlahTim`, diacak). | BR-12 | [ada] |
| FR-62 | Admin menyimpan dan mengubah config pengacakan generik. | BR-19 | [ada] |

### 6.2 Algoritma

**Generik (`backend/randomizer.js`, `randomize(config)`)**

1. `jumlah_tim` harus > 0.
2. Untuk setiap pot dan posisi (`#DEF`, `#MID`, `#FW`): acak pemain (Fisher-Yates) dan acak urutan tim;
   pemain ke-i masuk tim ke-i. Pemain melebihi jumlah tim diabaikan.
3. `clr` (warna) dan `gk` (kiper) diacak dan dibagi satu per tim.
4. Hasil: `[{ teamId, players: { "#CLR": [], "#GK": [], "#DEF": [], "#MID": [], "#FW": [] } }]`.

**Per event (`randomizerService.randomizeEvent`)**

1. Event harus ada.
2. Pemain per posisi dikelompokkan per pot (urut pot naik), tiap pot diacak, tim diacak, lalu round-robin.
3. Pemain tidak ditempatkan bila tim tujuannya sudah penuh untuk posisi itu (pemain tersebut tidak masuk tim mana pun).
4. Hasil: `[{ teamId, teamColor, players: { GK: [Player], DEF, MID, FW } }]`.

Tes: `backend/tests/randomizerService.test.js` (shuffle tidak memutasi input, satu pemain per pot per tim,
tidak melebihi kapasitas, tidak ada pemain ganda) dan `backend/tests/formationService.test.js`.

### 6.3 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/config` | admin | | Objek config (`jumlah_tim`, `clr`, `gk`, `pots`); field `users` dibuang | [ada] |
| POST | `/api/config` | admin | Objek config | `{ success: true, message }` | [ada] |
| POST | `/api/randomize` | admin | | Array tim (format generik, tanpa pembungkus `data`) | [ada] |
| POST | `/api/events/:id/randomize` | admin | | `{ data: { teams } }` | [ada] |

### 6.4 Model data: `Config` (tabel `configs`)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| id | Int, PK | |
| key | String, unique | Dipakai `"main"` |
| value | String | JSON config |
| updatedAt | DateTime | |

Bila baris `main` belum ada, server membaca `backend/config.json` lalu menyimpannya ke DB.
Field `users` selalu dibuang saat membaca maupun menyimpan config (`stripSecrets`); baris lama di DB baru bersih
setelah config disimpan sekali (lihat checklist deploy F1).

### 6.5 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `ConfigPage.jsx` | `/` | Edit jumlah tim, warna, GK, pot pemain; simpan config; acak (route admin-only sejak v0.2) |
| `ResultsPage.jsx` | `/results` | Tampilkan hasil; acak ulang dengan animasi (5 kali panggilan `/api/randomize`; admin saja sejak v0.2) |

## 7. Modul Merchandise

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-70 | Admin mengelola katalog: nama, foto, harga, pilihan ukuran, batas waktu pre-order. | BR-20 | [rencana] |
| FR-71 | Member memesan barang dengan ukuran dan jumlah sebelum batas waktu. | BR-21 | [rencana] |
| FR-72 | Admin mengubah status pesanan: dipesan, dibayar, diproduksi, siap diambil, selesai. | BR-22 | [rencana] |
| FR-73 | Rekap pesanan per barang dan per ukuran untuk vendor. | BR-23 | [rencana] |

Endpoint, model data, dan halaman: belum ada.

## 8. Matriks keterlacakan BR ke FR

| BR | FR |
| --- | --- |
| BR-01 | FR-01, FR-02, FR-05 |
| BR-02 | FR-03, FR-16 |
| BR-03 | FR-04 |
| BR-04 | FR-10 s.d. FR-13, FR-16 |
| BR-05 | FR-14, FR-15 |
| BR-06 | FR-23, FR-24, FR-41 |
| BR-07 | FR-31, FR-50, FR-52, FR-53 |
| BR-08 | FR-54 |
| BR-09 | FR-20, FR-31, FR-50 |
| BR-10 | FR-21, FR-22 |
| BR-11 | FR-23, FR-24 |
| BR-12 | FR-25, FR-26, FR-61 |
| BR-13 | FR-28 |
| BR-14 | FR-29 |
| BR-15 | FR-30, FR-42 |
| BR-16 | FR-26, FR-27, FR-43 |
| BR-17 | FR-40, FR-41, FR-50 |
| BR-18 | FR-51, FR-52 |
| BR-19 | FR-60, FR-62 |
| BR-20 s.d. BR-23 | FR-70 s.d. FR-73 |

## 9. Riwayat perubahan

| Tanggal | Versi | Perubahan | Oleh |
| --- | --- | --- | --- |
| 2026-12-12 | 0.1 | Dokumen awal dari kode di `main` (termasuk perubahan belum di-commit) | dokumentator |
| 2026-12-12 | 0.2 | F1 (branch `feat/auth-f1`): FR-03, FR-04 [ada]; FR-05 diperbarui; FR-16 baru; alur login dan kelola user baru; endpoint `/api/me` dan `/api/users`; kolom Akses di semua tabel endpoint; level akses dan kode galat 401/403/409; R-01 teratasi, R-02 tetap, R-04 s.d. R-06 baru; catatan 3.7 no. 6 teratasi | dokumentator |
| 2026-12-12 | 0.3 | Rencana F2 disetujui: FR-14, FR-15 tetap [rencana] dengan rujukan `rencana/2026-12-12-akun-member.md`; catatan 1.6 no. 1; R-04 dan R-05 diberi update. Endpoint dan model data F2 belum ditulis (menunggu T1/T2) | dokumentator |
