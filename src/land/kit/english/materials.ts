// @ts-nocheck
// An English town's materials: the kit's own (materials.ts), with brick for the rubble, lapped boards and limewash for the plaster, wood
// shingles and flat tiles for the barrel tiles, and leaded glass for whatever is dark (tools/map/textures_english.py draws them). The
// slots and their names stay the same, so that everything that takes a Spanish town takes this one.
import { B, C3 } from '../../../game/core';
import { kitMaterials } from '../materials';

export function englishMaterials(scene) {
  const m = kitMaterials(scene, { plaster: 'en_wall', tiles: 'en_roof', rubble: 'en_brick' }), g = new B.Texture('./textures/land/town_en_glass.webp', scene);
  g.wrapU = g.wrapV = B.Texture.CLAMP_ADDRESSMODE; g.anisotropicFilteringLevel = 4; m.dark.diffuseTexture = g; m.dark.specularColor = new C3(.16, .17, .18); m.dark.specularPower = 40; return m; }
