# Rencana: Jadwal pertandingan, skor, statistik, dan MOTM (F5b)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana (agen) |
| Rujukan | Peta fitur 3.1.5, 3.1.6, dampak ke 3.1.8; BR-13, BR-14, BR-16; FR-27, FR-28, FR-29 |
| Induk | [2026-12-13-drawing-jadwal-statistik.md](2026-12-13-drawing-jadwal-statistik.md) (baris F5b) |
| Status persetujuan | ~~**menunggu** (usulan, 2026-12-13; belum disetujui pemilik)~~ **disetujui** (2026-12-13, pemilik) dengan semua default Q1-Q13 dan konfirmasi K1-K2 |
| Branch | `feat/pertandingan-f5b` (dibuat setelah disetujui). Update 2026-12-13: dibuat dari `docs/rencana-f5b` (`8339f6a`); T1 sedang dikerjakan api-dev. Update 2026-12-13: T1 selesai (belum di-commit); migrasi menunggu diterapkan ke DB dev |
| Migrasi | Ya, aditif: `pertandingan_statistik` (3 tabel baru, tanpa kolom baru di tabel lama) |
| Keputusan terkait | [aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md) (diusulkan), [kunci setelah konfirmasi](../keputusan/2026-12-13-kunci-setelah-konfirmasi.md) no. 7 (diusulkan; dibatasi A15). Update 2026-12-13: keduanya **diterima** (K1, K2); keputusan Q1-Q13 di [statistik pertandingan](../keputusan/2026-12-13-statistik-pertandingan.md) (diterima) |

## Tujuan

1. Admin membuat jadwal pertandingan antar tim hasil drawing (manual atau round robin), misalnya Tim Merah vs Tim Hitam.
2. Admin mencatat gol (termasuk assist dan gol bunuh diri), kartu kuning, kartu merah, dan menandai pertandingan selesai; skor dihitung dari gol.
3. Admin menetapkan satu MOTM per event.
4. Member melihat jadwal, skor, dan statistik (baca saja) serta statistik pribadinya di Profil Saya.
5. Data tim hasil drawing tidak bisa diubah diam-diam setelah ada pertandingan (guard 409 di kode lama).

Di luar F5b: poin dari statistik/MOTM (Q1), klasemen (Q11), dua kartu kuning otomatis merah (Q12), dokumentasi dan pencarian riwayat (F5c).

## Temuan kode yang mendasari F5b

Temuan dari perencana; no. 1-6 dan 8 dicek ulang dokumentator di kode branch `docs/rencana-f5b` (2026-12-13). No. 7 dan 9 dari analisis perencana.

| No | Temuan | Lokasi | Akibat untuk F5b |
| --- | --- | --- | --- |
| 1 | Tidak ada tabel tim; identitas tim = (`event_id`, `team_number`) di `team_assignments` | `backend/prisma/schema.prisma` (`TeamAssignment`) | Pertandingan menyimpan nomor tim (`tim_a`, `tim_b`), bukan FK ke tim |
| 2 | `saveTeamAssignments` memakai `deleteMany` + `createMany` | `backend/services/randomizerService.js` baris ~235 | Pertandingan tidak bisa FK ke `team_assignments`; `save-teams` harus 409 bila event sudah punya pertandingan (A15) |
| 3 | Semua penulisan memakai `lockEvent` di dalam `$transaction(..., TX_OPTIONS)` | `services/registrationService.js` (`lockEvent`), `services/errors.js` (`TX_OPTIONS`) | Semua tulis F5b ikut pola yang sama (A11) |
| 4 | `updateEvent` masih boleh mengubah `jumlahTim` | `backend/services/eventService.js` (`updateEvent` ~436; pembacaan `jumlahTim` ~98) | Perlu guard 409 bila ada pertandingan (A13) |
| 5 | `adminRemoveParticipant` ikut menghapus penugasan tim | `backend/services/registrationService.js` (`adminRemoveParticipant` ~502; `deleteMany` penugasan ~307) | Perlu guard 409 bila ada pertandingan (A14) |
| 6 | Pesan galat server berbahasa Inggris diterjemahkan di frontend | `frontend/src/api.js` `translateError` | Pesan galat baru wajib ditambahkan ke `translateError` |
| 7 | Kolom baru di `events` membuat semua query `prisma.event` gagal bila migrasi belum jalan di DB | Prisma client | MOTM disimpan di tabel terpisah `motm_event`, bukan kolom `events.motm_player_id` (koreksi usulan awal di rencana induk) |
| 8 | Build `render.yaml` = `npm install && npm run build` (`build` menjalankan `migrate deploy`) | `render.yaml`, `backend/package.json` | Jalur migrasi kedua selain `vercel-build` |
| 9 | Belum ada bukti `@vercel/node` memanggil `vercel-build` | Lihat [migrasi deploy aman](2026-12-13-migrasi-deploy-aman.md) | Syarat merge deploy no. 3 |

