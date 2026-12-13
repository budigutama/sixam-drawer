/**
 * Randomizer Service
 * Handles team randomization with database integration
 */

const prisma = require('./database');
const { validationError, notFoundError, TX_OPTIONS } = require('./errors');
const { lockEvent } = require('./registrationService');

const NOT_FOOTBALL_MSG = 'Team drawing is only available for football events.';

function isFootballEvent(event) {
  return ((event && event.jenis) || 'football') === 'football';
}

/** 400 unless the event is a football event with a usable team setup. */
function assertDrawable(event) {
  if (!isFootballEvent(event)) {
    throw validationError(NOT_FOOTBALL_MSG);
  }
  if (!Number.isInteger(event.jumlahTim) || event.jumlahTim < 1) {
    throw validationError('Event has no valid formation or number of teams.');
  }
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
   * Player objects only carry public fields (no noHp).
   * @param {number} eventId - Event ID
   * @returns {Promise<{teams: Array, cadangan: Array}>}
   */
  async randomizeEvent(eventId) {
    assertEventId(eventId);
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

    assertDrawable(event);

    const jumlahTim = event.jumlahTim;
    const perTeam = {
      GK: event.jumlahGk ?? 1,
      DEF: event.jumlahDef ?? 0,
      MID: event.jumlahMid ?? 0,
      FW: event.jumlahFw ?? 0
    };

    // Group participants by position; anything else is a reserve.
    const playersByPosition = { GK: [], DEF: [], MID: [], FW: [] };
    const cadangan = [];

    (event.participants || []).forEach(p => {
      if (!p || !p.player) return;
      const pos = p.posisiUntukEvent;
      if (POSITIONS.includes(pos)) {
        playersByPosition[pos].push(publicPlayer(p.player));
      } else {
        cadangan.push(reservePlayer(p.player, pos));
      }
    });

    // Initialize teams
    const teams = [];
    const colors = await this.getTeamColors(jumlahTim);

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

    // Group by skill pot
    const byPot = new Map();
    players.forEach(p => {
      const key = p.skillPot ?? null;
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
   * Save drawn teams. Runs in a transaction with the event row locked
   * (registrationService.lockEvent, same lock as registration). Everything is
   * validated against the locked event and its current participants before
   * anything is written. Status: draft/open -> closed; others unchanged.
   * Attendance confirmation (F4) does not block saving.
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
            player: { select: { id: true, nama: true, skillPot: true } }
          }
        });
        const playersById = new Map(
          participants.map(p => [p.playerId, p.player || { id: p.playerId }])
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

        return formatTeams(assignments, playersById);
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

const fmt = (msg, vars) => msg.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));

/** Public player fields sent in drawing results (never noHp). */
function publicPlayer(player) {
  return {
    id: player.id,
    nama: player.nama,
    skillPot: player.skillPot,
    posisiDefault: player.posisiDefault ?? null
  };
}

/** Reserve entry: public fields plus the position the player registered for. */
function reservePlayer(player, posisi) {
  return { ...publicPlayer(player), posisiUntukEvent: posisi ?? null };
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

/** Same shape as eventService.getEventById(...).teams. */
function formatTeams(assignments, playersById) {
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
    byTeam.get(a.teamNumber).players[a.posisi].push({
      id: a.playerId,
      nama: p.nama,
      skillPot: p.skillPot
    });
  }
  return [...byTeam.values()].sort((x, y) => x.teamNumber - y.teamNumber);
}

const randomizerService = new RandomizerService();
randomizerService.assertDrawable = assertDrawable;
randomizerService.NOT_FOOTBALL_MSG = NOT_FOOTBALL_MSG;
randomizerService.SAVE_MSG = SAVE_MSG;

module.exports = randomizerService;
