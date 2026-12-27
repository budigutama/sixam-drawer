/**
 * Roles
 * Values stored in the users.role column. The DB keeps 'user' for members;
 * code should always refer to ROLES.MEMBER instead of the raw string.
 * Staff roles (rencana 2026-12-27): 'eo', 'keuangan', 'pengurus'. A staff
 * account is still a member (memberOnly routes); what it may do on top is
 * decided by services/kapabilitas.js, never by comparing role strings.
 * isAdmin stays true for 'admin' only.
 */

const ROLES = Object.freeze({
  ADMIN: "admin",
  MEMBER: "user",
  EO: "eo",
  KEUANGAN: "keuangan",
  PENGURUS: "pengurus",
});

const VALID_ROLES = Object.freeze([ROLES.ADMIN, ROLES.MEMBER, ROLES.EO, ROLES.KEUANGAN, ROLES.PENGURUS]);

function isValidRole(role) {
  return VALID_ROLES.includes(role);
}

function isAdmin(user) {
  return Boolean(user) && user.role === ROLES.ADMIN;
}

module.exports = { ROLES, VALID_ROLES, isValidRole, isAdmin };
