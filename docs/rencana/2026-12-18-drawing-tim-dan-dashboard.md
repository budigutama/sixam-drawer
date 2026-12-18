# Rencana: menu "Drawing Tim" (gabungan Configuration + Results) dan halaman Beranda (dashboard)

Status: **disetujui pemilik 2026-12-18 ("ya": semua default Q1-Q5)**

## Permintaan

1. Gabungkan menu `Configuration` dan `Results` menjadi satu menu `Drawing Tim`.
2. Buat landing page / home berupa dashboard yang relevan dengan aplikasi.

## Kondisi sekarang

- `/` = `ConfigPage` (admin saja): atur jumlah tim, warna, kiper, pot pemain, lalu "Randomize"
  -> pindah ke `/results` dengan hasil di `location.state`.
- `/results` = `ResultsPage` (admin saja): tampilkan tim + "Randomize Again". Hasil hilang bila halaman di-refresh.
- Setelah login, admin mendarat di `/` (Configuration), member di `/events` (`homeFor` di `api.js`).
- PWA (`feat/android-pwa`, belum di-merge): `start_url` `/events`, navigasi bawah member Event/Leaderboard/Profil.

## Bagian A: menu "Drawing Tim" (frontend saja)

- Rute baru `/drawing` (admin saja), satu halaman `DrawingTimPage.jsx` dengan dua bagian:
  1. **Pengaturan**: isi `ConfigPage` sekarang (jumlah tim, warna, kiper, pot). Tombol "Simpan" dan "Acak Tim".
  2. **Hasil**: muncul di bawah pengaturan (desktop) setelah diacak, dengan "Acak Ulang" (animasi lama dipertahankan).
     Di layar kecil, pengaturan bisa dilipat agar hasil langsung terlihat.
- Hasil terakhir disimpan di `sessionStorage` agar tidak hilang saat refresh (hanya di tab itu; tidak berisi data sensitif:
  nama pemain + posisi, sama dengan yang admin input).
- `ConfigPage.jsx` dan `ResultsPage.jsx` dipecah menjadi komponen `PengaturanDrawing` dan `HasilDrawing` lalu dipakai
  oleh `DrawingTimPage`. Logika pengacakan dan API (`/api/config`, `/api/randomize`) tidak berubah.
- `/results` diarahkan (`Navigate replace`) ke `/drawing` agar bookmark lama tetap jalan.
- Sidebar: `Configuration` dan `Results` diganti satu item `Drawing Tim`.
- Catatan nama: halaman event juga punya "Drawing Tim" (`/events/:id/tim`). Usulan: menu sidebar bernama
  **"Drawing Tim"**, judul halaman **"Drawing Tim (tanpa event)"** agar tidak tertukar. Lihat Q2.

## Bagian B: Beranda / dashboard di `/`

Satu rute `/` untuk semua yang login; isinya berbeda per peran. Semua data dari endpoint yang **sudah ada**,
tanpa endpoint atau kolom baru, sehingga aturan privasi (`noHp`, status bayar, `hadir` sebelum konfirmasi) tidak berubah.

### Beranda admin

| Kartu | Sumber data |
| --- | --- |
| Ringkasan angka: pemain aktif, event akan datang, event selesai tahun ini | `GET /api/players`, `GET /api/events?waktu=akan`, `GET /api/events?status=completed&dari=...` (pakai `pagination.total`) |
| Event mendatang (maks. 5): tanggal, nama, status, peserta / kuota, tombol ke detail dan Drawing Tim event | `GET /api/events?waktu=akan&urut=terlama&limit=5` (`_count.participants`) |
| Perlu tindakan: event `closed`/`completed` yang tanggalnya sudah lewat dan kehadiran belum dikonfirmasi | `GET /api/events?waktu=lalu&status=closed` dan `completed`, saring `kehadiranDikonfirmasiPada == null` |
| Top 5 leaderboard | `GET /api/points/leaderboard` |
| Pintasan: Buat event, Drawing Tim, Kelola pemain, Kelola user | tautan |

### Beranda member

