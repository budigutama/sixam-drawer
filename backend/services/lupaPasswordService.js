/**
 * Lupa password (rencana 2026-12-23-lupa-password.md, T1).
 *
 * A member who forgot the password asks for a reset from the login page
 * (POST /api/lupa-password, public, rate limited per IP). Nothing changes on
 * the account yet: the old password keeps working until an admin approves.
 * An admin then approves (setujui: 6-digit temporary password, shown once to
 * the admin, who sends it via WhatsApp) or rejects (tolak).
 *
 * Anti-enumeration: ajukan always gives the same answer for a valid number,
 * whether it belongs to an account or not, the account is inactive or an
 * admin, or a request is already waiting. It does no bcrypt; the only extra
 * work for a known number is one INSERT ... ON CONFLICT DO NOTHING
 * (createMany skipDuplicates), and an error there is swallowed (logged
 * without data) so it cannot turn into a different status code.
 *
 * One waiting request per user: kunci_menunggu = user_id while
 * status = 'menunggu' (unique index + CHECK in migration
 * 20261228090000_permintaan_reset_password); a repeated request is a no-op.
 * The temporary password is never stored or logged in plain text; it is
 * valid 48 hours (users.password_sementara_sampai, checked at login).
 *
 * Privacy: the client IP is stored only as ip_hash, the same keyed HMAC as
 * the public rate limit (rateLimitPublikService.kunciPublik('lupa_pw', ...),
 * secret JWT_SECRET), never raw. Rows that were processed more than 90 days
 * ago are deleted (best effort) on every ajukan.
 *
 * A waiting request is also closed ('dibatalkan') when the password changes
 * another way or the account is deactivated (permintaanResetPassword.js:
 * userService.resetPassword/resetPasswordAcak/updateUser,
 * authService.changeOwnPassword, playerService.writePlayerUpdate).
 */

const bcrypt = require("bcryptjs");
const { Prisma } = require("@prisma/client");
const { ROLES } = require("./roles");
const { notFoundError, conflictError, TX_OPTIONS } = require("./errors");
const { normalisasiNoHp } = require("./nomorHp");
const { validasiNoHp } = require("./daftarService");
const { BCRYPT_ROUNDS, buatPasswordSementara, bukaKunciLogin } = require("./userService");
const { normalisasiIp } = require("./loginRateLimitService");
const { kunciPublik } = require("./rateLimitPublikService");
const { STATUS_PERMINTAAN, batasPasswordSementara } = require("./permintaanResetPassword");
const { klaimMenunggu } = require("./statusAkun");

const STATUS = STATUS_PERMINTAAN;

const MAKS_KANDIDAT = 5;
const SIMPAN_HARI = 90; // processed rows older than this are deleted
const HARI_MS = 24 * 60 * 60 * 1000;

const PESAN = Object.freeze({
  TERKIRIM: "Permintaan terkirim. Admin akan mengirim password baru lewat WhatsApp ke nomor ini.",
  TIDAK_ADA: "Permintaan reset password tidak ditemukan.",
  SUDAH_DIPROSES: "Permintaan ini sudah diproses.",
  AKUN_TIDAK_BISA: "Akun ini nonaktif atau admin, jadi passwordnya tidak bisa direset lewat permintaan ini.",
});

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function getHasher(deps) {
  return (deps && deps.bcrypt) || bcrypt;
}

function getLogger(deps) {
  return (deps && deps.logger) || console;
}

/**
 * What is stored for the client IP: the hex HMAC-SHA256 the public rate
 * limit uses for this IP (kunciPublik('lupa_pw', ip, secret).kunci, 64 hex
 * chars, IPv6 per /64), never the raw IP. null when there is no usable IP
 * or no secret.
 * @param {string|null} ip from loginRateLimit.clientIp
 * @param {string} [secret] default process.env.JWT_SECRET
 * @returns {string|null}
 */
function ipHashUntukDisimpan(ip, secret = process.env.JWT_SECRET) {
  if (normalisasiIp(ip) === null) return null;
  try {
    return kunciPublik("lupa_pw", ip, secret).kunci;
  } catch {
    return null; // no secret: store nothing rather than the raw IP
  }
}

function catatGalat(deps, pesan, err) {
  try {
    getLogger(deps).error(pesan, {
      galat: err && typeof err.code === "string" ? err.code : (err && err.name) || "unknown",
    });
  } catch {
    // ignore
  }
}

