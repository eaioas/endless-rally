import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so the game works from any folder, including a GitHub Pages project address.
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  // Some tests drive for minutes of game time; the server that builds the site is several times slower than a laptop.
  test: { testTimeout: 40_000 },
});
