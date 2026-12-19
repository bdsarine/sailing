---
name: map-buildings
description: Build detailed towns for a raid map in bdsarine/sailing: plastered houses with tiled roofs and balconies, packed town blocks, a baroque church with belfry and dome, star forts with bastions, cannons and stationed soldiers, docks and quays, cobbled main streets with props, and stone or timber bridges, using src/land/kit/buildings.ts. Use when adding or changing buildings, forts or streets on a map.
---

# Map buildings

`buildTown(scene, MAP, mats)` in `src/land/kit/buildings.ts` turns the map's building data into about a dozen meshes,
one per material (plaster, tiles, wood, stone, rubble, cobble, thatch, iron, dark, glow, cloth). Geometry comes from
`kit/mesh.ts` primitives appended to batches; textures from `kit/materials.ts` (UVs in metres).

## Data it reads (terrain.ts)

- `BUILDINGS`: gameplay buildings `{ name, kind, x, z, w, d, h, door, loot, search }`. Kinds: house, hut, warehouse,
  customs, governor, church, fort, and `row` (visual-only attached houses, loot 0: they block movement but can't be
  raided and don't spawn townsfolk). Two-storey houses (h ≥ 6) get string courses, tall windows and balconies.
- `FORTS` (kind fort, with `guns`, `range`, `garrison`), `STREETS` (`main: true` gets lanterns, stalls, carts),
  `PLAZA`, `QUAY` (the deck men walk), `PIERS`, `SEAWALL`, `BRIDGES`.

## What it returns

`{ meshes, casters, posts, flags, towers, patios, tris }`:
- `posts`: where soldiers stand in the forts (gunners by guns, sentries in the bastions, gate guards, officers).
  view.ts draws them with the game's figures (`FIG.putPose`) in drawPeople, idling, and drops them when the fort falls.
- `flags`: fort flag positions (view.ts adds poles and cloth that strike when silenced).
- `towers.church`: the bell tower's box, used for picking the church.

## Making a new town

1. Lay out blocks round a plaza (Laws of the Indies grid works for Spanish towns): church facing the plaza, governor
   and cabildo on it, customs and warehouses by the water, houses in the blocks, huts at the edge.
2. Add gameplay buildings first, then fill blocks with `row` houses leaving a lane in front of every gameplay door.
3. Forts: square trace w × d; the generator adds arrowhead bastions, battered walls with a cordon, embrasures and
   guns on the seaward faces (sea test 40–80 m out), a gate on the `door` side, courtyard, barracks, magazine, ramp.
   On uneven ground the walls step down to the ground; flatten the site in terrain if the step is large.
4. Streets: list centrelines and widths; the main street to the waterfront gets the props.
5. Shoot `town, waterfront, street, church, fort, castle, bridge` and review (`map-review`).

## Cost

Whole town about 150k triangles in 11 meshes (Dec 2026). Prefer adding to an existing batch over new meshes or
materials; props repeated hundreds of times belong in thin instances.
