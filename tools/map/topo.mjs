// Top-down preview of the raid map straight from src/land/terrain.ts, no browser: shaded relief, ground kinds,
// 10 m contours, buildings, forts, the landing, the ship's start, the lookout. For judging a map's shape fast.
// usage: node tools/map/topo.mjs [out.png] [px per metre, default .5]
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
const src = path.resolve('src/land/terrain.ts'), tmp = '/tmp/_terrain_topo.mjs';
fs.copyFileSync(src, tmp);
const M = await import(tmp + '?' + Date.now());
const out = process.argv[2] || '/tmp/topo.png', k = +(process.argv[3] || .5), B = M.BOUNDS, PAD = 100;
const x0 = B.x0 - PAD, z0 = B.z0 - PAD, W = Math.round((B.x1 - B.x0 + 2 * PAD) * k), H = Math.round((B.z1 - B.z0 + 2 * PAD) * k);
const img = Buffer.alloc(W * H * 3), X = i => x0 + i / k, Z = j => z0 + j / k;
const KC = [null, [226, 211, 174], [150, 152, 98], [74, 98, 60], [70, 86, 60], [196, 178, 150], [160, 130, 96], [90, 120, 150], [170, 160, 140]];
const hs = new Float32Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) hs[j * W + i] = M.hAt(X(i), Z(j));
const e = 1 / k;
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const h = hs[j * W + i], x = X(i), z = Z(j), kind = M.kindAt(x, z);
  const hx = (hs[j * W + Math.min(W - 1, i + 1)] - hs[j * W + Math.max(0, i - 1)]) / (2 * e), hz = (hs[Math.min(H - 1, j + 1) * W + i] - hs[Math.max(0, j - 1) * W + i]) / (2 * e);
  const nx = -hx, nz = -hz, L = Math.hypot(nx, 1, nz), lit = Math.max(0, (nx * -.5 + 1 * .7 + nz * -.5) / L / Math.hypot(.5, .7, .5));
  let c;
  if (h < 0 && kind === 0) { const t = Math.min(1, -h / 9); c = [111 + (30 - 111) * t, 195 + (78 - 195) * t, 192 + (110 - 192) * t]; }
  else c = (KC[kind] || [150, 150, 150]).map(v => v * (.45 + .75 * lit));
  if (h > 0) { const a = Math.floor(h / 10), b = Math.floor(hs[j * W + Math.min(W - 1, i + 1)] / 10), d = Math.floor(hs[Math.min(H - 1, j + 1) * W + i] / 10); if (a !== b || a !== d) c = c.map(v => v * (a % 5 === 4 ? .55 : .78)); }
  img.set(c.map(v => Math.max(0, Math.min(255, v | 0))), (j * W + i) * 3); }
const put = (x, z, c) => { const i = Math.round((x - x0) * k), j = Math.round((z - z0) * k); if (i >= 0 && j >= 0 && i < W && j < H) img.set(c, (j * W + i) * 3); };
const rect = (cx, cz, w, d, c, fill = true) => { for (let z = cz - d / 2; z <= cz + d / 2; z += .5 / k) for (let x = cx - w / 2; x <= cx + w / 2; x += .5 / k)
  if (fill || Math.abs(x - cx) > w / 2 - 1.2 / k || Math.abs(z - cz) > d / 2 - 1.2 / k) put(x, z, c); };
const dot = (x, z, r, c) => { for (let a = -r; a <= r; a += .5 / k) for (let b = -r; b <= r; b += .5 / k) if (a * a + b * b <= r * r) put(x + a, z + b, c); };
for (const b of M.BUILDINGS) rect(b.x, b.z, b.w, b.d, b.kind === 'fort' ? [200, 40, 30] : b.kind === 'row' ? [120, 100, 90] : [70, 50, 40], b.kind !== 'fort');
for (const f of M.FORTS) { for (let a = 0; a < 6.283; a += .01) put(f.x + Math.cos(a) * f.range, f.z + Math.sin(a) * f.range, [200, 60, 40]); }
dot(M.COVE.x, M.COVE.z + 14, 5, [255, 220, 0]);
dot(-585, -350, 6, [20, 20, 20]);
if (M.LOOKOUT) dot(M.LOOKOUT.x, M.LOOKOUT.z, 4, [255, 255, 255]);
rect(M.QUAY.x, (M.QUAY.z0 + M.QUAY.z1) / 2, M.QUAY.w, M.QUAY.z1 - M.QUAY.z0, [60, 60, 60]);
for (let x = B.x0; x <= B.x1; x += .5 / k) { put(x, B.z0, [255, 255, 255]); put(x, B.z1, [255, 255, 255]); }
for (let z = B.z0; z <= B.z1; z += .5 / k) { put(B.x0, z, [255, 255, 255]); put(B.x1, z, [255, 255, 255]); }
// PNG
const raw = Buffer.alloc((W * 3 + 1) * H); for (let j = 0; j < H; j++) { raw[j * (W * 3 + 1)] = 0; img.copy(raw, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3); }
const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let q = 0; q < 8; q++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  c = 0xffffffff; for (const v of b) c = t[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
let mx = -1e9; for (const v of hs) mx = Math.max(mx, v);
console.log(out, W + 'x' + H, 'max height', mx.toFixed(1));
for (const f of M.FORTS) console.log(f.name, f.x, f.z, 'corner shore', Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => M.coastD(f.x + a * f.w / 2, f.z + b * f.d / 2))).toFixed(1));
