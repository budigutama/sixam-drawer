# Rencana: perbarui panduan member, panduan admin, dan indeks panduan

Tanggal: 2026-12-28 · Branch: `docs/panduan-update` · Status: **disetujui (permintaan pemilik "update dokumen panduan sesuai
update aplikasi"; semua default bagian 7)**

## 1. Temuan umum

- `docs/panduan/panduan-pengguna.html` = halaman indeks (dua kartu: "Saya member", "Saya admin", baris 172-175).
- Ketiga file CRLF, CSS sendiri yang sama; tidak disajikan aplikasi (tidak di `backend/public/`).
- Tes statis: hanya `backend/tests/frontendDaftarKlaim.test.js` (baris 39, 417-442) membaca `panduan-admin.html`:
  subbagian `<h3>Klaim pemain</h3>` s.d. `<h3>` berikutnya wajib memuat "No. HP berubah", "Akun klaim menunggu",
  "Lupa password", "Setujui reset ini dulu" sebelum "setujui klaimnya", minimal satu nomor `0812 0000 dddd`; **semua**
  nomor berbentuk HP di panduan admin wajib dummy `0812 0000 …` / `08120000dddd`.

## 2. Panduan member (`docs/panduan/panduan-member.html`)

### 2.1 Salah atau usang

| Baris | Teks lama | Perilaku sekarang |
|---|---|---|
| 230-233 | Satu formulir data diri | Dua langkah: "Nomor HP" -> "Lanjut"; nomor baru -> form ("Langkah 2 dari 2", "Daftar"); pemain tanpa akun -> "Buat akun untuk nomor ini" (password saja, "Buat akun"); nomor dikenal lain -> "Nomor … sudah terdaftar" dengan "Sudah punya akun? Masuk" / "Lupa password?" (`DaftarPage.jsx:82`, 177-261, 404-408) |
| 232 | "081234567890" | Ganti dummy `0812 0000 0001` / `081200000001` |
| 233, 261 | Akun belum terverifikasi "sudah bisa masuk" | Benar untuk nomor baru; akun klaim tidak bisa masuk sampai disetujui ("Akun Anda menunggu persetujuan admin. Anda bisa masuk setelah disetujui.", `statusAkun.js:34-35`). Label status "Unverified" |
| 245, 249-250 | "Username (nomor HP)" | Placeholder "Username", petunjuk "Username member = nomor HP (untuk akun yang didaftarkan sendiri).", tautan "Belum punya akun? Daftar sebagai member" (`LoginPage.jsx:105,150-153`) |
| 265 | Ditolak -> akun dihapus, nomor bisa dipakai lagi | Untuk klaim hanya akun yang dihapus; data pemain tetap |
| 271 | "ketuk tombolnya" | Banner "Muat ulang" / "Nanti" (`PembaruanAplikasi.jsx:35-43`) |
| 299, 305 | Teks lupa password | "Masukkan nomor HP yang terdaftar. Admin akan memeriksa permintaan Anda lalu mengirim password sementara lewat WhatsApp.", "Kembali ke login", lalu "Password lama tetap berlaku sampai admin mengirim password baru." (`LupaPasswordPage.jsx:64-73,105`) |
| 196, 325, 346 | Tombol "Daftar" di kartu Beranda | Tautan "Lihat / Daftar" (atau "Lihat") + badge "Terdaftar", "Daftar tunggu #N", "Akun belum diverifikasi" / "Butuh N poin" (`BerandaPage.jsx:662-680`) |
| 326, 347 | Hasil event terakhir: skor + Top 5 | Judul/tanggal, maks. 4 skor, klasemen ringkas (#, Tim, M, S, K, SG, Poin) + "M menang, S seri, K kalah, SG selisih gol", MOTM, Dokumentasi (maks. 3 link, "Dan N link lain"), "Coba lagi", "Lihat detail"; Top 5 kartu terpisah (`BerandaPage.jsx:787-860`) |
| 362 | Bayar ke admin | Ditandai admin atau Keuangan |
| 363-364, 479 | Admin mengacak / konfirmasi kehadiran | "panitia (admin/EO)" |
| 372-373, 390-405 | Pilih posisi + Daftar; tabel kuota | Panel "Pendaftaran dibuka" (Batas daftar, HTM, Min. poin); tombol posisi "sisa N" / "penuh, antre N"; "Daftar sebagai MID" / "Masuk daftar tunggu (DEF)" (`EventDetailPage.jsx:556-694`); di kartu Event dropdown + "Daftar" (`EventManagementPage.jsx:785-816`) |
| 376 | Batalkan pendaftaran | Detail "Batalkan pendaftaran"; kartu/Profil "Batalkan"; sudah bayar -> "Pembayaran sudah tercatat; hubungi admin untuk membatalkan." |
| 382 | Alasan di bawah tombol | Label tombol berubah + peringatan; tutup -> kartu hanya "Pendaftaran: Ditutup - <alasan>"; "Lihat status & kuota" sudah dihapus |
| 413 | Lihat tim | "Peserta (N)" dan "Tim (N)" terlipat (ketuk judul); badge ringkasan; tanpa pot; juga Jadwal & skor, Klasemen, MOTM + voting, Statistik pemain, Dokumentasi |
| 437 | Admin memasukkan | Admin atau EO |
| 572, 713 | No. HP hanya Anda dan admin | Juga EO dan Keuangan (bukan Pengurus) |
| 571-576 | Isi Profil | Akun (Username, Peran, Unverified), Data Pemain + "Ubah data", Poin Saya, Statistik, Riwayat Event, Pesanan Merchandise, "Tampilan" ("Pilih tema"), Ganti Password, Keluar (`ProfilePage.jsx:374-667`) |
| 576 | Keluar menghapus sesi perangkat ini | "Keluar mengakhiri sesi Anda di semua perangkat (butuh koneksi internet)." |
| 591, 717 | "Tema" | "Tampilan" |

### 2.2 Hilang

1. Daftar mandiri tiga jalur, status klaim, petunjuk username akun buatan admin.
2. Lupa password dari layar nomor terdaftar; akun staf di-reset admin.
3. "Ubah data" (nama, email, posisi favorit saja; lainnya oleh admin).
4. "Lengkapi data pemain" (Nama, Posisi favorit, Email -> "Simpan data pemain"; butuh akun terverifikasi).
5. Voting MOTM ("Voting peserta", pemain di tim, bukan diri sendiri, "Kirim suara"/"Ubah suara", alasan; `MotmVoting.jsx`).
6. Tim dan hasil: bagian lipat, klasemen, statistik, dokumentasi (https, tab baru).
7. Status bayar di "Event saya berikutnya"; "Menunggu keputusan admin" untuk antrean event tidak dibuka.
8. PO: tautan "Pesanan Saya" dari Profil.
9. Tip "Staf juga member".

## 3. Panduan admin (`docs/panduan/panduan-admin.html`)

### 3.1 Salah atau usang

| Baris | Teks lama | Perilaku sekarang |
|---|---|---|
| 170-172 | Menu samping lengkap | Menu per kapabilitas (Drawing Tim admin/EO; Keuangan admin/Keuangan/Pengurus; Kelola User admin) (`App.jsx:504-540`) |
| 188-190, 290, 338 | "Perlu tindakan" | Untuk `kelolaEvent`; baris verifikasi dan reset hanya admin (`BerandaPage.jsx:330-421`) |
| banyak | Tag "Admin" | Tag peran ("Admin · EO", "Admin · Keuangan", …) |
| 231-278 | "Selesai" | Ikon "Tandai selesai" (admin/EO; Ditutup + tanggal lewat; konfirmasi; peringatan kehadiran) (`aksiEvent.js`, `EventManagementPage.jsx:1468`); posting butuh Selesai |
| 290, 317-321 | "Belum terverifikasi", tombol teks | Chip "Unverified"; ikon ber-`title` "Verifikasi akun" / "Tolak pendaftaran" |
| 294-302 | Klaim pemain | Akurat, dikunci tes: jangan diubah |
| 384, 399 | "Buat event", "Dibuka" | "+ Buat Event Baru"; ikon gembok "Buka pendaftaran"; admin/EO |
| 409-411 | Status bayar, catatan admin saja | Ubah: admin + Keuangan ("Status Bayar Peserta"); EO lihat; catatan terlihat admin/EO/Keuangan |
| 486 | "Buka event, lalu Tim" | Ikon "Tim dan drawing" atau tautan "Drawing tim" di Detail |
| 494, 830-831 | Drawing Tim | Admin/EO; "Acak Tim" tanpa menyimpan; "Simpan" hanya admin |
| 538 | "Buat jadwal" | Tombol "Buat round robin" (1/2 putaran) dan "Tambah pertandingan" |
| 541, 562 | Pilih MOTM | Voting peserta; "Tutup voting"; seri -> pilih di antara seri; "Tetapkan/Ganti MOTM" manual; "Hapus MOTM" membuka voting lagi |
| 544 | Statistik | Tambah Klasemen (3/1/0) |
| 577 | "Tandai kehadiran" | Ikon "Kehadiran"; admin/EO |
| 583 | Terkunci setelah konfirmasi | Hapus event ditolak bila ada pertandingan/MOTM, peserta sudah bayar, atau rekap/jurnal |
| 597, 600 | Keuangan event | Tautan "Keuangan" di Detail; Keuangan tidak bisa Tandai selesai (koordinasi dengan EO/admin) |
| 642-648 | Menu Keuangan | Pengurus baca saja; draft disembunyikan; username pembuat hanya `kelolaKeuangan` |
| 680 | Pemesan + No. HP | No. HP admin/EO; Pengurus tanpa No. HP dan kolom admin; Keuangan tanpa akses PO |
| 693-796 | Tabel hak 3 kolom | Lima peran |

Sudah akurat: reset password (331-378), daftar tunggu (450-477), alur rekap/posting.

### 3.2 Hilang

Bagian "Peran staf" (tabel + menaikkan peran: satu akun satu peran, password sementara -> 409); Tandai selesai; kartu event
berikon (Detail, Edit, Kelola peserta, Tim dan drawing, Pertandingan, Dokumentasi, Buka/Tutup pendaftaran, Kehadiran,
Tandai selesai, Hapus; peran lain hanya Detail); status bayar oleh Keuangan (terkunci setelah posting); rekap & posting per
peran; laporan PO Pengurus; akun nomor baru bisa login tapi belum bisa daftar event/PO; pot per event ("Simpan pot (N)",
master tidak berubah, jumlah tim dan warna); detail event untuk staf; voting MOTM; drawing tanpa menyimpan; FAQ baru
(posting butuh Selesai, hapus event 409, Pengurus tanpa No. HP, EO tidak ubah status bayar, MOTM seri).

## 4. Keputusan

- **D1.** Satu panduan admin dan staf (`panduan-admin.html`, judul "Panduan admin dan staf"), bagian baru `#peran`, tag peran per bagian.
- **D2.** Tabel hak: Kegiatan | Member | Admin | EO | Keuangan | Pengurus (dari array JS `hak`).
- **D3.** Panduan member: `#daftar` (tiga jalur), `#motm`, subbagian ubah/lengkapi data di `#profil`, `#hasil`.
- **D4.** Gaya yang ada (`band sec`, `wrap two`, `ol.steps`, `.flow`, `.tip`/`.tip w`, `.phone`/`.scr`/`.k`, `.toc`, FAQ array JS, `.cross`). Kutip teks tombol persis.
- **D5.** Data dummy: "Pemain A…", nomor `0812 0000 0xxx` / `08120000xxxx` saja.
- **D6.** CRLF dipertahankan.
- **D7.** Indeks: "Saya admin atau staf" (Admin, EO, Keuangan, Pengurus); kartu member menyebut voting MOTM.
- Footer "Diperbarui 28 Desember 2026". Tes statis baru `backend/tests/panduanStatis.test.js`.

## 5. Tugas

- **T1-T2 (web-dev)** panduan member (2.1, 2.2, D3, TOC, kartu hero).
- **T3-T4 (web-dev)** panduan admin (3.1, 3.2, tag peran; Klaim pemain tidak diubah) + indeks (D7).
- **T5 (penguji)** `panduanStatis.test.js`: satu `<html`, CRLF, anchor TOC ada, nomor dummy, tanpa "Hubungi admin untuk
  dibuatkan akun" dan "Lihat status & kuota"; cek akurasi teks tombol.
- **T6 (reviewer)** akurasi per peran, privasi, gaya, CRLF.

## 6. Video Shorts

Motion (9:16, 60 detik, warna tema terang aplikasi, gaya dipilih Claude), teks layar Bahasa Indonesia, musik tanpa narasi,
layar aplikasi digambar ulang dari kode (data dummy). Adegan: beranda, daftar dengan nomor HP, pasang aplikasi, daftar event
dan daftar tunggu, tim/skor/klasemen, voting MOTM, poin & leaderboard, PO.

## Hasil

Status 2026-12-28: selesai, belum di-commit (branch `docs/panduan-update`).

- **T1-T2 (web-dev):** `docs/panduan/panduan-member.html` diperbarui sesuai 2.1/2.2; bagian baru `#daftar`, `#hasil`, `#motm`; footer "Diperbarui 28 Desember 2026".
- **T3-T4 (web-dev):** `docs/panduan/panduan-admin.html` jadi "Panduan admin dan staf" (bagian `#peran`, `#kartu-event`, tag peran, tabel lima peran di `#hak`, koreksi label); indeks `panduan-pengguna.html` kartu "Saya admin atau staf".
- **T5 (penguji):** `backend/tests/panduanStatis.test.js` (struktur, CRLF, anchor, nomor dummy, label, teks usang); diperketat setelah review (label dicocokkan ke `frontend/src`, sel tabel hak penting, teks MOTM, tanggal footer seragam).
- **T6 (reviewer):** tanpa temuan privasi/keamanan; 7 koreksi akurasi diterapkan (jumlah suara MOTM dilihat admin/EO, langkah "Tandai selesai" per pertandingan, label tautan "Panduan admin dan staf", syarat ikon Buka pendaftaran, syarat tidak hadir di voting, dua sel tabel hak, Drawing Tim EO setelah muat ulang).
- **Catatan terbuka:** CLAUDE.md masih menyebut jumlah suara MOTM dan tutup voting "hanya admin", padahal kode mengizinkan admin dan EO; menunggu keputusan pemilik.
- **Video tutorial member:** Motion 9:16, 60 detik, palet App light, 8 adegan (layar diangkat dari kode `frontend/src`, data dummy).
