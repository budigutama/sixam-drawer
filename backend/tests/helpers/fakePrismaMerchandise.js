/**
 * Stateful fake Prisma for the merchandise order tests (no database).
 *
 * - Tables: merchandise, pesanan (pesananMerchandise), foto
 *   (fotoMerchandise, rencana 2026-12-21), players, users.
 * - $transaction(fn, opts) snapshots every table and restores it when fn
 *   throws, so "all or nothing" can be tested.
 * - $queryRaw (the FOR UPDATE lock) is recorded in `log`.
 * - Supports the where / select / orderBy shapes the services use:
 *   equality, { in }, { not }, { gt }, { lte }, AND / OR, nested
 *   `merchandise: { select }` and `player: { select }`.
 * All data put in here by the tests is dummy data.
 */

const toMs = (v) => (v instanceof Date ? v.getTime() : v);

function cocokNilai(nilai, syarat) {
  if (syarat !== null && typeof syarat === "object" && !(syarat instanceof Date) && !Array.isArray(syarat)) {
    if ("in" in syarat && !syarat.in.includes(nilai)) return false;
    if ("not" in syarat && nilai === syarat.not) return false;
    if ("gt" in syarat && !(toMs(nilai) > toMs(syarat.gt))) return false;
    if ("lte" in syarat && !(toMs(nilai) <= toMs(syarat.lte))) return false;
    return true;
  }
  return toMs(nilai) === toMs(syarat);
}

function cocok(row, where = {}) {
  return Object.entries(where || {}).every(([k, v]) => {
    if (k === "AND") return v.every((w) => cocok(row, w));
    if (k === "OR") return v.some((w) => cocok(row, w));
    return cocokNilai(row[k], v);
  });
}

function urutkan(rows, orderBy) {
  const daftar = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
  return [...rows].sort((a, b) => {
    for (const o of daftar) {
      const [k, arah] = Object.entries(o)[0];
      const x = toMs(a[k]);
      const y = toMs(b[k]);
      if (x < y) return arah === "desc" ? 1 : -1;
      if (x > y) return arah === "desc" ? -1 : 1;
    }
    return 0;
  });
}

