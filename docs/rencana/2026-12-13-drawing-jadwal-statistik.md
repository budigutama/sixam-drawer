# Rencana: Drawing tim per event, jadwal, statistik, dan dokumentasi (Fase F5)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana (agen) |
| Rujukan | BR-12, BR-13, BR-14, BR-15, BR-16; FR-25, FR-26, FR-27, FR-28, FR-29, FR-30, FR-42, FR-43, FR-61 |
| Status persetujuan | F5a: disetujui (2026-12-13, oleh pemilik). F5b: usulan, menunggu. F5c: usulan, menunggu. Update 2026-12-13: **F5b disetujui** pemilik (rencana rinci [2026-12-13-pertandingan-f5b.md](2026-12-13-pertandingan-f5b.md), semua default Q1-Q13, K1-K2); F5c tetap menunggu |
| Progres | F5a: T1-T7 belum mulai (2026-12-13). Update 2026-12-13: T1-T7 selesai s.d. `66a34ce` (1435 tes lulus, lint 0/0, build sukses); belum diuji di browser; PR belum dibuat |
| Branch | `feat/teams-f5a` (stacked dari `feat/points-f4` = `a1e99df`) |
| Keputusan terkait | [keputusan/2026-12-13-aturan-simpan-tim.md](../keputusan/2026-12-13-aturan-simpan-tim.md) (diusulkan; update 2026-12-13: diterima), [keputusan/2026-12-13-statistik-pertandingan.md](../keputusan/2026-12-13-statistik-pertandingan.md) (F5b, diterima), [keputusan/2026-12-13-status-setelah-simpan-tim.md](../keputusan/2026-12-13-status-setelah-simpan-tim.md), [keputusan/2026-12-13-peserta-cadangan.md](../keputusan/2026-12-13-peserta-cadangan.md), [keputusan/2026-12-13-branch-f5a-stacked.md](../keputusan/2026-12-13-branch-f5a-stacked.md) |

## Pemecahan fase

| Fase | Isi | Skema | Status |
| --- | --- | --- | --- |
| F5a | Drawing dan hasil tim per event: acak dari peserta, pratinjau, simpan, tampil hasil | Tanpa migrasi | **disetujui (2026-12-13), dikerjakan**. Update 2026-12-13: selesai di branch `feat/teams-f5a` (`66a34ce`), PR belum |
| F5b | Jadwal pertandingan + skor + statistik (gol, assist, kartu kuning, kartu merah) + MOTM | Tabel aditif `pertandingan`, `statistik_pertandingan`; kolom `events.motm_player_id`. `save-teams` membalas 409 bila event sudah punya pertandingan | usulan, belum disetujui. Update 2026-12-13: rincian di file baru [2026-12-13-pertandingan-f5b.md](2026-12-13-pertandingan-f5b.md) (menunggu); tabel diganti `pertandingan`, `kejadian_pertandingan`, `motm_event` (tanpa kolom baru di `events`). Update 2026-12-13: disetujui pemilik; T1 sedang dikerjakan di `feat/pertandingan-f5b` |
| F5c | Link dokumentasi event + pencarian riwayat event + halaman detail event | Tabel aditif `dokumentasi_event`; hanya URL `https`, panjang maks. 2048, tanpa upload file | usulan, belum disetujui |

Rincian F5b dan F5c (kolom, endpoint, tugas) ditulis saat rencananya disetujui. Nama tabel/kolom di atas masih usulan.

Update 2026-12-13: rincian F5b ditulis lebih dulu (sebelum disetujui) di [2026-12-13-pertandingan-f5b.md](2026-12-13-pertandingan-f5b.md), status menunggu. Usulan `statistik_pertandingan` dan `events.motm_player_id` di atas digantikan oleh `kejadian_pertandingan` dan `motm_event`.

## Temuan kode yang mendasari F5a

Diambil perencana dari kode `feat/points-f4` (`a1e99df`); sebagian sudah tercatat di FSD 3.7 no. 3, 4, 7.

| No | Temuan | Lokasi |
| --- | --- | --- |
| 1 | `POST /api/events/:id/save-teams` tidak dipanggil UI, sehingga hasil drawing per event tidak pernah tersimpan dari aplikasi | `backend/server.js`, `frontend/src/` |
| 2 | `ResultsPage` membaca format generik (`players["#CLR"]`, nama sebagai string); hasil per event (`teamColor`, `players.GK/DEF/MID/FW` berisi objek) tidak tampil benar. Tombol "acak ulang" selalu memanggil pengacakan generik `POST /api/randomize` | `frontend/src/ResultsPage.jsx`, `frontend/src/EventManagementPage.jsx` |
| 3 | `saveTeamAssignments` mempercayai body klien: `{ teams: [] }` menghapus semua assignment lalu mengubah status ke `completed`; `playerId` bukan peserta, pemain duplikat, dan posisi tidak dicek; pelanggaran FK (Prisma `P2003`) menjadi 500 | `backend/services/randomizerService.js` |
| 4 | `distributeByPot` membuang pemain bila tim tujuannya penuh untuk posisi itu, walaupun tim lain masih punya tempat | `backend/services/randomizerService.js` |
| 5 | `randomizeEvent` mengirim objek pemain lengkap termasuk `noHp` (melanggar aturan privasi `noHp`; endpoint admin-only, tetapi tetap tidak perlu) | `backend/services/randomizerService.js` |

