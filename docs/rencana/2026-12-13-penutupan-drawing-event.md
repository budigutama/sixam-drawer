# Rencana: Penutupan perbaikan simpan dan tampil hasil drawing per event

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana (dicatat dokumentator) |
| Permintaan pemilik | "perbaiki simpan dan tampil hasil drawing per event" |
| Rujukan | BR-12, BR-16; FR-25, FR-26, FR-27, FR-61; [rencana F5](2026-12-13-drawing-jadwal-statistik.md) (F5a); [keputusan aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md); [keputusan kunci setelah konfirmasi](../keputusan/2026-12-13-kunci-setelah-konfirmasi.md) |
| Branch kerja | `fix/drawing-event-simpan-tampil` (= `origin/main` = `8eb8ca7`, belum ada commit di atasnya) |
| Status persetujuan | **menunggu** persetujuan pemilik (2026-12-13) |
| Migrasi | tidak perlu (skema tidak berubah) |

## Tujuan

1. Memastikan permintaan pemilik sudah terpenuhi oleh F5a (PR #12, `ce78924`) dan menutupnya dengan verifikasi, bukan
   dengan fitur baru.
2. Menutup sisa kecil: uji browser F5a, kebingungan menu "Results" untuk member, kode mati di `ResultsPage.jsx`, dan
   (bersyarat) kunci drawing setelah konfirmasi kehadiran.

## Kesimpulan verifikasi (kode `8eb8ca7`)

Diverifikasi sesi utama dan diperiksa ulang dokumentator 2026-12-13 dengan membaca kode dan `npx vitest run`.

| No | Temuan lama (PER-FITUR bagian 4) | Status di `8eb8ca7` | Bukti |
| --- | --- | --- | --- |
| 1 | `save-teams` tidak dipanggil UI | Teratasi (F5a) | `frontend/src/api.js` `saveEventTeams` baris 457 (memanggil `/events/:id/save-teams` baris 470); dipakai `EventTeamsPage.jsx` baris 189 |
| 2 | `ResultsPage.jsx` memakai format generik untuk hasil per event | Teratasi (F5a) | Hasil per event di `EventTeamsPage.jsx` (route `/events/:id/tim`, `App.jsx` baris 170-176); `ResultsPage.jsx` baris 16-23 kini khusus generik (`#CLR`), state lain diabaikan |
| 3 | "Acak ulang" per event memanggil `/api/randomize` generik | Teratasi (F5a) | Acak/Acak ulang per event memanggil `randomizeEventTeams` (`api.js` baris 447, `EventTeamsPage.jsx` baris 175, 288); `/results` tetap generik sesuai tujuannya |
| 4 | Pemain hilang saat tim tujuan penuh | Teratasi (F5a) | `randomizerService.js` baris 98-128: sisa dan peserta tanpa posisi valid masuk `cadangan`; respons `POST /api/events/:id/randomize` = `{ teams, cadangan }` (`server.js` baris 463-472) |

Pendukung lain:

1. Member melihat hasil tersimpan hanya-baca atau "Tim belum diumumkan" (`EventTeamsPage.jsx` baris 238-243, 381-393);
   tautan "Lihat tim" di Profil Saya (`ProfilePage.jsx` baris 220) dan di `/events` (`EventManagementPage.jsx` baris 1080).
2. Tes: `npx vitest run` di `backend/` pada `8eb8ca7`: **21 file, 1435 tes lulus** (dijalankan dokumentator 2026-12-13).
   Tes "tidak ada peserta hilang" sudah ada: `randomizerService.test.js` baris 62 ("all 8 placed ... nothing lost"),
   `teamsF5aGaps.test.js` baris 814 (properti 500 kasus `distributeByPot`: tiap pemain tepat sekali) dan baris 886
   (properti 200 event: tiap peserta tepat sekali di tim atau `cadangan`).
3. Belum ada: kunci acak/simpan setelah konfirmasi kehadiran (tidak ada cek `kehadiranDikonfirmasiPada` di
   `randomizerService.js`; UI hanya memberi peringatan, `EventTeamsPage.jsx` baris 444). Uji browser F5a belum tercatat.

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Tes regresi "tidak ada peserta hilang" bila belum ada. Catatan dokumentator: tampaknya sudah tercakup (lihat Pendukung no. 2); penguji cukup mengonfirmasi atau menambah kasus yang kurang | penguji | `backend/tests/randomizerService.test.js` atau `backend/tests/teamsF5aGaps.test.js` (hanya bila perlu) | `cd backend && npm test` |
| T2 | Uji browser checklist F5a di DB dev (checklist deploy F5a no. 3-6 di rencana F5) dengan akun admin dan member dummy | penguji / pemilik | tidak ada (manual) | Checklist F5a no. 6: acak, acak ulang, cadangan, simpan pada draft/open (dialog), "Peserta tanpa tim", hapus peserta setelah simpan, tampilan member, "Lihat tim" di Profil Saya |
| T3 | (opsional) Sembunyikan atau arahkan menu "Results" untuk member (hasil generik hanya ada di state navigasi admin); hapus kondisi mati `if (i < 7)` di dalam `for (i < 5)` | web-dev | `frontend/src/App.jsx` (menu baris 116), `frontend/src/ResultsPage.jsx` (baris 61) | `cd frontend && npm run lint && npm run build`; cek menu sebagai member dummy |
| T4 | (bersyarat, hanya bila pemilik setuju) `POST /api/events/:id/randomize` dan `save-teams` membalas 409 setelah kehadiran dikonfirmasi; tombol di UI dinonaktifkan | api-dev, web-dev | `backend/services/randomizerService.js`, `backend/tests/` (tes baru), `frontend/src/EventTeamsPage.jsx` | `cd backend && npm test`; lint + build frontend |
| T5 | Review perubahan T1-T4 | reviewer | - | Baca diff, cek akses dan tes |
| T6 | Dokumentasi: PER-FITUR v4 (sudah disusun 2026-12-13 dari `8eb8ca7`), LOG, centang rencana ini, FSD bila T4 jalan | dokumentator | `docs/` | - |

## Risiko

1. T4 mengubah perilaku: admin tidak bisa memperbaiki tim setelah konfirmasi kehadiran. Saat ini poin tidak terpengaruh
   drawing ulang (reviewer F4 R5), jadi risiko membiarkannya rendah.
2. Menyembunyikan menu "Results" (T3) bisa membingungkan admin bila tautan ikut hilang; cukup untuk member.
3. Status deploy F5a ke produksi dan apakah snapshot DB diambil sebelumnya: belum diketahui. F5a tanpa migrasi, tetapi
   build Vercel menjalankan `prisma migrate deploy` (migrasi F4 ikut bila belum).
4. Event football lama dengan `formasi` null/rusak ditolak 400 saat acak/simpan (README risiko no. 17); jumlahnya belum diketahui.

## Pertanyaan terbuka

1. Setuju permintaan ini ditutup sebagai "sudah ditangani F5a" + tugas T1-T6 di atas (tanpa fitur baru)?
2. Kunci acak/simpan setelah konfirmasi kehadiran (T4): ya atau tidak? (Default sekarang: dibiarkan, lihat [keputusan kunci setelah konfirmasi](../keputusan/2026-12-13-kunci-setelah-konfirmasi.md).)
3. Empat default di [keputusan aturan simpan tim](../keputusan/2026-12-13-aturan-simpan-tim.md) (simpan pada draft, body tanpa pemain, posisi bebas, hapus peserta menghapus penugasan): disetujui?
4. Menu "Results" untuk member: sembunyikan, arahkan ke `/events`, atau biarkan? **Terjawab 2026-12-13: disembunyikan** ([keputusan](../keputusan/2026-12-13-menu-results-member.md)). Lanjutan belum diputuskan: route `/results` dijadikan `adminOnly`? **Terjawab 2026-12-13: ya, `adminOnly`** (dikerjakan di `feat/sidebar-menu`, rencana sidebar T6).
5. Perlu riwayat versi drawing (menyimpan hasil lama saat simpan ulang)? Bila ya, ini fitur baru dengan migrasi dan rencana terpisah.
6. Selaraskan Peta fitur `CLAUDE.md` (mis. modul 2 masih [sebagian] padahal 2.1-2.5 [ada]; 3.1.4 sudah [ada] dengan rincian F5a). Dokumentator tidak mengubah `CLAUDE.md`.
7. Status deploy F5a ke produksi dan snapshot DB sebelum deploy: belum diketahui; mohon konfirmasi pemilik.

## Checklist progres

- [ ] Persetujuan pemilik
- [ ] T1 tes regresi "tidak ada peserta hilang" (konfirmasi tes yang ada / tambah)
- [ ] T2 uji browser checklist F5a di DB dev
- [ ] T3 (opsional) menu Results untuk member + hapus `if (i < 7)`
  - [x] Bagian menu: `NavLink` `/results` disembunyikan untuk member (`isAdmin &&` di `App.jsx`), dikerjakan sesi utama 2026-12-13 di branch `feat/sidebar-menu` (belum di-commit); lint, build, 1435 tes lulus
  - [ ] Bagian hapus kondisi mati `if (i < 7)` di `ResultsPage.jsx` (baris 61): masih terbuka
  - [x] (tambahan 2026-12-13) Route `/results` `adminOnly`: member diarahkan ke `/events`; dikerjakan sesi utama di `feat/sidebar-menu` (belum di-commit); lint, build, 1435 tes lulus
  - [ ] (tambahan 2026-12-13) Bersihkan cabang tampilan member yang kini tidak terjangkau di `ResultsPage.jsx` (`isAdmin ? ... : ...` sekitar baris 85, `isAdmin &&` sekitar baris 106); dapat digabung dengan penghapusan `if (i < 7)`
- [ ] T4 (bersyarat) kunci acak/simpan 409 setelah konfirmasi kehadiran
- [ ] T5 review
- [ ] T6 dokumentasi (PER-FITUR v4 sudah disusun 2026-12-13; sisa: LOG per tugas dan centang)

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Rencana dicatat dari hasil perencana; status menunggu persetujuan | dokumentator |
| 2026-12-13 | T3 bagian menu selesai (keputusan pemilik: menu Results disembunyikan untuk member, dikerjakan di `feat/sidebar-menu`); pertanyaan no. 4 terjawab; bagian `if (i < 7)` tetap terbuka. Rujukan "menu baris 116" di T3 usang (kini blok `NavLink` sidebar) | dokumentator |
| 2026-12-13 | T3: route `/results` `adminOnly` selesai (keputusan pemilik, `feat/sidebar-menu`); sub-tugas baru bersihkan cabang member mati di `ResultsPage.jsx`; `if (i < 7)` tetap terbuka | dokumentator |
