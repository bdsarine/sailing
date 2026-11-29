// @ts-nocheck
// The land battle's controls and screen: unit cards, a banner over each company, box selection, orders by right-click
// (drag to draw the line they form on), pause and slow motion, and the camera (WASD / QE / wheel / middle-drag).
import { B, V3, engine, canvas } from '../game/core';
import { audio } from '../game/fx';
import { hAt, BOUNDS } from './terrain';
import { W, slot, frontage, depth, live, fighting, orderMove, orderAttack, orderHalt } from './sim';
import { V } from './view';
const cam = new Proxy({}, { get: (_, k) => V.cam[k], set: (_, k, v) => { V.cam[k] = v; return true; } });
const groundAt = (x, y) => V.groundAt(x, y), toScreen = (x, y, z) => V.toScreen(x, y, z), marks = (a, b, c) => V.marks(a, b, c);

const $ = id => document.getElementById(id);
const ICON = {
  musket: '<path d="M3.5 20.5 19.5 4.5"/><path d="M3.5 20.5l2.6.9 2.3-3"/><path d="M15 9l1.6 1.6"/>',
  longgun: '<path d="M2.5 21.5 21.5 2.5"/><path d="M2.5 21.5l2.4.6 1.8-2.6"/><circle cx="20.5" cy="3.5" r=".6"/>',
  cutlass: '<path d="M6 18C9 15 15.5 10 19.5 3.5c-1 4.8-5 10-11 15.5"/><path d="M4 15.5l4.5 4.5"/><path d="M5.2 19.8l-1.6 1.6"/>',
  fire: '<circle cx="9" cy="13" r="4"/><circle cx="15" cy="10" r="5"/>', melee: '<path d="M5 19 19 5M9 5l10 10M5 15l4 4M15 19l4-4"/>',
  waver: '<path d="M12 4v10"/><circle cx="12" cy="19" r="1.2"/>', rout: '<path d="M6 21V4l10 3-10 3"/><path d="M14 15l5 5M19 15l-5 5"/>',
  run: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>', hold: '<path d="M8 5v14M16 5v14"/>' };
const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

let root, sel = [], hover = null, ghost = null, paused = false, slow = false, ended = false, logT = 0;
export const ui = { paused: () => paused, speed: () => (slow ? .5 : 1) };
let onExit = () => {}, onAgain = () => {};

/* ---------- building the screen ---------- */
export function mount(hooks) {
  onExit = hooks.exit; onAgain = hooks.again;
  if (!root) { root = document.createElement('div'); root.id = 'landui'; document.body.append(root); bindInput(); }
  root.innerHTML = `
    <div class="lscore"><span class="en"><b>Landing party</b><i><s></s></i><em></em></span><span class="vs">against</span><span class="es"><b>Garrison</b><i><s></s></i><em></em></span></div>
    <div class="lctl">
      <button id="lpause" type="button" title="Pause · Space">${svg('hold')}</button>
      <button id="lslow" type="button" title="Slow motion · T" aria-pressed="false">½×</button>
      <button id="lhelpb" type="button" title="Controls" aria-pressed="true">?</button>
      <button id="lexit" type="button" title="Leave the battle">To the chart</button></div>
    <div id="lbanners"></div><div id="lbox" hidden></div>
    <div id="lpaused" hidden>Paused · <kbd>Space</kbd> to resume · orders can still be given</div>
    <div id="llog" aria-live="polite"></div>
    <div id="lcards" role="group" aria-label="Your companies"></div>
    <div id="lhelp"><b>Left-click</b> or drag a box to select · <kbd>1</kbd>–<kbd>5</kbd> companies · <kbd>Ctrl</kbd><kbd>A</kbd> all<br>
      <b>Right-click</b> ground to move, an enemy to attack · <b>right-drag</b> to draw the line they form<br>
      <kbd>R</kbd> run · <kbd>C</kbd> charge · <kbd>H</kbd> hold fire · <kbd>X</kbd> halt · <kbd>Space</kbd> pause · <kbd>T</kbd> slow<br>
      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> pan · <kbd>Q</kbd><kbd>E</kbd> turn · wheel zoom · middle-drag to look · <kbd>F</kbd> follow selection</div>
    <div id="lend" class="panel" hidden><h2></h2><p></p><button id="lagain" type="button" class="primary">Fight again</button> <button id="lchart" type="button" class="quiet">To the chart</button></div>`;
  $('lpause').onclick = () => setPause(!paused); $('lslow').onclick = () => setSlow(!slow);
  $('lhelpb').onclick = () => { const h = $('lhelp'); h.hidden = !h.hidden; $('lhelpb').setAttribute('aria-pressed', !h.hidden); };
  $('lexit').onclick = () => onExit(); $('lagain').onclick = () => onAgain(); $('lchart').onclick = () => onExit();
  setTimeout(() => { if ($('lhelp') && !$('lhelp').hidden) { $('lhelp').hidden = true; $('lhelpb').setAttribute('aria-pressed', false); } }, 25000);
  // a card per company of ours, a banner over every company
  const cards = $('lcards'), banners = $('lbanners');
  W.units.forEach(u => { const b = document.createElement('div'); b.className = 'lban ' + (u.team ? 'es' : 'en');
    b.innerHTML = `${svg(u.T.icon, 'ty')}<b>${u.name}</b><i><s></s></i>${svg('waver', 'st')}`; banners.append(b); u.ban = b;
    b.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.button === 2 && u.team) { attackWith(u); return; } if (!u.team) pick(u, e.shiftKey); });
    b.addEventListener('pointerenter', () => { hover = u; }); b.addEventListener('pointerleave', () => { if (hover === u) hover = null; });
    if (u.team) return;
    const c = document.createElement('button'); c.type = 'button'; c.className = 'lcard'; const idx = W.units.filter(o => !o.team).indexOf(u) + 1;
    c.innerHTML = `<kbd>${idx}</kbd>${svg(u.T.icon, 'ty')}<b>${u.name}</b><em></em><i><s></s></i><span class="st"></span>`;
    c.title = `${u.T.name}: ${{ sailors: 'muskets, steady enough in a firefight', bucc: 'long guns that shoot far and true, best kept out of a melee', boarders: 'cutlass and pistol: they fire once and charge' }[u.type]}`;
    c.addEventListener('click', e => pick(u, e.shiftKey)); c.addEventListener('dblclick', () => focus([u])); cards.append(c); u.card = c; });
  sel = []; hover = null; ghost = null; ended = false; setPause(false); setSlow(false);
  const ours = W.units.filter(u => !u.team); focus(ours, true);
}
export function unmount() { if (root) root.innerHTML = ''; }

