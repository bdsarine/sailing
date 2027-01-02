// @ts-nocheck
// The raid's controls and screen, Red Alert style. Left-click selects (a squad, a skiff, the sloop), left-drag draws a
// box, Shift adds; Ctrl+1-9 makes a control group, 1-9 calls it up (twice quickly: the camera goes to it); a double-click
// takes every squad of that kind in view. Right-click gives the order: the ground = go there (several squads each get
// their own spot round it), an enemy = attack, a house = break in, a skiff = get in, the boats = run for them with the
// plunder; with a skiff (or squads sitting in one) the water or the shore = row there, the sloop = go alongside and climb
// aboard. Right-drag = go there and face that way; Shift + right-click = waypoints; S stop, H hold. The ring where the
// order points and the route the squads will take are drawn in the same frame as the click (the #lmarks SVG overlay).
// Also: a card per squad grouped by boat's crew, a banner over every squad and every house worth breaking into, the state
// of the town, pause and slow motion, Sail away, and the camera (arrows / screen edge / middle-drag / Q E / wheel).
import { Q } from '../render/quality';
let gfxSub = null;
import { audio, actx } from '../game/fx';
const actxNow = () => actx;
import { hAt, PLAZA, BOUNDS, BUILDINGS, coastD, pushAshore } from './terrain';
import { orderToShip, sendBack, stranded, rescuers, wouldLeave } from './escape';
import { W, live, fighting, orderAttack, orderRaid, orderBoats, setStance, sailAway, atBoats, DAWN, SHIP, orderSail, orderBombard, ceaseFire, setShot, targetPoint, LANDING } from './sim';
import { orderGroupMove, orderStop, orderHold, previewMove } from './squad';
import { orderEmbark, orderSkiffMove, orderBoardShip, skiffAt, skiffOf, cancelEmbark, orderLandFromShip, nearestBeach } from './boats';
import { RS } from './vessel';
/** Her name in the screen's words: the sloop from the chart, the battle's own ship from the sea ('frigate', '74'). */
const SN = () => RS.name || 'sloop';
const gunsLine = () => RS.kind === 'sloop' ? 'four 6-pounders a side' : `${RS.guns ? RS.guns.length : 'her'} guns a side`;
import { water } from './nav';
import { V, RAID_CAM } from './view';
import { hasSelection, clearSelection, orderMove as orderShips, orderAttack as orderShipsAt, clickAlly, allies, selected as shipsPicked } from '../game/command';
import { SHIPS } from '../game/ship';
import { ASHORE } from '../game/ashore';
const isPicked = s => shipsPicked.has(s);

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
ICON.anchor = '<circle cx="12" cy="5" r="2"/><path d="M12 7v13M7 11h10M4 14c1 4 4 6 8 6s7-2 8-6"/>';
const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const KIND_ICON = { church: 'church', governor: 'crown', customs: 'chest', warehouse: 'crate', house: 'house', hut: 'house', fort: 'fort', pile: 'chest' };
const fmt = n => Math.round(n).toLocaleString('en');
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

let root, sel = [], skSel = [], shipSel = false, hover = null, hoverB = null, hoverSk = null, ghost = null, paused = false, slow = false, ended = false, logT = 0, sailWarn = 0;
/** Control groups 1-9: { us: squads, sk: skiffs, ship }. A squad is in one group at a time, as in the old games. */
let groups = [], lastGroup = { n: 0, t: 0 };
export const ui = { paused: () => paused, pause: on => setPause(on), speed: () => (slow ? .5 : 1) };
/** The orders the controls give, through one object so a test can watch them (and a stub can stand in). */
export const ord = { groupMove: orderGroupMove, stop: orderStop, hold: orderHold, preview: previewMove, embark: orderEmbark, land: orderLandFromShip, skiffMove: (s, ...a) => { s.fetch = false; for (const q of s.seats) if (q.man) q.man.unit.recall = false; return orderSkiffMove(s, ...a); }, boardShip: orderBoardShip, attack: orderAttack, raid: orderRaid, boats: orderBoats, sail: orderSail, bombard: orderBombard };
/** For tests and the dev console: what is selected, and the groups. */
export const state = () => ({ sel: [...sel], skSel: [...skSel], shipSel, groups: groups.map(g => g && { us: [...g.us], sk: [...g.sk], ship: g.ship }) });
let onExit = () => {}, onAgain = () => {}, fromSea = null;
/** At your own helm (game/ashore.ts): you sail and fight her as in the battle. The men ashore are three parties, picked from the row of icons at the foot of the
 *  screen (as Total War's unit cards are); one click then says where. The view goes with your ship, a party or an ally ship (a double click on her icon), or is free
 *  (on: what it goes with, or null), and a drag always swings it round the middle of the picture. */
let helm = null;
const cam = new Proxy({}, { get: (_, k) => V.cam[k], set: (_, k, v) => { V.cam[k] = v; return true; } });

