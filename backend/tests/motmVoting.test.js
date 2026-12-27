/**
 * MOTM voting (services/motmVotingService.js): pure tally helpers and the DB
 * functions against an in-memory fake. All names are dummy data.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import motmVotingService from "../services/motmVotingService";

const { hitungPerolehan, pemainLayak, statusVoting, alasanTidakBolehMemilih, STATUS_VOTING, ALASAN, MSG } =
  motmVotingService;

const NOW = new Date("2026-12-27T12:00:00.000Z");
const ADMIN = { id: 1, role: "admin", playerId: null };
const member = (playerId) => ({ id: 100 + playerId, role: "user", playerId });

// ---------------------------------------------------------------------------
// Pure
// ---------------------------------------------------------------------------

describe("hitungPerolehan", () => {
  const layak = new Set([1, 2, 3, 4]);

  it("counts valid votes, sorted by votes then playerId", () => {
    const r = hitungPerolehan(
      [
        { pemilihPlayerId: 1, playerId: 3 },
        { pemilihPlayerId: 2, playerId: 3 },
        { pemilihPlayerId: 3, playerId: 2 },
        { pemilihPlayerId: 4, playerId: 1 },
      ],
      layak,
    );
    expect(r.perolehan).toEqual([
      { playerId: 3, suara: 2 },
      { playerId: 1, suara: 1 },
      { playerId: 2, suara: 1 },
    ]);
    expect(r.jumlahSuara).toBe(4);
    expect(r.teratas).toEqual([3]);
  });

  it("ignores votes from or for players no longer eligible, and self votes", () => {
    const r = hitungPerolehan(
      [
        { pemilihPlayerId: 9, playerId: 1 },
        { pemilihPlayerId: 1, playerId: 9 },
        { pemilihPlayerId: 2, playerId: 2 },
        null,
        { pemilihPlayerId: 3, playerId: 1 },
      ],
      layak,
    );
    expect(r.perolehan).toEqual([{ playerId: 1, suara: 1 }]);
    expect(r.jumlahSuara).toBe(1);
  });

  it("tie: every player with the most votes is in teratas", () => {
    const r = hitungPerolehan(
      [
        { pemilihPlayerId: 1, playerId: 2 },
        { pemilihPlayerId: 2, playerId: 1 },
      ],
      layak,
    );
    expect(r.teratas).toEqual([1, 2]);
  });

  it("no votes: empty", () => {
    expect(hitungPerolehan([], layak)).toEqual({ perolehan: [], jumlahSuara: 0, teratas: [] });
    expect(hitungPerolehan(undefined, layak).teratas).toEqual([]);
  });
});

describe("pemainLayak / statusVoting / alasanTidakBolehMemilih", () => {
  const timPemain = new Map([
    [1, 1],
    [2, 1],
    [3, 2],
  ]);
  const hadir = new Map([
    [1, true],
    [2, false],
    [3, null],
  ]);

  it("absent players drop out only after attendance is confirmed", () => {
    expect([...pemainLayak(timPemain, hadir, false)]).toEqual([1, 2, 3]);
    expect([...pemainLayak(timPemain, hadir, true)]).toEqual([1, 3]);
  });

  it("status: closed when a MOTM exists, open on/after the event date with teams", () => {
    const ev = { status: "closed", tglEvent: "2026-12-27T00:00:00.000Z" };
    expect(statusVoting(ev, NOW, { adaTim: true, adaMotm: false })).toBe(STATUS_VOTING.DIBUKA);
    expect(statusVoting(ev, NOW, { adaTim: true, adaMotm: true })).toBe(STATUS_VOTING.DITUTUP);
    expect(statusVoting(ev, NOW, { adaTim: false, adaMotm: false })).toBe(STATUS_VOTING.BELUM_DIBUKA);
    expect(statusVoting({ ...ev, tglEvent: "2026-12-28T00:00:00.000Z" }, NOW, { adaTim: true, adaMotm: false })).toBe(
      STATUS_VOTING.BELUM_DIBUKA,
    );
    expect(statusVoting({ ...ev, status: "open" }, NOW, { adaTim: true, adaMotm: false })).toBe(STATUS_VOTING.BELUM_DIBUKA);
  });

  it("reason a viewer cannot vote", () => {
    const layak = pemainLayak(timPemain, hadir, true);
    expect(alasanTidakBolehMemilih(STATUS_VOTING.DIBUKA, 1, timPemain, layak)).toBeNull();
    expect(alasanTidakBolehMemilih(STATUS_VOTING.DIBUKA, 2, timPemain, layak)).toBe(ALASAN.TIDAK_HADIR);
    expect(alasanTidakBolehMemilih(STATUS_VOTING.DIBUKA, 9, timPemain, layak)).toBe(ALASAN.BUKAN_PESERTA);
    expect(alasanTidakBolehMemilih(STATUS_VOTING.DITUTUP, 1, timPemain, layak)).toBe(ALASAN.DITUTUP);
    expect(alasanTidakBolehMemilih(STATUS_VOTING.BELUM_DIBUKA, 1, timPemain, layak)).toBe(ALASAN.BELUM_DIBUKA);
  });
});

// ---------------------------------------------------------------------------
// DB (in-memory fake)
// ---------------------------------------------------------------------------

function makeDb({ event, tim = [], hadir = {}, motm = null, suara = [] } = {}) {
  const state = {
    event,
    tim: tim.map(([playerId, teamNumber]) => ({ playerId, teamNumber, teamColor: `Warna${teamNumber}` })),
    hadir,
    motm,
    suara: suara.map((s, i) => ({ id: i + 1, updatedAt: NOW, ...s })),
    log: [],
  };
  const prisma = {
    $transaction: vi.fn(async (fn) => fn(prisma)),
    $queryRaw: vi.fn(async () => {
      state.log.push("lock");
      return [];
    }),
    event: {
      findUnique: vi.fn(async ({ where }) => (state.event && state.event.id === where.id ? { ...state.event } : null)),
    },
    teamAssignment: { findMany: vi.fn(async () => state.tim.map((t) => ({ ...t }))) },
    eventParticipant: {
      findMany: vi.fn(async () => state.tim.map((t) => ({ playerId: t.playerId, hadir: state.hadir[t.playerId] ?? null }))),
    },
    motmEvent: {
      findUnique: vi.fn(async () => (state.motm ? { ...state.motm } : null)),
      upsert: vi.fn(async ({ create }) => {
        state.motm = { playerId: create.playerId, ditetapkanOleh: create.ditetapkanOleh };
        state.log.push("motm");
        return state.motm;
      }),
    },
    motmVote: {
      findMany: vi.fn(async () => state.suara.map((s) => ({ ...s }))),
      upsert: vi.fn(async ({ where, create, update }) => {
        const k = where.eventId_pemilihPlayerId;
        const ada = state.suara.find((s) => s.pemilihPlayerId === k.pemilihPlayerId);
        if (ada) Object.assign(ada, update);
        else state.suara.push({ id: state.suara.length + 1, updatedAt: NOW, ...create });
        state.log.push("vote");
        return {};
      }),
    },
    player: {
      findMany: vi.fn(async ({ where }) => where.id.in.map((id) => ({ id, nama: `Pemain ${id}` }))),
    },
  };
  return { prisma, state, deps: { prisma, now: NOW } };
}

const PLAYED = { id: 7, judul: "Fun Football Dummy", jenis: "football", status: "closed", tglEvent: "2026-12-27T00:00:00.000Z" };
const TIM = [
  [11, 1],
  [12, 1],
  [21, 2],
  [22, 2],
];

describe("ambilVoting", () => {
  it("member sees candidates and own vote, never counts or who voted for whom", async () => {
    const { deps } = makeDb({ event: PLAYED, tim: TIM, suara: [{ pemilihPlayerId: 11, playerId: 21 }, { pemilihPlayerId: 12, playerId: 21 }] });
    const data = await motmVotingService.ambilVoting(member(11), "7", deps);
    expect(data.status).toBe("dibuka");
    expect(data.kandidat.map((k) => k.id)).toEqual([11, 12, 21, 22]);
    expect(data.saya).toEqual({ playerId: 11, bolehMemilih: true, alasan: null, pilihan: { id: 21, nama: "Pemain 21" } });
    expect(data.motm).toBeNull();
    for (const k of ["perolehan", "suara", "jumlahSuara", "teratas", "jumlahPemilihLayak"]) {
      expect(data).not.toHaveProperty(k);
    }
    expect(JSON.stringify(data)).not.toContain("noHp");
  });

  it("admin sees the tally and every vote", async () => {
    const { deps } = makeDb({ event: PLAYED, tim: TIM, suara: [{ pemilihPlayerId: 11, playerId: 21 }, { pemilihPlayerId: 12, playerId: 21 }, { pemilihPlayerId: 21, playerId: 11 }] });
    const data = await motmVotingService.ambilVoting(ADMIN, "7", deps);
    expect(data.saya).toBeNull();
    expect(data.jumlahSuara).toBe(3);
    expect(data.jumlahPemilihLayak).toBe(4);
    expect(data.perolehan[0]).toEqual({ id: 21, nama: "Pemain 21", teamNumber: 2, suara: 2 });
    expect(data.teratas).toEqual([21]);
    expect(data.suara).toHaveLength(3);
    expect(data.suara[0]).toMatchObject({ pemilih: { id: 11 }, pilihan: { id: 21 }, dihitung: true });
  });

  it("staff per capability: eo (lihatDataPesertaInternal) sees the tally; keuangan and pengurus do not", async () => {
    const suara = [{ pemilihPlayerId: 11, playerId: 21 }, { pemilihPlayerId: 12, playerId: 21 }];
    const eo = await motmVotingService.ambilVoting({ id: 3, role: "eo", playerId: null }, "7", makeDb({ event: PLAYED, tim: TIM, suara }).deps);
    expect(eo.jumlahSuara).toBe(2);
    expect(eo.suara).toHaveLength(2);
    for (const role of ["keuangan", "pengurus"]) {
      const data = await motmVotingService.ambilVoting({ id: 4, role, playerId: 11 }, "7", makeDb({ event: PLAYED, tim: TIM, suara }).deps);
      for (const k of ["perolehan", "suara", "jumlahSuara", "teratas", "jumlahPemilihLayak"]) {
        expect(data, role).not.toHaveProperty(k);
      }
      expect(data.saya).toMatchObject({ playerId: 11, pilihan: { id: 21 } });
    }
  });

  it("draft event: 404 for pengurus, visible to eo and keuangan (lihatEventDraft)", async () => {
    const draftDeps = () => makeDb({ event: { ...PLAYED, status: "draft" }, tim: TIM }).deps;
    await expect(motmVotingService.ambilVoting({ id: 5, role: "pengurus", playerId: 11 }, "7", draftDeps())).rejects.toMatchObject({ status: 404 });
    for (const role of ["eo", "keuangan"]) {
      const data = await motmVotingService.ambilVoting({ id: 6, role, playerId: null }, "7", draftDeps());
      expect(data.kandidat.length, role).toBeGreaterThan(0);
    }
  });

  it("member who is not on a team: bolehMemilih false with BUKAN_PESERTA", async () => {
    const { deps } = makeDb({ event: PLAYED, tim: TIM });
    const data = await motmVotingService.ambilVoting(member(99), "7", deps);
    expect(data.saya).toMatchObject({ bolehMemilih: false, alasan: "BUKAN_PESERTA", pilihan: null });
  });

  it("draft event is 404 for members; non-football is 400; bad id 404", async () => {
    const draft = makeDb({ event: { ...PLAYED, status: "draft" }, tim: TIM });
    await expect(motmVotingService.ambilVoting(member(11), "7", draft.deps)).rejects.toMatchObject({ status: 404 });
    const nf = makeDb({ event: { ...PLAYED, jenis: "non_football" } });
    await expect(motmVotingService.ambilVoting(member(11), "7", nf.deps)).rejects.toMatchObject({ status: 400, message: MSG.NOT_FOOTBALL });
    await expect(motmVotingService.ambilVoting(member(11), "abc", nf.deps)).rejects.toMatchObject({ status: 404 });
  });

  it("closed voting shows the MOTM to members", async () => {
    const { deps } = makeDb({ event: PLAYED, tim: TIM, motm: { playerId: 22 } });
    const data = await motmVotingService.ambilVoting(member(11), "7", deps);
    expect(data.status).toBe("ditutup");
    expect(data.motm).toEqual({ id: 22, nama: "Pemain 22" });
    expect(data.saya.alasan).toBe("DITUTUP");
  });
});

describe("pilihMotm", () => {
  let db;
  beforeEach(() => {
    db = makeDb({ event: PLAYED, tim: TIM });
  });

  it("casts a vote under the event lock, then changes it (one vote per voter)", async () => {
    await motmVotingService.pilihMotm(member(11), "7", { playerId: 21 }, db.deps);
    expect(db.state.log).toEqual(["lock", "vote"]);
    const data = await motmVotingService.pilihMotm(member(11), "7", { playerId: "22" }, db.deps);
    expect(db.state.suara).toHaveLength(1);
    expect(db.state.suara[0]).toMatchObject({ eventId: 7, pemilihPlayerId: 11, playerId: 22 });
    expect(data.saya.pilihan).toEqual({ id: 22, nama: "Pemain 22" });
  });

  it("voter comes from the account, never from the body", async () => {
    await motmVotingService.pilihMotm(member(12), "7", { playerId: 21, pemilihPlayerId: 11 }, db.deps);
    expect(db.state.suara[0].pemilihPlayerId).toBe(12);
  });

  it("self vote -> 400", async () => {
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 11 }, db.deps)).rejects.toMatchObject({ status: 400, message: MSG.SELF_VOTE });
    expect(db.state.suara).toHaveLength(0);
  });

  it("bad body or account without player -> 400", async () => {
    for (const body of [{}, { playerId: "x" }, { playerId: 0 }, { playerId: -1 }, []]) {
      await expect(motmVotingService.pilihMotm(member(11), "7", body, db.deps)).rejects.toMatchObject({ status: 400 });
    }
    await expect(motmVotingService.pilihMotm(ADMIN, "7", { playerId: 21 }, db.deps)).rejects.toMatchObject({ status: 400, message: MSG.NO_PLAYER });
  });

  it("voter not on a team -> 409; candidate not on a team -> 400", async () => {
    await expect(motmVotingService.pilihMotm(member(99), "7", { playerId: 21 }, db.deps)).rejects.toMatchObject({ status: 409, message: MSG.VOTER_NOT_PARTICIPANT });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 99 }, db.deps)).rejects.toMatchObject({ status: 400, message: MSG.CANDIDATE_INVALID });
  });

  it("after attendance is confirmed, absent voters and candidates are refused", async () => {
    const d = makeDb({ event: { ...PLAYED, kehadiranDikonfirmasiPada: NOW }, tim: TIM, hadir: { 12: false, 22: false } });
    await expect(motmVotingService.pilihMotm(member(12), "7", { playerId: 21 }, d.deps)).rejects.toMatchObject({ status: 409, message: MSG.VOTER_ABSENT });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 22 }, d.deps)).rejects.toMatchObject({ status: 400, message: MSG.CANDIDATE_INVALID });
  });

  it("before the event date, while still open, or after closing -> 409", async () => {
    const awal = makeDb({ event: { ...PLAYED, tglEvent: "2026-12-28T00:00:00.000Z" }, tim: TIM });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 21 }, awal.deps)).rejects.toMatchObject({ status: 409, message: MSG.NOT_OPEN });
    const buka = makeDb({ event: { ...PLAYED, status: "open" }, tim: TIM });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 21 }, buka.deps)).rejects.toMatchObject({ status: 409, message: MSG.NOT_OPEN });
    const tanpaTim = makeDb({ event: PLAYED });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 21 }, tanpaTim.deps)).rejects.toMatchObject({ status: 409, message: MSG.NOT_OPEN });
    const tutup = makeDb({ event: PLAYED, tim: TIM, motm: { playerId: 21 } });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 21 }, tutup.deps)).rejects.toMatchObject({ status: 409, message: MSG.CLOSED });
  });

  it("draft event -> 404 for members", async () => {
    const d = makeDb({ event: { ...PLAYED, status: "draft" }, tim: TIM });
    await expect(motmVotingService.pilihMotm(member(11), "7", { playerId: 21 }, d.deps)).rejects.toMatchObject({ status: 404 });
  });
});

describe("tutupVoting", () => {
  it("one top player -> becomes MOTM, voting closed", async () => {
    const db = makeDb({ event: PLAYED, tim: TIM, suara: [{ pemilihPlayerId: 11, playerId: 21 }, { pemilihPlayerId: 12, playerId: 21 }, { pemilihPlayerId: 21, playerId: 11 }] });
    const data = await motmVotingService.tutupVoting(ADMIN, "7", {}, db.deps);
    expect(db.state.motm).toEqual({ playerId: 21, ditetapkanOleh: 1 });
    expect(db.state.log).toEqual(["lock", "motm"]);
    expect(data.status).toBe("ditutup");
    expect(data.motm).toEqual({ id: 21, nama: "Pemain 21" });
  });

  it("tie without a choice -> 409; with a tied player -> that player; with another -> 400", async () => {
    // 21 and 11 have 2 votes each; 12 has none.
    const suara = [
      { pemilihPlayerId: 11, playerId: 21 },
      { pemilihPlayerId: 12, playerId: 21 },
      { pemilihPlayerId: 21, playerId: 11 },
      { pemilihPlayerId: 22, playerId: 11 },
    ];
    const a = makeDb({ event: PLAYED, tim: TIM, suara });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", {}, a.deps)).rejects.toMatchObject({ status: 409, message: MSG.TIE });
    expect(a.state.motm).toBeNull();
    await expect(motmVotingService.tutupVoting(ADMIN, "7", { playerId: 12 }, a.deps)).rejects.toMatchObject({ status: 400, message: MSG.NOT_TOP });
    await motmVotingService.tutupVoting(ADMIN, "7", { playerId: 11 }, a.deps);
    expect(a.state.motm.playerId).toBe(11);
  });

  it("no valid votes -> 409 (votes of an absent player do not count)", async () => {
    const kosong = makeDb({ event: PLAYED, tim: TIM });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", {}, kosong.deps)).rejects.toMatchObject({ status: 409, message: MSG.NO_VOTES });
    const absen = makeDb({ event: { ...PLAYED, kehadiranDikonfirmasiPada: NOW }, tim: TIM, hadir: { 12: false }, suara: [{ pemilihPlayerId: 12, playerId: 21 }] });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", {}, absen.deps)).rejects.toMatchObject({ status: 409, message: MSG.NO_VOTES });
  });

  it("already closed or not yet open -> 409; bad body -> 400", async () => {
    const tutup = makeDb({ event: PLAYED, tim: TIM, motm: { playerId: 21 }, suara: [{ pemilihPlayerId: 11, playerId: 21 }] });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", {}, tutup.deps)).rejects.toMatchObject({ status: 409, message: MSG.CLOSED });
    const awal = makeDb({ event: { ...PLAYED, tglEvent: "2026-12-28T00:00:00.000Z" }, tim: TIM });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", {}, awal.deps)).rejects.toMatchObject({ status: 409, message: MSG.NOT_OPEN });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", { playerId: "x" }, awal.deps)).rejects.toMatchObject({ status: 400 });
    await expect(motmVotingService.tutupVoting(ADMIN, "7", [], awal.deps)).rejects.toMatchObject({ status: 400 });
  });
});
