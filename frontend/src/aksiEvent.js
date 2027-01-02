// Logika murni aksi kartu event di daftar event /events (rencana 2026-12-28-kartu-event-aksi).
// Tanpa React, tanpa DOM, tanpa API. Server tetap penentu akhir (PUT /events/:id, kelolaEvent).

const waktu = (nilai) => {
  if (nilai === null || nilai === undefined || nilai === "") return NaN;
  const t = nilai instanceof Date ? nilai.getTime() : new Date(nilai).getTime();
  return Number.isNaN(t) ? NaN : t;
};

/** true bila tanggal event sudah lewat (tglEvent <= now). Tanggal atau `now` tidak valid -> false. */
export function tanggalEventLewat(event, now = Date.now()) {
  const tgl = waktu(event?.tglEvent);
  const sekarang = waktu(now);
  if (Number.isNaN(tgl) || Number.isNaN(sekarang)) return false;
  return tgl <= sekarang;
}

/**
 * true bila tombol "Tandai selesai" boleh tampil: status `closed` dan tanggal event sudah lewat
 * (tglEvent <= now). Tanggal tidak valid atau event kosong -> false. `now` boleh Date/angka/ISO;
 * default saat ini.
 */
export function bolehTandaiSelesai(event, now = Date.now()) {
  if (!event || event.status !== "closed") return false;
  return tanggalEventLewat(event, now);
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

/** Kehadiran (F4) hanya bisa dicatat untuk event berstatus closed/completed. */
export const STATUS_KEHADIRAN = Object.freeze(["closed", "completed"]);
/** Jadwal pertandingan (F5b) hanya untuk event berstatus closed/completed yang timnya sudah disimpan. */
export const STATUS_JADWAL = Object.freeze(["closed", "completed"]);

/** Event tanpa `jenis` dianggap football. */
export const isFootball = (event) => (event?.jenis || "football") === "football";

export const kehadiranDikonfirmasi = (event) => Boolean(event?.kehadiranDikonfirmasiPada);

/** Hasil tim tersimpan (F5a). Bila _count.assignments tidak ada, anggap ada untuk event non-draft. */
export const punyaTim = (event) => {
  const n = event?._count?.assignments;
  return typeof n === "number" ? n > 0 : event?.status !== "draft";
};

const punyaPeserta = (event) => (event?._count?.participants || 0) > 0;

/** Halaman Tim (lihat tim + drawing) bisa dibuka bila ada peserta atau tim tersimpan. */
export const timAktif = (event) => punyaPeserta(event) || punyaTim(event);

/** true bila "Buka pendaftaran" boleh tampil: draft/closed, kehadiran belum dikonfirmasi, tim belum disimpan. */
export function bolehBukaPendaftaran(event) {
  return (
    (event?.status === "draft" || event?.status === "closed") &&
    !kehadiranDikonfirmasi(event) &&
    !((event._count?.assignments || 0) > 0)
  );
}

/** Alasan nonaktif sesaat selama permintaan berjalan. */
export const ALASAN_MEMPROSES = "Sedang memproses...";

// Urutan kunci = urutan tampil di menu "Lainnya"; Hapus selalu terakhir.
const AKSI_KARTU = {
  detail: { label: "Detail", ikon: "detail" },
  edit: { label: "Edit", ikon: "pensil" },
  peserta: { label: "Kelola peserta", ikon: "peserta" },
  tim: { label: "Tim dan drawing", ikon: "tim" },
  pertandingan: { label: "Pertandingan", ikon: "pertandingan" },
  kehadiran: { label: "Kehadiran", ikon: "kehadiran" },
  dokumentasi: { label: "Dokumentasi", ikon: "dokumentasi" },
  keuangan: { label: "Keuangan", ikon: "keuangan" },
  buka: { label: "Buka pendaftaran", ikon: "gembokBuka" },
  tutup: { label: "Tutup pendaftaran", ikon: "kunci" },
  selesai: { label: "Tandai selesai", ikon: "selesai" },
  ubahStatus: { label: "Ubah status", ikon: "ubahStatus" },
  hapus: { label: "Hapus", ikon: "sampah" },
};

/** Kunci aksi yang tersedia untuk pengelola event (tanpa memperhatikan nonaktif). */
function aksiTersedia(event, izin, now) {
  const keuangan = Boolean(izin?.kelolaKeuangan) && bolehAksiKeuangan(event);
  const ubahStatus = Boolean(izin?.ubahStatusTerkunci);
  if (kartuHanyaLihat(event)) return { detail: true, keuangan, ubahStatus };
  const football = isFootball(event);
  return {
    detail: true,
    edit: true,
    peserta: true,
    tim: football,
    pertandingan: football && punyaTim(event) && STATUS_JADWAL.includes(event.status),
    kehadiran: STATUS_KEHADIRAN.includes(event.status),
    dokumentasi: true,
    keuangan,
    buka: bolehBukaPendaftaran(event),
    tutup: event.status === "open",
    selesai: bolehTandaiSelesai(event, now),
    ubahStatus,
    hapus: true,
  };
}

/** Pilihan `[utama, ...terlihat]` menurut tahap event; aksi lain yang tersedia masuk menu. */
function aksiMenonjol(event, ada, now) {
  if (kartuHanyaLihat(event)) return [null, "detail", "keuangan", "ubahStatus"];
  const lewat = tanggalEventLewat(event, now);
  if (event.status === "draft" && ada.buka) return ["buka", "detail", "edit"];
  if (event.status === "open") {
    return lewat ? ["tutup", "detail", "peserta"] : ["peserta", "detail", "tutup"];
  }
  if (event.status === "closed") {
    if (lewat) {
      const utama = kehadiranDikonfirmasi(event) ? "selesai" : "kehadiran";
      return [utama, "detail", ada.pertandingan ? "pertandingan" : "peserta"];
    }
    if (ada.pertandingan) return ["pertandingan", "detail", "peserta"];
    if (ada.tim && punyaPeserta(event)) return ["tim", "detail", "peserta"];
  }
  return ["peserta", "detail", "edit"];
}

/**
 * Susunan aksi kartu event untuk pengelola event (kelolaEvent): `{ utama, terlihat, menu }`. `utama` satu
 * aksi atau null; `terlihat` dan `menu` array. Setiap aksi yang tersedia muncul tepat satu kali.
 * Aksi: `{ kunci, label, ikon, nonaktif, alasan, bahaya }` (`ikon` = nama di ikonAksi.jsx; `alasan` "" bila aktif).
 * izin: `{ kelolaKeuangan, ubahStatusTerkunci }`. Event kosong -> tanpa aksi.
 */
export function aksiKartuEvent(event, izin, { loading = false, memuatDaftar = false, now = Date.now() } = {}) {
  if (!event) return { utama: null, terlihat: [], menu: [] };
  const sibuk = Boolean(loading || memuatDaftar);
  const memproses = {
    edit: sibuk,
    buka: sibuk,
    tutup: sibuk,
    selesai: sibuk,
    ubahStatus: sibuk,
    kehadiran: Boolean(loading),
  };
  const buat = (kunci) => {
    let alasan = "";
    if (memproses[kunci]) alasan = ALASAN_MEMPROSES;
    else if (kunci === "tim" && !timAktif(event)) alasan = "belum ada peserta";
    return { kunci, ...AKSI_KARTU[kunci], nonaktif: alasan !== "", alasan, bahaya: kunci === "hapus" };
  };

  const ada = aksiTersedia(event, izin, now);
  const [utama, ...terlihat] = aksiMenonjol(event, ada, now);
  const menu = Object.keys(AKSI_KARTU).filter((k) => ada[k] && k !== utama && !terlihat.includes(k));
  return {
    utama: utama ? buat(utama) : null,
    terlihat: terlihat.filter((k) => ada[k]).map(buat),
    menu: menu.map(buat),
  };
}
