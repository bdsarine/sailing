// @ts-nocheck
// The port island's town and forts: the raid's own buildings (land/kit/buildings.ts buildTown), plastered and tiled
// houses, the church, the governor's house, the waterfront and quay, the castle, the east fort and the battery, in the
// kit's far version (kit/townData.ts opt.far: the same houses in the same colours, without the props too small to see from
// a ship). On top, for the battle: the King's colours over each fort (big, as garrison colours were, streaming downwind),
// the garrison at its posts as small figures that give the walls their scale, a fill light on the town's own materials
// (the battle's sky light is weak beside the raid's, and walls in shade would go brown and colourless), and its own
// lamps: a few lanterns and windows, dark by day and warm at dusk and at night.
import { B, C3, scene } from '../core';
import * as MAP from '../../land/terrain';
import { buildTown } from '../../land/kit/buildings';
import { batch, box, toMesh } from '../../land/kit/mesh';
import { hemi } from '../camera';
import { light } from '../light';
import { windTo } from '../world';

/** How the town is drawn from a ship; a worker making ctx.prepared.town must call townData(MAP, TOWN_OPT). */
export const TOWN_OPT = { far: true };
/** How much of the sky light the town's walls get in fill, on top of the battle's own (raid-like shading in shade). */
const FILL = 1.5;
/** Each material's shine [specular, power] (as kit/materials.ts means them: there the setting sits inside a comment, so the
 *  kit's materials shine white at 64, and a low sun behind the town blows its roofs and streets out to white). */
const SHINE = { plaster: [.02, 16], tiles: [.06, 20], wood: [.03, 16], stone: [.04, 16], rubble: [.03, 16], cobble: [.06, 30], thatch: [0, 16], iron: [.35, 40], dark: [.05, 30], cloth: [0, 16] };
/** The lamps' glow by time of day (0 by day). */
const LAMP = { dusk: .55, afterglow: .8, night: 1 };

export function drawTown(ctx) {
  const pre = ctx.prepared?.town;
  const KM = ctx.KM, mats = {}, fillMats = [];
  // the town's own copies of the kit's materials (the island's other parts keep theirs as they are)
  for (const k of ['plaster', 'tiles', 'wood', 'stone', 'rubble', 'cobble', 'thatch', 'iron', 'dark', 'cloth']) { const m = KM[k].clone('isleTown_' + k), [sp, pw] = SHINE[k]; m.specularColor = new C3(sp, sp, sp); m.specularPower = pw;
    // no relief maps (nothing to see of them from a ship), and the sun and the sky only: with the night's gun lamp as well the
    // shaders pass the limit on what a vertex can hand the fragment shader, and fail to link
    m.bumpTexture = null; m.maxSimultaneousLights = 2; mats[k] = m; fillMats.push(m); }
  const lamp = new B.StandardMaterial('isleTownLamps', scene); lamp.diffuseColor = new C3(.08, .07, .06); lamp.specularColor = new C3(0, 0, 0); lamp.backFaceCulling = false; lamp.maxSimultaneousLights = 2; mats.glow = lamp;
  const town = buildTown(scene, MAP, mats, pre && pre.far ? pre : null, TOWN_OPT);
  const meshes = town.meshes.slice();
  const flags = drawFlags(town.flags, mats), troops = drawTroops(town.posts, mats);
  if (flags) meshes.push(flags.pole, flags.cloth);
  if (troops) meshes.push(troops);
  let lit = null;
  const relight = () => { const k = hemi.intensity * FILL, c = hemi.diffuse, g = hemi.groundColor;
    const f = new C3((c.r * .75 + g.r * .25) * k, (c.g * .75 + g.g * .25) * k, (c.b * .75 + g.b * .25) * k);
    for (const m of fillMats) m.emissiveColor = f;
    if (flags) { const e = .45 * Math.min(1, hemi.intensity * 4); flags.mat.emissiveColor = new C3(f.r + e, f.g + e, f.b + e); }   // (cloth lets the light through: the colours read against the sun)
    const L = LAMP[light] ?? 0; lamp.emissiveColor = new C3(1.1 * L, .8 * L, .5 * L); lit = light + hemi.intensity; };
  relight();
  return { meshes, town, tris: town.tris, update: (t, cam) => { if (lit !== light + hemi.intensity) relight(); if (flags) flags.wave(t, ctx.root); } };
}

