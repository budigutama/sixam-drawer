# Rencana: Link dokumentasi event (foto/video) untuk event football dan non-football

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Perencana | perencana (agen) |
| Rujukan | Peta fitur 3.1.7, 3.2.3; BR-15; FR-30, FR-42. Sebagian dari F5c di [rencana induk F5](2026-12-13-drawing-jadwal-statistik.md). Pencarian riwayat dan halaman detail event (FR-43, sisa 3.1.8) **tidak** termasuk di sini |
| Status persetujuan | **disetujui** (pemilik, 2026-12-14; semua default Q1-Q11) |
| Branch | `feat/dokumentasi-event`, bertumpuk dari `feat/pertandingan-f5b` (`f8d28b1`). **Update 2026-12-14: perbaikan T5 di-commit `b7dbc6e`; PR #22 dibuat dan di-merge pemilik ke `main` (merge `c2260bc`, 2026-12-14 11:00 +0700, setelah F5b PR #21). Syarat merge yang belum terbukti tetap terbuka (lihat "Status merge dan deploy")** |
| Migrasi | Ya, aditif: satu tabel baru `dokumentasi_event`, tanpa kolom baru di tabel lama. Folder `20261216090000_dokumentasi_event` (wajib setelah `20261215090000_pertandingan_statistik`) |

## Tujuan

1. Admin bisa menyimpan, mengubah, dan menghapus link dokumentasi (foto, video, atau lainnya, misalnya album Google Photos, folder Drive, YouTube, Instagram) untuk event `football` maupun `non_football`.
2. Member bisa melihat dan membuka link dokumentasi event yang terlihat olehnya (bukan `draft`).
3. Link dibuka dengan aman: hanya skema yang diizinkan, tab baru, tanpa referrer, tanpa merender HTML.

Di luar lingkup: upload file foto/video (BRD di luar lingkup no. 3: "hanya menyimpan link"), pratinjau/embed/thumbnail, pencarian riwayat event, halaman detail event, poin dari dokumentasi, dan link yang diusulkan member.

## Ringkasan kebutuhan dan batasan

| No | Kebutuhan / batasan |
| --- | --- |
| K1 | Berlaku untuk kedua jenis event; tidak ada aturan khusus per `jenis` |
| K2 | Satu event bisa punya beberapa link; masing-masing bisa diberi judul dan jenis |
| K3 | Hanya admin yang menulis; member hanya membaca |
| K4 | Event `draft` tidak terlihat oleh member (404, sama dengan endpoint event lain) |
| K5 | Hanya link yang disimpan; aplikasi tidak mengambil, memeriksa, atau menyematkan konten dari URL |
| K6 | Migrasi aditif, dan endpoint lama tidak boleh membaca tabel baru (kode yang berjalan sebelum migrasi hanya merusak route dokumentasi; pelajaran S1 F5b) |
| K7 | Tidak ikut terkunci oleh konfirmasi kehadiran atau status `completed` |

## Temuan kode yang mendasari rencana

| No | Temuan | Lokasi | Akibat |
| --- | --- | --- | --- |
| 1 | `migrate dev` hari ini menghasilkan folder `20261214xxxxxx_...`, terurut **sebelum** `20261215090000_pertandingan_statistik` | `backend/prisma/migrations/` | Nama folder wajib dipatok `20261216090000_dokumentasi_event` |
| 2 | `getAllEvents` memakai `include._count` (`participants`, `assignments`) | `backend/services/eventService.js` ~326-335 | Jangan tambahkan `dokumentasi` ke `_count` |
| 3 | `deleteEvent` menangkap P2003 dan selalu membalas `EVENT_HAS_POINTS` | `eventService.js` ~500-524 | Dengan FK `Cascade`, `deleteEvent` tidak perlu disentuh |
| 4 | Pola `isHiddenFor`, `lockEvent`, `TX_OPTIONS`, `parseId` dengan `MAX_ID` 2147483647 | `registrationService.js`, `pertandinganService.js` | Dipakai ulang |
| 5 | Transaksi tulis dari laptop ke Neon bisa timeout (U1 F5b) | `services/errors.js` `TX_OPTIONS` | Transaksi tulis cukup lock + count + tulis; daftar respons dibangun setelah commit (pelajaran S2) |
| 6 | Belum ada `<a href>` eksternal di frontend | `frontend/src/*` | Aturan render ditulis eksplisit |
| 7 | `accessControl.test.js` memakai `fakePrisma` dan tabel `ROUTES` | `backend/tests/accessControl.test.js` | `fakePrisma.dokumentasiEvent` dan baris `ROUTES` baru wajib |
| 8 | Route berparameter: `/events/:id/tim`, `/events/:id/pertandingan` | `frontend/src/App.jsx` | Route ketiga `/events/:id/dokumentasi` |

## Model data

