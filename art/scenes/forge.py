"""The detailed modelling kit: plates with holes cut right through them, fasteners, cables, belts,
and materials with grain, worn edges and dust. Used by robot_club.py and everything built to
match it. Work in millimetres; finish() converts to metres. See docs/ART_PIPELINE.md."""
from kit import *
import kit
from mathutils.geometry import tessellate_polygon

FINE = '--field' not in sys.argv     # the hero version, or the lighter one for the practice field


def seg(n):
    """Sides for a round thing: `n` on the hero, about half on the field version."""
    return n if FINE else max(6, int(n * 0.42))


# ------------------------------------------------------------------ outlines
def circle(cx, cy, r, n=16, turn=0.0):
    return [(cx + r * math.cos(math.tau * i / n + turn), cy + r * math.sin(math.tau * i / n + turn)) for i in range(n)]


def area(loop):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1])) / 2


def soften(loop, r, n=4):
    """Rounds every corner. `r` is one radius or one for each corner."""
    if not FINE:
        n = max(2, n // 2)
    out = []
    k = len(loop)
    for i, p in enumerate(loop):
        a, p, b = Vector(loop[i - 1]).to_2d(), Vector(p).to_2d(), Vector(loop[(i + 1) % k]).to_2d()
        rr = r[i] if isinstance(r, (list, tuple)) else r
        u, v = (a - p), (b - p)
        lu, lv = u.length, v.length
        u, v = u / lu, v / lv
        half = math.acos(max(-1, min(1, u.dot(v)))) / 2
        if rr <= 0 or half > 1.55:
            out.append(tuple(p))
            continue
        d = min(rr / math.tan(half), lu * 0.48, lv * 0.48)
        rr = d * math.tan(half)
        c = p + (u + v).normalized() * (rr / math.sin(half))
        s, e = p + u * d - c, p + v * d - c
        a0, a1 = math.atan2(s.y, s.x), math.atan2(e.y, e.x)
        da = (a1 - a0 + math.pi) % math.tau - math.pi
        out += [(c.x + rr * math.cos(a0 + da * t / n), c.y + rr * math.sin(a0 + da * t / n)) for t in range(n + 1)]
    return out


def rect(x0, y0, x1, y1, r=0, n=4):
    q = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return soften(q, r, n) if r else q


def slot_hole(x0, y0, x1, y1, r, n=5):
    """A round-ended slot from one centre to the other."""
    a = math.atan2(y1 - y0, x1 - x0)
    n = n if FINE else 3
    end = lambda cx, cy, s: [(cx + r * math.cos(s + math.pi * i / n), cy + r * math.sin(s + math.pi * i / n)) for i in range(n + 1)]
    return end(x1, y1, a - math.pi / 2) + end(x0, y0, a + math.pi / 2)


def offset(loop, d):
    """Moves a loop to its left by d, with mitred corners."""
    out, k = [], len(loop)
    for i in range(k):
        a, p, b = (Vector(loop[j % k]).to_2d() for j in (i - 1, i, i + 1))
        u, v = p - a, b - p
        u = u.normalized() if u.length > 1e-9 else v.normalized()
        v = v.normalized() if v.length > 1e-9 else u
        n1, n2 = Vector((-u.y, u.x)), Vector((-v.y, v.x))
        m = n1 + n2
        m = m / max(0.35, m.length_squared / 2)
        out.append(tuple(p + m * d))
    return out


def smooth_path(pts, n=6, closed=False):
    """A Catmull-Rom curve through the points."""
    P = [Vector(p) for p in pts]
    k = len(P)
    if not FINE:
        n = max(2, n // 2)
    out = []
    for i in range(k if closed else k - 1):
        g = (lambda j: P[j % k]) if closed else (lambda j: P[max(0, min(k - 1, j))])
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for s in range(n):
            t = s / n
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(P[-1])
    return out


# ------------------------------------------------------------------ the builder
class Forge(Part):
    def __init__(self, name, pivot=(0, 0, 0)):
        super().__init__(name, pivot)
        self.uv = self.bm.loops.layers.uv.new('tile')
        # The texture sheet's UVs. Round parts, tubes and hole walls lay themselves out as neat strips;
        # bake.py unwraps whatever is not marked done.
        self.at = self.bm.loops.layers.uv.new('atlas')
        self.done = self.bm.faces.layers.int.new('done')
        self.grain = None

    def mesh(self, verts, faces, material, m=None, grain=None, round_uv=None, sheet=None):
        """Every face also gets a real-size UV (millimetres) whose u runs along the metal's grain."""
        vs, out = super().mesh(verts, faces, material, m)
        if sheet and len(out) == len(faces):
            for f, q in zip(out, sheet):
                if q:
                    f[self.done] = 1
                    for l, c in zip(f.loops, q):
                        l[self.at].uv = c
        g = grain or self.grain
        if g is None:
            lo = [min(v.co[i] for v in vs) for i in range(3)]
            hi = [max(v.co[i] for v in vs) for i in range(3)]
            span = [h - l for h, l in zip(hi, lo)]
            g = Vector([1.0 if i == span.index(max(span)) else 0.0 for i in range(3)])
        g = Vector(g)
        for f in out:
            if round_uv:
                c, ax, u, w = round_uv
                p = [l.vert.co - c for l in f.loops]
                an = [math.atan2(q.dot(w), q.dot(u)) for q in p]
                an = [a - math.tau if a - an[0] > math.pi else a + math.tau if a - an[0] < -math.pi else a for a in an]
                rr = [(q - ax * q.dot(ax)).length for q in p]
                R = max(rr) or 1
                for l, a, q, r in zip(f.loops, an, p, rr):
                    l[self.uv].uv = (a * R, q.dot(ax) + r)
                continue
            f.normal_update()
            n = f.normal
            u = g - n * g.dot(n)
            if u.length < 0.2:
                u = (X if abs(n.x) < 0.7 else Y)
                u = u - n * u.dot(n)
            u.normalize()
            w = n.cross(u)
            for l in f.loops:
                l[self.uv].uv = (l.vert.co.dot(u), l.vert.co.dot(w))
        return vs, out

    def lathe(self, p0, axis, profile, material, n=16, caps=True, up=None):
        axis = Vector(axis).normalized()
        u = (up or (Z if abs(axis.z) < 0.9 else X)).cross(axis).normalized()
        w = axis.cross(u)
        self._round = (Vector(p0), axis, u, w)
        p0 = Vector(p0)
        v, f = [], []
        for r, d in profile:
            for i in range(n):
                a = math.tau * i / n
                v.append(p0 + axis * d + (u * math.cos(a) + w * math.sin(a)) * r)
        for j in range(len(profile) - 1):
            for i in range(n):
                k = (i + 1) % n
                f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
        # laid out flat: once round by the distance along the outline
        big = max(r for r, _ in profile)
        far = [0.0]
        for (r0, d0), (r1, d1) in zip(profile, profile[1:]):
            far.append(far[-1] + math.hypot(r1 - r0, d1 - d0))
        step = math.tau * big / n
        sheet = [((i * step, far[j]), ((i + 1) * step, far[j]), ((i + 1) * step, far[j + 1]), (i * step, far[j + 1]))
                 for j in range(len(profile) - 1) for i in range(n)]
        disc = lambda r, x0, flip: [(x0 + r * math.cos(math.tau * i / n) * flip, -3 * big + r * math.sin(math.tau * i / n)) for i in range(n)]
        if caps:
            if profile[0][0] > 1e-6:
                f.append(tuple(reversed(range(n))))
                sheet.append(disc(profile[0][0], 0, 1)[::-1])
            if profile[-1][0] > 1e-6:
                f.append(tuple((len(profile) - 1) * n + i for i in range(n)))
                sheet.append(disc(profile[-1][0], 4 * big, 1))
        return self.mesh(v, f, material, round_uv=(p0, axis, u, w), sheet=sheet)

    def tube(self, pts, r, material, seg=6, closed=False):
        pts = [Vector(p) for p in pts]
        n = len(pts)
        v, f, sheet, far = [], [], [], [0.0]
        for a, b in zip(pts, pts[1:]):
            far.append(far[-1] + (b - a).length)
        t0 = (pts[1] - pts[0]).normalized()
        u = (Z if abs(t0.z) < 0.9 else X).cross(t0).normalized()
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            u = (u - t * u.dot(t)).normalized()
            w = t.cross(u)
            v += [p + (u * math.cos(math.tau * k / seg) + w * math.sin(math.tau * k / seg)) * r for k in range(seg)]
        s = math.tau * r / seg
        for i in range(n - 1):
            for k in range(seg):
                l = (k + 1) % seg
                f.append((i * seg + k, i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k))
                sheet.append(((k * s, far[i]), ((k + 1) * s, far[i]), ((k + 1) * s, far[i + 1]), (k * s, far[i + 1])))
        return self.mesh(v, f, material, sheet=sheet)

    def plate(self, outer, holes, t, material, m, bevel=0.5, grain=None):
        """A flat part with real holes and a small chamfer on every edge."""
        loops = [list(outer) if area(outer) > 0 else list(reversed(outer))]
        loops += [list(h) if area(h) < 0 else list(reversed(h)) for h in holes]
        b = min(bevel, t * 0.4) if FINE else 0
        v, f, inner, start = [], [], [], 0
        sheet = []
        x_lo, x_hi = min(x for x, _ in loops[0]), max(x for x, _ in loops[0])
        y_lo = min(y for _, y in loops[0])
        for lp in loops:
            k = len(lp)
            cut = b > 0 and k > 6      # little screw holes get no chamfer
            small = offset(lp, b) if cut else lp
            rings = [(small, -t / 2), (lp, -t / 2 + b), (lp, t / 2 - b), (small, t / 2)] if cut else [(lp, -t / 2), (lp, t / 2)]
            for ring, z in rings:
                v += [(x, y, z) for x, y in ring]
            run = [0.0]
            for i in range(k):
                run.append(run[-1] + math.dist(lp[i], lp[(i + 1) % k]))
            up = [0, b * 1.4, t - b * 0.6, t + b * 0.8] if len(rings) == 4 else [0, t]
            for r in range(len(rings) - 1):
                for i in range(k):
                    j = (i + 1) % k
                    y0 = y_lo - 50 - t * 3 * (len(inner) + 1)
                    sheet.append(((run[i], y0 + up[r]), (run[i + 1], y0 + up[r]), (run[i + 1], y0 + up[r + 1]), (run[i], y0 + up[r + 1])))
                    f.append((start + r * k + i, start + r * k + j, start + (r + 1) * k + j, start + (r + 1) * k + i))
            inner.append((small, start, start + (len(rings) - 1) * k))
            start += len(rings) * k
        low = [s + i for lp, s, _ in inner for i in range(len(lp))]
        top = [e + i for lp, _, e in inner for i in range(len(lp))]
        flat = [Vector((x, y, 0)) for lp, _, _ in inner for x, y in lp]
        for a, bb, c in tessellate_polygon([[Vector((x, y, 0)) for x, y in lp] for lp, _, _ in inner]):
            n = (flat[bb] - flat[a]).cross(flat[c] - flat[a]).z
            if abs(n) < 1e-9:
                continue
            if n < 0:
                bb, c = c, bb
            f.append((top[a], top[bb], top[c]))
            sheet.append(tuple((flat[q].x, flat[q].y) for q in (a, bb, c)))
            f.append((low[a], low[c], low[bb]))
            sheet.append(tuple((flat[q].x + 2 * (x_hi - x_lo), flat[q].y) for q in (a, c, bb)))
        return self.mesh(v, f, material, m, grain=grain, sheet=sheet)

    def beam(self, a, b, open_to, size=48, t=2.5, material='alu', pitch=24, big=7.0, little=2.1, plain=False):
        """A U-shaped aluminium channel from a to b with its open side facing `open_to`."""
        a, b, o = Vector(a), Vector(b), Vector(open_to).normalized()
        d = (b - a).normalized()
        L, s = (b - a).length, size / 2
        side = d.cross(o)
        n = int((L - big * 2.2) // pitch) + 1
        first = (L - (n - 1) * pitch) / 2
        holes = []
        for i in range(n):
            x = first + i * pitch
            holes.append(circle(x, 0, big, seg(12)))
            if FINE and not plain and i < n - 1:
                holes += [circle(x + pitch / 2, y, little, 6) for y in (-size / 6, size / 6)]
        # The web, then two flanges that butt against it.
        self.plate(rect(0, -s, L, s, 2.2, 2), holes, t, material, frame(a - o * (s - t / 2), d, side), grain=d)
        for k in (-1, 1):
            low, high = -s + t, s
            moved = [h for h in holes if len(h) > 6 or not FINE]
            if not FINE and (k > 0 or plain):
                moved = []
            self.plate(soften([(0, low), (L, low), (L, high), (0, high)], [0, 0, 4, 4], 3), moved, t, material,
                       frame(a + side * k * (s - t / 2), d, o), grain=d)

    def box(self, c, size, material, bevel=0.0015, rot=None):
        return super().box(c, size, material, bevel if FINE or max(size) > 60 else 0, rot)

    def screw(self, c, n, r=3.4, h=2.4, material='steel'):
        """A button-head screw with a hex socket, sitting on a surface."""
        c, n = Vector(c), Vector(n).normalized()
        if not FINE:
            if r > 2.9:
                self.lathe(c, n, [(r, 0), (r * 0.8, h)], material, 5)
            return
        self.lathe(c, n, [(r, 0), (r * 0.98, h * 0.45), (r * 0.5, h)], material, 10, caps=False)
        self.lathe(c, n, [(r * 0.5, h), (r * 0.42, h * 0.25)], 'dark', 6, caps=False)
        u = (Z if abs(n.z) < 0.9 else X).cross(n).normalized()
        w = n.cross(u)
        e = c + n * h * 0.25
        self.mesh([e + (u * math.cos(math.tau * i / 6) + w * math.sin(math.tau * i / 6)) * r * 0.42 for i in range(6)], [tuple(range(6))], 'dark')
        # close the small gap between the round head and the hex socket
        v = [c + n * h + (u * math.cos(math.tau * i / 10) + w * math.sin(math.tau * i / 10)) * r * 0.5 for i in range(10)]
        v += [c + n * h * 0.98 + (u * math.cos(math.tau * i / 6) + w * math.sin(math.tau * i / 6)) * r * 0.5 for i in range(6)]
        # walk both rings together, always stepping on the one that is behind
        i = j = 0
        fs = []
        while i < 10 or j < 6:
            if j == 6 or (i < 10 and (i + 1) / 10 <= (j + 1) / 6):
                fs.append((i % 10, (i + 1) % 10, 10 + j % 6))
                i += 1
            else:
                fs.append((i % 10, 10 + (j + 1) % 6, 10 + j % 6))
                j += 1
        self.mesh(v, fs, material)

    def nut(self, c, n, r=4.2, h=3.0, material='steel'):
        self.lathe(c, n, [(r * 0.9, 0), (r, h * 0.2), (r, h * 0.8), (r * 0.86, h)], material, 6)
        self.cyl(Vector(c), Vector(c) + Vector(n).normalized() * (h + 1.6), r * 0.48, material, 8)

    def standoff(self, a, b, r=4.6, material='steel'):
        """A hexagonal spacer between two plates."""
        a, b = Vector(a), Vector(b)
        d, L = (b - a).normalized(), (b - a).length
        self.lathe(a, d, [(r * 0.8, 0), (r, 1.2), (r, L - 1.2), (r * 0.8, L)], material, 6)

    def bearing(self, c, n, r=11, bore=4, t=5):
        """A flanged ball bearing: outer race, dark gap, inner race."""
        c, n = Vector(c), Vector(n).normalized()
        self.lathe(c, n, [(r + 1.6, 0), (r + 1.6, 1.0), (r, 1.4), (r, t - 0.4), (r - 0.4, t), (r * 0.74, t), (r * 0.72, t - 1.0)], 'steel', seg(28), caps=False)
        self.lathe(c, n, [(r * 0.72, t - 1.0), (bore * 1.5, t - 1.0)], 'dark', seg(28), caps=False)
        self.lathe(c, n, [(bore * 1.5, t - 1.0), (bore * 1.45, t + 0.2), (bore, t + 0.2), (bore, 0)], 'steel', seg(20), caps=False)

    def cable(self, pts, r, material, n=6, plugs=(), smooth=True):
        """A wire through the points. `plugs` puts a connector on 'a' (the start) or 'b' (the end)."""
        path_ = smooth_path(pts, n) if smooth else [Vector(p) for p in pts]
        self.tube(path_, r, material, 7 if FINE else 5)
        for end in plugs:
            p, q = (path_[0], path_[1]) if end == 'a' else (path_[-1], path_[-2])
            z = (q - p).normalized()
            x = (Z if abs(z.z) < 0.9 else X).cross(z).normalized()
            m = Matrix((x, z.cross(x), z)).transposed()
            self.box(p + z * 4, (9, 6, 11), 'white', 0.8, m)
            self.box(p + z * 10.5, (6.5, 4.6, 3), 'dark', 0.4, m)

    def loom(self, pts, wires, spread=2.4, r=1.5, n=6, ties=2):
        """Several cables running together, tied, each wandering a little."""
        base = smooth_path(pts, n)
        wires = wires if FINE else wires[:2]
        k = len(wires)
        for i, mat_ in enumerate(wires):
            a = math.tau * i / k
            off = Vector((math.cos(a), math.sin(a), math.sin(a + 1.1))) * spread * (0.6 if k > 1 else 0)
            q = []
            for j, p in enumerate(base):
                t = j / (len(base) - 1)
                fan = 1 + 1.7 * (2 * abs(t - 0.5)) ** 6
                q.append(p + off * fan + noise.noise_vector(p * 0.02 + Vector((i * 7.0, 0, 0))) * 1.4)
            self.tube(q, r, mat_, 6 if FINE else 4)
        for j in range(ties):
            i = int(len(base) * (j + 1) / (ties + 1))
            d = (base[min(i + 1, len(base) - 1)] - base[i - 1]).normalized()
            R = spread * 0.6 + r + 1.2
            self.lathe(base[i] - d * 1.4, d, [(R, 0), (R + 0.9, 0.4), (R + 0.9, 2.4), (R, 2.8)], 'dark', 12, caps=False)
            u = (Z if abs(d.z) < 0.9 else X).cross(d).normalized()
            self.box(base[i] + u * (R + 1.4), (3.4, 3.4, 3), 'dark', 0.4)

    def belt(self, c0, r0, c1, r1, axis, width=8, t=1.6, material='belt'):
        """A belt round two pulleys whose shafts run along `axis`."""
        c0, c1, ax = Vector(c0), Vector(c1), Vector(axis).normalized()
        d = c1 - c0
        L = d.length
        d.normalize()
        up = ax.cross(d)
        lean = math.asin((r0 - r1) / L)
        n = 18 if FINE else 9
        ring = []
        for c, r, s, e in ((c1, r1, -math.pi / 2 + lean, math.pi / 2 - lean), (c0, r0, math.pi / 2 - lean, 1.5 * math.pi + lean)):
            for i in range(n + 1):
                a = s + (e - s) * i / n
                ring.append((c, r, d * math.cos(a) + up * math.sin(a)))
        v, f, k = [], [], len(ring)
        for c, r, o in ring:
            v += [c + o * r - ax * width / 2, c + o * (r + t) - ax * width / 2, c + o * (r + t) + ax * width / 2, c + o * r + ax * width / 2]
        for i in range(k):
            j = (i + 1) % k
            for q in range(4):
                f.append((i * 4 + q, i * 4 + (q + 1) % 4, j * 4 + (q + 1) % 4, j * 4 + q))
        vs, fs = self.mesh(v, f, material)
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        if FINE:   # teeth on the inside, where the belt spans the gap
            for c, r, s in ((0, 0, 1), (0, 0, -1)):
                a0, a1 = c0 + (up * s * math.cos(lean) + d * math.sin(lean)) * r0, c1 + (up * s * math.cos(lean) + d * math.sin(lean)) * r1
                m = int((a1 - a0).length / 5)
                e = (a1 - a0).normalized()
                nn = ax.cross(e) * s
                R = Matrix((ax, e, ax.cross(e))).transposed()
                for i in range(m):
                    self.box(a0.lerp(a1, (i + 0.5) / m) - nn * 0.6, (width * 0.96, 2.2, 1.4), material, 0, R)

    def pulley(self, c, axis, r, width=10, material='alu_mach', teeth=None):
        c, ax = Vector(c), Vector(axis).normalized()
        teeth = teeth or max(12, int(r * 1.3))
        u = (Z if abs(ax.z) < 0.9 else X).cross(ax).normalized()
        w = ax.cross(u)
        if FINE:
            loop = []
            for i in range(teeth):
                for q, rr in ((0.0, r), (0.45, r), (0.55, r - 1.4), (0.92, r - 1.4)):
                    a = math.tau * (i + q) / teeth
                    loop.append((rr * math.cos(a), rr * math.sin(a)))
            self.plate(loop, [], width, material, frame(c, u, w), bevel=0)
        else:
            self.cyl(c - ax * width / 2, c + ax * width / 2, r, material, 12)
        for s in (-1, 1):
            self.lathe(c + ax * s * (width / 2) - ax * 0.8, ax, [(r + 1.8, 0), (r + 2.2, 0.5), (r + 2.2, 1.1), (r + 1.8, 1.6)], material, seg(28))
        self.lathe(c + ax * (width / 2), ax, [(7.5, 0), (7.5, 5), (6.8, 5.8), (4.2, 5.8)], material, seg(20), caps=False)

    def finish(self, sharp=38):
        bmesh.ops.scale(self.bm, vec=(0.001,) * 3, verts=self.bm.verts)
        self.pivot = self.pivot * 0.001
        return super().finish(sharp)


# ------------------------------------------------------------------ materials
# colour, metallic, roughness, clear coat, grain, how much edges wear, how much dust collects
LOOK = {
    'alu':       ('#BFC4C9', 1.0, 0.34, 0.0, 'brushed', 0.55, 0.30),
    'alu_mach':  ('#CDD2D7', 1.0, 0.24, 0.0, 'turned', 0.35, 0.22),
    'steel':     ('#8D949B', 1.0, 0.27, 0.0, 'turned', 0.40, 0.25),
    'ano_black': ('#101317', 0.75, 0.40, 0.0, 'plastic', 0.55, 0.42),
    'flare':     ('#F0520F', 0.62, 0.30, 0.75, 'plastic', 0.70, 0.20),
    'black':     ('#17191D', 0.0, 0.52, 0.0, 'plastic', 0.30, 0.42),
    'dark':      ('#07080A', 0.0, 0.70, 0.0, 'none', 0.0, 0.10),
    'rubber':    ('#1A1B1D', 0.0, 0.82, 0.0, 'rubber', 0.12, 0.70),
    'roller':    ('#24272B', 0.0, 0.66, 0.0, 'rubber', 0.20, 0.60),
    'belt':      ('#131416', 0.0, 0.72, 0.0, 'rubber', 0.10, 0.35),
    'compliant': ('#17764A', 0.0, 0.46, 0.0, 'rubber', 0.16, 0.60),
    'ball':      ('#F2B90F', 0.0, 0.48, 0.0, 'rubber', 0.05, 0.22),
    'cap':       ('#1B1D21', 0.0, 0.58, 0.0, 'plastic', 0.25, 0.45),
    'gold':      ('#C99B3B', 1.0, 0.30, 0.0, 'turned', 0.30, 0.20),
    'can':       ('#1B1E22', 0.55, 0.36, 0.3, 'plastic', 0.40, 0.30),
    'white':     ('#D9DBDC', 0.0, 0.50, 0.0, 'plastic', 0.05, 0.25),
    'shell':     ('#2A2F36', 0.0, 0.46, 0.0, 'plastic', 0.25, 0.32),
    'wire_red':  ('#A81B1F', 0.0, 0.46, 0.0, 'none', 0.0, 0.12),
    'wire_black':('#0E0F11', 0.0, 0.48, 0.0, 'none', 0.0, 0.12),
    'wire_blue': ('#1F4C9C', 0.0, 0.46, 0.0, 'none', 0.0, 0.12),
    'wire_white':('#C9CCCE', 0.0, 0.50, 0.0, 'none', 0.0, 0.15),
    # Mid grey: the website multiplies these by the colour somebody picked, and worn edges come out lighter.
    'paint':     ('#9A9A9A', 0.55, 0.36, 0.6, 'plastic', 0.70, 0.26),
    'trim':      ('#9A9A9A', 0.0, 0.44, 0.0, 'plastic', 0.45, 0.30),
    'sign':      ('#9A9A9A', 0.0, 0.40, 0.3, 'plastic', 0.25, 0.15),
    'strap':     ('#23262A', 0.0, 0.90, 0.0, 'rubber', 0.0, 0.40),
}
GLASS = {'clear': ('#E9F2F7', 0.16), 'smoke': ('#56616C', 0.40), 'edge': ('#CFE6F2', 0.75), 'lens': ('#0A0F18', 1.0)}
GLOW = {'led_team': ('#FFFFFF', 5.0), 'led_warm': ('#FFB27A', 7.0), 'led_green': ('#49F08B', 5.0), 'led_blue': ('#5AB4FF', 5.0), 'led_flare': ('#FF7A3C', 7.0)}


def node(nt, kind, inputs=(), **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    for k, v in dict(inputs).items():
        if isinstance(v, bpy.types.NodeSocket):
            nt.links.new(v, n.inputs[k])
        else:
            n.inputs[k].default_value = v
    return n


def math_(nt, op, a, b=0.0, clamp=False):
    return node(nt, 'ShaderNodeMath', {0: a, 1: b}, operation=op, use_clamp=clamp).outputs[0]


def mix(nt, f, a, b):
    n = nt.nodes.new('ShaderNodeMix')
    n.data_type = 'RGBA'
    ins = [s for s in n.inputs if s.enabled]
    for s, v in zip(ins, (f, a, b)):
        if isinstance(v, bpy.types.NodeSocket):
            nt.links.new(v, s)
        else:
            s.default_value = v
    return next(s for s in n.outputs if s.enabled)


def rich(name):
    """A detailed material. Its colour, roughness and metal sockets are kept for the texture bake."""
    if name in MATS:
        return MATS[name]
    if name not in LOOK and name not in GLASS and name not in GLOW:
        return BASIC(name)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    if name in GLOW:
        c, e = GLOW[name]
        b.inputs['Base Color'].default_value = (*lin(c), 1)
        b.inputs['Emission Color'].default_value = (*lin(c), 1)
        b.inputs['Emission Strength'].default_value = e
    elif name in GLASS:
        c, a = GLASS[name]
        b.inputs['Base Color'].default_value = (*lin(c), 1)
        b.inputs['Roughness'].default_value = 0.06
        if name == 'lens':
            b.inputs['Coat Weight'].default_value = 1
        else:
            b.inputs['Transmission Weight'].default_value = 1.0
            b.inputs['IOR'].default_value = 1.45
            b.inputs['Roughness'].default_value = 0.22 if name == 'edge' else 0.05
            # Straight-through light, so thin sheets do not go black in a few bounces.
            see = node(nt, 'ShaderNodeBsdfTransparent', {'Color': (*lin({'smoke': '#7E8A95', 'edge': '#D8ECF5'}.get(name, '#EEF5F8')), 1)})
            fr = node(nt, 'ShaderNodeFresnel', {'IOR': 1.5})
            shine = node(nt, 'ShaderNodeBsdfGlossy', {'Roughness': 0.04, 'Color': (1, 1, 1, 1)})
            uv = node(nt, 'ShaderNodeUVMap', uv_map='tile').outputs[0]
            scr = node(nt, 'ShaderNodeTexNoise', {'Vector': node(nt, 'ShaderNodeMapping', {'Vector': uv, 'Scale': (0.02, 1.6, 1), 'Rotation': (0, 0, 0.5)}).outputs[0], 'Scale': 1.0, 'Detail': 2.0}).outputs[0]
            scr = math_(nt, 'MULTIPLY', math_(nt, 'GREATER_THAN', scr, 0.70), 0.10)
            f = math_(nt, 'ADD', math_(nt, 'MULTIPLY', fr.outputs[0], 1.0), math_(nt, 'ADD', scr, 0.03), True)
            # A little haze, so a clear sheet can be seen; its cut edges gather light and glow.
            haze = node(nt, 'ShaderNodeBsdfTranslucent', {'Color': (0.75, 0.86, 0.93, 1)}) if name != 'edge' else node(nt, 'ShaderNodeEmission', {'Color': (0.62, 0.86, 1, 1), 'Strength': 0.55})
            body = node(nt, 'ShaderNodeMixShader', {0: {'clear': 0.09, 'smoke': 0.05, 'edge': 0.72, 'skin': 0.42}[name], 1: see.outputs[0], 2: haze.outputs[0]})
            mx = node(nt, 'ShaderNodeMixShader', {0: f, 1: body.outputs[0], 2: shine.outputs[0]})
            out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
            nt.links.new(mx.outputs[0], out.inputs[0])
            m.surface_render_method = 'BLENDED'
    else:
        hexv, metal, rough, coat, grain, wear, dust = LOOK[name]
        base = (*lin(hexv), 1)
        uv = node(nt, 'ShaderNodeUVMap', uv_map='tile').outputs[0]
        pos = node(nt, 'ShaderNodeTexCoord').outputs['Object']
        rand = node(nt, 'ShaderNodeObjectInfo').outputs['Random']
        cloud = node(nt, 'ShaderNodeTexNoise', {'Vector': pos, 'Scale': 26.0, 'Detail': 4.0, 'Roughness': 0.6}).outputs[0]
        speck = node(nt, 'ShaderNodeTexNoise', {'Vector': pos, 'Scale': 420.0, 'Detail': 3.0}).outputs[0]
        # Long fine scratches at two angles; only the peaks show.
        def scratch(angle, sx, sy, cut):
            q = node(nt, 'ShaderNodeMapping', {'Vector': uv, 'Scale': (sx, sy, 1), 'Rotation': (0, 0, angle)}).outputs[0]
            t = node(nt, 'ShaderNodeTexNoise', {'Vector': q, 'Scale': 1.0, 'Detail': 1.0}).outputs[0]
            return math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', t, cut, True), 6.0, True)
        marks = math_(nt, 'MAXIMUM', scratch(0.35, 0.03, 1.4, 0.70), scratch(-0.9, 0.04, 1.7, 0.72))
        # Edges: where a rounded normal leaves the true one.
        geo = node(nt, 'ShaderNodeNewGeometry')
        bev = node(nt, 'ShaderNodeBevel', {'Radius': 0.0024 if coat else 0.0013}, samples=6)
        dot = node(nt, 'ShaderNodeVectorMath', {0: bev.outputs[0], 1: geo.outputs['Normal']}, operation='DOT_PRODUCT').outputs['Value']
        edge = math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', 0.985, dot, True), 9.0, True)
        edge = math_(nt, 'MULTIPLY', edge, math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', cloud, 0.36, True), 5.0, True), True)
        worn = math_(nt, 'MAXIMUM', math_(nt, 'MULTIPLY', edge, wear), math_(nt, 'MULTIPLY', marks, wear * 0.75))
        # Dust: settles in corners, thinly on upward faces.
        ao = node(nt, 'ShaderNodeAmbientOcclusion', {'Distance': 0.014}, samples=8, only_local=False).outputs['AO']
        up = node(nt, 'ShaderNodeSeparateXYZ', {0: geo.outputs['Normal']}).outputs[2]
        dirt = math_(nt, 'ADD', math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', 1.0, ao, True), 0.9), math_(nt, 'MULTIPLY', math_(nt, 'MAXIMUM', up, 0.0), 0.16))
        dirt = math_(nt, 'MULTIPLY', math_(nt, 'MULTIPLY', dirt, math_(nt, 'ADD', cloud, 0.25)), dust, True)
        tint = tuple(min(1, c * 1.10 + 0.004) for c in base[:3]) + (1,)
        shade = tuple(c * 0.86 for c in base[:3]) + (1,)
        col = mix(nt, cloud, shade, tint)
        bare = (*lin('#D7DBDE'), 1) if metal > 0.5 else tuple(min(1, c * 2.2 + 0.03) for c in base[:3]) + (1,)
        col = mix(nt, worn, col, bare)
        col = mix(nt, dirt, col, (*lin('#8B8379'), 1))
        r = math_(nt, 'ADD', rough, math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', cloud, 0.5), 0.26))
        r = math_(nt, 'ADD', r, math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', speck, 0.5), 0.12))
        r = math_(nt, 'ADD', r, math_(nt, 'MULTIPLY', dirt, 0.6))
        r = math_(nt, 'SUBTRACT', r, math_(nt, 'MULTIPLY', edge, 0.08), True)
        me = math_(nt, 'MULTIPLY', math_(nt, 'ADD', metal, math_(nt, 'MULTIPLY', worn, 1.0 if metal > 0.5 else 0.0), True), math_(nt, 'SUBTRACT', 1.0, dirt, True), True)
        nt.links.new(col, b.inputs['Base Color'])
        nt.links.new(r, b.inputs['Roughness'])
        nt.links.new(me, b.inputs['Metallic'])
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.12
        bump = None
        if grain in ('brushed', 'turned'):
            q = node(nt, 'ShaderNodeMapping', {'Vector': uv, 'Scale': (0.05, 5.0, 1)}).outputs[0]
            bump = (node(nt, 'ShaderNodeTexNoise', {'Vector': q, 'Scale': 1.0, 'Detail': 3.0}).outputs[0], 0.10, 0.00012)
        elif grain == 'plastic':
            bump = (node(nt, 'ShaderNodeTexNoise', {'Vector': uv, 'Scale': 1.3, 'Detail': 2.0}).outputs[0], 0.16, 0.00016)
        elif grain == 'rubber':
            bump = (node(nt, 'ShaderNodeTexNoise', {'Vector': uv, 'Scale': 0.9, 'Detail': 4.0}).outputs[0], 0.35, 0.0003)
        if bump:
            bp = node(nt, 'ShaderNodeBump', {'Height': bump[0], 'Strength': bump[1], 'Distance': bump[2]})
            nt.links.new(bp.outputs[0], b.inputs['Normal'])
            if coat:
                nt.links.new(bp.outputs[0], b.inputs['Coat Normal'])
        for tag, s in (('color', col), ('rough', r), ('metal', me)):
            keep = node(nt, 'NodeReroute', {0: s})
            keep.label = tag
    m.use_backface_culling = name not in GLASS
    MATS[name] = m
    return m


BASIC = kit.mat
kit.mat = rich     # Part.finish() asks for materials by name


# ------------------------------------------------------------------ studio
def studio(exposure=0.0, floor='#30363F', wall=0.045, strength=1.25):
    """Soft boxes for Cycles pictures: a big warm key, a cool fill, an orange rim and a top strip."""
    sc = bpy.context.scene
    sc.world = bpy.data.worlds.new('studio')
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (wall, wall * 1.15, wall * 1.5, 1)
    for name, loc, size, power, col in (
            ('key', (-1.3, 1.25, 1.5), (0.9, 0.9), 62, (1, 0.93, 0.84)),
            ('fill', (1.7, 1.0, 0.7), (0.9, 1.4), 30, (0.62, 0.78, 1)),
            ('front', (-0.2, 2.2, 0.5), (1.8, 0.25), 16, (0.92, 0.96, 1)),
            ('rim', (1.0, -1.5, 0.9), (0.35, 1.1), 26, (1, 0.55, 0.30)),
            ('back', (-1.2, -1.5, 1.2), (0.3, 1.3), 34, (0.75, 0.87, 1)),
            ('top', (0, 0.1, 1.9), (1.6, 0.35), 26, (1, 1, 1))):
        l = bpy.data.lights.new(name, 'AREA')
        l.shape, l.size, l.size_y, l.energy, l.color = 'RECTANGLE', size[0], size[1], power * strength, col
        o = bpy.data.objects.new(name, l)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 0.16)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    sc.view_settings.view_transform = 'Khronos PBR Neutral'      # the site uses the same curve
    sc.view_settings.look = 'Medium High Contrast'
    sc.view_settings.exposure = exposure
    sc.cycles.transparent_max_bounces = 32
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.03
    g = bpy.data.materials.new('sweep')
    g.use_nodes = True
    b = next(n for n in g.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*lin(floor), 1)
    b.inputs['Roughness'].default_value = 0.42
    me = bpy.data.meshes.new('sweep')
    me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(g)
    o = bpy.data.objects.new('sweep', me)
    sc.collection.objects.link(o)
    return o


def tri_count(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == 'MESH')
