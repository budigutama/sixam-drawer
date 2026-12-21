-- AlterTable
ALTER TABLE "merchandise" ADD COLUMN     "jenis" VARCHAR(16) NOT NULL DEFAULT 'lainnya';

-- AlterTable
ALTER TABLE "pesanan_merchandise" ADD COLUMN     "nama_set" VARCHAR(15),
ADD COLUMN     "nomor_punggung" INTEGER;

-- CreateTable
CREATE TABLE "foto_merchandise" (
    "merchandise_id" INTEGER NOT NULL,
    "tipe" VARCHAR(16) NOT NULL,
    "data" BYTEA NOT NULL,
    "ukuran_byte" INTEGER NOT NULL,
    "versi" VARCHAR(16) NOT NULL,
    "diunggah_oleh" INTEGER,
    "diunggah_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foto_merchandise_pkey" PRIMARY KEY ("merchandise_id")
);

-- AddForeignKey
ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_merchandise_id_fkey" FOREIGN KEY ("merchandise_id") REFERENCES "merchandise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Merchandise photo upload + jenis jersey (rencana 2026-12-21-merchandise-foto-dan-jersey.md):
-- CHECK constraints added by hand (Prisma schema cannot express them). Existing items get
-- jenis 'lainnya' through the column default; existing orders keep both jersey columns null.
ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_jenis_check" CHECK ("jenis" IN ('jersey', 'lainnya'));

ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_nomor_punggung_check" CHECK ("nomor_punggung" IS NULL OR "nomor_punggung" BETWEEN 0 AND 99);
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_nama_set_check" CHECK ("nama_set" IS NULL OR (char_length("nama_set") BETWEEN 1 AND 15 AND "nama_set" ~ '^[A-Z0-9.-]+( [A-Z0-9.-]+)*$'));
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_jersey_check" CHECK (("nomor_punggung" IS NULL) = ("nama_set" IS NULL) AND ("nomor_punggung" IS NULL OR "jumlah" = 1));

ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_tipe_check" CHECK ("tipe" IN ('image/jpeg', 'image/png', 'image/webp'));
ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_ukuran_byte_check" CHECK ("ukuran_byte" BETWEEN 1 AND 1048576 AND octet_length("data") = "ukuran_byte");
ALTER TABLE "foto_merchandise" ADD CONSTRAINT "foto_merchandise_versi_check" CHECK ("versi" ~ '^[0-9a-f]{16}$');
