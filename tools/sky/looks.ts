// What is baked for each of the battle's lights (src/game/light.ts LIGHTS has the same keys, with the light on the ships
// and the sea). Change a number here, then run tools/sky/bake.cjs again.
//   sun: el its height in degrees (below 0: it has set, and lights only the high cloud), az where it stands among the
//        clouds (turning it brings other clouds round to the sunny side), I its strength, tint its colour
//   air: haze, g how tightly the haze glows round the sun, ms the light scattered more than once, ozone (more: a bluer
//        dusk), exp the picture's brightness, sat and grade its colour, horizon and horizonH a tint low down, floor the
//        light of a moonless sky
//   clouds: cover, base and height (km), dens, seed (another sky), top and under and amb the light in their shadows, lit
//        a tint on the sunlight they catch (more green and less blue turns pink to amber),
//        tall the share of towers, cell their size (km), far how much the air between hides them; cirrus: cover, alt (km)
const I = 20;
export const LOOKS = {
  // Trade wind: a clear day, deep blue overhead, white cumulus marching along the horizon
  day: { sun: { el: 36, az: 30, I, tint: [1, 1, 1] }, air: { haze: .5, g: .74, exp: .114, ms: 4.2, sat: 1.12, horizon: [1.12, 1.06, 1.24], horizonH: .1 },
    clouds: { cover: .72, base: .65, height: 2.5, dens: 30, seed: [.13, .57], top: [.62, .8, 1.05], under: [.46, .57, .7], amb: 2.1, tall: .9, cell: 3.4, far: .5 }, cirrus: { cover: .35, alt: 9 } },
  // Golden afternoon: a low gold sun, tall cloud towers lit from the side, warm haze, blue still overhead
  golden: { sun: { el: 12.6, az: 30, I, tint: [1.04, .97, .87] }, air: { haze: 1.2, g: .76, exp: .15, ms: 3.8, ozone: 1.4, sat: 1.02, grade: [1.02, .985, 1], horizon: [1.14, .95, .91], horizonH: .1 },
    clouds: { cover: .74, base: .7, height: 4.4, dens: 26, seed: [.44, .31], top: [.62, .7, .84], under: [.54, .56, .6], amb: 1.3, tall: 1.2, cell: 4.6, far: .55, lit: [.98, 1.06, .95] }, cirrus: { cover: .4, alt: 9 } },
  // Fire sunset: the sun on the sea's edge, cloud bellies on fire, a muted grey-blue above (little pink, by request)
  dusk: { sun: { el: 1.9, az: 16, I, tint: [1.05, .94, .88] }, air: { haze: 1, g: .78, exp: .42, ms: 2.4, ozone: 1.7, sat: .7, grade: [1.01, .97, .98], horizon: [1, 1.04, .93], horizonH: .1 },
    clouds: { cover: .7, base: .9, height: 2.4, dens: 18, seed: [.35, .83], top: [.32, .33, .4], under: [.34, .3, .31], amb: .46, tall: .7, cell: 4, far: .5, lit: [.88, 1.24, .9] }, cirrus: { cover: .85, alt: 8 } },
  // Afterglow: the sun just gone, soft gold low down, grey-blue above, the high cloud holding the last warmth (little pink)
  afterglow: { sun: { el: -3.2, az: 16, I, tint: [1, .99, .92] }, air: { haze: .8, g: .72, exp: 1.45, ms: 2.6, ozone: 1.7, sat: .62, grade: [.98, 1, .99], horizon: [1.03, .95, .92], horizonH: .06, floor: [.002, .003, .008] },
    clouds: { cover: .55, base: .9, height: 1.8, dens: 16, seed: [.52, .09], top: [.056, .061, .082], under: [.052, .051, .06], amb: .9, tall: .5, cell: 4, far: .4, lit: [.7, 1.24, .62] }, cirrus: { cover: .8, alt: 10.5 } },
  // Silver moon: a full moon over broken cloud with silver edges, and a properly dark night: no haze along the horizon
  night: { sun: { el: 14.5, az: 20, I: 1, tint: [.72, .85, 1.05] }, air: { haze: .4, g: .8, exp: .19, ms: 3, sat: .3, grade: [.5, .74, 1.3], horizon: [.8, .85, .95], horizonH: .08, floor: [.004, .006, .011] },
    clouds: { cover: .68, base: .7, height: 2.6, dens: 22, seed: [.91, .44], top: [.018, .025, .04], under: [.008, .012, .02], amb: 1, tall: .9, cell: 3.8, far: .5 }, cirrus: { cover: .5, alt: 9 } },
};
