import { defineConfig } from 'vite';
// Bundles the game for Node (tools/lab/run.mjs): ES modules with every dependency bundled in, dev hooks on.
export default defineConfig({
  mode: 'development',
  define: { 'import.meta.env.DEV': 'true' },
  build: { ssr: 'tools/lab/main.ts', outDir: 'tools/lab/dist', emptyOutDir: true, target: 'es2022', minify: false },
  ssr: { noExternal: true },
});
