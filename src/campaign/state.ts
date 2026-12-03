// @ts-nocheck
// Campaign state: the date, where you are, your purse, your two ships, prizes in tow. Saved in the browser between visits.
// The game opens in the spring of 1650 at Tortuga and time moves on: every passage and every refit takes days or months,
// and the West Indies change around you as the years go by (HISTORY): Jamaica falls to the English and Port Royal
// becomes the buccaneers' town; much later the pirates take Nassau.

/** The calendar: days counted from 1 January 1650. */
const EPOCH = Date.UTC(1650, 0, 1), DAY = 864e5;
export const dateOf = day => new Date(EPOCH + day * DAY);
export const dayOf = (y, m = 1, d = 1) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const fmtDate = day => { const d = dateOf(day); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const yearOf = day => dateOf(day).getUTCFullYear();

/** Ports, and the years they are open to you. sell: share of a prize's value a buyer pays; repair: pieces of eight per
 *  point of hull; recruit: per man. */
export const PORTS = {
  tortuga: { id: 'tortuga', name: 'Tortuga', lon: -72.78, lat: 20.05, kind: 'Buccaneer haven', open: [dayOf(1650), dayOf(1695)], label: [-12, -10, 'end'],
    blurb: 'The turtle-backed island off Hispaniola. A French fort on the rock above the harbour, and below it the boucaniers who hunt wild cattle on the big island and the flibustiers who hunt Spaniards at sea. Men are eager; prizes sell cheap.',
    sell: .5, repair: 7, recruit: 9 },
  portroyal: { id: 'portroyal', name: 'Port Royal', lon: -76.84, lat: 17.93, kind: 'English port, Jamaica', open: [dayOf(1657), dayOf(1692, 6, 7)], label: [-12, 20, 'end'],
    blurb: 'The sandspit at the mouth of Kingston harbour. The English took Jamaica from Spain in 1655 and are glad of any ship that will fight the Spaniard: a governor who signs commissions, merchants who buy Spanish hulls without asking, and a dockyard that knows its business.',
    sell: .8, repair: 4, recruit: 22 },
  nassau: { id: 'nassau', name: 'Nassau', lon: -77.35, lat: 25.06, kind: 'Pirate haven', open: [dayOf(1706), dayOf(1718, 7, 26)], label: [12, -8, 'start'],
    blurb: 'New Providence. A ruined fort, a hundred shanties, and no governor to ask questions. Prizes fetch little here, but men are cheap and eager.',
    sell: .55, repair: 6, recruit: 10 },
};
export const isOpen = (p, day) => day >= p.open[0] && day < p.open[1];

/** Passages between ports, and cruises out from a port and back. pts: the track [lon, lat]; days: how long it takes;
 *  ambush: where along it (0..1) the Spaniards lie in wait, how likely, and what the chart and lookout call them. */
export const ROUTES = [
  { id: 'tor-pr', a: 'tortuga', b: 'portroyal', days: 8, pts: [[-72.78, 20.05], [-73.3, 20.12], [-73.85, 19.95], [-74.25, 19.4], [-74.9, 18.85], [-75.8, 18.25], [-76.4, 17.95], [-76.84, 17.93]],
    ambush: { at: .45, chance: .7, label: 'Spanish cruisers', where: 'off Cape Tiburón' } },
  { id: 'nas-pr', a: 'nassau', b: 'portroyal', days: 7, pts: [[-77.35, 25.06], [-76.6, 25.0], [-75.8, 24.35], [-75.0, 23.55], [-74.45, 22.75], [-74.05, 21.6], [-73.75, 20.35],
    [-74.1, 19.55], [-75.2, 18.7], [-76.2, 18.0], [-76.84, 17.93]], ambush: { at: .58, chance: .75, label: 'guarda costas', where: 'in the Windward Passage' } },
  // a cruise: out to the Spanish coast to look for prey, and home again
  { id: 'cruise-cuba', a: 'tortuga', cruise: 'Cruise off Santiago de Cuba', days: 30, pts: [[-72.78, 20.05], [-73.4, 20.25], [-74.1, 20.25], [-74.9, 19.95], [-75.6, 19.85], [-76.2, 19.75]],
    ambush: { at: .5, chance: .85, label: 'Spanish shipping', where: 'off Santiago de Cuba' } },
  { id: 'cruise-main', a: 'portroyal', cruise: 'Cruise on the Spanish Main', days: 40, pts: [[-76.84, 17.93], [-76.6, 16.6], [-76.1, 14.8], [-75.6, 12.9], [-75.5, 11.0]],
    ambush: { at: .5, chance: .85, label: 'the Tierra Firme fleet', where: 'off Cartagena' } },
];
/** The track a route is sailed along: out and back for a cruise. */
export const trackOf = r => r.cruise ? [...r.pts, ...r.pts.slice(0, -1).reverse()] : r.pts;
export const routesFrom = (port, day) => ROUTES.filter(r => (r.a === port && (r.cruise || isOpen(PORTS[r.b], day))) || (r.b === port && isOpen(PORTS[r.a], day)));

/** What happens in the wider world, as news reaches you in port or at sea. */
export const HISTORY = [
  { day: dayOf(1655, 5, 17), text: 'News: an English fleet under Penn and Venables has failed before Santo Domingo, and taken Jamaica instead. The Spaniards there have fled to the hills.' },
  { day: dayOf(1657, 1, 1), text: 'News: Governor D’Oyley of Jamaica offers commissions against Spain to any ship that will use Port Royal. Port Royal is open to you.' },
  { day: dayOf(1660, 6, 1), text: 'News: the King is restored in England. Jamaica keeps its buccaneers for want of any other defence.' },
  { day: dayOf(1668, 7, 1), text: 'News: Henry Morgan has taken Portobelo with five hundred men, and holds it to ransom.' },
  { day: dayOf(1671, 1, 28), text: 'News: Morgan has crossed the isthmus and burnt Panama.' },
  { day: dayOf(1692, 6, 7), text: 'News: an earthquake has swallowed Port Royal. Two thirds of the town are under the sea.' },
  { day: dayOf(1706, 1, 1), text: 'News: the Bahamas have no governor, and the Brethren are gathering at Nassau. Nassau is open to you.' },
  { day: dayOf(1718, 7, 26), text: 'News: Woodes Rogers has come to Nassau with a King’s pardon and the guns to back it. The haven is closed.' },
];

export const MAX_CREW = { p: /[?&]sloop\b/.test(location.search) ? 90 : 150, p2: 72 };   // the brigantine berths 150
const START = dayOf(1650, 4, 1);
const fresh = () => ({ v: 2, at: 'tortuga', gold: 300, day: START, news: START, crew: /[?&]sloop\b/.test(location.search) ? 80 : 130, hull: 100, rig: 100,
  consort: { alive: true, crew: 66, hull: 100, rig: 100 }, prizes: [], voyage: null, over: false, fights: 0 });
export let camp = load();
function load() { try { const s = JSON.parse(localStorage.getItem('brethren.camp')); if (s && s.v === 2) return s; } catch (e) {} return fresh(); }   // older saves were set in 1718: begin again
export function save() { try { localStorage.setItem('brethren.camp', JSON.stringify(camp)); } catch (e) {} }
export function newCampaign() { camp = fresh(); save(); }
/** News of everything that has happened since you last heard, oldest first. */
export function catchUp() { const n = HISTORY.filter(h => h.day > camp.news && h.day <= camp.day); camp.news = camp.day; return n; }

const SHIPS = ['the Concepción', 'the Nuestra Señora del Rosario', 'the San José', 'the Santa Rosa', 'the San Antonio', 'the Esperanza'];
/** A Spanish ship taken as a prize: the hull itself is the main value, plus whatever she was carrying. */
export function makePrize(name) {
  const cargo = [['cacao', 260], ['hides', 140], ['indigo', 420], ['logwood', 180], ['silver coin', 620]][Math.floor(Math.random() * 5)];
  return { name, hull: 1200 + Math.round(Math.random() * 500), cargo: cargo[0], cargoValue: Math.round(cargo[1] * (.6 + Math.random() * .8)) };
}
export const prizeValue = p => p.hull + p.cargoValue;
export { SHIPS as PRIZE_NAMES };
