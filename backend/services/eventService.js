/**
 * Event Service
 * Handles event CRUD operations
 */

const prisma = require('./database');
const formationService = require('./formationService');
const registrationService = require('./registrationService');
const pointService = require('./pointService');
const pertandinganService = require('./pertandinganService');
const keuanganService = require('./keuanganService');
const daftarTungguService = require('./daftarTungguService');
const { htmUntukPeserta } = require('./pembayaranService');
const { ServiceError, validationError, notFoundError, conflictError, TX_OPTIONS } = require('./errors');
const { KAP, bisa } = require('./kapabilitas');

const {
  JENIS,
  VALID_JENIS,
  STATUS,
  VALID_STATUS,
  isFootball,
  assertPenguranganKuota,
  isHiddenFor,
  lockEvent
} = registrationService;

const MAX_JUDUL = 200;
const MAX_JENIS_KEGIATAN = 100;
const MAX_NILAI_POIN = 100000;
const MIN_KUOTA = 1;
const MAX_KUOTA = 10000;
const MIN_HTM = 0;
const MAX_HTM = 10000000;
const MSG_HTM = `htm must be a whole number from ${MIN_HTM} to ${MAX_HTM} (or empty).`;
const MSG_HTM_GK = `htmGk must be a whole number from ${MIN_HTM} to ${MAX_HTM} (or empty).`;
const MSG_HTM_GK_NON_FOOTBALL = 'htmGk is only used for football events (leave it empty).';
const MIN_MIN_POIN = 0;
const MAX_MIN_POIN = 100000;
const MSG_MIN_POIN = `minPoin must be a whole number from ${MIN_MIN_POIN} to ${MAX_MIN_POIN} (or empty).`;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MSG_BATAS_DAFTAR = 'batasDaftar must be on or before tglEvent';

// ---------------------------------------------------------------------------
// Event search (GET /api/events): q, pemain, dari, sampai, waktu, urut
// ---------------------------------------------------------------------------
const MAX_Q = 100;
const MAX_PEMAIN = 60;
const WAKTU = Object.freeze({ LALU: 'lalu', AKAN: 'akan' });
const VALID_WAKTU = Object.freeze([WAKTU.LALU, WAKTU.AKAN]);
const URUT = Object.freeze({ TERBARU: 'terbaru', TERLAMA: 'terlama' });
const VALID_URUT = Object.freeze([URUT.TERBARU, URUT.TERLAMA]);
// Search dates are calendar days in WIB (no DST, fixed offset).
const ZONA_WIB = '+07:00';
const SATU_HARI_MS = 24 * 60 * 60 * 1000;
const TANGGAL_CARI = /^(\d{4})-(\d{2})-(\d{2})$/;
const TAHUN_CARI_MIN = 1900;
const TAHUN_CARI_MAX = 2999;

const SEARCH_MSG = Object.freeze({
  Q_INVALID: `q must be text of at most ${MAX_Q} characters.`,
  PEMAIN_INVALID: `pemain must be text of at most ${MAX_PEMAIN} characters.`,
  TANGGAL_INVALID: 'dari and sampai must be valid dates (YYYY-MM-DD).',
  RENTANG_INVALID: 'dari must be on or before sampai.',
  WAKTU_INVALID: `waktu must be one of: ${VALID_WAKTU.join(', ')}`,
  URUT_INVALID: `urut must be one of: ${VALID_URUT.join(', ')}`
});

const isAbsent = (v) => v === undefined || v === null;

/** Length in characters (Unicode code points, so an emoji counts as 1). */
const charLength = (s) => Array.from(s).length;

/**
 * Optional search text: absent / blank -> null (ignored); otherwise the
 * trimmed text. Non-strings (arrays/objects from the query parser), text
 * longer than `max` characters after trimming, or a NUL character (rejected
 * by PostgreSQL) -> 400 with `message`.
 */
function parseSearchText(value, max, message) {
  if (isAbsent(value)) return null;
  if (typeof value !== 'string') throw validationError(message);
  const text = value.trim();
  if (text === '') return null;
  if (charLength(text) > max || text.includes('\u0000')) throw validationError(message);
  return text;
}

