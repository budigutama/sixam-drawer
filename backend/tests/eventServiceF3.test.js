/**
 * F3: event fields per type (football / non_football), status, filters,
 * quota checks on event changes, and drawing restricted to football.
 * eventService.db / randomizerService.db are swapped for fakes; no database.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import eventService from "../services/eventService";
import randomizerService from "../services/randomizerService";

const { normalizeEventInput } = eventService;

const FUTURE = "2026-12-20T07:00:00.000Z";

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

  it.each([0, -1, 1.5, "abc", true])("kuota %s -> 400", (kuota) => {
    expectValidation(() => normalizeEventInput(touringBody({ kuota }), null), /kuota must be a whole number >= 1/);
  });

  it("missing / blank jenisKegiatan -> 400", () => {
    expectValidation(() => normalizeEventInput(touringBody({ jenisKegiatan: undefined }), null), /jenisKegiatan is required/);
    expectValidation(() => normalizeEventInput(touringBody({ jenisKegiatan: "  " }), null), /jenisKegiatan is required/);
    expectValidation(() => normalizeEventInput(touringBody({ jenisKegiatan: 5 }), null), /jenisKegiatan must be text/);
  });
});

describe("normalizeEventInput: shared field validation", () => {
  it.each([-1, 1.5, "x", null])("nilaiPoin %s -> 400", (nilaiPoin) => {
    expectValidation(() => normalizeEventInput(footballBody({ nilaiPoin }), null), /nilaiPoin must be a whole number >= 0/);
  });

  it("nilaiPoin 0 is allowed", () => {
    expect(normalizeEventInput(footballBody({ nilaiPoin: 0 }), null).data.nilaiPoin).toBe(0);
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
    eventParticipant: { findMany: vi.fn(async () => participants) },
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

  it("passes ?jenis= and ?status= to the query", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.getAllEvents({ jenis: "non_football", status: "open" });
    expect(f.db.event.findMany.mock.calls[0][0].where).toEqual({ jenis: "non_football", status: "open" });
    expect(f.db.event.count.mock.calls[0][0].where).toEqual({ jenis: "non_football", status: "open" });
  });

  it("empty filters are ignored", async () => {
    const f = makeDb();
    eventService.db = f.db;
    await eventService.getAllEvents({ jenis: "", status: "" });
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

  const fakeDb = (event) => ({
    event: { findUnique: vi.fn(async () => event), update: vi.fn(async () => ({})) },
    teamColor: { findMany: vi.fn(async () => [{ colorName: "Merah" }, { colorName: "Hitam" }]) },
    teamAssignment: { deleteMany: vi.fn(async () => ({})), createMany: vi.fn(async () => ({})) },
  });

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
    const teams = await randomizerService.randomizeEvent(1);
    expect(teams).toHaveLength(2);
    expect(teams.flatMap((t) => t.players.GK)).toHaveLength(1);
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

  it("saveTeamAssignments on football still sets status 'completed'", async () => {
    const db = fakeDb(storedFootball());
    randomizerService.db = db;
    await randomizerService.saveTeamAssignments(1, [
      { teamId: 1, teamColor: "Merah", players: { GK: [{ id: 1 }], DEF: [], MID: [], FW: [] } },
    ]);
    expect(db.event.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { status: "completed" } });
  });
});
