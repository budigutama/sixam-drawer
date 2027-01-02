/**
 * Susunan aksi kartu event untuk pengelola event: aksiKartuEvent di frontend/src/aksiEvent.js.
 * Daftar aksi lama ditulis ulang di sini dari JSX kartu lama, sengaja tanpa memakai helper yang diuji.
 * Data dummy saja.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { aksiKartuEvent } from "../../frontend/src/aksiEvent.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");

const NOW = new Date("2026-12-28T10:00:00.000Z");
const LEWAT = "2026-12-27T07:00:00.000Z";
const NANTI = "2026-12-29T07:00:00.000Z";
const ADMIN = { kelolaKeuangan: true, ubahStatusTerkunci: true };
const EO = { kelolaKeuangan: false, ubahStatusTerkunci: false };

const ev = ({ status = "closed", jenis = "football", peserta = 0, tim = 0, dikonfirmasi = false, tgl = NANTI } = {}) => ({
  id: 1,
  judul: "Event Uji 1",
  status,
  jenis,
  tglEvent: tgl,
  kehadiranDikonfirmasiPada: dikonfirmasi ? "2026-12-27T12:00:00.000Z" : null,
  _count: { participants: peserta, assignments: tim },
});
const susun = (event, izin = ADMIN, opsi = {}) => aksiKartuEvent(event, izin, { now: NOW, ...opsi });
const semua = (h) => [...(h.utama ? [h.utama] : []), ...h.terlihat, ...h.menu];
const kunci = (daftar) => daftar.map((a) => a.kunci);
const ringkas = (h) => [h.utama?.kunci ?? null, kunci(h.terlihat).join(" "), kunci(h.menu).join(" ")];

/** Aksi yang tampil di kartu lama, ditulis ulang dari JSX lama. */
function aksiLama(e, izin) {
  const hasil = ["detail"];
  if (izin.kelolaKeuangan && e.status !== "draft") hasil.push("keuangan");
  if (e.status === "completed") {
    if (izin.ubahStatusTerkunci) hasil.push("ubahStatus");
    return hasil;
  }
  const fb = !e.jenis || e.jenis === "football";
  const jmlTim = e._count ? e._count.assignments : undefined;
  const adaTim = jmlTim === undefined ? e.status !== "draft" : jmlTim > 0;
  hasil.push("edit", "peserta");
  if (fb) hasil.push("tim");
  if (fb && adaTim && e.status === "closed") hasil.push("pertandingan");
  hasil.push("dokumentasi");
  if (["draft", "closed"].includes(e.status) && !e.kehadiranDikonfirmasiPada && !(jmlTim > 0)) hasil.push("buka");
  if (e.status === "open") hasil.push("tutup");
  if (e.status === "closed") hasil.push("kehadiran");
  if (e.status === "closed" && Date.parse(e.tglEvent) <= NOW.getTime()) hasil.push("selesai");
  if (izin.ubahStatusTerkunci) hasil.push("ubahStatus");
  hasil.push("hapus");
  return hasil;
}

const KOMBINASI = [];
for (const status of ["draft", "open", "closed", "completed"])
  for (const jenis of ["football", "non_football"])
    for (const peserta of [0, 5])
      for (const tim of [0, 4])
        for (const dikonfirmasi of [false, true])
          for (const tgl of [LEWAT, NANTI])
            for (const [peran, izin] of [["admin", ADMIN], ["eo", EO]])
              KOMBINASI.push({ nama: JSON.stringify({ status, jenis, peserta, tim, dikonfirmasi, tgl, peran }), peran, izin, event: ev({ status, jenis, peserta, tim, dikonfirmasi, tgl }) });

describe("aksiKartuEvent: kesetaraan dengan kartu lama", () => {
  it("semua 256 kombinasi: himpunan aksi sama persis, tanpa dobel", () => {
    expect(KOMBINASI).toHaveLength(256);
    for (const { nama, izin, event } of KOMBINASI) {
      expect(kunci(semua(susun(event, izin))).sort(), nama).toEqual(aksiLama(event, izin).sort());
    }
  });

  it("data tidak lengkap (_count/jenis tidak ada, tanggal tidak valid, status tak dikenal) tetap setara", () => {
    for (const status of ["draft", "open", "closed", "completed", "aneh"]) {
      for (const tglEvent of [LEWAT, NANTI, null, "bukan-tanggal"]) {
        const event = { id: 1, judul: "Event Uji 1", status, tglEvent };
        // Date.parse(null) = NaN, jadi aksiLama tidak menganggapnya lewat.
        expect(kunci(semua(susun(event))).sort(), `${status} ${tglEvent}`).toEqual(aksiLama(event, ADMIN).sort());
      }
    }
  });

  it("event kosong -> tanpa aksi", () => {
    expect(aksiKartuEvent(null, ADMIN)).toEqual({ utama: null, terlihat: [], menu: [] });
  });

  it("izin dan opsi kosong: tanpa aksi berizin, tidak melempar", () => {
    const k = kunci(semua(aksiKartuEvent(ev())));
    expect(k).not.toContain("keuangan");
    expect(k).not.toContain("ubahStatus");
  });
});

