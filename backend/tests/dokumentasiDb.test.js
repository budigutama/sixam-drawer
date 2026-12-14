/**
 * Dokumentasi T2: DB functions of dokumentasiService (A1-A12) with an
 * in-memory fake Prisma; no database. All data is dummy.
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const {
  MSG,
  MAKS_LINK,
  MAKS_URUTAN,
  ambilDokumentasi,
  tambahDokumentasi,
  ubahDokumentasi,
  hapusDokumentasi,
} = require("../services/dokumentasiService.js");
const { TX_OPTIONS } = require("../services/errors.js");

const ADMIN = { id: 1, role: "admin", playerId: null };
const MEMBER = { id: 2, role: "user", playerId: 11 };

const eventDummy = (over = {}) => ({ id: 1, judul: "Event Dummy", jenis: "football", status: "closed", ...over });

const link = (over = {}) => ({
  id: 1,
  eventId: 1,
  url: "https://photos.example.com/album/a",
  judul: "Album A",
  jenis: "foto",
  urutan: 1,
  dibuatOleh: 1,
  createdAt: new Date("2026-06-01T00:00:00Z"),
  updatedAt: new Date("2026-06-01T00:00:00Z"),
  ...over,
});

function prismaError(code) {
  const e = new Error(`prisma ${code}`);
  e.code = code;
  return e;
}

/**
 * Fake Prisma. `log` records every call as "<where>:<model>.<fn>" where
 * <where> is "tx" inside $transaction and "db" outside.
 */
function makeDb({ events = [eventDummy(), eventDummy({ id: 2, judul: "Event Dua" })], docs = [], fail = {} } = {}) {
  const state = {
    events: new Map(events.map((e) => [e.id, { ...e }])),
    docs: docs.map((d) => ({ ...d })),
    nextId: 100,
    inTx: false,
    log: [],
    txOptions: [],
  };
  const where = () => (state.inTx ? "tx" : "db");
  const rec = (name) => state.log.push(`${where()}:${name}`);
  const failIf = (name) => {
    if (fail[name]) throw prismaError(fail[name]);
  };
  const cocok = (d, w = {}) => {
    if (w.eventId !== undefined && d.eventId !== w.eventId) return false;
    if (w.url !== undefined && d.url !== w.url) return false;
    if (w.NOT && w.NOT.id !== undefined && d.id === w.NOT.id) return false;
    return true;
  };

  const client = {
    $queryRaw: vi.fn(async () => {
      rec("lock");
      return [];
    }),
    $transaction: vi.fn(async (fn, opts) => {
      state.txOptions.push(opts);
      const snapshot = state.docs.map((d) => ({ ...d }));
      state.inTx = true;
      try {
        return await fn(client);
      } catch (err) {
        state.docs = snapshot; // rollback
        throw err;
      } finally {
        state.inTx = false;
      }
    }),
    event: {
      findUnique: vi.fn(async ({ where: w }) => {
        rec("event.findUnique");
        return state.events.has(w.id) ? { ...state.events.get(w.id) } : null;
      }),
    },
    dokumentasiEvent: {
      findMany: vi.fn(async ({ where: w }) => {
        rec("findMany");
        return state.docs.filter((d) => cocok(d, w)).map((d) => ({ ...d }));
      }),
      findUnique: vi.fn(async ({ where: w }) => {
        rec("findUnique");
        const d = state.docs.find((x) => x.id === w.id);
        return d ? { ...d } : null;
      }),
      findFirst: vi.fn(async ({ where: w }) => {
        rec("findFirst");
        const d = state.docs.find((x) => cocok(x, w));
        return d ? { id: d.id } : null;
      }),
      count: vi.fn(async ({ where: w }) => {
        rec("count");
        return state.docs.filter((d) => cocok(d, w)).length;
      }),
      aggregate: vi.fn(async ({ where: w }) => {
        rec("aggregate");
        const rows = state.docs.filter((d) => cocok(d, w));
        return { _max: { urutan: rows.length ? Math.max(...rows.map((d) => d.urutan)) : null } };
      }),
      create: vi.fn(async ({ data }) => {
        rec("create");
        failIf("create");
        const row = { id: state.nextId++, createdAt: new Date(), updatedAt: new Date(), ...data };
        state.docs.push(row);
        return { ...row };
      }),
      update: vi.fn(async ({ where: w, data }) => {
        rec("update");
        failIf("update");
        const d = state.docs.find((x) => x.id === w.id);
        if (!d) throw prismaError("P2025");
        Object.assign(d, data);
        return { ...d };
      }),
      delete: vi.fn(async ({ where: w }) => {
        rec("delete");
        failIf("delete");
        const i = state.docs.findIndex((x) => x.id === w.id);
        if (i < 0) throw prismaError("P2025");
        return state.docs.splice(i, 1)[0];
      }),
    },
  };
  return { prisma: client, state };
}

