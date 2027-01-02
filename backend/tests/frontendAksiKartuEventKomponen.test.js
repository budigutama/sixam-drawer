/**
 * Komponen frontend/src/AksiKartuEvent.jsx: dijalankan dengan runtime JSX tiruan (tanpa DOM dan tanpa React),
 * memakai susunan asli dari aksiKartuEvent. Data dummy saja.
 */
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";
import { transformWithEsbuild } from "vite";
import * as aksiEvent from "../../frontend/src/aksiEvent.js";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const SUMBER = fs.readFileSync(path.join(SRC, "AksiKartuEvent.jsx"), "utf8");

const IkonAksi = () => null;
const jsx = (type, props, key) => ({ type, props: props || {}, key });
const { code } = await transformWithEsbuild(SUMBER, "AksiKartuEvent.jsx", { jsx: "automatic", format: "cjs", sourcemap: false });

/** Modul dimuat ulang dengan useRef yang mengembalikan `ref` milik tes. */
function muat(ref) {
  const modul = { exports: {} };
  const impor = {
    react: { useRef: () => ref },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "./ikonAksi": { IkonAksi },
    "./aksiEvent": aksiEvent,
  };
  new Function("module", "exports", "require", code)(modul, modul.exports, (nama) => {
    if (!impor[nama]) throw new Error(`impor tak terduga: ${nama}`);
    return impor[nama];
  });
  return modul.exports.default;
}

const NOW = new Date("2026-12-28T10:00:00.000Z");
const IZIN = { kelolaKeuangan: true, ubahStatusTerkunci: true };
const KUNCI = ["detail", "edit", "peserta", "tim", "pertandingan", "kehadiran", "dokumentasi", "keuangan", "buka", "tutup", "selesai", "ubahStatus", "hapus"];
const ev = (over = {}) => ({
  id: 7,
  judul: "Event Uji 1",
  status: "closed",
  jenis: "football",
  tglEvent: "2026-12-27T07:00:00.000Z",
  _count: { participants: 5, assignments: 4 },
  ...over,
});

function render({ event = ev(), opsi = {}, ...props } = {}) {
  const ref = { current: { focus: vi.fn() } };
  const p = {
    event,
    susunan: aksiEvent.aksiKartuEvent(event, IZIN, { now: NOW, ...opsi }),
    handler: Object.fromEntries(KUNCI.map((k) => [k, vi.fn()])),
    menuTerbuka: false,
    onToggleMenu: vi.fn(),
    onTutupMenu: vi.fn(),
    dialogStatusTerbuka: false,
    ...props,
  };
  return { akar: muat(ref)(p), p, ref };
}

const anak = (n) => [n?.props?.children].flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false);
const cari = (n, type) => (n?.type === type ? [n] : []).concat(anak(n).flatMap((c) => cari(c, type)));
const teks = (n) => (typeof n === "string" ? n : anak(n).map(teks).join(""));
const tombolBerteks = (akar, awal) => cari(akar, "button").find((b) => teks(b).startsWith(awal));

const KEADAAN = [
  ["draft", ev({ status: "draft", _count: { participants: 0, assignments: 0 } })],
  ["open", ev({ status: "open", tglEvent: "2026-12-29T07:00:00.000Z" })],
  ["closed", ev()],
  ["completed", ev({ status: "completed" })],
  ["non-football", ev({ jenis: "non_football", _count: { participants: 2, assignments: 0 } })],
];

describe("AksiKartuEvent: semua tombol", () => {
  it.each(KEADAAN)("%s: type=button, ikon + teks, aria-label = teks terlihat + judul, tanpa kelas kotak", (_n, event) => {
    for (const opsi of [{}, { loading: true }]) {
      const { akar } = render({ event, opsi, menuTerbuka: true });
      const tombol = cari(akar, "button");
      expect(tombol.length).toBeGreaterThan(2);
      for (const b of tombol) {
        const t = teks(b);
        expect(t).not.toBe("");
        expect(b.props.type).toBe("button");
        expect(b.props["aria-label"]).toBe(`${t} Event Uji 1`);
        expect(b.props.title).toBeTruthy();
        expect(["tombol-utama", "tombol-ikon-teks"]).toContain(b.props.className);
        expect(cari(b, IkonAksi)).toHaveLength(1);
      }
    }
  });

  it.each(KEADAAN)("%s: setiap aksi dirender sekali dan memanggil handler kuncinya sendiri", (_n, event) => {
    const { akar, p } = render({ event });
    const aksi = [p.susunan.utama, ...p.susunan.terlihat, ...p.susunan.menu].filter(Boolean);
    const tombol = cari(akar, "button").filter((b) => teks(b) !== "Lainnya");
    expect(tombol.map((b) => b.key)).toEqual(aksi.map((a) => a.kunci));
    for (const b of tombol) expect(b.props.onClick).toBe(p.handler[b.key]);
  });
});

