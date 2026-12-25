# Rencana: Drawing tim, pot per posisi (kolom), form ringkas, tombol Acak di Pratinjau, animasi sampai hasil utuh

Tanggal: 2026-12-25
Status: **disetujui** (2026-12-25, semua default)

## Permintaan

Pada halaman Drawing tim (`/events/:id/tim`, `frontend/src/EventTeamsPage.jsx`):

1. Bagian Pot Pemain dikelompokkan per posisi seperti contoh: empat kolom berdampingan (GK, DEF, MID, FW),
   masing-masing berisi nama dan pot.
2. Form dibuat lebih ringkas.
3. Tombol Acak ulang dipindah ke section Pratinjau.
4. Animasi acak dibuat lebih lengkap sampai hasil keluar utuh. Bila perlu, pratinjau tampil melayang setelah animasi
   selesai.

## Rancangan (frontend saja, tanpa perubahan API)

### A. Pot Pemain: kolom per posisi

- Tabel panjang diganti grid empat kartu: **GK · DEF · MID · FW**. Kolom kelima **Tanpa posisi** hanya muncul bila
  ada peserta tanpa posisi valid.
- Kepala kartu: `DEF  9 / 9 tempat`. Ada tanda bila kelebihan, karena sisanya menjadi cadangan.
- Isi kartu: baris `Nama | [Pot ▾]`, urut nama. Kolom "Pot master" dihapus; nilai master tampil di opsi pertama
  `Master (1)`. Baris yang diubah diberi sorotan (aksen kiri) menggantikan teks "diubah".
- Responsif mengikuti lebar konten (container query, seperti Kelola Peserta): empat kolom di desktop, dua kolom di
  tablet, satu kolom di HP.
- Lipat section, badge "Ada perubahan belum disimpan", "Batalkan perubahan pot", dan "Simpan pot" tetap seperti sekarang.

### B. Form ringkas

- Pengaturan Tim (jumlah tim + warna jersey) dibuat satu baris yang bisa turun baris. Label kecil, select lebih
  pendek (tinggi sekitar 34 px di desktop, 44 px di layar sentuh).
- Teks bantuan dipersingkat dan diberi huruf kecil. Jarak antar section dirapatkan.
- Baris pot: tinggi sekitar 34 px.

### C. Tombol Acak di Pratinjau

- Section Pratinjau selalu tampil untuk admin event football. Sebelum diacak isinya "Belum diacak" plus tombol **Acak**.
- Kepala Pratinjau: `Acak ke-N` · **Acak / Acak ulang** · **Simpan hasil**.
- Bar Pot Pemain tinggal **Simpan pot**. Bila pot belum disimpan saat Acak ditekan, pot tetap disimpan dulu (perilaku
  sekarang).

### D. Animasi sampai hasil utuh + pratinjau melayang

Alur setelah klik Acak:

1. **Mengocok** (sekitar 1 detik, sambil menunggu API): kartu tim berwarna jersey, nama peserta berkedip cepat
   (animasi sekarang).
2. **Pengundian**: setelah hasil API datang, pemain masuk satu per satu ke tim yang sebenarnya.
   - Urutannya per posisi (GK, DEF, MID, FW), lalu bergiliran antar tim seperti pengundian pot.
   - Nama yang baru masuk diberi efek sorot singkat. Kepala grup posisi di tiap kartu ikut terisi.
   - Selang per pemain = min(180 ms, 5000 ms / jumlah pemain), jadi total pengundian maksimal sekitar 5 detik.
3. **Selesai**: overlay yang sama berubah menjadi **Pratinjau melayang** dengan isi:
   - hasil lengkap per tim (sama dengan kartu pratinjau, dengan pot) dan cadangan;
   - tombol **Simpan hasil** (lewat konfirmasi yang sudah ada), **Acak ulang**, dan **Tutup** (kembali ke halaman,
     dan pratinjau tetap ada di section Pratinjau).

Ketentuan tambahan:

- Tombol **Lewati** selama animasi langsung menampilkan hasil utuh.
- Esc atau klik di luar panel hanya menutup saat animasi sudah selesai.
- Bila `prefers-reduced-motion` aktif: tanpa animasi, langsung ke pratinjau melayang.
- Bila API gagal: overlay ditutup dan galat ditampilkan, seperti sekarang.
- Logika urutan pengundian dibuat sebagai fungsi murni di `drawingTimUx.js` (`urutanPengundian(teams)`), lalu dites.

## Tugas

- [x] T1: `urutanPengundian` dan `selangPengundian` di `drawingTimUx.js`, beserta tes.
- [x] T2: Pot Pemain jadi grid kolom per posisi, ditambah CSS ringkas.
- [x] T3: Pengaturan Tim ringkas; tombol Acak / Acak ulang pindah ke Pratinjau (section selalu tampil).
- [x] T4: Animasi tiga fase + pratinjau melayang (Lewati, Simpan, Acak ulang, Tutup), tetap menghormati reduced-motion.
- [x] T5: Tes statis (`backend/tests/frontend*.test.js`), lint, build, salin `backend/public`, seluruh `npm test`, dan
  tangkapan layar.
- [x] T6: Review.

## Pertanyaan (default bila tidak dijawab)

1. Setelah animasi, hasil tampil sebagai **pratinjau melayang** dengan tombol Simpan / Acak ulang / Tutup: **ya** (default).
2. Lama pengundian maksimal sekitar 5 detik, dengan tombol **Lewati**: **ya** (default).
3. Kolom "Pot master" dihapus, nilainya tampil di opsi `Master (n)`: **ya** (default).
4. Section Pengaturan Tim ikut dibuat ringkas: **ya** (default).

## Hasil review (T6) dan perbaikan

- Galat simpan atau acak ulang dari overlay sebelumnya tertutup overlay. Sekarang galat tampil di dalam overlay
  (`role="alert"`), begitu juga alasan "Simpan hasil" dinonaktifkan (pratinjau basi).
- Pengguna yang mengaktifkan reduced motion sebelumnya tetap melihat nama berganti saat menunggu API. Sekarang panel
  "Mengacak tim..." tampil statis.
- Esc atau klik di luar sebelumnya menutup overlay di bawah modal konfirmasi simpan. Sekarang keduanya diabaikan
  selama modal konfirmasi terbuka.
- Fokus:
  - masuk ke panel saat overlay terbuka, lalu ke "Simpan hasil" saat hasil utuh tampil;
  - Tab dijebak di dalam panel;
  - fokus kembali ke elemen asal saat overlay ditutup.
  Peran `dialog` dipakai di semua tahap, dan ada status sr-only "Hasil acak: n tim, m cadangan".
- Efek masuk pratinjau di halaman diputar setelah overlay ditutup, tidak lagi di belakang overlay. Nomor overlay memakai
  ref yang terus naik.
- Bila hasil sudah tersimpan, pesan kosong Pratinjau menjelaskan bahwa hasil baru menimpa hasil lama setelah "Simpan
  hasil".
- Bar "Simpan pot" di HP hanya menempel bila ada pot yang belum disimpan. CSS `.pot-bar-acak` yang tak terpakai dihapus.
  Tinggi overlay memakai `dvh` dengan cadangan `vh`.

Hasil: `npm test` backend 6589 lulus, lint bersih, build OK. Tampilan diperiksa dengan tangkapan layar headless
(desktop 1280 dan HP 520; tahap kocok, undi, dan selesai) memakai data dummy.
