// @ts-nocheck
// The broken town on the screen: what ruin.ts works out for a struck building is put in place of the whole one.
// The town stays the few big meshes it is (buildings.ts): a struck building's triangles in them are shrunk to a point, and its
// broken self is written into one more mesh per material, shared by every damaged building. The working out is done on the raid's
// worker (raid.worker.ts), so no frame waits for it, and all the meshes are there and drawn (empty) from the start, so that the first
// hit compiles nothing. What comes down falls in pieces for a second or two, in one mesh of its own.
import { B } from '../../game/core';
import { PARTS, solve, lossField } from './ruin';

const G = 9.8, FALL = 12000;   // the most triangles in the air
const KINDS = [['position', 'p', 3], ['normal', 'n', 3], ['color', 'c', 4], ['uv', 'u', 2]];
const MESH = { PL: 'plaster', TL: 'tiles', WD: 'wood', ST: 'stone', RB: 'rubble', TH: 'thatch', IR: 'iron', DK: 'dark', GL: 'glow', CL: 'cloth' };
// (the pieces in the air are drawn as rubble: their own materials' colours, given to them here)
const LIME = { PL: [1.42, 1.38, 1.32], ST: [1.2, 1.16, 1.08], RB: [1.15, 1.1, 1] };   // (a bell tower's falling top, seen whole: limewashed as it stood)
const TINT = { PL: [1.05, 1, .92], TL: [.95, .55, .4], WD: [.5, .38, .27], ST: [1, .95, .86], RB: [1, .95, .86], TH: [.75, .62, .4], IR: [.2, .19, .18], CL: [.8, .75, .65] };

/** whole: { PL: the town's plaster mesh ... }, batches, ranges: townData's, mats: kitMaterials, dust({ x, y, z }, size, b): a puff where a piece of building b comes down,
 *  changed(b, loss): b is broken now (loss(x, z): how much of it is down there), or whole again (no loss). */
