// @ts-nocheck
// What is seen when a round shot strikes something ashore: a plastered wall, a fort's dressed stone, tiles, thatch, a window or a door, earth, sand,
// a paved street. No two alike, and each in its own time: the burst itself is over in a second; then a sheet of plaster lets go, rubble
// trickles, tiles slide down the roof and drop over the eaves in ones and twos, dust runs down a rampart; and a haze hangs in the
// street and goes off on the wind. The dust is what the thing was built of, ground to powder: buff, grey, pale lime, half seen
// through, never soot. The solid pieces are kit/pieces.ts's and stay where they fall. The particles are the naval
// battle's (game/fx.ts), with looks of their own; the dice are the effects' own, so the raid goes as it would if nothing were drawn.
import { B, V3 } from '../game/core';
import { burst, against, own, rand, rnd } from '../game/fx';
import { hAt } from './terrain';

const UP = new V3(0, 1, 0), PINE = [[.62, .44, .24], [.54, .37, .19], [.4, .28, .16]], IRON = [.022, .021, .02];
const between = (a, b) => a + (b - a) * rand(), some = (a, b) => Math.round(between(a, b)), pick = a => a[Math.floor(rand() * a.length)], small = (lo, hi) => lo + (hi - lo) * Math.pow(rand(), 2.6);
const odds = list => { let r = rand() * list.reduce((s, q) => s + q[0], 0); for (const [w, v] of list) if ((r -= w) <= 0) return v; return list[0][1]; };
/** What the lumps are made of, times their texture. */
const MASONRY = [[1.02, .93, .8], [.92, .84, .72], [1, .68, .52], [1.28, 1.24, 1.14], [.8, .71, .6]], CUT = [[1.2, 1.14, 1.02], [1.06, 1, .88], [.94, .87, .76]], SOIL = [[.5, .39, .27], [.42, .32, .21], [.6, .47, .33]], BEACH = [[1.3, 1.1, .82], [1.15, .96, .7]], SETTS = [[1.05, 1, .98], [.9, .86, .86], [1.1, .98, .95]], TILE = [[1, .93, .86], [.9, .8, .74], [1.1, 1, .9]];

