# Rencana: lupa password dari halaman login

Status: **disetujui pemilik 2026-12-23 ("yes approve": semua default Q1-Q4)**

## Permintaan

Di halaman login, member yang lupa password bisa mereset passwordnya:

1. Member mengisi username (nomor HP).
2. Sistem membuat password acak berupa 6 digit angka.
3. Akun ditandai wajib ganti password (`mustChangePassword`).

## Kondisi sekarang

- **Reset oleh admin:** admin sudah bisa mereset password di Kelola User (`POST /api/users/:id/reset-password`).
  - Admin mengetik password baru (minimal 8 karakter).
  - Akun lalu ditandai `mustChangePassword`.
  - `tokenVersion` naik, sehingga semua sesi lama dicabut.
  - Kunci rate limit login untuk username itu dibuka.
- **Username:** akun daftar mandiri memakai nomor HP sebagai username. Akun yang dibuat admin bisa memakai username lain.
- **Belum ada saluran kirim pesan:** aplikasi tidak punya gateway SMS/WhatsApp atau email. Yang ada hanya tautan `wa.me`
  (`tautanWhatsApp` di `drawingTimUx.js`), yang membuka WhatsApp di HP si pengirim.
- **Rate limit publik:** sudah tersedia untuk endpoint tanpa login (`rateLimitPublikService`, dipakai `/api/daftar`).

## Pertimbangan keamanan (penting)

Kalau password baru langsung ditampilkan di layar setelah nomor HP diisi, **siapa pun yang tahu nomor HP seorang member bisa
mengambil alih akunnya**. Nomor HP mudah didapat, misalnya dari grup WhatsApp komunitas. Pelaku bisa:

- masuk sebagai member itu;
- mendaftar atau membatalkan event atas namanya;
- memesan merchandise atas namanya;
- melihat data pribadinya.

Selain itu, pemilik akun yang asli terkunci dari akunnya sendiri.

Karena belum ada saluran untuk mengirim password **ke HP pemilik nomor itu**, alurnya dibuat sebagai **permintaan reset yang
disetujui admin**:

1. **Member:** di halaman login, ketuk "Lupa password?" lalu isi nomor HP. Jawaban selalu sama, baik nomornya terdaftar atau tidak:
   "Permintaan terkirim. Admin akan mengirim password baru lewat WhatsApp ke nomor ini." Dengan begitu fitur ini tidak bisa dipakai
   untuk mengecek nomor mana yang terdaftar. Password lama **tetap berlaku** sampai admin menyetujui, jadi permintaan iseng tidak
   mengunci siapa pun.
2. **Admin:** melihat permintaan di Beranda (Perlu tindakan) dan di Kelola User, lalu menekan **Setujui**. Server lalu:
   1. membuat password acak 6 digit dengan `crypto.randomInt`;
   2. menyimpan hash-nya;
   3. menandai `mustChangePassword`;
   4. menaikkan `tokenVersion`;
   5. membuka kunci rate limit;
   6. menampilkan password **sekali saja** kepada admin, beserta tombol **Kirim via WhatsApp**. Tombol ini membuka `wa.me/<nomor HP
      member>` dengan pesan berisi password sementara.
3. **Member:** login dengan password 6 digit itu, lalu wajib membuat password baru (minimal 8 karakter, aturan yang sama dengan
   sekarang).

Admin juga bisa **Tolak** permintaan, misalnya jika bukan pemilik nomor yang meminta.

> Alternatif tanpa admin (password dikirim otomatis) butuh gateway WhatsApp/SMS berbayar, misalnya Fonnte, Wablas, atau Twilio,
> dengan API key di env. Alternatif itu bisa direncanakan terpisah (lihat Q1).

## Server

- **Migrasi `permintaan_reset_password`:**
  - kolom: `id`, `user_id` (FK cascade), `dibuat_pada`, `ip`, `status` (`menunggu` / `disetujui` / `ditolak`), `diproses_pada`,
    `diproses_oleh`;
  - satu permintaan `menunggu` per user, memakai kolom kunci unik seperti `jurnal.kunci_posting_aktif`;
  - CHECK pada `status`;
  - ditulis offline dengan `prisma migrate diff`, karena DB dev tidak bisa dihubungi (P1001).
