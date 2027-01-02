/**
 * T5 (penguji), panduan statis (docs/rencana/2026-12-28-update-panduan.md, D1-D7).
 * Mengunci lima file panduan HTML di docs/panduan/ (member, admin dan staf, indeks, EO, Pengurus;
 * perluasan T3 docs/rencana/2026-12-29-panduan-eo-pengurus.md bagian 4):
 * - satu dokumen (<html sekali), akhir baris konsisten (semua CRLF atau semua LF), setiap href="#x" punya id="x", id unik;
 * - semua nomor berbentuk HP adalah dummy 0812 0000 xxxx / 08120000xxxx (pagar pengaman 3);
 * - bagian dan teks tombol penting ada, di panduan DAN di frontend/src/<file> (pasangan [teks, file]);
 * - sel kunci tabel hak admin cocok dengan backend/services/kapabilitas.js;
 * - teks usang tidak muncul lagi;
 * - panduan EO dan Pengurus tidak menyebut aksi di luar perannya kecuali di #tidak-bisa dan array faq,
 *   dan klaim peran dicocokkan dengan bisa()/KAP;
 * - kartu event (docs/rencana/2026-12-29-kartu-event-tutup-keuangan.md): "Keuangan" dan "Ubah status" di panduan
 *   admin/EO cocok dengan kapabilitas.js, aksiEvent.js, dan EventManagementPage.jsx.
 * Tidak menyentuh database. Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { aksiKartuEvent, bolehAksiKeuangan, kartuHanyaLihat, pilihanUbahStatus, statusAwalUbahStatus, teksKonfirmasiSelesai } from "../../frontend/src/aksiEvent.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = path.join(ROOT, "docs", "panduan");
const FE = path.join(ROOT, "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(DIR, nama), "utf8");
const bacaFe = (nama) => fs.readFileSync(path.join(FE, nama), "utf8");
const { KAP, bisa } = require("../services/kapabilitas");

const FILES = {
  "panduan-member.html": baca("panduan-member.html"),
  "panduan-admin.html": baca("panduan-admin.html"),
  "panduan-pengguna.html": baca("panduan-pengguna.html"),
  "panduan-eo.html": baca("panduan-eo.html"),
  "panduan-pengurus.html": baca("panduan-pengurus.html"),
};
const MEMBER = FILES["panduan-member.html"];
const ADMIN = FILES["panduan-admin.html"];
const INDEKS = FILES["panduan-pengguna.html"];
const EO = FILES["panduan-eo.html"];
const PENGURUS = FILES["panduan-pengurus.html"];

const RE_FOOTER = /Diperbarui (\d{1,2} \S+ \d{4})/;

/** Pastikan teks ada di panduan (atau bagiannya) dan di frontend/src/<file>. */
function cekPasangan(sumberPanduan, pasangan) {
  for (const [teksPanduan, file, teksFe = teksPanduan] of pasangan) {
    expect(sumberPanduan, `panduan: ${teksPanduan}`).toContain(teksPanduan);
    expect(bacaFe(file), `${file}: ${teksFe}`).toContain(teksFe);
  }
}

/** Ambil array JS `const <nama> = [...]` dari skrip panduan (isinya JSON murni). */
function arrayJs(src, nama) {
  const m = src.match(new RegExp(`const ${nama} = (\\[[\\s\\S]*?\\r?\\n\\]);`));
  if (!m) return null;
  return JSON.parse(m[1]);
}

/** Isi satu <section id="..."> sampai </section> pertama sesudahnya. */
function bagian(src, id) {
  const awal = src.indexOf(`id="${id}"`);
  if (awal < 0) return "";
  const akhir = src.indexOf("</section>", awal);
  return src.slice(awal, akhir < 0 ? undefined : akhir);
}

/** Semua deret angka berbentuk nomor HP Indonesia (08..., 628..., +628...), dengan/ tanpa spasi, titik, strip. */
function nomorHp(src) {
  const hasil = [];
  const re = /(?<![\d])(?:\+?62|0)8(?:[ .-]?\d){7,}(?![\d])/g;
  let m;
  while ((m = re.exec(src))) {
    const digit = m[0].replace(/\D/g, "").replace(/^62/, "0");
    if (digit.length >= 9) hasil.push({ teks: m[0], digit });
  }
  return hasil;
}

/**
 * Sumber panduan tanpa <section id="tidak-bisa"> dan tanpa array JS `const faq = [...]`:
 * dua tempat yang memang boleh menyebut aksi di luar peran.
 */
function tanpaTidakBisaDanFaq(src) {
  let hasil = src;
  const idx = hasil.indexOf('id="tidak-bisa"');
  if (idx >= 0) {
    const awal = hasil.lastIndexOf("<section", idx);
    const akhir = hasil.indexOf("</section>", idx);
    hasil = hasil.slice(0, awal) + hasil.slice(akhir + "</section>".length);
  }
  return hasil.replace(/const faq = \[[\s\S]*?\r?\n\];/, "");
}

/** Label yang muncul di luar #tidak-bisa dan faq. `abaikanKapital` untuk pencarian case-insensitive. */
function labelDiLuarBatas(src, label, abaikanKapital = false) {
  const sisa = tanpaTidakBisaDanFaq(src);
  const cari = abaikanKapital ? sisa.toLowerCase() : sisa;
  return label.filter((t) => cari.includes(abaikanKapital ? t.toLowerCase() : t));
}

