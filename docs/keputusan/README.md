# Catatan keputusan (ADR singkat)

Satu file per keputusan penting (arsitektur, keamanan, model data, proses).

## Daftar keputusan

| Tanggal | File | Ringkasan | Status |
| --- | --- | --- | --- |
| 2026-12-12 | [2026-12-12-metode-autentikasi.md](2026-12-12-metode-autentikasi.md) | JWT HS256 7 hari di header Authorization, `JWT_SECRET` dari env tanpa default; `jsonwebtoken`, `supertest` | diterima |
| 2026-12-12 | [2026-12-12-pemetaan-peran.md](2026-12-12-pemetaan-peran.md) | Role DB tetap `admin`/`user`; `user` = member dipetakan di `services/roles.js`, tanpa migrasi | diterima |
| 2026-12-12 | [2026-12-12-hak-akses-member.md](2026-12-12-hak-akses-member.md) | Member hanya baca; semua perubahan data, randomize, config, kelola user = admin. Tambahan F2: `noHp` milik sendiri hanya via `/api/me/profile`, profil hanya-baca. Tambahan F3: member daftar/batal pendaftaran diri sendiri (`playerId` dari akun) | diterima |
| 2026-12-12 | [2026-12-12-pembuatan-akun-member.md](2026-12-12-pembuatan-akun-member.md) | Admin membuat akun per pemain (akun massal dan self-register ditolak); username dari nama, bukan `noHp`; wajib ganti password saat login pertama; admin-pemain satu akun | diterima |
| 2026-12-12 | [2026-12-12-pencabutan-token.md](2026-12-12-pencabutan-token.md) | `tokenVersion` di User dan JWT; ganti password, reset oleh admin, dan logout menaikkannya; menyelesaikan R-04 setelah F2 di-merge | diterima |
| 2026-12-12 | [2026-12-12-nonaktif-pemain-dan-akun.md](2026-12-12-nonaktif-pemain-dan-akun.md) | Nonaktif pemain ikut menonaktifkan akun; aktif kembali tidak mengaktifkan akun | diterima |
| 2026-12-12 | [2026-12-12-pembukaan-pendaftaran.md](2026-12-12-pembukaan-pendaftaran.md) | F3: admin buka/tutup pendaftaran lewat status (`draft` -> `open` -> `closed` -> `completed`); tutup otomatis saat `batasDaftar`/`tglEvent` lewat atau hasil drawing tersimpan | diterima |
| 2026-12-12 | [2026-12-12-pembatalan-pendaftaran.md](2026-12-12-pembatalan-pendaftaran.md) | F3: member batal daftar hanya selama pendaftaran terbuka | diterima |
| 2026-12-12 | [2026-12-12-posisi-dan-kuota.md](2026-12-12-posisi-dan-kuota.md) | F3: member bebas pilih posisi yang masih ada kuotanya; admin memindahkan dengan cek kuota dan tidak boleh melebihi kuota | diterima |
| 2026-12-13 | [2026-12-13-waktu-pemberian-poin.md](2026-12-13-waktu-pemberian-poin.md) | F4 (Q1): poin diberikan setelah admin mengonfirmasi kehadiran (`kehadiranDikonfirmasiPada`), bukan saat daftar dan bukan saat `completed` | diterima |
| 2026-12-13 | [2026-12-13-leaderboard.md](2026-12-13-leaderboard.md) | F4 (Q2): semua member boleh lihat; semua waktu + per tahun; hanya pemain aktif; tanpa `noHp`; urut `totalPoin`, `jumlahHadir`, `nama`; seri = rank sama | diterima |
| 2026-12-13 | [2026-12-13-poin-event-lama.md](2026-12-13-poin-event-lama.md) | F4 (Q3): tanpa poin retroaktif otomatis / skrip massal; admin isi `nilaiPoin` lalu konfirmasi kehadiran per event | diterima |
| 2026-12-13 | [2026-12-13-bonus-poin-manual.md](2026-12-13-bonus-poin-manual.md) | F4 (Q4): bonus poin manual ditunda; ledger sudah mendukung `jenis = 'manual'` | diterima (ditunda) |
| 2026-12-13 | [2026-12-13-kunci-setelah-konfirmasi.md](2026-12-13-kunci-setelah-konfirmasi.md) | F4: setelah konfirmasi kehadiran `tglEvent` dan status dikunci, `nilaiPoin` boleh diubah (rekonsiliasi + peringatan UI), konfirmasi tidak bisa dibatalkan, konfirmasi tanpa peserta ditolak, hapus peserta hanya bila belum hadir dan tanpa ledger, drawing ulang dibiarkan | diusulkan (default aman oleh Claude; menunggu pemilik). **Update 2026-12-13: diterima** (K2 F5b); no. 7 dibatasi A15 (`save-teams` 409 bila ada pertandingan) |
| 2026-12-13 | [2026-12-13-status-setelah-simpan-tim.md](2026-12-13-status-setelah-simpan-tim.md) | F5a: simpan hasil drawing mengubah `draft`/`open` -> `closed`; `closed`/`completed` dibiarkan; admin menandai `completed` sendiri (sebelumnya selalu `completed`). Update 2026-12-13: akibatnya event `draft` terlihat member setelah simpan | diterima |
| 2026-12-13 | [2026-12-13-peserta-cadangan.md](2026-12-13-peserta-cadangan.md) | F5a: peserta melebihi kapasitas formasi x jumlah tim atau tanpa posisi valid menjadi cadangan; tampil di pratinjau, tidak disimpan ke tim; admin bisa ubah formasi/jumlah tim lalu acak ulang | diterima |
| 2026-12-13 | [2026-12-13-branch-f5a-stacked.md](2026-12-13-branch-f5a-stacked.md) | F5a: branch `feat/teams-f5a` stacked dari `feat/points-f4`; base PR diganti ke `main` setelah F4 di-merge; update via merge, bukan rebase | diterima |
| 2026-12-13 | [2026-12-13-aturan-simpan-tim.md](2026-12-13-aturan-simpan-tim.md) | F5a: simpan tim pada `draft` boleh dengan dialog peringatan (draft jadi terlihat member); body tanpa pemain ditolak 400; posisi di body bebas GK/DEF/MID/FW (admin boleh pindah posisi); hapus peserta/batal daftar ikut menghapus penugasan tim | diusulkan (default Claude; menunggu pemilik). **Update 2026-12-13: diterima** (K1 F5b); hapus peserta/simpan ulang 409 bila ada pertandingan (A14, A15) |
| 2026-12-13 | [2026-12-13-statistik-pertandingan.md](2026-12-13-statistik-pertandingan.md) | F5b (Q1-Q13): statistik/MOTM tanpa poin; jadwal round robin + manual; pasangan tim boleh berulang; `waktu_mulai` opsional; gol bunuh diri boleh; skor dari kejadian `gol`; satu MOTM per event; statistik tidak dikunci; hanya pemain bertim (dan hadir setelah konfirmasi); hapus event berjadwal 409; tanpa klasemen; tanpa 2 kuning = merah; member lihat hasil langsung. Tambahan 2026-12-13: I1 (A3 hanya mengunci ganti `timA`/`timB`), I3 (`waktuMulai` tanpa offset = WIB +07:00) | diterima |
| 2026-12-13 | [2026-12-13-menu-results-member.md](2026-12-13-menu-results-member.md) | Menu "Results" disembunyikan untuk member (menu member 4 item); route `/results` tidak diubah. Opsi lanjutan route `/results` `adminOnly` belum diputuskan. **Update 2026-12-13: opsi lanjutan diputuskan, route `/results` `adminOnly` (member diarahkan ke `/events`)** | diterima |
| 2026-12-14 | [2026-12-14-link-dokumentasi-event.md](2026-12-14-link-dokumentasi-event.md) | Link dokumentasi event (Q1-Q11): hanya `https`; maks. 20 link per event; field `url`, `judul`, `jenis`; URL duplikat 409; boleh ditambah di semua status; hapus event = CASCADE; tidak terkunci setelah konfirmasi; halaman `/events/:id/dokumentasi` + tautan di Profil Saya; branch bertumpuk dari F5b, merge setelah F5b; tanpa usulan link oleh member | diterima |
| 2026-12-14 | [2026-12-14-rate-limit-login.md](2026-12-14-rate-limit-login.md) | Rate limit login (Q1-Q14): tabel DB `login_attempts` (HMAC, retensi ~24 jam); ambang `ui` 5/15 mnt, `ip` 20/15 mnt, `u` 30/60 mnt; 429 generik + `retryAfter`; fail-open; reset password membuka kunci; kunci HMAC turunan `JWT_SECRET`; risiko `X-Forwarded-For` Render diterima sementara; `POST /api/me/password` tidak dibatasi | diterima |

