"""Lights the station, takes its pictures and writes its files. station.py builds the shapes and calls run()."""
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

from build import TAU, polar

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
path = lambda p: os.path.join(HERE, p)
DRAFT = '--draft' in sys.argv
TILE_M = 4.0


# ---------------------------------------------------------------- the skin of the station: one square of plates, 4 m across, that repeats
def skin(px=2048):
    """Tone, roughness and height of worn metal plates. Everything wraps round, so no edge shows."""
    r = np.random.default_rng(8)
    fx, fy = np.meshgrid(np.fft.fftfreq(px), np.fft.fftfreq(px))
    f = np.hypot(fx, fy) + 1e-9

    def cloud(lo, power, stretch=1.0, seed=0):
        g = np.random.default_rng(seed).standard_normal((px, px))
        ff = np.hypot(fx * stretch, fy) + 1e-9
        a = np.fft.ifft2(np.fft.fft2(g) * np.where(ff < lo / px, 0, ff ** -power)).real
        return (a - a.mean()) / a.std()
    # Cut the square into plates, again and again.
    plates = []

    def split(x0, y0, x1, y1, n):
        w, h = x1 - x0, y1 - y0
        if n == 0 or (min(w, h) < px * 0.10) or (n < 4 and r.random() < 0.16):
            plates.append((x0, y0, x1, y1))
            return
        k = r.uniform(0.32, 0.68)
        k = round(k * 8) / 8
        if w > h * r.uniform(0.75, 1.3):
            m = int(x0 + w * k)
            split(x0, y0, m, y1, n - 1), split(m, y0, x1, y1, n - 1)
        else:
            m = int(y0 + h * k)
            split(x0, y0, x1, m, n - 1), split(x0, m, x1, y1, n - 1)
    split(0, 0, px, px, 6)
    tone, high, rough = np.ones((px, px)), np.zeros((px, px)), np.zeros((px, px))
    yy, xx = np.mgrid[0:px, 0:px]
    mm = px / TILE_M / 1000
    for x0, y0, x1, y1 in plates:
        s = np.s_[y0:y1, x0:x1]
        edge = np.minimum(np.minimum(xx[s] - x0, x1 - 1 - xx[s]), np.minimum(yy[s] - y0, y1 - 1 - yy[s])) / mm
        tone[s] = 1 + r.normal(0, 0.10)
        rough[s] = r.normal(0, 0.05)
        high[s] = np.clip((edge - 2) / 7, 0, 1) * 1.0
        tone[s] *= 0.42 + 0.58 * np.clip((edge - 1) / 4, 0, 1)
        tone[s] *= 1 + 0.16 * np.exp(-((edge - 9) / 5) ** 2)        # Worn bright along the edge
        if r.random() < 0.55 and min(x1 - x0, y1 - y0) > 150:       # Screws round the plate
            step = 90 + r.integers(0, 60)
            pts = [(x, y) for x in np.arange(x0 + 22, x1 - 12, step) for y in (y0 + 22, y1 - 23)] + [(x, y) for y in np.arange(y0 + 22, y1 - 12, step) for x in (x0 + 22, x1 - 23)]
            for x, y in pts:
                q = np.s_[max(0, int(y) - 9):int(y) + 10, max(0, int(x) - 9):int(x) + 10]
                d = np.hypot(xx[q] - x, yy[q] - y) / mm / 1.0
                high[q] += 0.55 * np.clip(1 - (d / 9) ** 4, 0, 1)
                tone[q] *= 1 - 0.45 * np.exp(-((d - 11) / 2.5) ** 2) + 0.18 * (d < 8)
        if r.random() < 0.18 and min(x1 - x0, y1 - y0) > 200:       # A hatch pressed into it
            m = int(min(x1 - x0, y1 - y0) * 0.2)
            q = np.s_[y0 + m:y1 - m, x0 + m:x1 - m]
            e = np.minimum(np.minimum(xx[q] - x0 - m, x1 - m - 1 - xx[q]), np.minimum(yy[q] - y0 - m, y1 - m - 1 - yy[q])) / mm
            high[q] -= 0.7 * np.clip(e / 8, 0, 1)
            tone[q] *= 0.93
    grime, fine, streak = cloud(3, 1.45, 1, 1), cloud(40, 0.7, 1, 2), cloud(6, 1.1, 0.06, 3)
    tone *= 1 + 0.07 * grime + 0.03 * fine + 0.04 * streak
    rough += 0.030 * grime + 0.030 * fine + 0.030 * cloud(5, 1.3, 1, 4)
    # Scratches: thin, long, in every direction, a little brighter and smoother than what they cross.
    for _ in range(900):
        n = int(r.uniform(30, 420) * px / 2048)
        a, bend = r.uniform(0, TAU), r.normal(0, 0.0012)
        t = np.arange(n)
        x = (r.uniform(0, px) + np.cumsum(np.cos(a + bend * t))).astype(int) % px
        y = (r.uniform(0, px) + np.cumsum(np.sin(a + bend * t))).astype(int) % px
        k = np.sin(t / n * math.pi) * r.uniform(0.1, 0.45)
        tone[y, x] *= 1 + k * 0.8
        rough[y, x] -= k * 0.25
        high[y, x] -= k * 0.10
    high += 0.012 * fine
    return tone, rough, high


