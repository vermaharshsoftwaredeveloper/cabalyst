DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PromoDiscountType') THEN
        CREATE TYPE "PromoDiscountType" AS ENUM ('PERCENTAGE', 'FIXED');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PromoLocationScope') THEN
        CREATE TYPE "PromoLocationScope" AS ENUM ('GLOBAL', 'STATE', 'CITY');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralProgramType') THEN
        CREATE TYPE "ReferralProgramType" AS ENUM ('RIDER', 'DRIVER');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReferralRewardStatus') THEN
        CREATE TYPE "ReferralRewardStatus" AS ENUM ('PENDING', 'CREDITED');
    END IF;
END $$;

ALTER TABLE "promo_codes"
    ADD COLUMN IF NOT EXISTS "title" TEXT,
    ADD COLUMN IF NOT EXISTS "applicable_to" TEXT,
    ADD COLUMN IF NOT EXISTS "service_type_id" TEXT,
    ADD COLUMN IF NOT EXISTS "discount_type" "PromoDiscountType" NOT NULL DEFAULT 'FIXED',
    ADD COLUMN IF NOT EXISTS "discount_value" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS "max_discount_amount" DECIMAL(65,30),
    ADD COLUMN IF NOT EXISTS "min_order_value" DECIMAL(65,30),
    ADD COLUMN IF NOT EXISTS "usage_limit" INTEGER,
    ADD COLUMN IF NOT EXISTS "max_usage_per_user" INTEGER,
    ADD COLUMN IF NOT EXISTS "location_scope" "PromoLocationScope" NOT NULL DEFAULT 'GLOBAL',
    ADD COLUMN IF NOT EXISTS "state_id" TEXT,
    ADD COLUMN IF NOT EXISTS "city_id" TEXT;

CREATE INDEX IF NOT EXISTS "promo_codes_service_type_id_idx" ON "promo_codes"("service_type_id");
CREATE INDEX IF NOT EXISTS "promo_codes_location_scope_idx" ON "promo_codes"("location_scope");
CREATE INDEX IF NOT EXISTS "promo_codes_state_id_idx" ON "promo_codes"("state_id");
CREATE INDEX IF NOT EXISTS "promo_codes_city_id_idx" ON "promo_codes"("city_id");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'promo_codes_service_type_id_fkey'
    ) THEN
        ALTER TABLE "promo_codes"
            ADD CONSTRAINT "promo_codes_service_type_id_fkey"
            FOREIGN KEY ("service_type_id") REFERENCES "service_type_master"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'promo_codes_state_id_fkey'
    ) THEN
        ALTER TABLE "promo_codes"
            ADD CONSTRAINT "promo_codes_state_id_fkey"
            FOREIGN KEY ("state_id") REFERENCES "state_table"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'promo_codes_city_id_fkey'
    ) THEN
        ALTER TABLE "promo_codes"
            ADD CONSTRAINT "promo_codes_city_id_fkey"
            FOREIGN KEY ("city_id") REFERENCES "city_table"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "admin_referral_configs" (
    "id" TEXT NOT NULL,
    "referral_type" "ReferralProgramType" NOT NULL,
    "referrer_bonus_amount" DECIMAL(65,30) NOT NULL,
    "referee_bonus_amount" DECIMAL(65,30) NOT NULL,
    "min_rides_for_activation" INTEGER NOT NULL DEFAULT 1,
    "max_referrals_per_user" INTEGER,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "admin_referral_configs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_referral_configs_referral_type_key" ON "admin_referral_configs"("referral_type");
CREATE INDEX IF NOT EXISTS "admin_referral_configs_is_enabled_idx" ON "admin_referral_configs"("is_enabled");

ALTER TABLE "referrals"
    ADD COLUMN IF NOT EXISTS "bonus_amount" DECIMAL(65,30),
    ADD COLUMN IF NOT EXISTS "referral_type" "ReferralProgramType" NOT NULL DEFAULT 'RIDER',
    ADD COLUMN IF NOT EXISTS "reward_status" "ReferralRewardStatus" NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS "rewarded_at" TIMESTAMP(3);

ALTER TABLE "admin_notification_campaigns"
    ADD COLUMN IF NOT EXISTS "image_url" TEXT;

DROP INDEX IF EXISTS "admin_notification_campaigns_template_id_idx";

ALTER TABLE "admin_notification_campaigns"
    DROP CONSTRAINT IF EXISTS "admin_notification_campaigns_template_id_fkey";

ALTER TABLE "admin_notification_campaigns"
    DROP COLUMN IF EXISTS "template_id";

DROP TABLE IF EXISTS "admin_notification_templates";
