// Modul murni untuk UX halaman Drawing Tim event (/events/:id/tim):
// teks Bagikan, counter "Acak ke-N", status lipat section Pot Pemain, ringkasan pot,
// dan helper bagikan/salin (navigator.share, clipboard, tautan WhatsApp).
// Rencana: docs/rencana/2026-12-21-drawing-tim-ux.md. Tidak memakai React/DOM secara langsung;
// storage, navigator, dan document bisa disuntikkan agar bisa diuji di Node.

import { formatTanggalWaktuWib } from "./format.js";

export const URUTAN_POSISI_BAGIKAN = ["GK", "DEF", "MID", "FW"];

// --- Storage aman (akses storage bisa melempar SecurityError di mode privat/iframe) ---

function areaStorage(nama) {
  try {
    return typeof window !== "undefined" ? window[nama] || null : null;
  } catch {
    return null;
  }
}

function bacaItem(storage, kunci) {
  try {
    return storage ? storage.getItem(kunci) : null;
  } catch {
    return null;
  }
}

function tulisItem(storage, kunci, nilai) {
  try {
    storage?.setItem(kunci, String(nilai));
    return true;
  } catch {
    return false;
  }
}

function hapusItem(storage, kunci) {
  try {
    storage?.removeItem(kunci);
  } catch {
    // abaikan: storage tidak tersedia
  }
}

const bulatPositif = (raw) => {
  const n = Number.parseInt(String(raw ?? ""), 10);
  return Number.isInteger(n) && n > 0 && String(n) === String(raw).trim() ? n : 0;
};

// --- Counter "Acak ke-N" per event (sessionStorage, hanya browser admin ini) ---

export const kunciAcakKe = (eventId) => `drawingTim.acakKe.${eventId}`;
export const kunciDisimpanDari = (eventId) => `drawingTim.disimpanDariAcak.${eventId}`;

/** Jumlah acak berhasil sejak simpan terakhir untuk event ini; 0 bila belum ada/rusak. */
export function bacaAcakKe(eventId, storage = areaStorage("sessionStorage")) {
  return bulatPositif(bacaItem(storage, kunciAcakKe(eventId)));
}

/** Naikkan counter setelah acak berhasil; mengembalikan nilai baru (minimal 1). */
export function naikkanAcakKe(eventId, storage = areaStorage("sessionStorage")) {
  const baru = bacaAcakKe(eventId, storage) + 1;
  tulisItem(storage, kunciAcakKe(eventId), baru);
  return baru;
}

/** Reset counter ke 0 (setelah Simpan hasil atau jumlah tim diubah). */
export function resetAcakKe(eventId, storage = areaStorage("sessionStorage")) {
  hapusItem(storage, kunciAcakKe(eventId));
  return 0;
}

/** Nomor acak dari hasil yang disimpan terakhir di sesi ini; null bila tidak diketahui. */
export function bacaDisimpanDari(eventId, storage = areaStorage("sessionStorage")) {
  return bulatPositif(bacaItem(storage, kunciDisimpanDari(eventId))) || null;
}

/** Catat "Disimpan dari acak ke-N"; N tidak valid (0/null) menghapus catatan. */
export function catatDisimpanDari(eventId, acakKe, storage = areaStorage("sessionStorage")) {
  const n = bulatPositif(acakKe);
  if (n > 0) tulisItem(storage, kunciDisimpanDari(eventId), n);
  else hapusItem(storage, kunciDisimpanDari(eventId));
  return n || null;
}

// --- Status lipat section Pot Pemain (localStorage, per perangkat) ---

export const KUNCI_POT_DILIPAT = "drawingTim.potDilipat";

/** true bila section Pot Pemain dilipat; default false (terbuka). */
export function bacaPotDilipat(storage = areaStorage("localStorage")) {
  return bacaItem(storage, KUNCI_POT_DILIPAT) === "1";
}

export function simpanPotDilipat(dilipat, storage = areaStorage("localStorage")) {
  if (dilipat) tulisItem(storage, KUNCI_POT_DILIPAT, "1");
  else hapusItem(storage, KUNCI_POT_DILIPAT);
  return Boolean(dilipat);
}

/**
 * Ringkasan saat Pot Pemain dilipat: "12 pemain, 3 pot diubah".
 * jumlahDiubah = peserta dengan pot khusus event yang berbeda dari skill pot master.
 * Bila ada perubahan belum disimpan, ditambah ", 2 belum disimpan".
 */
