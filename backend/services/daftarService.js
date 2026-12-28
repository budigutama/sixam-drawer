/**
 * Daftar member mandiri (rencana 2026-12-19, T1; status Unverified rencana
 * 2026-12-20).
 * Public: a prospective member checks a phone number, then registers a
 * player + a member account in one transaction. Owner defaults:
 * - The new player and account are active but the account is Unverified
 *   (daftarMandiri, disetujuiPada null; services/statusAkun.js): it can log
 *   in, but cannot register for events or order merchandise until an admin
 *   verifies it (POST /api/users/:id/setujui, setujuiPendaftaran below) or
 *   rejects it (POST /api/users/:id/tolak, tolakPendaftaran below: hard
 *   delete of the account and its player while they have no data yet).
 * - POST /api/daftar never takes over a known number (a player's no_hp in
 *   any form, or a username): 409.
 * - Klaim pemain (rencana 2026-12-28, bagian 4a, replaces the old Q2 "no
 *   claiming"): an active player without account whose number matches in
 *   exactly one equivalent form, with no username in any of those forms, can
 *   be claimed with POST /api/daftar/klaim (klaim below): an Unverified
 *   account with klaimPemain = true, linked to that player. It cannot log in
 *   until an admin verifies it (K3, statusAkun.klaimMenunggu); rejecting it
 *   deletes only the account, never the player (K4).
 * - Q3: skillPot 1.
 * Only the fields noHp, nama, posisiDefault, password and email (optional)
 * are read from the body of POST /api/daftar (allowlist); anything else
 * (role, skillPot, isActive, playerId, username, ...) is ignored. The claim
 * body must be exactly { noHp, password } (anything else 400). Responses
 * never carry data of other people (no player name or data at all for a
 * claim).
 */

