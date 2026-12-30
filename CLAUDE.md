# Team Drawer (Six A.M. Fun Football)

## Tentang aplikasi

Aplikasi web untuk komunitas, terutama komunitas sepak bola, yang juga bisa dipasang di Android sebagai PWA.
Fungsinya mengelola member, event komunitas, poin keaktifan member, pre-order merchandise, dan pengacakan
pemain ke tim secara adil berdasarkan posisi dan skill pot. Setelah login semua peran mendarat di Beranda (`/`).

## Peran pengguna

- **Admin**: semua kapabilitas; satu-satunya yang mengelola user/akun dan role, data pemain, config drawing,
  approval daftar mandiri, dan permintaan reset password.
- **EO** (`eo`): kelola event (buat/ubah/hapus, peserta, daftar tunggu, drawing dan pot, pertandingan, MOTM manual/tutup
  voting, kehadiran dan konfirmasi, dokumentasi), kelola merchandise dan pesanan, laporan PO, drawing generik. Melihat
  status bayar (baca saja) dan No. HP.
- **Keuangan** (`keuangan`): ubah status bayar dan catatan peserta, rekap keuangan event, posting/batal posting, laporan
  keuangan. Melihat event draft dan No. HP. Tanpa akses PO.
- **Pengurus** (`pengurus`): hanya baca laporan keuangan (tanpa event draft, tanpa username) dan laporan PO (tanpa No. HP
  dan kolom admin).
- **Member** (`user`): anggota komunitas yang login ke web/mobile dengan tampilan member. Bisa melihat profil
  dan poinnya, mendaftar event, melihat hasil dan riwayat event, dan memesan merchandise.

Semua staf juga member (profil, daftar event, PO pribadi, voting bila punya `playerId`). Satu akun satu role. Akses staf
ditentukan kapabilitas (`backend/services/kapabilitas.js`), bukan perbandingan string role.

## Peta fitur

Status: **[ada]** sudah berjalan, **[sebagian]** ada tapi belum lengkap, **[rencana]** belum dibuat.

1. **Manajemen user dan login** [ada]
   1. Login dengan username dan password; password disimpan sebagai hash. [ada]
   2. Hak akses per peran (admin / eo / keuangan / pengurus / member) yang dicek di server, bukan hanya di frontend. [ada: JWT di header Authorization, `middleware/auth.js`]
   3. Admin dapat menambah, menonaktifkan, dan me-reset password user. [ada: halaman Kelola User, `/api/users`]
   4. Logout, ganti password, dan reset password mencabut semua sesi di server. [ada: `tokenVersion` di DB, klaim `tv` di JWT]
   5. Wajib ganti password saat login pertama dan setelah di-reset admin. [ada: `mustChangePassword`]
   6. Rate limit percobaan login. [ada: `services/loginRateLimitService.js`, tabel `login_attempts`; verifikasi prod tertunda]
   7. Role staf EO, Keuangan, Pengurus berbasis kapabilitas (lihat Peran pengguna). [ada: `services/kapabilitas.js`,
      `frontend/src/peran.js`; rencana `docs/rencana/2026-12-27-role-eo-keuangan-pengurus.md`; uji manual per role tertunda]
   8. Lupa password: member mengajukan dari halaman login, admin menyetujui dan mengirim password acak 6 digit lewat
      WhatsApp. Jawaban selalu sama (tidak membocorkan nomor terdaftar); password lama berlaku sampai disetujui.
      [ada: `services/lupaPasswordService.js`, `POST /api/lupa-password`, admin `/api/permintaan-reset-password`; migrasi
      `20261228090000_permintaan_reset_password`]
