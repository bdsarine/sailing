// @ts-nocheck
// A fort's flagstaff goes over when the rampart it stands on is shot from under it: the staff (one mesh for all the forts', game/isle/town.ts drawFlags) falls
// outward and goes down after it into the ditch or the sea, and the colours with it. list: the flags as drawn ({ f: the fort, x, y, z, drop }).
const HIGH = 16;   // (drawFlags' staff of the castle; a smaller fort's is a little shorter)
export function staffs(list, colours) {
  if (!colours) return { wreck() {}, step() {} };
  const home = Float32Array.from(colours.pole.getVerticesData('position')), now = home.slice(), n = home.length / list.length; for (const f of list) f.home = { x: f.x, z: f.z }; let loose = false;
  const lay = () => { if (!loose) { loose = true; colours.pole.setVerticesData('position', now, true); } else colours.pole.updateVerticesData('position', now); };
  /** Staff i leans a (rad) over from where it stands, going (dx, dz), and has slid down by `down` (m). */
  function lean(i, a, dx, dz, down = 0) { const f = list[i], c = Math.cos(a), s = Math.sin(a); for (let k = i * n; k < (i + 1) * n; k += 3) { const x = home[k] - f.home.x, y = home[k + 1] - f.y, z = home[k + 2] - f.home.z, t = x * dx + z * dz, u = t * c + y * s; now[k] = f.home.x + x + dx * (u - t); now[k + 1] = f.y + y * c - t * s - down; now[k + 2] = f.home.z + z + dz * (u - t); } lay(); }
  return {
    /** Fort b is broken, by loss(x, z) of it at a place (damage.ts), or whole again (no loss). */
    wreck(b, loss) { list.forEach((f, i) => { if (f.f !== b) return; if (!loss) { if (f.fall !== undefined) { f.fall = undefined; f.drop = 0; f.x = f.home.x; f.z = f.home.z; lean(i, 0, 1, 0); } } else if (f.fall === undefined && loss(f.home.x, f.home.z) > .38) f.fall = 0; }); },
    step(dt) { list.forEach((f, i) => { if (f.fall === undefined || f.fall >= 2) return; f.fall = Math.min(2, f.fall + dt * (f.fall < 1 ? .25 + 1.1 * f.fall : .45)); const over = Math.min(1, f.fall), slid = f.fall - over, a = over * over * 1.75, x = f.home.x - f.f.x, z = f.home.z - f.f.z, l = Math.hypot(x, z) || 1; lean(i, a, x / l, z / l, slid * slid * 45);
      f.x = f.home.x + x / l * Math.sin(a) * HIGH * .9; f.z = f.home.z + z / l * Math.sin(a) * HIGH * .9; f.drop = f.fall >= 2 ? 400 : Math.max(f.drop || 0, HIGH * (1 - Math.cos(a)) + slid * slid * 45); }); } };   // (and then the colours are under the stones)
}
