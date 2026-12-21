/**
 * T2 (rencana docs/rencana/2026-12-21-merchandise-foto-dan-jersey.md), sisi frontend.
 *
 * Frontend tidak punya runner tes, jadi diuji dari sini (pola frontendDrawingBeranda.test.js):
 * - Bagian 1: frontend/src/merchJersey.js (validasi pesanan jersey), dibandingkan dengan
 *   backend/services/pesananMerchandiseService.js (batas, pesan, validasiNamaSet/NomorPunggung).
 * - Bagian 2: frontend/src/fotoMerch.js (ukuran skala, cek file, kecilkanFoto dengan decode/encode tiruan).
 * - Bagian 3: frontend/src/rekapMerch.js (CSV rekap dan teks vendor; kolom jersey, escaping CSV).
 * - Bagian 4: api.js dengan fetch tiruan (unggah foto biner, 413 bukan-JSON, cache object URL foto,
 *   body pesanan jersey).
 * - Bagian 5: pemeriksaan statis JSX (tanpa fetch langsung, input file, isian jersey, warna lewat token).
 * Data dummy saja ("PEMAIN UJI", nomor 0812000000xx).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import {
  CATATAN_JERSEY_SATU,
  MAKS_NAMA_SET,
  MAKS_NOMOR_PUNGGUNG,
  MIN_NOMOR_PUNGGUNG,
  MAKS_JUMLAH,
  MAKS_KETERANGAN,
  PESAN_JERSEY_SATU,
  PESAN_KHUSUS_JERSEY,
  PESAN_NAMA_SET,
  PESAN_NOMOR_PUNGGUNG,
  adalahJersey,
  cekNamaSet,
  cekNomorPunggung,
  hurufBesarNamaSet,
  labelJersey,
  susunBodyPesanan,
} from "../../frontend/src/merchJersey.js";
import {
  LANGKAH_KUALITAS,
  MAKS_BYTE_FOTO,
  MAKS_SISI_FOTO,
  PESAN_FOTO_ASLI_BESAR,
  PESAN_FOTO_MASIH_BESAR,
  PESAN_FOTO_RUSAK,
  PESAN_FOTO_TIPE,
  TIPE_FOTO_DITERIMA,
  cekFileFoto,
  kecilkanFoto,
  ukuranSkala,
  urlFotoAman,
} from "../../frontend/src/fotoMerch.js";
import { csvRekap, pemesanVendor, teksVendor } from "../../frontend/src/rekapMerch.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const pesananBackend = require("../services/pesananMerchandiseService");
const fotoBackend = require("../services/fotoMerchandiseService");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

/** Hasil validasi backend: nilai atau "galat". */
function backendNilai(fn, v) {
  try {
    return fn(v);
  } catch {
    return "galat";
  }
}

// ===========================================================================
// Bagian 1: merchJersey.js
// ===========================================================================
describe("merchJersey: batas dan pesan sama dengan server", () => {
  it("batas angka", () => {
    expect(MIN_NOMOR_PUNGGUNG).toBe(0);
    expect(MAKS_NOMOR_PUNGGUNG).toBe(pesananBackend.MAKS_NOMOR_PUNGGUNG);
    expect(MAKS_NAMA_SET).toBe(pesananBackend.MAKS_NAMA_SET);
    expect(MAKS_JUMLAH).toBe(pesananBackend.MAKS_JUMLAH);
    expect(MAKS_KETERANGAN).toBe(pesananBackend.MAKS_KETERANGAN);
  });

  it("pesan galat", () => {
    expect(PESAN_NOMOR_PUNGGUNG).toBe(pesananBackend.MSG.NOMOR_PUNGGUNG_INVALID);
    expect(PESAN_NAMA_SET).toBe(pesananBackend.MSG.NAMA_SET_INVALID);
    expect(PESAN_JERSEY_SATU).toBe(pesananBackend.MSG.JERSEY_JUMLAH);
    expect(PESAN_KHUSUS_JERSEY).toBe(pesananBackend.MSG.JERSEY_SAJA);
    expect(CATATAN_JERSEY_SATU).toBe("Satu jersey per pesanan; pesan lagi untuk jersey berikutnya.");
  });
});

