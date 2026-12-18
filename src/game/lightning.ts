// @ts-nocheck
// Lightning and thunder: cloud flashes, forked bolts to the sea, the flash's light on everything (W.flash), and thunder
// that arrives after the flash at the speed of sound. Reads W; writes W.flash.
//
// The storm's lightning, as it is at sea: most of it is sheet lightning, the clouds lit from inside for a moment, a
// flicker or two; every so often a forked bolt comes down to the sea a few hundred metres to a few kilometres off, a
// jagged blue-white channel with a few branches that flickers two to four times (the return strokes) and is gone in
// half a second. The thunder follows at the speed of sound: from a near strike a tearing crack and then a long roll;
// from far off only a deep rumble, longer and softer. When the storm is still coming on, there is only a silent
// flicker low on the horizon to windward.
//
// The thunder is synthesised from the bolt itself: every piece of the channel sends out its own sound, which arrives
// when its distance allows, so the roll is as long as the bolt is deep, and the jags of the channel that lie across the
// line of sight make the claps in it. Three layers: a crack (hiss of high noise, near strikes only), the peal (mid
// band) and the rumble (low brown noise, slow beating, echoes off the cloud base), each driven by a gain curve made
// from that arrival-time envelope. Cost: a strike rebuilds two small meshes (~1-2k vertices) and two dozen audio nodes;
// nothing runs per frame but a few multiplies.
import { W } from './weather';
import { B, V3, C3, scene, engine, canvas } from './core';
import { t as worldT, windTo } from './world';
import { waveHeight } from '../sim/waves';
import { SHIPS } from './ship';
import * as FX from './fx';
import * as LIGHT from './light';

const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randn = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;   // ~N(0, 1), cheap
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const SOUND = 343;            // m/s

/* ================= the bolt's look ================= */
// across the ribbon: a hard white core a couple of pixels wide in a faint blue glow (bloom adds the rest)
let boltMat = null, boltMain = null, boltBr = null;
function boltSetup() {
  if (boltMat) return;
  const N = 64, px = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) { const x = Math.abs((i + .5) / N - .5) * 2;    // 0 at the centre, 1 at the edge (7 px out)
    const core = Math.exp(-Math.pow(x / .12, 2)), halo = .12 * Math.exp(-Math.pow(x / .4, 2)) + .035 * Math.pow(1 - x, 2);
    px[i * 4] = Math.round(255 * clamp(core + halo * .62)); px[i * 4 + 1] = Math.round(255 * clamp(core + halo * .74));
    px[i * 4 + 2] = Math.round(255 * clamp(core + halo)); px[i * 4 + 3] = 255; }
  const tex = B.RawTexture.CreateRGBATexture(px, N, 1, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
  tex.wrapU = tex.wrapV = B.Texture.CLAMP_ADDRESSMODE;
  const m = new B.StandardMaterial('boltM', scene);
  Object.assign(m, { diffuseTexture: tex, diffuseColor: new C3(0, 0, 0), emissiveColor: new C3(1, 1, 1), specularColor: new C3(0, 0, 0),
    disableLighting: true, backFaceCulling: false, fogEnabled: false, disableDepthWrite: true });
  m.alphaMode = B.Constants.ALPHA_ADD; m.transparencyMode = B.Material.MATERIAL_ALPHABLEND;
  boltMat = m;
  const mk = name => { const me = new B.Mesh(name, scene); me.material = m; me.isPickable = false; me.applyFog = false; me.isVisible = false;
    me.alwaysSelectAsActiveMesh = true; me.doNotSyncBoundingInfo = true; me.hasVertexAlpha = false; return me; };
  boltMain = mk('bolt'); boltBr = mk('boltBranches');
}

/** A lightning channel from a toward b ([x,y,z]), as the stepped leader goes: straight runs of 10-80 m, each turned
 *  sharply off the last (30-50 degrees, now and then a hard kink) while drawn on the whole toward its goal; then each
 *  run is broken again by midpoint displacement into smaller jags, so the path is jagged at every scale. maxLen: a
 *  branch, which stops short and dies out. fine: levels of small jags (more for a near bolt). */
