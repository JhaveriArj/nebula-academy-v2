"""The home page's pictures, rendered in Cycles from the same models and textures the site draws live.
npm run art -- path_stills [0 1 2 ...] [--draft]     0 is the first view, 1 to 10 are the stops.
Run path_world, robot_club, robot_tank, field_detail, world_textures and mascot first."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from path_world import *      # brings kit, STOPS, CAM0 and the places


def image(file, data=True):
    im = bpy.data.images.load(path(file), check_existing=True)
    im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    return im


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def surface(m, file, size, bump, tone, rough):
    """The same picture weather.ts lays on, from three sides."""
    nt, p = m.node_tree, principled(m)
    new, link = nt.nodes.new, nt.links.new
    geo, scale, tex = new('ShaderNodeNewGeometry'), new('ShaderNodeVectorMath'), new('ShaderNodeTexImage')
    scale.operation = 'SCALE'
    scale.inputs['Scale'].default_value = 1 / size
    tex.image, tex.projection, tex.projection_blend = image(file), 'BOX', 0.3
    link(geo.outputs['Position'], scale.inputs[0]), link(scale.outputs[0], tex.inputs[0])
    sep = new('ShaderNodeSeparateColor')
    link(tex.outputs[0], sep.inputs[0])
    # tone: 1 + (blue - 0.5) * tone
    mul = new('ShaderNodeMath')
    mul.operation = 'MULTIPLY_ADD'
    mul.inputs[1].default_value, mul.inputs[2].default_value = tone, 1 - tone / 2
    link(sep.outputs[2], mul.inputs[0])
    mix = new('ShaderNodeVectorMath')
    mix.operation = 'SCALE'
    if p.inputs['Base Color'].links:
        link(p.inputs['Base Color'].links[0].from_socket, mix.inputs[0])
    else:
        mix.inputs[0].default_value = p.inputs['Base Color'].default_value[:3]
    link(mul.outputs[0], mix.inputs['Scale']), link(mix.outputs[0], p.inputs['Base Color'])
    b = new('ShaderNodeBump')
    b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = bump, size * 0.012
    link(sep.outputs[2], b.inputs['Height']), link(b.outputs[0], p.inputs['Normal'])
    if rough:
        r = new('ShaderNodeMath')
        r.operation = 'MULTIPLY_ADD'
        r.inputs[1].default_value, r.inputs[2].default_value = rough, p.inputs['Roughness'].default_value - rough / 2
        link(sep.outputs[2], r.inputs[0]), link(r.outputs[0], p.inputs['Roughness'])


def bring(name, sheet=None, floor=None):
    before = set(bpy.data.objects)
    mats = set(bpy.data.materials)
    bpy.ops.import_scene.gltf(filepath=path('art/renders', name + '.raw.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    for m in set(bpy.data.materials) - mats:
        if not sheet or not m.use_nodes:
            continue
        nt, p = m.node_tree, principled(m)
        color, orm, uv, sep = (nt.nodes.new(k) for k in ('ShaderNodeTexImage', 'ShaderNodeTexImage', 'ShaderNodeUVMap', 'ShaderNodeSeparateColor'))
        base = m.name.split('.')[0]
        layers = next(o for o in new if o.type == 'MESH' and m.name in o.data.materials).data.uv_layers
        uv.uv_map = layers[-1].name
        if base == 'floor' and floor:
            color.image = image(f'art/renders/{floor}.png', False)
            nt.links.new(uv.outputs[0], color.inputs[0]), nt.links.new(color.outputs[0], p.inputs['Base Color'])
            p.inputs['Roughness'].default_value = 0.85
            continue
        if base in ('clear', 'smoke', 'skin'):
            p.inputs['Alpha'].default_value = 0.22
            continue
        color.image, orm.image = image(f'art/renders/{sheet}-color.png', False), image(f'art/renders/{sheet}-orm.png')
        for t in (color, orm):
            nt.links.new(uv.outputs[0], t.inputs[0])
        nt.links.new(color.outputs[0], p.inputs['Base Color'])
        nt.links.new(orm.outputs[0], sep.inputs[0])
        nt.links.new(sep.outputs[1], p.inputs['Roughness']), nt.links.new(sep.outputs[2], p.inputs['Metallic'])
    return new


def stand(objs, spot):
    """Puts everything without a parent under one empty, placed where the site places it."""
    root = empty('at_' + spot, (0, 0, 0))
    root.matrix_world = bpy.data.objects[spot].matrix_world.copy()
    for o in objs:
        if o.parent is None:
            o.parent = root
    return root


def copy_of(objs):
    twin = {o: o.copy() for o in objs}
    for o, t in twin.items():
        bpy.context.scene.collection.objects.link(t)
        t.parent = twin.get(o.parent)
        t.matrix_parent_inverse = o.matrix_parent_inverse.copy()
    return list(twin.values())


def sky(d):
    """The panorama, sharp stars, and the ringless planet with its rim of air."""
    w = bpy.context.scene.world or bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    env, at = nt.nodes.new('ShaderNodeTexEnvironment'), nt.nodes.new('ShaderNodeTexCoord')
    env.image = image('art/renders/sky.png', False)
    nt.links.new(at.outputs['Generated'], env.inputs[0])
    stars, ramp, add = nt.nodes.new('ShaderNodeTexVoronoi'), nt.nodes.new('ShaderNodeValToRGB'), nt.nodes.new('ShaderNodeVectorMath')
    stars.inputs['Scale'].default_value = 130
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (2.2, 2.2, 2.4, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.075, (0, 0, 0, 1)
    nt.links.new(at.outputs['Generated'], stars.inputs['Vector']), nt.links.new(stars.outputs['Distance'], ramp.inputs[0])
    # only some cells hold a star, with different brightness
    cell, pick, dim = nt.nodes.new('ShaderNodeSeparateColor'), nt.nodes.new('ShaderNodeMath'), nt.nodes.new('ShaderNodeVectorMath')
    pick.operation, dim.operation = 'POWER', 'SCALE'
    pick.inputs[1].default_value = 7
    nt.links.new(stars.outputs['Color'], cell.inputs[0]), nt.links.new(cell.outputs[0], pick.inputs[0])
    nt.links.new(ramp.outputs[0], dim.inputs[0]), nt.links.new(pick.outputs[0], dim.inputs['Scale'])
    nt.links.new(env.outputs[0], add.inputs[0]), nt.links.new(dim.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.7
    # the planet: three.js (455, 165, -640) is Blender (455, 640, 165)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=112, segments=96, ring_count=64, location=(455, 640, 165), rotation=(0.25, -0.32, 0.6))
    ball = bpy.context.object
    bpy.ops.object.shade_smooth()
    m = bpy.data.materials.new('planet_still')
    m.use_nodes = True
    ball.data.materials.append(m)
    nt, p = m.node_tree, principled(m)
    t, rim, mix = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeLayerWeight'), nt.nodes.new('ShaderNodeMixRGB')
    t.image = image('art/renders/planet.png', False)
    rim.inputs[0].default_value = 0.25
    mix.inputs[2].default_value = (0.34, 0.66, 0.82, 1)
    nt.links.new(rim.outputs['Facing'], mix.inputs[0]), nt.links.new(t.outputs[0], mix.inputs[1]), nt.links.new(mix.outputs[0], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.9


def lamp(kind, at, energy, color, size=0.3, target=None, spot=None):
    l = bpy.data.lights.new('lamp', kind)
    l.energy, l.color = energy, color
    if kind == 'AREA':
        l.size = size
    else:
        l.shadow_soft_size = size
    if spot:
        l.spot_size, l.spot_blend = spot, 0.8
    o = bpy.data.objects.new('lamp', l)
    o.location = at
    if target is not None:
        o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)


def mascot():
    before = set(bpy.data.objects)
    with bpy.data.libraries.load(path('art/blend/mascot.blend')) as (src, dst):
        dst.objects = [n for n in src.objects if n.startswith('mascot')]
    objs = [o for o in dst.objects if o]
    for o in objs:
        bpy.context.scene.collection.objects.link(o)
    root = empty('at_mascot', (0, 0, 0))
    root.matrix_world = bpy.data.objects['mascot_spot'].matrix_world.copy()
    for o in objs:
        if o.parent is None:
            o.parent = root


if __name__ == '__main__':
    reset()
    bring('path-world')
    for m in list(bpy.data.materials):
        plain = m.name.split('.')[0]
        if not m.use_nodes or principled(m).inputs['Emission Strength'].default_value > 1 and sum(principled(m).inputs['Emission Color'].default_value[:3]) > 0.05 or plain == 'clear':
            continue
        if plain == 'dust':
            surface(m, 'art/renders/ground.png', 5.5, 0.55, 0.9, 0)
        elif plain == 'rock':
            surface(m, 'art/renders/ground.png', 1.7, 0.5, 0.8, 0)
        else:
            surface(m, 'art/renders/worn.png', 1.3, 0.10, 0.34, 0.34)
    hero = bring('robot-hero', 'robot-hero')
    second = copy_of(hero)
    stand(hero, 'robot_spot'), stand(second, 'launch_spot')
    stand(bring('robot-tank', 'robot-tank'), 'tank_spot')
    field = bring('field-biobuzz', 'field-biobuzz', 'floor-biobuzz')
    red = next(o for o in field if o.name.startswith('hive_red'))
    target = copy_of([red] + list(red.children_recursive))
    for n, tilt in (('hive_red', -30), ('hive_blue', 30)):
        o = next(o for o in field if o.name.startswith(n))
        o.rotation_mode = 'XYZ'
        o.rotation_euler.x += math.radians(tilt)
    stand(field, 'deck_spot')
    target[0].location = (0, 0, 0)
    target[0].rotation_mode = 'XYZ'
    target[0].rotation_euler.x += math.radians(-30)
    stand(target, 'hive_spot')
    mascot()
    film(sun=5.2, fill=0.0, sky=(0, 0, 0), sun_dir=SUN, angle=0.5, exposure=0.12)
    bpy.context.scene.view_settings.view_transform = 'Khronos PBR Neutral'
    for name, energy, color, d in (('cool', 0.55, (0.42, 0.61, 1), (6, -5, 2)), ('sky', 0.30, (0.5, 0.62, 0.9), (-2, -5, 6))):
        l = bpy.data.lights.new(name, 'SUN')
        l.energy, l.color, l.angle = energy, color, math.radians(60)
        o = bpy.data.objects.new(name, l)
        o.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()
        bpy.context.scene.collection.objects.link(o)
    sky(SUN)
    lamp('AREA', (-0.4, -2.4, 2.3), 26, (0.86, 0.92, 1), 1.2, (0.40, 1.1, 0.7))      # softly on the mascot
    lamp('AREA', (-0.9, -1.5, 1.5), 9, (1, 0.86, 0.70), 0.9, (-0.9, -0.25, 1.0))
    lamp('AREA', (-0.7, -0.85, 1.72), 7, (1, 0.76, 0.52), 0.5, (-0.7, -0.25, 1.0))
    lamp('SPOT', (-0.2, -2.4, 2.6), 110, (1, 0.9, 0.8), 0.15, ROBOT + Z * 0.2, 0.9)
    lamp('POINT', (1.95, 0.3, 1.15), 9, (1, 0.45, 0.2), 0.12)
    lamp('POINT', base(3) + Vector((0.3, 0, 2.5)), 60, (1, 0.93, 0.82), 0.4)
    want = [int(a) for a in ONLY] or list(range(11))
    for n in want:
        cam, look = (CAM0, LOOK0) if n == 0 else (base(n) + Vector(STOPS[n][1]), base(n) + Vector(STOPS[n][2]))
        name = f'stop-{n:02d}' if n else 'home-hero'
        kit.LENS_FOCUS = (ROBOT - CAM0).length if n == 0 else (look - cam).length
        shoot(name, (2400, 1350) if n == 0 else (2000, 1250), cam, look, VFOV, samples=96)
        if not DRAFT:
            webp(name, q=80, width=2000 if n == 0 else 1600)
            if n == 0:
                webp(name, 'home-hero-1000', q=78, width=1000)
