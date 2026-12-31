// @ts-nocheck
// Shot damage to the sails: each sail torn in its own places, by the shot that went through it.
//
// Round shot punches a small hole that starts to run along the weave. Canvas under load tears from there: the next shot
// close by, or simply one shot more in a sail that has had enough, opens a hole into a rip up and down the cloth, a corner of
// cloth folded back, and in the end a panel blown out down to the foot with ribbons left hanging in it. Chain shot slashes.
// So a ship's sails go from pricked to ragged, with a few wounds of different kinds in each sail and never a sieve.
//
// How it is kept: one picture per ship, a square of tiles, one tile for each sail (its corners in the sail's second uv set).
// Alpha is not the hole itself but how far the nearest torn edge is, so the edge stays sharp close up from few pixels, and
// the shader frays it (materials.ts Cloth). Only the pixels round a new wound are drawn, and sent to the graphics card.
// Sizes here are in metres on the cloth. Texture x runs foot to head, y across, as on the painted cloth (canvas.ts).
import { B, V3, engine, scene } from './core';
import { PHONE } from '../render/device';

const SIZE = PHONE ? 512 : 1024;
/** How far from a torn edge (m) its distance is told in alpha: .5 is the edge, 0 this far inside the hole, 1 this far off it. */
export const REACH = .4;
const PUCKER = 1.3;   // how far (m) from a tear's ends the cloth is puckered

let seed = (typeof performance !== 'undefined' ? performance.timeOrigin : 1) % 2147483647 | 0;
/** Its own dice, so that the look of the damage never touches the battle's. */
const roll = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * roll();
const either = () => roll() < .5 ? -1 : 1;
/** For test scripts: the same wounds every time. */
export const seedTears = v => { seed = v | 0; };

