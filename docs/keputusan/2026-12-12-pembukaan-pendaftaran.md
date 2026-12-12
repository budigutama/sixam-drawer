# Keputusan: Pembukaan dan penutupan pendaftaran event

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-06, BR-17, FR-24, FR-41, [rencana/2026-12-12-pendaftaran-event.md](../rencana/2026-12-12-pendaftaran-event.md) |

## Konteks

F3 memungkinkan member mendaftar event sendiri. Perlu aturan kapan pendaftaran terbuka dan tertutup.
Status event diperluas menjadi `draft` -> `open` -> `closed` -> `completed`.

## Pilihan yang dipertimbangkan

1. Admin membuka/menutup lewat status event, ditambah penutupan otomatis. (dipilih)
2. Pendaftaran terbuka otomatis saat event dibuat. (ditolak: admin perlu waktu menyiapkan event di `draft`)
3. Hanya jendela tanggal (buka/tutup murni dari tanggal). (ditolak: admin tidak bisa menutup lebih awal atau menunda)

## Keputusan

1. Admin membuka pendaftaran dengan mengubah status ke `open` dan menutupnya dengan status `closed`.
2. Pendaftaran dianggap tertutup otomatis bila salah satu terjadi:
   1. `batasDaftar` sudah lewat;
   2. `tglEvent` sudah lewat;
   3. hasil drawing sudah tersimpan.
3. Event lama berstatus `draft` tetap `draft` setelah migrasi (= tertutup).

## Konsekuensi

1. Daftar/batal oleh member hanya diterima saat status `open` dan belum ada kondisi tutup otomatis.
2. Zona waktu `batasDaftar` harus ditangani konsisten (risiko di rencana F3).
3. Cara penutupan otomatis diterapkan (cek saat request atau mengubah status di DB): belum diketahui, ditetapkan api-dev.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Keputusan awal (F3) | pemilik (dicatat dokumentator) |
