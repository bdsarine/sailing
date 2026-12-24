// @ts-nocheck
// What a shot does where it strikes: a ship's side, her rail, stern, spars or sails, the sea, the ground, a wall or a roof.
//
// No two hits are drawn alike, because what happens depends on what the ball met, how hard and at what slant. In the firing
// trials against oak (the Vasa Museum's of 2012-14; a scale hull in 2009) a fast ball goes clean through a plank between two frames and
// leaves a neat hole and a spray of small splinters, most of them on the far side; the slower the ball, or the thicker the
// timber behind the plank, the more wood it breaks out, in long heavy pieces; a spent ball only bruises the side and drops into the
// sea; and one that comes in along the side ploughs a furrow in it and flies on. So a hit is first sorted (hull(), below), and
// each sort has its own recipe: how much powder is blown out, which way and how fine, what pieces fly and what mark is left.
// The same goes for water (a column, a crown with a jet after it, a leaning plume, a skip), earth, sand, stone, houses and roofs.
//
// Made for any scene (impactsFor): the battle's is at the foot of the file, the raid ashore makes its own (land/gunfire.ts), so
// that a hit looks the same in both. Only looks are decided here. The dice are the effects' own (fx.ts own()), so the battle
// goes as it would if nothing were drawn at all.
import { B, V3, scene } from './core';
import { SHOTFX, seaEnv, burst, against, wallHere, own, rand, rnd } from './fx';
import { DEBRIS, WOOD, pick, sizeRoll } from './debris';

const UP = new V3(0, 1, 0);
const between = (a, b) => a + (b - a) * rand();
const about = k => k * between(.75, 1.3);
const some = (a, b) => Math.round(between(a, b));
/** One of a list of [chance, value], the chances in any measure. */
const odds = list => { let r = rand() * list.reduce((s, q) => s + q[0], 0); for (const [w, v] of list) if ((r -= w) <= 0) return v; return list[0][1]; };
/** Iron, linear light. */
const IRON = [.022, .021, .02];
const PINE = { fresh: [[.62, .44, .24], [.68, .5, .29], [.54, .37, .19]], old: [[.16, .1, .05], [.12, .08, .045]], chunks: .2, thick: 0 };
const CANVAS = [[.62, .57, .46], [.55, .5, .4], [.68, .63, .52]];
const GLASS = [[.5, .62, .6], [.62, .74, .7]];
/** A gun's shot against the six-pounder's, by width. */
const calibre = lb => Math.cbrt((lb || 6) / 6);

/* ================= the mark a shot leaves on a ship's side ================= */
/** One small mesh to a mark: torn pale wood round a black hole, with splinters standing out of it. Its shape by kind:
 *  hole: round, the planking split a little way along the grain      stave: a length of plank or two broken out, ends in teeth
 *  furrow: a long shallow gouge                                     dent: a bruise with cracks, the ball perhaps still in it
 *  pock: grape. r: the hole's radius (m); lean: the way the ball was going along the side (-1 to 1). */
function markMesh(sc, mat, kind, r, lean) {
  const P = [], I = [], C = [];
  const put = (x, y, z, c) => { P.push(x, y, z); C.push(c[0], c[1], c[2], 1); return P.length / 3 - 1; };
  const wood = (k = 1) => { const f = rand(), c = f < .55 ? [.44, .32, .19] : f < .8 ? [.34, .24, .14] : [.2, .14, .085], q = k * between(.8, 1.2); return c.map(v => v * q); };
  const DARK = [.006, .005, .004];
  /** A flat patch out of a ring of points [x, y], z off the planking. */
  const fan = (ring, z, col, mid) => { let x = 0, y = 0; for (const p of ring) { x += p[0] / ring.length; y += p[1] / ring.length; } const c = put(x, y, z, mid || col()), o = P.length / 3; for (const p of ring) put(p[0], p[1], z, col()); for (let i = 0; i < ring.length; i++) I.push(c, o + i, o + (i + 1) % ring.length); };
  /** A splinter standing out of the side from (x, y): a thin three-cornered blade. */
  const quill = (x, y, dx, dy, len, out, w = .022) => { const q = Math.hypot(dx, dy) || 1, ux = dx / q, uy = dy / q, a = put(x - uy * w, y + ux * w, .03, wood()), b = put(x + uy * w, y - ux * w, .03, wood(.7)), c = put(x + ux * len, y + uy * len, .03 + out, wood(1.15)); I.push(a, b, c); };
  if (kind === 'stave') { // broken plank by plank: its top and bottom are the seams, its ends are teeth
    const rows = r > .3 ? 2 + (rand() < .4 ? 1 : 0) : rand() < .5 ? 2 : 1, h = .21, y0 = -rows * h / 2;
    for (let k = 0; k < rows; k++) { const L = -r * between(.55, 1.25), R = r * between(.55, 1.25), lo = y0 + k * h, hi = lo + h, n = 4, ring = [], hole = [];
      for (let i = 0; i <= n; i++) { const y = lo + h * i / n, t = (i & 1 ? .15 : -.02) * between(.5, 1.3); ring.push([R + t, (y - lo - h / 2) * 1.32 + lo + h / 2]); hole.push([R - .05 - (i & 1 ? 0 : .07) * between(.4, 1.6), lo + .012 + (h - .024) * i / n]); }
      for (let i = n; i >= 0; i--) { const y = lo + h * i / n, t = (i & 1 ? .15 : -.02) * between(.5, 1.3); ring.push([L - t, (y - lo - h / 2) * 1.32 + lo + h / 2]); hole.push([L + .05 + (i & 1 ? 0 : .07) * between(.4, 1.6), lo + .012 + (h - .024) * i / n]); }
      fan(ring, .022, wood); fan(hole, .036, () => DARK, DARK);
      for (let i = 0; i < 3; i++) { const s = rand() < .5 ? -1 : 1; quill((s > 0 ? R : L) - s * .04, between(lo + .03, hi - .03), -s, rnd(.25), between(.12, .34), between(-.01, .14), .024); } }
    for (let i = some(1, 3); i--;) quill(rnd(r), rnd(rows * h / 2), rnd(1), rnd(.5), between(.15, .4), between(.06, .22), .026);
  } else if (kind === 'furrow') { // from where it first bit to where it flew off again, deepest in the middle
    const L = r * between(3.2, 5.5), n = 7, s = lean < 0 ? -1 : 1, bend = rnd(.05), top = [], low = [], a = [], b = [];
    for (let i = 0; i <= n; i++) { const u = i / n, x = s * (u - .4) * L, w = r * .8 * Math.pow(Math.sin(Math.PI * Math.pow(u, .7) * .97 + .04), .8), y = bend * u;
      top.push([x, y + w * between(.75, 1.2)]); low.unshift([x, y - w * between(.75, 1.2)]); a.push([x, y + w * .42]); b.unshift([x, y - w * .42]); }
    fan([...top, ...low], .02, () => wood(1.1)); fan([...a.slice(1, -1), ...b.slice(1, -1)], .03, () => wood(.32), wood(.16));
    for (let i = some(4, 7); i--;) { const u = between(.3, 1); quill(s * (u - .4) * L, rnd(r * .6), s, rnd(.2), between(.14, .42), between(.03, .16)); }
  } else if (kind === 'dent') {
    const n = 11, ring = [], q = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, k = between(.85, 1.5); ring.push([Math.cos(a) * r * k * 1.25, Math.sin(a) * r * k * .85]); q.push([Math.cos(a) * r * .62, Math.sin(a) * r * .62]); }
    fan(ring, .02, () => wood(.75), wood(1)); fan(q, .03, () => rand() < .5 ? IRON : [.05, .04, .03], [.09, .085, .08]);
    for (const s of [-1, 1]) for (let i = some(1, 2); i--;) quill(s * r * .8, rnd(r * .5), s, rnd(.12), between(.2, .55), 0, .012);   // cracks along the grain
  } else { // a ball's hole: the oak springs back behind it, so it is hardly wider than the ball
    const n = kind === 'pock' ? 7 : 13, rim = [], q = [], split = some(1, 3), at = Array.from({ length: split }, () => (rand() < .5 ? 0 : Math.PI) + rnd(.35));
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + rnd(.12); let k = between(1.25, 1.75), j = between(.85, 1.08); for (const s of at) { const d = Math.abs(Math.atan2(Math.sin(a - s), Math.cos(a - s))); if (d < .3) { k += between(.9, 2.2); j += between(.1, .7); } }
      rim.push([Math.cos(a) * r * k, Math.sin(a) * r * Math.min(k, 1.6) * .92]); q.push([Math.cos(a) * r * j, Math.sin(a) * r * Math.min(j, 1.1)]); }
    fan(rim, .02, wood); fan(q, .034, () => DARK, DARK);
    if (kind !== 'pock') for (let i = some(3, 6); i--;) { const a = rand() * 6.2832; quill(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * 1.6, Math.sin(a) * .5, between(.08, .24), between(.03, .16)); }
  }
  const m = new B.Mesh('hole', sc), vd = new B.VertexData(), N = new Float32Array(P.length); for (let i = 0; i < N.length; i += 3) N[i + 2] = 1; vd.positions = P; vd.indices = I; vd.colors = C; vd.normals = N; vd.applyToMesh(m);
  m.material = mat; m.isPickable = false; return m;
}
/** The planking where a shot meets a ship { C, root }: at lp in her own frame, coming in over her side or, end, over her bow or stern.
 *  Her side leans in above the waterline (tumblehome), so it is found with a ray. { at, nl }: the point, and outward from it. */
