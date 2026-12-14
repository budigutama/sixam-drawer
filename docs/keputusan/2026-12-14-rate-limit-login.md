# Keputusan: Rate limit percobaan login (Q1-Q14)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Status | diterima |
| Pengambil keputusan | pemilik (menyetujui semua default usulan perencana) |
| Rujukan | BR-01; usulan FR-08; FSD R-05; Peta fitur 1.6; [rencana/2026-12-14-rate-limit-login.md](../rencana/2026-12-14-rate-limit-login.md) (aturan A1-A15) |

## Konteks

1. `POST /api/login` belum punya batas percobaan (FSD R-05, ditunda sejak 2026-12-12). Risikonya naik karena setiap member kini punya akun.
2. Aplikasi berjalan serverless di Vercel (banyak instance) dan di Render, jadi penghitung di memori proses tidak dibagi antar instance.
3. Rencana rate limit memuat 14 pertanyaan (Q1-Q14) dengan default. Pemilik menyetujui semua default pada 2026-12-14.
4. Saat branch `feat/rate-limit-login` dibuat dari `origin/main` `c2260bc`, F5b (PR #21) dan link dokumentasi (PR #22) sudah di `main`; Q12 dan Q13 disesuaikan sesi utama.

## Pilihan yang dipertimbangkan

1. Penyimpanan: (a) memori proses, (b) tabel DB `login_attempts`, (c) Upstash/Redis. Dipilih (b): dibagi semua instance, tanpa layanan dan secret baru, volume login kecil.
2. Per pertanyaan lain: default perencana (dipilih) atau alternatif pemilik. Pemilik tidak menulis alternatif.

## Keputusan

| No | Pertanyaan | Keputusan |
| --- | --- | --- |
| Q1 | Penyimpanan penghitung | Tabel DB `login_attempts` (migrasi aditif `20261217090000_login_attempts`) |
| Q2 | Ambang | `ui` (username+IP) 5 gagal / 15 menit, kunci 15 menit; `ip` 20 / 15 menit, kunci 15 menit; `u` (username) 30 / 60 menit, kunci 30 menit |
| Q3 | Kunci per username lintas IP | Ya; risiko DoS kunci akun diterima (sesi aktif tidak terdampak, reset password membuka kunci) |
| Q4 | Kunci bertingkat (durasi makin lama) | Tidak di fase ini |
| Q5 | Bila penyimpanan limiter gagal | Fail-open: login tetap diproses tanpa limit, galat dicatat di log tanpa username/IP |
| Q6 | Buka kunci oleh admin | Otomatis saat admin me-reset password user; tanpa endpoint baru |
| Q7 | Pesan 429 | Generik (sama untuk semua sebab dan username) + perkiraan menit dari `retryAfter` |
| Q8 | Privasi | Hanya HMAC username/IP di DB dan log; retensi sekitar 24 jam + durasi kunci; log minimal |
| Q9 | Kunci HMAC | Turunan `JWT_SECRET` (tanpa env baru; rotasi `JWT_SECRET` mereset penghitung) |
| Q10 | IP di Render | Terima risiko pemalsuan `X-Forwarded-For` sementara; verifikasi menyusul |
| Q11 | Limit `POST /api/me/password` | Tidak di fase ini |
| Q12 | DB uji migrasi | Neon `dev` (disesuaikan: branch sudah memuat semua migrasi sebelumnya) |
| Q13 | Merge sebelum F5b/dokumentasi | Tidak relevan lagi: keduanya sudah di `main` |
| Q14 | Ubah CLAUDE.md setelah selesai | Ya, setelah merge (Peta fitur 1.6 dan catatan auth). Catatan dokumentator: aturan agen dokumentator melarang mengubah CLAUDE.md sendiri, jadi perubahan ini dilakukan sesi utama/manusia dengan izin pemilik; dokumentator menyiapkan usulan teksnya |

## Konsekuensi

1. Kontrak lama login dipertahankan: gagal biasa tetap 200 `{ success: false }`; yang baru hanya 429 `{ success: false, error: "Too many login attempts. Please try again later.", retryAfter }` + header `Retry-After` (CORS `exposedHeaders`).
2. Saat terkunci, server membalas 429 tanpa mencari user dan tanpa bcrypt, termasuk bila password benar.
3. Satu tabel baru tanpa relasi dan tanpa ALTER tabel lama; rollback cukup revert kode, tabel tidak di-drop.
4. Bila kode ter-deploy sebelum migrasi, limiter fail-open (login tetap jalan tanpa limit); syarat merge membuktikan 429 di Production dengan akun dummy.
5. Pengguna di balik NAT bersama berbagi kunci `ip` (20 gagal / 15 menit).
6. Tidak ada route baru, jadi tabel `ROUTES` di `accessControl.test.js` tidak berubah.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-14 | Keputusan dicatat dari persetujuan pemilik (semua default Q1-Q14) | dokumentator |
