/**
 * Login Rate Limit Service (peta fitur 1.6)
 * Limits password guessing on POST /api/login with counters stored in the
 * login_attempts table, so every serverless instance shares the same limit.
 * Plan: docs/rencana/2026-12-14-rate-limit-login.md.
 *
 * Pure helpers (rules, message, keys, verdict) need no Prisma and no clock;
 * the HMAC secret is always passed in (the caller derives it from
 * process.env.JWT_SECRET). DB functions (catatPercobaan, catatSukses,
 * hapusUntukUsername, bersihkan) take deps { prisma, logger, random, secret }
 * and only use parameterised $queryRaw/$executeRaw (Prisma.sql); every time
 * is the DB's now(). They never throw: on any error they log without raw
 * data and let the login go on (fail-open, A10).
 *
 * Keys (one counter row each):
 * - 'ui': username + IP, 'ip': IP only, 'u': username only (A1).
 * - kunci = hex HMAC-SHA256(K, JSON.stringify([jenis, username?, ip?])) with
 *   K = sha256("login-rate-limit:" + secret). JSON arrays keep the parts
 *   apart, so ["a|b", "c"] and ["a", "b|c"] never collide.
 * - No raw username or IP is ever part of a key or of usernameHash (A14).
 * - An unknown IP gives no 'ip'/'ui' key, a missing username gives no
 *   'u'/'ui' key (A7); there is no shared "unknown" bucket.
 */

const crypto = require("node:crypto");
const { isIP } = require("node:net");
const { Prisma } = require("@prisma/client");

const MENIT = 60;

// A1: batas = failures allowed in one fixed window; the next one locks.
const ATURAN = Object.freeze({
  ui: Object.freeze({ batas: 5, jendelaDetik: 15 * MENIT, kunciDetik: 15 * MENIT }),
  ip: Object.freeze({ batas: 20, jendelaDetik: 15 * MENIT, kunciDetik: 15 * MENIT }),
  u: Object.freeze({ batas: 30, jendelaDetik: 60 * MENIT, kunciDetik: 30 * MENIT }),
});

const JENIS = Object.freeze(Object.keys(ATURAN));

// A8: one message for every cause and every username.
const MSG = Object.freeze({
  TOO_MANY_ATTEMPTS: "Too many login attempts. Please try again later.",
});

const MAKS_USERNAME = 256; // code points kept before hashing
const MAKS_IP = 100; // longer header entries are not IPs

/**
 * trim + lowercase, cut to 256 code points. Anything that is not a non-empty
 * string (undefined, numbers, arrays, objects) gives null: no 'u'/'ui' key.
 */
function normalisasiUsername(username) {
  if (typeof username !== "string") return null;
  const norm = username.trim().toLowerCase();
  if (norm === "") return null;
  return Array.from(norm).slice(0, MAKS_USERNAME).join("");
}

/** Expands a valid IPv6 string (no zone) into 8 numbers. */
function ipv6KeGrup(ip) {
  let teks = ip;
  let ekor = [];
  // Embedded IPv4 in the last 32 bits, e.g. ::ffff:192.0.2.1
  const titikDua = teks.lastIndexOf(":");
  const sisa = teks.slice(titikDua + 1);
  if (sisa.includes(".")) {
    const oktet = sisa.split(".").map(Number);
    ekor = [(oktet[0] << 8) | oktet[1], (oktet[2] << 8) | oktet[3]];
    teks = teks.slice(0, titikDua + 1) + "0"; // placeholder group, dropped below
  }
  const bagian = teks.split("::");
  const kiri = bagian[0] === "" ? [] : bagian[0].split(":");
  const kanan = bagian.length > 1 && bagian[1] !== "" ? bagian[1].split(":") : [];
  if (ekor.length) kanan.length ? kanan.pop() : kiri.pop();
  const jumlahIsi = 8 - ekor.length - kiri.length - kanan.length;
  const nol = bagian.length > 1 ? new Array(jumlahIsi).fill("0") : [];
  return [...kiri, ...nol, ...kanan]
    .map((g) => parseInt(g, 16))
    .concat(ekor);
}

/**
 * IPv4 as is; IPv4-mapped IPv6 (::ffff:a.b.c.d, also written out in full or
 * in hex) as the IPv4; other IPv6 as its /64 prefix in canonical form
 * ("2001:db8:0:1::/64"); anything else null.
 */
