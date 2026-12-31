// @ts-nocheck
// The kit's materials: plaster, roof tiles, planks, cut stone, rubble, cobbles and thatch from generated colour + normal maps
// (tools/map/textures_town.py), and rock from a small procedural texture; StandardMaterials with vertex colours (the
// colour textures for stone, tile, wood and thatch carry their own colour; plaster is near white, tinted by the house).
import { B, C3, useGPU } from '../../game/core';
import { n3, fbm3 } from './rocks';

const drawn = {};   // (each is drawn once: the island seen from the sea and the raid use the same)
function tex(scene, name, N, draw, scale) { const t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), had = drawn[name], im = drawn[name] ||= g.createImageData(N, N);
  if (!had) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = Math.max(0, Math.min(255, draw(i / N, j / N, i, j) * 255)), k = (j * N + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
  g.putImageData(im, 0, 0); t.update(); t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; t.uScale = t.vScale = 1 / scale; t.anisotropicFilteringLevel = 4; return t; }
// tileable value noise: the lattice wraps every f cells
function wrapN(x, y, f, s) { const L = (p, q, t) => p + (q - p) * t, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (i, j) => n3(((i % f) + f) % f + .5, ((j % f) + f) % f + .5, s * 7.1);
  return L(L(h(ix, iy), h(ix + 1, iy), u), L(h(ix, iy + 1), h(ix + 1, iy + 1), u), v); }
const fbmT = (u, v, f, o = 4, s = 0) => { let r = 0, a = .5; for (let i = 0; i < o; i++) { r += a * wrapN(u * f, v * f, f, s + i); a *= .5; f *= 2; } return r; };

// the town's materials load generated colour + normal maps (tools/map/textures_town.py -> public/textures/land/town_*.webp).
// u/v scale: how many texture tiles one uv unit spans (the geometry's uvs are metres / ts; see the notes by each).
function img(scene, name, scale, level) { const base = './textures/land/town_' + name;
  const c = new B.Texture(base + '.webp', scene), n = new B.Texture(base + '_n.webp', scene);
  for (const t of [c, n]) { t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; t.uScale = t.vScale = scale; t.anisotropicFilteringLevel = 8; }
  n.level = level; return [c, n]; }

/** other: pictures to put in place of the Spanish town's own ({ plaster, tiles, rubble, thatch: names of town_*.webp }): english/materials.ts, towns/materials.ts. */
export function kitMaterials(scene, other: any = {}) {
  const mk = (name, t, spec = .04, power = 16) => { const m = new B.StandardMaterial(name, scene); if (t) { m.diffuseTexture = t[0] || t; if (t[1] && !useGPU) m.bumpTexture = t[1]; }   // (no relief map under WebGPU: with vertex colour, uvs and shadows it passes the limit on what a vertex can hand the fragment shader, and the device is lost when such a building comes into view)
    m.specularColor = new C3(spec, spec, spec); m.specularPower = power;
    m.backFaceCulling = false; m.twoSidedLighting = false; return m; };
  // lime plaster: house walls carry uvs u = metres / 6 and v = 0 at the ground .. 1 at the eaves (damp foot, streaked top);
  // other plaster is put in the texture's clean middle band (buildings.ts midUV)
  const plaster = img(scene, other.plaster || 'plaster', 1, .35);
  const tiles = img(scene, other.tiles || 'tiles', other.tiles ? 1 : .5, .9);        // roofs: uvs metres / 1.2, the texture 2.4 m
  const planks = img(scene, 'planks', 1, .6);       // wood: uvs metres / 2 (boards), / 1 on posts
  const ashlar = img(scene, 'ashlar', 1, .7);       // cut stone: uvs metres / 3, the texture 3 m
  const rubble = img(scene, other.rubble || 'rubble', 1, .8);       // rubble: uvs metres / 2.5
  const cobble = img(scene, 'cobble', 1 / 6, .8);   // the streets' uvs are metres; the texture 6 m (a scan: stones 10-25 cm)
  const thatch = img(scene, other.thatch || 'thatch', 1, .7);       // uvs metres / 1.5
  // rock: strata and fractures; 6 m tile (rocks.ts and the ground use it; still drawn here)
  const rock = tex(scene, 'kRock', 256, (u, v) => { const st = Math.sin((v * 9 + fbmT(u, v, 4, 3, 12) * 2.2) * Math.PI * 2) * .08, fr = Math.abs(wrapN(u * 12, v * 3, 12, 13) - .5) < .03 ? .7 : 1;
    return (.7 + .3 * fbmT(u, v, 8, 5, 14) + st) * fr; }, 6);
  return {
    plaster: mk('kPlasterM', plaster, .02), tiles: mk('kTilesM', tiles, .06, 20), wood: mk('kWoodM', planks, .03), stone: mk('kStoneM', ashlar, .04), rubble: mk('kRubbleM', rubble, .03),
    cobble: mk('kCobbleM', cobble, .08, 30), rock: mk('kRockM', rock, .05), thatch: mk('kThatchM', thatch, 0), iron: mk('kIronM', null, .5, 48), dark: (() => { const m = mk('kDarkM', null, 0); m.disableLighting = false; return m; })(),
    glow: (() => { const m = mk('kGlowM', null, 0); m.emissiveColor = new C3(1, .7, .35); m.disableLighting = true; return m; })(),
    cloth: mk('kClothM', null, 0),
    textures: { plaster: plaster[0], tiles: tiles[0], planks: planks[0], ashlar: ashlar[0], rubble: rubble[0], cobble: cobble[0], rock, thatch: thatch[0] } };
}
