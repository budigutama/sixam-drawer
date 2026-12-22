// Logika murni daftar tunggu event (rencana 2026-12-22, Bagian B). Tanpa React, tanpa DOM, tanpa API.
// Server tetap penentu akhir: masuk daftar tunggu ditolak 409 bila masih ada slot.

export const POSISI_DAFTAR_TUNGGU = Object.freeze(["GK", "DEF", "MID", "FW"]);

const urutPosisi = (pos) => {
  const i = POSISI_DAFTAR_TUNGGU.indexOf(pos);
  return i === -1 ? POSISI_DAFTAR_TUNGGU.length : i;
};

/** Label urutan: "Daftar tunggu #2". */
export function labelDaftarTunggu(urutan) {
  return `Daftar tunggu #${urutan}`;
}

/** "Anda di daftar tunggu urutan ke-2 (MID)"; tanpa posisi untuk non-football. */
export function teksDaftarTungguSaya(entri) {
  if (!entri) return "";
  return `Anda di daftar tunggu urutan ke-${entri.urutan}${entri.posisi ? ` (${entri.posisi})` : ""}`;
}

/** Salinan daftar tunggu, urut posisi (GK, DEF, MID, FW) lalu urutan. Null-safe. */
export function urutkanDaftarTunggu(daftar) {
  return (Array.isArray(daftar) ? daftar.filter(Boolean) : []).sort(
    (a, b) => urutPosisi(a.posisi) - urutPosisi(b.posisi) || (Number(a.urutan) || 0) - (Number(b.urutan) || 0)
  );
}

/** Entri daftar tunggu milik satu pemain, atau null. */
export function entriPemain(daftar, playerId) {
  if (playerId === null || playerId === undefined) return null;
  return (
    (Array.isArray(daftar) ? daftar : []).find((e) => Number(e?.player?.id) === Number(playerId)) || null
  );
}

/**
 * true bila posisi (football) atau event (non-football, posisi kosong) sudah penuh menurut data /quota.
 * Kuota tanpa batas (null) atau data tidak ada -> false.
 */
export function slotPenuh(quota, posisi) {
  const kuota = quota?.kuota;
  if (!kuota) return false;
  if (kuota.perPosisi) {
    const p = kuota.perPosisi[posisi];
    return Boolean(p) && p.sisa !== null && p.sisa !== undefined && p.sisa <= 0;
  }
  return kuota.total !== null && kuota.total !== undefined && kuota.sisa <= 0;
}

/** true bila posisi punya kuota (> 0) di event ini, jadi bisa didaftar atau ditunggu. */
export function posisiBerkuota(quota, posisi) {
  const p = quota?.kuota?.perPosisi?.[posisi];
  return Boolean(p) && p.kuota !== null && p.kuota !== undefined && p.kuota > 0;
}

/** Jumlah orang di antrean satu posisi (football) atau seluruh event (non-football). */
export function jumlahAntre(quota, posisi) {
  const dt = quota?.daftarTunggu;
  if (!dt) return 0;
  if (posisi && dt.perPosisi) return Number(dt.perPosisi[posisi]) || 0;
  return Number(dt.total) || 0;
}

/**
 * Aksi tombol tambah peserta di Kelola Peserta (admin):
 * - "tambah": slot masih ada, pemain biasa -> POST peserta;
 * - "jadikan": slot ada dan pemain sudah di daftar tunggu posisi yang sama -> jadikan peserta dari antrean;
 * - "tunggu": slot penuh -> masukkan ke daftar tunggu;
 * - "sudah-antre": slot penuh dan pemain sudah di daftar tunggu (tombol nonaktif).
 */
export function aksiTambahAdmin({ quota, football, posisi, antre }) {
  const penuh = slotPenuh(quota, football ? posisi : undefined);
  if (penuh) return antre ? "sudah-antre" : "tunggu";
  if (antre && (!football || antre.posisi === posisi)) return "jadikan";
  return "tambah";
}

export const LABEL_AKSI_TAMBAH = Object.freeze({
  tambah: "Tambah",
  jadikan: "Tambah",
  tunggu: "Masukkan ke daftar tunggu",
  "sudah-antre": "Sudah di daftar tunggu",
});

/**
 * Event saya berikutnya (Beranda): gabungan event yang sudah didaftar (profil.events) dan event yang
 * sedang ditunggu (profil.daftarTunggu), hanya yang belum lewat hari ini (WIB) dan bukan draft/selesai,
 * urut tanggal. Item: { ...event, eventId, menunggu: boolean }.
 */
export function gabungEventSaya(events, daftarTunggu, awalHari) {
  const masuk = (e) => {
    const t = new Date(e?.tglEvent).getTime();
    return !Number.isNaN(t) && t >= awalHari && e.status !== "completed" && e.status !== "draft";
  };
  const terdaftar = (Array.isArray(events) ? events : []).filter(Boolean);
  const idTerdaftar = new Set(terdaftar.map((e) => e.eventId));
  const tunggu = (Array.isArray(daftarTunggu) ? daftarTunggu : [])
    .filter((e) => e && !idTerdaftar.has(e.eventId))
    .map((e) => ({ ...e, menunggu: true }));
  return [...terdaftar.map((e) => ({ ...e, menunggu: false })), ...tunggu]
    .filter(masuk)
    .sort((a, b) => new Date(a.tglEvent).getTime() - new Date(b.tglEvent).getTime());
}
