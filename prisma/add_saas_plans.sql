-- Create SaaS Plans table
CREATE TABLE IF NOT EXISTS "saas_plans" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(65,30) NOT NULL,
    "duration_in_days" INTEGER NOT NULL,
    "web_access" BOOLEAN NOT NULL DEFAULT true,
    "app_access" BOOLEAN NOT NULL DEFAULT false,
    "included_sms_tokens" INTEGER NOT NULL DEFAULT 0,
    "included_google_tokens" INTEGER NOT NULL DEFAULT 0,
    "services" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_plans_pkey" PRIMARY KEY ("id")
);

-- Create unique indexes on name and slug
CREATE UNIQUE INDEX IF NOT EXISTS "saas_plans_name_key" ON "saas_plans"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "saas_plans_slug_key" ON "saas_plans"("slug");

-- Create Merchant Subscriptions table
CREATE TABLE IF NOT EXISTS "merchant_subscriptions" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_subscriptions_pkey" PRIMARY KEY ("id")
);

-- Add indexes on merchant_subscriptions
CREATE INDEX IF NOT EXISTS "merchant_subscriptions_merchant_id_idx" ON "merchant_subscriptions"("merchant_id");
CREATE INDEX IF NOT EXISTS "merchant_subscriptions_plan_id_idx" ON "merchant_subscriptions"("plan_id");
CREATE INDEX IF NOT EXISTS "merchant_subscriptions_status_idx" ON "merchant_subscriptions"("status");

-- Add foreign keys to merchant_subscriptions
ALTER TABLE "merchant_subscriptions" DROP CONSTRAINT IF EXISTS "merchant_subscriptions_merchant_id_fkey";
ALTER TABLE "merchant_subscriptions" ADD CONSTRAINT "merchant_subscriptions_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "merchant_subscriptions" DROP CONSTRAINT IF EXISTS "merchant_subscriptions_plan_id_fkey";
ALTER TABLE "merchant_subscriptions" ADD CONSTRAINT "merchant_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "saas_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Add new columns to merchant_table if they do not exist
ALTER TABLE "merchant_table" ADD COLUMN IF NOT EXISTS "current_plan_id" TEXT;
ALTER TABLE "merchant_table" ADD COLUMN IF NOT EXISTS "sms_token_balance" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "merchant_table" ADD COLUMN IF NOT EXISTS "google_api_token_balance" INTEGER NOT NULL DEFAULT 0;

-- Add foreign key reference in merchant_table to saas_plans
ALTER TABLE "merchant_table" DROP CONSTRAINT IF EXISTS "merchant_table_current_plan_id_fkey";
ALTER TABLE "merchant_table" ADD CONSTRAINT "merchant_table_current_plan_id_fkey" FOREIGN KEY ("current_plan_id") REFERENCES "saas_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
