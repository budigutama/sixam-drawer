# Log progres

Entri terbaru di paling atas. Entri lama tidak dihapus; koreksi ditambahkan sebagai entri baru.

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
