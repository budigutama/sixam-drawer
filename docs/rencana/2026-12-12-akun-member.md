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
2. JWT memuat `tokenVersion`; `requireAuth` menolak token bila versinya berbeda dari DB (401).
3. Reset password oleh admin menaikkan `tokenVersion` dan menyetel `mustChangePassword = true` (lihat keputusan pencabutan token).

## Risiko

1. Migrasi ke produksi: merge = `migrate deploy` otomatis. Mitigasi: uji di branch Neon dev dan snapshot produksi oleh pemilik sebelum merge; skema hanya aditif.
2. `noHp` hanya boleh keluar lewat `GET /api/me/profile` untuk pemiliknya; endpoint pemain lain tetap memakai `playerPrivacy.forViewer`.
3. Password awal akun member diserahkan admin di luar aplikasi (mis. pesan langsung); risiko bocor dikurangi oleh wajib ganti password saat login pertama.
4. Rate limit login belum ada (FSD R-05); risikonya naik karena jumlah akun bertambah.
5. Bertumpuk di atas `feat/auth-f1` yang belum di-merge: perubahan F1 ditarik dengan merge, berpotensi konflik.

## Pertanyaan terbuka

1. Daftar pasti endpoint yang tetap boleh diakses saat `mustChangePassword = true` (belum diketahui).
2. Rate limit login (R-05) dan domain CORS (R-02) masih menunggu pemilik.
3. Urutan merge: `feat/auth-f1` dulu lalu `feat/member-f2`, atau sekaligus? (belum diketahui)

## Checklist deploy (tambahan F2)

- [ ] Migrasi `20261212120000_link_user_player` diuji di branch Neon dev (pemilik).
- [ ] Migrasi diuji pada snapshot DB produksi (pemilik).
- [ ] Setelah rilis: semua token lama tanpa `tokenVersion` diperlakukan sesuai implementasi (perilaku belum diketahui; dicatat setelah T2).

## Checklist progres

- [ ] T1 skema + migrasi (api-dev)
- [ ] T2 service + endpoint (api-dev)
- [ ] T3 tes akses route baru (penguji)
- [ ] T4 UI admin: buat akun, hubungkan / lepas (web-dev)
- [ ] T5 UI member: `/profile`, ganti password, redirect paksa (web-dev)
- [ ] T6 review keamanan (reviewer)
- [ ] T7 dokumentasi (dokumentator)
- [ ] Uji migrasi oleh pemilik (Neon dev + snapshot produksi)
- [ ] PR ke `main` (menunggu pemilik)
