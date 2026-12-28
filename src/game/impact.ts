// @ts-nocheck
// What a shot does where it strikes: a ship's side, her rail, stern, spars or sails, or the sea.
//
// No two hits are drawn alike, because what happens depends on what the ball met, how hard and at what slant. In the firing
// trials against oak (the Vasa Museum's of 2012-14; a scale hull in 2009) a fast ball goes clean through a plank between two frames and
// leaves a neat hole and a spray of small splinters, most of them on the far side; the slower the ball, or the thicker the
// timber behind the plank, the more wood it breaks out, in long heavy pieces; a spent ball only bruises the side and drops into the
// sea; and one that comes in along the side ploughs a furrow in it and flies on. So a hit is first sorted (hull(), below), and
// each sort has its own recipe: how much powder is blown out, which way and how fine, what pieces fly and what mark is left.
// What is seen of it is the struck ship of the films: one soft burst of dust out of her side, rooted at the hole, full of dark splinters
// (dust(), shred()), with the planks and long splinters that fall out of it (debris.ts), and what else stood in the way (besides()).
// The same goes for water (a column, a crown with a jet after it, a leaning plume, a skip). What a shot does to houses, forts and the ground is land/strikes.ts's.
//
// Made for any scene (impactsFor): the battle's is at the foot of the file, the raid ashore makes its own (land/gunfire.ts), so
// that a hit looks the same in both. Only looks are decided here. The dice are the effects' own (fx.ts own()), so the battle
// goes as it would if nothing were drawn at all.
import { B, V3, scene } from './core';
import { SHOTFX, seaEnv, burst, against, wallHere, own, rand, rnd } from './fx';
import { DEBRIS, WOOD, pick, sizeRoll } from './debris';
import { plankAt } from './battered';

const UP = new V3(0, 1, 0), STILL = V3.Zero();
const between = (a, b) => a + (b - a) * rand();
const about = k => k * between(.75, 1.3);
const some = (a, b) => Math.round(between(a, b));
/** One of a list of [chance, value], the chances in any measure. */
const odds = list => { let r = rand() * list.reduce((s, q) => s + q[0], 0); for (const [w, v] of list) if ((r -= w) <= 0) return v; return list[0][1]; };
/** Iron, linear light. */
const IRON = [.022, .021, .02];
const IRONWORK = { fresh: [[.05, .045, .04], [.075, .055, .04]], old: [IRON] };
/** The carving and gilding about a stern, and her paint. */
const CARVED = { fresh: [[.36, .25, .09], [.3, .2, .08], [.33, .24, .15]], old: [[.17, .045, .03], [.07, .05, .034]] };
/** Tarred hemp, and hemp that is not. */
const ROPE = [[.075, .055, .035], [.2, .155, .1], [.13, .1, .065]];
const PINE = { fresh: [[.45, .35, .22], [.52, .41, .27], [.38, .28, .175]], old: [[.16, .1, .05], [.12, .08, .045]], chunks: .2, thick: 0 };
const CANVAS = [[.55, .51, .42], [.48, .44, .36], [.6, .56, .47]];
const GLASS = [[.5, .62, .6], [.62, .74, .7]];
/** A gun's shot against the six-pounder's, by width. */
const calibre = lb => Math.cbrt((lb || 6) / 6);

/* ================= where a shot meets a ship ================= */
/** The planking where a shot meets a ship { C, root }: at lp in her own frame, coming in over her side or, end, over her bow or stern.
 *  Her side leans in above the waterline (tumblehome), so the plank itself is looked up (battered.ts). { at, nl }: the point, and outward from it. */
function planking(tgt, lp, end) {
  const C = tgt.C, zz = Math.max(C.Z0 + .5, Math.min(C.Z1 - 1, lp.z)), sx = Math.sign(lp.x) || 1, sz = lp.z > (C.Z0 + C.Z1) / 2 ? 1 : -1, wide = C.halfW(C.sAt(zz));
  const y = Math.max(.12, Math.min(C.topY(C.sAt(zz)) - .16, lp.y)), x = Math.max(-wide * .8, Math.min(wide * .8, lp.x));
  if (globalThis.__HEADLESS) return { at: end ? new V3(x, y, sz > 0 ? C.Z1 : C.Z0) : new V3(sx * wide, y, zz), nl: end ? new V3(0, 0, sz) : new V3(sx, 0, 0) };
  return plankAt(C, new V3(end ? x : sx, y, zz), end ? sz : 0);
}

/* ================= the recipes ================= */
/** F: the scene's particles (fx.ts shotFx), D: its flying pieces (debris.ts debrisFor), env: its wind, sea and ground. */
export function impactsFor(scene, F, D, env) {
const { blow, SLOW, shards, sparks, drops, mist, jet, foamAt } = F, piece = D.piece;

/* ---- what follows a moment after: planks that let go, water falling back ---- */
const later = [];
const after = (s, f) => { const w = wallHere(); if (later.length < 160) later.push({ s, f: w ? () => against(w, f) : f }); };   // (its dust keeps off the same wall)
function step(dt) { D.stepDebris(dt, plip); if (!later.length) return;
  for (const q of later) q.s -= dt; own(() => { for (let i = later.length - 1; i >= 0; i--) if (later[i].s <= 0) later.splice(i, 1)[0].f(); }); }
const clear = () => { later.length = 0; D.clearDebris(); F.clearFoam(); };

/* ---- the building blocks ---- */
/** A spray from p along d (unit): n of them at lo to hi m/s, within open (0 a jet, 1 half a ball) of it; lift: more upward, m/s. */
const spray = (ps, p, n, d, lo, hi, open, lift = 0, a, size, near = 0) => burst(ps, near ? p.add(d.scale(near)) : p, Math.max(0, Math.round(n)), () => { const s = between(lo, hi), o = open * s; return new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)); }, a, 0, size);
/** How the ship is going that all this comes out of (against()): what flies from her starts with her own way on it. */
const going = () => wallHere()?.vel || STILL;
/** From far off a burst a metre or two across is a few points on the screen: what flies is drawn a little larger there, as a painter would. */
const larger = p => { const c = scene.activeCamera; return c ? 1 + .7 * Math.min(1, Math.max(0, V3.Distance(c.globalPosition, p) - 30) / 130) : 1; };
/** A burst out of a ship's side, from p along d: a few sprites of soft dust, splinters and all (hitPaint.ts), from its dark root at the hole to its thin head. reach: how far out it
 *  goes (m), widening as it goes, size: how big it swells (m); o.open: how much it scatters, long: how drawn out it is along d, a: how thick it is, tone: 0 sound oak .. .9 old paint and tar, 1 canvas; lift: m/s. */
