// @ts-nocheck
// The campaign chart: a sea chart of the Caribbean with your ports, the track between them, your squadron under sail,
// and a side panel for the port you lie in (sell prizes, repair, recruit) or the voyage you are on.
import { MAP, COAST } from './coast';
import { PORTS, ROUTES, trackOf, routesFrom, isOpen, fmtDate, yearOf, catchUp, MAX_CREW, camp, save, newCampaign, prizeValue } from './state';

const NS = 'http://www.w3.org/2000/svg';
const X = lon => (lon - MAP.box.w) * MAP.k * MAP.s, Y = lat => (MAP.box.n - lat) * MAP.s;
const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };
const fmt = n => Math.round(n).toLocaleString('en-GB');

let hooks = { battle: () => {}, skirmish: () => {} };
/** main.ts tells the chart how to start a fight: battle() for an encounter on the voyage, skirmish() for a quick battle. */
export function chartHooks(h) { hooks = Object.assign(hooks, h); }

/* ---------- the chart ---------- */
const root = document.createElement('div'); root.id = 'chart'; root.hidden = true;
root.innerHTML = `<div class="sea"><svg id="chartSvg" viewBox="0 0 ${MAP.w} ${MAP.h}" preserveAspectRatio="xMidYMid meet" aria-label="Chart of the Caribbean"></svg></div>
  <aside class="cpanel panel" id="cpanel" aria-live="polite"></aside>
  <div id="encounter" class="panel" hidden></div>`;
document.body.append(root);
const svgEl = $('chartSvg'), defs = el('defs', {}, svgEl);
const svg = el('g', { 'clip-path': 'url(#chartClip)' }, svgEl); // everything is clipped to the chart's edge
{
  defs.innerHTML = `<filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="4"/>
      <feColorMatrix values="0 0 0 0 .45  0 0 0 0 .36  0 0 0 0 .22  0 0 0 .22 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
    <filter id="blotch"><feTurbulence type="fractalNoise" baseFrequency=".006" numOctaves="3" seed="9"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .38  0 0 0 0 .2  0 0 0 .35 -.05"/></filter>
    <clipPath id="chartClip"><rect width="${MAP.w}" height="${MAP.h}"/></clipPath>
    <radialGradient id="vign" cx="50%" cy="50%" r="72%"><stop offset="60%" stop-color="#3a2a14" stop-opacity="0"/><stop offset="100%" stop-color="#3a2a14" stop-opacity=".45"/></radialGradient>`;
  el('rect', { width: MAP.w, height: MAP.h, fill: '#e4d3ac' }, svg);
  el('rect', { width: MAP.w, height: MAP.h, filter: 'url(#blotch)' }, svg);
  // graticule, every two degrees
  const g = el('g', { class: 'grat' }, svg);
  for (let lon = -88; lon <= -64; lon += 2) { el('line', { x1: X(lon), y1: 0, x2: X(lon), y2: MAP.h }, g); const t = el('text', { x: X(lon) + 3, y: MAP.h - 6 }, g); t.textContent = `${-lon}°W`; }
  for (let lat = 10; lat <= 26; lat += 2) { el('line', { x1: 0, y1: Y(lat), x2: MAP.w, y2: Y(lat) }, g); const t = el('text', { x: 4, y: Y(lat) - 3 }, g); t.textContent = `${lat}°N`; }
  // coasts: shoal water first (a wide pale stroke), then the land with a hand-inked edge
  el('path', { d: COAST, class: 'shoal' }, svg);
  el('path', { d: COAST, class: 'land' }, svg);
  const lab = el('g', { class: 'labels' }, svg);
  for (const [t, lon, lat, cls] of [['CUBA', -79.6, 21.9, 'big'], ['JAMAICA', -77.4, 18.45, ''], ['HISPANIOLA', -71.4, 19.15, 'big'], ['PUERTO RICO', -66.5, 18.6, ''],
    ['BAHAMA ISLANDS', -74.6, 26.5, ''], ['FLORIDA', -80.2, 27.3, ''], ['Mare del Norte', -71.2, 24.9, 'sea'], ['The Caribbean Sea', -76.8, 14.6, 'sea big'],
    ['Windward Passage', -72.9, 20.05, 'pass'], ['Gulf of Mexico', -86.2, 24.6, 'sea'], ['Tierra Firme', -72.5, 10.4, 'sea'], ['Yucatán', -87.6, 20.6, '']])
  { const e = el('text', { x: X(lon), y: Y(lat), class: cls }, lab); e.textContent = t; }
  // compass rose
  const rose = el('g', { class: 'rose', transform: `translate(${MAP.w - 90} ${MAP.h - 110})` }, svg);
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 4 === 0 ? 52 : i % 2 ? 22 : 34, w = i % 4 === 0 ? 7 : 4;
    el('path', { d: `M0 0 L${Math.sin(a + .5 * w / r) * w} ${-Math.cos(a + .5 * w / r) * w} L${Math.sin(a) * r} ${-Math.cos(a) * r}Z`, class: i % 2 ? 'r2' : 'r1' }, rose);
    el('path', { d: `M0 0 L${Math.sin(a - .5 * w / r) * w} ${-Math.cos(a - .5 * w / r) * w} L${Math.sin(a) * r} ${-Math.cos(a) * r}Z`, class: i % 2 ? 'r1' : 'r2' }, rose); }
  el('circle', { r: 40, class: 'ring' }, rose); { const n = el('text', { y: -58, class: 'n' }, rose); n.textContent = 'N'; }
  const ttl = el('g', { class: 'cart', transform: `translate(${MAP.w - 250} 40)` }, svg);
  el('rect', { x: -12, y: -26, width: 236, height: 64, rx: 3 }, ttl);
  { const a = el('text', { y: 0, class: 'c1' }, ttl); a.textContent = 'A New Chart of the'; const b = el('text', { y: 26, class: 'c2', id: 'cYear' }, ttl); b.textContent = 'West Indies · 1650'; }
  el('rect', { width: MAP.w, height: MAP.h, filter: 'url(#paper)' }, svg);
}
/* ---------- routes: a dotted track for each passage or cruise open in this year, the sailed part inked over it ---------- */
const routeG = el('g', {}, svg), sailed = el('path', { d: '', class: 'sailed' }, svg);
for (const r of ROUTES) { r.P = trackOf(r).map(([lo, la]) => [X(lo), Y(la)]); r.seg = r.P.slice(1).map((p, i) => Math.hypot(p[0] - r.P[i][0], p[1] - r.P[i][1])); r.len = r.seg.reduce((a, b) => a + b, 0);
  r.g = el('g', {}, routeG); el('path', { d: 'M' + r.pts.map(([lo, la]) => X(lo) + ',' + Y(la)).join('L'), class: 'track' }, r.g);
  const a = along(r, r.cruise ? r.ambush.at / 2 : r.ambush.at, false); el('circle', { cx: a.x, cy: a.y, r: 26, class: 'zone' }, r.g);
  const t = el('text', { x: a.x - 30, y: a.y - 14, 'text-anchor': 'end', class: 'ambush' }, r.g); t.textContent = r.ambush.label;
  if (r.cruise) { const e = r.pts[r.pts.length - 1], c = el('text', { x: X(e[0]), y: Y(e[1]) + 18, 'text-anchor': 'middle', class: 'ground' }, r.g); c.textContent = r.cruise.replace(/^Cruise /, ''); } }
