-- AlterTable
ALTER TABLE "users" ADD COLUMN     "daftar_mandiri" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "disetujui_oleh" INTEGER,
ADD COLUMN     "disetujui_pada" TIMESTAMP(3);

-- CHECK constraints (added by hand; Prisma schema cannot express them)
-- Only self-registered accounts can carry an approval.
ALTER TABLE "users" ADD CONSTRAINT "users_disetujui_check" CHECK (("disetujui_pada" IS NULL AND "disetujui_oleh" IS NULL) OR "daftar_mandiri");
-- Public self-registration rate limit (services/rateLimitPublikService.js) shares login_attempts.
ALTER TABLE "login_attempts" DROP CONSTRAINT "login_attempts_jenis_check";
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_jenis_check" CHECK ("jenis" IN ('ui', 'ip', 'u', 'daftar', 'cek_hp'));
