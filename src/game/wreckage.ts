// @ts-nocheck
// What a battle leaves on the water: broken spars, bits of a ship's side with the frames still in them, tangles of spars, rope and
// sail, casks, hatch gratings, a boat bottom up. They lie low and half awash, dark with wet, ride the waves, drift slowly off to
// leeward, and after some minutes they are waterlogged and go under.
// Every kind is one small mesh drawn as thin instances, all in one material: a handful of draw calls for the whole sea, none while
// there is nothing on it. There is room for so many of each, and the oldest makes way. All the dice are the effects' own.
// The splintered ends of broken masts (falling.ts) are here too, drawn the same way: one call for every stump in the battle.
import { B, V3, scene } from './core';
import { SHOTFX, burst, own, rand, rnd, seaEnv } from './fx';
import { PHONE } from '../render/device';
import { t } from './world';

const between = (a, b) => a + (b - a) * rand(), pick = a => a[Math.floor(rand() * a.length)];
/* ---------- building the meshes ---------- */
/** Colours, linear light: wet oak and pine, tarred cordage, a fresh break, soaked canvas, old paint. */
const WET = [.088, .054, .032], DARK = [.04, .027, .018], ROPE = [.085, .062, .038], TORN = [.42, .3, .175], CLOTH = [.37, .335, .26], IRON = [.02, .02, .021], RED = [.12, .034, .022];
/** The same shapes every time she is loaded: dice of their own. */
let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, q = (a, b) => a + (b - a) * r();
class Shape { P = []; I = []; C = [];
  put(x, y, z, c, k = 1) { this.P.push(x, y, z); this.C.push(c[0] * k, c[1] * k, c[2] * k, 1); return this.P.length / 3 - 1; }
  tri(a, b, c) { this.I.push(a, b, c); }
  quad(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  /** A round spar along the points L (each [x, y, z, radius]), n-sided; ends: how each is finished, 'saw' or 'torn'. */
  pole(L, n, col, ends = ['saw', 'torn']) { let was = null; const up = new V3(0, 1, 0), rings = L.map((p, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = V3.Cross(Math.abs(d.y) > .9 ? new V3(1, 0, 0) : up, d).normalize(), v = V3.Cross(d, s), k = q(.8, 1.15), o = [];
      for (let j = 0; j < n; j++) { const w = j / n * 6.2832, x = Math.cos(w) * p[3], y = Math.sin(w) * p[3]; o.push(this.put(p[0] + s.x * x + v.x * y, p[1] + s.y * x + v.y * y, p[2] + s.z * x + v.z * y, col, k * (.8 + .3 * Math.max(0, Math.sin(w))))); } o.d = d; o.p = p; return o; });
    for (const o of rings) { if (was) for (let j = 0; j < n; j++) this.quad(was[j], was[(j + 1) % n], o[(j + 1) % n], o[j]); was = o; }
    for (const [i, o] of [[0, rings[0]], [1, rings[rings.length - 1]]]) { const s = i ? 1 : -1, R = o.p[3], torn = ends[i] === 'torn', m = this.put(o.p[0] + o.d.x * s * (torn ? -R * .4 : 0), o.p[1] + o.d.y * s * (torn ? -R * .4 : 0), o.p[2] + o.d.z * s * (torn ? -R * .4 : 0), torn ? TORN : WET, .7);
      for (let j = 0; j < n; j++) { const a = o[j], b = o[(j + 1) % n];
        if (torn) { const h = R * (r() < .3 ? q(2, 4.5) : q(.3, 1.6)), e = this.put((this.P[a * 3] + this.P[b * 3]) / 2 + o.d.x * s * h, (this.P[a * 3 + 1] + this.P[b * 3 + 1]) / 2 + o.d.y * s * h, (this.P[a * 3 + 2] + this.P[b * 3 + 2]) / 2 + o.d.z * s * h, TORN); if (i) { this.tri(a, b, e); this.tri(m, e, b); this.tri(m, a, e); } else { this.tri(b, a, e); this.tri(m, b, e); this.tri(m, e, a); } }
        else if (i) this.tri(m, a, b); else this.tri(m, b, a); } } }
  /** A plank or beam: its middle, length along yaw a, breadth and thickness, tilted by b; ends broken to teeth. */
  plank(x, y, z, len, w, h, a, col, b = 0, broken = 2) { const c = Math.cos(a), s = Math.sin(a), at = (u, v, k, C, kk) => this.put(x + s * u + c * v, y + k + u * b, z + c * u - s * v, C, kk), k = q(.75, 1.25), n = 3, top = [[], []], low = [[], []];
    for (const e of [0, 1]) for (let i = 0; i <= n; i++) { const u = (e ? .5 : -.5) * len + (e ? -1 : 1) * (e < broken ? (i % 2 ? q(.12, .45) : 0) * Math.min(1, len * .3) : 0), v = (i / n - .5) * w; top[e].push(at(u, v, h / 2, col, k)); low[e].push(at(u, v, -h / 2, col, k * .6)); }
    for (let i = 0; i < n; i++) { this.quad(top[0][i], top[1][i], top[1][i + 1], top[0][i + 1]); this.quad(low[0][i + 1], low[1][i + 1], low[1][i], low[0][i]);
      for (const e of [0, 1]) { const A = [top[e][i], low[e][i], low[e][i + 1], top[e][i + 1]].map(j => this.put(this.P[j * 3], this.P[j * 3 + 1], this.P[j * 3 + 2], broken > e ? TORN : col)); if (e) this.quad(A[3], A[2], A[1], A[0]); else this.quad(...A); } }
    this.quad(top[0][0], low[0][0], low[1][0], top[1][0]); this.quad(low[0][n], top[0][n], top[1][n], low[1][n]); }
  /** A length of rope lying about: a thin three-sided strand wandering over the water from (x, z). */
  rope(x, z, len, y = .05, a = r() * 6.3) { const n = Math.max(4, Math.round(len / .8)), L = []; let turn = q(-.35, .35); for (let i = 0; i <= n; i++) { L.push([x, y + Math.sin(i * 1.7 + x) * .05, z, .035]); turn += q(-.45, .45); turn *= .85; a += turn; x += Math.sin(a) * len / n; z += Math.cos(a) * len / n; } this.pole(L, 3, ROPE, ['saw', 'saw']); }
  /** A torn piece of sail awash, both sides: w across and l along, folded, its edges in rags, some of it under water. */
  sheet(x, z, w, l, a, y = .06) { const n = 7, c = Math.cos(a), s = Math.sin(a), ph = r() * 6, V = []; for (const side of [0, 1]) { V.length = 0; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const e = i === 0 || i === n || j === 0 || j === n, u = (i / n - .5) * w + (e ? rag(i * 9 + j) * .16 * w : 0), v = (j / n - .5) * l + (e ? rag(i * 5 + j * 3) * .16 * l : 0), f = Math.sin(u * 1.9 + ph) * .5 + Math.sin(v * 1.3 + u * .8 + ph * 2) * .5;
          V.push(this.put(x + c * u + s * v, y + f * .13 - (e ? .07 : 0), z - s * u + c * v, CLOTH, (.72 + .28 * f) * (e ? .8 : 1))); }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if ((i === 0 || j === 0 || i === n - 1 || j === n - 1) && rag(i * 13 + j * 7) > .34) continue; const A = V[i * (n + 1) + j], D = V[(i + 1) * (n + 1) + j], E = V[(i + 1) * (n + 1) + j + 1], F = V[i * (n + 1) + j + 1]; if (side) this.quad(A, D, E, F); else this.quad(A, F, E, D); } } }
  mesh(name) { const m = new B.Mesh(name, scene), d = new B.VertexData(); d.positions = this.P; d.indices = this.I; d.colors = this.C; d.normals = []; B.VertexData.ComputeNormals(this.P, this.I, d.normals); d.applyToMesh(m); return m; }
}
const rag = n => { const v = Math.sin(n * 12.9898) * 43758.5453; return (v - Math.floor(v)) - .5; };
const SHAPES = {
  /** A length of broken spar, 1 m long and 1 m thick before it is stretched. */
  pole(S) { S.pole([[0, 0, -.5, .46], [0, 0, -.1, .5], [0, 0, .44, .45]], 8, WET, ['saw', 'torn']); },
  /** Two or three planks off her side still held by a piece of frame: about 3 m. */
  side(S) { for (let i = 0; i < 4; i++) S.plank(q(-.3, .3), .02 + i * .006, (i - 1.5) * .3, q(1.7, 3.3), .27, .07, Math.PI / 2 + q(-.03, .03), i === 2 ? RED : i ? WET : DARK); S.plank(q(-.5, .1), -.12, 0, 1.5, .24, .2, 0, DARK, .03); S.plank(.75, -.12, .1, 1.1, .22, .18, .06, DARK); },
  /** One plank, 1 m long before it is stretched. */
  plank(S) { S.plank(0, 0, 0, 1, 1, 1, 0, WET); },
  /** A mast's wreck: topmast, yard and booms across one another, the sail under and over them, rope everywhere. */
  raft(S) { S.sheet(.9, -1.2, 4.4, 5.2, .5, .1); S.sheet(-1.7, 1.9, 3.2, 3.4, 2.1); S.pole([[-1.2, .02, -5.6, .15], [-.3, .12, 0, .19], [.7, .02, 4.6, .16]], 7, WET); S.pole([[-4.3, .06, -1.1, .07], [0, .28, .1, .13], [4.4, .1, 1.6, .07]], 6, WET, ['saw', 'saw']); S.pole([[-3, .1, 3.4, .06], [.3, .2, 2.5, .1], [3.4, .08, 1.9, .06]], 6, DARK, ['saw', 'torn']); S.pole([[-2.6, -.02, 2.9, .08], [1.8, .12, -3.4, .1]], 6, DARK, ['torn', 'torn']); S.pole([[1.4, .02, 3.6, .06], [3.4, .1, -.6, .08]], 5, WET, ['torn', 'saw']); S.pole([[-3.4, .03, -2.9, .05], [-.6, .16, -1.6, .07]], 5, WET, ['torn', 'torn']);
    for (let i = 0; i < 7; i++) S.plank(q(-3, 3), q(0, .12), q(-3.4, 3.4), q(.9, 2.4), q(.16, .26), .06, q(0, 6), i % 3 ? WET : i ? RED : DARK, q(-.05, .05)); for (let i = 0; i < 24; i++) S.rope(q(-2.9, 2.9), q(-3.4, 3.4), q(2.2, 7), q(.03, .2)); },
  /** A tangle: many short things and rope. */
  tangle(S) { for (let i = 0; i < 6; i++) { const a = q(0, 3.14), l = q(1.2, 3.1), x = q(-.9, .9), z = q(-.9, .9), R = q(.05, .1), h = q(-.05, .12); S.pole([[x - Math.sin(a) * l, h, z - Math.cos(a) * l, R * .8], [x + Math.sin(a) * l, h + q(-.05, .15), z + Math.cos(a) * l, R]], 5, i % 3 ? WET : DARK, ['torn', i % 2 ? 'saw' : 'torn']); }
    for (let i = 0; i < 9; i++) S.plank(q(-1.8, 1.8), q(-.04, .1), q(-1.8, 1.8), q(.7, 2.2), q(.14, .26), .06, q(0, 6), i % 4 === 1 ? RED : i % 2 ? WET : DARK, q(-.06, .06)); S.sheet(-.7, .6, 2.7, 3.1, 1.9, .09); for (let i = 0; i < 17; i++) S.rope(q(-1.7, 1.7), q(-1.7, 1.7), q(1.6, 4.8), q(.03, .18)); },
  /** A cask, on its side: 1 m long. */
  cask(S) { const n = 12, L = [[-.5, .3], [-.42, .315], [-.3, .35], [-.1, .385], [.1, .385], [.3, .35], [.42, .315], [.5, .3]]; let was = null; L.forEach(([z, R], i) => { const o = []; for (let j = 0; j < n; j++) { const w = j / n * 6.2832; o.push(S.put(Math.cos(w) * R, Math.sin(w) * R, z, i === 1 || i === 6 || i === 2 || i === 5 ? IRON : WET, 1 + (j % 3) * .16)); } if (was) for (let j = 0; j < n; j++) S.quad(was[j], was[(j + 1) % n], o[(j + 1) % n], o[j]); was = o; });
    for (const s of [-1, 1]) { const m = S.put(0, 0, s * .46, WET, 1.3); for (let j = 0; j < n; j++) { const a = j / n * 6.2832, b = (j + 1) / n * 6.2832, A = S.put(Math.cos(a) * .3, Math.sin(a) * .3, s * .46, WET, 1.2), D = S.put(Math.cos(b) * .3, Math.sin(b) * .3, s * .46, WET, 1.2); if (s > 0) S.tri(m, A, D); else S.tri(m, D, A); } } },
  /** A hatch grating, 1.6 m square. */
  hatch(S) { for (const s of [-1, 1]) { S.plank(s * .76, 0, 0, 1.66, .16, .14, 0, DARK, 0, 0); S.plank(0, 0, s * .76, 1.66, .16, .14, Math.PI / 2, DARK, 0, 0); } for (let i = 0; i < 7; i++) { S.plank(-.57 + i * .19, .02, 0, 1.4, .07, .06, 0, WET, 0, 0); S.plank(0, -.01, -.57 + i * .19, 1.4, .07, .06, Math.PI / 2, WET, 0, 0); } },
  /** A ship's boat bottom up, 6 m: her strakes, her keel, a hole in one bilge. */
  boat(S) { const n = 14, m = 9, V = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, w = 1.02 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), u > 0 ? 2.3 : 3.4)), .72) + (u < 0 ? .12 : 0), d = .82 - .16 * u * u; for (let j = 0; j <= m; j++) { const a = (j / m - .5) * Math.PI, k = Math.pow(Math.abs(Math.sin(a)), .8) * Math.sign(a); V.push(S.put(k * w, Math.pow(Math.cos(a), .62) * d - .42, u * 3, j === 0 || j === m ? DARK : j < 3 || j > 6 ? [.1, .078, .05] : WET, .8 + .35 * (j % 2))); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { if ((i === 5 || i === 6) && j === 6) continue; const a = i * (m + 1) + j; S.quad(V[a], V[a + m + 1], V[a + m + 2], V[a + 1]); } S.plank(0, .42, 0, 5.6, .09, .16, 0, DARK, 0, 0); },
};
/** How many of each there is room for. */
const MAX = { pole: 60, side: 44, plank: 110, raft: 20, tangle: 26, cask: 26, hatch: 16, boat: 6 };
/** How deep each floats (m its middle is over the water's surface), how long it is (for how it rides), how it takes the wind. */
const LIES = { pole: [-.05, 5, .02], side: [-.02, 3, .02], plank: [0, 1.6, .025], raft: [-.04, 8, .016], tangle: [-.03, 4.5, .018], cask: [-.12, 1, .045], hatch: [-.02, 1.6, .025], boat: [-.02, 5, .035] };
const LIVES = [170, 330];   // s

