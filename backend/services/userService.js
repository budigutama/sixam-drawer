/**
 * User Service
 * Admin-side user management. Validation is done in pure functions
 * (validateNewUser, validatePassword, validateUserUpdate) so it can be
 * tested without a database.
 */

const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const { ROLES, VALID_ROLES, isValidRole } = require("./roles");
const { ServiceError, validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const {
  batasPasswordSementara,
  batalkanPermintaanMenunggu,
  passwordSementaraKedaluwarsa,
} = require("./permintaanResetPassword");
const loginRateLimit = require("./loginRateLimitService");
const { belumDiverifikasi, statusAkun, klaimMenunggu, klaimNomorBerbeda } = require("./statusAkun");

const MIN_PASSWORD_LENGTH = 8;
// bcrypt only uses the first 72 bytes of the input; anything longer would be
// silently ignored, so it is rejected instead. Counted in UTF-8 bytes.
const MAX_PASSWORD_BYTES = 72;
const MIN_USERNAME_LENGTH = 3;
const MAX_USERNAME_LENGTH = 32;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const BCRYPT_ROUNDS = 10;
// Temporary password made by the server (admin reset without a password, or
// an approved "lupa password" request, rencana 2026-12-23): 6 digits. Only
// for these paths; passwords chosen by a user still need MIN_PASSWORD_LENGTH.
// Safe because mustChangePassword is set at the same time (the account can
// only change its password) and login is rate limited.
const PANJANG_PASSWORD_SEMENTARA = 6;

// Never select passwordHash when returning users.
const PUBLIC_USER_SELECT = Object.freeze({
  id: true,
  username: true,
  role: true,
  isActive: true,
  createdAt: true,
  lastLogin: true,
  playerId: true,
  mustChangePassword: true,
});

// For the admin user list: also the linked player's name and recorded No.
// HP (so the admin can check a claim with the real owner, rencana 2026-12-28
// K5), the self-registration state and claim flag (admin only, rencana
// 2026-12-19 / 2026-12-28) and the number of waiting password reset requests
// (0 or 1, rencana 2026-12-23). GET /api/users is admin-only.
const USER_LIST_SELECT = Object.freeze({
  ...PUBLIC_USER_SELECT,
  daftarMandiri: true,
  disetujuiPada: true,
  klaimPemain: true,
  player: { select: { id: true, nama: true, noHp: true } },
  _count: { select: { permintaanResetPassword: { where: { status: "menunggu" } } } },
});

/**
 * A new temporary password: 6 random digits ("000000".."999999") from
 * crypto.randomInt. Never stored or logged in plain text.
 * @param {(min:number, max:number) => number} [randomInt] injectable for tests
 */
function buatPasswordSementara(randomInt = crypto.randomInt) {
  const batas = 10 ** PANJANG_PASSWORD_SEMENTARA;
  const n = randomInt(0, batas);
  if (!Number.isInteger(n) || n < 0 || n >= batas) {
    throw new Error("temporary password: bad random value");
  }
  return String(n).padStart(PANJANG_PASSWORD_SEMENTARA, "0");
}

function validatePassword(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw validationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw validationError(`Password must be at most ${MAX_PASSWORD_BYTES} bytes.`);
  }
  return password;
}

/**
 * @returns {string} trimmed username
 */
function validateUsername(username) {
  if (typeof username !== "string" || username.trim().length === 0) {
    throw validationError("Username is required.");
  }
  const trimmed = username.trim();
  if (trimmed.length < MIN_USERNAME_LENGTH || trimmed.length > MAX_USERNAME_LENGTH) {
    throw validationError(
      `Username must be ${MIN_USERNAME_LENGTH}-${MAX_USERNAME_LENGTH} characters.`,
    );
  }
  if (!USERNAME_PATTERN.test(trimmed)) {
    throw validationError(
      "Username may only contain letters, numbers, dots, underscores and hyphens.",
    );
  }
  return trimmed;
}

function validateRole(role) {
  if (!isValidRole(role)) {
    throw validationError(`Role must be one of: ${VALID_ROLES.join(", ")}.`);
  }
  return role;
}

/**
 * @returns {{username:string, password:string, role:string}} normalized input
 */
function validateNewUser(input) {
  const { username, password, role } = input || {};
  const finalUsername = validateUsername(username);
  validatePassword(password);
  const finalRole = role === undefined ? ROLES.MEMBER : validateRole(role);
  return { username: finalUsername, password, role: finalRole };
}

/**
 * @param {number} actorId  id of the admin making the change
 * @param {number} targetId id of the user being changed
 * @param {{isActive?:boolean, role?:string, playerId?:number|null}} patch
 * @returns {{isActive?:boolean, role?:string, playerId?:number|null}} data for prisma update
 */
