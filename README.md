# Brethren of the Coast: Bermuda Sloop

A browser game prototype set in the Golden Age of Piracy (c. 1715–1718): sail a Bermuda sloop, fight a Spanish
guarda costa with historically grounded cannon physics, and carry her by boarding.

Built with [Babylon.js](https://www.babylonjs.com/), TypeScript and Vite.

## The ships

Choose your ship with the **Ship** button in the settings drawer (the page reloads to rig her; the choice is
remembered), or on the address: `?ship=sloop|brigantine|manofwar|schooner|frigate|seventyfour` (or `?sloop`, `?brig`,
`?mow`, `?schooner`, `?frigate`, `?74`).

| Ship | Period | Guns a side | Crew | How she handles |
| --- | --- | --- | --- | --- |
| Bermuda sloop | c.1715 | 4 | 80 | Points high, quick on the helm; the consorts and guarda costas are sloops too |
| Brigantine (16 guns) | c.1715 | 8 | 130 | Faster off the wind, slower to turn and to gather way |
| Man-of-war, *Golden Lion* (58 guns) | 1660 | 29 (32-, 9-, 5-pdrs) | 300 | A great ship: slow in stays, poor to windward, very hard to sink; reloads in 30 s |
| Topsail schooner, *Revenge* (10 guns) | c.1760 | 5 four-pounders | 75 | The most weatherly ship in the game and quick in stays; light guns, rolls and slows dead before the wind |
| Frigate, *Fancy* (32 guns, after HMS *Southampton*, 1757) | c.1760 | 16 (13 × 12-pdr, 3 × 6-pdr) | 210 | The fastest ship off the wind, handier than any great ship; reloads in 18 s |
| Seventy-four, *Royal Fortune* (after HMS *Bellona*, 1760) | c.1760 | 37 (14 × 32, 14 × 18, 9 × 9-pdr) | 600 | A great ship: her broadside cripples a sloop and beats a frigate, but she is slow in stays; reloads in 24 s |

A great ship's broadside ripples down her side for 8-11 s; the gun console counts the guns as they go off. Each gun's
shot weight sets the size of its ball and how hard it hits; a ship's hull and rigging toughness (hulls.ts `tough`,
`rigTough`) sets how much she can take. When you sail one of the great ships (man-of-war, frigate or 74) the Spaniards
bring their own great ship, the *Santiago*, into a two-ship fight.

The game runs on **WebGPU** where the browser has it (current Chrome and Edge, Safari 26, Firefox 141+ on Windows):
there the sea is a spectral FFT ocean and ships get physically based lighting from the sky with sun shadows.
Other browsers, or any browser with `?webgl` added to the URL, get the older WebGL 2 version with a simpler sea.
`?fft=64` or `?fft=128` lowers the ocean's resolution for slow GPUs.

## Light and sky

A battle is fought in one of five lights, by chance: a day light half the time, a dusk three fights in ten, night one in
five. The **Light** button in the settings drawer goes round them, and the battles after it keep that light until the page
reloads; or choose one on the address.

| Light | Address | Chance | |
| --- | --- | --- | --- |
| Trade wind | `?day` | 1 in 4 | A clear day: deep blue sky, white clouds along the horizon, a bright blue sea |
| Golden afternoon | `?golden` | 1 in 4 | A low gold sun, tall clouds, warm haze |
| Fire sunset | `?dusk` | 3 in 20 | The sun on the sea's edge, clouds on fire, a road of light on the water |
| Afterglow | `?afterglow` | 3 in 20 | The sun just gone: soft gold low down, grey-blue above, a quiet sea |
| Silver moon | `?night` | 1 in 5 | Moonlight alone, and dark: far ships show by their sails and by the flash of their guns |

Each sky is a picture worked out beforehand by `tools/sky` (light scattered through the air, and through the thickness of
every cloud) and shipped in `public/textures/sky`, about half a megabyte to a megabyte each, loaded when a battle first
needs it. `src/render/sky.ts` draws it on the sky, in the sea's reflections and in the haze, on WebGPU and WebGL alike. To
change a sky, edit `tools/sky/looks.ts` and run `tools/sky/bake.cjs` (see the note at its top).

