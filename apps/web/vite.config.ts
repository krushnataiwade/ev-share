import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    // The entry chunk is the framework core (React DOM, React Router, TanStack Query, Radix):
    // ~520 kB minified / ~165 kB gzip. Feature pages are lazy routes and stay out of it.
    // Raise this only together with a look at what grew.
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 5173,
    strictPort: true,
    // In development the browser talks to Vite only; Vite forwards API calls, so no CORS
    // or cross-site cookie issues locally.
    proxy: { '/api': 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
