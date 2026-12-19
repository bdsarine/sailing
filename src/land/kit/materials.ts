// @ts-nocheck
// The kit's materials: plaster, roof tiles, planks, cut stone, cobbles, rock and thatch, each a small procedural texture
// (drawn once on a canvas, tiling, in grey so vertex colours tint it) on a StandardMaterial with vertex colours. Geometry
// from kit/mesh.ts carries uvs in metres, so `scale` here is the metres one tile of texture covers.
import { B, C3 } from '../../game/core';
import { n3, fbm3 } from './rocks';

function tex(scene, name, N, draw, scale) { const t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = Math.max(0, Math.min(255, draw(i / N, j / N, i, j) * 255)), k = (j * N + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
  g.putImageData(im, 0, 0); t.update(); t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; t.uScale = t.vScale = 1 / scale; t.anisotropicFilteringLevel = 4; return t; }
// tileable value noise: the lattice wraps every f cells
function wrapN(x, y, f, s) { const L = (p, q, t) => p + (q - p) * t, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (i, j) => n3(((i % f) + f) % f + .5, ((j % f) + f) % f + .5, s * 7.1);
  return L(L(h(ix, iy), h(ix + 1, iy), u), L(h(ix, iy + 1), h(ix + 1, iy + 1), u), v); }
const fbmT = (u, v, f, o = 4, s = 0) => { let r = 0, a = .5; for (let i = 0; i < o; i++) { r += a * wrapN(u * f, v * f, f, s + i); a *= .5; f *= 2; } return r; };

export function kitMaterials(scene) {
  const mk = (name, t, spec = .04, power = 16) => { const m = new B.StandardMaterial(name, scene); if (t) m.diffuseTexture = t; m.specularColor = new C3(spec, spec, spec); m.specularPower = power;
    m.backFaceCulling = false; m.twoSidedLighting = false; return m; };
  // lime plaster: mottled, with a darker damp band low on the wall comes from vertex colour; 4 m tile
  const plaster = tex(scene, 'kPlaster', 128, (u, v) => .84 + .16 * fbmT(u, v, 4, 4, 1) - .07 * Math.max(0, wrapN(u * 16, v * 2, 16, 3) - .6), 4);
  // barrel tiles: courses running down the slope, each tile's lap shadowed; 1.2 m tile
  const tiles = tex(scene, 'kTiles', 128, (u, v) => { const cu = (u * 6) % 1, cv = (v * 4 + (Math.floor(u * 6) % 2) * .5) % 1;
    return (.55 + .45 * Math.sin(Math.PI * cu)) * (cv < .14 ? .58 + cv * 2 : 1) * (.85 + .3 * wrapN(u * 6, v * 4, 6, 5)); }, 1.2);
  // planks: boards 0.25 m wide with grain and gaps; 2 m tile
  const planks = tex(scene, 'kPlanks', 128, (u, v) => { const b = (v * 8) % 1, id = Math.floor(v * 8), sh = (u + id * .37) % 1;
    const grain = .78 + .16 * Math.sin((u * 40 + wrapN(u * 8, v * 8, 8, id) * 6) + id) * .5 + .12 * fbmT(u, v, 8, 3, id);
    return (b < .07 ? .35 : grain) * (sh < .012 ? .5 : 1) * (.85 + .25 * wrapN(id + .5, .5, 8, 9)); }, 2);
  // cut stone: courses of ashlar blocks with mortar joints; 3 m tile
  const ashlar = tex(scene, 'kAshlar', 128, (u, v) => { const row = Math.floor(v * 6), cv = (v * 6) % 1, cu = (u * 3 + (row % 2) * .5) % 1, id = Math.floor(u * 3 + (row % 2) * .5) + row * 7;
    const j = cv < .06 || cu < .025 ? .55 : 1; return j * (.8 + .18 * fbmT(u, v, 8, 3, 2)) * (.9 + .15 * wrapN(id + .5, .5, 64, 4)); }, 3);
  // coral rag / rubble: irregular stones in mortar; 2.5 m tile
  const rubble = tex(scene, 'kRubble', 128, (u, v) => { const a = wrapN(u * 10, v * 10, 10, 6), b = wrapN(u * 10 + .5, v * 10 + .5, 10, 7), s = Math.abs(a - b);
    return (s < .06 ? .55 : .82 + .2 * a) * (.85 + .2 * fbmT(u, v, 8, 3, 8)); }, 2.5);
  // cobbles: irregular setts, a jittered cell pattern (each stone its own tone, worn domed tops, sandy joints) that wraps
  // every 9 cells; uvs in metres / 2.4, so a stone is about 27 cm. The joints are mid grey so vertex colour stays warm.
  const h2 = (i, j, s) => { const x = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return x - Math.floor(x); };
  const cobble = tex(scene, 'kCobble', 256, (u, v) => { const F = 9, x = u * F, y = v * 10, ix = Math.floor(x), iy = Math.floor(y);
    let d1 = 9, d2 = 9, id = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ci = ix + di, cj = iy + dj, wi = ((ci % F) + F) % F, wj = ((cj % 10) + 10) % 10;
      const px = ci + .5 + (h2(wi, wj, 1) - .5) * .75, py = cj + .5 + (h2(wi, wj, 2) - .5) * .7, d = Math.hypot((x - px) * 1.08, y - py);
      if (d < d1) { d2 = d1; d1 = d; id = wi * 31 + wj; } else if (d < d2) d2 = d; }
    const e = d2 - d1, joint = Math.min(1, Math.max(0, (e - .03) / .1)), dome = Math.max(0, 1 - d1 * 1.1);
    const stone = (.62 + .34 * h2(id, 3, 4)) * (.84 + .2 * dome) * (.9 + .14 * fbmT(u, v, 32, 2, 11)) + .06 * (wrapN(u * 64, v * 64, 64, 12) - .5);
    return .4 + (stone - .4) * joint; }, 2.4);
  // rock: strata and fractures; 6 m tile
  const rock = tex(scene, 'kRock', 256, (u, v) => { const st = Math.sin((v * 9 + fbmT(u, v, 4, 3, 12) * 2.2) * Math.PI * 2) * .08, fr = Math.abs(wrapN(u * 12, v * 3, 12, 13) - .5) < .03 ? .7 : 1;
    return (.7 + .3 * fbmT(u, v, 8, 5, 14) + st) * fr; }, 6);
  // thatch: palm leaf straw hanging down; 1.5 m tile
  const thatch = tex(scene, 'kThatch', 128, (u, v) => .62 + .3 * wrapN(u * 64, v * 4, 64, 15) + .1 * Math.sin(v * 50 + wrapN(u * 64, v * 2, 64, 16) * 4), 1.5);
  return {
    plaster: mk('kPlasterM', plaster), tiles: mk('kTilesM', tiles, .06, 20), wood: mk('kWoodM', planks), stone: mk('kStoneM', ashlar, .05), rubble: mk('kRubbleM', rubble),
    cobble: mk('kCobbleM', cobble, .08, 30), rock: mk('kRockM', rock, .05), thatch: mk('kThatchM', thatch, 0), iron: mk('kIronM', null, .5, 48), dark: (() => { const m = mk('kDarkM', null, 0); m.disableLighting = false; return m; })(),
    glow: (() => { const m = mk('kGlowM', null, 0); m.emissiveColor = new C3(1, .7, .35); m.disableLighting = true; return m; })(),
    cloth: mk('kClothM', null, 0),
    textures: { plaster, tiles, planks, ashlar, rubble, cobble, rock, thatch } };
}
