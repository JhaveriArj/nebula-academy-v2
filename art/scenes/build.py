"""Builds hard shapes for the station: plates, beams, pipes and arcs, all with chamfered edges that catch the
light. Numbers are the site's: metres, x red to blue, y up, z toward the wide camera. Blender gets them turned."""
import math

import bpy
import numpy as np

TAU = math.tau


def polar(r, a, y=0.0):
    """a = 0 is toward +x, and a quarter turn is toward +z."""
    return np.array([r * math.cos(a), y, r * math.sin(a)])


def cut(w, h, c):
    """A box end with its corners cut off."""
    c = min(c, w * 0.45, h * 0.45)
    x, y = w / 2, h / 2
    if c <= 0:
        return [(-x, -y), (x, -y), (x, y), (-x, y)]
    return [(-x + c, -y), (x - c, -y), (x, -y + c), (x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c)]


def ring_shape(r, n):
    return [(r * math.cos(i / n * TAU), r * math.sin(i / n * TAU)) for i in range(n)]


class Kit:
    """Collects shapes and turns them into one Blender mesh."""

    def __init__(self, name):
        self.name, self.v, self.f, self.m, self.names, self.n = name, [], [], [], [], 0

    def slot(self, mat):
        if mat not in self.names:
            self.names.append(mat)
        return self.names.index(mat)

    def raw(self, verts, faces, mat):
        k = self.slot(mat)
        self.v.append(np.asarray(verts, float))
        self.f += [tuple(i + self.n for i in f) for f in faces]
        self.m += [k] * len(faces)
        self.n += len(verts)

    def sweep(self, shape, frames, mat, caps=True, closed=False, shut=True):
        """Pulls a flat shape along frames of (middle, sideways, upward[, bigger])."""
        n, verts, faces = len(shape), [], []
        for fr in frames:
            o, x, y = (np.asarray(q, float) for q in fr[:3])
            s = fr[3] if len(fr) > 3 else 1
            verts += [o + x * p[0] * s + y * p[1] * s for p in shape]
        k = len(frames)
        for i in range(k if closed else k - 1):
            a, b = i * n, ((i + 1) % k) * n
            for j in range(n if shut else n - 1):
                j2 = (j + 1) % n
                faces.append((a + j, a + j2, b + j2, b + j))
        if caps and not closed:
            faces += [tuple(range(n - 1, -1, -1)), tuple((k - 1) * n + j for j in range(n))]
        self.raw(verts, faces, mat)

    def beam(self, a, b, w, h, mat, c=0.012, up=(0, 1, 0), step=None):
        """A bar from a to b with every edge chamfered."""
        a, b, up = np.asarray(a, float), np.asarray(b, float), np.asarray(up, float)
        d = b - a
        long = np.linalg.norm(d)
        d /= long
        if abs(d @ up) > 0.98:
            up = np.array([1.0, 0, 0]) if abs(d[0]) < 0.9 else np.array([0, 0, 1.0])
        x = np.cross(up, d)
        x /= np.linalg.norm(x)
        y = np.cross(d, x)
        c = min(c, w * 0.3, h * 0.3, long * 0.3)
        if min(w, h) < 0.055 or not c:     # Too thin for its edges to show.
            return self.sweep(cut(w, h, 0), [(a, x, y), (b, x, y)], mat)
        stops = [c] + ([c + (long - 2 * c) * i / n for i in range(1, n)] if (n := max(1, int(long / step)) if step else 1) > 1 else []) + [long - c]
        frames = [(a, x * (1 - 2 * c / w), y * (1 - 2 * c / h))] + [(a + d * s, x, y) for s in stops] + [(b, x * (1 - 2 * c / w), y * (1 - 2 * c / h))]
        self.sweep(cut(w, h, c), frames, mat)

    def box(self, at, size, mat, turn=0.0, c=0.012, step=None):
        """Standing on `at`, its middle at the bottom. `turn` is about the upright, as polar()'s angle."""
        w, h, d = size
        at = np.asarray(at, float)
        out = np.array([math.cos(turn), 0, math.sin(turn)])
        mid = at + np.array([0, h / 2, 0])
        self.beam(mid - out * w / 2, mid + out * w / 2, d, h, mat, c, step=step)

    def tube(self, pts, r, mat, n=10, caps=True, closed=False):
        pts = [np.asarray(p, float) for p in pts]
        k = len(pts)
        frames, x = [], None
        for i, p in enumerate(pts):
            a, b = pts[(i - 1) % k] if closed or i else p, pts[(i + 1) % k] if closed or i < k - 1 else p
            d = (b - a) / (np.linalg.norm(b - a) or 1)
            if x is None:
                x = np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0))
            x = x - d * (x @ d)
            x /= np.linalg.norm(x)
            frames.append((p, x, np.cross(d, x)))
        self.sweep(ring_shape(r, n), frames, mat, caps, closed)

    def arc(self, r0, r1, y0, y1, a0, a1, mat, c=0.012, step=0.45, close=False):
        """A curved plate or beam about the middle of the field."""
        mid, w, h = (r0 + r1) / 2, r1 - r0, y1 - y0
        n = max(1, math.ceil(abs(a1 - a0) * mid / step))
        shape = cut(w, h, c if min(w, h) > 0.05 else 0)     # Too thin for its edges to show.
        frames = [(polar(mid, a, (y0 + y1) / 2), polar(1, a), (0, 1, 0)) for a in (a0 + (a1 - a0) * i / n for i in range(n if close else n + 1))]
        self.sweep(shape, frames, mat, closed=close)

    def disc(self, r0, r1, y, mat, a0=0.0, a1=TAU, rings=8, step=0.3, down=False):
        """Flat floor between two rounds, in small pieces so the light on it can change."""
        n = max(8, math.ceil((a1 - a0) * r1 / step))
        verts, faces = [], []
        for j in range(rings + 1):
            r = r0 + (r1 - r0) * j / rings
            verts += [polar(r, a0 + (a1 - a0) * i / n, y) for i in range(n + 1)]
        for j in range(rings):
            for i in range(n):
                q = (j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1)
                faces.append(q if down else q[::-1])
        self.raw(verts, faces, mat)

    def sheet(self, a, b, c, d, mat, nu=1, nv=1):
        a, b, c, d = (np.asarray(q, float) for q in (a, b, c, d))
        verts = [(a + (b - a) * i / nu) * (1 - j / nv) + (d + (c - d) * i / nu) * j / nv for j in range(nv + 1) for i in range(nu + 1)]
        faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
        self.raw(verts, faces, mat)

    def drum(self, at, axis, r, h, mat, n=16, c=0.01):
        """A round thing along `axis`, with chamfered ends: a lamp, a bolt, a tank."""
        at, d = np.asarray(at, float), np.asarray(axis, float)
        d = d / np.linalg.norm(d)
        x = np.cross(d, (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0))
        x /= np.linalg.norm(x)
        y = np.cross(d, x)
        c = min(c, r * 0.4, h * 0.4)
        if not c:
            return self.sweep(ring_shape(r, n), [(at, x, y), (at + d * h, x, y)], mat)
        k = 1 - c / r
        self.sweep(ring_shape(r, n), [(at, x * k, y * k), (at + d * c, x, y), (at + d * (h - c), x, y), (at + d * h, x * k, y * k)], mat)

    def make(self, mats, link=True):
        v = np.concatenate(self.v)
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], self.f)
        for n in self.names:
            me.materials.append(mats(n))
        me.polygons.foreach_set('material_index', self.m)
        me.validate()
        # Every shape is closed, so outward can be worked out. Sheets keep the way they were made.
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        loose = {f for f in bm.faces if any(len(e.link_faces) == 1 for e in f.edges)}
        seen = set()
        solid = []
        for f in bm.faces:
            if f in seen:
                continue
            part, todo, open_ = [], [f], False
            seen.add(f)
            while todo:
                q = todo.pop()
                part.append(q)
                open_ |= q in loose
                for e in q.edges:
                    for o in e.link_faces:
                        if o not in seen:
                            seen.add(o)
                            todo.append(o)
            if not open_:
                solid += part
        bmesh.ops.recalc_face_normals(bm, faces=solid)
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        # Chamfers are shaded round and faces flat, so an edge glints and still needs only one point.
        # The angle is wide enough that a thin tube with five sides still looks round.
        me.set_sharp_from_angle(angle=math.radians(75))
        o = bpy.data.objects.new(self.name, me)
        if link:
            bpy.context.scene.collection.objects.link(o)
            w = o.modifiers.new('flat', 'WEIGHTED_NORMAL')
            w.keep_sharp, w.weight = True, 100
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='flat')
        return o
