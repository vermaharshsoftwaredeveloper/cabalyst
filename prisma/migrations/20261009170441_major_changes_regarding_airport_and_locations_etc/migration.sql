-- CreateEnum
CREATE TYPE "TokenType" AS ENUM ('GOOGLE_API', 'SMS');

-- AlterEnum
ALTER TYPE "RideStatus" ADD VALUE 'PAYMENT_REQUIRED';

-- AlterTable
ALTER TABLE "admin_settings" ADD COLUMN     "firebase_api_key" TEXT,
ADD COLUMN     "firebase_app_id" TEXT,
ADD COLUMN     "firebase_auth_domain" TEXT,
ADD COLUMN     "firebase_auth_provider_cert_url" TEXT,
ADD COLUMN     "firebase_auth_uri" TEXT,
ADD COLUMN     "firebase_client_cert_url" TEXT,
ADD COLUMN     "firebase_client_email" TEXT,
ADD COLUMN     "firebase_client_id" TEXT,
ADD COLUMN     "firebase_measurement_id" TEXT,
ADD COLUMN     "firebase_messaging_sender_id" TEXT,
ADD COLUMN     "firebase_private_key" TEXT,
ADD COLUMN     "firebase_private_key_id" TEXT,
ADD COLUMN     "firebase_project_id" TEXT,
ADD COLUMN     "firebase_storage_bucket" TEXT,
ADD COLUMN     "firebase_token_uri" TEXT,
ADD COLUMN     "firebase_universe_domain" TEXT,
ADD COLUMN     "google_auth_client_id" TEXT,
ADD COLUMN     "google_auth_client_secret" TEXT,
ADD COLUMN     "google_maps_api_key" TEXT,
ADD COLUMN     "google_maps_cost_per_api" DECIMAL(65,30),
ADD COLUMN     "msg91_auth_key" TEXT,
ADD COLUMN     "msg91_cost_per_api" DECIMAL(65,30),
ADD COLUMN     "msg91_sender_id" TEXT,
ADD COLUMN     "razorpay_key_id" TEXT,
ADD COLUMN     "razorpay_key_secret" TEXT;

-- AlterTable
ALTER TABLE "vehicle_category_master" ADD COLUMN     "vehicles_included" TEXT;

-- AlterTable
ALTER TABLE "vehicle_category_suggestion" ADD COLUMN     "vehicles_included" TEXT;

-- CreateTable
CREATE TABLE "token_consumption_logs" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "token_type" "TokenType" NOT NULL,
    "tokens_deducted" INTEGER NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "token_consumption_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cached_locations" (
    "id" TEXT NOT NULL,
    "placeId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'GOOGLE',
    "mainText" VARCHAR(255) NOT NULL,
    "secondaryText" TEXT,
    "formattedAddress" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "country" VARCHAR(100),
    "postalCode" VARCHAR(20),
    "types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hitCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cached_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "token_consumption_logs_merchant_id_idx" ON "token_consumption_logs"("merchant_id");

-- CreateIndex
CREATE INDEX "token_consumption_logs_token_type_idx" ON "token_consumption_logs"("token_type");

-- CreateIndex
CREATE UNIQUE INDEX "cached_locations_placeId_key" ON "cached_locations"("placeId");

-- CreateIndex
CREATE INDEX "cached_locations_mainText_idx" ON "cached_locations"("mainText");

-- CreateIndex
CREATE INDEX "cached_locations_city_idx" ON "cached_locations"("city");

-- CreateIndex
CREATE INDEX "cached_locations_provider_idx" ON "cached_locations"("provider");

-- AddForeignKey
ALTER TABLE "token_consumption_logs" ADD CONSTRAINT "token_consumption_logs_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;
