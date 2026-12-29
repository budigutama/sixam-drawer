/**
 * Kapabilitas (rencana 2026-12-27, bagian 3.3)
 * One place that decides what a role may do beyond being a member. Routes
 * use perlu(kap) / requireKapabilitas(kap); services use bisa(user, kap).
 * Never compare role strings for staff access and never write
 * `isAdmin || isEo`: add or reuse a capability here instead.
 *
 * Fail-closed:
 * - user null/undefined, a role that is not in PETA_ROLE (unknown, empty,
 *   'user', or a prototype key such as '__proto__') -> no capability, i.e.
 *   member only.
 * - bisa(user, kap) with a capability name that does not exist -> false at
 *   runtime (never grants), while requireKapabilitas throws at route setup
 *   time so a typo is caught on boot instead of silently locking a route.
 */

const { ROLES } = require("./roles");

const KAP = Object.freeze({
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

const SEMUA_KAPABILITAS = Object.freeze(Object.values(KAP).slice().sort());

// Table 3.3 of the plan. Members ('user') are deliberately absent: they get
// nothing here, like any unknown role.
const PETA_ROLE = new Map([
  [ROLES.ADMIN, SEMUA_KAPABILITAS],
  [
    ROLES.EO,
    [
      KAP.LIHAT_EVENT_DRAFT,
      KAP.KELOLA_EVENT,
      KAP.LIHAT_DATA_PESERTA_INTERNAL,
      KAP.LIHAT_PEMBAYARAN,
      KAP.KELOLA_MERCHANDISE,
      KAP.LIHAT_LAPORAN_PO,
      KAP.LIHAT_NO_HP,
      KAP.DRAWING_GENERIK,
    ],
  ],
  [
    ROLES.KEUANGAN,
    [
      KAP.LIHAT_EVENT_DRAFT,
      KAP.LIHAT_PEMBAYARAN,
      KAP.UBAH_PEMBAYARAN,
      KAP.KELOLA_KEUANGAN,
      KAP.LIHAT_LAPORAN_KEUANGAN,
      KAP.LIHAT_NO_HP,
    ],
  ],
  [ROLES.PENGURUS, [KAP.LIHAT_LAPORAN_KEUANGAN, KAP.LIHAT_LAPORAN_PO]],
]);

const PETA_SET = new Map([...PETA_ROLE].map(([role, daftar]) => [role, new Set(daftar)]));
const PETA_TERURUT = new Map([...PETA_ROLE].map(([role, daftar]) => [role, Object.freeze([...daftar].sort())]));

function isKapabilitasDikenal(kap) {
  return typeof kap === "string" && SEMUA_KAPABILITAS.includes(kap);
}

function roleDari(user) {
  return user && typeof user.role === "string" ? user.role : null;
}

/** true only when the user's role grants kap. Unknown kap or role -> false. */
function bisa(user, kap) {
  if (!isKapabilitasDikenal(kap)) return false;
  const set = PETA_SET.get(roleDari(user));
  return Boolean(set) && set.has(kap);
}

/** Sorted array (a fresh copy) of the user's capabilities; [] for members/unknown. */
function kapabilitasUntuk(user) {
  const daftar = PETA_TERURUT.get(roleDari(user));
  return daftar ? [...daftar] : [];
}

module.exports = { KAP, SEMUA_KAPABILITAS, bisa, kapabilitasUntuk, isKapabilitasDikenal };
