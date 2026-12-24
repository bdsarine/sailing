// @ts-nocheck
// The simulation still counts every combatant. Draw representatives on each deck,
// retaining their identity as they change zones, cross the rail and fall.
import { B, V3, scene } from './core';
import { addShadow } from './lighting';
import { loadMen, FIGHTERS } from '../land/men';
import { Anim, gaitTable } from '../land/anim';
import { handsUp, menCloth } from './hands';

let figures, gaits, loading;
export function prepareBoarders() {
  if (loading || figures || globalThis.__HEADLESS) return;
  loading = Promise.resolve().then(() => window.MEN_LOAD ? window.MEN_LOAD() : window.MEN_URL || './models/men.glb')
    .then(url => loadMen(scene, url, 64, { linear: true, material: menCloth })).then(f => {
      f.flush();
      for (const m of f.meshes) addShadow(m);
      if (!f.groups.crew?.length || !f.groups.soldier?.length) throw new Error('Missing crew metadata');
      f.uniforms = ['crew', 'soldier'].map(group => f.groups[group].filter(k => k !== 'officer' && k !== 'pirate_capt'));
      gaits = { crew: ['', 'h', 'q'].map(k => gaitTable(f.clips, k)), drill: gaitTable(f.clips, 'd') }; figures = f;   // (three ways of going among the crew: see land/anim.ts)
    }).catch(e => { loading = null; console.warn('Boarding figures unavailable, keeping markers', e); });
}
/** Whether they can be drawn yet: until then the ships' own hands keep the decks (hands.ts). */
export const boardersReady = () => !!figures;
export function clearBoarders() { figures?.flush(); }

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (a, lo, hi) => Math.max(lo, Math.min(a, hi));
const cuts = ['cut2', 'stab', 'cut3', 'cut4'];
const foot = new V3(), launch = new V3(), land = new V3();
const deck = new B.Matrix();

function dress(man, board, i) {
  const looks = figures.uniforms[man.team];
  // the first five of the player's men to be drawn are the fighters, and stay so
  if (man.own === undefined) man.own = man.team === 0 && (board.fighters ??= FIGHTERS.filter(k => figures.crowds[k])).shift() || '';
  const name = man.own || looks[i % looks.length];
  man.look = name;
  man.build = figures.build(name, i + 1);
  man.A = new Anim(figures.clips, man.team ? gaits.drill : gaits.crew[i % 3]);
  man.A.s = man.build.s * man.build.w;
  man.yaw = (man.team ? 1 : -1) * board.bs * Math.PI / 2;
  man.nextStroke = 0;
}

// Both endpoints are local to their own ship. Their different heel, pitch and
// heave matter most just as a boarder leaves the rail or lands on the other side.
function deckPoint(out, pos, ours, board, P, E, offset) {
  const ship = ours ? P : E;
  const z = pos.z - (ours ? board.oz : 0);
  out.set(pos.x - (ours ? offset : 0), ship.C.deckAt(z), z);
  return ship.root.getWorldMatrix();
}

