# Keputusan: Status event setelah hasil drawing disimpan

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-12, BR-16; FR-26; [rencana/2026-12-13-drawing-jadwal-statistik.md](../rencana/2026-12-13-drawing-jadwal-statistik.md) (F5a, T2) |

## Konteks

1. `saveTeamAssignments` selalu mengubah status event menjadi `completed` saat hasil drawing disimpan.
2. Drawing dilakukan sebelum event berlangsung, jadi `completed` terlalu dini: event belum dimainkan, kehadiran belum dikonfirmasi.
3. F4 tidak memakai `completed` sebagai pemicu poin (pemicu = `kehadiranDikonfirmasiPada`); kehadiran boleh dicatat pada status `closed` atau `completed`.

## Pilihan yang dipertimbangkan

1. Tetap `completed` (perilaku lama). (ditolak: status tidak mencerminkan keadaan event)
2. `draft`/`open` -> `closed`; `closed`/`completed` dibiarkan; admin menandai `completed` sendiri. (dipilih)
3. Status tidak diubah sama sekali. (ditolak: pendaftaran bisa tetap `open` setelah tim disimpan)

## Keputusan

1. Simpan hasil drawing mengubah status `draft` atau `open` menjadi `closed`.
2. Status `closed` atau `completed` tidak diubah.
3. Admin menandai `completed` sendiri setelah event selesai.

## Konsekuensi

1. Perubahan perilaku dari "selalu `completed`"; event lama yang sudah `completed` tidak terdampak.
2. Sejalan dengan [2026-12-12-pembukaan-pendaftaran.md](2026-12-12-pembukaan-pendaftaran.md) (pendaftaran tertutup otomatis setelah hasil drawing tersimpan).
3. Komentar di `pointService.js` dan FSD 5.1 yang menyebut "`save-teams` sudah men-set `completed`" perlu diperbarui setelah T2.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F5a) | pemilik (dicatat dokumentator) |