Dipilih **tabel baru `dokumentasi_event`** (bukan kolom di `events`): aditif murni, endpoint lama tidak terdampak, banyak link per event, CHECK per kolom. Kolom baru di `events` akan membuat semua query `prisma.event` gagal bila kode jalan sebelum migrasi.

| Kolom (SQL) | Prisma | Tipe | Batasan |
| --- | --- | --- | --- |
| `id` | `id` | SERIAL PK | |
| `event_id` | `eventId` | INT NOT NULL | FK `events(id)` **ON DELETE CASCADE**; INDEX |
| `url` | `url` | VARCHAR(2048) NOT NULL | CHECK `char_length(url) <= 2048`; CHECK `url ~* '^https://'` (koreksi 2026-12-14: di migrasi menjadi `url ~ '^https://'`, peka huruf besar, lihat "Hasil T2" no. 1) |
| `judul` | `judul` | VARCHAR(120) NULL | CHECK `judul IS NULL OR char_length(btrim(judul)) BETWEEN 1 AND 120` |
| `jenis` | `jenis` | VARCHAR(16) NOT NULL DEFAULT `'lainnya'` | CHECK `jenis IN ('foto','video','lainnya')` |
| `urutan` | `urutan` | INT NOT NULL | CHECK `urutan >= 1` (tanpa UNIQUE) |
| `dibuat_oleh` | `dibuatOleh` | INT NULL | `users.id`, tanpa FK |
| `created_at` | `createdAt` | TIMESTAMP DEFAULT now() | |
| `updated_at` | `updatedAt` | TIMESTAMP (`@updatedAt`) | |

Indeks dan constraint tambahan:
1. INDEX (`event_id`, `urutan`).
2. UNIQUE (`event_id`, `url`). URL disimpan ternormalisasi (`new URL(...).href`).
3. Relasi balik `Event.dokumentasi DokumentasiEvent[]` hanya di Prisma.

### Migrasi

1. SQL dibuat offline (`npx prisma migrate diff ... --script`) atau `npx prisma migrate dev --create-only`, CHECK ditambahkan manual, **folder dinamai `20261216090000_dokumentasi_event`** sebelum diterapkan atau di-commit.
2. SQL hanya `CREATE TABLE`, `CREATE INDEX`, `ADD CONSTRAINT` untuk tabel baru. Tidak ada `ALTER` pada tabel lama.
3. Diterapkan ke DB dev (branch Neon `dev`) dengan `npx prisma migrate dev`, setelah `prisma migrate status` menunjukkan migrasi F5b sudah ada. Jangan `migrate deploy`, `db push`, `migrate reset`.
4. Migrasi lama tidak diedit.

### Strategi branch

Bertumpuk (S1): `feat/dokumentasi-event` dari `feat/pertandingan-f5b`. PR dibuka setelah F5b di `main`. Bila F5b berubah, branch ini di-merge dari F5b (tanpa force push). **Dokumentasi tidak boleh di-merge ke `main` sebelum F5b.**

## Aturan bisnis (A1-A12)

| No | Aturan |
| --- | --- |
| A1 | Tambah/ubah/hapus hanya admin (`adminOnly`); member -> 403 |
| A2 | Lihat: semua user login (`memberOnly`). Event `draft` -> 404 untuk non-admin |
| A3 | URL: string, di-trim, wajib, `new URL()` berhasil, `protocol` `https:`, host tidak kosong, tanpa `username`/`password`, tanpa karakter kontrol/spasi di string mentah, `href` ternormalisasi <= 2048. Skema lain (`javascript:`, `data:`, `vbscript:`, `file:`, `ftp:`, `blob:`, `//host`, huruf besar, spasi/tab/newline di depan) -> 400 |
| A4 | `judul`: opsional, di-trim; kosong = `null`; maks. 120; hanya teks |
| A5 | `jenis`: `foto` / `video` / `lainnya`; default `lainnya` |
| A6 | Maks. 20 link per event, dicek setelah `lockEvent` -> 409 |
| A7 | URL sama dua kali di satu event -> 409 (cek setelah lock + UNIQUE; P2002 -> 409) |
| A8 | Boleh ditambah pada status apa pun, kapan pun; member melihat setelah event tidak draft |
| A9 | Hapus event: link ikut terhapus (FK CASCADE); `deleteEvent` tidak membaca tabel baru |
| A10 | Tidak terkunci setelah konfirmasi kehadiran maupun `completed` |
| A11 | Semua tulis di `$transaction(..., TX_OPTIONS)` dengan `lockEvent` dulu; `dokumentasiId` harus milik event di URL, kalau tidak -> 404; id path tidak valid atau > 2147483647 -> 404 |
| A12 | Respons ke member tanpa `dibuatOleh`; tidak ada data pemain |

## Endpoint

Route di `backend/server.js` (blok "DOKUMENTASI EVENT" setelah blok F5b), logika di `backend/services/dokumentasiService.js`. Pesan galat bahasa Inggris di `dokumentasiService.MSG`, diterjemahkan di `frontend/src/api.js`.

