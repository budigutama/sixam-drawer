// Logika murni aksi kartu event di daftar event /events (rencana 2026-12-28-kartu-event-aksi).
// Tanpa React, tanpa DOM, tanpa API. Server tetap penentu akhir (PUT /events/:id, kelolaEvent).

const waktu = (nilai) => {
  if (nilai === null || nilai === undefined || nilai === "") return NaN;
  const t = nilai instanceof Date ? nilai.getTime() : new Date(nilai).getTime();
  return Number.isNaN(t) ? NaN : t;
};

/**
 * true bila tombol "Tandai selesai" boleh tampil: status `closed` dan tanggal event sudah lewat
 * (tglEvent <= now). Tanggal tidak valid atau event kosong -> false. `now` boleh Date/angka/ISO;
 * default saat ini.
 */
export function bolehTandaiSelesai(event, now = Date.now()) {
  if (!event || event.status !== "closed") return false;
  const tgl = waktu(event.tglEvent);
  const sekarang = waktu(now);
  if (Number.isNaN(tgl) || Number.isNaN(sekarang)) return false;
  return tgl <= sekarang;
}

/**
 * Teks confirm() sebelum menandai event selesai. Ditambah peringatan bila kehadiran belum
 * dikonfirmasi (poin peserta belum diberikan).
 */
export function teksKonfirmasiSelesai(event) {
  const judul = event?.judul || "";
  const dasar = `Tandai "${judul}" selesai? Status menjadi Selesai.`;
  if (event?.kehadiranDikonfirmasiPada) return dasar;
  return `${dasar}\n\nPerhatian: kehadiran belum dikonfirmasi, jadi poin peserta belum diberikan. Kehadiran tetap bisa dikonfirmasi setelah event selesai.`;
}

/**
 * Alasan singkat pendaftaran tutup di kartu event untuk event yang tidak `open`.
 * Event `open` -> "" (kartu memakai status dari /quota).
 */
export function alasanTutupKartu(event) {
  if (!event || event.status === "open") return "";
  if (event.status === "completed") return "Event selesai";
  return "Pendaftaran event ini tidak dibuka.";
}
