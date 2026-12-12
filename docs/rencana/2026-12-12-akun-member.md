# Rencana: Akun member — relasi Player <-> User, profil member, ganti password, pencabutan token (Fase F2)

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Perencana | perencana (agen) |
| Rujukan | BR-04, BR-05; FR-14, FR-15 (juga FR-05 dan risiko FSD R-04) |
| Status persetujuan | disetujui (2026-12-12, oleh pemilik) |
| Branch | `feat/member-f2`, bertumpuk di atas `feat/auth-f1` |
| Keputusan terkait | [keputusan/2026-12-12-pembuatan-akun-member.md](../keputusan/2026-12-12-pembuatan-akun-member.md), [keputusan/2026-12-12-pencabutan-token.md](../keputusan/2026-12-12-pencabutan-token.md), [keputusan/2026-12-12-nonaktif-pemain-dan-akun.md](../keputusan/2026-12-12-nonaktif-pemain-dan-akun.md), [keputusan/2026-12-12-hak-akses-member.md](../keputusan/2026-12-12-hak-akses-member.md) (bagian F2) |

## Tujuan

1. Menghubungkan data pemain (`Player`) dengan akun login (`User`): satu pemain paling banyak satu akun.
2. Member login dan mendapat tampilan member.
3. Profil member: data diri dan riwayat event milik sendiri (hanya baca di F2).
4. Wajib ganti password saat login pertama (`mustChangePassword`, ditegakkan di server).
5. Pencabutan token (`tokenVersion`): ganti password, reset password oleh admin, dan logout memutus sesi lama. Menutup risiko FSD R-04 setelah F2 di-merge.

## Perubahan skema (aditif)

| Model | Field | Tipe | Keterangan |
| --- | --- | --- | --- |
| `User` | `playerId` | `Int?` `@unique` | FK ke `players`, `ON DELETE SET NULL`; satu pemain satu akun |
| `User` | `mustChangePassword` | `Boolean` default `false` | `true` untuk akun baru / setelah reset oleh admin |
| `User` | `tokenVersion` | `Int` default `0` | Disimpan juga di JWT; token dengan versi lama ditolak |

Migrasi: `20261212120000_link_user_player`.

1. Dibuat offline dengan `prisma migrate diff` karena tidak ada DB dev (pengecualian dari aturan `prisma migrate dev` di CLAUDE.md; tetap migrasi baru, migrasi lama tidak diedit).
2. WAJIB diuji pemilik di branch Neon dev dan pada snapshot DB produksi sebelum merge, karena merge ke `main` = `prisma migrate deploy` ke produksi (lewat script `build` / `postinstall`).

## Branch

