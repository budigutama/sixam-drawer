/**
 * vercel-build
 * Dipanggil Vercel lewat script npm "vercel-build". Menjalankan
 * `prisma migrate deploy` HANYA untuk build Production (VERCEL_ENV=production),
 * memakai DIRECT_URL (koneksi direct Neon) bila ada, fallback DATABASE_URL.
 *
 * Aturan keamanan: URL/credential database tidak pernah dicetak ke log.
 * `prisma generate` sudah dijalankan oleh `postinstall`.
 */

const path = require("path");
const { spawnSync } = require("child_process");

function isFilled(value) {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Menentukan apakah host URL adalah pooler Neon ("-pooler" di hostname).
 * Mengembalikan null bila URL tidak bisa di-parse (tanpa melempar error).
 */
function detectPooler(url) {
  try {
    const { hostname } = new URL(url);
    if (!hostname) return null;
    return hostname.includes("-pooler");
  } catch {
    return null;
  }
}

/**
 * Fungsi murni: memutuskan apakah migrasi dijalankan dan dengan URL dari mana.
 * Tidak pernah memasukkan URL itu sendiri ke hasil.
 * @returns {{ run: boolean, reason: string, urlSource: "DIRECT_URL"|"DATABASE_URL"|null,
 *   isPooler: boolean|null, warnings: string[], error?: string }}
 */
function planMigration(env = {}) {
  const vercelEnv = isFilled(env.VERCEL_ENV) ? env.VERCEL_ENV : null;
  const warnings = [];

  if (vercelEnv !== "production") {
    return {
      run: false,
      reason: `VERCEL_ENV=${vercelEnv ?? "tidak ada"}`,
      urlSource: null,
      isPooler: null,
      warnings,
    };
  }

  let urlSource = null;
  if (isFilled(env.DIRECT_URL)) {
    urlSource = "DIRECT_URL";
  } else if (isFilled(env.DATABASE_URL)) {
    urlSource = "DATABASE_URL";
    warnings.push("DIRECT_URL tidak diset; memakai DATABASE_URL untuk migrasi.");
  }

  if (!urlSource) {
    return {
      run: false,
      reason: "VERCEL_ENV=production",
      urlSource: null,
      isPooler: null,
      warnings,
      error: "DIRECT_URL dan DATABASE_URL tidak diset; migrasi production tidak bisa dijalankan.",
    };
  }

  const isPooler = detectPooler(env[urlSource]);
  if (isPooler === null) {
    warnings.push(`${urlSource} tidak bisa di-parse sebagai URL; jenis host tidak diketahui.`);
  } else if (isPooler) {
    warnings.push(`${urlSource} memakai host pooler; migrasi sebaiknya lewat koneksi direct.`);
  }

  return { run: true, reason: "VERCEL_ENV=production", urlSource, isPooler, warnings };
}

function poolerLabel(isPooler) {
  if (isPooler === true) return "ya";
  if (isPooler === false) return "tidak";
  return "tidak diketahui";
}

/** Default: jalankan `prisma migrate deploy` dari node_modules/.bin. */
function defaultRunPrisma({ args, env }) {
  const isWindows = process.platform === "win32";
  const bin = path.join(__dirname, "..", "node_modules", ".bin", isWindows ? "prisma.cmd" : "prisma");
  // Di Windows .cmd butuh shell; path dikutip karena bisa berisi spasi.
  const command = isWindows ? `"${bin}"` : bin;
  const result = spawnSync(command, args, { stdio: "inherit", env, shell: isWindows });
  if (result.error) return 1;
  return typeof result.status === "number" ? result.status : 1;
}

/**
 * @param {{ env?: object, runPrisma?: Function, log?: Function }} opts
 * @returns {number} exit code
 */
function main({ env = process.env, runPrisma = defaultRunPrisma, log = console.log } = {}) {
  const plan = planMigration(env);

  if (plan.error) {
    log(`vercel-build: ERROR ${plan.error}`);
    return 1;
  }

  if (!plan.run) {
    log(`vercel-build: skip migrate (${plan.reason})`);
    return 0;
  }

  log(`vercel-build: migrate deploy (sumber: ${plan.urlSource}, pooler: ${poolerLabel(plan.isPooler)})`);
  for (const warning of plan.warnings) {
    log(`vercel-build: PERINGATAN ${warning}`);
  }

  const childEnv = { ...env, DATABASE_URL: env[plan.urlSource] };
  const code = runPrisma({ args: ["migrate", "deploy"], env: childEnv });
  const exitCode = typeof code === "number" ? code : 1;
  if (exitCode !== 0) {
    log(`vercel-build: migrate deploy gagal (exit ${exitCode})`);
  }
  return exitCode;
}

module.exports = { planMigration, main, detectPooler };

if (require.main === module) {
  process.exit(main());
}