const mat = new B.PBRMaterial('wreckMat', scene); mat.albedoColor = new B.Color3(1, 1, 1); mat.metallic = 0; mat.roughness = .58; mat.backFaceCulling = false; mat.twoSidedLighting = true;
/** A mesh drawn as thin instances. (One is always there, hidden, and 'debris' begins the name: so its program is built behind the loading screen, colours and all: debris.ts, rehearse.ts.) */
function crowd(name, build, n, stage = scene, m = mat) { const S = new Shape(); build(S); const mesh = S.mesh(name); mesh.material = m; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.isVisible = false;
  const mats = new Float32Array(n * 16), cols = new Float32Array(n * 4).fill(1); mesh.thinInstanceSetBuffer('matrix', mats, 16, false); mesh.thinInstanceSetBuffer('color', cols, 4, false); mesh.thinInstanceCount = 1; return { mesh, mats, cols, max: n, list: [] }; }
const K = {}; for (const k in SHAPES) K[k] = crowd('debrisWreck_' + k, SHAPES[k], PHONE ? Math.ceil(MAX[k] / 2) : MAX[k]);
const all = Object.values(K);

const M = B.Matrix.Identity(), X = new V3(), Y = new V3(), Z = new V3(), N = new V3(), sc = new V3(), Q = new B.Quaternion(), wind = new V3();
/** One thing on the water at (x, z). o: yaw, scale (V3), rise: it comes up from this far under (m), life, drift (V3), sinks. */
function add(kind, x, z, o = {}) { const c = K[kind]; if (c.list.length >= c.max) c.list.shift(); const k = between(.72, 1.2);
  const [lie, size, sail] = LIES[kind], d = { x, z, y: 0, kind, lie, size: size * (o.scale ? o.scale.z / (kind === 'plank' || kind === 'pole' ? size : 1) : 1), sail: sail * between(.6, 1.5), yaw: o.yaw ?? rand() * 6.28, turn: rnd(.02), scale: o.scale || new V3(1, 1, 1).scaleInPlace(between(.8, 1.15)), life: o.life ?? between(...LIVES), age: 0, rise: o.rise || 0, vy: 0, ph: rand() * 6.3, roll: rnd(.12), vx: o.drift?.x || 0, vz: o.drift?.z || 0, tint: [k * between(.95, 1.1), k, k * between(.9, 1.02)] };
  c.list.push(d); c.fresh = true; return d; }
