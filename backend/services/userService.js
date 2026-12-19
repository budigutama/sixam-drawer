/**
 * User Service
 * Admin-side user management. Validation is done in pure functions
 * (validateNewUser, validatePassword, validateUserUpdate) so it can be
 * tested without a database.
 */

const bcrypt = require("bcryptjs");
const { ROLES, VALID_ROLES, isValidRole } = require("./roles");
const { ServiceError, validationError, notFoundError, conflictError } = require("./errors");
const loginRateLimit = require("./loginRateLimitService");

const MIN_PASSWORD_LENGTH = 8;
// bcrypt only uses the first 72 bytes of the input; anything longer would be
// silently ignored, so it is rejected instead. Counted in UTF-8 bytes.
const MAX_PASSWORD_BYTES = 72;
const MIN_USERNAME_LENGTH = 3;
const MAX_USERNAME_LENGTH = 32;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const BCRYPT_ROUNDS = 10;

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

// For the admin user list: also the linked player's name and the
// self-registration state (admin only, rencana 2026-12-19).
const USER_LIST_SELECT = Object.freeze({
  ...PUBLIC_USER_SELECT,
  daftarMandiri: true,
  disetujuiPada: true,
  player: { select: { id: true, nama: true } },
});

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

/**
 * Self-registered account still waiting for admin approval (rencana
 * 2026-12-19): daftarMandiri && !isActive && disetujuiPada IS NULL.
 */
function isMenungguPersetujuan(user) {
  return Boolean(user) && user.daftarMandiri === true && user.isActive === false && !user.disetujuiPada;
}

const PESAN_MENUNGGU_PERSETUJUAN = "Akun ini menunggu persetujuan. Gunakan tombol Setujui.";

/**
 * Shape of a user in the admin list: player = { id, nama } or null,
 * daftarMandiri boolean, disetujuiPada or null, and menungguPersetujuan
 * (self-registered, inactive, never approved) for the "waiting" filter.
 */
function toListUser(user) {
  const { player, ...rest } = user;
  const daftarMandiri = rest.daftarMandiri === true;
  const disetujuiPada = rest.disetujuiPada ?? null;
  return {
    ...rest,
    playerId: rest.playerId ?? null,
    daftarMandiri,
    disetujuiPada,
    menungguPersetujuan: isMenungguPersetujuan({ ...rest, daftarMandiri, disetujuiPada }),
    player: player || null,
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
  // A waiting self-registered account is only changed through
  // POST /api/users/:id/setujui (activates user AND player, records who) or
  // POST /api/users/:id/tolak. Activating it here would leave the player
  // inactive and skip the approval record; changing role or playerId would
  // make setujui/tolak act on something the registrant never sent.
  if (isMenungguPersetujuan(existing)) {
    throw conflictError(PESAN_MENUNGGU_PERSETUJUAN);
  }
  if (typeof data.playerId === "number" && data.playerId !== existing.playerId) {
    await assertPlayerLinkable(prisma, data.playerId, targetId);
  }
  try {
    return await prisma.user.update({
      where: { id: targetId },
      data,
      select: PUBLIC_USER_SELECT,
    });
  } catch (err) {
    return rethrowUniqueConflict(err);
  }
}

/**
 * Admin sets a new password. Old tokens are revoked (tokenVersion + 1) and
 * the user must change the password at next login.
 * An admin cannot reset their own password here (400): they change it
 * with POST /api/me/password, which checks the current password.
 */
async function resetPassword(actor, id, password, deps) {
  const prisma = getPrisma(deps);
  const targetId = parseUserId(id);
  if (actor && actor.id === targetId) {
    throw validationError("Use your profile to change your own password.");
  }
  validatePassword(password);

  const existing = await prisma.user.findUnique({ where: { id: targetId } });
  if (!existing) {
    throw notFoundError("User not found.");
  }
  const passwordHash = await getHasher(deps).hash(password, BCRYPT_ROUNDS);
  await prisma.user.update({
    where: { id: targetId },
    data: { passwordHash, mustChangePassword: true, tokenVersion: { increment: 1 } },
    select: { id: true },
  });
  // A12 (rate limit login): unlock this username. Best effort: the reset has
  // already succeeded, so a failure here (e.g. table not migrated yet) is
  // only logged inside hapusUntukUsername.
  try {
    await loginRateLimit.hapusUntukUsername(existing.username, {
      prisma,
      ...(deps && deps.secret !== undefined ? { secret: deps.secret } : {}),
      ...(deps && deps.logger ? { logger: deps.logger } : {}),
    });
  } catch {
    // never fails the reset
  }
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_BYTES,
  MIN_USERNAME_LENGTH,
  MAX_USERNAME_LENGTH,
  BCRYPT_ROUNDS,
  PUBLIC_USER_SELECT,
  PESAN_MENUNGGU_PERSETUJUAN,
  ServiceError,
  isMenungguPersetujuan,
  validatePassword,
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
};
