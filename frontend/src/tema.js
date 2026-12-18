/**
 * Pilihan tema tampilan (rencana 2026-12-18, bagian A).
 *
 * - "otomatis": ikut `prefers-color-scheme` perangkat (atribut data-tema dihapus).
 * - "terang" / "gelap": dipaksa lewat <html data-tema="...">.
 *
 * Pilihan disimpan di localStorage `temaTampilan` (bukan data sensitif). Semua akses
 * storage dibungkus try/catch: mode privat atau storage yang dinonaktifkan tidak boleh
 * merusak aplikasi; pilihan tetap berlaku selama tab terbuka.
 *
 * Skrip awal di index.html memasang atribut yang sama sebelum bundle dimuat
 * (agar tidak berkedip). Nilai warna di sini harus sama dengan skrip itu dan index.css.
 */
import { useSyncExternalStore } from "react";

export const KUNCI_TEMA = "temaTampilan";
export const PILIHAN_TEMA = ["otomatis", "terang", "gelap"];
export const LABEL_TEMA = { otomatis: "Otomatis", terang: "Terang", gelap: "Gelap" };

/** Warna bilah status/browser per tema (= --warna-latar). */
export const WARNA_THEME_COLOR = { terang: "#f6f8fb", gelap: "#0f1623" };

const pendengar = new Set();
// Cadangan bila localStorage tidak bisa dipakai.
let pilihanMemori = null;

function normalisasi(nilai) {
  return PILIHAN_TEMA.includes(nilai) ? nilai : "otomatis";
}

function storage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Pilihan tersimpan; "otomatis" bila belum ada, tidak valid, atau storage error. */
export function bacaTema() {
  // Pilihan di tab ini (juga bila menyimpan ke storage gagal) didahulukan.
  if (pilihanMemori !== null) return pilihanMemori;
  try {
    return normalisasi(storage()?.getItem(KUNCI_TEMA));
  } catch {
    // storage melempar (mode privat/diblokir).
    return "otomatis";
  }
}

/**
 * Pasang tema ke dokumen: atribut data-tema dan <meta name="theme-color">.
 * Otomatis -> atribut dihapus dan tiap meta kembali ke warna bawaan media-nya.
 */
export function terapkanTema(pilihan, doc = typeof document !== "undefined" ? document : null) {
  if (!doc?.documentElement) return;
  const tema = normalisasi(pilihan);
  const root = doc.documentElement;
  if (tema === "otomatis") {
    root.removeAttribute("data-tema");
  } else {
    root.setAttribute("data-tema", tema);
  }

  for (const meta of doc.querySelectorAll('meta[name="theme-color"]')) {
    const media = meta.getAttribute("media") || "";
    const warnaMedia = media.includes("dark") ? WARNA_THEME_COLOR.gelap : WARNA_THEME_COLOR.terang;
    meta.setAttribute("content", tema === "otomatis" ? warnaMedia : WARNA_THEME_COLOR[tema]);
  }
}

function beritahu() {
  for (const fn of pendengar) fn();
}

/** Simpan pilihan, terapkan ke dokumen, dan beri tahu UI yang berlangganan. */
export function simpanTema(pilihan) {
  const tema = normalisasi(pilihan);
  pilihanMemori = tema;
  try {
    const s = storage();
    if (tema === "otomatis") s?.removeItem(KUNCI_TEMA);
    else s?.setItem(KUNCI_TEMA, tema);
  } catch {
    // storage penuh/ditolak: pilihan tetap berlaku untuk sesi ini.
  }
  terapkanTema(tema);
  beritahu();
  return tema;
}

/** Pilihan berikutnya untuk tombol putar: otomatis -> terang -> gelap -> otomatis. */
export function temaBerikutnya(pilihan) {
  const i = PILIHAN_TEMA.indexOf(normalisasi(pilihan));
  return PILIHAN_TEMA[(i + 1) % PILIHAN_TEMA.length];
}

function onStorage(e) {
  // Tab lain mengubah pilihan (atau storage dibersihkan: e.key null).
  if (e.key !== null && e.key !== KUNCI_TEMA) return;
  pilihanMemori = null;
  terapkanTema(bacaTema());
  beritahu();
}

let storageDipantau = false;

function pantauStorage() {
  if (storageDipantau || typeof window === "undefined") return;
  storageDipantau = true;
  window.addEventListener("storage", onStorage);
}

function subscribe(fn) {
  pantauStorage();
  pendengar.add(fn);
  return () => pendengar.delete(fn);
}

/** Hook: [pilihan, setPilihan]; sinkron antar-komponen dan antar-tab. */
export function useTema() {
  const pilihan = useSyncExternalStore(subscribe, bacaTema, () => "otomatis");
  return [pilihan, simpanTema];
}

/** Dipanggil sekali saat aplikasi dimuat (cadangan bila skrip awal di index.html gagal). */
export function mulaiTema() {
  terapkanTema(bacaTema());
  pantauStorage();
}
