UPDATE "driver_bank_detail_table"
SET "associated_phone_number" = '0000000000'
WHERE "associated_phone_number" IS NULL
   OR TRIM("associated_phone_number") = '';

ALTER TABLE "driver_bank_detail_table"
ALTER COLUMN "associated_phone_number" SET NOT NULL;
