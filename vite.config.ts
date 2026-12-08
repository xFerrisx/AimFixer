import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs keep the same build working at the site root locally,
  // under /AimFixer/ on GitHub Pages, and from any static subdirectory.
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
