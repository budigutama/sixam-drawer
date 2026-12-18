# Rencana: Pre-order merchandise (katalog, pesanan member, status pesanan, rekap vendor)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Perencana | perencana (agen) |
| Rujukan | Peta fitur 5 (5.1-5.4) di `CLAUDE.md`; pola dari F3 (pendaftaran + `lockEvent`), dokumentasi event (validasi URL https), HTM/bayar (rupiah bulat, privasi) |
| Status persetujuan | **disetujui pemilik 2026-12-14: semua default Q1-Q18 ("yes")** |
| Branch | Usulan `feat/preorder-merchandise` dari `main`, **setelah** PR `feat/riwayat-event` di-commit dan di-merge (Q17) |
| Migrasi | Ya, **hanya tabel baru** (tanpa ALTER tabel lama): `20261220090000_merchandise_preorder`, setelah `20261219090000_pot_untuk_event` |

## Tujuan

1. **(5.1) Katalog**: admin membuat, mengubah, dan menonaktifkan barang merchandise: nama, deskripsi, foto, harga (rupiah bulat), pilihan ukuran, dan batas waktu pre-order (WIB).
2. **(5.2) Pesan**: member (akun yang terhubung ke pemain) memesan satu barang dengan ukuran dan jumlah, selama barang aktif dan batas waktu belum lewat. Harga disalin ke pesanan saat memesan.
3. **(5.3) Status**: pesanan berjalan `dipesan` -> `dibayar` -> `diproduksi` -> `siap_diambil` -> `selesai`. Hanya admin yang mengubahnya (satu per satu atau massal). Ada status tambahan `dibatalkan` (Q5).
4. **(5.4) Rekap**: admin melihat rekap per barang dan per ukuran (jumlah, sudah bayar atau belum, total rupiah), plus daftar pemesan untuk pembagian barang, dan bisa menyalin atau mengunduhnya sebagai CSV untuk vendor.
5. **Privasi**: member hanya melihat pesanan miliknya. Rekap dan daftar pesanan semua orang hanya untuk admin. `noHp` tidak pernah dikirim ke non-admin.

Di luar lingkup: pembayaran online atau payment gateway, bukti transfer, ongkir dan pengiriman, stok gudang, notifikasi WA atau email, harga beda per ukuran dan varian lain (Q2), keranjang multi-barang (Q3), upload file foto (Q1), laporan keuangan, aplikasi mobile.

## Temuan kode yang mendasari rencana

