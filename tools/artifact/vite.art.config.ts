import { defineConfig } from 'vite';
// the artifact build: everything in one script, except the land battle, which loads when opened
export default defineConfig({ root: '/home/claude/sailing', base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 99000, outDir: '/tmp/artdist', emptyOutDir: true,
    rollupOptions: { output: { inlineDynamicImports: true } } } });