2. **Manajemen member** [ada]
   1. Registrasi member: nama, no. HP, tanggal bergabung, posisi favorit, skill pot. [ada: data pemain; akun login dibuat admin per pemain]
      Daftar mandiri dari halaman login: cek no. HP, isi data pemain, akun dibuat dengan no. HP sebagai username; nomor yang
      sudah terdaftar tidak bisa diklaim; akun berstatus Unverified sampai disetujui admin. [ada: `services/daftarService.js`,
      `POST /api/daftar/cek-nohp`, `POST /api/daftar` (publik, rate limit `rateLimitPublikService`)]
   2. Setiap member memiliki akun user untuk login dengan tampilan member, termasuk halaman Profil Saya (data diri + riwayat event). [ada: `User.playerId`, `/profile`]
      Member bisa mengubah sendiri nama, email, dan posisi favorit lewat tombol "Ubah data". [ada: `PUT /api/me/profile`, `memberService.ubahProfilSaya`]
   3. Member dapat mendaftar (join) dan membatalkan pendaftaran event. [ada: `/api/events/:id/registration`, selama pendaftaran dibuka]
   4. Poin member bertambah setiap kali hadir di event; riwayat poin per event dapat dilihat. [ada: `services/pointService.js`, ledger `point_transactions`, poin di `/profile`]
   5. Leaderboard poin member. [ada: `GET /api/points/leaderboard`, halaman `/leaderboard`]
3. **Event komunitas** [ada]
   Setiap event memiliki nilai poin bagi member yang menjadi peserta. Ada dua jenis event:
   1. **Event fun football (rutin)**
      1. Data event: tanggal, nama event, jumlah tim, formasi tim, nilai poin, status, batas daftar. [ada; poin diberikan setelah kehadiran dikonfirmasi, lihat 3.3]
      2. Kuota peserta per posisi dihitung dari formasi x jumlah tim. [ada: `services/registrationService.js`]
      3. Member mendaftar dengan memilih posisi yang diinginkan; pendaftaran posisi yang sudah penuh ditolak. [ada]
         - Daftar tunggu bila posisi/event penuh; antrean pertama naik saat ada yang batal. Tabel terpisah, tidak ikut kuota,
           drawing, kehadiran, poin, atau keuangan. [ada: `services/daftarTungguService.js`, migrasi
           `20261227090000_daftar_tunggu_event`]
      4. Setelah kuota terpenuhi, admin melakukan drawing tim: menentukan pot pemain dan warna jersey. [ada: halaman `/events/:id/tim` (pratinjau, acak ulang, simpan), `save-teams` tervalidasi; jumlah tim, warna per tim, dan pot per event (`potUntukEvent`, `services/potEventService.js`) diatur di halaman itu, `skillPot` master tidak berubah]
      5. Menentukan jumlah pertandingan dan jadwalnya (misalnya Tim Merah vs Tim Hitam). [ada: `services/pertandinganService.js`]
      6. Input statistik saat event berlangsung: skor, pencetak gol, assist, kartu kuning, kartu merah, dan MOTM. [ada: `services/pertandinganService.js`]
         - Klasemen antar tim (menang 3, seri 1, kalah 0; poin sama: head-to-head, lalu gol dicetak). [ada: `hitungKlasemen` di `services/pertandinganService.js`]
         - MOTM dipilih lewat voting peserta. [ada: `services/motmVotingService.js`, migrasi `20261229090000_motm_voting`, verifikasi DB dev tertunda]
      7. Menyimpan link dokumentasi event (foto/video). [ada: `services/dokumentasiService.js`]
      8. Riwayat event dapat dicari dan dilihat kembali: peserta, tim, jadwal, skor, dan statistik. [ada: filter di `GET /api/events` (`buildEventListQuery`), halaman `/events` (cari + paging) dan `/events/:id`; verifikasi DB dev tertunda]
   2. **Event non-football** (misalnya touring motor atau jalan-jalan)
      1. Data event: tanggal, nama event, jenis kegiatan, nilai poin, dan kuota peserta (opsional). [ada: `jenis = non_football`]
      2. Member dapat mendaftar. [ada]
      3. Menyimpan link dokumentasi event. [ada: `services/dokumentasiService.js`]
   3. Setelah event selesai, admin menandai kehadiran peserta, lalu poin diberikan otomatis. [ada: `/api/events/:id/attendance`, poin diberikan saat admin konfirmasi]
   4. HTM (harga tiket masuk) per event, serta status bayar dan catatan per peserta. [ada: `Event.htm`, `services/pembayaranService.js`; verifikasi prod tertunda]
   5. Rekap keuangan event (pemasukan HTM otomatis dari peserta sudah bayar + donasi; pengeluaran sewa lapang, dokumentasi,
      logistik, lain-lain), posting jurnal double-entry, dan menu Keuangan (saldo kas, pemasukan/pengeluaran, per akun dan
      per event, CSV). Setelah posting, `sudahBayar` tidak bisa diubah (409). [ada: `services/keuanganService.js`, halaman
      `/events/:id/keuangan` dan `/keuangan`, migrasi `20261226090000_keuangan_jurnal`]
