/**
 * T1 riwayat event: search parameters of GET /api/events (eventService.getAllEvents).
 * Service-level with a fake Prisma client; no database. Dummy data only.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import eventService from "../services/eventService";

const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 2, role: "user", playerId: null };
const NOT_DRAFT = { NOT: { status: "draft" } };
const MSG = eventService.SEARCH_MSG;
// Fixed clock: 2026-12-14 05:00 UTC = 12:00 WIB.
const NOW = new Date("2026-12-14T05:00:00.000Z");

function makeDb() {
  return {
    event: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
  };
}

let saved;
let db;
beforeEach(() => {
  saved = { db: eventService.db, now: eventService.now };
  db = makeDb();
  eventService.db = db;
  eventService.now = () => NOW;
});
afterEach(() => {
  eventService.db = saved.db;
  eventService.now = saved.now;
});

async function run(query, viewer = ADMIN) {
  await eventService.getAllEvents(query, viewer);
  return db.event.findMany.mock.calls[0][0];
}

const whereOf = async (query, viewer = ADMIN) => (await run(query, viewer)).where;

/** Recursively collects every object key in a where tree. */
function keysIn(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => keysIn(v, out));
  else if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysIn(v, out);
    }
  }
  return out;
}

const Q_COND = (text) => ({
  OR: [
    { judul: { contains: text, mode: "insensitive" } },
    { jenisKegiatan: { contains: text, mode: "insensitive" } },
  ],
});
const PEMAIN_COND = (text) => ({
  participants: { some: { player: { nama: { contains: text, mode: "insensitive" } } } },
});

// ---------------------------------------------------------------------------
// where shape per parameter
// ---------------------------------------------------------------------------
describe("where per parameter", () => {
  it("no filters (admin) -> {} and default order terbaru with id tie-break", async () => {
    const args = await run({});
    expect(args.where).toEqual({});
    expect(args.orderBy).toEqual([{ tglEvent: "desc" }, { id: "desc" }]);
  });

  it("q -> OR on judul / jenisKegiatan (insensitive), trimmed, inside AND", async () => {
    expect(await whereOf({ q: "  Fun Match  " })).toEqual({ AND: [Q_COND("Fun Match")] });
  });

  it("pemain -> participants.some.player.nama only (insensitive), trimmed", async () => {
    const where = await whereOf({ pemain: "  Pemain Dummy " });
    expect(where).toEqual({ AND: [PEMAIN_COND("Pemain Dummy")] });
  });

  it("pemain never touches noHp, even when the text looks like a phone number", async () => {
    for (const viewer of [ADMIN, MEMBER]) {
      db = makeDb();
      eventService.db = db;
      const where = await whereOf({ pemain: "0800000000" }, viewer);
      const keys = keysIn(where);
      expect(keys.has("noHp")).toBe(false);
      expect(keys.has("nama")).toBe(true);
      expect(JSON.stringify(where)).not.toContain("noHp");
    }
  });

  it("q never searches notes or player fields", async () => {
    const keys = keysIn(await whereOf({ q: "x" }));
    expect(keys.has("notes")).toBe(false);
    expect(keys.has("participants")).toBe(false);
  });

  it("dari only -> tglEvent >= 00:00 WIB (17:00 UTC the day before)", async () => {
    expect(await whereOf({ dari: "2026-12-01" })).toEqual({
      AND: [{ tglEvent: { gte: new Date("2026-11-30T17:00:00.000Z") } }],
    });
  });

  it("sampai only -> tglEvent < next day 00:00 WIB (inclusive day)", async () => {
    expect(await whereOf({ sampai: "2026-12-31" })).toEqual({
      AND: [{ tglEvent: { lt: new Date("2026-12-31T17:00:00.000Z") } }],
    });
  });

  it("waktu=lalu -> tglEvent < now; waktu=akan -> tglEvent >= now (injected clock)", async () => {
    expect(await whereOf({ waktu: "lalu" })).toEqual({ AND: [{ tglEvent: { lt: NOW } }] });
    db = makeDb();
    eventService.db = db;
    expect(await whereOf({ waktu: "akan" })).toEqual({ AND: [{ tglEvent: { gte: NOW } }] });
  });

  it("waktu uses the service clock, not a fixed date", async () => {
    const other = new Date("2030-01-01T00:00:00.000Z");
    eventService.now = () => other;
    expect(await whereOf({ waktu: "lalu" })).toEqual({ AND: [{ tglEvent: { lt: other } }] });
  });

  it.each([
    [{ urut: "terbaru" }, "desc"],
    [{ urut: "terlama" }, "asc"],
    [{ urut: "" }, "desc"],
    [{}, "desc"],
  ])("urut %j -> tglEvent %s with id tie-break in the same direction", async (query, dir) => {
    const args = await run(query);
    expect(args.orderBy).toEqual([{ tglEvent: dir }, { id: dir }]);
  });

  it("status and jenis keep working (inside AND)", async () => {
    expect(await whereOf({ status: "completed", jenis: "football" })).toEqual({
      AND: [{ status: "completed" }, { jenis: "football" }],
    });
  });
});

