import { describe, it, expect, vi } from "vitest";
import vercelBuild from "../scripts/vercel-build";

const { planMigration, main } = vercelBuild;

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

function expectNoSecrets(messages) {
  for (const msg of messages) {
    for (const secret of SECRETS) {
      expect(msg).not.toContain(secret);
    }
  }
}

describe("planMigration", () => {
  it.each([["preview"], ["development"], [undefined], [""]])("skips when VERCEL_ENV=%s", (value) => {
    const plan = planMigration({ VERCEL_ENV: value, DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(plan.run).toBe(false);
    expect(plan.urlSource).toBeNull();
    expect(plan.isPooler).toBeNull();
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
    const plan = planMigration({ VERCEL_ENV: "production", DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(JSON.stringify(plan)).not.toContain("secret");
  });
});

describe("main", () => {
  it.each([["preview"], ["development"], [undefined]])("skips migrate for VERCEL_ENV=%s", (value) => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: value, DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(code).toBe(0);
    expect(runPrisma).not.toHaveBeenCalled();
    expect(messages).toEqual([`vercel-build: skip migrate (VERCEL_ENV=${value ?? "tidak ada"})`]);
    expectNoSecrets(messages);
  });

  it("runs migrate deploy with DIRECT_URL as DATABASE_URL in production", () => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: "production", DIRECT_URL, DATABASE_URL: POOLER_URL });
    expect(code).toBe(0);
    expect(runPrisma).toHaveBeenCalledTimes(1);
    const [{ args, env }] = runPrisma.mock.calls[0];
    expect(args).toEqual(["migrate", "deploy"]);
    expect(env.DATABASE_URL).toBe(DIRECT_URL);
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DIRECT_URL, pooler: tidak)");
    expectNoSecrets(messages);
  });

  it("falls back to DATABASE_URL and logs a warning", () => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: "production", DATABASE_URL: POOLER_URL });
    expect(code).toBe(0);
    expect(runPrisma.mock.calls[0][0].env.DATABASE_URL).toBe(POOLER_URL);
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DATABASE_URL, pooler: ya)");
    expect(messages.some((m) => m.includes("PERINGATAN") && m.includes("DIRECT_URL tidak diset"))).toBe(true);
    expectNoSecrets(messages);
  });

  it("logs pooler unknown for an unparseable URL", () => {
    const { messages } = run({ VERCEL_ENV: "production", DIRECT_URL: "bukan url" });
    expect(messages[0]).toBe("vercel-build: migrate deploy (sumber: DIRECT_URL, pooler: tidak diketahui)");
    expect(messages.join("\n")).not.toContain("bukan url");
  });

  it("fails with non-zero exit and no migrate when production has no URL", () => {
    const { code, runPrisma, messages } = run({ VERCEL_ENV: "production" });
    expect(code).not.toBe(0);
    expect(runPrisma).not.toHaveBeenCalled();
    expect(messages.some((m) => m.includes("ERROR"))).toBe(true);
  });

  it("propagates a non-zero exit code from prisma", () => {
    const { code, messages } = run({ VERCEL_ENV: "production", DIRECT_URL }, vi.fn(() => 3));
    expect(code).toBe(3);
    expectNoSecrets(messages);
  });

  it("treats a non-numeric prisma result as failure", () => {
    const { code } = run({ VERCEL_ENV: "production", DIRECT_URL }, vi.fn(() => undefined));
    expect(code).toBe(1);
  });
});
