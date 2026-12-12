/**
 * Roles
 * Values stored in the users.role column. The DB keeps 'user' for members;
 * code should always refer to ROLES.MEMBER instead of the raw string.
 */

const ROLES = Object.freeze({
  ADMIN: "admin",
  MEMBER: "user",
});

const VALID_ROLES = Object.freeze([ROLES.ADMIN, ROLES.MEMBER]);

function isValidRole(role) {
  return VALID_ROLES.includes(role);
}

function isAdmin(user) {
  return Boolean(user) && user.role === ROLES.ADMIN;
}

module.exports = { ROLES, VALID_ROLES, isValidRole, isAdmin };
