"""Procedural textures for the ships of c.1760: the 32-gun frigate (HMS Southampton), the 74 (HMS Bellona) and the
topsail schooner's topsides. Painted the way Serres or Brooking saw a ship's side in the 1750s: big value shapes first
(the off-white tallow along the water, the broad black wales, the warm but sober oiled oak between them, the chalky blue
of the upper strakes), then broken colour inside each (every plank its own tone and temperature, sun-bleached aloft,
greyer and grimier low down, salt and dirt running down from every ledge), and a few accents (tar bleeding from the wales,
butts and treenails, worn ochre and gold).

Everything is numpy-vectorised and seeded (identical output on every run). numpy + PIL only, so it runs in the Blender
venv. The helpers (periodic noise, plank geometry, carving canvas) are imported from textures_mow.py, which is not changed.

build(tex_dir, kind)   kind in ('frigate', 'seventyfour') writes, all with final colour (use albedoColor white):
  <kind>_topside.png / _topside_n.png / _topside_mr.png   1024 x 2048. The TOPSIDES, hull UV u = z / 4 m, v = y / 12 m
      (Blender convention, v = 0 at the image's bottom row = the waterline, top row y = 12 m). Tiles left-right every 4 m.
      Bands from the ship's JSON (GUNS, rail): white stuff at the water, natural planking, broad black main wales under the
      lowest tier, (the 74: black middle wales between the tiers), natural planking through the tier(s), a black channel wale
      just above the upper ports (the channels sit on it), a thin ochre fillet, then blue upper strakes to the top of the
      ship. Rows y 9..12 m hold white stuff again: they are what a face BELOW the waterline sees when its v = y / 12 wraps
      (y -3..0), so the hull may run hull_side under water without a seam. _mr: glTF metallic-roughness (G rough, B 0).
  <kind>_deck.png / _deck_n.png   1024 x 1024 = 4 m x 4 m, planks along u (u = z / 4, v = x / 4). Holystoned oak.
  <kind>_frieze.png / _frieze_red.png / _frieze_n.png   2048 x 384: one tile = 4 m along the band (u = z / 4) by the
      band's full height (v 0 bottom .. 1 top). Drawn for a band ~0.75 m high; for a band h m high use u = z / (5.33 h) to
      keep the ornament round. Painted (flat, not carved): yellow-ochre and worn-gilt trophies of arms with laurel, linked
      by a restrained running scroll, on a blue (or red, for Spain) ground.
  <kind>_netting.png / _netting_n.png   1024 x 384 = 2 m along (u = z / 2) by the netting's height (v 0 rail .. 1 top).
      Rolled hammocks, buff and grey canvas, under tarred netting, a tarred hammock cloth along the top.
  <kind>_gilt.png / _gilt_n.png / _gilt_mr.png   512 x 512 tile ~1 m: carving in yellow ochre with gold leaf worn thin
      over the high points (mr: G roughness, B metal; never above .55 metal so it cannot go chrome).
  <kind>_bottom.png   512 x 512: white stuff for hull_bottom, u = z / 4, v = y / 12 (wraps: top rows = just below the
      water, fouled; bottom rows = just above it).
  <kind>_inner.png    1024 x 1024: red-ochre inboard planking (hull_inner), u = z / 4, v = y / 4.
  <kind>_topside_red.png   the topsides with Spanish red-ochre upper strakes instead of blue (for o.tex.hull_side).

build_schooner(tex_dir) writes:
  schooner_side.png / _side_n.png   1024 x 1024 = the sloop's hull_side UV: u = z / 4 m, v = y / 4 m (v = 0 bottom row =
      waterline). Natural oiled planking, a touch of yellow ochre; white stuff at the water (and rows y 3.3..4 = y -0.7..0
      for the wrap below the water). No wales painted: the schooner's wales follow the sheer (geometry), a v = y map cannot.
  schooner_side_rail.png / _side_rail_n.png  the same planking with the bands measured DOWN FROM THE RAIL, for a hull whose
      UV v follows the sheer: v = 1 + (y - topY(z)) / 4 (top row = rail top). Black sheer strake under the rail, the two
      black wales at the sloop's offsets (rail -0.30..-0.56 and -0.82..-0.98, build_sloop.py build_wales), thin ochre fillet.
  schooner_inner.png  red inboard, u = z / 4, v = y / 4.  schooner_deck.png / _deck_n.png  as the rated ships.

Normal maps: tangent space, OpenGL (+Y = green = up the image, toward v = 1), 8-bit RGB.
CLI: python textures_1760.py [tex_dir] [--public DIR]   (default tex_dir: tools/blender/tex)
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import textures_mow as tm  # noqa: E402  (helpers only; textures_mow is not modified)
from textures_mow import gnoise, blur, sstep, mix, hash1, normal_map, save, strakes, plank_field, wood_grain  # noqa: E402

F = np.float32
GAME = os.path.join(HERE, '..', '..', 'src', 'game')
SEEDS = {'frigate': 1757, 'seventyfour': 1760, 'schooner': 1763}

# ---------------------------------------------------------------------------------------------- palette (sRGB albedo)
# Oiled oak weathered by sun and salt: honey/ochre but sober (b/r ~ .6, not the 1660 ship's copper .43); mid values so
# the shaded side never goes black and the sunlit side never glares under the game's direct boost (directIntensity 1.6).
OAK = np.array([.545, .450, .330], F)
OAK_GREY = np.array([.53, .50, .45], F)          # boards bleached silvery
# the rated ships' topsides: oak oiled and varnished, a sober honey / yellow ochre (Serres' and Brooking's sides read
# warm, not grey-beige): mid tone about sRGB (165, 125, 80) after the weather, every strake its own tone
OAK_VARNISH = np.array([.655, .49, .305], F)
TAR = np.array([.150, .135, .118], F)            # weathered tar: black, but not a hole in the picture
PITCH = np.array([.16, .13, .10], F)             # seam pitch on natural wood (subtle)
STUFF = np.array([.80, .78, .70], F)             # 'white stuff' (tallow, sulphur, white lead), off-white
FOUL = np.array([.43, .45, .37], F)              # greyed and slimed at the waterline
BLUE = np.array([.235, .330, .420], F)           # Prussian / verdigris-tinged blue, chalky
BLUE_FADE = np.array([.42, .49, .53], F)
REDO = np.array([.47, .17, .11], F)              # red ochre (inboard, Spanish upper works)
REDO_FADE = np.array([.58, .36, .29], F)
OCHRE = np.array([.62, .51, .30], F)             # yellow-ochre paint (fillets, carving)


def _load(kind):
    return json.load(open(os.path.join(GAME, kind + '.json')))


# ---------------------------------------------------------------------------------------------- layout (rated ships)
def rated_layout(cfg):
    """Height bands (y0, y1, kind) over 0..12 m from the JSON. kinds: stuff (white stuff), plank (natural), wale, wstuff
    (tarred thick stuff between wales), chwale (channel wale), fillet (ochre), blue (upper strakes), under (wrap: white stuff
    seen from below the water)."""
    G = cfg['GUNS']
    tiers = [(g['y'] - g['h'] / 2, g['y'] + g['h'] / 2) for k, g in G.items() if k in ('lower', 'upper')]
    tiers.sort()
    lo = tiers[0]; up = tiers[-1]
    mtop = lo[0] - .10                                   # main wales: just under the lowest tier's sills
    mbot = mtop - .80
    Z = [(0, .28, 'stuff'), (.28, mbot, 'plank'),
         (mbot, mbot + .32, 'wale'), (mbot + .32, mbot + .45, 'wstuff'), (mbot + .45, mtop, 'wale')]
    y = mtop
    if len(tiers) > 1:                                   # middle wales between the tiers (the 74)
        a = lo[1] + .22; b = up[0] - .22
        Z += [(y, a, 'plank'), (a, a + .24, 'wale'), (a + .24, b - .24, 'wstuff'), (b - .24, b, 'wale')]
        y = b
    c0 = up[1] + .07; c1 = c0 + .30 if len(tiers) == 1 else c0 + .36
    ch = cfg.get('channels', {}).get('y')
    if ch: c1 = max(c1, ch)                              # the channels sit on the channel wale
    Z += [(y, c0, 'plank'), (c0, c1, 'chwale'), (c1, c1 + .045, 'fillet')]
    yb = c1 + .045
    if len(tiers) > 1:
        # the 74: her waist bulwark stays bright (varnished) from the channel wale to a black sheer moulding level with
        # the waist rail; only the upper strakes of the barricades (quarterdeck, poop, forecastle) above it are blue
        yr = min(r for _, r in cfg['rail']) + .25
        if yr - yb > .4:
            Z += [(yb, yr - .145, 'plank'), (yr - .145, yr - .045, 'chwale'), (yr - .045, yr, 'fillet')]
            yb = yr
    Z += [(yb, 8.95, 'blue'), (8.95, 9.0, 'fillet'), (9.0, 12.0, 'under')]
    info = dict(tiers=tiers, main_wales=(mbot, mtop), channel_wale=(c0, c1), blue_from=yb)
    if len(tiers) > 1: info['middle_wales'] = (lo[1] + .22, up[0] - .22)
    return Z, info


# ---------------------------------------------------------------------------------------------- shared painting
def oak_planking(H, W, ppx, ppy, X, Y, S, period, rng, base=OAK, sat=1.0, grey_amt=.28, tone_amt=.05):
    """Natural oiled oak on a strake list S; returns (col, P, g1, g2, g3)."""
    P = plank_field(Y, X, S, period, rng)
    sid = P['sid']; ns = len(S)
    g1, g2, g3 = wood_grain(H, W, ppx, ppy, rng, sid)
    tone = rng.normal(0, 1, ns)[sid][:, None] * tone_amt + (P['along'] - .5) * rng.normal(0, .045, ns)[sid][:, None]
    temp = rng.normal(0, 1, ns)[sid][:, None]
    grey = np.clip(rng.normal(0, 1, ns), 0, None)[sid][:, None]
    col = base * (1 + tone)[..., None]
    col = mix(col, col * np.array([1.035, .975, .92], F), np.clip(temp * .3, 0, 1))       # a warmer board
    col = mix(col, col * np.array([.985, 1.01, 1.03], F), np.clip(-temp * .3, 0, 1))      # a cooler one
    col = mix(col, OAK_GREY * (1 + tone)[..., None], np.clip(grey * grey_amt, 0, .5))     # weathered silvery
    col = col * (1 + .025 * g1 + .012 * g2 + .045 * g3)[..., None]
    lum = col.mean(-1, keepdims=True)
    col = lum + (col - lum) * sat
    return col, P, g1, g2, g3


def knots(col, X, Y, period, rng, n, y0, y1, mask):
    k = np.zeros(col.shape[:2], F)
    for _ in range(n):
        kx, ky = rng.uniform(0, period), rng.uniform(y0, y1)
        dx = ((X - kx + period / 2) % period - period / 2) / .03; dy = (Y - ky) / .02
        k += np.exp(-(dx * dx + dy * dy)) + .3 * np.exp(-(dx * dx / 9 + dy * dy / 2))
    return mix(col, np.array([.33, .25, .17], F), np.clip(k, 0, 1) * .5 * mask)


def weather(col, H, W, ppx, ppy, X, Y, rng, sources, low=0.3, top=6.0):
    """Light and weather over the side: broad warm/cool shapes, browner low down, bleached aloft, dirt and salt running
    down from every ledge in `sources` (heights), gated so runs start and stop. Returns (col, dark, salt)."""
    big = gnoise(H, W, .45 * ppy, .5 * ppx, rng); mid = gnoise(H, W, .12 * ppy, .2 * ppx, rng)
    wc = gnoise(H, W, .35 * ppy, .45 * ppx, rng)
    col = mix(col, col * np.array([1.035, .985, .94], F), np.clip(wc, 0, 1) * .45)
    col = mix(col, col * np.array([.97, 1.0, 1.03], F), np.clip(-wc, 0, 1) * .45)
    col = col * (1 + .05 * big + .025 * mid + .02 * gnoise(H, W, .04 * ppy, .08 * ppx, rng))[..., None]
    col = mix(col, col * np.array([.90, .89, .89], F), sstep(low + 1.0, low, Y) * .5)      # grimier just above the water
    col = mix(col, col * np.array([.97, .99, 1.02], F) + .025, sstep(top - 2.5, top, Y) * .45)  # bleached aloft
    sv1 = gnoise(H, W, .35 * ppy, .016 * ppx, rng); sv2 = gnoise(H, W, .9 * ppy, .05 * ppx, rng)
    sv = .55 * sv1 + .45 * sv2
    gate = np.clip(gnoise(H, W, .25 * ppy, .2 * ppx, rng) * .8 + .55, 0, 1)
    under = np.zeros_like(Y)
    for s in sources:
        d = s - Y
        under = np.maximum(under, np.where(d > 0, np.exp(-np.clip(d, 0, None) / .55), 0))
    amt = .3 + .7 * under
    dark = np.clip((sv - .85) * 1.2, 0, 1) * amt * gate
    salt = np.clip((-sv - 1.15) * 1.2, 0, 1) * (amt * .5 + .5) * gate
    col = mix(col, col * np.array([.70, .68, .66], F), dark * .45)
    col = mix(col, np.array([.70, .69, .65], F), salt * .22)
    return col, dark, salt, big, mid


def tar_runs(col, H, W, ppx, ppy, Y, rng, edges, amt=.5):
    """Short dark runs of tar bled from the bottom edge of each black band."""
    tv = gnoise(H, W, .12 * ppy, .018 * ppx, rng)
    for y0 in edges:
        d = y0 - Y
        run = np.exp(-np.clip(d, 0, None) / (.08 + .25 * np.clip(tv - 1.2, 0, 1))) * (d > 0) * np.clip((tv - 2.1) * 1.2, 0, 1)
        col = mix(col, TAR * .9, run * amt)
    return col


def tar_paint(H, W, ppx, ppy, f, g1, seam, salt, rng, base=TAR):
    """Weathered tarred timber: dusty, salted, the round of the timber catching a little light."""
    wv = gnoise(H, W, .03 * ppy, .25 * ppx, rng)
    t = base * (1 + .16 * g1 + .12 * wv)[..., None]
    t = mix(t, np.array([.25, .235, .21], F), np.clip(wv - .7, 0, 1) * .5)
    t = mix(t, np.array([.44, .43, .40], F), salt * .35)
    t = t * (.9 + .22 * sstep(.35, 1, f) * np.sin(np.pi * f))[..., None]
    return mix(t, base * .7, (1 - seam) * .7)


def paint_ground(H, W, ppx, ppy, f, rng, g0, gfade, wood, sid=None):
    """Painted plank (blue or red ochre): chalky, sun-faded unevenly along each strake, brush streaks along the plank,
    worn to the grey wood on the edges and in a few patches."""
    pn1 = gnoise(H, W, .012 * ppy, .02 * ppx, rng); pn2 = gnoise(H, W, .05 * ppy, .45 * ppx, rng)
    br = gnoise(H, W, .003 * ppy, .12 * ppx, rng)                                         # brush strokes
    st = 0 if sid is None else rng.normal(0, 1, int(sid.max()) + 1)[sid][:, None]         # each strake repainted apart
    c = g0 * (1 + .045 * pn2 + .025 * pn1 + .035 * br + .035 * st)[..., None]
    c = mix(c, gfade, np.clip(.32 + .14 * pn2 + .08 * st + .15 * f, 0, 1) * .5)           # faded, chalky
    c = mix(c, c * .84, sstep(.3, 0, f) * .3)                                               # grime under each strake
    wear = np.clip((pn1 * .8 + gnoise(H, W, .03 * ppy, .06 * ppx, rng) * .5 - 2.2) * 2.0, 0, 1) * (.2 + .8 * sstep(.25, 0, np.minimum(f, 1 - f)))
    c = mix(c, mix(wood, OAK_GREY * .9, .5), wear * .6)
    return c, wear


def stuff_paint(H, W, ppx, ppy, X, Y, rng, ytop):
    """White stuff: off-white tallow mixture, streaky and lumpy, greyed and slimed toward the water, a ragged top edge."""
    n1 = gnoise(H, W, .02 * ppy, .06 * ppx, rng); n2 = gnoise(H, W, .1 * ppy, .2 * ppx, rng)
    c = STUFF * (1 + .04 * n1 + .05 * n2)[..., None]
    c = mix(c, c * np.array([.97, .97, .93], F), np.clip(n2, 0, 1) * .5)
    return c, n1, n2


# ---------------------------------------------------------------------------------------------- topsides (rated)
def topsides(kind, W=1024, H=2048, upper='blue'):
    cfg = _load(kind)
    rng = np.random.default_rng(SEEDS[kind])
    ppx = W / 4.0; ppy = H / 12.0
    X = ((np.arange(W) + .5) / ppx)[None, :].astype(F)
    Y = ((H - np.arange(H) - .5) / ppy)[:, None].astype(F)
    Z, L = rated_layout(cfg)
    S = strakes(Z, rng, width=.28)
    kinds = np.array([s[2] for s in S])
    col, P, g1, g2, g3 = oak_planking(H, W, ppx, ppy, X, Y, S, 4.0, rng, base=OAK_VARNISH, grey_amt=.15, tone_amt=.065)
    sid, f = P['sid'], P['f']
    kd = kinds[sid][:, None]
    is_plank = kd == 'plank'; is_black = np.isin(kd, ('wale', 'wstuff', 'chwale'))
    is_blue = kd == 'blue'; is_fil = kd == 'fillet'; is_stuff = np.isin(kd, ('stuff', 'under'))
    col = knots(col, X, Y, 4.0, rng, 8, .4, 8.8, is_plank | is_blue)
    oak = col.copy()                                                                       # bare wood (for wear)

    # weather over the whole side
    blacks = [(a, b) for a, b, k in Z if k in ('wale', 'chwale')]
    srcs = [a for a, b in blacks] + [t[0] for t in L['tiers']] + [L['blue_from']]
    top = max(r for _, r in cfg['rail'])
    col, dark, salt, big, mid = weather(col, H, W, ppx, ppy, X, Y, rng, srcs, low=.28, top=top)
    # a golden, sun-warmed mid-side and the port band dirtied by the guns' smoke and the crew
    col = mix(col, col * np.array([1.02, 1.0, .965], F), sstep(L['main_wales'][1], L['main_wales'][1] + 1.0, Y) * .5)
    # (no painted tar runs: at texture scale they read as scratches; the weather streaks carry the dirt)

    # seams, butts, fastenings: subtle on oiled wood (the normal map carries the relief)
    seam = np.clip(P['dseam'] / .004, 0, 1); butt = np.clip(P['dbutt'] / .003, 0, 1)
    gap = np.minimum(seam, butt)
    sv = .5 + .5 * np.clip(.5 + .3 * gnoise(H, W, 2, .3 * ppx, rng), 0, 1)
    col = mix(col, PITCH, (1 - gap) * .55 * sv)
    col = col * (1 + .035 * sstep(.8, 1, f) - .045 * sstep(.2, 0, f))[..., None]
    nailc = mix(col * .84, col * 1.06, P['nid'][..., None])
    col = mix(col, nailc, P['nail'] * .35 * (is_plank | is_blue))

    # black bands
    tar = tar_paint(H, W, ppx, ppy, f, g1, seam, salt, rng)
    tar = mix(tar, tar * .82, dark * .4)
    col = np.where(is_black[..., None], tar, col)
    # iron bolts in the wales, rust weeping a little
    bolt = P['nail'] * is_black
    col = mix(col, np.array([.22, .15, .10], F), bolt * .45)

    # blue (or red) upper strakes
    g0, gf = (BLUE, BLUE_FADE) if upper == 'blue' else (REDO, REDO_FADE)
    pc, wear = paint_ground(H, W, ppx, ppy, f, rng, g0, gf, oak * .95, sid)
    pc = mix(pc, pc * .72, (1 - gap) * .7)
    pc = mix(pc, pc * np.array([.75, .74, .73], F), dark * .45)
    pc = mix(pc, np.array([.62, .64, .64], F), salt * .25)
    pc = mix(pc, pc * 1.04 + .02, sstep(top - 2, top, Y) * .5)
    col = np.where(is_blue[..., None], pc, col)

    # ochre fillets: a thin painted moulding
    fc = OCHRE * (1 + .08 * gnoise(H, W, .01 * ppy, .1 * ppx, rng))[..., None] * (.82 + .25 * np.sin(np.pi * f) ** .7)[..., None]
    col = np.where(is_fil[..., None], fc, col)

    # white stuff: at the water (0..~.28 m, ragged top) and the wrap band (y 9..12 seen as y -3..0)
    sc, sn1, sn2 = stuff_paint(H, W, ppx, ppy, X, Y, rng, .28)
    ywrap = np.where(Y > 8.97, Y - 12.0, Y)                                                # height the texel stands for
    edge = .28 + .006 * gnoise(H, W, .02 * ppy, .2 * ppx, rng) + .004 * big
    foul = sstep(-.9, .05, ywrap) * (.55 + .45 * np.clip(.5 + .5 * sn2, 0, 1))
    sc = mix(sc, FOUL * (1 + .06 * sn1)[..., None], foul * .55)
    sc = mix(sc, np.array([.30, .34, .24], F), sstep(-.35, -.05, ywrap) * sstep(.1, -.05, ywrap) * np.clip(.4 + .6 * mid, 0, 1) * .45)
    stuff_m = np.where(Y > 8.97, 1.0, sstep(edge + .015, edge - .015, Y)).astype(F)
    # a dark wet line where the stuff meets the wood, and the wood just above it stained
    col = mix(col, col * np.array([.72, .72, .70], F), sstep(edge + .25, edge, Y) * (Y < 8.9) * .55)
    col = mix(col, sc, stuff_m)
    alb = np.clip(col, 0, 1)

    # roughness: oiled wood matte, tar a little glossier, paint chalky, tallow dull
    r = np.full((H, W), .80, F) + .04 * mid
    r = np.where(is_black, .68 + .06 * np.clip(salt + dark, 0, 1), r)
    r = np.where(is_blue | is_fil, .84, r)
    r = r + (.88 - r) * stuff_m
    mr = np.stack([np.ones_like(r), np.clip(r, 0, 1), np.zeros_like(r)], -1)

    # relief (metres)
    rnd = 1 - (1 - np.clip(P['dseam'] / .02, 0, 1)) ** 2
    rb = 1 - (1 - np.clip(P['dbutt'] / .02, 0, 1)) ** 2
    hp = .0022 * rnd * rb - .0025 * (1 - gap) + .00025 * g1 + .00012 * g2 + .0003 * g3
    hp -= .0007 * np.clip(1 - P['nr'], 0, 1) * (P['nr'] < 1)
    hw = .006 * np.sin(np.pi * f) ** .5 + .0003 * g1 - .002 * (1 - seam)
    hgt = np.where(is_black, hw, hp)
    hgt = np.where(is_blue, hp * .8 - .0004 * wear, hgt)
    hgt = np.where(is_fil, .004 * np.sin(np.pi * f) ** .6, hgt)
    hgt = hgt + (.0006 * sn1 + .0004 * sn2 - hgt) * stuff_m
    nrm = normal_map(hgt.astype(F), ppx, ppy, 1.0)
    return alb, nrm, mr, L


# ---------------------------------------------------------------------------------------------- deck
def deck(N=1024, seed=1761):
    """Holystoned oak: pale grey-brown, grain raised by scrubbing, tarred seams, fastenings over the beams, water and
    grime stains, tar spots. Planks ~.25 m wide along u; tile = 4 m x 4 m."""
    rng = np.random.default_rng(seed)
    pp = N / 4.0
    X = ((np.arange(N) + .5) / pp)[None, :].astype(F)
    Y = ((N - np.arange(N) - .5) / pp)[:, None].astype(F)
    n = 16
    w = rng.uniform(.9, 1.1, n); w = w / w.sum() * 4
    e = np.concatenate([[0], np.cumsum(w)])
    S = [(e[i], e[i + 1], 'plank') for i in range(n)]
    P = plank_field(Y, X, S, 4.0, rng, frame=1.0, butts_per=2)
    sid, f = P['sid'], P['f']
    g1, g2, g3 = wood_grain(N, N, pp, pp, rng, sid)
    tone = rng.normal(0, 1, n)[sid][:, None] * .045 + (P['along'] - .5) * rng.normal(0, .05, n)[sid][:, None]
    temp = rng.normal(0, 1, n)[sid][:, None]
    base = np.array([.60, .565, .50], F)
    col = base * (1 + tone)[..., None]
    col = mix(col, col * np.array([1.03, 1.0, .94], F), np.clip(temp * .4, 0, 1))
    col = mix(col, col * np.array([.97, 1.0, 1.03], F), np.clip(-temp * .4, 0, 1))
    col = col * (1 + .03 * g1 + .025 * g2 + .045 * g3)[..., None]
    big = gnoise(N, N, .5 * pp, .5 * pp, rng); mid = gnoise(N, N, .12 * pp, .25 * pp, rng)
    col = col * (1 + .035 * big)[..., None]
    stain = np.clip((mid * .7 + big * .5 - .7) * 1.2, 0, 1)
    col = mix(col, col * np.array([.82, .81, .80], F), stain * .45)
    clean = np.clip((-mid * .6 - big * .6 - .9) * 1.2, 0, 1)
    col = mix(col, np.array([.70, .67, .61], F), clean * .35)
    sv = gnoise(N, N, 1.5, .25 * pp, rng)
    seamw = .0045 + .0015 * np.clip(sv, -1, 2)
    seam = np.clip(P['dseam'] / seamw, 0, 1); butt = np.clip(P['dbutt'] / .003, 0, 1)
    gap = np.minimum(seam, butt)
    col = mix(col, np.array([.10, .09, .08], F), (1 - gap) * .9)
    smear = np.clip(1 - P['dseam'] / .012, 0, 1) * np.clip((sv - .8) * 1.5, 0, 1)
    col = mix(col, col * .72, smear * .55)
    nail = P['nail']; nc = mix(col * .78, col * .6, P['nid'][..., None])
    col = mix(col, nc, nail * .55)
    for _ in range(12):
        sx, sy, r = rng.uniform(0, 4), rng.uniform(0, 4), rng.uniform(.006, .02)
        dx = (X - sx + 2) % 4 - 2; dy = (Y - sy + 2) % 4 - 2
        sp = np.clip((r - np.sqrt(dx * dx + dy * dy * 1.6)) / .003, 0, 1)
        col = mix(col, np.array([.13, .11, .09], F), sp * .65)
    alb = np.clip(col, 0, 1)
    rnd = 1 - (1 - np.clip(P['dseam'] / .012, 0, 1)) ** 2
    rb = 1 - (1 - np.clip(P['dbutt'] / .012, 0, 1)) ** 2
    hgt = .0015 * rnd * rb - .002 * (1 - gap) + .0003 * g1 + .00018 * g2 + .0002 * g3 - .0004 * nail
    return alb, normal_map(hgt, pp, pp, 1.0)


# ---------------------------------------------------------------------------------------------- painted frieze
def _laurel(C, path, leaf, level, rng, both=True):
    """A laurel spray: paired pointed leaves along a curved stem."""
    p = np.asarray(path, np.float64)
    C.tube(p, leaf * .12, level=level)
    t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    nrm = np.stack([-t[:, 1], t[:, 0]], 1)
    n = len(p)
    for i in range(2, n, 3):
        sc = leaf * (1.1 - .5 * i / n)
        for sgn in ((1, -1) if both else (1,)):
            d = t[i] * .7 + nrm[i] * sgn * .8; d /= np.linalg.norm(d)
            m = np.stack([p[i] + d * sc * k for k in np.linspace(0, 1, 9)], 0)
            poly = tm._leaf_poly(m, sc * .22 * np.sin(np.pi * np.linspace(0, 1, 9)) ** .8, sc * .22 * np.sin(np.pi * np.linspace(0, 1, 9)) ** .8)
            C.poly(poly, level=level + 1)
    return C


def _cannon(C, x0, y0, ang, L, r, level):
    """A gun barrel seen side-on: tapering from the breech (x0, y0) along `ang`, reinforce rings, a muzzle swell and
    the cascabel knob behind the breech."""
    d = np.array([np.cos(ang), np.sin(ang)]); p0 = np.array([x0, y0])
    tt = np.linspace(0, 1, 40)
    C.tube([tuple(p0 + d * L * t) for t in tt], r * (1 - .38 * tt), level=level)
    for t, k in ((.04, 1.18), (.3, 1.1), (.55, 1.0), (.97, .95)):
        C.tube([tuple(p0 + d * L * t)], r * k * (1 - .38 * t) * 1.05, level=level + 1)
    C.tube([tuple(p0 - d * r * 1.1)], r * .5, level=level + 1)


def _flag(C, sx, sy, sgn, s, level):
    """A flag on a staff, the cloth falling outward in two soft folds."""
    tt = np.linspace(0, 1, 30)
    dx = sgn * s * .78 * tt
    top = np.stack([sx + dx, sy + s * (.10 * np.sin(tt * 5.5) + .30 * tt * tt)], 1)
    bot = np.stack([sx + dx + sgn * s * .1 * tt, sy + s * (.55 - .05 * tt + .10 * np.sin(tt * 5.5 + .8) + .25 * tt * tt)], 1)
    C.poly([tuple(q) for q in top] + [tuple(q) for q in bot[::-1]], level=level)
    for k in (.35, .7):
        C.line([tuple(q) for q in (top * (1 - k) + bot * k)][3:], s * .016)


def _trophy(C, cx, cy, s, kind, rng):
    """A trophy of arms in the 1750s manner, painted: a small oval cartouche with a scrolled crest; behind it two flags
    on crossed staffs rising and falling outward; below, two guns crossed (kind 0) or an anchor and crossed pikes
    (kind 1); a laurel spray each side at the foot."""
    for sgn in (-1, 1):                                                                 # crossed staffs + flags
        a = np.radians(-90 + sgn * 36)                                                  # up and outward
        x0, y0 = cx - np.cos(a) * s * .55, cy - np.sin(a) * s * .55
        x1, y1 = cx + np.cos(a) * s * 1.2, cy + np.sin(a) * s * 1.2
        C.tube(list(zip(np.linspace(x0, x1, 30), np.linspace(y0, y1, 30))), s * .036, level=1)
        C.poly([(x1 + np.cos(a) * s * .14, y1 + np.sin(a) * s * .14), (x1 - np.sin(a) * s * .05, y1 + np.cos(a) * s * .05),
                (x1 + np.sin(a) * s * .05, y1 - np.cos(a) * s * .05)], level=2)        # spear-head finial
        _flag(C, x1 - np.cos(a) * s * .1, y1 - np.sin(a) * s * .1, sgn, s, 2)
    if kind == 0:
        for sgn in (-1, 1):                                                             # guns crossed below
            a = np.radians(90 - sgn * 40)                                               # pointing down and outward
            _cannon(C, cx - np.cos(a) * s * .62, cy + s * .05 - np.sin(a) * s * .62, a, s * 1.6, s * .12, 3)
        for j, (dx, dy) in enumerate(((-.12, 0), (0, 0), (.12, 0), (-.06, -.1), (.06, -.1))):   # shot
            C.tube([(cx + dx * s, cy + s * (1.0 + dy))], s * .06, level=5)
    else:
        C.tube([(cx, cy - s * .65 + k * s * 1.55 / 30) for k in range(31)], s * .05, level=3)   # anchor shank
        C.tube([(cx + (k / 30 - .5) * s * .9, cy - s * .5) for k in range(31)], s * .045, level=4)  # stock
        C.tube([(cx, cy - s * .78)], s * .08, level=4)                                 # ring
        arc = [(cx + np.sin(t) * s * .45, cy + s * .55 + np.cos(t) * s * .35) for t in np.linspace(-2.0, 2.0, 40)]
        C.tube(arc, s * .05, level=3)
        for sgn, (ex, ey) in ((-1, arc[0]), (1, arc[-1])):                              # flukes
            C.poly([(ex - sgn * s * .02, ey - s * .2), (ex + sgn * s * .16, ey - s * .02), (ex - sgn * s * .03, ey + s * .07)], level=4)
        for sgn in (-1, 1):                                                             # crossed pikes
            a = np.radians(90 - sgn * 32); tt = np.linspace(-.9, .9, 30)
            px_, py_ = cx + np.cos(a) * s * 1.2 * tt, cy + s * .35 + np.sin(a) * s * 1.2 * tt
            C.tube(list(zip(px_, py_)), s * .032, level=2)
            ex, ey = px_[-1], py_[-1]
            C.poly([(ex + np.cos(a) * s * .18, ey + np.sin(a) * s * .18), (ex - np.sin(a) * s * .05, ey + np.cos(a) * s * .05),
                    (ex + np.sin(a) * s * .05, ey - np.cos(a) * s * .05)], level=3)
    for sgn in (-1, 1):                                                                 # laurel sprays
        tt = np.linspace(0, 1, 22)
        path = np.stack([cx + sgn * s * (.25 + 1.0 * tt), cy + s * (.55 - .2 * tt) - s * .35 * np.sin(np.pi * tt * .9)], 1)
        _laurel(C, path, s * .22, 5, rng)
    th = np.linspace(0, 2 * np.pi, 80, endpoint=False)                                 # cartouche
    C.poly([(cx + np.cos(t) * s * .31, cy + np.sin(t) * s * .38) for t in th], level=7)
    C.poly([(cx + np.cos(t) * s * .23, cy + np.sin(t) * s * .29) for t in th], level=8)
    C.line([(cx + np.cos(t) * s * .27, cy + np.sin(t) * s * .335) for t in np.append(th, th[0])], s * .018)
    for sgn in (-1, 1):
        sp = tm.spiral(cx + sgn * s * .17, cy - s * .44, cx, cy - s * .38, turns=1.0, decay=.35, forward=sgn, n=50)
        C.tube(sp, s * .035 * (1 - np.linspace(0, .6, len(sp))), level=9)
    C.tube([(cx, cy - s * .47)], s * .06, level=9)


def frieze_ornament(W, H, seed):
    """Mask, relief and line work of the frieze ornament (periodic in x): two trophies per 4 m tile (guns, then anchor),
    each flanked by a low running acanthus scroll that springs from it and meets its mirror half-way to the next trophy
    at a rosette."""
    rng = np.random.default_rng(seed)
    C = tm.Carver(W, H, ss=2); Ws, Hs = C.W, C.H
    s = Hs * .30
    for i, kind in enumerate((0, 1)):
        _trophy(C, Ws * (.25 + .5 * i), Hs * .5, s, kind, rng)
    for i in range(2):                                                                  # rosettes at the joins
        x = Ws * (.5 * i); y = Hs * .5
        for j in range(6):
            a = j * np.pi / 3
            C.tube([(x + np.cos(a) * Hs * .045, y + np.sin(a) * Hs * .045)], Hs * .03, level=4)
        C.tube([(x, y)], Hs * .03, level=5)
    mk, rel, ve = C.result(max(1.0, H * .02))
    # the scroll: one period over the stretch from the trophy's flank to the join, mirrored on the other side
    seg = int(W * .17); x0 = int(W * .075)                                            # trophy flank .325 W .. join .5 W
    hs = int(H * .6)
    smk, srel, sve = tm.scrollwork(seg, hs, 1, seed + 5, ss=2, density=.8)
    pad = (H - hs) // 2
    SM = np.zeros((H, W), F); SR = np.zeros((H, W), F); SV = np.zeros((H, W), F)
    for c in (int(W * .25), int(W * .75)):
        for sgn in (1, -1):
            m_, r_, v_ = (smk, srel, sve) if sgn > 0 else (smk[:, ::-1], srel[:, ::-1], sve[:, ::-1])
            a0 = c + x0 if sgn > 0 else c - x0 - seg
            cols = (np.arange(seg) + a0) % W
            SM[pad:pad + hs, cols] = np.maximum(SM[pad:pad + hs, cols], m_)
            SR[pad:pad + hs, cols] = np.maximum(SR[pad:pad + hs, cols], r_ * .75)
            SV[pad:pad + hs, cols] = np.maximum(SV[pad:pad + hs, cols], v_)
    M = np.maximum(mk, SM); R = np.maximum(rel, SR); V = np.maximum(ve, SV)
    return M, R, V


def frieze(W=2048, H=384, seed=1759, ground='blue'):
    """Painted frieze: the ornament painted in yellow ochre with shadows of raw umber and highlights of pale gold, a
    little leaf on the high lights worn to the ochre; soft broken edges as a ship-painter's brush leaves them; thin ochre
    fillets top and bottom; the ground chalky blue (or red), faded and grimy. Returns albedo, normal, mask."""
    rng = np.random.default_rng(seed)
    M, R, V = frieze_ornament(W, H, seed)
    # painterly edge: break the mask edge with noise so it is not a clean vector outline
    en = gnoise(H, W, 1.2, 1.2, rng)
    Mb = np.clip((blur(M, 1.0) - .5 + .07 * en) * 3.0 + .5, 0, 1)
    yy = ((np.arange(H) + .5) / H)[:, None]
    # fillets
    fil = np.clip(1 - np.minimum(np.abs(yy - .05), np.abs(yy - .95)) / .022, 0, 1) ** .5
    fil = np.broadcast_to(fil, (H, W)).astype(F)
    # painted modelling: light from the upper left, read from the relief
    Rb = blur(R, 2.0)
    gx = np.roll(Rb, -2, 1) - np.roll(Rb, 2, 1); gy = np.roll(Rb, -2, 0) - np.roll(Rb, 2, 0)
    light = np.clip(.5 - 3.5 * (gx * .6 + gy * .8), 0, 1)                                 # 1 lit, 0 shadowed
    n1 = gnoise(H, W, 1.0, 3.0, rng); n2 = gnoise(H, W, 6, 10, rng); n3 = gnoise(H, W, 2, 2, rng)
    brush = gnoise(H, W, .8, 5.0, rng)
    shade = np.clip(light * .8 + .25 * Rb + .06 * brush + .05 * n2, 0, 1)
    orn = mix((.34, .24, .11), (.66, .52, .27), np.clip(shade * 1.4, 0, 1))              # umber -> ochre
    orn = mix(orn, (.86, .74, .45), np.clip((shade - .62) * 2.5, 0, 1) * .8)             # pale gold lights
    leaf = np.clip((shade - .7) * 3 + .3 * n3, 0, 1) * np.clip(.6 + .5 * n2, 0, 1)
    orn = mix(orn, (.80, .64, .33), leaf * .35)                                           # worn leaf on the lights
    orn = mix(orn, (.28, .19, .09), V * .55)                                              # drawn lines
    orn = orn * (1 + .04 * n1)[..., None]
    filc = mix((.40, .30, .14), (.74, .60, .33), fil)
    # ground
    g0, gf = (BLUE * np.array([.92, .95, 1.0], F), BLUE_FADE) if ground == 'blue' else (REDO, REDO_FADE)
    pn1 = gnoise(H, W, 5, 6, rng); pn2 = gnoise(H, W, 10, 140, rng)
    gc = g0 * (1 + .045 * pn2 + .03 * pn1 + .03 * brush)[..., None]
    gc = mix(gc, gf, np.clip(.3 + .12 * pn2 + .2 * (1 - yy), 0, 1) * .5)
    gc = mix(gc, gc * .75, sstep(.7, 1, yy) * .45)                                        # grimier at the foot
    halo = np.clip(blur(Mb, 2.5) * 1.5 - Mb, 0, 1)
    gc = mix(gc, gc * .8, halo * .35)                                                     # the painter's soft shadow
    wood = np.array([.53, .44, .32], F) * (1 + .05 * gnoise(H, W, 1, 40, rng))[..., None]
    wear = np.clip((pn1 * .7 + pn2 * .5 - 1.8) * 2, 0, 1) * (.3 + .7 * sstep(.25, 0, np.minimum(yy, 1 - yy)))
    sv = gnoise(H, W, 40, 2.5, rng)
    col = mix(gc, orn, Mb)
    col = mix(col, filc, (np.abs(yy - .5) > .42) * np.clip(fil * 1.5, 0, 1))
    col = mix(col, col * .75, np.clip((sv - 1.5) * 1.5, 0, 1) * .3)                     # dirt runs
    col = mix(col, wood, wear * .7)
    alb = np.clip(col, 0, 1)
    hgt = .0006 * Mb + .0004 * R - .0003 * wear + .00015 * brush
    pp = W / 4.0
    nrm = normal_map(hgt.astype(F), pp, H / .75, 1.0, wrap_y=False)
    return alb, nrm, Mb


# ---------------------------------------------------------------------------------------------- hammock netting
def netting(W=1024, H=384, seed=1758):
    """Rolled hammocks stowed upright side by side in the netting troughs, buff, grey and dirty-white canvas, each roll
    lashed with a few turns; tarred netting over them in a diamond mesh; a tarred hammock cloth along the top.
    Tile 2 m along (u = z / 2) x the netting's height (v 0 at the rail .. 1 at the top)."""
    rng = np.random.default_rng(seed)
    ppx = W / 2.0
    X = ((np.arange(W) + .5) / ppx)[None, :].astype(F)               # metres along
    V = ((H - np.arange(H) - .5) / H)[:, None].astype(F)             # 0 bottom .. 1 top
    hm = .6                                                          # netting height assumed (m) for shapes
    # rolls: widths .18-.26 m, packed, slightly leaning and lumpy
    widths = rng.uniform(.18, .26, 14); widths *= 2.0 / widths.sum()
    edges = np.concatenate([[0], np.cumsum(widths)])
    lean = rng.uniform(-.03, .03, len(widths))
    xs = X - (V - .5) * lean[np.clip(np.searchsorted(edges, X[0], side='right') - 1, 0, len(widths) - 1)][None, :]
    xs = xs + .006 * gnoise(H, W, 40, 6, rng)
    rid = np.clip(np.searchsorted(edges, xs % 2.0, side='right') - 1, 0, len(widths) - 1)
    e0 = edges[rid]; w = widths[rid]
    fx = np.clip(((xs % 2.0) - e0) / w, 0, 1)
    roundx = np.sin(np.pi * fx)                                      # the roll's curvature
    tops = rng.uniform(.80, .9, len(widths))[rid]
    inroll = sstep(tops + .02, tops - .02, V)
    tone = rng.uniform(0, 1, len(widths))
    pal = np.array([[.68, .62, .50], [.58, .56, .51], [.70, .67, .59], [.63, .56, .44], [.53, .52, .49]], F)
    base = pal[(tone * len(pal)).astype(int)][rid]
    cn = gnoise(H, W, 2, 2, rng); cn2 = gnoise(H, W, 12, 8, rng)
    # each roll a soft canvas cylinder (not a rough lump): smooth light across its round, a sheen on the crown, long
    # soft creases running up the roll where the cloth was rolled and squeezed, a faint weave, broad stains
    low = gnoise(H, W, 90, 60, rng)                                  # broad, soft tone changes along the row
    crease = gnoise(H, W, 140, 5, rng)                               # long thin creases up each roll
    crease2 = gnoise(H, W, 70, 9, rng)
    weave = .012 * np.sin(X * 2 * np.pi / .006) * np.sin(V * hm * 2 * np.pi / .006)
    shade = .64 + .42 * roundx ** .55 + .06 * np.clip(roundx - .75, 0, 1) / .25        # round + a crown sheen
    col = base * (shade * (1 + .035 * low + .012 * cn) + weave)[..., None]
    cr = np.clip(np.abs(crease) - .9, 0, 1) * .55 + np.clip(np.abs(crease2) - 1.1, 0, 1) * .35
    col = col * (1 - cr * roundx ** .3)[..., None]
    col = mix(col, col * np.array([.88, .85, .80], F), np.clip(low - .6, 0, 1) * .5)     # old stains, browner
    fold = np.zeros_like(V)
    # lashings: three turns of tarred spunyarn round each roll, bedded into the cloth
    lash = np.zeros_like(fold)
    for lv in (.22, .5, .76):
        lash = np.maximum(lash, np.clip(1 - np.abs(V - lv - (fx - .5) * .04) / .012, 0, 1))
    col = mix(col, col * (.82 + .1 * roundx)[..., None], np.clip(lash * 3, 0, 1) * .5)  # the cloth pinched in by it
    col = mix(col, np.array([.22, .18, .13], F) * (.7 + .5 * roundx)[..., None], lash * .85)
    col = mix(col, np.array([.10, .09, .08], F), (1 - roundx) ** 5 * .75)                # dark gaps between rolls
    # the hammock cloth over the top (tarred canvas), drooping between the stanchions every ~1 m
    sag = .035 * np.sin(np.pi * ((X % 1.0) / 1.0)) ** 2
    cloth = sstep(.86 - sag - .01, .86 - sag + .01, V)
    clc = np.array([.20, .19, .17], F) * (1 + .15 * cn2 + .08 * cn)[..., None]
    clc = mix(clc, np.array([.38, .37, .34], F), np.clip(gnoise(H, W, 30, 50, rng) - .5, 0, 1) * .5)
    col = mix(col * inroll[..., None] + np.array([.1, .09, .08], F) * (1 - inroll)[..., None], clc, cloth)
    # tarred netting, diamond mesh ~.15 m, cords ~1 cm
    m = .15
    a = (X + V * hm) / m; b = (X - V * hm) / m
    da = np.abs(a - np.round(a)) * m; db = np.abs(b - np.round(b)) * m
    cord = np.clip(1.4 - np.minimum(da, db) / .005, 0, 1) * (1 - cloth)
    knot = np.clip(1 - np.sqrt(da ** 2 + db ** 2) / .012, 0, 1) * (1 - cloth)
    col = mix(col, np.array([.13, .11, .09], F) * (1 + .2 * cn)[..., None], np.clip(cord * .9 + knot, 0, 1))
    # salt and grime
    col = mix(col, col * .85, sstep(.25, 0, V) * .4)
    alb = np.clip(col, 0, 1)
    hgt = .03 * roundx ** .6 * inroll - .004 * lash - .003 * fold + .006 * cord + .004 * knot * 1.0 + .01 * cloth
    nrm = normal_map(hgt.astype(F), ppx, H / hm, 1.0, wrap_y=False)
    return alb, nrm


