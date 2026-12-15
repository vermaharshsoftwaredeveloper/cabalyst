ALTER TABLE "merchant_feature_access_table"
ADD COLUMN IF NOT EXISTS "created_by" TEXT,
ADD COLUMN IF NOT EXISTS "updated_by" TEXT;
