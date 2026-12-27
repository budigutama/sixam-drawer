/**
 * Player privacy
 * Removes personal fields from player data per capability
 * (services/kapabilitas.js, rencana 2026-12-27 P4):
 * - noHp of other players: only with lihatNoHp (admin, eo, keuangan);
 * - email of other players: only with kelolaPemain (admin), the narrowest
 *   choice, since no staff role was granted contact data beyond noHp.
 * The owner sees their own noHp/email only in GET /api/me/profile.
 * Works on any nesting (player lists, event.participants[].player, ...).
 */

const { KAP, bisa } = require("./kapabilitas");

const PRIVATE_PLAYER_FIELDS = Object.freeze(["noHp", "email"]);

function stripFields(value, fields) {
  if (Array.isArray(value)) {
    return value.map((v) => stripFields(v, fields));
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (fields.includes(key)) continue;
      out[key] = stripFields(val, fields);
    }
    return out;
  }
  return value;
}

/** Strips every private field (noHp and email), at any depth. */
function stripPrivatePlayerFields(value) {
  return stripFields(value, PRIVATE_PLAYER_FIELDS);
}

/** Private fields the viewer may NOT see. */
function kolomPrivatTersembunyi(user) {
  const sembunyi = [];
  if (!bisa(user, KAP.LIHAT_NO_HP)) sembunyi.push("noHp");
  if (!bisa(user, KAP.KELOLA_PEMAIN)) sembunyi.push("email");
  return sembunyi;
}

/** Returns data with the private fields the viewer may not see removed. */
function forViewer(user, data) {
  const sembunyi = kolomPrivatTersembunyi(user);
  return sembunyi.length === 0 ? data : stripFields(data, sembunyi);
}

module.exports = { stripPrivatePlayerFields, forViewer, kolomPrivatTersembunyi, PRIVATE_PLAYER_FIELDS };