function validateUserUpdate(actorId, targetId, patch) {
  const { isActive, role, playerId } = patch || {};
  const data = {};

  if (playerId !== undefined) {
    if (playerId === null) {
      data.playerId = null;
    } else if (Number.isInteger(playerId) && playerId > 0) {
      data.playerId = playerId;
    } else {
      throw validationError("playerId must be a positive integer or null.");
    }
  }

  if (isActive !== undefined) {
    if (typeof isActive !== "boolean") {
      throw validationError("isActive must be a boolean.");
    }
    data.isActive = isActive;
  }
  if (role !== undefined) {
    data.role = validateRole(role);
  }
  if (Object.keys(data).length === 0) {
    throw validationError("Nothing to update. Provide isActive, role and/or playerId.");
  }

  if (actorId === targetId) {
    if (data.isActive === false) {
      throw validationError("You cannot deactivate your own account.");
    }
    if (data.role !== undefined && data.role !== ROLES.ADMIN) {
      throw validationError("You cannot change your own admin role.");
    }
  }
  return data;
}

function parseUserId(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) {
    throw validationError("Invalid user id.");
  }
  return n;
}

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function getHasher(deps) {
  return (deps && deps.bcrypt) || bcrypt;
}

/** Maps a Prisma unique-constraint error (P2002) to a 409, else rethrows. */
function rethrowUniqueConflict(err) {
  if (err && err.code === "P2002") {
    const target = String((err.meta && err.meta.target) || "");
    if (target.includes("player")) {
      throw conflictError("This player already has an account.");
    }
    throw conflictError("Username is already taken.");
  }
  throw err;
}

const PESAN_BELUM_DIVERIFIKASI =
  "Akun ini belum diverifikasi. Verifikasi dulu sebelum mengubah peran atau pemain.";

// Keputusan T7 (rencana 2026-12-27): a 6-digit temporary password is for
// member accounts only; promoting such an account to admin or a staff role is
// refused until an admin resets the password manually.
const PESAN_PASSWORD_SEMENTARA_PROMOSI =
  "Akun ini masih memakai password sementara 6 digit. Reset password manual dulu (isi password baru) sebelum mengubah role menjadi admin atau staf.";

/** True while the account still has an unexpired temporary password. */
function punyaPasswordSementaraAktif(user, now) {
  return (
    user.passwordSementaraSampai !== null &&
    user.passwordSementaraSampai !== undefined &&
    !passwordSementaraKedaluwarsa(user.passwordSementaraSampai, now)
  );
}

/**
 * Shape of a user in the admin list: player = { id, nama, noHp } or null,
 * daftarMandiri boolean, disetujuiPada or null, klaimPemain boolean (claim of
 * an existing player, rencana 2026-12-28 K5), klaimNomorBerbeda boolean
 * (K10: a waiting claim whose player is gone or whose player's number no
 * longer has the account's username as canonical form; verifying it would be
 * refused 409), and status ('unverified' | 'aktif' | 'nonaktif',
 * services/statusAkun.js).
 */
function toListUser(user) {
  const { player, _count, ...rest } = user;
  const daftarMandiri = rest.daftarMandiri === true;
  const disetujuiPada = rest.disetujuiPada ?? null;
  const klaimPemain = rest.klaimPemain === true;
  const menunggu = klaimMenunggu({ daftarMandiri, disetujuiPada, klaimPemain });
  return {
    ...rest,
    playerId: rest.playerId ?? null,
    daftarMandiri,
    disetujuiPada,
    klaimPemain,
    klaimNomorBerbeda: menunggu && klaimNomorBerbeda(rest, player || null),
    status: statusAkun({ ...rest, daftarMandiri, disetujuiPada }),
    player: player || null,
    permintaanResetMenunggu: Boolean(_count && _count.permintaanResetPassword > 0),
  };
}

async function listUsers(deps) {
  const users = await getPrisma(deps).user.findMany({
    select: USER_LIST_SELECT,
    orderBy: { username: "asc" },
  });
  return users.map(toListUser);
}

/**
 * Admin creates an account. The password was chosen by the admin, so the
 * user must change it at first login (mustChangePassword = true).
 */
async function createUser(input, deps) {
  const prisma = getPrisma(deps);
  const { username, password, role } = validateNewUser(input);

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    throw conflictError("Username is already taken.");
  }

  const passwordHash = await getHasher(deps).hash(password, BCRYPT_ROUNDS);
  try {
    return await prisma.user.create({
      data: { username, passwordHash, role, mustChangePassword: true },
      select: PUBLIC_USER_SELECT,
    });
  } catch (err) {
    return rethrowUniqueConflict(err);
  }
}

/**
 * Checks that a player can be linked to the user `forUserId` (null = a new
 * account): it must exist (404), be active (400) and not be linked to another
 * account (409).
 */
