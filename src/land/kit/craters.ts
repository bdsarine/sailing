// @ts-nocheck
// What a ball does to the ground, that stays through the raid: a shallow crater with the earth it threw out round it, a furrow where it
// skimmed, setts torn out of a street, a scoop out of a beach. All of them are one mesh, a fixed number of small patches laid
// on the lie of the land (MOST; the oldest is used again), with a low rim to catch the light; the pictures are scars.ts's.
import { B } from '../../game/core';
import { PHONE } from '../../render/device';
import { scarOf } from './scars';

const MOST = PHONE ? 28 : 72, M = 6, V = (M + 1) * (M + 1);
/** put(mesh, kind, numbers, from): writes part of a mesh's points (damage.ts). */
export function craters(scene, mat, put, hAt) {
  const m = new B.Mesh('kCraters', scene), I = []; for (let q = 0; q < MOST; q++) for (let k = 0; k < M; k++) for (let i = 0; i < M; i++) { const a = q * V + k * (M + 1) + i; I.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2); }
  for (const [kind, n] of [['position', 3], ['normal', 3], ['color', 4], ['uv', 2]]) m.setVerticesData(kind, new Float32Array(MOST * V * n), true); m.setIndices(I);
  m.material = mat; m.isPickable = false; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = true; m.doNotSyncBoundingInfo = true; m.alphaIndex = 0; m.isVisible = false;
  let n = 0; const P = new Float32Array(V * 3), N = new Float32Array(V * 3), C = new Float32Array(V * 4), U = new Float32Array(V * 2);
  return { mesh: m,
    /** At (x, z), the ball going (dx, dz) (level, unit). stuff: 'earth', 'sand', 'cobble', 'furrow'; k: its width against a six-pounder's. */
    dig(x, z, dx, dz, stuff, k = 1) { const S = scarOf({ sx: x, sy: 0, sz: z, ax: 0, ay: 1, az: 0, gx: dz, gz: -dx, stuff, k, id: x * 3.7 + z }), long = stuff === 'furrow', w = S.size, up = long ? .07 : stuff === 'sand' ? .16 : .13;
      const at = (a, c) => { const X = x + dz * a * w * (long ? .5 : 1) + dx * c * w, Z = z - dx * a * w * (long ? .5 : 1) + dz * c * w, r = long ? Math.abs(a) * 1.6 : Math.hypot(a, c), rim = Math.exp(-(((r - .24) / .09) ** 2)) * (Math.abs(c) < .4 ? 1 : 0) * up * k; return [X, hAt(X, Z) + .035 + rim, Z]; };
      for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) { const o = j * (M + 1) + i, a = i / M - .5, c = j / M - .5, p = at(a, c), e = .04, q = at(a + e, c), r = at(a, c + e); P.set(p, o * 3);
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) || 1; N[o * 3] = nx / l; N[o * 3 + 1] = ny / l; N[o * 3 + 2] = nz / l;
        C.fill(1, o * 4, o * 4 + 4); U[o * 2] = S.cu + (.004 + i / M * .992) / 4; U[o * 2 + 1] = S.cv + (.004 + j / M * .992) / 4; }
      const o = (n++ % MOST) * V; put(m, 'position', P, o * 3); put(m, 'normal', N, o * 3); put(m, 'color', C, o * 4); put(m, 'uv', U, o * 2); m.isVisible = true; },
    clear() { if (n) put(m, 'position', new Float32Array(MOST * V * 3), 0); n = 0; m.isVisible = false; } };
}
