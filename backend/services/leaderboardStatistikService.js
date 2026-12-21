/**
 * Leaderboard per kategori statistik (rencana 2026-12-21-leaderboard-statistik).
 *
 * GET /api/leaderboard/statistik?kategori=gol|assist|motm|kartu_kuning|kartu_merah
 *   &periode=semua|tahun&tahun=YYYY
 *
 * Sources (no new tables):
 * - gol:          kejadian_pertandingan jenis 'gol', bunuh_diri false, player_id set
 *                 (own goals count for nobody, P1)
 * - assist:       kejadian_pertandingan jenis 'gol', assist_player_id set
 *                 (an own goal never has an assist: DB CHECK)
 * - kartu_kuning: kejadian_pertandingan jenis 'kartu_kuning', player_id set
 * - kartu_merah:  kejadian_pertandingan jenis 'kartu_merah', player_id set
 * - motm:         motm_event (one per event)
 *
 * Only events that are not 'draft' count (P2), whatever the match status.
 * periode/tahun are the same as the points leaderboard (parseLeaderboardQuery;
 * year of tglEvent in WIB). Visibility of players is the same as the points
 * leaderboard: active players only; for members, players of self-registered
 * accounts not verified yet are hidden (FILTER_PEMAIN_TERVERIFIKASI).
 * Rows carry only { rank, playerId, nama, jumlah, jumlahEvent }.
 *
 * Counting uses Prisma groupBy. Pure helpers need no database; the DB
 * function takes `deps = { prisma, now }`.
 */

const { validationError } = require("./errors");
const { STATUS } = require("./registrationService");
const { FILTER_PEMAIN_TERVERIFIKASI } = require("./statusAkun");
const { parseLeaderboardQuery, rentangTahun, bandingNama } = require("./pointService");

const KATEGORI = Object.freeze({
  GOL: "gol",
  ASSIST: "assist",
  MOTM: "motm",
  KARTU_KUNING: "kartu_kuning",
  KARTU_MERAH: "kartu_merah",
});
const VALID_KATEGORI = Object.freeze(Object.values(KATEGORI));

const MSG = Object.freeze({
  KATEGORI_INVALID: `kategori must be one of: ${VALID_KATEGORI.join(", ")}`,
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Pure. Validates the query. kategori is required; periode/tahun follow
 * parseLeaderboardQuery (400 on anything invalid).
 * @returns {{kategori:string, periode:string, tahun:number|null}}
 */
function parseStatistikQuery(query = {}, now = new Date()) {
  const q = query && typeof query === "object" ? query : {};
  const kategori = q.kategori;
  if (typeof kategori !== "string" || !VALID_KATEGORI.includes(kategori)) {
    throw validationError(MSG.KATEGORI_INVALID);
  }
  const { periode, tahun } = parseLeaderboardQuery(q, now);
  return { kategori, periode, tahun };
}

/** Pure. Prisma `where` on Event: not draft, optionally within one WIB year. */
function filterEvent(tahun) {
  const where = { status: { not: STATUS.DRAFT } };
  if (tahun !== null && tahun !== undefined) where.tglEvent = rentangTahun(tahun);
  return where;
}

/**
 * Pure. groupBy arguments on kejadianPertandingan for a kejadian kategori,
 * grouped per player and match (so distinct events can be counted).
 * @returns {{kolom:string, args:object}}
 */
function argsKejadian(kategori, tahun) {
  const relasiEvent = { pertandingan: { is: { event: { is: filterEvent(tahun) } } } };
  let kolom = "playerId";
  let where;
  if (kategori === KATEGORI.GOL) {
    where = { jenis: "gol", bunuhDiri: false, playerId: { not: null } };
  } else if (kategori === KATEGORI.ASSIST) {
    kolom = "assistPlayerId";
    where = { jenis: "gol", assistPlayerId: { not: null } };
  } else if (kategori === KATEGORI.KARTU_KUNING || kategori === KATEGORI.KARTU_MERAH) {
    where = { jenis: kategori, playerId: { not: null } };
  } else {
    throw validationError(MSG.KATEGORI_INVALID);
  }
  return {
    kolom,
    args: { by: [kolom, "pertandinganId"], where: { ...where, ...relasiEvent }, _count: { _all: true } },
  };
}

function hitungCount(row) {
  const c = row && row._count;
  const n = c && typeof c === "object" ? c._all : c;
  return Number.isInteger(n) ? n : 0;
}

/**
 * Pure. Totals per player from groupBy rows [{ <kolom>, pertandinganId, _count }].
 * @param {Map<number, number>} pertandinganKeEvent pertandinganId -> eventId
 * @returns {Map<number, {jumlah:number, jumlahEvent:number}>}
 */
function hitungDariKejadian(rows = [], kolom = "playerId", pertandinganKeEvent = new Map()) {
  const acc = new Map();
  for (const r of rows || []) {
    const playerId = r && r[kolom];
    const n = hitungCount(r);
    if (!Number.isInteger(playerId) || n <= 0) continue;
    const cur = acc.get(playerId) || { jumlah: 0, events: new Set() };
    cur.jumlah += n;
    const eventId = pertandinganKeEvent.get(r.pertandinganId);
    // Unknown match (should not happen): count it as its own event.
    cur.events.add(eventId === undefined ? `p${r.pertandinganId}` : eventId);
    acc.set(playerId, cur);
  }
  return new Map([...acc].map(([id, v]) => [id, { jumlah: v.jumlah, jumlahEvent: v.events.size }]));
}

/** Pure. MOTM totals from groupBy rows [{ playerId, _count }]; jumlahEvent = jumlah. */
function hitungDariMotm(rows = []) {
  const out = new Map();
  for (const r of rows || []) {
    const n = hitungCount(r);
    if (!r || !Number.isInteger(r.playerId) || n <= 0) continue;
    const prev = out.get(r.playerId);
    const jumlah = (prev ? prev.jumlah : 0) + n;
    out.set(r.playerId, { jumlah, jumlahEvent: jumlah });
  }
  return out;
}

/**
 * Pure. Ranked rows. Only active players with jumlah > 0.
 * Order: jumlah desc, nama asc, playerId asc. Equal jumlah share a rank (1,1,3).
 * @param {Array<{id, nama, isActive?}>} players
 * @param {Map<number, {jumlah, jumlahEvent}>} statistik
 */
function susunPeringkatStatistik(players = [], statistik = new Map()) {
  const rows = (players || [])
    .filter((p) => p && p.isActive !== false && statistik.has(p.id))
    .map((p) => {
      const s = statistik.get(p.id);
      return { playerId: p.id, nama: p.nama, jumlah: s.jumlah, jumlahEvent: s.jumlahEvent };
    })
    .filter((r) => r.jumlah > 0)
    .sort((a, b) => b.jumlah - a.jumlah || bandingNama(a.nama, b.nama) || a.playerId - b.playerId);
  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || rows[i - 1].jumlah !== r.jumlah) rank = i + 1;
    return { rank, ...r };
  });
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function nowOf(deps) {
  const n = deps && deps.now;
  if (typeof n === "function") return n();
  return n instanceof Date ? n : new Date();
}

