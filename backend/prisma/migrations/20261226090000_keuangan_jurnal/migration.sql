-- CreateTable
CREATE TABLE "akun_keuangan" (
    "id" SERIAL NOT NULL,
    "kode" VARCHAR(10) NOT NULL,
    "nama" VARCHAR(100) NOT NULL,
    "tipe" VARCHAR(16) NOT NULL,

    CONSTRAINT "akun_keuangan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rekap_keuangan_event" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "kategori" VARCHAR(16) NOT NULL,
    "jumlah" INTEGER NOT NULL,
    "keterangan" VARCHAR(200),
    "dibuat_oleh" INTEGER,
    "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubah_pada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rekap_keuangan_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jurnal" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "keterangan" VARCHAR(200) NOT NULL,
    "jenis" VARCHAR(16) NOT NULL,
    "membalik_jurnal_id" INTEGER,
    "kunci_posting_aktif" INTEGER,
    "dibatalkan_pada" TIMESTAMP(3),
    "dibatalkan_oleh" INTEGER,
    "dibuat_oleh" INTEGER,
    "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jurnal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jurnal_baris" (
    "id" SERIAL NOT NULL,
    "jurnal_id" INTEGER NOT NULL,
    "akun_id" INTEGER NOT NULL,
    "debit" INTEGER NOT NULL DEFAULT 0,
    "kredit" INTEGER NOT NULL DEFAULT 0,
    "keterangan" VARCHAR(200),

    CONSTRAINT "jurnal_baris_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "akun_keuangan_kode_key" ON "akun_keuangan"("kode");

-- CreateIndex
CREATE INDEX "rekap_keuangan_event_event_id_idx" ON "rekap_keuangan_event"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "jurnal_membalik_jurnal_id_key" ON "jurnal"("membalik_jurnal_id");

-- CreateIndex
CREATE UNIQUE INDEX "jurnal_kunci_posting_aktif_key" ON "jurnal"("kunci_posting_aktif");

-- CreateIndex
CREATE INDEX "jurnal_event_id_idx" ON "jurnal"("event_id");

-- CreateIndex
CREATE INDEX "jurnal_tanggal_idx" ON "jurnal"("tanggal");

-- CreateIndex
CREATE INDEX "jurnal_baris_jurnal_id_idx" ON "jurnal_baris"("jurnal_id");

-- CreateIndex
CREATE INDEX "jurnal_baris_akun_id_idx" ON "jurnal_baris"("akun_id");

-- AddForeignKey
ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_membalik_jurnal_id_fkey" FOREIGN KEY ("membalik_jurnal_id") REFERENCES "jurnal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_jurnal_id_fkey" FOREIGN KEY ("jurnal_id") REFERENCES "jurnal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_akun_id_fkey" FOREIGN KEY ("akun_id") REFERENCES "akun_keuangan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keuangan event dan jurnal (rencana 2026-12-21-keuangan-event-dan-jurnal.md): new tables only, nothing
-- existing is changed. CHECK constraints added by hand (Prisma schema cannot express them).
ALTER TABLE "akun_keuangan" ADD CONSTRAINT "akun_keuangan_tipe_check" CHECK ("tipe" IN ('aset', 'pendapatan', 'beban'));
ALTER TABLE "akun_keuangan" ADD CONSTRAINT "akun_keuangan_kode_check" CHECK ("kode" ~ '^[0-9]-[0-9]{3}$');
ALTER TABLE "akun_keuangan" ADD CONSTRAINT "akun_keuangan_nama_check" CHECK (char_length(btrim("nama")) BETWEEN 1 AND 100);

ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_kategori_check" CHECK ("kategori" IN ('htm', 'donasi', 'sewa_lapang', 'dokumentasi', 'logistik', 'lain_lain'));
ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_jumlah_check" CHECK ("jumlah" BETWEEN 1 AND 1000000000);
ALTER TABLE "rekap_keuangan_event" ADD CONSTRAINT "rekap_keuangan_event_keterangan_check" CHECK ("keterangan" IS NULL OR char_length(btrim("keterangan")) BETWEEN 1 AND 200);

ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_jenis_check" CHECK ("jenis" IN ('posting', 'pembalikan'));
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_keterangan_check" CHECK (char_length(btrim("keterangan")) BETWEEN 1 AND 200);
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_pembalikan_check" CHECK (("jenis" = 'pembalikan') = ("membalik_jurnal_id" IS NOT NULL) AND ("membalik_jurnal_id" IS NULL OR "membalik_jurnal_id" <> "id"));
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_dibatalkan_check" CHECK ("dibatalkan_pada" IS NULL OR "jenis" = 'posting');
-- One active posting per event: kunci_posting_aktif = event_id exactly while the posting is not reversed
-- (unique index "jurnal_kunci_posting_aktif_key" above; NULLs never collide).
ALTER TABLE "jurnal" ADD CONSTRAINT "jurnal_kunci_posting_aktif_check" CHECK (("kunci_posting_aktif" IS NULL OR "kunci_posting_aktif" = "event_id") AND (("kunci_posting_aktif" IS NOT NULL) = ("jenis" = 'posting' AND "event_id" IS NOT NULL AND "dibatalkan_pada" IS NULL)));

ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_debit_kredit_check" CHECK (("debit" > 0 AND "kredit" = 0) OR ("debit" = 0 AND "kredit" > 0));
ALTER TABLE "jurnal_baris" ADD CONSTRAINT "jurnal_baris_keterangan_check" CHECK ("keterangan" IS NULL OR char_length(btrim("keterangan")) BETWEEN 1 AND 200);

-- Chart of accounts (P4: one Kas account). Existing codes are kept as they are.
INSERT INTO "akun_keuangan" ("kode", "nama", "tipe") VALUES
('1-100', 'Kas', 'aset'),
('4-100', 'Pendapatan HTM', 'pendapatan'),
('4-200', 'Pendapatan Donasi', 'pendapatan'),
('5-100', 'Beban Sewa Lapang', 'beban'),
('5-200', 'Beban Dokumentasi', 'beban'),
('5-300', 'Beban Logistik', 'beban'),
('5-900', 'Beban Lain-lain', 'beban')
ON CONFLICT ("kode") DO NOTHING;
