/**
 * T5 (penguji), sisi frontend rencana docs/rencana/2026-12-31-cek-formulir-usang.md.
 * Tes service/route ada di eventFormulirUsang.test.js.
 *
 * - Bagian 1: fungsi murni aksiEvent.js (galatEventBerubah, eventUntukFormulir, gabungEventTersimpan).
 * - Bagian 2: api.js dengan fetch tiruan (ApiError.code, ubahJumlahTimEvent).
 * - Bagian 3: penjaga statis: setiap PUT /events/:id di frontend/src membawa updatedAtAwal.
 * - Bagian 4: handler formulir, daftar, dan halaman tim diambil dari sumber lalu dijalankan dengan tiruan.
 * - Bagian 5: panduan admin/EO cocok dengan label dan pesan di kode.
 * Data dummy saja; tanpa database.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  KODE_EVENT_BERUBAH,
  aksiKartuEvent,
  eventUntukFormulir,
  gabungEventTersimpan,
  galatEventBerubah,
  kartuHanyaLihat,
} from "../../frontend/src/aksiEvent.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const eventService = require("../services/eventService.js");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = path.join(ROOT, "frontend", "src");
const PANDUAN = path.join(ROOT, "docs", "panduan");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}
const baca = (nama) => hapusKomentar(fs.readFileSync(path.join(SRC, nama), "utf8"));

/** Isi dari karakter pembuka di indeks `buka` sampai pasangannya, sadar string/template. */
function ambilBlok(src, buka) {
  const pembuka = src[buka];
  const penutup = { "{": "}", "(": ")" }[pembuka];
  let depth = 0;
  let kutip = null;
  for (let i = buka; i < src.length; i++) {
    const c = src[i];
    if (kutip) {
      if (c === "\\") i++;
      else if (c === kutip) kutip = null;
    } else if (c === '"' || c === "'" || c === "`") kutip = c;
    else if (c === pembuka) depth++;
    else if (c === penutup && --depth === 0) return src.slice(buka, i + 1);
  }
  throw new Error("blok tidak tertutup");
}

/** Sumber `const nama = (...) => ...;` (badan blok, atau satu pemanggilan fungsi). */
function ambilFungsi(src, nama) {
  const m = new RegExp(`const ${nama} = (?:async )?\\([^)]*\\) =>\\s*`).exec(src);
  if (!m) throw new Error(`fungsi ${nama} tidak ditemukan`);
  const badan = m.index + m[0].length;
  const buka = src[badan] === "{" ? badan : src.indexOf("(", badan);
  return `${src.slice(m.index, buka)}${ambilBlok(src, buka)};`;
}

/** Jalankan fungsi-fungsi dari sumber dengan `lingkup` sebagai variabel luarnya. */
function rakit(src, nama, lingkup) {
  const badan = `${nama.map((n) => ambilFungsi(src, n)).join("\n")}\nreturn { ${nama.join(", ")} };`;
  return new Function(...Object.keys(lingkup), badan)(...Object.values(lingkup));
}

const PAGE = baca("EventManagementPage.jsx");
const iForm = PAGE.indexOf("function EventFormPage(");
const FORM = PAGE.slice(iForm, PAGE.indexOf("\nfunction ", iForm + 1));
const DAFTAR = PAGE.slice(PAGE.indexOf("function EventManagementPage("));
const TIM = baca("EventTeamsPage.jsx");

const LAMA = "2026-12-30T01:02:03.004Z";
const BARU = "2026-12-31T05:06:07.008Z";
const ev = (over = {}) => ({ id: 7, judul: "Event Uji 1", status: "closed", nilaiPoin: 10, updatedAt: LAMA, ...over });
const galat = (status, code, message = "pesan server") => Object.assign(new Error(message), { status, code });
const berubah = () => galat(409, "EVENT_BERUBAH", eventService.MSG_EVENT_BERUBAH);

// ===========================================================================
// Bagian 1: fungsi murni
// ===========================================================================
describe("galatEventBerubah", () => {
  it("kode sama dengan kode server", () => {
    expect(KODE_EVENT_BERUBAH).toBe(eventService.KODE_EVENT_BERUBAH);
  });

  it("409 berkode EVENT_BERUBAH (di code atau data.code) -> true", () => {
    expect(galatEventBerubah(berubah())).toBe(true);
    expect(galatEventBerubah({ status: 409, code: null, data: { code: "EVENT_BERUBAH" } })).toBe(true);
  });

  it.each([
    ["409 tanpa kode", galat(409, null)],
    ["409 kode lain", galat(409, "LAIN")],
    ["400 dengan kode itu", galat(400, "EVENT_BERUBAH")],
    ["status teks", galat("409", "EVENT_BERUBAH")],
    ["galat jaringan", galat(0, "NETWORK")],
    ["Error biasa", new Error("x")],
    ["null", null],
    ["undefined", undefined],
  ])("%s -> false", (_n, err) => {
    expect(galatEventBerubah(err)).toBe(false);
  });
});

