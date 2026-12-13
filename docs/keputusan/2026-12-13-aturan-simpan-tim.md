# Keputusan: Aturan simpan hasil drawing tim (F5a)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diusulkan (default diambil Claude saat implementasi; menunggu pemilik). **Update 2026-12-13: diterima** oleh pemilik (K1 rencana F5b), default no. 1-4 berlaku |
| Pengambil keputusan | pemilik (belum memutuskan). Update 2026-12-13: pemilik |
| Rujukan | BR-12, BR-16; FR-25, FR-26, FR-61; [rencana/2026-12-13-drawing-jadwal-statistik.md](../rencana/2026-12-13-drawing-jadwal-statistik.md) (F5a, T2, T4, T6); commit `aa64523`, `1eb8ee5`, `66a34ce` |

## Konteks

1. Rencana F5a menetapkan validasi ketat `save-teams` dan status `draft`/`open` -> `closed` ([status setelah simpan tim](2026-12-13-status-setelah-simpan-tim.md)), tetapi tidak merinci empat hal di bawah.
2. Reviewer F5a (S1) mencatat simpan tim pada event `draft` membuat event terlihat member tanpa konfirmasi; penguji menemukan peserta yang dihapus setelah simpan tetap ada di tim.
3. api-dev dan web-dev mengambil default di bawah agar F5a bisa diselesaikan.

## Keputusan yang diusulkan

| No | Topik | Default yang berjalan di kode | Alternatif bila pemilik menolak |
| --- | --- | --- | --- |
| 1 | Simpan tim pada event `draft` | Boleh; UI menampilkan dialog peringatan: pendaftaran ditutup dan event `draft` menjadi terlihat member (status -> `closed`). Dialog juga untuk `open` (`1eb8ee5`) | Tolak simpan pada `draft` (409), admin wajib membuka event dulu |
| 2 | Body tanpa pemain | Ditolak 400 `"At least one player must be assigned to a team."`; `teams: []` ditolak 400 `"At least one team is required."` | Izinkan untuk "mengosongkan" hasil drawing |
| 3 | Posisi pemain di body | Bebas dari GK/DEF/MID/FW; admin boleh memindah posisi pemain di tim (tidak harus sama dengan `posisiUntukEvent`), tidak dicek terhadap kapasitas formasi | Wajib sama dengan `posisiUntukEvent` / dibatasi kapasitas formasi |
| 4 | Hapus peserta setelah tim disimpan | Hapus peserta oleh admin dan `cancelSelf` menghapus penugasan tim (`team_assignments`) pemain itu di transaksi yang sama; peserta dibaca setelah `lockEvent` (`66a34ce`) | Tolak hapus peserta yang sudah punya tim (409) |

## Konsekuensi

1. Default no. 1: event `draft` yang disimpan timnya langsung terlihat member; status tidak bisa dikembalikan ke `draft` lewat simpan.
2. Default no. 3: tim tersimpan bisa memuat lebih banyak pemain di satu posisi daripada formasi.
3. Default no. 4: setelah peserta dihapus, tim tersimpan bisa kurang satu pemain; admin perlu acak/simpan ulang bila ingin seimbang. `cancelSelf` biasanya tetap ditolak setelah tim disimpan (pendaftaran tertutup), jadi penghapusan di jalur itu hanya pengaman.
4. Bila pemilik memilih alternatif, perubahan kode + tes diperlukan (api-dev, web-dev).

## Catatan penerimaan (2026-12-13)

1. Pemilik menerima default no. 1-4 saat menyetujui [rencana F5b](../rencana/2026-12-13-pertandingan-f5b.md) (konfirmasi K1).
2. Pembatasan dari F5b (A14, A15): bila event sudah punya pertandingan, hapus peserta oleh admin (no. 4) dan simpan ulang tim membalas 409. Default no. 4 hanya berlaku selama event belum punya pertandingan.
3. Alternatif di tabel di atas tidak dipakai.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Dicatat sebagai diusulkan (default Claude dari implementasi F5a), menunggu pemilik | dokumentator |
| 2026-12-13 | Status menjadi diterima (K1 rencana F5b); catatan pembatasan A14/A15 ditambah | pemilik (dicatat dokumentator) |