/** A clump, as the wreck of a mast lies: spars across one another with sail and rope in them, and small stuff about it. They were fast to each other and drift as one. k: how big, 1 a topmast's. */
function clump(x, z, k = 1, o = {}) { own(() => { const sail = .02 * between(.8, 1.2), rise = o.rise || 0, put = (kind, far, scale) => { const a = rand() * 6.283, d = far * Math.sqrt(rand()), e = add(kind, x + Math.cos(a) * d, z + Math.sin(a) * d, { scale, rise: rise * between(.7, 1.2), life: between(200, 330) }); e.sail = sail; e.turn *= .3; return e; }, long = (a, b) => { const l = between(a, b); return new V3(.1 + l * .034, .1 + l * .034, l); };
  put('raft', .5, new V3(1, 1, 1).scaleInPlace(between(.8, 1.05) * Math.min(1.25, .6 + .4 * k))); for (let i = Math.round(between(1, 1.9) * k); i--;) put('tangle', 3.8 * k); for (let i = Math.round(between(1.6, 3) * k); i--;) put('pole', 2.6 * k, long(3.5, 8)); for (let i = Math.round(between(3, 6) * k); i--;) put('plank', 6 * k, new V3(between(.16, .3), between(.05, .08), between(.8, 2.6))); if (rand() < .5 * k) put('side', 5 * k); if (rand() < .4 * k) put('cask', 6 * k); }); }
