# Keputusan: Jadwal pertandingan, statistik, dan MOTM (F5b, Q1-Q13)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-13 |
| Status | diterima |
| Pengambil keputusan | pemilik (menyetujui semua default usulan perencana) |
| Rujukan | BR-13, BR-14, BR-16; FR-27, FR-28, FR-29; [rencana/2026-12-13-pertandingan-f5b.md](../rencana/2026-12-13-pertandingan-f5b.md) (Q1-Q13, aturan A1-A16) |

## Konteks

1. Rencana F5b (jadwal, skor, statistik, MOTM) memuat 13 pertanyaan terbuka (Q1-Q13), masing-masing dengan default.
2. Pemilik menyetujui rencana F5b pada 2026-12-13 dengan semua default, sehingga default menjadi keputusan.
3. Pertanyaan "apakah statistik memberi poin" yang sebelumnya ditunda ke perencanaan F5b dijawab oleh Q1.

## Pilihan yang dipertimbangkan

Per pertanyaan: default perencana (dipilih) atau alternatif yang ditulis pemilik. Pemilik tidak menulis alternatif.

## Keputusan

| No | Pertanyaan | Keputusan |
| --- | --- | --- |
| Q1 | Statistik / MOTM memberi poin? | Tidak di F5b |
| Q2 | Cara membuat jadwal | Round robin (1 atau 2 putaran) + manual |
| Q3 | Lebih dari satu pertandingan untuk pasangan tim yang sama | Boleh |
| Q4 | Waktu pertandingan | `waktu_mulai` opsional, tanpa durasi |
| Q5 | Gol bunuh diri dicatat | Boleh (pemain tim lawan, tanpa assist; A6) |
| Q6 | Sumber skor | Dihitung dari kejadian `gol`; pencetak boleh tidak tercatat (A7) |
| Q7 | Jumlah MOTM | Satu per event, tabel `motm_event` |
| Q8 | Statistik dikunci setelah konfirmasi kehadiran / `completed` | Tidak dikunci (A10) |
| Q9 | Siapa yang boleh dicatat | Hanya pemain bertim dan, setelah konfirmasi kehadiran, yang hadir (A5, A8, A9) |
| Q10 | Hapus event yang sudah punya pertandingan | 409 (A14) |
| Q11 | Klasemen antar tim | Tidak di F5b |
| Q12 | Dua kartu kuning otomatis merah | Tidak |
| Q13 | Kapan member melihat hasil | Langsung, tanpa publikasi terpisah (member hanya baca; A16) |

Konfirmasi terkait (K1, K2) dicatat di file keputusan masing-masing:

1. K1: [2026-12-13-aturan-simpan-tim.md](2026-12-13-aturan-simpan-tim.md) diterima.
2. K2: [2026-12-13-kunci-setelah-konfirmasi.md](2026-12-13-kunci-setelah-konfirmasi.md) diterima; no. 7 dibatasi A15 (`POST /api/events/:id/save-teams` 409 bila event punya pertandingan).

### Tambahan 2026-12-13: interpretasi I1 dan I3 (diterima)

Pemilik memutuskan dua interpretasi yang muncul saat T2 dan T3 ([rencana](../rencana/2026-12-13-pertandingan-f5b.md), bagian "Hasil T2" dan "Hasil T3"):

| No | Pertanyaan | Keputusan |
| --- | --- | --- |
| I1 | Bolehkah `waktuMulai` dan `status` pertandingan diubah setelah pertandingan punya kejadian (gol/kartu)? | Boleh. Aturan A3 hanya mengunci penggantian `timA` / `timB` bila pertandingan sudah punya kejadian; hapus pertandingan tetap 409 bila ada kejadian |
| I3 | Bagaimana `waktuMulai` tanpa offset zona waktu ditafsirkan? | Dibaca sebagai WIB (+07:00), tidak bergantung zona waktu server. Input dengan offset (misalnya `Z` atau `+08:00`) tetap dihormati. Frontend tetap disarankan mengirim ISO 8601 lengkap dengan offset |

Contoh I3 (data dummy): `"2026-12-20T06:00:00"` disimpan sebagai `2026-12-19T23:00:00.000Z`; `"2026-12-20T06:00:00Z"` disimpan apa adanya.

## Konsekuensi

1. Tidak ada perubahan ledger `point_transactions` di F5b; poin dari statistik/MOTM butuh rencana baru bila diinginkan.
2. Tiga tabel baru aditif (`pertandingan`, `kejadian_pertandingan`, `motm_event`); skor tidak disimpan.
3. Statistik tetap bisa dikoreksi admin setelah konfirmasi kehadiran dan setelah `completed`.
4. Event yang punya pertandingan tidak bisa dihapus, diacak ulang lalu disimpan, atau diubah `jumlahTim` / formasi / `jenis` / status ke `draft` / `open` (A13-A15); admin harus menghapus pertandingan lebih dulu.
5. Klasemen dan aturan dua kartu kuning tidak dibuat; bisa diusulkan di rencana lain.
6. (I1) Admin dapat mengoreksi jadwal dan menandai pertandingan `selesai` / `terjadwal` kapan saja; mengganti tim yang bertanding harus didahului menghapus semua kejadiannya.
7. (I3) Hasil penyimpanan `waktuMulai` sama di server mana pun (lokal, Vercel, Render). Penerapan oleh api-dev bersama perbaikan temuan T3; perlu tes untuk input tanpa offset, dengan `Z`, dan dengan offset lain.

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-13 | Keputusan dicatat (diterima): semua default Q1-Q13 rencana F5b disetujui | pemilik (dicatat dokumentator) |
| 2026-12-13 | Tambahan I1 (A3 hanya mengunci ganti `timA`/`timB`) dan I3 (`waktuMulai` tanpa offset = WIB +07:00) diterima; konsekuensi no. 6-7 | pemilik (dicatat dokumentator) |