function setPause(p) { paused = p; $('lpause').innerHTML = svg(p ? 'run' : 'hold'); $('lpause').setAttribute('aria-pressed', p); $('lpaused').hidden = !p; $('lpause').title = p ? 'Resume · Space' : 'Pause · Space'; }
function setSlow(s) { slow = s; $('lslow').setAttribute('aria-pressed', s); }
function say(text, bad) { const el = document.createElement('div'); el.textContent = text; if (bad) el.className = 'bad'; const log = $('llog'); log.append(el);
  while (log.children.length > 3) log.firstChild.remove(); setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 900); }, 4200); }

/* ---------- selection and orders ---------- */
function pick(u, add) { if (!live(u) || u.team) return; if (add) sel = sel.includes(u) ? sel.filter(o => o !== u) : [...sel, u]; else sel = [u]; }
const selectable = () => sel.filter(u => fighting(u));
function attackWith(t) { const us = selectable(); if (!us.length || !live(t)) return; for (const u of us) orderAttack(u, t, !!u.T.shock); flashOrder(t); }
function flashOrder(t) { if (t.ban) { t.ban.classList.remove('targ'); void t.ban.offsetWidth; t.ban.classList.add('targ'); } }
/** Spread the selected companies along the line a→b, facing `face`, each with a share of the frontage by its numbers. */
function linePlan(us, ax, az, bx, bz, face, keepFiles = false) {
  const L = Math.hypot(bx - ax, bz - az), ux = L ? (bx - ax) / L : Math.cos(face), uz = L ? (bz - az) / L : -Math.sin(face), GAP = 6;
  // keep their order along the line as they stand now, so nobody marches across another company
  const mx = (ax + bx) / 2, mz = (az + bz) / 2; us = [...us].sort((p, q) => ((p.cx - mx) * ux + (p.cz - mz) * uz) - ((q.cx - mx) * ux + (q.cz - mz) * uz));
  const total = us.reduce((s, u) => s + u.n, 0), widths = us.map(u => keepFiles ? frontage(u) : Math.max(2, (L - GAP * (us.length - 1)) * u.n / total));
  const span = widths.reduce((a, b) => a + b, 0) + GAP * (us.length - 1);
  let along = -span / 2; const fx = Math.sin(face), fz = Math.cos(face);
  return us.map((u, i) => { const w = widths[i], loose = u.T.loose ? 2.1 : 1, files = keepFiles ? u.files : Math.max(2, Math.min(u.n, Math.round(w / loose)));
    const c = along + w / 2; along += w + GAP; const dz = depth(u, files) / 2;
    return { u, x: mx + ux * c - fx * dz, z: mz + uz * c - fz * dz, face, files }; });
}
function planGhost(plan) { const g = []; for (const p of plan) for (let i = 0; i < p.u.n; i++) g.push(slot(p.u, i, p.u.n, p.x, p.z, p.face, p.files)); return g; }
function moveTo(gx, gz) { const us = selectable(); if (!us.length) return;
  let cx = 0, cz = 0; for (const u of us) { cx += u.cx; cz += u.cz; } cx /= us.length; cz /= us.length;
  const far = Math.hypot(gx - cx, gz - cz) > 12, face = far ? Math.atan2(gx - cx, gz - cz) : us[0].face;
  if (us.length === 1) { const u = us[0]; orderMove(u, gx, gz, face, u.files); return; }
  // several companies: side by side across the point, keeping their widths
  const rx = Math.cos(face), rz = -Math.sin(face);
  for (const p of linePlan(us, gx - rx, gz - rz, gx + rx, gz + rz, face, true)) { const dz = depth(p.u) / 2; orderMove(p.u, p.x + Math.sin(face) * dz, p.z + Math.cos(face) * dz, face, p.files); }
}

