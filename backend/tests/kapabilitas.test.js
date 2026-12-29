/**
 * Role EO, Keuangan, Pengurus (rencana 2026-12-27, T1): services/kapabilitas.js
 * and requireKapabilitas. The expected matrix is written out here by hand from
 * table 3.3 of the plan; it is NOT imported from the module, so a change to the
 * module's map has to be made in this file too.
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const kapabilitas = require("../services/kapabilitas");
const { requireKapabilitas, requireRole } = require("../middleware/auth");
const roles = require("../services/roles");
const authService = require("../services/authService");

const { bisa, kapabilitasUntuk } = kapabilitas;

const ROLE_DIUJI = ["admin", "eo", "keuangan", "pengurus", "user"];

// Plan table 3.3. Columns: admin, eo, keuangan, pengurus, member ('user').
const MATRIKS = {
  lihatEventDraft: { admin: true, eo: true, keuangan: true, pengurus: false, user: false },
  kelolaEvent: { admin: true, eo: true, keuangan: false, pengurus: false, user: false },
  lihatDataPesertaInternal: { admin: true, eo: true, keuangan: false, pengurus: false, user: false },
  lihatPembayaran: { admin: true, eo: true, keuangan: true, pengurus: false, user: false },
  ubahPembayaran: { admin: true, eo: false, keuangan: true, pengurus: false, user: false },
  kelolaKeuangan: { admin: true, eo: false, keuangan: true, pengurus: false, user: false },
  lihatLaporanKeuangan: { admin: true, eo: false, keuangan: true, pengurus: true, user: false },
  kelolaMerchandise: { admin: true, eo: true, keuangan: false, pengurus: false, user: false },
  lihatLaporanPO: { admin: true, eo: true, keuangan: false, pengurus: true, user: false },
  lihatNoHp: { admin: true, eo: true, keuangan: true, pengurus: false, user: false },
  drawingGenerik: { admin: true, eo: true, keuangan: false, pengurus: false, user: false },
  lihatPemainUnverified: { admin: true, eo: false, keuangan: false, pengurus: false, user: false },
  kelolaPemain: { admin: true, eo: false, keuangan: false, pengurus: false, user: false },
  kelolaUser: { admin: true, eo: false, keuangan: false, pengurus: false, user: false },
  // Rencana 2026-12-29 K2: only admin may change the status of a finished event from the card (UI hint).
  ubahStatusEventTerkunci: { admin: true, eo: false, keuangan: false, pengurus: false, user: false },
};
const SEMUA_KAP = Object.keys(MATRIKS);

const SEL = SEMUA_KAP.flatMap((kap) => ROLE_DIUJI.map((role) => [role, kap, MATRIKS[kap][role]]));

describe("roles", () => {
  it("VALID_ROLES has exactly the five roles", () => {
    expect([...roles.VALID_ROLES].sort()).toEqual(["admin", "eo", "keuangan", "pengurus", "user"]);
    expect(roles.ROLES).toMatchObject({ ADMIN: "admin", MEMBER: "user", EO: "eo", KEUANGAN: "keuangan", PENGURUS: "pengurus" });
  });

  it("isAdmin is true for admin only", () => {
    expect(roles.isAdmin({ role: "admin" })).toBe(true);
    for (const role of ["eo", "keuangan", "pengurus", "user", "superadmin", undefined]) {
      expect(roles.isAdmin({ role })).toBe(false);
    }
    expect(roles.isAdmin(null)).toBe(false);
  });
});

describe("kapabilitas: role x capability matrix (table 3.3)", () => {
  it("the module knows exactly the capabilities of the table", () => {
    expect([...kapabilitas.SEMUA_KAPABILITAS].sort()).toEqual([...SEMUA_KAP].sort());
  });

  it.each(SEL)("bisa({ role: %s }, %s) === %s", (role, kap, diharapkan) => {
    expect(bisa({ role }, kap)).toBe(diharapkan);
  });

  it.each(ROLE_DIUJI)("kapabilitasUntuk(%s) is the sorted list of the table", (role) => {
    const diharapkan = SEMUA_KAP.filter((kap) => MATRIKS[kap][role]).sort();
    expect(kapabilitasUntuk({ role })).toEqual(diharapkan);
  });

  it("written-out lists per staff role (second check of the table)", () => {
    expect(kapabilitasUntuk({ role: "eo" })).toEqual([
      "drawingGenerik", "kelolaEvent", "kelolaMerchandise", "lihatDataPesertaInternal", "lihatEventDraft",
      "lihatLaporanPO", "lihatNoHp", "lihatPembayaran",
    ]);
    expect(kapabilitasUntuk({ role: "keuangan" })).toEqual([
      "kelolaKeuangan", "lihatEventDraft", "lihatLaporanKeuangan", "lihatNoHp", "lihatPembayaran", "ubahPembayaran",
    ]);
    expect(kapabilitasUntuk({ role: "pengurus" })).toEqual(["lihatLaporanKeuangan", "lihatLaporanPO"]);
    expect(kapabilitasUntuk({ role: "user" })).toEqual([]);
  });

  it("kapabilitasUntuk returns a fresh copy (mutating it changes nothing)", () => {
    const a = kapabilitasUntuk({ role: "pengurus" });
    a.push("kelolaUser");
    expect(kapabilitasUntuk({ role: "pengurus" })).toEqual(["lihatLaporanKeuangan", "lihatLaporanPO"]);
    expect(bisa({ role: "pengurus" }, "kelolaUser")).toBe(false);
  });
});

describe("kapabilitas: ubahStatusEventTerkunci (rencana 2026-12-29 K2)", () => {
  it("only admin has it; eo, keuangan, pengurus, member and unknown roles do not", () => {
    expect(kapabilitas.KAP.UBAH_STATUS_EVENT_TERKUNCI).toBe("ubahStatusEventTerkunci");
    expect(bisa({ role: "admin" }, "ubahStatusEventTerkunci")).toBe(true);
    for (const role of ["eo", "keuangan", "pengurus", "user", "superadmin"]) {
      expect(bisa({ role }, "ubahStatusEventTerkunci")).toBe(false);
      expect(kapabilitasUntuk({ role })).not.toContain("ubahStatusEventTerkunci");
    }
    expect(kapabilitasUntuk({ role: "admin" })).toContain("ubahStatusEventTerkunci");
  });

  it("toSessionUser (login and /api/me) sends it for admin only", () => {
    const basis = { id: 31, username: "staf_dummy", playerId: null, mustChangePassword: false, daftarMandiri: false };
    expect(authService.toSessionUser({ ...basis, role: "admin" }).kapabilitas).toContain("ubahStatusEventTerkunci");
    for (const role of ["eo", "keuangan", "pengurus", "user"]) {
      expect(authService.toSessionUser({ ...basis, role }).kapabilitas).not.toContain("ubahStatusEventTerkunci");
    }
  });
});

describe("kapabilitas: fail-closed", () => {
  const TAK_DIKENAL = [
    null,
    undefined,
    {},
    { role: null },
    { role: "" },
    { role: "superadmin" },
    { role: "EO" },
    { role: "Admin" },
    { role: " eo" },
    { role: "__proto__" },
    { role: "constructor" },
    { role: "toString" },
    { role: ["admin"] },
    { role: { toString: () => "admin" } },
  ];

  it.each(TAK_DIKENAL.map((u) => [JSON.stringify(u) ?? String(u), u]))("unknown user/role %s -> empty set", (_label, user) => {
    expect(kapabilitasUntuk(user)).toEqual([]);
    for (const kap of SEMUA_KAP) expect(bisa(user, kap)).toBe(false);
  });

  it("an unknown capability name is false, even for admin", () => {
    for (const kap of ["kelolaevent", "KelolaEvent", "admin", "", null, undefined, "__proto__", "constructor", 1]) {
      expect(bisa({ role: "admin" }, kap)).toBe(false);
    }
  });

  it("the capability list on the user object is ignored: only the role counts", () => {
    expect(bisa({ role: "user", kapabilitas: ["kelolaUser"] }, "kelolaUser")).toBe(false);
    expect(kapabilitasUntuk({ role: "pengurus", kapabilitas: SEMUA_KAP })).toEqual(["lihatLaporanKeuangan", "lihatLaporanPO"]);
  });
});

describe("toSessionUser carries kapabilitas", () => {
  const basis = { id: 30, username: "eo_dummy", playerId: null, mustChangePassword: false, daftarMandiri: false };

  it("eo / pengurus / member", () => {
    expect(authService.toSessionUser({ ...basis, role: "eo" }).kapabilitas).toEqual([
      "drawingGenerik", "kelolaEvent", "kelolaMerchandise", "lihatDataPesertaInternal", "lihatEventDraft",
      "lihatLaporanPO", "lihatNoHp", "lihatPembayaran",
    ]);
    expect(authService.toSessionUser({ ...basis, role: "pengurus" }).kapabilitas).toEqual(["lihatLaporanKeuangan", "lihatLaporanPO"]);
    expect(authService.toSessionUser({ ...basis, role: "user" }).kapabilitas).toEqual([]);
    expect(authService.toSessionUser({ ...basis, role: "superadmin" }).kapabilitas).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// requireKapabilitas
// ---------------------------------------------------------------------------
function jalankan(mw, user) {
  const req = user === undefined ? {} : { user };
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  const next = vi.fn();
  mw(req, res, next);
  return { res, next };
}

describe("requireKapabilitas", () => {
  it.each(SEL)("role %s on %s: allowed=%s", (role, kap, boleh) => {
    const { res, next } = jalankan(requireKapabilitas(kap), { id: 1, role });
    if (boleh) {
      expect(next).toHaveBeenCalledOnce();
      expect(res.status).not.toHaveBeenCalled();
    } else {
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ error: "You do not have permission to perform this action." });
    }
  });

  it("403 body is the same as requireRole's", () => {
    const a = jalankan(requireKapabilitas("kelolaUser"), { id: 2, role: "eo" });
    const b = jalankan(requireRole("admin"), { id: 2, role: "eo" });
    expect(a.res.status.mock.calls).toEqual(b.res.status.mock.calls);
    expect(a.res.json.mock.calls).toEqual(b.res.json.mock.calls);
  });

  it("no req.user -> 401 { error }, like requireRole", () => {
    const { res, next } = jalankan(requireKapabilitas("kelolaEvent"), undefined);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Authentication required." });
  });

  it("unknown role -> 403", () => {
    const { res, next } = jalankan(requireKapabilitas("lihatLaporanPO"), { id: 3, role: "superadmin" });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("decides on req.user.role, not on a kapabilitas array on req.user", () => {
    const { res, next } = jalankan(requireKapabilitas("kelolaUser"), { id: 4, role: "user", kapabilitas: ["kelolaUser"] });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("an unknown capability name throws when the route is set up (typo caught on boot)", () => {
    for (const kap of ["kelolaEvnt", "", undefined, null, "__proto__"]) {
      expect(() => requireKapabilitas(kap)).toThrow(/Unknown kapabilitas/);
    }
  });
});
