import { Prisma } from '../generated/prisma/client';

/**
 * The PostgreSQL error code behind a Prisma error. With the pg driver adapter, database errors
 * Prisma has no code for arrive as `meta.driverAdapterError.cause.originalCode`.
 */
function postgresCode(err: unknown): string | undefined {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return undefined;
  const adapterError = err.meta?.driverAdapterError;
  if (typeof adapterError !== 'object' || adapterError === null) return undefined;
  const cause = (adapterError as { cause?: { originalCode?: unknown } }).cause;
  return typeof cause?.originalCode === 'string' ? cause.originalCode : undefined;
}

/** An exclusion constraint refused the row (SQLSTATE 23P01), e.g. `booking_no_overlap`. */
export const isExclusionViolation = (err: unknown) => postgresCode(err) === '23P01';

/** A unique constraint refused the row (Prisma P2002). */
export const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
