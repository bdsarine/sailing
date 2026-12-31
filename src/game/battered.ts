// @ts-nocheck
// Shot damage to a ship's side: planking really broken, in the hull's own materials, and it stays on her.
//
// Oak planking breaks along the grain. A fast ball leaves a neat dark hole; one that meets a frame breaks out a length of
// every strake it touches, each at its own place, in long splintered ends; where several fall close together the wood between
// them goes too, and what was three holes is one gap with the frames showing in it. Her bulwark has nothing behind it: shot
// takes it away down to the deck, rail and all, and leaves the stumps of its timbers standing. Spent balls bruise, glancing
// ones plough furrows, grape pocks her, and dirt and powder black run down from every wound with the spray.
//
// How it is kept: one small picture per ship, made with her first wound (a sound ship has none). Its left part is her two
// sides unrolled, stern to bow by height, starboard above port; its right part her stern, and a strip with her deck's height.
//   alpha: how far the nearest broken edge is, so that it stays sharp close up from few pixels (as in tears.ts)
//   red: bare, freshly broken wood      green: powder black, bruises and dirt      blue: where the planking itself lies
// The planking's place comes from the model (lines(), below). With it the shader tells her side from what stands inboard of it, and
// a hit finds the plank it struck without casting a ray at her.
// The shader (Wounds, at the foot) looks a pixel's place up in the picture and, inside a hole, follows the eye on through it:
// the broken thickness of the plank, the frames, the dark of the hold, or, above her deck, out the other side.
import { B, V3, engine, scene } from './core';
import { PHONE } from '../render/device';
import { benchmark } from '../render/benchmark';

const W = PHONE ? 512 : 1024, SIDE = Math.round(W * .86), TAIL = SIDE + 2, TW = W - TAIL;
/** How far (m) from a broken edge its distance is told in alpha: .5 is the edge, 1 this far inside the hole, 0 this far off it. */
const REACH = .5;
const AFT = 4, HIGH = 12;   // (m) what blue spans at the stern, and red in the deck's strip

let seed = (typeof performance !== 'undefined' ? performance.timeOrigin : 1) % 2147483647 | 0;
/** Its own dice, so that the look of the damage never touches the battle's. */
const roll = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * roll();
const hash = (n, s) => { let h = Math.imul(n | 0, 374761393) + Math.imul(s | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** A smooth random line, 0 to 1. */
const wander = (x, s) => { const i = Math.floor(x), f = x - i, g = f * f * (3 - 2 * f); return hash(i, s) * (1 - g) + hash(i + 1, s) * g; };
/** The splintered end of a strake (m): long points, no two alike. */
const teeth = (y, s) => { const u = wander(y * 6.5, s), v = wander(y * 15, s + 5); return (u * u - .3) * .42 + (v - .5) * .13; };
/** Rough patches that run with the grain, 0 to 1. */
const grain = (a, y, s) => { const j = Math.floor(y * 13), f = y * 13 - j; return wander(a * 2.6 + hash(j, s) * 9, s + j) * (1 - f) + wander(a * 2.6 + hash(j + 1, s) * 9, s + j + 1) * f; };

/* ================= her lines: where the planking lies, from the model ================= */
const LINES = new Map();
/** The planking of class C as the picture is laid out. hull: the meshes of her model's 'hull' part and its origin (model.ts), or
 *  nothing until it has loaded: then her class's own curves have to do. */
export function lines(C, hull = null) {
  const had = LINES.get(C.kind); if (had && (had.sound || !hull)) return had;
  const great = C.rig === 'ship', H = (great ? 512 : 256) / (PHONE ? 2 : 1), h = H / 2, z0 = C.Z0 - 2, z1 = C.Z1 + (great ? 3 : 1.6), y0 = -1.2;
  let top = 0; for (let s = -1; s <= 1; s += .05) top = Math.max(top, C.topY(s));
  const L = { sound: !!hull, C, H, h, z0, dz: (z1 - z0) / SIDE, y0, dy: (top + 1.1 - y0) / h, xb: C.BEAM + .8, dx: 2 * (C.BEAM + .8) / TW, zs: C.Z0 - 3, wide: C.BEAM + 1.2,
    // how thick her side is at the bulwark, and how broad a strake (the sloop's and brigantine's as their planks are painted)
    thick: great ? .3 : .16, S: great ? .29 : 4 / 22, side: new Float32Array(SIDE * h).fill(-1), tail: new Float32Array(TW * h).fill(1e9) };
  const t = i => (i + .5);
  if (hull) for (const m of hull.meshes) { if (!/hull_(side|black|bottom)|blue/.test(m.material?.name || '')) continue; const p = m.getVerticesData('position'), ix = m.getIndices(), o = hull.origin; if (!p || !ix) continue;
    for (let i = 0; i < ix.length; i += 3) { const q = [ix[i], ix[i + 1], ix[i + 2]].map(k => [p[k * 3] + o.x, p[k * 3 + 1] + o.y, p[k * 3 + 2] + o.z]), [a, b, c] = q;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n = Math.hypot(nx, ny, nz) || 1;
      if (Math.abs(nx) > .2 * n && a[0] + b[0] + c[0] > 0) fillIn(q.map(v => [(v[2] - z0) / L.dz, (v[1] - y0) / L.dy, v[0]]), SIDE, h, (k, x) => { if (x > L.side[k]) L.side[k] = x; });
      if (Math.abs(nz) > .5 * n && a[2] < C.Z0 + 3) fillIn(q.map(v => [(v[0] + L.xb) / L.dx, (v[1] - y0) / L.dy, v[2]]), TW, h, (k, z) => { if (z < L.tail[k]) L.tail[k] = z; }); } }
  else for (let j = 0; j < h; j++) for (let i = 0; i < SIDE; i++) { const z = z0 + t(i) * L.dz, y = y0 + t(j) * L.dy; if (z > C.Z0 && z < C.Z1) L.side[j * SIDE + i] = C.sideX ? C.sideX(z, y) : C.halfW(C.sAt(z)); }
  // what no plank covers (the ports, over the rail, ahead of her stem) goes by the nearest that there is
  spread(L.side, SIDE, h, v => v > 0, 0); spread(L.tail, TW, h, v => v < 1e8, C.Z0);
  const D = L.base = new Uint8Array(W * H * 4), put = (x, y, r, b) => { const o = (y * W + x) * 4; D[o] = r; D[o + 2] = Math.max(0, Math.min(255, Math.round(b * 255))); };
  for (let j = 0; j < h; j++) { for (let i = 0; i < SIDE; i++) { const b = L.side[j * SIDE + i] / L.wide; put(i, j, 0, b); put(i, h + j, 0, b); }
    for (let i = 0; i < TW; i++) { put(TAIL + i, j, 0, (L.tail[j * TW + i] - L.zs) / AFT); put(TAIL + i, h + j, Math.round(Math.max(0, Math.min(1, C.deckAt(Math.max(C.Z0 + .2, Math.min(C.Z1 - .2, z0 + t(i) / TW * (z1 - z0)))) / HIGH)) * 255), 0); } }
  L.z1 = z1; LINES.set(C.kind, L); return L; }
/** Every whole step inside a triangle of [x, y, value]. */
function fillIn([a, b, c], w, h, put) {
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(det) < 1e-9) return;
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - .5)), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0]) - .5)), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - .5)), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1]) - .5));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + .5 - a[0], py = y + .5 - a[1], u = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / det, v = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / det;
    if (u >= -.01 && v >= -.01 && u + v <= 1.01) put(y * w + x, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])); } }
