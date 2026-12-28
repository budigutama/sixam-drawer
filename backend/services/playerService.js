/**
 * Player Service
 * Handles player CRUD operations
 */

const prisma = require('./database');
const { validationError, notFoundError } = require('./errors');
const { pemainDisembunyikan, FILTER_PEMAIN_TERVERIFIKASI } = require('./statusAkun');
const { batalkanPermintaanMenunggu } = require('./permintaanResetPassword');
const { normalisasiEmail, emailValid, PESAN_EMAIL_TIDAK_VALID, POLA_KARAKTER_KONTROL } = require('./emailPemain');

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
 * Only noHp and email can be cleared, by sending '' or null.
 */
function buildPlayerUpdateData(data) {
  const update = {};
  if (data.nama !== undefined) update.nama = data.nama.trim();
  if (data.noHp !== undefined) update.noHp = normalizeNoHp(data.noHp);
  if (data.email !== undefined) update.email = normalisasiEmail(data.email);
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
async function writePlayerUpdate(db, playerId, data, actor) {
  if (data.isActive !== false) {
    return db.player.update({ where: { id: playerId }, data });
  }
  const now = new Date();
  return db.$transaction(async (tx) => {
    const player = await tx.player.update({ where: { id: playerId }, data });
    await tx.user.updateMany({
      where: { playerId, isActive: true },
      data: { isActive: false },
    });
    // Lupa password (rencana 2026-12-23): the linked account's waiting
    // request is closed too ('dibatalkan').
    await batalkanPermintaanMenunggu(tx, { user: { is: { playerId } } }, actor && actor.id, now);
    return player;
  });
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
      // Non-admin readers: players of self-registered accounts that are not
      // verified yet (active or not) are hidden (statusAkun, P4).
      where: options.sembunyikanUnverified ? { AND: [where, FILTER_PEMAIN_TERVERIFIKASI] } : where,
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
   * Get player by ID. options.sembunyikanUnverified (non-admin readers): a
   * player of a self-registered account not verified yet is 404 (except
   * a claim account waiting for approval, statusAkun.pemainDisembunyikan).
   */
  async getPlayerById(id, options = {}) {
    const playerId = parsePlayerId(id);
    if (!options.sembunyikanUnverified) {
      const player = await prisma.player.findUnique({ where: { id: playerId } });
      if (!player) {
        throw notFoundError('Player not found');
      }
      return player;
    }
    const found = await prisma.player.findUnique({
      where: { id: playerId },
      include: { user: { select: { daftarMandiri: true, isActive: true, disetujuiPada: true, klaimPemain: true } } },
    });
    if (!found || pemainDisembunyikan(found.user)) {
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
        email: normalisasiEmail(data.email),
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
    return writePlayerUpdate(prisma, playerId, update, actor);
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
    return writePlayerUpdate(prisma, playerId, { isActive: false }, actor);
  }

  /**
   * Validate player data
   */
  validatePlayerData(data) {
    const errors = [];

    if (data.nama !== undefined && (typeof data.nama !== 'string' || data.nama.trim().length === 0)) {
      errors.push('Nama is required');
    } else if (data.nama !== undefined && POLA_KARAKTER_KONTROL.test(data.nama.trim())) {
      // Same rule as POST /api/daftar (daftarService.validasiNama).
      errors.push('Nama tidak valid.');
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

    if (!emailValid(data.email)) {
      errors.push(PESAN_EMAIL_TIDAK_VALID);
    }

    if (errors.length > 0) {
      throw validationError(errors.join(', '));
    }
  }

  /**
   * Get player statistics (active players).
   * options.sembunyikanUnverified (default true, fail-closed): leave out
   * players of self-registered accounts not verified yet, like the member
   * player list. GET /api/players-stats passes false only for admins.
   */
  async getPlayerStats(options = {}, deps = {}) {
    const db = deps.prisma || prisma;
    const where = options.sembunyikanUnverified === false
      ? { isActive: true }
      : { isActive: true, AND: [FILTER_PEMAIN_TERVERIFIKASI] };

    const total = await db.player.count({ where });

    const byPosition = await db.player.groupBy({
      by: ['posisiDefault'],
      where,
      _count: true
    });

    const byPot = await db.player.groupBy({
      by: ['skillPot'],
      where,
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
playerService.FILTER_PEMAIN_TERVERIFIKASI = FILTER_PEMAIN_TERVERIFIKASI;
playerService.OWN_PLAYER_DEACTIVATION_ERROR = OWN_PLAYER_DEACTIVATION_ERROR;

module.exports = playerService;
