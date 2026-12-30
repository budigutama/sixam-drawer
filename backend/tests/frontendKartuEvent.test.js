/**
 * Aksi kartu event di daftar event /events (rencana docs/rencana/2026-12-28-kartu-event-aksi.md, T5, dan
 * docs/rencana/2026-12-29-kartu-event-tutup-keuangan.md, T5; perbaikan M2, M3, M5 dari
 * docs/rencana/2026-12-30-perbaikan-event-selesai.md).
 *
 * - Bagian 1: modul murni frontend/src/aksiEvent.js (bolehTandaiSelesai, teksKonfirmasiSelesai, alasanTutupKartu,
 *   kartuHanyaLihat, bolehAksiKeuangan, pilihanUbahStatus, LABEL_STATUS_EVENT).
 * - Bagian 2: pemeriksaan statis EventManagementPage.jsx: tiga cabang aksi kartu (kelola + Selesai, kelola, peran
 *   lain), Keuangan (kelolaKeuangan, bukan Draft), Ubah status (ubahStatusEventTerkunci), tombol ikon aksesibel,
 *   Tandai selesai dengan confirm(), pesan status, panel pendaftaran tutup tanpa /quota, AttendancePanel.
 * - Bagian 2b: EventDetailPage.jsx untuk event Selesai.
 * - Bagian 2c: EventKeuanganPage.jsx, tujuanKembali (dijalankan) dan tautan kembali.
 * - Bagian 3: ikon di ikonAksi.jsx dan CSS kartu/dialog tanpa warna hex.
 * - Bagian 4: build tersalin ke backend/public.
 * Data dummy saja.
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";
import {
  LABEL_STATUS_EVENT,
  alasanTutupKartu,
  bolehAksiKeuangan,
  bolehTandaiSelesai,
  kartuHanyaLihat,
  pilihanUbahStatus,
  statusAwalUbahStatus,
  statusUntukDisimpan,
  teksKonfirmasiSelesai,
} from "../../frontend/src/aksiEvent.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(DIR, "..", "..", "frontend", "src");
const PUBLIC = path.join(DIR, "..", "public");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

/** Ambil isi dari indeks `buka` (karakter pembuka) sampai pasangan penutupnya, sadar string/template. */
function ambilBlok(src, buka, pembuka = "{", penutup = "}") {
  let depth = 0;
  let kutip = null;
  for (let i = buka; i < src.length; i++) {
    const c = src[i];
    if (kutip) {
      if (c === "\\") { i++; continue; }
      if (c === kutip) kutip = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { kutip = c; continue; }
    if (c === pembuka) depth++;
    else if (c === penutup) {
      depth--;
      if (depth === 0) return src.slice(buka, i + 1);
    }
  }
  throw new Error("blok tidak tertutup");
}

/** Semua tag pembuka <button ...> (lengkap dengan atribut), sadar kurung kurawal JSX. */
function tagTombol(src) {
  const hasil = [];
  const re = /<button\b/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 0;
    let kutip = null;
    for (let i = m.index; i < src.length; i++) {
      const c = src[i];
      if (kutip) {
        if (c === "\\") { i++; continue; }
        if (c === kutip) kutip = null;
        continue;
      }
      if (depth === 0 && c === '"') { kutip = c; continue; }
      if (depth > 0 && (c === '"' || c === "'" || c === "`")) { kutip = c; continue; }
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) {
        hasil.push({ tag: src.slice(m.index, i + 1), indeks: m.index });
        break;
      }
    }
  }
  return hasil;
}

// ===========================================================================
// Bagian 1: modul murni aksiEvent.js
// ===========================================================================
const NOW = new Date("2026-12-28T10:00:00.000Z");
const ev = (over = {}) => ({ id: 1, judul: "Event Uji 1", status: "closed", tglEvent: "2026-12-27T07:00:00.000Z", ...over });

describe("aksiEvent: bolehTandaiSelesai", () => {
  it("closed + tanggal sudah lewat -> true", () => {
    expect(bolehTandaiSelesai(ev(), NOW)).toBe(true);
  });

  it("closed + tanggal di depan -> false", () => {
    expect(bolehTandaiSelesai(ev({ tglEvent: "2026-12-29T07:00:00.000Z" }), NOW)).toBe(false);
  });

  it("batas: tglEvent tepat sama dengan now -> true; 1 ms setelah now -> false", () => {
    expect(bolehTandaiSelesai(ev({ tglEvent: NOW.toISOString() }), NOW)).toBe(true);
    expect(bolehTandaiSelesai(ev({ tglEvent: new Date(NOW.getTime() + 1).toISOString() }), NOW)).toBe(false);
  });

  it.each(["open", "draft", "completed", undefined, "CLOSED"])("status %s -> false walau tanggal lewat", (status) => {
    expect(bolehTandaiSelesai(ev({ status }), NOW)).toBe(false);
  });

  it("tanggal tidak valid atau kosong -> false", () => {
    for (const tglEvent of ["bukan-tanggal", "", null, undefined]) {
      expect(bolehTandaiSelesai(ev({ tglEvent }), NOW)).toBe(false);
    }
  });

  it("event null/undefined -> false", () => {
    expect(bolehTandaiSelesai(null, NOW)).toBe(false);
    expect(bolehTandaiSelesai(undefined, NOW)).toBe(false);
  });

  it("now boleh Date, angka, atau ISO; now tidak valid -> false", () => {
    expect(bolehTandaiSelesai(ev(), NOW.getTime())).toBe(true);
    expect(bolehTandaiSelesai(ev(), NOW.toISOString())).toBe(true);
    expect(bolehTandaiSelesai(ev(), "bukan-tanggal")).toBe(false);
  });

  it("tglEvent berupa Date juga diterima", () => {
    expect(bolehTandaiSelesai(ev({ tglEvent: new Date("2026-12-01T00:00:00Z") }), NOW)).toBe(true);
  });

  it("default now = saat ini (event lampau true, event jauh di depan false)", () => {
    expect(bolehTandaiSelesai(ev({ tglEvent: "2000-01-01T00:00:00Z" }))).toBe(true);
    expect(bolehTandaiSelesai(ev({ tglEvent: "2999-01-01T00:00:00Z" }))).toBe(false);
  });
});

