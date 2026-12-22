-- Load Guard is on with all four values or off with none (hand-written; Prisma has no CHECK).
ALTER TABLE "Charger" ADD CONSTRAINT "Charger_load_guard_complete" CHECK (
  ("sanctionedLoadKw" IS NULL AND "homePeakKw" IS NULL AND "busyStartMinute" IS NULL AND "busyEndMinute" IS NULL)
  OR ("sanctionedLoadKw" IS NOT NULL AND "homePeakKw" IS NOT NULL AND "busyStartMinute" IS NOT NULL AND "busyEndMinute" IS NOT NULL)
);
