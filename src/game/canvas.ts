// @ts-nocheck
// Sailcloth, painted the way the old masters saw it (van de Velde's Cannon Shot; weathered working canvas).
//
// What a painter puts into a sail, and what this texture holds:
//  - broken colour: no two cloths quite the same tone, some warmer, some greyer (bolts woven at different times);
//  - tablings and boltrope: the doubled cloth round the edges and the rope sewn to them read darker;
//  - a patch or two of newer or older cloth (the topsails' reef bands are an overlay: reefOverlay);
//  - weather: bleached by the sun aloft, grimier toward the foot where spray, tar and hands reach it, and specks of mildew;
//  - a coarse weave you see up close (a tiling detail map, so it stays sharp).
// The light itself (warm in the sun, cool where the sky fills the shadows, glowing when the sun is behind it, a soft sheen
// at grazing angles) comes from the material; the texture only carries the cloth.
//
// Texture axes: the sail is a ribbon whose paths run up the sail, so texture x runs foot (0) to head (W), and y across.
import { B, scene } from './core';

export const CW = 1024, CLOTHS = 16;
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)) >>> 0) / 4294967296; }
const hash = str => [...str].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

/** Paint one ship's sailcloth onto a 2D context. base: CSS colour of the canvas.
 *  No reef bands here: every sail of the ship shares this one cloth, and the topsails' bands are laid over it by their
 *  material (reefOverlay), so a course or a spritsail does not wear a topsail's reef points.
 *  The soft layers (blotches, stains, patches) are painted small and scaled up: a blur costs by its area, and these are
 *  all soft, so a quarter (half for the finer stains) of the size looks the same and paints many times faster. */
let _lo = null, _mid = null;
function layer(c, n) { if (!c) { c = document.createElement('canvas'); c.width = c.height = n; } const g = c.getContext('2d');
  g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, n, n); return [c, g]; }
export function paintCanvas(g, base, seed) {
  const r = rng(hash(seed)), W = CW, H = CW, cw = H / CLOTHS;
  g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, W, H);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // broken colour: each cloth its own tone and temperature
  // (only a whisper: at any distance a real sail's cloths and seams all but vanish)
  for (let i = 0; i < CLOTHS; i++) { const v = r();
    g.fillStyle = v < .5 ? `rgba(196,160,104,${.015 + r() * .025})` : `rgba(128,128,132,${.01 + r() * .02})`; g.fillRect(0, i * cw, W, cw); }
  // weather: sun-bleached aloft, grimy toward the foot
  let gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, 'rgba(100,80,52,.16)'); gr.addColorStop(.22, 'rgba(112,90,60,.07)'); gr.addColorStop(.5, 'rgba(0,0,0,0)');
  gr.addColorStop(.8, 'rgba(255,252,240,.06)'); gr.addColorStop(1, 'rgba(255,252,240,.16)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  // blotches of grime and wet, densest low on the sail (a quarter-size layer). Warm and light: tide marks and old wet,
  // not soot (in the shade a dark blotch reads as burnt)
  { const q = 4, [c, l] = (_lo = layer(_lo && _lo[0], W / q)); l.filter = `blur(${14 / q}px)`;
    for (let k = 0; k < 70; k++) { const x = Math.pow(r(), 1.8) * W * .7, y = r() * H, rad = 20 + r() * 90;
      l.fillStyle = r() < .7 ? `rgba(108,86,56,${.025 + r() * .045})` : `rgba(255,248,230,${.04 + r() * .07})`;
      l.beginPath(); l.ellipse(x / q, y / q, rad * (1.4 + r()) / q, rad / q, r() * 3, 0, 7); l.fill(); }
    l.filter = 'none'; g.drawImage(c, 0, 0, W, H); }
  // running stains: rain and spray carrying dirt down the cloth from the yard; patches of newer (paler) or older
  // (browner) cloth sewn over a tear (a half-size layer)
  { const q = 2, [c, l] = (_mid = layer(_mid && _mid[0], W / q)); l.filter = `blur(${3 / q}px)`;
    for (let k = 0; k < 26; k++) { const y = r() * H, x0 = W * (.35 + r() * .65), len = 60 + r() * 260;
      gr = l.createLinearGradient(x0 / q, 0, (x0 - len) / q, 0); gr.addColorStop(0, `rgba(104,82,54,${.065 + r() * .075})`); gr.addColorStop(1, 'rgba(104,82,54,0)');
      l.fillStyle = gr; l.fillRect((x0 - len) / q, y / q, len / q, (3 + r() * 6) / q); }
    l.filter = `blur(${2 / q}px)`;
    for (let k = 0; k < 2 + Math.floor(r() * 2); k++) { const pw = 60 + r() * 90, ph = cw * (1 + Math.floor(r() * 2)) - 6, x = W * (.1 + r() * .7), y = Math.floor(r() * (CLOTHS - 2)) * cw + 3;
      l.fillStyle = r() < .5 ? 'rgba(170,160,140,.1)' : 'rgba(130,104,70,.1)'; l.fillRect(x / q, y / q, pw / q, ph / q); }
    l.filter = 'none'; g.drawImage(c, 0, 0, W, H); }
  // tablings (doubled cloth round the edges) and the boltrope sewn to them
  g.fillStyle = 'rgba(90,70,44,.18)'; g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16); g.fillRect(0, 0, 20, H); g.fillRect(W - 20, 0, 20, H);
  g.fillStyle = 'rgba(46,36,24,.55)'; g.fillRect(0, 0, W, 4); g.fillRect(0, H - 4, W, 4); g.fillRect(0, 0, 5, H); g.fillRect(W - 5, 0, 5, H);
  // grain: a fine, slightly streaky weave tone (one small tile shared by every ship, laid over as a pattern), and specks
  // of mildew low down
  g.save(); g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(grainTile(), 'repeat'); g.translate(r() * 256, r() * 256); g.fillRect(-256, -256, W + 512, H + 512); g.restore();
  g.fillStyle = 'rgb(70,56,36)';
  for (let k = 0; k < 900; k++) { g.globalAlpha = .2 + r() * .24; g.fillRect(Math.floor(Math.pow(r(), 2) * W * .5), Math.floor(r() * H), 1, 1); }
  g.globalAlpha = 1;
}

