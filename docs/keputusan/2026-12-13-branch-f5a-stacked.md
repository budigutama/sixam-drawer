# Keputusan: Branch F5a stacked di atas F4

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | [rencana/2026-12-13-drawing-jadwal-statistik.md](../rencana/2026-12-13-drawing-jadwal-statistik.md); [rencana/2026-12-13-kehadiran-poin.md](../rencana/2026-12-13-kehadiran-poin.md) |

## Konteks

1. F4 (`feat/points-f4`) selesai di branch tetapi belum di-merge ke `main` (menunggu uji browser, checklist deploy, cek env Preview Vercel).
2. F5a menyentuh `randomizerService`, `EventManagementPage`, dan `ProfilePage` yang juga diubah F4; mulai dari `main` berisiko konflik besar.

## Pilihan yang dipertimbangkan

1. Tunggu F4 di-merge, lalu buat F5a dari `main`. (ditolak: menunda F5a)
2. F5a dari `main` sekarang. (ditolak: konflik dengan F4)
3. F5a stacked dari `feat/points-f4`. (dipilih)

## Keputusan

1. Branch `feat/teams-f5a` dibuat dari `feat/points-f4` (`a1e99df`).
2. Setelah F4 di-merge ke `main`, base PR F5a diganti ke `main`.
3. Pembaruan branch dilakukan dengan merge (bukan rebase), tanpa mengubah riwayat git.

## Konsekuensi

1. Branch F5a membawa migrasi F4 `20261214090000_points_attendance`; build Preview Vercel menjalankan `prisma migrate deploy`. Env Preview wajib dicek pemilik sebelum push (README risiko no. 14).
2. F5a tidak bisa di-merge sebelum F4.
3. Diff PR F5a sebelum F4 di-merge memuat perubahan F4 bila base-nya `main`; selama itu base PR = `feat/points-f4`.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F5a) | pemilik (dicatat dokumentator) |