const LOTS = { few: [['plank', 5], ['pole', 2], ['side', 2], ['tangle', .7], ['hatch', .25], ['cask', .4]], hull: [['plank', 5], ['side', 3], ['tangle', 1.4], ['pole', 2.2], ['cask', 2], ['hatch', 1.1], ['boat', .3]] };
/** n things out of a lot, about (x, z) within r m. */
function strew(lot, n, x, z, r, o = {}) { own(() => { const L = LOTS[lot], sum = L.reduce((a, b) => a + b[1], 0); for (let i = 0; i < n; i++) { let c = rand() * sum, kind = L[0][0]; for (const [k, w] of L) if ((c -= w) <= 0) { kind = k; break; }
    const a = rand() * 6.283, d = r * Math.sqrt(rand()), scale = kind === 'plank' ? new V3(between(.16, .3), between(.05, .08), between(.8, 3.2)) : kind === 'pole' ? (l => new V3(.1 + l * .035, .1 + l * .035, l))(between(1.4, 7)) : undefined;
    add(kind, x + Math.cos(a) * d, z + Math.sin(a) * d, { scale, rise: (o.rise || 0) * between(.4, 1.3), drift: new V3(Math.cos(a) * between(.1, .5), 0, Math.sin(a) * between(.1, .5)).scaleInPlace(o.push ?? 1) }); } }); }
