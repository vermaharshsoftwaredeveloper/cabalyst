ALTER TABLE "driver_setting_table"
DROP COLUMN "language",
ADD COLUMN "language_id" TEXT;

CREATE INDEX "driver_setting_table_language_id_idx" ON "driver_setting_table"("language_id");

ALTER TABLE "driver_setting_table"
ADD CONSTRAINT "driver_setting_table_language_id_fkey"
FOREIGN KEY ("language_id") REFERENCES "language_directory"("lid")
ON DELETE SET NULL
ON UPDATE CASCADE;