| No | Method | Path | Akses | Request | Respons sukses | Galat |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/api/events/:id/dokumentasi` | `memberOnly`; draft 404 untuk member | - | 200 `{ data: [item] }` | 404 |
| 2 | POST | `/api/events/:id/dokumentasi` | `adminOnly` | `{ url, judul?, jenis? }` | 201 `{ data: [item] }` | 400; 404; 409 batas/duplikat; 503 |
| 3 | PUT | `/api/events/:id/dokumentasi/:dokumentasiId` | `adminOnly` | salah satu/lebih dari `{ url, judul, jenis, urutan }` | 200 `{ data: [item] }` | 400; 404; 409 duplikat |
| 4 | DELETE | `/api/events/:id/dokumentasi/:dokumentasiId` | `adminOnly` | - | 200 `{ data: [item] }` | 404 |

`item`: `{ id, url, judul, jenis, urutan, createdAt }` untuk member; admin boleh mendapat `dibuatOleh` juga.

Aturan umum:
1. Urut `urutan` naik lalu `id` naik. `urutan` baru = maks + 1. `urutan` di PUT bilangan bulat 1..1000.
2. Field tak dikenal diabaikan; `eventId`, `id`, `dibuatOleh` dari body tidak dipakai.
3. Transaksi tulis: `lockEvent` -> (POST: `count` + cek duplikat) -> tulis. Daftar respons dibaca setelah commit.
4. P2002 -> 409 `DUPLICATE_URL`; P2025 -> 404; P2003 -> 404 event.
5. Tidak mengubah `GET /api/events`, `GET /api/events/:id`, `DELETE /api/events/:id`, `GET /api/me/profile` (K6).
6. Route baru wajib masuk `ROUTES` di `accessControl.test.js` plus blok cek seperti `F5B_ROUTES`.

| Kunci MSG | Pesan | Terjemahan |
| --- | --- | --- |
| `EVENT_NOT_FOUND` | Event not found | (sudah ada) |
| `DOC_NOT_FOUND` | Documentation link not found | Link dokumentasi tidak ditemukan. |
| `URL_REQUIRED` | url is required. | Link wajib diisi. |
| `URL_INVALID` | url must be a valid https link. | Link harus berupa alamat https yang valid. |
| `URL_TOO_LONG` | url must be at most 2048 characters. | Link maksimal 2048 karakter. |
| `JUDUL_INVALID` | judul must be text of at most 120 characters. | Judul maksimal 120 karakter. |
| `JENIS_INVALID` | jenis must be one of: foto, video, lainnya | Jenis harus foto, video, atau lainnya. |
| `URUTAN_INVALID` | urutan must be a whole number from 1 to 1000. | Urutan harus angka 1 sampai 1000. |
| `BODY_EMPTY` | Nothing to update. | Tidak ada yang diubah. |
| `LIMIT_REACHED` | An event can have at most 20 documentation links. | Satu event maksimal 20 link dokumentasi. |
| `DUPLICATE_URL` | This link is already saved for this event. | Link ini sudah tersimpan di event ini. |

## Frontend

1. `api.js`: `getEventDokumentasi`, `tambahDokumentasi`, `ubahDokumentasi`, `hapusDokumentasi` lewat `apiJson`, plus terjemahan pesan.
2. Halaman baru `EventDocsPage.jsx` di `/events/:id/dokumentasi` (`ProtectedRoute` tanpa `adminOnly`). Semua user login melihat daftar; admin melihat form tambah/ubah/hapus dan tombol naik/turun urutan. Komponen `DokumentasiList` agar bisa dipakai ulang.
3. Tautan "Dokumentasi": kartu event di `EventManagementPage.jsx` (kedua jenis event), `EventMatchesPage.jsx`, dan kolom Aksi riwayat di `ProfilePage.jsx`.
4. Keamanan render: `<a href target="_blank" rel="noopener noreferrer">`; URL dicek ulang di klien (`protocol === "https:"`), kalau gagal tampil sebagai teks; teks tautan = judul atau hostname, hostname selalu ditampilkan; tanpa `dangerouslySetInnerHTML`, iframe, embed, atau gambar dari URL.
5. Label jenis: Foto / Video / Lainnya. Kosong: "Belum ada dokumentasi."

## Tes

| Lapisan | File | Isi minimal |
| --- | --- | --- |
| Unit | `backend/tests/dokumentasiService.test.js` | Validasi URL (https valid, IDN, query/fragment, port; tolak skema berbahaya, `//host`, tanpa host, `user:pass@`, newline, non-string, 2048 vs 2049), judul, jenis, urutan, `susunItem` |
| Service mock | `backend/tests/dokumentasiDb.test.js` | Urutan lock; batas 20; duplikat; P2002/P2025; IDOR; id > INT4; draft; urutan maks + 1; daftar dibaca setelah commit |
| Akses | `backend/tests/accessControl.test.js` | 4 baris `ROUTES`, `fakePrisma.dokumentasiEvent`, blok `DOK_ROUTES` |
| Celah | `backend/tests/dokumentasiGaps.test.js` | Body jahat, URL berbahaya lewat PUT, balapan dua POST saat 19 link, IDOR, privasi `dibuatOleh`, endpoint lama tidak memanggil `dokumentasiEvent` |
| DB dev | skrip di luar repo, data dummy "Uji Dokumentasi" | Migrasi, CHECK, UNIQUE, CASCADE, waktu transaksi; data dibersihkan |
| Frontend | - | lint, build, salin ke `backend/public/`; uji browser admin + member |