const portG = el('g', {}, svg);
for (const p of Object.values(PORTS)) { const g = el('g', { class: 'port', transform: `translate(${X(p.lon)} ${Y(p.lat)})`, tabindex: 0, role: 'button' }, portG);
  el('circle', { r: 9, class: 'halo' }, g); el('circle', { r: 4.5, class: 'dot' }, g);
  const t = el('text', { x: p.label[0], y: p.label[1], 'text-anchor': p.label[2] }, g); t.textContent = p.name;
  g.addEventListener('click', () => { if (camp.voyage || camp.over) return; const r = routesFrom(camp.at, camp.day).find(r => !r.cruise && (r.a === p.id || r.b === p.id)); if (r) setSail(r); }); p.g = g; }
// the squadron: a little ship that sails the track
const shipG = el('g', { class: 'ship' }, svg);
el('path', { d: 'M0 -11 C4 -6 4 5 3 9 L-3 9 C-4 5 -4 -6 0 -11Z', class: 'hull' }, shipG);
el('path', { d: 'M0 -9 L0 7 M-6 -2 L6 -2', class: 'spar' }, shipG);

/* ---------- geometry along a track ---------- */
function along(r, f, reverse) { let d = (reverse ? 1 - f : f) * r.len;
  for (let i = 0; i < r.seg.length; i++) { if (d <= r.seg[i] || i === r.seg.length - 1) { const a = r.P[i], b = r.P[i + 1], k = Math.min(1, d / r.seg[i]);
    let ang = Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI; if (reverse) ang += 180;
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, ang, i, k }; } d -= r.seg[i]; } }
const routeOf = v => ROUTES.find(r => r.id === v.route);
/** Ports and tracks of this year only: Port Royal before the English came, or Nassau before the pirates, are not there. */
function placeWorld() { for (const p of Object.values(PORTS)) p.g.style.display = isOpen(p, camp.day) || camp.at === p.id ? '' : 'none';
  const here = camp.voyage ? [routeOf(camp.voyage)] : routesFrom(camp.at, camp.day); for (const r of ROUTES) r.g.style.display = here.includes(r) ? '' : 'none';
  $('cYear').textContent = 'West Indies · ' + yearOf(camp.day); }