function planking(tgt, lp, end, sc) {
  const C = tgt.C, zz = Math.max(C.Z0 + .5, Math.min(C.Z1 - 1, lp.z)), sx = Math.sign(lp.x) || 1, sz = lp.z > (C.Z0 + C.Z1) / 2 ? 1 : -1, wide = C.halfW(C.sAt(zz));
  const y = Math.max(.12, Math.min(C.topY(C.sAt(zz)) - .16, lp.y)), x = Math.max(-wide * .8, Math.min(wide * .8, lp.x));
  const from = end ? new V3(x, y, (sz > 0 ? C.Z1 : C.Z0) + sz * 3) : new V3(sx * (wide + 1.5), y, zz), way = end ? new V3(0, 0, -sz) : new V3(-sx, 0, 0);
  const res = { at: end ? new V3(x, y, sz > 0 ? C.Z1 : C.Z0) : new V3(sx * wide, y, zz), nl: way.scale(-1), found: false };
  if (globalThis.__HEADLESS) return res;
  const wm = tgt.root.getWorldMatrix(), inv = wm.clone().invert(), great = C.rig === 'ship';
  // (on a great ship only her hull part is tried: the merged carving and upperworks are big meshes, slow to ray-test)
  const hit = sc.pickWithRay(new B.Ray(V3.TransformCoordinates(from, wm), V3.TransformNormal(way, wm).normalize(), end ? 9 : 3), m => (great ? m.metadata?.part === 'hull' && m.isDescendantOf(tgt.root) : m.isDescendantOf(tgt.root)) && !m.name.startsWith('hole') && !m.name.includes('wale'));
  if (hit?.hit) { res.found = true; res.at = V3.TransformCoordinates(hit.pickedPoint, inv); const n = hit.getNormal(true, true); if (n) { const nl = V3.TransformNormal(n, inv).normalize(); if (V3.Dot(nl, way) > 0) nl.scaleInPlace(-1); if (V3.Dot(nl, way) < -.35) res.nl = nl; } }
  return res;
}
/** Marks a ship may carry: each is one more thing to draw. */
const MARKS = 44;

/* ================= the recipes ================= */
/** F: the scene's particles (fx.ts shotFx), D: its flying pieces (debris.ts debrisFor), env: its wind, sea and ground. */
export function impactsFor(scene, F, D, env) {
const { chips, splinter, hitDust, oakDust, spall, gout, drops, mist, foamAt } = F, piece = D.piece;
const markMat = new B.PBRMaterial('holeMat', scene); markMat.albedoColor = new B.Color3(1, 1, 1); markMat.metallic = 0; markMat.roughness = .95; markMat.backFaceCulling = false;

/* ---- what follows a moment after: planks that let go, water falling back ---- */
const later = [];
const after = (s, f) => { const w = wallHere(); if (later.length < 160) later.push({ s, f: w ? () => against(w, f) : f }); };   // (its dust keeps off the same wall)
function step(dt) { D.stepDebris(dt, gout); if (!later.length) return;
  for (const q of later) q.s -= dt; own(() => { for (let i = later.length - 1; i >= 0; i--) if (later[i].s <= 0) later.splice(i, 1)[0].f(); }); }
const clear = () => { later.length = 0; D.clearDebris(); };

/* ---- the building blocks ---- */
/** A spray from p along d (unit): n of them at lo to hi m/s, within open (0 a jet, 1 half a ball) of it; lift: more upward, m/s. */
const spray = (ps, p, n, d, lo, hi, open, lift = 0, a, size, near = 0) => burst(ps, near ? p.add(d.scale(near)) : p, Math.max(0, Math.round(n)), () => { const s = between(lo, hi), o = open * s; return new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)); }, a, 0, size);
/** Dust: fewer, bigger puffs of it. */
const puffs = (ps, p, n, d, lo, hi, open, lift, size, a = .8, near = .4) => spray(ps, p, n * 1.15, d, lo, hi, open, lift, () => a * between(.75, 1.15), () => size * between(.45, 1.25), near);
/** Splinters: n of lo to hi m long, thrown from p along d. */
function splinters(p, n, d, v0, v1, open, lift, lo, hi, stuff = WOOD, ship = null, fresh = .75) { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, len = sizeRoll(lo, hi), w = between(.045, .1);
  piece('splinter', p.add(new V3(rnd(.18), rnd(.15), rnd(.18))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(len * w, len * w * .7, len), pick(rand() < fresh ? stuff.fresh : stuff.old), ship); } }
