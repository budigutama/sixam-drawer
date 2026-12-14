/**
 * Randomizer Service
 * Handles team randomization with database integration
 */

const prisma = require('./database');
const { validationError, notFoundError, TX_OPTIONS } = require('./errors');
const { lockEvent, footballLayout } = require('./registrationService');
const pertandinganService = require('./pertandinganService');
const { potEfektif } = require('./potEventService');

const NOT_FOOTBALL_MSG = 'Team drawing is only available for football events.';

function isFootballEvent(event) {
  return ((event && event.jenis) || 'football') === 'football';
}

/**
 * 400 unless the event is a football event with a usable team setup.
 * Capacity comes from `formasi` x jumlahTim via the same footballLayout as the
 * registration quota (not the jumlahGk/Def/Mid/Fw columns, which may be null
 * on older events). Returns the per-team formation { GK, DEF, MID, FW, total }.
 */
function assertDrawable(event) {
  if (!isFootballEvent(event)) {
    throw validationError(NOT_FOOTBALL_MSG);
  }
  const layout = footballLayout(event);
  if (!layout || !(layout.formation.total > 0)) {
    throw validationError('Event has no valid formation or number of teams.');
  }
  return layout.formation;
}

function assertEventId(eventId) {
  if (!Number.isInteger(eventId)) {
    throw notFoundError('Event not found');
  }
}

class RandomizerService {
  constructor() {
    // Tests may replace this with a fake client.
    this.db = prisma;
  }

  /**
   * Shuffle array using Fisher-Yates algorithm
   * @param {Array} array - Array to shuffle
   * @returns {Array} Shuffled array
   */
  shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * Randomize teams for an event.
   * Players over the formation capacity (formation x jumlahTim) and football
   * participants without a valid position are returned as `cadangan`.
   * Player objects only carry public fields (no noHp) plus `pot`, the
   * effective pot for this event (potUntukEvent ?? skillPot), which is what
   * distributeByPot uses (B7).
   * Optional body { warna: string[] } (B4): one active team color per team,
   * given in order to team 1..n (players are still shuffled). Without
   * `warna` the active colors are shuffled as before.
   * @param {number} eventId - Event ID
   * @param {object} [body] request body
   * @returns {Promise<{teams: Array, cadangan: Array}>}
   */
  async randomizeEvent(eventId, body) {
    assertEventId(eventId);
    const warnaInput = readWarna(body);
    // Get event with participants
    const event = await this.db.event.findUnique({
      where: { id: eventId },
      include: {
        participants: {
          include: {
            player: true
          }
        }
      }
    });

    if (!event) {
      throw notFoundError('Event not found');
    }

    const formation = assertDrawable(event);

    const jumlahTim = event.jumlahTim;
    // Same source as the registration quota (formasi), see assertDrawable.
    const perTeam = {
      GK: formation.GK,
      DEF: formation.DEF,
      MID: formation.MID,
      FW: formation.FW
    };

    // Group participants by position; anything else is a reserve.
    const playersByPosition = { GK: [], DEF: [], MID: [], FW: [] };
    const cadangan = [];

    (event.participants || []).forEach(p => {
      if (!p || !p.player) return;
      const pos = p.posisiUntukEvent;
      if (POSITIONS.includes(pos)) {
        playersByPosition[pos].push(publicPlayer(p.player, potEfektif(p)));
      } else {
        cadangan.push(reservePlayer(publicPlayer(p.player, potEfektif(p)), pos));
      }
    });

    // Initialize teams
    const teams = [];
    const colors = warnaInput === undefined
      ? await this.getTeamColors(jumlahTim)
      : await this.resolveWarna(warnaInput, jumlahTim);

    for (let i = 1; i <= jumlahTim; i++) {
      teams.push({
        teamId: i,
        teamColor: colors[i - 1] || `Tim ${i}`,
        players: { GK: [], DEF: [], MID: [], FW: [] }
      });
    }

    // Distribute players by pot for fairness; overflow becomes reserve.
    for (const pos of POSITIONS) {
      const sisa = this.distributeByPot(teams, playersByPosition, pos, perTeam[pos]);
      sisa.forEach(pl => cadangan.push(reservePlayer(pl, pos)));
    }

    return { teams, cadangan };
  }