describe("merchJersey: cekNomorPunggung sama dengan validasiNomorPunggung server", () => {
  it.each(["0", "7", "10", "99", " 5 "])("%j diterima", (t) => {
    const hasil = cekNomorPunggung(t);
    expect(hasil.error).toBeUndefined();
    expect(hasil.nilai).toBe(backendNilai(pesananBackend.validasiNomorPunggung, t.trim()));
    expect(typeof hasil.nilai).toBe("number");
  });

  it.each(["", "07", "100", "-1", "1.5", "1e1", "abc", "٣", null, undefined])("%j ditolak", (t) => {
    expect(cekNomorPunggung(t)).toEqual({ error: PESAN_NOMOR_PUNGGUNG });
  });

  it("server juga menolak bentuk string yang ditolak klien", () => {
    for (const t of ["07", "100", "-1", "1.5", "1e1", "abc"]) {
      expect(backendNilai(pesananBackend.validasiNomorPunggung, t)).toBe("galat");
    }
  });
});

describe("merchJersey: cekNamaSet sama dengan validasiNamaSet server", () => {
  const kasus = [
    "budi",
    "Budi",
    "  pemain  uji  ",
    "A.B-C 9",
    "X",
    "ABCDEFGHIJKLMNO",
    "ABCDEFGHIJKLMNOP",
    "",
    "   ",
    "Bud!",
    "Budi\n",
    "﻿Budi",
    "Budi​",
    "José",
    "-1",
  ];
  it.each(kasus)("%j", (t) => {
    const backend = backendNilai(pesananBackend.validasiNamaSet, t);
    const klien = cekNamaSet(t);
    if (backend === "galat") expect(klien).toEqual({ error: PESAN_NAMA_SET });
    else expect(klien).toEqual({ nilai: backend });
  });

  it("bukan string ditolak", () => {
    expect(cekNamaSet(undefined)).toEqual({ error: PESAN_NAMA_SET });
    expect(cekNamaSet(10)).toEqual({ error: PESAN_NAMA_SET });
  });

  it("hurufBesarNamaSet untuk isian langsung", () => {
    expect(hurufBesarNamaSet("budi s.")).toBe("BUDI S.");
    expect(hurufBesarNamaSet(null)).toBe("");
  });
});