// Susunan untuk admin; baris EO = baris yang sama tanpa keuangan dan ubahStatus.
const SUSUNAN = [
  ["draft fb", { status: "draft", peserta: 5 }, "buka", "detail edit", "peserta tim dokumentasi ubahStatus hapus"],
  ["draft fb tanpa peserta", { status: "draft" }, "buka", "detail edit", "peserta tim dokumentasi ubahStatus hapus"],
  ["draft tanggal lewat", { status: "draft", tgl: LEWAT }, "buka", "detail edit", "peserta tim dokumentasi ubahStatus hapus"],
  ["draft non-fb", { status: "draft", jenis: "non_football" }, "buka", "detail edit", "peserta dokumentasi ubahStatus hapus"],
  ["draft sudah ada tim", { status: "draft", peserta: 5, tim: 4 }, "peserta", "detail edit", "tim dokumentasi ubahStatus hapus"],
  ["open sebelum tanggal", { status: "open", peserta: 5 }, "peserta", "detail tutup", "edit tim dokumentasi keuangan ubahStatus hapus"],
  ["open sebelum tanggal non-fb", { status: "open", jenis: "non_football" }, "peserta", "detail tutup", "edit dokumentasi keuangan ubahStatus hapus"],
  ["open tanggal lewat", { status: "open", peserta: 5, tgl: LEWAT }, "tutup", "detail peserta", "edit tim dokumentasi keuangan ubahStatus hapus"],
  ["open tanggal tepat now", { status: "open", peserta: 5, tgl: NOW.toISOString() }, "tutup", "detail peserta", "edit tim dokumentasi keuangan ubahStatus hapus"],
  ["closed sebelum tanggal, ada peserta", { peserta: 5 }, "tim", "detail peserta", "edit kehadiran dokumentasi keuangan buka ubahStatus hapus"],
  ["closed sebelum tanggal, tanpa peserta", {}, "peserta", "detail edit", "tim kehadiran dokumentasi keuangan buka ubahStatus hapus"],
  ["closed sebelum tanggal, ada tim", { peserta: 5, tim: 4 }, "pertandingan", "detail peserta", "edit tim kehadiran dokumentasi keuangan ubahStatus hapus"],
  ["closed sebelum tanggal, non-fb", { jenis: "non_football", peserta: 5 }, "peserta", "detail edit", "kehadiran dokumentasi keuangan buka ubahStatus hapus"],
  ["closed lewat, ada tim", { peserta: 5, tim: 4, tgl: LEWAT }, "kehadiran", "detail pertandingan", "edit peserta tim dokumentasi keuangan selesai ubahStatus hapus"],
  ["closed tepat now, ada tim", { peserta: 5, tim: 4, tgl: NOW.toISOString() }, "kehadiran", "detail pertandingan", "edit peserta tim dokumentasi keuangan selesai ubahStatus hapus"],
  ["closed 1 ms setelah now, ada tim", { peserta: 5, tim: 4, tgl: new Date(NOW.getTime() + 1).toISOString() }, "pertandingan", "detail peserta", "edit tim kehadiran dokumentasi keuangan ubahStatus hapus"],
  ["closed lewat, tanpa tim", { peserta: 5, tgl: LEWAT }, "kehadiran", "detail peserta", "edit tim dokumentasi keuangan buka selesai ubahStatus hapus"],
  ["closed lewat, non-fb", { jenis: "non_football", peserta: 5, tgl: LEWAT }, "kehadiran", "detail peserta", "edit dokumentasi keuangan buka selesai ubahStatus hapus"],
  ["closed lewat, dikonfirmasi, ada tim", { peserta: 5, tim: 4, tgl: LEWAT, dikonfirmasi: true }, "selesai", "detail pertandingan", "edit peserta tim kehadiran dokumentasi keuangan ubahStatus hapus"],
  ["closed lewat, dikonfirmasi, tanpa tim", { peserta: 5, tgl: LEWAT, dikonfirmasi: true }, "selesai", "detail peserta", "edit tim kehadiran dokumentasi keuangan ubahStatus hapus"],
  ["closed lewat, dikonfirmasi, non-fb", { jenis: "non_football", peserta: 5, tgl: LEWAT, dikonfirmasi: true }, "selesai", "detail peserta", "edit kehadiran dokumentasi keuangan ubahStatus hapus"],
  ["completed", { status: "completed", peserta: 5, tim: 4, tgl: LEWAT, dikonfirmasi: true }, null, "detail keuangan ubahStatus", ""],
];
const tanpaIzin = (teks) => teks.split(" ").filter((k) => k !== "keuangan" && k !== "ubahStatus").join(" ");

