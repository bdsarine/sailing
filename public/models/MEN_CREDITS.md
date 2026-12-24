# men.glb

Built by `tools/blender/build_men.py` (clip notes in `men.json`).

- Bodies, heads, legs, feet: **Ultimate Modular Men** by Quaternius (quaternius.com), CC0 1.0.
- Walking, jogging, running, starting, stopping, turning, standing, the sword stance and the cutlass strokes: real performers from the
  **Carnegie Mellon University Graphics Lab Motion Capture Database** (mocap.cs.cmu.edu), free for research and commercial use, in Bruce
  Hahne's BVH edition (github.com/una-dinosauria/cmu-mocap). `tools/blender/mocap.py` names the takes (subjects 2, 9, 16, 35, 69, 78, 91, 104, 127 and 132) and
  cuts the clips; the footwork of the strokes and the angle of the blade are added in `build_men.py`. The data used in this project was
  obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
- Two hits and a death: **Universal Animation Library** by
  Quaternius (quaternius.com), CC0 1.0, from the glTF copy at github.com/J-Ponzo/gltf-universal-animation-library, retargeted.
- Parry, block, a hit, two deaths, the backward walk, the musket and the work loop:
  **KayKit Character Animations** by Kay Lousberg (www.kaylousberg.com), CC0 1.0, retargeted.
- Costumes (coats, sashes, belts, boots, hair, beards, hats) and weapons: original designs modelled in the build scripts
  (`build_men.py`, `men_costumes.py`), no outside assets.
- The five `fighter_` figures: heads shaped (`tools/men/human_head.py`) from the **MakeHuman** base mesh and targets, CC0 1.0
  (github.com/makehumancommunity/makehuman, LICENSE.ASSETS.md), to look like the owner's five characters; hair, beards and hats are made
  in the build script; their clothes are made from the figures above.

The CMU data may be used in free or paid products but not sold on by itself as motion data. CC0 means no permission or credit is needed, in a free or a paid game; the credit is kept here as a courtesy.

`hands.glb` (the ships' crews in the battles) is made from `men.glb` by `tools/crew/build_hands.mjs`: the same bodies, costumes and clips made lighter, with the work
at guns, ropes, helm and shrouds, the rammer, the glass and the ropes added there (original). The same credits hold for it.
