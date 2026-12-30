# Rencana: perbaikan lima masalah event Selesai

Tanggal: 2026-12-30 · Branch usulan: `fix/event-selesai` (dari `main`) · Status: **disetujui 2026-12-30 (P1 ya, P2 ya, P3 ya)**

Lanjutan dari `docs/rencana/2026-12-29-kartu-event-tutup-keuangan.md`. Dimulai setelah T1-T4 `docs/rencana/2026-12-30-animasi-tombol-ikon.md` selesai. Nomor baris dibaca 2026-12-30 dan bisa bergeser; patokannya nama fungsi.

## 1. Ringkasan

- Kelima masalah **benar** menurut pembacaan kode (belum dicoba di browser). Nomor 2, 3, dan 5 perlu diluruskan sedikit, lihat bagian 2.
- Semua perbaikan ada di `frontend/`. Server, skema, route, dan kapabilitas tidak berubah.
- Aturan lama tetap: event Selesai hanya lihat, pembatasan di layar saja, hanya admin (`ubahStatusEventTerkunci`) yang mengubah status event Selesai, event Ditutup bekerja penuh.
- Ada tiga keputusan pemilik di bagian 7. Yang terpenting P1, karena menambah satu pengecualian pada aturan "hanya lihat".

## 2. Hasil verifikasi

| No | Hasil | Bukti |
| --- | --- | --- |
| 1 | Benar | `BerandaPage.jsx:169-181` `muatPerluTindakan` mengambil `closed` dan `completed`. Tautan di `:451` menuju `/events?status=completed&q=...`. Kartu Selesai hanya punya Detail, Keuangan, Ubah status (`EventManagementPage.jsx:1483-1488`), dan `AttendancePanel` tidak dirender (`:1706`). |
| 2 | Benar, dengan catatan | Voting tetap `dibuka` untuk `completed` selama tim ada, tanggal lewat, dan MOTM kosong (`motmVotingService.js:123-127`; `cekSudahMain`, `pertandinganService.js:687`). Ikon Pertandingan hanya di cabang belum Selesai (`EventManagementPage.jsx:1531`); tautan Detail dijaga `!eventSelesai` (`EventDetailPage.jsx:889`). Detail merender `MotmVoting` tanpa `kelola` (`RingkasanPertandingan.jsx:185`), jadi tanpa tombol "Tutup voting". |
| 3 | Benar, lebih luas | `bukaDialogUbahStatus` (`EventManagementPage.jsx:1284-1294`) memilih opsi aktif pertama. `pilihanUbahStatus` (`aksiEvent.js:63-77`) mengurutkan Draft lebih dulu. |
| 4 | Benar | `TimEvent` (`EventDetailPage.jsx:356-399`, tautan `:390`) hanya melihat `kelolaEvent`; pemanggilnya (`:925`) mengirim `bisaKelolaEvent` tanpa melihat status. |
| 5 | Benar, lebih luas | Opsi Selesai selalu ada di formulir (`EventManagementPage.jsx:448-458`). `handleSave` (`:285`) dan `handleSaveAndRandomize` (`:262`) hanya meminta konfirmasi soal poin. |

Catatan:

- **No. 2:** masih ada jalan tidak langsung. Admin bisa mengembalikan status ke Ditutup (ditolak selama posting keuangan aktif). Alamat halaman Pertandingan juga masih bisa dibuka langsung atau lewat tautan "Pertandingan" di Profil Saya bagi yang masuk tim (`ProfilePage.jsx:582-586`). Sementara itu member masih bisa memberi suara di Detail.
- **No. 3:** terkena juga semua event non-football yang kehadirannya belum dikonfirmasi, karena tidak pernah punya tim. `confirm()` tetap muncul, jadi salah simpan masih bisa dicegah.
- **No. 5:** berlaku juga untuk admin dan saat membuat event baru. Formulir bisa memilih Selesai dari Draft/Dibuka dan sebelum tanggal event, padahal ikon "Tandai selesai" mensyaratkan Ditutup dan tanggal lewat (`bolehTandaiSelesai`).

## 3. Perbaikan

### M1. Beranda "Perlu tindakan" hanya memuat event Ditutup

File: `frontend/src/BerandaPage.jsx`.

- `muatPerluTindakan` hanya meminta `status: "closed"` (satu request). Filter peserta, filter konfirmasi, urutan, dan `terpotong` tetap.
- Teks kosong menjadi: "Tidak ada event Ditutup yang kehadirannya belum dikonfirmasi." Sesuaikan juga komentar fungsi.

