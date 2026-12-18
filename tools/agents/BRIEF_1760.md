# Ships of c.1760: shared brief for every agent (read fully before starting)

## The game
Repo: /home/claude/sailing, branch feature/1760-ships (Babylon.js 9, Vite, TypeScript files with `// @ts-nocheck`). A
historically grounded Golden-Age-of-Piracy naval game set in the Caribbean. Existing ships (DO NOT CHANGE THEM, their
files, numbers or models): the c.1715 Bermuda sloop and 16-gun brigantine (tools/blender/build_sloop.py, hulls.ts SLOOP /
BRIGANTINE) and the 1660 58-gun man-of-war (tools/blender/build_manofwar.py, mow_decor.py, textures_mow.py,
src/game/manofwar.json, src/game/rig.ts). The man-of-war is the reference build: read its brief, research and review in
tools/agents/ (BRIEF_manofwar.md, RESEARCH_manofwar.md, REVIEW_manofwar.md); its review's findings are mistakes NOT to repeat.

We are adding THREE ships from the next period of big naval change, c.1760 (Seven Years' War in the West Indies), about
45 years after the sloop and brigantine. Research: tools/agents/RESEARCH_1760.md (read your ship's section).
1. **Schooner** (`schooner`): a Marblehead-type topsail schooner, privateer fit, after HMS Chaleur. The Bermuda sloop's
   hull lines with new proportions (hulls.ts hullClass, as the brigantine), two raked masts, gaff fore- and mainsail, square
   fore topsail on a fore yard, fore staysail and jib, short jib-boom, TILLER, ten 4-pdrs + swivels, short raised quarterdeck.
2. **Frigate** (`frigate`): HMS Southampton (1757), 32 guns: 13x12-pdr a side on the single gun deck, 2+1 6-pdrs on the
   quarterdeck/forecastle barricades, unarmed berth deck with small sweep ports, round bow, closed stern with one tier of
   windows, small quarter galleries, open waist with gangways, hammock nettings, double wheel.
3. **74** (`seventyfour`): HMS Bellona (1760), 74 guns: 14x32 lower, 14x18 upper, 7x9 quarterdeck, 2x9 forecastle a side,
   round bow, stern with two tiers of lights and ONE open balcony (solid balustrade) at upper-deck level, two-stage quarter
   galleries with domed finials, three lanterns, open waist with gangways, hammock nettings, channels ABOVE the upper ports.

### Era rules for c.1760 (checklist; get these right)
- YES: steering wheel (frigate, 74; schooner has a tiller), jib-boom with jib and fore topmast staysail, spritsail under
  the bowsprit, sprit topsail under the jib-boom (74 only), lateen mizzen yard with the sail CUT OFF AT THE MAST (sail lies
  abaft the mast), mizzen topsail, courses/topsails/topgallants, round bow with curved head rails, catheads, crowned lion
  figurehead, tops rounded in front and flat behind, hammock nettings, gangways, channels above the upper-deck ports,
  red inside port lids and inboard bulwarks, white stuff (off-white tallow) below the waterline, restrained carving,
  painted friezes (blue with yellow-ochre/gilt trophies), natural varnished honey/ochre topsides with broad black wales,
  blue or black upper strakes. Topsails with 2-3 reef bands; courses 0-1; topgallants none.
- NO (anachronisms): copper sheathing (1761 trial, general 1779-81), carronades (1779), gaff spanker / driver boom, royals,
  flying jib-boom, beakhead bulkhead (that's the 1660 ship), sprit topmast, yellow-and-black "Nelson chequer", black port
  lids with ochre bands, iron hammock cranes, enclosed waist bulwarks, round stern, name boards on the stern, lavish gilt,
  1801 Union flag. Schooner: no wheel, no flying jib, no fore topgallant, no main topsail, no gaff topsails, no copper,
  no Baltimore-clipper extreme rake or flush deck.
- Flags: the user flies the JOLLY ROGER on their own ship (their choice; don't change it). Enemies keep their flags as
  the game sets them (Spanish: Burgundy cross). The long masthead pennant stays as rig.ts makes it.

## What the user prefers (follow this; it is how they judge the work)
- **Historically accurate, era-correct.** When unsure, choose the period-correct option and say so in your report.
- **Painterly realism**, like Willem van de Velde, Dominic Serres and Charles Brooking (the 1750s marine painters).
  Variable, accurate colour and weathering; "think how a painter would shade cloth and wood". Gilding reads as worn gold
  leaf, not chrome; carving restrained.
- Sails: full, rounded, billowing; cloth movement; **NO seams or stripes on sails** (reef bands only where period-correct).
- **Subtle effects**, nothing gaudy. **Do not change the scene lighting** (lighting.ts / light.ts presets): material-level
  tweaks only.
- **Performance**: no main-thread stalls (no per-pixel JS loops at runtime; the user hit freezes before), sensible draw
  calls; 10 ships can be on screen. Ropes never cast shadows (metadata.noShadow).

## The contract (do not break it)
- `src/game/frigate.json`, `src/game/seventyfour.json`, `src/game/schooner.json` are the single sources of truth (hull
  tables, deck heights, gun ports, masts, yards, sail corners, headsails, flag, hit boxes). Game coordinates in metres:
  x starboard, y up (waterline y = 0), z toward the bow; tables piecewise-linear [z, value], clamped. hulls.ts reads them:
  FRIGATE and SEVENTYFOUR via ratedClass (same table-driven hull and C.sideX tumblehome formula as MANOFWAR), SCHOONER via
  hullClass (the sloop's formulae, scaled; plus the raised quarterdeck qd).
- Only the lead edits the JSONs and hulls.ts. If you need a number changed, put it in your report (or message the lead).
- Blender writes GAME coordinates mapped by `G(p) = (-x, -z, y)` (see build_sloop.py / build_manofwar.py), so glTF lands
  exactly in game space.
- **glb parts for the frigate and the 74** (same scheme as manofwar.glb, read by model.ts): `hull, wales, upperworks, stern,
  decor, deck_fittings, rudder, masts` (static: lower masts, tops, topmasts, topgallant masts, bowsprit, jib-boom, the sprit
  yards), `yard_fore` (3 yards), `yard_main` (3), `yard_mizzen` (lateen + mizzen topsail yard + crossjack), `guns_S`, `guns_P`
  (all guns of a side merged, origin (0,0,0)), empty `flag_mast_head`. Yards hang 0.6 m forward of their mast.
- **glb parts for the schooner** (same scheme as sloop/brigantine glb, read by model.ts): `hull` and static parts as
  build_sloop.py names them, `boom`/`gaff` (main, under the main pivot), `fore_boom`/`fore_gaff` (under the fore pivot),
  `yard_fore` (fore yard + topsail yard under the top pivot), guns as build_sloop.py does them. The modeller lists the
  exact names in their report so the gameplay agent can map them.
- **Material names** (keep exactly; model.ts LOOK maps them): `hull_side` (topsides; textured; UV u = z/4, v = y/12),
  `hull_black`, `hull_bottom`, `hull_inner`, `deck`, `wood`, `spar`, `iron`, `dark`, `gilt`, `frieze`, `port_red`, `glass`,
  plus new `netting` (hammock nettings: canvas-covered rolls, buff/grey) and `blue` (blue upper strakes/upperworks).
- Budgets: frigate <= 110k triangles, 74 <= 170k, schooner <= 50k; <= ~16 parts; textures <= 2048 px; glb <= 12 MB (74),
  8 MB (frigate), 5 MB (schooner).

## Rules for working side by side (several agents share ONE working tree)
- Edit ONLY the files your task owns. Never run git checkout/stash/reset/commit/push/branch; the lead commits.
- **No browser on this machine** (Chrome can't be downloaded here), so there are NO in-game screenshots this time. Check
  your work instead with:
  - **Blender renders** of your part or of the exported glb re-imported into an empty scene (bpy 5.3 in
    `/home/claude/bvenv/bin/python`; Workbench or EEVEE render headless; Cycles CPU at 8-16 samples for a painterly look
    check; 960x540 or smaller). Render the views the user cares about: broadside, quarter, bow, stern, a close-up of the
    ports/head/stern. Save PNGs in /home/claude/era/<your-agent-name>/ and Read them. ALWAYS look at your work.
  - **Game code**: `cd /home/claude/sailing && npx tsc --noEmit` and `npx vite build --outDir /tmp/<you>-dist` must stay clean.
    The gameplay agent may write a Node smoke test with Babylon's NullEngine (in /home/claude/era/, not the repo).
  - Test hooks if anyone does get a browser later: `window.__game`; `?ship=schooner|frigate|seventyfour` (or `?schooner`,
    `?frigate`, `?74`) makes YOUR ship (P) that class; `?webgl`.
- Never overwrite another ship's files in public/models/ or models/ while testing: write test exports to your scratch folder
  until your build is ready, then write public/models/<kind>.glb and models/<kind>.blend.
- The machine has 4 CPU cores and no GPU, shared by up to 6 agents: short low-res renders, few samples; use `timeout`.
- The loading screen must dismiss (`#load` gets class `gone`). Never clone a DynamicTexture (it is never ready and hangs
  scene.executeWhenReady): draw into a new one and call update().
- `cd /home/claude/sailing && npx tsc --noEmit` must stay clean for your files.
- Scratch files in /home/claude/era/<your-agent-name>/, never in the repo.
- Do NOT call any mcp__hearthbot__ tools (the lead alone talks to the user).
- Finish with a short report: files changed, numbers (triangles, file size, frame cost), screenshot paths, open issues,
  and requests for other agents (the lead forwards them).
