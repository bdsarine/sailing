// @ts-nocheck
// Graphics quality: Low, Medium or High, shared by the battle and the raid.
//  - chosen in the settings drawer (remembered), or ?quality=low|medium|high in the address;
//  - if the frame rate stays low for several seconds it steps down one level by itself for this visit (shown in a toast);
//  - what each level changes is in LEVELS: render resolution, contact shadows (SSAO), shadow map size, and how far out
//    plants keep their detail or are drawn at all. Shadow size, shadow layers (cascades) and the raid's ground mesh
//    are set when a battle or raid starts, so a change to them shows from the next one.
import { locked, benchmark } from './benchmark';
export const LEVELS = [
  { name: 'Low', scale: 1.5, ssao: false, shadow: 512, cascades: 2, ground: 320, lod: 2, cull: .6 },
  { name: 'Medium', scale: 1.2, ssao: false, shadow: 1024, cascades: 2, ground: 520, lod: 1.4, cull: .8 },
  { name: 'High', scale: 1, ssao: true, shadow: 1024, cascades: 3, ground: 520, lod: 1, cull: 1 },
];
const KEY = 'sailing.quality', subs = [];
let level = 2;
try { const s = localStorage.getItem(KEY); if (!benchmark && s != null && LEVELS[+s]) level = +s; } catch (e) {}
{ const m = /[?&]quality=(low|medium|high)/i.exec(location.search); if (m) level = ['low', 'medium', 'high'].indexOf(m[1].toLowerCase()); }
export const Q = {
  locked,
  get level() { return level; }, get cur() { return LEVELS[level]; }, get name() { return LEVELS[level].name; },
  /** choose a level (by the player: remembered; by the frame-rate watch: this visit only) */
  set(l, remember = true) { if (locked) return; l = Math.max(0, Math.min(2, l)); if (l === level) return; level = l;
    if (remember) try { localStorage.setItem(KEY, String(l)); } catch (e) {}
    for (const f of subs) try { f(LEVELS[l]); } catch (e) { console.warn(e); } },
  onChange(f) { subs.push(f); return () => subs.splice(subs.indexOf(f), 1); },
};
/* the frame-rate watch: call every frame with the frame's milliseconds; after a settling time, a frame time above
   ~33 ms (under 30 fps) held for 5 s drops a level. Pauses (long frames from a hidden tab) are ignored. */
let ema = 16, warm = 0, slow = 0;
export function watchFrame(ms, dt) {
  if (locked || ms > 250) return; ema = ema * .95 + ms * .05; warm += dt; if (warm < 6) return;
  slow = ema > 33 ? slow + dt : 0;
  if (slow > 5 && level > 0) { slow = 0; warm = 0; Q.set(level - 1, false); toast('Running slowly: graphics set to ' + Q.name + ' (settings menu to change)'); } }
export function resetWatch() { warm = 0; slow = 0; ema = 16; }
function toast(t) { const d = document.createElement('div'); d.textContent = t;
  d.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);background:rgba(8,18,28,.82);color:#f3ead6;padding:8px 14px;border-radius:8px;font:13px/1.3 system-ui,sans-serif;z-index:99;pointer-events:none;transition:opacity .6s';
  document.body.appendChild(d); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 4500); }
