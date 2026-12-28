/**
 * T5 (penguji), panduan statis (docs/rencana/2026-12-28-update-panduan.md, D1-D7).
 * Mengunci tiga file panduan HTML di docs/panduan/:
 * - satu dokumen (<html sekali), akhir baris konsisten (semua CRLF atau semua LF), setiap href="#x" punya id="x", id unik;
 * - semua nomor berbentuk HP adalah dummy 0812 0000 xxxx / 08120000xxxx (pagar pengaman 3);
 * - bagian dan teks tombol penting ada, di panduan DAN di frontend/src/<file> (pasangan [teks, file]);
 * - sel kunci tabel hak admin cocok dengan backend/services/kapabilitas.js;
 * - teks usang tidak muncul lagi.
 * Tidak menyentuh database. Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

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
};
const MEMBER = FILES["panduan-member.html"];
const ADMIN = FILES["panduan-admin.html"];
const INDEKS = FILES["panduan-pengguna.html"];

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

describe("panduan statis: struktur ketiga file", () => {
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

  it("ketiga file memakai tanggal footer yang sama", () => {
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

  it("\"Tandai selesai\" di #kartu-event (ikon kartu event) dan di #pertandingan (tombol pertandingan)", () => {
    cekPasangan(bagian(ADMIN, "kartu-event"), [["Tandai selesai", "EventManagementPage.jsx"]]);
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
