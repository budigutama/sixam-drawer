/**
 * Pertandingan Service (F5b)
 * Match schedule, goals/cards (kejadian), score and per-player stats.
 *
 * T1 holds only PURE helpers (no Prisma, no clock). The transactional
 * functions (lockEvent, A1-A4, A11-A16) come in T2 and call these helpers.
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

const { validationError, conflictError } = require("./errors");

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

/** Like toPositiveInt but null/undefined/"" mean "no value" (null). */
function toOptionalPositiveInt(value) {
  if (value === null || value === undefined || value === "") return null;
  return toPositiveInt(value);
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

  const playerId = toOptionalPositiveInt(input.playerId);
  if (Number.isNaN(playerId)) throw validationError(MSG.PLAYER_ID_INVALID);
  const assistPlayerId = toOptionalPositiveInt(input.assistPlayerId);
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
  MSG,
  buatJadwalRoundRobin,
  hitungSkor,
  validasiKejadian,
  cekBatasPertandingan,
  rekapPemain,
};
