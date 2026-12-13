# Keputusan: Menu "Results" disembunyikan untuk member

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-19 (pengacakan generik), FSD 1.5 (navigasi v0.10.2/v0.10.3), [rencana sidebar](../rencana/2026-12-13-sidebar-menu.md), [rencana penutupan drawing](../rencana/2026-12-13-penutupan-drawing-event.md) T3, PER-FITUR temuan 15 dan keputusan no. 18 |

## Konteks

1. Sejak F5a, `/results` (`ResultsPage.jsx`) hanya menampilkan hasil pengacakan generik. Hasil drawing per event ada di `/events/:id/tim`.
2. Hasil generik hanya ada di state navigasi (`location.state`) setelah admin mengacak; member yang membuka menu "Results" melihat halaman kosong.
3. Pengacakan generik (`POST /api/randomize`) sudah dibatasi admin di server.
4. Saat sidebar disetujui (2026-12-13), menu "Results" untuk member sementara tetap tampil dan keputusan akhir ditunda.

## Pilihan yang dipertimbangkan

1. Sembunyikan menu "Results" untuk member.
2. Arahkan menu "Results" member ke `/events`.
3. Biarkan tampil (status sebelumnya).

## Keputusan

Pilihan 1. Tautan `/results` di sidebar dibungkus `isAdmin &&` di `frontend/src/App.jsx`, dengan komentar bahwa `/results` hanya pengacakan generik (admin) dan hasil event ada di `/events/:id/tim`.

## Konsekuensi

1. Menu member: 4 item (Players, Events, Leaderboard, Profil Saya). Menu admin tetap 7 item.
2. Route `/results` TIDAK diubah: tetap `ProtectedRoute` tanpa `adminOnly`. Member yang membuka URL langsung masih masuk ke halaman kosong. Server tetap menolak `POST /api/randomize` dari member.
   Update 2026-12-13: digantikan oleh opsi lanjutan no. 1 (diputuskan), route kini `adminOnly`; lihat bagian "Opsi lanjutan".
3. Hanya frontend; tidak ada perubahan endpoint, akses server, model data, atau migrasi.
4. Kondisi mati `if (i < 7)` di dalam `for (i < 5)` (`ResultsPage.jsx` baris 61) tidak termasuk keputusan ini; tetap terbuka di rencana penutupan T3.

## Opsi lanjutan (belum diputuskan)

| No | Opsi | Catatan |
| --- | --- | --- |
| 1 | Jadikan route `/results` `adminOnly` (`<ProtectedRoute adminOnly>`) | Member yang membuka URL langsung akan dialihkan seperti route admin lain (`/`, `/users`). Perubahan kecil di `App.jsx`; menunggu keputusan pemilik |

Update 2026-12-13: opsi no. 1 **diputuskan pemilik (diterima)**; tabel di atas dipertahankan sebagai riwayat.

## Keputusan lanjutan (2026-12-13): route `/results` khusus admin

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |

1. `frontend/src/App.jsx`: route `/results` kini `<ProtectedRoute adminOnly>` (sebelumnya `<ProtectedRoute>`).
2. Member yang membuka `/results` langsung diarahkan ke `homeFor(member)` = `/events`, sama seperti `/` dan `/users`. Admin tetap di `/results`.
3. Hanya frontend; akses server tidak berubah (`POST /api/randomize` sudah admin). Tidak ada endpoint, model data, atau migrasi baru.
4. Build baru: `backend/public/assets/index-D2oSOXRZ.js` menggantikan `index-D1hsqd23.js`; CSS tetap `index-DO1tmKvk.css`.
5. Verifikasi sesi utama: `npm run lint` lulus, `npm run build` lulus, `npm test` backend 21 file, 1435 tes lulus. Cek Edge headless (sesi palsu, API dimatikan, tanpa DB): member ke `/results` berakhir di `/events`; admin tetap di `/results`. Belum diuji dengan login sungguhan.
6. Sisa: `ResultsPage.jsx` masih punya cabang tampilan member (`isAdmin ? ... : ...` sekitar baris 85 dan `isAdmin &&` sekitar baris 106) yang kini tidak terjangkau, plus kondisi mati `if (i < 7)` di dalam `for (i < 5)` (baris 61). Belum dibersihkan; tercatat di rencana penutupan T3.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Dibuat dari keputusan pemilik; perubahan dikerjakan sesi utama di branch `feat/sidebar-menu` (belum di-commit) | dokumentator |
| 2026-12-13 | Koreksi: perubahan menu (pilihan 1) sudah di-commit `29eeaa5` | dokumentator |
| 2026-12-13 | Opsi lanjutan no. 1 diputuskan pemilik: route `/results` `adminOnly`; konsekuensi no. 2 digantikan; sisa pembersihan `ResultsPage.jsx` dicatat. Perubahan di working copy `feat/sidebar-menu`, belum di-commit | dokumentator |
