/**
 * T6 (rencana docs/rencana/2026-12-27-role-eo-keuangan-pengurus.md, bagian 3.3 dan 3.6), sisi frontend:
 * kontrol di halaman memakai kapabilitas spesifik, bukan isAdmin.
 *
 * - Bagian 1: asumsi matriks backend yang dipakai halaman (pengurus hanya-baca, EO lihat bayar tanpa ubah,
 *   keuangan ubah bayar tanpa kelola event, pengurus tanpa No. HP).
 * - Bagian 2: modul murni rekapMerch.csvRekap tanpa kolom No. HP.
 * - Bagian 3: pemeriksaan statis JSX per halaman (cabang {bisaX && ...}). Keterbatasan: ini cek teks,
 *   bukan render. Perlindungan sebenarnya ada di backend (route `perlu(kap)` dan pelucutan field).
 * Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { csvRekap } from "../../frontend/src/rekapMerch.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const kapBackend = require("../services/kapabilitas");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8").replace(/\r\n/g, "\n");

function hapusKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

/** Indeks kurung kurawal penutup untuk `{` di posisi `buka` (string/template diabaikan sederhana). */
function penutup(src, buka) {
  let d = 0;
  for (let i = buka; i < src.length; i++) {
    if (src[i] === "{") d++;
    else if (src[i] === "}") {
      d--;
      if (d === 0) return i;
    }
  }
  return -1;
}

/** Rentang [awal, akhir] setiap `{<kondisi> && ...}` di src; kondisi = nama variabel. */
function rentang(src, nama) {
  const out = [];
  const re = new RegExp(`\\{\\s*${nama}\\s*&&`, "g");
  let m;
  while ((m = re.exec(src))) out.push([m.index, penutup(src, m.index)]);
  return out;
}

/** Posisi pola yang TIDAK berada di dalam salah satu cabang `{nama && ...}`. */
function diLuar(src, re, nama) {
  const r = rentang(src, nama);
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  return [...src.matchAll(g)]
    .filter((m) => !r.some(([a, b]) => m.index > a && m.index < b))
    .map((m) => `${m[0]} @${src.slice(0, m.index).split("\n").length}`);
}

const kapRole = (role) => kapBackend.kapabilitasUntuk({ role });

// ===========================================================================
// Bagian 1: asumsi matriks
// ===========================================================================
describe("Matriks kapabilitas yang diandalkan halaman", () => {
  it("pengurus: lihat laporan keuangan dan PO, tanpa kelola, tanpa No. HP, tanpa pembayaran", () => {
    const k = kapRole("pengurus");
    expect(k).toEqual(expect.arrayContaining(["lihatLaporanKeuangan", "lihatLaporanPO"]));
    for (const x of ["kelolaKeuangan", "kelolaMerchandise", "kelolaEvent", "lihatNoHp", "lihatPembayaran", "ubahPembayaran"]) {
      expect(k).not.toContain(x);
    }
  });

  it("EO: kelola event dan lihat bayar, tanpa ubah bayar dan tanpa laporan keuangan", () => {
    const k = kapRole("eo");
    expect(k).toEqual(expect.arrayContaining(["kelolaEvent", "lihatPembayaran", "kelolaMerchandise", "lihatNoHp"]));
    expect(k).not.toContain("ubahPembayaran");
    expect(k).not.toContain("lihatLaporanKeuangan");
  });

  it("keuangan: ubah bayar dan kelola keuangan, tanpa kelola event dan tanpa PO", () => {
    const k = kapRole("keuangan");
    expect(k).toEqual(expect.arrayContaining(["ubahPembayaran", "lihatPembayaran", "kelolaKeuangan", "lihatLaporanKeuangan"]));
    expect(k).not.toContain("kelolaEvent");
    expect(k).not.toContain("lihatLaporanPO");
  });
});

