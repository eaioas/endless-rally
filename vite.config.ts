import { defineConfig } from 'vite';

// Relative paths, so the game works from any folder, including a GitHub Pages project address.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1200 } });
