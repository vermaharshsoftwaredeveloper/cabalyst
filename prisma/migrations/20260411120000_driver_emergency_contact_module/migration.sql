CREATE TABLE "driver_emergency_contact_table" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT,
    "country_code" TEXT,
    "phone_no" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_emergency_contact_table_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "driver_emergency_contact_table_driver_id_idx" ON "driver_emergency_contact_table"("driver_id");
CREATE INDEX "driver_emergency_contact_table_driver_id_is_active_idx" ON "driver_emergency_contact_table"("driver_id", "is_active");

ALTER TABLE "driver_emergency_contact_table"
ADD CONSTRAINT "driver_emergency_contact_table_driver_id_fkey"
FOREIGN KEY ("driver_id") REFERENCES "driver_profile_table"("uid")
ON DELETE CASCADE
ON UPDATE CASCADE;

ALTER TYPE "EmergencyAlertType" ADD VALUE IF NOT EXISTS 'SOS';