async function muatStatistik(prisma, kategori, tahun) {
  if (kategori === KATEGORI.MOTM) {
    const rows = await prisma.motmEvent.groupBy({
      by: ["playerId"],
      where: { event: { is: filterEvent(tahun) } },
      _count: { _all: true },
    });
    return hitungDariMotm(rows);
  }
  const { kolom, args } = argsKejadian(kategori, tahun);
  const rows = await prisma.kejadianPertandingan.groupBy(args);
  const pIds = [...new Set((rows || []).map((r) => r.pertandinganId))].filter(Number.isInteger);
  const pertandingan =
    pIds.length === 0
      ? []
      : await prisma.pertandingan.findMany({ where: { id: { in: pIds } }, select: { id: true, eventId: true } });
  const peta = new Map((pertandingan || []).map((p) => [p.id, p.eventId]));
  return hitungDariKejadian(rows, kolom, peta);
}

/**
 * GET /api/leaderboard/statistik
 * options.sembunyikanUnverified (default true, fail-closed): hide players of
 * self-registered accounts not verified yet. The route passes false for admins.
 */
async function getLeaderboardStatistik(query = {}, deps = {}, options = {}) {
  const now = nowOf(deps);
  const { kategori, periode, tahun } = parseStatistikQuery(query, now);
  const prisma = getPrisma(deps);

  const statistik = await muatStatistik(prisma, kategori, tahun);
  const ids = [...statistik.keys()];
  const players =
    ids.length === 0
      ? []
      : await prisma.player.findMany({
          where:
            options.sembunyikanUnverified === false
              ? { id: { in: ids }, isActive: true }
              : { id: { in: ids }, isActive: true, AND: [FILTER_PEMAIN_TERVERIFIKASI] },
          select: { id: true, nama: true, isActive: true },
        });

  return { kategori, periode, tahun, peringkat: susunPeringkatStatistik(players, statistik) };
}

module.exports = {
  KATEGORI,
  VALID_KATEGORI,
  MSG,
  parseStatistikQuery,
  filterEvent,
  argsKejadian,
  hitungDariKejadian,
  hitungDariMotm,
  susunPeringkatStatistik,
  getLeaderboardStatistik,
};
