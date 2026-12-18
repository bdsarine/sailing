import { defineConfig } from 'vite';
// the artifact build: everything in one script, except the land battle, which loads when opened.
// The captains' debug overlay (?aidebug) is swapped for an empty stub: inlined into the single script it upsets the start-up order.
export default defineConfig({ root: '/home/claude/sailing', base: './',
  resolve: { alias: [{ find: /^\.\/game\/aidebug$/, replacement: '/home/claude/sailing/tools/artifact/aidebug_stub.ts' }] },
  build: { target: 'es2022', chunkSizeWarningLimit: 99000, outDir: '/tmp/artdist', emptyOutDir: true,
    rollupOptions: { output: { inlineDynamicImports: true } } } });
