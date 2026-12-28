"""Turns forge.py's materials into textures the website can load.

atlas()  unwraps every part into one sheet and bakes colour, and shadow + roughness + metal.
grain()  makes three small repeating surface textures: brushed metal, plastic and rubber.

Models carry two sets of UVs: the first repeats the grain at real size, the second is the atlas.
src/ui/three/materials.ts puts them together. Textures are separate files, not inside the GLB,
because loading them from inside one needs a looser security policy."""
from forge import *
import time


TINTED = {'paint', 'trim', 'sign'}     # these keep their own name, so the website can colour them


def solid(name):
    return name not in GLASS and name not in GLOW


def atlas(objs, name, size=2048, still=(), quality=88, only=None):
    """`still` names the parts that never move, which may be shaded by each other."""
    t0 = time.time()
    seen, todo = set(), []
    for o in objs:
        if o.type == 'MESH' and o.data.name not in seen:
            seen.add(o.data.name)
            todo.append(o)
    for o in todo:
        o.data.uv_layers['atlas'].active = True
        o.data.uv_layers['atlas'].active_render = True
    bpy.ops.object.select_all(action='DESELECT')
    for o in todo:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        ok = [solid(m.name) for m in o.data.materials]
        done = o.data.attributes['done'].data
        for p in o.data.polygons:
            p.select = ok[p.material_index] and not done[p.index].value
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in todo:
        ok = [solid(m.name) for m in o.data.materials]
        for p in o.data.polygons:
            p.select = ok[p.material_index]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='AXIS_ALIGNED', shape_method='AABB', margin_method='FRACTION', margin=1.6 / size)
    bpy.ops.object.mode_set(mode='OBJECT')
    used = 0
    for o in todo:
        uv = o.data.uv_layers['atlas'].data
        ok = [solid(m.name) for m in o.data.materials]
        for p in o.data.polygons:
            if not ok[p.material_index]:
                for l in p.loop_indices:
                    uv[l].uv = (0.0005, 0.0005)
                continue
            q = [uv[l].uv for l in p.loop_indices]
            used += abs(sum(a.x * b.y - b.x * a.y for a, b in zip(q, q[1:] + q[:1]))) / 2
    print(f'atlas {name}: unwrapped in {time.time() - t0:.0f} s, {used * 100:.0f}% of the sheet used')

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    gpu()
    sc.cycles.use_adaptive_sampling = False
    images = {}
    for kind in ('color', 'orm'):
        im = bpy.data.images.new(f'{name}-{kind}', size, size, alpha=False, float_buffer=False)
        im.colorspace_settings.name = 'sRGB' if kind == 'color' else 'Non-Color'
        im.generated_color = (0.2, 0.2, 0.2, 1) if kind == 'color' else (1, 0.5, 0, 1)
        images[kind] = im
    undo = []
    targets = {}
    for m in {m for o in todo for m in o.data.materials}:
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        old = out.inputs[0].links[0].from_socket
        undo.append((nt, out, old))
        tex = nt.nodes.new('ShaderNodeTexImage')
        nt.nodes.active = tex
        em = nt.nodes.new('ShaderNodeEmission')
        keep = {n.label: n.outputs[0] for n in nt.nodes if n.type == 'REROUTE' and n.label}
        if keep:
            ao = node(nt, 'ShaderNodeAmbientOcclusion', {'Distance': 0.07}, samples=16).outputs['AO']
            orm = node(nt, 'ShaderNodeCombineColor', {0: ao, 1: keep['rough'], 2: keep['metal']}).outputs[0]
            targets[m.name] = (nt, tex, em, {'color': keep['color'], 'orm': orm})
        else:
            targets[m.name] = (nt, tex, em, None)
        nt.links.new(em.outputs[0], out.inputs[0])
    sc.render.bake.margin = 3
    sc.render.bake.margin_type = 'EXTEND'
    sc.render.bake.use_clear = False
    groups = [[o for o in todo if o.name in still]] + [[o] for o in todo if o.name not in still]
    for kind, samples in (('color', 6), ('orm', 14)):
        sc.cycles.samples = samples
        for nt, tex, em, socks in targets.values():
            tex.image = images[kind]
            if socks:
                nt.links.new(socks[kind], em.inputs['Color'])
        for g in groups:
            if not g:
                continue
            alone = g[0].name not in still
            for o in bpy.context.scene.objects:
                if o.type == 'MESH':
                    clear = all(not solid(m.name) for m in o.data.materials) if o.data.materials else True
                    o.hide_render = clear or (alone and o not in g)
            bpy.ops.object.select_all(action='DESELECT')
            for o in g:
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type='EMIT')
        print(f'  baked {kind} at {time.time() - t0:.0f} s')
    for o in bpy.context.scene.objects:
        o.hide_render = False
    for nt, out, old in undo:
        nt.links.new(old, out.inputs[0])
    for kind, im in images.items():
        png = path('art/renders', f'{name}-{kind}.png')
        im.filepath_raw, im.file_format = png, 'PNG'
        im.save()
        cweb(png, path('public/3d', f'{name}-{kind}.webp'), quality)
    print(f'atlas {name}: done in {time.time() - t0:.0f} s')
    return images


