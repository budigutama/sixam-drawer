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
