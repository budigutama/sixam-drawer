# Keputusan: Link dokumentasi event (Q1-Q11)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Status | diterima |
| Pengambil keputusan | pemilik (menyetujui semua default usulan perencana) |
| Rujukan | BR-15; FR-30, FR-42; Peta fitur 3.1.7, 3.2.3; [rencana/2026-12-14-link-dokumentasi-event.md](../rencana/2026-12-14-link-dokumentasi-event.md) (aturan A1-A12) |

## Konteks

1. Rencana link dokumentasi event (sebagian F5c) memuat 11 pertanyaan terbuka (Q1-Q11), masing-masing dengan default.
2. Pemilik menyetujui rencana pada 2026-12-14 dengan semua default, sehingga default menjadi keputusan.
3. Pencarian riwayat dan halaman detail event (FR-43, sisa 3.1.8) tidak termasuk keputusan ini.

## Pilihan yang dipertimbangkan

Per pertanyaan: default perencana (dipilih) atau alternatif yang ditulis pemilik. Pemilik tidak menulis alternatif.

## Keputusan

| No | Pertanyaan | Keputusan | Alasan singkat |
| --- | --- | --- | --- |
| Q1 | Skema URL | Hanya `https` | Menutup XSS lewat skema (`javascript:`, `data:`, dll.) dan konten tanpa enkripsi; dicek di server, CHECK DB, dan klien |
| Q2 | Batas link per event | 20 | Cukup untuk album foto/video satu event; mencegah daftar membengkak; dicek setelah `lockEvent` (409) |
| Q3 | Field per link | `url`, `judul` (opsional, maks. 120), `jenis` (`foto`/`video`/`lainnya`, default `lainnya`) | Cukup untuk menampilkan dan membedakan link tanpa metadata dari pihak ketiga |
| Q4 | URL sama dua kali di satu event | Ditolak 409 | Mencegah duplikat; dijaga cek setelah lock + UNIQUE (`event_id`, `url`) |
| Q5 | Kapan boleh ditambah | Semua status, kapan pun; member melihat setelah event tidak `draft` | Dokumentasi biasanya muncul setelah event; konsisten dengan aturan visibilitas draft |
| Q6 | Hapus event | Link ikut terhapus (FK `ON DELETE CASCADE`) | Link tidak bermakna tanpa event; `deleteEvent` tidak perlu disentuh dan hapus event sudah dijaga ketat |
| Q7 | Kunci setelah konfirmasi kehadiran / `completed` | Tidak terkunci | Link tidak memengaruhi poin, peserta, atau statistik |
| Q8 | Tempat kelola | Halaman sendiri `/events/:id/dokumentasi` | Mengikuti pola `/events/:id/tim` dan `/events/:id/pertandingan`; tidak membebani halaman event |
| Q9 | Tautan di Profil Saya | Ya (kolom Aksi riwayat event) | Member mudah membuka dokumentasi event yang diikutinya |
| Q10 | Branch | `feat/dokumentasi-event` bertumpuk dari `feat/pertandingan-f5b` (`f8d28b1`); merge setelah F5b di `main` | Migrasi `20261216090000_dokumentasi_event` harus berjalan setelah `20261215090000_pertandingan_statistik`; update dari F5b lewat merge, tanpa force push |
| Q11 | Usulan link oleh member | Tidak di fase ini | Menjaga lingkup kecil; hanya admin yang menulis |

## Konsekuensi

1. Tabel baru `dokumentasi_event`, migrasi aditif tanpa `ALTER` tabel lama; endpoint lama tidak membaca tabel baru (K6), sehingga kode tanpa migrasi hanya membuat 4 route dokumentasi gagal.
2. Empat endpoint baru di bawah `/api/events/:id/dokumentasi` wajib masuk `ROUTES` di `backend/tests/accessControl.test.js`.
3. Link dirender sebagai `<a target="_blank" rel="noopener noreferrer">` dengan hostname terlihat; tanpa embed, iframe, atau gambar dari URL.
4. Pengaturan privasi album pihak ketiga tetap tanggung jawab admin.
5. Branch ini tidak boleh di-merge ke `main` sebelum F5b; syarat merge lengkap di rencana.
