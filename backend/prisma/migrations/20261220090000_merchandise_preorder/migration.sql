-- CreateTable
CREATE TABLE "merchandise" (
    "id" SERIAL NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "deskripsi" VARCHAR(1000),
    "foto_url" VARCHAR(2048),
    "harga" INTEGER NOT NULL,
    "ukuran" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "batas_pesan" TIMESTAMP(3) NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT false,
    "dibuat_oleh" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchandise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pesanan_merchandise" (
    "id" SERIAL NOT NULL,
    "merchandise_id" INTEGER NOT NULL,
    "player_id" INTEGER NOT NULL,
    "ukuran" VARCHAR(10),
    "jumlah" INTEGER NOT NULL,
    "harga_satuan" INTEGER NOT NULL,
    "total_harga" INTEGER NOT NULL,
    "keterangan" VARCHAR(100),
    "status" VARCHAR(16) NOT NULL DEFAULT 'dipesan',
    "catatan_admin" VARCHAR(200),
    "dibuat_oleh" INTEGER,
    "status_diubah_pada" TIMESTAMP(3),
    "status_diubah_oleh" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pesanan_merchandise_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "merchandise_aktif_batas_pesan_idx" ON "merchandise"("aktif", "batas_pesan");

-- CreateIndex
CREATE INDEX "pesanan_merchandise_merchandise_id_status_idx" ON "pesanan_merchandise"("merchandise_id", "status");

-- CreateIndex
CREATE INDEX "pesanan_merchandise_merchandise_id_ukuran_idx" ON "pesanan_merchandise"("merchandise_id", "ukuran");

-- CreateIndex
CREATE INDEX "pesanan_merchandise_player_id_created_at_idx" ON "pesanan_merchandise"("player_id", "created_at");

-- AddForeignKey
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_merchandise_id_fkey" FOREIGN KEY ("merchandise_id") REFERENCES "merchandise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;




-- Merchandise pre-order: CHECK constraints (added by hand; Prisma schema cannot express them).
-- Only the two new tables are touched.
-- Prisma creates scalar lists without NOT NULL, so "ukuran" IS NOT NULL is a CHECK
-- (a column NOT NULL would show up as drift in the next migrate diff).
ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_nama_check" CHECK (char_length(btrim("nama")) BETWEEN 1 AND 100);
ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_deskripsi_check" CHECK ("deskripsi" IS NULL OR char_length(btrim("deskripsi")) BETWEEN 1 AND 1000);
ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_foto_url_check" CHECK ("foto_url" IS NULL OR ("foto_url" ~ '^https://' AND char_length("foto_url") <= 2048));
ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_harga_check" CHECK ("harga" BETWEEN 0 AND 10000000);
ALTER TABLE "merchandise" ADD CONSTRAINT "merchandise_ukuran_check" CHECK ("ukuran" IS NOT NULL AND cardinality("ukuran") <= 15 AND array_position("ukuran", NULL) IS NULL);

ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_ukuran_check" CHECK ("ukuran" IS NULL OR char_length(btrim("ukuran")) BETWEEN 1 AND 10);
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_jumlah_check" CHECK ("jumlah" BETWEEN 1 AND 20);
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_harga_satuan_check" CHECK ("harga_satuan" BETWEEN 0 AND 10000000);
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_total_harga_check" CHECK ("total_harga" = "harga_satuan" * "jumlah");
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_keterangan_check" CHECK ("keterangan" IS NULL OR char_length(btrim("keterangan")) BETWEEN 1 AND 100);
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_status_check" CHECK ("status" IN ('dipesan', 'dibayar', 'diproduksi', 'siap_diambil', 'selesai', 'dibatalkan'));
ALTER TABLE "pesanan_merchandise" ADD CONSTRAINT "pesanan_merchandise_catatan_admin_check" CHECK ("catatan_admin" IS NULL OR char_length(btrim("catatan_admin")) BETWEEN 1 AND 200);
