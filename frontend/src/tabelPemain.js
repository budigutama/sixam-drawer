// Logika murni tabel pemain (cari + urut di browser). Tanpa React, tanpa DOM, tanpa API.

/** Urutan posisi saat diurutkan: kiper ke depan (bukan abjad). Posisi lain di akhir. */
export const URUTAN_POSISI = Object.freeze({ GK: 0, DEF: 1, MID: 2, FW: 3 });

/**
 * Teks untuk dibandingkan saat mencari: tanpa aksen (NFD + buang tanda diakritik
 * gabungan), huruf kecil, spasi di tepi dibuang. null/undefined -> "".
 */
export function normalisasiCari(teks) {
  return String(teks ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("id")
    .trim();
}

const teksNama = (p) => String(p?.nama ?? "");

const bandingNama = (a, b) => teksNama(a).localeCompare(teksNama(b), "id", { sensitivity: "base" });

/** Nilai urut posisi; null bila posisi kosong/tak dikenal. */
const nilaiPosisi = (p) => {
  const k = p?.posisiDefault;
  return typeof k === "string" && Object.prototype.hasOwnProperty.call(URUTAN_POSISI, k) ? URUTAN_POSISI[k] : null;
};

/** Nilai urut pot; null bila kosong/tidak valid. */
const nilaiPot = (p) => {
  const v = p?.skillPot;
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Banding dua nilai urut: null (kosong/tak dikenal) selalu di akhir, apa pun arahnya;
 * selain itu naik, atau turun bila `turun`.
 */
function bandingNilai(x, y, turun) {
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  const d = x === y ? 0 : x < y ? -1 : 1;
  return turun ? -d : d;
}

/**
 * Pembanding untuk kolom "nama", "posisi", atau "pot" (kolom lain = "nama").
 * `arah` "desc" membalik urutan kolom itu. Nilai kosong/tak dikenal tetap di akhir;
 * seri diurutkan menurut nama (naik).
 */
export function pembanding(kolom, arah = "asc") {
  const turun = arah === "desc";
  if (kolom === "posisi") {
    return (a, b) => bandingNilai(nilaiPosisi(a), nilaiPosisi(b), turun) || bandingNama(a, b);
  }
  if (kolom === "pot") {
    return (a, b) => bandingNilai(nilaiPot(a), nilaiPot(b), turun) || bandingNama(a, b);
  }
  return turun ? (a, b) => bandingNama(b, a) : bandingNama;
}

/**
 * Saring menurut nama (abaikan aksen dan huruf besar/kecil) lalu urutkan.
 * `urut` = { kolom, arah: "asc" | "desc" }. Larik asli tidak diubah.
 */
export function saringDanUrutPemain(players, cari, urut) {
  const daftar = Array.isArray(players) ? players.filter((p) => p && typeof p === "object") : [];
  const kunci = normalisasiCari(cari);
  const tersaring = kunci ? daftar.filter((p) => normalisasiCari(p.nama).includes(kunci)) : daftar;
  return tersaring.sort(pembanding(urut?.kolom, urut?.arah));
}
