-- CreateTable
CREATE TABLE "global_pricing" (
    "id" TEXT NOT NULL,
    "pricing_key" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "service_type_id" TEXT NOT NULL,
    "vehicle_category_id" TEXT NOT NULL,
    "pricing_config" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "effective_from" TIMESTAMP(3),
    "effective_to" TIMESTAMP(3),
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "global_pricing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "state_pricing" (
    "id" TEXT NOT NULL,
    "pricing_key" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "state_id" TEXT NOT NULL,
    "service_type_id" TEXT NOT NULL,
    "vehicle_category_id" TEXT NOT NULL,
    "pricing_config" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "effective_from" TIMESTAMP(3),
    "effective_to" TIMESTAMP(3),
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "state_pricing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "global_pricing_pricing_key_key" ON "global_pricing"("pricing_key");

-- CreateIndex
CREATE UNIQUE INDEX "global_pricing_unique_combo" ON "global_pricing"("country_id", "service_type_id", "vehicle_category_id");

-- CreateIndex
CREATE INDEX "global_pricing_country_id_idx" ON "global_pricing"("country_id");

-- CreateIndex
CREATE INDEX "global_pricing_service_type_id_idx" ON "global_pricing"("service_type_id");

-- CreateIndex
CREATE INDEX "global_pricing_vehicle_category_id_idx" ON "global_pricing"("vehicle_category_id");

-- CreateIndex
CREATE INDEX "global_pricing_is_active_idx" ON "global_pricing"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "state_pricing_pricing_key_key" ON "state_pricing"("pricing_key");

-- CreateIndex
CREATE UNIQUE INDEX "state_pricing_unique_combo" ON "state_pricing"("country_id", "state_id", "service_type_id", "vehicle_category_id");

-- CreateIndex
CREATE INDEX "state_pricing_country_id_idx" ON "state_pricing"("country_id");

-- CreateIndex
CREATE INDEX "state_pricing_state_id_idx" ON "state_pricing"("state_id");

-- CreateIndex
CREATE INDEX "state_pricing_service_type_id_idx" ON "state_pricing"("service_type_id");

-- CreateIndex
CREATE INDEX "state_pricing_vehicle_category_id_idx" ON "state_pricing"("vehicle_category_id");

-- CreateIndex
CREATE INDEX "state_pricing_is_active_idx" ON "state_pricing"("is_active");

-- AddForeignKey
ALTER TABLE "global_pricing" ADD CONSTRAINT "global_pricing_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "country_directory"("cid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "global_pricing" ADD CONSTRAINT "global_pricing_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_type_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "global_pricing" ADD CONSTRAINT "global_pricing_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_pricing" ADD CONSTRAINT "state_pricing_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "country_directory"("cid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_pricing" ADD CONSTRAINT "state_pricing_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "state_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_pricing" ADD CONSTRAINT "state_pricing_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_type_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_pricing" ADD CONSTRAINT "state_pricing_vehicle_category_id_fkey" FOREIGN KEY ("vehicle_category_id") REFERENCES "vehicle_category_master"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
