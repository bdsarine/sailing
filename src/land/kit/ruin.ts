// @ts-nocheck
// Buildings broken by round shot. No ready-made ruins: the building's own triangles, as the town was built (townData.ts), are cut
// up fine where it has been struck, and those the shot has brought down are taken out. What is left gets the thickness of its
// wall along every broken edge and an inside, and the fallen stuff lies in a heap at its foot. Plain geometry, no scene, so that
// it can be looked at and measured on its own; damage.ts puts it on the screen.
//
// How much is down is one smooth field over the plan (loss): each shot adds to it round the place it struck, and a building near its
// end goes down all over. Walls lose their height by it, from the top, along a ragged line, so that nothing is left hanging in
// the air; roofs fall in where it is high; and each shot also makes a hole of its own.

const h2 = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
const sm = v => v * v * (3 - 2 * v), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
/** Smooth noise, 0..1. */
export function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k);
  const L = (a, b, t) => a + (b - a) * t, at = (a, b, c) => h2(i + a, j + b, k + c);
  return L(L(L(at(0, 0, 0), at(1, 0, 0), u), L(at(0, 1, 0), at(1, 1, 0), u), v), L(L(at(0, 0, 1), at(1, 0, 1), u), L(at(0, 1, 1), at(1, 1, 1), u), v), w); }

/** What a building of each kind is made of. w: how much one shot takes away round it, r: how far round (m), hole: the hole it makes
 *  (m), all: how much of the whole goes as it nears its end, most: the most that can go, thick: its walls (m), heap: how high its
 *  rubble lies (m), stone: its broken heart, face: the bits of its face among the rubble. */
export const MAKE = {
  house: { w: .3, r: 3.6, hole: .85, all: .5, most: 1, thick: .42, heap: 1.5, stone: [.78, .66, .54], face: [.95, .88, .76] },
  row: { w: .3, r: 3.6, hole: .85, all: .1, most: 1, thick: .42, heap: 1.5, stone: [.78, .66, .54], face: [.95, .88, .76] },
  hut: { w: .5, r: 3, hole: .8, all: .6, most: 1, thick: .2, heap: .6, pad: 1.5, stone: [.6, .48, .32], face: [.66, .54, .38] },
  warehouse: { w: .27, r: 4, hole: .9, all: .4, most: 1, thick: .55, heap: 1.7, stone: [.8, .74, .66], face: [.9, .86, .78] },
  church: { roof: .42, w: .2, r: 4.2, hole: .9, all: .3, most: .92, thick: .8, heap: 2, stone: [.82, .76, .68], face: [.95, .92, .84] },
  fort: { w: .1, r: 4.6, hole: .55, all: 0, most: .8, thick: 1.3, heap: 3, stone: [.74, .69, .62], face: [.92, .88, .82] },
};
MAKE.governor = MAKE.customs = { ...MAKE.house, w: .24, all: .4 };

/** How much of building b is down at a place, 0..1, for these hits and this breach. */
export function lossField(b, list, br) { const K = MAKE[b.kind] || MAKE.house, all = K.all * sm(clamp((br - .45) / .55, 0, 1));
  return (x, z) => { let s = 0; for (const h of list) { const dx = x - h.x, dz = z - h.z; s += K.w * Math.exp(-(dx * dx + dz * dz) / (K.r * K.r)); } return Math.min(K.most, s + all); }; }

const ORDER = ['PL', 'TL', 'WD', 'ST', 'RB', 'TH', 'IR', 'DK', 'GL', 'CL'];
/** The batches a building can lose, as damage.ts names its meshes. */
export const PARTS = ORDER;
// a corner: position 3, normal 3, colour 3, uv 2
const N = 11;

/** b: the building, batches and range: where its triangles are (townData.ts), hits: [{ x, y, z, nx, nz }] where it was struck,
 *  breach: 0..1 how near its end it is, hAt: the ground. Returns { parts: { PL: { p, n, c, u } ... } as loose triangles, gone(x, z): how
 *  much is down at a place, down: the pieces that fell since the hits before (from: how many hits those were) }. */
