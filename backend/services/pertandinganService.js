/**
 * Pertandingan Service (F5b)
 * Match schedule, goals/cards (kejadian), score and per-player stats.
 *
 * Pure helpers (T1) need no Prisma and no clock. The DB functions (T2) take
 * `deps = { prisma, now }` for tests; every write runs in
 * prisma.$transaction(fn, TX_OPTIONS) with the event row locked (lockEvent),
 * and pertandinganId / kejadianId must belong to the event in the URL (A11).
 *
 * Data rules (plan docs/rencana/2026-12-13-pertandingan-f5b.md):
 * - A team is (event_id, team_number); a match stores team numbers timA/timB.
 * - The score is not stored. It is the number of 'gol' rows per `tim` (A7).
 * - `tim` on a kejadian is the team the row counts for: for a goal the team
 *   that gets the goal, for a card the player's team. For an own goal
 *   (bunuhDiri) the player is from the OTHER team of the match (A6), so the
 *   score count stays "gol rows per tim" and own goals need no special case.
 * - A goal may have no scorer (playerId null); cards always name the player.
 * - Assist only for a goal with a known scorer, never the scorer, never on an
 *   own goal.
 * - After attendance is confirmed, a player with hadir === false cannot be
 *   recorded (A9). hadir null is not blocked here.
 */

const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { STATUS, isFootball, isHiddenFor, lockEvent } = require("./registrationService");
const { sudahDikonfirmasi } = require("./pointService");

const JENIS_KEJADIAN = Object.freeze({
  GOL: "gol",
  KARTU_KUNING: "kartu_kuning",
  KARTU_MERAH: "kartu_merah",
});
const VALID_JENIS_KEJADIAN = Object.freeze(Object.values(JENIS_KEJADIAN));

const STATUS_PERTANDINGAN = Object.freeze({ TERJADWAL: "terjadwal", SELESAI: "selesai" });
const VALID_STATUS_PERTANDINGAN = Object.freeze(Object.values(STATUS_PERTANDINGAN));

const VALID_PUTARAN = Object.freeze([1, 2]);
const MIN_MENIT = 0;
const MAX_MENIT = 200;
// A12
const MAX_PERTANDINGAN_PER_EVENT = 50;
const MAX_KEJADIAN_PER_PERTANDINGAN = 100;

const MSG = Object.freeze({
  TEAMS_INVALID: "Teams must be a list of at least 2 different positive whole team numbers.",
  PUTARAN_INVALID: `putaran must be one of: ${VALID_PUTARAN.join(", ")}`,
  BODY_INVALID: "Event data must be an object.",
  JENIS_INVALID: `jenis must be one of: ${VALID_JENIS_KEJADIAN.join(", ")}`,
  TIM_INVALID: "tim must be a positive whole team number.",
  TIM_NOT_IN_MATCH: "tim must be one of the two teams of this match.",
  PLAYER_ID_INVALID: "playerId must be a positive whole number or empty.",
  ASSIST_ID_INVALID: "assistPlayerId must be a positive whole number or empty.",
  BUNUH_DIRI_INVALID: "bunuhDiri must be true or false.",
  MENIT_INVALID: `menit must be a whole number between ${MIN_MENIT} and ${MAX_MENIT} or empty.`,
  KARTU_NEEDS_PLAYER: "A card must name the player.",
  ASSIST_ONLY_GOAL: "Assist can only be recorded for a goal.",
  BUNUH_DIRI_ONLY_GOAL: "Own goal can only be recorded for a goal.",
  BUNUH_DIRI_NEEDS_PLAYER: "An own goal must name the player.",
  BUNUH_DIRI_NO_ASSIST: "An own goal cannot have an assist.",
  ASSIST_NEEDS_SCORER: "An assist needs a known scorer.",
  ASSIST_SAME_AS_SCORER: "The assist player cannot be the scorer.",
  PLAYER_NOT_IN_EVENT: "The player is not on a team in this event.",
  PLAYER_WRONG_TEAM: "The player is not on the team given in tim.",
  OWN_GOAL_WRONG_TEAM: "For an own goal the player must be on the other team of this match.",
  ASSIST_NOT_IN_EVENT: "The assist player is not on a team in this event.",
  ASSIST_WRONG_TEAM: "The assist player is not on the team given in tim.",
  PLAYER_ABSENT: "The player was marked absent for this event.",
  ASSIST_ABSENT: "The assist player was marked absent for this event.",
  TOO_MANY_MATCHES: `An event may have at most ${MAX_PERTANDINGAN_PER_EVENT} matches.`,
  TOO_MANY_KEJADIAN: `A match may have at most ${MAX_KEJADIAN_PER_PERTANDINGAN} goals and cards.`,
  // T2 (DB functions and guards)
  EVENT_NOT_FOUND: "Event not found",
  MATCH_NOT_FOUND: "Match not found",
  KEJADIAN_NOT_FOUND: "Goal or card not found",
  NOT_FOOTBALL: "Matches are only available for football events.",
  STATUS_NOT_ALLOWED: "Matches can only be scheduled for events with status closed or completed.",
  NO_TEAMS: "Teams for this event have not been saved yet.",
  TEAM_NOT_IN_EVENT: "timA and timB must be team numbers of this event.",
  TEAMS_SAME: "timA and timB must be different teams.",
  TIM_A_INVALID: "timA must be a positive whole team number.",
  TIM_B_INVALID: "timB must be a positive whole team number.",
  WAKTU_INVALID: "waktuMulai must be a valid date or empty.",
  STATUS_INVALID: `status must be one of: ${VALID_STATUS_PERTANDINGAN.join(", ")}`,
  NOTHING_TO_UPDATE: "Nothing to update. Send timA, timB, waktuMulai or status.",
  ALREADY_SCHEDULED: "This event already has matches; delete them before creating a round robin schedule.",
  MATCH_HAS_KEJADIAN: "This match already has goals or cards; delete them first.",
  NOT_PLAYED_YET: "Goals, cards, finished matches and MOTM can only be recorded for events with status closed or completed, on or after the event date.",
  MOTM_BODY_INVALID: "playerId must be a positive whole number, or null to remove the MOTM.",
  MOTM_NOT_IN_EVENT: "The MOTM must be a player on a team in this event.",
  MOTM_ABSENT: "The MOTM was marked absent for this event.",
  FK: "Player or match no longer exists. Reload and try again.",
  CONFLICT: "The data was changed at the same time. Reload and try again.",
  // Guards on older endpoints (A13-A15)
  SAVE_TEAMS_HAS_MATCHES: "Teams cannot be saved again because this event already has matches.",
  UPDATE_HAS_MATCHES: "This event has matches; the number of teams, formation, type and status draft/open cannot be changed.",
  UPDATE_HAS_MOTM: "This event has a MOTM; the number of teams, formation, type and status draft/open cannot be changed.",
  DELETE_HAS_MATCHES: "This event has matches or a MOTM; it cannot be deleted.",
  PARTICIPANT_HAS_MATCHES: "This event has matches or the player is its MOTM; the participant cannot be removed.",
});

