# Man-of-war: shared brief for every agent (read fully before starting)

## The game
Repo: /home/claude/sailing (Babylon.js 9, Vite, TypeScript with `// @ts-nocheck` files). A historically grounded
Golden-Age-of-Piracy naval game that starts in 1650. Existing ships: Bermuda sloop and a 16-gun brigantine,
both built procedurally in Blender (`tools/blender/build_sloop.py`, bpy 5.3 in `/home/claude/bvenv/bin/python`) and
exported to `public/models/*.glb`, which `src/game/model.ts` loads and swaps in for placeholder geometry.

We are adding a **man-of-war**: a two-decked third rate of about 1660, 58 guns, ship-rigged (fore and main: course,
topsail, topgallant; mizzen: lateen + mizzen topsail; bowsprit with spritsail and sprit topsail; NO jib, NO staysails,
NO steering wheel (whipstaff era), NO Nelson chequer, NO copper sheathing). Open stern galleries / gilded carved stern,
quarter galleries, beakhead with a gilded lion figurehead, round tops, deep topsails, carved/gilded wreaths around the
upper-tier ports, natural/ochre varnished topsides, black wales, blue-and-red friezes with gilt, red inside the gunports
and on the bulwark insides, tallow-white below the waterline.

## What the user prefers (follow this; it is how they judge the work)
- **Historically accurate, era-correct** (1650-1670). When unsure, choose the period-correct option and note it.
- **Painterly realism**, like Willem van de Velde / 17th-century marine paintings and the film stills they gave.
  Texture, variable and accurate colouring, weathering; "think how a painter would shade cloth and wood".
- Sails: full, rounded, billowing with wind; cloth movement; **no seams/stripes on sails**.
- **Subtle effects**, nothing gaudy or cartoonish. Gilding should read as worn gold leaf, not chrome.
- **Do not change the scene lighting** (presets in lighting.ts/light.ts). Material-level tweaks only.
- **Performance matters**: the user hit freezes before. No main-thread stalls (no per-pixel JS loops at runtime),
  keep draw calls and triangles sensible, 10 ships can be on screen in a fleet action.
- Reference images (Read them): /mnt/user-data/uploads/143b05be-image.png (anatomy cutaway, LATER era: use for part
  names, NOT for paint), /mnt/user-data/uploads/61ebaa02-image.png (the closest period: gilded stern, lateen mizzen, red
  ensign, pale sails), /mnt/user-data/uploads/2fcca295-image.png (watercolour: rigging density, stern). Older references
  from this project (paintings and film stills of sails, smoke, hulls) are the other images in /mnt/user-data/uploads/.

## The contract (do not break it)
- **`src/game/manofwar.json` is the single source of truth** for hull lines, deck heights, gun ports, masts, yards,
  sail corners, flag, hit boxes. Game coordinates in metres: x starboard, y up (waterline y = 0), z toward the bow.
  Tables are piecewise-linear [z, value], clamped. `src/game/hulls.ts` (MANOFWAR, lerpTable, C.sideX) reads it.
  Topside surface: for y >= maxBreadthY (2.0), `x(z,y) = plan(z) - (plan(z) - railHW(z)) * min(1,(y-2.0)/max(.5, rail(z)-2.0))^1.4`.
  Only the hull-model agent (and the lead) may edit the JSON; if you change a number say so in your report.
- Blender scripts write GAME coordinates mapped by `G(p) = (-x, -z, y)` (see build_sloop.py), so glTF lands exactly in
  game space.
- **glb object (part) names** directly under the root, used by model.ts:
  `hull, wales, upperworks, stern, decor, deck_fittings, rudder, masts` (static: all masts, tops, crosstrees,
  bowsprit, sprit topmast, the two sprit yards), `yard_fore` (its 3 yards), `yard_main` (3 yards), `yard_mizzen`
  (lateen yard + mizzen topsail yard), `guns_S`, `guns_P` (ALL guns of a side merged, barrels + carriages, object
  origin at (0,0,0) in game space so recoil is a pure x shift), plus an empty `flag_mast_head`.
  Yards are rigged on pivots at each mast (z = mast z): the game swings yard_fore / yard_main / yard_mizzen about the
  vertical axis through their mast for bracing. Yards hang 0.6 m forward of their mast.
- **Material names** (model.ts LOOK maps them; keep exactly): `hull_side` (topsides; textured; UV u = z/4, v = y/12),
  `hull_black` (wales, tarred), `hull_bottom` (tallow below the waterline), `hull_inner` (inside of bulwarks: red ochre),
  `deck`, `wood`, `spar`, `iron`, `dark` (rope, port interiors), `gilt` (gold-leaf carving), `frieze` (painted frieze
  panels, tintable per ship), `port_red` (port linings, inside of lids), `glass` (stern/gallery windows).
- Budgets for manofwar.glb: <= 160k triangles total, <= ~16 parts, textures <= 2048 px, file <= ~12 MB.

## Rules for working side by side (several agents share ONE working tree)
- Edit ONLY the files your task owns. Never run git checkout/stash/reset/commit/push/branch; the lead commits.
- Dev server: http://localhost:5173 (started from /home/claude/sailing with `nohup npx vite --port 5173 &`; if it is
  down, start it that way, don't start a second one). Game test hooks: `window.__game` (DEV) exposes B, scene, P, P2,
  E1..E6, SHIPS, setView, world, shots, hitShip. `?mow` (or `?ship=manofwar`) makes YOUR ship (P) the man-of-war.
  `?webgl` uses WebGL in headless Chrome. Headless runs ~1.5 fps on swiftshader: keep runs few and short.
- Look tool: `python3 /home/claude/mow/look.py TAG [QUERY] [SHIP] [WAIT_S]` → /home/claude/mow/shots/TAG_*.png
  (set SHOTS=broad,stern ... to choose views). Read the PNGs to see the result. ALWAYS look at your work.
- `cd /home/claude/sailing && npx tsc --noEmit` must stay clean.
- The machine has 2 CPU cores and no GPU, shared by all agents: prefer short Blender renders (Cycles/Workbench, low
  res, few samples), avoid long loops, use `timeout`.
- Put scratch files in /home/claude/mow/<your-agent-name>/, not in the repo.
- Finish with a short report: files changed, what you verified (with screenshot paths), open issues.
