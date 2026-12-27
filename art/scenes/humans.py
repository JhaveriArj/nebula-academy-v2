"""People for the gym, made from nothing: bodies, heads and hands are sculpted as smooth solid shapes, the clothes
are sheets of cloth that Blender drops onto them so they fold by themselves, and the hair is laid in locks.
Nobody in particular. Used by gym.py and crew.py. Metres. Everybody faces -Y with their feet or seat at the origin."""
import math
import random

import bpy
import numpy as np
import openvdb
from mathutils import Matrix, Vector

SKIN = ((0.50, 0.31, 0.215), (0.56, 0.37, 0.27), (0.38, 0.22, 0.14), (0.16, 0.082, 0.050), (0.60, 0.41, 0.31), (0.43, 0.26, 0.17), (0.27, 0.145, 0.088))
HAIR = ((0.010, 0.008, 0.007), (0.016, 0.011, 0.008), (0.045, 0.024, 0.012), (0.10, 0.055, 0.026), (0.21, 0.13, 0.062), (0.012, 0.010, 0.010))
# What people wear to a match: mostly dark, with a team colour here and there.
TOPS = ((0.034, 0.036, 0.042), (0.037, 0.046, 0.084), (0.049, 0.051, 0.055), (0.037, 0.046, 0.084), (0.099, 0.103, 0.112), (0.031, 0.031, 0.034), (0.256, 0.264, 0.271), (0.046, 0.084, 0.196), (0.144, 0.034, 0.04), (0.04, 0.088, 0.061), (0.33, 0.33, 0.32), (0.091, 0.069, 0.058), (0.058, 0.061, 0.07))
LEGS = ((0.038, 0.046, 0.071), (0.057, 0.079, 0.129), (0.03, 0.03, 0.033), (0.095, 0.129, 0.19), (0.033, 0.033, 0.036), (0.149, 0.125, 0.092), (0.052, 0.054, 0.06))
V = Vector
_mats = {}


# ---------------------------------------------------------------- solid shapes as distances
class Solid:
    """Smooth solid shapes added together in a box of points. Keep the box small."""
    def __init__(self, lo, hi, step):
        self.lo, self.step = np.array(lo, np.float32), step
        n = [int(math.ceil((h - l) / step)) + 1 for l, h in zip(lo, hi)]
        g = np.meshgrid(*[np.arange(k, dtype=np.float32) * step + l for k, l in zip(n, lo)], indexing='ij')
        self.p = np.stack(g, -1)
        self.d = np.full(n, 0.2, np.float32)

    def cone(self, a, b, ra, rb, flat=None):
        """Round cone from a to b. `flat`: (direction, how much thinner that way)."""
        a, b = np.array(a, np.float32), np.array(b, np.float32)
        p = self.p
        if flat:
            n = np.array(flat[0], np.float32); n /= np.linalg.norm(n)
            off = ((p - a) @ n)[..., None] * n * (1 / flat[1] - 1)
            p = p + off
            b = b + ((b - a) @ n) * n * (1 / flat[1] - 1)
        ab = b - a
        t = np.clip(((p - a) @ ab) / max(1e-9, float(ab @ ab)), 0, 1)
        q = p - a
        q -= t[..., None] * ab
        return np.sqrt((q * q).sum(-1)) - (ra + (rb - ra) * t)

    def egg(self, c, r, turn=None):
        q = self.p - np.array(c, np.float32)
        if turn is not None:
            q = q @ np.array(turn, np.float32)
        r = np.array(r, np.float32)
        k0 = np.sqrt(((q / r) ** 2).sum(-1))
        k1 = np.sqrt(((q / (r * r)) ** 2).sum(-1))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)

    def stack(self, rings, side):
        """A trunk: ovals (centre, half width, half depth) one above the other."""
        out = np.full(self.d.shape, 9, np.float32)
        side = np.array(side, np.float32)
        for (a, wa, da), (b, wb, db) in zip(rings, rings[1:]):
            a, b = np.array(a, np.float32), np.array(b, np.float32)
            ab = b - a; L = float(np.linalg.norm(ab)); up = ab / L
            deep = np.cross(up, side); deep /= np.linalg.norm(deep)
            q = self.p - a
            h = q @ up; t = np.clip(h / L, 0, 1)
            w, dd = wa + (wb - wa) * t, da + (db - da) * t
            x, y = q @ side, q @ deep
            k = np.sqrt((x / w) ** 2 + (y / dd) ** 2)
            r = (k - 1) * np.minimum(w, dd) * 1.1
            over = np.maximum(np.maximum(-h, h - L), 0)
            out = np.minimum(out, np.where(over > 0, np.sqrt(np.maximum(r, 0) ** 2 + over ** 2), r))
        return out

    def add(self, d, k=0.01):
        h = np.maximum(k - np.abs(self.d - d), 0) / k
        self.d = np.minimum(self.d, d) - h * h * k * 0.25
        return self

    def cut(self, d, k=0.006):
        h = np.maximum(k - np.abs(-self.d - d), 0) / k
        self.d = -(np.minimum(-self.d, d) - h * h * k * 0.25)
        return self

    def mesh(self):
        g = openvdb.FloatGrid(1.0)
        pad = np.pad(self.d, 1, constant_values=0.2) / self.step
        g.copyFromArray(np.clip(pad, -4, 4).astype(np.float32))
        v, q = g.convertToQuads(0.0)
        return (np.asarray(v) - 1) * self.step + self.lo, np.asarray(q)[:, ::-1]


def solid_object(v, q, name='part'):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], q.tolist())
    me.update()
    # Outward, whichever way the squares came.
    n = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', n)
    c = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('center', c)
    a = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get('area', a)
    if ((n.reshape(-1, 3) * (c.reshape(-1, 3) - v.mean(0))).sum(1) * a).sum() < 0:
        me.flip_normals()
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def paint(o, rgb):
    a = o.data.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([np.clip(rgb, 0, 1), np.ones((len(rgb), 1), np.float32)], 1).astype(np.float32).ravel())


# ---------------------------------------------------------------- materials
def _new(key):
    m = bpy.data.materials.new(key[0])
    m.use_nodes = True
    nt = m.node_tree
    _mats[key] = m
    return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')