// ===========================================================================
// Bagian 2: CSV rekap tanpa No. HP
// ===========================================================================
describe("rekapMerch.csvRekap: denganNoHp", () => {
  const rekap = {
    merchandise: { id: 1, nama: "Barang Uji", jenis: "lainnya" },
    perUkuran: [],
    total: { perStatus: {}, jumlah: 1, totalHarga: 1000, dibatalkan: { jumlah: 0 } },
    daftarPemesan: [
      {
        pesananId: 1,
        pemain: { id: 1, nama: "Pemain Uji 1", noHp: "081200000099" },
        ukuran: "M",
        jumlah: 1,
        keterangan: null,
        status: "dipesan",
        hargaSatuan: 1000,
        totalHarga: 1000,
      },
    ],
  };
  const waktu = new Date("2026-12-27T03:00:00Z");

  it("bawaan tetap memuat kolom No. HP (admin, EO)", () => {
    const csv = csvRekap(rekap, "semua", waktu);
    expect(csv).toContain('"No","Nama","No. HP","Ukuran"');
    expect(csv).toContain("081200000099");
  });

  it("denganNoHp: false menghilangkan kolom (pengurus), bukan menulis kolom kosong", () => {
    const csv = csvRekap(rekap, "semua", waktu, { denganNoHp: false });
    expect(csv).not.toContain("No. HP");
    expect(csv).not.toContain("081200000099");
    expect(csv).toContain('"No","Nama","Ukuran","Jumlah"');
    expect(csv).toContain('"1","Pemain Uji 1","M","1"');
  });
});

// ===========================================================================
// Bagian 3: statis per halaman
// ===========================================================================
const HALAMAN_T6 = [
  "EventDetailPage.jsx",
  "KelolaPesertaPage.jsx",
  "EventTeamsPage.jsx",
  "EventMatchesPage.jsx",
  "EventDocsPage.jsx",
  "EventManagementPage.jsx",
  "EventKeuanganPage.jsx",
  "KeuanganPage.jsx",
  "MerchandisePage.jsx",
  "MerchandiseOrdersPage.jsx",
  "PlayerManagementPage.jsx",
];

describe("Halaman T6: tanpa isAdmin / cek role langsung", () => {
  it.each(HALAMAN_T6)("%s tidak memakai isAdmin, useIsAdmin, atau role ===", (f) => {
    const src = hapusKomentar(baca(f));
    expect(src).not.toMatch(/\bisAdmin\b|useIsAdmin|\.role\s*===|role\s*===\s*"admin"/);
  });

  it.each(["EventTeamsPage.jsx", "EventMatchesPage.jsx", "EventDocsPage.jsx", "EventManagementPage.jsx"])(
    "%s: kontrol kelola memakai useBisa(KAP.KELOLA_EVENT)",
    (f) => {
      const src = hapusKomentar(baca(f));
      expect(src).toMatch(/const bisaKelolaEvent = useBisa\(KAP\.KELOLA_EVENT\);/);
      expect(src).toMatch(/import \{ KAP \} from "\.\/peran";/);
    }
  );
});