function spread(g, w, h, ok, none) {
  for (let i = 0; i < w; i++) { let last = -1; for (let j = 0; j < h; j++) { const k = j * w + i; if (!ok(g[k])) { if (last >= 0) g[k] = g[last * w + i]; } else { if (last < 0) for (let q = 0; q < j; q++) g[q * w + i] = g[k]; last = j; } } }
  for (let j = 0; j < h; j++) { let last = -1; for (let i = 0; i < w; i++) { const k = j * w + i; if (!ok(g[k])) { if (last >= 0) g[k] = g[j * w + last]; } else { if (last < 0) for (let q = 0; q < i; q++) g[j * w + q] = g[k]; last = i; } } if (last < 0) g.fill(none, j * w, (j + 1) * w); } }
/** A value of a w by h grid between its steps. */
function read(g, w, h, x, y) { x = Math.max(0, Math.min(w - 1.001, x - .5)); y = Math.max(0, Math.min(h - 1.001, y - .5)); const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * w + i;
  return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + w] * (1 - u) + g[k + w + 1] * u) * v; }
const outAt = (L, z, y) => read(L.side, SIDE, L.h, (z - L.z0) / L.dz, (y - L.y0) / L.dy), aftAt = (L, x, y) => read(L.tail, TW, L.h, (x + L.xb) / L.dx, (y - L.y0) / L.dy);
/** The planking met from outside at lp (her own frame): over her side at that length and height, or, end, over her bow (1) or stern (-1).
 *  { at, nl }: the point, and the way out from it. */
export function plankAt(C, lp, end = 0) {
  const L = lines(C), { x, y, z } = lp, e = .25;
  if (end < 0) { const at = new V3(x, y, aftAt(L, x, y)); return { at, nl: new V3((aftAt(L, x + e, y) - aftAt(L, x - e, y)) / 2 / e, (aftAt(L, x, y + e) - aftAt(L, x, y - e)) / 2 / e, -1).normalize() }; }
  let s = Math.sign(x) || 1, zz = z; if (end > 0) { zz = L.z1; while (zz > C.Z1 - 9 && outAt(L, zz, y) < Math.abs(x) + .05) zz -= .1; }
  return { at: new V3(s * outAt(L, zz, y), y, zz), nl: new V3(s, -(outAt(L, zz, y + e) - outAt(L, zz, y - e)) / 2 / e, -(outAt(L, zz + e, y) - outAt(L, zz - e, y)) / 2 / e).normalize() }; }

/* ================= one ship's wounds ================= */
export class Battered {
  constructor(C) { this.C = C; this.on = false; this.tex = this.now = this.dirty = null; this.faces = null; this.big = C.rig === 'ship' ? 1.7 : 1; }
  /** Whole again, for the next battle. (The picture is kept for the next wound; while on is false nobody looks at it.) */
  mend() { if (!this.on) return; this.on = false; this.faces = this.dirty = null; waiting.delete(this); for (let i = todo.length; i--;) if (todo[i].b === this) todo.splice(i, 1); }
  wake() { if (this.on) return; const L = this.L = lines(this.C); this.on = true;
    // her two sides and her stern: which strakes are open from where to where, and the balls' holes and splits (long: how far)
    this.faces = [0, 1, 2].map(k => ({ k, rows: new Map(), balls: [], big: [], w: k < 2 ? SIDE : TW, tx: k < 2 ? 0 : TAIL, ty: k === 1 ? L.h : 0, a0: k < 2 ? L.z0 : -L.xb, da: k < 2 ? L.dz : L.dx }));
    if (this.now?.length !== L.base.length) { this.tex?.dispose(); this.tex = null; this.now = L.base.slice(); } else this.now.set(L.base);
    if (this.tex) this.soil(0, 0, W, L.H);
    else { const t = this.tex = new B.RawTexture(this.now, W, L.H, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE); t.name = 'battered'; t.gammaSpace = false; t.wrapU = t.wrapV = B.Texture.CLAMP_ADDRESSMODE; } }

  /** A shot has struck her at at (her own frame), out of the planking along nl. kind: hole, stave, furrow, dent or pock; r: the hole's radius (m);
   *  lean: how far it was going along the planking (-1 to 1, along up x nl). */
  strike(at, nl, kind, r, lean) {
    if (globalThis.__HEADLESS) return; this.wake();
    const stern = nl.z < -.7 && at.z < this.C.Z0 + 3, f = this.faces[stern ? 2 : at.x < 0 ? 1 : 0], a = stern ? at.x : at.z, y = at.y, k = Math.max(.35, Math.abs(stern ? nl.z : nl.x)), s = roll() * 1e6 | 0;
    const dir = (stern ? -1 : at.x < 0 ? 1 : -1) * (lean < 0 ? -1 : 1);   // (which way along the picture it was going)
    // (heavier shot into heavier wood: it comes out in greater lengths; and in a side already shaken every stave opens further along)
    const room = this.room(f), high = r * (this.big > 1 ? 1.5 : 1.1) * Math.sqrt(room); if (kind === 'stave') r *= (this.big > 1 ? 1.5 : 1.1) * (1 + Math.min(.5, f.big.length / 24)) * room;
    const w = { a, y, r, k, s, dir, room, high }; if (kind === 'hole' || kind === 'stave') this.breach(f, w, kind); else this[kind](f, w);
    if (kind !== 'pock') { this.weep(f, a, y - r * .6, r); if (!stern && roll() < .5) this.powder(f, a); } }

