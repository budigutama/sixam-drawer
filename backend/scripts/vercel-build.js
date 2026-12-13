/**
 * vercel-build
 * Dipanggil Vercel lewat script npm "vercel-build". Menjalankan
 * `prisma migrate deploy` HANYA untuk build Production (VERCEL_ENV=production),
 * memakai DIRECT_URL (koneksi direct Neon) bila ada, fallback DATABASE_URL.
 *
 * Di production, `prisma generate` dijalankan lagi sebelum `migrate deploy`
 * (defensif bila postinstall tidak berjalan).
 *
 * Aturan keamanan: URL/credential database tidak pernah dicetak ke log.
 */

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

  // Di Vercel (VERCEL=1) VERCEL_ENV wajib ada; jangan diam-diam skip migrasi.
  if (vercelEnv === null && env.VERCEL === "1") {
    return {
      run: false,
      reason: "VERCEL=1, VERCEL_ENV=tidak ada",
      urlSource: null,
      isPooler: null,
      warnings,
      error:
        "VERCEL_ENV tidak tersedia saat build; aktifkan 'Automatically expose System Environment Variables' di pengaturan proyek Vercel.",
    };
  }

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

/**
 * Membuat runner prisma. `spawn` bisa diinjeksi untuk tes.
 * Menjalankan CLI prisma lewat node langsung (tanpa shell, tanpa .cmd).
 * Hanya error.code / signal yang dicatat, tidak pernah objek error utuh.
 */
function createRunPrisma({ spawn = spawnSync, log = console.log, prismaCli } = {}) {
  return function runPrisma({ args, env }) {
    let cli = prismaCli;
    if (!cli) {
      try {
        cli = require.resolve("prisma/build/index.js");
      } catch (err) {
        log(`vercel-build: CLI prisma tidak ditemukan (${err.code || "UNKNOWN"})`);
        return 1;
      }
    }
    const result = spawn(process.execPath, [cli, ...args], { stdio: "inherit", env });
    if (result.error) {
      log(`vercel-build: gagal menjalankan prisma (${result.error.code || "UNKNOWN"})`);
      return 1;
    }
    if (typeof result.status !== "number") {
      log(`vercel-build: prisma dihentikan oleh signal ${result.signal || "tidak diketahui"}`);
      return 1;
    }
    return result.status;
  };
}

const defaultRunPrisma = createRunPrisma();

/**
 * @param {{ env?: object, runPrisma?: Function, log?: Function }} opts
 * @returns {number} exit code
 */
function main({ env = process.env, log = console.log, runPrisma = createRunPrisma({ log }) } = {}) {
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
  const steps = [
    { label: "prisma generate", args: ["generate"] },
    { label: "migrate deploy", args: ["migrate", "deploy"] },
  ];
  for (const step of steps) {
    const code = runPrisma({ args: step.args, env: childEnv });
    const exitCode = typeof code === "number" ? code : 1;
    if (exitCode !== 0) {
      log(`vercel-build: ${step.label} gagal (exit ${exitCode})`);
      return exitCode;
    }
  }
  return 0;
}

module.exports = { planMigration, main, detectPooler, createRunPrisma, defaultRunPrisma };

if (require.main === module) {
  process.exit(main());
}
