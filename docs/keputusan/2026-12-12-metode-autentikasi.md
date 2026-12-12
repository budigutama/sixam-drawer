# Keputusan: Metode autentikasi (JWT di header Authorization)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-02, FR-03, FR-05, [rencana/2026-12-12-autentikasi-server.md](../rencana/2026-12-12-autentikasi-server.md) |

## Konteks

Sebelum F1, login hanya mengembalikan `{ success, user }` dan frontend menyimpan
`sessionStorage.authenticated = "true"`. Endpoint API tidak punya autentikasi (FSD R-01).

## Pilihan yang dipertimbangkan

1. JWT stateless di header `Authorization: Bearer <token>`.
2. Sesi server + cookie (butuh penyimpanan sesi dan proteksi CSRF).

## Keputusan

1. JWT di header `Authorization`, algoritma HS256, masa berlaku 7 hari.
2. Secret hanya dari env `JWT_SECRET`; tidak ada secret default. Bila kosong, server membalas 500
   ("Server auth is not configured.") alih-alih memakai nilai cadangan.
3. Payload token: `{ sub, username, role }`; peran yang dipakai untuk otorisasi selalu dibaca ulang dari DB.
4. Library: `jsonwebtoken` (runtime) dan `supertest` (tes).
5. Frontend menyimpan token di `sessionStorage` (`authToken`, `authUser`) dan hanya mengirimnya ke `API_URL`.

## Konsekuensi

1. `JWT_SECRET` wajib diisi di setiap lingkungan (lokal, Vercel).
2. Semua user harus login ulang setelah rilis F1.
3. Token tidak bisa dicabut sebelum kedaluwarsa (mis. setelah reset password) tanpa `tokenVersion` + migrasi; ditunda.
   Menonaktifkan user tetap langsung berlaku karena `isActive` dicek di DB setiap request.
