# Rencana: Halaman Kelola Peserta (bukan modal), form ringkas, ganti posisi, urut per posisi

Tanggal: 2026-12-25
Status: **disetujui** (2026-12-25, semua default)

## Permintaan

Pada Kelola Peserta (sekarang modal di `/events`):

1. Jangan jadi floating page (modal).
2. Form dibuat lebih ringkas (compact).
3. Tambah fitur ganti posisi peserta.
4. Urutkan daftar peserta berdasarkan posisi.

## Temuan

- Modal ada di `frontend/src/EventManagementPage.jsx` (sekitar baris 1791 sampai 2005), dipakai admin ("Kelola Peserta")
  dan member ("Peserta").
- Backend ganti posisi **sudah ada**: `PUT /api/events/:eventId/participants/:participantId` `{ posisiUntukEvent }`
  (admin, sudah ada di `ROUTES`), lewat `registrationService.adminUpdateParticipant`. Isinya: kuota posisi tujuan dicek,
  peserta yang sudah bayar ditolak saat rekap keuangan diposting, dan orang di daftar tunggu naik otomatis bila slot
  posisi lama terbuka. Frontend belum memakainya.
- Celah: `adminUpdateParticipant` belum punya tes service sendiri, dan **tidak menolak bila tim sudah disimpan**. Akibatnya
  posisi peserta bisa berbeda dengan posisi di hasil drawing.

## Rancangan

### A. Halaman sendiri `/events/:id/peserta` (frontend)

- Route baru di `App.jsx`, pola sama dengan `/events/:id/tim`. Tombol "Peserta" / "Kelola Peserta" di kartu event
  membuka halaman ini, bukan modal. Ada tautan "Kembali ke daftar event" (filter di URL `/events` tetap).
- Komponen baru `frontend/src/KelolaPesertaPage.jsx`. Isi modal dipindah ke sini, termasuk daftar tunggu, pembayaran, dan
  peringatan minimum poin. State dan fungsi peserta di `EventManagementPage.jsx` dihapus dari sana.
- Member tetap bisa melihat daftar peserta (tanpa kolom admin), dengan hak akses yang sama seperti sekarang.

### B. Tampilan ringkas

- **Tambah peserta:** cari pemain, posisi, dan tombol dalam satu baris tanpa kotak fieldset besar. Teks bantuan dibuat
  kecil, dan hanya muncul bila relevan (penuh, sudah antre, min. poin).
- **Ringkasan:** chip kuota dan angka HTM / sudah bayar / terkumpul / belum terkumpul dalam satu baris yang bisa turun baris.
- **Baris peserta** (desktop seperti tabel, HP bertumpuk):
  `Nama · badge | Posisi [dropdown] | Pot | HTM | [x] Bayar | Catatan (input 1 baris) | Hapus`
  - Catatan memakai input satu baris. Tombol simpan hanya muncul bila isinya berubah, atau catatan disimpan saat Enter /
    keluar dari kolom.
  - Tinggi baris sekitar 44 px, bukan sekitar 110 px seperti sekarang.
- Daftar tunggu memakai gaya baris ringkas yang sama.

### C. Ganti posisi

- Admin, event football: kolom posisi di tiap baris berupa dropdown GK/DEF/MID/FW. Tiap opsi memberi info sisa kuota
  (misalnya "MID (penuh)"), dan posisi yang penuh dinonaktifkan.
- Bila peserta sudah bayar dan HTM posisi baru berbeda, admin diminta konfirmasi: "HTM berubah dari Rp X ke Rp Y.
  Lanjut?".
- Panggil `PUT /api/events/:id/participants/:pid` lewat fungsi baru `ubahPosisiPeserta` di `api.js`, lalu muat ulang
  peserta, kuota, dan daftar tunggu (daftar tunggu bisa naik otomatis).
- **Backend (kecil):** `adminUpdateParticipant` menolak 409 bila tim event sudah disimpan, dengan pesan "Tim sudah
  disimpan. Ganti posisi tidak bisa dilakukan setelah drawing; acak ulang di halaman Drawing tim." Di UI, dropdown
  dinonaktifkan dengan keterangan yang sama.
