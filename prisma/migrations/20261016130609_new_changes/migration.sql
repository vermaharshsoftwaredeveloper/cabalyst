/*
  Warnings:

  - A unique constraint covering the columns `[display_id]` on the table `merchant_table` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "merchant_settings" ADD COLUMN     "gst_percentage" DECIMAL(65,30) DEFAULT 0,
ADD COLUMN     "is_gst_applicable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "merchant_table" ADD COLUMN     "display_id" TEXT,
ADD COLUMN     "pan_no" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "merchant_table_display_id_key" ON "merchant_table"("display_id");
