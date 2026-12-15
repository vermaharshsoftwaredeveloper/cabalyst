-- Backfill merchant-scoped referral and reward settings.
-- This keeps legacy rows working after merchant_id becomes required.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM "merchant_table") THEN
        INSERT INTO "merchant_table" (
            "merchant_id",
            "code",
            "name",
            "status",
            "is_deleted",
            "created_at",
            "updated_at"
        )
        VALUES (
            '00000000-0000-0000-0000-000000000001',
            'DEFAULT_MERCHANT',
            'Default Merchant',
            'ACTIVE',
            false,
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
        );
    END IF;
END $$;

ALTER TABLE "admin_referral_configs"
    ADD COLUMN IF NOT EXISTS "merchant_id" TEXT;

ALTER TABLE "reward_settings"
    ADD COLUMN IF NOT EXISTS "merchant_id" TEXT;

UPDATE "admin_referral_configs"
SET "merchant_id" = (
    SELECT "merchant_id"
    FROM "merchant_table"
    ORDER BY "created_at" ASC, "merchant_id" ASC
    LIMIT 1
)
WHERE "merchant_id" IS NULL;

UPDATE "reward_settings"
SET "merchant_id" = (
    SELECT "merchant_id"
    FROM "merchant_table"
    ORDER BY "created_at" ASC, "merchant_id" ASC
    LIMIT 1
)
WHERE "merchant_id" IS NULL;

ALTER TABLE "admin_referral_configs"
    ALTER COLUMN "merchant_id" SET NOT NULL;

ALTER TABLE "reward_settings"
    ALTER COLUMN "merchant_id" SET NOT NULL;

DROP INDEX IF EXISTS "admin_referral_configs_referral_type_key";

CREATE UNIQUE INDEX IF NOT EXISTS "admin_referral_configs_merchant_id_referral_type_key"
    ON "admin_referral_configs"("merchant_id", "referral_type");

CREATE INDEX IF NOT EXISTS "admin_referral_configs_merchant_id_idx"
    ON "admin_referral_configs"("merchant_id");

CREATE UNIQUE INDEX IF NOT EXISTS "reward_settings_merchant_id_key"
    ON "reward_settings"("merchant_id");

CREATE INDEX IF NOT EXISTS "reward_settings_merchant_id_idx"
    ON "reward_settings"("merchant_id");

ALTER TABLE "admin_referral_configs"
    ADD CONSTRAINT "admin_referral_configs_merchant_id_fkey"
    FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "reward_settings"
    ADD CONSTRAINT "reward_settings_merchant_id_fkey"
    FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id")
    ON DELETE CASCADE ON UPDATE CASCADE;
