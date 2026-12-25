# Dokumentasi Team Drawer (Six A.M. Fun Football)

Terakhir diperbarui: 2026-12-14

## Indeks

| Dokumen | Isi |
| --- | --- |
| [BRD.md](BRD.md) | Kebutuhan bisnis (BR-01 s.d. BR-26; BR-24 s.d. BR-26 sejak 2026-12-14), ruang lingkup, asumsi, batasan |
| [FSD.md](FSD.md) | Kebutuhan fungsional per modul (FR-xx), endpoint, model data, halaman, risiko |
| [rencana/](rencana/README.md) | Satu file per rencana fitur (`YYYY-MM-DD-<slug-fitur>.md`) |
| [progres/LOG.md](progres/LOG.md) | Log kronologis pekerjaan agen (terbaru di atas) |
| [progres/PER-FITUR.md](progres/PER-FITUR.md) | Progres per sub-fitur dan per modul (metode M/S/E/U/T), branch belum di-merge, temuan terbuka, keputusan terbuka, URL per fitur (**v8 parsial, 2026-12-14: Peta fitur `CLAUDE.md` baru (disetujui pemilik, belum di-commit, ikut PR B), 29 sub-fitur, 3.4 HTM + status bayar = 100, modul 3 = 96%, total 84%**; v7 parsial dari `main` = `67753a6`, 2026-12-14: HTM/status bayar (BR-24/BR-25) di kode `main`, prod belum terverifikasi, tidak dinilai karena belum bernomor di Peta fitur; total tetap 83%**; v6 parsial dari `main` = `64d4cfd`, 2026-12-14, total 83%, modul 1 = 100% (1.6 rate limit di kode, prod belum terverifikasi); v5 dari `origin/main` = `c2260bc`, 2026-12-14, total 80%, modul 3 = 96%; v4 dari `8eb8ca7`, 2026-12-13, total 65%, modul 3 = 63%; v3 dari `8dab262`; v2 dari `f5d80a4`; v1 dari `94c705d`) |
| [keputusan/](keputusan/README.md) | Catatan keputusan penting / ADR singkat (`YYYY-MM-DD-<slug>.md`) |
| [panduan/panduan-member.html](panduan/panduan-member.html) | Panduan member bergambar: daftar, lupa password, ikut event, daftar tunggu, poin, PO merchandise (buka di browser) |
| [panduan/panduan-admin.html](panduan/panduan-admin.html) | Panduan admin bergambar: user dan reset password, event, peserta dan daftar tunggu, drawing, kehadiran, keuangan, merchandise |
| [panduan/panduan-pengguna.html](panduan/panduan-pengguna.html) | Halaman pilih panduan (member / admin). Salinan ketiganya juga ada sebagai artifact claude.ai milik pemilik |

## Ringkasan status fitur

