-- CreateEnum
CREATE TYPE "ChargerType" AS ENUM ('AC', 'DC');

-- CreateEnum
CREATE TYPE "PricingModel" AS ENUM ('PER_HOUR', 'PER_KWH');

-- CreateEnum
CREATE TYPE "BookingMode" AS ENUM ('INSTANT', 'REQUEST');

-- CreateEnum
CREATE TYPE "ChargerStatus" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED');

-- CreateTable
CREATE TABLE "HostProfile" (
    "userId" UUID NOT NULL,
    "displayName" VARCHAR(60) NOT NULL,
    "bio" VARCHAR(500),
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "verificationNote" VARCHAR(500),
    "verifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "HostProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Charger" (
    "id" UUID NOT NULL,
    "hostId" UUID NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "addressLine" VARCHAR(200) NOT NULL,
    "locality" VARCHAR(100) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "postalCode" VARCHAR(10) NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "approxLatitude" DECIMAL(9,6) NOT NULL,
    "approxLongitude" DECIMAL(9,6) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "chargerType" "ChargerType" NOT NULL,
    "powerKw" DECIMAL(5,1) NOT NULL,
    "connectorTypes" "ConnectorType"[],
    "pricingModel" "PricingModel" NOT NULL,
    "priceAmount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "bookingMode" "BookingMode" NOT NULL DEFAULT 'REQUEST',
    "minBookingMinutes" INTEGER NOT NULL DEFAULT 30,
    "maxBookingMinutes" INTEGER NOT NULL DEFAULT 480,
    "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "accessInstructions" VARCHAR(1000),
    "safetyInstructions" VARCHAR(1000),
    "status" "ChargerStatus" NOT NULL DEFAULT 'DRAFT',
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "hostConfirmedAvailableAt" TIMESTAMPTZ(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Charger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChargerImage" (
    "id" UUID NOT NULL,
    "chargerId" UUID NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "storageKey" VARCHAR(300) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChargerImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AvailabilityRule" (
    "id" UUID NOT NULL,
    "chargerId" UUID NOT NULL,
    "dayOfWeek" SMALLINT NOT NULL,
    "startMinute" SMALLINT NOT NULL,
    "endMinute" SMALLINT NOT NULL,

    CONSTRAINT "AvailabilityRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Charger_status_idx" ON "Charger"("status");

-- CreateIndex
CREATE INDEX "Charger_latitude_longitude_idx" ON "Charger"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "Charger_hostId_idx" ON "Charger"("hostId");

-- CreateIndex
CREATE INDEX "Charger_connectorTypes_idx" ON "Charger" USING GIN ("connectorTypes");

-- CreateIndex
CREATE INDEX "ChargerImage_chargerId_sortOrder_idx" ON "ChargerImage"("chargerId", "sortOrder");

-- CreateIndex
CREATE INDEX "AvailabilityRule_chargerId_dayOfWeek_idx" ON "AvailabilityRule"("chargerId", "dayOfWeek");

-- AddForeignKey
ALTER TABLE "HostProfile" ADD CONSTRAINT "HostProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Charger" ADD CONSTRAINT "Charger_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargerImage" ADD CONSTRAINT "ChargerImage_chargerId_fkey" FOREIGN KEY ("chargerId") REFERENCES "Charger"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvailabilityRule" ADD CONSTRAINT "AvailabilityRule_chargerId_fkey" FOREIGN KEY ("chargerId") REFERENCES "Charger"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma cannot express these): data integrity enforced by the database itself.
ALTER TABLE "Charger" ADD CONSTRAINT "charger_coordinates_range" CHECK (
  "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180
  AND "approxLatitude" BETWEEN -90 AND 90 AND "approxLongitude" BETWEEN -180 AND 180
);
ALTER TABLE "Charger" ADD CONSTRAINT "charger_power_positive" CHECK ("powerKw" > 0);
ALTER TABLE "Charger" ADD CONSTRAINT "charger_price_non_negative" CHECK ("priceAmount" >= 0);
ALTER TABLE "Charger" ADD CONSTRAINT "charger_booking_minutes" CHECK (
  "minBookingMinutes" > 0 AND "minBookingMinutes" <= "maxBookingMinutes"
);
ALTER TABLE "Charger" ADD CONSTRAINT "charger_has_connector" CHECK (
  "connectorTypes" IS NOT NULL AND cardinality("connectorTypes") >= 1
);
ALTER TABLE "Charger" ADD CONSTRAINT "charger_currency_code" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "AvailabilityRule" ADD CONSTRAINT "availability_rule_window" CHECK (
  "dayOfWeek" BETWEEN 0 AND 6 AND "startMinute" >= 0 AND "endMinute" <= 1440
  AND "startMinute" < "endMinute"
);
-- Windows of one charger on the same day never overlap (touching is fine: ranges are [start, end)).
-- btree_gist lets a GiST index combine equality on uuid/int with range overlap; Phase 5 uses it
-- for the booking double-booking guard as well.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "AvailabilityRule" ADD CONSTRAINT "availability_rule_no_overlap" EXCLUDE USING gist (
  "chargerId" WITH =,
  "dayOfWeek" WITH =,
  int4range("startMinute", "endMinute") WITH &&
);
