/**
 * Aksi kartu event di daftar event /events (rencana docs/rencana/2026-12-28-kartu-event-aksi.md, T5).
 *
 * - Bagian 1: modul murni frontend/src/aksiEvent.js (bolehTandaiSelesai, teksKonfirmasiSelesai, alasanTutupKartu).
 * - Bagian 2: pemeriksaan statis EventManagementPage.jsx: aksi kelola hanya di cabang bisaKelolaEvent, peran lain
 *   hanya Detail, tombol ikon aksesibel, Tandai selesai dengan confirm(), panel pendaftaran tutup tanpa /quota.
 * - Bagian 3: ikon baru di ikonAksi.jsx dan CSS kartu tanpa warna hex.
 * - Bagian 4: build tersalin ke backend/public.
 * Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { alasanTutupKartu, bolehTandaiSelesai, teksKonfirmasiSelesai } from "../../frontend/src/aksiEvent.js";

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

// ===========================================================================
// Bagian 2: EventManagementPage.jsx (statis)
// ===========================================================================
const PAGE = hapusKomentar(baca("EventManagementPage.jsx"));

// Wadah aksi kartu dan dua cabangnya.
const iWadah = PAGE.indexOf('<div className="event-actions aksi-kartu-event">');
const iTernary = PAGE.indexOf("{bisaKelolaEvent ? (", iWadah);
const BLOK_TERNARY = iTernary >= 0 ? ambilBlok(PAGE, iTernary) : "";
const iElse = BLOK_TERNARY.search(/\)\s*:\s*\(/);
const CABANG_KELOLA = iElse >= 0 ? BLOK_TERNARY.slice(0, iElse) : "";
const CABANG_LAIN = iElse >= 0 ? BLOK_TERNARY.slice(iElse) : "";

// Komponen MemberRegistration.
const iMR = PAGE.indexOf("function MemberRegistration(");
const MR = iMR >= 0 ? PAGE.slice(iMR, PAGE.indexOf("\nfunction ", iMR + 1)) : "";

describe("EventManagementPage: aksi kartu per kapabilitas", () => {
  it("wadah aksi kartu dan ternary bisaKelolaEvent ada", () => {
    expect(iWadah).toBeGreaterThan(0);
    expect(iTernary).toBeGreaterThan(iWadah);
    expect(CABANG_KELOLA.length).toBeGreaterThan(0);
    expect(CABANG_LAIN.length).toBeGreaterThan(0);
  });

  it("tidak ada lagi bisaUbahPembayaran / UBAH_PEMBAYARAN maupun 'Lihat status & kuota'", () => {
    expect(PAGE).not.toMatch(/bisaUbahPembayaran|UBAH_PEMBAYARAN/);
    expect(PAGE).not.toMatch(/Lihat status (&|&amp;) kuota/);
    expect(PAGE).not.toMatch(/Status bayar"/);
  });

  it("cabang peran lain (keuangan, pengurus, member) hanya satu tombol: Detail ikon + teks", () => {
    const tombol = tagTombol(CABANG_LAIN);
    expect(tombol).toHaveLength(1);
    expect(tombol[0].tag).toMatch(/className="tombol-ikon-teks"/);
    expect(tombol[0].tag).toMatch(/onClick=\{bukaDetail\}/);
    expect(CABANG_LAIN).toMatch(/<IkonAksi nama="detail" \/>\s*<span>Detail<\/span>/);
    // Tidak ada aksi kelola atau navigasi lain di cabang ini.
    expect(CABANG_LAIN).not.toMatch(/\/peserta|openTeamsPage|openMatchesPage|openDocsPage|handleSetStatus|handleTandaiSelesai|handleDeleteEvent|setAttendanceEvent|setEditingEvent/);
  });

  it("bukaDetail membawa state kembaliKe ke /events/:id", () => {
    expect(PAGE).toMatch(/const bukaDetail = \(\) =>\s*navigate\(`\/events\/\$\{event\.id\}`, \{\s*state: \{ kembaliKe: `\/events\$\{location\.search\}` \},/);
  });

  it.each([
    ["Kelola peserta", /navigate\(`\/events\/\$\{event\.id\}\/peserta`, \{\s*state: \{ kembaliKe: `\/events\$\{location\.search\}` \}/],
    ["Tim", /onClick=\{\(\) => openTeamsPage\(event\.id\)\}/],
    ["Pertandingan", /onClick=\{\(\) => openMatchesPage\(event\.id\)\}/],
    ["Dokumentasi", /onClick=\{\(\) => openDocsPage\(event\.id\)\}/],
    ["Tandai selesai", /onClick=\{\(\) => handleTandaiSelesai\(event\)\}/],
    ["Edit", /setEditingEvent\(event\); setView\("form"\)/],
    ["Kehadiran", /onClick=\{\(\) => setAttendanceEvent\(event\)\}/],
    ["Hapus", /onClick=\{\(\) => handleDeleteEvent\(event\.id\)\}/],
  ])("aksi %s ada di cabang bisaKelolaEvent dan tidak di luar ternary kartu", (_n, re) => {
    expect(CABANG_KELOLA).toMatch(re);
    expect(CABANG_LAIN).not.toMatch(re);
  });

  it("navigasi /events/:id/peserta, openTeamsPage, openMatchesPage, openDocsPage, handleTandaiSelesai tidak dipanggil di luar cabang kelola", () => {
    const diLuar = PAGE.slice(0, iTernary) + PAGE.slice(iTernary + BLOK_TERNARY.length);
    expect(diLuar).not.toMatch(/\/events\/\$\{event\.id\}\/peserta/);
    expect(diLuar).not.toMatch(/openTeamsPage\(event\.id\)|openMatchesPage\(event\.id\)|openDocsPage\(event\.id\)/);
    expect(diLuar).not.toMatch(/handleTandaiSelesai\(event\)\}/);
  });

  it("urutan ikon admin/EO: detail, pensil, peserta, tim, pertandingan, dokumentasi, gembokBuka, kunci, kehadiran, selesai, sampah", () => {
    const urutan = [...CABANG_KELOLA.matchAll(/<IkonAksi nama="(\w+)" \/>/g)].map((m) => m[1]);
    expect(urutan).toEqual([
      "detail", "pensil", "peserta", "tim", "pertandingan", "dokumentasi", "gembokBuka", "kunci", "kehadiran", "selesai", "sampah",
    ]);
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
      /\{STATUS_KEHADIRAN\.includes\(event\.status\) && \(\s*<button[^]*?setAttendanceEvent\(event\)[^]*?<IkonAksi nama="kehadiran" \/>/
    );
    expect(PAGE).toMatch(/const STATUS_KEHADIRAN = \["closed", "completed"\];/);
  });

  it("syarat tampil terikat ke tombolnya sendiri (setiap guard diikuti tepat satu tombol sebelum penutup)", () => {
    const guard = [
      ['{event.status === "open" && (', 'handleSetStatus(event, "closed")'],
      ["{STATUS_KEHADIRAN.includes(event.status) && (", "setAttendanceEvent(event)"],
      ["{football && punyaTim(event) && STATUS_JADWAL.includes(event.status) && (", "openMatchesPage(event.id)"],
      ["{bolehTandaiSelesai(event) && (", "handleTandaiSelesai(event)"],
    ];
    for (const [awal, aksi] of guard) {
      const i = CABANG_KELOLA.indexOf(awal);
      expect(i, awal).toBeGreaterThan(0);
      const blok = ambilBlok(CABANG_KELOLA, i);
      expect(tagTombol(blok), awal).toHaveLength(1);
      expect(blok, awal).toContain(aksi);
    }
  });

  it("Hapus memakai ikon-bahaya", () => {
    const hapus = tagTombol(CABANG_KELOLA).find((t) => /handleDeleteEvent/.test(t.tag));
    expect(hapus.tag).toMatch(/className="tombol-ikon ikon-aksi ikon-bahaya"/);
  });
});

describe("EventManagementPage: tombol ikon aksesibel", () => {
  const SEMUA = tagTombol(PAGE).filter((t) => /className="[^"]*\btombol-ikon(-teks)?\b/.test(t.tag));

  it("ada tombol ikon di kartu (minimal 11: 10 kelola + Detail peran lain)", () => {
    expect(SEMUA.length).toBeGreaterThanOrEqual(11);
  });

  it("setiap tombol tombol-ikon / tombol-ikon-teks punya type=button, aria-label, title", () => {
    for (const { tag } of SEMUA) {
      expect(tag, tag).toMatch(/\btype="button"/);
      expect(tag, tag).toMatch(/\baria-label=(\{`[^`]*\$\{event\.judul\}[^`]*`\}|"[^"]+")/);
      expect(tag, tag).toMatch(/\btitle=/);
    }
  });

  it("aria-label setiap tombol kartu memuat judul event", () => {
    for (const { tag } of tagTombol(BLOK_TERNARY)) {
      expect(tag, tag).toMatch(/aria-label=\{`[^`]+\$\{event\.judul\}`\}/);
    }
  });

  it("tombol yang bisa nonaktif punya title alasan", () => {
    const tim = tagTombol(CABANG_KELOLA).find((t) => /disabled=\{!timAktif\}/.test(t.tag));
    expect(tim.tag).toMatch(/belum ada peserta/);
    for (const { tag } of tagTombol(CABANG_KELOLA).filter((t) => /disabled=\{loading\}/.test(t.tag))) {
      expect(tag, tag).toMatch(/title=\{loading \? "Sedang memproses\.\.\." :/);
    }
  });
});

describe("EventManagementPage: Tandai selesai (K4)", () => {
  it("handleTandaiSelesai memakai confirm(teksKonfirmasiSelesai(event)) lalu handleSetStatus(event, \"completed\")", () => {
    expect(PAGE).toMatch(/import \{ alasanTutupKartu, bolehTandaiSelesai, teksKonfirmasiSelesai \} from "\.\/aksiEvent";/);
    const i = PAGE.indexOf("const handleTandaiSelesai = (event) =>");
    expect(i).toBeGreaterThan(0);
    const fn = ambilBlok(PAGE, PAGE.indexOf("{", i));
    expect(fn).toMatch(/if \(!confirm\(teksKonfirmasiSelesai\(event\)\)\) return;/);
    expect(fn).toMatch(/handleSetStatus\(event, "completed"\)/);
    expect(fn.indexOf("confirm(")).toBeLessThan(fn.indexOf('handleSetStatus(event, "completed")'));
  });

  it("handleSetStatus mengirim { status } lewat PUT dan menulis pesan sukses 'ditandai selesai'", () => {
    const i = PAGE.indexOf("const handleSetStatus = async (event, status) =>");
    const fn = ambilBlok(PAGE, PAGE.indexOf("{", i));
    expect(fn).toMatch(/apiJson\(`\/events\/\$\{event\.id\}`, \{ method: "PUT", body: \{ status \} \}\)/);
    expect(fn).toMatch(/status === "completed"\s*\?\s*`Event "\$\{event\.judul\}" ditandai selesai\.`/);
  });

  it("tidak ada pembandingan .role === dan tidak ada warna hex di style={{", () => {
    expect(PAGE).not.toMatch(/\.role\s*===/);
    const styles = PAGE.match(/style=\{\{[^}]*\}\}/g) || [];
    for (const s of styles) expect(s, s).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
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
// Bagian 3: ikon dan CSS
// ===========================================================================
describe("ikonAksi.jsx dan App.css", () => {
  const IKON = hapusKomentar(baca("ikonAksi.jsx"));
  const iMap = IKON.indexOf("const IKON = {");
  const PETA = ambilBlok(IKON, IKON.indexOf("{", iMap));

  it.each(["detail", "peserta", "tim", "pertandingan", "dokumentasi", "gembokBuka", "kehadiran", "selesai", "pensil", "kunci", "sampah"])(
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

  it("bundle CSS memuat .aksi-kartu-event dan .tombol-ikon-teks", () => {
    expect(mCss).not.toBeNull();
    const css = fs.readFileSync(path.join(PUBLIC, "assets", mCss[1]), "utf8");
    expect(css).toContain(".aksi-kartu-event");
    expect(css).toContain(".tombol-ikon-teks");
  });
});
