/**
 * F2: member accounts linked to players (userService), with a fake Prisma.
 */
import { describe, it, expect, vi } from "vitest";
import userService from "../services/userService";

const { createAccountForPlayer, updateUser, resetPassword, createUser, listUsers, validateUserUpdate } = userService;

const fastBcrypt = { hash: async (pw) => `hashed:${pw}` };

function makeDb({ players = [], users = [] } = {}) {
  const findUser = (where) =>
    users.find((u) =>
      where.id !== undefined
        ? u.id === where.id
        : where.username !== undefined
          ? u.username === where.username
          : u.playerId === where.playerId,
    ) || null;
  const db = {
    // Login rate limit unlock after resetPassword (A12): 0 rows deleted.
    $executeRaw: vi.fn(async () => 0),
    // resetPassword / deactivation run in a transaction (lupa password,
    // rencana 2026-12-23): the fake runs the callback on itself.
    $transaction: vi.fn(async (fn) => fn(db)),
    permintaanResetPassword: { updateMany: vi.fn(async () => ({ count: 0 })) },
    player: {
      findUnique: vi.fn(async ({ where }) => players.find((p) => p.id === where.id) || null),
    },
    user: {
      findUnique: vi.fn(async ({ where }) => findUser(where)),
      findMany: vi.fn(async () => users),
      create: vi.fn(async ({ data }) => ({ id: 100, ...data })),
      update: vi.fn(async ({ where, data }) => ({ ...findUser(where), ...data })),
    },
  };
  return db;
}

const PLAYERS = [
  { id: 1, isActive: true },
  { id: 2, isActive: true },
  { id: 3, isActive: false },
];
const USERS = [
  { id: 10, username: "admin_dummy", role: "admin", playerId: null },
  { id: 11, username: "member_dummy", role: "user", playerId: 2 },
  { id: 12, username: "member_dua", role: "user", playerId: null },
];
const deps = (db) => ({ prisma: db, bcrypt: fastBcrypt });

describe("createAccountForPlayer", () => {
  it("creates a role 'user' account linked to the player with mustChangePassword", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await createAccountForPlayer("1", { username: " pemain_satu ", password: "password-dummy-1" }, deps(db));
    const { data, select } = db.user.create.mock.calls[0][0];
    expect(data).toEqual({
      username: "pemain_satu",
      passwordHash: "hashed:password-dummy-1",
      role: "user",
      playerId: 1,
      mustChangePassword: true,
    });
    expect(select).not.toHaveProperty("passwordHash");
  });

  it("404 when the player does not exist (or id is invalid)", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    for (const id of ["99", "abc", "0"]) {
      await expect(
        createAccountForPlayer(id, { username: "pemain_x", password: "password-dummy-1" }, deps(db)),
      ).rejects.toMatchObject({ status: 404 });
    }
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it("400 when the player is inactive", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await expect(
      createAccountForPlayer("3", { username: "pemain_x", password: "password-dummy-1" }, deps(db)),
    ).rejects.toMatchObject({ status: 400, message: "Player is not active." });
  });

  it("409 when the player already has an account", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await expect(
      createAccountForPlayer("2", { username: "pemain_x", password: "password-dummy-1" }, deps(db)),
    ).rejects.toMatchObject({ status: 409, message: "This player already has an account." });
  });

  it("409 when the username is taken; 400 for bad username/password", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await expect(
      createAccountForPlayer("1", { username: "member_dua", password: "password-dummy-1" }, deps(db)),
    ).rejects.toMatchObject({ status: 409, message: "Username is already taken." });
    await expect(createAccountForPlayer("1", { username: "a b", password: "password-dummy-1" }, deps(db)))
      .rejects.toMatchObject({ status: 400 });
    await expect(createAccountForPlayer("1", { username: "pemain_x", password: "short" }, deps(db)))
      .rejects.toMatchObject({ status: 400 });
    await expect(createAccountForPlayer("1", undefined, deps(db))).rejects.toMatchObject({ status: 400 });
  });

  it("maps a P2002 race on player_id to 409", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    db.user.create.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002", meta: { target: ["player_id"] } }));
    await expect(
      createAccountForPlayer("1", { username: "pemain_x", password: "password-dummy-1" }, deps(db)),
    ).rejects.toMatchObject({ status: 409, message: "This player already has an account." });
  });
});

describe("createUser (POST /api/users)", () => {
  it("new accounts must change their password at first login", async () => {
    const db = makeDb({ users: USERS });
    await createUser({ username: "baru_dummy", password: "password-dummy-1" }, deps(db));
    expect(db.user.create.mock.calls[0][0].data).toMatchObject({ role: "user", mustChangePassword: true });
  });
});

