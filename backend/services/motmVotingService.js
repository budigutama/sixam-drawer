/**
 * MOTM voting
 * Man of the Match is chosen by a vote of the event's participants.
 *
 * Rules:
 * - Football events only. Voting is open when the event is closed/completed,
 *   its date has passed (cekSudahMain), teams are saved, and the event has no
 *   MOTM yet. Closing the vote writes the winner to motm_event; removing the
 *   MOTM (PUT /api/events/:id/motm { playerId: null }) opens voting again.
 * - Who may vote: a player on a team of the event (team_assignments), except
 *   one marked absent (hadir === false) after attendance is confirmed. The
 *   voter is always the account's own player, never from the body.
 * - Candidates: the same set, minus the voter (no self vote; also a CHECK in
 *   the database). One vote per voter per event; it may be changed while open.
 * - Tally: only votes whose voter and candidate are both still eligible.
 *   A tie for the most votes is decided by the admin among the tied players.
 * - Privacy: members see the candidates, their own vote and, once closed, the
 *   MOTM. Vote counts and who voted for whom: lihatDataPesertaInternal only.
 */

const { validationError, notFoundError, conflictError } = require("./errors");
const { isHiddenFor, isFootball, lockEvent } = require("./registrationService");
const { sudahDikonfirmasi } = require("./pointService");
const { KAP, bisa } = require("./kapabilitas");
const pertandinganService = require("./pertandinganService");

const {
  getPrisma,
  nowOf,
  actorId,
  parseId,
  toPositiveId,
  isBody,
  inTransaction,
  muatTim,
  muatHadir,
  PLAYER_PUBLIK,
} = pertandinganService.internal;
const { cekSudahMain } = pertandinganService;

const STATUS_VOTING = Object.freeze({
  BELUM_DIBUKA: "belum_dibuka",
  DIBUKA: "dibuka",
  DITUTUP: "ditutup",
});

/** Why the viewer cannot vote (saya.alasan); null when they can. */
const ALASAN = Object.freeze({
  BELUM_DIBUKA: "BELUM_DIBUKA",
  DITUTUP: "DITUTUP",
  BUKAN_PESERTA: "BUKAN_PESERTA",
  TIDAK_HADIR: "TIDAK_HADIR",
});

