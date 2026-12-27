import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import authService from "../services/authService";

const { signToken, verifyToken, login, getDummyHash, AuthConfigError, InvalidTokenError } = authService;
const TEST_SECRET = "test-secret-for-vitest-only";
const user = { id: 7, username: "dummy_admin", role: "admin" };

let savedSecret;
beforeEach(() => {
  savedSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
});
afterEach(() => {
  if (savedSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = savedSecret;
});

describe("signToken / verifyToken", () => {
  it("round-trips a valid token with sub, username and role", () => {
    const payload = verifyToken(signToken(user));
    expect(payload.sub).toBe("7");
    expect(payload.username).toBe("dummy_admin");
    expect(payload.role).toBe("admin");
    expect(payload.exp - payload.iat).toBe(7 * 24 * 60 * 60);
  });

  it("rejects an expired token", () => {
    const expired = jwt.sign(
      { sub: "7", username: "dummy_admin", role: "admin", exp: Math.floor(Date.now() / 1000) - 10 },
      TEST_SECRET,
    );
    expect(() => verifyToken(expired)).toThrow(InvalidTokenError);
    expect(() => verifyToken(expired)).toThrow(/expired/);
  });

  it("rejects a token signed with another secret", () => {
    const forged = jwt.sign({ sub: "7", role: "admin" }, "some-other-secret");
    expect(() => verifyToken(forged)).toThrow(InvalidTokenError);
  });

  it("rejects an unsigned (alg none) token", () => {
    const unsigned = jwt.sign({ sub: "7", role: "admin" }, null, { algorithm: "none" });
    expect(() => verifyToken(unsigned)).toThrow(InvalidTokenError);
  });

  it("rejects missing or garbage tokens", () => {
    expect(() => verifyToken("")).toThrow(InvalidTokenError);
    expect(() => verifyToken(undefined)).toThrow(InvalidTokenError);
    expect(() => verifyToken("not.a.jwt")).toThrow(InvalidTokenError);
  });

  it("fails clearly without JWT_SECRET (no default secret)", () => {
    const token = signToken(user);
    delete process.env.JWT_SECRET;
    expect(() => signToken(user)).toThrow(AuthConfigError);
    expect(() => verifyToken(token)).toThrow(AuthConfigError);
    process.env.JWT_SECRET = "   ";
    expect(() => signToken(user)).toThrow(AuthConfigError);
  });
});

describe("login", () => {
  const makePrisma = (dbUser) => {
    const calls = { update: [] };
    return {
      calls,
      user: {
        findUnique: async () => dbUser,
        update: async (args) => {
          calls.update.push(args);
          return dbUser;
        },
      },
    };
  };
  const hash = bcrypt.hashSync("correct-password", 4);

  it("returns user and a verifiable token for valid credentials", async () => {
    const prisma = makePrisma({ id: 3, username: "dummy_member", role: "user", isActive: true, passwordHash: hash, daftarMandiri: false });
    const result = await login("dummy_member", "correct-password", { prisma });
    expect(result.user).toEqual({
      id: 3,
      username: "dummy_member",
      role: "user",
      playerId: null,
      mustChangePassword: false,
      terverifikasi: true,
      kapabilitas: [],
    });
    expect(verifyToken(result.token).sub).toBe("3");
    expect(prisma.calls.update).toHaveLength(1);
  });

  it("returns null for a wrong password", async () => {
    const prisma = makePrisma({ id: 3, username: "dummy_member", role: "user", isActive: true, passwordHash: hash, daftarMandiri: false });
    expect(await login("dummy_member", "wrong-password", { prisma })).toBeNull();
    expect(prisma.calls.update).toHaveLength(0);
  });

  it("returns null for an inactive user even with the right password", async () => {
    const prisma = makePrisma({ id: 3, username: "dummy_member", role: "user", isActive: false, passwordHash: hash });
    expect(await login("dummy_member", "correct-password", { prisma })).toBeNull();
  });

  it("returns null for unknown user or non-string input", async () => {
    const prisma = makePrisma(null);
    expect(await login("nobody", "correct-password", { prisma })).toBeNull();
    expect(await login(undefined, undefined, { prisma })).toBeNull();
    expect(await login({ contains: "a" }, "x", { prisma })).toBeNull();
  });

  it("throws AuthConfigError without JWT_SECRET", async () => {
    delete process.env.JWT_SECRET;
    const prisma = makePrisma({ id: 3, username: "dummy_member", role: "user", isActive: true, passwordHash: hash, daftarMandiri: false });
    await expect(login("dummy_member", "correct-password", { prisma })).rejects.toThrow(AuthConfigError);
  });
});

describe("login timing: no username enumeration", () => {
  const userHash = bcrypt.hashSync("correct-password", 4);
  const prismaWith = (dbUser) => ({
    user: {
      findUnique: async () => dbUser,
      update: async () => dbUser,
    },
  });
  // Real bcrypt, wrapped so calls can be inspected.
  const spyBcrypt = () => ({ compare: vi.fn((pw, hash) => bcrypt.compare(pw, hash)) });

  it("dummy hash is a valid bcrypt hash with cost 10, created once", () => {
    const hash = getDummyHash();
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(bcrypt.getRounds(hash)).toBe(10);
    expect(getDummyHash()).toBe(hash);
  });

  it("unknown user still runs bcrypt.compare against the dummy hash", async () => {
    const b = spyBcrypt();
    const result = await login("nobody_dummy", "some-password", { prisma: prismaWith(null), bcrypt: b });
    expect(result).toBeNull();
    expect(b.compare).toHaveBeenCalledTimes(1);
    expect(b.compare).toHaveBeenCalledWith("some-password", getDummyHash());
  });

  it("inactive user runs bcrypt.compare against the dummy hash, not the user's hash", async () => {
    const b = spyBcrypt();
    const prisma = prismaWith({ id: 3, username: "dummy_member", role: "user", isActive: false, passwordHash: userHash });
    const result = await login("dummy_member", "correct-password", { prisma, bcrypt: b });
    expect(result).toBeNull();
    expect(b.compare).toHaveBeenCalledTimes(1);
    expect(b.compare).toHaveBeenCalledWith("correct-password", getDummyHash());
  });

  it("dummy hash never matches a submitted password", async () => {
    expect(await bcrypt.compare("", getDummyHash())).toBe(false);
    expect(await bcrypt.compare("password", getDummyHash())).toBe(false);
  });

  it("active user compares against their own hash exactly once", async () => {
    const b = spyBcrypt();
    const prisma = prismaWith({ id: 3, username: "dummy_member", role: "user", isActive: true, passwordHash: userHash });
    await login("dummy_member", "wrong-password", { prisma, bcrypt: b });
    expect(b.compare).toHaveBeenCalledTimes(1);
    expect(b.compare).toHaveBeenCalledWith("wrong-password", userHash);
  });
});

// ---------------------------------------------------------------------------
// F2: changeOwnPassword, logout, tv in login token
// ---------------------------------------------------------------------------
describe("F2 auth", () => {
  const { changeOwnPassword, logout } = authService;
  const oldHash = bcrypt.hashSync("old-password-1", 4);
  const fastBcrypt = { compare: (a, b) => bcrypt.compare(a, b), hash: (pw) => bcrypt.hash(pw, 4) };

  function fakePrisma(dbUser) {
    const calls = { update: [], batal: [], tx: 0 };
    const prisma = {
      calls,
      $transaction: async (fn) => {
        calls.tx++;
        return fn(prisma);
      },
      permintaanResetPassword: {
        updateMany: async (args) => {
          calls.batal.push(args);
          return { count: 0 };
        },
      },
      user: {
        findUnique: async () => dbUser,
        update: async (args) => {
          calls.update.push(args);
          const tv = (dbUser.tokenVersion || 0) + (args.data.tokenVersion ? args.data.tokenVersion.increment : 0);
          return { ...dbUser, ...args.data, tokenVersion: tv };
        },
      },
    };
    return prisma;
  }
  const member = {
    id: 9, username: "dummy_member", role: "user", isActive: true,
    passwordHash: oldHash, playerId: 4, mustChangePassword: true, tokenVersion: 2, daftarMandiri: false,
  };

  it("login token carries tv = tokenVersion and user has playerId/mustChangePassword", async () => {
    const prisma = fakePrisma(member);
    const result = await login("dummy_member", "old-password-1", { prisma, bcrypt: fastBcrypt });
    expect(verifyToken(result.token).tv).toBe(2);
    expect(result.user).toEqual({ id: 9, username: "dummy_member", role: "user", playerId: 4, mustChangePassword: true, terverifikasi: true, kapabilitas: [] });
  });

  it("changeOwnPassword: verifies, clears mustChangePassword, bumps tokenVersion, returns a new token", async () => {
    const prisma = fakePrisma(member);
    const result = await changeOwnPassword(9, "old-password-1", "new-password-1", { prisma, bcrypt: fastBcrypt });
    expect(prisma.calls.update).toHaveLength(1);
    const { where, data } = prisma.calls.update[0];
    expect(where).toEqual({ id: 9 });
    expect(data.mustChangePassword).toBe(false);
    expect(data.tokenVersion).toEqual({ increment: 1 });
    expect(await bcrypt.compare("new-password-1", data.passwordHash)).toBe(true);
    // lupa password (rencana 2026-12-23): expiry cleared, waiting request closed by the user, one transaction
    expect(data.passwordSementaraSampai).toBeNull();
    expect(prisma.calls.tx).toBe(1);
    expect(prisma.calls.batal).toEqual([
      {
        where: { userId: 9, status: "menunggu" },
        data: { status: "dibatalkan", kunciMenunggu: null, diprosesPada: expect.any(Date), diprosesOleh: 9 },
      },
    ]);
    expect(result.user.mustChangePassword).toBe(false);
    expect(result.user).not.toHaveProperty("passwordHash");
    expect(result.user).not.toHaveProperty("tokenVersion");
    const payload = verifyToken(result.token);
    expect(payload.sub).toBe("9");
    expect(payload.tv).toBe(3);
  });

  it("changeOwnPassword rejects a wrong current password (400, no update)", async () => {
    const prisma = fakePrisma(member);
    await expect(
      changeOwnPassword(9, "wrong-password", "new-password-1", { prisma, bcrypt: fastBcrypt }),
    ).rejects.toMatchObject({ status: 400, message: "Current password is incorrect." });
    expect(prisma.calls.update).toHaveLength(0);
  });

  it("changeOwnPassword rejects same password, short password, missing current", async () => {
    const prisma = fakePrisma(member);
    await expect(changeOwnPassword(9, "old-password-1", "old-password-1", { prisma, bcrypt: fastBcrypt }))
      .rejects.toMatchObject({ status: 400, message: /different/ });
    await expect(changeOwnPassword(9, "old-password-1", "short", { prisma, bcrypt: fastBcrypt }))
      .rejects.toMatchObject({ status: 400, message: /at least 8/ });
    await expect(changeOwnPassword(9, undefined, "new-password-1", { prisma, bcrypt: fastBcrypt }))
      .rejects.toMatchObject({ status: 400, message: /Current password is required/ });
    expect(prisma.calls.update).toHaveLength(0);
  });

  it("logout bumps tokenVersion", async () => {
    const prisma = fakePrisma(member);
    await logout(9, { prisma });
    expect(prisma.calls.update[0].where).toEqual({ id: 9 });
    expect(prisma.calls.update[0].data).toEqual({ tokenVersion: { increment: 1 } });
  });
});