function walk(a, b, step, jit = .75, pull = .55, maxLen = 0, fine = 2) {
  const pts = [a]; let p = a, len = 0, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  for (let i = 0; i < 400; i++) {
    const tx = b[0] - p[0], ty = b[1] - p[1], tz = b[2] - p[2], tl = Math.hypot(tx, ty, tz) || 1, dl = Math.hypot(d[0], d[1], d[2]) || 1;
    const s = step * Math.min(4, .35 - Math.log(1 - Math.random() * .98) * .65);     // mostly short runs, a few long ones
    if (!maxLen && tl < s * 1.3) { pts.push(b); break; }
    const k = Math.random() < .12 ? jit * 1.8 : jit;
    let x = d[0] / dl * .45 + randn() * k + tx / tl * pull, y = d[1] / dl * .45 + randn() * k * .5 + ty / tl * pull - (maxLen ? 0 : .3), z = d[2] / dl * .45 + randn() * k + tz / tl * pull;
    const n = Math.hypot(x, y, z) || 1; d = [x / n, y / n, z / n];
    const q = [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
    // a channel to the sea ends where it meets the water, wherever its wandering has brought it
    if (!maxLen && b[1] < a[1] && q[1] <= b[1]) { const f = (p[1] - b[1]) / Math.max(1e-3, p[1] - q[1]); pts.push([p[0] + (q[0] - p[0]) * f, b[1], p[2] + (q[2] - p[2]) * f]); break; }
    p = q; len += s; pts.push(p);
    if (maxLen && (len > maxLen || p[1] < b[1])) break; }
  // the small jags within each run
  let out = pts;
  for (let l = 0; l < fine; l++) { const o = [out[0]];
    for (let i = 1; i < out.length; i++) { const p0 = out[i - 1], q = out[i], dx = q[0] - p0[0], dy = q[1] - p0[1], dz = q[2] - p0[2], sl = Math.hypot(dx, dy, dz) * .16;
      o.push([(p0[0] + q[0]) / 2 + randn() * sl, (p0[1] + q[1]) / 2 + randn() * sl * .5, (p0[2] + q[2]) / 2 + randn() * sl], q); }
    out = o; }
  return out;
}

/** Build a camera-facing ribbon for each polyline (pts, intensity per point, width scale) into one mesh. The ribbon is
 *  turned to face the camera where it is at the strike, and widened with distance so the core stays ~2 px wide. */
function ribbons(mesh, lines, cp, pxA, col, gain) {
  let nv = 0, ni = 0; for (const L of lines) { nv += L.pts.length * 2; ni += (L.pts.length - 1) * 6; }
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), cl = new Float32Array(nv * 4), ind = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const L of lines) { const P = L.pts, n = P.length, v0 = v;
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], p = P[i];
      const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const cx = cp.x - p[0], cy = cp.y - p[1], cz = cp.z - p[2], d = Math.hypot(cx, cy, cz) || 1;
      let sx = ty * cz - tz * cy, sy = tz * cx - tx * cz, sz = tx * cy - ty * cx; const sl = Math.hypot(sx, sy, sz) || 1;
      const hw = Math.max(.2, d * pxA * 6) * L.w; sx *= hw / sl; sy *= hw / sl; sz *= hw / sl;
      const o3 = v * 3; pos[o3] = p[0] - sx; pos[o3 + 1] = p[1] - sy; pos[o3 + 2] = p[2] - sz; pos[o3 + 3] = p[0] + sx; pos[o3 + 4] = p[1] + sy; pos[o3 + 5] = p[2] + sz;
      uv[v * 2] = 0; uv[v * 2 + 1] = .5; uv[v * 2 + 2] = 1; uv[v * 2 + 3] = .5;
      // seen through the rain, a bolt dims with distance (heavy rain: about a third left at 4 km)
      const I = L.I[i] * gain * Math.exp(-d * (.00006 + .00022 * W.rain)), o4 = v * 4;
      for (let e = 0; e < 8; e += 4) { cl[o4 + e] = col[0] * I; cl[o4 + e + 1] = col[1] * I; cl[o4 + e + 2] = col[2] * I; cl[o4 + e + 3] = 1; } v += 2; }
    for (let i = 0; i < n - 1; i++) { const a = v0 + i * 2; ind[k] = a; ind[k + 1] = a + 1; ind[k + 2] = a + 2; ind[k + 3] = a + 1; ind[k + 4] = a + 3; ind[k + 5] = a + 2; k += 6; } }
  const vd = new B.VertexData(); vd.positions = pos; vd.uvs = uv; vd.colors = cl; vd.indices = ind;
  vd.applyToMesh(mesh, true); return nv;
}

/** Make a forked bolt from the cloud base down to the sea at (x, z). Returns its lines (for the mesh) and its segments
 *  (for the thunder). */
