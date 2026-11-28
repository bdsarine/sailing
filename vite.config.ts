import { defineConfig } from 'vite';

// base './' lets the built game run from any folder, including GitHub Pages (/sailing/).
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
});
