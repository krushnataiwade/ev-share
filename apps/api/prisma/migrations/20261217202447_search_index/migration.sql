-- DropIndex
DROP INDEX "Charger_latitude_longitude_idx";

-- CreateIndex
CREATE INDEX "Charger_status_approxLatitude_approxLongitude_idx" ON "Charger"("status", "approxLatitude", "approxLongitude");