// ---------------------------------------------------------------------------
// Small parsers
// ---------------------------------------------------------------------------

/** Positive whole number from a number or a digit string; otherwise NaN. */
function toPositiveInt(value) {
  if (typeof value === "number") return Number.isInteger(value) && value >= 1 ? value : NaN;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isSafeInteger(n) && n >= 1 ? n : NaN;
  }
  return NaN;
}

/** Largest value of a Postgres INT4 (Prisma Int) column. */
const MAX_ID = 2147483647;

/** Like toPositiveInt but also NaN above MAX_ID: for row ids (Int columns). */
function toPositiveId(value) {
  const n = toPositiveInt(value);
  return n <= MAX_ID ? n : NaN;
}

/** Like toPositiveId but null/undefined/"" mean "no value" (null). */
function toOptionalPositiveId(value) {
  if (value === null || value === undefined || value === "") return null;
  return toPositiveId(value);
}

function isEmpty(value) {
  return value === null || value === undefined || value === "";
}

// ---------------------------------------------------------------------------
// Round robin (circle method)
// ---------------------------------------------------------------------------

/**
 * Builds a round-robin schedule with the circle method.
 * @param {number[]} nomorTim team numbers (>= 2, distinct, positive whole)
 * @param {number} putaran 1 = every pair once, 2 = every pair twice with
 *   sides swapped in the second leg
 * @returns {{putaran:number, ronde:number, timA:number, timB:number}[]}
 *   in play order; an odd team count gets a bye each round (not returned).
 */
function buatJadwalRoundRobin(nomorTim, putaran = 1) {
  if (!Array.isArray(nomorTim) || nomorTim.length < 2) throw validationError(MSG.TEAMS_INVALID);
  const tim = nomorTim.map((t) => (typeof t === "number" ? toPositiveInt(t) : NaN));
  if (tim.some((t) => Number.isNaN(t)) || new Set(tim).size !== tim.length) {
    throw validationError(MSG.TEAMS_INVALID);
  }
  const p = typeof putaran === "string" ? Number(putaran) : putaran;
  if (!VALID_PUTARAN.includes(p)) throw validationError(MSG.PUTARAN_INVALID);

  const slot = [...tim];
  if (slot.length % 2 === 1) slot.push(null); // bye
  const n = slot.length;
  const jumlahRonde = n - 1;

  const putaranPertama = [];
  // slot[0] stays fixed, the rest rotate one place each round.
  let rotasi = slot.slice(1);
  for (let r = 0; r < jumlahRonde; r++) {
    const urut = [slot[0], ...rotasi];
    for (let i = 0; i < n / 2; i++) {
      let a = urut[i];
      let b = urut[n - 1 - i];
      if (a === null || b === null) continue;
      // Alternate sides for the fixed team so it is not always timA.
      if (i === 0 && r % 2 === 1) [a, b] = [b, a];
      putaranPertama.push({ putaran: 1, ronde: r + 1, timA: a, timB: b });
    }
    rotasi = [rotasi[rotasi.length - 1], ...rotasi.slice(0, -1)];
  }

  if (p === 1) return putaranPertama;
  const putaranKedua = putaranPertama.map((m) => ({
    putaran: 2,
    ronde: m.ronde + jumlahRonde,
    timA: m.timB,
    timB: m.timA,
  }));
  return [...putaranPertama, ...putaranKedua];
}

// ---------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------

/**
 * Score of one match from its kejadian rows (A7). Only 'gol' rows count, by
 * `tim`; own goals are already stored under the team that gets the goal.
 * Rows with a tim outside the match are ignored.
 * @returns {{timA:number, timB:number, skorA:number, skorB:number}}
 */
function hitungSkor(pertandingan, kejadian) {
  let skorA = 0;
  let skorB = 0;
  for (const k of kejadian || []) {
    if (!k || k.jenis !== JENIS_KEJADIAN.GOL) continue;
    if (k.tim === pertandingan.timA) skorA += 1;
    else if (k.tim === pertandingan.timB) skorB += 1;
  }
  return { timA: pertandingan.timA, timB: pertandingan.timB, skorA, skorB };
}

// ---------------------------------------------------------------------------
// Klasemen (standings)
// ---------------------------------------------------------------------------

const POIN_MENANG = 3;
const POIN_SERI = 1;
const POIN_KALAH = 0;

function barisKlasemenKosong(teamNumber, teamColor = null) {
  return {
    teamNumber,
    teamColor,
    main: 0,
    menang: 0,
    seri: 0,
    kalah: 0,
    golDicetak: 0,
    golKebobolan: 0,
    selisihGol: 0,
    poin: 0,
  };
}

/** Adds one finished match to rows a (timA) and b (timB). */
function catatHasil(a, b, skorA, skorB) {
  a.main += 1;
  b.main += 1;
  a.golDicetak += skorA;
  a.golKebobolan += skorB;
  b.golDicetak += skorB;
  b.golKebobolan += skorA;
  if (skorA > skorB) {
    a.menang += 1;
    b.kalah += 1;
    a.poin += POIN_MENANG;
    b.poin += POIN_KALAH;
  } else if (skorA < skorB) {
    b.menang += 1;
    a.kalah += 1;
    b.poin += POIN_MENANG;
    a.poin += POIN_KALAH;
  } else {
    a.seri += 1;
    b.seri += 1;
    a.poin += POIN_SERI;
    b.poin += POIN_SERI;
  }
  a.selisihGol = a.golDicetak - a.golKebobolan;
  b.selisihGol = b.golDicetak - b.golKebobolan;
}

function skorValid(n) {
  return Number.isInteger(n) && n >= 0;
}

/** Only finished matches between two different teams with valid scores count. */
function pertandinganDihitung(p) {
  return (
    p &&
    p.status === STATUS_PERTANDINGAN.SELESAI &&
    Number.isInteger(p.timA) &&
    Number.isInteger(p.timB) &&
    p.timA !== p.timB &&
    skorValid(p.skorA) &&
    skorValid(p.skorB)
  );
}