/** The boat's crew a squad came ashore with (sim.ts sets u.crew). */
const crewOf = u => u.crew || u.name;
const crewShort = s => String(s).replace(/[’']s boat$/, '’s').replace(/^The /, '');
/** The skiff a squad sits in, if every man of it still standing is seated in the same one. */
function seatedIn(u) { const b = skiffOf(u); if (b) return b; let r = null; for (const m of u.men) { if (!m.alive) continue; if (!m.ride || (r && m.ride !== r)) return null; r = m.ride; } return r; }
const holdOf = u => !!(u.holdPos ?? u.hold);

const MENU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
/* ---------- building the screen ---------- */
export function mount(hooks) {
  onExit = hooks.exit; onAgain = hooks.again; fromSea = hooks.sea || null; helm = fromSea?.helm ? { her: true, on: 'her', fly: null, at: null, ships: false, edge: 0, far: {}, icons: new Map(), last: { t: 0, x: 0, y: 0 } } : null; if (helm) muster(); document.body.classList.toggle('helm', !!helm);
  if (!root) { root = document.createElement('div'); root.id = 'landui'; document.body.append(root); bindInput(); }
  root.innerHTML = `
    <div class="lstate"><div id="ltown"></div><div class="lplunder">${svg('coin')}<b id="lbank">0</b><span>aboard</span><em id="lcarry"></em><span class="lmen">${svg('cutlass')}<b id="lmen"></b></span></div></div>
    <div class="lctl">
      <button id="lsail" type="button" title="Every crew to the boats, out to the ship and aboard: the plunder counts once it is on her deck">${svg('boat')} <span>To the ship</span></button>
      <button id="lpause" type="button" title="Pause · Space">${svg('hold')}</button>
      <button id="lmore" type="button" aria-expanded="false" aria-controls="ldrawer" title="Settings">${MENU}<span class="sr">Settings</span></button>
      <div id="ldrawer" class="panel" hidden>
        <button id="lslow" type="button" title="Slow motion · T" aria-pressed="false">Half speed <kbd>T</kbd></button>
        <button id="lgfx" type="button" title="Graphics quality: lower it if the raid runs slowly">Graphics: ${Q.land.name}</button>
        <button id="lspeed" type="button" title="Times a frame of the raid, and each part of it, on this machine">Speed test</button>
        <button id="lhelpb" type="button" title="Controls" aria-pressed="true">Controls</button>
        <button id="lexit" type="button" title="Leave the raid">To the chart</button></div></div>
    <button id="lland" type="button" title="Every squad still on her deck goes down into the boats and rows for the nearest beach (she heaves to first if she is under way) · L" hidden>${svg('boat')}<span>Lower the boats</span> <kbd>${helm ? 'N' : 'L'}</kbd></button>
    <svg id="lmarks" aria-hidden="true"></svg><div id="lbanners"></div><div id="lbox" hidden></div>
    <div id="lpaused" hidden>Paused · <kbd>Space</kbd> to resume · orders can still be given</div>
    <div id="lhint" hidden></div>
    <div id="lrow" role="group" aria-label="Your ship, your parties and your allies"${helm ? '' : ' hidden'}></div>
    <div id="llog" aria-live="polite"></div>
    <div id="lcards" role="group" aria-label="Your squads"></div>
    <div id="lhelp"><b>Dawn.</b> Your boats are in a hidden cove down the coast. The trail through the hills comes out by the town. Break into the houses and get the plunder back to the boats and out to your ship: it counts only once it is on her deck. <b>To the ship</b> sends everyone; the boats load, row out and climb aboard by themselves. Soldiers keep coming, more each time, and one company in each lot goes for your boats.<br><b>In the streets</b>: walls stop shot, and men hit from behind break sooner. Take the great church and soldiers come slower. Take a fort and leave a crew at its gate, and its guns are yours.<br>
      The castle at the bay mouth and the two forts by the town will fire on the ${SN()} once the town is awake; stove in their walls or storm their gates to silence them. A lookout on the hill watches the sea.<br>
      <b>Left-click</b> a squad, a boat or the ${SN()} to select · drag a box for several · <kbd>Shift</kbd> adds · double-click a squad for all of its kind in view · <kbd>Ctrl</kbd><kbd>A</kbd> all · <kbd>Esc</kbd> or click open ground to let go<br>
      <b>Right-click</b> to order: the ground to go there · an enemy to attack · a building (it lights up gold) to break in · a boat to get in · the landing to get into the boats and row for the ship<br>
      <b>Right-drag</b> to go there and face the way you drag · <kbd>Shift</kbd>+right-click for waypoints · <kbd>S</kbd> stop · <kbd>H</kbd> hold ground (no chasing)<br>
      <kbd>Ctrl</kbd><kbd>1</kbd>–<kbd>9</kbd> make a group · <kbd>1</kbd>–<kbd>9</kbd> call it up, twice to look at it (each boat’s crew starts as a group)<br>
      <b>Boats</b>: with a boat or the men in it selected, right-click the water or the shore to row there · the ${SN()} to go alongside and climb aboard<br>
      <b>Your ${SN()}</b> (<kbd>0</kbd> or click her): right-click the sea to sail (she anchors where she stops) · the land or a fort to bombard · <kbd>G</kbd> round or grape · <kbd>H</kbd> cease fire and anchor where she is<br>
      <kbd>R</kbd> rush (sprint, no firing) · <kbd>C</kbd> charge the nearest · <kbd>B</kbd> to the boats and out to the ship · <kbd>Space</kbd> pause · <kbd>T</kbd> slow<br>
      Your crews fight with pistol and cutlass: they fire once as they close, then it is blades. Left alone, they go for any enemy who comes near or shoots at them (not when holding). Buccaneers stand off and shoot.<br>
      Sentries see what is in front of them: creep up from behind or through cover, then rush them. A shot wakes the town.<br>
      <b>Camera</b>: arrow keys or the screen edge to scroll · <b>middle-drag</b> (or right-drag with nothing selected) to drag the map · <kbd>Q</kbd><kbd>E</kbd>, <kbd>Alt</kbd>+drag or a sideways two-finger swipe to turn all the way round (<kbd>Alt</kbd>+drag up and down tilts a little) · wheel zoom · <kbd>F</kbd> follow · <kbd>V</kbd> fight camera</div>
    <div id="lend" class="panel" hidden><h2></h2><p></p><dl></dl><button id="lagain" type="button" class="primary">Raid again</button> <button id="lchart" type="button" class="quiet">To the chart</button></div>`;
  $('lpause').onclick = () => setPause(!paused); $('lslow').onclick = () => setSlow(!slow);
  $('lgfx').onclick = () => Q.set((Q.level + 2) % 3); if (!gfxSub) gfxSub = Q.onChange(() => { if ($('lgfx')) $('lgfx').textContent = 'Graphics: ' + Q.land.name; });
  $('lspeed').onclick = () => { $('ldrawer').hidden = true; $('lmore').setAttribute('aria-expanded', 'false'); hooks.speed?.(ui); };
  $('lmore').onclick = () => { const d = $('ldrawer'); d.hidden = !d.hidden; $('lmore').setAttribute('aria-expanded', !d.hidden); };
  $('lhelpb').onclick = () => { const h = $('lhelp'); h.hidden = !h.hidden; $('lhelpb').setAttribute('aria-pressed', !h.hidden); };
  $('lexit').onclick = () => { if (fromSea && !leaveWarn('Stand out')) return; onExit(); }; $('lagain').onclick = () => onAgain(); $('lchart').onclick = () => onExit(); $('lsail').onclick = trySail;
  setTimeout(() => { if ($('lhelp') && !$('lhelp').hidden) { $('lhelp').hidden = true; $('lhelpb').setAttribute('aria-pressed', false); } }, 30000);
  $('lland').onclick = () => back ? boatBack() : boatsAway();
  document.body.classList.toggle('aboard', !!fromSea);   // (nobody has left her yet: the screen is still the battle's)
  if (fromSea) {   // a raid from a sea battle: the men start on her deck, and leaving it goes back to sea
    $('lhelp').hidden = true; $('lhelpb').setAttribute('aria-pressed', false); berthed = false;
    $('lexit').textContent = 'Stand out to sea'; $('lagain').style.display = 'none'; $('lchart').textContent = 'Back to sea';
    $('lhelp').firstChild.textContent = 'Off ' + (fromSea.port || 'the coast') + '.';
    $('lhelp').firstChild.nextSibling.textContent = ` Your ${SN()} is coming in from the offing toward the bay mouth under sail, the landing party on deck and the boats towing astern. Select her (0) and right-click the water to sail her anywhere deep enough for her draught; she anchors where she stops, or press H to anchor where she is. Press Boats away (L) and every squad goes down her side into the boats and rows for the nearest beach; or select squads on deck and right-click a beach, the water or a boat. Wherever the boats first land is your landing. Then break into the houses and carry the plunder back to the boats and out to her: it counts only once it is on her deck. When you sail away you are back at sea.`; }
  if (helm) $('lhelp').innerHTML = HELM_HELP();
  for (const b of BUILDINGS) if (b.loot) addBuildingBanner(b);
  sel = []; skSel = []; shipSel = false; hover = null; hoverB = null; hoverSk = null; ghost = null; ended = false; sailWarn = 0; marks = []; preview = null; dragFace = null; lastMarks = null;
  // each boat's crew starts as a control group, 1 to 5
  groups = new Array(10).fill(null); const crews = [];
  for (const u of W.units) if (!u.team) { const c = crewOf(u); if (!crews.includes(c)) crews.push(c); }
  crews.forEach((c, i) => { if (i < 9) groups[i + 1] = { us: W.units.filter(u => !u.team && crewOf(u) === c), sk: [], ship: false }; });
  W.units.forEach(addUnit);
  { const c = document.createElement('button'); c.type = 'button'; c.className = 'lcard lship'; c.id = 'lshipcard';
    c.innerHTML = `<kbd>0</kbd>${svg('ship', 'ty')}<b>Your ${SN()}</b><em id="lshipst"></em><span class="lt lammo" title="Shot: G to change"></span><span class="sides"><i><s id="lsp"></s></i><i><s id="lss"></s></i></span><span class="ackt">Aye aye!</span>`;
    c.title = `Your ${SN()}: ${gunsLine()}. Select her (0), then right-click the sea to sail or the land to bombard; H to anchor. Round shot to 480 m, grape to 170 m (G). Her shot falls on friend and foe alike.`;
    c.addEventListener('click', e => { if (e.target.closest('.lammo')) { toggleShot(); return; } pickShip(e.shiftKey); }); $('lcards').append(c); }
  if (helm) buildRow();
  setPause(false); setSlow(false);
  follow = fightCam = false; flyTo = null; if (!fromSea) focus(W.units.filter(u => !u.team), true);
}
export function unmount() { helm = null; document.body.classList.remove('helm'); touches.clear(); pinch = down = null; if (root) root.innerHTML = ''; flyTo = null; follow = fightCam = false; }
function addUnit(u) { const b = document.createElement('div'); b.className = 'lban ' + (u.team ? 'es' : 'en');
  b.innerHTML = `${svg(u.forBoats ? 'boat' : u.T.icon, 'ty')}<b>${u.name}</b><i><s></s></i>${svg('waver', 'st')}${svg('hold', 'hd')}${svg('coin', 'lt')}<u class="cg"></u><span class="ackt">Aye!</span>`;
  $('lbanners').append(b); u.ban = b; u.banBar = b.querySelector('s'); u.banCg = b.querySelector('.cg');
  if (u.team) return;
  // the squad's card goes with the rest of its boat's crew
  const crew = crewOf(u), cards = $('lcards'); let box = [...cards.children].find(e => e.dataset.crew === crew);
  if (!box) { box = document.createElement('div'); box.className = 'lcrew'; box.dataset.crew = crew;
    box.innerHTML = `<button type="button" class="lcrewn" title="Select the whole crew (double-click: look at them)">${crewShort(crew)}</button><div class="lsqs"></div>`;
    box.firstChild.addEventListener('click', e => { const us = W.units.filter(o => !o.team && crewOf(o) === crew && fighting(o)); selectUnits(us, e.shiftKey); ack(us, true); });
    box.firstChild.addEventListener('dblclick', () => focus(W.units.filter(o => !o.team && crewOf(o) === crew && live(o))));
    const ship = $('lshipcard'); ship ? cards.insertBefore(box, ship) : cards.append(box); }
  const row = box.lastChild, k = row.children.length;
  u.short = u.name.replace(/[’']s (men|guns)$/, '').replace(/^The /, '') || ROMAN[k];
  const c = document.createElement('button'); c.type = 'button'; c.className = 'lcard lsq' + (u.type === 'bucc' ? ' bucc' : '');
  c.innerHTML = `<u class="cg"></u>${svg(u.T.icon, 'ty')}<b>${u.short}</b><em></em><span class="st"></span><span class="lt">${svg('coin')}</span><i><s></s></i>`;
  c.dataset.tip = (u.type === 'bucc' ? 'Buccaneers: long guns that shoot far and true; poor at close quarters' : 'Five of a boat’s crew: a brace of pistols and a cutlass each. They fire once as they close, then it is blades') + ` (${u.name}, ${crew})`;
  c.addEventListener('click', e => pick(u, e.shiftKey)); c.addEventListener('dblclick', () => focus([u]));
  row.append(c); u.card = c; u.cardEls = { em: c.querySelector('em'), lt: c.querySelector('.lt'), bar: c.querySelector('i s'), st: c.querySelector('.st'), cg: c.querySelector('.cg') }; }
function addBuildingBanner(b) { const el = document.createElement('div'); el.className = 'lhouse ' + b.kind;
  el.innerHTML = `${svg(KIND_ICON[b.kind])}<span class="v">${fmt(b.loot)}</span><b>${b.name === 'Casa' ? '' : b.name}</b><i><s></s></i>`;
  el.title = `${b.name === 'Casa' ? 'A house' : b.name}: ${b.what} · about ${fmt(b.loot)} pieces of eight · right-click with squads selected to break in`;
  $('lbanners').append(el); b.ban = el; }

function setPause(p) { paused = p; $('lpause').innerHTML = svg(p ? 'play' : 'hold'); $('lpause').setAttribute('aria-pressed', p); $('lpaused').hidden = !p; $('lpause').title = p ? 'Resume · Space' : 'Pause · Space'; }
function setSlow(s) { slow = s; $('lslow').setAttribute('aria-pressed', s); }
export const landSay = (text, bad) => { if ($('llog')) say(text, bad); };
function say(text, bad) { const el = document.createElement('div'); el.textContent = text; if (bad) el.className = 'bad'; const log = $('llog'); log.append(el);
  while (log.children.length > 3) log.firstChild.remove(); setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 900); }, 4500); }
/** Is anybody still to be called back? (a crew on the land that has not been told to come off) */
const toCall = () => W.units.some(u => !u.team && fighting(u) && !u.recall && !u.onShip && u.men.some(m => m.alive && !m.onShip && !m.ride && !m.aboard));
/** One button: first everybody to the boats and out to the ship; then, sail away. */
function trySail() { if (W.result) return;
  if (toCall()) { const us = orderToShip(); say('Everyone to the boats, and out to the ship!'); ack(us); mark(LANDING.x, LANDING.z, 'boats', us); drawMarks(); return; }
  if (leaveWarn('Sail away')) sailAway(); }
/** Whoever would be left is named once; the second time of asking they are left. */
function leaveWarn(how) { const L = wouldLeave(); if (!L.all || W.result || W.t - sailWarn < 8) return true; sailWarn = W.t;
  const n = (k, where) => k ? `${k} ${k > 1 ? 'men' : 'man'} ${where}` : ''; say(`${[n(L.land, 'still ashore'), n(L.boats, 'still in the boats')].filter(Boolean).join(' and ')} will be left behind. ${how} again to leave them.`, true); return false; }
/** Back to the ship with these squads: the boats, the row and the climb are seen to. */
function toShip(us) { const go = orderToShip(us); if (go.length) { mark(LANDING.x, LANDING.z, 'boats', go); drawMarks(); } ack(go); }
/** A boat back to the beach for whoever is left there without one. */
function boatBack() { const r = sendBack(); if (!r) { say('There is nobody aboard to take a boat back in.', true); return; } say(r.n > 1 ? `${r.n > 2 ? 'Three' : 'Two'} boats go back in for the men on the beach.` : `${r.u.name} take a boat back in for the men on the beach.`); ack([r.u]); }
let back = false, backT = 0;
/** The button by the ship is the boats': to lower them, or to send one back when men are left on the beach without one. */
function boatButton() { const now = performance.now(); if (now - backT < 400) return; backT = now;
  const b = $('lland'), was = back; back = !W.result && (!fromSea || W.landed) && stranded().short > 0 && !W.skiffs.some(k => k.fetch) && !!rescuers();
  if (back !== was || !b.dataset.k) { b.dataset.k = '1'; b.querySelector('span').textContent = back ? 'Send a boat back' : 'Lower the boats'; b.title = back ? 'A crew on deck rows a boat back to the beach for the men left there' : 'Every squad still on her deck goes down into the boats and rows for the nearest beach (she heaves to first if she is under way)'; }
  if (!fromSea) b.hidden = !back; else if (back) b.hidden = false; if (back) b.classList.add('ready');
  const s = $('lsail').querySelector('span'), t = toCall() ? 'To the ship' : 'Sail away'; if (s.textContent !== t) s.textContent = t; }

/* ---------- selection ---------- */
function clearSel() { sel = []; skSel = []; shipSel = false; }
function pickShip(add = false) { if (W.ship.sunk) return; if (helm) { pickHer(); return; } if (!add) { sel = []; skSel = []; } shipSel = true; shipAck(true); }
function toggleShot() { setShot(W.ship.ammo === 'round' ? 'grape' : 'round'); shipAck(); }
function shipAck(quiet = false) { const c = $('lshipcard'); if (c) { c.classList.remove('ack'); void c.offsetWidth; c.classList.add('ack'); } if (!quiet) blip(1); }
/** (at the helm) The boats' crews fall in as three parties, two boats to each, under the first one's leader. */
function muster() { const boats = [...new Set(W.units.filter(u => !u.team).map(u => u.boatIdx))].sort((a, b) => a - b), n = Math.min(3, boats.length);
  for (const u of W.units) if (!u.team) u.party = Math.floor(boats.indexOf(u.boatIdx) * n / boats.length);
  helm.parties = Array.from({ length: n }, (_, i) => { const us = W.units.filter(u => u.party === i && !u.team); return { i, us, men0: us.reduce((a, u) => a + u.n0, 0), name: crewShort(crewOf(us[0])).replace(/[’']s$/, ''), guns: us.some(u => u.type === 'bucc') }; }); }
const partyUnits = p => p.us.filter(fighting), allDeck = us => us.every(u => u.men.every(m => !m.alive || m.onShip && m.bPhase === 'deck'));
const partyOf = u => helm.parties[u.party], picked = () => helm.parties.find(p => p.us.some(u => sel.includes(u))) || null;
/** Where a party is: the middle of the most of it (or her deck). */
function partyAt(p) { const us = partyUnits(p); if (!us.length) return null; if (allDeck(us)) return { x: W.ship.x, z: W.ship.z, deck: true };
  const go = us.filter(u => !allDeck([u])), mx = go.map(u => u.cx).sort((a, b) => a - b)[go.length >> 1], mz = go.map(u => u.cz).sort((a, b) => a - b)[go.length >> 1], nr = go.filter(u => Math.hypot(u.cx - mx, u.cz - mz) < 60), k = nr.length ? nr : go;
  return { x: k.reduce((a, u) => a + u.cx, 0) / k.length, z: k.reduce((a, u) => a + u.cz, 0) / k.length }; }
function pickParty(p) { clearSelection(); skSel = []; sel = partyUnits(p); if (sel.length) ack(sel, true); }
function pick(u, add) { if (!live(u) || u.team) return; if (helm) { pickParty(partyOf(u)); return; } if (add) sel = sel.includes(u) ? sel.filter(o => o !== u) : [...sel, u]; else { sel = [u]; skSel = []; shipSel = false; } }
function pickSkiff(s, add) { if (add) skSel = skSel.includes(s) ? skSel.filter(o => o !== s) : [...skSel, s]; else { skSel = [s]; sel = []; shipSel = false; } }
function selectUnits(us, add) { if (add) sel = [...new Set([...sel, ...us])]; else { sel = [...us]; skSel = []; shipSel = false; } }
const selectable = () => sel.filter(u => fighting(u));
/** The skiffs the selection commands: the ones selected, and the ones the selected squads are sitting in. */
function ridesSel() { const r = skSel.filter(s => W.skiffs && W.skiffs.includes(s)); for (const u of selectable()) { const s = seatedIn(u); if (s && !r.includes(s)) r.push(s); } return r; }
const onDeck = u => u.men.some(m => m.alive && m.onShip && m.bPhase === 'deck');
const onFoot = () => selectable().filter(u => !seatedIn(u) && !onDeck(u));
/** Every squad on her deck (the selected ones, if any are selected) into the boats and away for the nearest beach to
 *  where she lies (the cove, from the chart). Under way, she heaves to first: the boats are hauled up alongside her. */
function boatsAway() { const sq = selectable().filter(onDeck), us = sq.length ? sq : W.units.filter(u => !u.team && fighting(u) && onDeck(u) && !u.off);
  if (!us.length) { say(`Nobody is left on the ${SN()}’s deck.`); return; }
  const S = W.ship, b = (fromSea && S && nearestBeach(S.x, S.z)) || LANDING;
  if (helm) { if (Math.hypot(b.x - S.x, b.z - S.z) > 420) { say('Too far out for the boats. Stand in closer to a beach first.', true); return; }
    if (S.sail) { fromSea.heave(); say('We take in sail, and the boats are hauled alongside.'); } }
  else   if (S && !S.sunk && S.spd > .4 && !S.target) { S.goal = null; S.legs = null; say(`The ${SN()} heaves to and the boats are hauled alongside.`); }
  ord.land(us, b.x, b.z); mark(b.x, b.z, 'row', us); ack(us); drawMarks(); }
function setGroup(n) { const us = selectable(), sk = [...skSel];
  for (let i = 1; i <= 9; i++) if (groups[i]) groups[i].us = groups[i].us.filter(u => !us.includes(u));   // a squad belongs to one group
  groups[n] = us.length || sk.length || shipSel ? { us, sk, ship: shipSel } : null;
  say(groups[n] ? `Group ${n}: ${us.length ? us.length + ' squad' + (us.length > 1 ? 's' : '') : ''}${sk.length ? (us.length ? ', ' : '') + sk.length + ' boat' + (sk.length > 1 ? 's' : '') : ''}${shipSel ? (us.length || sk.length ? ' and ' : '') + 'the ' + SN() : ''}` : `Group ${n} cleared`); }
function recallGroup(n, add) { const g = groups[n]; if (!g) return;
  const us = g.us.filter(u => fighting(u)), sk = g.sk.filter(s => W.skiffs && W.skiffs.includes(s)); if (!us.length && !sk.length && !(g.ship && !W.ship.sunk)) return;
  const now = performance.now(), twice = lastGroup.n === n && now - lastGroup.t < 400; lastGroup = { n, t: now };
  if (add) { sel = [...new Set([...sel, ...us])]; skSel = [...new Set([...skSel, ...sk])]; shipSel = shipSel || (g.ship && !W.ship.sunk); }
  else { sel = us; skSel = sk; shipSel = g.ship && !W.ship.sunk; }
  ack(us, true);
  if (twice) { const pts = [...us.filter(u => live(u)), ...sk.map(s => ({ cx: s.x, cz: s.z }))]; if (!pts.length && shipSel) pts.push({ cx: W.ship.x, cz: W.ship.z }); focus(pts); } }
const groupOf = u => { for (let i = 1; i <= 9; i++) if (groups[i] && groups[i].us.includes(u)) return i; return 0; };

/* ---------- orders ---------- */
function attackWith(t) { const us = onFoot(); if (!us.length || !live(t)) return; for (const u of us) { cancelEmbark(u); } for (const u of us) ord.attack(u, t, u.stance === 'rush' || (u.type === 'crew' && u.stance !== 'hold' && !holdOf(u))); flash(t.ban); }
function raidWith(b) { const us = onFoot(); if (!us.length || b.taken) return; 
  // (a party of three or four squads does not crowd into one house: two break in, the rest take those beside it)
  const more = helm && us.length > 2 && !b.pile ? BUILDINGS.filter(h => h !== b && h.loot && !h.taken && h.kind !== 'fort' && Math.hypot(h.x - b.x, h.z - b.z) < 60).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)) : [];
  us.forEach((u, i) => { cancelEmbark(u); ord.raid(u, i > 1 && more[i - 2] || b); }); flash(b.ban); }
function flash(el) { if (el) { el.classList.remove('targ'); void el.offsetWidth; el.classList.add('targ'); } }
/** A move order for squads on foot: the sim spreads several squads round the point; the route preview is drawn now. */
function moveSquads(us, x, z, opts) { if (!us.length) return;
  if (!opts.queue) for (const u of us) cancelEmbark(u);
  let pv = null; try { pv = ord.preview(us, x, z, opts); } catch (e) { pv = null; }
  ord.groupMove(us, x, z, opts);
  if (pv) preview = { t: performance.now(), list: pv, kind: opts.queue ? 'queue' : 'move' }; }
/** Row the skiffs to a point: several spread out a boat's length or two apart. False if none of them can go. */
function rowSkiffs(rides, x, z, opts) { let ok = false; rides.forEach((s, i) => { const a = i * 2.4, r = i ? 9 : 0; if (ord.skiffMove(s, x + Math.cos(a) * r, z + Math.sin(a) * r, opts) !== false) ok = true; }); return ok; }

/* ---------- pointer and keys ---------- */
let down = null, keys = {}, touches = new Map(), pinch = null;
function unitAt(px, py) {
  for (const u of W.units) { const b = u.ban; if (!b || !live(u) || b.style.display === 'none') continue; const r = b.getBoundingClientRect(); if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) return u; }
  let best = null, bd = 16 * 16;
  for (const u of W.units) { if (!live(u)) continue; for (const m of u.men) { if (!m.alive || m.indoors || m.aboard || m.ride) continue; const s = V.toScreen(m.x, (m.y ?? hAt(m.x, m.z)) + 1, m.z); if (!s) continue;
    const d = (s.x - px) ** 2 + (s.y - py) ** 2; if (d < bd) { bd = d; best = u; } } }
  return best; }
/** The skiff under a screen point: by the ground point, or within 22 px of its middle on screen. */
function skiffAtScreen(px, py, g) { if (!W.skiffs || !W.skiffs.length) return null; if (g) { const s = skiffAt(g.x, g.z); if (s) return s; }
  let best = null, bd = 22 * 22; for (const s of W.skiffs) { const q = V.toScreen(s.x, .6, s.z); if (!q) continue; const d = (q.x - px) ** 2 + (q.y - py) ** 2; if (d < bd) { bd = d; best = s; } } return best; }
function labelAt(px, py) { for (const h of [...BUILDINGS, ...W.piles]) { const el = h.ban; if (!el || h.taken || el.style.display === 'none') continue; const r = el.getBoundingClientRect(); if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) return h; } return null; }
function houseAt(px, py) { const b = V.buildingAt(px, py) || labelAt(px, py); return b && !b.taken ? b : W.piles.find(p => !p.taken && (() => { const s = V.toScreen(p.x, hAt(p.x, p.z) + .5, p.z); return s && Math.hypot(s.x - px, s.y - py) < 18; })()) || null; }
let edge = { x: -1, y: -1, ui: false, out: 0 }, mouse = { x: -1, y: -1, in: false }, lastClick = { t: 0, u: null };
const NONE = { kind: 'none' };
/** What a right-click here would do with what is selected (also the cursor shown over it). */
function intent(px, py) {
  const u = unitAt(px, py), g = V.groundAt(px, py), onShip = !W.ship.sunk && !u && V.shipAt(px, py);
  if (shipSel && !sel.length && !skSel.length) {
    if (u && u.team && live(u)) return { kind: inReach(u.cx, u.cz) ? 'bombard' : 'far', u, t: u };
    if (u) return { kind: 'select', u };
    const b = V.buildingAt(px, py); if (b) return { kind: inReach(b.x, b.z) ? 'bombard' : 'far', b, t: b };
    if (!g) return NONE;
    if (hAt(g.x, g.z) < -1.5) return { kind: 'sail', g };
    return { kind: inReach(g.x, g.z) ? 'bombard' : 'far', t: { x: g.x, z: g.z } }; }
  const sk = skiffAtScreen(px, py, g), rides = ridesSel(), foot = onFoot();
  if (!foot.length && !rides.length) { const deck = selectable().filter(onDeck);   // squads on the sloop's deck: into a boat, or into the boats and away for a shore
    if (deck.length && !(u && !u.team)) { if (sk) return { kind: 'embark', sk, deck }; if (g && !onShip && (water(g.x, g.z).kind !== 'dry' || coastD(g.x, g.z) < 25)) return { kind: 'land', g, deck }; }
    return u && !u.team ? { kind: 'select', u } : onShip ? { kind: 'ship' } : sk ? { kind: 'select', sk } : NONE; }
  if (onShip && rides.length) return { kind: 'board', rides };
  if (onShip && foot.length) return { kind: 'boats', g: LANDING };   // the ship: by way of the boats
  if (u && u.team && live(u) && foot.length) return { kind: 'attack', u };
  if (sk && foot.length && !rides.includes(sk)) return { kind: 'embark', sk };
  const b = foot.length ? houseAt(px, py) : null; if (b) return { kind: 'raid', b };
  if (!g) return NONE;
  const w = water(g.x, g.z), cd = coastD(g.x, g.z);
  if (rides.length && (w.kind !== 'dry' || cd < 10)) return { kind: 'row', g, rides, foot };
  if (!foot.length) return NONE;
  if (w.kind === 'deep') { if (cd > -8) pushAshore(g, 1.5); else return NONE; }   // just off the beach: to the water's edge
  if (Math.hypot(g.x - LANDING.x, g.z - LANDING.z) < 12) return { kind: 'boats', g };   // the landing itself: run for the boats (bank the plunder)
  return { kind: 'move', g };
}
/** Where she can lie and swing round to any heading with water under her whole length (so she is never left stopped
 *  where turning for the next order would put her bow or stern on the shoal): back from (x, z) toward her until it is. */
function roomy(x, z) { const S = W.ship, k = RS.L * .5, lim = RS.draught - .3;
  const one = (px, pz) => { if (hAt(px, pz) > lim - .3) return false; for (let a = 0; a < 16; a++) { const t = a * Math.PI / 8; if (hAt(px + Math.sin(t) * k, pz + Math.cos(t) * k) > lim) return false; } return true; };
  // she stops within eight metres of the goal, short of it: room to swing there too
  const ok = (px, pz) => { const d = Math.hypot(S.x - px, S.z - pz) || 1, e = Math.min(8, d) / d; return one(px, pz) && one(px + (S.x - px) * e, pz + (S.z - pz) * e); };
  let tx = x, tz = z; for (let i = 0; i < 60 && !ok(tx, tz); i++) { tx += (S.x - tx) * .08; tz += (S.z - tz) * .08; }
  return { x: tx, z: tz }; }
const inReach = (x, z) => Math.hypot(x - W.ship.x, z - W.ship.z) <= SHIP.range[W.ship.ammo];
/** Right-click (or the release of a right-drag, with face) at a screen point: give the order and draw it at once. */
function command(px, py, shift, face) {
  if (helm && hasSelection()) { shipsTo(px, py); return; }
  let it = intent(px, py); if (it.kind === 'boats' && face !== undefined) it = { kind: 'move', g: it.g };   // a facing drag at the landing is a plain move
  const us = onFoot(), opts = { queue: !!shift }; if (face !== undefined) opts.face = face;
  if (shipSel && !sel.length && !skSel.length) {
    if (it.kind === 'sail') { const r = roomy(it.g.x, it.g.z); ord.sail(r.x, r.z); const G = W.ship.goal; if (G) mark(G.x, G.z, 'sail', []); shipAck();
      if (!G || Math.hypot(G.x - it.g.x, G.z - it.g.z) > 10) say(`Too shallow for the ${SN()} there; she will stop short.`); }
    else if (it.kind === 'bombard' || it.kind === 'far') { ord.bombard(it.t); const p = targetPoint(it.t); if (p) mark(p.x, p.z, 'attack', []); if (it.t.ban) flash(it.t.ban); shipAck(); }
    drawMarks(); return; }
  let acked = us;
  if (it.kind === 'attack') { attackWith(it.u); mark(it.u.cx, it.u.cz, 'attack', us); }
  else if (it.kind === 'raid') { raidWith(it.b); mark(it.b.doorX, it.b.doorZ, 'raid', us); }
  else if (it.kind === 'embark') { if (it.deck) acked = it.deck; ord.embark(it.deck || us, it.sk); mark(it.sk.x, it.sk.z, 'embark', acked); }
  else if (it.kind === 'land') { acked = it.deck; ord.land(it.deck, it.g.x, it.g.z); mark(it.g.x, it.g.z, 'row', acked, face); }
  else if (it.kind === 'board') { let ok = false; for (const s of it.rides) if (ord.boardShip(s) !== false) ok = true; if (!ok) { say(`Not enough men in the boat to row her out to the ${SN()}.`, true); drawMarks(); return; } mark(W.ship.x, W.ship.z, 'board', []); acked = riders(it.rides); }
  else if (it.kind === 'row') { if (!rowSkiffs(it.rides, it.g.x, it.g.z, opts) && !it.foot.length) { say('The boat cannot go there, or has too few men in her to row.', true); drawMarks(); return; } mark(it.g.x, it.g.z, 'row', [], face);
    acked = riders(it.rides); if (it.foot.length && water(it.g.x, it.g.z).kind !== 'deep') { moveSquads(it.foot, it.g.x, it.g.z, opts); acked = acked.concat(it.foot); } }
  else if (it.kind === 'boats') { orderToShip(us); mark(LANDING.x, LANDING.z, 'boats', us); }
  else if (it.kind === 'move') { moveSquads(us, it.g.x, it.g.z, opts); mark(it.g.x, it.g.z, shift ? 'queue' : 'move', us, face); }
  else return;
  ack(acked); drawMarks();   // the ring and the route in this very frame
}
const riders = rides => selectable().filter(u => rides.includes(seatedIn(u)));
/** Left-click: select what is under the pointer, or let go of the selection on open ground. */
function leftClick(px, py, shift) {
  const u = unitAt(px, py);
  if (u && !u.team) { const now = performance.now();
    if (now - lastClick.t < 320 && lastClick.u === u) selectUnits(W.units.filter(o => !o.team && o.type === u.type && fighting(o) && inView(o)), shift);   // double-click: all of its kind in view
    else pick(u, shift); lastClick = { t: now, u }; return; }
  if (!u && !W.ship.sunk && V.shipAt(px, py)) { pickShip(shift); return; }
  const sk = skiffAtScreen(px, py, V.groundAt(px, py)); if (sk && !u) { pickSkiff(sk, shift); return; }
  if (!shift) clearSel(); }
const inView = o => { const s = V.toScreen(o.cx, hAt(o.cx, o.cz), o.cz); return s && s.x >= 0 && s.y >= 0 && s.x <= innerWidth && s.y <= innerHeight; };
/** World heading (atan2(dx, dz), as the sim's u.face and m.yaw) of a drag from screen point a to b, on the ground. */
function dragHeading(g0, px, py) { const g1 = V.groundAt(px, py); if (!g0 || !g1) return null; const dx = g1.x - g0.x, dz = g1.z - g0.z; if (dx * dx + dz * dz < .25) return null; return Math.atan2(dx, dz); }
function bindInput() {
  const canvas = document.getElementById('c');
  canvas.addEventListener('contextmenu', e => { if (active()) e.preventDefault(); });
  canvas.addEventListener('pointerdown', e => { if (!active()) return; audio();
    if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now()}); if (touches.size === 2) pinch = pinchState(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events have no live pointer */ }
    const b = helm && e.button === 0 ? 'hold' : e.altKey && (e.button === 0 || e.button === 1) ? 'turn' : e.button === 0 ? 'left' : e.button === 1 ? 'pan' : e.button === 2 ? 'right' : null; if (!b) return;
    down = { b, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, shift: e.shiftKey, moved: false };
    if (b === 'right') { down.orders = helm && hasSelection() || onFoot().length > 0 || ridesSel().length > 0 || shipSel || selectable().some(onDeck); if (down.orders) down.g0 = V.groundAt(e.clientX, e.clientY); } });
  canvas.addEventListener('pointermove', e => { if (!active()) return; mouse = { x: e.clientX, y: e.clientY, in: true };
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
      if (helm) { if (touches.size === 1) { if (t.held || Math.hypot(t.x - t.x0, t.y - t.y0) > 8) { t.held = true; helm.fly = null; swing(dx, dy); } }
        else if (pinch) { const p = pinchState(); if (pinch.pan || Math.hypot(p.x - pinch.x0, p.y - pinch.y0) > 14) { panBy(p.x - pinch.x, p.y - pinch.y); p.pan = true; } p.x0 = pinch.x0; p.y0 = pinch.y0; zoomBy(pinch.d / p.d); pinch = p; for (const q of touches.values()) q.held = true; } return; }
      if (touches.size === 1) panBy(dx, dy); else if (pinch) { const p = pinchState(); cam.radius = clamp(cam.radius * pinch.d / p.d, cam.lowerRadiusLimit, cam.upperRadiusLimit); cam.alpha += p.a - pinch.a; pinch = p; } return; }
    if (!down && helm) { helmHover(e.clientX, e.clientY); return; }
    if (!down) { const it = intent(e.clientX, e.clientY); hover = it.u || null; hoverB = it.b || null; hoverSk = it.sk || null; canvas.style.cursor = CURSOR[it.kind] || 'default'; return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y, mx = e.clientX - down.lx, my = e.clientY - down.ly; down.lx = e.clientX; down.ly = e.clientY;
    if (Math.hypot(dx, dy) > 8) down.moved = true;
    if (down.b === 'hold') { if (down.moved) { helm.fly = null; swing(mx, my); canvas.style.cursor = 'grabbing'; } return; }
    if (down.b === 'turn') { cam.alpha -= mx * .005; cam.beta = clamp(cam.beta - my * .004, cam.lowerBetaLimit, cam.upperBetaLimit); return; }
    if (down.b === 'pan' || (down.b === 'right' && !down.orders)) { if (down.moved) { panBy(mx, my); canvas.style.cursor = 'grabbing'; } return; }   // drag the map
    if (down.b === 'right' && down.moved && down.g0 && !(shipSel && !sel.length && !skSel.length)) {   // drag out the facing
      const h = dragHeading(down.g0, e.clientX, e.clientY), g1 = h === null ? null : V.groundAt(e.clientX, e.clientY);
      dragFace = h === null ? null : { x: down.g0.x, z: down.g0.z, face: h, len: clamp(Math.hypot(g1.x - down.g0.x, g1.z - down.g0.z), 6, 40) }; drawMarks(); return; }
    if (down.b === 'left' && down.moved) { const bx = $('lbox'); bx.hidden = false; Object.assign(bx.style, { left: Math.min(down.x, e.clientX) + 'px', top: Math.min(down.y, e.clientY) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); } });
  canvas.addEventListener('pointerleave', () => { mouse.in = false; });
  // (at the helm) the screen edge: over the log and the gauges too, but not on a button; and for a moment after the mouse has run off the edge of the page
  addEventListener('pointermove', e => { if (helm && e.pointerType !== 'touch') edge = { x: e.clientX, y: e.clientY, ui: !!e.target.closest?.('button,input,select,#lrow,#ldrawer'), out: 0 }; });
  document.documentElement.addEventListener('pointerleave', e => { if (helm && e.pointerType !== 'touch') edge = { x: clamp(e.clientX, 0, innerWidth - 1), y: clamp(e.clientY, 0, innerHeight - 1), ui: edge.ui, out: performance.now() }; });
  const up = e => { if (!active()) return;
    if (e.pointerType === 'touch') { const t = touches.get(e.pointerId); touches.delete(e.pointerId); pinch = null;
      if (t && !t.held && Math.hypot(t.x - t.x0, t.y - t.y0) < 10 && performance.now() - t.t < 400) tap(e.clientX, e.clientY); return; }
    if (!down) return; const d = down; down = null; $('lbox').hidden = true;
    if (d.b === 'hold') { if (!d.moved) click(e.clientX, e.clientY, d.shift || e.shiftKey); }
    else if (d.b === 'left') { if (d.moved) boxSelect(d.x, d.y, e.clientX, e.clientY, d.shift || e.shiftKey); else {
      const metrics = import.meta.env.DEV && window.__bench, started = metrics && performance.now();
      leftClick(e.clientX, e.clientY, d.shift || e.shiftKey);
      if (metrics) metrics.pick(performance.now() - started);
    } }
    else if (d.b === 'right' && d.orders) {
      const face = d.moved && d.g0 ? dragHeading(d.g0, e.clientX, e.clientY) : null; markLen = dragFace ? dragFace.len : 9; dragFace = null;
      if (face !== null) command(d.x, d.y, d.shift || e.shiftKey, face); else command(e.clientX, e.clientY, d.shift || e.shiftKey); }
    canvas.style.cursor = 'default'; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  // the wheel zooms; a sideways two-finger swipe on a trackpad (or a tilting wheel) turns the camera round
  canvas.addEventListener('wheel', e => { if (!active()) return; e.preventDefault();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) { cam.alpha += clamp(e.deltaX * (e.deltaMode ? 16 : 1), -120, 120) * .004; return; }
    if (helm) { zoomBy(1 + Math.sign(e.deltaY) * Math.min(.25, Math.abs(e.deltaY) * .0012)); return; }
    cam.radius = clamp(cam.radius * (1 + Math.sign(e.deltaY) * Math.min(.25, Math.abs(e.deltaY) * .0012)), cam.lowerRadiusLimit, cam.upperRadiusLimit); }, { passive: false });
  addEventListener('keydown', e => { if (!active() || e.target.tagName === 'INPUT') return; keys[e.code] = true; const k = e.code, ctrl = e.ctrlKey || e.metaKey;
    if (['Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) e.preventDefault();
    if (ctrl && /^(Digit|Numpad)[1-9]$/.test(k)) e.preventDefault();   // Ctrl+1-9 is ours, not the browser's tabs
    if (e.repeat) return;
    if (helm) { if (k === 'Space') setPause(!paused); else if (k === 'Escape') { clearSel(); clearSelection(); helm.her = false; } else if (k === 'KeyV') { if (helm.on === 'her') toTown(); else toHer(); } else if (k === 'KeyN') $('lland').hidden || $('lland').click(); else if (k === 'KeyH') $('lhelpb').click(); return; }   // (the rest are the ship's: game/input.ts)
    const us = selectable();
    if (/^(Digit|Numpad)[1-9]$/.test(k)) { const n = +k.slice(-1); if (ctrl) setGroup(n); else recallGroup(n, e.shiftKey); }
    else if (k === 'Space') setPause(!paused); else if (k === 'KeyT') setSlow(!slow);
    else if (k === 'Escape') clearSel();
    else if (k === 'Digit0' || k === 'Numpad0') pickShip(e.shiftKey);
    else if (k === 'KeyG') toggleShot();
    else if (shipSel && !us.length && (k === 'KeyH' || k === 'KeyS' || k === 'KeyX')) { ceaseFire(); W.ship.goal = null; shipAck(); }
    else if (k === 'KeyA' && ctrl) { e.preventDefault(); shipSel = false; skSel = []; sel = W.units.filter(u => !u.team && fighting(u)); }
    else if (k === 'KeyS' || k === 'KeyX' || k === 'Backspace') { if (us.length) { for (const u of us) cancelEmbark(u); ord.stop(us); } preview = null; ack(us); drawMarks(); }
    else if (k === 'KeyH') { const on = !us.every(holdOf); if (us.length) { ord.hold(us, on); for (const u of us) u.card && u.card.classList.toggle('hold', holdOf(u)); } ack(us); }
    else if (k === 'KeyR') { const on = !us.every(u => u.stance === 'rush'); for (const u of us) setStance(u, on ? 'rush' : 'loose'); ack(us); }
    else if (k === 'KeyL') back ? boatBack() : boatsAway();
    else if (k === 'KeyB') toShip(onFoot());
    else if (k === 'KeyF') { follow = !follow; if (follow) focus(us); }
    else if (k === 'KeyV') { fightCam = !fightCam; say(fightCam ? 'Fight camera: over the nearest fight (V to leave)' : 'Fight camera off'); if (!fightCam) { cam.beta = Math.min(cam.beta, 1.05); } }
    else if (k === 'KeyC') { const t = hover && hover.team ? hover : null, f = onFoot();
      for (const u of f) { const e2 = t || nearestFoe(u); if (e2) { cancelEmbark(u); ord.attack(u, e2, true); } } if (t) { flash(t.ban); mark(t.cx, t.cz, 'attack', f); drawMarks(); } ack(f); } });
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
Object.assign(CURSOR, { queue: CURSOR.move, embark: CURSOR.boats, row: CURSOR.sail, land: CURSOR.sail,
  board: CUR(`<path d='M10 29V5M22 29V5M10 9h12M10 15h12M10 21h12M10 27h12' stroke='#000' stroke-width='4' opacity='.5'/><path d='M10 29V5M22 29V5M10 9h12M10 15h12M10 21h12M10 27h12' stroke='#8fd0f0' stroke-width='2.2'/>`) });
const MARK_COL = { move: '#9fe08a', queue: '#c8e88a', attack: '#ff6a50', raid: '#f2d06a', boats: '#8fd0f0', sail: '#8fd0f0', row: '#8fd0f0', embark: '#8fd0f0', board: '#8fd0f0' };
let marks = [], preview = null, dragFace = null;
/** A ring where the order points (an arrow for the facing), and a line from each squad to it, fading over a second. */
let markLen = 9;
function mark(x, z, kind, us, face) { marks.push({ x, z, kind, t: performance.now(), us: [...us], face, len: markLen }); markLen = 9; if (marks.length > 8) marks.shift(); }
let ackT = 0;
/** "Aye!" over the squads that took the order, and a short call. */
function ack(us, quiet = false) { if (!us.length) return;
  for (const u of us) { const b = u.ban; if (!b) continue; b.classList.remove('ack'); void b.offsetWidth; b.classList.add('ack'); }
  const now = performance.now(); if (quiet || now - ackT < 120) return; ackT = now; blip(us.length); }
function blip(n) { const a = actxNow(); if (!a) return; const t = a.currentTime;
  for (const [f, dt] of [[520, 0], [700, .07]]) { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(.06, t + dt + .01); g.gain.exponentialRampToValueAtTime(.001, t + dt + .12); o.connect(g); g.connect(a.destination); o.start(t + dt); o.stop(t + dt + .15); } }
const gy = (x, z) => Math.max(0, hAt(x, z)) + .25;
const P = q => q.x.toFixed(1) + ',' + q.y.toFixed(1);
/** A world polyline as an SVG points list (split where it goes off screen). */
function polyPts(pts, x0, z0) { let s = ''; if (x0 !== undefined) { const q = V.toScreen(x0, gy(x0, z0), z0); if (q) s += P(q) + ' '; }
  for (const p of pts) { const q = V.toScreen(p.x, gy(p.x, p.z), p.z); if (q) s += P(q) + ' '; } return s; }
/** An arrow on the ground from (x, z) along heading face, len metres. */
function arrow(x, z, face, len, c, op) { const sx = Math.sin(face), sz = Math.cos(face), a = V.toScreen(x, gy(x, z), z), b = V.toScreen(x + sx * len, gy(x + sx * len, z + sz * len), z + sz * len); if (!a || !b) return '';
  const hl = Math.min(3.5, Math.max(2, len * .25)), hw = hl * .65, bx = x + sx * (len - hl), bz = z + sz * (len - hl), l = V.toScreen(bx + sz * hw, gy(bx, bz), bz - sx * hw), r = V.toScreen(bx - sz * hw, gy(bx, bz), bz + sx * hw);
  return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#000" stroke-width="5" opacity="${op * .35}"/><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${c}" stroke-width="2.5" opacity="${op}"/>` +
    (l && r ? `<path d="M${P(l)} L${P(b)} L${P(r)}" stroke="${c}" stroke-width="2.5" fill="none" opacity="${op}"/>` : ''); }
function ring(x, z, r, c, op, w = 2) { const q = V.toScreen(x, gy(x, z), z); if (!q) return ''; const k = clamp(110 / (q.d || 110), .6, 3);
  return `<ellipse cx="${q.x}" cy="${q.y}" rx="${r * k}" ry="${r * k * .45}" stroke="${c}" stroke-width="${w}" fill="none" opacity="${op}"/>`; }
export function drawMarks() { const svgEl = $('lmarks'); if (!svgEl) return; const now = performance.now(); marks = marks.filter(m => now - m.t < 1100);
  let html = '';
  // the route each squad will take (previewMove), drawn the moment the order is given, then fading
  if (preview) { const k = (now - preview.t) / 1600; if (k >= 1) preview = null; else { const c = MARK_COL[preview.kind] || MARK_COL.move, op = (1 - k) * .85;
    for (const p of preview.list) { if (!p || !p.path || !live(p.u)) continue; const pts = polyPts(p.path);
      if (pts) html += `<polyline points="${pts}" fill="none" stroke="#000" stroke-width="4" opacity="${op * .3}"/><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="6 5" opacity="${op}"/>`;
      if (p.slots) for (const s of p.slots) { if (!s) continue; const q = V.toScreen(s.x, gy(s.x, s.z), s.z); if (q) html += `<circle cx="${q.x}" cy="${q.y}" r="2.6" fill="${c}" opacity="${op}"/>`; } } } }
  // the queued waypoints of the selected squads (and of everyone while Shift is held)
  const showAll = keys.ShiftLeft || keys.ShiftRight;
  for (const u of sel) { if (!live(u)) continue; const q = u.orders || [], d = u.dest; if (!q.length && !(showAll && d)) continue;
    const pts = [], ends = [], c = MARK_COL.queue;
    if (d) { if (u.way && u.way.length) for (const w of u.way) pts.push(w); pts.push(d); ends.push(d); }
    for (const o of q) { if (o.path && o.path.length) for (const w of o.path) pts.push(w); pts.push(o); ends.push(o); }
    html += `<polyline points="${polyPts(pts, u.cx, u.cz)}" fill="none" stroke="${c}" stroke-width="1.6" stroke-dasharray="3 5" opacity=".75"/>`;
    for (const p of ends) { const s = V.toScreen(p.x, gy(p.x, p.z), p.z); if (!s) continue;
      html += `<path d="M${s.x} ${s.y - 5}l5 5-5 5-5-5z" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="1.4" opacity=".9"/>`; if (p.face !== undefined && p.face !== null) html += arrow(p.x, p.z, p.face, 6, c, .7); } }
  if (helm) { const pk = picked(); for (const p of helm.parties) { const on = p === pk; if (!on && p !== hoverP) continue; const us = partyUnits(p).filter(u => !allDeck([u])); for (const u of us) html += ring(u.cx, u.cz, 13, on ? '#e6c25a' : '#cfe8ff', on ? .9 : .7, on ? 2.4 : 2); } }
  // the selected boats
  if (W.skiffs) for (const s of W.skiffs) { const on = skSel.includes(s); if (!on && hoverSk !== s) continue; html += ring(s.x, s.z, 9, on ? '#e6c25a' : '#8fd0f0', on ? .95 : .6, on ? 2.2 : 1.4);
    if (on && s.goal) { const pts = polyPts(s.way && s.way.length ? s.way : [s.goal], s.x, s.z); if (pts) html += `<polyline points="${pts}" fill="none" stroke="#8fd0f0" stroke-width="1.5" stroke-dasharray="4 5" opacity=".7"/>`; } }
  // order rings
  for (const m of marks) { const k = (now - m.t) / 1100, c = MARK_COL[m.kind], p = V.toScreen(m.x, gy(m.x, m.z), m.z); if (!p) continue;
    const r = 6 + 22 * Math.min(1, k * 2.5), op = 1 - k;
    if (k < .7 && !preview) for (const u of m.us) { if (!live(u)) continue; const q = V.toScreen(u.cx, hAt(u.cx, u.cz) + .5, u.cz); if (q) html += `<line x1="${q.x}" y1="${q.y}" x2="${p.x}" y2="${p.y}" stroke="${c}" stroke-width="1.5" stroke-dasharray="5 5" opacity="${(.7 - k) * 1.2}"/>`; }
    html += `<ellipse cx="${p.x}" cy="${p.y}" rx="${r}" ry="${r * .45}" stroke="${c}" stroke-width="2.5" fill="none" opacity="${op}"/><ellipse cx="${p.x}" cy="${p.y}" rx="4" ry="2" fill="${c}" opacity="${op}"/>`;
    if (m.face !== undefined && m.face !== null) html += arrow(m.x, m.z, m.face, m.len || 9, c, op); }
  // a right-drag in progress: where they will stand and which way they will look
  if (dragFace) { html += ring(dragFace.x, dragFace.z, 8, MARK_COL.move, .9, 2.5) + arrow(dragFace.x, dragFace.z, dragFace.face, dragFace.len, MARK_COL.move, .95); }
  // the sloop: her reach on the ground while she is selected, and what she is firing at
  const S = W.ship;
  if (S && shipSel) { const R = SHIP.range[S.ammo], pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.2832, x = S.x + Math.cos(a) * R, z = S.z + Math.sin(a) * R, q = V.toScreen(x, Math.max(0, hAt(x, z)) + .3, z); if (q) pts.push(q.x.toFixed(0) + ',' + q.y.toFixed(0)); else pts.push(''); }
    html += `<polyline points="${pts.filter(Boolean).join(' ')}" fill="none" stroke="${S.ammo === 'grape' ? '#ffb86b' : '#ff8a3c'}" stroke-width="1.5" stroke-dasharray="8 6" opacity=".7"/>`; }
  const tp = S && targetPoint(S.target); if (tp) { const q = V.toScreen(tp.x, Math.max(0, hAt(tp.x, tp.z)) + .5, tp.z), o = V.toScreen(S.x, 3, S.z);
    if (q) { html += `<circle cx="${q.x}" cy="${q.y}" r="11" stroke="#ff8a3c" stroke-width="2" fill="none" opacity=".85"/><path d="M${q.x - 16} ${q.y}h8M${q.x + 8} ${q.y}h8M${q.x} ${q.y - 16}v8M${q.x} ${q.y + 8}v8" stroke="#ff8a3c" stroke-width="2" opacity=".85"/>`;
      if (shipSel && o) html += `<line x1="${o.x}" y1="${o.y}" x2="${q.x}" y2="${q.y}" stroke="#ff8a3c" stroke-width="1" stroke-dasharray="3 6" opacity=".55"/>`; } }
  if (html !== lastMarks) { svgEl.innerHTML = html; lastMarks = html; } }
let lastMarks = null;
/** A house or a pile of plunder: its banner over it while it is worth showing. */
function houseBanner(h, anyFoot) { const b = h.ban; if (!b) return;
  if (h.taken) { if (b.style.display !== 'none') b.style.display = 'none'; return; }
  const top = hAt(h.x, h.z) + (h.h ? h.h + (h.kind === 'fort' ? 3 : Math.min(h.w, h.d) * .35) + (h.kind === 'church' ? 12 : 0) + 2 : 2), s = V.toScreen(h.x, top, h.z);
  const worth = h.kind === 'fort' || h.loot >= 1000 || h.pile, want = worth || hoverB === h || (h.prog || 0) > 0 || (anyFoot && s && s.d < (helm ? 130 : 380));   // small houses only when there are squads to send
  if (!s || s.d > (fromSea ? 430 : 700) || !want) { if (b.style.display !== 'none') b.style.display = 'none'; return; }
  const k = clamp(1.1 - s.d / 900, .65, 1); b.style.display = ''; b.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${k})`;
  b.classList.toggle('hov', hoverB === h); b.classList.toggle('busy', (h.prog || 0) > 0);
  if (h.loot0 !== undefined && h.banLoot !== h.loot) { h.banLoot = h.loot; b.querySelector('.v').textContent = fmt(h.loot); }
  if (!h.banBar) h.banBar = b.querySelector('s'); h.banBar.style.width = ((h.prog || 0) * 100) + '%'; }
const active = () => !!root && root.childElementCount > 0 && document.body.classList.contains('on-land');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function boxSelect(x0, y0, x1, y1, add) { const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  const inBox = (x, y, z) => { const s = V.toScreen(x, y, z); return s && s.x >= a && s.x <= b && s.y >= c && s.y <= d; };
  const got = W.units.filter(u => !u.team && fighting(u) && u.men.some(m => m.alive && !m.indoors && !m.aboard && inBox(m.x, (m.y ?? hAt(m.x, m.z)) + 1, m.z)));
  const sks = got.length ? [] : (W.skiffs || []).filter(s => inBox(s.x, .6, s.z));   // squads first; the boats only when the box holds no men
  if (add) { sel = [...new Set([...sel, ...got])]; skSel = [...new Set([...skSel, ...sks])]; }
  else if (got.length || sks.length) { sel = got; skSel = sks; shipSel = false; }
  else clearSel(); }
function tap(x, y) { if (helm) { click(x, y, false, true); return; } const it = intent(x, y);
  if (it.kind === 'select' || it.kind === 'ship' || it.kind === 'none') leftClick(x, y, false); else command(x, y, false); }
function pinchState() { const [a, b] = [...touches.values()]; const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; return { x, y, x0: x, y0: y, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * .5 }; }
function nearestFoe(u) { let best = null, bd = 1e9; for (const o of W.units) if (o.team !== u.team && fighting(o)) { const d = Math.hypot(o.cx - u.cx, o.cz - u.cz); if (d < bd) { bd = d; best = o; } } return best; }

/* ---------- at the helm: the view, and one click to an order ---------- */
const HELM_HELP = () => `<b>Your ship</b>, while she is picked (gold ring): <kbd>A</kbd><kbd>D</kbd> helm · <kbd>W</kbd><kbd>S</kbd> sail · <kbd>Q</kbd> shot · <kbd>J</kbd><kbd>L</kbd> fire port / starboard · <kbd>R</kbd><kbd>F</kbd> elevation · <kbd>G</kbd> aim guide<br>
  With anything else picked, or nothing, she keeps firing on what you last fired on, and heaves to for it<br>
  <b>Landing</b>: stand in close to a beach and lower the boats (<kbd>N</kbd>), or pick a party and click the beach it is to land on<br>
  <b>Your parties</b>: click an icon in the row below, or the men themselves, then click where to go, an enemy to attack or a house to break into · <kbd>Esc</kbd> lets go<br>
  <b>Getting away</b>: the plunder counts only once it is on your deck. <b>To the ship</b> brings everyone off, or click your ship with a party picked; the boats load, row out and climb aboard by themselves. Soldiers keep coming, and one company in each lot goes for your boats<br>
  <b>In the streets</b>: walls stop shot, and men hit from behind break sooner. Take the great church and soldiers come slower. Take a fort and leave a crew at its gate, and its guns are yours<br>
  <b>The view</b> is free: push the mouse against the edge of the screen (or arrow keys; <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> too while your ship is not picked, <kbd>Q</kbd><kbd>E</kbd> to turn) · hold the button down and drag to swivel on the spot · scroll to close in or draw back · double-click an icon, or any spot, to jump there · <b>Town</b> to watch your shot come in · <kbd>V</kbd> between your ship and the town · <kbd>Space</kbd> pause`;
/** Where a thing is now (null: nowhere to be seen). helm.her: your ship is the thing picked, and the keys are hers; helm.on: the view goes along with her ('her') or lies free (null); helm.fly: what it is on its way to. */
function whereIs(o) { if (o?.place) return o; if (o === 'her') return W.ship.sunk ? null : { x: W.ship.x, z: W.ship.z, ship: true }; if (o?.us) return partyAt(o); if (!o || o.gone) return null; const q = fromSea.toMap(o.x, o.z); return { x: q.x, z: q.z, ship: true }; }
/** Take the view to it. It goes along with your own ship only; over anything else it stops, and stays where it is. Each kind of thing keeps the distance you last looked at it from. */
function goTo(o) { const q = whereIs(o); if (!q) return; if (helm.kind) helm.far[helm.kind] = cam.radius; const k = helm.kind = q.deck ? 'ship' : kindOf(o), her = o === 'her' || q.deck; helm.on = her ? 'her' : null; helm.fly = her ? null : { o, t: 2.5 }; helm.at = { x: q.x, z: q.z }; helm.glide = 1.6; helm.turn = null;
  helm.want = clamp(helm.far[k] ?? ({ party: 130, place: 210 }[k] ?? Math.min(cam.radius, 260)), cam.lowerRadiusLimit, cam.upperRadiusLimit); }
const kindOf = o => o?.place ? 'place' : o?.us ? 'party' : 'ship', pickHer = () => { clearSel(); clearSelection(); if (!W.ship.sunk) { if (!helm.her) blip(1); helm.her = true; } }, toHer = () => { pickHer(); goTo('her'); };
/** The view let go where it is. */
const letGo = () => { if (helm.kind) helm.far[helm.kind] = cam.radius; helm.on = helm.fly = helm.want = helm.turn = helm.kind = null; };
/** Over what your guns are laid on ashore (or the middle of the town), from the land behind it, so that your ship is seen beyond, firing. */
function toTown() { const a = V.gunnery.aimed(), q = a || PLAZA; const S = W.ship, d = Math.hypot(S.x - q.x, S.z - q.z) || 1, k = Math.min(90, d * .36) / d;   // (between the two, nearer the town)
  helm.her = false; goTo({ place: true, x: q.x + (S.x - q.x) * k, z: q.z + (S.z - q.z) * k }); helm.want = clamp(150 + d * .4, 200, 340); helm.turn = { a: Math.atan2(q.z - S.z, q.x - S.x) + .3, b: cam.upperBetaLimit - .02 }; }
/** A drag of (dx, dy) pixels swings the view round the middle of the picture; the wheel or a pinch closes in on it. */
function swing(dx, dy) { helm.turn = null; cam.alpha -= dx * .006; cam.beta = clamp(cam.beta - dy * .005, cam.lowerBetaLimit, cam.upperBetaLimit); }
function zoomBy(k) { helm.want = null; cam.radius = clamp(cam.radius * k, cam.lowerRadiusLimit, cam.upperRadiusLimit); }
/** Every frame at the helm: with what it goes with, and level with it. */
function holdView(dt) { const q = helm.on && whereIs(helm.on); if (helm.on && !q) helm.on = null;
  if (q) { const a = helm.at || (helm.at = { x: q.x, z: q.z }), dx = q.x - a.x, dz = q.z - a.z; helm.at = { x: q.x, z: q.z }; if (q.ship && Math.hypot(dx, dz) < 6) { cam.target.x += dx; cam.target.z += dz; }
    const k = Math.min(1, dt * (helm.glide > 0 ? 4 : 2.2)); cam.target.x += (q.x - cam.target.x) * k; cam.target.z += (q.z - cam.target.z) * k; }
  if (helm.turn) { const T = helm.turn, d = Math.atan2(Math.sin(T.a - cam.alpha), Math.cos(T.a - cam.alpha)), k = Math.min(1, dt * 3); cam.alpha += d * k; cam.beta += (T.b - cam.beta) * k; if (Math.abs(d) < .01) helm.turn = null; }
  helm.glide = Math.max(0, (helm.glide || 0) - dt); if (helm.want) { cam.radius += (helm.want - cam.radius) * Math.min(1, dt * 3.5); if (Math.abs(helm.want - cam.radius) < 1) helm.want = null; }
  const F = helm.fly; if (F) { const o = whereIs(F.o), k = Math.min(1, dt * 4); F.t -= dt; if (o) { cam.target.x += (o.x - cam.target.x) * k; cam.target.z += (o.z - cam.target.z) * k; } if (!o || F.t < 0 || Math.hypot(o.x - cam.target.x, o.z - cam.target.z) < 1.5) helm.fly = null; }
  const y = q ? 7 * Math.max(1, Math.pow(SHIP.L / 17.4, .9)) : Math.max(0, hAt(cam.target.x, cam.target.z)) + 2; cam.target.y += (y - cam.target.y) * Math.min(1, dt * (helm.glide > 0 ? 3 : 1.2)); }

/* ---------- the row of icons ---------- */
function icon(key, cls, ic, name, title, click) { const b = document.createElement('button'); b.type = 'button'; b.className = 'lic ' + cls; b.title = title;
  b.innerHTML = `<span class="ic">${svg(ic)}</span><b>${name}</b><i><s></s></i><em></em><span class="st"></span>`; b.addEventListener('click', click);
  $('lrow').append(b); const o = { b, bar: b.querySelector('s'), em: b.querySelector('em'), st: b.querySelector('.st') }; helm.icons.set(key, o); return o; }
/** A click on an icon picks the thing and leaves the view alone; twice, and the view flies to it. A second, later click lets it go. */
function twice(key) { const now = performance.now(), L = helm.press, y = !!L && L.key === key && now - L.t < 420; helm.press = y ? null : { key, t: now }; return y; }
function buildRow() { $('lrow').innerHTML = ''; helm.icons.clear(); document.body.classList.toggle('many', allies().length > 2);
  icon('her', 'her', 'ship', 'My ship', 'Your ship. Click: the keys are hers again. Twice: the view goes back to her too (V)', () => { if (twice('her')) toHer(); else pickHer(); });
  icon('town', 'town', 'church', 'Town', 'Watch the town from the land side, where your guns are laid, with your ship beyond (V)', toTown);
  for (const p of helm.parties) icon(p, 'party', p.guns ? 'longgun' : 'cutlass', p.name, `${p.name}’s party, ${p.men0} men${p.guns ? ', buccaneers with long guns among them' : ''}. Click: pick them. Twice: go to them`, () => { if (twice(p)) { pickParty(p); goTo(p); } else if (picked() === p) clearSel(); else pickParty(p); });
  for (const s of allies()) icon(s, 'ally', 'ship', (s.Name || '').replace(/^The /, ''), `${s.Name}. Click: pick her, then click the sea or an enemy ship. Twice: go to her`, () => { const two = twice(s); if (!two && isPicked(s)) { clearSelection(); return; } if (!isPicked(s)) { clearSel(); clearSelection(); clickAlly(s); } if (two) goTo(s); }); }
const HER_STATE = [['rout', u => u.state === 'rout'], ['melee', u => u.melee.size], ['waver', u => u.state === 'waver'], ['fire', u => u.fireTgt && W.alarm], ['boat', u => u.men.some(m => m.alive && m.ride)], ['coin', u => u.task && u.task.b], ['run', u => u.goal && u.speed > .3]];
function drawRow() { const pk = picked();
  for (const [k, o] of helm.icons) { const cl = o.b.classList; let bar = 1, n = '', st = '', out = false;
    if (k === 'her') { bar = W.ship.hull / 100; out = W.ship.sunk; st = V.gunnery.mate ? 'fire' : ''; cl.toggle('sel', helm.her); } else if (k === 'town') continue; else if (k.us) { const us = partyUnits(k), men = us.reduce((a, u) => a + u.n, 0); bar = men / k.men0; n = String(men); out = !us.length; cl.toggle('sel', pk === k); cl.toggle('hurt', us.some(u => W.t - u.lastLoss < 1.6)); cl.toggle('loot', us.some(u => u.loot > 0));
      if (!out) st = allDeck(us) ? 'ship' : (HER_STATE.find(([, f]) => us.some(f)) || [''])[0]; }
    else { bar = k.hull / 100; out = k.gone || k.sinking || k.struck; cl.toggle('sel', isPicked(k)); }
    cl.toggle('on', helm.on === k); cl.toggle('out', !!out); o.b.disabled = !!out; const w = Math.round(clamp(bar, 0, 1) * 100) + '%'; if (o.bar.style.width !== w) o.bar.style.width = w; if (o.em.textContent !== n) o.em.textContent = n; if (o.st.dataset.v !== st) { o.st.dataset.v = st; o.st.innerHTML = st ? svg(st) : ''; } } }

/* ---------- clicks on the map ---------- */
/** What a click here takes: generous, since the men are small. own: a party of yours may be picked by it. */
function manAt(px, py, own) { let best = null, bd = 1e9;
  for (const u of W.units) { if (!live(u) || !u.team && (!own || onDeck(u))) continue; const b = u.ban, c = b && b.style.display !== 'none' && b.getBoundingClientRect(); if (c && px > c.left - 8 && px < c.right + 8 && py > c.top - 8 && py < c.bottom + 8) return u;
    for (const m of u.men) { if (!m.alive || m.indoors || m.aboard) continue; const s = V.toScreen(m.x, (m.y ?? hAt(m.x, m.z)) + 1, m.z); if (!s) continue; const d = Math.hypot(s.x - px, s.y - py); if (d < (u.team ? 30 : 44) && d < bd) { bd = d; best = u; } } }
  return best; }
let hoverP = null;
function helmHover(px, py) { const pk = picked(), u = manAt(px, py, true); hoverP = u && !u.team && partyOf(u) !== pk ? partyOf(u) : null; hover = u && u.team ? u : null; hoverB = pk && !u ? houseAt(px, py) : null; hoverSk = null;
  const c = document.getElementById('c'); c.style.cursor = hoverP || V.shipAt(px, py) && !pk ? 'pointer' : pk ? hover ? CURSOR.attack : hoverB ? CURSOR.raid : CURSOR.move : hasSelection() ? foeShipAt(px, py) ? CURSOR.attack : CURSOR.sail : 'grab'; }
/** An enemy ship under a screen point, in this picture. */
function foeShipAt(px, py) { let best = null, bd = 55; for (const s of SHIPS) { if (!s.team || s.gone || s.sinking || s.struck || s.benched) continue; const n = V.off.at?.(s); if (!n) continue;
  for (const y of [3, 12, 22]) { const q = V.toScreen(n.position.x, y, n.position.z), d = q ? Math.hypot(q.x - px, q.y - py) : 99; if (d < bd) { bd = d; best = s; } } } return best; }
/** The ally ships in hand: against the enemy there, or to that water. */
function shipsTo(px, py) { const f = foeShipAt(px, py); if (f) { orderShipsAt(f); return; } const g = V.groundAt(px, py); if (!g) return;
  if (hAt(g.x, g.z) > -3) { say('No water for them there.', true); return; } const w = fromSea.fromMap(g.x, g.z); orderShips(w.x, w.z); mark(g.x, g.z, 'sail', []); drawMarks(); }
/** A click (or a tap) at the helm: with a party or an ally ship picked, an order; else what is there is picked. */
function click(px, py) {
  const pk = picked(), u = manAt(px, py, true);
  if (u && !u.team && partyOf(u) !== pk) { const p = partyOf(u); twice(p); pickParty(p); return; }
  if (u && !u.team && pk && twice(pk)) { goTo(pk); return; }   // (twice on the men: to them)
  if (hasSelection()) { shipsTo(px, py); return; }
  if (!pk) { const now = performance.now(), L = helm.last, two = now - L.t < 380 && Math.hypot(px - L.x, py - L.y) < 24; helm.last = { t: two ? 0 : now, x: px, y: py };
    if (V.shipAt(px, py)) { if (two) toHer(); else pickHer(); } else if (two) { const g = V.groundAt(px, py); if (g) goTo({ place: true, x: g.x, z: g.z }); } return; }   // (no party in hand: twice on any spot takes the view there)
  const us = sel.filter(fighting);
  if (allDeck(us)) { if (V.shipAt(px, py)) { pickHer(); return; } landAt(us, px, py); return; }
  if (u && u.team && onFoot().length) { attackWith(u); mark(u.cx, u.cz, 'attack', onFoot()); ack(us); drawMarks(); return; }
  command(px, py, false); }
/** A party still on her deck: into the boats, and away for the beach nearest the click. */
function landAt(us, px, py) { const g = V.groundAt(px, py), S = W.ship, b = g && nearestBeach(g.x, g.z); if (!b) { say('No beach there for the boats.', true); return; }
  if (Math.hypot(b.x - S.x, b.z - S.z) > 420) { say('That beach is too far off for the boats. Stand in closer first.', true); return; }
  if (S.sail) { fromSea.heave(); say('We take in sail, and the boats are hauled alongside.'); } ord.land(us, b.x, b.z); mark(b.x, b.z, 'row', us); ack(us); drawMarks(); }
let hintWas = ''; const helmTags = [];
function helmFrame() {
  if (hasSelection()) { if (sel.length) { if (helm.ships) clearSelection(); else sel = []; } helm.ships = hasSelection(); } else helm.ships = false;
  if (sel.length || helm.ships || W.ship.sunk) helm.her = false; ASHORE.away = !helm.her; drawRow(); const pk = picked(), tch = document.body.classList.contains('is-touch') ? 'Tap' : 'Click';
  const h = pk ? allDeck(partyUnits(pk)) ? `${tch} the beach where <b>${pk.name}</b> is to land` : `${tch} where <b>${pk.name}</b> should go, an enemy or a house` : hasSelection() ? `${tch} the sea or an enemy ship` : '';
  if (h !== hintWas) { hintWas = h; $('lhint').innerHTML = h; } $('lhint').hidden = !h; }

/* ---------- camera ---------- */
let follow = false, flyTo = null, fightCam = false; const RMIN = RAID_CAM.rMin;
/** Drag the ground with a finger: (dx, dy) in screen pixels. */
function panBy(dx, dy) { const k = cam.radius * .0022, fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha), rx = fz, rz = -fx;
  cam.target.x += (-rx * dx + fx * dy) * k; cam.target.z += (-rz * dx + fz * dy) * k; flyTo = null; follow = false; if (helm) letGo(); }
function focus(us, snap = false) { if (!us.length) return; let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } x /= us.length; z /= us.length;
  // the opening view: from the hills behind the cove, looking out over the boats to the sloop at anchor offshore
  if (snap) { cam.target.set(x - 8, Math.max(0, hAt(x - 8, z - 40)), z - 40); cam.radius = 190; cam.beta = .9; cam.alpha = 1.2; } else flyTo = { x, z }; }
function camera(dt) {
  if (V.shot) { if (V.shot.kind === 'in' && (flyTo || fightCam || follow || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'].some(k => keys[k]))) { V.shot = null; cam.fov = V.fov || .8; } else return; }   // (land.ts shoot)
  if (cam.lowerRadiusLimit < RMIN) cam.lowerRadiusLimit = Math.min(RMIN, Math.max(cam.lowerRadiusLimit, cam.radius));
  // the arrow keys and the screen edge scroll (WASD is gone: S is stop, A goes with Ctrl)
  const s = cam.radius * .9 * dt * (keys.ShiftLeft || keys.ShiftRight ? 2.2 : 1), a = cam.alpha, fx = -Math.cos(a), fz = -Math.sin(a), rx = -fz, rz = fx;
  let mx = 0, mz = 0;
  const K = (a, w) => keys[a] || helm && ASHORE.away && keys[w];   // (WASD flies the view while your ship is not the thing picked)
  if (K('ArrowUp', 'KeyW')) { mx += fx; mz += fz; } if (K('ArrowDown', 'KeyS')) { mx -= fx; mz -= fz; }
  if (K('ArrowRight', 'KeyD')) { mx -= rx; mz -= rz; } if (K('ArrowLeft', 'KeyA')) { mx += rx; mz += rz; }
  // the screen edge scrolls, as in the old real-time games
  // within E px of an edge, faster the closer the pointer gets: a touch at the band's inner side, ~2x the old pace at the edge
  const E = helm ? 34 : 60, at = helm ? edge : mouse, now = performance.now();
  if (helm && (at.x < 0 || at.ui || down || at.out && now - at.out > 1500 || at.x >= E && at.y >= E && at.x <= innerWidth - 1 - E && at.y <= innerHeight - 1 - E)) helm.edge = now;   // (a moment's stay at the edge, so that crossing it moves nothing)
  if (!down && document.hasFocus() && (helm ? now - helm.edge > 120 : mouse.in)) { const w = innerWidth, h = innerHeight, k = d => { const t = Math.max(0, Math.min(1, (E - d) / E)); return helm ? t * 1.25 : t * t * 2.1; };
    const kl = k(at.x), kr = k(w - 1 - at.x), kt = k(at.y), kb = k(h - 1 - at.y);
    mx += rx * (kl - kr) + fx * (kt - kb); mz += rz * (kl - kr) + fz * (kt - kb); }
  if (mx || mz) { flyTo = null; follow = false; if (helm) letGo(); }
  const x0 = cam.target.x, z0 = cam.target.z; cam.target.x += mx * s; cam.target.z += mz * s;
  if (!helm) { if (keys.KeyQ) cam.alpha += dt * 1.2; if (keys.KeyE) cam.alpha -= dt * 1.2; }
  else { if (ASHORE.away) { const q = (keys.KeyQ ? 1 : 0) - (keys.KeyE ? 1 : 0); if (q) { helm.turn = null; cam.alpha += q * dt * 1.2; } } holdView(dt); }
  if (fightCam) {   // low and close over the nearest hand-to-hand fight (your selected crews' first), or over the selection
    const tgt = cam.target, near = W.units.filter(u => live(u) && u.melee.size);
    let best = null, bd = 1e9; for (const u of near) { const d = Math.hypot(u.cx - tgt.x, u.cz - tgt.z) * (sel.includes(u) ? .3 : 1); if (d < bd) { bd = d; best = u; } }
    const f = best || selectable()[0]; if (f) flyTo = { x: f.cx, z: f.cz };
    const r = Math.max(26, cam.lowerRadiusLimit), b = Math.min(1.1, cam.upperBetaLimit);   // as close and low as the camera may come
    cam.radius += (r - cam.radius) * Math.min(1, dt * 1.5); cam.beta += (b - cam.beta) * Math.min(1, dt * 1.5); cam.alpha += dt * .05; }   // high enough to see over the scrub
  if (follow) { const us = selectable(); if (us.length) { let x = 0, z = 0; for (const u of us) { x += u.cx; z += u.cz; } flyTo = { x: x / us.length, z: z / us.length }; } }
  if (flyTo) { const k = Math.min(1, dt * 3); cam.target.x += (flyTo.x - cam.target.x) * k; cam.target.z += (flyTo.z - cam.target.z) * k; if (!follow && Math.hypot(flyTo.x - cam.target.x, flyTo.z - cam.target.z) < .5) flyTo = null; }
  if (!helm?.on) { const m = helm ? 500 : 60; let ax = BOUNDS.x0 - m, bx = BOUNDS.x1 + m, az = V.room ?? BOUNDS.z0 - 60, bz = BOUNDS.z1 + 40;
    if (helm) { ax = Math.min(ax, x0); bx = Math.max(bx, x0); az = Math.min(az, z0); bz = Math.max(bz, z0); }   // (let go of a ship outside them: no leap back, only no farther out)
    cam.target.x = clamp(cam.target.x, ax, bx); cam.target.z = clamp(cam.target.z, az, bz); }
  if (!helm) cam.target.y += (Math.max(0, hAt(cam.target.x, cam.target.z)) + 2 - cam.target.y) * Math.min(1, dt * 4);
  const p = cam.position; if (p.y < Math.max(0, hAt(p.x, p.z)) + 3) cam.beta = Math.max(cam.lowerBetaLimit, cam.beta - dt * 2);
}

/* ---------- each frame ---------- */
const STATE_WORD = { ok: '', waver: 'wavering', rout: 'running for the boats', gone: 'aboard' };
const FORM_WORD = { wedge: 'in a wedge', line: 'in line', file: 'in single file', column: 'in column', spread: 'spread out' };
let hlList = [];
let berthed = false, shoreT = 0, shoreK = false;
/** Is there a beach near enough for the boats? (looked at once a second) */
function nearShore() { const now = performance.now(); if (now - shoreT > 1000) { shoreT = now; const S = W.ship, b = nearestBeach(S.x, S.z); shoreK = !!b && Math.hypot(b.x - S.x, b.z - S.z) < 420; } return shoreK; }
/** From the sea: the way ashore is one button while everybody is still aboard; the crews' cards come up with the boats. */
function aboard() { const S = W.ship, deck = W.units.some(u => !u.team && fighting(u) && onDeck(u)), still = W.units.every(u => u.team || !fighting(u) || u.men.every(m => !m.alive || m.onShip && m.bPhase === 'deck'));
  document.body.classList.toggle('aboard', still && deck);
  const b = $('lland'); b.hidden = !(deck && W.units.some(u => !u.team && fighting(u) && onDeck(u) && !u.off) || back) || S.sunk || !!W.result; b.classList.toggle('ready', !S.goal && S.spd < .5);
  if (helm) { b.classList.toggle('ready', S.spd < 1.5 && nearShore()); return; }
  if (!berthed && !S.goal && S.spd < .5) { berthed = true; if (deck) say(`The ${SN()} lies at anchor. The boats are ready to go down.`); } }
export function frame(dt) {
  if (!$('lcards')) return;   // (leaving: the camera is on its way back to her)
  camera(dt);
  for (const u of W.units) if (!u.ban) addUnit(u);           // militia and soldiers arriving
  for (const p of W.piles) if (!p.ban) addBuildingBanner(p);  // plunder thrown down
  if (sel.some(u => !fighting(u))) sel = sel.filter(u => fighting(u));
  if (skSel.length && W.skiffs && skSel.some(s => !W.skiffs.includes(s))) skSel = skSel.filter(s => W.skiffs.includes(s));
  if (shipSel && W.ship.sunk) shipSel = false;
  V.marks(helm && hoverP ? [...sel, ...partyUnits(hoverP)] : sel, hover && live(hover) ? hover : null, ghost); drawMarks();
  { hlList.length = 0; if (hoverB && hoverB.w && onFoot().length) hlList.push(hoverB); for (const u of sel) if (u.task && u.task.b && u.task.b.w && !hlList.includes(u.task.b)) hlList.push(u.task.b); V.highlight(hlList); }
  if (fromSea) aboard(); boatButton(); if (helm) helmFrame();
  // banners: squads and companies
  helmTags.length = 0;
  for (const u of W.units) { const b = u.ban; if (!b) continue;
    if (!live(u) || fromSea && !u.team && u.men.every(m => !m.alive || m.onShip && m.bPhase === 'deck')) { if (b.style.display !== 'none') b.style.display = 'none'; continue; }
    if (helm && !u.team) { const p = partyOf(u), us = partyUnits(p), q = us[0] === u && partyAt(p); if (!q || q.deck) { if (b.style.display !== 'none') b.style.display = 'none'; continue; }   // (one name to a party, over the middle of it)
      const t = V.toScreen(q.x, hAt(q.x, q.z) + 7, q.z); if (!t) { b.style.display = 'none'; continue; } if (u.banNm !== p.name) { u.banNm = p.name; b.querySelector('b').textContent = p.name; b.querySelector('.ty').style.display = 'none'; }
      for (let i = 0; i < 3; i++) { const o = helmTags.find(k => Math.abs(k.x - t.x) < 96 && Math.abs(k.y - t.y) < 32); if (o) t.y = o.y - 33; } helmTags.push(t);   // (one above another, never over one another)
      b.style.display = ''; b.style.transform = `translate(${t.x}px,${t.y}px) translate(-50%,-100%)`; b.classList.toggle('sel', picked() === p); b.classList.toggle('hov', hoverP === p); if (u.banCg.textContent) u.banCg.textContent = '';
      const w = us.reduce((a, o) => a + o.n, 0) / p.men0 * 100 + '%'; if (u.banBar.style.width !== w) u.banBar.style.width = w; continue; }
    const s = V.toScreen(u.cx, hAt(u.cx, u.cz) + 4.8, u.cz); if (!s) { if (b.style.display !== 'none') b.style.display = 'none'; continue; }
    const k = clamp(1.15 - s.d / 900, .6, 1);
    b.style.display = ''; b.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${k})`;
    b.classList.toggle('sel', sel.includes(u)); b.classList.toggle('hov', hover === u); b.classList.toggle('loot', u.loot > 0);
    b.classList.toggle('waver', u.state === 'waver'); b.classList.toggle('rout', u.state === 'rout'); b.classList.toggle('spot', u.type === 'sentry' && u.spotT > 0 && !W.alarm);
    if (!u.team) { b.classList.toggle('hold', holdOf(u)); const g = groupOf(u), gs = g ? String(g) : ''; if (u.banCg.textContent !== gs) u.banCg.textContent = gs; }
    const w = (u.n / u.n0 * 100) + '%'; if (u.banBar.style.width !== w) u.banBar.style.width = w; }
  // banners: houses and chests worth taking
  const anyFoot = onFoot().length > 0;
  for (const h of BUILDINGS) houseBanner(h, anyFoot); for (const h of W.piles) houseBanner(h, anyFoot);
  // cards
  for (const u of W.units) { const c = u.card; if (!c) continue; const E = u.cardEls;
    c.classList.toggle('sel', sel.includes(u)); c.classList.toggle('out', !fighting(u));
    c.classList.toggle('waver', u.state === 'waver'); c.classList.toggle('rout', u.state === 'rout'); c.classList.toggle('hold', holdOf(u)); c.classList.toggle('loot', u.loot > 0);
    const n = String(u.n); if (E.em.textContent !== n) E.em.textContent = n;
    const g = groupOf(u), gs = g ? String(g) : ''; if (E.cg.textContent !== gs) E.cg.textContent = gs;
    const mor = clamp((u.eff ?? u.morale) / 80, 0, 1), w = Math.round(mor * 100) + '%'; if (E.bar.style.width !== w) E.bar.style.width = w; const bc = mor < .3 ? 'low' : mor < .5 ? 'mid' : ''; if (E.bar.className !== bc) E.bar.className = bc;
    const seat = seatedIn(u), stk = !live(u) ? '' : u.state === 'rout' ? 'rout' : u.melee.size ? 'melee' : u.state === 'waver' ? 'waver' : seat ? 'boat' : u.task && u.task.at ? KIND_ICON[u.task.b.kind] : holdOf(u) ? 'hold' : u.stance === 'rush' ? 'run' : u.fireTgt && W.alarm ? 'fire' : u.men.some(m => m.onShip) ? 'ship' : '';
    if (E.st.dataset.v !== stk) { E.st.innerHTML = stk ? svg(stk) : ''; E.st.dataset.v = stk; }
    if ((W.t * 2 | 0) !== u.tipT) { u.tipT = W.t * 2 | 0;   // the tooltip twice a second, not every frame
      c.title = c.dataset.tip + (g ? ` · group ${g}` : '') + (holdOf(u) ? ' · holding (H)' : '') + (STATE_WORD[u.state] ? ' · ' + STATE_WORD[u.state] : '') + (FORM_WORD[u.formation] && u.dest ? ' · ' + FORM_WORD[u.formation] : '') + (seat ? ' · in the boat' : '') + ` · spirit ${Math.round(mor * 100)}%` + (u.fatigue > .6 ? ' · tired' : '') + (u.loot ? ` · carrying ${fmt(u.loot)}` : ''); } }
  { const S = W.ship, c = $('lshipcard'); if (S && c) { c.classList.toggle('sel', shipSel);
      $('lsp').style.width = S.load[0] * 100 + '%'; $('lss').style.width = S.load[1] * 100 + '%'; $('lsp').classList.toggle('full', S.load[0] >= 1); $('lss').classList.toggle('full', S.load[1] >= 1);
      const am = c.querySelector('.lammo'); if (am.dataset.v !== S.ammo) { am.dataset.v = S.ammo; am.innerHTML = svg(S.ammo) + (S.ammo === 'grape' ? 'Grape' : 'Round'); }
      $('lshipst').textContent = S.sunk ? 'sunk' : (S.why === 'shoal' ? 'too shallow to close' : S.target ? 'firing' : S.goal ? 'under way' : 'at anchor') + ` · hull ${Math.round(S.hull)}%`;
      c.classList.toggle('out', S.sunk); c.classList.toggle('rout', !S.sunk && S.hull < 35); } }
  // the town, the plunder, the men
  const tw = $('ltown');
  if (!W.alarm) tw.innerHTML = V.day.morning || V.day.night ? `<span class="quiet">The town sleeps</span> · full light in ${mmss(DAWN - W.t)}` : `<span class="quiet">The town has not seen you</span> · it will in ${mmss(DAWN - W.t)}`;
  else if (W.t < W.soldiersAt) tw.innerHTML = `${svg('bell')}<span class="loud">${W.bell === false ? 'The bell is silent' : 'The bell is ringing'}</span> · soldiers on the royal road in <b>${mmss(W.soldiersAt - W.t)}</b>`;
  else tw.innerHTML = `${svg('bell')}` + (W.nextWave && W.t < W.nextWave ? `<span class="loud">More soldiers</span> in <b class="${W.nextWave - W.t < 15 ? 'soon' : ''}">${mmss(W.nextWave - W.t)}</b>` : `<span class="loud">Soldiers in the town</span>`);
  $('lbank').textContent = fmt(W.banked);
  const carry = W.units.reduce((a, u) => a + (u.team ? 0 : u.loot), 0); $('lcarry').textContent = carry ? `+ ${fmt(carry)} carried` : '';
  const ours = W.units.filter(u => !u.team); $('lmen').textContent = `${ours.reduce((a, u) => a + (live(u) ? u.n : 0), 0)}/${ours.reduce((a, u) => a + u.n0, 0)}`;
  $('lsail').classList.toggle('primary', carry > 0 && toCall() && W.alarm && W.t > W.soldiersAt || ours.every(u => !live(u) || atBoats(u)));
  // news
  for (const e of W.events) { const ours = e.u && e.u.team === 0, nm = e.u && e.u.name;
    if (e.kind === 'alarm') say({ sentry: 'A sentry shouts: the alarm is raised!', shot: 'The shot wakes the town!', church: 'The church bell is ringing!', scream: 'A scream from the house: the town is waking!', dawn: V.day.morning || V.day.night ? 'Full daylight: the town is awake.' : 'They have made out your ship: the town is up in arms.',
      ship: `The lookout has seen the ${SN()}: a gun from the castle, and the bell!`, flag: 'They have seen the black flag! The forts open fire, and the bell is ringing.', guns: 'Our guns wake the town!' }[e.why] || 'The alarm is raised!', true);
    else if (e.kind === 'spotted') say(e.ship ? `${nm} have seen the ${SN()}. They will give the alarm!` : `${nm} have seen something. Quick, before they shout!`, true);
    else if (e.kind === 'fortfire' && e.ours) { if (!e.f.ourSaid) { e.f.ourSaid = true; say(`Our men turn the guns of ${e.f.name} on ${e.tg.name}!`); } }
    else if (e.kind === 'bellout') say(`${e.how === 'down' ? 'The bell is down with its tower' : 'We have the church, and the bell is silent'}: the soldiers will be longer coming.`);
    else if (e.kind === 'fortfire' && !e.f.fireSaid) { e.f.fireSaid = true; say(`${e.f.name} opens fire on the ${e.boat ? 'boats' : SN()}!`, true); }
    else if (e.kind === 'shiphit' && W.t - (W.hitSaid || -99) > 8) { W.hitSaid = W.t; say(`The ${SN()} is hit! Hull ${Math.round(W.ship.hull)}%.`, true); }
    else if (e.kind === 'sunk') say(`The ${SN()} is going down! The boats will have to carry everyone out.`, true);
    else if (e.kind === 'silenced') say(`${e.f.name} is silenced: ${e.how === 'taken' ? 'its gate forced and its gunners fled. Keep a crew at the gate and its guns are ours' : 'its walls stove in'}.`);
    else if (e.kind === 'looted') say(`${nm} come out with ${e.b.what}: ${fmt(e.value)} pieces of eight.`);
    else if (e.kind === 'fire' && W.t - (W.fireSaid || -99) > 12) { W.fireSaid = W.t; say(`${e.b.name === 'Casa' ? 'A house' : e.b.name} is on fire${e.b.loot ? ': what is in it will burn' : ''}!`, true); }
    else if (e.kind === 'burnt' && e.b.loot0 >= 300) say(`${e.b.name === 'Casa' ? 'A house' : e.b.name} is burnt out, and ${e.b.what || 'its plunder'} with it.`, true);
    else if (e.kind === 'towerfall') say(`The bell tower of ${e.b.name} is down!`);
    else if (e.kind === 'banked') { e.u.off = true; say(`${nm} are aboard with ${fmt(e.value)} pieces of eight.`); }
    else if (e.kind === 'dropped') say(`${nm} throw down their plunder and run!`, true);
    else if (e.kind === 'onship' && W.landed) e.u.off = true;
    else if (e.kind === 'boathit') { if (!e.sinking) say(`A ball goes through one of the boats${e.dead ? `: ${e.dead > 1 ? 'two men' : 'a man'} down` : ''}. She is filling, and slow.`, true); }
    else if (e.kind === 'boatlost') say(e.why === 'stove' ? 'They have stove in one of the boats on the beach!' : e.why === 'shot' ? 'A ball smashes one of the boats on the beach!' : `One of the boats goes down${e.gold ? ` with ${fmt(e.gold)} pieces of eight` : ''}${e.lost ? `, and ${e.lost} ${e.lost > 1 ? 'men are' : 'man is'} lost` : e.saved ? '. Her men are picked up' : ''}.`, true);
    else if (e.kind === 'staving') say(`${nm} are breaking up the boats on the beach!`, true);
    else if (e.kind === 'cover') { if (W.t - (W.coverSaid || -99) > 40) { W.coverSaid = W.t; say(`The ${SN()} opens fire to cover the boats.`); } }
    else if (e.kind === 'arrive' && e.wave) { if (e.first) say('More soldiers on the royal road, and one company is making for your boats!', true); }
    else if (e.kind === 'arrive' && e.u.type === 'soldiers') say(`${nm}: soldiers march in on the royal road!`, true);
    else if (e.kind === 'arrive' && W.t - logT > 8) { logT = W.t; say('Townsmen with muskets are turning out.', true); }
    else if (e.kind === 'rout') say(ours ? `${nm} break and run for the boats!` : `${nm} break and run!`, ours);
    else if (e.kind === 'rally') say(e.boats ? `${nm} are at the water’s edge, and make for a boat.` : `${nm} rally.`, !ours);
    else if (e.kind === 'flank') { if (ours) say(`${nm} take ${e.v.name} from behind!`); else if (!e.v.team) say(`${e.v.name} are taken from behind!`, true); }
    else if (e.kind === 'cutoff') say(`${nm} have got between your men and the boats!`, true);
    else if (e.kind === 'charge' && ours) say(`${nm} fall on ${e.v.name}!`);
    else if (e.kind === 'engage' && W.t - (e.u.engSaid || -99) > 20) { e.u.engSaid = W.t; say(`${nm}: cutlasses out, they go for ${e.v.name}!`); }
    else if (e.kind === 'impact' && e.wall && e.wall.ban && !e.wall.hitSaid) { e.wall.hitSaid = true; say(`Our shot crashes into ${e.wall.name === 'Casa' ? 'a house' : e.wall.name}: the walls are stove in.`); }
    else if (e.kind === 'impact' && e.killed && e.killed.length) { const ours = e.killed.filter(m => m.unit.team === 0).length, theirs = e.killed.length - ours;
      if (ours) say(`Our own shot falls among ${e.killed.find(m => m.unit.team === 0).unit.name}! ${ours} down.`, true); else if (theirs > 1 && W.t - logT > 3) { logT = W.t; say(`The ${SN()}'s ${e.grape ? 'grape' : 'shot'} cuts down ${theirs} of them.`); } }
    else if (e.kind === 'end') showEnd(e.result); }
}
function showEnd(R) { if (ended) return; ended = true;
  const el = $('lend'); el.hidden = false, sel = [];
  const good = R.banked >= 3000 && R.dead + R.left < R.men0 * .35, share = R.men ? R.banked / R.men : 0;
  el.querySelector('h2').textContent = !R.banked ? 'Nothing to show for it' : good ? 'Away with the plunder' : 'A bloody morning';
  el.querySelector('p').textContent = R.alarm ? `She makes sail with the bell still ringing behind her.` : `She slips away before the town is even awake.`;
  el.querySelector('dl').innerHTML = `<dt>Plunder</dt><dd>${fmt(R.banked)} pieces of eight</dd><dt>Houses broken into</dt><dd>${R.looted}</dd>
    <dt>Killed</dt><dd>${R.dead}</dd>${R.left ? `<dt>Left ashore</dt><dd>${R.left}${R.leftLoot ? ` (with ${fmt(R.leftLoot)})` : ''}</dd>` : ''}<dt>Each man’s share</dt><dd>${fmt(share)}</dd>`; }