const bcrypt = require("bcryptjs");
const { Prisma } = require("@prisma/client");
const { ROLES } = require("./roles");
const { BCRYPT_ROUNDS, MIN_PASSWORD_LENGTH, MAX_PASSWORD_BYTES, parseUserId } = require("./userService");
const { validationError, notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { uraiNoHp, PESAN_TIDAK_VALID } = require("./nomorHp");
const { normalisasiEmail, POLA_KARAKTER_KONTROL } = require("./emailPemain");
const { belumDiverifikasi, klaimNomorBerbeda } = require("./statusAkun");

const POSISI = Object.freeze(["GK", "DEF", "MID", "FW"]);
const MAKS_NAMA = 100; // code points
const SKILL_POT_BAWAAN = 1;
const ZONA_WIB_MS = 7 * 60 * 60 * 1000;

const PESAN = Object.freeze({
  SUDAH_TERDAFTAR: "Nomor ini sudah terdaftar. Hubungi admin untuk dibuatkan akun.",
  NO_HP_TIDAK_VALID: PESAN_TIDAK_VALID,
  NAMA_WAJIB: "Nama wajib diisi.",
  NAMA_TIDAK_VALID: "Nama tidak valid.",
  NAMA_TERLALU_PANJANG: `Nama maksimal ${MAKS_NAMA} karakter.`,
  POSISI_TIDAK_VALID: "Posisi harus GK, DEF, MID, atau FW.",
  PASSWORD_PENDEK: `Password minimal ${MIN_PASSWORD_LENGTH} karakter.`,
  PASSWORD_PANJANG: `Password maksimal ${MAX_PASSWORD_BYTES} byte.`,
  BUKAN_DAFTAR_MANDIRI: "Akun ini bukan pendaftaran mandiri.",
  SUDAH_DIVERIFIKASI: "Akun ini sudah diverifikasi.",
  USER_TIDAK_ADA: "User not found.",
  PUNYA_DATA_TERKAIT: "Pendaftaran tidak bisa ditolak karena sudah punya data terkait. Nonaktifkan saja.",
  TIDAK_BISA_KLAIM: "Nomor ini tidak bisa dipakai untuk membuat akun. Masuk atau gunakan Lupa password, atau hubungi admin.",
  KLAIM_KOLOM_TERLARANG: "Data tidak valid. Hanya No. HP dan password yang diisi.",
  KLAIM_NOMOR_BERUBAH: "No. HP pemain berubah sejak klaim; tolak klaim ini.",
});

/** The only fields of a claim body (POST /api/daftar/klaim). */
const KOLOM_KLAIM = Object.freeze(["noHp", "password"]);

/**
 * Every relation that points at a player (schema.prisma, model Player) or
 * at a user (model User: pointTransactionsDibuat). A rejected registration
 * may only be deleted while all of these are 0. Columns like didaftarkanOleh
 * / hadirDitandaiOleh are users.id without FK; they are only written by
 * admins, and an unverified account cannot be an admin (role changes are
 * refused until it is verified).
 * [prisma model, where(playerId, userId)]
 */
const RELASI_TERKAIT = Object.freeze([
  ["eventParticipant", (playerId) => ({ playerId })],
  ["teamAssignment", (playerId) => ({ playerId })],
  ["pointTransaction", (playerId, userId) => ({ OR: [{ playerId }, { dibuatOleh: userId }] })],
  ["kejadianPertandingan", (playerId) => ({ OR: [{ playerId }, { assistPlayerId: playerId }] })],
  ["motmEvent", (playerId) => ({ playerId })],
  ["motmVote", (playerId) => ({ OR: [{ pemilihPlayerId: playerId }, { playerId }] })],
  ["pesananMerchandise", (playerId) => ({ playerId })],
  ["daftarTungguEvent", (playerId) => ({ playerId })],
]);

/**
 * Relations to a user that do NOT block a rejection: their rows are only
 * about the account itself and are removed with it (FK ON DELETE CASCADE,
 * checked in tests/daftarMandiri.test.js). [prisma model]
 * - permintaanResetPassword: lupa password requests (rencana 2026-12-23).
 */
const RELASI_IKUT_TERHAPUS = Object.freeze(["permintaanResetPassword"]);

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function getHasher(deps) {
  return (deps && deps.bcrypt) || bcrypt;
}

/** @returns {{kanonik:string, setara:string[]}} or 400 */
function validasiNoHp(noHp) {
  const hasil = uraiNoHp(noHp);
  if (!hasil) throw validationError(PESAN.NO_HP_TIDAK_VALID);
  return hasil;
}

/**
 * Same rule as players (non-empty after trim, no control characters), plus a
 * length limit.
 */
function validasiNama(nama) {
  if (typeof nama !== "string" || nama.trim().length === 0) {
    throw validationError(PESAN.NAMA_WAJIB);
  }
  const bersih = nama.trim();
  if (POLA_KARAKTER_KONTROL.test(bersih)) throw validationError(PESAN.NAMA_TIDAK_VALID);
  if (Array.from(bersih).length > MAKS_NAMA) throw validationError(PESAN.NAMA_TERLALU_PANJANG);
  return bersih;
}

function validasiPosisi(posisi) {
  if (typeof posisi !== "string" || !POSISI.includes(posisi)) {
    throw validationError(PESAN.POSISI_TIDAK_VALID);
  }
  return posisi;
}

/** Same limits as userService.validatePassword (min 8 chars, max 72 bytes). */
function validasiPassword(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw validationError(PESAN.PASSWORD_PENDEK);
  }
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw validationError(PESAN.PASSWORD_PANJANG);
  }
  return password;
}

/**
 * Allowlist + validation of the registration body.
 * @returns {{noHp:string, setara:string[], nama:string, posisiDefault:string, password:string, email:string|null}}
 */
function validasiPendaftaran(body) {
  const { noHp, nama, posisiDefault, password, email } = body && typeof body === "object" ? body : {};
  const { kanonik, setara } = validasiNoHp(noHp);
  return {
    noHp: kanonik,
    setara,
    nama: validasiNama(nama),
    posisiDefault: validasiPosisi(posisiDefault),
    password: validasiPassword(password),
    email: normalisasiEmail(email),
  };
}

/** Today's WIB calendar date as 00:00 UTC (same shape as "YYYY-MM-DD" input). */
function hariIniWib(now = new Date()) {
  const tanggal = new Date(now.getTime() + ZONA_WIB_MS).toISOString().slice(0, 10);
  return new Date(`${tanggal}T00:00:00.000Z`);
}

/** true when a player (any equivalent form) or a username already uses the number. */
async function nomorDipakai(db, setara) {
  const player = await db.player.findFirst({
    where: { noHp: { in: setara } },
    select: { id: true },
  });
  if (player) return true;
  const user = await db.user.findFirst({
    where: { username: { in: setara } },
    select: { id: true },
  });
  return Boolean(user);
}

