/*
  Warnings:

  - A unique constraint covering the columns `[phone_no,merchant_id,user_role]` on the table `user_table` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[email,merchant_id,user_role]` on the table `user_table` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "StopStatus" AS ENUM ('PENDING', 'ARRIVED', 'COMPLETED', 'SKIPPED');

-- DropIndex
DROP INDEX "driver_profile_table_fcm_token_key";

-- DropIndex
DROP INDEX "passenger_profile_table_fcm_token_key";

-- DropIndex
DROP INDEX "user_table_email_key";

-- DropIndex
DROP INDEX "user_table_phone_no_key";

-- AlterTable
ALTER TABLE "passenger_profile_table" ALTER COLUMN "date_of_birth" DROP NOT NULL,
ALTER COLUMN "gender" DROP NOT NULL;

-- CreateTable
CREATE TABLE "booking_stops" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "stop_order" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" DECIMAL(10,8) NOT NULL,
    "longitude" DECIMAL(11,8) NOT NULL,
    "status" "StopStatus" NOT NULL DEFAULT 'PENDING',
    "arrived_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_stops_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_stops_booking_id_idx" ON "booking_stops"("booking_id");

-- CreateIndex
CREATE INDEX "booking_stops_status_idx" ON "booking_stops"("status");

-- CreateIndex
CREATE UNIQUE INDEX "booking_stops_booking_id_stop_order_key" ON "booking_stops"("booking_id", "stop_order");

-- CreateIndex
CREATE INDEX "driver_profile_table_fcm_token_idx" ON "driver_profile_table"("fcm_token");

-- CreateIndex
CREATE INDEX "passenger_profile_table_fcm_token_idx" ON "passenger_profile_table"("fcm_token");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_phone_no_merchant_id_user_role_key" ON "user_table"("phone_no", "merchant_id", "user_role");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_email_merchant_id_user_role_key" ON "user_table"("email", "merchant_id", "user_role");

-- AddForeignKey
ALTER TABLE "booking_stops" ADD CONSTRAINT "booking_stops_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;
