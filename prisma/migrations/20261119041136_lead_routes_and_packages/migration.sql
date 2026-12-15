-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'CONTACTED', 'IN_PROGRESS', 'QUALIFIED', 'CONVERTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TourPackageStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "PackageEnquiryStatus" AS ENUM ('NEW', 'CONTACTED', 'CONVERTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RouteStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- AlterTable
ALTER TABLE "booking_table" ADD COLUMN     "route_id" TEXT;

-- AlterTable
ALTER TABLE "outstation_ride_details" ADD COLUMN     "route_id" TEXT;

-- CreateTable
CREATE TABLE "lead_master_fields" (
    "id" TEXT NOT NULL,
    "field_key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "default_show_in_form" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_master_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_lead_fields" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "field_key" TEXT NOT NULL,
    "show_in_form" BOOLEAN NOT NULL DEFAULT true,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_lead_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_lead_settings" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "verify_via_otp" BOOLEAN NOT NULL DEFAULT false,
    "notify_email" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_lead_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" TEXT NOT NULL,
    "enquiry_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "customer_name" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "email" TEXT,
    "city" TEXT,
    "company" TEXT,
    "subject" TEXT,
    "message" TEXT,
    "service_type" TEXT,
    "additional_data" JSONB,
    "is_otp_verified" BOOLEAN NOT NULL DEFAULT false,
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "source" TEXT NOT NULL DEFAULT 'WEBSITE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_packages" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "image_url" TEXT,
    "duration" TEXT NOT NULL,
    "starting_price" DECIMAL(10,2) NOT NULL,
    "state_id" TEXT,
    "places_covered" TEXT,
    "description" TEXT NOT NULL,
    "status" "TourPackageStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tour_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_package_enquiries" (
    "id" TEXT NOT NULL,
    "enquiry_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "package_id" TEXT NOT NULL,
    "customer_name" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "email" TEXT,
    "travel_date" TIMESTAMP(3),
    "number_of_travellers" INTEGER NOT NULL DEFAULT 1,
    "pickup_location" TEXT,
    "message" TEXT,
    "status" "PackageEnquiryStatus" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tour_package_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intercity_routes" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "origin_city_id" TEXT NOT NULL,
    "destination_city_id" TEXT NOT NULL,
    "status" "RouteStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "intercity_routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_vehicle_category_fares" (
    "id" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "vehicle_category_id" TEXT NOT NULL,
    "category_name" TEXT NOT NULL,
    "one_way_price" DECIMAL(10,2) NOT NULL,
    "round_trip_price" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_vehicle_category_fares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lead_master_fields_field_key_key" ON "lead_master_fields"("field_key");

-- CreateIndex
CREATE INDEX "merchant_lead_fields_merchant_id_idx" ON "merchant_lead_fields"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_lead_fields_merchant_id_field_key_key" ON "merchant_lead_fields"("merchant_id", "field_key");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_lead_settings_merchant_id_key" ON "merchant_lead_settings"("merchant_id");

-- CreateIndex
CREATE INDEX "leads_merchant_id_created_at_idx" ON "leads"("merchant_id", "created_at");

-- CreateIndex
CREATE INDEX "leads_merchant_id_status_idx" ON "leads"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "leads_enquiry_id_idx" ON "leads"("enquiry_id");

-- CreateIndex
CREATE INDEX "tour_packages_merchant_id_status_idx" ON "tour_packages"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "tour_packages_merchant_id_created_at_idx" ON "tour_packages"("merchant_id", "created_at");

-- CreateIndex
CREATE INDEX "tour_packages_state_id_idx" ON "tour_packages"("state_id");

-- CreateIndex
CREATE INDEX "tour_package_enquiries_merchant_id_created_at_idx" ON "tour_package_enquiries"("merchant_id", "created_at");

-- CreateIndex
CREATE INDEX "tour_package_enquiries_merchant_id_status_idx" ON "tour_package_enquiries"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "tour_package_enquiries_package_id_idx" ON "tour_package_enquiries"("package_id");

-- CreateIndex
CREATE INDEX "tour_package_enquiries_enquiry_id_idx" ON "tour_package_enquiries"("enquiry_id");

-- CreateIndex
CREATE INDEX "intercity_routes_merchant_id_status_idx" ON "intercity_routes"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "intercity_routes_origin_city_id_idx" ON "intercity_routes"("origin_city_id");

-- CreateIndex
CREATE INDEX "intercity_routes_destination_city_id_idx" ON "intercity_routes"("destination_city_id");

-- CreateIndex
CREATE UNIQUE INDEX "intercity_routes_merchant_id_origin_city_id_destination_cit_key" ON "intercity_routes"("merchant_id", "origin_city_id", "destination_city_id");

-- CreateIndex
CREATE INDEX "route_vehicle_category_fares_route_id_idx" ON "route_vehicle_category_fares"("route_id");

-- CreateIndex
CREATE UNIQUE INDEX "route_vehicle_category_fares_route_id_vehicle_category_id_key" ON "route_vehicle_category_fares"("route_id", "vehicle_category_id");

-- CreateIndex
CREATE INDEX "booking_table_route_id_idx" ON "booking_table"("route_id");

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "intercity_routes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_lead_fields" ADD CONSTRAINT "merchant_lead_fields_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_lead_fields" ADD CONSTRAINT "merchant_lead_fields_field_key_fkey" FOREIGN KEY ("field_key") REFERENCES "lead_master_fields"("field_key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_lead_settings" ADD CONSTRAINT "merchant_lead_settings_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_packages" ADD CONSTRAINT "tour_packages_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_packages" ADD CONSTRAINT "tour_packages_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_package_enquiries" ADD CONSTRAINT "tour_package_enquiries_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_package_enquiries" ADD CONSTRAINT "tour_package_enquiries_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tour_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intercity_routes" ADD CONSTRAINT "intercity_routes_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intercity_routes" ADD CONSTRAINT "intercity_routes_origin_city_id_fkey" FOREIGN KEY ("origin_city_id") REFERENCES "city_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intercity_routes" ADD CONSTRAINT "intercity_routes_destination_city_id_fkey" FOREIGN KEY ("destination_city_id") REFERENCES "city_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_vehicle_category_fares" ADD CONSTRAINT "route_vehicle_category_fares_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "intercity_routes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
