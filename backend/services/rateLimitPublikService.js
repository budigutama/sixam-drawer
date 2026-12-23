/**
 * Rate limit for the public routes without a login (self-registration,
 * rencana 2026-12-19 Q4; lupa password, rencana 2026-12-23): per client IP,
 * a fixed window of one hour.
 * - 'daftar': POST /api/daftar, 5 requests per hour
 * - 'cek_hp': POST /api/daftar/cek-nohp, 20 requests per hour
 * - 'lupa_pw': POST /api/lupa-password, 5 requests per hour (rencana
 *   2026-12-23-lupa-password, "lupa_password"; the stored jenis must fit
 *   login_attempts.jenis varchar(8), CHECK widened in migration
 *   20261228090000_permintaan_reset_password)
 * Every request counts (not only failures). The 6th ('daftar', 'lupa_pw') /
 * 21st ('cek_hp') request in the window is refused until the window ends
 * (429 + Retry-After).
 *
 * Global cap (review T4): the client IP can be spoofed on some hosts (e.g.
 * X-Forwarded-For on Render), so there is also ONE bucket per jenis for all
 * clients together: 'daftar' 30, 'cek_hp' 300, 'lupa_pw' 30 per hour. It is only
 * counted when the per-IP bucket let the request through, so one client
 * that keeps hammering from a single IP cannot use up the global quota by
 * itself. Exceeding it gives the same 429 + Retry-After.
 *
 * Storage: the existing login_attempts table (one row per key), with its own
 * jenis values ('daftar', 'cek_hp', 'lupa_pw'; the CHECK is widened in
 * migrations 20261222090000_daftar_mandiri and
 * 20261228090000_permintaan_reset_password). The login limiter is not changed: its keys
 * are HMACs of a different domain and jenis, so its upsert never touches
 * these rows; its occasional cleanup (bersihkan) also removes old rows of
 * these kinds. username_hash is always NULL here, so an admin password reset
 * never deletes them.
 *
 * Keys: hex HMAC-SHA256(K, JSON.stringify([jenis, ip])) per IP and
 * hex HMAC-SHA256(K, JSON.stringify(["global", jenis])) for the global
 * bucket (first element differs, so it can never equal an IP key), with
 * K = sha256("rate-limit-publik:" + secret). No raw IP is stored. The client
 * IP comes from loginRateLimitService.clientIp (same rules as login, no
 * global trust proxy) and is normalised the same way (IPv6 per /64). When no
 * IP can be found, all such requests share one bucket ("tanpa-ip"): unlike
 * login, these routes create data, so "no IP" must not mean "no limit".
 * lupaPasswordService stores kunciPublik('lupa_pw', ip).kunci as the
 * request's ip_hash, so the raw IP is not stored there either.
 *
 * Failure handling: no secret -> the caller answers 500 (configuration
 * error, fail-closed). A DB error while counting -> fail-open with a log
 * line without raw data (same as login); the registration itself needs the
 * same database anyway.
 */

const crypto = require("node:crypto");
const { Prisma } = require("@prisma/client");
const { normalisasiIp } = require("./loginRateLimitService");

const JAM = 60 * 60;

const ATURAN_PUBLIK = Object.freeze({
  daftar: Object.freeze({ batas: 5, jendelaDetik: JAM }),
  cek_hp: Object.freeze({ batas: 20, jendelaDetik: JAM }),
  lupa_pw: Object.freeze({ batas: 5, jendelaDetik: JAM }),
});

const JENIS_PUBLIK = Object.freeze(Object.keys(ATURAN_PUBLIK));

// One bucket per jenis for all clients together (same window).
const ATURAN_GLOBAL = Object.freeze({
  daftar: Object.freeze({ batas: 30, jendelaDetik: JAM }),
  cek_hp: Object.freeze({ batas: 300, jendelaDetik: JAM }),
  lupa_pw: Object.freeze({ batas: 30, jendelaDetik: JAM }),
});
const BUCKET_TANPA_IP = "tanpa-ip";
const MAKS_JUMLAH = 1000000; // the counter stops here (no overflow)

const MSG_PUBLIK = Object.freeze({
  TERLALU_BANYAK: "Terlalu banyak percobaan. Coba lagi nanti.",
});

class RateLimitConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "RateLimitConfigError";
  }
}

const HEX64 = /^[0-9a-f]{64}$/;

function kunciHmac(secret) {
  if (typeof secret !== "string" || secret.trim() === "") {
    throw new RateLimitConfigError("public rate limit: secret is required");
  }
  return crypto.createHash("sha256").update("rate-limit-publik:" + secret).digest();
}

/**
 * @param {'daftar'|'cek_hp'|'lupa_pw'} jenis
 * @param {string|null} ip raw client IP (from clientIp) or null
 * @param {string} secret
 * @returns {{kunci:string, jenis:string, aturan:{batas:number, jendelaDetik:number}}}
 */
function kunciPublik(jenis, ip, secret) {
  if (!JENIS_PUBLIK.includes(jenis)) throw new Error("public rate limit: unknown jenis");
  const ipNorm = normalisasiIp(ip) || BUCKET_TANPA_IP;
  const kunci = crypto
    .createHmac("sha256", kunciHmac(secret))
    .update(JSON.stringify([jenis, ipNorm]))
    .digest("hex");
  return { kunci, jenis, aturan: ATURAN_PUBLIK[jenis] };
}

/**
 * The global bucket of `jenis` (all clients together).
 * @returns {{kunci:string, jenis:string, aturan:{batas:number, jendelaDetik:number}}}
 */
