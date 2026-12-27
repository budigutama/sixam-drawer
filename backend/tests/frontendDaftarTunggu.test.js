/**
 * T1 + T3 (rencana docs/rencana/2026-12-22-cari-pemain-dan-daftar-tunggu.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendKeuangan.test.js):
 * - Bagian 1: modul murni frontend/src/cariPemain.js dan frontend/src/daftarTunggu.js.
 * - Bagian 2: api.js dengan fetch tiruan (path, method, body daftar tunggu).
 * - Bagian 3: pemeriksaan statis JSX (combobox ARIA, bagian kelola di cabang bisaKelolaEvent, tanpa fetch langsung,
 *   tanpa warna hex) dan build di backend/public.
 * Data dummy saja ("Pemain Uji A", "José Contoh").
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  MAKS_HASIL_CARI,
  cariPemain,
  idPemainBelumTerverifikasi,
  indeksBerikut,
  infoPemain,
  kandidatPemain,
  labelAntrePemain,
} from "../../frontend/src/cariPemain.js";
import {
  LABEL_AKSI_TAMBAH,
  aksiTambahAdmin,
  entriPemain,
  gabungEventSaya,
  jumlahAntre,
  labelDaftarTunggu,
  posisiBerkuota,
  slotPenuh,
  teksDaftarTungguSaya,
  urutkanDaftarTunggu,
} from "../../frontend/src/daftarTunggu.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

// ===========================================================================
// Bagian 1: modul murni
// ===========================================================================
const PEMAIN = [
  { id: 1, nama: "Pemain Uji A", posisiDefault: "MID", skillPot: 2, isActive: true },
  { id: 2, nama: "José Contoh", posisiDefault: "DEF", skillPot: 1, isActive: true },
  { id: 3, nama: "Pemain Nonaktif", posisiDefault: "FW", skillPot: 3, isActive: false },
  { id: 4, nama: "Pemain Baru", posisiDefault: "GK", skillPot: 4, isActive: true },
  { id: 5, nama: "Pemain Antre", posisiDefault: "MID", skillPot: 2, isActive: true },
];
const ids = (arr) => arr.map((p) => p.id);

describe("cariPemain: kandidat", () => {
  it("hanya pemain aktif, bukan peserta, dan bukan yang belum terverifikasi", () => {
    const hasil = kandidatPemain(PEMAIN, {
      peserta: [{ id: 90, playerId: 1, player: { id: 1, nama: "Pemain Uji A" } }],
      belumTerverifikasi: new Set([4]),
    });
    expect(ids(hasil)).toEqual([2, 5]);
  });

  it("peserta dikenali dari playerId atau player.id", () => {
    expect(ids(kandidatPemain(PEMAIN, { peserta: [{ player: { id: 2 } }] }))).toEqual([1, 4, 5]);
  });

  it("pemain di daftar tunggu tetap tampil dengan entri antre", () => {
    const hasil = kandidatPemain(PEMAIN, {
      daftarTunggu: [{ id: 77, urutan: 2, posisi: "MID", player: { id: 5, nama: "Pemain Antre" } }],
    });
    const antre = hasil.find((p) => p.id === 5);
    expect(antre.antre).toEqual({ id: 77, urutan: 2, posisi: "MID" });
    expect(hasil.find((p) => p.id === 1).antre).toBeNull();
    expect(labelAntrePemain(antre.antre)).toBe("di daftar tunggu #2 (MID)");
    expect(labelAntrePemain({ urutan: 1, posisi: null })).toBe("di daftar tunggu #1");
    expect(labelAntrePemain(null)).toBe("");
  });

  it("null-safe dan tidak memutasi masukan", () => {
    expect(kandidatPemain(null)).toEqual([]);
    const salinan = JSON.parse(JSON.stringify(PEMAIN));
    kandidatPemain(PEMAIN, { peserta: [{ playerId: 1 }] });
    expect(PEMAIN).toEqual(salinan);
  });

  it("id pemain belum terverifikasi dari daftar user admin", () => {
    const set = idPemainBelumTerverifikasi([
      { id: 1, daftarMandiri: true, disetujuiPada: null, playerId: 4 },
      { id: 2, daftarMandiri: true, disetujuiPada: "2026-12-20T00:00:00Z", playerId: 2 },
      { id: 3, daftarMandiri: false, disetujuiPada: null, playerId: 1 },
      { id: 4, daftarMandiri: true, disetujuiPada: null, player: { id: 5 } },
      { id: 5, daftarMandiri: true, disetujuiPada: null, playerId: null },
      null,
    ]);
    expect([...set].sort()).toEqual([4, 5]);
    expect(idPemainBelumTerverifikasi(undefined).size).toBe(0);
  });
});

describe("cariPemain: pencocokan nama", () => {
  it("sebagian nama, tidak peka huruf besar/kecil dan aksen", () => {
    expect(ids(cariPemain(PEMAIN, "UJI"))).toEqual([1]);
    expect(ids(cariPemain(PEMAIN, "jose"))).toEqual([2]);
    expect(ids(cariPemain(PEMAIN, "contoh"))).toEqual([2]);
    expect(ids(cariPemain(PEMAIN, "pemain"))).toEqual([1, 3, 4, 5]);
  });

  it("kunci kosong -> semua, tidak cocok -> kosong", () => {
    expect(ids(cariPemain(PEMAIN, "  "))).toEqual([1, 2, 3, 4, 5]);
    expect(cariPemain(PEMAIN, "zzz")).toEqual([]);
    expect(cariPemain(null, "a")).toEqual([]);
  });

  it("info pemain dan batas hasil", () => {
    expect(infoPemain(PEMAIN[0])).toBe("MID - Pot 2");
    expect(infoPemain({})).toBe("");
    expect(MAKS_HASIL_CARI).toBeGreaterThan(0);
  });

  it("indeks panah atas/bawah berputar di ujung", () => {
    expect(indeksBerikut(-1, 3, 1)).toBe(0);
    expect(indeksBerikut(-1, 3, -1)).toBe(2);
    expect(indeksBerikut(0, 3, 1)).toBe(1);
    expect(indeksBerikut(2, 3, 1)).toBe(0);
    expect(indeksBerikut(0, 3, -1)).toBe(2);
    expect(indeksBerikut(5, 3, 1)).toBe(0);
    expect(indeksBerikut(0, 0, 1)).toBe(-1);
  });
});

const QUOTA_FOOTBALL = {
  kuota: {
    perPosisi: {
      GK: { kuota: 2, terisi: 2, sisa: 0 },
      DEF: { kuota: 8, terisi: 5, sisa: 3 },
      MID: { kuota: 8, terisi: 8, sisa: 0 },
      FW: { kuota: 0, terisi: 0, sisa: 0 },
    },
  },
  daftarTunggu: { total: 3, perPosisi: { GK: 1, DEF: 0, MID: 2, FW: 0 } },
};
const QUOTA_NON_FOOTBALL = { kuota: { total: 10, terisi: 10, sisa: 0, perPosisi: null }, daftarTunggu: { total: 4, perPosisi: null } };
const QUOTA_TANPA_BATAS = { kuota: { total: null, terisi: 30, sisa: null, perPosisi: null } };

describe("daftarTunggu: kuota dan label", () => {
  it("slotPenuh per posisi (football) dan per event (non-football)", () => {
    expect(slotPenuh(QUOTA_FOOTBALL, "GK")).toBe(true);
    expect(slotPenuh(QUOTA_FOOTBALL, "DEF")).toBe(false);
    expect(slotPenuh(QUOTA_NON_FOOTBALL)).toBe(true);
    expect(slotPenuh(QUOTA_TANPA_BATAS)).toBe(false);
    expect(slotPenuh(null, "GK")).toBe(false);
  });

  it("posisiBerkuota: posisi berkuota 0 tidak bisa dipilih", () => {
    expect(posisiBerkuota(QUOTA_FOOTBALL, "MID")).toBe(true);
    expect(posisiBerkuota(QUOTA_FOOTBALL, "FW")).toBe(false);
    expect(posisiBerkuota(QUOTA_NON_FOOTBALL, "MID")).toBe(false);
  });

  it("jumlahAntre per posisi atau total", () => {
    expect(jumlahAntre(QUOTA_FOOTBALL, "MID")).toBe(2);
    expect(jumlahAntre(QUOTA_NON_FOOTBALL)).toBe(4);
    expect(jumlahAntre(QUOTA_TANPA_BATAS, "GK")).toBe(0);
  });

  it("teks dan label", () => {
    expect(labelDaftarTunggu(2)).toBe("Daftar tunggu #2");
    expect(teksDaftarTungguSaya({ urutan: 2, posisi: "MID" })).toBe("Anda di daftar tunggu urutan ke-2 (MID)");
    expect(teksDaftarTungguSaya({ urutan: 1, posisi: null })).toBe("Anda di daftar tunggu urutan ke-1");
    expect(teksDaftarTungguSaya(null)).toBe("");
  });

  it("urutkan posisi GK, DEF, MID, FW lalu urutan; entri per pemain", () => {
    const daftar = [
      { id: 1, urutan: 2, posisi: "MID", player: { id: 10 } },
      { id: 2, urutan: 1, posisi: "FW", player: { id: 11 } },
      { id: 3, urutan: 1, posisi: "MID", player: { id: 12 } },
      { id: 4, urutan: 1, posisi: "GK", player: { id: 13 } },
    ];
    expect(urutkanDaftarTunggu(daftar).map((e) => e.id)).toEqual([4, 3, 1, 2]);
    expect(daftar.map((e) => e.id)).toEqual([1, 2, 3, 4]);
    expect(entriPemain(daftar, "12").id).toBe(3);
    expect(entriPemain(daftar, 99)).toBeNull();
    expect(entriPemain(daftar, "")).toBeNull();
    expect(urutkanDaftarTunggu(null)).toEqual([]);
  });
});

describe("daftarTunggu: aksi tombol tambah admin", () => {
  const antreMid = { id: 7, urutan: 1, posisi: "MID" };
  it("slot ada -> Tambah; penuh -> daftar tunggu", () => {
    expect(aksiTambahAdmin({ quota: QUOTA_FOOTBALL, football: true, posisi: "DEF", antre: null })).toBe("tambah");
    expect(aksiTambahAdmin({ quota: QUOTA_FOOTBALL, football: true, posisi: "GK", antre: null })).toBe("tunggu");
    expect(aksiTambahAdmin({ quota: QUOTA_NON_FOOTBALL, football: false, antre: null })).toBe("tunggu");
    expect(aksiTambahAdmin({ quota: QUOTA_TANPA_BATAS, football: false, antre: null })).toBe("tambah");
  });

  it("pemain di daftar tunggu: jadikan peserta bila posisi sama dan ada slot", () => {
    const q = { kuota: { perPosisi: { MID: { kuota: 8, terisi: 7, sisa: 1 }, DEF: { kuota: 8, terisi: 7, sisa: 1 } } } };
    expect(aksiTambahAdmin({ quota: q, football: true, posisi: "MID", antre: antreMid })).toBe("jadikan");
    expect(aksiTambahAdmin({ quota: q, football: true, posisi: "DEF", antre: antreMid })).toBe("tambah");
    expect(aksiTambahAdmin({ quota: QUOTA_FOOTBALL, football: true, posisi: "MID", antre: antreMid })).toBe("sudah-antre");
  });

  it("label tombol", () => {
    expect(LABEL_AKSI_TAMBAH.tambah).toBe("Tambah");
    expect(LABEL_AKSI_TAMBAH.tunggu).toBe("Masukkan ke daftar tunggu");
  });
});

describe("daftarTunggu: event saya berikutnya (Beranda)", () => {
  const AWAL = Date.parse("2026-12-22T00:00:00+07:00");
  it("gabung event terdaftar dan event yang ditunggu, urut tanggal, tanpa yang lewat/draft/selesai", () => {
    const events = [
      { eventId: 1, judul: "Event Uji 1", tglEvent: "2026-12-28T07:00:00+07:00", status: "open" },
      { eventId: 2, judul: "Event Lama", tglEvent: "2026-12-01T07:00:00+07:00", status: "closed" },
      { eventId: 3, judul: "Event Selesai", tglEvent: "2026-12-29T07:00:00+07:00", status: "completed" },
    ];
    const tunggu = [
      { eventId: 4, judul: "Event Uji 4", tglEvent: "2026-12-24T07:00:00+07:00", status: "open", posisi: "MID", urutan: 2 },
      { eventId: 1, judul: "Event Uji 1", tglEvent: "2026-12-28T07:00:00+07:00", status: "open", posisi: "GK", urutan: 1 },
      { eventId: 5, judul: "Event Draft", tglEvent: "2026-12-30T07:00:00+07:00", status: "draft", posisi: null, urutan: 1 },
    ];
    const hasil = gabungEventSaya(events, tunggu, AWAL);
    expect(hasil.map((e) => [e.eventId, e.menunggu])).toEqual([
      [4, true],
      [1, false],
    ]);
    expect(hasil[0].urutan).toBe(2);
  });

  it("null-safe", () => {
    expect(gabungEventSaya(undefined, null, AWAL)).toEqual([]);
  });
});

// ===========================================================================
// Bagian 2: api.js dengan fetch tiruan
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
    clone() {
      return respons(status, body);
    },
  };
}

describe("api.js: daftar tunggu", () => {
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

  const panggilan = (i = 0) => {
    const [url, init] = fetchMock.mock.calls[i];
    return {
      url: String(url),
      method: init?.method || "GET",
      body: init?.body ? JSON.parse(init.body) : undefined,
      auth: new Headers(init?.headers).get("Authorization"),
    };
  };

  const ENTRI = { id: 7, urutan: 1, posisi: "MID", player: { id: 5, nama: "Pemain Antre" }, didaftarkanOleh: "self" };

  it("getDaftarTunggu: GET /events/:id/daftar-tunggu, buka { data }", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: [ENTRI] }));
    expect(await api.getDaftarTunggu(3)).toEqual([ENTRI]);
    expect(panggilan(0)).toMatchObject({ method: "GET", auth: "Bearer token-dummy" });
    expect(panggilan(0).url).toMatch(/\/events\/3\/daftar-tunggu$/);
  });

  it("getDaftarTunggu: data bukan larik -> []", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: null }));
    expect(await api.getDaftarTunggu(3)).toEqual([]);
  });

  it("masukDaftarTunggu: POST dengan posisi (football) atau body kosong", async () => {
    fetchMock.mockResolvedValueOnce(respons(201, { data: ENTRI }));
    expect(await api.masukDaftarTunggu(3, "MID")).toEqual(ENTRI);
    expect(panggilan(0)).toMatchObject({ method: "POST", body: { posisi: "MID" } });
    expect(panggilan(0).url).toMatch(/\/events\/3\/daftar-tunggu$/);

    fetchMock.mockResolvedValueOnce(respons(201, { data: { ...ENTRI, posisi: null } }));
    await api.masukDaftarTunggu(4);
    expect(panggilan(1)).toMatchObject({ method: "POST", body: {} });
  });

  it("masukDaftarTunggu: 409 dilempar dengan pesan server", async () => {
    fetchMock.mockResolvedValueOnce(
      respons(409, { error: "Masih ada slot untuk posisi ini; silakan daftar biasa." })
    );
    await expect(api.masukDaftarTunggu(3, "DEF")).rejects.toThrow(/Masih ada slot/);
  });

  it("keluarDaftarTunggu: DELETE /events/:id/daftar-tunggu", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { success: true } }));
    expect(await api.keluarDaftarTunggu(3)).toEqual({ success: true });
    expect(panggilan(0).method).toBe("DELETE");
    expect(panggilan(0).url).toMatch(/\/events\/3\/daftar-tunggu$/);
  });

  it("tambahDaftarTungguAdmin: POST /daftar-tunggu/admin { playerId, posisi? }", async () => {
    fetchMock.mockResolvedValueOnce(respons(201, { data: ENTRI }));
    expect(await api.tambahDaftarTungguAdmin(3, "5", "MID")).toEqual(ENTRI);
    expect(panggilan(0)).toMatchObject({ method: "POST", body: { playerId: 5, posisi: "MID" } });
    expect(panggilan(0).url).toMatch(/\/events\/3\/daftar-tunggu\/admin$/);

    fetchMock.mockResolvedValueOnce(respons(201, { data: ENTRI }));
    await api.tambahDaftarTungguAdmin(4, 6);
    expect(panggilan(1).body).toEqual({ playerId: 6 });
  });

  it("hapusDaftarTunggu: DELETE /daftar-tunggu/:entriId", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { success: true } }));
    await api.hapusDaftarTunggu(3, 7);
    expect(panggilan(0).method).toBe("DELETE");
    expect(panggilan(0).url).toMatch(/\/events\/3\/daftar-tunggu\/7$/);
  });

  it("jadikanPesertaDariDaftarTunggu: POST /daftar-tunggu/:entriId/jadikan-peserta", async () => {
    const peserta = { id: 90, playerId: 5, posisiUntukEvent: "MID", dariDaftarTunggu: true };
    fetchMock.mockResolvedValueOnce(respons(201, { data: peserta }));
    expect(await api.jadikanPesertaDariDaftarTunggu(3, 7)).toEqual(peserta);
    expect(panggilan(0).method).toBe("POST");
    expect(panggilan(0).url).toMatch(/\/events\/3\/daftar-tunggu\/7\/jadikan-peserta$/);
  });
});

// ===========================================================================
// Bagian 3: pemeriksaan statis
// ===========================================================================
// Kelola Peserta pindah dari modal di EventManagementPage ke halaman sendiri (rencana 2026-12-25).
const KELOLA = hapusKomentar(baca("KelolaPesertaPage.jsx"));
const DETAIL = hapusKomentar(baca("EventDetailPage.jsx"));
const BERANDA = hapusKomentar(baca("BerandaPage.jsx"));
const COMBO = hapusKomentar(baca("PilihPemainCari.jsx"));

describe("Statis: kotak cari pemain (combobox)", () => {
  it("ARIA combobox + listbox + option, opsi aktif lewat aria-activedescendant", () => {
    expect(COMBO).toMatch(/role="combobox"/);
    expect(COMBO).toMatch(/aria-expanded=\{terbuka\}/);
    expect(COMBO).toMatch(/aria-controls=\{idDaftar\}/);
    expect(COMBO).toMatch(/aria-autocomplete="list"/);
    expect(COMBO).toMatch(/aria-activedescendant=/);
    expect(COMBO).toMatch(/role="listbox"/);
    expect(COMBO).toMatch(/role="option"/);
    expect(COMBO).toMatch(/aria-selected=/);
    expect(COMBO).toMatch(/<label htmlFor=\{idInput\}>/);
  });

  it("keyboard: panah atas/bawah, Enter, Esc; ketuk lewat onClick dengan mousedown dicegah", () => {
    for (const key of ["ArrowDown", "ArrowUp", "Enter", "Escape"]) expect(COMBO).toContain(`"${key}"`);
    expect(COMBO).toMatch(/onClick=\{\(\) => pilih\(p\)\}/);
  });

  it("mousedown dicegah di listbox (scrollbar) dan di opsi; blur tanpa pilihan mengosongkan teks", () => {
    expect(COMBO).toMatch(/role="listbox"[\s\S]*?onMouseDown=\{\(e\) => e\.preventDefault\(\)\}[\s\S]*?role="option"/);
    expect(COMBO.match(/onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/g)).toHaveLength(2);
    expect(COMBO).toMatch(/onBlur=\{handleBlur\}/);
    expect(COMBO).toMatch(/const handleBlur = \(\) => \{\s*if \(!value\) setKunci\(""\);\s*tutup\(\);/);
  });

  it("Kelola Peserta memakai PilihPemainCari dengan kandidat tersaring, bukan <select> pemain", () => {
    expect(KELOLA).toMatch(/<PilihPemainCari[\s\S]*?kandidat=\{kandidat\}/);
    expect(KELOLA).toMatch(/kandidatPemain\(availablePlayers, \{/);
    expect(KELOLA).not.toMatch(/availablePlayers\.map\(/);
    expect(KELOLA).not.toMatch(/<option value="">Pilih pemain<\/option>/);
    // Info lama tetap: peringatan minimum poin.
    expect(KELOLA).toMatch(/di bawah minimum poin/);
    // Pilihan dikosongkan setelah tambah.
    expect(KELOLA).toMatch(/setParticipantFormData\(\(f\) => \(\{ \.\.\.f, playerId: "" \}\)\)/);
  });
});

describe("Statis: daftar tunggu di Kelola Peserta (admin)", () => {
  it("form Tambah Peserta hanya di cabang bisaKelolaEvent, label tombol dari aksiTambah", () => {
    const i = KELOLA.indexOf('{bisaKelolaEvent && (\n        <form onSubmit={handleAddParticipant} className="kp-tambah">');
    expect(i).toBeGreaterThan(-1);
    const blok = KELOLA.slice(i, KELOLA.indexOf("</form>", i));
    expect(blok).toMatch(/<PilihPemainCari/);
    expect(blok).toMatch(/\{LABEL_AKSI_TAMBAH\[aksiTambah\]\}/);
  });

  it("tombol Jadikan peserta dan Hapus antrean di cabang bisaKelolaEvent; Hapus dengan konfirmasi", () => {
    const m = KELOLA.match(/\{bisaKelolaEvent && \(\s*<div className="daftar-tunggu-aksi">[\s\S]*?<\/div>\s*\)\}/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/Jadikan peserta/);
    expect(m[0]).toMatch(/handleHapusDaftarTunggu\(e\)/);
    expect(KELOLA.match(/Jadikan peserta/g)).toHaveLength(1);
    expect(KELOLA).toMatch(/if \(!confirm\(`Hapus \$\{entri\.player\?\.nama/);
  });

  it("memanggil fungsi api.js admin dan memuat ulang peserta, kuota, daftar tunggu", () => {
    expect(KELOLA).toMatch(/tambahDaftarTungguAdmin\(event\.id/);
    expect(KELOLA).toMatch(/jadikanPesertaDariDaftarTunggu\(event\.id/);
    expect(KELOLA).toMatch(/hapusDaftarTunggu\(event\.id, entri\.id\)/);
    const m = KELOLA.match(/const ambilDataPeserta = useCallback\([\s\S]*?\n {4}\[bisaKelolaEvent\]\n {2}\);/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/\/participants`/);
    expect(m[0]).toMatch(/getEventQuota\(eventId\)/);
    expect(m[0]).toMatch(/getDaftarTunggu\(eventId\)/);
  });

  it("galat muat ulang halaman tidak menimpa pesan hasil aksi", () => {
    const m = KELOLA.match(/const muatUlang = async[\s\S]*?\n {2}\};/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/setGalatMuatUlang\(`Gagal memuat ulang/);
    expect(m[0]).not.toMatch(/setPesanAksi/);
    expect(KELOLA).toMatch(/\{galatMuatUlang && \(/);
  });

  it("label naik dari daftar tunggu pada peserta", () => {
    expect(KELOLA).toMatch(/p\.dariDaftarTunggu === true && \([\s\S]*?naik dari daftar tunggu/);
    expect(DETAIL).toMatch(/p\.dariDaftarTunggu === true && \([\s\S]*?naik dari daftar tunggu/);
  });
});

describe("Statis: daftar tunggu member", () => {
  it("detail event: Masuk daftar tunggu, status urutan, Keluar dari daftar tunggu", () => {
    expect(DETAIL).toMatch(/masukDaftarTunggu\(eventId/);
    expect(DETAIL).toMatch(/keluarDaftarTunggu\(eventId\)/);
    expect(DETAIL).toMatch(/"Masuk daftar tunggu"/);
    expect(DETAIL).toMatch(/teksDaftarTungguSaya\(daftarTungguSaya\)/);
    expect(DETAIL).toMatch(/Keluar dari daftar tunggu/);
  });

  it("detail event: tombol Keluar dari daftar tunggu hanya di panel pendaftaran", () => {
    expect(DETAIL.match(/"Keluar dari daftar tunggu"/g)).toHaveLength(1);
    expect(DETAIL).toMatch(/onClick=\{handleKeluarDaftarTunggu\}/);
    // Panel tampil juga saat event tidak "open" bila saya masih di daftar tunggu.
    expect(DETAIL).toMatch(/const perluPanel = statusOpen \|\| adaAntreSaya;/);
    expect(DETAIL).toMatch(/if \(!perluPanel\) return null;/);
    expect(DETAIL).toMatch(/if \(!statusPendaftaran\?\.terbuka && !daftarTungguSaya\) return null;/);
    expect(DETAIL).toMatch(/adaAntreSaya=\{Boolean\(entriPemain\(antre\?\.items, user\?\.playerId\)\)\}/);
    const i = DETAIL.indexOf("function DaftarTungguEvent(");
    const blok = DETAIL.slice(i, DETAIL.indexOf("function TimCard(", i));
    expect(blok).not.toMatch(/<button/);
  });

  it("detail event: daftar tunggu ditampilkan setelah daftar peserta", () => {
    const iPeserta = DETAIL.indexOf("<PesertaEvent event={event}");
    const iAntre = DETAIL.indexOf("<DaftarTungguEvent");
    expect(iPeserta).toBeGreaterThan(-1);
    expect(iAntre).toBeGreaterThan(iPeserta);
    expect(DETAIL).toMatch(/getDaftarTunggu\(id\)/);
  });

  it("Beranda: kartu Event saya berikutnya ikut menampilkan daftar tunggu dari profil", () => {
    expect(BERANDA).toMatch(/gabungEventSaya\(profil\.data\?\.events, profil\.data\?\.daftarTunggu, awalHari\)/);
    expect(BERANDA).toMatch(/labelDaftarTunggu\(berikut\.urutan\)/);
    expect(BERANDA).toMatch(
      /berikut\.status === "open"\s*\?\s*"Anda otomatis menjadi peserta bila ada slot\."\s*:\s*"Menunggu keputusan admin\."/
    );
  });
});

describe("Statis: API hanya lewat api.js, warna lewat token", () => {
  it.each(["PilihPemainCari.jsx", "cariPemain.js", "daftarTunggu.js", "EventManagementPage.jsx", "KelolaPesertaPage.jsx", "EventDetailPage.jsx", "BerandaPage.jsx"])(
    "%s tanpa fetch langsung dan tanpa URL API",
    (f) => {
      const src = hapusKomentar(baca(f));
      expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
      expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
      expect(src).not.toMatch(/["'`]\/api\//);
      expect(src).not.toMatch(/https?:\/\//);
    }
  );

  it.each(["PilihPemainCari.jsx", "cariPemain.js", "daftarTunggu.js", "EventManagementPage.jsx", "KelolaPesertaPage.jsx", "BerandaPage.jsx"])(
    "%s tanpa style inline dan tanpa warna hex",
    (f) => {
      const src = hapusKomentar(baca(f));
      expect(src).not.toMatch(/style=\{/);
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  );

  it("api.js punya semua fungsi daftar tunggu dengan path kontrak", () => {
    const API = hapusKomentar(baca("api.js"));
    for (const nama of [
      "getDaftarTunggu",
      "masukDaftarTunggu",
      "keluarDaftarTunggu",
      "tambahDaftarTungguAdmin",
      "hapusDaftarTunggu",
      "jadikanPesertaDariDaftarTunggu",
    ]) {
      expect(API).toMatch(new RegExp(`export async function ${nama}\\(`));
    }
    expect(API).toContain("/daftar-tunggu/admin`");
    expect(API).toContain("/jadikan-peserta`");
  });

  it("CSS cari pemain dan daftar tunggu memakai token warna, bukan hex", () => {
    const css = baca("App.css");
    const i = css.indexOf("/* --- Cari pemain (combobox) dan daftar tunggu event");
    expect(i).toBeGreaterThan(-1);
    const blok = css.slice(i);
    expect(blok).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(blok).toMatch(/var\(--warna-/);
  });
});

describe("Statis: build", () => {
  it("backend/public memuat bundle yang berisi daftar tunggu dan kotak cari pemain", () => {
    const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
    const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
    const m = html.match(/assets\/(index-[\w-]+\.js)/);
    expect(m).not.toBeNull();
    const js = fs.readFileSync(path.join(pub, "assets", m[1]), "utf8");
    expect(js).toContain("/jadikan-peserta");
    expect(js).toContain("Masukkan ke daftar tunggu");
    expect(js).toContain("Ketik nama pemain...");
  });
});
