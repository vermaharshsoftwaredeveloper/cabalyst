/*
  Warnings:

  - You are about to drop the column `fitnessExpiry` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `fitnessNumber` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceExpiry` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `insuranceNumber` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `permitExpiry` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `permitNumber` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `pollutionExpiry` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `pollutionNumber` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `rcNumber` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `registrationDate` on the `driver_vehicle` table. All the data in the column will be lost.
  - You are about to drop the column `bonus_amount` on the `referrals` table. All the data in the column will be lost.
  - You are about to drop the column `is_reward_given` on the `referrals` table. All the data in the column will be lost.
  - You are about to drop the `driver_vehicle_document` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "driver_vehicle_document" DROP CONSTRAINT "driver_vehicle_document_driverVehicleId_fkey";

-- AlterTable
ALTER TABLE "driver_vehicle" DROP COLUMN "fitnessExpiry",
DROP COLUMN "fitnessNumber",
DROP COLUMN "insuranceExpiry",
DROP COLUMN "insuranceNumber",
DROP COLUMN "permitExpiry",
DROP COLUMN "permitNumber",
DROP COLUMN "pollutionExpiry",
DROP COLUMN "pollutionNumber",
DROP COLUMN "rcNumber",
DROP COLUMN "registrationDate";

-- AlterTable
ALTER TABLE "referrals" DROP COLUMN "bonus_amount",
DROP COLUMN "is_reward_given",
ALTER COLUMN "updated_at" DROP DEFAULT;

-- DropTable
DROP TABLE "driver_vehicle_document";

-- RenameForeignKey
ALTER TABLE "driver_vehicle_document_review_logs" RENAME CONSTRAINT "driver_vehicle_document_review_logs_driver_vehicle_document_id_" TO "driver_vehicle_document_review_logs_driver_vehicle_documen_fkey";

-- RenameIndex
ALTER INDEX "driver_vehicle_document_review_logs_driver_vehicle_document_id_" RENAME TO "driver_vehicle_document_review_logs_driver_vehicle_document_idx";

-- RenameIndex
ALTER INDEX "driver_vehicle_documents_driver_vehicle_id_document_config_id_k" RENAME TO "driver_vehicle_documents_driver_vehicle_id_document_config__key";
