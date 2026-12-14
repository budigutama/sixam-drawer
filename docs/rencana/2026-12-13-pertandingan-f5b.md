# Rencana: Jadwal pertandingan, skor, statistik, dan MOTM (F5b)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana (agen) |
| Rujukan | Peta fitur 3.1.5, 3.1.6, dampak ke 3.1.8; BR-13, BR-14, BR-16; FR-27, FR-28, FR-29 |
| Induk | [2026-12-13-drawing-jadwal-statistik.md](2026-12-13-drawing-jadwal-statistik.md) (baris F5b) |
| Status persetujuan | ~~**menunggu** (usulan, 2026-12-13; belum disetujui pemilik)~~ **disetujui** (2026-12-13, pemilik) dengan semua default Q1-Q13 dan konfirmasi K1-K2 |
| Branch | `feat/pertandingan-f5b` (dibuat setelah disetujui). Update 2026-12-13: dibuat dari `docs/rencana-f5b` (`8339f6a`); T1 sedang dikerjakan api-dev. Update 2026-12-13: T1 selesai (belum di-commit); migrasi menunggu diterapkan ke DB dev. Update 2026-12-13: T1 di-commit `a8f01bb`, T2 di-commit `faeeffa` (lokal, belum di-push). Update 2026-12-14: T3-T6 + perbaikan review di-commit `4e70968`; push gagal (github.com tidak terjangkau), branch belum ada di GitHub. **Update 2026-12-14: branch di-push, PR #21 dibuat dan di-merge pemilik ke `main` (merge `61721d9`, 2026-12-14 10:16 +0700). Syarat merge yang belum terbukti tetap terbuka (lihat "Status merge dan deploy")** |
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

### Hasil T2 (api-dev, 2026-12-13; commit lokal `faeeffa`, belum di-push)

Kontrak final (tabel "Endpoint (usulan)" di atas disimpan sebagai riwayat). Route di `backend/server.js`, logika di `services/pertandinganService.js`.

| No | Method | Path | Akses | Request | Respons |
| --- | --- | --- | --- | --- | --- |
| 1 | GET | `/api/events/:id/pertandingan` | `memberOnly` (member + admin); event `draft` -> 404 untuk member | - | 200 ringkasan (lihat di bawah) |
| 2 | POST | `/api/events/:id/pertandingan` | `adminOnly` | `{ timA, timB, waktuMulai? }` | 201 `{ data: ringkasan }` |
| 3 | POST | `/api/events/:id/pertandingan/round-robin` | `adminOnly` | `{ putaran?: 1 \| 2 }` | 201; 409 bila event sudah punya pertandingan atau total melebihi 50 |
| 4 | PUT | `/api/events/:id/pertandingan/:pertandinganId` | `adminOnly` | salah satu/lebih dari `{ timA, timB, waktuMulai, status }` | 200 `{ data: ringkasan }` |
| 5 | DELETE | `/api/events/:id/pertandingan/:pertandinganId` | `adminOnly` | - | 200; 409 bila pertandingan punya kejadian |
| 6 | POST | `/api/events/:id/pertandingan/:pertandinganId/kejadian` | `adminOnly` | `{ jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit? }` | 201 `{ data: ringkasan }` |
| 7 | DELETE | `/api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId` | `adminOnly` | - | 200 `{ data: ringkasan }` |
| 8 | PUT | `/api/events/:id/motm` | `adminOnly` | `{ playerId }` atau `{ playerId: null }` | 200 `{ data: ringkasan }` |
| 9 | GET | `/api/me/profile` | akun sendiri | - | Ditambah statistik per event `{ gol, assist, golBunuhDiri, kartuKuning, kartuMerah, motm: boolean }` dan `statistikTotal` (`motm` = jumlah); hanya data diri sendiri |

Bentuk ringkasan:

```
{ eventId, jenis, status, bolehDicatat,
  tim: [{ teamNumber, teamColor }],
  pertandingan: [{ id, urutan, timA, timB, warnaA, warnaB, waktuMulai, status, skorA, skorB,
                   kejadian: [{ id, jenis, tim, menit, bunuhDiri, pemain: { id, nama } | null, assist: { id, nama } | null }] }],
  rekapPemain: [{ playerId, nama, teamNumber, gol, assist, golBunuhDiri, kartuKuning, kartuMerah }],
  motm: { id, nama } | null }
```

