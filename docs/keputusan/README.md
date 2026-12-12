# Catatan keputusan (ADR singkat)

Satu file per keputusan penting (arsitektur, keamanan, model data, proses).

## Daftar keputusan

| Tanggal | File | Ringkasan | Status |
| --- | --- | --- | --- |
| 2026-12-12 | [2026-12-12-metode-autentikasi.md](2026-12-12-metode-autentikasi.md) | JWT HS256 7 hari di header Authorization, `JWT_SECRET` dari env tanpa default; `jsonwebtoken`, `supertest` | diterima |
| 2026-12-12 | [2026-12-12-pemetaan-peran.md](2026-12-12-pemetaan-peran.md) | Role DB tetap `admin`/`user`; `user` = member dipetakan di `services/roles.js`, tanpa migrasi | diterima |
| 2026-12-12 | [2026-12-12-hak-akses-member.md](2026-12-12-hak-akses-member.md) | Member hanya baca; semua perubahan data, randomize, config, kelola user = admin | diterima |

## Nama file

`YYYY-MM-DD-<slug>.md`, contoh: `2026-12-12-metode-autentikasi.md`.

## Kerangka isi

```
# Keputusan: <judul>

| Atribut | Nilai |
| --- | --- |
| Tanggal | YYYY-MM-DD |
| Status | diusulkan / diterima / ditolak / digantikan oleh <file> |
| Pengambil keputusan | <nama peran> |
| Rujukan | BR-xx, FR-xx, rencana/<file>.md |

## Konteks
...

## Pilihan yang dipertimbangkan
1. ...

## Keputusan
...

## Konsekuensi
1. ...
```

Keputusan lama tidak dihapus; bila berubah, buat file baru dan tandai yang lama "digantikan oleh".