At night every gun that fires throws a flash into the dark. Close by, the flash lights the powder smoke from inside and
turns the ship's sails and hull, and the water around her, orange for an instant; far off, an action shows as small flashes
at the firing ships.

## Building maps (the map kit)

The raid map's land and town are built by a reusable kit in `src/land/kit/` from the map data in `src/land/terrain.ts`:
limestone cliffs with sea caves, crags on the hills, turquoise shallows, surf that rolls in and breaks, a river with a
stone and a timber bridge, boulders, trees and palms that move in the wind, packed town blocks of plastered houses with
balconies, a church with a belfry and dome, star forts with cannons and soldiers at their posts, a stone quay, wooden
piers and a cobbled main street. The whole town is about a dozen meshes, one per material.

To make another map, describe its coast, hills, cliffs, river, streets and buildings in the same way. The Claude Code
skills in `.claude/skills/` (`map-build-orchestrator`, `map-terrain`, `map-buildings`, `map-review`) walk through it,
and `tools/map/shoot.sh` takes headless screenshots of the map from 14 views with frame statistics
(see `tools/agents/briefs/MAP_BRIEF.md`).

## Run it locally

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install      # once
npm run dev      # starts a local server; open the link it prints
```

The page reloads automatically when you save a file.

```bash
npm run build    # production build into dist/
npm run preview  # serve the production build locally
npm run typecheck
```

## Controls

| Key | Action |
| --- | --- |
| A / D or ← / → | Helm |
| W / S | Make or shorten sail (full, fighting sail, furled) |
| J / L | Fire port / starboard broadside |
| R / F | Raise / lower the guns |
| Q, or 1 / 2 / 3 / 4 | Shot for the next load: round, chain, grape, double |
| V | Camera: battle, gunner (on deck), ship, free |
| G | Aim guide on/off |
| H | Show/hide the key list |
| B | Board (within 30 m, at about her speed) |

While boarding: **1 / 2 / 3** choose the forecastle, waist or quarterdeck, **Space** sends a wave, **Q** fires the
swivel guns, **X** cuts the grapnels. The **Boarding test** button (or `#boarding` on the URL) starts lashed alongside.

## How the code is organised

