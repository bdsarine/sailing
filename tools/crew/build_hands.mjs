#!/usr/bin/env node
// The men on the ships in a sea battle: public/models/hands.glb and hands.json, made from the raid's figures (men.glb).
// Lighter in three ways, since a battle has up to ten crews in sight and most of them far off:
//   - each look comes three times, near, middling and far (far is a couple of hundred triangles);
//   - a sailor's cutlass is taken out of his hand (he has work to do), and only the looks that go to sea are kept;
//   - only the moves used on a ship are kept, with the ship's own added (poses.mjs).
// Run: node tools/crew/build_hands.mjs   (after tools/blender/build_men.py and tools/men/build_fighters.py have made a new men.glb)
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { prune, dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { quat, vec3, mat4 } from './vec.mjs';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './ship_geometry.mjs';
import { poser, MOVES, FPS } from './poses.mjs';

const SAILORS = ['pirate_long', 'pirate_jerkin', 'pirate_frog', 'pirate_gunner', 'pirate_lanky', 'pirate_old', 'pirate_locs', 'militia_a', 'militia_b', 'militia_c', 'folk_a', 'folk_b'], FIGHTERS = ['fighter_bstylez', 'fighter_bill', 'fighter_chefry', 'fighter_chaz', 'fighter_dpop'], ARMED = ['pirate_capt', 'officer', 'soldier_a', 'soldier_b'];
const KEEP = ['idle', 'hidle', 'qidle', 'didle', 'idle2', 'walk', 'hwalk', 'qwalk', 'dwalk', 'jog', 'hjog', 'qjog', 'djog', 'hit', 'die1', 'die2', 'die3'];
const LODS = [['', 3000], ['_m', 850], ['_f', 200]], FACES = [['', 3800], ['_m', 1200], ['_f', 260]];   // (a fighter's own face: near by, his head is kept whole besides)

await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(join(ROOT, 'public/models/men.glb')), R = doc.getRoot(), skin = R.listSkins()[0], joints = skin.listJoints(), buffer = R.listBuffers()[0];
const meta = JSON.parse(readFileSync(join(ROOT, 'public/models/men.json'))), jn = joints.map(j => j.getName());

/* ---------- the figures ---------- */
const srgb = c => Math.round(Math.max(0, Math.min(1, c)) * 255);
function read(prim) { const g = s => prim.getAttribute(s), P = g('POSITION'), C = g('COLOR_0'), J = g('JOINTS_0'), W = g('WEIGHTS_0'), n = P.getCount(), e = [];
  const all = (a, k) => { const o = new Float32Array(n * k); for (let i = 0; i < n; i++) { a.getElement(i, e); for (let c = 0; c < k; c++) o[i * k + c] = e[c]; } return o; };
  return { n, P: all(P, 3), N: all(g('NORMAL'), 3), C: all(C, 4), J: all(J, 4), W: all(W, 4), I: Array.from(prim.getIndices().getArray()) }; }
/** What he holds in his right hand goes: brass, steel and wood that hang on that hand's bone alone (the colours finish.ts goes by). */
function disarm(m) { const hand = jn.indexOf('Hand.R'), par = Array.from({ length: m.n }, (_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, at = new Map();
  for (let i = 0; i < m.n; i++) { const k = [0, 1, 2].map(c => Math.round(m.P[i * 3 + c] * 5000)).join(); if (at.has(k)) par[find(i)] = find(at.get(k)); else at.set(k, i); }
  for (let t = 0; t < m.I.length; t += 3) { par[find(m.I[t])] = find(m.I[t + 1]); par[find(m.I[t + 1])] = find(m.I[t + 2]); }
  const parts = new Map(); for (let i = 0; i < m.n; i++) { const r = find(i), p = parts.get(r) || parts.set(r, { rigid: true, n: 0, z: [1e9, -1e9], skin: 0 }).get(r); p.n++; if (m.J[i * 4] !== hand || m.W[i * 4] < .98) p.rigid = false; p.z = [Math.min(p.z[0], m.P[i * 3 + 2]), Math.max(p.z[1], m.P[i * 3 + 2])]; }
  const gone = new Set([...parts].filter(([, p]) => p.rigid).map(([r]) => r)); const I = []; for (let t = 0; t < m.I.length; t += 3) if (!gone.has(find(m.I[t]))) I.push(m.I[t], m.I[t + 1], m.I[t + 2]);
  return { ...m, I, gone: [...gone].map(r => parts.get(r).n) }; }
/** Fewer triangles: the surface is simplified as one skin, then every triangle takes the flat colour of the nearest one it stands for. */
function lighten(m, want) {
  const key = new Map(), of = new Int32Array(m.n), pos = [], col = [], cnt = [], src = [];
  for (let i = 0; i < m.n; i++) { const k = [0, 1, 2].map(c => Math.round(m.P[i * 3 + c] * 4000)).join() ; let q = key.get(k); if (q === undefined) { q = pos.length / 3; key.set(k, q); pos.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); col.push(0, 0, 0); cnt.push(0); src.push(i); } of[i] = q; for (let c = 0; c < 3; c++) col[q * 3 + c] += Math.sqrt(m.C[i * 4 + c]); cnt[q]++; }
  for (let q = 0; q < cnt.length; q++) for (let c = 0; c < 3; c++) col[q * 3 + c] /= cnt[q];
  const I = []; for (let t = 0; t < m.I.length; t += 3) { const [a, b, c] = [of[m.I[t]], of[m.I[t + 1]], of[m.I[t + 2]]]; if (a !== b && b !== c && a !== c) I.push(a, b, c); }
  const P = new Float32Array(pos), A = new Float32Array(col);
  let out = I; if (I.length / 3 > want) { [out] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(I), P, 3, A, 3, [.5, .5, .5], null, want * 3, 1, []);
    if (out.length / 3 > want * 1.15) [out] = MeshoptSimplifier.simplifySloppy(new Uint32Array(I), P, 3, null, want * 3, 1); }
  // the source triangles, in a coarse grid, to find each new triangle's colour by
  const cell = .06, grid = new Map(), tri = [], gk = (x, y, z) => Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
  for (let t = 0; t < m.I.length; t += 3) { const q = [0, 1, 2].map(k => m.I[t + k]), c = [0, 1, 2].map(a => q.reduce((s, i) => s + m.P[i * 3 + a], 0) / 3), rgb = [0, 1, 2].map(a => q.reduce((s, i) => s + m.C[i * 4 + a], 0) / 3);
    const u = [0, 1, 2].map(a => m.P[q[1] * 3 + a] - m.P[q[0] * 3 + a]), w = [0, 1, 2].map(a => m.P[q[2] * 3 + a] - m.P[q[0] * 3 + a]), n = vec3.cross([], u, w), area = vec3.length(n); vec3.normalize(n, n); tri.push({ c, rgb, n, area }); const k = gk(...c); (grid.get(k) || grid.set(k, []).get(k)).push(tri.length - 1); }
  const V = { P: [], N: [], C: [], J: [], W: [], I: [] }, uniq = new Map();
  for (let t = 0; t < out.length; t += 3) { const q = [out[t], out[t + 1], out[t + 2]], p = q.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), c = [0, 1, 2].map(a => (p[0][a] + p[1][a] + p[2][a]) / 3), n = vec3.cross([], vec3.sub([], p[1], p[0]), vec3.sub([], p[2], p[0])); if (vec3.length(n) < 1e-10) continue; vec3.normalize(n, n);
    // (weighed over what lies near it, so a patch of colour smaller than the triangle doesn't take all of it)
    const size = Math.max(.02, vec3.distance(p[0], c) * .75); const sum = [0, 0, 0]; let w = 0, best = 1e9, near = null; const [gx, gy, gz] = c.map(x => Math.floor(x / cell)), rr = want > 2000 ? 1 : 2;
    for (let i = -rr; i <= rr; i++) for (let j = -rr; j <= rr; j++) for (let k = -rr; k <= rr; k++) for (const s of grid.get((gx + i) + ',' + (gy + j) + ',' + (gz + k)) || []) { const S = tri[s], d = vec3.distance(S.c, c) + .04 * (1 - vec3.dot(S.n, n)); if (d < best) { best = d; near = S; } if (vec3.dot(S.n, n) > .2) { const g = S.area * Math.exp(-(d * d) / (size * size)); w += g; for (let a = 0; a < 3; a++) sum[a] += g * S.rgb[a]; } }
    const rgb = want > 2000 || !w ? near?.rgb || [.3, .25, .2] : sum.map(x => x / w), hex = rgb.map(srgb);
    for (const i of q) { const k = i + ':' + hex.join(); let id = uniq.get(k); if (id === undefined) { id = V.P.length / 3; uniq.set(k, id); const s = src[i]; V.P.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); V.N.push(...n); V.C.push(...hex, 255); for (let a = 0; a < 4; a++) { V.J.push(m.J[s * 4 + a]); V.W.push(srgb(m.W[s * 4 + a])); } } else for (let a = 0; a < 3; a++) V.N[id * 3 + a] += n[a]; V.I.push(id); } }
  for (let i = 0; i < V.N.length; i += 3) { const l = Math.hypot(V.N[i], V.N[i + 1], V.N[i + 2]) || 1; for (let a = 0; a < 3; a++) V.N[i + a] /= l; }
  return V;
}
/** The part of a figure above his collar, every triangle of it; and the rest. */
function behead(m) { const h = [jn.indexOf('Head'), jn.indexOf('Neck')], top = i => { let b = 0; for (let k = 1; k < 4; k++) if (m.W[i * 4 + k] > m.W[i * 4 + b]) b = k; return h.includes(m.J[i * 4 + b]); }, up = Uint8Array.from({ length: m.n }, (_, i) => top(i)), A = [], B = [];
  for (let t = 0; t < m.I.length; t += 3) (up[m.I[t]] && up[m.I[t + 1]] && up[m.I[t + 2]] ? A : B).push(m.I[t], m.I[t + 1], m.I[t + 2]); return [A, { ...m, I: B }]; }
