-- AlterTable
-- IF NOT EXISTS: the column may already have been created by hand in a database (rencana 2026-12-20, P1).
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "email" TEXT;
-- A hand-made column may have another type or NOT NULL: force it to match the schema
-- (optional TEXT). Harmless when it is already a nullable TEXT. Indexes are left alone.
ALTER TABLE "players" ALTER COLUMN "email" TYPE TEXT, ALTER COLUMN "email" DROP NOT NULL;

-- Data: self-registered accounts still waiting for approval (inactive, never approved)
-- become active, i.e. status Unverified: they can log in, but cannot register for events
-- or order merchandise until an admin verifies them. Players first (selected through
-- the still-inactive users), then the users themselves.
UPDATE "players" SET "is_active" = true WHERE "id" IN (SELECT "player_id" FROM "users" WHERE "daftar_mandiri" AND "disetujui_pada" IS NULL AND NOT "is_active" AND "player_id" IS NOT NULL);
UPDATE "users" SET "is_active" = true WHERE "daftar_mandiri" AND "disetujui_pada" IS NULL AND NOT "is_active";
