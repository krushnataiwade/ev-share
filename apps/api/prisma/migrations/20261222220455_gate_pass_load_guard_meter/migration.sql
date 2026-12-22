-- CreateEnum
CREATE TYPE "MeterKind" AS ENUM ('START', 'END');

-- CreateEnum
CREATE TYPE "MeterReadBy" AS ENUM ('AI', 'PERSON');

-- AlterTable
ALTER TABLE "Charger" ADD COLUMN     "busyEndMinute" SMALLINT,
ADD COLUMN     "busyStartMinute" SMALLINT,
ADD COLUMN     "homePeakKw" DECIMAL(4,1),
ADD COLUMN     "sanctionedLoadKw" DECIMAL(4,1);

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "registrationNumber" VARCHAR(15);

-- CreateTable
CREATE TABLE "MeterReading" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "kind" "MeterKind" NOT NULL,
    "valueKwh" DECIMAL(9,2),
    "aiValueKwh" DECIMAL(9,2),
    "aiNote" VARCHAR(200),
    "readBy" "MeterReadBy" NOT NULL,
    "photoUrl" VARCHAR(500) NOT NULL,
    "storageKey" VARCHAR(300) NOT NULL,
    "takenById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MeterReading_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MeterReading_bookingId_kind_key" ON "MeterReading"("bookingId", "kind");

-- AddForeignKey
ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_takenById_fkey" FOREIGN KEY ("takenById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
