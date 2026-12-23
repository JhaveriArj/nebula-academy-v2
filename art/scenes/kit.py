"""Shared helpers for robots.py, fields.py and path_world.py: a small mesh builder, materials,
baked ambient occlusion, GLB export with packed normals and colours, and film-style rendering.
Metres, Z up, +Y forward. See docs/ART_PIPELINE.md."""
import json, math, os, random, struct, subprocess, sys
import bpy, bmesh
from mathutils import Matrix, Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DRAFT = '--draft' in sys.argv
ONLY = [a for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) if not a.startswith('--')]
FACTS = json.load(open(os.path.join(ROOT, 'content/season/biobuzz.json')))
RNG = random.Random(2026)


def path(*p):
    return os.path.join(ROOT, *p)


def lin(h):
    """'#RRGGBB' to linear RGB."""
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    bpy.ops.preferences.addon_enable(module='io_scene_gltf2')
    MATS.clear()


# name: (colour, metallic, roughness, alpha, emission strength)
PALETTE = {
    'alu': ('#C9CED3', 1.0, 0.34, 1, 0), 'alu_dark': ('#5B636C', 1.0, 0.42, 1, 0),
    'steel': ('#9AA1A8', 1.0, 0.28, 1, 0), 'black': ('#14171B', 0.0, 0.32, 1, 0),
    'hole': ('#0B0D10', 0.0, 0.8, 1, 0), 'rubber': ('#1C1E21', 0.0, 0.88, 1, 0),
    'roller': ('#33373C', 0.0, 0.7, 1, 0), 'flare': ('#FF6B2C', 0.0, 0.42, 1, 0),
    'compliant': ('#2F9E5B', 0.0, 0.6, 1, 0), 'motor': ('#E3B62B', 0.1, 0.4, 1, 0),
    'clear': ('#DCE8F0', 0.0, 0.06, 0.22, 0), 'smoke': ('#7D8A96', 0.0, 0.1, 0.42, 0),
    'wire_red': ('#B3202A', 0, 0.5, 1, 0), 'wire_black': ('#101215', 0, 0.55, 1, 0),
    'wire_blue': ('#2C59A8', 0, 0.5, 1, 0), 'white': ('#E8EAEC', 0, 0.55, 1, 0),
    'foam': ('#6C7075', 0, 0.94, 1, 0), 'foam_seam': ('#3A3E43', 0, 0.96, 1, 0),
    'foam_blue': ('#2E5CC0', 0, 0.94, 1, 0), 'foam_red': ('#C0362A', 0, 0.94, 1, 0),
    'foam_yellow': ('#E0AA30', 0, 0.94, 1, 0),
    'tape_red': ('#D3221F', 0, 0.75, 1, 0), 'tape_blue': ('#1D50D8', 0, 0.75, 1, 0),
    'red': ('#C5201F', 0, 0.45, 1, 0), 'blue': ('#1C3FC4', 0, 0.45, 1, 0),
    'petal': ('#E7A33A', 0, 0.5, 1, 0), 'stem': ('#4F9A3B', 0, 0.45, 1, 0), 'purple': ('#6A3C9A', 0, 0.5, 1, 0),
    'pollen': ('#F4C21C', 0, 0.5, 1, 0),
    # the world
    'dust': ('#6E6B68', 0, 0.97, 1, 0), 'rock': ('#5A5653', 0, 0.95, 1, 0),
    'hull': ('#B4BAC0', 0.35, 0.5, 1, 0), 'hull_dark': ('#444D57', 0.3, 0.55, 1, 0),
    'hull_white': ('#DADDDF', 0.1, 0.5, 1, 0), 'deck': ('#7A828B', 0.45, 0.55, 1, 0),
    'grate': ('#2B3138', 0.6, 0.6, 1, 0), 'shadow': ('#171B20', 0.2, 0.7, 1, 0),
    'solar': ('#16233F', 0.5, 0.25, 1, 0), 'paint': ('#E9EBEC', 0, 0.6, 1, 0),
    'lamp': ('#FFF1DC', 0, 0.5, 1, 7), 'lamp_warm': ('#FFB36B', 0, 0.5, 1, 6),
    'lamp_cool': ('#CFE4FF', 0, 0.5, 1, 5), 'lamp_flare': ('#FF7A3C', 0, 0.5, 1, 6),
    'screen': ('#8FC7E8', 0, 0.4, 1, 1.6), 'screen_dim': ('#4E86A8', 0, 0.5, 1, 0.5), 'lamp_go': ('#49F08B', 0, 0.5, 1, 4), 'star': ('#FFFFFF', 0, 1, 1, 2.2),
    'planet': ('#6F8791', 0, 1, 1, 0),
}
MATS = {}