Aturan umum: semua tulis admin membalas `{ data: ringkasan }`, galat `{ error }`; `:id`, `:pertandinganId`, `:kejadianId` bukan bilangan bulat positif atau milik event lain -> 404 (A11); transaksi + `lockEvent`; Prisma P2002/P2003 -> 409. Pesan galat baru ada di `pertandinganService.MSG` (Inggris).

Perubahan perilaku kode lama (guard A13-A15):

| No | Endpoint | Perilaku baru | Lokasi |
| --- | --- | --- | --- |
| 1 | `POST /api/events/:id/save-teams` | 409 bila event punya pertandingan (dicek setelah lock) | `randomizerService.js` |
| 2 | `PUT /api/events/:id` | 409 bila event punya pertandingan dan `jumlahTim` / formasi / `jenis` berubah atau status ke `draft` / `open` | `eventService.js` (`ubahanEventBerisiko`) |
| 3 | `DELETE /api/events/:id` | 409 bila event punya pertandingan atau MOTM; P2003 tetap 409 dengan pesan `EVENT_HAS_POINTS` | `eventService.js` (`assertBolehHapusEvent`) |
| 4 | Hapus peserta oleh admin | 409 bila event punya pertandingan atau pemain itu MOTM event | `registrationService.js` (`assertBolehHapusPesertaPertandingan`) |

Interpretasi yang menunggu konfirmasi pemilik:

| No | Interpretasi |
| --- | --- |
| I1 | A3 hanya berlaku untuk mengganti `timA` / `timB`. `waktuMulai` dan `status` pertandingan tetap boleh diubah walau pertandingan sudah punya kejadian |
| I2 | Hapus peserta ditolak bila event punya pertandingan (apa pun pemainnya) atau pemain itu MOTM; sesuai A14 |

Tes: `pertandinganDb.test.js` (baru, mock Prisma), `ROUTES` di `accessControl.test.js` ditambah, mock tes lama diperbarui. `npm test`: 24 file, 1727 tes lulus (diverifikasi sesi utama). Belum diuji di DB dev nyata.

Perlu diuji di DB dev (setelah migrasi diterapkan):

1. 13 CHECK benar-benar menolak data tidak valid.
2. FK `Restrict` menghasilkan P2003 dan dipetakan ke 409.
3. Sintaks Prisma yang hanya diuji lewat mock: nested `include` / `select`, `upsert`, `orderBy` array, filter relasi.
4. UNIQUE (`event_id`, `urutan`) saat round robin / buat pertandingan bersamaan.

### Hasil T3 (penguji, 2026-12-13; belum di-commit)

File baru `backend/tests/pertandinganGaps.test.js` (277 tes): akses per peran via HTTP, privasi pemain `{ id, nama }`, IDOR / id aneh, body jahat dan field tambahan, urutan lock/transaksi, guard A13-A15 di bawah lock, skenario balapan, pemetaan galat Prisma ke HTTP, statistik profil hanya milik sendiri. `npm test`: 2003 lulus, 1 gagal (sengaja, temuan no. 1). Lint frontend lulus.

| No | Jenis | Temuan | Tindakan |
| --- | --- | --- | --- |
| 1 | Bug (rendah) | `waktuMulai` tanggal tidak ada (`2026-02-30`) diterima dan bergeser ke 2026-03-02 | Diperbaiki api-dev (berjalan) |
| 2 | Risiko | id > 2147483647 bisa jadi 500; pola sama sudah ada di `eventService` / `registrationService` | Batas id di `pertandinganService` (api-dev); service lama jadi tindak lanjut terpisah |
| 3 | Minor | Semua P2002 memakai pesan `ALREADY_SCHEDULED` | Diperbaiki api-dev (berjalan) |
| 4 | Minor | `PUT .../motm` dengan `playerId: ""` menghapus MOTM (rencana hanya `null`); `waktuMulai` tanpa zona waktu ditafsirkan menurut zona server | `""` diperbaiki api-dev (berjalan); zona waktu jadi pertanyaan I3 |

Interpretasi / pertanyaan baru:

| No | Pertanyaan | Rekomendasi |
| --- | --- | --- |
| I3 | `waktuMulai` tanpa offset zona waktu: tolak, atau tafsirkan sebagai WIB (UTC+7)? | Belum diputuskan; menunggu pemilik |