- **Service `lupaPasswordService.js`:**
  - `ajukan(noHp, ip)`:
    - nomor dinormalisasi dengan fungsi yang sama seperti daftar mandiri, sehingga bentuk `08…`, `+62…`, dan `62…` dianggap sama;
    - akun dicari dari username, atau dari `noHp` pemain yang tertaut ke akun;
    - akun tidak aktif atau admin diabaikan;
    - jawabannya selalu sama.
  - `setujui(admin, permintaanId)` mengembalikan `{ passwordSementara, noHp, nama }` satu kali dan tidak menyimpan password dalam
    bentuk teks.
  - `tolak(admin, permintaanId)`.
  - `daftarMenunggu()`.
- **Password sementara:** 6 digit adalah pengecualian khusus. Aturan minimal 8 karakter tetap berlaku untuk password yang dibuat
  user. Akun dengan `mustChangePassword` hanya bisa mengganti password (aturan yang sudah ada), sehingga password 6 digit tidak bisa
  dipakai untuk hal lain.
- **Rate limit publik:** misalnya 5 permintaan per IP per jam. Satu permintaan aktif per akun (lihat Q3).
- **Route:**
  - publik: `POST /api/lupa-password`;
  - admin: `GET /api/permintaan-reset-password`, `POST /api/permintaan-reset-password/:id/setujui`,
    `POST /api/permintaan-reset-password/:id/tolak`;
  - semua route masuk ke tabel `ROUTES` beserta tes aksesnya.
- **Admin `POST /api/users/:id/reset-password`:** body boleh kosong. Bila kosong, server membuat password 6 digit dengan cara yang
  sama (lihat Q2).

## Kontrak API

Semua respons memakai amplop `{ data }`, kecuali yang disebut lain. Error memakai `{ error }`.

- `POST /api/lupa-password` (publik, rate limit `rateLimitPublik` jenis baru `lupa_password`, 5/jam/IP)
  - Body `{ noHp }`. Format nomor tidak valid -> 400 (sama seperti `/api/daftar/cek-nohp`).
  - Selain itu SELALU 200 `{ data: { pesan: "Permintaan terkirim. Admin akan mengirim password baru lewat WhatsApp ke nomor ini." } }`,
    baik nomor terdaftar, tidak terdaftar, akun nonaktif, akun admin, maupun permintaan yang sudah menunggu.
  - Terlalu banyak -> 429 `{ error, retryAfter }` + header `Retry-After`.
- `GET /api/permintaan-reset-password` (admin): permintaan berstatus `menunggu`, terlama dulu.
  `{ data: [{ id, dibuatPada, user: { id, username }, pemain: { id, nama, noHp } | null }] }`.
- `POST /api/permintaan-reset-password/:id/setujui` (admin) -> 200
  `{ data: { passwordSementara: "123456", username, nama, noHp } }` (`nama`/`noHp` null bila akun tanpa pemain;
  saat itu `noHp` diambil dari username bila username berupa nomor HP valid). 404 bila tidak ada; 409 bila bukan `menunggu`
  atau akun sudah nonaktif/admin.
- `POST /api/permintaan-reset-password/:id/tolak` (admin) -> 200 `{ data: { id, status: "ditolak" } }`. 404/409 sama.
- `POST /api/users/:id/reset-password` (admin): body `{ password }` seperti sekarang -> `{ success: true }` (tidak berubah).
  Body tanpa `password` (atau `{ acak: true }`) -> server membuat 6 digit: `{ success: true, data: { passwordSementara } }`.
- `GET /api/users` (admin): tiap user mendapat `permintaanResetMenunggu: boolean` (tidak masuk sesi/`requireAuth`).

## Frontend

- **Halaman login:** tautan "Lupa password?" menuju halaman `/lupa-password` yang publik. Halaman ini punya satu isian nomor HP dan
  menampilkan pesan yang sama apa pun hasilnya.
