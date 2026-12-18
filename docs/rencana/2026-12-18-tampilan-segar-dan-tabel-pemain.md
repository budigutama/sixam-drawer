# Rencana: tampilan lebih cerah (tema terang + mode gelap), tombol ramah HP, dan daftar pemain berbentuk tabel

Status: **disetujui pemilik 2026-12-18 ("approve": semua default Q1-Q5)**

## Permintaan

1. Ubah gaya web menjadi lebih cerah, fresh, dan kekinian; tombol lebih ramah HP.
   Pemilik memilih: **tema terang navy/kuning sebagai default + mode gelap** (mengikuti pengaturan HP, bisa diganti manual).
2. Member di aplikasi Android tidak melihat menu merchandise. **Sudah diperbaiki terpisah** di branch `fix/tab-po-member`
   (tab PO di navigasi bawah: Beranda / Event / Leaderboard / PO / Profil). Tidak termasuk rencana ini.
3. Daftar pemain (`/players`) ditampilkan sebagai tabel, bukan kartu.

## Kondisi sekarang

- Satu tema gelap (latar `#0f1623`, aksen kuning `#ffca00`, biru `#1a56db`).
- `App.css` sekitar 3.260 baris dengan sekitar 370 warna yang ditulis langsung (tanpa variabel).
- Sekitar 110 `style={{ ... }}` inline di 19 file JSX, banyak berisi warna (mis. `#646cff`, `#4ade80`, `#ff6b6b`, `#aaa`).
  Warna inline tidak bisa mengikuti tema, jadi harus dipindah ke kelas CSS.
- Tombol beragam ukuran; banyak yang di bawah 44 px di HP.
- `/players` berupa grid kartu (`players-grid`, `player-card`).
- `theme-color` (index.html) dan `theme_color`/`background_color` (manifest) masih gelap.

## Pendekatan

### A. Token desain dan tema

- Variabel CSS (token) di `frontend/src/index.css`:
  - Warna: `--warna-latar`, `--warna-permukaan` (kartu), `--warna-permukaan-2`, `--warna-garis`, `--warna-teks`,
    `--warna-teks-lemah`, `--warna-utama` (navy), `--warna-aksen` (kuning), `--warna-aksen-teks`, `--warna-sukses`,
    `--warna-bahaya`, `--warna-peringatan`, `--warna-info`, `--warna-fokus`.
  - Bentuk: `--radius-kecil/sedang/besar` (8/12/16 px), `--bayangan-1/2`, `--tinggi-sentuh` (44 px), jarak `--ruang-1..6`.
- Tema terang (default):
  - Latar abu sangat muda `#f6f8fb`, kartu putih dengan bayangan lembut, teks navy gelap `#0f1e3d`.
  - Aksen kuning `#ffc400` dengan teks navy di atasnya, demi kontras.
  - Biru dipakai untuk tautan dan info; hijau untuk sukses; merah untuk bahaya.
- Tema gelap: tampilan gelap sekarang, dirapikan memakai token yang sama.
- Cara memilih:
  - `data-tema="terang|gelap"` di `<html>`.
  - Default **Otomatis**: mengikuti `prefers-color-scheme` di HP/PC.
  - Pengguna bisa memilih **Otomatis / Terang / Gelap**: di Profil Saya untuk member dan admin, plus tombol kecil di sidebar
    desktop. Pilihan disimpan di `localStorage` (`temaTampilan`); ini bukan data sensitif.
  - Skrip kecil di `index.html` memasang tema sebelum React dimuat, supaya tidak ada kilatan tema salah.
    Skrip inline ini bersifat statis; bila nanti ada CSP, ia dipindah ke file sendiri.
- PWA:
  - Dua `<meta name="theme-color">` dengan `media` terang/gelap.
  - Manifest `theme_color` dan `background_color` diganti ke warna terang.
  - `offline.html` ikut kedua tema.
  - Aturan service worker tidak berubah.

### B. Gaya "fresh" dan tombol ramah HP

- Kartu: sudut 12–16 px, bayangan lembut, jarak lebih lega. Font sistem yang sudah ada tetap dipakai (tanpa font eksternal
  baru, demi kecepatan dan offline).
- Tombol, dengan satu set kelas yang konsisten:
  - Jenis: `utama` (kuning), `sekunder` (garis navy), `bahaya` (merah), `teks`.
  - Ukuran: tinggi minimal 44 px, ikon + teks bila ada, status `:focus-visible` jelas, status nonaktif jelas.
  - Di HP (≤768 px), tombol aksi utama halaman melebar penuh dan diletakkan di bawah konten atau menempel di bawah,
    seperti tombol daftar event yang sudah ada.
  - Jarak antar tombol minimal 8 px.
