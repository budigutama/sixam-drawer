# Rencana: Kehadiran, poin, dan leaderboard (Fase F4)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana (agen) |
| Rujukan | BR-07, BR-08, BR-18; FR-50, FR-51, FR-52, FR-53, FR-54 |
| Status persetujuan | disetujui (2026-12-13, oleh pemilik) |
| Progres | T1-T7 belum dimulai |
| Branch | `feat/points-f4` (dari `main` = `3144ae8`) |
| Keputusan terkait | [keputusan/2026-12-13-waktu-pemberian-poin.md](../keputusan/2026-12-13-waktu-pemberian-poin.md), [keputusan/2026-12-13-leaderboard.md](../keputusan/2026-12-13-leaderboard.md), [keputusan/2026-12-13-poin-event-lama.md](../keputusan/2026-12-13-poin-event-lama.md), [keputusan/2026-12-13-bonus-poin-manual.md](../keputusan/2026-12-13-bonus-poin-manual.md) |

## Tujuan

1. Admin menandai kehadiran peserta event lalu mengonfirmasinya (BR-18, FR-51).
2. Poin (`Event.nilaiPoin`) diberikan otomatis ke peserta yang hadir setelah konfirmasi, satu kali per member per event (BR-07, BR-18, FR-52).
3. Member melihat total poin dan poin per event di Profil Saya (BR-07, FR-53).
4. Semua member dapat melihat leaderboard poin, semua waktu dan per tahun (BR-08, FR-54).

## Desain kunci

1. **Ledger.** Setiap perubahan poin adalah baris di tabel `point_transactions`. Total poin = `SUM(jumlah)` dari ledger; total tidak disimpan di tabel lain.
2. **Pemicu poin = `kehadiranDikonfirmasiPada`** (bukan status `completed`), karena status `completed` sudah dipakai `save-teams` saat hasil drawing disimpan.
3. **Idempotensi lewat rekonsiliasi delta**, bukan unique constraint. Di dalam satu transaksi dengan lock baris event (`lockEvent`):
   1. Hitung poin seharusnya per pemain (hadir = `nilaiPoin`, tidak hadir = 0).
   2. Bandingkan dengan `SUM` ledger jenis `kehadiran` per pemain untuk event itu.
   3. Tulis baris selisih saja (bila selisih bukan 0).
4. Akibatnya:
   1. Klik ganda "konfirmasi" tidak menulis poin dobel (selisih 0).
   2. Koreksi kehadiran (hadir -> tidak hadir) menulis baris negatif.
   3. Perubahan `nilaiPoin` pada event yang sudah dikonfirmasi menulis baris selisih.
5. Semua penulisan poin wajib lewat `lockEvent` dalam transaksi yang sama.

## Perubahan skema (aditif)

| Tabel / model | Kolom | Tipe | Keterangan |
| --- | --- | --- | --- |
| `event_participants` (`EventParticipant`) | `hadir` | Boolean | Ditandai admin |
| `event_participants` | `hadir_ditandai_pada` | DateTime? | Waktu penandaan terakhir |
| `event_participants` | `hadir_ditandai_oleh` | Int? (user) | Admin yang menandai |
| `events` (`Event`) | `kehadiran_dikonfirmasi_pada` | DateTime? | Pemicu poin; `null` = belum dikonfirmasi |
| `events` | `kehadiran_dikonfirmasi_oleh` | Int? (user) | Admin yang mengonfirmasi |
| `point_transactions` (baru) | `player_id` | FK ke `players`, `onDelete: Restrict` | Pemilik poin |
| `point_transactions` | `event_id` | FK ke `events`, `onDelete: Restrict` | Event sumber poin |
| `point_transactions` | `jumlah` | Int | Bisa negatif (koreksi / selisih) |
| `point_transactions` | `jenis` | String | `'kehadiran'` atau `'manual'` (`'manual'` belum dipakai di F4) |
| `point_transactions` | `dibuat_oleh` | FK ke `users`, `onDelete: SetNull` | Admin pemicu |
| `point_transactions` | `created_at` | DateTime | Waktu baris ledger |

Nama kolom lain, default, indeks, dan nama migrasi pasti: belum diketahui (ditetapkan api-dev di T1). Migrasi baru, migrasi lama tidak diedit.

## Endpoint

| Method | Path | Akses | Isi |
| --- | --- | --- | --- |
| GET | `/api/events/:id/attendance` | admin | Daftar peserta + status `hadir`, `kehadiranDikonfirmasiPada` |
| PUT | `/api/events/:id/attendance` | admin | Tandai hadir/tidak hadir peserta; bila event sudah dikonfirmasi, rekonsiliasi poin ikut berjalan |
| POST | `/api/events/:id/attendance/confirm` | admin | Konfirmasi kehadiran -> isi `kehadiranDikonfirmasiPada/Oleh` + rekonsiliasi poin (idempoten) |
| GET | `/api/points/leaderboard?periode=semua\|tahun&tahun=` | member | Leaderboard; tanpa `noHp`; hanya pemain aktif |
| GET | `/api/me/profile` | member (diri sendiri) | Ditambah `totalPoin` dan poin per event |
| PUT | `/api/events/:id` | admin | Bila `nilaiPoin` berubah pada event yang sudah dikonfirmasi: rekonsiliasi (baris selisih) |
| DELETE | `/api/events/:id`, `/api/events/:eventId/participants/:participantId` | admin | 409 bila event/peserta sudah punya poin atau kehadiran sudah dikonfirmasi |

