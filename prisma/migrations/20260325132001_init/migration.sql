-- CreateEnum
CREATE TYPE "CanceledBy" AS ENUM ('PASSENGER', 'DRIVER', 'NOT_CANCELED');

-- CreateEnum
CREATE TYPE "TripSource" AS ENUM ('WEB', 'APP');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('SENT', 'ACCEPTED', 'DECLINED', 'TIMED_OUT', 'PENDING', 'MISSED');

-- CreateEnum
CREATE TYPE "RideStatus" AS ENUM ('SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELED', 'NO_DRIVER_FOUND', 'SCHEDULED', 'SCHEDULED_CONFIRMED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- CreateEnum
CREATE TYPE "BookingType" AS ENUM ('NORMAL', 'OUTSTATION', 'PARCEL', 'AIRPORT');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI');

-- CreateEnum
CREATE TYPE "BookedForType" AS ENUM ('SELF', 'OTHER');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "SavedPaymentType" AS ENUM ('CARD', 'UPI', 'CASH');

-- CreateEnum
CREATE TYPE "RewardTransactionType" AS ENUM ('CREDIT', 'DEBIT');

-- CreateEnum
CREATE TYPE "ShareRideType" AS ENUM ('SMS', 'WHATSAPP', 'LINK');

-- CreateEnum
CREATE TYPE "EmergencyAlertType" AS ENUM ('CALL', 'SMS', 'SAFETY_REPORT');

-- CreateEnum
CREATE TYPE "AppLanguage" AS ENUM ('ENGLISH', 'HINDI');

-- CreateEnum
CREATE TYPE "OtpType" AS ENUM ('EMAIL', 'PHONE');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('LOGIN', 'SIGNUP', 'FORGOT_PASSWORD', 'VERIFY_PHONE', 'VERIFY_EMAIL');

-- CreateEnum
CREATE TYPE "Provider" AS ENUM ('GOOGLE', 'FACEBOOK', 'EMAIL', 'MOBILE');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('PASSENGER', 'DRIVER', 'ADMIN');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "Status" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('PERSONAL', 'VEHICLE', 'PENDING', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "VehicleSuperType" AS ENUM ('BIKE', 'AUTO', 'CAR');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('CREDIT', 'DEBIT');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'SUCCESS');

-- CreateEnum
CREATE TYPE "AdminDocumentTargetType" AS ENUM ('DRIVER', 'VEHICLE', 'PASSENGER');

-- CreateEnum
CREATE TYPE "AdminDocumentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REUPLOAD_REQUESTED');

-- CreateEnum
CREATE TYPE "AdminDocumentVerificationType" AS ENUM ('MANUAL', 'AUTO', 'NONE');

-- CreateEnum
CREATE TYPE "AdminNotificationChannel" AS ENUM ('PUSH', 'SMS', 'EMAIL', 'IN_APP');

-- CreateEnum
CREATE TYPE "AdminNotificationAudienceType" AS ENUM ('ALL_USERS', 'DRIVERS_ONLY', 'RIDERS_ONLY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "AdminNotificationCampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AdminNotificationRecipientStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'READ');

-- CreateEnum
CREATE TYPE "AdminGeoFenceType" AS ENUM ('OPERATIONAL', 'RESTRICTED', 'SURGE');

-- CreateEnum
CREATE TYPE "AdminSurchargeType" AS ENUM ('FIXED', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "AdminTemplateChannel" AS ENUM ('EMAIL', 'SMS');

-- CreateEnum
CREATE TYPE "AdminSettingGroup" AS ENUM ('BOOKING', 'DRIVER', 'SAFETY', 'PAYMENT', 'PRICING', 'NOTIFICATION', 'GENERAL');

-- CreateEnum
CREATE TYPE "ParcelStage" AS ENUM ('BOOKED', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'DRIVER_ARRIVED_PICKUP', 'PARCEL_PICKED', 'IN_TRANSIT', 'DRIVER_ARRIVED_DROP', 'DELIVERED', 'DELIVERY_FAILED', 'CANCELLED', 'RETURN_INITIATED', 'RETURNED_TO_SENDER');

-- CreateEnum
CREATE TYPE "PayAtType" AS ENUM ('PICKUP', 'DROP');

-- CreateEnum
CREATE TYPE "ParcelCategory" AS ENUM ('DOCUMENT', 'SMALL_PACKAGE', 'LARGE_PACKAGE', 'MEDIUM_PACKAGE', 'FRAGILE', 'OTHER');

-- CreateEnum
CREATE TYPE "AirportTripType" AS ENUM ('DROP_TO_AIRPORT', 'PICKUP_FROM_AIRPORT');

-- CreateEnum
CREATE TYPE "AirportRideStage" AS ENUM ('BOOKED', 'SCHEDULED', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'DRIVER_EN_ROUTE', 'DRIVER_ARRIVED_PICKUP', 'PASSENGER_PICKED', 'IN_TRANSIT', 'REACHED_AIRPORT', 'COMPLETED', 'CANCELLED', 'MISSED', 'FAILED');

-- CreateEnum
CREATE TYPE "AirportStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "RuleType" AS ENUM ('PROMO', 'SURGE', 'COMMISSION', 'PRICING');

-- CreateEnum
CREATE TYPE "ReviewTargetType" AS ENUM ('DRIVER', 'PASSENGER', 'RIDE', 'VEHICLE', 'SERVICE');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('SUBMITTED', 'SKIPPED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "ReviewTag" AS ENUM ('CLEAN_CAR', 'GOOD_MUSIC', 'SAFE_DRIVING', 'FRIENDLY', 'ON_TIME', 'COMFORTABLE', 'PROFESSIONAL', 'GREAT_ROUTE');

-- CreateTable
CREATE TABLE "state_table" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "state_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "city_table" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "latitude" DECIMAL(65,30),
    "longitude" DECIMAL(65,30),
    "state_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "city_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_table" (
    "uid" TEXT NOT NULL,
    "display_id" TEXT,
    "email" TEXT,
    "phone_no" TEXT,
    "country_code" TEXT,
    "provider" "Provider",
    "provider_id" TEXT,
    "password" TEXT,
    "user_role" "Role" NOT NULL DEFAULT 'PASSENGER',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_super_admin" BOOLEAN NOT NULL DEFAULT false,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "full_name" TEXT,
    "profile_image" TEXT,
    "is_phone_verified" BOOLEAN NOT NULL DEFAULT false,
    "is_email_verified" BOOLEAN NOT NULL DEFAULT false,
    "referral_code" TEXT,
    "referred_by" TEXT,
    "device_token" TEXT,
    "last_latitude" DECIMAL(65,30),
    "last_longitude" DECIMAL(65,30),
    "reward_coins" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "user_table_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "otp_table" (
    "id" SERIAL NOT NULL,
    "identifier" "OtpType" NOT NULL,
    "purpose" "OtpPurpose" NOT NULL DEFAULT 'LOGIN',
    "otpHash" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "country_code" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resend_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "otp_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restore_password_table" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restore_password_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passenger_profile_table" (
    "uid" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "profile_pic" TEXT,
    "date_of_birth" TIMESTAMP(3) NOT NULL,
    "gender" "Gender" NOT NULL,
    "status" "Status" NOT NULL,
    "onboarding_status" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "ride_otp" TEXT NOT NULL,
    "fcm_token" TEXT,
    "city_id" TEXT,
    "referral_code" TEXT NOT NULL,
    "is_blocked_by_admin" BOOLEAN NOT NULL DEFAULT false,
    "block_reason" TEXT,

    CONSTRAINT "passenger_profile_table_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "emergency_contact_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone_no" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "emergency_contact_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favorite_location_table" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "favorite_location_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_address" (
    "id" TEXT NOT NULL,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLong" DOUBLE PRECISION NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "dropLat" DOUBLE PRECISION NOT NULL,
    "dropLong" DOUBLE PRECISION NOT NULL,
    "dropAddress" TEXT NOT NULL,
    "data" JSONB[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_address_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_profile_table" (
    "uid" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "profile_pic" TEXT NOT NULL,
    "date_of_birth" TIMESTAMP(3) NOT NULL,
    "gender" "Gender" NOT NULL,
    "status" "Status" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "onboarding_status" "OnboardingStatus" NOT NULL DEFAULT 'PERSONAL',
    "location_lat" DECIMAL(65,30),
    "location_long" DECIMAL(65,30),
    "availibility" BOOLEAN,
    "rejection_reason" TEXT,
    "fcm_token" TEXT,
    "subscription_expires_at" TIMESTAMP(3),
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "is_available" BOOLEAN NOT NULL DEFAULT false,
    "is_blocked_by_admin" BOOLEAN NOT NULL DEFAULT false,
    "block_reason" TEXT,
    "approved_at" TIMESTAMP(3),
    "approved_by" TEXT,
    "commission_rate" DECIMAL(65,30),
    "vehicle_id" TEXT,
    "city_id" TEXT,

    CONSTRAINT "driver_profile_table_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "driver_activity_log" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "online_at" TIMESTAMP(3) NOT NULL,
    "offline_at" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_activity_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_docs_table" (
    "did" TEXT NOT NULL,
    "driving_license_front" TEXT,
    "driving_license_back" TEXT,
    "driving_license_no" TEXT NOT NULL,
    "aadhar_front" TEXT,
    "aadhar_back" TEXT,
    "aadhar_no" TEXT NOT NULL,
    "pan_pic" TEXT,
    "pan_no" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "driver_docs_table_pkey" PRIMARY KEY ("did")
);

-- CreateTable
CREATE TABLE "employee_profile_table" (
    "uid" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "profile_pic" TEXT,
    "date_of_birth" TIMESTAMP(3) NOT NULL,
    "gender" "Gender" NOT NULL,
    "status" "Status" NOT NULL DEFAULT 'INACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "designation" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL,
    "onboarding_status" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "employee_profile_table_pkey" PRIMARY KEY ("uid")
);

-- CreateTable
CREATE TABLE "employee_permission_table" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "permissionGroupId" TEXT NOT NULL,

    CONSTRAINT "employee_permission_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission_group_table" (
    "pgid" TEXT NOT NULL,
    "group_name" TEXT NOT NULL,
    "config" JSONB,

    CONSTRAINT "permission_group_table_pkey" PRIMARY KEY ("pgid")
);

-- CreateTable
CREATE TABLE "permission_table" (
    "pid" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "permission_table_pkey" PRIMARY KEY ("pid")
);

-- CreateTable
CREATE TABLE "vehicle_category_table" (
    "vcid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "super_type" "VehicleSuperType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "icon" TEXT,
    "capacity" INTEGER,
    "base_fare" DECIMAL(65,30),
    "per_km_fare" DECIMAL(65,30),
    "per_min_fare" DECIMAL(65,30),

    CONSTRAINT "vehicle_category_table_pkey" PRIMARY KEY ("vcid")
);

-- CreateTable
CREATE TABLE "global_vehicle_table" (
    "vgid" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model_name" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category_id" TEXT NOT NULL,

    CONSTRAINT "global_vehicle_table_pkey" PRIMARY KEY ("vgid")
);

-- CreateTable
CREATE TABLE "vehicle" (
    "vhid" TEXT NOT NULL,
    "rc_no" TEXT NOT NULL,
    "rc_pic" TEXT,
    "vehicle_plate_no" TEXT NOT NULL,
    "vehicle_front_pic" TEXT NOT NULL,
    "vehicle_back_pic" TEXT NOT NULL,
    "vehicle_left_pic" TEXT,
    "vehicle_right_pic" TEXT,
    "vehicle_registration_date" TIMESTAMP(3) NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "global_vehicle_id" TEXT,
    "vehicle_category_id" TEXT,

    CONSTRAINT "vehicle_pkey" PRIMARY KEY ("vhid")
);

-- CreateTable
CREATE TABLE "pricing_slab" (
    "id" TEXT NOT NULL,
    "booking_type" "BookingType" NOT NULL,
    "vehicle_category_id" TEXT NOT NULL,
    "state_id" TEXT NOT NULL,
    "base_fare" DECIMAL(65,30),
    "per_km_rate" DECIMAL(65,30),
    "per_min_rate" DECIMAL(65,30),
    "min_fare_value" DECIMAL(65,30) DEFAULT 0.0,
    "surge_factor" DOUBLE PRECISION DEFAULT 1.0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pricing_slab_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_table" (
    "id" TEXT NOT NULL,
    "pickupCityId" TEXT NOT NULL,
    "dropCityId" TEXT NOT NULL,
    "vehicleCategoryId" TEXT NOT NULL,
    "oneWayFare" DECIMAL(65,30) NOT NULL,
    "roundTripFare" DECIMAL(65,30) NOT NULL,
    "additionalCharges" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_table" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "percentage" DECIMAL(65,30) NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "state_id" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" TEXT NOT NULL,
    "vehicle_super_type" "VehicleSuperType" NOT NULL,
    "duration_in_days" INTEGER NOT NULL,
    "price" DECIMAL(65,30) NOT NULL,
    "state_id" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_subscriptions" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "is_grace_period" BOOLEAN NOT NULL DEFAULT false,
    "started_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "amount_paid" DECIMAL(65,30) NOT NULL,
    "payment_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_table" (
    "bkid" TEXT NOT NULL,
    "display_id" TEXT,
    "passenger_id" TEXT,
    "driver_id" TEXT,
    "status" "RideStatus" NOT NULL DEFAULT 'SEARCHING',
    "bookingType" "BookingType" NOT NULL,
    "is_round_trip" BOOLEAN NOT NULL DEFAULT false,
    "vehicle_category_id" TEXT NOT NULL,
    "pickup_lat" DECIMAL(65,30) NOT NULL,
    "pickup_long" DECIMAL(65,30) NOT NULL,
    "drop_lat" DECIMAL(65,30),
    "drop_long" DECIMAL(65,30),
    "state_id" TEXT,
    "pickup_address" TEXT,
    "drop_address" TEXT,
    "paymentTransactionId" TEXT,
    "payment_method" "PaymentMethod",
    "fare" DECIMAL(65,30),
    "vehicle_id" TEXT,
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "cancellation_reason" TEXT,
    "canceledBy" "CanceledBy" NOT NULL DEFAULT 'NOT_CANCELED',
    "rating_by_passenger" INTEGER,
    "ratingByPassengerBoolean" BOOLEAN NOT NULL DEFAULT false,
    "feedback_by_passenger" TEXT,
    "rating_by_driver" INTEGER,
    "ratingByDriverBoolean" BOOLEAN NOT NULL DEFAULT false,
    "feedback_by_driver" TEXT,
    "actual_distance" DECIMAL(65,30),
    "estimated_distance" DECIMAL(65,30),
    "trip_source" "TripSource" NOT NULL DEFAULT 'APP',
    "discount" DECIMAL(65,30) DEFAULT 0.0,
    "sub_total" DECIMAL(65,30),
    "final_fare" DECIMAL(65,30),
    "bookingDuration" DECIMAL(65,30),
    "tip_amount" DECIMAL(65,30) DEFAULT 0.0,
    "driver_allowance" DECIMAL(65,30) DEFAULT 0.0,
    "tax_percentage" DECIMAL(65,30),
    "tax_amount" DECIMAL(65,30),
    "is_scheduled" BOOLEAN NOT NULL DEFAULT false,
    "scheduled_at" TIMESTAMP(3),
    "booked_for" "BookedForType" NOT NULL DEFAULT 'SELF',
    "booked_for_name" TEXT,
    "booked_for_phone" TEXT,
    "parcel_stage" "ParcelStage",
    "delivery_failed_reason" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "accepted_at" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "pickupCityId" TEXT,
    "dropCityId" TEXT,
    "promo_code_id" TEXT,

    CONSTRAINT "booking_table_pkey" PRIMARY KEY ("bkid")
);

-- CreateTable
CREATE TABLE "booking_requests" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'SENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcel_booking_details" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "sender_name" TEXT NOT NULL,
    "sender_phone" TEXT NOT NULL,
    "receiver_name" TEXT,
    "receiver_phone" TEXT,
    "pickup_house_no" TEXT,
    "drop_house_no" TEXT,
    "use_my_contact" BOOLEAN NOT NULL DEFAULT false,
    "parcel_category" "ParcelCategory" NOT NULL DEFAULT 'SMALL_PACKAGE',
    "parcel_weight_text" TEXT,
    "actual_weight" DECIMAL(65,30),
    "parcel_instruction" TEXT,
    "parcel_value" DECIMAL(65,30) DEFAULT 0.0,
    "is_fragile" BOOLEAN NOT NULL DEFAULT false,
    "pay_at" "PayAtType" NOT NULL DEFAULT 'PICKUP',
    "otp_required" BOOLEAN NOT NULL DEFAULT false,
    "pickup_otp" TEXT,
    "delivery_otp" TEXT,
    "proof_image" TEXT,
    "proof_note" TEXT,
    "current_stage" "ParcelStage" NOT NULL DEFAULT 'BOOKED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parcel_booking_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcel_status_logs" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "status" "ParcelStage" NOT NULL,
    "note" TEXT,
    "updated_by_type" TEXT NOT NULL,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parcel_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airport_master" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT,
    "country" TEXT NOT NULL DEFAULT 'India',
    "address" TEXT,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" "AirportStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "airport_master_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airport_terminal_master" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" "AirportStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "airport_terminal_master_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airport_ride_details" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "trip_type" "AirportTripType" NOT NULL,
    "airport_id" TEXT,
    "airport_name" TEXT NOT NULL,
    "terminal_id" TEXT,
    "terminal" TEXT,
    "flight_number" TEXT,
    "scheduled_date" TIMESTAMP(3) NOT NULL,
    "isScheduledRide" BOOLEAN NOT NULL DEFAULT true,
    "airportSurcharge" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "tipAmount" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "currentStage" "AirportRideStage" NOT NULL DEFAULT 'BOOKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "airport_ride_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AirportRideStatusLog" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "status" "AirportRideStage" NOT NULL,
    "note" TEXT,
    "updatedByType" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AirportRideStatusLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_table" (
    "id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "passenger_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "passenger_name" TEXT NOT NULL,
    "driver_name" TEXT NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "dropAddress" TEXT,
    "completedAt" TIMESTAMP(3) NOT NULL,
    "baseFare" DECIMAL(65,30) NOT NULL,
    "discount" DECIMAL(65,30) NOT NULL,
    "subTotal" DECIMAL(65,30) NOT NULL,
    "taxPercentage" DECIMAL(65,30) NOT NULL,
    "taxAmount" DECIMAL(65,30) NOT NULL,
    "finalFare" DECIMAL(65,30) NOT NULL,
    "paymentMethod" "PaymentMethod",
    "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride_share_table" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "share_type" "ShareRideType" NOT NULL,
    "shared_to" TEXT,
    "tracking_link" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ride_share_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_alert_table" (
    "id" TEXT NOT NULL,
    "booking_id" TEXT,
    "user_id" TEXT NOT NULL,
    "alert_type" "EmergencyAlertType" NOT NULL,
    "latitude" DECIMAL(65,30),
    "longitude" DECIMAL(65,30),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_alert_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promo_codes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "bookingType" "BookingType" NOT NULL,
    "expiry_date" TIMESTAMP(3) NOT NULL,
    "is_auto_apply" BOOLEAN NOT NULL DEFAULT false,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_referral_code" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT,
    "description" TEXT,
    "valid_from" TIMESTAMP(3),
    "passenger_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promo_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_rules" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rule_type" "RuleType" NOT NULL,
    "promo_code_id" TEXT,
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "promo_code_base_name" TEXT NOT NULL DEFAULT 'REF-',
    "min_invoice_value" DECIMAL(65,30) NOT NULL DEFAULT 100.0,
    "promo_discount_amount" DECIMAL(65,30) NOT NULL,
    "promo_max_discount_amount" DECIMAL(65,30) NOT NULL,
    "promo_expiry_days" INTEGER NOT NULL,
    "promo_booking_type" "BookingType" NOT NULL DEFAULT 'NORMAL',
    "max_referrals_per_user" INTEGER NOT NULL DEFAULT 5,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referral_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referrals" (
    "id" TEXT NOT NULL,
    "invitor_id" TEXT NOT NULL,
    "invitee_id" TEXT NOT NULL,
    "is_reward_given" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallets" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "balance" DECIMAL(65,30) NOT NULL DEFAULT 0.0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_transactions" (
    "id" TEXT NOT NULL,
    "wallet_id" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "type" "TransactionType" NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'COMPLETED',
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cfOrderId" TEXT,
    "cfPaymentId" TEXT,
    "booking_id" TEXT,

    CONSTRAINT "wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_payment_method_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "SavedPaymentType" NOT NULL,
    "holder_name" TEXT,
    "card_brand" TEXT,
    "card_last4" TEXT,
    "upi_id" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_payment_method_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_setting_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "push_notifications" BOOLEAN NOT NULL DEFAULT true,
    "ride_status_alerts" BOOLEAN NOT NULL DEFAULT true,
    "promotional_notifications" BOOLEAN NOT NULL DEFAULT true,
    "dark_mode" BOOLEAN NOT NULL DEFAULT false,
    "language" "AppLanguage" NOT NULL DEFAULT 'ENGLISH',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_setting_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reward_transaction_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "RewardTransactionType" NOT NULL,
    "coins" INTEGER NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reward_transaction_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_history_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "user_role" "Role" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_history_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_document_configs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "applies_to" "AdminDocumentTargetType" NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "is_adhoc" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "expiry_required" BOOLEAN NOT NULL DEFAULT false,
    "expiry_alert_before_days" INTEGER,
    "verification_type" "AdminDocumentVerificationType" NOT NULL DEFAULT 'MANUAL',
    "allowed_file_types" JSONB,
    "max_file_size_mb" INTEGER,
    "sort_order" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_document_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_entity_documents" (
    "id" TEXT NOT NULL,
    "document_config_id" TEXT NOT NULL,
    "entity_type" "AdminDocumentTargetType" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,
    "file_name" TEXT,
    "file_type" TEXT,
    "file_size_kb" INTEGER,
    "document_number" TEXT,
    "expiry_date" TIMESTAMP(3),
    "status" "AdminDocumentStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason" TEXT,
    "remarks" TEXT,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_at" TIMESTAMP(3),
    "verified_by" TEXT,

    CONSTRAINT "admin_entity_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_document_verification_logs" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "old_status" "AdminDocumentStatus",
    "new_status" "AdminDocumentStatus" NOT NULL,
    "note" TEXT,
    "changed_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_document_verification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_notification_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "channel" "AdminNotificationChannel" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "variables" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_notification_campaigns" (
    "id" TEXT NOT NULL,
    "template_id" TEXT,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "channel" "AdminNotificationChannel" NOT NULL,
    "audience_type" "AdminNotificationAudienceType" NOT NULL,
    "target_filter" JSONB,
    "status" "AdminNotificationCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduled_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_notification_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_notification_recipients" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "user_role" "Role" NOT NULL,
    "status" "AdminNotificationRecipientStatus" NOT NULL DEFAULT 'QUEUED',
    "failure_reason" TEXT,
    "sent_at" TIMESTAMP(3),
    "read_at" TIMESTAMP(3),

    CONSTRAINT "admin_notification_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_geo_fence_zones" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AdminGeoFenceType" NOT NULL,
    "coordinates" JSONB NOT NULL,
    "surge_multiplier" DECIMAL(65,30),
    "city_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_geo_fence_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_promo_usages" (
    "id" TEXT NOT NULL,
    "promo_code_id" TEXT NOT NULL,
    "passenger_id" TEXT NOT NULL,
    "booking_id" TEXT,
    "discount_amount" DECIMAL(65,30) NOT NULL,
    "used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_promo_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_commission_rules" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "commission_percent" DECIMAL(65,30) NOT NULL,
    "city_id" TEXT,
    "vehicle_category_id" TEXT,
    "driver_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "effective_from" TIMESTAMP(3),
    "effective_to" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_surcharge_rules" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AdminSurchargeType" NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "city_id" TEXT,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_surcharge_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_platform_settings" (
    "key" TEXT NOT NULL,
    "group" "AdminSettingGroup" NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_platform_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "admin_banners" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "redirect_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_info_pages" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_info_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_communication_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "channel" "AdminTemplateChannel" NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "variables" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_communication_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_languages" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_languages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_language_labels" (
    "id" TEXT NOT NULL,
    "language_id" TEXT NOT NULL,
    "label_key" TEXT NOT NULL,
    "label_value" TEXT NOT NULL,

    CONSTRAINT "admin_language_labels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_currencies" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "exchange_rate" DECIMAL(65,30) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_currencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "admin_id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity_id" TEXT,
    "old_value" JSONB,
    "new_value" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT,
    "reviewerId" TEXT NOT NULL,
    "reviewerRole" "Role" NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetType" "ReviewTargetType" NOT NULL,
    "rating" INTEGER,
    "reviewTags" "ReviewTag"[],
    "comment" TEXT,
    "isSkipped" BOOLEAN NOT NULL DEFAULT false,
    "status" "ReviewStatus" NOT NULL DEFAULT 'SUBMITTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "state_table_id_key" ON "state_table"("id");

-- CreateIndex
CREATE UNIQUE INDEX "state_table_name_key" ON "state_table"("name");

-- CreateIndex
CREATE INDEX "state_table_country_id_idx" ON "state_table"("country_id");

-- CreateIndex
CREATE INDEX "state_table_code_idx" ON "state_table"("code");

-- CreateIndex
CREATE INDEX "state_table_name_idx" ON "state_table"("name");

-- CreateIndex
CREATE UNIQUE INDEX "city_table_id_key" ON "city_table"("id");

-- CreateIndex
CREATE INDEX "city_table_state_id_idx" ON "city_table"("state_id");

-- CreateIndex
CREATE INDEX "city_table_name_idx" ON "city_table"("name");

-- CreateIndex
CREATE INDEX "city_table_is_active_idx" ON "city_table"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "city_table_name_state_id_key" ON "city_table"("name", "state_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_uid_key" ON "user_table"("uid");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_display_id_key" ON "user_table"("display_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_email_key" ON "user_table"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_phone_no_key" ON "user_table"("phone_no");

-- CreateIndex
CREATE UNIQUE INDEX "user_table_referral_code_key" ON "user_table"("referral_code");

-- CreateIndex
CREATE INDEX "user_table_phone_no_idx" ON "user_table"("phone_no");

-- CreateIndex
CREATE INDEX "user_table_email_idx" ON "user_table"("email");

-- CreateIndex
CREATE INDEX "user_table_referral_code_idx" ON "user_table"("referral_code");

-- CreateIndex
CREATE INDEX "otp_table_phone_identifier_idx" ON "otp_table"("phone", "identifier");

-- CreateIndex
CREATE INDEX "otp_table_email_identifier_idx" ON "otp_table"("email", "identifier");

-- CreateIndex
CREATE UNIQUE INDEX "passenger_profile_table_fcm_token_key" ON "passenger_profile_table"("fcm_token");

-- CreateIndex
CREATE UNIQUE INDEX "passenger_profile_table_referral_code_key" ON "passenger_profile_table"("referral_code");

-- CreateIndex
CREATE INDEX "passenger_profile_table_city_id_idx" ON "passenger_profile_table"("city_id");

-- CreateIndex
CREATE INDEX "passenger_profile_table_created_at_idx" ON "passenger_profile_table"("created_at");

-- CreateIndex
CREATE INDEX "passenger_profile_table_referral_code_idx" ON "passenger_profile_table"("referral_code");

-- CreateIndex
CREATE INDEX "passenger_profile_table_status_idx" ON "passenger_profile_table"("status");

-- CreateIndex
CREATE INDEX "emergency_contact_table_user_id_idx" ON "emergency_contact_table"("user_id");

-- CreateIndex
CREATE INDEX "favorite_location_table_user_id_idx" ON "favorite_location_table"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_profile_table_uid_key" ON "driver_profile_table"("uid");

-- CreateIndex
CREATE UNIQUE INDEX "driver_profile_table_fcm_token_key" ON "driver_profile_table"("fcm_token");

-- CreateIndex
CREATE UNIQUE INDEX "driver_profile_table_vehicle_id_key" ON "driver_profile_table"("vehicle_id");

-- CreateIndex
CREATE INDEX "driver_profile_table_city_id_idx" ON "driver_profile_table"("city_id");

-- CreateIndex
CREATE INDEX "driver_profile_table_is_online_idx" ON "driver_profile_table"("is_online");

-- CreateIndex
CREATE INDEX "driver_profile_table_is_available_idx" ON "driver_profile_table"("is_available");

-- CreateIndex
CREATE INDEX "driver_profile_table_city_id_is_online_idx" ON "driver_profile_table"("city_id", "is_online");

-- CreateIndex
CREATE INDEX "driver_profile_table_city_id_is_available_idx" ON "driver_profile_table"("city_id", "is_available");

-- CreateIndex
CREATE INDEX "driver_activity_log_driver_id_idx" ON "driver_activity_log"("driver_id");

-- CreateIndex
CREATE INDEX "driver_activity_log_driver_id_online_at_idx" ON "driver_activity_log"("driver_id", "online_at");

-- CreateIndex
CREATE INDEX "driver_activity_log_online_at_idx" ON "driver_activity_log"("online_at");

-- CreateIndex
CREATE UNIQUE INDEX "driver_docs_table_driving_license_no_key" ON "driver_docs_table"("driving_license_no");

-- CreateIndex
CREATE UNIQUE INDEX "driver_docs_table_aadhar_no_key" ON "driver_docs_table"("aadhar_no");

-- CreateIndex
CREATE UNIQUE INDEX "driver_docs_table_pan_no_key" ON "driver_docs_table"("pan_no");

-- CreateIndex
CREATE INDEX "driver_docs_table_verified_idx" ON "driver_docs_table"("verified");

-- CreateIndex
CREATE UNIQUE INDEX "employee_permission_table_employeeId_permissionGroupId_key" ON "employee_permission_table"("employeeId", "permissionGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "permission_group_table_group_name_key" ON "permission_group_table"("group_name");

-- CreateIndex
CREATE UNIQUE INDEX "permission_table_name_key" ON "permission_table"("name");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_category_table_name_key" ON "vehicle_category_table"("name");

-- CreateIndex
CREATE INDEX "vehicle_category_table_name_idx" ON "vehicle_category_table"("name");

-- CreateIndex
CREATE INDEX "vehicle_category_table_is_active_idx" ON "vehicle_category_table"("is_active");

-- CreateIndex
CREATE INDEX "vehicle_category_table_super_type_idx" ON "vehicle_category_table"("super_type");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_vhid_key" ON "vehicle"("vhid");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_rc_no_key" ON "vehicle"("rc_no");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_vehicle_plate_no_key" ON "vehicle"("vehicle_plate_no");

-- CreateIndex
CREATE UNIQUE INDEX "pricing_slab_vehicle_category_id_booking_type_state_id_key" ON "pricing_slab"("vehicle_category_id", "booking_type", "state_id");

-- CreateIndex
CREATE UNIQUE INDEX "route_table_pickupCityId_dropCityId_vehicleCategoryId_key" ON "route_table"("pickupCityId", "dropCityId", "vehicleCategoryId");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_vehicle_super_type_duration_in_days_stat_key" ON "subscription_plans"("vehicle_super_type", "duration_in_days", "state_id");

-- CreateIndex
CREATE INDEX "driver_subscriptions_driver_id_idx" ON "driver_subscriptions"("driver_id");

-- CreateIndex
CREATE INDEX "driver_subscriptions_expires_at_idx" ON "driver_subscriptions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "booking_table_bkid_key" ON "booking_table"("bkid");

-- CreateIndex
CREATE UNIQUE INDEX "booking_table_display_id_key" ON "booking_table"("display_id");

-- CreateIndex
CREATE INDEX "booking_table_passenger_id_idx" ON "booking_table"("passenger_id");

-- CreateIndex
CREATE INDEX "booking_table_driver_id_idx" ON "booking_table"("driver_id");

-- CreateIndex
CREATE INDEX "booking_table_status_idx" ON "booking_table"("status");

-- CreateIndex
CREATE INDEX "booking_table_created_at_idx" ON "booking_table"("created_at");

-- CreateIndex
CREATE INDEX "booking_table_pickupCityId_idx" ON "booking_table"("pickupCityId");

-- CreateIndex
CREATE INDEX "booking_table_dropCityId_idx" ON "booking_table"("dropCityId");

-- CreateIndex
CREATE INDEX "booking_table_is_scheduled_scheduled_at_idx" ON "booking_table"("is_scheduled", "scheduled_at");

-- CreateIndex
CREATE INDEX "booking_table_driver_id_status_idx" ON "booking_table"("driver_id", "status");

-- CreateIndex
CREATE INDEX "booking_table_passenger_id_status_idx" ON "booking_table"("passenger_id", "status");

-- CreateIndex
CREATE INDEX "booking_table_state_id_bookingType_idx" ON "booking_table"("state_id", "bookingType");

-- CreateIndex
CREATE INDEX "booking_table_booked_for_idx" ON "booking_table"("booked_for");

-- CreateIndex
CREATE INDEX "booking_requests_booking_id_idx" ON "booking_requests"("booking_id");

-- CreateIndex
CREATE INDEX "booking_requests_driver_id_idx" ON "booking_requests"("driver_id");

-- CreateIndex
CREATE INDEX "booking_requests_status_idx" ON "booking_requests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "booking_requests_booking_id_driver_id_key" ON "booking_requests"("booking_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "parcel_booking_details_booking_id_key" ON "parcel_booking_details"("booking_id");

-- CreateIndex
CREATE INDEX "parcel_booking_details_booking_id_idx" ON "parcel_booking_details"("booking_id");

-- CreateIndex
CREATE INDEX "parcel_booking_details_current_stage_idx" ON "parcel_booking_details"("current_stage");

-- CreateIndex
CREATE INDEX "parcel_booking_details_sender_phone_idx" ON "parcel_booking_details"("sender_phone");

-- CreateIndex
CREATE INDEX "parcel_booking_details_receiver_phone_idx" ON "parcel_booking_details"("receiver_phone");

-- CreateIndex
CREATE INDEX "parcel_status_logs_booking_id_idx" ON "parcel_status_logs"("booking_id");

-- CreateIndex
CREATE INDEX "parcel_status_logs_status_idx" ON "parcel_status_logs"("status");

-- CreateIndex
CREATE INDEX "parcel_status_logs_created_at_idx" ON "parcel_status_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "airport_master_code_key" ON "airport_master"("code");

-- CreateIndex
CREATE INDEX "airport_master_name_idx" ON "airport_master"("name");

-- CreateIndex
CREATE INDEX "airport_master_city_idx" ON "airport_master"("city");

-- CreateIndex
CREATE INDEX "airport_master_state_idx" ON "airport_master"("state");

-- CreateIndex
CREATE INDEX "airport_master_country_idx" ON "airport_master"("country");

-- CreateIndex
CREATE INDEX "airport_master_status_idx" ON "airport_master"("status");

-- CreateIndex
CREATE INDEX "airport_master_is_active_idx" ON "airport_master"("is_active");

-- CreateIndex
CREATE INDEX "airport_terminal_master_airport_id_idx" ON "airport_terminal_master"("airport_id");

-- CreateIndex
CREATE INDEX "airport_terminal_master_status_idx" ON "airport_terminal_master"("status");

-- CreateIndex
CREATE INDEX "airport_terminal_master_is_active_idx" ON "airport_terminal_master"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "airport_terminal_master_airport_id_name_key" ON "airport_terminal_master"("airport_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "airport_ride_details_booking_id_key" ON "airport_ride_details"("booking_id");

-- CreateIndex
CREATE INDEX "airport_ride_details_booking_id_idx" ON "airport_ride_details"("booking_id");

-- CreateIndex
CREATE INDEX "airport_ride_details_trip_type_idx" ON "airport_ride_details"("trip_type");

-- CreateIndex
CREATE INDEX "airport_ride_details_scheduled_date_idx" ON "airport_ride_details"("scheduled_date");

-- CreateIndex
CREATE INDEX "airport_ride_details_currentStage_idx" ON "airport_ride_details"("currentStage");

-- CreateIndex
CREATE INDEX "airport_ride_details_airport_id_idx" ON "airport_ride_details"("airport_id");

-- CreateIndex
CREATE INDEX "airport_ride_details_terminal_id_idx" ON "airport_ride_details"("terminal_id");

-- CreateIndex
CREATE INDEX "AirportRideStatusLog_bookingId_idx" ON "AirportRideStatusLog"("bookingId");

-- CreateIndex
CREATE INDEX "AirportRideStatusLog_status_idx" ON "AirportRideStatusLog"("status");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_table_invoice_number_key" ON "invoice_table"("invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_table_booking_id_key" ON "invoice_table"("booking_id");

-- CreateIndex
CREATE INDEX "invoice_table_passenger_id_idx" ON "invoice_table"("passenger_id");

-- CreateIndex
CREATE INDEX "invoice_table_driver_id_idx" ON "invoice_table"("driver_id");

-- CreateIndex
CREATE INDEX "invoice_table_booking_id_idx" ON "invoice_table"("booking_id");

-- CreateIndex
CREATE INDEX "invoice_table_issuedAt_idx" ON "invoice_table"("issuedAt");

-- CreateIndex
CREATE INDEX "ride_share_table_booking_id_idx" ON "ride_share_table"("booking_id");

-- CreateIndex
CREATE INDEX "ride_share_table_user_id_idx" ON "ride_share_table"("user_id");

-- CreateIndex
CREATE INDEX "emergency_alert_table_booking_id_idx" ON "emergency_alert_table"("booking_id");

-- CreateIndex
CREATE INDEX "emergency_alert_table_user_id_idx" ON "emergency_alert_table"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "promo_codes_code_key" ON "promo_codes"("code");

-- CreateIndex
CREATE INDEX "promo_codes_passenger_id_idx" ON "promo_codes"("passenger_id");

-- CreateIndex
CREATE INDEX "promo_codes_code_idx" ON "promo_codes"("code");

-- CreateIndex
CREATE INDEX "promo_codes_is_enabled_idx" ON "promo_codes"("is_enabled");

-- CreateIndex
CREATE INDEX "promo_codes_is_referral_code_idx" ON "promo_codes"("is_referral_code");

-- CreateIndex
CREATE INDEX "admin_rules_rule_type_idx" ON "admin_rules"("rule_type");

-- CreateIndex
CREATE INDEX "admin_rules_promo_code_id_idx" ON "admin_rules"("promo_code_id");

-- CreateIndex
CREATE INDEX "admin_rules_is_active_idx" ON "admin_rules"("is_active");

-- CreateIndex
CREATE INDEX "admin_rules_priority_idx" ON "admin_rules"("priority");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_invitee_id_key" ON "referrals"("invitee_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_user_id_key" ON "wallets"("user_id");

-- CreateIndex
CREATE INDEX "wallets_user_id_idx" ON "wallets"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_transactions_booking_id_key" ON "wallet_transactions"("booking_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_wallet_id_idx" ON "wallet_transactions"("wallet_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_booking_id_idx" ON "wallet_transactions"("booking_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_cfOrderId_idx" ON "wallet_transactions"("cfOrderId");

-- CreateIndex
CREATE INDEX "saved_payment_method_table_user_id_idx" ON "saved_payment_method_table"("user_id");

-- CreateIndex
CREATE INDEX "saved_payment_method_table_type_idx" ON "saved_payment_method_table"("type");

-- CreateIndex
CREATE UNIQUE INDEX "user_setting_table_user_id_key" ON "user_setting_table"("user_id");

-- CreateIndex
CREATE INDEX "reward_transaction_table_user_id_idx" ON "reward_transaction_table"("user_id");

-- CreateIndex
CREATE INDEX "reward_transaction_table_type_idx" ON "reward_transaction_table"("type");

-- CreateIndex
CREATE INDEX "notification_history_table_user_id_user_role_idx" ON "notification_history_table"("user_id", "user_role");

-- CreateIndex
CREATE UNIQUE INDEX "admin_document_configs_key_key" ON "admin_document_configs"("key");

-- CreateIndex
CREATE INDEX "admin_document_configs_applies_to_idx" ON "admin_document_configs"("applies_to");

-- CreateIndex
CREATE INDEX "admin_document_configs_is_active_idx" ON "admin_document_configs"("is_active");

-- CreateIndex
CREATE INDEX "admin_entity_documents_document_config_id_idx" ON "admin_entity_documents"("document_config_id");

-- CreateIndex
CREATE INDEX "admin_entity_documents_entity_type_entity_id_idx" ON "admin_entity_documents"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "admin_entity_documents_status_idx" ON "admin_entity_documents"("status");

-- CreateIndex
CREATE INDEX "admin_entity_documents_expiry_date_idx" ON "admin_entity_documents"("expiry_date");

-- CreateIndex
CREATE INDEX "admin_document_verification_logs_document_id_idx" ON "admin_document_verification_logs"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "admin_notification_templates_key_key" ON "admin_notification_templates"("key");

-- CreateIndex
CREATE INDEX "admin_notification_templates_channel_idx" ON "admin_notification_templates"("channel");

-- CreateIndex
CREATE INDEX "admin_notification_templates_is_active_idx" ON "admin_notification_templates"("is_active");

-- CreateIndex
CREATE INDEX "admin_notification_campaigns_template_id_idx" ON "admin_notification_campaigns"("template_id");

-- CreateIndex
CREATE INDEX "admin_notification_campaigns_status_idx" ON "admin_notification_campaigns"("status");

-- CreateIndex
CREATE INDEX "admin_notification_campaigns_audience_type_idx" ON "admin_notification_campaigns"("audience_type");

-- CreateIndex
CREATE INDEX "admin_notification_campaigns_channel_idx" ON "admin_notification_campaigns"("channel");

-- CreateIndex
CREATE INDEX "admin_notification_recipients_campaign_id_idx" ON "admin_notification_recipients"("campaign_id");

-- CreateIndex
CREATE INDEX "admin_notification_recipients_user_id_user_role_idx" ON "admin_notification_recipients"("user_id", "user_role");

-- CreateIndex
CREATE INDEX "admin_notification_recipients_status_idx" ON "admin_notification_recipients"("status");

-- CreateIndex
CREATE INDEX "admin_geo_fence_zones_type_idx" ON "admin_geo_fence_zones"("type");

-- CreateIndex
CREATE INDEX "admin_geo_fence_zones_city_id_idx" ON "admin_geo_fence_zones"("city_id");

-- CreateIndex
CREATE INDEX "admin_geo_fence_zones_is_active_idx" ON "admin_geo_fence_zones"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "admin_promo_usages_booking_id_key" ON "admin_promo_usages"("booking_id");

-- CreateIndex
CREATE INDEX "admin_promo_usages_promo_code_id_idx" ON "admin_promo_usages"("promo_code_id");

-- CreateIndex
CREATE INDEX "admin_promo_usages_passenger_id_idx" ON "admin_promo_usages"("passenger_id");

-- CreateIndex
CREATE INDEX "admin_commission_rules_city_id_idx" ON "admin_commission_rules"("city_id");

-- CreateIndex
CREATE INDEX "admin_commission_rules_vehicle_category_id_idx" ON "admin_commission_rules"("vehicle_category_id");

-- CreateIndex
CREATE INDEX "admin_commission_rules_driver_id_idx" ON "admin_commission_rules"("driver_id");

-- CreateIndex
CREATE INDEX "admin_commission_rules_is_active_idx" ON "admin_commission_rules"("is_active");

-- CreateIndex
CREATE INDEX "admin_surcharge_rules_city_id_idx" ON "admin_surcharge_rules"("city_id");

-- CreateIndex
CREATE INDEX "admin_surcharge_rules_is_active_idx" ON "admin_surcharge_rules"("is_active");

-- CreateIndex
CREATE INDEX "admin_platform_settings_group_idx" ON "admin_platform_settings"("group");

-- CreateIndex
CREATE INDEX "admin_banners_position_idx" ON "admin_banners"("position");

-- CreateIndex
CREATE INDEX "admin_banners_is_active_idx" ON "admin_banners"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "admin_info_pages_slug_key" ON "admin_info_pages"("slug");

-- CreateIndex
CREATE INDEX "admin_info_pages_slug_idx" ON "admin_info_pages"("slug");

-- CreateIndex
CREATE INDEX "admin_info_pages_is_published_idx" ON "admin_info_pages"("is_published");

-- CreateIndex
CREATE UNIQUE INDEX "admin_communication_templates_key_key" ON "admin_communication_templates"("key");

-- CreateIndex
CREATE INDEX "admin_communication_templates_channel_idx" ON "admin_communication_templates"("channel");

-- CreateIndex
CREATE INDEX "admin_communication_templates_is_active_idx" ON "admin_communication_templates"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "admin_languages_code_key" ON "admin_languages"("code");

-- CreateIndex
CREATE INDEX "admin_languages_is_active_idx" ON "admin_languages"("is_active");

-- CreateIndex
CREATE INDEX "admin_language_labels_label_key_idx" ON "admin_language_labels"("label_key");

-- CreateIndex
CREATE UNIQUE INDEX "admin_language_labels_language_id_label_key_key" ON "admin_language_labels"("language_id", "label_key");

-- CreateIndex
CREATE UNIQUE INDEX "admin_currencies_code_key" ON "admin_currencies"("code");

-- CreateIndex
CREATE INDEX "admin_currencies_is_active_idx" ON "admin_currencies"("is_active");

-- CreateIndex
CREATE INDEX "admin_audit_logs_admin_id_idx" ON "admin_audit_logs"("admin_id");

-- CreateIndex
CREATE INDEX "admin_audit_logs_module_idx" ON "admin_audit_logs"("module");

-- CreateIndex
CREATE INDEX "admin_audit_logs_action_idx" ON "admin_audit_logs"("action");

-- CreateIndex
CREATE INDEX "Review_bookingId_idx" ON "Review"("bookingId");

-- CreateIndex
CREATE INDEX "Review_reviewerId_idx" ON "Review"("reviewerId");

-- CreateIndex
CREATE INDEX "Review_targetId_targetType_idx" ON "Review"("targetId", "targetType");

-- CreateIndex
CREATE UNIQUE INDEX "Review_bookingId_reviewerId_targetId_targetType_key" ON "Review"("bookingId", "reviewerId", "targetId", "targetType");

-- AddForeignKey
ALTER TABLE "city_table" ADD CONSTRAINT "city_table_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passenger_profile_table" ADD CONSTRAINT "passenger_profile_table_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passenger_profile_table" ADD CONSTRAINT "passenger_profile_table_uid_fkey" FOREIGN KEY ("uid") REFERENCES "user_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_contact_table" ADD CONSTRAINT "emergency_contact_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_location_table" ADD CONSTRAINT "favorite_location_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_profile_table" ADD CONSTRAINT "driver_profile_table_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("vhid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_profile_table" ADD CONSTRAINT "driver_profile_table_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_profile_table" ADD CONSTRAINT "driver_profile_table_uid_fkey" FOREIGN KEY ("uid") REFERENCES "user_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_activity_log" ADD CONSTRAINT "driver_activity_log_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_profile_table" ADD CONSTRAINT "employee_profile_table_uid_fkey" FOREIGN KEY ("uid") REFERENCES "user_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_permission_table" ADD CONSTRAINT "employee_permission_table_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employee_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_permission_table" ADD CONSTRAINT "employee_permission_table_permissionGroupId_fkey" FOREIGN KEY ("permissionGroupId") REFERENCES "permission_group_table"("pgid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "global_vehicle_table" ADD CONSTRAINT "global_vehicle_table_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "vehicle_category_table"("vcid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_global_vehicle_id_fkey" FOREIGN KEY ("global_vehicle_id") REFERENCES "global_vehicle_table"("vgid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_table"("vcid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_slab" ADD CONSTRAINT "pricing_slab_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_table"("vcid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_slab" ADD CONSTRAINT "pricing_slab_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_table" ADD CONSTRAINT "route_table_pickupCityId_fkey" FOREIGN KEY ("pickupCityId") REFERENCES "city_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_table" ADD CONSTRAINT "route_table_dropCityId_fkey" FOREIGN KEY ("dropCityId") REFERENCES "city_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_table" ADD CONSTRAINT "route_table_vehicleCategoryId_fkey" FOREIGN KEY ("vehicleCategoryId") REFERENCES "vehicle_category_table"("vcid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_table" ADD CONSTRAINT "tax_table_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscriptions" ADD CONSTRAINT "driver_subscriptions_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_subscriptions" ADD CONSTRAINT "driver_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_pickupCityId_fkey" FOREIGN KEY ("pickupCityId") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_dropCityId_fkey" FOREIGN KEY ("dropCityId") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "promo_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passenger_profile_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("vhid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_table"("vcid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_booking_details" ADD CONSTRAINT "parcel_booking_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_status_logs" ADD CONSTRAINT "parcel_status_logs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_terminal_master" ADD CONSTRAINT "airport_terminal_master_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airport_master"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_ride_details" ADD CONSTRAINT "airport_ride_details_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_ride_details" ADD CONSTRAINT "airport_ride_details_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airport_master"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "airport_ride_details" ADD CONSTRAINT "airport_ride_details_terminal_id_fkey" FOREIGN KEY ("terminal_id") REFERENCES "airport_terminal_master"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AirportRideStatusLog" ADD CONSTRAINT "AirportRideStatusLog_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_table" ADD CONSTRAINT "invoice_table_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_table" ADD CONSTRAINT "invoice_table_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passenger_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_table" ADD CONSTRAINT "invoice_table_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride_share_table" ADD CONSTRAINT "ride_share_table_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride_share_table" ADD CONSTRAINT "ride_share_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_alert_table" ADD CONSTRAINT "emergency_alert_table_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_alert_table" ADD CONSTRAINT "emergency_alert_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passenger_profile_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_rules" ADD CONSTRAINT "admin_rules_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "promo_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_invitor_id_fkey" FOREIGN KEY ("invitor_id") REFERENCES "passenger_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_invitee_id_fkey" FOREIGN KEY ("invitee_id") REFERENCES "passenger_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_payment_method_table" ADD CONSTRAINT "saved_payment_method_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_setting_table" ADD CONSTRAINT "user_setting_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reward_transaction_table" ADD CONSTRAINT "reward_transaction_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_entity_documents" ADD CONSTRAINT "admin_entity_documents_document_config_id_fkey" FOREIGN KEY ("document_config_id") REFERENCES "admin_document_configs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_document_verification_logs" ADD CONSTRAINT "admin_document_verification_logs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "admin_entity_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notification_campaigns" ADD CONSTRAINT "admin_notification_campaigns_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "admin_notification_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notification_recipients" ADD CONSTRAINT "admin_notification_recipients_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "admin_notification_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_geo_fence_zones" ADD CONSTRAINT "admin_geo_fence_zones_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_promo_usages" ADD CONSTRAINT "admin_promo_usages_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "promo_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_promo_usages" ADD CONSTRAINT "admin_promo_usages_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passenger_profile_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_promo_usages" ADD CONSTRAINT "admin_promo_usages_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_commission_rules" ADD CONSTRAINT "admin_commission_rules_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_commission_rules" ADD CONSTRAINT "admin_commission_rules_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_table"("vcid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_commission_rules" ADD CONSTRAINT "admin_commission_rules_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_surcharge_rules" ADD CONSTRAINT "admin_surcharge_rules_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_language_labels" ADD CONSTRAINT "admin_language_labels_language_id_fkey" FOREIGN KEY ("language_id") REFERENCES "admin_languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "booking_table"("bkid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "user_table"("uid") ON DELETE RESTRICT ON UPDATE CASCADE;