function buatFakePrisma(vi) {
  const db = { merchandise: [], pesanan: [], foto: [], players: [], users: [], nextPesananId: 1, nextMerchandiseId: 1000 };
  const log = [];
  const txOptions = [];
  let inTx = false;

  function pilih(row, select, relasi) {
    if (!row) return null;
    if (!select) return structuredClone(row);
    const out = {};
    for (const [k, on] of Object.entries(select)) {
      if (!on) continue;
      if (on && typeof on === "object" && on.select) {
        const target = relasi[k] ? relasi[k](row) : undefined;
        out[k] = target ? pilih(target, on.select, {}) : null;
      } else {
        out[k] = structuredClone(row[k]);
      }
    }
    return out;
  }

  const relasiMerchandise = {
    foto: (m) => db.foto.find((f) => f.merchandiseId === m.id),
  };

  const relasiPesanan = {
    merchandise: (p) => db.merchandise.find((m) => m.id === p.merchandiseId),
    player: (p) => db.players.find((x) => x.id === p.playerId),
  };

  const model = (name, impl) =>
    new Proxy(
      {},
      {
        get(target, method) {
          if (typeof method !== "string") return undefined;
          if (!target[method]) {
            target[method] = vi.fn(async (args = {}) => {
              log.push({ op: `${name}.${method}`, args, inTx });
              if (impl[method]) return impl[method](args);
              if (method === "findMany" || method === "groupBy") return [];
              if (method === "count") return 0;
              if (method === "findUnique" || method === "findFirst") return null;
              return {};
            });
          }
          return target[method];
        },
      },
    );

  const models = {
    merchandise: model("merchandise", {
      findUnique: ({ where, select }) =>
        pilih(db.merchandise.find((r) => r.id === where.id), select, relasiMerchandise),
      findMany: ({ where, select }) =>
        db.merchandise.filter((r) => cocok(r, where)).map((r) => pilih(r, select, relasiMerchandise)),
      create: ({ data, select }) => {
        const now = new Date("2026-12-15T00:00:00Z");
        const row = {
          id: db.nextMerchandiseId++,
          jenis: "lainnya",
          createdAt: now,
          updatedAt: now,
          ...structuredClone(data),
        };
        db.merchandise.push(row);
        return pilih(row, select, relasiMerchandise);
      },
      update: ({ where, data, select }) => {
        const row = db.merchandise.find((r) => r.id === where.id);
        if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
        Object.assign(row, structuredClone(data));
        return pilih(row, select, relasiMerchandise);
      },
    }),
    fotoMerchandise: model("fotoMerchandise", {
      findUnique: ({ where, select }) =>
        pilih(db.foto.find((f) => f.merchandiseId === where.merchandiseId), select, {}),
      upsert: ({ where, create, update, select }) => {
        let row = db.foto.find((f) => f.merchandiseId === where.merchandiseId);
        if (row) Object.assign(row, update);
        else {
          if (!db.merchandise.some((m) => m.id === create.merchandiseId)) {
            throw Object.assign(new Error("fk"), { code: "P2003" });
          }
          row = { ...create };
          db.foto.push(row);
        }
        return pilih(row, select, {});
      },
      deleteMany: ({ where }) => {
        const sebelum = db.foto.length;
        db.foto = db.foto.filter((f) => !cocok(f, where));
        return { count: sebelum - db.foto.length };
      },
    }),
    pesananMerchandise: model("pesananMerchandise", {
      findUnique: ({ where, select }) =>
        pilih(db.pesanan.find((r) => r.id === where.id), select, relasiPesanan),
      findFirst: ({ where, select }) =>
        pilih(db.pesanan.find((r) => cocok(r, where)), select, relasiPesanan),
      findMany: ({ where, select, orderBy }) =>
        urutkan(db.pesanan.filter((r) => cocok(r, where)), orderBy).map((r) => pilih(r, select, relasiPesanan)),
      count: ({ where }) => db.pesanan.filter((r) => cocok(r, where)).length,
      groupBy: ({ where }) => {
        const per = new Map();
        for (const p of db.pesanan.filter((x) => cocok(x, where))) {
          per.set(p.merchandiseId, (per.get(p.merchandiseId) || 0) + 1);
        }
        return [...per].map(([merchandiseId, n]) => ({ merchandiseId, _count: { _all: n } }));
      },
      create: ({ data, select }) => {
        const now = new Date("2026-12-15T00:00:00Z");
        const row = {
          id: db.nextPesananId++,
          ukuran: null,
          keterangan: null,
          status: "dipesan",
          catatanAdmin: null,
          dibuatOleh: null,
          statusDiubahPada: null,
          statusDiubahOleh: null,
          createdAt: now,
          updatedAt: now,
          ...structuredClone(data),
        };
        db.pesanan.push(row);
        return pilih(row, select, relasiPesanan);
      },
      updateMany: ({ where, data }) => {
        const rows = db.pesanan.filter((r) => cocok(r, where));
        for (const r of rows) Object.assign(r, structuredClone(data), { updatedAt: new Date("2026-12-15T01:00:00Z") });
        return { count: rows.length };
      },
    }),
    player: model("player", {
      findUnique: ({ where, select }) => pilih(db.players.find((p) => p.id === where.id), select, {}),
    }),
    user: model("user", {
      findUnique: ({ where }) => {
        const u = db.users.find((x) => x.id === where.id);
        return u ? { ...u } : null;
      },
    }),
  };

  const prisma = new Proxy(
    {},
    {
      get(target, prop) {
        if (typeof prop !== "string" || prop === "then") return undefined;
        if (prop === "$transaction") {
          return async (fn, opts) => {
            txOptions.push(opts);
            log.push({ op: "tx-start" });
            const cadangan = structuredClone({ merchandise: db.merchandise, pesanan: db.pesanan, foto: db.foto });
            inTx = true;
            try {
              return await fn(prisma);
            } catch (err) {
              db.merchandise = cadangan.merchandise;
              db.pesanan = cadangan.pesanan;
              db.foto = cadangan.foto;
              log.push({ op: "rollback" });
              throw err;
            } finally {
              inTx = false;
              log.push({ op: "tx-end" });
            }
          };
        }
        if (prop === "$queryRaw") {
          return async (strings, ...values) => {
            log.push({ op: "lock", sql: strings.join("?"), values, inTx });
            return [];
          };
        }
        if (prop.startsWith("$")) return async () => undefined;
        if (!models[prop]) models[prop] = model(prop, {});
        return models[prop];
      },
    },
  );

  function reset() {
    db.merchandise = [];
    db.pesanan = [];
    db.foto = [];
    db.players = [];
    db.nextMerchandiseId = 1000;
    db.nextPesananId = 1;
    log.length = 0;
    txOptions.length = 0;
    for (const m of Object.values(models)) {
      for (const fn of Object.values(m)) if (fn && fn.mockClear) fn.mockClear();
    }
  }

  return { prisma, db, log, txOptions, models, reset };
}

/** Puts `fake` in require.cache for services/database.js. */
function pasangDiRequireCache(_require, fake) {
  const dbPath = require.resolve("../../services/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
}

module.exports = { buatFakePrisma, pasangDiRequireCache };
