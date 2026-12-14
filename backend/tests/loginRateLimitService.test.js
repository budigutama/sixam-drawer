import { describe, it, expect, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import svc from "../services/loginRateLimitService";

const {
  ATURAN,
  JENIS,
  MSG,
  normalisasiUsername,
  normalisasiIp,
  clientIp,
  buatKunci,
  kunciUntukPercobaan,
  putusan,
} = svc;

const SECRET = "test-secret-for-vitest-only";
const HEX64 = /^[0-9a-f]{64}$/;

describe("ATURAN dan MSG", () => {
  it("memakai ambang A1 dalam detik", () => {
    expect(ATURAN.ui).toEqual({ batas: 5, jendelaDetik: 900, kunciDetik: 900 });
    expect(ATURAN.ip).toEqual({ batas: 20, jendelaDetik: 900, kunciDetik: 900 });
    expect(ATURAN.u).toEqual({ batas: 30, jendelaDetik: 3600, kunciDetik: 1800 });
    expect(JENIS).toEqual(["ui", "ip", "u"]);
  });

  it("tidak bisa diubah", () => {
    expect(Object.isFrozen(ATURAN)).toBe(true);
    expect(Object.isFrozen(ATURAN.ui)).toBe(true);
    expect(Object.isFrozen(MSG)).toBe(true);
  });

  it("pesan 429 generik", () => {
    expect(MSG.TOO_MANY_ATTEMPTS).toBe("Too many login attempts. Please try again later.");
  });
});

describe("normalisasiUsername", () => {
  it("trim dan huruf kecil", () => {
    expect(normalisasiUsername("  Dummy_User ")).toBe("dummy_user");
    expect(normalisasiUsername("DUMMY_USER")).toBe(normalisasiUsername("dummy_user"));
  });

  it("bukan string atau kosong -> null", () => {
    for (const v of [undefined, null, "", "   ", 123, true, ["a"], { a: 1 }, Symbol("x")]) {
      expect(normalisasiUsername(v)).toBeNull();
    }
  });

  it("dipotong 256 karakter (code point)", () => {
    expect(normalisasiUsername("a".repeat(1000))).toBe("a".repeat(256));
    const emoji = "\u{1F600}".repeat(300);
    const hasil = normalisasiUsername(emoji);
    expect(Array.from(hasil)).toHaveLength(256);
    expect(hasil).toBe("\u{1F600}".repeat(256));
  });

  it("menerima unicode dan nama properti khusus apa adanya", () => {
    expect(normalisasiUsername("Ünïcode")).toBe("ünïcode");
    expect(normalisasiUsername("__proto__")).toBe("__proto__");
  });
});

describe("normalisasiIp", () => {
  it("IPv4 apa adanya", () => {
    expect(normalisasiIp("203.0.113.7")).toBe("203.0.113.7");
    expect(normalisasiIp(" 203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("IPv4-mapped IPv6 -> IPv4", () => {
    expect(normalisasiIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(normalisasiIp("::FFFF:203.0.113.7")).toBe("203.0.113.7");
    expect(normalisasiIp("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(normalisasiIp("::ffff:cb00:7107")).toBe("203.0.113.7");
  });

  it("IPv6 -> prefiks /64 kanonik", () => {
    expect(normalisasiIp("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(normalisasiIp("2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(normalisasiIp("2001:db8::1")).toBe("2001:db8::/64");
    expect(normalisasiIp("2001:db8:0:1::99")).toBe("2001:db8:0:1::/64");
    expect(normalisasiIp("::1")).toBe("::/64");
    expect(normalisasiIp("::")).toBe("::/64");
    expect(normalisasiIp("[2001:db8::1]")).toBe("2001:db8::/64");
    expect(normalisasiIp("fe80::1%eth0")).toBe("fe80::/64");
  });

  it("alamat lain dalam /64 yang sama menghasilkan nilai sama", () => {
    expect(normalisasiIp("2001:db8:a:b::1")).toBe(normalisasiIp("2001:db8:a:b:ffff:ffff:ffff:ffff"));
    expect(normalisasiIp("2001:db8:a:b::1")).not.toBe(normalisasiIp("2001:db8:a:c::1"));
  });

  it("sampah -> null", () => {
    for (const v of [
      undefined, null, "", "  ", "unknown", "localhost", "1.2.3", "256.1.1.1", "01.2.3.4",
      "1.2.3.4.5", "2001:db8:::1", "gggg::1", "1.2.3.4:80", "1.2.3.4, 5.6.7.8",
      "' OR 1=1 --", 1234, ["1.2.3.4"], {}, "1".repeat(500),
    ]) {
      expect(normalisasiIp(v)).toBeNull();
    }
  });
});

describe("clientIp (A11)", () => {
  const req = (headers = {}, remoteAddress = "198.51.100.9") => ({ headers, socket: { remoteAddress } });

  it("lokal/tes: memakai socket dan mengabaikan header", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.1" }), {})).toBe("198.51.100.9");
    expect(clientIp(req({}, "::ffff:198.51.100.9"), {})).toBe("::ffff:198.51.100.9");
  });

  it("lokal: socket tidak valid atau tidak ada -> null", () => {
    expect(clientIp({ headers: {}, socket: {} }, {})).toBeNull();
    expect(clientIp(req({}, null), {})).toBeNull();
    expect(clientIp({ headers: {} }, {})).toBeNull();
    expect(clientIp(undefined, {})).toBeNull();
    expect(clientIp(req({}, "garbage"), {})).toBeNull();
  });

  it("Vercel: x-vercel-forwarded-for lalu x-real-ip lalu x-forwarded-for", () => {
    const env = { VERCEL: "1" };
    const semua = {
      "x-vercel-forwarded-for": "203.0.113.1",
      "x-real-ip": "203.0.113.2",
      "x-forwarded-for": "203.0.113.3, 10.0.0.1",
    };
    expect(clientIp(req(semua), env)).toBe("203.0.113.1");
    expect(clientIp(req({ ...semua, "x-vercel-forwarded-for": undefined }), env)).toBe("203.0.113.2");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.3, 10.0.0.1" }), env)).toBe("203.0.113.3");
  });

  it("Vercel: header bukan IP diabaikan, lanjut ke header berikutnya", () => {
    const env = { VERCEL: "1" };
    expect(
      clientIp(req({ "x-vercel-forwarded-for": "evil", "x-real-ip": "203.0.113.2" }), env),
    ).toBe("203.0.113.2");
  });

  it("Vercel: tanpa header valid -> null, bukan IP socket proxy", () => {
    expect(clientIp(req({}), { VERCEL: "1" })).toBeNull();
    expect(clientIp(req({ "x-forwarded-for": "unknown" }), { VERCEL: "1" })).toBeNull();
  });

  it("VERCEL selain '1' diperlakukan lokal", () => {
    expect(clientIp(req({ "x-vercel-forwarded-for": "203.0.113.1" }), { VERCEL: "0" })).toBe("198.51.100.9");
  });

  it("Render: entri pertama x-forwarded-for yang valid", () => {
    const env = { RENDER: "true" };
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.3, 10.0.0.1" }), env)).toBe("203.0.113.3");
    expect(clientIp(req({ "x-forwarded-for": "garbage, 203.0.113.4" }), env)).toBe("203.0.113.4");
    expect(clientIp(req({ "x-forwarded-for": ["203.0.113.5", "10.0.0.1"] }), env)).toBe("203.0.113.5");
    expect(clientIp(req({ "x-vercel-forwarded-for": "203.0.113.1" }), env)).toBeNull();
  });

  it("env default process.env tidak melempar", () => {
    expect(() => clientIp(req({}))).not.toThrow();
  });
});

describe("buatKunci", () => {
  it("deterministik dan hex 64", () => {
    const a = buatKunci("ui", "dummy_user", "203.0.113.7", SECRET);
    expect(a).toMatch(HEX64);
    expect(buatKunci("ui", "dummy_user", "203.0.113.7", SECRET)).toBe(a);
    expect(buatKunci("ip", null, "203.0.113.7", SECRET)).toMatch(HEX64);
    expect(buatKunci("u", "dummy_user", null, SECRET)).toMatch(HEX64);
  });

  it("sesuai rumus HMAC(K, JSON) dengan K = sha256('login-rate-limit:' + secret)", () => {
    const K = crypto.createHash("sha256").update("login-rate-limit:" + SECRET).digest();
    const harap = crypto
      .createHmac("sha256", K)
      .update(JSON.stringify(["ui", "dummy_user", "203.0.113.7"]))
      .digest("hex");
    expect(buatKunci("ui", "dummy_user", "203.0.113.7", SECRET)).toBe(harap);
  });

  it("berbeda per jenis, username, IP, dan secret", () => {
    const set = new Set([
      buatKunci("ui", "dummy_user", "203.0.113.7", SECRET),
      buatKunci("ui", "dummy_user", "203.0.113.8", SECRET),
      buatKunci("ui", "dummy_user2", "203.0.113.7", SECRET),
      buatKunci("u", "dummy_user", null, SECRET),
      buatKunci("ip", null, "203.0.113.7", SECRET),
      buatKunci("ui", "dummy_user", "203.0.113.7", "secret-lain"),
    ]);
    expect(set.size).toBe(6);
  });

  it("tidak ada tabrakan pemisah", () => {
    expect(buatKunci("ui", "a|b", "1.1.1.1", SECRET)).not.toBe(buatKunci("ui", "a", "b|1.1.1.1", SECRET));
    expect(buatKunci("ui", "a,b", "1.1.1.1", SECRET)).not.toBe(buatKunci("ui", "a", "b,1.1.1.1", SECRET));
    expect(buatKunci("ui", 'a","b', "1.1.1.1", SECRET)).not.toBe(buatKunci("ui", "a", 'b","1.1.1.1', SECRET));
    // 'u' untuk username "ip" tidak sama dengan kunci lain yang mirip
    expect(buatKunci("u", "ip", null, SECRET)).not.toBe(buatKunci("ip", null, "ip", SECRET));
  });

  it("tidak memuat username atau IP mentah", () => {
    const k = buatKunci("ui", "dummyuser", "203.0.113.7", SECRET);
    expect(k).not.toContain("dummyuser");
    expect(k).not.toContain("203.0.113.7");
    expect(k).not.toContain(Buffer.from("dummyuser").toString("hex"));
  });

  it("menolak jenis tidak dikenal, bagian hilang, dan secret kosong", () => {
    expect(() => buatKunci("x", "a", "1.1.1.1", SECRET)).toThrow();
    expect(() => buatKunci("ui", "a", null, SECRET)).toThrow();
    expect(() => buatKunci("ui", null, "1.1.1.1", SECRET)).toThrow();
    expect(() => buatKunci("u", "", null, SECRET)).toThrow();
    expect(() => buatKunci("ip", null, undefined, SECRET)).toThrow();
    expect(() => buatKunci("u", "a", null, "")).toThrow();
    expect(() => buatKunci("u", "a", null, undefined)).toThrow();
  });
});

describe("kunciUntukPercobaan", () => {
  it("username + IP -> ui, ip, u dengan aturan dan usernameHash", () => {
    const daftar = kunciUntukPercobaan("Dummy_User", "203.0.113.7", SECRET);
    expect(daftar.map((k) => k.jenis)).toEqual(["ui", "ip", "u"]);
    const [ui, ip, u] = daftar;
    expect(ui.aturan).toBe(ATURAN.ui);
    expect(ip.aturan).toBe(ATURAN.ip);
    expect(u.aturan).toBe(ATURAN.u);
    for (const k of daftar) expect(k.kunci).toMatch(HEX64);
    expect(new Set(daftar.map((k) => k.kunci)).size).toBe(3);
    expect(ui.usernameHash).toMatch(HEX64);
    expect(u.usernameHash).toBe(ui.usernameHash);
    expect(ip.usernameHash).toBeNull();
    expect(ui.kunci).toBe(buatKunci("ui", "dummy_user", "203.0.113.7", SECRET));
    expect(ip.kunci).toBe(buatKunci("ip", null, "203.0.113.7", SECRET));
    expect(u.kunci).toBe(buatKunci("u", "dummy_user", null, SECRET));
  });

  it("huruf besar/kecil dan spasi masuk satu ember", () => {
    const a = kunciUntukPercobaan("  DUMMY_user ", "203.0.113.7", SECRET);
    const b = kunciUntukPercobaan("dummy_user", "203.0.113.7", SECRET);
    expect(a).toEqual(b);
  });

  it("IP dinormalisasi: ::ffff: sama dengan IPv4; satu /64 satu ember", () => {
    expect(kunciUntukPercobaan("x", "::ffff:203.0.113.7", SECRET)).toEqual(
      kunciUntukPercobaan("x", "203.0.113.7", SECRET),
    );
    expect(kunciUntukPercobaan("x", "2001:db8:1:2::1", SECRET)).toEqual(
      kunciUntukPercobaan("x", "2001:db8:1:2::abcd", SECRET),
    );
  });

  it("IP lain -> ui dan ip berbeda, u sama", () => {
    const a = kunciUntukPercobaan("dummy_user", "203.0.113.7", SECRET);
    const b = kunciUntukPercobaan("dummy_user", "203.0.113.8", SECRET);
    expect(a[0].kunci).not.toBe(b[0].kunci);
    expect(a[1].kunci).not.toBe(b[1].kunci);
    expect(a[2].kunci).toBe(b[2].kunci);
  });

  it("tanpa username string -> hanya ip (A7)", () => {
    for (const u of [undefined, null, "", "  ", 42, ["dummy_user"], { username: "x" }]) {
      const daftar = kunciUntukPercobaan(u, "203.0.113.7", SECRET);
      expect(daftar.map((k) => k.jenis)).toEqual(["ip"]);
      expect(daftar[0].usernameHash).toBeNull();
    }
  });

  it("IP tidak diketahui -> hanya u, tanpa ember 'unknown'", () => {
    for (const ip of [null, undefined, "", "unknown", "garbage"]) {
      const daftar = kunciUntukPercobaan("dummy_user", ip, SECRET);
      expect(daftar.map((k) => k.jenis)).toEqual(["u"]);
    }
  });

  it("tanpa username dan tanpa IP -> kosong", () => {
    expect(kunciUntukPercobaan(undefined, null, SECRET)).toEqual([]);
  });

  it("tidak ada username atau IP mentah di hasil", () => {
    const daftar = kunciUntukPercobaan("DummyRaw", "203.0.113.77", SECRET);
    const teks = JSON.stringify(daftar);
    expect(teks).not.toMatch(/dummyraw/i);
    expect(teks).not.toContain("203.0.113.77");
  });

  it("username raksasa tetap 64 karakter dan sama dengan versi terpotong", () => {
    const panjang = "a".repeat(100000);
    const daftar = kunciUntukPercobaan(panjang, "203.0.113.7", SECRET);
    for (const k of daftar) expect(k.kunci).toHaveLength(64);
    expect(daftar).toEqual(kunciUntukPercobaan("a".repeat(256), "203.0.113.7", SECRET));
  });

  it("username '__proto__' aman", () => {
    const daftar = kunciUntukPercobaan("__proto__", "203.0.113.7", SECRET);
    expect(daftar.map((k) => k.jenis)).toEqual(["ui", "ip", "u"]);
  });

  it("melempar bila secret kosong", () => {
    expect(() => kunciUntukPercobaan("dummy_user", "203.0.113.7", "")).toThrow();
  });
});

describe("putusan", () => {
  it("tidak ada baris terkunci -> tidak terkunci", () => {
    expect(putusan([])).toEqual({ terkunci: false, retryAfter: 0 });
    expect(putusan([{ terkunci: false, retryAfter: null }, { terkunci: false, retryAfter: 0 }])).toEqual({
      terkunci: false,
      retryAfter: 0,
    });
  });

  it("masukan bukan array atau baris rusak aman", () => {
    expect(putusan(undefined)).toEqual({ terkunci: false, retryAfter: 0 });
    expect(putusan(null)).toEqual({ terkunci: false, retryAfter: 0 });
    expect(putusan([null, undefined, 5])).toEqual({ terkunci: false, retryAfter: 0 });
    expect(putusan([{ terkunci: "true", retryAfter: 100 }])).toEqual({ terkunci: false, retryAfter: 0 });
  });

  it("retryAfter terbesar, dibulatkan ke atas", () => {
    expect(
      putusan([
        { terkunci: true, retryAfter: 120.2 },
        { terkunci: false, retryAfter: 9999 },
        { terkunci: true, retryAfter: 899.01 },
      ]),
    ).toEqual({ terkunci: true, retryAfter: 900 });
  });

  it("minimal 1 detik", () => {
    expect(putusan([{ terkunci: true, retryAfter: 0 }])).toEqual({ terkunci: true, retryAfter: 1 });
    expect(putusan([{ terkunci: true, retryAfter: 0.2 }])).toEqual({ terkunci: true, retryAfter: 1 });
    expect(putusan([{ terkunci: true, retryAfter: -5 }])).toEqual({ terkunci: true, retryAfter: 1 });
    expect(putusan([{ terkunci: true, retryAfter: null }])).toEqual({ terkunci: true, retryAfter: 1 });
    expect(putusan([{ terkunci: true, retryAfter: "abc" }])).toEqual({ terkunci: true, retryAfter: 1 });
    expect(putusan([{ terkunci: true }])).toEqual({ terkunci: true, retryAfter: 1 });
  });

  it("menerima string, BigInt, dan objek Decimal dari driver", () => {
    expect(putusan([{ terkunci: true, retryAfter: "600" }])).toEqual({ terkunci: true, retryAfter: 600 });
    expect(putusan([{ terkunci: true, retryAfter: 1800n }])).toEqual({ terkunci: true, retryAfter: 1800 });
    const decimalMirip = { toString: () => "42.5", valueOf: () => 42.5 };
    expect(putusan([{ terkunci: true, retryAfter: decimalMirip }])).toEqual({ terkunci: true, retryAfter: 43 });
    expect(putusan([{ terkunci: true, retryAfter: Symbol("x") }])).toEqual({ terkunci: true, retryAfter: 1 });
  });
});

// ---------------------------------------------------------------------------
// T2: DB functions with a mock Prisma (SQL shape, fail-open, no raw data)
// ---------------------------------------------------------------------------

const {
  PELUANG_BERSIHKAN,
  kunciUntukLogin,
  sqlCatatPercobaan,
  catatPercobaan,
  catatSukses,
  hapusUntukUsername,
  bersihkan,
} = svc;

const USER_MENTAH = "Member_Dummy";
const IP_MENTAH = "192.0.2.77";

function mockDeps({ rows = [], galat = null, random } = {}) {
  const prisma = {
    $queryRaw: vi.fn(async () => {
      if (galat) throw galat;
      return rows;
    }),
    $executeRaw: vi.fn(async () => {
      if (galat) throw galat;
      return 1;
    }),
    $queryRawUnsafe: vi.fn(),
    $executeRawUnsafe: vi.fn(),
  };
  const logger = { error: vi.fn(), warn: vi.fn() };
  return { prisma, logger, random, secret: SECRET };
}

/** Raw username / IP must appear neither in the SQL text nor in any value. */
function expectTanpaDataMentah(query) {
  const teks = query.sql + "\n" + JSON.stringify(query.values);
  for (const mentah of [USER_MENTAH, USER_MENTAH.toLowerCase(), IP_MENTAH]) {
    expect(teks).not.toContain(mentah);
  }
}

describe("kunciUntukLogin", () => {
  it("no secret -> [] (limiter off)", () => {
    expect(kunciUntukLogin(USER_MENTAH, IP_MENTAH, undefined)).toEqual([]);
    expect(kunciUntukLogin(USER_MENTAH, IP_MENTAH, "")).toEqual([]);
    expect(kunciUntukLogin(USER_MENTAH, IP_MENTAH, "   ")).toEqual([]);
  });

  it("with a secret = kunciUntukPercobaan", () => {
    expect(kunciUntukLogin(USER_MENTAH, IP_MENTAH, SECRET)).toEqual(kunciUntukPercobaan(USER_MENTAH, IP_MENTAH, SECRET));
  });
});

describe("sqlCatatPercobaan", () => {
  it.each([
    ["3 rows", USER_MENTAH, IP_MENTAH, ["ui", "ip", "u"]],
    ["2 rows (no username)", undefined, IP_MENTAH, ["ip"]],
    ["1 row (no IP)", USER_MENTAH, null, ["u"]],
  ])("%s: one parameterised upsert", (_n, u, ip, jenis) => {
    const keys = kunciUntukPercobaan(u, ip, SECRET);
    expect(keys.map((k) => k.jenis)).toEqual(jenis);
    const q = sqlCatatPercobaan(keys);
    expect(q.sql).toContain("/* login_rate_limit:catat */");
    expect(q.sql).toMatch(/INSERT INTO "login_attempts" AS la/);
    expect(q.sql).toMatch(/ON CONFLICT \("kunci"\) DO UPDATE SET/);
    expect(q.sql).toMatch(/RETURNING/);
    expect(q.sql).toMatch(/AS "terkunci"/);
    expect(q.sql).toMatch(/AS "retryAfter"/);
    expect(q.sql).toMatch(/GREATEST\(CEIL\(EXTRACT\(EPOCH FROM/);
    expect(q.sql).toMatch(/make_interval\(secs =>/);
    // An expired lock starts a new window in every reset CASE (review T5 #1).
    expect(q.sql.match(/OR la\."terkunci_sampai" <= now\(\)\)/g)).toHaveLength(3);
    expect(q.sql).not.toMatch(/\$queryRawUnsafe/);
    // 6 values per row, then 15 CASE parameters (5 CASEs x 3 jenis).
    expect(q.values).toHaveLength(keys.length * 6 + 15);
    keys.forEach((k, i) => {
      expect(q.values.slice(i * 6, i * 6 + 6)).toEqual([
        k.kunci,
        k.jenis,
        k.usernameHash,
        k.aturan.batas,
        k.aturan.jendelaDetik,
        k.aturan.kunciDetik,
      ]);
    });
    // Every value is a key/hash, a jenis, a number or null.
    for (const v of q.values) {
      expect(v === null || typeof v === "number" || /^[0-9a-f]{64}$/.test(v) || ["ui", "ip", "u"].includes(v)).toBe(true);
    }
    expectTanpaDataMentah(q);
  });

  it("the SQL text is the same for any username/IP (only parameters change)", () => {
    const a = sqlCatatPercobaan(kunciUntukPercobaan("dummy_a", "192.0.2.1", SECRET));
    const b = sqlCatatPercobaan(kunciUntukPercobaan("x'); DROP TABLE users; --", "198.51.100.9", SECRET));
    expect(b.sql).toBe(a.sql);
    expect(b.sql).not.toContain("DROP");
  });

  it("rejects keys that were not built by kunciUntukPercobaan", () => {
    const [k] = kunciUntukPercobaan("dummy", "192.0.2.1", SECRET);
    expect(() => sqlCatatPercobaan([{ ...k, kunci: "dummy" }])).toThrow();
    expect(() => sqlCatatPercobaan([{ ...k, jenis: "x" }])).toThrow();
    expect(() => sqlCatatPercobaan([k, k])).toThrow();
    expect(() => sqlCatatPercobaan([{ ...k, aturan: { batas: "5", jendelaDetik: 1, kunciDetik: 1 } }])).toThrow();
  });
});

describe("catatPercobaan", () => {
  it("keys [] -> no query, not locked", async () => {
    const deps = mockDeps();
    expect(await catatPercobaan([], deps)).toEqual({ terkunci: false, retryAfter: 0 });
    expect(deps.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("one $queryRaw call with the upsert; verdict from the rows", async () => {
    const keys = kunciUntukPercobaan(USER_MENTAH, IP_MENTAH, SECRET);
    const deps = mockDeps({
      rows: [
        { kunci: keys[0].kunci, jenis: "ui", terkunci: true, retryAfter: 120, baruTerkunci: false },
        { kunci: keys[1].kunci, jenis: "ip", terkunci: true, retryAfter: 899, baruTerkunci: true },
        { kunci: keys[2].kunci, jenis: "u", terkunci: false, retryAfter: 0, baruTerkunci: false },
      ],
    });
    expect(await catatPercobaan(keys, deps)).toEqual({ terkunci: true, retryAfter: 899 });
    expect(deps.prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(deps.prisma.$queryRawUnsafe).not.toHaveBeenCalled();
    expectTanpaDataMentah(deps.prisma.$queryRaw.mock.calls[0][0]);
    // A15: only the newly locked row, 8 chars of the key.
    expect(deps.logger.warn).toHaveBeenCalledTimes(1);
    expect(deps.logger.warn).toHaveBeenCalledWith("login rate limit: lock", {
      jenis: "ip",
      kunci: keys[1].kunci.slice(0, 8),
      retryAfter: 899,
    });
  });

  it("not locked rows -> { terkunci:false, retryAfter:0 }, no log", async () => {
    const keys = kunciUntukPercobaan(USER_MENTAH, IP_MENTAH, SECRET);
    const deps = mockDeps({ rows: keys.map((k) => ({ kunci: k.kunci, jenis: k.jenis, terkunci: false, retryAfter: 0, baruTerkunci: false })) });
    expect(await catatPercobaan(keys, deps)).toEqual({ terkunci: false, retryAfter: 0 });
    expect(deps.logger.warn).not.toHaveBeenCalled();
    expect(deps.logger.error).not.toHaveBeenCalled();
  });

  it.each([["P2021"], ["P1001"], ["P2024"], ["P2010"]])("error %s -> fail-open, logged by code only", async (code) => {
    const galat = Object.assign(new Error(`boom ${USER_MENTAH} ${IP_MENTAH}`), { code });
    const deps = mockDeps({ galat });
    const keys = kunciUntukPercobaan(USER_MENTAH, IP_MENTAH, SECRET);
    expect(await catatPercobaan(keys, deps)).toEqual({ terkunci: false, retryAfter: 0, failOpen: true });
    expect(deps.logger.error).toHaveBeenCalledWith("login rate limit: fail-open", { galat: code });
    expect(JSON.stringify(deps.logger.error.mock.calls)).not.toContain(IP_MENTAH);
  });

  it("an error without a code is logged by name; invalid keys fail open without a query", async () => {
    const deps = mockDeps();
    expect(await catatPercobaan([{ kunci: "x", jenis: "ui" }], deps)).toMatchObject({ failOpen: true });
    expect(deps.prisma.$queryRaw).not.toHaveBeenCalled();
    expect(deps.logger.error).toHaveBeenCalledWith("login rate limit: fail-open", { galat: "Error" });
  });
});

describe("catatSukses", () => {
  it("deletes the ui row and lowers ip/u with GREATEST(jumlah_gagal - 1, 0)", async () => {
    const keys = kunciUntukPercobaan(USER_MENTAH, IP_MENTAH, SECRET);
    const deps = mockDeps();
    expect(await catatSukses(keys, deps)).toBe(true);
    const [hapus, kurangi] = deps.prisma.$executeRaw.mock.calls.map((c) => c[0]);
    expect(hapus.sql).toMatch(/DELETE FROM "login_attempts" WHERE "jenis" = 'ui' AND "kunci" IN \(\?\)/);
    expect(hapus.values).toEqual([keys[0].kunci]);
    expect(kurangi.sql).toMatch(/SET "jumlah_gagal" = GREATEST\("jumlah_gagal" - 1, 0\)/);
    expect(kurangi.sql).not.toMatch(/"jumlah_gagal" = 0/);
    expect(kurangi.values).toEqual([keys[1].kunci, keys[2].kunci]);
    expectTanpaDataMentah(hapus);
    expectTanpaDataMentah(kurangi);
  });

  it("keys [] -> no query; error -> false + log", async () => {
    const deps = mockDeps();
    expect(await catatSukses([], deps)).toBe(true);
    expect(deps.prisma.$executeRaw).not.toHaveBeenCalled();

    const gagal = mockDeps({ galat: Object.assign(new Error("x"), { code: "P1001" }) });
    expect(await catatSukses(kunciUntukPercobaan(USER_MENTAH, IP_MENTAH, SECRET), gagal)).toBe(false);
    expect(gagal.logger.error).toHaveBeenCalledWith("login rate limit: success update failed", { galat: "P1001" });
  });
});

describe("hapusUntukUsername", () => {
  it("deletes by the HMAC of the normalised username", async () => {
    const deps = mockDeps();
    expect(await hapusUntukUsername(USER_MENTAH, deps)).toBe(true);
    const q = deps.prisma.$executeRaw.mock.calls[0][0];
    expect(q.sql).toMatch(/DELETE FROM "login_attempts" WHERE "username_hash" = \?/);
    expect(q.values).toEqual([buatKunci("u", "member_dummy", null, SECRET)]);
    expectTanpaDataMentah(q);
  });

  it("no secret or no username -> false without a query", async () => {
    const deps = mockDeps();
    expect(await hapusUntukUsername(USER_MENTAH, { ...deps, secret: "" })).toBe(false);
    expect(await hapusUntukUsername("   ", deps)).toBe(false);
    expect(deps.prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("error -> false + log, never throws", async () => {
    const deps = mockDeps({ galat: Object.assign(new Error("missing table"), { code: "P2021" }) });
    expect(await hapusUntukUsername(USER_MENTAH, deps)).toBe(false);
    expect(deps.logger.error).toHaveBeenCalledWith("login rate limit: unlock failed", { galat: "P2021" });
  });
});

describe("bersihkan", () => {
  it("runs only below a 2% draw", async () => {
    expect(PELUANG_BERSIHKAN).toBe(0.02);
    const deps = mockDeps({ random: () => 0.02 });
    expect(await bersihkan(deps)).toBe(false);
    expect(deps.prisma.$executeRaw).not.toHaveBeenCalled();

    const jalan = mockDeps({ random: () => 0.019 });
    expect(await bersihkan(jalan)).toBe(true);
    const q = jalan.prisma.$executeRaw.mock.calls[0][0];
    expect(q.sql).toMatch(/"diperbarui_pada" < now\(\) - interval '24 hours'/);
    expect(q.sql).toMatch(/\("terkunci_sampai" IS NULL OR "terkunci_sampai" < now\(\)\)/);
    expect(q.values).toEqual([]);
  });

  it("uses Math.random by default; error -> false + log", async () => {
    const spy = vi.spyOn(Math, "random").mockReturnValue(0.001);
    try {
      const deps = mockDeps({ galat: Object.assign(new Error("x"), { code: "P2024" }) });
      delete deps.random;
      expect(await bersihkan(deps)).toBe(false);
      expect(spy).toHaveBeenCalled();
      expect(deps.logger.error).toHaveBeenCalledWith("login rate limit: cleanup failed", { galat: "P2024" });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("source: no unsafe raw SQL", () => {
  it("loginRateLimitService.js uses neither $queryRawUnsafe/$executeRawUnsafe nor Prisma.raw", () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const src = fs.readFileSync(path.join(dir, "..", "services", "loginRateLimitService.js"), "utf8");
    expect(src).not.toMatch(/RawUnsafe/);
    expect(src).not.toMatch(/Prisma\.raw/);
  });
});
