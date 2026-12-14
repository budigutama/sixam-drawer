# Rencana fitur

Satu file per rencana fitur dari perencana. Rencana harus disetujui manusia sebelum dikerjakan.

## Daftar rencana

| Tanggal | File | Fitur | Status persetujuan | Progres |
| --- | --- | --- | --- | --- |
| 2026-12-12 | [2026-12-12-autentikasi-server.md](2026-12-12-autentikasi-server.md) | F1: auth server-side, peran, kelola user | disetujui (2026-12-12) | T1-T6 selesai; PR dan deploy menunggu pemilik. Update 2026-12-12: di-merge ke `main` lewat PR #1 dan #2 (`54f164f`); checklist deploy: belum diketahui |
| 2026-12-12 | [2026-12-12-akun-member.md](2026-12-12-akun-member.md) | F2: akun member (`Player` <-> `User`), profil, wajib ganti password, `tokenVersion` | disetujui (2026-12-12) | T1-T7 belum dimulai; migrasi wajib diuji pemilik sebelum merge. Update 2026-12-12: T1-T7 selesai; di-merge ke `main` lewat PR #4 (`08d24ec`, dari `a99a4d3`, tanpa perbaikan `e27b566`) |
| 2026-12-12 | [2026-12-12-pendaftaran-event.md](2026-12-12-pendaftaran-event.md) | F3: pendaftaran event oleh member, kuota, event non-football, nilai poin (disimpan) | disetujui (2026-12-12) | T1-T8 belum dimulai; branch `feat/event-f3`; migrasi `20261213090000_event_registration` wajib diuji pemilik sebelum merge. Update 2026-12-13: T1-T8 selesai (`5d86634`, `a0814d2`, `5d463c2`, `58a4b5f`, `a163ffd`, `01f49fc`; 1018 tes lulus); menunggu checklist deploy F3, jawaban pertanyaan (a)-(d), dan PR ke `main`. Update 2026-12-13: di-merge ke `main` lewat PR #7 (`2866fb8`) |
| 2026-12-13 | [2026-12-13-kehadiran-poin.md](2026-12-13-kehadiran-poin.md) | F4: kehadiran, poin (ledger `point_transactions`), leaderboard | disetujui (2026-12-13) | T1-T7 belum mulai; branch `feat/points-f4`; migrasi wajib diuji pemilik sebelum merge. Update 2026-12-13: T1-T7 selesai (`1de4ca6`, `efd8c9e`, `751a6d2`, `85f2202`, `7dd3306`, `168668f`; 1282 tes lulus); menunggu uji browser, checklist deploy F4 (termasuk cek env Preview Vercel), dan PR ke `main` |
| 2026-12-13 | [2026-12-13-drawing-jadwal-statistik.md](2026-12-13-drawing-jadwal-statistik.md) | F5: F5a drawing dan hasil tim per event (tanpa migrasi); F5b jadwal, skor, statistik, MOTM; F5c dokumentasi, pencarian riwayat, detail event | F5a disetujui (2026-12-13); F5b, F5c usulan (menunggu). Update 2026-12-13: F5b disetujui; F5c menunggu | F5a T1-T7 belum mulai; branch `feat/teams-f5a` stacked dari `feat/points-f4`. Update 2026-12-13: F5a T1-T7 selesai (`aa64523`, `4ed9c76`, `fb19223`, `1eb8ee5`, `66a34ce`; 1435 tes lulus); menunggu uji browser, checklist deploy F5a, keputusan aturan simpan tim, merge F4, lalu PR. Update 2026-12-13: F5a di `main` lewat PR #12 (`ce78924`); sisa uji browser dan keputusan dilanjutkan di rencana penutupan drawing |
| 2026-12-13 | [2026-12-13-penutupan-drawing-event.md](2026-12-13-penutupan-drawing-event.md) | Penutupan "perbaiki simpan dan tampil hasil drawing per event": verifikasi F5a + T1 tes regresi, T2 uji browser, T3 menu Results member (opsional), T4 kunci setelah konfirmasi (bersyarat), T5 review, T6 dokumentasi; tanpa migrasi | menunggu | T1-T6 belum mulai; PER-FITUR v4 sudah disusun (bagian T6). Update 2026-12-13: T3 bagian menu selesai (di `feat/sidebar-menu`); `if (i < 7)` masih terbuka. Update 2026-12-13: route `/results` `adminOnly` selesai; sisa `if (i < 7)` + cabang member mati di `ResultsPage.jsx` |
| 2026-12-13 | [2026-12-13-sidebar-menu.md](2026-12-13-sidebar-menu.md) | UI: menu atas diganti sidebar kiri yang bisa disembunyikan (desktop `localStorage` `sidebarHidden`, overlay HP ≤ 768px); tanpa migrasi | disetujui (2026-12-13) | T1-T4 selesai di branch `feat/sidebar-menu` (di-stage, belum di-commit); lint 0, build sukses, 1435 tes lulus; belum diuji login sungguhan; menunggu PR/merge. Update 2026-12-13: T1-T4 di-commit `fec336f`; T5 menu Results disembunyikan untuk member (belum di-commit). Update 2026-12-13: T5 di-commit `29eeaa5`; T6 route `/results` `adminOnly` (belum di-commit) | Update 2026-12-13: PR #15 (`75a5020`) dan PR #16 (`7a8a6d9`) di-merge ke `main` dan live di prod (prod menyajikan `index-D2oSOXRZ.js`, diverifikasi sesi utama setelah redeploy)
| 2026-12-13 | [2026-12-13-migrasi-deploy-aman.md](2026-12-13-migrasi-deploy-aman.md) | Ops deploy: `prisma migrate deploy` hanya di build Production lewat script `vercel-build` (`DIRECT_URL`, fallback `DATABASE_URL`); `postinstall` tanpa migrate; `buildCommand` `vercel.json` dihapus; tanpa migrasi | disetujui sebagian (2026-12-13; `CLAUDE.md` belum diizinkan) | T1-T3 selesai (`cdc7022`, branch `feat/migrasi-deploy-aman`); T5 review selesai, perbaikan review belum di-commit; 1470 tes lulus. Menunggu pemilik: T0 (dashboard), T4 (log Preview memuat `vercel-build: skip migrate (VERCEL_ENV=preview)`, syarat merge), T6 sisa (`CLAUDE.md`, `.env.example`). Update 2026-12-13: di `main` lewat PR #18 (`46999b7`) dan PR #19 (`8c1da4b`, perbaikan review `a650ea3`); prod hidup (`/`, `/api/config/formations` 200); T6 `CLAUDE.md` + `.env.example` diubah atas izin pemilik di branch `docs/claude-md-migrasi` (belum di-commit); terbuka: T0, hasil T4, konfirmasi log Production `vercel-build: migrate deploy (sumber: ...)` |
| 2026-12-13 | [2026-12-13-pertandingan-f5b.md](2026-12-13-pertandingan-f5b.md) | F5b: jadwal pertandingan (manual + round robin), kejadian gol/assist/bunuh diri/kartu, skor terhitung, MOTM per event, statistik di Profil; migrasi aditif `pertandingan_statistik` (`pertandingan`, `kejadian_pertandingan`, `motm_event`); guard 409 untuk `save-teams`, ubah/hapus event, hapus peserta | menunggu (usulan 2026-12-13). Update 2026-12-13: **disetujui** pemilik (semua default Q1-Q13, K1-K2) | T1-T7 belum mulai; branch `feat/pertandingan-f5b` setelah disetujui; syarat merge: snapshot Neon prod, uji migrasi, bukti log Production `vercel-build: migrate deploy`. Update 2026-12-13: branch `feat/pertandingan-f5b` dibuat dari `8339f6a`; T1 sedang dikerjakan api-dev (SQL migrasi dibuat offline dengan `prisma migrate diff`, penerapan ke DB dev oleh pemilik). Update 2026-12-13: T1 selesai, belum di-commit (3 model, migrasi `20261215090000_pertandingan_statistik` + 13 CHECK, `pertandinganService.js` + 45 tes; 1515 tes lulus); keputusan desain D1-D7 dicatat; migrasi menunggu konfirmasi endpoint Neon `dev` dan host non-pooler sebelum `migrate dev`; T2-T7 belum mulai. Update 2026-12-13: T1 di-commit `a8f01bb`; T2 selesai, commit lokal `faeeffa` (belum di-push): 8 endpoint `/api/events/:id/pertandingan*` + `/motm`, statistik di `/api/me/profile`, guard 409 kode lama; 24 file, 1727 tes lulus. Risiko baru: endpoint lama (profil, ubah/hapus event, `save-teams`, hapus peserta) membaca tabel F5b, jadi 500 bila migrasi belum diterapkan; syarat merge bukti log `vercel-build: migrate deploy` makin wajib. Belum: uji DB dev, konfirmasi interpretasi I1, T3-T7. Update 2026-12-13: T3 selesai; I1 dan I3 diterima; temuan T3 no. 1-4 diperbaiki + I3 diterapkan (belum di-commit; 25 file, 2056 tes lulus); migrasi diterapkan di DB dev (branch Neon `dev`, 13 CHECK); T4/T5 berjalan; belum: uji service ke DB dev, T6, T7, batas id INT4 di service lama. Update 2026-12-14: uji service ke DB dev 19/19 lulus (temuan U1: timeout transaksi dari laptop); T4/T5 selesai (belum di-commit, belum uji browser); T6 berjalan; belum: T7, uji browser, batas id INT4 di service lama, syarat merge. Update 2026-12-14: T6 selesai (tanpa temuan kritis/tinggi), perbaikan S2/S3/R1/R3/R4, 2082 tes lulus; commit `4e70968` (push gagal, belum di GitHub); terbuka: keputusan `tglEvent` dan P1, P2, uji S2 di DB dev, uji browser, T7, syarat merge. **Update 2026-12-14: PR #21 di-merge pemilik ke `main` (`61721d9`)**; kode ter-deploy di prod (route membalas 401 tanpa token); belum terbukti: snapshot prod, log build Production menerapkan `20261215090000_pertandingan_statistik`, uji browser, uji S2 DB dev (P1001), keputusan `tglEvent`/pemain absen |
| 2026-12-14 | [2026-12-14-link-dokumentasi-event.md](2026-12-14-link-dokumentasi-event.md) | Link dokumentasi event (3.1.7, 3.2.3; sebagian F5c): tabel baru `dokumentasi_event` (migrasi aditif `20261216090000_dokumentasi_event`, FK CASCADE), 4 endpoint `/api/events/:id/dokumentasi*` (tulis admin, baca semua user login), hanya `https`, maks. 20 link, halaman `/events/:id/dokumentasi` | **disetujui** (pemilik, 2026-12-14; semua default Q1-Q11; [keputusan](../keputusan/2026-12-14-link-dokumentasi-event.md)) | Branch `feat/dokumentasi-event` dibuat, bertumpuk dari `feat/pertandingan-f5b` (`f8d28b1`); T1 selesai 2026-12-14 (belum di-commit; migrasi belum diterapkan ke DB dev, P1001); T2 (api-dev) berjalan; T3-T6 belum. Merge hanya setelah F5b di `main`. Update 2026-12-14: T2 selesai (belum di-commit; 2256 tes lulus), uji DB dev terbuka (P1001); CHECK `url` dikoreksi ke `~`; T3 dan T4 berjalan. Update 2026-12-14: T3 selesai (251 tes, 2507 lulus, tanpa bug fitur) dan T4 selesai (lint/build lulus, belum uji browser); perbaikan temuan T3 (a)/(b) berjalan; berikutnya T5. Update 2026-12-14: T1-T4 + perbaikan T3 di-commit dan di-push (`4e1f0b5`), PR belum; T5 selesai, perbaikan S1/S2/R1/R3/R4 belum di-commit (2538 tes lulus); terbuka uji browser, DB dev (P1001), PR setelah F5b. **Update 2026-12-14: perbaikan T5 di-commit `b7dbc6e`; PR #22 di-merge pemilik ke `main` (`c2260bc`)**; kode ter-deploy di prod (build `index-Cbv1H4ue.js`, route membalas 401 tanpa token); belum terbukti: snapshot prod, log build Production menerapkan `20261216090000_dokumentasi_event`, migrasi + uji DB dev (P1001), uji browser |
| 2026-12-14 | [2026-12-14-rate-limit-login.md](2026-12-14-rate-limit-login.md) | Rate limit percobaan login (Peta fitur 1.6; BR-01; usulan FR-08; FSD R-05): tabel baru `login_attempts` (migrasi aditif `20261217090000_login_attempts`), kunci HMAC `ui`/`ip`/`u`, 429 + `Retry-After`, fail-open, reset password membuka kunci; tanpa route baru | **disetujui** (pemilik, 2026-12-14; semua default Q1-Q14; [keputusan](../keputusan/2026-12-14-rate-limit-login.md)) | Branch `feat/rate-limit-login` dari `origin/main` `c2260bc`; T1 dan T2 (api-dev) selesai 2026-12-14 (belum di-commit; 2630 tes lulus; uji DB dev tertunda P1001); T3 dan T4 berjalan; T5-T6 belum. Update 2026-12-14: T3, T4, T5 selesai + perbaikan temuan wajib (2680 tes lulus); uji Neon `dev` (P1001) dan uji browser tertunda; temuan no. 3-5 menunggu pemilik; belum di-commit |

## Nama file

`YYYY-MM-DD-<slug-fitur>.md`, contoh: `2026-12-12-autentikasi-server.md` (tanggal rencana dibuat, slug huruf kecil dengan tanda hubung).

## Kerangka isi

```
# Rencana: <judul fitur>

| Atribut | Nilai |
| --- | --- |
| Tanggal | YYYY-MM-DD |
| Perencana | <agen / orang> |
| Rujukan | BR-xx, FR-xx |
| Status persetujuan | menunggu / disetujui / ditolak (tanggal, oleh siapa) |

## Tujuan
...

## Tugas
| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| 1 | ... | ... | ... | ... |

## Risiko
1. ...

## Pertanyaan terbuka
1. ...

## Checklist progres
- [ ] #1 ...
- [ ] #2 ...
```

Setelah rencana dibuat: tambahkan entri di `../progres/LOG.md` dan ubah status di `../FSD.md` menjadi [rencana] bila belum.
