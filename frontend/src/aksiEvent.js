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
  return `${dasar}\n\nPerhatian: kehadiran belum dikonfirmasi, jadi poin peserta belum diberikan. Setelah Selesai, kartu event hanya untuk melihat; koreksi harus lewat Admin, yang bisa mengembalikan status ke Ditutup.`;
}

/** Label status event, sama dengan STATUS_OPTIONS di EventManagementPage.jsx dan halaman event lain. */
export const LABEL_STATUS_EVENT = Object.freeze({
  draft: "Draft",
  open: "Dibuka",
  closed: "Ditutup",
  completed: "Selesai",
});

const URUTAN_STATUS = ["draft", "open", "closed", "completed"];

/**
 * true bila kartu event hanya untuk melihat (rencana 2026-12-29-kartu-event-tutup-keuangan, K1):
 * status `completed`. Event kosong -> false.
 */
export function kartuHanyaLihat(event) {
  return event?.status === "completed";
}

/** true bila aksi Keuangan boleh tampil di kartu: event ada dan statusnya bukan `draft`. */
export function bolehAksiKeuangan(event) {
  return Boolean(event) && event.status !== "draft";
}

/**
 * Pilihan dialog "Ubah status" (admin): `[{ value, label, disabled, alasan }]` untuk
 * draft/open/closed/completed. Status saat ini nonaktif. Draft/Dibuka nonaktif bila kehadiran
 * sudah dikonfirmasi (server: status hanya Ditutup/Selesai) atau tim sudah disimpan
 * (`_count.assignments` > 0). Petunjuk UI saja; server tetap penentu akhir (409).
 */
export function pilihanUbahStatus(event) {
  const sekarang = event?.status;
  const dikonfirmasi = Boolean(event?.kehadiranDikonfirmasiPada);
  const nTim = event?._count?.assignments;
  const timTersimpan = typeof nTim === "number" && nTim > 0;
  return URUTAN_STATUS.map((value) => {
    let alasan = "";
    if (value === sekarang) alasan = "Status saat ini";
    else if (value === "draft" || value === "open") {
      if (dikonfirmasi) alasan = "Kehadiran sudah dikonfirmasi; status hanya bisa Ditutup atau Selesai.";
      else if (timTersimpan) alasan = "Tim sudah disimpan; status tidak bisa kembali ke Draft atau Dibuka.";
    }
    return { value, label: LABEL_STATUS_EVENT[value], disabled: alasan !== "", alasan };
  });
}

/**
 * Pilihan awal dialog "Ubah status" (rencana 2026-12-30-perbaikan-event-selesai, M3). Event Selesai
 * dibuka lagi untuk koreksi, jadi awalnya selalu Ditutup. Status lain: pilihan aktif pertama, lalu
 * status saat ini. Event kosong -> pilihan pertama.
 */
export function statusAwalUbahStatus(event) {
  if (event?.status === "completed") return "closed";
  const pilihan = pilihanUbahStatus(event);
  const awal = pilihan.find((p) => !p.disabled) || pilihan.find((p) => p.value === event?.status);
  return awal?.value || "";
}

/**
 * Potongan payload `status` untuk formulir event. Event baru (`eventAwal` kosong): selalu `{ status }`.
 * Edit: `{ status }` hanya bila pilihan berbeda dari status saat formulir dibuka, selain itu `{}`, agar
 * formulir lama tidak menimpa status yang sudah diubah orang lain (mis. Selesai kembali ke Ditutup).
 */
export function statusUntukDisimpan(eventAwal, statusDipilih) {
  if (eventAwal && eventAwal.status === statusDipilih) return {};
  return { status: statusDipilih };
}

/** Kode galat server bila event sudah berubah sejak layar memuatnya (rencana 2026-12-31-cek-formulir-usang). */
export const KODE_EVENT_BERUBAH = "EVENT_BERUBAH";

/** true hanya untuk penolakan 409 berkode EVENT_BERUBAH; 409 lain dan galat jaringan -> false. */
export function galatEventBerubah(err) {
  return err?.status === 409 && (err.code ?? err.data?.code) === KODE_EVENT_BERUBAH;
}

/**
 * Event dari GET /events/:id -> bentuk yang dipakai formulir Edit. Respons detail tidak membawa `_count`
 * (dipakai untuk mengunci Jenis), jadi dihitung dari `participants` dan `assignments`; daftar yang tidak
 * ada dihitung 0. Data kosong -> null.
 */
export function eventUntukFormulir(data) {
  if (!data) return null;
  const jumlah = (daftar) => (Array.isArray(daftar) ? daftar.length : 0);
  return {
    ...data,
    _count: { participants: jumlah(data.participants), assignments: jumlah(data.assignments) },
  };
}

/**
 * Gabungkan event dari respons PUT ke event yang sudah ada di layar, agar `updatedAt` terbaru langsung
 * dipakai aksi berikutnya. Kolom yang tidak ada di respons (`_count`, `participants`, ...) dipertahankan.
 */
export function gabungEventTersimpan(lama, tersimpan) {
  if (!lama || !tersimpan) return lama;
  const gabungan = { ...lama, ...tersimpan };
  if (lama._count) gabungan._count = lama._count;
  return gabungan;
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
