-- CreateEnum
CREATE TYPE "RecordStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BLOCKED');

-- CreateEnum
CREATE TYPE "VehicleTypeEnum" AS ENUM ('TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER');

-- CreateEnum
CREATE TYPE "FuelTypeEnum" AS ENUM ('PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID');

-- CreateEnum
CREATE TYPE "RegistrationTypeEnum" AS ENUM ('PRIVATE', 'COMMERCIAL');

-- CreateEnum
CREATE TYPE "ServiceTypeCodeEnum" AS ENUM ('LOCAL', 'AIRPORT', 'RENTAL', 'OUTSTATION', 'PARCEL');

-- CreateEnum
CREATE TYPE "ChargeCalculationType" AS ENUM ('FIXED', 'PERCENTAGE', 'PER_UNIT');

-- CreateEnum
CREATE TYPE "ParcelChargeCode" AS ENUM ('FRAGILE_ITEM_SURCHARGE', 'INSURANCE_PER_100', 'WEIGHT_SURCHARGE', 'COD_CHARGE', 'CANCELLATION_FEE', 'FAILED_DELIVERY');

-- CreateEnum
CREATE TYPE "ApprovalStatusEnum" AS ENUM ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED', 'BLOCKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OperationalStatusEnum" AS ENUM ('ACTIVE', 'INACTIVE', 'NOT_ELIGIBLE', 'DOC_EXPIRED');

-- CreateEnum
CREATE TYPE "DocumentTypeEnum" AS ENUM ('RC', 'INSURANCE', 'PERMIT', 'FITNESS', 'POLLUTION');

-- CreateEnum
CREATE TYPE "VerificationStatusEnum" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ApprovalActionTypeEnum" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'SUSPENDED', 'REACTIVATED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "AdsStatusEnum" AS ENUM ('NOT_REQUESTED', 'PENDING', 'APPROVED', 'REJECTED', 'DISABLED');

-- AlterTable
ALTER TABLE "parcel_booking_details" ADD COLUMN     "pricing_snapshot" JSONB;

