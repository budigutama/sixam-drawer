/**
 * Auth middleware
 * requireAuth: verifies the Bearer token, then re-loads the user from the DB
 * (must still exist and be active). The role on req.user always comes from
 * the DB, never from the token, so role changes / deactivation apply at once.
 * requireRole(...roles): 403 unless req.user.role is one of roles.
 */

const authService = require("../services/authService");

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

    req.user = { id: user.id, username: user.username, role: user.role };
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

let defaultRequireAuth;
function requireAuth(req, res, next) {
  if (!defaultRequireAuth) {
    // Lazy require so tests of the factory never load the Prisma client.
    const prisma = require("../services/database");
    defaultRequireAuth = createRequireAuth({
      findUserById: (id) =>
        prisma.user.findUnique({
          where: { id },
          select: { id: true, username: true, role: true, isActive: true },
        }),
    });
  }
  return defaultRequireAuth(req, res, next);
}

module.exports = { requireAuth, requireRole, createRequireAuth, extractBearerToken };
