# Land raid: squad movement system, shared brief (read fully first)

## The game
Repo /home/claude/sailing, branch feature/land-movement (Babylon.js 9 + Vite, TypeScript files with `// @ts-nocheck`).
A historically grounded 1650s piracy game. Its LAND MODE (src/land/) is a raid: buccaneer crews come ashore from their
boats at a cove, slip into a sleeping Spanish town (plaza, houses, church, warehouses, a quay, forts), plunder it and
carry the loot back to the boats while militia and soldiers turn out; the player's sloop lies offshore and can bombard.
- src/land/land.ts entry; sim.ts the simulation (units = groups of men, combat, morale, plunder, AI, the sloop);
  terrain.ts the map (heights hAt, coastD, kinds, BUILDINGS, QUAY, COVE, LANDING in sim.ts, grid A* path());
  view.ts renders (Babylon), men.ts animated figures (baked clips: idle, walk, run, cut1-3, parry, guard, hit, die1-2,
  fire, reload, bayonet, work); ui.ts the controls and HUD; index.html holds the land HUD markup.
- Enter it headless with `?webgl#land` (dev server http://localhost:5173). Dev hooks: window.__game.land is a promise of
  [sim module, view V, ui module]. Use them in Playwright (page.evaluate) to read W.units, order moves, etc.

## The task (the user's spec, adapted to this 1650s raid; movement only: keep the existing combat working)
Squads, not soldiers
- The player commands squads of 5 (split today's 12-man boat crews into squads of 5; ~12 squads, 2 of them
  buccaneers with long guns). Each squad follows an invisible "anchor" point that moves along the path. The leader is
  just slot 0 and follows it like everyone else, so the formation doesn't wobble when he gets bumped and nothing
  breaks when he dies.
- When an order comes in, reassign formation slots so men take the nearest slot. Nobody crosses paths to reach their
  spot (minimum total squared distance assignment; 5 men = 120 permutations, brute force is fine).
- Squads move at their slowest member's speed. Men who fall behind sprint briefly to catch up.
Make them feel human, not robotic
- Stagger reaction time: each man starts moving 50-200 ms after the order, leader first.
- Give each man a +-5% speed and spacing jitter so the formation breathes.
- On arrival they spread out, turn to face outward or toward the drag direction, and settle. They don't freeze in a
  perfect shape (small idle shifts, a man looking round).
Terrain-aware formations
- Wedge in the open, line on beaches. Squads collapse into single file on their own on the quay, gangways and alleys
  between buildings, then fan back out on the far side. Detect this from PATH CLEARANCE (nav.ts clearance /
  corridorAhead), not trigger zones.
- Shallow water slows them and changes their animation (wading: m.anim = 'wade'; the view sinks them to the water
  and slows the walk). Deep water is blocked unless they're in a skiff.
Group orders
- When several squads get one move order, give each squad its own spot around the click point, keeping their
  relative positions. Don't pile them onto one point.
- For big group moves (say 4+ squads or long distances), use one shared flow field instead of many A* paths.
- Squads crossing on a narrow quay: one waits or steps aside. They never overlap. Local avoidance (RVO-style) between
  all men (rvo.ts).
Pirate-specific movement (1650s: the skiffs are the ship's boats; the ship is the player's sloop W.ship offshore)
- Skiffs: men board one at a time into set seats, and the skiff moves as one unit. On beaching, they jump out and
  form up on the sand.
- Boarding a ship: men climb up the hull from a skiff at ladder or chain points one by one, then regroup on deck.
Controls (Red Alert style; REPLACES the current left-click-to-order scheme)
- Left-click select, box select, shift-add, control groups (Ctrl+1-9 to set, 1-9 to recall, double-tap to centre),
  double-click selects all squads of the same type in view.
- Right-click move (right-click an enemy = attack, a building = break in, a skiff = embark, the sloop with men in a
  skiff = board her: keep every existing order reachable), right-drag to set facing, shift for waypoints, S stop,
  H hold.
- Instant feedback: destination marker and path preview in the same frame as the click.
Stuck handling
- If a man can't reach his slot for 2 seconds, he finds his own way to the leader. If the whole squad is blocked,
  re-path from the current position.

## Contract (stubs exist; fill in YOUR file, keep the signatures)
- src/land/nav.ts: water(x,z), onQuay, walkable, paceFor, clearance, corridorAhead, pathFor(ax,az,bx,bz,{boat}),
  lineClear, flowField(gx,gz) -> {dirAt, distAt, ready}. src/land/rvo.ts: rvoStep(agents, dt).
- src/land/squad.ts: orderGroupMove(units,x,z,{face,queue}), orderStop, orderHold(units,on), previewMove(units,x,z,
  opts) -> [{u, path, slots}], formUp(u,x,z,face), stepSquads(dt) (called from sim.step after the old movement; the
  squad agent replaces moveUnit/moveMen/spread for the player's squads and may restructure sim.ts movement code).
  Data fields documented at the top of squad.ts (u.anchor, u.orders, u.dest, u.formation, u.holdPos, m.anim, m.y,
  m.ride, m.onShip).
- src/land/boats.ts: setupSkiffs (called in setupRaid), W.skiffs (fields documented in the file), orderEmbark,
  orderSkiffMove, orderBoardShip, skiffAt, stepBoats(dt) (called from sim.step).
- The view reads m.anim / m.y and W.skiffs; the UI calls the order functions and previewMove.

## User preferences
- Realistic human movement, painterly 17th-century look, subtle, nothing robotic or gamey-perfect.
- PERFORMANCE: the user hit stutters before. No per-frame allocations in hot loops, no frame > a few ms of JS on a
  desktop (headless swiftshader is ~5x slower: measure relative costs; use a dev-only timer if useful). 60+ men.

## Rules (several agents share ONE working tree)
- Edit ONLY your files. No git write commands (no checkout/stash/reset/commit); the lead commits.
- Dev server: http://localhost:5173 (if down: `cd /home/claude/sailing && setsid nohup npx vite --port 5173 >
  /tmp/vite.log 2>&1 < /dev/null &`; never a second one). Vite reloads the page when anyone saves; block its websocket
  in your Playwright scripts (route '**/@vite/client' is NOT safe; instead page.route('ws://**', r => r.abort()) or
  just retry on reload).
- Headless Chrome: `/usr/bin/google-chrome --use-angle=swiftshader`, ~1 fps; for logic tests drive the sim directly
  (the sim module's step(dt) in a loop via page.evaluate) rather than waiting real time. Screenshot only to check looks.
- `cd /home/claude/sailing && npx tsc --noEmit` clean; zero page errors; the land mode still loads and plays (crews
  raid buildings, fight, carry loot to the boats, the result screen).
- 2 CPU cores shared by all agents: few, decisive runs. Scratch in /home/claude/mow/land-<role>/.
- Report: files changed, what you verified (numbers, screenshot paths), open issues, requests for other agents.
