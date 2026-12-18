"""Build the raid's people: public/models/men.glb.

Bodies, heads, legs and feet come from Quaternius's Ultimate Modular Men pack (CC0); the animations are KayKit's Character
Animations (CC0, Kay Lousberg) and are retargeted here from KayKit's Rig_Medium onto the Quaternius skeleton. The parts are
mixed and recoloured into period looks (sailors in slops, buccaneers in leather, Spanish soldiers in white coats and
tricornes, militia in homespun, townsfolk), joined into one mesh per look, coloured by vertex colour, and thinned for
crowds. Hats and weapons are modelled here and bound rigidly to the head and the right hand.

Sources (put them in $MEN_SRC, default /tmp/men):
  Quaternius modular men .glb: Beach, Farmer, Worker, Casual, Casual2, Suit
      (github.com/trebeljahr/quaternius-showcase, public/glb/modular_men/)
  KayKit animations: Rig_Medium_General, _MovementBasic, _CombatMelee, _CombatRanged, _Simulation (sit),
      _MovementAdvanced (crouch)
      (github.com/NoLimitNexus/game-models, library/animations/)

Run: .bvenv/bin/python tools/blender/build_men.py -- public/models/men.glb
"""
import bpy, bmesh, math, os, re, sys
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


# ---------------------------------------------------------------- the KayKit rig and its clips
CLIPS = {  # KayKit name -> ours
    'Idle_A': 'idle', 'Walking_A': 'walk', 'Running_A': 'run',
    'Melee_1H_Attack_Slice_Diagonal': 'cut1', 'Melee_1H_Attack_Chop': 'cut2', 'Melee_1H_Attack_Slice_Horizontal': 'cut3',
    'Melee_Block_Hit': 'parry', 'Melee_Blocking': 'guard', 'Hit_A': 'hit', 'Death_A': 'die1', 'Death_B': 'die2',
    'Ranged_2H_Shoot': 'fire', 'Ranged_2H_Reload': 'reload', 'Melee_2H_Attack_Stab': 'bayonet', 'Interact': 'work',
    # the movement system: a second idle (shifting weight, looking round), seated on a boat's thwart, crouched
    'Idle_B': 'idle2', 'Sit_Chair_Idle': 'sit', 'Crouching': 'crouch',
}
src_arm, actions = None, {}
for f in ['Rig_Medium_General', 'Rig_Medium_MovementBasic', 'Rig_Medium_CombatMelee', 'Rig_Medium_CombatRanged',
          'Rig_Medium_Simulation', 'Rig_Medium_MovementAdvanced']:
    if not os.path.exists(f'{SRC}/{f}.glb'):
        print('no', f); continue
    before = set(bpy.data.actions)
    for o in imp(f'{SRC}/{f}.glb'):
        if o.type == 'ARMATURE' and src_arm is None:
            src_arm = o
        elif o is not src_arm:
            bpy.data.objects.remove(o)
    for a in bpy.data.actions:
        if a not in before and base(a.name) in CLIPS and base(a.name) not in actions:
            actions[base(a.name)] = a
print('clips found:', sorted(actions))
sad = src_arm.animation_data or src_arm.animation_data_create()
for t in list(sad.nla_tracks):
    sad.nla_tracks.remove(t)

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


def paint(o, recolor):
    """Bake each face's material colour (or its replacement) into a vertex colour."""
    me = o.data
    attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    cols = [recolor.get(base(m.name), matcolor(m)) if m else (1, 1, 1) for m in me.materials]
    lin = lambda c: tuple((v / 255) ** 2.2 if v > 1 else v for v in c)
    for p in me.polygons:
        c = lin(cols[p.material_index] if p.material_index < len(cols) else (1, 1, 1))
        for li in p.loop_indices:
            attr.data[li].color = (*c, 1)
    me.color_attributes.active_color = attr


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


def tricorne(bm):  # three upturned sides round a low crown
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=3, radius1=.2, radius2=.24, depth=.08)
    for v in r['verts']: v.co.z += .02
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.12, radius2=.1, depth=.12)
    for v in r['verts']: v.co.z += .06


def cap(bm):  # a knitted Monmouth cap, flopped over
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.125, radius2=.05, depth=.16)
    for v in r['verts']: v.co.z += .05; v.co.y += max(0, v.co.z - .05) * .5


def scarf(bm):  # a knotted headscarf
    r = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=4, radius=.13)
    for v in r['verts']: v.co.z = max(v.co.z, -.01) * .85
    cube(bm, .05, .08, .05, 0, .13, -.02)


def brim(bm, rad=.24):  # a broad felt or straw hat
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=rad, radius2=rad * .96, depth=.025)
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=.12, radius2=.105, depth=.13)
    for v in r['verts']: v.co.z += .07