/**
 * Best effort: delete requests that were processed (not 'menunggu') more
 * than 90 days ago. Errors are logged (code only) and swallowed.
 */
async function bersihkanLama(prisma, now, deps) {
  try {
    await prisma.permintaanResetPassword.deleteMany({
      where: {
        status: { not: STATUS.MENUNGGU },
        diprosesPada: { lt: new Date(now.getTime() - SIMPAN_HARI * HARI_MS) },
      },
    });
  } catch (err) {
    catatGalat(deps, "lupa password: cleanup failed", err);
  }
}

/** 404 for anything that is not a positive int4. */
function parsePermintaanId(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw notFoundError(PESAN.TIDAK_ADA);
  return n;
}

/**
 * Accounts that may ask: active members whose username is the number (any
 * equivalent form) or whose linked player has the number. Admin accounts and
 * inactive accounts are filtered out in the query itself.
 */
function whereAkunUntukNomor(setara) {
  return {
    isActive: true,
    role: ROLES.MEMBER,
    OR: [{ username: { in: setara } }, { player: { is: { noHp: { in: setara } } } }],
  };
}

/**
 * POST /api/lupa-password.
 * @param {unknown} noHp
 * @param {string|null} ip from loginRateLimit.clientIp
 * @returns {Promise<{pesan:string}>} always the same; 400 only for a bad format
 */
async function ajukan(noHp, ip, deps) {
  const { setara } = validasiNoHp(noHp); // 400, same as /api/daftar/cek-nohp
  const prisma = getPrisma(deps);
  // Same for every valid number (known or not), so it reveals nothing.
  await bersihkanLama(prisma, (deps && deps.now) || new Date(), deps);

  const kandidat = await prisma.user.findMany({
    where: whereAkunUntukNomor(setara),
    select: { id: true, role: true, isActive: true },
    orderBy: { id: "asc" },
    take: MAKS_KANDIDAT,
  });
  // Defensive: the query already filters these.
  const userIds = [
    ...new Set(kandidat.filter((u) => u && u.isActive === true && u.role === ROLES.MEMBER).map((u) => u.id)),
  ];

  if (userIds.length > 0) {
    const ipHash = ipHashUntukDisimpan(ip, deps && deps.secret !== undefined ? deps.secret : process.env.JWT_SECRET);
    try {
      // INSERT ... ON CONFLICT DO NOTHING: a waiting request (same
      // kunci_menunggu) stays as it is, no second row.
      await prisma.permintaanResetPassword.createMany({
        data: userIds.map((userId) => ({ userId, ipHash, kunciMenunggu: userId })),
        skipDuplicates: true,
      });
    } catch (err) {
      catatGalat(deps, "lupa password: request not saved", err);
    }
  }
  return { pesan: PESAN.TERKIRIM };
}

/**
 * GET /api/permintaan-reset-password (admin): waiting requests, oldest first.
 * akunKlaimMenunggu (rencana 2026-12-28 K12): the account is a claim that is
 * not verified yet; per K11 the admin approves this reset first (the
 * temporary password goes to the recorded number and replaces the
 * claimant's password), then the claim.
 * @returns {Promise<Array<{id:number, dibuatPada:Date, user:{id:number, username:string},
 *   pemain:{id:number, nama:string, noHp:string|null}|null, akunKlaimMenunggu:boolean}>>}
 */
async function daftarMenunggu(deps) {
  const rows = await getPrisma(deps).permintaanResetPassword.findMany({
    where: { status: STATUS.MENUNGGU },
    orderBy: [{ dibuatPada: "asc" }, { id: "asc" }],
    select: {
      id: true,
      dibuatPada: true,
      user: {
        select: {
          id: true,
          username: true,
          daftarMandiri: true,
          disetujuiPada: true,
          klaimPemain: true,
          player: { select: { id: true, nama: true, noHp: true } },
        },
      },
    },
  });
  return rows.map((r) => {
    const user = r.user || {};
    const p = user.player || null;
    return {
      id: r.id,
      dibuatPada: r.dibuatPada,
      user: { id: user.id, username: user.username },
      pemain: p ? { id: p.id, nama: p.nama, noHp: p.noHp ?? null } : null,
      akunKlaimMenunggu: klaimMenunggu(user),
    };
  });
}

