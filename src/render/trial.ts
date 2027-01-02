// The trial of the WebGPU sea on an iPhone. A page made for it sets __FULLSEA before the script (tools/artifact/package.py --full-sea); anywhere
// else none of this does anything. It keeps a note of what the game was doing, so that if the phone stops the page the next
// start knows: stopped while loading, it comes up with the simple sea instead; stopped later, the readout says when.
import { IOS } from './device';
const KEY = 'sailing.trial', on = !!(globalThis as any).__FULLSEA && IOS;
const note = (v: string) => { if (on) try { localStorage.setItem(KEY, v); } catch { /* no storage: it only can't tell what happened last time */ } };
let last = ''; if (on) try { last = localStorage.getItem(KEY) || ''; } catch { /* the same */ }
let now: string | null = null;
/** on: this is the trial. simple: the last start with the full sea never got as far as a battle. last: what it was doing when it stopped ('' if it was closed as usual). */
export const TRIAL = { on, last, simple: on && last === 'loading',
  stage(s: string) { if (now === s) return; now = s; note(s); } };
// put away by the player: not a stop
if (on) document.addEventListener('visibilitychange', () => note(document.hidden ? '' : now || ''));