/**
 * Pure. Standings of the event's teams: win 3, draw 1, loss 0. Only matches
 * with status 'selesai' count. Order for equal points:
 *   1. head-to-head among the tied teams (points, then goal difference, from
 *      only the matches between them),
 *   2. goals scored (produktivitas gol) in all matches,
 *   3. goal difference in all matches,
 *   4. team number (so the order is always fixed).
 *
 * @param {{teamNumber:number, teamColor?:string|null}[]} tim teams of the event
 * @param {{timA:number, timB:number, skorA:number, skorB:number, status:string}[]} pertandingan
 * @returns {object[]} rows with peringkat 1..n
 */
function hitungKlasemen(tim, pertandingan) {
  const baris = new Map();
  for (const t of tim || []) {
    if (t && Number.isInteger(t.teamNumber) && !baris.has(t.teamNumber)) {
      baris.set(t.teamNumber, barisKlasemenKosong(t.teamNumber, t.teamColor ?? null));
    }
  }
  const selesai = (pertandingan || []).filter(pertandinganDihitung);
  for (const p of selesai) {
    if (!baris.has(p.timA)) baris.set(p.timA, barisKlasemenKosong(p.timA));
    if (!baris.has(p.timB)) baris.set(p.timB, barisKlasemenKosong(p.timB));
    catatHasil(baris.get(p.timA), baris.get(p.timB), p.skorA, p.skorB);
  }

  const urutPoin = [...baris.values()].sort((x, y) => y.poin - x.poin);
  const hasil = [];
  for (let i = 0; i < urutPoin.length; ) {
    let j = i + 1;
    while (j < urutPoin.length && urutPoin[j].poin === urutPoin[i].poin) j += 1;
    const grup = urutPoin.slice(i, j);
    if (grup.length > 1) {
      const nomor = new Set(grup.map((r) => r.teamNumber));
      const h2h = new Map(grup.map((r) => [r.teamNumber, barisKlasemenKosong(r.teamNumber)]));
      for (const p of selesai) {
        if (nomor.has(p.timA) && nomor.has(p.timB)) {
          catatHasil(h2h.get(p.timA), h2h.get(p.timB), p.skorA, p.skorB);
        }
      }
      grup.sort((x, y) => {
        const hx = h2h.get(x.teamNumber);
        const hy = h2h.get(y.teamNumber);
        return (
          hy.poin - hx.poin ||
          hy.selisihGol - hx.selisihGol ||
          y.golDicetak - x.golDicetak ||
          y.selisihGol - x.selisihGol ||
          x.teamNumber - y.teamNumber
        );
      });
    }
    hasil.push(...grup);
    i = j;
  }
  return hasil.map((r, idx) => ({ peringkat: idx + 1, ...r }));
}

// ---------------------------------------------------------------------------
// Kejadian validation
// ---------------------------------------------------------------------------

/**
 * Validates and normalises one kejadian (goal or card) for a match.
 *
 * @param {object} input body: { jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit? }
 * @param {object} konteks
 * @param {{timA:number, timB:number}} konteks.pertandingan
 * @param {Map<number, number>} konteks.timPemain playerId -> team_number in this event
 * @param {Map<number, boolean|null>} [konteks.hadirMap] playerId -> hadir
 * @param {boolean} [konteks.kehadiranDikonfirmasi] attendance confirmed (A9)
 * @param {number} [konteks.jumlahKejadian] kejadian rows already in the match (A12)
 * @returns {{jenis:string, tim:number, playerId:number|null, assistPlayerId:number|null, bunuhDiri:boolean, menit:number|null}}
 * @throws ServiceError 400 on bad input, 409 when the match is full
 */
function validasiKejadian(input, konteks) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw validationError(MSG.BODY_INVALID);
  const { pertandingan, timPemain, hadirMap, kehadiranDikonfirmasi, jumlahKejadian } = konteks;

  if (Number.isInteger(jumlahKejadian) && jumlahKejadian >= MAX_KEJADIAN_PER_PERTANDINGAN) {
    throw conflictError(MSG.TOO_MANY_KEJADIAN);
  }

  // --- shape ---
  const { jenis } = input;
  if (!VALID_JENIS_KEJADIAN.includes(jenis)) throw validationError(MSG.JENIS_INVALID);

  const tim = toPositiveInt(input.tim);
  if (Number.isNaN(tim)) throw validationError(MSG.TIM_INVALID);
  if (tim !== pertandingan.timA && tim !== pertandingan.timB) throw validationError(MSG.TIM_NOT_IN_MATCH);

  const playerId = toOptionalPositiveId(input.playerId);
  if (Number.isNaN(playerId)) throw validationError(MSG.PLAYER_ID_INVALID);
  const assistPlayerId = toOptionalPositiveId(input.assistPlayerId);
  if (Number.isNaN(assistPlayerId)) throw validationError(MSG.ASSIST_ID_INVALID);

  if (!isEmpty(input.bunuhDiri) && typeof input.bunuhDiri !== "boolean") {
    throw validationError(MSG.BUNUH_DIRI_INVALID);
  }
  const bunuhDiri = input.bunuhDiri === true;

  let menit = null;
  if (!isEmpty(input.menit)) {
    const m = typeof input.menit === "string" && /^\d+$/.test(input.menit.trim()) ? Number(input.menit.trim()) : input.menit;
    if (!Number.isInteger(m) || m < MIN_MENIT || m > MAX_MENIT) throw validationError(MSG.MENIT_INVALID);
    menit = m;
  }

  // --- consistency per jenis ---
  const isGol = jenis === JENIS_KEJADIAN.GOL;
  if (!isGol) {
    if (playerId === null) throw validationError(MSG.KARTU_NEEDS_PLAYER);
    if (assistPlayerId !== null) throw validationError(MSG.ASSIST_ONLY_GOAL);
    if (bunuhDiri) throw validationError(MSG.BUNUH_DIRI_ONLY_GOAL);
  }
  if (bunuhDiri) {
    if (playerId === null) throw validationError(MSG.BUNUH_DIRI_NEEDS_PLAYER);
    if (assistPlayerId !== null) throw validationError(MSG.BUNUH_DIRI_NO_ASSIST);
  }
  if (assistPlayerId !== null) {
    if (playerId === null) throw validationError(MSG.ASSIST_NEEDS_SCORER);
    if (assistPlayerId === playerId) throw validationError(MSG.ASSIST_SAME_AS_SCORER);
  }

  // --- players belong to the right team (A5, A6) ---
  const lawan = tim === pertandingan.timA ? pertandingan.timB : pertandingan.timA;
  if (playerId !== null) {
    if (!timPemain || !timPemain.has(playerId)) throw validationError(MSG.PLAYER_NOT_IN_EVENT);
    const timnya = timPemain.get(playerId);
    if (bunuhDiri) {
      if (timnya !== lawan) throw validationError(MSG.OWN_GOAL_WRONG_TEAM);
    } else if (timnya !== tim) {
      throw validationError(MSG.PLAYER_WRONG_TEAM);
    }
  }
  if (assistPlayerId !== null) {
    if (!timPemain || !timPemain.has(assistPlayerId)) throw validationError(MSG.ASSIST_NOT_IN_EVENT);
    if (timPemain.get(assistPlayerId) !== tim) throw validationError(MSG.ASSIST_WRONG_TEAM);
  }

  // --- attendance (A9) ---
  if (kehadiranDikonfirmasi && hadirMap) {
    if (playerId !== null && hadirMap.get(playerId) === false) throw validationError(MSG.PLAYER_ABSENT);
    if (assistPlayerId !== null && hadirMap.get(assistPlayerId) === false) throw validationError(MSG.ASSIST_ABSENT);
  }

  return { jenis, tim, playerId, assistPlayerId, bunuhDiri, menit };
}

