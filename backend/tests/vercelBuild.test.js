import { describe, it, expect, vi } from "vitest";
import vercelBuild from "../scripts/vercel-build";

const { planMigration, main, createRunPrisma } = vercelBuild;

// Data dummy saja, bukan kredensial asli.
const POOLER_URL = "postgresql://u:p-pooler-secret@ep-dummy-pooler.example.neon.tech/db";
const DIRECT_URL = "postgresql://du:dp-direct-secret@ep-dummy.example.neon.tech/db";
const SECRETS = [POOLER_URL, DIRECT_URL, "p-pooler-secret", "dp-direct-secret", "ep-dummy", "neon.tech"];

function run(env, runPrisma = vi.fn(() => 0)) {
  const messages = [];
  const log = vi.fn((msg) => messages.push(String(msg)));
  const code = main({ env, runPrisma, log });
  return { code, runPrisma, messages };
}

function expectNoSecrets(texts) {
  for (const text of texts) {
    for (const secret of SECRETS) {
      expect(text).not.toContain(secret);
    }
  }
}

describe("planMigration", () => {
  it.each([["preview"], ["development"], [undefined], [""], [" production"], ["PRODUCTION"]])(
    "skips when VERCEL_ENV=%s",
    (value) => {
      const plan = planMigration({ VERCEL_ENV: value, DIRECT_URL, DATABASE_URL: POOLER_URL });
      expect(plan.run).toBe(false);
      expect(plan.urlSource).toBeNull();
      expect(plan.isPooler).toBeNull();
      expect(plan.error).toBeUndefined();
    }
  );

  it.each([[undefined], [""], ["  "]])("errors on Vercel (VERCEL=1) when VERCEL_ENV=%s", (value) => {
    const plan = planMigration({ VERCEL: "1", VERCEL_ENV: value, DIRECT_URL });
    expect(plan.run).toBe(false);
    expect(plan.error).toMatch(/VERCEL_ENV tidak tersedia saat build/);
    expect(plan.error).toMatch(/Automatically expose System Environment Variables/);
  });

  it("still skips on Vercel when VERCEL_ENV=preview", () => {
    const plan = planMigration({ VERCEL: "1", VERCEL_ENV: "preview", DIRECT_URL });
    expect(plan.run).toBe(false);
    expect(plan.error).toBeUndefined();
  });

  it("uses DIRECT_URL in production when set", () => {
    const plan = planMigration({ VERCEL_ENV: "production", DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(plan).toMatchObject({ run: true, urlSource: "DIRECT_URL", isPooler: false, warnings: [] });
  });

  it("flags a pooler host on DIRECT_URL", () => {
    const plan = planMigration({ VERCEL_ENV: "production", DIRECT_URL: POOLER_URL });
    expect(plan).toMatchObject({ run: true, urlSource: "DIRECT_URL", isPooler: true });
    expect(plan.warnings.length).toBe(1);
  });

  it("falls back to DATABASE_URL with a warning", () => {
    const plan = planMigration({ VERCEL_ENV: "production", DIRECT_URL: "  ", DATABASE_URL: POOLER_URL });
    expect(plan).toMatchObject({ run: true, urlSource: "DATABASE_URL", isPooler: true });
    expect(plan.warnings.some((w) => w.includes("DIRECT_URL tidak diset"))).toBe(true);
  });

  it("returns isPooler null + warning for an unparseable URL without throwing", () => {
    const plan = planMigration({ VERCEL_ENV: "production", DIRECT_URL: "bukan url" });
    expect(plan).toMatchObject({ run: true, urlSource: "DIRECT_URL", isPooler: null });
    expect(plan.warnings.some((w) => w.includes("tidak bisa di-parse"))).toBe(true);
  });

  it("returns an error in production without any URL", () => {
    const plan = planMigration({ VERCEL_ENV: "production" });
    expect(plan.run).toBe(false);
    expect(plan.urlSource).toBeNull();
    expect(plan.error).toMatch(/tidak diset/);
  });

  it("never includes the URL in the plan", () => {
    const plans = [
      planMigration({ VERCEL_ENV: "production", DIRECT_URL, DATABASE_URL: POOLER_URL }),
      planMigration({ VERCEL_ENV: "production", DATABASE_URL: POOLER_URL }),
      planMigration({ VERCEL_ENV: "production", DIRECT_URL: POOLER_URL }),
    ];
    expectNoSecrets(plans.map((p) => JSON.stringify(p)));
  });
});

describe("main", () => {
  it.each([["preview"], ["development"], [undefined], [""]])("skips everything for VERCEL_ENV=%s", (value) => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: value, DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(code).toBe(0);
    expect(runPrisma).not.toHaveBeenCalled();
    expect(messages).toEqual([`vercel-build: skip migrate (VERCEL_ENV=${value || "tidak ada"})`]);
    expectNoSecrets(messages);
  });

  it("fails with exit 1 on Vercel without VERCEL_ENV and runs nothing", () => {
    const { code, runPrisma, messages } = run({ VERCEL: "1", DIRECT_URL });
    expect(code).toBe(1);
    expect(runPrisma).not.toHaveBeenCalled();
    expect(messages.some((m) => m.includes("ERROR") && m.includes("VERCEL_ENV tidak tersedia"))).toBe(true);
    expectNoSecrets(messages);
  });

  it("runs generate then migrate deploy with DIRECT_URL as DATABASE_URL in production", () => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: "production", DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(code).toBe(0);
    expect(runPrisma.mock.calls.map(([c]) => c.args)).toEqual([["generate"], ["migrate", "deploy"]]);
    for (const [{ env }] of runPrisma.mock.calls) {
      expect(env.DATABASE_URL).toBe(DIRECT_URL);
    }
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DIRECT_URL, pooler: tidak)");
    expectNoSecrets(messages);
  });

  it("does not mutate the input env and only replaces DATABASE_URL in the child env", () => {
    const env = { VERCEL_ENV: "production", DIRECT_URL, DATABASE_URL: POOLER_URL, OTHER: "x" };
    const snapshot = { ...env };
    const { runPrisma } = run(env);
    expect(env).toEqual(snapshot);
    const childEnv = runPrisma.mock.calls[1][0].env;
    expect(childEnv).not.toBe(env);
    expect(childEnv).toEqual({ ...snapshot, DATABASE_URL: DIRECT_URL });
  });

  it("logs a pooler warning when DIRECT_URL has a -pooler host", () => {
    const { messages } = run({ VERCEL_ENV: "production", DIRECT_URL: POOLER_URL });
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DIRECT_URL, pooler: ya)");
    expect(messages.some((m) => m.includes("PERINGATAN") && m.includes("pooler"))).toBe(true);
    expectNoSecrets(messages);
  });

  it("falls back to DATABASE_URL and logs a warning", () => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: "production", DATABASE_URL: POOLER_URL });
    expect(code).toBe(0);
    expect(runPrisma.mock.calls[1][0].env.DATABASE_URL).toBe(POOLER_URL);
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DATABASE_URL, pooler: ya)");
    expect(messages.some((m) => m.includes("PERINGATAN") && m.includes("DIRECT_URL tidak diset"))).toBe(true);
    expectNoSecrets(messages);
  });

  it("logs pooler unknown for an unparseable URL", () => {
    const { messages } = run({ VERCEL_ENV: "production", DIRECT_URL: "bukan url" });
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DIRECT_URL, pooler: tidak diketahui)");
    expect(messages.join("\n")).not.toContain("bukan url");
  });

  it("fails with non-zero exit and no prisma call when production has no URL", () => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: "production" });
    expect(code).not.toBe(0);
    expect(runPrisma).not.toHaveBeenCalled();
    expect(messages.some((m) => m.includes("ERROR"))).toBe(true);
  });

  it("stops before migrate when generate fails and propagates its exit code", () => {
    const runPrisma = vi.fn(({ args }) => (args[0] === "generate" ? 4 : 0));
    const { code, messages } = run({ VERCEL_ENV: "production", DIRECT_URL }, runPrisma);
    expect(code).toBe(4);
    expect(runPrisma).toHaveBeenCalledTimes(1);
    expect(messages.some((m) => m.includes("prisma generate gagal (exit 4)"))).toBe(true);
  });

  it("propagates a non-zero exit code from migrate deploy", () => {
    const runPrisma = vi.fn(({ args }) => (args[0] === "migrate" ? 3 : 0));
    const { code, messages } = run({ VERCEL_ENV: "production", DIRECT_URL }, runPrisma);
    expect(code).toBe(3);
    expect(runPrisma).toHaveBeenCalledTimes(2);
    expectNoSecrets(messages);
  });

  it("treats a non-numeric prisma result as failure", () => {
    const { code } = run({ VERCEL_ENV: "production", DIRECT_URL }, vi.fn(() => undefined));
    expect(code).toBe(1);
  });
});

