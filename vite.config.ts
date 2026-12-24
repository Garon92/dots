import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import { g92NotFoundPage, g92Pwa, g92Renew } from './src/kit/pwa.ts';

export default defineConfig({
  base: '/dots/',
  server: { port: 5178, strictPort: true },
  preview: { port: 5178, strictPort: true },
  build: { target: 'es2022', sourcemap: false },
  worker: { format: 'es' },
  plugins: [VitePWA(g92Pwa('dots', { themeColor: '#050b10', backgroundColor: '#050b10', maxFileSizeMB: 3, renew: true })), g92Renew(), g92NotFoundPage('dots')],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // the build server is much slower than a computer on a desk
    testTimeout: 60_000,
  },
});