# where a hat sits, and how a weapon lies in the hand (KayKit's hand slot, carried across to our hand)
head_top = max((PARTS[('Farmer', 'Head')].matrix_world @ v.co).z for v in PARTS[('Farmer', 'Head')].data.vertices)
head_w = bone_world(tgt_arm, 'Head').translation
hand_r = bone_world(tgt_arm, 'Hand.R')
slot_q = (src_arm.matrix_world @ src_arm.data.bones['handslot.r'].matrix_local).to_quaternion() if 'handslot.r' in src_arm.data.bones else Quaternion()
GRIP_FIX = Quaternion((1, 0, 0), math.radians(-90))           # our props run along +Z; KayKit's slot holds a blade along its +Y
LONG_FIX = Quaternion((0, 1, 0), math.radians(90))            # and a long gun along its +X
grip_at = hand_r.translation + hand_r.to_3x3().normalized() @ Vector((0, .075, .02))


def prop_color(cols):
    return lambda p: cols[p.material_index] if p.material_index < len(cols) else cols[0]


LOOKS = {
    # name: parts, colour replacements, head prop, weapon
    'pirate_a': (dict(Body='Beach', Legs='Beach', Feet='Beach', Head='Casual'),
                 {'LightBrown': (.86, .82, .7), 'Red_Dark': (.62, .55, .42), 'White': (.85, .82, .74), 'Green': (.5, .2, .15)}, ('scarf', (.62, .12, .1)), 'cutlass'),
    'pirate_b': (dict(Body='Farmer', Legs='Worker', Feet='Worker', Head='Worker'),
                 {'LightBlue': (.25, .3, .45), 'Brown': (.3, .2, .12), 'Beige': (.8, .75, .6), 'Worker_Yellow': (.55, .12, .1), 'Brown2': (.45, .38, .28)}, None, 'cutlass'),
    'pirate_c': (dict(Body='Casual2', Legs='Beach', Feet='Beach', Head='Beach'),
                 {'LightBrown': (.5, .14, .12), 'Red_Dark': (.82, .78, .66), 'White': (.3, .3, .4)}, ('cap', (.25, .26, .35)), 'cutlass'),
    'pirate_d': (dict(Body='Worker', Legs='Farmer', Feet='Worker', Head='Casual2'),
                 {'Worker_Vest': (.18, .2, .32), 'Worker_Yellow': (.8, .76, .64), 'LightBrown': (.8, .76, .64), 'LightBlue': (.55, .5, .4)}, ('tricorne', (.1, .09, .08)), 'cutlass'),
    'bucc':     (dict(Body='Farmer', Legs='Worker', Feet='Worker', Head='Farmer'),
                 {'LightBlue': (.42, .3, .18), 'Beige': (.4, .3, .18), 'Brown': (.3, .2, .12), 'Brown2': (.35, .26, .16)}, None, 'musket'),
    'soldier':  (dict(Body='Suit', Legs='Suit', Feet='Suit', Head='Suit'),
                 {'Suit': (.88, .86, .8), 'Suit': (.88, .86, .8), 'White': (.92, .9, .86), 'Tie': (.2, .25, .5), 'Hair': (.85, .83, .8)}, ('tricorne', (.08, .08, .08)), 'bayonet'),
    'militia_a': (dict(Body='Farmer', Legs='Farmer', Feet='Farmer', Head='Farmer'),
                  {'LightBlue': (.72, .66, .52), 'Brown': (.35, .25, .15), 'Beige': (.78, .7, .45)}, None, 'machete'),
    'militia_b': (dict(Body='Casual', Legs='Farmer', Feet='Worker', Head='Casual'),
                  {'Purple': (.55, .42, .3), 'LightBlue': (.4, .36, .3), 'White': (.75, .72, .65)}, ('brim', (.72, .64, .42)), 'machete'),
    'folk':     (dict(Body='Casual2', Legs='Farmer', Feet='Beach', Head='Casual'),
                 {'LightBrown': (.82, .78, .68), 'LightBlue': (.45, .4, .32), 'Red_Dark': (.4, .3, .2)}, None, None),
}
HATS = {'tricorne': tricorne, 'cap': cap, 'scarf': scarf, 'brim': brim}
WEAPONS = {'cutlass': (cutlass, [STEEL, BRASS, DARKW]), 'machete': (machete, [STEEL, BRASS, WOOD, IRON]),
           'musket': (lambda bm: musket(bm), [STEEL, BRASS, WOOD, STEEL, IRON]), 'bayonet': (lambda bm: musket(bm, True), [STEEL, BRASS, WOOD, STEEL, IRON])}

