-- Make pricing rules tenant-owned. Existing global rules are copied to each
-- active merchant so every merchant starts from the same legacy pricing base.

ALTER TABLE "pricing_rule"
    ADD COLUMN IF NOT EXISTS "merchant_id" TEXT;

DO $$
DECLARE
    default_merchant_id TEXT;
BEGIN
    SELECT "merchant_id"
    INTO default_merchant_id
    FROM "merchant_table"
    WHERE "is_deleted" = false
    ORDER BY
        CASE WHEN "status" = 'ACTIVE' THEN 0 ELSE 1 END,
        "created_at" ASC,
        "merchant_id" ASC
    LIMIT 1;

    IF default_merchant_id IS NULL THEN
        default_merchant_id := '00000000-0000-0000-0000-000000000000';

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
            default_merchant_id,
            'DEFAULT_MERCHANT',
            'Default Merchant',
            'ACTIVE',
            false,
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
        )
        ON CONFLICT ("merchant_id") DO NOTHING;
    END IF;

    UPDATE "pricing_rule"
    SET "merchant_id" = default_merchant_id
    WHERE "merchant_id" IS NULL;

    INSERT INTO "pricing_rule" (
        "id",
        "merchant_id",
        "pricing_key",
        "scope",
        "country_id",
        "state_id",
        "city_id",
        "service_type_id",
        "vehicle_category_id",
        "parent_pricing_id",
        "version",
        "pricing_config",
        "is_active",
        "created_by",
        "updated_by",
        "created_at",
        "updated_at"
    )
    SELECT
        'pr_' || md5(random()::text || clock_timestamp()::text || source."id" || merchant."merchant_id"),
        merchant."merchant_id",
        source."pricing_key",
        source."scope",
        source."country_id",
        source."state_id",
        source."city_id",
        source."service_type_id",
        source."vehicle_category_id",
        NULL,
        source."version",
        source."pricing_config",
        source."is_active",
        source."created_by",
        source."updated_by",
        source."created_at",
        source."updated_at"
    FROM "pricing_rule" source
    JOIN "merchant_table" merchant
        ON merchant."is_deleted" = false
       AND merchant."merchant_id" <> default_merchant_id
    WHERE source."merchant_id" = default_merchant_id
      AND NOT EXISTS (
          SELECT 1
          FROM "pricing_rule" existing
          WHERE existing."merchant_id" = merchant."merchant_id"
            AND existing."pricing_key" = source."pricing_key"
      );
END $$;

DROP INDEX IF EXISTS "pricing_rule_pricing_key_key";
DROP INDEX IF EXISTS "pricing_rule_unique_combo";
DROP INDEX IF EXISTS "pricing_rule_country_id_state_id_city_id_service_type_id_ve_key";

ALTER TABLE "pricing_rule"
    ALTER COLUMN "merchant_id" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "pricing_rule_merchant_id_pricing_key_key"
    ON "pricing_rule"("merchant_id", "pricing_key");

CREATE UNIQUE INDEX IF NOT EXISTS "pricing_rule_unique_combo"
    ON "pricing_rule"("merchant_id", "country_id", "state_id", "city_id", "service_type_id", "vehicle_category_id", "scope");

CREATE INDEX IF NOT EXISTS "pricing_rule_merchant_id_idx"
    ON "pricing_rule"("merchant_id");

ALTER TABLE "pricing_rule"
    ADD CONSTRAINT "pricing_rule_merchant_id_fkey"
    FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id")
    ON DELETE CASCADE ON UPDATE CASCADE;
