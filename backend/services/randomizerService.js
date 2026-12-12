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
   * Randomize teams for an event
   * @param {number} eventId - Event ID
   * @returns {Array} Team assignments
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
    const jumlahGk = event.jumlahGk ?? 1;
    const jumlahDef = event.jumlahDef ?? 0;
    const jumlahMid = event.jumlahMid ?? 0;
    const jumlahFw = event.jumlahFw ?? 0;

    // Group participants by position
    const playersByPosition = {
      GK: [],
      DEF: [],
      MID: [],
      FW: []
    };

    (event.participants || []).forEach(p => {
      const pos = p.posisiUntukEvent;
      if (playersByPosition[pos]) {
        playersByPosition[pos].push({
          ...p.player,
          participantId: p.id
        });
      }
    });

    // Initialize teams
    const teams = [];
    const colors = await this.getTeamColors(jumlahTim);

    for (let i = 1; i <= jumlahTim; i++) {
      teams.push({
        teamId: i,
        teamColor: colors[i - 1],
        players: {
          GK: [],
          DEF: [],
          MID: [],
          FW: []
        }
      });
    }

    // Distribute players by pot for fairness
    this.distributeByPot(teams, playersByPosition, 'GK', jumlahGk);
    this.distributeByPot(teams, playersByPosition, 'DEF', jumlahDef);
    this.distributeByPot(teams, playersByPosition, 'MID', jumlahMid);
    this.distributeByPot(teams, playersByPosition, 'FW', jumlahFw);

    return teams;
  }

  /**
   * Distribute players by pot to ensure fairness
   * This maintains the pot-based distribution for balanced teams
   */
  distributeByPot(teams, playersByPosition, position, countPerTeam) {
    const players = playersByPosition[position] || [];

    // Group by skill pot
    const byPot = {};
    players.forEach(p => {
      if (!byPot[p.skillPot]) {
        byPot[p.skillPot] = [];
      }
      byPot[p.skillPot].push(p);
    });

    // Distribute each pot round-robin
    Object.keys(byPot).sort().forEach(pot => {
      const potPlayers = this.shuffleArray(byPot[pot]);
      const teamIndexes = this.shuffleArray(
        Array.from({ length: teams.length }, (_, i) => i)
      );

      potPlayers.forEach((player, idx) => {
        const teamIdx = teamIndexes[idx % teams.length];
        if (teams[teamIdx].players[position].length < countPerTeam) {
          teams[teamIdx].players[position].push(player);
        }
      });
    });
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
   * Save randomized teams to database. Runs in a transaction with the event
   * row locked (registrationService.lockEvent).
   */
  async saveTeamAssignments(eventId, teams) {
    assertEventId(eventId);
    if (
      !Array.isArray(teams) ||
      teams.some(t => !t || typeof t.players !== 'object' || t.players === null)
    ) {
      throw validationError('Invalid teams data.');
    }

    // Same row lock (SELECT ... FOR UPDATE) as registration, so saving teams
    // cannot interleave with a registration or cancellation of this event.
    return this.db.$transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (!isFootballEvent(event)) {
        throw validationError(NOT_FOOTBALL_MSG);
      }

      // Delete existing assignments
      await tx.teamAssignment.deleteMany({
        where: { eventId }
      });

      // Create new assignments
      const assignments = [];

      for (const team of teams) {
        for (const [position, players] of Object.entries(team.players)) {
          for (const player of players) {
            assignments.push({
              eventId,
              playerId: player.id,
              teamNumber: team.teamId,
              teamColor: team.teamColor,
              posisi: position
            });
          }
        }
      }

      await tx.teamAssignment.createMany({
        data: assignments
      });

      // Update event status
      await tx.event.update({
        where: { id: eventId },
        data: { status: 'completed' }
      });

      return assignments;
    }, TX_OPTIONS);
  }
}

const randomizerService = new RandomizerService();
randomizerService.assertDrawable = assertDrawable;
randomizerService.NOT_FOOTBALL_MSG = NOT_FOOTBALL_MSG;

module.exports = randomizerService;
