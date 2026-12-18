// Hasil terakhir Drawing Tim (tanpa event) di sessionStorage: hanya tab ini, hilang saat tab
// ditutup, dan dihapus saat logout (clearSession di api.js). Isinya sama dengan yang admin
// input (nama pemain + posisi per tim), tanpa data sensitif.

export const HASIL_DRAWING_KEY = "drawingTimHasil";

function sessionArea() {
  try {
    return window.sessionStorage || null;
  } catch {
    return null;
  }
}

/**
 * true bila teams berbentuk hasil POST /randomize generik:
 * array tidak kosong berisi { teamId, players: { "#CLR": [...], "#GK": [...], ... } }.
 * Hasil tim per event (/events/:id/tim) memakai format lain dan ditolak.
 */
export function hasilDrawingValid(teams) {
  return (
    Array.isArray(teams) &&
    teams.length > 0 &&
    teams.every(
      (t) =>
        t &&
        typeof t === "object" &&
        t.players &&
        typeof t.players === "object" &&
        !Array.isArray(t.players) &&
        "#CLR" in t.players &&
        Object.values(t.players).every((list) => Array.isArray(list))
    )
  );
}

/** Baca hasil tersimpan; null bila tidak ada, JSON rusak, atau bentuknya tidak dikenal. */
export function bacaHasilDrawing() {
  try {
    const raw = sessionArea()?.getItem(HASIL_DRAWING_KEY);
    if (!raw) return null;
    const teams = JSON.parse(raw);
    return hasilDrawingValid(teams) ? teams : null;
  } catch {
    return null;
  }
}

/** Simpan hasil (atau hapus bila teams tidak valid/kosong). Galat penyimpanan diabaikan. */
export function simpanHasilDrawing(teams) {
  const store = sessionArea();
  if (!store) return;
  try {
    if (hasilDrawingValid(teams)) {
      store.setItem(HASIL_DRAWING_KEY, JSON.stringify(teams));
    } else {
      store.removeItem(HASIL_DRAWING_KEY);
    }
  } catch {
    // Penyimpanan penuh/ditolak: hasil tetap tampil, hanya tidak tahan refresh.
  }
}

/** Hapus hasil tersimpan (dipanggil saat logout). */
export function hapusHasilDrawing() {
  try {
    sessionArea()?.removeItem(HASIL_DRAWING_KEY);
  } catch {
    // abaikan
  }
}
