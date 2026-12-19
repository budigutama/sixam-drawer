# Rencana: daftar member mandiri dari halaman login, dan judul + logo di halaman login

Status: **disetujui pemilik 2026-12-19 ("yes approve": semua default Q1-Q5)**

## Permintaan

a. Di halaman login, tambahkan opsi daftar untuk calon member yang belum terdaftar:
   1. Cek dulu berdasarkan nomor HP.
   2. Daftar dengan mengisi field data pemain.
   3. Sekaligus buat akun login, dengan nomor HP sebagai username.

b. Ubah judul halaman login menjadi "6AM Football Community" dan tambahkan logo.

## Kondisi sekarang

- **Pemain dan akun:** pemain (`players`) hanya dibuat admin. Akun login juga dibuat admin per pemain (`POST /api/players/:id/account`).
  Pemain baru wajib ganti password saat login pertama.
- **Nomor HP:**
  - `players.no_hp` bersifat unik. Format yang divalidasi: `08…` atau `+62…`, 8–12 digit setelah prefiks.
  - Satu nomor bisa tersimpan dalam dua bentuk (`0812…` dan `+62812…`), dan keduanya tidak dianggap sama oleh database.
  - `noHp` tidak pernah dikirim ke non-admin (`services/playerPrivacy.js`).
- **Username:** 3–30 karakter `A-Za-z0-9._-` (`userService.js`). Angka saja diperbolehkan.
- **Rate limit:** sudah ada untuk login (`loginRateLimitService`, tabel `login_attempts`). Belum ada endpoint publik yang membuat data.

## Pertimbangan keamanan (penting)

Endpoint ini **publik** (tanpa login) dan **membuat data**. Ini pertama kalinya aplikasi punya endpoint seperti itu.

1. **Pengambilalihan akun.** Bila nomor HP sudah milik pemain yang belum punya akun, siapa pun yang tahu nomor itu bisa "mengklaim"
   pemain tersebut beserta poin dan riwayatnya. Usulan: nomor yang sudah terdaftar **tidak bisa** didaftarkan sendiri. Pesannya:
   "Nomor ini sudah terdaftar. Hubungi admin untuk dibuatkan akun."
2. **Membocorkan siapa saja member.** Fitur cek nomor HP memberi tahu apakah sebuah nomor terdaftar. Dampaknya kecil, karena isinya
   hanya ya/tidak tanpa nama atau data lain, tetapi tetap dibatasi rate limit.
3. **Spam pendaftaran.** Siapa pun bisa membuat banyak akun palsu. Usulan:
   - rate limit per IP: misalnya 5 pendaftaran dan 20 cek nomor per jam, memakai tabel `login_attempts` atau mekanisme yang sama;
   - **akun baru menunggu persetujuan admin** (Q1).
4. **Skill pot.** Pot dipakai untuk keadilan drawing tim, jadi calon member **tidak** mengisi pot sendiri. Pemain baru mendapat pot
   bawaan (Q3), dan admin bisa mengubahnya kemudian.

## Bagian A: daftar mandiri

### Alur di layar

1. Halaman login mendapat tautan "Belum terdaftar? Daftar di sini", yang membuka `/daftar` (publik).
2. **Langkah 1, cek nomor HP:**
   - Calon member mengisi nomor HP, yang dinormalisasi: `08…`, `628…`, dan `+628…` dianggap sama.
   - Bila sudah terdaftar, tampil pesan "sudah terdaftar, silakan login atau hubungi admin" dengan tautan ke login.
   - Bila belum terdaftar, lanjut ke langkah 2.
3. **Langkah 2, data diri:** nama, posisi favorit (GK/DEF/MID/FW), password, dan ulangi password (min. 8 karakter).
   - Tanggal bergabung otomatis hari ini (WIB).
   - Nomor HP tampil terkunci, sebagai username.
4. **Selesai.** Tampilan bergantung pada Q1:
   - **Dengan persetujuan admin:** "Pendaftaran diterima. Akun Anda aktif setelah disetujui admin."
   - **Langsung aktif:** pengguna langsung login.

### Server

- `POST /api/daftar/cek-nohp` (publik) dengan body `{ noHp }` mengembalikan `{ terdaftar: boolean }`.
  Bentuk nomor divalidasi dan rate limit per IP diterapkan.
