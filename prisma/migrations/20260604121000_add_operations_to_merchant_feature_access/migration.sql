ALTER TABLE "merchant_feature_access_table"
ADD COLUMN IF NOT EXISTS "operations" JSONB;
