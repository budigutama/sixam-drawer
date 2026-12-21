/**
 * Foto merchandise: hitungan ukuran (murni) dan pengecilan foto di browser sebelum diunggah
 * (rencana 2026-12-21-merchandise-foto-dan-jersey.md). Batas sama dengan server
 * (backend/services/fotoMerchandiseService.js: maks. 1 MB, JPEG/PNG/WebP).
 *
 * Bagian murni (ukuranSkala, cekFileFoto, LANGKAH_KUALITAS, kecilkanFoto dengan deps tiruan)
 * diuji dari backend/tests/frontendMerchFotoJersey.test.js.
 */

export const MAKS_SISI_FOTO = 1200;
export const MAKS_BYTE_FOTO = 1048576; // 1 MB
// Batas file asli sebelum dikecilkan, agar browser HP tidak kehabisan memori.
export const MAKS_BYTE_FILE_ASLI = 25 * 1024 * 1024;
export const TIPE_FOTO_DITERIMA = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPT_FOTO = TIPE_FOTO_DITERIMA.join(",");
export const TIPE_HASIL = "image/jpeg";
/** Kualitas JPEG yang dicoba berurutan sampai hasil <= MAKS_BYTE_FOTO. */
export const LANGKAH_KUALITAS = [0.8, 0.7, 0.6, 0.5, 0.4];
// Bila kualitas terendah masih terlalu besar, sisi terpanjang dikecilkan lagi ke ukuran ini.
export const SISI_CADANGAN = [900, 700];

export const PESAN_FOTO_TIPE = "Pilih file gambar JPEG, PNG, atau WebP.";
export const PESAN_FOTO_ASLI_BESAR = "File terlalu besar (maksimal 25 MB sebelum dikecilkan).";
export const PESAN_FOTO_RUSAK = "Foto tidak bisa dibaca. Pilih file gambar JPEG, PNG, atau WebP lain.";
export const PESAN_FOTO_MASIH_BESAR = "Foto masih lebih dari 1 MB setelah dikecilkan. Pilih foto lain.";

/**
 * Ukuran baru dengan sisi terpanjang maks. `maks` (tidak pernah diperbesar), rasio dipertahankan,
 * hasil bilangan bulat >= 1. Masukan tidak valid -> null.
 */
export function ukuranSkala(lebar, tinggi, maks = MAKS_SISI_FOTO) {
  const w = Number(lebar);
  const h = Number(tinggi);
  const m = Number(maks);
  if (!(w > 0) || !(h > 0) || !(m > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  const skala = Math.min(1, m / Math.max(w, h));
  return {
    lebar: Math.max(1, Math.round(w * skala)),
    tinggi: Math.max(1, Math.round(h * skala)),
  };
}

/** Pesan galat untuk file yang dipilih, atau "" bila boleh diproses. */
export function cekFileFoto(file) {
  if (!file) return PESAN_FOTO_TIPE;
  const tipe = String(file.type || "").toLowerCase();
  if (!TIPE_FOTO_DITERIMA.includes(tipe)) return PESAN_FOTO_TIPE;
  if (typeof file.size === "number" && file.size > MAKS_BYTE_FILE_ASLI) return PESAN_FOTO_ASLI_BESAR;
  return "";
}

/** Ukuran byte -> "245 KB" / "1,2 MB". */
export function teksUkuranByte(n) {
  const b = Number(n);
  if (!Number.isFinite(b) || b < 0) return "-";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / (1024 * 1024)).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
}

// ---------------------------------------------------------------------------
// Browser: decode -> canvas -> JPEG
// ---------------------------------------------------------------------------

/** Decode file ke sumber gambar { sumber, lebar, tinggi, tutup() }. */
async function decodeBrowser(file) {
  if (typeof createImageBitmap === "function") {
    try {
      // imageOrientation "from-image": foto kamera HP tidak miring (EXIF).
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { sumber: bmp, lebar: bmp.width, tinggi: bmp.height, tutup: () => bmp.close?.() };
    } catch {
      // jatuh ke <img> (mis. browser lama tanpa dukungan opsi)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return { sumber: img, lebar: img.naturalWidth, tinggi: img.naturalHeight, tutup: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Gambar sumber ke kanvas berukuran lebar x tinggi, lalu encode JPEG dengan kualitas q -> Blob. */
function encodeBrowser(sumber, lebar, tinggi, kualitas) {
  const canvas = document.createElement("canvas");
  canvas.width = lebar;
  canvas.height = tinggi;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("canvas"));
  // Latar putih: area transparan PNG tidak menjadi hitam di JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, lebar, tinggi);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sumber, 0, 0, lebar, tinggi);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))), TIPE_HASIL, kualitas);
  });
}

/**
 * Kecilkan foto: sisi terpanjang maks. MAKS_SISI_FOTO, JPEG kualitas LANGKAH_KUALITAS berurutan;
 * bila masih > 1 MB, coba sisi SISI_CADANGAN. Melempar Error dengan pesan Bahasa Indonesia.
 * @param {File|Blob} file
 * @param {{decode?: Function, encode?: Function}} deps untuk tes (default: browser)
 * @returns {Promise<{blob: Blob, lebar: number, tinggi: number, kualitas: number}>}
 */
export async function kecilkanFoto(file, deps = {}) {
  const pesan = cekFileFoto(file);
  if (pesan) throw new Error(pesan);
  const decode = deps.decode || decodeBrowser;
  const encode = deps.encode || encodeBrowser;

  let gambar;
  try {
    gambar = await decode(file);
  } catch {
    throw new Error(PESAN_FOTO_RUSAK);
  }
  try {
    if (!ukuranSkala(gambar?.lebar, gambar?.tinggi)) throw new Error(PESAN_FOTO_RUSAK);
    for (const sisi of [MAKS_SISI_FOTO, ...SISI_CADANGAN]) {
      const { lebar, tinggi } = ukuranSkala(gambar.lebar, gambar.tinggi, sisi);
      for (const kualitas of LANGKAH_KUALITAS) {
        let blob;
        try {
          blob = await encode(gambar.sumber, lebar, tinggi, kualitas);
        } catch {
          throw new Error(PESAN_FOTO_RUSAK);
        }
        // Browser yang tidak bisa encode JPEG mengembalikan PNG: jangan kirim tipe yang tak terduga.
        if (!blob || blob.type !== TIPE_HASIL) throw new Error(PESAN_FOTO_RUSAK);
        if (blob.size > 0 && blob.size <= MAKS_BYTE_FOTO) return { blob, lebar, tinggi, kualitas };
      }
    }
    throw new Error(PESAN_FOTO_MASIH_BESAR);
  } finally {
    gambar?.tutup?.();
  }
}

/** URL https yang aman untuk <img src> (link fotoUrl), atau null. */
export function urlFotoAman(url) {
  if (typeof url !== "string" || !url.startsWith("https://")) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname ? parsed.href : null;
  } catch {
    return null;
  }
}
