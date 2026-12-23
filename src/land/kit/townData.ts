// @ts-nocheck
// The town, after the reference paintings: plastered houses in warm colours with tiled hip roofs, carved wooden balconies,
// barred windows and shutters; a baroque church with a belfry tower and a dome; star forts of cut stone with bastions,
// sentry boxes, cordons, embrasures and cannon on carriages (and where their gunners stand); a stone quay wall with steps,
// wooden piers with rope rails, crates and barrels; cobbled streets with lanterns, market stalls and carts; and bridges.
// Everything is merged into one mesh per material (kit/mesh.ts), so the whole town costs about a dozen draw calls.
// Generate transferable vertex buffers and placement records without a scene.
import { batch, quad, tri, box, batter, cyl, rod, rope, hipRoof, gableRoof, pyramid, arch, disc, rot } from './primitives';
import { rowboat } from './rowboat';
import { planTown } from './gardens';

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pick = a => a[Math.floor(r() * a.length)];
// wall washes (they tint near-white lime plaster): lime white, cream, ochre, deep ochre, salmon, faded red, blue-grey, pale green-grey;
// the textures carry the real colour of stone, tile, wood and thatch, so those vertex colours stay near white
const WALLS = [[.97, .95, .9], [.96, .9, .78], [.95, .82, .6], [.9, .72, .5], [.95, .78, .66], [.86, .6, .5], [.8, .85, .87], [.86, .88, .8], [.97, .93, .84], [.93, .86, .72]];
const STONE = [1, .97, .93], STONE2 = [.86, .83, .78], DARK = [.07, .06, .06], WOOD = [.66, .52, .38], WOODD = [.44, .33, .23], IRON = [.12, .12, .13], TILE = [1, .95, .9], THATCH = [1, .96, .88];
const SHUT = [[.25, .42, .32], [.22, .34, .5], [.45, .3, .18], [.58, .24, .18], [.3, .45, .48]];
const CLOTH = [[.86, .3, .22], [.9, .82, .62], [.3, .45, .62], [.86, .6, .24], [.42, .55, .35], [.92, .9, .84]];

/** The town's vertex data. opt.far: the version seen from a ship (300 m and more): props too small to read from there
 *  (lanterns, barrels, crates, carts, stalls, signs, awnings, shot, ropes, balusters, window reveals and frames, kerbs)
 *  are left out or drawn flat, the same houses in the same colours (the random sequence is kept), and lights are kept
 *  for a few lanterns and some windows (in the glow batch) to light the town at night. */
