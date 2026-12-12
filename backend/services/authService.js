/**
 * Auth Service
 * Signs and verifies JWT access tokens. The secret comes only from
 * process.env.JWT_SECRET; there is deliberately no default secret.
 */

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { BCRYPT_ROUNDS } = require("./userService");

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
 * @param {{id:number, username:string, role:string}} user
 * @returns {string} signed JWT ({ sub, username, role }), valid for 7 days
 */
function signToken(user, options = {}) {
  const secret = getSecret();
  if (!user || user.id === undefined || user.id === null) {
    throw new Error("signToken requires a user with an id");
  }
  return jwt.sign(
    { sub: String(user.id), username: user.username, role: user.role },
    secret,
    { algorithm: ALGORITHM, expiresIn: options.expiresIn || TOKEN_EXPIRES_IN },
  );
}

/**
 * @returns {{sub:string, username:string, role:string, iat:number, exp:number}}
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
 * @returns {Promise<null | {user:{id,username,role}, token:string}>}
 *   null when credentials are wrong or the user is inactive.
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

  const publicUser = { id: user.id, username: user.username, role: user.role };
  const token = signToken(publicUser);
  await prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });
  return { user: publicUser, token };
}

module.exports = {
  login,
  signToken,
  verifyToken,
  AuthConfigError,
  InvalidTokenError,
  TOKEN_EXPIRES_IN,
  getDummyHash,
};
