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
3. Hanya frontend; tidak ada perubahan endpoint, akses server, model data, atau migrasi.
4. Kondisi mati `if (i < 7)` di dalam `for (i < 5)` (`ResultsPage.jsx` baris 61) tidak termasuk keputusan ini; tetap terbuka di rencana penutupan T3.

## Opsi lanjutan (belum diputuskan)

| No | Opsi | Catatan |
| --- | --- | --- |
| 1 | Jadikan route `/results` `adminOnly` (`<ProtectedRoute adminOnly>`) | Member yang membuka URL langsung akan dialihkan seperti route admin lain (`/`, `/users`). Perubahan kecil di `App.jsx`; menunggu keputusan pemilik |

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Dibuat dari keputusan pemilik; perubahan dikerjakan sesi utama di branch `feat/sidebar-menu` (belum di-commit) | dokumentator |
