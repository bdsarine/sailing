// @ts-nocheck
// The captains' debug overlay (?aidebug in the address; F8 hides and shows it): what each AI captain means to do, where he
// is steering for, and the arcs your own loaded broadsides cover. Loaded only when asked for; it changes nothing in play.
import { B, C3, D2R, scene } from './core';
import { P, SHIPS } from './ship';
import { mode } from './game';

const Y = 1.6, ARC = 26 * D2R, REACH = 260;    // the arc the Spanish captains steer clear of (ai.ts THREAT_R is a little wider)
const LOADED = new C3(.35, .95, .45), EMPTY = new C3(.95, .35, .25), GOAL = new C3(1, .85, .3), CAPT = new C3(.55, .75, 1);
let on = true, panel, lines = new Map();
/** One updatable line mesh per key, redrawn in place each frame. */
function draw(key, pts, color) {
  let m = lines.get(key);
  m = B.MeshBuilder.CreateLines('aidebug-' + key, { points: pts, updatable: true, instance: m }, scene);
  if (!lines.has(key)) { m.color = color; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; lines.set(key, m); }
  m.setEnabled(on); return m;
}
const pt = (x, z) => new B.Vector3(x, Y, z);
/** A wedge on the water: from the ship out to REACH, ARC either side of her beam on one side. */
function wedge(s, side) { const c = s.hdg + side * Math.PI / 2, pts = [pt(s.x, s.z)];
  for (let a = -ARC; a <= ARC + 1e-6; a += ARC / 6) pts.push(pt(s.x + Math.sin(c + a) * REACH, s.z + Math.cos(c + a) * REACH));
  pts.push(pt(s.x, s.z)); return pts; }
function ring(x, z, r, n = 24) { const pts = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; pts.push(pt(x + Math.sin(a) * r, z + Math.cos(a) * r)); } return pts; }
function frame() {
  if (mode !== 'battle') { for (const m of lines.values()) m.setEnabled(false); panel.hidden = true; return; }
  panel.hidden = !on;
  // your broadsides: green while loaded (the Spaniards keep out of them), red while reloading
  for (const [i, side] of [[0, -1], [1, 1]]) draw('arc' + i, wedge(P, side), LOADED).color = P.load[i] >= 1 ? LOADED : EMPTY;
  const rows = [];
  for (const s of SHIPS) { const key = s.o.id;
    const show = s !== P && !s.gone && !s.struck && !s.sinking && s.goal;
    if (show) { const g = s.goal; draw('to' + key, [pt(s.x, s.z), pt(g.x, g.z)], GOAL).setEnabled(on);
      draw('goal' + key, ring(g.x, g.z, Math.max(6, g.R || 0)), GOAL).setEnabled(on); }
    else for (const k of ['to', 'goal']) lines.get(k + key)?.setEnabled(false);
    if (s === P || s.gone) continue;
    const d = Math.round(Math.hypot(s.x - P.x, s.z - P.z)), gun = i => s.runAt?.[i] ? 'running out' : s.load[i] >= 1 ? 'loaded' : Math.round(s.load[i] * 100) + '%';
    rows.push(`<b style="color:${s.team ? '#ff8a70' : '#ffd77a'}">${s.Name}</b> ${s.struck ? 'struck' : s.sinking ? 'sinking' : s.intent || ''} · ${d} m · port ${gun(0)}, starboard ${gun(1)}`); }
  panel.innerHTML = rows.join('<br>') + '<br><span style="opacity:.7">green wedges: your loaded broadsides · yellow: where each captain steers for · F8 hides</span>';
}
export function start() {
  panel = document.createElement('div');
  Object.assign(panel.style, { position: 'fixed', left: '8px', top: '8px', zIndex: 50, font: '12px/1.45 system-ui, sans-serif', color: '#f4efe2',
    background: 'rgba(20,16,12,.72)', padding: '6px 9px', borderRadius: '6px', pointerEvents: 'none', maxWidth: '46vw' });
  document.body.append(panel);
  addEventListener('keydown', e => { if (e.key === 'F8') { on = !on; e.preventDefault(); } });
  scene.onBeforeRenderObservable.add(() => { try { frame(); } catch (e) { console.warn('aidebug', e); } });
}
