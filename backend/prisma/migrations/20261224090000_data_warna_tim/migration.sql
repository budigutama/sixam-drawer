-- Data: default jersey colours for team drawing (team_colors).
-- Inserts only; a colour whose name already exists is left untouched.
INSERT INTO "team_colors" ("color_name", "hex_code", "is_active", "display_order") VALUES
  ('Merah', '#DC2626', true, 1),
  ('Biru', '#2563EB', true, 2),
  ('Hijau', '#16A34A', true, 3),
  ('Kuning', '#FACC15', true, 4),
  ('Oranye', '#F97316', true, 5),
  ('Ungu', '#7C3AED', true, 6),
  ('Putih', '#FFFFFF', true, 7),
  ('Hitam', '#111827', true, 8),
  ('Abu-abu', '#6B7280', true, 9),
  ('Merah Muda', '#EC4899', true, 10)
ON CONFLICT ("color_name") DO NOTHING;