Catatan I1: penguji merekomendasikan **boleh** (ubah `waktuMulai`/`status` setelah ada gol/kartu); tetap menunggu pemilik.

Update 2026-12-13: **I1 dan I3 diputuskan pemilik** ([keputusan](../keputusan/2026-12-13-statistik-pertandingan.md), bagian "Tambahan 2026-12-13"); pertanyaan ditutup.

| No | Keputusan |
| --- | --- |
| I1 | Diterima: `waktuMulai` dan `status` pertandingan tetap boleh diubah setelah ada gol/kartu; A3 hanya mengunci penggantian `timA` / `timB`. Perilaku kode `faeeffa` sudah sesuai |
| I3 | Diterima: `waktuMulai` tanpa offset dibaca sebagai WIB (+07:00), tidak bergantung zona waktu server; input dengan offset dihormati; frontend (T4) tetap disarankan mengirim ISO lengkap. Diterapkan api-dev bersama perbaikan temuan T3 no. 1-4 (status: belum diketahui sampai api-dev melapor) |

Update 2026-12-13: **temuan T3 no. 1-4 diperbaiki dan I3 diterapkan** (api-dev, `backend/services/pertandinganService.js` + tes di `backend/tests/pertandinganGaps.test.js`; belum di-commit):

| No | Perbaikan |
| --- | --- |
| 1 | `waktuMulai` diparse manual; tanggal/jam yang tidak ada -> 400 `WAKTU_INVALID`. Format diterima: `YYYY-MM-DD` atau `YYYY-MM-DD[T\| ]HH:mm[:ss[.fff]]` + opsional `Z` / `+HH:mm` / `+HHmm`. Bentuk seperti `2026-06-08T10` dan `20260608` kini ditolak |
| I3 | Tanpa offset dibaca WIB (+07:00), tidak bergantung TZ server; dites dengan TZ `UTC`, `Asia/Jakarta`, `America/New_York` |
| 2 | `MAX_ID` = 2147483647: id path di atas batas -> 404, id body -> 400. Hanya di `pertandinganService`; `eventService` / `registrationService` tetap tindak lanjut terpisah |
| 3 | P2002: hanya round robin memakai `MSG.ALREADY_SCHEDULED`; lainnya `MSG.CONFLICT` baru ("The data was changed at the same time. Reload and try again.") |
| 4 | MOTM `playerId: ""` -> 400 `MOTM_BODY_INVALID`; hanya `null` yang menghapus |
| I1 | Perilaku sudah sesuai; kini ada tesnya |

Satu ekspektasi tes lama diubah: `playerId` `1e21` kini `PLAYER_ID_INVALID` (tetap 400). `npm test` (dijalankan sesi utama): 25 file, 2056 tes lulus.

### Hasil uji service F5b di DB dev (sesi utama, 2026-12-13)

Dijalankan sesi utama dengan skrip di luar repo terhadap branch Neon `dev`; data dummy "Uji F5b", dibersihkan setelah uji (sisa 0 baris). Hasil: **19/19 lulus**.

| No | Skenario | Hasil |
| --- | --- | --- |
| 1 | Round robin 2 putaran -> 2 pertandingan | lulus |
| 2 | Round robin dipanggil kedua kali -> 409 | lulus |
| 3 | Skor gol + gol bunuh diri = 2-0 | lulus |
| 4 | Data pemain di ringkasan hanya `{ id, nama }` | lulus |
| 5 | Ganti tim setelah ada kejadian -> 409 | lulus |
| 6 | I1 + I3: jam (`waktuMulai`) dan `status` bisa diubah setelah ada kejadian; `07:30` WIB disimpan `00:30Z` | lulus |
| 7 | Tanggal `2026-02-30` -> 400 | lulus |
| 8 | Hapus pertandingan berisi kejadian -> 409 | lulus |
| 9 | MOTM ditetapkan (`upsert` create) | lulus |
| 10 | MOTM diganti (`upsert` update) | lulus |
| 11 | MOTM `playerId: ""` -> 400 | lulus |
| 12 | id di atas INT4 -> 404 | lulus |
| 13 | `rekapPemain` terisi | lulus |
| 14 | CHECK `tim_a <> tim_b` menolak | lulus |
| 15 | CHECK `menit` 0..200 menolak | lulus |
| 16 | CHECK assist hanya untuk `gol` menolak | lulus |
| 17 | UNIQUE (`event_id`, `urutan`) -> P2002 | lulus |
| 18 | FK `Restrict`: hapus event yang punya pertandingan -> P2003 | lulus |
| 19 | Hapus kejadian lalu hapus pertandingan berhasil | lulus |

