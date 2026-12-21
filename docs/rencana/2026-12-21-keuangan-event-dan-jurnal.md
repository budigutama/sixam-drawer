# Rencana: rekap keuangan event, posting jurnal, dan menu Keuangan (admin)

Tanggal: 2026-12-21. Status: **disetujui** (2026-12-21, default P1-P5). Semua fitur ini hanya untuk admin; member tidak melihat apa pun.

## Kebutuhan

1. Setiap event punya **rekap keuangan**:
   - Pemasukan: HTM dan donasi.
   - Pengeluaran: sewa lapang, dokumentasi, logistik, dan lain-lain.
2. Tombol **Posting jurnal** setelah event selesai. Setiap pos menjadi jurnal double-entry:
   - HTM: debit Kas (aset), kredit Pendapatan HTM (pendapatan).
   - Donasi: debit Kas, kredit Pendapatan Donasi.
   - Sewa lapang, dokumentasi, logistik, lain-lain: debit akun beban, kredit Kas.
3. Menu utama admin **Keuangan** yang menampilkan:
   - saldo kas (akumulasi);
   - total pemasukan dan total pengeluaran;
   - rincian per akun dan per event.

## Desain data (migrasi baru `20261226090000_keuangan_jurnal`, hanya tabel baru)

1. **`akun_keuangan`** (bagan akun). Isinya diisi lewat migrasi dan tidak bisa diubah dari UI di versi ini.

   | kode | nama | tipe | kategori rekap |
   | --- | --- | --- | --- |
   | 1-100 | Kas | aset | (lawan semua pos) |
   | 4-100 | Pendapatan HTM | pendapatan | `htm` |
   | 4-200 | Pendapatan Donasi | pendapatan | `donasi` |
   | 5-100 | Beban Sewa Lapang | beban | `sewa_lapang` |
   | 5-200 | Beban Dokumentasi | beban | `dokumentasi` |
   | 5-300 | Beban Logistik | beban | `logistik` |
   | 5-900 | Beban Lain-lain | beban | `lain_lain` |

2. **`rekap_keuangan_event`**: baris rekap per event, masih bisa diubah sampai diposting.
   - Kolom: `event_id` (FK cascade), `kategori` (CHECK salah satu dari 6 di atas), `jumlah`, `keterangan`, `dibuat_oleh/pada`.
   - `jumlah` dalam rupiah bulat, CHECK 1..1.000.000.000.
   - `keterangan` opsional, maksimal 200 karakter, tanpa karakter kontrol, misalnya "Donasi Pemain A" atau "Sewa Lapangan X 2 jam".
   - Maksimal 100 baris per event.
   - **HTM tidak diketik manual**, tetapi dihitung otomatis dari peserta yang `sudahBayar = true` dikali `htmUntukPeserta` (HTM GK berlaku). Lihat P1.
     Admin boleh menambah baris kategori `htm` manual untuk HTM tambahan, misalnya tamu yang bukan member.
3. **`jurnal`** (kepala jurnal): `event_id`, `tanggal` (= `tglEvent`), `keterangan`, `jenis` (`posting` / `pembalikan`), `membalik_jurnal_id`, `dibuat_oleh/pada`.
4. **`jurnal_baris`**: `jurnal_id`, `akun_id`, `debit`, `kredit`, `keterangan`.
   - CHECK `debit >= 0`, `kredit >= 0`, dan tepat satu di antaranya > 0.
   - Keseimbangan (total debit = total kredit) dicek di service dan dikunci tes.

Jurnal hanya ditulis dari server, tidak pernah diedit atau dihapus. Koreksi dilakukan lewat jurnal pembalik (P2).

## Aturan

1. **Rekap** (tambah, ubah, hapus baris) boleh selama event belum diposting. Bila sudah diposting: 409 "Rekap sudah diposting; batalkan posting dulu."
2. **Posting** hanya bila:
   - event `completed`;
   - belum ada posting aktif;
   - total pemasukan + pengeluaran > 0.

   Isi jurnal:
   - Satu baris per kategori: jumlah baris rekap per kategori, ditambah HTM otomatis untuk `htm`.
   - Kas didebit total pemasukan dan dikredit total pengeluaran, sehingga satu jurnal seimbang.
   - Diproses dalam transaksi dengan `lockEvent`. Dua klik bersamaan tetap menghasilkan satu jurnal: dijaga unique index parsial pada `event_id` untuk jurnal `posting` yang belum dibalik.
3. **Batalkan posting** (admin, dengan konfirmasi):
   - Menulis jurnal `pembalikan` (debit dan kredit ditukar) yang menunjuk ke jurnal asli.
   - Setelah itu rekap bisa diubah dan diposting ulang.
   - Riwayat tetap tersimpan.
