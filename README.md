# Brethren of the Coast: Bermuda Sloop

A browser game prototype set in the Golden Age of Piracy (c. 1715–1718): sail a Bermuda sloop, fight a Spanish
guarda costa with historically grounded cannon physics, and carry her by boarding.

Built with [Babylon.js](https://www.babylonjs.com/), TypeScript and Vite.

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
| 1 / 2 / 3 | Round, chain or grape shot (next load) |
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
| `src/main.ts` | Entry point: the per-frame loop, adaptive quality, start-up |
| `src/game/core.ts` | Engine, scene and DOM helpers |
| `src/game/world.ts` | Clock, wind and swell, sky and sea |
| `src/game/camera.ts` | Lights, cameras (orbit and gunner on deck), post-processing, views, camera shake |
| `src/game/materials.ts` | Materials and procedural textures |
| `src/game/fx.ts` | Particles (smoke, splashes, splinters, trails) and sound |
| `src/game/ship.ts` | Hull, sails and rigging, building the four ships, sailing, buoyancy, flooding, collisions; `E` is your current target |
| `src/game/model.ts` | Loads `public/models/sloop.glb` and swaps it in for the placeholder hull, spars and guns |
| `src/game/gunnery.ts` | Firing, shot flight, hits, damage, raking, volley reports |
| `src/game/ai.ts` | Every AI captain: target choice, manoeuvre, firing (no friendly fire), the Swallow's orders, morale |
| `src/game/aim.ts` | The aim guide |
| `src/game/boarding.ts` | Boarding: zones, waves, swivels, counter-boarding |
| `src/game/hud.ts` | Captions and readouts |
| `src/game/game.ts` | Battle flow: setup, fleet news, retargeting, end screens, restart, boarding test |
| `src/game/input.ts` | Keyboard, touch and buttons |
| `src/sim/*` | Pure simulation: swell, sailing speeds, ballistics |
| `src/render/shaders.ts` | Sky and sea shaders |
| `docs/` | Roadmap and guides (including how the sloop model is built) |
| `tools/blender/` | Python scripts that build the sloop in Blender and export `sloop.glb` |
| `tools/textures/smoke.py` | Draws the lit powder-smoke sprite sheet, `public/textures/smoke.png` |

The game modules import from each other freely. Each module-level variable is only ever assigned inside the module
that declares it; other modules read it, or call a function from its owner to change it (for example
`setView`, `randomizeWind`, `kick`). Keep to that rule when adding code, since ES modules cannot assign to imports.

## Publishing

Pushing to `main` builds the game and publishes it to GitHub Pages via `.github/workflows/deploy.yml`.
One-time setup: on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