  /* ---------- broken through ---------- */
  /** How much more of a side may still go, 1 to .3: a long fight leaves her riddled and gaping, and still a ship with a side to her. */
  room(f) { let m = 0; for (const row of f.rows.values()) for (const q of row) m += q.r - q.l; const C = this.C; return Math.max(.3, Math.min(1, 1.5 - 4 * m * this.L.S / (f.k < 2 ? C.L * C.topY(0) : 2 * C.BEAM * C.topY(-1)))); }
  breach(f, w, kind) {
    const { C, L } = this, S = L.S, { a, y, r, k, room, high } = w, box = [a, a, y, y], n = f.big.length, top = f.k < 2 ? C.topY(C.sAt(a)) : C.topY(-1), deck = f.k < 2 ? C.deckAt(a) : C.deckAt(C.Z0 + .5);
    // (planks break along, not across: below the deck a gap is a strip, never more than four strakes high: where another shot goes in there it runs on fore and aft)
    const open = (j, l, q) => { if ((j + 1) * S < deck) { const m = (l + q) / 2; let run = 1; for (let i = j + 1; this.at(f, i, m); i++) run++; for (let i = j - 1; this.at(f, i, m); i--) run++; if (run > 4) { j += this.at(f, j - 1, m) ? -1 : 1; l -= between(0, .5) * this.big; q += between(0, .5) * this.big; } }
      this.part(f, j, l, q); box[0] = Math.min(box[0], l); box[1] = Math.max(box[1], q); box[2] = Math.min(box[2], j * S); box[3] = Math.max(box[3], (j + 1) * S); };
    let lo = Math.floor(y / S), hi = lo, L0 = a - r / k, R0 = a + r / k;
    if (kind === 'hole') { f.balls.push(w); box[0] -= 3 * r / k; box[1] += 3 * r / k; box[2] -= 1.5 * r; box[3] += 1.5 * r; }
    else { const m = Math.max(1, Math.min(4, Math.round(high * between(1, 1.9) / S))); lo = Math.floor(y / S - m / 2 + between(.1, .9)); hi = lo + m - 1;
      L0 = R0 = a; for (let j = lo; j <= hi; j++) { const l = a - r * between(.55, 1.5) / k, q = a + r * between(.55, 1.5) / k; open(j, l, q); L0 = Math.min(L0, l); R0 = Math.max(R0, q); }
      // (in a great ship's side, where a heavier shot shakes more of it, one strake may hold and those beyond it go as well, a little further along)
      if (this.big > 1 && roll() < .75 * room) { const up = roll() < .5 ? -1 : 1, from = up > 0 ? hi + 2 : lo - 2, c = a + between(-.9, .9) * r / k; for (let i = roll() < .5 ? 2 : 1; i--;) open(from + i * up, c - r * between(.4, 1.2) / k, c + r * between(.4, 1.2) / k); } }
    // close by an older wound the wood between them goes as well, the readier the more she has taken
    const g = (1 + Math.min(.7, n / 25)) * (this.big > 1 ? 1.5 : 1.1) * Math.sqrt(room); let near = null, far = 1; for (const q of f.big) { const d = Math.hypot((q.a - a) * k / (1.15 * g), (q.y - y) / (.5 * g)); if (d < far) { far = d; near = q; } }
    if (near && roll() < .85 * room) { const l = Math.min(a, near.a), q = Math.max(a, near.a), jl = Math.floor(Math.min(y, near.y) / S), jh = Math.floor(Math.max(y, near.y) / S);
      for (let j = jl; j <= jh; j++) { const b = l - between(.05, .45) * this.big / k, e = q + between(.05, .45) * this.big / k, t = roll(); if (t < .08) continue;   // (one strake may hold right across; another still hangs in from one end)
        if (t < .34) { const m = (e - b) * between(.4, .72); if (t < .21) open(j, b, b + m); else open(j, e - m, e); } else open(j, b, e); } if (roll() < .5) { const j = roll() < .5 ? jl - 1 : jh + 1, m = (l + q) / 2, v = (q - l) / 2 + .15; open(j, m - v * between(.3, 1), m + v * between(.3, 1)); }
      lo = Math.min(lo, jl); hi = Math.max(hi, jh); L0 = Math.min(L0, l); R0 = Math.max(R0, q); }
    // where nothing but the bulwark is over it, that goes too, rail and all, wider the higher
    const edge = (hi + 1) * S; if (y > deck - .1 && (edge > top - 1.3 * S || (kind === 'stave' && roll() < .7 * room)) && !(kind === 'hole' && edge < top)) { let l = L0, q = R0;
      for (let j = hi + 1; j * S < top + .9; j++) { if (j * S < top + .1) { l -= S * between(-.2, 1.25) * room / k; q += S * between(-.2, 1.25) * room / k; } open(j, l, q); } }
    f.big.push({ a, y }); if (f.big.length > 60) f.big.shift();
    if (kind === 'stave') this.grime(f, (L0 + R0) / 2, (lo + hi + 1) * S / 2, (R0 - L0) / 2 + .25 * this.big, (hi - lo + 1) * S / 2 + .2 * this.big);
    // the paint and the face of the wood come off round it, along the grain, further on one side than on the other
    const cx = (L0 + R0) / 2 + between(-.2, .2), wx = (R0 - L0) / 2 + between(.12, .45) * this.big, wy = (hi - lo + 1) * S / 2 + between(.04, .15) * this.big, cy = kind === 'hole' ? y : (lo + hi + 1) * S / 2, amp = kind === 'hole' ? .75 : 1;
    // and off a length of the next strake above or below, which sprang when these broke
    const j = roll() < .5 ? lo - 1 : hi + 1, sl = roll() < (kind === 'hole' ? .2 : .55) ? between(.35, 1) * this.big : 0, sm = cx + between(-.5, .5) * sl; if (sl) { box[0] = Math.min(box[0], sm - sl); box[1] = Math.max(box[1], sm + sl); }
    this.draw(f, box[0] - REACH, box[1] + REACH, box[2] - REACH, box[3] + REACH, (x, v) => { const e = Math.hypot((x - cx) / wx, (v - cy) / wy), h = Math.abs((v / S - j - .5) * 2.2), u = Math.abs(x - sm) / (sl || 1), strip = sl && h < 1 && u < 1 ? Math.max(0, 1.5 * grain(x, v, w.s + 9) - .25 - .8 * u * u) * Math.min(1, (1 - h) * 5) : 0;
      if (e > 1.6) { this.red = strip; return; } const q = grain(x, v, w.s);
      this.red = Math.max(strip, amp * Math.max(0, Math.min(1, (1.75 - e) * 1.1 * q - .12 - .25 * e))); this.green = .45 * Math.max(0, 1 - Math.abs(e - 1) * 1.6) * (1 - q); }); }
  /** The dirt that is blown out of her with the planks, and lies on her side all round where they were. */
  grime(f, a, y, wx, wy) { const s = roll() * 1e6 | 0, amp = between(.4, .7); this.draw(f, a - wx * 2, a + wx * 2, y - wy * 2.4, y + wy * 1.7, (x, v) => { const e = Math.hypot((x - a) / wx / 2, (v - y) / wy / (v < y ? 2.4 : 1.7)); this.green = e < 1 ? amp * (1 - e * e) * Math.max(0, 1.25 * grain(x, v, s) + .3 * wander(x * 3, s + 1) - .25) : 0; }, false); }
  /** Is strake j of face f open at a? */
  at(f, j, a) { const row = f.rows.get(j); if (row) for (const q of row) if (a > q.l && a < q.r) return true; return false; }
  /** Strake j is open from l to r. */
  part(f, j, l, r) { const row = f.rows.get(j) || f.rows.set(j, []).get(j), q = row.find(q => l < q.r + .08 && r > q.l - .08); if (!q) { row.push({ l, r, s: roll() * 1e6 | 0 }); return; }
    q.l = Math.min(q.l, l); q.r = Math.max(q.r, r); for (let i = row.length; i--;) { const o = row[i]; if (o !== q && o.l < q.r + .08 && o.r > q.l - .08) { q.l = Math.min(q.l, o.l); q.r = Math.max(q.r, o.r); row.splice(i, 1); } } }
  /** How far inside a hole a point of face f is (m, negative outside). balls: those near enough to matter. */
  deep(f, balls, a, y) { const S = this.L.S, k = Math.floor(y / S), J = this.big > 1 ? 1.5 : 1.1; let d = -REACH;
    for (const b of balls) { const u = (a - b.a) * b.k, v = y - b.y; if (Math.abs(u) > 1.3 || Math.abs(v) > 1) continue;
      const w = (Math.atan2(v, u) / 6.28319 + 1) * 7, i = Math.floor(w), g = w - i, e = b.r * (.8 + .45 * (hash(i % 7, b.s) * (1 - g) + hash((i + 1) % 7, b.s) * g)) - Math.hypot(u * .92, v * 1.04); if (e > d) d = e;
      // (split along the grain, further the way it was going)
      const L = b.long || b.r * (u * b.dir > 0 ? 3.2 : 1.8) * (.6 + hash(3, b.s)), q = b.r * .62 * (1 - Math.abs(u) / L) - Math.abs(v - (hash(u > 0 ? 5 : 6, b.s) - .5) * b.r * 1.1); if (Math.abs(u) < L && q > d) d = q; }
    if (!f.rows.size) return d;
    let here = -REACH; const row = f.rows.get(k); if (row) for (const q of row) here = Math.max(here, Math.min(a - q.l - J * teeth(y, q.s), q.r - J * teeth(y, q.s + 9) - a));
    if (here > 0) { for (let j = k + 1, e = (k + 1) * S - y; e < here; j++, e += S) if (!this.at(f, j, a)) here = e; for (let j = k - 1, e = y - k * S; e < here; j--, e += S) if (!this.at(f, j, a)) here = e; return Math.max(d, here); }
    d = Math.max(d, here);
    for (let j = k - 1; ; j--) { const e = y - (j + 1) * S; if (e >= -d) break; const L = f.rows.get(j); if (L) for (const q of L) d = Math.max(d, -Math.hypot(Math.max(q.l - a, a - q.r, 0), e)); }
    for (let j = k + 1; ; j++) { const e = j * S - y; if (e >= -d) break; const L = f.rows.get(j); if (L) for (const q of L) d = Math.max(d, -Math.hypot(Math.max(q.l - a, a - q.r, 0), e)); }
    return d; }

