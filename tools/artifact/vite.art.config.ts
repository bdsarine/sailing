import { defineConfig } from 'vite';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
// (this file is copied to the top of the repo to build: whichever copy of the repo that is, it builds that one)
const ROOT = dirname(fileURLToPath(import.meta.url));
// the artifact build: everything in one script, except the land battle, which loads when opened.
// The captains' debug overlay (?aidebug) is swapped for an empty stub: inlined into the single script it upsets the start-up order.
// Babylon's loader fetches its OpenPBR material (400 KB with its shaders) only for a model that asks for it, and none of ours does; in the
// single script it would come along all the same: left out.
const without = /[\\/](openpbrMaterial\.pure|openpbrMaterialLoadingAdapter)\.js$/;
const leaveOut = { name: 'leave-out', load(id) { return without.test(id) ? 'export {};' : null; } };
export default defineConfig({ root: ROOT, base: './', plugins: [leaveOut],
  resolve: { alias: [{ find: /^\.\/game\/aidebug$/, replacement: ROOT + '/tools/artifact/aidebug_stub.ts' }] },
  build: { target: 'es2022', chunkSizeWarningLimit: 99000, outDir: '/tmp/artdist', emptyOutDir: true,
    rollupOptions: { output: { inlineDynamicImports: true } } } });
