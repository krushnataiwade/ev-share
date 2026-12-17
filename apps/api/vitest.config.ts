import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

// Locally the URLs come from apps/api/.env; in CI they are set as environment variables.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const testDatabaseUrl = process.env.DATABASE_URL_TEST;
if (!testDatabaseUrl) {
  throw new Error(
    'DATABASE_URL_TEST must be set to run the API tests (see apps/api/.env.example).',
  );
}
if (testDatabaseUrl === process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL_TEST must point to a different database than DATABASE_URL.');
}

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    // Integration tests run against a real PostgreSQL test database (PROJECT_CONTEXT §15).
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: testDatabaseUrl,
      WEB_ORIGIN: 'http://localhost:5173',
      JWT_ACCESS_SECRET: 'test-only-secret-that-is-long-enough-1234567890',
      // Fast hashing in tests only; production enforces >= 12.
      BCRYPT_COST: '4',
      // Off by default; the rate-limit tests turn it on for their own app instance.
      RATE_LIMIT_ENABLED: 'false',
      // Photos written by tests go to a throwaway folder, never into the dev uploads.
      UPLOAD_DIR: join(tmpdir(), 'ev-share-test-uploads'),
    },
    globalSetup: ['tests/globalSetup.ts'],
    // Test files share one database, so they run one at a time.
    fileParallelism: false,
  },
});
