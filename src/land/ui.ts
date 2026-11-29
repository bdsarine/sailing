// @ts-nocheck
// The raid's controls and screen: a card per crew (men, plunder carried, mood), a banner over every crew and every
// house worth breaking into, the state of the town (asleep, or the bell ringing and the soldiers on their way),
// orders by right-click (ground: go there; a house: break in; an enemy: attack; the boats: run for them),
// stances (R rush, H hold), pause and slow motion, Sail away, and the camera (WASD / QE / wheel / middle-drag).
import { audio } from '../game/fx';
import { hAt, BOUNDS, BUILDINGS, COVE } from './terrain';
import { W, live, fighting, orderMove, orderAttack, orderHalt, orderRaid, orderBoats, setStance, sailAway, atBoats, DAWN } from './sim';
import { V } from './view';

const $ = id => document.getElementById(id);
const ICON = {
  musket: '<path d="M3.5 20.5 19.5 4.5"/><path d="M3.5 20.5l2.6.9 2.3-3"/><path d="M15 9l1.6 1.6"/>',
  longgun: '<path d="M2.5 21.5 21.5 2.5"/><path d="M2.5 21.5l2.4.6 1.8-2.6"/><circle cx="20.5" cy="3.5" r=".6"/>',
  cutlass: '<path d="M6 18C9 15 15.5 10 19.5 3.5c-1 4.8-5 10-11 15.5"/><path d="M4 15.5l4.5 4.5"/><path d="M5.2 19.8l-1.6 1.6"/>',
  fire: '<circle cx="9" cy="13" r="4"/><circle cx="15" cy="10" r="5"/>', melee: '<path d="M5 19 19 5M9 5l10 10M5 15l4 4M15 19l4-4"/>',
  waver: '<path d="M12 4v10"/><circle cx="12" cy="19" r="1.2"/>', rout: '<path d="M6 21V4l10 3-10 3"/><path d="M14 15l5 5M19 15l-5 5"/>',
  run: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>', hold: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 5l12 7-12 7z"/>',
  coin: '<circle cx="12" cy="12" r="7.5"/><path d="M12 8v8M9.5 10c0-1 1-1.6 2.5-1.6s2.5.6 2.5 1.6-1 1.4-2.5 1.6-2.5.6-2.5 1.7 1 1.6 2.5 1.6 2.5-.6 2.5-1.6"/>',
  church: '<path d="M12 2v5M10 4h4"/><path d="M5 21V11l7-4 7 4v10z"/><path d="M10 21v-5h4v5"/>', house: '<path d="M4 11l8-6 8 6"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  crate: '<rect x="4" y="7" width="16" height="13"/><path d="M4 7l3-3h10l3 3M4 7l16 13M20 7 4 20"/>', chest: '<rect x="4" y="9" width="16" height="10" rx="1"/><path d="M4 12h16M4 9c0-3 3-4 8-4s8 1 8 4"/><path d="M11 12v3h2v-3"/>',
  crown: '<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z"/>', boat: '<path d="M3 14h18l-3 5H6z"/><path d="M12 14V4l6 7h-6"/>', bell: '<path d="M6 17c0-6 1.5-11 6-11s6 5 6 11z"/><path d="M4 17h16"/><circle cx="12" cy="19.5" r="1.4"/>' };
const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const KIND_ICON = { church: 'church', governor: 'crown', customs: 'chest', warehouse: 'crate', house: 'house', pile: 'chest' };
const fmt = n => Math.round(n).toLocaleString('en');
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

