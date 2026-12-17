-- CreateEnum
CREATE TYPE "ConnectorType" AS ENUM ('TYPE_2', 'CCS2', 'CHADEMO', 'GB_T', 'BHARAT_AC001', 'BHARAT_DC001', 'IEC_60309', 'DOMESTIC_15A_SOCKET');

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "familyId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "replacedById" UUID,
    "userAgent" VARCHAR(255),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "nickname" VARCHAR(50) NOT NULL,
    "make" VARCHAR(50),
    "model" VARCHAR(50),
    "batteryCapacityKwh" DECIMAL(5,1) NOT NULL,
    "maxAcKw" DECIMAL(4,1) NOT NULL,
    "maxDcKw" DECIMAL(5,1),
    "connectorTypes" "ConnectorType"[],
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- CreateIndex
CREATE INDEX "Vehicle_userId_idx" ON "Vehicle"("userId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma cannot express these): data integrity enforced by the database itself.
ALTER TABLE "Vehicle" ADD CONSTRAINT "vehicle_battery_range" CHECK ("batteryCapacityKwh" BETWEEN 1 AND 250);
ALTER TABLE "Vehicle" ADD CONSTRAINT "vehicle_max_ac_range" CHECK ("maxAcKw" BETWEEN 0.5 AND 50);
ALTER TABLE "Vehicle" ADD CONSTRAINT "vehicle_max_dc_range" CHECK ("maxDcKw" IS NULL OR "maxDcKw" BETWEEN 1 AND 400);
ALTER TABLE "Vehicle" ADD CONSTRAINT "vehicle_has_connector" CHECK (cardinality("connectorTypes") >= 1);
-- A user has at most one default vehicle.
CREATE UNIQUE INDEX "vehicle_one_default_per_user" ON "Vehicle"("userId") WHERE "isDefault";
