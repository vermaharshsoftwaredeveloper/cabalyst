/*
  Warnings:

  - A unique constraint covering the columns `[driver_id,phone_no]` on the table `driver_emergency_contact_table` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[user_id,phone_no]` on the table `emergency_contact_table` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "AdminSettingGroup" ADD VALUE 'SERVICE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'SUPER_ADMIN';
ALTER TYPE "Role" ADD VALUE 'STAFF';

-- DropForeignKey
ALTER TABLE "pricing_rule" DROP CONSTRAINT "pricing_rule_city_id_fkey";

-- DropForeignKey
ALTER TABLE "pricing_rule" DROP CONSTRAINT "pricing_rule_state_id_fkey";

-- AlterTable
ALTER TABLE "emergency_contact_table" ADD COLUMN     "country_code" TEXT,
ADD COLUMN     "is_primary" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "relationship" TEXT;

-- CreateTable
CREATE TABLE "revoked_token_table" (
    "id" SERIAL NOT NULL,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revoked_token_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_platform_setting_accesses" (
    "id" TEXT NOT NULL,
    "admin_id" TEXT NOT NULL,
    "allowed_groups" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowed_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "can_read" BOOLEAN NOT NULL DEFAULT true,
    "can_update" BOOLEAN NOT NULL DEFAULT false,
    "can_delete" BOOLEAN NOT NULL DEFAULT false,
    "granted_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_platform_setting_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "revoked_token_table_token_key" ON "revoked_token_table"("token");

-- CreateIndex
CREATE UNIQUE INDEX "admin_platform_setting_accesses_admin_id_key" ON "admin_platform_setting_accesses"("admin_id");

-- CreateIndex
CREATE INDEX "admin_platform_setting_accesses_admin_id_idx" ON "admin_platform_setting_accesses"("admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_emergency_contact_table_driver_id_phone_no_key" ON "driver_emergency_contact_table"("driver_id", "phone_no");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_contact_table_user_id_phone_no_key" ON "emergency_contact_table"("user_id", "phone_no");

-- AddForeignKey
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_rule" ADD CONSTRAINT "pricing_rule_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "pricing_rule_unique_combo" RENAME TO "pricing_rule_country_id_state_id_city_id_service_type_id_ve_key";
