/**
 * Keuangan event dan jurnal (rencana docs/rencana/2026-12-21-keuangan-event-dan-jurnal.md, T1).
 *
 * - Pure: validation, HTM otomatis (HTM GK), totals, posting lines (balanced,
 *   right accounts), reversal lines, summary math, period / paging parsing.
 * - Service over a stateful fake Prisma (no database): rekap CRUD, posting,
 *   batal posting, locks (rekap after posting, event delete), P2002 -> 409,
 *   ringkasan, buku jurnal.
 * - HTTP over server.js with supertest ({ data } envelope, 201 / 204, member 403).
 * - Migration 20261226090000_keuangan_jurnal (content + order).
 * The fake is put in require.cache for services/database.js before any
 * service is loaded. All data is dummy.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import request from "supertest";

const require = createRequire(import.meta.url);
const jwt = require("jsonwebtoken");

// ---------------------------------------------------------------------------
// Stateful fake Prisma
// ---------------------------------------------------------------------------
const toMs = (v) => (v instanceof Date ? v.getTime() : v);
const clone = (v) => structuredClone(v);

function cocokNilai(nilai, syarat) {
  if (syarat !== null && typeof syarat === "object" && !(syarat instanceof Date) && !Array.isArray(syarat)) {
    if ("in" in syarat && !syarat.in.includes(nilai)) return false;
    if ("notIn" in syarat && syarat.notIn.includes(nilai)) return false;
    if ("not" in syarat && (syarat.not === null ? nilai === null || nilai === undefined : nilai === syarat.not)) {
      return false;
    }
    if ("gte" in syarat && !(toMs(nilai) >= toMs(syarat.gte))) return false;
    if ("lt" in syarat && !(toMs(nilai) < toMs(syarat.lt))) return false;
    return true;
  }
  if (syarat === null) return nilai === null || nilai === undefined;
  return toMs(nilai) === toMs(syarat);
}

function cocok(row, where = {}) {
  return Object.entries(where || {}).every(([k, v]) => cocokNilai(row[k], v));
}

function urutkan(rows, orderBy) {
  const daftar = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
  return [...rows].sort((a, b) => {
    for (const o of daftar) {
      const [k, arah] = Object.entries(o)[0];
      const x = toMs(a[k]);
      const y = toMs(b[k]);
      if (x < y) return arah === "desc" ? 1 : -1;
      if (x > y) return arah === "desc" ? -1 : 1;
    }
    return 0;
  });
}

function pilih(row, select) {
  if (!select) return clone(row);
  const out = {};
  for (const [k, on] of Object.entries(select)) if (on === true) out[k] = clone(row[k]);
  return out;
}

const AKUN_SEED = [
  { id: 1, kode: "1-100", nama: "Kas", tipe: "aset" },
  { id: 2, kode: "4-100", nama: "Pendapatan HTM", tipe: "pendapatan" },
  { id: 3, kode: "4-200", nama: "Pendapatan Donasi", tipe: "pendapatan" },
  { id: 4, kode: "5-100", nama: "Beban Sewa Lapang", tipe: "beban" },
  { id: 5, kode: "5-200", nama: "Beban Dokumentasi", tipe: "beban" },
  { id: 6, kode: "5-300", nama: "Beban Logistik", tipe: "beban" },
  { id: 7, kode: "5-900", nama: "Beban Lain-lain", tipe: "beban" },
];

const USERS = [
  { id: 1, username: "admin_dummy", role: "admin", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
  { id: 2, username: "member_dummy", role: "user", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
  { id: 3, username: "pengurus_dummy", role: "pengurus", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
  { id: 4, username: "eo_dummy", role: "eo", isActive: true, playerId: null, mustChangePassword: false, tokenVersion: 0, daftarMandiri: false, disetujuiPada: null },
];

const st = {
  db: null,
  log: [],
  inTx: false,
  txOptions: [],
};

function kosongkan() {
  st.db = {
    events: [],
    peserta: [],
    rekap: [],
    jurnal: [],
    baris: [],
    akun: clone(AKUN_SEED),
    users: clone(USERS),
    pointTransactions: [],
    seq: { rekap: 100, jurnal: 900, baris: 5000 },
  };
  st.log = [];
  st.txOptions = [];
}
kosongkan();

const rec = (op, args) => st.log.push({ op, args, inTx: st.inTx });

function p2002(target) {
  return Object.assign(new Error(`Unique constraint failed on the fields: (${target})`), { code: "P2002" });
}

function expandJurnal(j, include) {
  const out = clone(j);
  if (include && include.baris) {
    const rows = st.db.baris.filter((b) => b.jurnalId === j.id).sort((a, b) => a.id - b.id);
    out.baris = rows.map((b) => {
      const r = clone(b);
      if (include.baris.include && include.baris.include.akun) r.akun = clone(st.db.akun.find((a) => a.id === b.akunId));
      return r;
    });
  }
  if (include && include.event) {
    const e = st.db.events.find((x) => x.id === j.eventId);
    out.event = e ? pilih(e, include.event.select) : null;
  }
  return out;
}

const impl = {
  event: {
    findUnique: ({ where }) => clone(st.db.events.find((e) => e.id === where.id) || null),
    findMany: ({ where, select, orderBy }) =>
      urutkan(st.db.events.filter((e) => cocok(e, where)), orderBy).map((e) => pilih(e, select)),
    update: ({ where, data }) => {
      const e = st.db.events.find((x) => x.id === where.id);
      if (!e) throw Object.assign(new Error("nf"), { code: "P2025" });
      Object.assign(e, clone(data));
      return clone(e);
    },
    delete: ({ where }) => {
      const i = st.db.events.findIndex((e) => e.id === where.id);
      if (i < 0) throw Object.assign(new Error("nf"), { code: "P2025" });
      if (st.db.jurnal.some((j) => j.eventId === where.id)) throw Object.assign(new Error("fk"), { code: "P2003" });
      st.db.rekap = st.db.rekap.filter((r) => r.eventId !== where.id);
      return st.db.events.splice(i, 1)[0];
    },
  },
  eventParticipant: {
    findMany: ({ where, select }) => st.db.peserta.filter((p) => cocok(p, where)).map((p) => pilih(p, select)),
    count: ({ where }) => st.db.peserta.filter((p) => cocok(p, where)).length,
    findUnique: ({ where, include }) => {
      const p = st.db.peserta.find((x) => x.id === where.id);
      if (!p) return null;
      return include && include.player ? { ...clone(p), player: { id: p.playerId, nama: "Pemain Dummy" } } : clone(p);
    },
    update: ({ where, data, include }) => {
      const p = st.db.peserta.find((x) => x.id === where.id);
      if (!p) throw Object.assign(new Error("nf"), { code: "P2025" });
      Object.assign(p, clone(data));
      return include && include.player ? { ...clone(p), player: { id: p.playerId, nama: "Pemain Dummy" } } : clone(p);
    },
    delete: ({ where }) => {
      const i = st.db.peserta.findIndex((x) => x.id === where.id);
      if (i < 0) throw Object.assign(new Error("nf"), { code: "P2025" });
      return st.db.peserta.splice(i, 1)[0];
    },
  },
  rekapKeuanganEvent: {
    findMany: ({ where, orderBy }) => urutkan(st.db.rekap.filter((r) => cocok(r, where)), orderBy).map(clone),
    count: ({ where }) => st.db.rekap.filter((r) => cocok(r, where)).length,
    findUnique: ({ where }) => clone(st.db.rekap.find((r) => r.id === where.id) || null),
    create: ({ data }) => {
      const row = { id: ++st.db.seq.rekap, keterangan: null, dibuatOleh: null, ...clone(data) };
      row.diubahPada = row.dibuatPada;
      st.db.rekap.push(row);
      return clone(row);
    },
    update: ({ where, data }) => {
      const row = st.db.rekap.find((r) => r.id === where.id);
      if (!row) throw Object.assign(new Error("nf"), { code: "P2025" });
      Object.assign(row, clone(data));
      return clone(row);
    },
    delete: ({ where }) => {
      const i = st.db.rekap.findIndex((r) => r.id === where.id);
      if (i < 0) throw Object.assign(new Error("nf"), { code: "P2025" });
      return st.db.rekap.splice(i, 1)[0];
    },
  },
  jurnal: {
    findFirst: ({ where, include, select }) => {
      const j = urutkan(st.db.jurnal.filter((x) => cocok(x, where)), { id: "asc" })[0];
      if (!j) return null;
      return select ? pilih(j, select) : expandJurnal(j, include);
    },
    findMany: ({ where, include, select, orderBy, skip = 0, take }) => {
      const rows = urutkan(st.db.jurnal.filter((x) => cocok(x, where)), orderBy);
      const page = rows.slice(skip, take === undefined ? undefined : skip + take);
      return page.map((j) => (select ? pilih(j, select) : expandJurnal(j, include)));
    },
    count: ({ where }) => st.db.jurnal.filter((x) => cocok(x, where)).length,
    create: ({ data }) => {
      const { baris, ...kepala } = clone(data);
      // Unique columns, like the real indexes.
      if (
        kepala.kunciPostingAktif != null &&
        st.db.jurnal.some((j) => j.kunciPostingAktif === kepala.kunciPostingAktif)
      ) {
        throw p2002("kunci_posting_aktif");
      }
      if (
        kepala.membalikJurnalId != null &&
        st.db.jurnal.some((j) => j.membalikJurnalId === kepala.membalikJurnalId)
      ) {
        throw p2002("membalik_jurnal_id");
      }
      const row = {
        id: ++st.db.seq.jurnal,
        membalikJurnalId: null,
        kunciPostingAktif: null,
        dibatalkanPada: null,
        dibatalkanOleh: null,
        ...kepala,
      };
      st.db.jurnal.push(row);
      for (const b of (baris && baris.create) || []) {
        st.db.baris.push({ id: ++st.db.seq.baris, jurnalId: row.id, keterangan: null, ...b });
      }
      return clone(row);
    },
    update: ({ where, data }) => {
      const row = st.db.jurnal.find((j) => j.id === where.id);
      if (!row) throw Object.assign(new Error("nf"), { code: "P2025" });
      Object.assign(row, clone(data));
      return clone(row);
    },
  },
  jurnalBaris: {
    findMany: ({ where }) => {
      const lt = where && where.jurnal && where.jurnal.tanggal && where.jurnal.tanggal.lt;
      return st.db.baris
        .map((b) => ({ b, j: st.db.jurnal.find((x) => x.id === b.jurnalId) }))
        .filter(({ j }) => !lt || toMs(j.tanggal) < toMs(lt))
        .map(({ b, j }) => ({
          akunId: b.akunId,
          debit: b.debit,
          kredit: b.kredit,
          jurnal: { eventId: j.eventId, tanggal: clone(j.tanggal) },
        }));
    },
  },
  akunKeuangan: {
    findMany: ({ orderBy } = {}) => urutkan(st.db.akun, orderBy).map(clone),
  },
  user: {
    findUnique: ({ where, select }) => {
      const u = st.db.users.find((x) => x.id === where.id);
      return u ? pilih(u, select) : null;
    },
    findMany: ({ where, select }) =>
      st.db.users.filter((u) => cocok(u, where)).map((u) => pilih(u, select)),
  },
  pointTransaction: {
    count: ({ where }) => st.db.pointTransactions.filter((p) => cocok(p, where)).length,
  },
};

const defaultFor = (method) => {
  if (method === "findMany" || method === "groupBy") return [];
  if (method === "count") return 0;
  if (method === "findUnique" || method === "findFirst") return null;
  return {};
};

const models = {};
function model(name) {
  if (!models[name]) {
    models[name] = new Proxy(
      {},
      {
        get(target, method) {
          if (typeof method !== "string") return undefined;
          if (!target[method]) {
            target[method] = vi.fn(async (args = {}) => {
              rec(`${name}.${method}`, args);
              const fn = impl[name] && impl[name][method];
              return fn ? fn(args) : defaultFor(method);
            });
          }
          return target[method];
        },
      },
    );
  }
  return models[name];
}

const fakePrisma = new Proxy(
  {},
  {
    get(_t, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop === "$transaction") {
        return async (fn, opts) => {
          st.txOptions.push(opts);
          const snapshot = clone(st.db);
          st.inTx = true;
          try {
            return await fn(fakePrisma);
          } catch (err) {
            st.db = snapshot;
            throw err;
          } finally {
            st.inTx = false;
          }
        };
      }
      if (prop === "$queryRaw") {
        return async (strings, ...values) => {
          rec("lock", { sql: strings.join("?"), values });
          return [];
        };
      }
      if (prop === "$executeRaw") return async () => 0;
      if (prop.startsWith("$")) return async () => undefined;
      return model(prop);
    },
  },
);

const dbPath = require.resolve("../services/database.js");
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePrisma, children: [], paths: [] };

const keuangan = require("../services/keuanganService.js");
// Viewer with every capability (admin): the unfiltered report.
const VIEWER_KEUANGAN_ADMIN = Object.freeze({ id: 1, role: "admin" });
const eventService = require("../services/eventService.js");
const { MSG } = keuangan;

// ---------------------------------------------------------------------------
// Dummy data helpers
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-21T05:00:00Z");
const ADMIN = { id: 1, role: "admin" };
const deps = { prisma: fakePrisma, now: NOW };

function tambahEvent(over = {}) {
  const e = {
    id: 1,
    judul: "Fun Football Dummy",
    tglEvent: new Date("2026-12-13T23:00:00Z"), // 14 Dec 06:00 WIB
    status: "completed",
    jenis: "football",
    htm: 50000,
    htmGk: 0,
    formasi: "2-2-1",
    jumlahTim: 2,
    jumlahGk: 1,
    jumlahDef: 2,
    jumlahMid: 2,
    jumlahFw: 1,
    kuota: null,
    batasDaftar: null,
    kehadiranDikonfirmasiPada: null,
    ...over,
  };
  st.db.events.push(e);
  return e;
}

let pesertaSeq = 1;
function tambahPeserta(eventId, posisi, sudahBayar) {
  const p = { id: pesertaSeq++, eventId, playerId: 500 + pesertaSeq, posisiUntukEvent: posisi, sudahBayar };
  st.db.peserta.push(p);
  return p;
}

function tambahRekap(eventId, kategori, jumlah, keterangan = null) {
  const row = {
    id: ++st.db.seq.rekap,
    eventId,
    kategori,
    jumlah,
    keterangan,
    dibuatOleh: 1,
    dibuatPada: new Date(NOW.getTime() + st.db.seq.rekap),
    diubahPada: NOW,
  };
  st.db.rekap.push(row);
  return row;
}

/** Event 1: 3 paid MID (3 x 50.000) + 1 paid GK (htmGk 0) + 1 unpaid; donasi 100.000; sewa 120.000. */
function siapkanEventLengkap(over = {}) {
  const e = tambahEvent(over);
  tambahPeserta(e.id, "MID", true);
  tambahPeserta(e.id, "DEF", true);
  tambahPeserta(e.id, "FW", true);
  tambahPeserta(e.id, "GK", true);
  tambahPeserta(e.id, "MID", false);
  tambahRekap(e.id, "donasi", 100000, "Donasi Pemain A");
  tambahRekap(e.id, "sewa_lapang", 120000, "Sewa Lapangan X 2 jam");
  return e;
}