function dust(p, d, reach, size, { n = 3, open = .14, long = 1.15, a = .85, tone = .2, lift = .3 } = {}) { const u = going(); size *= .8 * larger(p); reach *= .85; for (let i = 0; i < n; i++) { const f = n > 1 ? i / (n - 1) : .5, s = reach * SLOW * (.06 + .94 * f) * between(.88, 1.12), o = open * s;
  burst(blow, p.add(d.scale(.1 + .1 * size)), 1, () => new V3(d.x * s + rnd(o) + u.x, d.y * s + rnd(o) + lift, d.z * s + rnd(o) + u.z), a * (1.1 - .3 * f) * between(.9, 1.1), 0, size * (n > 1 ? .53 + .36 * f : .86) * between(.88, 1.15), [tone >= 1 ? 1 : Math.min(.9, tone + .3 * (1 - f)), long]); } }
/** The small dark splinters that fly out of it, lo to hi m long: most of them short, and most of them slow, so that they are thickest by the hull and the quick ones outrun the dust. */
const shred = (p, n, d, v0, v1, open, lift, lo = .07, hi = .36) => { const k = larger(p) ** 2, u = going(); burst(shards, p.add(d.scale(.15)), Math.round(n), () => { const s = v0 + (v1 - v0) * rand() ** 1.7, o = open * s; return new V3(d.x * s + rnd(o) + u.x, d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o) + u.z); }, 1, 0, () => sizeRoll(lo, hi) * k); };
/** What falls in the sea after it, a moment later: a patter of small splashes, m metres out from p along d. */
const patter = (p, d, m, n) => { for (const t of [0, .12, .22]) after(between(.45, .6) + t, () => { const x = p.x + d.x * m * (.7 + t * 4) + rnd(m * .4), z = p.z + d.z * m * (.7 + t * 4) + rnd(m * .4); burst(drops, new V3(x, env.sea(x, z), z), Math.ceil(n / 3), () => new V3(rnd(.7), between(.8, 2.4), rnd(.7)), 1, 0, () => between(.5, 1)); }); };
/** Rope's ends, whipping. */
const ropes = (p, n, d, v0, v1, lo, hi, ship) => { for (let i = Math.round(n); i-- > 0;) { const l = between(lo, hi); piece('rope', p.add(new V3(rnd(.6), rnd(.6), rnd(.6))), d.scale(between(v0, v1)).add(new V3(rnd(1.8), between(-.5, 2), rnd(1.8))), new V3(l, l, l), pick(ROPE), ship, { drag: 1.1, w: new V3(rnd(9), rnd(9), rnd(3)) }); } };
/** Something round, whole: a cask, a bucket, a hammock, a block. w, l: its width and length (m), flat: how flat it is. */
const round = (p, d, v0, v1, lift, w, l, col, ship, flat = 1) => piece('drum', p.add(new V3(rnd(.3), rnd(.2), rnd(.3))), d.scale(between(v0, v1)).add(new V3(rnd(1.2), rand() * lift, rnd(1.2))), new V3(w, w * flat, l), col, ship, { stay: between(12, 24) });
/** Splinters: n of lo to hi m long, thrown from p along d. */
function splinters(p, n, d, v0, v1, open, lift, lo, hi, stuff = WOOD, ship = null, fresh = .75) { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, len = sizeRoll(lo, hi), w = between(.045, .1);
  piece('splinter', p.add(new V3(rnd(.18), rnd(.15), rnd(.18))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)).addInPlace(going()), new V3(len * w, len * w * .7, len), pick(rand() < fresh ? stuff.fresh : stuff.old), ship); } }
/** Lengths of plank, sound wood inside and weathered outside. */
function planks(p, n, d, v0, v1, open, lift, lo, hi, ship = null) { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, len = between(lo, hi), c = pick(WOOD.fresh), k = between(.75, 1.1);
  piece('plank', p.add(new V3(rnd(.25), rnd(.25), rnd(.25))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)).addInPlace(going()), new V3(between(.14, .26), between(.035, .06), len), c.map(v => v * k), ship); } }
const blocks = (p, n, d, v0, v1, open, lift, lo, hi, stuff, ship = null, flat = .7) => { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, len = sizeRoll(lo, hi);
  piece('chunk', p.add(new V3(rnd(.2), rnd(.2), rnd(.2))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)).addInPlace(going()), new V3(len * between(.5, .95), len * between(.35, .8) * flat, len * between(.8, 1)), pick(rand() < .6 ? stuff.fresh : stuff.old), ship); } };
/** The ball itself going on, or dropping back, from p: it ends in the sea with a splash of its own, or on the ground. */
const ball = (p, v, S) => piece('ball', p, v, new V3(.3 * S, .3 * S, .3 * S), IRON, null, { drag: .04, light: 0, stay: 25,
  onSea: (q, u) => { const h = Math.hypot(u.x, u.z), fast = h > 45 && -u.y < h * .16; water(q, u, fast ? 'skip' : 'plop', 6 * S * S * S);
    if (fast) ball(q.add(new V3(0, .1, 0)), new V3(u.x * .6, Math.max(2, -u.y * .5), u.z * .6), S); } });
const world = (tgt, p) => V3.TransformCoordinates(p, tgt.root.getWorldMatrix()), turn = (tgt, d) => V3.TransformNormal(d, tgt.root.getWorldMatrix()).normalize();

/** Leaves a mark on the ship's side where the planking was found, for good (battered.ts). kind: 'hole' (a ball's, clean), 'stave' (planks broken in), 'furrow', 'dent' or
 *  'pock' (grape); r: the hole's radius (m); lean: how far the ball was going along the side (-1 to 1). */