4. **Pengacakan tim generik** [ada: halaman `/drawing` "Drawing Tim (tanpa event)", admin dan EO (`drawingGenerik`);
   `/api/config` + `/api/randomize`]
   Mengacak pemain ke tim secara adil berdasarkan posisi dan skill pot, tanpa harus membuat event. "Acak Tim" mengirim
   pengaturan di layar ke `/api/randomize` tanpa menyimpan; hanya admin yang bisa menyimpan pengaturan (tombol Simpan).
5. **Pre-order merchandise** [ada: `services/merchandiseService.js`, `services/pesananMerchandiseService.js`; migrasi `20261220090000_merchandise_preorder`, verifikasi prod tertunda]
   1. Admin membuat katalog merchandise: nama, foto, harga, pilihan ukuran, dan batas waktu pre-order. [ada: `/merchandise`]
   2. Member memesan barang beserta ukuran dan jumlahnya. [ada: `/merchandise`, `/merchandise/pesanan-saya`, tab PO di navigasi bawah]
   3. Status pesanan: dipesan, dibayar, diproduksi, siap diambil, selesai (plus dibatalkan). [ada]
   4. Rekap pesanan per barang dan per ukuran untuk dikirim ke vendor. [ada: `/merchandise/:id/pesanan`, rekap + CSV]
6. **Beranda dan aplikasi member** [ada]
   1. Beranda (`/`) berupa dashboard: admin (ringkasan, event mendatang, perlu tindakan, top 5, pintasan) dan
      member (poin dan peringkat, event saya berikutnya, event yang bisa didaftar, hasil event terakhir, top 5).
      Hanya memakai endpoint yang sudah ada. [ada: `frontend/src/BerandaPage.jsx`]
   2. PWA Android: manifest, ikon, `offline.html`, service worker, navigasi bawah member
      (Beranda / Event / Leaderboard / PO / Profil), "Ingat saya" saat login. [ada; uji di HP tertunda]
   3. Tema terang (default) dan gelap: Otomatis / Terang / Gelap di Profil Saya dan sidebar. [ada: `frontend/src/tema.js`]

## Struktur

- `backend/`: API Express 5 + Prisma (PostgreSQL/Neon). Entry `server.js`; logika di `services/`.
  Juga melayani hasil build frontend dari `backend/public/`.
- `frontend/`: React 18 + Vite + react-router. Halaman di `src/*Page.jsx`. Warna lewat token CSS di
  `src/index.css` (`--warna-…`); jangan menulis warna hex di `style={{}}` JSX kecuali warna data tim/jersey.
  Service worker ditulis tangan: `src/sw/sw-template.js`, diisi plugin di `vite.config.js` (BUILD_ID + daftar precache).
- `main.go`, `go.mod`: versi CLI lama (Go). Jangan diubah kecuali diminta.
- Deploy: `vercel.json` (root) dan `render.yaml`. Jangan diubah tanpa izin.

## Perintah

| Tujuan | Perintah |
| --- | --- |
| Tes backend | `cd backend && npm test` (Vitest) |
| Jalankan backend | `cd backend && npm run dev` (port 3001, butuh `backend/.env`) |
| Lint frontend | `cd frontend && npm run lint` |
| Build frontend | `cd frontend && npm run build` lalu salin `frontend/dist/*` ke `backend/public/` |
| Dev frontend | `cd frontend && npm run dev` (port 5173) |

Frontend tidak punya runner tes sendiri. Tes untuk modul frontend murni dan cek statis JSX/build ada di
`backend/tests/frontend*.test.js` dan `backend/tests/pwaStatic.test.js` (ikut `npm test` backend). Tes itu membaca
`backend/public/`, jadi jalankan setelah build disalin.

