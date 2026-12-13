# Rencana: Pendaftaran event oleh member, kuota, event non-football, nilai poin (Fase F3)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Perencana | perencana (agen) |
| Rujukan | BR-06, BR-09, BR-11, BR-17; FR-20, FR-22, FR-23, FR-24, FR-40, FR-41, FR-50 (sebagian: nilai poin disimpan, pemberian poin di F4) |
| Status persetujuan | disetujui (2026-12-12, oleh pemilik) |
| Progres | T1-T8 selesai per 2026-12-13 (s.d. `01f49fc`); menunggu checklist deploy F3 dan PR ke `main` |
| Branch | `feat/event-f3`, bertumpuk di atas `feat/member-f2`; update 2026-12-13: `origin/main` (sudah memuat F2) di-merge di `58a4b5f` |
| Keputusan terkait | [keputusan/2026-12-12-pembukaan-pendaftaran.md](../keputusan/2026-12-12-pembukaan-pendaftaran.md), [keputusan/2026-12-12-pembatalan-pendaftaran.md](../keputusan/2026-12-12-pembatalan-pendaftaran.md), [keputusan/2026-12-12-posisi-dan-kuota.md](../keputusan/2026-12-12-posisi-dan-kuota.md), [keputusan/2026-12-12-hak-akses-member.md](../keputusan/2026-12-12-hak-akses-member.md) (bagian F3) |

## Tujuan

1. Member mendaftar dan membatalkan pendaftaran event untuk dirinya sendiri (BR-06).
2. Event fun football: member memilih posisi; posisi yang kuotanya penuh ditolak (BR-11, FR-22, FR-24).
3. Event non-football: jenis kegiatan dan kuota peserta opsional (BR-17, FR-40, FR-41).
4. Setiap event menyimpan nilai poin (BR-09, FR-50). Pemberian poin ke peserta hadir dikerjakan di F4.
5. Admin tetap bisa mengelola peserta, dengan cek kuota dan cek `eventId` yang sama (FR-23).

## Perubahan skema (aditif)

| Model | Field | Tipe | Keterangan |
| --- | --- | --- | --- |
| `Event` | `jenis` | `String` default `'football'` | `'football'` atau `'non_football'` |
| `Event` | `jenisKegiatan` | `String?` | Untuk non-football (mis. touring, jalan-jalan) |
| `Event` | `nilaiPoin` | `Int` default `0` | Disimpan di F3; dipakai pemberian poin di F4 |
| `Event` | `kuota` | `Int?` | Non-football; `null` = tanpa batas |
| `Event` | `batasDaftar` | `DateTime?` | Batas waktu pendaftaran |
| `Event` | `jumlahTim`, `formasi`, `jumlahDef`, `jumlahMid`, `jumlahFw` | menjadi nullable | Tidak dipakai event non-football |
| `EventParticipant` | `posisiUntukEvent` | menjadi nullable | Non-football tanpa posisi |
| `EventParticipant` | `didaftarkanOleh` | `String` default `'admin'` | `'admin'` atau `'self'` |

Migrasi: `20261213090000_event_registration`.

1. Dibuat offline (tanpa DB dev), sama seperti migrasi F2; tetap migrasi baru, migrasi lama tidak diedit.
2. WAJIB diuji pemilik di branch Neon dev dan pada branch Neon dari snapshot produksi sebelum merge (merge ke `main` = `prisma migrate deploy`).
3. Dampak data lama:
   1. Semua event lama menjadi `jenis = 'football'` dengan `nilaiPoin = 0`.
   2. Status event tidak berubah; `draft` berarti pendaftaran tertutup.
   3. Semua peserta lama `didaftarkanOleh = 'admin'`.

## Status event

`draft` -> `open` -> `closed` -> `completed`

| Status | Arti |
| --- | --- |
| `draft` | Disiapkan admin; pendaftaran tertutup |
| `open` | Pendaftaran terbuka; member boleh daftar dan batal |
| `closed` | Pendaftaran ditutup (oleh admin atau otomatis) |
| `completed` | Event selesai / hasil drawing tersimpan |

Aturan buka/tutup: [keputusan/2026-12-12-pembukaan-pendaftaran.md](../keputusan/2026-12-12-pembukaan-pendaftaran.md).

## Branch