- Form: input dan select tinggi 44 px, label di atas, font 16 px di HP (mencegah zoom otomatis di iOS/Android).
- Badge status (event, bayar, pesanan) memakai pasangan warna latar dan teks yang kontrasnya memenuhi WCAG AA di kedua tema.
- Navigasi bawah dan sidebar:
  - Navigasi bawah: tab aktif berupa pil kuning, ikon 24 px, label tidak terpotong di 360 px (5 tab).
  - Sidebar admin: tema terang, item aktif bergaris aksen.
- Tabel umum (leaderboard, pesanan merchandise, kehadiran):
  - Header lengket, baris belang tipis.
  - Di HP memakai pola yang sudah ada (`tabel-kartu`) atau gulir horizontal.
- Animasi dibatasi (`prefers-reduced-motion` tetap dihormati).

### C. Daftar pemain berbentuk tabel (`/players`)

- Kolom untuk semua: **Nama, Posisi, Pot, Bergabung, Status**.
- Kolom tambahan khusus admin: **No. HP, Akun** (username + aktif/nonaktif), dan **Aksi** (Edit, Buat akun, Hapus).
  `noHp` tetap hanya untuk admin, karena backend memang tidak mengirimnya ke member.
- Header tabel lengket.
- Kolom Nama, Posisi, dan Pot bisa diurutkan dengan klik header. Pengurutan dilakukan di browser; datanya sama dengan
  yang sudah dimuat.
- Kotak cari nama sederhana di atas tabel, juga di browser. Pemain nonaktif ditandai badge abu.
- Di HP: tabel bisa digulir horizontal dengan kolom Nama tetap terlihat (lengket di kiri). Tombol aksi admin dipadatkan
  menjadi satu tombol "⋯" yang membuka menu, supaya target sentuh tetap 44 px.
- Endpoint dan logika (tambah, ubah, hapus, buat akun) tidak berubah.

## Tugas

| No | Agen | Tugas |
| --- | --- | --- |
| T1 | web-dev | Token dan mekanisme tema: `index.css`, skrip awal di `index.html`, modul `tema.js` (baca/simpan/terapkan, aman bila storage error), pilihan tema di Profil + sidebar, `theme-color` ganda, manifest, `offline.html`. |
| T2 | web-dev | Ubah `App.css` ke token, gaya baru kartu/tombol/form/badge/nav/tabel, tombol ramah HP. |
| T3 | web-dev | Pindahkan warna inline di 19 file JSX ke kelas CSS atau token (`style` untuk warna jersey tim tetap boleh, karena itu data). |
| T4 | web-dev | Tabel pemain `/players` (cari, urut, kolom admin, mode HP). |
| T5 | penguji | Tes: `tema.js` (pilihan, fallback, storage error); tes statis: tidak ada warna hex di `style={{}}` JSX kecuali warna jersey; `noHp`/Akun/Aksi hanya di cabang admin tabel pemain; manifest dan `theme-color` sesuai; `pwaStatic` disesuaikan. |
| T6 | reviewer | Review diff: kontras WCAG AA kedua tema, target sentuh 44 px, regresi tata letak 360 px dan desktop, privasi tabel pemain. |
| T7 | web-dev | Perbaikan hasil review, build disalin ke `backend/public/`. |

Backend tidak berubah: tanpa endpoint baru dan tanpa migrasi.

## Pertanyaan untuk pemilik (default dipakai bila "approve")

- **Q1 Branch**: `feat/tampilan-segar`, dibuat dari `fix/tab-po-member` agar build di `backend/public/` tidak bentrok.
  Merge PR tab PO dulu, lalu PR ini. *Default: ya.*
- **Q2 Pilihan tema**: Otomatis (ikut HP) / Terang / Gelap, di Profil Saya dan tombol di sidebar. *Default: ya.*
- **Q3 Tabel pemain**: cari nama dan urut kolom di browser; aksi admin di HP lewat menu "⋯". *Default: ya.*
- **Q4 Teks bahasa Inggris** yang masih tersisa di halaman yang disentuh (mis. "Players", "Add New Player", "Delete",
  "Loading..."), diubah ke Bahasa Indonesia sekalian ("Pemain", "Tambah Pemain", "Hapus", "Memuat..."). *Default: ya.*
- **Q5 Satu PR** untuk restyle + tabel pemain. Perubahannya besar tetapi saling terkait (tabel memakai gaya baru).
  *Default: ya.*

## Checklist

- [x] Rencana disetujui
- [x] T1 Token + tema
- [x] T2 Restyle App.css
- [x] T3 Warna inline JSX
- [x] T4 Tabel pemain
- [x] T5 Tes
- [x] T6 Review
- [x] T7 Perbaikan + build disalin
