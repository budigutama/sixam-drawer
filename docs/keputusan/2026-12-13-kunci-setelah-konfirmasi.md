# Keputusan: Data event yang dikunci setelah kehadiran dikonfirmasi

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diusulkan (diterapkan di kode sebagai default aman; menunggu konfirmasi pemilik). **Update 2026-12-13: diterima** oleh pemilik (K2 rencana F5b); no. 7 dibatasi A15 |
| Pengambil keputusan | Claude (agen utama / api-dev / web-dev) atas temuan penguji dan reviewer F4; belum dikonfirmasi pemilik. Update 2026-12-13: dikonfirmasi pemilik |
| Rujukan | BR-07, BR-18; FR-51, FR-52, FR-53; [rencana/2026-12-13-kehadiran-poin.md](../rencana/2026-12-13-kehadiran-poin.md); commit `1de4ca6`, `85f2202`, `7dd3306`, `168668f` |

## Konteks

1. Poin diberikan saat admin mengonfirmasi kehadiran (`Event.kehadiranDikonfirmasiPada`, lihat [2026-12-13-waktu-pemberian-poin.md](2026-12-13-waktu-pemberian-poin.md)).
2. Total poin = `SUM(poin)` ledger `point_transactions`; leaderboard per tahun memakai tahun WIB dari `tglEvent`.
3. Penguji (`751a6d2`) menemukan `tglEvent` masih bisa diubah setelah konfirmasi, sehingga poin bisa pindah periode leaderboard. Reviewer menemukan S2 (peserta yang ditambah setelah konfirmasi tidak bisa dihapus), R3 (klik ganda tombol konfirmasi), R4 (konfirmasi event tanpa peserta), R5 (drawing ulang setelah konfirmasi).
4. Pemilik belum memutuskan aturan ini; Claude memilih default yang paling aman agar riwayat poin tidak berubah diam-diam.

## Pilihan yang dipertimbangkan

1. Kunci seluruh event setelah konfirmasi (tidak bisa diubah sama sekali).
2. Kunci hanya data yang memengaruhi poin atau periode, sisanya tetap bisa diubah (dipilih).
3. Tanpa kunci; admin bebas mengubah, poin direkonsiliasi otomatis.

## Keputusan

| No | Aturan | Perilaku | Commit |
| --- | --- | --- | --- |
| 1 | `tglEvent` dikunci | `PUT /api/events/:id` dengan tanggal berbeda -> 409; tanggal sama diizinkan. Input tanggal di form dikunci | `85f2202`, `7dd3306` |
| 2 | Status dikunci | Setelah konfirmasi status hanya `closed` / `completed`; ke `draft` / `open` -> 409 | `1de4ca6` |
| 3 | `nilaiPoin` boleh diubah | Perubahan menulis baris selisih di ledger (rekonsiliasi dalam transaksi yang sama). UI menampilkan hint dan dialog konfirmasi saat `nilaiPoin` berubah (S1) | `1de4ca6`, `7dd3306` |
| 4 | Konfirmasi tidak bisa dibatalkan | Tidak ada endpoint pembatalan; konfirmasi ulang idempoten (selisih 0 = tidak menulis baris). Tombol disabled saat menyimpan (R3) | `1de4ca6`, `7dd3306` |
| 5 | Konfirmasi tanpa peserta ditolak | `POST /api/events/:id/attendance/confirm` -> 409 bila event tanpa peserta (R4) | `168668f` |
| 6 | Hapus peserta setelah konfirmasi terbatas | Admin boleh menghapus peserta hanya bila `hadir !== true` dan tidak ada baris ledger untuk peserta itu di event tersebut (S2). Member batal daftar (`DELETE /registration`) dan hapus event tetap 409 | `168668f` |
| 7 | Drawing ulang dibiarkan | Acak / simpan tim tetap bisa setelah konfirmasi; poin tidak terpengaruh (R5) | tidak ada perubahan |

## Konsekuensi

1. Riwayat poin dan periode leaderboard stabil setelah konfirmasi; koreksi tetap mungkin lewat ubah kehadiran (baris negatif) dan ubah `nilaiPoin` (baris selisih).
2. Event yang salah tanggal setelah konfirmasi tidak bisa diperbaiki dari aplikasi; perlu keputusan pemilik bila kasus ini terjadi.
3. Event yang sudah dikonfirmasi tidak bisa dihapus; smoke test sebaiknya di DB dev, bukan produksi.
4. Pertanyaan untuk pemilik: setujui atau koreksi aturan no. 1-7 (terutama no. 1 kunci `tglEvent`, no. 6 hapus peserta, no. 7 drawing ulang). Bila dikoreksi, buat file keputusan baru dan tandai file ini "digantikan oleh".

## Catatan penerimaan (2026-12-13)

1. Pemilik mengonfirmasi aturan no. 1-7 saat menyetujui [rencana F5b](../rencana/2026-12-13-pertandingan-f5b.md) (konfirmasi K2).
2. No. 7 (drawing ulang dibiarkan) berlaku dengan pembatasan A15: `POST /api/events/:id/save-teams` membalas 409 bila event sudah punya pertandingan, baik sebelum maupun sesudah konfirmasi kehadiran. Acak (pratinjau) tanpa simpan tidak dibatasi. Pembatasan ini baru berlaku setelah F5b T2 selesai.
3. No. 6 (hapus peserta setelah konfirmasi) juga dibatasi A14: 409 bila event punya pertandingan.
4. Pertanyaan di Konsekuensi no. 4 terjawab; file ini tidak digantikan.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Dicatat sebagai diusulkan (default aman F4) | dokumentator |
| 2026-12-13 | Status menjadi diterima (K2 rencana F5b); catatan pembatasan A14/A15 ditambah | pemilik (dicatat dokumentator) |