4. Setelah posting, **mengubah `sudahBayar` peserta ditolak 409** supaya HTM di jurnal tidak berbeda dari data bayar. Mengubah catatan tetap boleh. Lihat P3.
   - 4a. Selama ada posting aktif, mengubah `htm`, `htmGk`, `jenis`, `tglEvent`, atau `status` selain `completed`
     ditolak 409 "Rekap keuangan sudah diposting; batalkan posting dulu." Nilai sama dan field lain (judul, notes,
     nilaiPoin, ...) tetap boleh. (Temuan review F1/F2.)
   - 4b. Selama ada posting aktif, admin tidak bisa mengubah posisi atau menghapus peserta yang `sudahBayar = true`
     (409, pesan sama). Peserta yang belum bayar tetap boleh.
5. Event yang sudah punya jurnal tidak bisa dihapus (409), sama seperti aturan event yang sudah dikonfirmasi.
6. Semua angka dalam rupiah bulat (Int). Jumlah dihitung di server dengan BigInt atau cek batas supaya tidak overflow.

## API (semua admin, masuk tabel `ROUTES`)

- `GET /api/events/:id/keuangan`: memuat
  - baris rekap;
  - HTM otomatis (jumlah peserta bayar dan nominalnya);
  - total pemasukan, pengeluaran, dan selisih;
  - status posting;
  - daftar jurnal event beserta barisnya.
- `POST /api/events/:id/keuangan`, `PUT` dan `DELETE /api/events/:id/keuangan/:barisId`: kelola baris rekap.
- `POST /api/events/:id/keuangan/posting` dan `POST /api/events/:id/keuangan/batal-posting`.
- `GET /api/keuangan/ringkasan?dari=&sampai=`: dihitung hanya dari jurnal. Memuat
  - saldo kas akumulasi sampai `sampai`;
  - pemasukan dan pengeluaran dalam periode;
  - saldo per akun;
  - per event (pemasukan, pengeluaran, selisih).
- `GET /api/keuangan/jurnal?dari=&sampai=&page=`: buku jurnal dengan paging.

## UI

1. **Halaman `/events/:id/keuangan`**, ditautkan dari detail event seperti Tim, Pertandingan, dan Dokumentasi:
   - Kartu Pemasukan berisi HTM otomatis ("12 peserta bayar = Rp 600.000") dan baris donasi atau HTM tambahan.
   - Kartu Pengeluaran berisi baris per kategori.
   - Ringkasan total dan selisih (surplus atau defisit).
   - Form tambah baris: kategori, jumlah, keterangan.
   - Tombol **Posting jurnal**. Bila event belum `completed`, tombolnya nonaktif dengan alasan yang ditampilkan.
   - Setelah diposting:
     - tampil pratinjau jurnal (tabel Akun / Debit / Kredit);
     - lencana "Diposting tgl ... oleh ...";
     - tombol "Batalkan posting".
2. **Menu utama "Keuangan" (`/keuangan`)**, hanya admin, di sidebar setelah Merchandise:
   - Kartu Saldo Kas, Total Pemasukan, Total Pengeluaran, dan Surplus/Defisit.
   - Filter periode (bulan ini, tahun ini, semua, atau rentang tanggal).
   - Tabel per akun.
   - Tabel per event dengan tautan ke rekap event dan penanda "belum diposting" untuk event `completed` yang rekapnya belum diposting.
   - Tab Buku Jurnal dan ekspor CSV.

## Pertanyaan (default dipakai bila disetujui tanpa catatan)

- **P1** HTM dari mana? Default: **otomatis dari peserta yang sudah bayar** (bisa ditambah baris HTM manual). Alternatif: diketik manual.
- **P2** Koreksi setelah posting? Default: **Batalkan posting dengan jurnal pembalik** (jejak audit utuh). Alternatif: posting final tanpa batal.
- **P3** Kunci `sudahBayar` setelah posting? Default: **ya**.
- **P4** Hanya satu akun Kas? Default: **ya, satu akun Kas**. Pemisahan Kas Tunai dan Bank bisa menyusul.
- **P5** Di luar cakupan versi ini:
  - saldo awal kas;
  - jurnal manual non-event, misalnya iuran atau pembelian bola;
  - integrasi pemasukan dan pengeluaran merchandise PO;
  - ubah bagan akun dari UI.

  Semuanya bisa menjadi fitur berikutnya. Desain tabel `jurnal` sudah memungkinkan `event_id` null untuk itu.

## Tugas

- [x] T1 api-dev: migrasi (tabel, CHECK, unique index parsial, data akun), service baru dengan logika murni dan DB terpisah, route, kunci `sudahBayar` di `pembayaranService` dan kunci hapus event, tes service dan akses, serta privasi (non-admin 403).
- [x] T2 web-dev: halaman `/events/:id/keuangan`, menu dan halaman `/keuangan`, CSV, fungsi `api.js`, modul murni dan tes statis, lint, build, lalu salin ke `backend/public`.
- [x] T3 reviewer: review diff (keseimbangan jurnal, race condition posting, akses), perbaikan, dan `npm test` penuh.

