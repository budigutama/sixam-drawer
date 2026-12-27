import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import authMiddleware from "../middleware/auth";
import authService from "../services/authService";

const { createRequireAuth, requireRole, extractBearerToken } = authMiddleware;
const TEST_SECRET = "test-secret-for-vitest-only";

function mockRes() {
  const res = { statusCode: 200, body: undefined };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

async function run(mw, headers = {}, extraReq = {}) {
  const req = { headers, ...extraReq };
  const res = mockRes();
  const next = vi.fn();
  await mw(req, res, next);
  return { req, res, next };
}

let savedSecret;
beforeEach(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
});
afterEach(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

describe("extractBearerToken", () => {
  it("parses Bearer headers only", () => {
    expect(extractBearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(extractBearerToken("bearer abc")).toBe("abc");
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken("Bearer")).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });
});

describe("requireAuth", () => {
  const dbUser = { id: 5, username: "dummy_member", role: "user", isActive: true, daftarMandiri: false };
  const auth = (user) => createRequireAuth({ findUserById: async () => user });
  const bearer = (u = dbUser) => ({ authorization: `Bearer ${authService.signToken(u)}` });

  it("401 without a token", async () => {
    const { res, next } = await run(auth(dbUser));
    expect(res.statusCode).toBe(401);
    expect(res.body).toHaveProperty("error");
    expect(next).not.toHaveBeenCalled();
  });

  it("401 with an invalid token", async () => {
    const { res, next } = await run(auth(dbUser), { authorization: "Bearer nope" });
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("sets req.user from the DB and calls next", async () => {
    const { req, next } = await run(auth(dbUser), bearer());
    expect(next).toHaveBeenCalledOnce();
    expect(req.user).toEqual({
      id: 5,
      username: "dummy_member",
      role: "user",
      playerId: null,
      mustChangePassword: false,
      terverifikasi: true,
      kapabilitas: [],
    });
  });

  it("uses the role from the DB, not from the token", async () => {
    const tokenClaimsAdmin = bearer({ ...dbUser, role: "admin" });
    const { req } = await run(auth(dbUser), tokenClaimsAdmin);
    expect(req.user.role).toBe("user");
  });

  it("401 when the user was deleted or deactivated", async () => {
    for (const u of [null, { ...dbUser, isActive: false }]) {
      const { res, next } = await run(auth(u), bearer());
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("500 (and logs) when JWT_SECRET is missing", async () => {
    const headers = bearer();
    delete process.env.JWT_SECRET;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { res, next } = await run(auth(dbUser), headers);
    expect(res.statusCode).toBe(500);
    expect(res.body).toHaveProperty("error");
    expect(spy).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});

describe("requireRole", () => {
  it("403 when role is not allowed", async () => {
    const { res, next } = await run(requireRole("admin"), {}, { user: { id: 1, role: "user" } });
    expect(res.statusCode).toBe(403);
    expect(res.body).toHaveProperty("error");
    expect(next).not.toHaveBeenCalled();
  });

  it("passes when role is allowed", async () => {
    const { next } = await run(requireRole("admin"), {}, { user: { id: 1, role: "admin" } });
    expect(next).toHaveBeenCalledOnce();
  });

  it("401 when there is no req.user", async () => {
    const { res } = await run(requireRole("admin"));
    expect(res.statusCode).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// F2: tokenVersion (tv) and mustChangePassword
// ---------------------------------------------------------------------------
import jwt from "jsonwebtoken";
import express from "express";
import request from "supertest";

const { isAllowedWhilePasswordChangeRequired, requestPath, MUST_CHANGE_PASSWORD_ALLOWED } = authMiddleware;

describe("requireAuth: token version (tv)", () => {
  const dbUser = { id: 5, username: "dummy_member", role: "user", isActive: true, tokenVersion: 3 };
  const auth = createRequireAuth({ findUserById: async () => dbUser });
  const headerFor = (claims) => ({
    authorization: `Bearer ${jwt.sign({ sub: "5", username: "dummy_member", role: "user", ...claims }, TEST_SECRET)}`,
  });

  it("passes when tv equals tokenVersion in the DB", async () => {
    const { next } = await run(auth, headerFor({ tv: 3 }));
    expect(next).toHaveBeenCalledOnce();
  });

  it("401 when tv is older or newer than the DB tokenVersion", async () => {
    for (const tv of [0, 2, 4]) {
      const { res, next } = await run(auth, headerFor({ tv }));
      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: "Invalid or expired token." });
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("401 for a token without a tv claim (pre-F2 token), even when tokenVersion is 0", async () => {
    const fresh = createRequireAuth({ findUserById: async () => ({ ...dbUser, tokenVersion: 0 }) });
    const { res, next } = await run(fresh, headerFor({}));
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("401 when tv is not an integer", async () => {
    for (const tv of ["3", null, 3.5]) {
      const { res } = await run(auth, headerFor({ tv }));
      expect(res.statusCode).toBe(401);
    }
  });

  it("signToken embeds the user's tokenVersion as tv", () => {
    const token = authService.signToken({ ...dbUser, tokenVersion: 7 });
    expect(authService.verifyToken(token).tv).toBe(7);
  });
});

describe("isAllowedWhilePasswordChangeRequired / requestPath", () => {
  it("allows exactly GET /api/me, POST /api/me/password, POST /api/logout", () => {
    expect(MUST_CHANGE_PASSWORD_ALLOWED).toEqual(["GET /api/me", "POST /api/me/password", "POST /api/logout"]);
    expect(isAllowedWhilePasswordChangeRequired("GET", "/api/me")).toBe(true);
    expect(isAllowedWhilePasswordChangeRequired("post", "/api/me/password")).toBe(true);
    expect(isAllowedWhilePasswordChangeRequired("POST", "/api/logout")).toBe(true);
  });

  it("blocks everything else", () => {
    expect(isAllowedWhilePasswordChangeRequired("GET", "/api/me/profile")).toBe(false);
    expect(isAllowedWhilePasswordChangeRequired("POST", "/api/me")).toBe(false);
    expect(isAllowedWhilePasswordChangeRequired("GET", "/api/me/password")).toBe(false);
    expect(isAllowedWhilePasswordChangeRequired("GET", "/api/players")).toBe(false);
    expect(isAllowedWhilePasswordChangeRequired("GET", "/api/logout")).toBe(false);
  });

  it("requestPath strips query string and trailing slash and lower-cases", () => {
    expect(requestPath({ originalUrl: "/api/me?x=1" })).toBe("/api/me");
    expect(requestPath({ originalUrl: "/API/Me/" })).toBe("/api/me");
    expect(requestPath({ baseUrl: "", path: "/api/logout" })).toBe("/api/logout");
  });
});

describe("requireAuth: mustChangePassword (real Express routing)", () => {
  const mustChange = { id: 5, username: "dummy_member", role: "user", isActive: true, mustChangePassword: true, tokenVersion: 0, daftarMandiri: false };
  const normal = { ...mustChange, mustChangePassword: false };

  function makeApp(user) {
    const app = express();
    const auth = createRequireAuth({ findUserById: async () => user });
    const ok = (req, res) => res.json({ ok: true, user: req.user });
    app.get("/api/me", auth, ok);
    app.post("/api/me/password", auth, ok);
    app.post("/api/logout", auth, ok);
    app.get("/api/me/profile", auth, ok);
    app.get("/api/players", auth, ok);
    app.delete("/api/players/:id", auth, requireRole("admin"), ok);
    return app;
  }
  const token = () => authService.signToken(mustChange);

  it.each([
    ["get", "/api/me"],
    ["get", "/api/me?x=1"],
    ["get", "/api/me/"],
    ["post", "/api/me/password"],
    ["post", "/api/logout"],
  ])("%s %s is allowed", async (method, path) => {
    const res = await request(makeApp(mustChange))[method](path).set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(200);
    expect(res.body.user.mustChangePassword).toBe(true);
  });

  it.each([
    ["get", "/api/me/profile"],
    ["get", "/api/players"],
    ["delete", "/api/players/1"],
  ])("%s %s -> 403 MUST_CHANGE_PASSWORD", async (method, path) => {
    const res = await request(makeApp(mustChange))[method](path).set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Password must be changed.", code: "MUST_CHANGE_PASSWORD" });
  });

  it("without mustChangePassword the same routes pass", async () => {
    const res = await request(makeApp(normal)).get("/api/players").set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: 5,
      username: "dummy_member",
      role: "user",
      playerId: null,
      mustChangePassword: false,
      terverifikasi: true,
      kapabilitas: [],
    });
  });
});