Install dependency backend dengan `npm install` (`postinstall` hanya menjalankan `prisma generate`).
Migrasi database saat deploy:
- Vercel: hanya lewat script `vercel-build` (`backend/scripts/vercel-build.js`), dan hanya bila
  `VERCEL_ENV=production`. Memakai `DIRECT_URL` (koneksi Neon tanpa `-pooler`) bila ada, selain itu `DATABASE_URL`.
  Preview dan build lokal tidak menjalankan migrasi.
- Render: script `build` masih menjalankan `prisma migrate deploy` ke database Render.
- Jangan jalankan `npm run build` di `backend/` secara lokal: script itu menjalankan `prisma migrate deploy`.

## Aturan kerja

- Kerjakan satu tugas kecil per kali. Untuk fitur baru: buat rencana dulu, tunggu disetujui.
- Setiap perubahan logika di `backend/services/` wajib disertai tes di `backend/tests/`.
- Sebelum bilang selesai: `npm test` di backend dan `npm run lint` + `npm run build` di frontend harus lulus.
- Bahasa UI dan nama field domain pakai Bahasa Indonesia (`nama`, `judul`, `tglEvent`, `jumlahTim`), ikuti yang sudah ada.
- Perubahan skema Prisma: buat migrasi baru (`npx prisma migrate dev --name ...`) di database dev, jangan edit migrasi lama.
- Dokumentasi: setiap kali perencana, web-dev, api-dev, penguji, atau reviewer selesai, panggil agen
  `dokumentator` dengan ringkasan hasil kerjanya (rencana, file berubah, hasil tes, status). Begitu juga
  saat ada keputusan atau perubahan kebutuhan bisnis. BRD, FSD, rencana, dan log progres ada di `docs/`.

## Pagar pengaman (wajib, tanpa pengecualian)

1. Jangan pernah terhubung ke database produksi. Hanya pakai `DATABASE_URL` dev/lokal.
   Jangan jalankan `prisma migrate deploy`, `prisma db push` atau `prisma migrate reset` kecuali diminta eksplisit.
2. Password, API key dan connection string tidak boleh ada di kode atau di `config.json`.
   Pakai env (`backend/.env`, contoh di `backend/.env.example`). Jangan baca atau tampilkan isi `.env`.
3. Pakai data dummy di tes dan contoh, bukan nama atau nomor HP pemain asli.
4. Dilarang: `rm -rf`, `git push --force`, `git reset --hard`, menghapus branch, mengubah riwayat git.
5. Agen tidak boleh merge PR atau push ke `main`. Buat branch dan PR; manusia yang review dan merge.

## Catatan yang diketahui

- Auth: JWT (HS256, 7 hari) dari `JWT_SECRET` dengan klaim `tv`; `requireAuth` membaca ulang role, `isActive`,
  `tokenVersion`, `playerId`, dan `mustChangePassword` dari DB. Token tanpa `tv` atau `tv` berbeda ditolak 401.
  Role di DB: `admin`, `eo`, `keuangan`, `pengurus`, `user` (= member), lihat `services/roles.js`. Role tak dikenal = member
  (gagal tertutup). `/api/me` dan login mengirim `kapabilitas: [...]` sebagai petunjuk UI saja; server menghitung ulang dari
  role di DB setiap request.
