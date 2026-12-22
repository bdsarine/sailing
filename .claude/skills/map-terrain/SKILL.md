---
name: map-terrain
description: Build coastlines, cliffs, sea caves, crags, hills, beaches with realistic sand, rolling surf, turquoise shallows, rivers, rocks and swaying trees for a raid map in bdsarine/sailing, using the map kit in src/land/kit (coast.ts, rocks.ts, sway.ts) and the data in src/land/terrain.ts. Use when making or changing the land of a map.
---

# Map terrain

The land is data in `src/land/terrain.ts` plus generators in `src/land/kit/`. A new map gets its terrain by describing
it; the generators do the rest. Axes: x east, z south, y up, water at y = 0, metres.

## The data

| Export | What it is |
| --- | --- |
| `COAST` (and `SHORES`) | Shore polylines, land on one side; `coastD(x,z)` is the signed distance (+ on land). |
| `HILLS` | Ellipses `{x,z,rx,rz,h}` added to the ground. |
| `CLIFFS` | `{ line: coastLine(i0, i1), h: [heights along it], taper, caves: [{ at, w, h }], forms: [[metres along, 'prow'|'cove'|'gully'|'slope'|'steps'|'slump'|'shelf'|'shoulder'|'wall', half width, strength]] }`; coast indices may be fractions. |
| `CRAGS` | Rock faces on hillsides `{x,z,w,h,cave?}`; they face downhill. |
| `RIVER` | `{ pts, w, w1 }` from source to mouth; the bed never rises downstream (`bedAt`, `riverAt`). |
| `BRIDGES` | `{ kind: 'stone'|'wood', x, z, ang, len, w }` where a road or trail crosses the river; `bridgeDeck` lifts men onto it. |
| `KIND` | Ground kinds for colour, plants and walking pace: sea, beach, open, jungle, mangrove, town, track, river, rock. |

## The generators

- Cliffs are one shared shape used by everything round them. `cliffShape.ts` (`cliffPlan`, `planAt`, `faceOut`): where the
  rock's foot and brink stand each metre along, from the cliff's `forms` list or a seeded one; `cliffFace.ts`: the rock
  (beds, joints, blocks, colours); `cliffRock.ts`: its material; `brink.ts` and `cliffPlants.ts`: the clifftop's edge and
  what grows there; `cliffFoot.ts`: fallen rock, stacks, surf strength; `cragFace.ts`: rock faces inland. The brink holds
  still near forts (`calm`). `inCliff(x, z)` (terrain.ts) tells nav where the rock is: nobody walks or rows there.
  After changing cliffs run `node tools/map/check-cliffs.mjs`.
- `buildCoast(scene, MAP, mats)` (coast.ts): the cliffs, sea caves, crags, a depth-coloured shallows sheet, rolling surf
  crests, swash and a sand overlay (dry/damp/wet bands, wrack line, ripples), cliff-foot foam and spray, river water.
  Call `coast.update(t)` each frame (texture offsets only; no per-vertex work).
- `scatterRocks(scene, name, spots, opts)` (rocks.ts): faceted procedural boulders as thin instances, 6 shapes.
- `addSway(material, { bend, flutter, freq, base })` (sway.ts): wind for any plant material (GLSL and WGSL, hook
  `CUSTOM_VERTEX_UPDATE_WORLDPOS`); `setSwayTime(t)` once a frame. Use `base` for crowns whose origin is in the crown.
- Ground colour lives in view.ts (search "the land"): by kind, with sand bands near the water and rock only on steep slopes.

## Recipe for a new map

1. Draw the coast (a sketch in pixels through `W2` works), hills and town box. Render the overview.
2. Pick headlands for cliffs (heights 6–30 m, taper 25–35 m, caves where the face is tall), keep landing beaches clear.
3. Add a river from the hills to the sea with bridges where tracks cross; crags on the big hills.
4. Shoot `overview, headland, cliffs_w, cove, beach, crag, bridge` and compare with the references (`map-review`).

## Pitfalls

- Cliff faces stand CLIFF_SET (2.6 m) inland; the ground in front is sea floor so it can't cover the face. Caves can't
  go deeper than the face because the ground's slope is behind it: fake depth with darkness and a rim.
- Transparent layers need alphaIndex above the WebGL water's 0.
- Test both WebGL (`?webgl`) and, when a GPU browser is available, WebGPU; shaders added to materials need both languages.
- Keep it cheap: a handful of meshes for the whole coast; rocks and plants as thin instances.