## Tugas

| # | Tugas | Agen | File | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema + migrasi `20261216090000_dokumentasi_event` + fungsi murni validasi + `MSG` | api-dev | `schema.prisma`, folder migrasi, `services/dokumentasiService.js`, `tests/dokumentasiService.test.js` | `npm test`; migrasi di DB dev |
| T2 | Service DB + 4 route + `ROUTES` | api-dev | `dokumentasiService.js`, `server.js`, `tests/dokumentasiDb.test.js`, `tests/accessControl.test.js` | `npm test`; uji DB dev |
| T3 | Tes celah | penguji | `tests/dokumentasiGaps.test.js` | `npm test` |
| T4 | Frontend | web-dev | `api.js`, `EventDocsPage.jsx`, `App.jsx`, `EventManagementPage.jsx`, `EventMatchesPage.jsx`, `ProfilePage.jsx`, `App.css`, `backend/public/` | lint, build, uji browser |
| T5 | Review | reviewer | (baca saja) | Laporan |
| T6 | Dokumentasi | dokumentator | `docs/` | - |

Urutan: T1 -> migrasi DB dev -> T2 -> T3 dan T4 paralel -> T5 -> perbaikan -> T6. Dokumentator dipanggil setelah tiap tugas.

## Risiko

1. Urutan migrasi: folder dipatok `20261216090000_...`; reviewer mengecek.
2. Ketergantungan pada F5b: tidak boleh masuk `main` sebelum F5b.
3. Deploy: karena K6, kode tanpa migrasi hanya membuat 4 route dokumentasi 500.
4. Keamanan: XSS lewat skema (validasi server + CHECK + cek klien), phishing (hostname ditampilkan), referrer (`noreferrer`), IDOR (A11), lupa middleware (`ROUTES`).
5. Privasi: album pihak ketiga bisa dibuka siapa pun yang memegang URL; pengaturan akses album tanggung jawab admin.
6. CASCADE menghapus link saat event dihapus; hapus event sudah dijaga ketat.
7. Kinerja: transaksi kecil, risiko timeout rendah.

### Syarat merge

1. F5b sudah di `main` dan migrasinya terbukti diterapkan di prod.
2. Snapshot Neon prod sebelum merge.
3. Migrasi diuji di DB dev (setelah F5b).
4. Log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan `20261216090000_dokumentasi_event`.
5. DB Preview/dev dimigrasi dengan `npx prisma migrate dev`.
6. Status Render dicek.
7. Rollback: revert kode saja, jangan drop tabel.
8. Tes backend, lint, build lulus; uji browser admin dan member.
9. Agen tidak merge PR dan tidak push ke `main`.

## Keputusan pemilik (2026-12-14: setuju semua default)

| No | Pertanyaan | Keputusan |
| --- | --- | --- |
| Q1 | Skema URL | Hanya `https` |
| Q2 | Batas link per event | 20 |
| Q3 | Field per link | `url`, `judul` (opsional, maks. 120), `jenis` (foto/video/lainnya) |
| Q4 | URL sama dua kali | Ditolak 409 |
| Q5 | Kapan boleh ditambah | Semua status; member melihat setelah event tidak draft |
| Q6 | Hapus event | Link ikut terhapus (CASCADE) |
| Q7 | Kunci setelah konfirmasi | Tidak terkunci |
| Q8 | Tempat kelola | Halaman `/events/:id/dokumentasi` |
| Q9 | Tautan di Profil Saya | Ya |
| Q10 | Branch | Bertumpuk dari `feat/pertandingan-f5b`; merge setelah F5b di `main` |
| Q11 | Usulan link oleh member | Tidak di fase ini |

## Checklist progres

- [x] Persetujuan pemilik (Q1-Q11)
- [x] Branch `feat/dokumentasi-event` dibuat dari `feat/pertandingan-f5b` (`f8d28b1`)
- [x] T1 skema, migrasi, fungsi murni + tes (api-dev; 2026-12-14, belum di-commit; 38 tes unit, `npm test` 26 file 2120 lulus)
  - [ ] Migrasi diterapkan ke DB dev (terblokir: Neon branch `dev` P1001; T2 lanjut dengan tes mock)