- Level akses (rincian per endpoint: `docs/keputusan/2026-12-12-hak-akses-member.md`):
  - Kapabilitas (`services/kapabilitas.js`, rencana `docs/rencana/2026-12-27-role-eo-keuangan-pengurus.md`): route memakai
    `perlu(KAP.x)` (server.js), service memakai `bisa(user, kap)`, frontend `useBisa(kap)` (`frontend/src/peran.js`).
    Jangan menulis `isAdmin || ...`, "bukan member", atau membandingkan string role untuk akses staf; `isAdmin` hanya untuk
    hal khusus admin.

    | Kapabilitas | admin | eo | keuangan | pengurus |
    | --- | --- | --- | --- | --- |
    | `lihatEventDraft` | ya | ya | ya | - |
    | `kelolaEvent` | ya | ya | - | - |
    | `lihatDataPesertaInternal` | ya | ya | - | - |
    | `lihatPembayaran` | ya | ya | ya | - |
    | `ubahPembayaran` | ya | - | ya | - |
    | `kelolaKeuangan` | ya | - | ya | - |
    | `lihatLaporanKeuangan` | ya | - | ya | ya |
    | `kelolaMerchandise` | ya | ya | - | - |
    | `lihatLaporanPO` | ya | ya | - | ya |
    | `lihatNoHp` | ya | ya | ya | - |
    | `drawingGenerik` | ya | ya | - | - |
    | `ubahStatusEventTerkunci` | ya | - | - | - |
    | `lihatPemainUnverified`, `kelolaPemain`, `kelolaUser` | ya | - | - | - |

    Route `adminOnly` yang tersisa: `POST /api/config`, `POST/PUT/DELETE /api/players`, `POST /api/players/:id/account`,
    semua `/api/users` (termasuk setujui/tolak/reset-password), `/api/permintaan-reset-password`. Matriks route lima role
    ditulis keras di `tests/accessControl.test.js` (`KAP_PER_ROLE`); route baru wajib diberi baris dengan
    `access` = `public`/`member`/`admin`/nama kapabilitas. Drawing generik: `POST /api/randomize` boleh membawa konfigurasi
    di body (dipakai tanpa disimpan).
  - Publik tanpa token: `POST /api/login`, `GET /api/config/formations`, `/api/config/colors`, `/api/config/positions`, file statis.
  - Member: GET event, peserta, tim, pemain (tanpa `noHp`), `players-stats`; plus akun sendiri:
    `GET /api/me`, `GET /api/me/profile` (satu-satunya tempat `noHp` milik sendiri), `POST /api/me/password`, `POST /api/logout`.
  - Member boleh mengubah data pemainnya sendiri: `PUT /api/me/profile`, hanya `nama`, `email`, `posisiDefault`
    (`KOLOM_PROFIL_SAYA`). Kolom lain (`noHp` = username login, `skillPot`, `tglBergabung`, `isActive`, `playerId`) ditolak 400
    tanpa menulis apa pun; akun tanpa pemain 404, pemain nonaktif 403. `playerId` dari akun. Respons sama dengan `GET /api/me/profile`.
  - Member juga boleh mendaftar/membatalkan DIRI SENDIRI: `POST/DELETE /api/events/:id/registration`, dan melihat
    `GET /api/events/:id/quota`. `playerId` selalu dari akun, bukan dari body. Event `draft` tidak terlihat oleh member.
  - Saat `mustChangePassword` true, hanya `GET /api/me`, `POST /api/me/password`, `POST /api/logout` yang diizinkan (403 `MUST_CHANGE_PASSWORD`).
  - Member juga boleh `GET /api/points/leaderboard` (tanpa `noHp`, hanya pemain aktif).
  - Member juga boleh melihat pertandingan dan dokumentasi event yang bukan `draft` (data pemain hanya `{id, nama}`):
    `GET /api/events/:id/pertandingan`, `GET /api/events/:id/dokumentasi`.
  - Voting MOTM (`services/motmVotingService.js`): member `GET /api/events/:id/motm/voting` dan `POST /api/events/:id/motm/vote`
    (pemilih = pemain akun sendiri, harus masuk tim event, tidak boleh memilih diri sendiri, suara bisa diubah selama dibuka);
    `kelolaEvent` `POST /api/events/:id/motm/voting/tutup` (suara terbanyak jadi `MotmEvent`; seri -> staf memilih di antara yang seri).
    Voting dibuka bila event `closed`/`completed`, tanggal sudah lewat, tim tersimpan, dan belum ada MOTM. Jumlah suara dan
    siapa memilih siapa hanya untuk `lihatDataPesertaInternal` (admin, EO). `PUT /api/events/:id/motm` tetap ada sebagai penetapan manual; hapus MOTM membuka voting lagi.
  - Admin: `/api/users`, data pemain, `POST /api/config`, `POST /api/players/:id/account`. `kelolaEvent`:
    `GET/PUT /api/events/:id/attendance`, `POST /api/events/:id/attendance/confirm`.
  - `kelolaEvent`, pertandingan (F5b, `services/pertandinganService.js`): `POST /api/events/:id/pertandingan`,
    `POST /api/events/:id/pertandingan/round-robin`, `PUT/DELETE /api/events/:id/pertandingan/:pertandinganId`,
    `POST /api/events/:id/pertandingan/:pertandinganId/kejadian`,
    `DELETE /api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId`, `PUT /api/events/:id/motm`.
  - `kelolaEvent`, dokumentasi (`services/dokumentasiService.js`): `POST /api/events/:id/dokumentasi`,
    `PUT/DELETE /api/events/:id/dokumentasi/:dokumentasiId`.
  - `kelolaEvent`, kelola peserta (halaman `/events/:id/peserta`, `frontend/src/KelolaPesertaPage.jsx`): ganti posisi peserta lewat
    `PUT /api/events/:id/participants/:participantId`; ditolak 409 bila tim sudah disimpan (`MSG.POSITION_TEAMS_SAVED`).
  - `ubahPembayaran`: `PUT /api/events/:id/participants/:participantId/pembayaran` (`sudahBayar`, `catatan`); keuangan
    memakai halaman `/events/:id/peserta` ("Status Bayar Peserta"). `kelolaEvent`: `PUT /api/events/:id/pot` (pot per
    event), dan `warna` opsional di `POST /api/events/:id/randomize`.
  - Keuangan event: tulis/posting/batal-posting = `kelolaKeuangan`; `GET /api/events/:id/keuangan`,
    `/api/keuangan/ringkasan`, `/api/keuangan/jurnal` = `lihatLaporanKeuangan` (event draft disembunyikan dan `username`
    pembuat/pemosting hanya untuk `kelolaKeuangan`).
  - Hapus event ditolak 409 untuk semua role bila ada peserta sudah bayar atau baris rekap keuangan event.
  - Member melihat status bayar MILIKNYA SENDIRI saja: `terdaftarSaya.sudahBayar` di `/quota`, serta `htm` dan `sudahBayar`
    di `/api/me/profile`. Batal daftar setelah ditandai bayar ditolak 409.
