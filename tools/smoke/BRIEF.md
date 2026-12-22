# Cannon smoke: shared brief

Goal: the most beautiful powder smoke we can draw at (at most) today's cost. The user asked for **billowy, lush, wispy**.
Taste: historically accurate, painterly van de Velde realism, subtle; hates boxy, cartoonish, bubbly looks. No stutter, ever.

References in /home/claude/smoke/ref (LOOK at them; never copy marks or text into the game):
- 808eb107 "The Cannon Shot": crisp white cauliflower billows where the sun strikes, blue-grey shadowed hollows, loosening
  upward into soft slate veils that merge with the sky. This is the ideal.
- c22da75a (film): a broadside from many guns. Small dense white tufts at each muzzle, merging within seconds into one low,
  thick, rolling bank along the hull and trailing downwind, torn soft at the top.
- 61ebaa02, cdc74e09, f8133644, 8a71c0ee, 59f3f478: more of the same, near and far.
Before pictures: /home/claude/smoke/before. Faults: puffs are clusters of balls (bubble edges), a flat grey mush inside with no
light and shadow, a round orange fireball on the hull, a hard rectangular fog block later on, no wisps.

What black powder does: a tongue of flame for ~0.1 s; a fast dense white jet 6-10 m out that stops within half a second (drag)
and curls over into a rolling vortex head; it swells to ~8-12 m, tumbles, drifts off with the wind, rises a little; from ~5 s
its edges fray into filaments and veils; by 25-40 s only thin haze is left. A broadside's jets merge into one bank.

## Parts, files, owners
| Agent | Works in | Owns |
|---|---|---|
| bake | /home/claude/wt/bake | tools/smoke/sim/* , public/textures/gunsmoke_a.webp, gunsmoke_b.webp |
| light | /home/claude/wt/light (port 5201) | src/game/smokeLit.ts (new), SMOKE_* values in src/render/palette.ts |
| motion | /home/claude/wt/motion (port 5202) | src/game/gunSmoke.ts (new), the `smoke` system in src/game/fx.ts, the smoke lines of src/game/gunnery.ts and ship.ts |
Each has its own git worktree and branch (smoke/bake, smoke/light, smoke/motion). Commit there; never push, never touch the others'
files or trees (copying another agent's finished files into yours to test is fine). The coordinator merges.
Leave alone: `dust` and `hitDust` (user-tuned; they stay on smokePaint.ts + smokeP.png exactly as they are), light presets, gameplay,
and the random stream used by combat (`burst()` draws random numbers in combat code: use your own generator for new visual randomness).

## The picture sheet (bake -> light)
Two 2048 x 2048 RGB images (no alpha channel: browsers premultiply it), 8 x 8 cells of 256 px, row-major from the top left, loaded
with invertY = true like smokeP.png. Four sequences of 16 frames, sequence s = rows 2s and 2s+1:
  0, 1  billow: two different takes of a muzzle blast, from tight jet head (frame 0) to a fat tumbling cauliflower (~8) to one
        that is loosening and full of holes (15)
  2     bank: a wide rolling cloud, wider than tall, top crisp and lumpy, bottom flat and soft, fraying as it goes
  3     wisp: torn veils, curls and filaments, mostly gaps, to nearly nothing
Each frame is framed so the smoke fills ~85% of the cell (growth in metres comes from the particle's size), centre of mass
steady, at least 10 px of empty margin.
gunsmoke_a: R = light received when lit from screen RIGHT, G = from LEFT, B = from ABOVE
gunsmoke_b: R = lit from BELOW, G = lit from the FRONT (viewer's side), B = opacity (coverage) of the smoke
Lit values are single+multiple scattering brightness of the visible smoke (0 black .. 1 fully lit white), NOT premultiplied by opacity, and
extended smoothly past the smoke's edge so filtering never drags in black. Lit from BEHIND is derived in the shader from opacity.

## The particle interface (motion -> light)
smokeLit.ts exports:
  litSmoke(ps, opts)   puts a ParticleSystem on the lit shader (like paintSmoke(ps, opts)); sets ps.painted = true, cell sheet 8 x 8
  writePuff(p, o)      writes one particle's data for this frame. o (reuse ONE object, allocate nothing per puff):
    frame 0..15 (float: the shader blends the two nearest frames), seq 0..3, flip 0|1 (mirror; right/left light swap),
    lz -1..1 (sun behind viewer +1 .. behind smoke -1), sunTurn 0..1 (sun's way on screen, turns from up),
    sun 0..1 (how much sun reaches this puff through the rest of the cloud), sky 0..1 (how open it is to the sky),
    vis 0..1 (how much smoke is left: drives erosion AND thinning), soft 0..1 (0 crisp young billow .. 1 soft old haze),
    heat 0..1 (fire inside, first ~0.12 s), glow 0..4 (night flash light on it, from smokeHook), wl 0..1 (waterline), seed 0..1, turn (rad)
How that packs into p.color / p.cellIndex / p.angle is smokeLit's private business (32-bit float colours: two or three small ints plus a
fraction fit in each; keep fractions off 0 and 1).

## Efficiency (this matters as much as the look)
Today, frigate broadside, --perf on `close`: 112 puffs, ~0.14 ms CPU a step, up to 8.1 screens of overdraw. Beat or match all three.
Fewer, richer puffs beat many poor ones. No per-frame allocation, no per-puff closures, no render targets or depth passes, one draw
call for all gun smoke. Everything must survive a ten-ship fleet action. Honour Q.cur.spray (quality.ts) for optional extras (wisps).
Must work on WebGL2 (GLSL) and WebGPU (WGSL) alike: the user plays on WebGPU on a Mac. WebGPU: sample textures outside
non-uniform branches (or use explicit gradients/level). No shader compile or texture upload hitch at the first shot.

## Testing
`python3 tools/smoke/shoot.py OUT --port PORT --ship frigate --sheet NAME --view side,close --t .15,.5,1.5,4,10,25 --perf` (~2-4 min; other
flags in its header: lights, views, --webgpu, --second, --blast). LOOK at the pictures (Read), crop and enlarge, compare with the
references, be your own harshest critic, iterate several times. Start your dev server in your tree:
`cd TREE && setsid nohup npx vite --port PORT --host 127.0.0.1 > /tmp/vite_PORT.log 2>&1 < /dev/null &`
The machine has 2 cores, no GPU, 7 GB, shared by three agents: use at most ONE busy thread (nice -n 10 for long jobs), one browser at a time,
only the views you need. `npx tsc --noEmit` must be clean. Only stop processes you started. No installs, no posting to the user.
Report under 250 words: what you did, commit hash, paths of your best sheets, numbers, what still falls short.
