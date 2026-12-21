import { defineConfig } from 'vite';

// base './' lets the built game run from any folder, including GitHub Pages (/sailing/).
export default defineConfig(({ mode }) => ({
  // The benchmark is a local build. Never expose the lab hooks in the published game.
  define: mode === 'benchmark' ? { 'import.meta.env.DEV': 'true' } : {},
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
}));
