/**
 * F5b T1: pure helpers of pertandinganService (round robin, score, kejadian
 * validation, per-player stats). No database. All names are dummy data.
 */
import { describe, it, expect } from "vitest";
import pertandinganService from "../services/pertandinganService";

const {
  buatJadwalRoundRobin,
  hitungSkor,
  validasiKejadian,
  cekBatasPertandingan,
  rekapPemain,
  MSG,
  MAX_PERTANDINGAN_PER_EVENT,
  MAX_KEJADIAN_PER_PERTANDINGAN,
} = pertandinganService;

function kunciPasangan(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function expectError(fn, message, status) {
  try {
    fn();
  } catch (err) {
    expect(err.name).toBe("ServiceError");
    expect(err.message).toBe(message);
    expect(err.status).toBe(status);
    return;
  }
  throw new Error("expected an error");
}

// ---------------------------------------------------------------------------
// Round robin
// ---------------------------------------------------------------------------

describe("buatJadwalRoundRobin", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const tim = Array.from({ length: n }, (_, i) => i + 1);
    const jumlahPasangan = (n * (n - 1)) / 2;
    const jumlahRonde = n % 2 === 0 ? n - 1 : n;

    it(`${n} tim, 1 putaran: tiap pasangan tepat sekali`, () => {
      const jadwal = buatJadwalRoundRobin(tim, 1);
      expect(jadwal).toHaveLength(jumlahPasangan);
      const hitung = new Map();
      for (const m of jadwal) {
        expect(m.putaran).toBe(1);
        expect(m.timA).not.toBe(m.timB);
        expect(tim).toContain(m.timA);
        expect(tim).toContain(m.timB);
        const k = kunciPasangan(m.timA, m.timB);
        hitung.set(k, (hitung.get(k) || 0) + 1);
      }
      expect(hitung.size).toBe(jumlahPasangan);
      for (const v of hitung.values()) expect(v).toBe(1);
    });

    it(`${n} tim: tiap tim main paling banyak sekali per ronde (ganjil = bye)`, () => {
      const jadwal = buatJadwalRoundRobin(tim, 1);
      const ronde = new Set(jadwal.map((m) => m.ronde));
      expect(ronde.size).toBe(jumlahRonde);
      for (const r of ronde) {
        const main = jadwal.filter((m) => m.ronde === r).flatMap((m) => [m.timA, m.timB]);
        expect(new Set(main).size).toBe(main.length);
        expect(main.length).toBe(n % 2 === 0 ? n : n - 1);
      }
      if (n % 2 === 1) {
        // every team gets exactly one bye
        for (const t of tim) {
          const rondeMain = new Set(jadwal.filter((m) => m.timA === t || m.timB === t).map((m) => m.ronde));
          expect(rondeMain.size).toBe(jumlahRonde - 1);
        }
      }
    });

    it(`${n} tim, 2 putaran: tiap pasangan tepat sekali per putaran, sisi ditukar`, () => {
      const jadwal = buatJadwalRoundRobin(tim, 2);
      expect(jadwal).toHaveLength(jumlahPasangan * 2);
      for (const p of [1, 2]) {
        const kunci = jadwal.filter((m) => m.putaran === p).map((m) => kunciPasangan(m.timA, m.timB));
        expect(kunci).toHaveLength(jumlahPasangan);
        expect(new Set(kunci).size).toBe(jumlahPasangan);
      }
      const p1 = jadwal.filter((m) => m.putaran === 1);
      const p2 = jadwal.filter((m) => m.putaran === 2);
      p1.forEach((m, i) => {
        expect(p2[i].timA).toBe(m.timB);
        expect(p2[i].timB).toBe(m.timA);
        expect(p2[i].ronde).toBeGreaterThan(jumlahRonde - 1);
      });
    });
  }

  it("memakai nomor tim apa adanya (tidak harus 1..n)", () => {
    const jadwal = buatJadwalRoundRobin([3, 7, 9], 1);
    const semua = new Set(jadwal.flatMap((m) => [m.timA, m.timB]));
    expect([...semua].sort()).toEqual([3, 7, 9]);
    expect(jadwal).toHaveLength(3);
  });

  it("menerima putaran dalam bentuk string", () => {
    expect(buatJadwalRoundRobin([1, 2], "2")).toHaveLength(2);
  });

  it("menolak input tidak valid", () => {
    expectError(() => buatJadwalRoundRobin([1], 1), MSG.TEAMS_INVALID, 400);
    expectError(() => buatJadwalRoundRobin([1, 1], 1), MSG.TEAMS_INVALID, 400);
    expectError(() => buatJadwalRoundRobin([1, 0], 1), MSG.TEAMS_INVALID, 400);
    expectError(() => buatJadwalRoundRobin([1, 2.5], 1), MSG.TEAMS_INVALID, 400);
    expectError(() => buatJadwalRoundRobin("1,2", 1), MSG.TEAMS_INVALID, 400);
    expectError(() => buatJadwalRoundRobin([1, 2], 3), MSG.PUTARAN_INVALID, 400);
    expectError(() => buatJadwalRoundRobin([1, 2], 0), MSG.PUTARAN_INVALID, 400);
  });
});

