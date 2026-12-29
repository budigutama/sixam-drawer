# Rencana: kartu event untuk event Ditutup/Selesai dan aksi Keuangan

Tanggal: 2026-12-29 · Branch: `feat/kartu-event-tutup-keuangan` · Status: **disetujui 2026-12-29 (P1 (b) hanya Selesai, P2 UI saja, P6-P7 admin+keuangan bukan Draft, P8 kapabilitas baru; P3-P5 default)**

## 1. Permintaan pemilik

1. Jika status event Ditutup (`closed`) atau Selesai (`completed`), kartu hanya untuk melihat, untuk semua role. Pengecualian:
   admin tetap bisa mengubah status.
2. Tambah aksi "Keuangan" untuk role admin dan keuangan.

## 2. Temuan kode

### 2.1 Aturan harfiah bentrok dengan alur kerja

- `closed` diset otomatis oleh `save-teams`, dan EO juga menekan "Tutup pendaftaran" sebelum drawing. Saat `closed` dikerjakan:
  drawing dan simpan tim, jadwal/skor/kejadian/MOTM (`pertandinganService`: closed/completed), dokumentasi, kehadiran dan
  konfirmasi poin, "Tandai selesai" (`bolehTandaiSelesai`: hanya `closed`), dan buka pendaftaran kembali bila belum ada tim.
- Kehadiran hanya bisa diisi dari kartu: `AttendancePanel` hanya di `EventManagementPage.jsx`; `EventDetailPage.jsx` mengarahkan
  staf ke halaman Event. Kartu `closed` yang hanya-lihat berarti kehadiran tidak bisa dikonfirmasi, event tidak bisa ditandai
  selesai, dan keuangan tidak bisa diposting (posting butuh `completed`).
- `teksKonfirmasiSelesai` (`aksiEvent.js`) menjanjikan kehadiran tetap bisa dikonfirmasi setelah selesai.

### 2.2 Aturan server yang ada (`eventService.updateEvent`)

- Setelah konfirmasi kehadiran: status hanya closed/completed, `tglEvent` terkunci.
- Ada pertandingan/MOTM: tidak boleh kembali ke draft/open.
- Posting keuangan aktif: status tidak boleh keluar dari `completed`.
- Hapus event ditolak bila kehadiran dikonfirmasi, ada pertandingan/MOTM, peserta sudah bayar, atau rekap/jurnal.
- Tidak ada penjaga status untuk tulis pertandingan, dokumentasi, peserta, kehadiran pada event `completed`.

### 2.3 Kapabilitas

- Kartu memakai `useBisa(KAP.KELOLA_EVENT)`. Belum ada kapabilitas khusus admin untuk event; frontend tidak boleh membandingkan
  string role. `KAP` di `frontend/src/peran.js` harus sama dengan `backend/services/kapabilitas.js`.
- `GET /api/events/:id/keuangan` = `lihatLaporanKeuangan` (admin, keuangan, pengurus); tulis/posting = `kelolaKeuangan`.
  Detail event sudah punya tautan "Keuangan".

## 3. Tafsiran poin 1

- **(a)** Kartu closed/completed hanya Detail (+ Keuangan, + Ubah status admin); kehadiran dan Tandai selesai dipindah ke Detail.
  Pekerjaan terbesar, satu klik tambahan untuk EO.
- **(b) Disarankan:** hanya-lihat untuk `completed` saja; `closed` tetap seperti sekarang. Kartu `completed`: semua role Detail;
  `kelolaKeuangan` + Keuangan; admin + Ubah status. Edit, Peserta, Tim, Pertandingan, Dokumentasi, Kehadiran, Hapus hilang
  (termasuk admin). Untuk koreksi, admin mengembalikan status ke Ditutup. "Tandai selesai" menjadi langkah penguncian.
- **(c)** Harfiah: butuh status kerja baru (migrasi, banyak service). Tidak disarankan.

## 4. Desain (dengan default P1-P8)

- **K1.** `aksiEvent.js`: `kartuHanyaLihat(event)` (`completed`), `bolehAksiKeuangan(event)` (bukan `draft`),
  `pilihanUbahStatus(event)` (`{value, label, disabled, alasan}`; draft/open nonaktif bila kehadiran dikonfirmasi atau tim
  tersimpan; server tetap penentu, 409 ditampilkan `Gagal: <pesan>`), teks `teksKonfirmasiSelesai` baru.
- **K2.** Kapabilitas baru `ubahStatusEventTerkunci` (hanya admin) di backend dan frontend. Ikon `ubahStatus` membuka dialog kecil
  `<select>` + Simpan/Batal, `confirm()`, `PUT /events/:id {status}`. Pesan `handleSetStatus` umum: `Status "<judul>" diubah
  menjadi <label>.`
- **K3.** Ikon `keuangan` ke `/events/:id/keuangan`, bila `useBisa(KAP.KELOLA_KEUANGAN)` dan `bolehAksiKeuangan(event)`. Admin:
  ikon setelah Detail. Keuangan: ikon + teks "Keuangan" di sebelah Detail. Pengurus tidak (tetap lewat Detail).
- **K4.** Urutan ikon event tidak `completed`: seperti rencana 2026-12-28, + Keuangan (admin) setelah Detail, + Ubah status
  (admin) sebelum Hapus. Pada `completed`: admin Detail, Keuangan, Ubah status; EO Detail; keuangan Detail, Keuangan;
  pengurus/member Detail.
