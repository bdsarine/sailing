// @ts-nocheck
// Sun, wind and swell state, the sky and sea meshes, and the world clock.
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { setShelter, WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene, useGPU } from './core';
import { setHeightProvider } from '../sim/waves';
import { OceanGPU } from '../render/oceanGPU';
import { laceTexture } from '../render/hullWater';
import { rippleTexture } from '../render/ripples';
import { PAL, PAL_UNIFORMS, SKY_UNIFORMS, applySky } from '../render/palette';
import { SKY, SKY_SAMPLERS, initSky } from '../render/sky';
import { W, veer, stormWanted } from './weather';

/* ================= world: sun, wind, waves ================= */
export const SUN_AZ = 228 * D2R, SUN_EL = 17 * D2R;
/** Toward the sun. Changed in place by light.ts for the time of day. */
export const sunDir = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL));
/** Wave height of the Gale's sea (x the usual sea, as the wind levels' q). The same as Fresh for now: TUNE ME. */
export const GALE_WAVES = 1.12;
/** Which sea the WebGPU FFT ocean raises for the Gale (its own levels: 0 light, 1 trade, 2 fresh). TUNE ME too. */
export const GALE_SEA = 2;
/** How much a full gust (W.gust = 1) hardens the wind: its push on the sails (f) and its speed (ms). */
export const GUST_F = .3, GUST_MS = .45;
/** The wind levels. q: the sea (wave scale); f: the push on the sails (speed, heel, belly, flags); ms: the wind's speed in
 *  m/s (smoke, spray and shot drift). f and ms of the CURRENT level (WINDS[windIdx]) are live: blown toward the gale by
 *  W.gale while a storm front comes over or blows through, and hardened by each gust (W.gust). The base values stay in BASE. */
const BASE = [{ name: 'Light', q: .5, f: .62, ms: 3.5, sub: 'Light airs from the east-north-east' },
              { name: 'Trade', q: .8, f: 1, ms: 7, sub: 'Trade wind from the east-north-east' },
              { name: 'Fresh', q: 1.12, f: 1.12, ms: 10, sub: 'Fresh trade wind, white horses about' },
              // a storm's wind: a full gale, Beaufort 8 (17-20 m/s); ships expected under short canvas
              { name: 'Gale', q: GALE_WAVES, f: 1.3, ms: 18, sub: 'A gale, the sea streaked with foam', sea: GALE_SEA }];
/** mix: 0..1 how far the wind is blown from its fair level toward the gale. It follows W.gale as a storm front comes
 *  over or blows through (by W.gale's change, so a wind chosen by hand with the Wind button stays as chosen).
 *  fairIdx: the fair wind the storm came in over, and will leave behind. */
let mix = 0, lastGale = 0, fairIdx = null;
const live = (i, k) => { if (i !== windIdx) return BASE[i][k];
  const from = BASE[fairIdx ?? (i === 3 ? 2 : i)][k], m = from + (BASE[3][k] - from) * mix;
  return m * (1 + (k === 'f' ? GUST_F : GUST_MS) * W.gust); };
export const WINDS = BASE.map((b, i) => ({ name: b.name, q: b.q, sub: b.sub, sea: b.sea ?? i, get f() { return live(i, 'f'); }, get ms() { return live(i, 'ms'); } }));
export let windIdx = 1, waveScale = .8, wf = 65 * D2R;
/** How much higher than usual for her wind the sea runs in this battle: drawn afresh for each (randomizeWind), or set by the
 *  Waves slider in the menu. */