/**
 * Escapes the LIKE wildcards so `contains` matches them literally. Prisma 5.22
 * builds `LIKE/ILIKE '%' || value || '%'` without escaping `%`, `_` or `\`;
 * PostgreSQL's default LIKE escape character is the backslash.
 */
function escapeLike(text) {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Optional WIB calendar date YYYY-MM-DD: absent / blank -> null; otherwise
 * the Date of 00:00 WIB that day. Wrong format or a day that does not exist
 * (2026-02-30) -> 400.
 */
function parseTanggalWib(value) {
  if (isAbsent(value)) return null;
  if (typeof value !== 'string') throw validationError(SEARCH_MSG.TANGGAL_INVALID);
  const text = value.trim();
  if (text === '') return null;
  const m = TANGGAL_CARI.exec(text);
  if (!m) throw validationError(SEARCH_MSG.TANGGAL_INVALID);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Years outside this range produce bounds whose ISO string is not a 4-digit
  // RFC 3339 timestamp (e.g. 9999-12-31 -> "+010000-01-01..."), which Prisma
  // cannot send to the database.
  if (y < TAHUN_CARI_MIN || y > TAHUN_CARI_MAX) {
    throw validationError(SEARCH_MSG.TANGGAL_INVALID);
  }
  const check = new Date(`${text}T00:00:00Z`);
  if (
    Number.isNaN(check.getTime()) ||
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== mo ||
    check.getUTCDate() !== d
  ) {
    throw validationError(SEARCH_MSG.TANGGAL_INVALID);
  }
  return new Date(`${text}T00:00:00${ZONA_WIB}`);
}

/** Optional enum value: absent / '' -> fallback; exact match or 400. */
function parseEnum(value, valid, message, fallback = null) {
  if (isAbsent(value) || value === '') return fallback;
  if (typeof value !== 'string' || !valid.includes(value)) throw validationError(message);
  return value;
}

/**
 * Pure. Builds the Prisma `where` and `orderBy` for the event list.
 * Every condition goes into `where.AND` (no top-level OR), including
 * NOT draft for non-admins, so no filter can let a draft through.
 * `pemain` only matches the participant's player.nama, never noHp.
 * @param {object} options query (status, jenis, q, pemain, dari, sampai, waktu, urut)
 * @param {object|null} viewer req.user
 * @param {Date} now reference time for `waktu`
 * @returns {{ where: object, orderBy: object[] }}
 */
function buildEventListQuery(options = {}, viewer = null, now = new Date()) {
  const opts = options && typeof options === 'object' ? options : {};
  const { status, jenis } = opts;
  const and = [];

  if (status !== undefined && status !== '') {
    if (typeof status !== 'string' || !VALID_STATUS.includes(status)) {
      throw validationError(`status must be one of: ${VALID_STATUS.join(', ')}`);
    }
    and.push({ status });
  }
  if (jenis !== undefined && jenis !== '') {
    if (typeof jenis !== 'string' || !VALID_JENIS.includes(jenis)) {
      throw validationError(`jenis must be one of: ${VALID_JENIS.join(', ')}`);
    }
    and.push({ jenis });
  }

  const q = parseSearchText(opts.q, MAX_Q, SEARCH_MSG.Q_INVALID);
  const pemain = parseSearchText(opts.pemain, MAX_PEMAIN, SEARCH_MSG.PEMAIN_INVALID);
  const dari = parseTanggalWib(opts.dari);
  const sampai = parseTanggalWib(opts.sampai);
  if (dari && sampai && dari.getTime() > sampai.getTime()) {
    throw validationError(SEARCH_MSG.RENTANG_INVALID);
  }
  const waktu = parseEnum(opts.waktu, VALID_WAKTU, SEARCH_MSG.WAKTU_INVALID);
  const urut = parseEnum(opts.urut, VALID_URUT, SEARCH_MSG.URUT_INVALID, URUT.TERBARU);

  if (q) {
    const contains = escapeLike(q);
    and.push({
      OR: [
        { judul: { contains, mode: 'insensitive' } },
        { jenisKegiatan: { contains, mode: 'insensitive' } }
      ]
    });
  }
  if (pemain) {
    and.push({
      participants: {
        some: { player: { nama: { contains: escapeLike(pemain), mode: 'insensitive' } } }
      }
    });
  }
  if (dari || sampai) {
    const tglEvent = {};
    if (dari) tglEvent.gte = dari;
    // sampai is inclusive: up to (sampai + 1 day) 00:00 WIB, exclusive.
    if (sampai) tglEvent.lt = new Date(sampai.getTime() + SATU_HARI_MS);
    and.push({ tglEvent });
  }
  if (waktu === WAKTU.LALU) {
    and.push({ tglEvent: { lt: now } });
  } else if (waktu === WAKTU.AKAN) {
    and.push({ tglEvent: { gte: now } });
  }
  if (!bisa(viewer, KAP.LIHAT_EVENT_DRAFT)) {
    and.push({ NOT: { status: STATUS.DRAFT } });
  }

  const dir = urut === URUT.TERLAMA ? 'asc' : 'desc';
  return {
    where: and.length > 0 ? { AND: and } : {},
    orderBy: [{ tglEvent: dir }, { id: dir }]
  };
}

// Stale form check (PUT /api/events/:id): the screen sends back the event's
// updatedAt as `updatedAtAwal`. Both cases are 409 with the same code.
const KODE_EVENT_BERUBAH = 'EVENT_BERUBAH';
const MSG_EVENT_BERUBAH =
  'Event ini sudah diubah sejak halaman dibuka. Perubahan Anda belum disimpan. Muat data terbaru lalu coba lagi.';
const MSG_APLIKASI_LAMA =
  'Aplikasi ini versi lama. Muat ulang halaman, atau tutup lalu buka lagi aplikasinya, kemudian coba lagi.';
const MSG_JENIS_DAFTAR_TUNGGU = 'Event type (jenis) cannot be changed while the event has a waiting list.';

/** Pure. Whether an update changes a capacity field (kuota, formasi, jumlahTim). */
function kapasitasBerubah(existing, updateData) {
  return ['kuota', 'formasi', 'jumlahTim'].some(
    (k) => updateData[k] !== undefined && updateData[k] !== existing[k]
  );
}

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

/**
 * Empty (null / blank string) or a whole number min..max, given as a number
 * or a string of digits only (no sign, decimals or exponent). Used for htm,
 * htmGk (0..MAX_HTM) and minPoin (0..MAX_MIN_POIN).
 */
function isValidWholeOrBlank(value, min, max) {
  if (isBlank(value)) return true;
  let n;
  if (typeof value === 'number') {
    n = value;
  } else if (typeof value === 'string' && /^\s*\d+\s*$/.test(value)) {
    n = parseInt(value, 10);
  } else {
    return false;
  }
  return Number.isInteger(n) && n >= min && n <= max;
}

function isValidHtm(value) {
  return isValidWholeOrBlank(value, MIN_HTM, MAX_HTM);
}

// A date string must start with YYYY-MM-DD (ISO, as sent by the frontend).
const DATE_STRING = /^\d{4}-\d{2}-\d{2}/;

/** Valid Date object or ISO-like date string. Numbers (5, timestamps) are refused. */
function isValidDate(value) {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value !== 'string' || !DATE_STRING.test(value.trim())) return false;
  return !Number.isNaN(new Date(value.trim()).getTime());
}

