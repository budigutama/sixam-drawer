# Rencana: upload foto merchandise dan jenis jersey

Tanggal: 2026-12-21. Status: **disetujui** (2026-12-21, default P1-P5).
Lanjutan dari `2026-12-14-preorder-merchandise.md`.

## Kebutuhan

1. Admin bisa **mengunggah foto** (dari galeri/kamera HP) saat membuat atau mengubah barang pre-order,
   bukan hanya menempel link `fotoUrl`.
2. **Jenis merchandise**: `jersey` atau `lainnya`.
3. Bila jenis `jersey`, pesanan member wajib mengisi **nomor punggung** dan **nama set** (nama di punggung).

## 1. Upload foto

### Penyimpanan (usulan: di database)

Vercel tidak punya disk permanen, jadi file tidak bisa disimpan di folder server. Usulan: simpan foto di
PostgreSQL (tabel baru `foto_merchandise`, kolom `bytea`), tanpa layanan luar dan tanpa API key baru.

- Tabel `foto_merchandise`: `merchandise_id` (PK, FK ke `merchandise`, hapus ikut), `tipe` (`image/jpeg` |
  `image/png` | `image/webp`), `data` (bytea), `ukuran_byte`, `versi` (hash pendek isi), `diunggah_oleh`, `diunggah_pada`.
  Satu foto per barang (unggah ulang = ganti).
- Sebelum dikirim, foto **dikecilkan di browser** (sisi terpanjang maks. 1200 px, JPEG/WebP kualitas ~0,8), jadi
  ukurannya biasanya 100-300 KB.
- Server menerima maks. **1 MB**, memeriksa tipe dari isi file (magic bytes), bukan hanya dari header.

### API

- `PUT /api/merchandise/:id/foto` (admin): body mentah gambar, `Content-Type: image/jpeg|png|webp`.
  400 bila tipe/isi tidak valid, 413 bila > 1 MB. Respons: data barang (admin).
- `DELETE /api/merchandise/:id/foto` (admin): hapus foto unggahan.
- `GET /api/merchandise/:id/foto` (member dan admin, dengan token): mengirim gambar. Member hanya untuk barang
  aktif (sama seperti `GET /api/merchandise/:id`). Header `Cache-Control: private, max-age=86400` + `ETag` = versi.
- Data barang menambah `fotoVersi` (atau null). Frontend memuat gambar lewat `api.js` (fetch ber-token -> blob ->
  object URL), karena `<img src>` tidak bisa membawa header Authorization.
- `fotoUrl` (link) tetap didukung; bila ada foto unggahan, foto unggahan yang dipakai.
- Service worker tetap tidak menangani `/api` (tidak berubah).

## 2. Jenis merchandise

- Kolom `merchandise.jenis` (`jersey` | `lainnya`, default `lainnya`, CHECK). Barang lama otomatis `lainnya`.
- Admin memilih jenis di form barang. Jenis tidak bisa diubah setelah barang punya pesanan aktif (409), supaya
  pesanan lama tidak kehilangan/kekurangan data nomor dan nama.
- Member melihat `jenis` (untuk menampilkan isian tambahan).

## 3. Nomor punggung dan nama set (khusus jersey)

- Kolom pesanan: `nomor_punggung` (int, 0-99) dan `nama_set` (varchar 15). CHECK: keduanya null, atau keduanya
  terisi (aturan jenis dicek di service).
- Pesan barang jersey: `nomorPunggung` wajib 0-99, `namaSet` wajib 1-15 karakter, huruf/angka/spasi/titik/tanda
  hubung, disimpan HURUF BESAR. Barang `lainnya`: kedua field ditolak bila dikirim (400) atau diabaikan (lihat P3).
- Jersey: `jumlah` selalu **1** per pesanan (tiap jersey punya nomor/nama sendiri). Pesan 2 jersey = 2 pesanan
  (batas 10 pesanan aktif per member per barang tetap berlaku).
- Nomor punggung **boleh sama** antar member (lihat P4).
- Terlihat oleh: member pemesan (pesanan saya) dan admin (daftar pesanan, rekap, CSV). Kolom baru digolongkan
  terlihat-pemesan di guard privasi merchandise.
- Rekap per barang jersey menambah daftar ukuran + nomor + nama set per pesanan (untuk vendor); CSV menambah kolom
  `Nomor Punggung` dan `Nama Set`.

## Frontend

- Form barang (admin, `/merchandise`): pilihan Jenis (Jersey / Lainnya); unggah foto (pilih file / kamera, pratinjau,
  hapus); link foto tetap ada sebagai alternatif.
- Kartu barang dan modal pesan menampilkan foto unggahan (dimuat lewat `api.js`).
- Modal pesan jersey: isian Nomor punggung (angka 0-99) dan Nama set (maks. 15, otomatis huruf besar), jumlah
  terkunci 1.
- Pesanan saya, daftar pesanan admin, rekap, CSV: tampil nomor dan nama set.

## Tugas

- [ ] T1 api-dev: migrasi (tabel foto, `jenis`, kolom pesanan), endpoint foto, validasi jersey, rekap/CSV,
      privasi, `ROUTES`, tes.
- [ ] T2 web-dev: form jenis + unggah foto (resize di browser), tampilan foto, isian jersey, daftar/rekap.
- [ ] T3 reviewer, T4 perbaikan, build + `npm test`.

## Pertanyaan (default dipakai bila disetujui tanpa catatan)

- **P1.** Foto yang dimaksud adalah foto **barang** yang diunggah admin saat membuat pre-order (bukan foto dari
  member saat memesan)? Default: ya, foto barang oleh admin.
- **P2.** Simpan foto di database (tanpa layanan luar)? Alternatif: Vercel Blob / Cloudinary (butuh akun + API key
  di env). Default: database.
- **P3.** Barang `lainnya` yang menerima `nomorPunggung`/`namaSet`: tolak 400. Default: tolak.
- **P4.** Nomor punggung boleh sama antar member? Default: boleh.
- **P5.** Batas nama set 15 karakter. Default: 15.
