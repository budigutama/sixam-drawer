/**
 * Event Service
 * Handles event CRUD operations
 */

const prisma = require('./database');
const formationService = require('./formationService');
const registrationService = require('./registrationService');
const { validationError, notFoundError, conflictError } = require('./errors');

const { JENIS, VALID_JENIS, STATUS, VALID_STATUS, isFootball, assertKuotaCukup, lockEvent } = registrationService;

const MAX_JUDUL = 200;
const MAX_JENIS_KEGIATAN = 100;

function parseId(id, notFoundMessage) {
  const n = parseInt(id, 10);
  if (Number.isNaN(n)) {
    throw notFoundError(notFoundMessage);
  }
  return n;
}

/** Integer from a number or a digit string; NaN otherwise ("1.5", "abc", true). */
function toInt(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : NaN;
  }
  if (typeof value === 'string' && /^\s*-?\d+\s*$/.test(value)) {
    return parseInt(value, 10);
  }
  return NaN;
}

const isBlank = (v) => v === null || (typeof v === 'string' && v.trim() === '');

function isValidDate(value) {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  return !Number.isNaN(new Date(value).getTime());
}

/**
 * Builds the Prisma `data` for a partial event update. Fields missing from the
 * body (undefined) are left out so the stored value is kept. notes is
 * written as sent ('' or null clears it). Values are assumed validated
 * (validateEventData). Per-type rules are applied by normalizeEventInput.
 */
function buildEventUpdateData(data) {
  const updateData = {};

  if (data.notes !== undefined) {
    updateData.notes = data.notes;
  }

  if (data.judul) {
    updateData.judul = data.judul;
  }

  if (data.tglEvent) {
    updateData.tglEvent = new Date(data.tglEvent);
  }

  if (data.jumlahTim) {
    updateData.jumlahTim = parseInt(data.jumlahTim, 10);
  }

  if (data.formasi) {
    const formationData = formationService.parseFormation(data.formasi);
    updateData.formasi = data.formasi;
    updateData.jumlahGk = formationData.GK;
    updateData.jumlahDef = formationData.DEF;
    updateData.jumlahMid = formationData.MID;
    updateData.jumlahFw = formationData.FW;
  }

  // F3 fields
  if (data.jenis !== undefined) {
    updateData.jenis = data.jenis;
  }

  if (data.status !== undefined) {
    updateData.status = data.status;
  }

  if (data.nilaiPoin !== undefined) {
    updateData.nilaiPoin = toInt(data.nilaiPoin);
  }

  if (data.jenisKegiatan !== undefined) {
    updateData.jenisKegiatan = isBlank(data.jenisKegiatan) ? null : String(data.jenisKegiatan).trim();
  }

  if (data.kuota !== undefined) {
    updateData.kuota = isBlank(data.kuota) ? null : toInt(data.kuota);
  }

  if (data.batasDaftar !== undefined) {
    updateData.batasDaftar = isBlank(data.batasDaftar) ? null : new Date(data.batasDaftar);
  }

  return updateData;
}

const FOOTBALL_ONLY_FIELDS = Object.freeze(['jumlahTim', 'formasi', 'jumlahDef', 'jumlahMid', 'jumlahFw']);

/**
 * Pure. Validates a create (existing = null) or update body against the
 * event type and returns the Prisma data plus the resulting event.
 * - football: formasi and jumlahTim required (from body or stored event);
 *   kuota and jenisKegiatan are not used (null).
 * - non_football: jenisKegiatan required; kuota optional (>= 1, null = no
 *   limit); formasi/jumlahTim in the body are ignored and stored as null.
 * @returns {{ data: object, effective: object }}
 */
function normalizeEventInput(input, existing = null) {
  const body = input && typeof input === 'object' ? input : {};
  const isCreate = !existing;
  const jenis = body.jenis !== undefined ? body.jenis : (existing && existing.jenis) || JENIS.FOOTBALL;

  // Fields that are ignored for this type are not validated.
  const checked = { ...body };
  if (jenis === JENIS.NON_FOOTBALL) {
    delete checked.formasi;
    delete checked.jumlahTim;
  }
  eventServiceValidate(checked, { isCreate });

  const data = buildEventUpdateData(checked);
  const errors = [];

  if (jenis === JENIS.FOOTBALL) {
    const formasi = data.formasi !== undefined ? data.formasi : existing && existing.formasi;
    const jumlahTim = data.jumlahTim !== undefined ? data.jumlahTim : existing && existing.jumlahTim;
    if (!formasi) errors.push('Formasi is required for football events');
    if (!jumlahTim) errors.push('jumlahTim is required for football events');
    // Not used by football events.
    delete data.kuota;
    delete data.jenisKegiatan;
    if (isCreate || (existing && existing.jenis !== JENIS.FOOTBALL)) {
      data.kuota = null;
      data.jenisKegiatan = null;
    }
  } else {
    const jenisKegiatan =
      data.jenisKegiatan !== undefined ? data.jenisKegiatan : existing && existing.jenisKegiatan;
    if (!jenisKegiatan) errors.push('jenisKegiatan is required for non-football events');
    for (const f of FOOTBALL_ONLY_FIELDS) data[f] = null;
  }

  if (errors.length > 0) {
    throw validationError(errors.join(', '));
  }

  if (isCreate) {
    data.jenis = jenis;
    if (data.status === undefined) data.status = STATUS.DRAFT;
    if (!data.notes) data.notes = null;
  }

  return { data, effective: { ...(existing || {}), ...data, jenis } };
}

