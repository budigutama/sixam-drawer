// Guard for the users table (daftar member mandiri, rencana 2026-12-19).
//
// Same pattern as participantPrivacyGuard: every scalar column of User must
// be classified as session (sent to the user themself), admin-only, or
// secret (never sent). A new column fails this test until it is classified,
// so adding a column forces a decision.
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { Prisma } = require("@prisma/client");
const authService = require("../services/authService");
const userService = require("../services/userService");
const statusAkun = require("../services/statusAkun");

// Sent to the user themself (toSessionUser: login, GET /api/me, req.user).
const SESSION = Object.freeze(["id", "username", "role", "playerId", "mustChangePassword"]);
// Derived values sent to the user themself (not columns): terverifikasi is
// computed from daftarMandiri + disetujuiPada, which stay admin-only;
// kapabilitas is computed from role (services/kapabilitas.js).
const SESSION_TURUNAN = Object.freeze(["terverifikasi", "kapabilitas"]);
// Admin only (user management).
const ADMIN_ONLY = Object.freeze(["isActive", "createdAt", "lastLogin", "daftarMandiri", "disetujuiPada", "disetujuiOleh"]);
// Never sent to anybody. passwordSementaraSampai: expiry of a 6-digit
// temporary password (lupa password, rencana 2026-12-23), internal to login.
const RAHASIA = Object.freeze(["passwordHash", "tokenVersion", "passwordSementaraSampai"]);

const kolom = Prisma.dmmf.datamodel.models
  .find((m) => m.name === "User")
  .fields.filter((f) => f.kind === "scalar")
  .map((f) => f.name);

describe("users privacy guard", () => {
  it("every users column is classified", () => {
    expect(kolom.filter((f) => ![...SESSION, ...ADMIN_ONLY, ...RAHASIA].includes(f))).toEqual([]);
    for (const f of [...SESSION, ...ADMIN_ONLY, ...RAHASIA]) expect(kolom).toContain(f);
  });

  it("no column is in two lists", () => {
    const semua = [...SESSION, ...ADMIN_ONLY, ...RAHASIA];
    expect(new Set(semua).size).toBe(semua.length);
  });

  it("toSessionUser keeps only session columns plus the derived terverifikasi", () => {
    const row = Object.fromEntries(kolom.map((f) => [f, `nilai-${f}`]));
    const out = authService.toSessionUser(row);
    expect(Object.keys(out).sort()).toEqual([...SESSION, ...SESSION_TURUNAN].sort());
    expect(typeof out.terverifikasi).toBe("boolean");
    expect(Array.isArray(out.kapabilitas)).toBe(true);
    for (const f of SESSION_TURUNAN) expect(kolom).not.toContain(f);
  });

  it("terverifikasi is true only for an admin-made or a verified self-registered account", () => {
    const basis = { id: 1, username: "081200000001", role: "user", isActive: true, playerId: 1, mustChangePassword: false };
    expect(authService.toSessionUser({ ...basis, daftarMandiri: true, disetujuiPada: null }).terverifikasi).toBe(false);
    expect(authService.toSessionUser({ ...basis, daftarMandiri: true, disetujuiPada: new Date() }).terverifikasi).toBe(true);
    expect(authService.toSessionUser({ ...basis, daftarMandiri: false, disetujuiPada: null }).terverifikasi).toBe(true);
    // Fail-closed: without daftarMandiri loaded nothing proves verification.
    expect(authService.toSessionUser(basis).terverifikasi).toBe(false);
    expect(authService.toSessionUser({ ...basis, daftarMandiri: undefined, disetujuiPada: new Date() }).terverifikasi).toBe(false);
    expect(authService.toSessionUser({ ...basis, daftarMandiri: "false" }).terverifikasi).toBe(false);
  });

  it("PUBLIC_USER_SELECT has no secret and no self-registration column", () => {
    for (const f of [...RAHASIA, "daftarMandiri", "disetujuiPada", "disetujuiOleh"]) {
      expect(userService.PUBLIC_USER_SELECT).not.toHaveProperty(f);
    }
  });

  it("toListUser (admin list) adds daftarMandiri, disetujuiPada and status", () => {
    const basis = { id: 1, username: "081200000001", role: "user", isActive: true, playerId: 1, player: { id: 1, nama: "Calon Dummy" } };
    const u = userService.toListUser({ ...basis, daftarMandiri: true, disetujuiPada: null });
    expect(u).toMatchObject({ daftarMandiri: true, disetujuiPada: null, status: "unverified" });
    expect(u).not.toHaveProperty("menungguPersetujuan");
    expect(userService.toListUser({ ...basis, daftarMandiri: true, disetujuiPada: new Date() }).status).toBe("aktif");
    expect(userService.toListUser({ ...basis, isActive: false, daftarMandiri: true, disetujuiPada: null }).status).toBe("nonaktif");
    expect(userService.toListUser({ ...basis, isActive: false })).toMatchObject({ daftarMandiri: false, disetujuiPada: null, status: "nonaktif" });
    expect(userService.toListUser({ ...basis })).toMatchObject({ daftarMandiri: false, disetujuiPada: null, status: "aktif" });
  });

  it("the old 'menunggu persetujuan' helpers are gone (one rule: services/statusAkun.js)", () => {
    expect(userService).not.toHaveProperty("isMenungguPersetujuan");
    expect(authService).not.toHaveProperty("isMenungguPersetujuan");
    expect(authService).not.toHaveProperty("MENUNGGU_PERSETUJUAN_CODE");
    expect(typeof statusAkun.statusAkun).toBe("function");
  });
});
