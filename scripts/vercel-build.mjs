// Builds EV Share for Vercel in its Build Output API format (.vercel/output), so web and API
// are served from one address (same-site cookies, no CORS) and nothing depends on Vercel
// guessing how to compile a TypeScript monorepo.
//
//   node scripts/vercel-build.mjs              build only
//   node scripts/vercel-build.mjs --migrate    also apply database migrations (Vercel builds)
//
// Output:
//   static/              the web app (apps/web/dist)
//   functions/api.func/  the API bundled into one ES module, plus sharp's native files
//   config.json          routes: files first, /api/* to the API, everything else to the app
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeFileTrace } from '@vercel/nft';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.vercel', 'output');
const funcDir = join(out, 'functions', 'api.func');
const run = (command, env = {}, cwd = root) =>
  execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
const step = (text) => console.log(`\n▶ ${text}`);

rmSync(out, { recursive: true, force: true });

// Newer npm versions may skip dependency install scripts, so generate the client explicitly.
step('Prisma client');
run('npx prisma generate', {}, join(root, 'apps/api'));

if (process.argv.includes('--migrate')) {
  step('Database migrations');
  // Migrations need a direct connection; Neon's pooled URL is for the running app.
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  run('npx prisma migrate deploy', { DATABASE_URL: url }, join(root, 'apps/api'));
}

step('Web app');
run('npm run build -w @ev-share/web', { VITE_API_URL: '' });
cpSync(join(root, 'apps/web/dist'), join(out, 'static'), { recursive: true });

step('API bundle');
mkdirSync(funcDir, { recursive: true });
const entry = join(funcDir, 'index.mjs');
await build({
  entryPoints: [join(root, 'apps/api/src/vercel.ts')],
  outfile: entry,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // sharp has native binaries: it is copied next to the bundle below. pg-native is optional.
  external: ['sharp', 'pg-native'],
  // CommonJS packages inside an ES module bundle still call require().
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'warning',
  legalComments: 'none',
});

step('Native files for sharp');
const { fileList } = await nodeFileTrace([entry], { base: root });
let copied = 0;
for (const file of fileList) {
  if (!file.startsWith('node_modules')) continue;
  const target = join(funcDir, file);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(root, file), target, { dereference: true, recursive: true });
  copied++;
}
console.log(`  ${copied} files`);

writeFileSync(
  join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      maxDuration: 60,
    },
    null,
    2,
  ),
);

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // The camera is not used by the web app (hosts scan QR codes with their phone camera app).
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
};

writeFileSync(
  join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '/sw.js', headers: { 'Cache-Control': 'no-cache' }, continue: true },
        {
          src: '/assets/(.*)',
          headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { src: '/(.*)', headers: securityHeaders, continue: true },
        { handle: 'filesystem' },
        { src: '/api/(.*)', dest: '/api' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);

step('Done: .vercel/output');