const mark = (tgt, at, nl, kind, r, lean) => tgt.wounds?.strike(at, nl, kind, r, lean);

/** A shot meets a ship. tgt: { C, root, wounds, vel }; lp: where, in her own frame; v: how it was going (world); kind: 'round',
 *  'grape', 'chain' or 'double'; lb: the gun's shot; pen: cm of oak it can go through (gunnery.ts hitShip). */
function hull(tgt, lp, v, kind, lb, pen) { own(() => {
  const C = tgt.C, S = calibre(lb), speed = v.length(), dir = v.scale(1 / (speed || 1)), HB = C.HULL_BOX;
  const inv = tgt.root.getWorldMatrix().clone().invert(), dl = V3.TransformNormal(dir, inv);
  // over which face of her she was struck: along her length it is her stern or her bow
  const end = Math.min(Math.abs(lp.z - HB[0].z), Math.abs(lp.z - HB[1].z)) < .05 && Math.abs(dl.z) > Math.abs(dl.x) * .6, stern = end && lp.z < 0;
  // (lp is on the box round her: on along the ball's line to the planking, which draws in at her bow)
  if (!end && dl.x * lp.x < 0) { const t = Math.min(4, Math.max(0, (Math.abs(lp.x) - C.halfW(C.sAt(lp.z))) / Math.abs(dl.x))); lp = lp.add(dl.scale(t)); }
  const { at, nl } = planking(tgt, lp, end);
  const p = world(tgt, at), n = turn(tgt, nl), side = V3.Cross(UP, n).normalize(), back = dir.scale(-1), hv = Math.hypot(dir.x, dir.z) || 1;
  const slant = Math.max(0, -V3.Dot(dir, n)), lean = V3.Dot(dir, side), top = C.topY(C.sAt(at.z)), deck = C.deckAt(at.z), open = at.y > deck + .05;   // (open: the far side of the planking is the open deck)
  against({ root: tgt.root, at: at.clone(), nl: nl.clone(), over: top - at.y, wide: 6, vel: tgt.vel }, () => {
  if (kind === 'grape') { // a patter of small shot: a fleck of dust and a few chips for each
    if (rand() < .5) mark(tgt, at, nl, 'pock', between(.035, .055), lean);
    dust(p, n, between(.3, .6), between(.45, .7), { n: 1, a: .65, tone: .35 }); shred(p, some(2, 5), n, 3, 9, .45, 2, .05, .16); return; }
  const thick = (C.tough || 1) > 1.6 ? 1.35 : 1, need = 14 * thick;
  const what = kind === 'chain' ? 'chain' : pen < need * .62 ? 'spent' : slant < .4 && pen * slant < need * 1.3 ? 'glance' : at.y < .5 ? 'wet' : at.y > top - .42 && !end ? 'rail'
    : stern ? 'stern' : pen < need * 1.5 ? odds([[.7, 'crush'], [.3, 'stave']]) : odds([[.56, 'clean'], [.44, 'stave']]);
  const out = n.scale(.85).add(back.scale(.3)).normalize();
  if (what === 'rail') wallHere().over -= .6;   // (its dust goes over it, and in across the deck)
  const h = { tgt, C, S, p, n, at, nl, side, dir, back, out, lean, open, deck, top, slant, speed, pen, need, hv, dl, stern, brisk: Math.min(1.25, Math.max(.45, speed / 300)) }; RECIPES[what](h); if (what !== 'spent') besides(h, what); }); }); }