| Peran | Sebelum | Sesudah |
| --- | --- | --- |
| Admin, EO | Event Selesai muncul dengan tautan buntu | Hanya event Ditutup; tautan selalu membuka kartu yang punya ikon Kehadiran |
| Keuangan, Pengurus, member | Kartu tidak tampil | Tetap |

Akibatnya, event Selesai yang poinnya belum diberikan tidak lagi diingatkan (P2).

### M2. "Tutup voting" di Detail event Selesai

File: `frontend/src/EventDetailPage.jsx`, `frontend/src/RingkasanPertandingan.jsx`. Bergantung P1.

- `RingkasanPertandingan` menerima `kelolaVoting` (default `false`) dan `onDitutup`, lalu meneruskannya ke `MotmVoting` yang sudah ada.
- `EventDetailPage` mengirim `kelolaVoting = bisaKelolaEvent && eventSelesai && !matches.data.motm` dan `onDitutup={load}`.
- Syarat `!motm` perlu karena setelah voting ditutup `MotmVoting` menulis "Hapus MOTM di atas", sedangkan Detail tidak punya tombol itu.
- Petunjuk event Selesai di Detail ditambah: voting MOTM yang masih terbuka bisa ditutup di bagian MOTM.
- "Tetapkan manual", "Hapus MOTM", skor, dan jadwal tidak dibuka. Bila belum ada suara sah, tombol nonaktif dan Admin perlu mengembalikan status ke Ditutup.

| Peran | Sebelum | Sesudah |
| --- | --- | --- |
| Admin, EO | Detail Selesai: hanya status voting dan suara sendiri | Bila MOTM kosong: perolehan suara, daftar pemilih, "Tutup voting" (termasuk pilihan saat seri) |
| Keuangan, Pengurus, member | Status voting dan suara sendiri | Tetap |

Tidak ada kebocoran data baru: server hanya mengirim perolehan suara untuk `lihatDataPesertaInternal` (admin, EO).

### M3. Pilihan awal dialog "Ubah status"

File: `frontend/src/aksiEvent.js`, `frontend/src/EventManagementPage.jsx`.

- Fungsi murni baru `statusAwalUbahStatus(event)`: event `completed` menghasilkan `closed`; status lain memakai aturan sekarang (opsi aktif pertama, lalu status saat ini).
- `bukaDialogUbahStatus` memakai fungsi itu. Daftar pilihan dan `pilihanUbahStatus` tidak berubah.

| Peran | Sebelum | Sesudah |
| --- | --- | --- |
| Admin | Selesai tanpa tim dan konfirmasi: awal Draft | Awal selalu Ditutup; Draft/Dibuka tetap bisa dipilih |
| Peran lain | Tidak punya dialog | Tetap |

### M4. Tautan "drawing tim" di Detail event Selesai

File: `frontend/src/EventDetailPage.jsx`.

- Pemanggilan `TimEvent` mengirim `kelolaEvent={bisaKelolaEvent && !eventSelesai}`. Isi komponen tidak berubah.

| Peran | Sebelum | Sesudah |
| --- | --- | --- |
| Admin, EO | "Tim belum disimpan. Lakukan drawing tim ..." | "Tim belum diumumkan.", sama dengan peran lain |
| Admin, EO pada event belum Selesai | Tautan tampil | Tetap |

### M5. Selesai tidak bisa dipilih di formulir event

File: `frontend/src/EventManagementPage.jsx` (`EventFormPage`). Bergantung P3.

- `<select id="ev-status">` tidak lagi menampilkan `completed`, untuk buat dan edit. Konstanta `STATUS_OPTIONS` tetap empat nilai karena dipakai filter dan dikunci tes.
- Catatan di bawah formulir: "Untuk menyelesaikan event, pakai ikon Tandai selesai di kartu event."
- Catatan `statusLocked` "Status hanya Ditutup atau Selesai." menjadi "Status tetap Ditutup."

| Peran | Sebelum | Sesudah |
| --- | --- | --- |
| EO | Bisa Selesai lewat formulir tanpa peringatan, lalu tidak bisa membukanya lagi | Hanya lewat "Tandai selesai" dengan peringatan |
| Admin | Sama seperti EO | "Tandai selesai", atau "Ubah status" dengan konfirmasi |
| Peran lain | Tidak punya formulir | Tetap |

## 4. Panduan yang ikut berubah

