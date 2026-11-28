# Modelling the Bermuda sloop in Blender

A checklist for the first real ship model, built so it drops into the game's existing code. The goal of this
first model is to prove the art pipeline and set the game's look; it does not have to be perfect.

## 1. References

- **Hull lines:** Howard Chapelle, *The Search for Speed Under Sail, 1700–1855* and *The History of American
  Sailing Ships*, both include plans of Bermuda and Jamaica sloops. Royal Museums Greenwich (National Maritime
  Museum) has 18th-century Admiralty plans of small sloops online.
- In Blender: **Add → Image → Reference** for the side (sheer) plan, the top (half-breadth) plan and the body plan,
  each placed in its matching view and scaled so the ship is the right length.

## 2. Units, scale and orientation

- **1 Blender unit = 1 metre** (Scene Properties → Units → Metric, scale 1.0).
- **Waterline at Z = 0.** The hull below Z = 0 is under water; the game floats the ship at that level.
- **Bow pointing to Blender's −Y** (towards you in Front view, numpad 1). Port is −X, starboard is +X.
  The glTF exporter converts to Y-up; the first import will confirm the bow points the right way in the game,
  and a one-line rotation in code fixes it if not.
- **Origin of the ship at (0, 0, 0)**: on the centreline, at the waterline, about midships.

## 3. Size (match the current game so nothing else changes)

| Measurement | Value |
| --- | --- |
| Length on deck | ≈ 17.4 m (stern at −8.0, stem at +9.4 along the length) |
| Beam | ≈ 6.1 m |
| Freeboard (waterline to top of rail), midships | ≈ 1.75 m, rising towards bow and stern |
| Deck height above waterline | ≈ 1.3 m |
| Draught | ≈ 1.5 m forward to 2.1 m aft (Bermuda sloops dragged their keel aft) |
| Mast | 3.6 m forward of midships, ≈ 24 m tall above the deck, slight rake aft is fine |
| Bowsprit | from the stem to ≈ 17.5 m forward of midships |
| Boom | ≈ 15 m, about 2.8 m above the deck, overhanging the stern |
| Gaff | from ≈ 14.6 m up the mast, angled up and aft to ≈ 10 m behind the mast |
| Guns | 4 a side, at 3.0, 0.4, −2.2 and −4.8 m along the length (bow to stern) |

## 4. Parts and names

Name the objects exactly like this; the code will look them up by name.

| Object | Notes |
| --- | --- |
| `hull` | Outer hull and bulwarks, one mesh. Mirror modifier while modelling, then apply it |
| `deck` | Deck planking, separate so it can have its own material |
| `transom` | Flat stern panel (can be part of `hull` if you prefer) |
| `mast`, `bowsprit`, `tiller`, `cabin` | Simple meshes, parented to nothing |
| `main_pivot` | **Empty** on the mast's centre line at deck level. Parent `boom` and `gaff` to it: the game swings this to trim the mainsail |
| `boom`, `gaff` | Children of `main_pivot` |
| `top_pivot` | **Empty** on the mast's centre line at deck level. Parent `topsail_yard` to it: the game braces this round |
| `topsail_yard` | Child of `top_pivot` |
| `gun_P1` … `gun_P4`, `gun_S1` … `gun_S4` | Port and starboard guns, bow to stern. Origin at the trunnions, barrel pointing outboard |
| `muzzle_P1` … `muzzle_S4` | **Empties** at each muzzle mouth: where shot and smoke start |
| `flag_mast_head` | **Empty** at the masthead: where the flag flies |
| `sail_main_tack`, `sail_main_throat`, `sail_main_peak`, `sail_main_clew` | **Empties** at the four corners of the mainsail (tack at the foot of the mast, clew at the boom end) |
| `sail_jib_tack`, `sail_jib_head` | **Empties** at the bowsprit end and the jib's head on the mast |

**Don't model the sails as final meshes yet.** The game generates billowing, tearing, wind-driven sails itself;
it only needs the corner empties to know where they go. A flat sail mesh is fine as a visual guide, named `ref_*`
so the game ignores it. Leave out the standing rigging for now too; the game draws it.

## 5. Detail budget (it runs in a browser)

- Whole ship under **15,000 triangles**; hull about 3,000–6,000.
- **Four materials:** `wood_hull`, `wood_deck`, `iron` (guns, fittings), `rope_canvas`.
- Textures **1024×1024** (2048 at most), PBR: base colour, roughness, normal. Poly Haven and ambientCG have free
  wood and metal textures.
- Bevel edges slightly instead of adding loops; let normal maps carry the fine detail (planks, nail heads).

## 6. Export

1. Select all the ship's objects and apply transforms: **Object → Apply → All Transforms** (empties included).
2. **File → Export → glTF 2.0**, format **glTF Binary (.glb)**.
3. Options: *Include → Selected Objects*; *Transform → +Y Up* (on); *Data → Mesh → Apply Modifiers* (on);
   *Materials → Export*; leave compression off for the first try.
4. Save as `public/models/sloop.glb` in this repository and commit it.

Then tell Claude it's there: the next step is loading it with Babylon's glTF loader, swapping it in for the
procedural hull and spars, and wiring the pivots, guns, muzzles and sail corners into the existing code.

## 7. A sensible order of work

1. Reference images in place and scaled.
2. Block out the hull: half a hull with a Mirror modifier, shaped against the plans; keep it low-poly.
3. Deck, bulwarks, transom.
4. Mast, bowsprit, boom, gaff, yard, with the two pivot empties.
5. Guns and muzzle empties, then the sail-corner and masthead empties.
6. Materials and textures.
7. Export, commit, and test in the game. Expect one round of fixes for orientation or scale.