# ---------------------------------------------------------------------------------------------- worn gilt
def gilt(N=512, seed=1756):
    """Restrained carving (scrolls, acanthus, rosettes) as the 1737 order left it: mostly yellow ochre paint, gold leaf
    worn thin over the high points, red bole where the leaf has rubbed, grime packed in the recesses. Returns albedo,
    normal, metallic-roughness (G roughness, B metal <= .55)."""
    rng = np.random.default_rng(seed)
    C = tm.Carver(N, N, ss=2, wrap_y=True); M = C.W
    lvl = 0
    for i in range(72):
        lvl += 1
        cx, cy = rng.uniform(0, M, 2); r0 = rng.uniform(.08, .18) * M * (1 - i / 130)
        th0 = rng.uniform(0, 2 * np.pi)
        sp = tm.spiral(cx, cy, cx + r0 * np.cos(th0), cy + r0 * np.sin(th0), turns=rng.uniform(.9, 1.3), decay=.3,
                       squash=rng.uniform(.75, 1), forward=rng.choice([-1, 1]), n=100)
        n = len(sp)
        C.tube(sp, M * (.02 * (1 - np.linspace(0, 1, n)) + .008), level=lvl, vein=M * .004)
        seg = sp[:int(n * rng.uniform(.45, .7))]
        poly, veins = tm.acanthus(seg, M * rng.uniform(.04, .065), lobes=int(rng.integers(3, 5)))
        lvl += 1; C.poly(poly, level=lvl)
        for v in veins: C.line(v, M * .005)
        bx, by = sp[-1]
        lvl += 1; C.tube([(bx, by)], M * rng.uniform(.012, .02), level=lvl)
    mk, rel, ve = C.result(2.2)
    hgt = rel - .12 * ve * mk
    gouge = gnoise(N, N, .8, 4, rng) * .01 + gnoise(N, N, 4, .8, rng) * .01
    hgt = np.clip(hgt + gouge * mk, 0, None) + .04 * (1 - mk) * (1 + gnoise(N, N, 3, 3, rng) * .3)
    hgt = blur(hgt, .7)
    cav = np.clip((blur(hgt, 5) - hgt) * 5, 0, 1)
    conv = np.clip((hgt - blur(hgt, 2.5)) * 8, 0, 1)
    n1 = gnoise(N, N, 2.0, 2.0, rng); n2 = gnoise(N, N, 12, 12, rng)
    ochre = mix((.46, .34, .16), (.70, .56, .30), np.clip(.2 + .8 * hgt + .1 * n1 + .08 * n2, 0, 1))
    leafm = np.clip((conv * 1.6 + hgt * .6 + .35 * n2 + .2 * n1 - .7) * 2, 0, 1)        # leaf survives on the lights
    gold = mix((.62, .47, .20), (.86, .72, .40), np.clip(conv + .1 * n1, 0, 1))
    col = mix(ochre, gold, leafm * .85)
    rub = np.clip((conv * 1.2 + .45 * n1 + .35 * n2 - 1.25) * 2.2, 0, 1) * leafm
    col = mix(col, (.45, .21, .12), rub * .7)
    dirt = np.clip(cav * 1.3 + (1 - mk) * .7 + .12 * n2, 0, 1)
    col = mix(col, (.17, .12, .07), dirt * .8)
    alb = np.clip(col, 0, 1)
    nrm = normal_map(hgt * .025, N, N, 1.0)
    rough = np.clip(.72 - .34 * leafm + .25 * dirt + .15 * rub + .04 * n1, .3, 1)
    metal = np.clip(.55 * leafm - .5 * rub - .6 * dirt, 0, .55)
    mr = np.stack([np.ones_like(rough), rough, metal], -1)
    return alb, nrm, mr


