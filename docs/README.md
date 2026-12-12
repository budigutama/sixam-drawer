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
| 1 | User & login | [ada] (branch `feat/auth-f1`; F2 di `feat/member-f2`; belum di-merge ke `main`) | BR-01 s.d. BR-03 | JWT + cek peran di server, `/api/me`, Kelola User (`/users`). F2: pencabutan token (`tv`), logout di server, ganti password, wajib ganti password (`/change-password`). Sisa: rate limit login (R-05) |
| 2 | Member | [sebagian] | BR-04 s.d. BR-08 | BR-04, BR-05 [ada] di branch `feat/member-f2`: akun member per pemain, profil `/profile` (`noHp` sendiri + riwayat event), nonaktif pemain ikut menonaktifkan akun. Belum: pendaftaran event (F3, rencana disetujui 2026-12-12), poin dan leaderboard (F4) |
| 3.1 | Event fun football | [sebagian] | BR-09 s.d. BR-16 | CRUD event, peserta (oleh admin), drawing per event ada; poin, jadwal, statistik, dokumentasi belum; hasil drawing belum disimpan dari UI. F3 [rencana]: pendaftaran member + kuota per posisi, `nilaiPoin`, status `open`/`closed` |
| 3.2 | Event non-football | [rencana] | BR-15, BR-17 | F3 [rencana]: `jenis = non_football`, `jenisKegiatan`, `kuota` opsional, pendaftaran member; dokumentasi (BR-15) di F5 |
| 3.3 | Kehadiran dan poin otomatis | [rencana] | BR-07, BR-18 | |
| 4 | Pengacakan tim generik | [ada] | BR-19 | Berbasis config (`/` dan `/results`) |
| 5 | Pre-order merchandise | [rencana] | BR-20 s.d. BR-23 | |

## Risiko utama

1. ~~Endpoint API belum punya autentikasi server-side (FSD R-01).~~ Teratasi 2026-12-12 di branch `feat/auth-f1`;
   di produksi baru berlaku setelah PR di-merge dan checklist deploy dijalankan.
2. CORS masih `origin: true` (FSD R-02), menunggu keputusan domain.
3. Token tidak dicabut saat reset password (FSD R-04) dan belum ada rate limit login (FSD R-05); keduanya ditunda.
   Update 2026-12-12: R-04 direncanakan selesai lewat `tokenVersion` di F2; R-05 tetap ditunda dan risikonya naik dengan bertambahnya akun member.
   Update 2026-12-12 (F2 selesai di branch): R-04 teratasi di branch `feat/member-f2`; berlaku di produksi setelah F2 dideploy.
5. Checklist deploy F2 (rincian di `rencana/2026-12-12-akun-member.md`), wajib saat rilis:
   1. Urutan merge F1 lalu F2, atau sekaligus (keputusan pemilik).
   2. Uji migrasi `20261212120000_link_user_player` di branch Neon dev dan di branch Neon dari snapshot produksi; snapshot produksi sebelum merge (merge = `migrate deploy`).
   3. Umumkan: semua user (termasuk admin) wajib login ulang sekali (token tanpa `tv` ditolak).
   4. Smoke test: login admin, buat akun pemain dummy, ganti password wajib, profil, logout, reset password, nonaktif pemain.
6. Perlu keputusan pemilik: admin A boleh menonaktifkan pemain milik akun admin B (akun B ikut nonaktif).
7. Sedang dikerjakan api-dev (2026-12-12): 404 JSON untuk `/api` tak dikenal, larangan admin me-reset password sendiri, user seed `mustChangePassword = true`.
   Update 2026-12-12: selesai (api-dev `3257b27`, web-dev `923daba`); 701 tes lulus, lint 0 warning, build sukses.
