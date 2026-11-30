// @ts-nocheck
// The raid's controls and screen: a card per crew (men, plunder carried, mood), a banner over every crew and every
// house worth breaking into, the state of the town (asleep, or the bell ringing and the soldiers on their way),
// orders by right-click (ground: go there; a house: break in; an enemy: attack; the boats: run for them),
// stances (R rush, H hold), pause and slow motion, Sail away, and the camera (WASD / QE / wheel / middle-drag).
import { audio, actx } from '../game/fx';
const actxNow = () => actx;
import { hAt, BOUNDS, BUILDINGS, coastD, pushAshore } from './terrain';
import { W, live, fighting, orderMove, orderAttack, orderHalt, orderRaid, orderBoats, setStance, sailAway, atBoats, DAWN, SHIP, orderSail, orderBombard, ceaseFire, setShot, targetPoint, LANDING } from './sim';
import { V } from './view';

const $ = id => document.getElementById(id);
const ICON = {
  musket: '<path d="M3.5 20.5 19.5 4.5"/><path d="M3.5 20.5l2.6.9 2.3-3"/><path d="M15 9l1.6 1.6"/>',
  longgun: '<path d="M2.5 21.5 21.5 2.5"/><path d="M2.5 21.5l2.4.6 1.8-2.6"/><circle cx="20.5" cy="3.5" r=".6"/>',
  cutlass: '<path d="M6 18C9 15 15.5 10 19.5 3.5c-1 4.8-5 10-11 15.5"/><path d="M4 15.5l4.5 4.5"/><path d="M5.2 19.8l-1.6 1.6"/>',
  machete: '<path d="M5 19 17.5 6.5c1.5-1.5 3.5-1.3 3.5.5 0 1.2-1 2.3-2.2 3.2L8 19.5"/><path d="M3.5 17.5l3 3"/>',
  fire: '<circle cx="9" cy="13" r="4"/><circle cx="15" cy="10" r="5"/>', melee: '<path d="M5 19 19 5M9 5l10 10M5 15l4 4M15 19l4-4"/>',
  waver: '<path d="M12 4v10"/><circle cx="12" cy="19" r="1.2"/>', rout: '<path d="M6 21V4l10 3-10 3"/><path d="M14 15l5 5M19 15l-5 5"/>',
  run: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>', hold: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 5l12 7-12 7z"/>',
  coin: '<circle cx="12" cy="12" r="7.5"/><path d="M12 8v8M9.5 10c0-1 1-1.6 2.5-1.6s2.5.6 2.5 1.6-1 1.4-2.5 1.6-2.5.6-2.5 1.7 1 1.6 2.5 1.6 2.5-.6 2.5-1.6"/>',
  church: '<path d="M12 2v5M10 4h4"/><path d="M5 21V11l7-4 7 4v10z"/><path d="M10 21v-5h4v5"/>', house: '<path d="M4 11l8-6 8 6"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  crate: '<rect x="4" y="7" width="16" height="13"/><path d="M4 7l3-3h10l3 3M4 7l16 13M20 7 4 20"/>', chest: '<rect x="4" y="9" width="16" height="10" rx="1"/><path d="M4 12h16M4 9c0-3 3-4 8-4s8 1 8 4"/><path d="M11 12v3h2v-3"/>',
  crown: '<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z"/>', boat: '<path d="M3 14h18l-3 5H6z"/><path d="M12 14V4l6 7h-6"/>', ship: '<path d="M2 15h20l-3 5H5z"/><path d="M11 15V2M11 3l7 9h-7M11 5L5 12h6"/>', grape: '<circle cx="9" cy="10" r="2.3"/><circle cx="15" cy="10" r="2.3"/><circle cx="12" cy="14.5" r="2.3"/><circle cx="9" cy="19" r="2.3"/><circle cx="15" cy="19" r="2.3"/>', round: '<circle cx="12" cy="12" r="7"/>', fort: '<path d="M3 21V9h3v2h3V9h6v2h3V9h3v12z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/><path d="M12 9V3l4 1.5-4 1.5"/>', bell: '<path d="M6 17c0-6 1.5-11 6-11s6 5 6 11z"/><path d="M4 17h16"/><circle cx="12" cy="19.5" r="1.4"/>' };
const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const KIND_ICON = { church: 'church', governor: 'crown', customs: 'chest', warehouse: 'crate', house: 'house', hut: 'house', fort: 'fort', pile: 'chest' };
const fmt = n => Math.round(n).toLocaleString('en');
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

let root, sel = [], shipSel = false, hover = null, hoverB = null, ghost = null, paused = false, slow = false, ended = false, logT = 0, sailWarn = 0;
export const ui = { paused: () => paused, speed: () => (slow ? .5 : 1) };
let onExit = () => {}, onAgain = () => {};
const cam = new Proxy({}, { get: (_, k) => V.cam[k], set: (_, k, v) => { V.cam[k] = v; return true; } });

