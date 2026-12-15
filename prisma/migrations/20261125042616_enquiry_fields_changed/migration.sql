-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('INITIATED', 'RINGING', 'CONNECTED', 'REJECTED', 'BUSY', 'MISSED', 'CANCELLED', 'FAILED', 'ENDED');

-- CreateEnum
CREATE TYPE "RecordingStatus" AS ENUM ('NOT_RECORDED', 'UPLOADING', 'UPLOADED', 'FAILED');

-- AlterEnum
ALTER TYPE "TokenType" ADD VALUE 'WEBRTC_MINUTES';

-- AlterTable
ALTER TABLE "admin_settings" ADD COLUMN     "webrtc_cost_per_minute" DECIMAL(65,30) DEFAULT 0.50,
ADD COLUMN     "webrtc_free_minutes" INTEGER DEFAULT 100,
ADD COLUMN     "webrtc_limit_percentage" INTEGER DEFAULT 80;

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "city_from" TEXT,
ADD COLUMN     "city_to" TEXT;

-- AlterTable
ALTER TABLE "merchant_table" ADD COLUMN     "webrtc_minutes_allocated" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "webrtc_minutes_balance" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "call_logs" (
    "id" TEXT NOT NULL,
    "call_session_id" TEXT NOT NULL,
    "booking_id" TEXT NOT NULL,
    "caller_id" TEXT NOT NULL,
    "caller_role" "Role" NOT NULL,
    "receiver_id" TEXT NOT NULL,
    "receiver_role" "Role" NOT NULL,
    "status" "CallStatus" NOT NULL DEFAULT 'INITIATED',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "connected_at" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "billed_minutes" INTEGER DEFAULT 0,
    "call_cost" DECIMAL(65,30) DEFAULT 0.00,
    "is_free_tier" BOOLEAN DEFAULT true,
    "end_reason" TEXT,
    "recording_url" TEXT,
    "recording_path" TEXT,
    "recording_size" INTEGER,
    "recording_status" "RecordingStatus" NOT NULL DEFAULT 'NOT_RECORDED',
    "merchant_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "call_logs_call_session_id_key" ON "call_logs"("call_session_id");

-- CreateIndex
CREATE INDEX "call_logs_booking_id_idx" ON "call_logs"("booking_id");

-- CreateIndex
CREATE INDEX "call_logs_caller_id_idx" ON "call_logs"("caller_id");

-- CreateIndex
CREATE INDEX "call_logs_receiver_id_idx" ON "call_logs"("receiver_id");

-- CreateIndex
CREATE INDEX "call_logs_merchant_id_idx" ON "call_logs"("merchant_id");

-- AddForeignKey
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking_table"("bkid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_caller_id_fkey" FOREIGN KEY ("caller_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "user_table"("uid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_logs" ADD CONSTRAINT "call_logs_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_table"("merchant_id") ON DELETE CASCADE ON UPDATE CASCADE;