describe("aksiKartuEvent: susunan dan urutan", () => {
  it.each(SUSUNAN)("%s", (_nama, data, utama, terlihat, menu) => {
    expect(ringkas(susun(ev(data), ADMIN))).toEqual([utama, terlihat, menu]);
    expect(ringkas(susun(ev(data), EO))).toEqual([utama, tanpaIzin(terlihat), tanpaIzin(menu)]);
  });

  it("Hapus selalu terakhir di menu dan satu-satunya aksi bahaya, kecuali event Selesai", () => {
    for (const { nama, izin, event } of KOMBINASI) {
      const h = susun(event, izin);
      const bahaya = kunci(semua(h).filter((a) => a.bahaya));
      if (event.status === "completed") {
        expect(h.utama, nama).toBeNull();
        expect(h.menu, nama).toEqual([]);
        expect(bahaya, nama).toEqual([]);
      } else {
        expect(h.menu.at(-1).kunci, nama).toBe("hapus");
        expect(bahaya, nama).toEqual(["hapus"]);
      }
    }
  });

  it("EO tidak pernah mendapat Keuangan atau Ubah status; tiap izin berdiri sendiri", () => {
    for (const { nama, event } of KOMBINASI.filter((k) => k.peran === "eo")) {
      const k = kunci(semua(susun(event, EO)));
      expect(k, nama).not.toContain("keuangan");
      expect(k, nama).not.toContain("ubahStatus");
    }
    const hanyaKeuangan = kunci(semua(susun(ev(), { kelolaKeuangan: true })));
    expect(hanyaKeuangan).toContain("keuangan");
    expect(hanyaKeuangan).not.toContain("ubahStatus");
    const hanyaStatus = kunci(semua(susun(ev(), { ubahStatusTerkunci: true })));
    expect(hanyaStatus).toContain("ubahStatus");
    expect(hanyaStatus).not.toContain("keuangan");
  });
});

describe("aksiKartuEvent: nonaktif dan alasan", () => {
  const SIBUK = ["edit", "buka", "tutup", "selesai", "ubahStatus"];

  it.each([
    ["tidak sibuk", {}, []],
    ["loading", { loading: true }, [...SIBUK, "kehadiran"]],
    ["memuatDaftar", { memuatDaftar: true }, SIBUK],
    ["keduanya", { loading: true, memuatDaftar: true }, [...SIBUK, "kehadiran"]],
  ])("%s", (_nama, opsi, harusNonaktif) => {
    for (const { nama, izin, event } of KOMBINASI) {
      for (const a of semua(susun(event, izin, opsi))) {
        let alasan = harusNonaktif.includes(a.kunci) ? "Sedang memproses..." : "";
        if (a.kunci === "tim" && event._count.participants === 0 && event._count.assignments === 0) alasan = "belum ada peserta";
        expect([a.nonaktif, a.alasan], `${nama} ${a.kunci}`).toEqual([alasan !== "", alasan]);
      }
    }
  });
});

describe("aksiKartuEvent: label dan ikon", () => {
  const HARAP = {
    detail: ["Detail", "detail"],
    keuangan: ["Keuangan", "keuangan"],
    edit: ["Edit", "pensil"],
    peserta: ["Kelola peserta", "peserta"],
    tim: ["Tim dan drawing", "tim"],
    pertandingan: ["Pertandingan", "pertandingan"],
    dokumentasi: ["Dokumentasi", "dokumentasi"],
    buka: ["Buka pendaftaran", "gembokBuka"],
    tutup: ["Tutup pendaftaran", "kunci"],
    kehadiran: ["Kehadiran", "kehadiran"],
    selesai: ["Tandai selesai", "selesai"],
    ubahStatus: ["Ubah status", "ubahStatus"],
    hapus: ["Hapus", "sampah"],
  };

  it("setiap kunci memakai label dan ikon yang ditetapkan", () => {
    const didapat = {};
    for (const { izin, event } of KOMBINASI) {
      for (const a of semua(susun(event, izin))) {
        expect(Object.keys(a).sort()).toEqual(["alasan", "bahaya", "ikon", "kunci", "label", "nonaktif"]);
        didapat[a.kunci] = [a.label, a.ikon];
      }
    }
    expect(didapat).toEqual(HARAP);
  });

  it("semua ikon ada di ikonAksi.jsx", () => {
    const ikonAksi = fs.readFileSync(path.join(SRC, "ikonAksi.jsx"), "utf8");
    for (const [, ikon] of Object.values(HARAP)) expect(ikonAksi).toMatch(new RegExp(`^  ${ikon}: \\(`, "m"));
  });
});