1. `feat/event-f3` bertumpuk di atas `feat/member-f2`.
2. Perubahan dari branch dasar ditarik dengan `git merge` (bukan rebase); force push dilarang.

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema + migrasi `20261213090000_event_registration` | api-dev | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261213090000_event_registration/` | `npx prisma validate` / `generate`; uji migrasi oleh pemilik di Neon dev + snapshot produksi |
| T2 | Event CRUD dengan field baru + validasi per jenis; cek peserta milik `eventId` di path; `POST /api/events/:id/randomize` untuk non-football -> 400 | api-dev | `backend/server.js`, `backend/services/eventService.js`, `backend/services/randomizerService.js` | tes unit di `backend/tests/`; `cd backend && npm test` |
| T3 | `registrationService`: `hitungKuota`; daftar/batal dalam transaksi dengan `SELECT ... FOR UPDATE` per event; P2002 -> 409; tambah/pindah peserta oleh admin memakai cek kuota yang sama | api-dev | `backend/services/registrationService.js` (baru), `backend/server.js` | tes unit (kuota penuh, posisi penuh, daftar ganda, status bukan `open`, batas daftar lewat); `npm test` |
| T4 | Tes akses semua route F3 (tabel `ROUTES`); member hanya bisa daftar/batal diri sendiri | penguji | `backend/tests/accessControl.test.js` | `cd backend && npm test` |
| T5 | Form admin event: jenis, jenis kegiatan, nilai poin, kuota, status, batas daftar; perbaikan dropdown formasi (tidak lagi `"4-4-2"` tetap); filter daftar event (jenis, status) | web-dev | `frontend/src/EventManagementPage.jsx`, `frontend/src/api.js` | `npm run lint`, `npm run build`, uji manual |
| T6 | UI member: tombol daftar/batal, pilih posisi, sisa kuota; status pendaftaran di Profil Saya | web-dev | `frontend/src/EventManagementPage.jsx`, `frontend/src/ProfilePage.jsx`, `frontend/src/api.js` | `npm run lint`, `npm run build`, uji manual |
| T7 | Review F3 (keamanan, transaksi, migrasi) | reviewer | semua file F3 | `npm test`, lint, build |
| T8 | Dokumentasi: LOG, FSD, BRD, README, rencana | dokumentator | `docs/` | tidak berlaku |

Nama file pasti di luar yang disebut di atas: belum diketahui (ditetapkan agen pelaksana).

### Rincian endpoint

| Method | Path | Akses | Isi |
| --- | --- | --- | --- |
| POST | `/api/events/:id/registration` | member (diri sendiri) | Daftar; `playerId` dari akun (`User.playerId`), bukan dari body; football wajib pilih posisi |
| DELETE | `/api/events/:id/registration` | member (diri sendiri) | Batal daftar selama pendaftaran terbuka |
| GET | `/api/events/:id/quota` | member | Sisa kuota (per posisi untuk football; total untuk non-football) |
| POST | `/api/events` | admin | Field baru: `jenis`, `jenisKegiatan`, `nilaiPoin`, `kuota`, `batasDaftar`, `status` |
| PUT | `/api/events/:id` | admin | Field baru yang sama (parsial) |
| POST | `/api/events/:id/participants` | admin | Dengan cek kuota (sama seperti member) |
| PUT / DELETE | `/api/events/:eventId/participants/:participantId` | admin | Cek peserta milik `eventId`; pindah posisi dengan cek kuota |
| GET | `/api/events?jenis=&status=` | member | Filter jenis dan status |

Bentuk request/response rinci: belum diketahui (dicatat setelah T2/T3).
Update 2026-12-13: dicatat di FSD 3.4a.

## Ditunda ke F5

1. Tampilan hasil drawing per event (`ResultsPage`, FSD 3.7 no. 3).
2. Penyimpanan hasil drawing dari UI (`/api/events/:id/save-teams` belum dipanggil frontend, FSD 3.7 no. 4).

## Risiko

1. Migrasi ke produksi: merge = `migrate deploy` otomatis. Mitigasi: uji di Neon dev dan snapshot produksi oleh pemilik; snapshot cadangan sebelum merge.
2. `DROP NOT NULL` pada `jumlahTim`, `formasi`, `jumlahDef`, `jumlahMid`, `jumlahFw`, `posisiUntukEvent`: semua kode (randomizer, profil, frontend) harus aman terhadap `null`.
3. `SELECT ... FOR UPDATE` di dalam transaksi Prisma interaktif: batas waktu default 5 detik; latensi Neon (cold start) bisa membuat transaksi gagal.
4. Zona waktu `batasDaftar` (input lokal WIB vs penyimpanan UTC) dapat membuat pendaftaran tertutup lebih cepat/lambat.
5. Randomizer membuang pemain yang melebihi kapasitas posisi (FSD 6.2 per event no. 3); event lama yang pesertanya melebihi kuota akan kehilangan pemain saat drawing.

## Pertanyaan terbuka

1. Bentuk respons `GET /api/events/:id/quota`: belum diketahui (ditetapkan api-dev di T3).
2. Penanganan zona waktu `batasDaftar` di UI dan server: belum diketahui.

Update 2026-12-13 (dokumentator):

1. No. 1 terjawab: `GET /api/events/:id/quota` -> `{ data: { eventId, jenis, status, batasDaftar, kuota, statusPendaftaran, terdaftarSaya } }` (rincian di FSD 3.4a).
2. No. 2 terjawab sebagian: frontend mengirim `datetime-local` sebagai ISO (waktu lokal browser -> UTC) dan menampilkan dalam waktu lokal; server menyimpan UTC. Lihat pertanyaan (a).

Pertanyaan terbuka untuk pemilik (2026-12-13):

| No | Pertanyaan | Konteks | Status |
| --- | --- | --- | --- |
| (a) | Koreksi zona waktu event lama: koreksi data sekali jalan atau dibiarkan? | Form lama menyimpan jam WIB sebagai UTC, sehingga kini tampil +7 jam; event lama dengan jam tengah malam UTC menutup pendaftaran pukul 07:00 WIB | menunggu |
| (b) | Admin tidak terikat status / batas waktu saat menambah atau memindah peserta (hanya kuota). Konfirmasi? | `adminAddParticipant`, `adminUpdateParticipant` | menunggu |
| (c) | `POST/DELETE /api/events/:id/registration` pada event `draft` membalas 409 `"Registration for this event is not open."`, sehingga keberadaan draft bocor ke member. Saran: ubah ke 404. | GET sudah 404 untuk draft | menunggu |
| (d) | Bila `POST /api/events` berhasil tetapi `POST /api/config` gagal, form tetap mode "buat"; simpan ulang membuat event kedua (jarang). Perlu diperbaiki? | `EventFormPage.saveEvent` (`01f49fc`) | menunggu |

## Checklist progres

- [x] T1 skema + migrasi (api-dev) — `5d86634`
- [x] T2 event CRUD + validasi per jenis + cek `eventId` peserta + randomize non-football 400 (api-dev) — `5d86634`; perbaikan review `a163ffd`
- [x] T3 `registrationService` (api-dev) — `5d86634`; perbaikan review `a163ffd` (`assertPenguranganKuota`, `TX_OPTIONS`, P2028 -> 503)
- [x] T4 tes akses (penguji) — `a0814d2` (936 tes); batasan: penguncian hanya teruji dengan mock
- [x] T5 form admin event + dropdown formasi + filter (web-dev) — `5d463c2`; perbaikan `01f49fc`
- [x] T6 UI member daftar/batal + sisa kuota + status di profil (web-dev) — `5d463c2`
- [x] T7 review (reviewer) — temuan HARUS ditangani di `58a4b5f` (merge `origin/main`), `a163ffd`, `01f49fc` (CLAUDE.md); `directUrl` menunggu pemilik (checklist deploy no. 1)
- [x] T8 dokumentasi (dokumentator) — 2026-12-13 (entri LOG 2026-12-13)
- [ ] Uji migrasi oleh pemilik (Neon dev + snapshot produksi) — lihat checklist deploy F3
- [x] PR ke `main` — di-merge pemilik lewat PR #7 (`2866fb8`); dicentang dokumentator 2026-12-13

Hasil tes terakhir: 1018 tes lulus (`a163ffd`; diverifikasi ulang dokumentator 2026-12-13, 16 file).

## Checklist deploy F3 (wajib saat rilis, oleh pemilik)

1. [ ] Cek `DATABASE_URL` deploy (Vercel) memakai koneksi direct Neon, bukan host `-pooler`; atau tambahkan `directUrl = env("DIRECT_URL")` di `schema.prisma` bersamaan dengan env `DIRECT_URL` di deploy (keduanya sekaligus). Saat ini `schema.prisma` hanya punya `url = env("DATABASE_URL")`. Update 2026-12-13: ditindaklanjuti di [rencana migrasi deploy aman](2026-12-13-migrasi-deploy-aman.md) (menunggu persetujuan pemilik; T0 pra-cek `-pooler` dan `DIRECT_URL`, pertanyaan no. 4 `directUrl` vs script). Belum dicentang.
2. [ ] Snapshot Neon produksi sebelum merge (merge ke `main` = `prisma migrate deploy`).
3. [ ] Uji migrasi `20261213090000_event_registration` di Neon dev dan di branch Neon dari snapshot produksi. Cek data lama: semua event `jenis = 'football'`, `nilai_poin = 0`; semua peserta `didaftarkan_oleh = 'admin'`.
4. [ ] Uji penguncian di Neon dev: dua pendaftaran bersamaan untuk tempat terakhir; hanya satu yang berhasil, yang lain 409.
5. [ ] Uji manual: daftar/batal oleh member, posisi penuh (409), batas daftar lewat, admin pindah posisi peserta, event non-football (daftar, kuota, tidak bisa diacak).
6. [x] PR `feat/event-f3` ke `main`; pemilik yang review dan merge. (PR #7, `2866fb8`)

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Rencana dibuat dan disetujui | perencana (dicatat dokumentator) |
| 2026-12-13 | T1-T8 dicentang dengan commit; checklist deploy F3; pertanyaan terbuka (a)-(d) untuk pemilik; jawaban pertanyaan no. 1-2 | dokumentator |
| 2026-12-13 | "PR ke `main`" dicentang: PR #7 di-merge (`2866fb8`). Status uji migrasi dan checklist deploy F3 no. 1-5: belum diketahui (tidak dicentang) | dokumentator |
| 2026-12-13 | Checklist deploy F3 no. 1 ditautkan ke rencana `2026-12-13-migrasi-deploy-aman.md` | dokumentator |
