/**
 * Global error handler in server.js (temuan penguji T3 dokumentasi):
 * errors that no route handles itself (express.json() failures, route
 * parameter decode failures) must answer JSON { error } with a fixed message,
 * never Express's default HTML page with a stack trace. Routes that handle
 * their own errors, static files and the SPA fallback must not change.
 * server.js is loaded with a fake Prisma in require.cache (same technique as
 * accessControl.test.js). No database, no network. All data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createRequire } from "module";
import path from "path";
import { fileURLToPath } from "url";
import request from "supertest";

const require = createRequire(import.meta.url);

const fakePrisma = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop === "$transaction") return async (fn) => (Array.isArray(fn) ? Promise.all(fn) : fn(fakePrisma));
      // Login rate limit: upsert returns no locked row, deletes touch 0 rows.
      if (prop === "$queryRaw") return async () => [];
      if (prop === "$executeRaw") return async () => 0;
      if (prop.startsWith("$")) return async () => [];
      if (!target[prop]) {
        target[prop] = new Proxy(
          {},
          {
            get(_t, method) {
              return async (args) => {
                if (prop === "user" && method === "findUnique") {
                  const id = args && args.where && args.where.id;
                  return id === ADMIN.id ? { ...ADMIN } : null;
                }
                if (method === "findMany") return [];
                if (method === "count") return 1;
                if (method === "findUnique" || method === "findFirst") return null;
                return {};
              };
            },
          },
        );
      }
      return target[prop];
    },
  },
);
{
  const dbPath = require.resolve("../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };
}

const jwt = require("jsonwebtoken");
const TEST_SECRET = "dummy-jwt-secret-for-error-handler";
const ADMIN = {
  id: 1,
  username: "admin_dummy",
  role: "admin",
  playerId: null,
  isActive: true,
  passwordHash: "x",
  mustChangePassword: false,
  tokenVersion: 0,
};
const adminToken = () =>
  jwt.sign({ sub: String(ADMIN.id), username: ADMIN.username, role: ADMIN.role, tv: 0 }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
  });

const BACKEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** JSON { error } only, no stack frames, no file paths, no internal message. */
function expectCleanJsonError(res, status, message) {
  expect(res.status).toBe(status);
  expect(res.headers["content-type"]).toMatch(/application\/json/);
  expect(res.body).toEqual({ error: message });
  const text = res.text;
  expect(text).not.toMatch(/at /);
  expect(text).not.toMatch(/<pre>|<html|<!DOCTYPE/i);
  expect(text).not.toContain(BACKEND_DIR);
  expect(text).not.toMatch(/node_modules|\.js:\d+|[A-Za-z]:\\|\/backend\//);
  expect(text).not.toMatch(/Unexpected|SyntaxError|URIError|Failed to decode|stack/);
}

let app;
let savedSecret;
let errorSpy;
beforeAll(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  app = require("../server.js");
  expect(require("../services/database.js")).toBe(fakePrisma);
});

afterAll(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
  vi.restoreAllMocks();
});

describe("malformed JSON body -> 400 JSON", () => {
  it.each([
    ['{"url":'],
    ["{bukan json}"],
    ["[1, 2"],
    ['{"a": 1,}'],
  ])("public route POST /api/login with %s", async (body) => {
    const res = await request(app).post("/api/login").set("Content-Type", "application/json").send(body);
    expectCleanJsonError(res, 400, "Invalid JSON body.");
  });

  it("admin route POST /api/events/1/dokumentasi (with token)", async () => {
    const res = await request(app)
      .post("/api/events/1/dokumentasi")
      .set("Authorization", `Bearer ${adminToken()}`)
      .set("Content-Type", "application/json")
      .send('{"url":');
    expectCleanJsonError(res, 400, "Invalid JSON body.");
  });

  it("PUT without a token: still 400 JSON (body is parsed before auth)", async () => {
    const res = await request(app)
      .put("/api/events/1/dokumentasi/2")
      .set("Content-Type", "application/json")
      .send('{"judul":');
    expectCleanJsonError(res, 400, "Invalid JSON body.");
  });

  it("is not logged as a server error", async () => {
    errorSpy.mockClear();
    await request(app).post("/api/login").set("Content-Type", "application/json").send('{"x":');
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("other body-parser errors", () => {
  it("body over the express.json() limit -> 413 JSON", async () => {
    const big = JSON.stringify({ url: "https://a.example.com/", judul: "x".repeat(200 * 1024) });
    const res = await request(app).post("/api/login").set("Content-Type", "application/json").send(big);
    expectCleanJsonError(res, 413, "Request body too large.");
  });

  it("unsupported charset -> 415 JSON", async () => {
    const res = await request(app)
      .post("/api/login")
      .set("Content-Type", "application/json; charset=x-tidak-ada")
      .send('{"username":"a"}');
    expectCleanJsonError(res, 415, "Invalid request data.");
  });
});

describe("route parameter that cannot be decoded -> 400 JSON", () => {
  it.each([
    ["GET", "/api/events/%E0%A4%A/dokumentasi"],
    ["GET", "/api/events/%/dokumentasi"],
    ["GET", "/api/events/1/dokumentasi/%E0%A4%A"],
    ["DELETE", "/api/events/1/dokumentasi/%ZZ"],
    ["GET", "/api/events/%E0%A4%A"],
    ["GET", "/api/players/%C0"],
  ])("%s %s without a token", async (method, url) => {
    const res = await request(app)[method.toLowerCase()](url);
    expectCleanJsonError(res, 400, "Invalid request data.");
  });

  it("with an admin token", async () => {
    const res = await request(app)
      .get("/api/events/%E0%A4%A/dokumentasi")
      .set("Authorization", `Bearer ${adminToken()}`);
    expectCleanJsonError(res, 400, "Invalid request data.");
  });
});

describe("unchanged behavior", () => {
  it("unknown API path: 404 JSON from the /api catch-all", async () => {
    const res = await request(app).get("/api/tidak-ada");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found." });
  });

  it("route with its own error handling: POST /api/login with an empty object", async () => {
    const res = await request(app).post("/api/login").send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: false });
  });

  it("service validation error keeps its own message (400 url invalid)", async () => {
    const { MSG } = require("../services/dokumentasiService.js");
    const res = await request(app)
      .post("/api/events/1/dokumentasi")
      .set("Authorization", `Bearer ${adminToken()}`)
      .send({ url: "http://bukan-https.example.com/" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: MSG.URL_INVALID });
  });

  it("auth still answers 401 JSON for a valid JSON body without a token", async () => {
    const res = await request(app).post("/api/events/1/dokumentasi").send({ url: "https://a.example.com/" });
    expect(res.status).toBe(401);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
  });

  it("valid id in the URL is not affected by the decode handler (404 JSON from the service)", async () => {
    const res = await request(app).get("/api/events/99/dokumentasi").set("Authorization", `Bearer ${adminToken()}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Event not found" });
  });

  it("static file is served", async () => {
    const res = await request(app).get("/index.html");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
  });

  it.each(["/", "/events/1/dokumentasi", "/profile", "/%E0%A4%A"])("SPA fallback %s -> index.html", async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
  });
});
