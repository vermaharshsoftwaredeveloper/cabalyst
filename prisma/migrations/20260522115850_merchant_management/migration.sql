-- CreateEnum
CREATE TYPE "MerchantStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BLOCKED');

-- CreateEnum
CREATE TYPE "MerchantFeatureKey" AS ENUM ('LOCAL_RIDE', 'LIVE_TRACKING', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL', 'SCHEDULED_BOOKING', 'DRIVER_MANAGEMENT', 'USER_MANAGEMENT', 'PRICING_RULES', 'PROMO_CODES', 'DOCUMENT_MANAGEMENT', 'REPORTS', 'NOTIFICATIONS', 'WALLET', 'REFERRAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'MERCHANT_OWNER';
ALTER TYPE "Role" ADD VALUE 'MERCHANT_ADMIN';
ALTER TYPE "Role" ADD VALUE 'MERCHANT_STAFF';

-- AlterTable
ALTER TABLE "user_session_table" ADD COLUMN     "merchant_id" TEXT;

-- AlterTable
ALTER TABLE "user_table" ADD COLUMN     "merchant_id" TEXT;

-- CreateTable
CREATE TABLE "merchant_table" (
    "merchant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "contact_name" TEXT,
    "email" TEXT,
    "phone_no" TEXT,
    "logo_url" TEXT,
    "status" "MerchantStatus" NOT NULL DEFAULT 'ACTIVE',
    "blocked_reason" TEXT,
    "blocked_at" TIMESTAMP(3),
    "unblocked_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_table_pkey" PRIMARY KEY ("merchant_id")
);

-- CreateTable
CREATE TABLE "merchant_feature_access_table" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "feature_key" "MerchantFeatureKey" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_feature_access_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_audit_logs" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity_id" TEXT,
    "old_value" JSONB,
    "new_value" JSONB,
    "performed_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchant_table_code_key" ON "merchant_table"("code");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_table_email_key" ON "merchant_table"("email");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_table_phone_no_key" ON "merchant_table"("phone_no");

-- CreateIndex
CREATE INDEX "merchant_table_name_idx" ON "merchant_table"("name");

-- CreateIndex
CREATE INDEX "merchant_table_status_idx" ON "merchant_table"("status");

-- CreateIndex
CREATE INDEX "merchant_table_is_deleted_idx" ON "merchant_table"("is_deleted");

-- CreateIndex
CREATE INDEX "merchant_feature_access_table_merchant_id_idx" ON "merchant_feature_access_table"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_feature_access_table_feature_key_idx" ON "merchant_feature_access_table"("feature_key");

-- CreateIndex
CREATE INDEX "merchant_feature_access_table_enabled_idx" ON "merchant_feature_access_table"("enabled");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_feature_access_table_merchant_id_feature_key_key" ON "merchant_feature_access_table"("merchant_id", "feature_key");

-- CreateIndex
CREATE INDEX "merchant_audit_logs_merchant_id_idx" ON "merchant_audit_logs"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_audit_logs_action_idx" ON "merchant_audit_logs"("action");

-- CreateIndex
CREATE INDEX "merchant_audit_logs_performed_by_idx" ON "merchant_audit_logs"("performed_by");

-- CreateIndex
CREATE INDEX "user_session_table_merchant_id_status_idx" ON "user_session_table"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "user_table_merchant_id_idx" ON "user_table"("merchant_id");

-- AddForeignKey
ALTER TABLE "merchant_feature_access_table" ADD CONSTRAINT "merchant_feature_access_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_audit_logs" ADD CONSTRAINT "merchant_audit_logs_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_table" ADD CONSTRAINT "user_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_session_table" ADD CONSTRAINT "user_session_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE SET NULL ON UPDATE CASCADE;