function placeShip() { const v = camp.voyage; placeWorld();
  if (!v) { const p = PORTS[camp.at], left = p.label[2] === 'end'; shipG.setAttribute('transform', `translate(${X(p.lon) + (left ? 16 : -14)} ${Y(p.lat) + 4}) rotate(${left ? -30 : 150}) scale(1.1)`); sailed.setAttribute('d', ''); return; }
  const r = routeOf(v), rev = !r.cruise && v.from === r.b, s = along(r, v.f, rev);
  shipG.setAttribute('transform', `translate(${s.x} ${s.y}) rotate(${s.ang}) scale(1.1)`);
  // the part of the track already sailed
  const pts = []; const n = 40; for (let i = 0; i <= n; i++) { const q = along(r, i / n * v.f, rev); pts.push(q.x.toFixed(1) + ',' + q.y.toFixed(1)); }
  sailed.setAttribute('d', 'M' + pts.join('L'));
}

/* ---------- the side panel ---------- */
function status() {
  const c = camp.consort, prizes = camp.prizes.map(p => `<li>${p.name} <em>${p.cargo} · ${fmt(prizeValue(p))}</em></li>`).join('');
  return `<dl class="cstat"><dt>Date</dt><dd>${fmtDate(camp.day)}</dd><dt>Purse</dt><dd><b>${fmt(camp.gold)}</b> pieces of eight</dd>
    <dt>Your ship</dt><dd>${camp.crew} men · hull ${Math.round(camp.hull)}%</dd>
    <dt>The Swallow</dt><dd>${c.alive ? `${c.crew} men · hull ${Math.round(c.hull)}%` : '<span class="bad">lost</span>'}</dd></dl>
    ${camp.prizes.length ? `<h3>Prizes in company</h3><ul class="prizes">${prizes}</ul>` : ''}`;
}
function render() {
  const pn = $('cpanel');
  if (camp.over) { pn.innerHTML = `<h2>The voyage is over</h2><p class="blurb">${camp.overText || 'Your ship is lost.'}</p>${status()}
      <div class="acts"><button id="cNew" class="primary">Sign new articles</button></div>`;
    $('cNew').onclick = () => { newCampaign(); render(); placeShip(); }; return; }
  if (camp.voyage) { const v = camp.voyage, r = routeOf(v), at = r.cruise ? r.ambush.at : v.from === r.a ? r.ambush.at : 1 - r.ambush.at;
    const near = v.f > at - .12 && !v.passed;
    pn.innerHTML = `<h2>At sea</h2><p class="kind">${r.cruise ? r.cruise : 'Bound for ' + PORTS[v.to].name}</p><p class="blurb">Day ${Math.min(r.days, Math.floor(v.f * r.days) + 1)} of ${r.days}. ${near ? `Nearing the Spanish coast ${r.ambush.where}. Keep a sharp lookout.` : 'Fair wind and a following sea.'}</p>${status()}`;
    return; }
  const p = PORTS[camp.at], news = camp.heard || [];
  const sale = Math.round(camp.prizes.reduce((a, q) => a + prizeValue(q), 0) * p.sell);
  const dmg = (100 - camp.hull) + (camp.consort.alive ? 100 - camp.consort.hull : 0), repairCost = Math.round(dmg * p.repair);
  const room = (MAX_CREW.p - camp.crew) + (camp.consort.alive ? MAX_CREW.p2 - camp.consort.crew : 0);
  const canHire = Math.min(room, Math.floor(camp.gold / p.recruit)), hireN = Math.min(canHire, 20);
  const sails = routesFrom(camp.at, camp.day).map(r => { const to = r.cruise ? null : PORTS[r.a === camp.at ? r.b : r.a];
    return `<button class="${r.cruise ? '' : 'primary'}" data-route="${r.id}">${r.cruise ? r.cruise : 'Set sail for ' + to.name} · ${r.days >= 28 ? Math.round(r.days / 7) + ' weeks' : r.days + ' days'}</button>`; }).join('');
  pn.innerHTML = `<h2>${p.name}</h2><p class="kind">${p.kind}</p>${news.length ? `<div class="news">${news.map(n => `<p>${n}</p>`).join('')}</div>` : ''}<p class="blurb">${p.blurb}</p>${status()}
    <div class="acts">
      <button id="cSell" ${camp.prizes.length ? '' : 'disabled'}>Sell prizes${camp.prizes.length ? ` · +${fmt(sale)}` : ''}</button>
      <button id="cFix" ${dmg > 0 && camp.gold >= repairCost ? '' : 'disabled'}>Repair${dmg > 0 ? ` · ${fmt(repairCost)}` : ': sound and tight'}</button>
      <button id="cHire" ${hireN > 0 ? '' : 'disabled'}>Recruit ${hireN || ''} men${hireN ? ` · ${fmt(hireN * p.recruit)}` : room <= 0 ? ': full' : ''}</button>
      ${sails}
      <button id="cWait">Lie in port and refit · 3 months</button>
      <button id="cSkirm" class="quiet">Quick battle</button>
      <button id="cLand" class="quiet">Raid a town at dawn</button>
    </div>`;
  $('cSell').onclick = () => { camp.gold += sale; note(`Sold ${camp.prizes.length} prize${camp.prizes.length > 1 ? 's' : ''} for ${fmt(sale)} pieces of eight.`); camp.prizes = []; save(); render(); };
  $('cFix').onclick = () => { camp.gold -= repairCost; camp.hull = 100; camp.rig = 100; if (camp.consort.alive) { camp.consort.hull = 100; camp.consort.rig = 100; } note('The carpenters make all good.'); save(); render(); };
  $('cHire').onclick = () => { camp.gold -= hireN * p.recruit; let n = hireN; const a = Math.min(n, MAX_CREW.p - camp.crew); camp.crew += a; n -= a;
    if (camp.consort.alive) camp.consort.crew += n; note(`${hireN} new hands sign the articles.`); save(); render(); };
  pn.querySelectorAll('[data-route]').forEach(b => b.onclick = () => setSail(ROUTES.find(r => r.id === b.dataset.route)));
  // a season in port: the carpenters do what they can for nothing, and the year moves on
  $('cWait').onclick = () => { camp.day += 91; camp.hull = Math.min(100, camp.hull + 25); camp.rig = Math.min(100, camp.rig + 25);
    if (camp.consort.alive) { camp.consort.hull = Math.min(100, camp.consort.hull + 25); camp.consort.rig = Math.min(100, camp.consort.rig + 25); }
    hear(); note(`A season in ${p.name}. It is ${fmtDate(camp.day)}.`); save(); placeShip(); render(); };
  $('cSkirm').onclick = () => pickShip(); $('cLand').onclick = () => hooks.land();
}
let noteT = 0;
function note(text) { let n = $('cnote'); if (!n) { n = document.createElement('div'); n.id = 'cnote'; root.append(n); } n.textContent = text; n.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => n.classList.remove('on'), 3200); }