/* ---------- building the screen ---------- */
export function mount(hooks) {
  onExit = hooks.exit; onAgain = hooks.again;
  if (!root) { root = document.createElement('div'); root.id = 'landui'; document.body.append(root); bindInput(); }
  root.innerHTML = `
    <div class="lstate"><div id="ltown"></div><div class="lplunder">${svg('coin')}<b id="lbank">0</b><span>aboard</span><em id="lcarry"></em><span class="lmen">${svg('cutlass')}<b id="lmen"></b></span></div></div>
    <div class="lctl">
      <button id="lsail" type="button" title="Push off with every crew at the boats; anyone else is left behind">${svg('boat')} Sail away</button>
      <button id="lpause" type="button" title="Pause · Space">${svg('hold')}</button>
      <button id="lslow" type="button" title="Slow motion · T" aria-pressed="false">½×</button>
      <button id="lhelpb" type="button" title="Controls" aria-pressed="true">?</button>
      <button id="lexit" type="button" title="Leave the raid">To the chart</button></div>
    <svg id="lmarks" aria-hidden="true"></svg><div id="lbanners"></div><div id="lbox" hidden></div>
    <div id="lpaused" hidden>Paused · <kbd>Space</kbd> to resume · orders can still be given</div>
    <div id="llog" aria-live="polite"></div>
    <div id="lcards" role="group" aria-label="Your crews"></div>
    <div id="lhelp"><b>Dawn.</b> Your boats are in a hidden cove down the coast. The trail through the hills comes out by the town. Break into the houses and carry the plunder back to the boats before the soldiers come up the royal road.<br>
      The castle at the bay mouth and the two forts by the town will fire on the sloop once the town is awake; stove in their walls or storm their gates to silence them. A lookout on the hill watches the sea.<br>
      <b>Left-click</b> a crew to select it, then <b>left-click</b>: anywhere on the land to go there · a building (it lights up gold) to break in · an enemy to attack · the boats to run for them<br>
      Drag a box to select several · double-click a crew for all in view · <kbd>1</kbd>–<kbd>5</kbd> crews · <kbd>Ctrl</kbd><kbd>A</kbd> all · <b>right-click</b> to let go<br>
      <b>Your sloop</b> (<kbd>6</kbd> or click her): click the sea to sail, the land or a fort to bombard · <kbd>G</kbd> round or grape · <kbd>H</kbd> cease fire<br>
      <kbd>R</kbd> rush (sprint, no firing) · <kbd>H</kbd> hold and shoot · <kbd>B</kbd> back to the boats · <kbd>X</kbd> halt · <kbd>Space</kbd> pause · <kbd>T</kbd> slow<br>
      Your crews fight with pistol and cutlass: they fire once as they close, then it is blades. Left alone, they go for any enemy who comes near or shoots at them. Charge (<kbd>R</kbd>) to hit hardest; buccaneers stand off and shoot.<br>
      Sentries see what is in front of them: creep up from behind or through cover, then rush them. A shot wakes the town.<br>
      <b>Right-drag</b> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the screen edge to scroll · <kbd>Q</kbd><kbd>E</kbd> turn · wheel zoom · <kbd>F</kbd> follow · <kbd>V</kbd> fight camera</div>
    <div id="lend" class="panel" hidden><h2></h2><p></p><dl></dl><button id="lagain" type="button" class="primary">Raid again</button> <button id="lchart" type="button" class="quiet">To the chart</button></div>`;
  $('lpause').onclick = () => setPause(!paused); $('lslow').onclick = () => setSlow(!slow);
  $('lhelpb').onclick = () => { const h = $('lhelp'); h.hidden = !h.hidden; $('lhelpb').setAttribute('aria-pressed', !h.hidden); };
  $('lexit').onclick = () => onExit(); $('lagain').onclick = () => onAgain(); $('lchart').onclick = () => onExit(); $('lsail').onclick = trySail;
  setTimeout(() => { if ($('lhelp') && !$('lhelp').hidden) { $('lhelp').hidden = true; $('lhelpb').setAttribute('aria-pressed', false); } }, 30000);
  const cards = $('lcards'), banners = $('lbanners');
  for (const b of BUILDINGS) if (b.loot) addBuildingBanner(b);
  { const c = document.createElement('button'); c.type = 'button'; c.className = 'lcard lship'; c.id = 'lshipcard';
    c.innerHTML = `<kbd>6</kbd>${svg('ship', 'ty')}<b>Your sloop</b><em id="lshipst"></em><span class="lt lammo" title="Shot: G to change"></span><span class="sides"><i><s id="lsp"></s></i><i><s id="lss"></s></i></span><span class="ackt">Aye aye!</span>`;
    c.title = 'Your sloop: four 6-pounders a side. Select her, then click the sea to sail or the land to bombard. Round shot to 480 m, grape to 170 m (G). Her shot falls on friend and foe alike.';
    c.addEventListener('click', e => { if (e.target.closest('.lammo')) { toggleShot(); return; } pickShip(); }); $('lcards').append(c); }
  W.units.forEach(addUnit);
  sel = []; shipSel = false; hover = null; hoverB = null; ghost = null; ended = false; sailWarn = 0; setPause(false); setSlow(false);
  focus(W.units.filter(u => !u.team), true);
}
export function unmount() { if (root) root.innerHTML = ''; }
function addUnit(u) { const b = document.createElement('div'); b.className = 'lban ' + (u.team ? 'es' : 'en');
  b.innerHTML = `${svg(u.T.icon, 'ty')}<b>${u.name}</b><i><s></s></i>${svg('waver', 'st')}${svg('coin', 'lt')}<span class="ackt">Aye!</span>`; $('lbanners').append(b); u.ban = b;
  b.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button !== 0) return; if (u.team) { const us = selectable(); if (us.length) { attackWith(u); mark(u.cx, u.cz, 'attack', us); ack(us); } } else pick(u, e.shiftKey); });
  b.addEventListener('pointerenter', () => { hover = u; }); b.addEventListener('pointerleave', () => { if (hover === u) hover = null; });
  if (u.team) return;
  const c = document.createElement('button'); c.type = 'button'; c.className = 'lcard'; const idx = W.units.filter(o => !o.team).indexOf(u) + 1;
  c.innerHTML = `<kbd>${idx}</kbd>${svg(u.T.icon, 'ty')}<b>${u.name}</b><em></em><span class="lt">${svg('coin')}<span></span></span><i><s></s></i><span class="st"></span>`;
  c.dataset.tip = u.type === 'bucc' ? 'Buccaneers: long guns that shoot far and true; poor at close quarters' : 'A boat’s crew: a brace of pistols and a cutlass. They fire once as they close, then it is blades. They go for anyone who comes near or shoots at them';
  c.addEventListener('click', e => pick(u, e.shiftKey)); c.addEventListener('dblclick', () => focus([u])); $('lcards').append(c); u.card = c; }
