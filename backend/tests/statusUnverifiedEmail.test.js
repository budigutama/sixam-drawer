/**
 * T1 status Unverified / Aktif / Nonaktif dan email pemain
 * (docs/rencana/2026-12-20-status-unverified-dan-email.md).
 *
 * - services/statusAkun.js: derived status, filters, 403 BELUM_TERVERIFIKASI.
 * - services/errors.js: optional `code` on ServiceError.
 * - services/emailPemain.js: normalisation / validation.
 * - playerService: email on create/update validation, partial update.
 * - registrationService.registerSelf / pesananMerchandiseService.pesan blocked
 *   for Unverified before any DB work; cancel paths and admin add are not.
 * - playerPrivacy: email is admin-only like noHp; memberService profile has
 *   the own email.
 * - requireAuth puts terverifikasi on req.user.
 * - Migration 20261223090000_status_unverified_email.
 * HTTP checks (blocked routes, email privacy over the API) live in
 * tests/daftarMandiri.test.js, which has the fake Prisma for server.js.
 * No database, no network. Dummy data only.
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);
const { Prisma } = require("@prisma/client");
const statusAkun = require("../services/statusAkun");
const errors = require("../services/errors");
const emailPemain = require("../services/emailPemain");
const playerService = require("../services/playerService");
const registrationService = require("../services/registrationService");
const pesananMerchandiseService = require("../services/pesananMerchandiseService");
const playerPrivacy = require("../services/playerPrivacy");
const memberService = require("../services/memberService");
const { createRequireAuth } = require("../middleware/auth");
const authService = require("../services/authService");

const PESAN_403 = "Akun Anda belum diverifikasi admin. Hubungi admin untuk verifikasi.";

// ---------------------------------------------------------------------------
// statusAkun
// ---------------------------------------------------------------------------
describe("statusAkun", () => {
  const T = new Date("2026-12-20T02:00:00Z");
  it.each([
    [{ isActive: true, daftarMandiri: true, disetujuiPada: null }, "unverified", true, true],
    [{ isActive: true, daftarMandiri: true }, "unverified", true, true], // disetujuiPada not loaded = null
    [{ isActive: true, daftarMandiri: true, disetujuiPada: T }, "aktif", false, false],
    [{ isActive: true, daftarMandiri: false, disetujuiPada: null }, "aktif", false, false],
    [{ isActive: true }, "aktif", false, false], // admin-made account
    [{ isActive: false, daftarMandiri: true, disetujuiPada: null }, "nonaktif", false, true],
    [{ isActive: false, daftarMandiri: true, disetujuiPada: T }, "nonaktif", false, false],
    [{ isActive: false, daftarMandiri: false }, "nonaktif", false, false],
    [null, "nonaktif", false, false],
  ])("%j -> %s (isUnverified %s, belumDiverifikasi %s)", (user, status, unverified, belum) => {
    expect(statusAkun.statusAkun(user)).toBe(status);
    expect(statusAkun.isUnverified(user)).toBe(unverified);
    expect(statusAkun.belumDiverifikasi(user)).toBe(belum);
  });

  it("status values", () => {
    expect(Object.values(statusAkun.STATUS).sort()).toEqual(["aktif", "nonaktif", "unverified"]);
  });

  it("filters: player visible when it has no account or a verified / admin-made one", () => {
    expect(statusAkun.FILTER_USER_SUDAH_DIVERIFIKASI).toEqual({
      OR: [{ daftarMandiri: false }, { disetujuiPada: { not: null } }],
    });
    expect(statusAkun.FILTER_PEMAIN_TERVERIFIKASI).toEqual({
      OR: [
        { user: { is: null } },
        { user: { is: statusAkun.FILTER_USER_SUDAH_DIVERIFIKASI } },
        // K7 (rencana 2026-12-28): a claim waiting for approval does not hide the player
        { user: { is: { klaimPemain: true } } },
      ],
    });
    // no isActive in the filter: deactivated never-verified players stay hidden
    expect(JSON.stringify(statusAkun.FILTER_PEMAIN_TERVERIFIKASI)).not.toContain("isActive");
  });

  it("assertTerverifikasi: 403 with code only when terverifikasi is false", () => {
    try {
      statusAkun.assertTerverifikasi({ id: 4, role: "user", playerId: 40, terverifikasi: false });
      throw new Error("no error");
    } catch (err) {
      expect(err).toBeInstanceOf(errors.ServiceError);
      expect(err.status).toBe(403);
      expect(err.message).toBe(PESAN_403);
      expect(err.code).toBe("BELUM_TERVERIFIKASI");
    }
    expect(() => statusAkun.assertTerverifikasi({ terverifikasi: true })).not.toThrow();
  });

  it.each([
    [{ id: 4, role: "user", playerId: 40 }], // session user built without the verification fields
    [{ id: 4, role: "user", playerId: 40, terverifikasi: undefined }],
    [{ id: 4, role: "user", playerId: 40, terverifikasi: null }],
    [{ id: 4, role: "user", playerId: 40, terverifikasi: "true" }],
    [{ id: 4, role: "user", playerId: 40, terverifikasi: 1 }],
    [{ id: 4, role: "admin", playerId: 40 }],
    [{ id: 4, role: "user", playerId: 40, daftarMandiri: false }], // raw columns are not a session user
    [null],
    [undefined],
  ])("assertTerverifikasi is fail-closed: %j -> 403 BELUM_TERVERIFIKASI", (user) => {
    expect(() => statusAkun.assertTerverifikasi(user)).toThrow(PESAN_403);
    try {
      statusAkun.assertTerverifikasi(user);
    } catch (err) {
      expect(err).toMatchObject({ status: 403, code: "BELUM_TERVERIFIKASI" });
    }
  });

  it("toHttpError keeps the code -> { error, code }", () => {
    expect(errors.toHttpError(statusAkun.belumTerverifikasiError())).toEqual({
      status: 403,
      message: PESAN_403,
      expected: true,
      code: "BELUM_TERVERIFIKASI",
    });
    // other service errors: no code key
    expect(errors.toHttpError(errors.conflictError("x"))).toEqual({ status: 409, message: "x", expected: true });
  });
});

// ---------------------------------------------------------------------------
// emailPemain
// ---------------------------------------------------------------------------
describe("emailPemain.normalisasiEmail", () => {
  it.each([
    [undefined, null],
    [null, null],
    ["", null],
    ["   ", null],
    [" Pemain.Dummy@Contoh.TEST ", "pemain.dummy@contoh.test"],
    ["a@b.co", "a@b.co"],
    ["dummy+tag@sub.contoh.test", "dummy+tag@sub.contoh.test"],
  ])("%j -> %j", (input, out) => {
    expect(emailPemain.normalisasiEmail(input)).toBe(out);
  });

  it.each([
    ["bukan-email"], ["a@b"], ["@contoh.test"], ["a@.test"], ["a b@contoh.test"], ["a@@contoh.test"], [5], [true], [{}],
    // control characters U+0000-U+001F and U+007F (not all are \s)
    ["a\u0000@contoh.test"], ["a@contoh\u0001.test"], ["a@contoh.test\u007f"], ["a\u001b@contoh.test"], ["a\u001f@contoh.test"],
    ["a\t@contoh.test"], ["a@contoh.te\nst"],
  ])(
    "%j -> 400 Email tidak valid.",
    (input) => {
      expect(() => emailPemain.normalisasiEmail(input)).toThrow("Email tidak valid.");
      try {
        emailPemain.normalisasiEmail(input);
      } catch (err) {
        expect(err.status).toBe(400);
      }
      expect(emailPemain.emailValid(input)).toBe(false);
    },
  );

  it("254 characters is the maximum", () => {
    const domain = "@contoh.test"; // 12
    const pas = `${"a".repeat(254 - domain.length)}${domain}`;
    expect(pas).toHaveLength(254);
    expect(emailPemain.normalisasiEmail(pas)).toBe(pas);
    expect(() => emailPemain.normalisasiEmail(`a${pas}`)).toThrow("Email tidak valid.");
  });
});

// ---------------------------------------------------------------------------
// playerService email
// ---------------------------------------------------------------------------
describe("playerService email", () => {
  it("validatePlayerData: bad email -> 400 'Email tidak valid.'; empty / null / missing is fine", () => {
    expect(() => playerService.validatePlayerData({ email: "salah" })).toThrow("Email tidak valid.");
    expect(() => playerService.validatePlayerData({ email: 12 })).toThrow("Email tidak valid.");
    for (const email of [undefined, null, "", "  ", "pemain@contoh.test"]) {
      expect(() => playerService.validatePlayerData({ email })).not.toThrow();
    }
  });

  it("validatePlayerData: nama with a control character -> 400 'Nama tidak valid.'", () => {
    for (const nama of ["Pemain\u0000Dummy", "Pemain\nDummy", "Pemain\u007f", "Pemain\u001bDummy"]) {
      expect(() => playerService.validatePlayerData({ nama })).toThrow("Nama tidak valid.");
    }
    // edges are trimmed before the check; normal names and unicode are fine
    for (const nama of ["Pemain Dummy", "  Pemain Dummy\n", "P\u00e9main D\u00fcmmy"]) {
      expect(() => playerService.validatePlayerData({ nama })).not.toThrow();
    }
    expect(() => playerService.validatePlayerData({ nama: "   " })).toThrow("Nama is required");
  });

  it("getPlayerStats: Unverified players left out by default (fail-closed), counted with sembunyikanUnverified false", async () => {
    const prisma = { player: { count: vi.fn(async () => 0), groupBy: vi.fn(async () => []) } };
    const terfilter = { isActive: true, AND: [statusAkun.FILTER_PEMAIN_TERVERIFIKASI] };
    for (const opsi of [undefined, {}, { sembunyikanUnverified: true }]) {
      prisma.player.count.mockClear();
      prisma.player.groupBy.mockClear();
      await playerService.getPlayerStats(opsi, { prisma });
      expect(prisma.player.count.mock.calls[0][0].where).toEqual(terfilter);
      expect(prisma.player.groupBy.mock.calls.map((c) => c[0].where)).toEqual([terfilter, terfilter]);
    }
    prisma.player.count.mockClear();
    prisma.player.groupBy.mockClear();
    await playerService.getPlayerStats({ sembunyikanUnverified: false }, { prisma });
    expect(prisma.player.count.mock.calls[0][0].where).toEqual({ isActive: true });
    expect(prisma.player.groupBy.mock.calls.map((c) => c[0].where)).toEqual([{ isActive: true }, { isActive: true }]);
  });

  it("buildPlayerUpdateData: email only when present; '' / null clears; normalised", () => {
    expect(playerService.buildPlayerUpdateData({ nama: "Pemain Dummy" })).not.toHaveProperty("email");
    expect(playerService.buildPlayerUpdateData({ email: "" })).toEqual({ email: null });
    expect(playerService.buildPlayerUpdateData({ email: null })).toEqual({ email: null });
    expect(playerService.buildPlayerUpdateData({ email: " Pemain@Contoh.TEST " })).toEqual({ email: "pemain@contoh.test" });
  });

  it("the Prisma schema has players.email (optional, not unique)", () => {
    const f = Prisma.dmmf.datamodel.models.find((m) => m.name === "Player").fields.find((x) => x.name === "email");
    expect(f).toMatchObject({ type: "String", isRequired: false, isUnique: false });
  });
});

// ---------------------------------------------------------------------------
// Blocked actions (service level, before any DB work)
// ---------------------------------------------------------------------------
describe("Unverified: event registration and merchandise orders are refused", () => {
  const UNVERIFIED = { id: 4, username: "081200000040", role: "user", playerId: 40, mustChangePassword: false, terverifikasi: false };
  const VERIFIED = { ...UNVERIFIED, terverifikasi: true };
  const SENTINEL = new Error("sentinel: reached the transaction");
  const fakePrisma = () => ({ $transaction: vi.fn(async () => { throw SENTINEL; }) });

  it("registerSelf -> 403 BELUM_TERVERIFIKASI, no transaction", async () => {
    const prisma = fakePrisma();
    await expect(registrationService.registerSelf(UNVERIFIED, "1", { posisi: "MID" }, { prisma })).rejects.toMatchObject({
      status: 403,
      code: "BELUM_TERVERIFIKASI",
      message: PESAN_403,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("registerSelf for a verified member passes the check", async () => {
    const prisma = fakePrisma();
    await expect(registrationService.registerSelf(VERIFIED, "1", { posisi: "MID" }, { prisma })).rejects.toBe(SENTINEL);
  });

  it("pesan -> 403 BELUM_TERVERIFIKASI, no transaction", async () => {
    const prisma = fakePrisma();
    await expect(pesananMerchandiseService.pesan(UNVERIFIED, "1", { ukuran: "M", jumlah: 1 }, { prisma })).rejects.toMatchObject({
      status: 403,
      code: "BELUM_TERVERIFIKASI",
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("pesan for a verified member passes the check", async () => {
    const prisma = fakePrisma();
    await expect(pesananMerchandiseService.pesan(VERIFIED, "1", { ukuran: "M", jumlah: 1 }, { prisma })).rejects.toBe(SENTINEL);
  });

  it("cancel paths are not blocked (cancelSelf, batalOlehMember go on to the DB)", async () => {
    const coba = async (fn) => {
      const prisma = fakePrisma();
      const err = await fn(prisma).then(() => null, (e) => e);
      // whatever the fake DB answers, it is not the verification refusal
      expect(err && err.code).not.toBe("BELUM_TERVERIFIKASI");
      expect(err && err.status).not.toBe(403);
    };
    await coba((prisma) => registrationService.cancelSelf(UNVERIFIED, "1", { prisma }));
    await coba((prisma) => pesananMerchandiseService.batalOlehMember(UNVERIFIED, "1", { prisma }));
  });

  it("admin adding a participant is not blocked (no session user involved)", async () => {
    const prisma = fakePrisma();
    await expect(registrationService.adminAddParticipant("1", "40", "MID", { prisma })).rejects.toBe(SENTINEL);
  });
});

// ---------------------------------------------------------------------------
// requireAuth + toSessionUser
// ---------------------------------------------------------------------------
describe("requireAuth: req.user.terverifikasi from the DB row", () => {
  const SECRET = "dummy-jwt-secret-status-unverified";
  const run = async (dbUser) => {
    const saved = process.env.JWT_SECRET;
    process.env.JWT_SECRET = SECRET;
    try {
      const token = authService.signToken({ id: dbUser.id, username: dbUser.username, role: dbUser.role, tokenVersion: 0 });
      const req = { headers: { authorization: `Bearer ${token}` }, method: "GET", originalUrl: "/api/me" };
      const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
      const next = vi.fn();
      await createRequireAuth({ findUserById: async () => dbUser })(req, res, next);
      expect(next).toHaveBeenCalledOnce();
      return req.user;
    } finally {
      if (saved === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = saved;
    }
  };
  const basis = { id: 4, username: "081200000040", role: "user", isActive: true, playerId: 40, mustChangePassword: false, tokenVersion: 0 };

  it("unverified -> false; verified / admin-made -> true", async () => {
    expect((await run({ ...basis, daftarMandiri: true, disetujuiPada: null })).terverifikasi).toBe(false);
    expect((await run({ ...basis, daftarMandiri: true, disetujuiPada: new Date() })).terverifikasi).toBe(true);
    expect((await run({ ...basis, daftarMandiri: false, disetujuiPada: null })).terverifikasi).toBe(true);
  });

  it("a DB row without the verification columns -> terverifikasi false (fail-closed), and is refused", async () => {
    const u = await run(basis);
    expect(u.terverifikasi).toBe(false);
    expect(() => statusAkun.assertTerverifikasi(u)).toThrow(PESAN_403);
    // admin-made account (daftarMandiri false) -> true, passes
    const admin = await run({ ...basis, role: "admin", daftarMandiri: false });
    expect(admin.terverifikasi).toBe(true);
    expect(() => statusAkun.assertTerverifikasi(admin)).not.toThrow();
  });

  it("toSessionUser.terverifikasi is always a boolean, true only on positive proof", () => {
    const T = new Date("2026-12-20T02:00:00Z");
    const kasus = [
      [{ daftarMandiri: false, disetujuiPada: null }, true], // admin-made
      [{ daftarMandiri: false }, true],
      [{ daftarMandiri: true, disetujuiPada: T }, true],
      [{ daftarMandiri: true, disetujuiPada: null }, false],
      [{ daftarMandiri: true }, false],
      [{}, false],
      [{ daftarMandiri: null, disetujuiPada: T }, false],
      [{ daftarMandiri: 0 }, false],
    ];
    for (const [kolom, hasil] of kasus) {
      const out = authService.toSessionUser({ ...basis, ...kolom });
      expect(out.terverifikasi, JSON.stringify(kolom)).toBe(hasil);
      expect(authService.sudahTerverifikasi({ ...basis, ...kolom })).toBe(hasil);
    }
    expect(authService.sudahTerverifikasi(null)).toBe(false);
  });

  it("the default requireAuth loads daftarMandiri and disetujuiPada", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "middleware", "auth.js"), "utf8");
    const blok = src.slice(src.indexOf("findUserById: (id) =>"), src.indexOf("return defaultRequireAuth"));
    expect(blok).toMatch(/daftarMandiri: true/);
    expect(blok).toMatch(/disetujuiPada: true/);
    // and the rest that toSessionUser / the checks read
    for (const f of ["id", "username", "role", "isActive", "playerId", "mustChangePassword", "tokenVersion"]) {
      expect(blok).toMatch(new RegExp(`\\b${f}: true`));
    }
  });
});

// ---------------------------------------------------------------------------
// Privacy of email
// ---------------------------------------------------------------------------
describe("email privacy", () => {
  const pemain = { id: 1, nama: "Pemain Dummy", noHp: "081200000001", email: "pemain1@contoh.test", isActive: true };

  it("PRIVATE_PLAYER_FIELDS has noHp and email", () => {
    expect([...playerPrivacy.PRIVATE_PLAYER_FIELDS].sort()).toEqual(["email", "noHp"]);
  });

  it("forViewer strips email for members at every depth, keeps it for admins", () => {
    const event = {
      id: 9,
      participants: [{ id: 1, player: pemain }],
      assignments: [{ player: pemain }],
      teams: [{ players: [pemain] }],
    };
    const m = playerPrivacy.forViewer({ role: "user" }, event);
    expect(JSON.stringify(m)).not.toContain("contoh.test");
    expect(JSON.stringify(m)).not.toContain('"email"');
    expect(playerPrivacy.forViewer({ role: "user" }, [pemain])[0]).not.toHaveProperty("email");
    expect(playerPrivacy.forViewer({ role: "admin" }, [pemain])[0].email).toBe("pemain1@contoh.test");
  });

  it("own profile selects email (GET /api/me/profile)", async () => {
    expect(memberService.PROFILE_SELECT.email).toBe(true);
    const prisma = {
      player: { findUnique: vi.fn(async () => ({ ...pemain, tglBergabung: new Date("2026-01-01"), participants: [], assignments: [] })) },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: { groupBy: vi.fn(async () => []) },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findMany: vi.fn(async () => []) },
    };
    const out = await memberService.getMyProfile({ id: 2, role: "user", playerId: 1 }, { prisma });
    expect(out.email).toBe("pemain1@contoh.test");
  });

  it("no service select allowlist for member payloads names email", () => {
    // Explicit player selects that reach members (leaderboard, pertandingan,
    // merchandise, drawing) must never list email; only memberService (own
    // profile) may.
    const dir = path.join(__dirname, "..", "services");
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".js"))) {
      if (["memberService.js", "playerService.js", "emailPemain.js", "playerPrivacy.js", "daftarService.js", "statusAkun.js"].includes(f)) continue;
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/\bemail\b/);
    }
  });
});

// ---------------------------------------------------------------------------
// Migration
// ---------------------------------------------------------------------------
describe("migration 20261223090000_status_unverified_email", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261223090000_status_unverified_email";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  it("comes right after daftar_mandiri", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261222090000_daftar_mandiri") + 1);
  });

  it("exactly four statements, in this order: email column, email type/nullability, players, users", () => {
    expect(statements).toEqual([
      'ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "email" TEXT',
      'ALTER TABLE "players" ALTER COLUMN "email" TYPE TEXT, ALTER COLUMN "email" DROP NOT NULL',
      'UPDATE "players" SET "is_active" = true WHERE "id" IN (SELECT "player_id" FROM "users" WHERE "daftar_mandiri" AND "disetujui_pada" IS NULL AND NOT "is_active" AND "player_id" IS NOT NULL)',
      'UPDATE "users" SET "is_active" = true WHERE "daftar_mandiri" AND "disetujui_pada" IS NULL AND NOT "is_active"',
    ]);
  });

  it("never drops (except DROP NOT NULL on email), deletes or touches other tables", () => {
    const tanpaDropNotNull = statements.join(";\n").replace(/ALTER COLUMN "email" DROP NOT NULL/g, "");
    expect(tanpaDropNotNull).not.toMatch(/DROP|DELETE|TRUNCATE|CREATE TABLE|UNIQUE|INDEX|"events"|"login_attempts"/i);
    expect(statements.join(";").match(/DROP/gi)).toHaveLength(1);
  });

  it("an existing hand-made email column is coerced to nullable TEXT after the IF NOT EXISTS add", () => {
    const add = statements.findIndex((s) => s.includes("ADD COLUMN IF NOT EXISTS \"email\""));
    const alter = statements.findIndex((s) => s.includes('ALTER COLUMN "email" TYPE TEXT'));
    expect(add).toBe(0);
    expect(alter).toBe(add + 1);
    expect(statements[alter]).toMatch(/ALTER COLUMN "email" DROP NOT NULL$/);
    // no USING / DEFAULT / SET NOT NULL tricks
    expect(statements[alter]).not.toMatch(/USING|DEFAULT|SET NOT NULL/i);
  });
});
