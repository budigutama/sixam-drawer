# Keputusan: Hak akses member (hanya baca) dan admin

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-02, BR-03, FR-03, FR-04, [rencana/2026-12-12-autentikasi-server.md](../rencana/2026-12-12-autentikasi-server.md) |

## Konteks

F1 menambahkan otorisasi per peran di server. Fitur member yang menulis data (daftar event, pesan merchandise)
baru ada di fase berikutnya (F3, F6).

## Pilihan yang dipertimbangkan

1. Member hanya membaca; semua perubahan admin.
2. Member langsung diberi sebagian hak tulis (belum ada fitur yang membutuhkannya).

## Keputusan

| Level akses | Siapa | Endpoint |
| --- | --- | --- |
| publik | tanpa token | `POST /api/login`, `GET /api/config/formations`, `GET /api/config/colors`, `GET /api/config/positions` |
| member | semua user aktif yang login (admin juga) | `GET /api/me`, `GET /api/players`, `GET /api/players/:id`, `GET /api/players-stats`, `GET /api/events`, `GET /api/events/:id`, `GET /api/events/:id/participants`, `GET /api/events/:id/teams` |
| admin | role `admin` | semua perubahan data (POST/PUT/DELETE pemain, event, peserta), `POST /api/randomize`, `POST /api/events/:id/randomize`, `POST /api/events/:id/save-teams`, `GET`/`POST /api/config`, semua `/api/users` |

Tambahan: `noHp` pemain disembunyikan dari non-admin (`backend/services/playerPrivacy.js`, `forViewer`).

## Konsekuensi

1. Tidak terautentikasi -> 401; peran kurang -> 403.
2. Setiap route baru wajib diberi middleware akses dan dimasukkan ke tabel `ROUTES` di `backend/tests/accessControl.test.js`.
3. Fase F3 dan F6 perlu memperluas hak member (keputusan baru).

## Tambahan F2 (2026-12-12)

Keputusan pemilik proyek untuk [rencana/2026-12-12-akun-member.md](../rencana/2026-12-12-akun-member.md). Isi di atas tetap berlaku.

1. Member boleh melihat `noHp` MILIKNYA sendiri hanya lewat `GET /api/me/profile`. Endpoint pemain lain (`/api/players`, `/api/players/:id`) tetap menyembunyikan `noHp` dari non-admin, termasuk data pemain milik member itu sendiri.
2. Profil member hanya-baca di F2: member tidak mengubah data pemain sendiri; perubahan tetap oleh admin.
3. Pengecualian tulis untuk member yang ditambahkan F2, hanya atas akunnya sendiri: `POST /api/me/password` (ganti password) dan `POST /api/logout`.
4. Endpoint baru F2 dan levelnya:

| Level akses | Endpoint |
| --- | --- |
| member (diri sendiri) | `GET /api/me/profile`, `POST /api/me/password`, `POST /api/logout` |
| admin | `POST /api/players/:id/account`, `PATCH /api/users/:id` (field `playerId`) |

## Tambahan F3 (2026-12-12)

Keputusan pemilik untuk [rencana/2026-12-12-pendaftaran-event.md](../rencana/2026-12-12-pendaftaran-event.md). Isi di atas tetap berlaku.

1. Hak tulis baru untuk member: daftar dan batal pendaftaran event untuk DIRI SENDIRI.
2. `playerId` diambil dari akun yang login (`User.playerId`), bukan dari body request. Akun tanpa pemain terhubung tidak bisa mendaftar.
3. Mengelola peserta lain (tambah, pindah posisi, hapus) tetap hanya admin, dengan cek kuota (keputusan [posisi dan kuota](2026-12-12-posisi-dan-kuota.md)).
4. Endpoint baru F3 dan levelnya:

| Level akses | Endpoint |
| --- | --- |
| member (diri sendiri) | `POST /api/events/:id/registration`, `DELETE /api/events/:id/registration` |
| member | `GET /api/events/:id/quota`, `GET /api/events?jenis=&status=` |
| admin | `POST`/`PUT /api/events` (field baru), `POST /api/events/:id/participants`, `PUT`/`DELETE /api/events/:eventId/participants/:participantId` (cek kuota dan `eventId`) |

## Tambahan role staf (2026-12-27)

Keputusan pemilik untuk [rencana/2026-12-27-role-eo-keuangan-pengurus.md](../rencana/2026-12-27-role-eo-keuangan-pengurus.md).
Isi di atas tetap berlaku; "admin" pada tabel di atas kini dibaca sebagai "pemilik kapabilitas yang sesuai".

1. Tiga role baru: `eo`, `keuangan`, `pengurus`. Satu akun satu role (P1). Staf tetap member.
2. Akses staf lewat kapabilitas (`backend/services/kapabilitas.js`, tabel 3.3 rencana), dicek di server dari role di DB.
   Role tak dikenal = member.
3. P3: EO melihat status bayar (baca saja); hanya admin dan keuangan yang mengubah.
4. P4: `noHp` pemain lain terlihat oleh admin, EO, keuangan; pengurus tidak. `email` pemain lain hanya admin.
5. P5: keuangan tanpa akses PO; pengurus melihat laporan PO barang aktif tanpa `noHp` dan kolom admin.
6. P7: EO boleh hapus event dan konfirmasi kehadiran. Event yang punya peserta sudah bayar atau baris rekap keuangan tidak
   bisa dihapus oleh siapa pun (409). P8: EO boleh drawing generik (acak dengan konfigurasi di body, tanpa menyimpan),
   tidak melihat pemain Unverified. P9: pengurus melihat keuangan per event (baca saja, tanpa event draft).
7. Tetap khusus admin: kelola user/akun dan role, data pemain, `POST /api/config`, approval daftar mandiri, permintaan
   reset password. Password acak 6 digit hanya untuk akun member; member berpassword sementara tidak bisa dinaikkan ke
   role staf sebelum reset manual.

| Level akses | Endpoint |
| --- | --- |
| kelolaEvent | POST/PUT/DELETE event, peserta, daftar tunggu admin, kehadiran (GET/PUT/confirm), pot, randomize event, save-teams, pertandingan/kejadian, PUT motm, tutup voting, dokumentasi tulis |
| ubahPembayaran | PUT /api/events/:id/participants/:participantId/pembayaran |
| kelolaKeuangan | POST/PUT/DELETE /api/events/:id/keuangan..., posting, batal-posting |
| lihatLaporanKeuangan | GET /api/events/:id/keuangan, /api/keuangan/ringkasan, /api/keuangan/jurnal |
| kelolaMerchandise | POST/PUT/DELETE /api/merchandise..., foto, ubah status/edit pesanan |
| lihatLaporanPO | GET /api/merchandise/:id/pesanan, /api/merchandise/:id/rekap |
| drawingGenerik | GET /api/config, POST /api/randomize |
| admin | POST /api/config, tulis players dan akun, /api/users, approval, permintaan reset |

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Keputusan awal (F1) | pemilik |
| 2026-12-27 | Tambahan role staf: eo, keuangan, pengurus berbasis kapabilitas (P1-P9) | pemilik |
| 2026-12-12 | Tambahan F2: `noHp` milik sendiri via `/api/me/profile`, profil hanya-baca, endpoint member/admin baru | pemilik proyek (dicatat dokumentator) |
| 2026-12-12 | Tambahan F3: member daftar/batal pendaftaran diri sendiri (`playerId` dari akun) | pemilik (dicatat dokumentator) |
