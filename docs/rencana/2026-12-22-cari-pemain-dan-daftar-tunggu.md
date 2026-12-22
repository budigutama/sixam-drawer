# Rencana: cari pemain di Kelola Peserta dan daftar tunggu (waiting list) event

Tanggal: 2026-12-22. Status: **disetujui** (2026-12-22, default P1-P4).

## Kebutuhan

1. Di Kelola Peserta, pada bagian Tambah Peserta, isian "Pilih pemain":
   - bisa dicari;
   - hanya menampilkan pemain yang belum menjadi peserta event itu.
2. Bila slot sudah penuh, ada opsi masuk **daftar tunggu**. Bila ada peserta yang batal, orang pertama di daftar tunggu naik menjadi peserta.

## Bagian A: cari pemain (frontend saja)

- Kotak pilih pemain diganti **kotak cari dengan daftar hasil** (combobox yang bisa diketik):
  - cocok dengan sebagian nama, tanpa membedakan huruf besar/kecil;
  - bisa dipilih dengan keyboard (panah atas/bawah, Enter, Esc);
  - di HP berupa daftar yang bisa diketuk.
- Tidak tampil: pemain yang sudah menjadi peserta, pemain nonaktif, dan pemain yang belum terverifikasi. Pemain yang sudah ada di daftar tunggu tetap tampil dengan label "di daftar tunggu #2", dan memilihnya menjadikan dia peserta langsung bila slot tersedia.
- Info yang sudah ada tetap ditampilkan: posisi default, pot, dan peringatan "di bawah minimum poin".
- Pilihan otomatis dikosongkan setelah pemain berhasil ditambahkan.

## Bagian B: daftar tunggu

### Data (migrasi baru `20261227090000_daftar_tunggu_event`, tabel baru saja)

Tabel `daftar_tunggu_event` berisi kolom:

- `event_id` (FK cascade);
- `player_id` (FK);
- `posisi` (posisi yang ditunggu; null untuk non-football);
- `didaftarkan_oleh` (`self` / `admin`);
- `dibuat_pada`.

Unik (`event_id`, `player_id`). Urutan antrean = `dibuat_pada`, lalu `id`.

Tabel terpisah dipilih supaya daftar tunggu tidak ikut terhitung di kuota, drawing tim, kehadiran, poin, pembayaran, dan
keuangan (semua itu tetap membaca `event_participants` saja).

### Aturan

1. **Masuk daftar tunggu** hanya bila posisi yang dipilih (football) atau event (non-football) sudah **penuh**. Bila masih
   ada slot, server menolak dan meminta daftar biasa. Bisa dilakukan:
   - **Member sendiri:** syaratnya sama dengan mendaftar. Akun harus terverifikasi, pendaftaran masih dibuka sebelum batas
     daftar, tim belum disimpan, dan minimum poin terpenuhi.
   - **Admin:** di Kelola Peserta, bila posisi penuh, tombol "Tambah" berubah menjadi "Masukkan ke daftar tunggu". Admin
     tidak terikat batas daftar dan minimum poin, sama seperti tambah peserta.
2. Seorang pemain tidak bisa sekaligus menjadi peserta dan berada di daftar tunggu event yang sama.
3. **Keluar dari daftar tunggu:** member bisa membatalkan dirinya sendiri kapan saja; admin bisa menghapus siapa pun.
4. **Naik otomatis** (P1): setiap kali slot terbuka sebelum tim disimpan, orang pertama di antrean posisi itu otomatis menjadi
   peserta, di transaksi yang sama (`lockEvent`). Slot terbuka bila:
   - member batal daftar;
   - admin menghapus peserta;
   - admin memindahkan posisi peserta;
   - admin menambah kuota, formasi, atau jumlah tim.

   Penerima slot dipilih begini:
   - Yang naik mengikuti posisi yang ia tunggu.
   - Bila orang pertama tidak memenuhi syarat lagi (pemain nonaktif), ia dilewati dan dihapus dari antrean.
   - Minimum poin tidak dicek ulang saat naik.
5. **Setelah tim disimpan** (atau event `closed` / `completed`): tidak ada naik otomatis. Admin bisa menekan
   "Jadikan peserta" pada orang di daftar tunggu bila memang ada slot.
6. Peserta yang naik dari daftar tunggu ditandai `dariDaftarTunggu` (kolom baru boolean di `event_participants`,
   terlihat member, digolongkan di guard privasi). Dengan begitu member dan admin tahu asal pendaftarannya.

### API

- `GET /api/events/:id/quota` (sudah ada) ditambah:
  - `daftarTungguSaya: { posisi, urutan } | null`;
  - `jumlahDaftarTunggu` per posisi.
- `POST /api/events/:id/daftar-tunggu` dengan body `{ posisi? }`, untuk member sendiri. `DELETE /api/events/:id/daftar-tunggu`
  untuk keluar sendiri.