let root, sel = [], hover = null, hoverB = null, ghost = null, paused = false, slow = false, ended = false, logT = 0, sailWarn = 0;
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
    <div id="lbanners"></div><div id="lbox" hidden></div>
    <div id="lpaused" hidden>Paused · <kbd>Space</kbd> to resume · orders can still be given</div>
    <div id="llog" aria-live="polite"></div>
    <div id="lcards" role="group" aria-label="Your crews"></div>
    <div id="lhelp"><b>Dawn.</b> The town is asleep. Break into the houses and carry the plunder back to the boats before the soldiers come from the fort.<br>
      <b>Left-click</b> or drag a box to select · <kbd>1</kbd>–<kbd>5</kbd> crews · <kbd>Ctrl</kbd><kbd>A</kbd> all<br>
      <b>Right-click</b> a house to break in · an enemy to attack · ground to go there · <kbd>B</kbd> back to the boats<br>
      <kbd>R</kbd> rush (fast, no firing, hits hard) · <kbd>H</kbd> hold · <kbd>C</kbd> charge · <kbd>X</kbd> halt · <kbd>Space</kbd> pause · <kbd>T</kbd> slow<br>
      Sentries see what is in front of them: creep up quietly, through cover, and rush them. A shot wakes the town.<br>
      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> pan · <kbd>Q</kbd><kbd>E</kbd> turn · wheel zoom · middle-drag to look · <kbd>F</kbd> follow</div>
    <div id="lend" class="panel" hidden><h2></h2><p></p><dl></dl><button id="lagain" type="button" class="primary">Raid again</button> <button id="lchart" type="button" class="quiet">To the chart</button></div>`;
  $('lpause').onclick = () => setPause(!paused); $('lslow').onclick = () => setSlow(!slow);
  $('lhelpb').onclick = () => { const h = $('lhelp'); h.hidden = !h.hidden; $('lhelpb').setAttribute('aria-pressed', !h.hidden); };
  $('lexit').onclick = () => onExit(); $('lagain').onclick = () => onAgain(); $('lchart').onclick = () => onExit(); $('lsail').onclick = trySail;
  setTimeout(() => { if ($('lhelp') && !$('lhelp').hidden) { $('lhelp').hidden = true; $('lhelpb').setAttribute('aria-pressed', false); } }, 30000);
  const cards = $('lcards'), banners = $('lbanners');
  for (const b of BUILDINGS) if (b.loot) addBuildingBanner(b);
  W.units.forEach(addUnit);
  sel = []; hover = null; hoverB = null; ghost = null; ended = false; sailWarn = 0; setPause(false); setSlow(false);
  focus(W.units.filter(u => !u.team), true);
}
export function unmount() { if (root) root.innerHTML = ''; }
function addUnit(u) { const b = document.createElement('div'); b.className = 'lban ' + (u.team ? 'es' : 'en');
  b.innerHTML = `${svg(u.T.icon, 'ty')}<b>${u.name}</b><i><s></s></i>${svg('waver', 'st')}${svg('coin', 'lt')}`; $('lbanners').append(b); u.ban = b;
  b.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button === 2 && u.team) { attackWith(u); return; } if (!u.team) pick(u, e.shiftKey); });
  b.addEventListener('pointerenter', () => { hover = u; }); b.addEventListener('pointerleave', () => { if (hover === u) hover = null; });
  if (u.team) return;
  const c = document.createElement('button'); c.type = 'button'; c.className = 'lcard'; const idx = W.units.filter(o => !o.team).indexOf(u) + 1;
  c.innerHTML = `<kbd>${idx}</kbd>${svg(u.T.icon, 'ty')}<b>${u.name}</b><em></em><span class="lt">${svg('coin')}<span></span></span><i><s></s></i><span class="st"></span>`;
  c.dataset.tip = u.type === 'bucc' ? 'Buccaneers: long guns that shoot far and true; poor at close quarters' : 'A boat’s crew: musket, pistol and cutlass; savage hand to hand';
  c.addEventListener('click', e => pick(u, e.shiftKey)); c.addEventListener('dblclick', () => focus([u])); $('lcards').append(c); u.card = c; }
function addBuildingBanner(b) { const el = document.createElement('div'); el.className = 'lhouse ' + b.kind;
  el.innerHTML = `${svg(KIND_ICON[b.kind])}<span class="v">${fmt(b.loot)}</span><b>${b.name === 'Casa' ? '' : b.name}</b><i><s></s></i>`;
  el.title = `${b.name === 'Casa' ? 'A house' : b.name}: ${b.what} · about ${fmt(b.loot)} pieces of eight · right-click to break in`;
  el.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button === 2 || e.pointerType === 'touch') raidWith(b); });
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
function pick(u, add) { if (!live(u) || u.team) return; if (add) sel = sel.includes(u) ? sel.filter(o => o !== u) : [...sel, u]; else sel = [u]; }
const selectable = () => sel.filter(u => fighting(u));
function attackWith(t) { const us = selectable(); if (!us.length || !live(t)) return; for (const u of us) orderAttack(u, t, u.stance === 'rush'); flash(t.ban); }
function raidWith(b) { const us = selectable(); if (!us.length || b.taken) return; for (const u of us) orderRaid(u, b); flash(b.ban); }
function flash(el) { if (el) { el.classList.remove('targ'); void el.offsetWidth; el.classList.add('targ'); } }
/** Several crews sent to one spot spread round it, ten metres apart. */
function moveTo(gx, gz) { const us = selectable(); if (!us.length) return;
  if (Math.hypot(gx - COVE.x, gz - COVE.z) < 25) { for (const u of us) orderBoats(u); return; }
  us.forEach((u, i) => { const a = i * 2.4, r = i ? 9 : 0; orderMove(u, gx + Math.cos(a) * r, gz + Math.sin(a) * r); }); }

/* ---------- pointer and keys ---------- */
let down = null, keys = {}, touches = new Map(), pinch = null;
function unitAt(px, py) { let best = null, bd = 16 * 16;
  for (const u of W.units) { if (!live(u)) continue; for (const m of u.men) { if (!m.alive || m.aboard) continue; const s = V.toScreen(m.x, hAt(m.x, m.z) + 1, m.z); if (!s) continue;
    const d = (s.x - px) ** 2 + (s.y - py) ** 2; if (d < bd) { bd = d; best = u; } } }
  return best; }
function houseAt(px, py) { const b = V.buildingAt(px, py); return b && !b.taken ? b : W.piles.find(p => !p.taken && (() => { const s = V.toScreen(p.x, hAt(p.x, p.z) + .5, p.z); return s && Math.hypot(s.x - px, s.y - py) < 18; })()) || null; }
function bindInput() {
  const canvas = document.getElementById('c');
  canvas.addEventListener('contextmenu', e => { if (active()) e.preventDefault(); });
  canvas.addEventListener('pointerdown', e => { if (!active()) return; audio();
    if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }); if (touches.size === 2) pinch = pinchState(); return; }
    canvas.setPointerCapture(e.pointerId);
    down = { b: e.button === 0 && e.altKey ? 1 : e.button, x: e.clientX, y: e.clientY, g: V.groundAt(e.clientX, e.clientY), shift: e.shiftKey, moved: false }; });
  canvas.addEventListener('pointermove', e => { if (!active()) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
      if (touches.size === 1) panBy(dx, dy); else if (pinch) { const p = pinchState(); cam.radius = clamp(cam.radius * pinch.d / p.d, cam.lowerRadiusLimit, cam.upperRadiusLimit); cam.alpha += p.a - pinch.a; pinch = p; } return; }
    if (!down) { hover = unitAt(e.clientX, e.clientY); hoverB = hover ? null : houseAt(e.clientX, e.clientY); return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
    if (down.b === 1 || (down.b === 2 && down.moved && !selectable().length)) { cam.alpha -= e.movementX * .005; cam.beta = clamp(cam.beta - e.movementY * .004, cam.lowerBetaLimit, cam.upperBetaLimit); return; }
    if (down.b === 0 && down.moved) { const bx = $('lbox'); bx.hidden = false; Object.assign(bx.style, { left: Math.min(down.x, e.clientX) + 'px', top: Math.min(down.y, e.clientY) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); }
    // right-drag: spread the selected crews along the line drawn
    if (down.b === 2 && down.moved && down.g) { const g = V.groundAt(e.clientX, e.clientY); if (!g) return; const us = selectable(), n = us.length;
      down.plan = us.map((u, i) => { const k = n > 1 ? i / (n - 1) : .5; return { u, x: down.g.x + (g.x - down.g.x) * k, z: down.g.z + (g.z - down.g.z) * k }; });
      ghost = down.plan; } });
  const up = e => { if (!active()) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); touches.delete(e.pointerId); pinch = null;
      if (t && Math.hypot(t.x - t.x0, t.y - t.y0) < 10 && performance.now() - t.t < 400) tap(e.clientX, e.clientY); return; }
    if (!down) return; const d = down; down = null; $('lbox').hidden = true; ghost = null;
    if (d.b === 0) { if (d.moved) boxSelect(d.x, d.y, e.clientX, e.clientY, d.shift); else { const u = unitAt(e.clientX, e.clientY); if (u && !u.team) pick(u, d.shift); else if (!d.shift && !u) sel = []; } }
    if (d.b === 2) { if (d.plan) { for (const p of d.plan) orderMove(p.u, p.x, p.z); return; } if (d.moved) return;
      const u = unitAt(e.clientX, e.clientY); if (u && u.team) { attackWith(u); return; }
      const b = houseAt(e.clientX, e.clientY); if (b) { raidWith(b); return; }
      if (d.g) moveTo(d.g.x, d.g.z); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { if (!active()) return; e.preventDefault(); cam.radius = clamp(cam.radius * (1 + Math.sign(e.deltaY) * Math.min(.25, Math.abs(e.deltaY) * .0012)), cam.lowerRadiusLimit, cam.upperRadiusLimit); }, { passive: false });
  addEventListener('keydown', e => { if (!active() || e.target.tagName === 'INPUT') return; keys[e.code] = true; const k = e.code, us = selectable();
    if (['Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    if (k === 'Space') setPause(!paused); else if (k === 'KeyT') setSlow(!slow);
    else if (k === 'Escape') sel = [];
    else if (k === 'KeyA' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sel = W.units.filter(u => !u.team && fighting(u)); }
    else if (/^Digit[1-9]$/.test(k)) { const u = W.units.filter(o => !o.team)[+k.slice(5) - 1]; if (u) pick(u, e.shiftKey); }
    else if (k === 'KeyR') { const on = !us.every(u => u.stance === 'rush'); for (const u of us) setStance(u, on ? 'rush' : 'loose'); }
    else if (k === 'KeyH') { const on = !us.every(u => u.stance === 'hold'); for (const u of us) { setStance(u, on ? 'hold' : 'loose'); if (on) orderHalt(u); } }
    else if (k === 'KeyX' || k === 'Backspace') for (const u of us) orderHalt(u);
    else if (k === 'KeyB') for (const u of us) orderBoats(u);
    else if (k === 'KeyF') { follow = !follow; if (follow) focus(us); }
    else if (k === 'KeyC') { const t = hover && hover.team ? hover : null;
      for (const u of us) { const e2 = t || nearestFoe(u); if (e2) orderAttack(u, e2, true); } if (t) flash(t.ban); } });
  addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { keys = {}; });
}
const active = () => !!root && root.childElementCount > 0 && document.body.classList.contains('on-land');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function boxSelect(x0, y0, x1, y1, add) { const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  const got = W.units.filter(u => !u.team && fighting(u) && u.men.some(m => { if (!m.alive || m.aboard) return false; const s = V.toScreen(m.x, hAt(m.x, m.z) + 1, m.z); return s && s.x >= a && s.x <= b && s.y >= c && s.y <= d; }));
  sel = add ? [...new Set([...sel, ...got])] : got; }
function tap(x, y) { const u = unitAt(x, y);
  if (u && !u.team) { pick(u, false); return; } if (u && u.team) { attackWith(u); return; }
  const b = houseAt(x, y); if (b && sel.length) { raidWith(b); return; }
  const g = V.groundAt(x, y); if (g && sel.length) moveTo(g.x, g.z); }
function pinchState() { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * .5 }; }
function nearestFoe(u) { let best = null, bd = 1e9; for (const o of W.units) if (o.team !== u.team && fighting(o)) { const d = Math.hypot(o.cx - u.cx, o.cz - u.cz); if (d < bd) { bd = d; best = o; } } return best; }

/* ---------- camera ---------- */
let follow = false, flyTo = null;
/** Drag the ground with a finger: (dx, dy) in screen pixels. */
function panBy(dx, dy) { const k = cam.radius * .0022, fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha), rx = fz, rz = -fx;
  cam.target.x += (-rx * dx + fx * dy) * k; cam.target.z += (-rz * dx + fz * dy) * k; flyTo = null; follow = false; }
function focus(us, snap = false) { if (!us.length) return; let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } x /= us.length; z /= us.length;
  // the opening view: from behind the boats, looking across the dunes to the town
  if (snap) { cam.target.set(x + 55, hAt(x + 55, z + 40), z + 40); cam.radius = 150; cam.beta = 1.08; cam.alpha = -Math.PI / 2 - .55; } else flyTo = { x, z }; }
function camera(dt) {
  const s = cam.radius * .9 * dt * (keys.ShiftLeft || keys.ShiftRight ? 2.2 : 1), a = cam.alpha, fx = -Math.cos(a), fz = -Math.sin(a), rx = -fz, rz = fx;
  let mx = 0, mz = 0;
  if (keys.KeyW || keys.ArrowUp) { mx += fx; mz += fz; } if (keys.KeyS || keys.ArrowDown) { mx -= fx; mz -= fz; }
  if (keys.KeyD || keys.ArrowRight) { mx -= rx; mz -= rz; } if (keys.KeyA || keys.ArrowLeft) { mx += rx; mz += rz; }
  if (!(keys.ControlLeft || keys.ControlRight || keys.MetaLeft)) { cam.target.x += mx * s; cam.target.z += mz * s; }
  if (mx || mz) { flyTo = null; follow = false; }
  if (keys.KeyQ) cam.alpha += dt * 1.2; if (keys.KeyE) cam.alpha -= dt * 1.2;
  if (follow) { const us = selectable(); if (us.length) { let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } flyTo = { x: x / us.length, z: z / us.length }; } }
  if (flyTo) { const k = Math.min(1, dt * 3); cam.target.x += (flyTo.x - cam.target.x) * k; cam.target.z += (flyTo.z - cam.target.z) * k; if (!follow && Math.hypot(flyTo.x - cam.target.x, flyTo.z - cam.target.z) < .5) flyTo = null; }
  cam.target.x = clamp(cam.target.x, BOUNDS.x0 - 60, BOUNDS.x1 + 60); cam.target.z = clamp(cam.target.z, -120, BOUNDS.z1 + 40);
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
  V.marks(sel, hover && live(hover) ? hover : null, ghost);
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
    const top = hAt(h.x, h.z) + (h.h ? h.h + Math.min(h.w, h.d) * .35 + (h.kind === 'church' ? 12 : 0) + 2 : 2), s = V.toScreen(h.x, top, h.z);
    if (!s || s.d > 700) { b.style.display = 'none'; continue; }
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
  // the town, the plunder, the men
  const tw = $('ltown');
  if (!W.alarm) tw.innerHTML = `<span class="quiet">The town sleeps</span> · full light in ${mmss(DAWN - W.t)}`;
  else if (W.t < W.soldiersAt) tw.innerHTML = `${svg('bell')}<span class="loud">The bell is ringing</span> · soldiers from the fort in <b>${mmss(W.soldiersAt - W.t)}</b>`;
  else tw.innerHTML = `${svg('bell')}<span class="loud">Soldiers in the town</span>`;
  $('lbank').textContent = fmt(W.banked);
  const carry = W.units.reduce((a, u) => a + (u.team ? 0 : u.loot), 0); $('lcarry').textContent = carry ? `+ ${fmt(carry)} carried` : '';
  const ours = W.units.filter(u => !u.team); $('lmen').textContent = `${ours.reduce((a, u) => a + (live(u) ? u.n : 0), 0)}/${ours.reduce((a, u) => a + u.n0, 0)}`;
  $('lsail').classList.toggle('primary', ours.some(u => fighting(u) && atBoats(u)) || ours.every(u => !fighting(u) || atBoats(u)));
  // news
  for (const e of W.events) { const ours = e.u && e.u.team === 0, nm = e.u && e.u.name;
    if (e.kind === 'alarm') say({ sentry: 'A sentry shouts: the alarm is raised!', shot: 'The shot wakes the town!', church: 'The church bell is ringing!', scream: 'A scream from the house: the town is waking!', dawn: 'Full daylight: the town is awake.' }[e.why], true);
    else if (e.kind === 'spotted') say(`${nm} have seen something. Quick, before they shout!`, true);
    else if (e.kind === 'looted') say(`${nm} come out with ${e.b.what}: ${fmt(e.value)} pieces of eight.`);
    else if (e.kind === 'banked') say(`${nm} stow ${fmt(e.value)} in the boats.`);
    else if (e.kind === 'dropped') say(`${nm} throw down their plunder and run!`, true);
    else if (e.kind === 'arrive' && e.u.type === 'soldiers') say(`${nm}: soldiers from the fort march in on the road!`, true);
    else if (e.kind === 'arrive' && W.t - logT > 8) { logT = W.t; say('Townsmen with muskets are turning out.', true); }
    else if (e.kind === 'rout') say(ours ? `${nm} break and run for the boats!` : `${nm} break and run!`, ours);
    else if (e.kind === 'rally') say(ours ? `${nm} rally.` : `${nm} rally.`, !ours);
    else if (e.kind === 'charge' && ours) say(`${nm} fall on ${e.v.name}!`);
    else if (e.kind === 'end') showEnd(e.result); }
}
function showEnd(R) { if (ended) return; ended = true;
  const el = $('lend'); el.hidden = false, sel = [];
  const good = R.banked >= 3000 && R.dead + R.left < R.men0 * .35, share = R.men ? R.banked / R.men : 0;
  el.querySelector('h2').textContent = !R.banked ? 'Nothing to show for it' : good ? 'Away with the plunder' : 'A bloody morning';
  el.querySelector('p').textContent = R.alarm ? `The boats pull out of the cove with the bell still ringing behind them.` : `The boats slip out of the cove before the town is even awake.`;
  el.querySelector('dl').innerHTML = `<dt>Plunder</dt><dd>${fmt(R.banked)} pieces of eight</dd><dt>Houses broken into</dt><dd>${R.looted}</dd>
    <dt>Killed</dt><dd>${R.dead}</dd>${R.left ? `<dt>Left ashore</dt><dd>${R.left}${R.leftLoot ? ` (with ${fmt(R.leftLoot)})` : ''}</dd>` : ''}<dt>Each man’s share</dt><dd>${fmt(share)}</dd>`; }
