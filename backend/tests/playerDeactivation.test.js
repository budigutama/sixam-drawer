/**
 * F2: deactivating a player also deactivates the linked account (one
 * transaction); an admin cannot deactivate the player linked to their own
 * account. Uses a fake Prisma; no database.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const playerService = require("../services/playerService.js");
const prisma = require("../services/database.js");

const { writePlayerUpdate, assertNotOwnPlayer, withAccountSummary, OWN_PLAYER_DEACTIVATION_ERROR } = playerService;

function fakeDb() {
  const log = [];
  const tx = {
    player: { update: vi.fn(async (args) => { log.push(["player.update", args]); return { id: args.where.id, ...args.data }; }) },
    user: { updateMany: vi.fn(async (args) => { log.push(["user.updateMany", args]); return { count: 1 }; }) },
    permintaanResetPassword: {
      updateMany: vi.fn(async (args) => { log.push(["permintaanResetPassword.updateMany", args]); return { count: 1 }; }),
    },
  };
  const db = {
    log,
    tx,
    player: { update: vi.fn(async (args) => { log.push(["player.update(no tx)", args]); return { id: args.where.id, ...args.data }; }) },
    user: { updateMany: vi.fn() },
    $transaction: vi.fn(async (fn) => fn(tx)),
  };
  return db;
}

describe("writePlayerUpdate", () => {
  it("isActive=false: player and linked account deactivated in one transaction", async () => {
    const db = fakeDb();
    await writePlayerUpdate(db, 7, { isActive: false }, { id: 3 });
    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(db.log).toEqual([
      ["player.update", { where: { id: 7 }, data: { isActive: false } }],
      ["user.updateMany", { where: { playerId: 7, isActive: true }, data: { isActive: false } }],
      // lupa password (rencana 2026-12-23): the account's waiting request is closed in the same transaction
      [
        "permintaanResetPassword.updateMany",
        {
          where: { user: { is: { playerId: 7 } }, status: "menunggu" },
          data: { status: "dibatalkan", kunciMenunggu: null, diprosesPada: expect.any(Date), diprosesOleh: 3 },
        },
      ],
    ]);
    expect(db.user.updateMany).not.toHaveBeenCalled();
  });

  it("reactivating a player does NOT reactivate the account", async () => {
    const db = fakeDb();
    await writePlayerUpdate(db, 7, { isActive: true });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.tx.user.updateMany).not.toHaveBeenCalled();
    expect(db.tx.permintaanResetPassword.updateMany).not.toHaveBeenCalled();
    expect(db.user.updateMany).not.toHaveBeenCalled();
  });

  it("other updates are a plain player update", async () => {
    const db = fakeDb();
    await writePlayerUpdate(db, 7, { skillPot: 3 });
    expect(db.player.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { skillPot: 3 } });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("a failing account update rejects the whole transaction", async () => {
    const db = fakeDb();
    db.tx.user.updateMany.mockRejectedValueOnce(new Error("boom"));
    await expect(writePlayerUpdate(db, 7, { isActive: false })).rejects.toThrow("boom");
  });
});

describe("assertNotOwnPlayer", () => {
  it("400 when the actor's own linked player is deactivated", () => {
    expect(() => assertNotOwnPlayer({ id: 1, role: "admin", playerId: 7 }, 7)).toThrow(OWN_PLAYER_DEACTIVATION_ERROR);
    try {
      assertNotOwnPlayer({ id: 1, playerId: 7 }, 7);
    } catch (err) {
      expect(err.status).toBe(400);
    }
  });

  it("allows other players and actors without a linked player", () => {
    expect(() => assertNotOwnPlayer({ id: 1, playerId: 8 }, 7)).not.toThrow();
    expect(() => assertNotOwnPlayer({ id: 1, playerId: null }, 7)).not.toThrow();
    expect(() => assertNotOwnPlayer(undefined, 7)).not.toThrow();
  });
});

describe("deletePlayer / updatePlayer (service, Prisma spied)", () => {
  const admin = { id: 1, role: "admin", playerId: 5 };
  let tx;

  beforeEach(() => {
    vi.restoreAllMocks();
    tx = {
      player: { update: vi.fn(async (a) => ({ id: a.where.id, ...a.data })) },
      user: { updateMany: vi.fn(async () => ({ count: 1 })) },
      permintaanResetPassword: { updateMany: vi.fn(async () => ({ count: 0 })) },
    };
    vi.spyOn(prisma.player, "findUnique").mockImplementation(async ({ where }) => ({ id: where.id, isActive: true }));
    vi.spyOn(prisma.player, "update").mockImplementation(async (a) => ({ id: a.where.id, ...a.data }));
    vi.spyOn(prisma, "$transaction").mockImplementation(async (fn) => fn(tx));
  });

  it("DELETE own linked player -> 400, nothing written", async () => {
    await expect(playerService.deletePlayer("5", admin)).rejects.toMatchObject({ status: 400, message: OWN_PLAYER_DEACTIVATION_ERROR });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("PUT isActive=false on own linked player -> 400; other fields still allowed", async () => {
    await expect(playerService.updatePlayer("5", { isActive: false }, admin)).rejects.toMatchObject({ status: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await playerService.updatePlayer("5", { skillPot: 2 }, admin);
    expect(prisma.player.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { skillPot: 2 } });
  });

  it("DELETE a player linked to another (admin) account deactivates that account", async () => {
    await playerService.deletePlayer("6", admin);
    expect(tx.player.update).toHaveBeenCalledWith({ where: { id: 6 }, data: { isActive: false } });
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { playerId: 6, isActive: true }, data: { isActive: false } });
    expect(tx.permintaanResetPassword.updateMany).toHaveBeenCalledWith({
      where: { user: { is: { playerId: 6 } }, status: "menunggu" },
      data: { status: "dibatalkan", kunciMenunggu: null, diprosesPada: expect.any(Date), diprosesOleh: admin.id },
    });
  });

  it("PUT isActive=false deactivates the linked account in a transaction", async () => {
    await playerService.updatePlayer("6", { isActive: false, nama: "Pemain Dummy" }, admin);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(tx.user.updateMany).toHaveBeenCalledOnce();
  });

  it("PUT with a non-boolean isActive -> 400", async () => {
    await expect(playerService.updatePlayer("6", { isActive: "false" }, admin)).rejects.toMatchObject({ status: 400 });
  });
});

describe("withAccountSummary (admin player list)", () => {
  it("replaces the user relation with { userId, username, isActive } or null", () => {
    expect(withAccountSummary({ id: 1, nama: "Pemain Dummy", user: { id: 3, username: "member_dummy", isActive: true } }))
      .toEqual({ id: 1, nama: "Pemain Dummy", account: { userId: 3, username: "member_dummy", isActive: true } });
    expect(withAccountSummary({ id: 2, nama: "Pemain Dua", user: null })).toEqual({ id: 2, nama: "Pemain Dua", account: null });
  });
});