- **Kelola User:** badge/filter "Minta reset password" serta tombol Setujui dan Tolak. Setelah Setujui, muncul modal berisi password
  sementara (bisa disalin) dan tombol Kirim via WhatsApp.
- **Beranda admin:** "Perlu tindakan" menampilkan jumlah permintaan reset yang menunggu.
- **Panduan pengguna:** ditambah bagian "Lupa password", di `docs/panduan/` dan di artifact.

## Tugas

| No | Agen | Tugas |
| --- | --- | --- |
| T1 | api-dev | Migrasi, `lupaPasswordService`, route publik (dengan rate limit) dan route admin, reset admin dengan password 6 digit otomatis, `ROUTES`, tes. |
| T2 | web-dev | Halaman `/lupa-password`, tautan di login, aksi di Kelola User, modal password sementara dengan tautan WA, Beranda admin. Build disalin. |
| T3 | penguji | Tes celah: enumerasi nomor (jawaban dan waktu respons seragam), bentuk nomor yang berbeda, akun nonaktif/admin, rate limit, password lama tetap berlaku sebelum disetujui, sesi lama dicabut setelah disetujui. |
| T4 | reviewer | Review keamanan endpoint publik. |
| T5 | web-dev/api-dev | Perbaikan, build ulang, tes lengkap. |

## Pertanyaan untuk pemilik (default dipakai bila "approve")

- **Q1 Alur:** permintaan → admin setujui → admin kirim password lewat WhatsApp. *Default: ya.* Password **tidak** ditampilkan
  langsung di layar member, karena akan membuka celah pengambilalihan akun. Bila ingin pengiriman otomatis, perlu gateway WhatsApp
  berbayar (rencana terpisah).
- **Q2 Reset oleh admin di Kelola User** juga bisa menghasilkan password 6 digit otomatis, sementara mengetik password manual tetap
  bisa. *Default: ya.*
- **Q3 Batas:** 5 permintaan per IP per jam, dan satu permintaan aktif per akun (permintaan ulang tidak membuat baris baru).
  *Default: ya.*
- **Q4 Akun admin** tidak bisa direset lewat halaman lupa password; admin direset oleh admin lain. *Default: ya.*

## Catatan risiko

- **Migrasi baru** belum bisa diuji di Neon dev (P1001). Setelah merge, cek log build produksi Vercel.
- **Password 6 digit** hanya berlaku sampai member menggantinya. Login dengan password itu tetap dibatasi rate limit login yang sudah
  ada.

## Hasil review (T4) dan perbaikan (T5)

- **Masa berlaku password sementara 48 jam** (`users.password_sementara_sampai`). Login dengan password 6 digit yang sudah lewat
  48 jam ditolak 401 "Password sementara sudah kedaluwarsa. Minta reset password lagi." Pesan ini hanya muncul bila passwordnya benar.
  Kolom dikosongkan saat member mengganti password atau admin mengetik password manual.
- **Reset acak 6 digit tidak bisa untuk akun admin** (409); admin direset dengan password manual.
- **Permintaan menunggu otomatis `dibatalkan`** saat admin mereset password, member mengganti password sendiri, atau akun/pemain
  dinonaktifkan, sehingga Setujui yang terlambat tidak menimpa password yang sudah dikirim.
- **Reset acak harus eksplisit** `{ acak: true }`; body kosong tetap 400.
- **IP tidak disimpan mentah**: kolom `ip_hash` (HMAC, sama dengan rate limit). Baris yang sudah diproses > 90 hari dihapus otomatis.
- **Risiko diterima:** waktu respons `POST /api/lupa-password` sedikit berbeda untuk nomor yang punya akun (satu INSERT); info
  "nomor terdaftar" sudah terbuka lewat `/api/daftar/cek-nohp`. Kuota global 30/jam bisa dihabiskan penyerang; admin tetap bisa
  mereset dari Kelola User.

## Checklist

- [x] Rencana disetujui
- [x] T1 Backend
- [x] T2 Frontend
- [x] T3 Tes
- [x] T4 Review keamanan
- [x] T5 Perbaikan + build disalin
