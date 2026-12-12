// @ts-nocheck
// Sailcloth, painted the way the old masters saw it (van de Velde's Cannon Shot; weathered working canvas).
//
// What a painter puts into a sail, and what this texture holds:
//  - broken colour: no two cloths quite the same tone, some warmer, some greyer (bolts woven at different times);
//  - seams: each cloth overlaps the next; the overlap catches the light along one edge and casts a hair of shadow on the
//    other, with two rows of stitching;
//  - tablings and boltrope: the doubled cloth round the edges and the rope sewn to them read darker;
//  - reef bands with their reef points, and a patch or two of newer or older cloth;
//  - weather: bleached by the sun aloft, grimier toward the foot where spray, tar and hands reach it, a few tide-marks
//    where it dried after a wetting, and specks of mildew;
//  - a coarse weave you see up close (a tiling detail map, so it stays sharp).
// The light itself (warm in the sun, cool where the sky fills the shadows, glowing when the sun is behind it, a soft sheen
// at grazing angles) comes from the material; the texture only carries the cloth.
//
// Texture axes: the sail is a ribbon whose paths run up the sail, so texture x runs foot (0) to head (W), and y across.
import { B, scene } from './core';

export const CW = 1024, CLOTHS = 16;
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)) >>> 0) / 4294967296; }
const hash = str => [...str].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

/** Paint one ship's sailcloth onto a 2D context. base: CSS colour of the canvas. */
export function paintCanvas(g, base, seed) {
  const r = rng(hash(seed)), W = CW, H = CW, cw = H / CLOTHS;
  g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, W, H);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // broken colour: each cloth its own tone and temperature
  for (let i = 0; i < CLOTHS; i++) { const v = r();
    g.fillStyle = v < .5 ? `rgba(196,160,104,${.06 + r() * .1})` : `rgba(128,128,132,${.04 + r() * .09})`; g.fillRect(0, i * cw, W, cw);
    g.fillStyle = `rgba(255,250,236,${r() * .08})`; g.fillRect(0, i * cw, W, cw); }
  // weather: sun-bleached aloft, grimy toward the foot
  let gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, 'rgba(92,72,46,.2)'); gr.addColorStop(.22, 'rgba(110,88,58,.08)'); gr.addColorStop(.5, 'rgba(0,0,0,0)');
  gr.addColorStop(.8, 'rgba(255,252,240,.06)'); gr.addColorStop(1, 'rgba(255,252,240,.16)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // blotches of grime and wet, densest low on the sail
  g.filter = 'blur(14px)';
  for (let k = 0; k < 70; k++) { const x = Math.pow(r(), 1.8) * W * .7, y = r() * H, rad = 20 + r() * 90;
    g.fillStyle = r() < .7 ? `rgba(84,64,40,${.03 + r() * .06})` : `rgba(255,248,230,${.04 + r() * .07})`;
    g.beginPath(); g.ellipse(x, y, rad * (1.4 + r()), rad, r() * 3, 0, 7); g.fill(); }
  // running stains: rain and spray carrying dirt down the cloth from the yard and the reef points
  g.filter = 'blur(3px)';
  for (let k = 0; k < 26; k++) { const y = r() * H, x0 = W * (.35 + r() * .65), len = 60 + r() * 260;
    gr = g.createLinearGradient(x0, 0, x0 - len, 0); gr.addColorStop(0, `rgba(90,70,44,${.08 + r() * .1})`); gr.addColorStop(1, 'rgba(90,70,44,0)');
    g.fillStyle = gr; g.fillRect(x0 - len, y, len, 3 + r() * 6); }
  // tide-marks: the edge of a dried wetting, a ragged darker line
  g.filter = 'blur(1.5px)'; g.lineWidth = 2;
  for (let k = 0; k < 7; k++) { const cx = r() * W * .45, cy = r() * H, rx = 50 + r() * 120, ry = 30 + r() * 80;
    g.strokeStyle = `rgba(96,74,46,${.12 + r() * .12})`; g.beginPath();
    for (let a = 0; a <= 6.3; a += .25) { const k2 = .85 + r() * .3; g.lineTo(cx + Math.cos(a) * rx * k2, cy + Math.sin(a) * ry * k2); } g.stroke(); }
  g.filter = 'none';
  // patches: a piece of newer (paler) or older (browner) cloth sewn over a tear
  for (let k = 0; k < 2 + Math.floor(r() * 2); k++) { const pw = 60 + r() * 90, ph = cw * (1 + Math.floor(r() * 2)) - 6, x = W * (.1 + r() * .7), y = Math.floor(r() * (CLOTHS - 2)) * cw + 3;
    g.fillStyle = r() < .5 ? 'rgba(170,160,140,.28)' : 'rgba(130,104,70,.26)'; g.fillRect(x, y, pw, ph);
    g.strokeStyle = 'rgba(70,54,34,.4)'; g.lineWidth = 1; g.setLineDash([3, 4]); g.strokeRect(x + 3, y + 3, pw - 6, ph - 6); g.setLineDash([]);
    g.fillStyle = 'rgba(60,46,30,.18)'; g.fillRect(x, y + ph - 2, pw, 2); }
  // seams: the overlap lit on one edge, a hair of shadow on the other, two rows of stitches
  for (let i = 1; i < CLOTHS; i++) { const y = i * cw;
    g.fillStyle = 'rgba(70,54,34,.2)'; g.fillRect(0, y - 1, W, 2);
    g.fillStyle = 'rgba(255,250,235,.1)'; g.fillRect(0, y + 1, W, 2);
    g.fillStyle = 'rgba(80,62,40,.16)'; for (let x = r() * 6; x < W; x += 6) { g.fillRect(x, y - 5, 3, 1); g.fillRect(x + 2, y + 5, 3, 1); } }
  // reef bands near the head, with reef points
  for (const f of [.74, .86]) { const x = W * f;
    g.fillStyle = 'rgba(90,70,44,.16)'; g.fillRect(x - 7, 0, 14, H); g.fillStyle = 'rgba(255,250,235,.14)'; g.fillRect(x - 7, 0, 2, H);
    for (let y = cw * .5; y < H; y += cw * .5) { g.fillStyle = 'rgba(40,30,20,.55)'; g.fillRect(x - 1, y - 2, 3, 4); g.fillStyle = 'rgba(60,46,30,.35)'; g.fillRect(x - 22, y - 1, 20, 2); } }
  // tablings (doubled cloth round the edges) and the boltrope sewn to them
  g.fillStyle = 'rgba(90,70,44,.18)'; g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16); g.fillRect(0, 0, 20, H); g.fillRect(W - 20, 0, 20, H);
  g.fillStyle = 'rgba(46,36,24,.55)'; g.fillRect(0, 0, W, 4); g.fillRect(0, H - 4, W, 4); g.fillRect(0, 0, 5, H); g.fillRect(W - 5, 0, 5, H);
  // grain: a fine, slightly streaky weave tone, and specks of mildew low down
  const id = g.getImageData(0, 0, W, H), d = id.data;
  let run = 0;
  for (let y = 0; y < H; y++) { run = 0; for (let x = 0; x < W; x++) { run = run * .8 + (r() - .5) * .2; const n = (r() - .5) * 10 + run * 22, i = (y * W + x) * 4;
    d[i] += n; d[i + 1] += n; d[i + 2] += n * .9; } }
  for (let k = 0; k < 900; k++) { const x = Math.floor(Math.pow(r(), 2) * W * .5), y = Math.floor(r() * H), i = (y * W + x) * 4, a = .25 + r() * .3;
    d[i] *= 1 - a; d[i + 1] *= 1 - a * .95; d[i + 2] *= 1 - a * .9; }
  g.putImageData(id, 0, 0);
}