describe("merchJersey: susunBodyPesanan", () => {
  const jersey = { id: 1, jenis: "jersey", ukuran: ["S", "M"], harga: 150000 };
  const lainnya = { id: 2, jenis: "lainnya", ukuran: [], harga: 50000 };

  it("adalahJersey", () => {
    expect(adalahJersey(jersey)).toBe(true);
    expect(adalahJersey(lainnya)).toBe(false);
    expect(adalahJersey({})).toBe(false);
    expect(adalahJersey(null)).toBe(false);
  });

  it("jersey: jumlah selalu 1 (angka), nomor angka, nama set huruf besar", () => {
    const { body, error } = susunBodyPesanan(jersey, {
      ukuran: "M",
      jumlah: "5",
      keterangan: "  lengan panjang ",
      nomorPunggung: "10",
      namaSet: "pemain uji",
    });
    expect(error).toBeUndefined();
    expect(body).toEqual({ ukuran: "M", jumlah: 1, nomorPunggung: 10, namaSet: "PEMAIN UJI", keterangan: "lengan panjang" });
  });

  it("jersey: nomor 0 sah dan dikirim sebagai 0", () => {
    const { body } = susunBodyPesanan(jersey, { ukuran: "S", nomorPunggung: "0", namaSet: "A" });
    expect(body.nomorPunggung).toBe(0);
    expect(body.jumlah).toBe(1);
  });

  it("jersey: ukuran, nomor, lalu nama set diperiksa berurutan", () => {
    expect(susunBodyPesanan(jersey, { ukuran: "", nomorPunggung: "1", namaSet: "A" }).error).toBe(
      "Pilih ukuran terlebih dahulu."
    );
    expect(susunBodyPesanan(jersey, { ukuran: "S", nomorPunggung: "", namaSet: "A" }).error).toBe(PESAN_NOMOR_PUNGGUNG);
    expect(susunBodyPesanan(jersey, { ukuran: "S", nomorPunggung: "1", namaSet: "" }).error).toBe(PESAN_NAMA_SET);
  });

  it("lainnya: tanpa nomorPunggung/namaSet walau terisi; jumlah 1..20", () => {
    const { body } = susunBodyPesanan(lainnya, { jumlah: "3", nomorPunggung: "10", namaSet: "X" });
    expect(body).toEqual({ ukuran: null, jumlah: 3 });
    expect(body).not.toHaveProperty("nomorPunggung");
    expect(body).not.toHaveProperty("namaSet");
    expect(susunBodyPesanan(lainnya, { jumlah: "21" }).error).toMatch(/Jumlah harus bilangan bulat 1 sampai 20/);
    expect(susunBodyPesanan(lainnya, { jumlah: "0" }).error).toMatch(/Jumlah/);
  });

  it("keterangan: satu baris, maks. 100 karakter", () => {
    expect(susunBodyPesanan(lainnya, { jumlah: "1", keterangan: "a\nb" }).error).toBe("Keterangan harus satu baris.");
    expect(susunBodyPesanan(lainnya, { jumlah: "1", keterangan: "x".repeat(101) }).error).toMatch(/maksimal 100/);
  });

  it("labelJersey", () => {
    expect(labelJersey({ nomorPunggung: 10, namaSet: "BUDI" })).toBe("#10 BUDI");
    expect(labelJersey({ nomorPunggung: 0, namaSet: "A" })).toBe("#0 A");
    expect(labelJersey({ nomorPunggung: null, namaSet: null })).toBe("");
    expect(labelJersey({})).toBe("");
    expect(labelJersey(null)).toBe("");
  });
});

// ===========================================================================
// Bagian 2: fotoMerch.js
// ===========================================================================
describe("fotoMerch: batas sama dengan server", () => {
  it("1 MB dan tipe JPEG/PNG/WebP", () => {
    expect(MAKS_BYTE_FOTO).toBe(fotoBackend.MAKS_BYTE);
    expect([...TIPE_FOTO_DITERIMA].sort()).toEqual([...fotoBackend.TIPE_FOTO].sort());
    expect(MAKS_SISI_FOTO).toBe(1200);
  });

  it("langkah kualitas menurun, dimulai sekitar 0,8", () => {
    expect(LANGKAH_KUALITAS[0]).toBe(0.8);
    for (let i = 1; i < LANGKAH_KUALITAS.length; i++) {
      expect(LANGKAH_KUALITAS[i]).toBeLessThan(LANGKAH_KUALITAS[i - 1]);
      expect(LANGKAH_KUALITAS[i]).toBeGreaterThan(0);
    }
  });
});

describe("fotoMerch: ukuranSkala", () => {
  it.each([
    [4000, 3000, { lebar: 1200, tinggi: 900 }],
    [3000, 4000, { lebar: 900, tinggi: 1200 }],
    [1200, 1200, { lebar: 1200, tinggi: 1200 }],
    [800, 600, { lebar: 800, tinggi: 600 }],
    [10000, 10, { lebar: 1200, tinggi: 1 }],
    [1201, 1, { lebar: 1200, tinggi: 1 }],
  ])("%i x %i", (w, h, harap) => {
    expect(ukuranSkala(w, h)).toEqual(harap);
  });

  it("sisi lain dengan maks berbeda", () => {
    expect(ukuranSkala(4000, 3000, 700)).toEqual({ lebar: 700, tinggi: 525 });
  });

  it.each([
    [0, 10],
    [10, 0],
    [-1, 10],
    [NaN, 10],
    [Infinity, 10],
    [undefined, 10],
  ])("tidak valid: %s x %s -> null", (w, h) => {
    expect(ukuranSkala(w, h)).toBeNull();
  });
});

