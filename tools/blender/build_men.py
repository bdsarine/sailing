"""Build the raid's people: public/models/men.glb and its clip notes, public/models/men.json.

Bodies, heads, legs and feet come from Quaternius's Ultimate Modular Men pack (CC0). The animations come from two CC0
libraries and are retargeted here onto the Quaternius skeleton: Quaternius's Universal Animation Library (walking, jogging,
running, the sword stance and stroke, hits, a death) and KayKit's Character Animations by Kay Lousberg (the other cuts, block
and parry, the step back, deaths, the musket). Both are retargeted from a shared T-pose, then each leg is solved again so
the ankle lands where the source's ankle was: planted feet stay planted. men_costumes.py then dresses each look as a period
figure: it reshapes the body (heavier or slighter arms, chest, belly, legs), repaints it by region (coat, waistcoat, open shirt,
breeches, stockings, boots) and models the costume pieces in this script: coat skirts, cuffs and collars, sashes, belts,
baldrics and cross-belts, pistols, tall boots, long hair, queues, locs, beards, tricornes, slouch and straw hats, caps and
head-scarves. Each piece takes its skin weights from the body underneath, so every clip drives every look. The looks are
original designs in the spirit of Golden Age piracy (pirate crews, buccaneers, white-coated Spanish soldiers and their officer,
militia, townsfolk); LOOKS lists each one's height, build and company, which men.json passes to the game. Weapons are
modelled here and bound rigidly to the hand. Finally quantize_glb.py stores normals, colours and weights as bytes.

men.json holds what the game needs about each clip, measured from the retargeted feet and hands: a gait's ground speed (so it
can be played at exactly the speed a man moves, which is what stops feet sliding), when a stroke lands, how far a clip moves him.

Sources (put them all in $MEN_SRC, default /tmp/men):
  Quaternius modular men .glb: Beach, Farmer, Worker, Casual, Casual2, Suit
      (github.com/trebeljahr/quaternius-showcase, public/glb/modular_men/)
  KayKit animations: Rig_Medium_General, _MovementBasic, _MovementAdvanced, _CombatMelee, _CombatRanged, _Simulation
      (github.com/NoLimitNexus/game-models, library/animations/)
  Motion capture (walks, runs, starts, stops, turns, swordplay): the CMU library, fetched by mocap.py into $CMU_SRC (see there)
  Universal Animation Library, standard: AnimationLibrary_Godot_Standard.gltf and .bin
      (github.com/J-Ponzo/gltf-universal-animation-library, glTF/)

Run: .bvenv/bin/python tools/blender/build_men.py -- public/models/men.glb
"""
import bpy, bmesh, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mocap
from mathutils import Matrix, Quaternion, Vector

