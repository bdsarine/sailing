---
name: map-review
description: Independently review a raid map in bdsarine/sailing against the user's reference paintings, period accuracy, gameplay safety and performance, using headless screenshots; report ranked findings. Use after a map or land/town change, or when asked to review the map.
---

# Map review

1. Make sure the dev server runs (port 5199) and shoot all views with perf:
   `tools/map/shoot.sh /tmp/shots/review all --wait=30 --window-size=1280,720 --perf --perfs=40`
   (views: overview, town, waterfront, street, church, fort, castle, headland, cliffs_w, cove, bridge, trailbridge,
   beach, crag; custom `x,y,z:alpha,beta,radius`). Pair with the before set: `python3 tools/map/pair.py`.
2. Look at every picture next to the references. For each view ask:
   - Does it read at game distance (60–200 m) as the thing it should be: cliff, cave, beach, surf, fort, church, dock?
   - Colours and materials: warm plaster and red tile, pale limestone, turquoise over sand, green hills with rock.
   - Anything floating, sinking, z-fighting, stretched, repeating obviously, or cut off at a map edge?
   - Period (c. 1715 Spanish Caribbean): no anachronisms.
3. Gameplay: gameplay BUILDINGS/FORTS/COVE/QUAY/TRAIL/ROAD unchanged; landing beach clear; men walk on bridges and the
   quay; forts still fire and strike their flags; no page errors in the shot log; `npx tsc --noEmit` clean.
4. Performance: compare `stats.json` with the before set (draw calls per frame, active triangles, meshes, materials;
   the software frame time is noisy, measure old and new alone and back to back).
5. Report findings ranked by how much they hurt the look or the game, each with the view, what's wrong, and a concrete
   fix in the owning file. Keep it under 400 words.