Catatan: sisa data dummy 0 (pembersihan bukan skenario). CHECK yang diuji langsung: 3 dari 13 (no. 14-16); sisanya belum diuji langsung di DB dev. UNIQUE saat dua permintaan benar-benar bersamaan: belum diketahui (yang diuji: P2002 terpicu).

Temuan (risiko, reviewer T6 sedang menilai):

| No | Temuan | Dampak | Tindakan |
| --- | --- | --- | --- |
| U1 | Percobaan pertama gagal P2028 (transaksi timeout). Latensi laptop -> Neon (us-east-1) sekitar 245 ms per query; satu transaksi tulis F5b menjalankan puluhan query (>10 s), melewati `TX_OPTIONS` (`timeout: 10000`, `maxWait: 5000`, `services/errors.js`). Setelah itu koneksi terputus dan data dummy sempat tertinggal (sudah dibersihkan) | Backend lokal (`npm run dev`) ke Neon bisa membalas 503 untuk tulis F5b | Uji ulang memakai timeout lebih panjang **hanya di skrip uji** (kode tidak diubah). Tindak lanjut: nilai ulang jumlah query per transaksi tulis F5b dan/atau `TX_OPTIONS` (menunggu reviewer T6) |
| U2 | Prod: fungsi Vercel berjalan di `iad1` (dari header `X-Vercel-Id`), dekat DB | Diperkirakan aman di prod; belum diukur | Pantau setelah deploy |

### Hasil T4/T5 (web-dev, 2026-12-13; belum di-commit)

1. `frontend/src/EventMatchesPage.jsx` (baru) di route `/events/:id/pertandingan` (`App.jsx`): terbuka untuk semua yang login; aksi tulis hanya admin.
   1. Jadwal: round robin 1/2 putaran, pertandingan manual, ubah tim/jam (tim terkunci bila ada kejadian), tandai selesai/terjadwal, hapus.
   2. Kejadian: tambah/hapus gol dan kartu mengikuti aturan D1.
   3. MOTM: set, ganti, hapus (mengirim `playerId: null`).
   4. Rekap pemain.
   5. Waktu dikirim dengan offset `+07:00` dan ditampilkan WIB.
2. `EventTeamsPage.jsx`: tautan ke halaman pertandingan; tombol simpan/acak dikunci bila event punya pertandingan.
3. `EventManagementPage.jsx`: tombol "Pertandingan" untuk event football dengan tim tersimpan dan status `closed` / `completed`.
4. `ProfilePage.jsx`: statistik total + kolom statistik per event.
5. `api.js`: 8 fungsi baru; `translateError` untuk semua pesan `pertandinganService.MSG`, termasuk `CONFLICT`.
6. `App.css`: bagian F5b.
7. Build disalin ke `backend/public/` (`assets/index-C-fmSCJZ.js`, `assets/index-DX4cmMFX.css`; asset lama `index-D2oSOXRZ.js` / `index-DO1tmKvk.css` terhapus di working copy).
8. Tes: `npm run lint` lulus, `npm run build` lulus, `npm test` 2056 lulus (dijalankan sesi utama). **Belum diuji di browser.**

Belum dikerjakan (diketahui):

| No | Celah | Penahan saat ini |
| --- | --- | --- |
| W1 | List event tidak memuat jumlah pertandingan, jadi tombol "Drawing tim" di list tidak dikunci | Kunci di `EventTeamsPage` + 409 server (A15) |
| W2 | Pemain absen (A9, `hadir = false` setelah konfirmasi) tidak difilter di dropdown pencetak/assist/kartu/MOTM | Server menolak |

### Hasil T6 (reviewer, 2026-12-14) dan perbaikannya

Tidak ada temuan kritis atau tinggi.