function step(dt) { let any = false; for (const c of all) any ||= c.list.length > 0 || c.mesh.isVisible; if (!any) return; own(() => { seaEnv.wind(1, wind); for (const c of all) move(c, dt); }); }
function move(c, dt) { const L = c.list; if (!L.length && !c.mesh.isVisible) return;
  const eye = scene.activeCamera?.globalPosition; let n = 0;
  for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; d.age += dt; d.life -= dt; if (d.life < -14) { L.splice(i, 1); c.fresh = true; } }
  for (const d of L) {
    // it takes a share of the wind; what flung it out dies away
    const k = Math.exp(-dt * .25); d.vx = wind.x * d.sail + (d.vx - wind.x * d.sail) * k; d.vz = wind.z * d.sail + (d.vz - wind.z * d.sail) * k; d.x += d.vx * dt; d.z += d.vz * dt; d.yaw += d.turn * dt;
    const far = eye ? Math.abs(d.x - eye.x) + Math.abs(d.z - eye.z) : 0; d.n = (d.n || 0) + 1;
    if (far < 260 || d.n < 3 || (d.n + n) % (far < 600 ? 2 : 4) === 0) { // how the water lies under it: a long thing bridges the small waves, a short one goes with them
      const s = Math.sin(d.yaw), e = Math.cos(d.yaw), l = Math.max(.6, d.size * .4), w = l * .5, h0 = seaEnv.sea(d.x, d.z), a = seaEnv.sea(d.x + s * l, d.z + e * l), b = seaEnv.sea(d.x - s * l, d.z - e * l), p = seaEnv.sea(d.x + e * w, d.z - s * w), g = seaEnv.sea(d.x - e * w, d.z + s * w);
      d.h = (h0 * 2 + a + b + p + g) / 6; d.pitch = Math.atan2(b - a, l * 2) + Math.sin(t * .8 + d.ph) * .03; d.lean = Math.atan2(p - g, w * 2) + d.roll + Math.sin(t * 1.1 + d.ph * 2) * .05; }
    // up from below with some way on it, or, waterlogged, down
    if (d.rise > 0) { d.rise -= dt * (1.1 + d.rise * .5); if (d.rise <= 0 && d.size > 2.5 && rand() < .6) { X.set(d.x, d.h, d.z); burst(SHOTFX.gout, X, 7, () => new V3(rnd(1), between(.4, 2), rnd(1)), .8, 0, () => between(.2, .5)); } }
    const under = Math.max(0, d.rise) + (d.life < 25 ? (25 - d.life) * (25 - d.life) * .0012 : 0);
    B.Quaternion.RotationYawPitchRollToRef(d.yaw, d.pitch, d.lean, Q); sc.copyFrom(d.scale); X.set(d.x, d.h + d.lie - under + Math.sin(t * .9 + d.ph) * .03, d.z); B.Matrix.ComposeToRef(sc, Q, X, M); M.copyToArray(c.mats, n * 16);
    c.cols.set(d.tint, n * 4); n++; }
  c.mesh.isVisible = n > 0; c.mesh.thinInstanceCount = Math.max(1, n); if (!n) return; c.mesh.thinInstanceBufferUpdated('matrix'); if (c.fresh) c.mesh.thinInstanceBufferUpdated('color'); c.fresh = false; }