| No | Temuan | Lokasi | Akibat |
| --- | --- | --- | --- |
| 1 | **Belum ada penyimpanan file atau upload** sama sekali: tidak ada `multer`, multipart, Blob/S3/Cloudinary. Dependency backend hanya `@prisma/client`, `bcryptjs`, `cors`, `dotenv`, `express`, `jsonwebtoken` | `backend/package.json`, `backend/server.js` | Foto butuh keputusan baru (Q1). Upload menambah dependency, secret, dan endpoint multipart |
| 2 | `app.use(express.json())` tanpa opsi, jadi batas body bawaan sekitar 100 KB | `backend/server.js` 64 | Foto base64 lewat JSON akan ditolak 413 kecuali batas dinaikkan untuk semua route (memperluas permukaan DoS) |
| 3 | Vercel: `@vercel/node` serverless, semua route ke `backend/server.js`. Filesystem tidak persisten, body request dibatasi platform (sekitar 4,5 MB) | `vercel.json` | Menyimpan file ke disk (`backend/public/uploads`) **tidak mungkin**: file hilang antar invocation dan tidak dibagi antar instance |
| 4 | Sudah ada validator URL https yang ketat (`validasiUrl`: hanya `https://`, tanpa userinfo, tanpa spasi, karakter kontrol, atau bidi, dinormalkan `new URL().href`, maks. 2048) dan CHECK SQL `~ '^https://'` | `backend/services/dokumentasiService.js` 55-122; migrasi `20261216090000_dokumentasi_event` | Foto berupa URL bisa memakai ulang validator ini (diekspor atau dipindah ke helper bersama) |
| 5 | Tag `<img src>` di browser **tidak bisa mengirim header `Authorization`**. Auth memakai Bearer JWT, bukan cookie | `backend/middleware/auth.js` | Foto yang dilayani endpoint terproteksi harus publik atau diambil lewat `fetch` + blob URL. Ini menambah kerumitan untuk opsi "simpan di DB" |
| 6 | Tidak ada header CSP (`img-src`) di `vercel.json`, `render.yaml`, atau `index.html` | - | Gambar dari host eksternal https bisa tampil tanpa perubahan konfigurasi deploy |
| 7 | Pola transaksi: `$transaction(fn, TX_OPTIONS)` (5 s / 10 s, P2028 -> 503), `lockEvent` = `SELECT ... FOR UPDATE`, P2002 -> 409 | `backend/services/errors.js`, `registrationService.js` 320-333 | Pesanan memakai pola yang sama dengan kunci baris barang (`lockMerchandise`) |
| 8 | Identitas member = `req.user.playerId` (`requireLinkedPlayer`, 400 `Your account is not linked to a player.`), tidak pernah dari body | `registrationService.js` 312-318 | Pesanan dikaitkan ke `players.id` dari akun. Admin tanpa pemain tidak bisa memesan untuk diri sendiri (Q8) |
| 9 | Hapus pemain = soft delete (`isActive=false` + menonaktifkan akun) | `playerService.js` 195-198 | FK `pesanan -> players` boleh `RESTRICT`, riwayat pesanan aman |
| 10 | `memberOnly = [requireAuth]` (admin juga lolos), `adminOnly = [requireAuth, requireRole(admin)]`. Saat `mustChangePassword`, semua route lain 403 | `server.js` 38-39; `auth.js` 16-20 | Route baru otomatis tunduk pada aturan ganti password |
| 11 | Privasi peserta event memakai **daftar hitam** (`ADMIN_ONLY_PARTICIPANT_FIELDS`) yang dijaga tes guard | `services/attendancePrivacy.js`, `tests/participantPrivacyGuard.test.js` | Untuk tabel baru dipakai **daftar putih** (`select` eksplisit per peran) sejak awal, ditambah tes guard per kolom |
| 12 | Waktu WIB: `ZONA_WIB = '+07:00'` (pencarian event), parser waktu tanpa offset = WIB | `eventService.js`; `pertandinganService.js` 437-442 | `batasPesan` memakai aturan parser yang sama |
| 13 | `formatRupiah` sudah ada (`0` -> "Gratis", `null` -> "-") | `frontend/src/format.js` | Dipakai ulang untuk harga dan total |
| 14 | `ROUTES` di `accessControl.test.js` berformat `{ method, path, access, body? }` | `backend/tests/accessControl.test.js` | Semua route baru ditambahkan di sini |
| 15 | Migrasi A (`htm_pembayaran_peserta`) dan B (`pot_untuk_event`) **belum pernah diuji di Postgres** (Neon `dev` P1001) | rencana HTM/bayar | Migrasi ketiga yang belum teruji menumpuk risiko (syarat merge 2) |
| 16 | Branch `feat/riwayat-event` masih punya perubahan belum di-commit di `api.js`, `App.jsx`, `App.css` | git status | Fitur ini dimulai dari `main` setelah PR riwayat event di-merge (Q17) |

## Penyimpanan foto: perbandingan opsi

| Opsi | Cara kerja | Kelebihan | Risiko / biaya |
| --- | --- | --- | --- |
| **A. URL foto eksternal (diisi admin)** | Admin menempel link https gambar. Disimpan di `foto_url` (VARCHAR 2048, CHECK `^https://`), divalidasi `validasiUrl` | Tanpa dependency, secret, endpoint upload, atau perubahan deploy. Biaya Rp 0. Rollback mudah | Link bisa mati. Link berbagi Google Drive/Instagram biasanya **tidak** tampil sebagai `<img>`, jadi admin perlu petunjuk. Host pihak ketiga melihat IP pengunjung. Mitigasi: `referrerPolicy="no-referrer"`, `loading="lazy"`, `alt`, placeholder saat `onError`, pratinjau di form admin |
| B. Upload ke penyimpanan objek (Vercel Blob, Cloudinary, S3/R2) | Endpoint upload admin, file di bucket, URL publik di `foto_url` | Foto pasti tampil, bisa di-resize | Dependency dan **secret baru** di Vercel dan Render. Validasi MIME/ukuran, tolak SVG. Batas body serverless sekitar 4,5 MB. Kuota/biaya. File yatim. Kolom sama dengan opsi A, jadi bisa ditambahkan nanti tanpa migrasi |
| C. Base64 / bytea di DB | Gambar di kolom/tabel, dilayani endpoint | Tanpa pihak ketiga | Membengkakkan storage Neon, `express.json` harus dinaikkan (DoS), tanpa cache CDN, `<img>` tidak bisa membawa Bearer token. **Tidak disarankan** |

