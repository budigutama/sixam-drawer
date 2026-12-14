# Rencana: Riwayat event bisa dicari dan dilihat kembali (pencarian, paginasi, halaman detail event)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Perencana | perencana (agen); disimpan sesi utama |
| Rujukan | Peta fitur 3.1.8 dan 3.2 (event non-football); BR-16; FR-26, FR-27, FR-43. Melanjutkan sisa 3.1.8 yang dikecualikan di [rencana dokumentasi](2026-12-14-link-dokumentasi-event.md) ("pencarian riwayat dan halaman detail event") |
| Status persetujuan | **disetujui pemilik 2026-12-14: semua default Q1-Q12 ("yes approve")** |
| Branch | `feat/riwayat-event` dari `main` 53ddeec (PR B #27 sudah di-merge) |
| Migrasi | **Tidak ada.** Tidak ada tabel atau kolom baru. Indeks pencarian teks hanya opsional (Q9) |

## Tujuan

1. **Cari dan saring**: admin dan member bisa mencari event berdasarkan judul/jenis kegiatan, nama pemain peserta, rentang tanggal, waktu (sudah lewat / akan datang), jenis, dan status, lalu mengurutkan terbaru/terlama.
2. **Semua event bisa dibuka**: daftar event memakai paginasi, jadi event lama (lebih dari 20 terbaru) bisa dijangkau dari UI.
3. **Halaman detail event** `/events/:id` untuk admin dan member, dalam satu tampilan: info event (tanggal, jenis, status, HTM, nilai poin, kuota, batas daftar, catatan), peserta (kehadiran hanya setelah dikonfirmasi), tim, jadwal dan skor, rekap statistik per pemain (gol, assist, kartu) dan MOTM, link dokumentasi.
4. Privasi tetap seperti sekarang: event `draft` tidak terlihat member; `noHp` tidak dikirim ke non-admin; `hadir` disembunyikan sebelum konfirmasi; field bayar, catatan, dan pot per event hanya untuk admin.

Di luar lingkup: statistik lintas event (top skor sepanjang masa atau per musim, Q10); ekspor CSV/PDF; pencarian teks penuh atau fuzzy; perubahan pada halaman Tim/Pertandingan/Dokumentasi selain menambah tautan; pengacakan generik (`ResultsPage.jsx`, `ConfigPage.jsx`); perubahan skema.

## Ringkasan kebutuhan dan batasan

| No | Kebutuhan / batasan |
| --- | --- |
| K1 | Berlaku untuk event `football` dan `non_football` (FR-43) |
| K2 | Tanpa migrasi; tidak ada kolom baru di tabel lama (pelajaran P2022) |
| K3 | Tanpa route baru: pencarian lewat parameter tambahan di `GET /api/events`; halaman detail memakai endpoint baca yang sudah ada |
| K4 | Aturan privasi di server tidak dilonggarkan; frontend tidak menampilkan data yang memang tidak dikirim |
| K5 | Event `draft` tidak pernah muncul untuk member lewat filter apa pun |
| K6 | Pencarian nama pemain hanya mencocokkan `nama`, tidak pernah `noHp` (mencegah menebak nomor HP lewat hasil pencarian) |
| K7 | Bentuk respons `GET /api/events` tetap `{ events, pagination: { total, limit, offset } }`, jadi pemanggil lama tidak rusak |

## Temuan kode yang mendasari rencana

| No | Temuan | Lokasi | Akibat |
| --- | --- | --- | --- |
| 1 | `getAllEvents` sudah mendukung `status`, `jenis`, `limit` (default 20, maks. 100, `clampInt`), `offset`, dan mengembalikan `pagination.total`. Non-admin otomatis `NOT status draft`. Tidak ada filter teks atau tanggal | `backend/services/eventService.js` 33-34, 327-380 | Cukup diperluas; validasi parameter mengikuti pola `status`/`jenis` (`typeof === 'string'`, selain itu 400) |
| 2 | Urutan hanya `orderBy: { tglEvent: 'desc' }`, tanpa pemutus seri | `eventService.js` ~365 | Paginasi offset tidak stabil bila dua event punya `tglEvent` sama. Tambah `id` sebagai urutan kedua |
| 3 | Frontend `fetchEvents` hanya mengirim `status`/`jenis`, tidak mengirim `limit`/`offset`, dan mengabaikan `pagination` (dicek ulang sesi utama) | `frontend/src/EventManagementPage.jsx` 828-840 | **Hanya 20 event terbaru yang pernah tampil**; event yang lebih lama tidak bisa dibuka dari UI. Ini celah utama "dilihat kembali" |
| 4 | Filter di UI disimpan di state lokal, tidak di URL | `EventManagementPage.jsx` | Tombol Kembali dari halaman detail menghilangkan hasil pencarian. Usul: simpan di query string (`useSearchParams`) |
| 5 | `getEventById` memuat `participants` (dengan `player: true`) dan `teams`; `pot` hanya untuk admin. Route membungkus dengan `eventForViewer`: membuang `ADMIN_ONLY_PARTICIPANT_FIELDS`, `kehadiranDikonfirmasiOleh`, `hadir` sebelum konfirmasi, dan `noHp` | `eventService.js` 387-457; `services/attendancePrivacy.js`; `services/playerPrivacy.js`; `server.js` | Halaman detail cukup memanggil `GET /api/events/:id` untuk info, peserta, dan tim. Privasinya sudah teruji (`attendancePrivacy.test.js`, `participantPrivacyGuard.test.js`) |
| 6 | `player: true` di peserta ikut mengirim `skillPot`, `tglBergabung`, dan `isActive` pemain lain ke member (hanya `noHp` yang dibuang) | `eventService.js`; `playerPrivacy.js` | Perilaku lama, bukan dari fitur ini. Halaman detail tidak menampilkan `skillPot` ke member (Q7); pengetatan API di luar lingkup, dicatat untuk reviewer |
| 7 | `GET /api/events/:id/pertandingan` memberi bentuk sama untuk admin dan member: `tim`, `pertandingan` (jadwal, status, skor, kejadian), `rekapPemain`, `motm`; data pemain hanya `{ id, nama }`; draft 404 | `backend/services/pertandinganService.js` 600-690 | Bagian jadwal/skor/statistik/MOTM cukup memakai endpoint ini |
| 8 | `GET /api/events/:id/dokumentasi` (`memberOnly`, draft 404), komponen `DokumentasiList` diekspor | `dokumentasiService.js`; `frontend/src/EventDocsPage.jsx` | Dipakai ulang di halaman detail |
| 9 | Belum ada route frontend `/events/:id`; yang ada `/events/:id/tim`, `/pertandingan`, `/dokumentasi` | `frontend/src/App.jsx` | Route baru `/events/:id` (`ProtectedRoute` tanpa `adminOnly`) |
| 10 | Profil Saya menampilkan riwayat event milik sendiri dengan tautan Lihat tim / Pertandingan / Dokumentasi, tanpa halaman detail | `frontend/src/ProfilePage.jsx`; `backend/services/memberService.js` | Tambah tautan "Detail" (event bukan draft) |
| 11 | `ResultsPage.jsx` hanya untuk pengacakan generik (admin) | `frontend/src/ResultsPage.jsx` | Tidak disentuh |
| 12 | Indeks `events`: `tglEvent`, `status`, `jenis`; tidak ada indeks pada `judul` | `backend/prisma/schema.prisma` | `ILIKE '%...%'` memindai tabel; untuk ratusan event masih cepat. Indeks trigram hanya opsional (Q9) |
| 13 | Express 5 membaca key query yang berulang (`?q=a&q=b`) sebagai array | `server.js` (query parser bawaan) | Parameter baru wajib menolak non-string dengan 400, sama seperti `status`/`jenis` |
| 14 | Neon branch `dev` terakhir P1001 | catatan rencana sebelumnya | Perilaku `contains`/`insensitive` (wildcard `%`/`_`, huruf non-ASCII) harus dibuktikan di DB dev bila terjangkau; tes mock tidak bisa membuktikannya |

## Aturan bisnis (R1-R12)

| No | Aturan |
| --- | --- |
| R1 | `q` (opsional): string, di-trim; kosong = diabaikan; maks. 100 karakter setelah trim; cocok bila `judul` **atau** `jenisKegiatan` mengandung `q` (tidak peka huruf besar). Bukan string -> 400 |
| R2 | `pemain` (opsional, Q3): string, di-trim; kosong = diabaikan; maks. 60 karakter; cocok bila ada peserta event yang `player.nama`-nya mengandung teks itu (tidak peka huruf besar). Hanya `nama`, tidak pernah `noHp` (K6). Bukan string -> 400 |
| R3 | `dari`/`sampai` (opsional): format `YYYY-MM-DD` dan tanggal kalender yang valid. Ditafsirkan sebagai tanggal WIB (+07:00): `tglEvent >= dari 00:00 WIB` dan `tglEvent < (sampai + 1 hari) 00:00 WIB` (inklusif). `dari > sampai`, format salah, atau tanggal tidak ada (mis. `2026-02-30`) -> 400 |
| R4 | `waktu` (opsional, Q4): `lalu` = `tglEvent < now`; `akan` = `tglEvent >= now`; nilai lain -> 400. Boleh digabung dengan `dari`/`sampai` (semua syarat harus terpenuhi) |
| R5 | `urut` (opsional): `terbaru` (default; `tglEvent desc, id desc`) atau `terlama` (`tglEvent asc, id asc`); nilai lain -> 400 |
| R6 | `status`, `jenis`, `limit`, `offset`: perilaku lama tidak berubah (limit 1..100, default 20) |
| R7 | Semua syarat digabung dengan `AND` (daftar `where.AND`), termasuk syarat `NOT draft` untuk non-admin. Tidak ada kombinasi filter yang membuat draft lolos ke member |
| R8 | `findMany` dan `count` memakai `where` yang sama, jadi `pagination.total` sesuai filter |
| R9 | Respons tetap melewati `eventListForViewer` (privasi lama). Tidak ada data peserta di respons daftar meskipun memakai filter `pemain` |
| R10 | Halaman detail: member membuka event draft -> tampil "Event tidak ditemukan" (server 404). Bagian Tim, Jadwal & Skor, dan Statistik hanya untuk football; non-football menampilkan info, peserta, dan dokumentasi |
| R11 | Halaman detail hanya membaca. Ubah data tetap di halaman/modal yang sudah ada (Edit, Kelola Peserta, Kehadiran, Drawing, Pertandingan, Dokumentasi), yang ditautkan dari halaman detail untuk admin |
| R12 | Peserta di halaman detail: nama, posisi (football), kehadiran (hanya setelah `kehadiranDikonfirmasiPada`). Admin juga melihat kolom "Sudah bayar" dan ringkasan x/y (baca saja, Q6). `skillPot`/pot tidak ditampilkan ke member (Q7) |

## Endpoint

Tidak ada route baru. Satu endpoint lama diperluas, sisanya dipakai apa adanya.

| No | Method | Path | Akses | Perubahan | Respons | Galat baru |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/api/events` | `memberOnly` (ada) | Parameter baru `q`, `pemain`, `dari`, `sampai`, `waktu`, `urut`; urutan kedua `id` | `{ events, pagination }` (tetap) | 400 untuk parameter tidak valid |
| 2 | GET | `/api/events/:id` | `memberOnly` (ada) | Tidak berubah | event + peserta + `teams` (disaring `eventForViewer`) | - |
| 3 | GET | `/api/events/:id/pertandingan` | `memberOnly` (ada) | Tidak berubah | ringkasan F5b | - |
| 4 | GET | `/api/events/:id/dokumentasi` | `memberOnly` (ada) | Tidak berubah | daftar link | - |

Pesan galat bahasa Inggris (konstanta di `eventService.js`), diterjemahkan di `frontend/src/api.js`:

| Kunci | Pesan | Terjemahan |
| --- | --- | --- |
| `Q_INVALID` | q must be text of at most 100 characters. | Kata kunci maksimal 100 karakter. |
| `PEMAIN_INVALID` | pemain must be text of at most 60 characters. | Nama pemain maksimal 60 karakter. |
| `TANGGAL_INVALID` | dari and sampai must be valid dates (YYYY-MM-DD). | Tanggal tidak valid. |
| `RENTANG_INVALID` | dari must be on or before sampai. | Tanggal "dari" harus sebelum atau sama dengan "sampai". |
| `WAKTU_INVALID` | waktu must be one of: lalu, akan | Pilihan waktu tidak valid. |
| `URUT_INVALID` | urut must be one of: terbaru, terlama | Pilihan urutan tidak valid. |

Karena tidak ada route baru, tabel `ROUTES` di `accessControl.test.js` tidak wajib berubah. Usul: tambah satu baris `GET /api/events?q=x` (member) sebagai penjaga.

## Frontend

1. **`api.js`**: helper `cariEvent(params)` (membangun query dari objek dan memanggil `apiJson`), terjemahan 6 pesan baru, helper tanggal WIB bila belum ada di `format.js`.
2. **`EventManagementPage.jsx` (daftar)**:
   - Panel Filter diperluas: input "Cari judul/kegiatan", "Nama pemain" (Q3), Dari, Sampai, Waktu (Semua / Akan datang / Sudah lewat), Urutan (Terbaru / Terlama), ditambah Status dan Jenis yang sudah ada. Tombol "Cari" (juga Enter) dan "Reset"; tanpa pencarian per ketikan (Q5).
   - Filter dan halaman disimpan di query string URL (`useSearchParams`), jadi kembali dari halaman detail mempertahankan hasil dan tautan pencarian bisa dibagikan.
   - Paginasi 20 per halaman: "Sebelumnya / Berikutnya", "Halaman x dari y", "z event ditemukan". Setelah hapus atau ubah event, halaman saat ini dimuat ulang (mundur satu halaman bila jadi kosong).
   - Kosong: "Tidak ada event yang cocok." (bila ada filter), selain itu pesan lama.
   - Tombol "Detail" di setiap kartu event (semua peran).
3. **`EventDetailPage.jsx` (baru)** di `/events/:id`:
   - Memuat `GET /events/:id`, `GET /events/:id/dokumentasi`, dan (football dengan tim) `GET /events/:id/pertandingan` lewat `Promise.allSettled`. Bagian yang gagal menampilkan pesan sendiri tanpa menggagalkan halaman; event 404 menampilkan "Event tidak ditemukan".
   - Bagian: Info, Peserta, Tim, Jadwal & Skor, Statistik pemain + MOTM, Dokumentasi (`DokumentasiList` dipakai ulang). Admin mendapat tombol ke halaman kelola yang terkait.
   - Bagian jadwal/skor/statistik memakai komponen baca-saja baru `RingkasanPertandingan.jsx`; `EventMatchesPage.jsx` tidak diubah (menghindari regresi), kecuali reviewer menyarankan ekstraksi.
   - Semua teks dirender sebagai teks (tanpa `dangerouslySetInnerHTML`); link dokumentasi tetap lewat aturan keamanan `DokumentasiList`.
4. **Tautan**: "Detail" di kolom Aksi riwayat `ProfilePage.jsx` (event bukan draft); "Ringkasan event" di `EventTeamsPage.jsx`, `EventMatchesPage.jsx`, `EventDocsPage.jsx` di samping "Kembali ke daftar event".
5. **`App.jsx`**: route `/events/:id`. **`App.css`**: tata letak responsif untuk panel filter, paginasi, dan halaman detail.
6. Lint dan build; salin `frontend/dist/*` ke `backend/public/` **sekali di akhir** (T5); asset lama dihapus dengan `git rm`.

## Tes

| Lapisan | File | Isi minimal |
| --- | --- | --- |
| Unit / service mock | `backend/tests/eventSearch.test.js` (baru) | Bentuk `where` untuk tiap parameter dan kombinasinya; `AND` dengan `NOT draft` untuk member (`q`, `pemain`, `status=draft` tidak pernah mengembalikan draft); `pemain` hanya menyentuh `player.nama`; `dari`/`sampai` batas WIB (00:00 dan 23:59 WIB, pergantian hari UTC); `dari > sampai`; tanggal tidak ada; `waktu` dengan waktu palsu; `urut` dan pemutus seri `id`; `count` memakai `where` yang sama; validasi (array, non-string, 100 vs 101, 60 vs 61, kosong/spasi = diabaikan) |
| Regresi | `backend/tests/eventServiceF3.test.js` | Tetap lulus; sesuaikan ekspektasi `orderBy` bila memeriksa bentuk persis |
| Akses | `backend/tests/accessControl.test.js` | Opsional: baris `GET /api/events?q=x` member |
| Celah | `backend/tests/eventSearchGaps.test.js` (penguji) | Query jahat (`__proto__`, `q[]`, objek bersarang `q[a]=1`, string sangat panjang, karakter kontrol, `%`, `_`, `\`, unicode/emoji); draft tidak bocor lewat kombinasi apa pun; respons daftar tanpa `noHp`, tanpa data peserta, tanpa field admin untuk member; tidak pernah 500 |
| DB dev | skrip di luar repo, data dummy "Uji Riwayat" | `%`/`_` diperlakukan literal oleh `contains`; `insensitive` pada huruf non-ASCII; batas tanggal WIB; total paginasi; data dibersihkan. Terblokir bila Neon `dev` masih P1001 (dicatat, bukan pengganti DB lain) |
| Frontend | - | lint, build, salin ke `backend/public/`; uji browser admin dan member (lihat Kriteria selesai) |

## Tugas

| # | Tugas | Agen | File | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Perluas `getAllEvents`: parameter `q`, `pemain`, `dari`, `sampai`, `waktu`, `urut`, validasi + pesan, `where.AND`, `orderBy` dengan `id`. Route tidak berubah | api-dev | `backend/services/eventService.js`, `backend/tests/eventSearch.test.js` (baru), penyesuaian `backend/tests/eventServiceF3.test.js`, opsional `backend/tests/accessControl.test.js` | `npm test` |
| T2 | Tes celah pencarian dan privasi daftar | penguji | `backend/tests/eventSearchGaps.test.js` (baru) | `npm test` |
| T3 | Daftar event: panel pencarian, filter di URL, paginasi, tombol Detail, `cariEvent` + terjemahan | web-dev | `frontend/src/EventManagementPage.jsx`, `frontend/src/api.js`, `frontend/src/format.js` (bila perlu), `frontend/src/App.css` | lint, build; uji: event ke-21 dan seterusnya terlihat lewat halaman 2; filter bertahan setelah Kembali |
| T4 | Halaman detail (Info, Peserta, Tim, Dokumentasi) + route | web-dev | `frontend/src/EventDetailPage.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/App.css` | lint, build; uji admin/member, event draft untuk member, event non-football |
| T5 | Bagian Jadwal & Skor + Statistik + MOTM (komponen baca-saja), tautan "Detail"/"Ringkasan event" dari Profil dan halaman Tim/Pertandingan/Dokumentasi, salin build | web-dev | `frontend/src/RingkasanPertandingan.jsx` (baru), `EventDetailPage.jsx`, `ProfilePage.jsx`, `EventTeamsPage.jsx`, `EventMatchesPage.jsx` (hanya tautan), `EventDocsPage.jsx` (hanya tautan), `backend/public/` | lint, build, uji browser |
| T6 | Review (privasi, draft, validasi, paginasi, aksesibilitas UI, tidak ada `fetch` langsung) | reviewer | baca saja | laporan |
| T7 | Dokumentasi per tugas: rencana, BRD BR-16, FSD FR-26/27/43, log progres, PER-FITUR 3.1.8; usulan pembaruan CLAUDE.md (3.1.8 dan modul 3 ke [ada], catatan parameter `GET /api/events`, Q12) **diajukan ke pemilik, tidak diubah agen** | dokumentator | `docs/` | - |

Urutan: T1 -> T2 dan T3 paralel (T3 cukup memakai kontrak parameter di rencana ini) -> T4 -> T5 -> T6 -> perbaikan -> T7 penutup -> PR. Dokumentator dipanggil setelah tiap tugas. T4 tidak bergantung pada T1 (memakai endpoint lama), jadi boleh dimulai paralel dengan T1.

## File yang berubah (ringkas)

- Backend: `backend/services/eventService.js`; tes `backend/tests/eventSearch.test.js` (baru), `backend/tests/eventSearchGaps.test.js` (baru), `backend/tests/eventServiceF3.test.js`, opsional `backend/tests/accessControl.test.js`.
- Frontend: `frontend/src/api.js`, `EventManagementPage.jsx`, `EventDetailPage.jsx` (baru), `RingkasanPertandingan.jsx` (baru), `App.jsx`, `App.css`, `ProfilePage.jsx`, tautan di `EventTeamsPage.jsx`, `EventMatchesPage.jsx`, `EventDocsPage.jsx`, opsional `format.js`; build di `backend/public/`.
- Tidak disentuh: `backend/prisma/schema.prisma`, migrasi, `server.js` (tidak ada route baru), `attendancePrivacy.js`, `playerPrivacy.js`, `pertandinganService.js`, `dokumentasiService.js`, `memberService.js`, `ResultsPage.jsx`, `ConfigPage.jsx`, `vercel.json`, `render.yaml`, `main.go`.

## Kriteria selesai

1. Admin dan member bisa mencari event dengan judul/kegiatan, nama pemain (bila Q3 disetujui), rentang tanggal, waktu, jenis, dan status, lalu mengurutkan terbaru/terlama.
2. Semua event bisa dijangkau lewat paginasi; total sesuai filter; urutan stabil antar halaman.
3. Halaman `/events/:id` menampilkan info, peserta, tim, jadwal, skor, statistik, MOTM, dan dokumentasi (football), atau info, peserta, dan dokumentasi (non-football). Dibuka dari kartu event, Profil Saya, dan halaman Tim/Pertandingan/Dokumentasi.
4. Member tidak pernah melihat event draft, `noHp`, field bayar/catatan/pot orang lain, atau `hadir` sebelum konfirmasi; dibuktikan tes backend yang ada ditambah T2.
5. `npm test` lulus; `npm run lint` dan `npm run build` frontend lulus; build disalin ke `backend/public/`; uji browser admin dan member (desktop dan layar sempit).

## Syarat merge

1. Tidak ada migrasi baru. Tetap cek log build Production: `vercel-build` hanya menerapkan migrasi yang memang tertunda dari PR sebelumnya; tidak ada migrasi dari PR ini.
2. Uji DB dev untuk perilaku `contains` (temuan 14), atau dicatat terblokir P1001 dan disetujui pemilik.
3. Tes, lint, dan build lulus; uji browser admin dan member.
4. Rollback cukup revert kode (tidak ada perubahan data atau skema).
5. Status Render dicek seperti biasa.
6. Agen tidak merge PR dan tidak push ke `main`.

## Risiko

1. **Skema dan data**: tidak ada; risiko deploy rendah. Rollback dengan revert kode.
2. **Kebocoran draft**: filter baru yang ditulis sebagai `OR` di tingkat atas bisa mengalahkan syarat `NOT draft`. Mitigasi R7 (`where.AND`) dan tes T1/T2 untuk setiap kombinasi.
3. **Privasi pencarian pemain**: filter `pemain` membuka cara baru menanyakan "event mana yang diikuti X". Daftar peserta event non-draft memang sudah terlihat oleh member, jadi tidak ada data baru yang terbuka; pencocokan hanya pada `nama` (K6). Q3 meminta keputusan pemilik.
4. **Wildcard dan kinerja**: `%`/`_` di `q` harus diperlakukan literal (diverifikasi di DB dev; bila Prisma tidak meng-escape, escape manual di service). `ILIKE` tanpa indeks memindai `events` dan, untuk `pemain`, join ke `event_participants`/`players`; aman untuk ratusan event. Indeks trigram opsional (Q9) memerlukan `CREATE EXTENSION pg_trgm` dan migrasi; tidak diusulkan sekarang.
5. **Zona waktu**: `tglEvent` disimpan UTC; batas tanggal harus WIB agar event pukul 06.00 WIB tidak jatuh ke hari sebelumnya. Dites di T1.
6. **Perubahan urutan**: pemutus seri `id` sedikit mengubah urutan event bertanggal sama di daftar lama (tidak berbahaya).
7. **Data yang sudah terkirim ke member**: `skillPot` pemain lain sudah terkirim lewat `player: true` (temuan 6). Fitur ini tidak memperburuknya dan tidak menampilkannya ke member; pengetatan API dicatat sebagai tindak lanjut terpisah.
8. **Beban halaman detail**: 2-3 permintaan paralel per buka halaman; bagian yang gagal tidak menjatuhkan halaman.
9. **Konflik kode**: `EventManagementPage.jsx` dan `api.js` sering berubah; dikerjakan setelah PR B di `main` (sudah).

## Pertanyaan untuk pemilik (default usulan)

| No | Pertanyaan | Default usulan |
| --- | --- | --- |
| Q1 | Kolom yang dicari oleh kata kunci? | `judul` dan `jenisKegiatan`; `notes` tidak ikut |
| Q2 | Pencarian dan filter juga untuk member, bukan hanya admin? | Ya; member tetap tidak melihat draft |
| Q3 | Boleh mencari event berdasarkan nama pemain peserta? Untuk siapa? | Ya, untuk admin dan member, hanya mencocokkan `nama` (peserta event non-draft memang sudah terlihat member) |
| Q4 | Pilihan cepat "Akan datang / Sudah lewat"? | Ya (`waktu=akan/lalu`), di samping rentang tanggal |
| Q5 | Cara mencari: tombol "Cari" atau langsung saat mengetik? | Tombol "Cari" + Enter (lebih sedikit permintaan ke server) |
| Q6 | Status bayar di halaman detail? | Admin: kolom "Sudah bayar" + ringkasan x/y (baca saja). Member: tidak ditampilkan di detail (status milik sendiri tetap di Profil Saya) |
| Q7 | Tampilkan skill pot pemain di halaman detail? | Tidak untuk member; admin melihat pot efektif di bagian Tim seperti di halaman Drawing |
| Q8 | Alamat halaman detail? | `/events/:id` |
| Q9 | Perlu indeks pencarian teks (pg_trgm) sekarang? | Tidak; jumlah event masih kecil. Dipertimbangkan ulang bila daftar terasa lambat |
| Q10 | Statistik lintas event (top skor/assist/MOTM sepanjang masa atau per musim) ikut di sini? | Tidak; rencana terpisah. Di sini hanya statistik per event |
| Q11 | Branch | `feat/riwayat-event` dari `main` 53ddeec (sudah dibuat) |
| Q12 | Di CLAUDE.md, modul 2 "Manajemen member" masih [sebagian] padahal 2.1-2.5 semuanya [ada]. Ubah ke [ada]? Lalu setelah fitur ini selesai, 3.1.8 dan modul 3 ke [ada]? | Ya untuk keduanya; perubahan dilakukan sesi utama setelah persetujuan |

## Checklist progres

- [x] Persetujuan pemilik (Q1-Q12)
- [x] Branch `feat/riwayat-event` dibuat dari `main` 53ddeec
- [x] T1 backend pencarian + tes (api-dev) — 2026-12-14, belum di-commit
- [x] T2 tes celah (penguji) — 2026-12-14; temuan bug tahun 0000/9999 diperbaiki sesi utama
- [x] T3 daftar event: pencarian + paginasi (web-dev) — 2026-12-14
- [x] T4 halaman detail: info, peserta, tim, dokumentasi (web-dev) — 2026-12-14
- [x] T5 jadwal/skor/statistik + tautan + salin build (web-dev) — 2026-12-14 (build `index-nhNzDZIJ.js`, `index-BdK1IFc0.css`)
  - [ ] Uji browser admin + member
- [ ] Uji DB dev perilaku `contains` / `escapeLike` (Neon `dev` masih P1001; syarat merge)
- [x] T6 review + perbaikan (reviewer, perbaikan oleh web-dev) — 2026-12-14, tanpa temuan wajib
- [ ] T7 dokumentasi (dokumentator) — dicatat per tugas s.d. T6 (2026-12-14); penutup saat PR/merge
- [ ] Usulan pembaruan `CLAUDE.md` 3.1.8 dan modul 3 -> [ada] (sudah disetujui lewat Q12; diterapkan sesi utama saat PR)
- [ ] Commit + PR (agen tidak merge)

## Hasil pengerjaan (2026-12-14, branch `feat/riwayat-event`, belum di-commit)

| Tugas | Agen | Hasil | File |
| --- | --- | --- | --- |
| T1 | api-dev | `GET /api/events` menerima `q` (maks. 100, `judul`/`jenisKegiatan`), `pemain` (maks. 60, hanya `player.nama`), `dari`/`sampai` (`YYYY-MM-DD` WIB, `sampai` inklusif), `waktu` (`lalu`/`akan`), `urut` (`terbaru`/`terlama`, pemutus seri `id`). Fungsi `buildEventListQuery`: semua syarat di `where.AND`, non-admin selalu `NOT draft`, `count` memakai `where` yang sama. `escapeLike` meng-escape `\`, `%`, `_` secara manual (bukti scan binary Prisma 5.22: tidak ada `ESCAPE` pada `ILIKE` PostgreSQL). Karakter NUL ditolak 400 | `backend/services/eventService.js`, `backend/tests/eventSearch.test.js` (baru, 80 tes), `backend/tests/eventServiceF3.test.js` (bentuk `AND`), `backend/tests/accessControl.test.js` (baris `ROUTES` `/api/events?q=x`) |
| T2 | penguji | 147 tes: parameter ganda/kurung, 15 probe kebocoran draft, wildcard literal end-to-end dengan evaluator Prisma palsu, `noHp`, tanggal, paging, uji acak 500 kombinasi. **Bug**: tahun 0000/9999 lolos validasi tetapi menghasilkan ISO bukan 4 digit yang tidak bisa dikirim ke Prisma. Diperbaiki sesi utama: tahun dibatasi 1900-2999 (`TANGGAL_INVALID`) | `backend/tests/eventSearchGaps.test.js` (baru), `backend/services/eventService.js` |
| T3 | web-dev | Panel pencarian + paging 20/halaman, `cariEvent` di `api.js`, filter di URL (`useSearchParams`, parameter `hal`), `AbortController` untuk race condition, terjemahan 6 pesan galat | `frontend/src/EventManagementPage.jsx`, `frontend/src/api.js`, `frontend/src/App.css` |
| T4 + T5 | web-dev | Halaman `/events/:id` (`EventDetailPage.jsx`, `RingkasanPertandingan.jsx`), `getEventDetail` di `api.js`, tautan Detail di kartu event dan Profil Saya, "Ringkasan event" di halaman Tim/Pertandingan/Dokumentasi. Kolom bayar dan pot hanya admin; kehadiran hanya setelah konfirmasi; draft -> "Event tidak ditemukan"; `kembaliKe` hanya `/profile` atau `/events?...` | `frontend/src/EventDetailPage.jsx` (baru), `frontend/src/RingkasanPertandingan.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/api.js`, `frontend/src/ProfilePage.jsx`, `frontend/src/EventTeamsPage.jsx`, `frontend/src/EventMatchesPage.jsx`, `frontend/src/EventDocsPage.jsx`, `frontend/src/App.css`, `backend/public/` |
| T6 | reviewer (+ web-dev) | Tanpa temuan wajib. Diperbaiki: dropdown tidak lagi kembali diam-diam saat isian lain tidak valid (pesan menunjuk isian, `aria-invalid`); tanggal di daftar dan detail memakai WIB; `role` status/alert untuk pesan memuat/galat; `hal` di luar jangkauan dialihkan | frontend (lihat T3-T5) |

Tes / lint / build: backend 40 file, 3540 tes lulus (satu tes lama `loginRateLimit` sempat flaky 5091 ms > batas 5000 ms di satu run, lulus di run lain). Frontend lint dan build lulus; build disalin ke `backend/public/` (`index-nhNzDZIJ.js`, `index-BdK1IFc0.css`). Tidak ada migrasi dan tidak ada route baru.

Catatan terbuka dari review T6:

1. Verifikasi `escapeLike` untuk `%`, `_`, `\` di DB dev (**syarat merge**; Neon `dev` masih P1001); pertimbangkan mengunci versi Prisma (kini `^5.22.0`) karena escape manual bergantung pada perilaku Prisma.
2. Masalah lama (bukan dari fitur ini): `GET /api/events/:id` mengirim `skillPot`, `tglBergabung`, `isActive` pemain lain ke member (tidak ditampilkan halaman). Kandidat tugas terpisah.
3. `formatDateTime` di halaman lain masih memakai zona waktu browser.
4. `waktu`/`urut` tidak di-trim (konsisten dengan `status`/`jenis`).

Belum: uji browser (admin dan member), verifikasi DB dev, commit, PR.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-14 | Rencana dibuat (usulan, menunggu persetujuan) | perencana; disimpan sesi utama |
| 2026-12-14 | Disetujui pemilik dengan semua default Q1-Q12; modul 2 di CLAUDE.md diubah ke [ada] (Q12) | sesi utama |
| 2026-12-14 | T1-T6 selesai di branch (belum di-commit): checklist dicentang, bagian "Hasil pengerjaan" ditambah. Q12 juga mencakup 3.1.8 dan modul 3 -> [ada] di `CLAUDE.md` setelah fitur selesai (belum diubah; diusulkan saat PR) | dokumentator |