export function drawBoarders(board, P, E, offset, time, dt, crossing, deckZone, width, zones) {
  if (!figures) { for (const man of board.men) { const on = man.st === 'cross' || !handsUp(); if (man.m.isEnabled(false) !== on) man.m.setEnabled(on); } return; }
  const ranks = new Map(), visible = [];
  const stride = Math.max(1, Math.ceil(board.men.length / 42));
  for (let i = 0; i < board.men.length; i++) {
    const man = board.men[i];
    if (man.m.isEnabled(false)) man.m.setEnabled(false);
    if (man.st === 'dead') {
      if (man.A && time - man.t0 < 7) visible.push(man);
      continue;
    }
    // Choose a crossing party once. As the first men land, never make a
    // representative vanish halfway across the gap or appear in midair.
    if (man.st === 'cross') {
      if (man.trip === man.t0) {
        if (man.A) visible.push(man);
        continue;
      }
      man.trip = man.t0;
    }
    const key = man.team + ':' + man.zone + ':' + man.st;
    if (!ranks.has(key)) ranks.set(key, []);
    man.index = i;
    ranks.get(key).push(man);
  }
  for (const rank of ranks.values()) {
    // Give even a depleted detachment a visible presence. Prefer veterans.
    const want = Math.ceil(rank.length / stride);
    // The simulation stores the hands at the sails together. Spread the
    // sample through the list rather than crowding everyone onto the stern.
    rank.sort((a,b) => Number(!!b.A) - Number(!!a.A) || a.ph - b.ph);
    for (let i = 0; i < rank.length; i++) {
      const man = rank[i];
      if (i >= want) { man.A = null; continue; }
      if (!man.A) dress(man, board, man.index);
      visible.push(man);
    }
  }
  for (const man of visible) {
    const A = man.A, p = man.m.position, ours = man.zone === deckZone;
    const crossingNow = man.st === 'cross', moving = crossingNow || man.st === 'walk';
    const age = time - man.t0;
    let yaw = man.yaw, speed = 0, pitch = 0, back = false;
    if (man.st === 'dead') {
      if (!A.dead()) A.action('die' + (1 + man.index % 3), { hold: true, fade: .09 });
    } else if (moving) {
      const dx = man.home.x - man.from.x, dz = man.home.z - man.from.z;
      yaw = Math.atan2(dx, dz);
      if (age >= 0) speed = Math.hypot(dx, dz) / (crossingNow ? crossing : 1.6);
      if (A.busy()) A.cancel();
    } else {
      let other, distance = Infinity, sx = 0, sz = 0;
      for (const q of visible) {
        if (q === man || q.zone !== man.zone || q.st !== 'fight') continue;
        const dx = q.m.position.x - p.x, dz = q.m.position.z - p.z, d = Math.hypot(dx,dz);
        if (q.team !== man.team && d < distance) { other = q; distance = d; }
        if (d < .82 && d > .001) { sx -= dx*(.82-d)/d; sz -= dz*(.82-d)/d; }
      }
      if (other) {
        yaw = Math.atan2(other.m.position.x - p.x, other.m.position.z - p.z);
        const facing = Math.abs(wrap(yaw - man.yaw)) < .38;
        if (!A.busy() && facing && distance < 1.9 && distance > 1.1 && time > man.nextStroke) {
          const stroke = man.team ? 'bayonet' : cuts[Math.floor(time*3 + man.ph) % cuts.length];
          A.action(stroke);
          man.nextStroke = time + figures.clips[stroke].len + .4 + man.ph*.12;
          other.parryAt = time + figures.clips[stroke].hit - .18;
        }
        if (facing && (distance > 1.78 || distance < 1.23)) {
          const step = clamp(distance - 1.5, -.8, 1.45);
          sx += step*Math.sin(yaw); sz += step*Math.cos(yaw);
        }
      }
      if (!A.busy() && man.parryAt != null && time >= man.parryAt && time < man.parryAt + .12) {
        A.action(man.team ? 'block' : 'parry', { fade: .07 }); man.parryAt = null;
      }
      if (!A.busy() && Math.hypot(sx,sz) > .08) {
        const d = Math.hypot(sx,sz), k = Math.min(1.6/d, 2.5) * dt;
        p.x += sx*k; p.z += sz*k;
        speed = d*k / Math.max(.001,dt);
        back = !!other && sx*Math.sin(yaw)+sz*Math.cos(yaw) < 0;
        if (!other) yaw = Math.atan2(sx,sz);
      }
      if (!speed) A.stand(other ? man.team ? 'gguard' : 'guard' : 'idle', .8 + man.ph*.055);
    }
    if (moving && !speed) A.stand('idle');
    if (speed) A.move(Math.min(speed, 5.4), back);
    man.yaw += clamp(wrap(yaw - man.yaw), -5*dt, 5*dt);
    const pose = A.update(dt), [f,l] = A.take();
    if (!moving) {
      const sn = Math.sin(man.yaw), cs = Math.cos(man.yaw);
      p.x += f*sn - l*cs; p.z += f*cs + l*sn;
      const ship = ours ? P : E, mid = ours ? offset : 0;
      const Z = ours ? { z0: P.C.Z0 + board.oz, z1: P.C.Z1 + board.oz } : zones[man.zone];
      p.z = clamp(p.z, Z.z0+.45, Z.z1-.45);
      const w = Math.max(.1, width(ship.C, p.z - (ours ? board.oz : 0)) - .48);
      p.x = clamp(p.x, mid-w, mid+w);
    }
    let frame = deckPoint(foot, p, ours, board, P, E, offset);
    if (crossingNow) {
      const u = clamp(age / crossing, 0, 1);
      const from = deckPoint(launch, man.from, !ours, board, P, E, offset);
      const to = deckPoint(land, man.home, ours, board, P, E, offset);
      V3.TransformCoordinatesToRef(launch, from, launch);
      V3.TransformCoordinatesToRef(land, to, land);
      V3.LerpToRef(launch, land, u, foot);
      foot.y += 1.15 * Math.sin(Math.PI*u);
      pitch = .13 * Math.sin(Math.PI*u);
      B.Matrix.LerpToRef(from, to, u, deck);
      deck.setTranslation(foot); foot.setAll(0);
      frame = deck;
    }
    figures.putPose(figures.crowds[man.look], foot.x, foot.y, foot.z, man.yaw, pitch, pose, 0, man.build, frame);
  }
  figures.flush();
}