## Kontrak API (dipakai bersama api-dev dan web-dev)

Semua angka rupiah berupa Number (Int). Tanggal: ISO string. Kategori: `htm`, `donasi` (tipe `pemasukan`);
`sewa_lapang`, `dokumentasi`, `logistik`, `lain_lain` (tipe `pengeluaran`). Error: `{ error }` (+ `code` bila ada).

`GET /api/events/:id/keuangan` (juga respons `POST .../posting` dan `POST .../batal-posting`):

```json
{
  "event": { "id": 1, "judul": "...", "tglEvent": "...", "status": "completed", "jenis": "football", "htm": 50000, "htmGk": 0 },
  "kategori": [{ "kode": "htm", "label": "HTM", "tipe": "pemasukan" }, { "kode": "sewa_lapang", "label": "Sewa Lapang", "tipe": "pengeluaran" }],
  "htmOtomatis": { "jumlahPeserta": 12, "total": 600000 },
  "baris": [{ "id": 3, "kategori": "donasi", "jumlah": 100000, "keterangan": "Donasi Pemain A", "dibuatPada": "..." }],
  "total": { "pemasukan": 700000, "pengeluaran": 500000, "selisih": 200000,
             "perKategori": { "htm": 600000, "donasi": 100000, "sewa_lapang": 500000, "dokumentasi": 0, "logistik": 0, "lain_lain": 0 } },
  "posting": null,
  "bisaPosting": true,
  "alasanTidakBisaPosting": null,
  "jurnal": []
}
```

- `perKategori.htm` sudah termasuk `htmOtomatis.total`.
- `posting` (bila ada posting aktif): `{ "jurnalId": 9, "dipostingPada": "...", "dipostingOleh": { "id": 1, "username": "admin" } | null }`.
- Item `jurnal` (urut terbaru dulu, termasuk pembalikan):
  `{ "id", "jenis": "posting"|"pembalikan", "tanggal", "keterangan", "membalikJurnalId", "dibatalkanPada" (ISO|null, terisi pada posting yang sudah dibalik), "dibuatPada",
     "dibuatOleh": {id, username}|null, "baris": [{ "akun": {"kode","nama","tipe"}, "debit", "kredit", "keterangan" }],
     "totalDebit", "totalKredit" }`.
- `alasanTidakBisaPosting`: teks Indonesia (mis. "Event belum selesai (status completed).", "Sudah diposting.",
  "Belum ada pemasukan atau pengeluaran.").

`POST /api/events/:id/keuangan` body `{ kategori, jumlah, keterangan? }` -> 201 baris.
`PUT /api/events/:id/keuangan/:barisId` body sebagian `{ kategori?, jumlah?, keterangan? }` -> 200 baris.
`DELETE /api/events/:id/keuangan/:barisId` -> 204. Semuanya 409 bila sudah diposting.
`POST .../posting` -> 201; `POST .../batal-posting` -> 200 (409 bila tidak ada posting aktif).

`GET /api/keuangan/ringkasan?dari=YYYY-MM-DD&sampai=YYYY-MM-DD` (keduanya opsional; tanggal kalender Asia/Jakarta,
inklusif; difilter pada `jurnal.tanggal`):

```json
{
  "periode": { "dari": "2026-12-01", "sampai": "2026-12-31" },
  "saldoKas": 1200000,
  "totalPemasukan": 700000, "totalPengeluaran": 500000, "selisih": 200000,
  "perAkun": [{ "kode": "4-100", "nama": "Pendapatan HTM", "tipe": "pendapatan", "debit": 0, "kredit": 600000, "saldo": 600000 }],
  "perEvent": [{ "eventId": 1, "judul": "...", "tglEvent": "...", "pemasukan": 700000, "pengeluaran": 500000, "selisih": 200000 }],
  "belumDiposting": [{ "eventId": 2, "judul": "...", "tglEvent": "..." }]
}
```

- `saldoKas` = akumulasi semua jurnal sampai `sampai` (tidak dibatasi `dari`). Pemasukan/pengeluaran/perAkun/perEvent
  hanya dalam periode, sudah netto terhadap pembalikan. `saldo` per akun mengikuti saldo normal (aset/beban: debit-kredit,
  pendapatan: kredit-debit). `belumDiposting`: event `completed` tanpa posting aktif (tidak dibatasi periode).

`GET /api/keuangan/jurnal?dari=&sampai=&page=1&pageSize=20` (pageSize maks 100) ->
`{ "items": [jurnal seperti di atas + "event": {"id","judul"}|null], "total", "page", "pageSize" }`.
