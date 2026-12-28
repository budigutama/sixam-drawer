# Rencana: Aksi kartu event di daftar event (`/events`)

Tanggal: 2026-12-28 · Branch: `feat/kartu-event-aksi` · Status: **disetujui 2026-12-28 (semua default bagian 4)**

## 1. Latar

Kartu event di `frontend/src/EventManagementPage.jsx` (route `/events`) menampilkan tombol teks Detail, Peserta/Kelola
Peserta/Status bayar, Lihat tim, Pertandingan, Dokumentasi untuk semua peran (baris 1333-1390). Admin dan EO
(`kelolaEvent`) juga mendapat Edit, Buka/Tutup Pendaftaran, Kehadiran, Drawing tim, Hapus. Peran tanpa `kelolaEvent`
melihat panel `MemberRegistration` (baris 596-825) dengan tombol "Lihat status & kuota" untuk event yang tidak `open`.

Permintaan pemilik:
1. Selain admin & EO hanya bisa daftar jadi peserta dan lihat Detail.
2. Jika pendaftaran tutup, hilangkan "Lihat status & kuota".
3. Tombol "Tandai selesai" untuk admin & EO.
4. Tombol aksi diganti ikon yang relevan.

## 2. Temuan kode

### 2.1 Kapabilitas dan jalan keuangan
- Kartu memakai `bisaKelolaEvent = useBisa(KAP.KELOLA_EVENT)` (baris 1088; dikunci `frontendRoleStafHalaman.test.js:150-157`).
- `bisaUbahPembayaran` (baris 1090) hanya untuk label "Status bayar" (baris 1351); dihapus bersama tombolnya.
- Keuangan tetap bisa mencapai halamannya dari `EventDetailPage.jsx`: "Status bayar peserta" → `/events/:id/peserta`
  (baris 889-891) dan "Keuangan" → `/events/:id/keuangan` (baris 892), dikunci `frontendRoleStafHalaman.test.js:163-173`.
- Member tetap melihat peserta, tim, jadwal/skor, dan dokumentasi di halaman Detail.

### 2.2 Arti "pendaftaran tutup"
`cekPendaftaranTerbuka` (`backend/services/registrationService.js:151-165`): tutup bila status bukan `open`, sudah lewat
`batasDaftar ?? tglEvent`, atau tim football sudah diacak/disimpan.

Di kartu, kuota hanya dimuat otomatis untuk `status === "open"` (baris 619-621):
- Status bukan `open`: cabang `!quota` (baris 692-711) menampilkan "Ditutup" + tombol "Lihat status & kuota"
  (baris 705-707). **Tombol ini dihapus.**
- `open` tapi lewat batas / tim diacak: panel menampilkan alasan, batas, HTM, sisa kuota, badge milik sendiri; tetap.
- `open` tapi kuota gagal dimuat: tombol "Muat ulang status" (coba lagi); tetap.

### 2.3 Status `completed` di server
- `PUT /api/events/:id`, `perlu(KAP.KELOLA_EVENT)` (server.js:425); body `{status}` sudah dipakai `handleSetStatus`.
- `eventService.updateEvent` (baris 699-776) tidak punya mesin transisi, cek tanggal, atau cek kehadiran. Ke `completed`
  lolos semua penjaga yang ada (kehadiran dikonfirmasi, pertandingan/MOTM, posting keuangan). Keluar dari `completed`
  ditolak 409 bila sudah ada posting keuangan.
- Posting keuangan butuh `completed`; kehadiran dan voting MOTM menerima `closed`/`completed`.
- **Backend tidak perlu diubah.**

### 2.4 Ikon
- Tidak ada library ikon. Sudah ada `frontend/src/ikonAksi.jsx` (`IkonAksi({nama})`, SVG inline, `currentColor`,
  `aria-hidden`) dan CSS `.tombol-ikon.ikon-aksi` / `.ikon-bahaya` (App.css). Pola: `PlayerManagementPage.jsx:431-460`.

## 3. Keputusan desain

- **K1. Aksi per kapabilitas.** Tanpa `kelolaEvent` (keuangan, pengurus, member): panel pendaftaran + Detail saja. Tombol
  Peserta/Status bayar, Tim, Pertandingan, Dokumentasi hanya di blok `bisaKelolaEvent`.
- **K2. Admin/EO, urutan ikon:** Detail, Edit, Kelola peserta, Tim/Drawing (Lihat tim dan Drawing tim digabung, aktif bila
  peserta > 0 atau tim ada), Pertandingan, Dokumentasi, Buka/Tutup pendaftaran, Kehadiran, Tandai selesai, Hapus.
- **K3. Kotak pendaftaran tutup.** Event tidak `open`: satu baris "Pendaftaran: Ditutup - <alasan>" tanpa tombol dan tanpa
  panggilan `/quota`; `completed` beralasan "Event selesai". Cabang `open` tidak berubah.
- **K4. Tandai selesai.** Hanya `bisaKelolaEvent`; tampil bila `status === "closed"` dan `tglEvent` sudah lewat (fungsi
  murni `bolehTandaiSelesai(event, now)` di `frontend/src/aksiEvent.js`). `confirm()`:
  `Tandai "<judul>" selesai? Status menjadi Selesai.`, ditambah peringatan bila kehadiran belum dikonfirmasi. Sukses:
  `Event "<judul>" ditandai selesai.` (perluas `handleSetStatus`). Gagal: `Gagal: <pesan server>`.
