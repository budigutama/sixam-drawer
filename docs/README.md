# Dokumentasi Team Drawer (Six A.M. Fun Football)

Terakhir diperbarui: 2026-12-12

## Indeks

| Dokumen | Isi |
| --- | --- |
| [BRD.md](BRD.md) | Kebutuhan bisnis (BR-01 s.d. BR-23), ruang lingkup, asumsi, batasan |
| [FSD.md](FSD.md) | Kebutuhan fungsional per modul (FR-xx), endpoint, model data, halaman, risiko |
| [rencana/](rencana/README.md) | Satu file per rencana fitur (`YYYY-MM-DD-<slug-fitur>.md`) |
| [progres/LOG.md](progres/LOG.md) | Log kronologis pekerjaan agen (terbaru di atas) |
| [keputusan/](keputusan/README.md) | Catatan keputusan penting / ADR singkat (`YYYY-MM-DD-<slug>.md`) |

## Ringkasan status fitur

| No | Modul / fitur | Status | BR | Catatan |
| --- | --- | --- | --- | --- |
| 1 | User & login | [ada] (branch `feat/auth-f1`, belum di-merge ke `main`) | BR-01 s.d. BR-03 | JWT + cek peran di server, `/api/me`, halaman Kelola User (`/users`). Sisa: logout tidak mencabut token (FR-05 [sebagian]) |
| 2 | Member | [sebagian] | BR-04 s.d. BR-08 | CRUD pemain ada (admin); member hanya baca tanpa `noHp`; akun member (F2) direncanakan dan disetujui 2026-12-12, belum dikerjakan; poin dan leaderboard belum ada (F4) |
| 3.1 | Event fun football | [sebagian] | BR-09 s.d. BR-16 | CRUD event, peserta (oleh admin), drawing per event ada; poin, jadwal, statistik, dokumentasi belum; hasil drawing belum disimpan dari UI |
| 3.2 | Event non-football | [rencana] | BR-15, BR-17 | |
| 3.3 | Kehadiran dan poin otomatis | [rencana] | BR-07, BR-18 | |
| 4 | Pengacakan tim generik | [ada] | BR-19 | Berbasis config (`/` dan `/results`) |
| 5 | Pre-order merchandise | [rencana] | BR-20 s.d. BR-23 | |

## Risiko utama

1. ~~Endpoint API belum punya autentikasi server-side (FSD R-01).~~ Teratasi 2026-12-12 di branch `feat/auth-f1`;
   di produksi baru berlaku setelah PR di-merge dan checklist deploy dijalankan.
2. CORS masih `origin: true` (FSD R-02), menunggu keputusan domain.
3. Token tidak dicabut saat reset password (FSD R-04) dan belum ada rate limit login (FSD R-05); keduanya ditunda.
   Update 2026-12-12: R-04 direncanakan selesai lewat `tokenVersion` di F2; R-05 tetap ditunda dan risikonya naik dengan bertambahnya akun member.
4. Checklist deploy F1 (FSD R-06), wajib saat rilis:
   1. Isi env `JWT_SECRET` di Vercel (tanpa itu login dan semua endpoint terproteksi membalas 500).
   2. Reset password atau nonaktifkan akun yang mungkin memakai password lama yang pernah tercatat di repo.
   3. Simpan halaman Configuration sekali agar field `users` lama terhapus dari baris config di DB.
   4. Semua user harus login ulang.

## Rencana aktif

| Rencana | Status persetujuan | Progres |
| --- | --- | --- |
| [rencana/2026-12-12-autentikasi-server.md](rencana/2026-12-12-autentikasi-server.md) (F1) | disetujui 2026-12-12 | T1-T6 selesai; 395 tes lulus; PR ke `main` belum dibuat (menunggu pemilik); checklist deploy belum dijalankan |
| [rencana/2026-12-12-akun-member.md](rencana/2026-12-12-akun-member.md) (F2) | disetujui 2026-12-12 | T1-T7 belum dimulai; branch `feat/member-f2` (di atas `feat/auth-f1`); migrasi `20261212120000_link_user_player` wajib diuji pemilik di Neon dev + snapshot produksi sebelum merge |

Fase berikutnya (belum direncanakan rinci): F3 pendaftaran event + kuota,
F4 kehadiran dan poin + leaderboard, F5 pertandingan, statistik, dokumentasi, riwayat, F6 pre-order merchandise.

## Keputusan terbaru

1. [keputusan/2026-12-12-metode-autentikasi.md](keputusan/2026-12-12-metode-autentikasi.md): JWT HS256 7 hari, `JWT_SECRET` tanpa default.
2. [keputusan/2026-12-12-pemetaan-peran.md](keputusan/2026-12-12-pemetaan-peran.md): role DB `user` = member.
3. [keputusan/2026-12-12-hak-akses-member.md](keputusan/2026-12-12-hak-akses-member.md): member hanya baca, perubahan oleh admin; tambahan F2: `noHp` milik sendiri hanya via `/api/me/profile`.
4. [keputusan/2026-12-12-pembuatan-akun-member.md](keputusan/2026-12-12-pembuatan-akun-member.md): admin membuat akun per pemain, wajib ganti password saat login pertama.
5. [keputusan/2026-12-12-pencabutan-token.md](keputusan/2026-12-12-pencabutan-token.md): `tokenVersion`; ganti/reset password dan logout mencabut sesi.
6. [keputusan/2026-12-12-nonaktif-pemain-dan-akun.md](keputusan/2026-12-12-nonaktif-pemain-dan-akun.md): nonaktif pemain ikut menonaktifkan akun.
