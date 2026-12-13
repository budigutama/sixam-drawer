# Rencana: Menu sidebar kiri yang bisa disembunyikan

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Perencana | perencana / sesi utama (dicatat dokumentator) |
| Permintaan pemilik | Ubah menu atas menjadi sidebar kiri yang bisa di-hide |
| Rujukan | Perubahan UI/navigasi saja; tidak menambah BR/FR. Terkait FSD 1.5 (`App.jsx`) |
| Branch kerja | `feat/sidebar-menu` (dari `origin/main` = `c1c28d2`) |
| Status persetujuan | **disetujui** pemilik 2026-12-13 |
| Status pengerjaan | dikerjakan (T1-T4 selesai di working copy, sudah di-stage); menunggu commit, PR, dan merge oleh manusia. Update 2026-12-13: T1-T4 sudah di-commit `fec336f`; perubahan T5 (menu Results member) belum di-commit; menunggu PR dan merge oleh manusia. Update 2026-12-13: T5 di-commit `29eeaa5`; T6 (route `/results` `adminOnly`) selesai di working copy, belum di-commit. Update 2026-12-13: T6 di-commit `f540a0b`; PR #15 (`75a5020`) dan PR #16 (`7a8a6d9`) di-merge ke `main` dan **live di prod** (prod menyajikan `index-D2oSOXRZ.js`, diverifikasi sesi utama setelah redeploy; deploy PR #16 sempat gagal) |
| Migrasi | tidak perlu (hanya frontend) |

## Tujuan

1. Mengganti menu header atas dengan sidebar kiri, dengan penanda menu aktif.
2. Sidebar bisa disembunyikan di desktop (preferensi diingat) dan menjadi overlay di HP.
3. Tidak mengubah logika menu per peran maupun alur `mustChangePassword`.

## Default yang disetujui pemilik (2026-12-13)

| No | Pilihan | Default |
| --- | --- | --- |
| 1 | Saat di-hide | Sidebar hilang penuh (bukan mode ikon) |
| 2 | Label menu | Tetap sama (Configuration, Players, Events, Results, Leaderboard, Kelola User, Profil Saya) |
| 3 | Menu "Results" untuk member | Tetap tampil; keputusan akhir masih terbuka (lihat [keputusan/README.md](../keputusan/README.md), bagian ditunda). **Update 2026-12-13: diputuskan pemilik, disembunyikan untuk member** ([keputusan](../keputusan/2026-12-13-menu-results-member.md)); lihat T5 |

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Sidebar kiri + `NavLink` dengan penanda menu aktif; `/login` tanpa sidebar | web-dev | `frontend/src/App.jsx`, `App.css`, `index.css` | lint, build, cek visual |
| T2 | Tombol ☰ untuk hide/show; preferensi desktop di `localStorage` kunci `sidebarHidden` | web-dev | `frontend/src/App.jsx`, `App.css` | cek visual desktop terbuka/tersembunyi |
| T3 | Mode HP (lebar ≤ 768px): sidebar tertutup default, overlay saat ☰; tertutup saat navigasi, klik backdrop, atau Escape | web-dev | `frontend/src/App.jsx`, `App.css` | cek visual emulasi 390px |
| T4 | Build ke `backend/public/`, review, dokumentasi | web-dev, reviewer, dokumentator | `backend/public/index.html`, `backend/public/assets/*`, `docs/` | `npm run lint`, `npm run build`, `npm test` backend |
| T5 | (tambahan 2026-12-13, keputusan pemilik) Sembunyikan menu "Results" untuk member: `NavLink` `/results` dibungkus `isAdmin &&`; route `/results` tidak diubah; build ulang | sesi utama, dokumentator | `frontend/src/App.jsx`, `backend/public/index.html`, `backend/public/assets/*`, `docs/` | `npm run lint`, `npm run build`, `npm test` backend |
| T6 | (tambahan 2026-12-13, keputusan pemilik) Route `/results` dijadikan `<ProtectedRoute adminOnly>`; member yang membuka URL langsung diarahkan ke `homeFor(member)` = `/events`; build ulang | sesi utama, dokumentator | `frontend/src/App.jsx`, `backend/public/index.html`, `backend/public/assets/*`, `docs/` | `npm run lint`, `npm run build`, `npm test` backend; cek member ke `/results` berakhir di `/events` |

## Risiko

1. Belum diuji dengan login sungguhan ke backend (cek visual memakai sesi palsu dan data API dimatikan).
2. Overlay HP belum punya focus trap / `inert`; fokus keyboard bisa keluar dari overlay (saran reviewer, tidak dikerjakan).
3. Nomor baris `App.jsx` yang dirujuk dokumen lain (mis. PER-FITUR temuan 15 "baris 116") berubah karena `App.jsx` ditulis ulang.

## Pertanyaan terbuka