File panduan sedang diubah di branch `docs/panduan-kartu-event` (belum di-commit). Kerjakan bagian ini setelah PR itu di-merge.

| File, bagian | Perubahan |
| --- | --- |
| `panduan-admin.html:244`, `#peran` | "event lewat yang kehadirannya belum dikonfirmasi" menjadi "event Ditutup yang sudah lewat dan kehadirannya belum dikonfirmasi" (M1) |
| `panduan-admin.html:702`, `#kehadiran` | Tambah: event yang telanjur Selesai tidak muncul di "Perlu tindakan" (M1) |
| `panduan-eo.html:247`, `#mulai` | Sebut "event Ditutup"; kalimat "Bila event itu sudah Selesai ..." menjadi "Event yang telanjur Selesai tidak muncul di sini; minta Admin mengembalikan status ke Ditutup dulu." (M1) |
| `panduan-admin.html:659`, `#pertandingan` | "Sebaiknya tutup voting sebelum Tandai selesai. Bila terlewat, Admin atau EO bisa menekan "Tutup voting" di bagian MOTM pada Detail event. Menetapkan MOTM manual tetap perlu status Ditutup." (M2) |
| `panduan-eo.html:495`, `#motm` | Isi sama dengan baris di atas, menggantikan "EO tidak bisa menutup voting ..." (M2) |
| `panduan-eo.html:331`, `#kartu-event` | Tambah pengecualian: voting yang masih terbuka bisa ditutup di Detail (M2) |
| `panduan-admin.html:495`, `panduan-eo.html:335` | Tambah "Tutup voting" (bila MOTM belum ada) di samping "Kelola dokumentasi" (M2) |
| `panduan-eo.html:638`, FAQ | Tambah voting MOTM sebagai hal yang masih bisa dilakukan (M2) |
| `panduan-admin.html:487`, `#kartu-event` | "Untuk koreksi event Selesai, pakai "Ditutup" (sudah terpilih)." (M3) |
| `panduan-admin.html:463`, `panduan-eo.html:322` | Tambah: "Status Selesai tidak ada di formulir Edit." (M5) |

M4 tidak mengubah panduan. Footer kelima panduan harus bertanggal sama (dikunci `panduanStatis.test.js`).

## 5. Tugas

| No | Agen | Tujuan | File | Cara mengetes |
| --- | --- | --- | --- | --- |
| T1 | web-dev | M1 | `BerandaPage.jsx` | Lint; Beranda admin dan EO dengan event Ditutup dan Selesai yang belum dikonfirmasi |
| T2 | web-dev | M3 dan M5 | `aksiEvent.js`, `EventManagementPage.jsx` | Lint; buka dialog pada event non-football Selesai; buka formulir buat dan edit |
| T3 | web-dev | M2 dan M4 | `EventDetailPage.jsx`, `RingkasanPertandingan.jsx` | Lint; Detail Selesai dengan dan tanpa MOTM, dengan dan tanpa tim, sebagai admin, EO, member |
| T4 | web-dev | Panduan bagian 4 | `docs/panduan/panduan-admin.html`, `panduan-eo.html`; footer kelima file | `panduanStatis.test.js` |
| T5 | penguji | Tes di bawah, build disalin, uji penuh | `backend/tests/frontendKartuEvent.test.js`, `frontendRoleStaf.test.js`, `frontendDetailEventLipat.test.js`; `backend/public/` | `npm run lint`, `npm run build`, salin `dist`, lalu `npm test` di `backend/` |
| T6 | reviewer | Aturan hanya-lihat, kapabilitas, satu bundle, isi panduan | - | Tinjau diff |

T1 sampai T3 berurutan dalam satu branch. Tanpa tugas api-dev.

Tes T5:

- **M1:** `muatPerluTindakan` meminta `closed` dan tidak meminta `completed`.
- **M2:** `kelolaVoting` butuh `bisaKelolaEvent`, `eventSelesai`, dan MOTM kosong; default-nya `false`; "Tetapkan MOTM" dan "Hapus MOTM" tidak ada di Detail.
- **M3:** `completed` tanpa tim, dengan tim, dan sudah dikonfirmasi semuanya `closed`; `draft`/`open`/`closed` sama seperti sekarang; event `null` tidak melempar.
- **M4:** prop `kelolaEvent` untuk `TimEvent` memuat `!eventSelesai`.
- **M5:** opsi formulir tanpa `completed`; filter daftar event tetap empat status; `STATUS_OPTIONS` tetap sama dengan `LABEL_STATUS_EVENT`.
- Tes tiga cabang kartu yang ada tetap lulus tanpa dilonggarkan.

