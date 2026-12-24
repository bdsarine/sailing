// @ts-nocheck
// From one picture into another without a cut: the last frame of the sea battle is held over the game while the raid is
// made ready beneath it (and the other way about), going on creeping in slowly all the while so that it never looks
// stopped, and is then dissolved into the first frame of the other, which stands at the same place looking the same way
// (port.ts, land/land.ts). The creep is a CSS transform: the browser keeps it going even while the page is busy loading.
import { canvas, engine } from './core';

const CREEP = .07, OVER = 9;   // it grows by this much, over this long (s)
let el = null, on = false;
function sheet() {
  if (el) return el;
  el = document.createElement('canvas'); el.id = 'held'; el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none', transformOrigin: '50% 50%', willChange: 'transform, opacity', zIndex: 0 });
  canvas.after(el); return el;
}
/** Is there anything on it? */
function seen(s) { const t = document.createElement('canvas'); t.width = 16; t.height = 9; const q = t.getContext('2d'); q.drawImage(s, 0, 0, 16, 9); const d = q.getImageData(0, 0, 16, 9).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 12) return true; return false; }
/** Hold the frame being drawn now; then() once the browser has it on screen. */
export function hold(then) {
  engine.onEndFrameObservable.addOnce(() => queueMicrotask(() => {   // (the picture can only be read back once the whole frame is handed over, and before the browser shows it)
    const s = sheet(); on = true;
    s.width = canvas.width; s.height = canvas.height;
    const g = s.getContext('2d', { willReadFrequently: false }); let ok = false;
    try { g.drawImage(canvas, 0, 0); ok = seen(s); } catch (e) { console.warn('held picture:', e); }
    const show = () => { Object.assign(s.style, { transition: 'none', opacity: '1', transform: 'scale(1)', display: 'block' }); void s.offsetWidth;
      s.style.transition = `transform ${OVER}s cubic-bezier(.35,0,.65,1)`; s.style.transform = `scale(${1 + CREEP})`;
      requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); };
    let done = false; const go = () => { if (!done) { done = true; then(); } };
    // (some browsers will not draw one canvas on another when it comes from WebGPU, but will still save it as a picture)
    if (ok) show(); else canvas.toBlob(b => { b ? createImageBitmap(b).then(m => { g.clearRect(0, 0, s.width, s.height); g.drawImage(m, 0, 0, s.width, s.height); show(); }, show) : show(); }, 'image/jpeg', .95); }));
}
/** How much larger than drawn the held picture stands now. */
export function crept() { if (!on) return 1; const m = /matrix\(([^,]+)/.exec(getComputedStyle(el).transform); return m ? +m[1] || 1 : 1; }
/** The field of view that shows, through a camera standing in the same place, what the held picture shows now. */
export const through = fov => 2 * Math.atan(Math.tan(fov / 2) / crept());
/** Let the live picture through, over sec seconds. */
export function dissolve(sec = 1.5) {
  if (!on) return; on = false; const s = el, k = crept();
  s.style.transition = 'none'; s.style.transform = `scale(${k})`; void s.offsetWidth;
  s.style.transition = `opacity ${sec}s ease-in-out`; s.style.opacity = '0';
  setTimeout(() => { if (!on) { s.style.display = 'none'; s.width = s.height = 1; } }, sec * 1000 + 100);
}
export const holding = () => on;
