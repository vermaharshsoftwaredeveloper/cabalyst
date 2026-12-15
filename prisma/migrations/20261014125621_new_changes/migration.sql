-- CreateEnum
CREATE TYPE "MerchantCorsOriginType" AS ENUM ('MERCHANT_WEB', 'WEB_APP', 'DRIVER_WEB', 'LANDING_PAGE', 'OTHER');

-- AlterTable
ALTER TABLE "admin_settings" ADD COLUMN     "msg91_booking_template_id" TEXT,
ADD COLUMN     "msg91_otp_template_id" TEXT;

-- AlterTable
ALTER TABLE "merchant_cors_origins" ADD COLUMN     "type" "MerchantCorsOriginType" NOT NULL DEFAULT 'MERCHANT_WEB';

-- AlterTable
ALTER TABLE "merchant_settings" ADD COLUMN     "google_tab_manager_key" TEXT,
ADD COLUMN     "meta_pixel_code_key" TEXT;

-- CreateIndex
CREATE INDEX "merchant_cors_origins_type_idx" ON "merchant_cors_origins"("type");