Setelah selesai, usulkan ke pemilik pembaruan CLAUDE.md: aturan kartu Selesai, pengecualian Tutup voting, dan formulir tanpa Selesai.

## 6. Risiko

- **Skema, data, keamanan:** tidak ada migrasi atau akses baru.
- **Pengingat hilang (M1):** sebelum deploy, Admin mencatat event Selesai yang sekarang tampil di "Perlu tindakan" dan membereskannya bila poin memang harus diberikan.
- **Pembatasan hanya di layar:** API masih menerima `completed` dari EO. Formulir juga selalu mengirim `status`; bila EO menyimpan formulir lama setelah orang lain menandai Selesai, status bisa kembali ke Ditutup. Ini celah lama dan tidak ditutup di PR ini.
- **Halaman Pertandingan:** tetap bisa mengubah data event Selesai bila dibuka lewat alamat langsung atau Profil Saya. Di luar lima masalah ini; catat sebagai tindak lanjut.
- **Bentrok:** `EventManagementPage.jsx` dan `backend/public/` mungkin juga disentuh pekerjaan animasi, termasuk PR 2-nya (spinner). Mulai dari `main` terbaru. Bila bundle konflik, build ulang, jangan gabung baris per baris.
- **Deploy:** hanya bundle frontend; pengguna PWA mendapat banner "Versi baru tersedia".

## 7. Pertanyaan untuk pemilik

1. **P1. Bolehkah Admin dan EO menutup voting MOTM dari Detail event Selesai?** Ini pengecualian kedua dari "hanya lihat", setelah dokumentasi. Rekomendasi: **ya**, karena member masih bisa memberi suara dan tanpa ini MOTM bisa menggantung. Bila tidak: M2 menjadi petunjuk saja di Detail ("minta Admin mengembalikan status ke Ditutup"), dan kalimat panduan M2 tidak berubah.
2. **P2. Bolehkah event Selesai yang kehadirannya belum dikonfirmasi hilang dari "Perlu tindakan"?** Rekomendasi: **ya**, karena "Tandai selesai" sudah memberi peringatan. Bila tidak: event itu tetap tampil hanya untuk pemegang `ubahStatusEventTerkunci`, dengan tautan "Ubah status".
3. **P3. Bolehkah pilihan Selesai dihapus dari formulir, untuk EO dan Admin?** Rekomendasi: **ya**, sehingga EO hanya punya satu jalan yang selalu memberi peringatan. Akibatnya EO tidak bisa lagi menyelesaikan event sebelum tanggalnya. Bila tidak: pilihan tetap ada, dan kedua tombol simpan meminta konfirmasi `teksKonfirmasiSelesai`.

## 8. Hasil

- Selesai 2026-12-30: M1-M5, panduan, dan temuan reviewer. Suite backend 8897 tes lulus, lint bersih, build sama dengan
  `backend/public/`. Belum dicoba di browser.
- Tambahan dari review: `kelolaVoting` juga butuh `matches.data.bolehDicatat`; `tutup` yang gagal di `MotmVoting` mengambil
  ulang data tanpa menghapus galat; `onDitutup` di Detail memakai `muatUlangPertandingan`; teks kosong Beranda menyebut
  "sudah lewat".
- Susulan 2026-12-31 (disetujui pemilik): formulir Edit mengirim `status` hanya bila diubah dari status saat formulir dibuka
  (`statusUntukDisimpan` di `aksiEvent.js`), jadi formulir lama tidak lagi mengembalikan event Selesai ke Ditutup.
- Masih tersisa: bila EO memang mengganti pilihan Status di formulir lama, status itu tetap dikirim. Server menerima
  Selesai ke Ditutup kecuali keuangan sudah diposting. Menutupnya butuh pemeriksaan di server.
- Belum dikerjakan: pembaruan CLAUDE.md (pengecualian Tutup voting, formulir tanpa Selesai).
- Catatan review 2026-12-31: dari formulir lama EO juga masih bisa memilih Draft/Dibuka, dan kolom lain (termasuk
  `nilaiPoin`) masih menimpa nilai terbaru. Karena `status` tidak lagi ikut terkirim, simpan seperti itu pada event yang
  sudah diposting tidak lagi tertolak 409. Perbaikan tuntas di server (mis. membandingkan `updatedAt`), tugas terpisah.
