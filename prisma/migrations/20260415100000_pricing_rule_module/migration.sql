DROP TABLE IF EXISTS "pricing_rule_history";
DROP TABLE IF EXISTS "pricing_rule";
DROP TABLE IF EXISTS "state_pricing";
DROP TABLE IF EXISTS "global_pricing";
DROP TYPE IF EXISTS "PricingScope";

CREATE TYPE "PricingScope" AS ENUM ('GLOBAL', 'STATE', 'CITY');

CREATE TABLE "pricing_rule" (
    "id" TEXT NOT NULL,
    "pricing_key" TEXT NOT NULL,
    "scope" "PricingScope" NOT NULL DEFAULT 'GLOBAL',
    "country_id" TEXT NOT NULL,
    "state_id" TEXT,
    "city_id" TEXT,
    "service_type_id" TEXT NOT NULL,
    "vehicle_category_id" TEXT NOT NULL,
    "parent_pricing_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "pricing_config" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pricing_rule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pricing_rule_history" (
    "id" TEXT NOT NULL,
    "pricing_rule_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "change_type" TEXT,
    "old_snapshot" JSONB NOT NULL,
    "new_snapshot" JSONB NOT NULL,
    "changed_by" TEXT,
    "change_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pricing_rule_history_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pricing_rule_pricing_key_key" ON "pricing_rule"("pricing_key");
CREATE UNIQUE INDEX "pricing_rule_unique_combo" ON "pricing_rule"("country_id", "state_id", "city_id", "service_type_id", "vehicle_category_id", "scope");
CREATE INDEX "pricing_rule_country_id_idx" ON "pricing_rule"("country_id");
CREATE INDEX "pricing_rule_state_id_idx" ON "pricing_rule"("state_id");
CREATE INDEX "pricing_rule_city_id_idx" ON "pricing_rule"("city_id");
CREATE INDEX "pricing_rule_service_type_id_idx" ON "pricing_rule"("service_type_id");
CREATE INDEX "pricing_rule_vehicle_category_id_idx" ON "pricing_rule"("vehicle_category_id");
CREATE INDEX "pricing_rule_scope_idx" ON "pricing_rule"("scope");
CREATE INDEX "pricing_rule_is_active_idx" ON "pricing_rule"("is_active");

CREATE INDEX "pricing_rule_history_pricing_rule_id_idx" ON "pricing_rule_history"("pricing_rule_id");
CREATE INDEX "pricing_rule_history_version_idx" ON "pricing_rule_history"("version");
CREATE INDEX "pricing_rule_history_change_type_idx" ON "pricing_rule_history"("change_type");

ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "country_directory"("cid") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_type_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_parent_pricing_id_fkey" FOREIGN KEY ("parent_pricing_id") REFERENCES "pricing_rule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "pricing_rule_history" ADD CONSTRAINT "pricing_rule_history_pricing_rule_id_fkey" FOREIGN KEY ("pricing_rule_id") REFERENCES "pricing_rule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