const RECIPES = {
  /** Between two frames, fast: a neat hole. A thin quick jet out of it, between square to her side and back the way the ball came; what it does is done on the far side. */
  clean(h) { const { tgt, S, p, n, at, nl, out, back, brisk, lean } = h, way = back.add(n.scale(between(.4, 1.3))).normalize(), k = Math.sqrt(S);
    mark(tgt, at, nl, 'hole', between(.085, .12) * S, lean);
    dust(p, way, between(1.3, 2.1) * brisk * k, between(1.4, 1.85) * S, { n: 3, open: .04, long: between(1.5, 2), a: .9, tone: between(.05, .25), lift: 0 });
    shred(p, about(15 * S), way, 8 * brisk, 21 * brisk, .11, 1.2, .06, .32); shred(p, about(7), out, 2, 7, .55, 2.5, .06, .24); patter(p, way, 2, some(4, 8));
    if (rand() < .45) splinters(p, some(1, 2), out, 3, 8, .35, 2.5, .3, .65); if (rand() < .4) seams(h, 1.3, some(1, 2));
    inside(h, 1);
    if (h.pen > h.need * 2.1 && Math.abs(nl.x) > .7 && rand() < .7) farSide(h); },
  /** A frame, a deck beam or a knee behind the plank: the timber breaks, and the planking with it, in big pieces that fall more than fly. */
  stave(h) { const { tgt, S, p, at, nl, side, out, brisk, lean } = h, k = Math.sqrt(S), low = rand() < .5;
    mark(tgt, at, nl, 'stave', between(.26, .44) * k, lean);
    dust(p, out, between(1, 1.5) * k, between(2.4, 3) * k, { n: 3, open: .26, long: 1.2, a: 1, tone: between(.2, .45), lift: low ? -.4 : .7 });
    if (rand() < .6) dust(p.add(side.scale(between(.4, .8) * (rand() < .5 ? -1 : 1) * k)), out, between(.4, .7) * k, between(1.2, 1.7) * k, { n: 1, a: .75, tone: .6 });
    shred(p, about(26 * k), out, 3 * brisk, 14 * brisk, .5, 3.5, .07, .5); shred(p, about(8), out, 1, 4, .8, 3, .06, .3); patter(p, out, 1.5, some(7, 12));
    planks(p, some(2, 4) * k, out, 2.2, 6.5, .35, 3.2, .5, 1.5); splinters(p, about(5), out, 2.5, 8, .5, 3.6, .35, 1.2, WOOD, null, .55); blocks(p, some(0, 2), out, 2, 6, .4, 3, .14, .34, WOOD);
    seams(h, 2.4, some(2, 4)); inside(h, .8, true); if (rand() < .7) letGo(h, some(1, 2)); },
  /** Only just through: a slow ball does not cut, it crushes. Long splinters, planks sprung off their nails, little dust. */
  crush(h) { const { tgt, S, p, at, nl, out, lean } = h, k = Math.sqrt(S);
    mark(tgt, at, nl, 'stave', between(.2, .34) * k, lean);
    dust(p, out, between(.6, 1) * k, between(1.8, 2.3) * k, { n: 3, open: .3, a: .85, tone: between(.4, .7), lift: -.1 });
    shred(p, about(15 * k), out, 1.5, 7, .6, 3.2, .08, .5); splinters(p, about(9 * S), out, 1.5, 6, .55, 4, .4, 1.5, WOOD, null, .75); planks(p, some(1, 3), out, 1.2, 3.5, .4, 2, .6, 1.6); patter(p, out, 1.1, some(6, 10));
    if (rand() < .6) seams(h, 1.8, some(1, 3)); inside(h, .5, true); if (rand() < .5) letGo(h, 1); },
  /** Not through: a thud. It shakes the dust off her side, bruises it or sticks in it, and mostly drops back into the sea. */
  spent(h) { const { tgt, S, p, n, at, nl, out, lean, dir, speed } = h;
    mark(tgt, at, nl, 'dent', between(.11, .15) * S, lean);
    dust(p, out, between(.3, .5), between(1.2, 1.6) * S, { n: 1, a: .85, tone: .5, lift: -.3 }); seams(h, between(1.6, 2.8), some(3, 5)); shred(p, about(6), out, 1.5, 5, .6, 2.2, .05, .22); if (rand() < .4) splinters(p, 1, out, 1, 3.5, .5, 2, .25, .6, WOOD, null, .5);
    if (h.pen < h.need * .4 || rand() < .5) { const v = dir.subtract(n.scale(2 * V3.Dot(dir, n))).scale(speed * between(.04, .09)); v.y = Math.max(v.y, 0) + between(1, 3.5); ball(p.add(n.scale(.3)), v, S); } },
  /** Along her side: it ploughs a furrow, throws the shavings on ahead of it, long and low, and flies on. */
  glance(h) { const { tgt, S, p, n, at, nl, dir, lean, speed, brisk } = h, on = dir.add(n.scale(-V3.Dot(dir, n))).normalize(), way = on.add(n.scale(between(.16, .34))).normalize(), k = Math.sqrt(S);
    mark(tgt, at, nl, 'furrow', between(.085, .12) * S, lean);
    dust(p, way, between(3.6, 5) * brisk, between(1.6, 2) * k, { n: 4, open: .02, long: 2.2, a: 1, tone: .1, lift: .3 }); // (five or six metres of it, low along her planking)
    shred(p, about(38 * k), way, 5 * brisk, 34 * brisk, .06, 2, .09, .5); splinters(p, some(5, 9), way, 7, 19, .09, 2.6, .45, 1.5, WOOD, null, .9); if (rand() < .4) planks(p, 1, way, 4, 8, .2, 2, .5, 1); patter(p, way, 4, some(5, 9));
    const v = on.scale(speed * between(.35, .6)).add(n.scale(speed * between(.02, .07))); v.y += rnd(4) + 1; ball(p.add(way.scale(.6)), v, S); },
  /** Between wind and water: the sea is thrown up her side with the wood, and runs off it again. */
  wet(h) { const { tgt, S, p, n, at, nl, side, out, lean } = h, high = between(1.7, 3.6) * S, q = p.add(n.scale(.35)), off = n.scale(.14);
    mark(tgt, at, nl, rand() < .6 ? 'hole' : 'stave', between(.1, .14) * S * 1.6, lean);
    jet(q, high, .6 * S, .11, off.add(side.scale(rnd(.18)))); jet(q.add(side.scale(rnd(.5))), high * between(.45, .7), .85 * S, .22, off.add(side.scale(rnd(.28)))); if (rand() < .6) jet(q, high * .28, 1.1 * S, .6, n.scale(.4));
    burst(drops, q, some(9, 15), () => n.scale(between(.5, 3.4)).add(side.scale(rnd(2.6))).add(UP.scale(between(1.5, 2.4 * Math.sqrt(high) + 1)))); foamAt(q.add(n.scale(.5)), .6 * S, 2.6 * S, between(4, 6), .6);
    dust(p.add(UP.scale(.35)), out.add(UP.scale(.35)).normalize(), between(.6, 1.1), 1.4 * S, { n: 2, a: .8, tone: .55, lift: .8 }); shred(p.add(UP.scale(.2)), about(14 * S), out, 3, 11, .5, 4.5, .07, .45); splinters(p, some(1, 4), out, 2, 7, .5, 4, .3, .9); if (rand() < .4) planks(p, 1, out, 2, 4, .3, 2.5, .5, 1.1); },
  /** Her rail or bulwark: nothing behind it to hold it, so it flies to bits, in a fan, up and across the deck. */
  rail(h) { const { tgt, S, p, at, nl, dir, out, lean, brisk } = h, over = dir.add(UP.scale(between(.7, 1.15))).normalize(), k = Math.sqrt(S);
    mark(tgt, at.add(new V3(0, -.05, 0)), nl, 'stave', between(.24, .4) * k, lean);
    for (const s of [-.75, 0, .75]) { const d = over.add(h.side.scale(s + rnd(.2))).normalize(); dust(p, d, between(1.5, 2.4) * brisk, between(1.4, 1.9) * k, { n: 2, open: .08, long: 1.7, a: .85, tone: .12, lift: .6 }); shred(p, about(14 * k), d, 5 * brisk, 20 * brisk, .22, 3, .09, .5); } if (rand() < .6) dust(p, out, .6, 1.3 * k, { n: 1, a: .7, tone: .5 });
    shred(p, about(8), out, 2, 7, .5, 4.5); patter(p, out, 1.6, some(3, 7));
    splinters(p, about(8), over, 4, 12, .6, 5.5, .35, 1.2, WOOD, tgt, .8); splinters(p, some(1, 3), out, 2, 6, .5, 5, .3, .9); planks(p, some(1, 3), rand() < .6 ? over : out, 3, 7, .35, 4, .5, 1.5, tgt); },
  /** Through her stern: window glass and thin carving and gilt, and then down the length of her. */
  stern(h) { const { tgt, S, p, n, at, nl, out, dir, lean, deck } = h, k = Math.sqrt(S);
    mark(tgt, at, nl, 'stave', between(.24, .38) * k, lean);
    dust(p, out, between(1.1, 1.7) * k, between(2.3, 2.9) * k, { n: 3, long: 1.25, open: .28, a: .95, tone: .3 }); shred(p, about(20 * k), out, 3, 12, .5, 4, .06, .4); blocks(p, some(4, 8), out, 2, 7, .5, 4, .12, .42, CARVED, null, .3); splinters(p, some(2, 5), out, 2, 7, .5, 3.5, .3, .9, CARVED, null, .6); patter(p, n, 1.6, some(8, 13));
    for (let i = some(9, 16); i--;) { const s = between(2, 9), l = between(.05, .17); piece('chunk', p.add(new V3(rnd(.4), rnd(.3), rnd(.4))), out.scale(s).add(new V3(rnd(s * .5), rand() * 4, rnd(s * .5))), new V3(l * .7, .012, l), pick(GLASS), null); }
    // the ball tears on forward under and over the deck, and the dust of it comes up along her
    const len = tgt.C.L * between(.4, .75); for (let i = 1; i <= 4; i++) after(i * .06, () => against({ open: true, vel: tgt.vel }, () => { const q = world(tgt, new V3(at.x * .5 + rnd(.6), deck + .3, at.z + len * i / 4)), up = dir.add(UP.scale(.6)).normalize(); dust(q, up, between(.6, 1.1), between(1.1, 1.6), { n: 1, a: .55, tone: .3 }); shred(q, some(4, 7), up, 3, 10, .4, 2.5); splinters(q, some(0, 2), up, 3, 9, .4, 2.5, .3, .8, WOOD, tgt); })); },
  /** Two half balls and the bar between them: one long tearing scar, or two. */
  chain(h) { const { tgt, S, p, at, nl, side, out, lean, brisk } = h, gap = side.scale(between(.4, .7));
    mark(tgt, at, nl, 'furrow', .1 * S, lean); mark(tgt, at.add(new V3(0, rnd(.35), 0)), nl, 'stave', between(.18, .3), lean);
    for (const q of [p.add(gap), p.subtract(gap)]) { dust(q, out, between(.6, 1.1), between(1.3, 1.7), { n: 2, open: .3, a: .8, tone: .4 }); shred(q, about(12), out, 2, 10 * brisk, .5, 3.5); splinters(q, some(1, 4), out, 2, 7, .5, 3.5, .35, 1.1); }
    planks(p, some(1, 2), out, 2, 4.5, .4, 2.5, .6, 1.3); patter(p, out, 1.5, some(6, 10)); if (h.pen > h.need) inside(h, .6, true); },
};
/** The blow runs along her planking: old paint, tar and dust jump out of the seams of a strake for len m to either side, the further off the later, and sift down her side. */
function seams({ tgt, at, nl, S }, len, n) { const along = V3.Cross(UP, nl).normalize(); for (let i = 0; i < n; i++) { const s = between(.35, 1) * len * (i & 1 ? 1 : -1);
  after(Math.abs(s) * .035, () => dust(world(tgt, at.add(along.scale(s)).add(new V3(0, rnd(.18), 0))), turn(tgt, nl), between(.2, .45), between(.9, 1.4) * S, { n: 1, a: between(.6, .9), tone: .5, lift: -.35 })); } }