  /* ---------- not through ---------- */
  /** A long gouge, bitten in where it first touched and running out to where the ball flew off, the plank split open along the deepest of it. */
  furrow(f, w) { const { a, y, r, k, s, dir } = w, L = r * between(7, 12) / k, bend = between(-.08, .08), at = -.35 * L, wide = r * between(.75, 1.1);
    const l = Math.min(dir * at, dir * (at + L)), q = Math.max(dir * at, dir * (at + L)); f.balls.push({ ...w, y: y + r * .2, r: r * .34, long: L * between(.24, .4) });
    this.draw(f, a + l, a + q, y - r * 2.4, y + r * 2.4, (x, v) => { const u = ((x - a) * dir - at) / L; if (u <= 0 || u >= 1) return; const h = wide * Math.pow(Math.sin(Math.PI * Math.pow(u, .62)), .75) * (.6 + .8 * wander(x * 9, s)), m = v - y - bend * u, e = Math.abs(m + (wander(x * 5, s + 3) - .5) * .05) / h, n = grain(x, v, s);
      this.red = Math.max(0, Math.min(1, (1.3 - e) * 2.2)) * (.35 + .75 * n); this.green = .9 * Math.max(0, 1 - Math.abs(m / h - .3) * 1.7) * (1.15 - u) * (.4 + .8 * n); });
    if (roll() < .5) this.breach(f, { ...w, a: a + dir * L * between(0, .3), r: r * .7 }, 'hole'); }
  /** The mark of a ball that had not the force to go in: a dark bruise, the plank started and cracked beside it. */
  dent(f, w) { const { a, y, r, k, s } = w, R = r * between(.9, 1.3), low = between(-.5, .5) * r;
    f.balls.push({ ...w, y: y + low, r: r * .2, long: r * between(2.5, 5) });
    this.draw(f, a - R * 6 / k, a + R * 6 / k, y - R * 2, y + R * 2, (x, v) => { const u = (x - a) * k / R, q = (v - y) / R, n = grain(x, v, s), e = Math.hypot(u * .9, q) * (.8 + .45 * n), long = Math.max(0, 1 - Math.abs(u) / 5) * Math.max(0, 1 - Math.abs((v - y - low) / R + (n - .5) * .7) * 1.6);
      this.red = Math.max(.8 * Math.max(0, 1 - Math.abs(e - 1) * 3) * Math.max(0, n * 1.8 - .5 - q * .4), long * n); this.green = e < 1.1 ? .9 * Math.min(1, (1.1 - e) * 2.4) : 0; }); }
  /** One of a round of grape: a hole a thumb would stop, a few chips off round it. */
  pock(f, w) { const { a, y, r, k, s } = w, R = Math.max(r * 1.6, Math.max(f.da, this.L.dy) * .9); if (f.balls.length < 140) f.balls.push({ ...w, r: r * between(.8, 1.15) });
    this.draw(f, a - R * 3 / k, a + R * 3 / k, y - R * 2, y + R * 2, (x, v) => { const e = Math.hypot((x - a) * k / R * .7, (v - y) / R); this.red = Math.max(0, 1.3 - e) * grain(x, v, s) * 1.1; this.green = Math.max(0, 1 - e * 1.2); }); }