const akunKode = (id) => AKUN_SEED.find((a) => a.id === id).kode;
const writes = () =>
  st.log.filter((e) => /\.(create|update|delete|deleteMany|updateMany|upsert)$/.test(e.op)).map((e) => e.op);

async function expectError(promise, status, message) {
  await expect(promise).rejects.toMatchObject({ name: "ServiceError", status, ...(message ? { message } : {}) });
}

beforeEach(() => {
  kosongkan();
  pesertaSeq = 1;
  for (const m of Object.values(models)) for (const fn of Object.values(m)) if (fn && fn.mockClear) fn.mockClear();
});

// ---------------------------------------------------------------------------
// Validation (pure)
// ---------------------------------------------------------------------------
describe("validation", () => {
  it("kategori: only the six codes", () => {
    for (const k of ["htm", "donasi", "sewa_lapang", "dokumentasi", "logistik", "lain_lain"]) {
      expect(keuangan.validasiKategori(k)).toBe(k);
    }
    for (const k of ["HTM", "kas", "", null, undefined, 1, ["htm"], "lain-lain"]) {
      expect(() => keuangan.validasiKategori(k)).toThrow(MSG.KATEGORI_INVALID);
    }
  });

  it("jumlah: strict integer 1..1.000.000.000", () => {
    expect(keuangan.validasiJumlah(1)).toBe(1);
    expect(keuangan.validasiJumlah(1000000000)).toBe(1000000000);
    for (const v of [0, -1, 1000000001, 1.5, "1000", NaN, Infinity, null, true, [5]]) {
      expect(() => keuangan.validasiJumlah(v)).toThrow(MSG.JUMLAH_INVALID);
    }
  });

  it("keterangan: trimmed, blank -> null, one line, max 200 code points", () => {
    expect(keuangan.validasiKeterangan("  Donasi Pemain A ")).toBe("Donasi Pemain A");
    expect(keuangan.validasiKeterangan("")).toBeNull();
    expect(keuangan.validasiKeterangan("  \u200b ")).toBeNull();
    expect(keuangan.validasiKeterangan(null)).toBeNull();
    expect(keuangan.validasiKeterangan("a".repeat(200))).toHaveLength(200);
    expect(Array.from(keuangan.validasiKeterangan("\u{1F600}".repeat(200)))).toHaveLength(200);
    for (const v of [
      "a".repeat(201),
      "baris 1\nbaris 2",
      "tab\tdi tengah",
      "nul\u0000",
      "bidi \u202e",
      "lone \ud800",
      5,
      {},
    ]) {
      expect(() => keuangan.validasiKeterangan(v)).toThrow(MSG.KETERANGAN_INVALID);
    }
  });

  it("POST body: kategori + jumlah required, keterangan optional, other keys ignored", () => {
    expect(
      keuangan.validasiBarisBaru({ kategori: "donasi", jumlah: 5000, eventId: 9, dibuatOleh: 7, id: 3 }),
    ).toEqual({ kategori: "donasi", jumlah: 5000, keterangan: null });
    expect(() => keuangan.validasiBarisBaru(null)).toThrow(MSG.BODY_INVALID);
    expect(() => keuangan.validasiBarisBaru([])).toThrow(MSG.BODY_INVALID);
    expect(() => keuangan.validasiBarisBaru({ jumlah: 5 })).toThrow(MSG.KATEGORI_INVALID);
    expect(() => keuangan.validasiBarisBaru({ kategori: "donasi" })).toThrow(MSG.JUMLAH_INVALID);
  });

  it("PUT body: partial, at least one field", () => {
    expect(keuangan.validasiUbahBaris({ jumlah: 7 })).toEqual({ jumlah: 7 });
    expect(keuangan.validasiUbahBaris({ keterangan: "" })).toEqual({ keterangan: null });
    expect(() => keuangan.validasiUbahBaris({})).toThrow(MSG.BODY_EMPTY);
    expect(() => keuangan.validasiUbahBaris({ eventId: 2 })).toThrow(MSG.BODY_EMPTY);
  });

  it("period: WIB calendar days, inclusive; invalid -> 400", () => {
    const p = keuangan.parsePeriode({ dari: "2026-12-01", sampai: "2026-12-31" });
    expect(p.dari).toBe("2026-12-01");
    expect(p.mulai.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(p.akhir.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(keuangan.parsePeriode({})).toEqual({ dari: null, sampai: null, mulai: null, akhir: null });
    expect(keuangan.parsePeriode({ dari: " ", sampai: "" }).mulai).toBeNull();
    for (const q of [
      { dari: "2026-02-30" },
      { sampai: "2026-13-01" },
      { dari: "01-12-2026" },
      { dari: "1899-12-31" },
      { dari: ["2026-12-01"] },
      { dari: "2026-12-01T00:00" },
    ]) {
      expect(() => keuangan.parsePeriode(q)).toThrow(MSG.TANGGAL_INVALID);
    }
    expect(() => keuangan.parsePeriode({ dari: "2026-12-02", sampai: "2026-12-01" })).toThrow(MSG.RENTANG_INVALID);
  });

  it("paging: defaults 1 / 20, pageSize max 100", () => {
    expect(keuangan.parsePaging({})).toEqual({ page: 1, pageSize: 20 });
    expect(keuangan.parsePaging({ page: "3", pageSize: "100" })).toEqual({ page: 3, pageSize: 100 });
    for (const q of [{ page: "0" }, { page: "-1" }, { page: "1.5" }, { page: "abc" }, { page: ["1"] }]) {
      expect(() => keuangan.parsePaging(q)).toThrow(MSG.PAGE_INVALID);
    }
    for (const q of [{ pageSize: "0" }, { pageSize: "101" }, { pageSize: "x" }]) {
      expect(() => keuangan.parsePaging(q)).toThrow(MSG.PAGE_SIZE_INVALID);
    }
  });
});

// ---------------------------------------------------------------------------
// HTM otomatis, totals, posting lines (pure)
// ---------------------------------------------------------------------------
describe("HTM otomatis and totals", () => {
  const ev = (over = {}) => ({ id: 1, jenis: "football", htm: 50000, htmGk: null, ...over });
  const p = (posisiUntukEvent, sudahBayar = true) => ({ posisiUntukEvent, sudahBayar });

  it("sums htmUntukPeserta over paid participants only", () => {
    expect(keuangan.hitungHtmOtomatis(ev(), [p("MID"), p("DEF"), p("FW", false)])).toEqual({
      jumlahPeserta: 2,
      total: 100000,
    });
  });

  it("HTM GK applies to goalkeepers of football events (0 = free, null = htm)", () => {
    expect(keuangan.hitungHtmOtomatis(ev({ htmGk: 20000 }), [p("GK"), p("MID")])).toEqual({ jumlahPeserta: 2, total: 70000 });
    expect(keuangan.hitungHtmOtomatis(ev({ htmGk: 0 }), [p("GK"), p("MID")])).toEqual({ jumlahPeserta: 2, total: 50000 });
    expect(keuangan.hitungHtmOtomatis(ev({ htmGk: null }), [p("GK")])).toEqual({ jumlahPeserta: 1, total: 50000 });
    // Non-football: htmGk never applies.
    expect(keuangan.hitungHtmOtomatis(ev({ jenis: "non_football", htmGk: 0 }), [p(null), p("GK")]).total).toBe(100000);
  });

  it("price not set (htm null) counts as 0, participant still counted", () => {
    expect(keuangan.hitungHtmOtomatis(ev({ htm: null }), [p("MID"), p("DEF")])).toEqual({ jumlahPeserta: 2, total: 0 });
    expect(keuangan.hitungHtmOtomatis(ev(), [])).toEqual({ jumlahPeserta: 0, total: 0 });
    // Truthy but not true is not paid.
    expect(keuangan.hitungHtmOtomatis(ev(), [{ posisiUntukEvent: "MID", sudahBayar: 1 }]).jumlahPeserta).toBe(0);
  });

  it("hitungTotal: perKategori.htm includes HTM otomatis; income, expense, selisih", () => {
    const total = keuangan.hitungTotal({ jumlahPeserta: 12, total: 600000 }, [
      { kategori: "donasi", jumlah: 100000 },
      { kategori: "htm", jumlah: 50000 },
      { kategori: "sewa_lapang", jumlah: 500000 },
      { kategori: "logistik", jumlah: 75000 },
      { kategori: "logistik", jumlah: 25000 },
    ]);
    expect(total).toEqual({
      pemasukan: 750000,
      pengeluaran: 600000,
      selisih: 150000,
      perKategori: { htm: 650000, donasi: 100000, sewa_lapang: 500000, dokumentasi: 0, logistik: 100000, lain_lain: 0 },
    });
    expect(keuangan.hitungTotal({ total: 0 }, [{ kategori: "lain_lain", jumlah: 10 }]).selisih).toBe(-10);
  });

  it("alasanTidakBisaPosting: posted, not completed, empty, else null", () => {
    const t = (pemasukan, pengeluaran) => ({ pemasukan, pengeluaran });
    expect(keuangan.alasanTidakBisaPosting({ status: "completed" }, t(1, 0), true)).toBe("Sudah diposting.");
    expect(keuangan.alasanTidakBisaPosting({ status: "closed" }, t(1, 0), false)).toBe(
      "Event belum selesai (status completed).",
    );
    expect(keuangan.alasanTidakBisaPosting({ status: "completed" }, t(0, 0), false)).toBe(
      "Belum ada pemasukan atau pengeluaran.",
    );
    expect(keuangan.alasanTidakBisaPosting({ status: "completed" }, t(0, 5), false)).toBeNull();
  });
});

describe("posting lines (pure)", () => {
  const akunByKode = Object.fromEntries(AKUN_SEED.map((a) => [a.kode, a]));
  const sum = (rows, k) => rows.reduce((s, r) => s + r[k], 0);

  it("one line per category, Kas debit = income, Kas credit = expense; balanced", () => {
    const total = keuangan.hitungTotal({ total: 600000 }, [
      { kategori: "donasi", jumlah: 100000 },
      { kategori: "sewa_lapang", jumlah: 500000 },
      { kategori: "dokumentasi", jumlah: 50000 },
    ]);
    const rows = keuangan.susunBarisPosting(total, akunByKode);
    expect(rows.map((r) => [akunKode(r.akunId), r.debit, r.kredit])).toEqual([
      ["4-100", 0, 600000],
      ["4-200", 0, 100000],
      ["5-100", 500000, 0],
      ["5-200", 50000, 0],
      ["1-100", 700000, 0],
      ["1-100", 0, 550000],
    ]);
    expect(sum(rows, "debit")).toBe(sum(rows, "kredit"));
    expect(rows.every((r) => (r.debit > 0) !== (r.kredit > 0))).toBe(true);
  });

  it("expense only -> no Kas debit line; income only -> no Kas credit line", () => {
    const keluar = keuangan.susunBarisPosting(keuangan.hitungTotal({ total: 0 }, [{ kategori: "lain_lain", jumlah: 9 }]), akunByKode);
    expect(keluar.map((r) => [akunKode(r.akunId), r.debit, r.kredit])).toEqual([
      ["5-900", 9, 0],
      ["1-100", 0, 9],
    ]);
    const masuk = keuangan.susunBarisPosting(keuangan.hitungTotal({ total: 30000 }, []), akunByKode);
    expect(masuk.map((r) => [akunKode(r.akunId), r.debit, r.kredit])).toEqual([
      ["4-100", 0, 30000],
      ["1-100", 30000, 0],
    ]);
  });

  it("a line above INT4 -> 409, missing account -> error", () => {
    const besar = keuangan.hitungTotal({ total: 0 }, [
      { kategori: "donasi", jumlah: 1000000000 },
      { kategori: "donasi", jumlah: 1000000000 },
      { kategori: "donasi", jumlah: 1000000000 },
    ]);
    expect(() => keuangan.susunBarisPosting(besar, akunByKode)).toThrow(MSG.MELEBIHI_BATAS);
    const { "1-100": _kas, ...tanpaKas } = akunByKode;
    expect(() => keuangan.susunBarisPosting(keuangan.hitungTotal({ total: 5 }, []), tanpaKas)).toThrow(/1-100/);
  });

  it("assertSeimbang rejects unbalanced or invalid lines", () => {
    expect(() => keuangan.assertSeimbang([{ debit: 5, kredit: 0 }, { debit: 0, kredit: 4 }])).toThrow(/tidak seimbang/);
    expect(() => keuangan.assertSeimbang([{ debit: 5, kredit: 5 }, { debit: 0, kredit: 0 }])).toThrow(/tepat satu/);
    expect(() => keuangan.assertSeimbang([{ debit: -5, kredit: 0 }, { debit: 0, kredit: -5 }])).toThrow();
    expect(() => keuangan.assertSeimbang([{ debit: 5, kredit: 0 }])).toThrow();
    expect(keuangan.assertSeimbang([{ debit: 5, kredit: 0 }, { debit: 0, kredit: 5 }])).toEqual({ totalDebit: 5, totalKredit: 5 });
  });

  it("reversal swaps debit and kredit on the same accounts", () => {
    const asli = [
      { akunId: 2, debit: 0, kredit: 600000, keterangan: "HTM" },
      { akunId: 1, debit: 600000, kredit: 0, keterangan: "Total pemasukan" },
    ];
    expect(keuangan.susunBarisPembalikan(asli)).toEqual([
      { akunId: 2, debit: 600000, kredit: 0, keterangan: "HTM" },
      { akunId: 1, debit: 0, kredit: 600000, keterangan: "Total pemasukan" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Rekap CRUD (service + fake)
// ---------------------------------------------------------------------------
describe("rekap rows", () => {
  it("tambahBaris: lock first, in a transaction, returns the contract row", async () => {
    tambahEvent({ status: "open" });
    const row = await keuangan.tambahBaris(ADMIN, "1", { kategori: "donasi", jumlah: 100000, keterangan: " Donasi Pemain A " }, deps);
    expect(row).toEqual({ id: 101, kategori: "donasi", jumlah: 100000, keterangan: "Donasi Pemain A", dibuatPada: NOW });
    expect(st.log[0].op).toBe("lock");
    expect(st.log[0].args.values).toEqual([1]);
    expect(st.txOptions).toEqual([{ maxWait: 5000, timeout: 10000 }]);
    expect(st.db.rekap[0]).toMatchObject({ eventId: 1, dibuatOleh: 1 });
    expect(st.log.find((e) => e.op === "rekapKeuanganEvent.create").inTx).toBe(true);
  });

  it("validation before any DB access; bad ids -> 404", async () => {
    tambahEvent();
    await expectError(keuangan.tambahBaris(ADMIN, "1", { kategori: "kas", jumlah: 1 }, deps), 400, MSG.KATEGORI_INVALID);
    await expectError(keuangan.tambahBaris(ADMIN, "abc", { kategori: "donasi", jumlah: 1 }, deps), 404, "Event not found");
    await expectError(keuangan.tambahBaris(ADMIN, "2147483648", { kategori: "donasi", jumlah: 1 }, deps), 404);
    await expectError(keuangan.tambahBaris(ADMIN, "99", { kategori: "donasi", jumlah: 1 }, deps), 404, "Event not found");
    await expectError(keuangan.ubahBaris(ADMIN, "1", "1x", { jumlah: 1 }, deps), 404, MSG.BARIS_NOT_FOUND);
    await expectError(keuangan.hapusBaris(ADMIN, "1", "0", deps), 404, MSG.BARIS_NOT_FOUND);
    expect(writes()).toEqual([]);
  });

  it("max 100 rows per event -> 409", async () => {
    tambahEvent();
    for (let i = 0; i < 100; i++) tambahRekap(1, "logistik", 1000);
    await expectError(keuangan.tambahBaris(ADMIN, 1, { kategori: "logistik", jumlah: 1 }, deps), 409, MSG.TERLALU_BANYAK_BARIS);
    expect(st.db.rekap).toHaveLength(100);
  });

  it("ubahBaris / hapusBaris: row of another event -> 404, nothing written", async () => {
    tambahEvent();
    tambahEvent({ id: 2 });
    const lain = tambahRekap(2, "donasi", 5000);
    await expectError(keuangan.ubahBaris(ADMIN, 1, lain.id, { jumlah: 1 }, deps), 404, MSG.BARIS_NOT_FOUND);
    await expectError(keuangan.hapusBaris(ADMIN, 1, lain.id, deps), 404, MSG.BARIS_NOT_FOUND);
    expect(writes()).toEqual([]);
  });

  it("ubahBaris updates only the sent fields; hapusBaris deletes", async () => {
    tambahEvent();
    const r = tambahRekap(1, "donasi", 5000, "Lama");
    const out = await keuangan.ubahBaris(ADMIN, 1, r.id, { jumlah: 7000, eventId: 2 }, deps);
    expect(out).toMatchObject({ id: r.id, kategori: "donasi", jumlah: 7000, keterangan: "Lama" });
    expect(st.db.rekap[0].eventId).toBe(1);
    await keuangan.hapusBaris(ADMIN, 1, r.id, deps);
    expect(st.db.rekap).toHaveLength(0);
  });

  it("after posting: add / update / delete -> 409; after batal posting allowed again", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    const id = st.db.rekap[0].id;
    await expectError(keuangan.tambahBaris(ADMIN, 1, { kategori: "donasi", jumlah: 1 }, deps), 409, "Rekap sudah diposting; batalkan posting dulu.");
    await expectError(keuangan.ubahBaris(ADMIN, 1, id, { jumlah: 1 }, deps), 409, MSG.SUDAH_DIPOSTING_REKAP);
    await expectError(keuangan.hapusBaris(ADMIN, 1, id, deps), 409, MSG.SUDAH_DIPOSTING_REKAP);
    expect(st.db.rekap).toHaveLength(2);

    await keuangan.batalPosting(ADMIN, 1, deps);
    await keuangan.ubahBaris(ADMIN, 1, id, { jumlah: 150000 }, deps);
    await keuangan.tambahBaris(ADMIN, 1, { kategori: "dokumentasi", jumlah: 40000 }, deps);
    expect(st.db.rekap).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// GET keuangan, posting, batal posting
// ---------------------------------------------------------------------------
describe("ambilKeuangan", () => {
  it("contract shape before posting", async () => {
    siapkanEventLengkap();
    const k = await keuangan.ambilKeuangan(VIEWER_KEUANGAN_ADMIN, "1", deps);
    expect(Object.keys(k).sort()).toEqual(
      ["alasanTidakBisaPosting", "baris", "bisaPosting", "event", "htmOtomatis", "jurnal", "kategori", "posting", "total"].sort(),
    );
    expect(k.event).toEqual({
      id: 1,
      judul: "Fun Football Dummy",
      tglEvent: new Date("2026-12-13T23:00:00Z"),
      status: "completed",
      jenis: "football",
      htm: 50000,
      htmGk: 0,
    });
    expect(k.kategori).toEqual([
      { kode: "htm", label: "HTM", tipe: "pemasukan" },
      { kode: "donasi", label: "Donasi", tipe: "pemasukan" },
      { kode: "sewa_lapang", label: "Sewa Lapang", tipe: "pengeluaran" },
      { kode: "dokumentasi", label: "Dokumentasi", tipe: "pengeluaran" },
      { kode: "logistik", label: "Logistik", tipe: "pengeluaran" },
      { kode: "lain_lain", label: "Lain-lain", tipe: "pengeluaran" },
    ]);
    // 3 x 50.000 + GK free (htmGk 0); unpaid not counted.
    expect(k.htmOtomatis).toEqual({ jumlahPeserta: 4, total: 150000 });
    expect(k.baris.map((b) => Object.keys(b).sort())).toEqual([
      ["dibuatPada", "id", "jumlah", "kategori", "keterangan"],
      ["dibuatPada", "id", "jumlah", "kategori", "keterangan"],
    ]);
    expect(k.total).toEqual({
      pemasukan: 250000,
      pengeluaran: 120000,
      selisih: 130000,
      perKategori: { htm: 150000, donasi: 100000, sewa_lapang: 120000, dokumentasi: 0, logistik: 0, lain_lain: 0 },
    });
    expect(k).toMatchObject({ posting: null, bisaPosting: true, alasanTidakBisaPosting: null, jurnal: [] });
  });

  it("not completed -> bisaPosting false with the reason; unknown event -> 404", async () => {
    siapkanEventLengkap({ status: "closed" });
    const k = await keuangan.ambilKeuangan(VIEWER_KEUANGAN_ADMIN, 1, deps);
    expect(k.bisaPosting).toBe(false);
    expect(k.alasanTidakBisaPosting).toBe("Event belum selesai (status completed).");
    await expectError(keuangan.ambilKeuangan(VIEWER_KEUANGAN_ADMIN, 2, deps), 404, "Event not found");
  });
});

describe("posting", () => {
  it("writes one balanced journal with the right accounts, in one transaction after lockEvent", async () => {
    siapkanEventLengkap();
    const k = await keuangan.posting(ADMIN, "1", deps);

    expect(st.db.jurnal).toHaveLength(1);
    const j = st.db.jurnal[0];
    expect(j).toMatchObject({
      eventId: 1,
      jenis: "posting",
      tanggal: new Date("2026-12-13T23:00:00Z"),
      kunciPostingAktif: 1,
      membalikJurnalId: null,
      dibatalkanPada: null,
      dibuatOleh: 1,
      dibuatPada: NOW,
      keterangan: "Posting rekap keuangan: Fun Football Dummy",
    });
    const rows = st.db.baris.filter((b) => b.jurnalId === j.id);
    expect(rows.map((r) => [akunKode(r.akunId), r.debit, r.kredit, r.keterangan])).toEqual([
      ["4-100", 0, 150000, "HTM"],
      ["4-200", 0, 100000, "Donasi"],
      ["5-100", 120000, 0, "Sewa Lapang"],
      ["1-100", 250000, 0, "Total pemasukan"],
      ["1-100", 0, 120000, "Total pengeluaran"],
    ]);
    const d = rows.reduce((s, r) => s + r.debit, 0);
    const c = rows.reduce((s, r) => s + r.kredit, 0);
    expect(d).toBe(c);

    const ops = st.log.map((e) => e.op);
    expect(ops[0]).toBe("lock");
    expect(st.log.find((e) => e.op === "jurnal.create").inTx).toBe(true);

    expect(k.posting).toEqual({ jurnalId: j.id, dipostingPada: NOW, dipostingOleh: { id: 1, username: "admin_dummy" } });
    expect(k.bisaPosting).toBe(false);
    expect(k.alasanTidakBisaPosting).toBe("Sudah diposting.");
    expect(k.jurnal).toHaveLength(1);
    expect(k.jurnal[0]).toMatchObject({
      id: j.id,
      jenis: "posting",
      membalikJurnalId: null,
      dibuatOleh: { id: 1, username: "admin_dummy" },
      totalDebit: 370000,
      totalKredit: 370000,
    });
    expect(k.jurnal[0].baris[0]).toEqual({
      akun: { kode: "4-100", nama: "Pendapatan HTM", tipe: "pendapatan" },
      debit: 0,
      kredit: 150000,
      keterangan: "HTM",
    });
  });

  it("refused when not completed (409), nothing written", async () => {
    for (const status of ["draft", "open", "closed"]) {
      kosongkan();
      siapkanEventLengkap({ status });
      await expectError(keuangan.posting(ADMIN, 1, deps), 409, "Event belum selesai (status completed).");
      expect(st.db.jurnal).toHaveLength(0);
    }
  });

  it("refused when already posted (409), one journal stays", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    await expectError(keuangan.posting(ADMIN, 1, deps), 409, "Sudah diposting.");
    expect(st.db.jurnal).toHaveLength(1);
  });

  it("refused when empty (409): no rows and no paid HTM", async () => {
    tambahEvent();
    tambahPeserta(1, "MID", false);
    tambahPeserta(1, "GK", true); // GK free (htmGk 0) -> 0
    await expectError(keuangan.posting(ADMIN, 1, deps), 409, "Belum ada pemasukan atau pengeluaran.");
    expect(st.db.jurnal).toHaveLength(0);
  });

  it("unknown event -> 404", async () => {
    await expectError(keuangan.posting(ADMIN, 5, deps), 404, "Event not found");
    await expectError(keuangan.posting(ADMIN, "x", deps), 404, "Event not found");
  });

  it("concurrency: a stale read meets the unique key (P2002) -> 409, still one active posting", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    // Second request read "no posting" (stale) and tries to insert.
    models.jurnal.findFirst.mockImplementationOnce(async () => null);
    await expectError(keuangan.posting(ADMIN, 1, deps), 409, "Sudah diposting.");
    expect(st.db.jurnal.filter((j) => j.jenis === "posting" && !j.dibatalkanPada)).toHaveLength(1);
    expect(st.db.baris.filter((b) => b.jurnalId !== st.db.jurnal[0].id)).toHaveLength(0);
  });

  it("other DB errors are passed through (not turned into 409)", async () => {
    siapkanEventLengkap();
    models.jurnal.create.mockImplementationOnce(async () => {
      throw Object.assign(new Error("timeout"), { code: "P2028" });
    });
    await expect(keuangan.posting(ADMIN, 1, deps)).rejects.toMatchObject({ code: "P2028" });
  });

  it("extra manual HTM rows are added to the HTM line", async () => {
    siapkanEventLengkap();
    tambahRekap(1, "htm", 25000, "Tamu non-member");
    await keuangan.posting(ADMIN, 1, deps);
    const htm = st.db.baris.find((b) => b.akunId === 2);
    expect(htm.kredit).toBe(175000);
  });
});

describe("batal posting", () => {
  it("writes a pembalikan with swapped lines pointing to the posting; posting marked reversed", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    const asli = st.db.jurnal[0];
    const later = new Date("2026-12-22T01:00:00Z");
    const k = await keuangan.batalPosting({ id: 1 }, "1", { prisma: fakePrisma, now: later });

    expect(st.db.jurnal).toHaveLength(2);
    const [posted, balik] = st.db.jurnal;
    expect(posted).toMatchObject({ id: asli.id, dibatalkanPada: later, dibatalkanOleh: 1, kunciPostingAktif: null });
    expect(balik).toMatchObject({
      jenis: "pembalikan",
      membalikJurnalId: asli.id,
      eventId: 1,
      tanggal: asli.tanggal,
      kunciPostingAktif: null,
      dibuatPada: later,
      keterangan: `Pembatalan posting jurnal #${asli.id}: Fun Football Dummy`,
    });
    const asliRows = st.db.baris.filter((b) => b.jurnalId === asli.id);
    const balikRows = st.db.baris.filter((b) => b.jurnalId === balik.id);
    expect(balikRows.map((b) => [b.akunId, b.debit, b.kredit])).toEqual(asliRows.map((b) => [b.akunId, b.kredit, b.debit]));
    expect(st.log.find((e) => e.op === "lock")).toBeDefined();
    expect(st.log.filter((e) => e.op === "jurnal.create" || e.op === "jurnal.update").every((e) => e.inTx)).toBe(true);

    expect(k.posting).toBeNull();
    expect(k.bisaPosting).toBe(true);
    // Newest first, reversal included.
    expect(k.jurnal.map((j) => [j.jenis, j.membalikJurnalId])).toEqual([
      ["pembalikan", asli.id],
      ["posting", null],
    ]);
    expect(k.jurnal[1].dibatalkanPada).toEqual(later);
  });

  it("no active posting -> 409 (never posted, or already reversed)", async () => {
    siapkanEventLengkap();
    await expectError(keuangan.batalPosting(ADMIN, 1, deps), 409, MSG.TIDAK_ADA_POSTING);
    await keuangan.posting(ADMIN, 1, deps);
    await keuangan.batalPosting(ADMIN, 1, deps);
    await expectError(keuangan.batalPosting(ADMIN, 1, deps), 409, MSG.TIDAK_ADA_POSTING);
    expect(st.db.jurnal).toHaveLength(2);
  });

  it("post -> reverse -> post again: history kept, one active posting", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    await keuangan.batalPosting(ADMIN, 1, deps);
    st.db.rekap[1].jumlah = 100000; // sewa corrected
    const k = await keuangan.posting(ADMIN, 1, deps);
    expect(st.db.jurnal.map((j) => j.jenis)).toEqual(["posting", "pembalikan", "posting"]);
    expect(st.db.jurnal.filter((j) => j.kunciPostingAktif === 1)).toHaveLength(1);
    expect(k.posting.jurnalId).toBe(st.db.jurnal[2].id);
  });

  it("a failure while writing the reversal rolls back the reversed mark", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    models.jurnal.create.mockImplementationOnce(async () => {
      throw p2002("membalik_jurnal_id");
    });
    await expectError(keuangan.batalPosting(ADMIN, 1, deps), 409, MSG.TIDAK_ADA_POSTING);
    expect(st.db.jurnal).toHaveLength(1);
    expect(st.db.jurnal[0]).toMatchObject({ dibatalkanPada: null, kunciPostingAktif: 1 });
  });
});

// ---------------------------------------------------------------------------
// Event delete lock
// ---------------------------------------------------------------------------
describe("event delete lock", () => {
  it("event with a journal -> 409; nothing deleted", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    await expectError(eventService.deleteEvent("1"), 409, MSG.HAPUS_EVENT_ADA_JURNAL);
    expect(st.db.events).toHaveLength(1);
  });

  it("still 409 after batal posting (journals are history)", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    await keuangan.batalPosting(ADMIN, 1, deps);
    await expectError(eventService.deleteEvent("1"), 409, MSG.HAPUS_EVENT_ADA_JURNAL);
  });

  // Keputusan T7 (rencana 2026-12-27): rekap rows and paid marks are no longer
  // cascaded away with the event; delete is refused for every role.
  it("event with rekap rows (no journal, no paid participant) -> 409; nothing deleted", async () => {
    tambahEvent();
    tambahPeserta(1, "MID", false);
    tambahRekap(1, "donasi", 100000, "Donasi Pemain A");
    await expectError(eventService.deleteEvent("1"), 409, MSG.HAPUS_EVENT_ADA_REKAP);
    expect(st.db.events).toHaveLength(1);
    expect(st.db.rekap).toHaveLength(1);
    expect(writes()).toEqual([]);
  });

  it("event with a participant marked paid (no rekap, no journal) -> 409; nothing deleted", async () => {
    tambahEvent();
    tambahPeserta(1, "MID", true);
    tambahPeserta(1, "DEF", false);
    await expectError(eventService.deleteEvent("1"), 409, MSG.HAPUS_EVENT_ADA_BAYAR);
    expect(st.db.events).toHaveLength(1);
    expect(st.db.peserta).toHaveLength(2);
    expect(writes()).toEqual([]);
  });

  it("checks run inside the transaction after lockEvent", async () => {
    tambahEvent();
    tambahPeserta(1, "MID", true);
    await expectError(eventService.deleteEvent("1"), 409, MSG.HAPUS_EVENT_ADA_BAYAR);
    const bayar = st.log.find((e) => e.op === "eventParticipant.count");
    expect(bayar.args).toEqual({ where: { eventId: 1, sudahBayar: true } });
    expect(bayar.inTx).toBe(true);
    const jurnal = st.log.find((e) => e.op === "jurnal.count");
    expect(jurnal.args).toEqual({ where: { eventId: 1 } });
    expect(jurnal.inTx).toBe(true);
  });

  it("event without journal, paid participant or rekap row can still be deleted", async () => {
    tambahEvent();
    tambahPeserta(1, "MID", false);
    await eventService.deleteEvent("1");
    expect(st.db.events).toHaveLength(0);
    const rekap = st.log.find((e) => e.op === "rekapKeuanganEvent.count");
    expect(rekap.args).toEqual({ where: { eventId: 1 } });
    expect(rekap.inTx).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Ringkasan
// ---------------------------------------------------------------------------
describe("ringkasan (pure)", () => {
  const akun = AKUN_SEED;
  const b = (akunId, debit, kredit, eventId, tanggal) => ({ akunId, debit, kredit, jurnal: { eventId, tanggal: new Date(tanggal) } });

  it("saldo normal per account type; totals; selisih", () => {
    const r = keuangan.hitungRingkasan({
      akun,
      baris: [
        b(2, 0, 600000, 1, "2026-12-05T00:00:00Z"),
        b(3, 0, 100000, 1, "2026-12-05T00:00:00Z"),
        b(4, 500000, 0, 1, "2026-12-05T00:00:00Z"),
        b(1, 700000, 0, 1, "2026-12-05T00:00:00Z"),
        b(1, 0, 500000, 1, "2026-12-05T00:00:00Z"),
      ],
      events: [{ id: 1, judul: "Event Dummy", tglEvent: new Date("2026-12-05T00:00:00Z") }],
      periode: { dari: null, sampai: null },
    });
    expect(r.saldoKas).toBe(200000);
    expect(r.totalPemasukan).toBe(700000);
    expect(r.totalPengeluaran).toBe(500000);
    expect(r.selisih).toBe(200000);
    expect(r.perAkun.find((a) => a.kode === "1-100")).toEqual({ kode: "1-100", nama: "Kas", tipe: "aset", debit: 700000, kredit: 500000, saldo: 200000 });
    expect(r.perAkun.find((a) => a.kode === "4-100")).toMatchObject({ debit: 0, kredit: 600000, saldo: 600000 });
    expect(r.perAkun.find((a) => a.kode === "5-100")).toMatchObject({ debit: 500000, kredit: 0, saldo: 500000 });
    expect(r.perAkun.map((a) => a.kode)).toEqual(["1-100", "4-100", "4-200", "5-100", "5-200", "5-300", "5-900"]);
    expect(r.perEvent).toEqual([
      { eventId: 1, judul: "Event Dummy", tglEvent: new Date("2026-12-05T00:00:00Z"), pemasukan: 700000, pengeluaran: 500000, selisih: 200000 },
    ]);
  });

  it("reversals net out (and a fully reversed event is not listed)", () => {
    const t = "2026-12-05T00:00:00Z";
    const r = keuangan.hitungRingkasan({
      akun,
      baris: [
        b(2, 0, 300, 1, t),
        b(1, 300, 0, 1, t),
        // reversal
        b(2, 300, 0, 1, t),
        b(1, 0, 300, 1, t),
      ],
      events: [{ id: 1, judul: "E", tglEvent: new Date(t) }],
    });
    expect(r).toMatchObject({ saldoKas: 0, totalPemasukan: 0, totalPengeluaran: 0, selisih: 0, perEvent: [] });
    expect(r.perAkun.find((a) => a.kode === "4-100")).toMatchObject({ debit: 300, kredit: 300, saldo: 0 });
  });

  it("period filter for totals; saldoKas counts everything before the end (not limited by dari)", () => {
    const r = keuangan.hitungRingkasan({
      akun,
      baris: [
        b(2, 0, 1000, 1, "2026-11-10T00:00:00Z"),
        b(1, 1000, 0, 1, "2026-11-10T00:00:00Z"),
        b(5, 400, 0, 2, "2026-12-10T00:00:00Z"),
        b(1, 0, 400, 2, "2026-12-10T00:00:00Z"),
      ],
      mulai: new Date("2026-11-30T17:00:00Z"),
      events: [{ id: 2, judul: "E2", tglEvent: new Date("2026-12-10T00:00:00Z") }],
      periode: { dari: "2026-12-01", sampai: null },
    });
    expect(r.saldoKas).toBe(600);
    expect(r.totalPemasukan).toBe(0);
    expect(r.totalPengeluaran).toBe(400);
    expect(r.selisih).toBe(-400);
    expect(r.perEvent.map((e) => e.eventId)).toEqual([2]);
    expect(r.periode).toEqual({ dari: "2026-12-01", sampai: null });
  });
});

describe("ringkasan (service)", () => {
  async function duaEvent() {
    // Event 1: 30 Nov 2026 23:30 WIB (= 30 Nov 16:30Z) -> November in WIB.
    siapkanEventLengkap({ tglEvent: new Date("2026-11-30T16:30:00Z") });
    await keuangan.posting(ADMIN, 1, deps);
    // Event 2: 1 Dec 2026 05:00 WIB (= 30 Nov 22:00Z) -> December in WIB.
    tambahEvent({ id: 2, judul: "Event Desember", tglEvent: new Date("2026-11-30T22:00:00Z"), htm: null });
    tambahRekap(2, "logistik", 30000);
    await keuangan.posting(ADMIN, 2, deps);
    // Event 3: completed, not posted.
    tambahEvent({ id: 3, judul: "Belum Posting", tglEvent: new Date("2026-12-10T00:00:00Z") });
    // Event 4: completed, posted then reversed -> belum diposting too.
    tambahEvent({ id: 4, judul: "Dibatalkan", tglEvent: new Date("2026-12-12T00:00:00Z") });
    tambahRekap(4, "donasi", 10000);
    await keuangan.posting(ADMIN, 4, deps);
    await keuangan.batalPosting(ADMIN, 4, deps);
    // Event 5: closed (not completed) -> not listed.
    tambahEvent({ id: 5, status: "closed" });
  }

  it("all time", async () => {
    await duaEvent();
    const r = await keuangan.ringkasan(VIEWER_KEUANGAN_ADMIN, {}, deps);
    expect(r.periode).toEqual({ dari: null, sampai: null });
    expect(r.saldoKas).toBe(250000 - 120000 - 30000);
    expect(r.totalPemasukan).toBe(250000);
    expect(r.totalPengeluaran).toBe(150000);
    expect(r.selisih).toBe(100000);
    expect(r.perEvent.map((e) => [e.eventId, e.pemasukan, e.pengeluaran, e.selisih])).toEqual([
      [2, 0, 30000, -30000],
      [1, 250000, 120000, 130000],
    ]);
    expect(r.belumDiposting.map((e) => e.eventId)).toEqual([4, 3]);
    expect(r.belumDiposting[0]).toEqual({ eventId: 4, judul: "Dibatalkan", tglEvent: new Date("2026-12-12T00:00:00Z") });
  });

  it("December (WIB days): event 2 only; saldoKas up to 31 Dec includes November", async () => {
    await duaEvent();
    const r = await keuangan.ringkasan(VIEWER_KEUANGAN_ADMIN, { dari: "2026-12-01", sampai: "2026-12-31" }, deps);
    expect(r.periode).toEqual({ dari: "2026-12-01", sampai: "2026-12-31" });
    expect(r.totalPemasukan).toBe(0);
    expect(r.totalPengeluaran).toBe(30000);
    expect(r.saldoKas).toBe(100000);
    expect(r.perEvent.map((e) => e.eventId)).toEqual([2]);
    // belumDiposting is not limited by the period.
    expect(r.belumDiposting.map((e) => e.eventId)).toEqual([4, 3]);
  });

  it("sampai = 30 Nov: saldoKas only up to the end of 30 Nov WIB", async () => {
    await duaEvent();
    const r = await keuangan.ringkasan(VIEWER_KEUANGAN_ADMIN, { sampai: "2026-11-30" }, deps);
    expect(r.saldoKas).toBe(130000);
    expect(r.perEvent.map((e) => e.eventId)).toEqual([1]);
    const where = st.log.find((e) => e.op === "jurnalBaris.findMany").args.where;
    expect(where.jurnal.tanggal.lt.toISOString()).toBe("2026-11-30T17:00:00.000Z");
  });

  it("invalid dates -> 400 before any query", async () => {
    await expectError(keuangan.ringkasan(VIEWER_KEUANGAN_ADMIN, { dari: "2026-02-30" }, deps), 400, MSG.TANGGAL_INVALID);
    await expectError(keuangan.ringkasan(VIEWER_KEUANGAN_ADMIN, { dari: "2026-12-02", sampai: "2026-12-01" }, deps), 400, MSG.RENTANG_INVALID);
    expect(st.log).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Buku jurnal
// ---------------------------------------------------------------------------
describe("daftarJurnal", () => {
  async function banyakJurnal(n) {
    for (let i = 1; i <= n; i++) {
      tambahEvent({ id: i, judul: `Event ${i}`, tglEvent: new Date(Date.UTC(2026, 10, i, 0, 0)) });
      tambahRekap(i, "donasi", 1000 * i);
      await keuangan.posting(ADMIN, i, deps);
    }
  }

  it("paging: newest tanggal first, items with event, totals", async () => {
    await banyakJurnal(5);
    const p1 = await keuangan.daftarJurnal(VIEWER_KEUANGAN_ADMIN, { pageSize: "2" }, deps);
    expect(p1).toMatchObject({ total: 5, page: 1, pageSize: 2 });
    expect(p1.items.map((j) => j.event)).toEqual([
      { id: 5, judul: "Event 5" },
      { id: 4, judul: "Event 4" },
    ]);
    expect(p1.items[0]).toMatchObject({ jenis: "posting", totalDebit: 5000, totalKredit: 5000, dibuatOleh: { id: 1, username: "admin_dummy" } });
    const p3 = await keuangan.daftarJurnal(VIEWER_KEUANGAN_ADMIN, { page: "3", pageSize: "2" }, deps);
    expect(p3.items.map((j) => j.event.id)).toEqual([1]);
    const p9 = await keuangan.daftarJurnal(VIEWER_KEUANGAN_ADMIN, { page: "9" }, deps);
    expect(p9).toMatchObject({ items: [], total: 5, page: 9, pageSize: 20 });
  });

  it("period filter on tanggal (WIB days)", async () => {
    await banyakJurnal(5); // 1..5 Nov 00:00Z = 07:00 WIB same day
    const r = await keuangan.daftarJurnal(VIEWER_KEUANGAN_ADMIN, { dari: "2026-11-02", sampai: "2026-11-03" }, deps);
    expect(r.total).toBe(2);
    expect(r.items.map((j) => j.event.id)).toEqual([3, 2]);
  });

  it("invalid paging -> 400", async () => {
    await expectError(keuangan.daftarJurnal(VIEWER_KEUANGAN_ADMIN, { pageSize: "101" }, deps), 400, MSG.PAGE_SIZE_INVALID);
    await expectError(keuangan.daftarJurnal(VIEWER_KEUANGAN_ADMIN, { page: "0" }, deps), 400, MSG.PAGE_INVALID);
  });
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
describe("HTTP routes", () => {
  const SECRET = "dummy-jwt-secret-for-keuangan";
  let app;
  let savedSecret;
  const token = (u) => jwt.sign({ sub: String(u.id), username: u.username, role: u.role, tv: 0 }, SECRET);
  const asAdmin = (r) => r.set("Authorization", `Bearer ${token(USERS[0])}`);
  const asMember = (r) => r.set("Authorization", `Bearer ${token(USERS[1])}`);

  beforeAll(() => {
    savedSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = SECRET;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    app = require("../server.js");
  });

  afterAll(() => {
    if (savedSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = savedSecret;
    vi.restoreAllMocks();
  });

  it("full flow: add row 201, GET, posting 201, edit 409, batal 200, delete 204", async () => {
    siapkanEventLengkap();
    const add = await asAdmin(request(app).post("/api/events/1/keuangan")).send({ kategori: "dokumentasi", jumlah: 50000 });
    expect(add.status).toBe(201);
    expect(add.body.data).toMatchObject({ kategori: "dokumentasi", jumlah: 50000, keterangan: null });

    const get = await asAdmin(request(app).get("/api/events/1/keuangan"));
    expect(get.status).toBe(200);
    expect(get.body.data.total.pengeluaran).toBe(170000);
    expect(get.body.data.event.tglEvent).toBe("2026-12-13T23:00:00.000Z");

    const post = await asAdmin(request(app).post("/api/events/1/keuangan/posting"));
    expect(post.status).toBe(201);
    expect(post.body.data.posting).toMatchObject({ dipostingOleh: { id: 1, username: "admin_dummy" } });

    const put = await asAdmin(request(app).put(`/api/events/1/keuangan/${add.body.data.id}`)).send({ jumlah: 1 });
    expect(put.status).toBe(409);
    expect(put.body).toEqual({ error: "Rekap sudah diposting; batalkan posting dulu." });

    const again = await asAdmin(request(app).post("/api/events/1/keuangan/posting"));
    expect(again.status).toBe(409);

    const batal = await asAdmin(request(app).post("/api/events/1/keuangan/batal-posting"));
    expect(batal.status).toBe(200);
    expect(batal.body.data.posting).toBeNull();

    const del = await asAdmin(request(app).delete(`/api/events/1/keuangan/${add.body.data.id}`));
    expect(del.status).toBe(204);
    expect(del.text).toBe("");
  });

  // Rencana 2026-12-27 T3: pengurus reads the reports without usernames and
  // without draft events (server.js passes req.user to the service).
  it("pengurus: GET keuangan / jurnal without usernames; draft event 404", async () => {
    const asPengurus = (r) => r.set("Authorization", `Bearer ${token(USERS[2])}`);
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    const get = await asPengurus(request(app).get("/api/events/1/keuangan"));
    expect(get.status).toBe(200);
    expect(get.body.data.posting).toMatchObject({ dipostingOleh: null });
    expect(JSON.stringify(get.body)).not.toContain("admin_dummy");
    const jurnal = await asPengurus(request(app).get("/api/keuangan/jurnal"));
    expect(jurnal.status).toBe(200);
    expect(jurnal.body.data.items.length).toBeGreaterThan(0);
    expect(JSON.stringify(jurnal.body)).not.toContain("admin_dummy");

    st.db.events[0].status = "draft";
    const draft = await asPengurus(request(app).get("/api/events/1/keuangan"));
    expect(draft.status).toBe(404);
    expect(draft.body).toEqual({ error: "Event not found" });
    expect((await asAdmin(request(app).get("/api/events/1/keuangan"))).status).toBe(200);
  });

  // Keputusan T7: delete with finance data is refused for EO and admin alike.
  it.each([
    ["admin", 0],
    ["eo", 3],
  ])("%s: DELETE /api/events/1 with a paid participant or rekap row -> 409 { error }", async (_role, i) => {
    const as = (r) => r.set("Authorization", `Bearer ${token(USERS[i])}`);
    tambahEvent();
    tambahPeserta(1, "MID", true);
    const bayar = await as(request(app).delete("/api/events/1"));
    expect(bayar.status).toBe(409);
    expect(bayar.body).toEqual({ error: MSG.HAPUS_EVENT_ADA_BAYAR });

    st.db.peserta[0].sudahBayar = false;
    tambahRekap(1, "sewa_lapang", 120000);
    const rekap = await as(request(app).delete("/api/events/1"));
    expect(rekap.status).toBe(409);
    expect(rekap.body).toEqual({ error: MSG.HAPUS_EVENT_ADA_REKAP });
    expect(st.db.events).toHaveLength(1);

    st.db.rekap = [];
    const ok = await as(request(app).delete("/api/events/1"));
    expect(ok.status).toBe(200);
    expect(st.db.events).toHaveLength(0);
  });

  it("ringkasan and jurnal: 200 with { data }; bad query -> 400 { error }", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    const r = await asAdmin(request(app).get("/api/keuangan/ringkasan?dari=2026-12-01&sampai=2026-12-31"));
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ saldoKas: 130000, totalPemasukan: 250000, totalPengeluaran: 120000, selisih: 130000 });
    const j = await asAdmin(request(app).get("/api/keuangan/jurnal?page=1&pageSize=10"));
    expect(j.status).toBe(200);
    expect(j.body.data).toMatchObject({ total: 1, page: 1, pageSize: 10 });
    const bad = await asAdmin(request(app).get("/api/keuangan/ringkasan?dari=2026-13-01"));
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: MSG.TANGGAL_INVALID });
    const bad2 = await asAdmin(request(app).get("/api/keuangan/jurnal?pageSize=500"));
    expect(bad2.status).toBe(400);
  });

  it("validation errors are 400 / 404 with { error }", async () => {
    tambahEvent();
    const a = await asAdmin(request(app).post("/api/events/1/keuangan")).send({ kategori: "donasi", jumlah: "5000" });
    expect(a.status).toBe(400);
    expect(a.body).toEqual({ error: MSG.JUMLAH_INVALID });
    const b = await asAdmin(request(app).get("/api/events/abc/keuangan"));
    expect(b.status).toBe(404);
    const c = await asAdmin(request(app).put("/api/events/1/keuangan/999")).send({ jumlah: 5 });
    expect(c.status).toBe(404);
    expect(c.body).toEqual({ error: MSG.BARIS_NOT_FOUND });
  });

  it("member -> 403 on every keuangan route, nothing read or written", async () => {
    siapkanEventLengkap();
    st.log = [];
    const routes = [
      ["get", "/api/events/1/keuangan"],
      ["post", "/api/events/1/keuangan"],
      ["put", "/api/events/1/keuangan/1"],
      ["delete", "/api/events/1/keuangan/1"],
      ["post", "/api/events/1/keuangan/posting"],
      ["post", "/api/events/1/keuangan/batal-posting"],
      ["get", "/api/keuangan/ringkasan"],
      ["get", "/api/keuangan/jurnal"],
    ];
    for (const [m, p] of routes) {
      const res = await asMember(request(app)[m](p)).send({ kategori: "donasi", jumlah: 1 });
      expect(res.status, `${m} ${p}`).toBe(403);
      const noToken = await request(app)[m](p);
      expect(noToken.status, `${m} ${p} without token`).toBe(401);
    }
    expect(st.log.filter((e) => e.op !== "user.findUnique")).toEqual([]);
  });

  it("sudahBayar lock through the pembayaran route (409), catatan still 200", async () => {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
    {
      const lock = await asAdmin(request(app).put("/api/events/1/participants/5/pembayaran")).send({ sudahBayar: true });
      expect(lock.status).toBe(409);
      expect(lock.body.error).toBe(MSG.BAYAR_SUDAH_DIPOSTING);
      expect(st.db.peserta.find((p) => p.id === 5).sudahBayar).toBe(false);
      const note = await asAdmin(request(app).put("/api/events/1/participants/5/pembayaran")).send({ catatan: "Janji transfer" });
      expect(note.status).toBe(200);
    }
  });
});

// ---------------------------------------------------------------------------
// Reviewer F1/F2: event and participant changes while posted
// ---------------------------------------------------------------------------
describe("ubahanEventMemengaruhiPosting (pure)", () => {
  const ada = { htm: 50000, htmGk: 0, jenis: "football", tglEvent: new Date("2026-12-13T23:00:00Z"), status: "completed" };
  it.each([
    [{ htm: 60000 }, true],
    [{ htm: null }, true],
    [{ htmGk: 10000 }, true],
    [{ htmGk: null }, true],
    [{ jenis: "non_football" }, true],
    [{ tglEvent: new Date("2026-12-14T23:00:00Z") }, true],
    [{ status: "closed" }, true],
    [{ status: "open" }, true],
    [{ htm: 50000, htmGk: 0, jenis: "football" }, false],
    [{ tglEvent: new Date("2026-12-13T23:00:00Z") }, false],
    [{ status: "completed" }, false],
    [{ judul: "Baru", nilaiPoin: 5, notes: "x" }, false],
    [{}, false],
  ])("%j -> %s", (data, expected) => {
    expect(keuangan.ubahanEventMemengaruhiPosting(ada, data)).toBe(expected);
  });
  it("existing jenis null counts as football", () => {
    expect(keuangan.ubahanEventMemengaruhiPosting({ ...ada, jenis: null }, { jenis: "football" })).toBe(false);
  });
});

describe("updateEvent while posted (F1/F2)", () => {
  const PESAN = "Rekap keuangan sudah diposting; batalkan posting dulu.";

  async function posted(over) {
    siapkanEventLengkap(over);
    await keuangan.posting(ADMIN, 1, deps);
  }

  it.each([
    ["htm", { htm: 60000 }],
    ["htm cleared", { htm: "" }],
    ["htmGk", { htmGk: 10000 }],
    ["tglEvent", { tglEvent: "2026-12-20T23:00:00.000Z" }],
    ["status closed", { status: "closed" }],
    ["status open", { status: "open" }],
  ])("%s change -> 409, not saved", async (_l, body) => {
    await posted();
    const before = clone(st.db.events[0]);
    await expectError(eventService.updateEvent("1", body, ADMIN), 409, PESAN);
    expect(st.db.events[0]).toEqual(before);
  });

  it("jenis change (event without participants) -> 409", async () => {
    tambahEvent();
    tambahRekap(1, "donasi", 10000);
    await keuangan.posting(ADMIN, 1, deps);
    await expectError(
      eventService.updateEvent("1", { jenis: "non_football", jenisKegiatan: "Touring" }, ADMIN),
      409,
      PESAN,
    );
    expect(st.db.events[0].jenis).toBe("football");
  });

  it("same values (no-op) and unrelated fields are allowed while posted", async () => {
    await posted();
    const out = await eventService.updateEvent(
      "1",
      { htm: 50000, htmGk: 0, status: "completed", tglEvent: "2026-12-13T23:00:00.000Z", judul: "Judul Baru", notes: "Catatan dummy" },
      ADMIN,
    );
    expect(out).toMatchObject({ judul: "Judul Baru", htm: 50000, status: "completed" });
  });

  it("not posted: htm / status / tglEvent may change", async () => {
    siapkanEventLengkap();
    const out = await eventService.updateEvent("1", { htm: 60000, status: "closed" }, ADMIN);
    expect(out).toMatchObject({ htm: 60000, status: "closed" });
    // The journal is read only for such changes, under the lock, in the transaction.
    const q = st.log.find((e) => e.op === "jurnal.findFirst");
    expect(q.inTx).toBe(true);
    expect(st.log.findIndex((e) => e.op === "lock")).toBeLessThan(st.log.indexOf(q));
  });

  it("after batal posting: changes are allowed again", async () => {
    await posted();
    await keuangan.batalPosting(ADMIN, 1, deps);
    const out = await eventService.updateEvent("1", { htm: 60000 }, ADMIN);
    expect(out.htm).toBe(60000);
  });

  it("journal not read for unrelated changes", async () => {
    await posted();
    st.log = [];
    await eventService.updateEvent("1", { judul: "Lain" }, ADMIN);
    expect(st.log.some((e) => e.op === "jurnal.findFirst")).toBe(false);
  });
});

describe("participants while posted (F1)", () => {
  const PESAN = "Rekap keuangan sudah diposting; batalkan posting dulu.";
  const registrationService = require("../services/registrationService.js");
  // siapkanEventLengkap: ids 1 MID paid, 2 DEF paid, 3 FW paid, 4 GK paid, 5 MID unpaid.

  async function posted() {
    siapkanEventLengkap();
    await keuangan.posting(ADMIN, 1, deps);
  }

  it("paid participant: position change -> 409, not saved", async () => {
    await posted();
    await expectError(registrationService.adminUpdateParticipant("1", "1", "DEF", deps), 409, PESAN);
    expect(st.db.peserta.find((p) => p.id === 1).posisiUntukEvent).toBe("MID");
  });

  it("paid participant: same position (no-op) is allowed", async () => {
    await posted();
    const out = await registrationService.adminUpdateParticipant("1", "1", "MID", deps);
    expect(out.posisiUntukEvent).toBe("MID");
  });

  it("unpaid participant: position change allowed while posted", async () => {
    await posted();
    const out = await registrationService.adminUpdateParticipant("1", "5", "DEF", deps);
    expect(out.posisiUntukEvent).toBe("DEF");
  });

  it("paid participant: remove -> 409, still there", async () => {
    await posted();
    await expectError(registrationService.adminRemoveParticipant("1", "4", deps), 409, PESAN);
    expect(st.db.peserta.some((p) => p.id === 4)).toBe(true);
  });

  it("unpaid participant: remove allowed while posted", async () => {
    await posted();
    await registrationService.adminRemoveParticipant("1", "5", deps);
    expect(st.db.peserta.some((p) => p.id === 5)).toBe(false);
  });

  it("not posted / after batal posting: paid participant can be moved and removed", async () => {
    siapkanEventLengkap();
    await registrationService.adminUpdateParticipant("1", "1", "DEF", deps);
    expect(st.db.peserta.find((p) => p.id === 1).posisiUntukEvent).toBe("DEF");
    await keuangan.posting(ADMIN, 1, deps);
    await keuangan.batalPosting(ADMIN, 1, deps);
    await registrationService.adminUpdateParticipant("1", "2", "MID", deps);
    await registrationService.adminRemoveParticipant("1", "4", deps);
    expect(st.db.peserta.some((p) => p.id === 4)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Migration
// ---------------------------------------------------------------------------
describe("migration 20261226090000_keuangan_jurnal", () => {
  const dir = path.join(__dirname, "..", "prisma", "migrations");
  const name = "20261226090000_keuangan_jurnal";
  const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
  const statements = sql
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  it("comes right after merchandise_foto_jersey", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all.indexOf(name)).toBe(all.indexOf("20261225090000_merchandise_foto_jersey") + 1);
  });

  // Git menyimpan migrasi sebagai LF; checkout Windows (core.autocrlf=true) memberi CRLF, CI Linux LF.
  it("akhir baris konsisten (semua CRLF atau semua LF, tidak campur)", () => {
    const crlf = sql.split("\r\n").length - 1;
    const lf = sql.split("\n").length - 1;
    const crTunggal = sql.split("\r").length - 1 - crlf;
    expect(lf).toBeGreaterThan(0);
    expect(crTunggal).toBe(0);
    expect([0, lf]).toContain(crlf);
  });

  it("only creates new tables: never alters, drops or deletes existing data", () => {
    expect(statements.some((s) => /^(DROP|DELETE|UPDATE|TRUNCATE)\b/i.test(s))).toBe(false);
    const altered = statements.filter((s) => s.startsWith("ALTER TABLE")).map((s) => s.match(/^ALTER TABLE "([^"]+)"/)[1]);
    expect([...new Set(altered)].sort()).toEqual(["akun_keuangan", "jurnal", "jurnal_baris", "rekap_keuangan_event"]);
    const created = statements.filter((s) => s.startsWith("CREATE TABLE")).map((s) => s.match(/^CREATE TABLE "([^"]+)"/)[1]);
    expect(created).toEqual(["akun_keuangan", "rekap_keuangan_event", "jurnal", "jurnal_baris"]);
  });

  it("FKs: rekap cascades with the event; journals restrict event delete; lines restrict", () => {
    expect(statements).toContain(
      `ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    expect(statements).toContain(
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
    );
    expect(statements).toContain(
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_membalik_jurnal_id_fkey" FOREIGN KEY ("membalik_jurnal_id") REFERENCES "jurnal"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
    );
    expect(statements).toContain(
      `ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_jurnal_id_fkey" FOREIGN KEY ("jurnal_id") REFERENCES "jurnal"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
    );
    expect(statements).toContain(
      `ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_akun_id_fkey" FOREIGN KEY ("akun_id") REFERENCES "akun_keuangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
    );
  });

  it("one active posting per event: unique kunci_posting_aktif + consistency CHECK; one reversal per posting", () => {
    expect(statements).toContain(`CREATE UNIQUE INDEX "jurnal_kunci_posting_aktif_key" ON "jurnal"("kunci_posting_aktif")`);
    expect(statements).toContain(`CREATE UNIQUE INDEX "jurnal_membalik_jurnal_id_key" ON "jurnal"("membalik_jurnal_id")`);
    expect(statements).toContain(
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_kunci_posting_aktif_check" CHECK (("kunci_posting_aktif" IS NULL OR "kunci_posting_aktif" = "event_id") AND (("kunci_posting_aktif" IS NOT NULL) = ("jenis" = 'posting' AND "event_id" IS NOT NULL AND "dibatalkan_pada" IS NULL)))`,
    );
  });

  it("has the hand-written CHECK constraints", () => {
    const checks = statements.filter((s) => / CHECK /.test(s));
    expect(checks).toEqual([
      `ALTER TABLE "akun_keuangan" ADD CONSTRAINT "akun_keuangan_tipe_check" CHECK ("tipe" IN ('aset', 'pendapatan', 'beban'))`,
      `ALTER TABLE "akun_keuangan" ADD CONSTRAINT "akun_keuangan_kode_check" CHECK ("kode" ~ '^[0-9]-[0-9]{3}$')`,
      `ALTER TABLE "akun_keuangan" ADD CONSTRAINT "akun_keuangan_nama_check" CHECK (char_length(btrim("nama")) BETWEEN 1 AND 100)`,
      `ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_kategori_check" CHECK ("kategori" IN ('htm', 'donasi', 'sewa_lapang', 'dokumentasi', 'logistik', 'lain_lain'))`,
      `ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_jumlah_check" CHECK ("jumlah" BETWEEN 1 AND 1000000000)`,
      `ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_keterangan_check" CHECK ("keterangan" IS NULL OR char_length(btrim("keterangan")) BETWEEN 1 AND 200)`,
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_jenis_check" CHECK ("jenis" IN ('posting', 'pembalikan'))`,
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_keterangan_check" CHECK (char_length(btrim("keterangan")) BETWEEN 1 AND 200)`,
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_pembalikan_check" CHECK (("jenis" = 'pembalikan') = ("membalik_jurnal_id" IS NOT NULL) AND ("membalik_jurnal_id" IS NULL OR "membalik_jurnal_id" <> "id"))`,
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_dibatalkan_check" CHECK ("dibatalkan_pada" IS NULL OR "jenis" = 'posting')`,
      `ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_kunci_posting_aktif_check" CHECK (("kunci_posting_aktif" IS NULL OR "kunci_posting_aktif" = "event_id") AND (("kunci_posting_aktif" IS NOT NULL) = ("jenis" = 'posting' AND "event_id" IS NOT NULL AND "dibatalkan_pada" IS NULL)))`,
      `ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_debit_kredit_check" CHECK (("debit" > 0 AND "kredit" = 0) OR ("debit" = 0 AND "kredit" > 0))`,
      `ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_keterangan_check" CHECK ("keterangan" IS NULL OR char_length(btrim("keterangan")) BETWEEN 1 AND 200)`,
    ]);
  });

  it("inserts the 7 accounts (same as the service) and skips existing codes", () => {
    const insert = statements.filter((s) => s.startsWith("INSERT INTO"));
    expect(insert).toHaveLength(1);
    expect(insert[0]).toMatch(/^INSERT INTO "akun_keuangan" \("kode", "nama", "tipe"\) VALUES/);
    expect(insert[0]).toMatch(/ON CONFLICT \("kode"\) DO NOTHING$/);
    const rows = [...insert[0].matchAll(/\('([^']+)', '([^']+)', '([^']+)'\)/g)].map((m) => ({ kode: m[1], nama: m[2], tipe: m[3] }));
    expect(rows).toEqual(keuangan.AKUN.map((a) => ({ ...a })));
    // Every rekap category maps to an inserted account of the right type.
    for (const k of keuangan.KATEGORI) {
      const a = rows.find((r) => r.kode === k.akun);
      expect(a.tipe).toBe(k.tipe === "pemasukan" ? "pendapatan" : "beban");
    }
  });

  it("schema.prisma has the four models mapped to the new tables", () => {
    const schema = fs.readFileSync(path.join(__dirname, "..", "prisma", "schema.prisma"), "utf8");
    for (const [model, table] of [
      ["AkunKeuangan", "akun_keuangan"],
      ["RekapKeuanganEvent", "rekap_keuangan_event"],
      ["Jurnal", "jurnal"],
      ["JurnalBaris", "jurnal_baris"],
    ]) {
      const m = schema.match(new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`));
      expect(m, model).not.toBeNull();
      expect(m[1]).toContain(`@@map("${table}")`);
    }
    expect(schema).toMatch(/kunciPostingAktif\s+Int\?\s+@unique @map\("kunci_posting_aktif"\)/);
  });
});