describe("AksiKartuEvent: susunan", () => {
  it("utama paling dulu dengan .tombol-utama, lalu yang terlihat, Lainnya, dan panel", () => {
    const { akar, p } = render();
    const [pertama, ...lain] = cari(akar, "button");
    expect(pertama.key).toBe(p.susunan.utama.kunci);
    expect(pertama.props.className).toBe("tombol-utama");
    expect(lain.every((b) => b.props.className === "tombol-ikon-teks")).toBe(true);
    expect(teks(lain[p.susunan.terlihat.length])).toBe("Lainnya");
    expect(cari(akar, "ul")).toHaveLength(1);
  });

  it("event Selesai: tanpa tombol utama, tanpa Lainnya, tanpa panel", () => {
    const { akar } = render({ event: ev({ status: "completed" }), menuTerbuka: true });
    expect(cari(akar, "button").map(teks)).toEqual(["Detail", "Keuangan", "Ubah status"]);
    expect(cari(akar, "button").some((b) => b.props.className === "tombol-utama")).toBe(false);
    expect(cari(akar, "ul")).toHaveLength(0);
  });

  it("Hapus terakhir di panel dan satu-satunya baris bahaya", () => {
    const baris = cari(render({ menuTerbuka: true }).akar, "li");
    expect(teks(baris.at(-1))).toBe("Hapus");
    expect(baris.filter((b) => b.props.className === "menu-kartu-bahaya").map(teks)).toEqual(["Hapus"]);
  });
});

describe("AksiKartuEvent: panel Lainnya", () => {
  it.each([false, true])("terbuka=%s: aria-expanded, aria-controls, dan hidden selaras; bukan role=menu", (menuTerbuka) => {
    const { akar, p, ref } = render({ menuTerbuka });
    const lainnya = tombolBerteks(akar, "Lainnya");
    const [panel] = cari(akar, "ul");
    expect(lainnya.props["aria-expanded"]).toBe(menuTerbuka);
    expect(lainnya.props["aria-controls"]).toBe("aksi-lainnya-7");
    expect(panel.props.id).toBe("aksi-lainnya-7");
    expect(panel.props.hidden).toBe(!menuTerbuka);
    expect(lainnya.props.onClick).toBe(p.onToggleMenu);
    expect(lainnya.props.ref).toBe(ref);
    expect(SUMBER).not.toMatch(/role=|aria-haspopup/);
  });

  it("Escape menutup dan mengembalikan fokus ke Lainnya", () => {
    const { akar, p, ref } = render({ menuTerbuka: true });
    akar.props.onKeyDown({ key: "Enter" });
    expect(p.onTutupMenu).not.toHaveBeenCalled();
    akar.props.onKeyDown({ key: "Escape" });
    expect(p.onTutupMenu).toHaveBeenCalledTimes(1);
    expect(ref.current.focus).toHaveBeenCalledTimes(1);
  });

  it("Escape saat panel tertutup tidak berbuat apa-apa", () => {
    const { akar, p, ref } = render();
    akar.props.onKeyDown({ key: "Escape" });
    expect(p.onTutupMenu).not.toHaveBeenCalled();
    expect(ref.current.focus).not.toHaveBeenCalled();
  });
});

describe("AksiKartuEvent: nonaktif, alasan, dialog", () => {
  it("Tim tanpa peserta: nonaktif dan alasannya tertulis di tombol", () => {
    const { akar } = render({ event: ev({ status: "draft", _count: { participants: 0, assignments: 0 } }) });
    const tim = tombolBerteks(akar, "Tim dan drawing");
    expect(teks(tim)).toBe("Tim dan drawing - belum ada peserta");
    expect(tim.props.disabled).toBe(true);
  });

  it("sedang memproses: nonaktif, alasan hanya di title; Detail dan Hapus tetap aktif", () => {
    const { akar } = render({ opsi: { memuatDaftar: true } });
    const edit = tombolBerteks(akar, "Edit");
    expect([teks(edit), edit.props.disabled, edit.props.title]).toEqual(["Edit", true, "Sedang memproses..."]);
    for (const t of ["Detail", "Hapus"]) expect(tombolBerteks(akar, t).props.disabled, t).toBe(false);
  });

  it.each([false, true])("Ubah status: aria-expanded mengikuti dialog (%s); aksi lain tanpa aria-expanded", (terbuka) => {
    const tombol = cari(render({ dialogStatusTerbuka: terbuka }).akar, "button").filter((b) => teks(b) !== "Lainnya");
    for (const b of tombol) {
      expect(b.props["aria-expanded"], b.key).toBe(b.key === "ubahStatus" ? terbuka : undefined);
    }
  });

  it("hanya tampilan: tanpa API, navigasi, atau state sendiri", () => {
    expect(SUMBER).not.toMatch(/from "\.\/api"|apiJson|fetch\(|useNavigate|useState|confirm\(/);
  });
});
