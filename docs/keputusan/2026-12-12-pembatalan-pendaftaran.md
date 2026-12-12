# Keputusan: Pembatalan pendaftaran event oleh member

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-06, FR-24, FR-41, [rencana/2026-12-12-pendaftaran-event.md](../rencana/2026-12-12-pendaftaran-event.md), [keputusan/2026-12-12-pembukaan-pendaftaran.md](2026-12-12-pembukaan-pendaftaran.md) |

## Konteks

Member yang sudah mendaftar perlu bisa membatalkan. Perlu batas kapan pembatalan masih diterima.

## Pilihan yang dipertimbangkan

1. Member boleh batal selama pendaftaran masih terbuka. (dipilih)
2. Batal paling lambat N jam sebelum event. (ditolak)
3. Batal kapan saja sebelum drawing. (ditolak)

## Keputusan

1. Member membatalkan pendaftaran dirinya sendiri (`DELETE /api/events/:id/registration`) hanya selama pendaftaran terbuka (aturan buka/tutup di keputusan pembukaan pendaftaran).
2. Setelah pendaftaran tertutup, perubahan peserta hanya oleh admin.

## Konsekuensi

1. Aturan satu sumber: "pendaftaran terbuka" dipakai untuk daftar dan batal.
2. Kuota yang dibebaskan saat batal langsung tersedia untuk member lain.
3. Member yang berhalangan setelah pendaftaran ditutup harus menghubungi admin.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Keputusan awal (F3) | pemilik (dicatat dokumentator) |
