# Rencana: tolak simpan dari formulir event yang usang

Tanggal: 2026-12-31 · Branch usulan: `fix/cek-formulir-usang` (dari `main`, setelah `fix/form-edit-status` di-merge) · Status: **disetujui 2026-12-31 (P1-P4 sesuai rekomendasi)**

Lanjutan dari `docs/rencana/2026-12-30-perbaikan-event-selesai.md` bagian 8. Nomor baris dibaca 2026-12-31 dan bisa bergeser; patokannya nama fungsi. Temuan berasal dari pembacaan kode, belum dicoba di browser atau database.

## 1. Ringkasan

- Layar mengirim balik `updatedAt` event yang sedang ditampilkannya. Server membandingkannya dengan isi database setelah baris event dikunci. Bila berbeda, server menjawab 409 dan tidak menulis apa pun.
- **Tidak perlu migrasi.** `updatedAt` sudah ada di tabel event dan sudah dikirim ke layar.
- Pendaftaran member, daftar tunggu, pot, status bayar, dan keuangan tidak mengubah `updatedAt` event, jadi tidak memicu penolakan palsu.
- **Celah (a) lebih luas dari formulir.** Ikon "Buka pendaftaran" dan "Tutup pendaftaran" di daftar yang usang juga bisa membuka lagi event Selesai. Karena itu pengecekan berlaku untuk semua pemanggil `PUT /api/events/:id`.
- Saat ditolak, isian tetap di layar. Pengguna menekan "Muat data terbaru" bila siap.
- Ada empat pertanyaan di bagian 7. Yang terpenting P1: menolak aplikasi versi lama yang belum mengirim pembanding.

## 2. Temuan

### 2.1 Kolom pembanding

| Hal | Hasil | Bukti |
| --- | --- | --- |
| Kolom | `updatedAt DateTime @updatedAt` sudah ada; tidak ada kolom versi | `backend/prisma/schema.prisma:78` |
| Presisi | `TIMESTAMP(3)`, yaitu milidetik, sama dengan JSON dan `Date` JavaScript. Nilai tidak terpotong | `backend/prisma/migrations/20260328140800_init/migration.sql:30` |
| Dikirim ke layar | Ya, di daftar dan detail. Query tidak memakai `select`, dan `updatedAt` tidak termasuk kolom yang dibuang | `eventService.js:559`, `:592`; `attendancePrivacy.js:41`, `:123-139` |
| Privasi | Tidak berubah. Member sudah menerima `updatedAt`, dan guard mencatatnya sebagai terlihat-member | `backend/tests/htmGkMinPoin.test.js:589-612` |

### 2.2 Siapa yang mengubah baris event

| Tulisan | Mengubah `updatedAt`? | Akibat bagi formulir yang terbuka |
| --- | --- | --- |
| `updateEvent` (formulir, ikon status, jumlah tim) | Ya (`eventService.js:757`) | Ditolak, memang seharusnya |
| Simpan tim saat status Draft/Dibuka | Ya, status menjadi Ditutup (`randomizerService.js:311-316`) | Ditolak, benar: status sudah berubah |
| Simpan ulang tim saat sudah Ditutup | Tidak | Tetap bisa disimpan |
| Konfirmasi kehadiran pertama kali | Ya (`pointService.js:484-489`) | Ditolak, benar: sejak itu `nilaiPoin` menyesuaikan poin |
| Tandai kehadiran, konfirmasi ulang | Tidak | Tetap bisa disimpan |
| Daftar/batal peserta, daftar tunggu, pot, status bayar, keuangan, pertandingan, MOTM, dokumentasi | Tidak: mengunci baris event, tetapi menulis ke tabel lain | Tidak ada penolakan palsu |

Simpan tanpa perubahan isi juga menaikkan `updatedAt`. Bila dua orang membuka formulir dan yang pertama menyimpan tanpa mengubah apa pun, yang kedua tetap ditolak. Ini jarang dan aman.

**Apakah ada perubahan penting yang lolos?** Tidak untuk celah yang diminta. Formulir hanya menulis kolom di tabel event, jadi setiap nilai yang bisa tertimpa selalu ikut menaikkan `updatedAt`. Untuk perubahan di tabel lain, penjaga yang ada memeriksa data terbaru di dalam transaksi:

- jumlah peserta terhadap kuota, dan jenis event (`eventService.js:710-729`);
- pertandingan dan MOTM (`pertandinganService.js:1066-1084`);
- posting keuangan (`keuanganService.js:583-592`).

Satu celah lama tetap ada: `updateEvent` tidak menolak status Dibuka/Draft saat tim sudah disimpan tetapi belum ada pertandingan atau konfirmasi. Ini juga bisa terjadi dari formulir yang baru dibuka, jadi bukan masalah formulir usang. Dicatat sebagai tindak lanjut.

### 2.3 Pemanggil `PUT /api/events/:id`

Hanya ada tiga tempat di `frontend/src`:

| Pemanggil | Dipakai oleh | Dikirim sekarang | Risiko bila layar usang |
| --- | --- | --- | --- |
| `saveEvent` (`EventManagementPage.jsx:255`) | "Simpan" dan "Simpan & Drawing tim" | Hampir semua kolom; `status` hanya bila diubah | Celah (a) dan (b) |
| `handleSetStatus` (`:1281-1286`) | Buka/Tutup pendaftaran, Tandai selesai, dialog Ubah status | `{ status }` | **Celah (a) juga:** kartu masih tampil Dibuka, orang lain sudah menandai Selesai, lalu EO menekan "Tutup pendaftaran" sehingga status kembali Ditutup |
| `ubahJumlahTimEvent` (`api.js:1042`, dari `EventTeamsPage.jsx:753`) | Halaman Drawing tim | `{ jumlahTim }` | Menimpa jumlah tim yang baru diubah orang lain |

Formulir diisi dari baris daftar event (`:1508`), bukan dari permintaan baru. Pembandingnya harus `updatedAt` dari baris yang sama. Dengan begitu daftar yang sudah lama terbuka juga terdeteksi.

### 2.4 Hal yang mudah terlewat

1. **Batal lalu Edit lagi.** `handleFormCancel` (`:1250`) tidak memuat ulang daftar. Setelah ditolak, Batal lalu Edit akan memakai data usang yang sama dan ditolak lagi.
2. **Penolakan palsu oleh aksi sendiri.** Setelah status diubah, `fetchEvents()` tidak ditunggu (`:1288`). Klik berikutnya yang cepat masih memakai `updatedAt` lama.
3. **`GET /api/events/:id` tidak mengirim `_count`** (`eventService.js:592-610`), padahal formulir memakainya untuk mengunci Jenis (`:151`).
4. **Data terbaru bisa berstatus Selesai.** Formulir tidak boleh dibuka lagi untuk event itu, karena event Selesai hanya bisa dilihat.
5. **Panel kehadiran sudah aman.** `onChanged={fetchEvents}` (`:1722`) memuat ulang daftar setelah konfirmasi.

## 3. Desain

### D1. Server

File: `backend/services/eventService.js`, `backend/server.js`.

- Field body baru: `updatedAtAwal`, berisi `updatedAt` persis seperti yang diterima layar. Field ini tidak pernah ditulis ke database.
- **Perbandingan** ada di `updateEvent`, tepat setelah `lockEvent` dan sebelum pemeriksaan lain. Yang dibandingkan adalah milidetik (`timeOf` yang sudah ada), dengan syarat **sama persis**, bukan "lebih baru".
- Pengecekan sebelum transaksi tidak cukup: dua simpan bersamaan bisa sama-sama lolos. `lockEvent` mengunci baris lalu membacanya lagi (`registrationService.js:301-309`), jadi simpan kedua pasti melihat hasil yang pertama.
- **Kewajiban mengirim** diperiksa di route `PUT /api/events/:id` lewat satu fungsi kecil dari `eventService`. Kosong atau bukan tanggal yang sah berarti ditolak (P1). Letaknya di route karena route itu satu-satunya pemanggil `updateEvent`, sedangkan puluhan tes memanggil service langsung.
- Galat: `new ServiceError(pesan, 409, "EVENT_BERUBAH")`. Bentuk `{ error, code }` sudah didukung (`errors.js:11-23`, `server.js:60-67`).