**Usulan default tahap 1: opsi A** (satu foto per barang, opsional, URL https). Pindah ke opsi B nanti cukup menambah endpoint upload yang mengisi kolom yang sama (Q1).

## Dampak ke data dan fitur yang sudah ada

1. Tidak ada kolom baru di tabel lama. Model `Player` hanya mendapat field relasi Prisma, yang tidak mengubah tabel `players`.
2. Bila kode baru berjalan sebelum migrasi, **hanya** endpoint merchandise yang gagal (P2021 -> 500). Endpoint event, peserta, poin, dan profil tidak terpengaruh.
3. Tidak ada data lama yang dimigrasi.

## Model data: migrasi `20261220090000_merchandise_preorder`

### Tabel `merchandise` (model `Merchandise`)

| Kolom (SQL) | Prisma | Tipe | Batasan |
| --- | --- | --- | --- |
| `id` | `id` | SERIAL PK | |
| `nama` | `nama` | VARCHAR(100) NOT NULL | CHECK `char_length(btrim(nama)) BETWEEN 1 AND 100` |
| `deskripsi` | `deskripsi` | VARCHAR(1000) NULL | CHECK `deskripsi IS NULL OR char_length(btrim(deskripsi)) BETWEEN 1 AND 1000` |
| `foto_url` | `fotoUrl` | VARCHAR(2048) NULL | CHECK `foto_url IS NULL OR (foto_url ~ '^https://' AND char_length(foto_url) <= 2048)` |
| `harga` | `harga` | INT NOT NULL | CHECK `harga BETWEEN 0 AND 10000000` (Q9) |
| `ukuran` | `ukuran` | TEXT[] NOT NULL DEFAULT '{}' | CHECK `cardinality(ukuran) <= 15`. Array kosong = barang tanpa ukuran |
| `batas_pesan` | `batasPesan` | TIMESTAMP(3) NOT NULL | Momen UTC, input dan tampilan WIB |
| `aktif` | `aktif` | BOOLEAN NOT NULL DEFAULT false | `false` = belum terbit / disembunyikan |
| `dibuat_oleh` | `dibuatOleh` | INT NULL | `users.id`, tanpa FK, admin saja |
| `created_at`, `updated_at` | | TIMESTAMP(3) | |

Indeks: `(aktif, batas_pesan)`.

### Tabel `pesanan_merchandise` (model `PesananMerchandise`)

Satu baris = satu barang + satu ukuran + jumlah (Q3).

| Kolom (SQL) | Prisma | Tipe | Batasan |
| --- | --- | --- | --- |
| `id` | `id` | SERIAL PK | |
| `merchandise_id` | `merchandiseId` | INT NOT NULL | FK `merchandise(id)` ON DELETE RESTRICT |
| `player_id` | `playerId` | INT NOT NULL | FK `players(id)` ON DELETE RESTRICT |
| `ukuran` | `ukuran` | VARCHAR(10) NULL | `NULL` hanya untuk barang tanpa ukuran. CHECK btrim 1..10 |
| `jumlah` | `jumlah` | INT NOT NULL | CHECK `jumlah BETWEEN 1 AND 20` (Q10) |
| `harga_satuan` | `hargaSatuan` | INT NOT NULL | Snapshot harga saat pesan. CHECK `0..10000000` |
| `total_harga` | `totalHarga` | INT NOT NULL | CHECK `total_harga = harga_satuan * jumlah` |
| `keterangan` | `keterangan` | VARCHAR(100) NULL | Isian member (mis. nama/nomor punggung, Q4). CHECK btrim 1..100 |
| `status` | `status` | VARCHAR(16) NOT NULL DEFAULT 'dipesan' | CHECK `status IN ('dipesan','dibayar','diproduksi','siap_diambil','selesai','dibatalkan')` |
| `catatan_admin` | `catatanAdmin` | VARCHAR(200) NULL | admin saja. CHECK btrim 1..200 |
| `dibuat_oleh` | `dibuatOleh` | INT NULL | `users.id`, tanpa FK, admin saja |
| `status_diubah_pada` | `statusDiubahPada` | TIMESTAMP(3) NULL | Diisi setiap status berubah |
| `status_diubah_oleh` | `statusDiubahOleh` | INT NULL | `users.id`, tanpa FK, admin saja |
| `created_at`, `updated_at` | | TIMESTAMP(3) | `created_at` = waktu pesan |