/**
 * A12: throws 409 when adding `jumlahBaru` matches to an event that already
 * has `jumlahAda` would exceed MAX_PERTANDINGAN_PER_EVENT.
 */
function cekBatasPertandingan(jumlahAda, jumlahBaru = 1) {
  if (jumlahAda + jumlahBaru > MAX_PERTANDINGAN_PER_EVENT) throw conflictError(MSG.TOO_MANY_MATCHES);
}

// ---------------------------------------------------------------------------
// Per-player stats
// ---------------------------------------------------------------------------

/**
 * Per-player totals from kejadian rows. Own goals are counted as golBunuhDiri,
 * never as gol of the player. Rows for players not in `pemain` are ignored.
 * @param {object[]} kejadian rows { jenis, playerId, assistPlayerId, bunuhDiri }
 * @param {{id:number, nama:string}[]} pemain players to report, in this order
 * @returns {{playerId:number, nama:string, gol:number, assist:number, golBunuhDiri:number, kartuKuning:number, kartuMerah:number}[]}
 */
function rekapPemain(kejadian, pemain) {
  const rekap = new Map();
  for (const p of pemain || []) {
    rekap.set(p.id, {
      playerId: p.id,
      nama: p.nama,
      gol: 0,
      assist: 0,
      golBunuhDiri: 0,
      kartuKuning: 0,
      kartuMerah: 0,
    });
  }
  for (const k of kejadian || []) {
    if (!k) continue;
    const r = k.playerId !== null && k.playerId !== undefined ? rekap.get(k.playerId) : undefined;
    if (k.jenis === JENIS_KEJADIAN.GOL) {
      if (r) {
        if (k.bunuhDiri) r.golBunuhDiri += 1;
        else r.gol += 1;
      }
      const a = k.assistPlayerId !== null && k.assistPlayerId !== undefined ? rekap.get(k.assistPlayerId) : undefined;
      if (a && !k.bunuhDiri) a.assist += 1;
    } else if (k.jenis === JENIS_KEJADIAN.KARTU_KUNING) {
      if (r) r.kartuKuning += 1;
    } else if (k.jenis === JENIS_KEJADIAN.KARTU_MERAH) {
      if (r) r.kartuMerah += 1;
    }
  }
  return [...rekap.values()];
}

// ---------------------------------------------------------------------------
// Profile stats (pure)
// ---------------------------------------------------------------------------

function statistikKosong(motm = 0) {
  return { gol: 0, assist: 0, golBunuhDiri: 0, kartuKuning: 0, kartuMerah: 0, motm };
}

/**
 * Per-event and total stats of ONE player (GET /api/me/profile).
 * @param {number} playerId
 * @param {object[]} kejadian rows { jenis, playerId, assistPlayerId, bunuhDiri, pertandingan: { eventId } }
 * @param {object[]} motm rows { eventId } where the player is MOTM
 * @returns {{ perEvent: Map<number, object>, total: object }} per event motm
 *   is true/false; in total it is the number of MOTM awards
 */
function hitungStatistikPemain(playerId, kejadian = [], motm = []) {
  const perEvent = new Map();
  const total = statistikKosong();
  const ambil = (eventId) => {
    if (!perEvent.has(eventId)) perEvent.set(eventId, statistikKosong(false));
    return perEvent.get(eventId);
  };
  const tambah = (eventId, field) => {
    ambil(eventId)[field] += 1;
    total[field] += 1;
  };
  for (const k of kejadian || []) {
    const eventId = k && k.pertandingan && k.pertandingan.eventId;
    if (!Number.isInteger(eventId)) continue;
    if (k.jenis === JENIS_KEJADIAN.GOL) {
      if (k.playerId === playerId) tambah(eventId, k.bunuhDiri ? "golBunuhDiri" : "gol");
      if (k.assistPlayerId === playerId && !k.bunuhDiri) tambah(eventId, "assist");
    } else if (k.playerId === playerId && k.jenis === JENIS_KEJADIAN.KARTU_KUNING) {
      tambah(eventId, "kartuKuning");
    } else if (k.playerId === playerId && k.jenis === JENIS_KEJADIAN.KARTU_MERAH) {
      tambah(eventId, "kartuMerah");
    }
  }
  for (const m of motm || []) {
    if (!m || !Number.isInteger(m.eventId)) continue;
    const e = ambil(m.eventId);
    if (!e.motm) {
      e.motm = true;
      total.motm += 1;
    }
  }
  return { perEvent, total };
}

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

const STATUS_JADWAL = Object.freeze([STATUS.CLOSED, STATUS.COMPLETED]);
const PLAYER_PUBLIK = Object.freeze({ select: { id: true, nama: true } });

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

function actorId(actor) {
  return actor && Number.isInteger(actor.id) ? actor.id : null;
}

/** Id from the URL: digits only and <= MAX_ID, else 404 with `message`. */
function parseId(value, message) {
  const n = toPositiveId(typeof value === "number" ? value : String(value ?? ""));
  if (Number.isNaN(n)) throw notFoundError(message);
  return n;
}