// ---------------------------------------------------------------------------
// Combinations and draft visibility (R7)
// ---------------------------------------------------------------------------
describe("combinations", () => {
  it("all parameters together -> one flat AND, no top-level OR", async () => {
    const where = await whereOf(
      {
        status: "completed",
        jenis: "football",
        q: "liga",
        pemain: "budi",
        dari: "2026-01-01",
        sampai: "2026-06-30",
        waktu: "lalu",
        urut: "terlama",
      },
      MEMBER,
    );
    expect(Object.keys(where)).toEqual(["AND"]);
    expect(where.AND).toEqual([
      { status: "completed" },
      { jenis: "football" },
      Q_COND("liga"),
      PEMAIN_COND("budi"),
      {
        tglEvent: {
          gte: new Date("2025-12-31T17:00:00.000Z"),
          lt: new Date("2026-06-30T17:00:00.000Z"),
        },
      },
      { tglEvent: { lt: NOW } },
      NOT_DRAFT,
    ]);
  });

  const COMBOS = [
    {},
    { q: "x" },
    { pemain: "x" },
    { status: "draft" },
    { status: "draft", q: "x" },
    { status: "draft", pemain: "x", jenis: "non_football" },
    { q: "draft" },
    { dari: "2026-01-01", sampai: "2026-12-31", waktu: "akan" },
    { q: "x", pemain: "y", dari: "2026-01-01", waktu: "lalu", urut: "terlama", status: "draft" },
  ];

  it.each(COMBOS.map((c) => [JSON.stringify(c), c]))(
    "member %s -> NOT draft is a required AND condition (findMany and count)",
    async (_l, query) => {
      for (const viewer of [MEMBER, null, undefined]) {
        db = makeDb();
        eventService.db = db;
        await eventService.getAllEvents(query, viewer);
        const where = db.event.findMany.mock.calls[0][0].where;
        expect(Object.keys(where)).toEqual(["AND"]);
        expect(where.AND).toContainEqual(NOT_DRAFT);
        expect(where).not.toHaveProperty("OR");
        expect(db.event.count.mock.calls[0][0].where).toEqual(where);
      }
    },
  );

  it.each(COMBOS.map((c) => [JSON.stringify(c), c]))("admin %s -> no NOT draft", async (_l, query) => {
    const where = await whereOf(query, ADMIN);
    expect(JSON.stringify(where)).not.toContain('"NOT"');
  });

  it("count uses the same where as findMany; pagination unchanged", async () => {
    const query = { q: "a", pemain: "b", dari: "2026-01-01", waktu: "akan", limit: "5", offset: "10" };
    db.event.count.mockResolvedValueOnce(42);
    const r = await eventService.getAllEvents(query, MEMBER);
    const findArgs = db.event.findMany.mock.calls[0][0];
    expect(db.event.count).toHaveBeenCalledTimes(1);
    expect(db.event.count.mock.calls[0][0]).toEqual({ where: findArgs.where });
    expect(findArgs.take).toBe(5);
    expect(findArgs.skip).toBe(10);
    expect(r).toEqual({ events: [], pagination: { total: 42, limit: 5, offset: 10 } });
  });
});