/** Lengths of plank, sound wood inside and weathered outside. */
function planks(p, n, d, v0, v1, open, lift, lo, hi, ship = null) { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, len = between(lo, hi), c = pick(WOOD.fresh), k = between(.75, 1.1);
  piece('plank', p.add(new V3(rnd(.25), rnd(.25), rnd(.25))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(between(.14, .26), between(.035, .06), len), c.map(v => v * k), ship); } }
const blocks = (p, n, d, v0, v1, open, lift, lo, hi, stuff, ship = null, flat = .7) => { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, len = sizeRoll(lo, hi);
  piece('chunk', p.add(new V3(rnd(.2), rnd(.2), rnd(.2))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(len * between(.5, .95), len * between(.35, .8) * flat, len * between(.8, 1)), pick(rand() < .6 ? stuff.fresh : stuff.old), ship); } };
/** The ball itself going on, or dropping back, from p: it ends in the sea with a splash of its own, or on the ground. */
const ball = (p, v, S) => piece('ball', p, v, new V3(.3 * S, .3 * S, .3 * S), IRON, null, { drag: .04, light: 0, stay: 25,
  onSea: (q, u) => { const h = Math.hypot(u.x, u.z), fast = h > 45 && -u.y < h * .16; water(q, u, fast ? 'skip' : 'plop', 6 * S * S * S);
    if (fast) ball(q.add(new V3(0, .1, 0)), new V3(u.x * .6, Math.max(2, -u.y * .5), u.z * .6), S); } });
const world = (tgt, p) => V3.TransformCoordinates(p, tgt.root.getWorldMatrix()), turn = (tgt, d) => V3.TransformNormal(d, tgt.root.getWorldMatrix()).normalize();

/** Leaves a mark on the ship's side where the planking was found. */
function mark(tgt, at, nl, kind, r, lean) {
  if (tgt.holesM.length >= MARKS || globalThis.__HEADLESS) return;
  const m = markMesh(scene, markMat, kind, r, lean); m.parent = tgt.root; m.position.copyFrom(at);
  // (its x along the planking, its y up it, its z out of it)
  const x = V3.Cross(UP, nl).normalize(), y = V3.Cross(nl, x); m.rotationQuaternion = B.Quaternion.RotationQuaternionFromAxis(x, y, nl); tgt.holesM.push(m); }

/** A shot meets a ship. tgt: { C, root, holesM, vel }; lp: where, in her own frame; v: how it was going (world); kind: 'round',
 *  'grape', 'chain' or 'double'; lb: the gun's shot; pen: cm of oak it can go through (gunnery.ts hitShip). */
function hull(tgt, lp, v, kind, lb, pen) { own(() => {
  const C = tgt.C, S = calibre(lb), speed = v.length(), dir = v.scale(1 / (speed || 1)), HB = C.HULL_BOX;
  const inv = tgt.root.getWorldMatrix().clone().invert(), dl = V3.TransformNormal(dir, inv);
  // over which face of her she was struck: along her length it is her stern or her bow
  const end = Math.min(Math.abs(lp.z - HB[0].z), Math.abs(lp.z - HB[1].z)) < .05 && Math.abs(dl.z) > Math.abs(dl.x) * .6, stern = end && lp.z < 0;
  // (lp is on the box round her: on along the ball's line to the planking, which draws in at her bow)
  if (!end && dl.x * lp.x < 0) { const t = Math.min(4, Math.max(0, (Math.abs(lp.x) - C.halfW(C.sAt(lp.z))) / Math.abs(dl.x))); lp = lp.add(dl.scale(t)); }
  const { at, nl } = planking(tgt, lp, end, scene);
  const p = world(tgt, at), n = turn(tgt, nl), side = V3.Cross(UP, n).normalize(), back = dir.scale(-1), hv = Math.hypot(dir.x, dir.z) || 1;
  const slant = Math.max(0, -V3.Dot(dir, n)), lean = V3.Dot(dir, side), top = C.topY(C.sAt(at.z)), deck = C.deckAt(at.z), open = at.y > deck + .05;   // (open: the far side of the planking is the open deck)
  against({ root: tgt.root, at: at.clone(), nl: nl.clone(), over: top - at.y, wide: 6 }, () => {
  if (kind === 'grape') { // a patter of small shot: a fleck of dust and a few chips for each
    if (rand() < .5) mark(tgt, at, nl, 'pock', between(.035, .055), lean);
    spray(chips, p, some(2, 5), n, 2, 7, .5, 2, 1, .6); puffs(oakDust, p, 1, n, 1, 3, .3, .5, .32, .5); if (rand() < .5) spray(splinter, p, 3, n, 2, 6, .5, 2, 1, .8); return; }
  const thick = (C.tough || 1) > 1.6 ? 1.35 : 1, need = 14 * thick;
  const what = kind === 'chain' ? 'chain' : pen < need * .62 ? 'spent' : slant < .4 && pen * slant < need * 1.3 ? 'glance' : at.y < .5 ? 'wet' : at.y > top - .42 && !end ? 'rail'
    : stern ? 'stern' : pen < need * 1.5 ? odds([[.7, 'crush'], [.3, 'stave']]) : odds([[.56, 'clean'], [.44, 'stave']]);
  const out = n.scale(.85).add(back.scale(.3)).normalize();
  if (what === 'rail') wallHere().over -= .6;   // (its dust goes over it, and in across the deck)
  RECIPES[what]({ tgt, C, S, p, n, at, nl, side, dir, back, out, lean, open, deck, top, slant, speed, pen, need, hv, dl, stern }); }); }); }
