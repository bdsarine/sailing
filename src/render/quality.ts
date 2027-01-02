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
// A phone's Low is lighter in everything but sharpness: it is held close to the eye.
if (PHONE) LEVELS[0].scale = 1.1;
/** Sharpness gives way first, a fifth at a time: on a screen with two dots to a pixel three steps of it can hardly be seen, and
 *  each takes a quarter to a third of the dots off the graphics card. A screen with one shows it, so there it is a single step. */
const STEP = .2, most = l => l === 0 ? 3 : (globalThis.devicePixelRatio || 1) >= 1.5 ? 3 : 1;
const sharpness = (l, n) => +(LEVELS[l].scale * (1 + STEP * n)).toFixed(3);
const KEY = 'sailing.quality', SHARP = 'sailing.sharp';
const presets = new Set(), scales = new Set();
let level = PHONE && !benchmark ? 0 : 2;
try {
  const value = localStorage.getItem(KEY);
  if (!benchmark && value != null && LEVELS[+value]) level = +value;
} catch { /* storage is optional */ }
const requested = new URLSearchParams(location.search).get('quality')?.toLowerCase();
const index = LEVELS.findIndex(c => c.name.toLowerCase() === requested);
if (index >= 0) level = index;

// What a slow game gives up, in this order: sharpness a step at a time, then High for Medium, then Low.
// A preset change never brings back dots that were given up during a slowdown.
let extra = 0;
try { const [l, n] = (localStorage.getItem(SHARP) || '').split('.').map(Number); if (!locked && !benchmark && l === level && n > 0) extra = Math.min(most(level), n); } catch {}   // (what this screen was found to bear last time)
let ema = 16, warm = 0, slow = 0, fast = 0, light = 0;
/** Slower than this (ms a frame) and it gives up some sharpness; slower than the other, with none left to give, a preset. */
const FULL = 20.5, SLOW = 25;
// What the last cut was made for, and whether it helped. A phone or a laptop saving its battery shows 30 frames a second whatever it is
// given to draw, and some of what a battle costs is not drawing at all: if the frames came no faster the cut is put back, and
// nothing more is tried until they are a good deal slower still.
let trial = null, vain = 0, held = null;
// Each change of resolution remakes every picture the game draws into, a small hitch of its own. When the sharper
// picture proves too much again, wait three times as long before the next try, so it doesn't swing to and fro all battle.
const TRY_AFTER = 15; let patience = TRY_AFTER, tried = false;
export function resetWatch() {
  ema = 16; warm = slow = fast = light = 0;
}
/** Another scene is on: what a cut did for the last one says nothing of this one. */
export function newScene() { resetWatch(); trial = null; vain = 0; }
function notify(list) {
  for (const fn of list) try { fn(LEVELS[level]); } catch (e) { console.warn(e); }
}
function apply(next, steps) {
  resetWatch();
  if (next === level && steps === extra) return;
  const changed = next !== level;
  level = next; extra = steps;
  if (!locked && !benchmark && !held) try { localStorage.setItem(SHARP, level + '.' + extra); } catch {}
  notify(scales);
  if (changed) notify(presets);
}
export const Q = {
  locked,
  get level() { return level; },
  get cur() { return LEVELS[level]; },
  get name() { return LEVELS[level].name; },
  get scale() { return sharpness(level, extra); },
  set(next) {
    if (locked || !Number.isInteger(next) || !LEVELS[next]) return;
    patience = TRY_AFTER; tried = false; trial = null; vain = 0; apply(next, 0);
    if (!benchmark) try { localStorage.setItem(KEY, String(next)); } catch {}
  },
  /** For the speed test: a level at its full sharpness, not remembered and not watched. null: back to what it was. */
  test(next) { if (next == null) { if (held) { const h = held; apply(h.level, h.extra); held = null; } return; }
    held ??= { level, extra }; apply(next, 0); },
  onChange(fn) { presets.add(fn); return () => presets.delete(fn); },
  onScale(fn) { scales.add(fn); return () => scales.delete(fn); },
};

// Wait for sustained pressure, with a settling period after any change. Only
// recover the extra resolution steps automatically. The player chooses upgrades.
export function watchFrame(ms) {
  if (locked || held) return;
  if (document.hidden || !Number.isFinite(ms) || ms <= 0 || ms > 2000) { resetWatch(); return; }
  const dt = ms / 1000;
  ema += (Math.min(ms, ema * 2) - ema) * (1 - Math.exp(-dt / .5));   // (a hitch says little of what an ordinary frame costs)
  warm += dt;
  if (warm < 3) return;
  if (trial) { const t = trial; trial = null; if (ema > t.ema * .94 && ema > FULL) { vain = ema; apply(t.level, t.extra); return; } }
  if (vain) { light = ema < vain * .75 ? light + dt : 0; if (light > 3) vain = 0; }   // (it was something else that held it up, and that is over)
  const bar = Math.max(vain * (tried ? 1.08 : 1.3), extra < most(level) ? FULL : SLOW);
  slow = ema > bar ? slow + dt : 0;
  fast = ema < 17.6 || vain && ema < vain * 1.03 ? fast + dt : 0;   // (as fast as they come here, whatever is drawn: then it may as well be sharp)
  if (slow >= (extra < most(level) ? 2 : 4)) {
    if (tried) { patience = Math.min(1200, patience * 3); tried = false; }
    const was = { ema, level, extra };
    if (extra < most(level)) apply(level, extra + 1);
    else if (level > 0) { let n = 0; while (n < most(level - 1) && sharpness(level - 1, n) < Q.scale - .05) n++;
      apply(level - 1, n);
      toast('Running slowly: graphics set to ' + Q.name + ' (settings menu to change)');
    } else return;
    trial = was;
  } else if (fast >= patience && extra > 0) { apply(level, extra - 1); tried = true; }
}

/** Let go of the pictures these scenes are drawn into on their way to the screen (each makes its own again as it is next drawn). Babylon keeps
 *  those of a size no longer drawn for a hundred frames, and those of a scene that isn't drawn at all for good: 60 MB a set on a phone. */
export function letGoPictures(scenes) { for (const s of scenes) for (const p of new Set((s.cameras || []).flatMap(c => c._postProcesses || []))) p?._disposeTextures?.(); }

/** Both scenes share this engine. Apply the scale only when it actually changes. */
export function bindResolution(engine) {
  const update = () => {
    const ratio = locked ? 1 : Math.min(devicePixelRatio || 1, 2);
    const scale = Q.scale / ratio;
    if (engine.getHardwareScalingLevel() === scale) return false;
    engine.setHardwareScalingLevel(scale); // Babylon also resizes the canvas
    letGoPictures(engine.scenes || []);
    return true;
  };
  // A canvas is wiped as it changes size: done once a frame is drawn, that is what the screen shows until the next (a black flash). So
  // it waits for the end of a frame, and asks there for the browser's next turn: before the engine does, so it comes just ahead of its drawing.
  let asked = false;
  Q.onScale(() => { if (!engine.onEndFrameObservable || typeof requestAnimationFrame === 'undefined') { update(); return; } if (asked) return; asked = true;
    engine.onEndFrameObservable.addOnce(() => requestAnimationFrame(() => { asked = false; update(); })); });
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
