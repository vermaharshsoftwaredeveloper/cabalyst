-- AlterTable
ALTER TABLE "merchant_document_rule_items" ADD COLUMN     "back_image_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "document_number_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "front_image_required" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "merchant_driver_documents" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "rule_id" TEXT NOT NULL,
    "rule_item_id" TEXT NOT NULL,
    "document_number" TEXT,
    "front_image_url" TEXT,
    "back_image_url" TEXT,
    "expiry_date" DATE,
    "status" "AdminDocumentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_driver_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_driver_document_review_logs" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "old_status" "AdminDocumentStatus",
    "new_status" "AdminDocumentStatus" NOT NULL,
    "action_by" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_driver_document_review_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_vehicle_documents" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "rule_id" TEXT NOT NULL,
    "rule_item_id" TEXT NOT NULL,
    "document_number" TEXT,
    "front_image_url" TEXT,
    "back_image_url" TEXT,
    "expiry_date" DATE,
    "status" "AdminDocumentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_vehicle_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_vehicle_document_review_logs" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "old_status" "AdminDocumentStatus",
    "new_status" "AdminDocumentStatus" NOT NULL,
    "action_by" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_vehicle_document_review_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "merchant_driver_documents_merchant_id_idx" ON "merchant_driver_documents"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_driver_documents_driver_id_idx" ON "merchant_driver_documents"("driver_id");

-- CreateIndex
CREATE INDEX "merchant_driver_documents_rule_id_idx" ON "merchant_driver_documents"("rule_id");

-- CreateIndex
CREATE INDEX "merchant_driver_documents_rule_item_id_idx" ON "merchant_driver_documents"("rule_item_id");

-- CreateIndex
CREATE INDEX "merchant_driver_documents_status_idx" ON "merchant_driver_documents"("status");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_driver_documents_driver_id_rule_item_id_key" ON "merchant_driver_documents"("driver_id", "rule_item_id");

-- CreateIndex
CREATE INDEX "merchant_driver_document_review_logs_document_id_idx" ON "merchant_driver_document_review_logs"("document_id");

-- CreateIndex
CREATE INDEX "merchant_driver_document_review_logs_new_status_idx" ON "merchant_driver_document_review_logs"("new_status");

-- CreateIndex
CREATE INDEX "merchant_vehicle_documents_merchant_id_idx" ON "merchant_vehicle_documents"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_vehicle_documents_vehicle_id_idx" ON "merchant_vehicle_documents"("vehicle_id");

-- CreateIndex
CREATE INDEX "merchant_vehicle_documents_rule_id_idx" ON "merchant_vehicle_documents"("rule_id");

-- CreateIndex
CREATE INDEX "merchant_vehicle_documents_rule_item_id_idx" ON "merchant_vehicle_documents"("rule_item_id");

-- CreateIndex
CREATE INDEX "merchant_vehicle_documents_status_idx" ON "merchant_vehicle_documents"("status");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_vehicle_documents_vehicle_id_rule_item_id_key" ON "merchant_vehicle_documents"("vehicle_id", "rule_item_id");

-- CreateIndex
CREATE INDEX "merchant_vehicle_document_review_logs_document_id_idx" ON "merchant_vehicle_document_review_logs"("document_id");

-- CreateIndex
CREATE INDEX "merchant_vehicle_document_review_logs_new_status_idx" ON "merchant_vehicle_document_review_logs"("new_status");

-- AddForeignKey
ALTER TABLE "merchant_driver_documents" ADD CONSTRAINT "merchant_driver_documents_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_driver_documents" ADD CONSTRAINT "merchant_driver_documents_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_driver_documents" ADD CONSTRAINT "merchant_driver_documents_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "merchant_document_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_driver_documents" ADD CONSTRAINT "merchant_driver_documents_rule_item_id_fkey" FOREIGN KEY ("rule_item_id") REFERENCES "merchant_document_rule_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_driver_document_review_logs" ADD CONSTRAINT "merchant_driver_document_review_logs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "merchant_driver_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_vehicle_documents" ADD CONSTRAINT "merchant_vehicle_documents_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_vehicle_documents" ADD CONSTRAINT "merchant_vehicle_documents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("vhid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_vehicle_documents" ADD CONSTRAINT "merchant_vehicle_documents_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "merchant_document_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_vehicle_documents" ADD CONSTRAINT "merchant_vehicle_documents_rule_item_id_fkey" FOREIGN KEY ("rule_item_id") REFERENCES "merchant_document_rule_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_vehicle_document_review_logs" ADD CONSTRAINT "merchant_vehicle_document_review_logs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "merchant_vehicle_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