/** What was left hanging lets go. */
function letGo({ tgt, at, nl }, n) { after(between(.6, 1.7), () => { const q = world(tgt, at), m = turn(tgt, nl); planks(q, n, m, .3, 1.2, .3, .1, .5, 1.4); shred(q, 6, m, .4, 2, .6, .3); dust(q, m, .25, .9, { n: 1, a: .5, tone: .6, lift: -.4 }); patter(q, m, .6, 5); }); }
/** What else was in the ball's way: the game says where her guns are, and the effects' dice what stood about them. */
function besides({ tgt, C, S, p, at, n, out, dir, open }, what) { const sx = Math.sign(at.x), great = C.rig === 'ship';
  const g = !what.startsWith('stern') && tgt.guns?.find(g => g.side === sx && Math.abs(g.z - at.z) < .75 && Math.abs((g.y ?? g.muzzle.y) - at.y) < .7), near = g && Math.hypot(g.z - at.z, (g.y ?? g.muzzle.y) - at.y);
  if (g && near < .4) { // the gun itself: iron rings on iron
    const q = world(tgt, g.muzzle); burst(sparks, q, some(14, 24), () => { const s = between(3, 13); return n.scale(s * .5).add(new V3(rnd(s * .7), rnd(s * .6) + 1, rnd(s * .7))); }); blocks(q, some(2, 5), out, 3, 10, .5, 3, .06, .22, IRONWORK); blocks(q, some(0, 2), n, 1, 4, .5, 2.5, .2, .4, { fresh: WOOD.old, old: WOOD.old }); }
  else if (g && (g.tier === 'lower' || g.tier === 'upper') && rand() < .55) // the lid of the port beside it, red inside
    piece('chunk', world(tgt, new V3(at.x + sx * .2, (g.y ?? at.y) + .5, g.z)), out.scale(between(2, 5)).add(new V3(rnd(1.5), between(1, 4), rnd(1.5))), new V3(between(.6, .85), .07, between(.7, .95)), pick(CARVED.old), null);
  if (what === 'rail' && C.J?.nettings && rand() < .5) for (let i = some(2, 4); i--;) round(p, dir.add(UP.scale(.5)).normalize(), 1.5, 5, 4, between(.2, .28), between(.7, 1), pick(CANVAS).map(c => c * .72), tgt);   // hammocks out of the nettings
  else if ((what === 'rail' || open && what !== 'wet') && rand() < (great ? .1 : .16)) { const cask = rand() < .4; round(p.add(dir), dir, 2, 5, 3, cask ? .5 : .3, cask ? .7 : .32, pick(WOOD.old).map(c => c * 1.8), tgt); }
  if (what === 'rail' && rand() < .4) ropes(p, some(1, 2), dir.add(UP).normalize(), 1, 4, .5, 1.3, tgt); }
