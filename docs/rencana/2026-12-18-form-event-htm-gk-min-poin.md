# Rencana: form event lebih ringkas, HTM pemain + HTM kiper, dan minimum poin untuk daftar

Status: **disetujui pemilik 2026-12-18 ("ya": semua default Q1-Q6)**

## Permintaan

Untuk form buat dan edit event:

1. Form dibuat lebih ringkas (compact).
2. Untuk event fun football, HTM terdiri dari dua: **HTM pemain** dan **HTM GK (kiper)**.
3. Tambah field **minimum poin** agar peserta bisa ikut event.

## Kondisi sekarang

- **Form (`EventManagementPage.jsx`)**
  - Label berada di tengah dan setiap isian memakai lebar penuh, jadi form sangat panjang (lihat tangkapan layar).
  - Ada dua fieldset: "Detail Event" dan "Jenis & Pendaftaran".
- **HTM**
  - Satu kolom: `Event.htm`, berisi `Int?` dengan rentang 0..10.000.000 (CHECK `events_htm_check`).
  - Dipakai di beberapa tempat:
    - daftar dan detail event;
    - Profil Saya (`htm` per event di riwayat);
    - `BayarBadge`;
    - modal peserta admin, termasuk "Terkumpul (perkiraan)" = jumlah sudah bayar x `htm`.
- **Posisi peserta:** posisi tersimpan di `EventParticipant.posisiUntukEvent` (`GK`/`DEF`/`MID`/`FW`).
- **Poin member:** `SUM(poin)` di ledger `point_transactions` (`services/pointService.js`).
- **Pendaftaran:** member mendaftar lewat `registerSelf`, admin menambah peserta lewat `adminAddParticipant` (`services/registrationService.js`). Keduanya berjalan di dalam transaksi + `lockEvent`.

## Bagian A: form ringkas (frontend)

- Label rata kiri di atas isian, dengan jarak dan padding lebih rapat.
- Grid responsif:
  - **Desktop:**
    - Judul dan Tanggal dalam satu baris (2 kolom).
    - Catatan dalam satu baris, 2 baris tinggi.
    - Jenis, Formasi, Jumlah Tim, Status dalam satu baris (4 kolom).
    - Nilai Poin, Min. Poin, Batas Daftar dalam satu baris.
    - HTM Pemain dan HTM GK dalam satu baris.
  - **HP:** 1–2 kolom.
- Teks bantuan dipendekkan. Bantuan panjang (aturan kuota) dipindah ke satu catatan kecil di bawah bagian itu.
- Dua fieldset tetap ada (Detail Event, Jenis & Pendaftaran) ditambah bagian kecil "Biaya". Atau semuanya digabung jadi satu kartu dengan sub-judul kecil; pilih yang paling ringkas.
- Tombol Simpan/Batal di bawah. Di HP lebar penuh (sudah tersedia `.tombol-penuh-hp`).
- Validasi dan aturan yang sudah ada tidak berubah (jenis terkunci bila ada peserta, dan seterusnya).

## Bagian B: HTM pemain + HTM GK

**Skema (migrasi baru):** kolom `events.htm_gk` `Int?`, CHECK `htm_gk IS NULL OR htm_gk BETWEEN 0 AND 10000000`.

**Arti kolom:**
- `htm` = HTM pemain. Untuk event non-football, `htm` tetap satu-satunya HTM.
- `htmGk` = HTM kiper, hanya untuk `fun_football`:
  - **Kosong (null)** = kiper membayar sama dengan `htm`.
  - **0** = kiper gratis.
- Event non-football: `htmGk` ditolak (400) bila diisi. Bila jenis diubah ke non-football, `htmGk` dikosongkan.

**HTM yang berlaku untuk peserta:** `htmGk ?? htm` bila `posisiUntukEvent = "GK"` di event fun football, selain itu `htm`. Rumus ini ada dalam satu fungsi murni `htmUntukPeserta(event, posisi)` di `services/pembayaranService.js`, dan dipakai di semua tempat.

**Tampilan:**
- **Daftar dan detail event:**
  - "HTM: Rp 65.000 · GK: Rp 40.000" bila berbeda.
  - Bila `htmGk` kosong atau sama dengan `htm`, cukup "HTM: Rp 65.000".
- **Member:**
  - Di `GET /api/events/:id/quota` (`terdaftarSaya`) dan riwayat `GET /api/me/profile` ditambah `htmSaya`, yaitu HTM sesuai posisi member di event itu.
  - `BayarBadge` dan Profil Saya memakai `htmSaya`.
- **Admin, modal peserta:**
  - Tiap peserta menampilkan HTM-nya.
  - "Terkumpul (perkiraan)" = jumlah HTM per peserta yang sudah bayar.
  - Ditambah "Belum terkumpul".