- [x] T2 service DB + route + `ROUTES` (api-dev; 2026-12-14, belum di-commit; 68 tes `dokumentasiDb.test.js`, `npm test` 27 file 2256 lulus)
  - [ ] Uji DB dev, data dummy dibersihkan (terblokir: Neon branch `dev` P1001; migrasi belum diterapkan)
- [x] T3 tes celah (penguji; 2026-12-14, belum di-commit; 251 tes baru `dokumentasiGaps.test.js`, `npm test` 28 file 2507 lulus; tanpa bug fitur dokumentasi)
  - [x] Perbaikan temuan T3 (a) error middleware JSON global dan (b) batas `urutan` POST (api-dev; selesai 2026-12-14, commit `4e1f0b5`; lihat "Hasil T5" no. 1-2)
- [x] T4 halaman + tautan + `api.js` (web-dev; 2026-12-14; lint dan build lulus, build disalin ke `backend/public/`; di-commit `4e1f0b5`)
  - [ ] Uji browser admin + member
- [x] Commit dan push T1-T4 + perbaikan T3 (`4e1f0b5`, branch `feat/dokumentasi-event`, sudah di-push; PR belum dibuat)
- [x] T5 review + perbaikan (reviewer 2026-12-14: tanpa temuan kritis/tinggi; perbaikan S1, S2, R1, R3, R4 selesai, ~~**belum di-commit**~~ di-commit `b7dbc6e` (update 2026-12-14); `npm test` 29 file 2538 lulus; lihat "Hasil T5")
- [ ] T6 dokumentasi (dokumentator mencatat per tugas; ditutup setelah perbaikan T5 di-commit dan uji browser) (2026-12-14: perbaikan T5 sudah di-commit, status merge dicatat; uji browser masih terbuka)
- [x] PR (setelah F5b di `main`): PR #22, di-merge pemilik ke `main` (`c2260bc`, 2026-12-14)
- [ ] Syarat merge (2026-12-14: PR sudah di-merge; bukti snapshot, log build Production, uji DB dev, uji browser, Render belum ada; lihat "Status merge dan deploy")

## Hasil T1 (2026-12-14, api-dev)

| No | Hal | Hasil |
| --- | --- | --- |
| 1 | Skema | Model `DokumentasiEvent` (`@@map("dokumentasi_event")`), FK ke `events` `onDelete: Cascade`, `@@unique([eventId, url])`, `@@index([eventId, urutan])`, relasi balik `Event.dokumentasi` |
| 2 | Migrasi | `backend/prisma/migrations/20261216090000_dokumentasi_event/migration.sql`, dibuat offline: CREATE TABLE, 2 index, FK CASCADE, 5 CHECK (`url` <= 2048, `url ~* '^https://'`, `judul` NULL atau 1..120 setelah `btrim`, `jenis` foto/video/lainnya, `urutan >= 1`). Tidak ada ALTER tabel lama |
| 3 | Beda dari rencana: indeks | Indeks terpisah `event_id` (tabel Model data, kolom `event_id` "INDEX") tidak dibuat; dua indeks gabungan sudah diawali `event_id`. Diterima |
| 4 | Service | `backend/services/dokumentasiService.js`: konstanta, `MSG` (11 kunci sesuai tabel), `validasiUrl`, `validasiJudul`, `validasiJenis`, `validasiUrutan`, `susunItem` |
| 5 | Beda dari rencana: lebih ketat | Diterima sesi utama sebagai default aman: backslash di URL ditolak; karakter zero-width/bidi/kontrol ditolak; `judul` tidak boleh berisi newline; awalan harus persis `https://` huruf kecil; string mentah > 8192 langsung ditolak |
| 6 | Catatan | CHECK DB `~*` tidak peka huruf besar, jadi DB menerima `HTTPS://`; service yang menolaknya (lapis service lebih ketat dari DB) |
| 7 | Tes | `backend/tests/dokumentasiService.test.js` 38 tes; `npm test` (sesi utama) 26 file, 2120 lulus |
| 8 | DB dev | Migrasi **belum diterapkan**: Neon branch `dev` tidak bisa dihubungi (P1001). T2 dimulai dengan tes mock; uji DB menunggu |
| 9 | Koreksi 2026-12-14 | Baris 2 dan 6 tidak berlaku lagi untuk CHECK `url`: sesi utama mengubahnya menjadi `url ~ '^https://'` (peka huruf besar), sehingga DB juga menolak `HTTPS://`. Lihat "Hasil T2" no. 1 |

## Hasil T2 (2026-12-14, api-dev + sesi utama)