function addBuildingBanner(b) { const el = document.createElement('div'); el.className = 'lhouse ' + b.kind;
  el.innerHTML = `${svg(KIND_ICON[b.kind])}<span class="v">${fmt(b.loot)}</span><b>${b.name === 'Casa' ? '' : b.name}</b><i><s></s></i>`;
  el.title = `${b.name === 'Casa' ? 'A house' : b.name}: ${b.what} · about ${fmt(b.loot)} pieces of eight · click with crews selected to break in`;
  el.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button !== 0) return; const us = selectable(); if (us.length && !b.taken) { raidWith(b); mark(b.doorX, b.doorZ, 'raid', us); ack(us); } });
  el.addEventListener('pointerenter', () => { hoverB = b; }); el.addEventListener('pointerleave', () => { if (hoverB === b) hoverB = null; });
  $('lbanners').append(el); b.ban = el; }

function setPause(p) { paused = p; $('lpause').innerHTML = svg(p ? 'play' : 'hold'); $('lpause').setAttribute('aria-pressed', p); $('lpaused').hidden = !p; $('lpause').title = p ? 'Resume · Space' : 'Pause · Space'; }
function setSlow(s) { slow = s; $('lslow').setAttribute('aria-pressed', s); }
function say(text, bad) { const el = document.createElement('div'); el.textContent = text; if (bad) el.className = 'bad'; const log = $('llog'); log.append(el);
  while (log.children.length > 3) log.firstChild.remove(); setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 900); }, 4500); }
function trySail() { if (W.result) return; const ours = W.units.filter(u => u.team === 0 && live(u) && !atBoats(u));
  if (ours.length && W.t - sailWarn > 6) { sailWarn = W.t; say(`${ours.length} crew${ours.length > 1 ? 's are' : ' is'} still ashore and will be left behind. Sail away again to leave them.`, true); return; }
  sailAway(); }

/* ---------- selection and orders ---------- */
function pickShip() { if (W.ship.sunk) return; sel = []; shipSel = true; shipAck(true); }
function toggleShot() { setShot(W.ship.ammo === 'round' ? 'grape' : 'round'); shipAck(); }
function shipAck(quiet = false) { const c = $('lshipcard'); if (c) { c.classList.remove('ack'); void c.offsetWidth; c.classList.add('ack'); } if (!quiet) blip(1); }
function pick(u, add) { if (!live(u) || u.team) return; shipSel = false; if (add) sel = sel.includes(u) ? sel.filter(o => o !== u) : [...sel, u]; else sel = [u]; }
const selectable = () => sel.filter(u => fighting(u));
function attackWith(t) { const us = selectable(); if (!us.length || !live(t)) return; for (const u of us) orderAttack(u, t, u.stance === 'rush' || (u.type === 'crew' && u.stance !== 'hold')); flash(t.ban); }
function raidWith(b) { const us = selectable(); if (!us.length || b.taken) return; for (const u of us) orderRaid(u, b); flash(b.ban); }
function flash(el) { if (el) { el.classList.remove('targ'); void el.offsetWidth; el.classList.add('targ'); } }
/** Several crews sent to one spot spread round it, ten metres apart. */
function moveTo(gx, gz) { const us = selectable(); if (!us.length) return;
  if (Math.hypot(gx - LANDING.x, gz - LANDING.z) < 25) { for (const u of us) orderBoats(u); return; }
  us.forEach((u, i) => { const a = i * 2.4, r = i ? 9 : 0; orderMove(u, gx + Math.cos(a) * r, gz + Math.sin(a) * r); }); }

/* ---------- pointer and keys ---------- */
let down = null, keys = {}, touches = new Map(), pinch = null;
function unitAt(px, py) {
  for (const u of W.units) { const b = u.ban; if (!b || !live(u) || b.style.display === 'none') continue; const r = b.getBoundingClientRect(); if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) return u; }
  let best = null, bd = 16 * 16;
  for (const u of W.units) { if (!live(u)) continue; for (const m of u.men) { if (!m.alive || m.aboard) continue; const s = V.toScreen(m.x, hAt(m.x, m.z) + 1, m.z); if (!s) continue;
    const d = (s.x - px) ** 2 + (s.y - py) ** 2; if (d < bd) { bd = d; best = u; } } }
  return best; }