function whole(m, I, N) { const V = { P: [], N: [], C: [], J: [], W: [], I: [], fine: [] }, id = new Map(); for (const i of I) { let k = id.get(i); if (k === undefined) { id.set(i, k = V.P.length / 3); for (let a = 0; a < 3; a++) { V.P.push(m.P[i * 3 + a]); V.N.push(N[i * 3 + a]); } for (let a = 0; a < 4; a++) { V.C.push(srgb(m.C[i * 4 + a])); V.fine.push(m.C[i * 4 + a]); V.J.push(m.J[i * 4 + a]); V.W.push(srgb(m.W[i * 4 + a])); } } V.I.push(k); } return V; }
function meshOf(name, V) { const acc = (type, arr, norm = false) => doc.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buffer);
  for (let i = 0; i < V.W.length; i += 4) { const s = V.W[i] + V.W[i + 1] + V.W[i + 2] + V.W[i + 3]; V.W[i] += 255 - s; }
  const p = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(V.P))).setAttribute('NORMAL', acc('VEC3', Int8Array.from(V.N, x => Math.round(x * 127)), true)).setAttribute('COLOR_0', acc('VEC4', V.fine ? Uint16Array.from(V.fine, x => Math.round(Math.min(1, x) * 65535)) : Uint8Array.from(V.C), true))
    .setAttribute('JOINTS_0', acc('VEC4', Uint8Array.from(V.J))).setAttribute('WEIGHTS_0', acc('VEC4', Uint8Array.from(V.W), true)).setIndices(acc('SCALAR', new Uint16Array(V.I)));
  return doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)).setSkin(skin); }
