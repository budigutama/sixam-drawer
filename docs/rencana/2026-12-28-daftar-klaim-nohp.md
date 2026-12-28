# Rencana: "Daftar sebagai member" untuk nomor HP yang sudah dikenal

Tanggal: 2026-12-28 · Branch: `feat/daftar-klaim-nohp` · Status: **disetujui 2026-12-28 dengan keputusan pemilik di bagian 4a (menggantikan D1-D4 untuk kasus 1)**

## 1. Latar

Keputusan lama (`docs/rencana/2026-12-19-daftar-member-mandiri.md`, Q2): nomor yang sudah dikenal tidak bisa didaftarkan
sendiri ("Nomor ini sudah terdaftar. Hubungi admin untuk dibuatkan akun.").

Permintaan pemilik:
1. Pemain ada tanpa akun -> buat user dan tautkan ke pemain itu.
2. User ada tanpa pemain -> buat pemain dan tautkan ke user itu.
3. Keduanya ada -> arahkan ke login; bila lupa, opsi reset password.

Endpoint daftar publik (tanpa login); siapa pun bisa mengetik nomor siapa pun. Kasus 1 dan 2 apa adanya tidak aman,
jadi rencana ini memenuhi tujuannya dengan pembuktian kepemilikan.

## 2. Temuan kode

- `backend/services/daftarService.js`: aturan Q2 (12-13, 35); `nomorDipakai` (148-159) tidak membedakan pemain/akun;
  `cekNoHp` (165-168) hanya `{ terdaftar }`; `daftar` (175-216) transaksi + P2002 -> 409; `setujuiPendaftaran`
  mengaktifkan pemain (257-263); `tolakPendaftaran` menghapus akun dan pemain (315-317).
- `backend/server.js`: `POST /api/daftar/cek-nohp` (170-179, `cek_hp`), `POST /api/daftar` (184-192, `daftar`),
  `POST /api/lupa-password` (199-207, `lupa_pw`).
- `frontend/src/DaftarPage.jsx` layar lama (131-144); `LoginPage.jsx` username kosong (33), tautan lupa password (135);
  `LupaPasswordPage.jsx` belum menerima nomor terisi.
- `backend/services/statusAkun.js`: akun Unverified **bisa login** (15-16); `FILTER_PEMAIN_TERVERIFIKASI` (60-62)
  menyembunyikan pemain berakun belum diverifikasi dari daftar pemain, leaderboard, detail.
- `authService.js` (130-135): login dengan `username` persis. `userService.js`: username bebas (26), akun buatan admin
  bisa ber-username selain No. HP; admin sudah bisa menautkan user ke pemain (`PUT /api/users/:id`, 128-137).
- `nomorHp.js` (23-41): bentuk kanonik `08…` dan bentuk setara. `players.no_hp` unik per string (bentuk berbeda bisa ganda).
- `lupaPasswordService.js`: `ajukan` (141-172) jawaban selalu sama, hanya untuk akun member aktif; `setujui` (230-286)
  password sementara 6 digit, `mustChangePassword`, 48 jam, dikirim admin lewat WhatsApp.
- Tidak ada infrastruktur OTP WhatsApp.
- Rate limit publik per IP/jam: `daftar` 5, `cek_hp` 20, `lupa_pw` 5; global 30/300/30. Jenis baru butuh migrasi CHECK
  `login_attempts`.
- Skema: `User.username @unique`, `User.playerId @unique` (`onDelete: SetNull`), `Player.noHp @unique`. Komentar
  `schema.prisma` 221 tentang Unverified sudah usang.

## 3. Analisis risiko

### Kasus 1 (pemain tanpa akun)
Ancaman: pengambilalihan identitas oleh siapa pun yang tahu nomor member.
- Memakai status Unverified yang ada **tidak aman**: akun Unverified bisa langsung login dan membaca profil korban
  (`noHp`, email, poin, riwayat, status bayar); pemain asli tersembunyi dari leaderboard selama menunggu; `tolak`
  menghapus pemain; `setujui` mengaktifkan pemain yang sengaja dinonaktifkan.
- Blokir login sampai disetujui admin masih lemah bila pengaju memilih password sendiri.
- OTP: tidak ada infrastruktur, di luar cakupan.
- **Disarankan:** permintaan akun, tanpa password dari pengaju. Admin menyetujui, server membuat user dengan password
  sementara 6 digit, admin mengirimnya lewat WA **ke `players.no_hp` tercatat**. Penyerang tidak pernah menerima password.