def save(a, name, q, colorspace='Non-Color', keep=False):
    h, w = a.shape[:2]
    b = np.ones((h, w, 4), np.float32)
    b[..., :a.shape[2]] = np.clip(a, 0, 1)
    i = bpy.data.images.new(name, w, h)
    i.colorspace_settings.name = colorspace
    i.pixels.foreach_set(b.ravel())
    p = path(f'art/renders/{name}.png')
    i.file_format, i.filepath_raw = 'PNG', p
    i.save()
    if q:
        subprocess.run(['cwebp', '-quiet', '-q', str(q), '-m', '6', '-sharp_yuv', p, '-o', path(f'public/3d/{name}.webp')], check=True)
        print(name, w, os.path.getsize(path(f'public/3d/{name}.webp')) // 1024, 'KB', flush=True)
    return p


def paint_skin():
    tone, rough, high = skin()
    px = tone.shape[0]
    mm = px / TILE_M / 1000
    gx = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) / 2 * mm * 2.6 * 2
    gy = (np.roll(high, -1, 0) - np.roll(high, 1, 0)) / 2 * mm * 2.6 * 2
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(np.stack([tone * 0.5, 0.5 + rough, np.clip(high * 0.5 + 0.4, 0, 1)], -1), 'hull', 0)
    save(np.stack([tone * 0.5, 0.5 + rough, tone * 0.5], -1), 'hull-out', 0)     # The site needs no height.
    subprocess.run(['cwebp', '-quiet', '-q', '46', '-m', '6', path('art/renders/hull-out.png'), '-o', path('public/3d/hull.webp')], check=True)
    save(n * 0.5 + 0.5, 'hull-bumps', 80)


# ---------------------------------------------------------------- how things look in Blender
def looks(mats):
    img = bpy.data.images.load(path('art/renders/hull.png'))
    img.colorspace_settings.name = 'Non-Color'
    made = {}

    def make(name):
        if name in made:
            return made[name]
        r, g, b, rough, metal, glow = mats[name]
        m = made[name] = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        p.inputs['Base Color'].default_value = (r, g, b, 1)
        p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value = rough, metal
        if glow:
            p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = (r, g, b, 1), glow
            return m
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        mp = nt.nodes.new('ShaderNodeMapping')
        big = name in ('solar',)
        mp.inputs['Scale'].default_value = (1 / TILE_M,) * 3
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.projection, t.projection_blend = img, 'BOX', 0.05
        nt.links.new(geo.outputs['Position'], mp.inputs[0])
        nt.links.new(mp.outputs[0], t.inputs[0])
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs[0], sep.inputs[0])
        mul = nt.nodes.new('ShaderNodeVectorMath')
        mul.operation = 'SCALE'
        mul.inputs[0].default_value = (r * 2, g * 2, b * 2)
        nt.links.new(sep.outputs[0], mul.inputs['Scale'])
        nt.links.new(mul.outputs[0], p.inputs['Base Color'])
        ro = nt.nodes.new('ShaderNodeMath')
        ro.operation = 'ADD'
        ro.inputs[1].default_value = rough - 0.5
        nt.links.new(sep.outputs[1], ro.inputs[0])
        nt.links.new(ro.outputs[0], p.inputs['Roughness'])
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.35, 0.004
        nt.links.new(sep.outputs[2], bump.inputs['Height'])
        nt.links.new(bump.outputs[0], p.inputs['Normal'])
        return m
    return make


def to_blender(d):
    return Vector((d[0], -d[2], d[1]))


