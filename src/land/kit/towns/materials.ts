// @ts-nocheck
// The later towns' materials: the kit's own (kit/materials.ts) with other pictures in the same slots, drawn by tools/map/textures_towns.py. Tortuga
// and Nassau share theirs (reeds and daub, palm thatch, wood shingles); Willemstad has small brick and lime, and pantiles.
// english/parts.ts STUFF says which band of which picture each stuff is.
import { B, C3 } from '../../../game/core';
import { kitMaterials } from '../materials';

/** Huts of stakes, daub and leaf; the shingles are the English town's. */
export const islandMaterials = scene => kitMaterials(scene, { plaster: 'is_wall', tiles: 'en_roof', thatch: 'is_thatch' });
/** Lime-washed walls, small yellow brick, red pantiles; the leaded glass is the English town's. */
export function dutchMaterials(scene) { const m = kitMaterials(scene, { plaster: 'nl_wall', tiles: 'nl_roof' }), g = new B.Texture('./textures/land/town_en_glass.webp', scene);
  g.wrapU = g.wrapV = B.Texture.CLAMP_ADDRESSMODE; g.anisotropicFilteringLevel = 4; m.dark.diffuseTexture = g; m.dark.specularColor = new C3(.16, .17, .18); m.dark.specularPower = 40; return m; }
