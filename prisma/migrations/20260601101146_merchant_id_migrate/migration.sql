/*
  Warnings:

  - The primary key for the `reward_settings` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - A unique constraint covering the columns `[merchant_id,code]` on the table `promo_codes` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[merchant_id,invitee_id]` on the table `referrals` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `merchant_id` to the `admin_banners` table without a default value. This is not possible if the table is not empty.
  - Added the required column `merchant_id` to the `admin_milestone_rules` table without a default value. This is not possible if the table is not empty.
  - Added the required column `merchant_id` to the `promo_codes` table without a default value. This is not possible if the table is not empty.
  - Added the required column `merchant_id` to the `referrals` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "promo_codes_code_key";

-- DropIndex
DROP INDEX "referrals_invitee_id_key";

-- AlterTable
ALTER TABLE "admin_banners" ADD COLUMN     "merchant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "admin_milestone_rules" ADD COLUMN     "merchant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "promo_codes" ADD COLUMN     "merchant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "referrals" ADD COLUMN     "merchant_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "reward_settings" DROP CONSTRAINT "reward_settings_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "reward_settings_pkey" PRIMARY KEY ("id");

-- CreateIndex
CREATE INDEX "admin_banners_merchant_id_idx" ON "admin_banners"("merchant_id");

-- CreateIndex
CREATE INDEX "admin_milestone_rules_merchant_id_idx" ON "admin_milestone_rules"("merchant_id");

-- CreateIndex
CREATE INDEX "promo_codes_merchant_id_idx" ON "promo_codes"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "promo_codes_merchant_id_code_key" ON "promo_codes"("merchant_id", "code");

-- CreateIndex
CREATE INDEX "referrals_merchant_id_idx" ON "referrals"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_merchant_id_invitee_id_key" ON "referrals"("merchant_id", "invitee_id");

-- AddForeignKey
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_milestone_rules" ADD CONSTRAINT "admin_milestone_rules_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_banners" ADD CONSTRAINT "admin_banners_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;