/*  o: char, char0: 0..1 how far fire has eaten it, now and before; drop, drop0: its bell tower is down, now and before. */
export function wreck(b, batches, range, hits, breach, hAt, from = 0, before = 0, o = {}) {
  const char = o.char || 0, char0 = o.char0 || 0, T0 = range.belfry, first = !from && !char0 && !o.drop0;
  const K = MAKE[b.kind] || MAKE.house, fort = b.kind === 'fort';
  // its foot and its height
  let base = 1e9, tip = -1e9;
  for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) base = Math.min(base, hAt(b.x + (i / 4 - .5) * b.w, b.z + (k / 4 - .5) * b.d));
  if (fort) base = Math.max(base, hAt(b.x, b.z) - 2);
  for (const q of ORDER) { const R = range[q]; if (!R || q === 'IR') continue; const P = batches[q].p; for (let i = R[0]; i < R[1]; i++) tip = Math.max(tip, P[i * 3 + 1]); }
  const wallTop = Math.min(tip, hAt(b.x, b.z) + b.h + (fort ? 1.4 : .4)), tall = Math.max(1, tip - base);
  const lossOf = (list, br) => lossField(b, list, br);
  const nearT = (x, z) => Math.exp(-((x - T0.x) ** 2 + (z - T0.z) ** 2) / ((T0.r + 1.6) ** 2)), withT = (L, drop) => T0 && drop ? (x, z) => Math.min(K.most, L(x, z) + .85 * nearT(x, z)) : L;
  const loss = withT(lossOf(hits, breach), o.drop), old = first ? () => 0 : withT(lossOf(hits.slice(0, from), before), o.drop0);
  // the bell tower stands, holed, until its middle gives way; then all above that is down
  const inT = (x, y, z) => T0 && Math.abs(x - T0.x) < T0.r && Math.abs(z - T0.z) < T0.r && y > base + b.h * .8, cutT = T0 ? T0.y0 + (T0.by - T0.y0) * .5 : 0;
  // is this place down? roof: tiles, thatch; the ragged line comes from two sizes of noise, the small one squared off a little, as courses break
  const rag = (x, y, z) => .3 * (noise(x * .55, y * .3, z * .55) - .5) + .16 * (noise(Math.floor(x * 2.2) / 1.2, Math.floor(y * 3) / 1.6, Math.floor(z * 2.2) / 1.2) - .5);
  const down = (list, L, x, y, z, roof, ch, drop) => { const D = L(x, z) + (roof ? ch * (.3 + .45 * noise(x * .4, 2, z * .4)) : ch * .1); if (D < .06) return false;
    const tower = inT(x, y, z); if (tower && drop && y > cutT + (noise(x * 1.1, y * .4, z * 1.1) - .5) * 3) return true;
    for (const h of list) { const dx = x - h.x, dy = y - h.y, dz = z - h.z, r = K.hole * (.75 + .6 * noise(x * 1.7 + h.x, y * 1.7, z * 1.7 + h.z)); if (dx * dx + dy * dy + dz * dz < r * r) return true; }
    if (D < .2 || tower) return false;
    if (roof) return D * 1.25 + rag(x, 0, z) * 1.3 > (K.roof || .46);
    const up = fort ? (y - base) / Math.max(1, wallTop - base) : (y - base) / tall;   // 0 at the foot .. 1 at the top
    return up > 1.02 - (D - .16) * (fort ? .95 : 1.12) + rag(x, y, z) * (.35 + D); };
  const was = hits.slice(0, from), isDown = (x, y, z, roof) => down(hits, loss, x, y, z, roof, char, o.drop), wasDown = (x, y, z, roof) => !first && down(was, old, x, y, z, roof, char0, o.drop0);

  const out = {}, fell = {}; for (const q of ORDER) { out[q] = []; fell[q] = []; }
  const push = (A, v) => { for (let i = 0; i < N; i++) A.push(v[i]); };
  const mid = (a, c) => { const m = new Array(N); for (let i = 0; i < N; i++) m[i] = (a[i] + c[i]) / 2; return m; };
  const d2 = (a, c) => (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2 + (a[2] - c[2]) ** 2;
  const key = v => Math.round(v[0] * 50) + ',' + Math.round(v[1] * 50) + ',' + Math.round(v[2] * 50);
  const fine = fort ? 1.05 : .62;

  for (const q of ORDER) { const R = range[q]; if (!R || R[3] <= R[2]) continue; const T = batches[q], roof = q === 'TL' || q === 'TH', wall = q === 'PL' || q === 'ST' || q === 'RB' || roof;
    const at = i => [T.p[i * 3], T.p[i * 3 + 1], T.p[i * 3 + 2], T.n[i * 3], T.n[i * 3 + 1], T.n[i * 3 + 2], T.c[i * 4], T.c[i * 4 + 1], T.c[i * 4 + 2], T.u[i * 2], T.u[i * 2 + 1]];
    const kept = [], edges = new Map();
    const leaf = (A, B, C, big) => {
      const x = (A[0] + B[0] + C[0]) / 3, y = (A[1] + B[1] + C[1]) / 3, z = (A[2] + B[2] + C[2]) / 3;
      const over = roof || !fort && A[4] * A[4] > .1 && wall && y > base + b.h * .5;   // (a vault under the tiles goes with them)
      // (eaves, beams and ridge go with whichever of wall and roof goes first; and what is dark behind a church's openings with its walls)
      const hung = !fort && !wall && y > base + b.h * .55, dn = (f, L) => f(x, y, z, over) || hung && f(x, y, z, true) || b.kind === 'church' && q === 'DK' && L(x, z) > .3;
      if (dn(isDown, loss)) { if (!(!first && dn(wasDown, old)) && q !== 'DK' && q !== 'GL') { push(fell[q], A); push(fell[q], B); push(fell[q], C); }
        if (big) for (const [a, c] of [[A, B], [B, C], [C, A]]) { const k1 = key(a), k2 = key(c); edges.set(k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1, 1); }
        return; }
      kept.push([A, B, C, big]); };
    const cut = (A, B, C, n, big) => { const ab = d2(A, B), bc = d2(B, C), ca = d2(C, A), m = Math.max(ab, bc, ca);
      if (n > 0 && m > fine * fine) { if (m === ab) { const M = mid(A, B); cut(A, M, C, n - 1, big); cut(M, B, C, n - 1, big); } else if (m === bc) { const M = mid(B, C); cut(A, B, M, n - 1, big); cut(A, M, C, n - 1, big); }
        else { const M = mid(C, A); cut(A, B, M, n - 1, big); cut(M, B, C, n - 1, big); } return; }
      leaf(A, B, C, big); };
    // whole pieces (a window, a beam, a moulding) go or stay together, by where their middle is: their triangles share corners' neighbourhood
    for (let i = R[2]; i < R[3]; i += 3) { const A = at(T.i[i]), B = at(T.i[i + 1]), C = at(T.i[i + 2]), x = (A[0] + B[0] + C[0]) / 3, z = (A[2] + B[2] + C[2]) / 3, size = Math.sqrt(Math.max(d2(A, B), d2(B, C), d2(C, A)));
      const near = loss(x, z) > .05 || char > 0 && !(T0 && inT(x, A[1], z)) || o.drop && Math.abs(x - T0.x) < T0.r + 1 && Math.abs(z - T0.z) < T0.r + 1 || size > 3 && (loss(A[0], A[2]) > .05 || loss(B[0], B[2]) > .05 || loss(C[0], C[2]) > .05 || hits.some(h => Math.hypot(h.x - x, h.z - z) < size));
      // (a wall or a roof, which has a thickness and an inside, is a broad face; a moulding's strips are not)
      const ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2], bx = C[0] - A[0], by = C[1] - A[1], bz = C[2] - A[2], broad = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / size > (fort ? 1.6 : .7)
        && A[4] > -.5 && (!fort || A[4] > .5 || A[3] * (x - b.x) + A[5] * (z - b.z) > 0);   // (nor the back of a slab, or a fort's inner walls: theirs is the rampart's earth)
      // (what stands above a bell tower's burst middle comes down whole, so it is not cut up)
      const whole = v => Math.abs(v[0] - T0.x) < T0.r + .7 && Math.abs(v[2] - T0.z) < T0.r + .7 && v[1] > cutT + 1.6;
      if (o.drop && T0 && whole(A) && whole(B) && whole(C)) { if (!o.drop0 && q !== 'DK' && q !== 'GL') { push(fell[q], A); push(fell[q], B); push(fell[q], C); } continue; }
      if (near && size > fine) cut(A, B, C, 15, wall && broad); else leaf(A, B, C, false); }
    const O = out[q], heart = out.RB, thick = roof ? .14 : K.thick, rim = q === 'TL' ? out.WD : q === 'TH' ? O : heart, rc = roof ? [.42, .3, .2] : K.stone;
    for (const [A, B, C, big] of kept) {
      // soot and dust, and broken plaster, near where it was struck
      for (const v of [A, B, C]) if (wall || q === 'WD') { let s = 0; for (const h of hits) { const e = (v[0] - h.x) ** 2 + (v[1] - h.y) ** 2 + (v[2] - h.z) ** 2; s = Math.max(s, Math.exp(-e / 3.2)); }
        const g = 1 - .42 * s * (.5 + noise(v[0] * 2, v[1] * 2, v[2] * 2)); if (s > .02) { v[6] *= g; v[7] *= g * .97; v[8] *= g * .93; } }
      // and burnt: black over the openings and up toward the eaves, timber blackest
      if (char) for (const v of [A, B, C]) { const up = clamp((v[1] - base) / Math.max(1, b.h), 0, 1.2), s = clamp(char * (q === 'WD' || roof ? .95 : .25 + .75 * up) * (.45 + 1.1 * noise(v[0] * .8, v[1] * .5, v[2] * .8)), 0, .9); v[6] *= 1 - s; v[7] *= 1 - s * 1.02; v[8] *= 1 - s; }
      push(O, A); push(O, B); push(O, C);
      if (!big) continue;
      const L = loss((A[0] + B[0] + C[0]) / 3, (A[2] + B[2] + C[2]) / 3); if (L < .05 && !char) continue;
      // the inside face, a wall's thickness in, darker
      const inn = v => { const w = v.slice(); w[0] -= v[3] * thick; w[1] -= v[4] * thick; w[2] -= v[5] * thick; w[3] = -v[3]; w[4] = -v[4]; w[5] = -v[5]; const k = roof ? .45 : .62; w[6] *= k; w[7] *= k * .96; w[8] *= k * .9; return w; };
      const a = inn(A), c = inn(B), e = inn(C); push(O, a); push(O, e); push(O, c);
      // and the broken heart of the wall wherever its neighbour is down
      for (const [U, V, u, v] of [[A, B, a, c], [B, C, c, e], [C, A, e, a]]) { const k1 = key(U), k2 = key(V); if (!edges.has(k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1)) continue;
        // facing out of the wall, away from this piece
        const X = [U, V][0], ox = (U[0] + V[0]) / 2 - (A[0] + B[0] + C[0]) / 3, oy = (U[1] + V[1]) / 2 - (A[1] + B[1] + C[1]) / 3, oz = (U[2] + V[2]) / 2 - (A[2] + B[2] + C[2]) / 3, ol = Math.hypot(ox, oy, oz) || 1;
        const v0 = [A[3], A[4], A[5]], t = (.72 + .5 * h2(X[0], X[1], X[2])), jut = .16 * h2(U[2], V[0], U[1]);
        const mk = (w, inner) => { const s = inner ? .82 : 1; return [w[0] + ox / ol * jut * (inner ? 1.6 : .3), w[1] + oy / ol * jut * (inner ? 1.6 : .3), w[2] + oz / ol * jut * (inner ? 1.6 : .3), ox / ol, oy / ol, oz / ol, rc[0] * t * s, rc[1] * t * s, rc[2] * t * s, ((inner ? w[0] + v0[0] * thick : w[0]) + (inner ? w[2] + v0[2] * thick : w[2]) + w[1] * .8) / 2.5, (inner ? thick : 0) / 2.5 + X[1] * .31]; };
        const p0 = mk(U, 0), p1 = mk(V, 0), p2 = mk(v, 1), p3 = mk(u, 1); push(rim, p0); push(rim, p1); push(rim, p2); push(rim, p0); push(rim, p2); push(rim, p3); } } }
  heap(b, K, loss, hAt, base, out, fort, tall);
  const pack = A => { const n = A.length / N, r = { p: new Float32Array(n * 3), n: new Float32Array(n * 3), c: new Float32Array(n * 4), u: new Float32Array(n * 2), count: n };
    for (let i = 0; i < n; i++) { const o = i * N; r.p.set([A[o], A[o + 1], A[o + 2]], i * 3); r.n.set([A[o + 3], A[o + 4], A[o + 5]], i * 3); r.c.set([A[o + 6], A[o + 7], A[o + 8], 1], i * 4); r.u[i * 2] = A[o + 9]; r.u[i * 2 + 1] = A[o + 10]; } return r; };
  const parts = {}, fallen = {}; for (const q of ORDER) { if (out[q].length) parts[q] = pack(out[q]); if (fell[q].length) fallen[q] = pack(fell[q]); }
  return { parts, fell: fallen, loss, base, tall };
}