describe("eventUntukFormulir", () => {
  it("_count dari participants dan assignments; kolom lain tetap; masukan tidak diubah", () => {
    const data = ev({ participants: [{ id: 1 }, { id: 2 }], assignments: [{ id: 3 }] });
    const salinan = structuredClone(data);
    expect(eventUntukFormulir(data)).toEqual({ ...data, _count: { participants: 2, assignments: 1 } });
    expect(data).toEqual(salinan);
  });

  it.each([
    ["kosong", { participants: [], assignments: [] }],
    ["tidak ada", {}],
    ["bukan array", { participants: null, assignments: "x" }],
  ])("daftar %s -> 0", (_n, over) => {
    expect(eventUntukFormulir(ev(over))._count).toEqual({ participants: 0, assignments: 0 });
  });

  it("data kosong -> null", () => {
    expect(eventUntukFormulir(null)).toBeNull();
    expect(eventUntukFormulir(undefined)).toBeNull();
  });
});

describe("gabungEventTersimpan", () => {
  const baris = ev({ _count: { participants: 4, assignments: 2 }, participants: [{ id: 1 }], jumlahTim: 2 });

  it("kolom respons dan updatedAt baru dipakai; _count dan field daftar dipertahankan; tanpa mutasi", () => {
    const salinan = structuredClone(baris);
    const hasil = gabungEventTersimpan(baris, { id: 7, status: "completed", notes: null, updatedAt: BARU });
    expect(hasil).toEqual({ ...baris, status: "completed", notes: null, updatedAt: BARU });
    expect(baris).toEqual(salinan);
  });

  it("_count di respons tidak menimpa _count baris; dipakai bila baris belum punya", () => {
    const dariServer = { _count: { participants: 0 } };
    expect(gabungEventTersimpan(baris, dariServer)._count).toEqual({ participants: 4, assignments: 2 });
    expect(gabungEventTersimpan(ev(), dariServer)._count).toEqual({ participants: 0 });
  });

  it("salah satu kosong -> baris lama apa adanya", () => {
    expect(gabungEventTersimpan(baris, null)).toBe(baris);
    expect(gabungEventTersimpan(null, ev())).toBeNull();
  });
});

// ===========================================================================
// Bagian 2: api.js
// ===========================================================================
describe("api.js: ApiError.code dan ubahJumlahTimEvent", () => {
  let api;
  let fetchMock;
  const respons = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  beforeEach(async () => {
    vi.resetModules();
    const kosong = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    vi.stubGlobal("window", {
      sessionStorage: kosong,
      localStorage: kosong,
      addEventListener: () => {},
      dispatchEvent: () => true,
    });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    api = await import("../../frontend/src/api.js");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("PUT /events/:id dengan { jumlahTim, updatedAtAwal }", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: ev({ jumlahTim: 3, updatedAt: BARU }) }));
    await expect(api.ubahJumlahTimEvent(7, 3, LAMA)).resolves.toMatchObject({ jumlahTim: 3, updatedAt: BARU });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/events\/7$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ jumlahTim: 3, updatedAtAwal: LAMA });
  });

  it.each(["MSG_EVENT_BERUBAH", "MSG_APLIKASI_LAMA"])("409 %s: code terisi, pesan server utuh, dikenali", async (kunci) => {
    const error = eventService[kunci];
    fetchMock.mockResolvedValueOnce(respons(409, { error, code: "EVENT_BERUBAH" }));
    const err = await api.ubahJumlahTimEvent(7, 3, LAMA).catch((e) => e);
    expect(err).toBeInstanceOf(api.ApiError);
    expect(err).toMatchObject({ status: 409, code: "EVENT_BERUBAH", message: error });
    expect(galatEventBerubah(err)).toBe(true);
  });

  it.each([[{ error: "x" }], [{ error: "x", code: 5 }], [null]])("409 dengan body %j: code null", async (body) => {
    fetchMock.mockResolvedValueOnce(respons(409, body));
    const err = await api.ubahJumlahTimEvent(7, 3, LAMA).catch((e) => e);
    expect(err).toMatchObject({ status: 409, code: null });
    expect(galatEventBerubah(err)).toBe(false);
  });

  it("galat jaringan tetap berkode NETWORK dan bukan event berubah", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await api.ubahJumlahTimEvent(7, 3, LAMA).catch((e) => e);
    expect(err).toMatchObject({ status: 0, code: "NETWORK" });
    expect(galatEventBerubah(err)).toBe(false);
  });
});

