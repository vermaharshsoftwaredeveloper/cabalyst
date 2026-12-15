CREATE TABLE IF NOT EXISTS "merchant_access_grant_table" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "feature_key" "MerchantFeatureKey" NOT NULL,
    "operations" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "granted_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_access_grant_table_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "merchant_access_audit_logs" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "target_user_id" TEXT,
    "feature_key" "MerchantFeatureKey",
    "action" TEXT NOT NULL,
    "old_value" JSONB,
    "new_value" JSONB,
    "performed_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_access_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "merchant_access_grant_table_merchant_id_user_id_feature_key_key"
    ON "merchant_access_grant_table"("merchant_id", "user_id", "feature_key");

CREATE INDEX IF NOT EXISTS "merchant_access_grant_table_merchant_id_idx"
    ON "merchant_access_grant_table"("merchant_id");

CREATE INDEX IF NOT EXISTS "merchant_access_grant_table_user_id_idx"
    ON "merchant_access_grant_table"("user_id");

CREATE INDEX IF NOT EXISTS "merchant_access_grant_table_feature_key_idx"
    ON "merchant_access_grant_table"("feature_key");

CREATE INDEX IF NOT EXISTS "merchant_access_grant_table_is_active_idx"
    ON "merchant_access_grant_table"("is_active");

CREATE INDEX IF NOT EXISTS "merchant_access_grant_table_granted_by_idx"
    ON "merchant_access_grant_table"("granted_by");

CREATE INDEX IF NOT EXISTS "merchant_access_audit_logs_merchant_id_idx"
    ON "merchant_access_audit_logs"("merchant_id");

CREATE INDEX IF NOT EXISTS "merchant_access_audit_logs_target_user_id_idx"
    ON "merchant_access_audit_logs"("target_user_id");

CREATE INDEX IF NOT EXISTS "merchant_access_audit_logs_feature_key_idx"
    ON "merchant_access_audit_logs"("feature_key");

CREATE INDEX IF NOT EXISTS "merchant_access_audit_logs_action_idx"
    ON "merchant_access_audit_logs"("action");

CREATE INDEX IF NOT EXISTS "merchant_access_audit_logs_performed_by_idx"
    ON "merchant_access_audit_logs"("performed_by");

ALTER TABLE "merchant_access_grant_table"
    ADD CONSTRAINT "merchant_access_grant_table_merchant_id_fkey"
    FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "merchant_access_grant_table"
    ADD CONSTRAINT "merchant_access_grant_table_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "merchant_access_grant_table"
    ADD CONSTRAINT "merchant_access_grant_table_granted_by_fkey"
    FOREIGN KEY ("granted_by") REFERENCES "user_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "merchant_access_audit_logs"
    ADD CONSTRAINT "merchant_access_audit_logs_merchant_id_fkey"
    FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "merchant_access_audit_logs"
    ADD CONSTRAINT "merchant_access_audit_logs_target_user_id_fkey"
    FOREIGN KEY ("target_user_id") REFERENCES "user_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "merchant_access_audit_logs"
    ADD CONSTRAINT "merchant_access_audit_logs_performed_by_fkey"
    FOREIGN KEY ("performed_by") REFERENCES "user_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;
