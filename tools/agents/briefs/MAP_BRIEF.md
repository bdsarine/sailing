# Map building brief: land, coast and towns for the raid map

Shared brief for every agent working on the raid map's land and buildings (the `map-*` skills point here).

## The goal

Brett wants the raid map to look like his reference paintings of Caribbean pirate ports, c. 1715:

1. **Painted pirate port** (main reference): a stone bell tower with arched belfry and a tiled pyramid roof; plastered
   two-storey houses in cream, ochre and salmon with red barrel-tile hip roofs and wooden balconies; palms; a stone quay
   with steps; wooden docks with posts and thick rope rails; a hilly green backdrop with bare rocky crags; turquoise water.
2. **Night harbour**: a stone arch bridge, stone steps down to the water, lanterns, barrels and baskets on the quay.
3. **Busy colonial harbour from above**: many wharves on piles reaching into the harbour, packed town blocks of tiled and
   slate roofs, market awnings on the waterfront, a church dome and towers, a long beach and hills beyond.
4. **Old engraving of a walled port**: a round watch tower on rocks, church spires, a dense town climbing a hill.
5. **Tavern street on the waterfront**: two-storey timber balconies on carved posts, lanterns, barrels, cobbles.
6. **Colonial port town**: a cobbled main street running down to the docks, carts and crates, stone retaining wall,
   pier on posts.

Use their style, layout and mood only. Never copy watermarks, logos or text from them. The images are at
`/mnt/user-data/uploads/7aca2444-ref-1.png`, `07cb97f2-ref-2.png`, `fc30496f-ref-3.png`, `0fc82bd8-ref-4.png`,
`c1775a9b-ref-5.png`, `b00840c5-ref-6.png` (also copied under `/mnt/project-files/uploads/hearth/`).

Asked for: caves, bridges, cliffs, hills, coastlines, rocks, realistic sand and waves, moving trees with leaves, detailed
forts with soldiers and cannons stationed in them, detailed churches, docks, main streets.

## How the map is built

- `src/land/terrain.ts`: the map's data and ground. COAST (shore polyline), HILLS, BUILDINGS (gameplay: loot, doors,
  footprints that block movement), FORTS, and the coast-feature data: CLIFFS (by coast index range, heights, sea caves),
  CRAGS (rock faces on hillsides), RIVER, BRIDGES, STREETS, PIERS, SEAWALL. `hAt`, `coastD` (signed distance to shore,
  + on land), `kindAt` (0 sea, 1 beach, 2 open, 3 jungle, 4 mangrove, 5 town, 6 track, 7 river, 8 rock), `riverAt`,
  `bridgeDeck`, `cliffH`, `cliffHere`. World axes: x east, z south, sea to the north (negative z), y up, water at y = 0.
- `src/land/kit/`: the reusable map kit.
  - `mesh.ts`: batches and primitives (box, batter, cyl, rod, rope, hipRoof, gableRoof, pyramid, arch, disc). Normals are
    explicit and outward; kit materials have back-face culling off. One mesh per material: keep draw calls low.
  - `materials.ts`: procedural textures (plaster, tiles, planks, ashlar, rubble, cobble, rock, thatch). UVs are metres.
  - `coast.ts`: cliff faces, caves, crags, shallows, rolling surf, swash, cliff foam and spray, river water.
  - `rocks.ts`: procedural boulders and scatterRocks.
  - `sway.ts`: wind material plugin (GLSL + WGSL) for trees and leaves.
  - `buildings.ts`: houses, church, star forts (cannons + soldier posts), waterfront, streets and props, bridges.
- `src/land/view.ts`: the raid scene. Calls the kit, colours the ground (search "the land"), scatters plants and rocks,
  draws the stationed soldiers (POSTS) in drawPeople.

## Looking at it

The dev server runs on port 5199 (`npx vite --port 5199 --host 127.0.0.1` from the repo; check `curl -s 127.0.0.1:5199`
first, don't start a second). Screenshots, software rendered, about 4 minutes for all 14 views:

```
/home/claude/tools/shoot.sh OUT_DIR VIEW[;VIEW...] --wait=25 --window-size=1280,720 [--perf]
```

Views: overview, town, waterfront, street, church, fort, castle, headland, cliffs_w, cove, bridge, trailbridge, beach,
crag; or a custom `x,y,z:alpha,beta,radius` (ArcRotateCamera target and angles). `--perf` writes stats.json (median frame
ms in software rendering, triangles, meshes, materials). Before shots of main are in `/tmp/shots/old`.
`python3 /home/claude/tools/pair.py OLD NEW OUT` makes side-by-side pictures. Only one or two renders should run at once
(4 cores): shoot only the views your part needs.

## Rules

- Keep gameplay intact: don't move or resize gameplay BUILDINGS, FORTS, COVE, QUAY, TRAIL or ROAD. Buildings that men must
  not walk through must be in BUILDINGS (loot 0 makes them unraidable).
- Performance matters to Brett: merge static geometry by material, use thin instances for repeats, and report triangle and
  draw-call cost. Don't add per-frame work that scales with the town.
- Shared files: edit with small exact replacements (the Edit tool), re-reading the part first; other agents are editing
  other parts of the same files at the same time. Never rewrite a whole shared file.
- Don't commit, push, install packages or change settings. Don't post to the user.
- `npx tsc --noEmit` must stay clean, and the shots must show no page errors (the tool prints them).
