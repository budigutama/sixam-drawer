// Format tampilan yang dipakai beberapa halaman.

// Batas HTM sama dengan validasi server (eventService: 0..10.000.000 rupiah).
export const MAX_HTM = 10000000;

const rupiahFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/**
 * HTM (harga tiket masuk) sebagai teks: 50000 -> "Rp 50.000", 0 -> "Gratis",
 * null/undefined/tidak valid -> "-" (belum ditentukan).
 */
export function formatRupiah(htm) {
  if (htm === null || htm === undefined || htm === "") return "-";
  const n = Number(htm);
  if (!Number.isFinite(n)) return "-";
  if (n === 0) return "Gratis";
  return `Rp ${rupiahFormatter.format(n)}`;
}

/**
 * Validasi input HTM di form (sama dengan server): kosong = null, atau bilangan
 * bulat 0..MAX_HTM berupa digit saja. Mengembalikan { value } atau { error }.
 */
export function parseHtmInput(raw) {
  const text = raw === null || raw === undefined ? "" : String(raw).trim();
  if (text === "") return { value: null };
  if (!/^\d+$/.test(text)) {
    return { error: `HTM harus bilangan bulat 0 sampai ${formatAngka(MAX_HTM)} (kosongkan bila belum ditentukan).` };
  }
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n > MAX_HTM) {
    return { error: `HTM maksimal Rp ${formatAngka(MAX_HTM)}.` };
  }
  return { value: n };
}

function formatAngka(n) {
  return rupiahFormatter.format(n);
}

// --- Tanggal & waktu WIB (Asia/Jakarta), tidak bergantung zona waktu browser ---

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Tanggal + jam dalam WIB, mis. "Sen, 21 Des 2026 18.00 WIB".
 * null/undefined/tidak valid -> "-".
 */
export function formatTanggalWaktuWib(value) {
  if (value === null || value === undefined || value === "") return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
}

/**
 * ISO dari server -> nilai input datetime-local dalam WIB ("YYYY-MM-DDTHH:mm"), atau "".
 * Detik dipotong: jangan kirim balik hasil ini ke server kecuali pengguna mengubahnya
 * (bandingkan dengan nilai input awal, bukan dengan ISO asli), agar detik tidak hilang.
 */
export function isoKeInputWib(iso) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  return new Date(t + WIB_OFFSET_MS).toISOString().slice(0, 16);
}

/**
 * Tanggal (ISO/Date/epoch) -> "YYYY-MM-DD" menurut WIB untuk input type="date",
 * atau "" bila kosong/tidak valid (tidak pernah melempar RangeError).
 */
export function isoKeTanggalWib(value) {
  if (value === null || value === undefined || value === "") return "";
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "";
  return new Date(t + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** Tanggal hari ini menurut WIB, "YYYY-MM-DD" (bukan UTC). */
export function hariIniWib() {
  return isoKeTanggalWib(Date.now());
}

/**
 * Nilai input datetime-local (dibaca sebagai WIB) -> ISO 8601 dengan offset +07:00,
 * atau null bila kosong/tidak berbentuk "YYYY-MM-DDTHH:mm[:ss]".
 */
export function inputWibKeIso(value) {
  const v = typeof value === "string" ? value.trim() : "";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return `${v}:00+07:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(v)) return `${v}+07:00`;
  return null;
}

// --- Status pesanan merchandise (pesananMerchandiseService) ---

/** Urutan alur status (S1); `dibatalkan` di luar alur. */
export const URUTAN_STATUS_PESANAN = ["dipesan", "dibayar", "diproduksi", "siap_diambil", "selesai"];

export const LABEL_STATUS_PESANAN = {
  dipesan: "Dipesan",
  dibayar: "Dibayar",
  diproduksi: "Diproduksi",
  siap_diambil: "Siap diambil",
  selesai: "Selesai",
  dibatalkan: "Dibatalkan",
};

/** Label status pesanan; status tak dikenal dikembalikan apa adanya, kosong -> "-". */
export function labelStatusPesanan(status) {
  return LABEL_STATUS_PESANAN[status] || status || "-";
}

// --- CSV aman (R5: cegah CSV/formula injection di Excel/Sheets) ---

// Sel yang diawali = + - @ tab atau CR (boleh didahului spasi) dianggap formula oleh spreadsheet.
const AWALAN_FORMULA = /^(?:[\t\r]|[ ]*[=+\-@])/;

/**
 * Satu sel CSV: null/undefined -> sel kosong; sel berawalan formula diberi prefiks "'";
 * selalu diapit tanda kutip dengan tanda kutip di dalamnya digandakan.
 */
export function selCsvAman(value) {
  if (value === null || value === undefined) return '""';
  let teks = String(value);
  if (AWALAN_FORMULA.test(teks)) teks = `'${teks}`;
  return `"${teks.replace(/"/g, '""')}"`;
}

/** Satu baris CSV dari array sel. */
export function barisCsv(cells) {
  return (cells || []).map(selCsvAman).join(",");
}

/** CSV lengkap dari array baris (baris = array sel), dipisah CRLF. */
export function buatCsv(rows) {
  return (rows || []).map(barisCsv).join("\r\n");
}
