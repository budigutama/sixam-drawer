/**
 * Auth Service
 * Signs and verifies JWT access tokens. The secret comes only from
 * process.env.JWT_SECRET; there is deliberately no default secret.
 */

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { BCRYPT_ROUNDS, validatePassword } = require("./userService");
const { validationError, notFoundError, TX_OPTIONS } = require("./errors");
const {
  PESAN_PASSWORD_SEMENTARA_KEDALUWARSA,
  passwordSementaraKedaluwarsa,
  batalkanPermintaanMenunggu,
} = require("./permintaanResetPassword");
const { belumDiverifikasi, klaimMenunggu, PESAN_KLAIM_MENUNGGU, KODE_KLAIM_MENUNGGU } = require("./statusAkun");
const { kapabilitasUntuk } = require("./kapabilitas");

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

/**
 * Checks username/password against the users table.
 * Unverified self-registered accounts (active, not verified yet) log in like
 * any other account; what they may not do is checked per action
 * (statusAkun.assertTerverifikasi).
 * A 6-digit temporary password (users.password_sementara_sampai set) only
 * works until it expires (48 h, rencana 2026-12-23). Checked only AFTER the
 * password matched, so a wrong password never learns about the expiry.
 * A claim account waiting for approval (statusAkun.klaimMenunggu, rencana
 * 2026-12-28 K3) gets no token: { menungguPersetujuan, pesan, code }. Also
 * checked only AFTER the password matched (and after the same bcrypt work as
 * every other attempt), so only somebody who already knows the password,
 * i.e. the claimant, learns that the claim is waiting; a wrong password gets
 * the same null as any other failure.
 * @returns {Promise<null | {kedaluwarsa:true, pesan:string} |
 *   {menungguPersetujuan:true, pesan:string, code:string} |
 *   {user:{id,username,role,playerId,mustChangePassword,terverifikasi}, token:string}>}
 *   null when credentials are wrong or the user is inactive;
 *   { kedaluwarsa, pesan } (no token) when the password is right but an
 *   expired temporary password. Both are failed attempts for the caller.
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
  if (!user || !user.isActive) {
    // Same bcrypt work as a real check; the result is ignored.
    await hasher.compare(password, getDummyHash());
    return null;
  }
  const isValid = await hasher.compare(password, user.passwordHash);
  if (!isValid) {
    return null;
  }
  if (klaimMenunggu(user)) {
    return { menungguPersetujuan: true, pesan: PESAN_KLAIM_MENUNGGU, code: KODE_KLAIM_MENUNGGU };
  }
  if (passwordSementaraKedaluwarsa(user.passwordSementaraSampai, deps.now || new Date())) {
    return { kedaluwarsa: true, pesan: PESAN_PASSWORD_SEMENTARA_KEDALUWARSA };
  }

  const token = signToken(user);
  await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });
  return { user: toSessionUser(user), token };
}

/**
 * Pure. true only when the row positively proves verification: an account
 * made by an admin (daftarMandiri false) or a self-registered one an admin
 * has verified (disetujuiPada set). Fail-closed: a row without the
 * daftarMandiri column loaded (or any other value) gives false.
 */
function sudahTerverifikasi(user) {
  if (!user) return false;
  if (user.daftarMandiri === false) return true;
  return user.daftarMandiri === true && !belumDiverifikasi(user);
}

/**
 * User data sent to the client after login and from GET /api/me.
 * Never includes passwordHash or tokenVersion. `terverifikasi` is a derived
 * boolean (sudahTerverifikasi: false for a self-registered account an admin
 * has not verified yet, and for a row without the verification columns);
 * the columns daftarMandiri / disetujui* themselves stay admin-only.
 * `kapabilitas` is derived from role (services/kapabilitas.js, sorted array,
 * [] for members). It is only a hint for the client: the server always
 * recomputes it from req.user.role, never trusts this array.
 */
function toSessionUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    playerId: user.playerId ?? null,
    mustChangePassword: Boolean(user.mustChangePassword),
    terverifikasi: sudahTerverifikasi(user),
    kapabilitas: kapabilitasUntuk(user),
  };
}

/**
 * The logged-in user changes their own password. Checks the current password,
 * validates the new one, clears mustChangePassword and bumps tokenVersion (so
 * every older token stops working), then returns a fresh token so this
 * session stays logged in. A temporary password expiry is cleared and a
 * waiting lupa password request is closed ('dibatalkan', by the user
 * themself) in the same transaction (rencana 2026-12-23).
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
  const now = deps.now || new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 }, passwordSementaraSampai: null },
    });
    await batalkanPermintaanMenunggu(tx, { userId: user.id }, user.id, now);
    return row;
  }, TX_OPTIONS);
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
  changeOwnPassword,
  logout,
  toSessionUser,
  sudahTerverifikasi,
  tokenVersionOf,
  signToken,
  verifyToken,
  AuthConfigError,
  InvalidTokenError,
  TOKEN_EXPIRES_IN,
  getDummyHash,
};