/* Overlays the sail materials multiply over the shared cloth (PBR lightmap used as a shadow map: final colour x overlay).
 * Linear values (gammaSpace off), level 1.25: 204 leaves the cloth as it is, lower darkens, higher lightens a little.
 * Each is one small tile, shared by every ship: x runs foot to head as on the cloth, and one tile spans 1/32 of the
 * sail's width, the spacing of the reef points. */
const NEUTRAL = 204, lin = f => Math.round(NEUTRAL * Math.pow(f, 2.2));
function overlay(name, draw) {
  const t = new B.DynamicTexture(name, { width: CW, height: CW }, scene, true), g = t.getContext();
  g.fillStyle = `rgb(${NEUTRAL},${NEUTRAL},${NEUTRAL})`; g.fillRect(0, 0, CW, 32); draw(g);
  // the tile is laid out 32 times here, not by vScale: a scaled texture has coordinates of its own, and with those a topsail in
  // a shadowed, hazy scene takes 17 inputs where WebGPU allows 16, and then nothing at all is drawn
  for (let y = 32; y < CW; y *= 2) g.drawImage(g.canvas, 0, 0, CW, y, 0, y, CW, y);
  t.update();
  t.gammaSpace = false; t.level = 1.25; t.wrapU = B.Texture.CLAMP_ADDRESSMODE; t.wrapV = B.Texture.WRAP_ADDRESSMODE; return t; }
