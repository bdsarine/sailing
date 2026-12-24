// Bind-space tailoring for the shared men.glb rig. Do this once per look before instancing:
// details ride the skin, including on the compressed models in the packaged game.
import { B } from '../game/core';
import type { Mesh, Scene } from '../babylon';

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const bell = (x: number) => Math.exp(-x * x);

// A small seamless wash of coarse weathering and fine grain, mipmapped away at map scale.
export function cloth(scene: Scene) {
  const size = 256, rgb = new Uint8Array(size * size * 4);
  let seed = 711;
  const noise = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296 - .5;
  const grid = Float32Array.from({ length: 256 }, noise);
  const g = (x: number, y: number) => grid[(x & 15) + 16 * (y & 15)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x >> 4, v = y >> 4, a = (x & 15) / 16, b = (y & 15) / 16;
    const stain = (1-b) * ((1-a)*g(u,v) + a*g(u+1,v)) + b * ((1-a)*g(u,v+1) + a*g(u+1,v+1));
    const value = Math.min(255, 227 + stain * 41 + noise() * 39);
    rgb.set([value, value, value, 255], 4 * (x + size * y));
  }
  const tex = B.RawTexture.CreateRGBATexture(rgb, size, size, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  tex.wrapU = tex.wrapV = B.Texture.WRAP_ADDRESSMODE;
  return tex;
}

export function finishFigure(mesh: Mesh, reference: Mesh, linear = false) {
  const V = B.VertexBuffer;
  const p = mesh.getVerticesData(V.PositionKind, false, true), c = mesh.getVerticesData(V.ColorKind, false, true);
  const n = mesh.getVerticesData(V.NormalKind, false, true), joints = mesh.getVerticesData(V.MatricesIndicesKind);
  if (!p || !c || !n || !joints) return;
  const names = mesh.skeleton.bones.map(b => b.name);
  // Meshopt recentres and uniformly scales each skin independently. Recover
  // the original rig's metre coordinates from its two bind-pose wrists.
  const wrist = (model: Mesh, side: string) => model.skeleton.bones.find(b => b.name === 'Hand.' + side)
    ?.getAbsoluteInverseBindMatrix().clone().invert().getTranslation();
  const left = wrist(mesh,'L'), right = wrist(mesh,'R');
  const refL = wrist(reference,'L'), refR = wrist(reference,'R');
  const refScale = refL && refR ? (refL.x - refR.x) / 1.13568 : 1;
  const span = left && right ? left.x - right.x : 0;
  const scale = span > .001 ? 1.13568 / span : 1;
  const dx = span > .001 ? -(left.x + right.x) * .5 * scale : 0;
  const dy = span > .001 ? 1.43210 - left.y * scale : 0;
  const dz = span > .001 ? .08555 - left.z * scale : 0;
  const uv = new Float32Array(p.length / 3 * 2);
  const sums = new Map<number, number[]>(), weld: number[][] = [];
  const plain = mesh.name.startsWith('prop_');   // (a rope, a rammer: only put on the rig's scale and coloured)
  const own = mesh.name.startsWith('fighter_');   // (his head is made as it should look: tools/men/build_fighters.py)
  const blade = /^(pirate|militia|fighter)/.test(mesh.name), armed = !mesh.name.startsWith('folk');
  for (let i = 0; i < p.length / 3; i++) {
    const a = i * 3, b = i * 4;
    p[a] = p[a]*scale + dx;
    p[a+1] = p[a+1]*scale + dy;
    p[a+2] = p[a+2]*scale + dz;
    const x = p[a], y = p[a+1], z = p[a+2], ax = Math.abs(x);
    const bone = names[joints[b]], head = bone === 'Head';
    const r = c[b], g = c[b+1], blue = c[b+2];
    const metal = blue > .7 && r > .65 && g > .68;
    // Scale the entire head, hat and hair together around the base of the skull.
    if (span > .001 && head && !plain && !own) {
      const k = clamp((y - 1.51) / .07);
      p[a] *= 1 - .14 * k;
      p[a+1] -= (y - 1.56) * .12 * k;
      p[a+2] -= (z - .04) * .14 * k;
      // The source eyes are protruding black cubes. Recess them and narrow the lids.
      if (z > .125 && y > 1.682 && y < 1.711 && ax < .058 && r < .029 && blue > .009) {
        p[a+1] -= (y - 1.697) * .53;
        p[a+2] -= .003;
      }
    }
    if (span > .001 && !plain && (bone === 'Hand.R' || bone === 'Hand.L')) {
      const right = x < 0;
      // Rigid brass, steel and wood share the hand joint. Keep the grip straight.
      const prop = right && armed && (metal || (r > .68 && blue < .25 && g > .48) ||
        (blade ? Math.abs(r - .22) < .005 : Math.abs(r - .42) < .005 || Math.abs(r - .16) < .005));
      if (prop && blade) {
        if (metal && !mesh.name.startsWith('militia')) {
          // Join the six stepped sections of the cutlass into one tapered arc.
          const t = clamp(Math.round((z - .172) / .104) / 6);
          const edge = y > 1.462 - .07 * Math.max(0, t - 1/12) ** 2 ? 1 : -1;
          p[a+1] = 1.462 - .065 * t*t + edge * (.022 - .008*t - (t === 1 ? .012 : 0));
          p[a+2] = .165 + .63*t;
        }
        p[a] -= .035; p[a+1] -= .039;
      } else if (!prop && ax > .65 && ax < .86 && z < .21) {
        // Curve the fingers around the hilt. The free hand stays slightly flexed.
        const grip = right && armed, d = ax - .65;
        const angle = d * (grip ? 25 : 6), rad = grip ? .041 : .15;
        const h = y - 1.446 + rad;
        p[a] = Math.sign(x) * (.65 + Math.sin(angle) * h);
        p[a+1] = 1.446 - rad + Math.cos(angle) * h;
        if (grip) p[a+2] -= clamp((z - .13) * 15) * .055;
      }
    }
    // Every look uses the same animation palette, baked on the reference skin.
    if (refL && refR && span > .001) {
      p[a] = p[a]*refScale + (refL.x + refR.x)*.5;
      p[a+1] = (p[a+1]-1.43210)*refScale + refL.y;
      p[a+2] = (p[a+2]-.08555)*refScale + refL.z;
    }
    // Soften the facet breaks across duplicate vertices without welding UVs or colours.
    const key = Math.round(x*5000)*1e9 + Math.round(y*5000)*30000 + Math.round(z*5000);
    let v = sums.get(key);
    if (!v) { v = [0,0,0]; sums.set(key,v); }
    weld[i] = metal ? [n[a], n[a+1], n[a+2]] : v;
    v[0] += n[a]; v[1] += n[a+1]; v[2] += n[a+2];
    if (own && (head || bone === 'Neck')) uv[i*2] = uv[i*2+1] = .13;   // (no weave of cloth on a face)
    else { uv[i*2] = (x + z*.69) * 1.8; uv[i*2+1] = (y + z*.37) * 1.8; }
    // Salt-faded cloth, cool occlusion under the brim, belt and cuffs, earth at the hem.
    const dirt = clamp((.38 - y) * 3);
    let light = plain ? 1 : 1.105 - .25*dirt - .14*bell((y-.94)/.06) - .16*bell((y-1.51)/.045);
    if (head && z > .09 && !own) light -= .28*bell((y-1.7)/.027) + .14*bell((y-1.615)/.009);
    if (mesh.name.startsWith('pirate_lanky') && y > 1.005 && y < 1.54 && ax < .57 && blue > .06) {
      // Replace the triangle-by-triangle stripes with faded indigo linen.
      c[b] = .19; c[b+1] = .24; c[b+2] = .28;
    }
    for (let j = 0; j < 3; j++) {
      const tint = [1.02, .99, .95][j];
      const v = clamp((Math.pow(c[b+j], 1/2.2) * .93 + .045) * light * tint);
      c[b+j] = linear ? Math.pow(v, 2.2) : v;
    }
  }
  for (let i = 0; i < weld.length; i++) {
    const a = 3*i, v = weld[i], len = Math.hypot(...v) || 1;
    const dot = (n[a]*v[0] + n[a+1]*v[1] + n[a+2]*v[2]) / len;
    const mix = .95 * clamp((dot-.3)*2.8);
    for (let k=0; k<3; k++) n[a+k] += (v[k]/len - n[a+k])*mix;
  }
  mesh.setVerticesData(V.PositionKind, p);
  mesh.setVerticesData(V.NormalKind, n);
  mesh.setVerticesData(V.ColorKind, c);
  mesh.setVerticesData(V.UVKind, uv);
}
