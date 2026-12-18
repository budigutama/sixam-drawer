// Tes logika murni tabel pemain (frontend/src/tabelPemain.js) dan helper tanggal WIB
// (frontend/src/format.js). Data dummy, bukan pemain asli.
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  URUTAN_POSISI,
  normalisasiCari,
  pembanding,
  saringDanUrutPemain,
} from "../../frontend/src/tabelPemain.js";
import { isoKeTanggalWib, hariIniWib } from "../../frontend/src/format.js";

const p = (id, nama, posisiDefault, skillPot) => ({ id, nama, posisiDefault, skillPot });

const DATA = [
  p(1, "Budi Dummy", "MID", 2),
  p(2, "andi dummy", "FW", 1),
  p(3, "José Contoh", "GK", 3),
  p(4, "Citra Uji", "DEF", 1),
  p(5, "Eko Tanpa Posisi", null, null),
  p(6, "Dedi Aneh", "XYZ", 2),
];
const nama = (arr) => arr.map((x) => x.nama);

describe("tabelPemain: normalisasiCari", () => {
  it("abaikan aksen, huruf besar/kecil, dan spasi tepi; null -> string kosong", () => {
    expect(normalisasiCari("  JOSÉ ")).toBe("jose");
    expect(normalisasiCari("Ćitra")).toBe("citra");
    expect(normalisasiCari(null)).toBe("");
    expect(normalisasiCari(undefined)).toBe("");
    expect(normalisasiCari(12)).toBe("12");
  });
});

describe("tabelPemain: saringDanUrutPemain", () => {
  it("cari tanpa aksen menemukan nama beraksen, dan sebaliknya", () => {
    expect(nama(saringDanUrutPemain(DATA, "jose", { kolom: "nama" }))).toEqual(["José Contoh"]);
    expect(nama(saringDanUrutPemain(DATA, "JOSÉ", { kolom: "nama" }))).toEqual(["José Contoh"]);
  });

  it("cari tidak peka huruf besar/kecil; kosong/spasi = semua", () => {
    expect(nama(saringDanUrutPemain(DATA, "DUMMY", { kolom: "nama" }))).toEqual(["andi dummy", "Budi Dummy"]);
    expect(saringDanUrutPemain(DATA, "   ", { kolom: "nama" })).toHaveLength(DATA.length);
    expect(saringDanUrutPemain(DATA, "", undefined)).toHaveLength(DATA.length);
    expect(saringDanUrutPemain(DATA, "tidak-ada", { kolom: "nama" })).toEqual([]);
  });

  it("urut nama naik/turun tanpa peduli huruf besar/kecil", () => {
    expect(nama(saringDanUrutPemain(DATA, "", { kolom: "nama", arah: "asc" }))).toEqual([
      "andi dummy", "Budi Dummy", "Citra Uji", "Dedi Aneh", "Eko Tanpa Posisi", "José Contoh",
    ]);
    expect(nama(saringDanUrutPemain(DATA, "", { kolom: "nama", arah: "desc" }))[0]).toBe("José Contoh");
  });

  it("urut posisi GK < DEF < MID < FW, posisi kosong/tak dikenal di akhir (urut nama)", () => {
    const naik = nama(saringDanUrutPemain(DATA, "", { kolom: "posisi", arah: "asc" }));
    expect(naik).toEqual(["José Contoh", "Citra Uji", "Budi Dummy", "andi dummy", "Dedi Aneh", "Eko Tanpa Posisi"]);
    const turun = nama(saringDanUrutPemain(DATA, "", { kolom: "posisi", arah: "desc" }));
    expect(turun).toEqual(["andi dummy", "Budi Dummy", "Citra Uji", "José Contoh", "Dedi Aneh", "Eko Tanpa Posisi"]);
    expect(Object.keys(URUTAN_POSISI)).toEqual(["GK", "DEF", "MID", "FW"]);
  });

  it("urut pot numerik; seri diurutkan nama naik; pot kosong di akhir pada kedua arah", () => {
    const naik = nama(saringDanUrutPemain(DATA, "", { kolom: "pot", arah: "asc" }));
    expect(naik).toEqual(["andi dummy", "Citra Uji", "Budi Dummy", "Dedi Aneh", "José Contoh", "Eko Tanpa Posisi"]);
    const turun = nama(saringDanUrutPemain(DATA, "", { kolom: "pot", arah: "desc" }));
    expect(turun).toEqual(["José Contoh", "Budi Dummy", "Dedi Aneh", "andi dummy", "Citra Uji", "Eko Tanpa Posisi"]);
  });

  it("pot berupa string angka diurutkan numerik, bukan abjad", () => {
    const data = [p(1, "A", "MID", "10"), p(2, "B", "MID", "9"), p(3, "C", "MID", "abc")];
    expect(nama(saringDanUrutPemain(data, "", { kolom: "pot" }))).toEqual(["B", "A", "C"]);
  });

  it("tidak memutasi larik asli maupun urutannya", () => {
    const asli = DATA.map((x) => ({ ...x }));
    const salinan = [...DATA];
    const hasil = saringDanUrutPemain(DATA, "", { kolom: "pot", arah: "desc" });
    expect(hasil).not.toBe(DATA);
    expect(DATA).toEqual(salinan);
    expect(DATA).toEqual(asli);
  });

  it("aman untuk input null/bukan larik dan item null atau tanpa nama", () => {
    expect(saringDanUrutPemain(null, "x", { kolom: "nama" })).toEqual([]);
    expect(saringDanUrutPemain(undefined)).toEqual([]);
    expect(saringDanUrutPemain("bukan larik")).toEqual([]);
    const data = [null, p(1, null, "GK", 1), undefined, p(2, "Zaki", "GK", 1)];
    const hasil = saringDanUrutPemain(data, "", { kolom: "posisi" });
    expect(hasil.map((x) => x.id)).toEqual([1, 2]);
    expect(saringDanUrutPemain(data, "zak", { kolom: "nama" }).map((x) => x.id)).toEqual([2]);
  });

  it("kolom tak dikenal jatuh ke urut nama", () => {
    expect(nama(saringDanUrutPemain(DATA, "", { kolom: "noHp" }))[0]).toBe("andi dummy");
    expect(typeof pembanding("apa saja")).toBe("function");
  });
});

describe("format: tanggal WIB", () => {
  afterEach(() => vi.useRealTimers());

  it("isoKeTanggalWib memakai zona WIB (+07:00), bukan UTC", () => {
    expect(isoKeTanggalWib("2026-12-17T18:30:00Z")).toBe("2026-12-18"); // 01.30 WIB
    expect(isoKeTanggalWib("2026-12-17T16:59:59Z")).toBe("2026-12-17"); // 23.59 WIB
    expect(isoKeTanggalWib("2026-12-18T00:00:00+07:00")).toBe("2026-12-18");
  });

  it("isoKeTanggalWib mengembalikan string kosong untuk nilai kosong/tidak valid (tanpa RangeError)", () => {
    for (const v of [null, undefined, "", "bukan tanggal", NaN]) {
      expect(() => isoKeTanggalWib(v)).not.toThrow();
      expect(isoKeTanggalWib(v)).toBe("");
    }
  });

  it("hariIniWib sebelum 07.00 WIB tetap tanggal hari ini menurut WIB", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T20:00:00Z")); // 18 Des 03.00 WIB
    expect(hariIniWib()).toBe("2026-12-18");
  });
});