made = []
for look, (parts, recolor, hat, weapon) in LOOKS.items():
    objs = []
    for part, ch in parts.items():
        src = PARTS[(ch, part)]
        o = src.copy(); o.data = src.data.copy(); scn.collection.objects.link(o); o.data.validate(clean_customdata=False)
        paint(o, recolor); objs.append(o)
    if hat:
        kind, col = hat
        objs.append(solid(look + '_hat', HATS[kind], col, 'Head', Vector((head_w.x, head_w.y, head_top - (.06 if kind != 'scarf' else .1)))))
    if weapon:
        fn, cols = WEAPONS[weapon]
        objs.append(solid(look + '_wpn', fn, prop_color(cols), 'Hand.R', grip_at, slot_q @ (LONG_FIX if weapon in ('musket', 'bayonet') else GRIP_FIX)))
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = look; o.data.validate(clean_customdata=False)
    for m in list(o.data.materials):
        pass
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

# ---------------------------------------------------------------- retarget: KayKit's world-space turns onto our bones
MAP = {'hips': 'Hips', 'spine': 'Abdomen', 'chest': 'Chest', 'head': 'Head',
       'upperarm.l': 'UpperArm.L', 'lowerarm.l': 'LowerArm.L', 'hand.l': 'Hand.L',
       'upperarm.r': 'UpperArm.R', 'lowerarm.r': 'LowerArm.R', 'hand.r': 'Hand.R',
       'upperleg.l': 'UpperLeg.L', 'lowerleg.l': 'LowerLeg.L', 'foot.l': 'Foot.L',
       'upperleg.r': 'UpperLeg.R', 'lowerleg.r': 'LowerLeg.R', 'foot.r': 'Foot.R'}
INV = {v: k for k, v in MAP.items()}
As = src_arm.matrix_world.copy()
src_rest_q = {k: (As @ src_arm.data.bones[k].matrix_local).to_quaternion() for k in MAP}
tgt_rest_q = {v: (At @ TB[v].matrix_local).to_quaternion() for v in MAP.values()}
src_hips_rest = (As @ src_arm.data.bones['hips'].matrix_local).translation
tgt_hips_rest = (At @ TB['Hips'].matrix_local).translation
ratio = tgt_hips_rest.z / max(1e-6, src_hips_rest.z)
At_q, At_inv = At.to_quaternion(), At.inverted()
order = sorted(TB, key=lambda b: len(b.parent_recursive))
tad = tgt_arm.animation_data or tgt_arm.animation_data_create()
for t in list(tad.nla_tracks):
    tad.nla_tracks.remove(t)
for pb in tgt_arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
print('hip ratio', ratio)

for kk, ours in CLIPS.items():
    act = actions.get(kk)
    if not act:
        print('missing clip', kk); continue
    sad.action = act
    if hasattr(sad, 'action_slot') and act.slots:
        sad.action_slot = act.slots[0]
    f0, f1 = int(act.frame_range[0]), int(math.ceil(act.frame_range[1]))
    new = bpy.data.actions.new(ours); tad.action = new
    for f in range(f0, f1 + 1):
        scn.frame_set(f)
        M = {}
        for b in order:
            rest = b.matrix_local
            basem = M[b.parent.name] @ b.parent.matrix_local.inverted() @ rest if b.parent else rest.copy()
            if b.name in INV:
                k = INV[b.name]
                wp = As @ src_arm.pose.bones[k].matrix
                q_w = wp.to_quaternion() @ src_rest_q[k].inverted() @ tgt_rest_q[b.name]
                q_a = At_q.inverted() @ q_w
                loc = basem.translation
                if b.name == 'Hips':
                    loc = At_inv @ (tgt_hips_rest + (wp.translation - src_hips_rest) * ratio)
                want = Matrix.LocRotScale(loc, q_a, basem.to_scale())
            else:
                want = basem
            M[b.name] = want
            if b.name in INV:
                basis = basem.inverted() @ want
                pb = tgt_arm.pose.bones[b.name]
                pb.rotation_quaternion = basis.to_quaternion()
                pb.keyframe_insert('rotation_quaternion', frame=f - f0)
                if b.name == 'Hips':
                    pb.location = basis.translation
                    pb.keyframe_insert('location', frame=f - f0)
    tr = tad.nla_tracks.new(); tr.name = ours; tr.strips.new(ours, 0, new)
    tad.action = None
    print('clip', ours, f1 - f0 + 1, 'frames')

# ---------------------------------------------------------------- export: the armature, the looks, the clips
for pb in tgt_arm.pose.bones:
    pb.rotation_quaternion = Quaternion(); pb.location = Vector()
bpy.data.objects.remove(src_arm)
for o in list(bpy.data.objects):
    if o is not tgt_arm and o not in made:
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in [tgt_arm] + made:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='NLA_TRACKS',
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_morph=False,
                          export_force_sampling=False, export_optimize_animation_size=True, export_materials='PLACEHOLDER')
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
