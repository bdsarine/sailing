// @ts-nocheck
// The campaign chart: a sea chart of the Caribbean with your ports, the track between them, your squadron under sail,
// and a side panel for the port you lie in (sell prizes, repair, recruit) or the voyage you are on.
import { MAP, COAST } from './coast';
import { PORTS, ROUTE, VOYAGE_DAYS, AMBUSH, MAX_CREW, camp, save, newCampaign, prizeValue } from './state';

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
  { const a = el('text', { y: 0, class: 'c1' }, ttl); a.textContent = 'A New Chart of the'; const b = el('text', { y: 26, class: 'c2' }, ttl); b.textContent = 'West Indies · 1718'; }
  el('rect', { width: MAP.w, height: MAP.h, filter: 'url(#paper)' }, svg);
}
const routePts = ROUTE.map(([lo, la]) => [X(lo), Y(la)]);
const track = el('path', { d: 'M' + routePts.map(p => p.join(',')).join('L'), class: 'track' }, svg);
const sailed = el('path', { d: '', class: 'sailed' }, svg);
const portG = el('g', {}, svg);
for (const p of Object.values(PORTS)) { const g = el('g', { class: 'port', transform: `translate(${X(p.lon)} ${Y(p.lat)})`, tabindex: 0, role: 'button' }, portG);
  el('circle', { r: 9, class: 'halo' }, g); el('circle', { r: 4.5, class: 'dot' }, g);
  const t = el('text', { x: p.id === 'nassau' ? 12 : -12, y: p.id === 'nassau' ? -8 : 20, 'text-anchor': p.id === 'nassau' ? 'start' : 'end' }, g); t.textContent = p.name;
  g.addEventListener('click', () => { if (!camp.voyage && camp.at !== p.id && !camp.over) setSail(p.id); }); p.g = g; }
// the squadron: a little ship that sails the track
const shipG = el('g', { class: 'ship' }, svg);
el('path', { d: 'M0 -11 C4 -6 4 5 3 9 L-3 9 C-4 5 -4 -6 0 -11Z', class: 'hull' }, shipG);
el('path', { d: 'M0 -9 L0 7 M-6 -2 L6 -2', class: 'spar' }, shipG);
const ambushMark = el('g', { class: 'ambush' }, svg);

/* ---------- geometry along the track ---------- */
const segLen = routePts.slice(1).map((p, i) => Math.hypot(p[0] - routePts[i][0], p[1] - routePts[i][1]));
const total = segLen.reduce((a, b) => a + b, 0);
function along(f, reverse) { let d = (reverse ? 1 - f : f) * total;
  for (let i = 0; i < segLen.length; i++) { if (d <= segLen[i] || i === segLen.length - 1) { const a = routePts[i], b = routePts[i + 1], k = Math.min(1, d / segLen[i]);
    let ang = Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI; if (reverse) ang += 180;
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, ang, i, k }; } d -= segLen[i]; } }
{ const a = along(AMBUSH.at, false); el('circle', { cx: a.x, cy: a.y, r: 26, class: 'zone' }, ambushMark);
  const t = el('text', { x: a.x - 30, y: a.y - 14, 'text-anchor': 'end' }, ambushMark); t.textContent = 'guarda costas'; }
function placeShip() { const v = camp.voyage;
  if (!v) { const p = PORTS[camp.at]; shipG.setAttribute('transform', `translate(${X(p.lon) + (camp.at === 'nassau' ? -14 : 16)} ${Y(p.lat) + 4}) rotate(${camp.at === 'nassau' ? 150 : -30}) scale(1.1)`); sailed.setAttribute('d', ''); return; }
  const rev = v.from === 'portroyal', s = along(v.f, rev);
  shipG.setAttribute('transform', `translate(${s.x} ${s.y}) rotate(${s.ang}) scale(1.1)`);
  // the part of the track already sailed
  const pts = []; const n = 40; for (let i = 0; i <= n; i++) { const q = along(i / n * v.f, rev); pts.push(q.x.toFixed(1) + ',' + q.y.toFixed(1)); }
  sailed.setAttribute('d', 'M' + pts.join('L'));
}

