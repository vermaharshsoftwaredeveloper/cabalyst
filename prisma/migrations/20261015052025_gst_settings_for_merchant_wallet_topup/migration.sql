-- AlterTable
ALTER TABLE "merchant_wallet_transactions" ADD COLUMN     "gst_amount" DECIMAL(65,30) DEFAULT 0,
ADD COLUMN     "gst_percent" DECIMAL(65,30) DEFAULT 0,
ADD COLUMN     "total_charged" DECIMAL(65,30) DEFAULT 0;

-- AlterTable
ALTER TABLE "payment_transactions" ADD COLUMN     "gst_amount" DECIMAL(10,2) DEFAULT 0,
ADD COLUMN     "gst_percent" DECIMAL(5,2) DEFAULT 0;