- **K5. Ikon.** Ikon baru di `ikonAksi.jsx`: detail, peserta, tim, pertandingan, dokumentasi, gembokBuka, kehadiran,
  selesai; pakai ulang pensil, kunci, sampah (`ikon-bahaya`). Setiap tombol `type="button"`,
  `className="tombol-ikon ikon-aksi"`, `aria-label` dan `title` berisi aksi + judul event; tombol nonaktif punya `title`
  alasan. Wadah kartu dengan kelas baru yang `flex-wrap`. Warna hanya token CSS. Panel pendaftaran tetap tombol teks.

## 4. Pertanyaan terbuka (default)

1. Status untuk "Tandai selesai": hanya `closed` + tanggal lewat.
2. Penjaga tanggal di server: tidak di iterasi ini (cukup UI).
3. Kehadiran wajib dikonfirmasi dulu: tidak, cukup peringatan.
4. Gabung Lihat tim dan Drawing tim untuk admin/EO: ya.
5. Detail untuk member: ikon + teks "Detail"; admin/EO ikon saja.
6. Keuangan/pengurus ke Status bayar lewat Detail (satu klik tambahan): diterima.

## 5. Tugas

- **T1 (web-dev)** `frontend/src/aksiEvent.js` baru: `bolehTandaiSelesai`, `teksKonfirmasiSelesai`, `alasanTutupKartu`.
- **T2 (web-dev)** Ikon baru di `ikonAksi.jsx`, kelas wadah kartu di `App.css` (token saja).
- **T3 (web-dev)** Kartu: aksi per kapabilitas, ikon dengan `aria-label`/`title`, gabung Tim/Drawing, hapus
  `bisaUbahPembayaran`; navigasi ke `/events/:id/peserta` tetap membawa `state: { kembaliKe }`
  (`frontendKelolaPeserta.test.js:219-223`).
- **T4 (web-dev)** Tandai selesai (K4) dan kotak pendaftaran tutup (K3).
- **T5 (penguji)** `backend/tests/frontendKartuEvent.test.js`: fungsi murni `aksiEvent.js` dan cek statis
  (tanpa "Lihat status & kuota", tanpa `bisaUbahPembayaran`, aksi kelola hanya di cabang `bisaKelolaEvent`, setiap
  `tombol-ikon` punya `aria-label` dan `title`, ada `status: "completed"` dan `confirm(`, tanpa `.role ===`). Tes lama
  `frontendRoleStafHalaman`, `frontendKelolaPeserta`, `frontendDaftar`, `frontendDaftarTunggu` tetap lulus.
- **T6 (penguji)** Uji manual per peran di HP dan desktop, tema terang/gelap (butuh DB dev).
- **T7 (reviewer)** Kapabilitas, token warna, aksesibilitas, build tersalin tanpa bundle lama; lint, build, `npm test`.

Tidak ada tugas api-dev kecuali pertanyaan 2 dijawab "ya".

## 6. Risiko

- Tanpa migrasi. Hanya frontend; build ulang dan salin `frontend/dist/*` ke `backend/public/`.
- "Tandai selesai" bisa dibalik lewat Edit selama belum ada posting keuangan; klik tak sengaja dicegah konfirmasi.
- Penyembunyian tombol hanya di UI; server tetap menegakkan `perlu(KAP.KELOLA_EVENT)`. Tidak ada route baru.
- Member di daftar tunggu event yang tidak `open` kehilangan tombol keluar antrean di kartu; tetap ada di Detail.
- Tooltip tidak muncul di layar sentuh; mitigasi: ikon umum dan teks "Detail" untuk member.

## Hasil

Status 2026-12-28: T1-T5 dan T7 selesai; T6 (uji manual per peran) tertunda, butuh DB dev.

- **web-dev (T1-T4):** `frontend/src/aksiEvent.js` (baru), `ikonAksi.jsx` (ikon detail, peserta, tim, pertandingan,
  dokumentasi, gembokBuka, kehadiran, selesai), `App.css` (`.aksi-kartu-event`, `.tombol-ikon-teks`),
  `EventManagementPage.jsx`. Penyimpangan: Tandai selesai memakai `handleSetStatus(event, "completed")` (tanpa literal
  `status: "completed"`); Detail untuk peran non-kelola memakai `tombol-ikon-teks`; aksi yang tidak berlaku tetap
  disembunyikan (hanya Tim yang tampil nonaktif dengan alasan); akun belum tertaut melihat baris "Ditutup" untuk event
  tidak `open`. Backend dan `api.js` tidak berubah.
- **penguji (T5):** `backend/tests/frontendKartuEvent.test.js`, 73 tes (fungsi murni, cek statis per kapabilitas, syarat
  tampil Buka/Tutup pendaftaran, Pertandingan, Kehadiran, Tandai selesai, aksesibilitas, ikon/CSS, bundle). Uji mutasi
  pada syarat tampil gagal seperti seharusnya.
- **reviewer (T7):** tidak ada bug nyata. Catatan: badge terdaftar/bayar dan keluar daftar tunggu tidak lagi ada di kartu
  untuk event tidak `open` (masih di Detail); Tandai selesai bisa tampil sejak pagi hari H bila `tglEvent` tersimpan
  tengah malam; alasan tombol Tim nonaktif hanya lewat `title`.
- **Cek akhir:** lint bersih, build berhasil (bundle `index-BTBR9792.js` / `index-D2rloOpp.css`, satu `<html`),
  `npx vitest run --maxWorkers=4 --minWorkers=1`: 82 file, 8077 tes lulus. Suite penuh dengan worker default sesekali
  timeout di `loginRateLimit.test.js` / `eventSearchGaps.test.js` / `seedUsers.test.js` (tidak terkait; lulus sendiri).
