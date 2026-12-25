# Rencana: Edit data pemain secara mandiri (Profil Saya)

Tanggal: 2026-12-26
Status: **disetujui** (2026-12-26, semua default)

## Permintaan

Di Profil Saya, bagian "Data Pemain", member bisa mengubah datanya sendiri. Sekarang bagian itu hanya bisa dibaca
dan hanya admin yang bisa mengubah lewat halaman Pemain.

## Temuan

- "Data Pemain" berasal dari `GET /api/me/profile` (`memberService.getMyProfile`). Tidak ada endpoint tulis untuk
  member.
- Akun daftar mandiri memakai **no. HP sebagai username login** (`daftarService`: `username = noHp`). Mengubah no. HP
  tanpa mengubah username membuat keduanya tidak cocok, padahal halaman Lupa password mencari akun lewat username/no. HP.
  `players.no_hp` dan `users.username` juga unik.
- Validasi yang sudah ada dan bisa dipakai ulang: nama (`playerService.validatePlayerData`), email
  (`emailPemain.normalisasiEmail`), dan posisi (GK/DEF/MID/FW).

## Field yang bisa diubah sendiri

| Field | Member | Alasan |
| --- | --- | --- |
| Nama | **ya** | wajib, tanpa karakter kontrol, panjang maksimal sama dengan daftar mandiri (`daftarService.validasiNama`) |
| Email | **ya** | opsional; dikosongkan berarti dihapus |
| Posisi favorit | **ya** | GK / DEF / MID / FW; hanya posisi default, posisi di event yang sudah didaftar tidak berubah |
| No. HP | **tidak** | dipakai sebagai username login; perubahan lewat admin (lihat Pertanyaan 1) |
| Skill pot | tidak | dipakai untuk keadilan drawing; hanya admin |
| Tanggal bergabung, status | tidak | data administrasi; hanya admin |

## Rancangan

### Backend

- `PUT /api/me/profile` (memberOnly, akun yang terhubung ke pemain) dengan body
  `{ nama?, email?, posisiDefault? }`.
  - Field lain di body (`noHp`, `skillPot`, `isActive`, `tglBergabung`, `playerId`, ...) **ditolak 400**, sehingga
    tidak ada yang diam-diam diabaikan.
  - `playerId` selalu diambil dari akun, bukan dari body.
  - Akun tanpa pemain terhubung -> 404 "Akun Anda tidak terhubung ke data pemain."
  - Pemain nonaktif -> 403.
  - Body tanpa field apa pun -> 400.
  - Saat `mustChangePassword` aktif tetap ditolak 403 oleh middleware yang sudah ada.
- Logika di service baru `memberService.ubahProfilSaya(user, body)`, memakai `daftarService.validasiNama`, `validasiPosisi`, dan `emailPemain.normalisasiEmail` yang sudah ada.
- Jawaban sama dengan bentuk `GET /api/me/profile` (data milik sendiri saja).
- Route ditambahkan ke tabel `ROUTES` di `tests/accessControl.test.js` (member boleh, publik 401).
- Rate limit tidak diperlukan karena endpoint ini butuh login.
- Tes service mencakup:
  - ubah satu atau beberapa field;
  - field terlarang 400;
  - email kosong menjadi null;
  - nama kosong atau terlalu panjang 400;
  - posisi tidak valid 400;
  - akun tanpa pemain 404;
  - pemain nonaktif 403;
  - data pemain lain tidak bisa disentuh.

### Frontend

- Di kartu "Data Pemain" di `ProfilePage.jsx` ada tombol **Ubah data**. Bagian itu berubah menjadi form ringkas
  (Nama, Email, Posisi favorit) dengan tombol **Simpan** / **Batal**. Field yang tidak bisa diubah tetap tampil sebagai
  teks, dengan catatan kecil: "No. HP, skill pot, dan status hanya bisa diubah admin."
- Validasi di browser sama dengan server, dan pesan galat dari server ditampilkan.
- Setelah tersimpan, data profil dimuat ulang. Nama di sidebar/topbar ikut diperbarui bila memakai nama pemain.
- Fungsi `ubahProfilSaya` di `api.js`.
- Tes di `backend/tests/frontend*.test.js`: tombol dan form ada, memakai `api.js`, field terlarang tidak dikirim.

## Tugas

- [x] T1 (api-dev): `memberService.ubahProfilSaya` + route `PUT /api/me/profile` + `ROUTES` + tes.
- [x] T2 (web-dev): form Ubah data di Profil Saya + `api.js`.
- [x] T3: tes frontend (`tests/frontendProfilSaya.test.js`, `tests/profilSaya.test.js`), lint, build, salin `backend/public`, seluruh `npm test` (6643 lulus). Tangkapan layar belum.
- [ ] T4: review (belum).

## Pertanyaan (default bila tidak dijawab)

1. No. HP **tidak** bisa diubah sendiri, karena dipakai sebagai username login. Perubahan tetap lewat admin (default).
   Alternatif: boleh diubah, dan username login ikut berganti. Ini lebih rumit dan berisiko salah ketik yang membuat
   member tidak bisa login.
2. Nama **boleh** diubah sendiri (default). Alternatif: nama hanya admin.
3. Akun daftar mandiri yang **belum diverifikasi** juga boleh mengubah datanya (default: ya).
4. Admin tidak diberi notifikasi khusus saat member mengubah data (default). Perubahan terlihat di halaman Pemain.
