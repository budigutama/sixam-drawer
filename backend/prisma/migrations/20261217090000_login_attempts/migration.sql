-- CreateTable
CREATE TABLE "login_attempts" (
    "kunci" VARCHAR(64) NOT NULL,
    "jenis" VARCHAR(8) NOT NULL,
    "username_hash" VARCHAR(64),
    "jumlah_gagal" INTEGER NOT NULL,
    "jendela_mulai" TIMESTAMP(3) NOT NULL,
    "terkunci_sampai" TIMESTAMP(3),
    "diperbarui_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("kunci")
);

-- CreateIndex
CREATE INDEX "login_attempts_username_hash_idx" ON "login_attempts"("username_hash");

-- CreateIndex
CREATE INDEX "login_attempts_diperbarui_pada_idx" ON "login_attempts"("diperbarui_pada");




-- Login rate limit: CHECK constraints (added by hand; Prisma schema cannot express them)
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_kunci_panjang_check" CHECK (char_length("kunci") = 64);
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_jenis_check" CHECK ("jenis" IN ('ui', 'ip', 'u'));
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_jumlah_gagal_check" CHECK ("jumlah_gagal" >= 0);
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_username_hash_panjang_check" CHECK ("username_hash" IS NULL OR char_length("username_hash") = 64);
