# 6AM Football Community

Aplikasi web untuk komunitas sepak bola: member, event, drawing tim, poin keaktifan, keuangan event, dan
pre-order merchandise. Di Android bisa dipasang ke layar utama sebagai PWA.

## Yang bisa dilakukan

- **Member**: daftar akun dengan nomor HP, ikut atau batal event, masuk daftar tunggu, memilih MOTM, melihat poin,
  leaderboard, dan hasil event, serta memesan merchandise.
- **Event**: fun football (kuota per posisi, drawing tim, pertandingan, klasemen, statistik) dan non-football
  (misalnya touring atau jalan-jalan). Poin diberikan setelah kehadiran dikonfirmasi.
- **Pengurus komunitas**: kelola event, pemain, dan akun; status bayar; rekap dan jurnal keuangan; pesanan merchandise.

Hak akses dibagi ke lima peran (Admin, EO, Keuangan, Pengurus, Member) dan selalu diperiksa di server.

## Teknologi

| Bagian | Isi |
| --- | --- |
| `backend/` | API Express 5 dan Prisma (PostgreSQL). Juga melayani hasil build frontend dari `backend/public/` |
| `frontend/` | React 18, Vite, react-router |
| `docs/` | Kebutuhan bisnis, spesifikasi, rencana fitur, keputusan, dan panduan pengguna |
| `design/` | Logo dan ikon komunitas |

## Menjalankan di komputer sendiri

Perlu Node.js 20 atau lebih baru dan database PostgreSQL khusus pengembangan. Jangan memakai database produksi.

1. Siapkan backend:

   ```bash
   cd backend
   npm install
   cp .env.example .env
   ```

   Isi `DATABASE_URL`, `JWT_SECRET`, `SEED_ADMIN_PASSWORD`, dan `SEED_USER_PASSWORD` di `backend/.env`. Kedua password
   itu hanya dipakai untuk membuat akun awal saat tabel user masih kosong.

2. Buat tabel di database pengembangan, lalu jalankan server di port 3001:

   ```bash
   npx prisma migrate dev
   npm run dev
   ```

   Buka <http://localhost:3001>. Halaman yang tampil adalah hasil build terakhir di `backend/public/`.

3. Untuk mengubah tampilan, jalankan juga server Vite. Buat `frontend/.env.local` berisi
   `VITE_API_URL=http://localhost:3001/api`, lalu di terminal lain:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Buka <http://localhost:5173>.

Jangan menjalankan `npm run build` di `backend/` pada komputer sendiri: perintah itu menjalankan migrasi ke database.

## Tes dan build

| Tujuan | Perintah |
| --- | --- |
| Tes (backend dan pemeriksaan frontend) | `cd backend && npm test` |
| Lint frontend | `cd frontend && npm run lint` |
| Build frontend | `cd frontend && npm run build` |

Hasil build ikut disimpan di git. Setelah build, kosongkan `backend/public/assets/`, salin isi `frontend/dist/` ke
`backend/public/`, lalu jalankan tes. Tes gagal bila berkas build lama masih tersisa. Hapus atau ganti nama
`frontend/.env.local` sebelum build, karena `VITE_API_URL` di dalamnya ikut masuk ke hasil build.

## Deploy

Vercel memakai `vercel.json`, Render memakai `render.yaml`. Di Vercel, migrasi database hanya berjalan pada deploy
produksi. Perubahan masuk lewat branch dan pull request ke `main`.

## Dokumentasi lain

- [docs/README.md](docs/README.md): indeks dokumentasi
- [docs/panduan/](docs/panduan/): panduan bergambar untuk member, admin, EO, dan pengurus
- [CLAUDE.md](CLAUDE.md): aturan kerja, hak akses per endpoint, dan catatan teknis

## Lisensi font

Font Saira (hak cipta The Saira Project Authors) dipakai dengan SIL Open Font License 1.1. Teks lisensinya ada di
[frontend/public/fonts/OFL.txt](frontend/public/fonts/OFL.txt) dan harus tetap disertakan bersama berkas font.

## Versi lama

`main.go`, `go.mod`, dan `config.json` di folder utama adalah aplikasi baris perintah (Go) sebelum versi web. Berkas itu
disimpan sebagai arsip dan tidak dipakai aplikasi web. Cara pakainya ada di [README_CONFIG.md](README_CONFIG.md).