/* ---------- pointer and keys ---------- */
let down = null, keys = {}, touches = new Map(), pinch = null;
function unitAt(px, py) { let best = null, bd = 16 * 16;
  for (const u of W.units) { if (!live(u)) continue; for (const m of u.men) { if (!m.alive) continue; const s = toScreen(m.x, hAt(m.x, m.z) + 1, m.z); if (!s) continue;
    const d = (s.x - px) ** 2 + (s.y - py) ** 2; if (d < bd) { bd = d; best = u; } } }
  return best; }
function bindInput() {
  canvas.addEventListener('contextmenu', e => { if (active()) e.preventDefault(); });
  canvas.addEventListener('pointerdown', e => { if (!active()) return; audio();
    if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }); if (touches.size === 2) pinch = pinchState(); return; }
    canvas.setPointerCapture(e.pointerId);
    const g = groundAt(e.clientX, e.clientY);
    down = { b: e.button === 0 && e.altKey ? 1 : e.button, x: e.clientX, y: e.clientY, g, shift: e.shiftKey, moved: false }; });
  canvas.addEventListener('pointermove', e => { if (!active()) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
      if (touches.size === 1) panBy(dx, dy); else if (pinch) { const p = pinchState(); cam.radius = clamp(cam.radius * pinch.d / p.d, cam.lowerRadiusLimit, cam.upperRadiusLimit); cam.alpha += p.a - pinch.a; pinch = p; } return; }
    if (!down) { hover = unitAt(e.clientX, e.clientY); return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
    if (down.b === 1) { cam.alpha -= e.movementX * .005; cam.beta = clamp(cam.beta - e.movementY * .004, cam.lowerBetaLimit, cam.upperBetaLimit); return; }
    if (down.b === 0 && down.moved) { const bx = $('lbox'); bx.hidden = false; Object.assign(bx.style, { left: Math.min(down.x, e.clientX) + 'px', top: Math.min(down.y, e.clientY) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); }
    if (down.b === 2 && down.moved && down.g && selectable().length) { const g = groundAt(e.clientX, e.clientY); if (!g) return;
      const L = Math.hypot(g.x - down.g.x, g.z - down.g.z); if (L < 3) { ghost = null; return; }
      down.plan = linePlan(selectable(), down.g.x, down.g.z, g.x, g.z, lineFace(down.g, g)); ghost = planGhost(down.plan); } });
  const up = e => { if (!active()) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); touches.delete(e.pointerId); pinch = null;
      if (t && Math.hypot(t.x - t.x0, t.y - t.y0) < 10 && performance.now() - t.t < 400) tap(e.clientX, e.clientY); return; }
    if (!down) return; const d = down; down = null; $('lbox').hidden = true;
    if (d.b === 0) { if (d.moved) boxSelect(d.x, d.y, e.clientX, e.clientY, d.shift); else { const u = unitAt(e.clientX, e.clientY); if (u && !u.team) pick(u, d.shift); else if (!d.shift && !u) sel = []; } }
    if (d.b === 2) { if (d.plan) { for (const p of d.plan) orderMove(p.u, p.x, p.z, p.face, p.files); }
      else { const u = unitAt(e.clientX, e.clientY); if (u && u.team) attackWith(u); else if (d.g) moveTo(d.g.x, d.g.z); } }
    ghost = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { if (!active()) return; e.preventDefault(); cam.radius = clamp(cam.radius * (1 + Math.sign(e.deltaY) * Math.min(.25, Math.abs(e.deltaY) * .0012)), cam.lowerRadiusLimit, cam.upperRadiusLimit); }, { passive: false });
  addEventListener('keydown', e => { if (!active() || e.target.tagName === 'INPUT') return; keys[e.code] = true; const k = e.code, us = selectable();
    if (['Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    if (k === 'Space') setPause(!paused); else if (k === 'KeyT') setSlow(!slow);
    else if (k === 'Escape') sel = [];
    else if (k === 'KeyA' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sel = W.units.filter(u => !u.team && fighting(u)); }
    else if (/^Digit[1-9]$/.test(k)) { const u = W.units.filter(o => !o.team)[+k.slice(5) - 1]; if (u) pick(u, e.shiftKey); }
    else if (k === 'KeyR') { const on = !us.every(u => u.run); for (const u of us) u.run = on; }
    else if (k === 'KeyH') { const on = !us.every(u => u.hold); for (const u of us) u.hold = on; }
    else if (k === 'KeyX' || k === 'Backspace') for (const u of us) orderHalt(u);
    else if (k === 'KeyF') { follow = !follow; if (follow) focus(us); }
    else if (k === 'KeyC') { const t = hover && hover.team ? hover : null;
      for (const u of us) { const e2 = t || nearestFoe(u); if (e2) orderAttack(u, e2, true); } if (t) flashOrder(t); } });
  addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { keys = {}; });
}
const active = () => !!root && root.childElementCount > 0 && document.body.classList.contains('on-land');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function lineFace(a, b) { // facing square to the line, toward the side away from the camera
  const dx = b.x - a.x, dz = b.z - a.z; let f = Math.atan2(dz, -dx); const cf = Math.atan2(cam.target.x - cam.position.x, cam.target.z - cam.position.z);
  if (Math.cos(f - cf) < 0) f += Math.PI; return f; }
