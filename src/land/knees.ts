// The retargeted jog, sprint and retreat sometimes put a knee on the wrong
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
    for (const name of ['walk','jog','run','back']) {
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