  /**
   * Distribute players by pot to ensure fairness.
   * Within each pot (lowest first) every player goes to the team that still
   * has room at this position and has the fewest players there; ties are
   * broken by a per-pot shuffled team order. A full team is skipped, so no
   * player is dropped while another team still has room.
   * @returns {Array} players that did not fit in any team (capacity reached)
   */
  distributeByPot(teams, playersByPosition, position, countPerTeam) {
    const players = playersByPosition[position] || [];
    const cap = Number.isInteger(countPerTeam) && countPerTeam > 0 ? countPerTeam : 0;
    const overflow = [];

    // Group by effective pot (`pot`, B7); falls back to skillPot.
    const byPot = new Map();
    players.forEach(p => {
      const key = (p.pot !== undefined ? p.pot : p.skillPot) ?? null;
      if (!byPot.has(key)) byPot.set(key, []);
      byPot.get(key).push(p);
    });

    const potKeys = [...byPot.keys()].sort((a, b) => {
      if (a === null) return 1;
      if (b === null) return -1;
      return Number(a) - Number(b);
    });

    potKeys.forEach(pot => {
      const potPlayers = this.shuffleArray(byPot.get(pot));
      const order = this.shuffleArray(
        Array.from({ length: teams.length }, (_, i) => i)
      );

      potPlayers.forEach(player => {
        let best = -1;
        for (const idx of order) {
          const n = teams[idx].players[position].length;
          if (n >= cap) continue;
          if (best === -1 || n < teams[best].players[position].length) {
            best = idx;
          }
        }
        if (best === -1) {
          overflow.push(player);
        } else {
          teams[best].players[position].push(player);
        }
      });
    });

    return overflow;
  }

  /**
   * Get team colors from database
   */
  async getTeamColors(numTeams) {
    const colors = await this.db.teamColor.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      take: numTeams
    });

    return this.shuffleArray(colors.map(c => c.colorName));
  }

  /**
   * Validates the colors chosen by the admin (B4): exactly jumlahTim items,
   * each 1..30 characters after trim, unique (case-insensitive) and the name
   * of an ACTIVE team color (case-insensitive). Returns the stored names, in
   * the given order.
   */
  async resolveWarna(warna, jumlahTim) {
    if (!Array.isArray(warna)) {
      throw validationError(WARNA_MSG.INVALID);
    }
    if (warna.length !== jumlahTim) {
      throw validationError(fmt(WARNA_MSG.COUNT, { n: jumlahTim }));
    }
    const keys = new Set();
    const trimmed = warna.map(w => {
      const name = typeof w === 'string' ? w.trim() : '';
      if (!name || name.length > MAX_COLOR_LENGTH) {
        throw validationError(WARNA_MSG.ITEM);
      }
      const key = name.toLowerCase();
      if (keys.has(key)) {
        throw validationError(WARNA_MSG.DUPLICATE);
      }
      keys.add(key);
      return name;
    });

    const active = await this.db.teamColor.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      select: { colorName: true }
    });
    const byKey = new Map();
    for (const c of active || []) {
      if (c && typeof c.colorName === 'string') {
        const key = c.colorName.trim().toLowerCase();
        if (!byKey.has(key)) byKey.set(key, c.colorName);
      }
    }
    return trimmed.map(name => {
      const stored = byKey.get(name.toLowerCase());
      if (stored === undefined) {
        throw validationError(WARNA_MSG.NOT_ACTIVE);
      }
      return stored;
    });
  }

  /**
   * Save drawn teams. Runs in a transaction with the event row locked
   * (registrationService.lockEvent, same lock as registration). Everything is
   * validated against the locked event and its current participants before
   * anything is written. Status: draft/open -> closed; others unchanged.
   * Attendance confirmation (F4) does not block saving, but an event that
   * already has matches (F5b, A15) cannot be saved again (409): matches refer
   * to the saved team numbers.
   * @returns {Promise<Array>} teams in the GET /api/events/:id/teams format
   */
  async saveTeamAssignments(eventId, teams) {
    assertEventId(eventId);
    if (
      !Array.isArray(teams) ||
      teams.some(t => !t || typeof t !== 'object' || typeof t.players !== 'object' || t.players === null || Array.isArray(t.players))
    ) {
      throw validationError(SAVE_MSG.INVALID);
    }

    try {
      return await this.db.$transaction(async (tx) => {
        const event = await lockEvent(tx, eventId);
        if (!isFootballEvent(event)) {
          throw validationError(NOT_FOOTBALL_MSG);
        }
        assertDrawable(event);

        const participants = await tx.eventParticipant.findMany({
          where: { eventId },
          select: {
            playerId: true,
            potUntukEvent: true,
            player: { select: { id: true, nama: true, skillPot: true } }
          }
        });
        // F5b (A15): matches refer to the saved team numbers.
        await pertandinganService.assertTanpaPertandingan(
          tx,
          eventId,
          pertandinganService.MSG.SAVE_TEAMS_HAS_MATCHES
        );
        const playersById = new Map(
          participants.map(p => [
            p.playerId,
            { ...(p.player || { id: p.playerId }), pot: potEfektif(p) }
          ])
        );

        const assignments = validateTeams(teams, event, playersById);

        await tx.teamAssignment.deleteMany({ where: { eventId } });
        await tx.teamAssignment.createMany({
          data: assignments.map(a => ({ eventId, ...a }))
        });

        if (STATUS_TO_CLOSE.includes(event.status)) {
          await tx.event.update({
            where: { id: eventId },
            data: { status: 'closed' }
          });
        }

        // save-teams is admin only: include the effective pot (B9).
        return formatTeams(assignments, playersById, { withPot: true });
      }, TX_OPTIONS);
    } catch (err) {
      // Foreign key failure (player/event removed concurrently): client error.
      if (err && err.code === 'P2003') {
        throw validationError(SAVE_MSG.FK);
      }
      throw err;
    }
  }
}

