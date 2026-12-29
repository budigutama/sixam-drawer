# Rencana: panduan untuk peran EO dan Pengurus

Tanggal: 29 Desember 2026 · Branch: `docs/panduan-eo-pengurus` · Status: **disetujui 2026-12-29 (semua default D1-D6)**
Permintaan pemilik: "buatkan juga dokumen panduan untuk role EO & pengurus".
Lanjutan dari `docs/rencana/2026-12-28-update-panduan.md` (PR #73).
Hanya dokumen HTML statis dan tes statis. Tanpa perubahan kode aplikasi, tanpa migrasi. Folder `docs/panduan/` tidak
dilayani aplikasi.

## 1. Keadaan sekarang

- `docs/panduan/panduan-admin.html` ("Panduan admin dan staf") memuat semua peran staf dengan tag peran per bagian, tabel
  `#peran`, dan tabel `#hak` lima peran. EO dan Pengurus harus memilah sendiri bagian yang berlaku untuk mereka.
- `docs/panduan/panduan-pengguna.html` punya dua kartu: "Saya member" dan "Saya admin atau staf".
- `backend/tests/panduanStatis.test.js` mengunci ketiga file; `backend/tests/frontendDaftarKlaim.test.js` membaca subbagian
  "Klaim pemain" di `panduan-admin.html`.

## 2. Keputusan yang disarankan (default)

- **D1. Bentuk:** dua file baru yang berdiri sendiri, `docs/panduan/panduan-eo.html` dan `docs/panduan/panduan-pengurus.html`,
  gaya sama dengan panduan yang ada. Hal member (daftar event, PO pribadi, voting, profil) cukup ditautkan ke
  `panduan-member.html`.
- **D2. `panduan-admin.html` tetap "Panduan admin dan staf"**, bagian EO dan Pengurus dipertahankan. Tambahan: satu tip di
  `#peran` dengan tautan ke kedua panduan baru, dua tautan di nav `.toc`, tanggal footer. Subbagian Klaim pemain tidak disentuh.
  Alternatif (b): pindahkan isi EO/Pengurus keluar dan ganti nama jadi "Panduan admin dan keuangan" (banyak tes ditulis ulang).
- **D3. Panduan Keuangan tidak dibuat sekarang**; keuangan tetap memakai panduan admin dan staf.
- **D4. Tanggal "Diperbarui" kelima file menjadi 29 Desember 2026** (tes menuntut tanggal sama).
- **D5. Indeks:** kartu "Saya member" dan "Saya admin atau staf" tetap, tambah "Saya EO" dan "Saya pengurus" (grid 2x2).
- **D6. Mock layar:** satu mock HP per panduan (Beranda).

## 3. Kerangka isi

Umum: hero dengan kartu `.pick`, nav `.toc`, langkah `ol.steps` per halaman nyata, bagian `#tidak-bisa`, `#faq` (array JS
`faq`), footer `.cross` ke panduan member dan panduan admin dan staf. Hanya nama dan nomor dummy (`0812 0000 xxxx`). Setiap
label tombol diambil dari `frontend/src`.

### 3.1 `panduan-eo.html` ("Panduan EO")

| Anchor | Isi |
| --- | --- |
| `#mulai` | Menu EO (Beranda, Drawing Tim, Pemain, Event, Leaderboard, Merchandise, Profil Saya); Pintasan Beranda "Buat event", "Drawing Tim", "Merchandise"; kartu "Perlu tindakan"; Pemain: lihat No. HP, tidak bisa ubah data. |
| `#siklus` | Draft, Dibuka, drawing, Ditutup, pertandingan dan MOTM, kehadiran, Tandai selesai, lalu Keuangan posting. |
| `#buat-event` | "+ Buat Event Baru", fun football dan non-football, mulai dari Draft, ikon "Buka pendaftaran". |
| `#kartu-event` | Ikon kartu event, "Tandai selesai", syarat hapus event. |
| `#peserta` | "Kelola Peserta": tambah, ganti posisi, hapus. Status bayar dan catatan **hanya dilihat**. |
| `#tunggu` | "Masukkan ke daftar tunggu", "Jadikan peserta", naik otomatis. |
| `#drawing` | Halaman Tim: "Simpan pot (N)", "Acak", "Acak ulang", "Simpan hasil", "Bagikan". Drawing Tim tanpa event: "Acak Tim", pengaturan tidak tersimpan ("Simpan" hanya Admin). |
| `#pertandingan` | "Buat round robin", "Tambah gol / kartu", "Tandai selesai" / "Tandai terjadwal", dokumentasi (https). |
| `#motm` | Perolehan suara, "Daftar pemilih", "Tutup voting", "Suara seri, pilih MOTM", "Tetapkan MOTM", "Hapus MOTM". |
| `#kehadiran` | "Simpan kehadiran", "Konfirmasi &amp; beri poin" (tidak bisa dibatalkan), lalu Tandai selesai. |
| `#merch` | "Tambah Barang", "Pesanan &amp; Rekap", "Ubah status ke" / "Terapkan", "Unduh CSV". |
| `#tidak-bisa` | Ubah status bayar/catatan, rekap keuangan, posting/batal posting, menu Keuangan, Kelola User, data pemain, simpan pengaturan Drawing Tim, Lupa password (direset admin). |
| `#faq` | Tidak bisa centang Sudah bayar; Keuangan belum bisa posting; salah konfirmasi kehadiran; voting seri; event tidak bisa dihapus. |

### 3.2 `panduan-pengurus.html` ("Panduan Pengurus")

| Anchor | Isi |
| --- | --- |
| `#mulai` | Menu (Beranda, Pemain, Event, Leaderboard, Merchandise, Keuangan, Profil Saya); Pintasan "Laporan keuangan", "Merchandise"; event Draft tidak terlihat; pemain tanpa No. HP. |
| `#laporan-keuangan` | Tab "Ringkasan" dan "Buku Jurnal", filter "Periode", "Per akun", "Per event", "Belum diposting", "Unduh CSV"; username tidak tampil. |
| `#keuangan-event` | Detail event, tautan "Keuangan", teks "Hanya-baca: rekap dan posting jurnal diisi oleh bagian keuangan atau admin." |
| `#laporan-po` | "Pesanan &amp; Rekap", tab Pesanan dan Rekap, "Unduh CSV", teks "Hanya-baca: status pesanan diubah oleh EO atau admin."; tanpa No. HP dan kolom admin; barang nonaktif tidak terlihat. |
| `#tidak-bisa` | Semua aksi tulis event, peserta, bayar, rekap, posting, pesanan, barang; event Draft; No. HP/username; Kelola User; Lupa password. Koreksi: hubungi Keuangan (uang) atau EO (event/PO). |
| `#faq` | Angka beda dengan catatan manual (cek "Belum diposting"); event tidak muncul (Draft); laporan ke rapat (Unduh CSV). |

### 3.3 Indeks dan tautan silang

- `panduan-pengguna.html`: kartu "Saya EO" dan "Saya pengurus"; meta `claude:search` diperbarui.
- `panduan-admin.html`: tip di `#peran`, dua tautan nav, tanggal.
- `panduan-member.html`: tanggal footer.

## 4. Tes (perluasan `backend/tests/panduanStatis.test.js`)

1. Kedua file masuk `FILES`; semua cek struktur berlaku, tanggal sama di lima file.
2. EO: judul/H1, semua anchor 3.1, `cekPasangan` label 3.1, `#peserta` memuat "hanya dilihat", di luar `#tidak-bisa`/`faq`
   tidak ada "Posting jurnal", "Batalkan posting", "Laporan keuangan"; kontrol `bisa({role:"eo"}, …)` true/false.
3. Pengurus: judul/H1, anchor 3.2, `cekPasangan` ("Buku Jurnal", "Unduh CSV", kedua teks "Hanya-baca"), tidak ada label aksi
   tulis di luar `#tidak-bisa`/`faq`; untuk pengurus hanya `LIHAT_LAPORAN_KEUANGAN` dan `LIHAT_LAPORAN_PO` true.
4. Indeks: kartu "Saya EO" dan "Saya pengurus" menuju file yang ada.
5. Panduan admin: `#peran` menautkan kedua file baru.
6. Kontrol negatif: tes gagal bila label tulis disisipkan di luar `#tidak-bisa`.

## 5. Tugas

| # | Agen | Tujuan | File |
| --- | --- | --- | --- |
| T1 | web-dev | Panduan EO (3.1) | `docs/panduan/panduan-eo.html` |
| T2 | web-dev | Panduan Pengurus (3.2), kartu indeks, tautan silang, tanggal di lima file | `panduan-pengurus.html`, `panduan-pengguna.html`, `panduan-admin.html`, `panduan-member.html` |
| T3 | penguji | Perluas tes (bagian 4) | `backend/tests/panduanStatis.test.js` |
| T4 | reviewer | Cocokkan klaim bisa/tidak bisa dengan `kapabilitas.js`, `peran.js`, `*Page.jsx`; data dummy; hanya `docs/` dan tes | semua |

## 6. Risiko

- Tidak ada risiko Prisma, data, atau deploy.
- Privasi: tanpa nama/nomor asli; panduan Pengurus tidak boleh mengesankan bisa melihat No. HP, username, atau event Draft.
- Isi EO/Pengurus ada di dua tempat; diredam `cekPasangan` di kedua file dan tanggal seragam.

## Hasil

Status: selesai, belum di-commit (29 Desember 2026).

- T1 web-dev: `docs/panduan/panduan-eo.html` baru (13 bagian, mock Beranda, peserta, pertandingan, MOTM; faq 8 butir).
- T2 web-dev: `docs/panduan/panduan-pengurus.html` baru (6 bagian, mock Beranda dan Rekap PO; faq 7 butir); kartu "Saya EO" dan
  "Saya pengurus" di indeks; tautan di `panduan-admin.html` (#peran dan nav); tanggal 29 Desember 2026 di lima file.
- T3 penguji: `panduanStatis.test.js` mencakup lima file (74 tes): label per bagian lewat `cekPasangan`, label terlarang di luar
  `#tidak-bisa`/`faq`, kontrol kapabilitas EO dan pengurus (pengurus: semua `KAP` diiterasi), kontrol negatif.
- T4 reviewer: satu temuan wajib diperbaiki: admin dan EO tidak punya tombol daftar event (hanya bila `!bisaKelolaEvent`), jadi
  menambahkan diri lewat Kelola Peserta. Diperbaiki di panduan EO dan panduan admin (tip "Staf juga member", menu samping).
  Perbaikan lain: Lupa password untuk staf (layar tetap "Permintaan terkirim", permintaan tidak sampai ke Admin); kartu event
  pengurus juga berisi panel pendaftaran; larangan hapus/pindah peserta sudah bayar hanya selama posting aktif; Top 5
  Leaderboard di Beranda EO; syarat naik otomatis daftar tunggu lengkap. Tes: "Terapkan" dan "Konfirmasi" diganti "Ubah status
  ke", "Simpan kehadiran", "Konfirmasi &amp; beri poin" di daftar larangan pengurus; "Hapus MOTM" dipasangkan ke
  `EventMatchesPage.jsx`.
- Hasil tes: panduanStatis + frontendDaftarKlaim 142/142; suite penuh 8685/8685 (`--maxWorkers=4`); lint frontend bersih. Belum
  dicek di browser.
- Tindak lanjut (di luar lingkup): teks UI `KelolaPesertaPage.jsx:652` menyebut "admin" padahal tampil juga untuk EO.