/**
 * The player that a number may claim (rencana 2026-12-28, K1/K9), or null:
 * - exactly one player has the number in an equivalent form (a number stored
 *   twice in different forms is never claimable),
 * - that player is active,
 * - no account is linked to it, and no username uses any equivalent form.
 * @returns {Promise<{id:number}|null>} never more than the id
 */
async function pemainBisaDiklaim(db, setara) {
  const pemain = await db.player.findMany({
    where: { noHp: { in: setara } },
    select: { id: true, isActive: true },
    take: 2,
  });
  if (!Array.isArray(pemain) || pemain.length !== 1) return null;
  const [p] = pemain;
  if (!p || p.isActive !== true || !Number.isInteger(p.id)) return null;
  const akun = await db.user.findFirst({
    where: { OR: [{ playerId: p.id }, { username: { in: setara } }] },
    select: { id: true },
  });
  return akun ? null : { id: p.id };
}

/**
 * POST /api/daftar/cek-nohp. Three states, nothing about the player itself:
 * - { terdaftar: false, bisaKlaim: false }: unknown number (POST /api/daftar)
 * - { terdaftar: true,  bisaKlaim: true }:  claimable player (POST /api/daftar/klaim)
 * - { terdaftar: true,  bisaKlaim: false }: any other known number (log in /
 *   lupa password; does not say whether there is an account or a player)
 * @returns {Promise<{terdaftar:boolean, bisaKlaim:boolean}>}
 */
async function cekNoHp(noHp, deps) {
  const { setara } = validasiNoHp(noHp);
  const db = getPrisma(deps);
  if (!(await nomorDipakai(db, setara))) return { terdaftar: false, bisaKlaim: false };
  return { terdaftar: true, bisaKlaim: Boolean(await pemainBisaDiklaim(db, setara)) };
}

/**
 * Allowlist + validation of a claim body: exactly noHp + password.
 * @returns {{noHp:string, setara:string[], password:string}}
 */
function validasiKlaim(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw validationError(PESAN.KLAIM_KOLOM_TERLARANG);
  if (Object.keys(body).some((k) => !KOLOM_KLAIM.includes(k))) throw validationError(PESAN.KLAIM_KOLOM_TERLARANG);
  const { kanonik, setara } = validasiNoHp(body.noHp);
  return { noHp: kanonik, setara, password: validasiPassword(body.password) };
}

/**
 * POST /api/daftar/klaim (public, rencana 2026-12-28 K2): creates an
 * Unverified claim account for the claimable player of the number
 * (pemainBisaDiklaim): username = the canonical number (every equivalent form
 * of players.no_hp has the same canonical form), role member, playerId,
 * daftarMandiri true, disetujuiPada null, klaimPemain true. The player is not
 * changed. The conditions are checked again inside the transaction after a
 * row lock on the player, so a parallel admin change (noHp, isActive, a new
 * account) is seen; two claims at once lose on the unique users.player_id /
 * users.username (P2002 -> 409).
 * @returns {Promise<{username:string, terverifikasi:false, menungguPersetujuan:true}>}
 *   no player name or data
 */
async function klaim(body, deps) {
  const prisma = getPrisma(deps);
  const data = validasiKlaim(body);
  // Cheap check before bcrypt, so an unclaimable number costs no hashing.
  if (!(await pemainBisaDiklaim(prisma, data.setara))) throw conflictError(PESAN.TIDAK_BISA_KLAIM);
  const passwordHash = await getHasher(deps).hash(data.password, BCRYPT_ROUNDS);

  try {
    await prisma.$transaction(async (tx) => {
      const calon = await pemainBisaDiklaim(tx, data.setara);
      if (!calon) throw conflictError(PESAN.TIDAK_BISA_KLAIM);
      await tx.$queryRaw(
        Prisma.sql`/* daftar:klaim_kunci_pemain */ SELECT "id" FROM "players" WHERE "id" = ${calon.id}::int FOR UPDATE`,
      );
      // Read again after the lock (READ COMMITTED sees committed changes).
      const pemain = await pemainBisaDiklaim(tx, data.setara);
      if (!pemain || pemain.id !== calon.id) throw conflictError(PESAN.TIDAK_BISA_KLAIM);
      await tx.user.create({
        data: {
          username: data.noHp,
          passwordHash,
          role: ROLES.MEMBER,
          playerId: pemain.id,
          mustChangePassword: false,
          isActive: true,
          daftarMandiri: true,
          klaimPemain: true,
        },
        select: { id: true },
      });
    }, TX_OPTIONS);
  } catch (err) {
    if (err && err.code === "P2002") throw conflictError(PESAN.TIDAK_BISA_KLAIM);
    throw err;
  }
  return { username: data.noHp, terverifikasi: false, menungguPersetujuan: true };
}