# ---------------------------------------------------------------------------------------------- bottom, inboard
def bottom(N=512, seed=1762):
    """White stuff for hull_bottom with v = y / 12 (wrapping): bottom rows = 0..+.36 m (the ragged top, greyed), top
    rows = just under the water (fouled, a little green slime), clean off-white deeper."""
    rng = np.random.default_rng(seed)
    pp = N / 4.0; ppy = N / 12.0
    Y = ((N - np.arange(N) - .5) / ppy)[:, None].astype(F)
    yw = np.where(Y > 6, Y - 12, Y)
    X = ((np.arange(N) + .5) / pp)[None, :].astype(F)
    c, n1, n2 = stuff_paint(N, N, pp, ppy, X, Y, rng, 0)
    foul = sstep(-1.2, .05, yw) * sstep(.75, .3, yw) * (.55 + .45 * np.clip(.5 + .5 * n2, 0, 1))
    c = mix(c, FOUL * (1 + .06 * n1)[..., None], foul * .55)
    c = mix(c, np.array([.30, .34, .24], F), sstep(-.4, -.05, yw) * sstep(.1, -.05, yw) * .4)
    streak = gnoise(N, N, 6, .8, rng)
    c = mix(c, c * .86, np.clip(streak - .6, 0, 1) * .5)
    return np.clip(c, 0, 1)


