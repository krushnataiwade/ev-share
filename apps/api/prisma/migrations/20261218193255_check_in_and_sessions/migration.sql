-- CreateEnum
CREATE TYPE "ChargingMode" AS ENUM ('SIMULATED', 'HARDWARE');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "SessionEndReason" AS ENUM ('USER_STOPPED', 'TARGET_REACHED', 'BOOKING_ENDED', 'CHECKED_OUT');

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('SIMULATED', 'ESTIMATED', 'HOST_REPORTED', 'DEMO');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_CHECKED_IN';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "checkInAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "checkInCodeHash" VARCHAR(64),
ADD COLUMN     "checkInTokenHash" VARCHAR(64);

-- CreateTable
CREATE TABLE "ChargingSession" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "mode" "ChargingMode" NOT NULL DEFAULT 'SIMULATED',
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "endReason" "SessionEndReason",
    "assumedPowerKw" DECIMAL(6,2) NOT NULL,
    "efficiency" DECIMAL(3,2) NOT NULL,
    "batteryCapacityKwh" DECIMAL(5,1),
    "startSocPct" SMALLINT,
    "targetSocPct" SMALLINT,
    "simulationSpeed" SMALLINT NOT NULL,
    "finalEnergyToBatteryKwh" DECIMAL(8,3),
    "finalEnergyFromGridKwh" DECIMAL(8,3),
    "finalAmount" INTEGER,
    "dataSource" "DataSource" NOT NULL DEFAULT 'SIMULATED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ChargingSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChargingSession_bookingId_key" ON "ChargingSession"("bookingId");

-- CreateIndex
CREATE INDEX "ChargingSession_status_idx" ON "ChargingSession"("status");

-- AddForeignKey
ALTER TABLE "ChargingSession" ADD CONSTRAINT "ChargingSession_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written checks (Prisma cannot express them). Keep in sync with the shared schemas.
ALTER TABLE "Booking" ADD CONSTRAINT booking_check_in_attempts CHECK ("checkInAttempts" >= 0);

ALTER TABLE "ChargingSession" ADD CONSTRAINT charging_session_values CHECK (
  "assumedPowerKw" > 0
  AND "efficiency" > 0 AND "efficiency" <= 1
  AND "simulationSpeed" IN (1, 10, 60)
);

-- Battery levels come together, within 0–100 %, target above start.
ALTER TABLE "ChargingSession" ADD CONSTRAINT charging_session_battery CHECK (
  ("batteryCapacityKwh" IS NULL AND "startSocPct" IS NULL AND "targetSocPct" IS NULL)
  OR ("batteryCapacityKwh" > 0 AND "startSocPct" >= 0 AND "targetSocPct" <= 100
      AND "targetSocPct" > "startSocPct")
);

-- An ended session has its end time, reason and frozen results; an active one has none.
ALTER TABLE "ChargingSession" ADD CONSTRAINT charging_session_ended CHECK (
  ("status" = 'ACTIVE' AND "endedAt" IS NULL AND "endReason" IS NULL AND "finalAmount" IS NULL)
  OR ("status" = 'ENDED' AND "endedAt" IS NOT NULL AND "endReason" IS NOT NULL
      AND "finalEnergyToBatteryKwh" IS NOT NULL AND "finalEnergyFromGridKwh" IS NOT NULL
      AND "finalAmount" IS NOT NULL AND "endedAt" >= "startedAt")
);