- **K5.** `type="button"`, `tombol-ikon ikon-aksi`, `aria-label` dan `title`; dialog punya `<label htmlFor>`; warna dari token.
- **K6.** Hanya UI; server tetap menegakkan `kelolaEvent` dan aturan 409 yang ada.
- **K7.** Detail event untuk `completed`: tautan "Kelola peserta", "Drawing tim", "Kelola pertandingan" disembunyikan;
  "Kelola dokumentasi" tetap (tautan foto/video sering datang belakangan).

## 5. Tugas

- **T1 api-dev:** `ubahStatusEventTerkunci` di `backend/services/kapabilitas.js` dan `frontend/src/peran.js`; `KAP_PER_ROLE` di
  `accessControl.test.js`, tes kapabilitas, `frontendRoleStaf.test.js`.
- **T2 web-dev:** fungsi murni `aksiEvent.js`, ikon `keuangan` dan `ubahStatus` di `ikonAksi.jsx`, CSS dialog (token).
- **T3 web-dev:** `EventManagementPage.jsx`: cabang hanya-lihat, ikon Keuangan, dialog Ubah status, pesan `handleSetStatus`.
- **T4 web-dev:** `EventDetailPage.jsx`: K7 dan teks petunjuk.
- **T5 penguji:** `frontendKartuEvent.test.js` (fungsi murni, cabang, urutan, kapabilitas, aksesibilitas, bundle); tes lain tetap.
- **T6 web-dev:** panduan admin/EO bagian kartu event dan Tandai selesai. Bergantung PR `docs/panduan-eo-pengurus` (panduan EO
  belum ada di `main`); dikerjakan setelah PR itu di-merge, atau di PR lanjutan.
- **T7 reviewer.**
- **T8 (opsional, bila P2 = ya) api-dev:** 409 untuk tulis pada event `completed` (event, peserta, pot, drawing, pertandingan,
  MOTM, dokumentasi, kehadiran, daftar tunggu), kecuali ubah status oleh admin; pembayaran/keuangan tidak dikunci.

## 6. Risiko

- Tanpa migrasi. Hanya UI: API masih bisa dipakai `kelolaEvent` sampai T8.
- EO yang menandai selesai sebelum konfirmasi kehadiran perlu admin mengembalikan status ke Ditutup.
- Kapabilitas baru: salah nilai berarti EO ikut bisa ubah status (dijaga `KAP_PER_ROLE`).
- Build ulang dan salin `frontend/dist/*`, hapus bundle lama. CLAUDE.md perlu diperbarui (tabel kapabilitas, aturan kartu).

## 7. Pertanyaan untuk pemilik (default)

1. Tafsiran: **(b)**.
2. Ditegakkan di server: **tidak** untuk iterasi ini (T8 terpisah bila diminta).
3. Ubah status admin: dialog pilih status dengan batasan server; Edit dan Hapus hilang untuk admin pada `completed`: **ya**.
4. EO pada `completed`: hanya Detail: **ya**.
5. Detail event `completed`: sembunyikan tautan kelola kecuali dokumentasi: **ya**.
6. Ikon Keuangan: **admin dan keuangan saja**.
7. Ikon Keuangan tampil: **semua status kecuali Draft**.
8. Kapabilitas baru `ubahStatusEventTerkunci`: **ya**.

## Hasil

Status: selesai, belum di-commit (29 Desember 2026). T6 (panduan) menunggu PR `docs/panduan-eo-pengurus`.

- T1 api-dev: `KAP.UBAH_STATUS_EVENT_TERKUNCI` (`ubahStatusEventTerkunci`, hanya admin) di `kapabilitas.js` dan `peran.js`; tes
  `accessControl`, `kapabilitas`, `frontendRoleStaf`. Tanpa route baru, perilaku server tetap.
- T2 web-dev: `aksiEvent.js` (`kartuHanyaLihat`, `bolehAksiKeuangan`, `pilihanUbahStatus`, `LABEL_STATUS_EVENT`, teks Tandai
  selesai baru), ikon `keuangan`/`ubahStatus`, CSS `.dialog-ubah-status`.
- T3/T4 web-dev: kartu tiga cabang (kelola+Selesai: Detail, Keuangan, Ubah status; kelola: urutan lama + Keuangan setelah
  Detail + Ubah status sebelum Hapus; lainnya: Detail + Keuangan untuk keuangan); dialog Ubah status (confirm, PUT, galat di
  dialog); `pesanStatusBerhasil`; Detail event Selesai menyembunyikan Kelola peserta/Drawing tim/Kelola pertandingan.
- T7 reviewer: tanpa temuan wajib. Perbaikan yang diterapkan: panel kehadiran memakai id dan tertutup saat event Selesai;
  tautan kembali halaman Keuangan event membaca `kembaliKe` (hanya `/events`); galat dialog di dalam dialog + `role` alert/status;
  petunjuk "batalkan posting dulu" untuk event Selesai.
- Catatan: dialog lebih ketat dari server (Draft/Dibuka nonaktif bila tim tersimpan); Selesai -> Ditutup ditolak 409 selama
  posting aktif (server penentu); galat simpan tampil dua kali (pesan halaman dan dialog).
- Hasil: backend 8762/8762 (`--maxWorkers=4`); lint bersih; build disalin (satu bundle). Belum diuji di browser.
- Tindak lanjut: CLAUDE.md (baris kapabilitas `ubahStatusEventTerkunci`, aturan kartu Selesai); panduan admin/EO (T6).