/* ---------- the side panel ---------- */
const other = id => id === 'nassau' ? 'portroyal' : 'nassau';
function status() {
  const c = camp.consort, prizes = camp.prizes.map(p => `<li>${p.name} <em>${p.cargo} · ${fmt(prizeValue(p))}</em></li>`).join('');
  return `<dl class="cstat"><dt>Day</dt><dd>${camp.day}</dd><dt>Purse</dt><dd><b>${fmt(camp.gold)}</b> pieces of eight</dd>
    <dt>Your sloop</dt><dd>${camp.crew} men · hull ${Math.round(camp.hull)}%</dd>
    <dt>The Swallow</dt><dd>${c.alive ? `${c.crew} men · hull ${Math.round(c.hull)}%` : '<span class="bad">lost</span>'}</dd></dl>
    ${camp.prizes.length ? `<h3>Prizes in company</h3><ul class="prizes">${prizes}</ul>` : ''}`;
}
function render() {
  const pn = $('cpanel');
  if (camp.over) { pn.innerHTML = `<h2>The voyage is over</h2><p class="blurb">${camp.overText || 'Your sloop is lost.'}</p>${status()}
      <div class="acts"><button id="cNew" class="primary">Sign new articles</button></div>`;
    $('cNew').onclick = () => { newCampaign(); render(); placeShip(); }; return; }
  if (camp.voyage) { const v = camp.voyage, to = PORTS[v.to];
    const near = (v.from === 'nassau' ? v.f : 1 - v.f) > AMBUSH.at - .12 && !v.passed;
    pn.innerHTML = `<h2>At sea</h2><p class="kind">Bound for ${to.name}</p><p class="blurb">Passage day ${Math.min(VOYAGE_DAYS, Math.floor(v.f * VOYAGE_DAYS) + 1)} of ${VOYAGE_DAYS}. ${near ? 'Approaching the Windward Passage. Keep a sharp lookout.' : 'Fair wind and a following sea.'}</p>${status()}`;
    return; }
  const p = PORTS[camp.at], o = PORTS[other(camp.at)];
  const sale = Math.round(camp.prizes.reduce((a, q) => a + prizeValue(q), 0) * p.sell);
  const dmg = (100 - camp.hull) + (camp.consort.alive ? 100 - camp.consort.hull : 0), repairCost = Math.round(dmg * p.repair);
  const room = (MAX_CREW.p - camp.crew) + (camp.consort.alive ? MAX_CREW.p2 - camp.consort.crew : 0);
  const canHire = Math.min(room, Math.floor(camp.gold / p.recruit)), hireN = Math.min(canHire, 20);
  pn.innerHTML = `<h2>${p.name}</h2><p class="kind">${p.kind}</p><p class="blurb">${p.blurb}</p>${status()}
    <div class="acts">
      <button id="cSell" ${camp.prizes.length ? '' : 'disabled'}>Sell prizes${camp.prizes.length ? ` · +${fmt(sale)}` : ''}</button>
      <button id="cFix" ${dmg > 0 && camp.gold >= repairCost ? '' : 'disabled'}>Repair${dmg > 0 ? ` · ${fmt(repairCost)}` : ': sound and tight'}</button>
      <button id="cHire" ${hireN > 0 ? '' : 'disabled'}>Recruit ${hireN || ''} men${hireN ? ` · ${fmt(hireN * p.recruit)}` : room <= 0 ? ': full' : ''}</button>
      <button id="cSail" class="primary">Set sail for ${o.name} · ${VOYAGE_DAYS} days</button>
      <button id="cSkirm" class="quiet">Quick battle</button>
      <button id="cLand" class="quiet">Land battle: storm the beach</button>
    </div>`;
  $('cSell').onclick = () => { camp.gold += sale; note(`Sold ${camp.prizes.length} prize${camp.prizes.length > 1 ? 's' : ''} for ${fmt(sale)} pieces of eight.`); camp.prizes = []; save(); render(); };
  $('cFix').onclick = () => { camp.gold -= repairCost; camp.hull = 100; camp.rig = 100; if (camp.consort.alive) { camp.consort.hull = 100; camp.consort.rig = 100; } note('The carpenters make all good.'); save(); render(); };
  $('cHire').onclick = () => { camp.gold -= hireN * p.recruit; let n = hireN; const a = Math.min(n, MAX_CREW.p - camp.crew); camp.crew += a; n -= a;
    if (camp.consort.alive) camp.consort.crew += n; note(`${hireN} new hands sign the articles.`); save(); render(); };
  $('cSail').onclick = () => setSail(o.id);
  $('cSkirm').onclick = () => hooks.skirmish(); $('cLand').onclick = () => hooks.land();
}
let noteT = 0;
function note(text) { let n = $('cnote'); if (!n) { n = document.createElement('div'); n.id = 'cnote'; root.append(n); } n.textContent = text; n.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => n.classList.remove('on'), 3200); }