function toTime(value) {
  if (value === null || value === undefined) return NaN;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/**
 * Accepted waktuMulai strings (whole string):
 *   YYYY-MM-DD
 *   YYYY-MM-DD[T| ]HH:mm[:ss[.fff]][Z|+HH:mm|-HH:mm|+HHmm]
 * Without Z/offset the time is WIB (UTC+7, I3), whatever the server's TZ.
 * A date-only value is 00:00 WIB.
 */
const POLA_WAKTU =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/i;
const OFFSET_WIB_MENIT = 7 * 60;
// R1: written year must be within this range (inclusive), else WAKTU_INVALID.
const TAHUN_MIN = 2000;
const TAHUN_MAX = 2100;

function jumlahHari(tahun, bulan) {
  if (bulan === 2) return (tahun % 4 === 0 && tahun % 100 !== 0) || tahun % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(bulan) ? 30 : 31;
}

/** Offset in minutes east of UTC from "Z", "+07:00", "-0530"; NaN if invalid. */
function offsetMenit(teks) {
  if (teks === undefined) return OFFSET_WIB_MENIT;
  if (teks.toUpperCase() === "Z") return 0;
  const tanda = teks[0] === "-" ? -1 : 1;
  const angka = teks.slice(1).replace(":", "");
  const jam = Number(angka.slice(0, 2));
  const menit = Number(angka.slice(2));
  if (jam > 23 || menit > 59) return NaN;
  return tanda * (jam * 60 + menit);
}

/**
 * Parses a waktuMulai string without the server's time zone. Every written
 * part must exist: month 1-12, a day that is in that month (no 2026-02-30
 * rolling over to March), hour 0-23, minute and second 0-59, and the written
 * year is TAHUN_MIN-TAHUN_MAX (2000-2100). Returns a Date
 * or null when the string is not valid.
 * `tahunMaks` (optional) widens the upper year bound for other callers
 * (merchandise batasPesan: 2999); waktuMulai keeps the default 2100.
 */
function parseTeksWaktu(teks, tahunMaks = TAHUN_MAX) {
  if (typeof teks !== "string") return null;
  const m = POLA_WAKTU.exec(teks);
  if (!m) return null;
  const [tahun, bulan, hari] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (tahun < TAHUN_MIN || tahun > tahunMaks) return null;
  if (bulan < 1 || bulan > 12 || hari < 1 || hari > jumlahHari(tahun, bulan)) return null;
  const jam = m[4] === undefined ? 0 : Number(m[4]);
  const menit = m[5] === undefined ? 0 : Number(m[5]);
  const detik = m[6] === undefined ? 0 : Number(m[6]);
  const milidetik = m[7] === undefined ? 0 : Number(m[7].slice(0, 3).padEnd(3, "0"));
  if (jam > 23 || menit > 59 || detik > 59) return null;
  const offset = offsetMenit(m[8]);
  if (Number.isNaN(offset)) return null;
  const d = new Date(0);
  d.setUTCFullYear(tahun, bulan - 1, hari);
  d.setUTCHours(jam, menit, detik, milidetik);
  const hasil = new Date(d.getTime() - offset * 60000);
  return Number.isNaN(hasil.getTime()) ? null : hasil;
}

/** null for empty, Date for a valid date string (see POLA_WAKTU) / Date, else 400. */
function parseWaktuMulai(value) {
  if (isEmpty(value)) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string") {
    const d = parseTeksWaktu(value.trim());
    if (d) return d;
  }
  throw validationError(MSG.WAKTU_INVALID);
}

function isBody(body) {
  return Boolean(body) && typeof body === "object" && !Array.isArray(body);
}

/**
 * @param {string} [pesanUnik] 409 message for a unique violation (P2002).
 *   Only the round robin uses MSG.ALREADY_SCHEDULED; elsewhere a P2002 means
 *   a concurrent change (MSG.CONFLICT).
 */
async function inTransaction(prisma, fn, pesanUnik = MSG.CONFLICT) {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    // Unique constraints cannot be hit under the row lock, but never a 500.
    if (err && err.code === "P2002") throw conflictError(pesanUnik);
    // FK (player / match removed meanwhile).
    if (err && err.code === "P2003") throw conflictError(MSG.FK);
    throw err;
  }
}

/** Saved teams of an event: team numbers, colors and playerId -> team. */
async function muatTim(client, eventId) {
  const rows = await client.teamAssignment.findMany({
    where: { eventId },
    select: { playerId: true, teamNumber: true, teamColor: true },
  });
  const timPemain = new Map();
  const warna = new Map();
  for (const r of rows || []) {
    timPemain.set(r.playerId, r.teamNumber);
    if (!warna.has(r.teamNumber)) warna.set(r.teamNumber, r.teamColor);
  }
  return { timPemain, warna, nomorTim: [...warna.keys()].sort((a, b) => a - b) };
}

/** playerId -> hadir for the participants of the event. */
async function muatHadir(client, eventId) {
  const rows = await client.eventParticipant.findMany({
    where: { eventId },
    select: { playerId: true, hadir: true },
  });
  return new Map((rows || []).map((r) => [r.playerId, r.hadir === undefined ? null : r.hadir]));
}

/** A1: football, status closed/completed, teams saved. Returns muatTim(). */
async function assertBolehJadwal(tx, event) {
  if (!isFootball(event)) throw validationError(MSG.NOT_FOOTBALL);
  if (!STATUS_JADWAL.includes(event.status)) throw conflictError(MSG.STATUS_NOT_ALLOWED);
  const tim = await muatTim(tx, event.id);
  if (tim.nomorTim.length === 0) throw conflictError(MSG.NO_TEAMS);
  return tim;
}

/** A4: status closed/completed and tglEvent <= now (409 otherwise). */
function cekSudahMain(event, now) {
  const tgl = toTime(event && event.tglEvent);
  const n = toTime(now);
  return Boolean(event) && STATUS_JADWAL.includes(event.status) && !Number.isNaN(tgl) && !Number.isNaN(n) && tgl <= n;
}

function assertSudahMain(event, now) {
  if (!cekSudahMain(event, now)) throw conflictError(MSG.NOT_PLAYED_YET);
}

/** A11: the match must belong to the event in the URL (404 otherwise). */
async function muatPertandinganMilik(tx, eventId, pertandinganId) {
  const p = await tx.pertandingan.findUnique({ where: { id: pertandinganId } });
  if (!p || p.eventId !== eventId) throw notFoundError(MSG.MATCH_NOT_FOUND);
  return p;
}

