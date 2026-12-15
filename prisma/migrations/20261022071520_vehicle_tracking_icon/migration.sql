/*
  Warnings:

  - A unique constraint covering the columns `[tracking_token]` on the table `booking_table` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "admin_settings" ADD COLUMN     "tracking_auto_icon" TEXT,
ADD COLUMN     "tracking_bike_icon" TEXT,
ADD COLUMN     "tracking_car_icon" TEXT;

-- AlterTable
ALTER TABLE "booking_table" ADD COLUMN     "tracking_token" TEXT,
ADD COLUMN     "tracking_token_expires_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "merchant_settings" ADD COLUMN     "tracking_domain" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "booking_table_tracking_token_key" ON "booking_table"("tracking_token");

-- CreateIndex
CREATE INDEX "booking_table_tracking_token_idx" ON "booking_table"("tracking_token");