function boxSelect(x0, y0, x1, y1, add) { const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  const got = W.units.filter(u => !u.team && fighting(u) && u.men.some(m => { if (!m.alive) return false; const s = toScreen(m.x, hAt(m.x, m.z) + 1, m.z); return s && s.x >= a && s.x <= b && s.y >= c && s.y <= d; }));
  sel = add ? [...new Set([...sel, ...got])] : got; }
function tap(x, y) { const u = unitAt(x, y);
  if (u && !u.team) { pick(u, false); return; } if (u && u.team) { attackWith(u); return; }
  const g = groundAt(x, y); if (g && sel.length) moveTo(g.x, g.z); }
function pinchState() { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * .5 }; }
function nearestFoe(u) { let best = null, bd = 1e9; for (const o of W.units) if (o.team !== u.team && live(o)) { const d = Math.hypot(o.cx - u.cx, o.cz - u.cz); if (d < bd) { bd = d; best = o; } } return best; }

/* ---------- camera ---------- */
let follow = false;
/** Drag the ground with a finger: (dx, dy) in screen pixels. */
function panBy(dx, dy) { const k = cam.radius * .0022, fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha), rx = fz, rz = -fx;
  cam.target.x += (-rx * dx + fx * dy) * k; cam.target.z += (-rz * dx + fz * dy) * k; flyTo = null; follow = false; }
function focus(us, snap = false) { if (!us.length) return; let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } x /= us.length; z /= us.length;
  if (snap) { cam.target.set(x, hAt(x, z), z + 80); cam.radius = 185; cam.beta = 1.12; cam.alpha = -Math.PI / 2; } else { flyTo = { x, z }; } }
let flyTo = null;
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
  cam.target.x = clamp(cam.target.x, BOUNDS.x0 - 60, BOUNDS.x1 + 60); cam.target.z = clamp(cam.target.z, -120, BOUNDS.z1 + 60);
  cam.target.y += (Math.max(0, hAt(cam.target.x, cam.target.z)) + 2 - cam.target.y) * Math.min(1, dt * 4);
  // never under the ground
  const p = cam.position; const gy = Math.max(0, hAt(p.x, p.z)) + 3; if (p.y < gy) cam.beta = Math.max(cam.lowerBetaLimit, cam.beta - dt * 2);
}

