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

// Sent to the user themself (toSessionUser: login, GET /api/me, req.user).
const SESSION = Object.freeze(["id", "username", "role", "playerId", "mustChangePassword"]);
// Admin only (user management).
const ADMIN_ONLY = Object.freeze(["isActive", "createdAt", "lastLogin", "daftarMandiri", "disetujuiPada", "disetujuiOleh"]);
// Never sent to anybody.
const RAHASIA = Object.freeze(["passwordHash", "tokenVersion"]);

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

  it("toSessionUser keeps only session columns", () => {
    const row = Object.fromEntries(kolom.map((f) => [f, `nilai-${f}`]));
    expect(Object.keys(authService.toSessionUser(row)).sort()).toEqual([...SESSION].sort());
  });

  it("PUBLIC_USER_SELECT has no secret and no self-registration column", () => {
    for (const f of [...RAHASIA, "daftarMandiri", "disetujuiPada", "disetujuiOleh"]) {
      expect(userService.PUBLIC_USER_SELECT).not.toHaveProperty(f);
    }
  });

  it("toListUser (admin list) adds daftarMandiri, disetujuiPada and menungguPersetujuan", () => {
    const basis = { id: 1, username: "081200000001", role: "user", isActive: false, playerId: 1, player: { id: 1, nama: "Calon Dummy" } };
    expect(userService.toListUser({ ...basis, daftarMandiri: true, disetujuiPada: null })).toMatchObject({
      daftarMandiri: true,
      disetujuiPada: null,
      menungguPersetujuan: true,
    });
    expect(userService.toListUser({ ...basis, daftarMandiri: true, disetujuiPada: new Date() }).menungguPersetujuan).toBe(false);
    expect(userService.toListUser({ ...basis, isActive: true, daftarMandiri: true, disetujuiPada: null }).menungguPersetujuan).toBe(false);
    expect(userService.toListUser({ ...basis })).toMatchObject({ daftarMandiri: false, disetujuiPada: null, menungguPersetujuan: false });
  });

  it("isMenungguPersetujuan is the same rule in userService and authService", () => {
    const kasus = [
      { daftarMandiri: true, isActive: false, disetujuiPada: null },
      { daftarMandiri: true, isActive: false, disetujuiPada: new Date() },
      { daftarMandiri: true, isActive: true, disetujuiPada: null },
      { daftarMandiri: false, isActive: false, disetujuiPada: null },
      null,
    ];
    for (const u of kasus) expect(userService.isMenungguPersetujuan(u)).toBe(authService.isMenungguPersetujuan(u));
    expect(userService.isMenungguPersetujuan(kasus[0])).toBe(true);
  });
});