- Privasi peserta: `sudahBayar`, `catatan`, `bayarDitandai*`, `htmPeserta` = `lihatPembayaran`; `potUntukEvent`,
  `hadirDitandai*`, `assignments`, `kehadiranDikonfirmasiOleh` = `lihatDataPesertaInternal`; `hadir` sebelum konfirmasi =
  `kelolaEvent` (`KOLOM_PESERTA_PEMBAYARAN` / `KOLOM_PESERTA_INTERNAL` di `services/attendancePrivacy.js`;
  `ADMIN_ONLY_PARTICIPANT_FIELDS` = gabungannya). Respons tulis staf juga disaring per viewer. Setiap kolom baru di
  `EventParticipant` wajib masuk tepat satu kelompok atau terlihat-member, kalau tidak
  `tests/participantPrivacyGuard.test.js` gagal.
- Login: rate limit per username+IP, per IP, dan per username (`services/loginRateLimitService.js`), dihitung sebelum
  lookup user dan bcrypt; terkunci -> 429 dengan `Retry-After`. Reset password oleh admin membuka kunci username itu.
- Pendaftaran event: hanya bila status `open`, sebelum `batasDaftar ?? tglEvent`, dan sebelum tim diacak/disimpan.
  Kuota dicek di dalam transaksi dengan `SELECT ... FOR UPDATE` pada baris event; admin juga tidak boleh melebihi kuota.
  Status event: `draft` -> `open` -> `closed` -> `completed`. Event `non_football` tidak bisa diacak.
  Kartu event (`/events`, `frontend/src/aksiEvent.js`): event `completed` hanya lihat (`kartuHanyaLihat`): semua role hanya
  Detail; admin juga Keuangan dan "Ubah status" (dialog, `ubahStatusEventTerkunci`); keuangan juga Keuangan. Tombol Keuangan
  (`kelolaKeuangan`) muncul di kartu selain `draft` (`bolehAksiKeuangan`). Detail event `completed` hanya menyisakan kelola
  dokumentasi dan "Tutup voting" MOTM selama voting masih terbuka (`kelolaVoting`, `EventDetailPage.jsx`). Status `completed`
  tidak bisa dipilih di formulir event; hanya lewat "Tandai selesai" atau "Ubah status". "Perlu tindakan" di Beranda hanya
  memuat event `closed`. Aturan ini hanya di layar; server tetap memakai aturan status yang ada (rencana
  `docs/rencana/2026-12-29-kartu-event-tutup-keuangan.md`, `docs/rencana/2026-12-30-perbaikan-event-selesai.md`).