/* ---------- voyages ---------- */
let raf = 0, lastT = 0;
const SAIL_SECONDS = 14; // a passage on screen; a cruise takes a little longer
/** Collect the news since you last heard: shown in port until you next sail or wait. */
function hear() { const n = catchUp(); camp.heard = [...(camp.heard || []), ...n.map(h => h.text)].slice(-4); }
function setSail(r) { const to = r.cruise ? camp.at : r.a === camp.at ? r.b : r.a; camp.heard = [];
  camp.voyage = { route: r.id, from: camp.at, to, f: 0, passed: false, fought: false }; save(); placeShip(); render(); loop(); }
function loop() { cancelAnimationFrame(raf); lastT = performance.now();
  const step = now => { const v = camp.voyage; if (!v || root.hidden) return; const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
    const r = routeOf(v), before = v.f; v.f = Math.min(1, v.f + dt / (SAIL_SECONDS * (r.cruise ? 1.6 : 1))); camp.day += (Math.floor(v.f * r.days) - Math.floor(before * r.days));
    const at = r.cruise ? r.ambush.at : v.from === r.a ? r.ambush.at : 1 - r.ambush.at;
    if (!v.passed && v.f >= at) { v.passed = true; save(); if (Math.random() < r.ambush.chance) { placeShip(); render(); encounter(r); return; } }
    placeShip(); if (Math.floor(before * 20) !== Math.floor(v.f * 20)) render();
    if (v.f >= 1) { camp.at = v.to; camp.voyage = null; hear(); save(); placeShip(); render(); note(`Dropped anchor at ${PORTS[camp.at].name}, ${fmtDate(camp.day)}.`); return; }
    raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step); }
