# The ship models: Bermuda sloop and brigantine

The sloop is **built by a script**, not modelled by hand: `tools/blender/build_sloop.py` creates every part in
Blender from the same hull formulas the game uses (`src/game/ship.ts`), textures it, and exports it. The game loads
the result (`src/game/model.ts`) and swaps it in for the placeholder hull, spars and guns. Sails, flags and rigging
lines stay procedural, because the game bends, tears and trims them every frame.

## Rebuilding the model

You need Python 3.11+ and the `bpy` package (Blender as a Python module), no Blender UI:

```bash
python3 -m venv .bvenv && .bvenv/bin/pip install bpy==5.3.0 pillow numpy
.bvenv/bin/python tools/blender/build_sloop.py
```

It writes:

| File | What it is |
| --- | --- |
| `public/models/sloop.glb` | What the game loads (≈1.4 MB, textures embedded as JPEG) |
| `models/sloop.blend` | The same scene, textures packed, to open in Blender 4.2+ and edit by hand |
| `tools/blender/tex/*.png` | Generated plank textures (not committed; rebuilt each run) |

Or from inside Blender: `blender -b -P tools/blender/build_sloop.py`.

### The brigantine

The same script builds the sixteen-gun brigantine with `CLASS=brigantine`:

```bash
CLASS=brigantine .bvenv/bin/python tools/blender/build_sloop.py   # public/models/brigantine.glb, models/brigantine.blend
```

She is the sloop's hull scaled (25.6 m long instead of 17.4, beam 7.4 m, higher sides, deeper), with eight guns a
side, a foremast with course, topsail and topgallant yards (`yard_course`, `yard_topsail`, `yard_tgallant`, under
`top_pivot` on the foremast), a mainmast with boom and gaff (under `main_pivot`), and a long bowsprit. About 20,700
triangles. Her numbers live in `src/game/hulls.ts` (`BRIGANTINE`) and at the top of the script; keep them in step.
In the game every ship has a class (`s.C`): hull size, guns, masts, hit boxes, sail plan and how she sails.

Then run `npm run dev`. If the model fails to load, the game logs a warning and keeps the placeholder ship.

## Changing the ship

- **Shape:** edit the formulas at the top of `build_sloop.py` (`halfW`, `topY`, `keel`, `SEC`, `rake`). If you
  change the hull's size, change the same constants in `ship.ts` too, so the hit boxes, sails and crew follow.
- **Details:** each part has its own `build_*` function (hull, wales, keel and stem, rudder, tiller, deck fittings,
  guns, spars). Helpers: `box`, `cyl`, `lathe` (turned shapes such as gun barrels and masts), `prism`.
- **Look:** textures are drawn in `tools/blender/textures.py`. Colours are set in the game, in the `LOOK` table of
  `src/game/model.ts`: `hull_side`, `wale` and `hull_inner` take each ship's own colours.
- **Editing by hand in Blender** works too: open `models/sloop.blend`, keep the object names and empties below,
  and export with *File → Export → glTF 2.0 (.glb)*, *+Y Up* on, to `public/models/sloop.glb`. Note that a
  re-run of the script overwrites both files, so pick one way of working per change.

## Conventions

- **1 Blender unit = 1 metre. Waterline at Z = 0. Bow towards −Y. Starboard is −X** in Blender (the glTF
  exporter and Babylon's loader each mirror once, so the game ends up with starboard at +x).
- The script writes everything in game coordinates and converts with `G(x, y, z) = (−x, −z, y)`.
- **Deck** is 0.72 m below the rail top (`DECK_DROP` in both the script and `ship.ts`), so the bulwarks are about
  waist high and the guns sit on carriages at a real height.

## Parts and names

The game looks these up by name; keep them if you edit the model.

| Object | Notes |
| --- | --- |
| `hull` | Skin, bulwarks, rail cap, deck and transom, one closed mesh with several materials |
| `wales`, `keel`, `rudder`, `tiller`, `deck_fittings` | Static parts (keel includes the raked stem; fittings are the cabin, hatch, windlass, channels, gunport linings) |
| `mast`, `bowsprit` | Static spars |
| `main_pivot` | **Empty** on the mast axis at the **waterline** (0, 0, 3.6 in game space). Parent of `boom` and `gaff`; the game swings it to trim the mainsail |
| `boom`, `gaff` | Children of `main_pivot`. Origin at their centre: the game raises the gaff by moving it up |
| `top_pivot` | **Empty**, same place as `main_pivot`. Parent of `topsail_yard`; the game braces it round |
| `gun_S1`…`gun_S4`, `gun_P1`…`gun_P4` | Barrel and carriage in one object, bow to stern. Origin at the barrel's centre; the game moves it inboard on recoil. The game matches guns by side and position, not by name |
| `muzzle_*` | Empties at each muzzle (for reference; the game computes muzzles itself) |
| `flag_mast_head` | Empty at the masthead |

## Materials

`hull_side`, `hull_black` (boot-top band), `hull_bottom` (tallow below the waterline), `hull_inner` (inside of the
bulwarks), `wale`, `deck`, `wood`, `spar`, `iron`, `dark` (openings and shadows). The game replaces them with its
own lit materials and keeps their textures.

## Budget

About 12,400 triangles for the whole ship, 31 objects. Keep the ship under 15,000 so two to seven ships stay cheap
in the browser.
