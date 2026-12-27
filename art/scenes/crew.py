"""The people who stand by the field: drivers with gamepads, a human player with NECTAR to send in, and a
referee. public/3d/crew.glb. Colour and soft shade are kept on the points of the mesh, so there is no picture
to load. The driver and the human player wear mid grey shirts: the site tints them for each alliance."""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
import people
import numpy as np

reset()
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
if '--cpu' not in sys.argv:
    gpu()
sc.cycles.samples = 48
SHIRT = (0.5, 0.5, 0.5)
CAST = (('driver_1', 41, dict(pose='stand', shirt=SHIRT, pad=True)), ('driver_2', 52, dict(pose='stand', shirt=SHIRT, pad=True)),
        ('player_1', 63, dict(pose='stand', shirt=SHIRT)), ('driver_3', 75, dict(pose='stand', shirt=SHIRT, pad=True)),
        ('referee_1', 18, dict(pose='stand', stripes=True)), ('referee_2', 27, dict(pose='stand', stripes=True)))
bpy.ops.mesh.primitive_plane_add(size=6)
ground = bpy.context.object
out = []
for name, seed, how in CAST:
    o = people.person(seed, name=name, **how)
    sc.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = 0.62
    bpy.ops.object.convert(target='MESH')
    me = o.data
    a = me.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = a
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    ao = np.empty(len(me.vertices) * 4, np.float32)
    a.data.foreach_get('color', ao)
    ao = ao.reshape(-1, 4)[:, 0] ** 0.8
    # One colour for each corner: the cloth it belongs to, in its own shade.
    c = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    base = []
    for mt in me.materials:
        b = next(n for n in mt.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        base.append((tuple(b.inputs['Base Color'].default_value[:3]), any(n.type == 'VALTORGB' for n in mt.node_tree.nodes)))
    col = np.ones((len(me.loops), 4), np.float32)
    for p in me.polygons:
        rgb, striped = base[p.material_index]
        if striped:
            rgb = (0.70, 0.70, 0.68) if math.floor(p.center.x * 23) % 2 else (0.012, 0.012, 0.014)
        for li in p.loop_indices:
            k = ao[me.loops[li].vertex_index]
            col[li, :3] = [v * (0.22 + 0.78 * k) for v in rgb]
    c.data.foreach_set('color', col.ravel())
    me.color_attributes.remove(me.color_attributes['shade'])
    me.color_attributes.active_color = me.color_attributes['Color']
    # Shirt and everything else are two materials, so the shirt can be tinted.
    shirt = next((i for i, (rgb, _) in enumerate(base) if abs(rgb[0] - 0.5) < 1e-3), -1)
    idx = [0 if p.material_index == shirt else 1 for p in me.polygons]
    me.materials.clear()
    for n in ('shirt', 'person'):
        mt = bpy.data.materials.get(n) or bpy.data.materials.new(n)
        mt.use_nodes = True
        nt = mt.node_tree
        if not any(x.type == 'VERTEX_COLOR' for x in nt.nodes):
            v = nt.nodes.new('ShaderNodeVertexColor')
            v.layer_name = 'Color'
            b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
            nt.links.new(v.outputs[0], b.inputs['Base Color'])
            b.inputs['Roughness'].default_value = 0.85
        me.materials.append(mt)
    for p, i in zip(me.polygons, idx):
        p.material_index = i
    print(name, len(me.polygons), 'faces')
    out.append(o)
    # The exporter keeps the colours of one material for each mesh, so the shirt becomes a mesh of its own.
    if len(set(idx)) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.separate(type='MATERIAL')
        bpy.ops.object.mode_set(mode='OBJECT')
        for part in bpy.context.selected_objects:
            if part != o:
                part.name = name + '_part'
                part.parent = o
                out.append(part)
bpy.ops.object.select_all(action='DESELECT')
for o in out:
    o.select_set(True)
raw = path('art/renders/crew.raw.glb')
bpy.ops.export_scene.gltf(filepath=raw, use_selection=True, export_apply=True, export_vertex_color='ACTIVE', export_yup=True)
subprocess.run(['node', path('scripts/pack-glb.mjs'), raw, path('public/3d/crew.glb')], check=True)