| No | Hal | Hasil |
| --- | --- | --- |
| 1 | Migrasi (sesi utama) | CHECK `dokumentasi_event_url_https_check` di `20261216090000_dokumentasi_event` diubah dari `url ~* '^https://'` menjadi `url ~ '^https://'` agar sama dengan validasi service (temuan dokumentator di LOG T1). Aman diubah: migrasi belum diterapkan di DB mana pun dan belum di-commit; bukan pengeditan migrasi lama |
| 2 | Fungsi DB | `ambilDokumentasi`, `tambahDokumentasi`, `ubahDokumentasi`, `hapusDokumentasi` di `services/dokumentasiService.js`. Tulis: `$transaction(..., TX_OPTIONS)` -> `lockEvent` -> cek -> tulis; daftar respons dibaca setelah commit dengan client biasa |
| 3 | POST | Body bukan objek -> 400 `BODY_INVALID`; >= 20 link -> 409 `LIMIT_REACHED`; URL sama -> 409 `DUPLICATE_URL`; `urutan` = maks + 1 (`aggregate _max`); `dibuatOleh` = id admin; field lain di body diabaikan; 201 |
| 4 | PUT | Field `url`/`judul`/`jenis`/`urutan`; tanpa field -> 400 `BODY_EMPTY`; cek duplikat hanya bila `url` berubah (baris sendiri dikecualikan); `jenis: null` -> `lainnya` |
| 5 | IDOR dan id | Link milik event lain atau tidak ada -> 404 `DOC_NOT_FOUND`. `parseId` ketat: angka atau string digit saja (tanpa trim), 1..2147483647; selain itu 404 |
| 6 | Kode Prisma | P2002 -> 409 `DUPLICATE_URL`; P2025 -> 404 `DOC_NOT_FOUND`; P2003 -> 404 `EVENT_NOT_FOUND`; P2028 -> 503 (lewat `toHttpError`) |
| 7 | Route | 4 route di blok "DOKUMENTASI EVENT" `server.js`: GET `memberOnly` (draft 404 untuk non-admin), POST/PUT/DELETE `adminOnly` |
| 8 | Beda dari rencana | `MSG.BODY_INVALID` "Request body must be an object." (400) baru, di luar tabel MSG rencana (12 kunci). Perlu terjemahan di `api.js` (T4) |
| 9 | K6 | Endpoint lama tidak disentuh; dibuktikan tes (endpoint lama tidak memanggil `dokumentasiEvent`) |
| 10 | Tes | `tests/dokumentasiDb.test.js` 68 tes baru; `tests/accessControl.test.js` 4 baris `ROUTES` + blok `DOK_ROUTES`. `npm test` (sesi utama): 27 file, 2256 lulus |
| 11 | DB dev | Belum: Neon branch `dev` masih P1001; migrasi belum diterapkan |

## Hasil T3 (2026-12-14, penguji)

| No | Hal | Hasil |
| --- | --- | --- |
| 1 | File | `backend/tests/dokumentasiGaps.test.js`, 251 tes baru, semua lulus. `npm test`: 28 file, 2507 lulus |
| 2 | Balapan | Fake Prisma yang memodelkan lock: 19 link + 2 POST bersamaan -> satu 201, satu 409; 5 POST bersamaan; kontrol tanpa lock membuktikan fake memang bisa saling menyela; URL sama beda penulisan; PUT vs POST; DELETE vs PUT |
| 3 | Body jahat | `__proto__`, array, JSON rusak, field palsu diabaikan |
| 4 | URL berbahaya lewat PUT | 40 variasi, termasuk trik unicode dan duplikat setelah normalisasi |
| 5 | IDOR dan id | IDOR dua arah; sekitar 150 id aneh, tidak pernah 500 |
| 6 | Lain-lain | Privasi respons (`dibuatOleh`), `mustChangePassword`, pemetaan galat Prisma lewat HTTP tanpa bocor detail |
| 7 | K6 | 14 endpoint lama tidak menyentuh `dokumentasiEvent`; bila tabel belum ada (P2021), endpoint lama tetap 200 |
| 8 | Bug fitur dokumentasi | Tidak ada |

Temuan:

| Kode | Temuan | Tindakan |
| --- | --- | --- |
| (a) | Global, sudah ada sebelum fitur ini: JSON rusak dan decode parameter gagal dibalas HTML oleh handler bawaan Express, dengan stack trace di luar production | api-dev sedang memperbaiki: error middleware JSON global |
| (b) | POST bisa menghasilkan `urutan` 1001, padahal PUT dibatasi 1..1000 | api-dev sedang memperbaiki: `urutan` POST = min(maks + 1, 1000) |
| (c) | Daftar dibaca setelah commit: bila baca gagal, klien dapat 500 padahal data tersimpan; POST ulang jadi 409 `DUPLICATE_URL`. Konsekuensi sengaja dari pelajaran S2 | Dicatat saja |
| (d) | `parseId` menerima `"01"` (tidak berbahaya) | Dicatat saja |

## Hasil T4 (2026-12-14, web-dev + sesi utama)

