// What is baked for each of the battle's lights (src/game/light.ts LIGHTS has the same keys, with the light on the ships
// and the sea). Change a number here, then run tools/sky/bake.cjs again.
//   sun: el its height in degrees (below 0: it has set, and lights only the high cloud), az where it stands among the
//        clouds (turning it brings other clouds round to the sunny side), I its strength, tint its colour
//   air: haze, g how tightly the haze glows round the sun, ms the light scattered more than once, ozone (more: a bluer
//        dusk), exp the picture's brightness, sat and grade its colour, horizon and horizonH a tint low down, floor the
//        light of a moonless sky
//   clouds: cover, base and height (km), dens, seed (another sky), top and under and amb the light in their shadows,
//        tall the share of towers, cell their size (km), far how much the air between hides them; cirrus: cover, alt (km)
const I = 20;
export const LOOKS = {
  // Trade wind: a clear day, deep blue overhead, white cumulus marching along the horizon
  day: { sun: { el: 36, az: 30, I, tint: [1, 1, 1] }, air: { haze: .5, g: .74, exp: .114, ms: 4.2, sat: 1.12, horizon: [1.12, 1.06, 1.24], horizonH: .1 },
    clouds: { cover: .72, base: .65, height: 2.5, dens: 30, seed: [.13, .57], top: [.62, .8, 1.05], under: [.46, .57, .7], amb: 2.1, tall: .9, cell: 3.4, far: .5 }, cirrus: { cover: .35, alt: 9 } },
  // Golden afternoon: a low gold sun, tall cloud towers lit from the side, warm haze, blue still overhead
  golden: { sun: { el: 12.6, az: 30, I, tint: [1.04, .97, .87] }, air: { haze: 1.2, g: .76, exp: .15, ms: 3.8, ozone: 1.4, sat: 1.18, grade: [1.03, .965, 1.02], horizon: [1.17, .93, .93], horizonH: .1 },
    clouds: { cover: .74, base: .7, height: 4.4, dens: 26, seed: [.44, .31], top: [.6, .7, .9], under: [.55, .55, .62], amb: 1.3, tall: 1.2, cell: 4.6, far: .55 }, cirrus: { cover: .4, alt: 9 } },
  // Fire sunset: the sun on the sea's edge, cloud bellies on fire, violet above
  dusk: { sun: { el: 1.9, az: 16, I, tint: [1.12, .86, .92] }, air: { haze: 1, g: .78, exp: .42, ms: 2.4, ozone: 1.9, sat: .94, grade: [1.04, .92, 1.04], horizon: [1.04, .92, .9], horizonH: .1 },
    clouds: { cover: .7, base: .9, height: 2.4, dens: 18, seed: [.35, .83], top: [.3, .28, .46], under: [.42, .26, .3], amb: .42, tall: .7, cell: 4, far: .5 }, cirrus: { cover: .85, alt: 8 } },
  // Afterglow: the sun just gone, rose and gold low down, pale blue above, the high cloud still pink
  afterglow: { sun: { el: -3.2, az: 16, I, tint: [1, .93, .95] }, air: { haze: .8, g: .72, exp: 1.5, ms: 2.6, ozone: 1.9, sat: 1.08, horizon: [1.05, .9, .92], horizonH: .06, floor: [.002, .003, .008] },
    clouds: { cover: .55, base: .9, height: 1.8, dens: 16, seed: [.52, .09], top: [.05, .055, .1], under: [.055, .045, .07], amb: .9, tall: .5, cell: 4, far: .4 }, cirrus: { cover: .8, alt: 10.5 } },
  // Silver moon: a full moon over broken cloud with silver edges, and a properly dark night: no haze along the horizon
  night: { sun: { el: 14.5, az: 20, I: 1, tint: [.72, .85, 1.05] }, air: { haze: .4, g: .8, exp: .19, ms: 3, sat: .3, grade: [.5, .74, 1.3], horizon: [.8, .85, .95], horizonH: .08, floor: [.004, .006, .011] },
    clouds: { cover: .68, base: .7, height: 2.6, dens: 22, seed: [.91, .44], top: [.018, .025, .04], under: [.008, .012, .02], amb: 1, tall: .9, cell: 3.8, far: .5 }, cirrus: { cover: .5, alt: 9 } },
};
