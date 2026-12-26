/**
 * Klasemen (standings) antar tim: hitungKlasemen di pertandinganService.
 * Menang 3, seri 1, kalah 0. Poin sama: head-to-head, lalu gol dicetak.
 * Tanpa database.
 */
import { describe, it, expect } from "vitest";
import pertandinganService from "../services/pertandinganService";

const { hitungKlasemen } = pertandinganService;

const TIM3 = [
  { teamNumber: 1, teamColor: "Merah" },
  { teamNumber: 2, teamColor: "Kuning" },
  { teamNumber: 3, teamColor: "Putih" },
];

function m(timA, timB, skorA, skorB, status = "selesai") {
  return { timA, timB, skorA, skorB, status };
}

function urutan(klasemen) {
  return klasemen.map((r) => r.teamNumber);
}

describe("hitungKlasemen", () => {
  it("tanpa pertandingan: semua tim nol, urut nomor tim", () => {
    const k = hitungKlasemen(TIM3, []);
    expect(urutan(k)).toEqual([1, 2, 3]);
    expect(k[0]).toEqual({
      peringkat: 1,
      teamNumber: 1,
      teamColor: "Merah",
      main: 0,
      menang: 0,
      seri: 0,
      kalah: 0,
      golDicetak: 0,
      golKebobolan: 0,
      selisihGol: 0,
      poin: 0,
    });
    expect(k.map((r) => r.peringkat)).toEqual([1, 2, 3]);
  });

  it("menang 3, seri 1, kalah 0, dengan gol dan selisih gol", () => {
    const k = hitungKlasemen(TIM3, [m(1, 2, 2, 0), m(2, 3, 1, 1), m(3, 1, 0, 1)]);
    const t1 = k.find((r) => r.teamNumber === 1);
    const t2 = k.find((r) => r.teamNumber === 2);
    const t3 = k.find((r) => r.teamNumber === 3);
    expect(t1).toMatchObject({ main: 2, menang: 2, seri: 0, kalah: 0, golDicetak: 3, golKebobolan: 0, selisihGol: 3, poin: 6 });
    expect(t2).toMatchObject({ main: 2, menang: 0, seri: 1, kalah: 1, golDicetak: 1, golKebobolan: 3, selisihGol: -2, poin: 1 });
    expect(t3).toMatchObject({ main: 2, menang: 0, seri: 1, kalah: 1, golDicetak: 1, golKebobolan: 2, selisihGol: -1, poin: 1 });
    expect(k[0].teamNumber).toBe(1);
  });

  it("hanya pertandingan berstatus selesai yang dihitung", () => {
    const k = hitungKlasemen(TIM3, [m(1, 2, 3, 0, "terjadwal"), m(2, 3, 0, 0, "terjadwal")]);
    expect(k.every((r) => r.main === 0 && r.poin === 0)).toBe(true);
  });

  it("poin sama dua tim: head-to-head menang di atas walau gol dicetak lebih sedikit", () => {
    // T1 1-0 T2, T2 5-0 T3, T1 0-0 T3, T2 0-0 T3. T1: 4 poin, gol 1. T2: 4 poin, gol 5. T3: 2.
    const k = hitungKlasemen(TIM3, [m(1, 2, 1, 0), m(2, 3, 5, 0), m(1, 3, 0, 0), m(2, 3, 0, 0)]);
    expect(k.map((r) => r.poin)).toEqual([4, 4, 2]);
    expect(k[1].golDicetak).toBeGreaterThan(k[0].golDicetak);
    expect(urutan(k)).toEqual([1, 2, 3]);
  });

  it("poin sama dua tim, head-to-head seri: lanjut ke gol dicetak", () => {
    const k = hitungKlasemen(TIM3, [m(1, 2, 2, 2), m(1, 3, 1, 0), m(2, 3, 3, 0)]);
    // T1: S + M = 4, gol 3. T2: S + M = 4, gol 5.
    expect(urutan(k)).toEqual([2, 1, 3]);
  });

  it("tiga tim poin sama: mini klasemen head-to-head, lalu gol dicetak", () => {
    // Siklus: T1 1-0 T2, T2 5-0 T3, T3 1-0 T1. H2H poin sama (3), SG H2H: T2 +4, T1 0, T3 -4.
    const k = hitungKlasemen(TIM3, [m(1, 2, 1, 0), m(2, 3, 5, 0), m(3, 1, 1, 0)]);
    expect(urutan(k)).toEqual([2, 1, 3]);
  });

  it("head-to-head dan gol dicetak sama: lanjut selisih gol, lalu nomor tim", () => {
    // T1 dan T2 seri 1-1; T1 menang 1-0 atas T3, T2 menang 1-0 atas T3 -> semua sama.
    const k = hitungKlasemen(TIM3, [m(1, 2, 1, 1), m(1, 3, 1, 0), m(2, 3, 1, 0)]);
    expect(urutan(k)).toEqual([1, 2, 3]);
  });

  it("head-to-head hanya memakai pertandingan antar tim yang poinnya sama", () => {
    // T1 dan T2 sama 6 poin; H2H T2 menang 2-1 atas T1; T1 lebih banyak gol total.
    const empat = [...TIM3, { teamNumber: 4, teamColor: "Hitam" }];
    const k = hitungKlasemen(empat, [
      m(1, 2, 1, 2),
      m(1, 3, 9, 0),
      m(1, 4, 9, 0),
      m(2, 3, 1, 0),
      m(2, 4, 0, 1),
      m(3, 4, 0, 0),
    ]);
    expect(k[0].teamNumber).toBe(2);
    expect(k[1].teamNumber).toBe(1);
    expect(k[0].poin).toBe(6);
    expect(k[1].poin).toBe(6);
  });

  it("dua putaran: pertemuan kedua ikut dihitung di head-to-head", () => {
    const k = hitungKlasemen(TIM3.slice(0, 2), [m(1, 2, 1, 0), m(2, 1, 3, 0)]);
    expect(k.map((r) => r.poin)).toEqual([3, 3]);
    expect(urutan(k)).toEqual([2, 1]);
  });

  it("mengabaikan data rusak dan menambah tim yang tidak ada di daftar tim", () => {
    const k = hitungKlasemen(TIM3.slice(0, 1), [
      m(1, 1, 2, 0),
      { timA: 1, timB: 2, skorA: -1, skorB: 0, status: "selesai" },
      null,
      m(1, 5, 0, 2),
    ]);
    expect(urutan(k)).toEqual([5, 1]);
    expect(k[0]).toMatchObject({ teamColor: null, poin: 3, main: 1 });
  });

  it("input kosong", () => {
    expect(hitungKlasemen(undefined, undefined)).toEqual([]);
  });
});
