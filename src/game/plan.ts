// @ts-nocheck
// Who fights in a quick battle: how many ships on each side, and of what kinds. Chosen on campaign/fleets.ts's screen. Ships are built
// as the page loads, so a new choice reloads it with ?ours=frigate.sloop&foes=brigantine.sloop (yours first); the last choice is
// remembered, so that the next time the page has those ships ready.
export const KINDS = ['sloop', 'schooner', 'brigantine', 'frigate', 'manofwar', 'seventyfour'];
export const MOST = 6;
/** Her people, by kind. */
export const CREW = { sloop: 80, schooner: 75, brigantine: 130, frigate: 210, manofwar: 300, seventyfour: 600 };
const KEY = 'sailing.fleets', page = typeof location !== 'undefined' ? location.search : '';
const read = v => (v || '').split('.').filter(k => KINDS.includes(k)).slice(0, MOST);
const sound = (o, f) => o.length && f.length ? { ours: o, foes: f } : null;
export const write = p => `ours=${p.ours.join('.')}&foes=${p.foes.join('.')}`;
/** The last choice made here, or null. */
export function lastPlan() { try { const q = new URLSearchParams(localStorage.getItem(KEY) || ''); return sound(read(q.get('ours')), read(q.get('foes'))); } catch (e) { return null; } }
export function keepPlan(p) { try { localStorage.setItem(KEY, write(p)); localStorage.setItem('sailing.ship', p.ours[0]); } catch (e) {} }
/** What this page's ships were built for (null: the ordinary fight, as the voyage has it). */
export const PLAN = (() => { const q = new URLSearchParams(page), p = sound(read(q.get('ours')), read(q.get('foes'))); if (p) return p;
  return /[?&](voyage|fleet|port|ship|sloop|brig|brigantine|mow|schooner|frigate|74)\b/.test(page) ? null : lastPlan(); })();
const inOrder = p => write({ ours: [p.ours[0], ...p.ours.slice(1).sort()], foes: [...p.foes].sort() });
export const samePlan = (a, b) => !!a && !!b && inOrder(a) === inOrder(b);
/** The page again, with these ships (p), or with the voyage's own (null), and straight into the fight. */
export function sailWith(p, ship) { const q = new URLSearchParams(location.search);
  for (const k of ['voyage', 'fleet', 'ship', 'ours', 'foes', 'sloop', 'brig', 'brigantine', 'mow', 'manofwar', 'schooner', 'frigate', '74', 'seventyfour']) q.delete(k);
  if (p) { q.set('ours', p.ours.join('.')); q.set('foes', p.foes.join('.')); } else { q.set('voyage', ''); q.set('ship', ship); }
  location.href = location.pathname + '?' + q.toString().replace(/=(?=&|$)/g, '') + (p ? '#battle' : '#fight'); }
const WORDS = { sloop: ['sloop', 'sloops'], schooner: ['schooner', 'schooners'], brigantine: ['brigantine', 'brigantines'], frigate: ['frigate', 'frigates'], manofwar: ['man-of-war', 'men-of-war'], seventyfour: ['seventy-four', 'seventy-fours'] };
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six'], cap = s => s[0].toUpperCase() + s.slice(1);
export const listed = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
/** 'a frigate and two sloops', the greatest first. */
export const inWords = kinds => listed([...KINDS].reverse().map(k => [k, kinds.filter(q => q === k).length]).filter(([, n]) => n).map(([k, n]) => n === 1 ? 'a ' + WORDS[k][0] : NUM[n] + ' ' + WORDS[k][1]));
export const count = n => cap(NUM[n] || String(n));