/** A stick, rope or tube from a to b (his own frame, on the bind pose) that goes with one bone. */
function rod(a, b, r0, r1, rgb, bone, n = 5) { const V = { P: [], N: [], C: [], J: [], W: [], I: [] }, d = vec3.normalize([], vec3.sub([], b, a)), s = vec3.normalize([], vec3.cross([], d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), u = vec3.cross([], d, s), ji = jn.indexOf(bone);
  const add = (p, nn) => { V.P.push(...p); V.N.push(...nn); V.C.push(...rgb, 255); V.J.push(ji, 0, 0, 0); V.W.push(255, 0, 0, 0); return V.P.length / 3 - 1; };
  for (let i = 0; i < n; i++) { const q = [0, 1].map(k => { const an = (i + k) / n * Math.PI * 2; return [0, 1, 2].map(c => Math.cos(an) * s[c] + Math.sin(an) * u[c]); }); const id = [add([0, 1, 2].map(c => a[c] + q[0][c] * r0), q[0]), add([0, 1, 2].map(c => a[c] + q[1][c] * r0), q[1]), add([0, 1, 2].map(c => b[c] + q[1][c] * r1), q[1]), add([0, 1, 2].map(c => b[c] + q[0][c] * r1), q[0])];
    V.I.push(id[0], id[1], id[2], id[0], id[2], id[3]); const c0 = add(a, d.map(x => -x)), c1 = add(b, d); V.I.push(c0, id[1], id[0], c1, id[3], id[2]); }
  return V; }
const join2 = (...L) => { const O = { P: [], N: [], C: [], J: [], W: [], I: [] }, put = (to, from) => { for (const x of from) to.push(x); };   // (one by one: a head has too many to spread into a call)
  for (const V of L) { const o = O.P.length / 3; for (const k of 'PNCJW') put(O[k], V[k]); if (V.fine) put(O.fine ??= [], V.fine); put(O.I, V.I.map(i => i + o)); } return O; };

const scene = R.listScenes()[0], men = R.listNodes().find(n => n.getName() === 'Men'), old = R.listNodes().filter(n => n.getMesh()), looks = {};
for (const n of old) { const name = n.getName(); const face = FIGHTERS.includes(name); if (face || SAILORS.includes(name) || ARMED.includes(name)) { let m = read(n.getMesh().listPrimitives()[0]); if (face || SAILORS.includes(name)) m = disarm(m); const got = [];
    for (const [suf, want] of face ? FACES : LODS) { let V; if (face && !suf) { const [I, rest] = behead(m), b = lighten(rest, want), h = whole(m, I, m.N); b.fine = b.C.map(x => x / 255); V = join2(b, h); } else V = lighten(m, want); men.addChild(meshOf(name + suf, V)); got.push(V.I.length / 3 + '/' + V.P.length / 3); looks[name + suf] = { ...meta.looks[name], group: meta.looks[name].group, of: name }; }
    console.log(name.padEnd(14), 'from', m.I.length / 3, 'to', got.join(' '), m.gone ? 'put down ' + m.gone.join('+') : ''); }
  const mesh = n.getMesh(); n.dispose(); mesh.dispose(); }

/* ---------- the moves ---------- */
for (const a of R.listAnimations()) if (!KEEP.includes(a.getName())) a.dispose();
const rig = {}; for (const j of joints) { const p = joints.indexOf(j.getParentNode()) < 0 ? null : j.getParentNode().getName(), m = j.getWorldMatrix(), c3 = [0, 1, 2].flatMap(c => vec3.normalize([], [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]])); rig[j.getName()] = { parent: p, pos: [m[12], m[13], m[14]], rot: quat.normalize([], quat.fromMat3([], c3)) }; }
const pose = poser(rig), clips = Object.fromEntries(KEEP.map(k => [k, meta.clips[k]])), hold = {};
const rootRot = joints[0].getRotation(), hipsPar = joints.find(j => j.getName() === 'Hips').getParentNode();
for (const [name, M] of Object.entries(MOVES)) { const n = Math.round(M.len * FPS) + 1, times = new Float32Array(n), rot = Object.fromEntries(jn.map(k => [k, new Float32Array(n * 4)])), hip = new Float32Array(n * 3); let short = 0; const inv = mat4.invert([], hipsPar.getWorldMatrix());
  for (let i = 0; i < n; i++) { const t = i / FPS, P = M.at(M.loop && i === n - 1 ? 0 : t), o = pose(P); short = Math.max(short, P.short || 0); times[i] = t;
    for (const k of jn) { if (k === 'Root') { rot[k].set(rootRot, i * 4); continue; } const q = o[k]; if (i && quat.dot(q, rot[k].subarray(i * 4 - 4, i * 4)) < 0) quat.scale(q, q, -1); rot[k].set(q, i * 4); }
    hip.set(vec3.transformMat4([], o.hips, inv), i * 3);
    // where his hands are on the bind pose's bones, for what he holds
    if (i === 0) hold[name] = o; }
  const A = doc.createAnimation(name), inp = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer), ch = (node, path, type, arr) => { const s = doc.createAnimationSampler().setInput(inp).setOutput(doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer)).setInterpolation('LINEAR'); A.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s)); };
  for (const j of joints) { ch(j, 'rotation', 'VEC4', rot[j.getName()]); if (j.getName() === 'Hips') ch(j, 'translation', 'VEC3', hip); }
  clips[name] = { n, len: M.len, loop: M.loop, fwd: 0, left: 0, ...(M.rate ? { rate: M.rate } : {}) }; console.log(name.padEnd(8), n, 'frames', short > .004 ? 'CANNOT REACH by ' + short.toFixed(3) : ''); }

