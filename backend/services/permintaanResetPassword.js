/**
 * Shared rules for lupa password (rencana 2026-12-23-lupa-password.md) that
 * are used by several services (userService, authService, playerService,
 * lupaPasswordService). Kept in its own module so userService does not have
 * to require lupaPasswordService (which requires userService).
 *
 * - Temporary password expiry: a 6-digit password made by the server
 *   (approved request, random admin reset) is valid for 48 hours
 *   (users.password_sementara_sampai). Any other password clears the column.
 * - Closing a waiting request without an admin decision (status
 *   'dibatalkan'): when the password changes another way or the account is
 *   deactivated. Must run in the same transaction as that change.
 */

const STATUS_PERMINTAAN = Object.freeze({
  MENUNGGU: "menunggu",
  DISETUJUI: "disetujui",
  DITOLAK: "ditolak",
  DIBATALKAN: "dibatalkan",
});

const MASA_PASSWORD_SEMENTARA_JAM = 48;
const MASA_PASSWORD_SEMENTARA_MS = MASA_PASSWORD_SEMENTARA_JAM * 60 * 60 * 1000;

const PESAN_PASSWORD_SEMENTARA_KEDALUWARSA = "Password sementara sudah kedaluwarsa. Minta reset password lagi.";

/** @param {Date} now @returns {Date} now + 48 hours */
function batasPasswordSementara(now) {
  return new Date(now.getTime() + MASA_PASSWORD_SEMENTARA_MS);
}

/**
 * true when a temporary password expiry is set and has passed. null /
 * undefined (no temporary password, or the column not loaded) -> false.
 * A value that is set but not a valid date counts as expired (fail-closed).
 * @param {Date|string|null|undefined} sampai
 * @param {Date} [now]
 */
function passwordSementaraKedaluwarsa(sampai, now = new Date()) {
  if (sampai === null || sampai === undefined) return false;
  const t = sampai instanceof Date ? sampai.getTime() : new Date(sampai).getTime();
  if (!Number.isFinite(t)) return true;
  return t <= now.getTime();
}

/**
 * Closes every waiting request matching `where` (status 'dibatalkan',
 * kunci_menunggu NULL, diproses_pada now, diproses_oleh actorId). Call it
 * with the transaction client of the change that makes the request moot.
 * @param {object} tx Prisma (transaction) client
 * @param {object} where extra filter, e.g. { userId } or { user: { is: { playerId } } }
 * @param {number|null|undefined} actorId
 * @param {Date} now
 */
function batalkanPermintaanMenunggu(tx, where, actorId, now) {
  return tx.permintaanResetPassword.updateMany({
    where: { ...where, status: STATUS_PERMINTAAN.MENUNGGU },
    data: {
      status: STATUS_PERMINTAAN.DIBATALKAN,
      kunciMenunggu: null,
      diprosesPada: now,
      diprosesOleh: Number.isInteger(actorId) ? actorId : null,
    },
  });
}

module.exports = {
  STATUS_PERMINTAAN,
  MASA_PASSWORD_SEMENTARA_JAM,
  MASA_PASSWORD_SEMENTARA_MS,
  PESAN_PASSWORD_SEMENTARA_KEDALUWARSA,
  batasPasswordSementara,
  passwordSementaraKedaluwarsa,
  batalkanPermintaanMenunggu,
};
