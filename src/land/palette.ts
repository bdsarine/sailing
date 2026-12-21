// Only immutable CPU rows are reusable. Textures, animation groups and meshes belong to a scene.
let current: { url: string; layout: string; rows: Promise<Float32Array> } | undefined;

export function palette(url: string, layout: string, sample: () => Promise<Float32Array>) {
  if (current && current.url === url && current.layout === layout) return current.rows;
  const rows = Promise.resolve().then(sample);
  current = { url, layout, rows };
  rows.catch(() => { if (current?.rows === rows) current = undefined; });
  return rows;
}

export function flushLook(cr) {
  const { mesh, n } = cr;
  if (!n && cr.visible === false) return;
  if (cr.visible !== !!n) mesh.setEnabled(!!n);
  cr.visible = !!n;
  mesh.thinInstanceCount = n;
  if (!n) return; // Babylon uploads the entire reserved buffer for a zero count.
  mesh.thinInstanceBufferUpdated('matrix');
  mesh.thinInstancePartialBufferUpdate('bakedVertexAnimationSettingsInstanced', n, 0);
  cr.n = 0;
}
