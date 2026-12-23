// What the built game downloads, made smaller without changing a single value in it (vite.config.ts runs this on the finished build):
//  - models (*.glb): every list of points, triangles and movements packed with meshopt, which the game unpacks as it loads them
//    (src/render/meshopt.ts). Nothing is rounded: check() unpacks each one again and compares it with the original.
//  - pictures (textures/*.png): as lossless WebP, the same pixels in fewer bytes.
// The files in public/ stay as the tools make them; `npm run dev` serves those.
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptDecoder } from 'meshoptimizer/decoder';

const EXT = 'EXT_meshopt_compression', SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const four = n => (n + 3) & ~3;
function read(glb) { const n = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8', 20, 20 + n)); return [json, glb.subarray(28 + n, 28 + n + glb.readUInt32LE(20 + n))]; }
function write(json, bin) {
  const j = Buffer.from(JSON.stringify(json)), a = Buffer.alloc(four(j.length), 32), b = Buffer.alloc(four(bin.length)); j.copy(a); bin.copy(b);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + a.length + b.length, 8); head.writeUInt32LE(a.length, 12); head.write('JSON', 16);
  mid.writeUInt32LE(b.length, 0); mid.write('BIN\0', 4); return Buffer.concat([head, a, mid, b]); }
/** An accessor's values, one after the other, each starting on a multiple of four bytes (triangles: closed up). */
function values(json, bin, a, tri) {
  const v = json.bufferViews[a.bufferView], one = SIZE[a.componentType] * WIDE[a.type], step = v.byteStride || one, out = tri ? one : four(one), at = (v.byteOffset || 0) + (a.byteOffset || 0);
  const d = new Uint8Array(a.count * out); for (let i = 0; i < a.count; i++) d.set(bin.subarray(at + i * step, at + i * step + one), i * out); return [d, out]; }

/** The model packed; the same buffer back if it is packed already, or has anything in it this does not know. */
export async function packModel(glb) {
  await MeshoptEncoder.ready; const [json, bin] = read(glb);
  if (json.buffers?.length !== 1 || json.extensionsUsed?.includes(EXT) || json.accessors.some(a => a.sparse || a.bufferView === undefined)) return glb;
  const tris = new Set(json.meshes.flatMap(m => m.primitives).filter(p => (p.mode ?? 4) === 4 && p.indices !== undefined).map(p => p.indices));
  const views = [], bits = []; let at = 0, whole = 0;
  const put = b => { const from = at; bits.push(b, Buffer.alloc(four(b.length) - b.length)); at += four(b.length); return from; };
  json.accessors.forEach((a, i) => { const tri = tris.has(i) && a.count % 3 === 0 && SIZE[a.componentType] > 1, [d, step] = values(json, bin, a, tri), mode = tri ? 'TRIANGLES' : 'ATTRIBUTES';
    // (the newer of meshopt's two ways of writing points: smaller, and the game's own reader knows both)
    const e = MeshoptEncoder.encodeGltfBuffer(d, a.count, step, mode, 1), v = json.bufferViews[a.bufferView];
    a.bufferView = views.length; delete a.byteOffset;
    views.push({ buffer: 1, byteOffset: whole, byteLength: d.length, ...(v.byteStride || !tri && step !== SIZE[a.componentType] * WIDE[a.type] ? { byteStride: step } : {}), ...(v.target ? { target: v.target } : {}),
      extensions: { [EXT]: { buffer: 0, byteOffset: put(Buffer.from(e)), byteLength: e.length, byteStride: step, count: a.count, mode } } }); whole += four(d.length); });
  for (const im of json.images || []) if (im.bufferView !== undefined) { const v = json.bufferViews[im.bufferView], b = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
    im.bufferView = views.length; views.push({ buffer: 0, byteOffset: put(b), byteLength: b.length }); }
  json.bufferViews = views; json.buffers = [{ byteLength: at }, { byteLength: whole, extensions: { [EXT]: { fallback: true } } }];
  for (const k of ['extensionsUsed', 'extensionsRequired']) json[k] = [...(json[k] || []), EXT];
  const out = write(json, Buffer.concat(bits)); await check(glb, out); return out.length < glb.length ? out : glb;
}
/** Every value of the packed model against the original's. */
async function check(was, now) {
  await MeshoptDecoder.ready; const [j0, b0] = read(was), [j1, b1] = read(now);
  j1.accessors.forEach((a, i) => { const v = j1.bufferViews[a.bufferView], c = v.extensions[EXT], out = new Uint8Array(c.count * c.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, c.count, c.byteStride, b1.subarray(c.byteOffset, c.byteOffset + c.byteLength), c.mode);
    if (c.mode === 'TRIANGLES') { // (a triangle may come back starting at another of its corners: it is the same triangle)
      const A = SIZE[a.componentType] === 2 ? Uint16Array : Uint32Array, x = new A(values(j0, b0, j0.accessors[i], true)[0].buffer), y = new A(out.buffer);
      for (let t = 0; t < x.length; t += 3) if (![0, 1, 2].some(r => x[t] === y[t + r] && x[t + 1] === y[t + (r + 1) % 3] && x[t + 2] === y[t + (r + 2) % 3])) throw new Error('packed model differs: triangles of accessor ' + i);
    } else if (!Buffer.from(values(j0, b0, j0.accessors[i], false)[0].buffer).equals(Buffer.from(out.buffer))) throw new Error('packed model differs: accessor ' + i); }); }

async function packPicture(file) {
  const { default: sharp } = await import('sharp'), b = fs.readFileSync(file), w = await sharp(b).webp({ lossless: true, effort: 6, exact: true }).toBuffer();
  const px = x => sharp(x).ensureAlpha().raw().toBuffer(); if (!(await px(b)).equals(await px(w))) throw new Error('packed picture differs: ' + file);
  fs.writeFileSync(file.replace(/\.png$/, '.webp'), w); fs.rmSync(file); return [b.length, w.length]; }

/** Vite: pack the finished build, whose code asks for the pictures by their new names. */
export function pack() {
  let out = '', was = 0, now = 0;
  return { name: 'pack', apply: 'build', configResolved(c) { out = path.resolve(c.root, c.build.outDir); },
    transform(code, id) { if (/\/src\//.test(id) && code.includes('.png')) return { code: code.replace(/(\.\/textures\/[^'"`\s]*)\.png/g, '$1.webp'), map: null }; },
    async closeBundle() {
      const dir = d => fs.existsSync(path.join(out, d)) ? fs.readdirSync(path.join(out, d)).map(f => path.join(out, d, f)) : [];
      for (const f of dir('models').filter(f => f.endsWith('.glb'))) { const a = fs.readFileSync(f), b = await packModel(a); fs.writeFileSync(f, b); was += a.length; now += b.length; }
      for (const [a, b] of await Promise.all(dir('textures').filter(f => f.endsWith('.png')).map(packPicture))) { was += a; now += b; }
      console.log(`packed: ${(was / 1e6).toFixed(1)} MB -> ${(now / 1e6).toFixed(1)} MB`); } };
}
