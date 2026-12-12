# Rencana: Autentikasi server-side, peran, dan kelola user (Fase F1)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Perencana | perencana (agen) |
| Rujukan | BR-01, BR-02, BR-03; FR-01, FR-03, FR-04, FR-05; risiko FSD R-01 |
| Status persetujuan | disetujui (2026-12-12, oleh pemilik) |
| Branch | `feat/auth-f1` (sudah di-push ke origin; PR belum dibuat, menunggu pemilik) |
| Keputusan terkait | [keputusan/2026-12-12-metode-autentikasi.md](../keputusan/2026-12-12-metode-autentikasi.md), [keputusan/2026-12-12-pemetaan-peran.md](../keputusan/2026-12-12-pemetaan-peran.md), [keputusan/2026-12-12-hak-akses-member.md](../keputusan/2026-12-12-hak-akses-member.md) |

## Tujuan

1. Semua endpoint API dilindungi di server: token JWT di header `Authorization` dan cek peran per route.
2. Admin dapat menambah user, mengubah peran, menonaktifkan, dan me-reset password lewat UI.
3. Frontend memakai token, membedakan tampilan admin dan member, dan logout otomatis saat token tidak berlaku.
4. Menutup risiko FSD R-01 (endpoint tanpa autentikasi).

## Peta fase keseluruhan

| Fase | Isi | BR terkait | Status |
| --- | --- | --- | --- |
| F1 | Auth server-side + peran + kelola user | BR-01 s.d. BR-03 | selesai (rencana ini) |
| F2 | Akun member: relasi `Player` <-> `User` | BR-05 | direncanakan dan disetujui 2026-12-12: [rencana/2026-12-12-akun-member.md](2026-12-12-akun-member.md) |
| F3 | Pendaftaran event oleh member + kuota posisi | BR-06, BR-11, BR-17 | belum direncanakan rinci |
| F4 | Kehadiran dan poin + leaderboard | BR-07, BR-08, BR-18 | belum direncanakan rinci |
| F5 | Pertandingan, statistik, dokumentasi, riwayat event | BR-13 s.d. BR-16 | belum direncanakan rinci |
| F6 | Pre-order merchandise | BR-20 s.d. BR-23 | belum direncanakan rinci |

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | `authService`: login (bcrypt), sign/verify JWT HS256 7 hari dari `JWT_SECRET` tanpa default | api-dev | `backend/services/authService.js`, `backend/package.json` (jsonwebtoken), `backend/.env.example` | `backend/tests/authService.test.js` |
| T2 | Middleware `requireAuth` / `requireRole`, login mengembalikan token, `GET /api/me`, pasang akses di semua route | api-dev | `backend/middleware/auth.js`, `backend/services/roles.js`, `backend/services/playerPrivacy.js`, `backend/server.js` | `backend/tests/authMiddleware.test.js`, `backend/tests/playerPrivacy.test.js` |
| T3 | Klien API frontend (Bearer, logout saat 401) + route sadar peran, tombol aksi disembunyikan untuk member | web-dev | `frontend/src/api.js`, `frontend/src/App.jsx`, `frontend/src/LoginPage.jsx`, `frontend/src/*Page.jsx`, `backend/public/` | `npm run lint`, `npm run build`, uji manual |
| T4 | Kelola user: backend `/api/users` + halaman Kelola User | api-dev, web-dev | `backend/services/userService.js`, `backend/server.js`, `frontend/src/UserManagementPage.jsx` | `backend/tests/userService.test.js`, lint, build |
| T5 | Tes hak akses berbasis tabel untuk semua route (401/403/`noHp`/login) | penguji | `backend/tests/accessControl.test.js`, `backend/package.json` (supertest) | `cd backend && npm test` |
| T6 | Review keamanan dan perbaikan temuan | reviewer (perbaikan oleh api-dev/web-dev) | `backend/services/errors.js`, `authService.js`, `userService.js`, `playerService.js`, `eventService.js`, `randomizerService.js`, `server.js`, `frontend/src/api.js`, tes terkait | `npm test`, lint, build |

## Risiko

1. Token tidak dicabut saat reset password; token lama tetap berlaku sampai kedaluwarsa (7 hari). Menonaktifkan user tetap langsung berlaku karena `requireAuth` membaca `isActive` dari DB. Perbaikan butuh `tokenVersion` + migrasi (ditunda).
2. Belum ada rate limit login (butuh `express-rate-limit`, menunggu keputusan pemilik).
3. CORS masih `origin: true` (FSD R-02, menunggu keputusan domain).
4. `updateParticipant` / `removeParticipant` tidak memeriksa bahwa peserta milik `eventId` di path (dampak terbatas: keduanya admin-only).
5. Bila `JWT_SECRET` tidak di-set, login dan semua endpoint terproteksi membalas 500 (sengaja, tanpa secret default).

## Pertanyaan terbuka

1. Pakai rate limit login dengan `express-rate-limit`? (menunggu pemilik)
2. Domain produksi untuk membatasi CORS? (menunggu pemilik)
3. Kapan menambah `tokenVersion` (butuh migrasi skema) untuk mencabut token saat reset password?
4. Kapan PR `feat/auth-f1` ke `main` dibuat? (menunggu pemilik)

## Checklist deploy (wajib sebelum/saat rilis F1)

- [ ] Isi env `JWT_SECRET` di Vercel (nilai acak panjang; jangan ditulis di repo atau dokumen).
- [ ] Reset password atau nonaktifkan akun yang mungkin masih memakai password lama yang pernah tercatat di repo (password tidak ditulis di dokumen ini).
- [ ] Buka halaman Configuration dan simpan sekali, agar field `users` lama terhapus dari baris config `main` di DB.
- [ ] Umumkan bahwa semua user harus login ulang (sesi lama berbasis `sessionStorage.authenticated` tidak berlaku).
- [ ] Tidak ada migrasi skema di F1.

## Checklist progres

- [x] T1 authService (api-dev) — commit `18eaed3`
- [x] T2 middleware + login + `/api/me` (api-dev) — commit `18eaed3`
- [x] T3 klien API frontend + route sadar peran (web-dev) — commit `d915187`
- [x] T4 kelola user backend + frontend (api-dev, web-dev) — commit `18eaed3`, `d915187`
- [x] T5 tes hak akses (penguji) — commit `3d9f1f0`
- [x] T6 review keamanan + perbaikan (reviewer) — commit `1e37d45`
- [ ] PR ke `main` (menunggu pemilik)
- [ ] Checklist deploy di atas

## Hasil verifikasi akhir (2026-12-12)

| Pemeriksaan | Hasil |
| --- | --- |
| `cd backend && npm test` | 395 tes lulus |
| `cd frontend && npm run lint` | 0 error, 3 warning lama |
| `cd frontend && npm run build` | sukses; hasil disalin ke `backend/public/` |
| Migrasi skema | tidak ada |