/** Locks the request row (SELECT ... FOR UPDATE). @returns {{id, userId, status}|null} */
async function kunciPermintaan(tx, id) {
  const rows = await tx.$queryRaw(
    Prisma.sql`/* lupa_password:kunci */ SELECT "id", "user_id" AS "userId", "status" FROM "permintaan_reset_password" WHERE "id" = ${id}::int FOR UPDATE`,
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

function dataDiproses(status, admin, now) {
  return {
    status,
    diprosesPada: now,
    diprosesOleh: admin && Number.isInteger(admin.id) ? admin.id : null,
    kunciMenunggu: null,
  };
}

/**
 * POST /api/permintaan-reset-password/:id/setujui (admin).
 * In one transaction: lock the request, check it is waiting (409) and the
 * account is still an active member (409), set the new hash,
 * mustChangePassword true, tokenVersion + 1 (all sessions revoked) and
 * passwordSementaraSampai now + 48 h, mark the request approved. The user
 * update is conditional (updateMany where id + isActive + role member,
 * count must be 1): a deactivation or role change committed after the
 * read gives 409 and the transaction rolls back. Then (best effort) unlock the login rate limit of
 * the username, like userService.resetPassword.
 * @returns {Promise<{passwordSementara:string, username:string, nama:string|null, noHp:string|null}>}
 */
async function setujui(admin, id, deps) {
  const prisma = getPrisma(deps);
  const permintaanId = parsePermintaanId(id);
  const now = (deps && deps.now) || new Date();

  // bcrypt outside the transaction: the row lock is held only briefly.
  const passwordSementara = buatPasswordSementara(deps && deps.randomInt);
  const passwordHash = await getHasher(deps).hash(passwordSementara, BCRYPT_ROUNDS);

  const user = await prisma.$transaction(async (tx) => {
    const permintaan = await kunciPermintaan(tx, permintaanId);
    if (!permintaan) throw notFoundError(PESAN.TIDAK_ADA);
    if (permintaan.status !== STATUS.MENUNGGU) throw conflictError(PESAN.SUDAH_DIPROSES);

    const akun = await tx.user.findUnique({
      where: { id: permintaan.userId },
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        player: { select: { nama: true, noHp: true } },
      },
    });
    if (!akun || akun.isActive !== true || akun.role !== ROLES.MEMBER) {
      throw conflictError(PESAN.AKUN_TIDAK_BISA);
    }
    const hasil = await tx.user.updateMany({
      where: { id: akun.id, isActive: true, role: ROLES.MEMBER },
      data: {
        passwordHash,
        mustChangePassword: true,
        tokenVersion: { increment: 1 },
        passwordSementaraSampai: batasPasswordSementara(now),
      },
    });
    if (!hasil || hasil.count !== 1) throw conflictError(PESAN.AKUN_TIDAK_BISA);
    await tx.permintaanResetPassword.update({
      where: { id: permintaanId },
      data: dataDiproses(STATUS.DISETUJUI, admin, now),
      select: { id: true },
    });
    return akun;
  }, TX_OPTIONS);

  await bukaKunciLogin(prisma, user.username, deps);

  const pemain = user.player || null;
  let noHp = pemain && pemain.noHp ? pemain.noHp : null;
  if (noHp === null && normalisasiNoHp(user.username) !== null) noHp = user.username;
  return {
    passwordSementara,
    username: user.username,
    nama: pemain ? pemain.nama : null,
    noHp,
  };
}

/**
 * POST /api/permintaan-reset-password/:id/tolak (admin). 404 unknown, 409
 * not waiting. The account is not touched.
 * @returns {Promise<{id:number, status:'ditolak'}>}
 */
async function tolak(admin, id, deps) {
  const prisma = getPrisma(deps);
  const permintaanId = parsePermintaanId(id);
  const now = (deps && deps.now) || new Date();

  await prisma.$transaction(async (tx) => {
    const permintaan = await kunciPermintaan(tx, permintaanId);
    if (!permintaan) throw notFoundError(PESAN.TIDAK_ADA);
    if (permintaan.status !== STATUS.MENUNGGU) throw conflictError(PESAN.SUDAH_DIPROSES);
    await tx.permintaanResetPassword.update({
      where: { id: permintaanId },
      data: dataDiproses(STATUS.DITOLAK, admin, now),
      select: { id: true },
    });
  }, TX_OPTIONS);
  return { id: permintaanId, status: STATUS.DITOLAK };
}

module.exports = {
  STATUS,
  PESAN,
  SIMPAN_HARI,
  ipHashUntukDisimpan,
  parsePermintaanId,
  whereAkunUntukNomor,
  ajukan,
  daftarMenunggu,
  setujui,
  tolak,
};