Indeks: `(merchandise_id, status)`, `(merchandise_id, ukuran)`, `(player_id, created_at)`. Riwayat status lengkap tidak dibuat di tahap 1 (Q5).

### Aturan migrasi

1. Hanya `CREATE TABLE`, `CREATE INDEX`, `ADD CONSTRAINT`. Tidak ada ALTER/DROP/UPDATE pada tabel lama.
2. Neon `dev` P1001, jadi migrasi dibuat **offline** dengan `npx prisma migrate diff --from-schema-datamodel <skema main> --to-schema-datamodel prisma/schema.prisma --script`, CHECK ditambah manual. Migrasi lama tidak diedit. Jangan `prisma format`.
3. Bila DB dev terjangkau: `npx prisma migrate status` lalu `npx prisma migrate dev`. **Jangan** `migrate deploy`, `db push`, atau `migrate reset`.
4. Urutan: setelah `20261219090000_pot_untuk_event`.

## Aturan bisnis

### Katalog (K1-K10)

| No | Aturan |
| --- | --- |
| K1 | Hanya admin yang membuat, mengubah, dan menghapus barang |
| K2 | `nama` wajib, teks polos 1..100 setelah trim, tanpa karakter kontrol atau tak terlihat. `deskripsi` opsional, maks. 1000, newline boleh |
| K3 | `fotoUrl` opsional; bila diisi wajib lolos `validasiUrl` (https saja). `null`/`""` = tanpa foto |
| K4 | `ukuran`: array string, maks. 15 item, tiap item trim 1..10 karakter (huruf, angka, spasi, `-`, `/`), unik tanpa membedakan huruf besar, urutan dipertahankan. Array kosong = tanpa ukuran. UI menyediakan preset S, M, L, XL, XXL, 3XL |
| K5 | `harga`: bilangan bulat 0..10.000.000, aturan masukan sama dengan `htm` |
| K6 | `batasPesan` wajib: ISO dengan offset, atau tanpa offset = WIB. Boleh di masa lalu. Rentang tahun 2000-2999 |
| K7 | `aktif`: boolean ketat. Barang baru default `false` |
| K8 | Ubah harga tidak mengubah pesanan yang ada (snapshot). Ubah `batasPesan` boleh kapan saja |
| K9 | Menghapus ukuran yang masih punya pesanan belum `dibatalkan` -> 409. Mengubah `ukuran` dari kosong ke berisi (atau sebaliknya) saat sudah ada pesanan -> 409 |
| K10 | Hapus barang hanya bila belum ada pesanan, selain itu 409 (pakai nonaktifkan). Barang nonaktif tidak terlihat dan tidak bisa dipesan member, tetapi pesanan lama tetap terlihat oleh pemiliknya |

### Pesanan (P1-P12)

