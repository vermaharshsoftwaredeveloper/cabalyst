-- CreateTable
CREATE TABLE "driver_documents" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "document_config_id" TEXT NOT NULL,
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

    CONSTRAINT "driver_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_document_review_logs" (
    "id" TEXT NOT NULL,
    "driver_document_id" TEXT NOT NULL,
    "old_status" "AdminDocumentStatus",
    "new_status" "AdminDocumentStatus" NOT NULL,
    "action_by" TEXT,
    "remarks" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_document_review_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "driver_documents_driver_id_document_config_id_key" ON "driver_documents"("driver_id", "document_config_id");

-- CreateIndex
CREATE INDEX "driver_documents_driver_id_idx" ON "driver_documents"("driver_id");

-- CreateIndex
CREATE INDEX "driver_documents_document_config_id_idx" ON "driver_documents"("document_config_id");

-- CreateIndex
CREATE INDEX "driver_documents_status_idx" ON "driver_documents"("status");

-- CreateIndex
CREATE INDEX "driver_document_review_logs_driver_document_id_idx" ON "driver_document_review_logs"("driver_document_id");

-- CreateIndex
CREATE INDEX "driver_document_review_logs_new_status_idx" ON "driver_document_review_logs"("new_status");

-- AddForeignKey
ALTER TABLE "driver_documents" ADD CONSTRAINT "driver_documents_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_documents" ADD CONSTRAINT "driver_documents_document_config_id_fkey" FOREIGN KEY ("document_config_id") REFERENCES "admin_document_configs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_document_review_logs" ADD CONSTRAINT "driver_document_review_logs_driver_document_id_fkey" FOREIGN KEY ("driver_document_id") REFERENCES "driver_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
