-- CreateTable
CREATE TABLE "dokumentasi_event" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "url" VARCHAR(2048) NOT NULL,
    "judul" VARCHAR(120),
    "jenis" VARCHAR(16) NOT NULL DEFAULT 'lainnya',
    "urutan" INTEGER NOT NULL,
    "dibuat_oleh" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dokumentasi_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dokumentasi_event_event_id_urutan_idx" ON "dokumentasi_event"("event_id", "urutan");

-- CreateIndex
CREATE UNIQUE INDEX "dokumentasi_event_event_id_url_key" ON "dokumentasi_event"("event_id", "url");

-- AddForeignKey
ALTER TABLE "dokumentasi_event" ADD CONSTRAINT "dokumentasi_event_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Dokumentasi event: CHECK constraints (added by hand; Prisma schema cannot express them)
ALTER TABLE "dokumentasi_event" ADD CONSTRAINT "dokumentasi_event_url_panjang_check" CHECK (char_length("url") <= 2048);
ALTER TABLE "dokumentasi_event" ADD CONSTRAINT "dokumentasi_event_url_https_check" CHECK ("url" ~ '^https://');
ALTER TABLE "dokumentasi_event" ADD CONSTRAINT "dokumentasi_event_judul_check" CHECK ("judul" IS NULL OR char_length(btrim("judul")) BETWEEN 1 AND 120);
ALTER TABLE "dokumentasi_event" ADD CONSTRAINT "dokumentasi_event_jenis_check" CHECK ("jenis" IN ('foto', 'video', 'lainnya'));
ALTER TABLE "dokumentasi_event" ADD CONSTRAINT "dokumentasi_event_urutan_min_check" CHECK ("urutan" >= 1);
