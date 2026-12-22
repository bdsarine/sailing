// @ts-nocheck
// Local avoidance between men (RVO / ORCA style): each man has a preferred velocity; this adjusts it so nobody walks
// into anybody, friend or foe, and two squads meeting on a narrow quay pass or wait rather than overlap.
// ORCA (van den Berg et al., the RVO2 algorithm): each near neighbour gives a half-plane of safe velocities, shared
// between the pair by priority (the lower prio takes the larger share: it yields); walls (from nav.ts clearance) are
// hard half-planes, so in a 2-5 m wide quay or alley a man can't sidestep into the water or a wall and the pair slows,
// one waiting while the other passes. A 2D linear program picks the safe velocity nearest the preferred one.
// Cheap: a spatial hash (2.5 m cells, generation-stamped), the 8 nearest within reach, typed arrays, no allocations.
import { clearance, clearanceGrad } from './nav';

const TAU = 1.6;            // s: horizon for other men
const TAU_WALL = .5;        // s: horizon for walls
const MAXN = 8;             // neighbours considered
const CS = 2.5, HS = 4096;  // hash cell size (m), table size
const EPS = 1e-5;
let cap = 0, nxt = new Int32Array(0), seen = new Int32Array(0), qid = 0;
const head = new Int32Array(HS), headGen = new Int32Array(HS); let hgen = 0;
// lines: px, pz, dx, dz (valid side: det(d, p - v) <= 0)
const LMAX = 24, lines = new Float64Array(LMAX * 4), proj = new Float64Array(LMAX * 4);
const nbI = new Int32Array(MAXN), nbD = new Float64Array(MAXN);
let rx = 0, rz = 0;          // LP result
const g = { x: 0, z: 0 };
export const RVO_STATS = { ms: 0, agents: 0 };

