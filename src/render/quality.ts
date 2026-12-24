// @ts-nocheck
// Graphics quality: Low, Medium or High, shared by the battle and the raid.
// A preset change updates both cached scenes. Ground topology and tree meshes
// stay at the detail used to build the raid until the page is reloaded.
import { locked, benchmark } from './benchmark';
import { PHONE } from './device';
// seaShadow: the battle's shadow map, larger than the raid's: one of its pictures holds every ship in the fight.
export const LEVELS = [
  { name: 'Low', scale: 1.5, ssao: false, shadow: 512, seaShadow: 1024, cascades: 2, ground: 320, lod: 2, cull: .6, spray: .45 },
  { name: 'Medium', scale: 1.2, ssao: false, shadow: 1024, seaShadow: 2048, cascades: 2, ground: 520, lod: 1.4, cull: .8, spray: .75 },
  { name: 'High', scale: 1, ssao: true, shadow: 1024, seaShadow: 2048, cascades: 3, ground: 520, lod: 1, cull: 1, spray: 1 },
];
const KEY = 'sailing.quality';
const presets = new Set(), scales = new Set();
let level = PHONE && !benchmark ? 0 : 2;
try {
  const value = localStorage.getItem(KEY);
  if (!benchmark && value != null && LEVELS[+value]) level = +value;
} catch { /* storage is optional */ }
const requested = new URLSearchParams(location.search).get('quality')?.toLowerCase();
const index = LEVELS.findIndex(c => c.name.toLowerCase() === requested);
if (index >= 0) level = index;

// One ordered sequence: High, Medium, Low, then up to three extra reductions.
// Preset changes never cancel an earlier resolution reduction during a slowdown.
let extra = 0;
let ema = 16, warm = 0, slow = 0, fast = 0;
// Each change of resolution remakes every picture the game draws into, a small hitch of its own. When the sharper
// picture proves too much again, wait twice as long before the next try, so it doesn't swing to and fro all battle.
const TRY_AFTER = 12; let patience = TRY_AFTER, tried = false;
export function resetWatch() {
  ema = 16; warm = slow = fast = 0;
}
function notify(list) {
  for (const fn of list) try { fn(LEVELS[level]); } catch (e) { console.warn(e); }
}
function apply(next, steps) {
  resetWatch();
  if (next === level && steps === extra) return;
  const changed = next !== level;
  level = next; extra = steps;
  notify(scales);
  if (changed) notify(presets);
}
export const Q = {
  locked,
  get level() { return level; },
  get cur() { return LEVELS[level]; },
  get name() { return LEVELS[level].name; },
  get scale() { return LEVELS[level].scale + extra * .25; },
  set(next) {
    if (locked || !Number.isInteger(next) || !LEVELS[next]) return;
    patience = TRY_AFTER; tried = false; apply(next, 0);
    if (!benchmark) try { localStorage.setItem(KEY, String(next)); } catch {}
  },
  onChange(fn) { presets.add(fn); return () => presets.delete(fn); },
  onScale(fn) { scales.add(fn); return () => scales.delete(fn); },
};

// Wait for sustained pressure, with a settling period after any change. Only
// recover the extra resolution steps automatically. The player chooses upgrades.
export function watchFrame(ms) {
  if (locked) return;
  if (document.hidden || !Number.isFinite(ms) || ms <= 0 || ms > 250) { resetWatch(); return; }
  const dt = ms / 1000;
  ema += (ms - ema) * (1 - Math.exp(-dt / .5));
  warm += dt;
  if (warm < 6) return;
  slow = ema > 33 ? slow + dt : 0;
  fast = ema < 18 ? fast + dt : 0;
  if (slow >= 5) {
    if (tried) { patience = Math.min(120, patience * 2); tried = false; }
    if (level > 0) {
      apply(level - 1, 0);
      toast('Running slowly: graphics set to ' + Q.name + ' (settings menu to change)');
    } else if (extra < 3) apply(0, extra + 1);
  } else if (fast >= patience && extra > 0) { apply(0, extra - 1); tried = true; }
}

/** Both scenes share this engine. Apply the scale only when it actually changes. */
export function bindResolution(engine) {
  const update = () => {
    const ratio = locked ? 1 : Math.min(devicePixelRatio || 1, 2);
    const scale = Q.scale / ratio;
    if (engine.getHardwareScalingLevel() === scale) return false;
    engine.setHardwareScalingLevel(scale); // Babylon also resizes the canvas
    return true;
  };
  Q.onScale(update);
  return update;
}

/** Babylon preserves the shadow caster list when recreating the map.
 *  o.cascades false: change only the map's size while the scene lives. A new cascade count changes every shadowed
 *  material's shader, and the raid's alpha-cut foliage takes long to rebuild: it would hitch the very frame the game
 *  dropped quality to stop hitching. The raid takes the new count when it is next built. */
export function bindShadows(scene, generator, o: any = {}) {
  const live = o.cascades !== false, size = o.size ?? 'shadow';   // (o.size: which of the level's map sizes)
  const off = Q.onChange(c => {
    if (generator.mapSize !== c[size]) generator.mapSize = c[size];
    if (live && generator.numCascades !== c.cascades) generator.numCascades = c.cascades;
  });
  scene.onDisposeObservable.add(off);
}

function toast(t) { const d = document.createElement('div'); d.textContent = t;
  d.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);background:rgba(8,18,28,.82);color:#f3ead6;padding:8px 14px;border-radius:8px;font:13px/1.3 system-ui,sans-serif;z-index:99;pointer-events:none;transition:opacity .6s';
  document.body.appendChild(d); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 4500); }
