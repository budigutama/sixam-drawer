-- AlterTable
ALTER TABLE "events" ADD COLUMN     "batas_daftar" TIMESTAMP(3),
ADD COLUMN     "jenis" TEXT NOT NULL DEFAULT 'football',
ADD COLUMN     "jenis_kegiatan" TEXT,
ADD COLUMN     "kuota" INTEGER,
ADD COLUMN     "nilai_poin" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "jumlah_tim" DROP NOT NULL,
ALTER COLUMN "formasi" DROP NOT NULL,
ALTER COLUMN "jumlah_def" DROP NOT NULL,
ALTER COLUMN "jumlah_mid" DROP NOT NULL,
ALTER COLUMN "jumlah_fw" DROP NOT NULL;

-- AlterTable
ALTER TABLE "event_participants" ADD COLUMN     "didaftarkan_oleh" TEXT NOT NULL DEFAULT 'admin',
ALTER COLUMN "posisi_untuk_event" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "events_jenis_idx" ON "events"("jenis");

