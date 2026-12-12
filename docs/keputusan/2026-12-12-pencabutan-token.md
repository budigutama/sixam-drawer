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

## Koreksi 2026-12-12 (setelah implementasi F2, commit `9c4ee0f`)

Isi di atas tetap disimpan sebagai riwayat; bagian ini mengoreksinya sesuai kode (`backend/services/authService.js`, `backend/middleware/auth.js`).

1. Nama klaim di JWT adalah **`tv`**, bukan `tokenVersion`. Payload: `{ sub, username, role, tv }`. Kolom DB tetap `User.tokenVersion` (`token_version`).
2. `requireAuth` membalas 401 `"Invalid or expired token."` bila token tidak punya klaim `tv` (bukan bilangan bulat) atau `tv` berbeda dari `tokenVersion` di DB.
3. Akibatnya semua token yang diterbitkan sebelum F2 (tanpa `tv`) ditolak: **semua user, termasuk admin, wajib login ulang sekali setelah F2 dideploy.** Masuk checklist deploy F2 (umumkan ke member).
4. `tokenVersion` tidak pernah dikirim ke klien (`toSessionUser` hanya mengirim `id`, `username`, `role`, `playerId`, `mustChangePassword`).
5. Peristiwa yang menaikkan `tokenVersion` sesuai keputusan no. 3 (ganti password sendiri, reset oleh admin, logout). Reset oleh admin juga menyetel `mustChangePassword = true`.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Keputusan awal | pemilik proyek (dicatat dokumentator) |
| 2026-12-12 | Koreksi: klaim JWT bernama `tv`; token tanpa `tv` atau `tv` berbeda -> 401, semua user wajib login ulang sekali setelah F2 dideploy | dokumentator |