/**
 * Validates the fields present in an event body (create or update).
 * Throws a 400 ServiceError listing every problem.
 */
function eventServiceValidate(data, { isCreate = false } = {}) {
  const errors = [];

  if (isCreate && (data.judul === undefined || data.judul === null)) {
    errors.push('Judul is required');
  } else if (data.judul !== undefined && (typeof data.judul !== 'string' || data.judul.trim().length === 0)) {
    errors.push('Judul is required');
  }

  if (typeof data.judul === 'string' && data.judul.trim().length > MAX_JUDUL) {
    errors.push('Judul must be less than 200 characters');
  }

  if (isCreate && (data.tglEvent === undefined || data.tglEvent === null || data.tglEvent === '')) {
    errors.push('tglEvent is required');
  } else if (data.tglEvent !== undefined && data.tglEvent !== null && data.tglEvent !== '' && !isValidDate(data.tglEvent)) {
    errors.push('tglEvent must be a valid date');
  }

  if (data.jumlahTim !== undefined) {
    const numTeams = parseInt(data.jumlahTim, 10);
    if (isNaN(numTeams) || numTeams < 2 || numTeams > 10) {
      errors.push('Number of teams must be between 2 and 10');
    }
  }

  if (data.formasi !== undefined && data.formasi !== null && typeof data.formasi !== 'string') {
    errors.push('Invalid formation format. Expected: DEF-MID-FW (e.g., "4-4-2")');
  } else if (data.formasi) {
    try {
      formationService.parseFormation(data.formasi);
    } catch (error) {
      errors.push(error.message);
    }
  }

  if (data.jenis !== undefined && !VALID_JENIS.includes(data.jenis)) {
    errors.push(`jenis must be one of: ${VALID_JENIS.join(', ')}`);
  }

  if (data.status !== undefined && !VALID_STATUS.includes(data.status)) {
    errors.push(`status must be one of: ${VALID_STATUS.join(', ')}`);
  }

  if (data.nilaiPoin !== undefined) {
    const n = toInt(data.nilaiPoin);
    if (Number.isNaN(n) || n < 0) {
      errors.push('nilaiPoin must be a whole number >= 0');
    }
  }

  if (data.kuota !== undefined && !isBlank(data.kuota)) {
    const n = toInt(data.kuota);
    if (Number.isNaN(n) || n < 1) {
      errors.push('kuota must be a whole number >= 1 (or empty for no limit)');
    }
  }

  if (data.batasDaftar !== undefined && !isBlank(data.batasDaftar) && !isValidDate(data.batasDaftar)) {
    errors.push('batasDaftar must be a valid date');
  }

  if (data.jenisKegiatan !== undefined && !isBlank(data.jenisKegiatan)) {
    if (typeof data.jenisKegiatan !== 'string') {
      errors.push('jenisKegiatan must be text');
    } else if (data.jenisKegiatan.trim().length > MAX_JENIS_KEGIATAN) {
      errors.push('jenisKegiatan must be less than 100 characters');
    }
  }

  if (errors.length > 0) {
    throw validationError(errors.join(', '));
  }
}

class EventService {
  constructor() {
    // Tests may replace this with a fake client.
    this.db = prisma;
  }

  /**
   * Get all events with pagination. Filters: ?status=, ?jenis=
   */
  async getAllEvents(options = {}) {
    const { status, jenis, limit = 20, offset = 0 } = options;

    const where = {};
    if (status !== undefined && status !== '') {
      if (typeof status !== 'string' || !VALID_STATUS.includes(status)) {
        throw validationError(`status must be one of: ${VALID_STATUS.join(', ')}`);
      }
      where.status = status;
    }
    if (jenis !== undefined && jenis !== '') {
      if (typeof jenis !== 'string' || !VALID_JENIS.includes(jenis)) {
        throw validationError(`jenis must be one of: ${VALID_JENIS.join(', ')}`);
      }
      where.jenis = jenis;
    }

    const [events, total] = await Promise.all([
      this.db.event.findMany({
        where,
        include: {
          _count: {
            select: {
              participants: true,
              assignments: true
            }
          }
        },
        orderBy: { tglEvent: 'desc' },
        take: parseInt(limit, 10),
        skip: parseInt(offset, 10)
      }),
      this.db.event.count({ where })
    ]);

    return {
      events,
      pagination: {
        total,
        limit: parseInt(limit, 10),
        offset: parseInt(offset, 10)
      }
    };
  }

