# Performance checks

Install the game dependencies with `npm ci`. Browser checks use Python 3.10+ with
`python3 -m pip install playwright` and `python3 -m playwright install chromium`.
Set `CHROME_BIN` to use an installed Chrome instead. Run from the repository root.

| Command | Purpose |
| --- | --- |
| `npm run bench:cpu` | Run the same 400 simulation ticks after 100 warmup ticks with four and ten ships in the Node lab. |
| `npm run bench -- --out webgl.json` | Build once, run nine short WebGL scenarios and save JSON. |
| `npm run bench -- --backend webgpu --out webgpu.json` | Repeat on WebGPU. A fallback to WebGL fails. |
| `npm run bench -- --case port --cycles 5 --out trips.json` | Enter San José in a brigantine, verify ship and crew, anchor, launch boats, then sail away. Repeat in one tab. |
| `npm run bench -- --suite full --out before.json` | Collect longer samples for comparisons. |
| `npm run bench -- --suite full --baseline before.json --out after.json --fail-percent 15` | Show frame-time changes in ms and fail if median, p99 or worst frame increases by more than the specified percentage. |
| `npm run bench -- --suite soak --adaptive --out soak.json` | Exercise adaptation over an extended run, including 15 returns from port. |
| `npm run bench -- --software --case pair --out smoke.json` | Run a functional check in SwiftShader. Missing local assets are listed. |

The quick suite samples two seconds per scenario after a short warmup. The full suite
samples 30 seconds with five trips through port. The soak suite samples 210 seconds
per case, plus loads and transitions. Each scenario starts on a fresh page. For repeated
port visits, only the battle restarts. The browser test intentionally returns shortly
after ordering the boats away. The lab regression also advances a party to shore.

The nine cases are a 2v2, 4v6, close fleet with camera drag, 74-gun broadside,
night storm, boarding wave, port round trip, land overview with a squad click
and close melee. A flag like `--case boarding` can be repeated. Use `--screens DIR`
for screenshots, `--quality low|medium|high`, `--width`, `--height` or `--seed`
to change defaults. The local benchmark build exposes development controls.
Only publish the regular `npm run build` output.

## Reading the results

- Default settings use High, 1280 × 720, DPR 1 and seed 12345. The seed controls
  starting conditions. Real frame timing can still change the course of a fight.
  For an interactive check use `?benchmark&quality=high&seed=12345&sloop&fleet&perf#battle`.
  Toggle the live readout with Shift+P. Use `&adaptive` to unlock.
- Record the adapter, browser, build revision, viewport and preset. Repeat on the
  same computer with the same power settings. Use several full runs to set a budget.
  Quick samples and worst-frame times are noisy. The 15% example is optional.
  Compare only matching backends, dimensions, assets, seeds and browser versions.
- Frame intervals include stalls. The 1% low is 1000 divided by the mean of the
  slowest 1% of intervals. The game update and other engine CPU times can include
  driver waits. Naval updates include sail geometry. Land updates measure sim steps.
  GPU queries are asynchronous, sampled when available and null otherwise.
  Long tasks do not identify which ones were garbage collection.
- Input metrics end at the first engine frame completed after the event. They exclude
  presentation and display delay. The squad click targets the canvas at a projected
  soldier position to avoid HUD overlap. Pick time covers the selection handler.
- The port test starts inside the anchoring radius, presses N and waits for the held picture to dissolve.
  Entry time includes the scripted approach. Drift includes deliberate pauses,
  slow motion and the simulation delta cap. Compare steady cases separately.
- After the first trip, both scenes normally stay cached. With at least four trips,
  `growing` lists counters that increased on every subsequent return. Investigate
  persistent growth across runs. Resource counts and optional JS heap size are
  indicators only. They cannot measure GPU memory in bytes or establish a leak.