describe("fotoMerch: cekFileFoto", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "IMAGE/JPEG"])("%s diterima", (type) => {
    expect(cekFileFoto({ type, size: 5000 })).toBe("");
  });
  it.each(["image/gif", "image/heic", "application/pdf", ""])("%j ditolak", (type) => {
    expect(cekFileFoto({ type, size: 5000 })).toBe(PESAN_FOTO_TIPE);
  });
  it("tanpa file / terlalu besar", () => {
    expect(cekFileFoto(null)).toBe(PESAN_FOTO_TIPE);
    expect(cekFileFoto({ type: "image/jpeg", size: 26 * 1024 * 1024 })).toBe(PESAN_FOTO_ASLI_BESAR);
  });
});

describe("fotoMerch: kecilkanFoto (decode/encode tiruan)", () => {
  const file = { type: "image/png", size: 3_000_000 };
  const blob = (size, type = "image/jpeg") => ({ size, type });

  function decodeTiruan(lebar, tinggi) {
    const tutup = vi.fn();
    return { fn: vi.fn(async () => ({ sumber: "bmp", lebar, tinggi, tutup })), tutup };
  }

  it("langsung jadi pada kualitas pertama, ukuran dikecilkan ke 1200 px", async () => {
    const dec = decodeTiruan(4000, 3000);
    const encode = vi.fn(async () => blob(200_000));
    const hasil = await kecilkanFoto(file, { decode: dec.fn, encode });
    expect(hasil).toMatchObject({ lebar: 1200, tinggi: 900, kualitas: 0.8 });
    expect(encode).toHaveBeenCalledTimes(1);
    expect(encode).toHaveBeenCalledWith("bmp", 1200, 900, 0.8);
    expect(dec.tutup).toHaveBeenCalled();
  });

  it("mencoba kualitas lebih rendah bila > 1 MB", async () => {
    const dec = decodeTiruan(1000, 800);
    const encode = vi.fn(async (_s, _w, _h, q) => blob(q >= 0.7 ? MAKS_BYTE_FOTO + 1 : MAKS_BYTE_FOTO));
    const hasil = await kecilkanFoto(file, { decode: dec.fn, encode });
    expect(hasil.kualitas).toBe(0.6);
    expect(hasil.lebar).toBe(1000);
    expect(encode.mock.calls.map((c) => c[3])).toEqual([0.8, 0.7, 0.6]);
  });

  it("lalu sisi lebih kecil; bila tetap > 1 MB -> galat", async () => {
    const dec = decodeTiruan(4000, 3000);
    const encode = vi.fn(async () => blob(MAKS_BYTE_FOTO + 1));
    await expect(kecilkanFoto(file, { decode: dec.fn, encode })).rejects.toThrow(PESAN_FOTO_MASIH_BESAR);
    const sisi = [...new Set(encode.mock.calls.map((c) => c[1]))];
    expect(sisi).toEqual([1200, 900, 700]);
    expect(dec.tutup).toHaveBeenCalled();
  });

  it("decode gagal / ukuran 0 / encode bukan JPEG -> galat yang ramah", async () => {
    await expect(
      kecilkanFoto(file, { decode: async () => Promise.reject(new Error("x")), encode: vi.fn() })
    ).rejects.toThrow(PESAN_FOTO_RUSAK);
    await expect(
      kecilkanFoto(file, { decode: decodeTiruan(0, 0).fn, encode: vi.fn() })
    ).rejects.toThrow(PESAN_FOTO_RUSAK);
    await expect(
      kecilkanFoto(file, { decode: decodeTiruan(10, 10).fn, encode: async () => blob(100, "image/png") })
    ).rejects.toThrow(PESAN_FOTO_RUSAK);
  });

  it("tipe file tidak didukung ditolak sebelum decode", async () => {
    const decode = vi.fn();
    await expect(kecilkanFoto({ type: "image/gif", size: 10 }, { decode })).rejects.toThrow(PESAN_FOTO_TIPE);
    expect(decode).not.toHaveBeenCalled();
  });

  it("urlFotoAman hanya https", () => {
    expect(urlFotoAman("https://contoh.test/a.jpg")).toBe("https://contoh.test/a.jpg");
    expect(urlFotoAman("http://contoh.test/a.jpg")).toBeNull();
    expect(urlFotoAman("javascript:alert(1)")).toBeNull();
    expect(urlFotoAman(null)).toBeNull();
  });
});

