# Rencana: Rate limit percobaan login (Peta fitur 1.6)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Perencana | perencana (agen) |
| Rujukan | Peta fitur 1.6; BR-01; FSD R-05; usulan FR-08 baru |
| Status persetujuan | **disetujui** (pemilik, 2026-12-14; semua default Q1-Q14) |
| Branch | `feat/rate-limit-login` dari `origin/main` `c2260bc` (sudah memuat F5b PR #21 dan dokumentasi PR #22) |
| Migrasi | Ya, aditif: tabel baru `login_attempts`, tanpa ALTER tabel lama. Folder `20261217090000_login_attempts` (setelah `20261216090000_dokumentasi_event`) |

> Catatan sesi utama (2026-12-14): saat branch dibuat, F5b dan dokumentasi sudah di-merge ke `main`. Karena itu risiko urutan migrasi out-of-order dan larangan memakai Neon `dev` bersama di rencana awal tidak berlaku lagi: branch ini memuat semua migrasi sebelumnya, jadi `migrate dev` ke Neon `dev` hanya menerapkan migrasi yang belum ada (dokumentasi + login_attempts). Q12 dan Q13 disesuaikan di bawah.

## Tujuan

1. Membatasi tebakan password (brute force), password spraying, dan banjir permintaan ke `POST /api/login`, dengan batas yang berlaku di semua instance serverless Vercel dan di Render.
2. Saat batas terlampaui, server membalas 429 + `Retry-After` dengan pesan generik yang tidak membocorkan apakah username ada atau aktif.
3. Login yang sah tetap lancar: hitungan per username+IP direset setelah login berhasil; bila penyimpanan limiter bermasalah login tetap berjalan (fail-open, dicatat di log).
4. Tidak menyimpan IP atau username mentah; data hanya disimpan sebentar.

Di luar lingkup: CAPTCHA, 2FA, notifikasi email, rate limit endpoint lain (termasuk `POST /api/me/password`, Q11), WAF Vercel, perubahan `vercel.json`/`render.yaml`.

## Temuan kode

| No | Temuan | Lokasi | Akibat |
| --- | --- | --- | --- |
| 1 | Route login publik; gagal dibalas 200 `{ success: false }`; galat 500 | `backend/server.js` (route `POST /api/login`) | Limiter di route ini; kontrak lama dipertahankan; hanya 429 yang baru |
| 2 | `authService.login` memakai `findUnique({ where: { username } })` dan bcrypt ke hash dummy untuk username tidak dikenal (anti-enumerasi waktu) | `backend/services/authService.js` | Kunci limiter dihitung sebelum `findUnique`, sama untuk semua username; jalur waktu tidak diubah |
| 3 | `validateUsername`: trim, 3-32, `^[A-Za-z0-9._-]+$` | `backend/services/userService.js` | Kunci memakai username trim + huruf kecil |
| 4 | `resetPassword` admin | `userService.js`; `POST /api/users/:id/reset-password` | Titik membuka kunci login user (aman-gagal) |
| 5 | Tidak ada `trust proxy` atau paket rate limit | `server.js`, `backend/package.json` | IP dibaca eksplisit dari header proxy; opsi B tanpa dependency baru |
| 6 | CORS `origin: true` tanpa `exposedHeaders` | `server.js` | Kirim `retryAfter` di body + `exposedHeaders: ["Retry-After"]` |
| 7 | Vercel legacy builds `@vercel/node`; Render menjalankan `migrate deploy` di `build` | `vercel.json`, `render.yaml` | Memori proses tidak dibagi antar instance |
| 8 | `LoginPage.jsx` memperlakukan semua status selain sukses dan >= 500 sebagai "password salah"; tombol tidak dinonaktifkan saat kirim | `frontend/src/LoginPage.jsx` | 429 harus ditangani lebih dulu; tombol dinonaktifkan |
| 9 | `ERROR_MESSAGES`/`translateError` | `frontend/src/api.js` | Pesan 429 diterjemahkan |
| 10 | Tes memakai fake Prisma; `accessControl.test.js` dan `errorHandler.test.js` memanggil `/api/login` berkali-kali | `backend/tests/` | Fake Prisma perlu `$queryRaw`/`$executeRaw` yang mengembalikan "tidak terkunci" |
| 11 | Handler galat global `mapUnhandledError` sudah di `main` | `server.js` | Limiter berjalan di dalam route setelah body di-parse |

## Penyimpanan

Dipilih **opsi B: tabel DB `login_attempts`** (bukan in-memory yang tidak dibagi antar instance serverless, bukan Upstash/Redis yang menambah layanan dan secret). Volume login kecil, DB sudah wajib untuk login, dan semua instance memakai DB yang sama. Saat terkunci server lebih hemat karena tidak mencari user dan tidak menjalankan bcrypt.

## Model data

| Kolom (SQL) | Prisma | Tipe | Batasan |
| --- | --- | --- | --- |
| `kunci` | `kunci` | VARCHAR(64) PK | hex HMAC-SHA256; CHECK `char_length(kunci) = 64` |
| `jenis` | `jenis` | VARCHAR(8) NOT NULL | CHECK `jenis IN ('ui','ip','u')` (`ui` username+IP, `ip` IP, `u` username) |
| `username_hash` | `usernameHash` | VARCHAR(64) NULL | HMAC username ternormalisasi; NULL untuk `ip`; INDEX |
| `jumlah_gagal` | `jumlahGagal` | INT NOT NULL | CHECK `>= 0` |
| `jendela_mulai` | `jendelaMulai` | TIMESTAMP(3) NOT NULL | awal jendela tetap |
| `terkunci_sampai` | `terkunciSampai` | TIMESTAMP(3) NULL | |
| `diperbarui_pada` | `diperbaruiPada` | TIMESTAMP(3) NOT NULL DEFAULT now() | INDEX (pembersihan); diisi lewat SQL |

`model LoginAttempt` dengan `@@map("login_attempts")`, tanpa relasi ke `User` (username yang tidak ada juga dihitung).

Pembentukan kunci (fungsi murni):
1. `usernameNorm` = `trim().toLowerCase()` bila string tidak kosong, dipotong 256 karakter sebelum di-hash; selain itu tidak ada kunci `u`/`ui`.
2. `ipNorm`: IPv4 apa adanya; `::ffff:a.b.c.d` -> `a.b.c.d`; IPv6 -> prefiks /64. IP tidak diketahui berarti tanpa kunci `ip`/`ui` (bukan satu ember "unknown").
3. `kunci` = `HMAC_SHA256(K, JSON.stringify([jenis, usernameNorm?, ipNorm?]))` hex.
4. `K` = `sha256("login-rate-limit:" + JWT_SECRET)` (tanpa env baru; rotasi `JWT_SECRET` mereset penghitung).

### Migrasi

1. SQL offline (`prisma migrate diff ... --script`) + CHECK manual; folder **dipatok `20261217090000_login_attempts`**.
2. Hanya `CREATE TABLE`, 2 `CREATE INDEX`, CHECK. Tidak ada `ALTER` tabel lama; migrasi lama tidak diedit.
3. Diterapkan ke Neon `dev` dengan `npx prisma migrate dev` setelah `migrate status` (akan menerapkan juga `20261216090000_dokumentasi_event` yang belum ada di sana). Tolak setiap tawaran reset. Jangan `migrate deploy`, `db push`, `migrate reset`.

## Aturan bisnis (A1-A15)

| No | Aturan |
| --- | --- |
| A1 | `ui` 5 gagal / 15 menit lalu kunci 15 menit; `ip` 20 / 15 menit lalu kunci 15 menit; `u` 30 / 60 menit lalu kunci 30 menit |
| A2 | Setiap percobaan dicatat atomik **sebelum** mencari user dan bcrypt (satu `INSERT ... VALUES (ui),(ip),(u) ON CONFLICT (kunci) DO UPDATE ... RETURNING`) |
| A3 | Per baris: terkunci (`terkunci_sampai > now()`) -> tidak diubah; jendela habis -> `jumlah = 1`, `jendela_mulai = now()`, kunci dikosongkan; selain itu `jumlah + 1`, dan bila `jumlah > batas` maka `terkunci_sampai = now() + durasi`. Semua waktu `now()` DB |
| A4 | Bila salah satu kunci terkunci: 429 tanpa `findUnique` dan tanpa bcrypt, termasuk bila password benar. `retryAfter` = detik terbesar, dibulatkan ke atas, minimal 1, dihitung di SQL |
| A5 | Percobaan ke-(batas+1) yang memicu kunci juga 429 |
| A6 | Login sukses: baris `ui` dihapus; `ip` dan `u` hanya dikoreksi `GREATEST(jumlah_gagal - 1, 0)`, tidak direset |
| A7 | Salah password, user tidak ada, nonaktif, body salah tipe dihitung sama; tanpa username string hanya `ip` |
| A8 | Pesan 429 sama untuk semua sebab dan username; tanpa sisa percobaan |
| A9 | Gagal biasa tetap 200 `{ success: false }`; jalur bcrypt dummy tidak diubah |
| A10 | Fail-open: galat limiter -> login diproses tanpa limit + `console.error` tanpa username/IP; tanpa timeout buatan; koreksi sukses juga aman-gagal |
| A11 | IP lewat `clientIp(req, env)`, bukan `trust proxy` global. Vercel (`VERCEL === "1"`): `x-vercel-forwarded-for`, lalu `x-real-ip`, lalu entri pertama `x-forwarded-for`. Render (`RENDER`): entri pertama `x-forwarded-for`. Lokal/tes: `req.socket.remoteAddress`. Header bukan IP diabaikan |
| A12 | `resetPassword` admin menghapus baris dengan `username_hash` user itu setelah update berhasil, dalam try/catch (reset tetap 200 bila tabel belum ada) |
| A13 | Pembersihan baris `diperbarui_pada < now() - 24 jam` dan tidak terkunci, peluang ~2% per login (diinjeksi di tes), di-await, aman-gagal |
| A14 | Privasi: hanya HMAC di DB/log; retensi ~24 jam + durasi kunci |
| A15 | Log saat kunci baru aktif: `console.warn("login rate limit: lock", { jenis, kunci: 8 karakter, retryAfter })`; tanpa log per gagal |

## Endpoint dan perubahan respons

Tidak ada route baru (`ROUTES` tidak berubah).

| Method | Path | Perubahan |
| --- | --- | --- |
| POST | `/api/login` | Baru: 429 `{ success: false, error: "Too many login attempts. Please try again later.", retryAfter }` + header `Retry-After` |
| POST | `/api/users/:id/reset-password` | Efek samping A12; respons tidak berubah |
| (CORS) | semua | `exposedHeaders: ["Retry-After"]` |

Struktur: `backend/services/loginRateLimitService.js` (konstanta `ATURAN`, `MSG.TOO_MANY_ATTEMPTS`, fungsi murni `normalisasiUsername`, `normalisasiIp`, `clientIp`, `buatKunci`, `kunciUntukPercobaan`, `putusan`; fungsi DB `catatPercobaan`, `catatSukses`, `hapusUntukUsername`, `bersihkan`; SQL hanya `$queryRaw`/`$executeRaw` tagged template, tanpa `$queryRawUnsafe`; semua menerima `deps`).

## Frontend

1. `LoginPage.jsx`: tangani 429 sebelum cabang "password salah": "Terlalu banyak percobaan login. Silakan coba lagi dalam sekitar N menit." (N dari `retryAfter`, fallback header, fallback tanpa angka). Tombol "Masuk" nonaktif selama request. Tanpa hitung mundur dan auto-retry.
2. `api.js`: terjemahan "Too many login attempts. Please try again later." -> "Terlalu banyak percobaan login. Silakan coba lagi nanti."; fallback 429 di `apiJson`.
3. Lint, build, salin ke `backend/public/` (asset lama `git rm`).

## Tes

| Lapisan | File | Isi minimal |
| --- | --- | --- |
| Unit + service mock | `backend/tests/loginRateLimitService.test.js` | normalisasi, `clientIp`, `buatKunci` (deterministik, 64, tanpa data mentah, tanpa tabrakan pemisah), `putusan`; `catatPercobaan` 1/2/3 baris; fail-open P2021/P1001/P2024; `catatSukses`; `bersihkan` berpeluang; `hapusUntukUsername` |
| HTTP | `backend/tests/loginRateLimit.test.js` | 5 salah lalu ke-6 429 walau password benar; `Retry-After` = `retryAfter`; pesan identik untuk user ada/tidak ada/nonaktif; huruf besar/kecil satu ember; IP lain tidak kena `ui`; 21 percobaan satu IP lintas username -> 429; sukses menghapus `ui` dan tidak mereset `ip`; jendela habis; saat terkunci bcrypt dan `findUnique` tidak dipanggil; 20 paralel -> bcrypt maks 5x; fail-open; reset password membuka kunci dan tetap 200 bila tabel tidak ada |
| Akses | `backend/tests/accessControl.test.js`, `errorHandler.test.js` | fake Prisma `$queryRaw`/`$executeRaw` "tidak terkunci"; tes lama lulus |
| Celah | `backend/tests/loginRateLimitGaps.test.js` | pemalsuan `X-Forwarded-For`; username raksasa/unicode/`__proto__`/array; tidak ada data mentah di SQL/log; enumerasi; tanpa `$queryRawUnsafe` |
| DB dev | skrip di luar repo, data dummy | migrasi + CHECK; `ON CONFLICT` di Postgres asli; 20 statement paralel; `retryAfter` dari `now()`; pembersihan; latensi |
| Frontend | - | lint, build, salin; uji browser 6x salah -> pesan 429 |

## Tugas

| # | Tugas | Agen | File | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema `LoginAttempt` + migrasi `20261217090000_login_attempts` + fungsi murni + `MSG` | api-dev | `schema.prisma`, folder migrasi, `services/loginRateLimitService.js`, `tests/loginRateLimitService.test.js` | `npm test`; migrasi di Neon `dev` |
| T2 | Fungsi DB + route login + `resetPassword` + CORS + fake Prisma + tes HTTP | api-dev | `loginRateLimitService.js`, `server.js`, `userService.js`, `tests/loginRateLimit.test.js`, `tests/accessControl.test.js` | `npm test`; uji DB dev |
| T3 | Tes celah | penguji | `tests/loginRateLimitGaps.test.js` | `npm test` |
| T4 | LoginPage 429 + tombol nonaktif + terjemahan + build | web-dev | `LoginPage.jsx`, `api.js`, `backend/public/` | lint, build, uji browser |
| T5 | Review | reviewer | (baca saja) | laporan |
| T6 | Dokumentasi; CLAUDE.md Peta fitur 1.6 dan catatan auth setelah merge (Q14) | dokumentator | `docs/` | - |

## Risiko

1. Migrasi aditif; tolak setiap tawaran reset dari `migrate dev`.
2. Deploy sebelum migrasi: fail-open, login dan reset password tetap jalan tanpa limit. Syarat merge membuktikan 429 di Production.
3. Keamanan: DoS kunci akun lewat `u` (sesi aktif tidak terdampak; reset password membuka kunci); pemalsuan IP bila header salah dibaca (Vercel diverifikasi, Render Q10); NAT bersama berbagi kunci `ip`; fail-open bisa dimanfaatkan bila query limiter dibuat gagal.
4. Data: tabel bisa tumbuh karena spraying, dibatasi kunci `ip` dan pembersihan 24 jam.
5. Kinerja: +1 round trip per percobaan (+1 saat sukses, ~2% pembersihan).
6. Tes lama perlu fake Prisma diperbarui.
7. Privasi: IP hanya sebagai HMAC, retensi ~24 jam.

### Syarat merge

1. Tes backend, lint, build lulus; uji browser admin + member.
2. Migrasi diuji di Neon `dev`.
3. Snapshot Neon prod sebelum merge.
4. Log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan `20261217090000_login_attempts`.
5. Uji kotak hitam IP dengan akun dummy: 21 percobaan salah dengan `X-Forwarded-For` acak tetap kena 429.
6. Satu 429 di Production dengan akun dummy, lalu buka kunci lewat reset password atau tunggu.
7. Status Render dicek.
8. Rollback: revert kode saja; tabel jangan di-drop.
9. Agen tidak merge PR dan tidak push ke `main`.

## Keputusan pemilik (2026-12-14: setuju semua default)

| No | Pertanyaan | Keputusan |
| --- | --- | --- |
| Q1 | Penyimpanan | Tabel DB `login_attempts` |
| Q2 | Ambang | `ui` 5/15 mnt kunci 15 mnt; `ip` 20/15 mnt kunci 15 mnt; `u` 30/60 mnt kunci 30 mnt |
| Q3 | Kunci per username lintas IP | Ya (risiko DoS diterima) |
| Q4 | Kunci bertingkat | Tidak di fase ini |
| Q5 | Gagal penyimpanan | Fail-open + log |
| Q6 | Buka kunci oleh admin | Otomatis saat reset password; tanpa endpoint baru |
| Q7 | Pesan 429 | Generik + perkiraan menit |
| Q8 | Privasi | HMAC, retensi 24 jam, log minimal |
| Q9 | Kunci HMAC | Turunan `JWT_SECRET` |
| Q10 | Render | Terima risiko `X-Forwarded-For` sementara; verifikasi menyusul |
| Q11 | Limit `POST /api/me/password` | Tidak di fase ini |
| Q12 | DB uji migrasi | Neon `dev` (disesuaikan: branch sudah memuat semua migrasi sebelumnya) |
| Q13 | Merge sebelum F5b/dokumentasi | Tidak relevan lagi: keduanya sudah di `main` |
| Q14 | Ubah CLAUDE.md setelah selesai | Ya, oleh dokumentator setelah merge |

## Hasil T1 dan T2 (2026-12-14, api-dev)

| Tugas | Hasil |
| --- | --- |
| T1 | Model `LoginAttempt` (`login_attempts`) sesuai tabel Model data, tanpa relasi, index `usernameHash` dan `diperbaruiPada`. Migrasi `20261217090000_login_attempts`: `CREATE TABLE`, 2 index, 4 CHECK (panjang `kunci` 64; `jenis` IN ('ui','ip','u'); `jumlah_gagal >= 0`; `username_hash` NULL atau panjang 64). Fungsi murni: `ATURAN`, `normalisasiUsername`, `normalisasiIp`, `clientIp`, `buatKunci`, `kunciUntukPercobaan`, `putusan` |
| T2 | Fungsi DB `catatPercobaan` (satu query CTE + `INSERT ... ON CONFLICT DO UPDATE`; baris yang sedang terkunci tidak diubah; `RETURNING` terkunci/`retryAfter`/baru terkunci), `catatSukses`, `hapusUntukUsername`, `bersihkan` (peluang 2%, baris > 24 jam). Hanya `Prisma.sql`/`$queryRaw`/`$executeRaw` (tanpa `$queryRawUnsafe`/`Prisma.raw`). Route `POST /api/login`: hitung sebelum lookup user dan bcrypt; terkunci -> 429 + `Retry-After` + `{ success: false, error, retryAfter }` walau password benar; sukses -> `catatSukses`; pembersihan setelah percobaan non-429; fail-open bila DB galat (log hanya kode galat). `kunciUntukLogin` mengembalikan `[]` bila `JWT_SECRET` kosong (tanpa limit). CORS `exposedHeaders: ["Retry-After"]`. `resetPassword` admin membuka kunci username (try/catch) |
| Tes | `loginRateLimitService.test.js` (42 tes fungsi murni + 23 tes unit DB), `loginRateLimit.test.js` (24 tes HTTP), +3 tes di `userServiceF2.test.js`, fake `$queryRaw`/`$executeRaw` di `accessControl.test.js` dan `errorHandler.test.js`. `npm test` backend: 31 file, 2630 lulus |
| Tertunda | Migrasi belum diterapkan dan uji Postgres nyata belum dijalankan (Neon `dev` P1001). Belum ada commit |

## Hasil T3, T4, T5 dan perbaikan review (2026-12-14)

| Tugas | Hasil |
| --- | --- |
| T3 (penguji) | `backend/tests/loginRateLimitGaps.test.js`, 49 tes: urutan cek (saat terkunci tanpa lookup user dan tanpa bcrypt); bypass username (spasi unicode, kapitalisasi, non-string, > 5000 karakter, `__proto__`); pemalsuan header IP per lingkungan (lokal/Vercel/Render); IPv6 /64; `::ffff:`; fail-open (driver aneh, log tanpa data mentah); pesan 429 generik; normalisasi `Retry-After`; reset admin membuka `ui` + `u` (bukan `ip`); pembersihan 2%; `JWT_SECRET` kosong/rotasi. Menemukan bug yang sama dengan temuan review no. 1 |
| T4 (web-dev) | `api.js`: terjemahan "Too many login attempts. Please try again later." -> "Terlalu banyak percobaan login. Silakan coba lagi nanti." (konstanta `TOO_MANY_REQUESTS_MESSAGE`), `getRetryAfterSeconds` (body `retryAfter` lalu header `Retry-After`), `ApiError.retryAfter`, fallback 429. `LoginPage.jsx`: 429 dicek sebelum cabang password salah; pesan "...coba lagi dalam sekitar N menit." dengan N = max(1, ceil(detik/60)); tombol "Masuk" nonaktif + label "Memproses..." selama request; `useRef` mencegah klik ganda; respons non-JSON aman. `App.css`: gaya tombol nonaktif (di luar daftar file rencana). Lint dan build lulus (dicek ulang sesi utama); build disalin ke `backend/public/` (aset lama `git rm`; baru `index-Bm-lH1KZ.js`, `index-BECrgMDF.css`). Uji browser: belum |
| T5 (reviewer) | Tidak ada injeksi SQL, kebocoran data, enumerasi user, atau pelanggaran CLAUDE.md. Temuan di tabel bawah |
| Tes total | `npm test` backend 32 file, 2680 lulus; lint dan build frontend lulus |
| Tertunda | Uji Postgres asli di Neon `dev` (P1001); uji browser; belum ada commit |

Temuan review T5:

| No | Tingkat | Temuan | Tindakan / status |
| --- | --- | --- | --- |
| 1 | Wajib | Kunci `u` langsung terkunci lagi setelah 30 menit karena jendela 60 menit belum habis (jumlah 31 -> 32 > 30) | **Diperbaiki sesi utama**: di `sqlCatatPercobaan` syarat reset jendela menjadi `jendela habis OR terkunci_sampai <= now()` (kunci kedaluwarsa memulai jendela baru); emulator tes disamakan; tes regresi baru di `loginRateLimit.test.js` (terbukti gagal tanpa perbaikan) dan asersi bentuk SQL di `loginRateLimitService.test.js`. Efek samping: laju tebakan per username kira-kira 30 per (waktu mencapai 31 + 30 menit). Mengubah A3 (lihat catatan di bawah) |
| 2 | Syarat merge | SQL belum pernah jalan di Postgres asli | Uji di Neon `dev` wajib sebelum merge (tertunda P1001) |
| 3 | Sebaiknya | Render memakai entri pertama `X-Forwarded-For` yang bisa dipalsukan (risiko Q10 diterima; saran: entri paling kanan). Bila env `VERCEL` tidak terbaca saat runtime, IP jatuh ke socket proxy sehingga semua klien berbagi satu ember `ip` | Menunggu keputusan pemilik |
| 4 | Sebaiknya | DoS penguncian akun korban lewat kunci `u` (31 percobaan); admin tidak bisa reset password sendiri, jadi admin tunggal yang terkunci harus menunggu. Saran: dokumentasikan jalur pemulihan | Menunggu keputusan pemilik (sudah ditanyakan sesi utama) |
| 5 | Sebaiknya | Klik berulang saat terkunci tetap menaikkan hitungan `ip`/`u` (bisa mengunci user lain di NAT yang sama). Saran: tombol nonaktif sampai `retryAfter` habis, atau SQL tidak menaikkan baris lain saat salah satu terkunci | Menunggu keputusan pemilik (sudah ditanyakan sesi utama) |
| 6 | Sebaiknya | Fail-open saat beban tinggi (P2024) | Risiko A10 sudah diterima |
| Nit | - | Rotasi IPv6 /48; `TIMESTAMP(3)` tanpa zona (asumsi session UTC); `baruTerkunci` bisa log dobel; `catatSukses` memperbarui baris terkunci; reset tidak membuka kunci `ip` (sesuai desain); username beda kapitalisasi berbagi ember `u` (sesuai desain). Penguji: `console.error("Login error:", error)` lama di route login mencatat objek galat penuh | Dicatat |

Catatan A3 (perubahan 2026-12-14 dari temuan no. 1): baris yang `terkunci_sampai`-nya sudah lewat (`<= now()`) diperlakukan sama dengan jendela habis: `jumlah = 1`, `jendela_mulai = now()`, kunci dikosongkan.

## Checklist progres

- [x] Persetujuan pemilik (Q1-Q14)
- [x] Branch `feat/rate-limit-login` dari `origin/main` (`c2260bc`)
- [x] T1 skema, migrasi, fungsi murni + tes (2026-12-14, belum di-commit)
  - [ ] Migrasi diterapkan ke Neon `dev` (tertunda: P1001, DB tidak terjangkau)
- [x] T2 limiter, route login, `resetPassword`, CORS, fake Prisma, tes HTTP (2026-12-14, belum di-commit)
  - [ ] Uji DB dev, data dummy dibersihkan (tertunda: P1001)
- [x] T3 tes celah, 49 tes (2026-12-14, penguji; belum di-commit)
- [x] T4 LoginPage + `api.js` + `App.css` + build (2026-12-14, web-dev; lint dan build lulus; belum di-commit)
  - [ ] Uji browser
- [x] T5 review (2026-12-14, reviewer)
  - [x] Perbaikan temuan no. 1 (wajib) + tes regresi (sesi utama; 2680 tes lulus)
  - [ ] Keputusan pemilik untuk temuan no. 3-5
- [ ] T6 dokumentasi (sebagian: hasil T1-T5 dicatat 2026-12-14; status merge dicatat 2026-12-14; CLAUDE.md 1.6 diusulkan ke pemilik, belum diubah)
- [x] Commit di `feat/rate-limit-login` (`ed014ec`)
- [x] PR #24 di-merge pemilik ke `main` (merge commit `38f9343`, 2026-12-14)
- [ ] Syarat merge yang belum terverifikasi (tertunda, merge dilakukan pemilik sebelum syarat ini terbukti):
  - [ ] no. 1 uji browser admin + member
  - [ ] no. 2 migrasi + uji SQL di Postgres asli (Neon `dev`, masih P1001 menurut `prisma migrate status`)
  - [ ] no. 3 snapshot Neon prod sebelum merge (belum diketahui)
  - [ ] no. 4 log build Production menerapkan `20261217090000_login_attempts` (belum diketahui)
  - [ ] no. 5 uji kotak hitam `X-Forwarded-For` di prod
  - [ ] no. 6 satu 429 di Production dengan akun dummy
  - [ ] no. 7 status Render (belum diketahui)
  - [ ] Keputusan pemilik temuan review no. 3-5

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-14 | Rencana rinci dibuat (usulan) | perencana |
| 2026-12-14 | Disetujui pemilik (semua default); disesuaikan karena F5b dan dokumentasi sudah di `main` (Q12, Q13); branch dibuat | sesi utama |
| 2026-12-14 | T1 dan T2 selesai (2630 tes lulus; uji DB dev tertunda P1001; belum di-commit); T3 dan T4 berjalan; bagian "Hasil T1 dan T2" ditambahkan | dokumentator |
| 2026-12-14 | T3, T4, T5 selesai; perbaikan temuan review no. 1 (reset jendela saat kunci kedaluwarsa, catatan A3); bagian "Hasil T3, T4, T5" ditambahkan; 2680 tes lulus; uji Neon `dev` dan uji browser tertunda; belum di-commit | dokumentator |
| 2026-12-14 | Di-commit `ed014ec`; PR #24 di-merge pemilik ke `main` (`38f9343`). Kode ada di `main`; verifikasi prod belum: syarat merge no. 1-7 tertunda (Neon `dev` P1001, log build Production, snapshot, XFF, 429 prod, Render, uji browser). Checklist diperbarui | dokumentator |