`htmGk` adalah harga event (bukan data pribadi), jadi terlihat oleh member, sama seperti `htm`.

## Bagian C: minimum poin untuk daftar

**Skema:** kolom `events.min_poin` `Int?`, CHECK `min_poin IS NULL OR min_poin BETWEEN 0 AND 100000`. Kosong atau 0 = tanpa syarat.

**Aturan (server):**
- `registerSelf` menghitung total poin member: `SUM(poin)` ledger milik pemain itu, di dalam transaksi yang sama, setelah `lockEvent`.
- Bila total < `minPoin`, server menolak dengan 409 "Poin Anda belum memenuhi minimum untuk event ini (minimal X, poin Anda Y)."
- Poin yang dihitung adalah total sepanjang waktu, sama dengan poin di Profil Saya dan leaderboard "Semua".
- **Admin** yang menambah peserta lewat `adminAddParticipant` **tidak** dibatasi minimum poin (admin boleh membuat pengecualian). Usulan: modal admin menampilkan peringatan "di bawah minimum poin" di samping nama pemain itu.
- Mengubah `minPoin` tidak memengaruhi peserta yang sudah terdaftar.
- `minPoin` terlihat oleh member.

**Data untuk member:**
- `GET /api/events/:id/quota` ditambah `minPoin`, `poinSaya`, dan `memenuhiMinPoin`.
- Tombol daftar di detail event dan di Beranda dinonaktifkan, dengan keterangan "Butuh minimal X poin (poin Anda Y)".
- Kartu "Event yang bisa didaftar" di Beranda menandai event yang tidak memenuhi syarat ini.
- Server tetap menjadi penentu akhir.

**Privasi:** `poinSaya` hanya milik member sendiri, dan poin memang sudah publik di leaderboard. Daftar event tidak menghitung poin per member, cukup di `/quota`.

## Tugas

| No | Agen | Tugas |
| --- | --- | --- |
| T1 | api-dev | Migrasi `htm_gk` + `min_poin` (dibuat offline dengan `prisma migrate diff`, CHECK ditulis tangan, tidak mengubah migrasi lama). `eventService` (validasi, create/update, reset `htmGk` saat jenis menjadi non-football). `pembayaranService.htmUntukPeserta`. `registrationService.registerSelf` (cek min poin di transaksi). Data `/quota` (`minPoin`, `poinSaya`, `memenuhiMinPoin`, `htmSaya`), `htmSaya` di `/api/me/profile`. Klasifikasi privasi kolom baru (tes privacy guard). Tes. |
| T2 | web-dev | Form ringkas (A), field HTM GK dan Min. Poin, tampilan HTM ganda, `htmSaya` untuk member, tombol daftar dan kartu Beranda mengikuti `memenuhiMinPoin`, peringatan min poin di modal tambah peserta admin, "Terkumpul" per HTM peserta. |
| T3 | penguji | Celah tes backend + tes statis frontend, uji mutasi. |
| T4 | reviewer | Review diff (aturan, privasi, migrasi, regresi form). |
| T5 | web-dev/api-dev | Perbaikan hasil review, build disalin. |

## Catatan risiko

- **Migrasi belum bisa diuji di Neon dev:** Prisma di mesin ini masih gagal terhubung ke Neon dev (P1001). Migrasi ini hanya menambah dua kolom nullable + CHECK (aman untuk data lama), tetapi baru akan berjalan sungguhan saat deploy production setelah merge. Usulan: perbaiki koneksi Neon dev dulu, atau terima risiko kecil ini (Q6).
- **Data lama:** semua event lama mendapat `htm_gk` = null (kiper bayar sama dengan HTM) dan `min_poin` = null (tanpa syarat). Perilaku event lama tidak berubah.

## Pertanyaan untuk pemilik (default dipakai bila "approve")

- **Q1 HTM GK kosong** = kiper bayar sama dengan HTM pemain; 0 = gratis. *Default: ya.*
- **Q2 Posisi penentu HTM** = posisi saat mendaftar (`posisiUntukEvent`). Bila admin memindah posisi pemain di drawing tim, HTM mengikuti posisi pendaftaran itu. *Default: ya.*
- **Q3 Poin untuk syarat** = total poin sepanjang waktu (bukan poin tahun ini). *Default: ya.*
- **Q4 Admin boleh menambah peserta** yang poinnya di bawah minimum (dengan peringatan). *Default: ya.*
- **Q5 Batas `minPoin`** 0..100.000. *Default: ya.*
- **Q6 Migrasi** di-merge walau belum diuji di Neon dev (hanya menambah kolom nullable). *Default: ya, tetapi cek log deploy production setelah merge.*

## Checklist

- [x] Rencana disetujui
- [x] T1 Backend + migrasi
- [x] T2 Frontend
- [x] T3 Tes
- [x] T4 Review
- [x] T5 Perbaikan + build disalin
