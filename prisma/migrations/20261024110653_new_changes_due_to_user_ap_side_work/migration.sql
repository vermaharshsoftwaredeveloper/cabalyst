-- AlterTable
ALTER TABLE "booking_table" ADD COLUMN     "chat_history" JSONB DEFAULT '[]';

-- AlterTable
ALTER TABLE "saved_payment_method_table" ADD COLUMN     "expiry_month" INTEGER,
ADD COLUMN     "expiry_year" INTEGER,
ADD COLUMN     "gateway_code" TEXT,
ADD COLUMN     "gateway_customer_id" TEXT,
ADD COLUMN     "gateway_token_id" TEXT,
ADD COLUMN     "merchant_id" TEXT,
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "nickname" TEXT;

-- CreateIndex
CREATE INDEX "saved_payment_method_table_merchant_id_idx" ON "saved_payment_method_table"("merchant_id");

-- CreateIndex
CREATE INDEX "saved_payment_method_table_gateway_code_idx" ON "saved_payment_method_table"("gateway_code");

-- AddForeignKey
ALTER TABLE "saved_payment_method_table" ADD CONSTRAINT "saved_payment_method_table_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE SET NULL ON UPDATE CASCADE;