function labelAt(px, py) { for (const h of [...BUILDINGS, ...W.piles]) { const el = h.ban; if (!el || h.taken || el.style.display === 'none') continue; const r = el.getBoundingClientRect(); if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) return h; } return null; }
function houseAt(px, py) { const b = V.buildingAt(px, py) || labelAt(px, py); return b && !b.taken ? b : W.piles.find(p => !p.taken && (() => { const s = V.toScreen(p.x, hAt(p.x, p.z) + .5, p.z); return s && Math.hypot(s.x - px, s.y - py) < 18; })()) || null; }
let mouse = { x: -1, y: -1, in: false }, lastClick = { t: 0, u: null };
/** What a left-click here would do with the crews selected: select, move, attack, raid, boats, or nothing. */
function intent(px, py) {
  if (!W.ship.sunk && V.shipAt(px, py) && !unitAt(px, py)) return { kind: 'ship' };
  if (shipSel) { const u = unitAt(px, py); if (u && !u.team) return { kind: 'select', u };
    if (u && u.team && live(u)) return { kind: inReach(u.cx, u.cz) ? 'bombard' : 'far', u, t: u };
    const b = V.buildingAt(px, py); if (b) return { kind: inReach(b.x, b.z) ? 'bombard' : 'far', b, t: b };
    const g = V.groundAt(px, py); if (!g) return { kind: 'none' };
    if (hAt(g.x, g.z) < -1.5) return { kind: 'sail', g };
    return { kind: inReach(g.x, g.z) ? 'bombard' : 'far', t: { x: g.x, z: g.z } }; }
  const u = unitAt(px, py);
  if (u && !u.team) return { kind: 'select', u };
  if (!selectable().length) return { kind: u ? 'none' : 'none' };
  if (u && u.team && live(u)) return { kind: 'attack', u };
  const b = houseAt(px, py); if (b) return { kind: 'raid', b };
  const g = V.groundAt(px, py); if (!g) return { kind: 'none' };
  if (hAt(g.x, g.z) < -4) return { kind: 'none' };   // well out to sea
  if (coastD(g.x, g.z) < 1) pushAshore(g, 1.5);        // the water's edge: to the sand above it
  if (Math.hypot(g.x - LANDING.x, g.z - LANDING.z) < 25) return { kind: 'boats', g };
  return { kind: 'move', g };
}
const inReach = (x, z) => Math.hypot(x - W.ship.x, z - W.ship.z) <= SHIP.range[W.ship.ammo];
function command(px, py, shift) {
  const it = intent(px, py), us = selectable();
  if (it.kind === 'ship') { pickShip(); return; }
  if (shipSel && it.kind !== 'select') {
    if (it.kind === 'sail') { orderSail(it.g.x, it.g.z); mark(W.ship.goal.x, W.ship.goal.z, 'sail', []); shipAck(); }
    else if (it.kind === 'bombard' || it.kind === 'far') { orderBombard(it.t); const p = targetPoint(it.t); mark(p.x, p.z, 'attack', []); if (it.t.ban) flash(it.t.ban); shipAck(); }
    return; }
  if (it.kind === 'select') { const now = performance.now();
    if (now - lastClick.t < 320 && lastClick.u === it.u) sel = W.units.filter(o => !o.team && fighting(o) && V.toScreen(o.cx, hAt(o.cx, o.cz), o.cz)); // double-click: every crew in view
    else pick(it.u, shift); lastClick = { t: now, u: it.u }; return; }
  if (it.kind === 'attack') { attackWith(it.u); mark(it.u.cx, it.u.cz, 'attack', us); }
  else if (it.kind === 'raid') { raidWith(it.b); mark(it.b.doorX, it.b.doorZ, 'raid', us); }
  else if (it.kind === 'boats') { for (const u of us) orderBoats(u); mark(LANDING.x, LANDING.z, 'boats', us); }
  else if (it.kind === 'move') { moveTo(it.g.x, it.g.z); mark(it.g.x, it.g.z, 'move', us); }
  else return;
  ack(us);
}
function bindInput() {
  const canvas = document.getElementById('c');
  canvas.addEventListener('contextmenu', e => { if (active()) e.preventDefault(); });
  canvas.addEventListener('pointerdown', e => { if (!active()) return; audio();
    if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }); if (touches.size === 2) pinch = pinchState(); return; }
    canvas.setPointerCapture(e.pointerId);
    down = { b: e.button === 0 && e.altKey ? 1 : e.button, x: e.clientX, y: e.clientY, shift: e.shiftKey, moved: false }; });
  canvas.addEventListener('pointermove', e => { if (!active()) return; mouse = { x: e.clientX, y: e.clientY, in: true };
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
      if (touches.size === 1) panBy(dx, dy); else if (pinch) { const p = pinchState(); cam.radius = clamp(cam.radius * pinch.d / p.d, cam.lowerRadiusLimit, cam.upperRadiusLimit); cam.alpha += p.a - pinch.a; pinch = p; } return; }
    if (!down) { const it = intent(e.clientX, e.clientY); hover = it.u || null; hoverB = it.b || null; canvas.style.cursor = CURSOR[it.kind] || 'default'; return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
    if (down.b === 1) { cam.alpha -= e.movementX * .005; cam.beta = clamp(cam.beta - e.movementY * .004, cam.lowerBetaLimit, cam.upperBetaLimit); return; }
    if (down.b === 2 && down.moved) { panBy(e.movementX, e.movementY); canvas.style.cursor = 'grabbing'; return; }   // drag the map
    if (down.b === 0 && down.moved) { const bx = $('lbox'); bx.hidden = false; Object.assign(bx.style, { left: Math.min(down.x, e.clientX) + 'px', top: Math.min(down.y, e.clientY) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); } });
  canvas.addEventListener('pointerleave', () => { mouse.in = false; });
  const up = e => { if (!active()) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); touches.delete(e.pointerId); pinch = null;
      if (t && Math.hypot(t.x - t.x0, t.y - t.y0) < 10 && performance.now() - t.t < 400) command(e.clientX, e.clientY, false); return; }
    if (!down) return; const d = down; down = null; $('lbox').hidden = true;
    if (d.b === 0) { if (d.moved) boxSelect(d.x, d.y, e.clientX, e.clientY, d.shift); else command(e.clientX, e.clientY, d.shift); }
    if (d.b === 2 && !d.moved) { sel = []; shipSel = false; }   // right-click: let go of the selection
    canvas.style.cursor = 'default'; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { if (!active()) return; e.preventDefault(); cam.radius = clamp(cam.radius * (1 + Math.sign(e.deltaY) * Math.min(.25, Math.abs(e.deltaY) * .0012)), cam.lowerRadiusLimit, cam.upperRadiusLimit); }, { passive: false });
  addEventListener('keydown', e => { if (!active() || e.target.tagName === 'INPUT') return; keys[e.code] = true; const k = e.code, us = selectable();
    if (['Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    if (k === 'Space') setPause(!paused); else if (k === 'KeyT') setSlow(!slow);
    else if (k === 'Escape') { sel = []; shipSel = false; }
    else if (k === 'Digit6') pickShip();
    else if (k === 'KeyG') toggleShot();
    else if (shipSel && (k === 'KeyH' || k === 'KeyX')) { ceaseFire(); W.ship.goal = null; shipAck(); }
    else if (k === 'KeyA' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); shipSel = false; sel = W.units.filter(u => !u.team && fighting(u)); }
    else if (/^Digit[1-5]$/.test(k)) { const u = W.units.filter(o => !o.team)[+k.slice(5) - 1]; if (u) { pick(u, e.shiftKey); ack([u], true); } }
    else if (k === 'KeyR') { const on = !us.every(u => u.stance === 'rush'); for (const u of us) setStance(u, on ? 'rush' : 'loose'); ack(us); }
    else if (k === 'KeyH') { const on = !us.every(u => u.stance === 'hold'); for (const u of us) { setStance(u, on ? 'hold' : 'loose'); if (on) orderHalt(u); } ack(us); }
    else if (k === 'KeyX' || k === 'Backspace') { for (const u of us) orderHalt(u); ack(us); }
    else if (k === 'KeyB') { for (const u of us) orderBoats(u); if (us.length) mark(LANDING.x, LANDING.z, 'boats', us); ack(us); }
    else if (k === 'KeyF') { follow = !follow; if (follow) focus(us); }
    else if (k === 'KeyV') { fightCam = !fightCam; say(fightCam ? 'Fight camera: down among the blades (V to leave)' : 'Fight camera off'); if (!fightCam) { cam.beta = Math.min(cam.beta, 1.05); } }
    else if (k === 'KeyC') { const t = hover && hover.team ? hover : null;
      for (const u of us) { const e2 = t || nearestFoe(u); if (e2) orderAttack(u, e2, true); } if (t) { flash(t.ban); mark(t.cx, t.cz, 'attack', us); } ack(us); } });
  addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { keys = {}; });
}
/* ---------- telling the player an order was taken ---------- */
const CUR = (body, hx = 16, hy = 16) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32' fill='none' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`)}") ${hx} ${hy}, auto`;
const CURSOR = {
  select: 'pointer',
  move: CUR(`<circle cx='16' cy='16' r='6' stroke='#000' stroke-width='4' opacity='.5'/><circle cx='16' cy='16' r='6' stroke='#9fe08a' stroke-width='2'/><path d='M16 3v6M16 23v6M3 16h6M23 16h6' stroke='#9fe08a' stroke-width='2.4'/>`),
  attack: CUR(`<circle cx='16' cy='16' r='9' stroke='#000' stroke-width='4' opacity='.5'/><circle cx='16' cy='16' r='9' stroke='#ff6a50' stroke-width='2.2'/><path d='M16 2v9M16 21v9M2 16h9M21 16h9' stroke='#ff6a50' stroke-width='2.4'/><circle cx='16' cy='16' r='1.6' fill='#ff6a50'/>`),
  raid: CUR(`<circle cx='16' cy='16' r='10' fill='#2a1c08' fill-opacity='.55' stroke='#f2d06a' stroke-width='2.2'/><path d='M16 10v12M13 13c0-1.4 1.3-2 3-2s3 .6 3 2-1.3 1.8-3 2-3 .8-3 2.2 1.3 2 3 2 3-.6 3-2' stroke='#f2d06a' stroke-width='2'/>`),
  boats: CUR(`<path d='M16 5v19M10 11h12M6 18c1 5 5 8 10 8s9-3 10-8' stroke='#000' stroke-width='4' opacity='.5'/><path d='M16 5v19M10 11h12M6 18c1 5 5 8 10 8s9-3 10-8' stroke='#8fd0f0' stroke-width='2.4'/><circle cx='16' cy='5' r='2' stroke='#8fd0f0' stroke-width='2'/>`),
  ship: 'pointer',
  sail: CUR(`<path d='M16 4v16M10 9h12M7 16c1.5 6 5 9 9 9s7.5-3 9-9' stroke='#000' stroke-width='4' opacity='.5'/><path d='M16 4v16M10 9h12M7 16c1.5 6 5 9 9 9s7.5-3 9-9' stroke='#8fd0f0' stroke-width='2.4'/><path d='M4 27c3-2 5-2 8 0s5 2 8 0 5-2 8 0' stroke='#8fd0f0' stroke-width='1.6'/>`),
  bombard: CUR(`<circle cx='16' cy='16' r='11' stroke='#000' stroke-width='4' opacity='.5'/><circle cx='16' cy='16' r='11' stroke='#ff8a3c' stroke-width='2'/><circle cx='16' cy='16' r='5' fill='#2a1408' stroke='#ff8a3c' stroke-width='2'/><path d='M16 1v6M16 25v6M1 16h6M25 16h6' stroke='#ff8a3c' stroke-width='2.4'/>`),
  far: CUR(`<circle cx='16' cy='16' r='11' stroke='#000' stroke-width='4' opacity='.4'/><circle cx='16' cy='16' r='11' stroke='#c9b9a0' stroke-width='2' stroke-dasharray='3 3'/><circle cx='16' cy='16' r='4' stroke='#c9b9a0' stroke-width='2'/>`),
  none: 'default' };
