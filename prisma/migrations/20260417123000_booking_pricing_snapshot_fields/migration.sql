ALTER TABLE "booking_table"
ADD COLUMN IF NOT EXISTS "pricing_rule_id" TEXT,
ADD COLUMN IF NOT EXISTS "pricing_scope" TEXT,
ADD COLUMN IF NOT EXISTS "pricing_version" INTEGER,
ADD COLUMN IF NOT EXISTS "pricing_snapshot" JSONB,
ADD COLUMN IF NOT EXISTS "fare_breakdown_snapshot" JSONB;