describe("validateUserUpdate: playerId", () => {
  it("accepts a positive integer or null", () => {
    expect(validateUserUpdate(1, 2, { playerId: 5 })).toEqual({ playerId: 5 });
    expect(validateUserUpdate(1, 2, { playerId: null })).toEqual({ playerId: null });
  });

  it("rejects other values", () => {
    for (const playerId of ["5", 0, -1, 1.5, {}, true]) {
      expect(() => validateUserUpdate(1, 2, { playerId })).toThrow(/playerId/);
    }
  });
});

describe("updateUser: link / unlink player", () => {
  const admin = { id: 10 };

  it("links a free active player", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await updateUser(admin, "12", { playerId: 1 }, deps(db));
    expect(db.user.update.mock.calls[0][0]).toMatchObject({ where: { id: 12 }, data: { playerId: 1 } });
  });

  it("unlinks with playerId null", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await updateUser(admin, "11", { playerId: null }, deps(db));
    expect(db.user.update.mock.calls[0][0].data).toEqual({ playerId: null });
    expect(db.player.findUnique).not.toHaveBeenCalled();
  });

  it("409 when the player is linked to another account", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await expect(updateUser(admin, "12", { playerId: 2 }, deps(db))).rejects.toMatchObject({ status: 409 });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("re-linking the same player to the same account is fine", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await updateUser(admin, "11", { playerId: 2 }, deps(db));
    expect(db.user.update).toHaveBeenCalledOnce();
  });

  it("404 when the player does not exist, 400 when inactive, 404 for unknown user", async () => {
    const db = makeDb({ players: PLAYERS, users: USERS });
    await expect(updateUser(admin, "12", { playerId: 99 }, deps(db))).rejects.toMatchObject({ status: 404, message: "Player not found." });
    await expect(updateUser(admin, "12", { playerId: 3 }, deps(db))).rejects.toMatchObject({ status: 400 });
    await expect(updateUser(admin, "999", { playerId: 1 }, deps(db))).rejects.toMatchObject({ status: 404, message: "User not found." });
  });
});