def inboard(N=1024, seed=1764, span=4.0):
    """Red-ochre inboard planking (bulwarks), worn, grimy low down; u = z / 4, v = y / span."""
    rng = np.random.default_rng(seed)
    ppx = N / 4.0; ppy = N / span
    X = ((np.arange(N) + .5) / ppx)[None, :].astype(F)
    Y = ((N - np.arange(N) - .5) / ppy)[:, None].astype(F)
    Z = [(0, span, 'plank')]
    S = strakes(Z, rng, width=.2)
    oak, P, g1, g2, g3 = oak_planking(N, N, ppx, ppy, X, Y, S, 4.0, rng)
    pc, wear = paint_ground(N, N, ppx, ppy, P['f'], rng, REDO, REDO_FADE, oak, P['sid'])
    seam = np.clip(P['dseam'] / .004, 0, 1); butt = np.clip(P['dbutt'] / .003, 0, 1)
    gap = np.minimum(seam, butt)
    pc = mix(pc, pc * .65, (1 - gap) * .8)
    pc = pc * (1 + .03 * g1)[..., None]
    alb = np.clip(pc, 0, 1)
    hgt = .0015 * (1 - (1 - np.clip(P['dseam'] / .015, 0, 1)) ** 2) - .002 * (1 - gap) + .0002 * g1
    return alb, normal_map(hgt.astype(F), ppx, ppy, 1.0)