const POSITIONS = Object.freeze(['GK', 'DEF', 'MID', 'FW']);
const STATUS_TO_CLOSE = Object.freeze(['draft', 'open']);
const MAX_COLOR_LENGTH = 30;

const SAVE_MSG = Object.freeze({
  INVALID: 'Invalid teams data.',
  EMPTY: 'At least one team is required.',
  TEAM_COUNT: 'Number of teams must match the event (expected {n}).',
  TEAM_ID: 'Each teamId must be a unique whole number from 1 to {n}.',
  COLOR: 'Each team needs a color of 1 to 30 characters.',
  COLOR_DUP: 'Each team must have a different color.',
  POSITION: 'Unknown position. Allowed: GK, DEF, MID, FW.',
  PLAYER_ID: 'Each player must have a valid id.',
  NOT_PARTICIPANT: 'Player {id} is not a participant of this event.',
  DUPLICATE: 'Player {id} appears more than once.',
  NO_PLAYERS: 'At least one player must be assigned to a team.',
  FK: 'Player or event no longer exists. Reload and try again.'
});

/** Errors for the optional `warna` of POST /api/events/:id/randomize (B4). */
const WARNA_MSG = Object.freeze({
  INVALID: 'warna must be a list of team colors.',
  COUNT: 'warna must have exactly one color per team ({n}).',
  ITEM: 'Each color in warna must be text of 1 to 30 characters.',
  DUPLICATE: 'Each team must have a different color.',
  NOT_ACTIVE: 'Each color in warna must be an active team color.'
});

/**
 * `warna` from the randomize body. undefined = not sent (old behavior); any
 * other value (including null) is validated by resolveWarna.
 */
function readWarna(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(body, 'warna')) return undefined;
  return body.warna;
}

const fmt = (msg, vars) => msg.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));

/**
 * Public player fields sent in drawing results (never noHp). `pot` is the
 * effective pot for the event (admin-only endpoint); defaults to skillPot.
 */
function publicPlayer(player, pot) {
  return {
    id: player.id,
    nama: player.nama,
    skillPot: player.skillPot,
    pot: pot !== undefined ? pot : (player.skillPot ?? null),
    posisiDefault: player.posisiDefault ?? null
  };
}

