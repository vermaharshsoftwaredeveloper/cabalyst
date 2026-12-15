-- CreateTable
CREATE TABLE "recent_address_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "address" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recent_address_table_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recent_address_table_user_id_idx" ON "recent_address_table"("user_id");

-- CreateIndex
CREATE INDEX "recent_address_table_created_at_idx" ON "recent_address_table"("created_at");

-- AddForeignKey
ALTER TABLE "recent_address_table" ADD CONSTRAINT "recent_address_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;
