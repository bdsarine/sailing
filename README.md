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
| `index.html` | Page markup: HUD panels, buttons |
| `src/style.css` | All styling |
| `src/main.ts` | Scene, ships, sailing, gunnery, enemy captain, boarding, input, HUD |
| `src/sim/waves.ts` | Gerstner swell shared by the sea shader and ship buoyancy |
| `src/sim/sailing.ts` | Points-of-sail speed table, sail states, compass helpers |
| `src/sim/ballistics.ts` | 6-pounder ballistics: drag, range tables |
| `src/render/shaders.ts` | Sky and sea shaders |
| `src/errors.ts` | On-screen error reporting |
| `docs/` | Design notes and the roadmap |

`src/main.ts` still holds most of the game. The plan is to keep splitting it into `ship`, `gunnery`, `ai`,
`boarding` and `hud` modules as each system settles (see `docs/ROADMAP.md`).

## Publishing

Pushing to `main` builds the game and publishes it to GitHub Pages via `.github/workflows/deploy.yml`.
One-time setup: on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