describe("EventDetailPage.jsx: tautan dan kolom per kapabilitas", () => {
  const SRC_D = hapusKomentar(baca("EventDetailPage.jsx"));

  it("tautan kelola hanya kelolaEvent, Keuangan hanya lihatLaporanKeuangan", () => {
    // Event Selesai (rencana 2026-12-29, K7): tiga tautan kelola disembunyikan, dokumentasi tetap.
    // Syarat kelolaEvent tetap di depan setiap tautan kelola.
    expect(SRC_D).toMatch(/\{bisaKelolaEvent && !eventSelesai && football && <Link to=\{`\/events\/\$\{id\}\/tim`\}>Drawing tim<\/Link>\}/);
    expect(SRC_D).toMatch(/\{bisaKelolaEvent && <Link to=\{`\/events\/\$\{id\}\/dokumentasi`\}>Kelola dokumentasi<\/Link>\}/);
    expect(SRC_D).toMatch(/\{bisaKelolaEvent && !eventSelesai && <Link to=\{`\/events\/\$\{id\}\/peserta`\}>Kelola peserta<\/Link>\}/);
    expect(SRC_D).toMatch(/\{bisaKelolaEvent && !eventSelesai && football && teams\.length > 0 && \(\s*<Link to=\{`\/events\/\$\{id\}\/pertandingan`\}>Kelola pertandingan/);
    // Tidak ada tautan kelola yang hanya dijaga !eventSelesai tanpa kelolaEvent.
    const tautanKelola = [
      ...SRC_D.matchAll(/\{([^{}]*?)&& (?:\(\s*)?<Link to=\{`\/events\/\$\{id\}\/(tim|peserta|pertandingan|dokumentasi)`\}>(Drawing tim|Kelola [a-z]+)</g),
    ];
    expect(tautanKelola).toHaveLength(4);
    for (const m of tautanKelola) {
      expect(m[1], m[0]).toMatch(/^bisaKelolaEvent &&|^bisaKelolaEvent\s*$/);
    }
    expect(SRC_D).toMatch(/\{bisaLaporanKeuangan && <Link to=\{`\/events\/\$\{id\}\/keuangan`\}>Keuangan<\/Link>\}/);
  });

  it("keuangan (ubahPembayaran tanpa kelolaEvent) mendapat tautan status bayar peserta", () => {
    expect(SRC_D).toMatch(/\{!bisaKelolaEvent && bisaUbahPembayaran && \(\s*<Link to=\{`\/events\/\$\{id\}\/peserta`\}>Status bayar peserta/);
  });

  it("kolom dan badge Sudah bayar hanya lihatPembayaran", () => {
    expect(SRC_D).toMatch(/<PesertaEvent event=\{event\} lihatPembayaran=\{bisaLihatPembayaran\} \/>/);
    expect(SRC_D).toMatch(/const bisaLihatPembayaran = useBisa\(KAP\.LIHAT_PEMBAYARAN\);/);
    // Di daftar peserta (PesertaEvent). BayarBadge di panel daftar diri sendiri = status bayar MILIK SENDIRI.
    const iP = SRC_D.indexOf("function PesertaEvent(");
    const PESERTA = SRC_D.slice(iP, SRC_D.indexOf("\nfunction ", iP + 1));
    expect(PESERTA).toMatch(/<BayarBadge/);
    expect(diLuar(PESERTA, /Sudah bayar|<BayarBadge|sudahBayar=/, "lihatPembayaran")).toEqual([]);
  });

  it("panel daftar diri sendiri untuk yang tidak mengelola event (member, keuangan, pengurus)", () => {
    expect(SRC_D).toMatch(/\{!bisaKelolaEvent && \(\s*<PendaftaranDetail/);
  });
});

describe("KelolaPesertaPage.jsx: pemisahan kelola peserta, lihat bayar, ubah bayar", () => {
  const KP = hapusKomentar(baca("KelolaPesertaPage.jsx"));

  it("form tambah, ganti posisi, Hapus, dan aksi daftar tunggu hanya kelolaEvent", () => {
    for (const re of [/handleAddParticipant\}/, /handleRemoveParticipant\(p\)/, /handleJadikanPeserta\(e\)/, /handleHapusDaftarTunggu\(e\)/]) {
      expect(diLuar(KP, re, "bisaKelolaEvent"), re.source).toEqual([]);
    }
    expect(KP).toMatch(/\(bisaKelolaEvent \? \(\s*<PosisiPeserta/);
  });

  it("kolom HTM/Bayar/Catatan hanya lihatPembayaran; komponen ubah hanya ubahPembayaran", () => {
    for (const re of [/columnheader">HTM/, /columnheader">Bayar/, /columnheader">Catatan/, /kp-sel kp-htm/, /<PembayaranPeserta/]) {
      expect(diLuar(KP, re, "bisaLihatPembayaran"), re.source).toEqual([]);
    }
    // <PembayaranPeserta (bisa ubah) hanya di cabang benar dari `bisaUbahPembayaran ?`.
    const i = KP.indexOf("<PembayaranPeserta\n");
    const cabang = KP.lastIndexOf("(bisaUbahPembayaran ? (", i);
    expect(cabang).toBeGreaterThan(-1);
    expect(KP.slice(cabang, i)).not.toMatch(/\) : \(/);
  });

  it("GET /users (kelolaUser) hanya dipanggil bila bisaKelolaUser", () => {
    const m = KP.match(/const muatPemain = useCallback\([\s\S]*?\n {2}\}, \[bisaKelolaUser\]\);/);
    expect(m).not.toBeNull();
    const iReturn = m[0].indexOf("if (!bisaKelolaUser) return;");
    expect(iReturn).toBeGreaterThan(-1);
    expect(m[0].indexOf("getUsers()")).toBeGreaterThan(iReturn);
  });
});

describe("EventKeuanganPage.jsx: pengurus hanya-baca", () => {
  const SRC_K = hapusKomentar(baca("EventKeuanganPage.jsx"));
  const awalReturn = SRC_K.indexOf("  return (\n    <div className=\"keuangan-page\">");
  const JSX = SRC_K.slice(awalReturn);

  it("memakai kelolaKeuangan untuk tulis", () => {
    expect(SRC_K).toMatch(/const bisaKelolaKeuangan = useBisa\(KAP\.KELOLA_KEUANGAN\);/);
    expect(awalReturn).toBeGreaterThan(0);
  });

  it("tambah/ubah baris, posting, dan batal posting hanya di cabang bisaKelolaKeuangan", () => {
    for (const re of [/<BarisForm/, /onClick=\{handlePosting\}/, /onClick=\{handleBatalPosting\}/, /Posting jurnal/, /Batalkan posting/]) {
      expect([...JSX.matchAll(new RegExp(re.source, "g"))].length, re.source).toBeGreaterThan(0);
      expect(diLuar(JSX, re, "bisaKelolaKeuangan"), re.source).toEqual([]);
    }
  });

  it("kolom Aksi tabel (Ubah/Hapus) tersembunyi tanpa kelolaKeuangan", () => {
    expect(SRC_K).toMatch(/const tanpaAksi = terkunci \|\| !bisaKelolaKeuangan;/);
    expect(SRC_K).toMatch(/terkunci: tanpaAksi,/);
    expect(SRC_K).toMatch(/barisDiubah = bisaKelolaKeuangan && editingId/);
  });

  it("tautan status bayar peserta hanya ubahPembayaran", () => {
    expect(SRC_K).toMatch(/\{bisaUbahPembayaran && <Link to=\{`\/events\/\$\{id\}\/peserta`\}>Status bayar peserta<\/Link>\}/);
  });
});

describe("KeuanganPage.jsx: laporan hanya-baca (pengurus), CSV tetap ada", () => {
  const SRC_R = hapusKomentar(baca("KeuanganPage.jsx"));

  it("hanya mengimpor fungsi baca dari api.js", () => {
    const m = SRC_R.match(/import \{([^}]*)\} from "\.\/api";/);
    expect(m).not.toBeNull();
    const nama = m[1].split(",").map((s) => s.trim()).filter(Boolean);
    expect(nama.length).toBeGreaterThan(0);
    for (const n of nama) expect(n, n).toMatch(/^ambil/);
  });

  it("tombol unduh CSV tidak digerbang kapabilitas tulis", () => {
    expect(SRC_R).toMatch(/onClick=\{unduhCsv\}/);
    expect(SRC_R).not.toMatch(/KELOLA_KEUANGAN/);
  });
});

describe("MerchandisePage.jsx: CRUD = kelolaMerchandise, laporan = lihatLaporanPO", () => {
  const SRC_M = hapusKomentar(baca("MerchandisePage.jsx"));
  const iKartu = SRC_M.indexOf("function KartuBarang(");
  const KARTU = SRC_M.slice(iKartu, SRC_M.indexOf("\n}\n", iKartu));
  const iHal = SRC_M.indexOf("function MerchandisePage(");
  const HAL = SRC_M.slice(iHal);

  it("hook dari kapabilitas", () => {
    expect(SRC_M).toMatch(/const bisaKelola = useBisa\(KAP\.KELOLA_MERCHANDISE\);/);
    expect(SRC_M).toMatch(/const bisaLaporanPO = useBisa\(KAP\.LIHAT_LAPORAN_PO\);/);
    expect(HAL).toMatch(/kelola=\{bisaKelola\}\s*lihatLaporan=\{bisaLaporanPO\}/);
  });

  it("kartu: Edit/Nonaktifkan/Hapus dan badge Aktif hanya `kelola`; tautan pesanan hanya `lihatLaporan`", () => {
    for (const re of [/onEdit\(item\)/, /onToggleAktif\(item\)/, /onHapus\(item\)/, /jumlahPesananAktif/, /Nonaktif/]) {
      expect(diLuar(KARTU, re, "kelola"), re.source).toEqual([]);
    }
    expect(diLuar(KARTU, /\/merchandise\/\$\{item\.id\}\/pesanan/, "lihatLaporan")).toEqual([]);
    expect(KARTU).toMatch(/\{lihatLaporan && \(\s*<Link to=\{`\/merchandise\/\$\{item\.id\}\/pesanan`\}/);
  });

  it("halaman: Tambah Barang dan form barang hanya bisaKelola", () => {
    // Label tombol (baris sendiri); teks petunjuk "Klik Tambah Barang" ada di ternary bisaKelola.
    for (const re of [/\n\s*Tambah Barang\n/, /<BarangFormModal/, /setFormItem\(null\)/]) {
      expect(diLuar(HAL, re, "bisaKelola"), re.source).toEqual([]);
    }
  });
});

describe("MerchandiseOrdersPage.jsx: pengurus hanya-baca, No. HP hanya lihatNoHp", () => {
  const SRC_O = hapusKomentar(baca("MerchandiseOrdersPage.jsx"));
  const iTab = SRC_O.indexOf("function TabPesanan(");
  const TAB = SRC_O.slice(iTab, SRC_O.indexOf("function TabRekap(", iTab));
  const iRekap = SRC_O.indexOf("function TabRekap(");
  const REKAP = SRC_O.slice(iRekap, SRC_O.indexOf("function MerchandiseOrdersPage(", iRekap));
  const JSX_TAB = TAB.slice(TAB.indexOf("\n  return ("));

  it("hook dari kapabilitas dan diteruskan ke tab", () => {
    expect(SRC_O).toMatch(/const bisaKelola = useBisa\(KAP\.KELOLA_MERCHANDISE\);/);
    expect(SRC_O).toMatch(/const bisaLihatNoHp = useBisa\(KAP\.LIHAT_NO_HP\);/);
    expect(SRC_O).toMatch(/<TabPesanan [^>]*kelola=\{bisaKelola\} lihatNoHp=\{bisaLihatNoHp\}/);
    expect(SRC_O).toMatch(/<TabRekap [^>]*lihatNoHp=\{bisaLihatNoHp\}/);
  });

  it("aksi massal, ubah status, dan catatan admin hanya di cabang `kelola`", () => {
    for (const re of [/aria-label="Aksi massal"/, /onClick=\{terapkanMassal\}/, /ubahStatus\(p,/, /<CatatanAdminInput/, /togglePilih/, />Aksi</, />Catatan admin</]) {
      expect([...JSX_TAB.matchAll(new RegExp(re.source, "g"))].length, re.source).toBeGreaterThan(0);
      expect(diLuar(JSX_TAB, re, "kelola"), re.source).toEqual([]);
    }
  });

  it("jumlah header = jumlah sel per baris, umum maupun per cabang", () => {
    const thead = JSX_TAB.slice(JSX_TAB.indexOf("<thead>"), JSX_TAB.indexOf("</thead>"));
    const tbody = JSX_TAB.slice(JSX_TAB.indexOf("<tbody>"), JSX_TAB.indexOf("</tbody>"));
    const hitung = (teks, re) => {
      const total = [...teks.matchAll(re)].length;
      const per = (nama) => rentang(teks, nama).reduce((n, [a, b]) => n + [...teks.slice(a, b).matchAll(re)].length, 0);
      return { total, kelola: per("kelola"), lihatNoHp: per("lihatNoHp"), jersey: per("tampilJersey") };
    };
    const h = hitung(thead, /<th\b/g);
    const d = hitung(tbody, /<td\b/g);
    expect(h).toEqual({ total: 12, kelola: 3, lihatNoHp: 1, jersey: 1 });
    expect(d).toEqual(h);
  });

  it("No. HP (header, sel, catatan) hanya di cabang `lihatNoHp`, di tab Pesanan dan Rekap", () => {
    for (const [nama, src] of [["TabPesanan", TAB], ["TabRekap", REKAP]]) {
      expect(diLuar(src, /noHp|No\. HP/, "lihatNoHp"), nama).toEqual([]);
    }
    expect(REKAP).toMatch(/csvRekap\(rekap, mode, waktu, \{ denganNoHp: lihatNoHp \}\)/);
  });

  it("rekap: Salin dan Unduh CSV tetap untuk semua yang boleh melihat laporan", () => {
    expect(diLuar(REKAP, /onClick=\{unduhCsv\}/, "lihatNoHp")).toHaveLength(1);
    expect(diLuar(REKAP, /onClick=\{salin\}/, "lihatNoHp")).toHaveLength(1);
  });
});
