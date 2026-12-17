import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

/** Brings the test database up to the latest migration before any test file runs. */
export default function setup(): void {
  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST },
    stdio: 'pipe',
  });
}
