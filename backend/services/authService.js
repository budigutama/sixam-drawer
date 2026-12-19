/**
 * Auth Service
 * Signs and verifies JWT access tokens. The secret comes only from
 * process.env.JWT_SECRET; there is deliberately no default secret.
 */

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { BCRYPT_ROUNDS, validatePassword } = require("./userService");
const { validationError, notFoundError } = require("./errors");

const TOKEN_EXPIRES_IN = "7d";
const ALGORITHM = "HS256";

class AuthConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "AuthConfigError";
  }
}

class InvalidTokenError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidTokenError";
  }
}

// Valid bcrypt hash of a random throwaway password, made once with the same
// cost as real user hashes. login() compares against it when the username is
// unknown or inactive, so those cases take as long as a wrong password and
// response time does not reveal which usernames exist.
let dummyHash = null;
function getDummyHash() {
  if (!dummyHash) {
    dummyHash = bcrypt.hashSync(crypto.randomBytes(32).toString("hex"), BCRYPT_ROUNDS);
  }
  return dummyHash;
}

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || !secret.trim()) {
    throw new AuthConfigError("JWT_SECRET is not set");
  }
  return secret;
}

/**
 * Token version of a user row (0 when the column is missing, e.g. in mocks).
 * Note: requireAuth rejects TOKENS without a `tv` claim; this helper is only
 * used for the DB side and when signing.
 */
function tokenVersionOf(value) {
  return Number.isInteger(value) ? value : 0;
}

/**
 * @param {{id:number, username:string, role:string, tokenVersion?:number}} user
 * @returns {string} signed JWT ({ sub, username, role, tv }), valid for 7 days
 */
function signToken(user, options = {}) {
  const secret = getSecret();
  if (!user || user.id === undefined || user.id === null) {
    throw new Error("signToken requires a user with an id");
  }
  return jwt.sign(
    {
      sub: String(user.id),
      username: user.username,
      role: user.role,
      tv: tokenVersionOf(user.tokenVersion),
    },
    secret,
    { algorithm: ALGORITHM, expiresIn: options.expiresIn || TOKEN_EXPIRES_IN },
  );
}

/**
 * @returns {{sub:string, username:string, role:string, tv:number, iat:number, exp:number}}
 * @throws AuthConfigError when JWT_SECRET is missing
 * @throws InvalidTokenError when the token is missing, malformed, forged or expired
 */
function verifyToken(token) {
  const secret = getSecret();
  if (!token || typeof token !== "string") {
    throw new InvalidTokenError("Token is missing");
  }
  try {
    return jwt.verify(token, secret, { algorithms: [ALGORITHM] });
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      throw new InvalidTokenError("Token has expired");
    }
    throw new InvalidTokenError("Token is invalid");
  }
}

const MENUNGGU_PERSETUJUAN_CODE = "MENUNGGU_PERSETUJUAN";
const MENUNGGU_PERSETUJUAN_MSG = "Akun Anda menunggu persetujuan admin.";

/** Self-registered account waiting for admin approval (see daftarService). */
function isMenungguPersetujuan(user) {
  return Boolean(user) && user.daftarMandiri === true && user.isActive === false && !user.disetujuiPada;
}

/**
 * Checks username/password against the users table.
 * @returns {Promise<null | {menungguPersetujuan:true} | {user:{id,username,role,playerId,mustChangePassword}, token:string}>}
 *   null when credentials are wrong or the user is inactive;
 *   { menungguPersetujuan: true } (no token) when the password is right but
 *   the self-registered account is still waiting for approval.
 * @throws AuthConfigError when JWT_SECRET is missing (checked before any DB work)
 */
async function login(username, password, deps = {}) {
  getSecret();
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    return null;
  }
  const prisma = deps.prisma || require("./database");
  const hasher = deps.bcrypt || bcrypt;

  const user = await prisma.user.findUnique({ where: { username } });
  if (user && isMenungguPersetujuan(user)) {
    // Self-registered, not approved yet. Same single bcrypt compare as every
    // other path; the status is only revealed with the right password.
    const benar = await hasher.compare(password, user.passwordHash);
    return benar ? { menungguPersetujuan: true } : null;
  }
  if (!user || !user.isActive) {
    // Same bcrypt work as a real check; the result is ignored.
    await hasher.compare(password, getDummyHash());
    return null;
  }
  const isValid = await hasher.compare(password, user.passwordHash);
  if (!isValid) {
    return null;
  }

  const token = signToken(user);
  await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });
  return { user: toSessionUser(user), token };
}

/**
 * User data sent to the client after login and from GET /api/me.
 * Never includes passwordHash or tokenVersion.
 */
function toSessionUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    playerId: user.playerId ?? null,
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}

/**
 * The logged-in user changes their own password. Checks the current password,
 * validates the new one, clears mustChangePassword and bumps tokenVersion (so
 * every older token stops working), then returns a fresh token so this
 * session stays logged in.
 * @returns {Promise<{user:object, token:string}>}
 */
async function changeOwnPassword(userId, currentPassword, newPassword, deps = {}) {
  getSecret();
  const prisma = deps.prisma || require("./database");
  const hasher = deps.bcrypt || bcrypt;

  if (typeof currentPassword !== "string" || currentPassword.length === 0) {
    throw validationError("Current password is required.");
  }
  validatePassword(newPassword);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) {
    throw notFoundError("User not found.");
  }
  const isValid = await hasher.compare(currentPassword, user.passwordHash);
  if (!isValid) {
    throw validationError("Current password is incorrect.");
  }
  if (newPassword === currentPassword) {
    throw validationError("New password must be different from the current password.");
  }

  const passwordHash = await hasher.hash(newPassword, BCRYPT_ROUNDS);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } },
  });
  return { user: toSessionUser(updated), token: signToken(updated) };
}

/**
 * Logout: bumps tokenVersion so every token of this user stops working.
 */
async function logout(userId, deps = {}) {
  const prisma = deps.prisma || require("./database");
  await prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { id: true },
  });
}

module.exports = {
  login,
  isMenungguPersetujuan,
  MENUNGGU_PERSETUJUAN_CODE,
  MENUNGGU_PERSETUJUAN_MSG,
  changeOwnPassword,
  logout,
  toSessionUser,
  tokenVersionOf,
  signToken,
  verifyToken,
  AuthConfigError,
  InvalidTokenError,
  TOKEN_EXPIRES_IN,
  getDummyHash,
};
