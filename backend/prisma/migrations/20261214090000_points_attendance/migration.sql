-- AlterTable
ALTER TABLE "events" ADD COLUMN     "kehadiran_dikonfirmasi_oleh" INTEGER,
ADD COLUMN     "kehadiran_dikonfirmasi_pada" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "event_participants" ADD COLUMN     "hadir" BOOLEAN,
ADD COLUMN     "hadir_ditandai_oleh" INTEGER,
ADD COLUMN     "hadir_ditandai_pada" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "point_transactions" (
    "id" SERIAL NOT NULL,
    "player_id" INTEGER NOT NULL,
    "event_id" INTEGER,
    "jenis" TEXT NOT NULL,
    "poin" INTEGER NOT NULL,
    "alasan" TEXT,
    "dibuat_oleh" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "point_transactions_player_id_idx" ON "point_transactions"("player_id");

-- CreateIndex
CREATE INDEX "point_transactions_event_id_player_id_jenis_idx" ON "point_transactions"("event_id", "player_id", "jenis");

-- AddForeignKey
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_dibuat_oleh_fkey" FOREIGN KEY ("dibuat_oleh") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

