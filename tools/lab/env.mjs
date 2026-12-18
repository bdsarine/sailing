// A pretend browser for running the game in Node: every DOM object is a stub that accepts any property or call.
// Only what the simulation needs is real (timers, location, localStorage); drawing, sound and the page do nothing.
const stub = (name = 'stub') => { const f = function () {}; const store = {};
  return new Proxy(f, {
    get(t, k) { if (k in store) return store[k]; if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined;
      if (k === 'length' || k === 'childElementCount') return 0; if (k === 'children' || k === 'childNodes') return [];
      if (k === 'width' || k === 'height' || k === 'clientWidth' || k === 'clientHeight') return 300;
      if (k === 'style' || k === 'classList' || k === 'dataset') return store[k] = stub(k);
      if (k === 'textContent' || k === 'innerHTML' || k === 'value') return '';
      return store[k] = stub(String(k)); },
    set(t, k, v) { store[k] = v; return true; },
    apply() { return stub(name + '()'); }, construct() { return stub('new ' + name); } }); };
const els = new Map(), el = id => { if (!els.has(id)) els.set(id, stub('#' + id)); return els.get(id); };
// the battle log: every line the game says lands in __labLog with the sim time, for the lab's reports
globalThis.__labLog = []; globalThis.__labT = 0;
const log = stub('#log'); log.append = (e) => { if (e && e.textContent) globalThis.__labLog.push({ t: globalThis.__labT, text: String(e.textContent) }); }; els.set('log', log);
globalThis.__HEADLESS = true;
globalThis.window = globalThis;
globalThis.document = stub('document');
document.getElementById = el; document.querySelector = () => stub('q'); document.querySelectorAll = () => [];
document.createElement = (tag) => stub(tag); document.addEventListener = () => {}; document.body = stub('body'); document.documentElement = stub('html');
document.hidden = false; document.visibilityState = 'visible'; document.readyState = 'complete';
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.location = { search: process.env.LAB_Q || '?webgl', hash: '#none', href: 'http://localhost/', protocol: 'http:', host: 'localhost', pathname: '/' };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', platform: 'node', maxTouchPoints: 0, hardwareConcurrency: 4, language: 'en' }, configurable: true });
const ls = {}; globalThis.localStorage = { getItem: k => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } };
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = () => {};
globalThis.Image = function () { return stub('img'); }; globalThis.AudioContext = function () { return stub('audio'); }; globalThis.OfflineAudioContext = globalThis.AudioContext;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.devicePixelRatio = 1; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.HTMLCanvasElement = function () {}; globalThis.HTMLElement = function () {};
globalThis.fetch = async () => { throw new Error('no network in the lab'); };
globalThis.alert = () => {};
for (const k of ['WebGL2RenderingContext', 'WebGLRenderingContext']) globalThis[k] = new Proxy(function () {}, { get: (t, p) => (p === 'prototype' ? {} : 0) });
for (const k of ['OffscreenCanvas', 'ImageBitmap', 'HTMLImageElement', 'HTMLVideoElement', 'Blob', 'Worker', 'XMLHttpRequest', 'PointerEvent', 'KeyboardEvent', 'MouseEvent', 'TouchEvent']) if (!globalThis[k]) globalThis[k] = function () { return {}; };
