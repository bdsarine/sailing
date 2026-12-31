// @ts-nocheck
// Houses on fire (sim.ts says which, how hot and how far gone): tongues of flame licking out of the windows and along the bared rafters, small
// and few at first, and a column of dark smoke leaning away on the wind, which does most of the work; and, where a building has been badly knocked
// about without taking fire, a thin smoke from its ruins for a minute or two (hearths, lamps, thatch). One particle system of
// flame and one of smoke serve the whole town; the smoke is the painted smoke of the guns (game/fx.ts), in soot. The more houses
// burn, the less each is given, so a town alight costs little more than a street.
import { B, V3 } from '../../game/core';
import { burst, own, rand, rnd } from '../../game/fx';

const between = (a, b) => a + (b - a) * rand();
/** Eight flames, drawn once: narrow tongues that waver and part, a forked one, low ragged ones; dull orange, paler low down, torn to nothing at the tips by noise. */
function flameSheet(scene) { const N = 96, K = 8, t = new B.DynamicTexture('lflameT', { width: N * K, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N * K, N);
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v); return (h(i, j) * (1 - p) + h(i + 1, j) * p) * (1 - q) + (h(i, j + 1) * (1 - p) + h(i + 1, j + 1) * p) * q; };
  const st = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  // each: its tongues, [where it stands, how wide, how tall, how it leans]
  const SETS = [[[0, .2, .95, .2]], [[-.1, .17, .9, -.3], [.18, .12, .55, .25]], [[.05, .24, .8, -.15], [-.25, .13, .45, -.2]], [[0, .15, 1, .35]], [[-.3, .2, .5, -.1], [.02, .22, .62, .15], [.32, .18, .42, .1]], [[-.16, .15, .75, -.35], [.14, .16, .92, .2]], [[-.2, .24, .4, 0], [.16, .28, .5, .1]], [[.1, .13, .85, -.4], [-.1, .2, .6, .1]]];
  for (let c = 0; c < K; c++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const sd = c * 17.3, y = 1 - j / N, x0 = (i / N - .5) * 2; let a = 0, hot = 0;
    SETS[c].forEach(([cx, w, tall, lean], k) => { const u = y / tall; if (u >= 1) return; const way = cx + lean * u * u * .7 + (n2(y * 3.4 + sd, k * 3.1) - .5) * .5 * u, half = w * Math.pow(1 - u, .75) * (.5 + .5 * st(0, .3, u)) * (.75 + .5 * n2(y * 7 + sd, k + 5));
      const e = half - Math.abs(x0 - way) + (n2(x0 * 8 + sd, y * 5 + k) - .5) * .12; a = 1 - (1 - a) * (1 - st(-.04, .12, e) * (1 - .75 * u)); hot = Math.max(hot, st(.03, .2, e) * (1 - u)); });
    const k = (j * N * K + c * N + i) * 4, torn = .55 + .75 * n2(x0 * 5 + sd, y * 6 + 40); im.data[k] = 236; im.data[k + 1] = 112 + 96 * hot; im.data[k + 2] = 46 + 74 * hot * hot; im.data[k + 3] = 235 * Math.min(1, a * torn) * st(0, .16, y) * st(1, .85, Math.abs(x0)); }
  g.putImageData(im, 0, 0); t.update(false);   // (particles read a sheet from the top down)
  t.hasAlpha = true; return t; }