## Model data (usulan)

Migrasi aditif `pertandingan_statistik`; CHECK ditambahkan manual ke SQL lewat `npx prisma migrate dev --create-only --name pertandingan_statistik` di DB dev. Tidak ada kolom baru di tabel lama.

| Tabel | Kolom | Batasan |
| --- | --- | --- |
| `pertandingan` | `id`, `event_id` (FK `events`, `onDelete: Restrict`), `urutan`, `tim_a`, `tim_b`, `waktu_mulai` (opsional), `status` (`terjadwal` / `selesai`), `dibuat_oleh`, `created_at`, `updated_at` | UNIQUE (`event_id`, `urutan`); CHECK `tim_a <> tim_b`, `tim_a >= 1`, `tim_b >= 1`, `urutan >= 1`; CHECK `status` |
| `kejadian_pertandingan` | `id`, `pertandingan_id` (FK), `jenis` (`gol` / `kartu_kuning` / `kartu_merah`), `tim`, `player_id` (opsional, FK `players`), `assist_player_id` (opsional, FK `players`), `bunuh_diri` (boolean), `menit` (opsional, 0..200), `dibuat_oleh`, `created_at` | Satu baris per gol/kartu. CHECK konsistensi: assist dan `bunuh_diri` hanya untuk `gol`; gol bunuh diri tanpa assist; `assist_player_id <> player_id` |
| `motm_event` | `event_id` (PK, FK `events`), `player_id` (FK `players`), `ditetapkan_oleh`, `updated_at` | Satu MOTM per event (Q7) |

Skor pertandingan tidak disimpan; dihitung dari jumlah kejadian `gol` per `tim` (A7).

### Hasil T1 (api-dev, 2026-12-13; belum di-commit)

1. `schema.prisma`: 3 model baru `Pertandingan`, `KejadianPertandingan`, `MotmEvent`; FK `onDelete: Restrict`; relasi balik di `Event` dan `Player` hanya di Prisma (tanpa kolom SQL baru di tabel lama).
2. Migrasi `backend/prisma/migrations/20261215090000_pertandingan_statistik/migration.sql`: dibuat offline dengan `prisma migrate diff --from-schema-datamodel/--to-schema-datamodel`; isinya hanya CREATE TABLE / CREATE INDEX / ADD CONSTRAINT untuk 3 tabel baru + 13 CHECK manual (dicek dokumentator: 5 di `pertandingan`, 8 di `kejadian_pertandingan`).
3. `backend/services/pertandinganService.js` (fungsi murni, pesan `MSG` berbahasa Inggris): `buatJadwalRoundRobin`, `hitungSkor`, `validasiKejadian`, `rekapPemain`, `cekBatasPertandingan`.
4. `backend/tests/pertandinganService.test.js`: 45 tes.

### Keputusan desain T1 (wajib diikuti T2 dan T4)

| No | Keputusan |
| --- | --- |
| D1 | Arti kolom `tim` di `kejadian_pertandingan` = **tim yang dihitung**: gol -> tim yang mendapat gol; gol bunuh diri -> tim yang mendapat gol (pemainnya dari tim lawan); kartu -> tim pemain penerima kartu. Dengan begitu skor = jumlah kejadian `gol` per `tim` |
| D2 | Assist hanya boleh bila pencetak diketahui (`player_id` terisi), dan `assist_player_id <> player_id` (juga CHECK) |
| D3 | Gol bunuh diri wajib `player_id` dan tanpa assist (juga CHECK) |
| D4 | Kartu kuning / merah wajib `player_id` (juga CHECK) |
| D5 | Setelah konfirmasi kehadiran, hanya pemain dengan `hadir === false` yang ditolak (A9); `hadir = null` tidak ditolak |
| D6 | Pelanggaran batas A12 menghasilkan **409** |
| D7 | `jumlahTim` bisa sampai 10 -> round robin 2 putaran = 90 pertandingan, melebihi batas 50. T2 **wajib** memanggil `cekBatasPertandingan` sebelum membuat jadwal round robin (dan pertandingan manual) |