/** A2: both teams are distinct team numbers of the event. */
function parsePasangan(timA, timB, nomorTim) {
  const a = toPositiveInt(timA);
  if (Number.isNaN(a)) throw validationError(MSG.TIM_A_INVALID);
  const b = toPositiveInt(timB);
  if (Number.isNaN(b)) throw validationError(MSG.TIM_B_INVALID);
  if (a === b) throw validationError(MSG.TEAMS_SAME);
  if (!nomorTim.includes(a) || !nomorTim.includes(b)) throw validationError(MSG.TEAM_NOT_IN_EVENT);
  return { timA: a, timB: b };
}

function urutKejadian(a, b) {
  const ma = a.menit === null || a.menit === undefined ? Infinity : a.menit;
  const mb = b.menit === null || b.menit === undefined ? Infinity : b.menit;
  if (ma !== mb) return ma - mb;
  return a.id - b.id;
}

function pemainPublik(p) {
  return p ? { id: p.id, nama: p.nama } : null;
}

/**
 * Overview of the event's matches (same shape for admin and member). Player
 * data is always { id, nama } only: never noHp or skillPot (A16).
 */
async function susunRingkasan(client, event, now) {
  const eventId = event.id;
  const [pertandingan, assignments, motm] = await Promise.all([
    client.pertandingan.findMany({
      where: { eventId },
      orderBy: { urutan: "asc" },
      include: {
        kejadian: {
          select: {
            id: true,
            jenis: true,
            tim: true,
            playerId: true,
            assistPlayerId: true,
            bunuhDiri: true,
            menit: true,
            player: PLAYER_PUBLIK,
            assistPlayer: PLAYER_PUBLIK,
          },
        },
      },
    }),
    client.teamAssignment.findMany({
      where: { eventId },
      select: { playerId: true, teamNumber: true, teamColor: true, player: PLAYER_PUBLIK },
      orderBy: [{ teamNumber: "asc" }, { playerId: "asc" }],
    }),
    client.motmEvent.findUnique({ where: { eventId }, select: { playerId: true, player: PLAYER_PUBLIK } }),
  ]);

  const warna = new Map();
  const timPemain = new Map();
  const pemain = [];
  for (const a of assignments || []) {
    if (!warna.has(a.teamNumber)) warna.set(a.teamNumber, a.teamColor);
    timPemain.set(a.playerId, a.teamNumber);
    pemain.push({ id: a.playerId, nama: a.player ? a.player.nama : null });
  }

  const semuaKejadian = [];
  const daftar = (pertandingan || []).map((p) => {
    const kejadian = [...(p.kejadian || [])].sort(urutKejadian);
    semuaKejadian.push(...kejadian);
    const skor = hitungSkor(p, kejadian);
    return {
      id: p.id,
      urutan: p.urutan,
      timA: p.timA,
      timB: p.timB,
      warnaA: warna.get(p.timA) ?? null,
      warnaB: warna.get(p.timB) ?? null,
      waktuMulai: p.waktuMulai ?? null,
      status: p.status,
      skorA: skor.skorA,
      skorB: skor.skorB,
      kejadian: kejadian.map((k) => ({
        id: k.id,
        jenis: k.jenis,
        tim: k.tim,
        menit: k.menit ?? null,
        bunuhDiri: Boolean(k.bunuhDiri),
        pemain: pemainPublik(k.player) || (k.playerId ? { id: k.playerId, nama: null } : null),
        assist: pemainPublik(k.assistPlayer) || (k.assistPlayerId ? { id: k.assistPlayerId, nama: null } : null),
      })),
    };
  });

  const tim = [...warna.entries()].sort((x, y) => x[0] - y[0]).map(([teamNumber, teamColor]) => ({ teamNumber, teamColor }));
  return {
    eventId,
    jenis: event.jenis || "football",
    status: event.status,
    bolehDicatat: cekSudahMain(event, now),
    tim,
    pertandingan: daftar,
    klasemen: hitungKlasemen(tim, daftar),
    rekapPemain: rekapPemain(semuaKejadian, pemain).map((r) => ({ ...r, teamNumber: timPemain.get(r.playerId) ?? null })),
    motm: motm ? pemainPublik(motm.player) || { id: motm.playerId, nama: null } : null,
  };
}

// ---------------------------------------------------------------------------
// DB functions (routes)
// ---------------------------------------------------------------------------

/** GET /api/events/:id/pertandingan (member + admin). Draft -> 404 for members. */
async function ambilPertandinganEvent(viewer, eventIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || isHiddenFor(viewer, event)) throw notFoundError(MSG.EVENT_NOT_FOUND);
  return susunRingkasan(prisma, event, nowOf(deps));
}

/**
 * Runs a write with the event locked and returns the fresh overview.
 * The transaction only locks, validates (all reads for validation happen in
 * `fn`, after the lock) and writes. The overview is built AFTER commit with
 * the plain client, so the event row is not held during those reads (S2:
 * high-latency links to Neon could otherwise exceed TX_OPTIONS.timeout).
 * It uses the event row read under the lock and the same `now`; F5b writes
 * never change the event row itself.
 * `pesanUnik`: see inTransaction.
 */
async function tulis(deps, eventIdParam, fn, pesanUnik) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const event = await inTransaction(
    prisma,
    async (tx) => {
      const ev = await lockEvent(tx, eventId);
      await fn(tx, ev, now);
      return ev;
    },
    pesanUnik,
  );
  return susunRingkasan(prisma, event, now);
}

/** POST /api/events/:id/pertandingan (admin): { timA, timB, waktuMulai? }. */
async function buatPertandingan(actor, eventIdParam, body, deps = {}) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const waktuMulai = parseWaktuMulai(body.waktuMulai);
  return tulis(deps, eventIdParam, async (tx, event) => {
    const { nomorTim } = await assertBolehJadwal(tx, event);
    const { timA, timB } = parsePasangan(body.timA, body.timB, nomorTim);
    // One query for both the A12 limit and the next urutan.
    const agg = await tx.pertandingan.aggregate({
      where: { eventId: event.id },
      _count: { _all: true },
      _max: { urutan: true },
    });
    const jumlah = (agg && agg._count && agg._count._all) || 0;
    cekBatasPertandingan(jumlah, 1);
    const urutanTerakhir = (agg && agg._max && agg._max.urutan) || 0;
    await tx.pertandingan.create({
      data: {
        eventId: event.id,
        urutan: urutanTerakhir + 1,
        timA,
        timB,
        waktuMulai,
        status: STATUS_PERTANDINGAN.TERJADWAL,
        dibuatOleh: actorId(actor),
      },
    });
  });
}

