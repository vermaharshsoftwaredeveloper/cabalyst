-- AlterTable
ALTER TABLE "booking_table" ADD COLUMN     "merchant_id" TEXT;

-- CreateIndex
CREATE INDEX "booking_table_merchant_id_idx" ON "booking_table"("merchant_id");

-- AddForeignKey
ALTER TABLE "booking_table" ADD CONSTRAINT "booking_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE SET NULL ON UPDATE CASCADE;
