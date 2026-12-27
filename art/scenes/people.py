"""People for the gym: spectators, drivers and referees. Each is a skeleton with thickness, smoothed, with
clothes, hair and a plain face. Nobody in particular. Used by gym.py and crew.py."""
import math
import random

import bpy
import bmesh
from mathutils import Vector

SKIN = ((0.60, 0.36, 0.25), (0.72, 0.47, 0.34), (0.42, 0.23, 0.14), (0.24, 0.125, 0.075), (0.80, 0.56, 0.44), (0.52, 0.31, 0.19))
HAIR = ((0.012, 0.009, 0.007), (0.03, 0.017, 0.010), (0.085, 0.045, 0.022), (0.20, 0.115, 0.05), (0.02, 0.018, 0.018))
SHIRT = ((0.018, 0.022, 0.035), (0.03, 0.045, 0.11), (0.05, 0.05, 0.055), (0.30, 0.31, 0.32), (0.55, 0.55, 0.53), (0.25, 0.03, 0.035),
         (0.03, 0.10, 0.24), (0.04, 0.14, 0.075), (0.36, 0.16, 0.035), (0.13, 0.05, 0.16), (0.10, 0.10, 0.11), (0.02, 0.025, 0.05))
PANTS = ((0.02, 0.022, 0.03), (0.035, 0.055, 0.10), (0.055, 0.08, 0.14), (0.12, 0.10, 0.075), (0.03, 0.03, 0.03))
_mats = {}


def cloth(color, rough=0.92, stripes=False):
    key = (tuple(color), rough, stripes)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('cloth')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    if 'Sheen Weight' in b.inputs and rough > 0.8:
        b.inputs['Sheen Weight'].default_value = 0.25
    if rough > 0.8:
        co = nt.nodes.new('ShaderNodeTexCoord')
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 9
        n.inputs['Detail'].default_value = 3
        n.inputs['Distortion'].default_value = 1.6
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.55
        bump.inputs['Distance'].default_value = 0.03
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        nt.links.new(n.outputs[0], bump.inputs['Height'])
        nt.links.new(bump.outputs[0], b.inputs['Normal'])
        if stripes:
            sep = nt.nodes.new('ShaderNodeSeparateXYZ')
            nt.links.new(co.outputs['Object'], sep.inputs[0])
            w = nt.nodes.new('ShaderNodeMath'); w.operation = 'MULTIPLY'; w.inputs[1].default_value = 26
            nt.links.new(sep.outputs[0], w.inputs[0])
            f = nt.nodes.new('ShaderNodeMath'); f.operation = 'FRACT'
            nt.links.new(w.outputs[0], f.inputs[0])
            g = nt.nodes.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = 0.5
            nt.links.new(f.outputs[0], g.inputs[0])
            r = nt.nodes.new('ShaderNodeValToRGB')
            r.color_ramp.elements[0].color = (0.012, 0.012, 0.014, 1)
            r.color_ramp.elements[1].color = (0.72, 0.72, 0.70, 1)
            nt.links.new(g.outputs[0], r.inputs[0])
            nt.links.new(r.outputs[0], b.inputs['Base Color'])
    _mats[key] = m
    return m


def skin(color):
    m = cloth(color, 0.52)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Subsurface Weight'].default_value = 0.12
    b.inputs['Subsurface Radius'].default_value = (0.02, 0.008, 0.004)
    return m