describe("createRunPrisma", () => {
  function setup(result) {
    const messages = [];
    const log = vi.fn((msg) => messages.push(String(msg)));
    const spawn = vi.fn(() => result);
    const runPrisma = createRunPrisma({ spawn, log, prismaCli: "/dummy/prisma/build/index.js" });
    const env = { DATABASE_URL: DIRECT_URL };
    const code = runPrisma({ args: ["migrate", "deploy"], env });
    return { code, spawn, messages, env };
  }

  it("spawns node with the prisma CLI, no shell, inherited stdio", () => {
    const { code, spawn, env } = setup({ status: 0, signal: null });
    expect(code).toBe(0);
    const [cmd, args, opts] = spawn.mock.calls[0];
    expect(cmd).toBe(process.execPath);
    expect(args).toEqual(["/dummy/prisma/build/index.js", "migrate", "deploy"]);
    expect(opts).toEqual({ stdio: "inherit", env });
    expect(opts.shell).toBeUndefined();
  });

  it("returns 1 on spawn error and logs only error.code", () => {
    const error = Object.assign(new Error(`spawn failed ${DIRECT_URL}`), { code: "ENOENT", path: DIRECT_URL });
    const { code, messages } = setup({ error, status: null, signal: null });
    expect(code).toBe(1);
    expect(messages).toEqual(["vercel-build: gagal menjalankan prisma (ENOENT)"]);
    expectNoSecrets(messages);
  });

  it("returns 1 and logs the signal when killed", () => {
    const { code, messages } = setup({ status: null, signal: "SIGTERM" });
    expect(code).toBe(1);
    expect(messages).toEqual(["vercel-build: prisma dihentikan oleh signal SIGTERM"]);
  });

  it("returns the child exit status", () => {
    const { code, messages } = setup({ status: 2, signal: null });
    expect(code).toBe(2);
    expect(messages).toEqual([]);
  });

  it("resolves the real prisma CLI path by default", () => {
    const spawn = vi.fn(() => ({ status: 0 }));
    createRunPrisma({ spawn, log: vi.fn() })({ args: ["-v"], env: {} });
    expect(spawn.mock.calls[0][1][0].replace(/\\/g, "/")).toMatch(/node_modules\/prisma\/build\/index\.js$/);
  });
});