# ---------------------------------------------------------------------------------------------- schooner topsides
def schooner_side(N=1024, seed=1763, rail=False):
    """The schooner's topsides: oiled natural planking with a touch of yellow ochre, u = z / 4, v = y / 4.
    rail=False: bands by height above the waterline (white stuff at the water; no wales: they are sheer-following
    geometry). rail=True: v measured down from the rail (top row = rail top) with the black sheer strake, the two black
    wales at the sloop's offsets and a thin ochre fillet painted in."""
    rng = np.random.default_rng(seed + (7 if rail else 0))
    ppx = N / 4.0; ppy = N / 4.0
    X = ((np.arange(N) + .5) / ppx)[None, :].astype(F)
    Y = ((N - np.arange(N) - .5) / ppy)[:, None].astype(F)          # 0..4 m
    if rail:
        d = 4.0                                                         # D = depth below the rail = 4 - Y
        Z = [(0, d - .98, 'plank'), (d - .98, d - .82, 'wale'), (d - .82, d - .56, 'plank'), (d - .56, d - .30, 'wale'),
             (d - .30, d - .17, 'plank'), (d - .17, d - .15, 'fillet'), (d - .15, d, 'chwale')]
    else:
        Z = [(0, .26, 'stuff'), (.26, 3.3, 'plank'), (3.3, 4.0, 'under')]
    S = strakes(Z, rng, width=.2)
    kinds = np.array([s[2] for s in S])
    col, P, g1, g2, g3 = oak_planking(N, N, ppx, ppy, X, Y, S, 4.0, rng, base=np.array([.58, .48, .33], F), sat=1.0)
    sid, f = P['sid'], P['f']
    kd = kinds[sid][:, None]
    is_black = np.isin(kd, ('wale', 'chwale')); is_fil = kd == 'fillet'; is_plank = kd == 'plank'
    col = knots(col, X, Y, 4.0, rng, 6, .3, 3.9, is_plank)
    blacks = [a for a, b, k in Z if k in ('wale', 'chwale')]
    col, dark, salt, big, mid = weather(col, N, N, ppx, ppy, X, Y, rng, blacks + ([3.9] if rail else [1.7, 2.2]),
                                        low=-9 if rail else .26, top=4.0 if rail else 2.6)
    if rail:
        pass
    seam = np.clip(P['dseam'] / .0035, 0, 1); butt = np.clip(P['dbutt'] / .003, 0, 1)
    gap = np.minimum(seam, butt)
    col = mix(col, PITCH, (1 - gap) * .5)
    col = col * (1 + .035 * sstep(.8, 1, f) - .045 * sstep(.2, 0, f))[..., None]
    col = mix(col, mix(col * .84, col * 1.06, P['nid'][..., None]), P['nail'] * .35 * is_plank)
    tar = tar_paint(N, N, ppx, ppy, f, g1, seam, salt, rng)
    col = np.where(is_black[..., None], tar, col)
    col = np.where(is_fil[..., None], OCHRE * (.85 + .2 * np.sin(np.pi * f))[..., None], col)
    stuff_m = np.zeros((N, N), F); sn1 = sn2 = np.zeros((N, N), F)
    if not rail:
        sc, sn1, sn2 = stuff_paint(N, N, ppx, ppy, X, Y, rng, .26)
        yw = np.where(Y > 3.28, Y - 4.0, Y)
        edge = .26 + .006 * gnoise(N, N, .02 * ppy, .2 * ppx, rng) + .004 * big
        sc = mix(sc, FOUL * (1 + .06 * sn1)[..., None], sstep(-.6, .05, yw) * .5)
        stuff_m = np.where(Y > 3.28, 1.0, sstep(edge + .012, edge - .012, Y)).astype(F)
        col = mix(col, col * np.array([.74, .74, .72], F), sstep(edge + .2, edge, Y) * (Y < 3.2) * .5)
        col = mix(col, sc, stuff_m)
    alb = np.clip(col, 0, 1)
    rnd = 1 - (1 - np.clip(P['dseam'] / .015, 0, 1)) ** 2
    rb = 1 - (1 - np.clip(P['dbutt'] / .015, 0, 1)) ** 2
    hp = .0018 * rnd * rb - .002 * (1 - gap) + .00025 * g1 + .00012 * g2 + .0003 * g3
    hp -= .0006 * np.clip(1 - P['nr'], 0, 1) * (P['nr'] < 1)
    hgt = np.where(is_black, .005 * np.sin(np.pi * f) ** .5 - .002 * (1 - seam), hp)
    hgt = hgt + (.0006 * sn1 + .0004 * sn2 - hgt) * stuff_m
    return alb, normal_map(hgt.astype(F), ppx, ppy, 1.0)