async function galat(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error("expected a rejection");
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------
describe("ambilDokumentasi", () => {
  it("member: list sorted by urutan then id, without dibuatOleh", async () => {
    const { prisma } = makeDb({
      docs: [
        link({ id: 3, urutan: 2, url: "https://a.example.com/3" }),
        link({ id: 2, urutan: 1, url: "https://a.example.com/2" }),
        link({ id: 1, urutan: 2, url: "https://a.example.com/1" }),
        link({ id: 9, eventId: 2, urutan: 1, url: "https://a.example.com/9" }),
      ],
    });
    const data = await ambilDokumentasi(MEMBER, "1", { prisma });
    expect(data.map((d) => d.id)).toEqual([2, 1, 3]);
    for (const d of data) {
      expect(Object.keys(d).sort()).toEqual(["createdAt", "id", "jenis", "judul", "url", "urutan"]);
    }
    expect(prisma.dokumentasiEvent.findMany.mock.calls[0][0].orderBy).toEqual([{ urutan: "asc" }, { id: "asc" }]);
  });

  it("admin gets dibuatOleh", async () => {
    const { prisma } = makeDb({ docs: [link()] });
    const data = await ambilDokumentasi(ADMIN, 1, { prisma });
    expect(data[0].dibuatOleh).toBe(1);
  });

  it("draft event: member 404, admin 200", async () => {
    const { prisma } = makeDb({ events: [eventDummy({ status: "draft" })], docs: [link()] });
    const err = await galat(ambilDokumentasi(MEMBER, "1", { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.EVENT_NOT_FOUND);
    expect(prisma.dokumentasiEvent.findMany).not.toHaveBeenCalled();
    const data = await ambilDokumentasi(ADMIN, "1", { prisma });
    expect(data).toHaveLength(1);
  });

  it("unknown event -> 404", async () => {
    const { prisma } = makeDb();
    const err = await galat(ambilDokumentasi(ADMIN, "77", { prisma }));
    expect(err.status).toBe(404);
  });

  it.each(["abc", "1x", "-1", "0", "1.5", " 1", "2147483648", "99999999999999999999", ""])(
    "event id %j -> 404 without a DB read",
    async (id) => {
      const { prisma } = makeDb();
      const err = await galat(ambilDokumentasi(ADMIN, id, { prisma }));
      expect(err.status).toBe(404);
      expect(err.message).toBe(MSG.EVENT_NOT_FOUND);
      expect(prisma.event.findUnique).not.toHaveBeenCalled();
    },
  );

  it("id 2147483647 is accepted (max INT4)", async () => {
    const { prisma } = makeDb({ events: [eventDummy({ id: 2147483647 })] });
    await expect(ambilDokumentasi(ADMIN, "2147483647", { prisma })).resolves.toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// POST
// ---------------------------------------------------------------------------
describe("tambahDokumentasi", () => {
  it("locks first, then count / duplicate / max, writes in tx; list read after commit", async () => {
    const { prisma, state } = makeDb({ docs: [link({ urutan: 4 })] });
    const data = await tambahDokumentasi(
      ADMIN,
      "1",
      { url: "https://video.example.com/watch?v=x#t=1", judul: "  Video  ", jenis: "video" },
      { prisma },
    );
    expect(state.log).toEqual([
      "tx:lock",
      "tx:event.findUnique",
      "tx:count",
      "tx:findFirst",
      "tx:aggregate",
      "tx:create",
      "db:findMany",
    ]);
    expect(state.txOptions).toEqual([TX_OPTIONS]);
    const baru = data.find((d) => d.url.startsWith("https://video."));
    expect(baru).toMatchObject({ judul: "Video", jenis: "video", urutan: 5, dibuatOleh: 1 });
    expect(data.map((d) => d.urutan)).toEqual([4, 5]);
  });

  it("urutan = 1 on an empty event, jenis defaults to lainnya, judul empty -> null", async () => {
    const { prisma } = makeDb();
    const data = await tambahDokumentasi(ADMIN, "1", { url: "https://drive.example.com/f", judul: "   " }, { prisma });
    expect(data).toEqual([
      expect.objectContaining({ urutan: 1, jenis: "lainnya", judul: null, url: "https://drive.example.com/f" }),
    ]);
  });

  it("urutan is capped at MAKS_URUTAN: max 1000 -> new link 1000, listed after by id", async () => {
    const { prisma } = makeDb({ docs: [link({ id: 7, urutan: MAKS_URUTAN, url: "https://a.example.com/akhir" })] });
    const data = await tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/baru" }, { prisma });
    expect(prisma.dokumentasiEvent.create.mock.calls[0][0].data.urutan).toBe(MAKS_URUTAN);
    expect(data.map((d) => d.urutan)).toEqual([MAKS_URUTAN, MAKS_URUTAN]);
    expect(data.map((d) => d.url)).toEqual(["https://a.example.com/akhir", "https://b.example.com/baru"]);
  });

  it("urutan just below the cap: max 999 -> 1000", async () => {
    const { prisma } = makeDb({ docs: [link({ urutan: MAKS_URUTAN - 1 })] });
    await tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/baru" }, { prisma });
    expect(prisma.dokumentasiEvent.create.mock.calls[0][0].data.urutan).toBe(MAKS_URUTAN);
  });

  it("stores the normalized href", async () => {
    const { prisma } = makeDb();
    const data = await tambahDokumentasi(ADMIN, "1", { url: "https://Photos.Example.COM" }, { prisma });
    expect(data[0].url).toBe("https://photos.example.com/");
  });

  it("ignores unknown / forbidden body fields (eventId, id, dibuatOleh, urutan, createdAt)", async () => {
    const { prisma } = makeDb();
    await tambahDokumentasi(
      ADMIN,
      "1",
      { url: "https://a.example.com/x", eventId: 2, id: 5, dibuatOleh: 99, urutan: 500, createdAt: "2000-01-01", admin: true },
      { prisma },
    );
    const { data } = prisma.dokumentasiEvent.create.mock.calls[0][0];
    expect(Object.keys(data).sort()).toEqual(["dibuatOleh", "eventId", "jenis", "judul", "url", "urutan"]);
    expect(data).toMatchObject({ eventId: 1, dibuatOleh: 1, urutan: 1 });
  });

  it(`limit: ${MAKS_LINK} links -> 409 LIMIT_REACHED, nothing written`, async () => {
    const docs = Array.from({ length: MAKS_LINK }, (_, i) => link({ id: i + 1, urutan: i + 1, url: `https://a.example.com/${i}` }));
    const { prisma, state } = makeDb({ docs });
    const err = await galat(tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/" }, { prisma }));
    expect(err.status).toBe(409);
    expect(err.message).toBe(MSG.LIMIT_REACHED);
    expect(prisma.dokumentasiEvent.create).not.toHaveBeenCalled();
    expect(state.log.indexOf("tx:lock")).toBeLessThan(state.log.indexOf("tx:count"));
  });

  it(`${MAKS_LINK - 1} links: the 20th is accepted`, async () => {
    const docs = Array.from({ length: MAKS_LINK - 1 }, (_, i) => link({ id: i + 1, urutan: i + 1, url: `https://a.example.com/${i}` }));
    const { prisma } = makeDb({ docs });
    const data = await tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/" }, { prisma });
    expect(data).toHaveLength(MAKS_LINK);
  });

  it("limit counts per event only", async () => {
    const docs = Array.from({ length: MAKS_LINK }, (_, i) => link({ id: i + 1, eventId: 2, url: `https://a.example.com/${i}` }));
    const { prisma } = makeDb({ docs });
    await expect(tambahDokumentasi(ADMIN, "1", { url: "https://b.example.com/" }, { prisma })).resolves.toHaveLength(1);
  });

  it("duplicate url in the same event -> 409 DUPLICATE_URL (after normalization)", async () => {
    const { prisma } = makeDb({ docs: [link({ url: "https://a.example.com/" })] });
    const err = await galat(tambahDokumentasi(ADMIN, "1", { url: "https://A.example.com" }, { prisma }));
    expect(err.status).toBe(409);
    expect(err.message).toBe(MSG.DUPLICATE_URL);
    expect(prisma.dokumentasiEvent.create).not.toHaveBeenCalled();
  });

  it("same url in another event is allowed", async () => {
    const { prisma } = makeDb({ docs: [link({ eventId: 2, url: "https://a.example.com/" })] });
    await expect(tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/" }, { prisma })).resolves.toHaveLength(1);
  });

  it("P2002 from the UNIQUE constraint (race) -> 409 DUPLICATE_URL, no list read", async () => {
    const { prisma } = makeDb({ fail: { create: "P2002" } });
    const err = await galat(tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/" }, { prisma }));
    expect(err.status).toBe(409);
    expect(err.message).toBe(MSG.DUPLICATE_URL);
    expect(prisma.dokumentasiEvent.findMany).not.toHaveBeenCalled();
  });

  it("P2003 (event deleted meanwhile) -> 404 EVENT_NOT_FOUND", async () => {
    const { prisma } = makeDb({ fail: { create: "P2003" } });
    const err = await galat(tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/" }, { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.EVENT_NOT_FOUND);
  });

  it("P2028 (timeout) is passed on unchanged (toHttpError -> 503)", async () => {
    const { prisma } = makeDb({ fail: { create: "P2028" } });
    const err = await galat(tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/" }, { prisma }));
    expect(err.code).toBe("P2028");
  });

  it("unknown event -> 404 after the lock, nothing written", async () => {
    const { prisma } = makeDb();
    const err = await galat(tambahDokumentasi(ADMIN, "77", { url: "https://a.example.com/" }, { prisma }));
    expect(err.status).toBe(404);
    expect(prisma.dokumentasiEvent.create).not.toHaveBeenCalled();
  });

  it("allowed on every status, also draft and completed after confirmation (A8, A10)", async () => {
    for (const status of ["draft", "open", "closed", "completed"]) {
      const { prisma } = makeDb({
        events: [eventDummy({ status, kehadiranDikonfirmasiPada: new Date("2026-06-02T00:00:00Z") })],
      });
      await expect(tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/" }, { prisma })).resolves.toHaveLength(1);
    }
  });

  it("non_football events are allowed (K1)", async () => {
    const { prisma } = makeDb({ events: [eventDummy({ jenis: "non_football" })] });
    await expect(tambahDokumentasi(ADMIN, "1", { url: "https://a.example.com/" }, { prisma })).resolves.toHaveLength(1);
  });

  it.each([
    [{ url: "javascript:alert(1)" }, MSG.URL_INVALID],
    [{ url: "http://a.example.com/" }, MSG.URL_INVALID],
    [{}, MSG.URL_REQUIRED],
    [{ url: "https://a.example.com/", jenis: "audio" }, MSG.JENIS_INVALID],
    [{ url: "https://a.example.com/", judul: 5 }, MSG.JUDUL_INVALID],
  ])("bad body %j -> 400 before any DB call", async (body, msg) => {
    const { prisma } = makeDb();
    const err = await galat(tambahDokumentasi(ADMIN, "1", body, { prisma }));
    expect(err.status).toBe(400);
    expect(err.message).toBe(msg);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([[null], [[{ url: "https://a.example.com/" }]], ["https://a.example.com/"], [5]])(
    "body %j that is not an object -> 400 BODY_INVALID",
    async (body) => {
      const { prisma } = makeDb();
      const err = await galat(tambahDokumentasi(ADMIN, "1", body, { prisma }));
      expect(err.status).toBe(400);
      expect(err.message).toBe(MSG.BODY_INVALID);
    },
  );

  it("event id > INT4 -> 404 without a transaction", async () => {
    const { prisma } = makeDb();
    const err = await galat(tambahDokumentasi(ADMIN, "2147483648", { url: "https://a.example.com/" }, { prisma }));
    expect(err.status).toBe(404);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// PUT
// ---------------------------------------------------------------------------
describe("ubahDokumentasi", () => {
  const dua = () => [
    link({ id: 1, urutan: 1, url: "https://a.example.com/1" }),
    link({ id: 2, urutan: 2, url: "https://a.example.com/2", judul: null, jenis: "lainnya" }),
  ];

  it("updates the given fields, lock before read, list read after commit", async () => {
    const { prisma, state } = makeDb({ docs: dua() });
    const data = await ubahDokumentasi(ADMIN, "1", "2", { judul: "Baru", jenis: "video", urutan: "1" }, { prisma });
    expect(state.log).toEqual(["tx:lock", "tx:event.findUnique", "tx:findUnique", "tx:update", "db:findMany"]);
    expect(prisma.dokumentasiEvent.update.mock.calls[0][0]).toEqual({
      where: { id: 2 },
      data: { judul: "Baru", jenis: "video", urutan: 1 },
    });
    // urutan tie (1, 1) -> id order
    expect(data.map((d) => d.id)).toEqual([1, 2]);
    expect(data[1]).toMatchObject({ judul: "Baru", jenis: "video" });
  });

  it("judul null / empty clears it", async () => {
    const { prisma } = makeDb({ docs: dua() });
    const data = await ubahDokumentasi(ADMIN, "1", "1", { judul: "" }, { prisma });
    expect(data[0].judul).toBeNull();
  });

  it.each([[{}], [{ eventId: 2, dibuatOleh: 9, id: 3 }], [{ url: undefined }]])(
    "body %j without updatable fields -> 400 BODY_EMPTY",
    async (body) => {
      const { prisma } = makeDb({ docs: dua() });
      const err = await galat(ubahDokumentasi(ADMIN, "1", "1", body, { prisma }));
      expect(err.status).toBe(400);
      expect(err.message).toBe(MSG.BODY_EMPTY);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it("unknown fields are ignored next to a valid one", async () => {
    const { prisma } = makeDb({ docs: dua() });
    await ubahDokumentasi(ADMIN, "1", "1", { judul: "X", eventId: 2, dibuatOleh: 9, id: 7 }, { prisma });
    expect(prisma.dokumentasiEvent.update.mock.calls[0][0].data).toEqual({ judul: "X" });
  });

  it.each([
    [{ url: "data:text/html,x" }, MSG.URL_INVALID],
    [{ url: null }, MSG.URL_REQUIRED],
    [{ urutan: 0 }, MSG.URUTAN_INVALID],
    [{ urutan: 1001 }, MSG.URUTAN_INVALID],
    [{ urutan: null }, MSG.URUTAN_INVALID],
    [{ jenis: "FOTO" }, MSG.JENIS_INVALID],
  ])("bad field %j -> 400", async (body, msg) => {
    const { prisma } = makeDb({ docs: dua() });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "1", body, { prisma }));
    expect(err.status).toBe(400);
    expect(err.message).toBe(msg);
    expect(prisma.dokumentasiEvent.update).not.toHaveBeenCalled();
  });

  it("url changed to one already in the event -> 409 DUPLICATE_URL", async () => {
    const { prisma } = makeDb({ docs: dua() });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "2", { url: "https://a.example.com/1" }, { prisma }));
    expect(err.status).toBe(409);
    expect(err.message).toBe(MSG.DUPLICATE_URL);
    expect(prisma.dokumentasiEvent.update).not.toHaveBeenCalled();
  });

  it("same url as itself is not a duplicate (no duplicate check)", async () => {
    const { prisma } = makeDb({ docs: dua() });
    await ubahDokumentasi(ADMIN, "1", "2", { url: "https://a.example.com/2" }, { prisma });
    expect(prisma.dokumentasiEvent.findFirst).not.toHaveBeenCalled();
    expect(prisma.dokumentasiEvent.update).toHaveBeenCalledTimes(1);
  });

  it("duplicate check excludes the row itself", async () => {
    const { prisma } = makeDb({ docs: dua() });
    await ubahDokumentasi(ADMIN, "1", "2", { url: "https://a.example.com/baru" }, { prisma });
    expect(prisma.dokumentasiEvent.findFirst.mock.calls[0][0].where).toEqual({
      eventId: 1,
      url: "https://a.example.com/baru",
      NOT: { id: 2 },
    });
  });

  it("IDOR: link of another event -> 404 DOC_NOT_FOUND, nothing written", async () => {
    const { prisma } = makeDb({ docs: [link({ id: 9, eventId: 2 })] });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "9", { judul: "X" }, { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.DOC_NOT_FOUND);
    expect(prisma.dokumentasiEvent.update).not.toHaveBeenCalled();
  });

  it("unknown link -> 404", async () => {
    const { prisma } = makeDb({ docs: dua() });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "55", { judul: "X" }, { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.DOC_NOT_FOUND);
  });

  it.each(["abc", "0", "2147483648", "1e3"])("dokumentasiId %j -> 404 without a transaction", async (id) => {
    const { prisma } = makeDb({ docs: dua() });
    const err = await galat(ubahDokumentasi(ADMIN, "1", id, { judul: "X" }, { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.DOC_NOT_FOUND);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("P2025 (row removed meanwhile) -> 404 DOC_NOT_FOUND", async () => {
    const { prisma } = makeDb({ docs: dua(), fail: { update: "P2025" } });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "1", { judul: "X" }, { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.DOC_NOT_FOUND);
  });

  it("P2002 on update (race) -> 409 DUPLICATE_URL", async () => {
    const { prisma } = makeDb({ docs: dua(), fail: { update: "P2002" } });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "1", { url: "https://a.example.com/baru" }, { prisma }));
    expect(err.status).toBe(409);
    expect(err.message).toBe(MSG.DUPLICATE_URL);
  });

  it("body not an object -> 400 BODY_INVALID", async () => {
    const { prisma } = makeDb({ docs: dua() });
    const err = await galat(ubahDokumentasi(ADMIN, "1", "1", [{ judul: "X" }], { prisma }));
    expect(err.status).toBe(400);
    expect(err.message).toBe(MSG.BODY_INVALID);
  });
});

// ---------------------------------------------------------------------------
// DELETE
// ---------------------------------------------------------------------------
describe("hapusDokumentasi", () => {
  it("deletes under the lock and returns the remaining list read after commit", async () => {
    const { prisma, state } = makeDb({
      docs: [link({ id: 1, url: "https://a.example.com/1" }), link({ id: 2, urutan: 2, url: "https://a.example.com/2" })],
    });
    const data = await hapusDokumentasi(ADMIN, "1", "1", { prisma });
    expect(state.log).toEqual(["tx:lock", "tx:event.findUnique", "tx:findUnique", "tx:delete", "db:findMany"]);
    expect(data.map((d) => d.id)).toEqual([2]);
  });

  it("IDOR: link of another event -> 404, nothing deleted", async () => {
    const { prisma, state } = makeDb({ docs: [link({ id: 9, eventId: 2 })] });
    const err = await galat(hapusDokumentasi(ADMIN, "1", "9", { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.DOC_NOT_FOUND);
    expect(prisma.dokumentasiEvent.delete).not.toHaveBeenCalled();
    expect(state.docs).toHaveLength(1);
  });

  it("P2025 -> 404 DOC_NOT_FOUND", async () => {
    const { prisma } = makeDb({ docs: [link()], fail: { delete: "P2025" } });
    const err = await galat(hapusDokumentasi(ADMIN, "1", "1", { prisma }));
    expect(err.status).toBe(404);
    expect(err.message).toBe(MSG.DOC_NOT_FOUND);
  });

  it("ids > INT4 -> 404 without a transaction", async () => {
    const { prisma } = makeDb({ docs: [link()] });
    expect((await galat(hapusDokumentasi(ADMIN, "2147483648", "1", { prisma }))).status).toBe(404);
    expect((await galat(hapusDokumentasi(ADMIN, "1", "2147483648", { prisma }))).status).toBe(404);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("allowed after attendance confirmation on a completed event (A10)", async () => {
    const { prisma } = makeDb({
      events: [eventDummy({ status: "completed", kehadiranDikonfirmasiPada: new Date("2026-06-02T00:00:00Z") })],
      docs: [link()],
    });
    await expect(hapusDokumentasi(ADMIN, "1", "1", { prisma })).resolves.toEqual([]);
  });
});
