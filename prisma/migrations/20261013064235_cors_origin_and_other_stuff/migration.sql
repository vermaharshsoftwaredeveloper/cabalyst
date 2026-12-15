-- AlterTable
ALTER TABLE "admin_settings" ADD COLUMN     "google_maps_limit_percentage" INTEGER,
ADD COLUMN     "msg91_limit_percentage" INTEGER;

-- CreateTable
CREATE TABLE "merchant_cors_origins" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_cors_origins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "merchant_cors_origins_merchant_id_idx" ON "merchant_cors_origins"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_cors_origins_origin_idx" ON "merchant_cors_origins"("origin");

-- CreateIndex
CREATE INDEX "merchant_cors_origins_is_active_idx" ON "merchant_cors_origins"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_cors_origins_merchant_id_origin_key" ON "merchant_cors_origins"("merchant_id", "origin");

-- AddForeignKey
ALTER TABLE "merchant_cors_origins" ADD CONSTRAINT "merchant_cors_origins_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;