- Jangan pernah menampilkan nama/data pemain ke pengaju; jawaban identik untuk semua nomor.

### Kasus 2 (akun tanpa pemain)
Biasanya akun staf/admin; hanya terdeteksi bila username sama dengan nomor. Membuat pemain lewat endpoint publik berarti
orang tak dikenal mengubah akun orang lain. **Aman:** endpoint publik tidak mengubah akun; login dulu, lalu data pemain
dilengkapi admin atau sendiri lewat endpoint ber-login (Q3).

### Kasus 3 (keduanya ada)
Arahkan ke login (nomor terisi) dan lupa password (nomor terisi). Username akun buatan admin bisa bukan nomor; layar
menjelaskan untuk memakai Lupa password. Akun nonaktif/`mustChangePassword` tidak berubah perilaku.

### `cek-nohp`
Sudah membocorkan satu bit (nomor dikenal atau tidak), dibatasi rate limit; sulit dihilangkan karena `daftar` tetap
menolak nomor ganda. Pertahankan boolean; **jangan** tambah status pemain/akun/lengkap (memudahkan memilih korban).

### Lintas kasus
Rate limit pakai `lupa_pw`. Satu permintaan menunggu per pemain (unik). Setujui dalam transaksi dengan `FOR UPDATE` dan
cek ulang. Pemain nonaktif atau nomor ganda lintas bentuk: tidak dibuat permintaan (diam).

## 4. Keputusan desain (default aman)

- **D1.** `cek-nohp` tetap `{ terdaftar: boolean }`.
- **D2.** Satu layar "Nomor sudah terdaftar" di `DaftarPage`: "Sudah punya akun? Masuk" (ke `/login`, username terisi
  lewat `location.state`, bukan URL) dan "Belum punya akun atau lupa password? Minta password lewat admin" (ke
  `/lupa-password`, nomor terisi), plus petunjuk username akun buatan admin.
- **D3.** `POST /api/lupa-password` diperluas: setelah logika lama, bila tepat satu pemain aktif dengan nomor setara, belum
  punya user, dan tidak ada user ber-username setara -> buat permintaan akun pemain. Jawaban tetap sama.
- **D4.** Tabel baru `permintaan_akun_pemain`. Setujui membuat user: username kanonik dari `players.no_hp`, role member,
  `playerId`, password sementara 6 digit, `mustChangePassword`, 48 jam, `daftarMandiri` + `disetujuiPada/Oleh` (langsung
  terverifikasi, tidak bisa kena `tolakPendaftaran`). Respons ke admin: password sementara, nama, `noHp`. Tolak hanya
  menandai permintaan; pemain tidak disentuh, tidak pernah diaktifkan atau dihapus.
- **D5.** Permintaan menunggu dibatalkan otomatis bila admin membuatkan/menautkan akun, mengubah `noHp`, atau menonaktifkan
  pemain; FK `ON DELETE CASCADE`.
- **D6.** Kasus 2 lewat login; opsional `POST /api/me/pemain` (butuh login): allowlist `nama`, `posisiDefault`, `email?`,
  `skillPot` 1, `noHp` dari username bila nomor valid; 409 bila sudah punya pemain, nomor milik pemain lain, atau akun
  belum diverifikasi. Profil Saya menampilkan "Lengkapi data pemain".
- **D7.** Login tidak diubah.
- **D8.** `POST /api/daftar` tidak berubah (409 untuk nomor dikenal).

## 4a. Keputusan pemilik (2026-12-28) — berlaku di atas bagian 4

Pemilik memilih kasus 1 "buat akun sekarang, Unverified" (bukan permintaan + password dari admin), dengan sadar bahwa
ini membuka siapa pun yang tahu nomor member untuk mengajukan klaim.

- **K1. Kasus 1 layar terpisah.** `cek-nohp` membedakan "pemain tanpa akun" dari "nomor dikenal lainnya". Untuk pemain
  tanpa akun, layar menampilkan form buat akun (password dipilih sendiri; data pemain tidak diisi ulang dan **tidak
  ditampilkan** — tidak ada nama/data pemain di respons publik). Diterima: ini membocorkan bahwa member itu belum punya
  akun.
- **K2. Akun klaim dibuat langsung** (tertaut ke pemain yang ada, `daftarMandiri`, belum disetujui) dan ditandai sebagai
  klaim (kolom baru, mis. `User.klaimPemain` atau setara; api-dev memilih, migrasi di DB dev).
