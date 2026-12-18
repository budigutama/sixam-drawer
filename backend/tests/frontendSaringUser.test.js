// Tes saring user di halaman Kelola User (frontend/src/saringUser.js). Data dummy.
import { describe, it, expect } from "vitest";
import { saringUser } from "../../frontend/src/saringUser.js";

const USERS = [
  { id: 1, username: "admin.uji", player: null },
  { id: 2, username: "budi_dummy", player: { id: 10, nama: "Budi Dummy" } },
  { id: 3, username: "akun3", player: { id: 11, nama: "José Contoh" } },
  { id: 4, username: "citra", playerId: 12 },
];
const ids = (arr) => arr.map((u) => u.id);

describe("saringUser", () => {
  it("cocok pada username, tidak peka huruf besar/kecil", () => {
    expect(ids(saringUser(USERS, "ADMIN"))).toEqual([1]);
    expect(ids(saringUser(USERS, "dummy"))).toEqual([2]);
  });

  it("cocok pada nama pemain terhubung, mengabaikan aksen", () => {
    expect(ids(saringUser(USERS, "jose"))).toEqual([3]);
    expect(ids(saringUser(USERS, "CONTOH"))).toEqual([3]);
  });

  it("kata kunci kosong/spasi/null menampilkan semua dengan urutan tetap", () => {
    for (const k of ["", "   ", null, undefined]) expect(ids(saringUser(USERS, k))).toEqual([1, 2, 3, 4]);
  });

  it("tidak ada yang cocok -> larik kosong", () => {
    expect(saringUser(USERS, "zzz")).toEqual([]);
  });

  it("aman untuk masukan bukan larik dan item null/tanpa username", () => {
    expect(saringUser(null, "a")).toEqual([]);
    expect(saringUser(undefined, "")).toEqual([]);
    const data = [null, { id: 5 }, { id: 6, username: "eko" }];
    expect(() => saringUser(data, "eko")).not.toThrow();
    expect(ids(saringUser(data, "eko"))).toEqual([6]);
  });

  it("tidak memutasi larik asli", () => {
    const salinan = [...USERS];
    const hasil = saringUser(USERS, "");
    hasil.reverse?.();
    expect(USERS).toEqual(salinan);
  });
});
