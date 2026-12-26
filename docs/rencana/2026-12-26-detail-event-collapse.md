# Rencana: Detail event, section Peserta dan Tim bisa dilipat

Tanggal: 2026-12-26
Status: **disetujui** (2026-12-26, semua default)
Halaman: `/events/:id` (`frontend/src/EventDetailPage.jsx`), dipakai admin dan member

## Tujuan

1. Section "Peserta (N)" bisa dilipat dan tertutup saat halaman dibuka.
2. Section "Tim" hanya menampilkan nama pemain, tanpa pot. Section ini juga bisa dilipat dan tertutup saat halaman dibuka.

## Temuan kode

- `EventDetailPage.jsx:160-245`: `PesertaEvent` berisi `<fieldset className="config-section">` dengan legend `Peserta (N)`.
  Di bawahnya ada badge GK/DEF/MID/FW, Hadir x/N, dan Sudah bayar (khusus admin), lalu tabel dan hint kehadiran.
- `EventDetailPage.jsx:304-343`: `TimCard` adalah komponen milik halaman ini sendiri. Pot tampil untuk admin (`showPot`).
- `EventDetailPage.jsx:345-369`: `TimEvent` mengirim `showPot={isAdmin}`.
- Pola lipat yang sudah ada: section Pot Pemain di `EventTeamsPage.jsx:1093-1120`, dengan CSS di `App.css:4065-4097`.
- Tes yang mengunci markup:
  - `frontendDaftarTunggu.test.js:471-473`: tidak boleh ada `<button` di antara `function DaftarTungguEvent(` dan
    `function TimCard(`, dan `TimCard` tetap bernama sama.
  - `frontendDaftarTunggu.test.js:476-482`: `<PesertaEvent event={event}` harus tampil sebelum `<DaftarTungguEvent`.
  - `frontendDaftarTunggu.test.js:450`: badge "naik dari daftar tunggu" harus tetap ada.
- Backend tidak berubah.

## Keputusan desain

1. Ikuti pola Pot Pemain: tombol di dalam `<legend><h3>` dengan `aria-expanded` dan `aria-controls`; isi dibungkus
   `<div id hidden>`.
2. Komponen bersama `SectionLipat` ditaruh di file baru `frontend/src/SectionLipat.jsx`.
3. CSS generik baru: `.section-lipat-tombol` dan `.section-lipat-chevron`, hanya memakai token `--warna-…`.
4. Saat tertutup:
   - Peserta: judul, jumlah, dan badge ringkasan tetap tampil; yang dilipat tabel dan hint.
   - Tim: judul "Tim (N)" dan satu badge warna per tim; yang dilipat grid kartu tim.
5. Kalau kosong (belum ada peserta, atau tim belum disimpan), tombol lipat tidak ditampilkan; pesannya langsung tampil.
6. Status buka/tutup tidak disimpan: selalu tertutup setiap halaman dibuka.
7. Pot dihapus dari `TimCard` untuk admin dan member. Admin tetap melihat pot di `/events/:id/tim`.

## Tugas

| # | Tugas | Agen |
|---|---|---|
| 1 | Komponen `SectionLipat` + CSS | web-dev |
| 2 | `PesertaEvent` memakai `SectionLipat` | web-dev |
| 3 | Pot dihapus dari `TimCard`/`TimEvent`; `TimEvent` memakai `SectionLipat` | web-dev |
| 4 | Tes statis baru `backend/tests/frontendDetailEventLipat.test.js` | penguji |
| 5 | Lint, build, salin ke `backend/public`, seluruh `npm test` | web-dev / penguji |
| 6 | Review | reviewer |

## Kriteria selesai

- `cd backend && npm test` lulus, termasuk tes lama `frontendDaftarTunggu`, `frontendDaftar`, `frontendKeuangan`, `pwaStatic`.
- `cd frontend && npm run lint` dan `npm run build` lulus tanpa warning CSS; build disalin ke `backend/public/`.
- Admin dan member melihat Peserta dan Tim tertutup, bisa dibuka dengan mouse dan keyboard, dan tidak ada "Pot" di kartu tim.

## Pertanyaan (dijawab dengan default)

1. Badge ringkasan Peserta tetap tampil saat tertutup: ya.
2. Header Tim saat tertutup: "Tim (N)" + badge warna tiap tim.
3. Status buka/tutup diingat: tidak.
4. Pot juga dihapus untuk admin di halaman detail: ya.
5. `skillPot` master dikirim ke member di data tim (`backend/services/eventService.js:653-657`): tidak dikerjakan
   di PR ini; dicatat sebagai usulan terpisah.
6. Daftar tunggu ikut dilipat: tidak.

## Hasil

- web-dev: `frontend/src/SectionLipat.jsx` (baru), `EventDetailPage.jsx`, `App.css`; build disalin ke `backend/public`.
- penguji: `backend/tests/frontendDetailEventLipat.test.js` (27 tes).
- reviewer: tidak ada temuan penting. Temuan kecil "badge-row kosong" (member, event non-football sebelum konfirmasi)
  sudah diperbaiki web-dev. Usulan terpisah: sembunyikan `skillPot` dari member di data tim; CSS `.pot-*` bisa memakai
  `SectionLipat` di PR lain.
- `npm test` backend: 6750 lulus; lint dan build frontend lulus. Belum dicek di browser.
