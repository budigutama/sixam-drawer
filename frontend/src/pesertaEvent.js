// Logika murni halaman Kelola Peserta (rencana 2026-12-25): urut per posisi, kelompok, opsi ganti posisi.
import { htmPesertaDari } from "./format";

export const URUTAN_POSISI = ["GK", "DEF", "MID", "FW"];

export const PESAN_TIM_TERSIMPAN =
  "Tim sudah disimpan. Ganti posisi tidak bisa dilakukan setelah drawing; acak ulang di halaman Drawing tim.";

const indeksPosisi = (pos) => {
  const i = URUTAN_POSISI.indexOf(pos);
  return i === -1 ? URUTAN_POSISI.length : i;
};

const namaPeserta = (p) => String(p?.player?.nama ?? "");

const bandingNama = (a, b) => namaPeserta(a).localeCompare(namaPeserta(b), "id", { sensitivity: "base" }) || (a?.id ?? 0) - (b?.id ?? 0);

/**
 * Salinan daftar peserta yang terurut: fun football GK, DEF, MID, FW, lalu posisi lain/kosong,
 * di dalam posisi berdasarkan nama; event lain berdasarkan nama saja. Input tidak diubah.
 */
export function urutkanPeserta(list, football) {
  const arr = Array.isArray(list) ? list.filter(Boolean) : [];
  return [...arr].sort((a, b) => {
    if (football) {
      const d = indeksPosisi(a.posisiUntukEvent) - indeksPosisi(b.posisiUntukEvent);
      if (d !== 0) return d;
    }
    return bandingNama(a, b);
  });
}

/**
 * Kelompok peserta per posisi untuk sub-judul: [{ posisi, items }] dalam urutan URUTAN_POSISI,
 * posisi tanpa peserta dilewati, posisi tidak dikenal/kosong di kelompok terakhir (posisi null).
 * Event non-football: satu kelompok { posisi: null, items } (atau [] bila kosong).
 */
export function kelompokPeserta(list, football) {
  const urut = urutkanPeserta(list, football);
  if (!football) return urut.length ? [{ posisi: null, items: urut }] : [];
  const hasil = [];
  for (const p of urut) {
    const pos = URUTAN_POSISI.includes(p.posisiUntukEvent) ? p.posisiUntukEvent : null;
    const akhir = hasil[hasil.length - 1];
    if (akhir && akhir.posisi === pos) akhir.items.push(p);
    else hasil.push({ posisi: pos, items: [p] });
  }
  return hasil;
}

/**
 * Opsi dropdown ganti posisi satu peserta: [{ posisi, label, disabled }].
 * Posisi sekarang selalu bisa dipilih; posisi lain nonaktif bila sisa kuotanya 0 (dari /quota).
 * Sisa tidak diketahui (kuota belum dimuat) -> tetap bisa dipilih, server yang memutuskan.
 */
export function opsiPosisiPeserta(quota, posisiSekarang) {
  return URUTAN_POSISI.map((pos) => {
    if (pos === posisiSekarang) return { posisi: pos, label: pos, disabled: false };
    const sisa = quota?.kuota?.perPosisi?.[pos]?.sisa;
    const penuh = typeof sisa === "number" && sisa <= 0;
    return { posisi: pos, label: penuh ? `${pos} (penuh)` : pos, disabled: penuh };
  });
}

/**
 * Konfirmasi HTM saat ganti posisi: { lama, baru } bila peserta sudah bayar dan HTM posisi baru
 * berbeda (aturan htmGk untuk GK), selain itu null.
 */
export function perubahanHtmGantiPosisi(peserta, posisiBaru, event) {
  if (!peserta || peserta.sudahBayar !== true) return null;
  const lama = htmPesertaDari(peserta, event);
  const baru = htmPesertaDari({ posisiUntukEvent: posisiBaru }, event);
  return lama === baru ? null : { lama, baru };
}

/**
 * Catatan peserta untuk input satu baris: baris baru (data lama dari textarea) diganti " / ",
 * karena browser membuang CR/LF dari <input type="text"> dan teksnya akan menempel bila diedit.
 */
export function catatanUntukInput(text) {
  return String(text ?? "").replace(/(\r?\n)+/g, " / ");
}