  /* ---------- dirt ---------- */
  /** What runs down from a wound: old bilge dirt and tar, in crooked streaks. */
  weep(f, a, y, r) { for (let i = 1 + Math.floor(roll() * (r > .25 ? 3.4 : 1.6)); i--;) this.run(f, a + between(-1.3, 1.3) * r, y + between(-.3, .2) * r, between(.6, 2.1) * this.big, between(.035, .1) * this.big * this.big + r * .1, between(.5, .95)); }
  run(f, a, y, long, wide, amp) { const s = roll() * 1e6 | 0, y1 = Math.max(this.L.y0 + .3, y - long);
    this.draw(f, a - wide * 3, a + wide * 3, y1, y, (x, v) => { const u = (y - v) / long, e = Math.abs(x - a - (wander(v * 2.3, s) - .5) * wide * 2) / (wide * (.6 + .7 * u)); this.green = amp * Math.min(1, u * 9) * (1 - u) * Math.exp(-e * e) * (.55 + .9 * wander(x * 24, s + 1)); }, false); }
  /** Her own powder, burnt on round the nearest port and washed down from it. */
  powder(f, a) { const C = this.C, near = (C.GUN_LIST || C.GUN_Z.map(z => ({ z, y: C.topY(C.sAt(z)) - .25 }))).map(g => ({ ...g, d: Math.abs(g.z - a) + roll() * 5 })).reduce((p, q) => q.d < p.d ? q : p), s = roll() * 1e6 | 0, R = between(.38, .6) * this.big, amp = between(.5, .9), g = this.L.S;
    this.draw(f, near.z - R * 1.6, near.z + R * 1.6, near.y - R * 1.5, near.y + R * 1.5, (x, v) => { const e = Math.hypot((x - near.z) / R, (v - near.y - .1) / R / .9); this.green = amp * Math.max(0, 1.3 - e) * (.4 + grain(x, v, s)); }, false);
    this.run(f, near.z + between(-.2, .2), near.y - g, between(.8, 2.2) * this.big, between(.08, .15) * this.big, amp); }