# ---------------------------------------------------------------------------------------------- build
def _rgb(a): return np.stack([a] * 3, -1) if a.ndim == 2 else a


def build(tex_dir, kind):
    assert kind in ('frigate', 'seventyfour'), kind
    os.makedirs(tex_dir, exist_ok=True)
    p = lambda n: os.path.join(tex_dir, f'{kind}_{n}.png')
    out = {}
    a, n, mr, L = topsides(kind)
    save(a, p('topside')); save(n, p('topside_n')); save(mr, p('topside_mr')); out['layout'] = L
    a, _, _, _ = topsides(kind, upper='red'); save(a, p('topside_red'))
    a, n = deck(seed=SEEDS[kind] + 1); save(a, p('deck')); save(n, p('deck_n'))
    a, n, m = frieze(seed=SEEDS[kind] + 2); save(a, p('frieze')); save(n, p('frieze_n'))
    a, _, _ = frieze(seed=SEEDS[kind] + 2, ground='red'); save(a, p('frieze_red'))
    a, n = netting(seed=SEEDS[kind] + 3); save(a, p('netting')); save(n, p('netting_n'))
    a, n, mr = gilt(seed=SEEDS[kind] + 4); save(a, p('gilt')); save(n, p('gilt_n')); save(mr, p('gilt_mr'))
    save(bottom(seed=SEEDS[kind] + 5), p('bottom'))
    a, n = inboard(seed=SEEDS[kind] + 6); save(a, p('inner')); save(n, p('inner_n'))
    return out


