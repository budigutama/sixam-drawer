/**
 * T5: integration tests for route access control (server.js + middleware/auth.js).
 *
 * No real database: a fake Prisma client is placed in Node's require.cache for
 * services/database.js BEFORE server.js is required, so every service and the
 * auth middleware (all CommonJS) receive the fake instead of a PrismaClient.
 *
 * To add a route: append one row to ROUTES with its access level.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createRequire } from "module";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const TEST_SECRET = "dummy-jwt-secret-for-access-tests";
const DUMMY_PASSWORD = "password-dummy-123";
const DUMMY_HASH = bcrypt.hashSync(DUMMY_PASSWORD, 4);

// ---------------------------------------------------------------------------
// Dummy data
// ---------------------------------------------------------------------------
// F2 fields: playerId, mustChangePassword, tokenVersion (tokens carry tv).
const F2_DEFAULTS = { playerId: null, mustChangePassword: false, tokenVersion: 0 };
const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 2, username: "member_dummy", role: "user", isActive: true, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 3, username: "nonaktif_dummy", role: "user", isActive: false, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
  { id: 4, username: "admin_nonaktif", role: "admin", isActive: false, passwordHash: DUMMY_HASH, ...F2_DEFAULTS },
];
const sessionUser = (u) => ({
  id: u.id,
  username: u.username,
  role: u.role,
  playerId: u.playerId,
  mustChangePassword: u.mustChangePassword,
});

const PLAYERS = [
  { id: 1, nama: "Pemain 1", noHp: "080000000001", posisiDefault: "GK", skillPot: 1, isActive: true },
  { id: 2, nama: "Pemain 2", noHp: "080000000002", posisiDefault: "DEF", skillPot: 2, isActive: true },
];

const EVENT = {
  id: 1,
  judul: "Event Dummy",
  jumlahTim: 2,
  participants: [{ id: 1, playerId: 1, posisiUntukEvent: "GK", player: PLAYERS[0] }],
  assignments: [],
  teams: [],
};

// ---------------------------------------------------------------------------
// Fake Prisma: every model method resolves to a harmless default; a few are
// overridden with dummy data. Nothing touches a network or a file DB.
// ---------------------------------------------------------------------------
function findUser(where = {}) {
  const u = USERS.find((x) =>
    where.id !== undefined ? x.id === where.id : x.username === where.username,
  );
  return u ? { ...u } : null;
}

const overrides = {
  user: {
    findUnique: async ({ where }) => findUser(where),
    findMany: async () => USERS.map(({ passwordHash: _p, ...u }) => u),
    count: async () => USERS.length,
    update: async ({ where }) => findUser(where),
  },
  player: {
    findMany: async () => PLAYERS.map((p) => ({ ...p })),
    findUnique: async ({ where }) => PLAYERS.find((p) => p.id === where.id) || null,
  },
  event: {
    findUnique: async () => JSON.parse(JSON.stringify(EVENT)),
  },
  config: {
    findUnique: async () => ({ key: "main", value: JSON.stringify({ teams: 2 }) }),
  },
};

const defaultFor = (method) => {
  if (method === "findMany" || method === "groupBy") return [];
  if (method === "count") return 0;
  if (method === "findUnique" || method === "findFirst") return null;
  return {};
};

function makeModel(name) {
  return new Proxy(
    {},
    {
      get(target, method) {
        if (typeof method !== "string") return undefined;
        if (!target[method]) {
          const impl = overrides[name] && overrides[name][method];
          target[method] = vi.fn(impl || (async () => defaultFor(method)));
        }
        return target[method];
      },
    },
  );
}

const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop === "then") return undefined; // not a thenable
      if (prop === "$transaction") {
        return async (arg) =>
          Array.isArray(arg) ? Promise.all(arg) : arg(fakePrisma);
      }
      if (prop.startsWith("$")) return async () => undefined;
      if (!target[prop]) target[prop] = makeModel(prop);
      return target[prop];
    },
  },
);

// ---------------------------------------------------------------------------
// Load server.js with the fake in place
// ---------------------------------------------------------------------------
let app;
let savedSecret;

beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;

  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: fakePrisma,
    children: [],
    paths: [],
  };

  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});

  app = require("../server.js");
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------
const tokenFor = (user, secret = TEST_SECRET, opts = { expiresIn: "1h" }) =>
  jwt.sign({ sub: String(user.id), username: user.username, role: user.role, tv: user.tokenVersion ?? 0 }, secret, {
    algorithm: "HS256",
    ...opts,
  });

const TOKENS = {
  admin: () => tokenFor(USERS[0]),
  member: () => tokenFor(USERS[1]),
  inactiveMember: () => tokenFor(USERS[2]),
  inactiveAdmin: () => tokenFor(USERS[3]),
  // Signed with a different secret, claims admin
  forged: () => tokenFor(USERS[0], "wrong-secret"),
  // Member user, but token claims admin (role must come from DB)
  forgedRoleClaim: () =>
    jwt.sign({ sub: "2", username: "member_dummy", role: "admin", tv: 0 }, "wrong-secret"),
  expired: () => tokenFor(USERS[0], TEST_SECRET, { expiresIn: -10 }),
  garbage: () => "not.a.jwt",
  unknownUser: () => tokenFor({ id: 999, username: "hantu", role: "admin" }),
};

// ---------------------------------------------------------------------------
// Route table. access: "public" | "member" (any active user) | "admin"
// ---------------------------------------------------------------------------
const ROUTES = [
  // public
  { method: "post", path: "/api/login", access: "public", body: { username: "x", password: "y" } },
  { method: "get", path: "/api/config/formations", access: "public" },
  { method: "get", path: "/api/config/colors", access: "public" },
  { method: "get", path: "/api/config/positions", access: "public" },

  // member read
  { method: "get", path: "/api/me", access: "member" },
  { method: "get", path: "/api/players", access: "member" },
  { method: "get", path: "/api/players/1", access: "member" },
  { method: "get", path: "/api/players-stats", access: "member" },
  { method: "get", path: "/api/events", access: "member" },
  { method: "get", path: "/api/events/1", access: "member" },
  { method: "get", path: "/api/events/1/participants", access: "member" },
  { method: "get", path: "/api/events/1/teams", access: "member" },

  // admin only
  { method: "get", path: "/api/config", access: "admin" },
  { method: "post", path: "/api/config", access: "admin", body: { teams: 2 } },
  { method: "post", path: "/api/randomize", access: "admin" },
  { method: "post", path: "/api/players", access: "admin", body: { nama: "Pemain 3", posisiDefault: "MID", skillPot: 1 } },
  { method: "put", path: "/api/players/1", access: "admin", body: { nama: "Pemain 1" } },
  { method: "delete", path: "/api/players/1", access: "admin" },
  { method: "post", path: "/api/events", access: "admin", body: { judul: "Event Dummy" } },
  { method: "put", path: "/api/events/1", access: "admin", body: { judul: "Event Dummy" } },
  { method: "delete", path: "/api/events/1", access: "admin" },
  { method: "post", path: "/api/events/1/participants", access: "admin", body: { playerId: 1, posisiUntukEvent: "GK" } },
  { method: "put", path: "/api/events/1/participants/1", access: "admin", body: { posisiUntukEvent: "DEF" } },
  { method: "delete", path: "/api/events/1/participants/1", access: "admin" },
  { method: "post", path: "/api/events/1/randomize", access: "admin" },
  { method: "post", path: "/api/events/1/save-teams", access: "admin", body: { teams: [] } },
  { method: "get", path: "/api/users", access: "admin" },
  { method: "post", path: "/api/users", access: "admin", body: { username: "baru_dummy", password: "password-dummy-1" } },
  { method: "patch", path: "/api/users/2", access: "admin", body: { role: "user" } },
  { method: "post", path: "/api/users/2/reset-password", access: "admin", body: { password: "password-dummy-2" } },
];

function call(route, token) {
  let req = request(app)[route.method](route.path);
  if (token) req = req.set("Authorization", `Bearer ${token}`);
  if (route.body) req = req.send(route.body);
  return req;
}

const label = (r) => `${r.method.toUpperCase()} ${r.path}`;
const protectedRoutes = ROUTES.filter((r) => r.access !== "public");
const publicRoutes = ROUTES.filter((r) => r.access === "public");
const memberRoutes = ROUTES.filter((r) => r.access === "member");
const adminRoutes = ROUTES.filter((r) => r.access === "admin");

// ---------------------------------------------------------------------------
// Matrix tests
// ---------------------------------------------------------------------------
describe("public routes", () => {
  it.each(publicRoutes.map((r) => [label(r), r]))("%s without token is not 401/403", async (_l, r) => {
    const res = await call(r);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });
});

describe("protected routes reject missing / bad tokens", () => {
  const badTokens = ["forged", "forgedRoleClaim", "expired", "garbage", "unknownUser", "inactiveMember", "inactiveAdmin"];

  it.each(protectedRoutes.map((r) => [label(r), r]))("%s without token -> 401", async (_l, r) => {
    const res = await call(r);
    expect(res.status).toBe(401);
  });

  const cases = protectedRoutes.flatMap((r) => badTokens.map((t) => [label(r), t, r]));
  it.each(cases)("%s with %s token -> 401", async (_l, t, r) => {
    const res = await call(r, TOKENS[t]());
    expect(res.status).toBe(401);
  });

  it.each(protectedRoutes.map((r) => [label(r), r]))(
    "%s with malformed Authorization header -> 401",
    async (_l, r) => {
      const res = await request(app)[r.method](r.path).set("Authorization", TOKENS.admin());
      expect(res.status).toBe(401);
    },
  );
});

describe("member (role 'user') access", () => {
  it.each(memberRoutes.map((r) => [label(r), r]))("%s -> not 401/403", async (_l, r) => {
    const res = await call(r, TOKENS.member());
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it.each(adminRoutes.map((r) => [label(r), r]))("%s -> 403", async (_l, r) => {
    const res = await call(r, TOKENS.member());
    expect(res.status).toBe(403);
  });
});

describe("admin access", () => {
  it.each([...memberRoutes, ...adminRoutes].map((r) => [label(r), r]))(
    "%s -> not 401/403",
    async (_l, r) => {
      const res = await call(r, TOKENS.admin());
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
    },
  );
});

// ---------------------------------------------------------------------------
// Behaviour checks
// ---------------------------------------------------------------------------
describe("player privacy (noHp)", () => {
  it("GET /api/players for member has no noHp", async () => {
    const res = await request(app).get("/api/players").set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const p of res.body.data) expect(p).not.toHaveProperty("noHp");
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });

  it("GET /api/players for admin includes noHp", async () => {
    const res = await request(app).get("/api/players").set("Authorization", `Bearer ${TOKENS.admin()}`);
    expect(res.status).toBe(200);
    for (const p of res.body.data) expect(p).toHaveProperty("noHp");
  });

  it("GET /api/players/1 for member has no noHp", async () => {
    const res = await request(app).get("/api/players/1").set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty("noHp");
  });

  it("GET /api/events/1/participants for member has no nested noHp", async () => {
    const res = await request(app)
      .get("/api/events/1/participants")
      .set("Authorization", `Bearer ${TOKENS.member()}`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("noHp");
  });
});

describe("/api/me", () => {
  it("returns role from DB, not from the token claims", async () => {
    // Valid signature, sub=2 (member) but claims admin
    const token = jwt.sign({ sub: "2", username: "member_dummy", role: "admin", tv: 0 }, TEST_SECRET);
    const res = await request(app).get("/api/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual(sessionUser(USERS[1]));

    const res2 = await request(app).get("/api/users").set("Authorization", `Bearer ${token}`);
    expect(res2.status).toBe(403);
  });
});

describe("POST /api/login", () => {
  it("succeeds with valid credentials and returns a verifiable token", async () => {
    const res = await request(app)
      .post("/api/login")
      .send({ username: "member_dummy", password: DUMMY_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toEqual(sessionUser(USERS[1]));
    expect(res.body.user).not.toHaveProperty("passwordHash");
    const payload = jwt.verify(res.body.token, TEST_SECRET);
    expect(String(payload.sub)).toBe("2");

    const me = await request(app).get("/api/me").set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
  });

  it("inactive user -> {success:false}, no token", async () => {
    const res = await request(app)
      .post("/api/login")
      .send({ username: "nonaktif_dummy", password: DUMMY_PASSWORD });
    expect(res.body).toEqual({ success: false });
  });

  it("wrong password -> {success:false}", async () => {
    const res = await request(app).post("/api/login").send({ username: "admin_dummy", password: "salah-dummy" });
    expect(res.body).toEqual({ success: false });
  });

  it("unknown user -> {success:false}", async () => {
    const res = await request(app).post("/api/login").send({ username: "tidak_ada", password: DUMMY_PASSWORD });
    expect(res.body).toEqual({ success: false });
  });

  it("missing body -> {success:false}, not 500", async () => {
    const res = await request(app).post("/api/login");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: false });
  });
});

// ---------------------------------------------------------------------------
// Error responses: no internal error text reaches the client
// ---------------------------------------------------------------------------
describe("error responses", () => {
  const SECRET_DETAIL = "connect ECONNREFUSED db-internal-host:5432";
  const asAdmin = (req) => req.set("Authorization", `Bearer ${TOKENS.admin()}`);
  const asMember = (req) => req.set("Authorization", `Bearer ${TOKENS.member()}`);

  it.each([
    ["get", "/api/players", "player", "findMany", asMember],
    ["get", "/api/players-stats", "player", "count", asMember],
    ["get", "/api/events", "event", "findMany", asMember],
    ["get", "/api/config/colors", "teamColor", "findMany", (r) => r],
    ["post", "/api/events/1/save-teams", "teamAssignment", "deleteMany", asAdmin],
  ])("%s %s: unexpected error -> 500 generic message", async (method, path, model, fn, auth) => {
    fakePrisma[model][fn].mockRejectedValueOnce(new Error(SECRET_DETAIL));
    let req = auth(request(app)[method](path));
    if (method === "post") req = req.send({ teams: [] });
    const res = await req;
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error." });
    expect(JSON.stringify(res.body)).not.toContain("ECONNREFUSED");
  });

  it("POST /api/randomize does not send error details", async () => {
    // Dummy config has no jumlah_tim, so randomize() throws.
    const res = await asAdmin(request(app).post("/api/randomize"));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to randomize teams." });
  });

  it("Prisma P2025 on participant delete -> 404 with a safe message", async () => {
    const err = Object.assign(new Error("Record to delete does not exist. " + SECRET_DETAIL), { code: "P2025" });
    fakePrisma.eventParticipant.delete.mockRejectedValueOnce(err);
    const res = await asAdmin(request(app).delete("/api/events/1/participants/99"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Participant not found" });
  });

  it("validation messages are still sent: event not found on randomize", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(null);
    const res = await asAdmin(request(app).post("/api/events/1/randomize"));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Event not found" });
  });

  it("validation messages are still sent: GET unknown event / player", async () => {
    fakePrisma.event.findUnique.mockResolvedValueOnce(null);
    const ev = await asMember(request(app).get("/api/events/42"));
    expect(ev.status).toBe(404);
    expect(ev.body).toEqual({ error: "Event not found" });

    const pl = await asMember(request(app).get("/api/players/42"));
    expect(pl.status).toBe(404);
    expect(pl.body).toEqual({ error: "Player not found" });

    const bad = await asMember(request(app).get("/api/players/abc"));
    expect(bad.status).toBe(404);
    expect(bad.body).toEqual({ error: "Player not found" });
  });

  it("validation messages are still sent: invalid formation on create event", async () => {
    const res = await asAdmin(
      request(app).post("/api/events").send({ judul: "Event Dummy", tglEvent: "2025-01-01", jumlahTim: 2, formasi: "4-4" }),
    );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid formation format. Expected: DEF-MID-FW (e.g., "4-4-2")' });
  });

  it("validation messages are still sent: invalid player data", async () => {
    const res = await asAdmin(request(app).put("/api/players/1").send({ noHp: "123" }));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid phone number format. Must start with 08 or +62" });
  });

  it("validation messages are still sent: duplicate participant", async () => {
    fakePrisma.eventParticipant.findUnique.mockResolvedValueOnce({ id: 1 });
    const res = await asAdmin(
      request(app).post("/api/events/1/participants").send({ playerId: 1, posisiUntukEvent: "GK" }),
    );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Player is already a participant in this event" });
  });

  it("user validation errors still reach the client", async () => {
    const res = await asAdmin(request(app).post("/api/users").send({ username: "a b", password: "password-dummy-1" }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Username may only contain/);
  });
});

describe("PUT /api/players/:id partial update", () => {
  it("does not send noHp to Prisma when the body omits it", async () => {
    fakePrisma.player.update.mockClear();
    const res = await request(app)
      .put("/api/players/1")
      .set("Authorization", `Bearer ${TOKENS.admin()}`)
      .send({ skillPot: 3 });
    expect(res.status).toBe(200);
    expect(fakePrisma.player.update).toHaveBeenCalledTimes(1);
    const { data } = fakePrisma.player.update.mock.calls[0][0];
    expect(data).toEqual({ skillPot: 3 });
    expect(data).not.toHaveProperty("noHp");
  });

  it("clears noHp when the body sends an empty string", async () => {
    fakePrisma.player.update.mockClear();
    await request(app)
      .put("/api/players/1")
      .set("Authorization", `Bearer ${TOKENS.admin()}`)
      .send({ noHp: "" });
    expect(fakePrisma.player.update.mock.calls[0][0].data).toEqual({ noHp: null });
  });
});