const hkey = (ix, iz) => (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & (HS - 1);

/** agents: [{ x, z, vx, vz (preferred velocity in), r (radius m), vmax, prio (0..1: higher keeps its line, the
 *  other gives way), out: { vx, vz } (written) }]. Optional per agent: walls: false (skip the wall constraints, e.g.
 *  a man climbing or in a boat), cvx/cvz (current velocity; else last out is used). An agent with vmax 0 is treated as
 *  immovable (others take the whole share). Cheap: spatial hash, only near neighbours. */
export function rvoStep(agents, dt) {
  const t0 = performance.now(), n = agents.length; if (!n) return;
  if (n > cap) { cap = Math.max(n, cap * 2, 64); nxt = new Int32Array(cap); seen = new Int32Array(cap); }
  if (++hgen > 0x7ffffff0) { hgen = 1; headGen.fill(0); }
  for (let i = 0; i < n; i++) { const a = agents[i]; if (!a.out) a.out = { vx: a.vx, vz: a.vz };
    const h = hkey(Math.floor(a.x / CS), Math.floor(a.z / CS)); if (headGen[h] !== hgen) { headGen[h] = hgen; head[h] = -1; } nxt[i] = head[h]; head[h] = i; }
  const invDt = 1 / Math.max(dt, 1e-3);
  for (let i = 0; i < n; i++) {
    const a = agents[i], ax = a.x, az = a.z, ar = a.r || .38, vmax = a.vmax != null ? a.vmax : Math.hypot(a.vx, a.vz);
    const pvx = a.vx || 0, pvz = a.vz || 0;
    if (vmax <= 0) { a.out.vx = 0; a.out.vz = 0; continue; }
    const cvx = a.cvx != null ? a.cvx : a.out.vx || 0, cvz = a.cvz != null ? a.cvz : a.out.vz || 0;
    // neighbours: the MAXN nearest within reach
    const sp = Math.min(vmax, Math.max(Math.hypot(pvx, pvz), Math.hypot(cvx, cvz)));   // how fast he is or wants to be going
    const reach = Math.min(5, sp * TAU + ar * 2 + .6), r2 = reach * reach; let nn = 0; qid++;
    const ix0 = Math.floor((ax - reach) / CS), ix1 = Math.floor((ax + reach) / CS), iz0 = Math.floor((az - reach) / CS), iz1 = Math.floor((az + reach) / CS);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const h = hkey(ix, iz); if (headGen[h] !== hgen) continue;
      for (let j = head[h]; j !== -1; j = nxt[j]) { if (j === i || seen[j] === qid) continue; seen[j] = qid;
        const b = agents[j], dx = b.x - ax, dz = b.z - az, d2 = dx * dx + dz * dz; if (d2 > r2) continue;
        if (nn < MAXN) { let p = nn++; while (p > 0 && nbD[p - 1] > d2) { nbD[p] = nbD[p - 1]; nbI[p] = nbI[p - 1]; p--; } nbD[p] = d2; nbI[p] = j; }
        else if (d2 < nbD[MAXN - 1]) { let p = MAXN - 1; while (p > 0 && nbD[p - 1] > d2) { nbD[p] = nbD[p - 1]; nbI[p] = nbI[p - 1]; p--; } nbD[p] = d2; nbI[p] = j; } } }
    let nl = 0;
    // walls: hard half-planes from the clearance field
    if (a.walls !== false) { const c = clearance(ax, az);
      if (c < ar + sp * TAU_WALL + .3) { clearanceGrad(ax, az, g);
        if (g.x || g.z) { let s = -Math.max(c - ar, 0) / TAU_WALL + (c < ar ? (ar - c) * 2 : 0); // max speed toward the wall (or a push away)
          // but into a gap (a gate, a narrow alley) the way he means to go is open though it narrows: that way he may walk
          const pv = Math.hypot(pvx, pvz), w = pvx * g.x + pvz * g.z; if (w < s && pv > .3) { const k = .5 / pv; if (clearance(ax + pvx * k, az + pvz * k) > .3 && clearance(ax + pvx * k * 2, az + pvz * k * 2) > .3) s = w; }
          const o = nl * 4; lines[o] = g.x * s; lines[o + 1] = g.z * s; lines[o + 2] = g.z; lines[o + 3] = -g.x; nl++; } } }
    const nObst = nl;
    const ap = a.prio || 0;
    for (let q = 0; q < nn && nl < LMAX; q++) {
      const b = agents[nbI[q]], rpx = b.x - ax, rpz = b.z - az, bvx = b.cvx != null ? b.cvx : b.out ? b.out.vx || 0 : 0, bvz = b.cvz != null ? b.cvz : b.out ? b.out.vz || 0 : 0;
      const rvx = cvx - bvx, rvz = cvz - bvz, d2 = rpx * rpx + rpz * rpz, R = ar + (b.r || .38), R2 = R * R;
      let ux, uz, ldx, ldz;
      if (d2 > R2) {
        const inv = 1 / TAU, wx = rvx - inv * rpx, wz = rvz - inv * rpz, wl2 = wx * wx + wz * wz, dot1 = wx * rpx + wz * rpz;
        if (dot1 < 0 && dot1 * dot1 > R2 * wl2) { const wl = Math.sqrt(wl2), nx = wx / wl, nz = wz / wl; ldx = nz; ldz = -nx; ux = (R * inv - wl) * nx; uz = (R * inv - wl) * nz; }
        else { const leg = Math.sqrt(d2 - R2);
          if (rpx * wz - rpz * wx > 0) { ldx = (rpx * leg - rpz * R) / d2; ldz = (rpx * R + rpz * leg) / d2; }
          else { ldx = -(rpx * leg + rpz * R) / d2; ldz = -(-rpx * R + rpz * leg) / d2; }
          const dot2 = rvx * ldx + rvz * ldz; ux = dot2 * ldx - rvx; uz = dot2 * ldz - rvz; }
      } else { // already overlapping: get apart within this step
        const wx = rvx - invDt * rpx, wz = rvz - invDt * rpz, wl = Math.sqrt(wx * wx + wz * wz) || 1e-6, nx = wx / wl, nz = wz / wl;
        ldx = nz; ldz = -nx; ux = (R * invDt - wl) * nx; uz = (R * invDt - wl) * nz; }
      // share of the avoidance: lower prio yields; an immovable neighbour leaves it all to us
      const bp = b.prio || 0, bmax = b.vmax != null ? b.vmax : 1;
      const share = bmax <= 0 ? 1 : Math.max(.05, Math.min(.95, .5 + (bp - ap) * 1.5));
      const o = nl * 4; lines[o] = cvx + share * ux; lines[o + 1] = cvz + share * uz; lines[o + 2] = ldx; lines[o + 3] = ldz; nl++;
    }
    const fail = lp2(lines, nl, vmax, pvx, pvz, false);
    if (fail < nl) lp3(nl, nObst, fail, vmax);
    a.out.vx = rx; a.out.vz = rz;
  }
  RVO_STATS.ms = performance.now() - t0; RVO_STATS.agents = n;
}