def _node(nt, kind, inputs=None, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    for k, v in (inputs or {}).items():
        if isinstance(v, bpy.types.NodeSocket):
            nt.links.new(v, n.inputs[k])
        else:
            n.inputs[k].default_value = v
    return n


def skin(kind='skin'):
    key = (kind,)
    if key in _mats:
        return _mats[key]
    m, nt, b = _new(key)
    t = _node(nt, 'ShaderNodeVertexColor', layer_name='tint')
    co = _node(nt, 'ShaderNodeTexCoord').outputs['Object']
    spots = _node(nt, 'ShaderNodeTexNoise', {'Vector': co, 'Scale': 70.0, 'Detail': 5.0})
    mix = _node(nt, 'ShaderNodeMixRGB', {0: 0.16, 1: t.outputs[0], 2: spots.outputs[1]}, blend_type='OVERLAY')
    nt.links.new(mix.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.46
    b.inputs['Subsurface Weight'].default_value = 0.10
    b.inputs['Subsurface Radius'].default_value = (0.010, 0.0035, 0.002)
    b.inputs['Subsurface Scale'].default_value = 1
    pores = _node(nt, 'ShaderNodeTexNoise', {'Vector': co, 'Scale': 420.0, 'Detail': 2.0})
    nt.links.new(_node(nt, 'ShaderNodeBump', {'Height': pores.outputs[0], 'Strength': 0.12, 'Distance': 0.001}).outputs[0], b.inputs['Normal'])
    return m


def fabric(color, kind='knit'):
    """kind: knit (shirts and hoodies), denim, stripe (a referee), smooth (nylon)."""
    key = ('cloth', tuple(round(c, 4) for c in color), kind)
    if key in _mats:
        return _mats[key]
    m, nt, b = _new(key)
    co = _node(nt, 'ShaderNodeTexCoord').outputs['Object']
    worn = _node(nt, 'ShaderNodeTexNoise', {'Vector': co, 'Scale': 7.0, 'Detail': 6.0, 'Roughness': 0.65})
    ramp = _node(nt, 'ShaderNodeValToRGB', {0: worn.outputs[0]})
    lo, hi = (0.62, 1.55) if kind == 'denim' else (0.80, 1.20)
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.72
    ramp.color_ramp.elements[0].color = (*[c * lo for c in color], 1)
    ramp.color_ramp.elements[1].color = (*[min(1, c * hi) for c in color], 1)
    out = ramp.outputs[0]
    if kind == 'stripe':
        u = _node(nt, 'ShaderNodeVertexColor', layer_name='tint')
        part = _node(nt, 'ShaderNodeSeparateColor', {0: u.outputs[0]}).outputs[0]
        fr = _node(nt, 'ShaderNodeMath', {0: part}, operation='FRACT').outputs[0]
        on = _node(nt, 'ShaderNodeMath', {0: fr, 1: 0.5}, operation='GREATER_THAN').outputs[0]
        out = _node(nt, 'ShaderNodeMixRGB', {0: on, 1: (0.010, 0.010, 0.012, 1), 2: (0.62, 0.62, 0.60, 1)}).outputs[0]
    if kind == 'knit':          # Somebody copied into a team wears the team's shirt: the object's own colour, when its alpha is 0.
        who = _node(nt, 'ShaderNodeObjectInfo')
        shade = _node(nt, 'ShaderNodeMath', {0: worn.outputs[0], 1: 0.55}, operation='ADD').outputs[0]
        team = _node(nt, 'ShaderNodeVectorMath', {0: who.outputs['Color'], 1: shade}, operation='MULTIPLY').outputs[0]
        out = _node(nt, 'ShaderNodeMixRGB', {0: who.outputs['Alpha'], 1: team, 2: out}).outputs[0]
    nt.links.new(out, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.45 if kind == 'smooth' else 0.88
    b.inputs['Sheen Weight'].default_value = 0.0 if kind == 'smooth' else 0.35
    b.inputs['Sheen Roughness'].default_value = 0.4
    b.inputs['Sheen Tint'].default_value = (*[min(1, 0.25 + c * 2) for c in color], 1)
    weave = _node(nt, 'ShaderNodeTexNoise', {'Vector': co, 'Scale': 650.0, 'Detail': 1.0})
    soft = _node(nt, 'ShaderNodeTexNoise', {'Vector': co, 'Scale': 38.0, 'Detail': 4.0, 'Distortion': 0.8})
    one = _node(nt, 'ShaderNodeBump', {'Height': soft.outputs[0], 'Strength': 0.22, 'Distance': 0.006})
    nt.links.new(_node(nt, 'ShaderNodeBump', {'Height': weave.outputs[0], 'Strength': 0.25, 'Distance': 0.0008, 'Normal': one.outputs[0]}).outputs[0], b.inputs['Normal'])
    return m


def hard(name, color, rough=0.4, metal=0.0, clear=False):
    key = (name, tuple(color), rough)
    if key in _mats:
        return _mats[key]
    m, nt, b = _new(key)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if clear:
        b.inputs['Alpha'].default_value = 0.13
        b.inputs['Coat Weight'].default_value = 1
    return m


def hair_look(color):
    key = ('hair', tuple(color))
    if key in _mats:
        return _mats[key]
    m, nt, b = _new(key)
    t = _node(nt, 'ShaderNodeVertexColor', layer_name='tint')
    nt.links.new(t.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.42
    b.inputs['Specular IOR Level'].default_value = 0.35
    b.inputs['Anisotropic'].default_value = 0.6
    return m


# ---------------------------------------------------------------- the head, 23 cm tall
def head(R, tone, hair_color, step=0.0024):
    """Around the origin, which is between the ears, looking along -Y. Returns the objects."""
    j = lambda a, b: R.uniform(a, b)
    long, wide, jaw, nose = j(0.96, 1.05), j(0.95, 1.05), j(0.86, 1.14), j(0.85, 1.2)
    s = Solid((-0.105, -0.135, -0.215), (0.105, 0.125, 0.135), step)
    s.add(s.egg((0, 0.018, 0.036), (0.0735 * wide, 0.094, 0.087)), 0.01)
    s.add(s.egg((0, -0.026, -0.024 * long), (0.0600 * wide, 0.064, 0.080 * long)), 0.045)
    for x in (-1, 1):
        s.add(s.cone((x * 0.050 * jaw, 0.004, -0.052 * long), (x * 0.017, -0.066, -0.098 * long), 0.0145, 0.0135), 0.034)
        s.add(s.egg((x * 0.042, -0.056, -0.018), (0.023, 0.020, 0.018)), 0.030)
        s.add(s.cone((x * 0.050, -0.063, 0.024), (x * 0.012, -0.0845, 0.0215), 0.0075, 0.0085), 0.020)
    s.add(s.egg((0, -0.0735, -0.099 * long), (0.016, 0.014, 0.0135)), 0.022)
    for x in (-1, 1):
        s.cut(s.egg((x * 0.0315, -0.0955, 0.0025), (0.0185, 0.0165, 0.0105)), 0.016)
    # Mouth: a mound, two lips and the line between them.
    s.add(s.egg((0, -0.075, -0.058 * long), (0.026, 0.016, 0.020)), 0.022)
    mz = -0.0590 * long
    for x in (-1, 1):
        s.add(s.cone((x * 0.0245, -0.0775, mz + 0.0005), (x * 0.005, -0.0895, mz + 0.0040), 0.0020, 0.0036), 0.006)
        s.add(s.cone((x * 0.0220, -0.0785, mz - 0.002), (0, -0.0885, mz - 0.0062), 0.0022, 0.0050), 0.006)
        s.cut(s.cone((x * 0.0270, -0.0795, mz + 0.0002), (0, -0.0965, mz - 0.0008), 0.0010, 0.0013), 0.003)
    # Nose.
    s.add(s.cone((0, -0.083, 0.018), (0, -0.1035 - 0.004 * nose, -0.0155), 0.0062, 0.0088 * nose), 0.014)
    for x in (-1, 1):
        s.add(s.egg((x * 0.0112 * nose, -0.0935, -0.0215), (0.0072, 0.0098, 0.0068)), 0.007)
        s.cut(s.egg((x * 0.0065, -0.0995, -0.0275), (0.0034, 0.0055, 0.0034)), 0.003)
        # Lids: a shell over the eye with a slit in it.
        c = (x * 0.0315, -0.0705, 0.0025)
        lid = s.egg(c, (0.0150, 0.0142, 0.0138))
        s.add(lid, 0.006)
        s.cut(np.maximum(s.egg((x * 0.0318, -0.0865, 0.0012), (0.0126, 0.0100, 0.0032)), -9), 0.0022)
        # Ears.
        t = Matrix.Rotation(x * 0.35, 3, 'Z') @ Matrix.Rotation(-0.2, 3, 'X')
        s.add(s.egg((x * 0.0775 * wide, 0.014, -0.002), (0.0070, 0.0175, 0.0300), t), 0.007)
        s.cut(s.egg((x * 0.0850 * wide, 0.012, 0.002), (0.0058, 0.0095, 0.0180), t), 0.005)
    # Neck.
    s.add(s.cone((0, 0.018, -0.050), (0, 0.040, -0.24), 0.053, 0.060), 0.030)
    s.add(s.egg((0, -0.018, -0.137), (0.011, 0.012, 0.013)), 0.024)
    v, q = s.mesh()
    o = solid_object(v, q, 'head')
    p = v.astype(np.float32)
    rgb = np.tile(np.array(tone, np.float32), (len(p), 1))
    near = lambda c, r: np.exp(-(((p - np.array(c, np.float32)) / np.array(r, np.float32)) ** 2).sum(1))[:, None]
    dark = 1 - min(1, sum(tone))
    for x in (-1, 1):
        rgb += near((x * 0.043, -0.07, -0.025), (0.022, 0.03, 0.018)) * np.array((0.035, -0.012, -0.010)) * (1 - dark)
        rgb *= 1 - near((x * 0.0315, -0.083, -0.007), (0.017, 0.02, 0.007)) * 0.18
        rgb += near((x * 0.080, 0.014, 0), (0.014, 0.03, 0.035)) * np.array((0.06, -0.02, -0.015)) * (1 - dark)
        # The eyebrow.
        for k in range(9):
            f = k / 8
            at = (x * (0.0125 + 0.036 * f), -0.0905 + 0.021 * f * f, 0.0215 + 0.0075 * math.sin(f * 2.4) - 0.002 * f)
            rgb = rgb * (1 - near(at, (0.0042, 0.014, 0.0030)) * 0.55) + np.array(hair_color, np.float32) * near(at, (0.0042, 0.014, 0.0030)) * 0.5
    lips = near((0, -0.088, mz - 0.001), (0.0200, 0.014, 0.0064))
    rgb = rgb * (1 - lips * 0.75) + np.array((tone[0] * 0.80, tone[1] * 0.52, tone[2] * 0.52)) * lips * 0.75
    line = near((0, -0.09, mz - 0.0005), (0.022, 0.02, 0.0014))
    rgb *= 1 - line * 0.55
    rgb += near((0, -0.108, -0.018), (0.010, 0.012, 0.010)) * np.array((0.05, -0.01, -0.01)) * (1 - dark)
    if R.random() < 0.3:      # a shadow of a beard
        b = near((0, -0.06, -0.085), (0.050, 0.06, 0.034)) * (1 - lips)
        rgb = rgb * (1 - 0.38 * b) + np.array(hair_color) * 0.2 * b
    paint(o, rgb)
    o.data.materials.append(skin())
    out = [o]
    iris = R.choice(((0.035, 0.018, 0.008), (0.05, 0.028, 0.012), (0.07, 0.09, 0.10), (0.03, 0.016, 0.008)))
    white = hard('eye', (0.34, 0.315, 0.29), 0.14)
    for x in (-1, 1):
        for r, y, m in ((0.0122, 0, white), (0.0058, -0.0080, hard('iris', iris, 0.1)), (0.0027, -0.0118, hard('pupil', (0.002, 0.002, 0.002), 0.1))):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r, location=(x * 0.0315, -0.0712 + y, 0.0015))
            e = bpy.context.object
            if y:
                e.scale = (1, 0.8 if r > 0.004 else 0.55, 1)
            bpy.ops.object.shade_smooth()
            e.data.materials.append(m)
            out.append(e)
    return out, wide


def locks(R, color, style, wide, under=9.0):
    """Hair as many thin locks lying on the skull, combed away from the crown."""
    import mathutils
    rng = np.random.default_rng(R.randrange(1 << 30))
    centre, size = V((0, 0.018, 0.036)), V((0.0735 * wide, 0.094, 0.087))
    crown = V((0.012 * R.choice((-1, 1)), 0.055, 0.115))
    verts, faces, tint = [], [], []
    count = {'short': 1500, 'crop': 1500, 'curly': 1700, 'long': 1300, 'tail': 1200, 'bun': 1200}[style]
    n = 0
    part = R.choice((-0.35, 0.35, 0.0))
    while n < count:
        a, z = rng.uniform(0, math.tau), rng.uniform(-0.55, 1)
        r = math.sqrt(max(0, 1 - z * z))
        d = V((r * math.cos(a), r * math.sin(a), z))
        # The hairline: high on the forehead, round the ears, low at the back.
        front = -d.y
        low = 0.60 if front > 0.45 else -0.02 + max(0, front) * 1.35 if front > -0.1 else -0.5 + max(0, front + 0.5) * 1.1
        if d.z < low + rng.uniform(-0.05, 0.05):
            continue
        n += 1
        if d.z > under or (under < 9 and d.y < -0.3):
            continue
        root = centre + V((d.x * size.x, d.y * size.y, d.z * size.z)) * 0.985
        nor = V((d.x / size.x, d.y / size.y, d.z / size.z)).normalized()
        flow = root - crown
        if style in ('tail', 'bun'):
            flow = V((0, 0.115, 0.055)) - root
        elif front > 0.35:
            flow = V((part * 0.8 + d.x * 0.7 + 0.0001, -0.75, -0.15)) if style != 'crop' else V((d.x, -1, 0.2))
        flow = (flow - nor * flow.dot(nor)).normalized()
        flow = (flow + V(rng.normal(0, 0.22, 3))).normalized()
        L = {'short': rng.uniform(0.030, 0.052), 'crop': rng.uniform(0.012, 0.024), 'curly': rng.uniform(0.024, 0.040), 'long': rng.uniform(0.17, 0.30), 'tail': min(0.13, (V((0, 0.115, 0.055)) - root).length), 'bun': min(0.13, (V((0, 0.115, 0.055)) - root).length)}[style]
        if style == 'long' and front > 0.5:
            L *= 0.6
        lift = {'short': 0.011, 'crop': 0.006, 'curly': 0.010, 'long': 0.009, 'tail': 0.004, 'bun': 0.004}[style] * rng.uniform(0.5, 1.25)
        steps = 6 if style in ('long', 'curly') else 4
        w = rng.uniform(0.0022, 0.0042) * (1.35 if style == 'long' else 1)
        p, way, pts = root.copy(), flow.copy(), []
        curl = rng.uniform(0, math.tau)
        for i in range(steps + 1):
            t = i / steps
            q = p - centre
            e = math.sqrt((q.x / size.x) ** 2 + (q.y / size.y) ** 2 + (q.z / size.z) ** 2)
            out = V((q.x / size.x ** 2, q.y / size.y ** 2, q.z / size.z ** 2)).normalized()
            want = 1.0 + (lift * math.sin(min(1, t * 1.6) * math.pi * 0.55) + 0.003) / 0.085
            pos = p + out * ((want - e) * 0.085 if e < want else 0)
            if style == 'curly':
                side = out.cross(way)
                pos = pos + (side * math.cos(curl + t * 9) + out * (1 + math.sin(curl + t * 9))) * 0.0050 * min(1, t * 3)
            pts.append((pos, out, way.copy()))
            p = pos if style != 'curly' else p
            if style == 'long':
                way = (way * (1 - 0.35) + V((q.x * 0.6, 0.12, -1)) * (0.12 + 0.55 * t)).normalized()
            else:
                way = (way - out * way.dot(out) * 0.9 + V((0, 0, -0.08))).normalized()
            p = p + way * L / steps
        shade = rng.uniform(0.55, 1.5)
        k0 = len(verts)
        for i, (pos, out, way2) in enumerate(pts):
            t = i / steps
            ww = w * (1 - 0.8 * t ** 2.2)
            side = way2.cross(out).normalized()
            for x, y in ((-1, 0), (0, 0.55), (1, 0)):
                verts.append(pos + side * x * ww + out * y * ww)
                tint.append([c * shade * (0.55 + 0.6 * t) for c in color])
        for i in range(steps):
            for x in range(2):
                a = k0 + i * 3 + x
                faces.append((a, a + 1, a + 4, a + 3))
    o = solid_object(np.array([tuple(v) for v in verts], np.float32), np.array(faces), 'locks')
    paint(o, np.array(tint, np.float32))
    o.data.materials.append(hair_look(color))
    # The skull under it is hair coloured, so no skin shows between the locks.
    s = Solid((-0.1, -0.11, -0.06), (0.1, 0.14, 0.15), 0.004)
    s.add(s.egg(tuple(centre), tuple(size * 1.022)), 0.004)
    y, z = s.p[..., 1], s.p[..., 2]
    s.d = np.maximum(s.d, -(z - np.where(y < -0.030, 0.086, np.where(y < 0.030, 0.034 + (0.030 - y) * 0.75, -0.012))) * 0.7)
    if style == 'bun':
        s.add(s.egg((0, 0.120, 0.075), (0.032, 0.026, 0.032)), 0.01)
    v, q = s.mesh()
    c = solid_object(v, q, 'scalp')
    paint(c, np.tile(np.array(color, np.float32) * 0.7, (len(v), 1)))
    c.data.materials.append(hair_look(color))
    out = [o, c]
    if style == 'tail':
        t = Solid((-0.05, 0.08, -0.22), (0.05, 0.20, 0.10), 0.004)
        t.add(t.cone((0, 0.112, 0.060), (0, 0.150, 0.02), 0.014, 0.022), 0.02)
        t.add(t.cone((0, 0.150, 0.02), (0, 0.128, -0.17), 0.022, 0.007), 0.03)
        t.d += np.sin(t.p[..., 0] * 900) * 0.0012
        v, q = t.mesh()
        k = solid_object(v, q, 'tail')
        paint(k, np.array(color, np.float32) * rng.uniform(0.6, 1.4, (len(v), 1)))
        k.data.materials.append(hair_look(color))
        out.append(k)
    return out


def hat(R, color, wide):
    s = Solid((-0.11, -0.20, -0.02), (0.11, 0.13, 0.16), 0.003)
    s.add(s.egg((0, 0.018, 0.040), (0.081 * wide, 0.101, 0.099)), 0.002)
    s.cut(s.egg((0, 0.018, 0.038), (0.0775 * wide, 0.0975, 0.095)), 0.002)
    s.d = np.maximum(s.d, -(s.p[..., 2] - (0.036 + s.p[..., 1] * -0.10)))
    bill = np.maximum(np.abs(s.p[..., 2] - (0.046 - (s.p[..., 1] + 0.085) * -0.30 - (s.p[..., 0] / 0.08) ** 2 * 0.022)) - 0.0022,
                      np.sqrt((s.p[..., 0] / 1.0) ** 2 + ((s.p[..., 1] + 0.085) / 1.15) ** 2) - 0.073)
    bill = np.maximum(bill, s.p[..., 1] + 0.055)
    s.add(bill, 0.004)
    v, q = s.mesh()
    o = solid_object(v, q, 'hat')
    o.data.materials.append(fabric(color, 'denim'))
    return [o]


def glasses(clear=True):
    """Safety glasses, which everybody near a real field has to wear."""
    s = Solid((-0.085, -0.115, -0.025), (0.085, 0.02, 0.035), 0.0016)
    out = []
    for x in (-1, 1):
        s.add(s.cone((x * 0.066, -0.076, 0.013), (x * 0.079, 0.010, 0.012), 0.0022, 0.0022), 0.003)
        s.add(s.cone((x * 0.066, -0.076, 0.013), (x * 0.010, -0.1035, 0.018), 0.0022, 0.0022), 0.003)
    v, q = s.mesh()
    f = solid_object(v, q, 'rims')
    f.data.materials.append(hard('rims', (0.012, 0.012, 0.014), 0.3))
    out.append(f)
    vs, fs = [], []
    for x in (-1, 1):
        k = len(vs)
        for i in range(7):
            for z in (0.017, -0.004, -0.021):
                a = i / 6
                vs.append((x * (0.008 + 0.058 * a), -0.1045 + 0.028 * a ** 1.7 + (0.017 - z) * 0.10, z + 0.001))
        fs += [(k + i * 3 + r, k + i * 3 + 3 + r, k + i * 3 + 4 + r, k + i * 3 + 1 + r) for i in range(6) for r in range(2)]
    g = solid_object(np.array(vs, np.float32), np.array(fs), 'lens')
    g.data.materials.append(hard('lens', (0.75, 0.80, 0.82), 0.04, clear=True))
    return out + [g]


# ---------------------------------------------------------------- hands
def hand(wrist, way, palm, s, curl, tone, spread=0.10, step=0.0026):
    """`way` points to the fingers, `palm` out of the palm. `s` is -1 or 1. `curl` is 0 (flat) to 1 (a fist)."""
    way, palm = V(way).normalized(), V(palm)
    palm = (palm - way * palm.dot(way)).normalized()
    side = way.cross(palm) * -s       # towards the thumb
    at = lambda f, t, n: V(wrist) + way * f + side * t + palm * n
    pts = [at(-0.02, 0.05, 0.05), at(0.20, 0.09, 0.10), at(0.20, -0.06, -0.03), at(-0.06, -0.06, -0.04), at(0.1, 0.10, -0.03), at(0.1, -0.06, 0.12), at(0.02, 0.09, 0.12)]
    lo, hi = [min(p[i] for p in pts) - 0.012 for i in range(3)], [max(p[i] for p in pts) + 0.012 for i in range(3)]
    q = Solid(lo, hi, step)
    q.add(q.cone(at(-0.06, 0, 0), at(0.01, 0, 0), 0.0265, 0.0235, (palm, 0.80)), 0.01)
    for t, f in ((0.027, 0.088), (0.009, 0.093), (-0.010, 0.089), (-0.028, 0.080)):
        q.add(q.cone(at(0.012, t * 0.55, 0), at(f, t, 0), 0.0165, 0.0108), 0.014)
    q.add(q.cone(at(0.022, 0.020, 0.008), at(0.058, 0.034, 0.012), 0.0165, 0.0130), 0.016)
    nails = []
    for k, (t, f, L) in enumerate(((0.027, 0.088, 0.076), (0.009, 0.093, 0.084), (-0.010, 0.089, 0.078), (-0.028, 0.080, 0.062))):
        p, a, d = at(f, t, 0), 0.0, way + side * spread * (1.5 - k)
        for part, r, bend in ((0.47, 0.0092, 0.95), (0.30, 0.0082, 1.35), (0.23, 0.0072, 0.9)):
            a += curl * bend * (0.9 + 0.12 * k)
            e = p + (d.normalized() * math.cos(a) + palm * math.sin(a)) * L * part
            q.add(q.cone(p, e, r, r * 0.93), 0.004)
            p = e
        nails.append(p)
    p, a = at(0.058, 0.034, 0.012), 0.5
    for L, r in ((0.034, 0.0112), (0.028, 0.0095)):
        e = p + (way * math.cos(a * 0.8) * 0.8 + side * (0.62 - curl * 0.65) + palm * (0.25 + curl * 0.75)).normalized() * L
        q.add(q.cone(p, e, r, r * 0.9), 0.005)
        p = e
    v, f = q.mesh()
    o = solid_object(v, f, 'hand')
    rgb = np.tile(np.array(tone, np.float32), (len(v), 1))
    for n in nails:
        rgb += np.exp(-((v - np.array(n)) ** 2).sum(1) / 0.0002)[:, None] * np.array((0.05, 0, 0)) * min(1, sum(tone))
    paint(o, rgb)
    o.data.materials.append(skin())
    return o


def joint(a, b, la, lb, bend):
    a, b, bend = V(a), V(b), V(bend)
    d = b - a
    L = min(d.length, (la + lb) * 0.998)
    x = (la * la - lb * lb + L * L) / (2 * L)
    h = math.sqrt(max(0, la * la - x * x))
    t = d.normalized()
    return a + t * x + (bend - t * bend.dot(t)).normalized() * h


# ---------------------------------------------------------------- cloth
def drape(o, body, pin, frames=34, grow=0.05, stiff=0.6, quick=False):
    """Lets the sheet fall onto the body. `grow` is how much bigger than the body it was cut, which makes the folds."""
    g = o.vertex_groups.new(name='pin')
    for i, w in enumerate(pin):
        if w > 0:
            g.add([i], float(w), 'REPLACE')
    if not any(m.type == 'COLLISION' for m in body.modifiers):
        body.modifiers.new('c', 'COLLISION')
        body.collision.thickness_outer = 0.003
        body.collision.cloth_friction = 12
    c = o.modifiers.new('cloth', 'CLOTH')
    st = c.settings
    st.quality = 5 if quick else 7
    st.mass = 0.18
    st.tension_stiffness = st.compression_stiffness = 14
    st.shear_stiffness = 6
    st.bending_stiffness = stiff
    st.tension_damping = st.compression_damping = 12
    st.air_damping = 2.5
    st.shrink_min = st.shrink_max = -grow
    st.vertex_group_mass = 'pin'
    c.collision_settings.distance_min = 0.003
    c.collision_settings.collision_quality = 2
    c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
    sc = bpy.context.scene
    for f in range(1, frames + 1):
        sc.frame_set(f)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    o.data = me
    sc.frame_set(1)
    # Two sides and an edge, then smoothed.
    m = o.modifiers.new('thick', 'SOLIDIFY'); m.thickness, m.offset = 0.004, 1
    if not quick:
        m = o.modifiers.new('sub', 'SUBSURF'); m.levels = m.render_levels = 1
    else:
        m = o.modifiers.new('sm', 'SMOOTH'); m.factor, m.iterations = 0.4, 1
    return o


def snip(v, q, keep):
    """Cuts the openings in a garment: keeps squares whose middle passes `keep`."""
    c = v[q].mean(1)
    q = q[keep(c)]
    for _ in range(6):         # thin threads left by the cut
        e = np.sort(np.stack([q[:, [i, (i + 1) % 4]] for i in range(4)], 1), axis=2)
        k = e[..., 0].astype(np.int64) * len(v) + e[..., 1]
        u, inv, n = np.unique(k, return_inverse=True, return_counts=True)
        thin = (n[inv.reshape(k.shape)] == 1).sum(1) >= 2
        if not thin.any():
            break
        q = q[~thin]
    used = np.unique(q)
    back = np.full(len(v), -1); back[used] = np.arange(len(used))
    v, q = v[used].copy(), back[q]
    # A clean edge: the points along each cut are smoothed as a loop.
    e = np.sort(np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]), axis=1)
    u, n = np.unique(e, axis=0, return_counts=True)
    rim = u[n == 1]
    for _ in range(30):
        tot, cnt = np.zeros_like(v), np.zeros(len(v))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(tot, rim[:, a], v[rim[:, b]]); np.add.at(cnt, rim[:, a], 1)
        on = cnt == 2
        v[on] = v[on] * 0.5 + tot[on] / 2 * 0.5
    return v, q


def points(o):
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('co', v)
    return v.reshape(-1, 3)


def biggest(o):
    """Loose bits left by the cuts go."""
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.mesh.separate(type='LOOSE')
    bits = sorted(bpy.context.selected_objects, key=lambda x: -len(x.data.vertices))
    for x in bits[1:]:
        bpy.data.objects.remove(x)
    return bits[0]


# ---------------------------------------------------------------- a whole person
def person(seed, pose='sit', top=None, legs=None, wear=None, hands=None, name='person', fine=True, eyewear=None, turn=None, nod=None):
    """pose: sit or stand. hands: pad, tablet, hang, cross, pocket, rest, lean, clap, up. wear: tee, hoodie, stripe."""
    R = random.Random(seed)
    j = R.uniform
    tall, wide = j(0.92, 1.04), j(0.93, 1.13)
    tone, hair_color = R.choice(SKIN), R.choice(HAIR)
    if sum(tone) < 0.75:
        hair_color = HAIR[R.choice((0, 1, 5))]
    wear = wear or R.choice(('hoodie', 'hoodie', 'tee', 'tee', 'long'))
    hands = hands or R.choice(('rest', 'rest', 'lean', 'lean', 'lap', 'lap', 'phone') if pose == 'sit' else ('hang', 'pocket', 'pocket', 'phone'))
    sit = pose == 'sit'
    parts = []
    # Bones.
    lean = {'lean': j(0.34, 0.46), 'phone': j(0.12, 0.2)}.get(hands, j(0.02, 0.14)) if sit else j(0.01, 0.05) + (0.05 if hands in ('pad', 'tablet') else 0)
    hip = V((0, 0.05, 0.205)) if sit else V((j(-0.02, 0.02), 0.0, 0.925 * tall))
    sway = j(-0.02, 0.02)
    up = V((sway, -math.sin(lean), math.cos(lean)))
    T = 0.505 * tall                                      # hip to the base of the neck
    hunch = 0.028 if not sit else 0.045
    spine = lambda k: hip + up * (T * k) + V((0, hunch * math.sin(k * math.pi) - 0.012 * max(0, k - 0.8) * 5, 0))
    neck = spine(1.0)
    side = V((1, 0, 0))
    shw = 0.170 * wide
    shoulder = {s: spine(0.850) + V((s * shw, 0.006, j(-0.006, 0.006))) for s in (-1, 1)}
    legs_at = {}
    for s in (-1, 1):
        h = hip + V((s * 0.088, 0, -0.02))
        if sit:
            foot = V((s * j(0.09, 0.19), -0.46 + j(-0.10, 0.10), -0.36 + 0.075))
            knee = joint(h, foot, 0.43 * tall, 0.42 * tall, (s * j(0.05, 0.5), -0.6, 1))
        else:
            foot = V((s * j(0.10, 0.15), j(-0.05, 0.05), 0.078))
            knee = joint(h, foot, 0.425 * tall, 0.42 * tall, (s * 0.10, -1, 0))
        legs_at[s] = (h, knee, foot)
    arms_at = {}
    for s in (-1, 1):
        sh = shoulder[s]
        bend, curl, way, palm = V((s * 0.55, 0.6, -0.6)), 0.35, None, None
        if hands == 'pad':
            w = spine(0.40) + V((s * 0.082, -0.275, 0.01)); way, palm, curl = V((-s * 0.55, -0.75, 0.15)), V((-s * 0.9, 0.3, 0.2)), 0.75
        elif hands == 'tablet':
            w = spine(0.42) + V((s * 0.115, -0.24, 0.0)); way, palm, curl = V((-s * 0.25, -0.9, 0.2)), V((-s * 0.5, 0, 0.9)), 0.45
        elif hands == 'phone' and s > 0 or hands == 'phone' and sit:
            w = spine(0.45) + V((s * 0.05, -0.25, 0.02)); way, palm, curl = V((-s * 0.5, -0.6, 0.5)), V((-s * 0.4, 0.5, 0.7)), 0.7
        elif hands == 'cross':
            w = spine(0.56 + 0.05 * s) + V((-s * 0.115, -0.165 - 0.03 * (s > 0), 0)); way, palm, curl = V((-s, 0.1, 0.12)), V((0, 1, 0)), 0.45
            bend = V((s * 0.6, -0.3, -1))
        elif hands == 'lean':
            kn = legs_at[s][1]
            w = V((s * 0.035, kn.y - 0.16, kn.z + 0.06)); way, palm, curl = V((-s * 0.55, -0.75, -0.35)), V((-s, 0.4, 0)), 0.75
            bend = V((s, 0.2, -0.6))
        elif hands == 'rest':
            kn = legs_at[s][1]; h = legs_at[s][0]
            w = h.lerp(kn, 0.62) + V((s * 0.01, 0.0, 0.105)); way, palm, curl = (kn - h) + V((-s * 0.1, 0, -0.05)), V((0, 0.1, -1)), 0.22
        elif hands == 'lap':
            w = spine(0.06) + V((s * 0.085, -0.235, 0.06)); way, palm, curl = V((-s * 0.9, -0.35, -0.12)), V((0, 0.5, -1)) if s > 0 else V((0, 0.2, 1)), 0.4
        elif hands == 'clap':
            w = spine(0.72) + V((s * 0.06, -0.30, 0.03)); way, palm, curl = V((-s * 0.12, -0.6, 0.8)), V((-s, 0, 0)), 0.08
        elif hands == 'up':
            w = spine(1.35) + V((s * 0.30, -0.10, 0.10)); way, palm, curl = V((-s * 0.1, -0.1, 1)), V((0, -1, 0)), 0.9 if s > 0 else 0.3
            bend = V((s, 0.2, -0.3))
        elif hands == 'pocket':
            w = hip + V((s * 0.165 * wide, -0.075, -0.035)); way, palm, curl = V((-s * 0.25, -0.30, -0.9)), V((-s, 0.2, 0)), 0.3
            bend = V((s * 0.8, 0.9, 0))
        else:
            w = hip + V((s * (0.225 + 0.02 * wide), -0.02 + j(-0.05, 0.03), -0.045)); way, palm, curl = V((-s * 0.06, -0.16, -1)), V((-s, 0.15, 0)), 0.42
            bend = V((s * 0.45, 1, 0))
        el = joint(sh, w, 0.285 * tall, 0.262 * tall, bend)
        if (V(w) - el).length > 0.27 * tall:
            w = el + (V(w) - el).normalized() * 0.262 * tall
        arms_at[s] = (sh, el, V(w), way, palm, curl)
    # The body under the clothes. Cloth falls onto this one.
    rings = [(spine(-0.10), 0.168 * wide, 0.122 * wide), (spine(0.06), 0.166 * wide, 0.118 * wide), (spine(0.28), 0.146 * wide, 0.104 * wide), (spine(0.50), 0.152 * wide, 0.108 * wide),
             (spine(0.72), 0.166 * wide, 0.112 * wide), (spine(0.88), 0.135 * wide, 0.090 * wide), (spine(0.98), 0.070, 0.062)]
    allp = [*[p for p, _, _ in rings], *[p for s in (-1, 1) for p in (*legs_at[s], *arms_at[s][:3])]]
    lo = [min(p[i] for p in allp) - (0.26 if i == 1 else 0.17) for i in range(3)]
    hi = [max(p[i] for p in allp) + 0.17 for i in range(3)]
    cell = 0.012 if fine else 0.015

    def torso(sd, more, sleeves, trunk=True, hem=0.0):
        if trunk:
            sd.add(sd.stack([(p, w + more + (hem if i < 2 else hem * 0.45 if i == 2 else 0), d + more + (hem if i < 2 else hem * 0.45 if i == 2 else 0)) for i, (p, w, d) in enumerate([(spine(-0.24) if hem else rings[0][0], *rings[0][1:]), *rings[1:]] if hem else rings)], side), 0.02)
            for s in (-1, 1):
                sd.add(sd.cone(spine(0.965) + V((s * 0.03, 0.004, -0.004)), shoulder[s] + V((-s * 0.012, 0, 0.004)), 0.040 + more, 0.040 + more * 0.7), 0.025)
        if sleeves:
            for s in (-1, 1):
                sh, el, w = arms_at[s][:3]
                sd.add(sd.cone(sh + V((-s * 0.004, 0, -0.004)), sh.lerp(el, 0.5), 0.044 * wide + more * 0.7, 0.042 * wide + more), 0.022)
                if sleeves == 'short':
                    sd.add(sd.cone(sh.lerp(el, 0.45), sh.lerp(el, 0.80), 0.043 * wide + more, 0.044 * wide + more + 0.006), 0.02)
                    continue
                sd.add(sd.cone(sh.lerp(el, 0.5), el, 0.042 * wide + more, 0.037 + more), 0.02)
                sd.add(sd.cone(el, el.lerp(w, 0.35), 0.038 + more, 0.037 + more), 0.012)
                sd.add(sd.cone(el.lerp(w, 0.35), w, 0.037 + more, 0.025 + more), 0.012)

    def lower(sd, more, flare=0.0):
        sd.add(sd.stack([(spine(-0.10), 0.168 * wide + more, 0.120 * wide + more), (spine(0.12), 0.155 * wide + more, 0.110 * wide + more)], side), 0.03)
        for s in (-1, 1):
            h, k, f = legs_at[s]
            sd.add(sd.cone(h, h.lerp(k, 0.4), 0.090 * wide + more, 0.082 * wide + more), 0.05)
            sd.add(sd.cone(h.lerp(k, 0.4), k, 0.082 * wide + more, 0.054 + more), 0.02)
            sd.add(sd.cone(k, k.lerp(f, 0.35), 0.054 + more, 0.056 + more), 0.02)
            sd.add(sd.cone(k.lerp(f, 0.35), f, 0.056 + more, 0.037 + more + flare), 0.02)

    shoes = {}
    for s in (-1, 1):
        f = legs_at[s][2]
        sh = Solid((f.x - 0.075, f.y - 0.23, f.z - 0.09), (f.x + 0.075, f.y + 0.10, f.z + 0.05), 0.0035)
        out = V((s * 0.16, -1, 0)).normalized()
        a = lambda d, z: f + out * d + V((0, 0, z))
        sh.add(sh.cone(a(-0.035, -0.040), a(0.07, -0.043), 0.033, 0.040), 0.01)
        sh.add(sh.cone(a(0.07, -0.043), a(0.165, -0.050), 0.040, 0.031, (V((0, 0, 1)), 0.85)), 0.02)
        sh.add(sh.cone(a(0.0, 0.025), a(0.05, -0.030), 0.036, 0.038), 0.03)
        floor = f.z - 0.075
        # The sole: a flat slab a little wider than the shoe.
        flat = sh.cone(a(-0.035, -0.064), a(0.165, -0.064), 0.036, 0.036)
        upper = sh.d.copy()
        slab = np.maximum(np.maximum(flat, np.abs(sh.p[..., 2] - (floor + 0.013)) - 0.011), -1)
        sh.d = np.minimum(np.maximum(upper, floor + 0.022 - sh.p[..., 2]), slab)
        v, q = sh.mesh()
        o = solid_object(v, q, 'shoe')
        shoes[s] = o
        white = hard('sole', (0.42, 0.41, 0.39), 0.6)
        o.data.materials.append(fabric(R.choice(((0.015, 0.015, 0.017), (0.30, 0.30, 0.29), (0.05, 0.05, 0.055))) if s < 0 else shoes_color, 'denim')) if s > 0 else None
        if s < 0:
            shoes_color = R.choice(((0.015, 0.015, 0.017), (0.36, 0.36, 0.35), (0.05, 0.05, 0.055), (0.02, 0.03, 0.07)))
            o.data.materials.append(fabric(shoes_color, 'denim'))
        o.data.materials.append(white)
        for p in o.data.polygons:
            if p.center.z < floor + 0.0225:
                p.material_index = 1
        parts.append(o)

    under = Solid(lo, hi, 0.014)
    torso(under, 0, True); lower(under, 0)
    v, q = under.mesh()
    body = solid_object(v, q, 'body')
    # Trousers.
    color = legs or R.choice(LEGS)
    sd = Solid(lo, hi, cell)
    lower(sd, 0.011, 0.012)
    v, q = sd.mesh()
    waist, u = np.array(spine(0.13)), np.array(up)
    ankle = {s: legs_at[s] for s in (-1, 1)}
    def keep(c):
        ok = ((c - waist) @ u < 0) | (np.linalg.norm(c - waist, axis=1) > 0.25)
        for s in (-1, 1):
            k, f = np.array(ankle[s][1]), np.array(ankle[s][2])
            d = (f - k) / np.linalg.norm(f - k)
            ok &= ~((((c - f) @ d) > -0.012) & (np.linalg.norm(c - f, axis=1) < 0.13))
        return ok
    v, q = snip(v, q, keep)
    o = biggest(solid_object(v, q, 'trousers'))
    v = points(o)
    o.data.materials.append(fabric(color, 'denim'))
    pin = np.clip(1 + ((v - waist) @ u + 0.03) / 0.04, 0, 1)
    parts.append(drape(o, body, pin, 30, 0.075, 0.6, not fine))
    # Top. It falls over the trousers, so they count as body now.
    color = top or R.choice(TOPS)
    sleeve = {'tee': 0.62, 'stripe': 0.62}.get(wear, 2)
    sd = Solid(lo, hi, cell)
    more = {'hoodie': 0.022, 'long': 0.014}.get(wear, 0.014)
    torso(sd, more, 'short' if sleeve < 1 else 'long', hem=0.026)
    if wear == 'hoodie':       # the hood lies in a roll behind the neck
        b0 = spine(0.985)
        ring = [b0 + V((0.085 * math.cos(a), 0.012 + 0.080 * math.sin(a), 0.012 + 0.020 * math.sin(a) - 0.035 * max(0, -math.sin(a)))) for a in [math.pi * (-0.32 + 1.64 * i / 10) for i in range(11)]]
        for a, b in zip(ring, ring[1:]):
            sd.add(sd.cone(a, b, 0.027, 0.027), 0.012)
        sd.add(sd.cone(spine(0.96) + V((0, 0.115, 0)), spine(0.78) + V((0, 0.125, 0)), 0.045, 0.020), 0.03)
    v, q = sd.mesh()
    hem, top_at = np.array(spine(-0.07 if sit else -0.13)), np.array(neck)
    nk = np.array(V((0, 0.012, 0)) + neck)
    def keep(c):
        ok = (c - hem) @ u > 0
        r = c - nk
        h = r @ u
        across = np.linalg.norm(r - h[:, None] * u, axis=1)
        ok &= ~((h > (-0.012 if wear != 'hoodie' else -0.03)) & (across < (0.060 if wear != 'hoodie' else 0.056)))
        for s in (-1, 1):
            a, e, w = [np.array(p) for p in arms_at[s][:3]]
            if sleeve < 1:
                cut, d = a + (e - a) * sleeve, (e - a) / np.linalg.norm(e - a)
                far = ((c - cut) @ d > 0) & (np.linalg.norm(c - cut - ((c - cut) @ d)[:, None] * d, axis=1) < 0.075) & (((c - np.array(hip)) @ np.array(side)) * s > 0.150 * wide)
                ok &= ~(far & (np.linalg.norm(c - cut, axis=1) < 0.16))
            else:
                d = (w - e) / np.linalg.norm(w - e)
                ok &= ~(((c - w) @ d > -0.008) & (np.linalg.norm(c - w, axis=1) < 0.09) & (np.linalg.norm(c - w - ((c - w) @ d)[:, None] * d, axis=1) < 0.058))
        return ok
    v, q = snip(v, q, keep)
    o = biggest(solid_object(v, q, 'top'))
    v = points(o)
    r = v - nk; h = r @ u; across = np.linalg.norm(r - h[:, None] * u, axis=1)
    pin = np.clip(1.4 - np.maximum(across - 0.075, 0) / 0.03 - np.maximum(-h - 0.03, 0) / 0.05, 0, 1)
    if wear == 'hoodie':
        pin = np.maximum(pin, (np.linalg.norm(v - np.array(spine(0.96) + V((0, 0.06, 0.01))), axis=1) < 0.125) * 0.9)
    if wear == 'stripe':
        # Stripes run down the cloth, so they fold with it.
        k = o.data.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        k.data.foreach_set('color', np.stack([v[:, 0] / 0.047 + 20, v[:, 0] * 0, v[:, 0] * 0, v[:, 0] * 0 + 1], 1).astype(np.float32).ravel())
    o.data.materials.append(fabric(color, 'stripe' if wear == 'stripe' else 'knit'))
    # It falls over the trousers, so the body it falls on is as wide as they are.
    bpy.data.objects.remove(body)
    under = Solid(lo, hi, 0.014)
    torso(under, 0, True); lower(under, 0.023)
    body = solid_object(*under.mesh(), 'body')
    parts.append(drape(o, body, pin, 34, {'hoodie': 0.10, 'long': 0.085}.get(wear, 0.075), {'hoodie': 0.9}.get(wear, 0.18), not fine))
    bpy.data.objects.remove(body)
    # Hands and forearms.
    for s in (-1, 1):
        sh, el, w, way, palm, curl = arms_at[s]
        if hands != 'pocket':
            parts.append(hand(w, way, palm, s, curl, tone, step=0.0028 if fine else 0.004))
        if sleeve < 1:
            f = Solid([min(sh[i], el[i], w[i]) - 0.06 for i in range(3)], [max(sh[i], el[i], w[i]) + 0.06 for i in range(3)], 0.005)
            f.add(f.cone(sh.lerp(el, 0.4), el, 0.040 * wide, 0.0335), 0.01)
            f.add(f.cone(el, el.lerp(w, 0.3), 0.0335, 0.0350), 0.012)
            f.add(f.cone(el.lerp(w, 0.3), w, 0.0350, 0.0230), 0.012)
            v, q = f.mesh()
            a = solid_object(v, q, 'arm')
            paint(a, np.tile(np.array(tone, np.float32), (len(v), 1)))
            a.data.materials.append(skin())
            parts.append(a)
    # Head.
    looks = {'pad': 0.30, 'tablet': 0.42, 'phone': 0.62, 'lean': 0.05}.get(hands, j(0.0, 0.16))
    nodding = nod if nod is not None else looks
    turning = turn if turn is not None else j(-0.45, 0.45)
    face, w = head(R, tone, hair_color, 0.0024 if fine else 0.0034)
    style = R.choice(('short', 'short', 'short', 'crop', 'curly', 'long', 'tail', 'bun'))
    capped = R.random() < 0.16
    if capped:
        face += hat(R, R.choice(TOPS), w) + (locks(R, hair_color, 'tail', w) if style in ('long', 'tail', 'bun') else [])
        s2 = locks(R, hair_color, 'crop', w, under=-0.05)[:1]
        face += s2
    else:
        face += locks(R, hair_color, style, w)
    if eyewear if eyewear is not None else R.random() < 0.3:
        face += glasses()
    # The neck's root sits in the collar, and the head turns on top of it.
    M = Matrix.Translation(neck + V((0, -0.034, 0.172))) @ Matrix.Rotation(turning, 4, 'Z') @ Matrix.Rotation(nodding * 0.75, 4, 'X') @ Matrix.Rotation(j(-0.07, 0.07), 4, 'Y')
    for o in face:
        o.matrix_world = M @ o.matrix_world
    parts += face
    # What they hold.
    if hands == 'pad':
        c = (arms_at[-1][2] + arms_at[1][2]) / 2 + V((0, -0.075, 0.022))
        s = Solid((c.x - 0.11, c.y - 0.09, c.z - 0.06), (c.x + 0.11, c.y + 0.09, c.z + 0.05), 0.0022)
        for k in (-1, 1):
            s.add(s.cone(c + V((k * 0.050, 0.0, 0)), c + V((k * 0.068, 0.055, -0.012)), 0.025, 0.017), 0.02)
            s.add(s.cone(c + V((k * 0.028, 0.012, 0.012)), c + V((k * 0.028, 0.012, 0.030)), 0.0045, 0.0045), 0.002)
            s.add(s.egg(c + V((k * 0.028, 0.012, 0.031)), (0.0085, 0.0085, 0.0035)), 0.002)
        s.add(s.cone(c + V((-0.045, -0.002, 0)), c + V((0.045, -0.002, 0)), 0.023, 0.023, (V((0, 0, 1)), 0.75)), 0.02)
        o = solid_object(*s.mesh(), 'pad'); o.data.materials.append(hard('pad', (0.014, 0.014, 0.016), 0.42)); parts.append(o)
    if hands in ('tablet', 'phone'):
        a, b = arms_at[-1][2], arms_at[1][2]
        c = (a + b) / 2 + V((0, -0.09, 0.03)) if hands == 'tablet' or sit else b + V((0, -0.09, 0.03))
        bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=(math.radians(-58 if hands == 'phone' else -32), 0, 0))
        o = bpy.context.object
        o.scale = (0.25, 0.007, 0.175) if hands == 'tablet' else (0.072, 0.008, 0.15)
        o.rotation_euler.x = math.radians(-50)
        o.data.materials.append(hard('slab', (0.012, 0.012, 0.014), 0.2)); parts.append(o)
    # One object.
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = o.data.name = name
    return o