function normalisasiIp(ip) {
  if (typeof ip !== "string") return null;
  let teks = ip.trim();
  if (teks === "" || teks.length > MAKS_IP) return null;
  if (teks.startsWith("[") && teks.endsWith("]")) teks = teks.slice(1, -1);

  const versi = isIP(teks);
  if (versi === 4) return teks;
  if (versi !== 6) return null;

  const persen = teks.indexOf("%"); // zone id, e.g. fe80::1%eth0
  if (persen !== -1) teks = teks.slice(0, persen);
  if (isIP(teks) !== 6) return null;

  const grup = ipv6KeGrup(teks.toLowerCase());
  if (grup.length !== 8 || grup.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) {
    return null;
  }
  const mapped = grup.slice(0, 5).every((g) => g === 0) && grup[5] === 0xffff;
  if (mapped) {
    return [grup[6] >> 8, grup[6] & 0xff, grup[7] >> 8, grup[7] & 0xff].join(".");
  }
  const prefiks = grup.slice(0, 4);
  // Canonical /64: trailing zero groups fold into the "::" that ends the prefix.
  while (prefiks.length && prefiks[prefiks.length - 1] === 0) prefiks.pop();
  const isi = prefiks.map((g) => g.toString(16)).join(":");
  return isi === "" ? "::/64" : `${isi}::/64`;
}

function nilaiHeader(headers, nama) {
  if (!headers || typeof headers !== "object") return undefined;
  const nilai = headers[nama];
  if (Array.isArray(nilai)) return nilai.join(",");
  return typeof nilai === "string" ? nilai : undefined;
}

/** First comma-separated entry of a header that is a valid IP, else null. */
function ipPertamaYangValid(nilai) {
  if (typeof nilai !== "string") return null;
  for (const entri of nilai.split(",")) {
    const teks = entri.trim();
    if (normalisasiIp(teks) !== null) return teks;
  }
  return null;
}

/**
 * Client IP per A11 (no global "trust proxy"). Returns the raw IP string as
 * found (still to be normalised by kunciUntukPercobaan) or null.
 * - Vercel (env.VERCEL === "1"): x-vercel-forwarded-for, then x-real-ip,
 *   then x-forwarded-for.
 * - Render (env.RENDER set): x-forwarded-for.
 * - Otherwise (local, tests): req.socket.remoteAddress.
 * Header values that are not IPs are ignored. Behind a proxy the socket
 * address is the proxy, so it is never used there (null instead).
 */
function clientIp(req, env = process.env) {
  const headers = req && req.headers;
  const lingkungan = env || {};

  let urutanHeader = null;
  if (lingkungan.VERCEL === "1") {
    urutanHeader = ["x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for"];
  } else if (lingkungan.RENDER) {
    urutanHeader = ["x-forwarded-for"];
  }

  if (urutanHeader) {
    for (const nama of urutanHeader) {
      const ip = ipPertamaYangValid(nilaiHeader(headers, nama));
      if (ip !== null) return ip;
    }
    return null;
  }

  const alamat = req && req.socket ? req.socket.remoteAddress : undefined;
  return normalisasiIp(alamat) !== null ? alamat.trim() : null;
}

function kunciHmac(secret) {
  if (typeof secret !== "string" || secret === "") {
    throw new Error("login rate limit: secret is required");
  }
  return crypto.createHash("sha256").update("login-rate-limit:" + secret).digest();
}

/**
 * hex HMAC-SHA256 (64 chars) for one key. usernameNorm / ipNorm must already
 * be normalised; 'ui' needs both, 'u' the username, 'ip' the IP.
 */
function buatKunci(jenis, usernameNorm, ipNorm, secret) {
  let bagian;
  if (jenis === "ui") bagian = [jenis, usernameNorm, ipNorm];
  else if (jenis === "u") bagian = [jenis, usernameNorm];
  else if (jenis === "ip") bagian = [jenis, ipNorm];
  else throw new Error("login rate limit: unknown jenis");

  if (bagian.slice(1).some((b) => typeof b !== "string" || b === "")) {
    throw new Error("login rate limit: missing key part");
  }
  return crypto.createHmac("sha256", kunciHmac(secret)).update(JSON.stringify(bagian)).digest("hex");
}

/**
 * Keys for one login attempt, in the order ui, ip, u (only those that can be
 * formed). usernameHash is the 'u' key of the username (the same HMAC), set
 * on 'ui' and 'u' rows and null on 'ip' rows, so an admin password reset can
 * delete every row of one user (A12).
 */
