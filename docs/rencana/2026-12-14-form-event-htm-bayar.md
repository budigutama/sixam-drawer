# Rencana: Form event tanpa Team Settings/Player Pots, HTM event, dan status bayar + catatan peserta

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-14 |
| Perencana | perencana (agen) |
| Rujukan | Permintaan pemilik 2026-12-14 (3 poin); Peta fitur 3.1.1, 3.1.4, 3.2.1; F5a drawing tim |
| Status persetujuan | **disetujui pemilik 2026-12-14: semua default Q1-Q16 ("lanjutkan")** |
| Branch | Usulan: bagian A `feat/htm-bayar-peserta`, bagian B `feat/drawing-pot-event`, keduanya dari `main` **setelah** PR `feat/rate-limit-login` di-merge (lihat Q13). Update 2026-12-14: T6 di `main` (PR #25 `64d4cfd`); `feat/htm-bayar-peserta` dibuat dari `64d4cfd`. Update 2026-12-14: bagian A di `main` (PR #26, commit `1e3c172`, merge `67753a6`); `feat/drawing-pot-event` dibuat dari `67753a6`. Update 2026-12-14: bagian B di `main` (PR #27, commit `f834982`, merge `53ddeec`) |
| Migrasi | Ya, **ALTER tabel lama** (beda dari K6 rencana sebelumnya, lihat Q12): A = `20261218090000_htm_pembayaran_peserta` (kolom baru di `events` dan `event_participants`); B = `20261219090000_pot_untuk_event` (satu kolom baru di `event_participants`). Keduanya setelah `20261217090000_login_attempts` |

## Permintaan pemilik

> untuk fitur buat event:
> 1. diawal tidak perlu isi bagian 'team setting' dan 'player pot'. team setting dan player pot dilakukan saat proses Drawing Tim. proses drawing tim sama seperti drawing existing, bedanya player potnya diisi dari peserta yang mendaftar
> 2. di data event tambahkan field biaya (HTM) harga tiket masuk.
> 3. tambahkan flagging di peserta sudah bayar/belum dan juga remark

## Tujuan

1. **(A1) HTM**: event (football dan non-football) punya field biaya/harga tiket masuk `htm` yang diisi admin dan terlihat oleh member sebelum mendaftar.
2. **(A2) Status bayar + catatan**: admin bisa menandai tiap peserta sudah/belum bayar dan menulis catatan (remark). Member hanya melihat status bayar **miliknya sendiri**.
3. **(B) Form event lebih ringkas**: bagian "Team Settings" dan "Player Pots" dihapus dari form buat/edit event. Pengaturan tim (jumlah tim, warna jersey) dan pot pemain dilakukan di halaman Drawing Tim (`/events/:id/tim`). Daftar pot di halaman itu terisi otomatis dari peserta terdaftar, dan admin bisa mengubah pot khusus untuk event itu tanpa mengubah `skillPot` master.

Di luar lingkup: pembayaran online/payment gateway, nominal yang dibayar per peserta (cicilan, diskon), bukti transfer, laporan keuangan, notifikasi, perubahan pengacakan generik (fitur 4, `ConfigPage.jsx` dan `/api/randomize`), kiper tetap per tim.

## Temuan kode yang mendasari rencana

| No | Temuan | Lokasi | Akibat |
| --- | --- | --- | --- |
| 1 | "Team Settings" (jumlah tim, #CLR, #GK) dan "Player Pots" (nama bebas per pot/posisi) di form event membaca dan menulis **config global** `GET/POST /api/config` (kunci `main`): `jumlah_tim`, `clr`, `gk`, `pots`. Saat simpan, event dikirim dengan `jumlahTim = config.jumlah_tim`, lalu **seluruh config global di-POST ulang** | `frontend/src/EventManagementPage.jsx` ~148-277, 495-599 | Bagian ini **tidak dipakai** drawing per event. Efek sampingnya, membuat/mengedit event football ikut menimpa config pengacakan generik (fitur 4, halaman `/` `ConfigPage.jsx`). Menghapusnya juga menghilangkan efek samping itu |
| 2 | Drawing per event (`randomizeEvent`) sudah mengambil pemain dari **peserta terdaftar** (`posisiUntukEvent`), pot dari `player.skillPot` (master), warna dari tabel `team_colors` aktif (`take: jumlahTim`, lalu diacak). `config.pots`/`clr`/`gk` tidak dipakai | `backend/services/randomizerService.js` 68-130, 188-196 | Maksud pemilik sebagian besar sudah ada di backend. Yang belum ada: admin memilih warna per tim, admin mengatur pot per event, dan tampilan pot/pengaturan tim di halaman drawing |
| 3 | `save-teams` sudah memvalidasi warna (1-30 karakter, unik, tidak peka huruf besar), `teamId`, posisi, dan pemain = peserta, setelah `lockEvent` | `randomizerService.js` 208-367 | Warna pilihan admin cukup diteruskan ke pratinjau; validasi simpan tidak perlu diubah |
| 4 | Kuota football = formasi x `jumlahTim` (`footballLayout`), dicek saat daftar dan di `updateEvent` (`assertPenguranganKuota`, 409 bila kapasitas turun di bawah peserta). `jumlahTim` divalidasi 2..10 di server, sedangkan input form lama `min="1"` | `registrationService.js`, `eventService.js` 235-240 | `jumlahTim` **tetap field event** dan wajib sebelum pendaftaran dibuka. Pindah ke bagian "Jenis & Pendaftaran" sebagai input biasa (Q1) |
| 5 | F5b A13: setelah event punya pertandingan, `jumlahTim`/`formasi` tidak bisa diubah (409) | `pertandinganService.assertBolehUbahEvent` | Ubah jumlah tim dari halaman drawing tunduk pada aturan yang sama |
| 6 | `getEventById` memakai `include: { participants: { include: { player: true } } }` (semua kolom). `GET /api/events/:id` dan `/participants` untuk member disaring `attendancePrivacy.participantForMember`, yang **membuang field lewat daftar hitam** (`ADMIN_ONLY_PARTICIPANT_FIELDS = hadirDitandaiPada, hadirDitandaiOleh`) | `backend/services/attendancePrivacy.js` 13-33; `eventService.js` 358-377 | **Risiko kebocoran**: kolom baru di `event_participants` otomatis terkirim ke member yang melihat daftar peserta, kecuali ditambahkan ke daftar hitam. Wajib dites |
| 7 | `GET /api/events` mengembalikan baris event utuh (`findMany` + `_count`); `lockEvent` membaca `tx.event.findUnique` (semua kolom) | `eventService.js` 325-341; `registrationService.js` 273-281 | Kolom baru di `events` ikut ke semua respons event (HTM memang boleh dilihat member). Bila kode baru jalan sebelum migrasi, **semua** query `prisma.event`/`eventParticipant` gagal (P2022), bukan hanya route baru |
| 8 | Hapus peserta admin dan batal daftar member menghapus baris `event_participants` (beserta penugasan tim) di transaksi + `lockEvent` | `registrationService.adminRemoveParticipant`, `cancelSelf` | Status bayar ikut hilang bersama baris. Perlu aturan untuk peserta yang sudah bayar (Q7, Q8) |
| 9 | `GET /api/me/profile` memakai `PROFILE_SELECT` eksplisit; `GET /api/events/:id/quota` mengembalikan `terdaftarSaya` | `memberService.js` 23-53; `registrationService.getQuota` 399-428 | Tempat aman untuk status bayar **milik sendiri** (select eksplisit, tidak bocor otomatis) |
| 10 | Validasi event: `eventServiceValidate` + `buildEventUpdateData` + `normalizeEventInput`; tes di `eventServiceF3.test.js` | `eventService.js` 84-289 | `htm` ditambahkan di sini |
| 11 | UI peserta admin: modal "Kelola Peserta" menampilkan nama, posisi, `Pot: skillPot`, badge "daftar sendiri", tombol Hapus | `EventManagementPage.jsx` 1145-1257 | Tempat checkbox "Sudah bayar" + catatan + ringkasan |
| 12 | `skillPot` master dibatasi 1..5 | `playerService.js` 219 | Pot per event memakai rentang sama |
| 13 | Branch `feat/rate-limit-login` (belum di-merge) membawa migrasi `20261217090000_login_attempts` dan mengubah `LoginPage.jsx`/`api.js` | git | Urutan migrasi dan konflik `api.js` (Q13) |
| 14 | Neon `dev` saat ini P1001 | - | Uji migrasi di DB dev mungkin tertunda; jangan uji ke DB lain |

Temuan 1, 2, dan 6 sudah dicek ulang oleh sesi utama terhadap kode.

## Dampak ke data dan fitur yang sudah ada

1. **Event lama**: `htm` = `NULL` (tampil "-", artinya belum diisi). Semua peserta lama `sudah_bayar = false`, `catatan = NULL`. Q4 menentukan apakah perlu tanda khusus untuk event lama yang sudah selesai.
2. **Config global** (`configs` kunci `main`, `backend/config.json`): tidak diubah dan tidak dihapus. Masih dipakai pengacakan generik di halaman `/` (`ConfigPage.jsx`, `POST /api/randomize`). Setelah perubahan ini, form event **berhenti** menulis config global, jadi isi config generik tidak lagi tertimpa saat admin menyimpan event.
3. **Drawing event lama**: tanpa pot per event (`pot_untuk_event = NULL`), pengacakan memakai `skillPot` master, sama seperti sekarang. Hasil tim tersimpan tidak berubah.
4. **Hasil tim tersimpan**: tidak dimigrasi. `team_assignments` tidak menyimpan pot.

## Model data

### Bagian A: migrasi `20261218090000_htm_pembayaran_peserta`

| Tabel | Kolom (SQL) | Prisma | Tipe | Batasan |
| --- | --- | --- | --- | --- |
| `events` | `htm` | `htm` | INT NULL | CHECK `htm IS NULL OR htm BETWEEN 0 AND 10000000` (rupiah, tanpa desimal). `NULL` = belum diisi, `0` = gratis (Q3) |
| `event_participants` | `sudah_bayar` | `sudahBayar` | BOOLEAN NOT NULL DEFAULT false | |
| `event_participants` | `catatan` | `catatan` | VARCHAR(200) NULL | CHECK `catatan IS NULL OR char_length(btrim(catatan)) BETWEEN 1 AND 200` |
| `event_participants` | `bayar_ditandai_pada` | `bayarDitandaiPada` | TIMESTAMP(3) NULL | diisi saat `sudahBayar` berubah |
| `event_participants` | `bayar_ditandai_oleh` | `bayarDitandaiOleh` | INT NULL | `users.id`, tanpa FK (pola `hadirDitandaiOleh`) |

### Bagian B: migrasi `20261219090000_pot_untuk_event`

| Tabel | Kolom (SQL) | Prisma | Tipe | Batasan |
| --- | --- | --- | --- | --- |
| `event_participants` | `pot_untuk_event` | `potUntukEvent` | INT NULL | CHECK `pot_untuk_event IS NULL OR pot_untuk_event BETWEEN 1 AND 5`. `NULL` = pakai `players.skill_pot` |

Pot efektif = `potUntukEvent ?? player.skillPot`.

### Aturan migrasi

1. SQL hanya `ALTER TABLE ... ADD COLUMN` (nullable atau ber-DEFAULT) + `ADD CONSTRAINT ... CHECK`. Tidak ada DROP/RENAME, tidak ada UPDATE data.
2. Dibuat dengan `npx prisma migrate dev --create-only` (atau `prisma migrate diff` offline bila DB dev tidak terjangkau), CHECK ditambah manual, folder **dipatok** ke nama di atas sebelum diterapkan/di-commit. Migrasi lama tidak diedit.
3. Diterapkan ke DB dev dengan `npx prisma migrate dev` (setelah `prisma migrate status` menunjukkan `login_attempts` sudah ada). Jangan `migrate deploy`, `db push`, atau `migrate reset`.
4. Semua kolom baru nullable atau ber-DEFAULT, jadi kode lama (rollback) tetap bisa insert/select.

## Aturan bisnis

### A. HTM (A1-A6)

| No | Aturan |
| --- | --- |
| A1 | `htm` opsional di create/update event, untuk kedua jenis. Terima bilangan bulat 0..10.000.000 atau string digit; `null`/`""` = `NULL`. Desimal, negatif, atau teks lain -> 400 `htm must be a whole number from 0 to 10000000 (or empty).` |
| A2 | Semua user login boleh melihat `htm` (event bukan draft untuk member). Tidak masuk daftar hitam privasi |
| A3 | `htm` boleh diubah kapan pun, termasuk setelah konfirmasi kehadiran dan `completed` (Q5). Mengubah `htm` tidak mengubah `sudahBayar` peserta |
| A4 | Tampil sebagai rupiah (`Intl.NumberFormat("id-ID")`, "Rp 50.000"); `0` -> "Gratis"; `NULL` -> "-" |
| A5 | Ditampilkan di: form event, kartu event, panel daftar member (sebelum tombol daftar), Profil Saya (riwayat event, Q10) |
| A6 | Tidak ada field HTM di pengacakan generik |

### A. Status bayar dan catatan (A7-A16)

| No | Aturan |
| --- | --- |
| A7 | Hanya admin yang mengubah `sudahBayar`/`catatan` (`adminOnly`); member -> 403 |
| A8 | Berlaku untuk peserta event football dan non-football. Boleh diisi walaupun `htm` NULL/0 (tidak divalidasi silang) |
| A9 | `sudahBayar`: boolean ketat (bukan "true"/1). `catatan`: string, di-trim, kosong = `null`, maks. 200 karakter, tanpa karakter kontrol (newline boleh, Q9); hanya teks |
| A10 | Saat `sudahBayar` berubah: `bayarDitandaiPada = now()`, `bayarDitandaiOleh = admin.id`. Mengubah catatan saja tidak mengubah keduanya |
| A11 | Tulis di `$transaction(..., TX_OPTIONS)` dengan `lockEvent` dulu; `participantId` harus milik event di URL, kalau tidak 404; id tidak valid atau > 2147483647 -> 404 |
| A12 | **Tidak** terkunci oleh konfirmasi kehadiran maupun status `completed` (pembayaran sering dilunasi setelah event; Q6) |
| A13 | Privasi: `sudahBayar`, `catatan`, `bayarDitandaiPada`, `bayarDitandaiOleh` masuk `ADMIN_ONLY_PARTICIPANT_FIELDS`, jadi tidak terkirim ke member di `GET /api/events/:id`, `GET /api/events/:id/participants`, dan respons daftar. Member melihat `sudahBayar` **miliknya sendiri** lewat `GET /api/me/profile` (field di riwayat event) dan `GET /api/events/:id/quota` (`terdaftarSaya.sudahBayar`). `catatan` hanya untuk admin (Q9) |
| A14 | Batal daftar member saat `sudahBayar = true` -> 409 `Your payment is already recorded; contact the admin to cancel.` (Q7) |
| A15 | Hapus peserta oleh admin saat `sudahBayar = true` tetap boleh (admin yang mengurus pengembalian dana), tetapi UI menampilkan konfirmasi khusus "Peserta ini sudah bayar..." (Q8). Status bayar ikut terhapus bersama baris |
| A16 | Endpoint baru tidak mengubah validasi `save-teams`, poin, atau kuota |

### B. Form event dan Drawing Tim (B1-B10)

| No | Aturan |
| --- | --- |
| B1 | Form event (football): hapus bagian "Team Settings" dan "Player Pots", hapus pemuatan dan penyimpanan `GET/POST /api/config` dari form. Tambah input "Jumlah Tim *" (2..10, sama dengan server) di samping Formasi. Default event baru: 2 (Q2) |
| B2 | Tombol "Simpan & Drawing tim" tetap: simpan event lalu buka `/events/:id/tim` |
| B3 | Halaman Drawing Tim (admin, football) mendapat bagian **"Pengaturan Tim"**: jumlah tim (disimpan lewat `PUT /api/events/:id` `{ jumlahTim }`, tunduk pada validasi 2..10, `assertPenguranganKuota`, dan A13 F5b) dan **warna jersey per tim** (dropdown dari `GET /api/config/colors` aktif; default = urutan `displayOrder`) |
| B4 | Warna tidak disimpan di event. Dikirim ke `POST /api/events/:id/randomize` sebagai `{ warna?: string[] }`. Bila ada: panjang = `jumlahTim`, tiap item string 1..30 setelah trim, unik (tidak peka huruf besar), dan harus nama warna aktif di `team_colors` -> selain itu 400. Bila tidak dikirim: perilaku lama (warna aktif diacak). Warna diberikan berurutan ke tim 1..n (pemain tetap diacak) |
| B5 | Bagian **"Pot Pemain"** di halaman drawing: tabel peserta terdaftar per posisi (`posisiUntukEvent`), kolom pot efektif yang bisa diubah (1..5, atau "ikut master"). Prefill dari `potUntukEvent ?? skillPot`. Peserta tanpa posisi valid ditampilkan terpisah (akan jadi cadangan) |
| B6 | Pot per event disimpan di `event_participants.pot_untuk_event` lewat `PUT /api/events/:id/pot` (bulk). **Tidak** mengubah `players.skill_pot` (Q11) |
| B7 | `randomizeEvent` memakai pot efektif untuk `distributeByPot`. `publicPlayer` menambah `pot` (efektif) dan tetap mengirim `skillPot` |
| B8 | Ubah pot boleh kapan saja oleh admin (hanya berpengaruh pada drawing berikutnya); tidak terkunci konfirmasi kehadiran. Saat event sudah punya pertandingan, drawing tetap diblokir oleh A15 F5b, jadi UI menonaktifkan edit pot dengan pesan yang sama |
| B9 | `potUntukEvent` masuk `ADMIN_ONLY_PARTICIPANT_FIELDS` (member tidak melihat penyesuaian pot). Respons tim tersimpan (`GET /api/events/:id/teams`, `save-teams`) menambah `pot` efektif **hanya untuk admin**; `skillPot` tetap seperti sekarang |
| B10 | Halaman `/` (pengacakan generik, `ConfigPage.jsx`) dan `POST /api/randomize` tidak diubah |

## Endpoint

Pesan galat bahasa Inggris di `MSG` service, diterjemahkan di `frontend/src/api.js`. Semua route baru masuk `ROUTES` di `backend/tests/accessControl.test.js`.

| No | Bagian | Method | Path | Akses | Request | Respons | Galat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | A | POST/PUT | `/api/events`, `/api/events/:id` (ada) | `adminOnly` | tambah `htm?` | event (dengan `htm`) | 400 `htm` |
| 2 | A | GET | `/api/events`, `/api/events/:id`, `/participants` (ada) | `memberOnly` | - | `htm` terlihat semua; field bayar/catatan/pot hanya admin | - |
| 3 | A | PUT | `/api/events/:id/participants/:participantId/pembayaran` (baru) | `adminOnly` | `{ sudahBayar?, catatan? }` (minimal satu) | 200 `{ data: participant }` | 400 body/nilai; 404 event/peserta/IDOR |
| 4 | A | GET | `/api/events/:id/quota` (ada) | `memberOnly` | - | `terdaftarSaya.sudahBayar` (milik sendiri) | - |
| 5 | A | GET | `/api/me/profile` (ada) | `memberOnly` | - | riwayat event + `htm` + `sudahBayar` sendiri | - |
| 6 | A | DELETE | `/api/events/:id/registration` (ada) | `memberOnly` | - | - | 409 baru bila sudah bayar (Q7) |
| 7 | B | PUT | `/api/events/:id/pot` (baru) | `adminOnly` | `{ pot: [{ participantId, pot: 1..5 \| null }] }`, maks. = jumlah peserta, `participantId` unik | 200 `{ data: [{ participantId, playerId, potUntukEvent, potEfektif }] }` | 400; 404 peserta bukan milik event; 400 non-football |
| 8 | B | POST | `/api/events/:id/randomize` (ada) | `adminOnly` | tambah `{ warna? }` | `{ teams, cadangan }` + `pot` per pemain | 400 warna |

Catatan: path no. 3 memakai `:id` agar konsisten dengan route baru lain; route lama `/api/events/:eventId/participants/:participantId` tidak diubah. Alternatif: endpoint massal seperti kehadiran (Q14).

## Frontend

1. `api.js`: `ubahPembayaranPeserta(eventId, participantId, body)`, `simpanPotEvent(eventId, pot)`, `randomizeEventTeams(eventId, { warna })` (parameter baru opsional), terjemahan pesan baru, `formatRupiah` (atau helper di file util).
2. `EventManagementPage.jsx`:
   - Form: hapus Team Settings/Player Pots dan semua kode config (`config`, `adjustPotsToTeamCount`, `handleClrChange`, `handleGkChange`, `handlePlayerChange`, POST `/config`); tambah input Jumlah Tim (football) dan HTM (semua jenis, placeholder "Kosongkan bila belum ditentukan, 0 = gratis").
   - Kartu event dan panel daftar member: tampilkan HTM.
   - Modal Kelola Peserta (admin): checkbox "Sudah bayar" per peserta (simpan langsung, cegah klik ganda), input catatan (simpan saat blur/tombol), ringkasan "Sudah bayar x / y" dan, bila `htm > 0`, "Terkumpul (perkiraan) Rp ..."; konfirmasi khusus saat menghapus peserta yang sudah bayar. Member di modal yang sama tidak melihat kolom bayar.
3. `EventTeamsPage.jsx` (admin, football): bagian "Pengaturan Tim" (jumlah tim + warna per tim) dan "Pot Pemain" (tabel peserta, pot efektif, simpan pot) di atas tombol Acak. Tombol "Acak" menyimpan pot yang berubah lebih dulu lalu memanggil randomize dengan `warna`. Pratinjau/hasil menampilkan `pot` efektif.
4. `ProfilePage.jsx`: kolom/badge "Sudah bayar"/"Belum bayar" dan HTM di riwayat event (Q10).
5. Lint, build, salin `frontend/dist/*` ke `backend/public/` (hapus asset lama dengan `git rm`).

## Tes

| Lapisan | File | Isi minimal |
| --- | --- | --- |
| Unit event | `backend/tests/eventServiceF3.test.js` (tambah) atau `eventHtm.test.js` | `htm` valid/invalid (negatif, desimal, > batas, string non-digit, `""`/`null` -> NULL), kedua jenis event, update setelah konfirmasi tetap boleh |
| Privasi | `backend/tests/attendancePrivacy.test.js` (tambah) | `sudahBayar`, `catatan`, `bayarDitandai*`, `potUntukEvent` tidak ada di respons member (`eventForViewer`, `participantsForViewer`, `eventListForViewer`, `newParticipantForViewer`); admin tetap dapat |
| Service bayar | `backend/tests/pembayaranPeserta.test.js` (baru) | Validasi body, urutan `lockEvent`, IDOR, id aneh, `bayarDitandai*` hanya saat `sudahBayar` berubah, tidak terkunci konfirmasi, P2025 -> 404 |
| Registrasi | `backend/tests/registrationService.test.js` (tambah) | Batal daftar ditolak 409 saat sudah bayar; `terdaftarSaya.sudahBayar` |
| Profil | `backend/tests/memberService.test.js` (tambah) | `htm` dan `sudahBayar` sendiri di riwayat; `catatan` tidak ada |
| Drawing | `backend/tests/randomizerService.test.js`, `saveTeams.test.js` (tambah) | Pot efektif dipakai `distributeByPot`; `warna` valid/invalid (panjang, duplikat, bukan warna aktif, non-string); tanpa `warna` perilaku lama; `pot` di respons admin saja |
| Pot | `backend/tests/potEvent.test.js` (baru) | Bulk valid, 1..5/null, duplikat `participantId`, peserta event lain -> 404, non-football -> 400, `skillPot` master tidak berubah |
| Akses | `backend/tests/accessControl.test.js` | Baris `ROUTES` untuk 2 route baru; member 403; `fakePrisma` dilengkapi |
| Celah | `backend/tests/htmBayarGaps.test.js` (penguji) | Body jahat (`__proto__`, array), mass assignment (`sudahBayar` lewat `POST /registration` atau `PUT /participants/...` lama diabaikan), balapan bayar vs batal daftar, kebocoran ke member di semua endpoint lama |
| DB dev | skrip di luar repo, data dummy "Uji HTM" | Migrasi, CHECK, default, waktu transaksi; data dibersihkan |
| Frontend | - | lint, build, salin ke `backend/public/`; uji browser admin + member |

## Tugas

### Bagian A (prioritas 1, kecil): HTM + status bayar + catatan

| # | Tugas | Agen | File | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema + migrasi `20261218090000_htm_pembayaran_peserta`; validasi `htm` di `eventService`; daftar hitam privasi diperluas | api-dev | `backend/prisma/schema.prisma`, folder migrasi, `backend/services/eventService.js`, `backend/services/attendancePrivacy.js`, `backend/tests/eventServiceF3.test.js`, `backend/tests/attendancePrivacy.test.js` | `npm test`; `migrate dev` di DB dev (bila terjangkau) |
| T2 | Endpoint pembayaran + 409 batal daftar saat sudah bayar + `terdaftarSaya.sudahBayar` + profil (`htm`, `sudahBayar`) + `ROUTES` | api-dev | `backend/services/pembayaranService.js` (baru), `backend/services/registrationService.js`, `backend/services/memberService.js`, `backend/server.js`, `backend/tests/pembayaranPeserta.test.js`, `registrationService.test.js`, `memberService.test.js`, `accessControl.test.js` | `npm test` |
| T3 | Frontend A: input HTM di form, HTM di kartu/panel daftar/profil, kolom bayar + catatan + ringkasan di modal peserta, `api.js` | web-dev | `frontend/src/api.js`, `EventManagementPage.jsx`, `ProfilePage.jsx`, `App.css`, `backend/public/` | lint, build, uji browser admin + member |
| T4 | Tes celah A (privasi semua endpoint lama, mass assignment, balapan bayar vs batal) | penguji | `backend/tests/htmBayarGaps.test.js` | `npm test` |
| T5 | Review A (migrasi, privasi, deploy) | reviewer | baca saja | laporan |

### Bagian B (prioritas 2, lebih besar): form ringkas + pengaturan tim dan pot di Drawing Tim

| # | Tugas | Agen | File | Cara tes |
| --- | --- | --- | --- | --- |
| T6 | Form event: hapus Team Settings/Player Pots dan pemakaian `/config`, tambah input Jumlah Tim (2..10). **Tanpa perubahan backend**, bisa dikerjakan paling awal dan terpisah | web-dev | `frontend/src/EventManagementPage.jsx`, `backend/public/` | lint, build; uji: buat/edit event football tidak memanggil `/api/config` (tab Network), config di halaman `/` tidak berubah, kuota mengikuti jumlah tim |
| T7 | Skema + migrasi `20261219090000_pot_untuk_event`; `PUT /api/events/:id/pot`; `randomizeEvent` pakai pot efektif dan `warna`; `pot` efektif di respons tim admin; privasi `potUntukEvent`; `ROUTES` | api-dev | `schema.prisma`, folder migrasi, `backend/services/randomizerService.js`, `backend/services/potEventService.js` (baru) atau di `registrationService.js`, `eventService.js` (format tim), `attendancePrivacy.js`, `server.js`, tes `randomizerService.test.js`, `saveTeams.test.js`, `potEvent.test.js`, `accessControl.test.js` | `npm test`; migrasi DB dev |
| T8 | Halaman Drawing Tim: Pengaturan Tim (jumlah tim, warna per tim) + Pot Pemain (prefill dari peserta, ubah pot, simpan) + acak dengan `warna` | web-dev | `frontend/src/EventTeamsPage.jsx`, `frontend/src/api.js`, `App.css`, `backend/public/` | lint, build, uji browser |
| T9 | Tes celah B + review B | penguji, reviewer | `backend/tests/drawingPotGaps.test.js`; laporan | `npm test` |

### Penutup

| # | Tugas | Agen | File |
| --- | --- | --- | --- |
| T10 | Dokumentasi per tugas: rencana, BRD/FSD (field `htm`, status bayar, pot per event), keputusan Q1-Q16, log progres; usulan pembaruan CLAUDE.md (peta fitur, level akses) **diajukan ke pemilik, tidak diubah agen** | dokumentator | `docs/` |

Urutan: T6 (bisa langsung, tanpa migrasi) -> T1 -> migrasi DB dev -> T2 -> T3 dan T4 paralel -> T5 -> perbaikan -> PR A. Lalu T7 -> migrasi DB dev -> T8 -> T9 -> perbaikan -> PR B. Dokumentator dipanggil setelah tiap tugas. T6 boleh ikut PR A atau PR sendiri (Q13).

## File yang berubah (ringkas)

- Backend: `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261218090000_htm_pembayaran_peserta/`, `backend/prisma/migrations/20261219090000_pot_untuk_event/`, `backend/services/eventService.js`, `attendancePrivacy.js`, `registrationService.js`, `memberService.js`, `randomizerService.js`, `pembayaranService.js` (baru), `potEventService.js` (baru), `backend/server.js`, tes di `backend/tests/`.
- Frontend: `frontend/src/api.js`, `EventManagementPage.jsx`, `EventTeamsPage.jsx`, `ProfilePage.jsx`, `App.css`, build di `backend/public/`.
- Tidak disentuh: `ConfigPage.jsx`, `backend/randomizer.js`, `backend/config.json`, route `/api/config` dan `/api/randomize`, `vercel.json`, `render.yaml`, `main.go`, migrasi lama.

## Kriteria selesai

1. Form buat/edit event football tidak lagi menampilkan Team Settings/Player Pots dan tidak memanggil `/api/config`; Jumlah Tim dan Formasi tetap wajib; kuota tetap benar.
2. Admin bisa mengisi HTM; member melihat HTM di daftar event, panel daftar, dan profil.
3. Admin bisa menandai sudah/belum bayar dan menulis catatan per peserta; ringkasan tampil; member hanya melihat status bayar miliknya, tidak pernah melihat catatan atau status orang lain (dibuktikan tes di semua endpoint lama).
4. Halaman Drawing Tim: admin mengatur jumlah tim, warna per tim, dan pot per peserta (terisi dari peserta terdaftar), lalu acak/simpan; `skillPot` master tidak berubah.
5. `npm test` lulus; `npm run lint` dan `npm run build` frontend lulus; build disalin ke `backend/public/`; uji browser admin dan member.

## Syarat merge (per PR)

1. Snapshot Neon prod sebelum merge.
2. Migrasi diuji di DB dev (atau dicatat terblokir P1001 dan disetujui pemilik).
3. DB Preview/dev dimigrasi **sebelum** Preview diuji (kolom baru di tabel lama: Preview dengan DB belum dimigrasi akan gagal di semua endpoint event).
4. Log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan migrasi baru; build gagal bila migrasi gagal, jadi deploy lama tetap aktif.
5. Status Render dicek (script `build` menjalankan `migrate deploy` ke DB Render).
6. Rollback: revert kode saja; kolom baru dibiarkan (nullable/DEFAULT, aman untuk kode lama). Jangan drop kolom.
7. PR `feat/rate-limit-login` sudah di `main` lebih dulu (urutan migrasi).
8. Agen tidak merge PR dan tidak push ke `main`.

## Risiko

1. **Skema (paling penting)**: berbeda dari fitur sebelumnya (K6: tabel baru saja), rencana ini menambah kolom ke `events` dan `event_participants`. Bila kode baru berjalan di DB yang belum dimigrasi, **semua** endpoint event, peserta, kuota, profil, poin, dan drawing gagal 500 (P2022), bukan hanya fitur baru. Mitigasi: migrasi dijalankan di `vercel-build` sebelum deploy aktif, Preview DB dimigrasi dulu, dan semua kolom aditif. Alternatif tanpa risiko ini ada di Q12.
2. **Privasi**: penyaring member memakai daftar hitam (`attendancePrivacy`). Kolom baru di `event_participants` otomatis bocor ke member yang melihat daftar peserta bila lupa ditambahkan. Mitigasi: T1 memperluas daftar hitam, T4 menguji semua endpoint lama. Usulan jangka panjang: ubah ke daftar putih (di luar lingkup, catat untuk reviewer).
3. **Data**: status bayar ikut terhapus saat peserta dihapus/batal (tidak ada riwayat). Q7/Q8 mengatur pengamannya. Data keuangan tidak diaudit (hanya penanda waktu dan admin terakhir).
4. **Urutan migrasi**: `20261217090000_login_attempts` belum di `main`. Bila fitur ini di-merge lebih dulu, prod menerapkan migrasi `20261218...` sebelum `20261217...`; `migrate deploy` tetap menerapkan yang tertunda, tetapi riwayat jadi tidak berurutan dan `migrate dev` di DB dev bisa mendeteksi drift. Mitigasi: merge rate-limit dulu (Q13).
5. **Konflik kode**: `frontend/src/api.js` juga diubah di branch rate-limit; merge sesudahnya.
6. **Fitur generik**: config global tidak lagi diubah dari form event. Admin yang terbiasa mengatur pot generik lewat form event harus memakai halaman `/`. Perlu disampaikan ke pengguna.
7. **Keamanan**: route baru wajib `adminOnly` dan masuk `ROUTES`; `participantId` diverifikasi milik event (IDOR); `catatan` dirender sebagai teks (tanpa `dangerouslySetInnerHTML`); mass assignment `sudahBayar` lewat endpoint lama harus tidak mungkin (`registerSelf`/`adminAddParticipant` memakai `data` eksplisit, tetap dites).
8. **Deploy**: tidak ada perubahan `vercel.json`/`render.yaml`. DB dev saat ini P1001, jadi uji DB bisa tertunda; jangan memakai DB lain sebagai pengganti.
9. **Kinerja**: transaksi kecil (lock + update satu baris, atau bulk pot <= jumlah peserta), risiko timeout rendah. Bulk pot sebaiknya beberapa `update` dalam satu transaksi, dan daftar respons dibaca setelah commit (pelajaran S2).

## Pertanyaan untuk pemilik (default usulan)

| No | Pertanyaan | Default usulan |
| --- | --- | --- |
| Q1 | `jumlahTim` dibutuhkan untuk menghitung kuota sebelum pendaftaran dibuka. Tetap diisi di form event (sebagai input biasa di samping Formasi) dan bisa diubah lagi di halaman Drawing Tim? | Ya, keduanya. Di form wajib; di halaman drawing bisa diubah dengan aturan yang sama (tidak boleh di bawah jumlah peserta, tidak bisa setelah ada pertandingan) |
| Q2 | Default jumlah tim untuk event baru? | 2 (sebelumnya ikut config global, saat ini 3) |
| Q3 | HTM: satuan dan arti kosong? | Rupiah bulat, 0..10.000.000; kosong = belum ditentukan ("-"), 0 = "Gratis" |
| Q4 | Event lama: biarkan HTM kosong dan semua peserta "belum bayar"? | Ya, tanpa pengisian otomatis. Admin mengisi manual bila perlu |
| Q5 | HTM boleh diubah setelah event selesai/kehadiran dikonfirmasi? | Ya, tidak terkunci |
| Q6 | Status bayar boleh diubah setelah event selesai/kehadiran dikonfirmasi? | Ya, tidak terkunci (pelunasan sering belakangan) |
| Q7 | Member yang sudah ditandai bayar boleh membatalkan pendaftaran sendiri? | Tidak: 409, member diminta menghubungi admin |
| Q8 | Admin menghapus peserta yang sudah bayar? | Boleh, dengan konfirmasi khusus di UI; status bayar ikut terhapus |
| Q9 | Catatan (remark): khusus pembayaran atau catatan umum peserta? Siapa yang boleh melihat? Panjang? | Catatan umum peserta, hanya admin, maks. 200 karakter, boleh beberapa baris |
| Q10 | Member melihat status bayar miliknya (Profil Saya dan panel daftar)? Member lain? | Milik sendiri: ya. Milik orang lain: tidak |
| Q11 | Pot di halaman drawing: disimpan per event (tetap ada setelah halaman dimuat ulang) atau hanya sementara di layar? Boleh berbeda dari `skillPot` master? | Disimpan per event di `pot_untuk_event`; boleh berbeda; master tidak berubah. (Alternatif lebih kecil: sementara saja, tanpa migrasi bagian B, tetapi hilang saat halaman dimuat ulang) |
| Q12 | Cara menyimpan data baru: kolom di tabel `events`/`event_participants` (sederhana, tetapi kode yang jalan sebelum migrasi merusak semua endpoint event) atau tabel terpisah (`pembayaran_peserta`, pot di tabel lain; lebih aman saat deploy, kode lebih banyak)? | Kolom di tabel lama, karena migrasi prod berjalan otomatis sebelum deploy aktif dan semua kolom aditif. Syarat merge no. 3 wajib dipatuhi |
| Q13 | Urutan kerja dan branch: tunggu PR rate limit di-merge dulu? T6 (form ringkas, tanpa backend) dijadikan PR sendiri lebih dulu? | Ya, rate limit di-merge dulu. T6 PR kecil sendiri; lalu PR A (HTM + bayar); lalu PR B (pot + warna di drawing) |
| Q14 | Penandaan bayar per peserta langsung (centang langsung tersimpan) atau massal dengan tombol simpan seperti kehadiran? | Per peserta langsung |
| Q15 | Warna jersey di halaman drawing: dipilih admin per tim, atau tetap diacak dari warna aktif? Kiper tetap per tim (#GK di pengacakan generik) perlu ada di drawing event? | Warna dipilih admin (default urutan warna aktif). Kiper tidak ditetapkan manual; kiper ikut diacak dari peserta posisi GK |
| Q16 | Perlu nominal yang dibayar per peserta (bukan hanya sudah/belum), misalnya untuk bayar sebagian? | Tidak di fase ini |

## Progres tugas (per 2026-12-14)

Branch kerja saat ini: `feat/form-event-ringkas`, dibuat di atas `feat/rate-limit-login` (commit `ed014ec`, belum di-merge) karena perubahan dokumen bergantung padanya. Setelah PR rate limit di-merge, PR ini hanya berisi perubahannya sendiri (Q13: T6 PR kecil sendiri).

Update 2026-12-14 (sore): PR #24 (`feat/rate-limit-login`) di-merge pemilik ke `main` (`38f9343`), lalu PR #25 (`feat/form-event-ringkas`, T6) di-merge (`64d4cfd`). Urutan Q13 dan syarat merge no. 7 (rate limit di `main` lebih dulu) terpenuhi. Pemilik: "sudah merge rate limit, lanjutkan bagian A". Branch kerja bagian A: `feat/htm-bayar-peserta` dari `main` `64d4cfd`. Neon `dev` masih P1001 (dicek dengan `prisma migrate status`).

Update 2026-12-14 (malam): bagian A di-commit `1e3c172` dan di-merge pemilik ke `main` lewat PR #26 (merge `67753a6`). Status: **[ada] di kode `main`, verifikasi prod tertunda** (lihat "Syarat merge PR A yang belum terverifikasi" di bawah). Pemilik: "lanjutkan" -> bagian B dimulai di branch `feat/drawing-pot-event` dari `main` `67753a6`. Neon `dev` masih P1001.

Update 2026-12-14 (malam, setelah T10): bagian B di-commit `f834982` (29 file, termasuk `CLAUDE.md` T10; dicek dokumentator dengan `git show --stat`) dan di-merge pemilik ke `main` lewat PR #27 (merge `53ddeec`). Status BR-26/FR-34: **[ada] di kode `main`, verifikasi prod tertunda** (lihat "Syarat merge PR B yang belum terverifikasi"). **Rencana ini selesai kecuali verifikasi**: uji migrasi di Neon `dev` (P1001), log build Production, snapshot prod, DB Preview, Render, uji browser (T3, T6, T8).

| # | Tugas | Status |
| --- | --- | --- |
| T1 | Skema + migrasi A, validasi `htm`, privasi | [x] selesai 2026-12-14 di `feat/htm-bayar-peserta` (belum di-commit; migrasi belum diterapkan/diuji di DB dev, P1001). Semula: belum mulai (menunggu PR rate limit di-merge, Q13) |
| T2 | Endpoint pembayaran, 409 batal daftar, profil, `ROUTES` | [x] selesai 2026-12-14 (api-dev; belum di-commit; 2878 tes lulus). Semula: sedang berjalan; belum mulai (menunggu PR rate limit di-merge, Q13) |
| T3 | Frontend A | [x] selesai 2026-12-14 (web-dev + perbaikan sesi utama; lint/build lulus, build disalin; belum di-commit; **uji browser belum**). Semula: sedang berjalan; belum mulai (menunggu PR rate limit di-merge, Q13) |
| T4 | Tes celah A | [x] selesai 2026-12-14 (penguji, `htmBayarGaps.test.js`; 3 temuan ringan diperbaiki; belum di-commit). Semula: sedang berjalan; belum mulai (menunggu PR rate limit di-merge, Q13) |
| T5 | Review A | [x] selesai 2026-12-14 (reviewer; tanpa temuan wajib; perbaikan (2), (3), (4), (6), (7) oleh sesi utama). Semula: belum mulai (menunggu PR rate limit di-merge, Q13) |
| T6 | Form event ringkas (tanpa backend) | [x] selesai 2026-12-14 (commit `6c43e40`), di `main` lewat PR #25 (`64d4cfd`); uji browser belum |
| T7 | Skema + migrasi B, `PUT /api/events/:id/pot`, `warna` di randomize | [x] selesai 2026-12-14 di `feat/drawing-pot-event` (api-dev; belum di-commit; 3152 tes lulus; migrasi belum diuji di DB dev, P1001). Semula: belum mulai (menunggu PR rate limit di-merge, Q13) |
| T8 | Halaman Drawing Tim: Pengaturan Tim + Pot Pemain | [x] selesai 2026-12-14 (web-dev + perbaikan review; lint/build lulus, build disalin; belum di-commit; **uji browser belum**). Semula: sedang berjalan; belum mulai |
| T9 | Tes celah B + review B | [x] selesai 2026-12-14 (penguji `drawingPotGaps.test.js` 140 tes; reviewer tanpa bug pasti; temuan 2-7 diperbaiki; temuan 1 migrasi di Postgres tetap terbuka; belum di-commit). Semula: tes celah sedang berjalan, review belum; belum mulai |
| T10 | Dokumentasi | [x] selesai 2026-12-14: usulan pembaruan `CLAUDE.md` disetujui pemilik ("lanjutkan", 2026-12-14) dan diterapkan sesi utama di branch `feat/drawing-pot-event` (belum di-commit; ikut PR B); dokumentator mencatat di LOG, PER-FITUR (v8), README, BRD, FSD. Semula: sebagian (catatan per tugas di LOG, rencana, BRD/FSD dibuat; tersisa usulan pembaruan CLAUDE.md, menunggu keputusan); belum mulai |

Catatan T1 terhadap aturan A1 (bukan perubahan aturan): implementasi juga menganggap string berisi spasi saja sebagai `NULL`, dan menolak tanda plus, desimal, pemisah ribuan ("50.000"), notasi ilmiah ("1e3"), boolean, NaN, array, dan objek. `htm` tidak ikut kunci F4 (konfirmasi kehadiran) maupun F5b (ada pertandingan), sesuai A3/Q5.

Checklist T6:

- [x] Hapus bagian Team Settings dan Player Pots dari form event
- [x] Hapus pemuatan/penyimpanan `GET/POST /api/config` dari form (tetap `GET /api/config/formations`)
- [x] Input "Jumlah Tim *" (football, 2..10; default 2 untuk event baru; nilai tersimpan saat edit) + validasi klien
- [x] `npm run lint` dan `npm run build` frontend lulus (sesi utama)
- [x] Build disalin ke `backend/public/` (aset `index-bU3vLqmq.js`, aset lama `index-Bm-lH1KZ.js` dihapus)
- [x] Review T6 (tanpa temuan wajib)
- [ ] Uji browser: buat/edit event football tanpa panggilan `/api/config` (tab Network), config di halaman `/` tidak berubah, kuota mengikuti jumlah tim
- [x] Commit (`6c43e40`, 2026-12-14, oleh sesi utama)
- [x] PR #25, di-merge pemilik ke `main` (`64d4cfd`, 2026-12-14). Apakah Risiko 6 disampaikan di deskripsi PR: belum diketahui (judul PR "Feat/form event ringkas")

Checklist T1 (api-dev, 2026-12-14, branch `feat/htm-bayar-peserta`, belum di-commit):

- [x] `schema.prisma`: `Event.htm Int?`; `EventParticipant.sudahBayar Boolean @default(false)`, `catatan String? @db.VarChar(200)`, `bayarDitandaiPada DateTime?` (SQL `TIMESTAMP(3)`), `bayarDitandaiOleh Int?` (tanpa FK)
- [x] Migrasi `20261218090000_htm_pembayaran_peserta` dibuat offline (`prisma migrate diff`, DB dev P1001): hanya `ADD COLUMN` + CHECK `events_htm_check` (0..10.000.000) dan `event_participants_catatan_check` (`btrim` 1..200)
- [x] Validasi `htm` di `eventService.js` (`isValidHtm`), pesan `htm must be a whole number from 0 to 10000000 (or empty).`
- [x] Daftar hitam `ADMIN_ONLY_PARTICIPANT_FIELDS` di `attendancePrivacy.js` ditambah `sudahBayar`, `catatan`, `bayarDitandaiPada`, `bayarDitandaiOleh` (`htm` tetap terlihat)
- [x] Tes: `eventHtm.test.js` baru (91 tes), `attendancePrivacy.test.js` +7; `npm test` 33 file, 2778 lulus (dicek ulang sesi utama)
- [ ] Migrasi diterapkan dengan `migrate dev` dan diuji di Neon `dev` (tertunda: P1001)
- [x] Commit (`1e3c172`, 2026-12-14; di `main` lewat PR #26 `67753a6`)

Checklist T2 (api-dev, 2026-12-14, branch `feat/htm-bayar-peserta`, belum di-commit):

- [x] `backend/services/pembayaranService.js` baru (`ubahPembayaran`, validator, `MSG`)
- [x] Route `PUT /api/events/:id/participants/:participantId/pembayaran` (`adminOnly`) di `server.js`, respons `{ success, data: participant }`
- [x] `registrationService.js`: `MSG.ALREADY_PAID`, `cancelSelf` 409 saat sudah bayar (A14), `getQuota` `terdaftarSaya.sudahBayar`
- [x] `memberService.js`: `PROFILE_SELECT` + `participants.sudahBayar`, `event.htm`; riwayat profil mengeluarkan `htm` dan `sudahBayar`, tanpa `catatan`/`bayarDitandai*`
- [x] Tes: `pembayaranPeserta.test.js` baru (67), `accessControl.test.js` (baris `ROUTES` + 9 kasus), `registrationService.test.js` (+5), `memberService.test.js` (+2); `npm test` 34 file, 2878 lulus (dicek ulang sesi utama)
- [ ] Uji endpoint di Neon `dev` dengan data dummy (tertunda: migrasi belum diterapkan, P1001)
- [x] Commit (`1e3c172`, 2026-12-14; di `main` lewat PR #26 `67753a6`)

Rincian T2 (keputusan desain kecil api-dev, bukan perubahan aturan):

| No | Rincian | Rujukan aturan |
| --- | --- | --- |
| 1 | Validasi body sebelum transaksi. Body bukan objek -> 400; tanpa `sudahBayar` dan `catatan` -> 400 `Nothing to update. Send sudahBayar and/or catatan.`; field lain diabaikan (pola `dokumentasiService`) | Endpoint no. 3 |
| 2 | `sudahBayar` hanya boolean. `catatan`: `null` menghapus; `\r\n` -> `\n`; trim; kosong -> `null`; maks. 200 code point; tolak C0 kecuali `\n`, DEL, C1, U+2028/2029, bidi U+202A-202E dan U+2066-2069 | A9 |
| 3 | Id URL tidak valid, < 1, atau > 2147483647 -> 404 tanpa transaksi; dalam transaksi `lockEvent` -> baca peserta (bukan milik event -> 404) -> update; P2025 -> 404 | A11 |
| 4 | `bayarDitandai*` hanya ditulis saat `sudahBayar` berubah; tanpa perubahan -> update tidak dipanggil, 200 dengan baris sekarang; respons dibaca setelah commit (S2) | A10, Risiko 9 |
| 5 | Tidak ada cek status event atau konfirmasi kehadiran | A12 |
| 6 | 409 batal daftar dicek dalam transaksi setelah `lockEvent` dan setelah cek pendaftaran terbuka, sebelum cek poin; event yang pendaftarannya sudah tutup tetap memberi 409 lama | A14 |
| 7 | Mass assignment `sudahBayar`/`catatan` lewat endpoint lama tidak mungkin; kini dites lewat HTTP | Risiko 7 |

Ringkasan bagian A per 2026-12-14 (malam): T1-T5 selesai, kecuali uji migrasi/endpoint di Neon `dev` (P1001) dan uji browser admin + member. Semua perubahan bagian A **belum di-commit**, belum ada PR. `npm test` 36 file, 3020 lulus; lint dan build frontend lulus (sesi utama). T7-T10 belum mulai.

Checklist T3 (web-dev, 2026-12-14, belum di-commit):

- [x] `api.js`: `ubahPembayaranPeserta`, terjemahan pesan baru, pesan `htm` di `VALIDATION_PHRASES`
- [x] `format.js` baru (`MAX_HTM`, `formatRupiah`, `parseHtmInput`); `BayarBadge.jsx` baru
- [x] Form: input "HTM (Rp)" semua jenis event + pratinjau
- [x] HTM di kartu event, panel daftar member, modal peserta; badge bayar milik sendiri di panel; tombol Batalkan diganti teks "hubungi admin" bila sudah bayar
- [x] Modal admin: `PembayaranPeserta` (checkbox langsung simpan, cegah klik ganda, rollback bila gagal; catatan disimpan saat blur/tombol bila berubah), ringkasan "Sudah bayar x / y" + "Terkumpul (perkiraan)" bila `htm > 0`, konfirmasi khusus hapus peserta yang sudah bayar; member tidak melihat kontrol bayar
- [x] `ProfilePage.jsx`: kolom HTM dan Pembayaran; `App.css`
- [x] Catatan dirender sebagai teks (tanpa `dangerouslySetInnerHTML`)
- [x] Lint dan build lulus; build disalin ke `backend/public/` (`index-C_oR5eNQ.js`, `index-Do1Hecy-.css`)
- [ ] Uji browser admin + member
- [x] Commit (`1e3c172`, 2026-12-14; di `main` lewat PR #26 `67753a6`)

Checklist T4 (penguji, 2026-12-14, belum di-commit):

- [x] `backend/tests/htmBayarGaps.test.js` (fake Prisma mengabaikan `select`): privasi 16 GET x 2 jenis member, `/quota`, profil, respons `POST /registration`; mass assignment lewat `POST/PUT /api/events`, attendance, confirm, route peserta lama; body jahat; IDOR + 21 bentuk id aneh; hapus/batal saat sudah bayar; balapan dengan kunci baris (termasuk tes kontrol tanpa kunci)
- [x] Hasil: tidak ada kebocoran, mass assignment, atau bug keamanan
- [x] 3 temuan ringan `catatan` diperbaiki di `pembayaranService.js` dan frontend; `it.todo` diganti tes nyata
- [x] Commit (`1e3c172`, 2026-12-14; di `main` lewat PR #26 `67753a6`)

Checklist T5 (reviewer, 2026-12-14):

- [x] Review selesai, tanpa bug pasti/wajib
- [x] Perbaikan temuan (2), (3), (4), (6), (7) oleh sesi utama; (1) tertutup oleh T4; (5) dicatat saja
- [ ] Temuan (8) P2022: dipenuhi lewat syarat merge no. 2-5 (belum; PR #26 sudah di-merge, verifikasi tertunda)

Checklist PR A (2026-12-14):

- [x] Commit `1e3c172` di `feat/htm-bayar-peserta` (34 file; dicek dokumentator dengan `git show --stat`)
- [x] PR #26, di-merge pemilik ke `main` (`67753a6`, 2026-12-14)

Syarat merge PR A yang belum terverifikasi (tertunda, sama seperti 1.6 rate limit):

- [ ] No. 1: snapshot Neon prod sebelum merge (belum diketahui)
- [ ] No. 2: migrasi `20261218090000_htm_pembayaran_peserta` diuji di Neon `dev` (P1001; persetujuan pemilik atas P1001: belum diketahui)
- [ ] No. 3: DB Preview dimigrasi sebelum Preview diuji (belum diketahui)
- [ ] No. 4: log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan `20261218090000_htm_pembayaran_peserta` (belum diketahui)
- [ ] No. 5: status Render (belum diketahui)
- [ ] Uji browser admin + member (bagian A)

Checklist T7 (api-dev, 2026-12-14, branch `feat/drawing-pot-event` dari `67753a6`, belum di-commit):

- [x] `schema.prisma` +4 baris: `EventParticipant.potUntukEvent Int? @map("pot_untuk_event")`
- [x] Migrasi `20261219090000_pot_untuk_event` dibuat offline (`prisma migrate diff`): `ADD COLUMN pot_untuk_event INTEGER` + CHECK `event_participants_pot_untuk_event_check` (NULL atau 1..5)
- [x] `attendancePrivacy.js`: `potUntukEvent` admin-only (B9); tes penjaga privasi tetap lulus
- [x] `services/potEventService.js` baru + route `PUT /api/events/:id/pot` (`adminOnly`) (B6)
- [x] `randomizerService.js`: pot efektif untuk `distributeByPot`, `pot` + `skillPot` per pemain di tim dan cadangan (B7); `warna` opsional (B4), pesan `WARNA_MSG`
- [x] `eventService.js`: `pot` efektif di tim tersimpan hanya untuk admin (B9)
- [x] Tes: `potEvent.test.js` baru (79), `randomizerService.test.js` +28, `saveTeams.test.js` +3, `attendancePrivacy.test.js` +3, `accessControl.test.js` (`ROUTES` + 19 tes HTTP); 4 tes lama diperbarui (respons bertambah `pot`); `npm test` 37 file, 3152 lulus (dicek ulang sesi utama)
- [ ] Migrasi diterapkan dengan `migrate dev` dan diuji di Neon `dev` (tertunda: P1001; setelah migrasi A)
- [x] Commit (`f834982`, 2026-12-14; di `main` lewat PR #27 `53ddeec`)

Rincian T7 (keputusan desain kecil api-dev, bukan perubahan aturan):

| No | Rincian | Rujukan aturan |
| --- | --- | --- |
| 1 | Body `{ pot: [{ participantId, pot: 1..5 \| null }] }`; key `pot` per item wajib eksplisit (`null` = ikut master); duplikat `participantId` 400; maks. 500 item dicek sebelum transaksi, lalu maks. jumlah peserta event | Endpoint no. 7 |
| 2 | Event tidak ada 404; non-football 400; satu peserta bukan milik event -> 404 dan tidak ada yang ditulis (IDOR) | Endpoint no. 7 |
| 3 | Transaksi + `lockEvent`; hanya baris yang berubah di-update; respons dibaca setelah commit (S2) berisi SEMUA peserta event `{ participantId, playerId, potUntukEvent, potEfektif }` | B6, Risiko 9 |
| 4 | `players.skill_pot` tidak disentuh | B6, Q11 |
| 5 | Ubah pot tetap diizinkan server walau event punya pertandingan, kehadiran dikonfirmasi, atau `completed` (pot hanya memengaruhi drawing berikutnya; `save-teams` sudah 409 saat ada pertandingan) | B8 |
| 6 | `warna`: panjang = `jumlahTim`; item string 1..30 setelah trim; unik tak peka huruf besar; harus warna aktif `team_colors` (dicocokkan tak peka huruf besar, nama tersimpan yang dipakai); berurutan ke tim 1..n; tanpa `warna` perilaku lama; `warna: null` -> 400 | B4 |
| 7 | `pot` efektif di `GET /api/events/:id/teams`, `.teams` di `GET /api/events/:id`, dan respons `save-teams` hanya untuk admin | B9 |

Catatan T7:

1. `POST /api/events/:id/randomize` (pratinjau) tidak diblokir server saat event sudah punya pertandingan (perilaku lama); hanya `save-teams` yang 409. B8 mengandalkan UI T8 untuk menonaktifkan acak dan edit pot.
2. Efek samping B9: `pot` di tim tersimpan dihitung dari pot sekarang, bukan pot saat drawing (`team_assignments` tidak menyimpan pot). Mengubah pot setelah simpan tim ikut mengubah angka yang tampil.
3. Koreksi 2026-12-14 (perbaikan T9): rincian no. 1 dan no. 3 berubah. Cek TOO_MANY (maks. jumlah peserta) di dalam transaksi dihapus; yang tersisa batas 500 item sebelum transaksi, lalu cek keanggotaan (404 tanpa tulis) dan duplikat. Penulisan kini `updateMany` per nilai pot (maks. 6 query), bukan satu `update` per baris; tetap hanya baris yang berubah. Baris di atas tidak diubah agar riwayat terjaga.

Checklist T8 (web-dev, 2026-12-14, belum di-commit):

- [x] `api.js`: `simpanPotEvent`, `randomizeEventTeams(eventId, { warna })`, `ubahJumlahTimEvent`, terjemahan `potEventService.MSG` dan `WARNA_MSG`, regex pesan COUNT
- [x] "Pengaturan Tim": jumlah tim 2..10 + simpan; warna per tim dari warna aktif (default urutan `displayOrder`), validasi semua terisi dan unik; `warna` tidak dikirim bila warna aktif kurang/gagal dimuat (B3, B4)
- [x] "Pot Pemain": peserta per posisi dengan kapasitas formasi x jumlah tim; kelompok "Tanpa posisi valid" (cadangan); pot master + pot event ("Ikut master (n)"/1..5); sorot baris berubah; "Simpan pot (n)" hanya baris berubah; "Batalkan perubahan" (B5, B6)
- [x] Acak menyimpan pot berubah dulu lalu randomize dengan `warna`; kartu tim/cadangan menampilkan `pot ?? skillPot` (B7); penjaga klik ganda
- [x] Semua kontrol dikunci saat event sudah punya pertandingan (B8; juga menjawab R3 T6 untuk halaman drawing); member tidak melihat bagian ini (B9)
- [x] Perbaikan review: pratinjau basi, kunci saat status pertandingan gagal dimuat, muat ulang saat 404/400 simpan pot, "Batalkan perubahan" terkunci
- [x] Lint dan build lulus; build disalin ke `backend/public/` (`index-CN0swy0U.js`, `index-BoWPtpqv.css`)
- [ ] Uji browser admin + member
- [x] Commit (`f834982`, 2026-12-14; di `main` lewat PR #27 `53ddeec`)

Checklist T9 (penguji + reviewer, 2026-12-14, belum di-commit):

- [x] `backend/tests/drawingPotGaps.test.js` (140 tes): kebocoran 21 endpoint x member/linkedMember, mass assignment 7 endpoint lama, `skillPot` master tetap, 28 body jahat `PUT /pot`, `warna` jahat, distribusi pot (300 seed), balapan dengan lock
- [x] Review B: tanpa bug pasti, tanpa kebocoran, `PUT /pot` atomik
- [x] Perbaikan temuan 2-7 (web-dev, api-dev, sesi utama); temuan 8 dicatat saja
- [ ] Temuan 1: migrasi `20261219090000_pot_untuk_event` diuji di Postgres (Neon `dev` P1001) sebelum merge
- [x] `npm test` 38 file, 3297 lulus (sesi utama)
- [x] Commit (`f834982`, 2026-12-14; di `main` lewat PR #27 `53ddeec`)

Checklist PR B:

- [x] Commit di `feat/drawing-pot-event` (sesi utama): `f834982`, 29 file termasuk `CLAUDE.md` (T10)
- [x] PR B: PR #27, di-merge pemilik ke `main` (`53ddeec`, 2026-12-14). Apakah deskripsi memuat syarat merge dan Risiko 1: belum diketahui
- [ ] Syarat merge no. 1-5 untuk PR A dan B (snapshot prod, migrasi diuji di DB dev, DB Preview dimigrasi dulu, log build Production, Render): tertunda, lihat di bawah

Syarat merge PR B yang belum terverifikasi (tertunda, metode sama dengan PR A):

- [ ] No. 1: snapshot Neon prod sebelum merge (belum diketahui)
- [ ] No. 2: migrasi `20261219090000_pot_untuk_event` diuji di Neon `dev` (P1001; temuan review B no. 1 "wajib sebelum merge" belum terpenuhi saat merge; persetujuan pemilik atas P1001: belum diketahui)
- [ ] No. 3: DB Preview dimigrasi sebelum Preview diuji (belum diketahui)
- [ ] No. 4: log build Production memuat `vercel-build: migrate deploy (sumber: ...)` dan menerapkan `20261219090000_pot_untuk_event` (belum diketahui)
- [ ] No. 5: status Render (belum diketahui)
- [ ] Uji browser admin + member (bagian B: Pengaturan Tim, Pot Pemain, kunci saat ada pertandingan)

## Hasil T8, T9 dan perbaikan bagian B (2026-12-14)

1. **T8 (web-dev)**: lihat checklist T8.
2. **T9 tes celah (penguji)**: tidak ada kebocoran `potUntukEvent`/`pot` ke member; mass assignment tidak tertulis; body dan `warna` jahat ditolak 400. Satu bug: cek TOO_MANY sebelum keanggotaan menutupi 404 (sama dengan review no. 7), diperbaiki.
3. **T9 review B (reviewer)**:

| No | Jenis | Temuan | Tindak lanjut |
| --- | --- | --- | --- |
| 1 | wajib sebelum merge | Migrasi `20261219090000_pot_untuk_event` belum pernah jalan di Postgres; risiko P2022 (`include participants` memilih semua kolom) | Terbuka (Neon `dev` P1001; syarat merge no. 2-4) |
| 2 | saran | Pratinjau basi tidak ditandai setelah pot disimpan; "Simpan hasil" tetap aktif | Diperbaiki: pratinjau mencatat jumlah tim, warna, pot efektif per peserta; bila berbeda "Simpan hasil" nonaktif + "Pengaturan berubah sejak pratinjau dibuat. Klik Acak ulang." |
| 3 | saran | Kunci tidak berlaku bila `GET /pertandingan` gagal | Diperbaiki: semua kontrol terkunci + "Status pertandingan tidak bisa dimuat." + tombol "Coba lagi" |
| 4 | saran | Satu `update` per baris bisa lambat (500 item, timeout 10 s) | Diperbaiki: `updateMany({ where: { id: { in }, eventId } })` per nilai pot, maks. 6 query; `count !== ids.length` -> 404 + rollback; fungsi murni `groupChanges` |
| 5 | saran | 404 peserta tidak memuat ulang data | Diperbaiki: galat 404/400 simpan pot memuat ulang event, perubahan pot yang masih valid dipertahankan |
| 6 | nit | "Batalkan perubahan" tidak ikut terkunci | Diperbaiki |
| 7 | nit | TOO_MANY 400 menutupi 404 | Diperbaiki: keanggotaan dicek lebih dulu, TOO_MANY di transaksi dihapus; pesan TOO_MANY kini "The list has too many items (at most 500)." (terjemahan "Data pot terlalu banyak (maksimal 500)...") |
| 8 | nit | Status pertandingan hanya dibaca saat halaman dimuat (perilaku lama) | Dicatat saja |

4. **Tes**: `npm test` 38 file, 3297 lulus; lint dan build frontend lulus (sesi utama). Satu tes `loginRateLimit` gagal sekali di run penuh reviewer (kemungkinan timeout), lulus saat diulang dan tidak muncul di 3 run berikutnya.
5. **Ringkasan bagian B per 2026-12-14**: T7-T9 selesai kecuali uji migrasi di Neon `dev` (P1001) dan uji browser admin + member. Semua perubahan **belum di-commit**, belum ada PR. T10 tersisa: usulan pembaruan `CLAUDE.md` (Peta fitur 1.6, 3.1.4, nomor untuk HTM/bayar/pot per event; level akses: route pembayaran, `PUT /api/events/:id/pot`, `warna` di randomize, `potUntukEvent` admin-only) diajukan ke pemilik.
6. **T10 selesai (2026-12-14)**: pemilik menyetujui usulan pembaruan `CLAUDE.md` ("lanjutkan"); sesi utama mengubah `CLAUDE.md` di branch `feat/drawing-pot-event` (belum di-commit, ikut PR B; dicek dokumentator dengan `git diff CLAUDE.md`). Agen tidak mengubah `CLAUDE.md`.
7. **PR B di-merge (2026-12-14)**: commit `f834982` (termasuk `CLAUDE.md` T10) di-merge pemilik lewat PR #27 (`53ddeec`). BR-26/FR-34 [ada] di kode `main`, verifikasi prod tertunda (syarat merge PR B no. 1-5 dan uji browser). Rencana selesai kecuali verifikasi.

Checklist T10 (dokumentator):

- [x] Catatan per tugas T1-T9 di LOG, rencana, BRD, FSD, PER-FITUR, README
- [x] Usulan pembaruan `CLAUDE.md` diajukan ke pemilik (sesi utama)
- [x] Disetujui pemilik ("lanjutkan", 2026-12-14) dan diterapkan sesi utama (belum di-commit, ikut PR B):
  1. Peta fitur: modul 1 -> [ada]; 1.6 rate limit [ada] (verifikasi prod tertunda); 3.1.4 ditambah pengaturan jumlah tim, warna per tim, dan pot per event (`potUntukEvent`, `services/potEventService.js`) di Drawing Tim, `skillPot` master tidak berubah; 3.1.5 dan 3.1.6 [ada] (`pertandinganService.js`); 3.1.7 dan 3.2.3 [ada] (`dokumentasiService.js`); butir baru 3.4 HTM + status bayar + catatan per peserta [ada] (`Event.htm`, `pembayaranService.js`). Modul 3 tetap [sebagian] (3.1.8).
  2. Level akses: `PUT /api/events/:id/participants/:participantId/pembayaran`, `PUT /api/events/:id/pot`, `warna` opsional di randomize (admin); status bayar milik sendiri untuk member (`terdaftarSaya.sudahBayar` di `/quota`, `htm`/`sudahBayar` di `/api/me/profile`), 409 batal daftar setelah bayar.
  3. Catatan baru: privasi peserta (`ADMIN_ONLY_PARTICIPANT_FIELDS`, tes penjaga `participantPrivacyGuard.test.js`) dan rate limit login (per username+IP, per IP, per username; 429 + `Retry-After`).
- [x] PER-FITUR dihitung ulang (v8: 29 sub-fitur, modul 3 = 96, total = 84)
- [x] Commit `CLAUDE.md` bersama PR B (oleh sesi utama; agen tidak merge): ikut `f834982`, di `main` lewat PR #27 `53ddeec`

## Hasil T3, T4, T5 dan perbaikan bagian A (2026-12-14)

1. **T3 (web-dev)**: lihat checklist T3 di atas.
2. **T5 (reviewer)**: tidak ada bug pasti/wajib; semua jalur kebocoran ke member dicek aman.

| No | Jenis | Temuan | Tindak lanjut |
| --- | --- | --- | --- |
| 1 | catatan | T4 belum ada saat review | Tertutup: T4 selesai |
| 2 | saran | Daftar hitam privasi (`ADMIN_ONLY_PARTICIPANT_FIELDS`) rapuh | Diperbaiki: tes penjaga `backend/tests/participantPrivacyGuard.test.js` membaca kolom `EventParticipant` dari `Prisma.dmmf`, gagal bila ada kolom yang belum diklasifikasikan terlihat-member atau admin-only (terbukti gagal saat `catatan` dihapus dari daftar hitam) |
| 3 | saran | Badge "Belum bayar" muncul untuk event gratis/lama | Diperbaiki: `BayarBadge` menerima `htm`; "Sudah bayar" selalu tampil, "Belum bayar" hanya bila `htm > 0`, selain itu "-" |
| 4 | saran | State `PembayaranPeserta` tidak sinkron saat data dimuat ulang | Diperbaiki: `key` dari id + `sudahBayar` + `catatan` (remount saat data server berubah) |
| 5 | nit | Respons dibaca setelah commit bisa 404 bila baris terhapus tepat setelahnya | Dicatat saja |
| 6 | nit | `maxLength` textarea menghitung UTF-16 | Diperbaiki: `maxLength` dihapus (batas di server) |
| 7 | nit | Indentasi skema berubah | Diperbaiki: tata letak asli dikembalikan, diff 10 baris tambahan (`prisma format` tidak dipakai karena mengubah seluruh file) |
| 8 | perlu dicek | Risiko P2022 bila kode jalan sebelum migrasi | Syarat merge no. 2-5 |

3. **T4 (penguji)**: tidak ada kebocoran, mass assignment, atau bug keamanan. Id dengan nol di depan (`"01"`) diterima sebagai id kanonik; dibiarkan (event tetap dicek, tanpa celah IDOR). Tiga temuan ringan pada validasi `catatan`, diperbaiki sesi utama di `pembayaranService.js` dan disamakan di frontend:
   1. Catatan hanya berisi karakter tak terlihat (spasi, Cf seperti U+200B, U+034F, filler Hangul) -> `null`.
   2. Bidi mark U+061C, U+200E, U+200F -> 400.
   3. Surrogate tunggal -> 400 (regex `\p{Cs}` dengan flag `u`, bukan `isWellFormed`, agar aman untuk Node lama).
4. **Tes**: `npm test` 36 file, 3020 lulus; lint dan build frontend lulus (sesi utama).
5. **Masih terbuka**: uji migrasi di Neon `dev` (P1001), uji browser admin + member, commit/PR, syarat merge (snapshot prod, DB Preview dimigrasi sebelum Preview diuji, log build Production, Render). Usulan pembaruan `CLAUDE.md` (level akses: route pembayaran, 409 batal daftar saat sudah bayar, `terdaftarSaya.sudahBayar`, `htm`/`sudahBayar` di profil; Peta fitur) diajukan ke pemilik.

## Hasil T6 dan review (2026-12-14)

1. **Perubahan (web-dev)**: hanya `frontend/src/EventManagementPage.jsx` (+33/-212).
   1. Dihapus: bagian Team Settings dan Player Pots, state `config`, `GET/POST /api/config` dari form, helper `COLOR_OPTIONS`, `adjustArrayToSize`, `adjustPotsToTeamCount`, `deepCopy`, handler terkait, layar "Memuat konfigurasi...".
   2. Ditambah: input "Jumlah Tim *" (football, 2..10, default 2 untuk event baru, nilai tersimpan dipakai saat edit), validasi klien "Jumlah tim wajib diisi, bilangan bulat 2 sampai 10.", `jumlahTim` di payload, teks bantuan kuota baru.
   3. Tetap: `GET /api/config/formations`. Tidak diubah: `ConfigPage.jsx`, route `/api/config`, config global (tetap untuk pengacakan generik di halaman `/`). Tidak ada perubahan backend; pesan 409 kapasitas/formasi sudah punya terjemahan di `api.js`.
   4. Efek: form event tidak lagi menimpa config global, sehingga PER-FITUR bagian 5 no. 10 (F3 (d), event ganda bila `POST /api/config` gagal) tidak berlaku lagi setelah T6 di-merge.
2. **Tes**: lint dan build frontend lulus (sesi utama); `npm test` backend tidak relevan (tanpa perubahan backend). Uji browser: belum.
3. **Review T6**: tidak ada temuan wajib.

| No | Jenis | Temuan | Tindak lanjut |
| --- | --- | --- | --- |
| R1 | perlu dicek | Event football lama dengan `jumlahTim` NULL yang sudah punya pertandingan akan mendapat 409 saat diedit karena form mengirim default 2. Bukan regresi (kode lama mengirim config global, saat ini 3); server memang mewajibkan `jumlahTim` untuk football (`backend/services/eventService.js` sekitar baris 169-171) | Tidak diubah. Cek di DB dev apakah ada baris seperti itu bila Neon `dev` terjangkau (saat ini P1001): belum diketahui |
| R2 | perlu dicek | Event lama dengan `jumlahTim` di luar 2..10 harus dibetulkan admin sebelum bisa disimpan (konsisten dengan validasi server) | Dicatat; bisa dicek bersamaan dengan R1 |
| R3 | nit | Input Jumlah Tim/Formasi masih aktif walau event sudah punya pertandingan (server tetap menolak 409) | Bisa ditangani di T8 |
| R4 | nit | Teks bantuan kuota satu baris panjang | Opsional |

4. **Risiko 6** (pot generik tidak lagi diatur dari form event; admin memakai halaman `/`) perlu disampaikan di deskripsi PR.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-14 | Rencana dibuat (usulan, menunggu Q1-Q16) | perencana; disimpan sesi utama |
| 2026-12-14 | Disetujui pemilik dengan semua default Q1-Q16; mulai T6 di branch `feat/form-event-ringkas` (dibuat di atas `feat/rate-limit-login` karena dokumen bergantung padanya) | sesi utama |
| 2026-12-14 | Bagian "Progres tugas" dan "Hasil T6 dan review" ditambahkan: T6 selesai kecuali uji browser dan commit (koreksi: commit `6c43e40` dibuat sesi utama di hari yang sama); T1-T5, T7-T10 belum mulai (A/B menunggu PR rate limit di-merge, Q13); temuan review R1-R4 | dokumentator |
| 2026-12-14 | PR #24 (rate limit, `38f9343`) dan PR #25 (T6, `64d4cfd`) di-merge pemilik; branch bagian A `feat/htm-bayar-peserta` dari `64d4cfd`; T1 selesai (belum di-commit, 2778 tes lulus, migrasi belum diuji di DB dev karena P1001); T2 berjalan; checklist T1 dan catatan A1 ditambahkan | dokumentator |
| 2026-12-14 | T2 selesai (belum di-commit; 2878 tes lulus; uji DB dev tertunda P1001); checklist dan rincian T2 ditambahkan; T3 dan T4 sedang berjalan | dokumentator |
| 2026-12-14 | T3, T4, T5 selesai dan perbaikan bagian A (belum di-commit; 3020 tes lulus; uji DB dev dan uji browser belum); checklist T3/T4/T5 dan bagian "Hasil T3, T4, T5 dan perbaikan bagian A" ditambahkan; T7-T10 belum | dokumentator |
| 2026-12-14 | Bagian A di-commit `1e3c172` dan di-merge pemilik (PR #26 `67753a6`): checkbox commit T1-T4 dicentang, checklist PR A dan syarat merge tertunda ditambahkan. Bagian B dimulai di `feat/drawing-pot-event` dari `67753a6`: T7 selesai (belum di-commit; 3152 tes lulus; migrasi belum diuji di DB dev, P1001), checklist, rincian, dan catatan T7 ditambahkan; T8 dan tes celah T9 berjalan | dokumentator |
| 2026-12-14 | T8 dan T9 selesai beserta perbaikan bagian B (belum di-commit; 3297 tes lulus; lint/build lulus; uji migrasi di Neon `dev` dan uji browser belum): status T8/T9 [x], T10 sebagian; checklist T8, T9, PR B, koreksi rincian T7 (catatan no. 3), dan bagian "Hasil T8, T9 dan perbaikan bagian B" ditambahkan | dokumentator |
| 2026-12-14 | T10 selesai: usulan pembaruan `CLAUDE.md` disetujui pemilik ("lanjutkan") dan diterapkan sesi utama di `feat/drawing-pot-event` (belum di-commit, ikut PR B); status T10 [x], ringkasan no. 6 dan checklist T10 ditambahkan | dokumentator |
| 2026-12-14 | PR B di-merge pemilik (PR #27, commit `f834982`, merge `53ddeec`, termasuk `CLAUDE.md` T10): checkbox commit T7/T8/T9/T10 dan checklist PR B dicentang; "Syarat merge PR B yang belum terverifikasi" dan ringkasan no. 7 ditambahkan; rencana selesai kecuali verifikasi | dokumentator |