| Kartu | Sumber data |
| --- | --- |
| Sapaan + poin saya dan peringkat saya | `GET /api/me`, `GET /api/me/profile`, `GET /api/points/leaderboard` (cari `playerId` sendiri) |
| Event yang bisa didaftar (status `open`, akan datang, maks. 5) dengan tombol "Lihat / Daftar" ke detail event | `GET /api/events?status=open&waktu=akan&urut=terlama&limit=5` |
| Event saya berikutnya (yang sudah saya daftar) | riwayat event di `GET /api/me/profile` (diverifikasi saat implementasi; bila tidak ada data mendatang, kartu ini disembunyikan) |
| Hasil event terakhir (event `completed` terbaru) dengan tautan ke detail | `GET /api/events?status=completed&limit=1` |
| Top 5 leaderboard + tautan "Lihat semua" | `GET /api/points/leaderboard` |

### Perilaku umum

- Setiap kartu memuat datanya sendiri; satu kartu gagal tidak membuat seluruh beranda gagal (pesan kecil + "Coba lagi").
  Galat jaringan memakai pesan `NETWORK` yang sudah ada.
- Panggilan API lewat `frontend/src/api.js` (fungsi baru tipis bila perlu, mis. `getPlayers`, `getMyProfile`).
- Tampilan grid kartu responsif: 1 kolom di HP, 2-3 kolom di desktop, gaya mengikuti `App.css` yang ada.
- Setelah login semua peran mendarat di `/` (`homeFor` -> `/`). Sidebar dapat item **Beranda** paling atas.
- PWA: navigasi bawah member menjadi Beranda / Event / Leaderboard / Profil, dan `start_url` manifest menjadi `/`.

## Di luar lingkup (usulan fase berikut, bila diinginkan)

- Angka yang butuh agregasi server (mis. total peserta belum bayar HTM di semua event, kehadiran rata-rata):
  perlu endpoint admin baru `GET /api/dashboard` + tes. Tidak dikerjakan sekarang.
- Kartu merchandise (PO aktif / pesanan saya): ditambahkan setelah PR merchandise di-merge.

## Tugas

| No | Agen | Tugas |
| --- | --- | --- |
| T1 | web-dev | Bagian A: `DrawingTimPage`, pecah Config/Results, `/drawing`, redirect `/results`, sidebar. Lint + build. |
| T2 | web-dev | Bagian B: `BerandaPage` (admin + member), fungsi `api.js`, `homeFor` -> `/`, sidebar Beranda, nav bawah + `start_url`. Lint + build. |
| T3 | penguji | Tes: `homeFor`, redirect, dan tes statis `pwaStatic` untuk `start_url` baru; backend `npm test` tetap lulus. |
| T4 | reviewer | Review diff (akses admin-only di `/drawing`, tidak ada data admin di beranda member). |
| T5 | web-dev | Perbaikan hasil review, build disalin ke `backend/public/`. |

Backend tidak berubah, jadi tidak ada route baru di `accessControl.test.js` dan tidak ada migrasi.

## Pertanyaan untuk pemilik (default dipakai bila "approve")

- **Q1 Basis branch**: branch baru `feat/drawing-tim-dashboard` dari `feat/android-pwa` (karena keduanya mengubah
  `App.jsx`, navigasi bawah, dan manifest). PR ini di-merge setelah PR PWA. *Default: ya.*
- **Q2 Nama**: menu "Drawing Tim", judul halaman "Drawing Tim (tanpa event)". *Default: ya.*
- **Q3 Beranda member**: member juga mendarat di Beranda (bukan lagi daftar Event), termasuk di aplikasi Android. *Default: ya.*
- **Q4 Isi dashboard**: kartu seperti tabel di atas, tanpa endpoint baru. *Default: ya.*
- **Q5 Hasil drawing di `sessionStorage`** agar tidak hilang saat refresh. *Default: ya.*

## Checklist

- [x] Rencana disetujui
- [x] T1 Drawing Tim
- [x] T2 Beranda
- [x] T3 Tes
- [x] T4 Review
- [x] T5 Perbaikan + build disalin
