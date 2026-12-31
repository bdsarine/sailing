// @ts-nocheck
// The broken town on the screen: what ruin.ts works out for a struck building is put in place of the whole one.
// The town stays the few big meshes it is (buildings.ts): a struck building's triangles in them are shrunk to a point, and its
// broken self is written into one more mesh per material, shared by every damaged building. The working out is done on the raid's
// worker (raid.worker.ts), so no frame waits for it, and all the meshes are there and drawn (empty) from the start, so that the first
// hit compiles nothing. Until its answer comes (a tenth of a second or so, under the dust of the strike) the page lays the shot's mark on the wall
// itself. What comes down falls as solid pieces (pieces.ts) and lies there; only a bell tower's top comes down as it stood, in a mesh of its own.
import { B, C3 } from '../../game/core';
import { own, rand, rnd } from '../../game/fx';
import { PHONE, sized } from '../../render/device';
import { PARTS, LUMP, solve, lossField } from './ruin';
import { scarOf, meet, layOn } from './scars';
import { townPieces } from './pieces';
import { craters } from './craters';

const G = 9.8, FALL = 5400;   // the most triangles of a tower's top in the air
const KINDS = [['position', 'p', 3], ['normal', 'n', 3], ['color', 'c', 4], ['uv', 'u', 2]];
const MESH = { PL: 'plaster', TL: 'tiles', WD: 'wood', ST: 'stone', RB: 'rubble', TH: 'thatch', IR: 'iron', DK: 'dark', GL: 'glow', CL: 'cloth' };
/** Room for this many corners in each at first (more is made when it is wanted). */
const ROOM = { RB: 65536, ST: 49152, PL: 32768, TL: 32768, WD: 32768 };
// (a tower's falling top is drawn as rubble: its own materials' colours, given to them here, limewashed as it stood)
const LIME = { PL: [1.42, 1.38, 1.32], ST: [1.2, 1.16, 1.08], RB: [1.15, 1.1, 1], TL: [.95, .55, .4], WD: [.5, .38, .27], TH: [.75, .62, .4], IR: [.2, .19, .18], CL: [.8, .75, .65] };
const SOLID = ['PL', 'ST', 'RB', 'TL', 'TH', 'WD', 'DK'], between = (a, b) => a + (b - a) * rand(), mix = (c, k) => c.map(v => v * k);

/** whole: { PL: the town's plaster mesh ... }, batches, ranges: townData's, mats: kitMaterials, dust({ x, y, z }, size, b): a puff where a piece of building b comes down,
 *  wet(p, size): one falls in the water; changed(b, loss): b is broken now (loss(x, z): how much of it is down there), or whole again (no loss). */