def cast(names=None):
    """The people made with --make, by name."""
    import glob, os
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'renders')
    out = {}
    for f in sorted(glob.glob(os.path.join(here, 'people-*.blend'))):
        with bpy.data.libraries.load(f) as (src, dst):
            dst.objects = [n for n in src.objects if names is None or n.startswith(names)]
        for o in dst.objects:
            out[o.name] = o
    return out


def team(o, color):
    o.color = (*color, 0)


if __name__ == '__main__':
    # blender -b -P humans.py -- <out.png> <seed,pose,hands,wear> ...     A look at a few of them.
    import sys, time
    args = sys.argv[sys.argv.index('--') + 1:]
    if args[0] == '--make':            # --make <out.blend> <name,seed,pose,hands,wear,top,plain> ...
        bpy.ops.wm.read_factory_settings(use_empty=True)
        out = set()
        for a in args[2:]:
            name, seed, pose, hands, wear, top, plain = (a.split(',') + [''] * 6)[:7]
            t = time.time()
            rgb = tuple(float(x) for x in top.split('/')) if top else None
            o = person(int(seed), pose, hands=hands or None, wear=wear or None, top=rgb, name=name, fine=not plain, eyewear=True if hands in ('pad', 'tablet', 'hang') and not plain else None)
            print('made', a, len(o.data.polygons), 'faces', round(time.time() - t, 1), 's', flush=True)
            out.add(o)
        bpy.data.libraries.write(args[1], out, fake_user=True, compress=True)
        sys.exit()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    bpy.context.preferences.addons['cycles'].preferences.compute_device_type = 'METAL'
    bpy.context.preferences.addons['cycles'].preferences.get_devices()
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'GPU'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
    n = len(args) - 1
    for i, a in enumerate(args[1:]):
        seed, pose, hands, wear = (a.split(',') + ['', '', ''])[:4]
        t = time.time()
        o = person(int(seed), pose, hands=hands or None, wear=wear or None)
        print('made', a, len(o.data.polygons), 'faces', round(time.time() - t, 1), 's')
        o.location = ((i - (n - 1) / 2) * 0.85, 0, 0.36 if pose == 'sit' else 0)
        if pose == 'sit':
            bpy.ops.mesh.primitive_cube_add(size=1, location=(o.location.x, 0.12, 0.23)); bpy.context.object.scale = (0.8, 0.4, 0.46)
    bpy.ops.mesh.primitive_plane_add(size=30)
    m = bpy.data.materials.new('f'); m.use_nodes = True; bpy.context.object.data.materials.append(m)
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.3, 0.2, 0.1, 1)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.52, 0.56, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.35
    for x in (-3, 0, 3):
        l = bpy.data.lights.new('l', 'AREA'); l.energy, l.size, l.size_y, l.shape = 260, 1.2, 0.4, 'RECTANGLE'
        b = bpy.data.objects.new('l', l); b.location = (x, -2.5, 5); b.rotation_euler = (0.4, 0, 0); sc.collection.objects.link(b)
    c = bpy.data.cameras.new('c'); c.lens = 50
    b = bpy.data.objects.new('c', c); sc.collection.objects.link(b); sc.camera = b
    import os
    zoom = float(os.environ.get('ZOOM', 1)); z = float(os.environ.get('AIM', 0.95))
    b.location = (float(os.environ.get('SIDE', 0)), -max(3.4, 1.45 * n * 0.85) / zoom, 1.45 + 0.1); b.rotation_euler = ((V((0, 0, z)) - b.location).to_track_quat('-Z', 'Y')).to_euler()
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
    sc.view_settings.view_transform = 'AgX'
    sc.render.filepath = args[0]
    bpy.ops.render.render(write_still=True)
