// The battle lab: fights AI captains against each other at many times real speed and reports who won and how.
//   npm run lab -- [duel|pair|great|fleet] [--n 20] [--seed 1] [--ship sloop] [--max 480] [--classic] [--log]
// duel: your ship (sailed by the plain captain) against one Spanish sloop; pair: the ordinary fight, you and the Swallow
// against two guarda costas; great: the same with the Santiago (you in the man-of-war); fleet: four against six.
// --classic: the Spaniards use the old captain as well (the baseline). --log: print each fight's log afterwards.
// --trace: every 10 s, where each ship is, what her captain means to do and how her guns stand.
// Needs the Node build first: npm run lab:build (src changes need a rebuild).
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
const flag = k => args.includes('--' + k);
const scen = ['duel', 'pair', 'great', 'fleet'].find(s => args.includes(s)) || 'duel';
const ship = opt('ship', scen === 'great' ? 'manofwar' : 'sloop'), N = +opt('n', 20), SEED = +opt('seed', 1), MAX = +opt('max', 480);
process.env.LAB_Q = `?webgl&ship=${ship}${scen === 'fleet' ? '&fleet' : ''}`;
// one seeded random stream per fight, so a result can be run again
let rs = 1; const rnd = () => { rs |= 0; rs = rs + 0x6D2B79F5 | 0; let x = Math.imul(rs ^ rs >>> 15, 1 | rs); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
Math.random = rnd;
await import('./env.mjs');
const quiet = console.log; console.log = console.warn = console.info = () => {};   // Babylon's chatter about shaders it cannot build here
await import('./dist/main.js');
const g = globalThis.__game;
if (flag('classic')) globalThis.__classicAI = true;
globalThis.__autoP = true;
const out = (...a) => quiet(...a);
const D2R = Math.PI / 180, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const live = s => !s.struck && !s.sinking && !s.gone;
const bench = s => { s.benched = true; s.gone = true; s.root.setEnabled(false); s.wake.stop(); s.spray.stop(); };
// is B inside A's loaded broadside arc (within 26 degrees of A's beam, inside range)?
const inArc = (A, B, range = 260) => { const d = Math.hypot(B.x - A.x, B.z - A.z); if (d > range) return false;
  const rb = wrap(Math.atan2(B.x - A.x, B.z - A.z) - A.hdg) / D2R, si = rb > 0 ? 1 : 0; return A.load[si] >= 1 && Math.abs(Math.abs(rb) - 90) < 26; };
const results = [];
for (let k = 0; k < N; k++) {
  rs = SEED * 7919 + k * 104729; g.restart(); globalThis.__labLog.length = 0;
  const P = g.P, ours = g.SHIPS.filter(s => s.team === 0), foes = () => g.SHIPS.filter(s => s.team === 1 && !s.benched);
  if (scen === 'duel') { bench(g.P2); bench(g.E2); }
  const m = { fired: [0, 0], exposed: 0, ourExposed: 0, closest: 1e9, firstShotAt: null, firstDist: null, raked: 0, rakedUs: 0, boarded: false };
  const prevLoad = new Map(g.SHIPS.map(s => [s, [...s.load]]));
  let tt = 0, end = null;
  while (tt < MAX && !end) {
    g.sim(.5); tt += .5; globalThis.__labT = tt;
    for (const s of g.SHIPS) { if (s.benched) continue; const pl = prevLoad.get(s);
      for (let i = 0; i < 2; i++) if (pl[i] >= 1 && s.load[i] < 1) { m.fired[s.team]++; if (s.team === 1 && m.firstShotAt === null) { m.firstShotAt = tt; m.firstDist = Math.round(Math.hypot(s.x - P.x, s.z - P.z)); } }
      prevLoad.set(s, [...s.load]); }
    for (const f of foes()) if (live(f)) { const d = Math.hypot(f.x - P.x, f.z - P.z); m.closest = Math.min(m.closest, d);
      if (live(P) && inArc(P, f)) m.exposed += .5; if (live(P) && inArc(f, P)) m.ourExposed += .5; }
    if (flag('trace') && tt % 10 === 0) out(`  ${tt}s ` + g.SHIPS.filter(s => !s.benched && !s.gone).map(s => `${s.o.id} ${Math.round(Math.hypot(s.x - P.x, s.z - P.z))}m ` +
      `${(s.spd / .5144).toFixed(1)}kn hdg ${Math.round(((s.hdg / D2R) % 360 + 360) % 360)} ${s === P ? '' : (s.intent || '-') + ' '}guns ${s.load.map(x => x >= 1 ? 'L' : Math.round(x * 100)).join('/')}${s.struck ? ' STRUCK' : ''}`).join(' | ') + (g.board ? ' | boarding: ' + g.board.phase : ''));
    const b = g.board; if (b) { m.boarded = true; if (b.phase === 'fight' && Math.random() < .2) g.sendWave(); }
    if (!live(P) || (b && b.lost) || P.crew < 14) end = 'spaniards';
    else if (foes().every(f => !live(f))) end = 'player';
  }
  for (const l of globalThis.__labLog) { if (/^Raked her/.test(l.text)) m.raked++; if (/^She rakes us/.test(l.text)) m.rakedUs++; }
  const r = { k, end: end || 'draw', t: tt, ...m, closest: Math.round(m.closest), P: { hull: Math.round(P.hull), crew: P.crew, rig: Math.round(P.rig) },
    foes: foes().map(f => ({ id: f.o.id, hull: Math.round(f.hull), crew: f.crew, rig: Math.round(f.rig), struck: f.struck })) };
  results.push(r);
  out(`#${k} ${r.end.padEnd(9)} ${String(tt).padStart(5)}s  shots ours ${m.fired[0]} theirs ${m.fired[1]}  first enemy shot ${m.firstShotAt ?? '-'}s at ${m.firstDist ?? '-'} m  ` +
    `in our arc ${m.exposed}s / we in theirs ${m.ourExposed}s  raked ${m.raked}/${m.rakedUs}  you ${r.P.hull}/${r.P.crew}/${r.P.rig}  foes ${r.foes.map(f => `${f.hull}/${f.crew}/${f.rig}`).join(' ')}${m.boarded ? '  boarded' : ''}`);
  if (flag('log')) for (const l of globalThis.__labLog) out(`    ${String(l.t).padStart(5)}  ${l.text}`);
}
const n = results.length, cnt = e => results.filter(r => r.end === e).length, avg = f => (results.reduce((a, r) => a + f(r), 0) / n);
const sum = { scenario: scen, ship, captains: flag('classic') ? 'classic' : 'smart', fights: n, spaniardsWin: cnt('spaniards'), playerWins: cnt('player'), draws: cnt('draw'),
  avgLength: Math.round(avg(r => r.t)), foeSecondsInYourArc: +avg(r => r.exposed).toFixed(1), yourSecondsInTheirArc: +avg(r => r.ourExposed).toFixed(1),
  firstEnemyShotM: Math.round(avg(r => r.firstDist ?? 0)), rakesOnYou: +avg(r => r.rakedUs).toFixed(2), rakesByYou: +avg(r => r.raked).toFixed(2),
  yourHullLeft: Math.round(avg(r => r.P.hull)), boardings: results.filter(r => r.boarded).length };
out(JSON.stringify(sum));
if (opt('json')) (await import('node:fs')).writeFileSync(opt('json'), JSON.stringify({ sum, results }, null, 1));
process.exit(0);