/* ---------- the King's colours ---------- */
// the cross of Burgundy: a red ragged saltire on white
function flagTex(scene) { const t = new B.DynamicTexture('isleFlagT', { width: 192, height: 128 }, scene, true), g = t.getContext();
  g.fillStyle = '#efe9db'; g.fillRect(0, 0, 192, 128); g.strokeStyle = '#b8222a'; g.fillStyle = '#b8222a'; g.lineCap = 'round'; g.lineWidth = 15;
  for (const [a, b, c, d] of [[22, 14, 170, 114], [170, 14, 22, 114]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
    // the stubs of lopped branches along each arm
    for (let k = 1; k < 8; k++) { const s = k / 8, x = a + (c - a) * s, y = b + (d - b) * s, nx = -(d - b), ny = c - a, L = Math.hypot(nx, ny), e = k & 1 ? 1 : -1;
      g.beginPath(); g.arc(x + nx / L * 8 * e, y + ny / L * 8 * e, 4.5, 0, 7); g.fill(); } }
  t.update(); return t; }

const FW = 6.6, FH = 4.4, POLE = 16, NU = 10, NV = 4;   // the castle's colours 6.6 x 4.4 m (they read at 300-800 m) on a 16 m staff; a smaller fort's smaller
const fsize = f => Math.max(.62, Math.min(1, Math.sqrt((f.f?.w || 24) * (f.f?.d || 24)) / 24));
/** o: the raid's own scene and wind (land/view.ts). A flag with .drop is lowered by that many metres. */
export function drawFlags(list, mats, o: any = {}) {
  const sc = o.scene || scene, wind = o.wind || windTo;
  if (!list || !list.length) return null;
  const P = batch(); for (const f of list) { const H = POLE * (.55 + .45 * fsize(f)); box(P, f.x, f.y + H / 2, f.z, .26, H, .26, [.42, .32, .22], 0, 1, ''); box(P, f.x, f.y + H + .2, f.z, .45, .4, .45, [.7, .6, .3]); box(P, f.x, f.y + .3, f.z, 1.2, .6, 1.2, [.8, .78, .74]); }
  const pole = toMesh(P, 'isleFlagPoles', sc, mats.wood);
  const mat = new B.StandardMaterial('isleFlagM', sc); mat.diffuseTexture = flagTex(sc); mat.backFaceCulling = false; mat.twoSidedLighting = true; mat.specularColor = new C3(0, 0, 0); mat.maxSimultaneousLights = 2;
  const n = (NU + 1) * (NV + 1), pos = new Float32Array(list.length * n * 3), col = new Float32Array(list.length * n * 4), nrm = new Float32Array(list.length * n * 3), uv = [], idx = [];
  list.forEach((f, k) => { const o = k * n; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { uv.push(i / NU, j / NV); col.set([1, 1, 1, 1], (o + j * (NU + 1) + i) * 4); }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = o + j * (NU + 1) + i, b = a + NU + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } });
  const cloth = new B.Mesh('isleFlags', sc), vd = new B.VertexData(); vd.positions = pos; vd.normals = nrm; vd.colors = col; vd.uvs = uv; vd.indices = idx; vd.applyToMesh(cloth, true);
  cloth.material = mat; cloth.isPickable = false; cloth.alwaysSelectAsActiveMesh = true; cloth.hasVertexAlpha = false;
  const wave = (t, root) => { // the wind in the map's frame (the island's node turns the map by its rotation.y)
    const a = root ? -root.rotation.y : 0, c = Math.cos(a), s = Math.sin(a), wl = Math.hypot(wind.x, wind.z) || 1;
    const dx = (wind.x * c + wind.z * s) / wl, dz = (-wind.x * s + wind.z * c) / wl, px = -dz, pz = dx;
    list.forEach((f, k) => { const o = k * n, ph = f.x * .1 + k * 1.7, sz = fsize(f), top = f.y + POLE * (.55 + .45 * sz) - .3 - (f.drop || 0), fw = FW * sz, fh = FH * sz;
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU, v = j / NV, q = o + j * (NU + 1) + i;
        const w = Math.sin(u * 5.5 - t * 3.1 + ph + v * .6) * (.15 + u * .75), w2 = Math.sin(u * 9 - t * 4.7 + ph * 1.3) * .12 * u, along = u * fw * (1 - .035 * Math.abs(w));
        pos[q * 3] = f.x + dx * along + px * (w + w2) * sz; pos[q * 3 + 1] = top - (1 - v) * fh - u * u * .5 * sz + Math.sin(u * 3 - t * 2.3 + ph) * .1 * u; pos[q * 3 + 2] = f.z + dz * along + pz * (w + w2) * sz;
        nrm[q * 3] = px; nrm[q * 3 + 1] = 0; nrm[q * 3 + 2] = pz;
        const sh = .8 + .2 * Math.cos(u * 5.5 - t * 3.1 + ph + v * .6); col[q * 4] = col[q * 4 + 1] = col[q * 4 + 2] = sh; } });
    cloth.updateVerticesData(B.VertexBuffer.PositionKind, pos); cloth.updateVerticesData(B.VertexBuffer.ColorKind, col); };
  wave(0, null); cloth.updateVerticesData(B.VertexBuffer.NormalKind, nrm); cloth.refreshBoundingInfo();
  return { pole, cloth, mat, wave };
}

/* ---------- the garrison at its posts ---------- */
// at a ship's distance a man is a few pixels: a coat, breeches and a hat in a handful of boxes are enough to give a wall
// its height. Infantry of the line in white coats, the gunners and officers in blue with red facings.
function drawTroops(posts, mats) {
  if (!posts || !posts.length) return null;
  const T = batch();
  for (const p of posts) { const ry = p.yaw || 0, y = p.y, blue = p.role === 'gunner' || p.role === 'officer', coat = blue ? [.18, .24, .45] : [.86, .84, .78], leg = blue ? [.62, .14, .12] : [.8, .78, .72];
    box(T, p.x, y + .42, p.z, .34, .84, .24, leg, ry, 1, 'b');                  // legs
    box(T, p.x, y + 1.18, p.z, .5, .72, .32, coat, ry, 1, 'b');                  // coat
    box(T, p.x, y + 1.66, p.z, .22, .26, .22, [.72, .52, .4], ry, 1, 'b');       // head
    box(T, p.x, y + 1.84, p.z, .46, .12, .42, [.08, .07, .07], ry, 1, '');        // hat
    if (p.role === 'sentry' || p.role === 'guard') { const f = Math.sin(ry), g = Math.cos(ry); box(T, p.x + g * .28, y + 1.35, p.z - f * .28, .05, 1.7, .05, [.3, .24, .18], ry, 1, ''); } }   // musket
  return toMesh(T, 'isleTroops', scene, mats.cloth);
}
