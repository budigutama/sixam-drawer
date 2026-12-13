# Rencana: Migrasi database lebih aman saat deploy

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana (dicatat dokumentator) |
| Rujukan | Non-fungsional (operasional deploy); tidak menambah BR/FR. Terkait README Risiko no. 10 dan 14, checklist deploy F3 no. 1 ([rencana F3](2026-12-12-pendaftaran-event.md)), checklist deploy F4 |
| Pemicu | Insiden deploy Vercel PR #16 gagal (2026-12-13), lihat bagian Insiden |
| Branch dokumen | `docs/rencana-migrasi-deploy` (= `origin/main` `7a8a6d9`); branch kerja kode: belum ditentukan |
| Status persetujuan | **menunggu** persetujuan pemilik. Rencana mengubah `vercel.json` dan script `backend/package.json`; `CLAUDE.md` melarang mengubah konfigurasi deploy tanpa izin |
| Update status (2026-12-13) | **disetujui sebagian** oleh pemilik 2026-12-13: boleh ubah `vercel.json` (hapus `buildCommand`), `postinstall`, dan menambah script `vercel-build` (wajib agar migrasi prod tetap jalan). `CLAUDE.md` **belum diizinkan**. Branch kerja kode: `feat/migrasi-deploy-aman` (dari `origin/main` `7a8a6d9`) |
| Update status (2026-12-13, lanjutan) | Kode **di `main`**: PR #18 (`cdc7022`, merge `46999b7`) dan PR #19 (`a650ea3` perbaikan review, merge `8c1da4b`) sudah di-merge. Prod hidup: `/` dan `/api/config/formations` membalas 200 (dicek sesi utama setelah PR #18). Izin pemilik 2026-12-13 untuk `CLAUDE.md` bagian Perintah dan `DIRECT_URL` di `backend/.env.example`: diubah sesi utama di branch `docs/claude-md-migrasi` (dari `origin/main` `8c1da4b`), belum di-commit. Masih terbuka: T0 (dashboard), konfirmasi log build Production, T4 |
| Migrasi Prisma | tidak ada migrasi baru |
| Catatan salinan | File ini disalin dari `origin/docs/rencana-migrasi-deploy` ke branch `feat/migrasi-deploy-aman` lalu diperbarui (2026-12-13). File yang sama ada di kedua branch: saat merge, simpan versi ini (lebih baru) |

## Insiden pemicu (2026-12-13)

