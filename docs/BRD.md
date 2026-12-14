# Business Requirements Document (BRD) — Team Drawer (Six A.M. Fun Football)

| Atribut | Nilai |
| --- | --- |
| Versi | 0.7.9 |
| Tanggal | 2026-12-14 |
| Sumber | `CLAUDE.md` (Tentang aplikasi, Peran pengguna, Peta fitur), kode di branch `main`; v0.2: branch `feat/auth-f1`; v0.3: branch `feat/member-f2`; v0.4: branch `feat/event-f3` s.d. `01f49fc`; v0.6: branch `feat/points-f4` s.d. `168668f` |
| Penyusun | dokumentator |

## 1. Latar belakang

Komunitas Six A.M. Fun Football rutin mengadakan fun football dan kegiatan lain. Pengelolaan member,
pembagian tim, poin keaktifan, dan pre-order merchandise saat ini sebagian besar dilakukan manual.
Aplikasi Team Drawer awalnya dibuat sebagai CLI Go untuk mengacak pemain ke tim secara adil, lalu
dikembangkan menjadi aplikasi web (React + Express + PostgreSQL) dan direncanakan juga tersedia di mobile.

## 2. Tujuan bisnis

1. Pembagian tim yang adil dan cepat berdasarkan posisi dan skill pot.
2. Data member, event, dan hasil event tersimpan rapi dan bisa dicari kembali.
3. Mendorong keaktifan member lewat poin kehadiran dan leaderboard.
4. Member bisa mendaftar event sendiri tanpa koordinasi manual.
5. Pre-order merchandise tercatat dan mudah direkap untuk vendor.

## 3. Pemangku kepentingan dan peran

| Peran | Deskripsi | Kebutuhan utama |
| --- | --- | --- |
| Admin | Pengurus komunitas | Mengelola user, member, event, drawing tim, statistik, poin, merchandise |
| Member | Anggota komunitas | Melihat profil dan poin, mendaftar event, melihat hasil/riwayat, memesan merchandise |
| Pengembang | Tim teknis (manusia + agen) | Kebutuhan jelas, terlacak, dan bisa diuji |

## 4. Ruang lingkup

### 4.1 Masuk lingkup

1. Manajemen user dan login (admin, member).
2. Manajemen member, termasuk poin dan leaderboard.
3. Event fun football (rutin) dan event non-football.
4. Pengacakan tim generik tanpa event.
5. Pre-order merchandise.
6. Aplikasi web; aplikasi mobile menyusul.

### 4.2 Tidak masuk lingkup (saat ini)

1. Pembayaran online / payment gateway (status "dibayar" diisi admin secara manual).
2. Integrasi dengan vendor merchandise (rekap diekspor/dikirim manual).
3. Penyimpanan file foto/video dokumentasi (hanya menyimpan link).
4. Perubahan pada CLI Go lama (`main.go`).

## 5. Kebutuhan bisnis

Status mengikuti Peta fitur di `CLAUDE.md`: **[ada]**, **[sebagian]**, **[rencana]**.

