ALTER TABLE "driver_bank_detail_table"
ADD COLUMN "ifsc" TEXT,
ADD COLUMN "associated_phone_number" TEXT,
ADD COLUMN "upi_id" TEXT;

UPDATE "driver_bank_detail_table"
SET "ifsc" = COALESCE(NULLIF(TRIM("routing_number"), ''), 'PENDING_IFSC')
WHERE "ifsc" IS NULL;

ALTER TABLE "driver_bank_detail_table"
ALTER COLUMN "ifsc" SET NOT NULL;

ALTER TABLE "driver_bank_detail_table"
DROP COLUMN "routing_number";
