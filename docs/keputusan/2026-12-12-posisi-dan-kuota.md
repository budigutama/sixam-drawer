# Keputusan: Pilihan posisi dan kuota peserta

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-10, BR-11, BR-17, FR-22, FR-23, FR-24, FR-41, [rencana/2026-12-12-pendaftaran-event.md](../rencana/2026-12-12-pendaftaran-event.md) |

## Konteks

Kuota per posisi event fun football = formasi x `jumlahTim` (GK selalu 1 per tim). Event non-football punya
`kuota` opsional (`null` = tanpa batas). Perlu aturan siapa memilih posisi dan apakah admin boleh melebihi kuota.

## Pilihan yang dipertimbangkan

1. Member bebas memilih posisi yang masih ada kuotanya; admin bisa memindahkan dengan cek kuota; admin tidak boleh melebihi kuota. (dipilih)
2. Admin boleh melebihi kuota (override). (ditolak: randomizer membuang pemain yang melebihi kapasitas)

## Keputusan

1. Member memilih posisi apa pun yang kuotanya masih tersedia (tidak terbatas pada `posisiDefault`).
2. Admin bisa menambah peserta dan memindahkan posisi peserta, dengan cek kuota yang sama seperti member.
3. Admin TIDAK boleh melebihi kuota. Untuk menambah tempat, admin harus menaikkan `jumlahTim` (football) atau `kuota` (non-football) terlebih dulu.
4. Cek kuota dijalankan di dalam transaksi dengan kunci per event (`SELECT ... FOR UPDATE`) agar pendaftaran bersamaan tidak melebihi kuota.

## Konsekuensi

1. Satu fungsi `hitungKuota` dipakai jalur member dan admin.
2. Pendaftaran ke posisi/event penuh ditolak (kode status: belum diketahui, ditetapkan api-dev); daftar ganda -> 409 (P2002).
3. Event lama yang pesertanya sudah melebihi kuota tidak diubah oleh migrasi; penambahan peserta baru akan ditolak sampai kuota dinaikkan.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Keputusan awal (F3) | pemilik (dicatat dokumentator) |
