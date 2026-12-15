-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "CashCollectionStatus" AS ENUM ('PENDING', 'COLLECTED', 'SETTLED', 'FAILED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- AlterTable
ALTER TABLE "booking_table"
    ADD COLUMN IF NOT EXISTS "cash_collection_status" "CashCollectionStatus",
    ADD COLUMN IF NOT EXISTS "cash_collected_at" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "cash_collected_by" TEXT;

UPDATE "booking_table"
SET "cash_collection_status" = 'SETTLED'
WHERE "payment_method" = 'CASH'
  AND "payment_status" = 'PAID'
  AND "cash_collection_status" IS NULL;

UPDATE "booking_table"
SET "cash_collection_status" = 'PENDING'
WHERE "payment_method" = 'CASH'
  AND "payment_status" <> 'PAID'
  AND "cash_collection_status" IS NULL;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "booking_table_cash_collection_status_idx"
    ON "booking_table"("cash_collection_status");