  /* ---------- into the picture ---------- */
  /** Have the piece from a to b along face f, c to d up it, drawn: ink(a, y) sets this.red and this.green there; edge: work out where the holes' edges are afresh. */
  draw(f, a, b, c, d, ink, edge = true) { const { L } = this, x = v => (v - f.a0) / f.da, y = v => (v - L.y0) / L.dy;
    todo.push({ b: this, f, ink, edge, x0: Math.max(0, Math.floor(x(a))), x1: Math.min(f.w - 1, Math.ceil(x(b))), y: Math.max(0, Math.floor(y(c))), y0: Math.max(0, Math.floor(y(c))), y1: Math.min(L.h - 1, Math.ceil(y(d))) }); }
  /** Row by row until the time is up. True: done. */
  work(q, until) { const { L, now: D } = this, f = q.f, y0 = L.y0 + q.y0 * L.dy, y1 = L.y0 + q.y1 * L.dy, a0 = f.a0 + q.x0 * f.da, a1 = f.a0 + q.x1 * f.da;
    if (q.edge) q.balls ||= f.balls.filter(b => b.a > a0 - 1.4 && b.a < a1 + 1.4 && b.y > y0 - 1 && b.y < y1 + 1);
    for (; q.y <= q.y1; q.y++) { if (!(q.y & 1) && performance.now() > until) return false; const v = L.y0 + (q.y + .5) * L.dy; let o = ((f.ty + q.y) * W + f.tx + q.x0) * 4;
      for (let i = q.x0; i <= q.x1; i++, o += 4) { const u = f.a0 + (i + .5) * f.da; this.red = this.green = 0; q.ink(u, v);
        if (this.red > 0) D[o] = Math.max(D[o], Math.min(255, this.red * 255)); if (this.green > 0) D[o + 1] = Math.min(255, D[o + 1] + Math.min(1, this.green) * (255 - D[o + 1]));
        if (q.edge) D[o + 3] = Math.max(0, Math.min(255, 127.5 + this.deep(f, q.balls, u, v) / REACH * 127.5)); } }
    if (q.x1 >= q.x0 && q.y1 >= q.y0) this.soil(f.tx + q.x0, f.ty + q.y0, f.tx + q.x1 + 1, f.ty + q.y1 + 1); return true; }
  /** That part of the picture is to go to the graphics card. */
  soil(x0, y0, x1, y1) { const q = this.dirty; waiting.add(this); if (!q) this.dirty = [x0, y0, x1, y1]; else { q[0] = Math.min(q[0], x0); q[1] = Math.min(q[1], y0); q[2] = Math.max(q[2], x1); q[3] = Math.max(q[3], y1); } }
  send() { const [x0, y0, x1, y1] = this.dirty, w = x1 - x0, h = y1 - y0, all = w === W, part = all ? this.now.subarray(y0 * W * 4, y1 * W * 4) : new Uint8Array(w * h * 4); this.dirty = null;
    if (!all) for (let r = 0; r < h; r++) part.set(this.now.subarray(((y0 + r) * W + x0) * 4, ((y0 + r) * W + x1) * 4), r * w * 4);
    engine.updateTextureData(this.tex.getInternalTexture(), part, x0, y0, w, h, 0, 0, false); }
}
/** Pieces still to be drawn and pictures to be sent: a broadside is worked in over a few frames, behind its own dust, and one ship's picture a frame is sent. */
const todo = [], waiting = new Set(), SPARE = 2;   // (ms a frame)
// (by the engine's frames, not the battle's: in a raid it is the raid's scene that is drawn)
engine.onBeginFrameObservable.add(() => { if (!todo.length && !waiting.size) return; const until = benchmark ? Infinity : performance.now() + SPARE;
  while (todo.length && todo[0].b.work(todo[0], until)) { todo.shift(); if (performance.now() > until) break; }
  for (const b of waiting) { if (todo.length && todo[0].b === b && todo.length < 40) continue; waiting.delete(b); b.send(); return; } });

/* ================= in the hull's materials ================= */
/** The hull's materials that shot breaks: planking (0) or anything else (1). */
const BREAKS = { hull_side: 0, hull_black: 0, hull_bottom: 0, blue: 0, hull_inner: 0, glass: 1, wale: 1, wood: 1, gilt: 1, frieze: 1, netting: 1, port_red: 1 };
const HOW = { plank: 0, trim: 1, frame: 2, glass: 3 };
/** How a material breaks where it is on part (of the model): 'plank': seen into; 'trim': fixed on the planking or standing on her rail, it goes with the plank; 'frame': of the
 *  hull itself (her stem, the linings of the ports), gone above her deck, dark below it, for nothing closes her behind it; 'glass'; 'gun': the same wood, on a gun: whole.
 *  null: not touched by any of this. (They all have one shader, and only what it is told differs.) */
export const wornAs = (key, part) => BREAKS[key] === undefined ? null : /^guns?_/.test(part) ? 'gun' : key === 'glass' ? 'glass' : part !== 'hull' ? 'trim' : BREAKS[key] ? 'frame' : 'plank';
/** Give material m (a ship's own, model.ts) the ship's wounds. root(): the ship's node. */
export const woundable = (m, how, wounds, root) => new Wounds(m, how === 'gun' ? null : wounds, HOW[how] ?? 1, root);

