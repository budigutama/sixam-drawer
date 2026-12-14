-- AlterTable
ALTER TABLE "event_participants" ADD COLUMN     "pot_untuk_event" INTEGER;

-- CHECK constraint (added by hand; Prisma schema cannot express it)
-- Pot for this event only; NULL = use players.skill_pot. Same range as skill_pot (1..5).
ALTER TABLE "event_participants" ADD CONSTRAINT "event_participants_pot_untuk_event_check" CHECK ("pot_untuk_event" IS NULL OR "pot_untuk_event" BETWEEN 1 AND 5);