export function townData(M, opt = {}) {
  seed = 11; const FAR = !!opt.far;
  const { BUILDINGS, FORTS, hAt, coastD, QUAY, PIERS, SEAWALL, STREETS, BRIDGES, PLAZA, riverAt } = M;
  let PL = batch(), TL = batch(), WD = batch(), ST = batch(), RB = batch(), CB = batch(), TH = batch(), IR = batch(), DK = batch(), GL = batch(), CL = batch();
  const GW = batch(), GI = batch();   // the forts' guns, apart from the rest so that they can recoil (buildings.ts); far: with the rest
  // far: a batch that keeps nothing, and a way to run a prop with every batch swapped for it (so its random draws still happen)
  const NUL = (() => { const a = { push() { return 0; }, length: 0 }; return { p: a, n: a, c: a, u: a, i: a }; })();
  const mute = fn => (...a) => { const sv = [PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL]; PL = TL = WD = ST = RB = CB = TH = IR = DK = GL = CL = NUL;
    try { return fn(...a); } finally { [PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL] = sv; } };
  // far: which lights burn at night (a steady pick by place, not the random sequence)
  const hash2 = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  const WARM = [[1, .8, .5], [1, .7, .38], [.95, .62, .3], [1, .86, .6]], warm = (x, z, k = 1) => WARM[Math.floor(hash2(z, x) * 4)].map(v => v * k);
  const posts = [], flags = [], towers = {}, entrances = [];
  // What a walking man can't go through besides the houses (stalls, carts, posts, the fountain, a fort's bastions): boxes
  // on the ground, w along x and d along z before turning by ry, handed to the walkers' map (nav.ts addSolids).
  const solids = [], solid = (x, z, w, d = w, ry = 0) => { solids.push({ x, z, w, d, ry }); };
  // The doors, porches and galleries along the streets ([x, z, nx, nz, width, how far out]): lamps and stalls keep off them.
  const fronts = [], front = (x, z, nx, nz, w, d) => { fronts.push([x, z, nx, nz, w, d]); };
  // Carry the exact skew, setback and sill from the generated facade to the raid.
  function entrance(b, x, z, nx, nz, y, w, h) {
    if (FAR || !b?.loot) return false;
    x += nx * .16; z += nz * .16;
    entrances.push({ id: b.id, x, z, nx, nz, y, w, h });
    box(DK, x, y + h/2, z, w, h, .025, [.022,.017,.015], Math.atan2(nx,nz));
    return true;
  }
  const groundMin = (x, z, w, d, ry = 0) => { const f = rot(x, z, ry); let m = 1e9; for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const p = f(a * w / 2, 0, c * d / 2); m = Math.min(m, hAt(p[0], p[2])); } return m; };

  // the ground a house's front stands on: the highest along its foot, just outside the wall (the floor goes here, so no door
  // is sunk below its street; the walls run down to the lowest ground under the plan)
  const frontY = (W, sa, sb) => { let m = -1e9; for (let k = 0; k <= 4; k++) for (const t of [-.3, -.9]) { const q = W(sa + (sb - sa) * k / 4, t, 0); m = Math.max(m, hAt(q[0], q[2])); } return m + .1; };

  // the gable ends under a gableRoof (same arguments), in plaster rather than in the roof's tile texture
  function gableEnds(T, x, y, z, w, d, h, o, col, ry = 0) { const f = rot(x, z, ry), e = d / 2 + o, ai = w / 2, ei = d / 2, top = y + h * ei / e;
    tri(T, f(ai, y, -ei), f(ai, y, ei), f(ai, top, 0), col, 4); tri(T, f(-ai, y, ei), f(-ai, y, -ei), f(-ai, top, 0), col, 4); }
  const tint = (c, a, b) => { const k = a + r() * b; return c.map(v => v * k); };   // one random shade for all three channels (not a random hue)
  /* ---------- windows, doors, balconies ---------- */
  // a wall face: centre (x, z), outward (nx, nz), width L; adds windows on each storey
  function windowRow(x, z, nx, nz, L, y, n, kind, shut, skipMid = 0) {
    const tx = -nz, tz = nx;
    for (let k = 0; k < n; k++) { const o = (k + .5) / n * L - L / 2; if (skipMid && Math.abs(o) < skipMid) continue;
      const wx = x + tx * o + nx * .03, wz = z + tz * o + nz * .03, ry = Math.atan2(nx, nz), H = kind === 'tall' ? 2.1 : 1.3, W = kind === 'tall' ? .95 : .85;
      box(DK, wx, y + H / 2, wz, W, H, .06, DARK, ry);
      box(ST, wx + nx * .05, y - .06, wz + nz * .05, W + .3, .12, .22, STONE, ry);                  // sill
      box(ST, wx + nx * .04, y + H + .1, wz + nz * .04, W + .36, .2, .14, STONE, ry);              // lintel
      if (kind !== 'tall') for (const e of [-1, 1]) box(WD, wx + tx * e * (W / 2 + .24) + nx * .05, y + H / 2, wz + tz * e * (W / 2 + .24) + nz * .05, .44, H + .05, .05, shut, ry); // shutters
      if (kind === 'barred') for (let b = -1; b <= 1; b++) rod(IR, [wx + tx * b * .26 + nx * .1, y, wz + tz * b * .26 + nz * .1], [wx + tx * b * .26 + nx * .1, y + H, wz + tz * b * .26 + nz * .1], .025, 4, IRON);
    } }
  function door(x, z, nx, nz, y, W, H, wood = WOODD, stone = true, building = null) { front(x, z, nx, nz, W + 1, 2.6); const ry = Math.atan2(nx, nz);
    box(DK, x + nx * .03, y + H / 2, z + nz * .03, W + .1, H, .06, DARK, ry);
    if (!entrance(building,x,z,nx,nz,y,W,H)) box(WD, x + nx * .08, y + H / 2 - .05, z + nz * .08, W, H - .1, .06, wood, ry);
    if (stone) { const tx = -nz, tz = nx; for (const e of [-1, 1]) box(ST, x + tx * e * (W / 2 + .14) + nx * .06, y + H / 2, z + tz * e * (W / 2 + .14) + nz * .06, .28, H, .16, STONE, ry);
      box(ST, x + nx * .06, y + H + .14, z + nz * .06, W + .56, .28, .18, STONE, ry); } }
  // a wooden balcony along a wall at floor height y: slab, brackets, balusters, rail; roofed (a lean-to of tile) if `roofed`
  function balcony(x, z, nx, nz, L, y, roofed, col = WOOD) { const ry = Math.atan2(nx, nz), tx = -nz, tz = nx, D = 1.1;
    windowBox(x,y+.93,z,nx,nz,L,D+.11);
    box(WD, x + nx * D / 2, y, z + nz * D / 2, L, .14, D, col, ry, 2, '');
    if (FAR) { box(WD, x + nx * (D - .06), y + .55, z + nz * (D - .06), L + .1, .9, .1, col.map(v => v * .8), ry, 1, 'b');
      if (roofed) { const f = rot(x, z, ry), a = L / 2 + .2; for (const o of [-L / 2 + .1, L / 2 - .1]) box(WD, x + tx * o + nx * (D - .05), y + 1.15, z + tz * o + nz * (D - .05), .14, 2.3, .14, col, ry, 1, 'b');
        quad(TL, f(-a, y + 2.35, D + .35), f(a, y + 2.35, D + .35), f(a, y + 2.9, -.05), f(-a, y + 2.9, -.05), TILE, 1); } return; }
    for (let o = -L / 2 + .4; o <= L / 2 - .3; o += 1.6) { const bx = x + tx * o, bz = z + tz * o; rod(WD, [bx + nx * .05, y - .7, bz + nz * .05], [bx + nx * D * .9, y - .05, bz + nz * D * .9], .06, 4, WOODD); }
    const n = Math.max(2, Math.round(L / .22)); for (let k = 0; k <= n; k++) { const o = -L / 2 + L * k / n, bx = x + tx * o + nx * (D - .06), bz = z + tz * o + nz * (D - .06); rod(WD, [bx, y + .07, bz], [bx, y + .95, bz], .028, 3, col); }
    for (const e of [-1, 1]) { const o = e * L / 2; for (let d = .2; d < D; d += .25) rod(WD, [x + tx * o + nx * d, y + .07, z + tz * o + nz * d], [x + tx * o + nx * d, y + .95, z + tz * o + nz * d], .028, 3, col); }
    box(WD, x + nx * (D - .06), y + 1, z + nz * (D - .06), L + .1, .08, .12, WOODD, ry, 1, '');
    if (roofed) { for (const o of [-L / 2 + .1, L / 2 - .1]) rod(WD, [x + tx * o + nx * (D - .05), y, z + tz * o + nz * (D - .05)], [x + tx * o + nx * (D - .05), y + 2.3, z + tz * o + nz * (D - .05)], .07, 5, col);
      const f = rot(x, z, ry), a = L / 2 + .2; quad(TL, f(-a, y + 2.35, D + .35), f(a, y + 2.35, D + .35), f(a, y + 2.9, -.05), f(-a, y + 2.9, -.05), TILE, 1); } }
  function lantern(x, y, z, nx, nz) { if (FAR) { if (hash2(x, z) < .25) box(GL, x + nx * .55, y - .38, z + nz * .55, .42, .55, .42, warm(x, z)); return; }
    rod(IR, [x - nx * .22, y, z - nz * .22], [x + nx * .55, y, z + nz * .55], .03, 4, IRON); box(IR, x + nx * .55, y - .085, z + nz * .55, .26, .12, .26, IRON);   // (the bracket from the wall itself)
    box(GL, x + nx * .55, y - .35, z + nz * .55, .2, .41, .2, [1, .85, .55]); box(IR, x + nx * .55, y - .58, z + nz * .55, .24, .05, .24, IRON); }
  function barrel(x, y, z, s = 1, onSide = false) { if (onSide) { rod(WD, [x - .45 * s, y + .3 * s, z], [x + .45 * s, y + .3 * s, z], .3 * s, 8, [.48, .34, .2]); return; }
    cyl(WD, x, y, z, .27 * s, .32 * s, .45 * s, 8, [.48, .34, .2], false); cyl(WD, x, y + .45 * s, z, .32 * s, .27 * s, .45 * s, 8, [.48, .34, .2]); cyl(IR, x, y + .2 * s, z, .3 * s, .31 * s, .05, 8, IRON, false); cyl(IR, x, y + .7 * s, z, .31 * s, .3 * s, .05, 8, IRON, false); }
  // a deck plank: its top only (the deck's edge is one box under the lot)
  function plank(x, y, z, w, d, col, ry) { const f = rot(x, z, ry); quad(WD, f(-w / 2, y, -d / 2), f(w / 2, y, -d / 2), f(w / 2, y, d / 2), f(-w / 2, y, d / 2), col, 2); const k = WD.n.length - 12; if (WD.n[k + 1] < 0) for (let i = k; i < WD.n.length; i++) WD.n[i] = -WD.n[i]; }
  function crate(x, y, z, s = 1, ry = 0) { box(WD, x, y + .35 * s, z, .7 * s, .7 * s, .7 * s, tint([.62, .48, .3], .85, .25), ry, .7, ''); }
  function sacks(x, y, z) { for (let k = 0; k < 3; k++) box(CL, x + (k - 1) * .5, y + .18, z + (r() - .5) * .2, .45, .36, .7, [.78, .7, .52], r() * .4); box(CL, x, y + .5, z, .45, .3, .7, [.74, .66, .5], .2); }
  function cart(x, z, ry) { fixtures.push({ x, z, radius: 2.2 }); const y = hAt(x, z), f = rot(x, z, ry), P = (a, b, c) => f(a, b, c), mid = f(0, 0, 1); solid(mid[0], mid[2], 1.9, 4.4, ry);   // (the shafts reach out along +z)
    box(WD, x, y + 1, z, 1.5, .12, 2.4, WOOD, ry, 2, ''); for (const e of [-1, 1]) box(WD, ...P(e * .72, y + 1.25, 0), .08, .4, 2.4, WOOD, ry, 1, '');
    for (const e of [-1, 1]) { const c = P(e * .85, y + .62, -.2); const W2 = rot(c[0], c[2], ry + Math.PI / 2); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; rod(WD, c, [c[0] + Math.cos(ry) * 0 + Math.sin(ry) * Math.cos(a) * .6, y + .62 + Math.sin(a) * .6, c[2] + Math.cos(ry) * Math.cos(a) * .6], .03, 3, WOODD); }
      const ring = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 2; ring.push([c[0] + Math.sin(ry) * Math.cos(a) * .62, y + .62 + Math.sin(a) * .62, c[2] + Math.cos(ry) * Math.cos(a) * .62]); }
      for (let k = 0; k < 12; k++) rod(WD, ring[k], ring[k + 1], .05, 4, WOODD); }
    rod(WD, P(-.4, y + .95, 1.2), P(-.5, y + .3, 3.2), .05, 4, WOOD); rod(WD, P(.4, y + .95, 1.2), P(.5, y + .3, 3.2), .05, 4, WOOD);
    if (r() < .7) { crate(...P(-.3, y + 1.06, -.5), .9, ry); barrel(...P(.35, y + 1.06, .5), .8); } }
  function stall(x, z, ry, cloth) {
    fixtures.push({ x, z, radius: 2 }); solid(x, z, 2.9, 1.95, ry);
    const y = hAt(x,z), f = rot(x,z,ry);
    // High back rail, sagging stitched panels, scalloped canvas and a low counter.
    for (const c of [-.94,.94]) {
      const h = y + (c < 0 ? 2.8 : 2.27);
      for (const a of [-1.39,1.39]) rod(WD,f(a,y-.15,c),f(a,h+.08,c),.062,5,WOOD);
      rod(WD,f(-1.6,h,c),f(1.6,h,c),.055,5,WOODD);
    }
    const P = (u,v) => f(u,y + 2.84 - .65*v - .13*Math.sin(v*Math.PI) - .062*(1 - (u/1.65)**2),v*2.55 - 1.2);
    for (let j = 0; j < 9; j++) {
      const a = -1.65 + 3.3*j/9, b = a+3.3/9;
      const dye = j%2 ? [.98,.88,.69] : cloth;
      for (let k = 0; k < 3; k++) qn(CL,P(a,k/3),P(b,k/3),P(b,(k+1)/3),P(a,(k+1)/3),dye,up3);
      const A = P(a,1), B = P(b,1), end = p => [p[0],p[1]-.2,p[2]];
      qn(CL,A,B,end(B),end(A),dye,[Math.sin(ry),0,Math.cos(ry)]);
      tri(CL,end(A),end(B),f((a+b)/2,(A[1]+B[1])/2-.31,1.35),dye);
    }
    box(WD,x,y+.85,z,2.86,.13,1.64,WOOD,ry,2,'');
    for (const c of [-.68,.68]) {
      box(WD,...f(0,y+.52,c),2.62,.64,.09,WOOD,ry,2,'');
      for (const a of [-1.16,1.16]) box(WD,...f(a,y+.42,c),.13,.9,.14,WOODD,ry);
    }
    const goods = [[1,.55,.15],[.86,.24,.13],[.57,.73,.2],[.99,.79,.32]];
    for (let j = 0; j < 6; j++) {
      const u = (j%3-1)*.87, v = j < 3 ? -.38 : .38;
      const fruit = goods[Math.floor(r()*goods.length)], size = .105 + r()*.028, turn = r();
      box(WD,...f(u,y+.97,v),.83,.13,.7,WOODD,ry);
      for (let k = 0; k < 7; k++) {
        const a = k*Math.PI/3 + turn, d = k ? .227 : 0;
        ball(CL,...f(u+Math.cos(a)*d,y+(k ? 1.12 : 1.24),v+Math.sin(a)*d),size,fruit,5,3);
      }
    }
  }
  function lampPost(x, z) { fixtures.push({ x,z,radius:.7 }); solid(x, z, .25); const y = hAt(x, z); if (FAR) { if (hash2(x, z) < .4) box(GL, x, y + 3.3, z, .45, .55, .45, warm(x, z)); return; }
    cyl(IR, x, y, z, .09, .06, 3, 6, IRON); box(IR, x, y + 3.05, z, .34, .06, .34, IRON); box(GL, x, y + 3.3, z, .24, .4, .24, [1, .85, .55]); pyramid(IR, x, y + 3.5, z, .4, .25, IRON); }
  // a painted sign hanging from an iron bracket, square to the wall at (x, z), facing out along (nx, nz)
  function sign(x, y, z, nx, nz, col) { const ry = Math.atan2(nx, nz) + Math.PI / 2;
    rod(IR, [x - nx * .22, y, z - nz * .22], [x + nx * 1.25, y, z + nz * 1.25], .035, 4, IRON); rod(IR, [x - nx * .22, y - .45, z - nz * .22], [x + nx * .5, y, z + nz * .5], .025, 3, IRON);
    for (const k of [.45, 1.05]) rod(IR, [x + nx * k, y, z + nz * k], [x + nx * k, y - .16, z + nz * k], .012, 3, IRON);
    box(WD, x + nx * .75, y - .5, z + nz * .75, .9, .66, .06, col, ry, 1, ''); box(WD, x + nx * .75, y - .5, z + nz * .75, .78, .52, .08, col.map(v => v * .55 + .35), ry, 1, ''); }
  // a striped cloth awning over a shop front: from the wall at height y, sloping out d metres, L wide
  function awning(x, y, z, nx, nz, L, d = 1.7, cols = [[.86, .3, .22], [.93, .88, .76]]) { const tx = -nz, tz = nx, n = Math.max(2, Math.round(L / .55));
    for (let k = 0; k < n; k++) { const a = -L / 2 + L * k / n, b = -L / 2 + L * (k + 1) / n, P = (o, out, yy) => [x + tx * o + nx * out, yy, z + tz * o + nz * out];
      quad(CL, P(a, d, y - .55), P(b, d, y - .55), P(b, .02, y), P(a, .02, y), cols[k & 1]); quad(CL, P(a, d, y - .55), P(b, d, y - .55), P(b, d, y - .85), P(a, d, y - .85), cols[k & 1].map(v => v * .9)); }
    for (const e of [-1, 1]) rod(IR, [x + tx * e * L / 2 + nx * .02, y - .9, z + tz * e * L / 2 + nz * .02], [x + tx * e * L / 2 + nx * d, y - .55, z + tz * e * L / 2 + nz * d], .025, 3, IRON); }
  // a timber gallery on carved posts along a wall (the tavern balconies of the waterfront): posts at the street's edge carry a
  // beam and a balcony at floor height yf, balusters, upper posts and a tiled lean-to roof at yt; L long, d deep
  function gallery(x, z, nx, nz, L, y0, yf, yt, d = 1.8, col = WOOD) { front(x, z, nx, nz, L + .4, d + .2); const tx = -nz, tz = nx, ry = Math.atan2(nx, nz), P = (o, out, yy) => [x + tx * o + nx * out, yy, z + tz * o + nz * out];
    windowBox(x,yf+.88,z,nx,nz,L,d+.03);
    const n = Math.max(1, Math.round(L / 2.6));
    for (let k = 0; k <= n; k++) { const o = -L / 2 + .15 + (L - .3) * k / n, b = P(o, d - .15, 0);
      const g = Math.min(y0, hAt(b[0], b[2])); solid(b[0], b[2], .34, .34, ry);
      box(WD, b[0], (g + y0) / 2 + .12, b[2], .34, .24 + y0 - g, .34, WOODD, ry, 1, '');                                           // the post's foot
      rod(WD, [b[0], y0 + .24, b[2]], [b[0], yf - .45, b[2]], .11, 6, col);                                        // the shaft
      if (!FAR) for (const yy of [y0 + .9, yf - .9]) cyl(WD, b[0], yy, b[2], .14, .14, .14, 6, WOODD);                       // turned rings
      box(WD, b[0], yf - .32, b[2], .32, .26, .32, WOODD, ry, 1, '');                                              // the capital
      if (!FAR) { for (const e of [-1, 1]) rod(WD, [b[0], yf - 1.05, b[2]], P(o + e * .7, d - .15, yf - .2), .045, 4, WOODD);  // brackets
        rod(WD, [b[0] - nx * (d - .3), yf - .7, b[2] - nz * (d - .3)], [b[0], yf - .22, b[2]], .045, 4, WOODD); }
      rod(WD, [b[0], yf + .05, b[2]], [b[0], yt, b[2]], .075, 5, col); }                                         // the upper post
    box(WD, ...P(0, d - .15, yf - .14), L, .24, .22, WOODD, ry, 1, '');                                              // the beam
    box(WD, ...P(0, d / 2, yf), L, .12, d, col, ry, 2, '');                                                         // the floor
    if (FAR) box(WD, ...P(0, d - .1, yf + .5), L, .86, .08, col.map(v => v * .8), ry, 1, 'b');
    else { const nb = Math.round(L / .24); for (let k = 0; k <= nb; k++) { const b = P(-L / 2 + L * k / nb, d - .1, 0); rod(WD, [b[0], yf + .06, b[2]], [b[0], yf + .92, b[2]], .026, 3, col); } }
    box(WD, ...P(0, d - .1, yf + .96), L + .05, .08, .14, WOODD, ry, 1, ''); box(WD, ...P(0, d - .1, yf + .1), L, .06, .1, WOODD, ry, 1, '');
    quad(TL, P(-L / 2 - .2, d + .35, yt - .1), P(L / 2 + .2, d + .35, yt - .1), P(L / 2 + .2, -.05, yt + .55), P(-L / 2 - .2, -.05, yt + .55), tint(TILE, .92, .14), 1.2);
    quad(TL, P(-L / 2 - .2, d + .35, yt - .1), P(-L / 2 - .2, d + .35, yt - .22), P(L / 2 + .2, d + .35, yt - .22), P(L / 2 + .2, d + .35, yt - .1), TILE.map(v => v * .7), 1.2); }
  // a covered porch on posts (a single storey's soportal): posts at d, a tiled lean-to at yt
  function porch(x, z, nx, nz, L, y0, yt, d = 1.9) { front(x, z, nx, nz, L + .4, d + .2); const tx = -nz, tz = nx, ry = Math.atan2(nx, nz), P = (o, out, yy) => [x + tx * o + nx * out, yy, z + tz * o + nz * out], n = Math.max(1, Math.round(L / 2.8));
    for (let k = 0; k <= n; k++) { const b = P(-L / 2 + .15 + (L - .3) * k / n, d - .15, 0), g = Math.min(y0, hAt(b[0], b[2])); solid(b[0], b[2], .3, .3, ry); box(WD, b[0], (g + y0) / 2 + .12, b[2], .3, .24 + y0 - g, .3, WOODD, ry, 1, ''); rod(WD, [b[0], y0 + .24, b[2]], [b[0], yt - .1, b[2]], .1, 6, WOOD);
      box(WD, b[0], yt - .25, b[2], .28, .2, .28, WOODD, ry, 1, ''); }
    box(WD, ...P(0, d - .15, yt - .08), L, .2, .2, WOODD, ry, 1, '');
    quad(TL, P(-L / 2 - .2, d + .3, yt), P(L / 2 + .2, d + .3, yt), P(L / 2 + .2, -.05, yt + .6), P(-L / 2 - .2, -.05, yt + .6), tint(TILE, .92, .14), 1.2); }
  // a palm (a curved trunk of rings, a crown of drooping fronds) or a round-headed patio tree; static, in the town's own batches
  function farPalm(x, z, s = 1) { const y = hAt(x, z), lean = r() * Math.PI * 2, lx = Math.cos(lean), lz = Math.sin(lean), H = (6 + r() * 3) * s; let p = [x, y - .2, z];
    for (let k = 1; k <= 6; k++) { const t = k / 6, q = [x + lx * t * t * 1.4 * s, y + H * t, z + lz * t * t * 1.4 * s]; rod(WD, p, q, (.24 - t * .08) * s, 6, [.5, .43, .34].map(v => v * (k & 1 ? 1 : .88))); p = q; }
    const top = p, G = [[.3, .46, .18], [.36, .52, .2], [.26, .4, .16]];
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + r() * .4, ca = Math.cos(a), sa = Math.sin(a), L = (2.6 + r() * .9) * s, droop = .5 + r() * .5, col = G[k % 3];
      const pts = [0, .35, .7, 1].map(t => [top[0] + ca * L * t, top[1] + .3 * s * Math.sin(t * 2.2) - droop * L * t * t * .7, top[2] + sa * L * t]);
      for (let i = 0; i < 3; i++) { const w0 = .5 * s * Math.sin((i / 3) * Math.PI * .9 + .25), w1 = .5 * s * Math.sin(((i + 1) / 3) * Math.PI * .9 + .25), A = pts[i], Bq = pts[i + 1];
        quad(CL, [A[0] - sa * w0, A[1] - .06, A[2] + ca * w0], [Bq[0] - sa * w1, Bq[1] - .06, Bq[2] + ca * w1], [Bq[0] + sa * w1, Bq[1] - .06, Bq[2] - ca * w1], [A[0] + sa * w0, A[1] - .06, A[2] - ca * w0], col);
        quad(CL, [A[0], A[1] + .05, A[2]], [Bq[0], Bq[1] + .05, Bq[2]], [Bq[0] + sa * w1, Bq[1] - .06, Bq[2] - ca * w1], [A[0] + sa * w0, A[1] - .06, A[2] - ca * w0], col.map(v => v * 1.12)); } }
    cyl(CL, top[0], top[1] - .5 * s, top[2], .3 * s, .2 * s, .5 * s, 6, [.42, .36, .2]); }
  // a shade tree in a courtyard (a mango or a tamarind): a forked trunk, a crown of lumpy clumps, darker underneath
  function farPatioTree(x, z, s = 1) { const y = hAt(x, z), H = (2.4 + r()) * s, top = [x + (r() - .5) * .4, y + H, z + (r() - .5) * .4];
    rod(WD, [x, y - .2, z], top, .17 * s, 5, [.4, .33, .25]);
    const G = [[.2, .3, .12], [.25, .34, .14], [.18, .27, .11], [.27, .33, .16]];
    for (let k = 0; k < 7; k++) { const a = k / 6 * Math.PI * 2 + r() * .8, rr = k ? (1 + r() * .5) * s : 0, cx = top[0] + Math.cos(a) * rr, cz = top[2] + Math.sin(a) * rr, cy = top[1] + (k ? .3 + r() * .6 : 1.3) * s, R = (k ? 1 + r() * .5 : 1.5) * s;
      if (k && k < 4) rod(WD, top, [cx * .7 + top[0] * .3, cy - R * .5, cz * .7 + top[2] * .3], .07 * s, 4, [.38, .31, .23]);
      const k0 = CL.p.length / 3; ball(CL, cx, cy, cz, R, G[k % 4], FAR ? 5 : 6, FAR ? 3 : 4);
      for (let i = k0; i < CL.p.length / 3; i++) { const nx = CL.n[i * 3], ny = CL.n[i * 3 + 1], nz = CL.n[i * 3 + 2], f = 1 + .22 * Math.sin(nx * 5.3 + nz * 2.1 + k) * Math.cos(ny * 4.7 - nz * 3.3), sq = ny < 0 ? .7 : 1;
        CL.p[i * 3] = cx + nx * R * f; CL.p[i * 3 + 1] = cy + ny * R * f * sq * .8; CL.p[i * 3 + 2] = cz + nz * R * f; const sh = .72 + .38 * (ny * .5 + .5); CL.c[i * 4] *= sh; CL.c[i * 4 + 1] *= sh; CL.c[i * 4 + 2] *= sh; } } }
  // Send the gardeners' positions through the worker with the houses. Use the same
  // wind, alpha-cut foliage and distance levels as the surrounding jungle.
  const plants = [], fixtures = [];
  function plant(x, z, s, kind, rolls) {
    if (FAR) {
      const save = seed;
      if (Math.abs(x - PLAZA.x) < 27.5 && Math.abs(z - PLAZA.z) < 27.5) ;   // (no crown over the square: gardens.ts keeps the same rule)
      else if (kind === 'palm') farPalm(x,z,s);
      else farPatioTree(x,z,s);
      seed = save;
    } else plants.push({ x, z, s, kind });
    // Preserve the old sequence for the next building, including its roof and doors.
    for (let i = 0; i < rolls; i++) r();
  }
  const palm = (x, z, s) => plant(x, z, s, 'palm', 29);
  const patioTree = (x, z, s) => plant(x, z, s, 'fruit', 28);
  // Garden detail uses its own stream so adding a flower doesn't move houses.
  let gardenSeed = 831;
  const sprout = () => (gardenSeed = gardenSeed * 16807 % 2147483647) / 2147483647;
  const flowers = [[.95,.32,.17], [.91,.19,.28], [1,.68,.17], [.95,.86,.67]];
  // Trailing leaves in front of a rail.
  function trail(x, y, z, nx, nz, length, color) {
    const point = (a,h,d) => [x - nz*a + nx*d,y + h,z + nx*a + nz*d];
    const steps = Math.ceil(length / .13);
    for (let j = 0; j < steps; j++) {
      const t = j / steps, h = -length*t, a = .08 * Math.sin(7*t), d = .1*t;
      const side = j % 2 ? -1 : 1, w = (.26 + .1*sprout())*(1 - .55*t);
      const mid = point(a,h,d), tip = point(a + side*w,h - w*.67,d + w*.42);
      const green = [.29,.47,.15].map(c => c*(.76 + sprout()*.42));
      tri(CL,mid,point(a + side*w*.58,h + .05,d + .07),tip,green);
      tri(CL,mid,tip,point(a + side*w*.25,h - .21,d + .09),green.map(c => c*.82));
      if (j < 3 || sprout() < .18) {
        const f = point(a + side*w*.55,h + .03,d + .15);
        ball(CL,...f,.075 + sprout()*.05,color,4,2);
      }
    }
  }
  function windowBox(x, y, z, nx, nz, width, depth) {
    if (width < 1.3 || sprout() < .25) return;
    const L = Math.min(width - .23,3.4), ry = Math.atan2(nx,nz);
    const cx = x + nx*depth, cz = z + nz*depth;
    box(WD,cx,y,cz,L,.27,.38,[.69,.44,.27],ry,1,'');
    box(WD,cx,y+.12,cz,L+.06,.07,.44,[.93,.74,.47],ry,1,'');
    const color = flowers[Math.floor(sprout()*flowers.length)], n = Math.ceil(L/.55);
    for (let i = 0; i < n; i++) {
      const a = ((i+.5)/n - .5)*L, px = cx-nz*a, pz = cz+nx*a;
      plants.push({ kind: 'window', x: px, z: pz, height: y+.14 });
      trail(px + nx*.24,y+.26,pz + nz*.24,nx,nz,.46 + sprout()*.72,color);
    }
  }
  // a ship's boat moored or drawn up (kit/rowboat.ts; from a ship, a plain lofted hull), now and then with a stubby mast
  function boat(x, y, z, ang, len = 6, mast = false, paint = [.25, .38, .5]) { const W = len * .26, Dp = len * .11, ux = Math.sin(ang), uz = Math.cos(ang), vx = uz, vz = -ux, N = 8, st = [];
    for (let i = 0; i <= N; i++) { const t = i / N, hw = W / 2 * Math.pow(Math.sin(Math.PI * Math.min(.98, .06 + t * .94)), .55) * (t > .5 ? 1 : .92 + t * .16), s = (t - .5) * len, sh = .25 * (2 * t - 1) ** 2;
      // bot: the floor, above the water she lies in; keel: the hull's bottom, under it; w: the floor's half width there
      const top = y + Dp * .55 + sh, bot = y - Dp * .25 + sh * .6, keel = bot - .32; st.push({ s, hw, top, bot, keel, w: hw * (1 - .45 * (top - bot) / (top - keel)) }); }
    const P = (s, o, yy) => [x + ux * s + vx * o, yy, z + uz * s + vz * o];
    if (!FAR) rowboat(WD, x, y - .27, z, ang, { len, beam: W, top: Dp * .55 + .25, paint, stations: 10, strakes: 5, fine: false });
    else for (let i = 0; i < N; i++) { const a = st[i], b = st[i + 1];
      for (const e of [-1, 1]) { const Q = [P(a.s, e * a.hw, a.top), P(b.s, e * b.hw, b.top), P(b.s, e * b.hw * .55, b.keel), P(a.s, e * a.hw * .55, a.keel)];
        e > 0 ? quad(WD, Q[0], Q[1], Q[2], Q[3], [.5, .36, .22], 1) : quad(WD, Q[1], Q[0], Q[3], Q[2], [.5, .36, .22], 1);
        const sb = [P(a.s, e * a.hw * 1.01, a.top), P(b.s, e * b.hw * 1.01, b.top), P(b.s, e * b.hw * .98, b.top - .14), P(a.s, e * a.hw * .98, a.top - .14)];
        e > 0 ? quad(WD, sb[0], sb[1], sb[2], sb[3], paint, 1) : quad(WD, sb[1], sb[0], sb[3], sb[2], paint, 1); }
      quad(WD, P(a.s, -a.w, a.bot), P(b.s, -b.w, b.bot), P(b.s, b.w, b.bot), P(a.s, a.w, a.bot), [.38, .27, .17], 1); }
    if (FAR) for (const t of [.3, .55, .78]) { const i = Math.round(t * N), a = st[i]; box(WD, ...P(a.s, 0, a.top - .2), .22, .06, a.hw * 2 - .1, [.56, .42, .27], ang, 1, ''); }
    if (mast) { const m = P(-len * .22, 0, st[3].bot); rod(WD, m, [m[0], m[1] + len * .9, m[2]], .07, 5, WOODD); rod(WD, [m[0] - ux * .1, m[1] + len * .8, m[2] - uz * .1], [m[0] + ux * len * .45, m[1] + len * .25, m[2] + uz * len * .45], .035, 4, WOODD);
      quad(CL, [m[0], m[1] + len * .8, m[2]], [m[0] + ux * len * .45, m[1] + len * .25, m[2] + uz * len * .45], [m[0] + ux * len * .4, m[1] + .9, m[2] + uz * len * .4], [m[0], m[1] + .9, m[2]], [.9, .86, .74]); } }
  const MAINS = STREETS.filter(s => s.main), onMain = (x, z) => MAINS.some(s => { const [a, c] = s.pts; return x > Math.min(a.x, c.x) - s.w / 2 - 1 && x < Math.max(a.x, c.x) + s.w / 2 + 1 && z > Math.min(a.z, c.z) - s.w / 2 - 1 && z < Math.max(a.z, c.z) + s.w / 2 + 1; });
  const SIGNS = [[.55, .2, .14], [.2, .3, .45], [.58, .46, .16], [.25, .38, .25], [.35, .2, .3]];

  /* ---------- hand-built houses: walls, roofs and openings that are not boxes ----------
     A house is built in its own frame W(s, t, y): s along its street front, t back from the front line, y up. Fronts are set
     back and skewed a little, every house picks its own height, roof kind (gable, hip, lean-to), pitch, overhang and sag,
     eaves (rafter tails or a moulded cornice), base (painted band, stone plinth or none), and its openings sit in deep
     reveals behind moulded surrounds, with shutters open, closed or ajar, iron bars or wooden rejas. */
  const frame = (ox, oz, ux, uz, nx, nz) => (s, t, y) => [ox + ux * s - nx * t, y, oz + uz * s - nz * t];
  const nrm = (a, b, d, want) => { const e1 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], e2 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map(q => q / l);
    return want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0 ? n.map(q => -q) : n; };
  // a quad with explicit uvs and one colour or one per corner, its normal turned toward `want`
  function qx(T, a, b, c, d, uv, cols, want) { const k = T.p.length / 3, n = nrm(a, b, d, want), many = Array.isArray(cols[0]);
    [a, b, c, d].forEach((q, i) => { const cc = many ? cols[i] : cols; T.p.push(q[0], q[1], q[2]); T.n.push(n[0], n[1], n[2]); T.c.push(cc[0], cc[1], cc[2], 1); T.u.push(uv[i][0], uv[i][1]); });
    T.i.push(k, k + 2, k + 1, k, k + 3, k + 2); }
  function tx3(T, a, b, c, uv, col, want) { const k = T.p.length / 3, n = nrm(a, b, c, want);
    [a, b, c].forEach((q, i) => { T.p.push(q[0], q[1], q[2]); T.n.push(n[0], n[1], n[2]); T.c.push(col[0], col[1], col[2], 1); T.u.push(uv[i][0], uv[i][1]); }); T.i.push(k, k + 2, k + 1); }
  // mesh.ts's quad (uvs in metres / ts), normal turned toward `want`
  const qn = (T, a, b, c, d, col, want, ts = 1) => { const k = T.n.length; quad(T, a, b, c, d, col, ts); if (T.n[k] * want[0] + T.n[k + 1] * want[1] + T.n[k + 2] * want[2] < 0) for (let i = k; i < T.n.length; i++) T.n[i] = -T.n[i]; };
  // plaster that isn't a whole wall (gables, piers, the church's front): move its uvs into the clean middle of the wall texture
  const midUV = (T, k0) => { for (let k = k0 * 2 + 1; k < T.u.length; k += 2) T.u[k] = .3 + (T.u[k] % .45 + .45) % .45; };
  const along = (ex, ez) => Math.atan2(-ez, ex);   // the ry that lays a box's width along (ex, ez)
  const jit = (c, a) => c.map(v => Math.min(1, v * (1 + (r() - .5) * a)));

  // walls round a four-cornered plan ([x, z] corners in order), foot y0, ground yg, eaves y1. The plaster's uvs run u = metres
  // / 6 round the walls and v from 0 at the ground to 1 at the eaves (the texture's damp foot and its streaks under the eaves);
  // vertex colour fades the wall a little toward the top (sun) and darkens it at the foot
  function shell(T, Q, y0, yg, y1, col, skip = '', uk = 6) { const cx = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4, cz = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4;
    const Hv = y1 - yg, lo = col.map(v => v*.76);
    const lit = col.map(v => Math.min(1,v*1.03)), eaves = col.map(v => v*.72);
    let u = r()*6;
    for (let i = 0; i < 4; i++) {
      const A = Q[i], Bq = Q[(i + 1) % 4], L = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]);
      // Keep the plaster UVs continuous across the shaded foot and the eaves.
      if (!skip.includes(i)) {
        const out = [(A[0]+Bq[0])/2-cx,0,(A[1]+Bq[1])/2-cz];
        const band = (bottom,top,c0,c1) => {
          const va = (bottom-yg)/Hv, vb = (top-yg)/Hv;
          qx(T,[A[0],bottom,A[1]],[Bq[0],bottom,Bq[1]],[Bq[0],top,Bq[1]],[A[0],top,A[1]],
            [[u/uk,va],[(u+L)/uk,va],[(u+L)/uk,vb],[u/uk,vb]],[c0,c0,c1,c1],out);
        };
        const lower = y0+Math.min(1.65,(y1-y0)*.38), upper = y1-Math.min(.78,(y1-y0)*.25);
        band(y0,lower,lo,col);
        band(lower,upper,col,lit);
        band(upper,y1,lit,eaves);
      }
      u += L; } }

  // a roof over the plan front (s0, f0)-(s1, f1), back at t = tb, eaves at ye. o: { roof: gable | hip | shed (low at the
  // front) | shedB (low at the back), pitch, over (eaves), sag (ridge), vl/vr (verges past the gable walls), tile, wall,
  // eaves: rafters | cornice, gT (batch for the gable walls) }
  function roof(W, s0, s1, f0, f1, tb, ye, o) {
    // the tiles lie a hand above the wall head, the boarding under the eaves a hand below the tiles (in one plane the two fight)
    const yw = ye, low = q => [q[0], q[1] - .14, q[2]]; ye += .1;
    const L = s1 - s0, p = o.pitch, ov = o.over, sag = o.sag || 0, kind = o.roof, ts = 1.2, tc = o.tile, GT = o.gT || PL;
    const fAt = s => f0 + (f1 - f0) * (s - s0) / L, dn = [0, -1, 0], up = [0, 1, 0];
    const tcol = k => jit(tc.map(v => v * k), .06), eav = tc.map(v => v * .55), soff = [.36, .28, .2];
    const slope = (A, Bq, C, D, uA, uB, len, ridgeA = uA, ridgeB = uB) => qx(TL, A, Bq, C, D, [[uA / ts, 0], [uB / ts, 0], [ridgeB / ts, len / ts], [ridgeA / ts, len / ts]], [tcol(.9), tcol(.9), tcol(1.04), tcol(1.04)], up);
    const lip = (A, Bq) => qn(TL, A, Bq, [Bq[0], Bq[1] - .15, Bq[2]], [A[0], A[1] - .15, A[2]], eav, [(A[0] + Bq[0]) / 2 - c0[0], 0, (A[2] + Bq[2]) / 2 - c0[2]], ts);   // the tiles' ends along the eaves
    const sof = (A, Bq, C, D) => qn(WD, low(A), low(Bq), low(C), low(D), soff, dn, 2);
    const ridge = (A, Bq, rr = .12) => rod(TL, A, Bq, rr, 4, tc.map(v => v * .9), ts);
    const c0 = W((s0 + s1) / 2, (fAt((s0 + s1) / 2) + tb) / 2, ye), gcol = o.wall, gk = GT.p.length / 3;
    const N = L > 4.5 ? 3 : 2, sgA = a => Math.sin(Math.PI * a) * sag, outS = e => { const a = W(0, 0, 0), b = W(e, 0, 0); return [b[0] - a[0], 0, b[2] - a[2]]; };
    if (kind === 'gable') {
      const vl = o.vl ?? .35, vr = o.vr ?? .35, F = [], R = [], Bk = [], Fw = [], Bw = [], ss = [];
      for (let i = 0; i <= N; i++) { const a = i / N, s = s0 - vl + a * (L + vl + vr), f = fAt(s), g = sgA(a), rise = (tb - f) / 2 * p; ss.push(s - s0 + vl);
        F.push(W(s, f - ov, ye - ov * p - g * .3)); R.push(W(s, (f + tb) / 2, ye + rise - g)); Bk.push(W(s, tb + ov, ye - ov * p - g * .3));
        Fw.push(W(Math.max(s0, Math.min(s1, s)), f, ye)); Bw.push(W(Math.max(s0, Math.min(s1, s)), tb, ye)); }
      for (let i = 0; i < N; i++) { const lf = Math.hypot((tb - fAt(s0)) / 2 + ov, (tb - fAt(s0)) / 2 * p + ov * p), lb = Math.hypot((tb - fAt(s0)) / 2 + ov, (tb - fAt(s0)) / 2 * p + ov * p);
        slope(F[i], F[i + 1], R[i + 1], R[i], ss[i], ss[i + 1], lf); slope(Bk[i + 1], Bk[i], R[i], R[i + 1], ss[i + 1] + 7, ss[i] + 7, lb);
        sof(F[i], F[i + 1], Fw[i + 1], Fw[i]); sof(Bk[i + 1], Bk[i], Bw[i], Bw[i + 1]); lip(F[i], F[i + 1]); lip(Bk[i + 1], Bk[i]); ridge(R[i], R[i + 1]); }
      for (const [s, a] of [[s0, vl / (L + vl + vr)], [s1, (L + vl) / (L + vl + vr)]]) { const f = fAt(s);
        tx3(GT, W(s, f, yw), W(s, tb, yw), W(s, (f + tb) / 2, ye - .05 + (tb - f) / 2 * p - sgA(a) * .9), [[0, .3], [(tb - f) / 6, .3], [(tb - f) / 12, .3 + (tb - f) * p / 12]], gcol, outS(s === s0 ? -1 : 1)); }
    } else if (kind === 'hip') {
      const fm = fAt((s0 + s1) / 2), half = (tb - fm) / 2, rl = Math.min(L / 2 - .05, half * (o.hipK || 1)), yr = ye + half * p, sr = sag * (L - 2 * rl > 2 ? 1 : 0);
      const E = (s, t) => W(s, t, ye - ov * p), FE = [], BE = [], R = [], FW = [], BW = [];
      for (let i = 0; i <= N; i++) { const a = i / N, se = s0 - ov + a * (L + 2 * ov), sw = s0 + a * L, rs = s0 + rl + a * (L - 2 * rl), g = sgA(a);
        FE.push(W(se, fAt(se) - ov, ye - ov * p - g * .3 * (i % N ? 1 : 0))); BE.push(W(se, tb + ov, ye - ov * p - g * .3 * (i % N ? 1 : 0)));
        R.push(W(rs, (fAt(rs) + tb) / 2, yr - sr * Math.sin(Math.PI * a))); FW.push(W(sw, fAt(sw), ye)); BW.push(W(sw, tb, ye)); }
      const len = Math.hypot(half + ov, half * p + ov * p);
      for (let i = 0; i < N; i++) { const ua = i / N * (L + 2 * ov), ub = (i + 1) / N * (L + 2 * ov);
        // Keep the courses parallel as the hip narrows toward its ridge.
        const ra = ov + rl + i / N * (L - 2 * rl), rb = ra + (L - 2 * rl) / N;
        slope(FE[i], FE[i + 1], R[i + 1], R[i], ua, ub, len, ra, rb);
        slope(BE[i + 1], BE[i], R[i], R[i + 1], ub + 5, ua + 5, len, rb + 5, ra + 5);
        sof(FE[i], FE[i + 1], FW[i + 1], FW[i]); sof(BE[i + 1], BE[i], BW[i], BW[i + 1]); lip(FE[i], FE[i + 1]); lip(BE[i + 1], BE[i]); if (rl < L / 2 - .1) ridge(R[i], R[i + 1]); }
      for (const [e0, e1, rr, w0, w1, k] of [[BE[0], FE[0], R[0], BW[0], FW[0], 0], [FE[N], BE[N], R[N], FW[N], BW[N], 1]]) { const wd = tb - fm + 2 * ov, lh = Math.hypot(rl + ov, half * p + ov * p);
        tx3(TL, e0, e1, rr, [[0, 0], [wd / ts, 0], [wd / 2 / ts, lh / ts]], tcol(.97), up); sof(e0, e1, w1, w0); lip(e0, e1); ridge(rr, e0, .1); ridge(rr, e1, .1); }
    } else {   // a lean-to: one slope, low side at the front (shed) or the back (shedB); the high wall and the side triangles in plaster
      const lowF = kind === 'shed', vl = o.vl ?? .25, vr = o.vr ?? .25, F = [], Bk = [], ss = [];
      for (let i = 0; i <= N; i++) { const a = i / N, s = s0 - vl + a * (L + vl + vr), f = fAt(s), g = sgA(a) * .5, rise = (tb - f) * p; ss.push(s - s0 + vl);
        if (lowF) { F.push(W(s, f - ov, ye - ov * p - g)); Bk.push(W(s, tb + .12, ye + rise + .12 * p - g)); } else { F.push(W(s, f - .12, ye + rise + .12 * p - g)); Bk.push(W(s, tb + ov, ye - ov * p - g)); } }
      const len = Math.hypot(tb - fAt(s0) + ov, (tb - fAt(s0)) * p + ov * p);
      for (let i = 0; i < N; i++) { if (lowF) { slope(F[i], F[i + 1], Bk[i + 1], Bk[i], ss[i], ss[i + 1], len); lip(F[i], F[i + 1]); sof(F[i], F[i + 1], W(Math.min(s1, s0 + ss[i + 1] - vl), fAt(s0 + ss[i + 1] - vl), ye), W(Math.max(s0, s0 + ss[i] - vl), fAt(s0 + ss[i] - vl), ye)); }
        else { slope(Bk[i + 1], Bk[i], F[i], F[i + 1], ss[i + 1], ss[i], len); lip(Bk[i + 1], Bk[i]); sof(Bk[i + 1], Bk[i], W(Math.max(s0, s0 + ss[i] - vl), tb, ye), W(Math.min(s1, s0 + ss[i + 1] - vl), tb, ye)); } }
      const rise = (tb - fAt(s0)) * p, hiT = lowF ? tb : f0, k0 = GT.p.length / 3;
      qx(GT, W(s0, hiT, yw), W(s1, lowF ? tb : f1, yw), W(s1, lowF ? tb : f1, ye + (tb - f1) * p), W(s0, hiT, ye + rise), [[0, .6], [L / 6, .6], [L / 6, .9], [0, .9]], gcol, lowF ? [W(0, 1, 0)[0] - W(0, 0, 0)[0], 0, W(0, 1, 0)[2] - W(0, 0, 0)[2]] : [W(0, 0, 0)[0] - W(0, 1, 0)[0], 0, W(0, 0, 0)[2] - W(0, 1, 0)[2]]);
      for (const s of [s0, s1]) { const f = fAt(s), rs = (tb - f) * p, uv = [[0, .3], [(tb - f) / 6, .3], [lowF ? (tb - f) / 6 : 0, .3 + rs / 6]]; tx3(GT, W(s, f, yw), W(s, tb, yw), lowF ? W(s, tb, ye + rs) : W(s, f, ye + rs), uv, gcol, outS(s === s0 ? -1 : 1)); }
    }
    midUV(GT, gk);
  }

  // a window or a door in a wall facing (nx, nz), its sill (or threshold) at y: the dark opening set back in deep reveals, a
  // moulded surround proud of the wall, a stone sill; o: { kind: win | door | plain, wall, stone (a cut-stone surround),
  // shut (colour), mode: open | closed | half, bars, reja (a wooden window cage on brackets), leaf (door colour), hood }
  function opening(x, z, nx, nz, y, Wd, Hd, o) {
    if (o.kind === 'door') front(x, z, nx, nz, Wd + 1, 2.6);
    const tx = -nz, tz = nx, ry = Math.atan2(nx, nz), P = (a, b, c) => [x + tx * a + nx * c, y + b, z + tz * a + nz * c], N = [nx, 0, nz];
    if (o.kind === 'plain' && shutIn(x + nx * .55, z + nz * .55, y)) return;   // a back door or window straight onto a neighbour's wall
    const door = o.kind === 'door', d = o.depth ?? (door ? .24 : .2), fw = o.fw ?? (o.stone ? .22 : .13), hw = Wd / 2, TF = o.stone ? ST : PL;
    const fc = o.stone ? STONE : o.wall.map(v => Math.min(1, v * 1.06)), rc = o.wall.map(v => v * .78);
    if (FAR) { // the opening flat on the wall (8 cm out, clear of the wall at a kilometre), shutters and door leaves flat on it;
      // some windows lit at night. The random draws of the full version are made all the same.
      const lit = !door && hash2(x * 1.7, z * 1.3 + y) < (o.kind === 'plain' ? .04 : .075), fo = .08;
      const gw = lit ? .15 : 0; qn(lit ? GL : DK, P(-hw - gw, -gw, fo), P(hw + gw, -gw, fo), P(hw + gw, Hd + gw, fo), P(-hw - gw, Hd + gw, fo), lit ? warm(x, z, .45 + .55 * hash2(z, y)) : DARK, N);
      if (o.kind === 'plain') return;
      if (!door) { jit(STONE, .1); if (r() < .65 && y - (o.yg ?? y - 9) > .9) r(); }
      if (o.shut) { const sh = o.shut, m = o.mode || 'open', ow2 = hw + (o.fw ?? (o.stone ? .22 : .13));
        if (m !== 'closed') for (const e of m === 'half' ? [1] : [-1, 1]) { const c = e * (ow2 + hw / 2 + .03); qn(WD, P(c - hw / 2, 0, fo + .02), P(c + hw / 2, 0, fo + .02), P(c + hw / 2, Hd, fo + .02), P(c - hw / 2, Hd, fo + .02), sh, N); }
        if (m !== 'open') for (const e of m === 'half' ? [-1] : [-1, 1]) { const c = e * hw / 2; qn(WD, P(c - hw / 2, 0, fo + .03), P(c + hw / 2, 0, fo + .03), P(c + hw / 2, Hd, fo + .03), P(c - hw / 2, Hd, fo + .03), sh.map(v => v * .92), N); } }
      if (o.reja) { tint(TILE, .9, .12); qn(WD, P(-hw - .15, -.1, fo + .04), P(hw + .15, -.1, fo + .04), P(hw + .15, .05, fo + .04), P(-hw - .15, .05, fo + .04), WOODD, N); }
      if (door && r() >= .25) qn(WD, P(-hw + .02, 0, fo + .02), P(hw - .02, 0, fo + .02), P(hw - .02, Hd - .03, fo + .02), P(-hw + .02, Hd - .03, fo + .02), o.leaf || WOODD, N);
      return; }
    qn(DK, P(-hw, 0, .01), P(hw, 0, .01), P(hw, Hd, .01), P(-hw, Hd, .01), DARK, N);
    const k0 = TF.p.length / 3;
    qn(TF, P(-hw, 0, .01), P(-hw, 0, d), P(-hw, Hd, d), P(-hw, Hd, .01), rc, [-tx, 0, -tz].map(v => -v));
    qn(TF, P(hw, 0, .01), P(hw, 0, d), P(hw, Hd, d), P(hw, Hd, .01), rc, [-tx, 0, -tz]);
    qn(TF, P(-hw, Hd, .01), P(hw, Hd, .01), P(hw, Hd, d), P(-hw, Hd, d), rc.map(v => v * .75), [0, -1, 0]);
    if (o.kind === 'plain') { if (TF === PL) midUV(PL, k0); box(ST, ...P(0, -.06, d * .5), Wd + .2, .12, d + .06, STONE2, ry, 3, '');
      if (Hd > 2) steps(P, y, hAt(x + nx * (d + .4), z + nz * (d + .4)), Wd, d, ry); return; }
    if (!door) qn(TF, P(-hw, 0, .01), P(hw, 0, .01), P(hw, 0, d), P(-hw, 0, d), rc.map(v => v * 1.1), up3);
    const ow = hw + fw, oh = Hd + fw * (door && o.stone ? 1.3 : 1), b0 = door ? 0 : -.02;
    for (const [a0, a1, y0, y1] of [[-ow, -hw, b0, oh], [hw, ow, b0, oh], [-hw, hw, Hd, oh]]) qn(TF, P(a0, y0, d), P(a1, y0, d), P(a1, y1, d), P(a0, y1, d), fc, N, 3);
    qn(TF, P(-ow, b0, 0), P(-ow, b0, d), P(-ow, oh, d), P(-ow, oh, 0), fc.map(v => v * .86), [-tx, 0, -tz], 3);
    qn(TF, P(ow, b0, 0), P(ow, b0, d), P(ow, oh, d), P(ow, oh, 0), fc.map(v => v * .86), [tx, 0, tz], 3);
    qn(TF, P(-ow, oh, 0), P(ow, oh, 0), P(ow, oh, d), P(-ow, oh, d), fc, up3, 3);
    if (TF === PL) midUV(PL, k0);
    if (o.hood) box(o.stone ? ST : PL, ...P(0, oh + .07, d * .5 + .04), ow * 2 + .24, .14, d + .14, fc, ry, 3, '');   // a little cornice over it
    if (!door) { box(ST, ...P(0, -.08, d * .55 + .03), Wd + fw * 2 + .14, .12, d * 1.1 + .1, jit(STONE, .1), ry, 3, '');  // the sill
      if (r() < .65 && y - (o.yg ?? y - 9) > .9) { const ln = .6 + r() * .7, k = PL.p.length / 3;   // the stain the rain washes down from it
        qx(PL, P(-hw - .04, -.14, .012), P(hw + .04, -.14, .012), P(hw * .5, -.14 - ln, .012), P(-hw * .5, -.14 - ln, .012), [[.1, .62], [.3, .62], [.25, .5], [.15, .5]], [o.wall.map(v => v * .8), o.wall.map(v => v * .8), o.wall, o.wall], N); } }
    if (o.shut) { const sh = o.shut, m = o.mode || 'open';
      if (m !== 'closed') for (const e of m === 'half' ? [1] : [-1, 1]) box(WD, ...P(e * (ow + hw / 2 + .03), Hd / 2, .04), hw, Hd, .05, sh, ry, 1, 'b');
      if (m !== 'open') for (const e of m === 'half' ? [-1] : [-1, 1]) box(WD, ...P(e * hw / 2, Hd / 2, .07), hw - .03, Hd - .04, .05, sh.map(v => v * .92), ry, 1, 'b'); }
    if (o.bars) for (let k = 1; k < 4; k++) rod(IR, P(-hw + Wd * k / 4, 0, d * .55), P(-hw + Wd * k / 4, Hd, d * .55), .02, 3, IRON);
    if (o.reja) { const out = d + .42, col = o.reja;   // the reja volada: a wooden cage on a sill board and brackets, a tiled hood
      box(WD, ...P(0, -.12, d + .2), Wd + .4, .12, .5, WOODD, ry, 1, ''); box(WD, ...P(0, Hd + .1, d + .2), Wd + .4, .1, .5, WOODD, ry, 1, '');
      for (const e of [-1, 1]) rod(WD, P(e * (hw - .05), -.5, d), P(e * (hw - .05), -.14, out - .05), .045, 3, WOODD);
      const nb = Math.max(4, Math.round(Wd / .16)); for (let k = 0; k <= nb; k++) { const a = -hw - .15 + (Wd + .3) * k / nb; rod(WD, P(a, -.06, out), P(a, Hd + .05, out), .022, 3, col); }
      for (const e of [-1, 1]) rod(WD, P(e * (hw + .15), -.06, d + .2), P(e * (hw + .15), Hd + .05, d + .2), .022, 3, col);
      qn(TL, P(-hw - .32, Hd + .2, out + .2), P(hw + .32, Hd + .2, out + .2), P(hw + .32, Hd + .62, d), P(-hw - .32, Hd + .62, d), tint(TILE, .9, .12), up3, 1.2); }
    if (door) { const lc = o.leaf || WOODD, open = r() < .25;
      if (!entrance(o.building,x,z,nx,nz,y,Wd,Hd)) for (const e of Wd > 1.3 ? [-1, 1] : [0]) { if (open && e > 0) continue; box(WD, ...P(e * Wd / 4, Hd / 2, .06), Wd > 1.3 ? Wd / 2 - .03 : Wd - .04, Hd - .03, .07, lc, ry, 1, 'b'); }
      // the threshold, and steps down to the street where the ground falls away
      const g = hAt(x + nx * (d + .5), z + nz * (d + .5)); box(ST, ...P(0, -.07, d + .14), Wd + .4, .16, .42, STONE2, ry, 3, 'b');
      steps(P, y, g, Wd, d, ry); }
  }
  const up3 = [0, 1, 0];
  let cur = null;   // the building being drawn
  const shutIn = (x, z, y) => BUILDINGS.some(b => b !== cur && b.kind !== 'fort' && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && y < hAt(b.x, b.z) + 1.6);
  // stone steps from a sill at y down to the ground at g (P: the opening's own frame)
  function steps(P, y, g, Wd, d, ry) { for (let k = 1; k <= Math.min(5, Math.floor((y - g) / .16)); k++) { const top = y - k * .17; box(ST, ...P(0, (top + g - .15) / 2 - y, d - .11 + k * .3), Wd + .4 + k * .12, top - g + .15, .32, STONE2, ry, 3, 'b'); } }

  // one house: plan s0..s1 along the street, D deep (back at t = D at most), on ground yg, walls h above it.
  // o: { id, main, plaza, row, endL, endR (exposed ends), doorAt (s), grand, hp (neighbour's eave, to differ from), wall, roof }
  function townHouse(W, s0, s1, D, yg, h, o) {
    const L = s1 - s0, id = o.id, two = h >= 5.6, y0 = (o.lo ?? yg) - .45, wall = o.wall || jit(WALLS[((id % WALLS.length) + WALLS.length) % WALLS.length], .06), shut = SHUT[((id * 3) % SHUT.length + SHUT.length) % SHUT.length];
    const arc = o.plaza && two, f0 = arc ? 0 : r() * .45, f1 = arc ? 0 : Math.max(0, Math.min(.5, f0 + (r() - .5) * .3)), tb = o.row && !o.grand && r() < .5 ? D - r() * 1.1 : D;
    if (arc) h = Math.max(h, 7.2);
    const ye = yg + h, fAt = s => f0 + (f1 - f0) * (s - s0) / L;
    const tk = r() < .25 ? .82 : r() < .2 ? 1.06 : 1, tile = jit([1 * tk, .95 * tk, .88 * tk], .08);
    const kind = o.roof || (r() < .62 ? 'gable' : r() < .7 ? 'hip' : 'shedB');
    const ro = { roof: kind, pitch: kind.startsWith('shed') ? .2 + r() * .08 : .38 + r() * .2, over: .45 + r() * .35, sag: .04 + r() * .1, tile, wall, vl: o.endL ? .35 : .02, vr: o.endR ? .35 : .02, hipK: .8 + r() * .4 };
    // walls (on the plaza the ground floor stands back behind an arcade)
    const ya = yg + (arc ? 4.1 : 0), Pl = (sa, sb, ta, tb2) => [W(sa, ta, 0), W(sb, tb2 ?? ta, 0), W(sb, tb, 0), W(sa, tb, 0)].map(q => [q[0], q[2]]);
    if (arc) { shell(PL, Pl(s0, s1, 2.6), y0, yg, ya, wall); shell(PL, [W(s0, f0, 0), W(s1, f1, 0), W(s1, tb, 0), W(s0, tb, 0)].map(q => [q[0], q[2]]), ya, yg, ye, wall); }
    else shell(PL, [W(s0, f0, 0), W(s1, f1, 0), W(s1, tb, 0), W(s0, tb, 0)].map(q => [q[0], q[2]]), y0, yg, ye, wall);
    roof(W, s0, s1, f0, f1, tb, ye, ro);
    // the front's line and its outward normal (the skewed front turns a degree or two)
    const A = W(s0, f0, 0), Bq = W(s1, f1, 0), el = Math.hypot(Bq[0] - A[0], Bq[2] - A[2]), ex = (Bq[0] - A[0]) / el, ez = (Bq[2] - A[2]) / el, n0 = W(0, -1, 0), o0 = W(0, 0, 0);
    let nx = ez, nz = -ex; if (nx * (n0[0] - o0[0]) + nz * (n0[2] - o0[2]) < 0) { nx = -nx; nz = -nz; }
    const FP = (s, upper) => { const q = W(s, arc && !upper ? 2.6 : fAt(s), 0); return [q[0], q[2]]; }, ry = along(ex, ez);
    // eaves: rafter tails under the front's overhang, or a moulded cornice
    if (ro.over > .62 && kind !== 'shedB') { if (!FAR) for (let s = s0 + .3; s < s1 - .2; s += .6) rod(WD, W(s, fAt(s), ye - .14), W(s, fAt(s) - ro.over + .06, ye - ro.over * ro.pitch - .13), .055, 4, WOODD); }
    else { const c = W((s0 + s1) / 2, (f0 + f1) / 2 - .08, ye - .27); box(PL, c[0], c[1], c[2], el + .16, .2, .2, wall.map(v => Math.min(1, v * 1.05)), ry, 6, 'b'); midUV(PL, PL.p.length / 3 - 20); }
    // a base: a painted band, a stone plinth, or bare plaster with the damp showing
    const base = r(); if (base < .28) { const bc = pick([[.62, .52, .42], [.5, .55, .58], [.7, .44, .34], [.45, .5, .42]]), k = PL.p.length / 3;
        const bo = FAR ? .07 : .02; qn(PL, [A[0] + nx * bo, y0, A[2] + nz * bo], [Bq[0] + nx * bo, y0, Bq[2] + nz * bo], [Bq[0] + nx * bo, yg + .75, Bq[2] + nz * bo], [A[0] + nx * bo, yg + .75, A[2] + nz * bo], bc, [nx, 0, nz], 6); midUV(PL, k); }
      else if (base < .5) { const c = W((s0 + s1) / 2, (f0 + f1) / 2 - .06, 0); box(RB, c[0], (y0 + yg + .55) / 2, c[2], el, yg + .55 - y0, .16, [.92, .9, .86], ry, 2.5, 'b'); }
    // the front: a door and windows below; above, windows or balcony doors, a balcony or (on the main streets) a gallery
    const nw = Math.max(1, Math.round(L / 2.5)), slot = k => s0 + L * (k + .5) / nw + (r() - .5) * .3, di = o.doorAt != null ? -1 : Math.min(nw - 1, Math.floor(r() * nw));
    const shop = o.main && r() < .7, grand = o.grand, yf = yg + (arc ? 4.1 : grand ? 4.5 : Math.max(3, h * .5)), pts = [];
    for (let k = 0; k < nw; k++) pts.push(k === di ? null : slot(k));
    const dS = o.doorAt != null ? o.doorAt : slot(di), dW = grand ? 2 : shop ? 1.7 : 1.25 + r() * .25, dH = grand ? 3 : 2.3 + r() * .3;
    { const [x, z] = FP(dS); opening(x, z, nx, nz, yg + .02, dW, dH, { kind: 'door', building: o.building, wall, stone: grand || r() < .45, leaf: [WOODD, WOOD, [.36, .26, .2], shut.map(v => v * .8)][id & 3] }); }
    const rejas = !shop && r() < .45, rc = r() < .5 ? WOOD : [.3, .26, .22];
    for (const s of pts) if (s != null && Math.abs(s - dS) > dW / 2 + .9) { const [x, z] = FP(s), m = r();
      opening(x, z, nx, nz, yg + (rejas ? .9 : 1), .9 + r() * .15, rejas ? 1.7 : 1.45, { kind: 'win', wall, shut: rejas ? null : shut, mode: m < .5 ? 'open' : m < .75 ? 'closed' : 'half', bars: !rejas && !shop, reja: rejas ? rc : null }); }
    if (two) { const gal = o.main && !arc && L > 3.9 && r() < .6, bal = !gal && !grand && r() < .45, Hw = Math.min(2.1, ye - yf - .7);
      if (gal) { const [x, z] = FP((s0 + s1) / 2, 1); gallery(x, z, nx, nz, el - .12, yg + .02, yf, ye - .38); }
      else if (bal) { const bl = grand ? el * .7 : Math.min(el - 1, 1.6 + r() * (el - 2.6)), [x, z] = FP((s0 + s1) / 2 + (grand ? 0 : (r() - .5) * Math.max(0, el - bl - 1)), 1); balcony(x, z, nx, nz, bl, yf - .05, r() < .3, r() < .5 ? WOOD : [.34, .45, .4]); }
      for (let k = 0; k < nw; k++) { const s = s0 + L * (k + .5) / nw + (r() - .5) * .25, [x, z] = FP(s, 1), m = r();
        opening(x, z, nx, nz, yf + .12, .95, Math.max(1.2, gal || bal ? Hw : Hw - .45), { kind: 'win', wall, stone: grand, hood: grand || r() < .3, shut, mode: m < .55 ? 'open' : m < .8 ? 'closed' : 'half' }); }
      if (!gal) { const c = W((s0 + s1) / 2, (f0 + f1) / 2 - .05, 0); if (r() < .5) box(PL, c[0], yf - .12, c[2], el, .14, .12, wall.map(v => v * .94), ry, 6, 'b'); } }   // a string course
    // on the plaza: the arcade, round arches on stone piers, the floor above carried on them
    if (arc) { const nb = Math.max(2, Math.round(L / 3)), bw = L / nb, sp = yg + 2.3, rr = bw / 2 - .32, k0 = PL.p.length / 3;
      for (let k = 0; k <= nb; k++) { const q = W(s0 + k * bw, .3, 0); box(ST, q[0], (y0 + sp) / 2, q[2], .6, sp - y0, .6, STONE, ry, 3); box(ST, q[0], sp - .08, q[2], .74, .16, .72, STONE2, ry, 3); }
      for (let k = 0; k < nb; k++) { const c = W(s0 + (k + .5) * bw, .3, 0); arch(ST, c[0], sp, c[2], rr, .6, STONE, Math.atan2(nx, nz), 7);
        // the spandrels: plaster from the arch's back up to the floor above
        for (const e of [-1, 1]) { const Cq = W(s0 + (k + .5 + e * .5) * bw, 0, ya), arcP = []; for (let j = 0; j <= 5; j++) { const t = j / 5 * Math.PI / 2, s = s0 + (k + .5) * bw + e * Math.cos(t) * (rr * 1.22); arcP.push(W(s, 0, sp + Math.sin(t) * rr * 1.22)); }
          for (let j = 0; j < 5; j++) tx3(PL, Cq, arcP[j], arcP[j + 1], [[0, .5], [.1, .4], [.1, .45]], wall, [nx, 0, nz]);
          tx3(PL, W(s0 + (k + .5) * bw, 0, sp + rr * 1.22), W(s0 + (k + .5) * bw, 0, ya), Cq, [[0, .5], [0, .6], [.1, .6]], wall, [nx, 0, nz]); } }
      const fa = W(s0, 0, 0), fb = W(s1, 0, 0), fc2 = W(s1, 2.6, 0), fd = W(s0, 2.6, 0);
      qn(WD, [fa[0], ya - .05, fa[2]], [fb[0], ya - .05, fb[2]], [fc2[0], ya - .05, fc2[2]], [fd[0], ya - .05, fd[2]], [.4, .3, .2], [0, -1, 0], 2);   // the beamed ceiling
      qn(ST, [fa[0], yg + .06, fa[2]], [fb[0], yg + .06, fb[2]], [fc2[0], yg + .06, fc2[2]], [fd[0], yg + .06, fd[2]], [.86, .82, .74], up3, 3);       // flagstones
      box(ST, (fa[0] + fb[0]) / 2, ya + .06, (fa[2] + fb[2]) / 2, el + .1, .16, .3, STONE, ry, 3); }
    // the street life at the wall: lanterns by the door, signs, awnings, barrels and crates on the main streets
    const [DX, DZ] = FP(dS), tx = ex, tz = ez;
    if (r() < .5 || o.main) lantern(DX + tx * (dW / 2 + .7) + nx * .2, yg + 3, DZ + tz * (dW / 2 + .7) + nz * .2, nx, nz);
    if (o.main) { const g = hAt(DX + nx * .8, DZ + nz * .8);
      if (!two) porch((A[0] + Bq[0]) / 2, (A[2] + Bq[2]) / 2, nx, nz, el - .12, yg + .02, yg + 3.1);
      if (r() < .75) sign(DX - tx * 1.3 + nx * .2, yg + 2.95, DZ - tz * 1.3 + nz * .2, nx, nz, pick(SIGNS));
      if (shop && two) awning(DX + tx * .1 + nx * .2, yg + 2.75, DZ + tz * .1 + nz * .2, nx, nz, Math.min(3.2, el - 1.6), 1.2, [pick(CLOTH), [.93, .88, .76]]);
      const k = r(); if (k < .45) { solid(DX + tx * 2.02 + nx * .6, DZ + tz * 2.02 + nz * .6, 1.8, .54, ry); for (let j = 0; j < 3; j++) barrel(DX + tx * (1.4 + j * .62) + nx * .6, g, DZ + tz * (1.4 + j * .62) + nz * .6, .85, j === 2 && r() < .5); }
      else if (k < .75) { solid(DX - tx * 1.7 + nx * .65, DZ - tz * 1.7 + nz * .65, .8, .8, ry); solid(DX + tx * 1.6 + nx * .7, DZ + tz * 1.6 + nz * .7, 1.5, .8, ry); crate(DX - tx * 1.7 + nx * .65, g, DZ - tz * 1.7 + nz * .65, .9, r()); crate(DX - tx * 1.7 + nx * .65, g + .63, DZ - tz * 1.7 + nz * .65, .8, r()); sacks(DX + tx * 1.6 + nx * .7, g, DZ + tz * 1.6 + nz * .7); } }
    // the back on the courtyard: a door and a window or two (plain); the exposed ends of a row: a window down the side
    const bn = [-nx, -nz], BP = s => { const q = W(s, tb, 0); return [q[0], q[2]]; };
    { const [x, z] = BP(s0 + L * .3); opening(x, z, bn[0], bn[1], Math.max(yg, hAt(x + bn[0] * .5, z + bn[1] * .5)) + .02, 1.05, 2.1, { kind: 'plain', wall }); }
    { const [x, z] = BP(s0 + L * .72); opening(x, z, bn[0], bn[1], yg + 1.1, .8, 1.1, { kind: 'plain', wall }); if (two) { const [x2, z2] = BP(s0 + L * .5); opening(x2, z2, bn[0], bn[1], yf + .3, .85, 1.3, { kind: 'plain', wall }); } }
    for (const [s, e, on] of [[s0, -1, o.endL], [s1, 1, o.endR]]) if (on) { const q = W(s, (fAt(s) + tb) / 2, 0), sx = -e * tx, sz = -e * tz;   // (the side faces away from the house's middle)
      opening(q[0], q[2], -sx, -sz, yg + 1, .85, 1.3, { kind: 'win', wall, shut, mode: r() < .5 ? 'closed' : 'open', bars: true }); if (two) opening(q[0], q[2], -sx, -sz, yf + .3, .85, 1.3, { kind: 'plain', wall }); }
    // now and then a chimney on the back slope (the kitchen)
    if (r() < .22 && kind !== 'shedB') { const q = W(s0 + L * (.2 + r() * .6), tb - .6, 0), hh = Math.min(2.8, (tb - fAt(s0)) / 2 * ro.pitch + 1.1); box(PL, q[0], ye + hh / 2, q[2], .7, hh, .6, wall.map(v => v * .95), ry, 4, 'b'); box(TL, q[0], ye + hh + .08, q[2], .95, .14, .85, tile.map(v => v * .8), ry, 1.2, 'b');
      box(DK, q[0], ye + hh + .13, q[2], .4, .1, .3, DARK, ry); }
    return ye;
  }

  // a walled yard instead of a house (a solar): the street wall with a gate under a little tiled hood, a lean-to at the back,
  // a tree showing over the wall
  function yard(W, s0, s1, D, yg, o) {
    const L = s1 - s0, wall = jit(WALLS[((o.id * 3) % WALLS.length + WALLS.length) % WALLS.length], .06), wh = 2.5 + r() * .5, y0 = (o.lo ?? yg) - .45, tile = jit([1, .95, .9], .1);
    const A = W(s0, 0, 0), Bq = W(s1, 0, 0), el = Math.hypot(Bq[0] - A[0], Bq[2] - A[2]), ex = (Bq[0] - A[0]) / el, ez = (Bq[2] - A[2]) / el, ry = along(ex, ez), n0 = W(0, -1, 0), o0 = W(0, 0, 0), nx = n0[0] - o0[0], nz = n0[2] - o0[2];
    const wallRun = (sa, ta, sb, tbb) => { const a = W(sa, ta, 0), b = W(sb, tbb, 0), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), px = -dz / l * .2, pz = dx / l * .2;
      shell(PL, [[a[0] + px, a[2] + pz], [b[0] + px, b[2] + pz], [b[0] - px, b[2] - pz], [a[0] - px, a[2] - pz]], y0, yg, yg + wh, wall);
      gableRoof(TL, (a[0] + b[0]) / 2, yg + wh, (a[2] + b[2]) / 2, l, .4, .2, .1, tile, null, along(dx / l, dz / l), 1.2); };
    wallRun(s0, .2, s1, .2); if (o.endL) wallRun(s0 + .2, .2, s0 + .2, D - 2.8); if (o.endR) wallRun(s1 - .2, .2, s1 - .2, D - 2.8);
    const gs = s0 + L * (.35 + r() * .3), g = W(gs, 0, 0), gw = 2 + r() * .4;
    opening(g[0], g[2], nx, nz, yg + .02, gw, 2.3, { kind: 'door', wall, stone: r() < .5, leaf: pick([WOODD, WOOD, [.4, .3, .22]]), depth: .3 });
    { const P = (a, b, c) => [g[0] + ex * a + nx * c, yg + b, g[2] + ez * a + nz * c];
      qn(TL, P(-gw / 2 - .5, 2.75, .8), P(gw / 2 + .5, 2.75, .8), P(gw / 2 + .5, wh + .45, .1), P(-gw / 2 - .5, wh + .45, .1), tile, up3, 1.2);
      box(PL, ...P(0, (wh + .4 + 2.4) / 2 + .02, .02), gw + 1.2, wh + .4 - 2.4, .5, wall, ry, 6, 'bt'); midUV(PL, PL.p.length / 3 - 16);
      gableRoof(TL, ...P(0, wh + .42, .02), gw + 1.2, .5, .2, .1, tile, null, ry, 1.2); }   // its own little coping of tiles
    const W3 = (s, t, y) => W(s, t + D - 2.8, y); townHouse(W3, s0, s1, 2.8, Math.max(yg, frontY(W3, s0, s1)), 3.1, { id: o.id + 7, lo: o.lo, roof: 'shed', endL: o.endL, endR: o.endR, wall: wall.map(v => v * .97) });
    const c = W(s0 + L * (.3 + r() * .4), 1.6 + r() * .6, 0); if (r() < .55) palm(c[0], c[2], .75 + r() * .2); else patioTree(c[0], c[2], .9 + r() * .3);
  }

  /* ---------- the gameplay buildings: houses, warehouses, huts, the customs house, the governor's house ---------- */
  function house(b) {
    const hut = b.kind === 'hut', ware = b.kind === 'warehouse', gov = b.kind === 'governor', cust = b.kind === 'customs', tav = b.name === 'La Taberna', cab = b.name === 'Cabildo';
    const lo = groundMin(b.x, b.z, b.w, b.d), y0 = lo - .45, nx = b.dx, nz = b.dz, ew = !!nx, Lf = ew ? b.d : b.w, Dp = ew ? b.w : b.d;
    // the frame, turned a degree or so and shrunk to stay inside the footprint
    const tw = (r() - .5) * .035, c = Math.cos(tw), s = Math.sin(tw), NX = nx * c - nz * s, NZ = nx * s + nz * c, UX = -NZ, UZ = NX;
    const L = Lf - .5, D = Dp - .5, W = frame(b.x + NX * D / 2 - UX * L / 2, b.z + NZ * D / 2 - UZ * L / 2, UX, UZ, NX, NZ);
    const yg = frontY(W, L / 2 - 1, L / 2 + 1);   // the floor: level with the ground at the door
    if (hut) { const wall = [.62, .5, .34], h = b.h; box(RB, b.x, (y0 + yg + h) / 2, b.z, b.w - .6, yg + h - y0, b.d - .6, wall, tw * 3, 2.5); hipRoof(TH, b.x, yg + h, b.z, b.w - .6, b.d - .6, 3 + r() * .6, .7, jit(THATCH, .1), tw * 3, 1.5);
      door(b.x + nx * (b.w / 2 - .3), b.z + nz * (b.d / 2 - .3), nx, nz, yg, 1.22, 2.15, WOODD, false, b); 
      if (!FAR) { const px = b.x + nx * (b.w / 2 - .3), pz = b.z + nz * (b.d / 2 - .3); steps((a, q, c) => [px - nz * a + nx * c, yg + q, pz + nx * a + nz * c], yg, hAt(px + nx * .9, pz + nz * .9), 1.1, .03, Math.atan2(nx, nz)); }
      return; }
    if (ware) { const wall = [.95, .92, .86], ye = yg + b.h, tile = jit([1, .94, .88], .08), k = RB.p.length / 3;
      shell(RB, [W(0, 0, 0), W(L, 0, 0), W(L, D, 0), W(0, D, 0)].map(q => [q[0], q[2]]), y0, yg, ye, wall);
      for (let i = k; i < RB.p.length / 3; i++) { RB.u[i * 2] *= 2.4; RB.u[i * 2 + 1] *= b.h / 2.5; }   // rubble in metres
      const kg = RB.p.length / 3; roof(W, 0, L, 0, 0, D, ye, { roof: 'gable', pitch: .45, over: .55, sag: .12, tile, wall, vl: .4, vr: .4, gT: RB });
      for (let i = kg; i < RB.p.length / 3; i++) { RB.u[i * 2] = ((RB.p[i * 3] - b.x) * NX + (RB.p[i * 3 + 2] - b.z) * NZ) / 2.5; RB.u[i * 2 + 1] = (RB.p[i * 3 + 1] - ye) / 2.5; }   // its gables too
      for (const e of [0, 1]) for (let q = .2; q < .85; q += .3) { const p2 = W(L * q, e ? D : 0, 0); opening(p2[0], p2[2], e ? -NX : NX, e ? -NZ : NZ, yg + (q > .4 && q < .6 && !e ? .02 : 2.4), q > .4 && q < .6 && !e ? 3.2 : .9, q > .4 && q < .6 && !e ? 3.2 : .9, q > .4 && q < .6 && !e ? { kind: 'door', building: b, wall: [.8, .76, .7], stone: true, leaf: WOODD } : { kind: 'win', wall: [.8, .76, .7], stone: true, bars: true }); }
      const hb = W(L / 2, -1.4, ye - .4), hb0 = W(L / 2, 0, ye - .4); rod(WD, hb0, hb, .1, 5, WOODD);   // hoist beam
      for (const q of [.12, .88]) { const p2 = W(L * q, D + .4, 0); batter(RB, p2[0], y0, p2[2], .8, yg + b.h * .8 - y0, .9, .2, wall, along(UX, UZ), 2.5); solid(p2[0], p2[2], .8, .9, along(UX, UZ)); }   // buttresses
      return; }
    const grand = gov || cust || cab, h = b.h + (grand ? .4 : 0), wall = gov ? [.97, .93, .84] : cust ? [.93, .86, .7] : cab ? [.96, .85, .64] : null;
    // the main range along the street; behind it a lower wing down one side, and a walled yard in the corner
    const deep = grand ? D : Math.min(D, 5.6 + r() * 1.2), wl = r() < .5;
    townHouse(W, 0, L, deep, yg, h, { id: b.id, lo, main: onMain(b.x + nx * (Dp / 2 + 4), b.z + nz * (Dp / 2 + 4)) && !grand, grand, building: b, doorAt: L / 2, endL: true, endR: true, wall, roof: grand ? 'hip' : tav ? 'gable' : undefined });
    if (!grand && D - deep > 2.2) { const ww = Math.min(L * .45, 4.2), sa = wl ? 0 : L - ww, sb = wl ? ww : L;
      const W2 = wl ? (s2, t2, y) => W(ww - t2, deep + s2, y) : (s2, t2, y) => W(L - ww + t2, deep + s2, y);   // the wing faces the yard, its back on the house's side
      townHouse(W2, 0, D - deep, ww, Math.max(yg, frontY(W2, .6, D - deep)), 3 + r() * .6, { id: b.id + 3, lo, roof: 'shed', endL: false, endR: true, wall: (wall || WALLS[(b.id * 5) % WALLS.length]).map(v => v * .96) });
      const sS = wl ? L : 0, yb = W(sS, deep, 0), yc = W(sS, D, 0), yd = W(wl ? ww : L - ww, D, 0), tile = jit([1, .95, .9], .1);   // the yard's walls
      for (const [p1, p2] of [[yb, yc], [yc, yd]]) { const dx = p2[0] - p1[0], dz = p2[2] - p1[2], l = Math.hypot(dx, dz); if (l < .5) continue; const px = -dz / l * .2, pz = dx / l * .2, wc = (wall || [.9, .86, .78]).map(v => v * .95);
        shell(PL, [[p1[0] + px, p1[2] + pz], [p2[0] + px, p2[2] + pz], [p2[0] - px, p2[2] - pz], [p1[0] - px, p1[2] - pz]], y0, yg, yg + 2.4, wc);
        gableRoof(TL, (p1[0] + p2[0]) / 2, yg + 2.4, (p1[2] + p2[2]) / 2, l, .4, .2, .1, tile, null, along(dx / l, dz / l), 1.2); }
      const ym = W(wl ? (ww + L) / 2 : (L - ww) / 2, (deep + D) / 2, 0); if (r() < .6) patioTree(ym[0], ym[2], .8 + r() * .3); }
    if (tav) { const fx = W(L * .25, -.3, 0); rod(IR, [fx[0] - nx * .32, yg + 3.4, fx[2] - nz * .32], [fx[0] + nx * 1.1, yg + 3.4, fx[2] + nz * 1.1], .03, 4, IRON); box(WD, fx[0] + nx * .9, yg + 3.1, fx[2] + nz * .9, nx ? .05 : .8, .55, nz ? .05 : .8, [.55, .2, .14]);
      { const q = W(L * .62 + 1.12, -1.1, 0); solid(q[0], q[2], 2.9, .6, along(UX, UZ)); }
      for (let k = 0; k < 4; k++) { const q = W(L * .62 + k * .75, -1.1, 0); barrel(q[0], hAt(q[0], q[2]), q[2], .9, k === 3); } }
    if (grand) { // an arcade of round arches along the front
      const sx = b.dx, sz = b.dz, L2 = (sx ? b.d : b.w) - 1, cx = b.x + sx * (b.w / 2 + 2.2), cz = b.z + sz * (b.d / 2 + 2.2), tx = -sz, tz = sx, n = Math.max(3, Math.round(L2 / 3.2) | 1), ry = Math.atan2(sx, sz), foot = y0, ya = yg - .45;   // an odd number of arches: one before the door
      for (let k = 0; k <= n; k++) { const o2 = -L2 / 2 + L2 * k / n; box(ST, cx + tx * o2, (foot + ya + 3.9) / 2, cz + tz * o2, .55, ya + 3.9 - foot, .55, STONE, ry, 3); solid(cx + tx * o2, cz + tz * o2, .55, .55, ry); }
      for (let k = 0; k < n; k++) { const o2 = -L2 / 2 + L2 * (k + .5) / n, rr = L2 / n / 2 - .28; const sp = ya + 3.92 - rr * 1.22, F = (o, y) => [cx + tx * (o2 + o) + sx * .27, y, cz + tz * (o2 + o) + sz * .27];
        arch(ST, cx + tx * o2, sp, cz + tz * o2, rr, .6, STONE, ry + Math.PI, 7);
        // the spandrels: stone from the arch's back up to the beam
        for (const e of [-1, 1]) { const C = F(e * (rr + .28), ya + 3.95); let p = F(e * (rr + .28), sp);
          for (let j = 0; j <= 4; j++) { const t = j / 4 * Math.PI / 2, q = F(e * Math.cos(t) * rr * 1.2, sp + Math.sin(t) * rr * 1.2); tx3(ST, C, p, q, [[0, 1], [0, 0], [.3, .3]], STONE, [sx, 0, sz]); p = q; } } }
      box(ST, cx, ya + 4.3, cz, sx ? .7 : L2 + .6, .8, sz ? .7 : L2 + .6, STONE, 0, 3); const k0 = PL.p.length / 3;
      box(PL, (cx + b.x + sx * b.w / 2) / 2, ya + 4.72, (cz + b.z + sz * b.d / 2) / 2, sx ? 2.2 : L2 + .6, .12, sz ? 2.2 : L2 + .6, [.76, .56, .44], 0, 3); midUV(PL, k0);   // the terrace, paved in brick
      for (let k = 0; k <= n * 3; k++) { const o2 = -L2 / 2 + L2 * k / (n * 3); rod(ST, [cx + tx * o2, ya + 4.78, cz + tz * o2], [cx + tx * o2, ya + 5.5, cz + tz * o2], .07, 4, STONE); }   // balusters on the terrace
      box(ST, cx, ya + 5.55, cz, sx ? .3 : L2 + .4, .12, sz ? .3 : L2 + .4, STONE2, 0, 3); }
  }

  /* ---------- the rows: attached houses along the streets (terrain.ts, kind 'row'), each its own width, height, colour and
     roof, fronts a little out of line; now and then a walled yard with a gate; on the plaza, arcades ---------- */
  function rowHouses(b) {
    const nx = b.dx, nz = b.dz, ew = !!nx, D = ew ? b.w : b.d, ux = ew ? 0 : 1, uz = ew ? 1 : 0;
    const L = ew ? b.d : b.w, W = frame(b.x + nx * D / 2 - ux * L / 2, b.z + nz * D / 2 - uz * L / 2, ux, uz, nx, nz);
    const fx = b.x + nx * D / 2, fz = b.z + nz * D / 2, plaza = Math.hypot(fx - PLAZA.x, fz - PLAZA.z) < PLAZA.r + 22 && (PLAZA.x - fx) * nx + (PLAZA.z - fz) * nz > 0;
    // split the row's units into houses 4-7 m wide (old lots were narrow)
    const parts = []; for (const [Lu, h0] of b.units) { const k = Lu > 9 ? 2 : Lu > 6.6 && r() < .5 ? 2 : 1; let acc = 0;
      for (let i = 0; i < k; i++) { const w = i === k - 1 ? Lu - acc : Lu / k * (.85 + r() * .3); parts.push([w, i ? (r() < .5 ? h0 : (h0 >= 5.6 ? 4.4 + r() * .5 : 6 + r())) : h0]); acc += w; } }
    let s = 0, hp = -1; const n = parts.length;
    parts.forEach(([Lu, h0], i) => { const s0 = s, s1 = s + Lu; s = s1; let h = h0; if (Math.abs(h - hp) < .45) h += h > hp ? .45 : -.45; hp = h;
      const yg = frontY(W, s0, s1), lo = groundMin((W(s0, 0, 0)[0] + W(s1, D, 0)[0]) / 2, (W(s0, 0, 0)[2] + W(s1, D, 0)[2]) / 2, ew ? D : Lu, ew ? Lu : D), id = Math.round((s0 + b.x) * 7 + b.z * 5);
      const endL = i === 0, endR = i === n - 1;
      if (!b.main && !plaza && n > 2 && !endL && !endR && Lu > 3.6 && r() < .2) { yard(W, s0, s1, D, yg, { id, lo, endL, endR }); hp = 3.1; return; }
      townHouse(W, s0, s1, D, yg, h, { id, lo, main: b.main, plaza, row: true, endL, endR, roof: endL && endR ? 'hip' : undefined }); }); }

  /* ---------- the church: nave, buttresses, a raised gable front, the belfry tower, a dome over the crossing ---------- */
  const belfry = {};   // building -> its tower: where, half its width, its foot and the foot of its bell stage
  function church(b) {
    const h = b.h + .4, W = [.97, .94, .86], fx = b.dx, fz = b.dz, ry = Math.atan2(fx, fz), f = rot(b.x, b.z, ry);
    // the floor is level with the square before the door; where the hill falls away behind, it stands on a rubble plinth
    const foot = groundMin(b.x, b.z, b.w + 1.8, b.d) - .4, y0 = (() => { let m = -1e9; for (let k = -3; k <= 3; k++) for (const t of [.4, 1.6]) { const q = f(k * b.w / 6, 0, b.d / 2 + t); m = Math.max(m, hAt(q[0], q[2])); } return m - .15; })();
    // in the church's own frame: +z is the front (the door), x across; the nave is b.w across and b.d long
    const along = Math.abs(fz) ? b.d : b.w, across = Math.abs(fz) ? b.w : b.d, P = (x, y, z) => f(x, y, z);
    shell(PL, [[b.x - b.w / 2, b.z - b.d / 2], [b.x + b.w / 2, b.z - b.d / 2], [b.x + b.w / 2, b.z + b.d / 2], [b.x - b.w / 2, b.z + b.d / 2]], y0, y0 + .4, y0 + h, W, '', 8); box(RB, b.x, (foot + y0 + 1) / 2, b.z, b.w + .2, y0 + 1 - foot, b.d + .2, [.9, .88, .84], 0, 2.5);
    box(ST, b.x, y0 + h - .15, b.z, b.w + .4, .3, b.d + .4, STONE, 0, 3);
    { const p = P(0, 0, -.35); gableRoof(TL, p[0], y0 + h, p[2], along - .3, across, across * .32, .4, TILE, null, ry + Math.PI / 2, 1.2); }   // (short of the front, which stands up past it)
    { const k = PL.p.length / 3; gableEnds(PL, b.x, y0 + h, b.z, along, across, across * .32, .4, W, ry + Math.PI / 2); midUV(PL, k); }
    for (const e of [-1, 1]) for (let k = 0; k < 4; k++) { const z = -along / 2 + along * (k + .5) / 4, p = P(e * (across / 2 + .45), y0, z); batter(ST, p[0], foot, p[2], .9, y0 + h * .85 - foot, 1.3, .25, STONE2, ry, 3); solid(p[0], p[2], .9, 1.3, ry); // buttresses
      if (!k) continue;   // the windows stand between the buttresses
      const wp = P(e * (across / 2 + .02), 0, z - along / 8); box(DK, wp[0], y0 + h * .62, wp[2], .08, 2.6, 1.1, DARK, ry); arch(ST, wp[0], y0 + h * .62 + 1.3, wp[2], .55, .3, STONE, ry + Math.PI / 2 * e, 5); }
    // the front: a gable raised above the roof with scrolls, the door in a stone frame, a round window, niches
    const fr = P(0, 0, along / 2 + .1), Fh = h + across * .32 + 2.6;
    { const tz = along / 2 + .15, A = P(-across / 2 - .3, y0, tz), Bp = P(across / 2 + .3, y0, tz), kf = PL.p.length / 3; quad(PL, A, Bp, P(across / 2 + .3, y0 + h, tz), P(-across / 2 - .3, y0 + h, tz), W, 4); for (let k = kf; k < PL.p.length / 3; k++) { PL.u[k * 2] *= 4 / 8; PL.u[k * 2 + 1] *= 4 / h; }
      const kg = PL.p.length / 3;
      quad(PL, P(-across / 2 + .6, y0 + h, tz), P(across / 2 - .6, y0 + h, tz), P(across * .22, y0 + Fh - 1, tz), P(-across * .22, y0 + Fh - 1, tz), W, 4);
      box(PL, fr[0], y0 + Fh - .5, fr[2], across * .44, 1, .4, W, ry, 4); midUV(PL, kg); box(ST, fr[0], y0 + Fh + .05, fr[2], across * .5, .2, .55, STONE, ry, 3);
      { const p = P(-across * .3, 0, tz + .05); box(ST, p[0], y0 + h + .9,   // (on one side only: the tower stands on the other)
        p[2], 1.4, 1.8, .4, STONE, ry, 3); cyl(ST, p[0], y0 + h + 1.8, p[2], .35, .1, .7, 6, STONE); }  // a scroll pinnacle
      for (const e of [-1, -.33, .33, 1]) { const p = P(e * (across / 2 - .3), 0, tz + .12); box(ST, p[0], y0 + h / 2, p[2], .5, h, .3, STONE, ry, 3); } // pilasters
      const cr = P(0, 0, tz + .3); rod(IR, [cr[0], y0 + Fh + .1, cr[2]], [cr[0], y0 + Fh + 2, cr[2]], .07, 4, IRON); rod(IR, P(-.5, y0 + Fh + 1.45, tz + .3), P(.5, y0 + Fh + 1.45, tz + .3), .06, 4, IRON);
      door(fr[0], fr[2], fx, fz, y0 + .4, 2.4, 3.6, WOODD, true, b); arch(ST, fr[0] + fx * .12, y0 + 4.05, fr[2] + fz * .12, 1.2, .4, STONE, ry, 7, DARK, .2);
      { const ring = []; for (let k = 0; k <= 14; k++) { const a = k / 14 * Math.PI * 2; ring.push(P(Math.cos(a) * .9, y0 + h + 1.2 + Math.sin(a) * .9, tz + .14)); }
        for (let k = 0; k < 14; k++) { tri(DK, P(0, y0 + h + 1.2, tz + .1), ring[k], ring[k + 1], DARK); rod(ST, ring[k], ring[k + 1], .12, 4, STONE); } }
      { const e = -1, n = P(e * across * .3, 0, tz + .1); box(DK, n[0], y0 + 3.2, n[2], .7, 1.6, .06, [.18, .16, .14], ry); arch(ST, n[0], y0 + 4, n[2], .36, .2, STONE, ry, 5);
        // a saint in the niche, on a corbel
        const st = P(e * across * .3, 0, tz + .3); box(ST, st[0], y0 + 2.4, st[2], .6, .16, .4, STONE, ry, 3); cyl(ST, st[0], y0 + 2.48, st[2], .2, .14, 1.05, 6, [.86, .82, .74]); cyl(ST, st[0], y0 + 3.53, st[2], .11, .09, .22, 6, [.86, .82, .74]); }
      // the frieze under the gable; columns either side of the door carrying a broken pediment; the arms above
      box(ST, ...P(0, y0 + h - .55, tz + .22), across + .5, .45, .3, STONE, ry, 3); box(ST, ...P(0, y0 + h - .25, tz + .3), across + .7, .16, .4, STONE2, ry, 3);
      for (const e of [-1, 1]) { const c = P(e * 1.72, 0, tz + .3); box(ST, c[0], y0 + .55, c[2], .55, .5, .55, STONE2, ry, 3); solid(c[0], c[2], .55, .55, ry); cyl(ST, c[0], y0 + .8, c[2], .2, .17, 3.9, 8, STONE); box(ST, c[0], y0 + 4.85, c[2], .5, .3, .5, STONE2, ry, 3);
        const p0 = P(e * 2.05, y0 + 5.05, tz + .32), p1 = P(e * .55, y0 + 5.75, tz + .32); rod(ST, p0, p1, .16, 4, STONE);
        if (e > 0) continue;   // the volute on the gable's shoulder: an S of stone down to a curl
        const V = []; for (let k = 0; k <= 8; k++) { const t = k / 8; V.push(P(e * (across * .22 + t * across * .2), y0 + Fh - 1.4 - t * (Fh - h - 1.8) + Math.sin(t * Math.PI) * .7, tz + .12)); }
        for (let k = 0; k < 8; k++) rod(ST, V[k], V[k + 1], .2 - k * .01, 5, STONE);
        const cc = P(e * (across * .42 - .25), y0 + h + .65, tz + .14); let q = null; for (let k = 0; k <= 10; k++) { const t = k / 10 * Math.PI * 1.7, rr = .42 - k * .02, pt = [cc[0] + Math.cos(ry) * e * Math.cos(t) * rr, cc[1] + Math.sin(t) * rr, cc[2] - Math.sin(ry) * e * Math.cos(t) * rr]; if (q) rod(ST, q, pt, .13, 4, STONE); q = pt; } }
      { const c = P(0, 0, tz + .28); box(ST, c[0], y0 + 6.05, c[2], 1, 1.15, .2, STONE, ry, 3); box(CL, ...P(0, y0 + 6.1, tz + .4), .62, .72, .05, [.62, .16, .12], ry); box(CL, ...P(0, y0 + 6.1, tz + .43), .2, .5, .03, [.86, .7, .25], ry); } }
    // the belfry tower at the front corner: shaft, cornices, an open belfry with a bell in each arch, a tiled pyramid cap
    const tw = 5.6, th = h + 12, tp = P(across / 2 - tw / 2 + .9, 0, along / 2 - tw / 2 + .6), by = y0 + th - 5.2; towers.church = { x: tp[0], z: tp[2], h: th + 6, r: tw / 2 + .3 }; belfry[b.id] = { x: tp[0], z: tp[2], r: tw / 2 + .5, y0, by };
    { const Tc = rot(tp[0], tp[2], ry); shell(PL, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => { const q = Tc(a * tw / 2, 0, c * tw / 2); return [q[0], q[2]]; }), y0, y0 + .4, by, W, '', 9); }
    box(RB, tp[0], (foot + y0 + 1.2) / 2, tp[2], tw + .3, y0 + 1.2 - foot, tw + .3, [.9, .88, .84], ry, 2.5); solid(tp[0], tp[2], tw + .45, tw + .45, ry); const kb = PL.p.length / 3;
    for (const yy of [y0 + h, by]) box(ST, tp[0], yy, tp[2], tw + .45, .35, tw + .45, STONE, ry, 3);
    const Tq = rot(tp[0], tp[2], ry);
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = Tq(a * (tw / 2 - .15), 0, c * (tw / 2 - .15)); box(ST, q[0], (y0 + y0 + th) / 2, q[2], .4, th, .4, STONE2, ry, 3);
      const k = Tq(a * (tw / 2 - .6), 0, c * (tw / 2 - .6)); box(PL, k[0], by + 2.6, k[2], 1.2, 5.2, 1.2, W.map(v => v * .97), ry, 4); }       // the belfry's corner piers
    box(DK, tp[0], by + 2.5, tp[2], tw - 2, 5, tw - 2, [.08, .07, .07], ry);                                                                   // the dark inside
    for (let sd = 0; sd < 4; sd++) { const a = ry + sd * Math.PI / 2, nx = Math.sin(a), nz = Math.cos(a), F = rot(tp[0], tp[2], a), z0 = tw / 2, ow = tw / 2 - 1.2, sp = by + 3, rr = ow;
      // the arched opening: voussoirs, the wall above filled in, a stone balustrade, the bell on its beam
      const c = F(0, 0, z0); arch(ST, c[0] - nx * .2, sp, c[2] - nz * .2, rr, .5, STONE, a + Math.PI, 8);
      const re = rr * 1.22, zs = z0 - .005;   // the wall above the arch, from its extrados up to the cornice
      for (const e of [-1, 1]) { const C = F(e * ow, by + 5.2, zs), arc = []; for (let k = 0; k <= 6; k++) { const t = k / 6 * Math.PI / 2; arc.push(F(e * Math.cos(t) * re, sp + Math.sin(t) * re, zs)); }
        for (let k = 0; k < 6; k++) e > 0 ? tri(PL, C, arc[k], arc[k + 1], W, 4) : tri(PL, C, arc[k + 1], arc[k], W, 4);
        e > 0 ? tri(PL, F(0, sp + re, zs), F(0, by + 5.2, zs), C, W, 4) : tri(PL, F(0, sp + re, zs), C, F(0, by + 5.2, zs), W, 4); }
      box(ST, ...F(0, by + .5, z0 - .2), ow * 2, 1, .45, STONE, a, 3); box(ST, ...F(0, by + 1.05, z0 - .15), ow * 2 + .1, .12, .6, STONE2, a, 3);
      const bl = F(0, 0, z0 - .75); rod(WD, F(-ow, sp - .1, z0 - .75), F(ow, sp - .1, z0 - .75), .12, 5, WOODD);
      cyl(IR, bl[0], by + 1.6, bl[2], .62, .52, .12, 10, [.5, .38, .18], false); cyl(IR, bl[0], by + 1.72, bl[2], .52, .28, .85, 10, [.56, .43, .2]); cyl(IR, bl[0], by + 2.57, bl[2], .28, .1, .2, 8, [.5, .38, .18]);
      rod(IR, [bl[0], by + 2.75, bl[2]], [bl[0], sp - .1, bl[2]], .05, 4, IRON);
      // two slit windows lighting the stair, on the shaft
      for (const yy of [y0 + h + 2.2, y0 + h + 5.6]) { const w0 = F(0, 0, z0 + .02); box(DK, w0[0], yy, w0[2], .32, 1.1, .05, DARK, a); box(ST, ...F(0, yy - .62, z0 + .08), .7, .14, .2, STONE, a, 3); arch(ST, w0[0] + nx * .05, yy + .55, w0[2] + nz * .05, .2, .2, STONE, a, 4); } }
    midUV(PL, kb); box(ST, tp[0], y0 + th + .2, tp[2], tw + .7, .4, tw + .7, STONE, ry, 3); box(ST, tp[0], y0 + th + .5, tp[2], tw + .4, .2, tw + .4, STONE2, ry, 3);
    pyramid(TL, tp[0], y0 + th + .6, tp[2], tw + .5, 4.6, TILE, ry, 1.2);
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = Tq(a * (tw / 2 + .05), 0, c * (tw / 2 + .05)); box(ST, q[0], y0 + th + .85, q[2], .55, .5, .55, STONE, ry, 3);
      cyl(ST, q[0], y0 + th + 1.1, q[2], .22, .03, 1.3, 6, STONE); cyl(ST, q[0], y0 + th + 2.4, q[2], .1, .1, .1, 6, STONE2); }                      // pinnacles at the corners
    { const tt = y0 + th + 5.2; cyl(IR, tp[0], tt - .1, tp[2], .16, .16, .3, 8, IRON); rod(IR, [tp[0], tt, tp[2]], [tp[0], tt + 2, tp[2]], .07, 4, IRON); rod(IR, Tq(-.5, tt + 1.45, 0), Tq(.5, tt + 1.45, 0), .06, 4, IRON); }
    // the dome over the crossing near the back: a drum with windows, the dome in tile, a little lantern
    const dp = P(0, 0, -along / 2 + across * .55), dr = across * .36, dy = y0 + h + across * .32 - .8;
    const kd = PL.p.length / 3; cyl(PL, dp[0], dy, dp[2], dr, dr, 2.2, 16, W, false); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; box(DK, dp[0] + Math.cos(a) * (dr + .02), dy + 1.1, dp[2] + Math.sin(a) * (dr + .02), .5, 1.1, .5, DARK, -a); }
    let pr = dr + .2, py = dy + 2.2; for (let k = 1; k <= 6; k++) { const a = k / 6 * Math.PI / 2, rr = (dr + .2) * Math.cos(a), yy = dy + 2.2 + (dr + .2) * Math.sin(a) * .9; cyl(TL, dp[0], py, dp[2], pr, rr, yy - py, 16, TILE.map(v => v * .95), k === 6); pr = rr; py = yy; }
    cyl(PL, dp[0], py - .1, dp[2], .55, .5, 1.2, 8, W); midUV(PL, kd); cyl(TL, dp[0], py + 1.1, dp[2], .7, 0, .8, 8, TILE); rod(IR, [dp[0], py + 1.8, dp[2]], [dp[0], py + 3, dp[2]], .05, 4, IRON);
    // steps up to the door
    for (let k = 0; k < 3; k++) { const p = P(0, 0, along / 2 + 1.4 - k * .45); box(ST, p[0], y0 + .15 + k * .14, p[2], 5 - k * .4, .3, 1.2, STONE2, ry, 3); }
  }

  /* ---------- star forts ---------- */
  // a low-poly ball (round shot, a finial): n sides round, m rings from pole to pole
  function ball(T, x, y, z, rr, col, n = 6, m = 4) { const k0 = T.p.length / 3;
    for (let j = 0; j <= m; j++) { const v = j / m * Math.PI, sy = Math.cos(v), sr = Math.sin(v);
      for (let i = 0; i <= n; i++) { const u = i / n * Math.PI * 2, nx = Math.cos(u) * sr, nz = Math.sin(u) * sr; T.p.push(x + nx * rr, y + sy * rr, z + nz * rr); T.n.push(nx, sy, nz); T.c.push(col[0], col[1], col[2], 1); T.u.push(u * rr, v * rr); } }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = k0 + j * (n + 1) + i, b = a + n + 1; // Only one triangle per sector at either pole.
      if (j > 0) T.i.push(a, b, a + 1);
      if (j < m - 1) T.i.push(a + 1, b, b + 1);
    }
  }
  // round shot stacked in a square pyramid (3 x 3, 2 x 2, 1) at (x, y, z)
  function shotPile(x, y, z, ry, rr = .11) { const F = rot(x, z, ry);
    for (let l = 0; l < 3; l++) { const n = 3 - l; for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const p = F((i - (n - 1) / 2) * rr * 2, 0, (k - (n - 1) / 2) * rr * 2); ball(IR, p[0], y + rr + l * rr * 1.41, p[2], rr, IRON, 6, 3); } } }
  // a round watch tower on a rocky point (reference 4): battered foot, string courses, arched windows, corbelled
  // machicolation, merlons, and a small domed lantern on top. Its foot goes down to the lowest ground round it.
  function watchTower(x, z, R, H, foot, posts, f) {
    const g = Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map(k => hAt(x + Math.cos(k * .785) * (R + 1), z + Math.sin(k * .785) * (R + 1)))), yb = Math.max(-3, Math.min(foot, g) - .8), y1 = foot + H, n = 20;
    cyl(ST, x, yb, z, R + .9, R, foot + 2.2 - yb, n, STONE2, false, 3);                         // the battered plinth
    rod(ST, [x, foot + 2.2, z], [x, foot + 2.45, z], R + .18, n, STONE);                            // a torus-ish base course
    cyl(ST, x, foot + 2.2, z, R, R * .94, H - 2.2, n, STONE, false, 3);                           // the shaft, tapering a little
    for (const hh of [H * .45, H * .78]) cyl(ST, x, foot + hh, z, R * .99 + .16, R * .99 + .16, .24, n, STONE.map(v => v * 1.05), false);   // string courses
    for (let k = 0; k < 4; k++) for (const [hh, w, ht] of [[H * .25, .5, 1.2], [H * .55, .6, 1.5], [H * .84, .55, 1.1]]) { const a = k * Math.PI / 2 + (hh > H * .5 ? .785 : 0) + .3, c = Math.cos(a), s = Math.sin(a), rr = R * (1 - hh / H * .06);
      box(DK, x + c * (rr + .02), foot + hh + ht / 2, z + s * (rr + .02), w, ht, .1, DARK, Math.atan2(c, s)); arch(ST, x + c * (rr + .06), foot + hh + ht - w / 2, z + s * (rr + .06), w / 2 + .04, .14, STONE2, Math.atan2(c, s), 5); }
    // machicolation: a ring of corbels carrying the parapet out over the shaft
    const Rt = R * .94, Rp = Rt + .55;
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); batter(ST, x + c * (Rt + .25), y1 - .9, z + s * (Rt + .25), .32, .9, .55, -.06, STONE2, Math.atan2(c, s)); }
    cyl(ST, x, y1, z, Rp, Rp, 1.3, n, STONE, false, 3); cyl(ST, x, y1, z, Rp - .45, Rp - .45, 1.3, n, STONE2, false, 3); disc(PL, x, y1 + .3, z, Rp - .4, n, [.7, .64, .54], 2);
    for (let k = 0; k < 12; k++) { const a = (k + .5) / 12 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); box(ST, x + c * (Rp - .22), y1 + 1.65, z + s * (Rp - .22), .9, .7, .5, STONE, Math.atan2(c, s), 3); }
    // the lantern turret and its dome, a finial and a vane
    cyl(PL, x, y1 + .3, z, 1.25, 1.2, 2.4, 12, [.9, .86, .76], false, 3); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .4, c = Math.cos(a), s = Math.sin(a); box(DK, x + c * 1.22, y1 + 1.6, z + s * 1.22, .42, 1, .08, DARK, Math.atan2(c, s)); }
    rod(ST, [x, y1 + 2.7, z], [x, y1 + 2.9, z], 1.42, 12, STONE);
    let pr = 1.35, py = y1 + 2.9; for (let k = 1; k <= 5; k++) { const an = k / 5 * Math.PI / 2, rr = 1.35 * Math.cos(an), yy = y1 + 2.9 + 1.5 * Math.sin(an); cyl(ST, x, py, z, pr, rr, yy - py, 12, STONE2, k === 5); pr = rr; py = yy; }
    ball(ST, x, py + .25, z, .28, STONE, 8, 4); rod(IR, [x, py + .4, z], [x, py + 1.6, z], .04, 4, IRON); box(IR, x + .25, py + 1.4, z, .5, .3, .03, IRON);
    // a door at the foot on the landward side, reached by a short flight of steps
    const dx = f.x - x, dz = f.z - z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, ry = Math.atan2(ux, uz);
    door(x + ux * (R + .02), z + uz * (R + .02), ux, uz, foot + 2.45, 1.1, 2.1);
    for (let k = 0; k < 9; k++) { const d = R + .5 + k * .4, y = foot + 2.45 - (k + 1) * .3, gy = hAt(x + ux * d, z + uz * d); if (y < gy - .3) break; box(ST, x + ux * d, (y + .15 + gy - .4) / 2, z + uz * d, 1.6, y + .15 - gy + .4, .42, STONE2, ry, 3); }
    posts.push({ x: x - ux * (Rp - 1.1), y: y1 + .3, z: z - uz * (Rp - 1.1), yaw: Math.atan2(-ux, -uz), role: 'sentry', look: 1, fort: f });
    posts.push({ x: x + uz * (Rp - 1.1), y: y1 + .3, z: z - ux * (Rp - 1.1), yaw: Math.atan2(uz, -ux), role: 'sentry', look: 1, fort: f });
  }
  function fort(f) {
    const sea = (x, z) => coastD(x, z) < 0;
    const a = f.w / 2, e = f.d / 2, T = 5;
    // the courtyard floor sits at the highest ground inside, so no hillside pokes through it; the outer walls run down
    // to the ground wherever it falls away (down a cliff to the rocks, into the water at a sea bastion)
    let yc = -1e9; for (let i = 0; i <= 6; i++) for (let k = 0; k <= 6; k++) { const x = f.x + (i / 6 - .5) * Math.max(2, (a - T) * 2), z = f.z + (k / 6 - .5) * Math.max(2, (e - T) * 2); if (!sea(x, z)) yc = Math.max(yc, hAt(x, z)); }
    if (yc < -1e8) yc = hAt(f.x, f.z);
    // The shallow coastal battery has a continuous gun deck. Its entrance
    // stands on the bank, several metres above the seaward foundations.
    const battery = e <= T;
    let ramp;
    const gateGround = hAt(f.x + f.dx * (a + 1), f.z + f.dz * (e + 1));
    const y0 = Math.max(yc, gateGround + .12) - .2, h = f.h + 1.2;
    // the trace: a square with an arrowhead bastion at each corner (flanks square to the curtains, faces to a point)
    const C = [[-a, -e], [a, -e], [a, e], [-a, e]], outline = [];
    for (let i = 0; i < 4; i++) { const c = C[i], p = C[(i + 3) % 4], n = C[(i + 1) % 4];
      const t1 = [(c[0] - p[0]), (c[1] - p[1])], l1 = Math.hypot(...t1), t2 = [(n[0] - c[0]), (n[1] - c[1])], l2 = Math.hypot(...t2); t1[0] /= l1; t1[1] /= l1; t2[0] /= l2; t2[1] /= l2;
      const n1 = [t1[1], -t1[0]], n2 = [t2[1], -t2[0]], s = Math.min(4, a * .25), fl = 3.2, tip = 7.5;
      outline.push([c[0] - t1[0] * s, c[1] - t1[1] * s], [c[0] - t1[0] * s + n1[0] * fl, c[1] - t1[1] * s + n1[1] * fl], [c[0] + (n1[0] + n2[0]) * tip * .72, c[1] + (n1[1] + n2[1]) * tip * .72],
        [c[0] + t2[0] * s + n2[0] * fl, c[1] + t2[1] * s + n2[1] * fl], [c[0] + t2[0] * s, c[1] + t2[1] * s]); }
    // which way is outward on this trace? make the list run so that the outward normal of an edge is (dz, -dx)
    { let A = 0; for (let i = 0; i < outline.length; i++) { const p = outline[i], q = outline[(i + 1) % outline.length]; A += p[0] * q[1] - q[0] * p[1]; } if (A < 0) outline.reverse(); }
    const W = (x, z) => [f.x + x, f.z + z], O = outline.map(([x, z]) => W(x, z)), NO = O.length, top = y0 + h, walk = top - 1.25, bat = .12, TH = 1.4, floor = y0 + .25;
    const out = i => { const p = O[i], q = O[(i + 1) % NO], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); return [dz / L, -dx / L, L]; };
    // Intersect adjacent offset lines. Sharing the mitre at each vertex keeps
    // both the sloping scarp and the inside of the parapet closed at corners.
    const corners = O.map((_, i) => {
      const [ax, az] = out((i + NO - 1) % NO), [bx, bz] = out(i);
      const k = 1 / (1 + ax * bx + az * bz);
      return [(ax + bx) * k, (az + bz) * k];
    });
    const gate = (i) => { const [nx, nz] = out(i); return Math.abs(nx - f.dx) < .2 && Math.abs(nz - f.dz) < .2 && out(i)[2] > a; };
    const CHEEK = [.5, .47, .42], TERRE = [.85, .82, .75], guns = [], crews = [];
    for (let i = 0; i < NO; i++) { const p = O[i], q = O[(i + 1) % NO], [nx, nz, L] = out(i), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
      const at = (s, o) => [p[0] + ux * s - nx * o, p[1] + uz * s - nz * o];
      const joint = (j, o) => [O[j][0] - corners[j][0] * o, O[j][1] - corners[j][1] * o];
      const next = (i + 1) % NO;
      const edge = (s, o) => {
        const A = joint(i, o), B = joint(next, o);
        return [A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L];
      };
      // the battered scarp up to the cordon, in lengths of about 3 m, each going down to the lowest ground under it
      const ns = Math.max(1, Math.ceil(L / 3));
      const basePoint = (s, y) => {
        // Stop widening below the foundation. Otherwise a 25 m drop
        // makes a triangular fin of masonry poke out of the cliff face.
        const [x, z] = edge(s, Math.max(-1.1, (y - walk) * bat));
        return [x, y, z];
      };
      const levels = Array.from({ length: ns + 1 }, (_, k) => {
        const s = k * L / ns;
        let g = Math.min(...[0, -.6, -1.2].map(o => hAt(...edge(s, o))));
        // a bastion on the brink of a cliff is footed a few metres into the clifftop, not run down to the sea floor behind the rock
        const brow = M.cliffNear?.(...edge(s, 0)); if (brow && brow.d < 12 && brow.H > 8) g = Math.max(g, brow.H - 6);
        return { s, bottom: Math.max(-4, Math.min(y0, g - 1.6)), tide: Math.min(walk - 1, Math.max(-2, g) + 1.1) };
      });
      for (let k = 0; k < ns; k++) {
        const a = levels[k], b = levels[k + 1];
        const strip = (loA, loB, hiA, hiB, col) => {
          const A = basePoint(a.s, loA), B = basePoint(b.s, loB), C = basePoint(b.s, hiB), D = basePoint(a.s, hiA);
          quad(ST, A, B, C, D, col, 3);
          // Align courses along the whole face even where the foot drops away.
          for (const [j, pt] of [A,B,C,D].entries()) {
            const u = ST.u.length - 8 + j * 2;
            ST.u[u] = ((pt[0] - p[0]) * ux + (pt[2] - p[1]) * uz) / 3;
            ST.u[u + 1] = (walk - pt[1]) / 3;
          }
        };
        strip(a.bottom,b.bottom,a.tide,b.tide,[.65,.65,.54]);
        strip(a.tide,b.tide,walk,walk,STONE);
      }
      const cordon = j => { const [x,z] = joint(j,-.15); return [x,walk,z]; };
      rod(ST, cordon(i), cordon(next), .26, 6, STONE.map(v => v * 1.05));
      // splayed embrasures on the seaward faces (narrow inside, wide outside, dark cheeks so they read from afar), a gun in each
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, seaward = sea(mx + nx * 40, mz + nz * 40) || sea(mx + nx * 80, mz + nz * 80), gaps = [];
      if (seaward && (!battery || nz < -.7) && !gate(i) && L > 5) { const n = battery ? 1 : Math.max(1, Math.floor((L - 2) / 6)); for (let k = 0; k < n; k++) gaps.push(((k + .5) / n) * L); }
      const seg = (so1, so2, si1, si2) => { if (so2 - so1 < .1 && si2 - si1 < .1) return; const Ao = at(so1, 0), Bo = at(so2, 0), Ai = si1 === 0 ? joint(i, TH) : at(si1, TH), Bi = si2 === L ? joint(next, TH) : at(si2, TH);
        quad(ST, [Ao[0], walk, Ao[1]], [Bo[0], walk, Bo[1]], [Bo[0], top, Bo[1]], [Ao[0], top, Ao[1]], STONE2, 3);
        quad(ST, [Ao[0], top, Ao[1]], [Bo[0], top, Bo[1]], [Bi[0], top - .15, Bi[1]], [Ai[0], top - .15, Ai[1]], STONE, 3);
        quad(ST, [Bi[0], walk - .05, Bi[1]], [Ai[0], walk - .05, Ai[1]], [Ai[0], top - .15, Ai[1]], [Bi[0], top - .15, Bi[1]], STONE2, 3); };
      let so = 0, si = 0; const wi = .42, wo = .95, ys = walk + .62;
      for (const g of gaps) { const Lo = at(g - wo, 0), Li = at(g - wi, TH), Ro = at(g + wo, 0), Ri = at(g + wi, TH);
        seg(so, g - wo, si, g - wi); so = g + wo; si = g + wi;
        quad(ST, [Lo[0], ys - .2, Lo[1]], [Li[0], ys, Li[1]], [Li[0], top - .15, Li[1]], [Lo[0], top, Lo[1]], CHEEK, 3);     // the cheeks
        quad(ST, [Ri[0], ys, Ri[1]], [Ro[0], ys - .2, Ro[1]], [Ro[0], top, Ro[1]], [Ri[0], top - .15, Ri[1]], CHEEK, 3);
        quad(ST, [Lo[0], ys - .2, Lo[1]], [Ro[0], ys - .2, Ro[1]], [Ri[0], ys, Ri[1]], [Li[0], ys, Li[1]], CHEEK.map(v => v * 1.15), 3);   // the sole
        quad(ST, [Lo[0], walk, Lo[1]], [Ro[0], walk, Ro[1]], [Ro[0], ys - .2, Ro[1]], [Lo[0], ys - .2, Lo[1]], STONE2, 3);   // breast wall below it
        quad(ST, [Ri[0], walk - .05, Ri[1]], [Li[0], walk - .05, Li[1]], [Li[0], ys, Li[1]], [Ri[0], ys, Ri[1]], STONE2, 3);
        guns.push({ x: p[0] + ux * g - nx * 2.25, z: p[1] + uz * g - nz * 2.25, nx, nz, ux, uz }); }
      seg(so, L, si, L);
      // Fan each bastion into its own corner of the rectangular deck. Radial
      // projection into the courtyard folds over at the re-entrant angles.
      if (i % 5 !== 4) {
        const [cx, cz] = C[Math.floor(i / 5)];
        tri(ST, [p[0],walk,p[1]], [q[0],walk,q[1]], [f.x + cx,walk,f.z + cz], TERRE, 3);
      }
      // a gun platform of planks under each gun
      for (const g of gaps) { const c = at(g, TH + 1.15); box(WD, c[0], walk + .05, c[1], 2.4, .1, 2.6, WOOD.map(v => v * .9), Math.atan2(nx, nz), 2, ''); }
    }
    const deck = (x0,z0,x1,z1) => {
      const point = (x,z) => [f.x + x,walk,f.z + z];
      quad(ST, point(x0,z0), point(x1,z0), point(x1,z1), point(x0,z1), TERRE, 3);
    };
    if (battery) {
      deck(-a,-e,a,e);
      // A hatch and coaming over the magazine in the lower storey.
      box(WD, f.x, walk + .08, f.z + 1.6, 2.6,.16,1.8,WOODD,0,2);
      for (const side of [-1,1]) box(IR, f.x + side * .94, walk + .18, f.z + 1.6, .09,.04,1.8,IRON);
    } else {
      deck(-a,-e,a,T-e);
      deck(-a,e-T,a,e);
      deck(-a,T-e,T-a,e-T);
      deck(a-T,T-e,a,e-T);
    // the courtyard (plaza de armas), flagged, and its inner walls with vaulted casemate doors
    const ci = [[-a + T, -e + T], [a - T, -e + T], [a - T, e - T], [-a + T, e - T]].map(([x, z]) => [f.x + x, f.z + z]);
    qn(ST, [ci[3][0], floor, ci[3][1]], [ci[2][0], floor, ci[2][1]], [ci[1][0], floor, ci[1][1]], [ci[0][0], floor, ci[0][1]], [.78, .74, .66], up3, 2);
    for (let i = 0; i < 4; i++) { const p = ci[i], q = ci[(i + 1) % 4]; quad(ST, [q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], walk, p[1]], [q[0], walk, q[1]], STONE2, 3);
      rod(ST, [p[0], walk + .02, p[1]], [q[0], walk + .02, q[1]], .12, 4, STONE);   // a coping along the top
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, nx = -uz, nz = ux; // nx points into the courtyard
      if (a - T > 3 && nx * -f.dz + nz * f.dx < -.5) continue;   // (the stair climbs this wall)
      for (let k = 1; k < L / 3.5; k++) { const x = p[0] + ux * k * 3.5, z = p[1] + uz * k * 3.5; if (Math.abs(k * 3.5 - L) < 2) continue; box(DK, x + nx * .03, floor + 1, z + nz * .03, ux ? 1.2 : .06, 2, uz ? 1.2 : .06, DARK); arch(ST, x + nx * .1, floor + 2, z + nz * .1, .62, .3, STONE, Math.atan2(nx, nz), 5, DARK, .1); } }
    // a stair from the courtyard up to the rampart, along the back wall, with a parapet on its open side
    // (it climbs toward the back wall against a side wall, its top landing on the back rampart)
    if (a - T > 3 && e - T > 3) { const gx = -f.dx, gz = -f.dz, sx = gz, sz = -gx, Sd = (Math.abs(sx) ? a : e) - T - 1.3, Gd = (Math.abs(gx) ? a : e) - T, rise = walk - floor, len = Math.min(Gd * 1.5, Math.max(5, rise * 1.7));
      const base = [f.x + sx * Sd + gx * (Gd - len), f.z + sz * Sd + gz * (Gd - len)], N = Math.max(4, Math.round(rise / .26)), ry = Math.atan2(gx, gz);
      for (let k = 0; k < N; k++) { const t = (k + .5) / N, y = floor + rise * (k + 1) / N; box(ST, base[0] + gx * len * t, (floor + y) / 2, base[1] + gz * len * t, 2.4, y - floor, len / N + .02, STONE2.map(v => v * (k % 2 ? 1 : .95)), ry, 3); }
      const w0 = [base[0] - sx * 1.35, base[1] - sz * 1.35], w1 = [w0[0] + gx * len, w0[1] + gz * len];
      quad(ST, [w0[0], floor, w0[1]], [w1[0], floor, w1[1]], [w1[0], walk + .8, w1[1]], [w0[0], floor + .8, w0[1]], STONE, 3);
      quad(ST, [w1[0] - sx * .3, floor, w1[1] - sz * .3], [w0[0] - sx * .3, floor, w0[1] - sz * .3], [w0[0] - sx * .3, floor + .8, w0[1] - sz * .3], [w1[0] - sx * .3, walk + .8, w1[1] - sz * .3], STONE, 3);
      quad(ST, [w0[0], floor + .8, w0[1]], [w1[0], walk + .8, w1[1]], [w1[0] - sx * .3, walk + .8, w1[1] - sz * .3], [w0[0] - sx * .3, floor + .8, w0[1] - sz * .3], STONE.map(v => v * 1.05), 3); }
    }
    // sentry boxes (garitas) on the bastion points: a corbelled cone, the round box with a slit, a dome and finial
    for (let i = 0; i < NO; i++) { if (i % 5 !== 2) continue; const [x, z] = O[i], dx = x - f.x, dz = z - f.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, gx = x - ux * .35, gz = z - uz * .35;
      cyl(ST, gx, top - 1.5, gz, .2, .9, 1.3, 12, STONE2, false); rod(ST, [gx, top - .25, gz], [gx, top - .05, gz], .98, 12, STONE);
      cyl(ST, gx, top - .2, gz, .85, .85, 2.3, 12, STONE, false); { const lit = FAR && i % 10 === 2; box(lit ? GL : DK, gx + ux * .82, top + 1.1, gz + uz * .82, lit ? .4 : .22, .9, .3, lit ? warm(gx, gz) : DARK, Math.atan2(ux, uz)); }
      for (const s of [-1, 1]) box(DK, gx + (ux * .5 - uz * s * .7), top + 1.1, gz + (uz * .5 + ux * s * .7), .18, .7, .3, DARK, Math.atan2(ux * .5 - uz * s * .7, uz * .5 + ux * s * .7));
      rod(ST, [gx, top + 2.05, gz], [gx, top + 2.2, gz], .97, 12, STONE);
      let pr = .95, py = top + 2.2; for (let k = 1; k <= 4; k++) { const an = k / 4 * Math.PI / 2, rr = .95 * Math.cos(an), yy = top + 2.2 + .95 * Math.sin(an); cyl(ST, gx, py, gz, pr, rr, yy - py, 12, STONE2, k === 4); pr = rr; py = yy; }
      ball(ST, gx, py + .14, gz, .14, STONE, 6, 3); cyl(ST, gx, py + .22, gz, .06, .01, .4, 5, STONE);
      posts.push({ x: gx - ux * 2.4, y: walk, z: gz - uz * 2.4, yaw: Math.atan2(ux, uz), role: 'sentry', look: 1, fort: f }); }
    // the gate: a stone frontispiece on the land-side curtain (pilasters, entablature, the royal arms, a pediment),
    // a round-arched passage with its doors set back, a ramp down to the ground outside, guards either side
    for (let i = 0; i < NO; i++) { if (!gate(i)) continue; const p = O[i], q = O[(i + 1) % NO], [nx, nz] = out(i), tx = -nz, tz = nx, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, ry = Math.atan2(nx, nz);
      const Hs = walk - y0, th = Hs * bat + .65, fo = Hs * bat + .35, Fp = (s, o) => [mx + tx * s + nx * o, mz + tz * s + nz * o], hF = top + 1.3 - y0;
      { const c = Fp(0, fo - th / 2); box(ST, c[0], y0 + hF / 2, c[1], 6.6, hF, th, STONE.map(v => v * 1.03), ry, 3); }
      for (const s of [-1, 1]) for (const ww of [2.35, 3.0]) { const c = Fp(s * ww, fo + .08); box(ST, c[0], y0 + 2.75, c[1], .45, 5.5, .16, STONE.map(v => v * 1.08), ry, 3); }   // pilasters
      { const c = Fp(0, fo + .16); box(ST, c[0], y0 + 5.75, c[1], 7, .5, .3, STONE.map(v => v * 1.1), ry, 3); }                                        // entablature
      { const c = Fp(0, fo + .02); box(DK, c[0], y0 + 1.6, c[1], 2.6, 3.2, .06, DARK, ry); }                                                         // the opening
      { const c = Fp(0, fo + .05);
        entrance(f, ...Fp(0, fo), nx, nz, floor, 2.5, 3.2 - (floor-y0));
        box(DK, c[0], y0 + 3.6, c[1], 2.4, .8, .07, DARK, ry); }
      for (const s of [-1, 1]) { const c = Fp(s * 1.42, fo + .12); box(ST, c[0], y0 + 1.6, c[1], .3, 3.2, .3, STONE.map(v => v * 1.1), ry, 3); }   // jambs
      if (FAR) for (const s of [-1, 1]) { const c = Fp(s * 2.7, fo + .5); box(GL, c[0], y0 + 3.6, c[1], .5, .65, .5, warm(c[0], c[1]), ry); }   // lanterns at the gate
      arch(ST, ...(() => { const c = Fp(0, fo + .2); return [c[0], y0 + 3.2, c[1]]; })(), 1.3, .3, STONE.map(v => v * 1.12), ry, 7);
      { const cy = top + (battery ? 1.5 : -.05), c = Fp(0, fo + .1); box(ST, c[0], cy, c[1], 2.2, 1.64, .3, [.9, .86, .76], ry, 3); const d = Fp(0, fo + .27); box(CL, d[0], cy, d[1], 1.1, 1.3, .05, [.75, .15, .12], ry); const e2 = Fp(0, fo + .29); box(CL, e2[0], cy + .15, e2[1], .5, .45, .05, [.9, .75, .25], ry); }
      // Give the pediment a back and a sloping stone cap, visible from the walk.
      { const rear = Fp(0, fo - th), base = top + 1.3;
        const back = (d, y) => [rear[0] + tx*d,y,rear[1] + tz*d];
        tri(ST,back(3.5,base),back(-3.5,base),back(0,base+1.4),STONE2,3);
        for (const d of [-3.5,3.5]) {
          const side = Fp(d,fo+.1), mid = Fp(0,fo+.1);
          qn(ST,back(d,base),[side[0],base,side[1]],[mid[0],base+1.4,mid[1]],back(0,base+1.4),STONE,up3,3);
        }
      }
      { const L0 = Fp(-3.5, fo + .1), R0 = Fp(3.5, fo + .1), A0 = Fp(0, fo + .1); tri(ST, [L0[0], top + 1.3, L0[1]], [R0[0], top + 1.3, R0[1]], [A0[0], top + 2.7, A0[1]], STONE.map(v => v * 1.1), 3);
        for (const s of [-1, 1]) { const b = Fp(s * 3.3, fo - .1); cyl(ST, b[0], top + 1.3, b[1], .2, .2, .35, 6, STONE); ball(ST, b[0], top + 1.9, b[1], .26, STONE, 6, 4); } }
      // the ramp from the threshold down (or up) to the ground outside, with low side walls
      { const gy = hAt(...Fp(0, fo + 7)), Lr = Math.min(11, Math.max(4, Math.abs(gy - floor) * 3 + 2)), S = Fp(0, fo), E = Fp(0, fo + Lr), yE = hAt(E[0], E[1]) + .04;
        ramp = { x: S[0], z: S[1], nx, nz, length: Lr, start: floor, end: yE };
        qn(ST, [S[0] - tx * 1.7, floor, S[1] - tz * 1.7], [S[0] + tx * 1.7, floor, S[1] + tz * 1.7], [E[0] + tx * 1.7, yE, E[1] + tz * 1.7], [E[0] - tx * 1.7, yE, E[1] - tz * 1.7], [.8, .76, .67], up3, 2);
        for (const s of [-1, 1]) { const a0 = [S[0] + tx * s * 1.9, S[1] + tz * s * 1.9], a1 = [E[0] + tx * s * 1.9, E[1] + tz * s * 1.9], lo = Math.min(floor, yE, ...[0, .25, .5, .75, 1].map(t => hAt(a0[0] + (a1[0] - a0[0]) * t, a0[1] + (a1[1] - a0[1]) * t))) - .6;
          const wall = (pt, d, y) => [pt[0] + tx * d, y, pt[1] + tz * d];
          for (const d of [-.25,.25]) qn(ST,wall(a0,d,lo),wall(a1,d,lo),wall(a1,d,yE+.42),wall(a0,d,floor+.65),STONE2,[tx*d,0,tz*d],3);
          qn(ST,wall(a0,-.25,floor+.65),wall(a0,.25,floor+.65),wall(a1,.25,yE+.42),wall(a1,-.25,yE+.42),STONE,up3,3);
          qn(ST,wall(a1,-.25,lo),wall(a1,.25,lo),wall(a1,.25,yE+.42),wall(a1,-.25,yE+.42),STONE2,[nx,0,nz],3); }
        for (const s of [-1, 1]) { const gp = Fp(s * 1.15, fo + 1.1); posts.push({ x: gp[0], y: floor + (yE - floor) * 1.1 / Lr, z: gp[1], yaw: ry, role: 'guard', fort: f }); } } }
    // the guns: a carriage (cheeks, axletrees, trucks) on its platform, a tapered barrel run out through the
    // embrasure with its muzzle beyond the wall, shot piled by it, a rammer, a gunner or two at each
    for (const g of guns) { const ry = Math.atan2(g.nx, g.nz), F = rot(g.x, g.z, ry), y = walk + .1, CAR = [.46, .25, .16], WG = FAR ? WD : GW, IG = FAR ? IR : GI; g.vw = [WG.p.length, 0]; g.vi = [IG.p.length, 0];
      for (const s of [-1, 1]) { const ch = F(s * .34, y + .42, -.05); box(WG, ch[0], ch[1], ch[2], .12, .46, 1.5, CAR, ry, 1, ''); const c2 = F(s * .34, y + .72, .35); box(WG, c2[0], c2[1], c2[2], .12, .2, .6, CAR, ry, 1, ''); }
      { const tr = F(0, y + .5, -.75); box(WG, tr[0], tr[1], tr[2], .6, .12, .14, CAR, ry, 1, ''); }
      if (!FAR) for (const zz of [-.55, .5]) { const A = F(-.55, y + .2, zz), Bq = F(.55, y + .2, zz); rod(WG, A, Bq, .06, 4, WOODD); for (const s of [-1, 1]) { const c = F(s * .5, y + .2, zz); rod(WG, [c[0] - Math.cos(ry) * .06, c[1], c[2] + Math.sin(ry) * .06], [c[0] + Math.cos(ry) * .06, c[1], c[2] - Math.sin(ry) * .06], .2, 8, WOODD); } }
      if (FAR) rod(IG, F(0, y + .8, -.95), F(0, y + .85, 2.62), .22, 5, IRON);                                                         // the barrel, run out
      else { rod(IG, F(0, y + .8, -.95), F(0, y + .82, 0), .23, 8, IRON); rod(IG, F(0, y + .82, 0), F(0, y + .84, 2.3), .18, 8, IRON);          // reinforce and chase
      rod(IG, F(0, y + .84, 2.3), F(0, y + .85, 2.62), .23, 8, IRON); rod(IG, F(0, y + .82, -.05), F(0, y + .82, .08), .26, 8, IRON);     // the muzzle swell, a ring
      { const cb = F(0, y + .8, -1.1); ball(IG, cb[0], cb[1], cb[2], .1, IRON, 6, 3); } { const tn = F(0, y + .74, .2); rod(IG, [tn[0] - Math.cos(ry) * .4, tn[1], tn[2] + Math.sin(ry) * .4], [tn[0] + Math.cos(ry) * .4, tn[1], tn[2] - Math.sin(ry) * .4], .07, 5, IRON); }
      g.vw[1] = WG.p.length; g.vi[1] = IG.p.length;
      { const sp = F(1.74, 0, -.9); shotPile(sp[0], walk, sp[2], ry); }
      { const r0 = F(-1.05, y, -.2), r1 = F(-1.05, y + 2.3, .55); rod(WD, r0, r1, .035, 4, WOOD); const hd = F(-1.05, y + 2.32, .56); cyl(WD, hd[0], hd[1] - .15, hd[2], .1, .1, .3, 6, WOODD); } }
      crews.push({ F, ry, pair: r() < .7 });
    }
    // Preserve the two former battery crew rolls for later procedural blocks.
    if (battery) { r(); r(); }
    // inside: barracks along one side, the powder magazine, a cistern, the flag on the seaward bastion
    { const w2 = (a - T) * 2 - 3, d2 = 4.2;
      const ccx = f.x - (a - T - d2 / 2 - .4) * f.dx, ccz = f.z + (Math.abs(f.dz) ? -(e - T - d2 / 2 - .4) * f.dz : 0);
      const bl = Math.min(w2 * .6, (a - T - 3.4) * 2), bw = Math.abs(f.dz) ? bl : d2, bd = Math.abs(f.dz) ? d2 : bl, dzs = Math.abs(f.dz) > 0;
      if (a - T > 3 && e - T > 3) { box(PL, ccx, floor + 1.4, ccz, bw, 2.8, bd, [.92, .86, .74], 0, 4); hipRoof(TL, ccx, floor + 2.8, ccz, bw, bd, 1.4, .3, TILE, 0, 1.2);
        const nn = [f.dx, f.dz], fc = [ccx + f.dx * bw / 2, ccz + f.dz * bd / 2], Lf = dzs ? bw : bd; windowRow(fc[0], fc[1], nn[0], nn[1], Lf, floor + .9, Math.max(2, Math.floor(Lf / 2.6)), 'win', SHUT[0]); }
      const mp = [f.x + (dzs ? (a - T) * .45 : f.dx * .5), f.z + (dzs ? f.dz * .5 : (e - T) * .45)], mry = Math.atan2(f.dx, f.dz), mside = [Math.cos(mry), -Math.sin(mry)];
      if (a - T > 3 && e - T > 3) { box(ST, mp[0], floor + 1.2, mp[1], 3.4, 2.4, 3, STONE, mry, 3); gableRoof(ST, mp[0], floor + 2.4, mp[1], 3.4, 3, 1.2, .2, STONE2, STONE, mry, 3); door(mp[0] + f.dx * 1.5, mp[1] + f.dz * 1.5, f.dx, f.dz, floor, .9, 1.7);
        for (const s of [-1, 1]) batter(ST, mp[0] + mside[0] * s * 1.85, floor, mp[1] + mside[1] * s * 1.85, .4, 2.2, 3.2, .1, STONE2, mry, 3);   // buttresses
        const cw = dzs ? [f.x - (a - T - 4.4), f.z + f.dz * (e - T) * .25] : [f.x + f.dx * (a - T) * .25, f.z - (e - T - 4.4)];
        cyl(ST, cw[0], floor, cw[1], .95, .95, .85, 12, STONE, false); cyl(DK, cw[0], floor + .84, cw[1], .75, .75, .02, 10, DARK); rod(ST, [cw[0], floor + .85, cw[1]], [cw[0], floor + .95, cw[1]], .98, 12, STONE.map(v => v * 1.05));
        for (const s of [-1, 1]) rod(WD, [cw[0] + s * .8, floor + .9, cw[1]], [cw[0] + s * .8, floor + 2.4, cw[1]], .06, 4, WOODD); rod(WD, [cw[0] - .9, floor + 2.35, cw[1]], [cw[0] + .9, floor + 2.35, cw[1]], .07, 5, WOODD); } }
    let best = 0, bi = 0; for (let i = 2; i < NO; i += 5) { const [x, z] = O[i], k = (sea(x + (x - f.x) * 2, z + (z - f.z) * 2) ? 1 : 0) + (coastD(x, z) < 20 ? .5 : 0); if (k > best) { best = k; bi = i; } }
    { const [x, z] = O[bi], dx = x - f.x, dz = z - f.z, L = Math.hypot(dx, dz); flags.push({ f, x: x - dx / L * 4.3, y: walk, z: z - dz / L * 4.3 });
      // the officer of the watch by the flag, his telescope on the sea; another in the courtyard
      posts.push({ x: x - dx / L * 6.4 + dz / L * .6, y: walk, z: z - dz / L * 6.4 - dx / L * .6, yaw: Math.atan2(dx, dz), role: 'officer', fort: f });
      if (a - T > 3 && e - T > 3) posts.push({ x: f.x + f.dx * (a - T) * .55, y: floor, z: f.z + f.dz * (e - T) * .55, yaw: Math.atan2(-f.dx, -f.dz), role: 'officer', fort: f }); }
    // Carriages on adjacent faces of a bastion converge. Place the crew only
    // after both guns, the sentries and the flag have claimed their space.
    const occupied = [...posts.filter(p => p.fort === f), flags[flags.length - 1]];
    for (const {F, ry, pair} of crews) {
      let count = 0;
      for (const [side, back] of [[-1.02,1.52],[.96,1.74],[0,2.04],[-1.5,1.83],[.46,2.12]]) {
        const [x,,z] = F(side,0,-back);
        if (occupied.some(p => Math.hypot(p.x-x,p.z-z) < 1.08)) continue;
        if (guns.some(g => {
          const dx = x-g.x, dz = z-g.z;
          return Math.abs(dx*g.nz-dz*g.nx) < .89 && dx*g.nx+dz*g.nz > -1.45 && dx*g.nx+dz*g.nz < 2.65;
        })) continue;
        const gunner = { x, y: walk, z, yaw: ry + Math.sign(side)*.4, role: 'gunner', fort: f };
        posts.push(gunner);
        occupied.push(gunner);
        if (++count === (pair ? 2 : 1)) break;
      }
    }
    // the castle keeps a round watch tower out on the headland's point (terrain.ts WATCH: a level spot for it)
    if (M.WATCH && Math.hypot(M.WATCH.x - f.x, M.WATCH.z - f.z) < 80) { const { x, z, r: R } = M.WATCH; watchTower(x, z, R, 16, hAt(x, z), posts, f);
      solid(x, z, R * 1.9, R * .95); solid(x, z, R * .95, R * 1.9); solid(x, z, R * 1.5); }
    // what a man walks into: the curtains with the batter of their foot, and each bastion in strips across its arrowhead
    solid(f.x, f.z, f.w + 1.6, f.d + 1.6);
    for (let i = 0; i < NO; i += 5) { const B = O.slice(i, i + 5).map(([x, z], k) => [x + corners[i + k][0] * .8, z + corners[i + k][1] * .8]), xs = B.map(p => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), n = 7, dx = (x1 - x0) / n;
      for (let k = 0; k < n; k++) { const x = x0 + (k + .5) * dx; let lo = 1e9, hi = -1e9;
        for (let q = 0; q < 5; q++) { const p = B[q], v = B[(q + 1) % 5]; if ((p[0] > x) === (v[0] > x)) continue; const z = p[1] + (v[1] - p[1]) * (x - p[0]) / (v[0] - p[0]); lo = Math.min(lo, z); hi = Math.max(hi, z); }
        if (hi > lo) solid(x, (lo + hi) / 2, dx, hi - lo); } }
    towers[f.id] = { x: f.x, z: f.z, guns, walk, ramp };
  }

  /* ---------- the waterfront: the stone quay wall with steps, the piers, the old quay's rails ---------- */
  function waterfront() {
    const SW = SEAWALL, yc = 1.62;   // yc: the coping's top, a step's edge above the made ground behind it (1.55)
    // the front draws from a stream of its own and leaves the town's where it always stood after it (3227 draws on)
    let after = seed; for (let i = 0; i < 3227; i++) after = (after * 16807) % 2147483647;
    // one continuous wall along a smoothed line of the shore (each stretch between gaps): a battered face of ashlar from the
    // sea floor to the coping, the coping a band of cut stone along the top, a bollard every 12 m. The line keeps to the
    // foot of the made ground's slope, so no bank shows in front of the wall.
    const shoreZ = x => { let z = SW.z; while (coastD(x, z) > 0 && z > SW.z - 60) z -= .5; z -= 3; while (hAt(x, z) < .05 && z < SW.z + 4) z += .2; return z; };
    const coping = [], spans = []; { let cur = null; for (let x = SW.x0; x <= SW.x1 + .01; x += 2) { const gap = (SW.gaps || []).some(([a, b]) => x > a - 1 && x < b + 1);
      if (gap) { if (cur) spans.push(cur); cur = null; continue; } (cur ||= []).push({ x, z: shoreZ(x) }); } if (cur) spans.push(cur); }
    const cw = 1.1, SETT = [.82, .72, .58], wear = (x, z) => .93 + .07 * Math.sin(x * .37 + z * .21) * Math.cos(z * .29 - x * .13) + .04 * Math.sin(x * 1.9 + z * 2.7) * Math.sin(z * 1.3 - x * .7);
    for (const P0 of spans) { if (P0.length < 3) continue; const N = P0.length, z0 = i => i < 0 ? 2 * P0[0].z - P0[-i].z : i >= N ? 2 * P0[N - 1].z - P0[2 * N - 2 - i].z : P0[i].z;   // (run on straight past the ends)
      const P = P0.map((p, i) => { let sz = 0; for (let j = -3; j <= 3; j++) sz += Math.min(z0(i + j), z0(i + j - 1), z0(i + j + 1)); return { x: p.x, z: sz / 7 }; });   // smoothed over ±6 m
      P.forEach((p, i) => { const q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], tx = q.x - o.x, tz = q.z - o.z, l = Math.hypot(tx, tz) || 1; p.nx = tz / l; p.nz = -tx / l;   // outward (toward the sea, -z)
        if (p.nz > 0) { p.nx = -p.nx; p.nz = -p.nz; } });
      const yb = -2.5, out = .55, at = (p, o, y) => [p.x + p.nx * o, y, p.z + p.nz * o];
      for (let i = 0; i < P.length - 1; i++) { const a = P[i], c = P[i + 1], tone = [.9, .87, .82].map(v => v * (.96 + .06 * Math.sin(a.x * .7)));
        qn(ST, at(a, out, yb), at(c, out, yb), at(c, 0, yc - .3), at(a, 0, yc - .3), tone, [a.nx, .3, a.nz], 3);               // the battered face
        qn(ST, at(a, .12, yc - .3), at(c, .12, yc - .3), at(c, .12, yc), at(a, .12, yc), STONE, [a.nx, 0, a.nz], 3);           // the coping's front
        qn(ST, at(a, .12, yc), at(c, .12, yc), at(c, -cw, yc), at(a, -cw, yc), STONE, [0, 1, 0], 3); }                         // and its top
      // the quay's paving: setts behind the coping, 3.4 m of them, sunk into the ground along the inner edge (or up to the
      // paved street where that runs close behind)
      const base = CB.p.length / 3; P.forEach(p => { const w = p.x > -46 && p.x < 26 ? Math.max(.8, Math.min(3.4, (-54.6 - p.z) / -p.nz - cw)) : 3.4;
        for (const [o, y] of [[cw - .05, yc - .02], [cw + w * .7, yc - .035], [cw + w, w < 3.4 ? 1.575 : 1.52]]) { const q = at(p, -o, y), t = wear(q[0], q[2]) * (y < 1.55 ? .86 : 1); CB.p.push(...q); CB.n.push(0, 1, 0); CB.c.push(SETT[0] * t, SETT[1] * t, SETT[2] * t, 1); CB.u.push(q[0], q[2]); } });
      for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < 2; j++) { const a = base + i * 3 + j, b = a + 3; CB.i.push(a, b, a + 1, a + 1, b, b + 1); }
      coping.push(...P);
      const e0 = P[0], e1 = P[P.length - 1];   // the ends, returned into the bank
      for (const [p, sd] of [[e0, -1], [e1, 1]]) { const tx = -p.nz * sd, tz = p.nx * sd; qn(ST, at(p, out, yb), at(p, -cw - 3.4, yb), at(p, -cw - 3.4, yc - .1), at(p, .1, yc), STONE, [tx, 0, tz], 3); }
      if (!FAR) for (let i = 3; i < P.length - 1; i += 6) { const p = P[i]; if (Math.abs(p.x - QUAY.x) > 6 && !PIERS.some(q => Math.abs(p.x - q.x) < 3)) { cyl(IR, p.x - p.nx * .5, yc, p.z - p.nz * .5, .18, .14, .5, 8, IRON); solid(p.x - p.nx * .5, p.z - p.nz * .5, .36); } } }
    // the coping at x, and a place on the quay: back metres inland of the coping's edge, facing the sea when turned by ry
    const cop = x => { let i = 1; while (i < coping.length - 1 && coping[i].x < x) i++; const a = coping[i - 1], c = coping[i], t = Math.max(0, Math.min(1, (x - a.x) / (c.x - a.x))); return { x, z: a.z + (c.z - a.z) * t, nx: a.nx, nz: a.nz }; };
    const ashore = (x, back) => { const p = cop(x); return { x: x - p.nx * back, z: p.z - p.nz * back, ry: Math.atan2(p.nx, p.nz) }; };
    // The steps share the smoothed coping line, with masonry down to the seabed.
    const STEPS = [-4, 2, -84, -54, 64, 96];
    for (const sx of STEPS) {
      const edge = coping.find(p => p.x === sx);
      if (!edge) continue;
      const ry = Math.atan2(edge.nx, edge.nz);
      for (let k = 0; k < 6; k++) {
        const d = .12 + k * .46, top = yc - .2 - k * .29;
        box(ST, edge.x + edge.nx * d, (top - 2) / 2, edge.z + edge.nz * d, 2.2, top + 2, .5, STONE2, ry, 3);
      }
    }
    // nobody walks down the wall's face: it is shut to the walkers all along, but for the old quay and the steps
    for (let i = 0; i < coping.length - 1; i++) { const a = coping[i], c = coping[i + 1], x = (a.x + c.x) / 2; if (c.x - a.x > 3 || Math.abs(x - QUAY.x) < QUAY.w / 2 + 1 || STEPS.some(s => Math.abs(x - s) < 1.5)) continue;
      solid(x + a.nx * .8, (a.z + c.z) / 2 + a.nz * .8, 2.3, .9, Math.atan2(a.nx, a.nz)); }
    // wooden piers: bents of heavy piles with a cap beam and cross bracing, stringers, planking level with the coping they
    // run in under, thick rope rails on posts, bollards, a ladder, cargo stacked along one side; boats moored alongside
    const ROPE = [.66, .55, .38];
    const landing = (x, hw) => Math.max(cop(x - hw).z, cop(x + hw).z) + .3;   // where a deck of half-width hw ends, just under the coping
    for (const p of PIERS) { const hw = p.w / 2, zE = landing(p.x, hw), zF = Math.min(cop(p.x - hw).z, cop(p.x + hw).z) - .4, L = zE - p.z0, yd = 1.55;
      for (let z = p.z0; z <= zF; z += 3) { const lean = (r() - .5) * .12;
        for (const s of [-1, 1]) { const px = p.x + s * (hw - .1); rod(WD, [px + lean, -3.5, z], [px, yd - .05, z], .27, FAR ? 4 : 8, tint(WOODD, .85, .25));
          if (!FAR) cyl(WD, px, -.25, z, .3, .3, .5, 8, [.24, .26, .2]); }                                                             // weed and wet at the waterline
        box(WD, p.x, yd - .42, z, p.w + .7, .32, .34, WOODD, 0, 1);                                                          // the cap beam
        if (z + 3 <= zF) for (const s of [-1, 1]) rod(WD, [p.x + s * (hw - .1), yd - .6, z], [p.x + s * (hw - .1), -.4, z + 3], .09, 4, WOODD); // bracing
        rod(WD, [p.x - hw + .1, yd - .6, z], [p.x + hw - .1, -.2, z], .08, 4, WOODD); }
      for (const s of [-1, 1]) box(WD, p.x + s * (hw - .15), yd - .2, (p.z0 + zE) / 2, .22, .3, L, WOODD, 0, 2);
      for (let z = p.z0; z < zE - .3; z += .32) plank(p.x + (r() - .5) * .05, yd + .045 + (r() - .5) * .02, z + .15, p.w + (r() - .5) * .1, .28, tint(WOOD, .8, .35), (r() - .5) * .02);
      box(WD, p.x, yd - .01 + (FAR ? .05 : 0), (p.z0 + zE) / 2, p.w, .1, L, FAR ? WOOD.map(v => v * .85) : WOODD, 0, 2, FAR ? 'b' : 'tb');   // the deck's edge
      if (!FAR) for (const s of [-1, 1]) for (let z = p.z0 + .3; z <= zF; z += 3) { const x = p.x + s * (hw - .12); if (s < 0 && Math.abs(z - (p.z0 + 9.3)) < 1) continue;   // a gap for the ladder
        rod(WD, [x, yd, z], [x, yd + 1.15, z], .13, 6, WOODD); cyl(WD, x, yd + 1.15, z, .15, .1, .08, 6, WOODD);
        if (z + 3 <= zF && !(s < 0 && Math.abs(z + 3 - (p.z0 + 9.3)) < 1)) { rope(WD, [x, yd + 1.02, z], [x, yd + 1.02, z + 3], .22, .065, ROPE, 4); rope(WD, [x, yd + .55, z], [x, yd + .55, z + 3], .12, .045, ROPE, 3); } }
      if (!FAR) { const z = p.z0 + 9.3, x = p.x - hw - .15; for (const e of [-.3, .3]) rod(WD, [x, -1, z + e], [x, yd + .9, z + e], .05, 4, WOODD); for (let y = -.6; y < yd; y += .4) rod(WD, [x, y, z - .3], [x, y, z + .3], .035, 4, WOODD); }
      if (!FAR) for (const z of [p.z0 + .7, p.z0 + 6, p.z0 + 12.5, zF - 1.5]) for (const s of [-1, 1]) { const x = p.x + s * (hw - .45); cyl(IR, x, yd, z, .17, .13, .42, 8, IRON); cyl(IR, x, yd + .42, z, .2, .2, .07, 8, IRON); }
      // cargo along the west side: crates in stacks, barrels, sacks, a coil of rope
      for (let z = p.z0 + 2; z < zF - 3; z += 4.5) { const t = r(), x = p.x - hw + .75;
        if (t < .35) { crate(x, yd + .05, z, 1, r() * .3); crate(x, yd + .05, z + .8, 1, r() * .3); crate(x, yd + .75, z + .4, .9, r()); }
        else if (t < .65) { for (let i = 0; i < 3; i++) barrel(x + (i % 2) * .1, yd + .05, z + i * .66, .9); barrel(x, yd + .83, z + .33, .85, true); }
        else { sacks(x + .1, yd + .05, z + .3); box(CL, x, yd + .27, z + 1.6, .7, .44, .7, [.72, .62, .42], r()); } }
      if (!FAR) cyl(WD, p.x + .4, yd + .05, p.z0 + 4, .45, .45, .18, 10, ROPE); if (!FAR) disc(DK, p.x + .4, yd + .24, p.z0 + 4, .2, 8, [.3, .24, .16]); }
    // boats moored alongside the piers, their painters made fast to a bollard; a sloop's longboat with a stubby mast; two more
    // lying along the wall
    { const [A, C] = PIERS, Bs = [[A.x + A.w / 2 + 1.5, A.z0 + 8, 0, 6.5, true, [.25, .38, .5]], [A.x - A.w / 2 - 1.4, A.z0 + 17, Math.PI, 5.5, false, [.55, .22, .16]],
        [C.x - C.w / 2 - 1.9, C.z0 + 13, .06, 5, false, [.3, .42, .3]], [C.x + C.w / 2 + 1.7, C.z0 + 8, Math.PI - .05, 7, true, [.6, .5, .26]]];
      const PAINT = [[.25, .38, .5], [.55, .22, .16], [.3, .42, .3], [.6, .5, .26], [.5, .3, .2], [.22, .3, .44], [.42, .32, .22]];
      for (const p of PIERS.slice(2)) { const L = p.z1 - p.z0; for (const [s, f, flip] of [[1, .24, 0], [-1, .55, 1], [1, .74, 1]]) { if (r() < .25) continue; const x = p.x + s * (p.w / 2 + 1.6), len = 5 + r() * 2.5, z = Math.min(p.z0 + L * f, cop(x).z - len / 2 - 1.4);
          const b = [x, z, flip ? Math.PI + (r() - .5) * .1 : (r() - .5) * .1, len, r() < .4, pick(PAINT)]; if (!Bs.some(o => Math.abs(o[0] - x) < 2 && Math.abs(o[1] - z) < (o[3] + len) / 2 + .8)) Bs.push(b); } }
      for (const [x, z, ang, len, mast, paint] of Bs) { if (hAt(x, z) > -.6) continue; boat(x, .3, z, ang, len, mast, paint);
        const bow = [x + Math.sin(ang) * len * .48, .85, z + Math.cos(ang) * len * .48], px = PIERS.reduce((a, p) => Math.abs(x - p.x) < Math.abs(x - a) ? p.x : a, 1e9); rope(WD, bow, [px + Math.sign(x - px) * 1.2, 1.9, bow[2] + 1.4], .4, .03, ROPE, 5); }
      for (const [x, len, mast, paint] of [[-10, 5, false, [.5, .3, .2]], [-19, 6, true, [.22, .3, .44]]]) { const z = cop(x).z - 1.7; boat(x, .3, z, Math.PI / 2, len, mast, paint); rope(WD, [x + len * .48, .85, z], [x + len * .48 + .9, yc, cop(x).z + .2], .2, .03, ROPE, 5); } }
    // fishing boats drawn up on the beaches either side of the town, bows to the sea
    for (const x0 of [-150, -138, -127, 140, 151, 163]) { const x = x0 + (r() - .5) * 3; let z = -30; while (coastD(x, z) > 2.5 && z > -160) z -= .5;
      if (coastD(x, z) < 0 || Math.abs(hAt(x, z)) > 1.2 || BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(z - b.z) < b.d / 2 + 3)) continue;
      const gx = coastD(x + 1, z) - coastD(x - 1, z), gz = coastD(x, z + 1) - coastD(x, z - 1), ang = Math.atan2(-gx, -gz) + (r() - .5) * .4, len = 4.5 + r() * 1.5; boat(x, hAt(x, z) + .28, z, ang, len, false, pick([[.42, .32, .22], [.3, .42, .3], [.55, .22, .16], [.25, .38, .5]])); solid(x, z, len * .26, len, ang); }
    // the market: stalls in two groups along the quay's inner edge, by the wharves, fronts to the paved way, and three more
    // behind the church across the street from the quay
    for (const x of [-57, -53.4, -49.8, 77, 80.6, 84.2]) { const p = ashore(x, 5.9); stall(p.x, p.z, p.ry, pick(CLOTH)); }
    for (const x of [-3.8, 0, 3.8]) stall(x, SW.z + 6.7, Math.PI, pick(CLOTH));
    // cargo cranes at the ends of the first pier and the longest of the new ones, each with a slung crate just swung in over the deck
    for (const p of [PIERS[0], PIERS[2]].filter(Boolean)) { const x = p.x - .4, z = p.z0 + 1.5, yd = 1.55; rod(WD, [x, yd, z], [x, yd + 6.5, z], .2, 6, WOODD); rod(WD, [x, yd + 6, z], [x + .7, yd + 6.6, z + 3.4], .12, 5, WOODD); rod(WD, [x, yd + 3, z], [x + .45, yd + 6.3, z + 2.2], .08, 4, WOODD);
      const hx = x + .7, hz = z + 3.3, hy = yd + 1.7; rod(WD, [hx, yd + 6.6, hz], [hx, hy + .75, hz], .035, 4, ROPE); box(WD, hx, hy - .4, hz, .8, .8, .8, [.6, .45, .28], 0, 1, '');
      if (!FAR) for (const a of [-.38, .38]) for (const b of [-.38, .38]) rod(WD, [hx, hy + .75, hz], [hx + a, hy, hz + b], .025, 3, ROPE); }
    // the quay the men use: planking on piles out into the harbour (its top at 1.6, where view.ts stands them), level with the
    // coping it runs in under
    const qE = landing(QUAY.x, QUAY.w / 2), qF = Math.min(cop(QUAY.x - QUAY.w / 2).z, cop(QUAY.x + QUAY.w / 2).z) - .4, qL = qE - QUAY.z0 + 1, qM = (qE + QUAY.z0 - 1) / 2;
    for (let z = QUAY.z0; z <= qF; z += 3) for (const s of [-1, 1]) cyl(WD, QUAY.x + s * (QUAY.w / 2 - .2), -3.5, z, .22, .19, 4.95, 6, WOODD, true);
    for (const s of [-1, 0, 1]) box(WD, QUAY.x + s * (QUAY.w / 2 - .2), 1.3, qM, .25, .3, qL, WOODD, 0, 2);
    for (let z = QUAY.z0 - 1; z < qE - .3; z += .32) plank(QUAY.x + (r() - .5) * .04, 1.6 + (r() - .5) * .02, z + .15, QUAY.w, .28, tint(WOOD, .85, .3), (r() - .5) * .02);
    box(WD, QUAY.x, 1.53 + (FAR ? .05 : 0), qM, QUAY.w, .1, qL, FAR ? WOOD.map(v => v * .85) : WOODD, 0, 2, FAR ? 'b' : 'tb');
    // its bollards and the rope rails along its sides
    if (!FAR) for (let z = QUAY.z0 + 1; z <= qF; z += 4) for (const s of [-1, 1]) { const x = QUAY.x + s * (QUAY.w / 2 - .15); rod(WD, [x, 1.6, z], [x, 2.65, z], .08, 5, WOODD);
      if (z + 4 <= qF) rope(WD, [x, 2.55, z], [x, 2.55, z + 4], .22, .06, ROPE, 5); }
    if (!FAR) for (const z of [QUAY.z0 + .8, QUAY.z0 + 10]) for (const s of [-1, 1]) cyl(IR, QUAY.x + s * (QUAY.w / 2 - .5), 1.6, z, .17, .14, .45, 8, IRON);
    // cargo heaped by the wharves, just off the quay's paved way (back 5.6), or at its edge by the wall where the street runs
    // close behind (back 2.2): barrels two deep, crates, sacks
    [[-97, 5.6], [-87, 5.6], [-67, 5.6], [-38, 5.6], [-24, 2.2], [13.2, 2.2], [68, 5.4], [99.5, 5.6], [108.5, 5.6]].forEach(([hx, back], k) => { const p = ashore(hx, back), f = rot(p.x, p.z, p.ry), y = hAt(p.x, p.z) + (back < 4 ? .04 : 0), at = (a, c, yy = 0) => f(a, y + yy, c);
      if (k % 3 === 0) { solid(p.x, p.z, 2, 1.4, p.ry); for (let i = 0; i < 6; i++) barrel(...at((i % 3 - 1) * .68, (Math.floor(i / 3) - .5) * .68)); for (const a of [-.34, .34]) barrel(...at(a, 0, .9)); }
      else if (k % 3 === 1) { solid(p.x, p.z, 2.1, 1, p.ry); crate(...at(-.55, 0), 1.2, p.ry + r() * .3); crate(...at(.5, .05), 1.1, p.ry - r() * .3); crate(...at(0, 0, .8), 1, p.ry + r()); }
      else { solid(p.x, p.z, 2.6, 1, p.ry); sacks(...at(-.5, 0)); crate(...at(.95, 0), 1, p.ry + r() * .4); } });
    seed = after;
  }

  /* ---------- cobbled streets and the plaza, with lanterns, stalls and carts ---------- */
  const inB = (x, z, pad) => BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + pad + (b.kind === 'fort' ? 8 : 0) && Math.abs(z - b.z) < b.d / 2 + pad + (b.kind === 'fort' ? 8 : 0));
  const patios = [], onStreet = (S, x, z, pad) => { const [a, c] = S.pts, h = (S.w + 2.4) / 2 + pad; return x > Math.min(a.x, c.x) - h && x < Math.max(a.x, c.x) + h && z > Math.min(a.z, c.z) - h && z < Math.max(a.z, c.z) + h; };
  // A carved stone fountain, stepped plinth and two open bowls. Keep the lips
  // hollow so the water remains visible when looking down from the raid camera.
  function fountain(x, y, z) {
    const water = [.31,.50,.48], rim = [1,.95,.83], moss = [.54,.6,.48];
    const at = (a, r, h) => [x + Math.cos(a)*r,y+h,z+Math.sin(a)*r];
    const ring = (radius, width, h, depth, col, n = 24) => {
      for (let k = 0; k < n; k++) {
        const a = k*2*Math.PI/n, b = (k+1)*2*Math.PI/n;
        const ia = at(a,radius-width,h), ib = at(b,radius-width,h);
        const oa = at(a,radius,h), ob = at(b,radius,h);
        quad(ST,ia,oa,ob,ib,col,2);
        quad(ST,at(a,radius,h-depth),at(b,radius,h-depth),ob,oa,col,2);
        quad(ST,at(b,radius-width,h-depth),at(a,radius-width,h-depth),ia,ib,STONE2,2);
      }
    };
    cyl(ST,x,y-.1,z,2.92,2.92,.4,24,STONE2);
    cyl(ST,x,y+.3,z,2.68,2.61,.24,24,STONE);
    cyl(ST,x,y+.54,z,2.44,2.4,.35,24,moss,false);
    ring(2.53,.36,1,.2,rim);
    // Deeper colour at the central pier and under the rim, pale patches
    // where the streams strike. Reflected arcs are animated in drawRipples.
    const bands = [[.5,.58],[1.25,.95],[1.84,1.14],[2.31,.54]];
    const lake = (j,k) => at(k*Math.PI/24,bands[j][0],.87);
    const tone = (j,k) => water.map(v => v*bands[j][1]*(1+.08*Math.sin(k*1.93+j*3.1)));
    for (let j = 1; j < bands.length; j++) for (let k = 0; k < 48; k++) {
      qx(CL,lake(j-1,k),lake(j,k),lake(j,k+1),lake(j-1,k+1),[[0,0],[1,0],[1,1],[0,1]],
        [tone(j-1,k),tone(j,k),tone(j,k+1),tone(j-1,k+1)],up3);
    }
    cyl(ST,x,y+.83,z,.73,.61,.31,12,moss);
    cyl(ST,x,y+1.14,z,.47,.28,1.04,12,STONE);
    cyl(ST,x,y+2.18,z,.42,1.18,.48,16,STONE2,false);
    ring(1.22,.16,2.8,.18,rim,16);
    disc(CL,x,y+2.72,z,1.13,16,water);
    cyl(ST,x,y+2.7,z,.26,.15,.65,10,STONE);
    cyl(ST,x,y+3.35,z,.2,.58,.26,12,STONE2);
    ring(.61,.1,3.72,.12,rim,12);
    disc(CL,x,y+3.68,z,.56,12,water);
    ball(ST,x,y+3.77,z,.17,rim,8,5);
    for (let k = 0; k < 8; k++) {
      const a = k*Math.PI/4;
      const stream = (r0,h0,r1,h1,thick) => {
        const pos = t => at(a,r0 + (r1-r0)*t,h0 - (h0-h1)*t*t);
        for (let j = 0; j < 5; j++) rod(CL,pos(j/5),pos((j+1)/5),thick,5,[.64,.84,.79]);
        ball(CL,...pos(1),thick*2.1,[.79,.89,.81],6,3);
      };
      if (k%2 === 0) stream(.59,3.7,.92,2.7,.022);
      const lip = at(a,1.2,2.71);
      ball(ST,...lip,.145,STONE,6,4);
      stream(1.31,2.72,1.84,.85,.036);
    }
  }

  function streets() {
    // the setts' tone drifts over the town (vertex colour: warm sandy grey-brown), dustier where the paving meets bare ground
    const tone = (x, z) => .93 + .07 * Math.sin(x * .37 + z * .21) * Math.cos(z * .29 - x * .13) + .04 * Math.sin(x * 1.9 + z * 2.7) * Math.sin(z * 1.3 - x * .7);
    const SETT = [.82, .72, .58], DUST = [.7, .6, .46];
    // market stalls with their backs to a blind wall or a garden, facing over the street, and carts drawn up along the edge
    for (const [x, z, nx, nz] of [[13.85, 24.8, 1, 0], [13.85, 43, 1, 0], [12.9, -31, 1, 0], [20.3, 74, -1, 0], [-27, -47.3, 0, -1], [-34.6, -55.6, 0, 1]]) stall(x, z, Math.atan2(nx, nz), pick(CLOTH));
    for (const [x, z, ry] of [[12.9, -40.5, .05], [12.9, -26.8, -.06], [20.6, 59, .04], [13.4, 64.8, 3.1], [-54.6, -37, .04], [54.6, -35, 3.18]]) cart(x, z, ry);
    // is a spot clear, r metres round, of the doors and galleries and of what already stands there?
    const clear = (x, z, r) => !fronts.some(([X, Z, nx, nz, w, d]) => { const o = (x - X) * nx + (z - Z) * nz, a = Math.abs((x - X) * nz - (z - Z) * nx); return o > -.5 && o < d + r && a < w / 2 + r; })
      && !solids.some(s => { const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z; return Math.abs(dx * c - dz * n) < s.w / 2 + r && Math.abs(dx * n + dz * c) < s.d / 2 + r; });
    // forecourts: paving from the street up to the doors that stand back from it (the tavern, the cabildo's and
    // the governor's arcades, the two warehouses)
    const COURTS = [[-6.2, 21.5, 6.2, 25.1], [-24.3, -7.6, -21.4, 7.6], [21.9, -12.5, 27.5, 12.5], [-70.8, -30.6, -65.2, -21.5], [65.2, -30.6, 70.8, -21.5]];
    // (the customs house's arcade is flagged behind the street's kerb)
    for (const [x0, z0, x1, z1] of [...COURTS, [-46, -46.9, -32, -42.4]]) { const nx = Math.ceil((x1 - x0) / 2), nz = Math.ceil((z1 - z0) / 2), base = CB.p.length / 3;
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, t = tone(x, z);
        CB.p.push(x, hAt(x, z) + .035, z); CB.n.push(0, 1, 0); CB.c.push(SETT[0] * t, SETT[1] * t, SETT[2] * t, 1); CB.u.push(x, z); }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; CB.i.push(a, b, a + 1, a + 1, b, b + 1); } }
    const onCourt = (x, z) => Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 3.75 || COURTS.some(([x0, z0, x1, z1]) => x > x0 - .6 && x < x1 + .6 && z > z0 - .8 && z < z1 + .8);
    STREETS.forEach(S => { if (S.dirt) return;   // (the lanes at the town's edge are trodden earth: kit/ground.ts)
      const A = S.pts[0], Bq = S.pts[1], L = Math.hypot(Bq.x - A.x, Bq.z - A.z), ux = (Bq.x - A.x) / L, uz = (Bq.z - A.z) / L, nx = -uz, nz = ux;
      const W = S.w + 2.4, n = Math.ceil(L / 2), m = 4, base = CB.p.length / 3, lift = Math.abs(ux) > .5 ? .085 : .065;   // cross streets ride a little higher: no fighting where they meet
      const paved = (x, z) => STREETS.some(T => T !== S && !T.dirt && onStreet(T, x, z, 0));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const s = i / n * L, edge = Math.abs(j / m - .5) * 2, side = j === 0 || j === m;
        let o = (j / m - .5) * W, x = A.x + ux * s + nx * o, z = A.z + uz * s + nz * o; const open = side && !inB(x, z, .2) && !onCourt(x, z) && !paved(x, z);
        if (open) { o -= Math.sign(o) * r() * .45; x = A.x + ux * s + nx * o; z = A.z + uz * s + nz * o; }            // a ragged edge on open ground
        while (coastD(x, z) < 1.2 && Math.abs(o) > 1) { o -= Math.sign(o) * .25; x = A.x + ux * s + nx * o; z = A.z + uz * s + nz * o; }   // never out past the quay wall
        const end = (i === 0 || i === n) && !paved(x, z); if (end) { const cut = (i ? -1 : 1) * hash2(x, z) * 1.1; x += ux * cut; z += uz * cut; }   // and a ragged end where it runs out into a lane
        const y = hAt(x, z) + lift - edge * .012, t = tone(x, z) * (.94 + r() * .1), k = open || end ? .75 : edge > .7 ? .25 : 0;
        CB.p.push(x, Math.max(y, .2), z); CB.n.push(0, 1, 0); CB.c.push((SETT[0] + (DUST[0] - SETT[0]) * k) * t, (SETT[1] + (DUST[1] - SETT[1]) * k) * t, (SETT[2] + (DUST[2] - SETT[2]) * k) * t, 1); CB.u.push(x, z); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; CB.i.push(a, b, a + 1, a + 1, b, b + 1); }
      // kerb stones where the paving gives onto open ground
      for (let i = 0; i < n; i++) { const s0 = i / n * L, s1 = (i + 1) / n * L;
        for (const e of [-1, 1]) { const sm = (s0 + s1) / 2, x = A.x + ux * sm + nx * e * (W / 2 - .15), z = A.z + uz * sm + nz * e * (W / 2 - .15); if (inB(x, z, .3) || coastD(x, z) < 3) continue;
          if (onCourt(x, z) || STREETS.some(T => T !== S && onStreet(T, x, z, .3))) continue;   // no kerb across another street, a forecourt or the square
          { const y = hAt(x, z) + lift + .05, kc = tint(STONE2, .9, .15), P3 = (s, o, yy) => [A.x + ux * s + nx * (e * (W / 2 - .15) + o), yy, A.z + uz * s + nz * (e * (W / 2 - .15) + o)];   // a kerb: its top and its outer face
            if (z < -53.5 && x > -28) continue;   // (the front street runs straight on into the quay's setts)
            if (!FAR) qn(ST, P3(s0 + .03, -.15, y), P3(s1 - .03, -.15, y), P3(s1 - .03, .15, y), P3(s0 + .03, .15, y), kc, up3, 3); if (!FAR) qn(ST, P3(s0 + .03, e * .15, y), P3(s1 - .03, e * .15, y), P3(s1 - .03, e * .15, y - .25), P3(s0 + .03, e * .15, y - .25), kc.map(v => v * .85), [nx * e, 0, nz * e], 3); } } }
      // lanterns where the paving is open: moved along to the next clear place off a door, a stall or another street's mouth
      if (S.main) for (let s = 6; s < L; s += 14) for (const e of [-1, 1]) for (const ds of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6]) { const x = A.x + ux * (s + ds) + nx * e * (S.w / 2 + .6), z = A.z + uz * (s + ds) + nz * e * (S.w / 2 + .6);
        if (Math.abs(x - PLAZA.x) < 13 && Math.abs(z - PLAZA.z) < 13) break;   // (the square has its own)
        if (inB(x, z, .8) || coastD(x, z) <= 3 || !clear(x, z, .5) || STREETS.some(T => T !== S && !T.dirt && onStreet(T, x, z, -.1))) continue;
        lampPost(x, z); break; } });
    // the plaza: setts in rings, bands of cut stone (a ring round the fountain, eight spokes, a border), stalls, benches
    { const y = hAt(PLAZA.x, PLAZA.z), R = PLAZA.r + 3, Ro = R + .75, n = 32, rings = 8, base = CB.p.length / 3;
      for (let j = 0; j <= rings; j++) for (let i = 0; i <= n; i++) { const rr = Ro * j / rings, a = i / n * Math.PI * 2, x = PLAZA.x + Math.cos(a) * rr, z = PLAZA.z + Math.sin(a) * rr, t = tone(x, z) * (.95 + r() * .08);
        CB.p.push(x, hAt(x, z) + .1, z); CB.n.push(0, 1, 0); CB.c.push(.84 * t, .75 * t, .62 * t, 1); CB.u.push(x, z); }
      for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + n + 1; CB.i.push(a, a + 1, b, a + 1, b + 1, b); }
      // the inlays are pebbles too, in the paving's own mesh: that is drawn a hair nearer than it lies, and hid stone ones from 70 m on
      const PALE = [1.22, 1.12, .86], DUN = [.5, .42, .3];
      const band = (r0, r1, a0, a1, k) => { for (let i = 0; i < k; i++) { const p = t => [PLAZA.x + Math.cos(t), 0, PLAZA.z + Math.sin(t)], b0 = a0 + (a1 - a0) * i / k, b1 = a0 + (a1 - a0) * (i + 1) / k;
        const Q = [[r0, b0], [r1, b0], [r1, b1], [r0, b1]].map(([rr, t]) => { const x = PLAZA.x + Math.cos(t) * rr, z = PLAZA.z + Math.sin(t) * rr; return [x, hAt(x, z) + .145, z]; }); qn(CB, Q[0], Q[1], Q[2], Q[3], i % 2 ? PALE : DUN, up3); } };
      band(3.45, 4.1, 0, Math.PI * 2, 32); band(R - 1.6, R - 1, 0, Math.PI * 2, 48);
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + Math.PI / 8; { const P2 = (rr, da) => { const x = PLAZA.x + Math.cos(a + da / rr) * rr, z = PLAZA.z + Math.sin(a + da / rr) * rr; return [x, hAt(x, z) + .145, z]; };
        // Inlaid points of a compass rose, one light and one dark half.
        const tip = P2(k % 2 ? 7.15 : 9.6, 0), root = P2(4.12, 0);
        for (const [q, col] of [[P2(4.12,-.75), PALE], [P2(4.12,.75), DUN]]) tx3(CB, q, tip, root, [q, tip, root].map(v => [v[0], v[2]]), col, up3); } }
      fountain(PLAZA.x,y,PLAZA.z); solid(PLAZA.x, PLAZA.z, 4.2); solid(PLAZA.x, PLAZA.z, 4.2, 4.2, Math.PI / 4);
      // The square is open ground, no trees: stalls down its two sides and at the foot, benches and lanterns before the church,
      // all facing the fountain, with the church's axis, the governor's and the four corners left clear to walk through.
      for (const [x, z, nx, nz] of [[11.7, -6.2, -1, 0], [11.7, 6.2, -1, 0], [-11.7, -6.2, 1, 0], [-11.7, 6.2, 1, 0], [-6.2, 11.8, 0, -1], [6.2, 11.8, 0, -1]]) stall(PLAZA.x + x, PLAZA.z + z, Math.atan2(nx, nz), pick(CLOTH));
      for (const bx of [-8.6, -5.4, 5.4, 8.6]) { const x = PLAZA.x + bx, z = PLAZA.z - 12, g = hAt(x, z) + .1; solid(x, z, 2, .5); if (FAR) continue;
        box(WD, x, g + .45, z, 2, .1, .5, WOOD, 0, 2, ''); for (const e of [-.8, .8]) box(WD, x + e, g + .2, z, .12, .44, .4, WOODD); }
      for (const e of [-1, 1]) for (const f of [-1, 1]) lampPost(PLAZA.x + e * 3.4, PLAZA.z + f * 12.2);
    }
    // the courtyards behind the rows: a palm or a shade tree, now and then a well (their places are returned as `patios`)
    for (let bj = -1; bj <= 1; bj++) for (let bi = -2; bi <= 2; bi++) { if (!bi && !bj) continue; const cx = bi * 34, cz = bj * 34;
      for (const [ox, oz] of [[0, 0], [3.5, -3], [-3.5, 3.2]]) { const x = cx + ox + (r() - .5) * 2, z = cz + oz + (r() - .5) * 2; if (inB(x, z, 2) || (ox && r() < .45)) continue;
        patios.push({ x, z }); if (r() < .6) palm(x, z, .8 + r() * .25); else patioTree(x, z, .9 + r() * .3);
        if (!ox && r() < .5 && !inB(x + 2.6, z, 1.2)) { const y = hAt(x + 2.6, z); cyl(ST, x + 2.6, y - .1, z, .75, .75, .9, 10, STONE2); solid(x + 2.6, z, 1.5); disc(DK, x + 2.6, y + .815, z, .55, 10, [.1, .12, .12]); for (const e of [-1, 1]) rod(WD, [x + 2.6 + e * .7, y + .8, z], [x + 2.6 + e * .7, y + 2.1, z], .06, 4, WOODD); rod(WD, [x + 1.85, y + 2.05, z], [x + 3.35, y + 2.05, z], .06, 4, WOODD); } } }
  }

  /* ---------- bridges ---------- */
  function bridge(bd) { const ux = Math.sin(bd.ang), uz = Math.cos(bd.ang), nx = uz, nz = -ux, e = bd.len / 2;
    const deck = k => M.bridgeDeck(bd.x + ux * (k - .5) * bd.len * .999, bd.z + uz * (k - .5) * bd.len * .999) ?? hAt(bd.x, bd.z);
    const river = riverAt(bd.x, bd.z);
    for (const sd of [-1, 1]) solid(bd.x + nx * sd * (bd.w / 2 - .22), bd.z + nz * sd * (bd.w / 2 - .22), .45, bd.len, bd.ang);   // the parapets (and nobody wades through under the deck)
    if (bd.kind === 'stone') { const N = 24, span = river.hw * 2 + 3, rise = Math.max(1.6, deck(.5) - river.surf - .9);
      const bot = s => { const al = s - e; if (Math.abs(al) < span / 2) return river.surf - .3 + rise * Math.sqrt(1 - (al / (span / 2)) ** 2); return Math.min(hAt(bd.x + ux * al, bd.z + uz * al) - .6, deck(s / bd.len) - .5); };
      for (let i = 0; i < N; i++) { const s0 = i / N * bd.len, s1 = (i + 1) / N * bd.len, d0 = deck(i / N), d1 = deck((i + 1) / N), b0 = bot(s0), b1 = bot(s1), P = (s, o, y) => [bd.x + ux * (s - e) + nx * o, y, bd.z + uz * (s - e) + nz * o];
        for (const sd of [-1, 1]) { const o = sd * bd.w / 2; sd > 0 ? quad(ST, P(s0, o, b0), P(s1, o, b1), P(s1, o, d1 + .95), P(s0, o, d0 + .95), [.74, .69, .6], 3) : quad(ST, P(s1, o, b1), P(s0, o, b0), P(s0, o, d0 + .95), P(s1, o, d1 + .95), [.74, .69, .6], 3);
          const oi = sd * (bd.w / 2 - .45); quad(ST, P(s0, oi, d0 + .95), P(s1, oi, d1 + .95), P(s1, o, d1 + .95), P(s0, o, d0 + .95), STONE, 3);
          sd > 0 ? quad(ST, P(s1, oi, d1), P(s0, oi, d0), P(s0, oi, d0 + .95), P(s1, oi, d1 + .95), STONE2, 3) : quad(ST, P(s0, oi, d0), P(s1, oi, d1), P(s1, oi, d1 + .95), P(s0, oi, d0 + .95), STONE2, 3); }
        quad(CB, P(s0, -bd.w / 2 + .45, d0 - .02), P(s1, -bd.w / 2 + .45, d1 - .02), P(s1, bd.w / 2 - .45, d1 - .02), P(s0, bd.w / 2 - .45, d0 - .02), [.8, .71, .58], 1);
        quad(ST, P(s0, bd.w / 2, b0), P(s1, bd.w / 2, b1), P(s1, -bd.w / 2, b1), P(s0, -bd.w / 2, b0), [.6, .56, .5], 3); }
      // the voussoirs round the arch on each face (proud of the wall, alternately shaded, a big keystone), a string course
      // at the deck, newel piers at the ends with pyramid caps, a lantern on one
      const vy = a => river.surf - .3 + Math.sin(a) * rise, P2 = (al, o, y) => [bd.x + ux * al + nx * o, y, bd.z + uz * al + nz * o], NV = 15;
      for (const sd of [-1, 1]) { const o = sd * (bd.w / 2 + .06);
        for (let k = 0; k < NV; k++) { const a0 = Math.PI * k / NV, a1 = Math.PI * (k + 1) / NV, key = k === (NV - 1) / 2, g = key ? .95 : .7, c = k & 1 ? [.66, .6, .5] : [.58, .53, .45];
          const I = a => P2(-Math.cos(a) * span / 2, o, vy(a)), O = a => P2(-Math.cos(a) * (span / 2 + g), o, river.surf - .3 + Math.sin(a) * (rise + g) + (key ? .15 : 0));
          sd > 0 ? quad(ST, I(a0), I(a1), O(a1), O(a0), c, 3) : quad(ST, I(a1), I(a0), O(a0), O(a1), c, 3); }
        for (let i = 0; i < N; i++) { const k0 = i / N, k1 = (i + 1) / N, s0 = (k0 - .5) * bd.len, s1 = (k1 - .5) * bd.len, oo = sd * (bd.w / 2 + .1);
          rod(ST, P2(s0, oo, deck(k0) - .2), P2(s1, oo, deck(k1) - .2), .14, 4, STONE); } }
      for (const se of [-e - .2, e + .2]) for (const sd of [-1, 1]) { const k = se < 0 ? 0 : 1, y = deck(k), p = P2(se, sd * (bd.w / 2 - .1), 0); solid(p[0], p[2], .9, .9, bd.ang);
        box(ST, p[0], y + .55, p[2], .9, 2.1, .9, STONE2, bd.ang, 3); box(ST, p[0], y + 1.65, p[2], 1.05, .16, 1.05, STONE, bd.ang, 3); pyramid(ST, p[0], y + 1.73, p[2], .85, .6, STONE, bd.ang, 3);
        if (se > 0 && sd > 0) { cyl(IR, p[0], y + 2.3, p[2], .05, .05, .9, 5, IRON); box(IR, p[0], y + 3.25, p[2], .3, .06, .3, IRON); box(GL, p[0], y + 3.5, p[2], .22, .38, .22, [1, .85, .55]); pyramid(IR, p[0], y + 3.69, p[2], .36, .25, IRON); } }
    } else { const N = Math.round(bd.len / .32), hw = bd.w / 2, at = (s, o, y) => [bd.x + ux * s + nx * o, y, bd.z + uz * s + nz * o];
      // timber trestle: bents of posts with a cap, cross braces and a sill on the bed; three stringers; plank decking; posts and rails
      for (let i = 0; i < N; i++) { const k = (i + .5) / N, s = (k - .5) * bd.len, x = bd.x + ux * s, z = bd.z + uz * s; box(WD, x, deck(k) - .06, z, .29, .09, bd.w + (r() - .5) * .15, tint(WOOD, .82, .22), bd.ang + Math.PI / 2, 6, ''); }
      const SEG = 8; for (let i = 0; i < SEG; i++) { const k0 = i / SEG, k1 = (i + 1) / SEG, s0 = (k0 - .5) * bd.len, s1 = (k1 - .5) * bd.len;
        for (const o of [-hw + .25, 0, hw - .25]) rod(WD, at(s0, o, deck(k0) - .25), at(s1, o, deck(k1) - .25), .13, 4, WOODD); }
      for (let s = -e + 2; s <= e - 2; s += 3.6) { const k = (s + e) / bd.len, y = deck(k);
        const foot = o => { const p = at(s, o, 0); return Math.min(hAt(p[0], p[2]), river.bed) - .4; };
        for (const o of [-hw + .15, hw - .15]) { const f = foot(o); rod(WD, at(s, o, f), at(s, o, y - .3), .15, 6, tint(WOODD, .9, .2)); }
        box(WD, ...at(s, 0, y - .42), .26, .24, bd.w + .6, WOODD, bd.ang + Math.PI / 2, 1, '');                                     // the cap
        const fl = Math.max(foot(-hw + .15), foot(hw - .15)), lo = Math.max(fl + .3, river.surf - .1);
        if (y - .6 - lo > .8) { rod(WD, at(s, -hw + .15, y - .55), at(s, hw - .15, lo), .07, 4, WOODD); rod(WD, at(s, hw - .15, y - .55), at(s, -hw + .15, lo), .07, 4, WOODD); }
        rod(WD, at(s, -hw - .1, lo - .2), at(s, hw + .1, lo - .2), .1, 4, WOODD); }
      for (const sd of [-1, 1]) { const o = sd * (hw - .08); let prev = null;
        for (let s = -e + .4; s <= e - .39; s += (bd.len - .8) / 7) { const k = (s + e) / bd.len, y = deck(k), p = at(s, o, y);
          rod(WD, [p[0], y - .3, p[2]], [p[0], y + 1.1, p[2]], .075, 5, WOODD); box(WD, p[0], y + 1.12, p[2], .18, .06, .18, WOODD, bd.ang, 1, '');
          if (prev) { rod(WD, [prev[0], prev[1] + 1.05, prev[2]], [p[0], y + 1.05, p[2]], .055, 4, WOOD); rod(WD, [prev[0], prev[1] + .55, prev[2]], [p[0], y + .55, p[2]], .04, 4, WOOD);
            rod(WD, [prev[0], prev[1] + .1, prev[2]], [p[0], y + 1, p[2]], .03, 4, WOODD); }
          prev = [p[0], y, p[2]]; } }
      // log cribs at the banks, the deck's ends on them
      for (const s2 of [-e + .3, e - .3]) { const yy = deck(s2 < 0 ? 0 : 1); for (let k = 0; k < 3; k++) rod(WD, at(s2, -hw - .5, yy - .35 - k * .34), at(s2, hw + .5, yy - .35 - k * .34), .17, 6, WOODD.map(v => v * (.9 + k * .08)));
        for (const o of [-hw - .2, hw + .2]) rod(WD, at(s2 - .6, o, yy - 1.2), at(s2 + .6, o, yy - 1.2), .16, 6, WOODD); } } }

  if (FAR) { barrel = mute(barrel); crate = mute(crate); sacks = mute(sacks); cart = mute(cart); stall = mute(stall); sign = mute(sign); awning = mute(awning); shotPile = mute(shotPile); plank = mute(plank); }
  // ranges: which corners and triangles of each batch are each building's ([corner from, to, index from, to]), so that it can be broken (kit/ruin.ts)
  const ranges = {}, all = () => ({ PL, TL, WD, ST, RB, TH, IR, DK, GL, CL, GW, GI }), ends = () => Object.fromEntries(Object.entries(all()).map(([k, T]) => [k, [T.p.length / 3, T.i.length]]));
  // Some buildings were moved, turned or left out by hand (terrain.ts): the random stream picks up after each of them where it
  // stood before, so every other house keeps its looks. By place, x,z.
  const KEEP = { '-8,-50': 1433863284, '-39,-39.4': 1433863284, '-68,-36': 958150605, '-95,-7': 1232916298, '-95,27': 24687594, '-95,61': 1731372474, '-95,75': 618873652,
    '-28.9,-24.9': 1801144108, '34,-24.9': 796232599, '-44.4,0': 1610901055 };
  for (const b of BUILDINGS) { seed = KEEP[+b.x.toFixed(1) + ',' + +b.z.toFixed(1)] || seed; cur = b; const e0 = FAR ? null : ends(); if (b.kind === 'fort') fort(b); else if (b.kind === 'church') church(b); else if (b.kind === 'row') rowHouses(b); else house(b);
    if (e0) { const e1 = ends(), R = ranges[b.id] = {}; for (const k in e1) if (e1[k][1] > e0[k][1]) R[k] = [e0[k][0], e1[k][0], e0[k][1], e1[k][1]]; if (belfry[b.id]) R.belfry = belfry[b.id]; } }
  seed = 902942028; waterfront(); streets(); for (const bd of BRIDGES) bridge(bd);

  // the gardens, now that the roofs stand: a 1 m grid of the roofs' heights (tiles and thatch) keeps the crowns off them
  let garden = [];
  if (!FAR) { const X0 = -160, Z0 = -70, NX = 320, NZ = 210, top = new Float32Array(NX * NZ).fill(-1e9);
    const mark = (x, y, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); if (i >= 0 && j >= 0 && i < NX && j < NZ && y > top[j * NX + i]) top[j * NX + i] = y; };
    for (const T of [TL, TH]) for (let t = 0; t < T.i.length; t += 3) { const [a, b, c] = [T.i[t] * 3, T.i[t + 1] * 3, T.i[t + 2] * 3], p = T.p, n = Math.ceil(Math.max(Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2]), Math.hypot(p[a] - p[c], p[a + 2] - p[c + 2]), Math.hypot(p[b] - p[c], p[b + 2] - p[c + 2])) / .7) || 1;
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const e = u / n, f = v / n, g = 1 - e - f; mark(p[a] * g + p[b] * e + p[c] * f, p[a + 1] * g + p[b + 1] * e + p[c + 1] * f, p[a + 2] * g + p[b + 2] * e + p[c + 2] * f); } }
    garden = planTown(M, plants, fixtures, (x, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); return i >= 0 && j >= 0 && i < NX && j < NZ ? top[j * NX + i] : -1e9; }, solid); }

  const batches: Record<string, Record<string, Float32Array | Uint32Array>> = { PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL, ...(FAR ? {} : { GW, GI }) };
  for (const batch of Object.values(batches)) {
    for (const key of ['p','n','c','u']) batch[key] = new Float32Array(batch[key]);
    batch.i = new Uint32Array(batch.i);
  }
  // The live forts carry mutable capture and gun state. Never clone those objects.
  for (const post of posts) post.fort = FORTS.indexOf(post.fort);
  for (const flag of flags) flag.f = FORTS.indexOf(flag.f);
  return FAR ? { batches, posts, flags, towers, patios, far: true } : { batches, posts, flags, towers, patios, plants: garden, fixtures, entrances, solids, ranges };
}
