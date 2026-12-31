// @ts-nocheck
// Laying out a sample town: where its houses, things and plants stand, and where its paths run. For the samples of tortuga/, willemstad/ and nassau/.
//   put(piece, x, z, ry, o)     a building: x, z the middle of its FRONT; ry the way it faces (0: +z, Math.PI: the harbour at -z, PI/2: +x)
//   row(x0, z, ry, list)        houses side by side along a street, ry 0 or PI; a number is a gap, a house [piece, settings]
//   thing(piece, x, z, ry, o)   what is not a building
//   tree(k, v, x, z, s, tint)   a plant of kit/trees.ts: K[k][v] ('broad' 0..3, 'palm', 'under', 'bush', 'mangrove', 'tuft'), s its size, tint its colour
export const cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Smooth noise over the ground, 0..1. s: the size of its patches (m). */
export function patch(x, z, s = 10) { const i = Math.floor(x / s), j = Math.floor(z / s), u = sm(0, 1, x / s - i), v = sm(0, 1, z / s - j); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }
/** How far a place is from a line of points [[x, z] ...]. */
export function off(P, x, z) { let m = 1e9; for (let i = 0; i < P.length - 1; i++) { const [a, b] = P[i], [c, d] = P[i + 1], l = (c - a) ** 2 + (d - b) ** 2, t = l ? cl(((x - a) * (c - a) + (z - b) * (d - b)) / l, 0, 1) : 0; m = Math.min(m, Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t)); } return m; }
/** How trodden a place is, 0..1, by the paths [{ P: points, w: width }]. */
export const trod = (paths, x, z) => { let m = 0; for (const { P, w } of paths) m = Math.max(m, 1 - sm(w * .3, w * .8, off(P, x, z) + (patch(x, z, 1.7) - .5) * w * .35)); return m; };
/** Ground worn round the houses: strongest before the door, fading out over r metres. */
export function worn(B, x, z, r = 4) { let m = 0; for (const b of B) { const c = b.dz, s = b.dx, dx = x - b.x, dz = z - b.z, side = Math.abs(b.dx) > .5, w = side ? b.d : b.w, d = side ? b.w : b.d, u = Math.abs(dx * c - dz * s) - w / 2, v = dx * s + dz * c, q = Math.max(u, v > 0 ? v - d / 2 - r * .5 : -v - d / 2, 0); m = Math.max(m, 1 - sm(0, r, q + (patch(x, z, 2.3) - .5) * 1.6)); } return m; }

export function layout(PIECES, seed = 7) {
  const BUILDINGS = [], THINGS = [], TREES = []; let id = 0, sd = seed * 7919 % 2147483647; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const put = (piece, x, z, ry = Math.PI, o = {}) => { const q = PIECES[piece]; if (!q) throw Error('no piece called ' + piece); const w = o.w ?? q.w, d = o.d ?? q.d, dx = Math.abs(Math.sin(ry)) < 1e-9 ? 0 : Math.sin(ry), dz = Math.abs(Math.cos(ry)) < 1e-9 ? 0 : Math.cos(ry), side = Math.abs(dx) > .5; const b = { id: id++, name: q.title, piece, kind: q.kind, h: q.h, loot: q.group === 'house' || q.group === 'landmark' ? 1 : 0, search: 0, seed: id * 3.7 + 1, ...q.preset, ...o, x: x - dx * d / 2, z: z - dz * d / 2, w: side ? d : w, d: side ? w : d, dx, dz }; BUILDINGS.push(b); return b; };
  const row = (x0, z, ry, list) => { const f = Math.cos(ry) > 0 ? 1 : -1; let x = x0; list.forEach((q, i) => { if (typeof q === 'number') { x += q; return; } const [piece, o = {}] = q, w = o.w ?? PIECES[piece].w, lo = i === 0 || typeof list[i - 1] === 'number', hi = i === list.length - 1 || typeof list[i + 1] === 'number'; put(piece, x + w / 2, z - (o.back || 0) * f, f > 0 ? 0 : Math.PI, { ...(f > 0 ? { endL: lo, endR: hi } : { endL: hi, endR: lo }), ...o }); x += w; }); return x; };
  const thing = (piece, x, z, ry = 0, o = {}) => { if (!PIECES[piece]) throw Error('no piece called ' + piece); THINGS.push({ piece, x, z, ry, seed: THINGS.length * 2.9 + 3, ...o }); };
  const tree = (k, v, x, z, s = 1, tint = [1, 1, 1]) => { TREES.push({ k, v, x, z, s, tint }); };
  /** Whether a building's plot, with m metres round it, covers a place. */
  const taken = (x, z, m = 1.5) => BUILDINGS.some(b => { const side = Math.abs(b.dx) > .5, w = side ? b.d : b.w, d = side ? b.w : b.d, dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.dz - dz * b.dx) < w / 2 + m && Math.abs(dx * b.dx + dz * b.dz) < d / 2 + m; }) || THINGS.some(p => { const q = PIECES[p.piece]; return Math.hypot(x - p.x, z - p.z) < Math.max(p.w ?? q.w, p.d ?? q.d) / 2 + m * .6; });
  return { BUILDINGS, THINGS, TREES, put, row, thing, tree, taken, r }; }