function makeBolt(x, z, dCam = 2000) {
  const H = rand(650, 1100), lean = rand(.05, .35) * H, la = rand(0, 6.283);
  const sea = waveHeight(x, z, worldT) - 1.5, step = 28, fine = dCam < 900 ? 3 : 2;
  const main = walk([x + Math.cos(la) * lean, H, z + Math.sin(la) * lean], [x, sea, z], step, .75, .55, 0, fine);
  // move the whole channel so it meets the sea exactly at (x, z)
  { const e = main[main.length - 1], ex = x - e[0], ez = z - e[2]; for (const p of main) { p[0] += ex; p[2] += ez; } }
  // the current varies along the channel; it fades up into the cloud base, and a far bolt's foot is lost in the rain
  const n = main.length, haze = smooth(1200, 3500, dCam) * rand(80, 220); let wob = 1;
  const mainI = main.map((p, i) => { wob += (rand(.8, 1.2) - wob) * .3;
    return wob * smooth(H * .97, H * .84, p[1]) * (haze ? .25 + .75 * smooth(sea, sea + haze, p[1]) : 1); });
  const lines = [{ pts: main, I: mainI, w: 1 }], branches = [];
  const nb = 4 + Math.floor(Math.random() * 6);
  for (let b = 0; b < nb; b++) {
    const i0 = Math.floor(n * rand(.05, .75)), s = main[i0], q = main[Math.min(n - 1, i0 + 4)];
    // a branch leaves the channel downward and outward, wanders, and dies out before it reaches the sea
    const ba = rand(0, 6.283), out = rand(.4, 1), L = (s[1] - sea) * rand(.15, .55);
    const goal = [s[0] + Math.cos(ba) * out * L, sea, s[2] + Math.sin(ba) * out * L];
    const pts = walk(s, goal, step * .7, .7, .45, L, fine), m = pts.length, I0 = rand(.3, .6) * mainI[i0];
    branches.push({ pts, I: pts.map((_, i) => I0 * Math.pow(1 - i / m, 1.4) + .01), w: .8 });
    for (let c = 0; c < 2; c++) if (Math.random() < .45 && m > 6) { const j = Math.floor(m * rand(.15, .6)), s2 = pts[j], L2 = L * rand(.2, .45), a2 = rand(0, 6.283);
      const p2 = walk(s2, [s2[0] + Math.cos(a2) * L2, sea, s2[2] + Math.sin(a2) * L2], step * .5, .75, .4, L2, fine - 1), m2 = p2.length, I2 = I0 * .55 * (1 - j / m);
      branches.push({ pts: p2, I: p2.map((_, i) => I2 * (1 - i / m2) + .005), w: .7 }); } }
  return { lines, branches, segs: segsOf([...lines.map(l => ({ ...l, wt: 1 })), ...branches.map(l => ({ ...l, wt: .35 }))]) };
}
/** A cloud-to-cloud discharge for the thunder of a sheet flash: a long wandering channel inside the cloud. */
function makeCloudChannel(x, z) {
  const h = rand(1500, 3500), L = rand(1500, 5000), a = rand(0, 6.283);
  const pts = walk([x - Math.cos(a) * L / 2, h, z - Math.sin(a) * L / 2], [x + Math.cos(a) * L / 2, h + rand(-500, 500), z + Math.sin(a) * L / 2], 60, .7, .5, 0, 1);
  return segsOf([{ pts, wt: .6 }]);
}
/** Flatten lines into thunder segments: midpoint x,y,z, length, weight. */
function segsOf(lines) {
  let n = 0; for (const L of lines) n += L.pts.length - 1;
  const s = new Float32Array(n * 5); let k = 0;
  for (const L of lines) for (let i = 1; i < L.pts.length; i++) { const p = L.pts[i - 1], q = L.pts[i];
    s.set([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L.wt], k); k += 5; }
  return s;
}

