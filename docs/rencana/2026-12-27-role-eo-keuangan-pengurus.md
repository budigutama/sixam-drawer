# Rencana: role EO, Keuangan, dan Pengurus

Tanggal: 2026-12-27
Status: **disetujui** (2026-12-27, default; P3 dan P4 dikonfirmasi user).

## 1. Kebutuhan

1. **EO**: mengelola event (buat, ubah, hapus), kelola peserta dan daftar tunggu, drawing tim, pertandingan dan MOTM,
   kehadiran dan konfirmasi, dokumentasi. Juga menu pre-order merchandise.
2. **Keuangan**: bagian keuangan event (flag pembayaran peserta, rekap keuangan event, posting dan batal posting jurnal)
   dan menu Keuangan.
3. **Pengurus**: hanya-baca untuk laporan keuangan dan laporan pre-order.

## 2. Temuan kondisi sekarang

- `role String @default("user")` (`backend/prisma/schema.prisma:206`) berupa string, bukan enum, sehingga
  **tidak perlu migrasi**.
- `ROLES`, `VALID_ROLES`, `isValidRole`, `isAdmin` di `backend/services/roles.js:7-22`. `validateRole` ada di
  `backend/services/userService.js:99-104`.
- Reset password acak 6 digit hanya dilarang untuk admin (`userService.js:399,455`;
  `frontend/src/UserManagementPage.jsx:878,886`). Akun staf harus ikut dilarang.
- Lupa password mandiri hanya untuk member (`backend/services/lupaPasswordService.js:130,155,254`). Ini dibiarkan:
  password staf di-reset admin.
- `requireRole(...roles)` ada di `backend/middleware/auth.js:96-106`. Role dibaca ulang dari DB setiap request.
- `memberOnly` dan `adminOnly` di `backend/server.js:48-49`, dengan sekitar 70 route `adminOnly`. `isAdmin(req.user)`
  juga dipakai di `server.js:302,303,315,367,658,672`.
- `isAdmin(viewer)` sebagai titik privasi:
  - `attendancePrivacy.js:87,94,101,110` (`ADMIN_ONLY_PARTICIPANT_FIELDS` `:24-32`, `htmPeserta` `:36`,
    `assignments`/`kehadiranDikonfirmasiOleh` `:39`)
  - `eventService.js:203,618,630`
  - `registrationService.js:280`
  - `playerPrivacy.js:29`
  - `dokumentasiService.js:181`
  - `motmVotingService.js:211`
  - `merchandiseService.js:382,483,510`
  - `fotoMerchandiseService.js:188`
- Pesanan merchandise hanya dijaga route. `noHp` pemesan selalu ikut di select (`pesananMerchandiseService.js:144,185`).
- Keuangan: semua route admin ada di `server.js:927-1002`. GET event keuangan, ringkasan, dan jurnal hanya membaca.
- Laporan yang sudah ada:
  - `/keuangan` dan `/events/:id/keuangan` (CSV).
  - Rekap PO `/merchandise/:id/pesanan` (CSV; kolom No. HP di `MerchandiseOrdersPage.jsx:464,808`).
  - Pengurus tidak butuh laporan baru.
- Frontend:
  - `ProtectedRoute adminOnly` dan sidebar di `App.jsx:117-531`; navigasi bawah hanya non-admin (`App.jsx:146`).
  - `useIsAdmin` di `api.js:216`. Ada 109 pemakaian `isAdmin` di 9 file.
- Tes terdampak:
  - `accessControl.test.js` (`USERS` `:27-38`, `TOKENS` `:200-219`, `access` `:222`, `:389-452`).
  - Tes statis yang mengunci `{isAdmin && (` di `frontendKelolaPeserta`, `frontendDaftarTunggu`, `frontendDetailEventLipat`,
    `frontendDrawingTimUx`, `frontendKeuangan`, dan `frontendTemaTampilan`.
  - Guard privasi peserta dan merchandise.

## 3. Keputusan desain

