# Keputusan: Leaderboard poin member

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-08, FR-54, [rencana/2026-12-13-kehadiran-poin.md](../rencana/2026-12-13-kehadiran-poin.md), [keputusan/2026-12-12-hak-akses-member.md](2026-12-12-hak-akses-member.md) |

## Konteks

Pertanyaan terbuka Q2: siapa yang boleh melihat leaderboard, periode apa, dan bagaimana urutan serta nilai seri.

## Pilihan yang dipertimbangkan

1. Leaderboard hanya untuk admin. (ditolak)
2. Semua member boleh melihat. (dipilih)
3. Periode: semua waktu saja / per bulan / semua waktu + per tahun. (dipilih: semua waktu + per tahun)

## Keputusan

1. Endpoint `GET /api/points/leaderboard?periode=semua|tahun&tahun=`, akses member (dan admin).
2. Hanya pemain aktif yang ditampilkan.
3. Tanpa `noHp` (aturan `services/playerPrivacy.js`).
4. Urutan: `totalPoin` (turun), lalu `jumlahHadir` (turun), lalu `nama` (naik).
5. Nilai seri (`totalPoin` dan `jumlahHadir` sama) mendapat rank yang sama.

## Konsekuensi

1. Endpoint baru wajib masuk tabel `ROUTES` di `backend/tests/accessControl.test.js` dan dites tanpa `noHp`.
2. Pemain nonaktif tidak muncul, tetapi baris ledger-nya tetap ada.
3. Periode per tahun dihitung dari tanggal (`tglEvent` atau waktu baris ledger): belum diketahui, ditetapkan api-dev di T2.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan awal (F4), menjawab Q2 | pemilik (dicatat dokumentator) |
