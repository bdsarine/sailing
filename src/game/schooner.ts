// @ts-nocheck
// The schooner's rig (c.1760, hulls.ts SCHOONER, numbers in schooner.json): two raked masts with gaff foresail and mainsail
// (main on a long boom), a square fore topsail on the foremast (and a bare fore yard), fore staysail and jib on the bowsprit
// and short jib-boom. STUB written by the lead: placeholder spars only; the rig agent builds the sails, rigging and motion.
// s.mainPivot swings the main boom and gaff, s.topPivot the fore yards; s.forePivot (made here) the fore boom and gaff.
import { B, V3, scene } from './core';
import { spar } from './ship';

export function buildSchoonerRig(s) {
  const C = s.C, J = C.J, id = s.o.id, root = s.root;
  s.forePivot = new B.TransformNode(id + 'fp', scene); s.forePivot.parent = root; s.forePivot.position.set(0, 0, C.FORE_Z);
  s.proc.push(spar(id + 'fmast', new V3(0, .9, C.FORE_Z), new V3(0, C.FORE_TOP, C.FORE_Z), .42, .16, root));
  s.proc.push(spar(id + 'mmast', new V3(0, .9, C.MAST_Z), new V3(0, C.MAIN_TOP, C.MAST_Z), .45, .16, root));
  s.proc.push(spar(id + 'bs', new V3(...J.BOWSPRIT[0]), new V3(...J.BOWSPRIT[1]), .34, .16, root));
  s.boom = spar(id + 'boom', new V3(0, J.MAIN_BOOM.y, -.3), new V3(0, J.MAIN_BOOM.y, J.MAIN_BOOM.z1 - C.MAST_Z), .3, .22, s.mainPivot);
  s.gaff = spar(id + 'gaff', new V3(0, J.MAIN_GAFF.y0, -.3), new V3(0, J.MAIN_GAFF.y1, J.MAIN_GAFF.z1 - C.MAST_Z), .26, .16, s.mainPivot);
  s.proc.push(s.boom, s.gaff);
}

export function stepSchoonerRig(s, dt, k) { /* the rig agent fills this in */ }