function kunciUntukPercobaan(username, ip, secret) {
  const usernameNorm = normalisasiUsername(username);
  const ipNorm = normalisasiIp(ip);
  const usernameHash = usernameNorm !== null ? buatKunci("u", usernameNorm, null, secret) : null;

  const hasil = [];
  if (usernameNorm !== null && ipNorm !== null) {
    hasil.push({ kunci: buatKunci("ui", usernameNorm, ipNorm, secret), jenis: "ui", usernameHash, aturan: ATURAN.ui });
  }
  if (ipNorm !== null) {
    hasil.push({ kunci: buatKunci("ip", null, ipNorm, secret), jenis: "ip", usernameHash: null, aturan: ATURAN.ip });
  }
  if (usernameNorm !== null) {
    hasil.push({ kunci: usernameHash, jenis: "u", usernameHash, aturan: ATURAN.u });
  }
  return hasil;
}

/**
 * Verdict from the rows returned by the upsert (T2): each row has
 * `terkunci` (boolean) and `retryAfter` (seconds, computed in SQL; may come
 * back as a number, string or BigInt). Locked if any row is locked;
 * retryAfter is the largest one, rounded up, at least 1 (A4). Not locked
 * gives retryAfter 0.
 */
function putusan(rows) {
  if (!Array.isArray(rows)) return { terkunci: false, retryAfter: 0 };
  let terkunci = false;
  let retryAfter = 0;
  for (const row of rows) {
    if (!row || row.terkunci !== true) continue;
    terkunci = true;
    let detik;
    try {
      detik = Number(row.retryAfter);
    } catch {
      detik = NaN;
    }
    const bulat = Number.isFinite(detik) ? Math.max(1, Math.ceil(detik)) : 1;
    if (bulat > retryAfter) retryAfter = bulat;
  }
  return { terkunci, retryAfter: terkunci ? Math.max(1, retryAfter) : 0 };
}

// ---------------------------------------------------------------------------
// DB functions (T2)
// ---------------------------------------------------------------------------

const HEX64 = /^[0-9a-f]{64}$/;
const PELUANG_BERSIHKAN = 0.02; // A13

function getPrisma(deps) {
  return (deps && deps.prisma) || require("./database");
}

function getLogger(deps) {
  return (deps && deps.logger) || console;
}

/** Error summary for logs: code/name only, never the message (A14). */
function ringkasGalat(err) {
  if (err && typeof err.code === "string") return err.code;
  if (err && typeof err.name === "string") return err.name;
  return "unknown";
}

function bilanganBulatPositif(n) {
  return Number.isInteger(n) && n > 0;
}

/** Keys as built by kunciUntukPercobaan; anything else is a programming error. */
function validasiKunci(keys) {
  const dilihat = new Set();
  for (const k of keys) {
    const a = k && k.aturan;
    if (
      !k ||
      typeof k.kunci !== "string" ||
      !HEX64.test(k.kunci) ||
      !JENIS.includes(k.jenis) ||
      (k.usernameHash !== null && (typeof k.usernameHash !== "string" || !HEX64.test(k.usernameHash))) ||
      !a ||
      !bilanganBulatPositif(a.batas) ||
      !bilanganBulatPositif(a.jendelaDetik) ||
      !bilanganBulatPositif(a.kunciDetik) ||
      dilihat.has(k.kunci) ||
      dilihat.has(k.jenis)
    ) {
      throw new Error("login rate limit: invalid key");
    }
    dilihat.add(k.kunci);
    dilihat.add(k.jenis);
  }
}

/**
 * Keys for POST /api/login; [] (limiter off, old behaviour) when the secret
 * is missing or the keys cannot be built.
 */
function kunciUntukLogin(username, ip, secret) {
  if (typeof secret !== "string" || secret.trim() === "") return [];
  try {
    return kunciUntukPercobaan(username, ip, secret);
  } catch {
    return [];
  }
}

/**
 * The single upsert of A2/A3 for 1-3 keys. Exported for tests (SQL shape).
 *
 * Per-row limits travel in the VALUES CTE for new rows. ON CONFLICT DO UPDATE
 * can only see the target row and EXCLUDED (table columns), so there the
 * limits are picked by the row's jenis from parameters (the keys of one
 * attempt have distinct jenis, see validasiKunci).
 *
 * A3 per existing row (old values on the right-hand side):
 * - locked (terkunci_sampai > now()): nothing changes, not even diperbarui_pada;
 * - window over (jendela_mulai <= now() - jendela) or an expired lock
 *   (terkunci_sampai <= now()): jumlah 1, new window, no lock. Without the
 *   expired-lock case a key whose window outlives its lock (u: 60 > 30 min)
 *   would lock again on the first attempt after the lock ends;
 * - else jumlah + 1, and when that is > batas: terkunci_sampai = now() + durasi.
 * RETURNING: terkunci, retryAfter (seconds, >= 1, 0 when not locked) and
 * baruTerkunci (locked by this statement: a locked row that was updated now;
 * rows that were already locked keep their old diperbarui_pada).
 */