export let seaMul = 1; const SEA_LOW = 1.2, SEA_HIGH = 1.7;
export function setSeaMul(m) { seaMul = m; ocean?.setWaveMul(m); }
export let WIND_FROM = 65 * D2R; // set at random for each battle
registerShaders(B); initSky(scene);
export const sky = B.MeshBuilder.CreateSphere('sky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
sky.infiniteDistance = true;
export const skyMat = new B.ShaderMaterial('skyM', scene, { vertex: 'skyB', fragment: 'skyB' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time', 'outK', ...PAL_UNIFORMS, ...SKY_UNIFORMS], samplers: SKY_SAMPLERS });
skyMat.setFloat('outK', 1); skyMat.backFaceCulling = false; skyMat.disableDepthWrite = true; sky.material = skyMat; sky.applyFog = false;
export const SEA = 2600, CELLS = 440;
/** The patch of sea: cells of 6 m over the middle 1200 m, of twice that beyond, where they are too far off for anyone to tell (two in five of
 *  the triangles of one even grid). Where the two meet, a large cell takes in the corner its small neighbours share, so no crack opens. */
function seaPatch() {
  const c = SEA / CELLS, H = CELLS / 2, IN = 100, at = new Map(), pos = [], idx = [];
  const v = (i, j) => { const k = i * 1000 + j; let n = at.get(k); if (n === undefined) { at.set(k, n = pos.length / 3); pos.push(i * c, 0, j * c); } return n; };
  for (let i = -IN; i < IN; i++) for (let j = -IN; j < IN; j++) { const a = v(i, j), b = v(i + 1, j), d = v(i, j + 1), e = v(i + 1, j + 1); idx.push(a, e, d, a, b, e); }
  for (let i = -H; i < H; i += 2) for (let j = -H; j < H; j += 2) { const inI = i >= -IN && i < IN, inJ = j >= -IN && j < IN; if (inI && inJ) continue;
    const ring = [v(i, j)]; if (inI && j === IN) ring.push(v(i + 1, j)); ring.push(v(i + 2, j)); if (inJ && i + 2 === -IN) ring.push(v(i + 2, j + 1)); ring.push(v(i + 2, j + 2));
    if (inI && j + 2 === -IN) ring.push(v(i + 1, j + 2)); ring.push(v(i, j + 2)); if (inJ && i === IN) ring.push(v(i, j + 1));
    // (a fan about the corner that has no such point beside it on its own side)
    const from = ring.length === 5 && ring[1] === v(i + 1, j) ? 3 : ring.length === 5 && ring[4] === v(i, j + 1) ? 2 : 0;
    for (let q = 1; q < ring.length - 1; q++) idx.push(ring[from], ring[(from + q) % ring.length], ring[(from + q + 1) % ring.length]); }
  const m = new B.Mesh('sea', scene), d = new B.VertexData(); d.positions = pos; d.indices = idx; d.applyToMesh(m); return m;
}
export const sea = seaPatch();
export const seaMat = new B.ShaderMaterial('seaM', scene, { vertex: 'sea', fragment: 'sea' },
  { attributes: ['position'], uniforms: ['world', 'viewProjection', 'time', 'waves', 'camPos', 'sunDir', 'rough', 'ships', 'shipK', 'focus', "rainK", 'shoreR', 'shoreM', ...PAL_UNIFORMS, ...SKY_UNIFORMS], samplers: ['lace', 'ripT', 'shoreT', ...SKY_SAMPLERS] });
sea.geometry?.clearCachedData?.();   // (never asked for again: 20 MB)
seaMat.setTexture('lace', laceTexture(scene));
seaMat.backFaceCulling = false; sea.material = seaMat; sea.alwaysSelectAsActiveMesh = true;
/** WebGPU: the FFT ocean replaces the Gerstner sea (which stays as the WebGL fallback). */
export const ocean = useGPU ? new OceanGPU(scene, sky, sunDir, PAL, true) : null;
if (ocean) { sea.dispose(); seaMat.dispose(); skyMat.dispose(); setHeightProvider((x, z) => ocean.heightAt(x, z)); } else if (!globalThis.__HEADLESS) seaMat.setTexture('ripT', rippleTexture(scene));
/** Where each hull is, for the sea shader: [x, z, heading, speed] x 4. */
/** The sea off San José: her shore's map (land/shelter.ts; null: no port), turned by a on this sea with its origin at (x, z). The swell
 *  dies down toward the land and the cove lies flat, for the eye and for whatever floats on it. */
let shoreTex = null, openTex = null;
export function shelterSea(map, a = 0, x = 0, z = 0) {
  if (!map) { setShelter(null); if (ocean) ocean.shoreAt(null); else if (!globalThis.__HEADLESS) { openTex ??= new B.RawTexture(new Uint8Array([255, 255, 0, 255]), 1, 1, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.NEAREST_SAMPLINGMODE);
      seaMat.setTexture('shoreT', openTex); seaMat.setVector4('shoreR', new B.Vector4(0, 0, 1, 1)); seaMat.setVector4('shoreM', new B.Vector4(1, 0, 0, 0)); } return; }
  const c = Math.cos(a), s = Math.sin(a); setShelter((X, Z) => { const dx = X - x, dz = Z - z; return map.at(dx * c - dz * s, dx * s + dz * c); });
  if (globalThis.__HEADLESS) return; const r = map.rect;
  if (!shoreTex) { shoreTex = new B.RawTexture(map.px(), r.n, r.n, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE); shoreTex.wrapU = shoreTex.wrapV = B.Texture.CLAMP_ADDRESSMODE; }
  if (ocean) ocean.shoreAt(shoreTex, r, a, x, z); else { seaMat.setTexture('shoreT', shoreTex); seaMat.setVector4('shoreR', new B.Vector4(r.x0, r.z0, r.w, r.h)); seaMat.setVector4('shoreM', new B.Vector4(c, s, x, z)); } }
shelterSea(null);
export function setSeaShips(a, k) { if (ocean) for (let i = 0; i < 4; i++) ocean.setShip(i, a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3], k[i * 4], k[i * 4 + 1], k[i * 4 + 2], k[i * 4 + 3]);
  else { seaMat.setArray4('ships', Array.from(a)); seaMat.setArray4('shipK', Array.from(k)); } }
export const POINT_WORDS = { N: 'north', E: 'east', S: 'south', W: 'west' };
export const pointName = rad => { const c = COMPASS[Math.round((((rad / D2R) % 360) + 360) % 360 / 22.5) % 16];
  return c.length === 3 ? `${POINT_WORDS[c[0]]}-${POINT_WORDS[c[1]]}${POINT_WORDS[c[2]]}` : c.split('').map(ch => POINT_WORDS[ch]).join('-'); };
export const windSub = () => `${['Light airs', 'A steady breeze', 'A fresh wind', 'A full gale'][windIdx]} from the ${pointName(WIND_FROM)}`;
const showWind = () => { $('wind').textContent = 'Wind: ' + WINDS[windIdx].name; $('sub').textContent = windSub(); };
export const sailable = (h, minOff) => { for (let i = 0; i < 36; i++) { if (Math.abs(wrap(WIND_FROM - h)) >= minOff * D2R) return h; h = wrap(h + 10 * D2R); } return h; };
export let t = 0;
export const windTo = new V3();
/** The battle's clock and wind, as a ship's sails and colours read them (s.air): a ship in another scene has her own. */
export const AIR = { get t() { return t; }, windTo };
/** Advance the clock, the swell and the gently shifting wind; a storm front brings the gale in (and takes it away). */
export function advanceWorld(dt) {
  t += dt;
  // the front: past halfway the wind is called a gale; as it blows through, the fair wind it came in over returns
  mix = Math.max(0, Math.min(1, mix + W.gale - lastGale)); lastGale = W.gale;
  if (mix > .5 && windIdx !== 3) { fairIdx = windIdx; windIdx = 3; showWind(); }
  else if (mix < .5 && windIdx === 3) { windIdx = fairIdx ?? 2; fairIdx = windIdx; showWind(); }
  if (mix <= 0 && windIdx !== 3) fairIdx = null;
  waveScale += (WINDS[windIdx].q * seaMul - waveScale) * Math.min(1, dt * .4); setWaves(WIND_FROM, waveScale);
  // the wind wanders a few degrees; in a storm it is restless, and each gust and squall swings it round a little more
  wf = WIND_FROM + Math.sin(t * .05) * 5 * D2R + Math.sin(t * .13) * 2 * D2R + W.storm * (Math.sin(t * .31) * 2 + Math.sin(t * .83) * 1) * D2R + veer;
  windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
}
/** A random wind for a fresh battle: any direction, usually a steady breeze; a gale in a storm. */
export function randomizeWind(storm = stormWanted()) {
  WIND_FROM = Math.random() * Math.PI * 2; wf = WIND_FROM;
  const fair = [0, 1, 1, 1, 2][Math.floor(Math.random() * 5)];
  // a storm battle opens in the gale; if the storm is called off, the wind falls to a fresh or steady breeze
  if (storm) { windIdx = 3; fairIdx = Math.max(1, fair); } else { windIdx = fair; fairIdx = null; }
  mix = storm ? 1 : 0; lastGale = W.gale;
  setSeaMul(SEA_LOW + Math.random() * (SEA_HIGH - SEA_LOW));
  waveScale = WINDS[windIdx].q * seaMul; setWaves(WIND_FROM, waveScale);
  windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
  showWind();
}
/** The Wind button: light, trade, fresh, gale (chosen as it is: the storm front no longer moves it until the next change). */
export function cycleWind() { windIdx = (windIdx + 1) % WINDS.length; mix = windIdx === 3 ? 1 : 0; fairIdx = null; showWind(); }
/** Keep the sea mesh centred where the camera looks and feed the sky and sea shaders. */
export function updateWorldVisuals(px, pz) {
  if (ocean) { ocean.setWind(WINDS[windIdx].sea, new V3(-Math.sin(WIND_FROM), 0, -Math.cos(WIND_FROM))); ocean.update(t, scene.activeCamera); return; } // the mean wind: the spectrum is rebuilt only when it really changes
  // pulled far back, the camera would see past the patch of sea: stretch it (coarser cells far off, where nobody can tell)
  const k = Math.max(1, (scene.activeCamera.radius || 0) / 550); sea.scaling.x = sea.scaling.z = k;
  const cell = SEA / CELLS * 2 * k; sea.position.x = Math.round(px / cell) * cell; sea.position.z = Math.round(pz / cell) * cell;
  skyMat.setVector3('sunDir', sunDir); skyMat.setFloat('time', t); for (const m of [skyMat, seaMat]) { applySky(m); m.setTexture('skyAir', SKY.air); m.setTexture('skyCl', SKY.clouds); }
  seaMat.setFloat('time', t); seaMat.setArray4('waves', Array.from(waveVec));
  seaMat.setVector3('camPos', scene.activeCamera.position); seaMat.setFloat('focus', Math.max(0, (scene.activeCamera.radius || 0) - 150)); seaMat.setVector3('sunDir', sunDir); seaMat.setFloat('rough', .7 + .3 * waveScale);
}