Bentuk request/response rinci: belum diketahui (dicatat di FSD setelah T2/T3). Setiap route baru wajib diberi middleware akses dan masuk tabel `ROUTES` di `backend/tests/accessControl.test.js`.

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema + migrasi aditif (kolom kehadiran, konfirmasi, tabel `point_transactions`) | api-dev | `backend/prisma/schema.prisma`, `backend/prisma/migrations/<baru>/` | `npx prisma validate` / `generate`; uji migrasi oleh pemilik di Neon dev + snapshot produksi |
| T2 | `pointService`: rekonsiliasi delta dalam transaksi + `lockEvent`, total poin, poin per event, leaderboard | api-dev | `backend/services/pointService.js` (baru), `backend/services/registrationService.js` (pemakaian `lockEvent`) | tes unit di `backend/tests/` (klik ganda, koreksi negatif, ubah `nilaiPoin`, seri leaderboard); `cd backend && npm test` |
| T3 | Route: attendance, confirm, leaderboard, perluasan `/api/me/profile`, rekonsiliasi di `PUT /api/events/:id`, 409 di DELETE event/peserta | api-dev | `backend/server.js`, `backend/services/eventService.js`, service profil | tes unit + `npm test` |
| T4 | Tes akses semua route F4 (tabel `ROUTES`); leaderboard tanpa `noHp` | penguji | `backend/tests/accessControl.test.js` | `cd backend && npm test` |
| T5 | UI kehadiran admin: centang hadir per peserta, tombol konfirmasi, status sudah dikonfirmasi | web-dev | `frontend/src/EventManagementPage.jsx` (atau halaman baru), `frontend/src/api.js` | `npm run lint`, `npm run build`, uji manual |
| T6 | Profil poin (total + per event) dan halaman leaderboard (semua waktu / per tahun) | web-dev | `frontend/src/ProfilePage.jsx`, halaman leaderboard baru, `frontend/src/api.js`, router | `npm run lint`, `npm run build`, uji manual |
| T7 | Review F4 (keamanan, transaksi, migrasi) + dokumentasi | reviewer, dokumentator | semua file F4, `docs/` | `npm test`, lint, build |

Nama file pasti di luar yang disebut di atas: belum diketahui (ditetapkan agen pelaksana).

## Risiko

1. **Migrasi jalan ke produksi saat merge** (merge ke `main` = `prisma migrate deploy`). Mitigasi: checklist deploy di bawah.
2. **FK `RESTRICT` mengubah perilaku hapus.** Saat ini hapus event (dan pemain) memakai cascade; setelah F4, event/pemain yang punya baris ledger tidak bisa dihapus. Endpoint harus membalas 409 yang jelas, bukan 500.
3. **Semua tulis poin wajib lewat `lockEvent`** (konfirmasi, ubah kehadiran, ubah `nilaiPoin`); jalur yang lupa mengunci bisa menulis selisih ganda saat bersamaan.
4. **Privasi leaderboard**: hanya nama/data publik pemain, tanpa `noHp` (`services/playerPrivacy.js`).
5. **Beda status `completed` vs kehadiran dikonfirmasi**: `completed` = hasil drawing tersimpan; poin hanya dipicu `kehadiranDikonfirmasiPada`. UI dan dokumen harus membedakan keduanya.

## Pertanyaan terbuka

1. Nama migrasi, indeks, dan bentuk respons rinci: belum diketahui (ditetapkan di T1-T3).
2. Perilaku `DELETE /api/players/:id` untuk pemain yang punya baris ledger (FK `RESTRICT`): pesan 409 atau cukup nonaktifkan: belum diketahui (diputuskan di T3).

Keputusan yang sudah diambil pemilik (2026-12-13): Q1 waktu pemberian poin, Q2 leaderboard, Q3 poin event lama, Q4 bonus poin manual (lihat "Keputusan terkait").

## Checklist deploy F4

1. [ ] Snapshot Neon produksi sebelum merge.
2. [ ] Uji migrasi F4 di branch Neon dev dan di branch Neon dari snapshot produksi.
3. [ ] Cek `DATABASE_URL` deploy memakai koneksi direct Neon (lihat README Risiko no. 10).
4. [ ] Uji manual: tandai hadir, konfirmasi dua kali (poin tidak dobel), koreksi tidak hadir (baris negatif), ubah `nilaiPoin`, hapus event berpoin (409), leaderboard semua waktu / per tahun.
5. [ ] PR ke `main`; pemilik yang merge.

## Checklist progres

- [ ] T1 skema + migrasi (api-dev) — belum mulai
- [ ] T2 `pointService` (api-dev) — belum mulai
- [ ] T3 route (api-dev) — belum mulai
- [ ] T4 tes akses (penguji) — belum mulai
- [ ] T5 UI kehadiran admin (web-dev) — belum mulai
- [ ] T6 profil poin + halaman leaderboard (web-dev) — belum mulai
- [ ] T7 review + dokumentasi (reviewer, dokumentator) — belum mulai