export function townDamage(scene, town, mats, MAP, dust, changed) {
  const { whole: meshes, batches, ranges } = town;
  const empty = n => KINDS.map(([kind, , size]) => [kind, new Float32Array(n * size)]);
  const seq = n => { const I = new Uint32Array(n); for (let i = 0; i < n; i += 3) { I[i] = i; I[i + 1] = i + 1; I[i + 2] = i + 2; } return I; };
  const lay = (m, cap) => { for (const [kind, A] of empty(cap)) m.setVerticesData(kind, A, true); m.setIndices(seq(cap)); };
  const make = (name, mat, cap) => { const m = new B.Mesh(name, scene); lay(m, cap); m.material = mat; m.hasVertexAlpha = false; m.isPickable = false; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = true;
    m.subMeshes[0].indexCount = 3; m.doNotSyncBoundingInfo = true; return m; };
  // Write part of a mesh's points. Babylon forgets the rest when it is given a part, and could not put the mesh back after the
  // browser has lost the graphics card, so a whole copy is kept up to date and handed to it.
  const copies = new Map();
  const put = (m, kind, A, at) => { const v = m.getVertexBuffer(kind), key = m.name + kind; let all = copies.get(key);
    if (!all || all.vb !== v) { all = { vb: v, A: Float32Array.from(v.getData()) }; copies.set(key, all); }
    all.A.set(A, at); v.updateDirectly(A, at); v._buffer._data = all.A; };

  /* ---------- the broken buildings: one mesh per material, a stretch of it to each ---------- */
  const pools = {};
  for (const q of PARTS) if (meshes[q]) pools[q] = { m: make('kRuin' + q, mats[MESH[q]], 24576), cap: 24576, end: 0, at: new Map() };   // at: building -> { o, n: its stretch, d: what is in it }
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
      if (P.m.getTotalVertices() !== P.cap) { for (const [kind] of KINDS) P.m.setVerticesData(kind, A[kind], true); P.m.setIndices(seq(P.cap)); P.m.subMeshes[0].verticesCount = P.cap; }
      else for (const [kind] of KINDS) put(P.m, kind, A[kind], 0);
      show(P); return; }
    s = { o: P.end, n: room, used: n, d }; P.at.set(id, s); P.end += room; for (const [kind, k, size] of KINDS) put(P.m, kind, d[k], s.o * size); show(P); }
  /** Take a whole building out of the town's own meshes, or put it back. */
  function swap(id, on) { for (const q of PARTS) { const R = ranges[id]?.[q]; if (!R || !meshes[q]) continue; const P = batches[q].p, a = R[0] * 3, b = R[1] * 3;
    put(meshes[q], 'position', on ? P.slice(a, b) : new Float32Array(b - a).map((_, i) => P[a + i % 3]), a); } }

  /* ---------- what is falling ---------- */
  const air = make('kRuinFall', mats.rubble, FALL * 3), AP = new Float32Array(FALL * 9); let bits = [], used = 0;
  /** The triangles that have come down, in lumps a metre or so across that go together. */
  function fall(fell, S) {
    if (used && !bits.length) used = 0;
    const lumps = new Map(), o0 = used; const N = [], C = [], U = [];
    for (const q in fell) { const d = fell[q], c = (S.falling && LIME[q]) || TINT[q] || [1, 1, 1], every = Math.max(1, d.count / 3 / (S.falling ? 5200 : 2600));
      for (let f = 0; f < d.count / 3 && used < FALL; f += every) { const i = Math.floor(f) * 3, p = d.p, x = (p[i * 3] + p[i * 3 + 3] + p[i * 3 + 6]) / 3, y = (p[i * 3 + 1] + p[i * 3 + 4] + p[i * 3 + 7]) / 3, z = (p[i * 3 + 2] + p[i * 3 + 5] + p[i * 3 + 8]) / 3;
        const key = Math.floor(x / 1.1 + Math.sin(y * 3) * .3) + ',' + Math.floor(y / .9) + ',' + Math.floor(z / 1.1 + Math.sin(y * 2) * .3); let L = lumps.get(key);
        if (!L) { lumps.set(key, L = { t: [], x: 0, y: 0, z: 0, n: 0 }); }
        L.x += x; L.y += y; L.z += z; L.n++; L.t.push(used, d, i); used++;
        for (let k = 0; k < 3; k++) { const j = i + k; N.push(d.n[j * 3], d.n[j * 3 + 1], d.n[j * 3 + 2]); C.push(d.c[j * 4] * c[0], d.c[j * 4 + 1] * c[1], d.c[j * 4 + 2] * c[2], 1); U.push(d.u[j * 2], d.u[j * 2 + 1]); } } }
    if (used === o0) return;
    put(air, 'normal', new Float32Array(N), o0 * 9); put(air, 'color', new Float32Array(C), o0 * 12); put(air, 'uv', new Float32Array(U), o0 * 6);
    const b = S.b, h = S.hits[S.hits.length - 1] || { x: b.x, y: MAP.hAt(b.x, b.z) + b.h, z: b.z }, T = S.falling && ranges[b.id].belfry, cut = T ? T.y0 + (T.by - T.y0) * .5 : 0;
    for (const L of lumps.values()) { L.x /= L.n; L.y /= L.n; L.z /= L.n; const m = L.t.length / 3; L.at = new Float32Array(m * 9); L.tri = new Int32Array(m);
      for (let k = 0; k < m; k++) { const [t, d, i] = [L.t[k * 3], L.t[k * 3 + 1], L.t[k * 3 + 2]]; L.tri[k] = t; for (let c = 0; c < 9; c += 3) { L.at[k * 9 + c] = d.p[i * 3 + c] - L.x; L.at[k * 9 + c + 1] = d.p[i * 3 + c + 1] - L.y; L.at[k * 9 + c + 2] = d.p[i * 3 + c + 2] - L.z; } }
      L.t = null; const dx = L.x - h.x, dz = L.z - h.z, dist = Math.hypot(dx, L.y - h.y, dz), out = Math.hypot(L.x - b.x, L.z - b.z) || 1, r = Math.random;
      // the struck place goes first and what rested on it after; mostly straight down, a little outward
      L.wait = Math.min(.9, dist * .07) + r() * .18; L.age = 0; const o = r() * 1.6 + (dist < 2 ? 1.5 : 0); L.vx = (L.x - b.x) / out * o + (r() - .5); L.vz = (L.z - b.z) / out * o + (r() - .5);
      L.w = [(r() - .5) * 3.4, (r() - .5) * 1.6, (r() - .5) * 3.4]; L.floor = MAP.hAt(L.x, L.z) + .25; L.big = m; L.b = b;
      // a bell tower: its middle bursts, and all above drops straight down after it, in one piece, into its own dust
      if (T && Math.abs(L.x - T.x) < T.r + .3 && Math.abs(L.z - T.z) < T.r + .3 && L.y > cut - 2) { const mid = L.y < cut + 2.5; L.wait = mid ? r() * .22 : .28; L.floor += 1.2; if (!mid) { L.vx = .25; L.vz = -.15; L.w = [0, 0, 0]; } else { L.vx *= 2; L.vz *= 2; } }
      bits.push(L); } }
  function step(dt) {
    if (!bits.length) { if (used) { used = 0; AP.fill(0); air.subMeshes[0].indexCount = 3; put(air, 'position', AP.subarray(0, 9), 0); } return; }
    let keep = 0;
    for (const L of bits) { L.age += dt; const t = Math.max(0, L.age - L.wait), y = L.y - G / 2 * t * t, down = y < L.floor;
      if (down) { for (const k of L.tri) AP.fill(0, k * 9, k * 9 + 9); if (Math.random() < Math.min(.34, L.big * .03)) dust({ x: L.x + L.vx * t, y: L.floor, z: L.z + L.vz * t }, Math.min(1, L.big / 14), L.b); continue; }
      const cx = Math.cos(L.w[0] * t), sx = Math.sin(L.w[0] * t), cz = Math.cos(L.w[2] * t), sz = Math.sin(L.w[2] * t), X = L.x + L.vx * t, Z = L.z + L.vz * t;
      for (let k = 0; k < L.tri.length; k++) for (let c = 0; c < 9; c += 3) { const o = k * 9 + c, a = L.at[o], b = L.at[o + 1], d = L.at[o + 2], b2 = b * cx - d * sx, d2 = b * sx + d * cx, w = L.tri[k] * 9 + c;
        AP[w] = X + a * cz - b2 * sz; AP[w + 1] = y + a * sz + b2 * cz; AP[w + 2] = Z + d2; }
      bits[keep++] = L; }
    bits.length = keep; put(air, 'position', used === FALL ? AP : AP.subarray(0, used * 9), 0); air.subMeshes[0].indexCount = Math.max(3, used * 3); }

  /* ---------- hits, and the working out ---------- */
  const state = new Map(); let raid = 0;   // building -> { b, hits, breach, char, drop, done: hits shown, was: the breach shown, charWas, dropWas, busy, out: taken out of the town }
  const of = b => { let S = state.get(b.id); if (!S) state.set(b.id, S = { b, hits: [], breach: 0, char: 0, drop: false, done: 0, was: 0, charWas: 0, dropWas: false, busy: false }); return S; };
  const due = S => S.hits.length > S.done || S.char > S.charWas || S.drop && !S.dropWas;
  function shown(S, r) { if (!S.out) { S.out = true; swap(S.b.id, false); } S.falling = r.drop && !S.dropWas; S.charWas = r.char; S.dropWas = r.drop; for (const q in pools) write(pools[q], S.b.id, r.parts[q]); fall(r.fell, S); S.done = r.n; S.was = r.breach; S.b.down = r.down; changed(S.b, lossField(S.b, S.hits.slice(0, r.n), r.breach)); }
  function ask(S) { S.busy = true; const job = { id: S.b.id, hits: S.hits.slice(), breach: S.breach, from: S.done, before: S.was, char: S.char, char0: S.charWas, drop: S.drop, drop0: S.dropWas, raid };
    const worker = town.worker;   // (it may come up after the raid has begun: prepare.ts wrecker)
    if (worker) { worker.onmessage = ({ data }) => { if (data.parts) answer(data); }; worker.postMessage({ wreck: job }); } else setTimeout(() => answer(solve(job, batches, ranges, MAP)), 0); }
  function answer(r) { if (r.raid !== raid) return; const S = state.get(r.id); if (!S) return; S.busy = false; shown(S, r); if (due(S)) ask(S); }
  return {
    meshes: [...Object.values(pools).map(P => P.m), air], casters: [...['PL', 'TL', 'WD', 'ST', 'RB', 'TH'].map(q => pools[q]?.m).filter(Boolean), air],
    /** A round shot has struck building b at p, its wall facing (nx, nz). */
    hit(b, p, nx, nz) { if (!ranges[b.id]) return; const S = of(b);
      if (S.hits.length >= 60) return; S.hits.push({ x: p.x, y: p.y, z: p.z, nx, nz }); S.breach = b.breach || 0; if (!S.busy) ask(S); },
    /** Fire has eaten this much of it (0..1). */
    burn(b, char) { if (!ranges[b.id]) return; const S = of(b); S.char = char; S.breach = Math.max(S.breach, b.breach || 0); if (!S.busy) ask(S); },
    /** Its bell tower comes down. */
    topple(b) { if (!ranges[b.id]?.belfry) return; const S = of(b); S.drop = true; if (!S.busy) ask(S); },
    offThread: () => !!town.worker, step, busy: () => bits.length > 0 || [...state.values()].some(S => S.busy),
    /** A new raid: the town whole again. */
    clear() { raid++; for (const S of state.values()) { if (S.out) swap(S.b.id, true); S.b.down = null; changed(S.b, null); } state.clear(); bits = []; step(0);
      for (const q in pools) { const P = pools[q]; if (P.end) put(P.m, 'position', new Float32Array(P.end * 3), 0); P.at.clear(); P.end = 0; show(P); } } };
}
