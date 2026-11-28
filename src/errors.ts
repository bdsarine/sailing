// Shows any runtime error on screen (and keeps the game running), so bugs can be reported exactly.
declare global { interface Window { __err: (where: string, e: unknown) => void } }
window.__err = (where: string, e: any) => { const m = (e && (e.stack || e.message)) || String(e); console.error(where, e);
  let b = document.getElementById('errbox'); if (!b) { b = document.createElement('pre'); b.id = 'errbox'; b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:110px;max-height:40vh;overflow:auto;z-index:99;margin:0;padding:10px 12px;background:rgba(40,8,4,.9);color:#ffd9cf;font:12px/1.4 monospace;border-radius:8px;white-space:pre-wrap'; document.body.appendChild(b); }
  if (b.textContent.length < 4000) b.textContent += `${where}: ${m}\n\n`; };
addEventListener('error', (e: ErrorEvent) => window.__err('Error', e.error || e.message));
addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => window.__err('Promise', e.reason));

export {};