// ===========================================================================
// Bagian 3: rekapMerch.js
// ===========================================================================
function rekapContoh(jenis) {
  const baris = (ukuran, jumlah, jumlahSudahBayar) => ({
    ukuran,
    perStatus: { dipesan: jumlah - jumlahSudahBayar, dibayar: jumlahSudahBayar },
    jumlah,
    totalHarga: jumlah * 1000,
    jumlahSudahBayar,
    totalHargaSudahBayar: jumlahSudahBayar * 1000,
    dibatalkan: { jumlah: 0, jumlahPesanan: 0, totalHarga: 0 },
  });
  const pemesan = (id, nama, ukuran, status, nomorPunggung, namaSet) => ({
    pesananId: id,
    pemain: { id, nama, noHp: `0812000000${String(id).padStart(2, "0")}` },
    ukuran,
    jumlah: 1,
    keterangan: null,
    nomorPunggung,
    namaSet,
    status,
    hargaSatuan: 1000,
    totalHarga: 1000,
  });
  const jersey = jenis === "jersey";
  return {
    merchandise: { id: 1, nama: "Barang Uji", jenis },
    perUkuran: [baris("M", 2, 1)],
    total: { ...baris(undefined, 2, 1) },
    daftarPemesan: [
      pemesan(1, "Pemain Uji 1", "M", "dibayar", jersey ? 10 : null, jersey ? "PEMAIN UJI" : null),
      pemesan(2, "Pemain Uji 2", "M", "dipesan", jersey ? 7 : null, jersey ? "-1" : null),
    ],
  };
}

describe("rekapMerch: CSV", () => {
  const waktu = new Date("2026-12-21T03:00:00Z");

  it("jersey: kolom Nomor Punggung dan Nama Set setelah Ukuran, sel aman dari formula", () => {
    const csv = csvRekap(rekapContoh("jersey"), "semua", waktu);
    const baris = csv.split("\r\n");
    const header = baris.find((b) => b.startsWith('"No","Nama"'));
    expect(header).toBe(
      '"No","Nama","No. HP","Ukuran","Nomor Punggung","Nama Set","Jumlah","Keterangan","Status","Harga satuan (Rp)","Total (Rp)"'
    );
    expect(csv).toContain('"1","Pemain Uji 1","081200000001","M","10","PEMAIN UJI","1"');
    // Nama set berawalan "-" diberi prefiks "'" (R5).
    expect(csv).toContain(`"2","Pemain Uji 2","081200000002","M","7","'-1","1"`);
  });

  it("lainnya: tanpa kolom jersey (format CSV lama)", () => {
    const csv = csvRekap(rekapContoh("lainnya"), "semua", waktu);
    expect(csv).not.toContain("Nomor Punggung");
    expect(csv).not.toContain("Nama Set");
    expect(csv).toContain(
      '"No","Nama","No. HP","Ukuran","Jumlah","Keterangan","Status","Harga satuan (Rp)","Total (Rp)"'
    );
  });

  it("teks vendor jersey: daftar ukuran + nomor + nama set mengikuti mode", () => {
    const rekap = rekapContoh("jersey");
    const semua = teksVendor(rekap, "semua", waktu);
    expect(semua).toContain('"Ukuran","Nomor Punggung","Nama Set"');
    expect(semua).toContain('"M","10","PEMAIN UJI"');
    expect(semua).toContain(`"M","7","'-1"`);
    const bayar = teksVendor(rekap, "sudahBayar", waktu);
    expect(bayar).toContain('"M","10","PEMAIN UJI"');
    expect(bayar).not.toContain(`"7"`);
    expect(teksVendor(rekapContoh("lainnya"), "semua", waktu)).not.toContain("Nomor Punggung");
  });

  it("pemesanVendor", () => {
    const d = rekapContoh("jersey").daftarPemesan;
    expect(pemesanVendor(d, "semua")).toHaveLength(2);
    expect(pemesanVendor(d, "sudahBayar").map((x) => x.pesananId)).toEqual([1]);
    expect(pemesanVendor(null, "semua")).toEqual([]);
  });
});

