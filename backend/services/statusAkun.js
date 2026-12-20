/**
 * Status akun (rencana 2026-12-20, status Unverified / Aktif / Nonaktif).
 *
 * There is no status column; the status is derived from existing columns:
 * - nonaktif:   users.is_active = false
 * - unverified: active, daftar_mandiri = true, disetujui_pada IS NULL
 * - aktif:      active and not unverified (accounts made by an admin are
 *               always aktif)
 *
 * "Belum diverifikasi" (daftarMandiri && disetujuiPada null) ignores
 * isActive: such an account can still be verified (POST /api/users/:id/setujui)
 * or rejected, and its player stays hidden from members, also while the
 * account is deactivated.
 *
 * Unverified members may log in and read everything a member can, but may
 * not register for an event or order merchandise (403 BELUM_TERVERIFIKASI).
 */

const { ServiceError } = require("./errors");

const STATUS = Object.freeze({
  UNVERIFIED: "unverified",
  AKTIF: "aktif",
  NONAKTIF: "nonaktif",
});

const KODE_BELUM_TERVERIFIKASI = "BELUM_TERVERIFIKASI";
const PESAN_BELUM_TERVERIFIKASI = "Akun Anda belum diverifikasi admin. Hubungi admin untuk verifikasi.";

/** Self-registered and never verified by an admin (any isActive). */
function belumDiverifikasi(user) {
  return (
    Boolean(user) &&
    user.daftarMandiri === true &&
    (user.disetujuiPada === null || user.disetujuiPada === undefined)
  );
}

/** Status Unverified: active, self-registered, never verified. */
function isUnverified(user) {
  return Boolean(user) && user.isActive === true && belumDiverifikasi(user);
}

/** @returns {'unverified'|'aktif'|'nonaktif'} */
function statusAkun(user) {
  if (!user || user.isActive !== true) return STATUS.NONAKTIF;
  return belumDiverifikasi(user) ? STATUS.UNVERIFIED : STATUS.AKTIF;
}

/** Prisma `where` on User: the account is verified (or not self-registered). */
const FILTER_USER_SUDAH_DIVERIFIKASI = Object.freeze({
  OR: [{ daftarMandiri: false }, { disetujuiPada: { not: null } }],
});

/**
 * Prisma `where` on Player: the player has no account, or an account that is
 * not "belum diverifikasi". Used for non-admin readers (player list/detail,
 * leaderboard).
 */
const FILTER_PEMAIN_TERVERIFIKASI = Object.freeze({
  OR: [{ user: { is: null } }, { user: { is: FILTER_USER_SUDAH_DIVERIFIKASI } }],
});

/** 403 { error, code: "BELUM_TERVERIFIKASI" } */
function belumTerverifikasiError() {
  return new ServiceError(PESAN_BELUM_TERVERIFIKASI, 403, KODE_BELUM_TERVERIFIKASI);
}

/**
 * For actions an Unverified member may not do (register for an event, order
 * merchandise). `sessionUser` is req.user (authService.toSessionUser, loaded
 * fresh from the DB by requireAuth), which always carries a boolean
 * `terverifikasi`.
 * Fail-closed: anything other than `terverifikasi === true` (false, missing,
 * null, a truthy non-boolean, no user at all) is refused with 403
 * BELUM_TERVERIFIKASI, so a session user built without the verification
 * fields can never slip through.
 */
function assertTerverifikasi(sessionUser) {
  if (!sessionUser || sessionUser.terverifikasi !== true) {
    throw belumTerverifikasiError();
  }
}

module.exports = {
  STATUS,
  KODE_BELUM_TERVERIFIKASI,
  PESAN_BELUM_TERVERIFIKASI,
  belumDiverifikasi,
  isUnverified,
  statusAkun,
  FILTER_USER_SUDAH_DIVERIFIKASI,
  FILTER_PEMAIN_TERVERIFIKASI,
  belumTerverifikasiError,
  assertTerverifikasi,
};