8. Update 2026-12-12 (agen utama): F1 sudah di `main` (PR #1, #2); F2 juga sudah di `main` lewat PR #4 (`08d24ec`), tetapi dari `a99a4d3`, tanpa perbaikan `e27b566`.
   `origin/main` `backend/public/index.html` merujuk `assets/index-DlNtPzHH.css` yang tidak ada dan bundel `index-CTMklPTl.js` tanpa UI F2 (tanpa `/change-password`, `/profile`, buat akun pemain).
   Risiko: bila Vercel deploy dari `main`, tampilan produksi tanpa CSS dan UI tidak cocok dengan backend F2. Menunggu keputusan pemilik (branch hotfix atau PR lanjutan dari `feat/member-f2`).
   Migrasi F2 `20261212120000_link_user_player` kini ada di `main`; apakah sudah dijalankan ke produksi dan apakah checklist deploy F2 sudah dijalankan: belum diketahui.
9. Migrasi F3 `20261213090000_event_registration` (DROP NOT NULL pada kolom event/peserta) wajib diuji pemilik di Neon dev + snapshot produksi sebelum merge.
4. Checklist deploy F1 (FSD R-06), wajib saat rilis:
   1. Isi env `JWT_SECRET` di Vercel (tanpa itu login dan semua endpoint terproteksi membalas 500).
   2. Reset password atau nonaktifkan akun yang mungkin memakai password lama yang pernah tercatat di repo.
   3. Simpan halaman Configuration sekali agar field `users` lama terhapus dari baris config di DB.
   4. Semua user harus login ulang.

## Rencana aktif

| Rencana | Status persetujuan | Progres |
| --- | --- | --- |
| [rencana/2026-12-12-autentikasi-server.md](rencana/2026-12-12-autentikasi-server.md) (F1) | disetujui 2026-12-12 | T1-T6 selesai; 395 tes lulus; PR ke `main` belum dibuat (menunggu pemilik); checklist deploy belum dijalankan |
| [rencana/2026-12-12-akun-member.md](rencana/2026-12-12-akun-member.md) (F2) | disetujui 2026-12-12 | T1-T6 selesai (`9c4ee0f`, `2ed0ee1`, `536c96e`; 633 tes lulus, lint 0 warning); `feat/auth-f1` sudah di-merge ke branch ini (`050c5ec`); perbaikan pasca-review selesai (`3257b27`, `923daba`; 701 tes lulus); CLAUDE.md sudah selaras F2 (`3257b27`); T7 selesai; migrasi wajib diuji pemilik di Neon dev + snapshot produksi sebelum merge; PR belum dibuat |
| [rencana/2026-12-12-pendaftaran-event.md](rencana/2026-12-12-pendaftaran-event.md) (F3) | disetujui 2026-12-12 | T1-T8 belum dimulai; branch `feat/event-f3` (di atas `feat/member-f2`); migrasi `20261213090000_event_registration` wajib diuji pemilik sebelum merge |

Update 2026-12-12: F1 di-merge ke `main` (PR #1, #2); F2 di-merge ke `main` lewat PR #4 tanpa `e27b566` (lihat Risiko no. 8).

Fase berikutnya (belum direncanakan rinci; F3 sudah direncanakan 2026-12-12): F3 pendaftaran event + kuota,
F4 kehadiran dan poin + leaderboard, F5 pertandingan, statistik, dokumentasi, riwayat, F6 pre-order merchandise.

## Keputusan terbaru

1. [keputusan/2026-12-12-metode-autentikasi.md](keputusan/2026-12-12-metode-autentikasi.md): JWT HS256 7 hari, `JWT_SECRET` tanpa default.
2. [keputusan/2026-12-12-pemetaan-peran.md](keputusan/2026-12-12-pemetaan-peran.md): role DB `user` = member.
3. [keputusan/2026-12-12-hak-akses-member.md](keputusan/2026-12-12-hak-akses-member.md): member hanya baca, perubahan oleh admin; tambahan F2: `noHp` milik sendiri hanya via `/api/me/profile`.
4. [keputusan/2026-12-12-pembuatan-akun-member.md](keputusan/2026-12-12-pembuatan-akun-member.md): admin membuat akun per pemain, wajib ganti password saat login pertama.
5. [keputusan/2026-12-12-pencabutan-token.md](keputusan/2026-12-12-pencabutan-token.md): `tokenVersion`; ganti/reset password dan logout mencabut sesi. Koreksi 2026-12-12: klaim JWT bernama `tv`; semua user login ulang sekali setelah F2 dideploy.
6. [keputusan/2026-12-12-nonaktif-pemain-dan-akun.md](keputusan/2026-12-12-nonaktif-pemain-dan-akun.md): nonaktif pemain ikut menonaktifkan akun; admin tidak bisa menonaktifkan pemain milik akunnya sendiri (400).
7. [keputusan/2026-12-12-pembukaan-pendaftaran.md](keputusan/2026-12-12-pembukaan-pendaftaran.md): F3, admin buka/tutup pendaftaran lewat status; tutup otomatis saat batas daftar / tanggal event lewat atau hasil drawing tersimpan.
8. [keputusan/2026-12-12-pembatalan-pendaftaran.md](keputusan/2026-12-12-pembatalan-pendaftaran.md): F3, member batal hanya selama pendaftaran terbuka.
9. [keputusan/2026-12-12-posisi-dan-kuota.md](keputusan/2026-12-12-posisi-dan-kuota.md): F3, member bebas pilih posisi yang masih ada kuota; admin tidak boleh melebihi kuota.
10. Tambahan F3 di keputusan hak akses: member daftar/batal pendaftaran diri sendiri (`playerId` dari akun).