// ===========================================================================
// Bagian 4: api.js dengan fetch tiruan
// ===========================================================================
function storageTiruan(isi = {}) {
  const map = new Map(Object.entries(isi));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function respons(status, body, { json = true } = {}) {
  const teks = json ? JSON.stringify(body) : String(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => JSON.parse(teks),
    clone() {
      return respons(status, body, { json });
    },
    blob: async () => new Blob(["gambar"], { type: "image/jpeg" }),
  };
}

describe("api.js: foto dan pesanan jersey", () => {
  let api;
  let fetchMock;
  let dibuat;
  let dicabut;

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
    let n = 0;
    dibuat = [];
    dicabut = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      const u = `blob:uji/${++n}`;
      dibuat.push(u);
      return u;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => dicabut.push(u));
    api = await import("../../frontend/src/api.js");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("unggahFotoMerchandise: PUT body Blob apa adanya, Content-Type gambar, tanpa JSON", async () => {
    fetchMock.mockResolvedValue(respons(200, { data: { id: 5, fotoVersi: "abc" } }));
    const foto = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
    const hasil = await api.unggahFotoMerchandise(5, foto);
    expect(hasil).toEqual({ id: 5, fotoVersi: "abc" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/merchandise/5/foto");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(foto);
    expect(init.headers.get("Content-Type")).toBe("image/jpeg");
    expect(init.headers.get("Authorization")).toBe("Bearer token-dummy");
  });

  it("413 bukan-JSON (batas platform) -> 'Ukuran foto maksimal 1 MB.'", async () => {
    fetchMock.mockResolvedValue(respons(413, "Request Entity Too Large", { json: false }));
    const foto = new Blob(["x"], { type: "image/jpeg" });
    await expect(api.unggahFotoMerchandise(5, foto)).rejects.toMatchObject({
      status: 413,
      message: "Ukuran foto maksimal 1 MB.",
    });
  });

  it("400 JSON dari server diteruskan apa adanya", async () => {
    fetchMock.mockResolvedValue(respons(400, { error: fotoBackend.MSG.ISI_TIDAK_COCOK }));
    await expect(api.unggahFotoMerchandise(5, new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({
      status: 400,
      message: fotoBackend.MSG.ISI_TIDAK_COCOK,
    });
  });

  it("hapusFotoMerchandise: DELETE", async () => {
    fetchMock.mockResolvedValue(respons(200, { data: { id: 5, fotoVersi: null } }));
    expect(await api.hapusFotoMerchandise(5)).toEqual({ id: 5, fotoVersi: null });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/merchandise/5/foto");
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  });

  it("ambilFotoMerchandise: GET ber-token dengan ?v=versi, di-cache per id:versi", async () => {
    fetchMock.mockImplementation(async () => respons(200, null));
    const a = await api.ambilFotoMerchandise(5, "v1");
    const b = await api.ambilFotoMerchandise(5, "v1");
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/merchandise/5/foto?v=v1");
    expect(init.headers.get("Authorization")).toBe("Bearer token-dummy");
    api.lepasFotoMerchandise(5, "v1");
    api.lepasFotoMerchandise(5, "v1");
    // Tidak usang: tetap di cache untuk dipakai ulang.
    expect(dicabut).toEqual([]);
  });

  it("versi baru untuk id yang sama: versi lama di-revoke setelah dilepas", async () => {
    fetchMock.mockImplementation(async () => respons(200, null));
    const lama = await api.ambilFotoMerchandise(5, "v1");
    const baru = await api.ambilFotoMerchandise(5, "v2");
    expect(baru).not.toBe(lama);
    expect(dicabut).toEqual([]); // v1 masih dipakai
    api.lepasFotoMerchandise(5, "v1");
    expect(dicabut).toEqual([lama]);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/merchandise/5/foto?v=v2");
  });

  it("404 -> ApiError 404 dan tidak di-cache (bisa dicoba lagi)", async () => {
    fetchMock.mockResolvedValueOnce(respons(404, { error: "Foto tidak ditemukan." }));
    await expect(api.ambilFotoMerchandise(6, "x")).rejects.toMatchObject({ status: 404 });
    api.lepasFotoMerchandise(6, "x");
    await Promise.resolve();
    fetchMock.mockResolvedValueOnce(respons(200, null));
    await expect(api.ambilFotoMerchandise(6, "x")).resolves.toMatch(/^blob:uji\//);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("clearSession (logout) me-revoke semua object URL foto", async () => {
    fetchMock.mockImplementation(async () => respons(200, null));
    const u = await api.ambilFotoMerchandise(7, "v1");
    api.clearSession();
    expect(dicabut).toContain(u);
  });

  it("pesanMerchandise jersey: jumlah 1 + nomorPunggung angka + namaSet; lainnya tanpa field jersey", async () => {
    fetchMock.mockImplementation(async () => respons(201, { data: { id: 1 } }));
    await api.pesanMerchandise(1, { ukuran: "M", jumlah: 1, nomorPunggung: 0, namaSet: "PEMAIN UJI" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      ukuran: "M",
      jumlah: 1,
      nomorPunggung: 0,
      namaSet: "PEMAIN UJI",
    });
    await api.pesanMerchandise(2, { ukuran: null, jumlah: 3, keterangan: "catatan" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ ukuran: null, jumlah: 3, keterangan: "catatan" });
  });
});

// ===========================================================================
// Bagian 5: pemeriksaan statis
// ===========================================================================
const API = hapusKomentar(baca("api.js"));
const MERCH = hapusKomentar(baca("MerchandisePage.jsx"));
const ORDERS = hapusKomentar(baca("MerchandiseOrdersPage.jsx"));
const SAYA = hapusKomentar(baca("PesananSayaPage.jsx"));
const FOTO = hapusKomentar(baca("FotoMerchandise.jsx"));

/** Isi fungsi `function nama(` sampai fungsi/export tingkat atas berikutnya. */
function blokFungsi(src, nama) {
  const re = new RegExp(`\\n(?:export )?(?:async )?function ${nama}\\(`);
  const m = src.match(re);
  if (!m) return null;
  const sisa = src.slice(m.index + 1);
  const akhir = sisa.slice(1).search(/\n(?:export )?(?:async )?function |\nexport |\nconst /);
  return akhir < 0 ? sisa : sisa.slice(0, akhir + 1);
}

describe("Statis: API hanya lewat api.js", () => {
  it.each([
    "MerchandisePage.jsx",
    "MerchandiseOrdersPage.jsx",
    "PesananSayaPage.jsx",
    "FotoMerchandise.jsx",
    "fotoMerch.js",
    "merchJersey.js",
    "rekapMerch.js",
  ])("%s tidak memanggil fetch / XMLHttpRequest langsung", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(src).not.toMatch(/window\.fetch|globalThis\.fetch|XMLHttpRequest|axios/);
    expect(src).not.toMatch(/["'`]\/api\//);
  });

  it("unggah foto memakai apiKirimBiner (tanpa JSON.stringify / application/json)", () => {
    const fn = blokFungsi(API, "unggahFotoMerchandise");
    expect(fn).toMatch(/apiKirimBiner\(/);
    expect(fn).not.toMatch(/JSON\.stringify|application\/json/);
    const biner = blokFungsi(API, "apiKirimBiner");
    expect(biner).not.toMatch(/JSON\.stringify|application\/json/);
  });

  it("clearSession mengosongkan cache foto", () => {
    expect(blokFungsi(API, "clearSession")).toMatch(/kosongkanCacheFoto\(\)/);
  });
});

describe("Statis: halaman merchandise", () => {
  it("form barang: pilihan Jenis, input file foto JPEG/PNG/WebP, link foto sebagai alternatif", () => {
    expect(MERCH).toMatch(/id="barang-jenis"/);
    expect(MERCH).toMatch(/PILIHAN_JENIS\.map/);
    expect(MERCH).toMatch(/type="file"/);
    expect(MERCH).toMatch(/accept=\{ACCEPT_FOTO\}/);
    expect(MERCH).not.toMatch(/capture=/);
    expect(MERCH).toMatch(/kecilkanFoto\(/);
    expect(MERCH).toMatch(/Atau tempel link foto/);
    expect(MERCH).toMatch(/Jenis tidak bisa diubah karena barang sudah punya pesanan aktif\./);
    expect(MERCH).toMatch(/unggahFotoMerchandise\(id, unggah\)/);
    expect(MERCH).toMatch(/hapusFotoMerchandise\(id\)/);
  });

  it("buat barang dulu, baru unggah foto (id dari respons)", () => {
    const i = MERCH.indexOf("await buatMerchandise(body)");
    const j = MERCH.indexOf("await unggahFotoMerchandise(id, unggah)");
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
  });

  it("modal pesan jersey: nomor punggung numerik, nama set maks. 15, catatan satu jersey", () => {
    expect(MERCH).toMatch(/id="pesan-nomor"[\s\S]{0,80}inputMode="numeric"/);
    expect(MERCH).toMatch(/id="pesan-nama-set"[\s\S]{0,60}maxLength=\{MAKS_NAMA_SET\}/);
    expect(MERCH).toMatch(/hurufBesarNamaSet\(e\.target\.value\)/);
    expect(MERCH).toMatch(/\{CATATAN_JERSEY_SATU\}/);
    expect(MERCH).toMatch(/susunBodyPesanan\(item,/);
  });

  it("kartu dan modal memakai FotoMerchandise; badge Jersey", () => {
    expect((MERCH.match(/<FotoMerchandise item=/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(MERCH).toMatch(/<span className="badge badge-info">Jersey<\/span>/);
  });

  it("FotoMerchandise: muat lewat api.js dan lepas saat unmount", () => {
    expect(FOTO).toMatch(/ambilFotoMerchandise\(id, versi\)/);
    expect(FOTO).toMatch(/lepasFotoMerchandise\(id, versi\)/);
    expect(FOTO).toMatch(/item\?\.fotoVersi/);
  });

  it("pesanan saya, daftar pesanan admin, dan rekap menampilkan labelJersey", () => {
    expect(SAYA).toMatch(/labelJersey\(p\)/);
    expect(ORDERS).toMatch(/labelJersey\(p\)/);
    expect(ORDERS).toMatch(/labelJersey\(d\)/);
    expect(ORDERS).toMatch(/from "\.\/rekapMerch"/);
  });

  it.each([
    ["MerchandisePage.jsx", MERCH],
    ["MerchandiseOrdersPage.jsx", ORDERS],
    ["PesananSayaPage.jsx", SAYA],
    ["FotoMerchandise.jsx", FOTO],
  ])("%s tanpa warna hex di style={{}}", (_f, src) => {
    for (const m of src.matchAll(/style=\{\{[^}]*\}\}/g)) {
      expect(m[0]).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
