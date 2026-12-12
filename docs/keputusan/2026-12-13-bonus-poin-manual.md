# Keputusan: Bonus poin manual

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima (ditunda, tidak di F4) |
| Pengambil keputusan | pemilik |
| Rujukan | BR-07, [rencana/2026-12-13-kehadiran-poin.md](../rencana/2026-12-13-kehadiran-poin.md) |

## Konteks

Pertanyaan terbuka Q4: apakah admin bisa memberi atau mengurangi poin di luar kehadiran (misalnya bonus MOTM atau penalti).

## Pilihan yang dipertimbangkan

1. Dikerjakan di F4. (ditolak)
2. Ditunda; skema F4 sudah menyiapkannya. (dipilih)

## Keputusan

1. Bonus/penalti poin manual tidak dikerjakan di F4; belum ada endpoint maupun UI.
2. Ledger `point_transactions` sudah mendukung `jenis = 'manual'` agar fitur ini bisa ditambahkan tanpa migrasi struktur besar.

## Konsekuensi

1. Di F4 hanya baris `jenis = 'kehadiran'` yang ditulis.
2. Rekonsiliasi kehadiran hanya menghitung baris `jenis = 'kehadiran'`, sehingga baris `manual` di masa depan tidak terganggu.
3. Fitur manual butuh rencana sendiri.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F4), menjawab Q4 | pemilik (dicatat dokumentator) |