const MARK_COL = { move: '#9fe08a', attack: '#ff6a50', raid: '#f2d06a', boats: '#8fd0f0', sail: '#8fd0f0' };
let marks = [];
/** A ring where the order points, and a line from each crew to it, fading over a second. */
function mark(x, z, kind, us) { marks.push({ x, z, kind, t: performance.now(), us: [...us] }); if (marks.length > 8) marks.shift(); }
let ackT = 0;
/** "Aye!" over the crews that took the order, and a short call. */
function ack(us, quiet = false) { if (!us.length) return;
  for (const u of us) { const b = u.ban; if (!b) continue; b.classList.remove('ack'); void b.offsetWidth; b.classList.add('ack'); }
  const now = performance.now(); if (quiet || now - ackT < 120) return; ackT = now; blip(us.length); }
function blip(n) { const a = actxNow(); if (!a) return; const t = a.currentTime;
  for (const [f, dt] of [[520, 0], [700, .07]]) { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(.06, t + dt + .01); g.gain.exponentialRampToValueAtTime(.001, t + dt + .12); o.connect(g); g.connect(a.destination); o.start(t + dt); o.stop(t + dt + .15); } }
function drawMarks() { const svgEl = $('lmarks'); if (!svgEl) return; const now = performance.now(); marks = marks.filter(m => now - m.t < 1100);
  let html = ''; for (const m of marks) { const k = (now - m.t) / 1100, c = MARK_COL[m.kind], p = V.toScreen(m.x, hAt(m.x, m.z) + .2, m.z); if (!p) continue;
    const r = 6 + 22 * Math.min(1, k * 2.5), op = 1 - k;
    if (k < .7) for (const u of m.us) { if (!live(u)) continue; const q = V.toScreen(u.cx, hAt(u.cx, u.cz) + .5, u.cz); if (q) html += `<line x1="${q.x}" y1="${q.y}" x2="${p.x}" y2="${p.y}" stroke="${c}" stroke-width="1.5" stroke-dasharray="5 5" opacity="${(.7 - k) * 1.2}"/>`; }
    html += `<ellipse cx="${p.x}" cy="${p.y}" rx="${r}" ry="${r * .45}" stroke="${c}" stroke-width="2.5" fill="none" opacity="${op}"/><ellipse cx="${p.x}" cy="${p.y}" rx="4" ry="2" fill="${c}" opacity="${op}"/>`; }
  // the sloop: her reach on the ground while she is selected, and what she is firing at
  const S = W.ship;
  if (S && shipSel) { const R = SHIP.range[S.ammo], pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.2832, x = S.x + Math.cos(a) * R, z = S.z + Math.sin(a) * R, q = V.toScreen(x, Math.max(0, hAt(x, z)) + .3, z); if (q) pts.push(q.x.toFixed(0) + ',' + q.y.toFixed(0)); else pts.push(''); }
    html += `<polyline points="${pts.filter(Boolean).join(' ')}" fill="none" stroke="${S.ammo === 'grape' ? '#ffb86b' : '#ff8a3c'}" stroke-width="1.5" stroke-dasharray="8 6" opacity=".7"/>`; }
  const tp = S && targetPoint(S.target); if (tp) { const q = V.toScreen(tp.x, Math.max(0, hAt(tp.x, tp.z)) + .5, tp.z), o = V.toScreen(S.x, 3, S.z);
    if (q) { html += `<circle cx="${q.x}" cy="${q.y}" r="11" stroke="#ff8a3c" stroke-width="2" fill="none" opacity=".85"/><path d="M${q.x - 16} ${q.y}h8M${q.x + 8} ${q.y}h8M${q.x} ${q.y - 16}v8M${q.x} ${q.y + 8}v8" stroke="#ff8a3c" stroke-width="2" opacity=".85"/>`;
      if (shipSel && o) html += `<line x1="${o.x}" y1="${o.y}" x2="${q.x}" y2="${q.y}" stroke="#ff8a3c" stroke-width="1" stroke-dasharray="3 6" opacity=".55"/>`; } }
  svgEl.innerHTML = html; }