| No | Hal | Hasil |
| --- | --- | --- |
| 1 | Halaman | `frontend/src/EventDocsPage.jsx` (baru) di `/events/:id/dokumentasi`: daftar untuk semua user login; admin tambah/ubah/hapus dan naik/turun (tukar `urutan` lewat 2 PUT), penanda x/20, form tambah disembunyikan saat 20 link. Komponen `DokumentasiList` diekspor |
| 2 | Keamanan render | `parseHttpsUrl` cek ulang `https` di klien; tautan `target="_blank" rel="noopener noreferrer"`; URL tidak valid tampil sebagai teks; tanpa `dangerouslySetInnerHTML`, iframe, atau gambar dari URL |
| 3 | Tautan "Dokumentasi" | `EventManagementPage.jsx` (semua event), `EventMatchesPage.jsx`, `ProfilePage.jsx` (event bukan draft) |
| 4 | `api.js` | 4 fungsi + 12 terjemahan pesan (termasuk `BODY_INVALID`; kelengkapan dicek dengan script) |
| 5 | Lain | Route di `App.jsx`, CSS responsif di `App.css` |
| 6 | Lint / build | Lulus (sesi utama). Build disalin ke `backend/public/` (`index-D7gWs13n.js`, `index-DLEz2EPk.css`); asset lama `index-CYkvu1mA.js`, `index-DX4cmMFX.css` dihapus dengan `git rm` |
| 7 | Uji browser | Belum |
| 8 | Koreksi 2026-12-14 | Asset JS yang ikut commit `4e1f0b5` adalah `index-CYczX74S.js` (build ulang setelah `index-D7gWs13n.js` di baris 6); di working copy kini diganti `index-Cbv1H4ue.js` (lihat "Hasil T5" no. 6) |

## Hasil T5 (2026-12-14, api-dev + reviewer + web-dev + sesi utama)

### Commit dan perbaikan temuan T3 (sudah di-commit)

| No | Hal | Hasil |
| --- | --- | --- |
| 1 | Commit | `4e1f0b5` "feat(dokumentasi): link dokumentasi event (T1-T4) dan handler galat JSON global" di `feat/dokumentasi-event`, sudah di-push (`origin/feat/dokumentasi-event`). PR belum dibuat (bertumpuk di F5b) |
| 2 | Perbaikan T3 (b) | `urutan` POST = min(maks + 1, 1000) |
| 3 | Perbaikan T3 (a) | Middleware galat global terakhir di `server.js` (`mapUnhandledError`), selalu `{ error }` JSON tanpa stack/`err.message`: JSON rusak -> 400 "Invalid JSON body."; body terlalu besar -> 413 "Request body too large."; parameter rusak (`URIError`) -> 400 "Invalid request data."; status 404 -> 404 "Not found."; 4xx lain dari body-parser/router -> status dipertahankan, "Invalid request data."; selain itu 500 "Server error." (dicatat di log server). Tes `tests/errorHandler.test.js` (26 tes) |
| 4 | Terjemahan | Dua pesan baru ("Invalid JSON body.", "Request body too large.") diterjemahkan di `frontend/src/api.js` oleh sesi utama |

### Review T5 (reviewer)

Tidak ada temuan kritis/tinggi; tidak ada pemblokir merge dari sisi kode. `prisma migrate diff` offline cocok dengan `migration.sql` (Prisma tidak meminta migrasi tambahan).

| Kode | Temuan | Tindakan |
| --- | --- | --- |
| S1 | Setelah galat server, daftar di layar admin basi; aksi berikutnya bisa 409 yang membingungkan | Diperbaiki web-dev (no. 5) |
| S2 | Naik/turun dengan tukar 2 PUT bisa salah posisi saat `urutan` kembar, dan setengah jadi bila PUT kedua gagal | Diperbaiki web-dev (no. 5) |
| R1 | `judul` menerima karakter zero-width | Diperbaiki api-dev (no. 6) |
| R2 | Host internal (`localhost`, `10.x`) diterima | Dicatat saja: bukan SSRF karena server tidak pernah mengambil URL (K5) |
| R3 | `href` memakai string mentah | Diperbaiki web-dev (no. 5) |
| R4 | Cek panjang di klien berbeda dengan server | Diperbaiki web-dev (no. 5) |
| R5 | `ServiceError` yang dilempar di luar try/catch route akan kehilangan pesannya di handler global (jadi 500 "Server error.") | Catatan untuk middleware async ke depan; tidak ada kasus saat ini |
| R6 | CLAUDE.md belum memuat endpoint F5b dan dokumentasi | Menunggu izin pemilik; tidak diubah agen |
| R7 | Asset build sudah ikut commit `4e1f0b5` | Dicatat |

### Perbaikan T5 (belum di-commit)