/* ---------- voyages ---------- */
let raf = 0, lastT = 0;
const SAIL_SECONDS = 14; // the whole passage on screen
function setSail(to) { camp.voyage = { from: camp.at, to, f: 0, passed: false, fought: false }; save(); render(); loop(); }
function loop() { cancelAnimationFrame(raf); lastT = performance.now();
  const step = now => { const v = camp.voyage; if (!v || root.hidden) return; const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
    const before = v.f; v.f = Math.min(1, v.f + dt / SAIL_SECONDS); camp.day += (Math.floor(v.f * VOYAGE_DAYS) - Math.floor(before * VOYAGE_DAYS));
    const at = v.from === 'nassau' ? AMBUSH.at : 1 - AMBUSH.at;
    if (!v.passed && v.f >= at) { v.passed = true; save(); if (Math.random() < AMBUSH.chance) { placeShip(); render(); encounter(); return; } }
    placeShip(); if (Math.floor(before * 20) !== Math.floor(v.f * 20)) render();
    if (v.f >= 1) { camp.at = v.to; camp.voyage = null; save(); placeShip(); render(); note(`Dropped anchor at ${PORTS[camp.at].name}.`); return; }
    raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step); }
function encounter() {
  const e = $('encounter'), runChance = Math.round(Math.min(.75, .25 + .4 * camp.rig / 100 + (camp.consort.alive ? 0 : .1)) * 100);
  e.innerHTML = `<h2>Sail ho!</h2><p>Two sail to leeward, standing out from under the Cuban shore: guarda costas out of Santiago, with Spanish colours at the peak. They have seen you.</p>
    <div class="acts"><button id="eFight" class="primary">Clear for action</button><button id="eRun">Crowd on sail and run · ${runChance}%</button></div>`;
  e.hidden = false;
  $('eFight').onclick = () => { e.hidden = true; hooks.battle(); };
  $('eRun').onclick = () => { if (Math.random() * 100 < runChance) { e.hidden = true; note('You show them a clean pair of heels.'); loop(); }
    else { e.innerHTML = '<h2>They cut you off</h2><p>The guarda costas are weatherly craft and they have the wind of you. There is no help for it.</p><div class="acts"><button id="eFight2" class="primary">Clear for action</button></div>';
      $('eFight2').onclick = () => { e.hidden = true; hooks.battle(); }; } };
}

/* ---------- showing and hiding ---------- */
export function showChart() { root.hidden = false; document.body.classList.add('on-chart'); placeShip(); render();
  if (camp.voyage && !camp.over) loop(); }
export function hideChart() { root.hidden = true; document.body.classList.remove('on-chart'); cancelAnimationFrame(raf); }
export const chartOpen = () => !root.hidden;
