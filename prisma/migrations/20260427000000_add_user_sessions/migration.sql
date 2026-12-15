-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'REPLACED', 'SIGNED_OUT', 'EXPIRED');

-- AlterTable
ALTER TABLE "user_table" ADD COLUMN "active_session_id" TEXT;

-- CreateTable
CREATE TABLE "user_session_table" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "device_id" TEXT,
    "device_name" TEXT,
    "platform" TEXT,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "fcm_token" TEXT,
    "replaced_by_session_id" TEXT,
    "revoked_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_seen_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_session_table_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_session_table_user_id_status_idx" ON "user_session_table"("user_id", "status");

-- CreateIndex
CREATE INDEX "user_session_table_expires_at_idx" ON "user_session_table"("expires_at");

-- AddForeignKey
ALTER TABLE "user_session_table" ADD CONSTRAINT "user_session_table_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;
