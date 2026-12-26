// @ts-nocheck
// The raid's light, sky and weather: those of the battle you sailed in from, seen from the raid's own map (which lies turned against
// the battle's sea: game/port.ts). The sky and the sea are drawn with the battle's pictures and palette (render/sky.ts, palette.ts), and
// the picture is graded as the battle's is, so the one runs into the other. The land's own materials take light differently from the
// ships' (they stop at white), so the sun and the sky's fill have numbers of their own here for each time of day.
// A raid from the chart has no battle behind it: it keeps the morning it always had.
import { B, V3, C3 } from '../game/core';
import { light, setLight, stormLight } from '../game/light';
import { pipe as seaPipe, grade, sun as seaLamp } from '../game/camera';
import { scene as seaScene } from '../game/core';
import { sunDir as seaSun, windTo as seaWind, WINDS, windIdx, seaMul, waveScale, WIND_FROM, t as seaClock } from '../game/world';
import { WAVES, waveVec, waveHeight } from '../sim/waves';
import { W as SKYW } from '../game/weather';
import { PAL, SMOKE, GLOW, clonePal, copyPal } from '../render/palette';
import { hazeColor } from '../render/sky';

/** The land's picture is opened up this much more than the battle's: the sky and the sea are drawn as much darker (outK), so they come out the same. */
const OPEN = 1.5;
const D2R = Math.PI / 180;
/** sun: its light on the land; el: the lowest it is let stand (degrees), so streets are never all shade; hemi, up, down: the sky's fill, from above and below. */
const DAYS = {
  dawn: { sun: [1, .86, .7], I: 1.75, el: 27, az: 104, hemi: .6, up: [.78, .82, .95], down: [.42, .36, .3], fog: .00055, smoke: 1 },
  day: { sun: [1, .95, .85], I: 1.85, el: 20, hemi: .7, up: [.8, .87, 1], down: [.4, .38, .33], fog: .00045, smoke: 1 },
  golden: { sun: [1, .83, .6], I: 1.85, el: 18, hemi: .68, up: [.76, .8, .95], down: [.42, .35, .28], fog: .0006, smoke: .95 },
  dusk: { sun: [1, .62, .38], I: 1.9, el: 12, hemi: .7, up: [.74, .66, .76], down: [.36, .27, .22], fog: .0006, smoke: .7 },
  afterglow: { sun: [.96, .72, .6], I: .8, el: 14, hemi: .72, up: [.66, .69, .9], down: [.3, .26, .26], fog: .0006, smoke: .6 },
  night: { sun: [.6, .74, 1], I: .75, el: 26, hemi: .42, up: [.5, .64, 1], down: [.15, .18, .25], fog: .0005, smoke: .2 },
};
const STORMS = {
  day: { sun: [.8, .84, .86], I: .4, hemi: .62, up: [.72, .78, .8], down: [.34, .35, .34], fog: .0016 },
  dusk: { sun: [.8, .64, .52], I: .28, hemi: .42, up: [.6, .58, .62], down: [.27, .23, .22], fog: .0017 },
  night: { sun: [.5, .56, .68], I: .12, hemi: .17, up: [.5, .56, .7], down: [.13, .14, .17], fog: .0014 },
};
STORMS.golden = STORMS.day; STORMS.afterglow = STORMS.dusk; STORMS.dawn = STORMS.day;
/** How dark the battle has the land, against these: it is let grow to what a raid needs to be read by as you come in (adapt), as eyes get used to it. */
const DIM = { dawn: 1, day: 1, golden: 1, dusk: .72, afterglow: .6, night: .3 };
/** And, as you come in: what its white water and clear shallows have of the light, and how much redder a low sun has the rock. */
const SPARK = { dusk: .45, afterglow: .6, night: .6 }, LOW = { dusk: .78 };
const lerp = (a, b, f) => a + (b - a) * f, mix3 = (o, a, b, f) => o.set(lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f));