const active = () => !!root && root.childElementCount > 0 && document.body.classList.contains('on-land');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function boxSelect(x0, y0, x1, y1, add) { const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  const got = W.units.filter(u => !u.team && fighting(u) && u.men.some(m => { if (!m.alive || m.aboard) return false; const s = V.toScreen(m.x, hAt(m.x, m.z) + 1, m.z); return s && s.x >= a && s.x <= b && s.y >= c && s.y <= d; }));
  if (got.length) shipSel = false; sel = add ? [...new Set([...sel, ...got])] : got; }
function tap(x, y) { const u = unitAt(x, y);
  if (u && !u.team) { pick(u, false); return; } if (u && u.team) { attackWith(u); return; }
  const b = houseAt(x, y); if (b && sel.length) { raidWith(b); return; }
  const g = V.groundAt(x, y); if (g && sel.length) moveTo(g.x, g.z); }
function pinchState() { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * .5 }; }
function nearestFoe(u) { let best = null, bd = 1e9; for (const o of W.units) if (o.team !== u.team && fighting(o)) { const d = Math.hypot(o.cx - u.cx, o.cz - u.cz); if (d < bd) { bd = d; best = o; } } return best; }

/* ---------- camera ---------- */
let follow = false, flyTo = null, fightCam = false;
/** Drag the ground with a finger: (dx, dy) in screen pixels. */
function panBy(dx, dy) { const k = cam.radius * .0022, fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha), rx = fz, rz = -fx;
  cam.target.x += (-rx * dx + fx * dy) * k; cam.target.z += (-rz * dx + fz * dy) * k; flyTo = null; follow = false; }
function focus(us, snap = false) { if (!us.length) return; let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } x /= us.length; z /= us.length;
  // the opening view: from the hills behind the cove, looking out over the boats to the sloop at anchor offshore
  if (snap) { cam.target.set(x + 10, Math.max(0, hAt(x + 10, z - 40)), z - 40); cam.radius = 190; cam.beta = .9; cam.alpha = Math.PI / 2 + .5; } else flyTo = { x, z }; }
function camera(dt) {
  const s = cam.radius * .9 * dt * (keys.ShiftLeft || keys.ShiftRight ? 2.2 : 1), a = cam.alpha, fx = -Math.cos(a), fz = -Math.sin(a), rx = -fz, rz = fx;
  let mx = 0, mz = 0;
  if (keys.KeyW || keys.ArrowUp) { mx += fx; mz += fz; } if (keys.KeyS || keys.ArrowDown) { mx -= fx; mz -= fz; }
  if (keys.KeyD || keys.ArrowRight) { mx -= rx; mz -= rz; } if (keys.KeyA || keys.ArrowLeft) { mx += rx; mz += rz; }
  if (mx || mz) { flyTo = null; follow = false; }
  // the screen edge scrolls, as in the old real-time games
  if (mouse.in && !down && document.hasFocus()) { const E = 10, w = innerWidth, h = innerHeight;
    if (mouse.x < E) { mx += rx; mz += rz; } if (mouse.x > w - E) { mx -= rx; mz -= rz; } if (mouse.y < E) { mx += fx; mz += fz; } if (mouse.y > h - E) { mx -= fx; mz -= fz; } }
  if (!(keys.ControlLeft || keys.ControlRight || keys.MetaLeft)) { cam.target.x += mx * s; cam.target.z += mz * s; }
  if (keys.KeyQ) cam.alpha += dt * 1.2; if (keys.KeyE) cam.alpha -= dt * 1.2;
  if (fightCam) {   // low and close over the nearest hand-to-hand fight (your selected crews' first), or over the selection
    const tgt = cam.target, near = W.units.filter(u => live(u) && u.melee.size);
    let best = null, bd = 1e9; for (const u of near) { const d = Math.hypot(u.cx - tgt.x, u.cz - tgt.z) * (sel.includes(u) ? .3 : 1); if (d < bd) { bd = d; best = u; } }
    const f = best || selectable()[0]; if (f) flyTo = { x: f.cx, z: f.cz };
    cam.radius += (26 - cam.radius) * Math.min(1, dt * 1.5); cam.beta += (1.1 - cam.beta) * Math.min(1, dt * 1.5); cam.alpha += dt * .05; }   // high enough to see over the scrub
  if (follow) { const us = selectable(); if (us.length) { let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } flyTo = { x: x / us.length, z: z / us.length }; } }
  if (flyTo) { const k = Math.min(1, dt * 3); cam.target.x += (flyTo.x - cam.target.x) * k; cam.target.z += (flyTo.z - cam.target.z) * k; if (!follow && Math.hypot(flyTo.x - cam.target.x, flyTo.z - cam.target.z) < .5) flyTo = null; }
  cam.target.x = clamp(cam.target.x, BOUNDS.x0 - 60, BOUNDS.x1 + 60); cam.target.z = clamp(cam.target.z, BOUNDS.z0 - 60, BOUNDS.z1 + 40);
  cam.target.y += (Math.max(0, hAt(cam.target.x, cam.target.z)) + 2 - cam.target.y) * Math.min(1, dt * 4);
  const p = cam.position; if (p.y < Math.max(0, hAt(p.x, p.z)) + 3) cam.beta = Math.max(cam.lowerBetaLimit, cam.beta - dt * 2);
}