// ---------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------

describe("hitungSkor", () => {
  const match = { timA: 1, timB: 2 };

  it("0-0 tanpa kejadian", () => {
    expect(hitungSkor(match, [])).toEqual({ timA: 1, timB: 2, skorA: 0, skorB: 0 });
  });

  it("menghitung gol biasa, gol bunuh diri, dan gol tanpa pencetak; kartu diabaikan", () => {
    const kejadian = [
      { jenis: "gol", tim: 1, playerId: 11, bunuhDiri: false },
      { jenis: "gol", tim: 1, playerId: null, bunuhDiri: false }, // unknown scorer
      { jenis: "gol", tim: 2, playerId: 12, bunuhDiri: true }, // own goal by team 1 player, counts for 2
      { jenis: "kartu_kuning", tim: 1, playerId: 11 },
      { jenis: "kartu_merah", tim: 2, playerId: 21 },
      { jenis: "gol", tim: 5, playerId: 99 }, // not in this match: ignored
    ];
    expect(hitungSkor(match, kejadian)).toEqual({ timA: 1, timB: 2, skorA: 2, skorB: 1 });
  });
});

// ---------------------------------------------------------------------------
// Kejadian validation
// ---------------------------------------------------------------------------

describe("validasiKejadian", () => {
  // Team 1: 11, 12. Team 2: 21, 22. Team 3 (other match): 31.
  const timPemain = new Map([
    [11, 1],
    [12, 1],
    [21, 2],
    [22, 2],
    [31, 3],
  ]);
  const konteks = { pertandingan: { timA: 1, timB: 2 }, timPemain };

  it("gol lengkap dinormalisasi", () => {
    expect(
      validasiKejadian({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, menit: 34 }, konteks),
    ).toEqual({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, bunuhDiri: false, menit: 34 });
  });

  it("gol tanpa pencetak diterima", () => {
    expect(validasiKejadian({ jenis: "gol", tim: 2 }, konteks)).toEqual({
      jenis: "gol",
      tim: 2,
      playerId: null,
      assistPlayerId: null,
      bunuhDiri: false,
      menit: null,
    });
  });

  it("menerima angka dalam bentuk string", () => {
    expect(validasiKejadian({ jenis: "gol", tim: "1", playerId: "11", menit: "0" }, konteks)).toMatchObject({
      tim: 1,
      playerId: 11,
      menit: 0,
    });
  });

  it("gol bunuh diri: pemain dari tim lawan diterima", () => {
    expect(validasiKejadian({ jenis: "gol", tim: 2, playerId: 11, bunuhDiri: true }, konteks)).toMatchObject({
      tim: 2,
      playerId: 11,
      bunuhDiri: true,
    });
  });

  it("gol bunuh diri: pemain dari tim sendiri ditolak", () => {
    expectError(
      () => validasiKejadian({ jenis: "gol", tim: 2, playerId: 21, bunuhDiri: true }, konteks),
      MSG.OWN_GOAL_WRONG_TEAM,
      400,
    );
  });

  it("gol bunuh diri dengan assist ditolak", () => {
    expectError(
      () => validasiKejadian({ jenis: "gol", tim: 2, playerId: 11, assistPlayerId: 22, bunuhDiri: true }, konteks),
      MSG.BUNUH_DIRI_NO_ASSIST,
      400,
    );
  });

  it("gol bunuh diri tanpa pemain ditolak", () => {
    expectError(() => validasiKejadian({ jenis: "gol", tim: 2, bunuhDiri: true }, konteks), MSG.BUNUH_DIRI_NEEDS_PLAYER, 400);
  });

  it("assist sama dengan pencetak ditolak", () => {
    expectError(
      () => validasiKejadian({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 11 }, konteks),
      MSG.ASSIST_SAME_AS_SCORER,
      400,
    );
  });

  it("assist tanpa pencetak ditolak", () => {
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1, assistPlayerId: 12 }, konteks), MSG.ASSIST_NEEDS_SCORER, 400);
  });

  it("assist dari tim lain ditolak", () => {
    expectError(
      () => validasiKejadian({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 21 }, konteks),
      MSG.ASSIST_WRONG_TEAM,
      400,
    );
    expectError(
      () => validasiKejadian({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 999 }, konteks),
      MSG.ASSIST_NOT_IN_EVENT,
      400,
    );
  });

  it("pemain bukan anggota tim yang dicatat ditolak", () => {
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1, playerId: 21 }, konteks), MSG.PLAYER_WRONG_TEAM, 400);
    expectError(() => validasiKejadian({ jenis: "kartu_kuning", tim: 2, playerId: 12 }, konteks), MSG.PLAYER_WRONG_TEAM, 400);
  });

  it("pemain yang tidak punya tim di event ditolak", () => {
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1, playerId: 999 }, konteks), MSG.PLAYER_NOT_IN_EVENT, 400);
  });

  it("kartu tanpa pemain ditolak", () => {
    expectError(() => validasiKejadian({ jenis: "kartu_kuning", tim: 1 }, konteks), MSG.KARTU_NEEDS_PLAYER, 400);
    expectError(() => validasiKejadian({ jenis: "kartu_merah", tim: 1, playerId: null }, konteks), MSG.KARTU_NEEDS_PLAYER, 400);
  });

  it("kartu dengan assist atau bunuh diri ditolak", () => {
    expectError(
      () => validasiKejadian({ jenis: "kartu_kuning", tim: 1, playerId: 11, assistPlayerId: 12 }, konteks),
      MSG.ASSIST_ONLY_GOAL,
      400,
    );
    expectError(
      () => validasiKejadian({ jenis: "kartu_merah", tim: 1, playerId: 11, bunuhDiri: true }, konteks),
      MSG.BUNUH_DIRI_ONLY_GOAL,
      400,
    );
  });

  it("kartu valid diterima", () => {
    expect(validasiKejadian({ jenis: "kartu_merah", tim: 2, playerId: 22, menit: 88 }, konteks)).toMatchObject({
      jenis: "kartu_merah",
      tim: 2,
      playerId: 22,
    });
  });

  it("tim yang bukan bagian pertandingan ditolak (termasuk pemainnya)", () => {
    expectError(() => validasiKejadian({ jenis: "gol", tim: 3, playerId: 31 }, konteks), MSG.TIM_NOT_IN_MATCH, 400);
  });

  it("jenis, tim, id, dan bunuhDiri yang tidak valid ditolak", () => {
    expectError(() => validasiKejadian({ jenis: "penalti", tim: 1 }, konteks), MSG.JENIS_INVALID, 400);
    expectError(() => validasiKejadian({ jenis: "gol" }, konteks), MSG.TIM_INVALID, 400);
    expectError(() => validasiKejadian({ jenis: "gol", tim: 0 }, konteks), MSG.TIM_INVALID, 400);
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1, playerId: -1 }, konteks), MSG.PLAYER_ID_INVALID, 400);
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1, playerId: 1.5 }, konteks), MSG.PLAYER_ID_INVALID, 400);
    expectError(
      () => validasiKejadian({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: "x" }, konteks),
      MSG.ASSIST_ID_INVALID,
      400,
    );
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1, bunuhDiri: "ya" }, konteks), MSG.BUNUH_DIRI_INVALID, 400);
    expectError(() => validasiKejadian(null, konteks), MSG.BODY_INVALID, 400);
    expectError(() => validasiKejadian([], konteks), MSG.BODY_INVALID, 400);
  });

  it("menit di luar batas ditolak; batas 0 dan 200 diterima", () => {
    for (const menit of [-1, 201, 12.5, "abc", true]) {
      expectError(() => validasiKejadian({ jenis: "gol", tim: 1, menit }, konteks), MSG.MENIT_INVALID, 400);
    }
    expect(validasiKejadian({ jenis: "gol", tim: 1, menit: 0 }, konteks).menit).toBe(0);
    expect(validasiKejadian({ jenis: "gol", tim: 1, menit: 200 }, konteks).menit).toBe(200);
  });

  describe("kehadiran (A9)", () => {
    const hadirMap = new Map([
      [11, true],
      [12, false],
      [21, null],
      [22, true],
    ]);

    it("hadir=false setelah konfirmasi ditolak sebagai pencetak, assist, dan penerima kartu", () => {
      const k = { ...konteks, hadirMap, kehadiranDikonfirmasi: true };
      expectError(() => validasiKejadian({ jenis: "gol", tim: 1, playerId: 12 }, k), MSG.PLAYER_ABSENT, 400);
      expectError(
        () => validasiKejadian({ jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12 }, k),
        MSG.ASSIST_ABSENT,
        400,
      );
      expectError(() => validasiKejadian({ jenis: "kartu_kuning", tim: 1, playerId: 12 }, k), MSG.PLAYER_ABSENT, 400);
      expectError(
        () => validasiKejadian({ jenis: "gol", tim: 2, playerId: 12, bunuhDiri: true }, k),
        MSG.PLAYER_ABSENT,
        400,
      );
    });

    it("hadir=true atau null setelah konfirmasi diterima", () => {
      const k = { ...konteks, hadirMap, kehadiranDikonfirmasi: true };
      expect(validasiKejadian({ jenis: "gol", tim: 1, playerId: 11 }, k).playerId).toBe(11);
      expect(validasiKejadian({ jenis: "gol", tim: 2, playerId: 21, assistPlayerId: 22 }, k).playerId).toBe(21);
    });

    it("hadir=false sebelum konfirmasi tidak ditolak", () => {
      const k = { ...konteks, hadirMap, kehadiranDikonfirmasi: false };
      expect(validasiKejadian({ jenis: "gol", tim: 1, playerId: 12 }, k).playerId).toBe(12);
    });
  });

  it("batas kejadian per pertandingan (A12) -> 409", () => {
    const penuh = { ...konteks, jumlahKejadian: MAX_KEJADIAN_PER_PERTANDINGAN };
    expectError(() => validasiKejadian({ jenis: "gol", tim: 1 }, penuh), MSG.TOO_MANY_KEJADIAN, 409);
    const hampir = { ...konteks, jumlahKejadian: MAX_KEJADIAN_PER_PERTANDINGAN - 1 };
    expect(validasiKejadian({ jenis: "gol", tim: 1 }, hampir).tim).toBe(1);
  });
});

