// What kind of machine this is, for the choices made before anything is drawn.
// A phone gives a web page a small share of its memory, and its graphics process is stopped when the page takes more: the
// game then stood at the loading screen for good. So a phone begins on Low (the player's own choice still counts), smooths
// edges with 2 samples instead of 4, and does not get the raid ready ahead of time.
const nav: any = typeof navigator === 'undefined' ? {} : navigator, big = typeof screen === 'undefined' ? 9999 : Math.min(screen.width, screen.height);
/** iPhone or iPad (an iPad calls itself a Mac, but no Mac has a touch screen). */
export const IOS = /iPhone|iPod|iPad/.test(nav.userAgent || '') || /Mac/.test(nav.platform || '') && nav.maxTouchPoints > 1;
export const PHONE = /iPhone|iPod/.test(nav.userAgent || '') || big < 500 && nav.maxTouchPoints > 1;
