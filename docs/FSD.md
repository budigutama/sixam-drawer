# Functional Specification Document (FSD) — Team Drawer (Six A.M. Fun Football)

| Atribut | Nilai |
| --- | --- |
| Versi | 0.11.18 |
| Tanggal | 2026-12-14 |
| Acuan | [BRD.md](BRD.md) |
| Sumber kode | `backend/server.js`, `backend/services/`, `backend/randomizer.js`, `backend/prisma/schema.prisma`, `frontend/src/*Page.jsx` (v0.1: branch `main`, termasuk perubahan belum di-commit per 2026-12-12; v0.2: branch `feat/auth-f1` s.d. commit `1e37d45`, ditambah `backend/middleware/auth.js`, `frontend/src/api.js`; v0.4: branch `feat/member-f2` s.d. commit `050c5ec` (koreksi v0.4.1: s.d. `923daba`), ditambah `services/memberService.js`, migrasi `20261212120000_link_user_player`, `ProfilePage.jsx`, `ChangePasswordPage.jsx`, `ChangePasswordForm.jsx`; v0.6: branch `feat/event-f3` s.d. `01f49fc`, ditambah `services/registrationService.js`, migrasi `20261213090000_event_registration`; v0.8: branch `feat/points-f4` s.d. `168668f`, ditambah `services/pointService.js`, `services/attendancePrivacy.js`, migrasi `20261214090000_points_attendance`, `AttendancePanel.jsx`, `LeaderboardPage.jsx`; v0.10: branch `feat/teams-f5a` s.d. `66a34ce` (stacked di atas `feat/points-f4` `a1e99df`), ditambah `EventTeamsPage.jsx`, `tests/saveTeams.test.js`, `tests/teamsF5aGaps.test.js`; tanpa migrasi; v0.10.7: branch `feat/pertandingan-f5b` s.d. `faeeffa` (lokal), ditambah `services/pertandinganService.js`, migrasi `20261215090000_pertandingan_statistik`, `tests/pertandinganDb.test.js`; v0.10.10: working copy belum di-commit, ditambah `tests/pertandinganGaps.test.js`, `EventMatchesPage.jsx`; v0.10.11: s.d. `4e70968` (lokal); v0.11: branch `feat/dokumentasi-event` dari `f8d28b1`, hanya rencana, belum ada kode dokumentasi; v0.11.2: working copy `feat/dokumentasi-event` belum di-commit, ditambah `services/dokumentasiService.js`, migrasi `20261216090000_dokumentasi_event`, `tests/dokumentasiService.test.js`, `tests/dokumentasiDb.test.js`; v0.11.3: ditambah `tests/dokumentasiGaps.test.js`, `EventDocsPage.jsx`, perubahan `api.js`, `App.jsx`, `EventManagementPage.jsx`, `EventMatchesPage.jsx`, `ProfilePage.jsx`, `App.css`, belum di-commit; v0.11.4: s.d. commit `4e1f0b5` (sudah di-push), ditambah `tests/errorHandler.test.js`, plus perbaikan T5 belum di-commit di `dokumentasiService.js`, `dokumentasiService.test.js`, `EventDocsPage.jsx`) |

Status: **[ada]** sudah berjalan, **[sebagian]** ada tapi belum lengkap, **[rencana]** belum dibuat.

> Catatan status 2026-12-14 (v0.11.18): **koreksi**: rencana [riwayat event](rencana/2026-12-14-riwayat-event.md) **disetujui pemilik 2026-12-14**
> (semua default Q1-Q12; catatan v0.11.17 di bawah ditulis sebelum persetujuan). T1-T6 selesai di `feat/riwayat-event` (**belum di-commit**):
> perluasan `GET /api/events` (rincian 3.14), halaman `/events/:id`, paging + filter di URL. 3540 tes lulus; lint/build lulus. FR-27 dan FR-43 tetap
> [sebagian]/[rencana] sampai merge; terbuka: verifikasi `escapeLike` di DB dev (syarat merge, P1001), uji browser.

> Catatan status 2026-12-14 (v0.11.17): rencana baru [riwayat event](rencana/2026-12-14-riwayat-event.md) (3.1.8; BR-16; FR-26, FR-27, FR-43),
> **usulan, menunggu persetujuan pemilik Q1-Q12** (koreksi v0.11.18: disetujui 2026-12-14); tanpa migrasi dan tanpa route baru (perluasan parameter `GET /api/events`, halaman detail `/events/:id`).
> Catatan "direncanakan" ditambahkan di FR-26, FR-27, FR-43; status FR tidak berubah.

> Catatan status 2026-12-14 (v0.11.16): bagian B di-commit `f834982` (termasuk `CLAUDE.md` T10) dan di-merge pemilik ke `main` lewat PR #27
> (merge `53ddeec`). FR-34 **[ada] di kode `main`, verifikasi prod tertunda**: uji migrasi `20261219090000_pot_untuk_event` di Neon `dev` (P1001),
> log build Production menerapkan migrasi itu, snapshot prod, DB Preview, Render, uji browser admin + member. Peta fitur `CLAUDE.md` versi T10 kini di `main`.

> Catatan status 2026-12-14 (v0.11.15): T10 selesai. Pembaruan `CLAUDE.md` disetujui pemilik ("lanjutkan") dan diterapkan sesi utama di branch
> `feat/drawing-pot-event` (belum di-commit, ikut PR B): Peta fitur 1.6, 3.1.5-3.1.7, 3.2.3 [ada]; butir baru 3.4 (HTM + status bayar + catatan,
> FR-32/FR-33) [ada]; 3.1.4 mencakup pot per event + warna per tim (FR-34); level akses memuat route pembayaran, `PUT /api/events/:id/pot`, `warna`
> di randomize, dan status bayar milik sendiri untuk member. Status FR tidak berubah (FR-34 tetap [sebagian] sampai PR B di-merge). R6 di 3.12 no. 9.3 tertutup.

> Catatan status 2026-12-14 (v0.11.14): bagian B T8 (UI Pengaturan Tim + Pot Pemain di `/events/:id/tim`), T9 (tes celah `drawingPotGaps.test.js`
> 140 tes + review tanpa bug pasti) dan perbaikannya selesai di branch `feat/drawing-pot-event`, **belum di-commit** (`npm test` 38 file, 3297 lulus;
> lint/build lulus). Belum: uji migrasi `20261219090000_pot_untuk_event` di Postgres (Neon `dev` P1001; wajib sebelum merge menurut review),
> uji browser admin + member, commit/PR. FR-34 tetap [sebagian] sampai PR B di-merge; setelah merge bisa [ada] di kode `main` dengan verifikasi prod tertunda.

> Catatan status 2026-12-14 (v0.11.13): bagian A (HTM + status bayar + catatan) di-commit `1e3c172` dan di-merge pemilik ke `main` lewat PR #26
> (merge `67753a6`). FR-32/FR-33 **[ada] di kode `main`, verifikasi prod tertunda**: uji migrasi `20261218090000_htm_pembayaran_peserta` di Neon `dev`
> (P1001), log build Production menerapkan migrasi itu, snapshot prod, DB Preview, Render, uji browser admin + member. Bagian B dimulai di branch
> `feat/drawing-pot-event` (dari `67753a6`): T7 backend selesai, belum di-commit (3152 tes lulus; lihat "Hasil T7 bagian B" di 3.13); T8 dan T9 berjalan.
> FR-34 tetap [sebagian].

> Catatan status 2026-12-14 (v0.11.12): bagian A T3 (frontend), T4 (tes celah), T5 (review) dan perbaikannya selesai di branch
> `feat/htm-bayar-peserta`, belum di-commit (3020 tes lulus; lint/build lulus). Uji migrasi di Neon `dev` (P1001) dan uji browser belum.
> FR-32/FR-33 tetap [rencana] sampai PR A di-merge.

> Catatan status 2026-12-14 (v0.11.11): bagian A T2 (endpoint pembayaran, 409 batal daftar, `terdaftarSaya.sudahBayar`, profil) selesai di branch
> `feat/htm-bayar-peserta`, belum di-commit (2878 tes lulus); T3 dan T4 berjalan. FR-32/FR-33 tetap [rencana] sampai frontend dan merge.

