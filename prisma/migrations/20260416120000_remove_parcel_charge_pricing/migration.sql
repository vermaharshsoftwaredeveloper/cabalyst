-- Remove legacy parcel charge pricing from the database
DROP TABLE IF EXISTS "parcel_charge_config";
DROP TYPE IF EXISTS "ParcelChargeCode";
DROP TYPE IF EXISTS "ChargeCalculationType";