- Simpan event dari layar usang: `PUT /api/events/:id` wajib membawa `updatedAtAwal` (= `event.updatedAt` dari data yang sedang
  tampil). Kosong/tidak sah (`assertAdaPembanding`, di route) atau berbeda (`updateEvent`, setelah `lockEvent`, harus sama
  persis) -> 409 `EVENT_BERUBAH` tanpa menulis apa pun. Pemanggil baru wajib mengirimnya (dijaga
  `tests/frontendFormulirUsang.test.js`); tombol pengirim status nonaktif saat `loading || memuatDaftar`. Formulir Edit
  mengirim `status` hanya bila diubah (`statusUntukDisimpan`). Rencana: `docs/rencana/2026-12-31-cek-formulir-usang.md`.
- Drawing tim (F5a, `services/randomizerService.js`): kapasitas dari `formasi` x `jumlahTim` (sumber sama dengan kuota;
  formasi null/rusak -> 400). Peserta yang tidak muat atau tanpa posisi valid menjadi `cadangan` (tidak disimpan).
  `save-teams` divalidasi setelah `lockEvent` (jumlah tim, `teamId`, warna unik, posisi, pemain = peserta, tanpa duplikat);
  simpan mengubah `draft`/`open` -> `closed` (draft jadi terlihat member), `closed`/`completed` tetap.
  Hapus peserta (admin) dan batal daftar ikut menghapus penugasan tim pemain itu di transaksi yang sama.
- Poin (F4, `services/pointService.js`): total = `SUM(poin)` ledger `point_transactions`; ditulis lewat rekonsiliasi delta
  dalam transaksi + `lockEvent`. Kehadiran hanya untuk event `closed`/`completed` yang `tglEvent`-nya sudah lewat.
  Setelah konfirmasi (`kehadiranDikonfirmasiPada`, tidak bisa dibatalkan): `tglEvent` dan status kembali ke `draft`/`open`
  ditolak 409, hapus event dan batal daftar member 409, ubah `nilaiPoin` menulis baris selisih; admin hanya boleh hapus
  peserta yang `hadir !== true` dan tanpa baris ledger. Non-admin tidak melihat `hadir` sebelum konfirmasi
  (`services/attendancePrivacy.js`). Rincian: `docs/keputusan/2026-12-13-kunci-setelah-konfirmasi.md`.
- Merchandise (rincian: `docs/rencana/2026-12-14-preorder-merchandise.md`):
  - Member: `GET /api/merchandise` dan `/api/merchandise/:id` (barang aktif saja, kecuali `kelolaMerchandise`; `dibuka` = aktif dan sebelum `batasPesan`,
    dihitung server), `POST /api/merchandise/:id/pesanan`, `GET /api/me/pesanan-merchandise`,
    `POST /api/me/pesanan-merchandise/:pesananId/batal`. `playerId` selalu dari akun.
  - `kelolaMerchandise`: `POST/PUT/DELETE /api/merchandise/:id`, `POST /api/merchandise/:id/pesanan/status` (ubah massal,
    semua atau tidak sama sekali), `PUT /api/merchandise/:id/pesanan/:pesananId`. `lihatLaporanPO`:
    `GET /api/merchandise/:id/pesanan`, `GET /api/merchandise/:id/rekap` (barang nonaktif hanya untuk `kelolaMerchandise`).
  - Privasi: kolom pesanan `playerId`, `catatanAdmin`, `dibuatOleh`, `statusDiubahPada/Oleh`, `updatedAt` hanya
    `kelolaMerchandise` (`KOLOM_PESANAN_ADMIN_SAJA`); barang: `aktif`, `jumlahPesananAktif`, `dibuatOleh` hanya
    `kelolaMerchandise`. `noHp` pemesan hanya di daftar pesanan dan rekap, untuk `lihatNoHp` (pengurus tidak). Kolom baru wajib digolongkan, kalau tidak `tests/merchandisePrivacyGuard.test.js` gagal.
  - Aturan: jumlah 1..20, maks. 10 pesanan aktif per member per barang, `hargaSatuan` disalin saat pesan. Member hanya boleh
    batal saat `dipesan` dan sebelum `batasPesan` (baris barang dikunci `lockMerchandise`). Status maju/mundur satu langkah;
    admin boleh `dibatalkan` dari `dipesan`/`dibayar`; `dibatalkan` final. Barang yang sudah punya pesanan tidak bisa dihapus
    (nonaktifkan saja); ukuran yang masih dipakai pesanan aktif tidak bisa dihapus.
