/**
 * HTM (entry fee) on events, rules A1 and A3:
 * - optional on create/update for football and non_football events;
 * - whole number 0..10000000 or a digit string; null / "" -> null;
 * - decimals, negatives, other text / types -> 400;
 * - may change at any time, also after attendance is confirmed, when the
 *   event is completed, and when it has matches / MOTM.
 * eventService.db is swapped for a fake; no database. Dummy data only.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import eventService from "../services/eventService";

const { normalizeEventInput } = eventService;

const MSG_HTM = "htm must be a whole number from 0 to 10000000 (or empty).";
const FUTURE = "2026-12-20T07:00:00.000Z";
const PAST = "2026-06-07T00:00:00.000Z";

const footballBody = (over = {}) => ({
  judul: "Fun Football Dummy",
  tglEvent: FUTURE,
  jumlahTim: 2,
  formasi: "4-4-2",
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
  status: "draft",
  htm: null,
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
  ...over,
});

const confirmedCompleted = (over = {}) =>
  storedFootball({
    tglEvent: new Date(PAST),
    status: "completed",
    kehadiranDikonfirmasiPada: new Date("2026-06-08T03:00:00.000Z"),
    kehadiranDikonfirmasiOleh: 1,
    htm: 30000,
    ...over,
  });

function expectHtmError(fn) {
  let thrown;
  try {
    fn();
  } catch (err) {
    thrown = err;
  }
  expect(thrown, "expected a validation error").toBeTruthy();
  expect(thrown.name).toBe("ServiceError");
  expect(thrown.status).toBe(400);
  expect(thrown.message).toContain(MSG_HTM);
}

function makeDb({ event = storedFootball(), participants = [], pertandingan = 0, motm = null } = {}) {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    event: {
      findUnique: vi.fn(async () => event),
      create: vi.fn(async ({ data }) => ({ id: 9, ...data })),
      update: vi.fn(async ({ data }) => ({ ...event, ...data })),
    },
    eventParticipant: { findMany: vi.fn(async () => participants) },
    pertandingan: { count: vi.fn(async () => pertandingan) },
    kejadianPertandingan: { findMany: vi.fn(async () => []) },
    motmEvent: { findUnique: vi.fn(async () => motm), findMany: vi.fn(async () => []) },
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

// ---------------------------------------------------------------------------
// normalizeEventInput (pure)
// ---------------------------------------------------------------------------
describe("htm: valid values", () => {
  const cases = [
    [0, 0],
    [50000, 50000],
    [10000000, 10000000],
    ["0", 0],
    ["75000", 75000],
    [" 25000 ", 25000],
    ["10000000", 10000000],
  ];

  it.each(cases)("football create htm=%j -> %j", (input, expected) => {
    expect(normalizeEventInput(footballBody({ htm: input }), null).data.htm).toBe(expected);
  });

  it.each(cases)("non-football create htm=%j -> %j", (input, expected) => {
    expect(normalizeEventInput(touringBody({ htm: input }), null).data.htm).toBe(expected);
  });

  it.each([null, "", "   "])("htm=%j -> null (empty)", (input) => {
    expect(normalizeEventInput(footballBody({ htm: input }), null).data.htm).toBeNull();
    expect(normalizeEventInput(touringBody({ htm: input }), null).data.htm).toBeNull();
    expect(normalizeEventInput({ htm: input }, storedFootball({ htm: 20000 })).data.htm).toBeNull();
  });

  it("htm is optional: missing on create is not set, missing on update keeps the stored value", () => {
    expect(normalizeEventInput(footballBody(), null).data).not.toHaveProperty("htm");
    expect(normalizeEventInput(touringBody(), null).data).not.toHaveProperty("htm");
    expect(normalizeEventInput({ judul: "Baru" }, storedFootball({ htm: 20000 })).data).not.toHaveProperty("htm");
  });

  it("update sets htm on both event types", () => {
    expect(normalizeEventInput({ htm: 40000 }, storedFootball()).data).toEqual({ htm: 40000 });
    expect(normalizeEventInput({ htm: "15000" }, storedTouring()).data).toEqual({
      htm: 15000,
      jumlahTim: null,
      formasi: null,
      jumlahDef: null,
      jumlahMid: null,
      jumlahFw: null,
    });
  });
});

describe("htm: invalid values -> 400", () => {
  const invalid = [
    -1,
    "-1",
    "-0",
    10000001,
    "10000001",
    1.5,
    "1.5",
    "50.000",
    "50,000",
    "1e3",
    "Rp 50000",
    "abc",
    "+5",
    true,
    false,
    NaN,
    Infinity,
    [],
    [5000],
    {},
    { nilai: 5000 },
  ];

  it.each(invalid)("football create htm=%j", (value) => {
    expectHtmError(() => normalizeEventInput(footballBody({ htm: value }), null));
  });

  it.each(invalid)("non-football create htm=%j", (value) => {
    expectHtmError(() => normalizeEventInput(touringBody({ htm: value }), null));
  });

  it.each(invalid)("update htm=%j", (value) => {
    expectHtmError(() => normalizeEventInput({ htm: value }, storedFootball()));
    expectHtmError(() => normalizeEventInput({ htm: value }, storedTouring()));
  });

  it("htm error is listed together with other validation errors", () => {
    let err;
    try {
      normalizeEventInput(footballBody({ htm: -5, nilaiPoin: -1 }), null);
    } catch (e) {
      err = e;
    }
    expect(err.status).toBe(400);
    expect(err.message).toContain(MSG_HTM);
    expect(err.message).toMatch(/nilaiPoin/);
  });
});

// ---------------------------------------------------------------------------
// createEvent / updateEvent with a fake DB
// ---------------------------------------------------------------------------
describe("eventService: htm stored and editable at any time (A3)", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  it("createEvent stores htm for football and non-football", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.createEvent(footballBody({ htm: "50000" }));
    await eventService.createEvent(touringBody({ htm: 0 }));
    expect(f.db.event.create.mock.calls[0][0].data.htm).toBe(50000);
    expect(f.db.event.create.mock.calls[1][0].data.htm).toBe(0);
  });

  it("createEvent with an invalid htm -> 400, nothing created", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await expect(eventService.createEvent(footballBody({ htm: 1.5 }))).rejects.toMatchObject({
      status: 400,
      message: MSG_HTM,
    });
    expect(f.db.event.create).not.toHaveBeenCalled();
  });

  it("updateEvent with an invalid htm -> 400, nothing written", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { htm: "-100" })).rejects.toMatchObject({ status: 400, message: MSG_HTM });
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });

  it("htm can change after attendance is confirmed and the event is completed", async () => {
    const f = makeDb({ event: confirmedCompleted(), participants: [{ id: 101, playerId: 11, posisiUntukEvent: "MID" }] });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { htm: 45000 })).resolves.toMatchObject({ htm: 45000 });
    expect(f.tx.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { htm: 45000 } });
    // no point reconciliation for an htm change
    expect(f.tx.pointTransaction.createMany).not.toHaveBeenCalled();
  });

  it("htm can be cleared after confirmation", async () => {
    const f = makeDb({ event: confirmedCompleted() });
    eventService.db = f.db;
    await eventService.updateEvent(1, { htm: "" });
    expect(f.tx.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { htm: null } });
  });

  it("htm can change when the event has matches and a MOTM (F5b lock does not apply)", async () => {
    const f = makeDb({ event: confirmedCompleted(), pertandingan: 2, motm: { eventId: 1, playerId: 11 } });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { htm: 60000 })).resolves.toMatchObject({ htm: 60000 });
  });

  it("htm can change on a confirmed non-football event", async () => {
    const f = makeDb({
      event: storedTouring({
        tglEvent: new Date(PAST),
        status: "closed",
        kehadiranDikonfirmasiPada: new Date("2026-06-08T03:00:00.000Z"),
      }),
    });
    eventService.db = f.db;
    await eventService.updateEvent(2, { htm: "100000" });
    expect(f.tx.event.update.mock.calls[0][0].data).toMatchObject({ htm: 100000 });
  });

  it("the confirmation lock still applies when htm is sent with a new tglEvent", async () => {
    const f = makeDb({ event: confirmedCompleted() });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { htm: 1000, tglEvent: FUTURE })).rejects.toMatchObject({ status: 409 });
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });
});
