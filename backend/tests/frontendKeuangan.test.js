/**
 * T2 (rencana docs/rencana/2026-12-21-keuangan-event-dan-jurnal.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendMerchFotoJersey.test.js):
 * - Bagian 1: frontend/src/keuangan.js (format rupiah, validasi baris, periode WIB, posting, CSV buku jurnal).
 * - Bagian 2: api.js dengan fetch tiruan (path, method, body, query, buka `{ data }`).
 * - Bagian 3: pemeriksaan statis JSX (rute dan menu khusus admin, tanpa fetch langsung, tanpa warna hex,
 *   tautan dari detail event, tombol posting/batal dengan konfirmasi).
 * Data dummy saja ("Event Uji", "Donasi Pemain A").
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  KATEGORI_BAWAAN,
  MAKS_JUMLAH,
  MAKS_KETERANGAN,
  alasanTidakBisaPosting,
  cekKeterangan,
  csvBukuJurnal,
  daftarKategori,
  formatRupiahKeuangan,
  formatTanggalKalender,
  gabungHalamanEkspor,
  infoSelisih,
  jumlahHalaman,
  jurnalAktif,
  kelompokkanBaris,
  labelKategori,
  labelPeriode,
  namaFileBukuJurnal,
  parseJumlahInput,
  rentangPeriode,
  sudahDiposting,
  susunBodyBaris,
  tanpaMutasiAkun,
  tanggalValid,
  teksDiposting,
  teksHtmOtomatis,
  tipeKategori,
  totalJurnal,
} from "../../frontend/src/keuangan.js";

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
// Bagian 1: keuangan.js
// ===========================================================================
describe("keuangan: format rupiah dan selisih", () => {
  it("format id-ID dengan Rp, 0 tetap Rp 0, negatif diawali minus", () => {
    expect(formatRupiahKeuangan(600000)).toBe("Rp 600.000");
    expect(formatRupiahKeuangan(0)).toBe("Rp 0");
    expect(formatRupiahKeuangan(-200000)).toBe("-Rp 200.000");
    expect(formatRupiahKeuangan(1000000000)).toBe("Rp 1.000.000.000");
    expect(formatRupiahKeuangan(null)).toBe("-");
    expect(formatRupiahKeuangan("abc")).toBe("-");
  });

  it("infoSelisih: surplus / defisit / impas", () => {
    expect(infoSelisih(200000)).toEqual({ label: "Surplus", kelas: "keuangan-surplus" });
    expect(infoSelisih(-1)).toEqual({ label: "Defisit", kelas: "keuangan-defisit" });
    expect(infoSelisih(0).label).toBe("Impas");
    expect(infoSelisih(undefined).label).toBe("Impas");
  });

  it("teks HTM otomatis", () => {
    expect(teksHtmOtomatis({ jumlahPeserta: 12, total: 600000 })).toBe("12 peserta bayar = Rp 600.000");
    expect(teksHtmOtomatis(null)).toBe("0 peserta bayar = Rp 0");
  });
});

describe("keuangan: kategori", () => {
  it("bawaan sesuai kontrak (2 pemasukan, 4 pengeluaran)", () => {
    expect(KATEGORI_BAWAAN.map((k) => k.kode)).toEqual([
      "htm",
      "donasi",
      "sewa_lapang",
      "dokumentasi",
      "logistik",
      "lain_lain",
    ]);
    expect(tipeKategori("htm")).toBe("pemasukan");
    expect(tipeKategori("donasi")).toBe("pemasukan");
    expect(tipeKategori("lain_lain")).toBe("pengeluaran");
    expect(tipeKategori("tidak_ada")).toBe(null);
    expect(labelKategori("sewa_lapang")).toBe("Sewa Lapang");
    expect(labelKategori("xyz")).toBe("xyz");
  });

  it("daftarKategori memakai data server bila ada", () => {
    const server = [{ kode: "htm", label: "Tiket", tipe: "pemasukan" }];
    expect(daftarKategori({ kategori: server })).toEqual(server);
    expect(daftarKategori({ kategori: [] })).toBe(KATEGORI_BAWAAN);
    expect(daftarKategori(null)).toBe(KATEGORI_BAWAAN);
    expect(labelKategori("htm", server)).toBe("Tiket");
  });

  it("kelompokkanBaris memisah pemasukan, pengeluaran, dan kategori tak dikenal", () => {
    const g = kelompokkanBaris([
      { id: 1, kategori: "donasi", jumlah: 1 },
      { id: 2, kategori: "logistik", jumlah: 2 },
      { id: 3, kategori: "aneh", jumlah: 3 },
    ]);
    expect(g.pemasukan.map((b) => b.id)).toEqual([1]);
    expect(g.pengeluaran.map((b) => b.id)).toEqual([2]);
    expect(g.lainnya.map((b) => b.id)).toEqual([3]);
    expect(kelompokkanBaris(null)).toEqual({ pemasukan: [], pengeluaran: [], lainnya: [] });
  });
});

describe("keuangan: validasi form baris", () => {
  it.each([
    ["500000", 500000],
    [" 1 ", 1],
    ["600.000", 600000],
    ["1.000.000.000", 1000000000],
  ])("jumlah %j diterima", (raw, nilai) => {
    expect(parseJumlahInput(raw)).toEqual({ value: nilai });
  });

  it.each(["", "0", "-5", "1,5", "1.5", "60.00", "1e3", "abc", "1000000001", "99999999999999999999"])(
    "jumlah %j ditolak",
    (raw) => {
      expect(parseJumlahInput(raw).error).toBeTruthy();
    }
  );

  it("batas jumlah sama dengan server", () => {
    expect(MAKS_JUMLAH).toBe(1000000000);
    expect(MAKS_KETERANGAN).toBe(200);
  });

  it("keterangan: kosong -> null, maks 200, tanpa karakter kontrol", () => {
    expect(cekKeterangan("  ")).toEqual({ value: null });
    expect(cekKeterangan(" Donasi Pemain A ")).toEqual({ value: "Donasi Pemain A" });
    expect(cekKeterangan("x".repeat(200)).value).toHaveLength(200);
    expect(cekKeterangan("x".repeat(201)).error).toMatch(/200/);
    expect(cekKeterangan("\u{1F600}".repeat(200)).value).toBeTruthy();
    expect(cekKeterangan("a\u0007b").error).toMatch(/kontrol/);
    expect(cekKeterangan("a\u0085b").error).toMatch(/kontrol/);
  });

  it("susunBodyBaris", () => {
    expect(susunBodyBaris({ kategori: "donasi", jumlah: "100.000", keterangan: "" })).toEqual({
      body: { kategori: "donasi", jumlah: 100000, keterangan: null },
    });
    expect(susunBodyBaris({ kategori: "", jumlah: "1" }).error).toBe("Pilih kategori.");
    expect(susunBodyBaris({ kategori: "kas", jumlah: "1" }).error).toBe("Pilih kategori.");
    expect(susunBodyBaris({ kategori: "logistik", jumlah: "0" }).error).toBeTruthy();
  });
});

describe("keuangan: posting", () => {
  const posting = { jurnalId: 9, dipostingPada: "2026-12-21T11:00:00.000Z", dipostingOleh: { id: 1, username: "admin" } };

  it("alasan tidak bisa posting", () => {
    expect(alasanTidakBisaPosting({ bisaPosting: true, alasanTidakBisaPosting: null })).toBe(null);
    expect(alasanTidakBisaPosting({ bisaPosting: false, alasanTidakBisaPosting: "Sudah diposting." })).toBe(
      "Sudah diposting."
    );
    expect(alasanTidakBisaPosting({ bisaPosting: false })).toBeTruthy();
    expect(alasanTidakBisaPosting(null)).toBeTruthy();
  });

  it("sudahDiposting, teksDiposting, jurnalAktif", () => {
    expect(sudahDiposting({ posting: null })).toBe(false);
    expect(sudahDiposting({ posting })).toBe(true);
    const teks = teksDiposting(posting);
    expect(teks).toMatch(/^Diposting .*21 Des 2026.*18\.00 WIB oleh admin$/);
    expect(teksDiposting({ ...posting, dipostingOleh: null })).not.toMatch(/oleh/);
    const j9 = { id: 9, jenis: "posting", baris: [] };
    expect(jurnalAktif({ posting, jurnal: [{ id: 10 }, j9] })).toBe(j9);
    expect(jurnalAktif({ posting: null, jurnal: [j9] })).toBe(null);
  });

  it("totalJurnal memakai total server atau menjumlah baris", () => {
    const j = {
      baris: [
        { debit: 700000, kredit: 0 },
        { debit: 0, kredit: 600000 },
        { debit: 0, kredit: 100000 },
      ],
    };
    expect(totalJurnal(j)).toEqual({ debit: 700000, kredit: 700000, seimbang: true });
    expect(totalJurnal({ ...j, totalDebit: 5, totalKredit: 6 })).toEqual({ debit: 5, kredit: 6, seimbang: false });
  });
});

describe("keuangan: periode (Asia/Jakarta)", () => {
  // 31 Des 2026 18.00 UTC = 1 Jan 2027 01.00 WIB.
  const malamTahunBaru = Date.UTC(2026, 11, 31, 18, 0, 0);

  it("bulan ini / tahun ini mengikuti kalender WIB, bukan UTC", () => {
    expect(rentangPeriode("bulan_ini", {}, malamTahunBaru)).toEqual({ dari: "2027-01-01", sampai: "2027-01-31" });
    expect(rentangPeriode("tahun_ini", {}, malamTahunBaru)).toEqual({ dari: "2027-01-01", sampai: "2027-12-31" });
    expect(rentangPeriode("bulan_ini", {}, Date.UTC(2028, 1, 10))).toEqual({ dari: "2028-02-01", sampai: "2028-02-29" });
  });

  it("semua tanpa filter; rentang divalidasi", () => {
    expect(rentangPeriode("semua")).toEqual({});
    expect(rentangPeriode("rentang", { dari: "2026-12-01", sampai: "2026-12-31" })).toEqual({
      dari: "2026-12-01",
      sampai: "2026-12-31",
    });
    expect(rentangPeriode("rentang", { dari: "2026-12-01" })).toEqual({ dari: "2026-12-01" });
    expect(rentangPeriode("rentang", {}).error).toBeTruthy();
    expect(rentangPeriode("rentang", { dari: "2026-12-31", sampai: "2026-12-01" }).error).toMatch(/sebelum/);
    expect(rentangPeriode("rentang", { dari: "2026-02-30" }).error).toBeTruthy();
    expect(rentangPeriode("lain").error).toBeTruthy();
  });

  it("tanggalValid, formatTanggalKalender, labelPeriode", () => {
    expect(tanggalValid("2028-02-29")).toBe(true);
    expect(tanggalValid("2026-02-29")).toBe(false);
    expect(tanggalValid("2026-1-01")).toBe(false);
    expect(formatTanggalKalender("2026-12-01")).toBe("1 Des 2026");
    expect(labelPeriode({})).toBe("Semua waktu");
    expect(labelPeriode({ dari: "2026-12-01", sampai: "2026-12-31" })).toBe("1 Des 2026 - 31 Des 2026");
    expect(labelPeriode({ sampai: "2026-12-31" })).toBe("Sampai 31 Des 2026");
  });

  it("jumlahHalaman", () => {
    expect(jumlahHalaman(0, 20)).toBe(1);
    expect(jumlahHalaman(20, 20)).toBe(1);
    expect(jumlahHalaman(21, 20)).toBe(2);
  });
});

describe("keuangan: CSV buku jurnal", () => {
  const items = [
    {
      id: 9,
      jenis: "posting",
      tanggal: "2026-12-20T23:30:00.000Z", // 21 Des WIB
      keterangan: '=HYPERLINK("http://contoh.invalid")',
      membalikJurnalId: null,
      dibuatOleh: { id: 1, username: "admin" },
      event: { id: 1, judul: 'Event "Uji", Satu' },
      baris: [
        { akun: { kode: "1-100", nama: "Kas", tipe: "aset" }, debit: 700000, kredit: 0, keterangan: null },
        { akun: { kode: "4-100", nama: "Pendapatan HTM", tipe: "pendapatan" }, debit: 0, kredit: 600000, keterangan: "+cmd" },
        { akun: { kode: "4-200", nama: "Pendapatan Donasi", tipe: "pendapatan" }, debit: 0, kredit: 100000, keterangan: "@SUM(A1)" },
      ],
    },
    {
      id: 10,
      jenis: "pembalikan",
      tanggal: "2026-12-20T23:30:00.000Z",
      keterangan: "-1+1",
      membalikJurnalId: 9,
      dibuatOleh: null,
      event: null,
      baris: [{ akun: { kode: "1-100", nama: "Kas", tipe: "aset" }, debit: 0, kredit: 700000, keterangan: "\tTab" }],
    },
  ];
  const csv = csvBukuJurnal(items, { dari: "2026-12-01", sampai: "2026-12-31" }, Date.UTC(2026, 11, 21, 3));
  const baris = csv.split("\r\n");

  it("header, periode, satu baris per baris jurnal, total", () => {
    expect(baris[0]).toBe('"Buku Jurnal"');
    expect(baris[1]).toBe('"Periode","1 Des 2026 - 31 Des 2026"');
    expect(baris[4]).toMatch(/^"Tanggal","No\. Jurnal","Jenis"/);
    expect(baris).toHaveLength(5 + 4 + 1);
    expect(baris[5]).toMatch(/^"2026-12-21","9","Posting",""/);
    expect(baris[8]).toMatch(/^"2026-12-21","10","Pembalikan","9"/);
    expect(baris.at(-1)).toBe('"Total","","","","","","","","700000","1400000","",""');
  });

  it("kutip digandakan dan semua sel diapit kutip", () => {
    expect(baris[5]).toContain('"Event ""Uji"", Satu"');
  });

  it("sel berawalan formula diberi prefiks '", () => {
    expect(csv).toContain(`"'=HYPERLINK(""http://contoh.invalid"")"`);
    expect(csv).toContain(`"'+cmd"`);
    expect(csv).toContain(`"'@SUM(A1)"`);
    expect(csv).toContain(`"'-1+1"`);
    expect(csv).toContain(`"'\tTab"`);
    expect(csv).not.toMatch(/(^|,)"[=+@]/m);
  });

  it("nama file aman", () => {
    expect(namaFileBukuJurnal({ dari: "2026-12-01", sampai: "2026-12-31" })).toBe(
      "buku-jurnal-2026-12-01_2026-12-31.csv"
    );
    expect(namaFileBukuJurnal({})).toBe("buku-jurnal-semua.csv");
    expect(namaFileBukuJurnal({ dari: "../x" })).toBe("buku-jurnal-x_akhir.csv");
  });
});

describe("keuangan: ekspor lintas halaman (F4)", () => {
  const j = (id) => ({ id, baris: [] });

  it("batas id dipatok dari halaman pertama; jurnal baru dan duplikat diabaikan", () => {
    // Halaman 1 (terbaru dulu): 10, 9. Lalu posting baru (11) menggeser offset: halaman 2 berisi 9 lagi, 8.
    let r = gabungHalamanEkspor([], [j(10), j(9)], null);
    expect(r.batasId).toBe(10);
    r = gabungHalamanEkspor(r.items, [j(11), j(9), j(8)], r.batasId);
    expect(r.items.map((x) => x.id)).toEqual([10, 9, 8]);
    expect(r.batasId).toBe(10);
  });

  it("masukan tidak diubah; halaman kosong / id tidak valid aman", () => {
    const awal = [j(5)];
    const r = gabungHalamanEkspor(awal, [j(4), { id: null }, null], 5);
    expect(awal).toHaveLength(1);
    expect(r.items.map((x) => x.id)).toEqual([5, 4]);
    expect(gabungHalamanEkspor([], [], null)).toEqual({ items: [], batasId: null });
    expect(gabungHalamanEkspor(undefined, undefined).items).toEqual([]);
  });
});

describe("keuangan: tanpaMutasiAkun (F6)", () => {
  it("true bila semua akun 0 atau daftar kosong", () => {
    const nol = ["1-100", "4-100", "4-200", "5-100", "5-200", "5-300", "5-900"].map((kode) => ({
      kode,
      debit: 0,
      kredit: 0,
      saldo: 0,
    }));
    expect(tanpaMutasiAkun(nol)).toBe(true);
    expect(tanpaMutasiAkun([])).toBe(true);
    expect(tanpaMutasiAkun(null)).toBe(true);
    expect(tanpaMutasiAkun([...nol, { kode: "1-100", debit: 5, kredit: 0 }])).toBe(false);
    expect(tanpaMutasiAkun([{ kode: "4-100", debit: 0, kredit: 600000 }])).toBe(false);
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

describe("api.js: keuangan", () => {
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

  it("ambilKeuanganEvent: GET /events/:id/keuangan, objek langsung atau { data }", async () => {
    const isi = { event: { id: 7 }, baris: [], total: { pemasukan: 0 } };
    fetchMock.mockResolvedValueOnce(respons(200, isi));
    expect(await api.ambilKeuanganEvent(7)).toEqual(isi);
    expect(panggilan(0)).toMatchObject({ method: "GET", auth: "Bearer token-dummy" });
    expect(panggilan(0).url).toMatch(/\/events\/7\/keuangan$/);

    fetchMock.mockResolvedValueOnce(respons(200, { data: isi }));
    expect(await api.ambilKeuanganEvent("7")).toEqual(isi);
  });

  it("tambah/ubah/hapus baris", async () => {
    fetchMock.mockResolvedValueOnce(respons(201, { id: 3, kategori: "donasi", jumlah: 100000 }));
    await api.tambahBarisKeuangan(7, { kategori: "donasi", jumlah: 100000, keterangan: "Donasi Pemain A" });
    expect(panggilan(0).url).toMatch(/\/events\/7\/keuangan$/);
    expect(panggilan(0).method).toBe("POST");
    expect(panggilan(0).body).toEqual({ kategori: "donasi", jumlah: 100000, keterangan: "Donasi Pemain A" });

    fetchMock.mockResolvedValueOnce(respons(200, { data: { id: 3, jumlah: 5 } }));
    expect(await api.ubahBarisKeuangan(7, 3, { jumlah: 5 })).toEqual({ id: 3, jumlah: 5 });
    expect(panggilan(1).url).toMatch(/\/events\/7\/keuangan\/3$/);
    expect(panggilan(1).method).toBe("PUT");
    expect(panggilan(1).body).toEqual({ jumlah: 5 });

    fetchMock.mockResolvedValueOnce(respons(204));
    expect(await api.hapusBarisKeuangan(7, 3)).toBe(true);
    expect(panggilan(2).url).toMatch(/\/events\/7\/keuangan\/3$/);
    expect(panggilan(2).method).toBe("DELETE");
  });

  it("posting dan batal posting: POST, galat 409 dilempar dengan pesan server", async () => {
    fetchMock.mockResolvedValueOnce(respons(201, { posting: { jurnalId: 9 }, total: {} }));
    expect((await api.postingJurnalEvent(7)).posting.jurnalId).toBe(9);
    expect(panggilan(0).url).toMatch(/\/events\/7\/keuangan\/posting$/);
    expect(panggilan(0).method).toBe("POST");

    fetchMock.mockResolvedValueOnce(respons(409, { error: "Tidak ada posting aktif." }));
    await expect(api.batalPostingJurnalEvent(7)).rejects.toMatchObject({ status: 409 });
    expect(panggilan(1).url).toMatch(/\/events\/7\/keuangan\/batal-posting$/);
    expect(panggilan(1).method).toBe("POST");
  });

  it("ringkasan dan jurnal: query hanya yang terisi", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { saldoKas: 1 }));
    await api.ambilRingkasanKeuangan({ dari: "2026-12-01", sampai: "" });
    expect(panggilan(0).url).toMatch(/\/keuangan\/ringkasan\?dari=2026-12-01$/);

    fetchMock.mockResolvedValueOnce(respons(200, { saldoKas: 1 }));
    await api.ambilRingkasanKeuangan({});
    expect(panggilan(1).url).toMatch(/\/keuangan\/ringkasan$/);

    fetchMock.mockResolvedValueOnce(respons(200, { items: [{ id: 1 }], total: 41, page: 3, pageSize: 20 }));
    const hasil = await api.ambilJurnalKeuangan({ sampai: "2026-12-31", page: 3, pageSize: 20 });
    expect(panggilan(2).url).toMatch(/\/keuangan\/jurnal\?sampai=2026-12-31&page=3&pageSize=20$/);
    expect(hasil).toEqual({ items: [{ id: 1 }], total: 41, page: 3, pageSize: 20 });
  });

  it("id di path di-encode", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, {}));
    await api.ambilKeuanganEvent("1/../x");
    expect(panggilan(0).url).toMatch(/\/events\/1%2F\.\.%2Fx\/keuangan$/);
  });
});

// ===========================================================================
// Bagian 3: pemeriksaan statis
// ===========================================================================
const APP = hapusKomentar(baca("App.jsx"));
const API = hapusKomentar(baca("api.js"));
const EVENT_KEU = hapusKomentar(baca("EventKeuanganPage.jsx"));
const KEU = hapusKomentar(baca("KeuanganPage.jsx"));
const DETAIL = hapusKomentar(baca("EventDetailPage.jsx"));
const NAV_BAWAH = hapusKomentar(baca("NavigasiBawah.jsx"));

describe("Statis: rute dan menu khusus admin", () => {
  it.each([
    ["/events/:id/keuangan", "EventKeuanganPage"],
    ["/keuangan", "KeuanganPage"],
  ])("rute %s memakai ProtectedRoute perlu lihatLaporanKeuangan (rencana 2026-12-27)", (p, komponen) => {
    const re = new RegExp(
      `path="${p.replace(/[/:]/g, (c) => `\\${c}`)}"\\s*element=\\{\\s*<ProtectedRoute perlu=\\{KAP\\.LIHAT_LAPORAN_KEUANGAN\\}>\\s*<${komponen} />`
    );
    expect(APP).toMatch(re);
  });

  it("NavLink Keuangan di dalam cabang kapabilitas lihatLaporanKeuangan, setelah Merchandise", () => {
    expect(APP).toMatch(/\{bisaLaporanKeuangan && \(\s*<NavLink to="\/keuangan"[^>]*>\s*<IkonNav nama="keuangan" \/>\s*Keuangan\s*<\/NavLink>\s*\)\}/);
    expect(APP).toMatch(/const bisaLaporanKeuangan = bisa\(user, KAP\.LIHAT_LAPORAN_KEUANGAN\);/);
    const iMerch = APP.indexOf('<NavLink to="/merchandise"');
    const iKeu = APP.indexOf('<NavLink to="/keuangan"');
    const iUser = APP.indexOf('<NavLink to="/users"');
    expect(iMerch).toBeGreaterThan(-1);
    expect(iKeu).toBeGreaterThan(iMerch);
    expect(iUser).toBeGreaterThan(iKeu);
  });

  it("tidak ada di navigasi bawah member", () => {
    expect(NAV_BAWAH).not.toMatch(/keuangan/i);
  });

  it("tautan Keuangan di detail event hanya untuk lihatLaporanKeuangan", () => {
    const m = DETAIL.match(/<div className="detail-admin-actions">[\s\S]*?<\/div>/);
    expect(m).not.toBeNull();
    expect(m[0]).toMatch(/\{bisaLaporanKeuangan && <Link to=\{`\/events\/\$\{id\}\/keuangan`\}>Keuangan<\/Link>\}/);
    expect(DETAIL).toMatch(/const bisaLaporanKeuangan = useBisa\(KAP\.LIHAT_LAPORAN_KEUANGAN\);/);
    expect(DETAIL.match(/\/keuangan`/g)).toHaveLength(1);
  });
});

describe("Statis: API hanya lewat api.js, warna lewat token", () => {
  it.each(["EventKeuanganPage.jsx", "KeuanganPage.jsx", "keuangan.js"])("%s tanpa fetch langsung", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
    expect(src).not.toMatch(/https?:\/\//);
  });

  it.each(["EventKeuanganPage.jsx", "KeuanganPage.jsx"])("%s tanpa style inline dan tanpa warna hex", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/style=\{/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("api.js punya semua fungsi keuangan dengan path kontrak", () => {
    for (const nama of [
      "ambilKeuanganEvent",
      "tambahBarisKeuangan",
      "ubahBarisKeuangan",
      "hapusBarisKeuangan",
      "postingJurnalEvent",
      "batalPostingJurnalEvent",
      "ambilRingkasanKeuangan",
      "ambilJurnalKeuangan",
    ]) {
      expect(API).toMatch(new RegExp(`export async function ${nama}\\(`));
    }
    expect(API).toContain("/keuangan/posting`");
    expect(API).toContain("/keuangan/batal-posting`");
    expect(API).toContain("`/keuangan/ringkasan${qs}`");
    expect(API).toContain("`/keuangan/jurnal${qs}`");
  });

  it("CSS keuangan memakai token warna, bukan hex", () => {
    const css = baca("App.css");
    const i = css.indexOf("/* --- Keuangan event dan jurnal");
    expect(i).toBeGreaterThan(-1);
    const blok = css.slice(i);
    expect(blok).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(blok).toMatch(/var\(--warna-sukses\)/);
    expect(blok).toMatch(/var\(--warna-bahaya\)/);
  });
});

describe("Statis: halaman keuangan event", () => {
  it("posting dan batal posting lewat konfirmasi", () => {
    expect(EVENT_KEU).toMatch(/window\.confirm\(teksKonfirmasiPosting\(data\.total\)\)/);
    expect(EVENT_KEU).toMatch(/window\.confirm\(TEKS_KONFIRMASI_BATAL_POSTING\)/);
    expect(EVENT_KEU).toMatch(/postingJurnalEvent\(id\)/);
    expect(EVENT_KEU).toMatch(/batalPostingJurnalEvent\(id\)/);
  });

  it("tombol posting nonaktif dengan alasan; form/aksi baris disembunyikan saat terkunci", () => {
    expect(EVENT_KEU).toMatch(/disabled=\{busy \|\| Boolean\(alasan\)\}/);
    expect(EVENT_KEU).toMatch(/Belum bisa diposting: \{alasan\}/);
    expect(EVENT_KEU).toMatch(/\{terkunci \? \(\s*<p className="form-hint mt-0">\s*Rekap sudah diposting/);
    expect(EVENT_KEU).toMatch(/\{!terkunci && <th>Aksi<\/th>\}/);
  });

  it("menampilkan HTM otomatis, total, selisih, lencana posting, dan riwayat jurnal", () => {
    expect(EVENT_KEU).toMatch(/teksHtmOtomatis\(data\.htmOtomatis\)/);
    expect(EVENT_KEU).toMatch(/teksDiposting\(data\.posting\)/);
    expect(EVENT_KEU).toMatch(/Batalkan posting/);
    expect(EVENT_KEU).toMatch(/Riwayat jurnal/);
    expect(EVENT_KEU).toMatch(/<th>Akun<\/th>\s*<th className="num">Debit<\/th>\s*<th className="num">Kredit<\/th>/);
  });
});

describe("Statis: halaman Keuangan", () => {
  it("kartu ringkasan, filter periode, tabel per akun/per event, belum diposting, buku jurnal + CSV", () => {
    expect(KEU).toMatch(/Saldo kas/);
    expect(KEU).toMatch(/Total pemasukan/);
    expect(KEU).toMatch(/Total pengeluaran/);
    expect(KEU).toMatch(/PRESET_PERIODE\.map/);
    expect(KEU).toMatch(/type="date"/);
    expect(KEU).toMatch(/<h3>Per akun<\/h3>/);
    expect(KEU).toMatch(/<h3>Per event<\/h3>/);
    expect(KEU).toMatch(/Belum diposting/);
    expect(KEU).toMatch(/to=\{`\/events\/\$\{e\.eventId\}\/keuangan`\}/);
    expect(KEU).toMatch(/label: "Buku Jurnal"/);
    expect(KEU).toMatch(/csvBukuJurnal\(/);
    expect(KEU).toMatch(/paginasi-event/);
    expect(KEU).toMatch(/gabungHalamanEkspor\(semua, hasil\.items, batasId\)/);
    expect(KEU).toMatch(/\{tanpaMutasiAkun\(perAkun\) \? \(/);
  });
});

describe("Statis: build", () => {
  it("backend/public memuat bundle yang berisi halaman keuangan", () => {
    const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
    const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
    const m = html.match(/assets\/(index-[\w-]+\.js)/);
    expect(m).not.toBeNull();
    const js = fs.readFileSync(path.join(pub, "assets", m[1]), "utf8");
    expect(js).toContain("/keuangan/batal-posting");
    expect(js).toContain("Buku Jurnal");
  });
});
