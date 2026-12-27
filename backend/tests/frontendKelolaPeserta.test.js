/**
 * Halaman Kelola Peserta (rencana docs/rencana/2026-12-25-halaman-kelola-peserta.md), sisi frontend.
 *
 * - Bagian 1: modul murni frontend/src/pesertaEvent.js (urut per posisi, kelompok, opsi ganti posisi, HTM).
 * - Bagian 2: api.js ubahPosisiPeserta dengan fetch tiruan.
 * - Bagian 3: pemeriksaan statis: route /events/:id/peserta, modal lama hilang, kolom staf di cabang kapabilitas,
 *   ganti posisi dikunci setelah tim disimpan, tanpa fetch langsung / warna hex, build di backend/public.
 * Data dummy saja.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  PESAN_TIM_TERSIMPAN,
  URUTAN_POSISI,
  catatanUntukInput,
  kelompokPeserta,
  opsiPosisiPeserta,
  perubahanHtmGantiPosisi,
  urutkanPeserta,
} from "../../frontend/src/pesertaEvent.js";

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

// ===========================================================================
// Bagian 1: modul murni
// ===========================================================================
const ps = (id, nama, posisi, over = {}) => ({ id, posisiUntukEvent: posisi, player: { id: 100 + id, nama }, ...over });

const PESERTA = [
  ps(1, "Zaki Uji", "FW"),
  ps(2, "Budi Uji", "MID"),
  ps(3, "andi Uji", "MID"),
  ps(4, "Candra Uji", "GK"),
  ps(5, "Dodi Uji", "DEF"),
  ps(6, "Eko Uji", null),
  ps(7, "Agus Uji", "DEF"),
];

describe("pesertaEvent: urutkanPeserta", () => {
  it("football: GK, DEF, MID, FW, lalu tanpa posisi; di dalam posisi urut nama (tanpa beda huruf besar)", () => {
    const nama = urutkanPeserta(PESERTA, true).map((p) => p.player.nama);
    expect(nama).toEqual(["Candra Uji", "Agus Uji", "Dodi Uji", "andi Uji", "Budi Uji", "Zaki Uji", "Eko Uji"]);
  });

  it("non-football: urut nama saja", () => {
    const nama = urutkanPeserta(PESERTA, false).map((p) => p.player.nama);
    expect(nama).toEqual(["Agus Uji", "andi Uji", "Budi Uji", "Candra Uji", "Dodi Uji", "Eko Uji", "Zaki Uji"]);
  });

  it("nama sama -> urut id; input tidak diubah; bukan array / null aman", () => {
    const list = [ps(9, "Sama", "MID"), ps(2, "Sama", "MID")];
    const salinan = [...list];
    expect(urutkanPeserta(list, true).map((p) => p.id)).toEqual([2, 9]);
    expect(list).toEqual(salinan);
    expect(urutkanPeserta(null, true)).toEqual([]);
    expect(urutkanPeserta([null, ps(1, "A", "GK")], true)).toHaveLength(1);
  });
});

describe("pesertaEvent: kelompokPeserta", () => {
  it("football: kelompok per posisi berurutan, posisi kosong dilewati, tanpa posisi terakhir (null)", () => {
    const g = kelompokPeserta(PESERTA, true);
    expect(g.map((x) => [x.posisi, x.items.length])).toEqual([
      ["GK", 1],
      ["DEF", 2],
      ["MID", 2],
      ["FW", 1],
      [null, 1],
    ]);
    expect(kelompokPeserta([ps(1, "A", "FW")], true).map((x) => x.posisi)).toEqual(["FW"]);
  });

  it("non-football: satu kelompok; kosong -> []", () => {
    expect(kelompokPeserta(PESERTA, false)).toHaveLength(1);
    expect(kelompokPeserta(PESERTA, false)[0].posisi).toBeNull();
    expect(kelompokPeserta([], false)).toEqual([]);
    expect(kelompokPeserta([], true)).toEqual([]);
  });
});

describe("pesertaEvent: opsiPosisiPeserta", () => {
  const quota = { kuota: { perPosisi: { GK: { sisa: 0 }, DEF: { sisa: 2 }, MID: { sisa: 0 }, FW: { sisa: null } } } };

  it("posisi penuh nonaktif dan diberi label, kecuali posisi sekarang", () => {
    expect(opsiPosisiPeserta(quota, "MID")).toEqual([
      { posisi: "GK", label: "GK (penuh)", disabled: true },
      { posisi: "DEF", label: "DEF", disabled: false },
      { posisi: "MID", label: "MID", disabled: false },
      { posisi: "FW", label: "FW", disabled: false },
    ]);
  });

  it("kuota belum dimuat -> semua bisa dipilih (server yang memutuskan)", () => {
    expect(opsiPosisiPeserta(null, "DEF").every((o) => !o.disabled)).toBe(true);
    expect(opsiPosisiPeserta(null, "DEF").map((o) => o.posisi)).toEqual(URUTAN_POSISI);
  });
});

describe("pesertaEvent: perubahanHtmGantiPosisi", () => {
  const event = { jenis: "football", htm: 65000, htmGk: 35000 };

  it("sudah bayar dan HTM berbeda -> { lama, baru }", () => {
    expect(perubahanHtmGantiPosisi(ps(1, "A", "MID", { sudahBayar: true }), "GK", event)).toEqual({ lama: 65000, baru: 35000 });
    expect(perubahanHtmGantiPosisi(ps(1, "A", "GK", { sudahBayar: true, htmPeserta: 35000 }), "DEF", event)).toEqual({
      lama: 35000,
      baru: 65000,
    });
  });

  it("belum bayar, HTM sama, atau tanpa htmGk -> null", () => {
    expect(perubahanHtmGantiPosisi(ps(1, "A", "MID", { sudahBayar: false }), "GK", event)).toBeNull();
    expect(perubahanHtmGantiPosisi(ps(1, "A", "MID", { sudahBayar: true }), "FW", event)).toBeNull();
    expect(perubahanHtmGantiPosisi(ps(1, "A", "MID", { sudahBayar: true }), "GK", { jenis: "football", htm: 50000 })).toBeNull();
    expect(perubahanHtmGantiPosisi(null, "GK", event)).toBeNull();
  });
});

describe("pesertaEvent: catatanUntukInput", () => {
  it("baris baru (data lama dari textarea) jadi ' / ' agar tidak menempel saat diedit", () => {
    expect(catatanUntukInput("Transfer BCA\nsisa 20rb")).toBe("Transfer BCA / sisa 20rb");
    expect(catatanUntukInput("a\r\n\r\nb")).toBe("a / b");
    expect(catatanUntukInput("tanpa baris baru")).toBe("tanpa baris baru");
    expect(catatanUntukInput(null)).toBe("");
    expect(catatanUntukInput(undefined)).toBe("");
  });
});

// ===========================================================================
// Bagian 2: api.js
// ===========================================================================
function storageTiruan(isi = {}) {
  const map = new Map(Object.entries(isi));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function respons(status, body) {
  const teks = body === undefined ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => JSON.parse(teks),
    text: async () => teks,
    clone() {
      return respons(status, body);
    },
  };
}

describe("api.js: ubahPosisiPeserta", () => {
  let api;
  let fetchMock;

  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("window", {
      sessionStorage: storageTiruan({ authToken: "token-dummy", authUser: JSON.stringify({ id: 1, role: "admin" }) }),
      localStorage: storageTiruan(),
      addEventListener: () => {},
      dispatchEvent: () => true,
    });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    api = await import("../../frontend/src/api.js");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("PUT /events/:id/participants/:pid dengan { posisiUntukEvent }, mengembalikan data", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { id: 9, posisiUntukEvent: "FW" } }));
    const row = await api.ubahPosisiPeserta(3, 9, "FW");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/events\/3\/participants\/9$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ posisiUntukEvent: "FW" });
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token-dummy");
    expect(row).toEqual({ id: 9, posisiUntukEvent: "FW" });
  });

  it("409 dari server diteruskan sebagai galat", async () => {
    fetchMock.mockResolvedValueOnce(respons(409, { error: PESAN_TIM_TERSIMPAN }));
    await expect(api.ubahPosisiPeserta(3, 9, "FW")).rejects.toMatchObject({ status: 409 });
  });
});

// ===========================================================================
// Bagian 3: statis
// ===========================================================================
const KP = hapusKomentar(baca("KelolaPesertaPage.jsx"));
const EM = hapusKomentar(baca("EventManagementPage.jsx"));
const APP = hapusKomentar(baca("App.jsx"));

describe("Statis: halaman sendiri, bukan modal", () => {
  it("route /events/:id/peserta untuk semua peran yang login", () => {
    expect(APP).toMatch(
      /path="\/events\/:id\/peserta"\s*element=\{\s*<ProtectedRoute>\s*<KelolaPesertaPage \/>\s*<\/ProtectedRoute>/
    );
  });

  it("EventManagementPage tidak lagi punya modal peserta; tombol membuka halaman dengan kembaliKe", () => {
    expect(EM).not.toMatch(/showParticipantsModal|handleManageParticipants|PembayaranPeserta|closeParticipantsModal/);
    expect(EM).toMatch(/navigate\(`\/events\/\$\{event\.id\}\/peserta`, \{\s*state: \{ kembaliKe: `\/events\$\{location\.search\}` \},/);
    expect(KP).not.toMatch(/modal-overlay/);
  });

  it("tautan kembali hanya ke /events (dengan filter) dari state", () => {
    expect(KP).toMatch(/\/\^\\\/events\(\\\?\[\^#\]\*\)\?\$\/\.test\(ke\) \? ke : "\/events"/);
  });
});

describe("Statis: ganti posisi dan urutan", () => {
  it("ganti posisi hanya kelolaEvent, dikunci saat tim tersimpan, remount saat posisi server berubah", () => {
    const m = KP.match(/\(bisaKelolaEvent \? \(\s*<PosisiPeserta[\s\S]*?\/>/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/key=\{`\$\{p\.id\}-\$\{p\.posisiUntukEvent \?\? ""\}`\}/);
    expect(m[0]).toMatch(/disabled=\{loading \|\| timTersimpan\}/);
    expect(m[0]).toMatch(/onPindah=\{handleGantiPosisi\}/);
  });

  it("dropdown tidak menyimpan di onChange; simpan lewat tombol Pindah", () => {
    const i = KP.indexOf("function PosisiPeserta(");
    const blok = KP.slice(i, KP.indexOf("function KelolaPesertaPage(", i));
    expect(blok).toMatch(/onChange=\{\(e\) => setPilihan\(e\.target\.value\)\}/);
    expect(blok).toMatch(/\{berubah && \([\s\S]*?onClick=\{\(\) => onPindah\(peserta, pilihan\)\}[\s\S]*?Pindah/);
    expect(blok).toMatch(/opsiPosisiPeserta\(quota, sekarang\)/);
    expect(blok).not.toMatch(/ubahPosisiPeserta/);
  });

  it("catatan memakai catatanUntukInput (awal, pembanding, dan setelah simpan)", () => {
    expect(KP).toMatch(/useState\(\(\) => catatanUntukInput\(participant\.catatan\)\)/);
    expect(KP).toMatch(/const catatanTersimpan = catatanUntukInput\(participant\.catatan\);/);
    expect(KP).toMatch(/setCatatan\(catatanUntukInput\(row\.catatan\)\)/);
  });

  it("galat saat memuat tampil sebagai galat, bukan daftar peserta kosong", () => {
    expect(KP).toMatch(/if \(tidakDitemukan \|\| galatMuat \|\| !event\) \{/);
    const i = KP.indexOf("const data = await ambilDataPeserta(id, ev);");
    expect(i).toBeGreaterThan(-1);
    expect(KP.indexOf("setEvent(ev);", i)).toBeGreaterThan(i);
  });

  it("handleGantiPosisi: konfirmasi HTM, ubahPosisiPeserta lewat api.js, lalu muat ulang semuanya", () => {
    const m = KP.match(/const handleGantiPosisi = async[\s\S]*?\n {2}\};/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/perubahanHtmGantiPosisi\(p, posisiBaru, event\)/);
    expect(m[0]).toMatch(/!confirm\(/);
    expect(m[0]).toMatch(/await ubahPosisiPeserta\(event\.id, p\.id, posisiBaru\)/);
    expect(m[0]).toMatch(/await muatUlang\(\)/);
  });

  it("status tim tersimpan dari getEventTeams (admin, football)", () => {
    expect(KP).toMatch(/cekTim \? getEventTeams\(eventId\)/);
    expect(KP).toMatch(/setTimTersimpan\(Array\.isArray\(tim\) && tim\.length > 0\)/);
  });

  it("daftar peserta dirender dari kelompokPeserta (urut per posisi)", () => {
    expect(KP).toMatch(/const kelompok = kelompokPeserta\(participants, football\);/);
    expect(KP).toMatch(/kelompok\.map\(\(grup\) =>/);
    expect(KP).not.toMatch(/participants\.map\(\(p\) =>/);
  });

  it("kolom HTM dan bayar/catatan di cabang lihatPembayaran; ubah bayar hanya ubahPembayaran; Hapus di cabang kelolaEvent", () => {
    expect(KP).toMatch(/const bisaKelolaEvent = useBisa\(KAP\.KELOLA_EVENT\);/);
    expect(KP).toMatch(/const bisaLihatPembayaran = useBisa\(KAP\.LIHAT_PEMBAYARAN\);/);
    expect(KP).toMatch(/const bisaUbahPembayaran = useBisa\(KAP\.UBAH_PEMBAYARAN\);/);
    expect(KP).toMatch(/\{bisaLihatPembayaran && \(\s*<span className="kp-sel kp-htm"/);
    // Bisa ubah -> PembayaranPeserta (checkbox + catatan tersimpan); hanya lihat -> PembayaranPesertaBaca.
    expect(KP).toMatch(
      /\{bisaLihatPembayaran &&\s*\(bisaUbahPembayaran \? \(\s*<PembayaranPeserta\b[\s\S]*?\) : \(\s*<PembayaranPesertaBaca participant=\{p\} \/>\s*\)\)\}/
    );
    expect(KP.match(/<PembayaranPeserta\b/g)).toHaveLength(1);
    expect(KP).toMatch(/\{bisaKelolaEvent && \(\s*<span className="kp-sel kp-aksi"[\s\S]*?handleRemoveParticipant\(p\)/);
    expect(KP).not.toMatch(/\bisAdmin\b|useIsAdmin/);
  });

  it("PembayaranPesertaBaca hanya-baca: tanpa API ubah pembayaran, checkbox nonaktif", () => {
    const i = KP.indexOf("function PembayaranPesertaBaca(");
    expect(i).toBeGreaterThan(-1);
    const blok = KP.slice(i, KP.indexOf("function PembayaranPeserta(", i));
    expect(blok).toMatch(/readOnly disabled/);
    expect(blok).not.toMatch(/ubahPembayaranPeserta|onChange|<input type="text"/);
  });
});

describe("Statis: aturan proyek", () => {
  it.each(["KelolaPesertaPage.jsx", "pesertaEvent.js"])("%s tanpa fetch langsung, style inline, atau warna hex", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/["'`]\/api\//);
    expect(src).not.toMatch(/style=\{/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("build di backend/public memuat halaman baru", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
    const m = html.match(/assets\/(index-[\w-]+\.js)/);
    expect(m).not.toBeNull();
    const js = fs.readFileSync(path.join(PUBLIC, "assets", m[1]), "utf8");
    expect(js).toContain("/peserta");
    expect(js).toContain(PESAN_TIM_TERSIMPAN);
  });
});
