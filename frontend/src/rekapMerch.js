/**
 * Teks vendor dan CSV rekap pesanan merchandise (admin, MerchandiseOrdersPage).
 * Modul murni agar bisa diuji dari backend/tests/frontendMerchFotoJersey.test.js.
 * Semua sel lewat buatCsv (selCsvAman): sel berawalan formula diberi prefiks "'" (R5).
 *
 * Jersey (rencana 2026-12-21): kolom "Nomor Punggung" dan "Nama Set" hanya ditambahkan bila
 * barangnya jersey (rekap.merchandise.jenis === "jersey"), agar CSV barang lain tidak berubah.
 */
import { URUTAN_STATUS_PESANAN, buatCsv, formatTanggalWaktuWib, labelStatusPesanan } from "./format.js";
import { adalahJersey } from "./merchJersey.js";

export const MODE_VENDOR = {
  sudahBayar: "Hanya sudah bayar ke atas (Dibayar, Diproduksi, Siap diambil, Selesai)",
  semua: "Semua yang belum batal",
};

const STATUS_SUDAH_BAYAR = ["dibayar", "diproduksi", "siap_diambil", "selesai"];

export function labelUkuran(ukuran) {
  return ukuran === null || ukuran === undefined || ukuran === "" ? "Tanpa ukuran" : ukuran;
}

export function jumlahVendor(baris, mode) {
  return mode === "semua" ? baris.jumlah : baris.jumlahSudahBayar;
}

export function totalHargaVendor(baris, mode) {
  return mode === "semua" ? baris.totalHarga : baris.totalHargaSudahBayar;
}

/** Pemesan yang dihitung untuk vendor menurut mode (daftarPemesan sudah tanpa yang dibatalkan). */
export function pemesanVendor(daftarPemesan, mode) {
  const daftar = Array.isArray(daftarPemesan) ? daftarPemesan : [];
  return mode === "semua" ? daftar : daftar.filter((d) => STATUS_SUDAH_BAYAR.includes(d.status));
}

const teksAtauKosong = (v) => (v === null || v === undefined ? "" : v);

/** Teks "Salin" untuk vendor. Barang jersey menambah daftar ukuran + nomor + nama set per jersey. */
export function teksVendor(rekap, mode, waktu) {
  const rows = [
    ["Rekap pesanan", rekap.merchandise?.nama || "-"],
    ["Dihitung", MODE_VENDOR[mode]],
    ["Per", formatTanggalWaktuWib(waktu)],
    [],
    ["Ukuran", "Jumlah"],
  ];
  const adaIsi = rekap.perUkuran.filter((b) => jumlahVendor(b, mode) > 0);
  if (adaIsi.length === 0) rows.push(["(belum ada pesanan)"]);
  for (const b of adaIsi) rows.push([labelUkuran(b.ukuran), jumlahVendor(b, mode)]);
  rows.push(["Total", jumlahVendor(rekap.total, mode)]);
  if (adalahJersey(rekap.merchandise)) {
    const jersey = pemesanVendor(rekap.daftarPemesan, mode);
    rows.push([]);
    rows.push(["Daftar jersey"]);
    rows.push(["Ukuran", "Nomor Punggung", "Nama Set"]);
    if (jersey.length === 0) rows.push(["(belum ada pesanan)"]);
    for (const d of jersey) {
      rows.push([labelUkuran(d.ukuran), teksAtauKosong(d.nomorPunggung), teksAtauKosong(d.namaSet)]);
    }
  }
  return buatCsv(rows);
}

/**
 * CSV rekap lengkap (unduh). `denganNoHp: false` (viewer tanpa kapabilitas lihatNoHp, mis. pengurus)
 * menghilangkan kolom No. HP; server sudah melucuti `noHp`, jadi kolomnya tidak ditulis kosong.
 */
export function csvRekap(rekap, mode, waktu, { denganNoHp = true } = {}) {
  const jersey = adalahJersey(rekap.merchandise);
  const rows = [];
  rows.push(["Rekap pesanan", rekap.merchandise?.nama || ""]);
  rows.push(["Diunduh", formatTanggalWaktuWib(waktu)]);
  rows.push([]);
  rows.push(["Rekap per ukuran (unit)"]);
  rows.push([
    "Ukuran",
    ...URUTAN_STATUS_PESANAN.map(labelStatusPesanan),
    "Total jumlah",
    "Total (Rp)",
    "Dibatalkan (unit)",
  ]);
  for (const b of rekap.perUkuran) {
    rows.push([
      labelUkuran(b.ukuran),
      ...URUTAN_STATUS_PESANAN.map((s) => b.perStatus?.[s] ?? 0),
      b.jumlah,
      b.totalHarga,
      b.dibatalkan?.jumlah ?? 0,
    ]);
  }
  const t = rekap.total;
  rows.push([
    "Total",
    ...URUTAN_STATUS_PESANAN.map((s) => t.perStatus?.[s] ?? 0),
    t.jumlah,
    t.totalHarga,
    t.dibatalkan?.jumlah ?? 0,
  ]);
  rows.push([]);
  rows.push(["Ringkasan vendor", MODE_VENDOR[mode]]);
  rows.push(["Ukuran", "Jumlah", "Total (Rp)"]);
  for (const b of rekap.perUkuran) {
    rows.push([labelUkuran(b.ukuran), jumlahVendor(b, mode), totalHargaVendor(b, mode)]);
  }
  rows.push(["Total", jumlahVendor(t, mode), totalHargaVendor(t, mode)]);
  rows.push([]);
  rows.push(["Daftar pemesan (tanpa yang dibatalkan)"]);
  rows.push([
    "No",
    "Nama",
    ...(denganNoHp ? ["No. HP"] : []),
    "Ukuran",
    ...(jersey ? ["Nomor Punggung", "Nama Set"] : []),
    "Jumlah",
    "Keterangan",
    "Status",
    "Harga satuan (Rp)",
    "Total (Rp)",
  ]);
  (rekap.daftarPemesan || []).forEach((d, i) => {
    rows.push([
      i + 1,
      d.pemain?.nama || "",
      ...(denganNoHp ? [d.pemain?.noHp || ""] : []),
      labelUkuran(d.ukuran),
      ...(jersey ? [teksAtauKosong(d.nomorPunggung), teksAtauKosong(d.namaSet)] : []),
      d.jumlah,
      d.keterangan || "",
      labelStatusPesanan(d.status),
      d.hargaSatuan,
      d.totalHarga,
    ]);
  });
  return buatCsv(rows);
}