| No | Agen | File | Perubahan |
| --- | --- | --- | --- |
| 5 | web-dev | `frontend/src/EventDocsPage.jsx` | S1: `load()` dipanggil ulang pada 404/409/5xx/galat jaringan, dengan catatan "Data mungkin sudah tersimpan; daftar dimuat ulang."; S2: naik/turun selalu menomori ulang 1..n, PUT hanya untuk item yang berubah, `load()` sekali bila gagal; R3: `href={parsed.href}`; R4: panjang dihitung dari `new URL(u).href`, `maxLength` input URL dihapus; pencegahan klik ganda (`runningRef`) |
| 6 | api-dev | `backend/services/dokumentasiService.js`, `backend/tests/dokumentasiService.test.js` | R1: `judul` menolak U+200B-U+200F, U+2060-U+2064, U+2066-U+206F, U+FEFF (dicek sebelum trim) dan `judul` yang hanya berisi karakter kosong tak terlihat. Konsekuensi: emoji gabungan dengan ZWJ ditolak di `judul` (emoji tunggal tetap boleh) |
| 7 | sesi utama | `backend/public/` | Lint dan build lulus; build disalin (`index-Cbv1H4ue.js` baru, `index-DLEz2EPk.css`); `index-CYczX74S.js` dihapus (staged) |
| 8 | sesi utama | - | `npm test`: 29 file, 2538 lulus |

### Masih terbuka

1. Commit perbaikan T5.
2. Uji browser admin + member.
3. Migrasi + uji DB dev (Neon `dev` masih P1001).
4. PR setelah F5b di `main`, lalu syarat merge.

Update 2026-12-14: no. 1 selesai (`b7dbc6e`); no. 4 bagian PR selesai (PR #22 di-merge, `c2260bc`); no. 2, 3, dan sisa syarat merge masih terbuka (lihat "Status merge dan deploy").

## Status merge dan deploy (2026-12-14)

Perbaikan T5 di-commit `b7dbc6e`. Pemilik me-merge PR #22 (`feat/dokumentasi-event`) ke `main` sebagai `c2260bc` (2026-12-14 11:00 +0700), setelah F5b (PR #21, `61721d9`). Sumber: `git log`, ringkasan sesi utama.

| No | Syarat merge | Status 2026-12-14 |
| --- | --- | --- |
| 1 | F5b di `main` dan migrasinya terbukti di prod | F5b di `main`: ya. Migrasi `20261215090000_pertandingan_statistik` di prod: belum terbukti |
| 2 | Snapshot Neon prod sebelum merge | Belum terbukti |
| 3 | Migrasi diuji di DB dev | Belum (Neon `dev` P1001) |
| 4 | Log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan `20261216090000_dokumentasi_event` | Belum terbukti. Prod menyajikan build terbaru (`index-Cbv1H4ue.js`) dan `GET /api/events/:id/dokumentasi` membalas 401 tanpa token (kode ter-deploy, dicek sesi utama); keberadaan tabel di DB prod belum dibuktikan (401 terjadi sebelum query DB) |
| 5 | DB Preview/dev dimigrasi | Belum diketahui |
| 6 | Status Render dicek | Belum diketahui |
| 7 | Rollback tanpa drop tabel | Berlaku (aturan) |
| 8 | Tes, lint, build lulus; uji browser admin + member | Tes/lint/build lulus (2538 tes, `b7dbc6e`); uji browser belum |
| 9 | Agen tidak merge/push ke `main` | Dipenuhi: merge oleh pemilik |

Catatan: commit CLAUDE.md `1ca0848` (endpoint F5b + dokumentasi di "Level akses", jawaban R6) ada di `feat/dokumentasi-event` tetapi tidak ikut PR #22 karena di-push setelah merge. Dipindah ke branch `docs/claude-md-akses-f5b` (`6a32926`, dari `main`); push gagal karena jaringan, akan dicoba lagi.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-14 | Rencana rinci dibuat (usulan) | perencana |
| 2026-12-14 | Disetujui pemilik dengan semua default Q1-Q11; branch dibuat | sesi utama |
| 2026-12-14 | T1 selesai (lihat "Hasil T1"); migrasi belum diterapkan ke DB dev; T2 mulai | dokumentator |
| 2026-12-14 | CHECK `url` dikoreksi ke `~` (peka huruf besar); T2 selesai (lihat "Hasil T2"), uji DB dev terbuka; T3 dan T4 berjalan | dokumentator |
| 2026-12-14 | T3 selesai (lihat "Hasil T3"; temuan (a), (b) sedang diperbaiki api-dev); T4 selesai (lihat "Hasil T4"), uji browser dan uji DB dev tetap terbuka; berikutnya T5 | dokumentator |
| 2026-12-14 | T1-T4 + perbaikan T3 (a)/(b) di-commit dan di-push (`4e1f0b5`); T5 review selesai dan perbaikan S1, S2, R1, R3, R4 (belum di-commit); bagian "Hasil T5"; koreksi nama asset di "Hasil T4" no. 8 | dokumentator |
| 2026-12-14 | Perbaikan T5 di-commit `b7dbc6e`; PR #22 di-merge pemilik ke `main` (`c2260bc`): atribut Branch, bagian baru "Status merge dan deploy" (syarat merge yang belum terbukti tetap terbuka), checklist dicentang; catatan CLAUDE.md `1ca0848` -> `docs/claude-md-akses-f5b` | sesi utama + pemilik, dicatat dokumentator |
