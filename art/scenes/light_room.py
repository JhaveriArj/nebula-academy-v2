"""The studio the site's models reflect: soft boxes in a dark room, seen from its middle, as a
small panorama. public/3d/studio.hdr. The same key, fill and orange rim as forge.studio()."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *

BOXES = (   # direction, width, height, brightness, colour
    ((-1.0, 0.75, 1.0), 2.6, 1.9, 15, (1, 0.94, 0.86)),
    ((-0.2, 0.1, 1.6), 3.4, 0.7, 10, (1, 1, 1)),
    ((1.6, 0.9, 0.55), 1.2, 2.6, 4.2, (0.62, 0.78, 1)),
    ((1.0, -1.5, 0.45), 0.55, 2.6, 13, (1, 0.50, 0.24)),
    ((-1.3, -1.5, 0.7), 0.4, 2.8, 11, (0.78, 0.88, 1)),
    ((0.1, 2.0, 0.35), 2.8, 0.28, 6, (0.92, 0.96, 1)),
)
reset()
sc = bpy.context.scene
sc.world = bpy.data.worlds.new('room')
sc.world.use_nodes = True
nt = sc.world.node_tree
bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
up = node(nt, 'ShaderNodeSeparateXYZ', {0: node(nt, 'ShaderNodeTexCoord').outputs['Generated']}).outputs[2]
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = (0.055, 0.050, 0.046, 1)
ramp.color_ramp.elements[1].color = (0.10, 0.13, 0.19, 1)
ramp.color_ramp.elements.new(0.5).color = (0.16, 0.17, 0.20, 1)
nt.links.new(math_(nt, 'ADD', math_(nt, 'MULTIPLY', up, 0.5), 0.5), ramp.inputs[0])
nt.links.new(ramp.outputs[0], bg.inputs[0])
for i, (d, w, h, e, c) in enumerate(BOXES):
    d = Vector(d).normalized() * 3
    m = bpy.data.materials.new(f'box{i}')
    m.use_nodes = True
    t = m.node_tree
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
    # brighter in the middle, as a real soft box is
    g = node(t, 'ShaderNodeTexCoord').outputs['Generated']
    q = node(t, 'ShaderNodeVectorMath', {0: g, 1: (0.5, 0.5, 0)}, operation='DISTANCE').outputs['Value']
    s = math_(t, 'MULTIPLY', math_(t, 'SUBTRACT', 1.15, math_(t, 'MULTIPLY', q, 1.1)), e)
    t.links.new(node(t, 'ShaderNodeEmission', {'Color': (*c, 1), 'Strength': s}).outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1, location=d, rotation=(-d).to_track_quat('-Z', 'Y').to_euler())
    o = bpy.context.object
    o.scale = (w, h, 1)
    o.data.materials.append(m)
cam = bpy.data.cameras.new('c')
cam.type = 'PANO'
cam.panorama_type = 'EQUIRECTANGULAR'
co = bpy.data.objects.new('c', cam)
co.rotation_euler = (math.pi / 2, 0, 0)
sc.collection.objects.link(co)
sc.camera = co
sc.render.engine = 'CYCLES'
gpu()
sc.cycles.samples = 32
sc.render.resolution_x, sc.render.resolution_y = 512, 256
sc.render.image_settings.file_format = 'HDR'
sc.render.filepath = path('public/3d/studio.hdr')
bpy.ops.render.render(write_still=True)
print('webp studio.hdr', os.path.getsize(sc.render.filepath) // 1024, 'KB')
