/**
 * F3: event registration (registrationService) and the admin participant
 * endpoints that share its quota checks. No database: a fake Prisma client
 * records whether calls happen inside $transaction.
 */
import { describe, it, expect, vi } from "vitest";
import registrationService from "../services/registrationService";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const {
  hitungKuota,
  cekPendaftaranTerbuka,
  assertKuotaCukup,
  assertPenguranganKuota,
  isHiddenFor,
  registerSelf,
  cancelSelf,
  getQuota,
  adminAddParticipant,
  adminUpdateParticipant,
  adminRemoveParticipant,
  MSG,
} = registrationService;

const NOW = new Date("2026-06-01T10:00:00Z");
const FUTURE = new Date("2026-06-10T07:00:00Z");
const PAST = new Date("2026-05-30T07:00:00Z");

// 2-2-1 x 2 teams: GK 2, DEF 4, MID 4, FW 2, total 12
const footballEvent = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  status: "open",
  tglEvent: FUTURE,
  batasDaftar: null,
  jumlahTim: 2,
  formasi: "2-2-1",
  kuota: null,
  ...over,
});

const touringEvent = (over = {}) => ({
  id: 2,
  judul: "Touring Dummy",
  jenis: "non_football",
  jenisKegiatan: "Touring",
  status: "open",
  tglEvent: FUTURE,
  batasDaftar: null,
  jumlahTim: null,
  formasi: null,
  kuota: 3,
  ...over,
});

const pemain = (over = {}) => ({ id: 10, nama: "Pemain Dummy", posisiDefault: "MID", skillPot: 2, isActive: true, ...over });

const peserta = (n, posisi, startId = 100) =>
  Array.from({ length: n }, (_, i) => ({ id: startId + i, playerId: 500 + startId + i, posisiUntukEvent: posisi }));

const MEMBER = { id: 7, role: "user", playerId: 10, terverifikasi: true };

/**
 * Fake Prisma. `tx` is what the transaction callback receives; the top-level
 * client has its own $queryRaw so a lock outside the transaction is visible.
 */
function makeDb({
  event = footballEvent(),
  player = pemain(),
  participants = [],
  assignments = 0,
  existing = null,
  byId = {},
  createImpl,
  pointCount = 0,
} = {}) {
  const state = { inTx: false, lockedInTx: [], createdInTx: [] };
  const tx = {
    $queryRaw: vi.fn(async () => {
      state.lockedInTx.push(state.inTx);
      return event ? [{ id: event.id }] : [];
    }),
    event: {
      findUnique: vi.fn(async () => event),
      update: vi.fn(async ({ data }) => ({ ...event, ...data })),
    },
    player: { findUnique: vi.fn(async () => player) },
    teamAssignment: { count: vi.fn(async () => assignments), deleteMany: vi.fn(async () => ({ count: 0 })) },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: {
      findMany: vi.fn(async () => participants),
      findUnique: vi.fn(async ({ where }) => {
        if (where.eventId_playerId) return existing;
        return byId[where.id] || null;
      }),
      create: vi.fn(async (args) => {
        state.createdInTx.push(state.inTx);
        if (createImpl) return createImpl(args);
        return { id: 999, ...args.data, player };
      }),
      update: vi.fn(async ({ where, data }) => ({ ...(byId[where.id] || {}), ...data })),
      delete: vi.fn(async ({ where }) => ({ id: where.id })),
    },
    // F4: point ledger; pointCount = rows for the event/player
    pointTransaction: { count: vi.fn(async () => pointCount) },
    // F5b: no matches / goals / MOTM in these tests
    pertandingan: { count: vi.fn(async () => 0) },
    kejadianPertandingan: { findMany: vi.fn(async () => []) },
    motmEvent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
  };
  const prisma = {
    ...tx,
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn) => {
      state.inTx = true;
      try {
        return await fn(tx);
      } finally {
        state.inTx = false;
      }
    }),
  };
  return { prisma, tx, state, deps: { prisma, now: NOW } };
}

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