1. Menu "Results" untuk member: sembunyikan, arahkan ke `/events`, atau biarkan? (sama dengan pertanyaan no. 4 [rencana penutupan drawing](2026-12-13-penutupan-drawing-event.md) dan PER-FITUR bagian 5 no. 18). **Terjawab 2026-12-13: disembunyikan** ([keputusan](../keputusan/2026-12-13-menu-results-member.md)).
2. Perlu focus trap / `inert` di overlay HP?
3. Ikon tab `/vite.svg` tidak ada (sudah begitu sebelum perubahan ini): diganti logo atau dibiarkan?
4. (baru 2026-12-13) Route `/results` dijadikan `adminOnly`? Saat ini member yang membuka URL langsung masih masuk ke halaman kosong. Belum diputuskan. **Terjawab 2026-12-13: ya, `adminOnly`** ([keputusan](../keputusan/2026-12-13-menu-results-member.md), bagian "Keputusan lanjutan"); lihat T6.

## Checklist progres

- [x] T1 sidebar + `NavLink` aktif (web-dev, 2026-12-13)
- [x] T2 tombol ☰ + `localStorage` `sidebarHidden` (web-dev, 2026-12-13)
- [x] T3 overlay HP ≤ 768px, tutup saat navigasi/backdrop/Escape (web-dev, 2026-12-13)
- [x] T4 build (aset `index-hvo9Gr5b.js`, `index-DO1tmKvk.css`), review, dokumentasi (2026-12-13)
- [x] T5 menu "Results" disembunyikan untuk member (sesi utama, 2026-12-13; aset `index-D1hsqd23.js` menggantikan `index-hvo9Gr5b.js`, CSS tetap `index-DO1tmKvk.css`; belum di-commit). Update 2026-12-13: di-commit `29eeaa5`
- [x] T6 route `/results` `adminOnly` (sesi utama, 2026-12-13; aset `index-D2oSOXRZ.js` menggantikan `index-D1hsqd23.js`, CSS tetap `index-DO1tmKvk.css`; belum di-commit)
- [ ] Uji dengan login sungguhan ke backend (DB dev)
- [x] Commit, PR ke `main`, review dan merge oleh manusia (PR #15 `75a5020`, PR #16 `7a8a6d9`; live di prod 2026-12-13 setelah redeploy, prod menyajikan `index-D2oSOXRZ.js`, diverifikasi sesi utama)

## Hasil

1. Perbaikan dari review: (1) overlay HP terbuka lagi setelah logout/login, Back/Forward, atau resize: diganti boolean `mobileOpen` yang di-reset saat pindah halaman, logout, atau ganti mode; (2) rata teks konten dikembalikan ke tengah; (3) batas lebar 1280px dikembalikan di `.app-main`; plus `.login-card` `box-sizing: border-box`, fokus pindah ke menu saat overlay dibuka dan kembali ke ☰ setelah Escape, `aria-label` "Buka menu"/"Tutup menu".
2. Reviewer: tidak ada masalah keamanan.
3. Tes: `npm run lint` 0 error/warning; `npm run build` berhasil; `npm test` backend 21 file, 1435 tes lulus.
4. Cek visual (Edge headless + emulasi perangkat, data API dimatikan, sesi palsu, tanpa DB): sidebar desktop terbuka/tersembunyi; menu admin 7 item, member 5 item; menu aktif ditandai; HP 390px tertutup default dan overlay saat ☰; halaman login HP tanpa overflow (`scrollWidth` = 390).
5. T5 (2026-12-13): menu member kini 4 item (Players, Events, Leaderboard, Profil Saya); admin tetap 7. Cek visual pada butir 4 ("member 5 item") berlaku sebelum T5. `npm run lint` lulus, `npm run build` lulus, `npm test` backend 21 file, 1435 tes lulus.
6. T6 (2026-12-13): route `/results` `adminOnly`. `npm run lint` lulus, `npm run build` lulus, `npm test` backend 21 file, 1435 tes lulus. Cek Edge headless (sesi palsu, API dimatikan, tanpa DB): member ke `/results` berakhir di `/events`; admin tetap di `/results`. Sisa (di luar rencana ini, rencana penutupan T3): cabang tampilan member di `ResultsPage.jsx` (sekitar baris 85 dan 106) kini tidak terjangkau, dan `if (i < 7)` (baris 61); belum dibersihkan.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Rencana dicatat (disetujui, T1-T4 selesai) | dokumentator |
| 2026-12-13 | T5 ditambahkan: menu Results disembunyikan untuk member (menu member 4 item); pertanyaan terbuka no. 1 terjawab, no. 4 baru (route `/results` `adminOnly`); catatan commit `fec336f` | dokumentator |
| 2026-12-13 | T6 ditambahkan dan dicentang: route `/results` `adminOnly` (keputusan pemilik); pertanyaan no. 4 terjawab; koreksi: T5 sudah di-commit `29eeaa5` | dokumentator |
| 2026-12-13 | Commit/PR/merge dicentang: PR #15 dan #16 di `main` dan live di prod (deploy PR #16 sempat gagal, berhasil setelah redeploy; lihat [rencana migrasi deploy aman](2026-12-13-migrasi-deploy-aman.md)). Uji login sungguhan: belum diketahui | dokumentator |