function clear() { for (const c of all) { c.list.length = 0; c.mats.fill(0, 0, 16); c.mesh.thinInstanceCount = 1; c.mesh.isVisible = false; } }
export const WRECK = { add, strew, clump, step, clear, count: () => all.reduce((n, c) => n + c.list.length, 0), meshes: all.map(c => c.mesh) };

/* ---------- the ends of broken masts ---------- */
/** A mast shot through leaves a brush of long splinters: 1 m in radius and standing up from its foot at 0 before it is made as thick as the spar. */
function stump(S) { const n = 15, base = [], TORN = [.6, .43, .25], mid = S.put(0, .1, 0, TORN, .6), OUT = [.075, .046, .026]; for (let i = 0; i < n; i++) { const w = i / n * 6.2832; base.push(S.put(Math.cos(w) * 1.05, -1.1, Math.sin(w) * 1.05, OUT)); }
  for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, m = (a + b) / 2, h = (r() < .3 ? q(2.1, 3.9) : q(.7, 2.1)) * (.75 + .5 * Math.sin(m + 1)), l = q(.9, 1.12), x = Math.cos(m + q(-.1, .1)) * l, z = Math.sin(m + q(-.1, .1)) * l, lo = .15 + .3 * r();
    const A = S.put(Math.cos(a) * 1.03, lo, Math.sin(a) * 1.03, TORN, .5), D = S.put(Math.cos(b) * 1.03, lo, Math.sin(b) * 1.03, TORN, .5), T = S.put(x, h, z, TORN, q(.85, 1.25)), G = S.put(x * .94, h * .97, z * .94, TORN, .9), E = S.put(Math.cos(a) * .6, -.1, Math.sin(a) * .6, TORN, .8), F = S.put(Math.cos(b) * .6, -.1, Math.sin(b) * .6, TORN, .8), j = (i + 1) % n;
    S.quad(base[i], A, D, base[j]); S.tri(A, T, D); S.quad(E, F, D, A); S.tri(E, G, F); S.tri(mid, F, E); } }
