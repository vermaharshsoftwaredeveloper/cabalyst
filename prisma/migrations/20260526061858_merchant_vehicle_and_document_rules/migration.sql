-- CreateEnum
CREATE TYPE "MerchantDocumentTargetType" AS ENUM ('DRIVER', 'VEHICLE');

-- AlterTable
ALTER TABLE "vehicle" ADD COLUMN     "block_reason" TEXT,
ADD COLUMN     "blocked_at" TIMESTAMP(3),
ADD COLUMN     "is_blocked_by_merchant" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "merchant_id" TEXT,
ADD COLUMN     "unblocked_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "merchant_document_rules" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "target_type" "MerchantDocumentTargetType" NOT NULL,
    "vehicle_category_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_document_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_document_rule_items" (
    "id" TEXT NOT NULL,
    "rule_id" TEXT NOT NULL,
    "document_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "is_editable" BOOLEAN NOT NULL DEFAULT true,
    "expiry_required" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_document_rule_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "merchant_document_rules_merchant_id_idx" ON "merchant_document_rules"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_document_rules_target_type_idx" ON "merchant_document_rules"("target_type");

-- CreateIndex
CREATE INDEX "merchant_document_rules_is_active_idx" ON "merchant_document_rules"("is_active");

-- CreateIndex
CREATE INDEX "merchant_document_rule_items_rule_id_idx" ON "merchant_document_rule_items"("rule_id");

-- CreateIndex
CREATE INDEX "merchant_document_rule_items_document_key_idx" ON "merchant_document_rule_items"("document_key");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_document_rule_items_rule_id_document_key_key" ON "merchant_document_rule_items"("rule_id", "document_key");

-- CreateIndex
CREATE INDEX "vehicle_merchant_id_idx" ON "vehicle"("merchant_id");

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_document_rules" ADD CONSTRAINT "merchant_document_rules_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_document_rule_items" ADD CONSTRAINT "merchant_document_rule_items_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "merchant_document_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