> Catatan status 2026-12-14 (v0.11.10): rate limit login (PR #24, merge `38f9343`) dan T6 form event ringkas (PR #25, merge `64d4cfd`)
> sudah di `main`. FR-08 [ada] di kode `main`; FR-34 tetap [sebagian] (kini di `main`). **Verifikasi prod tertunda** untuk FR-08: uji Postgres
> di Neon `dev` (P1001), log build Production menerapkan `20261217090000_login_attempts`, snapshot prod, uji kotak hitam `X-Forwarded-For`
> dan 429 di prod, Render, uji browser. Bagian A (FR-32, FR-33) dikerjakan di branch `feat/htm-bayar-peserta`: T1 selesai (belum di-commit), T2 berjalan.

> Catatan status 2026-12-14 (v0.11.5): F5b (PR #21, merge `61721d9`) dan link dokumentasi event (PR #22, merge `c2260bc`,
> termasuk handler galat global) sudah di `main`. Keterangan "branch ..., belum di `main`" pada bagian 0 (Handler galat global), 3.11,
> dan 3.12 kini berarti sudah di `main`. Prod menyajikan build terbaru (`index-Cbv1H4ue.js`) dan route `/api/events/:id/pertandingan`
> serta `/api/events/:id/dokumentasi` membalas 401 tanpa token (kode ter-deploy, dicek sesi utama). **Verifikasi prod tertunda**:
> log build Production yang menerapkan migrasi `20261215090000_pertandingan_statistik` dan `20261216090000_dokumentasi_event`,
> snapshot prod sebelum merge, uji browser, dan uji DB dev (Neon `dev` P1001) belum terbukti.

> Catatan status 2026-12-13 (v0.4.2): F1 (`feat/auth-f1`) dan F2 (`feat/member-f2`) sudah di-merge ke `main`
> (PR #1, #2, #4, #5; `main` = `94c705d`). Keterangan "branch ..., belum di-merge" di dokumen ini berarti kini sudah ada
> di `main`. Tambahan dari kode `main`: panel "Kebutuhan" di kelola peserta (`EventManagementPage.jsx`) menampilkan
> jumlah peserta / kuota per posisi (hanya tampilan, kuota tidak ditegakkan; FR-22 tetap [sebagian]). Rincian
> verifikasi di [progres/PER-FITUR.md](progres/PER-FITUR.md).

## 0. Gambaran teknis

| Lapisan | Teknologi | Catatan |
| --- | --- | --- |
| Backend | Express 5 + Prisma 5 (PostgreSQL/Neon) | Entry `backend/server.js`, port 3001; juga menyajikan build frontend dari `backend/public/` |
| Frontend | React 18 + Vite + react-router | Base URL API: `VITE_API_URL` atau `/api` |
| Tes | Vitest + supertest (`backend/tests/`) | v0.2: 395 tes lulus, termasuk `accessControl.test.js` (tabel semua route), `authService`, `authMiddleware`, `userService`, `playerPrivacy`, `errors`, `partialUpdate`, `randomizerErrors`, `formationService`, `randomizerService`. v0.4 (branch `feat/member-f2`): 633 tes lulus, ditambah `memberService`, `playerDeactivation`, `userServiceF2` dan matriks akses F2. v0.4.1 (`3257b27`): 701 tes lulus, ditambah `seedUsers`. v0.6 (branch `feat/event-f3`): 1018 tes lulus (16 file), ditambah `registrationService`, `eventServiceF3` dan matriks akses F3; penguncian baris hanya teruji dengan mock. v0.8 (branch `feat/points-f4`, `168668f`): 1282 tes lulus (19 file), ditambah `pointService`, `pointServiceGaps` (transaksi bersamaan disimulasikan), `attendancePrivacy` dan matriks akses F4. v0.10 (branch `feat/teams-f5a`, `66a34ce`): 1435 tes lulus (21 file), 0 skip, ditambah `saveTeams`, `teamsF5aGaps` (race simpan vs daftar, body jahat termasuk `__proto__`, properti 500 kasus `distributeByPot` dan 200 event acak) |
| Auth | JWT HS256 7 hari (`jsonwebtoken`), header `Authorization: Bearer <token>` | Secret dari env `JWT_SECRET`, tanpa default; lihat `keputusan/2026-12-12-metode-autentikasi.md`. Sejak v0.4 payload `{ sub, username, role, tv }` (`keputusan/2026-12-12-pencabutan-token.md`) |

Format respons umum: sukses `{ data: ... }` (kecuali disebut lain), gagal `{ error: "<pesan>" }` dengan
status 400 (validasi), 401 (tanpa token / token tidak valid / user nonaktif), 403 (peran tidak cukup),
404 (tidak ditemukan), 409 (konflik, mis. username sudah dipakai), atau 500 (server).
Sejak v0.2 pesan 500 bersifat generik (`"Server error."`); detail galat hanya dicatat di log server
(`backend/services/errors.js`, `toHttpError`).
Sejak v0.11.4 (branch `feat/dokumentasi-event`) galat di luar route (JSON rusak, body terlalu besar, parameter rusak) juga dibalas JSON, termasuk status 413; lihat "Handler galat global" di bawah.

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

Tambahan v0.4 (F2, branch `feat/member-f2`):

1. `requireAuth` juga menolak (401 `"Invalid or expired token."`) token tanpa klaim `tv` atau dengan `tv` berbeda dari `User.tokenVersion` di DB.
2. Selama `User.mustChangePassword = true`, hanya `GET /api/me`, `POST /api/me/password`, `POST /api/logout` (dan route publik) yang dilayani; route terproteksi lain membalas 403 `{ error: "Password must be changed.", code: "MUST_CHANGE_PASSWORD" }`.
3. Pengecualian tulis untuk member (akun sendiri): `POST /api/me/password`, `POST /api/logout`. `noHp` milik sendiri hanya lewat `GET /api/me/profile`.
4. Sedang dikerjakan api-dev (2026-12-12): path `/api/...` yang tidak dikenal dibalas 404 JSON (saat ini SPA fallback mengirim `index.html`).
   **Selesai 2026-12-12 (`3257b27`)**: `/api` dan `/api/...` yang tidak cocok dengan route mana pun dibalas 404 `{ error: "Not found." }`. Handler tanpa middleware auth, jadi selalu 404 meski tanpa token; SPA fallback hanya untuk path non-API.

Tambahan v0.6 (F3, branch `feat/event-f3`):

1. Pengecualian tulis untuk member (diri sendiri): `POST` dan `DELETE /api/events/:id/registration`. `playerId` selalu dari akun (`req.user.playerId`), `playerId` di body diabaikan.
2. Event berstatus `draft` tidak terlihat oleh non-admin: tidak muncul di `GET /api/events`; `GET /api/events/:id`, `/participants`, `/teams`, `/quota` membalas 404 `"Event not found"` (sama seperti event tidak ada). Pengecualian: `POST/DELETE /registration` pada draft membalas 409 (pertanyaan terbuka (c) di rencana F3).
3. Kode galat baru: 503 `{ error: "Server is busy, please try again." }` bila transaksi interaktif gagal mulai atau melewati batas waktu (Prisma P2028; `TX_OPTIONS` `maxWait` 5 s, `timeout` 10 s di `services/errors.js`).

Tambahan v0.8 (F4, branch `feat/points-f4`, belum di `main`):

1. Admin: `GET`/`PUT /api/events/:id/attendance`, `POST /api/events/:id/attendance/confirm`. Member: `GET /api/points/leaderboard` (tanpa `noHp`, hanya pemain aktif).
2. Privasi kehadiran (`services/attendancePrivacy.js`): untuk non-admin, `hadir` peserta = `null` sampai event dikonfirmasi; `hadirDitandaiPada`, `hadirDitandaiOleh`, `kehadiranDikonfirmasiOleh` tidak pernah dikirim (list event, detail, `/participants`, respons `/registration`). `/api/me/profile` memakai aturan yang sama.

### Handler galat global (v0.11.4, branch `feat/dokumentasi-event` commit `4e1f0b5`, belum di `main`; update v0.11.5: di `main` lewat PR #22 `c2260bc`)

Middleware galat terakhir di `server.js` (`mapUnhandledError`) menangani galat yang tidak ditangani route sendiri (gagal parse body `express.json()`, decode parameter gagal, `sendFile` gagal, galat di luar try/catch route). Sebelumnya galat ini dibalas HTML oleh handler bawaan Express, dengan stack trace di luar production (temuan T3 (a) rencana dokumentasi). Respons selalu `{ error: "<pesan tetap>" }`, tanpa stack dan tanpa `err.message`:

| No | Kondisi | Status | Pesan | Terjemahan `api.js` |
| --- | --- | --- | --- | --- |
| 1 | JSON body rusak (`entity.parse.failed`) | 400 | `Invalid JSON body.` | ada (baru) |
| 2 | Body terlalu besar (`entity.too.large` / 413) | 413 | `Request body too large.` | ada (baru) |
| 3 | Parameter path rusak (`URIError`, mis. `%E0%A4%A`) | 400 | `Invalid request data.` | - |
| 4 | Status 404 | 404 | `Not found.` | - |
| 5 | 4xx lain dari body-parser/router (mis. 400 `request.aborted`, 415 charset) | status asli | `Invalid request data.` | - |
| 6 | Lainnya | 500 | `Server error.` (galat dicatat di log server) | - |

Catatan (review T5 R5): `ServiceError` yang dilempar di luar try/catch route akan jatuh ke baris 6 (500, pesan asli hilang); route dan middleware async baru tetap harus menangkap galat sendiri. Tes: `tests/errorHandler.test.js` (26 tes, termasuk SPA fallback tetap mengirim `index.html` untuk path non-API).

### Risiko dan catatan keamanan (berlaku untuk semua modul)

| No | Risiko | Dampak | Mitigasi yang direncanakan / status |
| --- | --- | --- | --- |
| R-01 | **Endpoint API belum punya autentikasi server-side.** Login hanya mengembalikan `{ success, user }`; tidak ada token/sesi. Frontend hanya menyimpan `sessionStorage.authenticated = "true"`. | Siapa pun yang tahu URL dapat membaca/mengubah/menghapus member, event, dan config lewat API. | FR-03 (hak akses per peran di server). Jangan anggap endpoint aman. **Teratasi 2026-12-12 di branch `feat/auth-f1`** (JWT + `requireAuth`/`requireRole` di semua route, dites `accessControl.test.js`); berlaku di produksi setelah merge dan deploy. |
| R-02 | CORS `origin: true` (semua origin diizinkan, dengan credentials). | Memperbesar dampak R-01. | Batasi origin saat FR-03 dikerjakan. **Tetap terbuka** per 2026-12-12: menunggu keputusan domain dari pemilik. |
| R-03 | Data pemain dan config tersimpan di DB tanpa kontrol akses; `backend/config.json` di repo berisi daftar nama pemain. | Kebocoran data pribadi. | Ganti dengan data dummy / pindahkan ke DB; perlu keputusan pemilik. Sebagian teratasi 2026-12-12: kontrol akses ada, `noHp` disembunyikan dari non-admin; isi `config.json` belum diputuskan. |
| R-04 | Token tidak dicabut saat reset password; token lama berlaku sampai kedaluwarsa (7 hari). | Akun yang dicuri tetap bisa dipakai sampai token habis, kecuali user dinonaktifkan. | Ditunda: butuh `tokenVersion` + migrasi skema. Update 2026-12-12: direncanakan di F2 (`keputusan/2026-12-12-pencabutan-token.md`); selesai setelah F2 di-merge. **Update 2026-12-12 (v0.4): diimplementasikan di branch `feat/member-f2` (`9c4ee0f`): logout, ganti password, dan reset password menaikkan `tokenVersion`; teratasi di produksi setelah F2 di-merge dan dideploy.** |
| R-05 | Belum ada rate limit pada `POST /api/login`. | Tebak password (brute force). | Ditunda: butuh `express-rate-limit`, menunggu keputusan pemilik. Update 2026-12-12: risiko naik karena F2 menambah akun member. Update 2026-12-14 (v0.11.5): direncanakan lewat usulan FR-08 ([rencana](rencana/2026-12-14-rate-limit-login.md), disetujui pemilik; [keputusan](keputusan/2026-12-14-rate-limit-login.md)); tabel DB `login_attempts`, bukan `express-rate-limit`. Tetap terbuka sampai di-merge dan terbukti 429 di Production. Update 2026-12-14 (v0.11.10): di-merge ke `main` (PR #24 `38f9343`); tetap terbuka sampai migrasi di DB prod dan 429 di Production terbukti |
| R-06 | Akun yang mungkin masih memakai password lama yang pernah tercatat di repo; field `users` lama mungkin masih ada di baris config `main` di DB. | Akses tidak sah. | Checklist deploy di `rencana/2026-12-12-autentikasi-server.md` (reset/nonaktifkan akun, simpan Configuration sekali). Update 2026-12-12 (`3257b27`): user seed baru wajib ganti password saat login pertama; user yang sudah ada di DB tidak diubah, jadi checklist reset tetap berlaku. |

## 1. Modul User & login

### 1.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-01 | Login dengan username dan password; password dicek dengan bcrypt terhadap `passwordHash`; user nonaktif ditolak; `lastLogin` diperbarui saat berhasil. | BR-01 | [ada] |
| FR-02 | Seed user awal saat tabel `users` kosong; password hanya dari env `SEED_ADMIN_PASSWORD` / `SEED_USER_PASSWORD` (dilewati bila tidak di-set). | BR-01 | [ada] |
| FR-03 | Autentikasi server-side (JWT) dan otorisasi per peran pada setiap endpoint; `GET /api/me` mengembalikan user dari DB. | BR-02 | [ada] (branch `feat/auth-f1`) |
| FR-04 | Admin melihat daftar user, menambah user, mengubah peran, menonaktifkan/mengaktifkan, dan me-reset password user. Admin tidak bisa menonaktifkan diri sendiri atau melepas peran admin sendiri. | BR-03 | [ada] (branch `feat/auth-f1`) |
| FR-05 | Logout menghapus sesi. Sejak v0.2 menghapus token dan user di `sessionStorage`; frontend logout otomatis bila API membalas 401. Token JWT tidak dicabut di server (stateless, lihat R-04). Sejak v0.4: `POST /api/logout` menaikkan `tokenVersion` sehingga semua token user itu (semua perangkat) ditolak. | BR-01 | [sebagian]; [ada] di branch `feat/member-f2` |
| FR-06 | User yang `mustChangePassword = true` (akun dibuat admin, password di-reset admin) wajib mengganti password sebelum memakai aplikasi; ditegakkan di server (403 `MUST_CHANGE_PASSWORD`) dan di frontend (redirect ke `/change-password`). | BR-03, BR-05 | [ada] (branch `feat/member-f2`) |
| FR-07 | User mengganti password sendiri (password lama wajib benar, password baru berbeda); sesi lain dicabut, respons berisi token baru. | BR-01 | [ada] (branch `feat/member-f2`) |
| FR-08 | (Usulan, v0.11.5) Rate limit percobaan login: setiap percobaan `POST /api/login` dihitung per username+IP, per IP, dan per username sebelum user dicari; bila batas terlampaui server membalas 429 generik + `Retry-After` tanpa bcrypt; login sukses menghapus hitungan username+IP; reset password admin membuka kunci; fail-open bila penyimpanan gagal. Rincian di 1.7 | BR-01 | [rencana] ([rencana/2026-12-14-rate-limit-login.md](rencana/2026-12-14-rate-limit-login.md), disetujui 2026-12-14; menutup R-05). Update 2026-12-14 (v0.11.6): T1 dan T2 selesai di working copy `feat/rate-limit-login` (belum di-commit, 2630 tes lulus); T3 dan T4 berjalan; uji DB dev tertunda (P1001). Status tetap [rencana] (dalam pengerjaan) sampai di-merge. Update 2026-12-14 (v0.11.7): T3 (49 tes celah), T4 (LoginPage 429), T5 (review) selesai; temuan wajib (kunci `u` terkunci lagi setelah kunci habis) diperbaiki; 2680 tes lulus; uji Postgres Neon `dev` dan uji browser tertunda; belum di-commit; tetap [rencana] (dalam pengerjaan). **Update 2026-12-14 (v0.11.10): [ada] di `main`** (commit `ed014ec`, PR #24 merge `38f9343`); verifikasi prod tertunda (Neon `dev` P1001, log build Production `20261217090000_login_attempts`, snapshot, uji kotak hitam XFF, 429 di prod, Render, uji browser); temuan review no. 3-5 menunggu pemilik |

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
   Update v0.10.4 (2026-12-13): `/results` juga `adminOnly` ([keputusan](keputusan/2026-12-13-menu-results-member.md)); route admin halaman kini `/`, `/users`, `/results`.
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
8. (v0.4) `PATCH` juga menerima `playerId`: bilangan bulat positif (hubungkan) atau `null` (lepas); selain itu 400. Pemain harus ada (404), aktif (400), dan belum terhubung ke akun lain (409 `"This player already has an account."`).
9. (v0.4) Akun yang dibuat admin (`POST /api/users`, `POST /api/players/:id/account`) dan password yang di-reset admin selalu `mustChangePassword = true`.
10. (v0.4) Ganti password sendiri: `currentPassword` wajib dan benar (400 bila salah), `newPassword` mengikuti aturan no. 2 dan harus berbeda dari password lama.
11. (v0.4, sedang dikerjakan api-dev 2026-12-12) Admin tidak bisa me-reset password sendiri lewat `/api/users/:id/reset-password` (harus lewat `POST /api/me/password`); user seed dibuat dengan `mustChangePassword = true`.
    **Selesai 2026-12-12 (`3257b27`)**: reset password dengan target diri sendiri -> 400 `"Use your profile to change your own password."` (dicek sebelum validasi password). User seed (`initDatabase` di `server.js` dan `prisma/seed.js`) dibuat dengan `mustChangePassword = true`; hanya saat dibuat (`upsert` dengan `update: {}` tidak mengubah user yang sudah ada).

### 1.2d Alur wajib ganti password dan logout (v0.4, F2)

1. Login berhasil untuk user dengan `mustChangePassword = true` -> frontend pindah ke `/change-password`.
2. Selama flag aktif, `ProtectedRoute` mengarahkan semua halaman lain ke `/change-password` dan menu navigasi disembunyikan (hanya Logout). Bila server membalas 403 `MUST_CHANGE_PASSWORD`, `api.js` menandai sesi dan mengirim event `auth:must-change-password`, lalu App mengarahkan ke `/change-password`.
3. User mengisi password lama, password baru, konfirmasi -> `POST /api/me/password`. Server: cek password lama, validasi password baru, kosongkan `mustChangePassword`, naikkan `tokenVersion`, kembalikan token baru; frontend menyimpan token + user baru lalu pindah ke halaman awal per peran.
4. Ganti password biasa (tidak wajib) tersedia di `/profile`.
5. Logout: frontend memanggil `POST /api/logout` (galat diabaikan), lalu menghapus sesi lokal. Semua token lama user itu ditolak 401.
6. Reset password oleh admin: `tokenVersion` naik dan `mustChangePassword = true`; sesi user tersebut langsung terputus.

### 1.3 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/login` | publik | `{ username, password }` | `{ success: true, user: { id, username, role }, token }` atau `{ success: false }`; 500 `{ success: false, error: "Server error." }` (termasuk bila `JWT_SECRET` kosong) | [ada] (v0.2: ditambah `token`) |
| GET | `/api/me` | member | header `Authorization` | `{ user: { id, username, role } }` (dari DB) | [ada] (baru v0.2) |
| GET | `/api/users` | admin | | `{ data: [{ id, username, role, isActive, createdAt, lastLogin }] }` urut username | [ada] (baru v0.2) |
| POST | `/api/users` | admin | `{ username, password, role? }` | 201 `{ data: User publik }`; 409 bila username dipakai | [ada] (baru v0.2) |
| PATCH | `/api/users/:id` | admin | `{ isActive?, role? }` | `{ data: User publik }` | [ada] (baru v0.2) |
| POST | `/api/users/:id/reset-password` | admin | `{ password }` | `{ success: true }` | [ada] (baru v0.2) |

Perubahan dan endpoint baru v0.4 (F2, branch `feat/member-f2`):

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/login` | publik | `{ username, password }` | `user` ditambah `playerId`, `mustChangePassword`; token memuat klaim `tv` | [ada] (diubah v0.4) |
| GET | `/api/me` | member (diizinkan saat `mustChangePassword`) | | `{ user: { id, username, role, playerId, mustChangePassword } }` | [ada] (diubah v0.4) |
| POST | `/api/me/password` | member, akun sendiri (diizinkan saat `mustChangePassword`) | `{ currentPassword, newPassword }` | `{ success: true, user, token }` (token baru; token lama dicabut); 400 bila password lama salah / password baru tidak valid | [ada] (baru v0.4) |
| POST | `/api/logout` | member, akun sendiri (diizinkan saat `mustChangePassword`) | | `{ success: true }`; `tokenVersion` + 1 | [ada] (baru v0.4) |
| GET | `/api/users` | admin | | tiap user ditambah `playerId`, `mustChangePassword`, `player: { id, nama } \| null` | [ada] (diubah v0.4) |
| POST | `/api/users` | admin | `{ username, password, role? }` | sama seperti v0.2; akun dibuat dengan `mustChangePassword = true` | [ada] (diubah v0.4) |
| PATCH | `/api/users/:id` | admin | `{ isActive?, role?, playerId? }` (`playerId: null` = lepas) | `{ data: User publik }`; 404 / 400 / 409 sesuai aturan 1.2c no. 8 | [ada] (diubah v0.4) |
| POST | `/api/users/:id/reset-password` | admin | `{ password }` | `{ success: true }`; `mustChangePassword = true`, `tokenVersion` + 1; 400 `"Use your profile to change your own password."` bila target = diri sendiri | [ada] (diubah v0.4); larangan reset password sendiri selesai `3257b27` (sebelumnya: sedang dikerjakan) |

User publik (v0.4): `{ id, username, role, isActive, createdAt, lastLogin, playerId, mustChangePassword }`; `passwordHash` dan `tokenVersion` tidak pernah dikirim.

Respons galat auth: 401 `{ error: "Authentication required." }`, `"Invalid or expired token."`, atau
`"User is not active or no longer exists."`; 403 `{ error: "You do not have permission to perform this action." }`;
500 `{ error: "Server auth is not configured." }` bila `JWT_SECRET` kosong.
Tambahan v0.4: 401 `"Invalid or expired token."` juga untuk token tanpa `tv` / `tv` lama; 403 `{ error: "Password must be changed.", code: "MUST_CHANGE_PASSWORD" }`.
Tambahan v0.4.1: path `/api` tak dikenal -> 404 `{ error: "Not found." }` (tanpa cek token).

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
| playerId | Int?, unique (`player_id`) | v0.4: FK ke `players.id`, `ON DELETE SET NULL`; satu pemain paling banyak satu akun |
| mustChangePassword | Boolean, default false (`must_change_password`) | v0.4: `true` untuk akun buatan admin / setelah reset oleh admin |
| tokenVersion | Int, default 0 (`token_version`) | v0.4: dibawa di JWT sebagai klaim `tv`; naik saat logout, ganti password, reset password |
| Relasi | `player` (Player?) | v0.4 |

Migrasi v0.4: `20261212120000_link_user_player` (aditif: 3 kolom, index unik `users_player_id_key`, FK `users_player_id_fkey`). Belum diuji di DB nyata; lihat checklist deploy di `rencana/2026-12-12-akun-member.md`.

### 1.5 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `LoginPage.jsx` | `/login` | Form login, pesan "Username atau password salah!"; menyimpan token lewat `setSession` |
| `App.jsx` | semua | `ProtectedRoute` sadar peran (`/` dan `/users` admin-only), validasi sesi via `/api/me`, navigasi per peran (menu Configuration dan Kelola User hanya untuk admin, label "(Admin)"/"(Member)"), tombol Logout |
| `UserManagementPage.jsx` | `/users` | Daftar user, tambah user, ubah peran, aktif/nonaktif, reset password (admin) |
| `api.js` (modul, bukan halaman) | - | `apiFetch`/`apiJson` (Bearer, logout saat 401, token hanya ke `API_URL`), `useCurrentUser`, `useIsAdmin`. v0.4: `logout()` memanggil `POST /api/logout`; `changeOwnPassword()`; penanganan 403 `MUST_CHANGE_PASSWORD` (event `auth:must-change-password`); `translateError` |
| `ChangePasswordPage.jsx` (v0.4) | `/change-password` | Ganti password wajib saat `mustChangePassword`; user yang tidak wajib diarahkan ke halaman awal |
| `ChangePasswordForm.jsx` (v0.4, komponen) | - | Form password lama, baru, konfirmasi; dipakai di `/change-password` dan `/profile` |

Perubahan v0.4: `LoginPage.jsx` mengarahkan ke `/change-password` bila `mustChangePassword`; `App.jsx` menambah route `/profile` dan `/change-password`, menu "Profil Saya", dan menyembunyikan menu selama wajib ganti password; `UserManagementPage.jsx` menampilkan pemain terhubung dan badge wajib ganti password, serta tombol "Hubungkan ke pemain" / "Lepas pemain". v0.4.1 (`923daba`): tombol Reset Password disembunyikan di kartu akun sendiri, diganti tautan "Ganti password Anda lewat Profil Saya"; `api.js` menerjemahkan pesan `"Use your profile to change your own password."` dan `"Not found."` ("Data tidak ditemukan.").

Perubahan v0.10.2 (2026-12-13, branch `feat/sidebar-menu`, di-stage, belum di `main`; [rencana](rencana/2026-12-13-sidebar-menu.md)): **navigasi sidebar**. Menu header atas di `App.jsx` diganti sidebar kiri:

1. Menu memakai `NavLink` dengan penanda menu aktif. Isi menu per peran tidak berubah: admin 7 item (Configuration, Players, Events, Results, Leaderboard, Kelola User, Profil Saya), member 5 item (tanpa Configuration dan Kelola User). Menu "Results" tetap tampil untuk member (keputusan terbuka).
   Update v0.10.3 (2026-12-13, [keputusan](keputusan/2026-12-13-menu-results-member.md)): menu "Results" disembunyikan untuk member (`isAdmin &&`). Menu member kini **4 item** (Players, Events, Leaderboard, Profil Saya); admin tetap 7. Route `/results` tidak diubah (`ProtectedRoute` tanpa `adminOnly`): member yang membuka URL langsung masih melihat halaman kosong; `POST /api/randomize` tetap admin di server. Menjadikan route `adminOnly`: belum diputuskan.
   Update v0.10.4 (2026-12-13, keputusan pemilik): route `/results` kini `<ProtectedRoute adminOnly>`; member yang membuka URL langsung diarahkan ke `homeFor(member)` = `/events`. Hak akses halaman `/results`: **admin saja**. Branch `feat/sidebar-menu`, belum di-commit.
2. Selama `mustChangePassword`, menu tetap disembunyikan (hanya Logout). Halaman `/login` tampil tanpa sidebar.
3. Kaki sidebar: username, label peran "Admin"/"Member", tombol Logout (menggantikan label "(Admin)"/"(Member)" di header).
4. Tombol ☰ di topbar (`aria-label` "Buka menu"/"Tutup menu", `aria-expanded`, `aria-controls="app-sidebar"`) menyembunyikan/menampilkan sidebar. Saat disembunyikan, sidebar hilang penuh.
5. Desktop: status tersembunyi disimpan di `localStorage` kunci `sidebarHidden`.
6. HP (lebar ≤ 768px): sidebar tertutup default dan tampil sebagai overlay dengan backdrop; tertutup saat pindah halaman, klik backdrop, Escape, logout, atau beralih mode HP/desktop (state `mobileOpen`, tidak disimpan). Fokus pindah ke menu saat overlay dibuka dan kembali ke ☰ setelah Escape. Belum ada focus trap/`inert`.
7. Konten di `.app-main` tetap rata tengah dengan lebar maksimum 1280px.
8. Tidak ada perubahan endpoint, model data, atau status FR. Belum diuji dengan login sungguhan ke backend.

### 1.6 Catatan

1. Peran di kode bernama `user`, sedangkan BRD/CLAUDE.md memakai istilah `member`. Belum ada relasi `User` ke `Player`.
   - Update 2026-12-12: diputuskan role DB tetap `user` dan dipetakan sebagai member di `backend/services/roles.js` (`keputusan/2026-12-12-pemetaan-peran.md`). Relasi `User`-`Player` direncanakan di fase F2.
   - Update 2026-12-12: rencana F2 disetujui (`rencana/2026-12-12-akun-member.md`): `User.playerId` (`Int?` `@unique`, FK ke `players`, `ON DELETE SET NULL`), `mustChangePassword`, `tokenVersion`; migrasi `20261212120000_link_user_player`. Model data 1.4 diperbarui setelah T1 selesai.
2. Tidak ada perubahan skema di F1 (`User` tetap seperti tabel 1.4).
3. Update 2026-12-12 (v0.4): relasi `User`-`Player` dan model data 1.4 sudah diimplementasikan di branch `feat/member-f2` (`9c4ee0f`). Semua user wajib login ulang sekali setelah F2 dideploy (token lama tanpa `tv` ditolak).

### 1.7 Rencana rate limit login (v0.11.5, [rencana]; update v0.11.10: di `main` lewat PR #24 `38f9343`, verifikasi prod tertunda)

> Update 2026-12-14 (v0.11.10): di-commit `ed014ec` dan di-merge pemilik ke `main` (`38f9343`). Kontrak no. 1-8 dan catatan v0.11.6/v0.11.7 di bawah berlaku untuk kode `main`. Syarat merge yang belum terbukti dicatat di checklist [rencana](rencana/2026-12-14-rate-limit-login.md); 1.6 belum dianggap terverifikasi di prod.

Rujukan: FR-08, BR-01, R-05; [rencana/2026-12-14-rate-limit-login.md](rencana/2026-12-14-rate-limit-login.md) (aturan A1-A15); [keputusan](keputusan/2026-12-14-rate-limit-login.md) (Q1-Q14). Branch `feat/rate-limit-login` dari `main` `c2260bc`; T1 mulai 2026-12-14. Isi di bawah adalah usulan dan bisa berubah saat implementasi.

> Update 2026-12-14 (v0.11.6): T1 dan T2 (api-dev) selesai di working copy, belum di-commit; implementasi mengikuti no. 1-8 dan tabel endpoint di bawah. Tambahan di luar rencana: `kunciUntukLogin` mengembalikan `[]` (tanpa limit) bila `JWT_SECRET` kosong; log fail-open hanya kode galat. Migrasi belum diterapkan ke Neon `dev` (P1001). T3 (tes celah) dan T4 (LoginPage) berjalan. Status fitur: dalam pengerjaan, belum [ada]. Rincian: bagian "Hasil T1 dan T2" di [rencana](rencana/2026-12-14-rate-limit-login.md).

> Update 2026-12-14 (v0.11.7): T3, T4, T5 selesai (belum di-commit; 2680 tes lulus; uji Postgres di Neon `dev` dan uji browser tertunda). Perubahan terhadap no. 1-8: (a) no. 2 / A3: baris dengan `terkunci_sampai <= now()` (kunci kedaluwarsa) memulai jendela baru (`jumlah = 1`), hasil perbaikan temuan review no. 1; (b) frontend: 429 ditangani sebelum cabang password salah, pesan "Terlalu banyak percobaan login. Silakan coba lagi dalam sekitar N menit." (N = max(1, ceil(detik/60)); tanpa angka -> "...Silakan coba lagi nanti."), tombol "Masuk" nonaktif + "Memproses..." selama request (`LoginPage.jsx`, `api.js`: `TOO_MANY_REQUESTS_MESSAGE`, `getRetryAfterSeconds`, `ApiError.retryAfter`). Temuan review no. 3-5 (XFF Render, pemulihan admin tunggal terkunci, klik berulang saat terkunci) menunggu keputusan pemilik. Rincian: bagian "Hasil T3, T4, T5" di [rencana](rencana/2026-12-14-rate-limit-login.md).

1. Ambang (A1): `ui` (username+IP) 5 gagal / 15 menit -> kunci 15 menit; `ip` 20 / 15 menit -> kunci 15 menit; `u` (username) 30 / 60 menit -> kunci 30 menit. Percobaan ke-(batas+1) sudah 429.
2. Pencatatan (A2-A3): satu `INSERT ... ON CONFLICT ... RETURNING` atomik sebelum `findUnique` dan bcrypt; waktu dari `now()` DB.
3. Normalisasi kunci: username `trim().toLowerCase()`; IPv4 apa adanya, `::ffff:a.b.c.d` -> IPv4, IPv6 -> prefiks /64; IP tidak diketahui -> tanpa kunci `ip`/`ui`. Kunci = HMAC-SHA256 dengan kunci turunan `JWT_SECRET`; username/IP mentah tidak disimpan.
4. IP klien (A11): Vercel `x-vercel-forwarded-for`, lalu `x-real-ip`, lalu entri pertama `x-forwarded-for`; Render entri pertama `x-forwarded-for` (risiko diterima, Q10); lokal `req.socket.remoteAddress`. Tanpa `trust proxy` global.
5. Gagal biasa (password salah, user tidak ada, nonaktif, body salah tipe) dihitung sama dan tetap dibalas 200 `{ success: false }` (A7, A9).
6. Login sukses: baris `ui` dihapus; `ip` dan `u` dikurangi 1 (minimal 0) (A6). Reset password admin menghapus baris milik username itu (A12).
7. Fail-open (A10): galat limiter -> login diproses tanpa limit + `console.error` tanpa username/IP.
8. Pembersihan (A13): baris tidak terkunci yang tidak diperbarui > 24 jam, peluang ~2% per login.

Endpoint (tanpa route baru; `ROUTES` tidak berubah):

| Method | Path | Akses | Perubahan usulan | Status |
| --- | --- | --- | --- | --- |
| POST | `/api/login` | publik | Baru: 429 `{ success: false, error: "Too many login attempts. Please try again later.", retryAfter }` + header `Retry-After` (detik, minimal 1). Respons lain tidak berubah | [rencana] |
| POST | `/api/users/:id/reset-password` | admin | Efek samping: membuka kunci login user; respons tidak berubah, tetap 200 bila tabel belum ada | [rencana] |
| (CORS) | semua | - | `exposedHeaders: ["Retry-After"]` | [rencana] |

Model data usulan `LoginAttempt` (tabel `login_attempts`, migrasi aditif `20261217090000_login_attempts`, tanpa relasi):

| Kolom | Prisma | Tipe | Batasan |
| --- | --- | --- | --- |
| `kunci` | `kunci` | VARCHAR(64) PK | hex HMAC; CHECK panjang 64 |
| `jenis` | `jenis` | VARCHAR(8) | CHECK `ui`/`ip`/`u` |
| `username_hash` | `usernameHash` | VARCHAR(64) NULL | INDEX; NULL untuk `ip` |
| `jumlah_gagal` | `jumlahGagal` | INT | CHECK `>= 0` |
| `jendela_mulai` | `jendelaMulai` | TIMESTAMP(3) | |
| `terkunci_sampai` | `terkunciSampai` | TIMESTAMP(3) NULL | |
| `diperbarui_pada` | `diperbaruiPada` | TIMESTAMP(3) DEFAULT now() | INDEX |

Halaman frontend: `LoginPage.jsx` menangani 429 sebelum cabang "password salah" ("Terlalu banyak percobaan login. Silakan coba lagi dalam sekitar N menit."), tombol "Masuk" nonaktif selama request; `api.js` menerjemahkan pesan 429.

## 2. Modul Member

### 2.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-10 | Admin melihat daftar pemain dengan filter `posisi`, `isActive`, `skillPot`, `search` (nama). Urutan: skillPot, posisiDefault, nama. | BR-04 | [ada] |
| FR-11 | Admin menambah dan mengubah pemain: `nama`, `noHp`, `tglBergabung`, `posisiDefault`, `skillPot`, `isActive`. | BR-04 | [ada] |
| FR-12 | Hapus pemain bersifat soft delete (`isActive = false`). | BR-04 | [ada] |
| FR-13 | Statistik pemain aktif: total, jumlah per posisi, jumlah per pot. | BR-04 | [ada] |
| FR-14 | Data pemain terhubung ke akun user (satu member satu akun) dengan tampilan khusus member (profil, poin). | BR-05 | [ada] (branch `feat/member-f2`, belum di-merge; poin menyusul di F4). Riwayat: [rencana] v0.3 |
| FR-15 | Member melihat profil sendiri. | BR-05 | [ada] (branch `feat/member-f2`, belum di-merge: data diri termasuk `noHp` sendiri + riwayat event dan tim, hanya baca). Riwayat: [rencana] v0.3 |
| FR-17 | Admin membuat akun member untuk pemain (`mustChangePassword = true`), menghubungkan / melepas akun dan pemain. | BR-03, BR-05 | [ada] (branch `feat/member-f2`) |
| FR-18 | Menonaktifkan pemain ikut menonaktifkan akun terkait (satu transaksi); mengaktifkan kembali pemain tidak mengaktifkan akun. Admin tidak bisa menonaktifkan pemain yang terhubung ke akunnya sendiri (400). | BR-04, BR-05 | [ada] (branch `feat/member-f2`) |
| FR-16 | Member (non-admin) dapat melihat daftar/detail pemain dan statistik tanpa `noHp`; tambah/ubah/hapus hanya admin (tombol aksi disembunyikan di UI untuk member). | BR-02, BR-04 | [ada] (branch `feat/auth-f1`) |

### 2.2 Aturan validasi (`playerService.validatePlayerData`)

1. `nama` wajib (bila dikirim) dan tidak boleh kosong setelah trim.
2. `posisiDefault` harus salah satu `GK`, `DEF`, `MID`, `FW`.
3. `skillPot` 1 sampai 5; default 1.
4. `noHp` opsional, unik; format regex `^(08|\+62)\d{8,12}$` (contoh dummy: `081234567890`).
5. Pesan galat digabung dengan koma dan dikembalikan sebagai 400.
6. (v0.4) `isActive: false` lewat `PUT` atau `DELETE` untuk pemain yang terhubung ke akun admin yang sedang login -> 400 `"You cannot deactivate the player linked to your own account."`.
7. (v0.4) Buat akun pemain: `username` dan `password` mengikuti aturan 1.2c; pemain harus ada (404), aktif (400), belum punya akun (409); username unik (409).

### 2.3 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/players` | member | query: `posisi`, `isActive`, `skillPot`, `search` | `{ data: Player[] }` | [ada] |
| GET | `/api/players/:id` | member | | `{ data: Player }`; 404 bila tidak ada | [ada] |
| POST | `/api/players` | admin | `{ nama, noHp?, tglBergabung, posisiDefault, skillPot?, isActive? }` | 201 `{ data: Player }` | [ada] |
| PUT | `/api/players/:id` | admin | field yang sama (parsial) | `{ data: Player }` | [ada] |
| DELETE | `/api/players/:id` | admin | | `{ success: true }` (soft delete) | [ada] |
| GET | `/api/players-stats` | member | | `{ data: { total, byPosition, byPot } }` | [ada] |

Perubahan dan endpoint baru v0.4 (F2, branch `feat/member-f2`):

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/players` | member | sama | untuk admin tiap pemain ditambah `account: { userId, username, isActive } \| null`; member tidak menerima `account` maupun `noHp` | [ada] (diubah v0.4) |
| PUT | `/api/players/:id` | admin | sama | `isActive: false` ikut menonaktifkan akun terkait; 400 bila pemain milik akun sendiri | [ada] (diubah v0.4) |
| DELETE | `/api/players/:id` | admin | | sama; akun terkait ikut nonaktif; 400 bila pemain milik akun sendiri | [ada] (diubah v0.4) |
| POST | `/api/players/:id/account` | admin | `{ username, password }` | 201 `{ data: User publik }` (`role: "user"`, `playerId`, `mustChangePassword: true`); 404 / 400 / 409 | [ada] (baru v0.4) |
| GET | `/api/me/profile` | member (diri sendiri, `playerId` dari DB) | | `{ data: { id, nama, noHp, tglBergabung, posisiDefault, skillPot, isActive, events: [{ eventId, judul, tglEvent, status, posisiUntukEvent, tim: { teamNumber, teamColor, posisi } \| null }] } }` urut `tglEvent` terbaru; `{ data: null }` bila akun tidak terhubung ke pemain | [ada] (baru v0.4) |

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
| Relasi | `participants` (EventParticipant[]), `assignments` (TeamAssignment[]), `user` (User?, v0.4) | |

### 2.5 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `PlayerManagementPage.jsx` | `/players` | Daftar, filter, statistik, form tambah/ubah, nonaktifkan pemain (aksi ubah hanya untuk admin sejak v0.2). v0.4 (admin): info akun per pemain (username, aktif/nonaktif atau "Belum punya akun"), tombol "Buat akun" (modal username + password awal), konfirmasi nonaktif menyebut akun ikut nonaktif |
| `ProfilePage.jsx` (v0.4) | `/profile` (menu "Profil Saya") | Akun, data pemain sendiri termasuk `noHp`, riwayat event (judul, tanggal, status, posisi, tim), form ganti password |

### 2.6 Catatan

1. `search` memakai `contains` Prisma tanpa `mode: "insensitive"`; di PostgreSQL pencarian peka huruf besar/kecil.
2. Sejak v0.2 `PUT /api/players/:id` bersifat parsial sungguhan: field yang tidak dikirim (mis. `noHp`) tidak lagi terhapus (temuan review, dites `partialUpdate.test.js`).
3. (v0.4) Perlu keputusan pemilik (temuan review F2): admin A boleh menonaktifkan pemain yang terhubung ke akun admin B, dan akun B ikut nonaktif.

## 3. Modul Event fun football

### 3.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-20 | Admin membuat, mengubah, menghapus event: `judul`, `tglEvent`, `jumlahTim`, `formasi`, `notes`. Status awal `draft`. | BR-09 | [sebagian] (nilai poin belum ada). Update 2026-12-12: [rencana] F3 untuk field `jenis`, `nilaiPoin`, `kuota`, `batasDaftar`, status `open`/`closed` (rencana F3 `rencana/2026-12-12-pendaftaran-event.md`). **Update 2026-12-13: [ada] (branch `feat/event-f3`, `5d86634`, `a163ffd`)**: field `jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`, `status` (`draft`/`open`/`closed`/`completed`); formasi dipilih dari dropdown |
| FR-21 | Formasi `DEF-MID-FW` di-parse menjadi `jumlahGk` (selalu 1), `jumlahDef`, `jumlahMid`, `jumlahFw`. | BR-10 | [ada] |
| FR-22 | Validasi kecukupan peserta per posisi terhadap formasi x jumlah tim (`formationService.validateParticipants`). | BR-10 | [sebagian] (fungsi ada dan dites, belum dipanggil endpoint mana pun). Update 2026-12-12: [rencana] F3, cek kuota saat daftar dan tambah/pindah peserta (`hitungKuota`, rencana F3 `rencana/2026-12-12-pendaftaran-event.md`). **Update 2026-12-13: [ada] (branch `feat/event-f3`)**: `registrationService.hitungKuota` dipakai saat daftar, tambah/pindah peserta oleh admin, dan `GET /quota`; `validateParticipants` tetap tidak dipanggil endpoint |
| FR-23 | Admin menambah, mengubah posisi, dan menghapus peserta event (satu pemain satu kali per event). Posisi default = `posisiDefault` pemain. | BR-06, BR-11 | [sebagian] (oleh admin, tanpa cek kuota). Update 2026-12-12: [rencana] F3, admin memakai cek kuota yang sama dan tidak boleh melebihi kuota; cek peserta milik `eventId` (rencana F3 `rencana/2026-12-12-pendaftaran-event.md`). **Update 2026-12-13: [ada] (branch `feat/event-f3`)**: cek kuota dalam transaksi + lock, pemain nonaktif ditolak, peserta harus milik `eventId` di path (404), duplikat 409; admin tidak terikat status/batas daftar (pertanyaan terbuka (b)) |
| FR-24 | Member mendaftar sendiri dengan memilih posisi; ditolak bila kuota posisi penuh; member dapat membatalkan. | BR-06, BR-11 | [ada] (branch `feat/event-f3`, belum di-merge; `5d86634`, `5d463c2`). Riwayat: [rencana] v0.5 |
| FR-25 | Drawing tim per event dari peserta (lihat Modul 6, FR-61). | BR-12 | [ada]. Update 2026-12-13: [rencana] F5a (disetujui), halaman `/events/:id/tim` dengan pratinjau tim + cadangan, acak ulang dari peserta event (rencana F5 `rencana/2026-12-13-drawing-jadwal-statistik.md`). **Update 2026-12-13 (v0.10): [ada] di branch `feat/teams-f5a` (`aa64523`, `4ed9c76`, `66a34ce`), belum di `main`**; rincian 3.10 |
| FR-26 | Simpan hasil drawing ke `TeamAssignment` dan ubah status event menjadi `completed`. | BR-12, BR-16 | [sebagian] (endpoint ada, belum dipanggil frontend). Update 2026-12-13: dalam transaksi dengan lock baris event (`a163ffd`); event non-football 400; pemanggilan dari UI ditunda ke F5. Update 2026-12-13: [rencana] F5a (disetujui): dipanggil dari `/events/:id/tim`, validasi body ketat, status `draft`/`open` -> `closed` (bukan lagi `completed`; keputusan `keputusan/2026-12-13-status-setelah-simpan-tim.md`). **Update 2026-12-13 (v0.10): [ada] di branch `feat/teams-f5a`**: dipanggil dari `/events/:id/tim` dengan dialog konfirmasi, validasi setelah `lockEvent` (3.10 no. 3); aturan simpan diusulkan di `keputusan/2026-12-13-aturan-simpan-tim.md`. Update v0.11.17: [rencana riwayat event](rencana/2026-12-14-riwayat-event.md) (usulan, menunggu Q1-Q12; koreksi v0.11.18: disetujui pemilik 2026-12-14) tidak mengubah `save-teams`; tim tersimpan akan ikut ditampilkan di halaman detail `/events/:id` (baca saja). Status tidak berubah. Update v0.11.18: halaman detail menampilkan tim tersimpan (branch, belum di-commit); `save-teams` tidak berubah |
| FR-27 | Daftar event dengan filter `status` dan paginasi (`limit` default 20, `offset`), urut `tglEvent` desc; detail event berisi peserta dan tim. | BR-16 | [sebagian] (belum ada pencarian, jadwal, skor, statistik). Update 2026-12-13 (F3): filter `jenis` ditambah, `limit` dibatasi 1..100, draft disembunyikan dari non-admin. Update 2026-12-13 (v0.10.5): jadwal/skor/statistik per event direncanakan lewat `GET /api/events/:id/pertandingan` dan halaman `/events/:id/pertandingan` (F5b, menunggu); pencarian tetap F5c. Update v0.11.17 (direncanakan, [rencana riwayat event](rencana/2026-12-14-riwayat-event.md), usulan, menunggu Q1-Q12; koreksi v0.11.18: disetujui pemilik 2026-12-14): temuan: UI daftar event tidak mengirim `limit`/`offset` dan mengabaikan `pagination`, jadi hanya 20 event terbaru yang pernah tampil; urutan tanpa pemutus seri. Usulan tanpa migrasi dan tanpa route baru: parameter baru `q` (judul/`jenisKegiatan`, maks. 100), `pemain` (hanya `player.nama`, maks. 60), `dari`/`sampai` (`YYYY-MM-DD`, WIB, inklusif), `waktu` (`lalu`/`akan`), `urut` (`terbaru`/`terlama`, urutan kedua `id`); semua lewat `where.AND` dengan `NOT draft` untuk non-admin; respons tetap `{ events, pagination }`; 6 pesan galat 400 baru. UI: panel pencarian, filter di URL, paginasi; halaman detail `/events/:id` dari `GET /api/events/:id`, `/pertandingan`, `/dokumentasi`. Status tetap [sebagian]. Update v0.11.18: T1-T6 selesai di `feat/riwayat-event` (belum di-commit), kontrak di 3.14; tahun `dari`/`sampai` dibatasi 1900-2999; NUL ditolak; tetap [sebagian] sampai merge |
| FR-28 | Jumlah pertandingan dan jadwal (Tim A vs Tim B). | BR-13 | **[ada]** (v0.11.5, 2026-12-14: di `main` lewat PR #21 `61721d9`; kontrak di 3.11; verifikasi prod tertunda: migrasi di DB prod, uji browser). Riwayat: [rencana]. Update 2026-12-13: diusulkan di F5b (tabel `pertandingan`), belum disetujui (rencana F5 `rencana/2026-12-13-drawing-jadwal-statistik.md`). Update 2026-12-13 (v0.10.5): rincian di `rencana/2026-12-13-pertandingan-f5b.md` (menunggu): tabel `pertandingan` (`urutan`, `tim_a`, `tim_b`, `waktu_mulai?`, status `terjadwal`/`selesai`), jadwal manual + `POST /api/events/:id/pertandingan/round-robin`, aturan A1-A3, guard 409 A13-A15. Update 2026-12-13 (v0.10.6): disetujui pemilik (semua default Q1-Q13); tetap [rencana]. Update 2026-12-13 (v0.10.7): endpoint jadwal (manual, round robin, ubah, hapus) dibuat di branch `feat/pertandingan-f5b` commit lokal `faeeffa`, belum di `main`; kontrak di 3.11; tetap [rencana] sampai merge |
| FR-29 | Input statistik: skor, pencetak gol, assist, kartu kuning, kartu merah, MOTM. | BR-14 | **[ada]** (v0.11.5, 2026-12-14: di `main` lewat PR #21 `61721d9`; kontrak di 3.11; verifikasi prod tertunda: migrasi di DB prod, uji browser; keputusan pemilik soal `tglEvent` setelah statistik dan statistik pemain absen masih terbuka). Riwayat: [rencana]. Update 2026-12-13: diusulkan di F5b (`statistik_pertandingan`, `events.motm_player_id`), belum disetujui; apakah statistik memberi poin ditunda ke perencanaan F5b. Update 2026-12-13 (v0.10.5): usulan diganti `kejadian_pertandingan` (satu baris per gol/kartu, gol bunuh diri, skor dihitung dari gol) dan `motm_event` (tanpa kolom baru di `events`); statistik pribadi di `GET /api/me/profile`; default Q1 tidak memberi poin; rincian `rencana/2026-12-13-pertandingan-f5b.md` (menunggu). Update 2026-12-13 (v0.10.6): F5b disetujui pemilik; Q1 diputuskan tidak memberi poin (`keputusan/2026-12-13-statistik-pertandingan.md`); tetap [rencana]. Update 2026-12-13 (v0.10.7): endpoint kejadian, MOTM, dan statistik di `GET /api/me/profile` dibuat di `faeeffa` (lokal, belum di `main`); kontrak di 3.11; tetap [rencana] sampai merge |
| FR-30 | Simpan link dokumentasi event (foto/video). | BR-15 | **[ada]** (v0.11.5, 2026-12-14: di `main` lewat PR #22 `c2260bc`; kontrak di 3.12; verifikasi prod tertunda: migrasi di DB prod, uji DB dev, uji browser). Riwayat: [rencana]. Update 2026-12-13: diusulkan di F5c (`dokumentasi_event`; hanya `https`, maks. 2048, tanpa upload), belum disetujui. Update 2026-12-14 (v0.11): rencana rinci `rencana/2026-12-14-link-dokumentasi-event.md` **disetujui** pemilik (semua default Q1-Q11; `keputusan/2026-12-14-link-dokumentasi-event.md`): tabel baru `dokumentasi_event` (migrasi aditif `20261216090000_dokumentasi_event`, FK CASCADE), `GET/POST /api/events/:id/dokumentasi` dan `PUT/DELETE /api/events/:id/dokumentasi/:dokumentasiId` (tulis admin, baca semua user login, draft 404 untuk member), hanya `https`, maks. 20 link per event, URL duplikat 409, tidak terkunci setelah konfirmasi, halaman `/events/:id/dokumentasi`; branch `feat/dokumentasi-event` (bertumpuk dari F5b); T1 mulai. Update 2026-12-14 (v0.11.1): T1 selesai (belum di-commit): model `DokumentasiEvent`, migrasi `20261216090000_dokumentasi_event` dibuat offline (CREATE TABLE, UNIQUE `event_id`+`url`, INDEX `event_id`+`urutan`, FK CASCADE, 5 CHECK; tanpa ALTER tabel lama) **belum diterapkan ke DB dev** (P1001); `services/dokumentasiService.js` fungsi murni validasi + `MSG` 11 kunci, validasi URL lebih ketat dari rencana (awalan persis `https://` huruf kecil, backslash dan karakter zero-width/bidi/kontrol ditolak, string mentah > 8192 ditolak; judul tanpa newline). Endpoint belum ada (T2). Tetap [rencana] sampai merge. Update 2026-12-14 (v0.11.2): T2 selesai (belum di-commit): 4 endpoint ada di `server.js`, kontrak final di 3.12; CHECK `url` di migrasi dikoreksi menjadi `~ '^https://'` (peka huruf besar, sama dengan service); migrasi masih belum diterapkan ke DB dev (P1001). Tetap [rencana] sampai merge. Update 2026-12-14 (v0.11.3): T3 selesai (251 tes celah, tanpa bug fitur; temuan (a) dan (b) sedang diperbaiki api-dev) dan T4 selesai (halaman `/events/:id/dokumentasi`, tautan di 3 halaman, lint/build lulus; belum uji browser); lihat 3.12 no. 6-7. Tetap [rencana] sampai merge |
| FR-31 | Nilai poin per event. | BR-09, BR-07 | [rencana]. Update 2026-12-13: [sebagian], `nilaiPoin` disimpan (branch `feat/event-f3`); sama dengan FR-50. Update 2026-12-13 (v0.8): [ada] (branch `feat/points-f4`), poin diberikan saat konfirmasi kehadiran |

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

### 3.2a Alur pengguna (v0.6, F3, branch `feat/event-f3`)

Admin:

1. Di `/events`, daftar event bisa difilter per status dan jenis.
2. "Buat Event" / ubah: isian `judul`, `tglEvent` (`datetime-local`), jenis (Fun football / Non-football; dikunci bila event sudah punya peserta), nilai poin, status, batas daftar; football: formasi (dropdown dari `/api/config/formations`) + editor config tim; non-football: jenis kegiatan dan kuota (kosong = tanpa batas).
3. "Simpan": event disimpan dulu (`POST`/`PUT /api/events`), lalu config tim (`POST /api/config`, hanya football). Bila config gagal: pesan "Event tersimpan, tetapi konfigurasi tim gagal disimpan." (`01f49fc`).
4. Tombol cepat "Buka pendaftaran" (status `draft`/`closed` -> `open`) dan "Tutup pendaftaran" (`open` -> `closed`) memanggil `PUT /api/events/:id` dengan `{ status }`.
5. Kelola peserta: ringkasan kuota (`GET /quota`), tambah peserta dengan posisi, pindah posisi, hapus; ditolak 409 bila posisi/event penuh.

Member:

1. Di `/events` member hanya melihat event non-draft. Untuk event `open`, panel pendaftaran memuat `GET /api/events/:id/quota` (sisa kuota per posisi / total, status pendaftaran, pendaftaran sendiri).
2. Football: pilih posisi (GK/DEF/MID/FW) lalu "Daftar" (`POST /registration`, `{ posisi }`); non-football: "Daftar" tanpa posisi.
3. "Batal" (`DELETE /registration`) selama pendaftaran terbuka.
4. Di `/profile`, riwayat event menampilkan jenis event dan tombol "Batalkan" bila `pendaftaranTerbuka`.
5. Akun yang tidak terhubung ke pemain tidak bisa mendaftar (400 `"Your account is not linked to a player."`).

Tanggal: frontend mengubah nilai `datetime-local` (waktu lokal browser) ke ISO/UTC saat mengirim, dan menampilkan tanggal dalam waktu lokal (`5d463c2`). Event lama yang dibuat form lama tampil bergeser (pertanyaan terbuka (a) di rencana F3).

### 3.3 Aturan validasi (`eventService.validateEventData`)

1. `judul` wajib bila dikirim, maksimal 200 karakter.
2. `jumlahTim` 2 sampai 10.
3. `formasi` harus 3 bagian angka non-negatif dipisah `-` (contoh `4-4-2`).
4. Tambah peserta: pemain harus ada; pasangan (`eventId`, `playerId`) unik.

### 3.3a Aturan validasi event (v0.6, F3, `eventService.normalizeEventInput` / `eventServiceValidate`)

Semua galat validasi digabung dengan koma, 400.

1. `judul` wajib saat buat, tidak boleh kosong, maksimal 200 karakter.
2. `tglEvent` wajib saat buat; harus `Date` atau string berawalan `YYYY-MM-DD` yang valid (angka/timestamp ditolak).
3. `jenis`: `football` (default) atau `non_football`. Tidak bisa diubah bila event sudah punya peserta (409).
4. `status`: `draft` (default saat buat), `open`, `closed`, `completed`. Admin boleh mengisi status apa pun.
5. `nilaiPoin`: bilangan bulat 0..100000 (default 0).
6. Football: `formasi` dan `jumlahTim` (2..10) wajib (dari body atau data tersimpan); `kuota` dan `jenisKegiatan` disimpan `null`.
7. Non-football: `jenisKegiatan` wajib (maks. 100 karakter); `kuota` opsional, bilangan bulat 1..10000 atau kosong/`null` (= tanpa batas); `formasi`, `jumlahTim`, `jumlahDef`, `jumlahMid`, `jumlahFw` disimpan `null` (nilai di body diabaikan, tidak divalidasi).
8. `batasDaftar` opsional (kosong/`null` = pakai `tglEvent`); format sama dengan `tglEvent`; harus <= `tglEvent` (400 `"batasDaftar must be on or before tglEvent"`). Pada update hanya dicek bila salah satu tanggal berubah.
9. Update yang MENURUNKAN kapasitas (per posisi, total, atau `kuota`) di bawah jumlah peserta terdaftar -> 409 (`assertPenguranganKuota`). Perubahan yang tidak menurunkan kapasitas selalu lolos, termasuk untuk event lama yang sudah over-kuota.
10. `GET /api/events`: `status` dan `jenis` harus nilai yang valid (400); `limit` 1..100 (default 20), `offset` >= 0.

### 3.3b Aturan pendaftaran dan kuota (v0.6, `services/registrationService.js`)

1. Pendaftaran terbuka (`cekPendaftaranTerbuka`) bila: status `open`; waktu sekarang < `batasDaftar ?? tglEvent`; dan (football) belum ada `TeamAssignment` tersimpan. Aturan sama berlaku untuk batal oleh member. Mengacak tanpa menyimpan tidak menutup pendaftaran.
2. Kuota football per posisi = formasi x `jumlahTim` (GK = 1 x `jumlahTim`); total = jumlah pemain formasi x `jumlahTim`. Non-football: `kuota` (`null` = tanpa batas).
3. Posisi football: `posisi` dari body, atau `posisiDefault` pemain bila kosong; harus GK/DEF/MID/FW (400). Non-football: posisi `null`.
4. Daftar, batal, tambah peserta, pindah posisi, ubah event, dan simpan hasil drawing berjalan di dalam `prisma.$transaction` (`TX_OPTIONS`) yang lebih dulu mengunci baris event dengan `SELECT id FROM events WHERE id = $1 FOR UPDATE`. Hapus peserta oleh admin tidak memakai transaksi/lock.
5. Pemain nonaktif tidak bisa didaftarkan (400), baik oleh member maupun admin.
6. Admin (tambah/pindah peserta) tidak terikat status/batas daftar, tetapi terikat kuota (409 bila penuh). Peserta di path harus milik `eventId` (404).
7. `didaftarkanOleh`: `self` untuk pendaftaran member, `admin` untuk tambah oleh admin.
8. P2002 (unik `eventId`+`playerId`) -> 409 `"Already registered"`; P2028 -> 503.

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
| POST | `/api/events/:id/randomize` | admin | | `{ data: { teams } }`. v0.10: `{ data: { teams, cadangan } }` (3.10) | [ada] |
| POST | `/api/events/:id/save-teams` | admin | `{ teams }` | `{ data: assignments[], success: true }`. v0.10: `data` = format `GET /teams` (3.10) | [ada] |
| GET | `/api/events/:id/teams` | member | | `{ data: teams[] }` (`[{ teamNumber, teamColor, players: { GK, DEF, MID, FW: [{ id, nama, skillPot }] } }]`) | [ada] |
| GET | `/api/config/formations` | publik | | `{ data: [{ value, label, total }] }` (9 formasi, termasuk `2-3-1` dan `2-2-1`) | [ada] |
| GET | `/api/config/colors` | publik | | `{ data: TeamColor[] }` aktif, urut `displayOrder` | [ada] |
| GET | `/api/config/positions` | publik | | `{ data: [{ value: GK/DEF/MID/FW, label }] }` | [ada] |

### 3.4a Endpoint v0.6 (F3, branch `feat/event-f3`)

Perubahan endpoint lama dan endpoint baru. Galat umum: 400 validasi, 401/403 auth, 404 `"Event not found"`, 503 `"Server is busy, please try again."` (P2028) untuk endpoint bertransaksi.

| Method | Path | Akses | Request | Response | Kode galat khusus | Status |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/events` | member | query `status`, `jenis`, `limit` (1..100, default 20), `offset` | sama seperti 3.4; Event memuat field F3; non-admin tanpa event `draft` | 400 `status`/`jenis` tidak valid | [ada] (diubah v0.6) |
| GET | `/api/events/:id` | member | | sama seperti 3.4 | 404 untuk draft bila non-admin | [ada] (diubah v0.6) |
| POST | `/api/events` | admin | `{ judul, tglEvent, jenis?, status?, nilaiPoin?, batasDaftar?, notes?, formasi, jumlahTim }` (football) atau `{ ..., jenis: "non_football", jenisKegiatan, kuota? }` | 201 `{ data: Event }` | 400 (aturan 3.3a) | [ada] (diubah v0.6) |
| PUT | `/api/events/:id` | admin | field parsial yang sama | `{ data: Event }` | 404; 400; 409 ganti `jenis` padahal ada peserta; 409 kapasitas turun di bawah peserta; 503 | [ada] (diubah v0.6) |
| GET | `/api/events/:id/participants` | member | | `{ data: EventParticipant[] (+player, tanpa noHp untuk non-admin) }` | 404 untuk draft bila non-admin | [ada] (diubah v0.6) |
| POST | `/api/events/:id/participants` | admin | `{ playerId, posisiUntukEvent? }` | 201 `{ data: EventParticipant (+player) }`, `didaftarkanOleh: "admin"` | 404 event/pemain; 409 `"Player is already a participant in this event"`; 400 pemain nonaktif / posisi tidak valid / formasi tidak valid; 409 `"Event quota is full."` / `"Position <POS> is full."`; 503 | [ada] (diubah v0.6) |
| PUT | `/api/events/:eventId/participants/:participantId` | admin | `{ posisiUntukEvent }` | `{ data: EventParticipant (+player) }` | 404 `"Participant not found"` (termasuk bukan milik `eventId`); 400 `"Positions are only used for football events."` / posisi tidak valid; 409 posisi penuh; 503 | [ada] (diubah v0.6) |
| DELETE | `/api/events/:eventId/participants/:participantId` | admin | | `{ success: true }` | 404 bila peserta bukan milik `eventId` | [ada] (diubah v0.6) |
| GET | `/api/events/:id/quota` | member | | `{ data: { eventId, jenis, status, batasDaftar (= batasDaftar ?? tglEvent), kuota: { total, terisi, sisa, perPosisi }, statusPendaftaran: { terbuka, alasan? }, terdaftarSaya: { posisi, didaftarkanOleh } \| null } }`. Football: `perPosisi = { GK, DEF, MID, FW: { kuota, terisi, sisa } }`; non-football: `perPosisi: null`, `total`/`sisa` `null` = tanpa batas. Tidak memuat data peserta lain | 404 (termasuk draft untuk non-admin) | [ada] (baru v0.6) |
| POST | `/api/events/:id/registration` | member (diri sendiri) | `{ posisi? }` (football; kosong = `posisiDefault`); `playerId` di body diabaikan | 201 `{ data: EventParticipant (+player) }`, `didaftarkanOleh: "self"` | 400 `"Your account is not linked to a player."`, pemain nonaktif, posisi tidak valid; 404 event/pemain; 409 `"Registration for this event is not open."`, `"The registration deadline has passed."`, `"Teams for this event have already been drawn."`, `"Already registered"`, `"Event quota is full."`, `"Position <POS> is full."`; 503 | [ada] (baru v0.6) |
| DELETE | `/api/events/:id/registration` | member (diri sendiri) | | `{ success: true }` | 400 akun tidak terhubung; 404 event / `"You are not registered for this event."`; 409 pendaftaran tidak terbuka / batas lewat / tim sudah diacak; 503 | [ada] (baru v0.6) |
| POST | `/api/events/:id/randomize` | admin | | `{ data: { teams } }` | 400 `"Team drawing is only available for football events."`; 400 formasi/jumlah tim tidak valid | [ada] (diubah v0.6). Diubah v0.10, lihat 3.10 |
| POST | `/api/events/:id/save-teams` | admin | `{ teams }` | `{ data: assignments[], success: true }`; status event -> `completed` | 400 `"Invalid teams data."`, non-football; 503 | [ada] (diubah v0.6: transaksi + lock). Diubah v0.10 (status -> `closed`, validasi ketat, respons format `GET /teams`), lihat 3.10 |
| GET | `/api/events/:id/teams` | member | | sama seperti 3.4 | 404 untuk draft bila non-admin | [ada] (diubah v0.6) |

Perubahan `GET /api/me/profile` (v0.6): setiap item `events` ditambah `jenis` dan `pendaftaranTerbuka` (boolean, aturan 3.3b no. 1); `posisiUntukEvent` bisa `null` (non-football).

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

**Update v0.6 (F3, migrasi `20261213090000_event_registration`, aditif, branch `feat/event-f3`)**

`Event` (tabel `events`):

| Field | Tipe | Keterangan |
| --- | --- | --- |
| id | Int, PK | |
| judul | String | |
| tglEvent | DateTime (`tgl_event`) | Disimpan UTC |
| jenis | String, default `"football"` | `football` / `non_football`; index `events_jenis_idx` |
| jenisKegiatan | String? (`jenis_kegiatan`) | Non-football, mis. "Touring" |
| nilaiPoin | Int, default 0 (`nilai_poin`) | 0..100000; dipakai pemberian poin di F4 |
| kuota | Int? | Non-football; `null` = tanpa batas; 1..10000 |
| batasDaftar | DateTime? (`batas_daftar`) | `null` = sampai `tglEvent` |
| jumlahTim | Int? (`jumlah_tim`) | Football saja (sebelumnya wajib) |
| formasi | String? | Football saja (sebelumnya wajib) |
| jumlahGk | Int, default 1 | |
| jumlahDef, jumlahMid, jumlahFw | Int? | Football saja (sebelumnya wajib) |
| status | String, default `draft` | `draft`, `open`, `closed`, `completed` |
| notes | String? | |
| createdAt, updatedAt | DateTime | |

`EventParticipant` (tabel `event_participants`): `id`, `eventId`, `playerId`, `posisiUntukEvent` (String?, `null` untuk non-football),
`didaftarkanOleh` (String, default `"admin"`, `admin` / `self`, kolom `didaftarkan_oleh`), `createdAt`; unique (`eventId`, `playerId`).

Dampak data lama: event lama `jenis = 'football'`, `nilai_poin = 0`; peserta lama `didaftarkan_oleh = 'admin'`; status tidak berubah.
Migrasi dibuat offline dan wajib diuji pemilik (checklist deploy F3 di rencana).

### 3.6 Halaman frontend

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `EventManagementPage.jsx` | `/events` | Daftar event, form buat/ubah event (`EventFormPage`), kelola peserta, tombol acak (sejak v0.2 tombol buat/ubah/hapus/peserta/acak hanya untuk admin; member hanya melihat) |
| `ResultsPage.jsx` | `/results` | Menampilkan hasil pengacakan dan tombol acak ulang (acak ulang hanya untuk admin sejak v0.2) |

Perubahan v0.6 (F3, `5d463c2`, `01f49fc`):

| Halaman / modul | Route | Fungsi |
| --- | --- | --- |
| `EventManagementPage.jsx` (`EventFormPage`) | `/events` | Form event dengan jenis, jenis kegiatan, nilai poin, kuota, status, batas daftar, dropdown formasi; validasi klien (poin 0..100000, kuota 1..10000, batas daftar <= tanggal event) |
| `EventManagementPage.jsx` (daftar) | `/events` | Filter status dan jenis; tombol buka/tutup pendaftaran (admin); kelola peserta dengan ringkasan kuota (`QuotaSummary`) |
| `EventManagementPage.jsx` (`MemberRegistration`) | `/events` | Panel member: status pendaftaran, sisa kuota, pilih posisi, daftar / batal |
| `ProfilePage.jsx` | `/profile` | Riwayat event menampilkan jenis; tombol "Batalkan" selama pendaftaran terbuka |
| `api.js` | - | `getEventQuota`, `registerForEvent`, `cancelEventRegistration`; terjemahan pesan F3, 503, dan batas angka |

### 3.7 Catatan

1. Form event mengirim `formasi: "4-4-2"` tetap; tidak ada pilihan formasi di UI walaupun `/api/config/formations` tersedia.
   **Teratasi 2026-12-13 (`5d463c2`, branch `feat/event-f3`)**: dropdown formasi dari `/api/config/formations` (bentuk `{ value, label }`).
2. "Simpan & Acak" memakai pengacakan generik berbasis config, bukan peserta event.
3. `ResultsPage` membaca struktur generik (`players["#CLR"]`, `players["#GK"]`, nama sebagai string), sedangkan
   `/api/events/:id/randomize` mengembalikan `teamColor` di level tim dan `players.GK/DEF/MID/FW` berisi objek pemain.
   Hasil drawing per event kemungkinan tidak tampil dengan benar; tombol acak ulang di `/results` selalu memanggil `/api/randomize` generik.
   Update 2026-12-13: tetap terbuka, ditunda ke F5.
   Update 2026-12-13 (rencana F5a disetujui): diselesaikan lewat halaman `/events/:id/tim` (T4, T5); `ResultsPage` hanya untuk pengacakan generik.
   **Teratasi 2026-12-13 (`4ed9c76`, branch `feat/teams-f5a`)**: "Simpan & Randomize" menjadi "Simpan & Drawing tim" -> `/events/:id/tim`; `ResultsPage` hanya generik. Catatan no. 2 juga teratasi.
4. `/api/events/:id/save-teams` tidak dipanggil frontend, sehingga hasil drawing belum tersimpan dari UI.
   Update 2026-12-13: tetap terbuka, ditunda ke F5. Akibatnya penutupan pendaftaran otomatis karena "tim sudah diacak" baru terjadi bila hasil drawing disimpan lewat API.
   Update 2026-12-13 (rencana F5a): `save-teams` dipanggil dari UI (T4); ditemukan juga `{ teams: [] }` menghapus semua assignment dan men-set `completed`, `playerId`/duplikat/posisi tidak dicek, `P2003` menjadi 500 (diperbaiki T2).
   **Teratasi 2026-12-13 (`aa64523`, `4ed9c76`, `66a34ce`, branch `feat/teams-f5a`)**: dipanggil dari `/events/:id/tim`; validasi 3.10 no. 3.
5. `updateParticipant` dan `removeParticipant` tidak memeriksa bahwa peserta milik `eventId` di path.
   Masih terbuka per 2026-12-12 (temuan review F1 ditunda; dampak terbatas karena endpoint admin-only).
   **Teratasi 2026-12-13 (`5d86634`, branch `feat/event-f3`)**: peserta bukan milik `eventId` -> 404 `"Participant not found"`.
6. `POST /api/events/:id/randomize` membalas 500 untuk event yang tidak ditemukan (bukan 404).
   **Teratasi 2026-12-12** (commit `1e37d45`): `randomizerService` melempar `notFoundError`, endpoint membalas 404 (dites `randomizerErrors.test.js`).
7. (v0.6) Randomizer tetap membuang pemain yang melebihi kapasitas posisi (6.2 per event no. 3); event lama yang pesertanya melebihi kuota kehilangan pemain saat drawing. Pendaftaran baru tidak bisa melebihi kuota.
   Update 2026-12-13 (rencana F5a, T1): pemain tidak muat menjadi `cadangan` dan ditampilkan; `randomizeEvent` juga berhenti mengirim `noHp`.
   **Teratasi 2026-12-13 (`aa64523`, `66a34ce`, branch `feat/teams-f5a`)**.
8. (v0.6) Bila `POST /api/events` berhasil tetapi `POST /api/config` gagal, form tetap mode "buat"; simpan ulang membuat event kedua (pertanyaan terbuka (d) di rencana F3).
9. (v0.6) Zona waktu: event lama dari form lama menyimpan jam WIB sebagai UTC sehingga tampil +7 jam; event lama dengan jam tengah malam UTC menutup pendaftaran pukul 07:00 WIB (pertanyaan terbuka (a)).

### 3.8 Rencana F3 (disetujui 2026-12-12)

Rincian di `rencana/2026-12-12-pendaftaran-event.md`; keputusan: `keputusan/2026-12-12-pembukaan-pendaftaran.md`,
`keputusan/2026-12-12-pembatalan-pendaftaran.md`, `keputusan/2026-12-12-posisi-dan-kuota.md`. Belum ada di kode.

1. Model data (migrasi `20261213090000_event_registration`, aditif):
   1. `Event`: `jenis` (`football` default / `non_football`), `jenisKegiatan?`, `nilaiPoin` (default 0), `kuota?` (non-football, `null` = tanpa batas), `batasDaftar?`.
   2. `Event.jumlahTim`, `formasi`, `jumlahDef`, `jumlahMid`, `jumlahFw` menjadi nullable.
   3. `EventParticipant.posisiUntukEvent` nullable; `didaftarkanOleh` (`admin` default / `self`).
2. Status event: `draft` -> `open` -> `closed` -> `completed`. Pendaftaran tertutup otomatis bila `batasDaftar` atau `tglEvent` lewat atau hasil drawing tersimpan.
3. Endpoint direncanakan:

| Method | Path | Akses | Isi | Status |
| --- | --- | --- | --- | --- |
| POST | `/api/events/:id/registration` | member (diri sendiri) | Daftar; `playerId` dari akun, bukan body | [rencana] |
| DELETE | `/api/events/:id/registration` | member (diri sendiri) | Batal selama pendaftaran terbuka | [rencana] |
| GET | `/api/events/:id/quota` | member | Sisa kuota | [rencana] |
| POST / PUT | `/api/events`, `/api/events/:id` | admin | Field baru `jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`, `status` | [rencana] |
| POST / PUT / DELETE | peserta event | admin | Cek kuota dan cek peserta milik `eventId` | [rencana] |
| GET | `/api/events?jenis=&status=` | member | Filter jenis dan status | [rencana] |
| POST | `/api/events/:id/randomize` | admin | Event non-football -> 400 | [rencana] |

4. Ditunda ke F5: tampilan hasil drawing per event (catatan 3.7 no. 3) dan penyimpanan hasil drawing dari UI (catatan 3.7 no. 4).
5. Catatan 3.7 no. 1 (formasi tetap `"4-4-2"`) dan no. 5 (cek `eventId` peserta) direncanakan diperbaiki di F3 (T5, T2).
6. **Update 2026-12-13**: rencana F3 sudah diimplementasikan di branch `feat/event-f3` (s.d. `01f49fc`, 1018 tes lulus). Endpoint di tabel no. 3 kini [ada]; rincian di 3.3a, 3.3b, 3.4a, 3.5 (update v0.6) dan 3.6. Belum di-merge ke `main`; checklist deploy F3 di rencana.

### 3.9 Rencana F5 (F5a disetujui 2026-12-13)

Rincian di `rencana/2026-12-13-drawing-jadwal-statistik.md`; keputusan: `keputusan/2026-12-13-status-setelah-simpan-tim.md`,
`keputusan/2026-12-13-peserta-cadangan.md`, `keputusan/2026-12-13-branch-f5a-stacked.md`. Belum ada di kode.
Update 2026-12-13: F5a sudah diimplementasikan di branch `feat/teams-f5a`; kontrak akhir di 3.10 (tabel di bawah = rencana, disimpan sebagai riwayat).

1. F5a (disetujui, tanpa migrasi), endpoint direncanakan:

| Method | Path | Akses | Isi | Status |
| --- | --- | --- | --- | --- |
| POST | `/api/events/:id/randomize` | admin | `{ data: { teams, cadangan } }`, tanpa `noHp` | [rencana] |
| POST | `/api/events/:id/save-teams` | admin | Validasi ketat (tim tidak kosong, `playerId` peserta, tanpa duplikat, posisi valid; 400/409 bukan 500); status `draft`/`open` -> `closed` | [rencana] |
| GET | `/api/events/:id/teams` | member | Tidak berubah | [ada] |

2. Halaman direncanakan: `EventTeamsPage.jsx` di `/events/:id/tim` (admin: acak, pratinjau, cadangan, simpan); `EventManagementPage`, `ResultsPage`, `ProfilePage` disambungkan.
3. F5b (usulan, belum disetujui): tabel aditif `pertandingan`, `statistik_pertandingan`, kolom `events.motm_player_id`; `save-teams` 409 bila event sudah punya pertandingan. Pertanyaan "statistik memberi poin" ditunda ke perencanaan F5b.
4. F5c (usulan, belum disetujui): tabel `dokumentasi_event` (hanya `https`, maks. 2048, tanpa upload), pencarian riwayat, halaman detail event.

### 3.10 Implementasi F5a (v0.10, branch `feat/teams-f5a` s.d. `66a34ce`, belum di `main`)

> Update 2026-12-13 (v0.10.1): F5a sudah di `main` lewat PR #12 (`ce78924`; `origin/main` = `8eb8ca7`). Keterangan "belum di `main`" di bagian ini dan di FR-25, FR-26, FR-61 sudah usang. Sisa (uji browser, kunci acak/simpan setelah konfirmasi kehadiran, menu Results member) ada di [rencana penutupan](rencana/2026-12-13-penutupan-drawing-event.md) (menunggu persetujuan); status FR tidak berubah.

Commit: `aa64523` (api-dev), `4ed9c76` (web-dev), `fb19223` (penguji), `1eb8ee5` (web-dev, perbaikan review), `66a34ce` (api-dev, perbaikan review). Tanpa migrasi.

1. Endpoint:

| Method | Path | Akses | Request | Response | Galat | Status |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/events/:id/randomize` | admin | - | `{ data: { teams: [{ teamId, teamColor, players: { GK, DEF, MID, FW } }], cadangan: [{ id, nama, skillPot, posisiDefault, posisiUntukEvent }] } }`; pemain `{ id, nama, skillPot, posisiDefault }`, tanpa `noHp`. Pratinjau, tidak disimpan | 404 event; 400 non-football; 400 formasi/jumlah tim tidak valid | [ada] |
| POST | `/api/events/:id/save-teams` | admin | `{ teams: [{ teamId, teamColor, players: { GK: [{ id }], DEF, MID, FW } }] }` | `{ data: [{ teamNumber, teamColor, players: { GK: [{ id, nama, skillPot }], ... } }], success: true }` (format sama dengan `GET /teams`) | 400 (no. 3); 404 event; 503 | [ada] |
| GET | `/api/events/:id/teams` | member | - | Tidak berubah | 404 draft untuk non-admin | [ada] |

2. Contoh respons randomize (data dummy):

```json
{ "data": {
  "teams": [{ "teamId": 1, "teamColor": "Merah",
    "players": { "GK": [{ "id": 11, "nama": "Pemain A", "skillPot": 1, "posisiDefault": "GK" }], "DEF": [], "MID": [], "FW": [] } }],
  "cadangan": [{ "id": 12, "nama": "Pemain B", "skillPot": 2, "posisiDefault": "MID", "posisiUntukEvent": null }]
} }
```

3. Aturan validasi `save-teams` (`randomizerService.saveTeamAssignments`), semua 400:

| No | Aturan | Pesan |
| --- | --- | --- |
| 1 | `teams` berupa array objek dengan `players` objek; tanpa body juga 400 (`req.body \|\| {}`) | `"Invalid teams data."` |
| 2 | Event football | `"Team drawing is only available for football events."` |
| 3 | Formasi dan `jumlahTim` valid | `"Event has no valid formation or number of teams."` |
| 4 | `teams` tidak kosong | `"At least one team is required."` |
| 5 | Jumlah tim = `jumlahTim` | `"Number of teams must match the event (expected {n})."` |
| 6 | `teamId` bilangan bulat 1..n, unik | `"Each teamId must be a unique whole number from 1 to {n}."` |
| 7 | `teamColor` 1-30 karakter (di-trim) | `"Each team needs a color of 1 to 30 characters."` |
| 8 | Warna unik (tanpa beda huruf besar/kecil) | `"Each team must have a different color."` |
| 9 | Kunci `players` hanya GK/DEF/MID/FW (kunci lain, termasuk `__proto__`, ditolak) | `"Unknown position. Allowed: GK, DEF, MID, FW."` |
| 10 | Tiap pemain punya `id` bilangan bulat | `"Each player must have a valid id."` |
| 11 | Pemain adalah peserta event (dibaca setelah `lockEvent`) | `"Player {id} is not a participant of this event."` |
| 12 | Pemain tidak ganda | `"Player {id} appears more than once."` |
| 13 | Minimal satu pemain | `"At least one player must be assigned to a team."` |
| 14 | FK gagal (`P2003`, pemain/event terhapus bersamaan) | `"Player or event no longer exists. Reload and try again."` |

4. Penulisan: satu transaksi dengan `lockEvent` (kunci yang sama dengan pendaftaran dan konfirmasi kehadiran); semua `TeamAssignment` event dihapus lalu ditulis ulang; status `draft`/`open` -> `closed`, `closed`/`completed` tetap. Posisi di body tidak harus sama dengan `posisiUntukEvent` dan tidak dicek terhadap kapasitas formasi (diusulkan, `keputusan/2026-12-13-aturan-simpan-tim.md`).
5. Hapus peserta oleh admin dan `cancelSelf` menghapus `TeamAssignment` pemain itu di transaksi yang sama; `adminRemoveParticipant` kini mengunci event dulu baru membaca peserta (`66a34ce`).
6. `GET /teams` dan respons simpan tetap merender posisi lama di luar GK/DEF/MID/FW dalam kelompok sendiri.
7. Route tulis lain (`/api/config`, `/api/players`, `/api/events`, `/api/users`, `/attendance`) memakai `req.body || {}`: permintaan tanpa body tidak lagi 500.
8. Halaman:

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `EventTeamsPage.jsx` (baru) | `/events/:id/tim` | Admin: Acak / Acak ulang -> pratinjau berlabel "Belum disimpan", cadangan dengan alasan, "Simpan hasil" dengan dialog (untuk `draft`/`open`: pendaftaran ditutup, draft menjadi terlihat member), daftar "Peserta tanpa tim", peringatan bila warna aktif kurang. Member: hasil tersimpan hanya-baca, atau "Tim belum diumumkan". Non-football: pesan drawing hanya untuk fun football |
| `EventManagementPage.jsx` | `/events` | Tombol "Drawing tim" (admin) dan "Lihat tim"; "Simpan & Randomize" menjadi "Simpan & Drawing tim" -> `/events/:id/tim`; "Buka Pendaftaran" disembunyikan bila sudah ada tim tersimpan |
| `ResultsPage.jsx` | `/results` | Hanya pengacakan generik |
| `ProfilePage.jsx` | `/profile` | Tautan "Lihat tim" per event di riwayat |
| `api.js` | - | `randomizeEventTeams`, `saveEventTeams` (pemain dikirim hanya `id`), pembaca tim event |

9. Risiko / catatan:
   1. Event football lama dengan `formasi` null/tidak dikenal kini ditolak 400 saat randomize dan simpan. Jumlahnya di DB: belum diketahui (checklist deploy F5a no. 3 di rencana).
   2. Pemain nonaktif yang masih peserta ikut diacak (reviewer R4, dibiarkan). Performa `GET /teams` (R6) dibiarkan.
   3. Belum diuji di browser.

### 3.11 Implementasi F5b T2 (v0.10.7, branch `feat/pertandingan-f5b` s.d. `faeeffa`, lokal, belum di `main`; update v0.11.5: di `main` lewat PR #21 `61721d9`, verifikasi prod tertunda)

Rincian lengkap dan aturan A1-A16 di `rencana/2026-12-13-pertandingan-f5b.md` (bagian "Hasil T2"). Frontend (T4, T5) belum dibuat.

1. Model data (`schema.prisma`, migrasi `20261215090000_pertandingan_statistik`): `Pertandingan` (tabel `pertandingan`), `KejadianPertandingan` (`kejadian_pertandingan`), `MotmEvent` (`motm_event`); FK `onDelete: Restrict`; 13 CHECK manual. Migrasi belum diterapkan di DB dev (status per 2026-12-13: belum diketahui).
   Update 2026-12-13 (v0.10.9): migrasi **diterapkan ke DB dev** (branch Neon `dev`, `npx prisma migrate dev`): "Database schema is up to date", tanpa migrasi tambahan, 13 CHECK terpasang (8 di `kejadian_pertandingan`, 5 di `pertandingan`), tabel baru kosong.
2. Endpoint:

| Method | Path | Akses | Request | Respons |
| --- | --- | --- | --- | --- |
| GET | `/api/events/:id/pertandingan` | member, admin; `draft` -> 404 untuk member | - | 200 ringkasan |
| POST | `/api/events/:id/pertandingan` | admin | `{ timA, timB, waktuMulai? }` | 201 `{ data: ringkasan }` |
| POST | `/api/events/:id/pertandingan/round-robin` | admin | `{ putaran?: 1 \| 2 }` | 201; 409 bila sudah ada pertandingan / melebihi 50 |
| PUT | `/api/events/:id/pertandingan/:pertandinganId` | admin | `{ timA?, timB?, waktuMulai?, status? }` | 200 `{ data: ringkasan }` |
| DELETE | `/api/events/:id/pertandingan/:pertandinganId` | admin | - | 200; 409 bila ada kejadian |
| POST | `/api/events/:id/pertandingan/:pertandinganId/kejadian` | admin | `{ jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit? }` | 201 `{ data: ringkasan }` |
| DELETE | `/api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId` | admin | - | 200 `{ data: ringkasan }` |
| PUT | `/api/events/:id/motm` | admin | `{ playerId }` / `{ playerId: null }` | 200 `{ data: ringkasan }` |
| GET | `/api/me/profile` | akun sendiri | - | Ditambah statistik per event `{ gol, assist, golBunuhDiri, kartuKuning, kartuMerah, motm: boolean }` + `statistikTotal` (`motm` = jumlah) |

3. Ringkasan: `{ eventId, jenis, status, bolehDicatat, tim[{ teamNumber, teamColor }], pertandingan[{ id, urutan, timA, timB, warnaA, warnaB, waktuMulai, status, skorA, skorB, kejadian[{ id, jenis, tim, menit, bunuhDiri, pemain{ id, nama }|null, assist{ id, nama }|null }] }], rekapPemain[{ playerId, nama, teamNumber, gol, assist, golBunuhDiri, kartuKuning, kartuMerah }], motm{ id, nama }|null }`. Data pemain hanya `{ id, nama }` (tanpa `noHp`).
4. Validasi: id path bukan bilangan bulat positif atau milik event lain -> 404; transaksi + `lockEvent`; P2002/P2003 -> 409; galat `{ error }` dengan pesan Inggris di `pertandinganService.MSG` (belum diterjemahkan di `translateError`, T5).
   Update 2026-12-13 (v0.10.9, perbaikan temuan T3 no. 1-4):
   1. `waktuMulai` diparse manual. Format diterima: `YYYY-MM-DD` atau `YYYY-MM-DD[T| ]HH:mm[:ss[.fff]]`, opsional diikuti `Z`, `+HH:mm`, atau `+HHmm`. Tanggal/jam yang tidak ada (contoh `2026-02-30`) dan bentuk lain (contoh `2026-06-08T10`, `20260608`) -> 400 `WAKTU_INVALID`.
   2. Batas id `MAX_ID` = 2147483647 (INT4): id path di atas batas -> 404, id di body -> 400. Hanya di `pertandinganService`.
   3. P2002: hanya round robin memakai pesan `ALREADY_SCHEDULED`; lainnya pesan baru `CONFLICT` ("The data was changed at the same time. Reload and try again.") -> 409.
   4. `PUT /api/events/:id/motm`: hanya `playerId: null` menghapus MOTM; `""` -> 400 `MOTM_BODY_INVALID`. `playerId` angka tidak wajar (contoh `1e21`) -> 400 `PLAYER_ID_INVALID`.
5. Guard kode lama (409): `save-teams` bila ada pertandingan; `PUT /api/events/:id` bila ada pertandingan dan `jumlahTim` / formasi / `jenis` berubah atau status ke `draft` / `open`; `DELETE /api/events/:id` bila ada pertandingan atau MOTM (P2003 tetap pesan `EVENT_HAS_POINTS`); hapus peserta admin bila event punya pertandingan atau pemain itu MOTM.
6. Interpretasi menunggu konfirmasi pemilik: A3 hanya untuk ganti `timA` / `timB`; `waktuMulai` dan `status` boleh diubah walau sudah ada kejadian.
   Update 2026-12-13 (v0.10.8): **diputuskan pemilik (I1, diterima)**: A3 hanya mengunci ganti `timA` / `timB` bila pertandingan punya kejadian; `waktuMulai` dan `status` tetap boleh diubah; hapus pertandingan tetap 409 bila ada kejadian ([keputusan](keputusan/2026-12-13-statistik-pertandingan.md)).
   Aturan waktu (I3, diterima 2026-12-13): `waktuMulai` tanpa offset zona waktu dibaca sebagai WIB (+07:00), tidak bergantung zona waktu server; input dengan offset (`Z`, `+08:00`, dst.) dihormati; frontend disarankan mengirim ISO 8601 lengkap. Contoh dummy: `"2026-12-20T06:00:00"` -> `2026-12-19T23:00:00.000Z`. Status kode: belum diterapkan di `faeeffa` (saat ini mengikuti zona server, temuan T3 no. 4); diterapkan api-dev bersama perbaikan temuan T3.
   Update 2026-12-13 (v0.10.9): I3 **diterapkan** di `pertandinganService.js` (belum di-commit), dites dengan TZ `UTC`, `Asia/Jakarta`, dan `America/New_York`. I1 kini juga punya tes.
7. Risiko deploy: endpoint lama di no. 5 dan `GET /api/me/profile` membaca tabel F5b, jadi membalas 500 bila kode aktif sebelum migrasi diterapkan.
8. Tes: 24 file, 1727 tes lulus (mock Prisma). Belum diuji di DB dev: CHECK, P2003, sintaks Prisma (nested include/select, upsert, orderBy array, filter relasi), UNIQUE (`event_id`, `urutan`) bersamaan.
   Update 2026-12-13 (v0.10.9): `npm test` 25 file, 2056 tes lulus (termasuk `tests/pertandinganGaps.test.js`). Migrasi sudah di DB dev; uji service F5b ke DB dev: belum diketahui (dijadwalkan setelah T4/T5).
   Update 2026-12-13 (v0.10.10): uji service F5b ke DB dev (branch Neon `dev`, skrip sesi utama di luar repo, data dummy dibersihkan) **19/19 lulus**: round robin + 409 kedua kali, skor dengan gol bunuh diri, pemain `{ id, nama }`, guard ganti tim, I1, I3, `2026-02-30` 400, MOTM `upsert`, id > INT4 404, CHECK, UNIQUE -> P2002, FK `Restrict` -> P2003. Rincian di rencana ("Hasil uji service F5b di DB dev").
9. (v0.10.10) Risiko kinerja transaksi: satu transaksi tulis F5b menjalankan puluhan query; dari laptop ke Neon (sekitar 245 ms per query) melewati `TX_OPTIONS` `timeout` 10 s -> P2028, dibalas 503. Prod (Vercel `iad1`, dekat DB) diperkirakan aman, belum diukur. Menunggu penilaian reviewer T6.
10. (v0.10.10) Frontend T4/T5 (belum di-commit, belum diuji di browser):

| Halaman / file | Isi | Akses |
| --- | --- | --- |
| `EventMatchesPage.jsx`, route `/events/:id/pertandingan` | Jadwal (round robin 1/2 putaran, manual, ubah tim/jam; tim terkunci bila ada kejadian; tandai selesai/terjadwal; hapus), gol/kartu (aturan D1), MOTM (set/ganti/hapus = `null`), rekap pemain. Waktu dikirim `+07:00`, ditampilkan WIB | Semua yang login; tulis hanya admin |
| `EventTeamsPage.jsx` | Tautan ke pertandingan; simpan/acak dikunci bila ada pertandingan | admin |
| `EventManagementPage.jsx` | Tombol "Pertandingan" untuk football dengan tim tersimpan, status `closed` / `completed` | admin |
| `ProfilePage.jsx` | Statistik total + kolom statistik per event | member (akun sendiri) |
| `api.js` | 8 fungsi baru; `translateError` untuk semua `pertandinganService.MSG` termasuk `CONFLICT` | - |

   Celah diketahui: (1) list event tidak memuat jumlah pertandingan, jadi tombol "Drawing tim" di list tidak dikunci (ditahan `EventTeamsPage` + 409 server); (2) pemain absen (A9) tidak difilter di dropdown (ditolak server). Status FR tetap [rencana] sampai merge.

11. (v0.10.11, 2026-12-14) Hasil review T6 dan perbaikan (commit `4e70968`, lokal, belum di-push). Rincian di rencana ("Hasil T6").
    1. `PUT /api/events/:id`: aturan guard no. 5 diperluas lewat helper `assertBolehUbahEvent`. Bila event punya MOTM (walau tanpa pertandingan), perubahan `jumlahTim`, formasi, `jenis`, atau status ke `draft`/`open` -> 409 `UPDATE_HAS_MOTM` ("This event has a MOTM; the number of teams, formation, type and status draft/open cannot be changed."). Terjemahan ada di `translateError`.
    2. `waktuMulai`: tahun dibatasi 2000-2100; di luar itu 400 `WAKTU_INVALID` (melengkapi no. 4.1).
    3. Respons ringkasan endpoint tulis F5b kini dibangun setelah transaksi commit dengan client biasa (bukan di dalam transaksi); `POST /api/events/:id/pertandingan` memakai satu aggregate. Bentuk respons tidak berubah. Tujuan: memperpendek transaksi (no. 9). Bukti di DB dev dengan timeout 10 s: belum diketahui (uji ulang gagal P1001).
    4. Frontend: form ubah pertandingan hanya mengirim field yang berubah (tanpa perubahan tidak ada request; detik `waktuMulai` tidak lagi direset); pilihan tim di `SchedulePanel` tidak lagi basi.
    5. Belum diputuskan (pemilik): `tglEvent` dipindah ke masa depan setelah ada statistik/MOTM (usulan: 409); pemain ditandai tidak hadir setelah statistiknya tercatat (usulan: statistik dibiarkan, peringatan saat konfirmasi kehadiran). Belum ditindaklanjuti: rekap pemain hanya menghitung pemain di `team_assignments`.
    6. Risiko deploy no. 7 (S1) berlaku juga untuk deploy Preview bila DB Preview belum dimigrasi; ditangani lewat syarat merge.
    7. Tes: 25 file, 2082 lulus; lint dan build frontend lulus. Uji browser: belum. Status FR tetap [rencana] sampai merge.

### 3.12 Implementasi link dokumentasi event T2 (v0.11.2, branch `feat/dokumentasi-event`, belum di-commit, belum di `main`; T3 dan T4 ditambahkan v0.11.3; v0.11.4: T1-T4 di-commit `4e1f0b5` dan di-push, perbaikan T5 belum di-commit; update v0.11.5: perbaikan T5 di-commit `b7dbc6e`, di `main` lewat PR #22 `c2260bc`, verifikasi prod tertunda)

Rujukan: FR-30, FR-42, BR-15; [rencana](rencana/2026-12-14-link-dokumentasi-event.md) ("Hasil T1", "Hasil T2"). Berlaku untuk event `football` dan `non_football`.

1. Endpoint (kontrak final T2; route di blok "DOKUMENTASI EVENT" `server.js`, logika `services/dokumentasiService.js`):

   | No | Method | Path | Akses | Request | Respons sukses | Galat |
   | --- | --- | --- | --- | --- | --- | --- |
   | 1 | GET | `/api/events/:id/dokumentasi` | `memberOnly`; event `draft` -> 404 untuk non-admin | - | 200 `{ data: [item] }` | 404 `EVENT_NOT_FOUND` |
   | 2 | POST | `/api/events/:id/dokumentasi` | `adminOnly` | `{ url, judul?, jenis? }` | **201** `{ data: [item] }` | 400 (`BODY_INVALID`, `URL_*`, `JUDUL_INVALID`, `JENIS_INVALID`); 404 `EVENT_NOT_FOUND`; 409 `LIMIT_REACHED`, `DUPLICATE_URL`; 503 (P2028) |
   | 3 | PUT | `/api/events/:id/dokumentasi/:dokumentasiId` | `adminOnly` | satu/lebih dari `{ url, judul, jenis, urutan }` | 200 `{ data: [item] }` | 400 (`BODY_INVALID`, `BODY_EMPTY`, validasi field, `URUTAN_INVALID`); 404 `EVENT_NOT_FOUND`/`DOC_NOT_FOUND`; 409 `DUPLICATE_URL`; 503 |
   | 4 | DELETE | `/api/events/:id/dokumentasi/:dokumentasiId` | `adminOnly` | - | 200 `{ data: [item] }` | 404 `EVENT_NOT_FOUND`/`DOC_NOT_FOUND`; 503 |

   `item`: `{ id, url, judul, jenis, urutan, createdAt }`; admin juga mendapat `dibuatOleh` (id user, bisa `null`). Daftar diurut `urutan` naik lalu `id` naik. Respons tulis berisi seluruh daftar event itu.

   Contoh (data dummy): `POST /api/events/7/dokumentasi` body `{ "url": "https://photos.example.com/album/abc", "judul": "Foto Uji", "jenis": "foto" }` -> 201 `{ "data": [{ "id": 1, "url": "https://photos.example.com/album/abc", "judul": "Foto Uji", "jenis": "foto", "urutan": 1, "createdAt": "2026-12-14T00:00:00.000Z", "dibuatOleh": 1 }] }`.

2. Aturan:
   1. Id path (`:id`, `:dokumentasiId`): hanya angka atau string digit tanpa spasi (tanpa trim), 1..2147483647; selain itu 404 (`EVENT_NOT_FOUND` / `DOC_NOT_FOUND`).
   2. Body bukan objek (null, array, primitif) -> 400 `BODY_INVALID`. Field tak dikenal (`eventId`, `id`, `dibuatOleh`, `urutan` di POST) diabaikan.
   3. Tulis: `$transaction(..., TX_OPTIONS)` -> `lockEvent` -> cek -> tulis; daftar respons dibaca setelah commit dengan client biasa.
   4. POST: jumlah link >= 20 -> 409 `LIMIT_REACHED`; URL (ternormalisasi) sama di event yang sama -> 409 `DUPLICATE_URL`; `urutan` = maks + 1 (aggregate `_max`); `dibuatOleh` = id admin; `jenis` kosong -> `lainnya`.
   5. PUT: tanpa field yang dikenal -> 400 `BODY_EMPTY`; cek duplikat hanya bila `url` berubah (baris sendiri dikecualikan); `jenis: null` -> `lainnya`; `judul` kosong -> `null`; `urutan` 1..1000.
   6. IDOR: link yang bukan milik event di URL -> 404 `DOC_NOT_FOUND`.
   7. Kode Prisma: P2002 -> 409 `DUPLICATE_URL`; P2025 -> 404 `DOC_NOT_FOUND`; P2003 -> 404 `EVENT_NOT_FOUND`; P2028 dan lainnya lewat `toHttpError` (503 / 500).
   8. Tidak terkunci oleh status `completed` maupun konfirmasi kehadiran (A10). Endpoint lama (`GET /api/events`, `GET /api/events/:id`, `DELETE /api/events/:id`, `GET /api/me/profile`) tidak membaca tabel baru (K6, dibuktikan tes).

3. Pesan galat (`dokumentasiService.MSG`, 12 kunci): 11 kunci sesuai rencana ditambah `BODY_INVALID` "Request body must be an object." (400, di luar rencana; terjemahan di `api.js` menjadi bagian T4).

4. Model data `DokumentasiEvent` (tabel `dokumentasi_event`): `id`, `eventId` (FK `events` ON DELETE CASCADE), `url` VARCHAR(2048), `judul` VARCHAR(120) NULL, `jenis` VARCHAR(16) default `lainnya`, `urutan` INT, `dibuatOleh` INT NULL (tanpa FK), `createdAt`, `updatedAt`; UNIQUE (`event_id`, `url`), INDEX (`event_id`, `urutan`). CHECK: panjang `url` <= 2048, `url ~ '^https://'` (**peka huruf besar**, dikoreksi 2026-12-14 dari `~*` sebelum migrasi diterapkan di mana pun), `judul` NULL atau 1..120 setelah `btrim`, `jenis` foto/video/lainnya, `urutan >= 1`.

5. Tes: `tests/dokumentasiService.test.js` (38), `tests/dokumentasiDb.test.js` (68), `tests/accessControl.test.js` (4 baris `ROUTES` + blok `DOK_ROUTES`). `npm test`: 27 file, 2256 lulus. Uji DB dev: belum (Neon `dev` P1001, migrasi belum diterapkan). Halaman frontend `/events/:id/dokumentasi` (T4) dan tes celah (T3): sedang dikerjakan. (Update v0.11.3: T3 dan T4 selesai, lihat no. 6 dan 7.)

6. Tes celah T3 (v0.11.3, 2026-12-14): `tests/dokumentasiGaps.test.js`, 251 tes, semua lulus; `npm test` 28 file, 2507 lulus. Cakupan: balapan dengan fake ber-lock (19 link + 2 POST -> satu 201, satu 409), body jahat, 40 URL berbahaya lewat PUT, IDOR dua arah, sekitar 150 id aneh (tidak pernah 500), privasi `dibuatOleh`, `mustChangePassword`, galat Prisma tanpa bocor detail, K6 (14 endpoint lama tidak menyentuh `dokumentasiEvent`; P2021 tidak merusak endpoint lama). Tidak ada bug fitur. Temuan dan tindak lanjut:
   1. (a) Global, sudah ada sebelumnya: JSON rusak dan decode parameter gagal dibalas HTML oleh handler bawaan Express (stack trace di luar production). Sedang diperbaiki api-dev: error middleware JSON global.
   2. (b) POST bisa menghasilkan `urutan` 1001 padahal PUT dibatasi 1..1000. Sedang diperbaiki: `urutan` POST = min(maks + 1, 1000).
   3. (c) Daftar dibaca setelah commit; bila baca gagal klien mendapat 500 padahal data tersimpan, dan POST ulang menjadi 409 `DUPLICATE_URL`. Sengaja (pelajaran S2), dicatat saja.
   4. (d) `parseId` menerima `"01"`; tidak berbahaya, dicatat saja.

7. Halaman frontend T4 (v0.11.3, 2026-12-14, belum di-commit, **belum diuji di browser**):

   | Halaman / file | Akses | Isi |
   | --- | --- | --- |
   | `EventDocsPage.jsx`, route `/events/:id/dokumentasi` (`App.jsx`, `ProtectedRoute` tanpa `adminOnly`) | Semua user login (data dari GET; draft 404 untuk member) | Daftar link (komponen `DokumentasiList`, diekspor): judul atau hostname, hostname selalu tampil, label jenis Foto/Video/Lainnya, "Belum ada dokumentasi." bila kosong |
   | sama | Admin | Form tambah (`url`, `judul`, `jenis`), ubah, hapus, naik/turun (tukar `urutan` dua link lewat 2 PUT), penanda x/20, form tambah disembunyikan saat 20 link |
   | `EventManagementPage.jsx` | Admin | Tautan "Dokumentasi" di kartu semua event (football dan non-football) |
   | `EventMatchesPage.jsx` | Sesuai halaman | Tautan "Dokumentasi" |
   | `ProfilePage.jsx` | Member | Tautan "Dokumentasi" di riwayat event, hanya event bukan draft |
   | `api.js` | - | `getEventDokumentasi`, `tambahDokumentasi`, `ubahDokumentasi`, `hapusDokumentasi` lewat `apiJson`; 12 terjemahan pesan termasuk `BODY_INVALID` |

   Keamanan render: `parseHttpsUrl` mengecek ulang `protocol === "https:"` di klien; tautan `target="_blank" rel="noopener noreferrer"`; URL tidak valid tampil sebagai teks biasa; tanpa `dangerouslySetInnerHTML`, iframe, embed, atau gambar dari URL. Lint dan build lulus; build disalin ke `backend/public/` (`index-D7gWs13n.js`, `index-DLEz2EPk.css`). (Koreksi v0.11.4: asset yang ikut commit `4e1f0b5` adalah `index-CYczX74S.js`; working copy kini `index-Cbv1H4ue.js`.)

8. Commit dan perbaikan T3 (v0.11.4, 2026-12-14): T1-T4 beserta perbaikan T3 di-commit `4e1f0b5` dan di-push ke `origin/feat/dokumentasi-event`; PR belum dibuat (bertumpuk di F5b). Perbaikan: (b) `urutan` POST = min(maks + 1, 1000), sehingga aturan no. 2.4 menjadi "maks + 1, paling besar 1000"; (a) handler galat global, lihat bagian 0 "Handler galat global".

9. Review T5 dan perbaikan (v0.11.4, 2026-12-14; perbaikan **belum di-commit**; rincian di rencana "Hasil T5"). Tidak ada temuan kritis/tinggi; `prisma migrate diff` offline cocok dengan `migration.sql`. Perubahan kontrak/perilaku:
   1. `judul` (POST/PUT, R1): ditolak 400 `JUDUL_INVALID` bila mengandung U+200B-U+200F, U+2060-U+2064, U+2066-U+206F, atau U+FEFF (dicek sebelum trim), atau hanya berisi karakter kosong tak terlihat. Akibat: emoji gabungan dengan ZWJ ditolak di `judul`; emoji tunggal tetap boleh.
   2. Halaman `EventDocsPage.jsx`: setelah 404/409/5xx/galat jaringan daftar dimuat ulang dengan catatan "Data mungkin sudah tersimpan; daftar dimuat ulang." (S1); naik/turun menomori ulang `urutan` 1..n dan hanya mengirim PUT untuk item yang berubah, muat ulang sekali bila gagal (S2); `href` dari `parsed.href` (R3); panjang URL dihitung dari `new URL(u).href`, tanpa `maxLength` di input (R4); klik ganda dicegah.
   3. Dicatat saja: host internal (`localhost`, `10.x`) diterima (R2; bukan SSRF karena server tidak mengambil URL); R5 di bagian 0; CLAUDE.md belum memuat F5b dan dokumentasi (R6, menunggu izin pemilik). Update v0.11.15: tertutup, Peta fitur 3.1.5-3.1.7 dan 3.2.3 [ada] serta level akses F5b/dokumentasi kini ada di `CLAUDE.md` (working copy, belum di-commit, ikut PR B).
   4. Tes: `npm test` 29 file, 2538 lulus; lint dan build lulus, build disalin (`index-Cbv1H4ue.js`, `index-DLEz2EPk.css`). Masih terbuka: uji browser admin + member, migrasi dan uji DB dev (P1001), PR setelah F5b di `main`, syarat merge. Status FR-30, FR-42 tetap [rencana] sampai merge.


### 3.13 Rencana form event ringkas, HTM, status bayar + catatan peserta (v0.11.8, usulan, [rencana]; update v0.11.9: disetujui, FR-34 [sebagian]; update v0.11.10: T6 di `main`, T1 bagian A di branch; update v0.11.11: T2 bagian A di branch; update v0.11.12: T3-T5 bagian A di branch; update v0.11.13: bagian A di `main`, T7 bagian B di branch; update v0.11.14: T8, T9 bagian B di branch)

Rencana: [rencana/2026-12-14-form-event-htm-bayar.md](rencana/2026-12-14-form-event-htm-bayar.md), **usulan, menunggu persetujuan pemilik (Q1-Q16)**.
Update 2026-12-14 (v0.11.9): **disetujui** pemilik dengan semua default Q1-Q16. T6 selesai di branch `feat/form-event-ringkas` (commit `6c43e40`, belum PR, belum uji browser); kode lain belum ada.
Update 2026-12-14 (v0.11.10): T6 di `main` lewat PR #25 (`64d4cfd`). Bagian A di branch `feat/htm-bayar-peserta` (dari `64d4cfd`): T1 selesai, belum di-commit (lihat "Hasil T1 bagian A" di bawah); T2 berjalan.
Update 2026-12-14 (v0.11.11): T2 selesai, belum di-commit (lihat "Hasil T2 bagian A" di bawah); T3 (frontend) dan T4 (tes celah) berjalan.
Update 2026-12-14 (v0.11.12): T3, T4, T5 dan perbaikannya selesai, belum di-commit (lihat "Hasil T3, T4, T5 bagian A" di bawah); uji DB dev dan uji browser belum.
Update 2026-12-14 (v0.11.13): bagian A di `main` (commit `1e3c172`, PR #26 merge `67753a6`); keterangan "belum di-commit, belum di `main`" pada hasil T1-T5 bagian A di bawah kini berarti sudah di `main`. Verifikasi prod tertunda. Bagian B: T7 selesai di branch `feat/drawing-pot-event`, belum di-commit (lihat "Hasil T7 bagian B" di bawah).
Belum ada kode (v0.11.8). Kontrak lengkap (aturan A1-A16, B1-B10, endpoint, tes) ada di file rencana; di sini hanya ringkasan.

| ID | Kebutuhan (usulan) | BR | Status |
| --- | --- | --- | --- |
| FR-32 | Field `htm` (INT NULL, rupiah 0..10.000.000; `NULL` = belum ditentukan, `0` = gratis) di create/update event kedua jenis; terlihat semua user login; tidak terkunci setelah konfirmasi kehadiran | BR-24 | [rencana]. Update v0.11.10: kolom + validasi server selesai di branch `feat/htm-bayar-peserta` (T1, belum di-commit); frontend (T3) belum. Update v0.11.11: `htm` kini juga di riwayat `/api/me/profile` (T2); frontend (T3) berjalan. Update v0.11.12: frontend selesai di branch (input "HTM (Rp)" + pratinjau, HTM di kartu, panel daftar, modal peserta, Profil Saya; belum di-commit, belum uji browser). **Update v0.11.13: [ada] di kode `main`** (commit `1e3c172`, PR #26 merge `67753a6`); verifikasi prod tertunda (migrasi `20261218090000_htm_pembayaran_peserta` di DB prod/dev, Preview, Render, uji browser) |
| FR-33 | Admin menandai `sudahBayar` dan `catatan` (maks. 200) per peserta lewat `PUT /api/events/:id/participants/:participantId/pembayaran` (`adminOnly`, `lockEvent`, cek IDOR); member hanya melihat `sudahBayar` miliknya (`/api/me/profile`, `terdaftarSaya` di `/quota`); batal daftar member saat sudah bayar 409 | BR-25 | [rencana]. Update v0.11.10: kolom + privasi selesai di branch (T1, belum di-commit); endpoint dan 409 (T2) berjalan; frontend (T3) belum. Update v0.11.11: endpoint, 409 batal daftar, `terdaftarSaya.sudahBayar`, dan profil selesai di branch (T2, belum di-commit, 2878 tes lulus); frontend (T3) dan tes celah (T4) berjalan. Update v0.11.12: T3 (kontrol bayar + catatan di modal admin, badge milik sendiri), T4 (tanpa kebocoran/mass assignment) dan T5 (tanpa temuan wajib) selesai; validasi `catatan` diperketat; belum di-commit, uji DB dev dan browser belum. **Update v0.11.13: [ada] di kode `main`** (commit `1e3c172`, PR #26 merge `67753a6`); verifikasi prod tertunda (sama dengan FR-32) |
| FR-34 | Form event tanpa Team Settings/Player Pots dan tanpa `GET/POST /api/config`; input Jumlah Tim (2..10) di form. Halaman `/events/:id/tim` mendapat Pengaturan Tim (jumlah tim, warna per tim dikirim sebagai `warna` ke randomize) dan Pot Pemain (prefill dari peserta terdaftar, simpan ke `event_participants.pot_untuk_event` lewat `PUT /api/events/:id/pot`; `skillPot` master tidak berubah) | BR-26, BR-12 | **[sebagian]** (v0.11.10: di `main` lewat PR #25 `64d4cfd`; uji browser belum. v0.11.9, branch `feat/form-event-ringkas`, belum di-merge): form sudah ringkas (T6); Pengaturan Tim + Pot Pemain di Drawing Tim belum (T7, T8). Riwayat: [rencana] (usulan). Update v0.11.13: backend T7 (`pot_untuk_event`, `PUT /api/events/:id/pot`, pot efektif + `warna` di randomize) selesai di branch `feat/drawing-pot-event`, belum di-commit; UI T8 berjalan; tetap [sebagian]. Update v0.11.14: UI T8 (Pengaturan Tim + Pot Pemain), tes celah dan review T9 serta perbaikannya selesai di branch, belum di-commit; uji migrasi di Postgres dan uji browser belum; tetap [sebagian] sampai PR B di-merge. **Update v0.11.16: [ada] di kode `main`** (commit `f834982`, PR #27 merge `53ddeec`); verifikasi prod tertunda (migrasi `20261219090000_pot_untuk_event` belum diuji di Neon `dev` karena P1001, log build Production, snapshot prod, DB Preview, Render, uji browser) |

Usulan model data (migrasi ALTER aditif, Q12): `events.htm`; `event_participants.sudah_bayar` (DEFAULT false), `catatan`, `bayar_ditandai_pada`, `bayar_ditandai_oleh` (migrasi `20261218090000_htm_pembayaran_peserta`); `event_participants.pot_untuk_event` 1..5 NULL (migrasi `20261219090000_pot_untuk_event`). Pot efektif = `potUntukEvent ?? player.skillPot`.

Temuan kode yang mendasari (dicek ulang dokumentator 2026-12-14 dengan grep, baca saja):
1. Bagian Team Settings/Player Pots di `EventManagementPage.jsx` membaca dan menulis config global (`jumlah_tim`, `clr`, `gk`, `pots`); saat simpan event, seluruh config di-POST ulang. Bagian ini **tidak dipakai** drawing per event dan hanya menimpa config pengacakan generik (Modul 6). Terkait PER-FITUR bagian 5 no. 10 (F3 (d), event ganda bila `POST /api/config` gagal): akan hilang bila FR-34 dikerjakan.
2. Drawing per event (`randomizerService.randomizeEvent`) sudah memakai peserta terdaftar, pot dari `player.skillPot` master, dan warna dari `team_colors` aktif (diacak).
3. Penyaring peserta untuk member (`attendancePrivacy.js`, `ADMIN_ONLY_PARTICIPANT_FIELDS`) adalah **daftar hitam**; kolom baru di `event_participants` otomatis terkirim ke member kecuali ditambahkan ke daftar itu (risiko privasi no. 2 di rencana).
4. Risiko deploy: kolom baru di tabel lama berarti kode baru di DB yang belum dimigrasi membuat semua endpoint event/peserta 500 (P2022), bukan hanya fitur baru.

Hasil T6 (v0.11.9, 2026-12-14; rincian di bagian "Hasil T6 dan review" file rencana):
1. Halaman `EventManagementPage.jsx` (`/events`), form buat/edit event football: Team Settings dan Player Pots dihapus; form tidak lagi memanggil `GET/POST /api/config` (hanya `GET /api/config/formations`). Input baru "Jumlah Tim *" di samping Formasi.
2. Validasi klien: `jumlahTim` wajib, bilangan bulat 2..10 (sama dengan server), pesan "Jumlah tim wajib diisi, bilangan bulat 2 sampai 10."; default 2 untuk event baru (Q2), nilai tersimpan dipakai saat edit. `jumlahTim` dikirim di payload `POST/PUT /api/events`.
3. Tidak ada perubahan endpoint, model data, atau backend. Config global dan halaman `/` (Modul 6) tidak berubah dan tidak lagi tertimpa oleh simpan event; temuan no. 1 dan PER-FITUR bagian 5 no. 10 (F3 (d)) tertutup setelah merge.
4. Catatan review: event lama `jumlahTim` NULL yang sudah punya pertandingan mendapat 409 saat diedit (form mengirim 2; server mewajibkan `jumlahTim` untuk football); event lama dengan `jumlahTim` di luar 2..10 harus dibetulkan dulu. Keberadaan baris seperti itu di DB: belum diketahui. Input Jumlah Tim/Formasi belum dinonaktifkan saat ada pertandingan (server tetap 409; usulan T8).
5. Update v0.11.10: di `main` lewat PR #25 (`64d4cfd`); uji browser belum.

Hasil T1 bagian A (v0.11.10, 2026-12-14, api-dev; branch `feat/htm-bayar-peserta`, **belum di-commit**, belum di `main`):
1. Model data (`schema.prisma`): `Event.htm Int?` (`events.htm` INTEGER NULL); `EventParticipant.sudahBayar Boolean @default(false)` (`sudah_bayar`), `catatan String? @db.VarChar(200)`, `bayarDitandaiPada DateTime?` (`bayar_ditandai_pada` TIMESTAMP(3)), `bayarDitandaiOleh Int?` (`bayar_ditandai_oleh`, `users.id` tanpa FK).
2. Migrasi `20261218090000_htm_pembayaran_peserta` dibuat offline dengan `prisma migrate diff` (Neon `dev` P1001): hanya `ADD COLUMN` + CHECK `events_htm_check` (`htm IS NULL OR htm BETWEEN 0 AND 10000000`) dan `event_participants_catatan_check` (`catatan IS NULL OR char_length(btrim(catatan)) BETWEEN 1 AND 200`). Belum diterapkan/diuji di DB dev.
3. Validasi `htm` di `POST/PUT /api/events` (`eventService.isValidHtm`): bilangan bulat atau string digit, 0..10.000.000; `null`, `""`, dan string spasi saja -> `NULL`; ditolak 400 `htm must be a whole number from 0 to 10000000 (or empty).`: negatif, tanda plus, desimal, `"50.000"`, `"1e3"`, boolean, NaN, array, objek. `htm` tidak ikut kunci F4 (konfirmasi kehadiran) maupun F5b (ada pertandingan).
4. Privasi: `ADMIN_ONLY_PARTICIPANT_FIELDS` (`attendancePrivacy.js`) = `hadirDitandaiPada`, `hadirDitandaiOleh`, `sudahBayar`, `catatan`, `bayarDitandaiPada`, `bayarDitandaiOleh`; `htm` tetap terlihat semua user login.
5. Tes: `tests/eventHtm.test.js` baru (91 tes), `tests/attendancePrivacy.test.js` +7; `npm test` 33 file, 2778 lulus (dicek ulang sesi utama).
6. Endpoint baru (`PUT /api/events/:id/participants/:participantId/pembayaran`), 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, dan profil: T2, sedang berjalan. Update v0.11.11: selesai, lihat di bawah.

Hasil T2 bagian A (v0.11.11, 2026-12-14, api-dev; branch `feat/htm-bayar-peserta`, **belum di-commit**, belum di `main`; rincian di checklist T2 file rencana):

| No | Method | Path | Akses | Request | Respons | Galat |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | PUT | `/api/events/:id/participants/:participantId/pembayaran` (baru, `services/pembayaranService.js` `ubahPembayaran`) | `adminOnly` | `{ sudahBayar?: boolean, catatan?: string \| null }`, minimal satu; field lain diabaikan | 200 `{ success, data: participant }` (dibaca setelah commit) | 400 body bukan objek; 400 `Nothing to update. Send sudahBayar and/or catatan.`; 400 nilai tidak valid; 404 id tidak valid/< 1/> 2147483647 (tanpa transaksi), event tidak ada, peserta bukan milik event (IDOR), P2025 |
| 2 | DELETE | `/api/events/:id/registration` (ada) | `memberOnly` | - | - | 409 baru `Your payment is already recorded; contact the admin to cancel.` (`MSG.ALREADY_PAID`) bila `sudahBayar`; dicek setelah `lockEvent` dan cek pendaftaran terbuka, sebelum cek poin (event yang sudah tutup tetap 409 lama) |
| 3 | GET | `/api/events/:id/quota` (ada) | `memberOnly` | - | `terdaftarSaya.sudahBayar` (milik sendiri) | - |
| 4 | GET | `/api/me/profile` (ada) | `memberOnly` | - | riwayat event + `htm` + `sudahBayar` milik sendiri (`PROFILE_SELECT` eksplisit); tanpa `catatan`/`bayarDitandai*` | - |

Aturan validasi endpoint no. 1: `sudahBayar` hanya boolean; `catatan` `null` menghapus, `\r\n` -> `\n`, trim, kosong -> `null`, maks. 200 code point, tolak C0 kecuali `\n`, DEL, C1, U+2028/2029, bidi U+202A-202E dan U+2066-2069. Urutan: validasi body -> transaksi (`lockEvent` -> baca peserta -> update). `bayarDitandaiPada`/`bayarDitandaiOleh` hanya ditulis saat `sudahBayar` berubah; tanpa perubahan, update tidak dipanggil (200 dengan baris sekarang). Tidak dikunci status event atau konfirmasi kehadiran (A12).

Tes: `tests/pembayaranPeserta.test.js` baru (67), `accessControl.test.js` (baris `ROUTES` + 9 kasus, termasuk mass assignment lewat endpoint lama via HTTP), `registrationService.test.js` +5, `memberService.test.js` +2; `npm test` 34 file, 2878 lulus (dicek ulang sesi utama). Migrasi belum diterapkan/diuji di DB dev (P1001). Halaman frontend (T3: `EventManagementPage.jsx`, `ProfilePage.jsx`, `api.js`) sedang dikerjakan.

Hasil T3, T4, T5 bagian A (v0.11.12, 2026-12-14; branch `feat/htm-bayar-peserta`, **belum di-commit**, belum di `main`; rincian di file rencana):

1. Halaman frontend (T3):

| Halaman / file | Perilaku |
| --- | --- |
| `EventManagementPage.jsx` form event | Input "HTM (Rp)" untuk kedua jenis event + pratinjau rupiah; kosong = `NULL`, 0 = "Gratis" (`format.js`: `MAX_HTM`, `formatRupiah`, `parseHtmInput`) |
| Kartu event, panel daftar member, modal peserta | HTM tampil; panel daftar menampilkan badge bayar milik sendiri (`BayarBadge.jsx`: "Sudah bayar" selalu, "Belum bayar" hanya bila `htm > 0`, selain itu "-"); tombol Batalkan diganti teks "hubungi admin" bila sudah bayar |
| Modal peserta (admin) | Komponen `PembayaranPeserta` per peserta: checkbox "Sudah bayar" langsung simpan (cegah klik ganda, rollback bila gagal), textarea catatan disimpan saat blur/tombol bila berubah (tanpa `maxLength`; batas di server), `key` dari id + `sudahBayar` + `catatan`; ringkasan "Sudah bayar x / y" dan "Terkumpul (perkiraan)" bila `htm > 0`; konfirmasi khusus saat menghapus peserta yang sudah bayar. Member tidak melihat kontrol bayar. Catatan dirender sebagai teks |
| `ProfilePage.jsx` | Riwayat event: kolom HTM dan Pembayaran (milik sendiri) |
| `api.js` | `ubahPembayaranPeserta(eventId, participantId, body)`; terjemahan pesan baru; pesan `htm` di `VALIDATION_PHRASES` |

2. Aturan validasi `catatan` (diperketat setelah T4, `pembayaranService.js`, disamakan di frontend), menambah aturan v0.11.11: catatan yang hanya berisi karakter tak terlihat (spasi, Cf seperti U+200B, U+034F, filler Hangul) dianggap kosong -> `null`; bidi mark U+061C, U+200E, U+200F -> 400; surrogate tunggal -> 400 (regex `\p{Cs}` flag `u`). Id dengan nol di depan (`"01"`) diterima sebagai id kanonik (event tetap dicek).
3. Privasi: tes penjaga `tests/participantPrivacyGuard.test.js` membaca kolom `EventParticipant` dari `Prisma.dmmf` dan gagal bila ada kolom baru yang belum diklasifikasikan terlihat-member atau admin-only.
4. Tes: `tests/htmBayarGaps.test.js` (T4: privasi 16 GET x 2 jenis member, `/quota`, profil, `POST /registration`; mass assignment; body jahat; IDOR + 21 bentuk id; balapan dengan kunci baris) dan `tests/participantPrivacyGuard.test.js`; `npm test` 36 file, 3020 lulus; lint dan build frontend lulus; build di `backend/public/` (`index-C_oR5eNQ.js`, `index-Do1Hecy-.css`). Belum: migrasi/endpoint di Neon `dev` (P1001), uji browser admin + member.
5. Update v0.11.13: hasil T1-T5 di atas sudah di `main` (commit `1e3c172`, PR #26 merge `67753a6`). Yang masih tertunda: migrasi/endpoint di Neon `dev` (P1001), log build Production menerapkan `20261218090000_htm_pembayaran_peserta`, snapshot prod, DB Preview, Render, uji browser admin + member.

Hasil T7 bagian B (v0.11.13, 2026-12-14, api-dev; branch `feat/drawing-pot-event` dari `67753a6`, **belum di-commit**, belum di `main`; rincian di checklist T7 file rencana):

1. Model data: `EventParticipant.potUntukEvent Int?` (`event_participants.pot_untuk_event` INTEGER NULL). Migrasi `20261219090000_pot_untuk_event` dibuat offline (`prisma migrate diff`): `ADD COLUMN` + CHECK `event_participants_pot_untuk_event_check` (`pot_untuk_event IS NULL OR pot_untuk_event BETWEEN 1 AND 5`). Belum diterapkan/diuji di DB dev (P1001). Pot efektif = `potUntukEvent ?? player.skillPot`.
2. Privasi: `potUntukEvent` masuk `ADMIN_ONLY_PARTICIPANT_FIELDS`; tes penjaga `participantPrivacyGuard.test.js` tetap lulus.
3. Endpoint:

| No | Method | Path | Akses | Request | Respons | Galat |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | PUT | `/api/events/:id/pot` (baru, `services/potEventService.js` `simpanPotEvent`) | `adminOnly` | `{ pot: [{ participantId, pot: 1..5 \| null }] }`; key `pot` per item wajib eksplisit (`null` = ikut master); `participantId` unik; maks. 500 item (sebelum transaksi) dan maks. jumlah peserta | 200 `{ success, data: [{ participantId, playerId, potUntukEvent, potEfektif }] }` untuk SEMUA peserta event, dibaca setelah commit | 400 body/nilai/duplikat/terlalu banyak; 400 event non-football; 404 event tidak ada; 404 peserta bukan milik event (tidak ada yang ditulis) |
| 2 | POST | `/api/events/:id/randomize` (ada) | `adminOnly` | tambah `{ warna?: string[] }` | `{ data: { teams, cadangan } }`; tiap pemain (tim dan cadangan) membawa `pot` (efektif) dan `skillPot` | 400 `warna` (pesan `WARNA_MSG`): bukan array/`null`, panjang != `jumlahTim`, item bukan string 1..30 setelah trim, duplikat (tak peka huruf besar), bukan warna aktif `team_colors` |
| 3 | GET | `/api/events/:id/teams`, `/api/events/:id` (`.teams`) (ada); POST `save-teams` (ada) | sesuai lama | - | admin: pemain tim tersimpan membawa `pot` efektif; member: tanpa `pot` | - |

4. Aturan: transaksi + `lockEvent`; hanya baris yang berubah di-update; `players.skill_pot` tidak disentuh (Q11). Warna dicocokkan tak peka huruf besar dengan warna aktif, nama tersimpan yang dipakai, diberikan berurutan ke tim 1..n; tanpa `warna` perilaku lama (warna aktif diacak). Ubah pot tetap diizinkan walau event punya pertandingan, kehadiran dikonfirmasi, atau `completed` (B8).
5. Catatan: `POST /api/events/:id/randomize` (pratinjau) tidak diblokir server saat event punya pertandingan (perilaku lama; `save-teams` tetap 409), UI T8 yang menonaktifkan. `pot` di tim tersimpan dihitung dari pot sekarang, bukan pot saat drawing (`team_assignments` tidak menyimpan pot).
6. Tes: `potEvent.test.js` baru (79), `randomizerService.test.js` +28, `saveTeams.test.js` +3, `attendancePrivacy.test.js` +3, `accessControl.test.js` (`ROUTES` + 19 tes HTTP); 4 tes lama diperbarui karena respons bertambah `pot`; `npm test` 37 file, 3152 lulus (dicek ulang sesi utama). Halaman `EventTeamsPage.jsx` (T8) sedang dikerjakan.

Hasil T8, T9 dan perbaikan bagian B (v0.11.14, 2026-12-14; branch `feat/drawing-pot-event`, **belum di-commit**; rincian di file rencana bagian "Hasil T8, T9 dan perbaikan bagian B"):

1. Halaman `/events/:id/tim` (`EventTeamsPage.jsx`, admin, football; member tidak melihat bagian ini):

| Bagian | Perilaku |
| --- | --- |
| Pengaturan Tim | Jumlah tim 2..10 + tombol simpan (`ubahJumlahTimEvent` -> `PUT /api/events/:id` `{ jumlahTim }`); warna per tim dari warna aktif (`GET /api/config/colors`), default urutan `displayOrder`; validasi klien semua terisi dan unik; `warna` tidak dikirim bila warna aktif kurang atau gagal dimuat (perilaku lama: diacak server) |
| Pot Pemain | Peserta per posisi dengan kapasitas formasi x jumlah tim; kelompok "Tanpa posisi valid" (= cadangan); kolom pot master dan pot event ("Ikut master (n)" / 1..5); baris berubah disorot; "Simpan pot (n)" mengirim hanya baris berubah (`simpanPotEvent` -> `PUT /api/events/:id/pot`); "Batalkan perubahan" |
| Acak | Menyimpan pot berubah lebih dulu, lalu `randomizeEventTeams(eventId, { warna })`; kartu tim dan cadangan menampilkan `pot ?? skillPot`; penjaga klik ganda |
| Pratinjau basi | Pratinjau mencatat jumlah tim, warna, dan pot efektif per peserta; bila pengaturan berubah, "Simpan hasil" nonaktif dengan pesan "Pengaturan berubah sejak pratinjau dibuat. Klik Acak ulang." |
| Kunci | Semua kontrol (termasuk "Batalkan perubahan") terkunci saat event sudah punya pertandingan; bila status pertandingan gagal dimuat, juga terkunci dengan peringatan "Status pertandingan tidak bisa dimuat." + tombol "Coba lagi". Status pertandingan hanya dibaca saat halaman dimuat (perilaku lama) |
| Galat simpan pot | 404/400 memuat ulang event dan mempertahankan perubahan pot yang masih valid |

2. Perubahan `PUT /api/events/:id/pot` (koreksi tabel "Hasil T7" no. 1 di atas, baris lama dibiarkan): urutan cek kini body (maks. 500 item sebelum transaksi, pesan TOO_MANY "The list has too many items (at most 500).") -> event -> keanggotaan semua `participantId` (404 tanpa tulis); cek "maks. jumlah peserta" di dalam transaksi dihapus. Penulisan dikelompokkan per nilai pot: `updateMany({ where: { id: { in }, eventId } })`, maks. 6 query (nilai 1..5 dan `null`); `count !== ids.length` -> 404 + rollback.
3. Tes: `drawingPotGaps.test.js` baru (140 tes: kebocoran 21 endpoint x member/linkedMember, mass assignment 7 endpoint lama, `skillPot` master tetap, 28 body jahat, `warna` jahat, distribusi pot 300 seed, balapan dengan lock); `potEvent.test.js` disesuaikan + "grouped writes"; `npm test` 38 file, 3297 lulus (sesi utama).
4. Terbuka: uji migrasi di Postgres (risiko P2022, wajib sebelum merge), uji browser admin + member, commit/PR B.

### 3.14 Implementasi riwayat event T1-T6 (v0.11.18, branch `feat/riwayat-event`, belum di-commit, belum di `main`)

Rencana: [rencana/2026-12-14-riwayat-event.md](rencana/2026-12-14-riwayat-event.md) (disetujui 2026-12-14). Tanpa migrasi, tanpa route baru.

1. **`GET /api/events`** (`memberOnly`, tidak berubah) menerima parameter tambahan. Semua opsional; bukan string (mis. `?q=a&q=b`, `q[a]=1`) -> 400.

| Parameter | Aturan | Galat 400 |
| --- | --- | --- |
| `q` | Di-trim; kosong diabaikan; maks. 100 karakter; cocok bila `judul` atau `jenisKegiatan` mengandung teks (tidak peka huruf besar) | `Q_INVALID` |
| `pemain` | Di-trim; kosong diabaikan; maks. 60 karakter; cocok bila ada peserta dengan `player.nama` mengandung teks; tidak pernah `noHp` | `PEMAIN_INVALID` |
| `dari`, `sampai` | `YYYY-MM-DD`, tanggal kalender valid, tahun 1900-2999; ditafsirkan WIB (+07:00); `sampai` inklusif | `TANGGAL_INVALID`; `dari > sampai` -> `RENTANG_INVALID` |
| `waktu` | `lalu` (`tglEvent < now`) atau `akan` (`tglEvent >= now`); tidak di-trim | `WAKTU_INVALID` |
| `urut` | `terbaru` (default; `tglEvent desc, id desc`) atau `terlama` (`tglEvent asc, id asc`); tidak di-trim | `URUT_INVALID` |
| `status`, `jenis`, `limit`, `offset` | Tidak berubah (limit 1..100, default 20) | lama |

2. Aturan server (`buildEventListQuery` di `services/eventService.js`):
   1. Semua syarat masuk `where.AND` (tanpa `OR` di tingkat atas); non-admin selalu ditambah `NOT status draft`.
   2. `findMany` dan `count` memakai `where` yang sama; respons tetap `{ events, pagination: { total, limit, offset } }`, lewat `eventListForViewer`; tidak ada data peserta di daftar.
   3. `escapeLike` meng-escape `\`, `%`, `_` secara manual sebelum `contains` + `mode: 'insensitive'` (dasar: scan binary Prisma 5.22, tidak ada `ESCAPE` pada `ILIKE` PostgreSQL). Belum diverifikasi di DB dev (P1001).
   4. Karakter NUL (`\u0000`) di `q`/`pemain` ditolak 400.
   5. Pesan galat bahasa Inggris, diterjemahkan di `frontend/src/api.js`.
3. **Halaman frontend**:

| Path | File | Akses | Isi |
| --- | --- | --- | --- |
| `/events` | `EventManagementPage.jsx` | admin, member | Panel pencarian (kata kunci, nama pemain, dari, sampai, waktu, urutan, status, jenis), tombol Cari/Reset, paging 20/halaman, filter + `hal` di URL (`useSearchParams`), `AbortController`, tombol Detail per kartu; `hal` di luar jangkauan dialihkan; isian tidak valid ditandai `aria-invalid` |
| `/events/:id` (baru) | `EventDetailPage.jsx`, `RingkasanPertandingan.jsx` | admin, member | Info, peserta, tim, jadwal & skor, statistik + MOTM (football), dokumentasi. Kolom bayar dan pot hanya admin; kehadiran hanya setelah konfirmasi; draft/404 -> "Event tidak ditemukan"; `kembaliKe` hanya `/profile` atau `/events?...`; tanggal WIB |
| `/profile`, `/events/:id/tim`, `/pertandingan`, `/dokumentasi` | `ProfilePage.jsx`, `EventTeamsPage.jsx`, `EventMatchesPage.jsx`, `EventDocsPage.jsx` | - | Tautan "Detail" / "Ringkasan event" |

   Helper `api.js`: `cariEvent(filter, options)`, `getEventDetail(eventId)`.
4. Tes: `eventSearch.test.js` (80), `eventSearchGaps.test.js` (147: parameter ganda, 15 probe draft, wildcard literal dengan evaluator Prisma palsu, `noHp`, tanggal, paging, 500 kombinasi acak); `eventServiceF3.test.js`, `accessControl.test.js` (`ROUTES` `/api/events?q=x`) disesuaikan. Backend 40 file, 3540 lulus; lint/build lulus.
5. Terbuka: verifikasi `escapeLike` di DB dev (syarat merge) dan pertimbangan mengunci versi Prisma (`^5.22.0`); uji browser; masalah lama `GET /api/events/:id` mengirim `skillPot`, `tglBergabung`, `isActive` pemain lain ke member (kandidat tugas terpisah); `formatDateTime` di halaman lain masih zona browser.

## 4. Modul Event non-football

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-40 | Admin membuat event non-football: tanggal, nama event, jenis kegiatan (misalnya touring, jalan-jalan), nilai poin, kuota peserta opsional. | BR-17 | [ada] (branch `feat/event-f3`, belum di-merge; `jenis = non_football`). Riwayat: [rencana] v0.5 |
| FR-41 | Member mendaftar dan membatalkan pendaftaran; ditolak bila kuota (jika ada) penuh. | BR-17, BR-06 | [ada] (branch `feat/event-f3`, belum di-merge; tanpa posisi). Riwayat: [rencana] v0.5 |
| FR-42 | Simpan link dokumentasi event. | BR-15 | **[ada]** (v0.11.5, 2026-12-14: di `main` lewat PR #22 `c2260bc`, berlaku untuk `non_football`; verifikasi prod tertunda). Riwayat: [rencana]. Update 2026-12-13: diusulkan di F5c, belum disetujui. Update 2026-12-14 (v0.11): rencana `rencana/2026-12-14-link-dokumentasi-event.md` **disetujui**; berlaku sama untuk event `non_football` (tanpa aturan khusus per `jenis`), rincian di FR-30. Update 2026-12-14 (v0.11.1): T1 (skema, migrasi offline, validasi murni) selesai; lihat FR-30. Update 2026-12-14 (v0.11.2): T2 endpoint selesai, berlaku sama untuk `non_football`; kontrak di 3.12. Tetap [rencana] sampai merge. Update 2026-12-14 (v0.11.3): T3 tes celah dan T4 halaman `/events/:id/dokumentasi` selesai (tautan juga di kartu event non-football); belum uji browser; lihat 3.12 no. 6-7 |
| FR-43 | Riwayat event non-football dapat dicari dan dilihat. | BR-16 | [rencana]. Update 2026-12-13: diusulkan di F5c (pencarian riwayat + halaman detail event), belum disetujui. Update v0.11.17 (direncanakan): [rencana riwayat event](rencana/2026-12-14-riwayat-event.md) (usulan, menunggu Q1-Q12; koreksi v0.11.18: disetujui pemilik 2026-12-14) berlaku untuk `non_football` (K1): pencarian `q` juga mencocokkan `jenisKegiatan`; halaman detail menampilkan info, peserta, dan dokumentasi (tanpa Tim/Jadwal/Statistik). Tetap [rencana]. Update v0.11.18: selesai di branch `feat/riwayat-event` (belum di-commit, 3.14); tetap [rencana] sampai merge |

Endpoint, model data, dan halaman: belum ada; akan ditentukan di rencana fitur.
Update 2026-12-12: ditentukan di rencana F3 (`rencana/2026-12-12-pendaftaran-event.md`), lihat 3.8 (field `jenis = non_football`, `jenisKegiatan`, `kuota`).
Update 2026-12-13: diimplementasikan di branch `feat/event-f3`. Endpoint sama dengan event football (3.4a), model data `Event` v0.6 (3.5), aturan 3.3a no. 7 dan 3.3b, halaman `/events` dan `/profile` (3.6). Event non-football tidak bisa diacak atau disimpan hasil drawing-nya (400); `PUT` posisi peserta ditolak (400).

## 5. Modul Poin

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-50 | Setiap event memiliki nilai poin. | BR-07, BR-09, BR-17 | [sebagian] (branch `feat/event-f3`: `Event.nilaiPoin` 0..100000 disimpan dan diisi di form event; pemberian poin di F4). Riwayat: [rencana] v0.5. **Update 2026-12-13 (v0.8): [ada] (branch `feat/points-f4`)**: `nilaiPoin` dipakai saat konfirmasi kehadiran; perubahan setelah konfirmasi direkonsiliasi (5.2) |
| FR-51 | Setelah event selesai, admin menandai kehadiran peserta. | BR-18 | [rencana]. Update 2026-12-13: [rencana] F4 disetujui (`rencana/2026-12-13-kehadiran-poin.md`); tandai hadir lalu konfirmasi kehadiran. **Update 2026-12-13 (v0.8): [ada] (branch `feat/points-f4`, `1de4ca6`, `efd8c9e`)**: tandai hadir hanya event `closed`/`completed` yang `tglEvent`-nya sudah lewat; konfirmasi mengisi yang belum ditandai menjadi tidak hadir |
| FR-52 | Poin diberikan otomatis ke peserta yang hadir; satu kali per member per event. | BR-07, BR-18 | [rencana]. Update 2026-12-13: [rencana] F4 disetujui (`rencana/2026-12-13-kehadiran-poin.md`); pemicu = konfirmasi kehadiran (`keputusan/2026-12-13-waktu-pemberian-poin.md`), "satu kali" dijamin lewat rekonsiliasi delta ledger. **Update 2026-12-13 (v0.8): [ada] (branch `feat/points-f4`)**: ledger `point_transactions`, rekonsiliasi delta (5.2); dua konfirmasi bersamaan menulis sekali (diuji simulasi) |
| FR-53 | Member melihat total poin dan riwayat poin per event. | BR-07 | [rencana]. Update 2026-12-13: [rencana] F4 disetujui (`rencana/2026-12-13-kehadiran-poin.md`); `totalPoin` + poin per event di `/api/me/profile`. **Update 2026-12-13 (v0.8): [ada] (branch `feat/points-f4`)**: `totalPoin`, `poin`, `hadir`, `kehadiranDikonfirmasi` per event di `/api/me/profile` dan Profil Saya |
| FR-54 | Leaderboard poin member. | BR-08 | [rencana]. Update 2026-12-13: [rencana] F4 disetujui (`rencana/2026-12-13-kehadiran-poin.md`); aturan di `keputusan/2026-12-13-leaderboard.md`. **Update 2026-12-13 (v0.8): [ada] (branch `feat/points-f4`)**: `GET /api/points/leaderboard`, halaman `/leaderboard` |

Endpoint, model data, dan halaman: belum ada.
Update 2026-12-13 (v0.8): ada di branch `feat/points-f4`, lihat 5.2.

### 5.1 Rencana F4 (disetujui 2026-12-13)

Rincian: [rencana/2026-12-13-kehadiran-poin.md](rencana/2026-12-13-kehadiran-poin.md). Semua butir di bawah [rencana] sampai implementasi selesai.

1. Keputusan pemilik 2026-12-13 (menjawab pertanyaan terbuka Q1-Q4):
   1. Q1 waktu pemberian poin: setelah admin mengonfirmasi kehadiran, bukan saat daftar ([keputusan](keputusan/2026-12-13-waktu-pemberian-poin.md)).
   2. Q2 leaderboard: semua member; semua waktu + per tahun; hanya pemain aktif; tanpa `noHp`; urut `totalPoin`, `jumlahHadir`, `nama`; seri = rank sama ([keputusan](keputusan/2026-12-13-leaderboard.md)).
   3. Q3 event lama: tanpa poin retroaktif otomatis; admin isi `nilaiPoin` lalu konfirmasi per event ([keputusan](keputusan/2026-12-13-poin-event-lama.md)).
   4. Q4 bonus poin manual: ditunda; ledger mendukung `jenis = 'manual'` ([keputusan](keputusan/2026-12-13-bonus-poin-manual.md)).
2. Model data (aditif):
   1. `EventParticipant`: `hadir`, `hadirDitandaiPada`, `hadirDitandaiOleh`.
   2. `Event`: `kehadiranDikonfirmasiPada`, `kehadiranDikonfirmasiOleh`. Pemicu poin = `kehadiranDikonfirmasiPada`, bukan status `completed` (sudah dipakai `save-teams`). Koreksi 2026-12-13 (v0.10, F5a): `save-teams` kini mengubah `draft`/`open` -> `closed` saja, tidak lagi `completed`.
   3. Tabel baru `point_transactions` (ledger): FK `RESTRICT` ke `players` dan `events`, `dibuat_oleh` FK `SET NULL` ke `users`, `jumlah` (boleh negatif), `jenis` `'kehadiran'` | `'manual'`.
   4. Total poin = `SUM` ledger, tidak disimpan.
3. Aturan poin: rekonsiliasi delta dalam transaksi + `lockEvent`; klik ganda tidak dobel, koreksi menulis baris negatif, perubahan `nilaiPoin` menulis baris selisih.
4. Endpoint direncanakan:

| Method | Path | Akses | Isi | Status |
| --- | --- | --- | --- | --- |
| GET / PUT | `/api/events/:id/attendance` | admin | Lihat / tandai kehadiran peserta | [rencana] |
| POST | `/api/events/:id/attendance/confirm` | admin | Konfirmasi kehadiran + rekonsiliasi poin (idempoten) | [rencana] |
| GET | `/api/points/leaderboard?periode=semua\|tahun&tahun=` | member | Leaderboard tanpa `noHp` | [rencana] |
| GET | `/api/me/profile` | member (diri sendiri) | Ditambah `totalPoin` dan poin per event | [rencana] (perubahan) |
| PUT | `/api/events/:id` | admin | Rekonsiliasi bila `nilaiPoin` berubah | [rencana] (perubahan) |
| DELETE | `/api/events/:id`, `/api/events/:eventId/participants/:participantId` | admin | 409 bila sudah ada poin / kehadiran dikonfirmasi | [rencana] (perubahan) |

5. Halaman direncanakan: UI kehadiran admin (T5), poin di Profil Saya dan halaman leaderboard (T6). Nama file/route: belum diketahui.

Update 2026-12-13: semua butir 5.1 sudah diimplementasikan di branch `feat/points-f4` (s.d. `168668f`); rincian di 5.2. Tabel 5.1 disimpan sebagai riwayat.

### 5.2 Implementasi F4 (v0.8, branch `feat/points-f4`, belum di `main`)

Migrasi belum dijalankan ke DB mana pun; belum diuji di browser. Checklist deploy di [rencana F4](rencana/2026-12-13-kehadiran-poin.md).

Update 2026-12-13 (v0.8.1): F4 sudah di `main` lewat PR #11 (`8dab262`); keterangan "branch `feat/points-f4`, belum di `main`" di dokumen ini sudah usang. FR-50 s.d. FR-54 [ada] di `main`. Uji browser dan status migrasi/deploy prod: belum diketahui. 1282 tes lulus di `8dab262` (dokumentator).

**Endpoint**

| Method | Path | Akses | Request | Response | Galat | Status |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/events/:id/attendance` | admin | | `{ data: { eventId, judul, jenis, status, tglEvent, nilaiPoin, bisaDitandai, alasanTidakBisa, kehadiranDikonfirmasi, kehadiranDikonfirmasiPada, kehadiranDikonfirmasiOleh, ringkasan: { total, hadir, tidakHadir, belumDitandai }, peserta: [{ participantId, playerId, nama, playerAktif, posisiUntukEvent, hadir, hadirDitandaiPada, poin }] } }` | 404 event | [ada] |
| PUT | `/api/events/:id/attendance` | admin | `{ kehadiran: [{ participantId, hadir: true\|false }] }` (1..500 item, tanpa duplikat) | sama dengan GET + `transaksiBaru` (jumlah baris ledger yang ditulis) | 400 body; 404 peserta bukan milik event (tidak ada yang ditulis); 409 status bukan `closed`/`completed` atau sebelum `tglEvent`; 503 | [ada] |
| POST | `/api/events/:id/attendance/confirm` | admin | | sama dengan GET + `transaksiBaru`; idempoten | 409 status/tanggal, 409 tanpa peserta; 503 | [ada] |
| GET | `/api/points/leaderboard?periode=semua\|tahun&tahun=YYYY` | member | `periode` default `semua`; `tahun` hanya dengan `periode=tahun`, default tahun ini (WIB), 2000..2100 | `{ data: { periode, tahun, peringkat: [{ rank, playerId, nama, totalPoin, jumlahHadir }] } }` | 400 query | [ada] |
| GET | `/api/me/profile` | member (diri sendiri) | | ditambah `totalPoin`; tiap item `events` ditambah `kehadiranDikonfirmasi`, `hadir` (`null` sampai konfirmasi), `poin` (bersih dari event itu) | | [ada] (diubah v0.8) |
| PUT | `/api/events/:id` | admin | | setelah konfirmasi: `nilaiPoin` berubah -> baris selisih ditulis di transaksi yang sama | 409 `status` ke `draft`/`open`; 409 `tglEvent` berbeda | [ada] (diubah v0.8) |
| DELETE | `/api/events/:id` | admin | | | 409 bila sudah dikonfirmasi atau ada baris ledger (FK `RESTRICT` P2003 juga dipetakan ke 409) | [ada] (diubah v0.8) |
| DELETE | `/api/events/:eventId/participants/:participantId` | admin | | | 409 bila peserta punya baris ledger di event itu; setelah konfirmasi juga 409 bila `hadir = true` | [ada] (diubah v0.8) |
| DELETE | `/api/events/:id/registration` | member (diri sendiri) | | | 409 setelah konfirmasi atau bila ada baris ledger | [ada] (diubah v0.8) |

**Aturan kehadiran dan rekonsiliasi (`services/pointService.js`)**

1. Kehadiran hanya bisa ditandai/dikonfirmasi untuk event `closed` atau `completed` dan setelah `tglEvent` lewat.
2. `hadir`: `null` = belum ditandai, `true` = hadir, `false` = tidak hadir. Konfirmasi mengubah semua `null` menjadi `false` dan mengisi `kehadiranDikonfirmasiPada/Oleh` (sekali; konfirmasi ulang tidak mengubah waktu).
3. Rekonsiliasi (hanya untuk event terkonfirmasi), dalam transaksi + `lockEvent`: target per peserta = `nilaiPoin` bila `hadir = true`, selain itu 0; delta = target - `SUM(poin)` ledger `jenis = 'kehadiran'` untuk event + pemain; baris ditulis hanya bila delta bukan 0 (`alasan` "Poin kehadiran event" atau "Koreksi poin kehadiran").
4. Dipanggil oleh: `PUT /attendance` (setelah konfirmasi), `POST /attendance/confirm`, `PUT /api/events/:id` bila `nilaiPoin` berubah.
5. Total poin = `SUM(poin)` seluruh ledger pemain; tidak disimpan.
6. Leaderboard: hanya pemain aktif dengan `totalPoin > 0` atau `jumlahHadir > 0`; urut `totalPoin`, `jumlahHadir`, `nama` (locale `id`); rank kompetisi (1, 1, 3) bila `totalPoin` dan `jumlahHadir` sama. `jumlahHadir` = peserta `hadir = true` di event terkonfirmasi. Periode tahun: `[1 Jan 00:00 WIB, 1 Jan tahun berikutnya)` dari `tglEvent`; transaksi tanpa event memakai `created_at`.
7. Kunci setelah konfirmasi (diusulkan, [keputusan](keputusan/2026-12-13-kunci-setelah-konfirmasi.md)): `tglEvent` dan status (hanya `closed`/`completed`) dikunci; konfirmasi tidak bisa dibatalkan; `nilaiPoin` boleh diubah dengan rekonsiliasi; hapus peserta hanya bila `hadir !== true` dan tanpa baris ledger; drawing ulang tetap bisa (poin tidak terpengaruh).

**Model data (migrasi `20261214090000_points_attendance`, aditif)**

| Tabel / model | Field | Tipe | Keterangan |
| --- | --- | --- | --- |
| `events` (`Event`) | `kehadiranDikonfirmasiPada` | DateTime? (`kehadiran_dikonfirmasi_pada`) | Pemicu poin |
| `events` | `kehadiranDikonfirmasiOleh` | Int? (`kehadiran_dikonfirmasi_oleh`) | `users.id`, tanpa FK |
| `event_participants` (`EventParticipant`) | `hadir` | Boolean? | `null` = belum ditandai |
| `event_participants` | `hadirDitandaiPada` | DateTime? (`hadir_ditandai_pada`) | |
| `event_participants` | `hadirDitandaiOleh` | Int? (`hadir_ditandai_oleh`) | `users.id`, tanpa FK |
| `point_transactions` (`PointTransaction`, baru) | `id` | Int, PK | |
| | `playerId` | Int (`player_id`) | FK `players`, `ON DELETE RESTRICT` |
| | `eventId` | Int? (`event_id`) | FK `events`, `ON DELETE RESTRICT`; `null` untuk `manual` kelak |
| | `jenis` | String | `kehadiran` / `manual` (`manual` belum dipakai) |
| | `poin` | Int | Bisa negatif |
| | `alasan` | String? | |
| | `dibuatOleh` | Int? (`dibuat_oleh`) | FK `users`, `ON DELETE SET NULL` |
| | `createdAt` | DateTime (`created_at`) | |

Indeks: `point_transactions(player_id)`, `point_transactions(event_id, player_id, jenis)`. Data lama: semua kolom baru `NULL`, ledger kosong; event lama tidak mendapat poin otomatis.

**Halaman frontend**

| Halaman | Route | Fungsi |
| --- | --- | --- |
| `AttendancePanel.jsx` (modal di `EventManagementPage.jsx`) | `/events` (admin) | Centang hadir/tidak hadir per peserta, simpan, tombol "Konfirmasi & beri poin" dengan dialog (disabled saat menyimpan); badge "Kehadiran dikonfirmasi" di kartu event |
| `EventManagementPage.jsx` (form event) | `/events` | Setelah konfirmasi: input tanggal dikunci; hint + dialog konfirmasi bila `nilaiPoin` diubah |
| `ProfilePage.jsx` | `/profile` | Total poin; kolom kehadiran dan poin per event |
| `LeaderboardPage.jsx` | `/leaderboard` (menu, member dan admin) | Semua waktu / per tahun (tahun default WIB) |

## 6. Modul Pengacakan tim

### 6.1 Kebutuhan fungsional

| ID | Kebutuhan | BR | Status |
| --- | --- | --- | --- |
| FR-60 | Pengacakan generik dari config (`jumlah_tim`, `clr`, `gk`, `pots`) tanpa membuat event. | BR-19 | [ada] |
| FR-61 | Pengacakan per event dari peserta: dikelompokkan per `posisiUntukEvent`, lalu per `skillPot`; tiap pot dibagi round-robin ke urutan tim yang diacak; kapasitas per tim mengikuti formasi; warna dari `TeamColor` aktif (diambil sebanyak `jumlahTim`, diacak). | BR-12 | [ada]. Update 2026-12-13: [rencana] F5a: pemain dipindah ke tim lain yang masih ada tempat; sisa dan peserta tanpa posisi valid menjadi `cadangan`; respons tanpa `noHp` (keputusan `keputusan/2026-12-13-peserta-cadangan.md`). **Update 2026-12-13 (v0.10): [ada] di branch `feat/teams-f5a`**: pemain ke tim yang masih ada tempat dengan isi paling sedikit; kapasitas dari `formasi` x `jumlahTim` (bukan kolom `jumlah*`); 6.2 per event no. 5-8 |
| FR-62 | Admin menyimpan dan mengubah config pengacakan generik. | BR-19 | [ada] |

### 6.2 Algoritma

**Generik (`backend/randomizer.js`, `randomize(config)`)**

1. `jumlah_tim` harus > 0.
2. Untuk setiap pot dan posisi (`#DEF`, `#MID`, `#FW`): acak pemain (Fisher-Yates) dan acak urutan tim;
   pemain ke-i masuk tim ke-i. Pemain melebihi jumlah tim diabaikan.
3. `clr` (warna) dan `gk` (kiper) diacak dan dibagi satu per tim.
4. Hasil: `[{ teamId, players: { "#CLR": [], "#GK": [], "#DEF": [], "#MID": [], "#FW": [] } }]`.

**Per event (`randomizerService.randomizeEvent`)**

1. Event harus ada. (v0.6) Event harus `jenis = football` dengan `jumlahTim` valid; selain itu 400.
2. Pemain per posisi dikelompokkan per pot (urut pot naik), tiap pot diacak, tim diacak, lalu round-robin.
3. Pemain tidak ditempatkan bila tim tujuannya sudah penuh untuk posisi itu (pemain tersebut tidak masuk tim mana pun).
4. Hasil: `[{ teamId, teamColor, players: { GK: [Player], DEF, MID, FW } }]`.

Perubahan v0.10 (F5a, branch `feat/teams-f5a`, `aa64523`, `66a34ce`); no. 3 dan 4 di atas tidak berlaku lagi:

5. Kapasitas per tim dari `formasi` lewat `registrationService.footballLayout` (sumber sama dengan kuota pendaftaran), bukan kolom `jumlahDef/Mid/Fw`. Formasi null/tidak dikenal atau `jumlahTim` tidak valid -> 400 `"Event has no valid formation or number of teams."`.
6. Per posisi, per pot (urut naik): pot diacak, urutan tim diacak, tiap pemain masuk tim yang **masih ada tempat dengan isi paling sedikit** untuk posisi itu.
7. Cadangan = pemain yang tetap tidak muat + peserta dengan `posisiUntukEvent` bukan GK/DEF/MID/FW. Cadangan tidak disimpan.
8. Hasil: `{ teams: [{ teamId, teamColor, players: { GK, DEF, MID, FW } }], cadangan: [...] }`. Pemain `{ id, nama, skillPot, posisiDefault }`; cadangan + `posisiUntukEvent`; tanpa `noHp`. Warna dari `TeamColor` aktif (`take: jumlahTim`, diacak); bila warna aktif kurang dari `jumlahTim`, tim sisa bernama `"Tim n"`.

Tes: `backend/tests/randomizerService.test.js` (shuffle tidak memutasi input, satu pemain per pot per tim,
tidak melebihi kapasitas, tidak ada pemain ganda) dan `backend/tests/formationService.test.js`.

### 6.3 Endpoint

| Method | Path | Akses | Request | Response | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/config` | admin | | Objek config (`jumlah_tim`, `clr`, `gk`, `pots`); field `users` dibuang | [ada] |
| POST | `/api/config` | admin | Objek config | `{ success: true, message }` | [ada] |
| POST | `/api/randomize` | admin | | Array tim (format generik, tanpa pembungkus `data`) | [ada] |
| POST | `/api/events/:id/randomize` | admin | | `{ data: { teams } }`. v0.10: `{ data: { teams, cadangan } }` (3.10) | [ada] |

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
| `ResultsPage.jsx` | `/results` | Tampilkan hasil; acak ulang dengan animasi (5 kali panggilan `/api/randomize`; admin saja sejak v0.2). v0.10: hanya hasil generik; hasil per event di `/events/:id/tim`. v0.10.4: halaman khusus admin (`ProtectedRoute adminOnly`; member diarahkan ke `/events`); cabang tampilan member di `ResultsPage.jsx` kini tidak terjangkau (belum dibersihkan) |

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
| BR-01 | FR-01, FR-02, FR-05, FR-07, FR-08 |
| BR-02 | FR-03, FR-16 |
| BR-03 | FR-04, FR-06, FR-17 |
| BR-04 | FR-10 s.d. FR-13, FR-16, FR-18 |
| BR-05 | FR-06, FR-14, FR-15, FR-17, FR-18 |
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
| BR-24 | FR-32 |
| BR-25 | FR-33 |
| BR-26 | FR-34 |

## 9. Riwayat perubahan

| Tanggal | Versi | Perubahan | Oleh |
| --- | --- | --- | --- |
| 2026-12-12 | 0.1 | Dokumen awal dari kode di `main` (termasuk perubahan belum di-commit) | dokumentator |
| 2026-12-12 | 0.2 | F1 (branch `feat/auth-f1`): FR-03, FR-04 [ada]; FR-05 diperbarui; FR-16 baru; alur login dan kelola user baru; endpoint `/api/me` dan `/api/users`; kolom Akses di semua tabel endpoint; level akses dan kode galat 401/403/409; R-01 teratasi, R-02 tetap, R-04 s.d. R-06 baru; catatan 3.7 no. 6 teratasi | dokumentator |
| 2026-12-12 | 0.3 | Rencana F2 disetujui: FR-14, FR-15 tetap [rencana] dengan rujukan `rencana/2026-12-12-akun-member.md`; catatan 1.6 no. 1; R-04 dan R-05 diberi update. Endpoint dan model data F2 belum ditulis (menunggu T1/T2) | dokumentator |
| 2026-12-12 | 0.4 | F2 (branch `feat/member-f2` s.d. `050c5ec`): FR-14, FR-15 [ada]; FR-05 [ada] di branch F2; FR-06, FR-07, FR-17, FR-18 baru; alur 1.2d; aturan validasi 1.2c no. 8-11 dan 2.2 no. 6-7; endpoint F2 (`/api/me/password`, `/api/me/profile`, `/api/logout`, `/api/players/:id/account`, perubahan `/api/users`, `/api/players`); model `User` (`playerId`, `mustChangePassword`, `tokenVersion`); halaman `/profile`, `/change-password`; R-04 teratasi setelah F2 dideploy; 404 JSON `/api`, larangan reset password sendiri, seed `mustChangePassword` dicatat sedang dikerjakan | dokumentator |
| 2026-12-12 | 0.4.1 | Koreksi status: 404 JSON `/api` tak dikenal, larangan reset password sendiri (400), seed `mustChangePassword = true` selesai di `3257b27`; UI Kelola User menyembunyikan Reset Password untuk akun sendiri (`923daba`); 701 tes lulus | dokumentator |
| 2026-12-13 | 0.4.2 | Catatan status: F1/F2 sudah di `main` (`94c705d`); panel "Kebutuhan" (tampilan kuota per posisi) dicatat; isi FR dan endpoint tidak berubah | dokumentator |
| 2026-12-12 | 0.5 | Rencana F3 disetujui: FR-20, FR-22, FR-23 diberi update [rencana] F3; FR-24, FR-40, FR-41 [rencana] dengan rujukan rencana F3; FR-50 sebagian di F3 (nilai poin disimpan); bagian 3.8 baru (model data, status, endpoint direncanakan); catatan modul 4 diperbarui | dokumentator |
| 2026-12-13 | 0.6 | F3 (branch `feat/event-f3` s.d. `01f49fc`): FR-20, FR-22, FR-23, FR-24, FR-40, FR-41 menjadi [ada]; FR-50 dan FR-31 [sebagian] (nilai poin disimpan); FR-26, FR-27 diberi update; level akses v0.6 (daftar/batal diri sendiri, draft tersembunyi, 503); alur 3.2a; aturan 3.3a, 3.3b; endpoint 3.4a; model `Event` / `EventParticipant` v0.6; halaman v0.6; catatan 3.7 no. 1 dan 5 teratasi, no. 3 dan 4 ditunda ke F5, no. 7-9 baru; 3.8 no. 6; modul 4 dan 6.2 diperbarui | dokumentator |
| 2026-12-13 | 0.7 | Rencana F4 disetujui: FR-51 s.d. FR-54 tetap [rencana] dengan rujukan rencana F4; bagian 5.1 baru (keputusan Q1-Q4, model data, aturan rekonsiliasi, endpoint direncanakan) | dokumentator |
| 2026-12-13 | 0.8 | F4 (branch `feat/points-f4` s.d. `168668f`): FR-50 s.d. FR-54 menjadi [ada]; level akses v0.8 (route F4, privasi kehadiran); bagian 5.2 baru (endpoint, aturan rekonsiliasi dan leaderboard, kunci setelah konfirmasi, model data, halaman); tes 1282 | dokumentator |
| 2026-12-13 | 0.9 | Rencana F5 (F5a disetujui, F5b/F5c usulan): FR-25, FR-26, FR-61 diberi update [rencana] F5a; FR-28, FR-29, FR-30, FR-42, FR-43 diberi rujukan usulan F5b/F5c; catatan 3.7 no. 3, 4, 7 diperbarui; bagian 3.9 baru | dokumentator |
| 2026-12-13 | 0.10 | F5a (branch `feat/teams-f5a` s.d. `66a34ce`, belum di `main`): FR-25, FR-26, FR-61 [ada] di branch; bagian 3.10 baru (kontrak randomize/save-teams, 14 pesan galat, cadangan, hapus peserta menghapus penugasan tim, halaman `/events/:id/tim`); 6.2 per event no. 5-8; catatan 3.7 no. 2-4, 7 teratasi; koreksi 5.1 (`save-teams` tidak lagi `completed`); tes 1435 | dokumentator |
| 2026-12-13 | 0.10.1 | F5a di `main` (PR #12, `ce78924`): catatan di 3.10; rencana penutupan drawing per event (`rencana/2026-12-13-penutupan-drawing-event.md`, menunggu) dirujuk. Tidak ada FR baru, status FR tidak berubah | dokumentator |
| 2026-12-13 | 0.10.2 | Navigasi sidebar (branch `feat/sidebar-menu`, belum di `main`): catatan di 1.5 (sidebar kiri, `NavLink` aktif, ☰ + `localStorage` `sidebarHidden`, overlay HP ≤ 768px). Tidak ada FR, endpoint, atau model data baru; status FR tidak berubah | dokumentator |
| 2026-12-13 | 0.10.3 | Menu "Results" disembunyikan untuk member (catatan di 1.5; menu member 4 item); route `/results` tidak berubah. Tidak ada FR, endpoint, atau model data baru | dokumentator |
| 2026-12-13 | 0.10.4 | Route `/results` `adminOnly` (keputusan pemilik): catatan di 1.2a no. 7, 1.5, dan 6.5; hak akses halaman `/results` = admin. Tidak ada FR, endpoint, atau model data baru. Koreksi: kolom Versi di header tertulis 0.10.2 padahal riwayat sudah 0.10.3; kini 0.10.4 | dokumentator |
| 2026-12-13 | 0.10.5 | Rencana rinci F5b (`rencana/2026-12-13-pertandingan-f5b.md`, menunggu): update di FR-27, FR-28, FR-29; usulan model diganti (`pertandingan`, `kejadian_pertandingan`, `motm_event`; tanpa kolom baru di `events`). Status FR tidak berubah ([rencana]/[sebagian]) | dokumentator |
| 2026-12-13 | 0.10.6 | Rencana F5b disetujui pemilik (semua default Q1-Q13, K1-K2): update di FR-28, FR-29; keputusan `keputusan/2026-12-13-statistik-pertandingan.md`. Status FR tidak berubah ([rencana]) | dokumentator |
| 2026-12-13 | 0.10.7 | F5b T2 di `feat/pertandingan-f5b` (`faeeffa`, lokal): bagian 3.11 baru (kontrak endpoint, guard kode lama, risiko deploy); update di FR-28, FR-29. Status FR tidak berubah ([rencana] sampai merge) | dokumentator |
| 2026-12-13 | 0.10.8 | Keputusan pemilik I1 (A3 hanya mengunci ganti `timA`/`timB`) dan I3 (`waktuMulai` tanpa offset = WIB +07:00) dicatat di 3.11 no. 6. Status FR tidak berubah | dokumentator |
| 2026-12-13 | 0.10.9 | 3.11: perbaikan temuan T3 no. 1-4 (parse `waktuMulai`, `MAX_ID`, pesan `CONFLICT`, MOTM `""` -> 400), I3 diterapkan, migrasi F5b diterapkan di DB dev, tes 2056 lulus. Status FR tidak berubah | dokumentator |
| 2026-12-13 | 0.10.10 | 3.11: hasil uji service F5b di DB dev (19/19 lulus), risiko timeout transaksi (no. 9), frontend T4/T5 (no. 10). Status FR tidak berubah ([rencana] sampai merge) | dokumentator |
| 2026-12-14 | 0.10.11 | 3.11 no. 11: hasil review T6 dan perbaikan (`UPDATE_HAS_MOTM` 409, tahun `waktuMulai` 2000-2100, ringkasan setelah commit, form ubah hanya field berubah), keputusan tertunda `tglEvent`/P1, tes 2082 lulus; commit `4e70968`. Status FR tidak berubah | dokumentator |
| 2026-12-14 | 0.11 | Rencana link dokumentasi event (`rencana/2026-12-14-link-dokumentasi-event.md`) disetujui pemilik (semua default Q1-Q11): rujukan rencana dan ringkasan kontrak di FR-30, FR-42; keputusan `keputusan/2026-12-14-link-dokumentasi-event.md`. Status FR tidak berubah ([rencana]) | dokumentator |
| 2026-12-14 | 0.11.1 | Link dokumentasi T1: catatan di FR-30 dan FR-42 (skema `DokumentasiEvent`, migrasi offline belum diterapkan ke DB dev, validasi murni lebih ketat dari rencana, 38 tes unit). Status FR tidak berubah ([rencana]) | dokumentator |
| 2026-12-14 | 0.11.2 | Link dokumentasi T2: bagian 3.12 baru (kontrak final 4 endpoint, aturan, `MSG.BODY_INVALID`, model data dengan CHECK `url ~` peka huruf besar); catatan di FR-30, FR-42. Status FR tidak berubah ([rencana]) | dokumentator |
| 2026-12-14 | 0.11.3 | Link dokumentasi T3 dan T4: 3.12 no. 6 (tes celah, temuan (a)-(d)) dan no. 7 (halaman `EventDocsPage`, tautan, `api.js`, keamanan render); catatan di FR-30, FR-42. Koreksi: kolom Versi di header tertulis 0.11 padahal riwayat sudah 0.11.2; kini 0.11.3. Status FR tidak berubah ([rencana] sampai merge) | dokumentator |
| 2026-12-14 | 0.11.4 | Bagian 0 "Handler galat global" baru (`mapUnhandledError`, 6 pemetaan, catatan R5); 3.12 no. 8 (commit `4e1f0b5`, `urutan` POST maks. 1000) dan no. 9 (review T5, `judul` menolak karakter zero-width, perbaikan S1/S2/R3/R4 halaman, 2538 tes); koreksi nama asset di no. 7. Status FR tidak berubah ([rencana] sampai merge) | dokumentator |
| 2026-12-14 | 0.11.5 | F5b (PR #21 `61721d9`) dan link dokumentasi (PR #22 `c2260bc`) di `main`: FR-28, FR-29, FR-30, FR-42 menjadi [ada] dengan catatan verifikasi prod tertunda; judul 3.11, 3.12, Handler galat global diberi update; catatan status v0.11.5. Rencana rate limit login disetujui: FR-08 usulan [rencana], bagian 1.7 baru, R-05 dan matriks BR-01 diperbarui | dokumentator |
| 2026-12-14 | 0.11.6 | Rate limit login T1 dan T2 selesai (belum di-commit, 2630 tes lulus, uji DB dev tertunda P1001): catatan di FR-08 dan 1.7 (termasuk `kunciUntukLogin` tanpa limit bila `JWT_SECRET` kosong). FR-08 tetap [rencana] (dalam pengerjaan) | dokumentator |
| 2026-12-14 | 0.11.7 | Rate limit login T3, T4, T5 + perbaikan temuan wajib (kunci kedaluwarsa memulai jendela baru): catatan di FR-08 dan 1.7 (perubahan A3, perilaku frontend 429, temuan no. 3-5 menunggu pemilik). FR-08 tetap [rencana] (dalam pengerjaan; uji Neon `dev` tertunda, belum di-commit) | dokumentator |
| 2026-12-14 | 0.11.8 | Rencana form event ringkas, HTM, status bayar + catatan (`rencana/2026-12-14-form-event-htm-bayar.md`, usulan, menunggu Q1-Q16): bagian 3.13 baru dengan usulan FR-32, FR-33, FR-34 [rencana], ringkasan model data dan temuan kode; matriks BR-24 s.d. BR-26 (usulan). FR lama tidak berubah | dokumentator |
| 2026-12-14 | 0.11.9 | Rencana form event/HTM/bayar disetujui (semua default Q1-Q16). T6 selesai di `feat/form-event-ringkas` (commit `6c43e40`, belum PR): FR-34 menjadi [sebagian] (form ringkas; Pengaturan Tim + Pot Pemain di Drawing Tim belum); 3.13 diberi hasil T6 dan catatan review. FR-32, FR-33 tetap [rencana] | dokumentator |
| 2026-12-14 | 0.11.10 | PR #24 (rate limit, `38f9343`) dan PR #25 (T6, `64d4cfd`) di-merge pemilik: FR-08 [ada] di `main` dengan verifikasi prod tertunda (R-05 tetap terbuka sampai 429 di prod terbukti); FR-34 [sebagian] di `main`; catatan status v0.11.10; 3.13 diberi hasil T1 bagian A (model data, migrasi offline, validasi `htm`, daftar hitam privasi; branch `feat/htm-bayar-peserta`, belum di-commit); FR-32/FR-33 tetap [rencana]; matriks: label "usulan" dihapus dari FR-08 dan BR-24 s.d. BR-26 (sudah disetujui) | dokumentator |
| 2026-12-14 | 0.11.11 | Bagian A T2 selesai di `feat/htm-bayar-peserta` (belum di-commit, 2878 tes lulus): 3.13 diberi "Hasil T2 bagian A" (endpoint `PUT .../pembayaran`, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, `htm`/`sudahBayar` di profil, aturan validasi); catatan di FR-32/FR-33 dan catatan status v0.11.11. FR-32/FR-33 tetap [rencana] (T3, T4 berjalan) | dokumentator |
| 2026-12-14 | 0.11.12 | Bagian A T3 (frontend), T4 (tes celah), T5 (review) dan perbaikan selesai di `feat/htm-bayar-peserta` (belum di-commit, 3020 tes lulus): 3.13 diberi "Hasil T3, T4, T5 bagian A" (halaman, validasi `catatan` diperketat, tes penjaga privasi); catatan di FR-32/FR-33 dan catatan status v0.11.12. FR-32/FR-33 tetap [rencana] sampai merge (uji DB dev dan browser belum) | dokumentator |
| 2026-12-14 | 0.11.13 | PR #26 (bagian A, commit `1e3c172`, merge `67753a6`) di-merge pemilik: FR-32/FR-33 [ada] di kode `main`, verifikasi prod tertunda (migrasi `20261218090000_htm_pembayaran_peserta` di Neon `dev`/prod, Preview, Render, uji browser); catatan status v0.11.13. Bagian B T7 di `feat/drawing-pot-event` (belum di-commit, 3152 tes lulus): 3.13 diberi "Hasil T7 bagian B" (`pot_untuk_event`, `PUT /api/events/:id/pot`, `warna` di randomize, `pot` admin-only); FR-34 tetap [sebagian] | dokumentator |
| 2026-12-14 | 0.11.14 | Bagian B T8 (UI Pengaturan Tim + Pot Pemain di `/events/:id/tim`), T9 (tes celah 140 tes + review) dan perbaikan di `feat/drawing-pot-event` (belum di-commit, 3297 tes lulus; uji migrasi di Postgres dan uji browser belum): catatan status v0.11.14; 3.13 diberi "Hasil T8, T9 dan perbaikan bagian B" (perilaku halaman, koreksi urutan cek dan `updateMany` per nilai pot di `PUT /api/events/:id/pot`); FR-34 tetap [sebagian] sampai PR B di-merge | dokumentator |
| 2026-12-14 | 0.11.15 | T10 selesai: pembaruan `CLAUDE.md` (Peta fitur 1.6, 3.1.4-3.1.7, 3.2.3, butir 3.4; level akses bagian A/B) disetujui pemilik dan diterapkan sesi utama di `feat/drawing-pot-event` (belum di-commit, ikut PR B); catatan status v0.11.15; R6 tertutup. Status FR tidak berubah | dokumentator |
| 2026-12-14 | 0.11.16 | PR #27 (bagian B, commit `f834982` termasuk `CLAUDE.md` T10, merge `53ddeec`) di-merge pemilik: FR-34 [ada] di kode `main`, verifikasi prod tertunda (migrasi `20261219090000_pot_untuk_event` di Neon `dev` P1001, log build Production, snapshot, DB Preview, Render, uji browser); catatan status v0.11.16 | dokumentator |
| 2026-12-14 | 0.11.17 | Rencana riwayat event (`rencana/2026-12-14-riwayat-event.md`, usulan, menunggu Q1-Q12): catatan "direncanakan" di FR-26, FR-27, FR-43 dan catatan status v0.11.17. Status FR tidak berubah | dokumentator |
| 2026-12-14 | 0.11.18 | Koreksi: rencana riwayat event disetujui pemilik 2026-12-14 (semua default Q1-Q12; v0.11.17 ditulis sebelum persetujuan). T1-T6 selesai di `feat/riwayat-event` (belum di-commit): bagian 3.14 baru (parameter `GET /api/events`, halaman `/events/:id`, tes); catatan di FR-26, FR-27, FR-43 dan catatan status v0.11.18. Status FR tidak berubah sampai merge | dokumentator |
