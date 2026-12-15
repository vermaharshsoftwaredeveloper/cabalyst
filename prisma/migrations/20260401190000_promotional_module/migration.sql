-- CreateEnum
CREATE TYPE "BannerAppTarget" AS ENUM ('USER', 'DRIVER');

-- CreateEnum
CREATE TYPE "ReferralProgramType" AS ENUM ('RIDER', 'DRIVER');

-- CreateEnum
CREATE TYPE "ReferralRewardStatus" AS ENUM ('PENDING', 'CREDITED');

-- CreateTable
CREATE TABLE "admin_referral_configs" (
    "id" TEXT NOT NULL,
    "referral_type" "ReferralProgramType" NOT NULL,
    "referrer_bonus_amount" DECIMAL NOT NULL,
    "referee_bonus_amount" DECIMAL NOT NULL,
    "min_rides_for_activation" INTEGER NOT NULL DEFAULT 1,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_referral_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_referral_configs_referral_type_key" ON "admin_referral_configs"("referral_type");

-- CreateIndex
CREATE INDEX "admin_referral_configs_is_enabled_idx" ON "admin_referral_configs"("is_enabled");

-- AlterTable
ALTER TABLE "referrals"
ADD COLUMN "referral_type" "ReferralProgramType" NOT NULL DEFAULT 'RIDER',
ADD COLUMN "reward_status" "ReferralRewardStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "bonus_amount" DECIMAL,
ADD COLUMN "rewarded_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "admin_banners"
ADD COLUMN "app_target" "BannerAppTarget" NOT NULL DEFAULT 'USER';

-- CreateIndex
CREATE INDEX "admin_banners_app_target_idx" ON "admin_banners"("app_target");

-- Seed referral configs
INSERT INTO "admin_referral_configs" (
    "id",
    "referral_type",
    "referrer_bonus_amount",
    "referee_bonus_amount",
    "min_rides_for_activation",
    "is_enabled",
    "created_at",
    "updated_at"
)
VALUES
    ('9f9b6f2d-9ce8-4677-b54a-2a92c8d6b001', 'RIDER', 10, 5, 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('9f9b6f2d-9ce8-4677-b54a-2a92c8d6b002', 'DRIVER', 25, 15, 5, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
