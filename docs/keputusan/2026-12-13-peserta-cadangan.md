# Keputusan: Peserta cadangan saat drawing tim per event

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-10, BR-12; FR-22, FR-61; [rencana/2026-12-13-drawing-jadwal-statistik.md](../rencana/2026-12-13-drawing-jadwal-statistik.md) (F5a, T1, T4) |

## Konteks

1. `distributeByPot` membuang pemain bila tim tujuannya penuh untuk posisi itu, walaupun tim lain masih ada tempat; pemain hilang tanpa pemberitahuan (FSD 3.7 no. 7).
2. Event lama (sebelum F3) bisa punya peserta melebihi kuota, dan peserta bisa tanpa posisi valid (`posisiUntukEvent` nullable sejak F3).

## Pilihan yang dipertimbangkan

1. Buang diam-diam (perilaku lama). (ditolak)
2. Tolak drawing bila peserta melebihi kapasitas. (ditolak: admin tidak bisa mengacak sama sekali)
3. Peserta yang tidak muat menjadi cadangan dan ditampilkan. (dipilih)

## Keputusan

1. Pemain ditempatkan ke tim lain yang masih ada tempat sebelum dianggap tidak muat.
2. Peserta yang melebihi kapasitas formasi x jumlah tim, atau tanpa posisi valid, menjadi **cadangan**.
3. Cadangan ditampilkan di pratinjau drawing (`{ teams, cadangan }`), tidak disimpan ke tim (`TeamAssignment`).
4. Admin bisa mengubah formasi atau jumlah tim lalu mengacak ulang agar cadangan masuk tim.

## Konsekuensi

1. Tidak ada lagi pemain yang hilang diam-diam saat drawing.
2. Status cadangan tidak tersimpan; setelah simpan, cadangan hanya terlihat sebagai peserta tanpa tim.
3. Cadangan tetap peserta event; kehadiran dan poin F4 tidak terpengaruh.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F5a) | pemilik (dicatat dokumentator) |
