/**
 * F3: event fields per type (football / non_football), status, filters,
 * quota checks on event changes, and drawing restricted to football.
 * eventService.db / randomizerService.db are swapped for fakes; no database.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import eventService from "../services/eventService";
import randomizerService from "../services/randomizerService";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";
const { daftarTungguKosong } = fakeDaftarTunggu;

const { normalizeEventInput } = eventService;

const FUTURE = "2026-12-20T07:00:00.000Z";

const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 2, role: "user", playerId: null };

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
  nilaiPoin: 0,
  kuota: null,
  batasDaftar: null,
  jumlahTim: 2,
  formasi: "2-2-1",
  jumlahGk: 1,
  jumlahDef: 2,
  jumlahMid: 2,
  jumlahFw: 1,
  status: "draft",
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

function expectValidation(fn, pattern) {
  try {
    fn();
  } catch (err) {
    expect(err.name).toBe("ServiceError");
    expect(err.status).toBe(400);
    if (pattern) expect(err.message).toMatch(pattern);
    return;
  }
  throw new Error("expected a validation error");
}

// ---------------------------------------------------------------------------
// normalizeEventInput (pure)
// ---------------------------------------------------------------------------
describe("normalizeEventInput: create football", () => {
  it("defaults jenis=football, status=draft, kuota/jenisKegiatan null", () => {
    const { data } = normalizeEventInput(footballBody(), null);
    expect(data).toMatchObject({
      judul: "Fun Football Dummy",
      jenis: "football",
      status: "draft",
      jumlahTim: 2,
      formasi: "4-4-2",
      jumlahGk: 1,
      jumlahDef: 4,
      jumlahMid: 4,
      jumlahFw: 2,
      kuota: null,
      jenisKegiatan: null,
      notes: null,
    });
    expect(data.tglEvent).toBeInstanceOf(Date);
  });

  it("accepts nilaiPoin, status, batasDaftar", () => {
    const { data } = normalizeEventInput(
      footballBody({ nilaiPoin: "10", status: "open", batasDaftar: "2026-12-19T12:00:00Z" }),
      null,
    );
    expect(data.nilaiPoin).toBe(10);
    expect(data.status).toBe("open");
    expect(data.batasDaftar).toEqual(new Date("2026-12-19T12:00:00Z"));
  });

  it("ignores kuota / jenisKegiatan sent for football", () => {
    const { data } = normalizeEventInput(footballBody({ kuota: 5, jenisKegiatan: "Touring" }), null);
    expect(data.kuota).toBeNull();
    expect(data.jenisKegiatan).toBeNull();
  });

  it("formasi and jumlahTim are required", () => {
    expectValidation(() => normalizeEventInput(footballBody({ formasi: undefined }), null), /Formasi is required/);
    expectValidation(() => normalizeEventInput(footballBody({ jumlahTim: undefined }), null), /jumlahTim is required/);
  });

  it("judul and tglEvent are required on create", () => {
    expectValidation(() => normalizeEventInput(footballBody({ judul: undefined }), null), /Judul is required/);
    expectValidation(() => normalizeEventInput(footballBody({ tglEvent: undefined }), null), /tglEvent is required/);
    expectValidation(() => normalizeEventInput(footballBody({ tglEvent: "bukan-tanggal" }), null), /tglEvent must be a valid date/);
  });

  it("keeps the existing formation error message", () => {
    expectValidation(
      () => normalizeEventInput(footballBody({ formasi: "4-4" }), null),
      /^Invalid formation format\. Expected: DEF-MID-FW \(e\.g\., "4-4-2"\)$/,
    );
  });
});

describe("normalizeEventInput: create non-football", () => {
  it("jenisKegiatan required; formasi/jumlahTim ignored and null", () => {
    const { data } = normalizeEventInput(touringBody({ formasi: "garbage", jumlahTim: 99, kuota: "20", nilaiPoin: 5 }), null);
    expect(data).toMatchObject({
      jenis: "non_football",
      jenisKegiatan: "Touring",
      kuota: 20,
      nilaiPoin: 5,
      formasi: null,
      jumlahTim: null,
      jumlahDef: null,
      jumlahMid: null,
      jumlahFw: null,
      status: "draft",
    });
  });

  it("kuota optional: missing, null or '' = no limit", () => {
    expect(normalizeEventInput(touringBody(), null).data.kuota).toBeUndefined();
    expect(normalizeEventInput(touringBody({ kuota: null }), null).data.kuota).toBeNull();
    expect(normalizeEventInput(touringBody({ kuota: "" }), null).data.kuota).toBeNull();
  });

  it.each([0, -1, 1.5, "abc", true, 10001])("kuota %s -> 400", (kuota) => {
    expectValidation(
      () => normalizeEventInput(touringBody({ kuota }), null),
      "kuota must be a whole number between 1 and 10000 (or empty for no limit)",
    );
  });

  it.each([1, 10000, "10000"])("kuota %s is valid (1..10000)", (kuota) => {
    expect(normalizeEventInput(touringBody({ kuota }), null).data.kuota).toBe(Number(kuota));
  });

  it("missing / blank jenisKegiatan -> 400", () => {
    expectValidation(() => normalizeEventInput(touringBody({ jenisKegiatan: undefined }), null), /jenisKegiatan is required/);
    expectValidation(() => normalizeEventInput(touringBody({ jenisKegiatan: "  " }), null), /jenisKegiatan is required/);
    expectValidation(() => normalizeEventInput(touringBody({ jenisKegiatan: 5 }), null), /jenisKegiatan must be text/);
  });
});

describe("normalizeEventInput: shared field validation", () => {
  it.each([-1, 1.5, "x", null, 100001])("nilaiPoin %s -> 400", (nilaiPoin) => {
    expectValidation(
      () => normalizeEventInput(footballBody({ nilaiPoin }), null),
      "nilaiPoin must be a whole number between 0 and 100000",
    );
  });

  it("nilaiPoin 0 and 100000 are allowed", () => {
    expect(normalizeEventInput(footballBody({ nilaiPoin: 0 }), null).data.nilaiPoin).toBe(0);
    expect(normalizeEventInput(footballBody({ nilaiPoin: 100000 }), null).data.nilaiPoin).toBe(100000);
  });

  it.each(["selesai", "OPEN", "", null])("status %s -> 400", (status) => {
    expectValidation(() => normalizeEventInput(footballBody({ status }), null), /status must be one of: draft, open, closed, completed/);
  });

  it.each(["draft", "open", "closed", "completed"])("status %s is valid", (status) => {
    expect(normalizeEventInput(footballBody({ status }), null).data.status).toBe(status);
  });

  it("invalid jenis -> 400", () => {
    expectValidation(() => normalizeEventInput(footballBody({ jenis: "futsal" }), null), /jenis must be one of: football, non_football/);
  });

  it("invalid batasDaftar -> 400; '' or null clears it", () => {
    expectValidation(() => normalizeEventInput(footballBody({ batasDaftar: "kapan-kapan" }), null), /batasDaftar must be a valid date/);
    expect(normalizeEventInput(footballBody({ batasDaftar: "" }), null).data.batasDaftar).toBeNull();
    expect(normalizeEventInput(footballBody({ batasDaftar: null }), null).data.batasDaftar).toBeNull();
  });
});

describe("normalizeEventInput: update", () => {
  it("partial update of a football event keeps stored formasi/jumlahTim", () => {
    const { data, effective } = normalizeEventInput({ judul: "Baru", status: "open" }, storedFootball());
    expect(data).toEqual({ judul: "Baru", status: "open" });
    expect(effective).toMatchObject({ formasi: "2-2-1", jumlahTim: 2, status: "open" });
  });

  it("frontend payload (jumlahTim, formasi, notes) still works", () => {
    const { data } = normalizeEventInput(
      { judul: "Edit", tglEvent: "2026-12-21", jumlahTim: 3, formasi: "4-4-2", notes: "" },
      storedFootball(),
    );
    expect(data).toMatchObject({ judul: "Edit", jumlahTim: 3, formasi: "4-4-2", notes: "" });
  });

  it("non-football update ignores formasi/jumlahTim and keeps jenisKegiatan", () => {
    const { data } = normalizeEventInput({ formasi: "4-4", jumlahTim: 1, kuota: 10 }, storedTouring());
    expect(data).toMatchObject({ kuota: 10, formasi: null, jumlahTim: null });
  });

  it("switching to non-football needs jenisKegiatan and clears football fields", () => {
    expectValidation(() => normalizeEventInput({ jenis: "non_football" }, storedFootball()), /jenisKegiatan is required/);
    const { data } = normalizeEventInput({ jenis: "non_football", jenisKegiatan: "Jalan-jalan" }, storedFootball());
    expect(data).toMatchObject({ jenis: "non_football", jenisKegiatan: "Jalan-jalan", formasi: null, jumlahTim: null });
  });

  it("switching to football needs formasi and jumlahTim, clears kuota", () => {
    expectValidation(() => normalizeEventInput({ jenis: "football" }, storedTouring()), /Formasi is required/);
    const { data } = normalizeEventInput({ jenis: "football", formasi: "2-2-1", jumlahTim: 2 }, storedTouring());
    expect(data).toMatchObject({ jenis: "football", kuota: null, jenisKegiatan: null, formasi: "2-2-1", jumlahTim: 2 });
  });
});

// ---------------------------------------------------------------------------
// eventService with a fake DB
// ---------------------------------------------------------------------------
function makeDb({ event = storedFootball(), participants = [] } = {}) {
  const state = { inTx: false, lockedInTx: [] };
  const tx = {
    $queryRaw: vi.fn(async () => {
      state.lockedInTx.push(state.inTx);
      return [];
    }),
    event: {
      findUnique: vi.fn(async () => event),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }) => ({ id: 9, ...data })),
      update: vi.fn(async ({ data }) => ({ ...event, ...data })),
    },
    daftarTungguEvent: daftarTungguKosong(),
    // count: paid participants (keputusan T7 delete guard); none here.
    eventParticipant: { findMany: vi.fn(async () => participants), count: vi.fn(async () => 0) },
    // F5b: no matches / goals / MOTM in these tests
    pertandingan: { count: vi.fn(async () => 0) },
    kejadianPertandingan: { findMany: vi.fn(async () => []) },
    motmEvent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    // Keuangan: no journal, so delete is not locked.
    jurnal: { findFirst: vi.fn(async () => null), count: vi.fn(async () => 0) },
    // Keputusan T7: no rekap rows, so delete is not locked.
    rekapKeuanganEvent: { count: vi.fn(async () => 0) },
    // F4: point ledger (empty)
    pointTransaction: {
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
      createMany: vi.fn(async ({ data }) => ({ count: data.length })),
    },
  };
  const db = {
    ...tx,
    $queryRaw: vi.fn(),
    $transaction: vi.fn(async (fn) => {
      state.inTx = true;
      try {
        return await fn(tx);
      } finally {
        state.inTx = false;
      }
    }),
  };
  return { db, tx, state };
}

const peserta = (n, posisi, start = 100) =>
  Array.from({ length: n }, (_, i) => ({ id: start + i, playerId: start + i, posisiUntukEvent: posisi }));

describe("eventService.createEvent / updateEvent", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  it("createEvent stores the normalized data", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.createEvent(touringBody({ kuota: 15, nilaiPoin: 3 }));
    const { data } = f.db.event.create.mock.calls[0][0];
    expect(data).toMatchObject({ jenis: "non_football", jenisKegiatan: "Touring", kuota: 15, nilaiPoin: 3, formasi: null });
  });

  it("createEvent with invalid data -> 400, nothing created", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await expect(eventService.createEvent(touringBody({ jenisKegiatan: "" }))).rejects.toMatchObject({ status: 400 });
    expect(f.db.event.create).not.toHaveBeenCalled();
  });

  it("updateEvent locks the event row inside a transaction", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.updateEvent("1", { status: "open" });
    expect(f.state.lockedInTx).toEqual([true]);
    expect(f.tx.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { status: "open" } });
  });

  it("updateEvent unknown event -> 404", async () => {
    const f = makeDb({ event: null });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { judul: "x" })).rejects.toMatchObject({ status: 404, message: "Event not found" });
  });

  it("jenis cannot change once there are participants (409)", async () => {
    const f = makeDb({ participants: peserta(1, "MID") });
    eventService.db = f.db;
    await expect(
      eventService.updateEvent(1, { jenis: "non_football", jenisKegiatan: "Touring" }),
    ).rejects.toMatchObject({ status: 409, message: "Event type (jenis) cannot be changed once the event has participants." });
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });

  it("sending the same jenis with participants is fine", async () => {
    const f = makeDb({ participants: peserta(1, "MID") });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { jenis: "football", judul: "x" })).resolves.toBeTruthy();
  });

  it("jenis can change without participants", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.updateEvent(1, { jenis: "non_football", jenisKegiatan: "Touring" });
    expect(f.tx.event.update.mock.calls[0][0].data).toMatchObject({ jenis: "non_football", formasi: null });
  });

  it("smaller formation than registered participants -> 409", async () => {
    // stored 2-2-1 x 2: 4 DEF places, 4 DEF registered; 1-3-2 leaves 2
    const f = makeDb({ participants: peserta(4, "DEF") });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { formasi: "1-3-2" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/DEF/),
    });
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });

  it("fewer teams than registered GKs -> 409", async () => {
    const f = makeDb({ event: storedFootball({ jumlahTim: 3 }), participants: peserta(3, "GK") });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { jumlahTim: 2 })).rejects.toMatchObject({ status: 409 });
  });

  it("bigger formation is fine", async () => {
    const f = makeDb({ participants: peserta(4, "DEF") });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { formasi: "4-4-2" })).resolves.toBeTruthy();
  });

  it("non-football kuota lower than participants -> 409; equal is fine", async () => {
    const f = makeDb({ event: storedTouring({ kuota: 5 }), participants: peserta(3, null) });
    eventService.db = f.db;
    await expect(eventService.updateEvent(2, { kuota: 2 })).rejects.toMatchObject({ status: 409 });
    await expect(eventService.updateEvent(2, { kuota: 3 })).resolves.toBeTruthy();
    await expect(eventService.updateEvent(2, { kuota: null })).resolves.toBeTruthy();
  });
});

describe("eventService.getAllEvents filters", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  it("passes ?jenis= and ?status= to the query (admin)", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.getAllEvents({ jenis: "non_football", status: "open" }, ADMIN);
    const expected = { AND: [{ status: "open" }, { jenis: "non_football" }] };
    expect(f.db.event.findMany.mock.calls[0][0].where).toEqual(expected);
    expect(f.db.event.count.mock.calls[0][0].where).toEqual(expected);
    expect(f.db.event.findMany.mock.calls[0][0].orderBy).toEqual([{ tglEvent: "desc" }, { id: "desc" }]);
  });

  it("empty filters are ignored (admin)", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.getAllEvents({ jenis: "", status: "" }, ADMIN);
    expect(f.db.event.findMany.mock.calls[0][0].where).toEqual({});
  });

  it.each([
    [{ status: "selesai" }],
    [{ jenis: "futsal" }],
    [{ status: ["open", "draft"] }],
  ])("invalid filter %j -> 400", async (q) => {
    const f = makeDb();
    eventService.db = f.db;
    await expect(eventService.getAllEvents(q)).rejects.toMatchObject({ status: 400 });
    expect(f.db.event.findMany).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Drawing is football-only
// ---------------------------------------------------------------------------
describe("randomizer: non-football events", () => {
  let saved;
  beforeEach(() => {
    saved = randomizerService.db;
  });
  afterEach(() => {
    randomizerService.db = saved;
  });

  // The transaction client is the same object; `state` records whether the
  // lock and the writes happen inside $transaction.
  const fakeDb = (event) => {
    const state = { inTx: false, calls: [] };
    const track = (name, impl) =>
      vi.fn(async (...args) => {
        state.calls.push([name, state.inTx]);
        return impl(...args);
      });
    const db = {
      state,
      event: { findUnique: track("event.findUnique", async () => event), update: track("event.update", async () => ({})) },
      teamColor: { findMany: vi.fn(async () => [{ colorName: "Merah" }, { colorName: "Hitam" }]) },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: {
        findMany: track("eventParticipant.findMany", async () => [
          { playerId: 1, player: { id: 1, nama: "Pemain Dummy", skillPot: 1 } },
        ]),
      },
      teamAssignment: {
        deleteMany: track("teamAssignment.deleteMany", async () => ({})),
        createMany: track("teamAssignment.createMany", async () => ({})),
      },
      // F5b (A15): no matches yet
      pertandingan: { count: track("pertandingan.count", async () => 0) },
      $queryRaw: track("$queryRaw", async () => []),
      $transaction: vi.fn(async (fn) => {
        state.inTx = true;
        try {
          return await fn(db);
        } finally {
          state.inTx = false;
        }
      }),
    };
    return db;
  };

  it("randomizeEvent -> 400 for non-football", async () => {
    randomizerService.db = fakeDb({ ...storedTouring(), participants: [] });
    await expect(randomizerService.randomizeEvent(2)).rejects.toMatchObject({
      status: 400,
      message: "Team drawing is only available for football events.",
    });
  });

  it("randomizeEvent -> 400 for football without jumlahTim", async () => {
    randomizerService.db = fakeDb({ ...storedFootball({ jumlahTim: null }), participants: [] });
    await expect(randomizerService.randomizeEvent(1)).rejects.toMatchObject({ status: 400 });
  });

  it("randomizeEvent still works for football, null-safe on position counts", async () => {
    randomizerService.db = fakeDb({
      ...storedFootball({ jumlahDef: null }),
      participants: [{ id: 1, posisiUntukEvent: "GK", player: { id: 1, nama: "Pemain Dummy", skillPot: 1 } }],
    });
    const { teams, cadangan } = await randomizerService.randomizeEvent(1);
    expect(teams).toHaveLength(2);
    expect(teams.flatMap((t) => t.players.GK)).toHaveLength(1);
    expect(cadangan).toEqual([]);
  });

  it("saveTeamAssignments -> 400 for non-football, nothing written", async () => {
    const db = fakeDb(storedTouring());
    randomizerService.db = db;
    await expect(randomizerService.saveTeamAssignments(2, [])).rejects.toMatchObject({
      status: 400,
      message: "Team drawing is only available for football events.",
    });
    expect(db.teamAssignment.deleteMany).not.toHaveBeenCalled();
    expect(db.event.update).not.toHaveBeenCalled();
  });

  it("saveTeamAssignments unknown event -> 404", async () => {
    randomizerService.db = fakeDb(null);
    await expect(randomizerService.saveTeamAssignments(5, [])).rejects.toMatchObject({ status: 404 });
  });

  it("saveTeamAssignments on a draft football event sets status 'closed' (F5a Q1)", async () => {
    const db = fakeDb(storedFootball());
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, [
      { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }], DEF: [], MID: [], FW: [] } },
      { teamId: 2, teamColor: "Hitam", players: { GK: [], DEF: [], MID: [], FW: [] } },
    ]);
    expect(db.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { status: "closed" } });
  });
});

describe("randomizer: saveTeamAssignments locks the event", () => {
  let saved;
  beforeEach(() => {
    saved = randomizerService.db;
  });
  afterEach(() => {
    randomizerService.db = saved;
  });

  function txDb(event) {
    const state = { inTx: false, calls: [] };
    const track = (name, impl) =>
      vi.fn(async (...args) => {
        state.calls.push([name, state.inTx]);
        return impl(...args);
      });
    const tx = {
      $queryRaw: track("$queryRaw", async () => []),
      event: { findUnique: track("event.findUnique", async () => event), update: track("event.update", async () => ({})) },
      daftarTungguEvent: daftarTungguKosong(),
      eventParticipant: {
        findMany: track("eventParticipant.findMany", async () => [
          { playerId: 1, player: { id: 1, nama: "Pemain Dummy", skillPot: 1 } },
        ]),
      },
      teamAssignment: {
        deleteMany: track("teamAssignment.deleteMany", async () => ({})),
        createMany: track("teamAssignment.createMany", async () => ({})),
      },
      // F5b (A15): no matches yet
      pertandingan: { count: track("pertandingan.count", async () => 0) },
    };
    const db = {
      ...tx,
      // Top-level calls (outside the transaction) would show up here.
      $queryRaw: vi.fn(async () => []),
      event: { findUnique: vi.fn(async () => event), update: vi.fn(async () => ({})) },
      teamAssignment: { deleteMany: vi.fn(async () => ({})), createMany: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (fn) => {
        state.inTx = true;
        try {
          return await fn(tx);
        } finally {
          state.inTx = false;
        }
      }),
    };
    return { db, tx, state };
  }

  const TEAMS = [
    { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }], DEF: [], MID: [], FW: [] } },
    { teamId: 2, teamColor: "Hitam", players: { GK: [], DEF: [], MID: [], FW: [] } },
  ];

  it("locks with SELECT ... FOR UPDATE first, then writes, all inside one transaction", async () => {
    const f = txDb(storedFootball());
    randomizerService.db = f.db;
    await randomizerService.saveTeamAssignments(1, TEAMS);

    expect(f.db.$transaction).toHaveBeenCalledTimes(1);
    expect(f.db.$transaction.mock.calls[0][1]).toEqual({ maxWait: 5000, timeout: 10000 });
    const [strings, ...values] = f.tx.$queryRaw.mock.calls[0];
    expect(strings.join("?")).toMatch(/SELECT id FROM events WHERE id = \? FOR UPDATE/);
    expect(values).toEqual([1]);

    expect(f.state.calls.map(([name]) => name)).toEqual([
      "$queryRaw",
      "event.findUnique",
      "eventParticipant.findMany",
      "pertandingan.count",
      "teamAssignment.deleteMany",
      "teamAssignment.createMany",
      "event.update",
    ]);
    expect(f.state.calls.every(([, inTx]) => inTx)).toBe(true);
    // Nothing runs on the top-level client.
    expect(f.db.$queryRaw).not.toHaveBeenCalled();
    expect(f.db.teamAssignment.deleteMany).not.toHaveBeenCalled();
    expect(f.db.event.update).not.toHaveBeenCalled();
  });

  it("invalid teams data -> 400 before any transaction", async () => {
    const f = txDb(storedFootball());
    randomizerService.db = f.db;
    await expect(randomizerService.saveTeamAssignments(1, "x")).rejects.toMatchObject({ status: 400 });
    expect(f.db.$transaction).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Review fixes: quota check only when capacity drops
// ---------------------------------------------------------------------------
describe("updateEvent: events already over quota stay editable", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  // Stored 2-2-1 x 2 (DEF 4) but 7 DEF registered: an old over-quota row.
  const overQuota = () => makeDb({ participants: [...peserta(7, "DEF"), ...peserta(2, "GK", 200)] });

  // What the frontend sends on edit: the full form, unchanged capacity.
  const fullPayload = (over = {}) => ({
    judul: "Fun Football Dummy",
    tglEvent: FUTURE,
    notes: "",
    jenis: "football",
    nilaiPoin: 0,
    status: "draft",
    batasDaftar: null,
    jumlahTim: 2,
    formasi: "2-2-1",
    ...over,
  });

  it("changing only status -> OK", async () => {
    const f = overQuota();
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, { status: "open" })).resolves.toBeTruthy();
    expect(f.tx.event.update).toHaveBeenCalledTimes(1);
  });

  it("full frontend payload changing judul/status/notes -> OK", async () => {
    const f = overQuota();
    eventService.db = f.db;
    await expect(
      eventService.updateEvent(1, fullPayload({ judul: "Judul Baru", status: "closed", notes: "catatan" })),
    ).resolves.toBeTruthy();
    expect(f.tx.event.update.mock.calls[0][0].data).toMatchObject({ judul: "Judul Baru", status: "closed" });
  });

  it.each(["draft", "open", "closed", "completed"])(
    "full frontend payload without status keeps the stored status (%s)",
    async (status) => {
      const f = makeDb({ event: storedFootball({ status }) });
      eventService.db = f.db;
      const { status: _tidakDikirim, ...body } = fullPayload({ judul: "Judul Baru" });
      await expect(eventService.updateEvent(1, body)).resolves.toMatchObject({ judul: "Judul Baru", status });
      expect(f.tx.event.update).toHaveBeenCalledTimes(1);
      expect(f.tx.event.update.mock.calls[0][0].data).not.toHaveProperty("status");
    },
  );

  it("lowering jumlahTim below the registered participants -> 409", async () => {
    const f = makeDb({ event: storedFootball({ jumlahTim: 3 }), participants: peserta(3, "GK") });
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, fullPayload({ jumlahTim: 2 }))).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/GK/),
    });
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });

  it("raising jumlahTim on an over-quota event -> OK (still over quota is fine)", async () => {
    const f = overQuota();
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, fullPayload({ jumlahTim: 3 }))).resolves.toBeTruthy();
    expect(f.tx.event.update.mock.calls[0][0].data).toMatchObject({ jumlahTim: 3 });
  });

  it("lowering a position that is already over quota -> 409", async () => {
    // DEF 4 -> 2 per 2 teams while 7 DEF are registered.
    const f = overQuota();
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, fullPayload({ formasi: "1-3-2" }))).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/DEF/),
    });
  });

  it("lowering another position that still fits -> OK even when DEF is over quota", async () => {
    // 2-2-1 -> 3-1-1 x 2: DEF 6 (up), MID 2 (down, 0 registered).
    const f = overQuota();
    eventService.db = f.db;
    await expect(eventService.updateEvent(1, fullPayload({ formasi: "3-1-1" }))).resolves.toBeTruthy();
  });

  it("non-football over quota: other changes OK, lowering kuota -> 409, raising OK", async () => {
    const f = makeDb({ event: storedTouring({ kuota: 3 }), participants: peserta(5, null) });
    eventService.db = f.db;
    const body = (over = {}) => ({ ...touringBody(), kuota: 3, status: "open", ...over });
    await expect(eventService.updateEvent(2, body({ judul: "Touring Baru" }))).resolves.toBeTruthy();
    await expect(eventService.updateEvent(2, body({ kuota: 2 }))).rejects.toMatchObject({ status: 409 });
    await expect(eventService.updateEvent(2, body({ kuota: 4 }))).resolves.toBeTruthy();
    await expect(eventService.updateEvent(2, body({ kuota: null }))).resolves.toBeTruthy();
  });

  it("non-football: unlimited -> limited below participants -> 409", async () => {
    const f = makeDb({ event: storedTouring({ kuota: null }), participants: peserta(5, null) });
    eventService.db = f.db;
    await expect(eventService.updateEvent(2, { kuota: 4 })).rejects.toMatchObject({ status: 409 });
    await expect(eventService.updateEvent(2, { kuota: 5 })).resolves.toBeTruthy();
  });

  it("updateEvent passes the transaction options", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.updateEvent(1, { status: "open" });
    expect(f.db.$transaction.mock.calls[0][1]).toEqual({ maxWait: 5000, timeout: 10000 });
  });
});

// ---------------------------------------------------------------------------
// Review fixes: date validation
// ---------------------------------------------------------------------------
describe("normalizeEventInput: dates", () => {
  it.each([5, 0, 1734681600000, true, {}, "5", "kemarin", "2026-13-45"])("tglEvent %j -> 400", (tglEvent) => {
    expectValidation(() => normalizeEventInput(footballBody({ tglEvent }), null), "tglEvent must be a valid date");
  });

  it.each([5, 1734681600000, "12"])("batasDaftar %j -> 400", (batasDaftar) => {
    expectValidation(() => normalizeEventInput(footballBody({ batasDaftar }), null), "batasDaftar must be a valid date");
  });

  it("accepts ISO strings, date-only strings and Date objects", () => {
    expect(normalizeEventInput(footballBody({ tglEvent: "2026-12-21" }), null).data.tglEvent).toBeInstanceOf(Date);
    expect(normalizeEventInput(footballBody({ tglEvent: new Date(FUTURE) }), null).data.tglEvent).toEqual(new Date(FUTURE));
    expect(eventService.isValidDate(new Date("x"))).toBe(false);
  });

  it("batasDaftar after tglEvent -> 400; equal or before is fine", () => {
    expectValidation(
      () => normalizeEventInput(footballBody({ batasDaftar: "2026-12-20T07:00:01.000Z" }), null),
      "batasDaftar must be on or before tglEvent",
    );
    expect(normalizeEventInput(footballBody({ batasDaftar: FUTURE }), null).data.batasDaftar).toEqual(new Date(FUTURE));
    expect(normalizeEventInput(footballBody({ batasDaftar: "2026-12-19" }), null).data.batasDaftar).toBeInstanceOf(Date);
  });

  it("update: compared with the stored tglEvent / batasDaftar", () => {
    // Only batasDaftar sent: checked against the stored tglEvent.
    expectValidation(
      () => normalizeEventInput({ batasDaftar: "2026-12-21T00:00:00Z" }, storedFootball()),
      "batasDaftar must be on or before tglEvent",
    );
    // Only tglEvent sent: moved before the stored batasDaftar.
    expectValidation(
      () => normalizeEventInput({ tglEvent: "2026-12-18T00:00:00Z" }, storedFootball({ batasDaftar: new Date("2026-12-19T00:00:00Z") })),
      "batasDaftar must be on or before tglEvent",
    );
    expect(() => normalizeEventInput({ batasDaftar: "2026-12-19T00:00:00Z" }, storedFootball())).not.toThrow();
  });

  it("update: an old row with batasDaftar after tglEvent can still be edited when the dates are unchanged", () => {
    const stored = storedFootball({ batasDaftar: new Date("2026-12-25T00:00:00Z") });
    expect(() =>
      normalizeEventInput({ judul: "Baru", tglEvent: FUTURE, batasDaftar: "2026-12-25T00:00:00.000Z" }, stored),
    ).not.toThrow();
    expect(() => normalizeEventInput({ status: "open" }, stored)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Review fixes: drafts hidden from non-admins, limit capped
// ---------------------------------------------------------------------------
describe("eventService: draft visibility and limit", () => {
  let saved;
  beforeEach(() => {
    saved = eventService.db;
  });
  afterEach(() => {
    eventService.db = saved;
  });

  it("getAllEvents: non-admin (or no viewer) never gets drafts", async () => {
    for (const viewer of [MEMBER, null, undefined]) {
      const f = makeDb();
      eventService.db = f.db;
      await eventService.getAllEvents({ jenis: "football" }, viewer);
      const expected = { AND: [{ jenis: "football" }, { NOT: { status: "draft" } }] };
      expect(f.db.event.findMany.mock.calls[0][0].where).toEqual(expected);
      expect(f.db.event.count.mock.calls[0][0].where).toEqual(expected);
    }
  });

  it("getAllEvents: ?status=draft as member matches nothing", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.getAllEvents({ status: "draft" }, MEMBER);
    expect(f.db.event.findMany.mock.calls[0][0].where).toEqual({ AND: [{ status: "draft" }, { NOT: { status: "draft" } }] });
  });

  it("getAllEvents: admin sees drafts", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.getAllEvents({ status: "draft" }, ADMIN);
    expect(f.db.event.findMany.mock.calls[0][0].where).toEqual({ AND: [{ status: "draft" }] });
  });

  it.each([
    [{}, 20, 0],
    [{ limit: "50", offset: "10" }, 50, 10],
    [{ limit: "100" }, 100, 0],
    [{ limit: "101" }, 100, 0],
    [{ limit: 100000 }, 100, 0],
    [{ limit: "0" }, 1, 0],
    [{ limit: "abc", offset: "-5" }, 20, 0],
  ])("limit/offset %j -> take %i, skip %i", async (q, take, skip) => {
    const f = makeDb();
    eventService.db = f.db;
    const r = await eventService.getAllEvents(q, ADMIN);
    const args = f.db.event.findMany.mock.calls[0][0];
    expect(args.take).toBe(take);
    expect(args.skip).toBe(skip);
    expect(r.pagination).toEqual({ total: 0, limit: take, offset: skip });
  });

  it("getEventById: draft -> 404 for member / no viewer, visible for admin", async () => {
    const f = makeDb({ event: { ...storedFootball({ status: "draft" }), participants: [], assignments: [] } });
    eventService.db = f.db;
    await expect(eventService.getEventById(1, MEMBER)).rejects.toMatchObject({ status: 404, message: "Event not found" });
    await expect(eventService.getEventById(1)).rejects.toMatchObject({ status: 404, message: "Event not found" });
    await expect(eventService.getEventById(1, ADMIN)).resolves.toMatchObject({ id: 1, status: "draft" });
  });

  it.each(["open", "closed", "completed"])("getEventById: %s is visible for members", async (status) => {
    const f = makeDb({ event: { ...storedFootball({ status }), participants: [], assignments: [] } });
    eventService.db = f.db;
    await expect(eventService.getEventById(1, MEMBER)).resolves.toMatchObject({ status });
  });

  it("deleteEvent works on drafts (admin route) and 404s on unknown ids", async () => {
    const f = makeDb({ event: storedFootball({ status: "draft" }) });
    f.db.event.delete = vi.fn(async () => ({}));
    eventService.db = f.db;
    await expect(eventService.deleteEvent("1")).resolves.toEqual({ success: true });
    expect(f.db.event.delete).toHaveBeenCalledWith({ where: { id: 1 } });

    const g = makeDb({ event: null });
    g.db.event.delete = vi.fn();
    eventService.db = g.db;
    await expect(eventService.deleteEvent("9")).rejects.toMatchObject({ status: 404 });
    expect(g.db.event.delete).not.toHaveBeenCalled();
  });
});