function encounter(r) {
  const e = $('encounter'), runChance = Math.round(Math.min(.75, .25 + .4 * camp.rig / 100 + (camp.consort.alive ? 0 : .1)) * 100);
  e.innerHTML = `<h2>Sail ho!</h2><p>Two sail ${r.ambush.where}: ${r.ambush.label}, with Spanish colours at the peak. They have seen you.</p>
    <div class="acts"><button id="eFight" class="primary">Clear for action</button><button id="eRun">Crowd on sail and run · ${runChance}%</button></div>`;
  e.hidden = false;
  $('eFight').onclick = () => { e.hidden = true; hooks.battle(); };
  $('eRun').onclick = () => { if (Math.random() * 100 < runChance) { e.hidden = true; note('You show them a clean pair of heels.'); loop(); }
    else { e.innerHTML = '<h2>They cut you off</h2><p>The Spaniards are weatherly craft and they have the wind of you. There is no help for it.</p><div class="acts"><button id="eFight2" class="primary">Clear for action</button></div>';
      $('eFight2').onclick = () => { e.hidden = true; hooks.battle(); }; } };
}

/* ---------- showing and hiding ---------- */
export function showChart() { root.hidden = false; document.body.classList.add('on-chart'); placeShip(); render();
  if (camp.voyage && !camp.over) loop(); }
export function hideChart() { root.hidden = true; document.body.classList.remove('on-chart'); cancelAnimationFrame(raf); }
export const chartOpen = () => !root.hidden;

/* ---------- quick battle: which ship you sail ---------- */
// Ships are built when the page loads, so a different ship means a reload (?ship=..#battle goes straight into the fight).
const FLEET = [
  ['sloop', 'Bermuda sloop', 'c.1715', 'The fast, weatherly pirate sloop: a crew of 80 and a few light guns. Quick to turn, easily hurt.'],
  ['brigantine', 'Brigantine', 'c.1715', 'Sixteen guns and a crew of 130. Handy under oars and sail; a match for a sloop and a half.'],
  ['manofwar', 'Man-of-war', '1660', 'The Golden Lion: a great ship of the Commonwealth navy, with a crew of 300. Slow to answer the helm, hard to sink.'],
  ['schooner', 'Schooner', 'c.1760', 'A fore-and-aft rigged privateer of 75 men. Very close-winded and quick, lightly gunned.'],
  ['frigate', 'Frigate', 'c.1760', 'A 32-gun frigate with a crew of 210: fast, well gunned, the eyes of the fleet.'],
  ['seventyfour', 'Seventy-four', 'c.1760', 'A third-rate ship of the line, 74 guns and 600 men. The heaviest broadside afloat.'],
];
function pickShip() {
  let cur = 'manofwar'; try { cur = hooks.ship || localStorage.getItem('sailing.ship') || cur; } catch (e) {}
  const m = document.createElement('div'); m.id = 'shipPick';
  m.innerHTML = `<div class="box panel"><h2>Quick battle</h2><p class="sub">Choose the ship you sail.</p><div class="grid">${FLEET.map(([k, n, y, d]) =>
    `<button data-k="${k}" class="${k === cur ? 'primary' : ''}"><b>${n}</b><i>${y}</i><span>${d}</span></button>`).join('')}</div><button class="quiet close">Cancel</button></div>`;
  document.body.append(m);
  // while the menu is open it takes the keyboard: Esc closes it, and no key reaches the game underneath
  const keys = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); done(); } };
  addEventListener('keydown', keys, true); addEventListener('keyup', keys, true);
  const done = () => { m.remove(); removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true); };
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('.close')) return done();
    const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; done();
    if (k === cur) return hooks.skirmish();
    try { localStorage.setItem('sailing.ship', k); } catch (e2) {}
    const q = new URLSearchParams(location.search); for (const x of ['sloop', 'brig', 'brigantine', 'mow', 'manofwar', 'schooner', 'frigate', '74', 'seventyfour']) q.delete(x); q.set('ship', k);
    location.href = location.pathname + '?' + q.toString().replace(/=(?=&|$)/g, '') + '#battle'; });
}