/** What a raid is lit and blown by. turn: how far the raid's map is turned against the battle's sea (port.ts), or null for a raid from the chart. */
export function daylight({ scene, cam, hemi, sun, sunDir, windTo, pipe }) {
  const pal = clonePal(), haze = [.7, .75, .8], fwd = new V3(), smoke = {}, gleam = new C3(1, 1, 1), glow = { r: 1, g: 1, b: 1 }, air = { f: 1, ms: 3.5 };
  for (const k in SMOKE) smoke[k] = SMOKE[k].clone();
  const wet = new B.Vector4(0, 0, 0, 0); let turn = null, org = null, kept = null, onChange = null, last = '', cc = new B.ColorCurves();
  const day = () => DAYS[turn == null ? 'dawn' : light] || DAYS.day;
  /** The way the sun (or the moon) and the wind lie on this map. */
  function lay() {
    const D = day(), A = turn == null ? D.az * D2R : Math.atan2(seaSun.x, seaSun.z) - turn, up = turn == null ? D.el * D2R : Math.max(Math.asin(seaSun.y), D.el * D2R);
    const drawn = turn == null ? 12.6 * D2R : Math.asin(seaSun.y);   // (where the sky has it; the land is lit from no lower than D.el)
    sunDir.set(Math.sin(A) * Math.cos(drawn), Math.sin(drawn), Math.cos(A) * Math.cos(drawn));
    sun.direction.set(-Math.sin(A) * Math.cos(up), -Math.sin(up), -Math.cos(A) * Math.cos(up)); sun.position = sun.direction.scale(-300);
    if (turn == null) { windTo.set(-.406, 0, .914); return; }
    const w = Math.atan2(seaWind.x, seaWind.z) - turn; windTo.set(Math.sin(w), 0, Math.cos(w)); }
  const api = {
    pal, smoke, glow, air, outK: 1 / OPEN,
    /** A raid begins: under the battle's sky (turn given), or its own morning. */
    begin(t, o = null) { turn = t; org = o; if (t == null && light !== 'golden') { kept = light; setLight('golden'); } last = ''; api.step(0); },
    /** It is over: the battle's light is as it was. */
    end() { if (kept) { setLight(kept); kept = null; } },
    /** Every frame: the battle's palette and weather as they are now. */
    step(dt) {
      stormLight(dt); lay();   // (the battle's own light keeps up with its weather; it is what is read here)
      const D = day(), s = Math.min(1, SKYW.storm || 0), X = STORMS[turn == null ? 'dawn' : light] || STORMS.day, fl = Math.min(1.2, SKYW.flash || 0), T = turn || 0;
      copyPal(PAL, pal); pal.bakeK.x = Math.atan2(sunDir.x, sunDir.z); pal.gunP.set(0, -50, 0, 0);
      pal.eye.set(Math.max(.5, cam.globalPosition.y), Math.max(0, cam.radius - 150), 0, 0);
      if (pal.storm.w < 9) pal.storm.w -= T;
      { const c = Math.cos(T), n = Math.sin(T), x = pal.stormB.z, z = pal.stormB.w; pal.stormB.z = x * c - z * n; pal.stormB.w = x * n + z * c; }
      mix3(sun.diffuse, D.sun, X.sun, s); sun.intensity = lerp(D.I, X.I, s) + 1.3 * fl; mix3(hemi.diffuse, D.up, X.up, s); mix3(hemi.groundColor, D.down, X.down, s); hemi.intensity = lerp(D.hemi, X.hemi, s) + .5 * fl; { const k = lerp(DIM[turn == null ? 'dawn' : light] ?? 1, 1, api.adapt); hemi.intensity *= k; sun.intensity *= k; }
      api.fillK[0] = hemi.intensity / .6; api.shipK = turn == null ? 1 : Math.max(.15, Math.min(1.5, seaLamp.intensity / 3 / (sun.intensity / 1.75)));
      // what the lit water, its foam and the leaves give back, against the morning's
      for (const c of ['r', 'g', 'b']) gleam[c] = Math.min(1.15, Math.pow((hemi.diffuse[c] * hemi.intensity + sun.diffuse[c] * sun.intensity * .35) / 1.04, 1.4));
      // the haze: the sky's own, on the bearing looked along, as the battle's ships have it
      cam.getDirectionToRef(V3.Forward(), fwd); const h = hazeColor(Math.atan2(fwd.x, fwd.z) - Math.atan2(sunDir.x, sunDir.z), haze);
      if (turn == null) scene.fogColor.set(.8, .79, .76);
      else if (h) { const g = i => Math.pow(Math.max(0, lerp(haze[i], [PAL.hor.x, PAL.hor.y, PAL.hor.z][i], s)) * api.outK, 1 / 2.2); scene.fogColor.set(g(0), g(1), g(2)); }
      scene.fogDensity = lerp(D.fog, X.fog, s);
      const ip = pipe.imageProcessing, sp = seaPipe.imageProcessing;
      ip.exposure = sp.exposure * OPEN; ip.contrast = sp.contrast; ip.vignetteWeight = sp.vignetteWeight; ip.vignetteColor.copyFrom(sp.vignetteColor);
      pipe.bloomThreshold = seaPipe.bloomThreshold * .62; pipe.bloomWeight = seaPipe.bloomWeight;
      for (const k of ['globalSaturation', 'midtonesHue', 'midtonesDensity', 'shadowsHue', 'shadowsDensity', 'highlightsExposure', 'midtonesExposure']) cc[k] = grade[k];
      if (ip.colorCurves !== cc) ip.colorCurves = cc;
      for (const k in smoke) smoke[k].copyFrom(SMOKE[k]).scaleInPlace(api.outK * 1.12); glow.r = GLOW.r * api.outK * 1.12; glow.g = GLOW.g * api.outK * 1.12; glow.b = GLOW.b * api.outK * 1.12;
      air.f = turn == null ? .62 : WINDS[windIdx].f; air.ms = turn == null ? 3.5 : WINDS[windIdx].ms;
      const now = light + (s * 12 | 0) + turn + (api.adapt * 10 | 0); if (now !== last) { last = now; onChange?.(); }
    },
    /** The sea to raise: which wind's, and how much higher than usual for it. */
    get sea() { return turn == null ? 0 : WINDS[windIdx].sea; }, get waves() { return seaMul; },
    /** The battle's clock, its waves on this map (the sea shader's: way, steepness and length of each, and its phase), and its water's height at a place here. */
    get turn() { return turn; }, get origin() { return org; }, meanWind: o => o.set(-Math.sin(WIND_FROM), 0, -Math.cos(WIND_FROM)),
    get clock() { return seaClock; }, get rough() { return .7 + .3 * (turn == null ? .3 : waveScale); }, get rainK() { wet.set(api.rain * .9, seaClock % 3600, 0, 0); return wet; },
    swell(wv, ph) {
      if (turn == null) { const a0 = Math.atan2(windTo.x, windTo.z); WAVES.forEach((w, i) => { const a = a0 + w[0] * D2R; wv.set([Math.sin(a), Math.cos(a), w[2] * .3, w[1]], i * 4); ph[i] = 0; }); return; }
      const c = Math.cos(turn), n = Math.sin(turn);
      for (let i = 0; i < 5; i++) { const x = waveVec[i * 4], z = waveVec[i * 4 + 1], L = waveVec[i * 4 + 3]; wv[i * 4] = x * c - z * n; wv[i * 4 + 1] = x * n + z * c; wv[i * 4 + 2] = waveVec[i * 4 + 2]; wv[i * 4 + 3] = L; ph[i] = ((x * org.x + z * org.z) * 2 * Math.PI / L) % (2 * Math.PI); } },
    height(x, z, t) { if (turn == null) return Math.sin(t * .7 + x * .02) * .2; const c = Math.cos(turn), n = Math.sin(turn); return waveHeight(x * c + z * n + org.x, -x * n + z * c + org.z, t); },
    /** 0: as dark as the battle has the land, 1: light enough to fight by (land.ts). */
    adapt: 1,
    /** The sky's fill against the morning's; what of the sun her own ship is to have, against her materials' share; what glows (water, foam, leaves). */
    fillK: [1], shipK: 1, gleam,
    get spark() { return turn == null ? 1 : lerp(SPARK[light] ?? 1, 1, api.adapt); }, get low() { return turn == null ? 1 : lerp(LOW[light] ?? 1, 1, api.adapt); },
    get storm() { return SKYW.storm || 0; }, get rain() { return SKYW.rain || 0; }, get night() { return turn != null && light === 'night'; }, get morning() { return turn == null; },
    /** Called when the sky has changed enough for reflections to be taken again. */
    set changed(f) { onChange = f; },
  };
  return api;
}