> Update 2026-12-13: F1 dan F2 sudah di `main` (PR #1, #2, #4, #5; `main` = `94c705d`); keterangan "belum di-merge"
> pada tabel di bawah sudah usang. Satu-satunya branch fitur yang belum di-merge: `feat/event-f3` (F3).
> Progres terverifikasi dari kode `main`: total 39% (modul 1 = 83%, 2 = 46%, 3 = 23%, 4 = 80%, 5 = 0%);
> rincian di [progres/PER-FITUR.md](progres/PER-FITUR.md).
>
> **Update 2026-12-13 (v2): F1, F2, dan F3 sudah di `main`** (F3 lewat PR #7 `2866fb8`; config dummy PR #8; `origin/main` = `f5d80a4`).
> Tidak ada branch fitur yang tertunda; keterangan "di branch `feat/event-f3`" di tabel di bawah sudah usang.
> Progres terverifikasi dari kode `f5d80a4`: total 54% (modul 1 = 83%, 2 = 60%, 3 = 53%, 4 = 80%, 5 = 0%).
> Berikutnya: F4 kehadiran dan poin + leaderboard (sedang direncanakan perencana).
>
> **Rencana aktif (2026-12-13): F5a drawing dan hasil tim per event** ([rencana/2026-12-13-drawing-jadwal-statistik.md](rencana/2026-12-13-drawing-jadwal-statistik.md)),
> disetujui pemilik 2026-12-13, T1-T7 belum mulai, branch `feat/teams-f5a` stacked dari `feat/points-f4` (F4 belum di `main`).
> F5b (jadwal, skor, statistik, MOTM) dan F5c (dokumentasi, pencarian riwayat, detail event) masih usulan.
> Update 2026-12-13: rencana rinci F5b ditulis di [rencana/2026-12-13-pertandingan-f5b.md](rencana/2026-12-13-pertandingan-f5b.md) (menunggu persetujuan).
> **Update 2026-12-13: F5b disetujui pemilik** (semua default Q1-Q13, K1-K2; [keputusan](keputusan/2026-12-13-statistik-pertandingan.md)); T1 sedang dikerjakan di branch `feat/pertandingan-f5b`.
> Update 2026-12-13: F5b T1-T2 (skema, migrasi, endpoint, guard) selesai di `feat/pertandingan-f5b` (`faeeffa`, lokal); kontrak di [FSD](FSD.md) 3.11; T3-T7 dan uji DB dev belum.
> Update 2026-12-13: F5b T3 selesai, temuan T3 no. 1-4 diperbaiki dan I3 (`waktuMulai` tanpa offset = WIB) diterapkan (belum di-commit; 2056 tes lulus); migrasi `pertandingan_statistik` sudah diterapkan di DB dev (branch Neon `dev`); T4/T5 frontend sedang berjalan; uji service ke DB dev, T6, T7 belum.
> Update 2026-12-14: uji service F5b ke DB dev (branch Neon `dev`) 19/19 lulus, sisa data dummy 0; T4/T5 frontend selesai (`/events/:id/pertandingan`, statistik di Profil Saya; lint, build, 2056 tes lulus; belum di-commit, belum diuji browser); reviewer T6 berjalan. Risiko baru: transaksi tulis F5b dari laptop ke Neon >10 s -> P2028/503 (lihat [FSD](FSD.md) 3.11 no. 9). Status fitur 3.1.5/3.1.6 tetap [rencana] sampai merge.
> Update 2026-12-14: F5b T6 review selesai (tanpa temuan kritis/tinggi); perbaikan S2, S3 (status, `UPDATE_HAS_MOTM` 409), R1, R3, R4 selesai; 2082 tes lulus, lint dan build lulus; belum diuji browser. Di-commit `4e70968` (lokal); push gagal (github.com tidak terjangkau), PR belum ada. Terbuka: keputusan pemilik soal `tglEvent` dan pemain absen (P1), P2, uji S2 di DB dev (P1001), syarat merge (S1: 500 bila migrasi F5b belum ada di DB tujuan, termasuk Preview). Status fitur 3.1.5/3.1.6 tetap [rencana].
> **Rencana aktif (2026-12-14): link dokumentasi event** (3.1.7, 3.2.3; BR-15) ([rencana/2026-12-14-link-dokumentasi-event.md](rencana/2026-12-14-link-dokumentasi-event.md)),
> **disetujui** pemilik 2026-12-14 (semua default Q1-Q11; [keputusan](keputusan/2026-12-14-link-dokumentasi-event.md)). Branch `feat/dokumentasi-event` bertumpuk dari `feat/pertandingan-f5b` (`f8d28b1`); T1 selesai 2026-12-14 (skema, migrasi offline belum diterapkan ke DB dev, validasi murni; 2120 tes lulus). Update 2026-12-14: T2 selesai (4 endpoint `/api/events/:id/dokumentasi*`, kontrak di FSD 3.12; CHECK `url` dikoreksi ke `~` peka huruf besar; 2256 tes lulus; belum di-commit); uji DB dev terbuka (P1001); T3 dan T4 berjalan. Update 2026-12-14: T3 selesai (251 tes celah, tanpa bug fitur; 2507 tes lulus) dan T4 selesai (halaman `/events/:id/dokumentasi`, tautan di kelola event, pertandingan, Profil Saya; lint dan build lulus; FSD 3.12 no. 6-7); belum uji browser. api-dev memperbaiki temuan T3 (error JSON global, batas `urutan` POST), lalu T5 review. Update 2026-12-14: T1-T4 + perbaikan T3 di-commit dan di-push (`4e1f0b5`; handler galat JSON global, FSD bagian 0); T5 review tanpa temuan kritis/tinggi, perbaikan S1, S2, R1, R3, R4 selesai tapi belum di-commit; 2538 tes lulus, lint dan build lulus. Terbuka: uji browser admin + member, migrasi dan uji DB dev (P1001), PR setelah F5b di `main`, syarat merge.
> Merge hanya setelah F5b di `main`. Status 3.1.7/3.2.3 tetap [rencana]. Pencarian riwayat dan detail event (sisa F5c) belum direncanakan rinci.
>
> **Update 2026-12-13: F5a selesai di branch `feat/teams-f5a`** (`aa64523` s.d. `66a34ce`; 1435 tes lulus, lint 0/0, build sukses; tanpa migrasi).
> Belum diuji di browser; PR belum dibuat (menunggu F4 di-merge). Keputusan [aturan simpan tim](keputusan/2026-12-13-aturan-simpan-tim.md) diusulkan, menunggu pemilik.
>
> **Update 2026-12-13 (v4): F4 dan F5a sudah di `main`** (F4 PR #11 `8dab262`; F5a PR #12 `ce78924`; `origin/main` = `8eb8ca7`).
> Keterangan "di branch `feat/points-f4` / `feat/teams-f5a`, belum di `main`" di tabel di bawah sudah usang.
> Progres terverifikasi dari kode `8eb8ca7`: total 65% (modul 1 = 83%, 2 = 100%, 3 = 63%, 4 = 80%, 5 = 0%); drawing per event (3.1.4) 100% [ada].
> Permintaan pemilik "perbaiki simpan dan tampil hasil drawing per event" sudah ditangani F5a; sisa kecil ada di
> [rencana/2026-12-13-penutupan-drawing-event.md](rencana/2026-12-13-penutupan-drawing-event.md) (**menunggu persetujuan**). Status deploy prod: belum diketahui.
>
> **Update 2026-12-13 (UI): navigasi sidebar** di branch `feat/sidebar-menu` ([rencana](rencana/2026-12-13-sidebar-menu.md), disetujui pemilik 2026-12-13):
> menu header diganti sidebar kiri yang bisa disembunyikan (☰; overlay di HP ≤ 768px). Lint 0, build sukses, 1435 tes lulus; belum diuji login
> sungguhan; perubahan di-stage, menunggu commit/PR/merge. Status fitur dan angka progres tidak berubah.
> Update 2026-12-13: sidebar di-commit `fec336f`. Keputusan pemilik: menu "Results" disembunyikan untuk member (menu member 4 item; [keputusan](keputusan/2026-12-13-menu-results-member.md)); belum di-commit. Route `/results` `adminOnly`: belum diputuskan. Update 2026-12-13: menu di-commit `29eeaa5`; keputusan pemilik: route `/results` `adminOnly` (member diarahkan ke `/events`), belum di-commit.
> Update 2026-12-13 (status deploy): route di-commit `f540a0b`; PR #15 (`75a5020`) dan PR #16 (`7a8a6d9`) di `main` dan **live di prod**
> (prod menyajikan `index-D2oSOXRZ.js`, diverifikasi sesi utama). Deploy PR #16 sempat gagal, berhasil setelah Redeploy; penyebab belum diketahui.
> Tindak lanjut: [rencana migrasi deploy aman](rencana/2026-12-13-migrasi-deploy-aman.md) (**menunggu persetujuan**).
> Update 2026-12-13: rencana migrasi deploy aman disetujui sebagian lalu di-merge ke `main` (PR #18 `46999b7`, PR #19 `8c1da4b`); prod hidup. Terbuka: T0 dashboard dan konfirmasi log build Production.
>
> **Update 2026-12-14 (v5): F5b dan link dokumentasi event sudah di `main`.** Pemilik me-merge PR #21 (`feat/pertandingan-f5b`, `61721d9`)
> lalu PR #22 (`feat/dokumentasi-event`, termasuk perbaikan T5 `b7dbc6e` dan handler galat JSON global; `c2260bc`). Status 3.1.5, 3.1.6,
> 3.1.7, 3.2.3 menjadi [ada]; progres total 80% (modul 3 = 96%; [PER-FITUR](progres/PER-FITUR.md) bagian 1.3). Prod menyajikan build
> terbaru (`index-Cbv1H4ue.js`) dan `/api/events/:id/pertandingan` serta `/api/events/:id/dokumentasi` membalas 401 tanpa token (kode
> ter-deploy, dicek sesi utama). **Belum terbukti**: log build Production menerapkan `20261215090000_pertandingan_statistik` dan
> `20261216090000_dokumentasi_event`, snapshot prod sebelum merge, uji browser, uji DB dev (Neon `dev` P1001), dan keputusan F5b
> yang masih terbuka (`tglEvent` setelah statistik; statistik pemain absen). Peta fitur `CLAUDE.md` belum diselaraskan; commit
> `1ca0848` (endpoint F5b + dokumentasi di "Level akses") tidak ikut PR #22 dan dipindah ke branch `docs/claude-md-akses-f5b` (`6a32926`).
>
> **Rencana aktif (2026-12-14): rate limit percobaan login** (1.6; BR-01; usulan FR-08; R-05) ([rencana/2026-12-14-rate-limit-login.md](rencana/2026-12-14-rate-limit-login.md)),
> **disetujui** pemilik 2026-12-14 (semua default Q1-Q14; [keputusan](keputusan/2026-12-14-rate-limit-login.md)). Branch `feat/rate-limit-login`
> dari `main` `c2260bc`; migrasi aditif `20261217090000_login_attempts`; T1 (api-dev) mulai 2026-12-14. Status 1.6 tetap [rencana] sampai merge.
>
> **Update 2026-12-14: rencana form event/HTM/bayar disetujui** (semua default Q1-Q16). T6 (form event ringkas, tanpa backend) selesai di
> branch `feat/form-event-ringkas` (di atas `feat/rate-limit-login`; commit `6c43e40`, belum PR, belum uji browser): BR-26/FR-34 **[sebagian]**
> (form sudah ringkas; pengaturan tim/pot di Drawing Tim belum). Bagian A (T1-T5) dan B (T7-T9) belum mulai, menunggu PR rate limit di-merge (Q13).
>
> **Update 2026-12-14 (sore): rate limit login dan T6 form event ringkas sudah di `main`.** Pemilik me-merge PR #24 (`feat/rate-limit-login`,
> merge `38f9343`) lalu PR #25 (`feat/form-event-ringkas`, merge `64d4cfd`). Status kode: 1.6 rate limit login [ada] di `main` (FR-08);
> BR-26/FR-34 [sebagian] di `main` (form ringkas; Pengaturan Tim + Pot Pemain di Drawing Tim belum). **Belum terverifikasi** (syarat merge
> tertunda): uji Postgres di Neon `dev` (P1001), log build Production menerapkan `20261217090000_login_attempts`, snapshot prod, uji kotak
> hitam `X-Forwarded-For` dan 429 di prod, status Render, uji browser (rate limit dan T6). 1.6 **tidak** dianggap terverifikasi di prod.
> Peta fitur `CLAUDE.md` 1.6 masih [rencana]: usulan perubahan untuk pemilik. Bagian A (HTM + status bayar) dimulai di branch
> `feat/htm-bayar-peserta` (dari `64d4cfd`): T1 selesai (belum di-commit; 2778 tes lulus; migrasi `20261218090000_htm_pembayaran_peserta`
> dibuat offline, belum diuji di DB dev), T2 berjalan. BR-24/BR-25 (FR-32/FR-33) tetap [rencana] sampai di-merge.
> Update 2026-12-14: T2 selesai (belum di-commit; 2878 tes lulus): `PUT /api/events/:id/participants/:participantId/pembayaran`
> (`adminOnly`), 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, `htm`/`sudahBayar` di profil ([FSD](FSD.md) 3.13).
> T3 (frontend) dan T4 (tes celah) berjalan. FR-32/FR-33 tetap [rencana] sampai frontend dan merge.
> Update 2026-12-14 (malam): T3 (frontend HTM + status bayar + catatan), T4 (tes celah, tanpa kebocoran/mass assignment) dan T5 (review,
> tanpa temuan wajib) selesai beserta perbaikannya; belum di-commit; `npm test` 36 file, 3020 lulus; lint/build lulus. Belum: uji migrasi di
> Neon `dev` (P1001), uji browser admin + member, commit/PR, syarat merge. BR-24/BR-25 (FR-32/FR-33) tetap [rencana] sampai PR A di-merge.
> **Update 2026-12-14 (malam): bagian A (HTM + status bayar + catatan) di `main`.** Pemilik me-merge PR #26 (`feat/htm-bayar-peserta`, commit
> `1e3c172`, merge `67753a6`). BR-24/BR-25 (FR-32/FR-33) **[ada] di kode `main`, verifikasi prod tertunda**: uji migrasi
> `20261218090000_htm_pembayaran_peserta` di Neon `dev` (P1001), log build Production menerapkan migrasi itu, snapshot prod, DB Preview,
> Render, uji browser admin + member. Selama belum terbukti, Risiko no. 21 (P2022) tetap terbuka. Bagian B (pot per event + warna di Drawing Tim)
> dimulai di branch `feat/drawing-pot-event` dari `67753a6`: T7 backend selesai (belum di-commit; `npm test` 37 file, 3152 lulus):
> kolom `event_participants.pot_untuk_event` (migrasi `20261219090000_pot_untuk_event`, offline, belum diuji di DB dev), `PUT /api/events/:id/pot`
> (`adminOnly`), pot efektif + `warna` opsional di randomize, `pot` di tim tersimpan hanya admin ([FSD](FSD.md) 3.13). T8 (UI) dan tes celah T9 berjalan.
> BR-26/FR-34 tetap [sebagian].
> **Update 2026-12-14 (malam): bagian B T8 dan T9 selesai, belum di-commit.** Halaman Drawing Tim `/events/:id/tim` (admin, football) kini punya
> "Pengaturan Tim" (jumlah tim, warna per tim) dan "Pot Pemain" (pot per event dari peserta terdaftar, `skillPot` master tetap); pratinjau basi
> ditandai, kontrol terkunci saat ada pertandingan atau status pertandingan gagal dimuat. Tes celah `drawingPotGaps.test.js` (140 tes) tanpa kebocoran;
> review tanpa bug pasti, temuan 2-7 diperbaiki (`PUT /pot` kini `updateMany` per nilai pot, 404 keanggotaan dicek lebih dulu). `npm test` 38 file,
> 3297 lulus; lint/build lulus (aset `index-CN0swy0U.js`, `index-BoWPtpqv.css`). Belum: uji migrasi `20261219090000_pot_untuk_event` di Postgres
> (Neon `dev` P1001; **wajib sebelum merge** menurut review), uji browser admin + member, commit/PR B, syarat merge PR A dan B. T10 tersisa: usulan
> pembaruan `CLAUDE.md` diajukan ke pemilik. BR-26/FR-34 tetap [sebagian] sampai PR B di-merge.
> **Update 2026-12-14: T10 selesai, usulan `CLAUDE.md` tertutup.** Pemilik menyetujui ("lanjutkan"); sesi utama mengubah `CLAUDE.md` di branch
> `feat/drawing-pot-event` (belum di-commit, ikut PR B): modul 1 [ada], 1.6 [ada] (verifikasi prod tertunda), 3.1.4 mencakup jumlah tim, warna per tim,
> dan pot per event di Drawing Tim, 3.1.5-3.1.7 dan 3.2.3 [ada], butir baru 3.4 HTM + status bayar + catatan [ada]; level akses dan catatan privasi
> peserta serta rate limit login ditambah. PER-FITUR v8: 29 sub-fitur, total 84%. Semua tugas rencana T1-T10 selesai; sisa: uji migrasi di Postgres,
> uji browser, commit/PR B, syarat merge.
> **Update 2026-12-14: bagian B (pot per event di Drawing Tim) di `main`.** Pemilik me-merge PR #27 (`feat/drawing-pot-event`, commit `f834982`
> termasuk `CLAUDE.md` T10, merge `53ddeec`). BR-26/FR-34 **[ada] di kode `main`, verifikasi prod tertunda**: uji migrasi `20261219090000_pot_untuk_event`
> di Neon `dev` (P1001), log build Production, snapshot prod, DB Preview, Render, uji browser admin + member. Peta fitur `CLAUDE.md` versi T10 kini di `main`.
> Rencana form event/HTM/bayar **selesai kecuali verifikasi**. PER-FITUR v9 parsial (bagian 1.3d): angka tetap (total 84%).
>
> **Rencana baru (2026-12-14): riwayat event bisa dicari dan dilihat kembali** (3.1.8; BR-16; FR-26, FR-27, FR-43)
> ([rencana/2026-12-14-riwayat-event.md](rencana/2026-12-14-riwayat-event.md)), **disetujui pemilik 2026-12-14 (Q1-Q12; semula tertulis "usulan, menunggu")**. Temuan: halaman Event hanya
> pernah memuat 20 event terbaru (frontend tidak mengirim `limit`/`offset`), belum ada pencarian teks/tanggal, belum ada halaman detail. Usulan tanpa
> migrasi dan tanpa route baru: parameter `q`, `pemain`, `dari`, `sampai`, `waktu`, `urut` di `GET /api/events`, paginasi + filter di URL, halaman
> `/events/:id`. Branch `feat/riwayat-event` dari `main` `53ddeec`. 3.1.8 tetap [sebagian].
> **Koreksi dan update 2026-12-14: rencana riwayat event disetujui pemilik** (semua default Q1-Q12); modul 2 di `CLAUDE.md` -> [ada] disetujui
> lewat Q12. T1-T6 selesai di `feat/riwayat-event` (belum di-commit): pencarian `q`/`pemain`/`dari`/`sampai`/`waktu`/`urut` di `GET /api/events`,
> paging 20/halaman dengan filter di URL, halaman detail `/events/:id`, tautan dari kartu event, Profil Saya, dan halaman Tim/Pertandingan/Dokumentasi.
> 3540 tes lulus; lint/build lulus. Terbuka: verifikasi `escapeLike` di DB dev (syarat merge, P1001), uji browser, commit/PR. 3.1.8 tetap [sebagian] sampai merge.
>
> **Rencana baru (2026-12-14, usulan): form event tanpa Team Settings/Player Pots, HTM event, status bayar + catatan peserta**
> ([rencana/2026-12-14-form-event-htm-bayar.md](rencana/2026-12-14-form-event-htm-bayar.md)), **menunggu persetujuan pemilik (Q1-Q16)**.
> Usulan BR-24 s.d. BR-26 ([BRD](BRD.md)) dan FR-32 s.d. FR-34 ([FSD](FSD.md) 3.13), semuanya [rencana]. Temuan: Team Settings/Player Pots
> di form event hanya menimpa config global pengacakan generik dan tidak dipakai drawing per event; privasi peserta memakai daftar hitam
> (`attendancePrivacy.js`) sehingga kolom baru bisa bocor ke member. Dikerjakan setelah PR rate limit di-merge (Q13).

| No | Modul / fitur | Status | BR | Catatan |
| --- | --- | --- | --- | --- |
| 1 | User & login | [ada] (F1 dan F2 sudah di `main`: PR #1, #2, #4, #5; update 2026-12-13) | BR-01 s.d. BR-03 | JWT + cek peran di server, `/api/me`, Kelola User (`/users`). F2: pencabutan token (`tv`), logout di server, ganti password, wajib ganti password (`/change-password`). Sisa: rate limit login (R-05). Update 2026-12-14: rencana rate limit disetujui; T1 dan T2 selesai (belum di-commit, 2630 tes lulus), T3 dan T4 berjalan di `feat/rate-limit-login`; masih dalam pengerjaan. Update 2026-12-14: T3, T4, T5 + perbaikan review selesai (2680 tes lulus); uji Neon `dev` tertunda (P1001), belum di-commit; tetap dalam pengerjaan. **Update 2026-12-14: rate limit (1.6) di `main` lewat PR #24 (`38f9343`)**; modul 1 lengkap di kode, verifikasi prod dan uji browser tertunda |
| 2 | Member | [ada] (update 2026-12-14: `CLAUDE.md` modul 2 -> [ada], disetujui pemilik lewat Q12 rencana riwayat event; semula [sebagian]) | BR-04 s.d. BR-08 | BR-04, BR-05 [ada] (di `main`): akun member per pemain, profil `/profile` (`noHp` sendiri + riwayat event), nonaktif pemain ikut menonaktifkan akun. BR-06 [ada] di branch `feat/event-f3` (2026-12-13): daftar/batal diri sendiri, batal juga dari Profil Saya. Belum: poin dan leaderboard (F4). Update 2026-12-13: BR-06 sudah di `main` (PR #7). Update 2026-12-13: BR-07, BR-08 [ada] di branch `feat/points-f4` (lihat baris 3.3) |
| 3.1 | Event fun football | [sebagian] | BR-09 s.d. BR-16 | CRUD event, peserta (oleh admin), drawing per event ada. F3 [ada] di branch `feat/event-f3` (2026-12-13): pendaftaran member + kuota per posisi, `nilaiPoin` (disimpan), status `draft`/`open`/`closed`/`completed`, batas daftar, dropdown formasi. Belum: pemberian poin (F4), jadwal, statistik, dokumentasi, simpan/tampil hasil drawing dari UI (F5). Update 2026-12-13: F3 sudah di `main` (PR #7); drawing per event [sebagian] menurut kode (PER-FITUR 3.1.4). Update 2026-12-13: F5a (simpan/tampil hasil drawing dari UI, cadangan, validasi `save-teams`) [rencana], disetujui; F5b/F5c (jadwal, statistik, dokumentasi, pencarian) usulan. Update 2026-12-13: drawing per event [ada] di branch `feat/teams-f5a` (belum di `main`): halaman `/events/:id/tim` (pratinjau, cadangan, simpan dengan dialog), `save-teams` tervalidasi, status `draft`/`open` -> `closed`. Update 2026-12-13 (v4): F5a di `main` (PR #12); sisa: uji browser F5a, kunci drawing setelah konfirmasi (bersyarat), jadwal, statistik, dokumentasi, pencarian riwayat. **Update 2026-12-14: jadwal, statistik, MOTM (F5b, PR #21) dan link dokumentasi (PR #22) [ada] di `main`**; verifikasi prod tertunda; sisa: pencarian riwayat dan detail event (3.1.8), uji browser. Update 2026-12-14: pencarian, paging, dan halaman detail `/events/:id` selesai di `feat/riwayat-event` (T1-T6, belum di-commit); tetap [sebagian] sampai merge |
| 3.2 | Event non-football | [sebagian] | BR-15, BR-17 | BR-17 [ada] di branch `feat/event-f3` (2026-12-13): `jenis = non_football`, `jenisKegiatan`, `kuota` opsional, pendaftaran member, tidak bisa diacak. Dokumentasi (BR-15) di F5. Update 2026-12-13: sudah di `main` (PR #7). Update 2026-12-14: link dokumentasi (3.2.3) [ada] di `main` (PR #22); verifikasi prod tertunda |
| 3.3 | Kehadiran dan poin otomatis | [ada] di branch `feat/points-f4`, belum di `main` (update 2026-12-13; sebelumnya [rencana]) | BR-07, BR-08, BR-18 | Rencana F4 ([rencana/2026-12-13-kehadiran-poin.md](rencana/2026-12-13-kehadiran-poin.md)): T1-T7 selesai s.d. `168668f` (1282 tes lulus, lint 0, build sukses). Tandai hadir + konfirmasi (`/api/events/:id/attendance`), ledger `point_transactions`, poin di Profil Saya, leaderboard `/leaderboard`. Belum diuji di browser; migrasi belum dijalankan ke DB mana pun. Update 2026-12-13 (v3): [ada] di `main` (PR #11, `8dab262`); uji browser dan status migrasi/deploy prod: belum diketahui |
| 4 | Pengacakan tim generik | [ada] | BR-19 | Berbasis config (`/` dan `/results`). Update 2026-12-13 (F5a): `/results` khusus hasil generik; menu Results untuk member dibahas di rencana penutupan drawing (T3). Update 2026-12-13: menu Results disembunyikan untuk member ([keputusan](keputusan/2026-12-13-menu-results-member.md)). Update 2026-12-13: `/results` khusus admin (route `adminOnly`) |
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
   **Update 2026-12-13 (agen utama, `58a4b5f`): teratasi di `main`.** `main` kini berisi F2 (PR #4, #5) dan perbaikan bundel (PR #6, termasuk `e27b566`); `origin/main` sudah di-merge ke `feat/event-f3`.
9. Migrasi F3 `20261213090000_event_registration` (DROP NOT NULL pada kolom event/peserta) wajib diuji pemilik di Neon dev + snapshot produksi sebelum merge.
   Update 2026-12-13: F3 selesai di branch (1018 tes lulus). Checklist deploy F3 (rincian di `rencana/2026-12-12-pendaftaran-event.md`):
   1. Cek `DATABASE_URL` deploy memakai koneksi direct Neon (bukan host `-pooler`), atau tambahkan `directUrl` + env `DIRECT_URL` bersamaan (lihat no. 10).
   2. Snapshot Neon produksi; uji migrasi di Neon dev dan branch dari snapshot (event lama `jenis='football'`, `nilai_poin=0`, peserta `didaftarkan_oleh='admin'`).
   3. Uji penguncian: dua pendaftaran bersamaan di Neon dev (di tes hanya mock).
   4. Uji manual: daftar/batal, posisi penuh, batas daftar, admin pindah posisi, non-football.
   5. PR ke `main`; pemilik yang merge.
   Update 2026-12-13 (v2): F3 sudah di-merge ke `main` (PR #7, `2866fb8`). `vercel.json` `buildCommand` menjalankan `prisma migrate deploy`,
   jadi migrasi `20261213090000_event_registration` jalan saat build Vercel dari `main`; apakah sudah terdeploy: belum diketahui.
   Checklist 1-4 di atas belum dicentang dan menunggu pemilik (lakukan snapshot sebelum build berikutnya bila belum).
10. (2026-12-13, temuan reviewer F3) `schema.prisma` tidak punya `directUrl`. Bila `DATABASE_URL` deploy memakai pooler Neon, `prisma migrate deploy` (otomatis saat merge) dan `SELECT ... FOR UPDATE` dalam transaksi bisa bermasalah. Status `DATABASE_URL` deploy: belum diketahui; perlu dicek pemilik.
   Update 2026-12-13: ditindaklanjuti di [rencana/2026-12-13-migrasi-deploy-aman.md](rencana/2026-12-13-migrasi-deploy-aman.md) (T0 pra-cek host `-pooler`, `DIRECT_URL` untuk migrasi; menunggu persetujuan). Pooler saat runtime (`FOR UPDATE`) di luar cakupan rencana itu.
   Update 2026-12-13 (branch `feat/migrasi-deploy-aman`, belum di-merge): migrasi Vercel Production kini lewat script `vercel-build` yang memakai `DIRECT_URL` bila ada (fallback `DATABASE_URL` + peringatan, log menulis `pooler: ya/tidak`); `DIRECT_URL` Production belum diisi (T0, pemilik). Pooler saat runtime (`FOR UPDATE`) tetap di luar cakupan ([rencana](rencana/2026-12-13-migrasi-deploy-aman.md)).
   Update 2026-12-13: branch tersebut sudah di-merge (PR #18, #19). Sumber migrasi Production (`DIRECT_URL` atau fallback `DATABASE_URL`) belum diketahui sampai pemilik melaporkan T0 (d) dan log build Production.
11. (2026-12-13) Zona waktu: form event lama menyimpan jam WIB sebagai UTC, sehingga event lama kini tampil +7 jam; event lama dengan jam tengah malam UTC menutup pendaftaran pukul 07:00 WIB. Menunggu keputusan pemilik: koreksi data sekali jalan atau dibiarkan.
12. (2026-12-13) Pertanyaan terbuka F3 lain untuk pemilik: admin tidak terikat status/batas daftar (hanya kuota); `POST/DELETE /registration` pada event draft membalas 409 (membocorkan keberadaan draft, saran 404); simpan event berhasil tetapi config gagal bisa membuat event ganda saat simpan ulang.
13. (2026-12-13) F4: migrasi menambah FK `RESTRICT` dari `point_transactions` ke `players`/`events`; event/pemain yang sudah punya poin tidak bisa dihapus (409). Checklist deploy F4 di `rencana/2026-12-13-kehadiran-poin.md`.
   Update 2026-12-13: hapus pemain adalah soft delete, jadi tidak terdampak. Rollback F4: kode boleh dikembalikan, skema dibiarkan; jangan drop `point_transactions` (kode pra-F4 membalas 500 saat hapus event yang punya ledger).
14. **(2026-12-13, temuan reviewer F4, PENTING) Migrasi saat build Preview.** `vercel.json` `buildCommand` dan `backend/package.json` `postinstall`/`build` menjalankan `prisma migrate deploy` di setiap build. Bila env Preview di Vercel memakai `DATABASE_URL` produksi, push branch (sebelum merge) sudah memigrasi produksi. Migrasi F2/F3 mungkin sudah jalan ke produksi saat branch-nya di-push: belum diketahui. Pemilik perlu mengecek env Preview sebelum push `feat/points-f4` berikutnya (checklist deploy F4 no. 6).
   Update 2026-12-13: insiden deploy PR #16 gagal (dugaan, belum terbukti: tabrakan advisory lock P1002 antar build bersamaan; PR #15 dan #16 di-merge berselang sekitar 3 menit). Usulan perbaikan: migrate hanya saat `VERCEL_ENV=production` lewat script `vercel-build`, `postinstall` tanpa migrate, hapus `buildCommand` `vercel.json` ([rencana](rencana/2026-12-13-migrasi-deploy-aman.md), menunggu izin pemilik).
   Update 2026-12-13 (branch `feat/migrasi-deploy-aman`, `cdc7022` + perbaikan review belum di-commit; izin pemilik 2026-12-13): `buildCommand` dihapus dari `vercel.json`, `postinstall` hanya `prisma generate`, migrasi hanya saat `VERCEL_ENV=production` lewat `vercel-build`; Preview melewati migrasi. Berlaku setelah merge. Syarat merge: log build Preview memuat `vercel-build: skip migrate (VERCEL_ENV=preview)`; setelah merge log Production harus memuat `vercel-build: migrate deploy (sumber: ...)`. Belum terverifikasi bahwa builder `@vercel/node` memanggil `vercel-build`. `build` (Render) masih migrate. Env Preview vs Production: belum diketahui (T0).
   Update 2026-12-13: sudah di-merge ke `main` (PR #18 `46999b7`, PR #19 `8c1da4b`, perbaikan review di-commit `a650ea3`); berlaku untuk build Production berikutnya. Prod hidup (`/` dan `/api/config/formations` 200, dicek sesi utama setelah PR #18). Hasil T4 (log Preview) belum diketahui; baris `vercel-build: migrate deploy (sumber: ...)` di log Production belum dikonfirmasi pemilik. `CLAUDE.md` bagian Perintah dan `backend/.env.example` (`DIRECT_URL`) diselaraskan di branch `docs/claude-md-migrasi` (belum di-commit).
15. (2026-12-13) Aturan kunci setelah konfirmasi kehadiran (tanggal/status dikunci, hapus peserta terbatas, drawing ulang dibiarkan) diambil Claude sebagai default aman; menunggu konfirmasi pemilik ([keputusan](keputusan/2026-12-13-kunci-setelah-konfirmasi.md)). Migrasi F4 tanpa `lock_timeout`: deploy di jam sepi.
16. (2026-12-13) F5a di branch `feat/teams-f5a` stacked dari `feat/points-f4`: branch membawa migrasi F4, jadi risiko no. 14 (env Preview Vercel) juga berlaku saat push F5a. `save-teams` berubah perilaku: status `draft`/`open` -> `closed` (bukan lagi `completed`).
17. (2026-12-13, F5a) Event football lama dengan `formasi` null/tidak dikenal kini ditolak 400 saat randomize dan simpan tim (kapasitas dari formasi, sama dengan kuota). Jumlahnya di DB: belum diketahui; cek dengan query read-only di DB dev (checklist deploy F5a di `rencana/2026-12-13-drawing-jadwal-statistik.md`). Cek juga `team_assignments` dengan posisi non-standar dan jumlah warna aktif vs `jumlahTim` maksimum.
18. (2026-12-13, F5a) Simpan tim pada event `draft` membuat event terlihat member (status -> `closed`); UI memberi dialog peringatan. Empat aturan simpan tim diambil Claude sebagai default, menunggu pemilik ([keputusan](keputusan/2026-12-13-aturan-simpan-tim.md)).
19. (2026-12-14) F5b dan link dokumentasi di `main` (PR #21, #22) tanpa bukti migrasi di DB prod. Bila migrasi `20261215090000_pertandingan_statistik` belum diterapkan, endpoint lama yang membaca tabel F5b (`/api/me/profile`, ubah/hapus event, `save-teams`, hapus peserta) membalas 500 (rencana F5b Risiko no. 5). Pemilik perlu mengecek log build Production (`vercel-build: migrate deploy ...`) dan status Render.
20. (2026-12-14) Rate limit login: bila kode ter-deploy sebelum migrasi `20261217090000_login_attempts`, limiter fail-open (login jalan tanpa limit). Kunci per username memungkinkan DoS kunci akun (diterima pemilik, Q3). Jaringan laptop ke GitHub/Vercel sering putus (timeout port 443), jadi push/PR dan cek prod bisa tertunda.
   Update 2026-12-14: rate limit di `main` (PR #24 `38f9343`). Penerapan migrasi di DB prod belum terbukti; selama belum terbukti, anggap limit mungkin belum aktif di prod (fail-open).
21. (2026-12-14) Bagian A HTM + status bayar menambah kolom ke tabel lama `events` dan `event_participants`. Bila kode bagian A ter-deploy sebelum migrasi `20261218090000_htm_pembayaran_peserta`, semua endpoint event/peserta/kuota/profil/drawing 500 (P2022). Migrasi belum diuji di DB dev (P1001).
   Update 2026-12-14: bagian A di `main` (PR #26 `67753a6`); penerapan migrasi di DB prod belum terbukti (log build Production). Bagian B menambah satu kolom lagi (`event_participants.pot_untuk_event`, migrasi `20261219090000_pot_untuk_event`) dengan risiko yang sama; DB Preview wajib dimigrasi sebelum Preview PR B diuji.
22. (2026-12-14, bagian B) `POST /api/events/:id/randomize` (pratinjau) tidak diblokir server saat event sudah punya pertandingan (perilaku lama; `save-teams` tetap 409), dan `pot` di tim tersimpan dihitung dari pot sekarang, bukan pot saat drawing. UI T8 diharapkan menonaktifkan acak/ubah pot saat ada pertandingan.
   Update 2026-12-14: T8 menonaktifkan acak, ubah pot, dan pengaturan tim saat event punya pertandingan, juga saat status pertandingan gagal dimuat (server tetap tidak memblokir pratinjau). Status pertandingan hanya dibaca saat halaman dimuat (review B no. 8, dicatat saja). Review B no. 1: migrasi `20261219090000_pot_untuk_event` wajib diuji di Postgres sebelum merge (risiko P2022 seperti no. 21).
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
| [rencana/2026-12-12-pendaftaran-event.md](rencana/2026-12-12-pendaftaran-event.md) (F3) | disetujui 2026-12-12 | T1-T8 belum dimulai; branch `feat/event-f3` (di atas `feat/member-f2`); migrasi `20261213090000_event_registration` wajib diuji pemilik sebelum merge. Update 2026-12-13: T1-T8 selesai (s.d. `01f49fc`, 1018 tes lulus); menunggu checklist deploy F3 (Risiko no. 9), pertanyaan terbuka (a)-(d), dan PR ke `main` |
| [rencana/2026-12-13-drawing-jadwal-statistik.md](rencana/2026-12-13-drawing-jadwal-statistik.md) (F5a) | F5a disetujui 2026-12-13; F5b/F5c usulan | F5a T1-T7 selesai (`aa64523`, `4ed9c76`, `fb19223`, `1eb8ee5`, `66a34ce`; 1435 tes lulus); branch `feat/teams-f5a` stacked dari `feat/points-f4`; menunggu merge F4, checklist deploy F5a, uji browser, keputusan aturan simpan tim, lalu PR |
| [rencana/2026-12-13-kehadiran-poin.md](rencana/2026-12-13-kehadiran-poin.md) (F4) | disetujui 2026-12-13 | T1-T7 belum mulai; branch `feat/points-f4` (dari `main` = `3144ae8`); migrasi aditif (`point_transactions`, kolom kehadiran) wajib diuji pemilik di Neon dev + snapshot produksi sebelum merge. Update 2026-12-13: T1-T7 selesai (s.d. `168668f`, 1282 tes lulus); menunggu uji browser, checklist deploy F4 (Risiko no. 13-15), dan PR ke `main` |
| [rencana/2026-12-13-penutupan-drawing-event.md](rencana/2026-12-13-penutupan-drawing-event.md) (penutupan drawing per event) | menunggu (2026-12-13) | T1-T6 belum mulai; temuan lama drawing 1-4 sudah ditangani F5a (PR #12); tanpa migrasi; PER-FITUR v4 sudah disusun. Update 2026-12-13: T3 bagian menu selesai (di `feat/sidebar-menu`); `if (i < 7)` masih terbuka. Update 2026-12-13: route `/results` `adminOnly` selesai; sisa `if (i < 7)` + cabang member mati di `ResultsPage.jsx` |
| [rencana/2026-12-13-sidebar-menu.md](rencana/2026-12-13-sidebar-menu.md) (UI sidebar) | disetujui 2026-12-13 | T1-T4 selesai di `feat/sidebar-menu` (di-stage); menunggu uji login sungguhan, commit, PR, dan merge oleh manusia. Update 2026-12-13: T1-T4 di-commit `fec336f`; T5 (menu Results disembunyikan untuk member) selesai, belum di-commit. Update 2026-12-13: T5 di-commit `29eeaa5`; T6 route `/results` `adminOnly` selesai, belum di-commit | Update 2026-12-13: T6 di-commit `f540a0b`; PR #15 dan #16 di-merge dan live di prod
| [rencana/2026-12-13-migrasi-deploy-aman.md](rencana/2026-12-13-migrasi-deploy-aman.md) (migrasi deploy aman) | disetujui sebagian 2026-12-13 (`CLAUDE.md` belum diizinkan) | T1-T3 selesai (`cdc7022`), T5 review selesai (perbaikan belum di-commit), 1470 tes lulus; menunggu T0 dan T4 (pemilik), sisa T6 (`CLAUDE.md`, `.env.example`), PR dan merge oleh manusia. Update 2026-12-13: di-merge PR #18 (`46999b7`) dan PR #19 (`8c1da4b`, perbaikan review `a650ea3`); T6 `CLAUDE.md` + `.env.example` diubah di branch `docs/claude-md-migrasi` (belum di-commit); terbuka: T0, hasil T4, konfirmasi log Production |
| [rencana/2026-12-13-pertandingan-f5b.md](rencana/2026-12-13-pertandingan-f5b.md) (F5b jadwal, skor, statistik, MOTM) | menunggu (usulan 2026-12-13). Update 2026-12-13: **disetujui** pemilik | T1-T7 belum mulai; migrasi aditif `pertandingan_statistik` (3 tabel baru); pemilik perlu menjawab Q1-Q13 dan K1-K2 (konfirmasi keputusan aturan simpan tim dan kunci setelah konfirmasi no. 7); syarat merge: snapshot Neon prod, uji migrasi di dev + branch Neon dari snapshot, bukti log Production `vercel-build: migrate deploy`. Update 2026-12-13: Q1-Q13 dan K1-K2 dijawab (semua default); keputusan aturan simpan tim dan kunci setelah konfirmasi diterima; T1 sedang dikerjakan api-dev di `feat/pertandingan-f5b` (SQL migrasi offline via `prisma migrate diff`; penerapan ke DB dev oleh pemilik). Update 2026-12-13: T1 (`a8f01bb`) dan T2 (`faeeffa`, lokal, belum di-push) selesai; 1727 tes lulus; status fitur tetap [rencana] sampai merge; risiko: endpoint lama membaca tabel F5b (500 bila migrasi belum diterapkan). Update 2026-12-13: T3 + perbaikan temuan 1-4 + I3 selesai (belum di-commit; 2056 tes lulus); migrasi diterapkan di DB dev; T4/T5 berjalan. Update 2026-12-14: uji DB dev 19/19 lulus (temuan timeout transaksi U1); T4/T5 selesai (belum di-commit, belum uji browser); T6 berjalan. Update 2026-12-14: T6 selesai + perbaikan S2/S3/R1/R3/R4 (2082 tes lulus); commit `4e70968`, push gagal; menunggu keputusan `tglEvent`/P1, uji browser, T7, syarat merge. **Update 2026-12-14: di-merge pemilik (PR #21 `61721d9`)**; syarat merge yang belum terbukti tetap terbuka |
| [rencana/2026-12-14-link-dokumentasi-event.md](rencana/2026-12-14-link-dokumentasi-event.md) (link dokumentasi event) | disetujui 2026-12-14 | T1-T5 selesai (`4e1f0b5`, `b7dbc6e`; 2538 tes lulus); di-merge pemilik (PR #22 `c2260bc`); terbuka: uji browser, migrasi + uji DB dev (P1001), bukti migrasi prod |
| [rencana/2026-12-14-rate-limit-login.md](rencana/2026-12-14-rate-limit-login.md) (rate limit login) | disetujui 2026-12-14 (semua default Q1-Q14) | Branch `feat/rate-limit-login` dari `c2260bc`; T1 dan T2 selesai 2026-12-14 (belum di-commit; uji DB dev tertunda P1001); T3 dan T4 berjalan; T5-T6 belum. Update 2026-12-14: T3, T4, T5 selesai, temuan wajib diperbaiki (2680 tes lulus); temuan no. 3-5 menunggu pemilik; uji Neon `dev` dan uji browser tertunda; belum di-commit. **Update 2026-12-14: di-merge pemilik (PR #24 `38f9343`, commit `ed014ec`)**; syarat merge no. 1-7 belum terverifikasi |
| [rencana/2026-12-14-form-event-htm-bayar.md](rencana/2026-12-14-form-event-htm-bayar.md) (form event ringkas, HTM, status bayar + catatan) | **usulan, menunggu pemilik (Q1-Q16)**. Update 2026-12-14: **disetujui** (semua default Q1-Q16) | Update 2026-12-14: T6 selesai di `feat/form-event-ringkas` (commit `6c43e40`, belum PR, belum uji browser; review tanpa temuan wajib); T1-T5, T7-T10 belum mulai. Semula: T1-T10 belum mulai; 2 migrasi ALTER tabel lama (`events`, `event_participants`); urutan usulan: T6 (form, tanpa backend) -> PR A (HTM + bayar) -> PR B (pot + warna di Drawing Tim), setelah PR rate limit di-merge. **Update 2026-12-14: T6 di `main` (PR #25 `64d4cfd`)**; bagian A di `feat/htm-bayar-peserta`: T1 selesai (belum di-commit, migrasi belum diuji di DB dev, P1001), T2 berjalan. Update 2026-12-14: T1-T5 selesai (belum di-commit; 3020 tes lulus), kecuali uji DB dev dan uji browser; T7-T10 belum. **Update 2026-12-14: bagian A di `main` (PR #26 `67753a6`)**, verifikasi prod tertunda; bagian B di `feat/drawing-pot-event`: T7 selesai (belum di-commit, 3152 tes lulus), T8 dan tes celah T9 berjalan. Update 2026-12-14: T7-T9 dan perbaikan selesai (belum di-commit; 3297 tes lulus; lint/build lulus); belum: uji migrasi di Neon `dev` (P1001, wajib sebelum merge), uji browser, commit/PR B; T10 tersisa usulan `CLAUDE.md`. **Update 2026-12-14: T10 selesai** (pembaruan `CLAUDE.md` disetujui pemilik, diterapkan sesi utama di `feat/drawing-pot-event`, belum di-commit, ikut PR B); T1-T10 selesai. **Update 2026-12-14: T1-T10 selesai; bagian A (PR #26 `67753a6`) dan B (PR #27 `53ddeec`) di `main`**; rencana selesai kecuali verifikasi prod (migrasi di Neon `dev` P1001, log build Production, snapshot, Preview, Render, uji browser) |
| [rencana/2026-12-14-riwayat-event.md](rencana/2026-12-14-riwayat-event.md) (riwayat event: pencarian, paginasi, halaman detail; 3.1.8) | **disetujui 2026-12-14** (semua default Q1-Q12; koreksi: semula tertulis "usulan, menunggu") | Branch `feat/riwayat-event` dari `main` `53ddeec`; tanpa migrasi dan tanpa route baru. Update 2026-12-14: T1-T6 selesai (belum di-commit, 3540 tes lulus); terbuka: DB dev (P1001), uji browser, PR |

Update 2026-12-12: F1 di-merge ke `main` (PR #1, #2); F2 di-merge ke `main` lewat PR #4 tanpa `e27b566` (lihat Risiko no. 8).
Update 2026-12-13: F2 lengkap di `main` (PR #5) beserta perbaikan bundel (PR #6); baris F1 dan F2 di tabel ini tetap sebagai riwayat.

Update 2026-12-13: F3 selesai di branch `feat/event-f3`; berikutnya F4.

Update 2026-12-13: F4 selesai di branch `feat/points-f4` (`1de4ca6` s.d. `168668f`), belum di-merge.

Update 2026-12-13: F3 sudah di `main` (PR #7). Rencana F4 (kehadiran, poin, leaderboard) disetujui pemilik 2026-12-13; dikerjakan di branch `feat/points-f4`.

Update 2026-12-13 (v2): F1, F2, F3 semuanya sudah di `main` (F3: PR #7 `2866fb8`; `origin/main` = `f5d80a4`). Rencana aktif berikutnya:

| Rencana | Status persetujuan | Progres |
| --- | --- | --- |
| F3 [rencana/2026-12-12-pendaftaran-event.md](rencana/2026-12-12-pendaftaran-event.md) | disetujui 2026-12-12 | Di `main` (PR #7); tersisa checklist deploy F3 dan pertanyaan (a)-(d), menunggu pemilik |
| F4 kehadiran dan poin + leaderboard | belum ada file rencana (sedang direncanakan perencana, 2026-12-13) | Belum dimulai; pertanyaan Q1 aturan poin masih terbuka (PER-FITUR bagian 5) |

Update 2026-12-13 (v3): baris F4 di tabel atas sudah usang. F4 [rencana/2026-12-13-kehadiran-poin.md](rencana/2026-12-13-kehadiran-poin.md)
di `main` lewat PR #11 (`8dab262`); Q1-Q4 terjawab. Tersisa: uji browser, checklist deploy F4 (Risiko no. 13-15), dan keputusan
kunci setelah konfirmasi (menunggu pemilik). Status deploy prod: belum diketahui.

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
11. [keputusan/2026-12-13-waktu-pemberian-poin.md](keputusan/2026-12-13-waktu-pemberian-poin.md): F4 (Q1), poin setelah admin konfirmasi kehadiran, bukan saat daftar.
12. [keputusan/2026-12-13-leaderboard.md](keputusan/2026-12-13-leaderboard.md): F4 (Q2), semua member boleh lihat; semua waktu + per tahun; hanya pemain aktif; tanpa `noHp`; seri = rank sama.
13. [keputusan/2026-12-13-poin-event-lama.md](keputusan/2026-12-13-poin-event-lama.md): F4 (Q3), tanpa poin retroaktif otomatis; admin konfirmasi per event.
14. [keputusan/2026-12-13-bonus-poin-manual.md](keputusan/2026-12-13-bonus-poin-manual.md): F4 (Q4), bonus poin manual ditunda; ledger mendukung `jenis = 'manual'`.
15. [keputusan/2026-12-13-kunci-setelah-konfirmasi.md](keputusan/2026-12-13-kunci-setelah-konfirmasi.md): F4, data yang dikunci setelah konfirmasi kehadiran; diusulkan (default aman oleh Claude), menunggu pemilik.
16. [keputusan/2026-12-13-aturan-simpan-tim.md](keputusan/2026-12-13-aturan-simpan-tim.md): F5a, simpan tim pada draft boleh dengan dialog (draft jadi terlihat member), body tanpa pemain ditolak, posisi di body bebas, hapus peserta menghapus penugasan tim; diusulkan, menunggu pemilik. Lihat juga keputusan F5a status setelah simpan, cadangan, dan branch stacked di [keputusan/](keputusan/README.md).
17. [keputusan/2026-12-13-menu-results-member.md](keputusan/2026-12-13-menu-results-member.md): menu "Results" disembunyikan untuk member (menu member 4 item); route `/results` `adminOnly` belum diputuskan (update 2026-12-13: diputuskan, `adminOnly`).
18. [keputusan/2026-12-14-link-dokumentasi-event.md](keputusan/2026-12-14-link-dokumentasi-event.md): link dokumentasi hanya `https`, maks. 20 per event, admin menulis, member melihat (Q1-Q11).
19. [keputusan/2026-12-14-rate-limit-login.md](keputusan/2026-12-14-rate-limit-login.md): rate limit login lewat tabel DB `login_attempts`, ambang `ui`/`ip`/`u`, 429 generik, fail-open, reset password membuka kunci (Q1-Q14).