const MSG = Object.freeze({
  EVENT_NOT_FOUND: "Event not found",
  NOT_FOOTBALL: "MOTM voting is only available for football events.",
  VOTE_BODY_INVALID: "playerId must be a positive whole number.",
  NO_PLAYER: "Your account is not linked to a player.",
  NOT_OPEN: "MOTM voting is not open. It opens on the event date once teams are saved, for events with status closed or completed.",
  CLOSED: "MOTM voting is closed.",
  VOTER_NOT_PARTICIPANT: "Only players on a team in this event can vote.",
  VOTER_ABSENT: "You were marked absent for this event and cannot vote.",
  SELF_VOTE: "You cannot vote for yourself.",
  CANDIDATE_INVALID: "The chosen player is not on a team in this event or was marked absent.",
  TUTUP_BODY_INVALID: "playerId must be a positive whole number or empty.",
  NO_VOTES: "There are no valid votes yet. Wait for votes, or set the MOTM manually.",
  TIE: "Several players have the most votes. Choose one of them as MOTM.",
  NOT_TOP: "The chosen player does not have the most votes.",
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Pure. Players who may vote and be voted for: on a team of the event and,
 * after attendance is confirmed, not marked absent.
 * @param {Map<number, number>} timPemain playerId -> team number
 * @param {Map<number, boolean|null>} hadirMap playerId -> hadir
 * @param {boolean} dikonfirmasi attendance confirmed
 * @returns {Set<number>}
 */
function pemainLayak(timPemain, hadirMap, dikonfirmasi) {
  const layak = new Set();
  for (const playerId of timPemain.keys()) {
    if (dikonfirmasi && hadirMap && hadirMap.get(playerId) === false) continue;
    layak.add(playerId);
  }
  return layak;
}

/**
 * Pure. Vote tally. Counts only votes whose voter and candidate are both in
 * `layak` and differ. Sorted by votes (desc), then playerId (asc).
 * @param {{pemilihPlayerId:number, playerId:number}[]} suara
 * @param {Set<number>} layak
 * @returns {{ perolehan: {playerId:number, suara:number}[], jumlahSuara:number, teratas:number[] }}
 */
function hitungPerolehan(suara, layak) {
  const hitung = new Map();
  let jumlahSuara = 0;
  for (const s of suara || []) {
    if (!s || !layak.has(s.pemilihPlayerId) || !layak.has(s.playerId)) continue;
    if (s.pemilihPlayerId === s.playerId) continue;
    hitung.set(s.playerId, (hitung.get(s.playerId) || 0) + 1);
    jumlahSuara += 1;
  }
  const perolehan = [...hitung.entries()]
    .map(([playerId, n]) => ({ playerId, suara: n }))
    .sort((a, b) => b.suara - a.suara || a.playerId - b.playerId);
  const maks = perolehan.length > 0 ? perolehan[0].suara : 0;
  const teratas = maks > 0 ? perolehan.filter((p) => p.suara === maks).map((p) => p.playerId) : [];
  return { perolehan, jumlahSuara, teratas };
}

/**
 * Pure. Voting status of an event.
 * @param {object} event
 * @param {Date} now
 * @param {{adaTim:boolean, adaMotm:boolean}} keadaan
 */
function statusVoting(event, now, { adaTim, adaMotm }) {
  if (adaMotm) return STATUS_VOTING.DITUTUP;
  if (adaTim && cekSudahMain(event, now)) return STATUS_VOTING.DIBUKA;
  return STATUS_VOTING.BELUM_DIBUKA;
}

/** Pure. Why `playerId` (the viewer) cannot vote, or null. */
function alasanTidakBolehMemilih(status, playerId, timPemain, layak) {
  if (status === STATUS_VOTING.DITUTUP) return ALASAN.DITUTUP;
  if (status !== STATUS_VOTING.DIBUKA) return ALASAN.BELUM_DIBUKA;
  if (!timPemain.has(playerId)) return ALASAN.BUKAN_PESERTA;
  if (!layak.has(playerId)) return ALASAN.TIDAK_HADIR;
  return null;
}

function viewerPlayerId(viewer) {
  return viewer && Number.isInteger(viewer.playerId) && viewer.playerId > 0 ? viewer.playerId : null;
}

// ---------------------------------------------------------------------------
// DB
// ---------------------------------------------------------------------------

function assertFootball(event) {
  if (!isFootball(event)) throw validationError(MSG.NOT_FOOTBALL);
}

/** Everything the voting functions need about one event (one client). */
async function muatKeadaan(client, event) {
  const [tim, hadirMap, motm] = await Promise.all([
    muatTim(client, event.id),
    muatHadir(client, event.id),
    client.motmEvent.findUnique({ where: { eventId: event.id }, select: { playerId: true } }),
  ]);
  const layak = pemainLayak(tim.timPemain, hadirMap, sudahDikonfirmasi(event));
  return { ...tim, layak, motm: motm || null };
}

/** Overview for `viewer` (member or admin). Built with the plain client. */
async function susunVoting(client, event, viewer, now) {
  const [keadaan, suaraRows] = await Promise.all([
    muatKeadaan(client, event),
    client.motmVote.findMany({
      where: { eventId: event.id },
      select: { pemilihPlayerId: true, playerId: true, updatedAt: true },
      orderBy: { id: "asc" },
    }),
  ]);
  const { timPemain, layak, motm } = keadaan;
  const status = statusVoting(event, now, { adaTim: timPemain.size > 0, adaMotm: Boolean(motm) });

  // Names for every player that may appear (team members only; no noHp).
  const ids = new Set([...timPemain.keys()]);
  if (motm) ids.add(motm.playerId);
  for (const s of suaraRows || []) {
    ids.add(s.pemilihPlayerId);
    ids.add(s.playerId);
  }
  const pemainRows = ids.size
    ? await client.player.findMany({ where: { id: { in: [...ids] } }, ...PLAYER_PUBLIK })
    : [];
  const nama = new Map((pemainRows || []).map((p) => [p.id, p.nama]));
  const pemain = (id) => (id ? { id, nama: nama.get(id) ?? null } : null);

  const kandidat = [...layak]
    .map((id) => ({ ...pemain(id), teamNumber: timPemain.get(id) ?? null }))
    .sort((a, b) => (a.teamNumber ?? 0) - (b.teamNumber ?? 0) || String(a.nama ?? "").localeCompare(String(b.nama ?? "")));

  const hasil = {
    eventId: event.id,
    status,
    motm: motm ? pemain(motm.playerId) : null,
    kandidat,
    saya: null,
  };

  const playerId = viewerPlayerId(viewer);
  if (playerId) {
    const milikSaya = (suaraRows || []).find((s) => s.pemilihPlayerId === playerId);
    const alasan = alasanTidakBolehMemilih(status, playerId, timPemain, layak);
    hasil.saya = {
      playerId,
      bolehMemilih: alasan === null,
      alasan,
      pilihan: milikSaya ? pemain(milikSaya.playerId) : null,
    };
  }

  // Vote counts and who voted for whom: lihatDataPesertaInternal only.
  if (bisa(viewer, KAP.LIHAT_DATA_PESERTA_INTERNAL)) {
    const { perolehan, jumlahSuara, teratas } = hitungPerolehan(suaraRows, layak);
    hasil.jumlahSuara = jumlahSuara;
    hasil.jumlahPemilihLayak = layak.size;
    hasil.perolehan = perolehan.map((p) => ({ ...pemain(p.playerId), teamNumber: timPemain.get(p.playerId) ?? null, suara: p.suara }));
    hasil.teratas = teratas;
    hasil.suara = (suaraRows || []).map((s) => ({
      pemilih: pemain(s.pemilihPlayerId),
      pilihan: pemain(s.playerId),
      dihitung: layak.has(s.pemilihPlayerId) && layak.has(s.playerId),
      updatedAt: s.updatedAt ?? null,
    }));
  }
  return hasil;
}

async function muatEventTerlihat(client, viewer, eventId) {
  const event = await client.event.findUnique({ where: { id: eventId } });
  if (!event || isHiddenFor(viewer, event)) throw notFoundError(MSG.EVENT_NOT_FOUND);
  return event;
}

/** GET /api/events/:id/motm/voting (member + admin). Draft -> 404 for members. */
async function ambilVoting(viewer, eventIdParam, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const prisma = getPrisma(deps);
  const event = await muatEventTerlihat(prisma, viewer, eventId);
  assertFootball(event);
  return susunVoting(prisma, event, viewer, nowOf(deps));
}

/**
 * Locks the event, checks visibility, football and that voting is open.
 * Returns { event, keadaan }.
 */
async function kunciVotingDibuka(tx, viewer, eventId, now) {
  const event = await lockEvent(tx, eventId);
  if (isHiddenFor(viewer, event)) throw notFoundError(MSG.EVENT_NOT_FOUND);
  assertFootball(event);
  const keadaan = await muatKeadaan(tx, event);
  const status = statusVoting(event, now, { adaTim: keadaan.timPemain.size > 0, adaMotm: Boolean(keadaan.motm) });
  if (status === STATUS_VOTING.DITUTUP) throw conflictError(MSG.CLOSED);
  if (status !== STATUS_VOTING.DIBUKA) throw conflictError(MSG.NOT_OPEN);
  return { event, keadaan };
}

/** POST /api/events/:id/motm/vote (member + admin with a player): { playerId }. */
async function pilihMotm(viewer, eventIdParam, body, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  if (!isBody(body)) throw validationError(MSG.VOTE_BODY_INVALID);
  const playerId = toPositiveId(body.playerId);
  if (Number.isNaN(playerId)) throw validationError(MSG.VOTE_BODY_INVALID);
  const pemilih = viewerPlayerId(viewer);
  if (!pemilih) throw validationError(MSG.NO_PLAYER);

  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const event = await inTransaction(prisma, async (tx) => {
    const { event: ev, keadaan } = await kunciVotingDibuka(tx, viewer, eventId, now);
    if (!keadaan.timPemain.has(pemilih)) throw conflictError(MSG.VOTER_NOT_PARTICIPANT);
    if (!keadaan.layak.has(pemilih)) throw conflictError(MSG.VOTER_ABSENT);
    if (playerId === pemilih) throw validationError(MSG.SELF_VOTE);
    if (!keadaan.layak.has(playerId)) throw validationError(MSG.CANDIDATE_INVALID);
    await tx.motmVote.upsert({
      where: { eventId_pemilihPlayerId: { eventId: ev.id, pemilihPlayerId: pemilih } },
      create: { eventId: ev.id, pemilihPlayerId: pemilih, playerId },
      update: { playerId },
    });
    return ev;
  });
  return susunVoting(prisma, event, viewer, now);
}

/**
 * POST /api/events/:id/motm/voting/tutup (admin): { playerId? }.
 * Closes the vote: the player with the most valid votes becomes MOTM. On a
 * tie `playerId` must name one of the tied players. Without valid votes 409.
 */
async function tutupVoting(actor, eventIdParam, body, deps = {}) {
  const eventId = parseId(eventIdParam, MSG.EVENT_NOT_FOUND);
  const input = body === undefined || body === null ? {} : body;
  if (!isBody(input)) throw validationError(MSG.TUTUP_BODY_INVALID);
  const pilihan =
    input.playerId === undefined || input.playerId === null || input.playerId === ""
      ? null
      : toPositiveId(input.playerId);
  if (Number.isNaN(pilihan)) throw validationError(MSG.TUTUP_BODY_INVALID);

  const prisma = getPrisma(deps);
  const now = nowOf(deps);
  const event = await inTransaction(prisma, async (tx) => {
    const { event: ev, keadaan } = await kunciVotingDibuka(tx, actor, eventId, now);
    const suaraRows = await tx.motmVote.findMany({
      where: { eventId: ev.id },
      select: { pemilihPlayerId: true, playerId: true },
    });
    const { teratas } = hitungPerolehan(suaraRows, keadaan.layak);
    if (teratas.length === 0) throw conflictError(MSG.NO_VOTES);
    let pemenang;
    if (pilihan !== null) {
      if (!teratas.includes(pilihan)) throw validationError(MSG.NOT_TOP);
      pemenang = pilihan;
    } else if (teratas.length > 1) {
      throw conflictError(MSG.TIE);
    } else {
      pemenang = teratas[0];
    }
    const ditetapkanOleh = actorId(actor);
    await tx.motmEvent.upsert({
      where: { eventId: ev.id },
      create: { eventId: ev.id, playerId: pemenang, ditetapkanOleh },
      update: { playerId: pemenang, ditetapkanOleh },
    });
    return ev;
  });
  return susunVoting(prisma, event, actor, now);
}

module.exports = {
  STATUS_VOTING,
  ALASAN,
  MSG,
  pemainLayak,
  hitungPerolehan,
  statusVoting,
  alasanTidakBolehMemilih,
  ambilVoting,
  pilihMotm,
  tutupVoting,
};
