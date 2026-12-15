-- Merchant-owned info pages table
CREATE TABLE "merchant_info_pages" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_info_pages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "merchant_info_pages_merchant_id_slug_key" ON "merchant_info_pages"("merchant_id", "slug");
CREATE INDEX "merchant_info_pages_merchant_id_idx" ON "merchant_info_pages"("merchant_id");
CREATE INDEX "merchant_info_pages_slug_idx" ON "merchant_info_pages"("slug");
CREATE INDEX "merchant_info_pages_is_published_idx" ON "merchant_info_pages"("is_published");

ALTER TABLE "merchant_info_pages" ADD CONSTRAINT "merchant_info_pages_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;