### 3.1 Nilai role
Ada tiga nilai baru: `eo`, `keuangan`, `pengurus`. `user` (member) dan `admin` tetap. Satu akun punya satu role.
Tidak ada migrasi.

### 3.2 Staf tetap member
Staf punya semua kemampuan member: route `memberOnly` dan, bila punya `playerId`, daftar event, Profil Saya, PO pribadi,
dan voting.

### 3.3 Kapabilitas terpusat
- `backend/services/kapabilitas.js` berisi peta role -> kapabilitas, `bisa(user, kap)`, dan `kapabilitasUntuk(user)`.
- Middleware `perlu(kap)`. Role yang tidak dikenal hanya mendapat kemampuan member (gagal tertutup).
- `isAdmin` hanya untuk hal khusus admin. Jangan pakai `isAdmin || isEo`.

| Kapabilitas | admin | eo | keuangan | pengurus | member |
|---|---|---|---|---|---|
| `lihatEventDraft` | ya | ya | ya | tidak | tidak |
| `kelolaEvent` (CRUD event, peserta, daftar tunggu, drawing, pot, pertandingan, MOTM manual/tutup, kehadiran, dokumentasi) | ya | ya | tidak | tidak | tidak |
| `lihatDataPesertaInternal` (potUntukEvent, hadirDitandai*, assignments, kehadiranDikonfirmasiOleh, jumlah suara MOTM, dibuatOleh dokumentasi) | ya | ya | tidak | tidak | tidak |
| `lihatPembayaran` (sudahBayar, catatan, bayarDitandai*, htmPeserta) | ya | ya (baca, P3) | ya | tidak | tidak |
| `ubahPembayaran` | ya | tidak | ya | tidak | tidak |
| `kelolaKeuangan` (rekap event, posting, batal posting) | ya | tidak | ya | tidak | tidak |
| `lihatLaporanKeuangan` (GET keuangan event, ringkasan, jurnal) | ya | tidak | ya | ya | tidak |
| `kelolaMerchandise` (CRUD barang, foto, barang nonaktif, ubah status/pesanan) | ya | ya | tidak | tidak | tidak |
| `lihatLaporanPO` (GET pesanan per barang, rekap) | ya | ya | tidak (P5) | ya | tidak |
| `lihatNoHp` (pemain lain dan pemesan) | ya | ya | ya | tidak | tidak |
| `drawingGenerik` (GET `/api/config`, POST `/api/randomize`) | ya | ya | tidak | tidak | tidak |
| `lihatPemainUnverified`, `kelolaPemain`, `kelolaUser`, ubah config, approval daftar dan reset | ya | tidak | tidak | tidak | tidak |

### 3.4 Matriks route (server.js)

| Kelompok | Kapabilitas |
|---|---|
| GET event/peserta/tim/quota | member (isi dilucuti sesuai kapabilitas) |
| POST/PUT/DELETE event, peserta, daftar tunggu admin, kehadiran, pot/randomize/save-teams, pertandingan/kejadian/MOTM manual/tutup voting, dokumentasi tulis | `kelolaEvent` |
| Pembayaran peserta | `ubahPembayaran` |
| Keuangan event tulis dan posting | `kelolaKeuangan` |
| GET keuangan event, ringkasan, jurnal | `lihatLaporanKeuangan` |
| Merchandise CRUD/foto, ubah status/edit pesanan | `kelolaMerchandise` |
| GET pesanan per barang dan rekap | `lihatLaporanPO` (`noHp` hanya bila `lihatNoHp`) |
| GET `/api/config`, POST `/api/randomize` | `drawingGenerik` |
| POST `/api/config`, tulis data players dan akun, users, approval, permintaan reset | admin |

### 3.5 Privasi
- `attendancePrivacy.js` memecah kolom per kapabilitas: `lihatPembayaran` dan `lihatDataPesertaInternal`.
  `ADMIN_ONLY_PARTICIPANT_FIELDS` tetap berupa gabungan keduanya, untuk guard test.