| No | Aturan |
| --- | --- |
| P1 | Pemesan = `req.user.playerId`. `playerId`, `harga`, `hargaSatuan`, `totalHarga`, `status`, `catatanAdmin` dari body diabaikan |
| P2 | Body `{ ukuran, jumlah, keterangan? }`. `ukuran` wajib dan harus salah satu ukuran katalog (tanpa membedakan huruf besar, disimpan dalam ejaan katalog) bila barang punya ukuran; bila tidak, harus kosong. Selain itu 400 |
| P3 | `jumlah`: bilangan bulat 1..20 (Q10) |
| P4 | Dalam transaksi: `lockMerchandise`, cek `aktif` (nonaktif -> 404), cek `now < batasPesan` (lewat -> 409 `Pre-order for this item is closed.`), cek ukuran, salin harga, hitung total. Kunci yang sama dipakai saat admin mengubah barang |
| P5 | Maks. 10 pesanan belum `dibatalkan` per pemain per barang, lebih -> 409 (Q10) |
| P6 | Pesanan identik boleh lebih dari satu; frontend mencegah klik ganda |
| P7 | Member hanya bisa membatalkan pesanan **miliknya** yang `dipesan` **dan** sebelum `batasPesan` (Q6), selain itu 409. Pesanan orang lain -> 404 |
| P8 | Member tidak bisa mengubah ukuran atau jumlah; batalkan lalu pesan ulang |
| P9 | Total dan harga rupiah bulat; tanpa diskon atau ongkir |
| P10 | Tidak ada stok/kuota di tahap 1 (Q7) |
| P11 | Pemain nonaktif tidak bisa memesan; pesanannya tetap terlihat admin |
| P12 | Pesanan tidak memengaruhi poin, event, atau HTM |

### Status (S1-S8)

| No | Aturan |
| --- | --- |
| S1 | Urutan maju: `dipesan` -> `dibayar` -> `diproduksi` -> `siap_diambil` -> `selesai` |
| S2 | Hanya admin yang mengubah status, kecuali pembatalan member (P7) |
| S3 | Admin boleh maju atau mundur **satu langkah**. Lompat langkah -> 400 (Q5) |
| S4 | `dibatalkan`: admin dari `dipesan` atau `dibayar`, member hanya dari `dipesan`. `dibatalkan` final |
| S5 | Update kondisional `updateMany({ where: { id, merchandiseId, status: dari } })`; 0 baris -> 404 atau 409 `Order status has changed; reload.` |
| S6 | Ubah massal `{ pesananIds, dari, ke }`, maks. 500 id unik, semua atau tidak sama sekali dalam satu transaksi |
| S7 | Setiap perubahan mengisi `statusDiubahPada` dan `statusDiubahOleh`. `catatanAdmin` bisa diubah terpisah |
| S8 | Status tidak terkunci oleh `batasPesan` maupun `aktif` |

### Rekap (R1-R5)

| No | Aturan |
| --- | --- |
| R1 | Hanya admin. Per barang: baris per ukuran (urutan katalog; ukuran lama di akhir) x kolom per status, plus total jumlah dan rupiah |
| R2 | `dibatalkan` tidak dihitung di total, ditampilkan terpisah |
| R3 | Ringkasan vendor = jumlah per ukuran dari status `dibayar` ke atas (default) atau semua yang belum dibatalkan (Q13) |
| R4 | Daftar pemesan (nama, ukuran, jumlah, keterangan, status, total), urut ukuran lalu nama. `noHp` hanya di halaman admin (Q14) |
| R5 | CSV dibuat di browser. Sel yang diawali `=`, `+`, `-`, `@`, tab, atau CR diberi prefiks `'` (CSV injection) |

## Endpoint

Pesan galat bahasa Inggris di service, diterjemahkan di `frontend/src/api.js`. Semua route baru masuk `ROUTES` di `backend/tests/accessControl.test.js`. Id URL tidak valid -> 404 tanpa query.

