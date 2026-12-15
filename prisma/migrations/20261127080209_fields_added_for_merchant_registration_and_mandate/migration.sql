-- CreateEnum
CREATE TYPE "AddonType" AS ENUM ('GOOGLE_MAPS', 'SMS', 'WEBRTC_CALL');

-- AlterEnum
ALTER TYPE "SaaSInvoicePaymentMethod" ADD VALUE 'RAZORPAY';

-- AlterTable
ALTER TABLE "merchant_subscriptions" ADD COLUMN     "auto_pay_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "billing_cycle" TEXT NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "last_token_refill_at" TIMESTAMP(3),
ADD COLUMN     "next_token_refill_at" TIMESTAMP(3),
ADD COLUMN     "payment_method" TEXT NOT NULL DEFAULT 'RAZORPAY',
ADD COLUMN     "price_paid" DECIMAL(65,30),
ADD COLUMN     "razorpay_subscription_id" TEXT,
ADD COLUMN     "razorpay_token_id" TEXT;

-- AlterTable
ALTER TABLE "merchant_table" ADD COLUMN     "addon_google_token_balance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "addon_sms_token_balance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "addon_webrtc_minutes_balance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthly_google_token_quota" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthly_google_tokens_remaining" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthly_sms_token_quota" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthly_sms_tokens_remaining" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthly_webrtc_quota" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "monthly_webrtc_remaining" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "razorpay_customer_id" TEXT;

-- AlterTable
ALTER TABLE "saas_plans" ADD COLUMN     "monthly_price" DECIMAL(65,30),
ADD COLUMN     "yearly_price" DECIMAL(65,30);

-- CreateTable
CREATE TABLE "saas_addons" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "type" "AddonType" NOT NULL,
    "token_count" INTEGER NOT NULL,
    "price" DECIMAL(65,30) NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saas_addons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_addon_purchases" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "addon_id" TEXT NOT NULL,
    "addon_type" "AddonType" NOT NULL,
    "token_count" INTEGER NOT NULL,
    "price_paid" DECIMAL(65,30) NOT NULL,
    "invoice_number" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_addon_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "saas_addons_slug_key" ON "saas_addons"("slug");

-- CreateIndex
CREATE INDEX "merchant_addon_purchases_merchant_id_idx" ON "merchant_addon_purchases"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_addon_purchases_addon_type_idx" ON "merchant_addon_purchases"("addon_type");

-- AddForeignKey
ALTER TABLE "merchant_addon_purchases" ADD CONSTRAINT "merchant_addon_purchases_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_addon_purchases" ADD CONSTRAINT "merchant_addon_purchases_addon_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "saas_addons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