SRC = os.environ.get('MEN_SRC', '/tmp/men')
OUT = sys.argv[-1] if sys.argv[-1].endswith('.glb') else 'men.glb'
DECIMATE = float(os.environ.get('MEN_DECIMATE', '1'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.render.fps = 30


def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == 'MESH' and o.name.startswith('Icosphere'):
            bpy.data.objects.remove(o)
    return [o for o in bpy.data.objects if o not in before]


def base(name):
    return re.sub(r'\.\d+$', '', name)


# ---------------------------------------------------------------- the source rigs and their clips
# Two CC0 libraries, both retargeted onto the Quaternius skeleton:
#   UAL: Quaternius's Universal Animation Library (realistic proportions): locomotion, the sword stance and stroke, hits, a death.
#   KAY: KayKit Character Animations (Kay Lousberg): the rest of the fencing (cuts, block, parry), the step back, deaths, muskets.
UAL = os.environ.get('UAL_SRC', f'{SRC}/AnimationLibrary_Godot_Standard.gltf')
#   CMU: real performers, from the Carnegie Mellon motion capture library (mocap.py cuts the clips): how the men move about, and
#        the swordplay.
CLIPS = [  # ours, rig, source clip, loops
    ('idle', 'CMU', 'idle', True), ('guard', 'CMU', 'guard', True),
    *[(k, 'CMU', k, True) for k in ('walk', 'trot', 'jog', 'run', 'charge', 'didle', 'dwalk', 'dtrot', 'djog', 'drun', 'hidle', 'hwalk', 'hjog', 'hrun', 'qidle', 'qwalk', 'qjog', 'qrun', 'flee', 'bidle', 'bwalk', 'btrot', 'bjog', 'brun', 'gguard')],     # d...: the drilled soldiers', h... the heavy man's, q... the quick one's
    *[(k, 'CMU', k, False) for k in ('startL', 'startR', 'stopL', 'stopR', 'dstartL', 'dstartR', 'dstopL', 'dstopR', 'dturnL', 'dturnR')],
    ('turnL', 'CMU', 'turnL', False), ('turnR', 'CMU', 'turnR', False),
    ('back', 'KAY', 'Walking_Backwards', True),
    ('cut1', 'CMU', 'cut1', False), ('cut2', 'CMU', 'cut2', False), ('cut3', 'CMU', 'cut3', False), ('cut4', 'CMU', 'cut4', False), ('stab', 'CMU', 'stab', False),
    ('parry', 'KAY', 'Melee_Block_Hit', False), ('block', 'KAY', 'Melee_Block', False),
    ('hit', 'UAL', 'Hit_Chest', False), ('hit2', 'UAL', 'Hit_Head', False), ('hit3', 'KAY', 'Hit_A', False),
    ('die1', 'UAL', 'Death01', False), ('die2', 'KAY', 'Death_A', False), ('die3', 'KAY', 'Death_B', False),
    ('fire', 'KAY', 'Ranged_2H_Shoot', False), ('reload', 'KAY', 'Ranged_2H_Reload', True), ('bayonet', 'KAY', 'Melee_2H_Attack_Stab', False),
    ('work', 'KAY', 'Interact', True),
    # for the movement system: a second idle (shifting weight, looking round), sat on a boat's thwart, crouched
    ('idle2', 'KAY', 'Idle_B', True), ('sit', 'KAY', 'Sit_Chair_Idle', True), ('crouch', 'KAY', 'Crouching', True),
]
KAY_FILES = ['Rig_Medium_General', 'Rig_Medium_MovementBasic', 'Rig_Medium_MovementAdvanced', 'Rig_Medium_CombatMelee', 'Rig_Medium_CombatRanged',
             'Rig_Medium_Simulation']
RIGS = {}


def load_rig(kind):
    arm, acts = None, {}
    files = [f'{SRC}/{f}.glb' for f in KAY_FILES] if kind == 'KAY' else [UAL]
    for f in files:
        before = set(bpy.data.actions)
        for o in imp(f):
            if o.type == 'ARMATURE' and arm is None:
                arm = o
            elif o is not arm:
                bpy.data.objects.remove(o)
        for a in bpy.data.actions:
            if a not in before and base(a.name) not in acts:
                acts[base(a.name)] = a
    ad = arm.animation_data or arm.animation_data_create()
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    arm.name = 'SRC_' + kind
    RIGS[kind] = dict(arm=arm, acts=acts)
    return arm


src_arm = load_rig('KAY')   # also the source of the hand slot the weapons are set by
load_rig('UAL')
print('KAY clips', len(RIGS['KAY']['acts']), 'UAL clips', len(RIGS['UAL']['acts']))


# ---------------------------------------------------------------- the bodies: one armature, many parts
PARTS = {}   # (char, part) -> mesh object
tgt_arm = None
for ch in ['Beach', 'Farmer', 'Worker', 'Casual', 'Casual2', 'Suit']:
    objs = imp(f'{SRC}/{ch}.glb')
    arm = next(o for o in objs if o.type == 'ARMATURE')
    if tgt_arm is None:
        tgt_arm = arm; tgt_arm.name = 'Men'
    for o in objs:
        if o.type != 'MESH':
            continue
        part = o.name.split('_')[-1].split('.')[0]  # Body, Head, Legs, Feet, Pants, Backpack
        if part == 'Pants':
            part = 'Legs'
        if part == 'Backpack':
            bpy.data.objects.remove(o); continue
        if arm is not tgt_arm:
            mpi = o.matrix_parent_inverse.copy(); o.parent = tgt_arm; o.matrix_parent_inverse = mpi
            for m in o.modifiers:
                if m.type == 'ARMATURE':
                    m.object = tgt_arm
        PARTS[(ch, part)] = o
    if arm is not tgt_arm:
        bpy.data.objects.remove(arm)
for o in PARTS.values():
    o.hide_render = o.hide_viewport = False
# fingers and bone ends do nothing at this distance: their weight goes to the hand, and the bones go
FINGER = re.compile(r'(Index|Middle|Ring|Pinky|Thumb)\d\.([LR])|_end$')
drop = [b.name for b in tgt_arm.data.bones if FINGER.search(b.name)]
for o in PARTS.values():
    for side in 'LR':
        hand = o.vertex_groups.get('Hand.' + side) or o.vertex_groups.new(name='Hand.' + side)
        for vg in [vg for vg in o.vertex_groups if FINGER.search(vg.name) and vg.name.endswith(side) or FINGER.search(vg.name) and ('.' + side) in vg.name]:
            for v in o.data.vertices:
                for g in v.groups:
                    if g.group == vg.index and g.weight > 0:
                        hand.add([v.index], g.weight, 'ADD')
            o.vertex_groups.remove(vg)
    for vg in [vg for vg in o.vertex_groups if vg.name.endswith('_end')]:
        o.vertex_groups.remove(vg)
bpy.context.view_layer.objects.active = tgt_arm
bpy.ops.object.mode_set(mode='EDIT')
for n in drop:
    eb = tgt_arm.data.edit_bones.get(n)
    if eb: tgt_arm.data.edit_bones.remove(eb)
bpy.ops.object.mode_set(mode='OBJECT')
print('bones left', len(tgt_arm.data.bones))
At = tgt_arm.matrix_world.copy()
TB = tgt_arm.data.bones


def bone_world(arm, name):
    return arm.matrix_world @ arm.data.bones[name].matrix_local


def matcolor(m):
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                return tuple(n.inputs['Base Color'].default_value[:3])
    return tuple(m.diffuse_color[:3])


def solid(name, build, color, bone, at, rot=Quaternion()):
    """A rigid prop: built by build(bm) about the origin, coloured, placed at `at` (world) turned by rot, bound to bone."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); build(bm)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for p in me.polygons:
        c = color(p) if callable(color) else color
        for li in p.loop_indices:
            attr.data[li].color = (*c, 1)
    me.color_attributes.active_color = attr
    o.matrix_world = Matrix.Translation(at) @ rot.to_matrix().to_4x4()
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vg = o.vertex_groups.new(name=bone); vg.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    o.parent = tgt_arm; o.matrix_parent_inverse = tgt_arm.matrix_world.inverted()
    md = o.modifiers.new('arm', 'ARMATURE'); md.object = tgt_arm
    return o


def cube(bm, sx, sy, sz, ox=0, oy=0, oz=0, tag=0):
    r = bmesh.ops.create_cube(bm, size=1)
    for v in r['verts']:
        v.co = Vector((v.co.x * sx + ox, v.co.y * sy + oy, v.co.z * sz + oz))
    for f in {f for v in r['verts'] for f in v.link_faces}:
        f.material_index = tag


STEEL, BRASS, WOOD, DARKW, IRON = (.72, .74, .78), (.72, .55, .22), (.42, .26, .14), (.22, .13, .07), (.16, .16, .17)


def cutlass(bm):  # along +Z from the grip, edge to -Y; a short curved blade, a brass shell guard
    cube(bm, .028, .03, .12, 0, 0, .0, 2)                     # grip
    cube(bm, .1, .07, .02, 0, -.01, .07, 1)                  # guard
    for i in range(6):                                       # the blade, curving back as it goes
        t = i / 6; z = .09 + t * .62; y = -.01 + t * t * .07
        cube(bm, .012, .045 - t * .012, .11, 0, y, z + .05, 0)


def machete(bm):
    cube(bm, .03, .032, .13, 0, 0, 0, 2); cube(bm, .07, .05, .015, 0, 0, .07, 3)
    cube(bm, .01, .07, .5, 0, -.012, .33, 0); cube(bm, .01, .05, .06, 0, -.02, .6, 0)


def musket(bm, bayonet=False):  # held at the wrist of the stock: barrel forward along +Z
    cube(bm, .045, .1, .38, 0, .03, -.2, 2)                  # butt
    cube(bm, .04, .05, .9, 0, .0, .45, 2)                     # fore-stock
    cube(bm, .025, .025, 1.08, 0, -.02, .5, 4)                # barrel
    cube(bm, .02, .05, .05, 0, -.03, .05, 4)                  # lock
    if bayonet:
        cube(bm, .012, .025, .4, 0, -.05, 1.2, 0)


# how a weapon lies in the hand (KayKit's hand slot, carried across to our hand)
hand_r = bone_world(tgt_arm, 'Hand.R')
slot_q = (src_arm.matrix_world @ src_arm.data.bones['handslot.r'].matrix_local).to_quaternion() if 'handslot.r' in src_arm.data.bones else Quaternion()
GRIP_FIX = Quaternion((1, 0, 0), math.radians(-90))           # our props run along +Z; KayKit's slot holds a blade along its +Y
LONG_FIX = Quaternion((0, 1, 0), math.radians(90))            # and a long gun along its +X
grip_at = hand_r.translation + hand_r.to_3x3().normalized() @ Vector((0, .075, .02))


def prop_color(cols):
    return lambda p: cols[p.material_index] if p.material_index < len(cols) else cols[0]


# ---------------------------------------------------------------- the looks: who wears what (see men_costumes.py)
# Muted, worn colours: leather, linen, wool and felt that have seen sun and salt. Each look names the body parts it starts
# from, its build (how its arms, chest, belly and legs are filled out) and its height and breadth in the game (h, w).
import men_costumes as K
K.setup(scn, tgt_arm)
P4 = lambda b, l, f, h: dict(Body=b, Legs=l, Feet=f, Head=h)
LOOKS = {
    # the pirates: no two alike
    'pirate_capt': dict(parts=P4('Farmer', 'Worker', 'Worker', 'Suit'), weapon='cutlass', h=1.0, w=1.04, group='crew',
                        build=dict(arms=1.08, chest=(1.08, 1.05), legs=1.04), skin='ruddy', hair='#3a2618',
                        coat='#2b2724', sleeves='coat', frogging='#191715', shirt='#2f2b27', neck=.06, hem=.36, flare=.4,
                        belt='#3a2a1c', belt_w=.085, pistols=1, boots='#2e2219', pants='#3b3830',
                        beard='short', beard_col='#7a4526', hat=('tricorne', '#1e1c1a')),
    'pirate_long': dict(parts=P4('Farmer', 'Worker', 'Worker', 'Beach'), weapon='cutlass', h=1.05, w=.98, group='crew',
                        build=dict(arms=1.0, chest=(1.0, 1.0)), skin='tan', hair='#1c140e', hair_long=True, hair_len=.2,
                        coat='#5b3b22', sleeves='coat', shirt='#4c4436', neck=.07, hem=.2, flare=.45, grime=.28,
                        neckerchief='#1e1b18', belt='#2c1f15', boots='#4a3020', pants='#4b3524', beard='full', beard_len=.04),
    'pirate_jerkin': dict(parts=P4('Beach', 'Worker', 'Worker', 'Casual2'), weapon='cutlass', h=1.02, w=1.08, group='crew',
                          build=dict(arms=1.2, chest=(1.12, 1.08), legs=1.08, neck=1.1), skin='tan', hair='#3a2a1c',
                          vest='#1f1d1b', shirt='#3a3630', striped='#28251f', sleeves='rolled', bracers='#2a1f16',
                          baldric='#3a2618', belt='#2e2016', pistols=2, pants='#2f2d2a', boots='#2a201a', boot_top=.28,
                          beard='short', beard_col='#4a3220', stubble=.3),
    'pirate_frog': dict(parts=P4('Farmer', 'Worker', 'Farmer', 'Beach'), weapon='cutlass', h=1.03, w=.95, group='crew',
                        build=dict(arms=.96, chest=(.97, .97), legs=.96), skin='olive', hair='#1a1410', queue=True,
                        coat='#4b5852', frogging='#33403a', sleeves='coat', shirt='#2b2825', neck=.08, hem=.45, flare=.3,
                        belt='#2a1d14', pants='#3f3226', shoes='#241b14', beard='goatee', beard_len=.03),
    'pirate_gunner': dict(parts=P4('Beach', 'Farmer', 'Beach', 'Casual'), weapon='cutlass', h=.93, w=1.12, group='crew',
                          build=dict(arms=1.2, chest=(1.16, 1.14), belly=.075, legs=1.12, hips=1.1, neck=1.15), skin='ruddy',
                          hair='#151210', vest='#4a3a28', shirt='#4a3a28', sleeves='bare', sash='#6b5a2e', pants='#5a5040',
                          barefoot=True, eyepatch='R', beard='full', beard_len=.06, hat=('scarf', '#7a2e24')),
    'pirate_lanky': dict(parts=P4('Casual2', 'Farmer', 'Farmer', 'Beach'), weapon='cutlass', h=1.08, w=.92, group='crew',
                         build=dict(arms=.88, chest=(.9, .9), legs=.9, neck=.92), skin='fair', hair='#6a4a2a',
                         shirt='#c4bba3', striped='#3e4652', sleeves='shirt', belt='#3a2a1c', pants='#6a6250', stockings='#b8ae96',
                         shoes='#2a2018', stubble=.35, hat=('cap', '#5a2420')),
    'pirate_old': dict(parts=P4('Farmer', 'Worker', 'Worker', 'Beach'), weapon='cutlass', h=.97, w=1.02, group='crew',
                       build=dict(belly=.04, chest=(1.04, 1.04)), skin='ruddy', hair='#8e8a82', hair_long=True, hair_len=.16,
                       coat='#3c4652', sleeves='coat', shirt='#b0a68e', neck=.05, hem=.5, flare=.3, grime=.3, sash='#5a2a26',
                       boots='#3a2a1e', pants='#4a4436', beard='full', beard_len=.09, beard_col='#a29d94',
                       hat=('slouch', '#3a332a', '#2a241e', 1, '#d0c8b6')),
    'pirate_locs': dict(parts=P4('Beach', 'Worker', 'Worker', 'Casual2'), weapon='cutlass', h=1.03, w=1.02, group='crew',
                        build=dict(arms=1.1, chest=(1.04, 1.02)), skin='dark', hair='#141010', locs=9, hair_len=.26,
                        shirt='#c9bea4', neck=.08, sleeves='rolled', sash='#2e4a48', bracers='#3a2a1c', belt='#2a1d14',
                        pants='#3e3a30', boots='#2e2219', boot_top=.26, beard='short', beard_col='#141010', hat=('wrap', '#6a5a3a')),
    # buccaneers: the long guns
    'bucc_a': dict(parts=P4('Farmer', 'Worker', 'Worker', 'Casual'), weapon='musket', h=1.01, w=1.03, group='bucc',
                   build=dict(arms=1.06, chest=(1.05, 1.04)), skin='tan', hair='#3a2618', hair_long=True, hair_len=.14,
                   vest='#7a5a36', shirt='#cfc4a8', sleeves='shirt', bandolier='#4a3222', belt='#3a2a1c', pants='#5a4a36',
                   boots='#5a4028', beard='full', beard_len=.03, hat=('slouch', '#4a3826', '#2e2218', 0)),
    'bucc_b': dict(parts=P4('Farmer', 'Farmer', 'Farmer', 'Beach'), weapon='musket', h=.98, w=.98, group='bucc',
                   skin='olive', hair='#1e1612', queue=True, shirt='#8a7a5e', sleeves='rolled', sash='#6e2a22', bandolier='#3a2a1c',
                   pants='#4e4434', shoes='#2a2018', stubble=.45, hat=('tricorne', '#3a2e24')),
    # the town's soldiers: white coats, coloured cuffs and waistcoats, buff belts
    'soldier_a': dict(parts=P4('Suit', 'Suit', 'Suit', 'Suit'), weapon='bayonet', h=1.0, w=1.0, group='soldier',
                      skin='olive', hair='#2a1d14', queue=True, coat='#d6d0c0', facing='#2c3a5e', vest='#2c3a5e', sleeves='coat',
                      opening=.07, hem=.42, flare=.2, grime=.12, button='#c8c2b0', crossbelts='#c8b48a', pants='#d6d0c0',
                      stockings='#262320', shoes='#1c1814', beard='moustache', hat=('tricorne', '#1a1918', '#e4e0d4')),
    'soldier_b': dict(parts=P4('Suit', 'Suit', 'Suit', 'Farmer'), weapon='bayonet', h=.95, w=1.07, group='soldier',
                      build=dict(chest=(1.08, 1.08), belly=.03, arms=1.06), skin='tan', hair='#1a1410', coat='#d2ccbc',
                      facing='#7a2a22', vest='#7a2a22', sleeves='coat', opening=.07, hem=.42, flare=.2, grime=.14, button='#c8c2b0',
                      crossbelts='#c8b48a', pants='#d2ccbc', stockings='#262320', shoes='#1c1814', stubble=.5,
                      hat=('tricorne', '#1a1918', '#e4e0d4')),
    'soldier_c': dict(parts=P4('Suit', 'Suit', 'Suit', 'Casual2'), weapon='bayonet', h=1.05, w=.95, group='soldier',
                      build=dict(arms=.95, chest=(.96, .96), legs=.96), skin='fair', hair='#6a5a48', queue=True, coat='#d8d2c4',
                      facing='#2c3a5e', vest='#2c3a5e', sleeves='coat', opening=.07, hem=.42, flare=.2, grime=.1, button='#c8c2b0',
                      crossbelts='#c8b48a', pants='#d8d2c4', stockings='#262320', shoes='#1c1814',
                      hat=('tricorne', '#1a1918', '#e4e0d4')),
    'officer': dict(parts=P4('Suit', 'Suit', 'Suit', 'Suit'), weapon='musket', h=1.03, w=1.0, group='soldier',
                    skin='fair', hair='#2a2018', queue=True, coat='#6e6e68', frogging='#9a8448', facing='#5c5c56', vest='#7c6a4a',
                    sleeves='coat', opening=.075, hem=.4, flare=.2, grime=.06, button='#c0a050', cravat='#e6e0d0', sash='#7a2622',
                    pants='#6e6e68', boots='#1a1816', hat=('tricorne', '#141312', '#b8963e', '#8a2a24')),
    # the militia: planters and townsmen called out
    'militia_a': dict(parts=P4('Farmer', 'Farmer', 'Beach', 'Casual'), weapon='machete', h=.97, w=1.0, group='militia',
                      skin='olive', hair='#1e1612', shirt='#d4ccb4', sash='#7a3a2a', pants='#8a7a5a', barefoot=True,
                      stubble=.3, hat=('straw', '#c2a870', '#5a3a22')),
    'militia_b': dict(parts=P4('Casual', 'Farmer', 'Worker', 'Beach'), weapon='machete', h=1.02, w=.97, group='militia',
                      skin='brown', hair='#141010', shirt='#a89a7a', vest='#5a4a32', pants='#4a4232', shoes='#2a2018',
                      beard='moustache', hat=('scarf', '#3e4a5a')),
    'militia_c': dict(parts=P4('Beach', 'Farmer', 'Farmer', 'Casual2'), weapon='machete', h=.99, w=1.06, group='militia',
                      build=dict(belly=.045, chest=(1.06, 1.06), arms=1.08), skin='tan', hair='#2a1d14', shirt='#e0d8c4',
                      sleeves='rolled', sash='#2e3e5a', pants='#6a5e48', shoes='#3a2a1c', beard='short', hat=('straw', '#b89c62')),
    # townsfolk
    'folk_a': dict(parts=P4('Farmer', 'Farmer', 'Farmer', 'Beach'), weapon=None, h=.98, w=1.0, group='folk',
                   skin='olive', hair='#2a1d14', shirt='#cfc6ae', vest='#5a4630', pants='#4a3e2e', stockings='#a89e88', shoes='#2a2018',
                   hat=('slouch', '#3e3428', None, 0)),
    'folk_b': dict(parts=P4('Suit', 'Suit', 'Suit', 'Casual'), weapon=None, h=1.0, w=1.02, group='folk',
                   build=dict(belly=.03), skin='fair', hair='#3a2a1c', coat='#6a5a44', sleeves='coat', shirt='#d8d0bc', vest='#8a7a5a',
                   hem=.45, flare=.3, pants='#5a4a38', stockings='#c8c0aa', shoes='#1e1814', hat=('tricorne', '#3a2e24')),
}
WEAPONS = {'cutlass': (cutlass, [STEEL, BRASS, DARKW]), 'machete': (machete, [STEEL, BRASS, WOOD, IRON]),
           'musket': (lambda bm: musket(bm), [STEEL, BRASS, WOOD, STEEL, IRON]), 'bayonet': (lambda bm: musket(bm, True), [STEEL, BRASS, WOOD, STEEL, IRON])}
ONLY = os.environ.get('MEN_LOOKS')   # a quicker build of a few looks, for trying them out
if ONLY:
    LOOKS = {k: v for k, v in LOOKS.items() if k in ONLY.split(',')}
LOOK_META = {k: dict(h=v['h'], w=v['w'], group=v['group']) for k, v in LOOKS.items()}

made = []
for look, spec in LOOKS.items():
    objs = K.dress(look, spec, {part: PARTS[(ch, part)] for part, ch in spec['parts'].items()})
    weapon = spec.get('weapon')
    if weapon:
        fn, cols = WEAPONS[weapon]
        objs.append(solid(look + '_wpn', fn, prop_color(cols), 'Hand.R', grip_at, slot_q @ (LONG_FIX if weapon in ('musket', 'bayonet') else GRIP_FIX)))
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = look; o.data.validate(clean_customdata=False)
    o.data.materials.clear()
    for uv in list(o.data.uv_layers):   # coloured by vertex: no texture, no UVs
        o.data.uv_layers.remove(uv)
    mat = bpy.data.materials.get('Men') or bpy.data.materials.new('Men'); o.data.materials.append(mat)
    # thin the crowd's meshes; the armature modifier stays last
    if DECIMATE < 1:   # thinning opens cracks along the clothing seams; off unless asked for
        d = o.modifiers.new('thin', 'DECIMATE'); d.ratio = DECIMATE; d.use_collapse_triangulate = False
        while o.modifiers[0] != d:
            bpy.ops.object.modifier_move_up(modifier='thin')
        bpy.ops.object.modifier_apply(modifier='thin')
    arms = [m for m in o.modifiers if m.type == 'ARMATURE']
    for m in arms[1:]:
        o.modifiers.remove(m)
    made.append(o)
    print(look, 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons))
for o in PARTS.values():
    bpy.data.objects.remove(o)

# ---------------------------------------------------------------- retarget, with the feet put back where the source's feet were
# Each mapped bone takes the source bone's world-space turn away from its T-pose (both rigs stand in a T-pose for reference),
# so differently built rigs map cleanly. The legs are then solved again (two-bone IK) so each ankle lands where the source's
# ankle was, measured from the rest stance and scaled by leg length: a planted foot stays planted, nothing floats or sinks.
MAPS = {
    'KAY': {'hips': 'Hips', 'spine': 'Abdomen', 'chest': 'Chest', 'head': 'Head',
            'upperarm.l': 'UpperArm.L', 'lowerarm.l': 'LowerArm.L', 'hand.l': 'Hand.L',
            'upperarm.r': 'UpperArm.R', 'lowerarm.r': 'LowerArm.R', 'hand.r': 'Hand.R',
            'upperleg.l': 'UpperLeg.L', 'lowerleg.l': 'LowerLeg.L', 'foot.l': 'Foot.L',
            'upperleg.r': 'UpperLeg.R', 'lowerleg.r': 'LowerLeg.R', 'foot.r': 'Foot.R'},
    'UAL': {'DEF-hips': 'Hips', 'DEF-spine.001': 'Abdomen', 'DEF-spine.002': 'Torso', 'DEF-spine.003': 'Chest',
            'DEF-neck': 'Neck', 'DEF-head': 'Head',
            'DEF-shoulder.L': 'Shoulder.L', 'DEF-upper_arm.L': 'UpperArm.L', 'DEF-forearm.L': 'LowerArm.L', 'DEF-hand.L': 'Hand.L',
            'DEF-shoulder.R': 'Shoulder.R', 'DEF-upper_arm.R': 'UpperArm.R', 'DEF-forearm.R': 'LowerArm.R', 'DEF-hand.R': 'Hand.R',
            'DEF-thigh.L': 'UpperLeg.L', 'DEF-shin.L': 'LowerLeg.L', 'DEF-foot.L': 'Foot.L',
            'DEF-thigh.R': 'UpperLeg.R', 'DEF-shin.R': 'LowerLeg.R', 'DEF-foot.R': 'Foot.R'},
}
TPOSE = {'KAY': 'T-Pose', 'UAL': 'A_TPose'}
# limbs whose direction is copied from the source (the reference corrects small differences between the two T-poses)
SEG = {'UpperArm.L': 'LowerArm.L', 'LowerArm.L': 'Hand.L', 'UpperArm.R': 'LowerArm.R', 'LowerArm.R': 'Hand.R'}
At = tgt_arm.matrix_world.copy(); At_q, At_inv = At.to_quaternion(), At.inverted()
TB = tgt_arm.data.bones
order = sorted(TB, key=lambda b: len(b.parent_recursive))
tad = tgt_arm.animation_data or tgt_arm.animation_data_create()
for t in list(tad.nla_tracks):
    tad.nla_tracks.remove(t)
for pb in tgt_arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
tgt_rest_q = {b.name: (At @ b.matrix_local).to_quaternion() for b in TB}
tgt_head = {b.name: (At @ b.matrix_local).translation for b in TB}
LEG = {s: (f'UpperLeg.{s}', f'LowerLeg.{s}', f'Foot.{s}') for s in 'LR'}
leg_len = {s: ((TB[LEG[s][1]].head_local - TB[LEG[s][0]].head_local).length, (TB[LEG[s][2]].head_local - TB[LEG[s][1]].head_local).length) for s in 'LR'}


def set_action(arm, act):
    ad = arm.animation_data or arm.animation_data_create(); ad.action = act
    if hasattr(ad, 'action_slot') and act.slots:
        ad.action_slot = act.slots[0]


def src_world(arm, k):
    return arm.matrix_world @ arm.pose.bones[k].matrix


def reference(kind):
    R = RIGS[kind]; arm, MAP = R['arm'], MAPS[kind]
    set_action(arm, R['acts'][TPOSE[kind]]); scn.frame_set(int(R['acts'][TPOSE[kind]].frame_range[0]))
    inv = {v: k for k, v in MAP.items()}
    ref = {}
    for k, v in MAP.items():
        q = src_world(arm, k).to_quaternion()
        if v in SEG:   # copy this limb's direction: the reference is the source pose turned so its segment lies along ours
            sd = (src_world(arm, inv[SEG[v]]).translation - src_world(arm, k).translation).normalized()
            td = (tgt_head[SEG[v]] - tgt_head[v]).normalized()
            q = td.rotation_difference(sd).inverted() @ q
        ref[k] = q
    hips_k = inv['Hips']
    R.update(MAP=MAP, inv=inv, ref=ref, hips0=src_world(arm, hips_k).translation.copy(),
             ankle0={s: src_world(arm, inv[f'Foot.{s}']).translation.copy() for s in 'LR'})
    # the toe joint (the ball of the foot) of each source foot: the foot's child bone
    R['toe'] = {s: next((c.name for c in arm.data.bones[inv[f'Foot.{s}']].children), None) for s in 'LR'}
    R['toe0'] = {s: src_world(arm, R['toe'][s]).translation.copy() if R['toe'][s] else None for s in 'LR'}
    print(kind, 'toes', R['toe'])
    R['ratio'] = tgt_head['Hips'].z / max(1e-6, R['hips0'].z)
    print(kind, 'leg ratio', round(R['ratio'], 3))


reference('KAY'); reference('UAL')

TAKES = {}      # ours -> the cut take, as our clip was made from it


def cmu_frames(ours):
    """A clip of the motion capture library as retarget() wants it: the rig's rest (its T-pose) and, frame by frame, where every
    mapped bone is. No Blender armature: mocap.py works the bones out itself."""
    t, extra = mocap.clip(ours); TAKES[ours] = t; P = t.points(); I = t.idx; n = len(P)
    rest = object.__new__(mocap.Take); rest.__dict__.update(t.__dict__); rest.H = P[:1, 0] * 0; rest.R = t.R[:1] * 0 + mocap.np.eye(3); T = rest.points()[0]
    # his ankle's height standing: read where the clip has him standing, else from about the lowest his feet come
    ank = P[:, [I['LeftFoot'], I['RightFoot']], 2].min(1); still = {'st': ank[:6], 'so': ank[-8:]}.get({'start': 'st', 'stop': 'so'}.get(ours.lstrip('d')[:-1]), ank if mocap.MOCAP[ours]['how'] in ('hold', 'turn') else None)
    sole = float(mocap.np.median(still)) if still is not None else mocap.np.percentile(ank, 8)
    lift = sole - (T[I['LeftFoot']][2] + T[I['RightFoot']][2]) / 2; T = T + [0, 0, lift]
    M4 = lambda q, p: Matrix.LocRotScale(Vector(p), Matrix(q.tolist()).to_quaternion(), None)
    MP = {k: v for k, v in mocap.MAP.items()}; inv = {v: k for k, v in MP.items()}; ref = {}
    LIMB = {**SEG, 'UpperLeg.L': 'LowerLeg.L', 'LowerLeg.L': 'Foot.L', 'UpperLeg.R': 'LowerLeg.R', 'LowerLeg.R': 'Foot.R'}      # the library's T-pose stands with its legs splayed: copy the legs' directions too
    for k, v in MP.items():
        q = Quaternion()
        if v in LIMB:
            sd = Vector(T[I[inv[LIMB[v]]]] - T[I[k]]).normalized(); td = (tgt_head[LIMB[v]] - tgt_head[v]).normalized()
            q = td.rotation_difference(sd).inverted()
        ref[k] = q
    ratio = tgt_head['Hips'].z / T[0][2]; ankle0, toe0 = {}, {}
    for s in 'LR':     # so a foot is put where his was, measured from the hips, and not from where that splayed T-pose has it
        a0 = Vector(T[I[inv[f'Foot.{s}']]]); rest = (tgt_head[f'Foot.{s}'] - tgt_head['Hips']) / ratio; ankle0[s] = Vector((T[0][0] + rest.x, T[0][1] + rest.y, a0.z))
        toe0[s] = Vector(T[I[f"{'Left' if s == 'L' else 'Right'}ToeBase"]]) + ankle0[s] - a0
    R = dict(MAP=MP, inv=inv, ref=ref, hips0=Vector(T[0]), ankle0=ankle0, toe={'L': 'LeftToeBase', 'R': 'RightToeBase'}, toe0=toe0, ratio=ratio)
    R_, P = mocap.posture(ours, t, P)
    out = [(i, {k: M4(R_[i, I[k]], P[i, I[k]]) for k in list(MP) + ['LeftToeBase', 'RightToeBase']}) for i in range(n)]
    return R, out, extra


def two_bone(H, A, K0, L1, L2):
    d = A - H; dist = max(abs(L1 - L2) + 1e-4, min(L1 + L2 - 1e-4, d.length)); dn = d.normalized()
    p = (K0 - H); p = p - dn * p.dot(dn)
    pn = p.normalized() if p.length > 1e-6 else Vector((0, -1, 0))
    a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist); h = math.sqrt(max(0, L1 * L1 - a * a))
    return H + dn * a + pn * h


KNEE_IN, KNEE_OUT = math.radians(6), math.radians(34)


def knee_ahead(H, A, K0, inv, side):
    """Where this knee may point. A leg all but straight in the recording can give any direction at all, so it is drawn towards the way he faces
    and then held between a little inward and a good way outward: a knee never folds backwards."""
    d = (A - H).normalized(); flat = lambda v: v - d * v.dot(d)
    ahead = flat(inv @ Vector((0, -1, 0))).normalized(); out = flat(inv @ Vector((1 if side == 'L' else -1, 0, 0))); out = (out - ahead * out.dot(ahead)).normalized()
    p = flat(K0 - H) + ahead * .16; a = math.atan2(p.dot(out), p.dot(ahead)); a = max(-KNEE_IN, min(KNEE_OUT, a))
    return H + ahead * math.cos(a) + out * math.sin(a)


def child_head(M, b, c):   # armature-space head of bone c given its parent b's matrix M
    return (M @ TB[b].matrix_local.inverted() @ TB[c].matrix_local).translation


def even_stride(pts, fps, scale=1.):
    """For a looping gait played in place: a small forward/back shift of the whole body for each frame, so that whichever foot
    is on the ground travels back at one steady speed. Hand-made and mocap steps are uneven; without this the game, moving a
    man at a steady speed, would leave his planted foot creeping back and forth through each step.
    pts: per frame, per foot, (ankle, ball) world points. A point counts as on the ground within 1.2 cm of its lowest."""
    n = len(pts)
    zmin = {(s, j): min(p[s][j].z for p in pts) for s in 'LR' for j in (0, 1)}
    u = []
    for i in range(n - 1):
        num = den = 0
        for s in 'LR':
            for j in (0, 1):
                z = max(pts[i][s][j].z, pts[i + 1][s][j].z) - zmin[(s, j)]; c = max(0., 1 - z / .02) ** 2
                num += c * (pts[i + 1][s][j].y - pts[i][s][j].y) * scale; den += c
        u.append(num / den if den > 1e-6 else None)
    known = [x for x in u if x is not None]
    if not known:
        return [0.] * n, None
    u = [x if x is not None else sum(known) / len(known) for x in u]   # both feet up (a run's flight): the mean pace
    V = sum(u) / len(u)
    d = [0.]
    for x in u:
        d.append(d[-1] + (V - x))
    m = sum(d[:-1]) / (n - 1)
    return [x - m for x in d], V * fps


# gaits whose stride is shortened (or lengthened) to a pace, m/s
PACE = {'back': -1.2, 'walk': 1.0, 'trot': 2.3, 'jog': 3.4, 'run': 4.9, 'charge': 4.9, 'dtrot': 2.3, 'djog': 3.25, 'drun': 4.15,
        'hwalk': .85, 'hjog': 3.2, 'hrun': 4.7, 'qwalk': 1.15, 'qjog': 3.6, 'qrun': 5.2, 'flee': 2.6, 'bwalk': 1.1, 'btrot': 2.3, 'bjog': 3.4, 'brun': 4.6}


# The recordings know little of the wrist: where the blade itself points, through each stroke. (time, s: ahead, to his left, up)
GUARD = (.38, .12, .92)
CARRY = (.80, -.42, -.12)
BLADE = {
    **{k: [(0, CARRY)] for k in ('trot', 'jog', 'run', 'startL', 'startR', 'stopL', 'stopR')},
    **{k: [(0, (.60, -.74, -.25))] for k in ('hwalk', 'hjog', 'hrun')}, 'qwalk': [(0, (.35, -.35, -.85))], **{k: [(0, (.45, -.25, .82))] for k in ('qjog', 'qrun')},
    'hidle': [(0, (-.72, -.12, .62))], 'qidle': [(0, (.30, -.25, -.90))],
    'walk': [(0, (.72, -.3, -.55))], 'idle': [(0, (.62, -.3, -.66))], 'turnL': [(0, (.62, -.3, -.66))], 'turnR': [(0, (.62, -.3, -.66))], 'charge': [(0, (-.12, -.25, .95))],
    'guard': [(0, GUARD)],
    'stab': [(0, GUARD), (.2, (.85, .1, .5)), (.34, (1, .02, .1)), (.55, (1, 0, .06)), (.95, (.6, .1, .8)), (1.2, GUARD)],
    'cut1': [(0, (.6, .05, .8)), (.18, (.85, -.1, .25)), (.34, (1, 0, .1)), (.58, (1, 0, .14)), (.95, (.6, .1, .8)), (1.2, GUARD)],
    'cut2': [(0, (-.45, .15, .9)), (.2, (-.2, .1, 1)), (.33, (.55, .05, .85)), (.42, (.98, 0, .1)), (.54, (.75, .2, -.65)), (.72, (.6, .3, -.7)), (1.1, GUARD)],
    'cut3': [(0, GUARD), (.3, (.1, -.75, .3)), (.5, (.35, -.8, -.45)), (.65, (.97, -.05, .15)), (.82, (.35, .65, .65)), (1.0, (0, .6, .8)), (1.4, GUARD)],
    'cut4': [(0, (-.1, -.75, .65)), (.13, (.35, -.92, .2)), (.25, (.98, -.1, .08)), (.38, (.35, .92, .05)), (.55, (-.05, .95, .3)), (1.0, GUARD)],
}
BLADE_REST = slot_q @ GRIP_FIX @ Vector((0, 0, 1))
# the same for a long gun, which lies in the hand along the forearm: where its barrel points
BARREL_REST = slot_q @ LONG_FIX @ Vector((0, 0, 1)); SHO, POR, LEV = (-.34, .02, .94), (.25, .55, .80), (.97, .16, .06)
BARREL = {'didle': [(0, SHO)], 'dwalk': [(0, SHO)], 'dtrot': [(0, POR)], 'djog': [(0, POR)], 'drun': [(0, LEV)], 'bidle': [(0, SHO)], 'bwalk': [(0, SHO)], 'btrot': [(0, POR)], 'bjog': [(0, POR)], 'brun': [(0, POR)],
          'gguard': [(0, LEV)], 'dturnL': [(0, SHO)], 'dturnR': [(0, SHO)], **{k: [(0, SHO), (.1, SHO), (.65, POR)] for k in ('dstartL', 'dstartR')}, **{k: [(0, POR), (.5, POR), (1.5, SHO)] for k in ('dstopL', 'dstopR')}}


# Footwork. The recorded swordsman kept to his marks; a man boarding wants a wide, low guard, and steps in and sinks as he
# strikes. Added to the recording and solved into the legs below: (time, s: his fore foot ahead, his hips ahead, his hips down), metres.
LEGS = {
    'guard': [(0, 0, 0, 0)],
    'stab': [(0, 0, 0, 0), (.12, -.02, -.06, .02), (.37, .36, .25, .10), (.62, .36, .27, .11), (1.1, 0, 0, 0)],
    'cut1': [(0, 0, 0, 0), (.12, -.03, -.12, .05), (.38, .50, .36, .15), (.68, .50, .38, .17), (1.2, 0, 0, 0)],
    'cut2': [(0, 0, 0, 0), (.18, .0, -.07, -.03), (.42, .22, .16, .06), (.70, .22, .20, .11), (1.1, 0, 0, 0)],
    'cut3': [(0, 0, 0, 0), (.32, 0, -.06, .10), (.65, .30, .22, .03), (.90, .30, .22, .01), (1.4, 0, 0, 0)],
    'cut4': [(0, 0, 0, 0), (.08, .02, -.04, .02), (.25, .24, .16, .07), (.50, .24, .20, .08), (1.0, 0, 0, 0)],
}
WIDE, BEHIND, LOW = .045, .10, .06      # the guard itself: each foot out to its side, the back foot further back, the hips lower


def legs(ours, t):
    """(feet {side: offset}, hips offset) at time t."""
    keys = LEGS[ours]; i = 0
    while i < len(keys) - 1 and t >= keys[i + 1][0]: i += 1
    a, b = keys[i], keys[min(i + 1, len(keys) - 1)]; u = (t - a[0]) / (b[0] - a[0]) if b[0] > a[0] else 0; e = u * u * (3 - 2 * u)
    fore, hip, down = (a[k] + (b[k] - a[k]) * e for k in (1, 2, 3)); lift = .07 * math.sin(math.pi * u) * min(1, abs(b[1] - a[1]) / .2)
    return {'L': Vector((WIDE, -fore, lift)), 'R': Vector((-WIDE, BEHIND, 0))}, Vector((0, -hip + BEHIND * .45, -down - LOW))


def blade_dir(ours, t):
    keys = BARREL.get(ours) or BLADE[ours]; a = [Vector((l, -f, u)).normalized() for _, (f, l, u) in keys]      # ahead is -Y, his left +X
    for i in range(len(keys) - 1):
        if t < keys[i + 1][0]:
            u = (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]); u = u * u * (3 - 2 * u)
            return Quaternion().slerp(a[i].rotation_difference(a[i + 1]), u) @ a[i]
    return a[-1]


def retarget(ours, kind, src_name, loop=False):
    if kind == 'CMU':
        R, taken, EXTRA[ours] = cmu_frames(ours); arm = None; f0, f1 = 0, len(taken) - 1
    else:
        R = RIGS[kind]; arm = R['arm']; act = R['acts'].get(src_name)
        if not act:
            print('missing clip', src_name); return None
        set_action(arm, act)
        f0, f1 = int(act.frame_range[0]), int(math.ceil(act.frame_range[1]))
    MAP, inv, ref, ratio = R['MAP'], R['inv'], R['ref'], R['ratio']
    new = bpy.data.actions.new(ours); tad.action = new
    frames = []
    for f in range(f0, f1 + 1):
        if arm:
            scn.frame_set(f)
            SW = {k: src_world(arm, k).copy() for k in MAP}
        else:
            SW = taken[f][1]
        # where each ankle should be (world): our rest ankle + the source's move from its rest, scaled by leg length
        ankw = {}
        for s in 'LR':
            w = tgt_head[f'Foot.{s}'] + (SW[inv[f'Foot.{s}']].translation - R['ankle0'][s]) * ratio
            w.z = max(w.z, tgt_head[f'Foot.{s}'].z - .01)
            ankw[s] = w
        hipw = tgt_head['Hips'] + (SW[inv['Hips']].translation - R['hips0']) * ratio
        ballw = {s: (tgt_head[f'Foot.{s}'] + ((src_world(arm, R['toe'][s]) if arm else SW[R['toe'][s]]).translation - R['ankle0'][s]) * ratio) if R['toe'][s] else ankw[s] for s in 'LR'}
        frames.append((f, SW, ankw, ballw, hipw))
    shift = [0.] * len(frames); k = 1.
    if loop and ours in GAITS:
        pts = [{s: (a[s], bl[s]) for s in 'LR'} for _, _, a, bl, _ in frames]
        _, V0 = even_stride(pts, scn.render.fps); known = TAKES[ours].pace * ratio if kind == 'CMU' else None; V0 = known or V0     # a recording's pace is known, and its planted feet are planted already
        if ours in PACE and V0:   # draw the feet nearer the hips along the line of travel: a shorter stride at the same cadence
            k = abs(PACE[ours] / V0)
            for _, _, a, bl, h in frames:
                for s in 'LR':
                    a[s].y = h.y + (a[s].y - h.y) * k; bl[s].y = h.y + (bl[s].y - h.y) * k
        shift, V = even_stride(pts, scn.render.fps) if not known else ([0.] * len(frames), known * k); GROUND[ours] = V
        print('even stride', ours, 'stride x', round(k, 2), 'shift range cm', round(100 * (max(shift) - min(shift)), 1), 'ground speed', V and round(V, 3))
    # the ball of our foot, at rest, in each foot bone's own space: placed as the source's toe joint, scaled
    ball_local = {s: (TB[f'Foot.{s}'].matrix_local.inverted() @ (At_inv @ (tgt_head[f'Foot.{s}'] + (R['toe0'][s] - R['ankle0'][s]) * ratio)))
                  if R['toe0'][s] else None for s in 'LR'}
    ball_floor = {s: tgt_head[f'Foot.{s}'].z + ((R['toe0'][s] - R['ankle0'][s]) * ratio).z - .005 if R['toe0'][s] else 0 for s in 'LR'}
    # a one-off that carries the man across the ground (a lunge, a stagger, a fall) is drawn in place: its travel, taken from
    # the hips, is lifted out of every bone and written to the clip's root track, and the game moves the man along it instead,
    # so the feet it steps with stay where they land
    rootxy = [Vector((0, 0, 0))] * len(frames)
    if not loop:
        h0 = frames[0][4]; rootxy = [Vector((h.x - h0.x, h.y - h0.y, 0)) for *_, h in frames]
        # how far the game should carry him: the hips' travel measured against whichever foot is on the ground (a source
        # that slides its whole figure, feet and all, carries him nowhere); with both feet up, the hips' own travel
        pts = [{s: (a[s], bl[s]) for s in 'LR'} for _, _, a, bl, _ in frames]
        zmin = {(s, j): min(p[s][j].z for p in pts) for s in 'LR' for j in (0, 1)}
        g = [Vector((0, 0, 0))]
        for i in range(len(frames) - 1):
            num, den = Vector((0, 0, 0)), 0
            for s in 'LR':
                for j in (0, 1):
                    z = max(pts[i][s][j].z, pts[i + 1][s][j].z) - zmin[(s, j)]; c = max(0., 1 - z / .02) ** 2
                    num += c * (pts[i + 1][s][j] - pts[i][s][j]); den += c
            dh = rootxy[i + 1] - rootxy[i]; dfoot = num / den if den > 1e-6 else Vector((0, 0, 0))
            g.append(g[-1] + Vector((dh.x - dfoot.x, dh.y - dfoot.y, 0)))
        if max(r.length for r in rootxy) < .03 and max(r.length for r in g) < .03:
            rootxy = [Vector((0, 0, 0))] * len(frames)
        elif max(r.length for r in g) >= .03:
            ROOT[ours] = [(round(-r.y, 3), round(r.x, 3)) for r in g]   # (forward, left): forward is -Y, left is +X
    # one-offs of the fight start (and, but for the falls, end) with the feet where the guard stance has them, so fading into
    # and out of the guard moves no planted foot; a foot is carried to its new place only while it is off the ground
    fix = None
    pose = 'guard' if ours in LEGS or ours not in ON_FEET else 'didle' if ours[0] == 'd' else 'idle'
    if ours in MATCH and pose in STANCE:
        fix = {}
        for s in 'LR':
            loc = [Vector((a[s].x - r.x, a[s].y + dy - r.y, 0)) for (_, _, a, _, _), dy, r in zip(frames, shift, rootxy)]
            z0 = min(a[s].z for _, _, a, _, _ in frames)
            air = [0.]
            for _, _, a, _, _ in frames[1:]:
                air.append(air[-1] + (1. if a[s].z > z0 + .02 else 0.))
            G = STANCE[pose][s]; d0 = Vector((G.x - loc[0].x, G.y - loc[0].y, 0)) if MATCH[ours] != 'end' else Vector((0, 0, 0))
            d1 = Vector((G.x - loc[-1].x, G.y - loc[-1].y, 0)) if MATCH[ours] in ('both', 'end') else Vector((0, 0, 0))
            n = len(frames)
            fix[s] = [d0 + (d1 - d0) * (air[i] / air[-1] if air[-1] > 0 else i / max(1, n - 1)) for i in range(n)]
    for i, ((f, SW, ankw, ballw, _), dy, rxy) in enumerate(zip(frames, shift, rootxy)):
        off = Vector((0, dy, 0)) - rxy
        if fix:
            ankw = {s: ankw[s] + fix[s][i] for s in 'LR'}; ballw = {s: ballw[s] + fix[s][i] for s in 'LR'}
        if i == 0 and ours in ('guard', 'idle', 'didle'):
            STANCE[ours] = {s: ankw[s] + off for s in 'LR'}; print('stance', ours, STANCE[ours])
        hip_add = Vector((0, 0, 0))
        if ours in LEGS:
            foot, hip_add = legs(ours, i / scn.render.fps); ankw = {s: ankw[s] + foot[s] for s in 'LR'}; ballw = {s: ballw[s] + foot[s] for s in 'LR'}
        ank = {s: At_inv @ (ankw[s] + off) for s in 'LR'}
        ball = {}
        for s in 'LR':
            w = ballw[s] + off; w.z = max(w.z, ball_floor[s]); ball[s] = At_inv @ w
        M = {}
        for b in order:
            rest = b.matrix_local
            basem = M[b.parent.name] @ b.parent.matrix_local.inverted() @ rest if b.parent else rest.copy()
            if b.name in inv:
                k = inv[b.name]
                q_w = SW[k].to_quaternion() @ ref[k].inverted() @ tgt_rest_q[b.name]
                if b.name == 'Hand.R' and (ours in BLADE or ours in BARREL):
                    turn = (q_w @ tgt_rest_q[b.name].inverted() @ (BARREL_REST if ours in BARREL else BLADE_REST)).rotation_difference(blade_dir(ours, i / scn.render.fps)); q_w = Quaternion().slerp(turn, 1 if ours in LEGS or ours in BARREL else .78) @ q_w
                q_a = At_q.inverted() @ q_w
                loc = basem.translation
                if b.name == 'Hips':
                    loc = At_inv @ (tgt_head['Hips'] + (SW[k].translation - R['hips0']) * ratio + off + hip_add)
                want = Matrix.LocRotScale(loc, q_a, basem.to_scale())
                side = b.name[-1]
                if b.name.startswith('UpperLeg'):
                    H = want.translation; K0 = child_head(want, b.name, LEG[side][1])
                    Kh = knee_ahead(H, ank[side], K0, At_inv.to_3x3(), side) if kind == 'CMU' else K0
                    K = two_bone(H, ank[side], Kh, *leg_len[side])
                    q_a = (K0 - H).normalized().rotation_difference((K - H).normalized()) @ q_a
                    want = Matrix.LocRotScale(loc, q_a, basem.to_scale())
                elif b.name.startswith('LowerLeg'):
                    Kp = want.translation; F0 = child_head(want, b.name, LEG[side][2])
                    q_a = (F0 - Kp).normalized().rotation_difference((ank[side] - Kp).normalized()) @ q_a
                    want = Matrix.LocRotScale(loc, q_a, basem.to_scale())
                elif b.name.startswith('Foot') and ball_local[side] is not None:
                    # turn the foot so its ball lands where the source's toe joint is: a foot rolling onto its toes
                    # pivots there instead of pushing a rigid shoe through the ground
                    A0 = want.translation; cur = want @ ball_local[side]
                    q_a = (cur - A0).normalized().rotation_difference((ball[side] - A0).normalized()) @ q_a
                    if kind == 'CMU':      # an ankle has its limits: toes pointed no further back than a runner's as he pushes off, nor pulled up further than in a deep lunge
                        shin = (A0 - M[LEG[side][1]].translation).normalized(); toes = (q_a @ rest.to_quaternion().inverted() @ (At_inv.to_3x3() @ Vector((0, -1, 0)))).normalized()
                        n_ = shin.angle(toes); n1 = max(math.radians(50), min(math.radians(130), n_))
                        if abs(n1 - n_) > 1e-4: q_a = Quaternion(shin.cross(toes).normalized(), n1 - n_) @ q_a
                    want = Matrix.LocRotScale(loc, q_a, basem.to_scale())
            else:
                want = basem
            M[b.name] = want
            if b.name in inv:
                basis = basem.inverted() @ want
                pb = tgt_arm.pose.bones[b.name]
                pb.rotation_quaternion = basis.to_quaternion()
                pb.keyframe_insert('rotation_quaternion', frame=f - f0)
                if b.name == 'Hips':
                    pb.location = basis.translation
                    pb.keyframe_insert('location', frame=f - f0)
    tad.action = None
    print('clip', ours, '<-', kind, src_name, f1 - f0 + 1, 'frames')
    return new


made_acts = {}
ON_FEET = {'startL': 'start', 'startR': 'start', 'stopL': 'end', 'stopR': 'end', 'turnL': 'both', 'turnR': 'both',
           'dstartL': 'start', 'dstartR': 'start', 'dstopL': 'end', 'dstopR': 'end', 'dturnL': 'both', 'dturnR': 'both'}     # these begin or end as he stands idle
GAITS = {'walk', 'trot', 'jog', 'run', 'charge', 'back', 'dwalk', 'dtrot', 'djog', 'drun', 'hwalk', 'hjog', 'hrun', 'qwalk', 'qjog', 'qrun', 'flee', 'bwalk', 'btrot', 'bjog', 'brun'}; GROUND = {}; ROOT = {}; STANCE = {}; EXTRA = {}
MATCH = {**{k: 'both' for k in ('cut1', 'cut2', 'cut3', 'cut4', 'stab', 'parry', 'block', 'hit', 'hit2', 'hit3')},
         **{k: 'start' for k in ('die1', 'die2', 'die3')}, **ON_FEET}
for ours, kind, src_name, loop in CLIPS:
    a = retarget(ours, kind, src_name, loop)
    if a:
        made_acts[ours] = (a, loop)

# ---------------------------------------------------------------- what the game needs to know about each clip, measured here
# ground speed of a gait (how fast the planted foot travels back), when a stroke lands, and how far a clip carries the hips.
FPS = scn.render.fps
meta = {}
for ours, (a, loop) in made_acts.items():
    set_action(tgt_arm, a)
    f0, f1 = int(a.frame_range[0]), int(math.ceil(a.frame_range[1])); n = f1 - f0 + 1
    feet, hand, hips = {'L': [], 'R': []}, [], []
    for f in range(f0, f1 + 1):
        scn.frame_set(f)
        for s in 'LR':
            m = At @ tgt_arm.pose.bones[f'Foot.{s}'].matrix
            feet[s].append((m.translation.copy(), m.translation + m.to_3x3().normalized() @ Vector((0, .12, 0))))   # ankle and toe
        hand.append((At @ tgt_arm.pose.bones['Hand.R'].matrix).translation.copy())
        hips.append((At @ tgt_arm.pose.bones['Hips'].matrix).translation.copy())
    d = {'n': n, 'len': round((n - 1) / FPS, 4), 'loop': loop}
    if loop and n > 4:   # ground speed: the median velocity of a foot while it is flat on the ground, taken backwards
        vs = []
        for s in 'LR':
            low = [min(p[0].z, p[1].z) for p in feet[s]]; flat = min(low) + .02
            for i in range(n - 1):
                if low[i] < flat and low[i + 1] < flat:
                    vs.append(((feet[s][i + 1][0] + feet[s][i + 1][1]) / 2 - (feet[s][i][0] + feet[s][i][1]) / 2) * FPS)
        if vs:
            med = lambda xs: sorted(xs)[len(xs) // 2]
            d['fwd'] = round(med([v.y for v in vs]), 3)    # forward is -Y: the planted foot moves +Y at the ground speed
            d['left'] = round(-med([v.x for v in vs]), 3)  # left is +X: the planted foot moves -X
            d['planted'] = len(vs)
        if GROUND.get(ours):   # a gait evened out above: its steady pace is exact
            d['fwd'] = round(GROUND[ours], 3)
    if not loop:
        sp = [(hand[i + 1] - hand[i]).length * FPS for i in range(n - 1)]
        i0 = max(1, int(n * .15)); pk = max(range(i0, max(i0 + 1, n - 1)), key=lambda i: sp[i]) if n > 3 else 0
        d['hit'] = round((pk + .5) / FPS, 3); d['hand_peak'] = round(sp[pk], 2)
        if ours in ROOT:
            d['root'] = ROOT[ours]; d['moveF'], d['moveL'] = ROOT[ours][-1]
    d.update(EXTRA.get(ours, {}))
    if ours.lstrip('d')[:-1] in ('start', 'stop'):     # which moment of a run he ends (or begins) in, so that the stride goes on unbroken
        for g in ('jog', 'run'):
            d[g] = [round(x, 3) for x in mocap.nearest_phase(TAKES[ours], -1 if 'start' in ours else 0, TAKES[('d' if ours[0] == 'd' else '') + g])]
    meta[ours] = d
    print('meta', ours, {k: v for k, v in d.items() if k != 'root'})
import json
with open(OUT.replace('.glb', '.json'), 'w') as fh:
    json.dump({'fps': FPS, 'looks': LOOK_META, 'clips': meta}, fh, indent=1)
# NLA tracks for the export
for ours, (a, loop) in made_acts.items():
    tr = tad.nla_tracks.new(); tr.name = ours; tr.strips.new(ours, 0, a)


# ---------------------------------------------------------------- export: the armature, the looks, the clips
for pb in tgt_arm.pose.bones:
    pb.rotation_quaternion = Quaternion(); pb.location = Vector()
for o in list(bpy.data.objects):
    if o is not tgt_arm and o not in made:
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in [tgt_arm] + made:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='NLA_TRACKS',
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_morph=False,
                          export_force_sampling=False, export_optimize_animation_size=True, export_materials='PLACEHOLDER')
# vertex data in bytes (normals, colours, skin weights): about half the size, no visible change
import quantize_glb
quantize_glb.quantize(OUT)
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