| No | Tingkat | Temuan | Tindakan | Status |
| --- | --- | --- | --- | --- |
| S1 | Sedang | Endpoint lama (`GET /api/me/profile`, `DELETE /api/events/:id`, `save-teams`, hapus peserta admin, `PUT /api/events/:id` bila `jumlahTim`/formasi/`jenis`/status mundur) plus semua route F5b membalas 500 bila migrasi F5b belum ada di DB tujuan, termasuk deploy Preview bila DB Preview belum dimigrasi (bergantung cek T0 `DATABASE_URL` Preview) | Tidak diubah di kode; ditangani lewat syarat merge no. 4 dan 7 | terbuka (syarat merge) |
| S2 | Sedang | `susunRingkasan` dibangun di dalam transaksi tulis (menambah query dalam transaksi; terkait U1) | api-dev: ringkasan dibangun setelah commit dengan client biasa; `buatPertandingan` memakai satu aggregate | diperbaiki (uji DB: belum diketahui, lihat catatan) |
| S3 | Sedang | Event dengan MOTM tetapi tanpa pertandingan bisa kembali ke `draft`/`open` (dan `jumlahTim`/formasi/`jenis` bisa diubah); `tglEvent` bisa dipindah ke masa depan setelah statistik ada | api-dev: helper `assertBolehUbahEvent`; pesan baru `UPDATE_HAS_MOTM` -> 409. Aturan `tglEvent`: tidak diubah | bagian status diperbaiki; `tglEvent` menunggu pemilik |
| R1 | Rendah | Tahun `waktuMulai` diterima 0000-9999 | Tahun dibatasi 2000-2100, di luar itu 400 `WAKTU_INVALID` | diperbaiki |
| R2 | Rendah | Baca GET tanpa transaksi (kosmetik) | Tidak diperbaiki | diterima |
| R3 | Rendah | Pilihan tim basi di `SchedulePanel` | web-dev memperbaiki | diperbaiki |
| R4 | Rendah | Form ubah pertandingan mereset detik `waktuMulai` | web-dev: form ubah hanya mengirim field yang berubah; tanpa perubahan tidak ada request | diperbaiki |
| P1 | Perlu dicek | Pemain bisa ditandai tidak hadir setelah statistiknya tercatat | Menunggu keputusan pemilik | terbuka |
| P2 | Perlu dicek | Rekap hanya menghitung pemain yang ada di `team_assignments` | Belum ditindaklanjuti | terbuka |

Pesan baru `UPDATE_HAS_MOTM` (409): "This event has a MOTM; the number of teams, formation, type and status draft/open cannot be changed." Terjemahannya ditambahkan sesi utama di `frontend/src/api.js`; semua `MSG` F5b kini diterjemahkan.

Usulan untuk diputuskan pemilik (belum diputuskan):

1. `tglEvent`: pemindahan ke masa depan ditolak 409 setelah event punya statistik (kejadian) atau MOTM.
2. P1: statistik pemain yang ditandai absen dibiarkan, dengan peringatan saat konfirmasi kehadiran.

Hasil uji setelah perbaikan (2026-12-14, sesi utama):

1. `npm test` backend 25 file, 2082 tes lulus; `npm run lint` dan `npm run build` frontend lulus; build di `backend/public/`: `assets/index-CYkvu1mA.js` + `assets/index-DX4cmMFX.css`.
2. Uji browser: belum.
3. Uji ulang ke DB dev dengan batas transaksi normal 10 s (membuktikan S2/U1): gagal dijalankan, DB dev tidak bisa dihubungi (P1001); tidak ada data yang dibuat. Hasil S2 di DB: belum diketahui.

Commit dan push:

1. Commit `4e70968` di `feat/pertandingan-f5b`: T3-T6 + perbaikan review + docs.
2. Push gagal: github.com tidak bisa dihubungi dari laptop (port 443 timeout). Branch belum ada di GitHub; PR belum dibuat.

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
5. **Deploy (baru setelah T2, 2026-12-13, penting).** Endpoint lama kini membaca tabel F5b: `GET /api/me/profile`, `DELETE /api/events/:id`, `PUT /api/events/:id` (bila `jumlahTim` / formasi / `jenis` / status berisiko berubah), `POST /api/events/:id/save-teams`, dan hapus peserta admin. Bila kode aktif sebelum migrasi `20261215090000_pertandingan_statistik` diterapkan, endpoint itu membalas 500. Ini memperluas dampak dibanding desain awal (MOTM di tabel terpisah agar hanya endpoint F5b yang terdampak; temuan no. 7). Akibatnya syarat merge no. 3 (bukti log `vercel-build: migrate deploy`) makin wajib, dan rollback no. 6 harus memperhitungkan bahwa kode F5b tanpa tabel F5b merusak fitur lama.

