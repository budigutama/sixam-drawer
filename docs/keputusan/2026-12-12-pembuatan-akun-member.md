# Keputusan: Pembuatan akun member oleh admin, per pemain

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik proyek |
| Rujukan | BR-04, BR-05, FR-14, FR-15, [rencana/2026-12-12-akun-member.md](../rencana/2026-12-12-akun-member.md) |

## Konteks

F2 menghubungkan `Player` dengan `User` agar member bisa login. Perlu ditentukan siapa yang membuat akun dan bagaimana.

## Pilihan yang dipertimbangkan

| Opsi | Isi | Hasil | Alasan |
| --- | --- | --- | --- |
| a | Admin membuat akun satu per satu dari data pemain | dipilih | Admin mengontrol siapa yang mendapat akun; sesuai pola "perubahan data oleh admin" |
| b | Akun dibuat massal untuk semua pemain | ditolak | Banyak akun tidak terpakai dengan password awal yang harus dibagikan sekaligus; permukaan serangan membesar, apalagi rate limit login belum ada (R-05) |
| c | Member mendaftar sendiri (self-register) | ditolak | Butuh verifikasi identitas dan pencocokan ke data pemain; membuka endpoint publik baru dan risiko akun palsu |

## Keputusan

1. Admin membuat akun per pemain lewat `POST /api/players/:id/account` (tombol di halaman Pemain).
2. Username disarankan dari `nama` pemain (contoh dummy: `budi.santoso`), bukan dari `noHp`, agar nomor HP tidak terbuka lewat username.
3. Akun baru wajib ganti password saat login pertama: `User.mustChangePassword = true`, ditegakkan di server (403 `MUST_CHANGE_PASSWORD`), bukan hanya di UI.
4. Password awal diserahkan admin di luar aplikasi.
5. Admin yang juga pemain cukup memakai satu akun (role `admin`) yang dihubungkan ke data pemainnya lewat `PATCH /api/users/:id` (`playerId`); tidak perlu akun member terpisah.

## Konsekuensi

1. Satu pemain paling banyak satu akun (`User.playerId` `@unique`).
2. Kelola User mendapat aksi hubungkan / lepas pemain.
3. Self-register dapat ditinjau ulang kelak lewat keputusan baru.