function sqlCatatPercobaan(keys) {
  validasiKunci(keys);
  const aturanPerJenis = {};
  for (const j of JENIS) aturanPerJenis[j] = ATURAN[j];
  for (const k of keys) aturanPerJenis[k.jenis] = k.aturan;

  const perJenis = (field) => Prisma.sql`(CASE la."jenis"
      WHEN 'ui' THEN ${aturanPerJenis.ui[field]}::int
      WHEN 'ip' THEN ${aturanPerJenis.ip[field]}::int
      WHEN 'u' THEN ${aturanPerJenis.u[field]}::int
    END)`;

  const baris = keys.map(
    (k) => Prisma.sql`(${k.kunci}::varchar(64), ${k.jenis}::varchar(8), ${k.usernameHash}::varchar(64), ${k.aturan.batas}::int, ${k.aturan.jendelaDetik}::int, ${k.aturan.kunciDetik}::int)`,
  );

  const terkunci = Prisma.sql`la."terkunci_sampai" > now()`;
  const jendelaHabis = Prisma.sql`(la."jendela_mulai" <= now() - make_interval(secs => ${perJenis("jendelaDetik")})
    OR la."terkunci_sampai" <= now())`;

  return Prisma.sql`/* login_rate_limit:catat */
WITH masuk ("kunci", "jenis", "username_hash", "batas", "jendela_detik", "kunci_detik") AS (
  VALUES ${Prisma.join(baris)}
)
INSERT INTO "login_attempts" AS la
  ("kunci", "jenis", "username_hash", "jumlah_gagal", "jendela_mulai", "terkunci_sampai", "diperbarui_pada")
SELECT m."kunci", m."jenis", m."username_hash", 1, now(),
  CASE WHEN 1 > m."batas" THEN now() + make_interval(secs => m."kunci_detik") ELSE NULL END,
  now()
FROM masuk m
ON CONFLICT ("kunci") DO UPDATE SET
  "jumlah_gagal" = CASE
    WHEN ${terkunci} THEN la."jumlah_gagal"
    WHEN ${jendelaHabis} THEN 1
    ELSE la."jumlah_gagal" + 1
  END,
  "jendela_mulai" = CASE
    WHEN ${terkunci} THEN la."jendela_mulai"
    WHEN ${jendelaHabis} THEN now()
    ELSE la."jendela_mulai"
  END,
  "terkunci_sampai" = CASE
    WHEN ${terkunci} THEN la."terkunci_sampai"
    WHEN ${jendelaHabis} THEN NULL
    WHEN la."jumlah_gagal" + 1 > ${perJenis("batas")}
      THEN now() + make_interval(secs => ${perJenis("kunciDetik")})
    ELSE NULL
  END,
  "diperbarui_pada" = CASE
    WHEN ${terkunci} THEN la."diperbarui_pada"
    ELSE now()
  END
RETURNING
  la."kunci" AS "kunci",
  la."jenis" AS "jenis",
  COALESCE(la."terkunci_sampai" > now(), false) AS "terkunci",
  CASE WHEN la."terkunci_sampai" > now()
    THEN GREATEST(CEIL(EXTRACT(EPOCH FROM (la."terkunci_sampai" - now()))), 1)::int
    ELSE 0
  END AS "retryAfter",
  (COALESCE(la."terkunci_sampai" > now(), false)
    AND la."diperbarui_pada" = now()::timestamp(3)) AS "baruTerkunci"`;
}

function hasilFailOpen() {
  return { terkunci: false, retryAfter: 0, failOpen: true };
}

/**
 * Records one login attempt for every key in one statement (A2, A3) and
 * returns the verdict { terkunci, retryAfter } (A4). keys [] -> no query.
 * Any error -> { terkunci: false, retryAfter: 0, failOpen: true } (A10).
 */