### Syarat merge (deploy, wajib)

1. Snapshot Neon prod sebelum merge.
2. Migrasi diuji di DB dev dan di branch Neon dari snapshot prod.
3. **Bukti** log build Production memuat `vercel-build: migrate deploy (sumber: ..., pooler: ...)`, sebaiknya dari redeploy `main` tanpa migrasi baru ("No pending migrations"). Bila baris itu tidak muncul, F5b **tidak boleh** di-merge.
4. DB Preview/dev dimigrasi manual dengan `npx prisma migrate dev`.
5. Status layanan Render dicek (Render juga menjalankan `migrate deploy` lewat `build`).
6. Rollback: jangan drop tabel; cukup revert kode (tabel baru tidak dibaca kode lama).
7. (Tambahan 2026-12-13, setelah T2) Karena risiko no. 5, migrasi wajib sudah diterapkan di DB tujuan **sebelum** kode F5b melayani trafik; bila log build tidak menunjukkan `migrate deploy` berhasil, jangan promosikan deploy. Uji di DB dev (bagian "Hasil T2", daftar "Perlu diuji di DB dev") wajib lulus sebelum merge.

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
7. Update status DB dev (2026-12-13, setelah T3): koneksi ke endpoint Neon branch dev berhasil, host masih `-pooler`; 5 migrasi lama ada, `20261215090000_pertandingan_statistik` belum diterapkan. Pemilik memilih opsi A (branch Neon `dev`). SQL Server lokal ditolak (tidak kompatibel dengan skema PostgreSQL); opsi B (PostgreSQL lokal) dibatalkan. Masih menunggu konfirmasi (a) dan (b) di no. 6.
8. Update DB dev (2026-12-13, setelah perbaikan T3): pemilik mengonfirmasi endpoint (yang berganti dari catatan sebelumnya) adalah branch Neon `dev`. Migrasi `20261215090000_pertandingan_statistik` diterapkan dengan `npx prisma migrate dev`: berhasil, "Database schema is up to date", Prisma tidak meminta migrasi tambahan (SQL offline cocok dengan skema), 13 CHECK terpasang (8 di `kejadian_pertandingan`, 5 di `pertandingan`), tabel baru kosong. Host masih lewat pooler, tetapi migrasi tetap berhasil; (b) di no. 6 tidak lagi memblokir.

## Status merge dan deploy (2026-12-14)

Pemilik me-merge PR #21 (`feat/pertandingan-f5b`, ujung `f8d28b1`) ke `main` sebagai `61721d9` (2026-12-14 10:16 +0700). Sumber: `git log`, ringkasan sesi utama.