/** POST /api/events/:id/pertandingan/round-robin (admin): { putaran: 1 | 2 }. */
async function buatRoundRobin(actor, eventIdParam, body, deps = {}) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const putaran = body.putaran === undefined || body.putaran === null || body.putaran === "" ? 1 : body.putaran;
  const p = typeof putaran === "string" && /^\d+$/.test(putaran.trim()) ? Number(putaran.trim()) : putaran;
  if (!VALID_PUTARAN.includes(p)) throw validationError(MSG.PUTARAN_INVALID);
  return tulis(deps, eventIdParam, async (tx, event) => {
    const { nomorTim } = await assertBolehJadwal(tx, event);
    const jumlah = await tx.pertandingan.count({ where: { eventId: event.id } });
    if (jumlah > 0) throw conflictError(MSG.ALREADY_SCHEDULED);
    const jadwal = buatJadwalRoundRobin(nomorTim, p);
    cekBatasPertandingan(jumlah, jadwal.length); // D7
    const dibuatOleh = actorId(actor);
    await tx.pertandingan.createMany({
      data: jadwal.map((m, i) => ({
        eventId: event.id,
        urutan: i + 1,
        timA: m.timA,
        timB: m.timB,
        waktuMulai: null,
        status: STATUS_PERTANDINGAN.TERJADWAL,
        dibuatOleh,
      })),
    });
  }, MSG.ALREADY_SCHEDULED);
}

/**
 * PUT /api/events/:id/pertandingan/:pertandinganId (admin).
 * Body: any of { timA, timB, waktuMulai, status }.
 * - timA / timB: only while the match has no goals/cards (A3), A2 applies.
 * - status 'selesai': only after the event was played (A4).
 * - waktuMulai and status 'terjadwal' (undo) can always be changed.
 */
async function ubahPertandingan(actor, eventIdParam, pertandinganIdParam, body, deps = {}) {
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  const pertandinganId = parseId(pertandinganIdParam, MSG.MATCH_NOT_FOUND);
  const ubahTim = body.timA !== undefined || body.timB !== undefined;
  const ubahWaktu = body.waktuMulai !== undefined;
  const ubahStatus = body.status !== undefined;
  if (!ubahTim && !ubahWaktu && !ubahStatus) throw validationError(MSG.NOTHING_TO_UPDATE);
  if (ubahStatus && !VALID_STATUS_PERTANDINGAN.includes(body.status)) throw validationError(MSG.STATUS_INVALID);
  const waktuMulai = ubahWaktu ? parseWaktuMulai(body.waktuMulai) : undefined;

  return tulis(deps, eventIdParam, async (tx, event, now) => {
    const p = await muatPertandinganMilik(tx, event.id, pertandinganId);
    const { nomorTim } = await assertBolehJadwal(tx, event);
    const data = {};
    if (ubahTim) {
      const pasangan = parsePasangan(
        body.timA !== undefined ? body.timA : p.timA,
        body.timB !== undefined ? body.timB : p.timB,
        nomorTim,
      );
      if (pasangan.timA !== p.timA || pasangan.timB !== p.timB) {
        const n = await tx.kejadianPertandingan.count({ where: { pertandinganId } });
        if (n > 0) throw conflictError(MSG.MATCH_HAS_KEJADIAN);
        Object.assign(data, pasangan);
      }
    }
    if (ubahWaktu) data.waktuMulai = waktuMulai;
    if (ubahStatus && body.status !== p.status) {
      if (body.status === STATUS_PERTANDINGAN.SELESAI) assertSudahMain(event, now);
      data.status = body.status;
    }
    if (Object.keys(data).length > 0) {
      await tx.pertandingan.update({ where: { id: pertandinganId }, data });
    }
  });
}

/** DELETE /api/events/:id/pertandingan/:pertandinganId (admin): only without goals/cards (A3). */
async function hapusPertandingan(actor, eventIdParam, pertandinganIdParam, deps = {}) {
  const pertandinganId = parseId(pertandinganIdParam, MSG.MATCH_NOT_FOUND);
  return tulis(deps, eventIdParam, async (tx, event) => {
    await muatPertandinganMilik(tx, event.id, pertandinganId);
    const n = await tx.kejadianPertandingan.count({ where: { pertandinganId } });
    if (n > 0) throw conflictError(MSG.MATCH_HAS_KEJADIAN);
    await tx.pertandingan.delete({ where: { id: pertandinganId } });
  });
}

/**
 * POST /api/events/:id/pertandingan/:pertandinganId/kejadian (admin).
 * Body { jenis, tim, playerId?, assistPlayerId?, bunuhDiri?, menit? }.
 * A1, A4, A5, A6, A9 (D5), A12. Allowed on a finished match too (Q8, A10).
 */
async function tambahKejadian(actor, eventIdParam, pertandinganIdParam, body, deps = {}) {
  const pertandinganId = parseId(pertandinganIdParam, MSG.MATCH_NOT_FOUND);
  if (!isBody(body)) throw validationError(MSG.BODY_INVALID);
  return tulis(deps, eventIdParam, async (tx, event, now) => {
    const p = await muatPertandinganMilik(tx, event.id, pertandinganId);
    const { timPemain } = await assertBolehJadwal(tx, event);
    assertSudahMain(event, now);
    const kehadiranDikonfirmasi = sudahDikonfirmasi(event);
    const hadirMap = kehadiranDikonfirmasi ? await muatHadir(tx, event.id) : undefined;
    const jumlahKejadian = await tx.kejadianPertandingan.count({ where: { pertandinganId } });
    const k = validasiKejadian(body, { pertandingan: p, timPemain, hadirMap, kehadiranDikonfirmasi, jumlahKejadian });
    await tx.kejadianPertandingan.create({
      data: { pertandinganId, ...k, dibuatOleh: actorId(actor) },
    });
  });
}