const RECIPES = {
  /** Between two frames, fast: a neat hole. A thin jet of powder straight back out, few pieces; what it does is done on the far side. */
  clean(h) { const { tgt, S, p, n, at, nl, out, back, dir, open, lean } = h;
    mark(tgt, at, nl, 'hole', between(.085, .12) * S, lean);
    spray(spall, p, about(14 * S), back.add(n).normalize(), 9, 24, .1, 0, 1, S);
    puffs(oakDust, p, about(3), out, 2.5, 7, .1, .4, .55 * S, .75);
    spray(chips, p, about(9), out, 4, 13, .22, 2, 1, .8); spray(splinter, p, about(9), out, 3, 11, .3, 3); splinters(p, about(3), out, 3, 8, .35, 2.5, .1, .45);
    inside(h, 1);
    if (h.pen > h.need * 2.1 && Math.abs(nl.x) > .7 && rand() < .7) farSide(h); },
  /** A frame, a deck beam or a knee behind the plank: the timber breaks, and the planking with it, in big pieces that fall more than fly. */
  stave(h) { const { tgt, S, p, n, at, nl, side, out, lean, back } = h;
    mark(tgt, at, nl, 'stave', between(.26, .44) * Math.sqrt(S), lean);
    spray(spall, p, about(7), out, 5, 14, .35, 1, 1, 1.2 * S);
    // the whole strake jumps, and shakes the dirt and old paint off itself to either side of the hole
    for (const s of [-1.3, 0, 1.1]) puffs(hitDust, p.add(side.scale(s * between(.5, 1) * S)), about(s ? 2 : 4), out, 1.2, s ? 2.6 : 6, .4, .6, (s ? .7 : 1) * S, .95, .3);
    puffs(oakDust, p, about(3), out, 3, 7, .25, 1, .7 * S, .7);
    spray(chips, p, about(30 * S), out, 3, 12, .5, 4, 1, 1.15); spray(splinter, p, about(14), out, 2, 8, .5, 3.5, 1, 1.3);
    planks(p, some(2, 4) * Math.sqrt(S), out, 2.2, 6.5, .35, 3.2, .5, 1.5); splinters(p, about(12), out, 2.5, 9, .5, 4, .15, 1.1, WOOD, null, .65); blocks(p, some(1, 3), out, 2, 6, .4, 3, .14, .34, WOOD);
    inside(h, .8, true);
    // and what is left hanging lets go
    after(between(.5, 1.5), () => { const q = world(tgt, at), m = turn(tgt, nl); planks(q, some(1, 2), m, .5, 1.6, .3, .2, .5, 1.3); spray(chips, q, 6, m, .4, 1.8, .5, .3); puffs(hitDust, q, 1, m, .3, 1, .3, .1, .5, .45, .2); }); },
  /** Only just through: a slow ball does not cut, it crushes. Long splinters, planks sprung off their nails, little dust. */
  crush(h) { const { tgt, S, p, at, nl, out, lean, side } = h;
    mark(tgt, at, nl, 'stave', between(.2, .34) * Math.sqrt(S), lean);
    puffs(oakDust, p, about(2), out, 1, 3, .4, .4, .6 * S, .6); puffs(hitDust, p, about(2), side.scale(rand() < .5 ? 1 : -1).add(out).normalize(), .8, 2.4, .3, .3, .8 * S, .7);
    spray(chips, p, about(14), out, 1.5, 6, .6, 3.5, 1, 1.3); splinters(p, about(20 * S), out, 1.5, 6.5, .55, 4.5, .2, 1.3, WOOD, null, .85); planks(p, some(1, 3), out, 1.2, 3.5, .4, 2, .6, 1.6);
    inside(h, .5, true); },
  /** Not through: it bruises her side, or sticks in it, and mostly drops back into the sea. */
  spent(h) { const { tgt, S, p, n, at, nl, out, lean, dir, speed } = h;
    mark(tgt, at, nl, 'dent', between(.11, .15) * S, lean);
    puffs(hitDust, p, some(1, 2), out, .6, 1.8, .4, .2, .5 * S, .55); spray(chips, p, about(9), out, 1.5, 5.5, .6, 2.5, 1, .9); splinters(p, some(1, 4), out, 1, 4, .5, 2.5, .12, .5, WOOD, null, .5);
    if (h.pen < h.need * .4 || rand() < .5) { const v = dir.subtract(n.scale(2 * V3.Dot(dir, n))).scale(speed * between(.04, .09)); v.y = Math.max(v.y, 0) + between(1, 3.5); ball(p.add(n.scale(.3)), v, S); } },
  /** Along her side: it ploughs a furrow, throws the shavings on ahead of it, and flies on. */
  glance(h) { const { tgt, S, p, n, at, nl, dir, lean, speed } = h;
    const on = dir.add(n.scale(-V3.Dot(dir, n))).normalize(), way = on.add(n.scale(.3)).normalize();
    mark(tgt, at, nl, 'furrow', between(.085, .12) * S, lean);
    for (let i = 0; i < 4; i++) puffs(i % 2 ? oakDust : hitDust, p.add(on.scale(i * .55 * S)), some(1, 2), way, 3 + i * 1.5, 7 + i * 2, .12, .4, (.45 + i * .1) * S, .7, .1);
    spray(spall, p, about(12), way, 12, 26, .08, 0, 1, S); spray(chips, p, about(20), way, 6, 17, .16, 2.5); splinters(p, about(9), way, 5, 15, .16, 2.5, .15, 1, WOOD, null, .9);
    if (rand() < .5) planks(p, 1, way, 4, 8, .2, 2, .5, 1);
    const v = on.scale(speed * between(.35, .6)).add(n.scale(speed * between(.02, .07))); v.y += rnd(4) + 1; ball(p.add(way.scale(.6)), v, S); },
  /** Between wind and water: the sea is thrown up her side with the wood. */
  wet(h) { const { tgt, S, p, n, at, nl, side, out, lean } = h, H = between(5.5, 8.5) * Math.sqrt(S);
    mark(tgt, at, nl, rand() < .6 ? 'hole' : 'stave', between(.1, .14) * S * 1.6, lean);
    const q = p.add(n.scale(.5)); q.y = env.sea(q.x, q.z);
    burst(gout, q, about(46), () => { const s = rnd(1), f = 1 - Math.abs(s) * .55; return n.scale(between(.4, 2)).add(side.scale(s * 2.8)).add(UP.scale(H * f * Math.pow(rand(), .6))); }, 1, 0, () => between(.28, .75) * S);
    burst(drops, q, about(34), () => n.scale(between(.5, 4)).add(side.scale(rnd(3.5))).add(UP.scale(between(1.5, H * .9)))); burst(mist, q.add(UP), 3, () => n.scale(1.5).add(side.scale(rnd(1.2))).add(UP.scale(between(1, 3))), 1, 0, .45);
    foamAt(q.add(n.scale(.6)), .7 * S, 3 * S, between(4, 6), .7);
    puffs(oakDust, p.add(UP.scale(.3)), 2, out, 1.5, 4, .3, 1.5, .55 * S, .5); spray(chips, p, about(12), out, 3, 9, .5, 4); splinters(p, about(6), out, 2, 7, .5, 4, .15, .8); if (rand() < .4) planks(p, 1, out, 2, 4, .3, 2.5, .5, 1.1); },
  /** Her rail or bulwark: nothing behind it to hold it, so it flies to bits, up and across the deck. */
  rail(h) { const { tgt, S, p, at, nl, n, dir, out, lean } = h, over = dir.add(UP.scale(.55)).normalize();
    mark(tgt, at.add(new V3(0, -.05, 0)), nl, 'stave', between(.24, .4) * Math.sqrt(S), lean);
    puffs(oakDust, p, about(3), over, 2, 6, .3, 1.2, .6 * S, .6); puffs(hitDust, p, some(1, 2), out, 1, 3, .4, 1, .6 * S, .6);
    spray(spall, p, about(8), over, 6, 16, .3, 2, 1, S); spray(chips, p, about(16), over, 3, 12, .45, 5); spray(chips, p, about(8), out, 2, 7, .5, 5); spray(splinter, p, about(12), over, 3, 10, .5, 5, 1, 1.2);
    splinters(p, about(11), over, 4, 13, .35, 4, .15, .95, WOOD, tgt, .8); splinters(p, about(6), out, 2, 6, .5, 5, .15, .8);
    planks(p, some(1, 3), rand() < .6 ? over : out, 3, 7, .35, 4, .5, 1.5, tgt); },
  /** Through her stern: window glass and thin carving, and then down the length of her. */
  stern(h) { const { tgt, S, p, n, at, nl, out, dir, lean, deck, side } = h;
    mark(tgt, at, nl, 'stave', between(.24, .38) * Math.sqrt(S), lean);
    puffs(hitDust, p, about(4), out, 1.5, 5, .35, .7, .9 * S, .8); puffs(oakDust, p, about(2), out, 2, 6, .3, 1, .6 * S, .7); spray(chips, p, about(22), out, 3, 11, .5, 4); splinters(p, about(10), out, 2, 8, .5, 3.5, .15, .9);
    for (let i = some(9, 16); i--;) { const s = between(2, 8), l = between(.05, .16); piece('chunk', p.add(new V3(rnd(.4), rnd(.3), rnd(.4))), out.scale(s).add(new V3(rnd(s * .5), rand() * 4, rnd(s * .5))), new V3(l * .7, .012, l), pick(GLASS), null); }
    // the ball tears on forward under and over the deck, and the dust of it comes up along her
    const len = tgt.C.L * between(.4, .75); for (let i = 1; i <= 5; i++) after(i * .055, () => against(null, () => { const q = world(tgt, new V3(at.x * .5 + rnd(.6), deck + .3, at.z + len * i / 5)); puffs(i % 2 ? oakDust : hitDust, q, some(1, 2), UP, .8, 2.4, .5, .6, .75, .6, 0); splinters(q, some(2, 4), dir.add(UP.scale(.5)).normalize(), 3, 9, .4, 2.5, .12, .7, WOOD, tgt); })); },
  /** Two half balls and the bar between them: one long tearing scar, or two. */
  chain(h) { const { tgt, S, p, at, nl, side, out, lean } = h, gap = side.scale(between(.4, .7));
    mark(tgt, at, nl, 'furrow', .1 * S, lean); mark(tgt, at.add(new V3(0, rnd(.35), 0)), nl, 'stave', between(.18, .3), lean);
    for (const q of [p.add(gap), p.subtract(gap)]) { puffs(hitDust, q, some(1, 2), out, 1.5, 4, .4, .6, .7, .7); spray(chips, q, about(10), out, 2, 9, .5, 3.5); splinters(q, about(6), out, 2, 7, .5, 3.5, .2, 1); }
    planks(p, some(1, 2), out, 2, 4.5, .4, 2.5, .6, 1.3); if (h.pen > h.need) inside(h, .6, true); },
};
/** The far side of the planking: the deadly part. On an open deck splinters cross it on the ball's line and lie there, in a drift of pale
 *  dust; below deck it only breathes dust back out of the hole. */
