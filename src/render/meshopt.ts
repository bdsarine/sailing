// @ts-nocheck
// Meshopt-compressed models (the packaged game ships them so; see tools/artifact/package.py). Babylon would fetch its
// decoder from its CDN, which the artifact's page may not reach: decode with a copy bundled into the game instead, on
// the page's own thread (it is quick: a few milliseconds a model).
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { MeshoptCompression } from '../babylon';
MeshoptCompression._Default = {
  async decodeGltfBufferAsync(source, count, stride, mode, filter) {
    await MeshoptDecoder.ready; const out = new Uint8Array(count * stride);
    MeshoptDecoder.decodeGltfBuffer(out, count, stride, source, mode, filter); return out; },
  dispose() {},
};