function kunciGlobal(jenis, secret) {
  if (!JENIS_PUBLIK.includes(jenis)) throw new Error("public rate limit: unknown jenis");
  const kunci = crypto
    .createHmac("sha256", kunciHmac(secret))
    .update(JSON.stringify(["global", jenis]))
    .digest("hex");
  return { kunci, jenis, aturan: ATURAN_GLOBAL[jenis] };
}

/**
 * One upsert per request. Per existing row:
 * - window over (jendela_mulai <= now() - jendela): jumlah 1, new window;
 * - else jumlah + 1 (capped).
 * Locked = jumlah > batas inside the window; terkunci_sampai is then the end
 * of the window, so login's cleanup keeps the row until then.
 */
function sqlCatatPublik(k) {
  if (
    !k ||
    typeof k.kunci !== "string" ||
    !HEX64.test(k.kunci) ||
    !JENIS_PUBLIK.includes(k.jenis) ||
    !k.aturan ||
    !Number.isInteger(k.aturan.batas) ||
    k.aturan.batas < 1 ||
    !Number.isInteger(k.aturan.jendelaDetik) ||
    k.aturan.jendelaDetik < 1
  ) {
    throw new Error("public rate limit: invalid key");
  }
  const { batas, jendelaDetik } = k.aturan;
  const jendela = Prisma.sql`make_interval(secs => ${jendelaDetik}::int)`;
  const habis = Prisma.sql`la."jendela_mulai" <= now() - ${jendela}`;

  return Prisma.sql`/* rate_limit_publik:catat */
INSERT INTO "login_attempts" AS la
  ("kunci", "jenis", "username_hash", "jumlah_gagal", "jendela_mulai", "terkunci_sampai", "diperbarui_pada")
VALUES (${k.kunci}::varchar(64), ${k.jenis}::varchar(8), NULL, 1, now(),
  CASE WHEN 1 > ${batas}::int THEN now() + ${jendela} ELSE NULL END, now())
ON CONFLICT ("kunci") DO UPDATE SET
  "jumlah_gagal" = CASE
    WHEN ${habis} THEN 1
    ELSE LEAST(la."jumlah_gagal" + 1, ${MAKS_JUMLAH}::int)
  END,
  "jendela_mulai" = CASE WHEN ${habis} THEN now() ELSE la."jendela_mulai" END,
  "terkunci_sampai" = CASE
    WHEN ${habis} THEN (CASE WHEN 1 > ${batas}::int THEN now() + ${jendela} ELSE NULL END)
    WHEN la."jumlah_gagal" + 1 > ${batas}::int THEN la."jendela_mulai" + ${jendela}
    ELSE NULL
  END,
  "diperbarui_pada" = now()
RETURNING
  COALESCE(la."terkunci_sampai" > now(), false) AS "terkunci",
  CASE WHEN la."terkunci_sampai" > now()
    THEN GREATEST(CEIL(EXTRACT(EPOCH FROM (la."terkunci_sampai" - now()))), 1)::int
    ELSE 0
  END AS "retryAfter"`;
}

function ringkasGalat(err) {
  if (err && typeof err.code === "string") return err.code;
  if (err && typeof err.name === "string") return err.name;
  return "unknown";
}

/** { terkunci, retryAfter } from the RETURNING rows. */
function putusanPublik(rows) {
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || row.terkunci !== true) return { terkunci: false, retryAfter: 0 };
  let detik;
  try {
    detik = Number(row.retryAfter);
  } catch {
    detik = NaN;
  }
  return { terkunci: true, retryAfter: Number.isFinite(detik) ? Math.max(1, Math.ceil(detik)) : 1 };
}

/**
 * Counts one request of `jenis` from `ip`: first the per-IP bucket, then
 * (only when that one is not locked) the global bucket of `jenis`.
 * @param {{prisma?:object, logger?:object, secret?:string}} deps
 * @returns {Promise<{terkunci:boolean, retryAfter:number, failOpen?:boolean}>}
 * @throws RateLimitConfigError when the secret (JWT_SECRET) is missing
 */
async function catatPublik(jenis, ip, deps = {}) {
  const secret = deps.secret !== undefined ? deps.secret : process.env.JWT_SECRET;
  const k = kunciPublik(jenis, ip, secret); // throws RateLimitConfigError
  const g = kunciGlobal(jenis, secret);
  const prisma = deps.prisma || require("./database");
  const logger = deps.logger || console;
  const tolak = (kunci, cakupan, hasil) => {
    try {
      logger.warn("public rate limit: refused", { jenis: kunci.jenis, cakupan, kunci: kunci.kunci.slice(0, 8) });
    } catch {
      // ignore
    }
    return hasil;
  };
  try {
    const perIp = putusanPublik(await prisma.$queryRaw(sqlCatatPublik(k)));
    if (perIp.terkunci) return tolak(k, "ip", perIp);
    const global = putusanPublik(await prisma.$queryRaw(sqlCatatPublik(g)));
    if (global.terkunci) return tolak(g, "global", global);
    return { terkunci: false, retryAfter: 0 };
  } catch (err) {
    try {
      logger.error("public rate limit: fail-open", { galat: ringkasGalat(err) });
    } catch {
      // ignore
    }
    return { terkunci: false, retryAfter: 0, failOpen: true };
  }
}

module.exports = {
  ATURAN_PUBLIK,
  ATURAN_GLOBAL,
  JENIS_PUBLIK,
  BUCKET_TANPA_IP,
  MSG_PUBLIK,
  RateLimitConfigError,
  kunciPublik,
  kunciGlobal,
  sqlCatatPublik,
  putusanPublik,
  catatPublik,
};