| Keadaan | Pesan |
| --- | --- |
| Pembanding berbeda | "Event ini sudah diubah sejak halaman dibuka. Perubahan Anda belum disimpan. Muat data terbaru lalu coba lagi." |
| Pembanding tidak ada | "Aplikasi ini versi lama. Muat ulang halaman, atau tutup lalu buka lagi aplikasinya, kemudian coba lagi." |

Pesan ditulis dalam Bahasa Indonesia, seperti di `keuanganService` dan `daftarTungguService`. `translateError` meneruskan pesan yang tidak dikenalnya apa adanya (`api.js:843-858`), jadi aplikasi versi lama pun menampilkannya dengan benar.

### D2. Formulir Edit

File: `frontend/src/EventManagementPage.jsx`, `frontend/src/aksiEvent.js`.

- `saveEvent` mengirim `updatedAtAwal: editingEvent.updatedAt` hanya saat edit. "Simpan" dan "Simpan & Drawing tim" ikut tertutup karena memakai fungsi yang sama. Bila ditolak, halaman tidak pindah ke Drawing.
- Bila galat berkode `EVENT_BERUBAH`, isian tetap utuh. Pesan tampil dengan `role="alert"` beserta tombol **"Muat data terbaru"**.
- Tombol itu meminta konfirmasi: "Isian di formulir akan diganti dengan data terbaru. Lanjutkan?" Lalu mengambil `GET /api/events/:id`:

| Hasil | Yang terjadi |
| --- | --- |
| Berhasil, belum Selesai | Formulir diisi ulang dengan data dan pembanding terbaru. `_count` dihitung dari `participants` dan `assignments`. Komponen dipasang ulang lewat `key` agar semua kunci dan konfirmasi poin ikut terbaru |
| Berhasil, sudah Selesai | Kembali ke daftar: "Event sudah Selesai; perubahan tidak disimpan." Daftar dimuat ulang |
| 404 | Kembali ke daftar: event sudah tidak ada |
| Gagal jaringan | Isian dan tombol tetap ada, pesan galat tampil |

- `handleFormCancel` memuat ulang daftar.
- Fungsi murni baru di `aksiEvent.js` agar bisa dites: `galatEventBerubah(err)` dan `eventUntukFormulir(data)`.

Konfirmasi poin ikut benar. Formulir usang ditolak, sedangkan formulir terbaru tahu bahwa kehadiran sudah dikonfirmasi sehingga menampilkan konfirmasi penyesuaian poin.

### D3. Ikon status dan jumlah tim

File: `frontend/src/EventManagementPage.jsx`, `frontend/src/api.js`, `frontend/src/EventTeamsPage.jsx`.

- `handleSetStatus` mengirim `{ status, updatedAtAwal: event.updatedAt }`.
- Setelah berhasil, baris di daftar langsung digabung dengan event dari respons PUT, lalu daftar dimuat ulang. `_count` lama dipertahankan. Simpan dari formulir memakai penggabungan yang sama.
- Bila `EVENT_BERUBAH`, daftar dimuat ulang otomatis. Pesannya: "Event sudah diubah orang lain. Daftar sudah dimuat ulang; periksa lalu coba lagi."
- `ubahJumlahTimEvent(eventId, jumlahTim, updatedAtAwal)` memakai `event.updatedAt` di halaman itu. Bila muat ulang setelah simpan gagal, pakai event dari respons PUT, bukan data lama (`EventTeamsPage.jsx:758-760`).
- Bila ditolak di halaman Drawing, event dimuat ulang dan pesan ditampilkan. Angka yang diketik tidak dihapus.

### D4. Alternatif yang tidak dipilih

| Alternatif | Alasan |
| --- | --- |
| Kolom versi angka | Butuh migrasi dan harus dinaikkan di setiap tulisan. Manfaatnya sama dengan `updatedAt` |
| Mengirim hanya kolom yang diubah | Mengurangi tertimpa, tetapi tidak menutup (a) dan tidak memberi tahu pengguna |
| Menggabungkan isian dengan data terbaru otomatis | Lebih nyaman, tetapi lebih rumit dan pilihan status lama bisa terbawa (P2) |
| Hanya menolak perubahan status event Selesai dari EO | Menutup (a), tidak menutup (b) (P3) |

