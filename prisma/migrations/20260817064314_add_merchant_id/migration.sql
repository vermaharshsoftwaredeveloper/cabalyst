/*
  Warnings:

  - You are about to drop the column `fuelType` on the `vehicle_category_master` table. All the data in the column will be lost.
  - You are about to drop the column `isAdsAllowed` on the `vehicle_category_master` table. All the data in the column will be lost.
  - You are about to drop the column `isCommercialAllowed` on the `vehicle_category_master` table. All the data in the column will be lost.
  - You are about to drop the column `luggageCapacity` on the `vehicle_category_master` table. All the data in the column will be lost.
  - You are about to drop the column `minAllowedYear` on the `vehicle_category_master` table. All the data in the column will be lost.
  - You are about to drop the column `registrationType` on the `vehicle_category_master` table. All the data in the column will be lost.
  - You are about to drop the `driver_subscriptions` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `subscription_plans` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[name,merchant_id]` on the table `vehicle_category_master` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "SuggestionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SaaSInvoiceStatus" AS ENUM ('PAID', 'PENDING', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "SaaSInvoicePaymentMethod" AS ENUM ('CREDIT_CARD', 'BANK_TRANSFER', 'PAYPAL', 'WALLET');

-- CreateEnum
CREATE TYPE "MerchantTransactionType" AS ENUM ('CREDIT_RECHARGE', 'DEBIT_API_QUOTA', 'DEBIT_SUBSCRIPTION', 'REFUND');

-- CreateEnum
CREATE TYPE "BillingInvoiceType" AS ENUM ('COMMISSION', 'SUBSCRIPTION');

-- CreateEnum
CREATE TYPE "BillingInvoiceStatus" AS ENUM ('PAID', 'PENDING', 'FAILED');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('SETTLED', 'UNSETTLED');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('COMPLETED', 'PROCESSING', 'FAILED');

-- CreateEnum
CREATE TYPE "PayoutMethod" AS ENUM ('BANK_TRANSFER', 'CASH', 'UPI');

-- DropForeignKey
ALTER TABLE "driver_subscriptions" DROP CONSTRAINT "driver_subscriptions_driver_id_fkey";

-- DropForeignKey
ALTER TABLE "driver_subscriptions" DROP CONSTRAINT "driver_subscriptions_plan_id_fkey";

-- DropForeignKey
ALTER TABLE "subscription_plans" DROP CONSTRAINT "subscription_plans_state_id_fkey";

-- DropIndex
DROP INDEX "vehicle_category_master_name_key";

-- AlterTable
ALTER TABLE "admin_audit_logs" ADD COLUMN     "description" TEXT,
ADD COLUMN     "ip_address" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'SUCCESS';

-- AlterTable
ALTER TABLE "admin_notification_campaigns" ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'SYSTEM';

-- AlterTable
ALTER TABLE "merchant_table" ADD COLUMN     "address" TEXT,
ADD COLUMN     "current_plan_id" TEXT,
ADD COLUMN     "google_api_token_balance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "gst_no" TEXT,
ADD COLUMN     "sms_token_balance" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "code" DROP NOT NULL,
ALTER COLUMN "name" DROP NOT NULL;

-- AlterTable
ALTER TABLE "vehicle" ADD COLUMN     "fuel_type" "FuelTypeEnum",
ADD COLUMN     "is_merchant_owned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "min_allowed_year" INTEGER,
ADD COLUMN     "registration_type" "RegistrationTypeEnum",
ALTER COLUMN "rc_no" DROP NOT NULL,
ALTER COLUMN "vehicle_front_pic" DROP NOT NULL,
ALTER COLUMN "vehicle_back_pic" DROP NOT NULL,
ALTER COLUMN "vehicle_registration_date" DROP NOT NULL;

-- AlterTable
ALTER TABLE "vehicle_category_master" DROP COLUMN "fuelType",
DROP COLUMN "isAdsAllowed",
DROP COLUMN "isCommercialAllowed",
DROP COLUMN "luggageCapacity",
DROP COLUMN "minAllowedYear",
DROP COLUMN "registrationType",
ADD COLUMN     "merchant_id" TEXT;

-- DropTable
DROP TABLE "driver_subscriptions";

-- DropTable
DROP TABLE "subscription_plans";

-- CreateTable
CREATE TABLE "merchant_employee_profile_table" (
    "mep_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "profile_pic" TEXT,
    "date_of_birth" TIMESTAMP(3) NOT NULL,
    "gender" "Gender" NOT NULL,
    "status" "Status" NOT NULL DEFAULT 'INACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "designation" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "onboarding_status" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "merchant_employee_profile_table_pkey" PRIMARY KEY ("mep_id")
);

-- CreateTable
CREATE TABLE "merchant_employee_permission_table" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "permission_group_id" TEXT NOT NULL,

    CONSTRAINT "merchant_employee_permission_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_permission_group_table" (
    "mpg_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "group_name" TEXT NOT NULL,
    "config" JSONB,

    CONSTRAINT "merchant_permission_group_table_pkey" PRIMARY KEY ("mpg_id")
);

-- CreateTable
CREATE TABLE "vehicle_category_suggestion" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vehicle_type" "VehicleTypeEnum" NOT NULL,
    "seating_capacity" INTEGER,
    "description" TEXT,
    "status" "SuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason" TEXT,
    "approved_by" TEXT,
    "rejected_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vehicle_category_suggestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saas_plans" (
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
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saas_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_subscriptions" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saas_invoices" (
    "id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "plan_id" TEXT,
    "amount" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "payment_method" "SaaSInvoicePaymentMethod" NOT NULL,
    "status" "SaaSInvoiceStatus" NOT NULL DEFAULT 'PENDING',
    "billing_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saas_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_wallets" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "balance" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "total_spent" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "last_recharge_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_wallet_transactions" (
    "id" TEXT NOT NULL,
    "merchant_wallet_id" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "type" "MerchantTransactionType" NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'COMPLETED',
    "description" TEXT,
    "reference_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_billing_invoice_table" (
    "mbi_id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "driver_id" TEXT,
    "amount" DECIMAL(10,2) NOT NULL,
    "type" "BillingInvoiceType" NOT NULL,
    "status" "BillingInvoiceStatus" NOT NULL DEFAULT 'PENDING',
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_billing_invoice_table_pkey" PRIMARY KEY ("mbi_id")
);

-- CreateTable
CREATE TABLE "merchant_settlement_table" (
    "ms_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "rides_count" INTEGER NOT NULL DEFAULT 0,
    "gross_amount" DECIMAL(10,2) NOT NULL,
    "commission" DECIMAL(10,2) NOT NULL,
    "net_amount" DECIMAL(10,2) NOT NULL,
    "status" "SettlementStatus" NOT NULL DEFAULT 'UNSETTLED',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "settled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_settlement_table_pkey" PRIMARY KEY ("ms_id")
);

-- CreateTable
CREATE TABLE "merchant_payout_table" (
    "mp_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "method" "PayoutMethod" NOT NULL DEFAULT 'BANK_TRANSFER',
    "status" "PayoutStatus" NOT NULL DEFAULT 'PROCESSING',
    "payout_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_payout_table_pkey" PRIMARY KEY ("mp_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchant_employee_permission_table_employee_id_permission_g_key" ON "merchant_employee_permission_table"("employee_id", "permission_group_id");

-- CreateIndex
CREATE INDEX "merchant_permission_group_table_merchant_id_idx" ON "merchant_permission_group_table"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_permission_group_table_merchant_id_group_name_key" ON "merchant_permission_group_table"("merchant_id", "group_name");

-- CreateIndex
CREATE INDEX "vehicle_category_suggestion_merchant_id_idx" ON "vehicle_category_suggestion"("merchant_id");

-- CreateIndex
CREATE INDEX "vehicle_category_suggestion_status_idx" ON "vehicle_category_suggestion"("status");

-- CreateIndex
CREATE UNIQUE INDEX "saas_plans_name_key" ON "saas_plans"("name");

-- CreateIndex
CREATE UNIQUE INDEX "saas_plans_slug_key" ON "saas_plans"("slug");

-- CreateIndex
CREATE INDEX "merchant_subscriptions_merchant_id_idx" ON "merchant_subscriptions"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_subscriptions_plan_id_idx" ON "merchant_subscriptions"("plan_id");

-- CreateIndex
CREATE INDEX "merchant_subscriptions_status_idx" ON "merchant_subscriptions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "saas_invoices_invoice_number_key" ON "saas_invoices"("invoice_number");

-- CreateIndex
CREATE INDEX "saas_invoices_merchant_id_idx" ON "saas_invoices"("merchant_id");

-- CreateIndex
CREATE INDEX "saas_invoices_status_idx" ON "saas_invoices"("status");

-- CreateIndex
CREATE INDEX "saas_invoices_billing_date_idx" ON "saas_invoices"("billing_date");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_wallets_merchant_id_key" ON "merchant_wallets"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_wallet_transactions_merchant_wallet_id_idx" ON "merchant_wallet_transactions"("merchant_wallet_id");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_billing_invoice_table_invoice_number_key" ON "merchant_billing_invoice_table"("invoice_number");

-- CreateIndex
CREATE INDEX "merchant_billing_invoice_table_merchant_id_idx" ON "merchant_billing_invoice_table"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_billing_invoice_table_driver_id_idx" ON "merchant_billing_invoice_table"("driver_id");

-- CreateIndex
CREATE INDEX "merchant_billing_invoice_table_status_idx" ON "merchant_billing_invoice_table"("status");

-- CreateIndex
CREATE INDEX "merchant_billing_invoice_table_type_idx" ON "merchant_billing_invoice_table"("type");

-- CreateIndex
CREATE INDEX "merchant_settlement_table_merchant_id_idx" ON "merchant_settlement_table"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_settlement_table_driver_id_idx" ON "merchant_settlement_table"("driver_id");

-- CreateIndex
CREATE INDEX "merchant_settlement_table_status_idx" ON "merchant_settlement_table"("status");

-- CreateIndex
CREATE INDEX "merchant_payout_table_merchant_id_idx" ON "merchant_payout_table"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_payout_table_driver_id_idx" ON "merchant_payout_table"("driver_id");

-- CreateIndex
CREATE INDEX "merchant_payout_table_status_idx" ON "merchant_payout_table"("status");

-- CreateIndex
CREATE INDEX "admin_audit_logs_status_idx" ON "admin_audit_logs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_category_master_name_merchant_id_key" ON "vehicle_category_master"("name", "merchant_id");

-- AddForeignKey
ALTER TABLE "merchant_table" ADD CONSTRAINT "merchant_table_current_plan_id_fkey" FOREIGN KEY ("current_plan_id") REFERENCES "saas_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_employee_profile_table" ADD CONSTRAINT "merchant_employee_profile_table_mep_id_fkey" FOREIGN KEY ("mep_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_employee_profile_table" ADD CONSTRAINT "merchant_employee_profile_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_employee_permission_table" ADD CONSTRAINT "merchant_employee_permission_table_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "merchant_employee_profile_table"("mep_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_employee_permission_table" ADD CONSTRAINT "merchant_employee_permission_table_permission_group_id_fkey" FOREIGN KEY ("permission_group_id") REFERENCES "merchant_permission_group_table"("mpg_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_permission_group_table" ADD CONSTRAINT "merchant_permission_group_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_category_suggestion" ADD CONSTRAINT "vehicle_category_suggestion_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_subscriptions" ADD CONSTRAINT "merchant_subscriptions_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_subscriptions" ADD CONSTRAINT "merchant_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "saas_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_invoices" ADD CONSTRAINT "saas_invoices_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_invoices" ADD CONSTRAINT "saas_invoices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "saas_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_wallets" ADD CONSTRAINT "merchant_wallets_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_wallet_transactions" ADD CONSTRAINT "merchant_wallet_transactions_merchant_wallet_id_fkey" FOREIGN KEY ("merchant_wallet_id") REFERENCES "merchant_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_billing_invoice_table" ADD CONSTRAINT "merchant_billing_invoice_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_billing_invoice_table" ADD CONSTRAINT "merchant_billing_invoice_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_settlement_table" ADD CONSTRAINT "merchant_settlement_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_settlement_table" ADD CONSTRAINT "merchant_settlement_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_payout_table" ADD CONSTRAINT "merchant_payout_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_payout_table" ADD CONSTRAINT "merchant_payout_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;