export function townDamage(scene, town, mats, MAP, dust, changed, wet = () => {}) {
  const { whole: meshes, batches, ranges } = town;
  const empty = n => KINDS.map(([kind, , size]) => [kind, new Float32Array(n * size)]);
  const seq = n => { const I = new Uint32Array(n); for (let i = 0; i < n; i += 3) { I[i] = i; I[i + 1] = i + 1; I[i + 2] = i + 2; } return I; };
  const lay = (m, cap) => { for (const [kind, A] of empty(cap)) m.setVerticesData(kind, A, true); m.setIndices(seq(cap)); };
  const bound = m => m.subMeshes[0].setBoundingInfo(m.getBoundingInfo());   // (what is see-through is sorted by the middle of its part of the mesh, which one drawn in part has not)
  const make = (name, mat, cap) => { const m = new B.Mesh(name, scene); lay(m, cap); m.material = mat; m.hasVertexAlpha = false; m.isPickable = false; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = true;
    m.subMeshes[0].indexCount = 3; bound(m); m.doNotSyncBoundingInfo = true; return m; };
  // Write part of a mesh's points. Babylon forgets the rest when it is given a part, and could not put the mesh back after the
  // browser has lost the graphics card, so a whole copy is kept up to date and handed to it.
  const copies = new Map(), copy = (m, kind) => { const v = m.getVertexBuffer(kind), key = m.name + kind; let all = copies.get(key); if (!all || all.vb !== v) { all = { vb: v, A: Float32Array.from(v.getData()) }; copies.set(key, all); } return all; };
  const put = (m, kind, A, at) => { const all = copy(m, kind), v = all.vb; all.A.set(A, at); v.updateDirectly(A, at); v._buffer._data = all.A; };
  // the marks shot leaves, on walls and on the ground (scars.ts): a sheet of pictures laid over what is there
  const marks = new B.StandardMaterial('kDamageM', scene), sheet = new B.Texture(sized('./textures/land/town_damage.webp'), scene); sheet.hasAlpha = true; sheet.wrapU = sheet.wrapV = B.Texture.CLAMP_ADDRESSMODE; sheet.anisotropicFilteringLevel = 4;
  Object.assign(marks, { diffuseTexture: sheet, useAlphaFromDiffuseTexture: true, specularColor: new C3(0, 0, 0), backFaceCulling: false, twoSidedLighting: false, zOffset: -1, disableDepthWrite: true }); mats = { ...mats, marks };

  /* ---------- the broken buildings: one mesh per material, a stretch of it to each ---------- */
  const pools = {};
  for (const q of PARTS) if (meshes[q] || q === 'MK') { const cap = Math.max(q === 'MK' ? 12288 : 6144, (ROOM[q] || 0) / (PHONE ? 2 : 1)); pools[q] = { m: make('kRuin' + q, mats[MESH[q] || 'marks'], cap), cap, end: 0, at: new Map() }; }   // at: building -> { o, n: its stretch, d: what is in it }
  const show = P => { P.m.subMeshes[0].indexCount = Math.max(3, P.end); };
  function write(P, id, d) {
    let s = P.at.get(id); const n = d ? d.count : 0;
    if (s && n <= s.n) { for (const [kind, k, size] of KINDS) if (n) put(P.m, kind, d[k], s.o * size); if (n < s.used) put(P.m, 'position', new Float32Array((s.used - n) * 3), (s.o + n) * 3); s.used = n; s.d = d; return; }
    if (!n) return;
    if (s) put(P.m, 'position', new Float32Array(s.used * 3), s.o * 3);
    const room = Math.ceil(n * 1.35 / 3) * 3;
    if (P.end + room > P.cap) {   // full: close up the gaps, in a bigger mesh if need be
      const all = [...P.at].filter(([i, q]) => i !== id && q.used).map(([i, q]) => [i, q.d, q.n]); all.push([id, d, room]);
      const want = all.reduce((t, q) => t + q[2], 0); while (P.cap < want * 1.3) P.cap *= 2;
      const A = Object.fromEntries(empty(P.cap)); P.at.clear(); P.end = 0;
      for (const [i, e, r] of all) { for (const [kind, k, size] of KINDS) A[kind].set(e[k], P.end * size); P.at.set(i, { o: P.end, n: r, used: e.count, d: e }); P.end += r; }
      if (P.m.getTotalVertices() !== P.cap) { for (const [kind] of KINDS) P.m.setVerticesData(kind, A[kind], true); P.m.setIndices(seq(P.cap)); P.m.subMeshes[0].verticesCount = P.cap; bound(P.m); }
      else for (const [kind] of KINDS) put(P.m, kind, A[kind], 0);
      show(P); return; }
    s = { o: P.end, n: room, used: n, d }; P.at.set(id, s); P.end += room; for (const [kind, k, size] of KINDS) put(P.m, kind, d[k], s.o * size); show(P); }
  /** Take a whole building out of the town's own meshes, or put it back. */
  function swap(id, on) { for (const q of PARTS) { const R = ranges[id]?.[q]; if (!R || !meshes[q]) continue; const P = batches[q].p, a = R[0] * 3, b = R[1] * 3;
    put(meshes[q], 'position', on ? P.slice(a, b) : new Float32Array(b - a).map((_, i) => P[a + i % 3]), a); } }

  /* ---------- what a shot meets, and the mark it leaves at once ---------- */
  /** Every triangle of building b as it stands now, a batch at a time: f(corners, normals, list, from, to, batch). */
  const faces = (b, f) => { const S = state.get(b.id); for (const q of SOLID) if (S?.out) { const d = pools[q]?.at.get(b.id)?.d; if (d) f(d.p, d.n, null, 0, d.count, q); } else { const R = ranges[b.id]?.[q], T = batches[q]; if (R) f(T.p, T.n, T.i, R[2], R[3], q); } };
  /** The face of building b that a ball coming through o along d (unit) strikes first: { p, n: out of it, q: the batch, t: m from o }, or null: it goes through some hole. */
  function face(b, o, d) { let best = null; const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z]; faces(b, (p, n, i, from, to, q) => { best = meet(p, n, i, from, to, O, D, q, best); }); if (!best) return null;
    const k = best.n[0] * D[0] + best.n[1] * D[1] + best.n[2] * D[2] > 0 ? -1 : 1; return { t: best.t, q: best.q, p: { x: O[0] + D[0] * best.t, y: O[1] + D[1] * best.t, z: O[2] + D[2] * best.t }, n: { x: best.n[0] * k, y: best.n[1] * k, z: best.n[2] * k } }; }
  const FRESH = 2400, fresh = make('kFreshMarks', marks, FRESH), first = [];   // first: { b, n: which of its hits, d: loose corners }: laid by the page, until the worker's answer has them
  for (const m of [fresh, pools.MK.m]) m.alphaIndex = 0;   // (before the clear water and the smoke)
  function reprint() { const n = Math.min(FRESH, first.reduce((s, q) => s + q.d.length / 8, 0)), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 4).fill(1), U = new Float32Array(n * 2); let o = 0;
    for (const q of first) for (let i = 0; i < q.d.length && o < n; i += 8, o++) { for (let k = 0; k < 3; k++) { P[o * 3 + k] = q.d[i + k]; N[o * 3 + k] = q.d[i + 3 + k]; } U[o * 2] = q.d[i + 6]; U[o * 2 + 1] = q.d[i + 7]; }
    if (n) { put(fresh, 'position', P, 0); put(fresh, 'normal', N, 0); put(fresh, 'color', C, 0); put(fresh, 'uv', U, 0); } fresh.subMeshes[0].indexCount = Math.max(3, n); fresh.isVisible = n > 0; }
  function print(b, h, n) { const S = scarOf({ id: n + b.id * 7, ...h }), d = []; faces(b, (p, m, i, from, to, q) => { if (q === 'PL' || q === 'ST' || q === 'RB') layOn(S, p, m, i, from, to, (x, y, z, e, u, v) => d.push(x, y, z, e[0], e[1], e[2], u, v)); }); if (d.length) { first.push({ b, n, d }); reprint(); } }

  /* ---------- what is falling ---------- */
  const PIECES = townPieces(scene, mats, { hAt: MAP.hAt, land: (p, size, k) => dust(p, size, null), wet }), HOLES = craters(scene, marks, put, MAP.hAt);
  /** What the broken building has shed since it was last looked at (ruin.ts lumps): the place struck goes first and what rested on it after, and some lets go only later. */
  function shed(L, S) { const b = S.b, n = L.length / 8; if (!n) return; const h = S.hits[S.hits.length - 1] || { sx: b.x, sy: MAP.hAt(b.x, b.z) + b.h, sz: b.z }, most = PHONE ? 60 : 120, every = Math.max(1, n / most), hut = b.kind === 'hut', bright = b.kind === 'fort' ? 1.05 : 1;
    own(() => { for (let f = rand() * Math.min(1, every - 1 + .01); f < n; f += every) { const o = Math.floor(f) * 8, [x, y, z, size, k, nx, nz, r] = L.subarray(o, o + 8), dist = Math.hypot(x - h.sx, y - h.sy, z - h.sz), wait = Math.min(1.3, dist * .1) + rand() * .25 + (rand() < .12 ? between(1, 4) : 0), g = between(.8, 1.15), push = dist < 2 ? between(1, 3.4) : between(.2, 1.2), p = new B.Vector3(x, y, z), v = new B.Vector3(nx * push + rnd(.7), between(-.2, dist < 2 ? 2 : .6), nz * push + rnd(.7)), l = size;
      if (k === LUMP.tile || k === LUMP.straw) { const s = Math.hypot(nx, nz); let slide = null; if (s > .15 && s < .9 && k === LUMP.tile) { const X = nx / s, Z = nz / s; let q = 0; while (q < 12 && Math.abs(x + X * q - b.x) < b.w / 2 + .4 && Math.abs(z + Z * q - b.z) < b.d / 2 + .4) q += .3; slide = q < 12 && rand() < .7 ? { x: X, z: Z, y: -s / Math.sqrt(1 - s * s), len: q } : null; } v.set(nx * between(.3, 2) + rnd(.8), rand(), nz * between(.3, 2) + rnd(.8));
        if (k === LUMP.straw) PIECES.toss('block', p, v, new B.Vector3(l, l * .35, l * 1.5), mix([.95, .78, .45], g), { wait }); else PIECES.toss('tile', p, v, new B.Vector3(.2, .2, .4), mix([1, .93, .86], g), { wait: wait + rand() * (slide ? 1.6 : .2), slide }); }
      else if (k === LUMP.beam) { const w = between(.07, .13); PIECES.toss('beam', p, v, new B.Vector3(w, w * between(.7, 1.3), Math.min(3, l * 1.2)), mix([.78, .62, .47], g), { wait }); }
      else if (k === LUMP.slab) PIECES.toss('slab', p, v.scaleInPlace(.5), new B.Vector3(between(.6, 1.15), .32, between(.5, 1)), [1, .97, .9], { wait, w: new B.Vector3(rnd(1.6), rnd(.5), rnd(1.6)), q: B.Quaternion.RotationYawPitchRoll(Math.atan2(nx, nz), Math.PI / 2, 0) });
      else PIECES.toss('block', p, v, new B.Vector3(l, l * between(.5, .85), l * between(.65, 1)), mix(hut ? [.95, .8, .6] : k === LUMP.stone || b.kind === 'fort' ? r < .5 ? [1.18, 1.12, 1] : [.95, .88, .77] : r < .2 ? [1.28, 1.24, 1.14] : r < .36 ? [1, .68, .52] : [1, .91, .78], g * bright), { wait }); } }); }

  const air = make('kRuinFall', mats.rubble, FALL * 3), AP = new Float32Array(FALL * 9); let bits = [], used = 0;
  /** The triangles of a bell tower's top, in lumps a metre or so across that go together. */
  function fall(fell, S) {
    if (used && !bits.length) used = 0;
    const lumps = new Map(), o0 = used; const N = [], C = [], U = [];
    for (const q in fell) { const d = fell[q], c = LIME[q] || [1, 1, 1], every = Math.max(1, d.count / 3 / 5200);
      for (let f = 0; f < d.count / 3 && used < FALL; f += every) { const i = Math.floor(f) * 3, p = d.p, x = (p[i * 3] + p[i * 3 + 3] + p[i * 3 + 6]) / 3, y = (p[i * 3 + 1] + p[i * 3 + 4] + p[i * 3 + 7]) / 3, z = (p[i * 3 + 2] + p[i * 3 + 5] + p[i * 3 + 8]) / 3;
        const key = Math.floor(x / 1.1 + Math.sin(y * 3) * .3) + ',' + Math.floor(y / .9) + ',' + Math.floor(z / 1.1 + Math.sin(y * 2) * .3); let L = lumps.get(key);
        if (!L) { lumps.set(key, L = { t: [], x: 0, y: 0, z: 0, n: 0 }); }
        L.x += x; L.y += y; L.z += z; L.n++; L.t.push(used, d, i); used++;
        for (let k = 0; k < 3; k++) { const j = i + k; N.push(d.n[j * 3], d.n[j * 3 + 1], d.n[j * 3 + 2]); C.push(d.c[j * 4] * c[0], d.c[j * 4 + 1] * c[1], d.c[j * 4 + 2] * c[2], 1); U.push(d.u[j * 2], d.u[j * 2 + 1]); } } }
    if (used === o0) return;
    put(air, 'normal', new Float32Array(N), o0 * 9); put(air, 'color', new Float32Array(C), o0 * 12); put(air, 'uv', new Float32Array(U), o0 * 6);
    const T = ranges[S.b.id].belfry, cut = T.y0 + (T.by - T.y0) * .5;
    // its middle bursts, and all above drops straight down after it, in one piece, into its own dust
    own(() => { for (const L of lumps.values()) { L.x /= L.n; L.y /= L.n; L.z /= L.n; const m = L.t.length / 3; L.at = new Float32Array(m * 9); L.tri = new Int32Array(m);
      for (let k = 0; k < m; k++) { const [t, d, i] = [L.t[k * 3], L.t[k * 3 + 1], L.t[k * 3 + 2]]; L.tri[k] = t; for (let c = 0; c < 9; c += 3) { L.at[k * 9 + c] = d.p[i * 3 + c] - L.x; L.at[k * 9 + c + 1] = d.p[i * 3 + c + 1] - L.y; L.at[k * 9 + c + 2] = d.p[i * 3 + c + 2] - L.z; } }
      L.t = null; L.age = 0; L.big = m; L.b = S.b; L.floor = MAP.hAt(L.x, L.z) + 1.45; const mid = L.y < cut + 2.5; L.wait = mid ? rand() * .22 : .28; L.vx = mid ? (L.x - T.x) * .8 + rnd(1) : .25; L.vz = mid ? (L.z - T.z) * .8 + rnd(1) : -.15; L.w = mid ? [rnd(1.7), 0, rnd(1.7)] : [0, 0, 0]; bits.push(L); } }); }
  function step(dt) {
    PIECES.step(dt);
    if (!bits.length) { if (used) { used = 0; AP.fill(0); air.subMeshes[0].indexCount = 3; put(air, 'position', AP.subarray(0, 9), 0); } return; }
    let keep = 0; own(() => {
    for (const L of bits) { L.age += dt; const t = Math.max(0, L.age - L.wait), y = L.y - G / 2 * t * t, down = y < L.floor;
      if (down) { for (const k of L.tri) AP.fill(0, k * 9, k * 9 + 9); const X = L.x + L.vx * t, Z = L.z + L.vz * t; if (rand() < Math.min(.34, L.big * .03)) dust({ x: X, y: L.floor, z: Z }, Math.min(1, L.big / 14), L.b);
        if (rand() < .3) { const l = between(.2, .75), a = rand() * 6.3, s = between(1, 5); PIECES.toss('block', new B.Vector3(X, L.floor, Z), new B.Vector3(Math.cos(a) * s, between(.5, 3.5), Math.sin(a) * s), new B.Vector3(l, l * .7, l * .9), mix([1.2, 1.14, 1.02], between(.75, 1.1))); } continue; }
      const cx = Math.cos(L.w[0] * t), sx = Math.sin(L.w[0] * t), cz = Math.cos(L.w[2] * t), sz = Math.sin(L.w[2] * t), X = L.x + L.vx * t, Z = L.z + L.vz * t;
      for (let k = 0; k < L.tri.length; k++) for (let c = 0; c < 9; c += 3) { const o = k * 9 + c, a = L.at[o], b = L.at[o + 1], d = L.at[o + 2], b2 = b * cx - d * sx, d2 = b * sx + d * cx, w = L.tri[k] * 9 + c;
        AP[w] = X + a * cz - b2 * sz; AP[w + 1] = y + a * sz + b2 * cz; AP[w + 2] = Z + d2; }
      bits[keep++] = L; } });
    bits.length = keep; put(air, 'position', used === FALL ? AP : AP.subarray(0, used * 9), 0); air.subMeshes[0].indexCount = Math.max(3, used * 3); }

  /* ---------- hits, and the working out ---------- */
  const state = new Map(); let raid = 0;   // building -> { b, hits, breach, char, drop, done: hits shown, was: the breach shown, charWas, dropWas, busy, out: taken out of the town }
  const of = b => { let S = state.get(b.id); if (!S) state.set(b.id, S = { b, hits: [], breach: 0, char: 0, drop: false, done: 0, was: 0, charWas: 0, dropWas: false, busy: false }); return S; };
  const due = S => S.hits.length > S.done || S.char > S.charWas || S.drop && !S.dropWas;
  function shown(S, r) { const b = S.b; if (!S.out) { S.out = true; swap(b.id, false); } S.falling = r.drop && !S.dropWas; S.charWas = r.char; S.dropWas = r.drop; for (const q in pools) write(pools[q], b.id, r.parts[q]); if (S.falling) fall(r.fell, S); shed(r.lumps, S); S.done = r.n; S.was = r.breach;
    if (first.some(q => q.b === b)) { const left = first.filter(q => q.b !== b || q.n >= r.n); first.length = 0; first.push(...left); reprint(); }
    b.down = r.down; b.wound = { seats: r.seats, n: r.n, breach: r.breach }; changed(b, lossField(b, S.hits.slice(0, r.n), r.breach)); }
  function ask(S) { S.busy = true; const job = { id: S.b.id, hits: S.hits.slice(), breach: S.breach, from: S.done, before: S.was, char: S.char, char0: S.charWas, drop: S.drop, drop0: S.dropWas, raid };
    const worker = town.worker;   // (it may come up after the raid has begun: prepare.ts wrecker)
    if (worker) { worker.onmessage = ({ data }) => { if (data.parts) answer(data); }; worker.postMessage({ wreck: job }); } else setTimeout(() => answer(solve(job, batches, ranges, MAP)), 0); }
  function answer(r) { if (r.raid !== raid) return; const S = state.get(r.id); if (!S) return; S.busy = false; shown(S, r); if (due(S)) ask(S); }
  return {
    meshes: [...Object.values(pools).map(P => P.m), air, fresh, HOLES.mesh, ...PIECES.meshes], casters: [...['PL', 'TL', 'WD', 'ST', 'RB', 'TH'].map(q => pools[q]?.m).filter(Boolean), air],
    face, pieces: PIECES, holes: HOLES.mesh, dig: HOLES.dig,
    /** A round shot has struck building b at p, its wall facing (nx, nz): the game's own reckoning. at: where it is seen to (face, and stuff: its mark; k: the ball's width). */
    hit(b, p, nx, nz, at) { if (!ranges[b.id]) return; const S = of(b); if (S.hits.length >= 60) return;
      const h = { x: p.x, y: p.y, z: p.z, nx, nz, sx: at.p.x, sy: at.p.y, sz: at.p.z, ax: at.n.x, ay: at.n.y, az: at.n.z, q: at.q, k: at.k, stuff: at.stuff, tint: at.tint }; if (h.stuff) print(b, h, S.hits.length);
      S.hits.push(h); S.breach = b.breach || 0; if (!S.busy) ask(S); },
    /** Fire has eaten this much of it (0..1). */
    burn(b, char) { if (!ranges[b.id]) return; const S = of(b); S.char = char; S.breach = Math.max(S.breach, b.breach || 0); if (!S.busy) ask(S); },
    /** Its bell tower comes down. */
    topple(b) { if (!ranges[b.id]?.belfry) return; const S = of(b); S.drop = true; if (!S.busy) ask(S); },
    /** Behind the curtain: the copies made (put), which would hold up the first hit. */
    ready() { for (const q in meshes) if (meshes[q]) copy(meshes[q], 'position'); for (const m of [...Object.values(pools).map(P => P.m), fresh, HOLES.mesh]) for (const [kind] of KINDS) copy(m, kind); },
    offThread: () => !!town.worker, step, busy: () => bits.length > 0 || [...state.values()].some(S => S.busy),
    /** A new raid: the town whole again. */
    clear() { raid++; for (const S of state.values()) { if (S.out) swap(S.b.id, true); S.b.down = S.b.wound = null; changed(S.b, null); } state.clear(); bits = []; step(0); first.length = 0; reprint(); PIECES.clear(); HOLES.clear();
      for (const q in pools) { const P = pools[q]; if (P.end) put(P.m, 'position', new Float32Array(P.end * 3), 0); P.at.clear(); P.end = 0; show(P); } } };
}