const stumpMats = new WeakMap(), STUMPS = new Map();
/** Every splintered end in one scene: put({ node, x, y, z, r, down, turn }) adds one, fixed to a node; take(e) removes it; step() places them. */
export function stumps(stage) { let G = STUMPS.get(stage); if (G) return G;
  const m = stage === scene ? mat.clone('stumpMat') : new B.PBRMaterial('stumpMat', stage); if (stage !== scene) { m.albedoColor = new B.Color3(1, 1, 1); m.metallic = 0; m.backFaceCulling = false; m.twoSidedLighting = true; } m.roughness = .85;
  const S = new Shape(); seed = 11; stump(S); const mesh = new B.Mesh('debrisStump', stage), d = new B.VertexData(); d.positions = S.P; d.indices = S.I; d.colors = S.C; d.normals = []; B.VertexData.ComputeNormals(S.P, S.I, d.normals); d.applyToMesh(mesh);
  const n = 64, mats = new Float32Array(n * 16), L = []; mesh.material = m; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.isVisible = false; mesh.thinInstanceSetBuffer('matrix', mats, 16, false); mesh.thinInstanceSetBuffer('color', new Float32Array(n * 4).fill(1), 4, false); mesh.thinInstanceCount = 1;
  G = { mesh, list: L, put(e) { if (L.length >= n) L.shift(); e.local = B.Matrix.Compose(new V3(e.r, e.r, e.r), B.Quaternion.RotationYawPitchRoll(e.turn || 0, e.down ? Math.PI : 0, 0), new V3(e.x, e.y, e.z)); L.push(e); return e; }, take(e) { const i = L.indexOf(e); if (i >= 0) L.splice(i, 1); },
    step() { let k = 0; for (let i = L.length; i--;) { const e = L[i]; if (e.node.isDisposed()) { L.splice(i, 1); continue; } if (!e.node.isEnabled()) continue; e.local.multiplyToRef(e.node.getWorldMatrix(), M); M.copyToArray(mats, k++ * 16); } mesh.isVisible = k > 0; mesh.thinInstanceCount = Math.max(1, k); if (k) mesh.thinInstanceBufferUpdated('matrix'); } };
  STUMPS.set(stage, G); return G; }
stumps(scene);
