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
