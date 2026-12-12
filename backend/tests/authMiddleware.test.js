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
  const dbUser = { id: 5, username: "dummy_member", role: "user", isActive: true };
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
    expect(req.user).toEqual({ id: 5, username: "dummy_member", role: "user" });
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