async function catatPercobaan(keys, deps = {}) {
  if (!Array.isArray(keys) || keys.length === 0) return { terkunci: false, retryAfter: 0 };
  const logger = getLogger(deps);
  let rows;
  try {
    const query = sqlCatatPercobaan(keys);
    rows = await getPrisma(deps).$queryRaw(query);
  } catch (err) {
    try {
      logger.error("login rate limit: fail-open", { galat: ringkasGalat(err) });
    } catch {
      // logging must not break the login
    }
    return hasilFailOpen();
  }
  const hasil = putusan(rows);
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || row.baruTerkunci !== true) continue;
      try {
        // A15: jenis + 8 chars of the HMAC only.
        logger.warn("login rate limit: lock", {
          jenis: JENIS.includes(row.jenis) ? row.jenis : "?",
          kunci: typeof row.kunci === "string" ? row.kunci.slice(0, 8) : "",
          retryAfter: putusan([row]).retryAfter,
        });
      } catch {
        // ignore
      }
    }
  }
  return hasil;
}

/**
 * Successful login (A6): the 'ui' row is deleted; 'ip' and 'u' only go down
 * by one (never below 0), they are not reset. Never throws; returns false on
 * error.
 */
async function catatSukses(keys, deps = {}) {
  if (!Array.isArray(keys) || keys.length === 0) return true;
  try {
    validasiKunci(keys);
    const prisma = getPrisma(deps);
    const ui = keys.filter((k) => k.jenis === "ui").map((k) => k.kunci);
    const lain = keys.filter((k) => k.jenis !== "ui").map((k) => k.kunci);
    if (ui.length) {
      await prisma.$executeRaw(Prisma.sql`/* login_rate_limit:sukses_hapus */
DELETE FROM "login_attempts" WHERE "jenis" = 'ui' AND "kunci" IN (${Prisma.join(ui)})`);
    }
    if (lain.length) {
      await prisma.$executeRaw(Prisma.sql`/* login_rate_limit:sukses_kurangi */
UPDATE "login_attempts"
SET "jumlah_gagal" = GREATEST("jumlah_gagal" - 1, 0), "diperbarui_pada" = now()
WHERE "jenis" IN ('ip', 'u') AND "kunci" IN (${Prisma.join(lain)})`);
    }
    return true;
  } catch (err) {
    try {
      getLogger(deps).error("login rate limit: success update failed", { galat: ringkasGalat(err) });
    } catch {
      // ignore
    }
    return false;
  }
}

/**
 * Deletes every row ('ui' and 'u') of one username, used after an admin
 * password reset (A12). Never throws; false when nothing could be done
 * (no secret, no username, DB error).
 */
async function hapusUntukUsername(username, deps = {}) {
  const secret = deps.secret !== undefined ? deps.secret : process.env.JWT_SECRET;
  const usernameNorm = normalisasiUsername(username);
  if (usernameNorm === null || typeof secret !== "string" || secret.trim() === "") return false;
  try {
    const hash = buatKunci("u", usernameNorm, null, secret);
    await getPrisma(deps).$executeRaw(Prisma.sql`/* login_rate_limit:hapus_username */
DELETE FROM "login_attempts" WHERE "username_hash" = ${hash}`);
    return true;
  } catch (err) {
    try {
      getLogger(deps).error("login rate limit: unlock failed", { galat: ringkasGalat(err) });
    } catch {
      // ignore
    }
    return false;
  }
}

/**
 * Occasional cleanup (A13): with chance 2% deletes rows not touched for 24
 * hours that are not locked. Never throws. Returns true when it ran.
 */
async function bersihkan(deps = {}) {
  const random = typeof deps.random === "function" ? deps.random : Math.random;
  let nilai;
  try {
    nilai = random();
  } catch {
    return false;
  }
  if (!(nilai < PELUANG_BERSIHKAN)) return false;
  try {
    await getPrisma(deps).$executeRaw(Prisma.sql`/* login_rate_limit:bersihkan */
DELETE FROM "login_attempts"
WHERE "diperbarui_pada" < now() - interval '24 hours'
  AND ("terkunci_sampai" IS NULL OR "terkunci_sampai" < now())`);
    return true;
  } catch (err) {
    try {
      getLogger(deps).error("login rate limit: cleanup failed", { galat: ringkasGalat(err) });
    } catch {
      // ignore
    }
    return false;
  }
}

module.exports = {
  PELUANG_BERSIHKAN,
  kunciUntukLogin,
  sqlCatatPercobaan,
  catatPercobaan,
  catatSukses,
  hapusUntukUsername,
  bersihkan,
  ATURAN,
  JENIS,
  MSG,
  MAKS_USERNAME,
  normalisasiUsername,
  normalisasiIp,
  clientIp,
  buatKunci,
  kunciUntukPercobaan,
  putusan,
};