// ---------------------------------------------------------------------------
// hitungKuota (pure)
// ---------------------------------------------------------------------------
describe("hitungKuota", () => {
  it("football: formation x jumlahTim, GK = 1 x jumlahTim", () => {
    const k = hitungKuota(footballEvent(), [...peserta(1, "GK"), ...peserta(3, "DEF", 200)]);
    expect(k.total).toBe(12);
    expect(k.terisi).toBe(4);
    expect(k.sisa).toBe(8);
    expect(k.perPosisi).toEqual({
      GK: { kuota: 2, terisi: 1, sisa: 1 },
      DEF: { kuota: 4, terisi: 3, sisa: 1 },
      MID: { kuota: 4, terisi: 0, sisa: 4 },
      FW: { kuota: 2, terisi: 0, sisa: 2 },
    });
  });

  it("football: 4-4-2 x 3 teams", () => {
    const k = hitungKuota(footballEvent({ formasi: "4-4-2", jumlahTim: 3 }), []);
    expect(k.total).toBe(33);
    expect(k.perPosisi.GK.kuota).toBe(3);
    expect(k.perPosisi.DEF.kuota).toBe(12);
    expect(k.perPosisi.FW.kuota).toBe(6);
  });

  it("football: sisa never below 0 when over-filled", () => {
    const k = hitungKuota(footballEvent(), peserta(3, "GK"));
    expect(k.perPosisi.GK).toEqual({ kuota: 2, terisi: 3, sisa: 0 });
  });

  it("football without usable formation/jumlahTim: kuota null instead of crashing", () => {
    for (const ev of [footballEvent({ formasi: null }), footballEvent({ jumlahTim: null }), footballEvent({ formasi: "x" })]) {
      const k = hitungKuota(ev, peserta(1, "GK"));
      expect(k.total).toBeNull();
      expect(k.sisa).toBeNull();
      expect(k.terisi).toBe(1);
      expect(k.perPosisi.GK).toEqual({ kuota: null, terisi: 1, sisa: null });
    }
  });

  it("events without jenis are treated as football (old rows)", () => {
    const { jenis: _j, ...old } = footballEvent();
    expect(hitungKuota(old, []).total).toBe(12);
  });

  it("non-football with kuota", () => {
    expect(hitungKuota(touringEvent(), peserta(2, null))).toEqual({ total: 3, terisi: 2, sisa: 1, perPosisi: null });
  });

  it("non-football with kuota null = no limit", () => {
    expect(hitungKuota(touringEvent({ kuota: null }), peserta(50, null))).toEqual({
      total: null,
      terisi: 50,
      sisa: null,
      perPosisi: null,
    });
  });

  it("handles missing participants", () => {
    expect(hitungKuota(touringEvent(), undefined).terisi).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// cekPendaftaranTerbuka (pure)
// ---------------------------------------------------------------------------
describe("cekPendaftaranTerbuka", () => {
  it("open, before tglEvent, no teams -> terbuka", () => {
    expect(cekPendaftaranTerbuka(footballEvent(), NOW, false)).toEqual({ terbuka: true });
  });

  it.each(["draft", "closed", "completed", undefined, "OPEN"])("status %s -> tertutup", (status) => {
    expect(cekPendaftaranTerbuka(footballEvent({ status }), NOW, false)).toEqual({ terbuka: false, alasan: MSG.NOT_OPEN });
  });

  it("uses batasDaftar when set", () => {
    expect(cekPendaftaranTerbuka(footballEvent({ batasDaftar: PAST }), NOW, false)).toEqual({
      terbuka: false,
      alasan: MSG.DEADLINE_PASSED,
    });
    expect(cekPendaftaranTerbuka(footballEvent({ batasDaftar: new Date("2026-06-01T10:00:01Z") }), NOW).terbuka).toBe(true);
  });

  it("falls back to tglEvent; now == deadline is closed", () => {
    expect(cekPendaftaranTerbuka(footballEvent({ tglEvent: PAST }), NOW).terbuka).toBe(false);
    expect(cekPendaftaranTerbuka(footballEvent({ tglEvent: NOW }), NOW).alasan).toBe(MSG.DEADLINE_PASSED);
  });

  it("accepts ISO strings (JSON)", () => {
    expect(cekPendaftaranTerbuka(footballEvent({ tglEvent: FUTURE.toISOString() }), NOW.toISOString()).terbuka).toBe(true);
  });

  it("football with saved teams -> tertutup; non-football ignores assignments", () => {
    expect(cekPendaftaranTerbuka(footballEvent(), NOW, true)).toEqual({ terbuka: false, alasan: MSG.TEAMS_DRAWN });
    expect(cekPendaftaranTerbuka(touringEvent(), NOW, true)).toEqual({ terbuka: true });
  });

  it("null event -> tertutup", () => {
    expect(cekPendaftaranTerbuka(null, NOW).terbuka).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// assertKuotaCukup (event changes)
// ---------------------------------------------------------------------------
describe("assertKuotaCukup", () => {
  it("football: smaller formation than registered per position -> 409", () => {
    // 5 DEF registered, 2-2-1 x 2 has 4 DEF places
    expect(() => assertKuotaCukup(footballEvent(), peserta(5, "DEF"))).toThrow(/DEF/);
    try {
      assertKuotaCukup(footballEvent(), peserta(5, "DEF"));
    } catch (err) {
      expect(err.status).toBe(409);
    }
  });

  it("football: enough places -> ok", () => {
    expect(() => assertKuotaCukup(footballEvent(), peserta(4, "DEF"))).not.toThrow();
  });

  it("non-football: kuota below participants -> 409; null kuota -> ok", () => {
    expect(() => assertKuotaCukup(touringEvent({ kuota: 1 }), peserta(2, null))).toThrow(/Quota cannot be lower/);
    expect(() => assertKuotaCukup(touringEvent({ kuota: null }), peserta(20, null))).not.toThrow();
  });
});

describe("assertPenguranganKuota (only lowered capacity is checked)", () => {
  const over = [...peserta(5, "DEF"), ...peserta(2, "GK", 200)]; // DEF 5 > 4 places

  it("unchanged capacity passes even when already over quota", () => {
    expect(() => assertPenguranganKuota(footballEvent(), footballEvent({ judul: "Baru", status: "closed" }), over)).not.toThrow();
  });

  it("raised capacity passes even when still over quota", () => {
    // 2-2-1 -> 2-2-2: FW up, DEF unchanged (still 5 > 4)
    expect(() => assertPenguranganKuota(footballEvent(), footballEvent({ formasi: "2-2-2" }), over)).not.toThrow();
  });

  it("lowered position that no longer fits -> 409; lowered position that fits -> ok", () => {
    const fewerTeams = footballEvent({ jumlahTim: 1 }); // GK 1 < 2 registered
    expect(() => assertPenguranganKuota(footballEvent(), fewerTeams, peserta(2, "GK"))).toThrow(/GK/);
    try {
      assertPenguranganKuota(footballEvent(), fewerTeams, peserta(2, "GK"));
    } catch (err) {
      expect(err.status).toBe(409);
    }
    // MID 4 -> 2 with 0 MID registered; DEF is over quota but not lowered.
    expect(() => assertPenguranganKuota(footballEvent(), footballEvent({ formasi: "3-1-1" }), peserta(5, "DEF"))).not.toThrow();
  });

  it("non-football: lower kuota checked, unchanged / higher / unlimited ok", () => {
    const five = peserta(5, null);
    expect(() => assertPenguranganKuota(touringEvent({ kuota: 3 }), touringEvent({ kuota: 3, judul: "x" }), five)).not.toThrow();
    expect(() => assertPenguranganKuota(touringEvent({ kuota: 3 }), touringEvent({ kuota: 4 }), five)).not.toThrow();
    expect(() => assertPenguranganKuota(touringEvent({ kuota: 3 }), touringEvent({ kuota: null }), five)).not.toThrow();
    expect(() => assertPenguranganKuota(touringEvent({ kuota: 3 }), touringEvent({ kuota: 2 }), five)).toThrow(/Quota cannot be lower/);
    expect(() => assertPenguranganKuota(touringEvent({ kuota: null }), touringEvent({ kuota: 4 }), five)).toThrow(/Quota cannot be lower/);
    expect(() => assertPenguranganKuota(touringEvent({ kuota: null }), touringEvent({ kuota: 5 }), five)).not.toThrow();
  });

  it("type change falls back to the full check", () => {
    expect(() => assertPenguranganKuota(touringEvent(), footballEvent({ jumlahTim: 1 }), peserta(2, "GK"))).toThrow(/GK/);
  });
});

describe("transactions", () => {
  it("interactive transactions use maxWait 5000 / timeout 10000", async () => {
    const db = makeDb();
    await registerSelf(MEMBER, 1, { posisi: "DEF" }, db.deps);
    expect(db.prisma.$transaction.mock.calls[0][1]).toEqual({ maxWait: 5000, timeout: 10000 });
  });

  it("P2028 (transaction timeout) is rethrown for toHttpError -> 503", async () => {
    const db = makeDb();
    const p2028 = Object.assign(new Error("Transaction API error: Unable to start a transaction in the given time."), {
      code: "P2028",
    });
    db.prisma.$transaction.mockRejectedValueOnce(p2028);
    await expect(registerSelf(MEMBER, 1, { posisi: "DEF" }, db.deps)).rejects.toBe(p2028);
  });
});

describe("isHiddenFor", () => {
  it("drafts are hidden from everyone but admins", () => {
    expect(isHiddenFor(MEMBER, footballEvent({ status: "draft" }))).toBe(true);
    expect(isHiddenFor(null, footballEvent({ status: "draft" }))).toBe(true);
    expect(isHiddenFor({ id: 1, role: "admin" }, footballEvent({ status: "draft" }))).toBe(false);
    expect(isHiddenFor(MEMBER, footballEvent({ status: "open" }))).toBe(false);
    expect(isHiddenFor(MEMBER, null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// registerSelf
// ---------------------------------------------------------------------------
describe("registerSelf", () => {
  it("registers the caller's own player with didaftarkanOleh='self', locked in a transaction", async () => {
    const db = makeDb();
    const result = await registerSelf(MEMBER, "1", { posisi: "DEF" }, db.deps);
    expect(result).toMatchObject({ eventId: 1, playerId: 10, posisiUntukEvent: "DEF", didaftarkanOleh: "self" });
    expect(db.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(db.tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.prisma.$queryRaw).not.toHaveBeenCalled();
    expect(db.state.lockedInTx).toEqual([true]);
    expect(db.state.createdInTx).toEqual([true]);
  });

  it("FOR UPDATE lock uses a bound parameter, not string concatenation", async () => {
    const db = makeDb();
    await registerSelf(MEMBER, "1", {}, db.deps);
    const [strings, ...values] = db.tx.$queryRaw.mock.calls[0];
    expect(Array.isArray(strings)).toBe(true);
    expect(strings.join("?")).toBe("SELECT id FROM events WHERE id = ? FOR UPDATE");
    expect(values).toEqual([1]);
  });

  it("lock happens before the participants are counted", async () => {
    const db = makeDb();
    await registerSelf(MEMBER, 1, {}, db.deps);
    const lockOrder = db.tx.$queryRaw.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(db.tx.eventParticipant.findMany.mock.invocationCallOrder[0]);
    expect(lockOrder).toBeLessThan(db.tx.eventParticipant.create.mock.invocationCallOrder[0]);
  });

  it("defaults to the player's posisiDefault when posisi is omitted", async () => {
    const db = makeDb();
    const r = await registerSelf(MEMBER, 1, {}, db.deps);
    expect(r.posisiUntukEvent).toBe("MID");
  });

  it("ignores any playerId in the body", async () => {
    const db = makeDb();
    await registerSelf(MEMBER, 1, { posisi: "FW", playerId: 99 }, db.deps);
    expect(db.tx.eventParticipant.create.mock.calls[0][0].data.playerId).toBe(10);
    expect(db.tx.player.findUnique.mock.calls[0][0].where).toEqual({ id: 10 });
  });

  it("without playerId -> 400, no transaction", async () => {
    const db = makeDb();
    for (const user of [{ id: 2, role: "user", playerId: null }, { id: 2, role: "admin" }, undefined]) {
      await expectError(registerSelf(user, 1, {}, db.deps), 400, MSG.NOT_LINKED);
    }
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("unknown event -> 404; bad id -> 404", async () => {
    await expectError(registerSelf(MEMBER, 1, {}, makeDb({ event: null }).deps), 404, "Event not found");
    await expectError(registerSelf(MEMBER, "abc", {}, makeDb().deps), 404, "Event not found");
  });

  it("inactive player -> 400, nothing created", async () => {
    const db = makeDb({ player: pemain({ isActive: false }) });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 400, MSG.PLAYER_INACTIVE);
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it.each([
    ["status draft", { status: "draft" }, 0, MSG.NOT_OPEN],
    ["status closed", { status: "closed" }, 0, MSG.NOT_OPEN],
    ["status completed", { status: "completed" }, 0, MSG.NOT_OPEN],
    ["deadline passed", { batasDaftar: PAST }, 0, MSG.DEADLINE_PASSED],
    ["event date passed", { tglEvent: PAST }, 0, MSG.DEADLINE_PASSED],
    ["teams drawn", {}, 4, MSG.TEAMS_DRAWN],
  ])("registration closed (%s) -> 409", async (_l, over, assignments, msg) => {
    const db = makeDb({ event: footballEvent(over), assignments });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, msg);
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("already registered (found when counting) -> 409", async () => {
    const db = makeDb({ participants: [{ id: 5, playerId: 10, posisiUntukEvent: "MID" }] });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, "Already registered");
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("P2002 on insert (concurrent duplicate) -> 409 'Already registered'", async () => {
    const db = makeDb({
      createImpl: async () => {
        throw Object.assign(new Error("Unique constraint failed on the fields: (`event_id`,`player_id`)"), { code: "P2002" });
      },
    });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, "Already registered");
  });

  it("other DB errors are rethrown as is", async () => {
    const boom = new Error("db down");
    const db = makeDb({ createImpl: async () => { throw boom; } });
    await expect(registerSelf(MEMBER, 1, {}, db.deps)).rejects.toBe(boom);
  });

  it("position full -> 409, another position still works", async () => {
    const participants = [...peserta(2, "GK"), ...peserta(1, "DEF", 300)];
    const full = makeDb({ participants });
    await expectError(registerSelf(MEMBER, 1, { posisi: "GK" }, full.deps), 409, "Position GK is full.");
    expect(full.tx.eventParticipant.create).not.toHaveBeenCalled();

    const ok = makeDb({ participants });
    await expect(registerSelf(MEMBER, 1, { posisi: "DEF" }, ok.deps)).resolves.toMatchObject({ posisiUntukEvent: "DEF" });
  });

  it("football event full -> 409", async () => {
    const participants = [...peserta(2, "GK"), ...peserta(4, "DEF", 200), ...peserta(4, "MID", 300), ...peserta(2, "FW", 400)];
    await expectError(registerSelf(MEMBER, 1, { posisi: "FW" }, makeDb({ participants }).deps), 409, MSG.EVENT_FULL);
  });

  it("invalid position -> 400", async () => {
    for (const posisi of ["ST", "gk", 3]) {
      await expectError(registerSelf(MEMBER, 1, { posisi }, makeDb().deps), 400, MSG.INVALID_POSITION);
    }
  });

  it("football event without formation -> 400", async () => {
    await expectError(registerSelf(MEMBER, 1, {}, makeDb({ event: footballEvent({ formasi: null }) }).deps), 400, MSG.NO_FORMATION);
  });

  it("non-football: position ignored (null), kuota respected", async () => {
    const db = makeDb({ event: touringEvent(), participants: peserta(2, null) });
    const r = await registerSelf(MEMBER, 2, { posisi: "GK" }, db.deps);
    expect(r.posisiUntukEvent).toBeNull();
    expect(r.didaftarkanOleh).toBe("self");

    const full = makeDb({ event: touringEvent(), participants: peserta(3, null) });
    await expectError(registerSelf(MEMBER, 2, {}, full.deps), 409, MSG.EVENT_FULL);
  });

  it("non-football without kuota has no limit and ignores saved assignments", async () => {
    const db = makeDb({ event: touringEvent({ kuota: null }), participants: peserta(80, null), assignments: 3 });
    await expect(registerSelf(MEMBER, 2, {}, db.deps)).resolves.toMatchObject({ posisiUntukEvent: null });
    expect(db.tx.teamAssignment.count).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// cancelSelf
// ---------------------------------------------------------------------------
describe("cancelSelf", () => {
  const mine = { id: 55, eventId: 1, playerId: 10, posisiUntukEvent: "MID" };

  it("deletes the caller's own registration inside a locked transaction", async () => {
    const db = makeDb({ existing: mine });
    await expect(cancelSelf(MEMBER, "1", db.deps)).resolves.toEqual({ success: true });
    expect(db.tx.eventParticipant.findUnique.mock.calls[0][0].where).toEqual({ eventId_playerId: { eventId: 1, playerId: 10 } });
    expect(db.tx.eventParticipant.delete).toHaveBeenCalledWith({ where: { id: 55 } });
    expect(db.state.lockedInTx).toEqual([true]);
  });

  it("without playerId -> 400", async () => {
    await expectError(cancelSelf({ id: 2, role: "user", playerId: null }, 1, makeDb().deps), 400, MSG.NOT_LINKED);
  });

  it("not registered -> 404", async () => {
    await expectError(cancelSelf(MEMBER, 1, makeDb({ existing: null }).deps), 404, MSG.NOT_REGISTERED);
  });

  it.each([
    ["closed", { status: "closed" }, 0],
    ["deadline passed", { batasDaftar: PAST }, 0],
    ["teams drawn", {}, 2],
  ])("registration closed (%s) -> 409, nothing deleted", async (_l, over, assignments) => {
    const db = makeDb({ event: footballEvent(over), existing: mine, assignments });
    await expectError(cancelSelf(MEMBER, 1, db.deps), 409);
    expect(db.tx.eventParticipant.delete).not.toHaveBeenCalled();
  });
  // A14 (Q7): paid registrations are cancelled by the admin only.
  it.each([
    ["football", footballEvent()],
    ["non-football", touringEvent()],
  ])("already paid (%s) -> 409, nothing deleted", async (_l, event) => {
    const db = makeDb({ event, existing: { ...mine, eventId: event.id, sudahBayar: true } });
    await expectError(cancelSelf(MEMBER, event.id, db.deps), 409, MSG.ALREADY_PAID);
    expect(MSG.ALREADY_PAID).toBe("Your payment is already recorded; contact the admin to cancel.");
    expect(db.tx.eventParticipant.delete).not.toHaveBeenCalled();
    expect(db.tx.teamAssignment.deleteMany).not.toHaveBeenCalled();
  });

  it("paid status is read inside the transaction, after the event lock", async () => {
    const db = makeDb({ existing: { ...mine, sudahBayar: true } });
    const order = [];
    db.tx.$queryRaw.mockImplementationOnce(async () => {
      order.push(`lock:${db.state.inTx}`);
      return [{ id: 1 }];
    });
    const original = db.tx.eventParticipant.findUnique.getMockImplementation();
    db.tx.eventParticipant.findUnique.mockImplementationOnce(async (args) => {
      order.push(`read:${db.state.inTx}`);
      return original(args);
    });
    await expectError(cancelSelf(MEMBER, 1, db.deps), 409, MSG.ALREADY_PAID);
    expect(order).toEqual(["lock:true", "read:true"]);
  });

  it("sudahBayar false (or missing on old rows) -> cancel still allowed", async () => {
    const db = makeDb({ existing: { ...mine, sudahBayar: false } });
    await expect(cancelSelf(MEMBER, 1, db.deps)).resolves.toEqual({ success: true });
    expect(db.tx.eventParticipant.delete).toHaveBeenCalledWith({ where: { id: 55 } });
  });
});

// ---------------------------------------------------------------------------
// getQuota
// ---------------------------------------------------------------------------
describe("getQuota", () => {
  const withParticipants = (event, participants, assignments = 0) => ({
    prisma: {
      event: {
        findUnique: vi.fn(async () => ({ ...event, participants, _count: { assignments } })),
      },
      pointTransaction: { aggregate: vi.fn(async () => ({ _sum: { poin: null } })) },
      daftarTungguEvent: daftarTungguKosong(),
    },
    now: NOW,
  });

  it("football: per position, open status and own registration", async () => {
    const participants = [
      { id: 1, playerId: 10, posisiUntukEvent: "DEF", didaftarkanOleh: "self" },
      { id: 2, playerId: 11, posisiUntukEvent: "GK", didaftarkanOleh: "admin" },
    ];
    const q = await getQuota(MEMBER, "1", withParticipants(footballEvent(), participants));
    expect(q.eventId).toBe(1);
    expect(q.jenis).toBe("football");
    expect(q.kuota.total).toBe(12);
    expect(q.kuota.perPosisi.DEF).toEqual({ kuota: 4, terisi: 1, sisa: 3 });
    expect(q.statusPendaftaran).toEqual({ terbuka: true });
    expect(q.terdaftarSaya).toEqual({ posisi: "DEF", didaftarkanOleh: "self", sudahBayar: false, htmSaya: null });
    expect(q.batasDaftar).toEqual(FUTURE);
  });

  it("terdaftarSaya.sudahBayar is the caller's own status only (A13)", async () => {
    const participants = [
      { id: 1, playerId: 10, posisiUntukEvent: "DEF", didaftarkanOleh: "self", sudahBayar: true },
      { id: 2, playerId: 11, posisiUntukEvent: "GK", didaftarkanOleh: "admin", sudahBayar: false },
    ];
    const deps = withParticipants(footballEvent(), participants);
    const q = await getQuota(MEMBER, 1, deps);
    expect(q.terdaftarSaya).toEqual({ posisi: "DEF", didaftarkanOleh: "self", sudahBayar: true, htmSaya: null });
    expect(q).not.toHaveProperty("participants");
    expect(JSON.stringify(q)).not.toContain("catatan");
    // Another member (playerId 11) sees their own false, not player 10's true.
    const q2 = await getQuota({ id: 8, role: "user", playerId: 11, terverifikasi: true }, 1, deps);
    expect(q2.terdaftarSaya.sudahBayar).toBe(false);
    // catatan / bayarDitandai* are not even selected.
    const select = deps.prisma.event.findUnique.mock.calls[0][0].include.participants.select;
    expect(select).toEqual({ id: true, playerId: true, posisiUntukEvent: true, didaftarkanOleh: true, sudahBayar: true });
  });

  it("not registered / no linked player -> terdaftarSaya null", async () => {
    const participants = [{ id: 2, playerId: 11, posisiUntukEvent: "GK", didaftarkanOleh: "admin" }];
    expect((await getQuota(MEMBER, 1, withParticipants(footballEvent(), participants))).terdaftarSaya).toBeNull();
    expect((await getQuota({ id: 1, role: "admin", playerId: null }, 1, withParticipants(footballEvent(), participants))).terdaftarSaya).toBeNull();
  });

  it("drawn teams -> closed with reason", async () => {
    const q = await getQuota(MEMBER, 1, withParticipants(footballEvent(), [], 6));
    expect(q.statusPendaftaran).toEqual({ terbuka: false, alasan: MSG.TEAMS_DRAWN });
  });

  it("non-football", async () => {
    const q = await getQuota(MEMBER, 2, withParticipants(touringEvent({ kuota: null }), []));
    expect(q.kuota).toEqual({ total: null, terisi: 0, sisa: null, perPosisi: null });
  });

  it("draft event -> 404 for members, visible for admins", async () => {
    const deps = withParticipants(footballEvent({ status: "draft" }), []);
    await expectError(getQuota(MEMBER, 1, deps), 404, "Event not found");
    const q = await getQuota({ id: 1, role: "admin", playerId: null }, 1, deps);
    expect(q.status).toBe("draft");
    expect(q.statusPendaftaran).toEqual({ terbuka: false, alasan: MSG.NOT_OPEN });
  });

  it("unknown event -> 404", async () => {
    const deps = { prisma: { event: { findUnique: vi.fn(async () => null) } }, now: NOW };
    await expectError(getQuota(MEMBER, 1, deps), 404, "Event not found");
    await expectError(getQuota(MEMBER, "x", deps), 404, "Event not found");
  });
});

// ---------------------------------------------------------------------------
// Admin participant endpoints
// ---------------------------------------------------------------------------
describe("adminAddParticipant", () => {
  it("adds with didaftarkanOleh='admin', locked in a transaction", async () => {
    const db = makeDb({ event: footballEvent({ status: "draft" }) });
    const r = await adminAddParticipant("1", "10", "GK", db.deps);
    expect(r).toMatchObject({ eventId: 1, playerId: 10, posisiUntukEvent: "GK", didaftarkanOleh: "admin" });
    expect(db.state.lockedInTx).toEqual([true]);
    expect(db.state.createdInTx).toEqual([true]);
  });

  it("cannot exceed the position quota (409)", async () => {
    const db = makeDb({ participants: peserta(2, "GK") });
    await expectError(adminAddParticipant(1, 10, "GK", db.deps), 409, "Position GK is full.");
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("cannot exceed the non-football kuota (409)", async () => {
    const db = makeDb({ event: touringEvent({ kuota: 1 }), participants: peserta(1, null) });
    await expectError(adminAddParticipant(2, 10, undefined, db.deps), 409, MSG.EVENT_FULL);
  });

  it("inactive player -> 400", async () => {
    const db = makeDb({ player: pemain({ isActive: false }) });
    await expectError(adminAddParticipant(1, 10, "MID", db.deps), 400, MSG.PLAYER_INACTIVE);
  });

  it("unknown player -> 404; duplicate -> 409 (same message)", async () => {
    await expectError(adminAddParticipant(1, 10, "MID", makeDb({ player: null }).deps), 404, "Player not found");
    const db = makeDb({ existing: { id: 3 } });
    await expectError(adminAddParticipant(1, 10, "MID", db.deps), 409, "Player is already a participant in this event");
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("P2002 race -> 409 'Already registered'", async () => {
    const db = makeDb({ createImpl: async () => { throw Object.assign(new Error("unique"), { code: "P2002" }); } });
    await expectError(adminAddParticipant(1, 10, "MID", db.deps), 409, "Already registered");
  });
});

describe("adminUpdateParticipant", () => {
  const p = (over = {}) => ({ id: 101, eventId: 1, playerId: 601, posisiUntukEvent: "DEF", ...over });

  it("participant of another event -> 404, nothing updated", async () => {
    const db = makeDb({ byId: { 101: p({ eventId: 2 }) } });
    await expectError(adminUpdateParticipant(1, 101, "MID", db.deps), 404, "Participant not found");
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("unknown participant -> 404", async () => {
    await expectError(adminUpdateParticipant(1, 5, "MID", makeDb().deps), 404, "Participant not found");
  });

  it("moves to a position with room", async () => {
    const db = makeDb({ byId: { 101: p() }, participants: [p()] });
    const r = await adminUpdateParticipant("1", "101", "MID", db.deps);
    expect(r.posisiUntukEvent).toBe("MID");
    expect(db.state.lockedInTx).toEqual([true]);
  });

  it("target position full -> 409", async () => {
    const participants = [p(), ...peserta(2, "GK", 200)];
    const db = makeDb({ byId: { 101: p() }, participants });
    await expectError(adminUpdateParticipant(1, 101, "GK", db.deps), 409, "Position GK is full.");
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("same position when full is still allowed (participant not counted twice)", async () => {
    const participants = [p({ posisiUntukEvent: "GK" }), ...peserta(1, "GK", 200)];
    const db = makeDb({ byId: { 101: p({ posisiUntukEvent: "GK" }) }, participants });
    await expect(adminUpdateParticipant(1, 101, "GK", db.deps)).resolves.toMatchObject({ posisiUntukEvent: "GK" });
  });

  it("teams already saved -> 409, nothing updated (plan 2026-12-25)", async () => {
    const db = makeDb({ byId: { 101: p() }, participants: [p()], assignments: 6 });
    await expectError(adminUpdateParticipant(1, 101, "MID", db.deps), 409, MSG.POSITION_TEAMS_SAVED);
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("teams saved + paid participant -> 409 before the finance check; no promotion", async () => {
    const paid = p({ sudahBayar: true });
    const db = makeDb({ byId: { 101: paid }, participants: [paid], assignments: 6 });
    db.tx.daftarTungguEvent.findMany = vi.fn(async () => []);
    // No posting model in this fake: reaching the finance check would throw a TypeError, not this 409.
    await expectError(adminUpdateParticipant(1, 101, "GK", db.deps), 409, MSG.POSITION_TEAMS_SAVED);
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
    expect(db.tx.daftarTungguEvent.findMany).not.toHaveBeenCalled();
  });

  it("teams saved but same position -> allowed (no change)", async () => {
    const db = makeDb({ byId: { 101: p() }, participants: [p()], assignments: 6 });
    await expect(adminUpdateParticipant(1, 101, "DEF", db.deps)).resolves.toMatchObject({ posisiUntukEvent: "DEF" });
    expect(db.tx.teamAssignment.count).not.toHaveBeenCalled();
  });

  it("invalid position -> 400; non-football -> 400", async () => {
    await expectError(adminUpdateParticipant(1, 101, "ST", makeDb({ byId: { 101: p() } }).deps), 400, MSG.INVALID_POSITION);
    await expectError(adminUpdateParticipant(1, 101, undefined, makeDb({ byId: { 101: p() } }).deps), 400, MSG.INVALID_POSITION);
    const touring = makeDb({ event: touringEvent({ id: 1 }), byId: { 101: p({ posisiUntukEvent: null }) } });
    await expectError(adminUpdateParticipant(1, 101, "GK", touring.deps), 400, MSG.POSITION_NON_FOOTBALL);
  });
});

describe("adminRemoveParticipant", () => {
  it("participant of another event -> 404, nothing deleted", async () => {
    const db = makeDb({ byId: { 101: { id: 101, eventId: 2 } } });
    await expectError(adminRemoveParticipant(1, 101, db.deps), 404, "Participant not found");
    expect(db.prisma.eventParticipant.delete).not.toHaveBeenCalled();
  });

  it("deletes a participant of this event", async () => {
    const db = makeDb({ byId: { 101: { id: 101, eventId: 1 } } });
    await expect(adminRemoveParticipant("1", "101", db.deps)).resolves.toEqual({ success: true });
    expect(db.prisma.eventParticipant.delete).toHaveBeenCalledWith({ where: { id: 101 } });
  });

  it("bad ids -> 404", async () => {
    await expectError(adminRemoveParticipant("x", 1, makeDb().deps), 404, "Participant not found");
    await expectError(adminRemoveParticipant(1, "x", makeDb().deps), 404, "Participant not found");
  });
});