async function assertPlayerLinkable(prisma, playerId, forUserId) {
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: { id: true, isActive: true },
  });
  if (!player) {
    throw notFoundError("Player not found.");
  }
  if (!player.isActive) {
    throw validationError("Player is not active.");
  }
  const linked = await prisma.user.findUnique({
    where: { playerId },
    select: { id: true },
  });
  if (linked && linked.id !== forUserId) {
    throw conflictError("This player already has an account.");
  }
  return player;
}

/**
 * Admin creates a member account for a player (POST /api/players/:id/account).
 * @param {number|string} playerIdParam
 * @param {{username:string, password:string}} input
 */
async function createAccountForPlayer(playerIdParam, input, deps) {
  const prisma = getPrisma(deps);
  const playerId = parsePlayerIdParam(playerIdParam);
  const { username, password } = input || {};
  const finalUsername = validateUsername(username);
  validatePassword(password);

  await assertPlayerLinkable(prisma, playerId, null);

  const existing = await prisma.user.findUnique({ where: { username: finalUsername } });
  if (existing) {
    throw conflictError("Username is already taken.");
  }

  const passwordHash = await getHasher(deps).hash(password, BCRYPT_ROUNDS);
  try {
    return await prisma.user.create({
      data: {
        username: finalUsername,
        passwordHash,
        role: ROLES.MEMBER,
        playerId,
        mustChangePassword: true,
      },
      select: PUBLIC_USER_SELECT,
    });
  } catch (err) {
    return rethrowUniqueConflict(err);
  }
}

function parsePlayerIdParam(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) {
    throw notFoundError("Player not found.");
  }
  return n;
}

async function updateUser(actor, id, patch, deps) {
  const prisma = getPrisma(deps);
  const targetId = parseUserId(id);
  const data = validateUserUpdate(actor.id, targetId, patch);

  const existing = await prisma.user.findUnique({ where: { id: targetId } });
  if (!existing) {
    throw notFoundError("User not found.");
  }
  // A self-registered account that is not verified yet (active or not):
  // isActive may be toggled, but role and playerId stay as registered until
  // POST /api/users/:id/setujui, otherwise setujui/tolak would act on
  // something the registrant never sent. Also when combined with isActive.
  // Sending the current value is not a change.
  const ubahPeran = data.role !== undefined && data.role !== existing.role;
  const ubahPemain = data.playerId !== undefined && data.playerId !== (existing.playerId ?? null);
  if (belumDiverifikasi(existing) && (ubahPeran || ubahPemain)) {
    throw conflictError(PESAN_BELUM_DIVERIFIKASI);
  }
  if (ubahPeran && data.role !== ROLES.MEMBER && punyaPasswordSementaraAktif(existing, (deps && deps.now) || new Date())) {
    throw conflictError(PESAN_PASSWORD_SEMENTARA_PROMOSI);
  }
  if (typeof data.playerId === "number" && data.playerId !== existing.playerId) {
    await assertPlayerLinkable(prisma, data.playerId, targetId);
  }
  try {
    if (data.isActive !== false) {
      return await prisma.user.update({
        where: { id: targetId },
        data,
        select: PUBLIC_USER_SELECT,
      });
    }
    // Deactivating: the waiting lupa password request is closed in the same
    // transaction ('dibatalkan', rencana 2026-12-23).
    const now = (deps && deps.now) || new Date();
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetId },
        data,
        select: PUBLIC_USER_SELECT,
      });
      await batalkanPermintaanMenunggu(tx, { userId: targetId }, actor && actor.id, now);
      return user;
    }, TX_OPTIONS);
  } catch (err) {
    return rethrowUniqueConflict(err);
  }
}

/**
 * A12 (rate limit login): unlock this username after a password reset. Best
 * effort: the reset has already succeeded, so a failure here (e.g. table not
 * migrated yet) is only logged inside hapusUntukUsername. Never throws.
 */
async function bukaKunciLogin(prisma, username, deps) {
  try {
    await loginRateLimit.hapusUntukUsername(username, {
      prisma,
      ...(deps && deps.secret !== undefined ? { secret: deps.secret } : {}),
      ...(deps && deps.logger ? { logger: deps.logger } : {}),
    });
  } catch {
    // never fails the reset
  }
}

// Kept under its old name (tests and clients use it); since the staff roles
// (rencana 2026-12-27) it covers every non-member account.
const PESAN_ACAK_UNTUK_ADMIN =
  "Password acak 6 digit hanya untuk akun member. Untuk akun admin atau staf, isi password baru secara manual.";

/** A 6-digit random password is allowed only for member ('user') accounts. */
function bolehResetAcak(user) {
  return Boolean(user) && user.role === ROLES.MEMBER;
}

