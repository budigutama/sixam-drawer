/**
 * Seeded users (initDatabase in server.js and prisma/seed.js) must be
 * created with mustChangePassword=true. No real database: fakes are placed
 * in Node's require.cache before the modules are loaded.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);

const SEED_ENV = {
  SEED_ADMIN_PASSWORD: "password-dummy-admin-1",
  SEED_USER_PASSWORD: "password-dummy-user-1",
};
let savedEnv;

function putInCache(resolvedPath, exports) {
  require.cache[resolvedPath] = {
    id: resolvedPath,
    filename: resolvedPath,
    loaded: true,
    exports,
    children: [],
    paths: [],
  };
}

// Model proxy: every method is a vi.fn with a harmless default.
function makeFakePrisma(overrides = {}) {
  const models = {};
  return new Proxy(
    {},
    {
      get(target, prop) {
        if (typeof prop !== "string" || prop === "then") return undefined;
        if (prop.startsWith("$")) {
          if (!target[prop]) target[prop] = vi.fn(async () => undefined);
          return target[prop];
        }
        if (!models[prop]) {
          const impl = overrides[prop] || {};
          models[prop] = new Proxy(
            {},
            {
              get(m, method) {
                if (typeof method !== "string") return undefined;
                if (!m[method]) {
                  m[method] = vi.fn(
                    impl[method] ||
                      (async () => (method === "findMany" ? [] : method === "count" ? 0 : null)),
                  );
                }
                return m[method];
              },
            },
          );
        }
        return models[prop];
      },
    },
  );
}

beforeAll(() => {
  savedEnv = {};
  for (const [k, v] of Object.entries(SEED_ENV)) {
    savedEnv[k] = process.env[k];
    process.env[k] = v;
  }
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterAll(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.restoreAllMocks();
});

describe("initDatabase (server.js)", () => {
  it("seeds admin and user with mustChangePassword=true when the users table is empty", async () => {
    const fakePrisma = makeFakePrisma({
      user: { count: async () => 0, create: async ({ data }) => ({ id: 1, ...data }) },
    });
    putInCache(require.resolve("../services/database.js"), fakePrisma);

    require("../server.js");

    await vi.waitFor(() => expect(fakePrisma.user.create).toHaveBeenCalledTimes(2), { timeout: 5000 });
    const created = fakePrisma.user.create.mock.calls.map(([arg]) => arg.data);
    expect(created.map((d) => d.username).sort()).toEqual(["admin", "user"]);
    for (const data of created) {
      expect(data.mustChangePassword).toBe(true);
      expect(data.passwordHash).not.toBe(SEED_ENV.SEED_ADMIN_PASSWORD);
      expect(data.passwordHash).not.toBe(SEED_ENV.SEED_USER_PASSWORD);
    }
  });
});

describe("prisma/seed.js", () => {
  it("creates seeded users with mustChangePassword=true", async () => {
    const fakePrisma = makeFakePrisma({
      user: { upsert: async ({ create }) => ({ id: 1, ...create }) },
    });
    putInCache(require.resolve("@prisma/client"), {
      PrismaClient: function PrismaClient() {
        return fakePrisma;
      },
    });

    require("../prisma/seed.js");

    await vi.waitFor(() => expect(fakePrisma.$disconnect).toHaveBeenCalled(), { timeout: 10000 });
    expect(console.error).not.toHaveBeenCalledWith("❌ Error seeding database:", expect.anything());
    const calls = fakePrisma.user.upsert.mock.calls.map(([arg]) => arg);
    expect(calls.map((c) => c.create.username).sort()).toEqual(["admin", "user"]);
    for (const c of calls) {
      expect(c.create.mustChangePassword).toBe(true);
      // Existing users are left untouched by the seed.
      expect(c.update).toEqual({});
    }
  });
});
