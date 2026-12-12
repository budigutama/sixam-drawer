# Keputusan: Waktu pemberian poin kehadiran

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-07, BR-18, FR-51, FR-52, [rencana/2026-12-13-kehadiran-poin.md](../rencana/2026-12-13-kehadiran-poin.md) |

## Konteks

Pertanyaan terbuka Q1: kapan poin event diberikan ke member, saat mendaftar atau setelah hadir.
Status `completed` sudah dipakai `save-teams` (hasil drawing tersimpan), sehingga tidak bisa dijadikan tanda event selesai dan kehadiran final.

## Pilihan yang dipertimbangkan

1. Poin diberikan saat member mendaftar. (ditolak: member yang tidak hadir tetap dapat poin)
2. Poin diberikan saat status event menjadi `completed`. (ditolak: `completed` dipicu penyimpanan hasil drawing, bukan kehadiran)
3. Poin diberikan setelah admin mengonfirmasi kehadiran. (dipilih)

## Keputusan

1. Admin menandai kehadiran peserta, lalu mengonfirmasi kehadiran event (`POST /api/events/:id/attendance/confirm`).
2. Konfirmasi mengisi `kehadiranDikonfirmasiPada` / `kehadiranDikonfirmasiOleh`; inilah pemicu poin.
3. Poin = `Event.nilaiPoin` untuk peserta `hadir`, dicatat di ledger `point_transactions` (jenis `kehadiran`).
4. Konfirmasi ulang, koreksi kehadiran, dan perubahan `nilaiPoin` direkonsiliasi sebagai selisih dalam transaksi dengan lock baris event.

## Konsekuensi

1. Pendaftaran tidak pernah menghasilkan poin.
2. Poin bisa dikoreksi setelah konfirmasi (baris negatif/selisih), riwayat ledger tetap utuh.
3. Event dan peserta yang sudah punya poin atau konfirmasi tidak bisa dihapus (409).

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F4), menjawab Q1 | pemilik (dicatat dokumentator) |
