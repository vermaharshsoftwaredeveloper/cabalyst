/*
  Warnings:

  - You are about to drop the column `city_id` on the `admin_geo_fence_zones` table. All the data in the column will be lost.
  - You are about to drop the column `surge_multiplier` on the `admin_geo_fence_zones` table. All the data in the column will be lost.
  - You are about to drop the column `airportSurcharge` on the `airport_ride_details` table. All the data in the column will be lost.
  - You are about to drop the column `name` on the `favorite_location_table` table. All the data in the column will be lost.
  - You are about to drop the column `driver_allowance` on the `outstation_ride_details` table. All the data in the column will be lost.
  - You are about to drop the column `parking_estimate` on the `outstation_ride_details` table. All the data in the column will be lost.
  - You are about to drop the column `toll_estimate` on the `outstation_ride_details` table. All the data in the column will be lost.
  - You are about to drop the column `otp_required` on the `parcel_booking_details` table. All the data in the column will be lost.
  - You are about to drop the column `block_reason` on the `vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `blocked_at` on the `vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `global_vehicle_id` on the `vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `is_blocked_by_merchant` on the `vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `min_allowed_year` on the `vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `unblocked_at` on the `vehicle` table. All the data in the column will be lost.
  - You are about to drop the `global_vehicle_table` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `merchant_id` to the `admin_geo_fence_zones` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "RevenueModel" AS ENUM ('SUBSCRIPTION', 'COMMISSION');

-- CreateEnum
CREATE TYPE "SubscriptionDurationOption" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- AlterEnum
ALTER TYPE "WalletReferenceType" ADD VALUE 'DRIVER_SUBSCRIPTION';

-- DropForeignKey
ALTER TABLE "admin_geo_fence_zones" DROP CONSTRAINT "admin_geo_fence_zones_city_id_fkey";

-- DropForeignKey
ALTER TABLE "global_vehicle_table" DROP CONSTRAINT "global_vehicle_table_category_id_fkey";

-- DropForeignKey
ALTER TABLE "vehicle" DROP CONSTRAINT "vehicle_global_vehicle_id_fkey";

-- DropIndex
DROP INDEX "admin_geo_fence_zones_city_id_idx";

-- AlterTable
ALTER TABLE "admin_geo_fence_zones" DROP COLUMN "city_id",
DROP COLUMN "surge_multiplier",
ADD COLUMN     "boundary" geometry(Polygon, 4326),
ADD COLUMN     "merchant_id" TEXT NOT NULL,
ALTER COLUMN "type" SET DEFAULT 'OPERATIONAL';

-- AlterTable
ALTER TABLE "admin_milestone_rules" ADD COLUMN     "duration" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "name" TEXT NOT NULL DEFAULT 'Milestone Rule';

-- AlterTable
ALTER TABLE "airport_ride_details" DROP COLUMN "airportSurcharge",
ALTER COLUMN "airport_name" DROP NOT NULL;

-- AlterTable
ALTER TABLE "booking_table" ADD COLUMN     "advance_amount" DECIMAL(65,30),
ADD COLUMN     "advance_payment_method" "PaymentMethod",
ADD COLUMN     "advance_payment_status" "PaymentStatus",
ADD COLUMN     "booked_for_email" TEXT,
ADD COLUMN     "complete_pickup_address" TEXT,
ADD COLUMN     "start_otp" TEXT;

-- AlterTable
ALTER TABLE "driver_emergency_contact_table" ADD COLUMN     "email" TEXT;

-- AlterTable
ALTER TABLE "driver_profile_table" ADD COLUMN     "is_merchant_owned" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "emergency_alert_table" ADD COLUMN     "call_status" TEXT;

-- AlterTable
ALTER TABLE "emergency_contact_table" ADD COLUMN     "email" TEXT;

-- AlterTable
ALTER TABLE "favorite_location_table" DROP COLUMN "name";

-- AlterTable
ALTER TABLE "merchant_table" ADD COLUMN     "gst_on_subscription" DECIMAL(65,30),
ADD COLUMN     "revenue_model" "RevenueModel" NOT NULL DEFAULT 'COMMISSION';

-- AlterTable
ALTER TABLE "outstation_ride_details" DROP COLUMN "driver_allowance",
DROP COLUMN "parking_estimate",
DROP COLUMN "toll_estimate";

-- AlterTable
ALTER TABLE "parcel_booking_details" DROP COLUMN "otp_required";

-- AlterTable
ALTER TABLE "rental_ride_details" ADD COLUMN     "package_name" TEXT;

-- AlterTable
ALTER TABLE "vehicle" DROP COLUMN "block_reason",
DROP COLUMN "blocked_at",
DROP COLUMN "global_vehicle_id",
DROP COLUMN "is_blocked_by_merchant",
DROP COLUMN "min_allowed_year",
DROP COLUMN "unblocked_at",
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "vehicle_model" TEXT;

-- AlterTable
ALTER TABLE "vehicle_category_master" ADD COLUMN     "vehicle_icon" TEXT,
ADD COLUMN     "vehicle_image" TEXT,
ADD COLUMN     "vehicle_model" TEXT;

-- AlterTable
ALTER TABLE "vehicle_category_suggestion" ADD COLUMN     "vehicle_icon" TEXT,
ADD COLUMN     "vehicle_image" TEXT,
ADD COLUMN     "vehicle_model" TEXT;

-- DropTable
DROP TABLE "global_vehicle_table";

-- CreateTable
CREATE TABLE "saved_location_table" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "mobile_number" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "saved_location_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupons" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "coupon_code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "discount_value" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "passenger_id" TEXT NOT NULL,
    "expiry_date" TIMESTAMP(3) NOT NULL,
    "is_used" BOOLEAN NOT NULL DEFAULT false,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_subscription_plans" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "vehicle_category_id" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "state_id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "daily_price" DECIMAL(65,30),
    "weekly_price" DECIMAL(65,30),
    "monthly_price" DECIMAL(65,30),
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_subscription_purchases" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "subscription_plan_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "type" "SubscriptionDurationOption" NOT NULL,
    "price_paid" DECIMAL(65,30) NOT NULL,
    "gst_paid" DECIMAL(65,30) NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_subscription_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_settings" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "local_rides" BOOLEAN NOT NULL DEFAULT true,
    "rental_rides" BOOLEAN NOT NULL DEFAULT true,
    "outstation_rides" BOOLEAN NOT NULL DEFAULT true,
    "airport_rides" BOOLEAN NOT NULL DEFAULT true,
    "parcel_delivery" BOOLEAN NOT NULL DEFAULT true,
    "tipping" BOOLEAN NOT NULL DEFAULT true,
    "pause_rides" BOOLEAN NOT NULL DEFAULT true,
    "support_email" TEXT,
    "support_number" TEXT,
    "mail_host" TEXT,
    "mail_port" INTEGER,
    "mail_user" TEXT,
    "mail_pass" TEXT,
    "company_name" TEXT,
    "company_address" TEXT,
    "company_pincode" TEXT,
    "company_icon" TEXT,
    "min_allowed_year" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_revenue_settings" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "commission_rate" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "gst_on_commission" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "platform_fee" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "gst_on_platform_fee" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "tax_invoice_prefix" TEXT NOT NULL DEFAULT 'RS-INV-',
    "apply_platform_fee_on_all_rides" BOOLEAN NOT NULL DEFAULT false,
    "include_gst_in_fare_estimate" BOOLEAN NOT NULL DEFAULT false,
    "gst_on_subscription" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_revenue_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cms_contents" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "url_slug" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "author" TEXT,
    "status" TEXT NOT NULL DEFAULT 'published',
    "views" INTEGER NOT NULL DEFAULT 0,
    "is_system_default" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cms_contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cms_faqs" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'general',
    "display_order" INTEGER NOT NULL DEFAULT 1,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cms_faqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cms_media" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "customer_splash_image" TEXT,
    "driver_splash_image" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cms_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_settings" (
    "id" TEXT NOT NULL,
    "admin_support_number" TEXT,
    "admin_support_email" TEXT,
    "company_name" TEXT,
    "company_address" TEXT,
    "company_pincode" TEXT,
    "company_pic" TEXT,
    "gst_no" TEXT,
    "mail_host" TEXT,
    "mail_port" INTEGER,
    "mail_user" TEXT,
    "mail_pass" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_cash_collection" (
    "mcc_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "collection_date" TIMESTAMP(3) NOT NULL,
    "payment_mode" TEXT NOT NULL,
    "receipt_number" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "collected_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_cash_collection_pkey" PRIMARY KEY ("mcc_id")
);

-- CreateTable
CREATE TABLE "merchant_enquiries" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "user_id" TEXT,
    "name" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "email" TEXT,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_location_table_user_id_idx" ON "saved_location_table"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "saved_location_table_user_id_name_key" ON "saved_location_table"("user_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "coupons_coupon_code_key" ON "coupons"("coupon_code");

-- CreateIndex
CREATE INDEX "coupons_merchant_id_idx" ON "coupons"("merchant_id");

-- CreateIndex
CREATE INDEX "coupons_passenger_id_idx" ON "coupons"("passenger_id");

-- CreateIndex
CREATE INDEX "coupons_coupon_code_idx" ON "coupons"("coupon_code");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_settings_merchant_id_key" ON "merchant_settings"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_settings_merchant_id_idx" ON "merchant_settings"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_revenue_settings_merchant_id_key" ON "merchant_revenue_settings"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_revenue_settings_merchant_id_idx" ON "merchant_revenue_settings"("merchant_id");

-- CreateIndex
CREATE INDEX "cms_contents_merchant_id_idx" ON "cms_contents"("merchant_id");

-- CreateIndex
CREATE INDEX "cms_contents_url_slug_idx" ON "cms_contents"("url_slug");

-- CreateIndex
CREATE INDEX "cms_contents_content_type_status_idx" ON "cms_contents"("content_type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cms_contents_merchant_id_url_slug_key" ON "cms_contents"("merchant_id", "url_slug");

-- CreateIndex
CREATE INDEX "cms_faqs_merchant_id_idx" ON "cms_faqs"("merchant_id");

-- CreateIndex
CREATE INDEX "cms_faqs_category_idx" ON "cms_faqs"("category");

-- CreateIndex
CREATE INDEX "cms_faqs_display_order_idx" ON "cms_faqs"("display_order");

-- CreateIndex
CREATE UNIQUE INDEX "cms_media_merchant_id_key" ON "cms_media"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_cash_collection_receipt_number_key" ON "merchant_cash_collection"("receipt_number");

-- CreateIndex
CREATE INDEX "merchant_cash_collection_merchant_id_idx" ON "merchant_cash_collection"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_cash_collection_driver_id_idx" ON "merchant_cash_collection"("driver_id");

-- CreateIndex
CREATE INDEX "merchant_enquiries_merchant_id_idx" ON "merchant_enquiries"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_enquiries_user_id_idx" ON "merchant_enquiries"("user_id");

-- CreateIndex
CREATE INDEX "admin_geo_fence_zones_merchant_id_idx" ON "admin_geo_fence_zones"("merchant_id");

-- CreateIndex
CREATE INDEX "admin_geofence_boundary_idx" ON "admin_geo_fence_zones" USING GIST ("boundary");

-- AddForeignKey
ALTER TABLE "saved_location_table" ADD CONSTRAINT "saved_location_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passenger_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_geo_fence_zones" ADD CONSTRAINT "admin_geo_fence_zones_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_plans" ADD CONSTRAINT "driver_subscription_plans_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_plans" ADD CONSTRAINT "driver_subscription_plans_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_plans" ADD CONSTRAINT "driver_subscription_plans_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_plans" ADD CONSTRAINT "driver_subscription_plans_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_purchases" ADD CONSTRAINT "driver_subscription_purchases_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_purchases" ADD CONSTRAINT "driver_subscription_purchases_subscription_plan_id_fkey" FOREIGN KEY ("subscription_plan_id") REFERENCES "driver_subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscription_purchases" ADD CONSTRAINT "driver_subscription_purchases_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_settings" ADD CONSTRAINT "merchant_settings_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_revenue_settings" ADD CONSTRAINT "merchant_revenue_settings_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cms_contents" ADD CONSTRAINT "cms_contents_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cms_faqs" ADD CONSTRAINT "cms_faqs_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cms_media" ADD CONSTRAINT "cms_media_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_cash_collection" ADD CONSTRAINT "merchant_cash_collection_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_cash_collection" ADD CONSTRAINT "merchant_cash_collection_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_cash_collection" ADD CONSTRAINT "merchant_cash_collection_collected_by_id_fkey" FOREIGN KEY ("collected_by_id") REFERENCES "user_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_enquiries" ADD CONSTRAINT "merchant_enquiries_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_enquiries" ADD CONSTRAINT "merchant_enquiries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;
