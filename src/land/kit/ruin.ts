// @ts-nocheck
// Buildings broken by round shot. No ready-made ruins: the building's own faces, as the town was built (townData.ts), are looked over
// where it has been struck, course by course as a mason would lay them, and what the shot has brought down is left out. What is left
// gets the thickness of its wall along every broken edge, an inner side and a floor, so that a hole looks into a room; where the
// tiles have gone the rafters and battens stand bare; and all that fell lies in heaps under the place it came from. Plain
// geometry, no scene, so that it can be looked at and measured on its own; damage.ts puts it on the screen.
//
// How it goes, hit by hit. A ball makes a ragged hole of its own where it struck (ball), wider at the face than behind, and windows
// close by are broken out. Holes near one another run together. Every shot also weakens the building round it (V, over the plan): where
// that has added up the wall loses its height, from the top, so that nothing hangs in the air, the tiles go and after them the
// timber. A building near its end goes down all over, its corners last. A fort's walls are solid: a shot digs a crater
// in the face, a few together knock the parapet off, and many bring the front of the rampart down in a slope of rubble.
import { scarOf, layScar } from './scars';

const h2 = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
const sm = v => v * v * (3 - 2 * v), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
/** Smooth noise, 0..1. */
export function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k);
  const L = (a, b, t) => a + (b - a) * t, at = (a, b, c) => h2(i + a, j + b, k + c);
  return L(L(L(at(0, 0, 0), at(1, 0, 0), u), L(at(0, 1, 0), at(1, 1, 0), u), v), L(L(at(0, 0, 1), at(1, 0, 1), u), L(at(0, 1, 1), at(1, 1, 1), u), v), w); }

/** What a building of each kind is made of. The game's own measure of what is down (lossField: a fort's guns, a door): w: how much one shot takes
 *  away round it, r: how far round (m), all: how much of the whole goes as it nears its end, most: the most that can go.
 *  What is drawn: v, R: how much one shot weakens it, and how far round; ball: the hole of a six-pounder's ball (m); tile: how weak a roof sheds
 *  its tiles; thick: its walls (m); course, block: how high and how long its stones or bricks are; stone: its broken heart, face: the bits
 *  of its face among the rubble, room: its inside. */
export const MAKE = {
  house: { w: .3, r: 3.6, all: .5, most: 1, v: .2, R: 3, ball: .44, tile: .37, thick: .42, course: .17, block: .3, stone: [1, .91, .78], face: [1.25, 1.2, 1.1], room: [.7, .66, .58] },
  row: { w: .3, r: 3.6, all: .1, most: 1, v: .2, R: 3, ball: .44, tile: .37, thick: .42, course: .17, block: .3, stone: [1, .91, .78], face: [1.25, 1.2, 1.1], room: [.7, .66, .58] },
  hut: { w: .5, r: 3, all: .6, most: 1, v: .3, R: 2.2, ball: .5, tile: .42, thick: .2, course: .2, block: .3, stone: [.74, .64, .5], face: [.78, .68, .54], room: [.5, .4, .28] },
  warehouse: { w: .27, r: 4, all: .4, most: 1, v: .18, R: 3.4, ball: .46, tile: .4, thick: .55, course: .24, block: .42, stone: [1.08, 1.01, .9], face: [1.1, 1.05, .96], room: [.62, .58, .52] },
  church: { w: .2, r: 4.2, all: .3, most: .92, v: .15, R: 3.6, ball: .5, tile: .4, thick: .8, course: .26, block: .46, stone: [1, .92, .8], face: [1.25, 1.2, 1.1], room: [.74, .7, .62] },
  fort: { w: .1, r: 4.6, all: 0, most: .8, v: .1, R: 4.6, ball: .7, tile: 1, thick: 1.3, course: .36, block: .62, stone: [.84, .77, .66], face: [1.1, 1.05, .96], room: [.7, .66, .58] },
};
MAKE.governor = MAKE.customs = { ...MAKE.house, w: .24, all: .4 };

/** How much of building b is down at a place, 0..1, for these hits and this breach: the raid's own measure (a fort's guns fall silent by it: view.ts wrecked). */
export function lossField(b, list, br) { const K = MAKE[b.kind] || MAKE.house, all = K.all * sm(clamp((br - .45) / .55, 0, 1));
  return (x, z) => { let s = 0; for (const h of list) { const dx = x - h.x, dz = z - h.z; s += K.w * Math.exp(-(dx * dx + dz * dz) / (K.r * K.r)); } return Math.min(K.most, s + all); }; }

const ORDER = ['PL', 'TL', 'WD', 'ST', 'RB', 'TH', 'IR', 'DK', 'GL', 'CL'];
/** The batches a building can lose, as damage.ts names its meshes; MK: the marks laid on what stands (scars.ts). */
export const PARTS = [...ORDER, 'MK'];
/** What falls, by number (the pieces: pieces.ts): broken masonry, a length of wall with its plaster on, a tile, a timber, cut stone, a tuft of thatch. */
export const LUMP = { rubble: 0, slab: 1, tile: 2, beam: 3, stone: 4, straw: 5 };
// a corner: position 3, normal 3, colour 3, uv 2
const N = 11, GONE = 9;

