// @ts-nocheck
// While your men are ashore the battle goes on without being drawn (port.ts stepAshore): this is what its parts need to know of it.
/** going: she is standing in for one. on: a raid is on. quiet: how long (s) the Spaniards still lie off and watch before one of them comes in; hunter: the one that has.
 *  show: where the battle's guns, splashes and hits are drawn instead ({ gun, splash, hit }: the raid's picture). say: its log. */
/** away: you are looking at something other than your ship; hand: when you last touched her controls; steer: how her mate has the helm meanwhile, or null
 *  (land/shore.ts). fired(side): you have fired a broadside yourself.
 *  helm: you sail and fight your own ship in the raid as in the battle (else she takes the raid's own orders: land/ui.ts). strike(sh, to): does a ball in
 *  flight meet the shore or the town on its way to `to` (land/shore.ts)? shots: those in the air. */
export const ASHORE = { on: false, helm: false, strike: null, fired: null, away: false, hand: -1e9, steer: null, going: false, quiet: 0, hunter: null, station: null, show: null, say: null };
/** How a raid from the sea is played: 'captain' (your own helm and guns, and orders by name, as in the battle) or 'classic'. Kept between visits. */
const KEY = 'raidStyle'; let style = 'captain'; try { style = localStorage.getItem(KEY) || (/[?&]classicraid\b/.test(location.search) ? 'classic' : 'captain'); } catch (e) { /* no storage */ }
export const raidStyle = () => style;
export const setRaidStyle = v => { style = v; try { localStorage.setItem(KEY, v); } catch (e) { /* no storage */ } };