// ---------------------------------------------------------------------------
// WIB date boundaries (R3)
// ---------------------------------------------------------------------------
describe("WIB date boundaries", () => {
  /** Applies a {gte, lt} range like the database would. */
  const inRange = (range, iso) => {
    const t = new Date(iso).getTime();
    return (!range.gte || t >= range.gte.getTime()) && (!range.lt || t < range.lt.getTime());
  };

  it("dari=sampai=one day covers 00:00 .. 23:59:59.999 WIB of that day only", async () => {
    const where = await whereOf({ dari: "2026-12-14", sampai: "2026-12-14" });
    const range = where.AND[0].tglEvent;
    expect(range).toEqual({
      gte: new Date("2026-12-13T17:00:00.000Z"),
      lt: new Date("2026-12-14T17:00:00.000Z"),
    });
    // 00:00 WIB (still the previous day in UTC) is included
    expect(inRange(range, "2026-12-14T00:00:00+07:00")).toBe(true);
    // 06:00 WIB (23:00 UTC the day before) is included
    expect(inRange(range, "2026-12-14T06:00:00+07:00")).toBe(true);
    expect(inRange(range, "2026-12-13T23:00:00.000Z")).toBe(true);
    // 23:59 WIB is included
    expect(inRange(range, "2026-12-14T23:59:00+07:00")).toBe(true);
    expect(inRange(range, "2026-12-14T23:59:59.999+07:00")).toBe(true);
    // next day 00:00 WIB and previous day 23:59 WIB are excluded
    expect(inRange(range, "2026-12-15T00:00:00+07:00")).toBe(false);
    expect(inRange(range, "2026-12-13T23:59:59.999+07:00")).toBe(false);
  });

  it("sampai at the end of a month / year rolls over correctly", async () => {
    expect((await whereOf({ sampai: "2026-02-28" })).AND[0].tglEvent.lt).toEqual(new Date("2026-02-28T17:00:00.000Z"));
    db = makeDb();
    eventService.db = db;
    expect((await whereOf({ sampai: "2028-02-29" })).AND[0].tglEvent.lt).toEqual(new Date("2028-02-29T17:00:00.000Z"));
    db = makeDb();
    eventService.db = db;
    const range = (await whereOf({ sampai: "2026-12-31" })).AND[0].tglEvent;
    expect(inRange(range, "2026-12-31T23:59:00+07:00")).toBe(true);
    expect(inRange(range, "2027-01-01T00:00:00+07:00")).toBe(false);
  });

  it("dari equal to sampai is allowed; trimmed dates are accepted", async () => {
    await expect(eventService.getAllEvents({ dari: " 2026-05-05 ", sampai: "2026-05-05" }, ADMIN)).resolves.toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Wildcards are matched literally
// ---------------------------------------------------------------------------
describe("LIKE wildcards are escaped", () => {
  it.each([
    ["100%", "100\\%"],
    ["a_b", "a\\_b"],
    ["back\\slash", "back\\\\slash"],
    ["%_\\", "\\%\\_\\\\"],
    ["biasa saja", "biasa saja"],
  ])("escapeLike(%j) -> %j", (input, expected) => {
    expect(eventService.escapeLike(input)).toBe(expected);
  });

  it("q and pemain are escaped before reaching contains", async () => {
    const where = await whereOf({ q: "50%_off", pemain: "a_b\\c" });
    expect(where.AND).toEqual([Q_COND("50\\%\\_off"), PEMAIN_COND("a\\_b\\\\c")]);
  });

  it("a q of only wildcards still filters (does not match everything unescaped)", async () => {
    const where = await whereOf({ q: "%" });
    expect(where.AND).toEqual([Q_COND("\\%")]);
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
describe("validation", () => {
  const MAX_Q = eventService.MAX_Q;
  const MAX_PEMAIN = eventService.MAX_PEMAIN;

  it("limits are 100 (q) and 60 (pemain)", () => {
    expect(MAX_Q).toBe(100);
    expect(MAX_PEMAIN).toBe(60);
  });

  it("messages match the plan", () => {
    expect(MSG).toEqual({
      Q_INVALID: "q must be text of at most 100 characters.",
      PEMAIN_INVALID: "pemain must be text of at most 60 characters.",
      TANGGAL_INVALID: "dari and sampai must be valid dates (YYYY-MM-DD).",
      RENTANG_INVALID: "dari must be on or before sampai.",
      WAKTU_INVALID: "waktu must be one of: lalu, akan",
      URUT_INVALID: "urut must be one of: terbaru, terlama",
    });
  });

  it.each([
    ["q 100 chars", { q: "a".repeat(100) }],
    ["q 100 chars after trim", { q: `  ${"a".repeat(100)}  ` }],
    ["q 100 emoji (code points)", { q: "\u{1F600}".repeat(100) }],
    ["pemain 60 chars", { pemain: "b".repeat(60) }],
    ["pemain 60 chars after trim", { pemain: ` ${"b".repeat(60)} ` }],
  ])("%s -> accepted", async (_l, query) => {
    await expect(eventService.getAllEvents(query, ADMIN)).resolves.toBeTruthy();
  });

  it.each([
    ["", undefined],
    ["   ", undefined],
    ["\t\n", undefined],
  ])("blank q/pemain %j -> ignored", async (blank) => {
    const where = await whereOf({ q: blank, pemain: blank, dari: blank, sampai: blank, waktu: "", urut: "" });
    expect(where).toEqual({});
  });

  const INVALID = [
    ["q array", { q: ["a", "b"] }, MSG.Q_INVALID],
    ["q object", { q: { a: "1" } }, MSG.Q_INVALID],
    ["q number", { q: 5 }, MSG.Q_INVALID],
    ["q 101 chars", { q: "a".repeat(101) }, MSG.Q_INVALID],
    ["q 101 chars after trim", { q: ` ${"a".repeat(101)} ` }, MSG.Q_INVALID],
    ["q with NUL", { q: "a\u0000b" }, MSG.Q_INVALID],
    ["pemain array", { pemain: ["a"] }, MSG.PEMAIN_INVALID],
    ["pemain object", { pemain: { nama: "x" } }, MSG.PEMAIN_INVALID],
    ["pemain boolean", { pemain: true }, MSG.PEMAIN_INVALID],
    ["pemain 61 chars", { pemain: "b".repeat(61) }, MSG.PEMAIN_INVALID],
    ["dari array", { dari: ["2026-01-01"] }, MSG.TANGGAL_INVALID],
    ["dari wrong format", { dari: "01-01-2026" }, MSG.TANGGAL_INVALID],
    ["dari with time", { dari: "2026-01-01T00:00:00Z" }, MSG.TANGGAL_INVALID],
    ["dari not a date", { dari: "abcd-ef-gh" }, MSG.TANGGAL_INVALID],
    ["dari 2026-02-30", { dari: "2026-02-30" }, MSG.TANGGAL_INVALID],
    ["sampai 2026-02-29 (not a leap year)", { sampai: "2026-02-29" }, MSG.TANGGAL_INVALID],
    ["sampai 2026-13-01", { sampai: "2026-13-01" }, MSG.TANGGAL_INVALID],
    ["sampai 2026-04-31", { sampai: "2026-04-31" }, MSG.TANGGAL_INVALID],
    ["sampai 2026-00-10", { sampai: "2026-00-10" }, MSG.TANGGAL_INVALID],
    ["dari > sampai", { dari: "2026-12-15", sampai: "2026-12-14" }, MSG.RENTANG_INVALID],
    ["waktu unknown", { waktu: "kemarin" }, MSG.WAKTU_INVALID],
    ["waktu wrong case", { waktu: "LALU" }, MSG.WAKTU_INVALID],
    ["waktu array", { waktu: ["lalu", "akan"] }, MSG.WAKTU_INVALID],
    ["urut unknown", { urut: "acak" }, MSG.URUT_INVALID],
    ["urut array", { urut: ["terbaru"] }, MSG.URUT_INVALID],
  ];

  it.each(INVALID)("%s -> 400 with the plan message, no query", async (_l, query, message) => {
    for (const viewer of [ADMIN, MEMBER]) {
      db = makeDb();
      eventService.db = db;
      await expect(eventService.getAllEvents(query, viewer)).rejects.toMatchObject({ status: 400, message });
      expect(db.event.findMany).not.toHaveBeenCalled();
      expect(db.event.count).not.toHaveBeenCalled();
    }
  });

  it("2028-02-29 (leap year) is a valid date", async () => {
    await expect(eventService.getAllEvents({ dari: "2028-02-29" }, ADMIN)).resolves.toBeTruthy();
  });
});