1. `feat/member-f2` bertumpuk di atas `feat/auth-f1`.
2. Perubahan F1 ditarik dengan `git merge` (bukan rebase); force push dilarang (CLAUDE.md, pagar pengaman #4).

## Tugas

| # | Tugas | Agen | File yang disentuh | Cara tes |
| --- | --- | --- | --- | --- |
| T1 | Skema + migrasi: `User.playerId`, `mustChangePassword`, `tokenVersion` | api-dev | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261212120000_link_user_player/` | `npx prisma validate` / `generate`; uji migrasi oleh pemilik di Neon dev + snapshot produksi |
| T2 | Service dan endpoint (rincian di bawah) | api-dev | `backend/server.js`, `backend/middleware/auth.js`, `backend/services/authService.js`, `backend/services/userService.js`, service profil/akun baru (nama file belum diketahui) | tes unit di `backend/tests/`; `cd backend && npm test` |
| T3 | Tes akses route baru: tambahkan semua route F2 ke tabel `ROUTES`; tes `MUST_CHANGE_PASSWORD`, `tokenVersion`, `noHp` hanya untuk pemiliknya | penguji | `backend/tests/accessControl.test.js` | `cd backend && npm test` |
| T4 | UI admin: buat akun dari halaman Pemain; hubungkan / lepas pemain di Kelola User | web-dev | `frontend/src/PlayerManagementPage.jsx`, `frontend/src/UserManagementPage.jsx`, `frontend/src/api.js` | `npm run lint`, `npm run build`, uji manual |
| T5 | UI member: `ProfilePage` di `/profile`, form ganti password, redirect paksa ke ganti password bila `mustChangePassword` | web-dev | `frontend/src/ProfilePage.jsx` (baru), `frontend/src/App.jsx`, `frontend/src/api.js` | `npm run lint`, `npm run build`, uji manual |
| T6 | Review keamanan F2 | reviewer | semua file F2 | `npm test`, lint, build |
| T7 | Dokumentasi: LOG, FSD (endpoint, model data, status FR-14/FR-15, R-04), BRD, README | dokumentator | `docs/` | tidak berlaku |

### Rincian T2 (endpoint)

| Method | Path | Akses | Isi |
| --- | --- | --- | --- |
| GET | `/api/me` | member | Diperluas: tambah `playerId`, `mustChangePassword` |
| GET | `/api/me/profile` | member (diri sendiri) | Data pemain terhubung, termasuk `noHp` milik sendiri, dan riwayat event |
| POST | `/api/me/password` | member (diri sendiri) | Ganti password; menaikkan `tokenVersion`, mengosongkan `mustChangePassword`, mengembalikan token baru |
| POST | `/api/logout` | member | Menaikkan `tokenVersion` (sesi di semua perangkat terputus) |
| POST | `/api/players/:id/account` | admin | Membuat akun untuk pemain; `mustChangePassword = true` |
| PATCH | `/api/users/:id` | admin | Ditambah field `playerId` (hubungkan / lepas, `null` = lepas) |

Aturan lintas endpoint:

1. Selama `mustChangePassword = true`, endpoint selain yang diperlukan untuk ganti password membalas 403 dengan `code: "MUST_CHANGE_PASSWORD"` (daftar endpoint yang dikecualikan: belum diketahui, ditetapkan api-dev).
   Update 2026-12-12: dikecualikan `GET /api/me`, `POST /api/me/password`, `POST /api/logout` (+ route publik).
2. JWT memuat `tokenVersion`; `requireAuth` menolak token bila versinya berbeda dari DB (401).
   Update 2026-12-12: nama klaim di JWT adalah `tv`; token tanpa `tv` juga 401.
3. Reset password oleh admin menaikkan `tokenVersion` dan menyetel `mustChangePassword = true` (lihat keputusan pencabutan token).

## Risiko

1. Migrasi ke produksi: merge = `migrate deploy` otomatis. Mitigasi: uji di branch Neon dev dan snapshot produksi oleh pemilik sebelum merge; skema hanya aditif.
2. `noHp` hanya boleh keluar lewat `GET /api/me/profile` untuk pemiliknya; endpoint pemain lain tetap memakai `playerPrivacy.forViewer`.
3. Password awal akun member diserahkan admin di luar aplikasi (mis. pesan langsung); risiko bocor dikurangi oleh wajib ganti password saat login pertama.
4. Rate limit login belum ada (FSD R-05); risikonya naik karena jumlah akun bertambah.
5. Bertumpuk di atas `feat/auth-f1` yang belum di-merge: perubahan F1 ditarik dengan merge, berpotensi konflik.

## Pertanyaan terbuka

1. ~~Daftar pasti endpoint yang tetap boleh diakses saat `mustChangePassword = true` (belum diketahui).~~
   Terjawab 2026-12-12 (`backend/middleware/auth.js`, `MUST_CHANGE_PASSWORD_ALLOWED`): `GET /api/me`, `POST /api/me/password`, `POST /api/logout`, ditambah route publik (tanpa `requireAuth`). Route terproteksi lain -> 403 `{ error: "Password must be changed.", code: "MUST_CHANGE_PASSWORD" }`.
2. Rate limit login (R-05) dan domain CORS (R-02) masih menunggu pemilik.
3. Urutan merge: `feat/auth-f1` dulu lalu `feat/member-f2`, atau sekaligus? Masih keputusan pemilik (lihat checklist deploy). Per 2026-12-12 `feat/auth-f1` sudah di-merge ke `feat/member-f2` (commit `050c5ec`).
4. Terjawab 2026-12-12: token lama tanpa klaim `tv` -> 401; semua user (termasuk admin) login ulang sekali setelah F2 dideploy (koreksi di `keputusan/2026-12-12-pencabutan-token.md`).
5. Terjawab 2026-12-12: admin tidak bisa menonaktifkan pemain yang terhubung ke akunnya sendiri (400).
6. Baru 2026-12-12 (reviewer, perlu keputusan pemilik): admin A boleh menonaktifkan pemain milik akun admin B, dan akun admin B ikut nonaktif. Pertahankan atau batasi?

## Checklist deploy (tambahan F2)

Isi awal (disimpan sebagai riwayat):

- [ ] Migrasi `20261212120000_link_user_player` diuji di branch Neon dev (pemilik).
- [ ] Migrasi diuji pada snapshot DB produksi (pemilik).
- [ ] Setelah rilis: semua token lama tanpa `tokenVersion` diperlakukan sesuai implementasi (perilaku belum diketahui; dicatat setelah T2).

Diperbarui 2026-12-12 (menggantikan daftar di atas):

1. [ ] Urutan merge: `feat/auth-f1` dulu lalu `feat/member-f2`, atau keduanya sekaligus (keputusan pemilik). Checklist deploy F1 tetap berlaku (`JWT_SECRET`, dst.).
2. [ ] Uji migrasi di branch Neon dev: jalankan migrasi, lalu `\d users` harus menunjukkan kolom `player_id` (integer, null), `must_change_password` (boolean, default false), `token_version` (integer, default 0), index unik `users_player_id_key`, dan FK `users_player_id_fkey` ke `players(id)` `ON DELETE SET NULL`.
3. [ ] Uji migrasi pada branch Neon yang dibuat dari snapshot produksi (bukan DB produksi langsung).
4. [ ] Buat snapshot / branch cadangan DB produksi sebelum merge (merge = `prisma migrate deploy` otomatis).
5. [ ] Umumkan ke semua user: wajib login ulang sekali (token tanpa `tv` ditolak 401).
6. [ ] Smoke test setelah deploy (data dummy):
   1. Login admin (login ulang).
   2. Buat akun untuk pemain dummy dari halaman Pemain.
   3. Login sebagai member itu -> diarahkan ke `/change-password` -> ganti password.
   4. `/profile` menampilkan data pemain sendiri termasuk `noHp` dan riwayat event.
   5. Logout -> request dengan token lama ditolak 401.
   6. Admin reset password member -> token lama member ditolak 401; login berikutnya wajib ganti password.
   7. Nonaktifkan pemain dummy -> akun terkait ikut nonaktif (login ditolak).

## Checklist progres

- [x] T1 skema + migrasi (api-dev) — commit `9c4ee0f`
- [x] T2 service + endpoint (api-dev) — commit `9c4ee0f`
- [x] T3 tes akses route baru (penguji) — commit `2ed0ee1`, 633 tes lulus
- [x] T4 UI admin: buat akun, hubungkan / lepas (web-dev) — commit `536c96e`
- [x] T5 UI member: `/profile`, ganti password, redirect paksa (web-dev) — commit `536c96e`
- [x] T6 review keamanan (reviewer) — selesai 2026-12-12, tidak ada bug logika; temuan di bawah
- [x] T7 dokumentasi (dokumentator) — selesai 2026-12-12 (termasuk koreksi status setelah `3257b27` dan `923daba`)
- [x] Merge `feat/auth-f1` ke `feat/member-f2` — commit `050c5ec` (lint 0 warning, 633 tes lulus)
- [x] Perbaikan kecil pasca-review (api-dev) — selesai 2026-12-12, commit `3257b27`: 404 JSON untuk `/api` tak dikenal, admin tidak bisa reset password sendiri lewat `/api/users/:id/reset-password`, user seed `mustChangePassword = true`
- [x] UI pasca-review (web-dev) — selesai 2026-12-12, commit `923daba`: tombol Reset Password disembunyikan di kartu akun sendiri + link ke Profil Saya; terjemahan pesan baru
- [x] CLAUDE.md diperbarui untuk F2 (koordinator) — commit `3257b27`
- [ ] Uji migrasi oleh pemilik (Neon dev + snapshot produksi)
- [ ] PR ke `main` (menunggu pemilik)

### Temuan review T6 (2026-12-12)

| No | Temuan | Kategori | Tindak lanjut |
| --- | --- | --- | --- |
| 1 | Tidak ada bug logika pada F2 | - | - |
| 2 | Sinkronkan dengan F1 (merge `feat/auth-f1`) | harus sebelum merge | selesai (`050c5ec`) |
| 3 | Perbarui CLAUDE.md (route member F2, klaim `tv`, `mustChangePassword`) | harus sebelum merge | koordinator; selesai (`3257b27`) |
| 4 | Dokumen pencabutan token menyebut klaim `tokenVersion`, kode memakai `tv` | harus sebelum merge | dikoreksi dokumentator 2026-12-12 |
| 5 | Uji migrasi di Neon dev + snapshot produksi | harus sebelum merge | pemilik |
| 6 | Path `/api/...` tak dikenal dibalas `index.html` (SPA fallback), bukan 404 JSON | saran | api-dev; selesai (`3257b27`) |
| 7 | Admin bisa me-reset password sendiri lewat `/api/users/:id/reset-password` (sesi sendiri tercabut, wajib ganti password) | saran | api-dev; selesai (`3257b27`), UI di `923daba` |
| 8 | User seed (`SEED_ADMIN_PASSWORD` / `SEED_USER_PASSWORD`) tidak wajib ganti password | saran | api-dev; selesai (`3257b27`, hanya saat user dibuat) |
| 9 | Admin A boleh menonaktifkan pemain milik akun admin B; akun B ikut nonaktif | perlu keputusan pemilik | pertanyaan terbuka no. 6 |

## Riwayat perubahan

| Tanggal | Perubahan | Oleh |
| --- | --- | --- |
| 2026-12-12 | Rencana dibuat dan disetujui | perencana (dicatat dokumentator) |
| 2026-12-12 | T1-T6 selesai; pertanyaan terbuka no. 1 dijawab, no. 4-6 ditambah; checklist deploy diperbarui; temuan review | dokumentator |
| 2026-12-12 | Koreksi status: CLAUDE.md sudah diperbarui (`3257b27`); perbaikan kecil api-dev (`3257b27`) dan web-dev (`923daba`) selesai; 701 tes lulus; T7 selesai | dokumentator |
