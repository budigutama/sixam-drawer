# Rencana: leaderboard per kategori (poin, gol, assist, MOTM, kartu kuning, kartu merah)

Tanggal: 2026-12-21. Status: **disetujui** (2026-12-21, default P1-P3). Tidak ada perubahan database. Datanya sudah ada di
`point_transactions`, `kejadian_pertandingan`, dan `motm_event`.

## Kebutuhan

Halaman Leaderboard (`/leaderboard`) bisa menampilkan peringkat berdasarkan:

1. **Poin** (yang sudah ada sekarang).
2. **Gol terbanyak**.
3. **Assist terbanyak**.
4. **MOTM terbanyak**.
5. **Kartu kuning terbanyak**.
6. **Kartu merah terbanyak**.

## Desain

### API

Endpoint baru `GET /api/leaderboard/statistik?kategori=gol|assist|motm|kartu_kuning|kartu_merah&periode=semua|tahun&tahun=YYYY`:

- Bisa diakses member dan admin, sama seperti `/api/points/leaderboard`. Masuk tabel `ROUTES`.
- Parameter `periode` dan `tahun` sama persis dengan leaderboard poin (`parseLeaderboardQuery`). Tahun dihitung dari `tglEvent` dalam WIB.
- `kategori` tidak valid menghasilkan 400.
- Respons: `{ data: { kategori, periode, tahun, peringkat: [{ rank, playerId, nama, jumlah, jumlahEvent }] } }`.
  - `jumlahEvent` = berapa event tempat pemain itu mencatat kategori tersebut. Kolom ini bersifat informatif.
  - Hanya pemain dengan `jumlah > 0`.
  - Urutan: `jumlah` terbesar dulu, lalu nama, lalu id.
  - Peringkat bersama bila `jumlah` sama (1, 1, 3).
- Leaderboard poin tetap memakai endpoint lama, tanpa perubahan.

### Cara hitung (service baru `services/leaderboardStatistikService.js`)

| Kategori | Sumber |
| --- | --- |
| Gol | `kejadian_pertandingan` `jenis = 'gol'`, `bunuh_diri = false`, `player_id` terisi. Gol bunuh diri tidak dihitung (P1). |
| Assist | `kejadian_pertandingan` `jenis = 'gol'`, `assist_player_id` terisi (dihitung per `assist_player_id`). |
| MOTM | `motm_event` (satu per event). |
| Kartu kuning | `kejadian_pertandingan` `jenis = 'kartu_kuning'`, `player_id` terisi. |
| Kartu merah | `kejadian_pertandingan` `jenis = 'kartu_merah'`, `player_id` terisi. |

Aturan event yang dihitung: hanya event **bukan `draft`**, sama dengan yang boleh dilihat member (P2). Statistik dihitung
dari semua pertandingan yang tercatat, tidak peduli status pertandingannya.

Visibilitas pemain sama dengan leaderboard poin:

- hanya pemain aktif;
- untuk member, pemain dari akun daftar mandiri yang belum diverifikasi disembunyikan (`FILTER_PEMAIN_TERVERIFIKASI`);
- tanpa `noHp` dan email.

Hitungan memakai `groupBy` Prisma, bukan memuat semua baris.

### UI `/leaderboard`

- Tab kategori di atas: **Poin · Gol · Assist · MOTM · Kartu Kuning · Kartu Merah**.
  - Di HP, tab bisa digeser horizontal.
  - Pilihan tersimpan di URL (`?kategori=gol`) supaya bisa dibagikan.
- Filter periode (Semua waktu atau per tahun) dipakai bersama oleh semua tab.
- Judul halaman berubah ke "Leaderboard".
- Tabel: Rank, Nama, Jumlah (mis. "Gol"), dan Jumlah Event (disembunyikan di layar sempit).
  - Baris "Anda" disorot.
  - Tampil teks "Peringkat Anda: #3 dengan 7 gol", seperti tab Poin.
- Tab Poin tetap sama seperti sekarang.
- Ikon atau warna kecil di judul tab (bola, sepatu, bintang, kartu kuning, kartu merah) memakai token CSS, tanpa hex.
- Kartu "Top 5" di Beranda tetap poin; tidak diubah (P3).

## Pertanyaan (default dipakai bila disetujui tanpa catatan)

- **P1** Gol bunuh diri: default **tidak dihitung** sebagai gol pemain mana pun.
- **P2** Event yang dihitung: default **semua event bukan draft**. Alternatif: hanya event `completed`.
- **P3** Beranda: default **tidak diubah** (tetap Top 5 poin). Alternatif: tambah "Top skor" di Beranda.

## Tugas

- [x] T1 api-dev: service + route + tes (hitungan per kategori, gol bunuh diri, draft dikecualikan, filter tahun,
      pemain nonaktif/unverified, peringkat bersama, akses member, 400 kategori salah, `ROUTES`).
- [x] T2 web-dev: tab kategori di `LeaderboardPage.jsx`, fungsi di `api.js`, modul murni + tes statis, lint, build,
      salin ke `backend/public`.
- [x] T3 reviewer, lalu `npm test` penuh.