def sky(s, camera_power=0.85, light_power=0.9, stars=True):
    """The painted sky, and the planet on a card far away."""
    img = bpy.data.images.load(path('art/renders/space.exr'))
    if stars:
        w, h = img.size
        a = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(h, w, 4)
        r = np.random.default_rng(4)
        n = 16000
        d = r.standard_normal((n, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        x, y = ((np.arctan2(d[:, 0], -d[:, 2]) / TAU + 0.5) * w).astype(int) % w, ((np.arcsin(d[:, 1]) / math.pi + 0.5) * h).astype(int) % h
        k = r.pareto(1.7, n) * 0.28
        dim = np.clip(1 - a[y, x, :3].max(1) * 1.4, 0.05, 1)
        a[y, x, :3] += (np.clip(k, 0, 9) * dim)[:, None] * np.where(r.random((n, 1)) < 0.3, (1, 0.75, 0.5), (0.8, 0.9, 1.0))
        img.pixels.foreach_set(a.ravel())
        img.pack()
    sc = bpy.context.scene
    sc.world = wd = bpy.data.worlds.new('space')
    wd.use_nodes = True
    nt = wd.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    co, mp, tx = (nt.nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexEnvironment'))
    tx.image = img
    mp.inputs['Rotation'].default_value = (0, 0, -math.pi / 2)
    nt.links.new(co.outputs['Generated'], mp.inputs[0])
    nt.links.new(mp.outputs[0], tx.inputs[0])
    nt.links.new(tx.outputs[0], bg.inputs[0])
    lp, m = nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeMapRange')
    m.inputs['To Min'].default_value, m.inputs['To Max'].default_value = light_power, camera_power
    nt.links.new(lp.outputs['Is Camera Ray'], m.inputs[0])
    nt.links.new(m.outputs[0], bg.inputs[1])
    d = np.array(s['planet'], float)
    d /= np.linalg.norm(d)
    far = 400
    size = far * math.tan(math.radians(s['planetWide'])) * 2 * 2.42
    bpy.ops.mesh.primitive_plane_add(size=size, location=to_blender(d * far))
    o = bpy.context.object
    o.name = 'planet'
    o.rotation_euler = to_blender(-d).to_track_quat('Z', 'Y').to_euler()
    pm = bpy.data.materials.new('planet')
    pm.use_nodes = True
    nt = pm.node_tree
    nt.nodes.clear()
    t, e, tr, ad, out = (nt.nodes.new(k) for k in ('ShaderNodeTexImage', 'ShaderNodeEmission', 'ShaderNodeBsdfTransparent', 'ShaderNodeAddShader', 'ShaderNodeOutputMaterial'))
    t.image = bpy.data.images.load(path('art/renders/planet.exr'))
    t.image.alpha_mode = 'CHANNEL_PACKED'      # Its light is already multiplied by how solid it is.
    inv = nt.nodes.new('ShaderNodeInvert')
    nt.links.new(t.outputs['Color'], e.inputs[0])
    nt.links.new(t.outputs['Alpha'], inv.inputs['Color'])
    nt.links.new(inv.outputs[0], tr.inputs[0])
    nt.links.new(e.outputs[0], ad.inputs[0])
    nt.links.new(tr.outputs[0], ad.inputs[1])
    nt.links.new(ad.outputs[0], out.inputs[0])
    o.data.materials.append(pm)
    o.visible_shadow = o.visible_diffuse = False
    pm.surface_render_method = 'BLENDED'
    return d


def planet_light(d, color, power, angle=16):
    li = bpy.data.lights.new('planet', 'SUN')
    li.energy, li.angle, li.color = power, math.radians(angle), color
    o = bpy.data.objects.new('planet_light', li)
    o.rotation_euler = to_blender(d + np.array([0, 0.10, 0])).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def rig_lights(D, color, power):
    out = []
    for g in D['rig']['lamps']:
        a = math.radians(g)
        at = polar(D['rig']['r'], a, D['rig']['y'] - 0.34)
        d = np.array([0, 0.25, 0]) - at
        d /= np.linalg.norm(d)
        li = bpy.data.lights.new('rig', 'AREA')
        li.shape, li.size, li.size_y, li.energy, li.color, li.spread = 'RECTANGLE', 0.6, 0.3, power, color, math.radians(100)
        o = bpy.data.objects.new('rig', li)
        o.location, o.rotation_euler = to_blender(at + d * 0.27), to_blender(-d).to_track_quat('Z', 'Y').to_euler()
        bpy.context.scene.collection.objects.link(o)
        out.append(o)
    return out


def sheet_look(name, sheet):
    """The field's and robots' own baked pictures, for a still."""
    glass = {'clear': (0.9, 0.95, 1, 0.10), 'skin': (0.9, 0.95, 1, 0.2), 'smoke': (0.3, 0.35, 0.4, 0.4), 'edge': (0.8, 0.9, 1, 0.6)}
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    kind = name.split('.')[0]
    if kind in glass:
        *c, a = glass[kind]
        p.inputs['Base Color'].default_value, p.inputs['Alpha'].default_value, p.inputs['Roughness'].default_value = (*c, 1), a, 0.08
        return m
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(path('public/3d/floor-biobuzz.webp' if kind == 'floor' else f'art/renders/{sheet}-color.png'), check_existing=True)
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'UVMap.001'
    nt.links.new(uv.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.9 if kind == 'floor' else 0.45
    if kind in ('brushed', 'alu', 'steel'):
        p.inputs['Metallic'].default_value = 0.8
    return m


def bring(name, at=(0, 0), turn=0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path(f'art/renders/{name}.raw.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    seen = {}
    for o in new:
        if o.type == 'MESH':
            for sl in o.material_slots:
                k = sl.material.name if sl.material else 'x'
                if k not in seen:
                    seen[k] = sheet_look(k, name)
                sl.material = seen[k]
    hub = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(hub)
    for o in new:
        if o.parent is None:
            o.parent = hub
    hub.location, hub.rotation_euler = (at[0], -at[1], 0), (0, 0, turn)
    return new


def glass_look():
    m = bpy.data.materials.new('dome_glass')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    f, g, t, mx, out = (nt.nodes.new(k) for k in ('ShaderNodeFresnel', 'ShaderNodeBsdfGlossy', 'ShaderNodeBsdfTransparent', 'ShaderNodeMixShader', 'ShaderNodeOutputMaterial'))
    f.inputs[0].default_value = 1.35
    g.inputs['Roughness'].default_value = 0.02
    t.inputs[0].default_value = (0.94, 0.95, 0.97, 1)
    nt.links.new(f.outputs[0], mx.inputs[0])
    nt.links.new(t.outputs[0], mx.inputs[1])
    nt.links.new(g.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])
    return m


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'
    p.get_devices()
    for d in p.devices:
        d.use = d.type == 'METAL'
    bpy.context.scene.cycles.device = 'GPU'


def camera(eye, look, fov_up, wide=16 / 9):
    c = bpy.data.cameras.new('c')
    c.clip_start, c.clip_end = 0.05, 2000
    c.sensor_fit, c.angle = 'VERTICAL', math.radians(fov_up)
    o = bpy.data.objects.new('c', c)
    o.location = to_blender(eye)
    o.rotation_euler = (o.location - to_blender(look)).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o


def run(b):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    if '--skin' in sys.argv or not os.path.exists(path('art/renders/hull.png')):
        paint_skin()
        if '--skin' in sys.argv:
            return
    sc.render.engine = 'CYCLES'
    gpu()
    S = dict(b.S)
    S.update(b.ALL['looks'].get(b.LOOK, {}))
    if '--things' in sys.argv:
        import station_things
        return station_things.run(b, S)
    kits = b.assemble(b.LOOK)
    make = looks(b.MATS)
    objs = [k.make(make) for k in kits]
    print('faces', {o.name: len(o.data.polygons) for o in objs}, 'points', sum(len(o.data.vertices) for o in objs), flush=True)
    if b.LOOK in ('a', 'b', 'c') or '--still' in sys.argv:
        still(b, S, make)
    else:
        import station_bake
        station_bake.run(b, S, objs)


def still(b, S, make):
    from build import Kit
    sc = bpy.context.scene
    d = sky(S)
    planet_light(d, (1.0, 0.44, 0.20), 1.1)
    rig_lights(b.D, (1.0, 0.96, 0.90), 45)
    k = Kit('glass')
    rows, n = 24, 96
    v = [b.dome_at(j / rows, i / n * TAU, 0.05)[0] for j in range(rows + 1) for i in range(n)]
    k.raw(v, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(rows) for i in range(n)], 'glass')
    k.make(lambda _: glass_look())
    bring('field-biobuzz')
    for x, z, t in ((-1.0, 0.95, 0.6), (0.95, -1.05, -2.2), (1.15, 0.85, 2.4), (-0.95, -1.2, -0.4)):
        bring('robot-club', (x, z), t)
    sc.view_settings.view_transform, sc.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
    sc.view_settings.exposure = 0.15
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces, sc.cycles.sample_clamp_indirect = (48 if DRAFT else 160), True, 6, 8
    sc.render.resolution_x, sc.render.resolution_y = (1280, 720) if DRAFT else (1920, 1080)
    tag = b.arg('--tag', b.LOOK)
    for name, eye, look, fov in (('driver', (-2.95, 1.42, 0.0), (0.1, 0.62, 0.0), 58), ('wide', (-3.4, 2.3, 7.2), (0.9, 1.5, 0), 46)):
        if (only := b.arg('--only')) and only != name:
            continue
        camera(eye, look, fov)
        sc.render.filepath = path(f'art/renders/station-{tag}-{name}.png')
        bpy.ops.render.render(write_still=True)
        print('still', tag, name, flush=True)