-- CreateTable
CREATE TABLE "booking_status_logs" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SYSTEM',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_category_master" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vehicleType" "VehicleTypeEnum" NOT NULL,
    "seatingCapacity" INTEGER,
    "luggageCapacity" INTEGER,
    "minAllowedYear" INTEGER,
    "fuelType" "FuelTypeEnum",
    "registrationType" "RegistrationTypeEnum",
    "isCommercialAllowed" BOOLEAN NOT NULL DEFAULT true,
    "isAdsAllowed" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vehicle_category_master_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_type_master" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" "ServiceTypeCodeEnum" NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_type_master_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_pricing" (
    "id" TEXT NOT NULL,
    "vehicleCategoryId" TEXT NOT NULL,
    "stateId" TEXT,
    "serviceTypeId" TEXT NOT NULL,
    "baseFare" DECIMAL(10,2) NOT NULL,
    "perKmCharge" DECIMAL(10,2) NOT NULL,
    "perMinCharge" DECIMAL(10,2) NOT NULL,
    "waitingChargePerMin" DECIMAL(10,2) DEFAULT 0,
    "cancellationCharge" DECIMAL(10,2) DEFAULT 0,
    "minimumFare" DECIMAL(10,2) DEFAULT 0,
    "platformFee" DECIMAL(10,2) DEFAULT 0,
    "surgeMultiplier" DECIMAL(10,2) DEFAULT 1,
    "nightCharge" DECIMAL(10,2) DEFAULT 0,
    "taxPercent" DECIMAL(10,2) DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3),
    "effectiveTo" TIMESTAMP(3),
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vehicle_pricing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcel_charge_config" (
    "id" TEXT NOT NULL,
    "service_type_id" TEXT NOT NULL,
    "state_id" TEXT,
    "charge_code" "ParcelChargeCode" NOT NULL,
    "calculation_type" "ChargeCalculationType" NOT NULL DEFAULT 'FIXED',
    "amount" DECIMAL(10,2) NOT NULL,
    "threshold_value" DECIMAL(10,2),
    "unit_value" DECIMAL(10,2),
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parcel_charge_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_vehicle" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "vehicleCategoryId" TEXT NOT NULL,
    "brandName" TEXT,
    "modelName" TEXT,
    "vehicleNumber" TEXT NOT NULL,
    "manufacturingYear" INTEGER NOT NULL,
    "color" TEXT,
    "rcNumber" TEXT,
    "insuranceNumber" TEXT,
    "permitNumber" TEXT,
    "fitnessNumber" TEXT,
    "pollutionNumber" TEXT,
    "registrationDate" DATE,
    "insuranceExpiry" DATE,
    "permitExpiry" DATE,
    "fitnessExpiry" DATE,
    "pollutionExpiry" DATE,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActiveForRide" BOOLEAN NOT NULL DEFAULT false,
    "isOnlineEligible" BOOLEAN NOT NULL DEFAULT false,
    "isAdsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "adsStatus" "AdsStatusEnum" NOT NULL DEFAULT 'NOT_REQUESTED',
    "approvalStatus" "ApprovalStatusEnum" NOT NULL DEFAULT 'PENDING',
    "operationalStatus" "OperationalStatusEnum" NOT NULL DEFAULT 'INACTIVE',
    "rejectionReason" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "suspendedBy" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_vehicle_document" (
    "id" TEXT NOT NULL,
    "driverVehicleId" TEXT NOT NULL,
    "documentType" "DocumentTypeEnum" NOT NULL,
    "documentNumber" TEXT,
    "documentUrl" TEXT NOT NULL,
    "expiryDate" DATE,
    "verificationStatus" "VerificationStatusEnum" NOT NULL DEFAULT 'PENDING',
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_vehicle_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_vehicle_approval_log" (
    "id" TEXT NOT NULL,
    "driverVehicleId" TEXT NOT NULL,
    "actionBy" TEXT NOT NULL,
    "actionType" "ApprovalActionTypeEnum" NOT NULL,
    "oldStatus" "ApprovalStatusEnum",
    "newStatus" "ApprovalStatusEnum",
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_vehicle_approval_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_status_logs_booking_id_idx" ON "booking_status_logs"("booking_id");

-- CreateIndex
CREATE INDEX "booking_status_logs_status_idx" ON "booking_status_logs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_category_master_name_key" ON "vehicle_category_master"("name");

-- CreateIndex
CREATE INDEX "vehicle_category_master_vehicleType_idx" ON "vehicle_category_master"("vehicleType");

-- CreateIndex
CREATE INDEX "vehicle_category_master_status_idx" ON "vehicle_category_master"("status");

-- CreateIndex
CREATE INDEX "vehicle_category_master_isActive_idx" ON "vehicle_category_master"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "service_type_master_code_key" ON "service_type_master"("code");

-- CreateIndex
CREATE INDEX "service_type_master_isActive_idx" ON "service_type_master"("isActive");

-- CreateIndex
CREATE INDEX "service_type_master_sortOrder_idx" ON "service_type_master"("sortOrder");

-- CreateIndex
CREATE INDEX "vehicle_pricing_vehicleCategoryId_idx" ON "vehicle_pricing"("vehicleCategoryId");

-- CreateIndex
CREATE INDEX "vehicle_pricing_stateId_idx" ON "vehicle_pricing"("stateId");

-- CreateIndex
CREATE INDEX "vehicle_pricing_serviceTypeId_idx" ON "vehicle_pricing"("serviceTypeId");

-- CreateIndex
CREATE INDEX "vehicle_pricing_isActive_idx" ON "vehicle_pricing"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_pricing_vehicleCategoryId_stateId_serviceTypeId_key" ON "vehicle_pricing"("vehicleCategoryId", "stateId", "serviceTypeId");