/* ================= thunder ================= */
// noise buffers, made once per audio context: white (crack, peal) and brown (rumble), long enough not to loop audibly
const NOISE = new WeakMap();
function noiseFor(ctx) {
  let n = NOISE.get(ctx); if (n) return n;
  const sr = ctx.sampleRate, white = ctx.createBuffer(1, sr * 3, sr), brown = ctx.createBuffer(1, sr * 7, sr);
  const w = white.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
  const b = brown.getChannelData(0); let last = 0;
  for (let i = 0; i < b.length; i++) { last = (last + .02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
  n = { white, brown }; NOISE.set(ctx, n); return n;
}
/** The thunder of a discharge heard at L: its arrival-time envelopes and levels. Pure numbers (no audio). */
export function thunderPlan(segs, L, o = {}) {
  const n = segs.length / 5, D = new Float64Array(n); let dmin = 1e9, dmax = 0;
  for (let i = 0; i < n; i++) { const d = Math.hypot(segs[i * 5] - L.x, segs[i * 5 + 1] - L.y, segs[i * 5 + 2] - L.z); D[i] = d; dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); }
  const far = clamp((dmin - 300) / 3700);                  // 0 at 300 m, 1 at 4 km
  const tail = 2.5 + dmin / 900, span = (dmax - dmin) / SOUND, dur = Math.min(24, span + tail + 1);
  // the arrivals, 100 per second: each piece of the channel, by its length and current, over its distance
  const R = 100, N = Math.ceil(dur * R), E = new Float32Array(N);
  for (let i = 0; i < n; i++) { const b = Math.max(0, Math.floor((D[i] - dmin) / SOUND * R)); if (b < N) E[b] += segs[i * 5 + 3] * segs[i * 5 + 4] / Math.max(60, D[i]); }
  // the crack: the arrivals from the near part of the channel, 1000 per second, high frequencies lost with distance
  const RC = 1000, NC = Math.round(1.2 * RC), C = new Float32Array(NC), crackK = o.noCrack ? 0 : 1.5 * Math.exp(-(dmin - 250) / 450);
  if (crackK > .04) for (let i = 0; i < n; i++) { if (D[i] - dmin > 1200) continue; const b = Math.max(0, Math.floor((D[i] - dmin) / SOUND * RC)); if (b < NC) C[b] += segs[i * 5 + 3] * segs[i * 5 + 4] / Math.max(60, D[i]) * Math.exp(-(D[i] - dmin) / 250); }
  // the first arrival from the foot of the channel: a sharp crack, then the ripping of the rest of the near part
  if (crackK > .04) { let m = 0; for (const v of C) m = Math.max(m, v); C[0] += m * .6; C[4] += m * .3; }
  const box = (a, w) => { if (w < 2) return a; const o2 = new Float32Array(a.length); let s = 0;      // moving average, w samples
    for (let i = 0; i < a.length; i++) { s += a[i] - (i >= w ? a[i - w] : 0); o2[i] = s / w; } return o2; };
  const decay = (a, tau, r) => { const k = Math.exp(-1 / (tau * r)); let y = 0; const o2 = new Float32Array(a.length);   // each pulse rings on
    for (let i = 0; i < a.length; i++) { y = y * k + a[i]; o2[i] = y; } return o2; };
  const norm = a => { let m = 0; for (const v of a) m = Math.max(m, v); if (m > 0) for (let i = 0; i < a.length; i++) a[i] /= m; return a; };
  // the peal: claps smeared a little, a short ring
  const peal = norm(decay(box(E, 3 + Math.round(far * 6)), .18 + far * .3, R));
  // the rumble: smeared more the further it came, echoes off the cloud base and the sea, a slow beat, a long tail
  const rb = box(E, 8 + Math.round(far * 22)), rum = new Float32Array(N);
  const echoes = [[rand(.35, .9), .5], [rand(1.1, 2.2), .32], [rand(2.4, 3.8), .2]];
  for (let i = 0; i < N; i++) { let v = rb[i]; for (const [dt, g] of echoes) { const j = i - Math.round(dt * R); if (j >= 0) v += rb[j] * g; } rum[i] = v; }
  const tl = decay(rum, .5 + far * 1.6, R), ph = [rand(0, 6.3), rand(0, 6.3), rand(0, 6.3)], fq = [rand(.4, .8), rand(1, 1.8), rand(2, 3.2)];
  for (let i = 0; i < N; i++) { const s = i / R, m = (Math.sin(s * fq[0] * 6.283 + ph[0]) + Math.sin(s * fq[1] * 6.283 + ph[1]) * .7 + Math.sin(s * fq[2] * 6.283 + ph[2]) * .4) / 2.1;
    tl[i] *= .6 + .4 * m; }
  norm(tl);
  // fade every curve to silence at its end
  for (const a of [peal, tl]) for (let i = 0; i < 20; i++) a[a.length - 1 - i] *= i / 20;
  const crack = crackK > .04 ? norm(decay(box(C, 3), .035, RC)) : null;
  // its onset: a hard crack at full strength (1 ms up, ~40 ms down), whatever the ripping after it does
  if (crack) { for (let i = 0; i < 200; i++) crack[i] = Math.max(crack[i], i < 1 ? .5 : Math.exp(-(i - 1) / 40)); for (let i = 0; i < 60; i++) crack[NC - 1 - i] *= i / 60; }
  const vol = (o.vol ?? 1) * Math.min(.85, Math.pow(450 / (dmin + 150), .7));
  return { delay: dmin / SOUND, dmin, dmax, dur, R, RC, rumble: tl, peal, crack, crackK: Math.min(1.5, crackK), vol, far,
    lpRumble: 250 - far * 95, bpPeal: 140 + 360 * (1 - far), lpCrack: 9000 - 6000 * clamp((dmin - 250) / 1200), pan: o.pan || 0 };
}
// make-up gains so each layer has the loudness it should (white noise band-passed is far quieter than raw); checked on
// rendered WAVs (storm-lightning/thunder_*.wav)
const MAKEUP = { rumble: 1.7, peal: 5, crack: .9 };
/** Play a thunder plan into out, its first arrival at time at (seconds on ctx's clock). Runtime and the offline test
 *  render share this. Returns the time the last of it ends. */
export function playThunder(ctx, out, at, P) {
  const nz = noiseFor(ctx), bus = ctx.createGain(); bus.gain.value = P.vol;
  let node = bus; if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = clamp(P.pan, -1, 1); bus.connect(pn); node = pn; }
  node.connect(out);
  const layer = (buf, rate, chain, curve, R, g) => {
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
    let n = src; for (const f of chain) { n.connect(f); n = f; }
    const gn = ctx.createGain(); gn.gain.value = 0; n.connect(gn).connect(bus);
    const d = curve.length / R; const c = new Float32Array(curve.length); for (let i = 0; i < c.length; i++) c[i] = curve[i] * g;
    gn.gain.setValueCurveAtTime(c, at, d);
    src.start(at, Math.random() * buf.duration * .5); src.stop(at + d + .05); return src; };
  const bq = (type, f, q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const last = layer(nz.brown, rand(.85, 1.05), [bq('lowpass', P.lpRumble), bq('lowpass', P.lpRumble * 1.4), bq('highpass', 40)], P.rumble, P.R, MAKEUP.rumble);
  layer(nz.white, 1, [bq('bandpass', P.bpPeal, .6), bq('lowpass', P.bpPeal * 3)], P.peal, P.R, MAKEUP.peal * (.75 - .45 * P.far));
  if (P.crack) layer(nz.white, 1, [bq('highpass', 900), bq('lowpass', P.lpCrack)], P.crack, P.RC, MAKEUP.crack * P.crackK);
  last.onended = () => { try { bus.disconnect(); } catch (e) {} };
  return at + P.dur;
}
let thunders = 0, ownOut = null;
// the game's master compressor (fx.ts), or, before it exists, a compressor of our own with the same settings
function outFor(ctx) {
  if (FX.master) return FX.master;
  if (!ownOut || ownOut.context !== ctx) { ownOut = ctx.createDynamicsCompressor(); ownOut.threshold.value = -10; ownOut.knee.value = 8; ownOut.ratio.value = 6;
    ownOut.attack.value = .003; ownOut.release.value = .25; ownOut.connect(ctx.destination); }
  return ownOut;
}
/** Thunder for a discharge heard from cp. Worked out and scheduled just after this frame (it is ~1-2 ms of arithmetic and
 *  the first sound is a second or more away), arriving at the speed of sound from the moment of the flash. */
function thunder(segs, cp, o) {
  const ctx = FX.actx; if (!ctx || !FX.soundOn || thunders >= 4) return false;
  const L = { x: cp.x, y: cp.y, z: cp.z }, t0 = performance.now(); thunders++;
  setTimeout(() => { let end = 0;
    try { const P = thunderPlan(segs, L, o), lag = (performance.now() - t0) / 1000;
      end = playThunder(ctx, outFor(ctx), ctx.currentTime + Math.max(.05, P.delay - lag), P); } catch (e) {}
    setTimeout(() => thunders--, Math.max(0, end - ctx.currentTime) * 1000 + 200); }, 0);
  return true;
}

/* ================= events and their light ================= */
let T = 0, nextLocal = 4, nextFar = 3, lastBolt = 0, warmed = 0, hold = false;
const flashes = [];   // {t0, pulses: [{t, a, tau}], silentDir}
let bolt = null;      // {t0, strokes: [{t, a, tau}], end}
/** The bearing and size of the latest flash, for the sky (light.ts may read it instead of taking flashAt). */
export const flashDir = { x: 0, z: 1, dist: 3000, amp: 0, kind: '' };
const env = (p, tau) => { let v = 0; for (const s of p) { const d = tau - s.t; if (d < 0) continue;
  // every stroke shows at full strength for at least one frame, however slow the frames come
  if (!s.shown) { s.shown = true; v += s.a; continue; } v += s.a * Math.exp(-d / s.tau); } return v; };

function camInfo() {
  const cam = scene.activeCamera; if (!cam) return null; const cp = cam.globalPosition, f = cam.getDirection(V3.Forward()); f.y = 0;
  if (f.lengthSquared() < 1e-6) f.set(0, 0, 1); f.normalize();
  const fovV = cam.fovMode === B.Camera.FOVMODE_HORIZONTAL_FIXED ? cam.fov * engine.getRenderHeight() / Math.max(1, engine.getRenderWidth()) : cam.fov;
  return { cam, cp, f, pxA: fovV / Math.max(400, canvas.clientHeight || 720) };
}
function bearing(f, deg) { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [f.x * c - f.z * s, f.x * s + f.z * c]; }
function panOf(ci, x, z) { const dx = x - ci.cp.x, dz = z - ci.cp.z, d = Math.hypot(dx, dz) || 1; return clamp(((dx * ci.f.z - dz * ci.f.x) / d) * -.7, -.8, .8); }
function tellSky(dx, dz, dist, amp, kind) {
  const l = Math.hypot(dx, dz) || 1; Object.assign(flashDir, { x: dx / l, z: dz / l, dist, amp, kind });
  // a sheet flash in the cloud overhead lights the whole sky alike; anything further off lights it on its bearing
  try { if (kind === 'cloud' && dist < 2500) LIGHT.flashAt?.(); else LIGHT.flashAt?.(dx / l, dz / l, amp, dist, kind); } catch (e) {}
}
/** Where a bolt comes down: mostly ahead of the camera so it is seen, 300 m - 4 km off; or (near) among the fleet. */
function spot(ci, o) {
  if (o.x != null) return [o.x, o.z];
  if (o.near) { const live = SHIPS.filter(s => s.root?.isEnabled() && Math.hypot(s.root.position.x - ci.cp.x, s.root.position.z - ci.cp.z) < 1500);
    let cx = ci.cp.x + ci.f.x * 200, cz = ci.cp.z + ci.f.z * 200;
    if (live.length) { cx = cz = 0; for (const s of live) { cx += s.root.position.x / live.length; cz += s.root.position.z / live.length; } }
    for (let k = 0; k < 12; k++) { const [bx, bz] = bearing(ci.f, rand(-60, 60)), r = rand(150, 500), x = cx + bx * r, z = cz + bz * r;
      if (SHIPS.every(s => !s.root?.isEnabled() || Math.hypot(s.root.position.x - x, s.root.position.z - z) > 90) && Math.hypot(x - ci.cp.x, z - ci.cp.z) > 150) return [x, z]; } }
  const d = o.dist ?? 300 * Math.pow(4000 / 300, Math.pow(Math.random(), .7));
  const rel = o.rel ?? (Math.random() < .75 ? rand(-40, 40) : rand(0, 360)), [bx, bz] = bearing(ci.f, rel);
  return [ci.cp.x + bx * d, ci.cp.z + bz * d];
}

/** Lightning now. opts: kind 'bolt' | 'cloud' | 'far' (silent horizon flicker); dist (m) and rel (deg from where the
 *  camera looks), or x, z; near (a bolt among the fleet); thunder (default true); hold (keep the bolt lit until
 *  release(), for screenshots). Returns what happened (and the build time in ms). */
export function strike(o = {}) {
  const t0 = performance.now(), kind = o.kind || 'bolt', ci = camInfo(); if (!ci) return null;
  if (kind === 'far') {   // silent sheet lightning low on the horizon, to windward where the storm is coming from
    const [bx, bz] = o.rel != null ? bearing(ci.f, o.rel) : bearing({ x: -windTo.x, z: -windTo.z }, rand(-60, 60)), A = o.amp ?? rand(.04, .12);
    const pulses = []; let tt = 0; for (let i = 0, k = 1 + Math.floor(Math.random() * 4); i < k; i++) { pulses.push({ t: tt, a: A * rand(.5, 1), tau: rand(.06, .15) }); tt += rand(.05, .25); }
    flashes.push({ t0: T, pulses, end: tt + .6 }); tellSky(bx, bz, rand(15000, 30000), A, 'far');
    return { kind, amp: A, buildMs: performance.now() - t0 };
  }
  if (kind === 'cloud') {  // sheet lightning overhead or near: the cloud lit from inside, one to three flickers
    const d = o.dist ?? rand(1000, 9000), rel = o.rel ?? rand(-180, 180), [bx, bz] = bearing(ci.f, rel), x = ci.cp.x + bx * d, z = ci.cp.z + bz * d;
    const A = o.amp ?? clamp(.85 * Math.pow(1500 / (d + 500), .8), .15, .8), dur = rand(.1, .6), k = 1 + Math.floor(Math.random() * 3);
    const pulses = []; for (let i = 0; i < k; i++) pulses.push({ t: i ? rand(.04, dur) : 0, a: A * (i ? rand(.4, 1) : 1), tau: rand(.04, .12) });
    flashes.push({ t0: T, pulses, end: dur + .6, hold: !!o.hold, A }); if (o.hold) hold = true; tellSky(bx, bz, d, A, 'cloud');
    const th = o.thunder !== false && thunder(makeCloudChannel(x, z), ci.cp, { vol: .6, noCrack: true, pan: panOf(ci, x, z) });
    return { kind, dist: d, amp: A, thunder: th, buildMs: performance.now() - t0 };
  }
  // a forked bolt to the sea
  boltSetup(); const [x, z] = spot(ci, o), d = Math.hypot(x - ci.cp.x, z - ci.cp.z), b = makeBolt(x, z, d);
  const gain = 3.2 * Math.pow(1200 / (d + 900), .4), col = [.84, .88, 1];
  const nv = ribbons(boltMain, b.lines, ci.cp, ci.pxA, col, gain) + ribbons(boltBr, b.branches, ci.cp, ci.pxA, col, gain);
  // the return strokes: two to four flickers down the same channel, a continuing glow between them
  const strokes = [{ t: 0, a: 1, tau: rand(.03, .05) }]; let tt = 0;
  for (let i = 0, k = 1 + Math.floor(Math.random() * 3); i < k; i++) { tt += rand(.04, .13); strokes.push({ t: tt, a: rand(.55, 1), tau: rand(.025, .05) }); }
  const glow = { t: 0, a: .14, tau: tt + .06 }, end = tt + .25;
  bolt = { t0: T, strokes, glow, end, hold: !!o.hold }; hold = !!o.hold;
  boltMain.isVisible = boltBr.isVisible = true; boltMain.visibility = boltBr.visibility = 1;
  const A = clamp(1.25 * Math.pow(600 / (d + 300), .6), .3, 1);
  flashes.push({ t0: T, pulses: strokes.map(s => ({ t: s.t, a: s.a * A, tau: s.tau * 1.6 })).concat([{ t: 0, a: A * .25, tau: tt + .1 }]), end, hold: !!o.hold, A });
  tellSky(x - ci.cp.x, z - ci.cp.z, d, A, 'bolt');
  const th = o.thunder !== false && thunder(b.segs, ci.cp, { pan: panOf(ci, x, z) });
  lastBolt = T;
  return { kind, x, z, dist: d, amp: A, verts: nv, thunder: th, thunderIn: d / SOUND, buildMs: performance.now() - t0 };
}
/** Let a held bolt (strike({hold: true})) go out. */
export function release() { hold = false; if (bolt) bolt.hold = false; for (const f of flashes) f.hold = false; }

// a first, invisible strike compiles the bolt's shader before a real one needs it, so the first bolt doesn't stall
function warm() { boltSetup(); const ci = camInfo(); if (!ci) return; const p = [ci.cp.x + ci.f.x * 200, ci.cp.y, ci.cp.z + ci.f.z * 200];
  ribbons(boltMain, [{ pts: [p, [p[0], p[1] + 5, p[2]]], I: [0, 0], w: 1 }], ci.cp, ci.pxA, [0, 0, 0], 0);
  boltMain.isVisible = true; boltMain.visibility = .001; bolt = { t0: T, strokes: [], glow: { t: 0, a: 0, tau: 1 }, end: .3, warm: true };
  if (FX.actx && !NOISE.get(FX.actx)) setTimeout(() => FX.actx && noiseFor(FX.actx), 50); }

/** Every frame from main.ts. */
export function stepLightning(dt) {
  T += dt;
  const s = W.storm, r = W.rain;
  if (s > .2 && !warmed && scene.activeCamera) { warmed = 1; warm(); }
  if (scene.activeCamera && !hold) {
    // q: between the squalls the lightning comes about half as often (a flash every 15-20 s, a bolt every minute or
    // so); under a squall's black cloud it is as busy as ever. Applied to the time to the next one, as it is drawn.
    const q = .5 + .5 * clamp(W.squall || 0);
    // distant silent flicker while the storm is coming on (and now and then once it is here)
    if (s > .3) { nextFar -= dt; if (nextFar <= 0) { strike({ kind: 'far' }); const m = s < .65 ? 9 - 5 * smooth(.3, .55, s) : 12; nextFar = (rand(1.5, 2) + -Math.log(1 - Math.random()) * m) / q; } }
    // the storm's own lightning: more of it the heavier the storm and the rain; sheet flashes outnumber bolts two to one
    const k = Math.pow(smooth(.5, 1, s), 1.5) * (.6 + .4 * r);
    if (k > .02) { nextLocal -= dt;
      // a squall coming on cuts short a long wait drawn in the lull before it
      if (q > .9 && nextLocal > 10) nextLocal = 1 + Math.random() * 4;
      if (nextLocal <= 0) { const forceBolt = k > .7 && T - lastBolt > 38;
        if (forceBolt || Math.random() < .34) strike({ kind: 'bolt', near: Math.random() < .1 }); else strike({ kind: 'cloud' });
        nextLocal = (1.5 + -Math.log(1 - Math.random()) * Math.min(60, 5.5 / k - 1.5)) / q; } }
  }
  // the light of everything lit now
  let fl = 0;
  for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i], tau = T - f.t0;
    if (f.hold) { fl = Math.max(fl, f.A ?? f.pulses[0].a); continue; }
    if (tau > f.end) { flashes.splice(i, 1); continue; } fl += env(f.pulses, tau); }
  W.flash = clamp(fl);
  if (bolt) { const tau = T - bolt.t0;
    if (bolt.hold) { boltMain.visibility = boltBr.visibility = 1; }
    else if (tau > bolt.end) { boltMain.isVisible = boltBr.isVisible = false; bolt = null; }
    else { let first = 0, all = 0;
      // each stroke at full strength on the first frame it is due, then dying away (the branches only with the first)
      bolt.strokes.forEach((st, i) => { const d = tau - st.t; if (d < 0) return; const v = st.shown ? st.a * Math.exp(-d / st.tau) : st.a; st.shown = true; all += v; if (!i) first = v; });
      const g = bolt.glow.a * Math.exp(-tau / bolt.glow.tau) * (tau < bolt.end - .1 ? 1 : (bolt.end - tau) / .1);
      // the branches light with the first stroke; the later strokes run down the main channel alone
      boltMain.visibility = bolt.warm ? .001 : clamp(all + g); boltBr.visibility = bolt.warm ? 0 : clamp(first + .2 * (all - first) + g * .5);
      boltBr.isVisible = boltBr.visibility > .002; } }
}