function inside(h, k, heavy = false) { const { tgt, p, n, at, nl, dir, open, S } = h, q = p.add(dir.scale(.5));
  if (!open) { after(between(.18, .4), () => { const w = world(tgt, at), m = turn(tgt, nl); puffs(rand() < .5 ? oakDust : hitDust, w, some(1, 2), m, .7, 1.9, .3, .3, .65 * S, .4, .3); }); return; }
  splinters(q, about(12 * k), dir, 5, heavy ? 11 : 17, .22, 2.5, .1, heavy ? 1 : .55, WOOD, tgt, .95); if (heavy) planks(q, some(0, 2), dir, 3, 7, .3, 2, .4, 1, tgt);
  spray(splinter, q, about(8 * k), dir, 4, 14, .3, 3); against(null, () => puffs(oakDust, q, about(3 * k), dir, 2, 6, .3, .8, .6 * S, .55)); }
/** Clean through a light ship: out of her other side, where it breaks out more than it broke in, and on into the sea. */
function farSide(h) { const { tgt, C, at, dl, dir, speed, S } = h, sx = -Math.sign(at.x), w = C.halfW(C.sAt(at.z)), t = (sx * w - at.x) / (dl.x || 1e-6); if (!(t > 0)) return;
  const z = at.z + dl.z * t, y = at.y + dl.y * t; if (z < C.Z0 + 1 || z > C.Z1 - 2 || y < .15) return; const top = C.topY(C.sAt(z));
  after(.03, () => { const over = y > top, far = new V3(sx, 0, 0), q0 = over ? { at: new V3(sx * w, y, z), nl: far } : planking(tgt, new V3(sx * w, y, z), false, scene), q = world(tgt, q0.at), n = turn(tgt, q0.nl), on = n.scale(.5).add(dir).normalize();
    if (!over) against({ root: tgt.root, at: q0.at.clone(), nl: q0.nl.clone(), over: top - y, wide: 6 }, () => { mark(tgt, q0.at, q0.nl, 'stave', between(.2, .32), 0);
      spray(spall, q, about(10), on, 8, 20, .15, 0, 1, S); puffs(oakDust, q, about(4), on, 3, 9, .2, .6, .8 * S, .75); spray(chips, q, about(20), on, 4, 14, .35, 3); splinters(q, about(12), on, 4, 13, .3, 3, .15, 1); planks(q, some(0, 2), on, 3, 7, .3, 2, .5, 1.2); });
    ball(q.add(on.scale(.5)), dir.scale(speed * between(.3, .5)), S); }); }

/** A shot goes through her rigging on the line a (her frame, unit d): a spar, or canvas and rope. */
function rig(tgt, a, d, v, kind, lb) { own(() => {
  const C = tgt.C, S = calibre(lb), dir = v.normalizeToNew(), grape = kind === 'grape';
  // where the line passes nearest a mast (they stand on her centreline), and where it crosses the sails
  let best = null; for (const z of [C.MAST_Z, C.FORE_Z, C.MIZ_Z]) { if (z === undefined) continue; const q = d.x * d.x + d.z * d.z || 1, t = ((0 - a.x) * d.x + (z - a.z) * d.z) / q, y = a.y + d.y * t, off = Math.hypot(a.x + d.x * t, a.z + d.z * t - z); if (t > -2 && (!best || off < best.off)) best = { off, at: new V3(0, y, z) }; }
  const tx = Math.abs(d.x) > .15 ? Math.max(0, Math.min(18, -a.x / d.x)) : 4, mid = a.add(d.scale(tx));
  if (best && !grape && best.off < (kind === 'chain' ? 1.6 : .8) && best.at.y < C.RIG_BOX[1].y * .85) { // the mast: a bite out of it
    const p = world(tgt, best.at), out = dir.scale(.8).add(new V3(rnd(.4), .15, rnd(.4))).normalize();
    puffs(oakDust, p, some(3, 4), out, 1.5, 5, .35, .5, .8 * S, .8, .2); spray(splinter, p, some(14, 24), out, 3, 11, .5, 3, 1, 1.5); spray(chips, p, some(6, 12), dir.scale(-1), 2, 7, .6, 3);
    splinters(p, some(12, 18), out, 2, 9, .55, 3, .3, 1.5, PINE, tgt, .85); if (rand() < .5) spar(p, out, between(.5, 1.3), tgt); return; }
  const p = world(tgt, mid);
  // canvas: a breath of dust out of the cloth, and rags that go down the wind
  if (rand() < .8) puffs(oakDust, p, grape ? 1 : some(1, 2), dir, 1, 4, .35, .2, (grape ? .3 : .75) * S, .6, 0);
  for (let i = grape ? (rand() < .4 ? 1 : 0) : kind === 'chain' ? some(5, 10) : some(2, 5); i--;) { const l = grape ? between(.12, .3) : between(.25, 1.1), c = pick(CANVAS); piece('scrap', p.add(new V3(rnd(.3), rnd(.3), rnd(.3))), dir.scale(between(1.5, 7)).add(new V3(rnd(1.5), rnd(1.2), rnd(1.5))), new V3(l * between(.5, 1), l * .5, l), c, tgt, { drag: between(2, 3.6), light: between(.6, .95), stay: between(5, 14), w: new V3(rnd(4), rnd(3), rnd(4)) }); }
  if (grape) return;
  if (rand() < (kind === 'chain' ? .9 : .45)) for (let i = some(1, kind === 'chain' ? 4 : 2); i--;) { const l = between(.5, 1.6); piece('splinter', p.add(new V3(rnd(1), rnd(1), rnd(1))), new V3(rnd(1.5), rnd(1), rnd(1.5)).add(dir.scale(rand() * 3)), new V3(.05, .05, l), [.09, .07, .045], tgt, { drag: 1 }); }   // rope's ends
  if (kind === 'chain' && rand() < .45) spar(p, dir, between(.8, 2.2), tgt); }); }