/** The rubble: a mound where the walls came down, spilling outside, with stones, tiles and beams lying in it. */
function heap(b, K, loss, hAt, base, out, fort, tall) {
  const RB = out.RB, WD = out.WD, TL = out.TL, pad = K.pad || (fort ? 9 : 3), step = fort ? 1.05 : .75, nx = Math.ceil((b.w + 2 * pad + (fort ? 6 : 0)) / step), nz = Math.ceil((b.d + 2 * pad + (fort ? 6 : 0)) / step), x0 = b.x - nx * step / 2, z0 = b.z - nz * step / 2;
  // what has come down lies within a few metres: the loss at a place, blurred outward from the building
  const inX = x => clamp(x, b.x - b.w / 2 + .3, b.x + b.w / 2 - .3), inZ = z => clamp(z, b.z - b.d / 2 + .3, b.z + b.d / 2 - .3), ex = fort ? 4 : 0;
  const H = (x, z) => { const cx = clamp(x, b.x - b.w / 2 - ex + .3, b.x + b.w / 2 + ex - .3), cz = clamp(z, b.z - b.d / 2 - ex + .3, b.z + b.d / 2 + ex - .3), o = Math.hypot(x - cx, z - cz), D = loss(cx, cz); if (D < .22) return 0;
    const edge = Math.min(b.w / 2 + ex - Math.abs(cx - b.x), b.d / 2 + ex - Math.abs(cz - b.z)), wall = Math.exp(-((edge - (fort ? 2 : .4)) ** 2) / (fort ? 18 : 5));   // (most under the walls, less in the middle of the floor)
    const m = K.heap * (D - .2) / .8 * (.45 + .75 * wall) * clamp(1 - o / (pad * (.45 + .6 * D)), 0, 1);
    return Math.max(0, m * (.55 + .9 * noise(x * .7, 3, z * .7)) + (m > .05 ? .18 * (noise(x * 2.3, 9, z * 2.3) - .5) : 0) - .03); };
  const Y = new Float32Array((nx + 1) * (nz + 1)), J = [];
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) { const x = x0 + i * step + (h2(i, k, b.id) - .5) * step * .6, z = z0 + k * step + (h2(k, i, b.id + 7) - .5) * step * .6; J.push([x, z]); Y[k * (nx + 1) + i] = H(x, z); }
  const put = (A, x, y, z, n, c, u, v) => A.push(x, y, z, n[0], n[1], n[2], c[0], c[1], c[2], u, v);
  // the mound: soft over its lumps, its colour drifting from mortar to tile to stone; and bare trodden earth for a floor where the walls stood open
  const at = J.map(([x, z], q) => { const floor = !fort && Math.abs(x - b.x) < b.w / 2 - .1 && Math.abs(z - b.z) < b.d / 2 - .1 && loss(x, z) > .015, y = Y[q]; return { x, z, on: y >= .04 || floor, y: hAt(x, z) + (y >= .04 ? y : floor ? .05 : -.12), bare: y < .04 }; });
  const nor = at.map((p, q) => { const i = q % (nx + 1), k = Math.floor(q / (nx + 1)), l = at[k * (nx + 1) + Math.max(0, i - 1)], r = at[k * (nx + 1) + Math.min(nx, i + 1)], u = at[Math.max(0, k - 1) * (nx + 1) + i], d = at[Math.min(nz, k + 1) * (nx + 1) + i];
    const ax = (r.y - l.y) / Math.max(.1, r.x - l.x), az = (d.y - u.y) / Math.max(.1, d.z - u.z), m = Math.hypot(ax, 1, az); return [-ax / m, 1 / m, -az / m]; });
  const col = at.map(p => { const w = noise(p.x * .9, 5, p.z * .9), v = noise(p.x * 2.6, 8, p.z * 2.6), g = .85 + .5 * v, t = clamp((w - .35) * 2.6, 0, 1), dirt = [.62, .54, .43]; return (p.bare ? dirt : K.stone.map((s, i) => s * (1 - t) + (w > .62 && !fort ? [.86, .66, .52] : K.face)[i] * t)).map(s => s * g); });
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const id = [k * (nx + 1) + i, k * (nx + 1) + i + 1, (k + 1) * (nx + 1) + i + 1, (k + 1) * (nx + 1) + i]; if (!id.some(q => at[q].on)) continue;
    for (const q of [id[0], id[1], id[2], id[0], id[2], id[3]]) { const p = at[q]; put(RB, p.x, p.y, p.z, nor[q], col[q], (p.x + p.y * .5) / 2.5, (p.z + p.y * .5) / 2.5); } }
  // the stones: rough blocks, each a box knocked out of true and tumbled
  const area = b.w * b.d; let D = 0; for (let i = 0; i < 25; i++) D += loss(b.x + ((i % 5) / 4 - .5) * b.w * .9, b.z + (Math.floor(i / 5) / 4 - .5) * b.d * .9) / 25;
  const tumble = (A, x, y, z, w, h, d, s, col, ts) => { const a1 = h2(s, 1, 2) * 6.3, a2 = (h2(s, 3, 4) - .5) * 1.5, a3 = (h2(s, 5, 6) - .5) * 1.5, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2), c3 = Math.cos(a3), s3 = Math.sin(a3);
    const P = []; for (let i = 0; i < 8; i++) { let px = (i & 1 ? .5 : -.5) * w * (.75 + .5 * h2(s, i, 7)), py = (i & 2 ? .5 : -.5) * h * (.75 + .5 * h2(s, i, 8)), pz = (i & 4 ? .5 : -.5) * d * (.75 + .5 * h2(s, i, 9)), t;
      t = py * c2 - pz * s2; pz = py * s2 + pz * c2; py = t; t = px * c3 - py * s3; py = px * s3 + py * c3; px = t; P.push([x + px * c1 + pz * s1, y + py, z - px * s1 + pz * c1]); }
    for (const [a, c, e, f] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) { const m = [P[a], P[c], P[e], P[f]], mx = (m[0][0] + m[2][0]) / 2 - x, my = (m[0][1] + m[2][1]) / 2 - y, mz = (m[0][2] + m[2][2]) / 2 - z, l = Math.hypot(mx, my, mz) || 1, n = [mx / l, my / l, mz / l];
      for (const q of [0, 1, 2, 0, 2, 3]) put(A, m[q][0], m[q][1], m[q][2], n, col, (m[q][0] + m[q][1]) / ts, (m[q][2] + m[q][1]) / ts); } };
  const n = Math.min(fort ? 260 : 190, Math.round(area * D * (fort ? 1.6 : 2.4)));
  for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) { const s = b.id * 31 + tries, x = b.x + (h2(s, 11, 1) - .5) * (b.w + 2 * pad), z = b.z + (h2(s, 12, 2) - .5) * (b.d + 2 * pad), y = H(x, z); if (y < .05) continue; i++;
    const q = Math.pow(h2(s, 13, 3), 2.2), w = (fort ? .35 : .2) + q * (fort ? .95 : .55), k = h2(s, 14, 4), g = .7 + .4 * h2(s, 15, 5), gy = hAt(x, z) + y;
    if (!fort && b.kind !== 'hut' && k < .28) tumble(TL, x, gy + .03, z, w * 1.3, .07, w, s, [.95 * g, .85 * g, .78 * g], 1.2);   // tiles
    else tumble(k < .7 ? RB : fort ? out.ST : out.RB, x, gy + w * .12, z, w, w * .62, w * .8, s, (k < .7 ? K.stone : K.face).map(v => v * g), 2.5); }
  // beams and rafters, fallen every way
  if (!fort) for (let i = 0; i < Math.round(area * D * .13); i++) { const s = b.id * 17 + i + 900, x = b.x + (h2(s, 1, 1) - .5) * b.w * .85, z = b.z + (h2(s, 2, 2) - .5) * b.d * .85; if (loss(x, z) < .35) continue;
    const l = 1.8 + h2(s, 3, 3) * 2.6, a = h2(s, 4, 4) * 6.3, tl = h2(s, 5, 5) * .75, y = hAt(x, z) + H(x, z), dx = Math.cos(a) * Math.cos(tl) * l / 2, dy = Math.sin(tl) * l / 2, dz = Math.sin(a) * Math.cos(tl) * l / 2, r = .07 + .05 * h2(s, 6, 6), g = .3 + .3 * h2(s, 7, 7);
    const sx = -Math.sin(a) * r, sz = Math.cos(a) * r, A = [x - dx, y - dy + dy * .8, z - dz], Bp = [x + dx, y + dy + dy * .8 + .1, z + dz], col = [g * 1.15, g * .9, g * .66];
    const ring = (p, e) => [[p[0] + sx, p[1] + r, p[2] + sz], [p[0] - sx, p[1] + r, p[2] - sz], [p[0] - sx, p[1] - r, p[2] - sz], [p[0] + sx, p[1] - r, p[2] + sz]], U = ring(A), V = ring(Bp), ns = [[0, 1, 0], [-sx / r, 0, -sz / r], [0, -1, 0], [sx / r, 0, sz / r]];
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; for (const [q, u, v] of [[U[k], 0, 0], [V[k], l, 0], [V[m], l, .2], [U[k], 0, 0], [V[m], l, .2], [U[m], 0, .2]]) put(WD, q[0], q[1], q[2], ns[k], col, v, u); }
    for (const Q of [U, V]) for (const k of [0, 1, 2, 0, 2, 3]) put(WD, Q[k][0], Q[k][1], Q[k][2], [Math.sign(Q === V ? dx : -dx), 0, 0], [.7, .55, .36], 0, 0); }
}

/** The working out of one building (on the worker, or here if there is none). down: is its door down with the wall round it? */
export function solve(job, batches, ranges, MAP) { const b = MAP.BUILDINGS[job.id], r = wreck(b, batches, ranges[job.id], job.hits, job.breach, MAP.hAt, job.from, job.before, job);
  return { id: job.id, raid: job.raid, char: job.char, drop: job.drop, n: job.hits.length, breach: job.breach, parts: r.parts, fell: r.fell, down: r.loss(b.doorX ?? b.x, b.doorZ ?? b.z) > .45 }; }