/** Test hook: render the thunder of a bolt (or a sheet flash, kind 'cloud') dist metres off into an AudioBuffer, with
 *  an OfflineAudioContext, the same synth and a compressor set like the game's master. Starts 0.1 s before the first
 *  arrival. */
export async function renderThunder({ dist = 400, kind = 'bolt', sr = 44100, raw = false } = {}) {
  const L = { x: 0, y: 5, z: 0 }, segs = kind === 'cloud' ? makeCloudChannel(dist, 0) : makeBolt(dist, 0, dist).segs;
  const P = thunderPlan(segs, L, kind === 'cloud' ? { vol: .6, noCrack: true } : {});
  const ctx = new OfflineAudioContext(2, Math.ceil((P.dur + .6) * sr), sr), c = ctx.createDynamicsCompressor();
  c.threshold.value = -10; c.knee.value = 8; c.ratio.value = 6; c.attack.value = .003; c.release.value = .25; c.connect(ctx.destination);
  playThunder(ctx, raw ? ctx.destination : c, .1, P);
  return { buf: await ctx.startRendering(), plan: { delay: P.delay, dmin: P.dmin, dmax: P.dmax, dur: P.dur, vol: P.vol, crackK: P.crackK, lpRumble: P.lpRumble, bpPeal: P.bpPeal } };
}