## F5a: Tujuan

1. Admin mengacak tim dari peserta event (bukan dari config generik), melihat pratinjau, mengacak ulang, lalu menyimpan (BR-12, FR-25, FR-26, FR-61).
2. Pemain yang tidak muat atau tanpa posisi valid tampil sebagai cadangan, tidak hilang diam-diam ([keputusan cadangan](../keputusan/2026-12-13-peserta-cadangan.md)).
3. `save-teams` memvalidasi body dengan ketat; status setelah simpan mengikuti [keputusan status](../keputusan/2026-12-13-status-setelah-simpan-tim.md).
4. Hasil tim yang tersimpan tampil di halaman event, hasil, dan Profil Saya (BR-16, sebagian FR-27).

## F5a: Endpoint

| Method | Path | Akses | Request | Response | Perubahan |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/events/:id/randomize` | admin | - | `{ data: { teams, cadangan } }`, objek pemain tanpa `noHp` | Tambah `cadangan`; pemain tidak dibuang bila tim lain masih ada tempat; `noHp` dibuang |
| POST | `/api/events/:id/save-teams` | admin | `{ teams }` | `{ data: assignments[], success: true }` | Validasi ketat: `teams` tidak kosong, jumlah tim sesuai, semua `playerId` peserta event, tanpa duplikat, posisi valid; galat 400/409 (bukan 500). Status `draft`/`open` -> `closed`; `closed`/`completed` dibiarkan |
| GET | `/api/events/:id/teams` | member | - | Tidak berubah | - |

Kode galat dan pesan pasti: belum diketahui (ditetapkan api-dev di T2).

Update 2026-12-13 (hasil T1/T2, `aa64523`, `66a34ce`): kontrak akhir ada di FSD 3.10. Ringkas:

1. `randomize`: `{ data: { teams, cadangan } }`; pemain `{ id, nama, skillPot, posisiDefault }`, cadangan + `posisiUntukEvent`. Kapasitas dari `formasi` x `jumlahTim` (sama dengan kuota pendaftaran).
2. `save-teams`: semua galat validasi 400 (14 pesan, termasuk body tanpa `teams` dan formasi null/rusak); respons `{ data, success: true }` dengan `data` = format `GET /teams` (bukan lagi `assignments[]`).
3. Akibat: event football lama dengan formasi null/rusak kini ditolak 400 saat randomize/simpan.

## F5a: Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | `distributeByPot` menempatkan pemain ke tim lain yang masih ada tempat; sisa + peserta tanpa posisi valid menjadi `cadangan`; `randomizeEvent` mengembalikan `{ teams, cadangan }` tanpa `noHp` | api-dev | `backend/services/randomizerService.js`, `backend/server.js`, `backend/tests/randomizerService.test.js` | `cd backend && npm test`: tidak ada pemain hilang, kapasitas tidak terlampaui, `noHp` tidak ada di respons |
| T2 | Validasi ketat `save-teams` + status `draft`/`open` -> `closed` (closed/completed dibiarkan); P2003 tidak lagi 500 | api-dev | `backend/services/randomizerService.js`, `backend/server.js`, `backend/tests/` (file tes baru/terkait) | `npm test`: body kosong, `playerId` asing, duplikat, posisi salah, non-football, status setelah simpan |
| T3 | Tes akses route drawing (`randomize`, `save-teams`, `teams`) di tabel `ROUTES`, termasuk `noHp` tidak bocor | penguji | `backend/tests/accessControl.test.js` | `npm test` |
| T4 | Halaman `EventTeamsPage` di `/events/:id/tim`: acak, pratinjau tim + cadangan, acak ulang, simpan, tampil tim tersimpan | web-dev | `frontend/src/EventTeamsPage.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/api.js` | `cd frontend && npm run lint && npm run build`; uji manual di browser |
| T5 | Sambungkan: `EventManagementPage` membuka `/events/:id/tim` (bukan `/results`); `ResultsPage` hanya untuk pengacakan generik; `ProfilePage` menampilkan tim member di event | web-dev | `frontend/src/EventManagementPage.jsx`, `frontend/src/ResultsPage.jsx`, `frontend/src/ProfilePage.jsx` | lint + build; uji manual |
| T6 | Review keamanan, validasi, privasi, lock transaksi | reviewer | - | Laporan review |
| T7 | Dokumentasi: FSD, BRD, README, LOG, rencana | dokumentator | `docs/` | - |

## F5a: Risiko

1. **Branch stacked membawa migrasi F4.** `feat/teams-f5a` berisi migrasi `20261214090000_points_attendance`; build Preview Vercel menjalankan `prisma migrate deploy`. Pemilik wajib mengecek env Preview Vercel sebelum push (README risiko no. 14).
2. **Perubahan perilaku `save-teams`.** Sebelumnya status selalu menjadi `completed`; kini `closed`. Klien lain yang mengandalkan `completed`: belum diketahui (UI tidak memanggil endpoint ini). F4 tetap berfungsi karena kehadiran boleh dicatat pada status `closed` atau `completed`.
3. **Privasi.** Respons drawing harus tanpa `noHp`; diuji di T1 dan T3.
4. **Lock.** Simpan tim harus tetap di transaksi dengan lock baris event (`a163ffd`) agar tidak balapan dengan pendaftaran dan konfirmasi kehadiran.

## Pertanyaan terbuka

1. Apakah statistik (gol, assist, MOTM) memberi poin? Ditunda ke perencanaan F5b. Update 2026-12-13: menjadi Q1 di [rencana F5b](2026-12-13-pertandingan-f5b.md), default tidak memberi poin. Update 2026-12-13: diputuskan tidak memberi poin di F5b ([keputusan](../keputusan/2026-12-13-statistik-pertandingan.md)).
2. Persetujuan F5b dan F5c: menunggu pemilik. Update 2026-12-13: F5b disetujui pemilik; F5c masih menunggu.

## Strategi branch

1. `feat/teams-f5a` dibuat dari `feat/points-f4` (stacked), lihat [keputusan](../keputusan/2026-12-13-branch-f5a-stacked.md).
2. PR F5a awalnya ber-base `feat/points-f4`; setelah F4 di-merge ke `main`, base PR diganti ke `main`.
3. Pembaruan dari `feat/points-f4` / `main` dilakukan dengan merge, bukan rebase (tanpa mengubah riwayat git).

## Checklist progres

- [x] T1 `distributeByPot` + cadangan + tanpa `noHp` (api-dev, `aa64523`; perbaikan review `66a34ce`: kapasitas dari formasi)
- [x] T2 validasi `save-teams` + status setelah simpan (api-dev, `aa64523`; perbaikan `66a34ce`: body kosong 400, hapus peserta menghapus penugasan tim, peserta dibaca setelah `lockEvent`)
- [x] T3 tes akses (penguji, `fb19223`: 90 tes termasuk race simpan vs daftar, body jahat, properti; 2 bug ditemukan, diperbaiki `66a34ce`)
- [x] T4 `EventTeamsPage` `/events/:id/tim` (web-dev, `4ed9c76`; perbaikan review `1eb8ee5`)
- [x] T5 sambungkan `EventManagementPage`, `ResultsPage`, `ProfilePage` (web-dev, `4ed9c76`)
- [x] T6 review (reviewer: tidak ada kritis/tinggi; S1-S3, R1-R3 ditangani `1eb8ee5`/`66a34ce`; R4, R6 dibiarkan)
- [x] T7 dokumentasi (dokumentator, 2026-12-13)
- [ ] Uji manual di browser (admin dan member dummy)
- [ ] Keputusan [aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md) dijawab pemilik
- [ ] PR ke `main` (setelah F4 di-merge; pemilik yang merge)

## Checklist deploy F5a (2026-12-13)

1. [ ] F4 (`feat/points-f4`) di-merge ke `main` lebih dulu; F5a stacked, base PR F5a diganti ke `main` setelahnya.
2. [ ] Cek env Preview Vercel: `DATABASE_URL` Preview bukan produksi (branch membawa migrasi F4; build menjalankan `prisma migrate deploy`). Wajib sebelum push.
3. [ ] Query read-only di DB dev (bukan produksi): event `jenis = 'football'` dengan `formasi` null atau tidak dikenal (kini ditolak 400 saat randomize/simpan).
4. [ ] Query read-only di DB dev: `team_assignments` dengan `posisi` di luar GK/DEF/MID/FW (tetap dirender, tetapi tidak bisa disimpan ulang apa adanya).
5. [ ] Query read-only di DB dev: jumlah `team_colors` aktif dibanding `jumlahTim` maksimum event (warna kurang -> nama "Tim n" dan peringatan di UI).
6. [ ] Uji manual dengan akun admin dan member dummy: acak, acak ulang, cadangan, simpan pada draft/open (dialog), "Peserta tanpa tim", hapus peserta setelah simpan, tampilan member read-only / "Tim belum diumumkan", tautan "Lihat tim" di Profil Saya.
7. [ ] Catatan: F5a tanpa migrasi (skema tidak berubah); rollback F5a hanya kode.