/** Epoch ms of a stored/sent date, or null when empty. */
function timeOf(value) {
  if (value === null || value === undefined || value === '') return null;
  return new Date(value).getTime();
}

/**
 * PUT /api/events/:id must carry `updatedAtAwal` (the updatedAt the screen
 * received). Missing or not a date -> 409: an app version from before the
 * stale form check, which could overwrite newer data.
 */
function assertAdaPembanding(body) {
  if (!isValidDate(body && body.updatedAtAwal)) {
    throw new ServiceError(MSG_APLIKASI_LAMA, 409, KODE_EVENT_BERUBAH);
  }
}

/** Integer in [min, max] from a query value; fallback when missing or invalid. */
function clampInt(value, min, max, fallback) {
  const n = toInt(value);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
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

  // HTM (entry fee, whole rupiah): both event types; null/'' clears it.
  if (data.htm !== undefined) {
    updateData.htm = isBlank(data.htm) ? null : toInt(data.htm);
  }

  // HTM GK (football only; null = same as htm, 0 = free). Per-type rule in
  // normalizeEventInput.
  if (data.htmGk !== undefined) {
    updateData.htmGk = isBlank(data.htmGk) ? null : toInt(data.htmGk);
  }

  // Minimum points to self-register (both types); null/0 = no requirement.
  if (data.minPoin !== undefined) {
    updateData.minPoin = isBlank(data.minPoin) ? null : toInt(data.minPoin);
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
 *   htmGk must be empty (400 otherwise); it is cleared (null) on create and
 *   when the type changes to non_football.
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
    if (data.htmGk !== undefined && data.htmGk !== null) {
      errors.push(MSG_HTM_GK_NON_FOOTBALL);
    }
    if (isCreate || (existing && (existing.jenis || JENIS.FOOTBALL) !== JENIS.NON_FOOTBALL)) {
      data.htmGk = null;
    }
  }

  if (errors.length > 0) {
    throw validationError(errors.join(', '));
  }

  // batasDaftar <= tglEvent. On update only checked when either date changes,
  // so older rows that break the rule can still be edited otherwise.
  const before = existing || {};
  const tgl = data.tglEvent !== undefined ? data.tglEvent : before.tglEvent;
  const batas = data.batasDaftar !== undefined ? data.batasDaftar : before.batasDaftar;
  const datesChanged =
    isCreate ||
    timeOf(tgl) !== timeOf(before.tglEvent) ||
    timeOf(batas) !== timeOf(before.batasDaftar);
  if (datesChanged && timeOf(batas) !== null && timeOf(tgl) !== null && timeOf(batas) > timeOf(tgl)) {
    throw validationError(MSG_BATAS_DAFTAR);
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
    if (Number.isNaN(n) || n < 0 || n > MAX_NILAI_POIN) {
      errors.push(`nilaiPoin must be a whole number between 0 and ${MAX_NILAI_POIN}`);
    }
  }

  if (data.kuota !== undefined && !isBlank(data.kuota)) {
    const n = toInt(data.kuota);
    if (Number.isNaN(n) || n < MIN_KUOTA || n > MAX_KUOTA) {
      errors.push(`kuota must be a whole number between ${MIN_KUOTA} and ${MAX_KUOTA} (or empty for no limit)`);
    }
  }

  if (data.htm !== undefined && !isValidHtm(data.htm)) {
    errors.push(MSG_HTM);
  }

  if (data.htmGk !== undefined && !isValidHtm(data.htmGk)) {
    errors.push(MSG_HTM_GK);
  }

  if (data.minPoin !== undefined && !isValidWholeOrBlank(data.minPoin, MIN_MIN_POIN, MAX_MIN_POIN)) {
    errors.push(MSG_MIN_POIN);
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
    // Tests may replace these with a fake client / a fixed clock.
    this.db = prisma;
    this.now = () => new Date();
  }

  /**
   * Get all events with pagination. Filters: ?status=, ?jenis=, ?q=
   * (judul/jenisKegiatan), ?pemain= (participant name), ?dari=/?sampai=
   * (WIB dates, inclusive), ?waktu=lalu|akan, ?urut=terbaru|terlama.
   * Non-admin viewers never see 'draft' events. limit is capped at 100.
   * @param {object} options query (status, jenis, q, pemain, dari, sampai, waktu, urut, limit, offset)
   * @param {object|null} viewer req.user; drafts are listed only for admins
   */
  async getAllEvents(options = {}, viewer = null) {
    const limit = clampInt(options && options.limit, 1, MAX_LIMIT, DEFAULT_LIMIT);
    const offset = clampInt(options && options.offset, 0, Number.MAX_SAFE_INTEGER, 0);
    const { where, orderBy } = buildEventListQuery(options, viewer, this.now());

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
        orderBy,
        take: limit,
        skip: offset
      }),
      this.db.event.count({ where })
    ]);

    return {
      events,
      pagination: {
        total,
        limit,
        offset
      }
    };
  }

  /**
   * Get event by ID with full details. 'draft' events are 404 for non-admin
   * viewers (same message as a missing event).
   * @param {object|null} viewer req.user
   */
  async getEventById(id, viewer = null) {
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

    if (!event || isHiddenFor(viewer, event)) {
      throw notFoundError('Event not found');
    }

    // lihatPembayaran: HTM that applies to each participant (htmUntukPeserta,
    // by the registration position), for the participant modal's totals.
    if (bisa(viewer, KAP.LIHAT_PEMBAYARAN) && Array.isArray(event.participants)) {
      event.participants = event.participants.map(p => ({
        ...p,
        htmPeserta: htmUntukPeserta(event, p && p.posisiUntukEvent)
      }));
    }

    // Format teams from assignments
    if (event.assignments && event.assignments.length > 0) {
      const teamsMap = {};
      // B9: the effective pot for this event (potUntukEvent ?? skillPot) is
      // added only with lihatDataPesertaInternal; others get id, nama,
      // skillPot as before.
      const withPot = bisa(viewer, KAP.LIHAT_DATA_PESERTA_INTERNAL);
      const potUntukEventByPlayer = new Map(
        (event.participants || [])
          .filter(p => p && Number.isInteger(p.potUntukEvent))
          .map(p => [p.playerId, p.potUntukEvent])
      );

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
        const entry = {
          id: assignment.player.id,
          nama: assignment.player.nama,
          skillPot: assignment.player.skillPot
        };
        if (withPot) {
          entry.pot = potUntukEventByPlayer.has(assignment.player.id)
            ? potUntukEventByPlayer.get(assignment.player.id)
            : (assignment.player.skillPot ?? null);
        }
        bucket[assignment.posisi].push(entry);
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
   *   participants (409). Only a lowered capacity is checked (compared with
   *   the stored event), so events already over quota can still be edited.
   * - F4: once attendance is confirmed, status can only be closed/completed
   *   (409), tglEvent cannot change (409; the same date is allowed), and a
   *   changed nilaiPoin is reconciled into the point ledger in the same
   *   transaction (difference rows, written by `actor`).
   * - F5b (A13): once the event has matches, jumlahTim / formasi / jenis
   *   cannot change and status cannot go back to draft/open (409). The same
   *   applies when the event has a MOTM without matches (S3, UPDATE_HAS_MOTM).
   * - Keuangan: while the event has an active posting, htm / htmGk / jenis /
   *   tglEvent cannot change and status cannot leave completed (409).
   * - Stale form: when `updatedAtAwal` is sent it must equal the stored
   *   updatedAt (to the millisecond), read under the row lock, else 409
   *   EVENT_BERUBAH before any other check. It is never written. The route
   *   requires it (assertAdaPembanding).
   * @param {object|null} actor req.user (recorded as dibuatOleh)
   */
  async updateEvent(id, data, actor = null) {
    const eventId = parseId(id, 'Event not found');
    const body = data || {};

    return this.db.$transaction(async (tx) => {
      const existing = await lockEvent(tx, eventId);
      if (body.updatedAtAwal !== undefined && timeOf(body.updatedAtAwal) !== timeOf(existing.updatedAt)) {
        throw new ServiceError(MSG_EVENT_BERUBAH, 409, KODE_EVENT_BERUBAH);
      }
      const participants = await tx.eventParticipant.findMany({
        where: { eventId },
        select: { id: true, playerId: true, posisiUntukEvent: true }
      });

      const oldJenis = existing.jenis || JENIS.FOOTBALL;
      if (VALID_JENIS.includes(body.jenis) && body.jenis !== oldJenis && participants.length > 0) {
        throw conflictError('Event type (jenis) cannot be changed once the event has participants.');
      }

      const { data: updateData, effective } = normalizeEventInput(body, existing);


      await pertandinganService.assertBolehUbahEvent(tx, eventId, existing, updateData, effective.jenis);

      assertPenguranganKuota(existing, effective, participants);

      // Daftar tunggu: waiting entries are per posisi (football) or per event,
      // so jenis cannot change while the event has a waiting list.
      if (updateData.jenis !== undefined && updateData.jenis !== oldJenis) {
        const menunggu = await tx.daftarTungguEvent.count({ where: { eventId } });
        if (menunggu > 0) {
          throw conflictError(MSG_JENIS_DAFTAR_TUNGGU);
        }
      }

      const dikonfirmasi = pointService.sudahDikonfirmasi(existing);
      if (
        dikonfirmasi &&
        updateData.status !== undefined &&
        !pointService.STATUS_KEHADIRAN.includes(updateData.status)
      ) {
        throw conflictError(pointService.MSG.STATUS_AFTER_CONFIRM);
      }

      // Points were given for the confirmed date; moving it would rewrite
      // history (leaderboard periods). Sending the same date is allowed.
      if (
        dikonfirmasi &&
        updateData.tglEvent !== undefined &&
        timeOf(updateData.tglEvent) !== timeOf(existing.tglEvent)
      ) {
        throw conflictError(pointService.MSG.TGL_AFTER_CONFIRM);
      }

      // Keuangan (reviewer F1/F2): while the rekap is posted, htm / htmGk /
      // jenis / tglEvent cannot change and status must stay completed (409).
      // The journal is only read when such a change is requested.
      if (keuanganService.ubahanEventMemengaruhiPosting(existing, updateData)) {
        await keuanganService.assertTidakAdaPostingAktif(tx, eventId);
      }

      const updated = await tx.event.update({
        where: { id: eventId },
        data: updateData
      });

      if (dikonfirmasi && updateData.nilaiPoin !== undefined && updateData.nilaiPoin !== existing.nilaiPoin) {
        await pointService.rekonsiliasiPoinEvent(tx, { ...existing, ...updated }, actor);
      }

      // Daftar tunggu (P1): a raised kuota / formasi / jumlahTim (or a status
      // change, e.g. closed -> open) fills free slots from the waiting list in
      // the same transaction (no-op once teams are saved or the event is
      // closed/completed).
      if (kapasitasBerubah(existing, updateData) || (updateData.status !== undefined && updateData.status !== existing.status)) {
        await daftarTungguService.isiDariDaftarTunggu(tx, { ...existing, ...updated }, this.now());
      }

      return updated;
    }, TX_OPTIONS);
  }

  /**
   * Delete event. F4: refused (409) once attendance is confirmed or any point
   * transaction refers to the event (the FK is ON DELETE RESTRICT as well).
   * F5b (A14): also refused (409) when the event has matches or a MOTM
   * (FKs ON DELETE RESTRICT too; a P2003 is a 409, never a 500).
   * Keuangan: also refused (409) when the event has any journal, any
   * participant marked paid, or any rekap keuangan row (keputusan T7, every
   * role: admin and EO alike).
   */
  async deleteEvent(id) {
    const eventId = parseId(id, 'Event not found');

    return this.db.$transaction(async (tx) => {
      // Admin route: drafts included. lockEvent throws 404 when missing.
      const event = await lockEvent(tx, eventId);
      await pointService.assertTanpaPoin(tx, event);
      await pertandinganService.assertBolehHapusEvent(tx, eventId);
      // Keuangan: an event with any journal (posting or reversal), any paid
      // participant or any rekap row is kept (checked under the event lock).
      await keuanganService.assertBolehHapusEvent(tx, eventId);

      // Delete event (cascade will delete participants and assignments)
      try {
        await tx.event.delete({
          where: { id: eventId }
        });
      } catch (err) {
        // FK violation (a ledger row was added meanwhile): same 409.
        if (err && err.code === 'P2003') {
          throw conflictError(pointService.MSG.EVENT_HAS_POINTS);
        }
        throw err;
      }

      return { success: true };
    }, TX_OPTIONS);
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
eventService.isValidDate = isValidDate;
eventService.MAX_LIMIT = MAX_LIMIT;
eventService.buildEventListQuery = buildEventListQuery;
eventService.escapeLike = escapeLike;
eventService.SEARCH_MSG = SEARCH_MSG;
eventService.MAX_Q = MAX_Q;
eventService.MAX_PEMAIN = MAX_PEMAIN;
eventService.MAX_MIN_POIN = MAX_MIN_POIN;
eventService.MSG_HTM_GK = MSG_HTM_GK;
eventService.MSG_HTM_GK_NON_FOOTBALL = MSG_HTM_GK_NON_FOOTBALL;
eventService.MSG_MIN_POIN = MSG_MIN_POIN;
eventService.MSG_JENIS_DAFTAR_TUNGGU = MSG_JENIS_DAFTAR_TUNGGU;
eventService.assertAdaPembanding = assertAdaPembanding;
eventService.KODE_EVENT_BERUBAH = KODE_EVENT_BERUBAH;
eventService.MSG_EVENT_BERUBAH = MSG_EVENT_BERUBAH;
eventService.MSG_APLIKASI_LAMA = MSG_APLIKASI_LAMA;
eventService.kapasitasBerubah = kapasitasBerubah;

module.exports = eventService;