  /**
   * Get event by ID with full details
   */
  async getEventById(id) {
    const event = await this.db.event.findUnique({
      where: { id: parseId(id, 'Event not found') },
      include: {
        participants: {
          include: {
            player: true
          }
        },
        assignments: {
          include: {
            player: true
          },
          orderBy: [
            { teamNumber: 'asc' },
            { posisi: 'asc' }
          ]
        }
      }
    });

    if (!event) {
      throw notFoundError('Event not found');
    }

    // Format teams from assignments
    if (event.assignments && event.assignments.length > 0) {
      const teamsMap = {};

      event.assignments.forEach(assignment => {
        if (!teamsMap[assignment.teamNumber]) {
          teamsMap[assignment.teamNumber] = {
            teamNumber: assignment.teamNumber,
            teamColor: assignment.teamColor,
            players: {
              GK: [],
              DEF: [],
              MID: [],
              FW: []
            }
          };
        }

        const bucket = teamsMap[assignment.teamNumber].players;
        if (!bucket[assignment.posisi]) bucket[assignment.posisi] = [];
        bucket[assignment.posisi].push({
          id: assignment.player.id,
          nama: assignment.player.nama,
          skillPot: assignment.player.skillPot
        });
      });

      event.teams = Object.values(teamsMap);
    }

    return event;
  }

  /**
   * Create new event (football or non_football). Status defaults to 'draft'.
   */
  async createEvent(data) {
    const { data: createData } = normalizeEventInput(data || {}, null);
    return this.db.event.create({ data: createData });
  }

  /**
   * Update event. Runs in a transaction with the event row locked so the
   * participant count used for the quota check cannot change meanwhile.
   * - jenis cannot change once the event has participants (409)
   * - formasi / jumlahTim / kuota cannot drop below the registered
   *   participants (409)
   */
  async updateEvent(id, data) {
    const eventId = parseId(id, 'Event not found');
    const body = data || {};

    return this.db.$transaction(async (tx) => {
      const existing = await lockEvent(tx, eventId);
      const participants = await tx.eventParticipant.findMany({
        where: { eventId },
        select: { id: true, playerId: true, posisiUntukEvent: true }
      });

      const oldJenis = existing.jenis || JENIS.FOOTBALL;
      if (VALID_JENIS.includes(body.jenis) && body.jenis !== oldJenis && participants.length > 0) {
        throw conflictError('Event type (jenis) cannot be changed once the event has participants.');
      }

      const { data: updateData, effective } = normalizeEventInput(body, existing);

      assertKuotaCukup(effective, participants);

      return tx.event.update({
        where: { id: eventId },
        data: updateData
      });
    });
  }

  /**
   * Delete event
   */
  async deleteEvent(id) {
    // Check if event exists
    await this.getEventById(id);

    // Delete event (cascade will delete participants and assignments)
    await this.db.event.delete({
      where: { id: parseInt(id, 10) }
    });

    return { success: true };
  }

  /**
   * Add participant to event (admin). Quota-checked in a transaction;
   * inactive players are refused.
   */
  async addParticipant(eventId, playerId, posisiUntukEvent) {
    return registrationService.adminAddParticipant(eventId, playerId, posisiUntukEvent, { prisma: this.db });
  }

  /**
   * Remove participant from event (admin). The participant must belong to eventId.
   */
  async removeParticipant(eventId, participantId) {
    return registrationService.adminRemoveParticipant(eventId, participantId, { prisma: this.db });
  }

  /**
   * Update participant position (admin). The participant must belong to
   * eventId; the target position must have room.
   */
  async updateParticipant(eventId, participantId, posisiUntukEvent) {
    return registrationService.adminUpdateParticipant(eventId, participantId, posisiUntukEvent, { prisma: this.db });
  }

  /**
   * Validate event data (fields present in the body).
   */
  validateEventData(data, options) {
    eventServiceValidate(data || {}, options);
  }
}

const eventService = new EventService();
eventService.buildEventUpdateData = buildEventUpdateData;
eventService.normalizeEventInput = normalizeEventInput;
eventService.isFootball = isFootball;

module.exports = eventService;
