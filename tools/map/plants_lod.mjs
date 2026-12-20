// Adds simplified copies of every plant to public/models/plants.glb, for the raid's distance levels:
// <name>_lod1 (~25% of the triangles) and <name>_lod2 (~10%). Re-runnable: old _lod meshes are dropped first.
// The models are flat-shaded (every triangle its own corners), so corners at the same spot are welded before simplifying
// (else every edge is a border and nothing can collapse), and the result is unwelded again: each triangle gets its face
// normal and the colour of the corner it kept.
// usage: node tools/map/plants_lod.mjs [in.glb] [out.glb]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier, MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
await Promise.all([MeshoptSimplifier.ready, MeshoptDecoder.ready, MeshoptEncoder.ready]);
const IN = process.argv[2] || 'public/models/plants.glb', OUT = process.argv[3] || IN;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(IN), root = doc.getRoot(), buf = root.listBuffers()[0];
for (const n of root.listNodes()) if (/_lod\d$/.test(n.getName())) { const m = n.getMesh(); n.dispose(); if (m) m.dispose(); }
const LODS = [['_lod1', .25, .03], ['_lod2', .1, .07]];
for (const node of root.listNodes()) { const mesh = node.getMesh(); if (!mesh || /_lod\d$/.test(node.getName())) continue;
  for (const [suf, ratio, err] of LODS) { const lm = doc.createMesh(mesh.getName() + suf);
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION').getArray(), ix = p.getIndices() ? p.getIndices().getArray() : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
      const col = p.getAttribute('COLOR_0'), cs = col ? col.getElementSize() : 0, cv = [];
      const map = new Map(), wp = [], rep = [], wi = new Uint32Array(ix.length);
      for (let i = 0; i < ix.length; i++) { const v = ix[i], k = pos[v * 3].toFixed(4) + ',' + pos[v * 3 + 1].toFixed(4) + ',' + pos[v * 3 + 2].toFixed(4);
        let w = map.get(k); if (w === undefined) { w = wp.length / 3; map.set(k, w); wp.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); rep.push(v); } wi[i] = w; }
      const [si] = MeshoptSimplifier.simplify(wi, new Float32Array(wp), 3, Math.max(3, Math.floor(ix.length * ratio / 3) * 3), err, ['Prune']);
      const P = new Float32Array(si.length * 3), N = new Float32Array(si.length * 3), C = col ? new Float32Array(si.length * cs) : null;
      for (let t = 0; t < si.length; t += 3) { const a = si[t] * 3, b = si[t + 1] * 3, c = si[t + 2] * 3;
        const ux = wp[b] - wp[a], uy = wp[b + 1] - wp[a + 1], uz = wp[b + 2] - wp[a + 2], vx = wp[c] - wp[a], vy = wp[c + 1] - wp[a + 1], vz = wp[c + 2] - wp[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        for (let q = 0; q < 3; q++) { const w = si[t + q], o = (t + q) * 3; P[o] = wp[w * 3]; P[o + 1] = wp[w * 3 + 1]; P[o + 2] = wp[w * 3 + 2]; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
          if (C) { col.getElement(rep[w], cv); for (let e = 0; e < cs; e++) C[(t + q) * cs + e] = cv[e]; } } }
      const lp = doc.createPrimitive().setMaterial(p.getMaterial())
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buf))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(N).setBuffer(buf));
      if (C) lp.setAttribute('COLOR_0', doc.createAccessor().setType(cs === 4 ? 'VEC4' : 'VEC3').setArray(C).setBuffer(buf));
      lm.addPrimitive(lp); console.log((mesh.getName() + suf).padEnd(14), ix.length / 3, '->', si.length / 3); }
    const ln = doc.createNode(node.getName() + suf).setMesh(lm).setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale());
    const parent = node.getParentNode(); if (parent) parent.addChild(ln); else for (const s of root.listScenes()) if (s.listChildren().includes(node)) s.addChild(ln); } }
await io.write(OUT, doc);
console.log('wrote', OUT);
