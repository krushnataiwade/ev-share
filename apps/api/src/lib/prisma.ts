import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env';
import { PrismaClient } from '../generated/prisma/client';

/**
 * The single Prisma client for this process (Prisma 7 + node-postgres driver adapter).
 *
 * Sessions run in UTC: the adapter sends timestamps without an offset, so a server whose
 * default time zone is e.g. Asia/Kolkata would store every instant 5 h 30 min early, and
 * comparisons with the database clock (`now()`) would be wrong.
 */
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: '-c TimeZone=UTC' }),
});
