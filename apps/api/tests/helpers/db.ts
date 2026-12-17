import { prisma } from '../../src/lib/prisma';

/**
 * Empties every application table in the test database (keeps the migrations table).
 * Called before each test so tests never depend on each other's data.
 * One tagged statement (no `*Unsafe` raw SQL, PROJECT_CONTEXT §14); PostgreSQL quotes the names.
 */
export async function resetDatabase(): Promise<void> {
  await prisma.$executeRaw`
    DO $$
    DECLARE tables text;
    BEGIN
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
        INTO tables
        FROM pg_tables
        WHERE schemaname = 'public' AND tablename <> '_prisma_migrations';
      IF tables IS NOT NULL THEN
        EXECUTE 'TRUNCATE TABLE ' || tables || ' RESTART IDENTITY CASCADE';
      END IF;
    END $$;`;
}