/* ================= the building as it was built: looked over once ================= */
const seen = new WeakMap();
/** Its faces and its pieces, its windows and doors, where its roof is, its floors. */
function survey(b, batches, range, hAt) {
  const was = seen.get(range); if (was) return was;
  const fort = b.kind === 'fort', at = (T, i) => [T.p[i * 3], T.p[i * 3 + 1], T.p[i * 3 + 2], T.n[i * 3], T.n[i * 3 + 1], T.n[i * 3 + 2], T.c[i * 4], T.c[i * 4 + 1], T.c[i * 4 + 2], T.u[i * 2], T.u[i * 2 + 1]];
  let base = 1e9, tip = -1e9; for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) base = Math.min(base, hAt(b.x + (i / 4 - .5) * b.w, b.z + (k / 4 - .5) * b.d));
  const faces = [], pieces = [], tri = [];
  for (const q of ORDER) { const R = range[q]; if (!R || R[3] <= R[2]) continue; const T = batches[q]; let cur = null, keys = null;
    for (let i = R[2]; i < R[3]; i += 3) { const A = at(T, T.i[i]), B = at(T, T.i[i + 1]), C = at(T, T.i[i + 2]); if (q !== 'IR') tip = Math.max(tip, A[1], B[1], C[1]);
      const ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2], bx = C[0] - A[0], by = C[1] - A[1], bz = C[2] - A[2], long = Math.sqrt(Math.max(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz, (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2)), wide = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / (long || 1), ny = A[4];
      // a broad face is a wall, a roof or a floor; a narrow one belongs to some piece (a frame, a shutter, a beam, a moulding)
      let what = null; if (q === 'TL' || q === 'TH') what = ny > .25 && wide > .6 ? 'roof' : null; else if (q === 'WD') what = Math.abs(ny) > .8 && wide > .45 && long > 1.4 ? ny < 0 && !fort ? 'soffit' : null : null;
      else if (q === 'PL' || q === 'ST' || q === 'RB') what = wide > (q === 'PL' ? .72 : .5) ? Math.abs(ny) < .6 ? 'wall' : 'flat' : null;
      if (what) { faces.push({ q, what, A, B, C, x: (A[0] + B[0] + C[0]) / 3, z: (A[2] + B[2] + C[2]) / 3, lo: Math.min(A[1], B[1], C[1]), hi: Math.max(A[1], B[1], C[1]), r: long * .7 }); cur = null; if (what === 'roof') tri.push([A, B, C]); continue; }
      const ks = [A, B, C].map(v => Math.round(v[0] * 200) + ',' + Math.round(v[1] * 200) + ',' + Math.round(v[2] * 200));   // (what shares corners is one piece: each is drawn whole, one after another)
      if (!cur || !ks.some(k => keys.has(k))) { cur = { q, t: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }; keys = new Set(); pieces.push(cur); }
      for (const k of ks) keys.add(k); cur.t.push(A, B, C); for (const v of [A, B, C]) for (let d = 0; d < 3; d++) { cur.lo[d] = Math.min(cur.lo[d], v[d]); cur.hi[d] = Math.max(cur.hi[d], v[d]); } } }
  if (fort) base = Math.max(base, hAt(b.x, b.z) - 2);
  // a fort's walk: the highest broad floor
  let walk = -1e9; if (fort) { const F = new Map(); for (const f of faces) if (f.what === 'flat' && f.A[4] > .97 && f.q === 'ST') { const k = Math.round(f.A[1] * 20); F.set(k, (F.get(k) || 0) + f.r * f.r); } for (const [k, a] of F) if (a > 30) walk = Math.max(walk, k / 20); }
  const deck = fort ? faces.filter(f => f.what === 'flat' && Math.abs(f.A[1] - walk) < .06 && f.A[4] > .97) : [];
  // the roof's height over the plan, half a metre at a time: under it are rooms
  const S = .5, X0 = b.x - b.w / 2 - 3, Z0 = b.z - b.d / 2 - 3, NX = Math.ceil((b.w + 6) / S), NZ = Math.ceil((b.d + 6) / S), top = new Float32Array(NX * NZ).fill(-1e9);
  const raster = (A, B, C, f) => { const D = (B[0] - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (B[2] - A[2]); if (Math.abs(D) < 1e-6) return;
    for (let k = Math.max(0, Math.floor((Math.min(A[2], B[2], C[2]) - Z0) / S)); k <= Math.min(NZ - 1, (Math.max(A[2], B[2], C[2]) - Z0) / S); k++) for (let i = Math.max(0, Math.floor((Math.min(A[0], B[0], C[0]) - X0) / S)); i <= Math.min(NX - 1, (Math.max(A[0], B[0], C[0]) - X0) / S); i++) {
      const x = X0 + (i + .5) * S, z = Z0 + (k + .5) * S, w1 = ((x - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (z - A[2])) / D, w2 = ((B[0] - A[0]) * (z - A[2]) - (x - A[0]) * (B[2] - A[2])) / D; if (w1 >= -.01 && w2 >= -.01 && w1 + w2 <= 1.01) f(k * NX + i, A[1] + (B[1] - A[1]) * w1 + (C[1] - A[1]) * w2); } };
  for (const [A, B, C] of tri) raster(A, B, C, (o, y) => { top[o] = Math.max(top[o], y); });
  const rampart = fort ? new Uint8Array(NX * NZ) : null; for (const f of deck) raster(f.A, f.B, f.C, o => { rampart[o] = 1; });
  const cellAt = (x, z) => { const i = Math.floor((x - X0) / S), k = Math.floor((z - Z0) / S); return i < 0 || k < 0 || i >= NX || k >= NZ ? -1 : k * NX + i; };
  // its windows and doors: the dark panes set in the walls
  const holes = []; for (const p of pieces) if (p.q === 'DK' && p.t.length <= 36) { const A = p.t[0], w = Math.hypot(p.hi[0] - p.lo[0], p.hi[2] - p.lo[2]), h = p.hi[1] - p.lo[1], f = p.t.find(v => Math.abs(v[4]) < .3 && (Math.abs(v[3]) > .5 || Math.abs(v[5]) > .5)); if (w < .5 || w > 4.5 || h < .8 || h > 4.5 || !f) continue;
      let n = [A[3], A[5]]; if (p.t.length > 6) { const wx = p.hi[0] - p.lo[0], wz = p.hi[2] - p.lo[2]; n = wx > wz ? [0, Math.sign(p.lo[2] - b.z) || 1] : [Math.sign(p.lo[0] - b.x) || 1, 0]; }
      if (Math.hypot(n[0], n[1]) < .5) continue; const q = { x: (p.lo[0] + p.hi[0]) / 2, z: (p.lo[2] + p.hi[2]) / 2, y0: p.lo[1], y1: p.hi[1], w: w / 2, nx: n[0], nz: n[1], id: holes.length };
      if (!holes.some(e => Math.hypot(e.x - q.x, e.z - q.z) < .5 && Math.abs(e.y0 - q.y0) < .6)) holes.push(q); }
  const yg = fort ? base : Math.max(base, Math.min(...holes.map(q => q.y0), hAt(b.x, b.z) + .6)), eave = hAt(b.x, b.z) + b.h;
  // an upper floor behind every upper window
  const floors = fort || b.kind === 'church' ? [] : holes.filter(q => q.y0 > yg + 2.6 && q.y0 < eave).map(q => ({ x: q.x - q.nx * 1.5, z: q.z - q.nz * 1.5, y: q.y0 - .16 }));
  const own = { base, tip, tall: Math.max(1, tip - base), walk, deck, rampart, faces, pieces, holes, yg, eave, floors, top, cellAt, X0, Z0, NX, NZ, S, roofAt: (x, z) => { const o = cellAt(x, z); return o < 0 ? -1e9 : top[o]; } };
  // which piece belongs to which window, and what stands on the roof by itself (a chimney)
  for (const p of pieces) { p.x = (p.lo[0] + p.hi[0]) / 2; p.y = (p.lo[1] + p.hi[1]) / 2; p.z = (p.lo[2] + p.hi[2]) / 2; p.ext = Math.max(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1], p.hi[2] - p.lo[2]);
    p.of = holes.find(q => { const dx = p.x - q.x, dz = p.z - q.z; return Math.abs(dx * q.nz - dz * q.nx) < q.w + .75 && Math.abs(dx * q.nx + dz * q.nz) < .8 && p.y > q.y0 - .7 && p.y < q.y1 + .75; });
    if (p.q === 'PL' && !fort && p.ext < 3.4 && p.lo[1] > eave - .6 && p.hi[1] > own.roofAt(p.x, p.z) + .2 && p.hi[0] - p.lo[0] < 1.2 && p.hi[2] - p.lo[2] < 1.2 && p.t.length >= 24) p.stack = true; }
  seen.set(range, own); return own;
}