/** The far side of the planking: the deadly part. On an open deck splinters cross it on the ball's line and lie there, in a drift of pale
 *  dust; below deck it only breathes dust back out of the hole. */
function inside(h, k, heavy = false) { const { tgt, p, at, nl, dir, open, S, brisk } = h, q = p.add(dir.scale(.5));
  if (!open) { after(between(.18, .5), () => dust(world(tgt, at), turn(tgt, nl), between(.35, .7), between(.9, 1.3) * S, { n: 1, a: .45, tone: .45, lift: .1 })); return; }
  against({ open: true, vel: tgt.vel }, () => dust(q, dir, between(1.2, 2) * brisk, between(1.2, 1.6) * S, { n: 2, open: .2, long: 1.5, a: .55, tone: .05 })); shred(q, about(15 * k), dir, 5 * brisk, 18 * brisk, .24, 2.5, .07, .4);
  splinters(q, about(6 * k), dir, 5, heavy ? 11 : 16, .22, 2.5, .25, heavy ? 1 : .6, WOOD, tgt, .95); if (heavy) planks(q, some(0, 2), dir, 3, 7, .3, 2, .4, 1, tgt); }
/** Clean through a light ship: out of her other side, where it breaks out more than it broke in, and on into the sea. */
function farSide(h) { const { tgt, C, at, dl, dir, speed, S, brisk } = h, sx = -Math.sign(at.x), w = C.halfW(C.sAt(at.z)), t = (sx * w - at.x) / (dl.x || 1e-6); if (!(t > 0)) return;
  const z = at.z + dl.z * t, y = at.y + dl.y * t; if (z < C.Z0 + 1 || z > C.Z1 - 2 || y < .15) return; const top = C.topY(C.sAt(z));
  after(.03, () => { const over = y > top, far = new V3(sx, 0, 0), q0 = over ? { at: new V3(sx * w, y, z), nl: far } : planking(tgt, new V3(sx * w, y, z), false), q = world(tgt, q0.at), n = turn(tgt, q0.nl), on = n.scale(.5).add(dir).normalize();
    if (!over) against({ root: tgt.root, at: q0.at.clone(), nl: q0.nl.clone(), over: top - y, wide: 6, vel: tgt.vel }, () => { mark(tgt, q0.at, q0.nl, 'stave', between(.2, .32), 0);
      dust(q, on, between(1.4, 2.2) * brisk, between(1.7, 2.2) * S, { n: 3, open: .16, long: 1.5, a: .9, tone: .15 }); shred(q, about(24), on, 4, 18 * brisk, .32, 3, .07, .5); splinters(q, about(5), on, 4, 13, .3, 3, .35, 1.1); planks(q, some(0, 2), on, 3, 7, .3, 2, .5, 1.2); patter(q, on, 2.5, some(6, 10)); });
    ball(q.add(on.scale(.5)), dir.scale(speed * between(.3, .5)), S); }); }

/** A shot goes through her rigging on the line a (her frame, unit d): a spar, or canvas and rope. */
function rig(tgt, a, d, v, kind, lb) { own(() => {
  const C = tgt.C, S = calibre(lb), dir = v.normalizeToNew(), grape = kind === 'grape';
  // where the line passes nearest a mast (they stand on her centreline), and where it crosses the sails
  let best = null; for (const z of [C.MAST_Z, C.FORE_Z, C.MIZ_Z]) { if (z === undefined) continue; const q = d.x * d.x + d.z * d.z || 1, t = ((0 - a.x) * d.x + (z - a.z) * d.z) / q, y = a.y + d.y * t, off = Math.hypot(a.x + d.x * t, a.z + d.z * t - z); if (t > -2 && (!best || off < best.off)) best = { off, at: new V3(0, y, z) }; }
  const tx = Math.abs(d.x) > .15 ? Math.max(0, Math.min(18, -a.x / d.x)) : 4, sail = tgt.sm?.meets?.(a, d, tgt.root), mid = a.add(d.scale(sail ? sail.far : tx));
  const back = dir.scale(-1), long = larger(world(tgt, mid)), k = Math.sqrt(S);
  if (best && !grape && best.off < (kind === 'chain' ? 1.6 : .8) && best.at.y < C.RIG_BOX[1].y * .85) { // the mast: a bite out of it, long pale splinters to both sides, and the ropes that led down it whipping
    const p = world(tgt, best.at), out = dir.scale(.8).add(new V3(rnd(.4), .15, rnd(.4))).normalize();
    dust(p, out, between(1.4, 2.2), between(2.4, 3) * k, { n: 3, open: .22, long: 1.4, a: 1, tone: 0 }); dust(p.add(back.scale(.3)), back, between(.6, 1.1), between(1.8, 2.4) * k, { n: 2, open: .3, a: 1, tone: .08 });
    shred(p, some(18, 28), out, 4, 15, .4, 2.5, .09, .55); shred(p, some(8, 14), back, 2, 9, .6, 3, .08, .5);
    splinters(p, some(8, 13), out, 2, 9, .5, 3, .5 * long, 2 * long, PINE, tgt, .85); splinters(p, some(3, 6), back, 2, 6, .6, 3, .4 * long, 1.4 * long, PINE, null, .85); if (rand() < .5) spar(p, out, between(.5, 1.3), tgt); ropes(p, some(2, 4), out, 1, 4, .9, 2.6, tgt); if (rand() < .6) block(p, out, tgt); return; }
  const p = world(tgt, mid), yard = !grape && rand() < (kind === 'chain' ? .4 : .14);
  if (yard) { // a yard, or a gaff: it splinters across
    dust(p, dir, between(.8, 1.4), 1.7 * S, { n: 2, a: .9, tone: .05 }); dust(p, back, .5, 1.3 * S, { n: 1, a: .85, tone: .1 }); shred(p, some(12, 20), dir, 3, 13, .45, 2.5, .08, .55); shred(p, some(5, 9), back, 2, 7, .6, 2.5); splinters(p, some(5, 9), rand() < .5 ? dir : back, 2, 8, .5, 2.5, .4 * long, 1.7 * long, PINE, tgt, .8); if (rand() < .5) spar(p, dir, between(.8, 2.2), tgt); }
  // canvas: the dust and salt of it beaten out of the cloth to both sides, and rags that go down the wind
  if (!yard) dust(p, dir, grape ? .4 : between(1.2, 2), (grape ? .8 : between(1.7, 2.3)) * S, { n: grape ? 1 : 2, open: .1, long: 1.3, a: .85, tone: 1, lift: 0 }); if (!grape || rand() < .4) dust(p.add(back.scale(.25)), back, between(.4, .8), (grape ? .7 : between(1.3, 1.8)) * S, { n: grape ? 1 : 2, open: .2, a: .9, tone: 1, lift: -.1 });
  for (let i = grape ? (rand() < .35 ? 1 : 0) : kind === 'chain' ? some(6, 11) : yard ? some(0, 2) : some(2, 5); i--;) { const l = long * (grape ? between(.1, .25) : sizeRoll(.2, kind === 'chain' ? 1.4 : .9)), c = pick(CANVAS), g = between(.6, .95), way = rand() < .45 ? back : dir; piece('scrap', p.add(way.scale(.3)).add(new V3(rnd(.3), rnd(.3), rnd(.3))), way.scale(between(1.5, 6)).add(new V3(rnd(1.5), rnd(1.2), rnd(1.5))), new V3(l * between(.4, .9), l * .5, l), c.map(v => v * g), tgt, { drag: between(2, 3.6), light: between(.6, .95), stay: between(5, 14), w: new V3(rnd(4), rnd(3), rnd(4)) }); }
  if (grape) return;
  if (kind === 'chain') for (const w of [dir, back]) { ropes(p.add(w.scale(.4)), some(2, 4), w, .5, 5, .7, 2.6, tgt); shred(p, some(6, 10), w, 2, 9, .6, 2, .06, .3); if (rand() < .4) block(p.add(w.scale(.4)), w, tgt); }
  else if (rand() < .55) { const w = rand() < .5 ? dir : back; ropes(p.add(w.scale(.4)), some(1, 2), w, .5, 3.5, .6, 1.8, tgt); if (rand() < .3) block(p, w, tgt); } }); }
