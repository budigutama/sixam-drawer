-- AlterTable
ALTER TABLE "users" ADD COLUMN     "password_sementara_sampai" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "permintaan_reset_password" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_hash" VARCHAR(64),
    "status" VARCHAR(16) NOT NULL DEFAULT 'menunggu',
    "diproses_pada" TIMESTAMP(3),
    "diproses_oleh" INTEGER,
    "kunci_menunggu" INTEGER,

    CONSTRAINT "permintaan_reset_password_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "permintaan_reset_password_kunci_menunggu_key" ON "permintaan_reset_password"("kunci_menunggu");

-- CreateIndex
CREATE INDEX "permintaan_reset_password_user_id_idx" ON "permintaan_reset_password"("user_id");

-- CreateIndex
CREATE INDEX "permintaan_reset_password_status_dibuat_pada_idx" ON "permintaan_reset_password"("status", "dibuat_pada");

-- AddForeignKey
ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Lupa password (rencana 2026-12-23-lupa-password.md): one new table; changes to existing tables are one nullable
-- column users.password_sementara_sampai (expiry of a 6-digit temporary password, NULL for every existing row) and
-- widening the login_attempts jenis CHECK for the new public rate limit 'lupa_pw' (POST /api/lupa-password).
-- Nothing existing is deleted. ip_hash holds an HMAC of the client IP, never the raw IP. CHECK constraints added by hand (Prisma schema cannot express them).
ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_status_check" CHECK ("status" IN ('menunggu', 'disetujui', 'ditolak', 'dibatalkan'));
-- One waiting request per user: kunci_menunggu = user_id exactly while status = 'menunggu'
-- (unique index "permintaan_reset_password_kunci_menunggu_key" above; NULLs never collide).
ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_kunci_menunggu_check" CHECK (("kunci_menunggu" IS NULL OR "kunci_menunggu" = "user_id") AND (("kunci_menunggu" IS NOT NULL) = ("status" = 'menunggu')));
-- Processed (approved / rejected / cancelled) exactly when diproses_pada is set.
ALTER TABLE "permintaan_reset_password" ADD CONSTRAINT "permintaan_reset_password_diproses_check" CHECK (("status" = 'menunggu') = ("diproses_pada" IS NULL));

ALTER TABLE "login_attempts" DROP CONSTRAINT "login_attempts_jenis_check";
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_jenis_check" CHECK ("jenis" IN ('ui', 'ip', 'u', 'daftar', 'cek_hp', 'lupa_pw'));
