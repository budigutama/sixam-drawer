# Keputusan: Poin untuk event lama

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-07, BR-18, FR-52, [rencana/2026-12-13-kehadiran-poin.md](../rencana/2026-12-13-kehadiran-poin.md) |

## Konteks

Pertanyaan terbuka Q3: event yang sudah terjadi sebelum F4 memiliki `nilaiPoin = 0` (hasil migrasi F3) dan belum punya data kehadiran.

## Pilihan yang dipertimbangkan

1. Poin retroaktif otomatis untuk semua peserta event lama lewat skrip massal. (ditolak)
2. Tidak ada poin retroaktif otomatis; admin mengisi per event bila perlu. (dipilih)

## Keputusan

1. Tidak ada poin retroaktif otomatis dan tidak ada skrip massal.
2. Admin boleh mengisi `nilaiPoin` event lama, menandai kehadiran, lalu mengonfirmasi kehadiran per event; poin diberikan lewat alur F4 biasa.

## Konsekuensi

1. Migrasi F4 tidak menulis baris ledger apa pun.
2. Leaderboard awal hanya berisi poin dari event yang dikonfirmasi admin.
3. Pengisian event lama menjadi pekerjaan manual admin.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F4), menjawab Q3 | pemilik (dicatat dokumentator) |
