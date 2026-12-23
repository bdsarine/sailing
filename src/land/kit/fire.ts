// @ts-nocheck
// Houses on fire (sim.ts says which, how hot and how far gone): flames at the openings and along the roof as it takes, and a tall
// column of black smoke leaning away on the wind. One particle system of flame and one of smoke serve the whole town; the smoke is
// the painted smoke of the guns (game/fx.ts), in soot. The more houses burn, the less each is given, so a town alight costs little
// more than a street.
import { B, V3 } from '../../game/core';
import { burst, rnd } from '../../game/fx';

/** Four flames, drawn once: each three licks that curl to a point, yellow at the heart and torn at the edges by noise. */
function flameSheet(scene) { const N = 128, t = new B.DynamicTexture('lflameT', { width: N * 4, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N * 4, N);
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v); return (h(i, j) * (1 - p) + h(i + 1, j) * p) * (1 - q) + (h(i, j + 1) * (1 - p) + h(i + 1, j + 1) * p) * q; };
  const st = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const LICKS = [[-.28, .3, .62], [.05, .4, .95], [.34, .26, .5]];   // where each stands, how wide, how tall
  for (let c = 0; c < 4; c++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const sd = c * 17.3, y = 1 - j / N, x0 = (i / N - .5) * 2, x = x0 + (n2(y * 2.6 + sd, 2.5) - .5) * .9 * Math.pow(y, 1.2); let a = 0, hot = 0;
    LICKS.forEach(([cx, w, tall], k) => { const H = tall * (.85 + .3 * h(k + 1, c + 3)), u = y / H; if (u >= 1) return; const mid = (cx + (h(k, c) - .5) * .2) * (1 - .5 * u), xx = x + (n2(y * 5 + k * 9 + sd, k + .5) - .5) * .28 * u;
      const e = w * Math.pow(1 - u, .8) * (.35 + .65 * st(0, .22, u)) - Math.abs(xx - mid) + (n2(x * 6 + sd, y * 3.2 + k) - .5) * .16;
      a = 1 - (1 - a) * (1 - st(-.02, .13, e) * (1 - .55 * u)); hot = Math.max(hot, st(.02, .3, e) * (1 - .8 * u)); });
    const k = (j * N * 4 + c * N + i) * 4; im.data[k] = 255; im.data[k + 1] = 80 + 150 * hot; im.data[k + 2] = 16 + 110 * hot * hot; im.data[k + 3] = 215 * a * st(0, .26, y) * st(1, .86, Math.abs(x0)); }
  g.putImageData(im, 0, 0); t.update(false);   // (particles read a sheet from the top down)
   t.hasAlpha = true; return t; }

/** F: shotFx's things for this scene; wind: unit, the way it blows; hAt: the ground. */
export function townFire({ scene, F, wind, hAt }) {
  const soot = F.hitDustOf('soot', 1100, [.27, .245, .225], { alpha: .8, thin: .2, paint: .6, edge: .42, haze: .25, disperse: [.35, 1], edgeLate: .45, alphaLate: .6 });
  soot.removeSizeGradient(0); soot.removeSizeGradient(.05); soot.removeSizeGradient(.3); soot.removeSizeGradient(1);
  soot.addSizeGradient(0, 1.8); soot.addSizeGradient(.12, 4); soot.addSizeGradient(.5, 8.5); soot.addSizeGradient(1, 14);
  Object.assign(soot, { minLifeTime: 11, maxLifeTime: 18, jit: .8, rise: 3.1 }); soot.vis = a => Math.min(1, a / .05) * Math.pow(1 - a, .85);
  const flame = F.wet('flame', 1500, { gravity: new V3(0, 1.4, 0), minLifeTime: .45, maxLifeTime: .95, minSize: 2.3, maxSize: 5.2, minScaleX: .95, maxScaleX: 1.5, minScaleY: 1.1, maxScaleY: 1.7,
    isAnimationSheetEnabled: true, spriteCellWidth: 128, spriteCellHeight: 128, startSpriteCellID: 0, endSpriteCellID: 3, spriteCellChangeSpeed: 0, spriteRandomStartCell: true, jit: 1.3 });
  flame.particleTexture = flameSheet(scene); const C = (r, g, b, a) => new B.Color4(r, g, b, a);
  flame.addColorGradient(0, C(1.15, 1, .8, 0)); flame.addColorGradient(.15, C(1.2, .95, .7, .9)); flame.addColorGradient(.55, C(1.1, .72, .45, .7)); flame.addColorGradient(1, C(.5, .16, .08, 0));
  flame.addSizeGradient(0, .5); flame.addSizeGradient(.3, 1); flame.addSizeGradient(1, .75);
  const state = new Map();
  /** Where a building burns: over the roof, and at the eaves and windows, all round. */
  function seats(b) { const L = [], n = Math.round(Math.max(6, Math.min(18, b.w * b.d / 22))), at = b.fireAt || b;
    for (let i = 0; i < n; i++) { const roof = i % 3 < 2, u = rnd(.5), v = rnd(.5), s = i % 4; let x, z;
      if (roof) { x = b.x + u * b.w * .8; z = b.z + v * b.d * .8; } else if (s < 2) { x = b.x + (s ? .5 : -.5) * (b.w + .3); z = b.z + v * b.d * .8; } else { x = b.x + u * b.w * .8; z = b.z + (s > 2 ? .5 : -.5) * (b.d + .3); }
      L.push({ x, z, y: hAt(b.x, b.z) + b.h * (roof ? 1.05 : .45 + Math.random() * .3), roof, d: Math.hypot(x - at.x, z - at.z) }); }
    return L.sort((p, q) => p.d - q.d); }   // it spreads from where it was struck
  const up = new V3();
  return {
    step(dt, list) { let n = 0; for (const b of list) if (b.fire > .02) n++;
      const share = Math.min(1, 7 / Math.max(1, n));
      for (const b of list) { if (!(b.fire > .02)) { state.delete(b); continue; }
        let S = state.get(b); if (!S) state.set(b, S = { L: seats(b), f: Math.random(), s: Math.random() });
        const lit = Math.max(1, Math.ceil(S.L.length * b.fire)), low = 1 - .55 * Math.max(0, (b.burn || 0) - .3) / .7, y0 = hAt(b.x, b.z);
        S.f += dt * (24 + 14 * lit) * share; S.s += dt * (2.2 + 4.5 * b.fire) * share;
        const pick = () => { const q = S.L[Math.floor(Math.random() * lit)], gone = q.roof && b.lossAt ? b.lossAt(q.x, q.z) : 0; return { q, y: y0 + (q.y - y0) * (q.roof ? low * (1 - .6 * gone) : 1) }; };
        while (S.f >= 1) { S.f--; const { q, y } = pick(); burst(flame, up.set(q.x, y + 1, q.z), 1, () => new V3(wind.x * .8 + rnd(.4), (.5 + Math.random() * .9), wind.z * .8 + rnd(.4))); }
        while (S.s >= 1) { S.s--; const { q, y } = pick(); burst(soot, up.set(q.x, y + 1.2, q.z), 1, () => new V3(rnd(.7), 4 + Math.random() * 1.5, rnd(.7)), .55 + .4 * b.fire); } } },
    clear() { state.clear(); } };
}