const spar = (p, d, len, ship) => { const c = pick(PINE.fresh); piece('spar', p.clone(), d.scale(between(1, 4)).add(new V3(rnd(1.5), between(0, 2), rnd(1.5))), new V3(.15 + len * .03, .15 + len * .03, len), c, ship, { drag: .1 }); };

/** A ball meets the sea at p with velocity v. kind: 'plunge' (goes in), 'skip' (ricochets on), 'grape' (a small ball), 'plop' (one that
 *  has already hit something and drops in). lb: the gun's shot. */
function water(p, v, kind, lb = 6) { own(() => {
  const hv = Math.hypot(v.x, v.z) || 1, f = new V3(v.x / hv, 0, v.z / hv), r = new V3(f.z, 0, -f.x), S = calibre(lb), wind = env.wind(.5, new V3()) || V3.Zero(), sized = (a, b) => () => between(a, b) * S;
  /** A standing body of water, thrown up from q at u0 to u1 m/s: thick at its foot, ragged at its head, with drops out of it. */
  const body = (q, n, u0, u1, lean, open, k = 1) => { const m = Math.round(n * 2.4); burst(gout, q, m, i => { const h = u0 + (u1 - u0) * Math.pow((i + rand()) / m, .8); return new V3(f.x * lean * h + rnd(open), h, f.z * lean * h + rnd(open)); }, 1, 0, i => between(.3, .85) * (1.15 - .5 * i / m) * S * k);
    up(drops, q, n * 1.8, u1 * .6, u1 * 1.12, lean, open * 1.9, () => between(.6, 1.3)); };
  const up = (ps, q, n, lo, hi, lean, open, size) => burst(ps, q, Math.round(n), () => { const h = between(lo, hi); return new V3(f.x * lean * h + rnd(open), h, f.z * lean * h + rnd(open)); }, 1, 0, size);
  /** Thrown out and up all round: gouts close in, where they overlap and stand as a sheet, and drops beyond them. */
  const ring = (q, n, lo, hi, u0, u1, size) => { n = Math.round(n * 3.2); burst(gout, q, n, i => { const a = i / n * 6.2832 + rnd(.3), k = rand(); const o = (lo + (hi - lo) * k) * .55; return new V3(Math.cos(a) * o, between(u0, u1) * (.45 + .55 * k), Math.sin(a) * o); }, 1, 0, () => size() * between(.35, .7));
    burst(drops, q, n, () => { const a = rand() * 6.2832, o = between(lo, hi * 1.15); return new V3(Math.cos(a) * o, between(u0, u1 * 1.1), Math.sin(a) * o); }, 1, 0, () => between(.5, 1)); };
  const fog = (n, h, a = 1) => burst(mist, p.add(new V3(0, h, 0)), n, () => new V3(rnd(1.5), between(1, 4), rnd(1.5)).addInPlace(wind), a, 0, () => between(.35, .75) * S);
  if (kind === 'grape') { body(p, some(2, 4), 2, 6, .15, .4, .5); up(drops, p, some(4, 10), 1.5, 5.5, .2, 1.4); if (rand() < .35) foamAt(p, .2, 1, 2, .35); return; }
  if (kind === 'plop') { ring(p, 7, .8, 2, 1.2, 2.6, () => between(.3, .6) * S); body(p, some(4, 7), 1.5, 4.8, .1, .35, .6); up(drops, p, some(8, 14), 1, 4.5, .15, 1.2); foamAt(p, .3 * S, 1.8 * S, between(2.5, 4), .5); return; }
  if (kind === 'skip') { // it is thrown up ahead and to both sides of the ball's path, the lower and longer the faster it goes
    const w = between(.18, .5), low = between(1.8, 4.2), far = Math.min(1.3, hv / 200) * between(.8, 1.15);
    for (const s of [-1, 1]) { const m = s * w, g = between(.6, 1.3);
      burst(gout, p, Math.round(34 * g), () => { const u = between(.5, 6) * far; return new V3(f.x * u + r.x * u * m + rnd(.8), low * between(.5, 1.3), f.z * u + r.z * u * m + rnd(.8)); }, 1, 0, sized(.18, .55));
      burst(drops, p, Math.round(56 * g), () => { const u = between(1.5, 13) * far; return new V3(f.x * u + r.x * u * m + rnd(1.6), low * between(.3, 1.6), f.z * u + r.z * u * m + rnd(1.6)); }, 1, 0, () => between(.4, 1.1)); }
    if (rand() < .5) body(p, 6, 2, low * 1.9, .7, .5, .7);
    burst(mist, p, 2, () => f.scale(4 * far).add(new V3(0, 1.5, 0)).add(wind), 1, 0, .5 * S);
    for (let i = 0; i < 3; i++) foamAt(p.add(f.scale(i * 1.7 * far)), (.6 - i * .12) * S, (2 - i * .4) * S, between(2.4, 3.6), .5 - i * .1); return; }
  // it goes in. The steeper and heavier, the taller the water; at a slant it leans the way the ball was going
  const slant = Math.atan2(-v.y, hv), lean = Math.max(0, Math.min(.65, .55 - slant * 1.3)), H = between(8.5, 13) * Math.pow(S, .75) * Math.min(1.1, .55 + v.length() / 260);
  const how = odds([[lean > .25 ? .15 : .35, 'column'], [.3, 'crown'], [lean > .25 ? .6 : .1, 'plume'], [.25, 'ragged']]);
  if (how === 'column') { body(p, 26, 1.5, H * 1.05, lean * .4, .4); ring(p, 9, 1.2, 2.6, 1.6, 3.8, sized(.5, .85)); up(drops, p, 26, 3, H, lean * .4, 1.3); fog(5, H * .22); foamAt(p, .8 * S, 3.6 * S, between(4, 6), .8); }
  else if (how === 'crown') { // the cavity opens in a wide crown, then closes and shoots a jet up its middle
    ring(p, 22, 2.2, 4, 3, 5.6, sized(.5, .95)); up(drops, p, 34, 2, 6.5, 0, 3.2); fog(3, .8); foamAt(p, 1.2 * S, 5 * S, between(5, 8), .75);
    after(between(.2, .34), () => { body(p, 19, 2, H * .98, lean * .3, .22, .8); fog(2, 2); }); }
  else if (how === 'plume') { const l = Math.max(.25, lean); body(p, 25, 1.5, H * .85, l, .6, 1.05); up(drops, p, 28, 2, H * .85, l * 1.25, 1.8); burst(gout, p, 16, () => new V3(-f.x * between(.6, 3) + rnd(1.5), between(.8, 3), -f.z * between(.6, 3) + rnd(1.5)), 1, 0, sized(.22, .6));
    burst(mist, p.add(f.scale(H * .15)).add(UP), 5, () => f.scale(between(1, 4)).add(new V3(rnd(1), between(1, 4), rnd(1))).add(wind), 1, 0, () => between(.35, .75) * S); foamAt(p, .8 * S, 3.4 * S, between(4, 6), .75); foamAt(p.add(f.scale(2 * S)), .5 * S, 3 * S, between(4, 7), .6); }
  else { const n = some(2, 3); for (let i = 0; i < n; i++) { const q = p.add(f.scale((i - .5) * between(.4, 1.1) * S)).add(r.scale(rnd(.6))), h = H * between(.4, 1); body(q, 12, 1.5, h, lean * .5 + rnd(.12), .4, .85); } ring(p, 7, 1.3, 3, 1.3, 3.6, sized(.45, .8)); fog(4, 1.5); foamAt(p, .9 * S, 4 * S, between(4, 7), .75); }
  // what went up comes down
  after(H / 9.8 * 1.75, () => { ring(p, 7, .8, 2.2, .7, 1.7, sized(.35, .7)); up(drops, p, 12, .6, 2.6, 0, 1.5); foamAt(p, 1.4 * S, (3.4 + rand() * 1.6) * S, between(3, 5), .45); }); }); }

