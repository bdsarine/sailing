# Storm weather: shared brief for every agent (read fully before starting)

## The game
Repo /home/claude/sailing, branch feature/storm (Babylon.js 9 + Vite, TypeScript files with `// @ts-nocheck`). A
historically grounded naval game set from 1650: sloops, brigantines and a 1660s man-of-war fight broadsides at sea.
Two render paths: WebGPU (default; the sky and the FFT ocean are drawn by src/render/oceanGPU.ts in WGSL) and WebGL
(`?webgl`; the sky and Gerstner sea are drawn by src/render/shaders.ts in GLSL). Anything you do to the sky or sea must
work in BOTH. Time-of-day presets (Day, Dusk) live in src/game/light.ts with palettes in src/render/palette.ts.

We are adding a STORM weather setting: rain, gale and gusts, lightning and thunder, under a storm sky. The user
will tune the WAVES themselves: do not change wave heights, the wave spectrum or src/sim/waves.ts / src/render/fft.

## What the user prefers (follow this; it is how they judge the work)
- Painterly realism like 17th-century Dutch marine painters (Willem van de Velde, Ludolf Backhuysen's storm pieces):
  dramatic, heavy slate and umber skies, light breaking through in places, ships dark against it. Historically grounded.
- Subtle and natural, never cartoonish: no neon lightning, no video-game rain sheets. Thunder should feel physical.
- Do NOT change the existing Day and Dusk presets. The storm is a new layer blended over them.
- Performance matters a lot: the user hit UI freezes before. No per-pixel JS loops at runtime, no main-thread stalls,
  bounded particle counts, few draw calls; 10 ships can be on screen in a fleet action.
- Sails stay full, billowing, without seams or stripes.

## The contract
- `src/game/weather.ts` owns the shared state `W = { storm, target, rain, gust, gale, flash, dark }` (all 0..1; see the
  file's comments). Everyone READS W; only weather.ts moves it, except lightning.ts which writes `W.flash`.
- The main loop (src/main.ts) already calls, each frame: `stepWeather(dt); advanceWorld(dt); ... stepRain(dt);
  stepLightning(dt); stormLight(dt);` (weather.ts, world.ts, rain.ts, lightning.ts, light.ts). Fill in your stub.
- Shared things you may import: `scene, B, V3, C3, engine, $` from './core'; `t, sunDir, windTo, wf, WIND_FROM, WINDS,
  windIdx, waveScale, sky` from './world'; `waveHeight(x, z, t)` from '../sim/waves'; `actx, audio, soundOn` and the
  master compressor in './fx' (audio: route new sounds through the same master; if you need fx.ts to export something
  more, say so in your report, don't edit fx.ts unless it is your file).
- The weather is chosen with `?storm` in the URL or a drawer button "Weather: Fair / Storm" (weather agent).

## Rules for working side by side (several agents share ONE working tree)
- Edit ONLY the files your task owns. Never run git checkout/stash/reset/commit/push/branch; the lead commits.
- Dev server: http://localhost:5173 (if down: `cd /home/claude/sailing && setsid nohup npx vite --port 5173 >
  /tmp/vite.log 2>&1 < /dev/null &`; don't start a second one). Vite reloads the page when anyone saves a file; a
  mid-test reload is not a game bug. Game test hooks: `window.__game` (DEV) exposes B, scene, cam, P, E1, setView,
  fire, world (promise) ... Headless runs at ~1 fps on swiftshader; page load takes 50-70 s.
- Look tool: `python3 /home/claude/sailing/tools/agents/look.py TAG "QUERY" SHIP 70` → /home/claude/mow/shots/TAG_*.png
  (SHOTS=broad,stern ... picks views). `tools/agents/rv.py` and `loadtime.py` are examples for your own scripts.
  ALWAYS look at your work (Read the PNGs). Compare with real storm-at-sea paintings you know (Backhuysen, van de
  Velde the Younger's gales).
- `cd /home/claude/sailing && npx tsc --noEmit` must stay clean; zero page errors; the loading screen must still
  dismiss (`#load` gets class `gone`). Never clone a DynamicTexture (never 'ready' until update(): it hangs loading).
- The machine has 2 CPU cores and no GPU, shared by all agents. Be economical: few, decisive screenshot runs.
- Scratch in /home/claude/mow/storm-<your role>/. Finish with a short report: files changed, what you verified
  (screenshot paths), performance numbers, open issues, requests for other agents.