/** A block comes down out of the rigging, with a bit of its strop. */
const block = (p, d, ship) => { round(p, d, .5, 2.5, 1.5, between(.16, .24), between(.24, .34), pick(WOOD.old).map(c => c * 1.5), ship, .6); ropes(p, 1, d, .5, 2, .4, .8, ship); };
const spar = (p, d, len, ship) => { const c = pick(PINE.fresh); piece('spar', p.clone(), d.scale(between(1, 4)).add(new V3(rnd(1.5), between(0, 2), rnd(1.5))), new V3(.15 + len * .03, .15 + len * .03, len), c, ship, { drag: .1 }); };

/** What a piece of wreckage throws up as it falls in: p at the sea, k its size. */
function plip(p, k) { jet(p, between(.25, .6) * k, .25 * k, .25, V3.Zero(), .8); burst(drops, p, some(2, 4), () => new V3(rnd(.5), between(1, 2.6), rnd(.5)), 1, 0, () => between(.35, .7)); }
/** The ship, if any, that lies close alongside p: { s, at: p in her own frame, off: how far from her side }. */
function beside(p) { for (const s of env.ships || []) { if (s.gone || !s.C || !s.inv || s.benched) continue; const at = V3.TransformCoordinates(p, s.inv), C = s.C; if (at.z < C.Z0 + 1 || at.z > C.Z1 - 1.5) continue; const off = Math.abs(at.x) - C.halfW(C.sAt(at.z)); if (off > -.4 && off < 2.8) return { s, at, off }; } return null; }
/** A ball meets the sea at p with velocity v. kind: 'plunge' (goes in), 'skip' (ricochets on), 'grape' (a small ball), 'plop' (one that
 *  has already hit something and drops in). lb: the gun's shot. Every shape is made of a few bodies of water (fx.ts jet), each of its own height, width
 *  and lean, with drops beyond them, a little mist off their heads, and foam where they fell. */