| No | Syarat / bukti | Status 2026-12-14 |
| --- | --- | --- |
| 1 | Snapshot Neon prod sebelum merge | Belum terbukti (tidak ada laporan) |
| 2 | Migrasi diuji di DB dev dan di branch Neon dari snapshot prod | DB dev: diterapkan 2026-12-13 (Persetujuan no. 8). Branch dari snapshot prod: belum terbukti |
| 3 | Log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan `20261215090000_pertandingan_statistik` | Belum terbukti |
| 4 | DB Preview/dev dimigrasi manual | DB dev: ya (2026-12-13). DB Preview: belum diketahui |
| 5 | Status Render dicek | Belum diketahui |
| 6 | Rollback tanpa drop tabel | Berlaku (aturan, tidak perlu bukti) |
| 7 | Migrasi ada di DB tujuan sebelum kode melayani trafik | Sebagian: prod menyajikan build terbaru (`index-Cbv1H4ue.js`, setelah PR #22) dan `GET /api/events/:id/pertandingan` membalas 401 tanpa token (kode ter-deploy, dicek sesi utama). Keberadaan tabel F5b di DB prod belum dibuktikan (401 terjadi sebelum query DB) |
| - | Uji browser T4/T5 admin + member | Belum |
| - | Uji S2 di DB dev dengan timeout 10 s | Belum (Neon `dev` P1001) |
| - | Keputusan pemilik: `tglEvent` setelah ada statistik/MOTM (sisa S3) dan statistik pemain absen (P1) | Masih terbuka |

Catatan: commit CLAUDE.md `1ca0848` (endpoint F5b + dokumentasi di "Level akses") tidak ikut PR #22 karena di-push setelah merge; dipindah ke branch `docs/claude-md-akses-f5b` (`6a32926`, dari `main`), push gagal karena jaringan (lihat LOG 2026-12-14).

## Checklist progres

- [x] Persetujuan pemilik (disetujui 2026-12-13; semua default Q1-Q13, K1-K2)
- [x] T1 skema, migrasi, fungsi murni + tes (api-dev) (selesai 2026-12-13, belum di-commit; 45 tes baru, total 1515 lulus; SQL migrasi offline)
  - [x] Migrasi diterapkan ke DB dev (`npx prisma migrate dev`) (2026-12-13; branch Neon `dev` dikonfirmasi pemilik; 13 CHECK terpasang; host masih pooler)
  - Update 2026-12-13: T1 di-commit `a8f01bb`
- [x] T2 route, guard, profil (api-dev) (selesai 2026-12-13, commit lokal `faeeffa`, belum di-push; 24 file, 1727 tes lulus)
  - [x] Konfirmasi pemilik interpretasi I1 (ubah `waktuMulai`/`status` walau ada kejadian) (diterima 2026-12-13)
  - [x] Uji di DB dev: 13 CHECK, P2003 -> 409, sintaks Prisma, UNIQUE (`event_id`, `urutan`) bersamaan (2026-12-13, sesi utama: 19/19 lulus, data dummy dibersihkan; lihat "Hasil uji service F5b di DB dev"; temuan U1 timeout transaksi dari laptop. Catatan: hanya 3 dari 13 CHECK diuji langsung; UNIQUE diuji lewat P2002, bukan dua permintaan bersamaan)
  - [x] Pesan `pertandinganService.MSG` ditambahkan ke `translateError` (T5) (2026-12-13, termasuk `CONFLICT`)
  - [ ] Tindak lanjut U1: transaksi tulis F5b >10 s dari laptop -> P2028/503 (menunggu penilaian reviewer T6). Update 2026-12-14: dikurangi lewat perbaikan S2 (ringkasan setelah commit, satu aggregate); bukti di DB dev belum ada (uji ulang gagal P1001)
- [x] T3 `ROUTES` + tes celah (penguji) (2026-12-13; `backend/tests/pertandinganGaps.test.js` baru, 277 tes, belum di-commit; `npm test` 2003 lulus, 1 gagal sengaja untuk temuan no. 1; lint frontend lulus)
  - [x] api-dev memperbaiki temuan T3 no. 1-4 (lihat "Hasil T3") dan menerapkan I3 (`waktuMulai` tanpa offset = WIB +07:00, dengan tes), lalu `npm test` lulus penuh (2026-12-13; belum di-commit; 25 file, 2056 tes lulus)
  - [ ] Tindak lanjut terpisah: batas id INT4 di `eventService` / `registrationService`
  - [x] Konfirmasi pemilik I3 (zona waktu `waktuMulai` tanpa offset) (diterima 2026-12-13: dibaca sebagai WIB +07:00)
  - Update 2026-12-13: koneksi DB dev berhasil (host masih `-pooler`), migrasi F5b belum diterapkan; opsi A (branch Neon `dev`) dipilih
- [x] T4 `EventMatchesPage.jsx` (web-dev) (selesai 2026-12-13, belum di-commit; lint + build lulus; belum diuji di browser)
- [x] T5 sambungan + profil (web-dev) (selesai 2026-12-13, belum di-commit; sisa W1, W2 di "Hasil T4/T5")
  - [ ] Uji browser T4/T5
- [x] T6 review (reviewer) (selesai 2026-12-14; tanpa temuan kritis/tinggi; lihat "Hasil T6")
  - [x] api-dev: perbaikan S2 (ringkasan setelah commit, `buatPertandingan` satu aggregate) (2026-12-14)
  - [x] api-dev: perbaikan S3 bagian status (`assertBolehUbahEvent`, `UPDATE_HAS_MOTM` 409) (2026-12-14)
  - [x] api-dev: perbaikan R1 (tahun 2000-2100, `WAKTU_INVALID`) (2026-12-14)
  - [x] web-dev: perbaikan R3 dan R4 (form ubah hanya kirim field berubah) (2026-12-14)
  - [x] Sesi utama: terjemahan `UPDATE_HAS_MOTM` di `api.js` (2026-12-14)
  - [x] Tes setelah perbaikan: 2082 lulus (25 file), lint + build lulus (2026-12-14)
  - [ ] Uji S2 di DB dev dengan timeout 10 s (2026-12-14 gagal dijalankan: P1001, DB dev tidak terjangkau)
  - [ ] Keputusan pemilik: aturan `tglEvent` setelah ada statistik/MOTM (sisa S3) dan P1 pemain absen
  - [ ] Tindak lanjut P2 (rekap hanya pemain di `team_assignments`)
  - [ ] S1: ditangani lewat syarat merge no. 4 dan 7 (termasuk DB Preview, cek T0)
  - [x] R2 diterima tanpa perbaikan
- [ ] T7 dokumentasi (dokumentator) (2026-12-14: status merge dicatat di rencana, README, FSD, BRD, PER-FITUR v5; ditutup setelah syarat merge terbukti)
- [x] Push branch `feat/pertandingan-f5b` dan PR (2026-12-14: push sempat gagal, github.com tidak terjangkau; kemudian berhasil, PR #21)
- [x] Merge ke `main` oleh pemilik (PR #21, `61721d9`, 2026-12-14)
- [ ] Syarat merge deploy no. 1-5 (2026-12-14: PR sudah di-merge; bukti no. 1, 3, 5 dan snapshot belum ada; lihat "Status merge dan deploy")

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Rencana rinci dibuat (usulan, menunggu) | perencana, ditulis dokumentator |
| 2026-12-13 | Disetujui pemilik (semua default Q1-Q13, K1-K2); bagian Persetujuan ditambah; T1 mulai di `feat/pertandingan-f5b` (SQL migrasi offline via `prisma migrate diff`) | pemilik, dicatat dokumentator |
| 2026-12-13 | T1 selesai (belum di-commit): hasil T1, keputusan desain D1-D7, status DB dev; checklist T1 dicentang | api-dev + sesi utama, dicatat dokumentator |
| 2026-12-13 | T2 selesai (`faeeffa`, lokal): bagian "Hasil T2" (kontrak final, guard kode lama, interpretasi I1-I2, daftar uji DB dev); risiko no. 5 (endpoint lama membaca tabel F5b) dan syarat merge no. 7; checklist T2 dicentang | api-dev + sesi utama, dicatat dokumentator |
| 2026-12-13 | T3 selesai: bagian "Hasil T3" (277 tes, temuan 1-4, pertanyaan I3), status DB dev no. 7 (opsi A), checklist T3 dicentang dengan sub-tugas perbaikan | penguji, dicatat dokumentator |
| 2026-12-13 | I1 dan I3 diputuskan pemilik (diterima) dan pertanyaan ditutup; penerapan I3 ditambahkan ke sub-tugas perbaikan T3 api-dev | pemilik, dicatat dokumentator |
| 2026-12-13 | Temuan T3 no. 1-4 diperbaiki, I3 diterapkan (tabel di "Hasil T3"); migrasi F5b diterapkan di DB dev (Persetujuan no. 8); checklist dicentang; T4/T5 berjalan | api-dev + pemilik, dicatat dokumentator |
| 2026-12-13 | Uji service di DB dev 19/19 lulus + temuan U1/U2 (timeout transaksi dari laptop); T4/T5 selesai (bagian "Hasil T4/T5", celah W1-W2); checklist dicentang; T6 berjalan | sesi utama + web-dev, dicatat dokumentator |
| 2026-12-14 | Tabel uji DB dev disesuaikan dengan daftar persis 19 skenario dari sesi utama (catatan "satu baris memuat dua cek" dihapus) | sesi utama, dicatat dokumentator |
| 2026-12-14 | T6 selesai: bagian "Hasil T6" (S1-S3, R1-R4, P1-P2), perbaikan S2/S3/R1/R3/R4, tes 2082 lulus, uji DB dev gagal P1001, commit `4e70968`, push gagal; checklist T6 dicentang dengan sub-tugas | reviewer + api-dev + web-dev + sesi utama, dicatat dokumentator |
| 2026-12-14 | PR #21 di-merge pemilik ke `main` (`61721d9`): atribut Branch, bagian baru "Status merge dan deploy" (syarat merge yang belum terbukti tetap terbuka), checklist push/PR/merge dicentang; catatan CLAUDE.md `1ca0848` -> `docs/claude-md-akses-f5b` | sesi utama + pemilik, dicatat dokumentator |
