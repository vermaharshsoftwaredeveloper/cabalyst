-- CreateEnum
CREATE TYPE "PromoDiscountType" AS ENUM ('PERCENTAGE', 'FIXED');

-- CreateEnum
CREATE TYPE "PromoLocationScope" AS ENUM ('GLOBAL', 'STATE', 'CITY');

-- AlterTable
ALTER TABLE "promo_codes"
ADD COLUMN "service_type_id" TEXT,
ADD COLUMN "discount_type" "PromoDiscountType" NOT NULL DEFAULT 'FIXED',
ADD COLUMN "discount_value" DECIMAL NOT NULL DEFAULT 0.0,
ADD COLUMN "max_discount_amount" DECIMAL,
ADD COLUMN "usage_limit" INTEGER,
ADD COLUMN "location_scope" "PromoLocationScope" NOT NULL DEFAULT 'GLOBAL',
ADD COLUMN "state_id" TEXT,
ADD COLUMN "city_id" TEXT;

-- Backfill service type from legacy booking type when possible
UPDATE "promo_codes" p
SET "service_type_id" = stm."id"
FROM "service_type_master" stm
WHERE
  (
    (p."bookingType" = 'NORMAL' AND stm."code" = 'LOCAL') OR
    (p."bookingType" = 'OUTSTATION' AND stm."code" = 'OUTSTATION') OR
    (p."bookingType" = 'PARCEL' AND stm."code" = 'PARCEL') OR
    (p."bookingType" = 'AIRPORT' AND stm."code" = 'AIRPORT')
  );

-- Drop legacy promo-only fields no longer used by admin promo screen
ALTER TABLE "promo_codes"
DROP COLUMN IF EXISTS "bookingType",
DROP COLUMN IF EXISTS "is_auto_apply",
DROP COLUMN IF EXISTS "is_referral_code",
DROP COLUMN IF EXISTS "title",
DROP COLUMN IF EXISTS "description",
DROP COLUMN IF EXISTS "valid_from",
DROP COLUMN IF EXISTS "passenger_id";

-- CreateIndex
CREATE INDEX "promo_codes_location_scope_idx" ON "promo_codes"("location_scope");

-- CreateIndex
CREATE INDEX "promo_codes_state_id_idx" ON "promo_codes"("state_id");

-- CreateIndex
CREATE INDEX "promo_codes_city_id_idx" ON "promo_codes"("city_id");

-- CreateIndex
CREATE INDEX "promo_codes_service_type_id_idx" ON "promo_codes"("service_type_id");

-- AddForeignKey
ALTER TABLE "promo_codes"
ADD CONSTRAINT "promo_codes_state_id_fkey"
FOREIGN KEY ("state_id") REFERENCES "state_table"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_codes"
ADD CONSTRAINT "promo_codes_city_id_fkey"
FOREIGN KEY ("city_id") REFERENCES "city_table"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_codes"
ADD CONSTRAINT "promo_codes_service_type_id_fkey"
FOREIGN KEY ("service_type_id") REFERENCES "service_type_master"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
