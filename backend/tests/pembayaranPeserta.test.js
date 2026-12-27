/**
 * HTM + status bayar (plan docs/rencana/2026-12-14-form-event-htm-bayar.md,
 * A7-A16): pembayaranService.ubahPembayaran and its validators.
 * No database: a fake Prisma client logs every call and whether it happened
 * inside $transaction. Dummy data only.
 */
import { describe, it, expect, vi } from "vitest";
import pembayaranService from "../services/pembayaranService";

const { ubahPembayaran, validasiCatatan, validasiSudahBayar, validasiBody, susunDataUpdate, MSG, MAKS_CATATAN } =
  pembayaranService;

const NOW = new Date("2026-12-20T10:00:00Z");
const EARLIER = new Date("2026-12-01T08:00:00Z");
const ADMIN = { id: 1, role: "admin", playerId: null };

const event = (over = {}) => ({
  id: 1,
  judul: "Fun Football Dummy",
  jenis: "football",
  status: "open",
  htm: 50000,
  kehadiranDikonfirmasiPada: null,
  ...over,
});

const peserta = (over = {}) => ({
  id: 11,
  eventId: 1,
  playerId: 501,
  posisiUntukEvent: "MID",
  didaftarkanOleh: "self",
  sudahBayar: false,
  catatan: null,
  bayarDitandaiPada: null,
  bayarDitandaiOleh: null,
  ...over,
});

