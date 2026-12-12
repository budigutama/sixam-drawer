/**
 * User Service
 * Admin-side user management. Validation is done in pure functions
 * (validateNewUser, validatePassword, validateUserUpdate) so it can be
 * tested without a database.
 */

const bcrypt = require("bcryptjs");
const { ROLES, VALID_ROLES, isValidRole } = require("./roles");

const MIN_PASSWORD_LENGTH = 8;
const BCRYPT_ROUNDS = 10;

// Never select passwordHash when returning users.
const PUBLIC_USER_SELECT = Object.freeze({
  id: true,
  username: true,
  role: true,
  isActive: true,
  createdAt: true,
  lastLogin: true,
});

class ServiceError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ServiceError";
    this.status = status;
  }
}

const validationError = (msg) => new ServiceError(msg, 400);
const notFoundError = (msg) => new ServiceError(msg, 404);
const conflictError = (msg) => new ServiceError(msg, 409);

function validatePassword(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw validationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  return password;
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
  if (typeof username !== "string" || username.trim().length === 0) {
    throw validationError("Username is required.");
  }
  validatePassword(password);
  const finalRole = role === undefined ? ROLES.MEMBER : validateRole(role);
  return { username: username.trim(), password, role: finalRole };
}

/**
 * @param {number} actorId  id of the admin making the change
 * @param {number} targetId id of the user being changed
 * @param {{isActive?:boolean, role?:string}} patch
 * @returns {{isActive?:boolean, role?:string}} data for prisma update
 */
function validateUserUpdate(actorId, targetId, patch) {
  const { isActive, role } = patch || {};
  const data = {};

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
    throw validationError("Nothing to update. Provide isActive and/or role.");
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

function getPrisma() {
  return require("./database");
}

async function listUsers() {
  return getPrisma().user.findMany({
    select: PUBLIC_USER_SELECT,
    orderBy: { username: "asc" },
  });
}

async function createUser(input) {
  const prisma = getPrisma();
  const { username, password, role } = validateNewUser(input);

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    throw conflictError("Username is already taken.");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    return await prisma.user.create({
      data: { username, passwordHash, role },
      select: PUBLIC_USER_SELECT,
    });
  } catch (err) {
    if (err && err.code === "P2002") {
      throw conflictError("Username is already taken.");
    }
    throw err;
  }
}

async function updateUser(actor, id, patch) {
  const prisma = getPrisma();
  const targetId = parseUserId(id);
  const data = validateUserUpdate(actor.id, targetId, patch);

  const existing = await prisma.user.findUnique({ where: { id: targetId } });
  if (!existing) {
    throw notFoundError("User not found.");
  }
  return prisma.user.update({
    where: { id: targetId },
    data,
    select: PUBLIC_USER_SELECT,
  });
}

async function resetPassword(id, password) {
  const prisma = getPrisma();
  const targetId = parseUserId(id);
  validatePassword(password);

  const existing = await prisma.user.findUnique({ where: { id: targetId } });
  if (!existing) {
    throw notFoundError("User not found.");
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await prisma.user.update({ where: { id: targetId }, data: { passwordHash } });
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  ServiceError,
  validatePassword,
  validateRole,
  validateNewUser,
  validateUserUpdate,
  parseUserId,
  listUsers,
  createUser,
  updateUser,
  resetPassword,
};