| ID | Kebutuhan bisnis | Peta fitur | Status |
| --- | --- | --- | --- |
| BR-01 | Pengguna login dengan username dan password; password disimpan sebagai hash. | 1.1 | [ada]. Update 2026-12-14: perlindungan tambahan rate limit percobaan login (Peta fitur 1.6, usulan FR-08) [rencana], disetujui pemilik ([rencana](rencana/2026-12-14-rate-limit-login.md), [keputusan](keputusan/2026-12-14-rate-limit-login.md)). Update 2026-12-14 (v0.7.2): rate limit di `main` (PR #24 `38f9343`); verifikasi prod tertunda (migrasi `20261217090000_login_attempts` di DB prod, 429 di prod, uji browser) |
| BR-02 | Hak akses per peran (admin / member) dicek di server, bukan hanya di frontend. | 1.2 | [ada] (branch `feat/auth-f1`) |
| BR-03 | Admin dapat menambah, menonaktifkan, dan me-reset password user. | 1.3 | [ada] (branch `feat/auth-f1`) |
| BR-04 | Admin dapat meregistrasi member: nama, no. HP, tanggal bergabung, posisi favorit, skill pot. | 2.1 | [ada] (branch `feat/member-f2`: data pemain terhubung ke akun login; sebelumnya [sebagian]) |
| BR-05 | Setiap member memiliki akun user untuk login dengan tampilan member. | 2.2 | [ada] (branch `feat/member-f2`, belum di-merge; poin di profil menyusul F4) |
| BR-06 | Member dapat mendaftar (join) dan membatalkan pendaftaran event. | 2.3 | [ada] (branch `feat/event-f3`, belum di-merge; selama pendaftaran dibuka). Riwayat: [rencana] v0.3 |
| BR-07 | Poin member bertambah setiap hadir di event; riwayat poin per event dapat dilihat. | 2.4 | [rencana] (rencana F4 disetujui 2026-12-13; poin diberikan setelah admin konfirmasi kehadiran, bukan saat daftar: `keputusan/2026-12-13-waktu-pemberian-poin.md`). **Update 2026-12-13: [ada] di branch `feat/points-f4`, belum di `main`**: ledger poin, poin per event di Profil Saya |
| BR-08 | Tersedia leaderboard poin member. | 2.5 | [rencana] (rencana F4 disetujui 2026-12-13; aturan di `keputusan/2026-12-13-leaderboard.md`). **Update 2026-12-13: [ada] di branch `feat/points-f4`, belum di `main`**: halaman `/leaderboard` |
| BR-09 | Admin membuat event fun football: tanggal, nama event, jumlah tim, formasi, nilai poin. | 3.1.1 | [ada] (branch `feat/event-f3`: formasi bisa dipilih, nilai poin, status, batas daftar; poin baru disimpan, pemberian poin di F4 lewat BR-07/BR-18). Riwayat: [sebagian] v0.3 |
| BR-10 | Kuota peserta per posisi dihitung dari formasi x jumlah tim. | 3.1.2 | [ada] |
| BR-11 | Member mendaftar dengan memilih posisi; pendaftaran ke posisi yang penuh ditolak. | 3.1.3 | [ada] (branch `feat/event-f3`; admin juga tidak boleh melebihi kuota). Riwayat: [rencana] v0.3 |
| BR-12 | Setelah kuota terpenuhi, admin melakukan drawing tim (pot pemain dan warna jersey). | 3.1.4 | [ada] |
| BR-13 | Admin menentukan jumlah pertandingan dan jadwalnya (misalnya Tim Merah vs Tim Hitam). | 3.1.5 | **[ada]** (2026-12-14: di `main` lewat PR #21; verifikasi prod tertunda). Riwayat: [rencana] |
| BR-14 | Admin menginput statistik saat event: skor, pencetak gol, assist, kartu kuning, kartu merah, MOTM. | 3.1.6 | **[ada]** (2026-12-14: di `main` lewat PR #21; verifikasi prod tertunda; statistik/MOTM tanpa poin, [keputusan](keputusan/2026-12-13-statistik-pertandingan.md)). Riwayat: [rencana] |
| BR-15 | Link dokumentasi (foto/video) event dapat disimpan, untuk event football dan non-football. | 3.1.7, 3.2.3 | **[ada]** (2026-12-14: di `main` lewat PR #22; verifikasi prod tertunda). Riwayat: [rencana]. Update 2026-12-14: rencana [rencana/2026-12-14-link-dokumentasi-event.md](rencana/2026-12-14-link-dokumentasi-event.md) disetujui pemilik ([keputusan](keputusan/2026-12-14-link-dokumentasi-event.md)); hanya link `https`, tanpa upload, maks. 20 per event, admin menulis, member melihat |
| BR-16 | Riwayat event dapat dicari dan dilihat: peserta, tim, jadwal, skor, statistik. | 3.1.8 | [sebagian]. Update 2026-12-14: jadwal, skor, statistik, dan link dokumentasi kini bisa dilihat per event; pencarian riwayat dan halaman detail event belum. Update 2026-12-14 (v0.7.8, direncanakan): [rencana riwayat event](rencana/2026-12-14-riwayat-event.md) (usulan, menunggu persetujuan pemilik Q1-Q12; koreksi v0.7.9: disetujui pemilik 2026-12-14, semua default): pencarian (kata kunci, nama pemain, rentang tanggal, sudah lewat/akan datang, urutan), paginasi agar event di luar 20 terbaru bisa dibuka, dan halaman detail event untuk admin dan member; tanpa migrasi. Tetap [sebagian]. Update 2026-12-14 (v0.7.9): pencarian, paging, dan halaman detail selesai di branch `feat/riwayat-event` (belum di-commit, belum di `main`); tetap [sebagian] sampai merge |
| BR-17 | Admin membuat event non-football: tanggal, nama, jenis kegiatan, nilai poin, kuota (opsional); member dapat mendaftar. | 3.2.1, 3.2.2 | [ada] (branch `feat/event-f3`, `jenis = non_football`). Riwayat: [rencana] v0.3 |
| BR-18 | Setelah event selesai, admin menandai kehadiran dan poin diberikan otomatis. | 3.3 | [rencana] (rencana F4 disetujui 2026-12-13; pemicu poin = konfirmasi kehadiran oleh admin). **Update 2026-12-13: [ada] di branch `feat/points-f4`, belum di `main`** |
| BR-19 | Pengacakan tim secara adil berdasarkan posisi dan skill pot tanpa harus membuat event. | 4 | [ada] |
| BR-20 | Admin membuat katalog merchandise: nama, foto, harga, pilihan ukuran, batas waktu pre-order. | 5.1 | [rencana] |
| BR-21 | Member memesan merchandise beserta ukuran dan jumlah. | 5.2 | [rencana] |
| BR-22 | Status pesanan: dipesan, dibayar, diproduksi, siap diambil, selesai. | 5.3 | [rencana] |
| BR-23 | Rekap pesanan per barang dan per ukuran untuk dikirim ke vendor. | 5.4 | [rencana] |

Kebutuhan usulan (2026-12-14, permintaan pemilik; [rencana](rencana/2026-12-14-form-event-htm-bayar.md) **menunggu persetujuan Q1-Q16**).
Update 2026-12-14 (v0.7.1): rencana **disetujui** pemilik dengan semua default Q1-Q16; BR-24 s.d. BR-26 tidak lagi berstatus usulan.
Belum ada nomor di Peta fitur `CLAUDE.md`; kolom Peta fitur menunjuk sub-fitur terkait. Status **usulan** = belum disetujui, belum ada di kode.
Update 2026-12-14 (v0.7.6): Peta fitur `CLAUDE.md` kini memberi nomor (disetujui pemilik, diubah sesi utama di branch `feat/drawing-pot-event`, belum di-commit, ikut PR B): BR-24 dan BR-25 = **3.4** [ada]; BR-26 = **3.1.4** (jumlah tim, warna per tim, pot per event di Drawing Tim). Kolom "Peta fitur terkait" di bawah dibiarkan sebagai riwayat. Update 2026-12-14 (v0.7.7): perubahan `CLAUDE.md` itu ikut commit `f834982` dan kini di `main` (PR #27, `53ddeec`).

| ID | Kebutuhan bisnis | Peta fitur terkait | Status |
| --- | --- | --- | --- |
| BR-24 | Event (football dan non-football) memiliki biaya/harga tiket masuk (HTM) yang diisi admin dan terlihat oleh member sebelum mendaftar. Usulan: rupiah bulat 0..10.000.000; kosong = belum ditentukan, 0 = gratis (Q3). | 3.1.1, 3.2.1 | [rencana] (disetujui v0.7.1). Update 2026-12-14 (v0.7.2): kolom dan validasi server dikerjakan di branch `feat/htm-bayar-peserta` (T1 selesai, belum di-commit); belum bisa dipakai pengguna. Update 2026-12-14 (v0.7.3): input dan tampilan HTM di frontend selesai di branch (T3), belum di-commit, belum uji browser; tetap [rencana] sampai merge. **Update 2026-12-14 (v0.7.4): [ada] di kode `main`** (PR #26, merge `67753a6`); verifikasi prod tertunda (migrasi di DB prod, Preview, Render, uji browser) |
| BR-25 | Admin menandai setiap peserta event sudah/belum bayar dan menulis catatan (remark). Member hanya melihat status bayar miliknya sendiri; catatan hanya untuk admin (Q9, Q10). Pembayaran tetap dicatat manual (lihat 4.2 no. 1). | 3.1, 3.2 (peserta) | [rencana] (disetujui v0.7.1). Update 2026-12-14 (v0.7.2): kolom dan privasi di branch `feat/htm-bayar-peserta` (T1, belum di-commit); endpoint (T2) berjalan. Update 2026-12-14 (v0.7.3): endpoint, UI admin (sudah bayar + catatan), status bayar milik sendiri untuk member, tes celah, dan review selesai di branch, belum di-commit; uji DB dev dan uji browser belum; tetap [rencana] sampai merge. **Update 2026-12-14 (v0.7.4): [ada] di kode `main`** (PR #26, merge `67753a6`); verifikasi prod tertunda (sama dengan BR-24) |
| BR-26 | Form buat/edit event tidak lagi berisi pengaturan tim (Team Settings) dan pot pemain (Player Pots); jumlah tim, warna jersey per tim, dan pot pemain diatur di halaman Drawing Tim dengan daftar pot terisi dari peserta terdaftar. Pot per event tidak mengubah skill pot master (Q11). Jumlah tim tetap diisi di form karena dipakai menghitung kuota (Q1). | 3.1.4 (terkait BR-12) | **[sebagian]** (update 2026-12-14 v0.7.2: di `main` lewat PR #25 `64d4cfd`, uji browser belum. Semula 2026-12-14, branch `feat/form-event-ringkas`, belum di-merge): form sudah ringkas (T6); pengaturan tim dan pot di Drawing Tim belum. Riwayat: usulan [rencana]. Update 2026-12-14 (v0.7.4): backend pot per event dan pilihan warna jersey selesai di branch `feat/drawing-pot-event` (belum di-commit); halaman Drawing Tim berjalan; tetap [sebagian]. Update 2026-12-14 (v0.7.5): halaman Drawing Tim (Pengaturan Tim: jumlah tim + warna jersey per tim; Pot Pemain dari peserta terdaftar), tes celah, dan review selesai di branch, belum di-commit; uji migrasi di DB dev dan uji browser belum; tetap [sebagian] sampai PR B di-merge, lalu [ada] di kode `main` dengan verifikasi prod tertunda. **Update 2026-12-14 (v0.7.7): [ada] di kode `main`** (PR #27, commit `f834982`, merge `53ddeec`); verifikasi prod tertunda (uji migrasi `20261219090000_pot_untuk_event` di Neon `dev` P1001, log build Production, snapshot, DB Preview, Render, uji browser) |

## 6. Asumsi

1. Satu komunitas (single-tenant); belum ada kebutuhan multi-komunitas.
2. Posisi pemain terbatas pada GK, DEF, MID, FW; setiap tim selalu 1 GK.
3. Skill pot bernilai 1 sampai 5 (1 = pot teratas, sesuai urutan pengacakan).
4. Pengguna mengakses lewat browser; mobile direncanakan memakai API yang sama.
5. Admin bertanggung jawab atas kebenaran data kehadiran dan status pembayaran.
   Update 2026-12-14 (v0.7): berlaku juga untuk status bayar peserta event (usulan BR-25); tidak ada pembayaran online.
6. (v0.5) Pertanyaan terbuka waktu pemberian poin (Q1) sudah diputuskan pemilik 2026-12-13: poin diberikan setelah admin mengonfirmasi kehadiran. Event lama tidak mendapat poin retroaktif otomatis (Q3); bonus poin manual ditunda (Q4).

## 7. Batasan

1. Hosting: Vercel / Render dengan database PostgreSQL (Neon). Konfigurasi deploy tidak diubah tanpa izin.
2. Data pribadi member (nama, no. HP) wajib dilindungi; contoh dan tes memakai data dummy.
3. Rahasia (password, API key, connection string) hanya di environment, tidak di kode.
4. Endpoint API dilindungi autentikasi JWT dan cek peran di server (F1, branch `feat/auth-f1`, belum di-merge ke `main`).
   Member hanya membaca; semua perubahan data oleh admin (lihat `keputusan/2026-12-12-hak-akses-member.md`).
   Sisa risiko: rate limit login, CORS, dan pencabutan token (lihat FSD, bagian Risiko).
   Update 2026-12-12: pencabutan token diimplementasikan di F2 (branch `feat/member-f2`); setelah F2 dideploy semua user wajib login ulang sekali.
   Update 2026-12-13: F1 dan F2 sudah di `main` (PR #1, #2, #4, #5). F3 menambah satu pengecualian tulis untuk member: daftar/batal pendaftaran event untuk diri sendiri (batasan no. 7).
5. Istilah peran "member" disimpan di DB sebagai `user` (lihat `keputusan/2026-12-12-pemetaan-peran.md`).
6. Akun member dibuat oleh admin (tidak ada registrasi mandiri); password awal diserahkan di luar aplikasi dan wajib diganti saat login pertama (lihat `keputusan/2026-12-12-pembuatan-akun-member.md`).
7. (v0.4, F3) Member mendaftar dan membatalkan pendaftaran hanya untuk dirinya sendiri, hanya selama event berstatus `open`, sebelum batas daftar (atau tanggal event) dan sebelum hasil drawing tersimpan. Admin tidak boleh melebihi kuota (lihat `keputusan/2026-12-12-pembukaan-pendaftaran.md`, `keputusan/2026-12-12-pembatalan-pendaftaran.md`, `keputusan/2026-12-12-posisi-dan-kuota.md`).
8. (v0.5, F4) Leaderboard dapat dilihat semua member, hanya pemain aktif, tanpa no. HP (`keputusan/2026-12-13-leaderboard.md`).
9. (v0.6, F4) Setelah kehadiran dikonfirmasi, tanggal dan status event dikunci, konfirmasi tidak bisa dibatalkan, dan event tidak bisa dihapus; member tidak melihat tanda hadir sebelum konfirmasi. Diusulkan Claude sebagai default aman, menunggu konfirmasi pemilik (`keputusan/2026-12-13-kunci-setelah-konfirmasi.md`).

## 8. Riwayat perubahan

| Tanggal | Versi | Perubahan | Oleh |
| --- | --- | --- | --- |
| 2026-12-12 | 0.1 | Dokumen awal, diturunkan dari CLAUDE.md dan kode di `main` | dokumentator |
| 2026-12-12 | 0.2 | F1 selesai di branch `feat/auth-f1`: BR-02 dan BR-03 menjadi [ada]; batasan no. 4 diperbarui, no. 5 ditambah (pemetaan peran) | dokumentator |
| 2026-12-12 | 0.3 | F2 selesai di branch `feat/member-f2`: BR-04 dan BR-05 menjadi [ada]; batasan no. 4 diberi update, no. 6 ditambah (akun member dibuat admin) | dokumentator |
| 2026-12-13 | 0.4 | F3 selesai di branch `feat/event-f3` (belum di-merge): BR-06, BR-11, BR-17 dari [rencana] dan BR-09 dari [sebagian] menjadi [ada]; batasan no. 7 ditambah (aturan pendaftaran) | dokumentator |
| 2026-12-13 | 0.5 | Rencana F4 disetujui: BR-07, BR-08, BR-18 tetap [rencana] dengan rujukan rencana F4; asumsi no. 6 (Q1 waktu pemberian poin diputuskan, Q3, Q4) dan batasan no. 8 (leaderboard) ditambah | dokumentator |
| 2026-12-13 | 0.6 | F4 selesai di branch `feat/points-f4` (s.d. `168668f`, belum di-merge): BR-07, BR-08, BR-18 menjadi [ada] di branch; batasan no. 9 ditambah (kunci setelah konfirmasi, diusulkan) | dokumentator |
| 2026-12-13 | 0.6.1 | Catatan status: BR-07, BR-08, BR-18 [ada] di `main` (PR #11, `8dab262`); keterangan "belum di `main`" pada BR-07, BR-08, BR-18 sudah usang. Isi kebutuhan tidak berubah | dokumentator |
| 2026-12-14 | 0.6.2 | BR-15: rujukan rencana link dokumentasi event (disetujui pemilik, semua default Q1-Q11) dan keputusan `keputusan/2026-12-14-link-dokumentasi-event.md`. Status tetap [rencana]; isi kebutuhan tidak berubah | dokumentator |
| 2026-12-14 | 0.6.3 | F5b (PR #21) dan link dokumentasi (PR #22) di `main`: BR-13, BR-14, BR-15 menjadi [ada] dengan catatan verifikasi prod tertunda; BR-16 diberi update. BR-01: rujukan rencana rate limit login (disetujui, [rencana]). Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7 | Kebutuhan usulan baru dari permintaan pemilik: BR-24 (HTM event), BR-25 (status bayar + catatan per peserta), BR-26 (pengaturan tim dan pot dipindah ke Drawing Tim), status usulan [rencana], rencana `rencana/2026-12-14-form-event-htm-bayar.md` menunggu persetujuan Q1-Q16; catatan di asumsi no. 5. BR lama tidak berubah | dokumentator |
| 2026-12-14 | 0.7.1 | Rencana `rencana/2026-12-14-form-event-htm-bayar.md` disetujui (semua default Q1-Q16). BR-26 menjadi [sebagian] (form ringkas selesai di branch, pengaturan tim/pot di Drawing Tim belum); BR-24, BR-25 tetap [rencana] | dokumentator |
| 2026-12-14 | 0.7.2 | PR #24 (rate limit, `38f9343`) dan PR #25 (T6, `64d4cfd`) di-merge pemilik: BR-01 dicatat rate limit di `main` (verifikasi prod tertunda); BR-26 [sebagian] di `main`; BR-24, BR-25 tetap [rencana] dengan catatan T1 di branch `feat/htm-bayar-peserta`. Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.3 | Bagian A T3-T5 selesai di branch `feat/htm-bayar-peserta` (belum di-commit): catatan di BR-24, BR-25; status tetap [rencana] sampai PR A di-merge. Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.4 | PR #26 (bagian A) di-merge pemilik (`67753a6`): BR-24, BR-25 [ada] di kode `main`, verifikasi prod tertunda; BR-26 diberi catatan backend bagian B di branch. Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.5 | Bagian B T8 (UI Drawing Tim) dan T9 (tes celah + review) selesai di branch `feat/drawing-pot-event`, belum di-commit: catatan di BR-26, tetap [sebagian]. Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.6 | T10: pembaruan Peta fitur `CLAUDE.md` disetujui pemilik (belum di-commit, ikut PR B); catatan nomor Peta fitur untuk BR-24/BR-25 (3.4) dan BR-26 (3.1.4). Status BR tidak berubah; tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.7 | PR #27 (bagian B, `f834982`, termasuk `CLAUDE.md` T10) di-merge pemilik (`53ddeec`): BR-26 [ada] di kode `main`, verifikasi prod tertunda; nomor Peta fitur 3.1.4/3.4 kini di `CLAUDE.md` `main`. Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.8 | Rencana riwayat event (`rencana/2026-12-14-riwayat-event.md`, usulan, menunggu Q1-Q12): catatan "direncanakan" di BR-16; tetap [sebagian]. Tidak ada kebutuhan bisnis baru | dokumentator |
| 2026-12-14 | 0.7.9 | Koreksi: rencana riwayat event disetujui pemilik 2026-12-14 (semua default Q1-Q12; v0.7.8 ditulis sebelum persetujuan). BR-16: fitur selesai di branch `feat/riwayat-event` (belum di-commit); tetap [sebagian] sampai merge. Modul 2 di `CLAUDE.md` -> [ada] disetujui lewat Q12 (BR-04 s.d. BR-08 sudah [ada]). Tidak ada kebutuhan bisnis baru | dokumentator |