function water(p, v, kind, lb = 6) { own(() => {
  const hv = Math.hypot(v.x, v.z) || 1, f = new V3(v.x / hv, 0, v.z / hv), r = new V3(f.z, 0, -f.x), S = calibre(lb), k = Math.sqrt(S), wind = env.wind(.5, new V3()) || V3.Zero();
  /** Along the ball's way by a, across it by b, for each metre up. */
  const lean = (a, b = 0) => f.scale(a).addInPlace(r.scale(b)), at = (a, b = 0) => p.add(f.scale(a)).addInPlace(r.scale(b));
  /** Drops from q: n of them, up at u0 to u1 m/s, along at a to b, open: scattered. */
  const spit = (q, n, u0, u1, a, b, open, size = 1) => burst(drops, q, Math.round(n), () => { const w = between(a, b); return new V3(f.x * w + rnd(open), between(u0, u1), f.z * w + rnd(open)); }, 1, 0, () => between(.45, 1.1) * size);
  const fog = (n, h, along = 0) => burst(mist, p.add(new V3(0, h, 0)), n, () => new V3(f.x * along + rnd(.9), between(.3, 1.6), f.z * along + rnd(.9)).addInPlace(wind), 1, 0, () => between(.25, .48) * S);
  if (kind === 'grape') { const h = between(.5, 1.7); jet(p, h, between(.1, .2), .06, lean(between(0, .5)), .9); spit(p, some(2, 4), 1.5, 4, 0, 1.5, .7, .7); if (rand() < .3) foamAt(p, .2, .9, 2, .35); return; }
  if (kind === 'plop') { jet(p, between(.7, 1.9) * S, .28 * S, .07, lean(between(0, .25))); jet(p, .35 * S, .45 * S, .6, V3.Zero(), .8); spit(p, some(4, 8), 1.5, 4.5, 0, 1, 1); foamAt(p, .3 * S, 1.6 * S, between(2.5, 4), .5); return; }
  if (kind === 'skip') { // it is thrown up ahead of the ball and to both sides of its path, the lower and longer the faster it goes; and what it threw patters down in a line on ahead
    const fast = Math.min(1.3, hv / 200) * between(.8, 1.15), low = between(2, 3.3) * k, m = between(.9, 1.6) * fast;
    jet(p, low, .9 * S, .36, lean(m)); jet(at(.4), low * between(.5, .8), S, .5, lean(m * .6, between(.2, .5) * (rand() < .5 ? -1 : 1))); if (rand() < .5) jet(at(.3), low * between(1.2, 1.8), .45 * S, .1, lean(between(.3, .8)));
    spit(p, some(12, 20), 1.5, 4.4, 3 * fast, 12 * fast, 1.2); fog(1, .5, 3 * fast);
    for (let i = 1, x = 0; i < 4; i++) { x += between(1.4, 3) * fast; const q = at(x, rnd(.4)), h = low * (.55 - i * .12); after(.1 + i * .11, () => { jet(q, h, .6 * S, .45, lean(.7), .9); foamAt(q, .25 * S, (1.3 - i * .2) * S, between(1.8, 3), .4 - i * .07); }); }
    foamAt(p, .5 * S, 1.8 * S, between(2.4, 3.6), .5); return; }
  // it goes in. The steeper and heavier, the taller the water; at a slant it leans the way the ball was going
  const slant = Math.atan2(-v.y, hv), L = Math.max(0, Math.min(.55, .5 - slant * 1.1)), H = between(3.6, 7.6) * Math.pow(S, 1.15) * Math.min(1.1, .55 + v.length() / 300), close = beside(p);
  if (close) { // close alongside: it climbs her side, and comes down over her rail
    const { s, off } = close, sx = Math.sign(close.at.x), n = V3.TransformNormal(new V3(sx, 0, 0), s.root.getWorldMatrix()).normalize(), q = p.subtract(n.scale(Math.max(0, off - .3))), over = n.scale(-.35);
    jet(q, H * between(.6, .8), 1 * S, .16, n.scale(.04)); jet(q.add(V3.Cross(UP, n).scale(rnd(1.4))), H * between(.35, .55), 1.3 * S, .3, n.scale(.1)); jet(p, H * .25, 1.1 * S, .5, n.scale(.4));
    burst(drops, q, some(16, 26), () => { const u = between(4, 11); return over.scale(u).add(new V3(rnd(2), u, rnd(2))); }, 1, 0, () => between(.5, 1.2)); fog(2, H * .4); foamAt(q.add(n.scale(.8)), 1 * S, 3.4 * S, between(4, 6), .75); foamAt(p, .7 * S, 2.6 * S, between(4, 6), .6); return; }
  const how = odds([[L > .25 ? .15 : .35, 'column'], [.28, 'crown'], [L > .25 ? .6 : .12, 'plume'], [.27, 'ragged']]);
  if (how === 'column') { jet(p, H * 1.25, .6 * S, .05, lean(L * .4, rnd(.05))); jet(at(rnd(.3), rnd(.3)), H * between(.5, .75), .9 * S, .12, lean(L * .5 + rnd(.12), rnd(.15))); jet(p, H * .16, S, .6, lean(L)); spit(p, some(12, 18), 3, 10, 0, 3 * L, 1.3); fog(2, H * .5); foamAt(p, .8 * S, 3 * S, between(4, 6), .7); }
  else if (how === 'crown') { // the cavity opens in a wide crown, then closes and shoots a jet up its middle
    jet(p, H * between(.24, .34), 1.2 * S, .75, lean(L * .4)); jet(p, H * .2, .9 * S, .9, lean(L * .3, rnd(.3)), .8); spit(p, some(12, 18), 2.5, 6.5, 0, 2 * L, 3); foamAt(p, 1.1 * S, 4 * S, between(5, 8), .7);
    after(between(.2, .34), () => { jet(p, H * 1.1, .5 * S, .045, lean(L * .3, rnd(.06))); fog(1, H * .4); }); }
  else if (how === 'plume') { const l = Math.max(.25, L); jet(p, H, .65 * S, .09, lean(l, rnd(.08))); jet(p, H * between(.45, .65), .85 * S, .17, lean(l * 1.5, rnd(.2))); jet(p, H * .13, .9 * S, .5, lean(-.5), .9); spit(p, some(14, 20), 3, 9.5, 2 * l, 9 * l, 1.4); fog(2, H * .4, 2);
    foamAt(p, .8 * S, 2.8 * S, between(4, 6), .65); foamAt(at(2 * S), .5 * S, 2.4 * S, between(4, 7), .5); }
  else { for (let i = some(3, 4), a = -.6; i--; a += between(.3, .8)) jet(at(a * S, rnd(.5)), H * between(.35, 1.05), between(.4, .7) * S, between(.05, .13), lean(L * .6 + rnd(.18), rnd(.2))); jet(p, H * .15, S, .55, lean(L)); spit(p, some(10, 16), 3, 9, 0, 4 * L, 1.8); fog(2, H * .35); foamAt(p, .9 * S, 3.4 * S, between(4, 7), .7); }
  // what went up comes down
  after(Math.sqrt(H / 4.9) * 1.5, () => { spit(p, some(6, 10), .8, 2.6, 0, 2 * L, 1.6, .8); foamAt(at(H * L * 1.5), 1.2 * S, (2.8 + rand() * 1.4) * S, between(3, 5), .4); }); }); }

/** Only the mark a shot leaves, for a ship that is not being drawn (gunnery.ts: her men are ashore). */
const scar = (tgt, lp, v, kind, lb, pen) => own(() => { const end = Math.abs(lp.x) < .6, { at, nl } = planking(tgt, lp, end), S = calibre(lb); if (kind === 'grape') { if (rand() < .5) mark(tgt, at, nl, 'pock', .045, 0); return; }
  if (pen < 9) mark(tgt, at, nl, 'dent', .13 * S, 0); else if (rand() < .5) mark(tgt, at, nl, 'hole', .1 * S, 0); else mark(tgt, at, nl, 'stave', .34 * Math.sqrt(S), 0); });
return { hull, scar, rig, water, dust, shred, step, clear };
}
/** The battle's. */
export const IMPACT = impactsFor(scene, SHOTFX, DEBRIS, seaEnv);
