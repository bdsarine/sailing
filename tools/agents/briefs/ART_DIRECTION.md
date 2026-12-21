# Raid map: art direction (Stage 0)

Living version: https://claude.ai/artifact/3x9MqHmkzZQTydXkZQYpWJ. This file is the copy agents read.

## The look
A lived-in Spanish Caribbean port of the 1650s, painted with the same warm realism as the ships and sea
(van de Velde / Backhuysen): a natural bay, a dense hand-built town packed down to the water, weathered
plaster and tile, palms and jungle on hills fading into haze. Seen mostly from the raid camera, 40-150 m up,
so shoreline, roofscape and waterfront carry the picture.

Faults to fix: too flat, too cartoonish, too boxy (coarse 3 m height grid, sharp unbevelled boxes on a wide
grid, low-poly blob trees, flat light).

## Rules from the references
- Shoreline is the composition: design the bay first; the waterfront is the hero; water colour from real depth.
- Roofscape: many small varied roofs (tile + weathered shingle), chimneys; 3-4 landmarks break the skyline.
- Weathering everywhere: flaking plaster showing stone, grime under sills, damp band at wall feet, worn steps.
  Ornament only on landmarks.
- Light and air: warm sun, cool shade, contact shading, hills in 2-3 haze layers; night lit by lanterns/windows.
- Life: busy waterfront and plaza (crowds, carts, awnings, barrels, boats, smoke).
- Never: identical houses on a regular grid; pure greens; uniform reds; surfaces without variation.

## Palette (lit, midday, before haze)
| Surface | Colour | Notes |
| --- | --- | --- |
| Lime plaster | #E8DFCC, ochre #D2A86A, salmon #D08F72, blue-grey #9AA7AD | mottled, flaking, damp band 0.5 m |
| Roof tile | #A9583A to #C08766 | barrel tiles, uneven courses, darker troughs, lichen on north faces |
| Shingle / thatch | #8C8478 / #B59A68 | huts, sheds, poor edge of town |
| Stone | #C9BBA0 | ashlar on church, forts, quay; rubble elsewhere |
| Timber | #6E5E4E | salt-bleached on the waterfront |
| Sand dry / wet | #E3D3AE / #A8977A | wind ripples; wet sheen |
| Earth tracks | #8E6A4C | rutted, paler down the middle |
| Grass / scrub | #7A8450 to #A39A62 | patchy, bare earth between |
| Jungle | #3E5A36, sunlit #6F8A4A | layered masses, palms lighter/yellower |
| Shallows to deep | #6FC3C0 to #1E4E6E | sand visible under shallows |

## Scale
- Streets: main 6-8 m, side 3-5 m, alleys 1.5-2.5 m. The core is a right-angled grid round the plaza (the 1573 Spanish
  town-planning ordinances; Stage 3 keeps it): cobbled core, dirt lanes in the newer blocks at its edge, which are only partly
  built up (garden plots, yards, fruit trees), then huts along the lanes, road and trail. The town rises ~8 m from the water.
  Anywhere squads go: at least 3 m.
- Plaza ~40 x 50 m: church, governor's house opposite, arcades on a third side.
- Lots 6-10 m frontage, 12-25 m deep, back courtyard or wall.
- Houses 1-3 storeys of 3.2-3.8 m; walls 0.5-0.8 m; eaves 0.4-0.9 m; roof pitch 18-30 deg.
- Church tower 25-30 m; watch/bell tower 18-22 m; forts low and wide.
- Wharves 3-6 m wide on piles 2-3 m apart, 30-80 m long, at least four.
- Bay mouth ~300 m with an ~80 m channel through the reef; inner basin ~450 m long, 450-530 m wide; anchorage 6-9 m deep; shallows 10-80 m, varying.
- Hills 60-180 m, spurs to the shore, < 35 deg except cliffs.
- Ground resolution 1 m near town/landing/paths, 2-4 m elsewhere.

## Light (raid map only; naval presets untouched)
- Day: warm white sun 40-50 deg from the sea side; soft shadows; blue-grey sky light in shade; contact shading.
- Dusk: copper sun 8-12 deg; violet shade; first lanterns.
- Night: weak cool moon; lantern pools, lit windows, reflections; thin mist on water.
- Post: warm highlights / teal-grey shadows, bloom on lanterns only, no heavy vignette.

## New bay layout (proposed, needs approval)
Sea to the north (negative z). Two headlands guard a reef with one deep channel; castle on the west headland,
battery on the east, crossing fire over the channel. Town wraps the inner south shore, streets run downhill to
the quay (wharves on piles), plaza at its centre. Landing beach in a cove west of the bay, outside the forts'
arcs, sloop anchored off it; trail inland to town. River with mangroves and a sandbar enters from the east.
Jungle hills ring the bay. Gameplay anchors keep their roles: LANDING, sloop, TRAIL, QUAY, castle/forts, town.

## Review cameras (tools/map/shoot.py review --full; top-down check: node tools/map/topo.mjs)
Full lighting, SSAO on, compared with the previous stage and the matching reference:
1. Bay overview: 450-550 m out over the mouth, 35 deg down.
2. Raid view: the game camera at raid start (~190 m, beta .9) over the landing toward town.
3. Waterfront: 40 m off the wharves, along the quay, 20 deg down.
4. Plaza: plaza corner with the church, 25 m, 15 deg down.
5. Landing beach: behind the beach, palms in front, 20 m, 15 deg down.
6. Hills: from the jungle slope over town to the bay, 80 m, 25 deg down.

## Budgets (raid view + bay overview)
Triangles <= 1.5 M (round 1: 1.9 M); draw calls <= 300 (round 1: 377); land download <= 10 MB compressed;
smooth on the target Mac every stage.

## Decisions
- Spanish colonial town (an English/Dutch port can be a later map).
- Buildings: code-built kit (kit/buildings.ts: eaves and rafters, sagging barrel-tile roofs, deep openings, sills and rain
  stains, rejas, balconies, galleries, plaza arcade) with ambientCG photo materials (tools/map/textures_town_acg.py).
  Blender is not available in the workspace (its Python module needs Python 3.11), so the Blender kit route was dropped.
- Greybox first: bay and town layout judged from the raid camera and playtested before textures.
- Round 1 (PR #51) reused as raw material (ground textures, plant generator, triangle savings); not merged.
- Optional, needs the user to allow the domains: CC0 scans from polyhaven.com / ambientcg.com.
- Plants (Stage 6): built in code (src/land/kit/trees.ts) from one alpha-cut atlas painted from photographed leaves
  (ambientCG LeafSet009, Bark007, Bark004; tools/map/foliage_atlas.py). Broadleaf trees in four kinds (round, spreading,
  emergent silk-cotton, small fruit tree) as bark tubes carrying leaf-spray cards with normals bent out of the crown;
  coconut palms with curved trunks and V-folded arching fronds; undergrowth fans, bushes, mangrove on prop roots, grass.
  Three detail levels each; shaders compiled while the raid loads. The Quaternius low-poly pack (plants.glb) is gone.
