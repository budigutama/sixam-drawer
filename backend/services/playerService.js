/**
 * Player Service
 * Handles player CRUD operations
 */

const prisma = require('./database');
const { validationError, notFoundError } = require('./errors');

/**
 * Normalizes noHp for writes: '' / whitespace / null -> null, otherwise trimmed.
 */
function normalizeNoHp(noHp) {
  if (noHp === null) return null;
  return noHp.trim() || null;
}

/**
 * Builds the Prisma `data` for a partial player update. A field that is
 * missing from the body (undefined) is left out so the stored value is kept.
 * Only noHp can be cleared, by sending '' or null.
 */
function buildPlayerUpdateData(data) {
  const update = {};
  if (data.nama !== undefined) update.nama = data.nama.trim();
  if (data.noHp !== undefined) update.noHp = normalizeNoHp(data.noHp);
  if (data.tglBergabung) update.tglBergabung = new Date(data.tglBergabung);
  if (data.posisiDefault !== undefined) update.posisiDefault = data.posisiDefault;
  if (data.skillPot !== undefined) update.skillPot = data.skillPot;
  if (data.isActive !== undefined) update.isActive = data.isActive;
  return update;
}

function parsePlayerId(id) {
  const n = parseInt(id, 10);
  if (Number.isNaN(n)) {
    throw notFoundError('Player not found');
  }
  return n;
}

class PlayerService {
  /**
   * Get all players with filters
   */
  async getAllPlayers(filters = {}) {
    const { posisi, isActive, skillPot, search } = filters;

    const where = {};

    if (posisi) {
      where.posisiDefault = posisi;
    }

    if (isActive !== undefined) {
      where.isActive = isActive === 'true' || isActive === true;
    }

    if (skillPot) {
      where.skillPot = parseInt(skillPot, 10);
    }

    if (search) {
      where.nama = {
        contains: search
      };
    }

    const players = await prisma.player.findMany({
      where,
      orderBy: [
        { skillPot: 'asc' },
        { posisiDefault: 'asc' },
        { nama: 'asc' }
      ]
    });

    return players;
  }

  /**
   * Get player by ID
   */
  async getPlayerById(id) {
    const player = await prisma.player.findUnique({
      where: { id: parsePlayerId(id) }
    });

    if (!player) {
      throw notFoundError('Player not found');
    }

    return player;
  }

  /**
   * Create new player
   */
  async createPlayer(data) {
    data = data || {};
    if (data.nama === undefined) {
      throw validationError('Nama is required');
    }
    // Validate data
    this.validatePlayerData(data);

    const player = await prisma.player.create({
      data: {
        nama: data.nama.trim(),
        noHp: data.noHp === undefined ? null : normalizeNoHp(data.noHp),
        tglBergabung: new Date(data.tglBergabung),
        posisiDefault: data.posisiDefault,
        skillPot: data.skillPot || 1,
        isActive: data.isActive !== undefined ? data.isActive : true
      }
    });

    return player;
  }

  /**
   * Update player
   */
  async updatePlayer(id, data) {
    data = data || {};
    // Check if player exists
    await this.getPlayerById(id);

    // Validate data
    this.validatePlayerData(data);

    const player = await prisma.player.update({
      where: { id: parsePlayerId(id) },
      data: buildPlayerUpdateData(data)
    });

    return player;
  }

  /**
   * Delete player (soft delete)
   */
  async deletePlayer(id) {
    // Check if player exists
    await this.getPlayerById(id);

    // Soft delete by setting isActive to false
    const player = await prisma.player.update({
      where: { id: parsePlayerId(id) },
      data: { isActive: false }
    });

    return player;
  }

  /**
   * Validate player data
   */
  validatePlayerData(data) {
    const errors = [];

    if (data.nama !== undefined && (typeof data.nama !== 'string' || data.nama.trim().length === 0)) {
      errors.push('Nama is required');
    }

    if (data.posisiDefault && !['GK', 'DEF', 'MID', 'FW'].includes(data.posisiDefault)) {
      errors.push('Invalid position. Must be GK, DEF, MID, or FW');
    }

    if (data.skillPot !== undefined && (data.skillPot < 1 || data.skillPot > 5)) {
      errors.push('Skill pot must be between 1 and 5');
    }

    if (data.noHp !== undefined && data.noHp !== null && typeof data.noHp !== 'string') {
      errors.push('Invalid phone number format. Must start with 08 or +62');
    } else if (data.noHp && data.noHp.trim() && !/^(08|\+62)\d{8,12}$/.test(data.noHp.trim())) {
      errors.push('Invalid phone number format. Must start with 08 or +62');
    }

    if (errors.length > 0) {
      throw validationError(errors.join(', '));
    }
  }

  /**
   * Get player statistics
   */
  async getPlayerStats() {
    const total = await prisma.player.count({
      where: { isActive: true }
    });

    const byPosition = await prisma.player.groupBy({
      by: ['posisiDefault'],
      where: { isActive: true },
      _count: true
    });

    const byPot = await prisma.player.groupBy({
      by: ['skillPot'],
      where: { isActive: true },
      _count: true
    });

    return {
      total,
      byPosition,
      byPot
    };
  }
}

const playerService = new PlayerService();
playerService.buildPlayerUpdateData = buildPlayerUpdateData;

module.exports = playerService;
