/**
 * Edit data pemain mandiri (rencana docs/rencana/2026-12-26-edit-profil-mandiri.md, T1).
 * memberService.dataUbahProfilSaya / ubahProfilSaya with a fake Prisma (no database). Dummy data only.
 */
import { describe, it, expect, vi } from "vitest";
import memberService from "../services/memberService";
import fakeDaftarTunggu from "./helpers/fakeDaftarTunggu.js";

const { daftarTungguKosong } = fakeDaftarTunggu;
const { dataUbahProfilSaya, ubahProfilSaya, KOLOM_PROFIL_SAYA, PESAN_PROFIL } = memberService;

async function expectError(promiseOrFn, status, message) {
  let err;
  try {
    await (typeof promiseOrFn === "function" ? promiseOrFn() : promiseOrFn);
  } catch (e) {
    err = e;
  }
  expect(err, "expected an error").toBeDefined();
  expect(err.status).toBe(status);
  if (message !== undefined) expect(err.message).toBe(message);
}

function fakePrisma(row = { id: 4, nama: "Pemain Dummy", noHp: "080000000004", email: null, posisiDefault: "MID", skillPot: 2, isActive: true }) {
  const state = { row: { ...row } };
  return {
    state,
    player: {
      findUnique: vi.fn(async ({ where, select }) => {
        if (where.id !== state.row.id) return null;
        if (select && select.participants) return { ...state.row, participants: [], assignments: [] };
        return { ...state.row };
      }),
      update: vi.fn(async ({ where, data }) => {
        if (where.id !== state.row.id) throw new Error("wrong player");
        state.row = { ...state.row, ...data };
        return { ...state.row };
      }),
    },
    kejadianPertandingan: { findMany: vi.fn(async () => []) },
    motmEvent: { findMany: vi.fn(async () => []) },
    daftarTungguEvent: daftarTungguKosong(),
    pointTransaction: { groupBy: vi.fn(async () => []) },
  };
}

describe("dataUbahProfilSaya (pure)", () => {
  it("only nama, email, posisiDefault are allowed", () => {
    expect(KOLOM_PROFIL_SAYA).toEqual(["nama", "email", "posisiDefault"]);
  });

  it("normalises the allowed fields", () => {
    expect(dataUbahProfilSaya({ nama: "  Pemain Baru  ", email: " Uji@Contoh.ID ", posisiDefault: "FW" })).toEqual({
      nama: "Pemain Baru",
      email: "uji@contoh.id",
      posisiDefault: "FW",
    });
    expect(dataUbahProfilSaya({ email: "" })).toEqual({ email: null });
    expect(dataUbahProfilSaya({ email: null })).toEqual({ email: null });
    expect(dataUbahProfilSaya({ posisiDefault: "GK" })).toEqual({ posisiDefault: "GK" });
  });

  it.each([["noHp"], ["skillPot"], ["isActive"], ["tglBergabung"], ["playerId"], ["id"], ["username"]])(
    "forbidden field %s -> 400 with the fixed message (K13: the key is not echoed), even next to allowed fields",
    (kolom) => {
      let err;
      try {
        dataUbahProfilSaya({ nama: "Pemain Baru", [kolom]: "x" });
      } catch (e) {
        err = e;
      }
      expect(err.status).toBe(400);
      expect(err.message).toBe(PESAN_PROFIL.KOLOM_TERLARANG);
    }
  );

  it.each([
    [{}, PESAN_PROFIL.KOSONG],
    [null, PESAN_PROFIL.BODY_TIDAK_VALID],
    [[], PESAN_PROFIL.BODY_TIDAK_VALID],
    ["nama", PESAN_PROFIL.BODY_TIDAK_VALID],
    [{ nama: "" }, "Nama wajib diisi."],
    [{ nama: "   " }, "Nama wajib diisi."],
    [{ nama: 5 }, "Nama wajib diisi."],
    [{ nama: "Pemain\u0000Baru" }, "Nama tidak valid."],
    [{ nama: "x".repeat(101) }, "Nama maksimal 100 karakter."],
    [{ email: "bukan-email" }, "Email tidak valid."],
    [{ posisiDefault: "ST" }, "Posisi harus GK, DEF, MID, atau FW."],
    [{ posisiDefault: null }, "Posisi harus GK, DEF, MID, atau FW."],
  ])("invalid body %j -> 400", (body, pesan) => {
    let err;
    try {
      dataUbahProfilSaya(body);
    } catch (e) {
      err = e;
    }
    expect(err.status).toBe(400);
    expect(err.message).toBe(pesan);
  });
});

describe("ubahProfilSaya", () => {
  it("updates only the account's own player and returns the fresh profile", async () => {
    const prisma = fakePrisma();
    const profil = await ubahProfilSaya({ id: 9, playerId: 4 }, { nama: "Pemain Baru", posisiDefault: "FW" }, { prisma });
    expect(prisma.player.update).toHaveBeenCalledTimes(1);
    expect(prisma.player.update.mock.calls[0][0]).toEqual({ where: { id: 4 }, data: { nama: "Pemain Baru", posisiDefault: "FW" } });
    expect(profil).toMatchObject({ id: 4, nama: "Pemain Baru", posisiDefault: "FW", noHp: "080000000004", skillPot: 2 });
  });

  it("account without a linked player -> 404, nothing written", async () => {
    const prisma = fakePrisma();
    await expectError(ubahProfilSaya({ id: 9, playerId: null }, { nama: "X Baru" }, { prisma }), 404, PESAN_PROFIL.TIDAK_TERHUBUNG);
    await expectError(ubahProfilSaya({ id: 9, playerId: 77 }, { nama: "X Baru" }, { prisma }), 404, PESAN_PROFIL.TIDAK_TERHUBUNG);
    expect(prisma.player.update).not.toHaveBeenCalled();
  });

  it("inactive player -> 403, nothing written", async () => {
    const prisma = fakePrisma({ id: 4, nama: "Pemain Dummy", isActive: false });
    await expectError(ubahProfilSaya({ id: 9, playerId: 4 }, { nama: "X Baru" }, { prisma }), 403, PESAN_PROFIL.NONAKTIF);
    expect(prisma.player.update).not.toHaveBeenCalled();
  });

  it("invalid body is refused before any DB access", async () => {
    const prisma = fakePrisma();
    await expectError(ubahProfilSaya({ id: 9, playerId: 4 }, { skillPot: 5 }, { prisma }), 400);
    expect(prisma.player.findUnique).not.toHaveBeenCalled();
    expect(prisma.player.update).not.toHaveBeenCalled();
  });
});