/** Shared normal map for the cloth's seams, tablings and reef bands (the overlaps stand proud of the cloth). */
let _normal = null;
export function canvasNormal() {
  if (_normal) return _normal;
  const W = 512, H = 512, cw = H / CLOTHS, h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0;
    const sy = ((y % cw) + cw) % cw; v += Math.max(0, 1 - Math.abs(sy - 1.5) / 2.5) * .8;             // seam overlap
    v += (y < 8 || y > H - 8 || x < 10 || x > W - 10) ? .6 : 0;                                         // tablings
    v += (Math.abs(x - W * .74) < 4 || Math.abs(x - W * .86) < 4) ? .5 : 0;                              // reef bands
    h[y * W + x] = v; }
  // drape and stress: soft folds hanging down the cloth and diagonal wrinkles fanning from the corners, as in slack canvas
  const r = rng(77);
  for (let k = 0; k < 46; k++) { const diag = k < 20, cx = diag ? (r() < .5 ? 0 : W) * .1 + r() * W * .35 : r() * W, cy = r() * H;
    const ang = diag ? (r() - .5) * 1.4 + (r() < .5 ? .6 : -.6) : (r() - .5) * .35, len = (diag ? .25 : .5 + r() * .4) * W, wd = 5 + r() * 12, amp = (.25 + r() * .5) * (diag ? .8 : 1);
    const dx = Math.cos(ang), dy = Math.sin(ang);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const px = x - cx, py = y - cy, t = px * dx + py * dy; if (t < 0 || t > len) continue;
      const d = Math.abs(-px * dy + py * dx); if (d > wd * 3) continue; h[y * W + x] += amp * Math.exp(-d * d / (wd * wd)) * Math.sin(Math.PI * t / len); } }
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xl = h[y * W + Math.max(0, x - 1)], xr = h[y * W + Math.min(W - 1, x + 1)], yu = h[Math.max(0, y - 1) * W + x], yd = h[Math.min(H - 1, y + 1) * W + x];
    let nx = (xl - xr) * 1.2, ny = (yu - yd) * 1.2, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * W + x) * 4; data[i] = (nx * .5 + .5) * 255; data[i + 1] = (ny * .5 + .5) * 255; data[i + 2] = (nz * .5 + .5) * 255; data[i + 3] = 255; }
  _normal = B.RawTexture.CreateRGBATexture(data, W, H, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  return _normal;
}

/** Weave detail (Babylon detail map: R albedo, G normal y, B roughness, A normal x), tiled finely over the sail. */
let _weave = null;
export function canvasWeave() {
  if (_weave) return _weave;
  const N = 64, data = new Uint8Array(N * N * 4), T = 8; // 8 threads each way per tile
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const tx = Math.floor(x / (N / T)), ty = Math.floor(y / (N / T)), fx = (x % (N / T)) / (N / T), fy = (y % (N / T)) / (N / T);
    const over = (tx + ty) % 2 === 0;                     // plain weave: warp over weft, then under
    const hw = Math.sin(Math.PI * fy), hf = Math.sin(Math.PI * fx), hgt = over ? hw : hf;
    const nx = over ? 0 : Math.cos(Math.PI * fx) * .5, ny = over ? Math.cos(Math.PI * fy) * .5 : 0;
    const i = (y * N + x) * 4;
    data[i] = 118 + hgt * 20; data[i + 1] = (ny * .5 + .5) * 255; data[i + 2] = 128 + (1 - hgt) * 30; data[i + 3] = (nx * .5 + .5) * 255; }
  _weave = B.RawTexture.CreateRGBATexture(data, N, N, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  _weave.wrapU = _weave.wrapV = B.Texture.WRAP_ADDRESSMODE;
  return _weave;
}
