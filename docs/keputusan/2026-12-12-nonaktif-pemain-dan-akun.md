# Keputusan: Menonaktifkan pemain ikut menonaktifkan akun

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik proyek |
| Rujukan | BR-03, BR-04, BR-05, FR-04, FR-12, FR-14, [rencana/2026-12-12-akun-member.md](../rencana/2026-12-12-akun-member.md) |

## Konteks

Hapus pemain bersifat soft delete (`Player.isActive = false`, FR-12). Setelah `Player` terhubung ke `User` (F2),
perlu ditentukan nasib akun bila pemainnya dinonaktifkan atau diaktifkan kembali.

## Pilihan yang dipertimbangkan

1. Status akun tidak terpengaruh status pemain.
2. Nonaktif pemain ikut menonaktifkan akun; aktif kembali tidak otomatis mengaktifkan akun.
3. Status akun selalu mengikuti status pemain (dua arah).

## Keputusan

1. Menonaktifkan pemain ikut menonaktifkan akun terkait (`User.isActive = false`). Karena `requireAuth` membaca `isActive` dari DB, sesi langsung terputus.
2. Mengaktifkan kembali pemain TIDAK mengaktifkan akun; admin mengaktifkan akun secara terpisah lewat Kelola User.

## Konsekuensi

1. Tidak ada akun aktif untuk pemain yang sudah keluar.
2. Pengaktifan akun selalu keputusan sadar admin.
3. Akun admin yang terhubung ke pemain juga ikut nonaktif bila pemainnya dinonaktifkan; aturan "admin tidak bisa menonaktifkan diri sendiri" (FR-04) untuk kasus ini: penanganan belum diketahui, ditetapkan api-dev di T2.