function lp1(L, no, radius, ox, oz, dirOpt) {
  const o = no * 4, px = L[o], pz = L[o + 1], dx = L[o + 2], dz = L[o + 3];
  const dot = px * dx + pz * dz, disc = dot * dot + radius * radius - (px * px + pz * pz); if (disc < 0) return false;
  const sq = Math.sqrt(disc); let tl = -dot - sq, tr = -dot + sq;
  for (let i = 0; i < no; i++) { const q = i * 4, den = dx * L[q + 3] - dz * L[q + 2], num = L[q + 2] * (pz - L[q + 1]) - L[q + 3] * (px - L[q]);
    if (Math.abs(den) <= EPS) { if (num < 0) return false; continue; }
    const t = num / den; if (den >= 0) { if (t < tr) tr = t; } else if (t > tl) tl = t; if (tl > tr) return false; }
  if (dirOpt) { const t = ox * dx + oz * dz > 0 ? tr : tl; rx = px + t * dx; rz = pz + t * dz; }
  else { let t = dx * (ox - px) + dz * (oz - pz); if (t < tl) t = tl; else if (t > tr) t = tr; rx = px + t * dx; rz = pz + t * dz; }
  return true; }
function lp2(L, n, radius, ox, oz, dirOpt) {
  if (dirOpt) { rx = ox * radius; rz = oz * radius; }
  else { const s2 = ox * ox + oz * oz; if (s2 > radius * radius) { const s = radius / Math.sqrt(s2); rx = ox * s; rz = oz * s; } else { rx = ox; rz = oz; } }
  for (let i = 0; i < n; i++) { const o = i * 4;
    if (L[o + 2] * (L[o + 1] - rz) - L[o + 3] * (L[o] - rx) > 0) { const sx = rx, sz = rz; if (!lp1(L, i, radius, ox, oz, dirOpt)) { rx = sx; rz = sz; return i; } } }
  return n; }
function lp3(n, nObst, begin, radius) {
  let dist = 0;
  for (let i = begin; i < n; i++) { const o = i * 4, pix = lines[o], piz = lines[o + 1], dix = lines[o + 2], diz = lines[o + 3];
    if (dix * (piz - rz) - diz * (pix - rx) <= dist) continue;
    let np = 0; for (let j = 0; j < nObst * 4; j++) proj[j] = lines[j]; np = nObst;
    for (let j = nObst; j < i; j++) { const q = j * 4, pjx = lines[q], pjz = lines[q + 1], djx = lines[q + 2], djz = lines[q + 3];
      const det = dix * djz - diz * djx; let lpx, lpz;
      if (Math.abs(det) <= EPS) { if (dix * djx + diz * djz > 0) continue; lpx = .5 * (pix + pjx); lpz = .5 * (piz + pjz); }
      else { const t = (djx * (piz - pjz) - djz * (pix - pjx)) / det; lpx = pix + t * dix; lpz = piz + t * diz; }
      let ldx = djx - dix, ldz = djz - diz; const l = Math.hypot(ldx, ldz) || 1; ldx /= l; ldz /= l;
      const p = np * 4; proj[p] = lpx; proj[p + 1] = lpz; proj[p + 2] = ldx; proj[p + 3] = ldz; np++; }
    const sx = rx, sz = rz;
    if (lp2(proj, np, radius, -diz, dix, true) < np) { rx = sx; rz = sz; }
    dist = dix * (piz - rz) - diz * (pix - rx); }
}