- `GET /api/events/:id/daftar-tunggu`: untuk member dan admin, event bukan draft bagi member. Berisi
  `[{ id, urutan, posisi, player: {id, nama}, didaftarkanOleh, dibuatPada }]`, tanpa `noHp`.
- Admin:
  - `POST /api/events/:id/daftar-tunggu/admin` dengan body `{ playerId, posisi? }`;
  - `DELETE /api/events/:id/daftar-tunggu/:entriId`;
  - `POST /api/events/:id/daftar-tunggu/:entriId/jadikan-peserta`.
- Semua route masuk tabel `ROUTES`.

### UI

- **Detail event (member):**
  - Bila posisi yang dipilih penuh, tombol "Daftar" diganti "Masuk daftar tunggu".
  - Setelah masuk, tampil "Anda di daftar tunggu urutan ke-2 (MID)" dengan tombol "Keluar dari daftar tunggu".
  - Daftar tunggu ditampilkan di bawah daftar peserta.
- **Beranda member:** kartu "Event saya berikutnya" juga menampilkan event yang sedang Anda tunggu, dengan label "Daftar tunggu #2".
- **Kelola Peserta (admin):**
  - bagian "Daftar tunggu" berisi urutan, nama, posisi, dan tombol "Jadikan peserta" serta "Hapus";
  - label "naik dari daftar tunggu" pada peserta yang naik.

## Pertanyaan (default dipakai bila disetujui tanpa catatan)

- **P1** Naik dari daftar tunggu: default **otomatis** (orang pertama langsung jadi peserta). Belum ada notifikasi
  WA/push; member melihatnya di Beranda dan halaman event. Alternatif: admin yang menekan "Jadikan peserta".
- **P2** Member boleh masuk daftar tunggu sendiri: default **ya**. Alternatif: hanya admin.
- **P3** Antrean football per posisi: default **ya** (menunggu posisi tertentu). Alternatif: satu antrean, posisi apa saja.
- **P4** Batas panjang daftar tunggu: default **tanpa batas**.

## Tugas

- [x] T1 web-dev: Bagian A (combobox cari pemain + filter), tes statis. Bisa dikerjakan paralel dengan T2.
- [x] T2 api-dev: migrasi, service daftar tunggu dan naik otomatis di semua jalur yang membuka slot, route, tes, `ROUTES`,
      guard privasi.
- [x] T3 web-dev: UI daftar tunggu (detail event, Beranda, Kelola Peserta), `api.js`, tes statis, build.
- [x] T4 reviewer (fokus race condition naik otomatis), perbaikan, `npm test` penuh.

## Kontrak API (dipakai bersama api-dev dan web-dev)

Semua respons JSON memakai amplop `{ data }` seperti route lain; error `{ error, code? }`.

- Objek entri daftar tunggu: `{ id, urutan, posisi, player: { id, nama }, didaftarkanOleh: "self"|"admin", dibuatPada }`.
  `urutan` dihitung per antrean (per posisi untuk football; satu antrean untuk non-football), mulai 1.
- `GET /api/events/:id/daftar-tunggu` (member + admin; draft -> 404 untuk member) -> `{ data: [entri...] }`,
  urut posisi (GK, DEF, MID, FW) lalu urutan.
- `POST /api/events/:id/daftar-tunggu` (member sendiri) body `{ posisi? }` -> 201 `{ data: entri }`.
  409 bila masih ada slot ("Masih ada slot untuk posisi ini; silakan daftar biasa."), sudah peserta, sudah di daftar tunggu,
  pendaftaran tidak dibuka, minimum poin kurang; 403 `BELUM_TERVERIFIKASI`.
- `DELETE /api/events/:id/daftar-tunggu` (member sendiri) -> 200 `{ data: { success: true } }`; 404 bila tidak ada.
- Admin: `POST /api/events/:id/daftar-tunggu/admin` body `{ playerId, posisi? }` -> 201 `{ data: entri }`;
  `DELETE /api/events/:id/daftar-tunggu/:entriId` -> 200 `{ data: { success: true } }`;
  `POST /api/events/:id/daftar-tunggu/:entriId/jadikan-peserta` -> 201 `{ data: participant }` (409 bila tidak ada slot).
- `GET /api/events/:id/quota` ditambah `daftarTungguSaya: { id, posisi, urutan } | null` dan
  `daftarTunggu: { total, perPosisi: { GK, DEF, MID, FW } | null }` (null untuk non-football).
- Objek peserta (di semua respons yang sudah mengirim peserta) ditambah `dariDaftarTunggu: boolean`.
- `GET /api/me/profile` ditambah `daftarTunggu: [{ eventId, judul, tglEvent, status, posisi, urutan }]`
  (hanya event yang belum lewat dan bukan draft).
- Respons batal daftar / hapus peserta / pindah posisi / ubah event tidak berubah bentuknya; frontend memuat ulang
  peserta, kuota, dan daftar tunggu setelah setiap perubahan.
