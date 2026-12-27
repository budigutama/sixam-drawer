/**
 * Reviewer T7 (rencana 2026-12-27): generic drawing without saving.
 * services/drawingGenerikService.js validates the configuration sent in the
 * body of POST /api/randomize ({ config }). Pure tests, no database.
 * HTTP tests (EO 200 without writing config, 400, POST /api/config 403) are
 * in tests/roleStafGaps.test.js. All names are dummy data.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const svc = require("../services/drawingGenerikService.js");
const { randomize } = require("../randomizer.js");

const KONFIG = () => ({
  jumlah_tim: 2,
  clr: ["red", "black"],
  gk: ["Kiper A", ""],
  pots: [{ name: "Pot 1", players: { "#DEF": ["Bek 01", "Bek 02"], "#MID": ["Gelandang 01"] } }],
});

const ditolak = (fn) => {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error("expected a validation error");
};

describe("konfigurasiDariBody", () => {
  it("no body, empty body or body without config -> null (stored config is used)", () => {
    expect(svc.konfigurasiDariBody(undefined)).toBeNull();
    expect(svc.konfigurasiDariBody(null)).toBeNull();
    expect(svc.konfigurasiDariBody({})).toBeNull();
    expect(svc.konfigurasiDariBody({ lain: 1 })).toBeNull();
  });

  it("body that is not an object -> 400", () => {
    for (const body of [[], "x", 5, true]) {
      expect(ditolak(() => svc.konfigurasiDariBody(body))).toMatchObject({ name: "ServiceError", status: 400 });
    }
  });

  it("config present but undefined/null -> 400 (not silently the stored config)", () => {
    expect(ditolak(() => svc.konfigurasiDariBody({ config: null })).status).toBe(400);
    expect(ditolak(() => svc.konfigurasiDariBody({ config: undefined })).status).toBe(400);
  });

  it("valid config -> clean copy usable by randomize()", () => {
    const masuk = KONFIG();
    const out = svc.konfigurasiDariBody({ config: masuk });
    expect(out).toEqual(masuk);
    expect(out).not.toBe(masuk);
    expect(out.pots[0].players).not.toBe(masuk.pots[0].players);
    const tim = randomize(out);
    expect(tim).toHaveLength(2);
  });
});

describe("validasiKonfigurasiDrawing: limits", () => {
  it("jumlah_tim 1..20 integers only", () => {
    for (const n of [1, 20]) {
      expect(svc.validasiKonfigurasiDrawing({ jumlah_tim: n, clr: [], gk: [], pots: [{ name: "P", players: {} }] }).jumlah_tim).toBe(n);
    }
    for (const n of [0, 21, -1, 1.5, "2", null, undefined, NaN, Infinity]) {
      const err = ditolak(() => svc.validasiKonfigurasiDrawing({ ...KONFIG(), jumlah_tim: n }));
      expect(err.message).toBe(svc.MSG.JUMLAH_TIM);
    }
  });

  it("clr / gk: arrays of strings, at most jumlah_tim items, each at most 100 chars; empty strings allowed", () => {
    expect(svc.validasiKonfigurasiDrawing({ ...KONFIG(), clr: [], gk: ["", ""] }).gk).toEqual(["", ""]);
    expect(svc.validasiKonfigurasiDrawing({ ...KONFIG(), gk: ["x".repeat(100)] }).gk[0]).toHaveLength(100);
    for (const salah of [undefined, null, "red", { 0: "red" }, ["a", "b", "c"], [1], [null], ["x".repeat(101)]]) {
      expect(ditolak(() => svc.validasiKonfigurasiDrawing({ ...KONFIG(), clr: salah })).status).toBe(400);
      expect(ditolak(() => svc.validasiKonfigurasiDrawing({ ...KONFIG(), gk: salah })).status).toBe(400);
    }
  });

  it("pots: 1..20 pots of { name, players }, known positions only, lists at most jumlah_tim", () => {
    const pot = (extra) => ({ ...KONFIG(), pots: [extra] });
    expect(svc.validasiKonfigurasiDrawing(pot({ name: "", players: { "#CLR": [], "#GK": [], "#FW": ["A"] } })).pots[0].players).toEqual({
      "#CLR": [],
      "#GK": [],
      "#FW": ["A"],
    });
    const salah = [
      { ...KONFIG(), pots: [] },
      { ...KONFIG(), pots: Array.from({ length: 21 }, () => ({ name: "P", players: {} })) },
      { ...KONFIG(), pots: "P" },
      pot(null),
      pot([]),
      pot({ players: {} }),
      pot({ name: 5, players: {} }),
      pot({ name: "x".repeat(101), players: {} }),
      pot({ name: "P" }),
      pot({ name: "P", players: null }),
      pot({ name: "P", players: ["A"] }),
      pot({ name: "P", players: {}, extra: true }),
      pot({ name: "P", players: { MID: ["A"] } }),
      pot({ name: "P", players: { "#MID": "A" } }),
      pot({ name: "P", players: { "#MID": ["A", "B", "C"] } }),
      pot({ name: "P", players: { "#MID": [7] } }),
      pot(JSON.parse('{"name":"P","players":{"__proto__":["A"]}}')),
      pot(JSON.parse('{"name":"P","players":{"constructor":["A"]}}')),
    ];
    for (const config of salah) {
      expect(ditolak(() => svc.validasiKonfigurasiDrawing(config)).status, JSON.stringify(config.pots).slice(0, 60)).toBe(400);
    }
  });

  it("unknown top-level keys are refused (e.g. users from an old config)", () => {
    const err = ditolak(() => svc.validasiKonfigurasiDrawing({ ...KONFIG(), users: [{ username: "x" }] }));
    expect(err).toMatchObject({ status: 400, message: svc.MSG.KUNCI("users") });
  });

  it("not an object -> 400", () => {
    for (const c of [null, undefined, [], "x", 1]) {
      expect(ditolak(() => svc.validasiKonfigurasiDrawing(c)).message).toBe(svc.MSG.CONFIG);
    }
  });
});