// ===========================================================================
// Bagian 3: semua pemanggil PUT /events/:id
// ===========================================================================
const LITERAL_PUT = /["'`]PUT["'`]/g;
const URL_EVENT = /`\/events\/\$\{[^}`]*\}(?:\?[^`]*)?`|["'`]\/events\/["'`]\s*\+/;

/** Pemanggilan API ber-PUT di sumber, plus jumlah literal "PUT" di luar pemanggilan yang dikenali. */
function panggilanPut(src) {
  const blok = [];
  const re = /\b(?:apiJson|apiFetch|apiKirimBiner|fetch)\(/g;
  let m;
  while ((m = re.exec(src))) {
    const b = ambilBlok(src, m.index + m[0].length - 1);
    if (b.match(LITERAL_PUT)) blok.push(b);
  }
  const dalam = blok.reduce((n, b) => n + b.match(LITERAL_PUT).length, 0);
  return {
    event: blok.filter((b) => URL_EVENT.test(b)),
    tanpaUrl: blok.filter((b) => !/["'`]\/\w/.test(b)),
    diLuar: (src.match(LITERAL_PUT) || []).length - dalam,
  };
}

describe("Penjaga: setiap PUT /events/:id membawa updatedAtAwal", () => {
  const files = fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => /\.jsx?$/.test(f));
  const hasil = files.map((f) => ({ f: f.replace(/\\/g, "/"), ...panggilanPut(baca(f)) }));

  it("tepat tiga pemanggil, semuanya dengan pembanding", () => {
    const semua = hasil.flatMap(({ f, event }) => event.map((b) => [f, b]));
    expect(semua.map(([f]) => f).sort()).toEqual(["EventManagementPage.jsx", "EventManagementPage.jsx", "api.js"]);
    for (const [f, b] of semua) expect(b, f).toMatch(/\bupdatedAtAwal\b/);
  });

  // PlayerManagementPage merakit `method` dan `url` di variabel, hanya untuk /players.
  it('tidak ada "PUT" lain yang lolos dari penjaga: dirakit di luar pemanggilan, atau URL-nya dari variabel', () => {
    expect(hasil.filter((h) => h.diLuar !== 0).map((h) => h.f)).toEqual(["PlayerManagementPage.jsx"]);
    expect(baca("PlayerManagementPage.jsx")).not.toMatch(/["'`]\/events/);
    expect(hasil.flatMap((h) => h.tanpaUrl.map((b) => [h.f, b]))).toEqual([]);
  });

  it("kontrol: pemanggil tanpa pembanding tertangkap, sub-route tidak", () => {
    expect(panggilanPut('apiJson(`/events/${id}`, { method: "PUT", body: { judul } })').event).toHaveLength(1);
    expect(panggilanPut('apiJson("/events/" + id, { method: "PUT" })').event).toHaveLength(1);
    expect(panggilanPut('apiJson(`/events/${id}/pot`, { method: "PUT" })').event).toHaveLength(0);
    expect(panggilanPut('apiJson(url, { method: "PUT" })').tanpaUrl).toHaveLength(1);
    expect(panggilanPut('const init = { method: "PUT" }; apiJson(url, init)').diLuar).toBe(1);
  });

  it("ubahJumlahTimEvent hanya dipanggil dengan event?.updatedAt", () => {
    const panggilan = files
      .filter((f) => f !== "api.js")
      .flatMap((f) => baca(f).match(/ubahJumlahTimEvent\([^)]*\)/g) || []);
    expect(panggilan).toEqual(["ubahJumlahTimEvent(id, n, event?.updatedAt)"]);
  });
});

// ===========================================================================
// Bagian 4: perilaku handler
// ===========================================================================
function rakitForm(over = {}) {
  const l = {
    editingEvent: ev(),
    apiJson: vi.fn(async () => ({ data: ev({ updatedAt: BARU }) })),
    getEventDetail: vi.fn(async () => ev({ updatedAt: BARU, participants: [{ id: 1 }], assignments: [] })),
    buildEventPayload: () => ({ judul: "Isian" }),
    validateForm: () => "",
    setujuPenyesuaianPoin: () => true,
    galatEventBerubah,
    eventUntukFormulir,
    kartuHanyaLihat,
    confirm: vi.fn(() => true),
    terpasangRef: { current: true },
    setEventData: vi.fn(),
    setEventBerubah: vi.fn(),
    setMemuatTerbaru: vi.fn(),
    setLoading: vi.fn(),
    setMessage: vi.fn(),
    navigate: vi.fn(),
    onSaved: vi.fn(),
    onDimuatUlang: vi.fn(),
    onKembali: vi.fn(),
    ...over,
  };
  const nama = ["saveEvent", "tampilkanGalatSimpan", "handleMuatTerbaru", "handleSaveAndRandomize", "handleSave"];
  return { l, f: rakit(FORM, nama, l) };
}
const submit = { preventDefault: () => {} };

describe("Formulir: simpan", () => {
  it("edit: PUT dengan updatedAtAwal dari event yang dibuka; onSaved menerima event tersimpan", async () => {
    const { l, f } = rakitForm();
    await f.handleSave(submit);
    expect(l.apiJson.mock.calls).toEqual([["/events/7", { method: "PUT", body: { judul: "Isian", updatedAtAwal: LAMA } }]]);
    expect(l.onSaved).toHaveBeenCalledWith(ev({ updatedAt: BARU }));
  });

  it("event baru: POST tanpa updatedAtAwal", async () => {
    const { l, f } = rakitForm({ editingEvent: null });
    await f.handleSave(submit);
    expect(l.apiJson.mock.calls).toEqual([["/events", { method: "POST", body: { judul: "Isian" } }]]);
  });

  it.each(["handleSave", "handleSaveAndRandomize"])("%s ditolak EVENT_BERUBAH: isian tetap, tidak pindah, tombol muat tampil", async (nama) => {
    const { l, f } = rakitForm({ apiJson: vi.fn().mockRejectedValue(berubah()) });
    await f[nama](submit);
    expect(l.setEventBerubah.mock.calls).toEqual([[true]]);
    expect(l.setMessage).toHaveBeenLastCalledWith(eventService.MSG_EVENT_BERUBAH, true);
    for (const k of ["setEventData", "onSaved", "onDimuatUlang", "onKembali", "navigate", "getEventDetail"]) {
      expect(l[k], k).not.toHaveBeenCalled();
    }
    expect(l.setLoading).toHaveBeenLastCalledWith(false);
  });

  it.each(["handleSave", "handleSaveAndRandomize"])("%s berhasil setelah formulir ditutup: tidak menutup layar lain atau pindah halaman", async (nama) => {
    const { l, f } = rakitForm();
    const p = f[nama](submit);
    l.terpasangRef.current = false;
    await p;
    expect(l.apiJson).toHaveBeenCalledTimes(1);
    expect(l.onSaved).not.toHaveBeenCalled();
    expect(l.navigate).not.toHaveBeenCalled();
  });

  it("Simpan & Drawing tim berhasil: pindah ke halaman tim", async () => {
    const { l, f } = rakitForm();
    await f.handleSaveAndRandomize();
    expect(l.navigate.mock.calls).toEqual([["/events/7/tim"]]);
  });

  it("409 lain: pesan 'Gagal: ...' tanpa tombol muat", async () => {
    const { l, f } = rakitForm({ apiJson: vi.fn().mockRejectedValue(galat(409, null, "Kuota")) });
    await f.handleSave(submit);
    expect(l.setEventBerubah).not.toHaveBeenCalled();
    expect(l.setMessage).toHaveBeenLastCalledWith("Gagal: Kuota", true);
  });

  it("tombol hanya tampil bila eventBerubah, dan tidak pernah disetel kembali ke false", () => {
    expect(FORM).toMatch(
      /\{eventBerubah && \(\s*<button type="button" onClick=\{handleMuatTerbaru\} disabled=\{loading\}[^>]*>\s*\{memuatTerbaru \? "Memuat\.\.\." : "Muat data terbaru"\}/
    );
    expect(FORM.match(/setEventBerubah\([^)]*\)/g)).toEqual(["setEventBerubah(true)"]);
  });
});

describe('Formulir: "Muat data terbaru"', () => {
  it("konfirmasi ditolak: tidak ada permintaan dan tidak ada yang berubah", async () => {
    const { l, f } = rakitForm({ confirm: vi.fn(() => false) });
    await f.handleMuatTerbaru();
    expect(l.confirm).toHaveBeenCalledWith("Isian di formulir akan diganti dengan data terbaru. Lanjutkan?");
    for (const k of ["getEventDetail", "setLoading", "onDimuatUlang", "onKembali"]) expect(l[k], k).not.toHaveBeenCalled();
  });

  it("berhasil: formulir dipasang ulang dengan updatedAt baru dan _count", async () => {
    const { l, f } = rakitForm();
    await f.handleMuatTerbaru();
    expect(l.getEventDetail).toHaveBeenCalledWith(7);
    expect(l.onDimuatUlang.mock.calls[0][0]).toMatchObject({ updatedAt: BARU, _count: { participants: 1, assignments: 0 } });
    expect(l.onKembali).not.toHaveBeenCalled();
  });

  it.each([
    ["Selesai", async () => ev({ status: "completed" }), "Event sudah Selesai; perubahan tidak disimpan."],
    ["404", async () => { throw galat(404, null); }, "Event sudah tidak ada; perubahan tidak disimpan."],
  ])("%s: kembali ke daftar, formulir tidak dibuka lagi", async (_n, getEventDetail, pesan) => {
    const { l, f } = rakitForm({ getEventDetail });
    await f.handleMuatTerbaru();
    expect(l.onKembali.mock.calls).toEqual([[pesan]]);
    expect(l.onDimuatUlang).not.toHaveBeenCalled();
  });

  it.each([
    ["galat jaringan", async () => { throw galat(0, "NETWORK", "Tidak ada koneksi"); }, "Tidak ada koneksi"],
    ["data kosong", async () => null, "Data event kosong."],
  ])("%s: isian tetap, pesan galat, tombol aktif lagi", async (_n, getEventDetail, pesan) => {
    const { l, f } = rakitForm({ getEventDetail });
    await f.handleMuatTerbaru();
    expect(l.setMessage.mock.calls).toEqual([[`Gagal memuat data terbaru: ${pesan}`, true]]);
    for (const k of ["setEventData", "onDimuatUlang", "onKembali"]) expect(l[k], k).not.toHaveBeenCalled();
    expect(l.setLoading).toHaveBeenLastCalledWith(false);
    expect(l.setMemuatTerbaru).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ["berhasil", async () => ev()],
    ["404", async () => { throw galat(404, null); }],
  ])("respons (%s) datang setelah Batal: diabaikan", async (_n, getEventDetail) => {
    const { l, f } = rakitForm({ getEventDetail });
    const p = f.handleMuatTerbaru();
    l.terpasangRef.current = false;
    await p;
    for (const k of ["onDimuatUlang", "onKembali", "setMessage"]) expect(l[k], k).not.toHaveBeenCalled();
  });
});

function rakitDaftar(over = {}) {
  let baris = [ev({ _count: { participants: 3 } }), ev({ id: 8 })];
  const l = {
    editingEvent: ev(),
    apiJson: vi.fn(async () => ({ data: { id: 7, status: "completed", updatedAt: BARU } })),
    fetchEvents: vi.fn(async () => true),
    setEvents: vi.fn((fn) => { baris = fn(baris); }),
    setView: vi.fn(),
    setEditingEvent: vi.fn(),
    setVersiForm: vi.fn(),
    setLoading: vi.fn(),
    setMessage: vi.fn(),
    pesanStatusBerhasil: () => "Berhasil",
    translateError: (t) => t,
    galatEventBerubah,
    gabungEventTersimpan,
    ...over,
  };
  const nama = ["pasangKeDaftar", "tutupFormulir", "handleFormSaved", "handleFormCancel", "handleFormKembali", "handleFormDimuatUlang", "handleSetStatus"];
  return { l, f: rakit(DAFTAR, nama, l), baris: () => baris };
}

describe("Daftar: menutup dan memasang ulang formulir", () => {
  const cekTertutup = (l) => {
    expect(l.setView).toHaveBeenCalledWith("list");
    expect(l.setEditingEvent).toHaveBeenCalledWith(null);
    expect(l.setVersiForm).toHaveBeenCalledWith(0);
    expect(l.fetchEvents).toHaveBeenCalledTimes(1);
  };

  it("Batal menutup formulir dan memuat ulang daftar", () => {
    const { l, f } = rakitDaftar();
    f.handleFormCancel();
    cekTertutup(l);
    expect(FORM).toMatch(
      /<button\s+type="button"\s+onClick=\{onCancel\}\s+disabled=\{loading && !memuatTerbaru\}[^>]*>\s*Batal/
    );
    expect(DAFTAR).toContain("onCancel={handleFormCancel}");
  });

  it("Edit menunggu daftar selesai dimuat ulang", () => {
    expect(DAFTAR).toMatch(/\bedit: \(\) => \{ setEditingEvent\(event\); setView\("form"\); \}/);
    expect(DAFTAR.match(/setEditingEvent\(event\)/g)).toHaveLength(1);
    expect(DAFTAR).toMatch(/susunan=\{aksiKartuEvent\(event, izinKartu, \{ loading, memuatDaftar \}\)\}/);
    const edit = (opsi) => {
      const h = aksiKartuEvent(ev(), {}, opsi);
      return [h.utama, ...h.terlihat, ...h.menu].find((a) => a.kunci === "edit").nonaktif;
    };
    expect([edit({}), edit({ loading: true }), edit({ memuatDaftar: true })]).toEqual([false, true, true]);
  });

  it("kembali karena Selesai/404: pesan galat dan daftar dimuat ulang", () => {
    const { l, f } = rakitDaftar();
    f.handleFormKembali("Event sudah tidak ada");
    expect(l.setMessage).toHaveBeenCalledWith("Event sudah tidak ada", true);
    cekTertutup(l);
    expect(DAFTAR).toContain("onKembali={handleFormKembali}");
  });

  it("data terbaru memasang ulang formulir lewat key", () => {
    const { l, f } = rakitDaftar();
    f.handleFormDimuatUlang(ev({ updatedAt: BARU }));
    expect(l.setEditingEvent).toHaveBeenCalledWith(ev({ updatedAt: BARU }));
    expect(l.setVersiForm.mock.calls[0][0](1)).toBe(2);
    expect(l.setView).not.toHaveBeenCalled();
    expect(DAFTAR).toContain('key={`${editingEvent?.id ?? "baru"}-${versiForm}`}');
    expect(DAFTAR).toContain("onDimuatUlang={handleFormDimuatUlang}");
  });

  it("simpan edit: baris langsung memakai updatedAt baru, _count dan baris lain tetap", () => {
    const { l, f, baris } = rakitDaftar();
    f.handleFormSaved(ev({ judul: "Baru", updatedAt: BARU }));
    expect(baris()).toEqual([ev({ judul: "Baru", updatedAt: BARU, _count: { participants: 3 } }), ev({ id: 8 })]);
    cekTertutup(l);
  });
});

describe("Daftar: handleSetStatus", () => {
  it("mengirim pembanding baris itu dan langsung memasang updatedAt baru sebelum daftar selesai dimuat", async () => {
    const { l, f, baris } = rakitDaftar({ fetchEvents: vi.fn(() => new Promise(() => {})) });
    await expect(f.handleSetStatus(ev(), "completed")).resolves.toBe("");
    expect(l.apiJson.mock.calls).toEqual([["/events/7", { method: "PUT", body: { status: "completed", updatedAtAwal: LAMA } }]]);
    expect(baris()[0]).toMatchObject({ status: "completed", updatedAt: BARU, _count: { participants: 3 } });
  });

  it.each([
    [true, "Event sudah diubah sejak halaman dibuka. Daftar sudah dimuat ulang; periksa lalu coba lagi."],
    [false, "Event sudah diubah sejak halaman dibuka, tetapi daftar gagal dimuat ulang. Muat ulang halaman lalu coba lagi."],
    [null, "Event sudah diubah sejak halaman dibuka. Tunggu daftar selesai dimuat, periksa, lalu coba lagi."],
  ])("EVENT_BERUBAH, fetchEvents -> %s: pesan sesuai, baris tidak diubah", async (ok, pesan) => {
    const { l, f } = rakitDaftar({ apiJson: vi.fn().mockRejectedValue(berubah()), fetchEvents: vi.fn(async () => ok) });
    await expect(f.handleSetStatus(ev(), "closed")).resolves.toBe(pesan);
    expect(l.fetchEvents).toHaveBeenCalledTimes(1);
    expect(l.setEvents).not.toHaveBeenCalled();
    expect(l.setMessage).toHaveBeenLastCalledWith(pesan, true);
    expect(l.setLoading).toHaveBeenLastCalledWith(false);
  });

  it("409 lain: 'Gagal: ...' tanpa memuat ulang daftar", async () => {
    const { l, f } = rakitDaftar({ apiJson: vi.fn().mockRejectedValue(galat(409, null, "Terkunci")) });
    await expect(f.handleSetStatus(ev(), "open")).resolves.toBe("Gagal: Terkunci");
    expect(l.fetchEvents).not.toHaveBeenCalled();
  });
});

/** Badan `const nama = useCallback(async () => {...}` dijalankan dengan tiruan. */
function rakitCallback(src, nama, lingkup) {
  const awal = `const ${nama} = useCallback(async () => `;
  const i = src.indexOf(awal);
  if (i < 0) throw new Error(`${nama} tidak ditemukan`);
  const badan = ambilBlok(src, i + awal.length);
  return new Function(...Object.keys(lingkup), `return async () => ${badan};`)(...Object.values(lingkup));
}

describe("Daftar: fetchEvents mengembalikan true/false/null", () => {
  function rakitFetch({ halaman = 1 } = {}) {
    const antre = [];
    const s = { memuat: false, events: "awal", error: "" };
    const l = {
      permintaanRef: { current: 0 },
      abortRef: { current: null },
      filter: {},
      halaman,
      PER_HALAMAN: 20,
      cariEvent: vi.fn((_f, { signal }) => new Promise((resolve, reject) => antre.push({ resolve, reject, signal }))),
      tulisUrl: vi.fn(),
      setMemuatDaftar: (v) => { s.memuat = v; },
      setEvents: (v) => { s.events = v; },
      setTotalEvent: () => {},
      setErrorDaftar: (v) => { s.error = v; },
    };
    return { l, s, antre, fetchEvents: rakitCallback(DAFTAR, "fetchEvents", l) };
  }
  const isi = { events: [ev()], pagination: { total: 1 } };

  it("berhasil -> true, daftar terpasang, memuatDaftar mati", async () => {
    const { s, antre, fetchEvents } = rakitFetch();
    const p = fetchEvents();
    expect(s.memuat).toBe(true);
    antre[0].resolve(isi);
    await expect(p).resolves.toBe(true);
    expect(s).toEqual({ memuat: false, events: [ev()], error: "" });
  });

  it("gagal -> false, memuatDaftar tetap dimatikan", async () => {
    const { s, antre, fetchEvents } = rakitFetch();
    const p = fetchEvents();
    antre[0].reject(galat(0, "NETWORK", "Putus"));
    await expect(p).resolves.toBe(false);
    expect(s).toEqual({ memuat: false, events: [], error: "Gagal memuat event. Putus" });
  });

  it.each(["resolve", "reject"])("digantikan (yang lama %s) -> null; memuatDaftar baru mati setelah yang terakhir gagal", async (cara) => {
    const { s, antre, fetchEvents } = rakitFetch();
    const lama = fetchEvents();
    const baru = fetchEvents();
    expect(antre[0].signal.aborted).toBe(true);
    antre[0][cara](cara === "resolve" ? isi : Object.assign(new Error("batal"), { name: "AbortError" }));
    await expect(lama).resolves.toBeNull();
    expect(s).toEqual({ memuat: true, events: "awal", error: "" });
    antre[1].reject(galat(500, null, "Rusak"));
    await expect(baru).resolves.toBe(false);
    expect(s.memuat).toBe(false);
  });

  it("halaman di luar jangkauan -> null dan dialihkan ke halaman terakhir", async () => {
    const { l, s, antre, fetchEvents } = rakitFetch({ halaman: 3 });
    const p = fetchEvents();
    antre[0].resolve({ events: [], pagination: { total: 21 } });
    await expect(p).resolves.toBeNull();
    expect(l.tulisUrl).toHaveBeenCalledWith({}, 2, { replace: true });
    expect(s.events).toBe("awal");
  });
});

describe("Halaman tim: load mengembalikan event atau null", () => {
  const rakitLoad = (apiJson) => {
    const l = { id: "7", apiJson, getEventTeams: async () => [], ambilJumlahPertandingan: async () => 0 };
    for (const k of ["setLoading", "setLoadError", "setNotFound", "setEvent", "setSaved", "setJumlahPertandingan", "setPertandinganGagal"]) l[k] = vi.fn();
    return { l, load: rakitCallback(TIM, "load", l) };
  };

  it("berhasil -> event yang dipasang", async () => {
    const { l, load } = rakitLoad(async () => ({ data: ev() }));
    await expect(load()).resolves.toEqual(ev());
    expect(l.setEvent).toHaveBeenCalledWith(ev());
  });

  it.each([[404, "setNotFound"], [500, "setLoadError"]])("galat %s -> null, event lama dipertahankan", async (status, penanda) => {
    const { l, load } = rakitLoad(async () => { throw galat(status, null, "x"); });
    await expect(load()).resolves.toBeNull();
    expect(l.setEvent).not.toHaveBeenCalled();
    expect(l[penanda]).toHaveBeenCalledTimes(2);
    expect(l.setLoading).toHaveBeenLastCalledWith(false);
  });
});

describe("Halaman tim: handleSimpanJumlahTim", () => {
  function rakitTim(over = {}) {
    let event = ev({ jumlahTim: 2, participants: [{ id: 1 }] });
    const l = {
      id: "7",
      event,
      jumlahTimInput: "3",
      preview: null,
      MIN_JUMLAH_TIM: 2,
      MAX_JUMLAH_TIM: 10,
      sekali: (fn) => fn(),
      ubahJumlahTimEvent: vi.fn(async () => ev({ jumlahTim: 3, updatedAt: BARU })),
      apiJson: vi.fn(async () => ({ data: ev({ jumlahTim: 3, updatedAt: BARU, participants: [] }) })),
      load: vi.fn(async () => ev({ jumlahTim: 4, updatedAt: BARU })),
      setEvent: vi.fn((fn) => { event = fn(event); }),
      setJumlahTimInput: vi.fn(),
      setSavingJumlahTim: vi.fn(),
      setAcakKe: vi.fn(),
      resetAcakKe: () => 0,
      setPreview: vi.fn(),
      setKunciPreview: vi.fn(),
      setMessage: vi.fn(),
      setError: vi.fn(),
      galatEventBerubah,
      gabungEventTersimpan,
      ...over,
    };
    return { l, f: rakit(TIM, ["handleSimpanJumlahTim"], l), event: () => event };
  }

  it("mengirim updatedAt event di halaman dan memakai event hasil muat ulang", async () => {
    const { l, f, event } = rakitTim();
    await f.handleSimpanJumlahTim();
    expect(l.ubahJumlahTimEvent).toHaveBeenCalledWith("7", 3, LAMA);
    expect(event()).toEqual(ev({ jumlahTim: 3, updatedAt: BARU, participants: [] }));
    expect(l.setJumlahTimInput).toHaveBeenCalledWith(null);
  });

  it("muat ulang gagal: updatedAt dari respons PUT dipakai, peserta dipertahankan", async () => {
    const { f, event } = rakitTim({ apiJson: vi.fn().mockRejectedValue(galat(0, "NETWORK")) });
    await f.handleSimpanJumlahTim();
    expect(event()).toEqual(ev({ jumlahTim: 3, updatedAt: BARU, participants: [{ id: 1 }] }));
  });

  it("EVENT_BERUBAH, nilai tersimpan sudah sama: isian dikosongkan, pesan biasa tanpa galat", async () => {
    const { l, f } = rakitTim({
      ubahJumlahTimEvent: vi.fn().mockRejectedValue(berubah()),
      load: vi.fn(async () => ev({ jumlahTim: 3, updatedAt: BARU })),
    });
    await f.handleSimpanJumlahTim();
    expect(l.setJumlahTimInput.mock.calls).toEqual([[null]]);
    expect(l.setMessage).toHaveBeenLastCalledWith("Event sudah diubah sejak halaman dibuka. Jumlah tim tersimpan sudah 3, sesuai isian Anda.");
    expect(l.setError.mock.calls).toEqual([[""]]);
    expect(l.setSavingJumlahTim).toHaveBeenLastCalledWith(false);
  });

  it("EVENT_BERUBAH, muat ulang gagal (null): isian tetap, pesan tidak mengaku sudah dimuat ulang", async () => {
    const { l, f } = rakitTim({ ubahJumlahTimEvent: vi.fn().mockRejectedValue(berubah()), load: vi.fn(async () => null) });
    await f.handleSimpanJumlahTim();
    expect(l.setJumlahTimInput).not.toHaveBeenCalled();
    expect(l.setError).toHaveBeenLastCalledWith("Event sudah diubah sejak halaman dibuka. Isian Anda (3) belum disimpan; periksa lalu coba lagi.");
    expect(l.setSavingJumlahTim).toHaveBeenLastCalledWith(false);
  });

  it("EVENT_BERUBAH: halaman dimuat ulang, isian tetap, pesan menyebut nilai tersimpan dan isian", async () => {
    const { l, f } = rakitTim({ ubahJumlahTimEvent: vi.fn().mockRejectedValue(berubah()) });
    await f.handleSimpanJumlahTim();
    expect(l.load).toHaveBeenCalledTimes(1);
    expect(l.setJumlahTimInput).not.toHaveBeenCalled();
    expect(l.setError).toHaveBeenLastCalledWith(
      "Event sudah diubah sejak halaman dibuka. Jumlah tim tersimpan sekarang 4; isian Anda (3) belum disimpan. Tekan Simpan bila tetap ingin menggantinya."
    );
    expect(l.setSavingJumlahTim).toHaveBeenLastCalledWith(false);
  });

  it("galat lain: tidak memuat ulang", async () => {
    const { l, f } = rakitTim({ ubahJumlahTimEvent: vi.fn().mockRejectedValue(galat(409, null, "Kuota")) });
    await f.handleSimpanJumlahTim();
    expect(l.load).not.toHaveBeenCalled();
    expect(l.setError).toHaveBeenLastCalledWith("Gagal menyimpan jumlah tim: Kuota");
  });
});

// ===========================================================================
// Bagian 5: panduan
// ===========================================================================
it('frasa "diubah orang lain" tidak ada di teks UI, pesan server, atau panduan (bisa jadi pengguna itu sendiri)', () => {
  const sumber = [
    ...fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => /\.jsx?$/.test(f)).map((f) => [f, baca(f)]),
    ...fs.readdirSync(PANDUAN).filter((f) => f.endsWith(".html")).map((f) => [f, fs.readFileSync(path.join(PANDUAN, f), "utf8")]),
    ["pesan server", `${eventService.MSG_EVENT_BERUBAH} ${eventService.MSG_APLIKASI_LAMA}`],
  ];
  expect(sumber.length).toBeGreaterThan(20);
  expect(sumber.filter(([, isi]) => /diubah\s+orang\s+lain/i.test(isi)).map(([f]) => f)).toEqual([]);
});

describe.each(["panduan-admin.html", "panduan-eo.html"])("%s cocok dengan kode", (nama) => {
  const html = fs.readFileSync(path.join(PANDUAN, nama), "utf8");
  const tip = html.match(/<div class="tip w"><b>Muncul pesan "([^"]+)"\?<\/b>([\s\S]*?)<\/div>/);
  const tip2 = html.match(/<b>Pesan yang sama dari tombol di kartu atau "Jumlah tim"<\/b>([\s\S]*?)<\/div>/);

  it("pesan yang dikutip adalah awal pesan server", () => {
    expect(tip).not.toBeNull();
    expect(eventService.MSG_EVENT_BERUBAH.startsWith(tip[1])).toBe(true);
    expect(tip2[1]).toContain('"Aplikasi ini versi lama"');
    expect(eventService.MSG_APLIKASI_LAMA.startsWith("Aplikasi ini versi lama")).toBe(true);
  });

  it("tombol yang dikutip ada di formulir", () => {
    const label = tip[2].match(/tekan "(Muat[^"]*)"/);
    expect(label?.[1]).toBe("Muat data terbaru");
    expect(FORM).toContain(`: "${label[1]}"}`);
    expect(tip[2]).toContain('tekan "Simpan"');
    expect(tip[2]).toContain("Bila event ternyata sudah Selesai, Anda dibawa kembali ke daftar event");
  });

  it("tombol kartu dan jumlah tim yang dikutip ada di kode; Ubah status hanya untuk admin", () => {
    const labelKartu = ["open", "closed"].flatMap((status) => {
      const h = aksiKartuEvent(ev({ status, tglEvent: LAMA, _count: { participants: 1, assignments: 0 } }), {});
      return [h.utama, ...h.terlihat, ...h.menu].map((a) => a.label);
    });
    for (const label of ["Buka pendaftaran", "Tutup pendaftaran", "Tandai selesai"]) {
      expect(tip2[1]).toContain(`"${label}"`);
      expect(labelKartu).toContain(label);
    }
    expect(tip2[1].includes('"Ubah status"')).toBe(nama === "panduan-admin.html");
    expect(TIM).toContain('<label htmlFor="jumlah-tim-drawing">Jumlah tim</label>');
    expect(TIM).toContain('{savingJumlahTim ? "Menyimpan..." : "Simpan"}');
  });
});
