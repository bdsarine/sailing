// @ts-nocheck
// Commanding your allied ships: click an ally's name to select her (shift-click to add more), then right-click the sea
// to send her there (she sails to the spot and lies there, firing at any enemy that comes under her guns), or click
// (or right-click) an enemy to set her on that ship. Backspace releases them to fight as they see fit; Esc clears the
// selection. The captains' side of it is in ai.ts (S.cmd: { kind: 'move', x, z } or { kind: 'attack', ship }).
import { B, V3, C3, scene, engine, canvas } from './core';
import { P, P2, SHIPS, fighting } from './ship';
import { ASHORE } from './ashore';
import { say } from './hud';
import { waveHeight } from '../sim/waves';
import { t } from './world';

export const selected = new Set();
const live = s => s && !s.gone && !s.sinking && !s.struck && !s.benched;
export const allies = () => SHIPS.filter(s => s !== P && s.team === P.team && live(s));
const name = s => (s.Name || 'she').replace(/^The /, 'the ');
const names = list => { const n = list.map(s => (s.Name || '').replace(/^The /, '')); return n.length < 2 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
function refresh() { for (const s of SHIPS) s.tag?.classList.toggle('sel', selected.has(s));
  const h = document.getElementById('cmdhint'); if (!h) return;
  const n = [...selected].filter(live); h.hidden = !n.length;
  if (n.length) h.innerHTML = `<b>${names(n)}</b> · right-click the sea: sail there · click an enemy: attack · <kbd>⌫</kbd> fight freely · <kbd>Esc</kbd> done`; }
/** Click on an ally's name: select her (shift: add her to the selection, or take her out of it). */
export function clickAlly(s, add) { if (!live(s)) return;
  if (add) { selected.has(s) ? selected.delete(s) : selected.add(s); } else if (selected.size === 1 && selected.has(s)) selected.clear(); else { selected.clear(); selected.add(s); }
  refresh(); }
export const hasSelection = () => [...selected].some(live);
export function clearSelection() { selected.clear(); refresh(); }
/** Send the selected ships to attack this enemy. */
export function orderAttack(F) { const n = [...selected].filter(live); if (!n.length || !live(F) || F.team === P.team) return false;
  for (const s of n) { s.cmd = { kind: 'attack', ship: F }; s.think = 0; if (s === P2) P2.order = 'free'; }
  say(`${names(n)} ${n.length > 1 ? 'bear' : 'bears'} away to engage ${name(F)}.`); flashTag(F); return true; }
/** Send the selected ships to a point on the sea; spread a little so they do not all make for one spot. */
export function orderMove(x, z) { const n = [...selected].filter(live); if (!n.length) return false;
  n.forEach((s, i) => { const k = i - (n.length - 1) / 2; s.cmd = { kind: 'move', x: x + k * 70, z: z + k * 25 }; s.think = 0; if (s === P2) P2.order = 'free'; });
  say(`${names(n)} ${n.length > 1 ? 'make' : 'makes'} sail for the spot.`); mark(x, z); return true; }
/** Let the selected ships fight as they see fit again. */
export function orderFree() { const n = [...selected].filter(live); if (!n.length) return;
  for (const s of n) { s.cmd = null; s.think = 0; } say(`${names(n)} ${n.length > 1 ? 'are' : 'is'} free to engage.`); }
/** What she is doing, for her name tag. */
export const cmdText = s => !s.cmd ? '' : s.cmd.kind === 'attack' ? (live(s.cmd.ship) ? '⚔ ' + (s.cmd.ship.Name || '').replace(/^The /, '') : '')
  : Math.hypot(s.cmd.x - s.x, s.cmd.z - s.z) < 70 ? 'holding' : 'under way';
function flashTag(F) { const el = F.tag; if (!el) return; el.classList.remove('ordered'); void el.offsetWidth; el.classList.add('ordered'); }

// a ring on the water where they were sent, fading over two seconds
const ringTex = new B.DynamicTexture('cmdRingT', 256, scene, true); ringTex.hasAlpha = true;
{ const g = ringTex.getContext(), c = 128; g.clearRect(0, 0, 256, 256); g.strokeStyle = '#fff'; g.lineWidth = 9;
  g.beginPath(); g.arc(c, c, 100, 0, 7); g.stroke(); g.lineWidth = 6; g.beginPath(); g.arc(c, c, 52, 0, 7); g.stroke(); ringTex.update(); }
const ringMat = new B.StandardMaterial('cmdRingM', scene); ringMat.disableLighting = true; ringMat.opacityTexture = ringTex; ringMat.diffuseColor = new C3(0, 0, 0);
ringMat.emissiveColor = new C3(.9, 1.1, 1.25); ringMat.backFaceCulling = false; ringMat.fogEnabled = false; ringMat.alphaMode = B.Engine.ALPHA_COMBINE;
const ring = B.MeshBuilder.CreateGround('cmdRing', { width: 2, height: 2 }, scene); ring.material = ringMat; ring.isPickable = false; ring.setEnabled(false);
let ringT = 0;
function mark(x, z) { ring.position.set(x, waveHeight(x, z, t) + .3, z); ringT = 2; ring.setEnabled(true); }
scene.onBeforeRenderObservable.add(() => { if (ringT <= 0) return; ringT -= engine.getDeltaTime() / 1000;
  const k = Math.max(0, ringT / 2); ringMat.alpha = k; ring.scaling.set(22 - 8 * k, 1, 22 - 8 * k); if (ringT <= 0) ring.setEnabled(false); });

// right-click on the canvas: an enemy near the click is attacked, otherwise the sea there is the destination
// (a right-drag is left to the camera)
let down = null;
canvas.addEventListener('contextmenu', e => { if (hasSelection()) e.preventDefault(); });
canvas.addEventListener('pointerdown', e => { if (e.button === 2) down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', e => { if (e.button !== 2 || !down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
  if (moved > 6 || !hasSelection() || ASHORE.on) return;   // (in a raid: land/ui.ts)
  const cam = scene.activeCamera; if (!cam) return;
  const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  const w = engine.getRenderWidth(), h = engine.getRenderHeight(), sx = px * w / canvas.clientWidth, sy = py * h / canvas.clientHeight;
  // an enemy whose hull or masts are under the click
  const vp = cam.viewport.toGlobal(w, h), m = scene.getTransformMatrix(); let best = null, bd = 60 * w / canvas.clientWidth;
  for (const s of SHIPS) { if (s.team === P.team || !live(s)) continue;
    for (const y of [2, 10, 20]) { const p = V3.Project(new V3(s.x, y, s.z), B.Matrix.IdentityReadOnly, m, vp); if (p.z < 0 || p.z > 1) continue;
      const d = Math.hypot(p.x - sx, p.y - sy); if (d < bd) { bd = d; best = s; } } }
  if (best) { orderAttack(best); return; }
  const ray = scene.createPickingRay(sx, sy, B.Matrix.Identity(), cam); if (ray.direction.y >= -1e-3) return;
  const k = -ray.origin.y / ray.direction.y, x = ray.origin.x + ray.direction.x * k, z = ray.origin.z + ray.direction.z * k;
  orderMove(x, z); });
addEventListener('keydown', e => { if (!hasSelection()) return;
  if (e.code === 'Escape') { clearSelection(); }
  else if (e.code === 'Backspace' || e.code === 'Delete') { e.preventDefault(); orderFree(); } });
// a ship that is gone, sunk or struck drops out of the selection; an attack on a beaten ship ends
scene.onBeforeRenderObservable.add(() => { let ch = false;
  for (const s of selected) if (!live(s)) { selected.delete(s); ch = true; }
  for (const s of SHIPS) if (s.cmd?.kind === 'attack' && !fighting(s.cmd.ship)) s.cmd = null;
  if (ch) refresh(); });
/** A new battle: no orders, nothing selected. */
export function resetCommands() { for (const s of SHIPS) s.cmd = null; selected.clear(); refresh(); }