/** DELETE /api/events/:id/pertandingan/:pertandinganId/kejadian/:kejadianId (admin). */
async function hapusKejadian(actor, eventIdParam, pertandinganIdParam, kejadianIdParam, deps = {}) {
  const pertandinganId = parseId(pertandinganIdParam, MSG.MATCH_NOT_FOUND);
  const kejadianId = parseId(kejadianIdParam, MSG.KEJADIAN_NOT_FOUND);
  return tulis(deps, eventIdParam, async (tx, event) => {
    await muatPertandinganMilik(tx, event.id, pertandinganId);
    const k = await tx.kejadianPertandingan.findUnique({ where: { id: kejadianId } });
    if (!k || k.pertandinganId !== pertandinganId) throw notFoundError(MSG.KEJADIAN_NOT_FOUND);
    await tx.kejadianPertandingan.delete({ where: { id: kejadianId } });
  });
}

/**
 * PUT /api/events/:id/motm (admin): { playerId } sets, { playerId: null }
 * removes (only null; "" is 400). Setting: A4, A8 (player on a team of the
 * event), A9 (D5).
 */
async function setMotm(actor, eventIdParam, body, deps = {}) {
  if (!isBody(body) || !Object.prototype.hasOwnProperty.call(body, "playerId")) {
    throw validationError(MSG.MOTM_BODY_INVALID);
  }
  const playerId = body.playerId === null ? null : toPositiveId(body.playerId);
  if (Number.isNaN(playerId)) throw validationError(MSG.MOTM_BODY_INVALID);

  return tulis(deps, eventIdParam, async (tx, event, now) => {
    if (playerId === null) {
      await tx.motmEvent.deleteMany({ where: { eventId: event.id } });
      return;
    }
    const { timPemain } = await assertBolehJadwal(tx, event);
    assertSudahMain(event, now);
    if (!timPemain.has(playerId)) throw validationError(MSG.MOTM_NOT_IN_EVENT);
    if (sudahDikonfirmasi(event)) {
      const hadirMap = await muatHadir(tx, event.id);
      if (hadirMap.get(playerId) === false) throw validationError(MSG.MOTM_ABSENT);
    }
    const ditetapkanOleh = actorId(actor);
    await tx.motmEvent.upsert({
      where: { eventId: event.id },
      create: { eventId: event.id, playerId, ditetapkanOleh },
      update: { playerId, ditetapkanOleh },
    });
  });
}

// ---------------------------------------------------------------------------
// Guards for older endpoints (A13-A15). The caller holds the event lock.
// ---------------------------------------------------------------------------

async function jumlahPertandingan(tx, eventId) {
  return tx.pertandingan.count({ where: { eventId } });
}

/** 409 with `message` when the event has at least one match. */
async function assertTanpaPertandingan(tx, eventId, message) {
  if ((await jumlahPertandingan(tx, eventId)) > 0) throw conflictError(message);
}

/** A14: delete event -> 409 when it has matches or a MOTM. */
async function assertBolehHapusEvent(tx, eventId) {
  await assertTanpaPertandingan(tx, eventId, MSG.DELETE_HAS_MATCHES);
  const motm = await tx.motmEvent.findUnique({ where: { eventId } });
  if (motm) throw conflictError(MSG.DELETE_HAS_MATCHES);
}

/**
 * A14: admin removes a participant -> 409 when the event has matches (team
 * rosters are fixed once matches exist; this also covers a player with goals
 * or cards) or the player is the event's MOTM.
 */
async function assertBolehHapusPesertaPertandingan(tx, eventId, playerId) {
  await assertTanpaPertandingan(tx, eventId, MSG.PARTICIPANT_HAS_MATCHES);
  const motm = await tx.motmEvent.findUnique({ where: { eventId } });
  if (motm && motm.playerId === playerId) throw conflictError(MSG.PARTICIPANT_HAS_MATCHES);
}

/**
 * A13 / S3: PUT event guard. When the update is risky (ubahanEventBerisiko)
 * it is refused (409) if the event has matches (UPDATE_HAS_MATCHES) or a
 * MOTM row (UPDATE_HAS_MOTM). Both reads run on `tx` after the caller took
 * the event lock. tglEvent changes are not checked here (owner decision).
 */
async function assertBolehUbahEvent(tx, eventId, existing, updateData, jenisBaru) {
  if (!ubahanEventBerisiko(existing, updateData, jenisBaru)) return;
  await assertTanpaPertandingan(tx, eventId, MSG.UPDATE_HAS_MATCHES);
  const motm = await tx.motmEvent.findUnique({ where: { eventId } });
  if (motm) throw conflictError(MSG.UPDATE_HAS_MOTM);
}

/**
 * Pure. A13: whether an event update touches what matches depend on:
 * jumlahTim, formasi or jenis changes, or status goes to draft/open.
 */
function ubahanEventBerisiko(existing, updateData, jenisBaru) {
  const lama = existing || {};
  if (jenisBaru !== undefined && jenisBaru !== (lama.jenis || "football")) return true;
  if (updateData.jumlahTim !== undefined && updateData.jumlahTim !== lama.jumlahTim) return true;
  if (updateData.formasi !== undefined && updateData.formasi !== lama.formasi) return true;
  if (updateData.status !== undefined && [STATUS.DRAFT, STATUS.OPEN].includes(updateData.status)) return true;
  return false;
}

module.exports = {
  JENIS_KEJADIAN,
  VALID_JENIS_KEJADIAN,
  STATUS_PERTANDINGAN,
  VALID_STATUS_PERTANDINGAN,
  VALID_PUTARAN,
  MIN_MENIT,
  MAX_MENIT,
  MAX_PERTANDINGAN_PER_EVENT,
  MAX_KEJADIAN_PER_PERTANDINGAN,
  MAX_ID,
  MSG,
  buatJadwalRoundRobin,
  hitungSkor,
  hitungKlasemen,
  POIN_MENANG,
  POIN_SERI,
  POIN_KALAH,
  validasiKejadian,
  cekBatasPertandingan,
  rekapPemain,
  hitungStatistikPemain,
  cekSudahMain,
  parseWaktuMulai,
  parseTeksWaktu,
  ubahanEventBerisiko,
  // DB (T2)
  ambilPertandinganEvent,
  buatPertandingan,
  buatRoundRobin,
  ubahPertandingan,
  hapusPertandingan,
  tambahKejadian,
  hapusKejadian,
  setMotm,
  assertTanpaPertandingan,
  assertBolehUbahEvent,
  assertBolehHapusEvent,
  assertBolehHapusPesertaPertandingan,
  // Shared with motmVotingService (not route functions).
  internal: Object.freeze({
    getPrisma,
    nowOf,
    actorId,
    parseId,
    toPositiveId,
    isBody,
    inTransaction,
    muatTim,
    muatHadir,
    STATUS_JADWAL,
    PLAYER_PUBLIK,
  }),
};