function makeDb({ ev = event(), row = peserta(), updateImpl, posted = false } = {}) {
  const state = { inTx: false, log: [] };
  let current = row ? { ...row } : null;
  const rec = (name) => state.log.push(`${state.inTx ? "tx" : "db"}:${name}`);
  const participantModel = {
    findUnique: vi.fn(async () => {
      rec("participant.findUnique");
      if (!current) return null;
      return state.inTx ? { ...current } : { ...current, player: { id: current.playerId, nama: "Pemain Dummy" } };
    }),
    update: vi.fn(async (args) => {
      rec("participant.update");
      if (updateImpl) return updateImpl(args);
      current = { ...current, ...args.data };
      return { ...current };
    }),
  };
  const tx = {
    $queryRaw: vi.fn(async () => {
      rec("lock");
      return ev ? [{ id: ev.id }] : [];
    }),
    event: {
      findUnique: vi.fn(async () => {
        rec("event.findUnique");
        return ev;
      }),
    },
    eventParticipant: participantModel,
    // Keuangan (P3): active posting of the event, or null.
    jurnal: {
      findFirst: vi.fn(async () => {
        rec("jurnal.findFirst");
        return posted ? { id: 900 } : null;
      }),
    },
  };
  const prisma = {
    eventParticipant: participantModel,
    $transaction: vi.fn(async (fn, opts) => {
      state.txOptions = opts;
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
// Validators (pure)
// ---------------------------------------------------------------------------
describe("validasiSudahBayar (strict boolean)", () => {
  it.each([true, false])("accepts %s", (v) => {
    expect(validasiSudahBayar(v)).toBe(v);
  });

  it.each([["true"], ["false"], [1], [0], [null], [{}], [[]]])("rejects %j -> 400", (v) => {
    expect(() => validasiSudahBayar(v)).toThrow(MSG.SUDAH_BAYAR_INVALID);
  });
});

describe("validasiCatatan", () => {
  it("trims; empty / whitespace / null -> null", () => {
    expect(validasiCatatan("  Lunas via transfer  ")).toBe("Lunas via transfer");
    expect(validasiCatatan("")).toBeNull();
    expect(validasiCatatan("   \n  ")).toBeNull();
    expect(validasiCatatan(null)).toBeNull();
  });

  it("keeps newlines and normalizes \\r\\n to \\n", () => {
    expect(validasiCatatan("Baris 1\nBaris 2")).toBe("Baris 1\nBaris 2");
    expect(validasiCatatan("Baris 1\r\nBaris 2\r\n")).toBe("Baris 1\nBaris 2");
  });

  it("max 200 characters, counted as code points", () => {
    expect(validasiCatatan("a".repeat(MAKS_CATATAN))).toHaveLength(200);
    expect(() => validasiCatatan("a".repeat(MAKS_CATATAN + 1))).toThrow(MSG.CATATAN_INVALID);
    // 200 emoji = 400 UTF-16 units but 200 characters.
    expect(Array.from(validasiCatatan("\u{1F600}".repeat(200)))).toHaveLength(200);
    expect(() => validasiCatatan("\u{1F600}".repeat(201))).toThrow(MSG.CATATAN_INVALID);
  });

  it("\\r\\n counts as one character after normalization", () => {
    const s = "a".repeat(99) + "\r\n" + "b".repeat(100);
    expect(validasiCatatan(s)).toHaveLength(200);
  });

  it.each([
    ["tab", "a\tb"],
    ["lone CR", "a\rb"],
    ["NUL", "a\u0000b"],
    ["ESC", "a\u001bb"],
    ["DEL", "a\u007fb"],
    ["C1", "a\u0085b"],
    ["line separator", "a\u2028b"],
    ["bidi override", "a\u202eb"],
    ["bidi isolate", "a\u2066b"],
  ])("rejects control character (%s) -> 400", (_l, v) => {
    expect(() => validasiCatatan(v)).toThrow(MSG.CATATAN_INVALID);
  });

  it.each([[123], [true], [{}], [["a"]]])("rejects non-string %j -> 400", (v) => {
    expect(() => validasiCatatan(v)).toThrow(MSG.CATATAN_INVALID);
  });

  it("plain text with HTML-looking content is stored as is (rendered as text by the UI)", () => {
    expect(validasiCatatan("<b>Lunas</b>")).toBe("<b>Lunas</b>");
  });
});

describe("validasiBody", () => {
  it.each([[null], [undefined], ["teks"], [42], [[{ sudahBayar: true }]]])("non-object %j -> 400", (b) => {
    expect(() => validasiBody(b)).toThrow(MSG.BODY_INVALID);
  });

  it("needs at least one of sudahBayar / catatan", () => {
    expect(() => validasiBody({})).toThrow(MSG.BODY_EMPTY);
    expect(() => validasiBody({ sudahBayar: undefined })).toThrow(MSG.BODY_EMPTY);
  });

  it("ignores every other field (no mass assignment)", () => {
    const body = JSON.parse(
      '{"sudahBayar":true,"eventId":2,"playerId":9,"bayarDitandaiOleh":99,"bayarDitandaiPada":"2020-01-01","hadir":true,"__proto__":{"x":1}}',
    );
    expect(validasiBody(body)).toEqual({ sudahBayar: true });
    expect(() => validasiBody({ eventId: 2, hadir: true })).toThrow(MSG.BODY_EMPTY);
  });

  it("catatan: null clears the note", () => {
    expect(validasiBody({ catatan: null })).toEqual({ catatan: null });
  });
});

describe("susunDataUpdate (A10)", () => {
  it("sudahBayar changes -> bayarDitandaiPada/Oleh set", () => {
    expect(susunDataUpdate(peserta(), { sudahBayar: true }, 1, NOW)).toEqual({
      sudahBayar: true,
      bayarDitandaiPada: NOW,
      bayarDitandaiOleh: 1,
    });
    expect(susunDataUpdate(peserta({ sudahBayar: true }), { sudahBayar: false }, 2, NOW)).toEqual({
      sudahBayar: false,
      bayarDitandaiPada: NOW,
      bayarDitandaiOleh: 2,
    });
  });

  it("same sudahBayar -> no change at all", () => {
    expect(susunDataUpdate(peserta({ sudahBayar: true }), { sudahBayar: true }, 1, NOW)).toEqual({});
  });

  it("catatan only -> bayarDitandai* untouched", () => {
    expect(susunDataUpdate(peserta(), { catatan: "Titip ke bendahara" }, 1, NOW)).toEqual({ catatan: "Titip ke bendahara" });
  });
});

// ---------------------------------------------------------------------------
// ubahPembayaran (DB)
// ---------------------------------------------------------------------------
describe("ubahPembayaran", () => {
  it("locks the event first, then reads, then updates, all in one transaction; response read after commit", async () => {
    const db = makeDb();
    const result = await ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, db.deps);
    expect(db.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(db.state.txOptions).toEqual({ maxWait: 5000, timeout: 10000 });
    expect(db.state.log).toEqual([
      "tx:lock",
      "tx:event.findUnique",
      "tx:participant.findUnique",
      "tx:jurnal.findFirst",
      "tx:participant.update",
      "db:participant.findUnique",
    ]);
    expect(result).toMatchObject({ id: 11, sudahBayar: true, bayarDitandaiPada: NOW, bayarDitandaiOleh: 1 });
    expect(result.player).toMatchObject({ id: 501 });
    expect(db.prisma.eventParticipant.findUnique.mock.calls.at(-1)[0]).toEqual({
      where: { id: 11 },
      include: { player: true },
    });
  });

  it("FOR UPDATE lock uses a bound parameter", async () => {
    const db = makeDb();
    await ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, db.deps);
    const [strings, ...values] = db.tx.$queryRaw.mock.calls[0];
    expect(strings.join("?")).toBe("SELECT id FROM events WHERE id = ? FOR UPDATE");
    expect(values).toEqual([1]);
  });

  it("update data: only sudahBayar/catatan/bayarDitandai*, keyed by participant id", async () => {
    const db = makeDb();
    await ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true, catatan: " Cash ", eventId: 2, hadir: true }, db.deps);
    expect(db.tx.eventParticipant.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { sudahBayar: true, bayarDitandaiPada: NOW, bayarDitandaiOleh: 1, catatan: "Cash" },
    });
  });

  it("sudahBayar unchanged + catatan -> only catatan written, old bayarDitandai* kept", async () => {
    const db = makeDb({ row: peserta({ sudahBayar: true, bayarDitandaiPada: EARLIER, bayarDitandaiOleh: 3 }) });
    const r = await ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true, catatan: "Lunas" }, db.deps);
    expect(db.tx.eventParticipant.update.mock.calls[0][0].data).toEqual({ catatan: "Lunas" });
    expect(r).toMatchObject({ bayarDitandaiPada: EARLIER, bayarDitandaiOleh: 3 });
  });

  it("nothing changes -> no update, still 200 with the row", async () => {
    const db = makeDb({ row: peserta({ sudahBayar: true }) });
    const r = await ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, db.deps);
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
    expect(r).toMatchObject({ id: 11, sudahBayar: true });
  });

  it("unmark (true -> false) records who and when", async () => {
    const db = makeDb({ row: peserta({ sudahBayar: true, bayarDitandaiPada: EARLIER, bayarDitandaiOleh: 3 }) });
    const r = await ubahPembayaran({ id: 4, role: "admin" }, 1, 11, { sudahBayar: false }, db.deps);
    expect(r).toMatchObject({ sudahBayar: false, bayarDitandaiPada: NOW, bayarDitandaiOleh: 4 });
  });

  it("IDOR: participant of another event -> 404, nothing written", async () => {
    const db = makeDb({ row: peserta({ eventId: 2 }) });
    await expectError(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, db.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
    expect(db.tx.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("unknown participant -> 404; unknown event -> 404 before the participant is read", async () => {
    const a = makeDb({ row: null });
    await expectError(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, a.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
    const b = makeDb({ ev: null });
    await expectError(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, b.deps), 404, MSG.EVENT_NOT_FOUND);
    expect(b.tx.eventParticipant.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ["abc", "11", MSG.EVENT_NOT_FOUND],
    ["0", "11", MSG.EVENT_NOT_FOUND],
    ["-1", "11", MSG.EVENT_NOT_FOUND],
    ["1.5", "11", MSG.EVENT_NOT_FOUND],
    ["2147483648", "11", MSG.EVENT_NOT_FOUND],
    ["1", "2147483648", MSG.PARTICIPANT_NOT_FOUND],
    ["1", "11x", MSG.PARTICIPANT_NOT_FOUND],
    ["1", " 11", MSG.PARTICIPANT_NOT_FOUND],
    ["1", "1e3", MSG.PARTICIPANT_NOT_FOUND],
    ["1", "", MSG.PARTICIPANT_NOT_FOUND],
  ])("odd ids (%j, %j) -> 404 without a transaction", async (e, p, msg) => {
    const db = makeDb();
    await expectError(ubahPembayaran(ADMIN, e, p, { sudahBayar: true }, db.deps), 404, msg);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("max INT4 id is accepted", async () => {
    const db = makeDb({ row: peserta({ id: 2147483647 }) });
    await expect(ubahPembayaran(ADMIN, "1", "2147483647", { sudahBayar: true }, db.deps)).resolves.toMatchObject({
      sudahBayar: true,
    });
  });

  it("invalid body -> 400 without a transaction", async () => {
    const db = makeDb();
    await expectError(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: "true" }, db.deps), 400, MSG.SUDAH_BAYAR_INVALID);
    await expectError(ubahPembayaran(ADMIN, 1, 11, { catatan: "a\tb" }, db.deps), 400, MSG.CATATAN_INVALID);
    await expectError(ubahPembayaran(ADMIN, 1, 11, {}, db.deps), 400, MSG.BODY_EMPTY);
    await expectError(ubahPembayaran(ADMIN, 1, 11, undefined, db.deps), 400, MSG.BODY_INVALID);
    expect(db.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["attendance confirmed", event({ status: "closed", kehadiranDikonfirmasiPada: EARLIER })],
    ["completed", event({ status: "completed", kehadiranDikonfirmasiPada: EARLIER })],
    ["draft", event({ status: "draft" })],
    ["non-football, htm null", event({ jenis: "non_football", htm: null })],
    ["htm 0 (free)", event({ htm: 0 })],
  ])("not locked (A8/A12): %s -> update allowed", async (_l, ev) => {
    const db = makeDb({ ev });
    await expect(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true, catatan: "Lunas" }, db.deps)).resolves.toMatchObject({
      sudahBayar: true,
      catatan: "Lunas",
    });
    expect(db.tx.eventParticipant.update).toHaveBeenCalledTimes(1);
  });

  it("P2025 on update (row deleted meanwhile) -> 404", async () => {
    const db = makeDb({
      updateImpl: async () => {
        throw Object.assign(new Error("Record to update not found."), { code: "P2025" });
      },
    });
    await expectError(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, db.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
  });

  it("row gone after commit -> 404", async () => {
    const db = makeDb();
    db.prisma.eventParticipant.findUnique
      .mockImplementationOnce(async () => peserta())
      .mockImplementationOnce(async () => null);
    await expectError(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, db.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
  });

  it("other errors (P2028 timeout) are passed through for toHttpError", async () => {
    const db = makeDb({
      updateImpl: async () => {
        throw Object.assign(new Error("timeout"), { code: "P2028" });
      },
    });
    await expect(ubahPembayaran(ADMIN, 1, 11, { sudahBayar: true }, db.deps)).rejects.toMatchObject({ code: "P2028" });
  });

  it("actor without a numeric id -> bayarDitandaiOleh null", async () => {
    const db = makeDb();
    await ubahPembayaran({ id: "1" }, 1, 11, { sudahBayar: true }, db.deps);
    expect(db.tx.eventParticipant.update.mock.calls[0][0].data.bayarDitandaiOleh).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Keuangan (rencana 2026-12-21, P3): sudahBayar locked while posted
// ---------------------------------------------------------------------------
describe("ubahPembayaran: lock after keuangan posting (P3)", () => {
  it("posted: changing sudahBayar -> 409, nothing written", async () => {
    const db = makeDb({ posted: true, ev: event({ status: "completed" }) });
    await expectError(ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, db.deps), 409);
    await expect(ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, db.deps)).rejects.toThrow(
      /sudah diposting/,
    );
    expect(db.prisma.eventParticipant.update).not.toHaveBeenCalled();
    const where = db.tx.jurnal.findFirst.mock.calls[0][0].where;
    expect(where).toEqual({ eventId: 1, jenis: "posting", dibatalkanPada: null });
  });

  it("posted: unmarking (true -> false) -> 409 too", async () => {
    const db = makeDb({ posted: true, row: peserta({ sudahBayar: true }) });
    await expectError(ubahPembayaran(ADMIN, "1", "11", { sudahBayar: false }, db.deps), 409);
    expect(db.prisma.eventParticipant.update).not.toHaveBeenCalled();
  });

  it("posted: catatan alone is still allowed and the posting is not even checked", async () => {
    const db = makeDb({ posted: true });
    const row = await ubahPembayaran(ADMIN, "1", "11", { catatan: "Transfer dummy" }, db.deps);
    expect(row.catatan).toBe("Transfer dummy");
    expect(db.tx.jurnal.findFirst).not.toHaveBeenCalled();
  });

  it("posted: sending the same sudahBayar (no change) with a catatan is allowed", async () => {
    const db = makeDb({ posted: true, row: peserta({ sudahBayar: true }) });
    const row = await ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true, catatan: "Lunas" }, db.deps);
    expect(row).toMatchObject({ sudahBayar: true, catatan: "Lunas" });
    expect(db.tx.jurnal.findFirst).not.toHaveBeenCalled();
  });

  it("not posted (or reversed): sudahBayar can change", async () => {
    const db = makeDb({ posted: false });
    const row = await ubahPembayaran(ADMIN, "1", "11", { sudahBayar: true }, db.deps);
    expect(row.sudahBayar).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// ubahPembayaranUntukViewer (HTTP route; rencana 2026-12-27 T3)
// ---------------------------------------------------------------------------
describe("ubahPembayaranUntukViewer", () => {
  const KEUANGAN = { id: 3, role: "keuangan", playerId: null };
  const PEMAIN_LENGKAP = {
    id: 501,
    nama: "Pemain Dummy",
    posisiDefault: "MID",
    skillPot: 2,
    noHp: "080000000501",
    email: "pemain501@contoh.test",
    tglBergabung: new Date("2026-01-01T00:00:00Z"),
    isActive: true,
  };
  function dbLengkap(over = {}) {
    const db = makeDb(over);
    const asli = db.prisma.eventParticipant.findUnique.getMockImplementation();
    db.prisma.eventParticipant.findUnique.mockImplementation(async (args) => {
      const r = await asli(args);
      return r && r.player ? { ...r, hadir: true, potUntukEvent: 4, player: { ...PEMAIN_LENGKAP } } : r;
    });
    return db;
  }

  it("keuangan: player without email / tglBergabung / isActive, payment kept, no internal columns", async () => {
    const db = dbLengkap();
    const r = await pembayaranService.ubahPembayaranUntukViewer(KEUANGAN, 1, 11, { sudahBayar: true }, db.deps);
    expect(r.player).toEqual({ id: 501, nama: "Pemain Dummy", posisiDefault: "MID", skillPot: 2, noHp: "080000000501" });
    expect(r).toMatchObject({ sudahBayar: true, bayarDitandaiOleh: 3 });
    expect(r).not.toHaveProperty("potUntukEvent");
    expect(r.hadir).toBeNull();
  });

  it("keuangan: hadir visible once attendance is confirmed (same as GET participants)", async () => {
    const db = dbLengkap({ ev: event({ kehadiranDikonfirmasiPada: EARLIER }) });
    const r = await pembayaranService.ubahPembayaranUntukViewer(KEUANGAN, 1, 11, { catatan: "Lunas" }, db.deps);
    expect(r.hadir).toBe(true);
  });

  it("admin: full row, same as ubahPembayaran", async () => {
    const db = dbLengkap();
    const r = await pembayaranService.ubahPembayaranUntukViewer(ADMIN, 1, 11, { sudahBayar: true }, db.deps);
    expect(r.player).toEqual(PEMAIN_LENGKAP);
    expect(r).toMatchObject({ potUntukEvent: 4, hadir: true });
  });

  it("errors are the same as ubahPembayaran (404 participant)", async () => {
    const db = makeDb({ row: null });
    await expectError(pembayaranService.ubahPembayaranUntukViewer(KEUANGAN, 1, 11, { sudahBayar: true }, db.deps), 404, MSG.PARTICIPANT_NOT_FOUND);
  });
});
