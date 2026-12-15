-- CreateEnum
CREATE TYPE "CmsFaqRole" AS ENUM ('PASSENGER', 'DRIVER');

-- CreateEnum
CREATE TYPE "StorageMediaType" AS ENUM ('IMAGE', 'CALL_RECORDING', 'DOCUMENT', 'OTHER');

-- AlterEnum
ALTER TYPE "AddonType" ADD VALUE 'STORAGE';

-- AlterEnum
ALTER TYPE "TokenType" ADD VALUE 'STORAGE_BYTES';

-- AlterTable
ALTER TABLE "admin_settings" ADD COLUMN     "firebase_storage_cost_per_gb" DECIMAL(65,30) DEFAULT 0.026,
ADD COLUMN     "firebase_storage_free_mb" INTEGER DEFAULT 500,
ADD COLUMN     "firebase_storage_limit_percentage" INTEGER DEFAULT 80;

-- AlterTable
ALTER TABLE "cms_faqs" ADD COLUMN     "user_role" "CmsFaqRole" NOT NULL DEFAULT 'PASSENGER';

-- AlterTable
ALTER TABLE "merchant_table" ADD COLUMN     "addon_storage_bytes" DECIMAL(20,0) NOT NULL DEFAULT 0,
ADD COLUMN     "plan_storage_bytes" DECIMAL(20,0) NOT NULL DEFAULT 0,
ADD COLUMN     "storage_alert_sent_at" TIMESTAMP(3),
ADD COLUMN     "storage_used_bytes" DECIMAL(20,0) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "merchant_wallets" ADD COLUMN     "auto_pay_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "auto_pay_method" TEXT,
ADD COLUMN     "auto_recharge_amount" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
ADD COLUMN     "last_auto_topup_attempt_at" TIMESTAMP(3),
ADD COLUMN     "min_wallet_balance" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
ADD COLUMN     "razorpay_mandate_token_id" TEXT;

-- AlterTable
ALTER TABLE "saas_plans" ADD COLUMN     "included_storage_mb" INTEGER NOT NULL DEFAULT 1024;

-- CreateTable
CREATE TABLE "merchant_storage_objects" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,
    "size_bytes" DECIMAL(20,0) NOT NULL,
    "media_type" "StorageMediaType" NOT NULL DEFAULT 'OTHER',
    "mime_type" TEXT,
    "uploaded_by_id" TEXT,
    "reference_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_storage_objects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchant_storage_objects_file_path_key" ON "merchant_storage_objects"("file_path");

-- CreateIndex
CREATE INDEX "merchant_storage_objects_merchant_id_status_idx" ON "merchant_storage_objects"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "merchant_storage_objects_merchant_id_media_type_idx" ON "merchant_storage_objects"("merchant_id", "media_type");

-- CreateIndex
CREATE INDEX "cms_faqs_merchant_id_user_role_idx" ON "cms_faqs"("merchant_id", "user_role");

-- AddForeignKey
ALTER TABLE "merchant_storage_objects" ADD CONSTRAINT "merchant_storage_objects_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;
