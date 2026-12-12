import { describe, it, expect } from "vitest";
import userService from "../services/userService";

const { validateNewUser, validatePassword, validateUserUpdate, parseUserId, ServiceError } = userService;

describe("validateNewUser", () => {
  it("accepts valid input and trims the username", () => {
    expect(validateNewUser({ username: "  dummy_one ", password: "12345678", role: "admin" })).toEqual({
      username: "dummy_one",
      password: "12345678",
      role: "admin",
    });
  });

  it("defaults role to member ('user') when omitted", () => {
    expect(validateNewUser({ username: "dummy_two", password: "12345678" }).role).toBe("user");
  });

  it("rejects empty or missing username", () => {
    for (const username of ["", "   ", undefined, 123]) {
      expect(() => validateNewUser({ username, password: "12345678", role: "user" })).toThrow(/Username/);
    }
  });

  it("rejects passwords shorter than 8 characters", () => {
    expect(() => validateNewUser({ username: "dummy", password: "1234567", role: "user" })).toThrow(/at least 8/);
  });

  it("rejects unknown roles", () => {
    for (const role of ["member", "superadmin", "", null]) {
      expect(() => validateNewUser({ username: "dummy", password: "12345678", role })).toThrow(/Role/);
    }
  });

  it("throws ServiceError with status 400", () => {
    try {
      validateNewUser({});
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ServiceError);
      expect(err.status).toBe(400);
    }
  });
});

describe("validatePassword", () => {
  it("accepts 8+ characters and rejects non-strings", () => {
    expect(validatePassword("abcdefgh")).toBe("abcdefgh");
    expect(() => validatePassword(12345678)).toThrow();
    expect(() => validatePassword(undefined)).toThrow();
  });
});

describe("validateUserUpdate", () => {
  it("allows an admin to change another user", () => {
    expect(validateUserUpdate(1, 2, { isActive: false, role: "admin" })).toEqual({ isActive: false, role: "admin" });
  });

  it("ignores unknown fields", () => {
    expect(validateUserUpdate(1, 2, { isActive: true, passwordHash: "x", username: "y" })).toEqual({ isActive: true });
  });

  it("rejects an empty update", () => {
    expect(() => validateUserUpdate(1, 2, {})).toThrow(/Nothing to update/);
    expect(() => validateUserUpdate(1, 2, undefined)).toThrow(/Nothing to update/);
  });

  it("rejects non-boolean isActive and invalid role", () => {
    expect(() => validateUserUpdate(1, 2, { isActive: "false" })).toThrow(/boolean/);
    expect(() => validateUserUpdate(1, 2, { role: "member" })).toThrow(/Role/);
  });

  it("forbids an admin from deactivating themself", () => {
    expect(() => validateUserUpdate(1, 1, { isActive: false })).toThrow(/deactivate your own/);
  });

  it("forbids an admin from demoting themself", () => {
    expect(() => validateUserUpdate(1, 1, { role: "user" })).toThrow(/own admin role/);
  });

  it("allows harmless self updates", () => {
    expect(validateUserUpdate(1, 1, { isActive: true, role: "admin" })).toEqual({ isActive: true, role: "admin" });
  });
});

describe("parseUserId", () => {
  it("parses positive integers and rejects the rest", () => {
    expect(parseUserId("12")).toBe(12);
    for (const bad of ["abc", "0", "-1", "1.5", ""]) {
      expect(() => parseUserId(bad)).toThrow(/Invalid user id/);
    }
  });
});