describe("cekBatasPertandingan", () => {
  it("menerima sampai batas, menolak di atas batas dengan 409", () => {
    expect(() => cekBatasPertandingan(MAX_PERTANDINGAN_PER_EVENT - 1, 1)).not.toThrow();
    expect(() => cekBatasPertandingan(0, MAX_PERTANDINGAN_PER_EVENT)).not.toThrow();
    expectError(() => cekBatasPertandingan(MAX_PERTANDINGAN_PER_EVENT, 1), MSG.TOO_MANY_MATCHES, 409);
    expectError(() => cekBatasPertandingan(40, 20), MSG.TOO_MANY_MATCHES, 409);
  });
});

// ---------------------------------------------------------------------------
// Per-player stats
// ---------------------------------------------------------------------------

describe("rekapPemain", () => {
  const pemain = [
    { id: 11, nama: "Pemain Satu" },
    { id: 12, nama: "Pemain Dua" },
    { id: 21, nama: "Pemain Tiga" },
  ];

  it("menghitung gol, assist, kartu; gol bunuh diri tidak dihitung sebagai gol", () => {
    const kejadian = [
      { jenis: "gol", tim: 1, playerId: 11, assistPlayerId: 12, bunuhDiri: false },
      { jenis: "gol", tim: 1, playerId: 11, assistPlayerId: null, bunuhDiri: false },
      { jenis: "gol", tim: 1, playerId: 21, assistPlayerId: null, bunuhDiri: true },
      { jenis: "gol", tim: 2, playerId: null, assistPlayerId: null, bunuhDiri: false },
      { jenis: "kartu_kuning", tim: 1, playerId: 12 },
      { jenis: "kartu_kuning", tim: 1, playerId: 12 },
      { jenis: "kartu_merah", tim: 2, playerId: 21 },
      { jenis: "gol", tim: 2, playerId: 999, bunuhDiri: false }, // not in list: ignored
    ];
    expect(rekapPemain(kejadian, pemain)).toEqual([
      { playerId: 11, nama: "Pemain Satu", gol: 2, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0 },
      { playerId: 12, nama: "Pemain Dua", gol: 0, assist: 1, golBunuhDiri: 0, kartuKuning: 2, kartuMerah: 0 },
      { playerId: 21, nama: "Pemain Tiga", gol: 0, assist: 0, golBunuhDiri: 1, kartuKuning: 0, kartuMerah: 1 },
    ]);
  });

  it("pemain tanpa kejadian tetap muncul dengan nol", () => {
    expect(rekapPemain([], [{ id: 1, nama: "Pemain Uji" }])).toEqual([
      { playerId: 1, nama: "Pemain Uji", gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0 },
    ]);
  });
});