// Keputusan T7 (rencana 2026-12-27): no promotion while a 6-digit temporary
// password is still valid; the admin resets the password manually first.
describe("updateUser: promotion with a temporary password", () => {
  const admin = { id: 10 };
  const NOW = new Date("2026-12-27T10:00:00Z");
  const JAM = 60 * 60 * 1000;
  const akun = (passwordSementaraSampai, role = "user") => ({
    id: 20,
    username: "member_sementara",
    role,
    playerId: null,
    passwordSementaraSampai,
  });
  const depsNow = (db) => ({ ...deps(db), now: NOW });

  it.each(["eo", "keuangan", "pengurus", "admin"])("user -> %s while the temporary password is valid: 409, nothing written", async (role) => {
    const db = makeDb({ users: [akun(new Date(NOW.getTime() + 47 * JAM))] });
    await expect(updateUser(admin, "20", { role }, depsNow(db))).rejects.toMatchObject({
      status: 409,
      message: userService.PESAN_PASSWORD_SEMENTARA_PROMOSI,
    });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("the message asks for a manual reset", () => {
    expect(userService.PESAN_PASSWORD_SEMENTARA_PROMOSI).toMatch(/reset password manual dulu/i);
  });

  it("also refused when combined with other fields (isActive)", async () => {
    const db = makeDb({ users: [akun(new Date(NOW.getTime() + JAM))] });
    await expect(updateUser(admin, "20", { role: "eo", isActive: true }, depsNow(db))).rejects.toMatchObject({ status: 409 });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("allowed after a manual reset (passwordSementaraSampai null)", async () => {
    const db = makeDb({ users: [akun(null)] });
    await updateUser(admin, "20", { role: "eo" }, depsNow(db));
    expect(db.user.update.mock.calls[0][0]).toMatchObject({ where: { id: 20 }, data: { role: "eo" } });
  });

  it("allowed once the temporary password has expired (it cannot log in any more)", async () => {
    const db = makeDb({ users: [akun(new Date(NOW.getTime() - 1))] });
    await updateUser(admin, "20", { role: "keuangan" }, depsNow(db));
    expect(db.user.update).toHaveBeenCalledOnce();
  });

  it("other updates of such an account are not blocked: same role, back to member, isActive", async () => {
    const valid = new Date(NOW.getTime() + JAM);
    const db = makeDb({ users: [akun(valid)] });
    await updateUser(admin, "20", { role: "user" }, depsNow(db));
    await updateUser(admin, "20", { isActive: true }, depsNow(db));
    const staf = makeDb({ users: [akun(valid, "eo")] });
    await updateUser(admin, "20", { role: "user" }, depsNow(staf));
    expect(db.user.update).toHaveBeenCalledTimes(2);
    expect(staf.user.update).toHaveBeenCalledOnce();
  });
});

describe("resetPassword (admin)", () => {
  const admin = { id: 10 };

  it("sets the hash, mustChangePassword=true and bumps tokenVersion", async () => {
    const db = makeDb({ users: USERS });
    await resetPassword(admin, "11", "password-dummy-9", deps(db));
    const { where, data } = db.user.update.mock.calls[0][0];
    expect(where).toEqual({ id: 11 });
    expect(data).toEqual({
      passwordHash: "hashed:password-dummy-9",
      mustChangePassword: true,
      tokenVersion: { increment: 1 },
      passwordSementaraSampai: null, // manual password: no expiry
    });
  });

  it("404 for unknown user, no update", async () => {
    const db = makeDb({ users: USERS });
    await expect(resetPassword(admin, "999", "password-dummy-9", deps(db))).rejects.toMatchObject({ status: 404 });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it.each(["10", 10, "010"])(
    "400 when the admin targets their own id (%s), no update",
    async (id) => {
      const db = makeDb({ users: USERS });
      await expect(resetPassword(admin, id, "password-dummy-9", deps(db))).rejects.toMatchObject({
        status: 400,
        message: "Use your profile to change your own password.",
      });
      expect(db.user.findUnique).not.toHaveBeenCalled();
      expect(db.user.update).not.toHaveBeenCalled();
    },
  );

  it("own id is rejected even when the password is invalid (clear message first)", async () => {
    const db = makeDb({ users: USERS });
    await expect(resetPassword(admin, "10", "x", deps(db))).rejects.toMatchObject({
      status: 400,
      message: "Use your profile to change your own password.",
    });
  });

  it("unlocks the user's login rate limit rows by username hash (A12)", async () => {
    const { buatKunci } = await import("../services/loginRateLimitService");
    const db = makeDb({ users: USERS });
    await resetPassword(admin, "11", "password-dummy-9", { ...deps(db), secret: "dummy-secret" });
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
    const q = db.$executeRaw.mock.calls[0][0];
    expect(q.sql).toMatch(/DELETE FROM "login_attempts" WHERE "username_hash" = \?/);
    expect(q.values).toEqual([buatKunci("u", "member_dummy", null, "dummy-secret")]);
    // after the user update
    expect(db.user.update.mock.invocationCallOrder[0]).toBeLessThan(db.$executeRaw.mock.invocationCallOrder[0]);
  });

  it("reset still succeeds when the unlock fails (e.g. table not migrated)", async () => {
    const db = makeDb({ users: USERS });
    db.$executeRaw.mockRejectedValueOnce(Object.assign(new Error("missing"), { code: "P2021" }));
    const logger = { error: vi.fn(), warn: vi.fn() };
    await expect(
      resetPassword(admin, "11", "password-dummy-9", { ...deps(db), secret: "dummy-secret", logger }),
    ).resolves.toBeUndefined();
    expect(db.user.update).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith("login rate limit: unlock failed", { galat: "P2021" });
  });

  it("no unlock when the reset itself fails", async () => {
    const db = makeDb({ users: USERS });
    await expect(
      resetPassword(admin, "999", "password-dummy-9", { ...deps(db), secret: "dummy-secret" }),
    ).rejects.toMatchObject({ status: 404 });
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });

  it("another admin's password can still be reset", async () => {
    const db = makeDb({ users: [...USERS, { id: 20, username: "admin_dua", role: "admin", playerId: null }] });
    await resetPassword(admin, "20", "password-dummy-9", deps(db));
    expect(db.user.update.mock.calls[0][0].where).toEqual({ id: 20 });
  });
});

describe("listUsers", () => {
  it("returns playerId and the linked player's name, never passwordHash", async () => {
    const db = makeDb();
    db.user.findMany.mockResolvedValueOnce([
      { id: 11, username: "member_dummy", playerId: 2, player: { id: 2, nama: "Pemain Dummy" } },
      { id: 12, username: "member_dua", playerId: null, player: null },
    ]);
    const users = await listUsers(deps(db));
    expect(users[0]).toMatchObject({ playerId: 2, player: { id: 2, nama: "Pemain Dummy" } });
    expect(users[1]).toMatchObject({ playerId: null, player: null });
    const { select } = db.user.findMany.mock.calls[0][0];
    expect(select).not.toHaveProperty("passwordHash");
    expect(select).not.toHaveProperty("tokenVersion");
    // noHp of the linked player: admin-only list, to check a claim (rencana 2026-12-28 K5)
    expect(select.player).toEqual({ select: { id: true, nama: true, noHp: true } });
  });
});

describe("staff roles (rencana 2026-12-27): create, PATCH, random reset", () => {
  const admin = { id: 10 };
  const STAF = [
    { id: 30, username: "eo_dummy", role: "eo", playerId: null },
    { id: 31, username: "keuangan_dummy", role: "keuangan", playerId: null },
    { id: 32, username: "pengurus_dummy", role: "pengurus", playerId: null },
  ];
  // makeDb plus a conditional updateMany (resetPasswordAcak writes with
  // where { id, role }) over the same rows.
  function makeDbStaf(users) {
    const db = makeDb({ users });
    db.user.updateMany = vi.fn(async ({ where }) => ({
      count: users.filter((u) => u.id === where.id && (where.role === undefined || u.role === where.role)).length,
    }));
    return db;
  }

  it("POST /api/users with role 'eo' is accepted", async () => {
    const db = makeDb({ users: USERS });
    await createUser({ username: "eo_baru", password: "password-dummy-1", role: "eo" }, deps(db));
    expect(db.user.create.mock.calls[0][0].data).toMatchObject({ username: "eo_baru", role: "eo" });
  });

  it("POST /api/users with role 'superadmin' -> 400, nothing created", async () => {
    const db = makeDb({ users: USERS });
    await expect(
      createUser({ username: "x_dummy", password: "password-dummy-1", role: "superadmin" }, deps(db)),
    ).rejects.toMatchObject({ status: 400 });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it.each(["eo", "keuangan", "pengurus", "user", "admin"])("PATCH role '%s' on a member is accepted", async (role) => {
    const db = makeDb({ users: USERS });
    await updateUser(admin, "11", { role }, deps(db));
    expect(db.user.update.mock.calls[0][0]).toMatchObject({ where: { id: 11 }, data: { role } });
  });

  it("PATCH role 'superadmin' -> 400, no lookup and no update", async () => {
    const db = makeDb({ users: USERS });
    await expect(updateUser(admin, "11", { role: "superadmin" }, deps(db))).rejects.toMatchObject({ status: 400 });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it.each(STAF.map((u) => [u.role, u.id]))(
    "resetPasswordAcak on a '%s' account -> 409 PESAN_ACAK_UNTUK_ADMIN, nothing written",
    async (_role, id) => {
      const db = makeDbStaf([...USERS, ...STAF]);
      await expect(userService.resetPasswordAcak(admin, String(id), deps(db))).rejects.toMatchObject({
        status: 409,
        message: userService.PESAN_ACAK_UNTUK_ADMIN,
      });
      expect(db.user.update).not.toHaveBeenCalled();
      expect(db.user.updateMany).not.toHaveBeenCalled();
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );

  it("manual reset of a staff account still works", async () => {
    const db = makeDbStaf([...USERS, ...STAF]);
    await resetPassword(admin, "30", "password-dummy-9", deps(db));
    expect(db.user.update.mock.calls[0][0].where).toEqual({ id: 30 });
  });

  it("resetPasswordAcak on a member writes only where role = 'user'", async () => {
    const db = makeDbStaf([...USERS, ...STAF]);
    const hasil = await userService.resetPasswordAcak(admin, "11", { ...deps(db), randomInt: () => 1234 });
    expect(hasil).toEqual({ passwordSementara: "001234" });
    expect(db.user.updateMany.mock.calls[0][0].where).toEqual({ id: 11, role: "user" });
  });

  it("resetPasswordAcak: member promoted to 'keuangan' in between -> 409 (conditional update)", async () => {
    const users = [...USERS.map((u) => ({ ...u })), ...STAF];
    const db = makeDbStaf(users);
    const asli = db.user.findUnique;
    // findUnique still sees the member row; the role changes before the write.
    db.user.findUnique = vi.fn(async (args) => {
      const row = await asli(args);
      const target = users.find((u) => u.id === 11);
      const salinan = row && { ...row };
      target.role = "keuangan";
      return salinan;
    });
    await expect(userService.resetPasswordAcak(admin, "11", deps(db))).rejects.toMatchObject({
      status: 409,
      message: userService.PESAN_ACAK_UNTUK_ADMIN,
    });
  });
});