## Keputusan yang ditunda

| Tanggal | Pertanyaan | Ditunda ke |
| --- | --- | --- |
| 2026-12-13 | Apakah statistik pertandingan (gol, assist, MOTM) memberi poin? | Perencanaan F5b ([rencana/2026-12-13-drawing-jadwal-statistik.md](../rencana/2026-12-13-drawing-jadwal-statistik.md)). **Diputuskan 2026-12-13**: tidak memberi poin di F5b (Q1), lihat [2026-12-13-statistik-pertandingan.md](2026-12-13-statistik-pertandingan.md) |
| 2026-12-13 | Menu "Results" untuk member: sembunyikan, arahkan ke `/events`, atau biarkan? (hasil generik `/results` hanya ada di state navigasi admin). Sementara tetap tampil (default yang disetujui pemilik untuk sidebar, 2026-12-13) | Rencana penutupan drawing T3 ([rencana/2026-12-13-penutupan-drawing-event.md](../rencana/2026-12-13-penutupan-drawing-event.md)); lihat juga [rencana/2026-12-13-sidebar-menu.md](../rencana/2026-12-13-sidebar-menu.md). **Diputuskan 2026-12-13**: disembunyikan untuk member, lihat [2026-12-13-menu-results-member.md](2026-12-13-menu-results-member.md) |
| 2026-12-13 | Jadikan route `/results` `adminOnly` (member yang membuka URL langsung dialihkan)? | Belum diputuskan; lihat opsi lanjutan di [2026-12-13-menu-results-member.md](2026-12-13-menu-results-member.md). **Diputuskan 2026-12-13**: ya, route `/results` `adminOnly`; lihat bagian "Keputusan lanjutan" di file yang sama |

## Nama file

`YYYY-MM-DD-<slug>.md`, contoh: `2026-12-12-metode-autentikasi.md`.

## Kerangka isi

```
# Keputusan: <judul>

| Atribut | Nilai |
| --- | --- |
| Tanggal | YYYY-MM-DD |
| Status | diusulkan / diterima / ditolak / digantikan oleh <file> |
| Pengambil keputusan | <nama peran> |
| Rujukan | BR-xx, FR-xx, rencana/<file>.md |

## Konteks
...

## Pilihan yang dipertimbangkan
1. ...

## Keputusan
...

## Konsekuensi
1. ...
```

Keputusan lama tidak dihapus; bila berubah, buat file baru dan tandai yang lama "digantikan oleh".