export function ringkasanPot({ jumlahPemain = 0, jumlahDiubah = 0, jumlahBelumDisimpan = 0 } = {}) {
  const teks = `${jumlahPemain} pemain, ${jumlahDiubah} pot diubah`;
  return jumlahBelumDisimpan > 0 ? `${teks}, ${jumlahBelumDisimpan} belum disimpan` : teks;
}

// --- Reduced motion ---

/** true bila pengguna meminta gerak dikurangi (prefers-reduced-motion: reduce). */
export function kurangiGerak(win = typeof window !== "undefined" ? window : undefined) {
  try {
    return Boolean(win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

// --- Teks Bagikan ---

const namaPemain = (p) => (typeof p?.nama === "string" ? p.nama.trim() : "");

/**
 * Teks rapi hasil tim TERSIMPAN untuk dibagikan (WhatsApp dsb.). Hanya judul, tanggal,
 * nomor tim, warna jersey, dan nama pemain; tidak ada nomor HP atau data privat lain.
 *
 * tim: [{ teamNumber|teamId, teamColor, players: { GK: [{nama}], DEF: [...], ... } }]
 * acakKe: nomor acak hasil ini bila diketahui (null/0 = tidak ditulis).
 */
export function teksBagikanTim({ event, tim, acakKe } = {}) {
  const judul = String(event?.judul || "Event").trim().toUpperCase();
  const tanggal = formatTanggalWaktuWib(event?.tglEvent);
  const baris = [tanggal === "-" ? judul : `${judul} - ${tanggal}`];
  const n = bulatPositif(acakKe);
  baris.push(n > 0 ? `Hasil drawing tim (acak ke-${n})` : "Hasil drawing tim");

  const daftarTim = (Array.isArray(tim) ? tim : [])
    .map((t, i) => ({ t, nomor: t?.teamNumber ?? t?.teamId ?? i + 1 }))
    .sort((a, b) => Number(a.nomor) - Number(b.nomor));

  for (const { t, nomor } of daftarTim) {
    baris.push("");
    const warna = String(t?.teamColor || "").trim().toUpperCase();
    baris.push(warna ? `TIM ${nomor} - ${warna}` : `TIM ${nomor}`);
    const players = t?.players && typeof t.players === "object" ? t.players : {};
    const lain = Object.keys(players)
      .filter((pos) => !URUTAN_POSISI_BAGIKAN.includes(pos))
      .sort();
    for (const pos of [...URUTAN_POSISI_BAGIKAN, ...lain]) {
      const nama = (Array.isArray(players[pos]) ? players[pos] : []).map(namaPemain).filter(Boolean);
      if (nama.length > 0) baris.push(`${pos}: ${nama.join(", ")}`);
    }
  }
  return baris.join("\n");
}

/** Tautan WhatsApp dengan teks terisi. */
export const tautanWhatsApp = (teks) => `https://wa.me/?text=${encodeURIComponent(String(teks ?? ""))}`;

const navAsli = () => (typeof navigator !== "undefined" ? navigator : undefined);
const docAsli = () => (typeof document !== "undefined" ? document : undefined);

/**
 * Salin teks ke clipboard: navigator.clipboard.writeText, bila gagal/tidak ada pakai
 * textarea tersembunyi + document.execCommand("copy"). Mengembalikan true bila berhasil.
 */
export async function salinTeks(teks, { nav = navAsli(), doc = docAsli() } = {}) {
  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(teks);
      return true;
    } catch {
      // lanjut ke cara lama
    }
  }
  if (!doc?.createElement || !doc.body) return false;
  const area = doc.createElement("textarea");
  area.value = teks;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "-9999px";
  area.style.opacity = "0";
  doc.body.appendChild(area);
  try {
    area.select();
    return Boolean(doc.execCommand?.("copy"));
  } catch {
    return false;
  } finally {
    doc.body.removeChild(area);
  }
}

/**
 * Bagikan teks: navigator.share bila ada (dibatalkan pengguna = "batal"); bila tidak ada
 * atau gagal, salin ke clipboard. Hasil: "dibagikan" | "batal" | "disalin" | "gagal".
 */
export async function bagikanTeks({ title, text }, { nav = navAsli(), doc = docAsli() } = {}) {
  if (typeof nav?.share === "function") {
    try {
      await nav.share({ title, text });
      return "dibagikan";
    } catch (err) {
      if (err?.name === "AbortError") return "batal";
      // lanjut ke salin
    }
  }
  return (await salinTeks(text, { nav, doc })) ? "disalin" : "gagal";
}