describe("aksiEvent: teksKonfirmasiSelesai", () => {
  it("kehadiran sudah dikonfirmasi: hanya kalimat dasar dengan judul", () => {
    const t = teksKonfirmasiSelesai(ev({ kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z" }));
    expect(t).toBe('Tandai "Event Uji 1" selesai? Status menjadi Selesai.');
    expect(t).not.toMatch(/Perhatian/);
  });

  it("kehadiran belum dikonfirmasi: kalimat dasar + peringatan poin", () => {
    const t = teksKonfirmasiSelesai(ev({ kehadiranDikonfirmasiPada: null }));
    expect(t.startsWith('Tandai "Event Uji 1" selesai? Status menjadi Selesai.')).toBe(true);
    expect(t).toMatch(/Perhatian: kehadiran belum dikonfirmasi/);
    expect(t).toMatch(/poin peserta belum diberikan/);
    // Kalimat baru (rencana 2026-12-29): kartu Selesai hanya-lihat, koreksi lewat Admin.
    expect(t).toMatch(/Setelah Selesai, kartu event hanya untuk melihat/);
    expect(t).toMatch(/koreksi harus lewat Admin, yang bisa mengembalikan status ke Ditutup\.$/);
    expect(t).not.toMatch(/tetap bisa dikonfirmasi/);
  });

  it("kehadiran sudah dikonfirmasi: tanpa kalimat hanya-lihat (poin sudah diberikan)", () => {
    const t = teksKonfirmasiSelesai(ev({ kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z" }));
    expect(t).not.toMatch(/kembalikan status|tetap bisa dikonfirmasi/);
  });

  it("event tanpa judul/null tidak melempar error", () => {
    expect(() => teksKonfirmasiSelesai(null)).not.toThrow();
    expect(teksKonfirmasiSelesai({ kehadiranDikonfirmasiPada: "x" })).toBe('Tandai "" selesai? Status menjadi Selesai.');
  });
});

describe("aksiEvent: alasanTutupKartu", () => {
  it("open -> string kosong", () => {
    expect(alasanTutupKartu(ev({ status: "open" }))).toBe("");
  });

  it("completed -> Event selesai", () => {
    expect(alasanTutupKartu(ev({ status: "completed" }))).toBe("Event selesai");
  });

  it.each(["closed", "draft", "status-aneh"])("%s -> Pendaftaran event ini tidak dibuka.", (status) => {
    expect(alasanTutupKartu(ev({ status }))).toBe("Pendaftaran event ini tidak dibuka.");
  });

  it("event null -> string kosong", () => {
    expect(alasanTutupKartu(null)).toBe("");
  });
});

describe("aksiEvent: kartuHanyaLihat", () => {
  it("completed -> true", () => {
    expect(kartuHanyaLihat(ev({ status: "completed" }))).toBe(true);
  });

  it.each(["draft", "open", "closed", "COMPLETED", "selesai", "", undefined])("status %s -> false", (status) => {
    expect(kartuHanyaLihat(ev({ status }))).toBe(false);
  });

  it("event null/undefined/{} -> false", () => {
    expect(kartuHanyaLihat(null)).toBe(false);
    expect(kartuHanyaLihat(undefined)).toBe(false);
    expect(kartuHanyaLihat({})).toBe(false);
  });
});

describe("aksiEvent: bolehAksiKeuangan", () => {
  it("draft -> false", () => {
    expect(bolehAksiKeuangan(ev({ status: "draft" }))).toBe(false);
  });

  it.each(["open", "closed", "completed"])("%s -> true", (status) => {
    expect(bolehAksiKeuangan(ev({ status }))).toBe(true);
  });

  it("event null/undefined -> false (bukan melempar)", () => {
    expect(bolehAksiKeuangan(null)).toBe(false);
    expect(bolehAksiKeuangan(undefined)).toBe(false);
  });

  it("selalu boolean", () => {
    expect(typeof bolehAksiKeuangan(ev({ status: "open" }))).toBe("boolean");
    expect(typeof bolehAksiKeuangan(null)).toBe("boolean");
  });
});

describe("aksiEvent: LABEL_STATUS_EVENT", () => {
  it("label empat status, beku", () => {
    expect(LABEL_STATUS_EVENT).toEqual({ draft: "Draft", open: "Dibuka", closed: "Ditutup", completed: "Selesai" });
    expect(Object.isFrozen(LABEL_STATUS_EVENT)).toBe(true);
  });

  it("sama dengan STATUS_OPTIONS di EventManagementPage.jsx", () => {
    const src = baca("EventManagementPage.jsx");
    const blok = src.slice(src.indexOf("const STATUS_OPTIONS = ["), src.indexOf("];", src.indexOf("const STATUS_OPTIONS = [")));
    const opsi = Object.fromEntries([...blok.matchAll(/\{ value: "(\w+)", label: "([^"]+)" \}/g)].map((m) => [m[1], m[2]]));
    expect(opsi).toEqual({ ...LABEL_STATUS_EVENT });
  });
});

describe("aksiEvent: pilihanUbahStatus", () => {
  const ringkas = (pilihan) => pilihan.map((p) => [p.value, p.disabled]);

  it("urutan draft, open, closed, completed dengan label; bentuk {value, label, disabled, alasan}", () => {
    const p = pilihanUbahStatus(ev({ status: "closed" }));
    expect(p.map((x) => x.value)).toEqual(["draft", "open", "closed", "completed"]);
    expect(p.map((x) => x.label)).toEqual(["Draft", "Dibuka", "Ditutup", "Selesai"]);
    for (const x of p) {
      expect(Object.keys(x).sort()).toEqual(["alasan", "disabled", "label", "value"]);
      expect(x.disabled).toBe(x.alasan !== "");
    }
  });

  it("closed tanpa konfirmasi dan tanpa tim: hanya status saat ini yang nonaktif", () => {
    const p = pilihanUbahStatus(ev({ status: "closed", kehadiranDikonfirmasiPada: null, _count: { assignments: 0 } }));
    expect(ringkas(p)).toEqual([["draft", false], ["open", false], ["closed", true], ["completed", false]]);
    expect(p[2].alasan).toBe("Status saat ini");
  });

  it("completed -> closed aktif (koreksi oleh admin)", () => {
    const p = pilihanUbahStatus(ev({ status: "completed" }));
    expect(p.find((x) => x.value === "closed").disabled).toBe(false);
    expect(p.find((x) => x.value === "completed")).toMatchObject({ disabled: true, alasan: "Status saat ini" });
  });

  it("kehadiran dikonfirmasi: draft dan open nonaktif dengan alasan; closed tetap aktif", () => {
    const p = pilihanUbahStatus(ev({ status: "completed", kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z" }));
    expect(ringkas(p)).toEqual([["draft", true], ["open", true], ["closed", false], ["completed", true]]);
    for (const x of p.slice(0, 2)) expect(x.alasan).toMatch(/Kehadiran sudah dikonfirmasi/);
  });

  it("tim tersimpan (_count.assignments > 0): draft dan open nonaktif dengan alasan", () => {
    const p = pilihanUbahStatus(ev({ status: "completed", _count: { assignments: 12 } }));
    expect(ringkas(p)).toEqual([["draft", true], ["open", true], ["closed", false], ["completed", true]]);
    for (const x of p.slice(0, 2)) expect(x.alasan).toMatch(/Tim sudah disimpan/);
  });

  it("batas: assignments 1 -> nonaktif; 0 atau tanpa _count -> aktif", () => {
    expect(pilihanUbahStatus(ev({ status: "closed", _count: { assignments: 1 } }))[1].disabled).toBe(true);
    expect(pilihanUbahStatus(ev({ status: "closed", _count: { assignments: 0 } }))[1].disabled).toBe(false);
    expect(pilihanUbahStatus(ev({ status: "closed", _count: {} }))[1].disabled).toBe(false);
    expect(pilihanUbahStatus(ev({ status: "closed" }))[1].disabled).toBe(false);
  });

  it("konfirmasi dan tim sekaligus: alasan konfirmasi didahulukan", () => {
    const p = pilihanUbahStatus(ev({ status: "closed", kehadiranDikonfirmasiPada: "x", _count: { assignments: 3 } }));
    expect(p[0].alasan).toMatch(/Kehadiran sudah dikonfirmasi/);
  });

  it("status saat ini draft/open: status itu sendiri beralasan 'Status saat ini' walau ada tim", () => {
    const p = pilihanUbahStatus(ev({ status: "open", _count: { assignments: 2 } }));
    expect(p[1]).toMatchObject({ value: "open", disabled: true, alasan: "Status saat ini" });
    expect(p[0].alasan).toMatch(/Tim sudah disimpan/);
  });

  it("event null tidak melempar; empat pilihan semuanya aktif", () => {
    expect(() => pilihanUbahStatus(null)).not.toThrow();
    expect(pilihanUbahStatus(null).every((x) => x.disabled === false)).toBe(true);
  });
});

describe("aksiEvent: statusAwalUbahStatus (rencana 2026-12-30, M3)", () => {
  it.each([
    ["tanpa tim dan tanpa konfirmasi", {}],
    ["non-football, belum dikonfirmasi", { jenis: "non_football", kehadiranDikonfirmasiPada: null, _count: { assignments: 0 } }],
    ["tim tersimpan", { _count: { assignments: 12 } }],
    ["kehadiran dikonfirmasi", { kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z" }],
    ["tim tersimpan dan dikonfirmasi", { kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z", _count: { assignments: 12 } }],
  ])("completed, %s -> closed, dan pilihan itu aktif", (_n, over) => {
    const e = ev({ status: "completed", ...over });
    expect(statusAwalUbahStatus(e)).toBe("closed");
    expect(pilihanUbahStatus(e).find((p) => p.value === "closed").disabled).toBe(false);
  });

  it.each([
    ["draft", {}, "open"],
    ["open", {}, "draft"],
    ["closed", {}, "draft"],
    ["draft", { _count: { assignments: 1 } }, "closed"],
    ["open", { _count: { assignments: 1 } }, "closed"],
    ["closed", { _count: { assignments: 1 } }, "completed"],
    ["closed", { kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z" }, "completed"],
  ])("%s dengan %j -> %s (aturan lama: pilihan aktif pertama)", (status, over, harap) => {
    const e = ev({ status, ...over });
    expect(statusAwalUbahStatus(e)).toBe(harap);
    expect(pilihanUbahStatus(e).find((p) => !p.disabled).value).toBe(harap);
  });

  it("event null/undefined tidak melempar -> pilihan pertama", () => {
    expect(statusAwalUbahStatus(null)).toBe("draft");
    expect(statusAwalUbahStatus(undefined)).toBe("draft");
  });

  it("bukaDialogUbahStatus memakai fungsi ini, tanpa menghitung pilihan awal sendiri", () => {
    const i = PAGE.indexOf("const bukaDialogUbahStatus = (event) =>");
    expect(i).toBeGreaterThan(0);
    const fn = ambilBlok(PAGE, PAGE.indexOf("{", i));
    expect(fn).toMatch(/setStatusPilihan\(statusAwalUbahStatus\(event\)\);/);
    expect(fn).not.toMatch(/pilihanUbahStatus/);
    expect((fn.match(/setStatusPilihan\(/g) || []).length).toBe(1);
  });
});

// ===========================================================================
// Bagian 2: EventManagementPage.jsx (statis)
// ===========================================================================
const PAGE = hapusKomentar(baca("EventManagementPage.jsx"));

/**
 * Wadah aksi kartu dan tiga cabangnya (rencana 2026-12-29-kartu-event-tutup-keuangan, K4):
 *   {bisaKelolaEvent && hanyaLihat ? ( A ) : bisaKelolaEvent ? ( B ) : ( C )}
 * A = kelola + event Selesai, B = kelola + event belum Selesai, C = peran lain.
 */
function potongTigaCabang(src, iAwal) {
  const kosong = { blok: "", hanyaLihat: "", kelola: "", lain: "" };
  if (iAwal < 0) return kosong;
  const blok = ambilBlok(src, iAwal);
  const iA = blok.indexOf("(");
  const hanyaLihat = ambilBlok(blok, iA, "(", ")");
  const sisa1 = blok.slice(iA + hanyaLihat.length);
  const m1 = sisa1.match(/^\s*:\s*bisaKelolaEvent\s*\?\s*\(/);
  if (!m1) return kosong;
  const iB = m1[0].length - 1;
  const kelola = ambilBlok(sisa1, iB, "(", ")");
  const sisa2 = sisa1.slice(iB + kelola.length);
  const m2 = sisa2.match(/^\s*:\s*\(/);
  if (!m2) return kosong;
  const iC = m2[0].length - 1;
  const lain = ambilBlok(sisa2, iC, "(", ")");
  // Setelah cabang C hanya penutup kurung kurawal ternary.
  if (!/^\s*\}$/.test(sisa2.slice(iC + lain.length))) return kosong;
  return { blok, hanyaLihat, kelola, lain };
}

const iWadah = PAGE.indexOf('<div className="event-actions aksi-kartu-event">');
const iTernary = PAGE.indexOf("{bisaKelolaEvent && hanyaLihat ? (", iWadah);
const { blok: BLOK_TERNARY, hanyaLihat: CABANG_SELESAI, kelola: CABANG_KELOLA, lain: CABANG_LAIN } =
  potongTigaCabang(PAGE, iTernary);

// Tombol yang didefinisikan sebagai variabel di dalam events.map lalu dipakai di cabang.
function ambilVariabel(nama) {
  const re = new RegExp(`const ${nama} = ([^(\\n]*?)\\(`);
  const m = PAGE.match(re);
  if (!m) return { guard: null, jsx: "" };
  const iBuka = m.index + m[0].length - 1;
  return { guard: m[1].trim(), jsx: ambilBlok(PAGE, iBuka, "(", ")") };
}
const VAR_DETAIL = ambilVariabel("tombolDetailIkon");
const VAR_KEUANGAN = ambilVariabel("tombolKeuanganIkon");
const VAR_UBAH_STATUS = ambilVariabel("tombolUbahStatus");
const VAR_KE_IKON = { tombolDetailIkon: "detail", tombolKeuanganIkon: "keuangan", tombolUbahStatus: "ubahStatus" };

/** Urutan ikon di satu cabang; variabel tombol diterjemahkan ke nama ikonnya. */
const urutanIkon = (cabang) =>
  [...cabang.matchAll(/\{(tombolDetailIkon|tombolKeuanganIkon|tombolUbahStatus)\}|<IkonAksi nama="(\w+)" \/>/g)].map(
    (m) => (m[1] ? VAR_KE_IKON[m[1]] : m[2])
  );

// Komponen MemberRegistration.
const iMR = PAGE.indexOf("function MemberRegistration(");
const MR = iMR >= 0 ? PAGE.slice(iMR, PAGE.indexOf("\nfunction ", iMR + 1)) : "";

// Aksi kelola yang tidak boleh ada di cabang Selesai maupun cabang peran lain.
const AKSI_KELOLA = /setEditingEvent|\/peserta|openTeamsPage|openMatchesPage|openDocsPage|setAttendanceEventId|handleTandaiSelesai|handleDeleteEvent|handleSetStatus|IkonAksi nama="(pensil|peserta|tim|pertandingan|dokumentasi|gembokBuka|kunci|kehadiran|selesai|sampah)"/;

describe("EventManagementPage: tiga cabang aksi kartu (K4)", () => {
  it("wadah aksi kartu dan ternary tiga cabang ada, cabang tidak kosong", () => {
    expect(iWadah).toBeGreaterThan(0);
    expect(iTernary).toBeGreaterThan(iWadah);
    expect(CABANG_SELESAI.length).toBeGreaterThan(0);
    expect(CABANG_KELOLA.length).toBeGreaterThan(0);
    expect(CABANG_LAIN.length).toBeGreaterThan(0);
  });

  it("hanyaLihat dihitung dari kartuHanyaLihat(event) di dalam events.map", () => {
    expect(PAGE).toMatch(/const hanyaLihat = kartuHanyaLihat\(event\);/);
    expect(PAGE.indexOf("const hanyaLihat = kartuHanyaLihat(event);")).toBeLessThan(iTernary);
  });

  it("variabel tombol Detail/Keuangan/Ubah status terdefinisi dengan ikonnya", () => {
    expect(VAR_DETAIL.guard).toBe("");
    expect(VAR_DETAIL.jsx).toMatch(/onClick=\{bukaDetail\}[\s\S]*<IkonAksi nama="detail" \/>/);
    expect(VAR_KEUANGAN.guard).toBe("tampilKeuangan &&");
    expect(VAR_KEUANGAN.jsx).toMatch(/onClick=\{bukaKeuangan\}[\s\S]*<IkonAksi nama="keuangan" \/>/);
    expect(VAR_UBAH_STATUS.guard).toBe("bisaUbahStatusTerkunci &&");
    expect(VAR_UBAH_STATUS.jsx).toMatch(/onClick=\{\(\) => bukaDialogUbahStatus\(event\)\}[\s\S]*<IkonAksi nama="ubahStatus" \/>/);
  });

  it("cabang kelola + Selesai: hanya Detail, Keuangan, Ubah status (urutan itu)", () => {
    expect(urutanIkon(CABANG_SELESAI)).toEqual(["detail", "keuangan", "ubahStatus"]);
    expect(tagTombol(CABANG_SELESAI)).toHaveLength(0);
    expect(CABANG_SELESAI.replace(/\s+/g, "")).toBe("(<>{tombolDetailIkon}{tombolKeuanganIkon}{tombolUbahStatus}</>)");
    expect(CABANG_SELESAI).not.toMatch(AKSI_KELOLA);
  });

  it("cabang kelola belum Selesai: urutan Detail, Keuangan, Edit, Peserta, Tim, Pertandingan, Dokumentasi, Buka, Tutup, Kehadiran, Selesai, Ubah status, Hapus", () => {
    expect(urutanIkon(CABANG_KELOLA)).toEqual([
      "detail", "keuangan", "pensil", "peserta", "tim", "pertandingan", "dokumentasi",
      "gembokBuka", "kunci", "kehadiran", "selesai", "ubahStatus", "sampah",
    ]);
  });

  it("cabang peran lain: Detail ikon + teks, lalu Keuangan ikon + teks bersyarat tampilKeuangan; tanpa aksi kelola", () => {
    expect(urutanIkon(CABANG_LAIN)).toEqual(["detail", "keuangan"]);
    const tombol = tagTombol(CABANG_LAIN);
    expect(tombol).toHaveLength(2);
    for (const { tag } of tombol) expect(tag).toMatch(/className="tombol-ikon-teks"/);
    expect(tombol[0].tag).toMatch(/onClick=\{bukaDetail\}/);
    expect(tombol[1].tag).toMatch(/onClick=\{bukaKeuangan\}/);
    expect(CABANG_LAIN).toMatch(/<IkonAksi nama="detail" \/>\s*<span>Detail<\/span>/);
    expect(CABANG_LAIN).toMatch(/\{tampilKeuangan && \(\s*<button[\s\S]*?<IkonAksi nama="keuangan" \/>\s*<span>Keuangan<\/span>\s*<\/button>\s*\)\}/);
    expect(CABANG_LAIN).not.toMatch(AKSI_KELOLA);
    expect(CABANG_LAIN).not.toMatch(/tombolUbahStatus|bukaDialogUbahStatus/);
  });

  it("tidak ada lagi bisaUbahPembayaran / UBAH_PEMBAYARAN maupun 'Lihat status & kuota'", () => {
    expect(PAGE).not.toMatch(/bisaUbahPembayaran|UBAH_PEMBAYARAN/);
    expect(PAGE).not.toMatch(/Lihat status (&|&amp;) kuota/);
    expect(PAGE).not.toMatch(/Status bayar"/);
  });

  it("bukaDetail dan bukaKeuangan membawa state kembaliKe", () => {
    expect(PAGE).toMatch(/const bukaDetail = \(\) =>\s*navigate\(`\/events\/\$\{event\.id\}`, \{\s*state: \{ kembaliKe: `\/events\$\{location\.search\}` \},/);
    expect(PAGE).toMatch(/const bukaKeuangan = \(\) =>\s*navigate\(`\/events\/\$\{event\.id\}\/keuangan`, \{\s*state: \{ kembaliKe: `\/events\$\{location\.search\}` \},/);
  });

  it.each([
    ["Kelola peserta", /navigate\(`\/events\/\$\{event\.id\}\/peserta`, \{\s*state: \{ kembaliKe: `\/events\$\{location\.search\}` \}/],
    ["Tim", /onClick=\{\(\) => openTeamsPage\(event\.id\)\}/],
    ["Pertandingan", /onClick=\{\(\) => openMatchesPage\(event\.id\)\}/],
    ["Dokumentasi", /onClick=\{\(\) => openDocsPage\(event\.id\)\}/],
    ["Tandai selesai", /onClick=\{\(\) => handleTandaiSelesai\(event\)\}/],
    ["Edit", /setEditingEvent\(event\); setView\("form"\)/],
    ["Kehadiran", /onClick=\{\(\) => setAttendanceEventId\(event\.id\)\}/],
    ["Hapus", /onClick=\{\(\) => handleDeleteEvent\(event\.id\)\}/],
    ["Buka pendaftaran", /onClick=\{\(\) => handleSetStatus\(event, "open"\)\}/],
    ["Tutup pendaftaran", /onClick=\{\(\) => handleSetStatus\(event, "closed"\)\}/],
  ])("aksi %s hanya di cabang kelola belum Selesai", (_n, re) => {
    expect(CABANG_KELOLA).toMatch(re);
    expect(CABANG_SELESAI).not.toMatch(re);
    expect(CABANG_LAIN).not.toMatch(re);
  });

  it("navigasi kelola dan Tandai selesai tidak dipanggil di luar cabang kelola", () => {
    const diLuar = PAGE.slice(0, iTernary) + PAGE.slice(iTernary + BLOK_TERNARY.length);
    expect(diLuar).not.toMatch(/\/events\/\$\{event\.id\}\/peserta/);
    expect(diLuar).not.toMatch(/openTeamsPage\(event\.id\)|openMatchesPage\(event\.id\)|openDocsPage\(event\.id\)/);
    expect(diLuar).not.toMatch(/handleTandaiSelesai\(event\)\}/);
    expect(diLuar).not.toMatch(/setAttendanceEventId\(event\.id\)/);
    expect(diLuar).not.toMatch(/handleDeleteEvent\(event\.id\)/);
  });

  it("Lihat tim dan Drawing tim digabung: satu tombol Tim, nonaktif bila belum ada peserta dan tim", () => {
    expect(PAGE).not.toMatch(/>\s*Drawing tim\s*</);
    expect(PAGE).not.toMatch(/>\s*Lihat tim\s*</);
    expect(PAGE).toMatch(/const timAktif = \(event\._count\?\.participants \|\| 0\) > 0 \|\| punyaTim\(event\);/);
    expect(CABANG_KELOLA).toMatch(/\{football && \(\s*<button[\s\S]*?disabled=\{!timAktif\}/);
  });

  it("Tandai selesai hanya tampil bila bolehTandaiSelesai(event)", () => {
    expect(CABANG_KELOLA).toMatch(/\{bolehTandaiSelesai\(event\) && \(\s*<button[\s\S]*?handleTandaiSelesai\(event\)[\s\S]*?<IkonAksi nama="selesai" \/>/);
  });

  it("Buka pendaftaran: hanya draft/closed, kehadiran belum dikonfirmasi, dan belum ada tim tersimpan", () => {
    expect(CABANG_KELOLA).toMatch(
      /\{\(event\.status === "draft" \|\| event\.status === "closed"\) && !kehadiranDikonfirmasi\(event\) &&\s*!\(\(event\._count\?\.assignments \|\| 0\) > 0\) && \(\s*<button[^]*?handleSetStatus\(event, "open"\)[^]*?<IkonAksi nama="gembokBuka" \/>/
    );
  });

  it("Tutup pendaftaran: hanya status open", () => {
    expect(CABANG_KELOLA).toMatch(
      /\{event\.status === "open" && \(\s*<button[^]*?handleSetStatus\(event, "closed"\)[^]*?<IkonAksi nama="kunci" \/>/
    );
  });

  it("Pertandingan: football, punya tim tersimpan, dan status di STATUS_JADWAL (closed/completed)", () => {
    expect(CABANG_KELOLA).toMatch(
      /\{football && punyaTim\(event\) && STATUS_JADWAL\.includes\(event\.status\) && \(\s*<button[^]*?openMatchesPage\(event\.id\)[^]*?<IkonAksi nama="pertandingan" \/>/
    );
    expect(PAGE).toMatch(/const STATUS_JADWAL = \["closed", "completed"\];/);
  });

  it("Kehadiran: hanya status di STATUS_KEHADIRAN (closed/completed)", () => {
    expect(CABANG_KELOLA).toMatch(
      /\{STATUS_KEHADIRAN\.includes\(event\.status\) && \(\s*<button[^]*?setAttendanceEventId\(event\.id\)[^]*?<IkonAksi nama="kehadiran" \/>/
    );
    expect(PAGE).toMatch(/const STATUS_KEHADIRAN = \["closed", "completed"\];/);
  });

  it("syarat tampil terikat ke tombolnya sendiri (setiap guard diikuti tepat satu tombol sebelum penutup)", () => {
    const guard = [
      [CABANG_KELOLA, '{event.status === "open" && (', 'handleSetStatus(event, "closed")'],
      [CABANG_KELOLA, "{STATUS_KEHADIRAN.includes(event.status) && (", "setAttendanceEventId(event.id)"],
      [CABANG_KELOLA, "{football && punyaTim(event) && STATUS_JADWAL.includes(event.status) && (", "openMatchesPage(event.id)"],
      [CABANG_KELOLA, "{bolehTandaiSelesai(event) && (", "handleTandaiSelesai(event)"],
      [CABANG_LAIN, "{tampilKeuangan && (", "bukaKeuangan"],
    ];
    for (const [cabang, awal, aksi] of guard) {
      const i = cabang.indexOf(awal);
      expect(i, awal).toBeGreaterThan(0);
      const blok = ambilBlok(cabang, i);
      expect(tagTombol(blok), awal).toHaveLength(1);
      expect(blok, awal).toContain(aksi);
    }
  });

  it("Hapus memakai ikon-bahaya dan Ubah status tepat sebelum Hapus", () => {
    const hapus = tagTombol(CABANG_KELOLA).find((t) => /handleDeleteEvent/.test(t.tag));
    expect(hapus.tag).toMatch(/className="tombol-ikon ikon-aksi ikon-bahaya"/);
    expect(CABANG_KELOLA).toMatch(/\{tombolUbahStatus\}\s*<button[^>]*?className="tombol-ikon ikon-aksi ikon-bahaya"\s*onClick=\{\(\) => handleDeleteEvent\(event\.id\)\}/);
  });

  it("Keuangan tepat setelah Detail di kedua cabang kelola", () => {
    expect(CABANG_SELESAI).toMatch(/\{tombolDetailIkon\}\s*\{tombolKeuanganIkon\}/);
    expect(CABANG_KELOLA).toMatch(/\{tombolDetailIkon\}\s*\{tombolKeuanganIkon\}/);
  });
});

describe("EventManagementPage: kapabilitas Keuangan dan Ubah status", () => {
  it("bisaKelolaKeuangan = useBisa(KAP.KELOLA_KEUANGAN), tampilKeuangan juga butuh bolehAksiKeuangan(event)", () => {
    expect(PAGE).toMatch(/const bisaKelolaKeuangan = useBisa\(KAP\.KELOLA_KEUANGAN\);/);
    expect(PAGE).toMatch(/const tampilKeuangan = bisaKelolaKeuangan && bolehAksiKeuangan\(event\);/);
    expect((PAGE.match(/KAP\.KELOLA_KEUANGAN/g) || []).length).toBe(1);
  });

  it("bukaKeuangan dan rute /keuangan hanya dipakai di tombol yang dijaga tampilKeuangan", () => {
    expect((PAGE.match(/\/keuangan`/g) || []).length).toBe(1);
    const pemakaian = [...PAGE.matchAll(/onClick=\{bukaKeuangan\}/g)].map((m) => m.index);
    expect(pemakaian).toHaveLength(2);
    // Satu di variabel tombolKeuanganIkon (dijaga tampilKeuangan), satu di cabang peran lain ({tampilKeuangan && (...)}).
    expect(VAR_KEUANGAN.jsx).toContain("onClick={bukaKeuangan}");
    const iLain = CABANG_LAIN.indexOf("{tampilKeuangan && (");
    expect(ambilBlok(CABANG_LAIN, iLain)).toContain("onClick={bukaKeuangan}");
    // Variabel Keuangan dipakai hanya di dua cabang kelola.
    expect((PAGE.match(/\{tombolKeuanganIkon\}/g) || []).length).toBe(2);
  });

  it("bisaUbahStatusTerkunci = useBisa(KAP.UBAH_STATUS_EVENT_TERKUNCI), satu-satunya pemakaian kapabilitas itu", () => {
    expect(PAGE).toMatch(/const bisaUbahStatusTerkunci = useBisa\(KAP\.UBAH_STATUS_EVENT_TERKUNCI\);/);
    expect((PAGE.match(/UBAH_STATUS_EVENT_TERKUNCI/g) || []).length).toBe(1);
  });

  it("tombol dan dialog Ubah status hanya di bawah bisaUbahStatusTerkunci", () => {
    expect(VAR_UBAH_STATUS.guard).toBe("bisaUbahStatusTerkunci &&");
    expect((PAGE.match(/bukaDialogUbahStatus\(event\)/g) || []).length).toBe(1);
    expect(VAR_UBAH_STATUS.jsx).toContain("bukaDialogUbahStatus(event)");
    expect((PAGE.match(/\{tombolUbahStatus\}/g) || []).length).toBe(2);
    expect(PAGE).toMatch(/const dialogUbahStatusTerbuka = bisaUbahStatusTerkunci && ubahStatusEventId === event\.id;/);
    // Dialog hanya dirender lewat dialogUbahStatusTerbuka; simpanUbahStatus hanya dipanggil dari dialog.
    const iDialog = PAGE.indexOf("{dialogUbahStatusTerbuka && (");
    expect(iDialog).toBeGreaterThan(iTernary);
    const DIALOG = ambilBlok(PAGE, iDialog);
    expect(DIALOG).toMatch(/className="dialog-ubah-status"/);
    expect((PAGE.match(/simpanUbahStatus\(event\)/g) || []).length).toBe(1);
    expect(DIALOG).toContain("simpanUbahStatus(event)");
    expect((PAGE.match(/className="dialog-ubah-status"/g) || []).length).toBe(1);
  });

  it("dialog Ubah status: label htmlFor terhubung ke select, opsi dari pilihanUbahStatus dengan disabled, Simpan/Batal type=button", () => {
    const DIALOG = ambilBlok(PAGE, PAGE.indexOf("{dialogUbahStatusTerbuka && ("));
    expect(PAGE).toMatch(/const idSelectStatus = `ubah-status-\$\{event\.id\}`;/);
    expect(DIALOG).toMatch(/<label htmlFor=\{idSelectStatus\}>Status baru<\/label>/);
    expect(DIALOG).toMatch(/<select\s+id=\{idSelectStatus\}/);
    expect(DIALOG).toMatch(/<option key=\{p\.value\} value=\{p\.value\} disabled=\{p\.disabled\}>/);
    expect(PAGE).toMatch(/const pilihanStatus = dialogUbahStatusTerbuka \? pilihanUbahStatus\(event\) : \[\];/);
    const tombol = tagTombol(DIALOG);
    expect(tombol).toHaveLength(2);
    for (const { tag } of tombol) expect(tag).toMatch(/type="button"/);
    expect(tombol[0].tag).toMatch(/disabled=\{loading \|\| memuatDaftar \|\| !statusTerpilih \|\| statusTerpilih\.disabled\}/);
    expect(DIALOG).toMatch(/>\s*Simpan\s*</);
    expect(DIALOG).toMatch(/>\s*Batal\s*</);
    // Alasan nonaktif dihubungkan ke select lewat aria-describedby.
    expect(DIALOG).toMatch(/aria-describedby=\{teksAlasanStatus \? idAlasanStatus : undefined\}/);
    expect(DIALOG).toMatch(/<p id=\{idAlasanStatus\} className="alasan-status">/);
  });

  it("simpanUbahStatus: tolak pilihan nonaktif, confirm() dulu, lalu handleSetStatus; dialog ditutup hanya bila berhasil", () => {
    const i = PAGE.indexOf("const simpanUbahStatus = async (event) =>");
    expect(i).toBeGreaterThan(0);
    const fn = ambilBlok(PAGE, PAGE.indexOf("{", i));
    expect(fn).toMatch(/pilihanUbahStatus\(event\)\.find\(\(p\) => p\.value === statusPilihan\)/);
    expect(fn).toMatch(/if \(!terpilih \|\| terpilih\.disabled\) return;/);
    expect(fn).toMatch(/if \(!confirm\(`Ubah status "\$\{event\.judul\}" dari \$\{dariLabel\} menjadi \$\{terpilih\.label\}\?`\)\) return;/);
    expect(fn).toMatch(
      /setGalatUbahStatus\(""\);\s*const galat = await handleSetStatus\(event, terpilih\.value\);\s*if \(galat\) setGalatUbahStatus\(galat\);\s*else tutupDialogUbahStatus\(\);/
    );
    expect(fn).not.toMatch(/const berhasil/);
    expect(fn.indexOf("confirm(")).toBeLessThan(fn.indexOf("handleSetStatus("));
    // Galat lama dibersihkan setelah confirm() dan sebelum simpan.
    expect(fn.indexOf("confirm(")).toBeLessThan(fn.indexOf('setGalatUbahStatus("")'));
    expect(fn.indexOf('setGalatUbahStatus("")')).toBeLessThan(fn.indexOf("handleSetStatus("));
  });

  it("state galatUbahStatus: dibersihkan saat dialog dibuka/ditutup (bukaDialogUbahStatus, tutupDialogUbahStatus)", () => {
    expect(PAGE).toMatch(/const \[galatUbahStatus, setGalatUbahStatus\] = useState\(""\);/);
    const iBuka = PAGE.indexOf("const bukaDialogUbahStatus = (event) =>");
    expect(iBuka).toBeGreaterThan(0);
    const buka = ambilBlok(PAGE, PAGE.indexOf("{", iBuka));
    // Dibersihkan di baris pertama, sebelum cabang toggle tutup maupun buka.
    expect(buka).toMatch(/^\{\s*setGalatUbahStatus\(""\);/);
    const iTutup = PAGE.indexOf("const tutupDialogUbahStatus = () =>");
    expect(iTutup).toBeGreaterThan(0);
    const tutup = ambilBlok(PAGE, PAGE.indexOf("{", iTutup));
    expect(tutup).toMatch(/setUbahStatusEventId\(null\);/);
    expect(tutup).toMatch(/setGalatUbahStatus\(""\);/);
    // Hanya tiga tempat pembersihan + satu tempat pengisian galat.
    expect((PAGE.match(/setGalatUbahStatus\(""\)/g) || []).length).toBe(3);
    expect((PAGE.match(/setGalatUbahStatus\(galat\)/g) || []).length).toBe(1);
  });

  it("galatUbahStatus tampil di dalam .dialog-ubah-status dengan role=\"alert\"", () => {
    const iDialog = PAGE.indexOf('<div className="dialog-ubah-status">');
    expect(iDialog).toBeGreaterThan(0);
    // Potong elemen <div> dialog sampai </div> pasangannya (hitung kedalaman <div ...> / </div>).
    const reDiv = /<div\b|<\/div>/g;
    reDiv.lastIndex = iDialog;
    let dalam = 0;
    let akhir = -1;
    for (let m; (m = reDiv.exec(PAGE)); ) {
      dalam += m[0] === "</div>" ? -1 : 1;
      if (dalam === 0) { akhir = m.index + m[0].length; break; }
    }
    expect(akhir).toBeGreaterThan(iDialog);
    const dialog = PAGE.slice(iDialog, akhir);
    expect(dialog).toContain('className="alasan-status"');
    expect(dialog).toMatch(/\{galatUbahStatus && \(\s*<p className="pesan-status pesan-galat" role="alert">\s*\{galatUbahStatus\}\s*<\/p>/);
    // Hanya dirender di dialog itu.
    const diLuar = PAGE.slice(0, iDialog) + PAGE.slice(iDialog + dialog.length);
    expect(diLuar).not.toMatch(/\{galatUbahStatus\}/);
  });

  it("petunjuk batal posting di .alasan-status hanya untuk event completed", () => {
    expect(PAGE).toMatch(
      /event\.status === "completed"\s*\?\s*"Bila rekap keuangan sudah diposting, batalkan posting dulu sebelum mengembalikan ke Ditutup\."\s*:\s*""/
    );
    expect(PAGE).toMatch(/const teksAlasanStatus = \[[\s\S]*?\]\s*\.filter\(Boolean\)\s*\.join\(" "\);/);
    expect(PAGE).toMatch(/\{teksAlasanStatus && \(\s*<p id=\{idAlasanStatus\} className="alasan-status">\s*\{teksAlasanStatus\}/);
    expect(PAGE).toMatch(/aria-describedby=\{teksAlasanStatus \? idAlasanStatus : undefined\}/);
  });
});

describe("EventManagementPage: tombol ikon aksesibel", () => {
  const SEMUA = tagTombol(PAGE).filter((t) => /className="[^"]*\btombol-ikon(-teks)?\b/.test(t.tag));

  it("ada tombol ikon di kartu (minimal 15: 3 variabel + 10 kelola + Detail dan Keuangan peran lain)", () => {
    expect(SEMUA.length).toBeGreaterThanOrEqual(15);
  });

  it("setiap tombol tombol-ikon / tombol-ikon-teks punya type=button, aria-label, title", () => {
    for (const { tag } of SEMUA) {
      expect(tag, tag).toMatch(/\btype="button"/);
      expect(tag, tag).toMatch(/\baria-label=(\{`[^`]*\$\{event\.judul\}[^`]*`\}|"[^"]+")/);
      expect(tag, tag).toMatch(/\btitle=/);
    }
  });

  it("aria-label setiap tombol kartu (cabang dan variabel) memuat judul event", () => {
    const tombol = [BLOK_TERNARY, VAR_DETAIL.jsx, VAR_KEUANGAN.jsx, VAR_UBAH_STATUS.jsx].flatMap((b) => tagTombol(b));
    expect(tombol.length).toBeGreaterThanOrEqual(15);
    for (const { tag } of tombol) {
      expect(tag, tag).toMatch(/aria-label=\{`[^`]+\$\{event\.judul\}`\}/);
    }
  });

  it("Keuangan dan Ubah status: aria-label dan title eksplisit", () => {
    expect(VAR_KEUANGAN.jsx).toMatch(/aria-label=\{`Keuangan \$\{event\.judul\}`\}/);
    expect(VAR_KEUANGAN.jsx).toMatch(/title=\{`Keuangan \$\{event\.judul\}`\}/);
    expect(VAR_KEUANGAN.jsx).toMatch(/className="tombol-ikon ikon-aksi"/);
    const keuLain = tagTombol(CABANG_LAIN).find((t) => /bukaKeuangan/.test(t.tag));
    expect(keuLain.tag).toMatch(/aria-label=\{`Keuangan \$\{event\.judul\}`\}/);
    expect(keuLain.tag).toMatch(/title=\{`Keuangan \$\{event\.judul\}`\}/);
    expect(VAR_UBAH_STATUS.jsx).toMatch(/aria-label=\{`Ubah status \$\{event\.judul\}`\}/);
    expect(VAR_UBAH_STATUS.jsx).toMatch(/title=\{loading \|\| memuatDaftar \? "Sedang memproses\.\.\." : `Ubah status \$\{event\.judul\}`\}/);
    expect(VAR_UBAH_STATUS.jsx).toMatch(/aria-expanded=\{dialogUbahStatusTerbuka\}/);
    expect(VAR_UBAH_STATUS.jsx).toMatch(/className="tombol-ikon ikon-aksi"/);
  });

  it("tombol yang bisa nonaktif punya title alasan", () => {
    const tim = tagTombol(CABANG_KELOLA).find((t) => /disabled=\{!timAktif\}/.test(t.tag));
    expect(tim.tag).toMatch(/belum ada peserta/);
  });

  // Tombol yang mengirim (atau membuka dialog yang mengirim) PUT status wajib menunggu daftar selesai dimuat, agar
  // updatedAtAwal tidak diambil dari baris usang (rencana 2026-12-31).
  const KIRIM_STATUS = /onClick=\{[^}]*\b(?:handleSetStatus|handleTandaiSelesai|bukaDialogUbahStatus|simpanUbahStatus)\(/;
  const DIALOG = ambilBlok(PAGE, PAGE.indexOf("{dialogUbahStatusTerbuka && ("));
  const TOMBOL_KARTU = [CABANG_KELOLA, VAR_UBAH_STATUS.jsx, DIALOG].flatMap((b) => tagTombol(b)).map((t) => t.tag);

  it("tombol yang mengirim PUT status: disabled dan title memakai loading || memuatDaftar", () => {
    const kirim = TOMBOL_KARTU.filter((t) => KIRIM_STATUS.test(t));
    const aksi = kirim.map((t) => t.match(/onClick=\{(?:\(\) => )?([^}]*)\}/)[1]);
    expect(aksi.sort()).toEqual([
      "bukaDialogUbahStatus(event)",
      'handleSetStatus(event, "closed")',
      'handleSetStatus(event, "open")',
      "handleTandaiSelesai(event)",
      "simpanUbahStatus(event)",
    ]);
    for (const tag of kirim) {
      const simpan = /simpanUbahStatus/.test(tag);
      expect(tag, tag).toMatch(
        simpan
          ? /disabled=\{loading \|\| memuatDaftar \|\| !statusTerpilih \|\| statusTerpilih\.disabled\}/
          : /disabled=\{loading \|\| memuatDaftar\}/
      );
      expect(tag, tag).toMatch(
        simpan
          ? /title=\{loading \|\| memuatDaftar \? "Sedang memproses\.\.\." : undefined\}/
          : /title=\{loading \|\| memuatDaftar \? "Sedang memproses\.\.\." : `/
      );
    }
    // Tidak ada tombol pengirim status di luar kartu dan dialog.
    expect(tagTombol(PAGE).filter((t) => KIRIM_STATUS.test(t.tag))).toHaveLength(kirim.length);
  });

  it("hanya Kehadiran dan Batal dialog yang boleh disabled={loading} saja", () => {
    const hanyaLoading = TOMBOL_KARTU.filter((t) => /disabled=\{loading\}/.test(t));
    expect(hanyaLoading.map((t) => t.match(/onClick=\{(?:\(\) => )?(\w+)/)[1]).sort()).toEqual([
      "setAttendanceEventId",
      "tutupDialogUbahStatus",
    ]);
    const kehadiran = hanyaLoading.find((t) => /setAttendanceEventId/.test(t));
    expect(kehadiran).toMatch(/title=\{loading \? "Sedang memproses\.\.\." : `Kehadiran/);
  });
});

describe("EventManagementPage: Tandai selesai dan pesan status", () => {
  it("handleTandaiSelesai memakai confirm(teksKonfirmasiSelesai(event)) lalu handleSetStatus(event, \"completed\")", () => {
    const mImpor = PAGE.match(/import \{([^}]*)\} from "\.\/aksiEvent";/);
    expect(mImpor).not.toBeNull();
    const impor = `${mImpor[1].trim()},`;
    for (const nama of ["LABEL_STATUS_EVENT", "alasanTutupKartu", "bolehAksiKeuangan", "bolehTandaiSelesai", "kartuHanyaLihat", "pilihanUbahStatus", "teksKonfirmasiSelesai"]) {
      expect(impor, nama).toMatch(new RegExp(`\\b${nama},`));
    }
    const i = PAGE.indexOf("const handleTandaiSelesai = (event) =>");
    expect(i).toBeGreaterThan(0);
    const fn = ambilBlok(PAGE, PAGE.indexOf("{", i));
    expect(fn).toMatch(/if \(!confirm\(teksKonfirmasiSelesai\(event\)\)\) return;/);
    expect(fn).toMatch(/handleSetStatus\(event, "completed"\)/);
    expect(fn.indexOf("confirm(")).toBeLessThan(fn.indexOf('handleSetStatus(event, "completed")'));
  });

  it("handleSetStatus mengirim { status, updatedAtAwal } lewat PUT, pesan dari pesanStatusBerhasil, galat 'Gagal: ...', mengembalikan teks galat (kosong bila berhasil)", () => {
    const i = PAGE.indexOf("const handleSetStatus = async (event, status) =>");
    expect(i).toBeGreaterThan(0);
    const fn = ambilBlok(PAGE, PAGE.indexOf("{", i));
    expect(fn).toMatch(/let galat = "";/);
    expect(fn).toMatch(/apiJson\(`\/events\/\$\{event\.id\}`, \{\s*method: "PUT",\s*body: \{ status, updatedAtAwal: event\.updatedAt \},?\s*\}\)/);
    expect(fn).toMatch(/setMessage\(pesanStatusBerhasil\(event, status\)\);/);
    expect(fn).toMatch(/galat = `Gagal: \$\{translateError\(err\.message\)\}`;\s*setMessage\(galat, true\);/);
    expect(fn).toMatch(/return galat;\s*\}$/);
    expect(fn).not.toMatch(/berhasil/);
    // galat hanya diisi di catch, setelah apiJson.
    expect(fn.indexOf("galat = `Gagal")).toBeGreaterThan(fn.indexOf("catch (err)"));
    expect(fn.indexOf("catch (err)")).toBeGreaterThan(fn.indexOf("apiJson("));
  });

  it("paragraf pesan halaman: role alert untuk galat, status untuk sukses", () => {
    expect(PAGE).toMatch(
      /\{pesan\.teks && \(\s*<p\s+className=\{pesan\.galat \? "pesan-status pesan-galat" : "pesan-status"\}\s+role=\{pesan\.galat \? "alert" : "status"\}\s*>\s*\{pesan\.teks\}/
    );
  });

  // pesanStatusBerhasil diambil dari sumber dan dijalankan (fungsi murni di dalam komponen).
  const iPesan = PAGE.indexOf("const pesanStatusBerhasil = (event, status) =>");
  const iBukaPesan = iPesan >= 0 ? PAGE.indexOf("{", iPesan) : -1;
  const SRC_PESAN = iPesan >= 0 ? PAGE.slice(iPesan, iBukaPesan) + ambilBlok(PAGE, iBukaPesan) : "";
  const pesanStatusBerhasil = SRC_PESAN
    ? new Function("LABEL_STATUS_EVENT", `${SRC_PESAN};\nreturn pesanStatusBerhasil;`)(LABEL_STATUS_EVENT)
    : null;

  it("pesanStatusBerhasil terdefinisi dan hanya memakai LABEL_STATUS_EVENT", () => {
    expect(typeof pesanStatusBerhasil).toBe("function");
    expect(SRC_PESAN).not.toMatch(/\bset[A-Z]|apiJson|navigate/);
  });

  it.each([
    ["closed", "completed", 'Event "Event Uji 1" ditandai selesai.'],
    ["draft", "open", 'Pendaftaran "Event Uji 1" dibuka.'],
    ["closed", "open", 'Pendaftaran "Event Uji 1" dibuka.'],
    ["open", "closed", 'Pendaftaran "Event Uji 1" ditutup.'],
    ["completed", "closed", 'Status "Event Uji 1" diubah menjadi Ditutup.'],
    ["completed", "open", 'Status "Event Uji 1" diubah menjadi Dibuka.'],
    ["completed", "draft", 'Status "Event Uji 1" diubah menjadi Draft.'],
    ["open", "completed", 'Status "Event Uji 1" diubah menjadi Selesai.'],
    ["draft", "closed", 'Status "Event Uji 1" diubah menjadi Ditutup.'],
    ["open", "draft", 'Status "Event Uji 1" diubah menjadi Draft.'],
  ])("dari %s ke %s -> %s", (dari, ke, harap) => {
    expect(pesanStatusBerhasil(ev({ status: dari }), ke)).toBe(harap);
  });

  it("status tak dikenal: label jatuh ke nilai mentah", () => {
    expect(pesanStatusBerhasil(ev({ status: "closed" }), "status-aneh")).toBe('Status "Event Uji 1" diubah menjadi status-aneh.');
  });

  it("tidak ada pembandingan .role === dan tidak ada warna hex di style={{", () => {
    expect(PAGE).not.toMatch(/\.role\s*===/);
    expect(PAGE).not.toMatch(/role\s*===\s*["'](admin|eo|keuangan|pengurus|user)["']/);
    const styles = PAGE.match(/style=\{\{[^}]*\}\}/g) || [];
    for (const s of styles) expect(s, s).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("EventManagementPage: Selesai tidak bisa dipilih di formulir (rencana 2026-12-30, M5)", () => {
  const iForm = PAGE.indexOf("function EventFormPage(");
  const FORM = iForm >= 0 ? PAGE.slice(iForm, PAGE.indexOf("\nfunction ", iForm + 1)) : "";
  const ambilSelect = (src, id) => {
    const m = src.match(new RegExp(`<select\\s+id="${id}"[\\s\\S]*?</select>`));
    return m ? m[0] : "";
  };
  const iOpsi = PAGE.indexOf("const STATUS_OPTIONS = [");
  const STATUS_OPTIONS = new Function(`return ${ambilBlok(PAGE, PAGE.indexOf("[", iOpsi), "[", "]")};`)();

  // Ekspresi statusSelesai dan opsiStatus diambil dari sumber lalu dijalankan.
  const eksprSelesai = (FORM.match(/const statusSelesai = ([^;]+);/) || [])[1];
  const eksprOpsi = (FORM.match(/const opsiStatus = ([^;]+);/) || [])[1];
  const opsiUntuk = (editingEvent) => {
    const statusSelesai = new Function("kartuHanyaLihat", "editingEvent", `return ${eksprSelesai};`)(kartuHanyaLihat, editingEvent);
    return new Function("STATUS_OPTIONS", "statusSelesai", `return ${eksprOpsi};`)(STATUS_OPTIONS, statusSelesai).map((o) => o.value);
  };

  it("ekspresi statusSelesai dan opsiStatus ditemukan di EventFormPage", () => {
    expect(FORM).not.toBe("");
    expect(eksprSelesai).toBeTruthy();
    expect(eksprOpsi).toBeTruthy();
    expect(STATUS_OPTIONS.map((o) => o.value)).toEqual(["draft", "open", "closed", "completed"]);
  });

  it.each([
    ["buat baru (null)", null],
    ["edit draft", ev({ status: "draft" })],
    ["edit open", ev({ status: "open" })],
    ["edit closed", ev({ status: "closed" })],
    ["edit closed, kehadiran dikonfirmasi", ev({ status: "closed", kehadiranDikonfirmasiPada: "2026-12-27T12:00:00Z" })],
  ])("%s: Draft, Dibuka, Ditutup; tanpa Selesai", (_n, e) => {
    expect(opsiUntuk(e)).toEqual(["draft", "open", "closed"]);
  });

  it("formulir yang terbuka untuk event Selesai: hanya Selesai dan select dikunci", () => {
    expect(opsiUntuk(ev({ status: "completed" }))).toEqual(["completed"]);
    expect(ambilSelect(FORM, "ev-status")).toMatch(/disabled=\{statusSelesai\}/);
  });

  it("select ev-status memakai opsiStatus, bukan STATUS_OPTIONS; kunci setelah konfirmasi tetap ada", () => {
    const sel = ambilSelect(FORM, "ev-status");
    expect(sel).toMatch(/\{opsiStatus\.map\(\(opt\) =>/);
    expect(sel).not.toMatch(/STATUS_OPTIONS|completed/);
    expect(sel).toMatch(/disabled=\{statusLocked && !STATUS_KEHADIRAN\.includes\(opt\.value\)\}/);
  });

  it("filter daftar event tetap memakai STATUS_OPTIONS (empat status)", () => {
    const sel = ambilSelect(PAGE, "cari-status");
    expect(sel).toMatch(/\{STATUS_OPTIONS\.map\(\(opt\) =>/);
    expect(sel).not.toMatch(/opsiStatus|\.filter\(/);
  });

  it("catatan formulir mengarahkan ke Tandai selesai; catatan lama hilang", () => {
    expect(FORM).toContain('!statusSelesai && "Untuk menyelesaikan event, pakai ikon Tandai selesai di kartu event; ikon tampil setelah status Ditutup dan tanggal event lewat."');
    expect(FORM).toContain('statusLocked && !statusSelesai && "Status tetap Ditutup."');
    expect(PAGE).not.toContain("Status hanya Ditutup atau Selesai.");
  });
});

describe("Formulir event: status hanya dikirim bila diubah (statusUntukDisimpan)", () => {
  it.each([null, undefined])("event baru (%s): status selalu dikirim", (awal) => {
    expect(statusUntukDisimpan(awal, "draft")).toEqual({ status: "draft" });
    expect(statusUntukDisimpan(awal, "open")).toEqual({ status: "open" });
  });

  it.each(["draft", "open", "closed", "completed"])("edit %s tanpa mengubah status: {}", (status) => {
    expect(statusUntukDisimpan(ev({ status }), status)).toEqual({});
  });

  it.each([
    ["draft", "open"],
    ["open", "closed"],
    ["closed", "draft"],
  ])("edit %s -> %s: status baru dikirim", (awal, baru) => {
    expect(statusUntukDisimpan(ev({ status: awal }), baru)).toEqual({ status: baru });
  });

  it("buildEventPayload memakainya dengan editingEvent, tanpa menulis status langsung", () => {
    const awal = "const buildEventPayload = () => {";
    const i = PAGE.indexOf(awal);
    expect(i).toBeGreaterThanOrEqual(0);
    const fn = ambilBlok(PAGE, i + awal.length - 1);
    expect(fn).toContain("...statusUntukDisimpan(editingEvent, eventData.status),");
    expect(fn).not.toMatch(/\bstatus:|payload\.status\b/);
    expect(fn.match(/eventData\.status\b/g)).toHaveLength(1);
  });
});

describe("EventManagementPage: panel kehadiran dijaga event Selesai", () => {
  it("AttendancePanel hanya dirender bila kelolaEvent dan event bukan Selesai", () => {
    expect(PAGE).toMatch(
      /\{bisaKelolaEvent && eventKehadiran && !kartuHanyaLihat\(eventKehadiran\) && \(\s*<AttendancePanel\s+event=\{eventKehadiran\}\s+onClose=\{\(\) => setAttendanceEventId\(null\)\}\s+onChanged=\{fetchEvents\}/
    );
    expect((PAGE.match(/<AttendancePanel\b/g) || []).length).toBe(1);
  });

  it("state hanya menyimpan id; eventKehadiran dicari ulang dari events tiap render (bukan salinan objek)", () => {
    expect(PAGE).toMatch(/const \[attendanceEventId, setAttendanceEventId\] = useState\(null\);/);
    expect(PAGE).toMatch(
      /const eventKehadiran =\s*attendanceEventId == null \? null : events\.find\(\(e\) => e\.id === attendanceEventId\) \|\| null;/
    );
    // Tidak ada state yang menyimpan objek event untuk panel kehadiran.
    expect(PAGE).not.toMatch(/\[attendanceEvent, setAttendanceEvent\]/);
    expect(PAGE).not.toMatch(/setAttendanceEvent\(/);
    expect(PAGE).not.toMatch(/useState\([^)]*\)[^\n]*eventKehadiran|setEventKehadiran/);
    // Setter id hanya dipanggil dengan event.id (tombol) atau null (tutup panel).
    const panggil = [...PAGE.matchAll(/setAttendanceEventId\(([^)]*)\)/g)].map((m) => m[1]);
    expect(panggil.sort()).toEqual(["event.id", "null"]);
  });

  // Logika pencarian dijalankan: setelah events dimuat ulang, status terbaru yang dipakai.
  const ekspr = (PAGE.match(/const eventKehadiran =\s*([^;]+);/) || [])[1];
  const cariEventKehadiran = ekspr ? new Function("attendanceEventId", "events", `return ${ekspr};`) : null;

  it("pencarian eventKehadiran: id null -> null, id hilang -> null, status terbaru dipakai", () => {
    expect(typeof cariEventKehadiran).toBe("function");
    const daftar = [ev({ id: 1, status: "closed" }), ev({ id: 2, judul: "Event Uji 2" })];
    expect(cariEventKehadiran(null, daftar)).toBeNull();
    expect(cariEventKehadiran(undefined, daftar)).toBeNull();
    expect(cariEventKehadiran(3, daftar)).toBeNull();
    expect(cariEventKehadiran(1, [])).toBeNull();
    expect(cariEventKehadiran(2, daftar).judul).toBe("Event Uji 2");
    // Event 1 ditandai Selesai lalu daftar dimuat ulang -> objek baru dengan status completed -> panel tidak dirender.
    const sesudah = [ev({ id: 1, status: "completed" }), daftar[1]];
    const e1 = cariEventKehadiran(1, sesudah);
    expect(e1.status).toBe("completed");
    expect(kartuHanyaLihat(e1)).toBe(true);
    // id 0 bukan null: tetap dicari (bukan dianggap kosong).
    expect(cariEventKehadiran(0, [ev({ id: 0 })]).id).toBe(0);
  });
});

describe("EventManagementPage: panel pendaftaran kartu (K3)", () => {
  it("MemberRegistration hanya dirender untuk peran tanpa kelolaEvent", () => {
    expect(PAGE).toMatch(/\{!bisaKelolaEvent && \(\s*<MemberRegistration event=\{event\} user=\{user\} onChanged=\{fetchEvents\} \/>\s*\)\}/);
  });

  it("useEffect memuat /quota hanya bila linked dan status open", () => {
    expect(MR).toMatch(/useEffect\(\(\) => \{\s*if \(linked && event\.status === "open"\) loadQuota\(\);\s*\}, \[linked, event\.status, loadQuota\]\);/);
    // Satu-satunya panggilan getEventQuota ada di loadQuota.
    expect((MR.match(/getEventQuota\(/g) || []).length).toBe(1);
  });

  it("event tidak open: return awal satu baris alasan, tanpa tombol dan tanpa loadQuota", () => {
    const i = MR.indexOf('if (event.status !== "open") {');
    expect(i).toBeGreaterThan(0);
    const blok = ambilBlok(MR, MR.indexOf("{", i));
    expect(blok).toMatch(/Ditutup/);
    expect(blok).toMatch(/\{alasanTutupKartu\(event\)\}/);
    expect(blok).not.toMatch(/<button|loadQuota|getEventQuota/);
  });

  it("return awal untuk status tutup ada SETELAH semua hook (aturan hooks React)", () => {
    const iReturn = MR.indexOf('if (event.status !== "open") {');
    const hooks = [...MR.matchAll(/\buse(State|Effect|Callback|Memo|Ref)\(/g)].map((m) => m.index);
    expect(hooks.length).toBeGreaterThan(0);
    for (const h of hooks) expect(h).toBeLessThan(iReturn);
  });

  it("'Muat ulang status' tetap ada (cabang open saat kuota gagal dimuat)", () => {
    expect(MR).toMatch(/<button type="button" onClick=\{loadQuota\}>\s*Muat ulang status\s*<\/button>/);
  });
});

// ===========================================================================
// Bagian 2b: EventDetailPage.jsx untuk event Selesai (K7)
// ===========================================================================
describe("EventDetailPage.jsx: event Selesai hanya-lihat", () => {
  const DETAIL = hapusKomentar(baca("EventDetailPage.jsx"));

  it("eventSelesai = kartuHanyaLihat(event), diimpor dari aksiEvent", () => {
    expect(DETAIL).toMatch(/import \{ kartuHanyaLihat \} from "\.\/aksiEvent";/);
    expect(DETAIL).toMatch(/const eventSelesai = kartuHanyaLihat\(event\);/);
  });

  it.each([
    ["Kelola peserta", /\/peserta`\}>Kelola peserta</],
    ["Drawing tim", /\/tim`\}>Drawing tim</],
    ["Kelola pertandingan", /\/pertandingan`\}>Kelola pertandingan</],
  ])("tautan %s dijaga bisaKelolaEvent && !eventSelesai", (_n, re) => {
    const i = DETAIL.search(re);
    expect(i).toBeGreaterThan(0);
    // Ambil ekspresi JSX {...} yang memuat tautan itu.
    const iBuka = DETAIL.lastIndexOf("{bisaKelolaEvent", i);
    const blok = ambilBlok(DETAIL, iBuka);
    expect(blok).toMatch(re);
    expect(blok).toMatch(/^\{bisaKelolaEvent && !eventSelesai && /);
  });

  it("Kelola dokumentasi tetap tampil untuk event Selesai (hanya bisaKelolaEvent)", () => {
    expect(DETAIL).toMatch(/\{bisaKelolaEvent && <Link to=\{`\/events\/\$\{id\}\/dokumentasi`\}>Kelola dokumentasi<\/Link>\}/);
    expect(DETAIL).not.toMatch(/eventSelesai[^\n]*Kelola dokumentasi/);
  });

  it("Keuangan dan Status bayar peserta tidak dijaga eventSelesai", () => {
    expect(DETAIL).toMatch(/\{bisaLaporanKeuangan && <Link to=\{`\/events\/\$\{id\}\/keuangan`\}>Keuangan<\/Link>\}/);
    expect(DETAIL).toMatch(/\{!bisaKelolaEvent && bisaUbahPembayaran && \(\s*<Link to=\{`\/events\/\$\{id\}\/peserta`\}>Status bayar peserta/);
  });

  it("teks petunjuk: belum Selesai vs Selesai (minta Admin, tombol Ubah status)", () => {
    const iBelum = DETAIL.search(/\{bisaKelolaEvent && !eventSelesai && \(\s*<p className="form-hint">/);
    expect(iBelum).toBeGreaterThan(0);
    expect(ambilBlok(DETAIL, iBelum)).toMatch(/Halaman ini hanya untuk melihat\./);
    const iSelesai = DETAIL.indexOf("{bisaKelolaEvent && eventSelesai && (");
    expect(iSelesai).toBeGreaterThan(0);
    const blok = ambilBlok(DETAIL, iSelesai);
    expect(blok).toMatch(/sudah Selesai dan hanya untuk dilihat/);
    expect(blok).toMatch(/minta Admin mengembalikan status ke\s+Ditutup lewat tombol Ubah status/);
    expect(blok).toMatch(/<Link to="\/events">Event<\/Link>/);
  });

  // Rencana 2026-12-30, M2: ekspresi kelolaVoting diambil dari sumber lalu dijalankan.
  const eksprVoting = (DETAIL.match(/const kelolaVoting = ([^;]+);/) || [])[1];
  const hitungVoting = (bisaKelolaEvent, eventSelesai, matches) =>
    new Function("bisaKelolaEvent", "eventSelesai", "matches", `return ${eksprVoting};`)(bisaKelolaEvent, eventSelesai, matches);
  const MOTM = { id: 7, nama: "Pemain 7" };

  it.each([
    ["kelola, Selesai, MOTM null", true, true, { data: { bolehDicatat: true, motm: null } }, true],
    ["kelola, Selesai, tanpa field motm", true, true, { data: { bolehDicatat: true } }, true],
    ["kelola, Selesai, bolehDicatat false (tanggal event belum lewat)", true, true, { data: { bolehDicatat: false, motm: null } }, false],
    ["kelola, Selesai, tanpa field bolehDicatat", true, true, { data: { motm: null } }, false],
    ["kelola, Selesai, MOTM sudah ada", true, true, { data: { bolehDicatat: true, motm: MOTM } }, false],
    ["kelola, belum Selesai", true, false, { data: { bolehDicatat: true, motm: null } }, false],
    ["tanpa kelolaEvent, Selesai", false, true, { data: { bolehDicatat: true, motm: null } }, false],
    ["data belum dimuat (null)", true, true, null, false],
    ["data sedang dimuat", true, true, { loading: true }, false],
    ["data gagal dimuat", true, true, { error: "galat uji" }, false],
  ])("kelolaVoting: %s", (_n, kelola, selesai, matches, harap) => {
    expect(eksprVoting).toBeTruthy();
    expect(hitungVoting(kelola, selesai, matches)).toBe(harap);
  });

  it("kelolaVoting diteruskan ke RingkasanPertandingan (muat ulang lewat muatUlangPertandingan) lalu ke MotmVoting; default false", () => {
    const el = (DETAIL.match(/<RingkasanPertandingan\b[\s\S]*?\/>/) || [""])[0];
    expect(el).toMatch(/kelolaVoting=\{kelolaVoting\}/);
    expect(el).toMatch(/onDitutup=\{muatUlangPertandingan\}/);
    const RINGKAS = hapusKomentar(baca("RingkasanPertandingan.jsx"));
    expect(RINGKAS).toMatch(/function RingkasanPertandingan\(\{[^}]*\bkelolaVoting = false\b[^}]*\bonDitutup\b[^}]*\}\)/);
    const voting = RINGKAS.match(/<MotmVoting\b[\s\S]*?\/>/g) || [];
    expect(voting).toHaveLength(1);
    expect(voting[0]).toMatch(/kelola=\{kelolaVoting\}/);
    expect(voting[0]).toMatch(/onDitutup=\{onDitutup\}/);
    expect(hapusKomentar(baca("MotmVoting.jsx"))).toMatch(/function MotmVoting\(\{[^}]*\bkelola = false\b/);
  });

  // muatUlangPertandingan diambil dari sumber lalu dijalankan dengan state tiruan.
  const jalankanMuatUlang = async (getEventPertandingan, requestRef = { current: 3 }) => {
    const i = DETAIL.indexOf("const muatUlangPertandingan = useCallback(async () => {");
    expect(i).toBeGreaterThan(0);
    const badan = ambilBlok(DETAIL, DETAIL.indexOf("=> {", i) + 3);
    const setMatches = vi.fn();
    const fn = new Function("requestRef", "getEventPertandingan", "id", "pesanGalat", "setMatches", `return async () => ${badan};`)(
      requestRef, getEventPertandingan, 5, (e) => e.message, setMatches
    );
    await fn();
    return setMatches.mock.calls.map((c) => c[0]);
  };

  it("muatUlangPertandingan: satu kali setMatches berisi data baru, tanpa mengosongkan dulu; galat dicatat", async () => {
    const data = { motm: MOTM };
    const ambil = vi.fn(async () => data);
    expect(await jalankanMuatUlang(ambil)).toEqual([{ data }]);
    expect(ambil).toHaveBeenCalledWith(5);
    expect(await jalankanMuatUlang(async () => null)).toEqual([{ error: "Data kosong." }]);
    expect(await jalankanMuatUlang(async () => { throw new Error("galat uji"); })).toEqual([{ error: "galat uji" }]);
  });

  it("muatUlangPertandingan: hasil diabaikan bila halaman sudah memuat ulang (requestRef berubah)", async () => {
    const ref = { current: 3 };
    expect(await jalankanMuatUlang(async () => { ref.current = 4; return { motm: MOTM }; }, ref)).toEqual([]);
  });

  it("menetapkan manual dan menghapus MOTM tidak ada di Detail", () => {
    for (const nama of ["EventDetailPage.jsx", "RingkasanPertandingan.jsx"]) {
      expect(hapusKomentar(baca(nama)), nama).not.toMatch(/setEventMotm|Tetapkan (manual|MOTM)|Hapus MOTM/);
    }
    // Kontrol: fungsi itu memang ada di halaman Pertandingan.
    expect(baca("EventMatchesPage.jsx")).toMatch(/setEventMotm/);
  });

  it("petunjuk tutup voting di teks Selesai hanya bila kelolaVoting", () => {
    const blok = ambilBlok(DETAIL, DETAIL.indexOf("{bisaKelolaEvent && eventSelesai && ("));
    expect(blok).toMatch(/\{kelolaVoting &&\s*" Voting MOTM yang masih terbuka bisa ditutup di bagian MOTM di bawah, bila sudah ada suara\."\}/);
  });

  it("tanpa pembandingan .role ===", () => {
    expect(DETAIL).not.toMatch(/\.role\s*===/);
  });
});

// ===========================================================================
// Bagian 2b-2: MotmVoting.jsx, tutup voting gagal dan petunjuk Hapus MOTM (rencana 2026-12-30, M2)
// ===========================================================================
describe("MotmVoting.jsx: tutup voting", () => {
  const VOTING = hapusKomentar(baca("MotmVoting.jsx"));
  const i = VOTING.indexOf("const tutup = async (playerId = null) =>");
  const SRC_TUTUP = i >= 0 ? VOTING.slice(i, VOTING.indexOf("=> {", i) + 3) + ambilBlok(VOTING, VOTING.indexOf("=> {", i) + 3) : "";

  /** Jalankan tutup() dari sumber. `hasil` = keluaran jalankan (null = gagal), `ambil` = getMotmVoting tiruan. */
  const jalankanTutup = async ({ setuju = true, hasil, ambil = vi.fn() }) => {
    const m = { setData: vi.fn(), setError: vi.fn(), setPilihanSeri: vi.fn(), onDitutup: vi.fn(), jalankan: vi.fn(async () => hasil), ambil };
    const tutup = new Function(
      "window", "jalankan", "tutupMotmVoting", "eventId", "setPilihanSeri", "onDitutup", "getMotmVoting", "setData", "setError",
      `${SRC_TUTUP};\nreturn tutup;`
    )({ confirm: () => setuju }, m.jalankan, vi.fn(), 5, m.setPilihanSeri, m.onDitutup, ambil, m.setData, m.setError);
    await tutup();
    return m;
  };

  it("berhasil: onDitutup sekali, tanpa mengambil ulang voting", async () => {
    const m = await jalankanTutup({ hasil: { status: "ditutup" } });
    expect(m.onDitutup).toHaveBeenCalledTimes(1);
    expect(m.ambil).not.toHaveBeenCalled();
  });

  it("gagal, voting masih dibuka (mis. jadi seri): data terbaru dipakai, galat tidak dihapus, onDitutup tidak dipanggil", async () => {
    const terbaru = { status: "dibuka", teratas: [1, 2] };
    const m = await jalankanTutup({ hasil: null, ambil: vi.fn(async () => terbaru) });
    expect(m.ambil.mock.calls).toEqual([[5]]);
    expect(m.setData.mock.calls).toEqual([[terbaru]]);
    expect(m.setPilihanSeri).toHaveBeenCalledWith("");
    expect(m.setError).not.toHaveBeenCalled();
    expect(m.onDitutup).not.toHaveBeenCalled();
  });

  it("gagal karena sudah ditutup orang lain: onDitutup dipanggil, galat tidak dihapus", async () => {
    const m = await jalankanTutup({ hasil: null, ambil: vi.fn(async () => ({ status: "ditutup" })) });
    expect(m.onDitutup).toHaveBeenCalledTimes(1);
    expect(m.setError).not.toHaveBeenCalled();
  });

  it("gagal dan pengambilan ulang juga gagal: tidak melempar, data lama dan galat tetap", async () => {
    const m = await jalankanTutup({ hasil: null, ambil: vi.fn(async () => { throw new Error("galat uji"); }) });
    expect(m.setData).not.toHaveBeenCalled();
    expect(m.setError).not.toHaveBeenCalled();
    expect(m.onDitutup).not.toHaveBeenCalled();
  });

  it("konfirmasi ditolak: tidak ada permintaan", async () => {
    const m = await jalankanTutup({ setuju: false, hasil: null });
    expect(m.jalankan).not.toHaveBeenCalled();
    expect(m.ambil).not.toHaveBeenCalled();
  });

  it("load memakai galatMuat, bukan galat aksi; keduanya ditampilkan", () => {
    const iLoad = VOTING.indexOf("const load = useCallback(async () => {");
    expect(iLoad).toBeGreaterThan(0);
    const load = ambilBlok(VOTING, VOTING.indexOf("=> {", iLoad) + 3);
    expect(load).toMatch(/setGalatMuat\(err\.message\)/);
    expect(load).not.toMatch(/setError\(/);
    expect(VOTING).toMatch(/\{galatMuat && <p className="login-error">/);
    expect(VOTING).toMatch(/\{error && <p className="login-error">\{error\}<\/p>\}/);
  });

  it("petunjuk 'Hapus MOTM di atas' hanya bila ditutup dan versi > 0 (MOTM tampil di atas panel)", () => {
    expect(VOTING).toMatch(/\{data\.status === "ditutup" && versi > 0 && \(\s*<p className="form-hint">Hapus MOTM di atas untuk membuka voting lagi\.<\/p>\s*\)\}/);
    expect(VOTING.match(/Hapus MOTM di atas/g)).toHaveLength(1);
  });
});

// ===========================================================================
// Bagian 2c: EventKeuanganPage.jsx, tautan kembali (tujuanKembali)
// ===========================================================================
describe("EventKeuanganPage.jsx: tujuanKembali dan tautan kembali", () => {
  const KEU = hapusKomentar(baca("EventKeuanganPage.jsx"));
  const iFn = KEU.indexOf("function tujuanKembali(state)");
  const SRC_FN = iFn >= 0 ? KEU.slice(iFn, KEU.indexOf("{", iFn)) + ambilBlok(KEU, KEU.indexOf("{", iFn)) : "";
  const tujuanKembali = SRC_FN ? new Function(`${SRC_FN};\nreturn tujuanKembali;`)() : null;

  it("tujuanKembali terdefinisi sebagai fungsi murni (tanpa hook/navigasi)", () => {
    expect(typeof tujuanKembali).toBe("function");
    expect(SRC_FN).not.toMatch(/\buse[A-Z]|navigate|window|document/);
  });

  it.each([
    ["/events?q=a", "/events?q=a"],
    ["/events", "/events"],
    ["/events?", "/events?"],
    ["/events?status=closed&halaman=2&q=Event%20Uji", "/events?status=closed&halaman=2&q=Event%20Uji"],
  ])("kembaliKe %s diterima -> %s", (ke, harap) => {
    expect(tujuanKembali({ kembaliKe: ke })).toBe(harap);
  });

  it.each([
    ["/keuangan"],
    ["//evil.com"],
    ["https://x"],
    ["/eventsX"],
    ["/events/5"],
    ["/events/../keuangan"],
    ["/events#x"],
    ["/events?q=a#frag"],
    [" /events"],
    ["/events\n"],
    ["events"],
    [""],
    ["javascript:alert(1)"],
  ])("kembaliKe %j ditolak -> null (bawaan)", (ke) => {
    expect(tujuanKembali({ kembaliKe: ke })).toBeNull();
  });

  it("state null/undefined/tanpa kembaliKe/bukan string -> null", () => {
    expect(tujuanKembali(null)).toBeNull();
    expect(tujuanKembali(undefined)).toBeNull();
    expect(tujuanKembali({})).toBeNull();
    expect(tujuanKembali({ kembaliKe: null })).toBeNull();
    expect(tujuanKembali({ kembaliKe: 123 })).toBeNull();
    expect(tujuanKembali({ kembaliKe: ["/events"] })).toBeNull();
    expect(tujuanKembali({ kembaliKe: { toString: () => "/events" } })).toBeNull();
    expect(tujuanKembali("/events")).toBeNull();
  });

  it("dipakai dari location.state; tautan 'Kembali ke daftar event' bila ada, bawaan /keuangan bila tidak", () => {
    expect(KEU).toMatch(/const location = useLocation\(\);\s*const kembaliKe = tujuanKembali\(location\.state\);/);
    expect(KEU).toMatch(
      /\{kembaliKe \? \(\s*<Link to=\{kembaliKe\}>&larr; Kembali ke daftar event<\/Link>\s*\) : \(\s*<Link to="\/keuangan">&larr; Keuangan<\/Link>\s*\)\}/
    );
    expect((KEU.match(/<Link to=\{kembaliKe\}>/g) || []).length).toBe(1);
  });

  it("pesan sukses role=status dan galat role=alert (paragraf terpisah)", () => {
    expect(KEU).toMatch(/\{message && \(\s*<p className="registration-info" role="status">\s*\{message\}/);
    expect(KEU).toMatch(/\{error && \(\s*<p className="login-error" role="alert">\s*\{error\}/);
  });

  it("sisi pengirim (bukaKeuangan di EventManagementPage) cocok dengan path yang diterima", () => {
    const m = PAGE.match(/const bukaKeuangan = \(\) =>\s*navigate\(`\/events\/\$\{event\.id\}\/keuangan`, \{\s*state: \{ kembaliKe: `([^`]*)` \},/);
    expect(m).not.toBeNull();
    expect(m[1]).toBe("/events${location.search}");
    const kirim = (search) => new Function("location", `return \`${m[1]}\`;`)({ search });
    // location.search selalu "" atau diawali "?" (tanpa #): semua harus diterima.
    for (const search of ["", "?q=a", "?status=completed&halaman=3", "?q=Event%20Uji%201"]) {
      expect(tujuanKembali({ kembaliKe: kirim(search) }), search).toBe(kirim(search));
    }
  });
});

// ===========================================================================
// Bagian 3: ikon dan CSS
// ===========================================================================
describe("ikonAksi.jsx dan App.css", () => {
  const IKON = hapusKomentar(baca("ikonAksi.jsx"));
  const iMap = IKON.indexOf("const IKON = {");
  const PETA = ambilBlok(IKON, IKON.indexOf("{", iMap));

  it.each(["detail", "peserta", "tim", "pertandingan", "dokumentasi", "gembokBuka", "kehadiran", "selesai", "pensil", "kunci", "sampah", "keuangan", "ubahStatus"])(
    "ikon %s terdaftar di peta IKON dengan isi SVG",
    (nama) => {
      const re = new RegExp(`\\n\\s*${nama}: \\(([\\s\\S]*?)\\n\\s*\\),`);
      const m = PETA.match(re);
      expect(m, nama).not.toBeNull();
      expect(m[1]).toMatch(/<(path|circle|rect|polyline|line)\b/);
    }
  );

  it("ikon tetap dekoratif dan tanpa warna hex", () => {
    expect(IKON).toMatch(/"aria-hidden": true/);
    expect(IKON).toMatch(/stroke: "currentColor"/);
    expect(IKON).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  const CSS = baca("App.css");
  const aturan = (sel) => {
    const i = CSS.indexOf(`${sel} {`);
    expect(i, sel).toBeGreaterThanOrEqual(0);
    return ambilBlok(CSS, CSS.indexOf("{", i));
  };

  it(".aksi-kartu-event: flex + flex-wrap, jarak dari token, tanpa hex", () => {
    const a = aturan(".aksi-kartu-event");
    expect(a).toMatch(/display:\s*flex/);
    expect(a).toMatch(/flex-wrap:\s*wrap/);
    expect(a).toMatch(/gap:\s*var\(--ruang-\d\)/);
    expect(a).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it(".tombol-ikon-teks: inline-flex, tanpa hex", () => {
    const a = aturan(".tombol-ikon-teks");
    expect(a).toMatch(/display:\s*inline-flex/);
    expect(a).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it(".dialog-ubah-status: flex + wrap, warna/jarak/radius dari token, tanpa hex; target sentuh select dan tombol", () => {
    const a = aturan(".dialog-ubah-status");
    expect(a).toMatch(/display:\s*flex/);
    expect(a).toMatch(/flex-wrap:\s*wrap/);
    expect(a).toMatch(/border:[^;]*var\(--warna-garis\)/);
    expect(a).toMatch(/border-radius:\s*var\(--radius-kecil\)/);
    const semua = [...CSS.matchAll(/\.dialog-ubah-status[^{]*\{[^}]*\}/g)].map((m) => m[0]).join("\n");
    expect(semua).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(aturan(".dialog-ubah-status select")).toMatch(/min-height:\s*var\(--tinggi-sentuh\)/);
    expect(aturan(".dialog-ubah-status .tombol-dialog button")).toMatch(/min-height:\s*var\(--tinggi-sentuh\)/);
    const idx = baca("index.css");
    for (const t of ["--warna-garis", "--radius-kecil", "--tinggi-sentuh", "--ruang-1", "--warna-teks-lemah"]) {
      expect(idx, t).toContain(`${t}:`);
    }
  });

  it("token --ruang-2 yang dipakai terdefinisi di index.css", () => {
    expect(baca("index.css")).toMatch(/--ruang-2:/);
  });
});

// ===========================================================================
// Bagian 4: build tersalin
// ===========================================================================
describe("build frontend tersalin ke backend/public", () => {
  const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
  const mJs = html.match(/assets\/(index-[\w-]+\.js)/);
  const mCss = html.match(/assets\/(index-[\w-]+\.css)/);

  it("bundle JS memuat teks fitur baru dan tidak memuat 'Lihat status & kuota'", () => {
    expect(mJs).not.toBeNull();
    const js = fs.readFileSync(path.join(PUBLIC, "assets", mJs[1]), "utf8");
    expect(js).toMatch(/Event "\$\{[\w$]+\.judul\}" ditandai selesai/);
    expect(js).toContain("Status menjadi Selesai.");
    expect(js).toContain("kehadiran belum dikonfirmasi, jadi poin peserta belum diberikan");
    expect(js).toContain("Tim dan drawing");
    expect(js).toContain("aksi-kartu-event");
    expect(js).not.toContain("Lihat status & kuota");
  });

  it("bundle JS memuat teks rencana 2026-12-29 (Ubah status, Keuangan, pesan umum, konfirmasi baru)", () => {
    const js = fs.readFileSync(path.join(PUBLIC, "assets", mJs[1]), "utf8");
    expect(js).toMatch(/Status "\$\{[\w$.]+\}" diubah menjadi /);
    expect(js).toContain("dialog-ubah-status");
    expect(js).toContain("Status baru");
    expect(js).toContain("Ubah status ");
    expect(js).toContain("Keuangan ");
    expect(js).toContain("yang bisa mengembalikan status ke Ditutup");
    expect(js).toContain("Tim sudah disimpan; status tidak bisa kembali ke Draft atau Dibuka.");
    expect(js).toContain("sudah Selesai dan hanya untuk dilihat");
    expect(js).not.toContain("Kehadiran tetap bisa dikonfirmasi setelah event selesai");
  });

  it("bundle JS memuat perbaikan reviewer (petunjuk batal posting, Kembali ke daftar event)", () => {
    const js = fs.readFileSync(path.join(PUBLIC, "assets", mJs[1]), "utf8");
    expect(js).toContain("Bila rekap keuangan sudah diposting, batalkan posting dulu sebelum mengembalikan ke Ditutup.");
    expect(js).toContain("Kembali ke daftar event");
  });

  it("bundle JS memuat teks rencana 2026-12-30 (formulir, petunjuk voting, Perlu tindakan)", () => {
    const js = fs.readFileSync(path.join(PUBLIC, "assets", mJs[1]), "utf8");
    expect(js).toContain("Untuk menyelesaikan event, pakai ikon Tandai selesai di kartu event; ikon tampil setelah status Ditutup dan tanggal event lewat.");
    expect(js).toContain("Voting MOTM yang masih terbuka bisa ditutup di bagian MOTM di bawah");
    expect(js).toContain("Tidak ada event Ditutup yang sudah lewat dan kehadirannya belum dikonfirmasi.");
    expect(js).not.toContain("Status hanya Ditutup atau Selesai.");
    expect(js).not.toContain("Tidak ada event lewat yang kehadirannya belum dikonfirmasi.");
  });

  it("bundle CSS memuat .aksi-kartu-event dan .tombol-ikon-teks", () => {
    expect(mCss).not.toBeNull();
    const css = fs.readFileSync(path.join(PUBLIC, "assets", mCss[1]), "utf8");
    expect(css).toContain(".aksi-kartu-event");
    expect(css).toContain(".tombol-ikon-teks");
    expect(css).toContain(".dialog-ubah-status");
  });
});