/** A shot into something ashore, at p: along v, its face looking out along n. s: its stuff (land/gunfire.ts STUFF: chips, splinter,
 *  dust: its particles, bits: the colours of its pieces, how: which of the ways below it breaks). k: how big a hit. */
function solid(p, v, n, s, k = 1) { own(() => { const dir = v.normalizeToNew(), back = dir.scale(-1), out = n.add(back.scale(.35)).normalize(); const upright = Math.abs(n.y) < .5;
  against(upright ? { p: p.clone(), n: n.clone(), up: p.y + 3, wide: 5 } : null, () => (WAYS[s.how] || WAYS.earth)(p, dir, n, out, s, k * between(.8, 1.2), Math.hypot(v.x, v.z))); }); }
/* ashore a hit is seen from high up and far off, where a few hand's-breadths of dust are nothing: there is more of it there, thrown
 * further, and what flies is drawn larger than life */
const dustAt = (ps, p, n, d, lo, hi, open, lift, size, a = .85, near) => puffs(ps, p, n * 2.6, d, lo * 1.5, hi * 2, open, lift * 1.5, size * 1.5, Math.min(1, a * 1.25), near);
const clouds = (ps, p, n, d, lo, hi, open, lift, a, size) => spray(ps, p, n * 2, d, lo * 1.2, hi * 1.9, open, lift, a, () => size() * 1.35);
const grit = (ps, p, n, d, lo, hi, open, lift, a, size = 1) => spray(ps, p, n * 1.5, d, lo, hi * 1.25, open, lift, a, () => size * between(1, 3));
const lumps = (p, n, d, v0, v1, open, lift, lo, hi, stuff) => blocks(p, n * 1.4, d, v0 * 1.2, v1 * 1.3, open, lift, lo * 1.8, hi * 2, stuff);
const WAYS = {
  /** Soil: thrown up and back in clods, or ploughed forward, or, where it is soft, swallowed with a thump. */
  earth(p, dir, n, out, s, k) { const how = odds([[.4, 'fount'], [.35, 'plough'], [.25, 'soft']]), f = new V3(dir.x, 0, dir.z).normalize();
    if (how === 'fount') { const u = UP.add(f.scale(rnd(.3))).normalize(); clouds(s.dust, p, 9 * k, u, 4, 10, .2, 1, () => between(.8, 1), () => .75 * between(.7, 1.3)); grit(s.chips, p, 44 * k, u, 4, 12, .32, 2, 1, 1.2); lumps(p, 11 * k, u, 3, 9, .35, 1.5, .1, .42, s.bits); dustAt(s.dust, p, 3, UP, .5, 1.5, 1, .2, 1.1, .6, 0); }
    else if (how === 'plough') { const d = f.add(UP.scale(.42)).normalize(); for (let i = 0; i < 4; i++) dustAt(s.dust, p.add(f.scale(i * .9)), 2, d, 2.5, 7, .2, .4, .6 + i * .12, .75, 0); grit(s.chips, p, 34 * k, d, 5, 14, .25, 2.5, 1, 1.2); lumps(p, 12 * k, d, 4, 11, .3, 2, .1, .36, s.bits); for (const q of [-1, 1]) grit(s.chips, p, 8, new V3(f.z * q, .8, -f.x * q).normalize(), 2, 5, .3, 1); }
    else { dustAt(s.dust, p, 3, UP, 1, 3, .5, .5, .8, .75, 0); grit(s.chips, p, 16 * k, UP, 1.5, 5.5, .5, 1.5, 1, 1.3); lumps(p, 7 * k, UP, 1.5, 5, .55, 1, .14, .5, s.bits); } },
  /** Sand: a wide low skirt of it, that hangs; few pieces. */
  sand(p, dir, n, out, s, k) { const f = new V3(dir.x, 0, dir.z).normalize(), tall = rand() < .45;
    if (tall) { clouds(s.dust, p, 6 * k, UP, 3, 8, .15, 1, () => between(.6, .9), () => between(.4, .9)); grit(s.chips, p, 30 * k, UP, 3, 10, .2, 1.5, 1, .6); }
    burst(s.dust, p, Math.round((tall ? 9 : 16) * k), i => { const a = i / 12 * 6.2832 + rnd(.3), o = between(2, 5); return new V3(Math.cos(a) * o + f.x * 1.5, between(.6, 2.2), Math.sin(a) * o + f.z * 1.5); }, () => between(.6, .95), 0, () => between(.8, 1.6));
    grit(s.chips, p, 24 * k, f.add(UP).normalize(), 3, 9, .5, 2, 1, .55); lumps(p, 3 * k, UP, 2, 6, .5, 1, .08, .22, s.bits); },
  /** Hewn stone: it does not give. Hard thin jets of chips off the face, a scar of dust running down the wall; sometimes the ball comes back. */
  stone(p, dir, n, out, s, k) { const big = rand() < .4, side = V3.Cross(UP, n).normalize();
    spray(s.spall || spall, p, 12 * k, out, 9, 24, .3, 1, 1, 1.1); for (let i = some(2, 4); i--;) { const d = out.add(side.scale(rnd(1.1))).add(UP.scale(rnd(.8))).normalize(); dustAt(s.dust, p, 1, d, 4, 9, .1, .2, .5, .8, .2); grit(s.chips, p, 9, d, 6, 17, .12, 1.5, 1, .8); }
    dustAt(s.dust, p, big ? 6 : 3, out, 1.5, 4.5, .35, .4, big ? 1 : .7, .8, .2); lumps(p, (big ? 13 : 5) * k, out, 2.5, big ? 7 : 11, .4, 2.5, .08, big ? .55 : .26, s.bits);
    after(.18, () => { dustAt(s.dust, p.subtract(UP.scale(1)), 2, n.subtract(UP).normalize(), 1, 2.5, .2, 0, .6, .55, .2); if (big) lumps(p, 4, n, .6, 1.8, .4, .2, .15, .45, s.bits); });
    if (rand() < .35) ball(p.add(n.scale(.5)), n.scale(between(5, 14)).add(new V3(rnd(3), between(1, 5), rnd(3))), 1); },
  /** A house wall of plaster over brick or rubble: a neat hole that breathes dust, or a patch of the wall coming down. */
  house(p, dir, n, out, s, k) { const falls = rand() < .5, side = V3.Cross(UP, n).normalize();
    spray(s.spall || spall, p, 9 * k, out, 6, 17, .18, .5, 1, 1.2);
    if (!falls) { dustAt(s.dust, p, 5 * k, out, 3, 8, .12, .3, .65, .85); grit(s.chips, p, 18 * k, out, 4, 12, .25, 2); lumps(p, 6 * k, out, 3, 8, .3, 1.5, .1, .28, s.bits); after(between(.25, .5), () => dustAt(s.pale || s.dust, p, 3, n, 1, 2.6, .25, .5, .8, .6)); }
    else { for (const q of [-1.2, 0, 1.2]) dustAt(q ? s.pale || s.dust : s.dust, p.add(side.scale(q)), 3, out, 1.5, 5, .35, .3, .95, .8); grit(s.chips, p, 26 * k, out, 2, 8, .5, 2.5, 1, 1.2); lumps(p, 13 * k, out, 1.8, 6, .45, 2, .12, .6, s.bits);
      after(between(.3, .7), () => { lumps(p, some(4, 8), n, .5, 1.8, .6, 0, .14, .42, s.bits); dustAt(s.dust, p.subtract(UP), 2, n, .6, 1.6, .4, 0, .9, .6); }); }
    if (rand() < .4) splinters(p, some(3, 7), out, 2, 7, .4, 2.5, .2, .9, WOOD, null, .4); },   // a shutter, a lintel
  /** Tiles: a burst of them up off the roof, and more that slide and drop after. */
  roof(p, dir, n, out, s, k) { const up = UP.scale(1.1).add(dir.scale(.5)).normalize(), tile = (q, m, d, a, b, o, l) => { for (let i = m; i--;) { const z = between(a, b), w = between(.4, .75); piece('chunk', q.add(new V3(rnd(.6), rnd(.1), rnd(.6))), d.scale(z).add(new V3(rnd(o * z), rand() * l, rnd(o * z))), new V3(w * .6, .035, w), pick(rand() < .6 ? s.bits.fresh : s.bits.old)); } };
    dustAt(s.dust, p, 4 * k, up, 2, 5.5, .35, .5, .75, .8, 0); spray(s.splinter, p, 14 * k, up, 3, 9, .4, 2, 1, 1); tile(p, some(9, 17), up, 3, 9, .4, 2); splinters(p, some(3, 8), up, 3, 8, .4, 2, .3, 1.2, WOOD, null, .5);
    after(between(.3, .8), () => { const d = new V3(rnd(1), 0, rnd(1)).normalize(); tile(p.add(d.scale(1.2)), some(4, 9), d, 1.2, 3, .3, .3); dustAt(s.dust, p.add(d), 1, d, .8, 1.6, .3, .2, .6, .5, 0); }); },
  /** Thatch and poles: straw everywhere, floating, and next to no dust. */
  hut(p, dir, n, out, s, k) { for (let i = some(12, 22); i--;) { const l = between(.25, .95), g = between(.7, 1.2); piece('scrap', p.add(new V3(rnd(.5), rnd(.4), rnd(.5))), out.scale(between(1, 6)).add(dir.scale(rand() * 4)).add(new V3(rnd(2), rand() * 4.5, rnd(2))), new V3(l * .25, l * .3, l), [.42 * g, .31 * g, .15 * g], null, { drag: between(1.6, 3), light: .7 }); }
    dustAt(s.dust, p, 3, out, 1.5, 4, .4, .6, .7, .55); grit(s.chips, p, 20 * k, out, 2, 9, .5, 3); splinters(p, about(8 * k), out, 2, 9, .5, 3, .25, 1.4, PINE, null, .5); if (rand() < .4) spar(p, out, between(.6, 1.6), null); },
};
/** A ball skimming off the ground at p: the low fan of one skipping off a wave, in earth. */
function graze(p, v, s) { own(() => { const hv = Math.hypot(v.x, v.z) || 1, f = new V3(v.x / hv, 0, v.z / hv), lift = between(.25, .6), d = f.add(UP.scale(lift)).normalize(), k = between(.65, 1.25);
  grit(s.chips, p, 28 * k, d, 3, 13, .28, 2.5, 1, 1.1); for (let i = 0; i < 3; i++) dustAt(s.dust, p.add(f.scale(i * between(.6, 1.6))), some(1, 3), d, 2.5, 8, .2, .5, .55 + i * .15, .7, 0); lumps(p, some(1, 6), d, 3, 9, .3, 2, .08, .3, s.bits); }); }

/** Only the mark a shot leaves, for a ship that is not being drawn (gunnery.ts: her men are ashore). */
const scar = (tgt, lp, v, kind, lb, pen) => own(() => { const end = Math.abs(lp.x) < .6, { at, nl } = planking(tgt, lp, end, scene), S = calibre(lb); if (kind === 'grape') { if (rand() < .5) mark(tgt, at, nl, 'pock', .045, 0); return; }
  if (pen < 9) mark(tgt, at, nl, 'dent', .13 * S, 0); else if (rand() < .5) mark(tgt, at, nl, 'hole', .1 * S, 0); else mark(tgt, at, nl, 'stave', .34 * Math.sqrt(S), 0); });
return { hull, scar, rig, water, solid, graze, step, clear, markMat, mark: (kind, sc = scene) => markMesh(sc, markMat, kind, .1, 0) };
}
/** The battle's. */
export const IMPACT = impactsFor(scene, SHOTFX, DEBRIS, seaEnv);
