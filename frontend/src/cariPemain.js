// Logika murni kotak cari pemain di Kelola Peserta (rencana 2026-12-22, Bagian A).
// Tanpa React, tanpa DOM, tanpa API.
import { normalisasiCari } from "./tabelPemain";
import { perluVerifikasi } from "./saringUser";

/** Jumlah maksimal hasil yang dirender di daftar; ketik untuk mempersempit. */
export const MAKS_HASIL_CARI = 50;

/**
 * Id pemain yang akunnya daftar mandiri dan belum diverifikasi admin, dari GET /users (admin).
 * Data pemain sendiri tidak membawa status verifikasi, jadi diambil dari daftar user.
 * @returns {Set<number>}
 */
export function idPemainBelumTerverifikasi(users) {
  const hasil = new Set();
  for (const u of Array.isArray(users) ? users : []) {
    if (!u || !perluVerifikasi(u)) continue;
    const id = Number(u.playerId ?? u.player?.id);
    if (Number.isInteger(id)) hasil.add(id);
  }
  return hasil;
}

/**
 * Kandidat pemain untuk ditambahkan ke satu event:
 * - hanya pemain aktif (isActive bukan false);
 * - bukan peserta event itu;
 * - bukan pemain yang belum terverifikasi.
 * Pemain di daftar tunggu tetap tampil dengan `antre` = entri daftar tunggunya ({ id, urutan, posisi }).
 * Urutan masukan dipertahankan; masukan tidak dimutasi.
 */
export function kandidatPemain(players, { peserta = [], daftarTunggu = [], belumTerverifikasi } = {}) {
  const idPeserta = new Set(
    (Array.isArray(peserta) ? peserta : [])
      .map((p) => Number(p?.playerId ?? p?.player?.id))
      .filter(Number.isInteger)
  );
  const antrePer = new Map();
  for (const e of Array.isArray(daftarTunggu) ? daftarTunggu : []) {
    const id = Number(e?.player?.id ?? e?.playerId);
    if (Number.isInteger(id)) antrePer.set(id, { id: e.id, urutan: e.urutan, posisi: e.posisi ?? null });
  }
  const unverified = belumTerverifikasi instanceof Set ? belumTerverifikasi : new Set();
  return (Array.isArray(players) ? players : [])
    .filter((p) => p && p.isActive !== false)
    .filter((p) => !idPeserta.has(Number(p.id)) && !unverified.has(Number(p.id)))
    .map((p) => ({ ...p, antre: antrePer.get(Number(p.id)) || null }));
}

/**
 * Saring kandidat dengan sebagian nama: tidak peka huruf besar/kecil dan aksen ("jose" cocok "José").
 * Kata kunci kosong -> semua kandidat. Urutan dipertahankan.
 */
export function cariPemain(kandidat, kunci) {
  const daftar = Array.isArray(kandidat) ? kandidat.filter(Boolean) : [];
  const k = normalisasiCari(kunci);
  if (!k) return daftar;
  return daftar.filter((p) => normalisasiCari(p.nama).includes(k));
}

/** Label daftar tunggu di daftar hasil cari: "di daftar tunggu #2". */
export function labelAntrePemain(antre) {
  if (!antre || !Number.isInteger(Number(antre.urutan))) return "";
  return `di daftar tunggu #${antre.urutan}${antre.posisi ? ` (${antre.posisi})` : ""}`;
}

/** Info singkat pemain: "MID - Pot 2". */
export function infoPemain(p) {
  const bagian = [];
  if (p?.posisiDefault) bagian.push(p.posisiDefault);
  if (p?.skillPot !== undefined && p?.skillPot !== null) bagian.push(`Pot ${p.skillPot}`);
  return bagian.join(" - ");
}

/**
 * Indeks opsi aktif berikutnya untuk panah atas/bawah, berputar di ujung.
 * indeks -1 = belum ada opsi aktif. jumlah 0 -> -1.
 */
export function indeksBerikut(indeks, jumlah, arah) {
  if (!Number.isInteger(jumlah) || jumlah <= 0) return -1;
  if (indeks < 0 || indeks >= jumlah) return arah < 0 ? jumlah - 1 : 0;
  return (indeks + (arah < 0 ? -1 : 1) + jumlah) % jumlah;
}