/** Reserve entry: a publicPlayer plus the position the player registered for. */
function reservePlayer(pub, posisi) {
  return { ...pub, posisiUntukEvent: posisi ?? null };
}

/**
 * Validates the client body against the locked event and its participants.
 * @returns {Array<{playerId, teamNumber, teamColor, posisi}>}
 */
function validateTeams(teams, event, playersById) {
  const n = event.jumlahTim;
  if (teams.length === 0) {
    throw validationError(SAVE_MSG.EMPTY);
  }
  if (teams.length !== n) {
    throw validationError(fmt(SAVE_MSG.TEAM_COUNT, { n }));
  }

  const teamIds = new Set();
  const colors = new Set();
  const seenPlayers = new Set();
  const assignments = [];

  for (const team of teams) {
    const teamId = team.teamId;
    if (!Number.isInteger(teamId) || teamId < 1 || teamId > n || teamIds.has(teamId)) {
      throw validationError(fmt(SAVE_MSG.TEAM_ID, { n }));
    }
    teamIds.add(teamId);

    const color = typeof team.teamColor === 'string' ? team.teamColor.trim() : '';
    if (!color || color.length > MAX_COLOR_LENGTH) {
      throw validationError(SAVE_MSG.COLOR);
    }
    const colorKey = color.toLowerCase();
    if (colors.has(colorKey)) {
      throw validationError(SAVE_MSG.COLOR_DUP);
    }
    colors.add(colorKey);

    for (const [posisi, players] of Object.entries(team.players)) {
      if (!POSITIONS.includes(posisi)) {
        throw validationError(SAVE_MSG.POSITION);
      }
      if (!Array.isArray(players)) {
        throw validationError(SAVE_MSG.INVALID);
      }
      for (const player of players) {
        const id = player && typeof player === 'object' ? player.id : undefined;
        if (!Number.isInteger(id)) {
          throw validationError(SAVE_MSG.PLAYER_ID);
        }
        if (!playersById.has(id)) {
          throw validationError(fmt(SAVE_MSG.NOT_PARTICIPANT, { id }));
        }
        if (seenPlayers.has(id)) {
          throw validationError(fmt(SAVE_MSG.DUPLICATE, { id }));
        }
        seenPlayers.add(id);
        assignments.push({ playerId: id, teamNumber: teamId, teamColor: color, posisi });
      }
    }
  }

  if (assignments.length === 0) {
    throw validationError(SAVE_MSG.NO_PLAYERS);
  }
  return assignments;
}

/**
 * Same shape as eventService.getEventById(...).teams. With { withPot: true }
 * (admin responses only, B9) each player also gets `pot` (effective pot).
 */
function formatTeams(assignments, playersById, { withPot = false } = {}) {
  const byTeam = new Map();
  for (const a of assignments) {
    if (!byTeam.has(a.teamNumber)) {
      byTeam.set(a.teamNumber, {
        teamNumber: a.teamNumber,
        teamColor: a.teamColor,
        players: { GK: [], DEF: [], MID: [], FW: [] }
      });
    }
    const p = playersById.get(a.playerId) || {};
    // Unknown positions (legacy rows) get their own bucket, like getEventById.
    const bucket = byTeam.get(a.teamNumber).players;
    if (!Object.hasOwn(bucket, a.posisi)) {
      Object.defineProperty(bucket, a.posisi, { value: [], enumerable: true, writable: true, configurable: true });
    }
    const entry = {
      id: a.playerId,
      nama: p.nama,
      skillPot: p.skillPot
    };
    if (withPot) entry.pot = p.pot !== undefined ? p.pot : (p.skillPot ?? null);
    bucket[a.posisi].push(entry);
  }
  return [...byTeam.values()].sort((x, y) => x.teamNumber - y.teamNumber);
}

const randomizerService = new RandomizerService();
randomizerService.assertDrawable = assertDrawable;
randomizerService.NOT_FOOTBALL_MSG = NOT_FOOTBALL_MSG;
randomizerService.SAVE_MSG = SAVE_MSG;
randomizerService.formatTeams = formatTeams;
randomizerService.WARNA_MSG = WARNA_MSG;

module.exports = randomizerService;
