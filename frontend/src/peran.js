// Logika murni peran dan kapabilitas di frontend (rencana 2026-12-27, bagian 3.3 dan 3.6).
// Tanpa React, tanpa DOM, tanpa API. Server tetap penentu akhir: setiap route dicek ulang
// dengan `perlu(kap)` di backend; di sini hanya untuk menampilkan/menyembunyikan menu.
//
// Sumber kebenaran nama kapabilitas: `backend/services/kapabilitas.js` (KAP). Daftar di bawah
// harus sama persis (dikunci tes `backend/tests/frontendRoleStaf.test.js`).

export const KAP = Object.freeze({
  LIHAT_EVENT_DRAFT: "lihatEventDraft",
  KELOLA_EVENT: "kelolaEvent",
  LIHAT_DATA_PESERTA_INTERNAL: "lihatDataPesertaInternal",
  LIHAT_PEMBAYARAN: "lihatPembayaran",
  UBAH_PEMBAYARAN: "ubahPembayaran",
  KELOLA_KEUANGAN: "kelolaKeuangan",
  LIHAT_LAPORAN_KEUANGAN: "lihatLaporanKeuangan",
  KELOLA_MERCHANDISE: "kelolaMerchandise",
  LIHAT_LAPORAN_PO: "lihatLaporanPO",
  LIHAT_NO_HP: "lihatNoHp",
  DRAWING_GENERIK: "drawingGenerik",
  LIHAT_PEMAIN_UNVERIFIED: "lihatPemainUnverified",
  KELOLA_PEMAIN: "kelolaPemain",
  KELOLA_USER: "kelolaUser",
  // Admin only (rencana 2026-12-29 K2): UI hint for "Ubah status" on a finished (completed) event card.
  UBAH_STATUS_EVENT_TERKUNCI: "ubahStatusEventTerkunci",
});

export const SEMUA_KAPABILITAS = Object.freeze(Object.values(KAP).slice().sort());

export const ROLE = Object.freeze({
  ADMIN: "admin",
  EO: "eo",
  KEUANGAN: "keuangan",
  PENGURUS: "pengurus",
  MEMBER: "user",
});

/** Pilihan peran di Kelola User (urutan tampil) beserta labelnya. */
export const PILIHAN_ROLE = Object.freeze([
  Object.freeze({ value: ROLE.ADMIN, label: "Admin" }),
  Object.freeze({ value: ROLE.EO, label: "EO" }),
  Object.freeze({ value: ROLE.KEUANGAN, label: "Keuangan" }),
  Object.freeze({ value: ROLE.PENGURUS, label: "Pengurus" }),
  Object.freeze({ value: ROLE.MEMBER, label: "Member" }),
]);

/**
 * Label peran untuk tampilan. Peran yang tidak dikenal (atau kosong) ditampilkan sebagai
 * "Member", sama dengan perlakuan server (gagal tertutup: hanya kemampuan member).
 */
export function labelRole(role) {
  const pilihan = PILIHAN_ROLE.find((r) => r.value === role);
  return pilihan ? pilihan.label : "Member";
}

/**
 * Daftar kapabilitas user yang login.
 * - Sesi baru: `user.kapabilitas` dari login / GET /me (hanya string yang dikenal dipakai).
 * - Sesi lama tanpa `kapabilitas`: role `admin` dianggap punya semua kapabilitas, role lain
 *   tidak punya (sesi akan disegarkan dari GET /me saat aplikasi dibuka).
 * - user null/undefined -> [].
 */
export function daftarKapabilitas(user) {
  if (!user || typeof user !== "object") return [];
  if (Array.isArray(user.kapabilitas)) {
    return user.kapabilitas.filter((k) => SEMUA_KAPABILITAS.includes(k));
  }
  return user.role === ROLE.ADMIN ? [...SEMUA_KAPABILITAS] : [];
}

/** true hanya bila user punya kapabilitas `kap`. Nama kapabilitas tak dikenal -> false. */
export function bisa(user, kap) {
  if (!SEMUA_KAPABILITAS.includes(kap)) return false;
  return daftarKapabilitas(user).includes(kap);
}

/** Staf = punya minimal satu kapabilitas (admin, EO, keuangan, pengurus). Member -> false. */
export function isStaf(user) {
  return daftarKapabilitas(user).length > 0;
}

/**
 * Reset password acak 6 digit hanya untuk akun member (role `user`), sama dengan
 * `bolehResetAcak` di server. Akun admin dan staf wajib diberi password yang diketik.
 */
export function bolehResetAcak(user) {
  return Boolean(user) && user.role === ROLE.MEMBER;
}