- `hadir` sebelum konfirmasi tetap null bagi yang tidak punya `kelolaEvent`.
- `playerPrivacy` memakai `lihatNoHp`. Pesanan dan rekap merchandise melucuti `noHp` bila viewer tidak punya `lihatNoHp`.

### 3.6 Frontend
- `/api/me` dan login mengirim `kapabilitas: [...]`.
- `useBisa(kap)`, `ProtectedRoute perlu`, sidebar sesuai kapabilitas, label role.
- Navigasi bawah hanya untuk non-staf.
- Beranda staf memakai dashboard admin yang disaring.
- Klien lama memakai fallback ke `role`.

## 4. Tugas

| # | Tugas | Agen |
|---|---|---|
| T1 | Role + `kapabilitas.js` + `perlu` + `kapabilitas` di `/api/me`/login; reset acak hanya `user`; validasi role; komentar skema; tes `kapabilitas.test.js` + userService. Belum ada route yang berubah. | api-dev |
| T2 | Semua `adminOnly` diganti `perlu(kap)` sesuai 3.4; `isAdmin` di server.js diganti; `accessControl.test.js` lima role (matriks ditulis keras). | api-dev |
| T3 | Privasi per kapabilitas di service (daftar di 2), pelucutan `noHp` pesanan/rekap; tes per role. | api-dev |
| T4 | Tes celah lintas role `roleStafGaps.test.js`. | penguji |
| T5 | Fondasi frontend: `useBisa`, `ProtectedRoute perlu`, sidebar, navigasi bawah, label role, Beranda, Profil, Kelola User (pilihan role, reset acak). | web-dev |
| T6 | Halaman per role (EventDetail, KelolaPeserta, EventTeams, EventMatches, EventDocs, EventManagement, EventKeuangan, Keuangan hanya-baca untuk pengurus, Merchandise/MerchandiseOrders, Players); perbarui tes statis. | web-dev |
| T7 | Review keamanan; usulan pembaruan CLAUDE.md dan `docs/keputusan/2026-12-12-hak-akses-member.md`. | reviewer |

Setiap tahap: `npm test` backend lulus; tahap frontend juga lint + build + salin `backend/public`.

## 5. Risiko

- Akses bisa melebar tanpa sengaja bila `isAdmin` diganti dengan "bukan member".
- `noHp` bisa bocor ke pengurus lewat rekap PO.
- Akun staf masih bisa mendapat password 6 digit (diperbaiki di T1).
- EO bisa menghapus event dan mengonfirmasi kehadiran (poin, tidak bisa dibatalkan).
- Banyak tes statis frontend perlu diperbarui.

## 6. Pertanyaan (default)

- P1 Satu akun satu role: ya.
- P2 HTM dan nilai poin diatur EO dan admin; keuangan hanya membaca.
- P3 EO melihat status bayar (baca saja): ya. *(dikonfirmasi)*
- P4 `noHp` pemain lain terlihat oleh admin, EO, dan keuangan; pengurus tidak. *(dikonfirmasi)*
- P5 Status PO "dibayar" diubah EO dan admin; keuangan tanpa akses PO.
- P6 Beranda staf: dashboard admin yang disaring.
- P7 EO boleh hapus event dan konfirmasi kehadiran: ya.
- P8 EO boleh memakai drawing generik: ya. Melihat pemain Unverified: tidak.
- P9 Pengurus melihat keuangan per event (baca saja): ya.
- P10 CLAUDE.md dan dokumen hak akses diperbarui di T7 setelah izin.

## Hasil

- T1 (api-dev): `roles.js` (5 role), `kapabilitas.js` (baru), `requireKapabilitas` + helper `perlu`, `kapabilitas` di sesi
  (`toSessionUser`), reset acak hanya untuk role `user` (`bolehResetAcak`). Tes `kapabilitas.test.js` + penyesuaian; 6949 lulus.
  Catatan: `docs/panduan/panduan-admin.html:346` masih menyebut reset acak hanya dilarang untuk admin (diperbarui di T5/T7).
