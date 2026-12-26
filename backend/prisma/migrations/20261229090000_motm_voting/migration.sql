-- CreateTable
CREATE TABLE "motm_vote" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "pemilih_player_id" INTEGER NOT NULL,
    "player_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "motm_vote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "motm_vote_event_id_player_id_idx" ON "motm_vote"("event_id", "player_id");

-- CreateIndex
CREATE INDEX "motm_vote_pemilih_player_id_idx" ON "motm_vote"("pemilih_player_id");

-- CreateIndex
CREATE INDEX "motm_vote_player_id_idx" ON "motm_vote"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "motm_vote_event_id_pemilih_player_id_key" ON "motm_vote"("event_id", "pemilih_player_id");

-- AddForeignKey
ALTER TABLE "motm_vote" ADD CONSTRAINT "motm_vote_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motm_vote" ADD CONSTRAINT "motm_vote_pemilih_player_id_fkey" FOREIGN KEY ("pemilih_player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motm_vote" ADD CONSTRAINT "motm_vote_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK: a voter cannot vote for themselves.
ALTER TABLE "motm_vote" ADD CONSTRAINT "motm_vote_bukan_diri_sendiri_check" CHECK ("pemilih_player_id" <> "player_id");
