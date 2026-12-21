# Rencana: perbaikan UX halaman Drawing Tim event (`/events/:id/tim`)

Tanggal: 2026-12-21. Status: **disetujui** (2026-12-21, default P1-P3). Hanya frontend (`EventTeamsPage.jsx`, CSS, modul murni
baru + tes statis). Tidak ada perubahan API atau database.

## Kebutuhan dan desain

1. **Tombol Acak pindah ke bawah**, sebaris dengan "Simpan pot" di akhir section Pot Pemain
   (urutan: Simpan pot, lalu Acak / Acak ulang sebagai tombol utama). Tombol Acak di kepala halaman dihapus.
   Di HP tombol-tombol ini lebar penuh dan menempel di bawah layar (sticky) supaya tidak perlu menggulir.
2. **Section Pot Pemain bisa dilipat** (collapse): judul jadi tombol dengan ikon panah, `aria-expanded`.
   Saat dilipat tampil ringkasan "N pemain, M pot diubah". Tombol Simpan pot / Acak tetap terlihat walau dilipat.
   Status buka/lipat diingat per perangkat (`localStorage`). Default: terbuka.
3. **Animasi acak**: saat menekan Acak, tampil overlay "Mengacak tim..." berisi kartu tim (warna jersey) dan nama
   pemain yang berputar cepat masuk ke kartu acak, sekitar 1,5 detik (minimal selama itu walau API lebih cepat),
   lalu hasil muncul dengan efek masuk per tim. Menghormati `prefers-reduced-motion` (tanpa animasi, langsung hasil).
   Tombol dinonaktifkan selama animasi.
4. **Counter jumlah acak**: "Acak ke-N" ditampilkan di atas pratinjau. Dihitung per event di browser
   (`sessionStorage`), naik tiap acak berhasil, direset ke 0 setelah "Simpan hasil" atau saat jumlah tim diubah.
   Setelah disimpan, info "Disimpan dari acak ke-N" tampil sampai halaman ditutup. (Lihat P1.)
5. **Tombol Bagikan hasil**: membagikan hasil **tersimpan** sebagai teks rapi, contoh:

   ```
   SIXAM 27 DEC 2026 - Sab, 27 Des 2026 06.00
   Hasil drawing tim (acak ke-3)

   TIM 1 - MERAH
   GK: Pemain A
   DEF: Pemain B, Pemain C, Pemain D
   ...
   ```

   Memakai Web Share API (`navigator.share`, langsung ke WhatsApp dsb. di HP). Bila tidak didukung: salin ke
   clipboard dan tombol "Buka WhatsApp" (`https://wa.me/?text=...`). Tidak ada nomor HP atau data privat di teks.
   Tombol nonaktif bila belum ada hasil tersimpan (pratinjau belum disimpan tidak dibagikan, lihat P2).

## Tugas

- [ ] T1 web-dev: semua poin di atas, modul murni (`teksBagikanTim`, counter, status lipat) + tes di
      `backend/tests/frontendDrawingTimUx.test.js`, lint, build, salin ke `backend/public`, `npm test`.
- [ ] T2 reviewer singkat, perbaikan.

## Pertanyaan (default dipakai bila disetujui tanpa catatan)

- **P1.** Counter acak cukup di browser admin (hilang bila ganti perangkat), tidak disimpan ke database dan tidak
  terlihat member? Default: ya, hanya di browser; angka ikut di teks yang dibagikan bila masih ada.
- **P2.** Bagikan hanya hasil yang sudah disimpan? Default: ya.
- **P3.** Tombol Bagikan juga ditambahkan di halaman detail event (`/events/:id`) untuk member? Default: tidak
  (hanya halaman Drawing Tim admin).