- **K3. Tidak bisa login sampai disetujui admin** (khusus akun klaim): login ditolak dengan pesan "menunggu persetujuan
  admin"; tidak ada akses ke profil, poin, atau status bayar member sebelum disetujui. Akun daftar mandiri biasa tetap
  seperti sekarang.
- **K4. Tolak tetap menyimpan pemain:** menolak klaim hanya menghapus akun baru; pemain dan riwayatnya tidak disentuh.
- **K5. Admin melihat tanda "Klaim pemain"** di daftar persetujuan, beserta No. HP yang tercatat di data pemain, agar bisa
  mengecek ke pemilik asli dulu.
- **K6. Setujui** memakai perilaku yang ada (termasuk mengaktifkan pemain; pemilik tidak memilih pengaman "tidak
  mengaktifkan ulang").
- **K7. Pemain asli tetap terlihat** di leaderboard/daftar pemain selama klaim menunggu (pemain sudah terverifikasi
  sebelumnya; `FILTER_PEMAIN_TERVERIFIKASI` tidak boleh menyembunyikannya karena klaim). Default perencanaan, karena login
  klaim sudah diblokir.
- **K8. Kasus 2 dan 3:** satu layar gabungan (Masuk / Lupa password, nomor terisi lewat `location.state`) tanpa memberi
  tahu apakah nomor punya akun atau pemain. Kasus 2 melengkapi data pemain setelah login lewat `POST /api/me/pemain` (D6).
- **K9.** Klaim memakai rate limit `daftar` yang ada. Klaim kedua untuk pemain yang sama ditolak 409 (unik
  `users.player_id`). Pemain nonaktif atau nomor ganda lintas bentuk tidak bisa diklaim (diperlakukan sebagai "nomor dikenal").
- D3-D5 (perluasan lupa password, tabel `permintaan_akun_pemain`) **tidak dikerjakan**. D6-D8 tetap.

## 4b. Keputusan pemilik setelah review keamanan (2026-12-28)

- **K10 (C1).** Setujui akun klaim wajib menolak 409 ("No. HP pemain berubah sejak klaim; tolak klaim ini") bila pemain
  sudah tidak ada/terlepas atau `uraiNoHp(players.no_hp).kanonik !== username` akun klaim; dicek dalam transaksi dengan
  baris pemain dikunci. Kelola User menandai bila nomor berbeda.
- **K11.** Prosedur bila pemilik asli menghubungi admin saat ada klaim menunggu: setujui reset lupa password dulu
  (password sementara via WA ke nomor tercatat menimpa password pengklaim), lalu setujui klaim. Dicatat di panduan admin.
- **K12.** Daftar permintaan reset password admin menandai akun yang masih klaim menunggu, dengan petunjuk K11.
- **K13.** Pesan 400 `POST /api/me/pemain` dan `PUT /api/me/profile` tidak lagi menggemakan nama kolom kiriman secara bebas
  (dibatasi atau pesan umum).
- Ditunda: kunci lintas bentuk nomor (advisory lock) di `buatPemainSaya`/`daftar`; tombol tolak massal klaim.

## 5. Pertanyaan untuk pemilik (default awal; lihat 4a)

1. Kasus 1 lewat permintaan + password dikirim admin via WA: ya.
2. Satu layar gabungan tanpa memberi tahu apakah nomor sudah punya akun: ya.
3. Kasus 2: buat `POST /api/me/pemain` (lengkapi sendiri setelah login): ya.
4. Rate limit pakai bucket `lupa_pw`: ya.
5. Login memakai No. HP untuk username bukan nomor: tidak.
6. Pemain nonaktif tanpa akun: tidak dibuat permintaan.
7. Permintaan tampil di Kelola User ("Aktivasi akun pemain") dan badge Beranda admin: ya.

## 6. Tugas

- **T1 (api-dev)** Skema + migrasi `permintaan_akun_pemain` (`npx prisma migrate dev --name permintaan_akun_pemain`, DB
  dev saja); rapikan komentar `schema.prisma` 221; tes statis migrasi.
- **T2 (api-dev)** `permintaanAkunPemainService.js` (ajukan, daftar menunggu, setujui, tolak), dipanggil dari
  `lupaPasswordService.ajukan`; hook D5 di `userService`/`playerService`; tes `permintaanAkunPemain.test.js` dan perluas
  `lupaPassword.test.js`.
- **T3 (api-dev)** Route admin `GET /api/permintaan-akun-pemain`, `POST .../:id/setujui`, `POST .../:id/tolak`
  (adminOnly); baris `ROUTES`.
- **T4 (api-dev, bila Q3)** `POST /api/me/pemain` + tanda "belum ada pemain" di profil; tes.
- **T5 (web-dev)** `DaftarPage` (D2), `LoginPage` (`location.state`), `LupaPasswordPage` (nomor terisi, teks "belum punya
  akun"), Kelola User "Aktivasi akun pemain", badge Beranda admin, Profil Saya "Lengkapi data pemain"; build disalin.
- **T6 (penguji)** Tes serangan: klaim nomor orang lain, enumerasi, field terlarang, bentuk nomor setara, nomor ganda,
  persetujuan ganda bersamaan, pemain berubah saat menunggu, rate limit, kasus 2 tanpa login.
- **T7 (reviewer)** Review keamanan endpoint publik, privasi, transaksi, migrasi.

## 7. Skema dan migrasi

Satu migrasi baru (tabel `permintaan_akun_pemain`). Hanya di DB dev; produksi lewat deploy. Neon dev pernah P1001, jadi
uji DB bisa tertunda.

## 8. Risiko

- Admin lengah menyetujui: kecil, password selalu ke nomor tercatat; UI menegaskan "kirim HANYA ke nomor ini".
- Kuota global `lupa_pw` dipakai bersama; spam bisa menghalangi permintaan sah selama satu jam.
- Pemain dengan nomor bentuk ganda tidak bisa diklaim otomatis.
- Keputusan bisnis Q2 lama berubah; CLAUDE.md (1.8, 2.1) dan dokumen keputusan diperbarui setelah disetujui.

## Hasil

Status 2026-12-28: 4a + 4b selesai dan direview; migrasi `20261230090000_klaim_pemain` ditulis tangan, **belum
diterapkan ke DB mana pun** (DB di `backend/.env` tertinggal 14 migrasi; menunggu keputusan pemilik). Uji manual tertunda.

- **api-dev:** `cek-nohp` tiga keadaan `{ terdaftar, bisaKlaim }`; `POST /api/daftar/klaim` (rate limit `daftar`,
  allowlist `{noHp, password}`, transaksi + `FOR UPDATE`); kolom `User.klaimPemain`; login 403
  `KLAIM_MENUNGGU_PERSETUJUAN` hanya setelah password cocok; `requireAuth` 401; tolak klaim hanya hapus akun;
  `FILTER_PEMAIN_TERVERIFIKASI` tidak menyembunyikan pemain karena klaim; `POST /api/me/pemain`; `GET /api/users` +
  `klaimPemain`, `player.noHp`, `klaimNomorBerbeda`. 4b: setujui klaim 409 bila nomor berubah/pemain hilang (K10),
  `akunKlaimMenunggu` di daftar reset (K12), pesan 400 tetap (K13).
- **web-dev:** `DaftarPage` (layar klaim, layar gabungan), `LoginPage`/`LupaPasswordPage` (`location.state`), `api.js`,
  `App.jsx` (401 klaim), `ProfilePage` ("Lengkapi data pemain"), `UserManagementPage` (badge "Klaim pemain", "No. HP
  berubah" + Verifikasi nonaktif, "Akun klaim menunggu" + petunjuk K11), panduan admin subbagian "Klaim pemain".
- **penguji:** `daftarKlaim.test.js`, `daftarKlaimSerangan.test.js`, `frontendDaftarKlaim.test.js` (+ tes lama
  disesuaikan); uji mutasi tertangkap kecuali mutan ekuivalen.
- **reviewer:** C1 ditutup oleh K10; P1 (bundle untracked) ditutup saat commit. Saran tertunda: urutan kunci
  setujui/tolak daftar mandiri biasa (sudah ada sebelum branch ini), advisory lock lintas bentuk nomor, tolak massal klaim.
- **Cek akhir:** lint bersih; build tersalin (bundle `index-BhV3hasQ.js` / `index-BJF2U32v.css`, satu `<html`);
  `npx vitest run --maxWorkers=4 --minWorkers=1`: 86 file, 8611 tes lulus. `npm test` default: 8610 lulus, 1 gagal
  (`loginRateLimit.test.js` timeout 5 s, juga gagal di `main`; tidak terkait branch ini).