| No | Method | Path | Akses | Request | Respons | Galat |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/api/merchandise` | member | `?status=buka\|tutup` | Member: hanya `aktif` + `dibuka`. Admin: semua + `aktif`, `jumlahPesananAktif` | 400 |
| 2 | GET | `/api/merchandise/:id` | member | - | Member: 404 bila nonaktif | 404 |
| 3 | POST | `/api/merchandise` | admin | `{ nama, deskripsi?, fotoUrl?, harga, ukuran, batasPesan, aktif? }` | 201 | 400 |
| 4 | PUT | `/api/merchandise/:id` | admin | parsial | 200 | 400; 404; 409 K9 |
| 5 | DELETE | `/api/merchandise/:id` | admin | - | 200 | 404; 409 K10 |
| 6 | POST | `/api/merchandise/:id/pesanan` | member (terhubung pemain) | `{ ukuran, jumlah, keterangan? }` | 201 pesanan sendiri | 400; 404; 409 |
| 7 | GET | `/api/me/pesanan-merchandise` | member | - | pesanan sendiri + `{ merchandise: { id, nama, fotoUrl } }` | 400 `NOT_LINKED` |
| 8 | POST | `/api/me/pesanan-merchandise/:pesananId/batal` | member | - | 200 | 404; 409 P7 |
| 9 | GET | `/api/merchandise/:id/pesanan` | admin | `?status=` | pemain `{ id, nama, noHp }` | 400; 404 |
| 10 | PUT | `/api/merchandise/:id/pesanan/:pesananId` | admin | `{ status?, dari?, catatanAdmin? }` | 200 | 400; 404; 409 S5 |
| 11 | POST | `/api/merchandise/:id/pesanan/status` | admin | `{ pesananIds, dari, ke }` | `{ diubah: n }` | 400; 409 S6 |
| 12 | GET | `/api/merchandise/:id/rekap` | admin | - | `{ ukuran, perUkuran, total, daftarPemesan }` | 404 |

Route 7 dan 8 sengaja di bawah `/api/me/...`, jadi tidak ada `playerId` di URL (IDOR tertutup dari bentuk route).

## Privasi dan keamanan

1. **Daftar putih**: `select` eksplisit per peran. Kolom admin saja: `merchandise.dibuatOleh`, `pesanan.catatanAdmin`, `dibuatOleh`, `statusDiubahOleh`. Tes guard baru `merchandisePrivacyGuard.test.js` membaca field kedua model dari Prisma DMMF dan gagal bila ada kolom yang belum digolongkan.
2. Member tidak pernah mendapat pesanan orang lain, jumlah pemesan lain, atau rekap (Q11). `noHp` hanya di endpoint admin 9 dan 12.
3. Semua teks dirender sebagai teks. `fotoUrl` hanya https, di `<img>` dengan `referrerPolicy="no-referrer"`.
4. Body bukan objek -> 400. `__proto__`/`constructor` diabaikan. Array/objek di posisi skalar -> 400.

## Frontend

1. **`api.js`**: fungsi untuk ke-12 endpoint plus terjemahan pesan. Tidak ada `fetch` langsung.
2. **`format.js`**: pakai ulang `formatRupiah`; tambah formatter tanggal WIB bila belum ada, label status pesanan, helper CSV aman (R5).
3. **`MerchandisePage.jsx`** (`/merchandise`, semua peran): member melihat katalog dan form pesan (ukuran, jumlah, keterangan, pratinjau total); admin melihat semua barang, form tambah/edit dengan pratinjau foto, nonaktifkan/aktifkan, hapus, tautan "Pesanan & Rekap".
4. **`PesananSayaPage.jsx`** (`/merchandise/pesanan-saya`): pesanan sendiri, tombol "Batalkan" sesuai P7. Tautan dari Profil Saya (Q15).
5. **`MerchandiseOrdersPage.jsx`** (`/merchandise/:id/pesanan`, admin): tab Pesanan (filter, ubah status per baris dan massal, catatan admin) dan tab Rekap (ukuran x status, total, daftar pemesan, Salin, Unduh CSV).
6. **`App.jsx`**: route dan menu "Merchandise". **`App.css`**: grid katalog, badge status.
7. Lint, build, salin `frontend/dist/*` ke `backend/public/` sekali di akhir.

## Tes

| Lapisan | File | Isi minimal |
| --- | --- | --- |
| Katalog | `backend/tests/merchandiseService.test.js` | K1-K10, validasi nama/deskripsi/foto/harga/ukuran/batas, member tidak melihat nonaktif |
| Pesanan | `backend/tests/pesananMerchandise.test.js` | P1-P12: mass assignment, ukuran, jumlah, batas tepat di detik (waktu palsu), snapshot harga, total, P5, P7, `NOT_LINKED` |
| Status dan rekap | `backend/tests/statusPesananMerchandise.test.js` | Matriks transisi 6x6, update kondisional, massal semua-atau-tidak, rekap |
| Privasi | `backend/tests/merchandisePrivacyGuard.test.js` | Setiap kolom digolongkan; respons member tanpa kolom admin dan `noHp` |
| Akses | `backend/tests/accessControl.test.js` | 12 baris `ROUTES` baru |
| Celah | `backend/tests/merchandiseGaps.test.js` (penguji) | Body jahat, id aneh, IDOR, balapan, CSV injection |
| DB dev | skrip di luar repo, data dummy | Migrasi, CHECK, FK, `FOR UPDATE`, `TEXT[]`. Terblokir selama P1001 |
| Frontend | - | lint, build, uji browser admin dan member |

## Tugas

| # | Tugas | Agen | Cara tes |
| --- | --- | --- | --- |
| T1 | Skema + migrasi (offline, CHECK manual), `merchandiseService.js` (validator, CRUD, `lockMerchandise`, select per peran), route 1-5 + `ROUTES`, ekspor `validasiUrl` dan parser WIB | api-dev | `npm test` |
| T2 | `pesananMerchandiseService.js` (pesan, pesanan saya, batal, admin, status, massal, rekap), route 6-12 + `ROUTES`, tes guard privasi | api-dev | `npm test` |
| T3 | Tes celah | penguji | `npm test` |
| T4 | Frontend member + katalog admin, `api.js`, `format.js`, route, menu, tautan Profil | web-dev | lint, build |
| T5 | Frontend pesanan admin + status + rekap + CSV; salin build | web-dev | lint, build, uji browser |
| T6 | Review | reviewer | laporan |
| T7 | Usulan pembaruan `CLAUDE.md` (modul 5 -> [ada], akses, privasi) diajukan ke pemilik. Dokumentator sedang dijeda | sesi utama | - |

Urutan: T1 -> (migrasi DB dev bila terjangkau) -> T2 -> T3 dan T4 paralel -> T5 -> T6 -> perbaikan -> T7 -> PR.

Pembagian PR (Q16), default: **PR 1 (backend)** T1 + T2 + T3; **PR 2 (frontend)** T4 + T5 + T6 + build.

## Kriteria selesai

1. Admin bisa membuat, mengubah, menerbitkan, dan menonaktifkan barang; hapus hanya bila tanpa pesanan.
2. Member bisa melihat katalog aktif, memesan sebelum batas, melihat dan membatalkan pesanannya sesuai P7; harga tersimpan sebagai snapshot.
3. Admin bisa mengubah status per pesanan dan massal sesuai S1-S6, serta menulis catatan admin.
4. Rekap per barang dan ukuran tampil, bisa disalin dan diunduh sebagai CSV yang aman.
5. Member tidak pernah melihat pesanan orang lain, rekap, `noHp`, atau kolom admin saja.
6. `npm test`, lint, dan build lulus; build disalin; uji browser admin dan member.

## Syarat merge (per PR)

1. Snapshot Neon prod sebelum merge PR 1.
2. Migrasi diuji di DB dev, atau dicatat terblokir P1001 dan **disetujui pemilik secara eksplisit** (Q18). Sebaiknya migrasi A, B, dan ini diverifikasi bersama.
3. DB Preview/dev dimigrasi sebelum Preview diuji.
4. Log build Production menerapkan `20261220090000_merchandise_preorder`.
5. Status Render dicek.
6. Rollback: revert kode saja; tabel baru dibiarkan. Jangan drop tabel.
7. PR `feat/riwayat-event` sudah di `main` lebih dulu.
8. Agen tidak merge PR dan tidak push ke `main`.

## Risiko

1. **Skema**: dua tabel baru + FK ke `players`. Tanpa ALTER tabel lama. `TEXT[]` dan CHECK `total = harga*jumlah` baru pertama kali dipakai, jadi wajib diuji di Postgres sungguhan.
2. **Tumpukan migrasi belum teruji**: A, B, dan ini belum pernah jalan di Postgres dev.
3. **Data dan uang**: `dibayar` adalah catatan manual; tanpa log riwayat status. Pengembalian dana di luar aplikasi.
4. **Privasi**: daftar putih `select` + tes guard.
5. **Keamanan**: IDOR, mass assignment, CSV injection, foto eksternal (https saja, `no-referrer`).
6. **Foto eksternal**: link bisa mati; hanya masalah tampilan.
7. **Zona waktu**: `batasPesan` disimpan UTC, input dan tampilan WIB.
8. **Konkurensi**: kunci baris barang dan update status kondisional.
9. **Deploy**: tanpa perubahan `vercel.json`/`render.yaml` dan tanpa env baru (opsi A).
10. **Konflik kode**: mulai setelah PR riwayat event di-merge.

## Pertanyaan untuk pemilik (default usulan)

Tanda **(besar)** = paling mengubah skema atau ukuran pekerjaan.

| No | Pertanyaan | Default usulan |
| --- | --- | --- |
| Q1 **(besar)** | Foto barang: URL gambar yang ditempel admin, upload ke penyimpanan objek (akun dan secret baru), atau simpan di DB? Berapa foto per barang? | URL https eksternal, satu foto, opsional. Upload ditunda ke tahap 2 |
| Q2 **(besar)** | Harga berbeda per ukuran atau varian lain? | Tidak; satu harga per barang, varian lain = barang terpisah |
| Q3 **(besar)** | Satu pesanan = satu barang + ukuran + jumlah, atau keranjang? | Satu baris per barang+ukuran; aksi massal admin menutupi "tandai semua dibayar" |
| Q4 **(besar)** | Kustom nama/nomor punggung jersey? | Teks bebas `keterangan` opsional, maks. 100, ikut ke daftar vendor |
| Q5 | Status `dibatalkan`? Mundur satu langkah? Riwayat status lengkap? | Ya (final); maju/mundur satu langkah; hanya perubahan terakhir dicatat |
| Q6 | Kapan member boleh membatalkan? | Hanya `dipesan` dan sebelum batas pre-order |
| Q7 **(besar)** | Ada stok/kuota? | Tidak |
| Q8 | Admin membuat pesanan atas nama pemain? | Tidak di tahap 1 |
| Q9 | Batas harga? Harga 0 boleh? | Rupiah bulat 0..10.000.000, 0 = "Gratis" |
| Q10 | Batas jumlah per pesanan dan pesanan aktif per member per barang? | 1..20; maks. 10 |
| Q11 | Member melihat jumlah/siapa pemesan lain? | Tidak |
| Q12 | Barang nonaktif: pesanan lama tetap terlihat? Barang baru langsung terlihat? | Pesanan lama tetap terlihat; barang baru default nonaktif |
| Q13 | Rekap vendor menghitung pesanan yang mana? CSV? | Default "sudah bayar ke atas", pilihan "semua yang belum batal"; CSV di browser |
| Q14 | `noHp` pemesan di daftar admin? | Ya, hanya admin |
| Q15 | Di mana member melihat pesanannya? | `/merchandise/pesanan-saya` + tautan dari Profil Saya |
| Q16 | Dua PR atau satu? | Dua PR |
| Q17 | Mulai dari `main` setelah `feat/riwayat-event` di-merge? | Ya, `feat/preorder-merchandise` |
| Q18 | Boleh merge PR 1 dengan migrasi yang hanya diuji offline, atau tunggu Neon `dev`? | Tunggu `dev`, sekaligus verifikasi migrasi A dan B |

## Checklist progres

- [x] Persetujuan pemilik (Q1-Q18), 2026-12-14
- [x] Branch `feat/preorder-merchandise` dari `main` (setelah PR riwayat event)
- [x] T1 skema, migrasi, katalog (api-dev)
- [ ] Migrasi diuji di Neon `dev` (P1001)
- [x] T2 pesanan, status, rekap (api-dev)
- [x] T3 tes celah (penguji)
- [x] T4 frontend member + katalog admin (web-dev)
- [x] T5 frontend pesanan admin + rekap + build (web-dev)
- [x] T6 review (reviewer)
- [ ] T7 usulan `CLAUDE.md` (diajukan ke pemilik)
- [ ] Commit + PR (agen tidak merge)

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-14 | Rencana dibuat (usulan, menunggu persetujuan) | perencana |
| 2026-12-14 | Disetujui pemilik: semua default Q1-Q18 | sesi utama |
| 2026-12-15 | T1-T6 selesai; perbaikan review S1, S2, S3, S5. Tes backend 45 file, 4428 lulus; lint dan build frontend lulus. Migrasi belum diuji di Neon `dev` (Prisma P1001, padahal DNS dan TCP 5432 dari Node berhasil). Dipecah: PR 1 backend `feat/preorder-merchandise`, PR 2 frontend `feat/preorder-merchandise-frontend` | sesi utama |
