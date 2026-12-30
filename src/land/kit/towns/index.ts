// @ts-nocheck
// The towns that are built from kits of pieces, each fetched only when it is asked for (its code, and with it its pictures). A kit gives:
//   PIECES     its catalogue: how each piece is drawn, the ground it takes, what it counts as, and what it rests on
//   data       data(MAP, opt): the town's vertex data (towns/data.ts), in the shape of the Spanish town's (townData.ts)
//   materials  materials(scene): its materials, in the Spanish town's slots
//   sample     sample(): a corner of such a town to look at, with its ground (land/gallery.ts). None is a raid map yet
//   TITLE, BASIS   what the gallery calls it, and its words for how sure each piece is
export const TOWNS = {
  english: { name: 'Port Royal', nation: 'English', from: 1660, to: 1692, load: () => import('../english/town') },
  tortuga: { name: 'Tortuga', nation: 'French', from: 1665, to: 1676, load: () => import('../tortuga/town') },
  willemstad: { name: 'Willemstad', nation: 'Dutch', from: 1708, to: 1715, load: () => import('../willemstad/town') },
  nassau: { name: 'Nassau', nation: 'pirate', from: 1706, to: 1718, load: () => import('../nassau/town') },
};
/** The town named in the address (?town=tortuga), or null. */
export const asked = () => { const n = new URLSearchParams(location.search).get('town')?.toLowerCase(); return n && Object.hasOwn(TOWNS, n) ? n : null; };