def mat(name):
    if name in MATS:
        return MATS[name]
    hexv, metal, rough, alpha, emit = PALETTE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = lin(hexv)
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Alpha'].default_value = alpha
    if emit:
        b.inputs['Emission Color'].default_value = (*c, 1)
        b.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = alpha == 1
    m.diffuse_color = (*c, alpha)
    MATS[name] = m
    return m


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


class Part:
    """Collects primitives into one object. `m` is the current transform for everything added."""

    def __init__(self, name, pivot=(0, 0, 0)):
        self.name, self.pivot, self.bm, self.slots = name, Vector(pivot), bmesh.new(), []
        self.m = Matrix()

    def slot(self, name):
        if name not in self.slots:
            self.slots.append(name)
        return self.slots.index(name)

    def mesh(self, verts, faces, material, m=None):
        t = self.m @ m if m is not None else self.m
        vs = [self.bm.verts.new(t @ Vector(v)) for v in verts]
        s = self.slot(material)
        out = []
        for f in faces:
            try:
                fc = self.bm.faces.new([vs[i] for i in f])
            except ValueError:
                continue
            fc.material_index = s
            fc.smooth = True
            out.append(fc)
        return vs, out

    def box(self, c, size, material, bevel=0.0015, rot=None):
        """A box with one flat chamfer. `rot` is a Matrix about the box centre."""
        hx, hy, hz = (s / 2 for s in size)
        b = min(bevel, hx * 0.9, hy * 0.9, hz * 0.9)
        m = Matrix.Translation(Vector(c)) @ (rot.to_4x4() if rot is not None else Matrix())
        if b <= 0:
            v = [(sx * hx, sy * hy, sz * hz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
            f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
            return self.mesh(v, f, material, m)
        v, idx = [], {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    for a in range(3):  # the corner vertex lying on the face whose normal is axis a
                        p = [sx * (hx - b), sy * (hy - b), sz * (hz - b)]
                        p[a] += (sx, sy, sz)[a] * b
                        idx[(sx, sy, sz, a)] = len(v)
                        v.append(p)
        f = []
        for a in range(3):
            o = [i for i in range(3) if i != a]
            for s in (-1, 1):
                q = []
                for (u, w) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    k = [0, 0, 0]
                    k[a], k[o[0]], k[o[1]] = s, u, w
                    q.append(idx[(*k, a)])
                f.append(q)
        for a in range(3):  # edges parallel to axis a
            o = [i for i in range(3) if i != a]
            for u in (-1, 1):
                for w in (-1, 1):
                    k0, k1 = [0, 0, 0], [0, 0, 0]
                    k0[a], k1[a] = -1, 1
                    for k in (k0, k1):
                        k[o[0]], k[o[1]] = u, w
                    f.append((idx[(*k0, o[0])], idx[(*k1, o[0])], idx[(*k1, o[1])], idx[(*k0, o[1])]))
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    f.append(tuple(idx[(sx, sy, sz, a)] for a in range(3)))
        vs, fs = self.mesh(v, f, material, m)
        cen = (self.m @ m).translation
        for fc in fs:
            fc.normal_update()
            if fc.normal.dot(fc.calc_center_median() - cen) < 0:
                fc.normal_flip()
        return vs, fs

    def lathe(self, p0, axis, profile, material, seg=16, caps=True, up=None):
        """Turns (radius, distance) pairs about `axis` starting at p0."""
        axis = Vector(axis).normalized()
        u = (up or (Z if abs(axis.z) < 0.9 else X)).cross(axis).normalized()
        w = axis.cross(u)
        p0 = Vector(p0)
        v, f = [], []
        for r, d in profile:
            for i in range(seg):
                a = math.tau * i / seg
                v.append(p0 + axis * d + (u * math.cos(a) + w * math.sin(a)) * r)
        for j in range(len(profile) - 1):
            for i in range(seg):
                k = (i + 1) % seg
                f.append((j * seg + i, j * seg + k, (j + 1) * seg + k, (j + 1) * seg + i))
        if caps:
            if profile[0][0] > 1e-6:
                f.append(tuple(reversed(range(seg))))
            if profile[-1][0] > 1e-6:
                f.append(tuple((len(profile) - 1) * seg + i for i in range(seg)))
        return self.mesh(v, f, material)

    def cyl(self, p0, p1, r, material, seg=14, chamfer=0.0):
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).length
        c = min(chamfer, d * 0.4, r * 0.6)
        prof = [(r - c, 0), (r, c), (r, d - c), (r - c, d)] if c > 0 else [(r, 0), (r, d)]
        return self.lathe(p0, p1 - p0, prof, material, seg)

    def tube(self, pts, r, material, seg=6, closed=False):
        pts = [Vector(p) for p in pts]
        n = len(pts)
        v, f = [], []
        t0 = (pts[1] - pts[0]).normalized()
        u = (Z if abs(t0.z) < 0.9 else X).cross(t0).normalized()
        for i, p in enumerate(pts):
            a = pts[i - 1] if (i > 0 or closed) else p
            b = pts[(i + 1) % n] if (i < n - 1 or closed) else p
            t = (b - a).normalized()
            u = (u - t * u.dot(t)).normalized()
            w = t.cross(u)
            for k in range(seg):
                g = math.tau * k / seg
                v.append(p + (u * math.cos(g) + w * math.sin(g)) * r)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for k in range(seg):
                l = (k + 1) % seg
                f.append((i * seg + k, i * seg + l, j * seg + l, j * seg + k))
        if not closed:
            f.append(tuple(reversed(range(seg))))
            f.append(tuple((n - 1) * seg + k for k in range(seg)))
        return self.mesh(v, f, material)

    def wire(self, a, b, sag, r, material, n=8):
        """A cable that droops (or arches, with negative sag) between two points."""
        a, b = Vector(a), Vector(b)
        pts = [a.lerp(b, i / n) + Vector((0, 0, -sag * math.sin(math.pi * i / n))) for i in range(n + 1)]
        return self.tube(pts, r, material, 5)

    def prism(self, poly, depth, material, frame, double=False):
        """Extrudes a 2D outline (counter-clockwise) by depth along the frame's local z, centred."""
        n = len(poly)
        v = [(x, y, -depth / 2) for x, y in poly] + [(x, y, depth / 2) for x, y in poly]
        f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
        f += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        return self.mesh(v, f, material, frame)

    def quad(self, pts, material):
        return self.mesh(pts, [tuple(range(len(pts)))], material)

    def disc(self, c, normal, r, material, seg=8):
        c, normal = Vector(c), Vector(normal).normalized()
        u = (Z if abs(normal.z) < 0.9 else X).cross(normal).normalized()
        w = normal.cross(u)
        return self.quad([c + (u * math.cos(math.tau * i / seg) + w * math.sin(math.tau * i / seg)) * r
                          for i in range(seg)], material)

    def ball(self, c, r, material, seg=12, rings=7):
        prof = [(r * math.sin(math.pi * i / rings), r - r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
        prof[0], prof[-1] = (r * 0.03, prof[0][1]), (r * 0.03, prof[-1][1])
        return self.lathe(Vector(c) - Z * r, Z, prof, material, seg)

    def finish(self, sharp=52):
        """Makes the object, with its origin at the pivot and face-weighted normals."""
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.transform(self.bm, matrix=Matrix.Translation(-self.pivot), verts=self.bm.verts)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for s in self.slots:
            me.materials.append(mat(s))
        me.set_sharp_from_angle(angle=math.radians(sharp))
        ob = bpy.data.objects.new(self.name, me)
        ob.location = self.pivot
        bpy.context.scene.collection.objects.link(ob)
        wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        wn.keep_sharp = True
        wn.mode = 'FACE_AREA'
        apply_mods(ob)
        return ob


def frame(o, x, y):
    """Matrix whose local x and y are the given directions, at o."""
    x, y = Vector(x).normalized(), Vector(y).normalized()
    z = x.cross(y).normalized()
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(o)
    return m


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    me.name = old.name
    bpy.data.meshes.remove(old)


def link(ob, name, loc, rotation=None):
    """Another object sharing ob's mesh, so the GLB stores it once."""
    o = bpy.data.objects.new(name, ob.data)
    o.location = loc
    if rotation is not None:
        o.rotation_euler = rotation
    bpy.context.scene.collection.objects.link(o)
    return o


def empty(name, loc):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    o.empty_display_size = 0.3
    bpy.context.scene.collection.objects.link(o)
    return o


# ------------------------------------------------------------------ baked shade
def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type = 'METAL'
        p.get_devices()
        for d in p.devices:
            d.use = d.type != 'CPU'
        bpy.context.scene.cycles.device = 'GPU'
    except TypeError:
        bpy.context.scene.cycles.device = 'CPU'


def bake_ao(objs, distance=0.15, floor=0.35, samples=48, strength=1.0, skip=('clear', 'smoke'), vary=None):
    """Bakes ambient occlusion into a vertex colour that the glTF exporter writes as COLOR_0.
    `floor` is the darkest it may go. `vary` is an optional function(world position) -> multiplier."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    gpu()
    sc.cycles.samples = 12 if DRAFT else samples
    if not sc.world:
        sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = distance
    seen, todo = set(), []
    for o in objs:
        if o.type == 'MESH' and o.data.name not in seen:
            seen.add(o.data.name)
            todo.append(o)
    # Clear plates should not shade what is under them.
    hidden = []
    for o in objs:
        if o.type == 'MESH' and all(s.name in skip for s in o.data.materials):
            o.hide_render = True
            hidden.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in todo:
        a = o.data.color_attributes.new('AO', 'BYTE_COLOR', 'POINT')
        for d in a.data:
            d.color = (1, 1, 1, 1)
        o.data.color_attributes.active_color = a
        if o not in hidden:
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    for o in hidden:
        o.hide_render = False
    for o in todo:
        a = o.data.color_attributes['AO']
        glow = {i for i, s in enumerate(o.data.materials) if PALETTE.get(s.name, (0,) * 5)[4] or s.name in skip
                or s.name.startswith(('foam', 'tape'))}   # big flat floor tiles would smear the shade
        lit = set()
        for p in o.data.polygons:
            if p.material_index in glow:
                lit.update(p.vertices)
        for i, d in enumerate(a.data):
            v = d.color[0]
            v = 1 - (1 - max(floor, min(1, v * 1.08))) * strength
            if vary:
                v *= vary(o.matrix_world @ o.data.vertices[i].co)
            if i in lit:
                v = 1
            d.color = (v, v, v, 1)


# ------------------------------------------------------------------------ GLB
def export_glb(name, objs, small=()):
    """`small` names meshes whose positions may be stored as 16-bit steps with a scale on the node."""
    out = path('public/3d', name + '.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=False, export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_animations=False, export_cameras=False, export_lights=False)
    pack(out, set(small))
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == 'MESH')
    print(f'GLB {name}: {os.path.getsize(out) / 1024:.0f} KB, {tris} triangles, {len(objs)} nodes')


def pack(file, small=()):
    """Normals to signed bytes and colours to unsigned bytes (KHR_mesh_quantization, which
    GLTFLoader reads with no decoder). Everything else is copied as it is."""
    import numpy as np
    raw = open(file, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + n])
    binary = raw[20 + n + 8:]
    kind, box = {}, {}
    for node in j['nodes']:
        if node.get('name') not in small or 'mesh' not in node:
            continue
        acc = [j['accessors'][p['attributes']['POSITION']] for p in j['meshes'][node['mesh']]['primitives']]
        lo = [min(a['min'][i] for a in acc) for i in range(3)]
        hi = [max(a['max'][i] for a in acc) for i in range(3)]
        mid, half = [(a + b) / 2 for a, b in zip(lo, hi)], max(b - a for a, b in zip(lo, hi)) / 2
        node['translation'], node['scale'] = mid, [half] * 3
        for p in j['meshes'][node['mesh']]['primitives']:
            box[p['attributes']['POSITION']] = (mid, half)
    for me in j['meshes']:
        for p in me['primitives']:
            for k, a in p['attributes'].items():
                kind[a] = k
    dtypes = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    groups = {}      # one shared buffer view per kind of data keeps the header small
    for i, a in enumerate(j['accessors']):
        v = j['bufferViews'][a['bufferView']]
        w = width[a['type']]
        d = np.frombuffer(binary, dtypes[a['componentType']], a['count'] * w,
                          v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
        k = kind.get(i)
        stride = None
        if k == 'NORMAL':
            d = np.hstack([np.round(d * 127), np.zeros((len(d), 1))]).astype('i1')
            a.update(componentType=5120, normalized=True)
            a.pop('min', None), a.pop('max', None)
            stride = 4
        elif i in box:
            mid, half = box[i]
            q = np.clip(np.round((d - np.array(mid)) / half * 32767), -32767, 32767)
            d = np.hstack([q, np.zeros((len(q), 1))]).astype('<i2')
            a.update(componentType=5122, normalized=True, min=d.min(0)[:3].tolist(), max=d.max(0)[:3].tolist())
            stride = 8
        elif k == 'COLOR_0':
            top = {5121: 255, 5123: 65535}.get(a['componentType'], 1)
            c = np.ones((len(d), 4))
            c[:, :3] = d[:, :3] / top
            d = np.round(c * 255).astype('u1')
            a.update(componentType=5121, normalized=True, type='VEC4')
            stride = 4
        elif k is None and a['componentType'] == 5125 and d.max() < 65535:
            d = d.astype('<u2')
            a['componentType'] = 5123
        if k is not None and stride is None:
            stride = d.nbytes // len(d)
        g = groups.setdefault((k, a['componentType']), [len(groups), stride, bytearray()])
        a['bufferView'], a['byteOffset'] = g[0], len(g[2])
        g[2] += d.tobytes()
        while len(g[2]) % 4:
            g[2].append(0)
    views, blob = [], bytearray()
    for (k, _), (_, stride, data) in groups.items():
        nv = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': 34963 if k is None else 34962}
        if stride:
            nv['byteStride'] = stride
        blob += data
        views.append(nv)
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(blob)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    def tidy(o):     # shorter numbers, smaller file
        if isinstance(o, float):
            return int(o) if o == int(o) else round(o, 5)
        if isinstance(o, dict):
            return {k: tidy(v) for k, v in o.items()}
        return [tidy(v) for v in o] if isinstance(o, list) else o
    for me in j['meshes']:
        me.pop('extras', None)
    j = tidy(j)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(file, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + blob)


def save_blend(name):
    bpy.ops.wm.save_as_mainfile(filepath=path('art/blend', name + '.blend'), compress=True)
    for extra in (path('art/blend', name + '.blend1'),):
        if os.path.exists(extra):
            os.remove(extra)


# --------------------------------------------------------------------- render
SUN_DIR = Vector((0.66, 0.30, -0.69)).normalized()  # the way the light travels


def film(sun=4.2, fill=0.35, sky=(0.0012, 0.0015, 0.002), sun_dir=None, angle=0.6, exposure=0.0):
    """One hard white sun, a dim cool fill from the other side."""
    sc = bpy.context.scene
    d = sun_dir or SUN_DIR
    for name, energy, colour, direction, soft in (
            ('key', sun, (1, 0.965, 0.91), d, angle), ('fill', fill, (0.62, 0.78, 1), Vector((-d.x, -d.y * 0.4, d.z * 0.35)), 40)):
        l = bpy.data.lights.new(name, 'SUN')
        l.energy, l.color, l.angle = energy, colour, math.radians(soft)
        l.use_shadow = True
        o = bpy.data.objects.new(name, l)
        o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    if not sc.world:
        sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*sky, 1)
    bg.inputs[1].default_value = 1
    sc.view_settings.view_transform = 'AgX'
    for look in ('AgX - Medium High Contrast', 'Medium High Contrast'):
        try:
            sc.view_settings.look = look
            break
        except TypeError:
            pass
    sc.view_settings.exposure = exposure


LENS_FOCUS = 0


def shoot(png, size, cam, look=None, vfov=None, ortho=None, samples=128, transparent=False, up='Y'):
    sc = bpy.context.scene
    c = bpy.data.cameras.new('cam')
    c.clip_start, c.clip_end = 0.02, 4000
    o = bpy.data.objects.new('cam', c)
    sc.collection.objects.link(o)
    o.location = cam
    if ortho:
        c.type, c.ortho_scale = 'ORTHO', ortho
        o.rotation_euler = (0, 0, 0)  # straight down, +Y up the picture
    else:
        c.sensor_fit = 'VERTICAL'
        c.angle = math.radians(vfov)
        o.rotation_euler = (Vector(look) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = o
    if LENS_FOCUS:      # a slight softness away from the subject
        c.dof.use_dof, c.dof.focus_distance, c.dof.aperture_fstop = True, LENS_FOCUS, 7.0
    sc.render.engine = 'CYCLES'
    gpu()
    sc.cycles.samples = 24 if DRAFT else samples
    sc.cycles.use_denoising = True
    sc.cycles.seed = 7
    sc.cycles.max_bounces = 6
    k = 0.5 if DRAFT else 1
    sc.render.resolution_x, sc.render.resolution_y = (int(s * k) for s in size)
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.filepath = path('art/renders', png + '.png')
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(o)
    print('render', png)


def webp(png, name=None, q=82, width=None):
    out = path('public/art', (name or png) + '.webp')
    cmd = ['cwebp', '-quiet', '-q', str(q), '-m', '6', '-alpha_q', '95']
    if width:
        cmd += ['-resize', str(width), '0']
    exe = next((p for p in ('/opt/homebrew/bin/cwebp', '/usr/local/bin/cwebp') if os.path.exists(p)), 'cwebp')
    subprocess.run([exe, *cmd[1:], path('art/renders', png + '.png'), '-o', out], check=True)
    print('webp', os.path.basename(out), os.path.getsize(out) // 1024, 'KB')


def floor_plane(size=6, material='shadow', z=0):
    p = Part('floor')
    s = size / 2
    p.quad([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], material)
    return p.finish()
