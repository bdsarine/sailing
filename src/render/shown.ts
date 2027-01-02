// @ts-nocheck
// Before every frame Babylon goes through all the meshes of a scene and asks of each whether its shaders and pictures are ready,
// and only then whether it is switched on. More than half of them are not (the ships sitting the fight out, the whole island
// while there is no port, the pieces kept in store). onlyShown() has it go through those that are on, and a few of the others in
// turn, so that these still get ready in the meantime for when they are wanted. (And none that only throw a shadow: layerMask 0.)
export function onlyShown(scene) {
  const list = { data: [], length: 0 }, TURN = 32; let turn = 0;
  scene.getActiveMeshCandidates = () => { const all = scene.meshes; let n = 0; turn = (turn + 1) % TURN;
    for (let i = 0; i < all.length; i++) if (all[i].layerMask !== 0 && (all[i].isEnabled() || i % TURN === turn)) list.data[n++] = all[i];
    if (list.data.length > n + 200) list.data.length = n;   // (let go of what is gone)
    list.length = n; return list; };
}
