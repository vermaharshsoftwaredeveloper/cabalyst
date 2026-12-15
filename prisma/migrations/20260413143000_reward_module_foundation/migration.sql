-- Reward module foundation
-- Preserves existing referral config and referral snapshot values while
-- shifting them from decimal amount columns to integer coin columns.

CREATE TYPE "RewardSourceType" AS ENUM ('REFERRAL', 'MILESTONE', 'REDEMPTION', 'MANUAL', 'ADJUSTMENT');
CREATE TYPE "RewardMetricType" AS ENUM ('COMPLETED_RIDES');
CREATE TYPE "RewardRedemptionStatus" AS ENUM ('RESERVED', 'APPLIED', 'RELEASED', 'CANCELLED');
CREATE TYPE "RewardOwnerType" AS ENUM ('USER', 'DRIVER');

ALTER TABLE "admin_referral_configs"
    RENAME COLUMN "referrer_bonus_amount" TO "referrer_bonus_coins";

ALTER TABLE "admin_referral_configs"
    RENAME COLUMN "referee_bonus_amount" TO "referee_bonus_coins";

ALTER TABLE "admin_referral_configs"
    ALTER COLUMN "referrer_bonus_coins" TYPE INTEGER USING ROUND(COALESCE("referrer_bonus_coins", 0))::INTEGER,
    ALTER COLUMN "referrer_bonus_coins" SET DEFAULT 0,
    ALTER COLUMN "referrer_bonus_coins" SET NOT NULL,
    ALTER COLUMN "referee_bonus_coins" TYPE INTEGER USING ROUND(COALESCE("referee_bonus_coins", 0))::INTEGER,
    ALTER COLUMN "referee_bonus_coins" SET DEFAULT 0,
    ALTER COLUMN "referee_bonus_coins" SET NOT NULL;

ALTER TABLE "referrals"
    RENAME COLUMN "referrer_bonus_amount" TO "referrer_bonus_coins";

ALTER TABLE "referrals"
    RENAME COLUMN "referee_bonus_amount" TO "referee_bonus_coins";

ALTER TABLE "referrals"
    ALTER COLUMN "referrer_bonus_coins" TYPE INTEGER USING ROUND(COALESCE("referrer_bonus_coins", 0))::INTEGER,
    ALTER COLUMN "referrer_bonus_coins" SET DEFAULT 0,
    ALTER COLUMN "referrer_bonus_coins" SET NOT NULL,
    ALTER COLUMN "referee_bonus_coins" TYPE INTEGER USING ROUND(COALESCE("referee_bonus_coins", 0))::INTEGER,
    ALTER COLUMN "referee_bonus_coins" SET DEFAULT 0,
    ALTER COLUMN "referee_bonus_coins" SET NOT NULL;

ALTER TABLE "booking_table"
    ADD COLUMN "applied_reward_coins" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "reward_discount_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.0;

ALTER TABLE "reward_transaction_table"
    ADD COLUMN "source_type" "RewardSourceType" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN "reference_id" TEXT,
    ADD COLUMN "booking_id" TEXT,
    ADD COLUMN "balance_after_tx" INTEGER,
    ADD COLUMN "redemption_status" "RewardRedemptionStatus";

CREATE TABLE "reward_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "coins_per_rupee" INTEGER NOT NULL DEFAULT 100,
    "max_coins_per_apply" INTEGER NOT NULL DEFAULT 0,
    "max_coins_per_day" INTEGER,
    "max_discount_percent_per_apply" DECIMAL(5, 2),
    "is_redemption_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reward_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_milestone_rules" (
    "id" TEXT NOT NULL,
    "owner_type" "RewardOwnerType" NOT NULL,
    "metric_type" "RewardMetricType" NOT NULL,
    "threshold" INTEGER NOT NULL,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_milestone_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "milestone_achievements" (
    "id" TEXT NOT NULL,
    "milestone_rule_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "progress_snapshot" INTEGER NOT NULL DEFAULT 0,
    "awarded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milestone_achievements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "reward_transaction_table_source_type_reference_id_idx" ON "reward_transaction_table"("source_type", "reference_id");
CREATE INDEX "reward_transaction_table_booking_id_idx" ON "reward_transaction_table"("booking_id");
CREATE INDEX "admin_milestone_rules_owner_type_metric_type_is_active_idx" ON "admin_milestone_rules"("owner_type", "metric_type", "is_active");
CREATE UNIQUE INDEX "milestone_achievements_milestone_rule_id_user_id_key" ON "milestone_achievements"("milestone_rule_id", "user_id");
CREATE INDEX "milestone_achievements_user_id_idx" ON "milestone_achievements"("user_id");

INSERT INTO "reward_settings" (
    "id",
    "coins_per_rupee",
    "max_coins_per_apply",
    "is_redemption_enabled",
    "created_at",
    "updated_at"
)
VALUES (
    1,
    100,
    0,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "reward_transaction_table"
    ADD CONSTRAINT "reward_transaction_table_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "milestone_achievements"
    ADD CONSTRAINT "milestone_achievements_milestone_rule_id_fkey"
    FOREIGN KEY ("milestone_rule_id") REFERENCES "admin_milestone_rules"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "milestone_achievements"
    ADD CONSTRAINT "milestone_achievements_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user_table"("uid")
    ON DELETE CASCADE ON UPDATE CASCADE;