/**
 * POST /api/daftar: creates an active player + an active, Unverified member
 * account (daftarMandiri true, disetujuiPada null).
 * @returns {Promise<{username:string, nama:string, terverifikasi:false}>}
 */
async function daftar(body, deps) {
  const prisma = getPrisma(deps);
  const data = validasiPendaftaran(body);
  const now = (deps && deps.now) || new Date();
  const passwordHash = await getHasher(deps).hash(data.password, BCRYPT_ROUNDS);

  try {
    await prisma.$transaction(async (tx) => {
      if (await nomorDipakai(tx, data.setara)) throw conflictError(PESAN.SUDAH_TERDAFTAR);
      const player = await tx.player.create({
        data: {
          nama: data.nama,
          noHp: data.noHp,
          tglBergabung: hariIniWib(now),
          posisiDefault: data.posisiDefault,
          skillPot: SKILL_POT_BAWAAN,
          email: data.email,
          isActive: true,
        },
        select: { id: true },
      });
      await tx.user.create({
        data: {
          username: data.noHp,
          passwordHash,
          role: ROLES.MEMBER,
          playerId: player.id,
          mustChangePassword: false,
          isActive: true,
          daftarMandiri: true,
        },
        select: { id: true },
      });
    }, TX_OPTIONS);
  } catch (err) {
    // Two registrations of the same number at once: the unique index on
    // players.no_hp / users.username / users.player_id wins.
    if (err && err.code === "P2002") throw conflictError(PESAN.SUDAH_TERDAFTAR);
    throw err;
  }
  return { username: data.noHp, nama: data.nama, terverifikasi: false };
}

/** Same order of checks as setujui: 404, then 409 with the reason. */
function alasanSudahDiverifikasi(user) {
  if (!user) return notFoundError(PESAN.USER_TIDAK_ADA);
  if (!user.daftarMandiri) return conflictError(PESAN.BUKAN_DAFTAR_MANDIRI);
  return conflictError(PESAN.SUDAH_DIVERIFIKASI);
}

/** where for a self-registered account that is not verified yet (any isActive). */
const BELUM_DIVERIFIKASI = Object.freeze({ daftarMandiri: true, disetujuiPada: null });

/**
 * POST /api/users/:id/setujui (admin, UI "Verifikasi"): verifies a
 * self-registered account (active or not) in one transaction: records
 * disetujuiPada/Oleh and activates the account and its player.
 * A claim account (klaimPemain, K10) is only verified while its player still
 * exists and still has the claimed number: the player row is locked
 * (FOR UPDATE, before the user row, same order as klaim) and read again, so a
 * parallel admin change of the number or a delete either finished before
 * (409) or waits until this transaction is done.
 * 404 unknown user; 409 not self-registered / already verified / claim no
 * longer matches (PESAN.KLAIM_NOMOR_BERUBAH).
 */
async function setujuiPendaftaran(actor, id, deps) {
  const prisma = getPrisma(deps);
  const userId = parseUserId(id);
  const now = (deps && deps.now) || new Date();

  return prisma.$transaction(async (tx) => {
    const awal = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, playerId: true, daftarMandiri: true, disetujuiPada: true, klaimPemain: true },
    });
    const akunKlaim = belumDiverifikasi(awal) && awal.klaimPemain === true;
    let syaratKlaim = {};
    if (akunKlaim) {
      const playerId = awal.playerId ?? null;
      if (playerId === null) throw conflictError(PESAN.KLAIM_NOMOR_BERUBAH);
      await tx.$queryRaw(
        Prisma.sql`/* daftar:setujui_klaim_kunci_pemain */ SELECT "id" FROM "players" WHERE "id" = ${playerId}::int FOR UPDATE`,
      );
      // Read after the lock (READ COMMITTED sees committed changes).
      const pemain = await tx.player.findUnique({ where: { id: playerId }, select: { id: true, noHp: true } });
      if (klaimNomorBerbeda(awal, pemain)) throw conflictError(PESAN.KLAIM_NOMOR_BERUBAH);
      // The account must still be this claim on this player.
      syaratKlaim = { klaimPemain: true, playerId, username: awal.username };
    }

    const hasil = await tx.user.updateMany({
      where: { id: userId, ...BELUM_DIVERIFIKASI, ...syaratKlaim },
      data: { isActive: true, disetujuiPada: now, disetujuiOleh: actor && actor.id ? actor.id : null },
    });
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        playerId: true,
        daftarMandiri: true,
        disetujuiPada: true,
      },
    });
    if (!hasil || hasil.count !== 1) {
      if (akunKlaim && belumDiverifikasi(user)) throw conflictError(PESAN.KLAIM_NOMOR_BERUBAH);
      throw alasanSudahDiverifikasi(user);
    }
    if (user.playerId !== null && user.playerId !== undefined) {
      await tx.player.update({
        where: { id: user.playerId },
        data: { isActive: true },
        select: { id: true },
      });
    }
    return user;
  }, TX_OPTIONS);
}