/* ---------- each frame ---------- */
const STATE_WORD = { ok: '', waver: 'wavering', rout: 'running', gone: 'gone' };
export function frame(dt) {
  camera(dt);
  sel = sel.filter(u => live(u) && u.state !== 'rout');
  marks(sel, hover && live(hover) ? hover : null, ghost);
  // banners over every company
  for (const u of W.units) { const b = u.ban; if (!b) continue;
    if (!live(u)) { b.style.display = 'none'; continue; }
    const s = toScreen(u.cx, hAt(u.cx, u.cz) + 5.5, u.cz);
    if (!s) { b.style.display = 'none'; continue; }
    const k = clamp(1.15 - s.d / 900, .6, 1); b.style.display = '';
    b.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${k})`;
    b.classList.toggle('sel', sel.includes(u)); b.classList.toggle('hov', hover === u);
    b.classList.toggle('waver', u.state === 'waver'); b.classList.toggle('rout', u.state === 'rout');
    b.querySelector('s').style.width = (u.n / u.n0 * 100) + '%'; }
  // cards
  for (const u of W.units) { const c = u.card; if (!c) continue;
    c.classList.toggle('sel', sel.includes(u)); c.classList.toggle('out', !fighting(u));
    c.classList.toggle('waver', u.state === 'waver'); c.classList.toggle('rout', u.state === 'rout');
    c.querySelector('em').textContent = u.n;
    const mor = clamp((u.eff ?? u.morale) / 80, 0, 1); const bar = c.querySelector('s'); bar.style.width = (mor * 100) + '%';
    bar.className = mor < .3 ? 'low' : mor < .5 ? 'mid' : '';
    const st = !live(u) ? '' : u.state === 'rout' ? svg('rout') : u.melee.size ? svg('melee') : u.state === 'waver' ? svg('waver') : u.hold ? svg('hold') : (u.run || u.charge) && u.speed > .3 ? svg('run') : W.t - u.volleyT < 0 ? svg('fire') : '';
    const sp = c.querySelector('.st'); if (sp.dataset.v !== st) { sp.innerHTML = st; sp.dataset.v = st; }
    c.title = c.title.split(' · ')[0] + (STATE_WORD[u.state] ? ' · ' + STATE_WORD[u.state] : '') + ` · morale ${Math.round(mor * 100)}%` + (u.fatigue > .6 ? ' · tired' : ''); }
  // the score
  const sum = team => W.units.filter(u => u.team === team).reduce((a, u) => [a[0] + (fighting(u) ? u.n : 0), a[1] + u.n0], [0, 0]);
  for (const [team, cls] of [[0, '.en'], [1, '.es']]) { const [n, n0] = sum(team), el = root.querySelector('.lscore ' + cls); el.querySelector('em').textContent = n; el.querySelector('s').style.width = (n / n0 * 100) + '%'; }
  // news
  // our companies are plural ("the Boarders charge"), a Spanish company is named for its colours ("El Rosario charges")
  for (const e of W.events) { const ours = e.u && e.u.team === 0, nm = e.u && (ours ? 'The ' + e.u.name : e.u.name);
    if (e.kind === 'rout') say(ours ? `${nm} break and run for the boats!` : `${nm} breaks and runs!`, ours);
    else if (e.kind === 'rally') say(ours ? `${nm} rally.` : `${nm} rallies and turns about.`, !ours);
    else if (e.kind === 'charge' && (ours || e.v.team === 0)) say(ours ? `${nm} charge home into ${e.v.name}!` : `${nm} charges the ${e.v.name}!`, !ours);
    else if (e.kind === 'waver' && ours && W.t - logT > 3) { logT = W.t; say(`${nm} are wavering.`, true); }
    else if (e.kind === 'end') showEnd(e.result); }
}
function showEnd(result) { if (ended) return; ended = true;
  const lost = team => W.units.filter(u => u.team === team).reduce((a, u) => a + u.men.filter(m => !m.alive && !m.gone).length, 0);
  const el = $('lend'); el.hidden = false;
  el.querySelector('h2').textContent = result === 'win' ? 'The beach is ours' : 'Back to the boats';
  el.querySelector('p').textContent = (result === 'win' ? 'The garrison’s companies have broken and fled inland. ' : 'The landing party is beaten and pulls off the beach. ') +
    `We lost ${lost(0)} men; the Spanish lost ${lost(1)}.`; }