def limb(rings, sides=12, cap=True):
    """A tube through rings of (centre, half width, half depth), as (verts, faces). Rings lie across the path."""
    v, f = [], []
    if cap:   # Two rings close together at each end, or smoothing would shrink it.
        near = lambda a, b: (Vector(a[0]).lerp(Vector(b[0]), 0.06), a[1], a[2])
        rings = [rings[0], near(rings[0], rings[1]), *rings[1:-1], near(rings[-1], rings[-2]), rings[-1]]
    pts = [Vector(r[0]) for r in rings]
    for i, (c, w, d) in enumerate(rings):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = Vector((1, 0, 0)) if abs(t.x) < 0.8 else Vector((0, 1, 0))
        side = (side - t * side.dot(t)).normalized()
        out = t.cross(side)
        for k in range(sides):
            a = math.tau * k / sides
            v.append(pts[i] + side * math.cos(a) * w + out * math.sin(a) * d)
        if i:
            for k in range(sides):
                n = (k + 1) % sides
                f.append(((i - 1) * sides + k, (i - 1) * sides + n, i * sides + n, i * sides + k))
    if cap:
        f.append(tuple(reversed(range(sides))))
        f.append(tuple(range((len(rings) - 1) * sides, len(rings) * sides)))
    return v, f


class Body:
    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def add(self, made, mat):
        v, f = made
        if mat not in self.mats:
            self.mats.append(mat)
        i = self.mats.index(mat)
        vs = [self.bm.verts.new(p) for p in v]
        for q in f:
            try:
                x = self.bm.faces.new([vs[k] for k in q])
                x.material_index = i
                x.smooth = True
            except ValueError:
                pass

    def ball(self, c, r, mat, stretch=(1, 1, 1), n=14, keep=None):
        c = Vector(c)
        rows, v, f = n // 2 + 1, [], []
        for i in range(rows + 1):
            t = math.pi * i / rows
            for k in range(n):
                a = math.tau * k / n
                v.append(c + Vector((r * stretch[0] * math.sin(t) * math.cos(a), r * stretch[1] * math.sin(t) * math.sin(a), r * stretch[2] * math.cos(t))))
        for i in range(rows):
            for k in range(n):
                q = (i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n)
                mid = sum((v[j] for j in q), Vector()) / 4 - c
                if keep is None or keep(mid):
                    f.append(q)
        self.add((v, f), mat)

    def fuse(self, mats, size):
        """Melts everything in these materials into one skin each, so sleeves join shoulders."""
        for mat in mats:
            i = self.mats.index(mat)
            mine = [f for f in self.bm.faces if f.material_index == i]
            part = bmesh.new()
            seen = {}
            for f in mine:
                for v in f.verts:
                    if v not in seen:
                        seen[v] = part.verts.new(v.co)
                part.faces.new([seen[v] for v in f.verts])
            bmesh.ops.delete(self.bm, geom=mine, context='FACES')
            bmesh.ops.recalc_face_normals(part, faces=part.faces)
            me = bpy.data.meshes.new('part')
            part.to_mesh(me)
            part.free()
            o = bpy.data.objects.new('part', me)
            bpy.context.scene.collection.objects.link(o)
            m = o.modifiers.new('r', 'REMESH')
            m.mode, m.voxel_size = 'VOXEL', size
            m = o.modifiers.new('s', 'SMOOTH')
            m.factor, m.iterations = 0.5, 5
            out = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            old = set(self.bm.faces)
            self.bm.from_mesh(out)
            for f in self.bm.faces:
                if f not in old:
                    f.material_index = i
                    f.smooth = True
            bpy.data.objects.remove(o)

    def done(self, name, sub=1):
        me = bpy.data.meshes.new(name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        o = bpy.data.objects.new(name, me)
        s = o.modifiers.new('s', 'SUBSURF')
        s.levels = s.render_levels = sub
        return o


def joint(a, b, la, lb, bend):
    """Where the elbow or knee goes, between two ends, bent towards `bend`."""
    a, b, bend = Vector(a), Vector(b), Vector(bend)
    d = b - a
    L = min(d.length, (la + lb) * 0.999)
    x = (la * la - lb * lb + L * L) / (2 * L)
    h = math.sqrt(max(0, la * la - x * x))
    t = d.normalized()
    s = (bend - t * bend.dot(t)).normalized()
    return a + t * x + s * h


def person(seed, pose='sit', shirt=None, pants=None, stripes=False, vest=None, sub=1, name='person', pad=False):
    """Faces -Y, standing or sitting at the origin. Metres."""
    R = random.Random(seed)
    tall = R.uniform(0.90, 1.05)
    wide = R.uniform(0.90, 1.16)
    sk = skin(R.choice(SKIN))
    hair = cloth(R.choice(HAIR), 0.62)
    top = cloth(shirt or R.choice(SHIRT), 0.93, stripes)
    leg = cloth(pants or R.choice(PANTS), 0.94)
    shoe = cloth(R.choice(((0.02, 0.02, 0.022), (0.16, 0.155, 0.15), (0.09, 0.09, 0.1))), 0.6)
    long = R.random() < 0.6 and not stripes
    b = Body()
    lean = R.uniform(0.02, 0.17) if pose == 'sit' else R.uniform(-0.01, 0.05)
    turn = R.uniform(-0.35, 0.35)
    hip = Vector((0, 0.05, 0.13 if pose == 'sit' else 0.92 * tall))
    up = Vector((R.uniform(-0.03, 0.03), -lean, 0.50 * tall))
    neck = hip + up
    at = lambda k, y=0.0: hip + up * k + Vector((0, y, 0))
    # Trunk: hem, waist, chest, shoulders, collar.
    b.add(limb([(at(-0.24 if pose != 'sit' else -0.16), 0.184 * wide, 0.140 * wide), (at(0.0), 0.176 * wide, 0.132 * wide), (at(0.3), 0.160 * wide, 0.114 * wide),
                (at(0.62), 0.182 * wide, 0.118 * wide), (at(0.84, 0.01), 0.190 * wide, 0.098 * wide), (at(0.95, 0.012), 0.125 * wide, 0.075), (at(1.02, 0.01), 0.062, 0.058)], 16), top)
    if vest:
        v = cloth(vest, 0.8)
        b.add(limb([(at(-0.02), 0.180 * wide, 0.134 * wide), (at(0.3), 0.170 * wide, 0.124 * wide), (at(0.62), 0.192 * wide, 0.128 * wide), (at(0.86, 0.01), 0.150 * wide, 0.106 * wide)], 16, False), v)
    # Neck and head.
    face = Vector((math.sin(turn), -math.cos(turn), 0))
    side = Vector((face.y, -face.x, 0)) * -1
    head = neck + Vector((0, -0.012, 0.150)) + face * 0.022
    b.add(limb([(neck + Vector((0, 0.01, -0.02)), 0.052, 0.054), (neck + Vector((0, 0, 0.06)), 0.050, 0.052), (head + Vector((0, 0, -0.02)), 0.05, 0.05)], 12), sk)
    H = 0.108
    def onto(p):   # head space: x side, y back, z up
        return head + side * p[0] - face * p[1] + Vector((0, 0, p[2]))
    n, rows, v, f = 18, 12, [], []
    for i in range(rows + 1):
        t = math.pi * i / rows
        z = math.cos(t)
        for k in range(n):
            a = math.tau * k / n
            x, y = math.sin(t) * math.cos(a), math.sin(t) * math.sin(a)
            w = 0.74 - 0.15 * max(0, -z) ** 1.2      # narrower at the jaw
            dy = 0.90 + (0.05 if y > 0 else 0)
            q = Vector((x * w, y * dy, z * 1.16))
            if y < 0 and z < -0.25:
                q.y *= 0.96
                q.z -= 0.03
            if y < -0.55 and 0.02 < z < 0.38 and 0.16 < abs(x) < 0.6:
                q.y += 0.055                          # eye sockets
            v.append(onto(q * H))
    for i in range(rows):
        for k in range(n):
            f.append((i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n))
    b.add((v, f), sk)
    b.add(limb([(onto((0, -0.90 * H, 0.10 * H)), 0.007, 0.006), (onto((0, -1.02 * H, -0.12 * H)), 0.013, 0.012), (onto((0, -0.88 * H, -0.24 * H)), 0.014, 0.006)], 8), sk)
    dark, white, lip = cloth((0.012, 0.01, 0.01), 0.3), cloth((0.55, 0.53, 0.50), 0.35), cloth((0.30, 0.10, 0.085), 0.5)
    for s in (-1, 1):
        b.ball(onto((s * 0.30 * H, -0.80 * H, 0.14 * H)), 0.0115, white, (1.1, 0.8, 0.46), 8)
        b.ball(onto((s * 0.30 * H, -0.895 * H, 0.14 * H)), 0.0056, dark, n=8)
        b.add(limb([(onto((s * 0.14 * H, -0.93 * H, 0.31 * H)), 0.004, 0.004), (onto((s * 0.32 * H, -0.90 * H, 0.36 * H)), 0.005, 0.004), (onto((s * 0.48 * H, -0.78 * H, 0.31 * H)), 0.003, 0.003)], 6), hair)
        b.ball(onto((s * 0.76 * H, 0.08 * H, 0.02 * H)), 0.026, sk, (0.35, 0.7, 1.15), 8)
    smile = R.uniform(-0.01, 0.06)
    b.add(limb([(onto((-0.25 * H, -0.80 * H, (-0.50 + smile) * H)), 0.003, 0.002), (onto((0, -0.905 * H, -0.54 * H)), 0.0065, 0.004), (onto((0.25 * H, -0.80 * H, (-0.50 + smile) * H)), 0.003, 0.002)], 6), lip)
    style = R.choice(('short', 'short', 'long', 'cap', 'bun', 'curly'))
    if style == 'cap':
        cap = cloth(R.choice(SHIRT), 0.85)
        b.ball(onto((0, 0.03 * H, 0.18 * H)), H * 1.06, cap, (0.80, 0.98, 1.02), 16, lambda q: q.z > 0.018)
        b.add(limb([(onto((0, -0.88 * H, 0.42 * H)), 0.066, 0.006), (onto((0, -1.55 * H, 0.30 * H)), 0.052, 0.004)], 12), cap)
        b.ball(onto((0, 0.16 * H, 0.0)), H * 1.0, hair, (0.78, 0.92, 0.95), 14, lambda q: (q.dot(face) < -0.01) and q.z > -0.05)
    else:
        g = {'short': 1.07, 'long': 1.10, 'bun': 1.06, 'curly': 1.22}[style]
        b.ball(onto((0, 0.10 * H, 0.16 * H)), H * g, hair, (0.80, 0.96, 1.10), 16,
               lambda q: q.z > 0.052 or (q.dot(face) < 0.018 and q.z > (-0.09 if style != 'short' else -0.055)))
        if style == 'long':
            b.add(limb([(onto((0, 0.55 * H, 0.35 * H)), 0.078, 0.046), (onto((0, 0.72 * H, -0.7 * H)), 0.086, 0.040), (onto((0, 0.85 * H, -2.0 * H)), 0.074, 0.030), (onto((0, 0.9 * H, -2.7 * H)), 0.04, 0.016)], 12), hair)
        if style == 'bun':
            b.ball(onto((0, 0.95 * H, 0.75 * H)), 0.042, hair, n=10)
    if R.random() < 0.28:
        for s in (-1, 1):
            ring = [onto(((s * 0.31 + 0.20 * math.cos(a)) * H, -0.93 * H, (0.13 + 0.15 * math.sin(a)) * H)) for a in [math.tau * k / 10 for k in range(11)]]
            b.add(limb([(p, 0.0022, 0.0022) for p in ring], 5), dark)
    # Arms.
    for s in (-1, 1):
        sh = at(0.86, 0.01) + Vector((s * 0.178 * wide, 0, 0))
        do = R.random()
        if pad:
            hand = at(0.36) + Vector((s * 0.055, -0.27, 0.02))
        elif pose == 'sit':
            hand = at(0.02) + Vector((s * 0.13, -0.34, 0.03)) if do < 0.72 else at(0.62) + Vector((s * 0.09, -0.27, 0.0)) if do < 0.93 else at(1.5) + Vector((s * 0.30, -0.10, 0.1))
        else:
            hand = at(-0.10) + Vector((s * 0.26, -0.04, 0)) if do < 0.6 else at(0.42) + Vector((-s * 0.02, -0.20, 0))
        el = joint(sh, hand, 0.285 * tall, 0.265 * tall, (s * 0.7, 0.55, -0.45))
        hand = Vector(hand) if (Vector(hand) - el).length < 0.29 else el + (Vector(hand) - el).normalized() * 0.265
        mid = lambda p, q, k: p + (q - p) * k
        b.add(limb([(sh + Vector((-s * 0.07, 0, 0.0)), 0.056, 0.066), (sh + Vector((-s * 0.012, 0, -0.018)), 0.058, 0.064), (mid(sh, el, 0.5), 0.050, 0.052), (el if long else mid(sh, el, 0.8), 0.045, 0.047)] + ([(mid(el, hand, 0.5), 0.040, 0.041), (mid(el, hand, 0.92), 0.032, 0.032)] if long else []), 12), top)
        b.add(limb([(mid(sh, el, 0.75), 0.036, 0.037), (el, 0.036, 0.036), (mid(el, hand, 0.4), 0.036, 0.034), (hand, 0.025, 0.021)], 10), sk)
        t = (hand - el).normalized()
        b.add(limb([(hand - t * 0.01, 0.024, 0.019), (hand + t * 0.035, 0.037, 0.018), (hand + t * 0.085, 0.036, 0.015), (hand + t * 0.135, 0.022, 0.010)], 10), sk)
    # Legs.
    gap = R.uniform(0.09, 0.16) if pose == 'sit' else R.uniform(0.085, 0.12)
    for s in (-1, 1):
        h = hip + Vector((s * 0.088 * wide, 0, -0.03))
        if pose == 'sit':
            foot = Vector((s * gap * 1.2, -0.50 + R.uniform(-0.06, 0.12), -0.36))
            kn = joint(h, foot, 0.43, 0.43, (s * 0.12, -0.6, 1))
        else:
            foot = Vector((s * gap * 1.25, R.uniform(-0.06, 0.06), 0.075))
            kn = joint(h, foot, 0.43 * tall, 0.425 * tall, (s * 0.05, -1, 0))
        mid = lambda p, q, k: p + (q - p) * k
        b.add(limb([(h + Vector((-s * 0.012, 0, 0.05)), 0.080 * wide, 0.096 * wide), (mid(h, kn, 0.25), 0.087 * wide, 0.092 * wide), (mid(h, kn, 0.75), 0.066, 0.068), (kn, 0.061, 0.063), (mid(kn, foot, 0.4), 0.057, 0.060), (mid(kn, foot, 0.8), 0.052, 0.058), (foot + Vector((0, 0.01, -0.025)), 0.053, 0.062)], 12), leg)
        b.add(limb([(foot + Vector((0, 0.06, -0.030)), 0.034, 0.036), (foot + Vector((0, 0.0, -0.022)), 0.041, 0.050), (foot + Vector((s * 0.008, -0.10, -0.040)), 0.045, 0.033), (foot + Vector((s * 0.012, -0.175, -0.050)), 0.034, 0.021)], 10), shoe)
    if pad:
        c = at(0.36) + Vector((0, -0.335, 0.035))
        d = cloth((0.015, 0.016, 0.018), 0.4)
        b.add(limb([(c + Vector((-0.075, 0.03, 0)), 0.02, 0.02), (c + Vector((-0.05, 0, 0)), 0.03, 0.018), (c + Vector((0.05, 0, 0)), 0.03, 0.018), (c + Vector((0.075, 0.03, 0)), 0.02, 0.02)], 10), d)
    b.fuse([top, leg], 0.017 if sub else 0.026)
    return b.done(name, 0)