/* ================= how far gone it is, at any place ================= */
function fields(b, K, I, list, br, char, tower, drop) {
  const fort = b.kind === 'fort', all = K.all * sm(clamp((br - .45) / .55, 0, 1)), R2 = 1 / (K.R * K.R), n = list.length, over = b.kind === 'house' || b.kind === 'row' ? 1 : .8;
  const H = list.map(h => ({ x: h.x, z: h.z, sx: h.sx ?? h.x, sy: h.sy ?? h.y, sz: h.sz ?? h.z, r: 1 / (K.ball * (h.k || 1)) ** 2, roof: h.q === 'TL' || h.q === 'TH' }));
  /** How weak it is at (x, z): all the shot near it (from where each struck, or from the place on the plan the game has it at, whichever is nearer). */
  const V = (x, z) => { let s = 0; for (let i = 0; i < n; i++) { const h = H[i], d = Math.min((x - h.x) ** 2 + (z - h.z) ** 2, (x - h.sx) ** 2 + (z - h.sz) ** 2) * R2; if (d < 6) s += K.v * Math.exp(-d); }
    if (all) s += all * (.45 + 1.1 * noise(x * .3, b.id, z * .3));
    if (!fort && s > .2) { const cx = Math.abs(x - b.x) / b.w * 2, cz = Math.abs(z - b.z) / b.d * 2; if (cx > .8 && cz > .8) s *= .8; }   // (a corner stands longest: two walls hold each other up)
    if (tower && drop) s += .85 * Math.exp(-((x - tower.x) ** 2 + (z - tower.z) ** 2) / ((tower.r + 1.6) ** 2));
    return s; };
  /** The balls' own holes at (x, y, z), added together: over .6 it is through. */
  const ball = (x, y, z, k = 1, roof = false) => { let m = 0; for (let i = 0; i < n; i++) { const h = H[i]; if (h.roof !== roof) continue; const d = ((x - h.sx) ** 2 + (y - h.sy) ** 2 + (z - h.sz) ** 2) * h.r / (k * k); if (d < 7) m += Math.exp(-d); } return m; };
  const broken = I.holes.map(q => { let m = 0; for (const h of H) { if (h.roof) continue; const dx = h.sx - q.x, dz = h.sz - q.z, s = Math.max(0, Math.abs(dx * q.nz - dz * q.nx) - q.w), t = Math.max(0, q.y0 - h.sy, h.sy - q.y1), o = dx * q.nx + dz * q.nz; if (Math.abs(o) < 1.5) m += Math.exp(-(s * s + t * t) * h.r * .32); }
    return m > .45 || V(q.x, q.z) > .42 + .25 * h2(q.x, 3, q.z) || char > .5; });
  const inT = (x, y, z) => tower && Math.abs(x - tower.x) < tower.r && Math.abs(z - tower.z) < tower.r && y > I.base + b.h * .8, cutT = tower ? tower.y0 + (tower.by - tower.y0) * .5 : 0;
  const rag = (x, y, z) => .3 * (noise(x * .5, y * .4, z * .5) - .5) + .16 * (noise(x * 1.7, y * 1.9, z * 1.7) - .5);
  const high = Math.max(1, I.eave - I.yg);
  /** How much of a rampart's top has slid down at (x, z), m. */
  const cut = (x, z) => { const D = V(x, z); return D < .36 ? 0 : Math.min((I.walk - I.base) * .72, (D - .36) * 8.5 + .7 * (noise(x * .6, 5, z * .6) - .3)); };
  /** Is a parapet still standing there, and how high (m)? */
  const wall = (x, z) => { let m = 0; for (const h of H) { const e = clamp((h.sy - I.walk + 3.4) / 1.3, 0, 1); if (!e) continue; const d = ((x - h.sx) ** 2 + (z - h.sz) ** 2) * h.r * .19; if (d < 6) m += e * Math.exp(-d); } const p = clamp((V(x, z) - .14) / .1, 0, 1.4) + clamp((m - .3) * 3, 0, 1.4); return p <= 0 ? 9 : 1.25 * (1.15 - p) + .7 * (noise(x * 1.1, 2, z * 1.1) - .5); };
  return { V, ball, broken, cut, inT, cutT, char, drop, all, wall,
    /** How deep a wall is broken away at a place (m; GONE: right through). j: the roll of that stone's own. */
    deep(x, y, z, nx, nz, j) {
      if (fort) { if (y > I.walk - .03) return y - I.walk + .16 > wall(x - nx * .7, z - nz * .7) ? GONE : 0;
        const c = cut(x - nx * .5, z - nz * .5); if (c > .05 && y > I.walk - c + .3 * (j - .5)) return GONE;
        const m = ball(x, y, z) + .22 * (noise(x * 1.3, y * 1.3, z * 1.3) - .5) + .16 * (j - .5); return m < .4 ? 0 : m < .5 ? .2 + .1 * j : m < .72 ? .5 + .22 * j : m < 1.2 ? .85 + .3 * j : 1.2 + .3 * j; }
      if (inT(x, y, z) && drop && y > cutT + (noise(x * 1.1, y * .4, z * 1.1) - .5) * 3) return GONE;
      const m = ball(x, y, z) + .3 * (noise(x * 1.9, y * 1.9, z * 1.9) - .5) + .24 * (j - .5);
      if (y > I.yg + .1) { if (m > .6) return GONE;
        for (let i = 0; i < I.holes.length; i++) if (broken[i]) { const q = I.holes[i], dx = x - q.x, dz = z - q.z, e = .02 + .3 * (noise(x * 2.1, y * 2.1, z * 2.1) - .3) + .1 * j; if (Math.abs(dx * q.nz - dz * q.nx) < q.w + e && y > q.y0 - e * .5 && y < q.y1 + e && Math.abs(dx * q.nx + dz * q.nz) < .9) return GONE; } }
      if (!inT(x, y, z)) { const D = V(x, z); if (D > .3) { let u = (y - I.yg) / high; if (u > 1) u = 1 + (u - 1) * .55; if (u > Math.max(.07 + .16 * noise(x * .9, 1, z * .9), 1.1 - 1.2 * clamp((D - .35) / .6, 0, 1) * over + rag(x, y, z)) + .08 * (j - .5)) return GONE; } }
      return m > .4 ? Math.min(.14, K.thick * .4) : 0; },
    /** Are the tiles (or the thatch) gone there? */
    bare(x, y, z, j) { const D = V(x, z) + .26 * (noise(x * .75, 3, z * .75) - .5) + .1 * (j - .5) + char * (.3 + .45 * noise(x * .4, 2, z * .4)); if (D > K.tile) return true; const m = ball(x, y, z, 1.35, true) + .2 * (j - .5); return m > .56; },
    /** And the rafter under them? */
    fell(x, y, z, j) { return V(x, z) + .3 * (j - .5) + char * (.1 + .5 * noise(x * .4, 2, z * .4)) > K.tile + .37 || ball(x, y, z, 1, true) > .75 + .5 * j; } };
}

/* ================= the breaking ================= */
/** b: the building, batches and range: where its triangles are (townData.ts), hits: [{ x, y, z, nx, nz: where the game has it struck; sx, sy, sz, ax, ay, az: the very
 *  place on its face and the way that looks; q: the batch it struck, k: the ball's width, stuff: its mark }], breach: 0..1 how near its end it is, hAt: the ground.
 *  Returns { parts: { PL: { p, n, c, u } ... } as loose triangles, lumps: what fell since the hits before (from: how many hits those were), eight numbers each:
 *  x, y, z, size, LUMP, and the way it faced (nx, nz), a roll; fell: the bell tower's own faces, if it came down now; seats: where fire would show }. */