## 4. Tugas

Semua dalam satu branch dan satu PR. T1 tidak boleh di-merge sendiri: tanpa T2 dan T3, semua simpan event ditolak.

| No | Agen | Tujuan | File | Cara mengetes |
| --- | --- | --- | --- | --- |
| T1 | api-dev | D1 dan tes service/route | `backend/services/eventService.js`, `backend/server.js`; tes baru `backend/tests/eventFormulirUsang.test.js`; sesuaikan `backend/tests/accessControl.test.js` (`:1856`, `:2103`, `:2272`) | `npm test` di `backend/` |
| T2 | web-dev | D2, formulir Edit | `frontend/src/EventManagementPage.jsx`, `frontend/src/aksiEvent.js` | Lint; dua tab dengan data dummy di database dev |
| T3 | web-dev | D3, ikon status dan jumlah tim | `frontend/src/EventManagementPage.jsx`, `frontend/src/api.js`, `frontend/src/EventTeamsPage.jsx` | Lint; dua tab; dua ubah status berturut-turut dengan cepat |
| T4 | web-dev | Panduan: arti pesan dan tombol "Muat data terbaru" | `docs/panduan/panduan-admin.html`, `docs/panduan/panduan-eo.html`; footer kelima panduan bertanggal sama | `panduanStatis.test.js` |
| T5 | penguji | Tes frontend, build disalin, uji penuh | `backend/tests/frontendKartuEvent.test.js`; `backend/public/` | `npm run lint`, `npm run build`, salin `dist`, lalu `npm test` |
| T6 | reviewer | Letak pengecekan, semua pemanggil, privasi, satu bundle | - | Tinjau diff |

**Tes T1**

- Pembanding sama: tersimpan. String ISO dan `Date` dengan milidetik sama dianggap sama.
- Beda 1 milidetik, lebih lama maupun lebih baru: 409 `EVENT_BERUBAH`, tanpa `event.update` dan tanpa baris poin.
- Celah (a): event Selesai, pembanding saat masih Ditutup, `status` `closed`, `open`, atau `draft`: 409.
- Celah (b): `nilaiPoin` usang pada event yang sudah dikonfirmasi: 409, ledger tidak berubah. Sama untuk `judul`, `notes`, dan `htm`.
- Perbandingan memakai baris hasil `lockEvent`: event yang berubah tepat sebelum kunci didapat tetap menghasilkan 409.
- Pembanding kosong, `null`, atau bukan tanggal lewat route: 409 dengan pesan versi lama.
- `updatedAtAwal` tidak pernah masuk ke data yang ditulis.
- Setelah peserta mendaftar, `updatedAt` event tetap dan simpan formulir berhasil.
- Simpan tim dari Dibuka dan konfirmasi kehadiran pertama membuat pembanding lama ditolak. Fake Prisma harus menaikkan `updatedAt` pada `event.update`.
- Role tanpa `kelolaEvent` tetap 403.

**Tes T5**

- Ketiga pemanggil mengirim `updatedAtAwal`; buat event baru tidak mengirimnya. Pola lama `body: { status }` (`frontendKartuEvent.test.js:753`) disesuaikan, bukan dilonggarkan.
- `galatEventBerubah`: benar hanya untuk 409 dengan kode itu; 409 lain dan galat jaringan tidak.
- `eventUntukFormulir`: `_count` benar, termasuk saat daftar kosong atau tidak ada.
- Penolakan tidak menghapus isian. Data terbaru yang Selesai tidak membuka formulir. Batal memuat ulang daftar.

**Uji manual (dua tab, data dummy)**

1. Tab A membuka Edit, tab B menandai Selesai, lalu tab A memilih Dibuka dan menyimpan: ditolak.
2. Tab A membuka Edit, tab B mengubah nilai poin, lalu tab A menyimpan: ditolak dan poin tidak berubah.
3. Tab A membuka Edit, seorang member mendaftar, lalu tab A menyimpan: berhasil.
4. Tab A menampilkan daftar dengan event Dibuka, tab B menutup lalu menandai Selesai, lalu tab A menekan "Tutup pendaftaran": ditolak.

