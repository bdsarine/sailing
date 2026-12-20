# Raid map look overhaul (read MAP_BRIEF.md first, then this)

Brett's verdict on the land today: **too flat, too cartoonish, too boxy**. He wants it rebuilt to the same painterly
realism as the ships, sails and sea (Willem van de Velde, Ludolf Backhuysen; a 1650s Spanish Caribbean port): real
materials, real relief, irregular hand-built towns, believable tropical vegetation, with a painted finish (warm light,
cool shadows, softened detail and aerial haze in the distance). Not photographic, never cartoon. The earlier reference
pictures described in MAP_BRIEF.md are no longer on disk: use their written description.

Before shots: /tmp/shots/old (overview, town, street, beach, ground, scrub, cove, fort) and /tmp/shots/old_grid.png.
Today: smooth flat-shaded green ground with soft blotches; one small grain texture everywhere; low-poly blob trees
(KayKit pack); a grid of near-identical box houses with 128 px textures; turquoise shallows like plastic. 4.8 M triangles
and 366 draw calls a frame: we must not get heavier, ideally lighter.

## Tools and rules (in addition to MAP_BRIEF.md's)
- Dev server: http://127.0.0.1:5199 (already running; never start another). Shots: `python3 tools/map/shoot.py OUT VIEWS
  --wait=60 [--perf]` (Playwright + Chrome; presets as in MAP_BRIEF plus `ground` and `scrub` close-ups; custom views
  `x,y,z:alpha,beta,radius`). The machine has 2 cores shared by three agents: shoot only the few views you need, one run
  at a time, and expect ~30 s a view. `python3 tools/map/pair.py OLD NEW OUT` makes side-by-sides.
- WebGPU: most players run WebGPU. Every shader you write needs GLSL and WGSL versions (see kit/sway.ts and
  src/game/materials.ts for MaterialPluginBase examples). Check WGSL compiles: load `http://127.0.0.1:5199/#land` in
  Chrome with `--enable-unsafe-webgpu --enable-features=Vulkan,WebGPU --use-angle=swiftshader
  --use-webgpu-adapter=swiftshader` and confirm no console errors (it draws little under the software adapter).
- Babylon is trimmed: code imports `* as BABYLON from '../babylon'` style shims (src/babylon.ts lists what exists). Any
  Babylon class or function you start using must be added there, or it is undefined at runtime.
- Textures: generate them, don't download (the network is blocked). Python with numpy/PIL/OpenCV is available; periodic
  (FFT) noise gives seamless tiles. Write generators under tools/map/ and the outputs under public/textures/land/ as
  WebP or JPEG (1024 px for ground layers, 512 px for small props), colour + normal map (+ roughness only if used).
  The packaged game copies public/textures, so keep the total under ~6 MB.
- Gameplay: don't move or resize gameplay BUILDINGS, FORTS, COVE, QUAY, TRAIL or ROAD, or the coast line; nav.ts reads
  the terrain. Visual changes only.
- `npx tsc --noEmit` clean; no page errors in the shots; no commits, pushes, installs or posts to the user.
- Report (under 300 words): files, before/after shot paths, triangles and draw calls before/after, open issues.