## Aturan (A1-A16)

| No | Aturan |
| --- | --- |
| A1 | Jadwal hanya untuk event `football` yang timnya sudah disimpan dan berstatus `closed` / `completed` |
| A2 | `tim_a` dan `tim_b` harus `team_number` yang ada di event itu |
| A3 | Ubah / hapus pertandingan hanya bila pertandingan belum punya kejadian |
| A4 | Tambah kejadian, tandai `selesai`, dan tetapkan MOTM hanya bila event `closed` / `completed` dan `tglEvent <= sekarang` |
| A5 | Pencetak, assist, dan penerima kartu harus pemain di tim yang dicatat (`tim`), dan tim itu salah satu dari `tim_a` / `tim_b` |
| A6 | Gol bunuh diri: pemain dari tim lawan, tanpa assist |
| A7 | Skor dihitung dari kejadian `gol`; pencetak boleh tidak tercatat (`player_id` null) |
| A8 | MOTM harus pemain yang punya penugasan tim di event itu |
| A9 | Setelah kehadiran dikonfirmasi, pemain dengan `hadir = false` ditolak sebagai pencetak/assist/kartu/MOTM |
| A10 | Statistik tidak dikunci setelah konfirmasi kehadiran atau `completed` (Q8) |
| A11 | Semua tulis di `$transaction(TX_OPTIONS)` dengan `lockEvent`; `pertandinganId` / `kejadianId` dicek milik event di URL, bila tidak 404 (cegah IDOR) |
| A12 | Batas: maks. 50 pertandingan per event, 100 kejadian per pertandingan |
| A13 | Guard kode lama: `PUT /api/events/:id` yang mengubah `jumlahTim`, formasi, `jenis`, atau status ke `draft` / `open` -> 409 bila event punya pertandingan |
| A14 | Guard kode lama: `DELETE /api/events/:id` dan hapus peserta oleh admin -> 409 bila event punya pertandingan (Q10) |
| A15 | Guard kode lama: `POST /api/events/:id/save-teams` -> 409 bila event punya pertandingan (membatasi keputusan kunci setelah konfirmasi no. 7) |
| A16 | Member hanya baca; event `draft` -> 404; data pemain di respons member hanya `{ id, nama }` (tanpa `noHp`) |

## Endpoint (usulan)

| Method | Path | Akses | Isi |
| --- | --- | --- | --- |
| GET | `/api/events/:id/pertandingan` | member (baca), admin | Daftar pertandingan + kejadian + skor terhitung + MOTM |
| POST | `/api/events/:id/pertandingan` | admin | `{ timA, timB, waktuMulai? }`; `urutan` berikutnya |
| POST | `/api/events/:id/pertandingan/round-robin` | admin | `{ putaran: 1 \| 2 }`; buat jadwal semua pasangan tim |
| PUT | `/api/events/:id/pertandingan/:pertandinganId` | admin | Ubah pertandingan / status (A3, A4) |
| DELETE | `/api/events/:id/pertandingan/:pertandinganId` | admin | Hapus (A3) |
| POST | `/api/events/:id/pertandingan/:pertandinganId/kejadian` | admin | `{ jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit? }` |
| DELETE | `/api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId` | admin | Hapus kejadian |
| PUT | `/api/events/:id/motm` | admin | `{ playerId }` atau `{ playerId: null }` untuk menghapus |
| GET | `/api/me/profile` | member, akun sendiri | Ditambah statistik per event dan total (gol, assist, kartu, MOTM) |

Semua route baru wajib diberi middleware akses dan ditambahkan ke tabel `ROUTES` di `backend/tests/accessControl.test.js`.

## Antarmuka (usulan)

