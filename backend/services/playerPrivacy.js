/**
 * Player privacy
 * Removes personal fields (noHp, email) from player data for non-admin callers.
 * The owner sees their own noHp/email only in GET /api/me/profile.
 * Works on any nesting (player lists, event.participants[].player, ...).
 */

const { isAdmin } = require("./roles");

const PRIVATE_PLAYER_FIELDS = Object.freeze(["noHp", "email"]);

function stripPrivatePlayerFields(value) {
  if (Array.isArray(value)) {
    return value.map(stripPrivatePlayerFields);
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (PRIVATE_PLAYER_FIELDS.includes(key)) continue;
      out[key] = stripPrivatePlayerFields(val);
    }
    return out;
  }
  return value;
}

/** Returns data unchanged for admins, stripped otherwise. */
function forViewer(user, data) {
  return isAdmin(user) ? data : stripPrivatePlayerFields(data);
}

module.exports = { stripPrivatePlayerFields, forViewer, PRIVATE_PLAYER_FIELDS };