/* ---------- what they hold: each a mesh of its own on the same bones, drawn with the man who has it ---------- */
/** A point of his own frame, at the first moment of a move, carried back to the bind pose of a bone. */
const onBone = (move, bone, p) => { const o = hold[move], q = quat.multiply([], quat.invert([], worldRot(o, bone)), rig[bone].rot), d = vec3.sub([], p, o.W[bone]); const w = quat.multiply([], rig[bone].rot, quat.invert([], worldRot(o, bone))); vec3.transformQuat(d, d, w); return vec3.add([], d, rig[bone].pos); };
function worldRot(o, bone) { let q = quat.create(); const up = []; for (let b = bone; b; b = rig[b].parent) up.unshift(b); for (const b of up) quat.multiply(q, q, b === 'Root' ? rig.Root.rot : o[b]); return quat.normalize(q, q); }
{ const h = MOVES.ram.at(0), y = h.handR[1], z = (h.handR[2] + h.handL[2]) / 2, B = 'Hand.R', a = x => onBone('ram', B, [x, y, z]);
  men.addChild(meshOf('prop_rammer', join2(rod(a(-.55), a(1.35), .021, .021, [122, 98, 66], B), rod(a(1.35), a(1.6), .055, .055, [96, 74, 50], B, 6)))); looks.prop_rammer = { h: 1, w: 1, group: 'prop' }; }
{ const h = MOVES.glass.at(0), B = 'Hand.R', p = (u) => onBone('glass', B, [(h.handR[0] + h.handL[0]) / 2, 1.625, .13 + .52 * u]);
  men.addChild(meshOf('prop_glass', join2(rod(p(0), p(.45), .017, .02, [150, 118, 62], B, 6), rod(p(.45), p(1.1), .023, .029, [52, 34, 22], B, 6)))); looks.prop_glass = { h: 1, w: 1, group: 'prop' }; }
men.addChild(meshOf('prop_rope', join2(rod([0, .85, .5], [0, 2, .4], .014, .014, [92, 78, 58], 'Root', 4), rod([0, 2, .4], [0, 9, .1], .014, .012, [92, 78, 58], 'Root', 4)))); looks.prop_rope = { h: 1, w: 1, group: 'prop' };
// the rope three men have hold of: from behind the last of them, through their hands, down to a block on the deck ahead
men.addChild(meshOf('prop_tail', join2(rod([-.02, 1.0, -2.5], [-.02, 1.05, .45], .015, .015, [92, 78, 58], 'Root', 4), rod([-.02, 1.05, .45], [-.02, .12, 2.1], .015, .015, [92, 78, 58], 'Root', 4)))); looks.prop_tail = { h: 1, w: 1, group: 'prop' };

await doc.transform(prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14 }));
const out = join(ROOT, 'public/models/hands.glb'); await io.write(out, doc);
writeFileSync(join(ROOT, 'public/models/hands.json'), JSON.stringify({ fps: FPS, looks, clips }));
console.log('hands.glb', (statSync(out).size / 1e6).toFixed(2), 'MB');