1. Halaman baru `frontend/src/EventMatchesPage.jsx` di `/events/:id/pertandingan`: admin membuat jadwal dan menginput kejadian; member melihat saja.
2. Tautan dari `EventTeamsPage.jsx` dan `EventManagementPage.jsx`.
3. Tombol simpan ulang tim di `EventTeamsPage.jsx` dikunci (dengan pesan) bila event sudah punya pertandingan.
4. Statistik pribadi di `ProfilePage.jsx`.
5. Fungsi baru di `frontend/src/api.js` + terjemahan pesan di `translateError`.

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema + migrasi `pertandingan_statistik` (CHECK manual, `--create-only`, DB dev) + fungsi murni (validasi kejadian, skor, round robin) | api-dev | `backend/prisma/schema.prisma`, `backend/prisma/migrations/<baru>/`, `backend/services/<baru>.js`, `backend/tests/` | `npm test`; migrasi di DB dev |
| T2 | Route + service transaksi (A1-A16), guard kode lama (A13-A15), statistik di `/api/me/profile` | api-dev | `backend/server.js`, `backend/services/` (event, peserta, randomizer, profil), `backend/tests/` | `npm test` |
| T3 | Route baru di `ROUTES` + tes celah (IDOR, draft 404, member tulis 403, guard 409, batas A12, privasi `noHp`) | penguji | `backend/tests/accessControl.test.js`, `backend/tests/` | `npm test` |
| T4 | Halaman `EventMatchesPage.jsx` (admin input + member baca) | web-dev | `frontend/src/EventMatchesPage.jsx`, `frontend/src/App.jsx`, `frontend/src/api.js` | `npm run lint`, `npm run build`, uji browser |
| T5 | Sambungan: tautan, kunci simpan ulang tim, statistik di Profil, `translateError` | web-dev | `EventTeamsPage.jsx`, `EventManagementPage.jsx`, `ProfilePage.jsx`, `api.js` | `npm run lint`, `npm run build`, uji browser |
| T6 | Review keamanan dan logika | reviewer | (baca saja) | Laporan review |
| T7 | Dokumentasi: FSD, BRD (status), README, LOG, keputusan | dokumentator | `docs/` | - |

## Risiko

1. **Skema.** Migrasi baru ke prod lewat `vercel-build` (Vercel) dan `build` (Render). Kolom baru di tabel lama dihindari (temuan no. 7).
2. **Data.** Simpan ulang tim, ubah `jumlahTim`, atau hapus peserta setelah ada pertandingan akan merusak rujukan nomor tim; ditutup A13-A15.
3. **Keamanan.** IDOR lewat `pertandinganId` / `kejadianId` milik event lain (A11); `noHp` bocor di respons member (A16); route baru lupa middleware (T3).
4. **Balapan.** Input kejadian bersamaan dengan simpan tim / konfirmasi kehadiran; ditutup `lockEvent`.

### Syarat merge (deploy, wajib)

1. Snapshot Neon prod sebelum merge.
2. Migrasi diuji di DB dev dan di branch Neon dari snapshot prod.
3. **Bukti** log build Production memuat `vercel-build: migrate deploy (sumber: ..., pooler: ...)`, sebaiknya dari redeploy `main` tanpa migrasi baru ("No pending migrations"). Bila baris itu tidak muncul, F5b **tidak boleh** di-merge.
4. DB Preview/dev dimigrasi manual dengan `npx prisma migrate dev`.
5. Status layanan Render dicek (Render juga menjalankan `migrate deploy` lewat `build`).
6. Rollback: jangan drop tabel; cukup revert kode (tabel baru tidak dibaca kode lama).

## Pertanyaan terbuka untuk pemilik (dengan default)

| No | Pertanyaan | Default bila tidak dijawab |
| --- | --- | --- |
| Q1 | Apakah statistik / MOTM memberi poin? | Tidak di F5b |
| Q2 | Cara membuat jadwal? | Round robin (1 atau 2 putaran) + manual |
| Q3 | Boleh lebih dari satu pertandingan untuk pasangan tim yang sama? | Boleh |
| Q4 | Waktu pertandingan? | `waktu_mulai` opsional, tanpa durasi |
| Q5 | Gol bunuh diri dicatat? | Boleh |
| Q6 | Sumber skor? | Dihitung dari kejadian `gol`; pencetak boleh tidak tercatat |
| Q7 | Jumlah MOTM? | Satu per event, tabel `motm_event` |
| Q8 | Statistik dikunci setelah konfirmasi / `completed`? | Tidak dikunci |
| Q9 | Siapa yang boleh dicatat? | Hanya pemain bertim dan (setelah konfirmasi) hadir |
| Q10 | Hapus event yang sudah berjadwal? | 409 |
| Q11 | Klasemen antar tim? | Tidak di F5b |
| Q12 | Dua kartu kuning otomatis merah? | Tidak |
| Q13 | Kapan member melihat hasil? | Langsung (tanpa publikasi terpisah) |
| K1 | Konfirmasi keputusan [aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md) (masih diusulkan) | Tetap seperti default yang berlaku |
| K2 | Konfirmasi [kunci setelah konfirmasi](../keputusan/2026-12-13-kunci-setelah-konfirmasi.md) no. 7 (drawing ulang dibiarkan) | Berlaku, tetapi dibatasi A15 (409 bila ada pertandingan) |