let sound = null; const blank = () => sound ||= new B.RawTexture(new Uint8Array(4), 1, 1, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
/** Each ship's place in her own scene, turned about: worked out once a frame. */
const backs = new WeakMap(), backOf = (node, id) => { let q = backs.get(node); if (!q) backs.set(node, q = { m: new B.Matrix(), id: -1 }); if (q.id !== id) { q.id = id; node.getWorldMatrix().invertToRef(q.m); } return q.m; };

const f1 = v => { const s = String(+v.toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };
/** The sums, written once in GLSL's words with nothing in them that WGSL lacks; wgsl() turns the words. */
const TOOLS = `
float hH(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float hN(vec2 p){ vec2 i=floor(p); vec2 f=p-i; f=f*f*(3.-2.*f); return mix(mix(hH(i),hH(i+vec2(1.,0.)),f.x),mix(hH(i+vec2(0.,1.)),hH(i+vec2(1.,1.)),f.x),f.y); }
vec4 hAt(vec2 q){ float v=clamp((q.y-@A.z)*@A.w,.006,.494); return hTex(mix(vec2(clamp((q.x-@A.x)*@A.y,.001,${f1((SIDE - 1) / W)}),v+.5*hPort),vec2(clamp(${f1(TAIL / W)}+(q.x+@B.y)*@B.x,${f1((TAIL + 1) / W)},.999),v),hEnd)); }
float hDeck(vec2 q){ return hTex(vec2(${f1((TAIL + 1) / W)}+clamp((mix(q.x,@A.x+2.6,hEnd)-@A.x)*@D.x,0.,1.)*${f1((TW - 2) / W)},.75)).r*${f1(HIGH)}; }
float hRag(vec2 q){ return (hN(vec2(q.x*3.1,q.y*19.))-.5)*.13*hFine+(hN(vec2(q.x*9.,q.y*55.))-.5)*.06*hFiner; }
float hDeep(vec2 q){ return (hAt(q).a-.5)*${f1(2 * REACH)}+hRag(q); }
vec3 hTimber(vec2 q){ return vec3(.098,.07,.047)*(.55+.55*hN(vec2(q.x*38.,q.y*2.))+.35*hN(q*7.)); }
vec3 hOak(vec2 q,float k){ float s=hN(vec2(q.x*2.3,q.y*46.)); float n=hN(vec2(q.x*1.3+9.,q.y*6.)); return mix(vec3(.075,.054,.037),vec3(.27,.182,.098),clamp(k*(.25+.5*n+.5*s),0.,1.))*(.7+.55*s); }
`;
/** (Her rudder hangs before the middle of the stern, and is never shot away: she steers by it.) */
const LOOK = `
if(@C.x>.5){
vec3 hP=(@M*vec4(@POS,1.)).xyz; vec3 hV=-(@M*vec4(viewDirectionW,0.)).xyz; vec3 hW=fwidth(hP);
float hPx=hW.y+max(hW.x,hW.z)*.35; hFine=clamp(1.7-hPx*19.,0.,1.); hFiner=clamp(1.7-hPx*55.,0.,1.); hPort=step(hP.x,0.); hEnd=0.;
vec4 hD=hAt(hP.zy); float hIn=hD.b*@C.z-abs(hP.x); hD=hD*step(-1.9,hIn)*step(hIn,@D.z+.14);
if(hP.z<@B.z+6.){ hEnd=1.; vec4 hS=hAt(hP.xy); float hI=hP.z-@B.z-hS.b*${f1(AFT)}; hS=hS*step(-2.7,hI)*step(hI,@D.z+.2); hS=hS*(1.-step(hI,-.2)*step(abs(hP.x),.36)*step(hP.y,3.8)); if(hS.a>hD.a){ hIn=hI; }else{ hEnd=0.; } hD=max(hD,hS); }
if(hD.a+hD.r+hD.g>.03){
vec2 hQ=mix(hP.zy,hP.xy,hEnd); float hd=(hD.a-.5)*${f1(2 * REACH)}; if(hd>-.3){ hd=hd+hRag(hQ); }
if(hd>0.){
 float open=step(hDeck(hQ)+.02,hP.y);
 if(@C.y>.5){ if(open>.5||(hIn<-.03&&abs(@C.y-2.)>.5)){ discard; } surfaceAlbedo=vec3(.006,.005,.004); hGone=1.; }
 else{
  float into=mix(-hV.x*(1.-2.*hPort),hV.z,hEnd); vec2 go=mix(hV.zy,hV.xy,hEnd)/max(abs(into),.14); float T=@D.z; float t=T*.5;
  vec2 q=hQ+go*t; vec3 c=vec3(0.);
  /* the lip, splintered back into the thickness of the plank: broad and light where it faces up, narrower and in its own shade where it hangs over */
  float n=hN(vec2(hQ.x*5.,hQ.y*30.)); float low=step(hDeep(hQ-vec2(0.,.1)),0.); float lip=T*(.07+.4*n*n+.17*low);
  if(hd<lip){ c=hOak(vec2(hQ.x*3.,hQ.y),.6+.5*low)*mix(.6,1.1,low)*(1.-.5*hd/lip); hGone=.4; }
  else if(hDeep(q)<0.){
   /* the thickness itself, seen aslant: end grain, or, looked down on, its upper edge */
   float side=step(hDeep(vec2(q.x,hQ.y)),0.); float up=step(0.,-go.y);
   c=hOak(vec2(q.x*4.,hQ.y+hQ.x*.3),1.)*mix(mix(.3,1.,up),.62,side)*(.6+.6*hN(hQ*vec2(3.,29.))); hGone=.6; }
  else{
   /* her frames, standing across it; here and there one is shot through, and in the bulwark only stumps are left. They take the light, less of it close under the
      planks above and in the middle of a wide gap */
   vec2 r=hQ+go*T; float gap=@D.w; float rib=floor(q.x/gap); float at=rib*gap+gap*(.36+.28*hH(vec2(rib,3.))); float w=gap*.16; float far=r.x;
   float under=mix(1.,.42,step(hDeep(q+vec2(0.,.17)),0.)); float wide=smoothstep(.05,.36,hd); float lit=mix(mix(.72,.36,wide)*under,.95,open);
   /* (a stump stands as high over the sound planking below it, and hangs as low from that above, as it broke) */
   float jag=(hN(vec2(q.x*21.,at))-.5)*.13; float up=mix(.05,.55,hH(vec2(rib,8.)))+jag; float down=mix(.02,.35,hH(vec2(rib,5.)))+jag; float whole=(1.-open)*step(.2,hH(vec2(rib,13.)));
   float face=step(abs(q.x-at),w); float edge=at-sign(far-q.x)*w; float flank=step(0.,(edge-q.x)*sign(far-q.x))*step(0.,(far-edge)*sign(far-q.x));
   float qy=mix(q.y,r.y,.4*flank*(1.-face)); float foot=hDeep(vec2(at,qy-up)); float stands=max(whole,max(step(foot,0.),step(hDeep(vec2(at,qy+down)),0.)));
   if(face*stands>.5){ float tip=smoothstep(-.05,0.,foot)*(1.-whole); c=mix(hTimber(q)*1.35,hOak(q.yx,.6),tip*.7)*lit*(1.-.35*abs(q.x-at)/w); hGone=mix(.9,.8,open); }
   else if(flank*stands>.5){ c=hTimber(q.yx)*lit*.5; hGone=mix(1.,.8,open); }
   else{
    float deck=hDeck(r);
    if(open>.5){
     if(r.y<deck+.08){ c=hTimber(r.yx)*1.3; hGone=.8; }
     else if(hDeep(r)<0.){ c=hTimber(r.yx)*.8; hGone=.8; }
     else{ discard; } }
    else{
     /* a hand further in the planking inside the frames, and the edges of her decks; black only in the depth of it */
     vec2 b=hQ+go*(T+.3); float ledge=step(fract((deck-b.y)/2.1+.03),.08);
     c=mix(hOak(b,.3)*mix(.2,.022,wide)*(1.-.8*step(.9,fract(b.y/.25))),hOak(b,.7)*mix(.34,.12,wide),ledge)*under; hGone=1.; } } }
  /* the edge, softened over the pixel it falls in */
  float well=smoothstep(0.,hPx*1.5,hd); surfaceAlbedo=mix(hOak(hQ,.35+.5*hN(hQ*vec2(2.,9.))),c,well); hGone=hGone*well; hBare=1.-well; } }
else{
 float n=hN(vec2(hQ.x*4.3,hQ.y*24.)); float m=hN(vec2(hQ.x*1.7+31.,hQ.y*7.));
 float lip=(1.-smoothstep(.006,.03+.2*m*m,-hd))*smoothstep(.4,.72,m*.6+n*.5);
 hBare=clamp(max(lip*.9,smoothstep(.2,.62,hD.r*(.62+.75*n))),0.,1.);
 float crack=smoothstep(.34,.05,-hd)*smoothstep(.62,.72,hN(vec2(hQ.x*2.1+5.,hQ.y*52.)))*hFiner;
 /* a scar is cut into the wood: under its upper edge a shadow, its lower edge light, dark grooves where the grain tore */
 float cut=0.; if(hD.r>.04){ cut=hD.r-hAt(hQ+vec2(0.,.045)).r; }
 float torn=smoothstep(.45,.7,hN(vec2(hQ.x*1.9+3.,hQ.y*62.)))*hFiner;
 vec3 oak=hOak(hQ,.3+.65*m)*(1.-.5*torn)*(1.-.65*clamp(cut*1.8,0.,1.))*(1.+.3*clamp(-cut*1.5,0.,1.)); if(@C.y>2.5){ oak=vec3(.012,.013,.014); hBare=step(hH(floor(hQ*vec2(5.5,4.2))),smoothstep(-.42,-.05,hd)*.9+hD.r); hGone=hBare; }
 surfaceAlbedo=mix(surfaceAlbedo,oak,hBare*.9)*(1.-.65*crack);
 hSoot=clamp(hD.g*(.75+.5*n),0.,.8); surfaceAlbedo=mix(surfaceAlbedo,surfaceAlbedo*vec3(.2,.19,.18)+vec3(.0025),hSoot);
 hWet=smoothstep(1.3,.4,hP.y)*smoothstep(.05,.3,hD.g); surfaceAlbedo=surfaceAlbedo*(1.-.35*hWet);
} } }
`;
const wgsl = s => { const T = { float: 'f32', vec2: 'vec2f', vec3: 'vec3f', vec4: 'vec4f' };
  return s.replace(/\b(float|vec[234]) (\w+)\(([^)]*)\)\{/g, (_, t, n, a) => `fn ${n}(${a.split(',').map(q => { const [ty, nm] = q.trim().split(' '); return nm + '_: ' + T[ty]; }).join(',')})->${T[t]}{${a.split(',').map(q => { const nm = q.trim().split(' ')[1]; return `var ${nm}=${nm}_;`; }).join('')}`)
    .replace(/\b(float|vec[234]) (\w+)=/g, (_, t, n) => `var ${n}: ${T[t]}=`).replace(/\b(vec[234])\(/g, '$1f('); };
const NAMES = { M: 'hurtTo', A: 'hurtLay', B: 'hurtTail', C: 'hurtIs', D: 'hurtSide' };
const named = (s, web) => { const u = web ? 'uniforms.' : ''; return s.replace(/@POS/g, web ? 'fragmentInputs.vPositionW' : 'vPositionW').replace(/@([ABCDM])/g, (_, k) => u + NAMES[k]); };

class Wounds extends B.MaterialPluginBase {
  constructor(m, wounds, role, root) { super(m, 'Wounds', 320, { WOUNDS: false }); this.wounds = wounds; this.role = role; this.root = root; this._enable(true); }
  prepareDefines(defines) { defines.WOUNDS = true; }
  getClassName() { return 'Wounds'; }
  isCompatible() { return true; }
  getSamplers(list) { list.push('hurtSampler'); }
  hasTexture(t) { return !!this.wounds?.tex && t === this.wounds.tex; }
  getUniforms(lang) { const ubo = [['hurtTo', 16, 'mat4'], ['hurtLay', 4, 'vec4'], ['hurtTail', 4, 'vec4'], ['hurtIs', 4, 'vec4'], ['hurtSide', 4, 'vec4']].map(([name, size, type]) => ({ name, size, type }));
    return { ubo, fragment: lang === B.ShaderLanguage.WGSL ? '' : ubo.map(u => `uniform ${u.type} ${u.name};`).join('\n') }; }
  bindForSubMesh(ubo, sc) { const w = this.wounds, on = !!w?.on;
    ubo.setTexture('hurtSampler', on ? w.tex : blank()); ubo.updateFloat4('hurtIs', on ? 1 : 0, this.role, on ? w.L.wide : 1, 0); if (!on) return; const L = w.L;
    ubo.updateMatrix('hurtTo', backOf(this.root(), sc.getFrameId())); ubo.updateFloat4('hurtLay', L.z0, 1 / L.dz / W, L.y0, 1 / L.dy / L.H);
    ubo.updateFloat4('hurtTail', 1 / L.dx / W, L.xb, L.zs, 0); ubo.updateFloat4('hurtSide', 1 / (L.z1 - L.z0), 0, L.thick, L.thick > .2 ? .82 : .62); }
  getCustomCode(type, lang) { if (type !== 'fragment') return null; const web = lang === B.ShaderLanguage.WGSL, tr = web ? wgsl : s => s;
    const vars = ['hGone', 'hBare', 'hSoot', 'hWet', 'hPort', 'hEnd', 'hFine', 'hFiner'].map(n => web ? `var<private> ${n}: f32=0.;` : `float ${n}=0.;`).join('');
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: (web ? 'var hurtSamplerSampler: sampler;var hurtSampler: texture_2d<f32>;\nfn hTex(uv: vec2f)->vec4f{ return textureSampleLevel(hurtSampler,hurtSamplerSampler,uv,0.); }\n' : 'uniform sampler2D hurtSampler;\nvec4 hTex(vec2 uv){ return textureLod(hurtSampler,uv,0.); }\n') + vars + named(tr(TOOLS), web),
      CUSTOM_FRAGMENT_UPDATE_ALPHA: named(tr(LOOK), web),
      // broken wood has no varnish and no gold on it; where dirty water runs it shines
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `{${web ? 'let' : 'float'} dry=max(hBare,max(hGone,hSoot*.8));metallicRoughness.r*=1.-dry;metallicRoughness.g=mix(mix(metallicRoughness.g,.94,dry),.3,hWet*.6);}`,
      // (nor does the sky shine in the dark of a hole)
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'finalEmissive*=1.-max(hGone,max(hBare*.6,hSoot*.85));\n#ifdef REFLECTION\nfinalRadianceScaled*=1.-max(hGone,hBare*.6);\n#endif\n#ifdef SPECULARTERM\nfinalSpecularScaled*=1.-hGone;\n#endif\n' }; }
}