- `POST /api/daftar` (publik) dengan body `{ noHp, nama, posisiDefault, password }`. Dalam satu transaksi:
  - Normalisasi nomor ke bentuk kanonik `08…`. Cek unik terhadap **semua bentuk** nomor yang sama di `players.no_hp`,
    dan cek username yang sama di `users`. Bila bentrok, tolak 409 dengan pesan umum.
  - Buat `Player`: `nama`, `noHp` kanonik, `tglBergabung` hari ini, `posisiDefault`, dan `skillPot` bawaan (Q3).
    `isActive` mengikuti Q1.
  - Buat `User`: `username` = nomor HP kanonik, password di-hash (bcrypt, sama dengan yang ada), `role` member, `playerId` pemain itu,
    `mustChangePassword = false` karena password dipilih sendiri. `isActive` mengikuti Q1.
  - Kolom baru `users.daftar_mandiri` (boolean, default false), atau tanda serupa, agar admin bisa menyaring
    "menunggu persetujuan".
- Body hanya menerima field yang diizinkan (allowlist). `role`, `skillPot`, `isActive`, dan `playerId` dari body diabaikan.
- Respons tidak pernah mengirim `noHp` pemain lain, dan tidak membedakan "nomor milik pemain" dari "nomor dipakai sebagai username".
- Login untuk akun yang menunggu persetujuan ditolak dengan pesan "Akun Anda menunggu persetujuan admin."
  Pesan ini hanya muncul bila password benar, supaya tidak membocorkan informasi.
- Kedua route publik ditambahkan ke tabel `ROUTES` di `tests/accessControl.test.js` sebagai publik, dan ke catatan akses di CLAUDE.md.

### Admin

- Halaman Kelola User mendapat filter atau badge "Menunggu persetujuan" untuk akun daftar mandiri yang belum aktif,
  serta tombol ikon **Setujui**: akun dan pemainnya diaktifkan sekaligus.
- Badge kecil di Beranda admin: "N pendaftar menunggu persetujuan".
- Admin bisa menolak dengan menonaktifkan, atau menghapus bila belum punya aktivitas, memakai aksi yang sudah ada.

## Bagian B: judul + logo halaman login

- Logo lambang (`/icons/icon-192.png`, sekitar 96 px) di atas judul **"6AM Football Community"**.
  Ejaan mengikuti tulisan di lambang; permintaan menulis "6am footbal comunity".
- Subjudul tetap: "Masukkan username dan password untuk melanjutkan". Ditambah petunjuk kecil "Username member = nomor HP"
  untuk akun daftar mandiri.
- Judul tab browser (`<title>`) dan manifest tetap "Six A.M. Fun Football". Bila ingin ikut diganti, lihat Q5.

## Tugas

| No | Agen | Tugas |
| --- | --- | --- |
| T1 | api-dev | Normalisasi nomor HP (fungsi murni + tes). Migrasi `users.daftar_mandiri` (offline + CHECK bila perlu). Service `daftarService` (cek nomor, daftar dalam transaksi). Rate limit per IP untuk dua route publik. Login menolak akun menunggu persetujuan. Admin setujui (`POST /api/users/:id/setujui` atau perluas aksi aktifkan). `ROUTES` + tes akses + tes privasi. |
| T2 | web-dev | Halaman `/daftar` (2 langkah). Tautan di login. Logo + judul login. Badge/filter dan tombol Setujui di Kelola User. Badge di Beranda admin. |
| T3 | penguji | Tes celah, termasuk serangan: klaim nomor yang sudah ada, field terlarang di body, bentuk nomor beda, rate limit, enumerasi. |
| T4 | reviewer | Review keamanan khusus endpoint publik. |
| T5 | web-dev/api-dev | Perbaikan, lalu build disalin. |

## Pertanyaan untuk pemilik (default dipakai bila "approve")

- **Q1 Persetujuan admin.** Akun daftar mandiri **tidak aktif sampai disetujui admin**, untuk mencegah akun palsu dan orang asing
  ikut event. *Default: ya, butuh persetujuan.*
- **Q2 Nomor yang sudah terdaftar** (pemain ada, dengan atau tanpa akun) tidak bisa didaftarkan sendiri; calon member diarahkan ke admin.
  *Default: ya.*
- **Q3 Skill pot pemain baru** = 1 (bawaan database saat ini), lalu admin menyesuaikan. *Default: ya.* Sebutkan bila ingin nilai lain,
  misalnya 3 (tengah).
- **Q4 Rate limit:** 5 pendaftaran dan 20 cek nomor per IP per jam. *Default: ya.*
- **Q5 Judul tab dan nama aplikasi** tetap "Six A.M. Fun Football"; hanya halaman login yang menjadi "6AM Football Community".
  *Default: ya.*

## Catatan risiko

- **Migrasi baru** (`users.daftar_mandiri`) belum bisa diuji di Neon dev (P1001), sama seperti sebelumnya.
- **Endpoint publik** menambah permukaan serangan. Review keamanan (T4) wajib sebelum merge.

## Checklist

- [x] Rencana disetujui
- [ ] T1 Backend
- [ ] T2 Frontend
- [ ] T3 Tes
- [ ] T4 Review keamanan
- [ ] T5 Perbaikan + build disalin