## Persetujuan (2026-12-13)

1. Pemilik menyetujui rencana pada 2026-12-13 dengan **semua default** Q1-Q13 (kolom "Default bila tidak dijawab" di atas menjadi keputusan). Ringkasan: [keputusan/2026-12-13-statistik-pertandingan.md](../keputusan/2026-12-13-statistik-pertandingan.md).
2. K1: keputusan [aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md) diterima sesuai default yang berjalan di kode.
3. K2: keputusan [kunci setelah konfirmasi](../keputusan/2026-12-13-kunci-setelah-konfirmasi.md) diterima; no. 7 (drawing ulang dibiarkan) berlaku dengan batasan A15 (`save-teams` 409 bila event punya pertandingan).
4. Catatan T1 (api-dev, 2026-12-13): SQL migrasi dibuat **offline** dengan `prisma migrate diff` antar file skema (tanpa koneksi DB), karena belum dipastikan `DATABASE_URL` lokal = DB dev. Ini berbeda dari cara di tabel Tugas (`migrate dev --create-only` di DB dev). Penerapan migrasi ke DB dev dilakukan pemilik. Folder migrasi di working copy (belum di-commit, dilihat dokumentator lewat `git status`): `backend/prisma/migrations/20261215090000_pertandingan_statistik/`; `schema.prisma` berubah. Hasil tes T1: belum diketahui.
5. Update T1 (2026-12-13): T1 selesai (lihat "Hasil T1" dan "Keputusan desain T1"). `npm test`: 23 file, 1515 tes lulus (diverifikasi sesi utama). `prisma generate` selesai setelah sesi utama menghentikan backend lokal miliknya sendiri (`node server.js` port 3001) yang mengunci engine Prisma.
6. Status DB dev (2026-12-13): pemilik membuat branch Neon `dev` dan memasangnya di `backend/.env`. `prisma migrate status` (baca saja, sesi utama) terhubung ke endpoint dengan host `-pooler`; 5 migrasi lama sudah ada, hanya `20261215090000_pertandingan_statistik` pending. **Menunggu pemilik**: (a) konfirmasi endpoint itu milik branch `dev` (bukan prod); (b) host diganti ke non-pooler. Setelah itu baru `npx prisma migrate dev` di DB dev.

## Checklist progres

- [x] Persetujuan pemilik (disetujui 2026-12-13; semua default Q1-Q13, K1-K2)
- [x] T1 skema, migrasi, fungsi murni + tes (api-dev) (selesai 2026-12-13, belum di-commit; 45 tes baru, total 1515 lulus; SQL migrasi offline)
  - [ ] Migrasi diterapkan ke DB dev (`npx prisma migrate dev`), menunggu konfirmasi endpoint branch Neon `dev` dan host non-pooler
- [ ] T2 route, guard, profil (api-dev)
- [ ] T3 `ROUTES` + tes celah (penguji)
- [ ] T4 `EventMatchesPage.jsx` (web-dev)
- [ ] T5 sambungan + profil (web-dev)
- [ ] T6 review (reviewer)
- [ ] T7 dokumentasi (dokumentator)
- [ ] Syarat merge deploy no. 1-5

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Rencana rinci dibuat (usulan, menunggu) | perencana, ditulis dokumentator |
| 2026-12-13 | Disetujui pemilik (semua default Q1-Q13, K1-K2); bagian Persetujuan ditambah; T1 mulai di `feat/pertandingan-f5b` (SQL migrasi offline via `prisma migrate diff`) | pemilik, dicatat dokumentator |
| 2026-12-13 | T1 selesai (belum di-commit): hasil T1, keputusan desain D1-D7, status DB dev; checklist T1 dicentang | api-dev + sesi utama, dicatat dokumentator |
