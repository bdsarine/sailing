---
name: map-build-orchestrator
description: Orchestrate a team of agents to build or overhaul a land map (coast, terrain, town, forts, vegetation) for the raid mode of the pirate game repo bdsarine/sailing, iterating on headless screenshots against reference paintings until it looks right. Use when asked to make a new map, a new town or island, or a big visual pass on land and buildings.
---

# Map build orchestrator

Builds or improves a raid map with parallel agents, each owning one part, in rounds of change → screenshot → compare
with the references → refine. The kit it uses lives in `src/land/kit/` (see the `map-terrain` and `map-buildings`
skills); review uses `map-review`. The shared brief template is `tools/agents/briefs/MAP_BRIEF.md`.

## 1. Set up (you, before any agent)

1. Read the map data (`src/land/terrain.ts`) and scene (`src/land/view.ts`); note which BUILDINGS, FORTS, COVE, QUAY,
   TRAIL and ROAD are gameplay (sim.ts, nav.ts, boats.ts use them) and must not move.
2. Collect the reference images (the user's uploads). Look at each and write down style, layout and mood in the brief;
   never copy logos, watermarks or text from them.
3. Install packages only with the user's yes (`npm ci`). Headless rendering: Electron with SwiftShader, installed outside
   the repo (`npm install electron` in `/home/claude/tools`, then `node node_modules/electron/install.js`). Playwright's
   browser download is blocked in this environment.
4. Start one dev server: `npx vite --port 5199 --host 127.0.0.1`. For "before" shots, add a git worktree of main on
   port 5198 with the same `window.__land` hook (land.ts) and copy `tools/map/shoot.cjs` into it.
5. Shoot the before set: `tools/map/shoot.cjs` (wrapper below) with `--perf`. Keep it: perf and pictures are compared
   against it at the end.

```
#!/bin/bash   # tools/map/shoot.sh OUT VIEWS [opts]
unset NODE_OPTIONS; cd ${REPO:-/home/claude/sailing}
exec timeout ${TMO:-900} /home/claude/tools/node_modules/.bin/electron --no-sandbox --ozone-platform=headless \
  tools/map/shoot.cjs "$@" 2>&1 | grep --line-buffered -v "dbus\|NODE_OPTION\|Fontconfig"
```
Always pass `--window-size=1280,720`. A full 14-view run takes about 4 minutes on 4 cores; run at most two at once.

## 2. First pass (you)

Write the map data first (coast features, river, bridges, streets, piers) and wire the kit into the scene, so every
agent starts from a scene that renders. Render all views and write down what's wrong, view by view.

## 3. Rounds with agents

Spawn three agents in parallel (Agent tool, background), each with the brief, its own files, the others' files to
leave alone, your findings for its area, and the views to shoot:

| Agent | Owns |
| --- | --- |
| coast-terrain | kit/coast.ts, kit/rocks.ts, terrain heights/cliffs/crags/river, ground colours and rock scatter in view.ts |
| town-streets | kit/buildings.ts except fort(), kit/materials.ts, visual-only `row` buildings in terrain.ts |
| forts-trees | fort() and its helpers, POSTS (stationed soldiers) and the plants section of view.ts, kit/sway.ts |

Rules in every prompt: small exact edits to shared files after re-reading, no commits/pushes/installs, no posting to
the user, `npx tsc --noEmit` clean, empty error list from the shot tool, report under 300 words with paths and triangle
counts. Agents' saves reload the page for everyone: tell them to use `--wait=60` or more while others are editing.

Then run `map-review` on the whole map, fix or hand out the top findings, and repeat until a round finds nothing big.

## 4. Deliver

Commit on a feature branch, push, open a draft PR against main with a before/after table of pictures (put the pictures
in the project files, not the repo), the perf table (median frame in software rendering is noisy: measure old and new
alone, back to back, with `--perf --perfs=40`; draw calls per frame and active triangles are the reliable numbers), and
what still falls short. Subscribe to the PR's activity.

## Pitfalls learned

- The ground mesh is a 2.9 m heightfield: anything sharper (cliff faces, cave mouths) must be its own mesh, and the
  ground must stay below/behind it or it covers the face (terrain keeps sea floor in front of CLIFF_SET).
- Transparent water layers: WebGL water has alphaIndex 0; shallows/surf/swash need higher alphaIndex or they vanish.
- `plants.glb` vertex colours go through a gamma step in view.ts; check trunk colours after any change.
- Camera moves are smoothed and software frames take seconds: the shot tool waits for 3 rendered frames per view.
- sim.ts sends townsfolk out of every `kind: 'house'` and picks militia homes by the name 'Casa': filler houses use
  `kind: 'row'`, loot 0.
