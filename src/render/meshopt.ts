// @ts-nocheck
// Meshopt-compressed models (the packaged game ships them so; see tools/artifact/package.py). Babylon would fetch its
// decoder from its CDN, which the artifact's page may not reach: decode with a copy bundled into the game instead, on
// the page's own thread (it is quick: a few milliseconds a model). The decoder is WebAssembly, which a page may not allow: then the
// library's plain one does it, to the same bytes, in a tenth of a second for the largest (?nowasm in the address tries it).
import { MeshoptDecoder as quick } from 'meshoptimizer/decoder';
import { MeshoptDecoder as plain } from '../../node_modules/meshoptimizer/meshopt_decoder_reference.js';
import { MeshoptCompression } from '../babylon';
const pick = /[?&]nowasm\b/.test(globalThis.location?.search || '') || !quick.supported ? Promise.resolve(plain) : quick.ready.then(() => quick, () => plain);
MeshoptCompression._Default = {
  async decodeGltfBufferAsync(source, count, stride, mode, filter) {
    const decoder = await pick, out = new Uint8Array(count * stride);
    decoder.decodeGltfBuffer(out, count, stride, source, mode, filter); return out; },
  dispose() {},
};