- Animasi (`frontend/src/animasi.css`, diimpor setelah `App.css`; `animasiIkon.js` untuk layar sentuh): hanya `transform`/`opacity`,
  durasi/easing dari token `--durasi-*`/`--easing-*` di `:root` bersama `index.css`, mati saat `prefers-reduced-motion`.
  `infinite` hanya untuk spinner `.sedang-memuat::after`; tombol yang memproses memakai `{...propMemuat(aktif, kelas)}`
  (`sedangMemuat.js`), tanpa `className` kedua. Tombol yang mengecil saat ditekan memakai `::before` transparan agar klik di tepi tidak hilang; setiap
  `transform: none` baru pada tombol hover/tekan wajib disertai `::before { content: none; }`, kalau tidak lapisan itu menutupi
  seluruh layar. Dijaga `tests/frontendAnimasi.test.js`.
- PWA: service worker TIDAK pernah menangani `/api`, request ber-`Authorization`, non-GET, atau origin lain; navigasi
  network-first tanpa cache (fallback `offline.html`); hanya `/assets/*` yang di-cache. Tidak ada `skipWaiting` otomatis
  (hanya lewat banner "Versi baru tersedia"). Logout menghapus sesi di `localStorage` dan `sessionStorage`.
- Daftar pemain `/players`: tabel; cari dan urut di browser (`frontend/src/tabelPemain.js`). Kolom No. HP di cabang
  `bisaLihatNoHp`, Email/Aksi di `bisaKelolaPemain`, Akun di `bisaKelolaUser` (dikunci tes statis
  `backend/tests/frontendTemaTampilan.test.js`).
- Menonaktifkan pemain ikut menonaktifkan akun terkait; admin tidak bisa menonaktifkan pemain miliknya sendiri.
- Setiap route baru wajib diberi middleware akses dan ditambahkan ke tabel `ROUTES` di `backend/tests/accessControl.test.js`.
- `noHp` pemain lain hanya untuk `lihatNoHp` (admin, EO, keuangan); `email` pemain lain hanya `kelolaPemain` (admin)
  (`services/playerPrivacy.js`). Milik sendiri lewat `/api/me/profile`. `username` akun member = No. HP, jadi jangan
  kirim username ke yang tidak punya `lihatNoHp`.
- Password acak 6 digit hanya untuk akun member (role `user`, `bolehResetAcak`); admin dan staf wajib password yang
  diketik. Member yang masih berpassword sementara tidak bisa dinaikkan ke role lain sebelum reset manual (409).
- Frontend memanggil API hanya lewat `frontend/src/api.js`, bukan `fetch` langsung.
- Pelajaran dari kesalahan yang berulang ditambahkan di bawah ini.

## Pelajaran

- 2026-12-18: penyelesaian konflik merge di GitHub merusak produksi: `backend/public/index.html` berisi dua dokumen
  (bundle lama dan baru termuat bersamaan), dan `api.js`/`App.css` terpotong. Konflik di `backend/public/` jangan dipilih
  baris per baris: gabungkan sumber `frontend/`, lalu build ulang dan salin `frontend/dist/*` (hapus bundle `index-*` lama).
  Sesudah merge yang menyentuh frontend, jalankan `npm run build` (tanpa warning CSS) dan `npm test` (tes `pwaStatic` menjaga
  `index.html` hanya satu dokumen dengan satu bundle yang ada).
