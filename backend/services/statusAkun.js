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
 *
 * Klaim pemain (rencana 2026-12-28, K3/K7): an Unverified account with
 * klaimPemain = true (it claimed an existing player) may NOT log in and its
 * token is refused (klaimMenunggu), and its player is NOT hidden: that player
 * existed and was visible before the claim.
 */

const { ServiceError } = require("./errors");
const { uraiNoHp } = require("./nomorHp");

const STATUS = Object.freeze({
  UNVERIFIED: "unverified",
  AKTIF: "aktif",
  NONAKTIF: "nonaktif",
});

const KODE_BELUM_TERVERIFIKASI = "BELUM_TERVERIFIKASI";
const KODE_KLAIM_MENUNGGU = "KLAIM_MENUNGGU_PERSETUJUAN";
const PESAN_KLAIM_MENUNGGU = "Akun Anda menunggu persetujuan admin.";
const PESAN_BELUM_TERVERIFIKASI = "Akun Anda belum diverifikasi admin. Hubungi admin untuk verifikasi.";

/** Self-registered and never verified by an admin (any isActive). */
function belumDiverifikasi(user) {
  return (
    Boolean(user) &&
    user.daftarMandiri === true &&
    (user.disetujuiPada === null || user.disetujuiPada === undefined)
  );
}

/**
 * A claim account (klaimPemain === true) that is not verified yet: login is
 * refused and requireAuth refuses its tokens (K3). Only an exact true counts
 * as a claim; nothing else changes for other accounts.
 */
function klaimMenunggu(user) {
  return belumDiverifikasi(user) && user.klaimPemain === true;
}

/**
 * Whether a player must be hidden from non-admin readers because of its
 * account: the account is not verified yet and is not a claim (K7). `user`
 * is the player's account row (needs daftarMandiri, disetujuiPada,
 * klaimPemain) or null.
 */
function pemainDisembunyikan(user) {
  return belumDiverifikasi(user) && user.klaimPemain !== true;
}

/**
 * Pure. true when a claim account no longer matches its player (rencana
 * 2026-12-28 K10): no player any more (deleted -> users.player_id NULL), or
 * the canonical form of the player's no_hp differs from the account's
 * username (the canonical number the claim was made with).
 * @param {{username:string}} user
 * @param {{noHp:string|null}|null} player
 */
function klaimNomorBerbeda(user, player) {
  if (!user || !player) return true;
  const urai = uraiNoHp(player.noHp);
  return !urai || urai.kanonik !== user.username;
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
 * Prisma `where` on Player: the player has no account, an account that is
 * not "belum diverifikasi", or a claim account waiting for approval (K7: the
 * claimed player was visible before). The negation of pemainDisembunyikan.
 * Used for non-admin readers (player list/detail, leaderboard).
 */
const FILTER_PEMAIN_TERVERIFIKASI = Object.freeze({
  OR: [
    { user: { is: null } },
    { user: { is: FILTER_USER_SUDAH_DIVERIFIKASI } },
    { user: { is: { klaimPemain: true } } },
  ],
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
  KODE_KLAIM_MENUNGGU,
  PESAN_KLAIM_MENUNGGU,
  belumDiverifikasi,
  klaimMenunggu,
  pemainDisembunyikan,
  klaimNomorBerbeda,
  isUnverified,
  statusAkun,
  FILTER_USER_SUDAH_DIVERIFIKASI,
  FILTER_PEMAIN_TERVERIFIKASI,
  belumTerverifikasiError,
  assertTerverifikasi,
};
