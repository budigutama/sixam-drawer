# Keputusan: Pencabutan token dengan `tokenVersion`

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik proyek |
| Rujukan | BR-01, BR-05, FR-05, FR-14, FR-15, FSD R-04, [rencana/2026-12-12-akun-member.md](../rencana/2026-12-12-akun-member.md), [keputusan/2026-12-12-metode-autentikasi.md](2026-12-12-metode-autentikasi.md) |

## Konteks

Di F1, JWT stateless berlaku 7 hari dan tidak bisa dicabut setelah reset password atau logout (FSD R-04).
Dengan bertambahnya akun member di F2, pencabutan sesi dibutuhkan.

## Pilihan yang dipertimbangkan

1. `tokenVersion` di tabel `users` dan di payload JWT; dicek di `requireAuth` (sudah membaca user dari DB setiap request).
2. Daftar hitam token (denylist) di DB.
3. Masa berlaku token diperpendek tanpa pencabutan.

## Keputusan

1. Kolom `User.tokenVersion` (`Int`, default `0`) dan klaim `tokenVersion` di JWT (memperluas payload `{ sub, username, role }` dari keputusan metode autentikasi).
2. Token ditolak (401) bila `tokenVersion` di token berbeda dari DB.
3. Peristiwa yang menaikkan `tokenVersion`:
   1. Ganti password oleh user sendiri (`POST /api/me/password`); respons berisi token baru.
   2. Reset password oleh admin (`POST /api/users/:id/reset-password`).
   3. Logout (`POST /api/logout`): memutus sesi di semua perangkat, bukan hanya perangkat saat ini.

## Konsekuensi

1. Risiko FSD R-04 selesai setelah F2 di-merge dan dideploy; sampai itu tetap terbuka di produksi.
2. Butuh migrasi skema (`20261212120000_link_user_player`).
3. Logout di satu perangkat mengeluarkan user dari semua perangkat (diterima sebagai perilaku).
4. Tidak ada penyimpanan sesi tambahan; biaya cek tetap satu baca user per request.
