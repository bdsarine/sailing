// What kind of machine this is, for the choices made before anything is drawn.
// A phone gives a web page a small share of its memory, and its graphics process is stopped when the page takes more: the
// game then stood at the loading screen for good. So a phone builds the small islands and begins its raids on Low (quality.ts), smooths
// the raid's edges with 2 samples instead of 4 (the battle's thin ropes need the 4: main.ts lets go of its pictures while the raid is on), and does not
// get the raid ready ahead of time.
const nav: any = typeof navigator === 'undefined' ? {} : navigator, big = typeof screen === 'undefined' ? 9999 : Math.min(screen.width, screen.height);
/** iPhone or iPad (an iPad calls itself a Mac, but no Mac has a touch screen). */
export const IOS = /iPhone|iPod|iPad/.test(nav.userAgent || '') || /Mac/.test(nav.platform || '') && nav.maxTouchPoints > 1;
/** A picture's file for this machine: a phone gets the half-size copy (<name>_lo), a quarter of the memory. */
export const sized = (f: string) => PHONE ? f.replace(/(\.\w+)$/, '_lo$1') : f;
export const PHONE = /iPhone|iPod/.test(nav.userAgent || '') || big < 500 && nav.maxTouchPoints > 1;
/** Let go of this side's copy of these meshes' corners and triangles, once the graphics card has them: only for what is never worked out from or picked again. */
export function letGo(meshes: any[]) { const seen = new Set(); for (const m of meshes) { const g = m?.geometry; if (!g || seen.has(g) || !g.clearCachedData) continue; seen.add(g); g.clearCachedData(); } }