const grey = (f, f2 = f, f3 = f) => `rgb(${lin(f)},${lin(f2)},${lin(f3)})`;
/** Topsails: two reef bands near the head (the only sails reefed in the 1660s), each with its row of reef points. */
let _reef = null;
export function reefOverlay() {
  return _reef || (_reef = overlay('reefOv', g => { for (const f of [.74, .86]) { const x = Math.round(CW * f);
    g.fillStyle = grey(.9, .89, .87); g.fillRect(x - 7, 0, 14, 32); g.fillStyle = grey(1.04); g.fillRect(x - 7, 0, 2, 32);
    g.fillStyle = grey(.54, .53, .52); g.fillRect(x - 1, 14, 3, 4); g.fillStyle = grey(.74, .73, .71); g.fillRect(x - 22, 15, 20, 2); } }));
}
/** A 256 px tile of grey grain (128 = no change under 'overlay'), streaky along the cloth's length. Made once. */
let _grain = null;
function grainTile() {
  if (_grain) return _grain;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), id = g.createImageData(N, N), d = id.data, r = rng(9);
  for (let y = 0; y < N; y++) { let run = 0; for (let x = 0; x < N; x++) { run = run * .8 + (r() - .5) * .2; const v = 128 + (r() - .5) * 10 + run * 22, i = (y * N + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } }
  g.putImageData(id, 0, 0); return (_grain = c);
}

/** Shared normal maps for the cloth's tablings and wrinkles (no seams: at any distance they vanish); reef: true gives
 *  the topsails' one, with the raised doubled cloth of the two reef bands. Both are made together from one height field. */
let _normal = null, _normalReef = null;
export function canvasNormal(reef = false) {
  if (_normal) return reef ? _normalReef : _normal;
  const W = 512, H = 512, cw = H / CLOTHS, h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0;
    v += (y < 8 || y > H - 8 || x < 10 || x > W - 10) ? .6 : 0;                                         // tablings
    h[y * W + x] = v; }
  // drape and stress: soft folds hanging down the cloth and diagonal wrinkles fanning from the corners, as in slack canvas
  const r = rng(77);
  for (let k = 0; k < 46; k++) { const diag = k < 20, cx = diag ? (r() < .5 ? 0 : W) * .1 + r() * W * .35 : r() * W, cy = r() * H;
    const ang = diag ? (r() - .5) * 1.4 + (r() < .5 ? .6 : -.6) : (r() - .5) * .35, len = (diag ? .25 : .5 + r() * .4) * W, wd = 5 + r() * 12, amp = (.25 + r() * .5) * (diag ? .8 : 1);
    const dx = Math.cos(ang), dy = Math.sin(ang), pad = wd * 3;
    const x0 = Math.max(0, Math.floor(Math.min(cx, cx + dx * len) - pad)), x1 = Math.min(W - 1, Math.ceil(Math.max(cx, cx + dx * len) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(cy, cy + dy * len) - pad)), y1 = Math.min(H - 1, Math.ceil(Math.max(cy, cy + dy * len) + pad));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x - cx, py = y - cy, t = px * dx + py * dy; if (t < 0 || t > len) continue;
      const d = Math.abs(-px * dy + py * dx); if (d > wd * 3) continue; h[y * W + x] += amp * Math.exp(-d * d / (wd * wd)) * Math.sin(Math.PI * t / len); } }
  const data = new Uint8Array(W * H * 4);
  const normals = (x0, x1) => { for (let y = 0; y < H; y++) for (let x = x0; x <= x1; x++) {
    const xl = h[y * W + Math.max(0, x - 1)], xr = h[y * W + Math.min(W - 1, x + 1)], yu = h[Math.max(0, y - 1) * W + x], yd = h[Math.min(H - 1, y + 1) * W + x];
    let nx = (xl - xr) * 1.2, ny = (yu - yd) * 1.2, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * W + x) * 4; data[i] = (nx * .5 + .5) * 255; data[i + 1] = (ny * .5 + .5) * 255; data[i + 2] = (nz * .5 + .5) * 255; data[i + 3] = 255; } };
  normals(0, W - 1);
  _normal = B.RawTexture.CreateRGBATexture(data.slice(), W, H, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  // the reef bands: raise them in the height field and redo only the columns round them
  for (const f of [.74, .86]) { const xc = W * f;
    for (let y = 0; y < H; y++) for (let x = Math.floor(xc - 4); x <= Math.ceil(xc + 4); x++) if (Math.abs(x - xc) < 4) h[y * W + x] += .5;
    normals(Math.floor(xc - 6), Math.ceil(xc + 6)); }
  _normalReef = B.RawTexture.CreateRGBATexture(data, W, H, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  _normal.level = _normalReef.level = .7;
  return reef ? _normalReef : _normal;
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
