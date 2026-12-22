/**
 * T1 plan docs/rencana/2026-12-18-form-event-htm-gk-min-poin.md:
 * - Event.htmGk (HTM kiper, football only) and Event.minPoin (minimum total
 *   points to self-register): validation on create/update, htmGk cleared when
 *   the type becomes non_football, refused (400) when sent for non_football;
 * - pembayaranService.htmUntukPeserta (every branch);
 * - registerSelf refuses below minPoin (409), admin add is not bound (Q4);
 * - GET /quota: minPoin, poinSaya, memenuhiMinPoin, terdaftarSaya.htmSaya;
 * - GET /api/me/profile: htmSaya per event;
 * - admin getEventById: htmPeserta per participant (members do not get it);
 * - Event column privacy guard (new columns must be classified);
 * - migration 20261221090000_htm_gk_min_poin: only ALTER TABLE events + CHECKs.
 * Fake Prisma only, no database. Dummy data only.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const require = createRequire(import.meta.url);
const eventService = require("../services/eventService");
const registrationService = require("../services/registrationService");
const pembayaranService = require("../services/pembayaranService");
const pointService = require("../services/pointService");
const memberService = require("../services/memberService");
const { ADMIN_ONLY_EVENT_FIELDS, eventForMember } = require("../services/attendancePrivacy");
const { Prisma } = require("@prisma/client");

const { normalizeEventInput, MSG_HTM_GK, MSG_HTM_GK_NON_FOOTBALL, MSG_MIN_POIN } = eventService;
const { htmUntukPeserta } = pembayaranService;
const { registerSelf, adminAddParticipant, getQuota, MSG } = registrationService;

const NOW = new Date("2026-06-01T10:00:00Z");
const FUTURE = "2026-12-20T07:00:00.000Z";
const PAST = "2026-06-07T00:00:00.000Z";

const footballBody = (over = {}) => ({
  judul: "Fun Football Dummy",
  tglEvent: FUTURE,
  jumlahTim: 2,
  formasi: "2-2-1",
  ...over,
});

const touringBody = (over = {}) => ({
  judul: "Touring Dummy",
  tglEvent: FUTURE,
  jenis: "non_football",
  jenisKegiatan: "Touring",
  ...over,
});

const storedFootball = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  tglEvent: new Date(FUTURE),
  jenis: "football",
  jenisKegiatan: null,
  nilaiPoin: 5,
  kuota: null,
  batasDaftar: null,
  jumlahTim: 2,
  formasi: "2-2-1",
  jumlahGk: 1,
  jumlahDef: 2,
  jumlahMid: 2,
  jumlahFw: 1,
  status: "open",
  htm: 50000,
  htmGk: 20000,
  minPoin: null,
  kehadiranDikonfirmasiPada: null,
  kehadiranDikonfirmasiOleh: null,
  ...over,
});

const storedTouring = (over = {}) => ({
  ...storedFootball(),
  id: 2,
  jenis: "non_football",
  jenisKegiatan: "Touring",
  kuota: 3,
  jumlahTim: null,
  formasi: null,
  jumlahDef: null,
  jumlahMid: null,
  jumlahFw: null,
  htmGk: null,
  ...over,
});

function catchError(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  return null;
}

function expect400(fn, message) {
  const err = catchError(fn);
  expect(err, "expected a validation error").toBeTruthy();
  expect(err.name).toBe("ServiceError");
  expect(err.status).toBe(400);
  if (message) expect(err.message).toContain(message);
}

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

// ---------------------------------------------------------------------------
// Validation (normalizeEventInput, pure)
// ---------------------------------------------------------------------------
describe("htmGk: validation", () => {
  it.each([
    [0, 0],
    [10000000, 10000000],
    [40000, 40000],
    ["35000", 35000],
    [" 1000 ", 1000],
    ["0", 0],
  ])("football create accepts %j -> %j", (input, expected) => {
    const { data } = normalizeEventInput(footballBody({ htmGk: input }), null);
    expect(data.htmGk).toBe(expected);
  });

  it.each([null, "", "   "])("empty %j -> null", (input) => {
    const { data } = normalizeEventInput(footballBody({ htmGk: input }), null);
    expect(data.htmGk).toBeNull();
  });

  it.each([10000001, -1, "-1", 1.5, "1.5", "1e3", "abc", true, [], {}, Number.NaN, Infinity])(
    "refuses %j with 400",
    (input) => {
      expect400(() => normalizeEventInput(footballBody({ htmGk: input }), null), MSG_HTM_GK);
    },
  );

  it("absent on create -> not written (column default null)", () => {
    const { data } = normalizeEventInput(footballBody(), null);
    expect(data).not.toHaveProperty("htmGk");
  });

  it("partial update without htmGk keeps the stored value", () => {
    const { data } = normalizeEventInput({ judul: "Ganti Judul" }, storedFootball());
    expect(data).not.toHaveProperty("htmGk");
  });

  it("update can clear htmGk on a football event", () => {
    const { data } = normalizeEventInput({ htmGk: "" }, storedFootball());
    expect(data.htmGk).toBeNull();
  });
});

describe("htmGk: non_football", () => {
  it.each([0, 5000, "5000"])("create with htmGk %j -> 400", (input) => {
    expect400(() => normalizeEventInput(touringBody({ htmGk: input }), null), MSG_HTM_GK_NON_FOOTBALL);
  });

  it.each([null, "", undefined])("create with htmGk %j -> stored null", (input) => {
    const { data } = normalizeEventInput(touringBody({ htmGk: input }), null);
    expect(data.htmGk).toBeNull();
  });

  it("update of a non_football event with htmGk set -> 400", () => {
    expect400(() => normalizeEventInput({ htmGk: 1000 }, storedTouring()), MSG_HTM_GK_NON_FOOTBALL);
  });

  it("update of a non_football event without htmGk does not write it", () => {
    const { data } = normalizeEventInput({ judul: "Touring Baru" }, storedTouring());
    expect(data).not.toHaveProperty("htmGk");
  });

  it("type change football -> non_football clears the stored htmGk", () => {
    const { data, effective } = normalizeEventInput(
      { jenis: "non_football", jenisKegiatan: "Touring" },
      storedFootball({ htmGk: 20000 }),
    );
    expect(data.htmGk).toBeNull();
    expect(effective.htmGk).toBeNull();
  });

  it("type change to non_football together with a non-empty htmGk -> 400", () => {
    expect400(
      () => normalizeEventInput({ jenis: "non_football", jenisKegiatan: "Touring", htmGk: 20000 }, storedFootball()),
      MSG_HTM_GK_NON_FOOTBALL,
    );
  });

  it("type change non_football -> football accepts htmGk", () => {
    const { data } = normalizeEventInput({ jenis: "football", jumlahTim: 2, formasi: "2-2-1", htmGk: 0 }, storedTouring());
    expect(data.htmGk).toBe(0);
  });
});

describe("minPoin: validation", () => {
  it.each([
    [0, 0],
    [100000, 100000],
    [25, 25],
    ["30", 30],
  ])("accepts %j -> %j (football and non_football)", (input, expected) => {
    expect(normalizeEventInput(footballBody({ minPoin: input }), null).data.minPoin).toBe(expected);
    expect(normalizeEventInput(touringBody({ minPoin: input }), null).data.minPoin).toBe(expected);
  });

  it.each([null, "", "  "])("empty %j -> null", (input) => {
    expect(normalizeEventInput(footballBody({ minPoin: input }), null).data.minPoin).toBeNull();
  });

  it.each([100001, -1, "-5", 2.5, "2.5", "sepuluh", false, {}, []])("refuses %j with 400", (input) => {
    expect400(() => normalizeEventInput(footballBody({ minPoin: input }), null), MSG_MIN_POIN);
    expect400(() => normalizeEventInput({ minPoin: input }, storedTouring()), MSG_MIN_POIN);
  });

  it("absent on update -> stored value kept", () => {
    expect(normalizeEventInput({ judul: "X" }, storedFootball({ minPoin: 10 })).data).not.toHaveProperty("minPoin");
  });
});

// ---------------------------------------------------------------------------
// updateEvent (transaction fake): reset htmGk, confirmation lock kept
// ---------------------------------------------------------------------------
function makeEventDb({ event = storedFootball(), participants = [] } = {}) {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    event: {
      findUnique: vi.fn(async () => event),
      create: vi.fn(async ({ data }) => ({ id: 9, ...data })),
      update: vi.fn(async ({ data }) => ({ ...event, ...data })),
    },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: { findMany: vi.fn(async () => participants) },
    pertandingan: { count: vi.fn(async () => 0) },
    kejadianPertandingan: { findMany: vi.fn(async () => []) },
    motmEvent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    // Keuangan: no active posting, so event changes are not locked.
    jurnal: { findFirst: vi.fn(async () => null), count: vi.fn(async () => 0) },
    pointTransaction: {
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
      createMany: vi.fn(async ({ data }) => ({ count: data.length })),
    },
  };
  const db = { ...tx, $transaction: vi.fn(async (fn) => fn(tx)) };
  return { db, tx };
}

describe("updateEvent with htmGk / minPoin", () => {
  let originalDb;
  beforeEach(() => {
    originalDb = eventService.db;
  });
  afterEach(() => {
    eventService.db = originalDb;
  });

  it("jenis football -> non_football (no participants) writes htmGk null", async () => {
    const { db, tx } = makeEventDb({ event: storedFootball({ htmGk: 15000 }) });
    eventService.db = db;
    await eventService.updateEvent(1, { jenis: "non_football", jenisKegiatan: "Touring" });
    expect(tx.event.update.mock.calls[0][0].data.htmGk).toBeNull();
  });

  it("htmGk sent for a non_football event -> 400, nothing written", async () => {
    const { db, tx } = makeEventDb({ event: storedTouring() });
    eventService.db = db;
    await expectError(eventService.updateEvent(2, { htmGk: 1000 }), 400);
    expect(tx.event.update).not.toHaveBeenCalled();
  });

  it("confirmed event: htmGk / minPoin may change (like htm), no ledger rows", async () => {
    const confirmed = storedFootball({
      tglEvent: new Date(PAST),
      status: "completed",
      kehadiranDikonfirmasiPada: new Date("2026-06-08T03:00:00.000Z"),
    });
    const { db, tx } = makeEventDb({ event: confirmed });
    eventService.db = db;
    await eventService.updateEvent(1, { htmGk: 0, minPoin: 50 });
    expect(tx.event.update.mock.calls[0][0].data).toEqual({ htmGk: 0, minPoin: 50 });
    expect(tx.pointTransaction.createMany).not.toHaveBeenCalled();
  });

  it("confirmed event: status back to open is still refused (409) when htmGk is sent too", async () => {
    const confirmed = storedFootball({
      tglEvent: new Date(PAST),
      status: "completed",
      kehadiranDikonfirmasiPada: new Date("2026-06-08T03:00:00.000Z"),
    });
    const { db, tx } = makeEventDb({ event: confirmed });
    eventService.db = db;
    await expectError(eventService.updateEvent(1, { status: "open", htmGk: 1000, minPoin: 0 }), 409);
    expect(tx.event.update).not.toHaveBeenCalled();
  });

  it("createEvent stores htmGk and minPoin", async () => {
    const { db, tx } = makeEventDb();
    eventService.db = db;
    await eventService.createEvent(footballBody({ htm: 65000, htmGk: 40000, minPoin: 10 }));
    expect(tx.event.create.mock.calls[0][0].data).toMatchObject({ htm: 65000, htmGk: 40000, minPoin: 10 });
  });
});

// ---------------------------------------------------------------------------
// htmUntukPeserta (pure)
// ---------------------------------------------------------------------------
describe("htmUntukPeserta", () => {
  const fb = (htm, htmGk) => ({ jenis: "football", htm, htmGk });
  it.each([
    // [event, posisi, expected]
    [fb(65000, 40000), "GK", 40000],
    [fb(65000, 0), "GK", 0],
    [fb(65000, null), "GK", 65000],
    [fb(65000, undefined), "GK", 65000],
    [fb(null, 40000), "GK", 40000],
    [fb(null, null), "GK", null],
    [fb(0, null), "GK", 0],
    [fb(65000, 40000), "DEF", 65000],
    [fb(65000, 40000), "MID", 65000],
    [fb(65000, 40000), "FW", 65000],
    [fb(65000, 40000), null, 65000],
    [fb(null, 40000), "DEF", null],
    [fb(65000, 40000), "gk", 65000],
    [{ htm: 65000, htmGk: 40000 }, "GK", 40000], // jenis missing = football
    [{ jenis: "non_football", htm: 30000, htmGk: 10000 }, "GK", 30000],
    [{ jenis: "non_football", htm: 30000, htmGk: null }, null, 30000],
    [{ jenis: "non_football", htm: null, htmGk: null }, null, null],
    [fb("65000", "40000"), "GK", null], // only integers count
    [null, "GK", null],
    [undefined, "DEF", null],
  ])("%j / %j -> %j", (event, posisi, expected) => {
    expect(htmUntukPeserta(event, posisi)).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// registerSelf / adminAddParticipant with minPoin
// ---------------------------------------------------------------------------
const MEMBER = { id: 7, role: "user", playerId: 10, terverifikasi: true };
const pemain = (over = {}) => ({ id: 10, nama: "Pemain Dummy", posisiDefault: "MID", skillPot: 2, isActive: true, ...over });

function makeRegDb({ event = storedFootball(), poin = 0, player = pemain(), participants = [] } = {}) {
  const state = { inTx: false, aggregateInTx: [] };
  const tx = {
    $queryRaw: vi.fn(async () => [{ id: event.id }]),
    event: { findUnique: vi.fn(async () => event) },
    player: { findUnique: vi.fn(async () => player) },
    teamAssignment: { count: vi.fn(async () => 0) },
    daftarTungguEvent: daftarTungguKosong(),
    eventParticipant: {
      findMany: vi.fn(async () => participants),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }) => ({ id: 99, ...data, player })),
    },
    pointTransaction: {
      aggregate: vi.fn(async () => {
        state.aggregateInTx.push(state.inTx);
        return { _sum: { poin } };
      }),
    },
  };
  const prisma = {
    ...tx,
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

describe("registerSelf: minPoin", () => {
  it("poin = minPoin -> registered", async () => {
    const db = makeRegDb({ event: storedFootball({ minPoin: 30 }), poin: 30 });
    await expect(registerSelf(MEMBER, 1, { posisi: "DEF" }, db.deps)).resolves.toMatchObject({ posisiUntukEvent: "DEF" });
    expect(db.tx.pointTransaction.aggregate).toHaveBeenCalledWith({ where: { playerId: 10 }, _sum: { poin: true } });
    // Read inside the transaction, after the event row lock.
    expect(db.state.aggregateInTx).toEqual([true]);
    const lockOrder = db.tx.$queryRaw.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(db.tx.pointTransaction.aggregate.mock.invocationCallOrder[0]);
  });

  it("poin = minPoin - 1 -> 409 with minimum and own points, nothing created", async () => {
    const db = makeRegDb({ event: storedFootball({ minPoin: 30 }), poin: 29 });
    await expectError(registerSelf(MEMBER, 1, { posisi: "DEF" }, db.deps), 409, MSG.MIN_POIN_KURANG(30, 29));
    expect(MSG.MIN_POIN_KURANG(30, 29)).toBe(
      "Poin Anda belum memenuhi minimum untuk event ini (minimal 30, poin Anda 29).",
    );
    expect(db.tx.eventParticipant.create).not.toHaveBeenCalled();
  });

  it("no ledger rows (SUM null) counts as 0", async () => {
    const db = makeRegDb({ event: storedFootball({ minPoin: 1 }), poin: null });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, MSG.MIN_POIN_KURANG(1, 0));
  });

  it("negative total (deductions) is below a minimum", async () => {
    const db = makeRegDb({ event: storedTouring({ minPoin: 5 }), poin: -3 });
    await expectError(registerSelf(MEMBER, 2, {}, db.deps), 409, MSG.MIN_POIN_KURANG(5, -3));
  });

  it.each([null, 0, undefined])("minPoin %j -> no requirement, points not read", async (minPoin) => {
    const db = makeRegDb({ event: storedFootball({ minPoin }), poin: 0 });
    await expect(registerSelf(MEMBER, 1, { posisi: "FW" }, db.deps)).resolves.toMatchObject({ posisiUntukEvent: "FW" });
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("non_football event with minPoin is checked too", async () => {
    const ok = makeRegDb({ event: storedTouring({ minPoin: 10 }), poin: 12 });
    await expect(registerSelf(MEMBER, 2, {}, ok.deps)).resolves.toMatchObject({ posisiUntukEvent: null });
  });

  it("other rules still apply first (closed event -> NOT_OPEN, points not read)", async () => {
    const db = makeRegDb({ event: storedFootball({ minPoin: 30, status: "closed" }), poin: 0 });
    await expectError(registerSelf(MEMBER, 1, {}, db.deps), 409, MSG.NOT_OPEN);
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });
});

describe("adminAddParticipant: not bound by minPoin (Q4)", () => {
  it("adds a player with 0 points to an event with minPoin 100", async () => {
    const db = makeRegDb({ event: storedFootball({ minPoin: 100 }), poin: 0 });
    const row = await adminAddParticipant(1, 10, "GK", db.deps);
    expect(row).toMatchObject({ posisiUntukEvent: "GK", didaftarkanOleh: "admin" });
    expect(db.tx.pointTransaction.aggregate).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// getQuota: minPoin, poinSaya, memenuhiMinPoin, htmSaya
// ---------------------------------------------------------------------------
describe("getQuota: new fields", () => {
  const quotaDeps = (event, participants = [], poin = 0) => {
    const prisma = {
      event: { findUnique: vi.fn(async () => ({ ...event, participants, _count: { assignments: 0 } })) },
      pointTransaction: { aggregate: vi.fn(async () => ({ _sum: { poin } })) },
      daftarTungguEvent: daftarTungguKosong(),
    };
    return { prisma, now: NOW };
  };

  it("member below the minimum: memenuhiMinPoin false, own points only", async () => {
    const deps = quotaDeps(storedFootball({ minPoin: 30 }), [], 29);
    const q = await getQuota(MEMBER, 1, deps);
    expect(q).toMatchObject({ minPoin: 30, poinSaya: 29, memenuhiMinPoin: false, terdaftarSaya: null });
    expect(deps.prisma.pointTransaction.aggregate).toHaveBeenCalledWith({ where: { playerId: 10 }, _sum: { poin: true } });
  });

  it("member exactly at the minimum -> true", async () => {
    const q = await getQuota(MEMBER, 1, quotaDeps(storedFootball({ minPoin: 30 }), [], 30));
    expect(q).toMatchObject({ minPoin: 30, poinSaya: 30, memenuhiMinPoin: true });
  });

  it.each([null, 0])("minPoin %j -> memenuhiMinPoin true, poinSaya still given", async (minPoin) => {
    const q = await getQuota(MEMBER, 1, quotaDeps(storedFootball({ minPoin }), [], 0));
    expect(q).toMatchObject({ minPoin, poinSaya: 0, memenuhiMinPoin: true });
  });

  it("registered GK gets htmSaya = htmGk; a DEF gets htm", async () => {
    const participants = [
      { id: 1, playerId: 10, posisiUntukEvent: "GK", didaftarkanOleh: "self", sudahBayar: false },
      { id: 2, playerId: 11, posisiUntukEvent: "DEF", didaftarkanOleh: "self", sudahBayar: true },
    ];
    const deps = quotaDeps(storedFootball({ htm: 65000, htmGk: 40000 }), participants, 5);
    const q = await getQuota(MEMBER, 1, deps);
    expect(q.terdaftarSaya).toEqual({ posisi: "GK", didaftarkanOleh: "self", sudahBayar: false, htmSaya: 40000 });
    const q2 = await getQuota({ id: 8, role: "user", playerId: 11, terverifikasi: true }, 1, deps);
    expect(q2.terdaftarSaya).toEqual({ posisi: "DEF", didaftarkanOleh: "self", sudahBayar: true, htmSaya: 65000 });
  });

  it("GK with htmGk empty pays htm; non_football uses htm", async () => {
    const gk = [{ id: 1, playerId: 10, posisiUntukEvent: "GK", didaftarkanOleh: "self" }];
    expect((await getQuota(MEMBER, 1, quotaDeps(storedFootball({ htm: 65000, htmGk: null }), gk))).terdaftarSaya.htmSaya).toBe(65000);
    const touring = [{ id: 1, playerId: 10, posisiUntukEvent: null, didaftarkanOleh: "self" }];
    expect((await getQuota(MEMBER, 2, quotaDeps(storedTouring({ htm: 30000 }), touring))).terdaftarSaya.htmSaya).toBe(30000);
  });

  it("admin without a linked player: own fields null, points not read", async () => {
    const deps = quotaDeps(storedFootball({ minPoin: 30 }), [], 99);
    const q = await getQuota({ id: 1, role: "admin", playerId: null }, 1, deps);
    expect(q).toMatchObject({ minPoin: 30, poinSaya: null, memenuhiMinPoin: null, terdaftarSaya: null });
    expect(deps.prisma.pointTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("does not leak other participants' data", async () => {
    const participants = [{ id: 2, playerId: 11, posisiUntukEvent: "GK", didaftarkanOleh: "self", sudahBayar: true }];
    const q = await getQuota(MEMBER, 1, quotaDeps(storedFootball({ minPoin: 5 }), participants, 7));
    expect(q).not.toHaveProperty("participants");
    expect(q.terdaftarSaya).toBeNull();
    expect(JSON.stringify(q)).not.toContain("playerId");
  });
});

// ---------------------------------------------------------------------------
// /api/me/profile: htmSaya
// ---------------------------------------------------------------------------
describe("getMyProfile: htmSaya per event", () => {
  it("PROFILE_SELECT selects htmGk", () => {
    expect(memberService.PROFILE_SELECT.participants.select.event.select.htmGk).toBe(true);
  });

  it("GK / DEF / non_football / not set", async () => {
    const d = (s) => new Date(s);
    const playerRow = {
      id: 4,
      nama: "Pemain Dummy",
      noHp: "080000000004",
      posisiDefault: "GK",
      participants: [
        { eventId: 1, posisiUntukEvent: "GK", event: { id: 1, judul: "A", tglEvent: d("2026-01-01"), status: "completed", jenis: "football", htm: 65000, htmGk: 40000 } },
        { eventId: 2, posisiUntukEvent: "DEF", event: { id: 2, judul: "B", tglEvent: d("2026-02-01"), status: "completed", jenis: "football", htm: 65000, htmGk: 40000 } },
        { eventId: 3, posisiUntukEvent: null, event: { id: 3, judul: "C", tglEvent: d("2026-03-01"), status: "closed", jenis: "non_football", htm: 30000, htmGk: null } },
        { eventId: 4, posisiUntukEvent: "GK", event: { id: 4, judul: "D", tglEvent: d("2026-04-01"), status: "closed", jenis: "football", htm: null, htmGk: null } },
        { eventId: 5, posisiUntukEvent: "GK", event: { id: 5, judul: "E", tglEvent: d("2026-05-01"), status: "closed", jenis: "football", htm: 65000, htmGk: 0 } },
      ],
      assignments: [],
    };
    const prisma = {
      player: { findUnique: vi.fn(async () => playerRow) },
      daftarTungguEvent: daftarTungguKosong(),
      pointTransaction: { groupBy: vi.fn(async () => []) },
      kejadianPertandingan: { findMany: vi.fn(async () => []) },
      motmEvent: { findMany: vi.fn(async () => []) },
    };
    const profile = await memberService.getMyProfile({ id: 9, playerId: 4 }, { prisma });
    const byId = Object.fromEntries(profile.events.map((e) => [e.eventId, e]));
    expect(byId[1]).toMatchObject({ htm: 65000, htmSaya: 40000 });
    expect(byId[2]).toMatchObject({ htm: 65000, htmSaya: 65000 });
    expect(byId[3]).toMatchObject({ htm: 30000, htmSaya: 30000 });
    expect(byId[4]).toMatchObject({ htm: null, htmSaya: null });
    expect(byId[5]).toMatchObject({ htm: 65000, htmSaya: 0 });
    // htmGk itself is not part of the history row.
    expect(byId[1]).not.toHaveProperty("htmGk");
  });
});

// ---------------------------------------------------------------------------
// getEventById: htmPeserta for admins only
// ---------------------------------------------------------------------------
describe("getEventById: htmPeserta", () => {
  let originalDb;
  beforeEach(() => {
    originalDb = eventService.db;
  });
  afterEach(() => {
    eventService.db = originalDb;
  });

  const withParticipants = () =>
    storedFootball({
      htm: 65000,
      htmGk: 40000,
      participants: [
        { id: 1, playerId: 10, posisiUntukEvent: "GK", player: { id: 10, nama: "Kiper Dummy" } },
        { id: 2, playerId: 11, posisiUntukEvent: "MID", player: { id: 11, nama: "Gelandang Dummy" } },
      ],
      assignments: [],
    });

  it("admin: htmPeserta per participant", async () => {
    eventService.db = { event: { findUnique: vi.fn(async () => withParticipants()) } };
    const ev = await eventService.getEventById(1, { id: 1, role: "admin" });
    expect(ev.participants.map((p) => p.htmPeserta)).toEqual([40000, 65000]);
  });

  it("member: no htmPeserta (only the event's htm / htmGk)", async () => {
    eventService.db = { event: { findUnique: vi.fn(async () => withParticipants()) } };
    const ev = await eventService.getEventById(1, MEMBER);
    for (const p of ev.participants) expect(p).not.toHaveProperty("htmPeserta");
    const out = eventForMember(ev);
    expect(out).toMatchObject({ htm: 65000, htmGk: 40000 });
  });
});

// ---------------------------------------------------------------------------
// Event column privacy guard
// ---------------------------------------------------------------------------
// Event columns a member may see (GET /api/events, /api/events/:id). htmGk and
// minPoin are event prices / rules like htm, so they are member-visible.
const MEMBER_VISIBLE_EVENT = Object.freeze([
  "id",
  "judul",
  "tglEvent",
  "jenis",
  "jenisKegiatan",
  "nilaiPoin",
  "kuota",
  "batasDaftar",
  "jumlahTim",
  "formasi",
  "jumlahGk",
  "jumlahDef",
  "jumlahMid",
  "jumlahFw",
  "status",
  "notes",
  "htm",
  "htmGk",
  "minPoin",
  "createdAt",
  "updatedAt",
  "kehadiranDikonfirmasiPada",
]);

describe("Event privacy guard", () => {
  const eventScalars = Prisma.dmmf.datamodel.models
    .find((m) => m.name === "Event")
    .fields.filter((f) => f.kind === "scalar")
    .map((f) => f.name);

  it("every Event scalar column is classified as member-visible or admin-only", () => {
    const unclassified = eventScalars.filter(
      (f) => !MEMBER_VISIBLE_EVENT.includes(f) && !ADMIN_ONLY_EVENT_FIELDS.includes(f),
    );
    expect(unclassified).toEqual([]);
  });

  it("no column is in both lists; the member list names real columns", () => {
    expect(MEMBER_VISIBLE_EVENT.filter((f) => ADMIN_ONLY_EVENT_FIELDS.includes(f))).toEqual([]);
    for (const f of MEMBER_VISIBLE_EVENT) expect(eventScalars).toContain(f);
  });

  it("htmGk and minPoin are optional Int columns mapped to htm_gk / min_poin", () => {
    const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === "Event").fields;
    for (const [name, db] of [["htmGk", "htm_gk"], ["minPoin", "min_poin"]]) {
      const f = fields.find((x) => x.name === name);
      expect(f).toMatchObject({ type: "Int", isRequired: false, dbName: db });
    }
  });
});

// ---------------------------------------------------------------------------
// pointService.totalPoinPemain
// ---------------------------------------------------------------------------
describe("totalPoinPemain", () => {
  it.each([
    [{ _sum: { poin: 42 } }, 42],
    [{ _sum: { poin: -5 } }, -5],
    [{ _sum: { poin: null } }, 0],
    [{}, 0],
    [null, 0],
  ])("%j -> %j", async (row, expected) => {
    const client = { pointTransaction: { aggregate: vi.fn(async () => row) } };
    expect(await pointService.totalPoinPemain(client, 3)).toBe(expected);
    expect(client.pointTransaction.aggregate).toHaveBeenCalledWith({ where: { playerId: 3 }, _sum: { poin: true } });
  });
});

// ---------------------------------------------------------------------------
// Migration
// ---------------------------------------------------------------------------
describe("migration 20261221090000_htm_gk_min_poin", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261221090000_htm_gk_min_poin";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  it("comes right after merchandise_preorder (daftar_mandiri is newer)", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261220090000_merchandise_preorder") + 1);
    expect(all.indexOf("20261222090000_daftar_mandiri")).toBeGreaterThan(all.indexOf(name));
    expect(all.indexOf(name)).toBeGreaterThan(all.indexOf("20261220090000_merchandise_preorder"));
  });

  it("only ALTER TABLE \"events\" statements", () => {
    expect(statements.length).toBe(3);
    for (const s of statements) expect(s).toMatch(/^ALTER TABLE "events" /);
    expect(sql).not.toMatch(/DROP|DELETE|UPDATE |TRUNCATE|CREATE TABLE|event_participants/i);
  });

  it("adds two nullable INTEGER columns", () => {
    expect(sql).toMatch(/ADD COLUMN\s+"htm_gk" INTEGER,/);
    expect(sql).toMatch(/ADD COLUMN\s+"min_poin" INTEGER;/);
    expect(sql).not.toMatch(/NOT NULL/);
  });

  it("has the hand-written CHECK constraints", () => {
    expect(sql).toContain(
      'ALTER TABLE "events" ADD CONSTRAINT "events_htm_gk_check" CHECK ("htm_gk" IS NULL OR "htm_gk" BETWEEN 0 AND 10000000);',
    );
    expect(sql).toContain(
      'ALTER TABLE "events" ADD CONSTRAINT "events_min_poin_check" CHECK ("min_poin" IS NULL OR "min_poin" BETWEEN 0 AND 100000);',
    );
  });

  it("CHECK bounds match the service limits", () => {
    expect(eventService.MAX_MIN_POIN).toBe(100000);
    expect(MSG_HTM_GK).toContain("10000000");
  });
});
