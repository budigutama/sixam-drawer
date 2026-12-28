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
// Admin only (user management). klaimPemain: claim of an existing player
// (rencana 2026-12-28, K2/K5), shown in the admin user list only.
const ADMIN_ONLY = Object.freeze(["isActive", "createdAt", "lastLogin", "daftarMandiri", "disetujuiPada", "disetujuiOleh", "klaimPemain"]);
// Derived values in the admin user list only (toListUser, GET /api/users),
// not columns. klaimNomorBerbeda: a waiting claim no longer matches its
// player (rencana 2026-12-28 K10).
const ADMIN_TURUNAN = Object.freeze(["status", "permintaanResetMenunggu", "klaimNomorBerbeda"]);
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
    for (const f of [...RAHASIA, "daftarMandiri", "disetujuiPada", "disetujuiOleh", "klaimPemain"]) {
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

  it("toListUser carries klaimPemain as a boolean (K5); the admin list selects the player's noHp", () => {
    const basis = { id: 1, username: "081200000001", role: "user", isActive: true, playerId: 1, player: { id: 1, nama: "Calon Dummy", noHp: "+6281200000001" } };
    const u = userService.toListUser({ ...basis, daftarMandiri: true, disetujuiPada: null, klaimPemain: true });
    expect(u).toMatchObject({ klaimPemain: true, status: "unverified", player: { id: 1, nama: "Calon Dummy", noHp: "+6281200000001" } });
    expect(userService.toListUser({ ...basis }).klaimPemain).toBe(false);
    expect(userService.toListUser({ ...basis, klaimPemain: "true" }).klaimPemain).toBe(false);
    expect(userService.USER_LIST_SELECT).toMatchObject({ klaimPemain: true, player: { select: { id: true, nama: true, noHp: true } } });
  });

  it("klaimPemain is never part of the session user (GET /api/me, login)", () => {
    const out = authService.toSessionUser({ id: 1, username: "081200000001", role: "user", playerId: 1, daftarMandiri: true, disetujuiPada: new Date(), klaimPemain: true });
    expect(out).not.toHaveProperty("klaimPemain");
  });

  it("admin-only derived values (toListUser) are not columns and never in the session user", () => {
    for (const f of ADMIN_TURUNAN) expect(kolom).not.toContain(f);
    const basis = { id: 1, username: "081200000001", role: "user", isActive: true, playerId: 1, mustChangePassword: false, daftarMandiri: true, disetujuiPada: null, klaimPemain: true };
    const daftar = userService.toListUser({ ...basis, player: { id: 1, nama: "Calon Dummy", noHp: "081200000099" }, _count: { permintaanResetPassword: 0 } });
    for (const f of ADMIN_TURUNAN) expect(daftar).toHaveProperty(f);
    expect(Object.keys(daftar).sort()).toEqual(
      [...Object.keys(basis), "player", ...ADMIN_TURUNAN].sort(),
    );
    const sesi = authService.toSessionUser(basis);
    for (const f of ADMIN_TURUNAN) expect(sesi).not.toHaveProperty(f);
  });

  it("the old 'menunggu persetujuan' helpers are gone (one rule: services/statusAkun.js)", () => {
    expect(userService).not.toHaveProperty("isMenungguPersetujuan");
    expect(authService).not.toHaveProperty("isMenungguPersetujuan");
    expect(authService).not.toHaveProperty("MENUNGGU_PERSETUJUAN_CODE");
    expect(typeof statusAkun.statusAkun).toBe("function");
  });
});