/**
 * Shared part of resetPassword / resetPasswordAcak. In one transaction: set
 * the hash, mustChangePassword true, tokenVersion + 1 (all sessions
 * revoked), passwordSementaraSampai (now + 48 h for a random password, NULL
 * for a manual one), and close the account's waiting lupa password request
 * ('dibatalkan'). The random variant updates only a member ('user') row
 * (conditional updateMany), so a change to admin or a staff role in between
 * gives 409.
 */
async function tulisResetPassword(prisma, actor, existing, passwordHash, acak, deps) {
  const now = (deps && deps.now) || new Date();
  const data = {
    passwordHash,
    mustChangePassword: true,
    tokenVersion: { increment: 1 },
    passwordSementaraSampai: acak ? batasPasswordSementara(now) : null,
  };
  await prisma.$transaction(async (tx) => {
    if (acak) {
      const hasil = await tx.user.updateMany({ where: { id: existing.id, role: ROLES.MEMBER }, data });
      if (!hasil || hasil.count !== 1) throw conflictError(PESAN_ACAK_UNTUK_ADMIN);
    } else {
      await tx.user.update({ where: { id: existing.id }, data, select: { id: true } });
    }
    await batalkanPermintaanMenunggu(tx, { userId: existing.id }, actor && actor.id, now);
  }, TX_OPTIONS);
  await bukaKunciLogin(prisma, existing.username, deps);
}

/** Own id 400, unknown 404. @returns {Promise<object>} the user row */
async function cariTargetReset(prisma, actor, targetId) {
  if (actor && actor.id === targetId) {
    throw validationError("Use your profile to change your own password.");
  }
  const existing = await prisma.user.findUnique({ where: { id: targetId } });
  if (!existing) {
    throw notFoundError("User not found.");
  }
  return existing;
}

/**
 * Admin sets a new password (typed by the admin). Old tokens are revoked
 * (tokenVersion + 1) and the user must change the password at next login.
 * An admin cannot reset their own password here (400): they change it
 * with POST /api/me/password, which checks the current password.
 * A missing or short password is 400 (validatePassword). Also for admin
 * accounts. No expiry (passwordSementaraSampai NULL).
 * @returns {Promise<undefined>}
 */
async function resetPassword(actor, id, password, deps) {
  const prisma = getPrisma(deps);
  const targetId = parseUserId(id);
  if (actor && actor.id === targetId) {
    throw validationError("Use your profile to change your own password.");
  }
  validatePassword(password);
  const existing = await cariTargetReset(prisma, actor, targetId);
  const passwordHash = await getHasher(deps).hash(password, BCRYPT_ROUNDS);
  await tulisResetPassword(prisma, actor, existing, passwordHash, false, deps);
  return undefined;
}

/**
 * Admin reset with { acak: true } (rencana 2026-12-23, Q2): the server makes
 * a 6-digit temporary password (buatPasswordSementara), valid 48 hours, and
 * returns it once. Only for member accounts: admin and staff (eo, keuangan,
 * pengurus) get 409 PESAN_ACAK_UNTUK_ADMIN, a 6-digit password is too weak
 * for them. deps.randomInt / deps.now are
 * injectable for tests.
 * @returns {Promise<{passwordSementara:string}>}
 */
async function resetPasswordAcak(actor, id, deps) {
  const prisma = getPrisma(deps);
  const targetId = parseUserId(id);
  const existing = await cariTargetReset(prisma, actor, targetId);
  if (!bolehResetAcak(existing)) {
    throw conflictError(PESAN_ACAK_UNTUK_ADMIN);
  }
  const passwordSementara = buatPasswordSementara(deps && deps.randomInt);
  const passwordHash = await getHasher(deps).hash(passwordSementara, BCRYPT_ROUNDS);
  await tulisResetPassword(prisma, actor, existing, passwordHash, true, deps);
  return { passwordSementara };
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_BYTES,
  MIN_USERNAME_LENGTH,
  MAX_USERNAME_LENGTH,
  BCRYPT_ROUNDS,
  PANJANG_PASSWORD_SEMENTARA,
  PUBLIC_USER_SELECT,
  USER_LIST_SELECT,
  PESAN_BELUM_DIVERIFIKASI,
  PESAN_PASSWORD_SEMENTARA_PROMOSI,
  ServiceError,
  validatePassword,
  buatPasswordSementara,
  validateUsername,
  validateRole,
  validateNewUser,
  validateUserUpdate,
  parseUserId,
  listUsers,
  toListUser,
  createUser,
  createAccountForPlayer,
  updateUser,
  resetPassword,
  resetPasswordAcak,
  PESAN_ACAK_UNTUK_ADMIN,
  bolehResetAcak,
  bukaKunciLogin,
};