def cweb(png, out, q):
    exe = next((p for p in ('/opt/homebrew/bin/cwebp', '/usr/local/bin/cwebp') if os.path.exists(p)), 'cwebp')
    subprocess.run([exe, '-quiet', '-q', str(q), '-m', '6', '-sharp_yuv', png, '-o', out], check=True)
    print('webp', os.path.basename(out), os.path.getsize(out) // 1024, 'KB')


def use_atlas(objs, images):
    """Swaps the shader materials for plain textured ones, to check the bake and render faster."""
    for m in {m for o in objs if o.type == 'MESH' for m in o.data.materials}:
        if not solid(m.name) or not m.node_tree:
            continue
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        uv = node(nt, 'ShaderNodeUVMap', uv_map='atlas').outputs[0]
        c = node(nt, 'ShaderNodeTexImage', {'Vector': uv})
        c.image = images['color']
        o = node(nt, 'ShaderNodeTexImage', {'Vector': uv})
        o.image = images['orm']
        sep = node(nt, 'ShaderNodeSeparateColor', {0: o.outputs[0]})
        nt.links.new(c.outputs[0], b.inputs['Base Color'])
        nt.links.new(sep.outputs[1], b.inputs['Roughness'])
        nt.links.new(sep.outputs[2], b.inputs['Metallic'])


def grain():
    """Seamless normal maps, 40 mm across, made by filtering noise so the edges meet."""
    import numpy as np
    rng = np.random.default_rng(7)
    n = 512
    fx, fy = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)

    def noise_(shape):
        a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * shape).real
        return (a - a.mean()) / a.std()
    lines = noise_(np.exp(-(fx / 3.0) ** 2) * (np.abs(fy) > 6) * np.exp(-(fy / 150.0) ** 2))
    broad = noise_(np.exp(-(fx / 2.0) ** 2) * np.exp(-((np.abs(fy) - 20) / 14.0) ** 2))
    r = np.hypot(fx, fy)
    pebble = noise_(np.exp(-((r - 62) / 26.0) ** 2))
    fine = noise_(np.exp(-((r - 130) / 50.0) ** 2))
    lump = noise_(np.exp(-((r - 24) / 14.0) ** 2))
    for name, h, k in (('brushed', lines * 0.7 + broad * 0.5, 0.10), ('plastic', np.tanh(pebble) + fine * 0.25, 0.085), ('rubber', lump * 0.9 + pebble * 0.5 + fine * 0.5, 0.11)):
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
        z = np.ones_like(h)
        L = np.sqrt(dx * dx + dy * dy + 1)
        px = np.stack([-dx / L * 0.5 + 0.5, -dy / L * 0.5 + 0.5, z / L * 0.5 + 0.5, z], -1).astype('f4')
        im = bpy.data.images.new('grain-' + name, n, n, alpha=False)
        im.colorspace_settings.name = 'Non-Color'
        im.pixels.foreach_set(px.ravel())
        png = path('art/renders', f'grain-{name}.png')
        im.filepath_raw, im.file_format = png, 'PNG'
        im.save()
        cweb(png, path('public/3d', f'grain-{name}.webp'), 82)


def export(name, objs, compress=True):
    """GLB with positions, normals and both UV sets. scripts/pack-glb.mjs makes it small."""
    raw = path('art/renders', name + '.raw.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        if o.type == 'MESH':     # 64 tiles of 40 mm fit in 0 to 1, which packs small
            uv = o.data.uv_layers['tile'].data
            if not o.data.get('tiled'):
                o.data['tiled'] = 1
                for d in uv:
                    d.uv = (d.uv.x / 2560 + 0.5, d.uv.y / 2560 + 0.5)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                              export_texcoords=True, export_normals=True, export_tangents=False, export_vertex_color='NONE',
                              export_materials='EXPORT', export_image_format='NONE', export_animations=False,
                              export_cameras=False, export_lights=False, export_extras=False)
    out = path('public/3d', name + '.glb')
    groups = path('art/renders', 'groups.json')
    json.dump({k: v[4].replace('turned', 'brushed') + ('-coat' if v[3] else '') + (f'-{k}' if k in TINTED else '') for k, v in LOOK.items()}, open(groups, 'w'))
    subprocess.run(['node', path('scripts/pack-glb.mjs'), raw, out, groups], check=True, cwd=ROOT)
    print(f'GLB {name}: {os.path.getsize(out) // 1024} KB, {tri_count(objs)} triangles')
