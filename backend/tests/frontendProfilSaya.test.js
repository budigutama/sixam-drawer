/**
 * Edit data pemain mandiri (rencana docs/rencana/2026-12-26-edit-profil-mandiri.md, T2), sisi frontend:
 * api.js ubahProfilSaya dengan fetch tiruan, dan pemeriksaan statis ProfilePage.jsx. Data dummy saja.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend", "src");
const baca = (nama) => fs.readFileSync(path.join(SRC, nama), "utf8");
const hapusKomentar = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

function storageTiruan(isi = {}) {
  const map = new Map(Object.entries(isi));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function respons(status, body) {
  const teks = JSON.stringify(body);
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

describe("api.js: ubahProfilSaya", () => {
  let api;
  let fetchMock;

  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("window", {
      sessionStorage: storageTiruan({ authToken: "token-dummy", authUser: JSON.stringify({ id: 9, role: "user", playerId: 4 }) }),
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

  it("PUT /me/profile hanya dengan field yang diizinkan, mengembalikan profil", async () => {
    fetchMock.mockResolvedValueOnce(respons(200, { data: { id: 4, nama: "Pemain Baru" } }));
    const hasil = await api.ubahProfilSaya({ nama: "Pemain Baru", email: "", noHp: "080000000099", skillPot: 5 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/me\/profile$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ nama: "Pemain Baru", email: "" });
    expect(hasil).toEqual({ id: 4, nama: "Pemain Baru" });
  });

  it("400 dari server diteruskan sebagai galat", async () => {
    fetchMock.mockResolvedValueOnce(respons(400, { error: "Nama wajib diisi." }));
    await expect(api.ubahProfilSaya({ nama: "" })).rejects.toMatchObject({ status: 400 });
  });
});

describe("Statis: ProfilePage.jsx", () => {
  const SRC_PROFIL = hapusKomentar(baca("ProfilePage.jsx"));
  const i = SRC_PROFIL.indexOf("function FormDataPemain(");
  const FORM = SRC_PROFIL.slice(i, SRC_PROFIL.indexOf("function KehadiranCell(", i));

  it("form hanya berisi nama, email, posisi favorit (tanpa no. HP / skill pot / status)", () => {
    expect(i).toBeGreaterThan(-1);
    for (const id of ["profil-nama", "profil-email", "profil-posisi"]) expect(FORM).toContain(`id="${id}"`);
    expect(FORM).not.toMatch(/noHp|skillPot|isActive|tglBergabung/);
    expect(FORM).toMatch(/await ubahProfilSaya\(perubahan\)/);
  });

  it("hanya field yang berubah dikirim; tanpa perubahan form ditutup", () => {
    expect(FORM).toMatch(/if \(namaBersih !== profile\.nama\) perubahan\.nama = namaBersih;/);
    expect(FORM).toMatch(/if \(Object\.keys\(perubahan\)\.length === 0\) \{\s*onBatal\(\);/);
  });

  it("tombol Ubah data hanya untuk pemain aktif; catatan field khusus admin tampil", () => {
    expect(SRC_PROFIL).toMatch(/\{!mengubahData && profile\.isActive && \(/);
    expect(SRC_PROFIL).toMatch(/Ubah data/);
    expect(SRC_PROFIL).toMatch(/No\. HP, skill pot, tanggal bergabung, dan status hanya bisa diubah admin\./);
  });

  it("API lewat api.js, tanpa fetch langsung; form tanpa style inline atau warna hex", () => {
    expect(SRC_PROFIL).not.toMatch(/(^|[^\w.])fetch\s*\(/m);
    expect(FORM).not.toMatch(/style=\{/);
    expect(FORM).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