-- CreateIndex
CREATE INDEX "parcel_charge_config_service_type_id_idx" ON "parcel_charge_config"("service_type_id");

-- CreateIndex
CREATE INDEX "parcel_charge_config_state_id_idx" ON "parcel_charge_config"("state_id");

-- CreateIndex
CREATE INDEX "parcel_charge_config_charge_code_idx" ON "parcel_charge_config"("charge_code");

-- CreateIndex
CREATE INDEX "parcel_charge_config_is_active_idx" ON "parcel_charge_config"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "driver_vehicle_vehicleNumber_key" ON "driver_vehicle"("vehicleNumber");

-- CreateIndex
CREATE INDEX "driver_vehicle_driverId_idx" ON "driver_vehicle"("driverId");

-- CreateIndex
CREATE INDEX "driver_vehicle_vehicleCategoryId_idx" ON "driver_vehicle"("vehicleCategoryId");

-- CreateIndex
CREATE INDEX "driver_vehicle_approvalStatus_idx" ON "driver_vehicle"("approvalStatus");

-- CreateIndex
CREATE INDEX "driver_vehicle_operationalStatus_idx" ON "driver_vehicle"("operationalStatus");

-- CreateIndex
CREATE INDEX "driver_vehicle_isDefault_idx" ON "driver_vehicle"("isDefault");

-- CreateIndex
CREATE INDEX "driver_vehicle_isActiveForRide_idx" ON "driver_vehicle"("isActiveForRide");

-- CreateIndex
CREATE INDEX "driver_vehicle_isOnlineEligible_idx" ON "driver_vehicle"("isOnlineEligible");

-- CreateIndex
CREATE INDEX "driver_vehicle_adsStatus_idx" ON "driver_vehicle"("adsStatus");

-- CreateIndex
CREATE INDEX "driver_vehicle_document_driverVehicleId_idx" ON "driver_vehicle_document"("driverVehicleId");

-- CreateIndex
CREATE INDEX "driver_vehicle_document_documentType_idx" ON "driver_vehicle_document"("documentType");

-- CreateIndex
CREATE INDEX "driver_vehicle_document_verificationStatus_idx" ON "driver_vehicle_document"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "driver_vehicle_document_driverVehicleId_documentType_key" ON "driver_vehicle_document"("driverVehicleId", "documentType");

-- CreateIndex
CREATE INDEX "driver_vehicle_approval_log_driverVehicleId_idx" ON "driver_vehicle_approval_log"("driverVehicleId");

-- CreateIndex
CREATE INDEX "driver_vehicle_approval_log_actionBy_idx" ON "driver_vehicle_approval_log"("actionBy");

-- CreateIndex
CREATE INDEX "driver_vehicle_approval_log_actionType_idx" ON "driver_vehicle_approval_log"("actionType");

-- AddForeignKey
ALTER TABLE "booking_status_logs" ADD CONSTRAINT "booking_status_logs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_pricing" ADD CONSTRAINT "vehicle_pricing_vehicleCategoryId_fkey" FOREIGN KEY ("vehicleCategoryId") REFERENCES "vehicle_category_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_pricing" ADD CONSTRAINT "vehicle_pricing_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "state_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_pricing" ADD CONSTRAINT "vehicle_pricing_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "service_type_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_charge_config" ADD CONSTRAINT "parcel_charge_config_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_type_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_charge_config" ADD CONSTRAINT "parcel_charge_config_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_vehicle" ADD CONSTRAINT "driver_vehicle_vehicleCategoryId_fkey" FOREIGN KEY ("vehicleCategoryId") REFERENCES "vehicle_category_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_vehicle_document" ADD CONSTRAINT "driver_vehicle_document_driverVehicleId_fkey" FOREIGN KEY ("driverVehicleId") REFERENCES "driver_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_vehicle_approval_log" ADD CONSTRAINT "driver_vehicle_approval_log_driverVehicleId_fkey" FOREIGN KEY ("driverVehicleId") REFERENCES "driver_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