const hash = (n, s) => { let h = Math.imul(n | 0, 374761393) + Math.imul(s | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** A smooth random line, 0 to 1. */
const wander = (x, s) => { const i = Math.floor(x), f = x - i, g = f * f * (3 - 2 * f); return hash(i, s) * (1 - g) + hash(i + 1, s) * g; };
/** A torn edge's line (m): slow bends, and shorter steps where a few threads parted together. */
const ragged = (y, s, k) => (wander(y * 1.7, s) - .5) * .9 * k + (wander(y * 4.7, s + 7) - .5) * .55 * k + (wander(y * 9.5, s + 13) - .5) * .3 * k;

/* ---------- the kinds of wound: how far inside the hole a point is (m, negative outside), x across and y up from its middle ---------- */
const KINDS = {
  // a ball's hole, the weave split a little way up, down and to the sides of it
  hole(w, x, y) {
    const a = (Math.atan2(y, x) / (2 * Math.PI) + 1) * 7, i = Math.floor(a), g = a - i; let d = w.r * (.72 + .56 * (hash(i % 7, w.s) * (1 - g) + hash((i + 1) % 7, w.s) * g)) - Math.hypot(x, y);
    for (let k = 0; k < 4; k++) { const L = w.slits[k]; if (!L) continue; const along = k < 2 ? (k ? -y : y) : (k === 3 ? -x : x), off = k < 2 ? x : y; if (along < 0 || along > L) continue;
      d = Math.max(d, w.r * .62 * Math.pow(1 - along / L, 1.25) - Math.abs(off + ragged(along * 2 + k * 9, w.s, .05))); }
    return d; },
  // a rip along the cloth (or, turned, a slash across it), gaping where the wind bags through it
  rip(w, x, y) {
    if (w.turn) { const c = Math.cos(w.turn), s = Math.sin(w.turn), q = x * c + y * s; y = y * c - x * s; x = q; }
    const L = w.up + w.down, t = (y + w.down) / L; if (t <= 0 || t >= 1) return -Math.max(-t, t - 1) * L - Math.abs(x) * .5 - .001;
    const h = w.gape * Math.pow(Math.sin(Math.PI * Math.pow(t, w.low)), .8), mid = w.lean * y + ragged(y * .5, w.s + 31, w.gape * 1.6), n = Math.min(1, h / .12);
    return Math.min(x - (mid - h + ragged(y, w.s, .16) * n), mid + h + ragged(y, w.s + 5, .16) * n - x); },
  // torn along two sides, the corner between them folded down and back over the sail
  wing(w, x, y) {
    const u = x * w.side, a = w.drop, b = w.wide; if (y > .1 || u < -.1) return -Math.hypot(Math.max(0, y), Math.max(0, -u)) - .001;
    const top = -y + ragged(u, w.s, .1), near = u + ragged(y, w.s + 5, .1);
    const f = 1 - u / b + y / a, bow = .12 * Math.sin(Math.PI * Math.max(0, Math.min(1, u / b)));
    return Math.min(top, near, (f - bow) * a * b / Math.hypot(a, b) + ragged(u - y, w.s + 11, .1)); },
  // a panel blown out, down to the foot and away, ribbons of it still hanging from the top
  burst(w, x, y) {
    const t = (w.up - y) / (w.up + w.down); if (t <= 0) return t * (w.up + w.down) - Math.abs(x) * .5 - .001;
    const h = w.gape * (.16 + .84 * Math.pow(Math.min(1, t), .85)) * Math.min(1, t * 6), mid = w.lean * (y - w.up) + ragged(y * .4, w.s + 31, w.gape * .5), n = Math.min(1, h / .2);
    let d = Math.min(x - (mid - h + ragged(y, w.s, .26) * n), mid + h + ragged(y, w.s + 5, .26) * n - x);
    for (const r of w.ribbons) { const end = r.len; if (t > end) continue;
      const cx = mid + r.at * h + ragged(y * .7, w.s + r.s, .22) * t, hw = r.wide * Math.pow(1 - t / end, .45) * (.75 + .5 * wander(y * 3, r.s)); d = Math.min(d, Math.abs(x - cx) - hw); }
    return d; },
};
const WEIGHT = { hole: .5, rip: 1, wing: 1, burst: 2 };
/** Where a wound reaches (m from its middle): [left, right, down, up]. */
function reachOf(w) {
  if (w.kind === 'hole') { const r = Math.max(w.r * 1.3, ...w.slits); return [r, r, r, r]; }
  if (w.kind === 'rip') { const L = Math.max(w.up, w.down), g = w.gape * 2 + .3; if (w.turn) return [L + g, L + g, L + g, L + g]; const e = Math.abs(w.lean) * L + g; return [e, e, w.down, w.up]; }
  if (w.kind === 'wing') { const q = Math.max(w.wide, w.drop) * 1.1; return [w.side > 0 ? .5 : q, w.side > 0 ? q : .5, q, .4]; }
  const e = w.gape * 1.6 + Math.abs(w.lean) * (w.up + w.down) + .4; return [e, e, w.down + 1, w.up]; }
/** The ends of its tears, where the strain gathers and the cloth puckers. */
function endsOf(w) {
  if (w.kind === 'hole') return w.slits[0] ? [[0, w.slits[0], .4]] : [];
  if (w.kind === 'wing') return [[0, -w.drop, .8], [w.side * w.wide, 0, .8]];
  if (w.kind === 'burst') return [[0, w.up, 1]];
  const c = Math.cos(w.turn || 0), s = Math.sin(w.turn || 0), at = y => [w.lean * y * c - y * s, w.lean * y * s + y * c, .9]; return [at(w.up), at(-w.down)]; }

const makeHole = (x, y, r) => ({ kind: 'hole', x, y, s: roll() * 1e6 | 0, r, slits: [between(1.3, 4) * r, between(1.2, 3.4) * r, roll() < .6 ? between(1.2, 2.6) * r : 0, roll() < .6 ? between(1.2, 2.6) * r : 0] });
const makeRip = (x, y, L) => { const u = between(.35, .6); return { kind: 'rip', x, y, s: roll() * 1e6 | 0, up: L * u, down: L * (1 - u), gape: L * between(.065, .12), lean: between(-.16, .16), low: between(.75, 1.15), turn: 0 }; };
const makeWing = (x, y, q) => ({ kind: 'wing', x, y, s: roll() * 1e6 | 0, side: either(), drop: q * between(.9, 1.5), wide: q * between(.55, .95) });
const makeSlash = (x, y, L) => ({ ...makeRip(x, y, L), gape: L * between(.05, .085), turn: either() * between(.6, 1.2) });
const makeBurst = (x, y, up, W) => ({ kind: 'burst', x, y, s: roll() * 1e6 | 0, up, down: y + .5, gape: Math.min(W * .17, between(.9, 1.7)), lean: between(-.1, .1),
  ribbons: Array.from({ length: 1 + Math.floor(roll() * 2.6) }, (_, i) => ({ at: -.62 + (i + roll() * .7) * .5, wide: between(.09, .22), len: between(.45, 1.05), s: roll() * 1e5 | 0 })) });

/** One ship's torn sails. from: another ship's (the player's, in the raid) to wear the same damage. */
export class Tears {
  constructor(name, from = null) {
    this.sails = []; this.from = from; this.worn = 0; this.hurt = false; this.dirty = null; this.at = -1e9;
    if (from) { this.now = from.now; this.tex = from.tex; return; }
    this.now = new Uint8Array(SIZE * SIZE * 4); this.clear();
    const t = this.tex = B.RawTexture.CreateRGBATexture(this.now, SIZE, SIZE, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
    t.name = name + 'Torn'; t.gammaSpace = false; t.hasAlpha = true; t.coordinatesIndex = 1; t.wrapU = t.wrapV = B.Texture.CLAMP_ADDRESSMODE; }
  clear() { new Uint32Array(this.now.buffer).fill(0xff008080); }   // (whole cloth: no tear in reach, no fold, no pucker)
  /** A sail that wears this ship's cloth. sail: ship.ts makeSail's own record { N, mesh, c (its corners), seen, loose }. */
  add(sail) { this.sails.push(sail); }
  /** All her sails are made: give each its tile. Nine tiles, or sixteen for a ship with more sails than that. */
  lay() {
    const n = this.grid = Math.max(3, Math.ceil(Math.sqrt(this.sails.length))), T = this.T = Math.floor(SIZE / n);
    this.sails.forEach((s, k) => { const M = s.N + 1, uv = new Float32Array(M * M * 2), x0 = (k % n) * T + 1.5, y0 = Math.floor(k / n) * T + 1.5, q = T - 3; s.tile = [(k % n) * T, Math.floor(k / n) * T];
      for (let i = 0, o = 0; i < M; i++) for (let j = 0; j < M; j++) { uv[o++] = (x0 + j / s.N * q) / SIZE; uv[o++] = (y0 + i / s.N * q) / SIZE; }
      s.mesh.setVerticesData(B.VertexBuffer.UV2Kind, uv, false, 2);
      s.wounds = []; if (this.from) s.loose = this.from.sails[k]?.loose || null; }); }
  /** Whole again, for the next battle. */
  mend() { if (this.from) return; for (const s of this.sails) { s.wounds = []; s.loose = null; } if (!this.hurt) return; this.hurt = false; this.dirty = null; for (let i = todo.length; i--;) if (todo[i].t === this) todo.splice(i, 1); this.clear(); this.send(0, 0, SIZE, SIZE); }

  /** A shot through her sails. big: a ball (else a grape shot); chain: chain shot; at, dir: where it was and the way it flew, in
   *  her own frame (root: her node); rig: what is left of her rig (100 to 0), for the worse off she is the further cloth runs.
   *  It tears the sail it went through, or, if its line meets none that is set, any one of them. */
  hit(big, chain = false, at = null, dir = null, root = null, rig = 100) {
    if (this.from) return; this.worn = 1 - Math.max(0, Math.min(100, rig)) / 100;
    this.strike(big, chain, at, dir, root);
    // her sails are to show how badly her rig is hurt, whatever hurt it: where they lag behind, something more gives way
    const due = this.worn * this.sails.length * 2.2; for (let i = 0; i < 2 && this.sails.reduce((a, s) => a + s.wounds.reduce((b, w) => b + (w.small ? .1 : WEIGHT[w.kind] + .5 * (w.grown || 0)), 0), 0) < due - 1; i++) this.strike(true); }
  /** The sails that are set (all of them while they are hidden, from the gunner's place on deck). */
  set() { const now = performance.now(), cut = this.sails.filter(s => s.c), out = cut.filter(s => now - s.seen < 1500 && s.mesh.isEnabled(false)); return out.length ? out : cut; }
  /** The first of them on a shot's line (as hit()), and how far along it (m): { s, u, v, far }, or null. belly: not where it would be if it hung flat, but where the cloth is, full of wind. */
  meets(at, dir, root, belly = false) { const wm = root.getWorldMatrix(), o = V3.TransformCoordinates(at, wm), d = V3.TransformNormal(dir, wm).normalize(); let best = null; for (const s of this.set()) { const h = cross(s, o, d); if (h && (!best || h.far < best.far)) best = h; }
    if (best && belly && !globalThis.__HEADLESS) { const inv = best.s.mesh.getWorldMatrix().clone().invert(), q = best.s.mesh.intersects(new B.Ray(V3.TransformCoordinates(o, inv), V3.TransformNormal(d, inv), 60), false, undefined, false, undefined, true); if (q?.hit) best.far = q.distance; }
    return best; }
  strike(big, chain = false, at = null, dir = null, root = null) {
    const set = this.set(); if (!set.length) return; let best = at && root ? this.meets(at, dir, root) : null;
    if (!best) { const area = s => { const m = size(s); return (m.foot + m.head) * m.high; }; let r = roll() * set.reduce((a, s) => a + area(s), 0), s = set[0]; for (const q of set) { s = q; if ((r -= area(q)) <= 0) break; }
      best = { s, u: between(.12, .88), v: between(.12, .85) }; }
    this.tear(best.s, best.u, best.v, big, chain); }

  /** Damage sail s at u across and v up (0 to 1). */
  tear(s, u, v, big = true, chain = false) {
    const m = size(s), W = m.foot + (m.head - m.foot) * v; if (W < .8 || m.high < .8) return;
    const wide = y => m.foot + (m.head - m.foot) * Math.max(0, Math.min(1, y / m.high)), x = (u - .5) * W, y = v * m.high, L = s.wounds, area = (m.foot + m.head) / 2 * m.high;
    // (small sails are torn on their own scale)
    const k = Math.max(.45, Math.min(1.15, Math.sqrt(area) / 11)) * (1 + .35 * this.worn);
    if (!big) { if (L.filter(w => w.small).length < 9) this.put(s, { ...makeHole(x, y, between(.05, .09)), small: true }, m); return; }
    s.hits = L.length ? s.hits + 1 : 1;
    if (chain) { if (L.filter(w => w.turn).length < 2) { this.put(s, makeSlash(x, y, between(2.4, 4.6) * k), m); return; } }
    // one shot more in cloth that is already torn, close to a wound or in a sail that has as many as it can carry: the nearest
    // wound runs instead
    const holes = L.filter(w => !w.small), near = holes.map(w => ({ w, d: Math.hypot(w.x - x, w.y - y) })).sort((a, b) => a.d - b.d), room = Math.max(3, Math.min(6, Math.round(area / 26)));
    if (near.length && (near[0].d < 1.5 * k || holes.length >= room || roll() < .12 + .06 * s.hits)) { let n = this.worn > .45 ? 2 : 1; for (let i = 0; i < n; i++) near.some(({ w }) => this.grow(s, w, m, k, wide)) || (n = 0); if (n) return; }
    if (holes.length > room + 3) return;
    const r = roll();
    this.put(s, r < .5 ? makeHole(x, y, between(.16, .27) * k) : r < .78 ? makeRip(x, y, between(1.5, 2.7) * k) : makeWing(x, y, between(.75, 1.2) * k), m); }
  /** A wound that opens further. False: it is as big as it gets. */
  grow(s, w, m, k, wide) { const W = wide(w.y);
    if (w.kind === 'hole' && !w.small) { Object.assign(w, { ...(roll() < .68 ? makeRip(w.x, w.y, between(2.2, 4) * k) : makeWing(w.x, w.y, between(1, 1.6) * k)) }); this.put(s, w, m, false); return true; }
    if (w.kind === 'burst') { if ((w.grown || 0) >= 1 + 3 * this.worn) return false; w.grown = (w.grown || 0) + 1;
      const up = Math.min(m.high * .9 - w.y, w.up + between(.5, 1.6) * k); w.up = Math.max(w.up, up); w.gape = Math.min(W * .3, w.gape * between(1.2, 1.5)); this.put(s, w, m, false); return true; }
    const bursts = s.wounds.filter(q => q.kind === 'burst').length, low = w.y - (w.down ?? w.drop);
    if (bursts < (this.worn > .6 ? 3 : 2) && low < m.high * .45 && w.y < m.high * .8 && (w.grown || roll() < .5)) { Object.assign(w, makeBurst(w.x, w.y, (w.up || .2) + between(.2, 1) * k, W), { grown: 0 }); w.y = Math.max(w.y, .8); w.down = w.y + .5; this.put(s, w, m, false); return true; }
    if ((w.grown || 0) >= 2) return false; w.grown = (w.grown || 0) + 1;
    if (w.kind === 'rip') { const f = between(1.25, 1.6); w.up = Math.min(w.up * f, m.high - w.y); w.down = Math.min(w.down * f, w.y + .3); w.gape *= between(1.15, 1.4); }
    else { w.drop *= between(1.2, 1.5); w.wide = Math.min(w.wide * between(1.1, 1.35), W * .3); }
    this.put(s, w, m, false); return true; }

  /** Have a wound drawn into its sail's tile (over what is there: wounds only ever open), as it is now. */
  put(s, w, m, fresh = true) { if (fresh) s.wounds.push(w); this.hurt = true; if (!globalThis.__HEADLESS) todo.push({ t: this, s, w: { ...w }, m, i: -1 }); this.slacken(s, w, m); }
  /** Draw a wound row by row until the time is up. True: done. */
  draw(job, until) {
    const { s, w, m } = job, T = this.T, q = T - 3, [tx, ty] = s.tile, d = this.now, f = KINDS[w.kind], blown = w.kind === 'burst' || w.kind === 'rip';
    if (job.i < 0) { const [l, r, dn, up] = reachOf(w), ends = endsOf(w), ey = ends.map(e => e[1]), ex = ends.map(e => e[0]);
      Object.assign(job, { ends, l: Math.max(l + REACH, PUCKER - Math.min(0, ...ex)), r: Math.max(r + REACH, PUCKER + Math.max(0, ...ex)), lo: T, hi: 0,
        i0: Math.max(0, Math.floor((w.y - Math.max(dn + REACH, PUCKER - Math.min(0, ...ey))) / m.high * q)), i1: Math.min(T - 1, Math.ceil((w.y + Math.max(up + REACH, PUCKER + Math.max(0, ...ey))) / m.high * q) + 2) }); job.i = job.i0; }
    for (; job.i <= job.i1; job.i++) { if ((job.i & 3) === 0 && performance.now() > until) return false;
      const i = job.i, v = (i - 1) / q, W = m.foot + (m.head - m.foot) * v, y = v * m.high - w.y; if (W < .05) continue;
      const j0 = Math.max(0, Math.floor(((w.x - job.l) / W + .5) * q)), j1 = Math.min(T - 1, Math.ceil(((w.x + job.r) / W + .5) * q) + 2); if (j0 < job.lo) job.lo = j0; if (j1 > job.hi) job.hi = j1;
      for (let j = j0; j <= j1; j++) { const x = ((j - 1) / q - .5) * W - w.x, o = ((ty + j) * SIZE + tx + i) * 4, e = f(w, x, y);
        // alpha: the way to the edge
        const a = Math.max(0, Math.min(255, 127.5 - e / REACH * 127.5)); if (a < d[o + 3]) d[o + 3] = a;
        if (e < 0 && e > -REACH) { // green: the torn edge curls, light on one lip and dark on the other
          const c = 128 + 110 * Math.exp(e / .11) * (blown ? (x > w.lean * y ? -1 : 1) : (x + y > 0 ? -1 : 1)); if (Math.abs(c - 128) > Math.abs(d[o + 1] - 128)) d[o + 1] = c; }
        // blue: cloth lying double, where a corner has folded back
        if (w.kind === 'wing') { const u2 = x * w.side / w.wide, v2 = -y / w.drop, g = u2 + v2; if (g > .93 && u2 > .06 && v2 > .06) { const b = 255 * Math.min(1, (g - .93) / .06) * Math.max(0, Math.min(1, (1.62 - g - .25 * Math.abs(u2 - v2) + ragged(x * 2, w.s + 3, .12)) / .05)); if (b > d[o + 2]) d[o + 2] = b; } }
        // red: puckers drawn out of the tear's ends
        let p = 0; for (const [ex, ey, amp] of job.ends) { const dx = x - ex, dy = y - ey, dd = dx * dx + dy * dy; if (dd >= PUCKER * PUCKER) continue; const n = 1 - Math.sqrt(dd) / PUCKER; p += amp * Math.sin(Math.atan2(dx, dy) * 5 + (w.s % 7)) * n * n * Math.min(1, dd * 25); }
        if (p) d[o] = Math.max(0, Math.min(255, d[o] + p * 46)); } }
    if (job.lo <= job.hi) this.mark(tx + job.i0, ty + job.lo, tx + job.i1 + 1, ty + job.hi + 1);
    return true; }
  /** The cloth round a big tear has lost its hold: it flogs (ship.ts makeSail adds loose to its shape, point by point). */
  slacken(s, w, m) { const g = w.kind === 'burst' ? 1 : w.kind === 'wing' ? .55 : w.kind === 'rip' ? Math.min(.6, w.gape * 1.6) : 0; if (!g) return;
    const N = s.N, M = N + 1, F = s.loose ||= new Float32Array(M * M), mid = w.kind === 'burst' ? (w.up - w.down) / 2 : 0, half = w.kind === 'burst' ? (w.up + w.down) / 2 : (w.up || w.drop) * .8;
    for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) { const v = j / N, W = m.foot + (m.head - m.foot) * v, dx = Math.max(0, Math.abs((i / N - .5) * W - w.x) - (w.gape || w.wide * .5)), dy = Math.max(0, Math.abs(v * m.high - w.y - mid) - half);
      const c = g * Math.exp(-(dx * dx + dy * dy) / 1.1) * Math.min(1, (1 - v) / .2) * Math.min(1, 2 * Math.hypot(Math.min(i, N - i) / N, v)); if (c > F[i * M + j]) F[i * M + j] = c; } }

  mark(x0, y0, x1, y1) { const q = this.dirty; if (!q) { this.dirty = [x0, y0, x1, y1]; waiting.add(this); }
    else { q[0] = Math.min(q[0], x0); q[1] = Math.min(q[1], y0); q[2] = Math.max(q[2], x1); q[3] = Math.max(q[3], y1); } }
  /** That part of the picture goes to the graphics card. */
  send(x0, y0, x1, y1) {
    if (globalThis.__HEADLESS) return;   // (the battle lab draws nothing)
    const w = x1 - x0, h = y1 - y0, all = w === SIZE && h === SIZE, part = all ? this.now : new Uint8Array(w * h * 4);
    if (!all) for (let r = 0; r < h; r++) part.set(this.now.subarray(((y0 + r) * SIZE + x0) * 4, ((y0 + r) * SIZE + x1) * 4), r * w * 4);
    engine.updateTextureData(this.tex.getInternalTexture(), part, x0, y0, w, h, 0, 0, true); }
}
/** Wounds still to be drawn, and ships with new ones waiting to be sent. A broadside can tear a dozen holes at once, so they are
 *  drawn a little a frame, and sent gathered: one ship's a frame at most, the same ship's no more than eight times a second. */
const todo = [], waiting = new Set(), GATHER = 125, SPARE = 2;   // (ms)
scene.onBeforeRenderObservable.add(() => { if (!todo.length && !waiting.size) return; const now = performance.now();
  while (todo.length && todo[0].t.draw(todo[0], now + SPARE)) { todo.shift(); if (performance.now() > now + SPARE) break; }
  for (const t of waiting) { if (now - t.at < GATHER) continue; waiting.delete(t); const q = t.dirty; t.dirty = null; if (q) { t.at = now; t.send(...q); } return; } });

/** A sail's size (m): along the foot and the head, and its height. */
function size(s) { const [a, b, c, d] = s.c, high = Math.hypot(a.x + b.x - c.x - d.x, a.y + b.y - c.y - d.y, a.z + b.z - c.z - d.z) / 2; return { foot: V3.Distance(a, b), head: V3.Distance(c, d), high }; }
/** Where a line (world: from o along d) goes through sail s, taken flat between its corners: { s, u, v, far }, or null. */
function cross(s, o, d) {
  const inv = s.mesh.getWorldMatrix().clone().invert(), p = V3.TransformCoordinates(o, inv), q = V3.TransformNormal(d, inv), [a, b, c, e] = s.c;
  const foot = b.subtract(a), rise = c.add(e).subtract(a).subtract(b).scale(.5), n = V3.Cross(foot, rise).normalize(), k = V3.Dot(q, n); if (Math.abs(k) < 1e-4) return null;
  const far = V3.Dot(a.subtract(p), n) / k; if (far < -5 || far > 60) return null;
  const at = p.add(q.scale(far)), up = V3.Cross(n, foot).normalize(), v = V3.Dot(at.subtract(a), up) / V3.Dot(rise, up); if (!(v > .03 && v < .96)) return null;
  const l = V3.Lerp(a, c, v), r = V3.Lerp(b, e, v), across = r.subtract(l), u = V3.Dot(at.subtract(l), across) / Math.max(1e-6, across.lengthSquared());
  return u > .04 && u < .96 ? { s, u, v, far } : null; }