/** F, D: the raid's particles and flying wood (fx.ts shotFx, debris.ts debrisFor), pieces: () => kit/pieces.ts's, light: the light on the smoke, as it is now { sun, amb }. */
export function strikes(scene, F, D, pieces, light) {
  /** A dust: tint: its colour in the smoke's own light; grow: how wide a puff is (m) at birth, soon after, at a third of its life and at its end; life: s. */
  const dusts = [], dustOf = (name, cap, tint, { grow, life, thick = .62, still = .03 }) => { const ps = F.hitDustOf(name, cap, tint, { alpha: thick, thin: .8, paint: 0, edge: .5, haze: 1, disperse: [-2, -1], edgeLate: .5, alphaLate: 1 });   // (as soft from the first as smoke is at the last: powder has no billows)
    for (const g of ps.getSizeGradients().slice()) ps.removeSizeGradient(g.gradient); [0, .06, .32, 1].forEach((t, i) => ps.addSizeGradient(t, grow[i]));
    Object.assign(ps, { minLifeTime: life[0], maxLifeTime: life[1], jit: .3 }); ps.vis = a => .42 * Math.min(1, a / still) * (1 - .95 * Math.pow(a, 1.5));   // (never more: with so soft an edge a whole puff would reach out to the borders of its picture, and be seen to be square)
    // it rolls along the ground rather than sinks in it, or it would be cut off there in a line; and over the water, where nothing feeds it, it is soon gone
    const move = ps.updateFunction; ps.updateFunction = L => { move(L); for (let i = 0; i < L.length; i++) { const p = L[i], sea = p._gk && !p._g, low = (p._g || 0) + p.size * (sea ? .6 : .5); if (p.position.y < low) p.position.y += (low - p.position.y) * .1; if (sea) p.age += .022; } };
    dusts.push([tint, tint.slice()]); return ps; };
  const QUICK = { grow: [.9, 1.95, 3.2, 4.9], life: [1.8, 3.6] };
  const lime = dustOf('limeDust', 900, [1.24, 1.26, 1.27], { ...QUICK, thick: 1 }), mortar = dustOf('mortarDust', 1000, [1, 1, .97], { ...QUICK, thick: .86 }), stone = dustOf('stoneDust', 900, [1.14, 1.16, 1.15], { ...QUICK, thick: .95 }), clay = dustOf('clayDust', 500, [1, .87, .76], QUICK),
    soil = dustOf('soilDust', 900, [.62, .6, .5], { ...QUICK, thick: .95 }), sand = dustOf('sandDust', 700, [1.45, 1.34, 1.14], QUICK),
    // what hangs in the street a while after, and what is left of it over the quarter for a minute or so
    pall = dustOf('pall', 500, [.98, 1.01, 1], { grow: [2, 4, 7.2, 11], life: [5, 10], thick: .42, still: .12 }), haze = dustOf('townHaze', 110, [.98, 1.01, 1.02], { grow: [10, 14, 23, 34], life: [35, 65], thick: .4, still: .14 });
  const fleck = (name, cap, lit, dark, dead) => { const ps = F.chipsOf(name, cap, lit, dark, dead); ps.particleTexture = F.splinter.particleTexture; Object.assign(ps, { minSize: .05, maxSize: .16, minLifeTime: 1, maxLifeTime: 2.2 }); return ps; };
  const crumbs = fleck('crumbs', 1500, [.7, .63, .52], [.36, .3, .23], [.5, .44, .35]), clods = fleck('clods', 1200, [.36, .27, .18], [.17, .125, .08], [.26, .195, .13]), grains = fleck('grains', 600, [.78, .66, .48], [.55, .45, .32], [.66, .55, .4]);
  const jet = F.spallOf('stoneSpall', 300, [.86, .8, .68], [.55, .48, .4]);
  const spark = F.wet('stoneSpark', 90, { minSize: .05, maxSize: .1, minLifeTime: .1, maxLifeTime: .34, minScaleX: .5, maxScaleX: .8, minScaleY: 3, maxScaleY: 7, blendMode: B.ParticleSystem.BLENDMODE_ADD, color1: new B.Color4(1, .74, .4, .9), color2: new B.Color4(1, .52, .2, .8), colorDead: new B.Color4(.5, .15, .04, 0) }); spark.billboardMode = B.ParticleSystem.BILLBOARDMODE_STRETCHED;

  // The dust's light knows nothing of shadows. In a street or on the shaded side of a house it would hang there lit up like a fire, so it is all toned
  // down to the sky's light alone, by how much of what was struck of late lay in the shade. A low sun reddens powder less than it does smoke.
  let shade = 0, want = 0; const at = ['x', 'y', 'z'];
  function tone() { const S = light.sun, A = light.amb, lit = at.map(c => A[c] * .4 + S[c] * .6), L = (lit[0] + lit[1] + lit[2]) / 3, D = (A.x + A.y + A.z) / 3 / L;
    for (let i = 0; i < 3; i++) { const sun = Math.pow(L / lit[i], .6), dim = .9 * D * Math.pow(A[at[i]] / lit[i] / D, .6), k = sun + (dim - sun) * shade; for (const [now, own] of dusts) now[i] = own[i] * k; } }

  /* ---- what comes a moment later ---- */
  const later = [], after = (s, f) => { if (later.length < 220) later.push({ s, f }); };
  function step(dt) { shade += (want - shade) * Math.min(1, dt * 9); tone(); if (!later.length) return; for (const q of later) q.s -= dt; own(() => { for (let i = later.length - 1; i >= 0; i--) if (later[i].s <= 0) later.splice(i, 1)[0].f(); }); }

  /* ---- the building blocks ---- */
  /** n of ps from p along d (unit) at lo to hi m/s, spread open (0 a jet, 1 half a ball), lift: more upward. */
  const spray = (ps, p, n, d, lo, hi, open, lift = 0, a = 1, size) => burst(ps, p, Math.max(0, Math.round(n)), () => { const s = between(lo, hi), o = open * s; return new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)); }, a, 0, size);
  const puffs = (ps, p, n, d, lo, hi, open, lift, size, a = .8) => spray(ps, p, n, d, lo, hi, open, lift, () => a * between(.55, 1.1), () => size * between(.45, 1.3));
  const specks = (ps, p, n, d, lo, hi, open, lift, size = 1) => spray(ps, p, n, d, lo, hi, open, lift, 1, () => size * between(.6, 2.1));
  const lumps = (p, n, d, v0, v1, open, lift, lo, hi, cols, flat = .7) => { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, l = small(lo, hi), g = between(.8, 1.15), c = pick(cols); pieces().toss('block', p.add(new V3(rnd(.3), rnd(.25), rnd(.3))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(l, l * between(.5, .5 + flat * .5), l * between(.65, 1)), [c[0] * g, c[1] * g, c[2] * g]); } };
  const boards = (p, n, d, v0, v1, open, lift, lo, hi, col) => { for (let i = Math.round(n); i-- > 0;) { const s = between(v0, v1), o = open * s, l = between(lo, hi), g = between(.75, 1.2); pieces().toss('beam', p.add(new V3(rnd(.4), rnd(.5), rnd(.4))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(between(.07, .2), .035, l), col.map(v => v * g)); } };
  const tiles = (p, n, d, v0, v1, open, lift) => { for (let i = n; i-- > 0;) { const s = between(v0, v1), o = open * s, whole = rand() < .3, g = between(.8, 1.1), c = pick(TILE); pieces().toss('tile', p.add(new V3(rnd(.6), rnd(.1), rnd(.6))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(.2, .2, whole ? .4 : between(.1, .28)), [c[0] * g, c[1] * g, c[2] * g]); } };
  const splinters = (p, n, d, v0, v1, open, lift, lo, hi) => { for (let i = n; i-- > 0;) { const s = between(v0, v1), o = open * s, l = small(lo, hi); D.piece('splinter', p.add(new V3(rnd(.2), rnd(.2), rnd(.2))), new V3(d.x * s + rnd(o), d.y * s + rnd(o) + rand() * lift, d.z * s + rnd(o)), new V3(l * .08, l * .05, l), pick(PINE), null); } };
  const ball = (p, v, S) => D.piece('ball', p, v, new V3(.12 * S, .12 * S, .12 * S), IRON, null, { drag: .04, light: 0, stay: 30 });
  const foot = p => Math.max(0, hAt(p.x, p.z)), level = d => { const l = Math.hypot(d.x, d.z) || 1; return new V3(d.x / l, 0, d.z / l); };
  /** Rubble letting go in twos and threes for some seconds after, down the face at p, with a breath of dust where it lands. */
  const trickle = (p, n, face, long, cols, ps) => { for (let i = some(2, 5); i--;) after(between(.8, long), () => { const q = p.add(n.scale(.15)).addInPlaceFromFloats(rnd(.5), rnd(.3), rnd(.5)); lumps(q, some(1, 3), n, .1, .8, .6, 0, .05, .2, cols); specks(crumbs, q, 4, n, .2, .9, .7, 0, .7); after(Math.sqrt(Math.max(0, q.y - foot(q)) / 4.9), () => { q.y = foot(q) + .2; puffs(ps, q, 1, UP, .2, .6, .9, 0, .5, .4); }); }); };
  /** Dust running down a wall from p. */
  const runs = (ps, p, n, S, k = 1) => { for (let i = 0; i < 3; i++) after(.12 + i * .16, () => { const q = p.add(n.scale(.35)); q.y -= .4 + i * .7; if (q.y > foot(q)) puffs(ps, q, some(1, 2), new V3(n.x * .2, -1, n.z * .2), .8, 2.2, .18, 0, .55 * S, .5 * k); }); };
  const hang = (p, n, S, k = 1) => { const q = p.add(n.scale(1.2)); q.y = Math.max(foot(q) + 1, q.y - .8); puffs(pall, q, some(1, 3), n, .8, 2.6, .5, .4, .7 * S, .7 * k); after(between(.6, 2.5), () => spray(haze, q.add(new V3(rnd(5), 3, rnd(5))), 1, UP, .1, .5, .8, 0, between(.7, 1), between(.7, 1.1))); };

  const WAYS = {
    /** Plaster over rubble or brick: a pale burst with the wall in it, then the plaster round the hole lets go in a sheet, then a trickle. */
    house({ p, dir, n, out, side, S }) { const how = odds([[.4, 'neat'], [.4, 'burst'], [.2, 'crush']]), big = how === 'crush' ? 1.3 : how === 'neat' ? .75 : 1;
      spray(jet, p, 9 * S, out, 7, 20, how === 'neat' ? .12 : .3, .5, 1, () => between(.7, 1.3)); puffs(lime, p, some(5, 8) * big, out, how === 'neat' ? 2.5 : 1, how === 'neat' ? 10 : 6, how === 'neat' ? .16 : .42, .9, .78 * S, 1); puffs(mortar, p, some(4, 7) * big, out, .6, 4.2, .5, .7, .85 * S * big, .9);
      specks(crumbs, p, 44 * S * big, out, 2, 12, .42, 3, 1); lumps(p, (how === 'crush' ? 20 : how === 'burst' ? 14 : 8) * S, out, 1.6, how === 'neat' ? 9 : 6.5, .42, 2.6, .06, how === 'crush' ? .46 : .3, MASONRY);
      if (how === 'burst') for (const q of [-1, 1]) puffs(lime, p.add(side.scale(q * .7 * S)), 2, side.scale(q).add(n.scale(.6)).normalize(), 1.5, 4, .3, .4, .6 * S, .6);
      if (rand() < .65) after(between(.35, 1.1), () => { for (let i = some(1, 2); i--;) { const w = between(.35, .85), q = p.add(side.scale(rnd(.9 * S))).add(n.scale(.12)); q.y += between(-.2, .9) * S; pieces().toss('slab', q, new V3(n.x * between(.2, .7), -.2, n.z * between(.2, .7)), new V3(w, .06, w * between(.6, 1)), [1, .97, .9], { q: B.Quaternion.RotationYawPitchRoll(Math.atan2(n.x, n.z), Math.PI / 2, rnd(.6)), w: new V3(rnd(1.4), rnd(.4), rnd(1.4)) }); puffs(lime, q, 1, n, .3, 1, .5, 0, .5, .5); } });
      trickle(p, n, side, 4.5, MASONRY, lime); hang(p, n, S); },
    /** Hewn stone: a hard short burst, thin jets of chips off the face; sparks now and then; the ball breaks up, glances on or drops back; dust runs down. */
    stone({ p, dir, n, out, side, S, slant }) { const how = slant < .45 ? 'glance' : odds([[.45, 'chip'], [.35, 'spall'], [.2, 'back']]), on = how === 'glance' ? dir.subtract(n.scale(V3.Dot(dir, n))).add(n.scale(.35)).normalize() : out;
      spray(jet, p, 14 * S, on, 11, 27, how === 'glance' ? .12 : .32, 1, 1, () => between(.8, 1.4)); for (let i = some(2, 4); i--;) { const d = on.add(side.scale(rnd(.9))).add(UP.scale(rnd(.7))).normalize(); puffs(stone, p, 2, d, 4, 10, .1, .2, .5 * S, .8); specks(crumbs, p, 9, d, 6, 18, .12, 1.5, .8); }
      puffs(stone, p, how === 'spall' ? 6 : 3, on, 1.2, 4.5, .4, .5, (how === 'spall' ? 1 : .7) * S, .8); lumps(p, (how === 'spall' ? 16 : 7) * S, on, 2, how === 'spall' ? 6 : 9, .45, 2.4, .06, how === 'spall' ? .5 : .24, CUT);
      if (rand() < .3) burst(spark, p.add(n.scale(.15)), some(5, 12), () => on.scale(between(6, 17)).add(new V3(rnd(6), rnd(5) + 1, rnd(6))));
      if (how === 'glance') ball(p.add(on.scale(.6)), on.scale(between(25, 60)).add(new V3(rnd(4), between(2, 8), rnd(4))), S); else if (how === 'back') ball(p.add(n.scale(.5)), n.scale(between(4, 13)).add(new V3(rnd(3), between(1, 5), rnd(3))), S);
      runs(stone, p, n, S); trickle(p, n, side, 3.5, CUT, stone); hang(p, n, S, .8); },
    /** Tiles: a fan of them off the roof the way the ball went, and then more, a few at a time, that slide down it and drop over the eaves. */
    roof({ p, dir, n, S, eaves }) { const up = UP.scale(1).add(level(dir).scale(.7)).add(n.scale(.3)).normalize(), down = level(n), h = Math.hypot(n.x, n.z), fall = -h / Math.max(.2, n.y);
      puffs(clay, p, some(3, 5), up, 1.5, 5, .4, .5, .75 * S, .75); puffs(lime, p, 2, up, 1, 3.5, .5, .5, .8 * S, .5); specks(crumbs, p, 16 * S, up, 2, 9, .45, 2, 1); tiles(p, Math.round(some(9, 16) * S), up, 2, 8, .42, 2); splinters(p, some(3, 8), up, 2, 8, .45, 2, .2, .9); if (rand() < .4) boards(p, 1, up, 2, 5, .4, 1, .6, 1.4, [.8, .62, .46]);
      if (h > .12) for (let i = some(5, 11); i--;) after(.25 + Math.pow(rand(), 1.6) * 5, () => { const q = p.add(new V3(rnd(1.3), 0, rnd(1.3))); q.y = p.y + ((q.x - p.x) * down.x + (q.z - p.z) * down.z) * fall + .06; const g = between(.8, 1.1), c = pick(TILE); pieces().toss('tile', q, V3.Zero(), new V3(.2, .2, rand() < .5 ? .4 : between(.15, .3)), [c[0] * g, c[1] * g, c[2] * g], { slide: { x: down.x, z: down.z, y: fall, len: eaves(q, down) }, q: B.Quaternion.RotationYawPitchRoll(Math.atan2(down.x, down.z) + rnd(.4), Math.atan(-fall), 0), w: new V3(rnd(4), rnd(2), rnd(4)) }); if (rand() < .3) puffs(clay, q, 1, UP, .2, .6, .6, 0, .3, .4); });
      hang(p, UP, S * .8, .6); },
    /** Thatch and poles: straw flying and floating, and next to no dust. */
    hut({ p, dir, n, out, S }) { for (let i = some(12, 22); i--;) { const l = between(.2, .8), g = between(.7, 1.2); D.piece('scrap', p.add(new V3(rnd(.5), rnd(.4), rnd(.5))), out.scale(between(1, 6)).add(dir.scale(rand() * 4)).add(new V3(rnd(2), rand() * 4.5, rnd(2))), new V3(l * .22, l * .25, l), [.46 * g, .36 * g, .2 * g], null, { drag: between(1.6, 3), light: .7, stay: between(20, 50) }); }
      puffs(mortar, p, some(3, 5), out, 1.5, 5, .45, .6, .7 * S, .65); specks(crumbs, p, 18 * S, out, 2, 8, .5, 3, .9); lumps(p, 6 * S, out, 1.5, 6, .5, 2, .06, .24, [[.95, .8, .6], [.8, .66, .48]]); splinters(p, some(4, 10), out, 2, 8, .5, 3, .25, 1.2); if (rand() < .5) boards(p, some(1, 2), out, 2, 5, .4, 1, .7, 1.5, [.8, .64, .48]); hang(p, n, S * .8, .5); },
    /** A window or a door: the shutters and frame burst, most of them inward, and the dust comes back out of the room. */
    window({ p, dir, n, out, side, S, door }) { const col = door ? [.78, .56, .4] : [.7, .72, .62]; boards(p, some(6, 11) * (door ? 1.4 : 1), out, 1.5, 7, .5, 2.6, .3, door ? 1.3 : .9, col); splinters(p, some(8, 16), out, 2, 10, .5, 3, .1, .7); specks(F.splinter, p, 16, out, 2, 9, .5, 3, 1.2);
      puffs(mortar, p, some(2, 4), out, 1, 4, .45, .5, .8 * S, .7); puffs(lime, p, 2, out, 2, 6, .3, .5, .6 * S, .6); lumps(p, 6 * S, out, 1.5, 6, .5, 2, .06, .3, MASONRY); after(between(.25, .5), () => puffs(mortar, p, some(2, 4), n, .8, 2.6, .3, .6, .9 * S, .55)); trickle(p, n, side, 3, MASONRY, lime); hang(p, n, S, .8); },
    /** Soil: a fan of dark clods leaning the way the ball flew; or, where it is soft, swallowed with a thump. */
    earth({ p, dir, S, slant, how = odds([[.45, 'fount'], [.35, 'plough'], [.2, 'soft']]), dust = soil, bits = clods, cols = SOIL }) { const f = level(dir), lean = UP.add(f.scale(how === 'plough' ? 1.7 : .45)).normalize(), k = how === 'soft' ? .55 : 1;
      puffs(dust, p, 6 * k, lean, 2, 8, .28, 1, .8 * S, .85); puffs(dust, p, 3, UP, .4, 1.6, 1, .2, 1 * S, .6); specks(bits, p, 54 * k * S, lean, 3, 13 * (how === 'soft' ? .6 : 1), .36, 2.4, 1.3); lumps(p, 12 * k * S, lean, 2, 9 * (how === 'soft' ? .6 : 1), .38, 1.6, .05, .3, cols); for (const q of [-1, 1]) specks(bits, p, 9 * k, new V3(f.z * q, .9, -f.x * q).normalize(), 2, 6, .35, 1); if (rand() < .5) puffs(pall, p.add(UP), 1, UP, .3, 1, .8, .2, .5 * S, .5); },
    sand(o) { const { p, dir, S } = o, f = level(dir); WAYS.earth({ ...o, dust: sand, bits: grains, cols: BEACH, how: rand() < .5 ? 'fount' : 'soft' }); burst(sand, p, 8, i => { const a = i / 8 * 6.2832 + rnd(.3), s = between(2, 4.5); return new V3(Math.cos(a) * s + f.x * 1.5, between(.4, 1.6), Math.sin(a) * s + f.z * 1.5); }, () => between(.35, .7), 0, () => between(.5, 1) * S); },
    /** A paved street: setts knocked out of their bed and skittering on, grit, a flat fan of dust. */
    cobble(o) { const { p, dir, S } = o, f = level(dir), on = f.add(UP.scale(.55)).normalize(); puffs(stone, p, 4, on, 3, 9, .3, .6, .6 * S, .7); lumps(p, some(9, 16) * S, on, 2.5, 10, .4, 2.2, .1, .22, SETTS); specks(crumbs, p, 26 * S, on, 4, 14, .35, 2.2, .9); if (rand() < .35) burst(spark, p.add(UP.scale(.1)), some(4, 9), () => on.scale(between(6, 15)).add(new V3(rnd(5), rand() * 4, rnd(5)))); WAYS.earth({ ...o, how: 'soft' }); },
  };
  return { step, clear: () => { later.length = 0; shade = want = 0; }, lime, mortar, stone, soil, pall, haze, clay, sand,
    /** A shot into something, at p: along v, its face looking out along n. how: which of the ways above; S: the ball's width against a six-pounder's; o: door: it is a door; eaves(q, way): how far down
     *  the roof from q the tiles have to slide; dark: 0..1, it lies in the shade. */
    strike(how, p, v, n, S = 1, o = {}) { want += ((o.dark || 0) - want) * (later.length ? .55 : 1); own(() => { const dir = v.normalizeToNew(), out = n.add(dir.scale(-.35)).normalize(), side = V3.Cross(UP, n); if (side.lengthSquared() < .01) side.set(1, 0, 0); side.normalize(); const upright = Math.abs(n.y) < .5;
      against(upright ? { p: p.clone(), n: n.clone(), up: p.y + 3, wide: 5 } : null, () => WAYS[how]({ p, dir, n, out, side, S: S * between(.88, 1.15), slant: -V3.Dot(dir, n), eaves: () => 3, ...o })); }); },
    /** A ball skimming off the ground at p: the low fan of one skipping off a wave, in earth. */
    graze(how, p, v) { own(() => { const f = level(v), d = f.add(UP.scale(between(.25, .6))).normalize(), k = between(.6, 1.2), [dust, bits, cols] = how === 'sand' ? [sand, grains, BEACH] : how === 'cobble' ? [stone, crumbs, SETTS] : [soil, clods, SOIL];
      specks(bits, p, 58 * k, d, 3, 14, .3, 3, 1.3); for (let i = 0; i < 4; i++) { const q = p.add(f.scale(i * between(.6, 1.2) - .6)); puffs(dust, q, some(2, 3), d, 1.5, 7, .3, .8, .7 + i * .14, .85); specks(bits, q, 7, UP, 1, 5, .5, 1); } lumps(p, some(5, 12) * k, d, 2, 9, .4, 2, .05, .24, cols); }); },
    /** Small shot into the ground or a wall. */
    patter(how, p) { own(() => { const [dust, bits] = how === 'sand' ? [sand, grains] : how === 'earth' ? [soil, clods] : [lime, crumbs]; specks(bits, p, 9, UP, 1.5, 6, .4, 1); puffs(dust, p, 2, UP, .8, 2.4, .5, .3, .4, .5); }); } };
}
