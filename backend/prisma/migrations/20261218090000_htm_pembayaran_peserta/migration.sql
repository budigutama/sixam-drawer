-- AlterTable
ALTER TABLE "events" ADD COLUMN     "htm" INTEGER;

-- AlterTable
ALTER TABLE "event_participants" ADD COLUMN     "bayar_ditandai_oleh" INTEGER,
ADD COLUMN     "bayar_ditandai_pada" TIMESTAMP(3),
ADD COLUMN     "catatan" VARCHAR(200),
ADD COLUMN     "sudah_bayar" BOOLEAN NOT NULL DEFAULT false;

-- CHECK constraints (added by hand; Prisma schema cannot express them)
-- HTM in whole rupiah; NULL = not set, 0 = free.
ALTER TABLE "events" ADD CONSTRAINT "events_htm_check" CHECK ("htm" IS NULL OR "htm" BETWEEN 0 AND 10000000);
-- Admin note: trimmed, never empty (empty is stored as NULL), at most 200 characters.
ALTER TABLE "event_participants" ADD CONSTRAINT "event_participants_catatan_check" CHECK ("catatan" IS NULL OR char_length(btrim("catatan")) BETWEEN 1 AND 200);