def build_schooner(tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    p = lambda n: os.path.join(tex_dir, f'schooner_{n}.png')
    a, n = schooner_side(); save(a, p('side')); save(n, p('side_n'))
    a, n = schooner_side(rail=True); save(a, p('side_rail')); save(n, p('side_rail_n'))
    a, n = inboard(seed=SEEDS['schooner'] + 6); save(a, p('inner')); save(n, p('inner_n'))
    a, n = deck(seed=SEEDS['schooner'] + 1); save(a, p('deck')); save(n, p('deck_n'))


# the copies the game loads at runtime (o.tex swaps): Spanish dress for the rated ships, the schooner's side
PUBLIC = ['frigate_frieze_red', 'seventyfour_frieze_red', 'frigate_topside_red', 'seventyfour_topside_red', 'schooner_side']


def publish(tex_dir, pub_dir):
    import shutil
    os.makedirs(pub_dir, exist_ok=True)
    for n in PUBLIC:
        dst = os.path.join(pub_dir, n + '.png')
        shutil.copyfile(os.path.join(tex_dir, n + '.png'), dst)


if __name__ == '__main__':
    import time
    t = time.time()
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = args[0] if args else os.path.join(HERE, 'tex')
    for k in ('frigate', 'seventyfour'):
        r = build(out, k); print(k, {a: (tuple(round(x, 2) for x in v) if isinstance(v, tuple) else v) for a, v in r['layout'].items()})
    build_schooner(out)
    if '--public' in sys.argv:
        publish(out, sys.argv[sys.argv.index('--public') + 1])
    print('wrote', out, 'in %.1fs' % (time.time() - t))
