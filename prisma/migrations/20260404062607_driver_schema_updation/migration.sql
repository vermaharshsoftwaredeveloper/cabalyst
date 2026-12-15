/*
  Warnings:

  - You are about to drop the column `applies_to` on the `admin_document_configs` table. All the data in the column will be lost.
  - You are about to drop the column `is_adhoc` on the `admin_document_configs` table. All the data in the column will be lost.
  - You are about to alter the column `referrer_bonus_amount` on the `admin_referral_configs` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `referee_bonus_amount` on the `admin_referral_configs` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `estimated_distance_km` on the `outstation_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `base_fare` on the `outstation_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `toll_estimate` on the `outstation_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `parking_estimate` on the `outstation_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `night_charge` on the `outstation_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `driver_allowance` on the `outstation_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `discount_value` on the `promo_codes` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `max_discount_amount` on the `promo_codes` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `bonus_amount` on the `referrals` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `package_fare` on the `rental_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `extra_km_charge` on the `rental_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to alter the column `extra_minute_charge` on the `rental_ride_details` table. The data in that column could be lost. The data in that column will be cast from `Decimal` to `Decimal(65,30)`.
  - You are about to drop the `admin_currencies` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `admin_document_verification_logs` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `admin_entity_documents` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `admin_language_labels` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `admin_languages` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `target_type` to the `admin_document_configs` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "admin_document_verification_logs" DROP CONSTRAINT "admin_document_verification_logs_document_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_entity_documents" DROP CONSTRAINT "admin_entity_documents_document_config_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_language_labels" DROP CONSTRAINT "admin_language_labels_language_id_fkey";

-- DropIndex
DROP INDEX "admin_document_configs_applies_to_idx";

-- AlterTable
ALTER TABLE "admin_document_configs" DROP COLUMN "applies_to",
DROP COLUMN "is_adhoc",
ADD COLUMN     "back_image_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "document_number_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "front_image_required" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "is_editable_by_entity" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "target_type" "AdminDocumentTargetType" NOT NULL;

-- AlterTable
ALTER TABLE "admin_referral_configs" ADD COLUMN     "max_referrals_per_user" INTEGER,
ALTER COLUMN "referrer_bonus_amount" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "referee_bonus_amount" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "outstation_ride_details" ALTER COLUMN "estimated_distance_km" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "base_fare" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "toll_estimate" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "parking_estimate" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "night_charge" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "driver_allowance" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "promo_codes" ALTER COLUMN "discount_value" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "max_discount_amount" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "referrals" ALTER COLUMN "bonus_amount" SET DATA TYPE DECIMAL(65,30);

-- AlterTable
ALTER TABLE "rental_ride_details" ALTER COLUMN "package_fare" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "extra_km_charge" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "extra_minute_charge" SET DATA TYPE DECIMAL(65,30);

-- DropTable
DROP TABLE "admin_currencies";

-- DropTable
DROP TABLE "admin_document_verification_logs";

-- DropTable
DROP TABLE "admin_entity_documents";

-- DropTable
DROP TABLE "admin_language_labels";

-- DropTable
DROP TABLE "admin_languages";

-- CreateTable
CREATE TABLE "driver_bank_detail_table" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "account_holder_name" TEXT NOT NULL,
    "bank_name" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "routing_number" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_bank_detail_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_setting_table" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "end_of_day_destination" TEXT,
    "back_to_back_trips" BOOLEAN NOT NULL DEFAULT false,
    "notification_sounds" BOOLEAN NOT NULL DEFAULT true,
    "language" "AppLanguage" NOT NULL DEFAULT 'ENGLISH',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_setting_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_referral_table" (
    "id" TEXT NOT NULL,
    "invitor_id" TEXT NOT NULL,
    "invitee_id" TEXT NOT NULL,
    "referral_type" "ReferralProgramType" NOT NULL DEFAULT 'DRIVER',
    "reward_status" "ReferralRewardStatus" NOT NULL DEFAULT 'PENDING',
    "referrer_bonus_amount" DECIMAL(65,30),
    "referee_bonus_amount" DECIMAL(65,30),
    "min_rides_for_activation" INTEGER,
    "max_referrals_per_user" INTEGER,
    "completed_rides_count" INTEGER NOT NULL DEFAULT 0,
    "is_reward_given" BOOLEAN NOT NULL DEFAULT false,
    "rewarded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_referral_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "country_directory" (
    "cid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "currency_symbol" TEXT NOT NULL,
    "country_code_number" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "country_directory_pkey" PRIMARY KEY ("cid")
);

-- CreateTable
CREATE TABLE "market_country" (
    "id" TEXT NOT NULL,
    "country_directory_id" TEXT NOT NULL,
    "language_key" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_country_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "language_directory" (
    "lid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "native_name" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "language_directory_pkey" PRIMARY KEY ("lid")
);

-- CreateIndex
CREATE UNIQUE INDEX "driver_bank_detail_table_driver_id_key" ON "driver_bank_detail_table"("driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_setting_table_driver_id_key" ON "driver_setting_table"("driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_referral_table_invitee_id_key" ON "driver_referral_table"("invitee_id");

-- CreateIndex
CREATE INDEX "driver_referral_table_invitor_id_idx" ON "driver_referral_table"("invitor_id");

-- CreateIndex
CREATE INDEX "driver_referral_table_invitee_id_idx" ON "driver_referral_table"("invitee_id");

-- CreateIndex
CREATE INDEX "driver_referral_table_referral_type_idx" ON "driver_referral_table"("referral_type");

-- CreateIndex
CREATE INDEX "driver_referral_table_reward_status_idx" ON "driver_referral_table"("reward_status");

-- CreateIndex
CREATE UNIQUE INDEX "country_directory_name_key" ON "country_directory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "country_directory_code_key" ON "country_directory"("code");

-- CreateIndex
CREATE INDEX "country_directory_name_idx" ON "country_directory"("name");

-- CreateIndex
CREATE INDEX "country_directory_code_idx" ON "country_directory"("code");

-- CreateIndex
CREATE INDEX "country_directory_language_idx" ON "country_directory"("language");

-- CreateIndex
CREATE INDEX "country_directory_is_active_idx" ON "country_directory"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "market_country_country_directory_id_key" ON "market_country"("country_directory_id");

-- CreateIndex
CREATE INDEX "market_country_country_directory_id_idx" ON "market_country"("country_directory_id");

-- CreateIndex
CREATE INDEX "market_country_is_active_idx" ON "market_country"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "language_directory_name_key" ON "language_directory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "language_directory_key_key" ON "language_directory"("key");

-- CreateIndex
CREATE UNIQUE INDEX "language_directory_code_key" ON "language_directory"("code");

-- CreateIndex
CREATE INDEX "language_directory_name_idx" ON "language_directory"("name");

-- CreateIndex
CREATE INDEX "language_directory_key_idx" ON "language_directory"("key");

-- CreateIndex
CREATE INDEX "language_directory_code_idx" ON "language_directory"("code");

-- CreateIndex
CREATE INDEX "language_directory_is_default_idx" ON "language_directory"("is_default");

-- CreateIndex
CREATE INDEX "language_directory_is_active_idx" ON "language_directory"("is_active");

-- CreateIndex
CREATE INDEX "admin_document_configs_target_type_idx" ON "admin_document_configs"("target_type");

-- AddForeignKey
ALTER TABLE "driver_bank_detail_table" ADD CONSTRAINT "driver_bank_detail_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_setting_table" ADD CONSTRAINT "driver_setting_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_referral_table" ADD CONSTRAINT "driver_referral_table_invitor_id_fkey" FOREIGN KEY ("invitor_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_referral_table" ADD CONSTRAINT "driver_referral_table_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_country" ADD CONSTRAINT "market_country_country_directory_id_fkey" FOREIGN KEY ("country_directory_id") REFERENCES "country_directory"("cid") ON DELETE RESTRICT ON UPDATE CASCADE;
