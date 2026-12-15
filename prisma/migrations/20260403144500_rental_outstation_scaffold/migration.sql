-- CreateEnum
CREATE TYPE "RentalRideStage" AS ENUM ('BOOKED', 'SCHEDULED', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED_PICKUP', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "OutstationTripMode" AS ENUM ('ONE_WAY', 'ROUND_TRIP');

-- CreateEnum
CREATE TYPE "OutstationRideStage" AS ENUM ('BOOKED', 'SCHEDULED', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED_PICKUP', 'IN_PROGRESS', 'PAUSED', 'RETURN_IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED');

-- AlterEnum
ALTER TYPE "BookingType" ADD VALUE IF NOT EXISTS 'RENTAL';

-- CreateTable
CREATE TABLE "rental_ride_details" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "package_hours" INTEGER NOT NULL,
    "package_kms" INTEGER NOT NULL,
    "scheduled_date" TIMESTAMP(3),
    "is_scheduled_ride" BOOLEAN NOT NULL DEFAULT false,
    "package_fare" DECIMAL NOT NULL DEFAULT 0.0,
    "extra_km_charge" DECIMAL NOT NULL DEFAULT 0.0,
    "extra_minute_charge" DECIMAL NOT NULL DEFAULT 0.0,
    "package_description" TEXT,
    "route_summary" TEXT,
    "current_stage" "RentalRideStage" NOT NULL DEFAULT 'BOOKED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rental_ride_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_ride_status_logs" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "status" "RentalRideStage" NOT NULL,
    "note" TEXT,
    "updated_by_type" TEXT NOT NULL,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rental_ride_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outstation_ride_details" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "trip_mode" "OutstationTripMode" NOT NULL,
    "origin_city_name" TEXT,
    "destination_city_name" TEXT,
    "departure_date" TIMESTAMP(3) NOT NULL,
    "return_date" TIMESTAMP(3),
    "days_count" INTEGER NOT NULL DEFAULT 1,
    "estimated_distance_km" DECIMAL NOT NULL DEFAULT 0.0,
    "base_fare" DECIMAL NOT NULL DEFAULT 0.0,
    "toll_estimate" DECIMAL NOT NULL DEFAULT 0.0,
    "parking_estimate" DECIMAL NOT NULL DEFAULT 0.0,
    "night_charge" DECIMAL NOT NULL DEFAULT 0.0,
    "driver_allowance" DECIMAL NOT NULL DEFAULT 0.0,
    "route_summary" TEXT,
    "service_notes" TEXT,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "paused_at" TIMESTAMP(3),
    "paused_reason" TEXT,
    "paused_from_stage" "OutstationRideStage",
    "current_stage" "OutstationRideStage" NOT NULL DEFAULT 'BOOKED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outstation_ride_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outstation_ride_status_logs" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "status" "OutstationRideStage" NOT NULL,
    "note" TEXT,
    "updated_by_type" TEXT NOT NULL,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outstation_ride_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rental_ride_details_booking_id_key" ON "rental_ride_details"("booking_id");

-- CreateIndex
CREATE INDEX "rental_ride_details_booking_id_idx" ON "rental_ride_details"("booking_id");

-- CreateIndex
CREATE INDEX "rental_ride_details_scheduled_date_idx" ON "rental_ride_details"("scheduled_date");

-- CreateIndex
CREATE INDEX "rental_ride_details_current_stage_idx" ON "rental_ride_details"("current_stage");

-- CreateIndex
CREATE INDEX "rental_ride_status_logs_booking_id_idx" ON "rental_ride_status_logs"("booking_id");

-- CreateIndex
CREATE INDEX "rental_ride_status_logs_status_idx" ON "rental_ride_status_logs"("status");

-- CreateIndex
CREATE INDEX "rental_ride_status_logs_created_at_idx" ON "rental_ride_status_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "outstation_ride_details_booking_id_key" ON "outstation_ride_details"("booking_id");

-- CreateIndex
CREATE INDEX "outstation_ride_details_booking_id_idx" ON "outstation_ride_details"("booking_id");

-- CreateIndex
CREATE INDEX "outstation_ride_details_trip_mode_idx" ON "outstation_ride_details"("trip_mode");

-- CreateIndex
CREATE INDEX "outstation_ride_details_departure_date_idx" ON "outstation_ride_details"("departure_date");

-- CreateIndex
CREATE INDEX "outstation_ride_details_return_date_idx" ON "outstation_ride_details"("return_date");

-- CreateIndex
CREATE INDEX "outstation_ride_details_current_stage_idx" ON "outstation_ride_details"("current_stage");

-- CreateIndex
CREATE INDEX "outstation_ride_status_logs_booking_id_idx" ON "outstation_ride_status_logs"("booking_id");

-- CreateIndex
CREATE INDEX "outstation_ride_status_logs_status_idx" ON "outstation_ride_status_logs"("status");

-- CreateIndex
CREATE INDEX "outstation_ride_status_logs_created_at_idx" ON "outstation_ride_status_logs"("created_at");

-- AddForeignKey
ALTER TABLE "rental_ride_details" ADD CONSTRAINT "rental_ride_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_ride_status_logs" ADD CONSTRAINT "rental_ride_status_logs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outstation_ride_details" ADD CONSTRAINT "outstation_ride_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outstation_ride_status_logs" ADD CONSTRAINT "outstation_ride_status_logs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;
