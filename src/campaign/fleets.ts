// @ts-nocheck
// Quick battle: choose the ship you sail, and how many ships of each kind stand with you and against you.
import { KINDS, MOST, CREW, PLAN, lastPlan, keepPlan, samePlan, sailWith } from '../game/plan';

const SHIP = { sloop: ['Bermuda sloop', 'c. 1715', 8], schooner: ['Schooner', 'c. 1760', 10], brigantine: ['Brigantine', 'c. 1715', 16], frigate: ['Frigate', 'c. 1760', 32], manofwar: ['Man-of-war', '1660', 58], seventyfour: ['Seventy-four', 'c. 1760', 74] };

/* ---------- each kind's outline, seen from her side, bow to the right ---------- */
const sq = (x, y0, y1, a, b) => `<path d="M${x - a} ${y0}Q${x + 1} ${y0 + .8} ${x + a} ${y0}Q${x + b + 1.6} ${(y0 + y1) / 2} ${x + b} ${y1}Q${x + 1} ${y1 - 1.4} ${x - b} ${y1}Q${x - a + 1.4} ${(y0 + y1) / 2} ${x - a} ${y0}Z"/>`;
const poly = p => `<path d="M${p}Z"/>`, line = p => `<path class="l" d="M${p}"/>`;
const gaff = (x, top, foot, len) => poly(`${x - 1} ${top + 4}L${x - len * .62} ${top}Q${x - len * .72} ${(top + foot) / 2} ${x - len} ${foot + 1}L${x - 1} ${foot}`);
const ART = {
  sloop: line('32 40V7M45 36L56 31') + gaff(32, 13, 33, 19) + sq(32, 8, 13, 4.5, 6) + poly('34 14Q42 24 54 31L36 33') + poly('13 34Q30 39 47 35Q46 40 43 42H17Q14 40 13 34'),
  schooner: line('26 40L24 7M38 40L36 7M49 36L61 31') + gaff(25, 12, 33, 16) + gaff(37, 12, 33, 10) + sq(37, 7, 12, 5, 6.5) + poly('39 14Q47 24 59 31L41 33') + poly('8 34Q28 39 52 35Q50 40 47 42H14Q9 40 8 34'),
  brigantine: line('26 40V6M41 40V5M52 35L62 30') + gaff(26, 12, 32, 17) + sq(41, 6, 12, 4, 5.5) + sq(41, 13, 21, 5.5, 7) + sq(41, 22, 31, 7, 8) + poly('50 21L60 30L51 32') + poly('8 33Q28 38 54 34Q52 40 49 42H13Q9 40 8 33'),
  frigate: line('17 40V8M32 40V3M47 40V6M57 35L66 29') + sq(17, 9, 14, 3, 4) + sq(17, 15, 22, 4, 5) + sq(32, 4, 10, 4, 5.4) + sq(32, 11, 19, 5.4, 6.8) + sq(32, 20, 30, 6.8, 7.4) + sq(47, 7, 12, 3.6, 5) + sq(47, 13, 20, 5, 6.3) + sq(47, 21, 30, 6.3, 7) + gaff(17, 23, 31, 10) + poly('55 19L64 29L56 31') + poly('4 31Q28 37 60 32Q58 40 54 42H10Q5 39 4 31') + '<path class="g" d="M8 36.4Q30 40 56 36.4"/>',
  manofwar: line('15 40V11M31 40V4M47 40V7M57 34L67 25') + sq(31, 5, 11, 3.6, 5) + sq(31, 12, 20, 5, 7.4) + sq(31, 21, 30, 7.4, 8) + sq(47, 8, 13, 3.2, 4.4) + sq(47, 14, 21, 4.4, 6.4) + sq(47, 22, 30, 6.4, 7) + poly('20 13L6 29L18 27') + sq(63, 28.6, 33, 3, 3.4) + poly('2 23L10 27Q30 36 60 31Q59 39 54 42H11Q4 38 2 23') + '<path class="g" d="M8 33.4Q30 38.6 56 34.6M10 37.4Q30 41.6 54 38"/>',
  seventyfour: line('15 40V6M31 40V1M47 40V4M58 33L69 26') + sq(15, 7, 12, 3.4, 4.4) + sq(15, 13, 21, 4.4, 5.6) + sq(31, 2, 8, 4.4, 5.8) + sq(31, 9, 17, 5.8, 7.4) + sq(31, 18, 28, 7.4, 8) + sq(47, 5, 10, 4, 5.4) + sq(47, 11, 18, 5.4, 6.8) + sq(47, 19, 28, 6.8, 7.6) + gaff(15, 22, 29, 11) + poly('56 16L67 26L57 29') + poly('1 28Q28 34 62 29Q61 39 56 42.5H9Q2 38 1 28') + '<path class="g" d="M6 33Q30 37.4 58 33M7 37.2Q30 41.4 57 37.2"/>',
};
const pic = k => `<svg viewBox="0 0 70 43" aria-hidden="true">${ART[k]}</svg>`;

