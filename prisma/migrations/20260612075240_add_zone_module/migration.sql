-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateTable
CREATE TABLE "ServiceZone" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "surgeMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "basePrice" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "boundary" geometry(Polygon, 4326) NOT NULL,
    "metadata" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cityId" TEXT,

    CONSTRAINT "ServiceZone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "location_zone_idx" ON "ServiceZone" USING GIST ("boundary");

-- CreateIndex
CREATE INDEX "ServiceZone_cityId_idx" ON "ServiceZone"("cityId");

-- AddForeignKey
ALTER TABLE "ServiceZone" ADD CONSTRAINT "ServiceZone_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "city_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "pricing_rule_unique_combo" RENAME TO "pricing_rule_merchant_id_country_id_state_id_city_id_servic_key";
