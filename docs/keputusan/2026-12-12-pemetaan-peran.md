# Keputusan: Pemetaan peran `user` (DB) = member

| Atribut | Nilai |
| --- | --- |
| Tanggal | 2026-12-12 |
| Status | diterima |
| Pengambil keputusan | pemilik |
| Rujukan | BR-02, BR-05, FR-03, [rencana/2026-12-12-autentikasi-server.md](../rencana/2026-12-12-autentikasi-server.md) |

## Konteks

CLAUDE.md dan BRD memakai istilah peran `member`, sedangkan kolom `users.role` di DB berisi `admin` dan `user`
(default `"user"`). Perbedaan ini tercatat di LOG inisialisasi dokumentasi (2026-12-12).

## Pilihan yang dipertimbangkan

1. Migrasi data: ubah nilai `user` menjadi `member` di DB.
2. Biarkan DB apa adanya dan petakan di kode.

## Keputusan

1. Nilai role di DB tetap `admin` dan `user`; tidak ada migrasi data.
2. `user` berarti member. Pemetaan ada di `backend/services/roles.js`: `ROLES.ADMIN = "admin"`, `ROLES.MEMBER = "user"`.
3. Kode merujuk `ROLES.MEMBER`, bukan string mentah. UI menampilkan label "Member".

## Konsekuensi

1. Istilah "member" di dokumen = nilai `user` di DB dan API (mis. body `POST /api/users` `{ role: "user" }`).
2. Bila kelak nama nilai diganti, cukup lewat migrasi data + ubah `roles.js`.
