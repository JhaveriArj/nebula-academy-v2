"""Bakes the station's light into its points, and writes public/3d/station.glb, station.hdr and the small models
that fly about. Six kinds of light are kept apart, so the site can turn each one up, down or another color:
  _LIGHT  field lamps, open sky, planet     _GLOW  lines of light, team colors, warm work lamps"""
import math
import os
import subprocess
import sys

import bpy
import numpy as np

import station_out as so
from build import TAU, Kit, polar

path = so.path
ENV = 40.0      # The brightest lamp the picture of reflections keeps.
WHITE = 2.0     # The brightest light a point can keep.


def one_color(d, color, power):
    li = bpy.data.materials.new('glow')
    li.use_nodes = True
    p = next(n for n in li.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (0, 0, 0, 1)
    p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = (*color, 1), power
    return li


def grey(name, v):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value, p.inputs['Roughness'].default_value = (v, v, v, 1), 1
    p.inputs['Specular IOR Level'].default_value = 0
    return m


def bake(objs, mats, S, D, samples, bay=False):
    """Two passes of three. Every surface is grey, so red, green and blue never mix: each one is a light of its own."""
    sc = bpy.context.scene
    keep = {o.name: list(o.data.materials) for o in objs}
    d = np.array(S['planet'], float)
    d /= np.linalg.norm(d)
    out = {}
    for name, glow in (('_LIGHT', {}), ('_GLOW', {'strip': ((1, 0, 0), 3), 'red_strip': ((0, 1, 0), 4), 'blue_strip': ((0, 1, 0), 4), 'amber': ((0, 0, 1), 9), 'lamp': ((0, 0, 1), 7), 'screen': ((1, 0, 0), 0.4)})):
        for o in list(bpy.data.objects):
            if o.type == 'LIGHT':
                bpy.data.objects.remove(o)
        sc.world = wd = bpy.data.worlds.new(name)
        wd.use_nodes = True
        nt = wd.node_tree
        bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
        if name == '_LIGHT':
            if bay:
                for x in (-1.5, 0.3, 2.0):
                    li = bpy.data.lights.new('tube', 'AREA')
                    li.shape, li.size, li.size_y, li.energy, li.color = 'RECTANGLE', 0.15, 4.5, 26, (1, 0, 0)
                    q = bpy.data.objects.new('rig', li)
                    q.location = so.to_blender((x, 2.80, -0.3))
                    sc.collection.objects.link(q)
            else:
                so.rig_lights(D, (1, 0, 0), 45)
            so.planet_light(d, (0, 0, 1), 2.0 if bay else 1.5)
            img = bpy.data.images.load(path('art/renders/space.exr'), check_existing=True)
            co, mp, tx, bw, cc = (nt.nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexEnvironment', 'ShaderNodeRGBToBW', 'ShaderNodeCombineColor'))
            tx.image = img
            mp.inputs['Rotation'].default_value = (0, 0, -math.pi / 2)
            nt.links.new(co.outputs['Generated'], mp.inputs[0])
            nt.links.new(mp.outputs[0], tx.inputs[0])
            nt.links.new(tx.outputs[0], bw.inputs[0])
            nt.links.new(bw.outputs[0], cc.inputs[1])
            nt.links.new(cc.outputs[0], bg.inputs[0])
            bg.inputs[1].default_value = 3.2
        else:
            bg.inputs[1].default_value = 0
        cache = {}
        for o in objs:
            for i, m in enumerate(keep[o.name]):
                n = m.name
                if n not in cache:
                    r, g, b, *_ = mats[n]
                    cache[n] = one_color(o, *glow[n]) if n in glow else grey(n + name, min(0.6, max(0.05, (r + g + b) / 3 * 1.3)))
                o.data.materials[i] = cache[n]
        for o in objs:
            at = o.data.color_attributes.new(name, 'FLOAT_COLOR', 'CORNER')
            o.data.color_attributes.active_color = at
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            sc.cycles.samples = samples
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS', margin=0)
            a = np.empty(len(at.data) * 4, np.float32)
            at.data.foreach_get('color', a)
            out[o.name, name] = a.reshape(-1, 4)[:, :3]
            print('baked', o.name, name, np.percentile(out[o.name, name], [50, 95, 99.5], axis=0).round(3).tolist(), flush=True)
    for o in objs:
        for i, m in enumerate(keep[o.name]):
            o.data.materials[i] = m
    return out


def smooth_light(o, vals):
    """A single point can miss the light. Corners at the same spot that face the same way share theirs."""
    me = o.data
    n = len(me.loops)
    vi, nr = np.empty(n, np.int32), np.empty(n * 3, np.float32)
    me.loops.foreach_get('vertex_index', vi)
    me.corner_normals.foreach_get('vector', nr)
    key = np.concatenate([vi[:, None], np.round(nr.reshape(-1, 3) * 6).astype(np.int32)], 1)
    _, back, count = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    back = back.ravel()
    out = np.empty_like(vals)
    for c in range(vals.shape[1]):
        out[:, c] = (np.bincount(back, vals[:, c]) / count)[back]
    return out


def export(objs, name):
    raw = path(f'art/renders/{name}.raw.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=raw, use_selection=True, export_apply=True, export_yup=True, export_materials='EXPORT', export_attributes=True, export_vertex_color='NONE', export_texcoords=False, export_image_format='NONE')
    subprocess.run(['node', path('scripts/pack-glb.mjs'), raw, path(f'public/3d/{name}.glb')], check=True)
    print(name + '.glb', os.path.getsize(path(f'public/3d/{name}.glb')) // 1024, 'KB', flush=True)


def pack_light(objs, lit):
    for o in objs:
        for name in ('_LIGHT', '_GLOW'):
            v = np.sqrt(np.clip(smooth_light(o, lit[o.name, name]) / WHITE, 0, 1))
            me = o.data
            me.color_attributes.remove(me.color_attributes[name])
            at = me.attributes.new(name, 'FLOAT_VECTOR', 'CORNER')
            at.data.foreach_set('vector', v.astype(np.float32).ravel())


def mirror_ball(name, at, look=(0, 0)):
    """Everything seen from one spot, small, with the lamps as bright as they are. Shiny things reflect it."""
    sc = bpy.context.scene
    c = bpy.data.cameras.new('p')
    c.type, c.panorama_type, c.clip_end = 'PANO', 'EQUIRECTANGULAR', 2000
    o = bpy.data.objects.new('p', c)
    o.location, o.rotation_euler = so.to_blender(at), (math.pi / 2, 0, 0)
    sc.collection.objects.link(o)
    sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = 1024, 512
    sc.cycles.samples, sc.cycles.use_denoising = 64 if so.DRAFT else 300, True
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth = 'OPEN_EXR', '16'
    sc.render.filepath = path(f'art/renders/{name}.exr')
    bpy.ops.render.render(write_still=True)
    i = bpy.data.images.load(sc.render.filepath)
    a = np.empty(1024 * 512 * 4, np.float32)
    i.pixels.foreach_get(a)
    a = a.reshape(256, 2, 512, 2, 4).mean((1, 3))
    a[..., 3] = 1
    # Kept as a small picture: the fourth root of the light, so dark corners and bright lamps both fit.
    so.save((np.clip(a[..., :3], 0, ENV) / ENV) ** 0.25, name + '-env', 88)
    print(name + '-env', 'light', a[..., :3].mean((0, 1)).round(3), flush=True)


def run(b, S, objs):
    samples = 48 if so.DRAFT else 512
    d = so.sky(S, stars=False, camera_power=1.6)
    so.planet_light(d, (1.0, 0.44, 0.20), 1.1)
    so.rig_lights(b.D, (1.0, 0.96, 0.90), 45)
    mirror_ball('station', (0, 0.6, 0))
    bpy.data.objects.remove(bpy.data.objects['planet'])
    if '--env' in sys.argv:
        return
    lit = bake(objs, b.MATS, S, b.D, samples)
    pack_light(objs, lit)
    export(objs, 'station')