## 5. Risiko dan urutan deploy

- **Skema dan data:** tidak ada migrasi dan tidak ada data lama yang diubah.
- **Keamanan:** tidak ada route, kapabilitas, atau kolom baru yang dikirim ke pengguna. Pembanding bukan pengganti hak akses.
- **Aplikasi versi lama:** tab atau PWA yang masih terbuka saat deploy tidak bisa menyimpan event sampai dimuat ulang. Muat ulang cukup, karena halaman selalu diambil dari jaringan dulu. Isian yang belum tersimpan di tab itu perlu disalin atau diketik ulang.
- **Penolakan setelah koneksi putus:** bila simpan berhasil tetapi jawabannya tidak sampai, simpan ulang akan ditolak. Tidak ada data rusak; "Muat data terbaru" menampilkan hasil yang sudah tersimpan.
- **Bentrok:** `EventManagementPage.jsx` dan `backend/public/` sering berubah. Bila bundle konflik, build ulang; jangan gabung baris per baris.
- **Urutan:** merge `fix/form-edit-status`, lalu PR ini. Backend dan bundle frontend harus naik dalam deploy yang sama. Pilih waktu saat EO tidak sedang mengelola event.
- **Rollback:** aman. Server lama mengabaikan `updatedAtAwal`.

## 6. Di luar cakupan

- Status Dibuka/Draft saat tim sudah disimpan (bagian 2.2).
- Hapus event dari daftar usang; penjaga hapus yang ada tetap berlaku.
- Formulir lain (pemain, merchandise, keuangan).
- Setelah selesai, usulkan catatan `updatedAtAwal` untuk CLAUDE.md kepada pemilik.

## 7. Pertanyaan untuk pemilik

1. **P1. Tolak permintaan dari aplikasi versi lama yang belum mengirim pembanding?** Rekomendasi: **ya**. Bila diterima, tab lama tetap bisa membuka event Selesai dan menimpa poin. Akibatnya, pengguna yang aplikasinya masih terbuka saat deploy harus memuat ulang sekali.
2. **P2. Bolehkah "Muat data terbaru" mengganti seluruh isian setelah konfirmasi?** Rekomendasi: **ya**. Isian tetap terlihat sampai tombol ditekan, jadi bisa disalin dulu. Bila tidak: isian yang diubah pengguna dipertahankan dan sisanya diperbarui, dengan tambahan logika dan tes.
3. **P3. Perlukah server juga menolak perubahan status event Selesai dari yang bukan Admin?** Sebelumnya Anda memilih "Screen only for now".
   - Setelah rencana ini, tidak ada lagi jalan lewat layar bagi EO untuk membuka event Selesai. Yang tersisa hanya EO yang sengaja memanggil API langsung dengan data terbaru.
   - Rekomendasi: **belum perlu**, pertahankan pilihan sebelumnya. Bila aturan itu harus mengikat dan bukan sekadar mencegah salah klik, tambahkan pemeriksaan `ubahStatusEventTerkunci` di `updateEvent` (403) sebagai tugas kecil terpisah.
4. **P4. Setuju pengecekan juga berlaku untuk ikon status dan jumlah tim, bukan hanya formulir Edit?** Rekomendasi: **ya**, karena ikon di daftar usang punya celah (a) yang sama.

## 8. Hasil

- Selesai 2026-12-31: T1-T6 dan temuan reviewer. Suite backend 9021 tes lulus, lint bersih, build sama dengan
  `backend/public/`. Belum dicoba di browser atau database sungguhan.
- Tambahan dari review: tombol status nonaktif selama daftar dimuat (`loading || memuatDaftar`); pesan jumlah tim menyebut
  nilai tersimpan dan isian; Batal nonaktif selama menyimpan; pesan memakai "sejak halaman dibuka", bukan "orang lain".
- Batas yang diketahui: setelah simpan tim, bila muat ulang event gagal, simpan jumlah tim berikutnya bisa ditolak sekali.
- Belum dikerjakan: catatan `updatedAtAwal` di CLAUDE.md.