/**
 * POST /api/users/:id/tolak (admin): rejects a self-registered account that
 * is not verified yet (active or not) by deleting the account and its player
 * in one transaction, but only while neither has any related data
 * (RELASI_TERKAIT).
 * A claim account (klaimPemain, rencana 2026-12-28 K4) is deleted alone: its
 * player existed before the claim and is never deleted or changed; only rows
 * the account itself created block the rejection.
 * 400 bad id; 404 unknown user; 409 not unverified (same reasons as setujui)
 * or related data exists.
 * @returns {Promise<{id:number, username:string}>}
 */
async function tolakPendaftaran(_actor, id, deps) {
  const prisma = getPrisma(deps);
  const userId = parseUserId(id);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          isActive: true,
          playerId: true,
          daftarMandiri: true,
          disetujuiPada: true,
          klaimPemain: true,
        },
      });
      if (!belumDiverifikasi(user)) throw alasanSudahDiverifikasi(user);
      const akunKlaim = user.klaimPemain === true;
      // For a claim the player is left out entirely (not locked, not
      // counted, not deleted).
      const playerId = akunKlaim ? null : (user.playerId ?? null);

      if (playerId !== null) {
        // Row lock: an insert that references this player (participant, order,
        // ...) takes FOR KEY SHARE on it, so it either finished before (and is
        // counted below) or waits and then fails on the missing player.
        await tx.$queryRaw(
          Prisma.sql`/* daftar:tolak_kunci_pemain */ SELECT "id" FROM "players" WHERE "id" = ${playerId}::int FOR UPDATE`,
        );
      }
      for (const [model, where] of RELASI_TERKAIT) {
        if (playerId === null && model !== "pointTransaction") continue;
        const filter = playerId === null ? { dibuatOleh: userId } : where(playerId, userId);
        const jumlah = await tx[model].count({ where: filter });
        if (jumlah > 0) throw conflictError(PESAN.PUNYA_DATA_TERKAIT);
      }

      // Conditional: a parallel setujui (or a second tolak) wins or loses
      // on the row lock; the loser sees count 0.
      const hapus = await tx.user.deleteMany({
        where: { id: userId, ...BELUM_DIVERIFIKASI, ...(akunKlaim ? { klaimPemain: true } : {}) },
      });
      if (!hapus || hapus.count !== 1) {
        const sekarang = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, isActive: true, daftarMandiri: true, disetujuiPada: true },
        });
        throw alasanSudahDiverifikasi(sekarang);
      }
      if (playerId !== null) {
        await tx.player.deleteMany({ where: { id: playerId } });
      }
      return { id: user.id, username: user.username };
    }, TX_OPTIONS);
  } catch (err) {
    // A restricting FK (ledger, match events, MOTM, orders) appeared anyway.
    if (err && err.code === "P2003") throw conflictError(PESAN.PUNYA_DATA_TERKAIT);
    throw err;
  }
}

module.exports = {
  POSISI,
  MAKS_NAMA,
  SKILL_POT_BAWAAN,
  PESAN,
  KOLOM_KLAIM,
  validasiNoHp,
  validasiNama,
  validasiPosisi,
  validasiPassword,
  validasiPendaftaran,
  hariIniWib,
  nomorDipakai,
  pemainBisaDiklaim,
  cekNoHp,
  validasiKlaim,
  klaim,
  daftar,
  klaimNomorBerbeda,
  setujuiPendaftaran,
  RELASI_TERKAIT,
  RELASI_IKUT_TERHAPUS,
  tolakPendaftaran,
};