/* ---------- each frame ---------- */
const STATE_WORD = { ok: '', waver: 'wavering', rout: 'running for the boats', gone: 'aboard' };
export function frame(dt) {
  camera(dt);
  for (const u of W.units) if (!u.ban) addUnit(u);           // militia and soldiers arriving
  for (const p of W.piles) if (!p.ban) addBuildingBanner(p);  // plunder thrown down
  sel = sel.filter(u => fighting(u));
  V.marks(sel, hover && live(hover) ? hover : null, ghost); drawMarks();
  { const hl = []; if (hoverB && hoverB.w && selectable().length) hl.push(hoverB); for (const u of sel) if (u.task && u.task.b && u.task.b.w && !hl.includes(u.task.b)) hl.push(u.task.b); V.highlight(hl); }
  // banners: crews and companies
  for (const u of W.units) { const b = u.ban; if (!b) continue;
    if (!live(u)) { b.style.display = 'none'; continue; }
    const s = V.toScreen(u.cx, hAt(u.cx, u.cz) + 4.8, u.cz); if (!s) { b.style.display = 'none'; continue; }
    const k = clamp(1.15 - s.d / 900, .6, 1); b.style.display = ''; b.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${k})`;
    b.classList.toggle('sel', sel.includes(u)); b.classList.toggle('hov', hover === u); b.classList.toggle('loot', u.loot > 0);
    b.classList.toggle('waver', u.state === 'waver'); b.classList.toggle('rout', u.state === 'rout'); b.classList.toggle('spot', u.type === 'sentry' && u.spotT > 0 && !W.alarm);
    b.querySelector('s').style.width = (u.n / u.n0 * 100) + '%'; }
  // banners: houses and chests worth taking
  for (const h of [...BUILDINGS, ...W.piles]) { const b = h.ban; if (!b) continue;
    if (h.taken) { b.style.display = 'none'; continue; }
    const top = hAt(h.x, h.z) + (h.h ? h.h + (h.kind === 'fort' ? 3 : Math.min(h.w, h.d) * .35) + (h.kind === 'church' ? 12 : 0) + 2 : 2), s = V.toScreen(h.x, top, h.z);
    const worth = h.kind === 'fort' || h.loot >= 1000 || h.pile, want = worth || hoverB === h || (h.prog || 0) > 0 || (selectable().length && s && s.d < 380);   // small houses only when there are crews to send
    if (!s || s.d > 700 || !want) { b.style.display = 'none'; continue; }
    const k = clamp(1.1 - s.d / 900, .65, 1); b.style.display = ''; b.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${k})`;
    b.classList.toggle('hov', hoverB === h); b.classList.toggle('busy', (h.prog || 0) > 0);
    b.querySelector('s').style.width = ((h.prog || 0) * 100) + '%'; }
  // cards
  for (const u of W.units) { const c = u.card; if (!c) continue;
    c.classList.toggle('sel', sel.includes(u)); c.classList.toggle('out', !fighting(u));
    c.classList.toggle('waver', u.state === 'waver'); c.classList.toggle('rout', u.state === 'rout');
    c.querySelector('em').textContent = u.n; const lt = c.querySelector('.lt'); lt.style.visibility = u.loot ? 'visible' : 'hidden'; lt.querySelector('span').textContent = fmt(u.loot);
    const mor = clamp((u.eff ?? u.morale) / 80, 0, 1); const bar = c.querySelector('i s'); bar.style.width = (mor * 100) + '%'; bar.className = mor < .3 ? 'low' : mor < .5 ? 'mid' : '';
    const st = !live(u) ? '' : u.state === 'rout' ? svg('rout') : u.melee.size ? svg('melee') : u.state === 'waver' ? svg('waver') : u.task && u.task.at ? svg(KIND_ICON[u.task.b.kind]) : u.stance === 'rush' ? svg('run') : u.stance === 'hold' ? svg('hold') : u.fireTgt && W.alarm ? svg('fire') : '';
    const sp = c.querySelector('.st'); if (sp.dataset.v !== st) { sp.innerHTML = st; sp.dataset.v = st; }
    c.title = c.dataset.tip + (STATE_WORD[u.state] ? ' · ' + STATE_WORD[u.state] : '') + ` · spirit ${Math.round(mor * 100)}%` + (u.fatigue > .6 ? ' · tired' : '') + (u.loot ? ` · carrying ${fmt(u.loot)}` : ''); }
  { const S = W.ship, c = $('lshipcard'); if (S && c) { c.classList.toggle('sel', shipSel);
      $('lsp').style.width = S.load[0] * 100 + '%'; $('lss').style.width = S.load[1] * 100 + '%'; $('lsp').classList.toggle('full', S.load[0] >= 1); $('lss').classList.toggle('full', S.load[1] >= 1);
      const am = c.querySelector('.lammo'); if (am.dataset.v !== S.ammo) { am.dataset.v = S.ammo; am.innerHTML = svg(S.ammo) + (S.ammo === 'grape' ? 'Grape' : 'Round'); }
      $('lshipst').textContent = S.sunk ? 'sunk' : (S.why === 'shoal' ? 'too shallow to close' : S.target ? 'firing' : S.goal ? 'under way' : 'at anchor') + ` · hull ${Math.round(S.hull)}%`;
      c.classList.toggle('out', S.sunk); c.classList.toggle('rout', !S.sunk && S.hull < 35); } }
  // the town, the plunder, the men
  const tw = $('ltown');
  if (!W.alarm) tw.innerHTML = `<span class="quiet">The town sleeps</span> · full light in ${mmss(DAWN - W.t)}`;
  else if (W.t < W.soldiersAt) tw.innerHTML = `${svg('bell')}<span class="loud">The bell is ringing</span> · soldiers on the royal road in <b>${mmss(W.soldiersAt - W.t)}</b>`;
  else tw.innerHTML = `${svg('bell')}<span class="loud">Soldiers in the town</span>`;
  $('lbank').textContent = fmt(W.banked);
  const carry = W.units.reduce((a, u) => a + (u.team ? 0 : u.loot), 0); $('lcarry').textContent = carry ? `+ ${fmt(carry)} carried` : '';
  const ours = W.units.filter(u => !u.team); $('lmen').textContent = `${ours.reduce((a, u) => a + (live(u) ? u.n : 0), 0)}/${ours.reduce((a, u) => a + u.n0, 0)}`;
  $('lsail').classList.toggle('primary', ours.some(u => fighting(u) && atBoats(u)) || ours.every(u => !fighting(u) || atBoats(u)));
  // news
  for (const e of W.events) { const ours = e.u && e.u.team === 0, nm = e.u && e.u.name;
    if (e.kind === 'alarm') say({ sentry: 'A sentry shouts: the alarm is raised!', shot: 'The shot wakes the town!', church: 'The church bell is ringing!', scream: 'A scream from the house: the town is waking!', dawn: 'Full daylight: the town is awake.',
      ship: 'The lookout has seen the sloop: a gun from the castle, and the bell!', guns: 'Our guns wake the town!' }[e.why] || 'The alarm is raised!', true);
    else if (e.kind === 'spotted') say(e.ship ? `${nm} have seen the sloop. They will give the alarm!` : `${nm} have seen something. Quick, before they shout!`, true);
    else if (e.kind === 'fortfire' && !e.f.fireSaid) { e.f.fireSaid = true; say(`${e.f.name} opens fire on the sloop!`, true); }
    else if (e.kind === 'shiphit' && W.t - (W.hitSaid || -99) > 8) { W.hitSaid = W.t; say(`The sloop is hit! Hull ${Math.round(W.ship.hull)}%.`, true); }
    else if (e.kind === 'sunk') say('The sloop is going down! The boats will have to carry everyone out.', true);
    else if (e.kind === 'silenced') say(`${e.f.name} is silenced: ${e.how === 'taken' ? 'its gate forced and its gunners fled' : 'its walls stove in'}.`);
    else if (e.kind === 'looted') say(`${nm} come out with ${e.b.what}: ${fmt(e.value)} pieces of eight.`);
    else if (e.kind === 'banked') say(`${nm} stow ${fmt(e.value)} in the boats.`);
    else if (e.kind === 'dropped') say(`${nm} throw down their plunder and run!`, true);
    else if (e.kind === 'arrive' && e.u.type === 'soldiers') say(`${nm}: soldiers march in on the royal road!`, true);
    else if (e.kind === 'arrive' && W.t - logT > 8) { logT = W.t; say('Townsmen with muskets are turning out.', true); }
    else if (e.kind === 'rout') say(ours ? `${nm} break and run for the boats!` : `${nm} break and run!`, ours);
    else if (e.kind === 'rally') say(ours ? `${nm} rally.` : `${nm} rally.`, !ours);
    else if (e.kind === 'charge' && ours) say(`${nm} fall on ${e.v.name}!`);
    else if (e.kind === 'engage' && W.t - (e.u.engSaid || -99) > 20) { e.u.engSaid = W.t; say(`${nm}: cutlasses out, they go for ${e.v.name}!`); }
    else if (e.kind === 'impact' && e.wall && e.wall.ban && !e.wall.hitSaid) { e.wall.hitSaid = true; say(`Our shot crashes into ${e.wall.name === 'Casa' ? 'a house' : e.wall.name}: the walls are stove in.`); }
    else if (e.kind === 'impact' && e.killed && e.killed.length) { const ours = e.killed.filter(m => m.unit.team === 0).length, theirs = e.killed.length - ours;
      if (ours) say(`Our own shot falls among ${e.killed.find(m => m.unit.team === 0).unit.name}! ${ours} down.`, true); else if (theirs > 1 && W.t - logT > 3) { logT = W.t; say(`The sloop's ${e.grape ? 'grape' : 'shot'} cuts down ${theirs} of them.`); } }
    else if (e.kind === 'end') showEnd(e.result); }
}
function showEnd(R) { if (ended) return; ended = true;
  const el = $('lend'); el.hidden = false, sel = [];
  const good = R.banked >= 3000 && R.dead + R.left < R.men0 * .35, share = R.men ? R.banked / R.men : 0;
  el.querySelector('h2').textContent = !R.banked ? 'Nothing to show for it' : good ? 'Away with the plunder' : 'A bloody morning';
  el.querySelector('p').textContent = R.alarm ? `The boats pull out of the cove with the bell still ringing behind them.` : `The boats slip out of the cove before the town is even awake.`;
  el.querySelector('dl').innerHTML = `<dt>Plunder</dt><dd>${fmt(R.banked)} pieces of eight</dd><dt>Houses broken into</dt><dd>${R.looted}</dd>
    <dt>Killed</dt><dd>${R.dead}</dd>${R.left ? `<dt>Left ashore</dt><dd>${R.left}${R.leftLoot ? ` (with ${fmt(R.leftLoot)})` : ''}</dd>` : ''}<dt>Each man’s share</dt><dd>${fmt(share)}</dd>`; }
