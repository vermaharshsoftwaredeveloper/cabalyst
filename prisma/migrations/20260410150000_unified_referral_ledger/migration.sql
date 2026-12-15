-- Extend referral reward status for future admin/manual lifecycle control.
ALTER TYPE "ReferralRewardStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE "ReferralRewardStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

-- Wallet transaction audit reference type.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WalletReferenceType') THEN
        CREATE TYPE "WalletReferenceType" AS ENUM ('BOOKING', 'REFERRAL', 'MANUAL', 'PROMO');
    END IF;
END $$;

-- Move referrals from passenger-profile-only relations to user-level relations.
ALTER TABLE "referrals" DROP CONSTRAINT IF EXISTS "referrals_invitor_id_fkey";
ALTER TABLE "referrals" DROP CONSTRAINT IF EXISTS "referrals_invitee_id_fkey";

ALTER TABLE "referrals"
    ADD COLUMN IF NOT EXISTS "referral_code_used" TEXT,
    ADD COLUMN IF NOT EXISTS "referrer_bonus_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "referee_bonus_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "min_rides_for_activation" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS "max_referrals_per_user" INTEGER,
    ADD COLUMN IF NOT EXISTS "completed_rides_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "is_referrer_reward_given" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "is_referee_reward_given" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "referrals"
SET
    "referrer_bonus_amount" = COALESCE("bonus_amount", "referrer_bonus_amount", 0),
    "is_referrer_reward_given" = COALESCE("is_reward_given", "is_referrer_reward_given", false),
    "is_referee_reward_given" = COALESCE("is_reward_given", "is_referee_reward_given", false)
WHERE "referral_type" = 'RIDER';

-- Backfill user-level referral codes for passengers where safe.
UPDATE "user_table" AS u
SET "referral_code" = p."referral_code"
FROM "passenger_profile_table" AS p
WHERE
    u."uid" = p."uid"
    AND u."referral_code" IS NULL
    AND NOT EXISTS (
        SELECT 1
        FROM "user_table" AS existing
        WHERE existing."referral_code" = p."referral_code"
    );

-- Copy legacy driver referrals into the unified referrals table.
INSERT INTO "referrals" (
    "id",
    "invitor_id",
    "invitee_id",
    "referral_type",
    "reward_status",
    "referrer_bonus_amount",
    "referee_bonus_amount",
    "min_rides_for_activation",
    "max_referrals_per_user",
    "completed_rides_count",
    "is_referrer_reward_given",
    "is_referee_reward_given",
    "rewarded_at",
    "created_at",
    "updated_at"
)
SELECT
    d."id",
    d."invitor_id",
    d."invitee_id",
    'DRIVER',
    d."reward_status",
    COALESCE(d."referrer_bonus_amount", 0),
    COALESCE(d."referee_bonus_amount", 0),
    COALESCE(d."min_rides_for_activation", 1),
    d."max_referrals_per_user",
    COALESCE(d."completed_rides_count", 0),
    COALESCE(d."is_reward_given", false),
    COALESCE(d."is_reward_given", false),
    d."rewarded_at",
    d."created_at",
    d."updated_at"
FROM "driver_referral_table" AS d
WHERE
    EXISTS (SELECT 1 FROM "user_table" AS u WHERE u."uid" = d."invitor_id")
    AND EXISTS (SELECT 1 FROM "user_table" AS u WHERE u."uid" = d."invitee_id")
ON CONFLICT ("invitee_id") DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'referrals_invitor_id_fkey'
    ) THEN
        ALTER TABLE "referrals"
            ADD CONSTRAINT "referrals_invitor_id_fkey"
            FOREIGN KEY ("invitor_id") REFERENCES "user_table"("uid")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'referrals_invitee_id_fkey'
    ) THEN
        ALTER TABLE "referrals"
            ADD CONSTRAINT "referrals_invitee_id_fkey"
            FOREIGN KEY ("invitee_id") REFERENCES "user_table"("uid")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "referrals_invitor_id_idx" ON "referrals"("invitor_id");
CREATE INDEX IF NOT EXISTS "referrals_invitee_id_idx" ON "referrals"("invitee_id");
CREATE INDEX IF NOT EXISTS "referrals_referral_type_idx" ON "referrals"("referral_type");
CREATE INDEX IF NOT EXISTS "referrals_reward_status_idx" ON "referrals"("reward_status");
CREATE INDEX IF NOT EXISTS "referrals_referral_code_used_idx" ON "referrals"("referral_code_used");

ALTER TABLE "wallet_transactions"
    ADD COLUMN IF NOT EXISTS "reference_type" "WalletReferenceType",
    ADD COLUMN IF NOT EXISTS "reference_id" TEXT;

CREATE INDEX IF NOT EXISTS "wallet_transactions_reference_type_reference_id_idx"
    ON "wallet_transactions"("reference_type", "reference_id");
