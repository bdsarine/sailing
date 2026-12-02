// @ts-nocheck
// Campaign state: where you are, your purse, your two ships, prizes in tow. Saved in the browser between visits.

/** Ports. sell: share of a prize's value a buyer pays; repair: pieces of eight per point of hull; recruit: per man. */
export const PORTS = {
  nassau: { id: 'nassau', name: 'Nassau', lon: -77.35, lat: 25.06, kind: 'Pirate haven',
    blurb: 'New Providence. A ruined fort, a hundred shanties, and no governor to ask questions. Prizes fetch little here, but men are cheap and eager.',
    sell: .55, repair: 6, recruit: 10 },
  portroyal: { id: 'portroyal', name: 'Port Royal', lon: -76.84, lat: 17.93, kind: 'English port, Jamaica',
    blurb: 'Kingston harbour. Merchants who will buy a Spanish hull without looking too hard at her papers, and a dockyard that knows its business. Seamen here want proper wages.',
    sell: .8, repair: 4, recruit: 24 },
};
/** The track between them, Nassau to Port Royal: Exuma Sound, the Crooked Island Passage, the Windward Passage. [lon, lat] */
export const ROUTE = [[-77.35, 25.06], [-76.6, 25.0], [-75.8, 24.35], [-75.0, 23.55], [-74.45, 22.75], [-74.05, 21.6], [-73.75, 20.35],
  [-74.1, 19.55], [-75.2, 18.7], [-76.2, 18.0], [-76.84, 17.93]];
export const VOYAGE_DAYS = 7;
/** Where along the track (0..1) the guarda costas out of Santiago lie in wait: the Windward Passage. */
export const AMBUSH = { at: .58, chance: .75 };
export const MAX_CREW = { p: /[?&]sloop\b/.test(location.search) ? 90 : 150, p2: 72 };   // the brigantine berths 150

const fresh = () => ({ v: 1, at: 'nassau', gold: 300, day: 1, crew: /[?&]sloop\b/.test(location.search) ? 80 : 130,   // the brigantine's company (ship.ts) hull: 100, rig: 100,
  consort: { alive: true, crew: 66, hull: 100, rig: 100 }, prizes: [], voyage: null, over: false, fights: 0 });
export let camp = load();
function load() { try { const s = JSON.parse(localStorage.getItem('brethren.camp')); if (s && s.v === 1) return s; } catch (e) {} return fresh(); }
export function save() { try { localStorage.setItem('brethren.camp', JSON.stringify(camp)); } catch (e) {} }
export function newCampaign() { camp = fresh(); save(); }

const SHIPS = ['the Concepción', 'the Nuestra Señora del Rosario', 'the San José', 'the Santa Rosa', 'the San Antonio', 'the Esperanza'];
/** A guarda costa taken as a prize: the hull itself is the main value, plus whatever she had seized. */
export function makePrize(name) {
  const cargo = [['cacao', 260], ['hides', 140], ['indigo', 420], ['logwood', 180], ['silver coin', 620]][Math.floor(Math.random() * 5)];
  return { name, hull: 1200 + Math.round(Math.random() * 500), cargo: cargo[0], cargoValue: Math.round(cargo[1] * (.6 + Math.random() * .8)) };
}
export const prizeValue = p => p.hull + p.cargoValue;
export { SHIPS as PRIZE_NAMES };
