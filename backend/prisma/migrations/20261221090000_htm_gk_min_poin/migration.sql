-- AlterTable
ALTER TABLE "events" ADD COLUMN     "htm_gk" INTEGER,
ADD COLUMN     "min_poin" INTEGER;

-- CHECK constraints (added by hand; Prisma schema cannot express them)
-- HTM for goalkeepers in whole rupiah (football only); NULL = same as htm, 0 = free.
ALTER TABLE "events" ADD CONSTRAINT "events_htm_gk_check" CHECK ("htm_gk" IS NULL OR "htm_gk" BETWEEN 0 AND 10000000);
-- Minimum total points to self-register; NULL or 0 = no requirement.
ALTER TABLE "events" ADD CONSTRAINT "events_min_poin_check" CHECK ("min_poin" IS NULL OR "min_poin" BETWEEN 0 AND 100000);
