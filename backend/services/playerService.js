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

const OWN_PLAYER_DEACTIVATION_ERROR =
  'You cannot deactivate the player linked to your own account.';

/**
 * Rejects deactivating the player linked to the acting user's own account
 * (same rule as "an admin cannot deactivate their own account").
 * @param {{playerId?:number|null}|undefined} actor req.user
 */
function assertNotOwnPlayer(actor, playerId) {
  if (actor && actor.playerId !== undefined && actor.playerId !== null && actor.playerId === playerId) {
    throw validationError(OWN_PLAYER_DEACTIVATION_ERROR);
  }
}

/**
 * Writes a player update. When it sets isActive=false, the linked account is
 * deactivated in the same transaction. Reactivating a player does NOT
 * reactivate the account (owner decision, F2).
 * @param {object} db Prisma client (or a fake in tests)
 */
async function writePlayerUpdate(db, playerId, data) {
  if (data.isActive !== false) {
    return db.player.update({ where: { id: playerId }, data });
  }
  return db.$transaction(async (tx) => {
    const player = await tx.player.update({ where: { id: playerId }, data });
    await tx.user.updateMany({
      where: { playerId, isActive: true },
      data: { isActive: false },
    });
    return player;
  });
}

/**
 * Prisma filter: the player is NOT linked to a self-registered account that
 * is still waiting for approval (daftarMandiri && !isActive &&
 * disetujuiPada IS NULL, rencana 2026-12-19). Used for non-admin readers.
 */
const FILTER_BUKAN_MENUNGGU = Object.freeze({
  OR: [
    { user: { is: null } },
    {
      user: {
        is: { OR: [{ daftarMandiri: false }, { isActive: true }, { disetujuiPada: { not: null } }] },
      },
    },
  ],
});

/** Same rule as FILTER_BUKAN_MENUNGGU, for a loaded `user` (or null). */
function akunMenunggu(user) {
  return Boolean(user) && user.daftarMandiri === true && user.isActive === false && !user.disetujuiPada;
}

/** Admin view: { account: { userId, username, isActive } | null } per player. */
function withAccountSummary(player) {
  const { user, ...rest } = player;
  return {
    ...rest,
    account: user ? { userId: user.id, username: user.username, isActive: user.isActive } : null,
  };
}

class PlayerService {
  /**
   * Get all players with filters
   */
  async getAllPlayers(filters = {}, options = {}) {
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

    const query = {
      where: options.sembunyikanMenunggu ? { AND: [where, FILTER_BUKAN_MENUNGGU] } : where,
      orderBy: [
        { skillPot: 'asc' },
        { posisiDefault: 'asc' },
        { nama: 'asc' }
      ]
    };
    // Account info is for admins only (options.includeAccount).
    if (options.includeAccount) {
      query.include = { user: { select: { id: true, username: true, isActive: true } } };
    }

    const players = await prisma.player.findMany(query);

    return options.includeAccount ? players.map(withAccountSummary) : players;
  }

  /**
   * Get player by ID. options.sembunyikanMenunggu (non-admin readers): a
   * player of a self-registration still waiting for approval is 404.
   */
  async getPlayerById(id, options = {}) {
    const playerId = parsePlayerId(id);
    if (!options.sembunyikanMenunggu) {
      const player = await prisma.player.findUnique({ where: { id: playerId } });
      if (!player) {
        throw notFoundError('Player not found');
      }
      return player;
    }
    const found = await prisma.player.findUnique({
      where: { id: playerId },
      include: { user: { select: { daftarMandiri: true, isActive: true, disetujuiPada: true } } },
    });
    if (!found || akunMenunggu(found.user)) {
      throw notFoundError('Player not found');
    }
    const { user: _user, ...player } = found;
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
  async updatePlayer(id, data, actor) {
    data = data || {};
    // Check if player exists
    await this.getPlayerById(id);

    // Validate data
    this.validatePlayerData(data);

    const playerId = parsePlayerId(id);
    const update = buildPlayerUpdateData(data);
    if (update.isActive === false) {
      assertNotOwnPlayer(actor, playerId);
    }
    return writePlayerUpdate(prisma, playerId, update);
  }

  /**
   * Delete player (soft delete). The linked account is deactivated too.
   */
  async deletePlayer(id, actor) {
    // Check if player exists
    await this.getPlayerById(id);

    const playerId = parsePlayerId(id);
    assertNotOwnPlayer(actor, playerId);
    // Soft delete by setting isActive to false
    return writePlayerUpdate(prisma, playerId, { isActive: false });
  }

  /**
   * Validate player data
   */
  validatePlayerData(data) {
    const errors = [];

    if (data.nama !== undefined && (typeof data.nama !== 'string' || data.nama.trim().length === 0)) {
      errors.push('Nama is required');
    }

    if (data.isActive !== undefined && typeof data.isActive !== 'boolean') {
      errors.push('isActive must be a boolean');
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
playerService.writePlayerUpdate = writePlayerUpdate;
playerService.assertNotOwnPlayer = assertNotOwnPlayer;
playerService.withAccountSummary = withAccountSummary;
playerService.FILTER_BUKAN_MENUNGGU = FILTER_BUKAN_MENUNGGU;
playerService.akunMenunggu = akunMenunggu;
playerService.OWN_PLAYER_DEACTIVATION_ERROR = OWN_PLAYER_DEACTIVATION_ERROR;

module.exports = playerService;
