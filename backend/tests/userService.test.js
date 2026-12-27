import { describe, it, expect } from "vitest";
import userService from "../services/userService";

const { validateNewUser, validatePassword, validateUsername, validateUserUpdate, parseUserId, ServiceError } = userService;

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

describe("staff roles (rencana 2026-12-27)", () => {
  it("validateNewUser accepts all five roles", () => {
    for (const role of ["admin", "user", "eo", "keuangan", "pengurus"]) {
      expect(validateNewUser({ username: "staf_dummy", password: "12345678", role }).role).toBe(role);
    }
  });

  it("validateNewUser and validateUserUpdate reject unknown roles with 400", () => {
    for (const role of ["superadmin", "EO", "Keuangan", "staf", " eo", "__proto__", 1]) {
      expect(() => validateNewUser({ username: "staf_dummy", password: "12345678", role })).toThrow(
        expect.objectContaining({ status: 400 }),
      );
      expect(() => validateUserUpdate(1, 2, { role })).toThrow(expect.objectContaining({ status: 400 }));
    }
  });

  it("validateUserUpdate accepts a staff role for another user", () => {
    for (const role of ["eo", "keuangan", "pengurus"]) {
      expect(validateUserUpdate(1, 2, { role })).toEqual({ role });
    }
  });

  it("an admin still cannot change their own role, also not to a staff role", () => {
    for (const role of ["eo", "keuangan", "pengurus", "user"]) {
      expect(() => validateUserUpdate(1, 1, { role })).toThrow(/own admin role/);
    }
  });

  it("bolehResetAcak: only member ('user') accounts", () => {
    expect(userService.bolehResetAcak({ role: "user" })).toBe(true);
    for (const role of ["admin", "eo", "keuangan", "pengurus", "superadmin", undefined]) {
      expect(userService.bolehResetAcak({ role })).toBe(false);
    }
    expect(userService.bolehResetAcak(null)).toBe(false);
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

describe("validateUsername", () => {
  it("accepts 3-32 chars of letters, digits, dot, underscore, hyphen (trimmed)", () => {
    for (const u of ["abc", "dummy.user_1-x", "A".repeat(32), "user", "admin"]) {
      expect(validateUsername(u)).toBe(u);
    }
    expect(validateUsername("  dummy_one ")).toBe("dummy_one");
  });

  it("rejects too short or too long usernames", () => {
    expect(() => validateUsername("ab")).toThrow(/3-32/);
    expect(() => validateUsername(" ab ")).toThrow(/3-32/);
    expect(() => validateUsername("a".repeat(33))).toThrow(/3-32/);
  });

  it("rejects disallowed characters", () => {
    for (const u of ["dummy user", "dummy@x", "dümmy", "a/b/c", "<script>", "dummy;drop"]) {
      expect(() => validateUsername(u)).toThrow(/letters, numbers/);
    }
  });

  it("validateNewUser applies the username rules with status 400", () => {
    try {
      validateNewUser({ username: "x!", password: "12345678" });
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ServiceError);
      expect(err.status).toBe(400);
    }
  });
});

describe("validatePassword length limits", () => {
  it("accepts exactly 8 characters and exactly 72 bytes", () => {
    expect(validatePassword("a".repeat(8))).toHaveLength(8);
    expect(validatePassword("a".repeat(72))).toHaveLength(72);
  });

  it("rejects more than 72 bytes", () => {
    expect(() => validatePassword("a".repeat(73))).toThrow(/72 bytes/);
  });

  it("counts UTF-8 bytes, not characters", () => {
    // "é" is 2 bytes: 36 of them = 72 bytes (ok), 37 = 74 bytes (too long)
    expect(validatePassword("é".repeat(36))).toBe("é".repeat(36));
    expect(() => validatePassword("é".repeat(37))).toThrow(/72 bytes/);
    // emoji = 4 bytes: 19 of them = 76 bytes even though .length is 38
    expect(() => validatePassword("\u{1F600}".repeat(19))).toThrow(/72 bytes/);
  });

  it("too-long password is a 400 ServiceError (also for reset-password)", () => {
    try {
      validatePassword("x".repeat(100));
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ServiceError);
      expect(err.status).toBe(400);
    }
  });
});
