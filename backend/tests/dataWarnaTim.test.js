/**
 * Migration 20261224090000_data_warna_tim: default jersey colours in team_colors.
 * Data only: inserts with ON CONFLICT DO NOTHING, no schema change, no update/delete.
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const dir = path.join(__dirname, "..", "prisma", "migrations");
const name = "20261224090000_data_warna_tim";
const sql = fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8");
const body = sql
  .split(/\r?\n/)
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n");

const WARNA = [
  ["Merah", "#DC2626"],
  ["Biru", "#2563EB"],
  ["Hijau", "#16A34A"],
  ["Kuning", "#FACC15"],
  ["Oranye", "#F97316"],
  ["Ungu", "#7C3AED"],
  ["Putih", "#FFFFFF"],
  ["Hitam", "#111827"],
  ["Abu-abu", "#6B7280"],
  ["Merah Muda", "#EC4899"],
];

describe("migration data_warna_tim", () => {
  it("is the newest migration, right after status_unverified_email", () => {
    const all = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(all[all.length - 1]).toBe(name);
    expect(all.indexOf(name)).toBe(all.indexOf("20261223090000_status_unverified_email") + 1);
  });

  it("is one INSERT into team_colors that skips existing names", () => {
    const statements = body.split(";").map((s) => s.trim()).filter(Boolean);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^INSERT INTO "team_colors" \("color_name", "hex_code", "is_active", "display_order"\) VALUES/);
    expect(statements[0]).toMatch(/ON CONFLICT \("color_name"\) DO NOTHING$/);
  });

  it("never changes schema or existing rows", () => {
    expect(body).not.toMatch(/\b(UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE)\b/i);
  });

  it("has 10 unique active colours with valid hex codes and display order 1..10", () => {
    const rows = [...body.matchAll(/\('([^']+)', '([^']+)', (true|false), (\d+)\)/g)].map((m) => ({
      nama: m[1],
      hex: m[2],
      aktif: m[3] === "true",
      urutan: Number(m[4]),
    }));
    expect(rows.map((r) => [r.nama, r.hex])).toEqual(WARNA);
    expect(rows.every((r) => r.aktif)).toBe(true);
    expect(rows.map((r) => r.urutan)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows.every((r) => /^#[0-9A-F]{6}$/.test(r.hex))).toBe(true);
    expect(new Set(rows.map((r) => r.nama.toLowerCase())).size).toBe(rows.length);
    // randomizerService.resolveWarna accepts names up to 30 characters.
    expect(rows.every((r) => r.nama.length <= 30)).toBe(true);
  });
});
