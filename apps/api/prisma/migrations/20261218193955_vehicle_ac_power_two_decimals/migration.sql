-- AlterTable
ALTER TABLE "Vehicle" ALTER COLUMN "maxAcKw" SET DATA TYPE DECIMAL(5,2);

-- Scooter chargers start around 250 W (hand-written; keep in sync with the shared schema).
ALTER TABLE "Vehicle" DROP CONSTRAINT "vehicle_max_ac_range";
ALTER TABLE "Vehicle" ADD CONSTRAINT "vehicle_max_ac_range" CHECK ("maxAcKw" BETWEEN 0.2 AND 50);