- T2 (api-dev): 46 route `adminOnly` -> `perlu(KAP.…)`, 14 tetap `adminOnly`; GET kehadiran ikut `kelolaEvent`. `isAdmin` di
  server.js diganti `bisa(...)` (`includeAccount` = `kelolaUser`, unverified = `lihatPemainUnverified`). `accessControl.test.js`:
  matriks lima role (511 kasus), klaim token palsu, cakupan ROUTES vs server.js. 7564 lulus.
  Celah untuk T3 (wajib sebelum merge): `noHp` pemesan bocor ke pengurus di pesanan/rekap PO; keuangan event draft terlihat
  pengurus (+ `username` pembuat); event draft 404 untuk EO/keuangan; data peserta, `noHp`, pot, `htmPeserta`, dokumentasi
  `dibuatOleh`, suara MOTM, dan merchandise nonaktif masih dilucuti seperti member untuk staf.
- T3 (api-dev): privasi per kapabilitas di `attendancePrivacy` (kelompok pembayaran dan internal), `playerPrivacy`
  (`noHp` = `lihatNoHp`; `email` pemain lain hanya `kelolaPemain`), draft (`lihatEventDraft`), pot/`htmPeserta`,
  dokumentasi, voting MOTM, katalog merchandise (`kelolaMerchandise`), laporan PO (`noHp` = `lihatNoHp`, kolom pesanan
  internal = `kelolaMerchandise`), keuangan (draft disembunyikan, `username` hanya `kelolaKeuangan`). Tidak ada pemanggil
  `isAdmin(` lagi di services/server. Tes `privasiPerKapabilitas.test.js` + guard diperketat; 7611 lulus.
- T4 (penguji): `roleStafGaps.test.js` (180 tes). Menemukan bocor `email` pemain di respons tulis staf; diperbaiki api-dev
  (pembayaran, tambah/ubah peserta, jadikan-peserta difilter per viewer; `participantForViewer`, `ubahPembayaranUntukViewer`).
- T5 (web-dev): `frontend/src/peran.js`, `useBisa`/`useIsStaf`, `ProtectedRoute perlu` (`/drawing`, `/keuangan`,
  `/events/:id/keuangan`, `/merchandise/:id/pesanan`; halaman event tetap cukup login), sidebar, label role, Beranda staf
  disaring, Kelola User lima role. Tes `frontendRoleStaf.test.js`.
- T6 (web-dev): halaman memakai kapabilitas; keuangan menandai bayar di `/events/:id/peserta` ("Status Bayar Peserta");
  EO melihat bayar baca-saja; pengurus hanya-baca di keuangan dan PO (tanpa No. HP); PlayersPage No. HP = `lihatNoHp`,
  email/aksi = `kelolaPemain`, akun = `kelolaUser`. Tes `frontendRoleStafHalaman.test.js`.
- Cek: 7942 tes lulus, lint dan build bersih.
- T7 (reviewer): inti keamanan benar. Temuan dan keputusan user:
  - Drawing generik EO gagal (simpan config adminOnly) -> `POST /api/randomize` menerima `config` di body tanpa menyimpan
    (`services/drawingGenerikService.js`); tombol Simpan hanya admin; Acak tidak lagi menyimpan otomatis.
  - EO bisa menghapus data keuangan lewat hapus event -> hapus event ditolak 409 untuk semua role bila ada peserta sudah
    bayar atau baris rekap keuangan.
  - Promosi akun berpassword sementara -> 409 sampai reset manual. Sisa: race reset acak vs promosi bersamaan (keduanya
    admin) belum ditutup.
  - Laporan PO barang nonaktif hanya `kelolaMerchandise`; `assignments[].player` disaring untuk EO; respons ubah status
    massal lewat `forViewer`.
  - CLAUDE.md, `docs/keputusan/2026-12-12-hak-akses-member.md`, dan `docs/panduan/panduan-admin.html` diperbarui (izin P10).
- Akhir: 8004 tes lulus, lint dan build bersih. Belum diuji manual di browser per role (butuh DB dev).
