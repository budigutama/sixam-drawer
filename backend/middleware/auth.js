/**
 * Auth middleware
 * requireAuth: verifies the Bearer token, then re-loads the user from the DB
 * (must still exist and be active). The role on req.user always comes from
 * the DB, never from the token, so role changes / deactivation apply at once.
 * The token's `tv` claim must exist and equal users.token_version (bumped on logout and
 * password change/reset), otherwise 401. While users.must_change_password is
 * set, only the routes in MUST_CHANGE_PASSWORD_ALLOWED are let through; every
 * other protected route answers 403 { error, code: "MUST_CHANGE_PASSWORD" }.
 * A claim account waiting for approval (statusAkun.klaimMenunggu) is
 * refused with 401 { error, code: "KLAIM_MENUNGGU_PERSETUJUAN" }.
 * requireRole(...roles): 403 unless req.user.role is one of roles.
 * requireKapabilitas(kap): 403 unless the role of req.user (re-read from the
 * DB by requireAuth) grants kap (services/kapabilitas.js). An unknown kap
 * throws when the route is set up, so a typo fails on boot.
 */

const authService = require("../services/authService");
const kapabilitas = require("../services/kapabilitas");
const { klaimMenunggu, PESAN_KLAIM_MENUNGGU, KODE_KLAIM_MENUNGGU } = require("../services/statusAkun");

const MUST_CHANGE_PASSWORD_CODE = "MUST_CHANGE_PASSWORD";
const MUST_CHANGE_PASSWORD_ALLOWED = Object.freeze([
  "GET /api/me",
  "POST /api/me/password",
  "POST /api/logout",
]);

/** Full request path without query string or trailing slash, lower-cased. */
function requestPath(req) {
  const raw = req.originalUrl || `${req.baseUrl || ""}${req.path || req.url || ""}`;
  const path = String(raw).split("?")[0].replace(/\/+$/, "") || "/";
  return path.toLowerCase();
}

function isAllowedWhilePasswordChangeRequired(method, path) {
  return MUST_CHANGE_PASSWORD_ALLOWED.includes(`${String(method).toUpperCase()} ${path}`);
}

function extractBearerToken(header) {
  if (!header || typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}

/**
 * @param {{ findUserById: (id:number) => Promise<object|null> }} deps
 */
function createRequireAuth({ findUserById }) {
  return async function requireAuth(req, res, next) {
    const token = extractBearerToken(req.headers && req.headers.authorization);
    if (!token) {
      return res.status(401).json({ error: "Authentication required." });
    }

    let payload;
    try {
      payload = authService.verifyToken(token);
    } catch (err) {
      if (err instanceof authService.AuthConfigError) {
        console.error("Auth misconfiguration:", err.message);
        return res.status(500).json({ error: "Server auth is not configured." });
      }
      return res.status(401).json({ error: "Invalid or expired token." });
    }

    const id = Number.parseInt(payload.sub, 10);
    if (!Number.isInteger(id)) {
      return res.status(401).json({ error: "Invalid or expired token." });
    }

    let user;
    try {
      user = await findUserById(id);
    } catch (err) {
      console.error("Auth user lookup failed:", err);
      return res.status(500).json({ error: "Server error." });
    }

    if (!user || !user.isActive) {
      return res.status(401).json({ error: "User is not active or no longer exists." });
    }

    // A claim account waiting for approval never gets a token from login
    // (rencana 2026-12-28, K3); refuse one anyway (defence in depth).
    if (klaimMenunggu(user)) {
      return res.status(401).json({ error: PESAN_KLAIM_MENUNGGU, code: KODE_KLAIM_MENUNGGU });
    }

    // Tokens without a `tv` claim (issued before F2) are rejected: the user
    // logs in once more. A different tv means the token was revoked by
    // logout or a password change/reset.
    if (!Number.isInteger(payload.tv) || payload.tv !== authService.tokenVersionOf(user.tokenVersion)) {
      return res.status(401).json({ error: "Invalid or expired token." });
    }

    req.user = authService.toSessionUser(user);

    if (req.user.mustChangePassword && !isAllowedWhilePasswordChangeRequired(req.method, requestPath(req))) {
      return res.status(403).json({
        error: "Password must be changed.",
        code: MUST_CHANGE_PASSWORD_CODE,
      });
    }
    return next();
  };
}

function requireRole(...roles) {
  return function checkRole(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required." });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "You do not have permission to perform this action." });
    }
    return next();
  };
}

function requireKapabilitas(kap) {
  if (!kapabilitas.isKapabilitasDikenal(kap)) {
    throw new Error(`Unknown kapabilitas: ${String(kap)}`);
  }
  return function checkKapabilitas(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required." });
    }
    if (!kapabilitas.bisa(req.user, kap)) {
      return res.status(403).json({ error: "You do not have permission to perform this action." });
    }
    return next();
  };
}

let defaultRequireAuth;
function requireAuth(req, res, next) {
  if (!defaultRequireAuth) {
    // Lazy require so tests of the factory never load the Prisma client.
    const prisma = require("../services/database");
    defaultRequireAuth = createRequireAuth({
      findUserById: (id) =>
        prisma.user.findUnique({
          where: { id },
          select: {
            id: true,
            username: true,
            role: true,
            isActive: true,
            playerId: true,
            mustChangePassword: true,
            tokenVersion: true,
            // For req.user.terverifikasi (statusAkun), read fresh per request.
            daftarMandiri: true,
            disetujuiPada: true,
            // Claim waiting for approval -> 401 (statusAkun.klaimMenunggu).
            klaimPemain: true,
          },
        }),
    });
  }
  return defaultRequireAuth(req, res, next);
}

module.exports = {
  requireAuth,
  requireRole,
  requireKapabilitas,
  createRequireAuth,
  extractBearerToken,
  isAllowedWhilePasswordChangeRequired,
  requestPath,
  MUST_CHANGE_PASSWORD_CODE,
  MUST_CHANGE_PASSWORD_ALLOWED,
};