- Tes service baru untuk `adminUpdateParticipant`: sukses, kuota penuh 409, posisi tidak valid 400, non-football 400,
  tim tersimpan 409, peserta event lain 404, dan daftar tunggu naik setelah pindah posisi.

### D. Urut per posisi

- Fungsi murni `urutkanPeserta(list, football)` di `frontend/src/pesertaEvent.js`: urutan GK, DEF, MID, FW, lalu posisi
  kosong. Di dalam posisi yang sama, urut nama (`localeCompare` id). Event non-football diurut berdasarkan nama.
- Ada sub-judul kecil per posisi beserta jumlahnya ("DEF (9)").
- Tes di `backend/tests/frontendKelolaPeserta.test.js` mencakup fungsi urut dan cek statis: route ada, modal tidak
  dipakai lagi, dan `api.js` dipakai.

## Tugas

- [x] T1 (api-dev): guard tim tersimpan di `adminUpdateParticipant` + tes service.
- [x] T2 (web-dev): `pesertaEvent.js` (urut, kelompok) + `ubahPosisiPeserta` di `api.js`.
- [x] T3 (web-dev): `KelolaPesertaPage.jsx` + route; hapus modal dari `EventManagementPage.jsx`.
- [x] T4 (web-dev): tata letak ringkas (CSS, token warna) + dropdown ganti posisi.
- [x] T5 (penguji): tes frontend + seluruh `npm test`, lint, build, salin `backend/public`.
- [x] T6 (reviewer): review diff.

## Pertanyaan (default bila tidak dijawab)

1. Ganti posisi setelah tim disimpan: **ditolak** (default), atau diizinkan dengan posisi di tim ikut tidak berubah?
2. Member juga melihat halaman `/events/:id/peserta` (tanpa kolom admin): **ya** (default).
3. Ganti posisi peserta yang sudah bayar padahal HTM-nya berbeda: **boleh, dengan konfirmasi** (default).
4. Sub-judul per posisi di daftar peserta: **ya** (default).

## Hasil review (T6) dan perbaikan

Perbaikan dari temuan review:

- Galat saat memuat peserta/kuota sebelumnya tampil sebagai "Belum ada peserta". Sekarang event baru dipasang setelah
  semua data berhasil dimuat, dan galat ditampilkan sebagai galat.
- Catatan lama yang berisi baris baru (dari textarea) bisa menempel saat diedit di input satu baris. Sekarang catatan
  ditampilkan dengan pemisah " / " (`catatanUntukInput`) dan hanya disimpan bila diubah.
- Tata letak tabel sekarang mengikuti lebar konten (container query `@container (max-width: 820px)`), bukan lebar layar,
  sehingga tidak terpotong saat sidebar terbuka. Tabel juga diberi `overflow-x: auto`.
- Ganti posisi tidak lagi menyimpan di `onChange`, karena panah keyboard pada select langsung memicu `onChange`. Admin
  memilih posisi dulu, lalu menekan tombol "Pindah".
- Tes tambahan: peserta yang sudah bayar saat tim tersimpan ditolak 409 sebelum cek keuangan, dan daftar tunggu tidak naik.
  Tes `catatanUntukInput` dan cek statis untuk perilaku di atas.
- Peran sel ARIA, penjaga race untuk respons poin, label "Terkumpul (perkiraan)" / "Belum terkumpul", dan penggantian nama
  `muatUlangModal` -> `muatUlang`.

Belum diubah (keputusan bisnis, perlu ditanyakan ke user): ganti posisi setelah kehadiran dikonfirmasi masih diizinkan
bila tim belum disimpan.

Hasil: `npm test` backend 6578 lulus, lint frontend bersih, build OK. Tampilan diperiksa dengan tangkapan layar headless
(desktop 1280, sidebar + 900, HP 520) memakai data dummy.