/** Teks H1 tanpa tag dan spasi berlebih. */
function teksH1(src) {
  const h1 = (src.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "";
  return h1.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

const LABEL_LARANGAN_EO = ["Posting jurnal", "Batalkan posting", "Laporan keuangan"];
// Label khas aksi tulis. "Terapkan" sengaja tidak dimasukkan: tombol filter Periode di KeuanganPage.jsx
// (sah untuk pengurus) memakai label yang sama dengan tombol ubah status pesanan. "Konfirmasi" polos terlalu umum.
// Entity ditulis seperti di panduan dan JSX ("&amp;").
const LABEL_LARANGAN_PENGURUS = [
  "+ Buat Event Baru",
  "Posting jurnal",
  "Batalkan posting",
  "Ubah status ke",
  "Tambah Barang",
  "Simpan hasil",
  "Simpan kehadiran",
  "Konfirmasi &amp; beri poin",
  "Sudah bayar",
];

describe("panduan statis: struktur kelima file", () => {
  for (const [nama, src] of Object.entries(FILES)) {
    describe(nama, () => {
      it("tepat satu dokumen HTML", () => {
        expect(src.match(/<html/gi) || []).toHaveLength(1);
        expect(src.match(/<\/html>/gi) || []).toHaveLength(1);
        expect(src.match(/<!doctype/gi) || []).toHaveLength(1);
      });

      // Git menyimpan file ini sebagai LF; checkout Windows (core.autocrlf=true) memberi CRLF,
      // CI Linux memberi LF. Yang dikunci: satu gaya akhir baris di seluruh file, tidak campur.
      it("akhir baris konsisten (semua CRLF atau semua LF, tidak campur)", () => {
        const crlf = src.split("\r\n").length - 1;
        const lf = src.split("\n").length - 1;
        const crTunggal = src.split("\r").length - 1 - crlf;
        expect(lf).toBeGreaterThan(0);
        expect(crTunggal).toBe(0);
        expect([0, lf]).toContain(crlf);
      });

      it("id unik dan setiap href=\"#x\" punya id=\"x\"", () => {
        const ids = [...src.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
        const ganda = ids.filter((id, i) => ids.indexOf(id) !== i);
        expect(ganda).toEqual([]);
        const target = [...src.matchAll(/href="#([^"]*)"/g)].map((m) => m[1]);
        const yatim = [...new Set(target)].filter((t) => !ids.includes(t));
        expect(yatim).toEqual([]);
      });

      it("semua nomor berbentuk HP adalah dummy 0812 0000 xxxx", () => {
        const bukanDummy = nomorHp(src).filter((n) => !/^08120000\d{4}$/.test(n.digit));
        expect(bukanDummy).toEqual([]);
        expect(src).not.toContain("081234567890");
      });

      it("footer berbentuk \"Diperbarui <tgl> <bulan> <tahun>\"", () => {
        expect(src).toMatch(RE_FOOTER);
      });

      it("teks usang tidak muncul", () => {
        expect(src).not.toContain("Hubungi admin untuk dibuatkan akun");
        expect(src).not.toContain("Lihat status & kuota");
        expect(src).not.toContain("Lihat status &amp; kuota");
        expect(src).not.toMatch(/Belum terverifikasi/i);
      });
    });
  }

  it("kelima file memakai tanggal footer yang sama", () => {
    const tgl = Object.values(FILES).map((src) => (src.match(RE_FOOTER) || [])[1]);
    expect(tgl.every(Boolean)).toBe(true);
    expect(new Set(tgl).size).toBe(1);
  });

  it("pemeriksa nomor HP mengenali nomor asli dalam berbagai format (kontrol negatif)", () => {
    const contoh = "a 0813-1111-2222 b 0857 9999 8888 c +6281311112222 d 08120000123 e 0812 0000 0001";
    const salah = nomorHp(contoh).filter((n) => !/^08120000\d{4}$/.test(n.digit)).map((n) => n.digit);
    expect(salah).toEqual(["081311112222", "085799998888", "081311112222", "08120000123"]);
  });
});

describe("panduan member", () => {
  it("bagian #daftar, #hasil, #motm, #profil, #tunggu, #lupa ada", () => {
    for (const id of ["daftar", "hasil", "motm", "profil", "tunggu", "lupa"]) {
      expect(MEMBER).toMatch(new RegExp(`<section[^>]*\\sid="${id}"`));
    }
  });

  it("judul member", () => {
    expect(MEMBER).toContain("<title>Panduan member 6AM Football</title>");
  });

  it("daftar mandiri tiga jalur memakai teks layar DaftarPage", () => {
    const s = bagian(MEMBER, "daftar");
    cekPasangan(s, [
      ["Langkah 2 dari 2", "DaftarPage.jsx"],
      ["Buat akun untuk nomor ini", "DaftarPage.jsx"],
      ["Unverified", "ProfilePage.jsx"],
    ]);
    expect(s).toMatch(/0812 0000 0001|081200000001/);
  });

  it("teks tombol event, daftar tunggu, beranda (template string: bagian tetapnya)", () => {
    cekPasangan(MEMBER, [
      ["Daftar sebagai MID", "EventDetailPage.jsx", "`Daftar sebagai ${"],
      ["Masuk daftar tunggu (DEF)", "EventDetailPage.jsx", "`Masuk daftar tunggu (${"],
      ["Batalkan pendaftaran", "EventDetailPage.jsx"],
      ["Lihat / Daftar", "BerandaPage.jsx"],
      ["Muat ulang", "PembaruanAplikasi.jsx"],
      ["Versi baru tersedia.", "PembaruanAplikasi.jsx"],
    ]);
  });

  it("voting MOTM di #motm memakai teks MotmVoting", () => {
    const s = bagian(MEMBER, "motm");
    cekPasangan(s, [
      ["Voting peserta", "MotmVoting.jsx"],
      ["Kirim suara", "MotmVoting.jsx"],
      ["Ubah suara", "MotmVoting.jsx"],
      ["Suara kamu tersimpan.", "MotmVoting.jsx"],
    ]);
  });

  it("#motm: jumlah suara bukan \"hanya dilihat admin\", tetapi admin/EO", () => {
    const s = bagian(MEMBER, "motm");
    expect(s).not.toMatch(/hanya dilihat admin(?!\/)/i);
    expect(s).toContain("admin/EO");
  });

  it("profil: Ubah data, Lengkapi data pemain, Tampilan", () => {
    const s = bagian(MEMBER, "profil");
    cekPasangan(s, [
      ["Ubah data", "ProfilePage.jsx"],
      ["Lengkapi data pemain", "ProfilePage.jsx"],
      ["Simpan data pemain", "ProfilePage.jsx"],
    ]);
    expect(s).toContain("Tampilan");
  });

  it("tautan ke panduan staf memakai label \"... dan staf\" (bukan label lama)", () => {
    const label = [...MEMBER.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((m) =>
      m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
    );
    expect(label.filter((t) => /^(Buka )?panduan admin$/i.test(t))).toEqual([]);
    const keAdmin = [...MEMBER.matchAll(/<a\b[^>]*href="panduan-admin\.html"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1]);
    expect(keAdmin.length).toBeGreaterThan(0);
    for (const t of keAdmin) expect(t).toMatch(/dan staf/);
  });

  it("tabel hak dan FAQ dari array JS berbentuk benar", () => {
    const hak = arrayJs(MEMBER, "hak");
    expect(Array.isArray(hak) && hak.length > 0).toBe(true);
    for (const r of hak) expect(r).toHaveLength(3);
    const faq = arrayJs(MEMBER, "faq");
    expect(Array.isArray(faq) && faq.length > 0).toBe(true);
    for (const r of faq) expect(r).toHaveLength(2);
  });
});

describe("panduan admin dan staf", () => {
  it('judul dan H1 "Panduan admin dan staf"', () => {
    expect(ADMIN).toMatch(/<title>Panduan admin dan staf[^<]*<\/title>/);
    const h1 = (ADMIN.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "";
    expect(h1.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()).toBe("Panduan admin dan staf");
  });

  it("bagian #peran, #kartu-event, #hak ada", () => {
    for (const id of ["peran", "kartu-event", "hak"]) {
      expect(ADMIN).toMatch(new RegExp(`<section[^>]*\\sid="${id}"`));
    }
  });

  it("#peran menyebut keempat peran staf", () => {
    const s = bagian(ADMIN, "peran");
    for (const p of ["Admin", "EO", "Keuangan", "Pengurus"]) expect(s).toContain(`<b>${p}</b>`);
  });

  it("tabel hak #hak lima peran: Member | Admin | EO | Keuangan | Pengurus", () => {
    const s = bagian(ADMIN, "hak");
    const th = [...s.matchAll(/<th>([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(th).toEqual(["Kegiatan", "Member", "Admin", "EO", "Keuangan", "Pengurus"]);
    const hak = arrayJs(ADMIN, "hak");
    expect(Array.isArray(hak) && hak.length > 0).toBe(true);
    for (const r of hak) expect(r).toHaveLength(6);
  });

  it("FAQ dari array JS berbentuk benar", () => {
    const faq = arrayJs(ADMIN, "faq");
    expect(Array.isArray(faq) && faq.length > 0).toBe(true);
    for (const r of faq) expect(r).toHaveLength(2);
  });

  it("teks tombol staf ada di panduan dan di frontend", () => {
    cekPasangan(ADMIN, [
      ["+ Buat Event Baru", "EventManagementPage.jsx"],
      ["Status Bayar Peserta", "KelolaPesertaPage.jsx"],
      ["Simpan pot (N)", "EventTeamsPage.jsx", "`Simpan pot${"],
      ["Buat round robin", "EventMatchesPage.jsx"],
      ["Tutup voting", "MotmVoting.jsx"],
      ["Suara seri, pilih MOTM", "MotmVoting.jsx"],
    ]);
  });

  it("\"Tandai selesai\" di #kartu-event (tombol kartu event) dan di #pertandingan (tombol pertandingan)", () => {
    cekPasangan(bagian(ADMIN, "kartu-event"), [["Tandai selesai", "aksiEvent.js", 'label: "Tandai selesai"']]);
    cekPasangan(bagian(ADMIN, "pertandingan"), [
      ["Tandai selesai", "EventMatchesPage.jsx"],
      ["Tandai terjadwal", "EventMatchesPage.jsx"],
    ]);
  });

  it("\"Unverified\" di #user (Kelola User)", () => {
    cekPasangan(bagian(ADMIN, "user"), [["Unverified", "saringUser.js"]]);
  });

  describe("sel kunci tabel hak cocok dengan kapabilitas.js", () => {
    const KOLOM = { Admin: 2, EO: 3, Keuangan: 4, Pengurus: 5 };
    const ROLE = { Admin: "admin", EO: "eo", Keuangan: "keuangan", Pengurus: "pengurus" };
    const hak = arrayJs(ADMIN, "hak") || [];
    const boleh = (sel) => sel !== "\u2014" && /^Ya\b/.test(sel);
    for (const [baris, peran, kap, harap] of [
      ["Mengubah status bayar dan catatan peserta", "EO", KAP.UBAH_PEMBAYARAN, false],
      ["Mengubah status bayar dan catatan peserta", "Keuangan", KAP.UBAH_PEMBAYARAN, true],
      ["Melihat No. HP pemain lain", "Pengurus", KAP.LIHAT_NO_HP, false],
      ["Laporan PO (daftar pesanan dan rekap)", "Keuangan", KAP.LIHAT_LAPORAN_PO, false],
    ]) {
      it(`${baris} / ${peran} = ${harap ? "boleh" : "tidak"}`, () => {
        const r = hak.find((x) => x[0] === baris);
        expect(r, `baris "${baris}"`).toBeTruthy();
        const sel = r[KOLOM[peran]];
        expect(sel).toBe(harap ? "Ya" : "\u2014");
        expect(boleh(sel)).toBe(harap);
        expect(bisa({ role: ROLE[peran] }, kap)).toBe(harap);
      });
    }
  });
});

describe("indeks panduan", () => {
  it('kartu "Saya member" dan "Saya admin atau staf" menuju file yang ada', () => {
    expect(INDEKS).toMatch(/<a href="panduan-member\.html"[^>]*><strong>Saya member<\/strong>/);
    expect(INDEKS).toMatch(/<a href="panduan-admin\.html"[^>]*><strong>Saya admin atau staf<\/strong>/);
    expect(INDEKS).not.toMatch(/<strong>Saya admin<\/strong>/);
  });

  it("kartu staf menyebut empat peran, kartu member menyebut voting MOTM", () => {
    const staf = (INDEKS.match(/<strong>Saya admin atau staf<\/strong><span>([^<]*)<\/span>/) || [])[1] || "";
    for (const p of ["Admin", "EO", "Keuangan", "Pengurus"]) expect(staf).toContain(p);
    const member = (INDEKS.match(/<strong>Saya member<\/strong><span>([^<]*)<\/span>/) || [])[1] || "";
    expect(member).toContain("voting MOTM");
  });
});

describe("indeks panduan: kartu EO dan Pengurus", () => {
  it('kartu "Saya EO" -> panduan-eo.html dan "Saya pengurus" -> panduan-pengurus.html, file ada', () => {
    expect(INDEKS).toMatch(/<a href="panduan-eo\.html"[^>]*><strong>Saya EO<\/strong>/);
    expect(INDEKS).toMatch(/<a href="panduan-pengurus\.html"[^>]*><strong>Saya pengurus<\/strong>/);
    expect(fs.existsSync(path.join(DIR, "panduan-eo.html"))).toBe(true);
    expect(fs.existsSync(path.join(DIR, "panduan-pengurus.html"))).toBe(true);
  });

  it("panduan admin: #peran menautkan panduan-eo.html dan panduan-pengurus.html", () => {
    const s = bagian(ADMIN, "peran");
    expect(s).toContain('href="panduan-eo.html"');
    expect(s).toContain('href="panduan-pengurus.html"');
  });
});

describe("panduan EO", () => {
  it('judul dan H1 "Panduan EO"', () => {
    expect(EO).toMatch(/<title>Panduan EO[^<]*<\/title>/);
    expect(teksH1(EO)).toBe("Panduan EO");
  });

  it("semua bagian rencana 3.1 ada", () => {
    for (const id of [
      "mulai", "siklus", "buat-event", "kartu-event", "peserta", "tunggu", "drawing",
      "pertandingan", "motm", "kehadiran", "merch", "tidak-bisa", "faq",
    ]) {
      expect(EO, `#${id}`).toMatch(new RegExp(`<section[^>]*\\sid="${id}"`));
    }
  });

  it("label per bagian ada di panduan dan di frontend/src", () => {
    cekPasangan(bagian(EO, "buat-event"), [["+ Buat Event Baru", "EventManagementPage.jsx"]]);
    cekPasangan(bagian(EO, "kartu-event"), [["Tandai selesai", "aksiEvent.js", 'label: "Tandai selesai"']]);
    cekPasangan(bagian(EO, "peserta"), [["Kelola Peserta", "KelolaPesertaPage.jsx"]]);
    cekPasangan(bagian(EO, "tunggu"), [
      ["Masukkan ke daftar tunggu", "daftarTunggu.js"],
      ["Jadikan peserta", "KelolaPesertaPage.jsx"],
    ]);
    cekPasangan(bagian(EO, "drawing"), [
      ["Simpan pot (N)", "EventTeamsPage.jsx", "`Simpan pot${"],
      ["Acak ulang", "EventTeamsPage.jsx"],
      ["Simpan hasil", "EventTeamsPage.jsx"],
      ["Acak Tim", "PengaturanDrawing.jsx"],
      [
        "Pengaturan hanya dipakai untuk mengacak dan tidak disimpan. Perubahan hilang bila halaman dimuat ulang.",
        "PengaturanDrawing.jsx",
      ],
    ]);
    cekPasangan(bagian(EO, "pertandingan"), [
      ["Buat round robin", "EventMatchesPage.jsx"],
      ["Tambah gol / kartu", "EventMatchesPage.jsx"],
      ["Tandai selesai", "EventMatchesPage.jsx"],
      ["Tandai terjadwal", "EventMatchesPage.jsx"],
    ]);
    cekPasangan(bagian(EO, "motm"), [
      ["Tutup voting", "MotmVoting.jsx"],
      ["Daftar pemilih", "MotmVoting.jsx"],
      ["Suara seri, pilih MOTM", "MotmVoting.jsx"],
      ["Tetapkan MOTM", "EventMatchesPage.jsx"],
      ["Hapus MOTM", "EventMatchesPage.jsx"],
    ]);
    // Entity HTML di kedua sisi: panduan dan JSX sama-sama menulis "&amp;".
    cekPasangan(bagian(EO, "kehadiran"), [
      ["Simpan kehadiran", "AttendancePanel.jsx"],
      ["Konfirmasi &amp; beri poin", "AttendancePanel.jsx"],
    ]);
    cekPasangan(bagian(EO, "merch"), [
      ["Tambah Barang", "MerchandisePage.jsx"],
      ["Pesanan &amp; Rekap", "MerchandisePage.jsx"],
      ["Ubah status ke", "MerchandiseOrdersPage.jsx"],
      ["Terapkan", "MerchandiseOrdersPage.jsx"],
      ["Unduh CSV", "MerchandiseOrdersPage.jsx"],
    ]);
  });

  it('#peserta: status bayar "hanya dilihat"', () => {
    expect(bagian(EO, "peserta")).toContain("hanya dilihat");
  });

  it("di luar #tidak-bisa dan faq tidak ada label keuangan (case-insensitive)", () => {
    expect(labelDiLuarBatas(EO, LABEL_LARANGAN_EO, true)).toEqual([]);
  });

  it("#tidak-bisa EO memang menyebut posting dan laporan keuangan (pemotong tidak kosong)", () => {
    const s = bagian(EO, "tidak-bisa");
    expect(s).toContain("Posting jurnal");
    expect(s).toContain("Batalkan posting");
    expect(s).toContain("Laporan keuangan");
    expect(tanpaTidakBisaDanFaq(EO)).not.toContain('id="tidak-bisa"');
    expect(tanpaTidakBisaDanFaq(EO)).not.toContain("const faq = [");
  });

  it("klaim peran EO cocok dengan kapabilitas.js", () => {
    const eo = { role: "eo" };
    for (const kap of [KAP.UBAH_PEMBAYARAN, KAP.KELOLA_KEUANGAN, KAP.LIHAT_LAPORAN_KEUANGAN, KAP.KELOLA_USER, KAP.KELOLA_PEMAIN]) {
      expect(kap, "konstanta KAP ada").toBeTruthy();
      expect(bisa(eo, kap), kap).toBe(false);
    }
    for (const kap of [KAP.KELOLA_EVENT, KAP.KELOLA_MERCHANDISE, KAP.LIHAT_NO_HP, KAP.DRAWING_GENERIK, KAP.LIHAT_PEMBAYARAN]) {
      expect(kap, "konstanta KAP ada").toBeTruthy();
      expect(bisa(eo, kap), kap).toBe(true);
    }
  });

  it("FAQ dari array JS berbentuk benar", () => {
    const faq = arrayJs(EO, "faq");
    expect(Array.isArray(faq) && faq.length > 0).toBe(true);
    for (const r of faq) expect(r).toHaveLength(2);
  });
});

describe("panduan Pengurus", () => {
  it('judul dan H1 "Panduan Pengurus"', () => {
    expect(PENGURUS).toMatch(/<title>Panduan Pengurus[^<]*<\/title>/);
    expect(teksH1(PENGURUS)).toBe("Panduan Pengurus");
  });

  it("semua bagian rencana 3.2 ada", () => {
    for (const id of ["mulai", "laporan-keuangan", "keuangan-event", "laporan-po", "tidak-bisa", "faq"]) {
      expect(PENGURUS, `#${id}`).toMatch(new RegExp(`<section[^>]*\\sid="${id}"`));
    }
  });

  it("label per bagian ada di panduan dan di frontend/src", () => {
    cekPasangan(bagian(PENGURUS, "laporan-keuangan"), [
      ["Buku Jurnal", "KeuanganPage.jsx"],
      // Tombol filter Periode (hanya menerapkan filter, bukan aksi tulis).
      ['"Terapkan"', "KeuanganPage.jsx", "Terapkan"],
      ['"Dari"', "KeuanganPage.jsx", ">Dari</label>"],
      ['"Sampai"', "KeuanganPage.jsx", ">Sampai</label>"],
      ["Unduh CSV", "KeuanganPage.jsx"],
      ["Belum diposting", "KeuanganPage.jsx"],
    ]);
    cekPasangan(bagian(PENGURUS, "keuangan-event"), [
      ["Hanya-baca: rekap dan posting jurnal diisi oleh bagian keuangan atau admin.", "EventKeuanganPage.jsx"],
      ["Belum diposting", "EventKeuanganPage.jsx"],
    ]);
    cekPasangan(bagian(PENGURUS, "laporan-po"), [
      ["Hanya-baca: status pesanan diubah oleh EO atau admin.", "MerchandiseOrdersPage.jsx"],
      ["Pesanan &amp; Rekap", "MerchandisePage.jsx"],
      ["Unduh CSV", "MerchandiseOrdersPage.jsx"],
    ]);
  });

  it("di luar #tidak-bisa dan faq tidak ada label aksi tulis", () => {
    expect(labelDiLuarBatas(PENGURUS, LABEL_LARANGAN_PENGURUS)).toEqual([]);
  });

  it("klaim peran Pengurus cocok dengan kapabilitas.js: hanya dua laporan", () => {
    const boleh = new Set([KAP.LIHAT_LAPORAN_KEUANGAN, KAP.LIHAT_LAPORAN_PO]);
    const semua = Object.values(KAP);
    expect(semua.length).toBeGreaterThan(2);
    for (const kap of semua) expect(bisa({ role: "pengurus" }, kap), kap).toBe(boleh.has(kap));
  });

  it("FAQ dari array JS berbentuk benar", () => {
    const faq = arrayJs(PENGURUS, "faq");
    expect(Array.isArray(faq) && faq.length > 0).toBe(true);
    for (const r of faq) expect(r).toHaveLength(2);
  });
});

describe("panduan EO dan Pengurus: kontrol negatif pemeriksa label", () => {
  /** Sisipkan paragraf tepat sesudah tag pembuka <section ... id="<id>">, pada salinan string. */
  function sisipkan(src, id, teks) {
    const m = src.match(new RegExp(`<section[^>]*\\sid="${id}"[^>]*>`));
    expect(m, `#${id}`).toBeTruthy();
    const i = m.index + m[0].length;
    return `${src.slice(0, i)}<p>Tekan "${teks}".</p>${src.slice(i)}`;
  }

  it("EO: label keuangan di #peserta terdeteksi, di #tidak-bisa tidak", () => {
    for (const label of LABEL_LARANGAN_EO) {
      expect(labelDiLuarBatas(sisipkan(EO, "peserta", label), LABEL_LARANGAN_EO, true)).toEqual([label]);
      // huruf kecil juga tertangkap (case-insensitive)
      expect(labelDiLuarBatas(sisipkan(EO, "merch", label.toLowerCase()), LABEL_LARANGAN_EO, true)).toEqual([label]);
      expect(labelDiLuarBatas(sisipkan(EO, "tidak-bisa", label), LABEL_LARANGAN_EO, true)).toEqual([]);
    }
  });

  it("Pengurus: label tulis di #laporan-keuangan terdeteksi, di #tidak-bisa tidak", () => {
    for (const label of LABEL_LARANGAN_PENGURUS) {
      expect(labelDiLuarBatas(sisipkan(PENGURUS, "laporan-keuangan", label), LABEL_LARANGAN_PENGURUS)).toContain(label);
      expect(labelDiLuarBatas(sisipkan(PENGURUS, "mulai", label), LABEL_LARANGAN_PENGURUS)).toContain(label);
      expect(labelDiLuarBatas(sisipkan(PENGURUS, "tidak-bisa", label), LABEL_LARANGAN_PENGURUS)).toEqual([]);
    }
  });

  it("isi faq hanya dikecualikan di dalam array faq, bukan bila disalin ke luar", () => {
    const faqEo = (EO.match(/const faq = (\[[\s\S]*?\r?\n\]);/) || [])[1];
    expect(faqEo).toBeTruthy();
    expect(labelDiLuarBatas(EO.replace("</footer>", `</footer><p>${faqEo}</p>`), LABEL_LARANGAN_EO, true).length).toBeGreaterThan(0);
    const faqPg = (PENGURUS.match(/const faq = (\[[\s\S]*?\r?\n\]);/) || [])[1];
    expect(faqPg).toBeTruthy();
    expect(labelDiLuarBatas(PENGURUS.replace("</footer>", `</footer><p>${faqPg}</p>`), LABEL_LARANGAN_PENGURUS).length).toBeGreaterThan(0);
  });
});

describe("panduan admin dan EO: kartu event Selesai, Keuangan, Ubah status", () => {
  const KARTU = "EventManagementPage.jsx";
  const PERAN = { Admin: "admin", EO: "eo", Keuangan: "keuangan", Pengurus: "pengurus", Member: "user" };

  /**
   * Penyebutan tombol kartu khusus Admin/Keuangan di luar #tidak-bisa dan faq panduan EO.
   * #merch ikut dibuang untuk "Ubah status": di sana label itu (dan "Ubah status ke") milik pesanan merchandise.
   */
  function aksiKartuTerlarangEo(src) {
    const sisa = tanpaTidakBisaDanFaq(src);
    const hasil = [];
    if (sisa.replace(bagian(sisa, "merch"), "").includes("Ubah status")) hasil.push("Ubah status");
    if (/"Keuangan"/.test(sisa) || /<li><b>Keuangan<\/b>/.test(bagian(sisa, "kartu-event"))) hasil.push("Keuangan");
    return hasil;
  }

  it("admin #kartu-event: label tombol dan dialog ada di panduan dan di kartu", () => {
    cekPasangan(bagian(ADMIN, "kartu-event"), [
      ["<b>Keuangan</b> (Admin dan Keuangan; EO tidak punya)", "aksiEvent.js", 'keuangan: { label: "Keuangan"'],
      ["<b>Ubah status</b> (hanya Admin)", "aksiEvent.js", 'ubahStatus: { label: "Ubah status"'],
      ['"Status baru"', KARTU, ">Status baru</label>"],
    ]);
    const kartu = bacaFe(KARTU);
    expect(kartu).toContain("aksiKartuEvent(");
    expect(kartu).toContain("useBisa(KAP.KELOLA_KEUANGAN)");
    expect(kartu).toContain("useBisa(KAP.UBAH_STATUS_EVENT_TERKUNCI)");
  });

  for (const [baris, kap] of [
    ['Tombol "Ubah status" di kartu event (termasuk membuka lagi event Selesai)', KAP.UBAH_STATUS_EVENT_TERKUNCI],
    ['Tombol "Keuangan" di kartu event (kecuali Draft)', KAP.KELOLA_KEUANGAN],
  ]) {
    it(`tabel hak admin, semua peran = ${kap}: ${baris}`, () => {
      expect(kap, "konstanta KAP ada").toBeTruthy();
      const r = (arrayJs(ADMIN, "hak") || []).find((x) => x[0] === baris);
      expect(r, `baris "${baris}"`).toBeTruthy();
      ["Member", "Admin", "EO", "Keuangan", "Pengurus"].forEach((peran, i) => {
        // Sel "tidak" boleh diberi keterangan, mis. Pengurus: "\u2014 (lewat Detail event)".
        expect(r[i + 1], peran).toMatch(bisa({ role: PERAN[peran] }, kap) ? /^Ya$/ : /^\u2014( \(.+\))?$/);
      });
    });
  }

  it("admin: tombol tersisa di kartu Selesai per peran cocok dengan kapabilitas", () => {
    const s = bagian(ADMIN, "kartu-event");
    expect(kartuHanyaLihat({ status: "completed" })).toBe(true);
    expect(kartuHanyaLihat({ status: "closed" })).toBe(false);
    for (const [peran, teks] of [
      ["Admin", '<b>Admin</b>: "Detail", "Keuangan", dan "Ubah status".'],
      ["Keuangan", '<b>Keuangan</b>: "Detail" dan "Keuangan".'],
      ["EO", '<b>EO, Pengurus, dan member</b>: "Detail" saja.'],
    ]) {
      expect(s).toContain(teks);
      const user = { role: PERAN[peran] };
      expect(teks.includes('"Keuangan"'), peran).toBe(bisa(user, KAP.KELOLA_KEUANGAN));
      expect(teks.includes('"Ubah status"'), peran).toBe(bisa(user, KAP.UBAH_STATUS_EVENT_TERKUNCI));
    }
  });

  it('admin: Keuangan "semua status kecuali Draft" cocok dengan bolehAksiKeuangan', () => {
    expect(bagian(ADMIN, "kartu-event")).toMatch(/<b>Keuangan<\/b>[^<]*semua status kecuali Draft/);
    const tampil = ["draft", "open", "closed", "completed"].filter((status) => bolehAksiKeuangan({ status }));
    expect(tampil).toEqual(["open", "closed", "completed"]);
  });

  // Panduan meringkas alasan nonaktif (bukan kutipan persis), jadi yang dikunci adalah faktanya.
  it("admin: alasan pilihan status nonaktif cocok dengan pilihanUbahStatus", () => {
    expect(bagian(ADMIN, "kartu-event")).toContain(
      "Draft dan Dibuka tidak bisa dipilih bila tim sudah disimpan atau kehadiran sudah dikonfirmasi",
    );
    for (const [syarat, awalan] of [
      [{ _count: { assignments: 1 } }, "Tim sudah disimpan"],
      [{ kehadiranDikonfirmasiPada: "2026-01-02T00:00:00.000Z" }, "Kehadiran sudah dikonfirmasi"],
    ]) {
      const pilihan = pilihanUbahStatus({ status: "completed", ...syarat });
      const mati = pilihan.filter((p) => p.disabled && p.value !== "completed");
      expect(mati.map((p) => p.label)).toEqual(["Draft", "Dibuka"]);
      for (const p of mati) expect(p.alasan.startsWith(awalan), p.alasan).toBe(true);
      expect(pilihan.find((p) => p.label === "Ditutup").disabled).toBe(false);
    }
    const bebas = pilihanUbahStatus({ status: "completed" });
    expect(bebas.filter((p) => p.disabled).map((p) => p.label)).toEqual(["Selesai"]);
  });

  it("admin dan EO: kutipan konfirmasi Tandai selesai sama dengan teksKonfirmasiSelesai", () => {
    const teks = teksKonfirmasiSelesai({ judul: "\u2026", kehadiranDikonfirmasiPada: "2026-01-02T00:00:00.000Z" });
    for (const src of [ADMIN, EO]) expect(bagian(src, "kartu-event")).toContain(teks);
  });

  it("EO: Ubah status dan Keuangan kartu bukan aksi EO, sesuai kapabilitas", () => {
    expect(bisa({ role: "eo" }, KAP.UBAH_STATUS_EVENT_TERKUNCI)).toBe(false);
    expect(bisa({ role: "eo" }, KAP.KELOLA_KEUANGAN)).toBe(false);
    expect(aksiKartuTerlarangEo(EO)).toEqual([]);
    expect(bagian(EO, "tidak-bisa")).toContain('Tombol "Ubah status" di kartu event hanya tampil untuk Admin.');
  });

  it("EO: koreksi setelah Selesai lewat Admin (kartu event, tidak bisa, faq)", () => {
    const s = bagian(EO, "kartu-event");
    expect(s).toContain('Tombol yang tersisa untuk EO hanya "Detail".');
    expect(s).toContain("minta Admin mengembalikan status ke Ditutup");
    expect(bagian(EO, "tidak-bisa")).toContain("minta Admin mengembalikan statusnya ke Ditutup");
    const faq = arrayJs(EO, "faq") || [];
    expect(faq.some(([, jawab]) => jawab.includes("minta Admin mengembalikan status ke Ditutup"))).toBe(true);
  });

  // Rencana 2026-12-30-perbaikan-event-selesai, bagian 4.
  it("admin dan EO: Tutup voting di Detail event Selesai, manual tetap perlu Ditutup (M2)", () => {
    for (const [nama, src, idMotm] of [["admin", ADMIN, "pertandingan"], ["EO", EO, "motm"]]) {
      const s = bagian(src, idMotm);
      expect(s, nama).toMatch(/bisa menekan "Tutup voting" di bagian MOTM pada Detail event, asalkan sudah ada suara\./);
      expect(s, nama).toContain("Menetapkan MOTM manual tetap perlu status Ditutup");
      expect(bagian(src, "kartu-event"), nama).toContain('Bila voting MOTM event Selesai itu masih terbuka, tombol "Tutup voting" tampil di bagian MOTM (aktif bila sudah ada suara).');
      expect(src, nama).not.toContain("EO tidak bisa menutup voting");
    }
    expect(bagian(EO, "kartu-event")).toContain("Voting MOTM yang masih terbuka bisa ditutup di sana.");
    const faq = arrayJs(EO, "faq") || [];
    expect(faq.some(([, jawab]) => jawab.includes("Voting MOTM yang belum ditutup juga bisa ditutup di Detail"))).toBe(true);
    // Fakta di layar: tombolnya ada, butuh suara, dan admin serta EO punya kelolaEvent.
    const voting = bacaFe("MotmVoting.jsx");
    expect(voting).toContain("Tutup voting");
    expect(voting).toContain("disabled={busy || data.jumlahSuara === 0}");
    expect(bacaFe("EventDetailPage.jsx")).toContain("kelolaVoting={kelolaVoting}");
    for (const role of ["admin", "eo"]) expect(bisa({ role }, KAP.KELOLA_EVENT), role).toBe(true);
  });

  it("admin dan EO: status Selesai tidak ada di formulir Edit (M5)", () => {
    for (const src of [ADMIN, EO]) {
      expect(bagian(src, "kartu-event")).toMatch(/<b>Tandai selesai<\/b>[^<]*Status Selesai tidak ada di formulir Edit\./);
    }
    expect(bacaFe(KARTU)).toContain("Untuk menyelesaikan event, pakai tombol Tandai selesai di kartu event; tombol tampil setelah status Ditutup dan tanggal event lewat.");
  });

  it("admin dan EO: #kartu-event menjelaskan tombol berlabel dan \"Lainnya\", bukan baris ikon", () => {
    for (const src of [ADMIN, EO]) {
      expect(bagian(src, "kartu-event")).toContain('"Lainnya"');
      expect(src).not.toContain("baris tombol ikon");
    }
    expect(bacaFe("AksiKartuEvent.jsx")).toContain("Lainnya");
  });

  it("admin dan EO: tombol utama per tahap di panduan = aksiKartuEvent", () => {
    const now = new Date("2027-01-02T00:00:00Z");
    const utama = (status, lewat, extra = {}, tim = 0, peserta = 5) =>
      aksiKartuEvent(
        { id: 1, jenis: "football", status, tglEvent: lewat ? "2027-01-01T00:00:00Z" : "2027-01-03T00:00:00Z", _count: { participants: peserta, assignments: tim }, ...extra },
        { kelolaKeuangan: true, ubahStatusTerkunci: true },
        { loading: false, memuatDaftar: false, now },
      ).utama.label;
    const tahap = {
      Draft: [utama("draft", false)],
      Dibuka: [utama("open", false), utama("open", true)],
      "Ditutup, tanggal event belum lewat": [
        utama("closed", false),
        utama("closed", false, {}, 5),
        utama("closed", false, { jenis: "non_football" }),
      ],
      "Ditutup, tanggal event sudah lewat": [
        utama("closed", true, {}, 5),
        utama("closed", true, { kehadiranDikonfirmasiPada: "2027-01-01T12:00:00Z" }, 5),
      ],
    };
    expect(utama("closed", false, {}, 0, 0)).toBe(utama("closed", false, { jenis: "non_football" }));
    for (const src of [ADMIN, EO]) {
      for (const [nama, label] of Object.entries(tahap)) {
        const baris = bagian(src, "kartu-event").split("<li>").find((b) => b.startsWith(`<b>${nama}</b>:`));
        expect(baris, nama).toBeTruthy();
        expect([...baris.matchAll(/"([^"]+)"/g)].map((m) => m[1]), nama).toEqual(label);
      }
    }
  });

  it("admin dan EO: Perlu tindakan hanya event Ditutup (M1)", () => {
    expect(bagian(ADMIN, "peran")).toContain('Kartu "Perlu tindakan" (event Ditutup yang sudah lewat dan kehadirannya belum dikonfirmasi)');
    expect(bagian(ADMIN, "kehadiran")).toContain('Event yang telanjur Selesai tidak muncul di "Perlu tindakan"');
    expect(bagian(EO, "mulai")).toMatch(/<b>Perlu tindakan<\/b>Event Ditutup yang tanggalnya sudah lewat/);
    expect(bagian(EO, "mulai")).toContain("Event yang telanjur Selesai tidak muncul di sini");
    expect(bacaFe("BerandaPage.jsx")).toContain("Tidak ada event Ditutup yang sudah lewat dan kehadirannya belum dikonfirmasi.");
  });

  it('admin: dialog Ubah status event Selesai sudah memilih "Ditutup" (M3)', () => {
    expect(bagian(ADMIN, "kartu-event")).toContain('Untuk koreksi event Selesai, pakai "Ditutup" (sudah terpilih).');
    expect(statusAwalUbahStatus({ status: "completed" })).toBe("closed");
  });

  it("kontrol negatif: aksi terlarang di kartu EO terdeteksi, label pesanan merchandise tidak", () => {
    const tambah = (id, teks) => {
      const s = bagian(EO, id);
      expect(s, `#${id}`).not.toBe("");
      return EO.replace(s, () => `${s}${teks}`);
    };
    expect(bagian(EO, "merch")).toContain("Ubah status ke");
    expect(aksiKartuTerlarangEo(tambah("kartu-event", "<li><b>Ubah status</b>: semua status.</li>"))).toEqual(["Ubah status"]);
    expect(aksiKartuTerlarangEo(tambah("kartu-event", "<li><b>Keuangan</b>: rekap.</li>"))).toEqual(["Keuangan"]);
    expect(aksiKartuTerlarangEo(tambah("peserta", '<p>Tekan "Keuangan".</p>'))).toEqual(["Keuangan"]);
    expect(aksiKartuTerlarangEo(tambah("merch", '<p>Pilih "Ubah status ke".</p>'))).toEqual([]);
    expect(aksiKartuTerlarangEo(tambah("tidak-bisa", '<p>"Ubah status" dan "Keuangan".</p>'))).toEqual([]);
  });
});