/*  o: char, char0: 0..1 how far fire has eaten it, now and before; drop, drop0: its bell tower is down, now and before. */
export function wreck(b, batches, range, hits, breach, hAt, from = 0, before = 0, o = {}) {
  const char = o.char || 0, T0 = range.belfry, first = !from && !o.char0 && !o.drop0, K = MAKE[b.kind] || MAKE.house, fort = b.kind === 'fort', I = survey(b, batches, range, hAt);
  const F = fields(b, K, I, hits, breach, char, T0, o.drop), F0 = first ? null : fields(b, K, I, hits.slice(0, from), before, o.char0 || 0, T0, o.drop0);
  const lossOf = lossField(b, hits, breach), loss = T0 && o.drop ? (x, z) => Math.min(K.most, lossOf(x, z) + .85 * Math.exp(-((x - T0.x) ** 2 + (z - T0.z) ** 2) / ((T0.r + 1.6) ** 2))) : lossOf;
  const out = {}, fell = {}, lumps = [], seats = []; for (const q of PARTS) { out[q] = []; fell[q] = []; }
  const push = (A, v) => { for (let i = 0; i < N; i++) A.push(v[i]); };
  const scars = hits.map((h, i) => h.stuff && scarOf({ id: i + b.id * 7, ...h })).filter(Boolean);
  // what has come down, m3, where it will lie: gathered on a grid over the plan, and spread below (heap)
  const pad = fort ? 9 : 3.5, gs = fort ? .7 : .55, gx = Math.ceil((b.w + 2 * pad + (fort ? 12 : 0)) / gs), gz = Math.ceil((b.d + 2 * pad + (fort ? 12 : 0)) / gs), x0 = b.x - gx * gs / 2, z0 = b.z - gz * gs / 2, spoil = new Float32Array((gx + 1) * (gz + 1));
  const drop = (x, z, m) => { const i = Math.round((x - x0) / gs), k = Math.round((z - z0) / gs); if (i >= 0 && k >= 0 && i <= gx && k <= gz) spoil[k * (gx + 1) + i] += m; };
  const lump = (x, y, z, size, kind, nx = 0, nz = 0) => { lumps.push(x, y, z, size, kind, nx, nz, h2(x, y, z)); };

  /* ---- one flat face, taken apart in courses ---- */
  /** A, B, C: its corners; ch, cw: how high and long its stones are; deep(x, y, z, j): how deep it is broken there; o: keep(corners, d): what is left of the face at
   *  depth d, step(a, b, d0, d1, way): a broken edge from a to b going in from d0 to d1 and looking along way, lost(x, y, z, area, d): a stone that is out. */
  function courses(A, B, C, ch, cw, deep, keep, step, lost) {
    const n = [A[3], A[4], A[5]]; let ux = n[2], uz = -n[0], l = Math.hypot(ux, uz); if (l < .12) { ux = 1; uz = 0; } else { ux /= l; uz /= l; }
    const v = [n[1] * uz, n[2] * ux - n[0] * uz, -n[1] * ux], e = n[0] * A[0] + n[1] * A[1] + n[2] * A[2], S = q => q[0] * ux + q[2] * uz, T = q => q[0] * v[0] + q[1] * v[1] + q[2] * v[2];
    const at = (s, t) => [ux * s + v[0] * t + n[0] * e, v[1] * t + n[1] * e, uz * s + v[2] * t + n[2] * e];
    const tri = [[S(A), T(A), 1, 0, 0], [S(B), T(B), 0, 1, 0], [S(C), T(C), 0, 0, 1]];
    const clip = (P, i, sg, at) => { const O = []; for (let k = 0; k < P.length; k++) { const a = P[k], c = P[(k + 1) % P.length], da = (a[i] - at) * sg, dc = (c[i] - at) * sg; if (da >= 0) O.push(a); if (da > 0 && dc < 0 || da < 0 && dc > 0) { const t = da / (da - dc); O.push(a.map((q, j) => q + (c[j] - q) * t)); } } return O; };
    const corner = p => { const w = new Array(N); for (let i = 0; i < N; i++) w[i] = A[i] * p[2] + B[i] * p[3] + C[i] * p[4]; return w; };
    const give = (P, d) => { if (P.length < 3) return; keep(P.map(corner), d); };
    const rowT = k => (k + .34 * (h2(k, 1, 7) - .5)) * ch, t0 = Math.min(tri[0][1], tri[1][1], tri[2][1]), t1 = Math.max(tri[0][1], tri[1][1], tri[2][1]);
    let k = Math.floor(t0 / ch) - 1; while (rowT(k + 1) <= t0) k++;
    let last = null, whole = null;   // the row below; the band of whole rows not yet given out
    const flush = () => { if (whole) { give(clip(clip(tri, 1, 1, whole[0]), 1, -1, whole[1]), 0); whole = null; } };
    for (; rowT(k) < t1; k++) { const lo = Math.max(t0, rowT(k)), hi = Math.min(t1, rowT(k + 1)); if (hi - lo < 1e-5) continue;
      const band = clip(clip(tri, 1, 1, lo), 1, -1, hi); if (band.length < 3) continue;
      let s0 = 1e9, s1 = -1e9; for (const p of band) { s0 = Math.min(s0, p[0]); s1 = Math.max(s1, p[0]); }
      const off = .5 * (k & 1), colS = c => (c + off + .5 * (h2(c, k, 3) - .5)) * cw, runs = []; let c = Math.floor(s0 / cw - off) - 1; while (colS(c + 1) <= s0) c++;
      for (; colS(c) < s1; c++) { const a = colS(c), z = colS(c + 1), s = (a + z) / 2, t = (rowT(k) + rowT(k + 1)) / 2, p = at(s, t), j = h2(c * 1.31, k * 1.7, n[0] * 3 + n[2] * 5 + 1), d = deep(p[0], p[1], p[2], j);
        if (d > 0 && lost) { const w = Math.min(z, s1) - Math.max(a, s0); if (w > .02) lost(p[0], p[1], p[2], w * (hi - lo), d, j); }
        const R = runs[runs.length - 1]; if (R && R.d === d) R.b = z; else runs.push({ a, b: z, d }); }
      if (!runs.length) continue; runs[0].a = -1e9; runs[runs.length - 1].b = 1e9;
      if (runs.length === 1 && !runs[0].d) { if (whole) whole[1] = hi; else whole = [lo, hi]; } else { flush(); for (const R of runs) if (R.d < GONE) give(clip(clip(band, 0, 1, R.a), 0, -1, R.b), R.d); }
      // the broken edges: between one stone and the next, and between this course and the one under it
      for (let i = 1; i < runs.length; i++) { const s = runs[i].a, P = runs[i - 1], Q = runs[i]; let ta = 1e9, tb = -1e9; for (let q = 0; q < band.length; q++) { const a = band[q], z = band[(q + 1) % band.length]; if (a[0] <= s !== z[0] <= s) { const t = a[1] + (z[1] - a[1]) * (s - a[0]) / (z[0] - a[0]); ta = Math.min(ta, t); tb = Math.max(tb, t); } }
        if (tb - ta > .005) { const sg = P.d < Q.d ? 1 : -1; step(at(s, ta), at(s, tb), Math.min(P.d, Q.d), Math.max(P.d, Q.d), [ux * sg, 0, uz * sg], n); } }
      if (last) { let sa = 1e9, sb = -1e9; for (let q = 0; q < 3; q++) { const a = tri[q], z = tri[(q + 1) % 3]; if (a[1] <= lo !== z[1] <= lo) { const s = a[0] + (z[0] - a[0]) * (lo - a[1]) / (z[1] - a[1]); sa = Math.min(sa, s); sb = Math.max(sb, s); } }
        if (sb > sa) for (const P of last) for (const Q of runs) { if (P.d === Q.d) continue; const a = Math.max(P.a, Q.a, sa), z = Math.min(P.b, Q.b, sb); if (z - a < .005) continue; const sg = P.d < Q.d ? 1 : -1; step(at(a, lo), at(z, lo), Math.min(P.d, Q.d), Math.max(P.d, Q.d), [v[0] * sg, v[1] * sg, v[2] * sg], n); } }
      last = runs; }
    flush(); }

  /** Loose triangles of a flat many-sided face. */
  const fan = (A, P) => { for (let i = 1; i + 1 < P.length; i++) { push(A, P[0]); push(A, P[i]); push(A, P[i + 1]); } };
  /** Burnt: black over the openings and up toward the eaves, timber blackest. */
  const soot = (v, timber) => { if (!char) return v; const up = clamp((v[1] - I.base) / Math.max(1, b.h), 0, 1.2); let s = char * (timber ? .95 : .2 + .5 * up) * (.45 + 1.1 * noise(v[0] * .8, v[1] * .5, v[2] * .8));
    if (!timber) for (const q of I.holes) { const dx = v[0] - q.x, dz = v[2] - q.z, a = Math.abs(dx * q.nz - dz * q.nx), h = v[1] - q.y1; if (a < q.w + .8 && h > -1 && h < 3.5 && Math.abs(dx * q.nx + dz * q.nz) < 1) s += char * .7 * (1 - a / (q.w + .8)) * (1 - Math.max(0, h) / 3.5); }
    s = clamp(s, 0, .9); v[6] *= 1 - s; v[7] *= 1 - s * 1.02; v[8] *= 1 - s; return v; };
  /** Moved in by d along its own normal. */
  const inward = (v, d) => { const w = v.slice(); w[0] -= v[3] * d; w[1] -= v[4] * d; w[2] -= v[5] * d; return w; };
  /** A place on a face, d deep in the broken heart of the wall: no stone in there lies true. */
  const loose = fort ? .13 : .05, rough = (p, n, d) => { const w = p.slice(), k = loose * Math.min(1, d / .2), a = Math.round(p[0] * 40), c = Math.round(p[1] * 40), e = Math.round(p[2] * 40), t = (h2(a, c, e) - .5) * k, y = (h2(c, e, a) - .5) * k, g = d + (h2(e, a, c) - .5) * k * 1.2; w[0] += n[2] * t - n[0] * g; w[1] += y - n[1] * g; w[2] += -n[0] * t - n[2] * g; return w; };
  const quad4 = (A, a, c, e, g, n, col, u) => { const mk = (p, i) => [p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], u[i][0], u[i][1]]; const q = [mk(a, 0), mk(c, 1), mk(e, 2), mk(g, 3)]; for (const i of [0, 1, 2, 0, 2, 3]) push(A, q[i]); };
  /** The broken heart of a wall, showing along an edge. */
  const heart = (A, col, thick, ts) => (p, q, d0, d1, way, n) => { const e = Math.min(d1, thick); if (e - d0 < .01) return; const j = .74 + .5 * h2(p[0] * 3, p[1] * 3, q[2] * 3), c = col.map(v => v * j), L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), s = (p[0] + p[2]) / ts, t = p[1] / ts, jut = d1 >= GONE ? .1 * h2(q[0], p[1], p[2]) : 0;   // (the far edge breaks a little further back)
    const m = (r, d, w) => { const g = d1 >= GONE ? inward([...r, ...n], d) : rough(r, n, d); return [g[0] + way[0] * w, g[1] + way[1] * w, g[2] + way[2] * w]; }; quad4(A, m(p, d0, 0), m(q, d0, 0), m(q, e, jut), m(p, e, jut), way, c, [[s, t], [s + L / ts, t], [s + L / ts, t + (e - d0) / ts], [s, t + (e - d0) / ts]]); };
  const reach = K.R * Math.min(2.3, 1.2 + .22 * Math.sqrt(hits.length)) + .8, close = f => F.all > 0 || char > 0 || hits.some(h => { const dx = f.x - (h.sx ?? h.x), dz = f.z - (h.sz ?? h.z), ex = f.x - h.x, ez = f.z - h.z, r = f.r + reach; return Math.min(dx * dx + dz * dz, ex * ex + ez * ez) < r * r; }) || T0 && Math.hypot(f.x - T0.x, f.z - T0.z) < T0.r + f.r + 3 && o.drop;
  let most = 0; for (const h of hits) most = Math.max(most, F.V(h.sx ?? h.x, h.sz ?? h.z));

  /* ---- the walls ---- */
  const tops = v => T0 && Math.abs(v[0] - T0.x) < T0.r + .7 && Math.abs(v[2] - T0.z) < T0.r + .7 && v[1] > F.cutT + 1.6;
  for (const f of I.faces) { const { q, A, B, C } = f, n = [A[3], A[4], A[5]], O = out[q];
    if (o.drop && T0 && tops(A) && tops(B) && tops(C)) { if (!o.drop0) for (const v of [A, B, C]) push(fell[q], v); continue; }   // (above a bell tower's burst middle it comes down whole: not taken apart)
    const near = close(f);
    if (f.what === 'roof' || f.what === 'soffit') { roofing(f, near); continue; }
    if (f.what === 'flat') { floor(f, near); continue; }
    const outer = !fort || n[0] * (f.x - b.x) + n[2] * (f.z - b.z) > 0, room = !fort && f.hi > I.yg;
    const keep = (P, d) => { const V = P.map(v => soot(v.slice())); if (d) { const s = K.stone.map(v => v * (.8 + .3 * h2(P[0][0], P[0][1], P[0][2]))); fan(out.RB, V.map(v => { const w = rough(v, n, d); w[6] = s[0]; w[7] = s[1]; w[8] = s[2]; w[9] = (v[0] * n[2] - v[2] * n[0]) / 2.5; w[10] = v[1] / 2.5; return soot(w); })); }
      else { fan(O, V); if (outer) for (const S of scars) layScar(S, P, (x, y, z, m, u, v) => out.MK.push(x, y, z, m[0], m[1], m[2], S.tint[0], S.tint[1], S.tint[2], u, v)); }
      if (room) fan(O, V.map(v => { const w = inward(v, K.thick); w[3] = -v[3]; w[4] = -v[4]; w[5] = -v[5]; const k = .55 + .45 * clamp((v[1] - I.yg) / 3, 0, 1); for (let c = 0; c < 3; c++) w[6 + c] = Math.min(v[6 + c], 1) * K.room[c] * k; return soot(w); }).reverse()); };
    if (!near) { keep([A, B, C], 0); continue; }
    const body = q === 'ST' && !fort ? K.face.map(v => v * .8) : K.stone, thick = fort ? 1.35 : K.thick;
    courses(A, B, C, K.course, K.block, (x, y, z, j) => F.deep(x, y, z, n[0], n[2], j), keep, heart(out.RB, body, thick, 2.5), (x, y, z, a, d, j) => {
      const t = Math.min(d, thick), g = (y - (fort ? hAt(x + n[0], z + n[2]) : I.yg)) * .1 + .3; drop(x + n[0] * g * (fort ? 1.8 : j < .6 ? 1 : -2), z + n[2] * g * (fort ? 1.8 : j < .6 ? 1 : -2), a * t * (fort ? 3.4 : 1.9));
      if (!F0 || F0.deep(x, y, z, n[0], n[2], j) < d - .1) { const r = h2(x * 3, y * 5, z * 7); if (r < (fort ? .5 : .32)) lump(x - n[0] * t * .4, y, z - n[2] * t * .4, .12 + .5 * r * r * 9 * (fort ? .6 : .5) + .16 * j, d >= GONE && !fort && r < .035 && q === 'PL' ? LUMP.slab : fort || q === 'ST' ? j < .55 ? LUMP.stone : LUMP.rubble : LUMP.rubble, n[0], n[2]); } }); }

  /* ---- the roof: tiles, and the timber they lay on ---- */
  function roofing(f, near) { const { q, A, B, C } = f, n = [A[3], A[4], A[5]], tile = f.what === 'roof', th = q === 'TH', thick = th ? .26 : .09, big = tile && !fort && f.r > 1 && n[1] < .985;
    const under = v => { const w = inward(v, th ? .28 : .15); w[3] = -v[3]; w[4] = -v[4]; w[5] = -v[5]; w[6] = th ? .5 : .42; w[7] = th ? .4 : .33; w[8] = th ? .26 : .25; w[9] = v[9] * .6; w[10] = v[10] * .6; return soot(w, true); };
    const keep = P => { fan(out[q], P.map(v => soot(v.slice(), true))); if (big) fan(out[th ? 'TH' : 'WD'], P.map(under).reverse()); };
    if (!near) { keep([A, B, C]); return; }
    courses(A, B, C, th ? .3 : .34, th ? .34 : .42, (x, y, z, j) => F.inT(x, y, z) && o.drop || F.bare(x, y, z, j) || y < I.eave + .9 && !fort && F.V(x, z) > .33 && F.deep(x - n[0] * .5, I.eave - .6, z - n[2] * .5, 0, 0, .5) >= GONE ? GONE : 0, keep, heart(out[q], th ? [.8, .66, .42] : [.62, .5, .42], thick, 1.2), (x, y, z, a, d, j) => {
      drop(x, z, a * .1); if (tile && (!F0 || !F0.bare(x, y, z, j)) && h2(x * 3, y, z * 3) < .42) lump(x, y, z, .3 + .16 * j, th ? LUMP.straw : LUMP.tile, n[0], n[2]); });
    if (big) timber(f, th); }
  /** Rafters down the slope and battens across them, where the tiles over them have gone; each breaks where it will, and one whose foot has gone with the wall hangs out from under
   *  what tiles there are. */
  function timber({ A, B, C }, pole) {
    const n = [A[3], A[4], A[5]], l = Math.hypot(n[0], n[2]) || 1, u = [n[2] / l, 0, -n[0] / l], v = [n[1] * u[2], n[2] * u[0] - n[0] * u[2], -n[1] * u[0]], e = n[0] * A[0] + n[1] * A[1] + n[2] * A[2], S = p => p[0] * u[0] + p[2] * u[2], T = p => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    const P = [A, B, C].map(p => [S(p), T(p)]), at = (s, t, d) => [u[0] * s + v[0] * t + n[0] * (e - d), v[1] * t + n[1] * (e - d), u[2] * s + v[2] * t + n[2] * (e - d)];
    const span = (i, x) => { let a = 1e9, z = -1e9; for (let q = 0; q < 3; q++) { const p = P[q], r = P[(q + 1) % 3]; if (p[i] <= x !== r[i] <= x) { const t = p[1 - i] + (r[1 - i] - p[1 - i]) * (x - p[i]) / (r[i] - p[i]); a = Math.min(a, t); z = Math.max(z, t); } } return [a, z]; };
    /** A squared timber from a to c, w wide and h deep, its top face looking along n. */
    const bar = (a, c, side, w, h, tone) => { const L = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]); if (L < .12) return; const col = [tone * 1.1, tone * .86, tone * .64], m = (p, s, d) => [p[0] + side[0] * s * w / 2 - n[0] * d, p[1] + side[1] * s * w / 2 - n[1] * d, p[2] + side[2] * s * w / 2 - n[2] * d], U = [[0, 0], [0, L], [.1, L], [.1, 0]], D = [c[0] - a[0], c[1] - a[1], c[2] - a[2]].map(q => q / L), W = (c0, c1, c2, c3, nn, k) => quad4(out.WD, c0, c1, c2, c3, nn, k, U);
      const q = soot([a[0], a[1], a[2], 0, 0, 0, ...col, 0, 0], true).slice(6, 9);
      W(m(a, -1, 0), m(c, -1, 0), m(c, 1, 0), m(a, 1, 0), n, q); for (const s of [-1, 1]) W(m(a, s, 0), m(c, s, 0), m(c, s, h), m(a, s, h), side.map(w => w * s), q.map(w => w * .85)); W(m(a, -1, h), m(c, -1, h), m(c, 1, h), m(a, 1, h), n.map(w => -w), q.map(w => w * .6));
      for (const [p, s] of [[a, -1], [c, 1]]) quad4(out.WD, m(p, -1, 0), m(p, 1, 0), m(p, 1, h), m(p, -1, h), D.map(w => w * s), char ? q : [.78, .62, .42], [[0, 0], [.1, 0], [.1, .1], [0, .1]]); };
    const s0 = Math.min(P[0][0], P[1][0], P[2][0]), s1 = Math.max(P[0][0], P[1][0], P[2][0]), t0 = Math.min(P[0][1], P[1][1], P[2][1]), t1 = Math.max(P[0][1], P[1][1], P[2][1]), gap = pole ? .7 : .58;
    for (let k = Math.ceil(s0 / gap); k * gap < s1; k++) { const s = k * gap, [a, z] = span(0, s); if (z - a < .2) continue; const j = h2(k, 5, Math.round(e)), foot = at(s, a + .7, 0), prop = foot[1] > I.eave + 1.2 || F.deep(foot[0], Math.min(foot[1], I.eave) - .7, foot[2], 0, 0, .5) < GONE, tone = .36 + .16 * h2(k, 8, 2), tiled = [], long = 5 + Math.round(4 * h2(k, 9, 4)); let on = null, bareish = 0;
      if (!prop) for (let t = a, i = 0; t < z; t += .22, i++) { const w = at(s, t, 0); tiled[i] = !F.bare(w[0], w[1], w[2], .5); }
      for (let t = a, i = 0; ; t += .22, i++) { const end = t >= z, p = at(s, Math.min(t, z), .16), g = end || !prop && !tiled.slice(Math.max(0, i - long), i + long).includes(true) || F.fell(p[0], p[1], p[2], j) || F.inT(p[0], p[1], p[2]) && o.drop; if (!g) { if (on === null) on = t; if (!bareish) for (const d of [-.45, 0, .45]) { const w = at(s, clamp(t + d, a, z), 0); if (F.bare(w[0], w[1], w[2], .5)) bareish = 1; } }
        else if (on !== null) { if (bareish) { const tz = Math.min(t, z) + (end ? 0 : .25 * h2(k, t, 3)); bar(at(s, on, .16), at(s, tz, .16), u, pole ? .09 : .1, pole ? .09 : .14, tone); if (seats.length < 160 && h2(k, 2, t) < .3) seats.push(...at(s, tz, 0), 1); } on = null; bareish = 0; }
        if (g && !end && (!F0 || !F0.fell(p[0], p[1], p[2], j)) && h2(k, t * 3, 6) < .2) lump(p[0], p[1], p[2], 1.1 + 1.3 * h2(k, t, 9), LUMP.beam, n[0], n[2]); if (end) break; } }
    if (!pole) for (let k = Math.ceil(t0 / .34); k * .34 < t1; k++) { const t = k * .34, [a, z] = span(1, t); if (z - a < .2) continue; let on = null;
      for (let s = a; ; s += gap / 2) { const end = s >= z, p = at(Math.min(s, z), t, .1), j = h2(Math.round(s / gap), k, 4), g = end || F.V(p[0], p[2]) + .16 * (j - .5) + char * .5 > K.tile + .17 || F.ball(p[0], p[1], p[2], 1.2, true) > .6 + .3 * j || !F.bare(p[0], p[1], p[2], .5); if (!g) { if (on === null) on = s; } else if (on !== null) { bar(at(on, t, .1), at(Math.min(s, z), t, .1), v, .055, .035, .5 + .12 * j); on = null; } if (end) break; } } }

  /* ---- floors, terraces, a rampart's walk ---- */
  function floor(f, near) { const { q, A, B, C } = f, n = [A[3], A[4], A[5]], y = (f.lo + f.hi) / 2, up = n[1] > 0;
    const keep = P => fan(out[q], P.map(v => soot(v.slice()))); if (!near) { keep([A, B, C]); return; }
    if (fort) { const walk = Math.abs(y - I.walk) < .1, top = y > I.walk + .2;
      courses(A, B, C, .55, .7, (x, yy, z, j) => walk ? F.cut(x, z) > .1 ? GONE : 0 : top ? F.wall(x, z) < y - I.walk - .02 ? GONE : 0 : 0, keep, top ? () => {} : heart(out.RB, K.stone, .5, 2.5), top ? (x, yy, z, a, d, j) => { drop(x, z, a * .5); if ((!F0 || F0.wall(x, z) >= y - I.walk - .02) && j < .6) lump(x, yy - .5 * j, z, .3 + .5 * j * j, LUMP.stone, 0, 0); } : null); return; }
    courses(A, B, C, .4, .5, (x, yy, z, j) => F.deep(x, y, z, 0, 0, j) >= GONE ? GONE : 0, keep, heart(q === 'WD' ? out.WD : out.RB, K.stone, .14, 2.5), up ? (x, yy, z, a) => drop(x, z, a * .12) : null); }

  /* ---- the pieces: frames, shutters, mouldings, beams, whatever stands or hangs on it ---- */
  const fine = fort ? .9 : .6, mid = (a, c) => { const m = new Array(N); for (let i = 0; i < N; i++) m[i] = (a[i] + c[i]) / 2; return m; }, d2 = (a, c) => (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2 + (a[2] - c[2]) ** 2;
  const lostAt = (G, x, y, z, hung, roofy) => { if (fort) return y > I.walk - .1 ? y - I.walk > G.wall(x, z) || G.cut(x, z) > .12 : G.V(x, z) > .3 && y > I.walk - G.cut(x, z) || G.ball(x, y, z) > .7;
    if (roofy || hung) { if (G.fell(x, y, z, .5) || roofy && G.bare(x, y, z, .5)) return true; if (roofy) return false; } return G.deep(x, y, z, 0, 0, .5) >= GONE; };
  for (const p of I.pieces) { const q = p.q, O = out[q], timbered = q === 'WD', put = (A, B, C) => { for (const v of [A, B, C]) push(O, char && q !== 'GL' ? soot(v.slice(), timbered) : v); };
    if (o.drop && T0 && p.t.every(tops)) { if (!o.drop0 && q !== 'DK' && q !== 'GL') for (const v of p.t) push(fell[q], v); continue; }
    if (!near1(p)) { for (let i = 0; i < p.t.length; i += 3) put(p.t[i], p.t[i + 1], p.t[i + 2]); continue; }
    const hung = !fort && p.y > I.eave - .5, roofy = q === 'TL' || q === 'TH', r = h2(p.x * 3, p.y * 3, p.z * 3);
    const gone = G => { if (p.stack) return G.V(p.x, p.z) > .85 + .3 * r || G.ball(p.x, p.y, p.z, 1.3) + G.ball(p.x, p.y, p.z, 1.3, true) > .4;
      if (p.of && G.broken[p.of.id] && (q === 'DK' || r < .86)) return true;
      if (!fort && p.hi[1] < I.yg + 1.3 && !p.of) return G.V(p.x, p.z) > .62 + .3 * r;   // (what stands on the ground is only buried)
      return lostAt(G, p.x, p.y, p.z, hung, roofy) || q === 'DK' && p.of && [-.8, .8].some(s => G.deep(p.of.x + p.of.nz * p.of.w * s, p.of.y1, p.of.z - p.of.nx * p.of.w * s, 0, 0, .5) >= GONE); };
    const fresh = () => { if (q === 'DK' || q === 'GL' || F0 && gone(F0)) return; const m = clamp(p.ext, .25, 1.6), k = timbered || q === 'IR' ? LUMP.beam : roofy ? LUMP.tile : q === 'ST' ? LUMP.stone : LUMP.rubble; for (let i = 0; i < (timbered && p.of ? 2 : 1); i++) lump(p.x, p.y + i * .3, p.z, k === LUMP.beam ? m * .8 : Math.min(.6, m * .5), k, p.of?.nx || 0, p.of?.nz || 0); };
    if (p.ext < (fort ? 5.2 : 2.6) || p.stack) { if (gone(F)) { fresh(); continue; } for (let i = 0; i < p.t.length; i += 3) put(p.t[i], p.t[i + 1], p.t[i + 2]);
      if (p.stack && F.bare(p.x, p.y - 1, p.z, .5)) breast(p); continue; }
    if (p.of && F.broken[p.of.id] && r < .86) { fresh(); continue; }
    // a long one (a cornice, a gallery's rail) breaks off along its length
    const lost = v => lostAt(F, v[0], v[1], v[2], hung, roofy), cut = (A, B, C, k) => { const ab = d2(A, B), bc = d2(B, C), ca = d2(C, A), m = Math.max(ab, bc, ca);
      if (k > 0 && m > fine * fine && (m > 6 || lost(A) || lost(B) || lost(C) || lost(mid(A, mid(B, C)))) && close({ x: (A[0] + B[0] + C[0]) / 3, z: (A[2] + B[2] + C[2]) / 3, r: Math.sqrt(m) * .6 })) { if (m === ab) { const M = mid(A, B); cut(A, M, C, k - 1); cut(M, B, C, k - 1); } else if (m === bc) { const M = mid(B, C); cut(A, B, M, k - 1); cut(A, M, C, k - 1); } else { const M = mid(C, A); cut(A, B, M, k - 1); cut(M, B, C, k - 1); } return; }
      const x = (A[0] + B[0] + C[0]) / 3, y = (A[1] + B[1] + C[1]) / 3, z = (A[2] + B[2] + C[2]) / 3; if (!lostAt(F, x, y, z, hung, roofy)) put(A, B, C); else if (h2(x * 5, y, z * 5) < .12 && q !== 'DK' && !(F0 && lostAt(F0, x, y, z, hung, roofy))) lump(x, y, z, timbered ? .9 : .4, timbered ? LUMP.beam : roofy ? LUMP.tile : LUMP.stone); };
    for (let i = 0; i < p.t.length; i += 3) cut(p.t[i], p.t[i + 1], p.t[i + 2], 12); }
  function near1(p) { return close({ x: p.x, z: p.z, r: p.ext * .6 }); }
  /** What a chimney stands on, bare once the roof round it has gone. */
  function breast(p) { const a = .5, y0 = I.yg - .1, y1 = p.lo[1] + .02, c = K.stone.map(v => v * .95); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const P = [-1, 1].map(s => [p.x + dx * a + dz * a * s, p.z + dz * a - dx * a * s]); quad4(out.RB, [P[0][0], y0, P[0][1]], [P[1][0], y0, P[1][1]], [P[1][0], y1, P[1][1]], [P[0][0], y1, P[0][1]], [dx, 0, dz], c, [[0, 0], [.4, 0], [.4, (y1 - y0) / 2.5], [0, (y1 - y0) / 2.5]]); } }

  if (!fort) rooms(); if (fort && most > .38) slide();
  /** The floors of what is laid open: beaten earth and tile below, boards on their joists above, broken off short of the hole. */
  function rooms() { const S = I.S, floorOf = (x0, x1, z0, z1) => quad4(out.PL, [x0, I.yg + .03, z0], [x1, I.yg + .03, z0], [x1, I.yg + .03, z1], [x0, I.yg + .03, z1], [0, 1, 0], [.52, .42, .32], [[x0 / 6, .36], [x1 / 6, .36], [x1 / 6, .44], [x0 / 6, .44]]), put = (A, x0, x1, z0, z1, y, col, ts, up = 1) => quad4(A, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, up, 0], col, [[x0 / ts, z0 / ts], [x1 / ts, z0 / ts], [x1 / ts, z1 / ts], [x0 / ts, z1 / ts]]);
    for (let k = 0; k < I.NZ; k++) { let low = null, high = null; const z = I.Z0 + (k + .5) * S; for (let i = 0; i <= I.NX; i++) { const x = I.X0 + (i + .5) * S, in1 = i < I.NX && Math.abs(x - b.x) < b.w / 2 - .3 && Math.abs(z - b.z) < b.d / 2 - .3 && I.top[k * I.NX + i] > I.yg + 1;
        if (in1) low ??= i; else if (low !== null) { floorOf(I.X0 + low * S, I.X0 + i * S, I.Z0 + k * S, I.Z0 + (k + 1) * S); low = null; }
        let fy = null; if (in1 && I.floors.length) { let d = 30; for (const q of I.floors) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < d) { d = e; fy = q.y; } } if (fy !== null && I.top[k * I.NX + i] < fy + 1.6) fy = null; }
        if (fy !== null && F.V(x, z) + .3 * (noise(x * .9, 4, z * .9) - .5) > .56) fy = null;
        if (high && fy !== high.y) { const x0 = I.X0 + high.i * S, x1 = I.X0 + i * S, c = [.52, .42, .31]; put(out.WD, x0, x1, I.Z0 + k * S, I.Z0 + (k + 1) * S, high.y, c, 2); put(out.WD, x0, x1, I.Z0 + k * S, I.Z0 + (k + 1) * S, high.y - .05, c.map(v => v * .5), 2, -1);
          if (k % 2) for (const [e, s] of [[x0, -1], [x1, 1]]) { const w = .2 + .9 * h2(e, k, 5), t = z; if (Math.abs(e + s * w - b.x) > b.w / 2 - .3) continue; const X = [e - s * 1.2, e + s * w].sort((p, q) => p - q); for (const [ny, y] of [[1, high.y - .06], [-1, high.y - .24]]) quad4(out.WD, [X[0], y, t - .06], [X[1], y, t - .06], [X[1], y, t + .06], [X[0], y, t + .06], [0, ny, 0], [.46, .36, .26], [[0, 0], [0, 1], [.1, 1], [.1, 0]]); for (const g of [-1, 1]) quad4(out.WD, [X[0], high.y - .06, t + g * .06], [X[1], high.y - .06, t + g * .06], [X[1], high.y - .24, t + g * .06], [X[0], high.y - .24, t + g * .06], [0, 0, g], [.42, .33, .24], [[0, 0], [0, 1], [.1, 1], [.1, 0]]); }   // a joist's broken end
          high = null; }
        if (fy !== null && !high) high = { i, y: fy }; } } }
  /** The slope a rampart's top comes down in: its core, from the walk to the broken lip of the wall. */
  function slide() { const S = I.S, Y = (i, k) => { const x = I.X0 + i * S, z = I.Z0 + k * S; return I.walk - Math.max(-.02, F.cut(x, z)) + .28 * (noise(x * 1.6, 9, z * 1.6) - .4); };
    for (let k = 0; k < I.NZ - 1; k++) for (let i = 0; i < I.NX - 1; i++) { if (!I.rampart[k * I.NX + i]) continue; const x = I.X0 + (i + .5) * S, z = I.Z0 + (k + .5) * S; if (F.cut(x, z) < .04) continue;
      const P = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]].map(([a, c]) => [I.X0 + a * S, Y(a, c), I.Z0 + c * S]), n = [P[0][1] - P[1][1], S, P[0][1] - P[3][1]], l = Math.hypot(...n), g = .75 + .4 * noise(x * 1.1, 3, z * 1.1), c = K.stone.map(v => v * g); quad4(out.RB, ...P, n.map(v => v / l), c, P.map(p => [p[0] / 2.5, p[2] / 2.5])); } }

  heap(b, K, I, F, spoil, { gs, gx, gz, x0, z0 }, hAt, out, fort);
  for (const [i, q] of I.holes.entries()) if (seats.length < 400) seats.push(q.x + q.nx * .15, q.y1 - .35, q.z + q.nz * .15, F.broken[i] ? 2 : 0);
  const pack = A => { const n = A.length / N, r = { p: new Float32Array(n * 3), n: new Float32Array(n * 3), c: new Float32Array(n * 4), u: new Float32Array(n * 2), count: n };
    for (let i = 0; i < n; i++) { const o = i * N; for (let k = 0; k < 3; k++) { r.p[i * 3 + k] = A[o + k]; r.n[i * 3 + k] = A[o + 3 + k]; r.c[i * 4 + k] = A[o + 6 + k]; } r.c[i * 4 + 3] = 1; r.u[i * 2] = A[o + 9]; r.u[i * 2 + 1] = A[o + 10]; } return r; };
  const parts = {}, fallen = {}; for (const q of PARTS) { if (out[q].length) parts[q] = pack(out[q]); if (fell[q].length) fallen[q] = pack(fell[q]); }
  const door = I.holes.findIndex(q => b.doorX !== undefined && Math.hypot(q.x - b.doorX, q.z - b.doorZ) < 1.4 && q.y0 < I.yg + 1);
  return { parts, fell: fallen, lumps: new Float32Array(lumps), seats: new Float32Array(seats), down: loss(b.doorX ?? b.x, b.doorZ ?? b.z) > .45 || door >= 0 && F.broken[door], F };
}

