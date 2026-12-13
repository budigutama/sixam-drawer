-- CreateTable
CREATE TABLE "pertandingan" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "urutan" INTEGER NOT NULL,
    "tim_a" INTEGER NOT NULL,
    "tim_b" INTEGER NOT NULL,
    "waktu_mulai" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'terjadwal',
    "dibuat_oleh" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pertandingan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kejadian_pertandingan" (
    "id" SERIAL NOT NULL,
    "pertandingan_id" INTEGER NOT NULL,
    "jenis" TEXT NOT NULL,
    "tim" INTEGER NOT NULL,
    "player_id" INTEGER,
    "assist_player_id" INTEGER,
    "bunuh_diri" BOOLEAN NOT NULL DEFAULT false,
    "menit" INTEGER,
    "dibuat_oleh" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kejadian_pertandingan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motm_event" (
    "event_id" INTEGER NOT NULL,
    "player_id" INTEGER NOT NULL,
    "ditetapkan_oleh" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "motm_event_pkey" PRIMARY KEY ("event_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pertandingan_event_id_urutan_key" ON "pertandingan"("event_id", "urutan");

-- CreateIndex
CREATE INDEX "kejadian_pertandingan_pertandingan_id_idx" ON "kejadian_pertandingan"("pertandingan_id");

-- CreateIndex
CREATE INDEX "kejadian_pertandingan_player_id_idx" ON "kejadian_pertandingan"("player_id");

-- CreateIndex
CREATE INDEX "kejadian_pertandingan_assist_player_id_idx" ON "kejadian_pertandingan"("assist_player_id");

-- CreateIndex
CREATE INDEX "motm_event_player_id_idx" ON "motm_event"("player_id");

-- AddForeignKey
ALTER TABLE "pertandingan" ADD CONSTRAINT "pertandingan_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_pertandingan_id_fkey" FOREIGN KEY ("pertandingan_id") REFERENCES "pertandingan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_assist_player_id_fkey" FOREIGN KEY ("assist_player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motm_event" ADD CONSTRAINT "motm_event_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motm_event" ADD CONSTRAINT "motm_event_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- F5b: CHECK constraints (added by hand; Prisma schema cannot express them)

-- pertandingan
ALTER TABLE "pertandingan" ADD CONSTRAINT "pertandingan_tim_berbeda_check" CHECK ("tim_a" <> "tim_b");
ALTER TABLE "pertandingan" ADD CONSTRAINT "pertandingan_tim_a_min_check" CHECK ("tim_a" >= 1);
ALTER TABLE "pertandingan" ADD CONSTRAINT "pertandingan_tim_b_min_check" CHECK ("tim_b" >= 1);
ALTER TABLE "pertandingan" ADD CONSTRAINT "pertandingan_urutan_min_check" CHECK ("urutan" >= 1);
ALTER TABLE "pertandingan" ADD CONSTRAINT "pertandingan_status_check" CHECK ("status" IN ('terjadwal', 'selesai'));

-- kejadian_pertandingan
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_jenis_check" CHECK ("jenis" IN ('gol', 'kartu_kuning', 'kartu_merah'));
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_tim_min_check" CHECK ("tim" >= 1);
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_menit_check" CHECK ("menit" IS NULL OR ("menit" >= 0 AND "menit" <= 200));
-- Cards always name the player.
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_kartu_pemain_check" CHECK ("jenis" = 'gol' OR "player_id" IS NOT NULL);
-- Assist and own goal only for goals.
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_assist_hanya_gol_check" CHECK ("jenis" = 'gol' OR "assist_player_id" IS NULL);
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_bunuh_diri_hanya_gol_check" CHECK ("jenis" = 'gol' OR "bunuh_diri" = false);
-- Own goal: player known, no assist.
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_bunuh_diri_check" CHECK ("bunuh_diri" = false OR ("player_id" IS NOT NULL AND "assist_player_id" IS NULL));
-- Assist needs a known scorer and must be a different player.
ALTER TABLE "kejadian_pertandingan" ADD CONSTRAINT "kejadian_pertandingan_assist_check" CHECK ("assist_player_id" IS NULL OR ("player_id" IS NOT NULL AND "assist_player_id" <> "player_id"));