const tally = ks => ({ n: ks.length, guns: ks.reduce((a, k) => a + SHIP[k][2], 0), men: ks.reduce((a, k) => a + CREW[k], 0) });
const some = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** The screen. here: the ships this page has. go(): fight with them. held(on): stop and start the game behind it. */
export function chooseFleets({ go, ship, held, here }) {
  if (document.getElementById('fleets')) return;
  const start = PLAN || lastPlan() || here || { ours: [ship || 'manofwar', 'sloop'], foes: ['sloop', 'sloop'] };
  let you = start.ours[0]; const n = { us: {}, them: {} }; const fill = (side, ks) => { for (const k of KINDS) n[side][k] = ks.filter(q => q === k).length; };
  fill('us', start.ours.slice(1)); fill('them', start.foes);
  const kinds = side => KINDS.slice().reverse().flatMap(k => Array(n[side][k]).fill(k)), ours = () => [you, ...kinds('us')], foes = () => kinds('them');
  const m = document.createElement('div'); m.id = 'fleets'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Quick battle');
  const step = (side, k, who) => `<div class="step ${side}"><button type="button" data-s="${side}" data-k="${k}" data-d="-1" aria-label="One ${SHIP[k][0]} fewer ${who}">−</button><output></output><button type="button" data-s="${side}" data-k="${k}" data-d="1" aria-label="One ${SHIP[k][0]} more ${who}">+</button></div>`;
  m.innerHTML = `<div class="box panel"><header><h2>Quick battle</h2><div class="pre"><button type="button" data-p="duel">Duel</button><button type="button" data-p="pair">2 v 2</button><button type="button" data-p="fleet">4 v 6</button><button type="button" data-p="any">Surprise me</button></div></header>
    <h3>The ship you sail</h3><div class="you">${KINDS.map(k => `<button type="button" data-y="${k}">${pic(k)}<b>${SHIP[k][0]}</b><i>${SHIP[k][2]} guns · ${CREW[k]} men</i></button>`).join('')}</div>
    <div class="rows"><div class="row heads"><span></span><h3>With you</h3><h3>Against you</h3></div>${KINDS.map(k => `<div class="row"><span class="who">${pic(k)}<span><b>${SHIP[k][0]}</b><i>${SHIP[k][1]}</i></span></span>${step('us', k, 'with you')}${step('them', k, 'against you')}</div>`).join('')}</div>
    <footer><p class="sum"></p><div class="acts"><button type="button" class="close">Cancel</button><button type="button" class="primary go">Set sail</button></div></footer></div>`;
  document.body.append(m); held?.(true); const $$ = q => [...m.querySelectorAll(q)];
  const draw = () => { const a = tally(ours()), b = tally(foes());
    for (const y of $$('[data-y]')) y.setAttribute('aria-pressed', y.dataset.y === you);
    for (const s of $$('.step')) { const [lo, hi] = s.querySelectorAll('button'), side = lo.dataset.s, v = n[side][lo.dataset.k], all = side === 'us' ? a.n : b.n;
      s.querySelector('output').textContent = v; s.classList.toggle('some', v > 0); lo.disabled = !v || side === 'them' && all === 1; hi.disabled = all >= MOST; }
    const great = [...ours(), ...foes()].filter(k => CREW[k] >= 200).length;
    m.querySelector('.sum').innerHTML = `<span class="us"><b>Yours</b> ${some(a.n, 'ship')} · ${a.guns} guns</span><span class="them"><b>Spanish</b> ${some(b.n, 'ship')} · ${b.guns} guns</span>${great > 5 ? '<small>That many great ships may run slowly.</small>' : ''}`; };
  // while the screen is up it takes the keyboard: Esc closes it, and no key reaches the game underneath
  const keys = e => { e.stopPropagation(); if (e.type === 'keydown' && e.key === 'Escape') { e.preventDefault(); done(); } };
  const done = () => { m.remove(); removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true); held?.(false); };
  addEventListener('keydown', keys, true); addEventListener('keyup', keys, true);
  const any = a => a[Math.floor(Math.random() * a.length)];
  const PRE = { duel: () => { fill('us', []); fill('them', [you]); }, pair: () => { fill('us', ['sloop']); fill('them', ['sloop', 'sloop']); },
    fleet: () => { fill('us', ['sloop', 'sloop', 'sloop']); fill('them', ['manofwar', 'sloop', 'sloop', 'sloop', 'sloop', 'sloop']); },
    any: () => { you = any(KINDS); const us = Array.from({ length: Math.floor(Math.random() * 4) }, () => any(KINDS)), want = tally([you, ...us]).guns, them = [];   // (about as many guns against you as with you)
      while (them.length < 5 && tally(them).guns < want * .85) { const left = want * 1.2 - tally(them).guns, fit = KINDS.filter(k => SHIP[k][2] <= left); if (!fit.length) break; them.push(any(fit)); } if (!them.length) them.push(you); fill('us', us); fill('them', them); } };
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('.close')) return done();
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.y) you = d.y; else if (d.p) PRE[d.p](); else if (d.s) n[d.s][d.k] += +d.d;
    else if (b.classList.contains('go')) { const p = { ours: ours(), foes: foes() }; keepPlan(p); if (samePlan(p, here || PLAN)) { done(); go(); } else { b.disabled = true; b.textContent = 'Fitting out…'; sailWith(p); } return; }
    draw(); });
  draw(); m.querySelector('.go').focus({ preventScroll: true });
}