/** The rubble: what came down, spread as it would lie, with stones, tiles and beams in it. */
function heap(b, K, I, F, spoil, { gs, gx, gz, x0, z0 }, hAt, out, fort) {
  const W = gx + 1, R = fort ? 3 : 2, H = new Float32Array(spoil.length), ker = []; let sum = 0;
  for (let k = -R; k <= R; k++) for (let i = -R; i <= R; i++) { const w = Math.max(0, 1 - Math.hypot(i, k) / (R + .6)); ker.push([i, k, w]); sum += w; }
  let total = 0; for (let k = 0; k <= gz; k++) for (let i = 0; i <= gx; i++) { const m = spoil[k * W + i]; if (!m) continue; total += m; for (const [a, c, w] of ker) { const x = i + a, z = k + c; if (x >= 0 && z >= 0 && x <= gx && z <= gz) H[z * W + x] += m * w / sum / (gs * gs); } }
  if (total < .02) return;
  // it spreads rather than stands: what is steeper than loose stone will lie slides on to the next place
  const steep = gs * .62; for (let n = 0; n < 14; n++) for (let k = 1; k < gz; k++) for (let i = 1; i < gx; i++) { const o = k * W + i; for (const q of [o - 1, o + 1, o - W, o + W]) { const d = H[o] - H[q] - steep; if (d > 0) { H[o] -= d * .24; H[q] += d * .24; } } }
  const most = fort ? 4.5 : 1.7, at = new Array(H.length), nor = new Array(H.length);
  for (let k = 0; k <= gz; k++) for (let i = 0; i <= gx; i++) { const o = k * W + i, x = x0 + i * gs + (h2(i, k, b.id) - .5) * gs * .5, z = z0 + k * gs + (h2(k, i, b.id + 7) - .5) * gs * .5; let y = H[o]; if (y > .01) y = most * (1 - Math.exp(-y / most)) * (.78 + .44 * noise(x * .9, 3, z * .9)) + Math.min(.16, y) * (noise(x * 2.6, 9, z * 2.6) - .4); at[o] = { x, z, h: y, y: hAt(x, z) + (y > .035 ? y : -.1), on: y > .035 }; }
  for (let k = 0; k <= gz; k++) for (let i = 0; i <= gx; i++) { const o = k * W + i, l = at[o - (i ? 1 : 0)], r = at[o + (i < gx ? 1 : 0)], u = at[o - (k ? W : 0)], d = at[o + (k < gz ? W : 0)], ax = (r.y - l.y) / Math.max(.1, r.x - l.x), az = (d.y - u.y) / Math.max(.1, d.z - u.z), m = Math.hypot(ax, 1, az); nor[o] = [-ax / m, 1 / m, -az / m]; }
  const inside = fort ? (x, z) => { const o = I.cellAt(x, z); return o >= 0 && I.rampart[o]; } : () => false, char = 1 - .55 * F.char;
  const tone = p => { const w = noise(p.x * .8, 5, p.z * .8), g = (.72 + .5 * noise(p.x * 2.6, 8, p.z * 2.6)) * char, t = clamp((w - .4) * 2.6, 0, 1); return K.stone.map((s, i) => (s * (1 - t) + (w > .68 && !fort ? [.92, .74, .6] : K.face)[i] * .85 * t) * g); };
  const put = (A, x, y, z, n, c, u, v) => A.push(x, y, z, n[0], n[1], n[2], c[0], c[1], c[2], u, v);
  for (let k = 0; k < gz; k++) for (let i = 0; i < gx; i++) { const id = [k * W + i, k * W + i + 1, (k + 1) * W + i + 1, (k + 1) * W + i]; if (!id.some(q => at[q].on) || inside(at[id[0]].x, at[id[0]].z) && inside(at[id[2]].x, at[id[2]].z)) continue; const n = nor[id[0]], m = nor[id[2]], flat = n[1] + m[1] > 1.5, side = Math.abs(n[0] + m[0]) > Math.abs(n[2] + m[2]);   // (its picture laid on from above, or, where it is steep, from the side)
    for (const q of [id[0], id[1], id[2], id[0], id[2], id[3]]) { const p = at[q]; put(out.RB, p.x, p.y, p.z, nor[q], tone(p), (!flat && side ? p.z : p.x) / 1.2, (flat ? p.z : p.y) / 1.2); } }
  // the stones: rough blocks, each a box knocked out of true and tumbled
  const tumble = (A, x, y, z, w, h, d, s, col, ts) => { const a1 = h2(s, 1, 2) * 6.3, a2 = (h2(s, 3, 4) - .5) * 1.3, a3 = (h2(s, 5, 6) - .5) * 1.3, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2), c3 = Math.cos(a3), s3 = Math.sin(a3);
    const P = []; for (let i = 0; i < 8; i++) { let px = (i & 1 ? .5 : -.5) * w * (.7 + .6 * h2(s, i, 7)), py = (i & 2 ? .5 : -.5) * h * (.7 + .6 * h2(s, i, 8)), pz = (i & 4 ? .5 : -.5) * d * (.7 + .6 * h2(s, i, 9)), t; t = py * c2 - pz * s2; pz = py * s2 + pz * c2; py = t; t = px * c3 - py * s3; py = px * s3 + py * c3; px = t; P.push([x + px * c1 + pz * s1, y + py, z - px * s1 + pz * c1]); }
    for (const [a, c, e, f] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) { const m = [P[a], P[c], P[e], P[f]], mx = (m[0][0] + m[2][0]) / 2 - x, my = (m[0][1] + m[2][1]) / 2 - y, mz = (m[0][2] + m[2][2]) / 2 - z, l = Math.hypot(mx, my, mz) || 1, n = [mx / l, my / l, mz / l]; if (n[1] < -.6) continue;
      for (const q of [0, 1, 2, 0, 2, 3]) put(A, m[q][0], m[q][1], m[q][2], n, col, (m[q][0] + m[q][1]) / ts + s % 7 * .3, (m[q][2] + m[q][1]) / ts); } };
  // most of them where most lies, and some that rolled clear of it
  const spots = at.filter(p => p.h > .02), n = Math.min(fort ? 320 : 230, Math.round(total * (fort ? 5 : 12)) + 6), roof = F.V(b.x, b.z) > .3 || total > 3; if (!spots.length) return;
  for (let i = 0, t = 0; i < n && t < n * 5; t++) { const s = b.id * 31 + t, p = spots[Math.floor(h2(s, 11, 1) * spots.length)]; if (h2(s, 9, 2) > .3 + p.h * 1.4) continue; i++; const roll = h2(s, 16, 1) < .22 ? 1.6 : .35, x = p.x + (h2(s, 12, 2) - .5) * 2 * roll, z = p.z + (h2(s, 13, 5) - .5) * 2 * roll, y = hAt(x, z) + (roll > 1 ? 0 : p.h), q = Math.pow(h2(s, 13, 3), 2.6), w = (fort ? .26 : .13) + q * (fort ? .75 : .5), k = h2(s, 14, 4), g = (.75 + .45 * h2(s, 15, 5)) * char; if (inside(x, z)) continue;
    if (!fort && b.kind !== 'hut' && roof && k < .3) tumble(out.TL, x, y + .03, z, .42, .05, .2, s, [.95 * g, .85 * g, .78 * g], 1.2);
    else tumble(k < .72 || !fort ? out.RB : out.ST, x, y + w * .1, z, w, w * .66, w * .8, s, (k < .72 ? K.stone : K.face).map(v => v * g), 2.5); }
  // beams and rafters, fallen every way
  if (!fort) for (let i = 0; i < Math.min(26, Math.round(total * .8)); i++) { const s = b.id * 17 + i + 900, p = spots[Math.floor(h2(s, 1, 1) * spots.length)], x = p.x, z = p.z; if (F.V(x, z) < K.tile || Math.abs(x - b.x) > b.w / 2 + 1 || Math.abs(z - b.z) > b.d / 2 + 1) continue;
    const l = 1.3 + h2(s, 3, 3) * 2.4, a = h2(s, 4, 4) * 6.3, tl = h2(s, 5, 5) * .7, y = hAt(x, z) + p.h, dx = Math.cos(a) * Math.cos(tl) * l / 2, dy = Math.sin(tl) * l / 2, dz = Math.sin(a) * Math.cos(tl) * l / 2, r = .05 + .035 * h2(s, 6, 6), g = (.34 + .26 * h2(s, 7, 7)) * char, sx = -Math.sin(a) * r, sz = Math.cos(a) * r, A = [x - dx, y - dy + dy * .8, z - dz], C = [x + dx, y + dy + dy * .8 + .1, z + dz], col = [g * 1.12, g * .88, g * .66];
    const ring = q => [[q[0] + sx, q[1] + r, q[2] + sz], [q[0] - sx, q[1] + r, q[2] - sz], [q[0] - sx, q[1] - r, q[2] - sz], [q[0] + sx, q[1] - r, q[2] + sz]], U = ring(A), V = ring(C), ns = [[0, 1, 0], [-sx / r, 0, -sz / r], [0, -1, 0], [sx / r, 0, sz / r]];
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; for (const [q, u, v] of [[U[k], 0, 0], [V[k], l, 0], [V[m], l, .2], [U[k], 0, 0], [V[m], l, .2], [U[m], 0, .2]]) put(out.WD, q[0], q[1], q[2], ns[k], col, v, u); }
    for (const Q of [U, V]) for (const k of [0, 1, 2, 0, 2, 3]) put(out.WD, Q[k][0], Q[k][1], Q[k][2], [Math.sign(Q === V ? dx : -dx), 0, 0], [.7, .56, .38], 0, 0); }
}

/** The working out of one building (on the worker, or here if there is none). down: is its door down with the wall round it? */
export function solve(job, batches, ranges, MAP) { const b = MAP.BUILDINGS[job.id], r = wreck(b, batches, ranges[job.id], job.hits, job.breach, MAP.hAt, job.from, job.before, job);
  return { id: job.id, raid: job.raid, char: job.char, drop: job.drop, n: job.hits.length, breach: job.breach, parts: r.parts, fell: r.fell, lumps: r.lumps, seats: r.seats, down: r.down }; }
