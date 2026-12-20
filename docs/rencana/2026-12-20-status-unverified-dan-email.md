# Rencana: status user Unverified / Aktif / Nonaktif dan email pemain

Tanggal: 2026-12-20. Status: **disetujui** (2026-12-20, default P1-P4).
Lanjutan dari `2026-12-19-daftar-member-mandiri.md` (PR #42).

## Kebutuhan

1. Status user: **Unverified**, **Aktif**, **Nonaktif**.
   - Daftar mandiri -> Unverified. User bisa login dan membuka semua menu member, tetapi **tidak bisa
     mendaftar event dan tidak bisa memesan merchandise (PO)**.
   - Admin memverifikasi -> Aktif. Nonaktif -> tidak bisa login (seperti sekarang).
2. Field `email` di data pemain.

## Desain status (tanpa kolom status baru)

Status dihitung dari kolom yang sudah ada:

| Status | Aturan |
| --- | --- |
| Nonaktif | `users.is_active = false` |
| Unverified | aktif, `daftar_mandiri = true`, `disetujui_pada IS NULL` |
| Aktif | aktif dan bukan Unverified (akun buatan admin selalu Aktif) |

- Daftar mandiri: user **dan** pemain dibuat `isActive = true` (sebelumnya false), `disetujuiPada` null.
- Login: akun Unverified login normal dan mendapat token. Respons 403 `MENUNGGU_PERSETUJUAN` dihapus.
- `GET /api/me` dan respons login menambah `terverifikasi: boolean` (satu-satunya info baru untuk member;
  `daftarMandiri`/`disetujui*` tetap admin-only).
- Ditolak untuk Unverified dengan 403 `BELUM_TERVERIFIKASI`, pesan "Akun Anda belum diverifikasi admin.
  Hubungi admin untuk verifikasi.":
  - `POST /api/events/:id/registration` (daftar event diri sendiri),
  - `POST /api/merchandise/:id/pesanan` (pesan PO).
  - Batal daftar / batal pesanan tetap boleh (tidak mungkin punya, tapi tidak perlu diblok).
- Verifikasi admin: endpoint tetap `POST /api/users/:id/setujui` (mengisi `disetujuiPada/Oleh`; aktifkan bila perlu).
  Di UI tombol berganti nama **Verifikasi**. Syarat: `daftarMandiri` dan `disetujuiPada` null (boleh aktif atau nonaktif).
- Tolak (`/tolak`, hapus permanen) tetap hanya untuk Unverified tanpa data terkait.
- PATCH user Unverified: toggle aktif/nonaktif **boleh**; ubah peran dan hubungkan/lepas pemain tetap ditolak 409
  sampai diverifikasi.
- Pemain Unverified **tetap disembunyikan** dari daftar pemain member (nama berasal dari form publik). Di
  leaderboard otomatis tidak muncul berarti (poin 0) - ikut disaring juga supaya konsisten.
- Admin tetap boleh menambahkan pemain Unverified ke event secara manual (seperti aturan minimum poin).

### Migrasi data (prod)

Akun daftar mandiri yang sekarang menunggu (`daftar_mandiri AND disetujui_pada IS NULL AND NOT is_active`)
diubah menjadi aktif (user dan pemainnya), sehingga statusnya menjadi Unverified dan bisa login.
Aman karena PATCH untuk akun menunggu diblok sejak #42, jadi belum ada yang dinonaktifkan admin.

## Email pemain

- Kolom `players.email` (teks, opsional). Di skema Prisma: `email String?`.
- Migrasi: `ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "email" TEXT;` supaya tidak gagal bila kolom sudah
  dibuat manual di database (lihat pertanyaan P1).
- Validasi: dipangkas, huruf kecil, maks. 254 karakter, format sederhana `nama@domain.tld`; kosong -> null.
- Privasi: sama seperti `noHp` - hanya admin, plus milik sendiri di `GET /api/me/profile`.
  Ditambahkan ke `PRIVATE_PLAYER_FIELDS` (`services/playerPrivacy.js`) dan tes privasi.
- Diisi di: form tambah/edit pemain (admin), form `/daftar` (opsional), tampil di Profil Saya dan tabel pemain admin.
- Tidak unik (satu email boleh dipakai beberapa pemain, mis. keluarga) - lihat P2.

## Frontend

- Kelola User: kolom Status berisi badge Unverified / Aktif / Nonaktif; saring "Unverified" (mengganti
  "Menunggu persetujuan"); tombol Verifikasi + Tolak di baris Unverified; toggle aktif tetap ada.
- Beranda admin: "N member belum diverifikasi".
- Member Unverified: banner di Beranda dan Profil "Akun Anda belum diverifikasi admin..."; tombol Daftar event
  dan Pesan merchandise nonaktif dengan alasan yang sama.
- Login: pesan "menunggu persetujuan" dihapus; layar sukses `/daftar` diubah: "Akun sudah dibuat dan bisa langsung
  login. Untuk ikut event dan PO, tunggu verifikasi admin."

## Tugas

- [ ] T1 api-dev: migrasi (email + data), status, blok event/PO, `terverifikasi`, email + privasi, tes.
- [ ] T2 web-dev: status badge/saring/Verifikasi, banner + tombol nonaktif, email di form/profil/tabel, `/daftar`.
- [ ] T3 reviewer, T4 perbaikan, build + `npm test`.

## Pertanyaan (default dipakai bila disetujui tanpa catatan)

- **P1.** Kolom email "sudah tersedia di database": di repo belum ada di skema maupun migrasi. Apakah kolom itu
  dibuat manual di database (prod/dev), dan namanya `email` di tabel `players`? Default: ya, nama `email`, migrasi
  memakai `IF NOT EXISTS`.
- **P2.** Email unik per pemain? Default: tidak unik.
- **P3.** Email wajib saat daftar mandiri? Default: opsional.
- **P4.** Pemain Unverified tetap disembunyikan dari daftar pemain member? Default: ya.
