// One instanced pair of hinged, strap-bound leaves per plunderable building.
import { B, V3 } from '../../game/core';
import { batch, box, toMesh } from './mesh';

export function buildDoors(scene, buildings, entrances, material) {
  const leaf = batch();
  for (let i = 0; i < 4; i++) {
    const tone = i % 2 ? .8 : .66;
    box(leaf,(i-1.5)*.25,.5,0,.244,1,.074,[tone,tone*.77,tone*.53],0,.78,'');
  }
  for (const y of [.19,.81]) box(leaf,0,y,0,.97,.038,.095,[.19,.18,.16],0,.6,'');
  const mesh = toMesh(leaf,'kTownDoors',scene,material);
  const data = new Float32Array(entrances.length * 32);
  const scale = new V3(), pos = new V3(), turn = new B.Quaternion(), matrix = new B.Matrix();
  const gone = new Uint8Array(entrances.length);
  const angles = new Float32Array(entrances.length).fill(-1);
  for (const d of entrances) buildings[d.id].entrance = d;
  function update(time: number) {
    let changed = false;
    for (let i = 0; i < entrances.length; i++) {
      const d = entrances[i], start = buildings[d.id].openedAt, lost = buildings[d.id].down || buildings[d.id].stove ? 1 : 0;
      const t = start == null ? 0 : Math.max(0,Math.min(1,(time-start)/.58));
      if (angles[i] === t && gone[i] === lost) continue;
      gone[i] = lost;
      angles[i] = t;
      changed = true;
      const a = t*t*(3-2*t) * 1.49;
      const side = d.w * (.5 - .25*Math.cos(a)), out = .071 + d.w*.25*Math.sin(a);
      scale.set(d.w*.49,d.h-.035,1); if (lost) scale.set(0,0,0);   // (down with its wall: kit/damage.ts)
      for (let k = 0; k < 2; k++) {
        const s = k ? 1 : -1;
        pos.set(d.x + d.nx*out + d.nz*side*s,d.y+.02,d.z + d.nz*out - d.nx*side*s);
        B.Quaternion.RotationYawPitchRollToRef(Math.atan2(d.nx,d.nz)+s*a,0,0,turn);
        B.Matrix.ComposeToRef(scale,turn,pos,matrix);
        matrix.copyToArray(data,32*i+16*k);
      }
    }
    if (changed) mesh.thinInstanceBufferUpdated('matrix');
  }
  mesh.thinInstanceSetBuffer('matrix',data,16,false);
  update(0);
  mesh.thinInstanceRefreshBoundingInfo();
  mesh.receiveShadows = true;
  return { mesh, update };
}