| Path | What it holds |
| --- | --- |
| `index.html`, `src/style.css` | Page markup and styling: HUD panels, buttons |
| `src/main.ts` | Entry point: the per-frame loop and start-up: the chart is up as soon as the script is read, and the battle is made ready behind it (`whenReady`) |
| `src/render/shown.ts` | Has the engine go through only the meshes that are switched on |
| `src/game/core.ts` | Engine, scene and DOM helpers |
| `src/game/world.ts` | Clock, wind and swell, sky and sea |
| `src/game/camera.ts` | Lights, cameras (orbit and gunner on deck), post-processing, views, camera shake |
| `src/game/materials.ts` | Materials and procedural textures |
| `src/game/canvas.ts`, `src/game/tears.ts` | The sails' painted cloth, and shot damage: each sail torn in its own places, from small holes to panels blown out |
| `src/game/fx.ts` | Particles (smoke, dust, water, chips, trails) and sound |
| `src/game/impact.ts` | What a shot does where it strikes: hull, rail, stern, masts and sails, the sea, and ashore earth, sand, stone, houses and roofs, each by how hard and at what slant it was hit |
| `src/game/debris.ts` | The pieces that fly: splinters, plank, blocks, spars, canvas, the ball itself |
| `src/game/ship.ts` | Hull, sails and rigging, building the ships (yours, your consorts, the Spaniards), sailing, buoyancy, flooding, collisions; `E` is your current target |
| `src/game/wash.ts` | The sea against the ships: the water a bow lifts and throws aside, splashes that climb and run along the planking, and their spray, all from how fast the water rises up each side |
| `src/game/wakes.ts` | Foam trails astern (ribbons on the swell), and the hulls the sea shader is told about |
| `src/game/hulls.ts` | Ship classes: the sloop and brigantine (the sloop's lines, scaled), the man-of-war, and the c.1760 schooner, frigate and 74 (hull size, guns, masts, sail plan, hit boxes, how she sails, reload and toughness) |
| `src/game/manofwar.json`, `frigate.json`, `seventyfour.json`, `schooner.json` | The bigger ships' lines, decks, gun ports, masts, yards and sails as tables, shared with their Blender builds |
| `src/game/rig.ts`, `src/game/schooner.ts` | The ship rig (three masts, square sails, lateen mizzen; the 1760 ships' jib-boom and headsails) and the schooner's rig |
| `src/game/model.ts` | Loads `public/models/<ship>.glb` (one per class) and swaps it in for the placeholder hull, spars and guns; a class whose model is missing keeps its placeholders. The map of part names to sail pivots is at the top |
| `src/game/gunnery.ts` | Firing, shot flight, hits, damage, raking, volley reports |
| `src/game/ai.ts` | Every AI captain: target choice, manoeuvre, firing (no friendly fire), the Swallow's orders, morale; how each class fights (great ships lie broadside-on and wear; the schooner keeps the weather gauge within her own range and rakes; the frigate wears rather than tacks, fights at long gunshot, then closes) |
| `src/game/aim.ts` | The aim guide |
| `src/game/boarding.ts` | Boarding: zones (from each class's deck: forecastle, waist, quarterdeck), waves, swivels, counter-boarding |
| `src/game/hud.ts` | Captions, the name and health tags over each ship, compass, gun console |
| `src/game/game.ts` | Battle flow: setup, fleet news, retargeting, end screens, restart, boarding test |
| `src/game/input.ts` | Keyboard, touch and buttons |
| `src/game/hands.ts`, `stations.json` | The crews on deck in a battle: men at the helm, the guns, the ropes, the rails, the tops and the shrouds of every ship, as many as she has crew left. They load by themselves while the battle starts, and are only to be looked at (nothing in the fighting reads them) |
| `tools/crew/` | `build_hands.mjs` makes `public/models/hands.glb` and `hands.json` from `men.glb`: each look near, middling and far, and the work at guns, ropes and helm. `stations.mjs` finds the men's places on the ship models (`stations.json`); run it again after changing a ship's deck. `/dev/hands.html` shows the moves |
| `tools/pack/pack.mjs` | Run by `npm run build`: packs the models and pictures of the finished build (a third smaller, every value checked to be the same). The files in `public/` stay as the tools make them |
| `src/campaign/state.ts` | Campaign state (ports, the track, purse, crews, prizes), saved in the browser |
| `src/campaign/map.ts` | The campaign chart: ports, voyages, the ambush in the Windward Passage, the port panel |
| `src/campaign/coast.ts` | Caribbean coastlines (generated by `tools/map/coast.mjs` from Natural Earth, public domain) |
| `src/land/sim.ts` | The raid ashore: crews of 12, stances, musketry, melee, morale; breaking into houses, carrying plunder to the boats; sentries, the hill lookout and the alarm; militia, fort garrisons and soldiers up the royal road; the sloop's broadsides and the forts' guns |
| `src/land/terrain.ts` | The raid map (a jungle bay after Portobelo): coast, hills, ground kinds (beach, jungle, mangrove, town, trail) and their walking pace, the town's buildings and plunder, the forts, cover, and an A* path-finder |
| `src/land/men.ts` | The raid's people: loads `public/models/men.glb`, bakes every clip to a texture, and draws each man as a thin instance at a chosen frame |
| `src/land/shadows.ts`, `src/land/kit/tiles.ts` | What keeps the raid cheap to draw: the ground, cliffs and town cut into squares, so that what is out of the picture is left out, and each slice of the shadows drawn with only what can reach it |
| `tools/blender/build_men.py`, `men_costumes.py`, `build_plants.py` | Build `men.glb` (Quaternius bodies dressed as period figures + KayKit animations, retargeted) and `plants.glb` (Quaternius nature pack); credits in `public/models/*_CREDITS.md` |
| `tools/men/build_fighters.py` | Adds the five fighters from TKA Fightz and Street Brawl (B-Stylez, Bill, Chefry, Chaz, D-Pop) to `men.glb` as pirates: real human heads shaped to each man (`human_head.py`, from MakeHuman's CC0 head in `human_head.npz`), on clothes cut from the figures already there. Run it after `build_men.py` and before `tools/crew/build_hands.mjs`. They lead the player's cutlass crews in a raid, have posts on the player's own ship, and go first in a boarding |
| `tools/men/slim.mjs` | Run after `build_fighters.py` and before `build_hands.mjs`: joins the doubled corners of the men in `men.glb` and leaves out of the fighters what can't be seen, faces least of all |
| `src/land/men.worker.ts` | Works out the lighter figures for men far off, aside from the game |
| `src/land/view.ts`, `ui.ts`, `land.ts` | The bay at dawn: town, forts, jungle and mangrove, figures, smoke and the church bell; crew cards, banners, orders and camera; entry and exit |
| `src/land/raidship.ts` | The player's ship in the raid: the naval battle's own ship (`src/game/ship.ts`, `rig.ts`, `schooner.ts`, `model.ts`) built for the raid's scene, in its light and wind, furled at anchor. Change a ship there and it changes in both |
| `src/land/kit/rowboat.ts` | Rowing boats and oars, plank by plank: the ship's boats and those moored at the town's piers |
| `src/sim/*` | Pure simulation: swell, sailing speeds, ballistics |
| `src/game/lighting.ts` | Sky light for PBR materials (a reflection probe of the sky) and the sun's cascaded shadows |
| `src/render/hullWater.ts`, `lace.ts` | The froth about a hull, for both seas (GLSL and WGSL): how much foam lies where, and the lace it opens into; the froth material for raised water and wakes |
| `src/render/oceanGPU.ts` | WebGPU sky and FFT sea: three wave cascades, foam from wave folding, a few whitecaps in the battle, hull masking, heights read back for buoyancy |
| `src/render/fft/` | The FFT wave simulation in WGSL compute shaders, from [OceanDemo](https://github.com/Popov72/OceanDemo) (MIT, see its `LICENSE.md`) |
| `src/render/ripples.ts` | The small waves of the sea without WebGPU (phones): a repeating picture of how the water leans, made as the page starts |
| `src/render/shaders.ts` | WebGL sky and sea shaders (the fallback) |
| `dev/fft.html` | A test page for the FFT simulation alone (`npm run dev`, then open `/dev/fft.html`) |
| `docs/` | Roadmap and guides (including how the sloop model is built) |
| `tools/blender/` | Python scripts that build the ships in Blender and export their `.glb` models |
| `tools/textures/smoke.py` | Draws the lit powder-smoke sprite sheet, `public/textures/smoke.png` |
| `tools/textures/webp.py` | Turns the pictures those tools write into the WebP files the game loads. Run it after any of them |

The game modules import from each other freely. Each module-level variable is only ever assigned inside the module
that declares it; other modules read it, or call a function from its owner to change it (for example
`setView`, `randomizeWind`, `kick`). Keep to that rule when adding code, since ES modules cannot assign to imports.

## Credits

- FFT ocean simulation: Popov72's [OceanDemo](https://github.com/Popov72/OceanDemo) for Babylon.js, a port of
  gasgiant's [FFT-Ocean](https://github.com/gasgiant/FFT-Ocean); MIT licence, kept in `src/render/fft/LICENSE.md`.
- Coastlines: [Natural Earth](https://www.naturalearthdata.com/), public domain.

## Publishing

Pushing to `main` builds the game and publishes it to GitHub Pages via `.github/workflows/deploy.yml`.
One-time setup: on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
