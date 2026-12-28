-- Klaim pemain (rencana 2026-12-28, K2): marks a member account created by
-- POST /api/daftar/klaim for an existing player that had no account. Existing
-- accounts are never claims (default false).
-- AlterTable
ALTER TABLE "users" ADD COLUMN "klaim_pemain" BOOLEAN NOT NULL DEFAULT false;