| No | Fakta | Sumber |
| --- | --- | --- |
| 1 | PR #15 (`75a5020`, 22:16 +0700) dan PR #16 (`7a8a6d9`, 22:19 +0700) di-merge berselang sekitar 3 menit | `git log` |
| 2 | PR #16 hanya mengubah `frontend/src/App.jsx`, `backend/public/` (bundel `index-D1hsqd23.js` -> `index-D2oSOXRZ.js`), dan `docs/` | `git diff --stat 75a5020 7a8a6d9` |
| 3 | Deploy Vercel untuk PR #16 gagal; pemilik menekan Redeploy tanpa perubahan dan berhasil | laporan pemilik lewat sesi utama |
| 4 | Prod kini menyajikan `index-D2oSOXRZ.js` (= `main` `7a8a6d9`); sebelumnya `index-D1hsqd23.js` (PR #15) | diverifikasi sesi utama |
| 5 | Log error build gagal tidak terlihat. Baris yang terlihat hanya peringatan: (a) `builds` di `vercel.json` membuat Build Settings dashboard tidak berlaku; (b) `engines` node `>=18.0.0` akan auto-upgrade; (c) `npm warn Unknown env config "cache-dir"` (sumber tidak ditemukan di `.npmrc`/env Windows di laptop; tidak berbahaya) | laporan sesi utama |
| 6 | Penyebab: **belum diketahui**. Dugaan (belum terbukti): tabrakan advisory lock `prisma migrate deploy` (P1002) antar build yang berjalan bersamaan | perencana |

Dampak: PR #15 dan #16 (sidebar, menu Results disembunyikan untuk member, route `/results` `adminOnly`) sudah live di prod sejak redeploy 2026-12-13.

## Fakta konfigurasi (terverifikasi dari repo `7a8a6d9`)

| No | File | Isi relevan |
| --- | --- | --- |
| 1 | `vercel.json` (root) | `buildCommand`: `cd backend && npm install && npx prisma generate && npx prisma migrate deploy`; `builds` legacy `@vercel/node` untuk `backend/server.js`; semua route ke `backend/server.js` |
| 2 | `backend/vercel.json` | `builds` `server.js` dengan `@vercel/node`, tanpa `buildCommand` |
| 3 | Root Directory proyek Vercel | **belum diketahui**; menentukan `vercel.json` mana yang aktif |
| 4 | `backend/package.json` | `postinstall` dan `build` sama-sama `npx prisma generate && npx prisma migrate deploy`; `engines.node` `>=18.0.0` |
| 5 | `render.yaml` | `rootDir: backend`, build `npm install && npm run build`, DB Render sendiri (`team-drawer-db`) |
| 6 | `backend/prisma/schema.prisma` | `datasource db` hanya `url = env("DATABASE_URL")`, tanpa `directUrl` |
| 7 | Migrasi terakhir di repo | `20261214090000_points_attendance` (F4) |

Akibat no. 1 + 4: satu build Vercel bisa menjalankan `prisma migrate deploy` lebih dari sekali (lewat `postinstall` saat `npm install`, lalu lagi di `buildCommand`), dan setiap build Preview ikut migrasi ke DB di env Preview (README Risiko no. 14). Berapa kali migrate jalan per build: belum diketahui (T0).

### Konfigurasi setelah perubahan (branch `feat/migrasi-deploy-aman`, 2026-12-13)

| No | File | Isi sekarang |
| --- | --- | --- |
| 1 | `vercel.json` (root) | `buildCommand` dihapus; `builds` `@vercel/node` dan `routes` tetap (`cdc7022`) |
| 2 | `backend/vercel.json` | tidak berubah (tanpa `buildCommand`) |
| 3 | `backend/package.json` | `postinstall`: `npx prisma generate`; `vercel-build`: `node scripts/vercel-build.js` (baru); `build` tetap `prisma generate && prisma migrate deploy` (dipakai Render, tidak disentuh) |
| 4 | `backend/scripts/vercel-build.js` | Fungsi murni `planMigration(env)`: `VERCEL_ENV=production` -> `prisma generate` lalu `migrate deploy` dengan `DATABASE_URL` anak proses = `DIRECT_URL` bila ada, selain itu `DATABASE_URL` + peringatan; selain production -> skip, exit 0; `VERCEL=1` tanpa `VERCEL_ENV` -> exit 1; kedua URL kosong di production -> exit 1. Prisma dijalankan lewat `process.execPath` + `require.resolve("prisma/build/index.js")` tanpa shell; hanya `error.code`/signal yang dicatat; URL tidak pernah dicetak |
| 5 | `.github/workflows/ci.yml` | hanya komentar diperbarui (CI tetap `npm ci --ignore-scripts` + `prisma generate`) |
| 6 | `backend/tests/vercelBuild.test.js` | tes baru untuk `planMigration`, `main`, `createRunPrisma` |
| 7 | `schema.prisma`, `render.yaml`, `backend/.env.example`, `CLAUDE.md` | tidak berubah (`.env.example` belum memuat `DIRECT_URL`) |

Update 2026-12-13 (branch `docs/claude-md-migrasi`, belum di-commit): `CLAUDE.md` bagian Perintah kini menulis `npm install` biasa (`postinstall` hanya `prisma generate`), migrasi Vercel hanya lewat `vercel-build` saat `VERCEL_ENV=production` dengan `DIRECT_URL` bila ada, Preview/lokal tidak migrate, Render masih migrate lewat script `build`, dan larangan menjalankan `npm run build` di `backend/` lokal. `backend/.env.example` menambah komentar `# DIRECT_URL=` (khusus deploy Vercel Production, kosongkan di lokal). `schema.prisma` dan `render.yaml` tetap tidak berubah.

Pesan penanda di log build (dari `main()` di script):

| Kondisi | Baris log | Exit |
| --- | --- | --- |
| Preview / lokal | `vercel-build: skip migrate (VERCEL_ENV=preview)` / `(VERCEL_ENV=tidak ada)` | 0 |
| Production | `vercel-build: migrate deploy (sumber: DIRECT_URL\|DATABASE_URL, pooler: ya\|tidak\|tidak diketahui)` + `PERINGATAN ...` bila ada | kode exit prisma |
| `VERCEL=1` tanpa `VERCEL_ENV` | `vercel-build: ERROR VERCEL_ENV tidak tersedia saat build; aktifkan 'Automatically expose System Environment Variables' ...` | 1 |
| Production tanpa URL | `vercel-build: ERROR DIRECT_URL dan DATABASE_URL tidak diset; ...` | 1 |

## Tujuan

1. Migrasi hanya berjalan sekali per build, dan hanya untuk build Production (`VERCEL_ENV=production`).
2. Migrasi memakai koneksi direct Neon (`DIRECT_URL`) bila tersedia; fallback `DATABASE_URL` dengan peringatan.
3. Build Preview tidak pernah memigrasi DB.
4. Pesan penanda di log build selalu terlihat (jalan / dilewati), tanpa mencetak URL atau kredensial.

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T0 | Pra-cek dashboard Vercel/Neon: (a) Root Directory; (b) `DATABASE_URL` Preview vs Production, apakah host `-pooler`; (c) log build: berapa kali migrate jalan per build dan error asli PR #16; (d) siapkan `DIRECT_URL` Production dari Neon; (e) snapshot Neon produksi | manusia (pemilik) | tidak ada file | hasil dilaporkan ke sesi utama, dicatat dokumentator (tanpa URL/kredensial) |
| T1 | Script `backend/scripts/vercel-build.js` + script npm `"vercel-build"`: `prisma generate`; `migrate deploy` hanya bila `VERCEL_ENV=production`; pakai `DIRECT_URL` bila ada, fallback `DATABASE_URL` + peringatan; tidak pernah mencetak URL; exit code diteruskan. Logika keputusan di fungsi murni `planMigration` | api-dev | `backend/scripts/vercel-build.js` (baru), `backend/package.json`, `backend/tests/vercelBuild.test.js` (baru) | `cd backend && npm test` |
| T2 | `postinstall` hanya `npx prisma generate` (tanpa migrate) | api-dev | `backend/package.json` | `npm test`; `npm install --ignore-scripts` tetap jalan |
| T3 | Hapus `buildCommand` dari `vercel.json` root (**butuh izin pemilik**) | api-dev | `vercel.json` | review diff; build Preview (T4) |
| T4 | Verifikasi build Preview lewat log: pesan "migrasi dilewati" terlihat, tidak ada migrate | manusia + sesi utama | tidak ada file | log build Preview Vercel |
| T5 | Review (keamanan: tidak ada URL di log; exit code; urutan generate/migrate) | reviewer | semua file T1-T3 | `npm test`, lint, build |
| T6 | Dokumentasi: `CLAUDE.md` bagian Perintah (atas izin pemilik), komentar di `.github/workflows/ci.yml`, `DIRECT_URL` di `backend/.env.example`, checklist deploy F3 no. 1 | dokumentator (docs) + sesi utama (di luar `docs/`, atas izin) | `docs/`, `CLAUDE.md`, `.github/workflows/ci.yml`, `backend/.env.example` | baca ulang |

## Risiko

1. Bila builder `@vercel/node` (legacy `builds`) tidak memanggil script `vercel-build`, migrasi prod berhenti diam-diam. Mitigasi: pesan penanda wajib terlihat di log; PR ini tanpa migrasi baru, jadi build prod pertama setelah merge menjadi uji.
2. Build Preview tidak lagi migrasi: migrasi branch harus diuji manual di DB dev sebelum merge.
3. Dua build Production bersamaan (merge berdekatan, seperti PR #15 dan #16) masih bisa kena P1002. Mitigasi: jangan merge PR bermigrasi berdekatan; redeploy bila gagal.
4. Render tetap migrate lewat `npm run build` (`build` tidak diubah di rencana ini).
5. Pemakaian pooler saat runtime (transaksi + `SELECT ... FOR UPDATE`) di luar cakupan rencana ini (README Risiko no. 10).
6. Jangan menjalankan `vercel env pull` untuk Production (env produksi tidak boleh ada di laptop).

Update risiko 2026-12-13 (setelah T1-T3 dan review):

1. Risiko no. 1 tetap terbuka: reviewer cukup yakin (sedang-tinggi) `@vercel/node` memanggil script `vercel-build`, tetapi itu dari ingatan kode builder, **belum terverifikasi**. Karena itu T4 menjadi syarat merge.
2. Prisma sendiri mencetak host dan nama DB (bukan password) saat `migrate deploy` di log build; ini sudah terjadi sebelum perubahan. Script tidak mencetak URL.
3. Bila "Automatically expose System Environment Variables" mati di Vercel, `VERCEL_ENV` tidak ada: build kini gagal (exit 1) dengan pesan jelas, bukan diam-diam melewati migrasi.
4. Fallback `DATABASE_URL` (bila `DIRECT_URL` Production belum diisi) masih bisa memakai host pooler; log menulis `pooler: ya` + PERINGATAN.

Update risiko 2026-12-13 (setelah merge PR #18 dan #19):

1. Risiko no. 1 masih terbuka: prod hidup setelah PR #18, tetapi belum dikonfirmasi pemilik bahwa log build Production memuat `vercel-build: migrate deploy (sumber: ...)`. Tanpa konfirmasi itu, belum terbukti migrasi prod masih jalan; tidak ada migrasi baru di PR #18/#19, jadi belum ada dampak.
2. T4 (log Preview) dijadikan syarat merge, tetapi hasilnya belum diketahui per 2026-12-13.
3. Sumber migrasi Production (`DIRECT_URL` atau fallback `DATABASE_URL`) belum diketahui sampai T0 (d) dan log Production dilaporkan.

## Jawaban / default pertanyaan (2026-12-13)

| No | Jawaban |
| --- | --- |
| 1 | Izin pemilik 2026-12-13: `vercel.json`, `postinstall`, dan `vercel-build` **boleh**. `CLAUDE.md` **tidak diizinkan** (menunggu izin terpisah). Update 2026-12-13: izin terpisah diberikan pemilik untuk `CLAUDE.md` bagian Perintah dan `backend/.env.example` |
| 2 | Belum dijawab (T0 menunggu pemilik) |
| 3 | Belum dijawab |
| 4 | Default dipakai: `DIRECT_URL` lewat script, fallback `DATABASE_URL` + peringatan (bukan `directUrl` di `schema.prisma`) |
| 5 | Default dipakai: `render.yaml` tidak disentuh (`build` tetap migrate) |
| 6 | Default dipakai: Preview tanpa migrate |

## Pertanyaan terbuka (untuk pemilik)

1. Izin mengubah `vercel.json` (hapus `buildCommand`), `postinstall`, menambah `vercel-build`, dan memperbarui `CLAUDE.md` bagian Perintah?
2. Hasil T0 (Root Directory, env Preview vs Production, host `-pooler`, jumlah migrate per build, error asli PR #16).
3. Apakah migrasi F4 `20261214090000_points_attendance` sudah jalan di prod? Sesi utama: `/api/points/leaderboard` di prod membalas 401, jadi kode F4 jalan; keberadaan tabel `point_transactions` di DB prod: belum dibuktikan.
4. `DIRECT_URL` lewat script (rencana ini) atau `directUrl = env("DIRECT_URL")` di `schema.prisma`? Fallback ke `DATABASE_URL` sementara saja atau `DIRECT_URL` wajib?
5. Apakah Render (`render.yaml`) masih dipakai?
6. Apakah build Preview perlu migrate otomatis ke DB dev (bukan prod)?

## Checklist progres

- [x] Persetujuan pemilik (pertanyaan no. 1), 2026-12-13, sebagian: tanpa `CLAUDE.md`
- [ ] T0 pra-cek dashboard (pemilik): (a) Root Directory, (b) `DATABASE_URL` Preview vs Production + host `-pooler`, (c) error asli PR #16, (d) `DIRECT_URL` Production, (e) snapshot Neon produksi
- [x] T1 `vercel-build.js` + `planMigration` + tes (api-dev, `cdc7022`)
- [x] T2 `postinstall` hanya `prisma generate` (api-dev, `cdc7022`)
- [x] T3 hapus `buildCommand` dari `vercel.json` (api-dev, `cdc7022`, atas izin)
- [ ] T4 verifikasi Preview via log: harus memuat `vercel-build: skip migrate (VERCEL_ENV=preview)` (**syarat merge**). Update 2026-12-13: PR #18 dan #19 sudah di-merge; hasil cek log Preview belum diketahui (tidak dilaporkan ke dokumentator)
- [x] T5 review (reviewer): tanpa bug pasti; perbaikan review dikerjakan (belum di-commit per 2026-12-13): `VERCEL=1` tanpa `VERCEL_ENV` -> exit 1, spawn prisma tanpa shell, `generate` sebelum `migrate deploy`, tes tambahan. Update 2026-12-13: perbaikan di-commit `a650ea3` dan di-merge ke `main` lewat PR #19 (`8c1da4b`)
- [ ] T6 dokumentasi, sebagian: [x] `docs/`; [x] komentar `ci.yml` (`cdc7022`); [ ] `CLAUDE.md` bagian Perintah (menunggu izin); [ ] `DIRECT_URL` di `backend/.env.example` (menunggu)
  - Update 2026-12-13: [x] `CLAUDE.md` bagian Perintah dan [x] komentar `DIRECT_URL` di `backend/.env.example`, diubah sesi utama atas izin pemilik di branch `docs/claude-md-migrasi` (belum di-commit). T6 lengkap setelah branch ini di-commit dan di-merge
- [ ] Build Production pertama setelah merge: log harus memuat `vercel-build: migrate deploy (sumber: ...)`
  - Update 2026-12-13: PR #18 dan #19 sudah di-merge; prod hidup (`/` dan `/api/config/formations` 200, dicek sesi utama setelah PR #18). Baris `vercel-build: migrate deploy (sumber: ...)` di log build Production **belum dikonfirmasi pemilik**; selama itu Risiko no. 1 tetap terbuka

Hasil tes 2026-12-13: `npm test` backend 22 file, 1470 tes lulus (termasuk perbaikan review). Uji manual tanpa koneksi DB: `VERCEL_ENV=preview` -> skip, exit 0; tanpa env -> skip, exit 0; `VERCEL=1` tanpa `VERCEL_ENV` -> ERROR, exit 1.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Rencana dicatat (status menunggu), beserta insiden deploy PR #16 | dokumentator |
| 2026-12-13 | Disalin ke branch `feat/migrasi-deploy-aman`; status disetujui sebagian (tanpa `CLAUDE.md`); konfigurasi setelah perubahan, pesan penanda log, jawaban/default pertanyaan, update risiko; T1-T3 dan T5 dicentang, T6 sebagian | dokumentator |
| 2026-12-13 | Status lanjutan: PR #18 dan #19 di-merge; T6 `CLAUDE.md` + `.env.example` dicentang (branch `docs/claude-md-migrasi`); cek log Production dan T0 tetap terbuka | dokumentator |
