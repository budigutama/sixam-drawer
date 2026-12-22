-- AlterTable
ALTER TABLE "event_participants" ADD COLUMN     "dari_daftar_tunggu" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "daftar_tunggu_event" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "player_id" INTEGER NOT NULL,
    "posisi" TEXT,
    "didaftarkan_oleh" TEXT NOT NULL,
    "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daftar_tunggu_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daftar_tunggu_event_event_id_dibuat_pada_id_idx" ON "daftar_tunggu_event"("event_id", "dibuat_pada", "id");

-- CreateIndex
CREATE INDEX "daftar_tunggu_event_player_id_idx" ON "daftar_tunggu_event"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "daftar_tunggu_event_event_id_player_id_key" ON "daftar_tunggu_event"("event_id", "player_id");

-- AddForeignKey
ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Daftar tunggu event (rencana 2026-12-22-cari-pemain-dan-daftar-tunggu.md). Existing rows get
-- dari_daftar_tunggu = false; nothing existing is changed or deleted. CHECK constraints added by hand
-- (Prisma schema cannot express them).
ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_posisi_check" CHECK ("posisi" IS NULL OR "posisi" IN ('GK', 'DEF', 'MID', 'FW'));
ALTER TABLE "daftar_tunggu_event" ADD CONSTRAINT "daftar_tunggu_event_didaftarkan_oleh_check" CHECK ("didaftarkan_oleh" IN ('self', 'admin'));