/** F: shotFx's things for this scene; wind: unit, the way it blows; hAt: the ground. */
export function townFire({ scene, F, wind, hAt }) {
  // One column to a fire, not a scatter of puffs: they are born small, close behind one another at one place, rise slowly, and each has grown into the next before
  // it has gone its own width; they go together, swaying a little, and thin out into a haze. (Soft as strikes.ts dustOf, and never out to the borders of the picture.)
  const soot = F.hitDustOf('soot', 820, [.42, .4, .38], { alpha: .96, thin: .86, paint: .05, edge: .5, haze: 1, disperse: [-2, -1], edgeLate: .5, alphaLate: 1 });
  for (const g of soot.getSizeGradients().slice()) soot.removeSizeGradient(g.gradient); [[0, 1.5], [.12, 3], [.45, 6.4], [1, 10.5]].forEach(([t, s]) => soot.addSizeGradient(t, s));
  Object.assign(soot, { minLifeTime: 13, maxLifeTime: 16, jit: .22, rise: 1.9 }); soot.vis = a => .46 * Math.min(1, a / .012) * Math.pow(1 - a, 1.5);   // (thick at its foot, where a puff has only its neighbours behind it, and less and less of it as they swell and lie many deep)
  { const move = soot.updateFunction, sway = L => { for (let i = 0; i < L.length; i++) { const p = L[i]; if (p.age > .1 && p._way) continue; const w = clock * .7 + (p.position.x + p.position.z) * .13; (p._dv ||= new V3()).set(Math.sin(w) * .4 + rnd(.16), rnd(.12), Math.cos(w * .8) * .4 + rnd(.16)); p._way = true; } };   // (_dv: the eddy it goes with, fx.ts)
    let clock = 0; soot.updateFunction = L => { move(L); clock += 1 / 60; if (L.length) own(() => sway(L)); }; }
  const flame = F.wet('flame', 900, { gravity: new V3(0, 1.8, 0), minLifeTime: .22, maxLifeTime: .6, minSize: .9, maxSize: 1.5, minScaleX: .7, maxScaleX: 1.05, minScaleY: 1.1, maxScaleY: 1.9,
    isAnimationSheetEnabled: true, spriteCellWidth: 96, spriteCellHeight: 96, startSpriteCellID: 0, endSpriteCellID: 7, spriteCellChangeSpeed: 0, spriteRandomStartCell: true, jit: .35 });
  flame.particleTexture = flameSheet(scene); const C = (r, g, b, a) => new B.Color4(r, g, b, a), base = flame.updateFunction;
  flame.addColorGradient(0, C(1, 1, .95, 0)); flame.addColorGradient(.2, C(1, .97, .9, .85)); flame.addColorGradient(.6, C(.94, .8, .66, .6)); flame.addColorGradient(1, C(.5, .32, .22, 0));
  flame.addSizeGradient(0, .6); flame.addSizeGradient(.35, 1); flame.addSizeGradient(1, .6); flame.updateFunction = L => { base(L); for (let i = 0; i < L.length; i++) if (L[i]._s) L[i].size *= L[i]._s; };   // (each tongue its own size: burst's)
  const state = new Map();
  /** Where a building burns: { x, y, z, w: at a window }, the nearest first to where it was struck, as it spreads: its windows and its broken rafters (ruin.ts seats), or, before it has been looked over, along its eaves. */
  function seats(b) { const L = [], at = b.fireAt || b, S = b.wound?.seats, y0 = hAt(b.x, b.z); if (S) for (let i = 0; i < S.length; i += 4) L.push({ x: S[i], y: S[i + 1], z: S[i + 2], w: S[i + 3] !== 1 });
    if (L.length < 4) for (let i = 0; i < 10; i++) { const s = i % 4, u = rnd(.45); L.push({ x: s < 2 ? b.x + (s ? .5 : -.5) * b.w : b.x + u * b.w, z: s < 2 ? b.z + u * b.d : b.z + (s > 2 ? .5 : -.5) * b.d, y: y0 + b.h * between(.75, 1), w: false }); }
    for (const q of L) q.d = Math.hypot(q.x - at.x, q.z - at.z) + rand() * 1.5; return L.sort((p, q) => p.d - q.d).slice(0, 26); }
  const up = new V3(), pick = (L, n) => L[Math.floor(rand() * Math.min(n, L.length))];
  /** So much more smoke out of each of a building's columns: rate: puffs a second, k: how big, a: how thick. */
  function smoke(S, n, dt, rate, k, a) { n = Math.min(n, S.C.length); for (let i = 0; i < n; i++) { const q = S.C[i]; q.s += dt * rate; while (q.s >= 1) { q.s--; burst(soot, up.set(q.x, q.y, q.z), 1, () => new V3(wind.x * .7 + rnd(.1), between(1.1, 1.5), wind.z * .7 + rnd(.1)), a * between(.85, 1.1), 0, k * between(.85, 1.15)); } } }
  function burn(b, S, dt, share) { const lit = Math.max(1, Math.ceil(S.L.length * Math.pow(b.fire, 1.2))), big = .5 + 1.05 * b.fire; S.f += dt * (6 + 11 * lit) * share;
    while (S.f >= 1) { S.f--; const q = pick(S.L, lit), ox = q.x - b.x, oz = q.z - b.z, l = Math.hypot(ox, oz) || 1, s = big * (q.w ? between(.6, 1.35) : between(.5, 1.7)), o = q.w ? .5 : .1;
      burst(flame, up.set(q.x, q.y + s * .45, q.z), 1, () => new V3(wind.x * .9 + ox / l * o + rnd(.25), between(.5, 1.7), wind.z * .9 + oz / l * o + rnd(.25)), 1, 0, s); }
    smoke(S, b.fire > .55 && share === 1 ? 2 : 1, dt, 3.2 + .8 * share, .62 + .45 * b.fire, .7 + .3 * b.fire); }
  /** The thin smoke of a wrecked building that is not alight. */
  function reek(b, S, dt) { S.age += dt; const k = Math.min(1, ((b.wound.breach || 0) - .42) / .4) * Math.max(0, 1 - S.age / 110); if (k > 0) smoke(S, 1, dt, 3.2, .5 + .22 * k, .5 + .3 * k); }
  /** Where its smoke comes up: through the roof over the place where it was struck, and out of a big building at its far end too. Clear of the tiles, or what is left of them: from
   *  within, it would be seen only once it had risen out of the house. */
  function columns(b, L) { const near = L[0], far = b.w * b.d > 190 ? L.reduce((p, q) => Math.hypot(q.x - near.x, q.z - near.z) > Math.hypot(p.x - near.x, p.z - near.z) ? q : p) : null;
    return (far ? [near, far] : [near]).map(q => { const x = q.x + (b.x - q.x) * .3, z = q.z + (b.z - q.z) * .3; return { x, z, y: hAt(b.x, b.z) + b.h * (1 - .55 * Math.min(1, b.lossAt?.(x, z) || 0)) + 1.5, s: rand() }; }); }
  return {
    step(dt, list) { let n = 0; for (const b of list) if (b.fire > .02 || b.wound) n += b.fire > .02 ? 1 : .3; if (!n) { if (state.size) state.clear(); return; }
      const share = Math.min(1, 7 / Math.max(1, n));
      own(() => { for (const b of list) { const hot = b.fire > .02, W = b.wound; if (!hot && !(W && b.kind !== 'fort')) { state.delete(b); continue; }
        let S = state.get(b); if (!S) state.set(b, S = { f: rand(), age: 0 }); if (S.w !== W || !S.L) { S.w = W; S.L = seats(b); S.C = columns(b, S.L); S.age = 0; }
        if (hot) burn(b, S, dt, share); else reek(b, S, dt); } }); },
    clear() { state.clear(); } };
}
