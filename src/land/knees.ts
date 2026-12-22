// Retargeted locomotion and combat clips sometimes put a knee on the wrong
// side of the hip-to-ankle axis. Correct the baked palette once, before upload.
// Work in metres facing +Z, since the glTF skeleton has its own basis and scale.
import { Matrix, Quaternion, Vector3 as V } from '../babylon';
import type { Mesh } from '../babylon';

export function settleKnees(mesh: Mesh, data: Float32Array, per: number,
  clips: Record<string, { start: number; n: number }>) {
  const world = mesh.computeWorldMatrix(true).clone(), inverse = world.clone().invert();
  for (const side of ['L', 'R']) {
    const leg = ['UpperLeg','LowerLeg','Foot'].map(name =>
      mesh.skeleton.bones.find(b => b.name === name + '.' + side));
    if (leg.some(b => !b)) continue;
    const rest = leg.map(b => b.getAbsoluteInverseBindMatrix().clone().invert().getTranslation());
    const gaits = ['back'];   // (the recorded moves, tools/blender/mocap.py, have their own knees)
    // Only upright moves have a consistent forward knee direction. A fallen
    // character can roll onto his back, so leave the death clips alone.
    const combat = ['parry','block',
      'bayonet','fire','reload','hit','hit2','hit3','crouch'];
    for (const name of [...gaits, ...combat]) {
      const clip = clips[name];
      if (!clip) continue;
      for (let i = 0; i < clip.n; i++) {
        const offset = (j: number) => (clip.start + i)*per + leg[j].getIndex()*16;
        const matrices = leg.map((_,j) => Matrix.FromArray(data, offset(j)).multiply(world));
        const [hip,knee,ankle] = rest.map((p,j) => V.TransformCoordinates(p, matrices[j]));
        const axis = ankle.subtract(hip).normalize();
        const center = hip.add(axis.scale(V.Dot(knee.subtract(hip), axis)));
        const radius = V.Distance(knee, center);
        if (radius < .0001 || axis.y >= 0) continue;
        // The knee describes a circle about that axis. Keep a little of the
        // original outward swing while directing flexion along the stride.
        const pole = new V(0, axis.z, -axis.y).normalize();
        // A fighting stance has a wider base. Angle each knee slightly
        // outward in the bend plane, independent of the source knee flip.
        if (!gaits.includes(name)) {
          const outward = V.Cross(axis, pole).normalize().scale(side === 'L' ? .24 : -.24);
          pole.addInPlace(outward).normalize();
        }
        const bend = knee.subtract(center).normalize();
        const target = center.add(pole.add(bend.scale(.12)).normalize().scale(radius));
        // Pivot thigh about hip and shin about ankle. Leave the foot matrix
        // completely alone so the planted sole and toe roll are undisturbed.
        for (const j of [0,1]) {
          const pivot = j ? ankle : hip;
          const q = Quaternion.FromUnitVectorsToRef(knee.subtract(pivot).normalize(),
            target.subtract(pivot).normalize(), new Quaternion());
          const rotate = Matrix.Translation(-pivot.x,-pivot.y,-pivot.z)
            .multiply(Matrix.FromQuaternionToRef(q, new Matrix()))
            .multiply(Matrix.Translation(pivot.x,pivot.y,pivot.z));
          matrices[j].multiply(rotate).multiply(inverse).copyToArray(data, offset(j));
        }
      }
    }
  }
}
