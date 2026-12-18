"""Build the raid's plants and rocks: public/models/plants.glb.

From Quaternius's Ultimate Nature pack (CC0; github.com/trebeljahr/quaternius-showcase, public/glb/nature_pack/):
palms, broadleaf trees, ferns and big-leaved plants, bushes, a drooping tree that stands in for mangrove, mossy rocks.
Each is scaled to a real height, recoloured to a wet tropical green by vertex colour, and saved as one mesh, so the game
can scatter thousands of them as thin instances.

Run: .bvenv/bin/python tools/blender/build_plants.py -- public/models/plants.glb   ($PLANT_SRC: folder of the .glb files)
"""
import bpy, os, re, sys
SRC = os.environ.get('PLANT_SRC', '/tmp/qsc/public/glb/nature_pack')
OUT = sys.argv[-1] if sys.argv[-1].endswith('.glb') else 'plants.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# name in the game: source file, height (m), colour replacements by material
GREEN = {'Green': (.22, .42, .12), 'DarkGreen': (.12, .28, .08), 'Wood': (.36, .27, .18)}
ITEMS = {
    'palm1': ('PalmTree_1', 10, {'Green': (.3, .45, .14), 'DarkGreen': (.18, .34, .1), 'Wood': (.48, .4, .3)}),
    'palm2': ('PalmTree_2', 9, {'Green': (.3, .45, .14), 'DarkGreen': (.18, .34, .1), 'Wood': (.48, .4, .3)}),
    'palm3': ('PalmTree_3', 11, {'Green': (.3, .45, .14), 'DarkGreen': (.18, .34, .1), 'Wood': (.48, .4, .3)}),
    'tree1': ('CommonTree_1', 13, GREEN), 'tree2': ('CommonTree_2', 15, GREEN), 'tree3': ('CommonTree_3', 12, GREEN),
    'tree4': ('CommonTree_4', 14, GREEN),
    'fern1': ('Plant_1', 1.3, GREEN), 'fern2': ('Plant_3', 1.6, GREEN), 'fern3': ('Plant_5', 1.1, GREEN),
    'bush1': ('Bush_1', 1.8, GREEN), 'bush2': ('Bush_2', 1.5, GREEN),
    'mangrove': ('Willow_1', 5, {'DarkGreen': (.1, .22, .08), 'Wood': (.3, .24, .18)}),
    'rock1': ('Rock_Moss_1', 1.6, {'Rock': (.5, .48, .42), 'Green': (.28, .38, .16)}),
    'rock2': ('Rock_Moss_2', 2.2, {'Rock': (.5, .48, .42), 'Green': (.28, .38, .16)}),
    'rock3': ('Rock_1', 2.6, {'Rock': (.52, .5, .45)}),
}
base = lambda n: re.sub(r'\.\d+$', '', n)
made = []
for name, (fn, height, recolor) in ITEMS.items():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{fn}.glb')
    objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in objs if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for x in objs:
        if x is not o and x.name in bpy.data.objects:
            bpy.data.objects.remove(x)
    me = o.data
    zs = [v.co.z for v in me.vertices]; s = height / max(1e-6, max(zs) - min(zs))
    cx = sum(v.co.x for v in me.vertices) / len(me.vertices); cy = sum(v.co.y for v in me.vertices) / len(me.vertices)
    for v in me.vertices:   # standing on the origin, at its true height
        v.co.x = (v.co.x - (cx if name.startswith(('rock', 'bush', 'fern')) else 0)) * s
        v.co.y = (v.co.y - (cy if name.startswith(('rock', 'bush', 'fern')) else 0)) * s
        v.co.z = (v.co.z - min(zs)) * s
    o.location = (0, 0, 0)
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    def col(m):
        c = recolor.get(base(m.name)) if m else None
        if c: return c
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED': return tuple(n.inputs['Base Color'].default_value[:3])
        return (.3, .4, .2)
    cols = [col(m) for m in me.materials] or [(.3, .4, .2)]
    lin = lambda c: tuple(v ** 2.2 for v in c)
    for p in me.polygons:
        c = lin(cols[min(p.material_index, len(cols) - 1)])
        for li in p.loop_indices: attr.data[li].color = (*c, 1)
    me.color_attributes.active_color = attr
    me.materials.clear()
    for uv in list(me.uv_layers): me.uv_layers.remove(uv)
    mat = bpy.data.materials.get('Plants') or bpy.data.materials.new('Plants'); me.materials.append(mat)
    o.name = name; me.name = name; made.append(o)
    print(name, len(me.polygons), 'faces')
bpy.ops.object.select_all(action='DESELECT')
for o in made: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_vertex_color='ACTIVE', export_materials='PLACEHOLDER', export_animations=False)
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
