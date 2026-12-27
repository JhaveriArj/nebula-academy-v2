"""The two practice fields in detail: field-biobuzz.glb and field-plain.glb, their floor pictures,
and balls.glb. Millimetres; the centre of the field at the top of the tiles is the origin.

Sizes were measured from the official field CAD, which is not in this repo; the shapes here are our
own. Positions come from content/season/biobuzz.json, the same file the simulator reads."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
from bake import atlas, export, use_atlas, cweb
import numpy as np

F = FACTS['field']
MID = F['sizeCm'] / 2
at = lambda x, y: ((x - MID) * 10, (y - MID) * 10)      # simulator cm to scene mm
INSIDE = (F['insideCm']['hi'] - F['insideCm']['lo']) * 5  # half, mm
TILE = 596.9
HIVE_X, PIVOT_Z = F['hive']['betweenHivesCm'] * 5, F['hive']['pivotHeightCm'] * 10

LOOK.update({
    'rail':     ('#15171A', 0.0, 0.50, 0.0, 'plastic', 0.35, 0.40),
    'hoop_red': ('#C8170F', 0.0, 0.40, 0.25, 'plastic', 0.22, 0.14),
    'hoop_blue':('#1140C9', 0.0, 0.40, 0.25, 'plastic', 0.22, 0.14),
    'stem':     ('#2F7D1E', 0.0, 0.42, 0.10, 'plastic', 0.10, 0.22),
    'petal':    ('#F08A2C', 0.0, 0.44, 0.10, 'plastic', 0.10, 0.18),
    'panel':    ('#DDE1E4', 0.0, 0.42, 0.0, 'plastic', 0.06, 0.18),
    'tag':      ('#0A0A0B', 0.0, 0.60, 0.0, 'none', 0.0, 0.05),
    'pollen':   ('#F6BE12', 0.0, 0.42, 0.0, 'plastic', 0.05, 0.12),
    'nectar':   ('#F2F2F2', 0.0, 0.42, 0.0, 'plastic', 0.05, 0.12),
})
GLASS['skin'] = ('#EEF3F6', 0.30)


# ------------------------------------------------------------------ floor picture
def floor_picture(kind, size=None):
    """Foam tiles seen from straight above, with their jigsaw edges, scuffs and tape."""
    size = size or (4096 if kind == 'biobuzz' else 2048)      # the arena is seen from closer than the lessons are
    rng = np.random.default_rng(11)
    half = 1828.8
    c = (np.arange(size) + 0.5) / size * 2 * half - half
    x, y = np.meshgrid(c, c)            # y runs up the picture, as Blender stores it
    fx, fy = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.fftfreq(size) * size)
    r = np.hypot(fx, fy)

    def noise_(lo, hi):
        a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * np.exp(-((r - (lo + hi) / 2) / ((hi - lo) / 2)) ** 2)).real
        return a / a.std()
    cloud, blotch, grain_ = noise_(0, 5), noise_(6, 40), noise_(380, 900)
    crumb, streak = noise_(700, 1900), noise_(60, 260)
    base = np.array(lin('#585C61'))
    tone = 1 + 0.028 * cloud + 0.030 * blotch + 0.045 * grain_ + 0.075 * crumb + 0.03 * streak
    # Dust and lint from a whole day of matches, and small nicks in the foam.
    tone += 0.55 * np.clip(crumb * 0.7 + grain_ * 0.5 - 2.35, 0, 1) - 0.35 * np.clip(-crumb * 0.7 - grain_ * 0.5 - 2.2, 0, 1)
    col = np.repeat(base[None, None, :], size, 0).repeat(size, 1)
    tx, ty = np.floor(x / TILE).astype(int), np.floor(y / TILE).astype(int)
    lot = rng.uniform(0.93, 1.07, (12, 12))       # no two foam tiles are quite the same grey
    tone *= lot[ty + 5, tx + 5]
    if kind == 'plain':
        for (cx, cy), h in (((0, 5), '#2350B8'), ((5, 5), '#B9331F'), ((5, 0), '#D9A02E')):
            m = (tx + 3 == cx) & (ty + 3 == cy)
            col[m] = lin(h)
    # rubbed arcs and streaks from wheels
    for _ in range(150):
        cx, cy, R, a0, wd = rng.uniform(-1700, 1700), rng.uniform(-1700, 1700), rng.uniform(140, 900), rng.uniform(-3, 3), rng.uniform(5, 17)
        lo = lambda q: max(0, int((q - R - 70 + half) / (2 * half) * size))
        hi = lambda q: min(size, int((q + R + 70 + half) / (2 * half) * size))
        w = np.s_[lo(cy):hi(cy), lo(cx):hi(cx)]
        X, Y = x[w], y[w]
        d = np.abs(np.hypot(X - cx, Y - cy) - R)
        an = np.abs((np.arctan2(Y - cy, X - cx) - a0 + np.pi) % (2 * np.pi) - np.pi)
        tone[w] *= 1 - rng.uniform(-0.07, 0.15) * np.exp(-(d / wd) ** 2) * np.exp(-(an / rng.uniform(0.15, 0.5)) ** 4) * (0.6 + 0.4 * np.clip(grain_[w] + streak[w] * 0.5, -1, 1))
    wave = lambda q: np.clip(np.sin(2 * np.pi * q / 59.69) * 4, -1, 1) * 7.5
    seam = np.zeros_like(x)
    for d, along in ((x, y), (y, x)):
        k = np.round(d / TILE)
        w = wave(along)
        gap = np.abs(d - k * TILE - w)
        # the short sides of each tooth
        steep = np.abs(np.gradient(w, axis=0 if along is y else 1)) > 0.8
        line = np.exp(-(gap / 1.5) ** 2)
        line = np.maximum(line, (steep & (np.abs(d - k * TILE) < 8.5)) * 0.9)
        line *= np.abs(k) < 3
        seam = np.maximum(seam, line)
    tone *= 1 - 0.62 * seam
    rough = 0.90 + 0.03 * grain_ + 0.02 * blotch
    if kind == 'biobuzz':
        def strip(x0, y0, x1, y1, h):
            soft = 0.8
            m = np.clip((x - x0) / soft, 0, 1) * np.clip((x1 - x) / soft, 0, 1) * np.clip((y - y0) / soft, 0, 1) * np.clip((y1 - y) / soft, 0, 1)
            wear_ = np.clip(1.15 - 0.22 * np.clip(blotch - 1.1, 0, 2) - 0.2 * np.clip(grain_ - 1.4, 0, 1), 0.3, 1)
            m = (m * wear_)[..., None]
            col[:] = col * (1 - m) + np.array(lin(h)) * m
            tone[:] = tone * (1 - m[..., 0] * 0.8) + m[..., 0] * 0.8
            rough[:] = rough * (1 - m[..., 0]) + 0.62 * m[..., 0]
        W = 25.4
        for side_, h in (('red', '#D0211A'), ('blue', '#1B4FD6')):
            z = F['loadingZones'][side_]
            (x0, y0), (x1, y1) = at(z['x0'], z['y0']), at(z['x1'], z['y1'])
            strip(x0, y0, x1, y0 + W, h); strip(x0, y1 - W, x1, y1, h)
            strip(*((x1 - W, y0, x1, y1) if side_ == 'red' else (x0, y0, x0 + W, y1)), h)
            g = F['gardens'][side_]
            (x0, y0), (x1, y1) = at(g['x0'], g['y0']), at(g['x1'], g['y1'])
            strip(x0, y0, x1, y1, h)
    # shade under the walls and the frame's feet
    near = np.minimum(INSIDE - np.abs(x), INSIDE - np.abs(y))
    tone *= 1 - 0.45 * np.exp(-np.clip(near, 0, None) / 28)
    if kind == 'biobuzz':
        d = np.maximum(np.abs(np.abs(x) - 603) - 25, np.abs(y) - 495)
        tone *= 1 - 0.5 * np.exp(-np.clip(d, 0, None) / 16)
    out = np.clip(col * tone[..., None], 0, 1)
    for tag, a, space in (('color', out, 'sRGB'), ('orm', np.stack([np.ones_like(x), np.clip(rough, 0, 1), np.zeros_like(x)], -1), 'Non-Color')):
        if tag == 'orm':
            continue          # one roughness is enough for foam; the grain map does the rest
        a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(np.maximum(a, 1e-6), 1 / 2.4) - 0.055)
        px = np.ones((size, size, 4), 'f4')
        px[..., :3] = a
        im = bpy.data.images.new(f'floor-{kind}', size, size, alpha=False)
        im.pixels.foreach_set(px.ravel())
        png = path('art/renders', f'floor-{kind}.png')
        im.filepath_raw, im.file_format = png, 'PNG'
        im.save()
        im.update()
        cweb(png, path('public/3d', f'floor-{kind}.webp'), 62)
    return im


def floor(kind):
    m = bpy.data.materials.new('floor')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = floor_picture(kind)
    nt.links.new(t.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.9
    MATS['floor'] = m
    p = Forge('floor')
    h = 1828.8
    p.mesh([(-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0)], [(0, 1, 2, 3)], 'floor', sheet=[((0, 0), (1, 0), (1, 1), (0, 1))])
    ob = p.finish()
    ob.data.uv_layers['atlas'].active = True
    ob.data.uv_layers['atlas'].active_render = True
    return ob


# ------------------------------------------------------------------ walls
def walls(p):
    H = 276
    for turn in range(4):
        R = Matrix.Rotation(math.pi / 2 * turn, 4, 'Z')
        p.m = R
        y = INSIDE + 13
        for i in (-1, 0, 1):
            x = i * 1189
            p.box((x, INSIDE + 1.6, 140), (1185, 3, H), 'clear', 0)
            for z in (281, 0):
                p.box((x, y, z), (1185, 27, 30), 'rail', 2.2)
                p.box((x, y - 14.2, z + (-9 if z else 9)), (1185, 2, 6), 'rail', 0.6)
                for q in (-540, -180, 180, 540):
                    p.screw((x + q, y - 13.6, z + 4), -Y, 3.4, 2)
        for x in (-594, 594):          # plates that join the panels
            for z in (287, -7):
                p.box((x, y, z + 9.6), (254, 19, 2.4), 'steel', 0.6)
                for q in (-100, -40, 40, 100):
                    p.screw((x + q, y, z + 10.8), Z, 4, 2.4)
            p.box((x, INSIDE + 3, 140), (26, 5, 250), 'edge', 0)
        # corner hinge
        p.box((-INSIDE - 13, INSIDE + 13, 140), (27, 27, 312), 'rail', 3)
        for z in (30, 140, 250):
            p.screw((-INSIDE + 1, INSIDE + 13, z), X, 4)
    p.m = Matrix()


# ------------------------------------------------------------------ flower
HEX = [(-74, 3), (-53, -58), (54, -58), (74, 3), (53, 58), (-54, 58)]


def flower(p, x, y, face):
    """`face` turns it so its back is against the wall."""
    p.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(face), 4, 'Z')
    n = seg(40)
    flat = lambda z: frame((0, 0, z), X, Y)
    p.plate(soften(HEX, 14), [circle(0, 0, 38.5, n)], 10, 'rail', flat(5), 1.5)
    p.lathe((0, 0, 2), Z, [(27, 0), (38, 0), (38, 9), (36, 9.6), (29, 9.6), (27, 9)], 'panel', n, caps=False)
    ring = [circle(0, 0, 43, n)] + [circle(sx * 44, sy * 44, 6, 8) for sx in (-1, 1) for sy in (-1, 1)]
    p.plate(soften(HEX, 14), ring[:1], 12, 'rail', flat(120), 1.5)
    p.plate(soften(HEX, 14), [circle(0, 0, 50.4, n)], 11, 'petal', flat(538), 2)
    for sx in (-1, 1):
        for sy in (-1, 1):
            c = Vector((sx * 44, sy * 44, 0))
            p.cyl(c + Z * 104, c + Z * 540, 13.4, 'stem', seg(28))
            p.lathe(c + Z * 99, Z, [(12, 0), (17.6, 1), (17.6, 33), (16.4, 34.4), (13.4, 34.4)], 'rail', seg(28), caps=False)
            p.lathe(c + Z * 510, Z, [(13.4, 0), (16.6, 0), (17.8, 1.2), (17.8, 33), (16, 35), (0.1, 35.6)], 'petal', seg(28), caps=False)
            out = Vector((sx, sy, 0)).normalized()
            p.screw(c + Z * 524 + out * 17.4, out, 3.6, 2.6)
            p.screw(c + Z * 118 + out * 17.2, out, 3.6, 2.6)
    for sx in (-1, 1):       # posts at the back, and the hook over the wall
        p.cyl((sx * 32, 47, 9), (sx * 32, 47, 106), 15, 'panel', seg(20), 1)
        p.cyl((sx * 62, 50, 540), (sx * 62, 50, 572), 3, 'steel', 8)
    arc = [(66 * math.cos(math.radians(a)), 14 + 48 * math.sin(math.radians(a)), 572) for a in range(20, 161, 14 if FINE else 28)]
    p.tube(arc, 3.4, 'rail', 7)
    p.box((0, 62, 296), (168, 70, 10), 'rail', 2)
    p.lathe((-70, 78, 301), Z, [(6, 0), (6, 10), (4, 12)], 'steel', 12)
    p.m = Matrix()


# ------------------------------------------------------------------ hive
def house(d=0.0):
    """The CELL's outline from the front: flat floor, straight sides, pointed roof. Inset by d."""
    base = [(-258, -36), (258, -36), (262, 160), (0, 322), (-262, 160)]
    return offset(base, d) if d else base


def cell(p, z0, z1, colour):
    """One CELL lying along Y from its closed end z0 to its open end z1."""
    hoop = 'hoop_' + colour
    d = 1 if z1 > z0 else -1
    # frame(): local x = scene X, local y = scene Z, so local z = -Y
    fr = lambda y: frame((0, y, 0), X, Z)
    r = 22
    out = lambda k: soften(house(k), r, 5)
    for y, face in ((z1 - d * 4, True), (z0 + d * 4, False)):
        lip = list(out(-10))
        p.plate(lip, [out(11)] if face else [out(9)], 8, hoop, fr(y), 1.6)
    # bands round the skin with castle-like tabs
    for y, w, way in ((z1 - d * 8, 24, -d), (z0 + d * 8, 24, d)):
        lp = out(-3.5)
        n = len(lp)
        dist, acc = [0.0], 0.0
        for a, b in zip(lp, lp[1:] + lp[:1]):
            acc += math.dist(a, b)
            dist.append(acc)
        inner = out(0.6)
        v = [(q[0], y + way * h, q[1]) for h in (0, w) for q in lp] + [(q[0], y + way * h, q[1]) for h in (0, w) for q in inner]
        f = []
        for i in range(n):
            j = (i + 1) % n
            f += [(i, j, n + j, n + i), (n + i, n + j, 3 * n + j, 3 * n + i), (2 * n + j, 2 * n + i, 3 * n + i, 3 * n + j)]
        vs, fs = p.mesh(v, f, hoop)
        bmesh.ops.recalc_face_normals(p.bm, faces=fs)
        for i in range(n):         # tabs along the straight parts
            a, b = Vector(lp[i]).to_2d(), Vector(lp[(i + 1) % n]).to_2d()
            L = (b - a).length
            if L < 60:
                continue
            u = (b - a).normalized()
            k = int(L // 52)
            for t in range(k):
                c = a + u * (L * (t + 0.5) / k)
                nn = Vector((u.y, -u.x))
                m = Matrix(((u.x, 0, nn.x), (0, 1, 0), (u.y, 0, nn.y)))
                p.box((c.x + nn.x * 0.4, y + way * (w + 8), c.y + nn.y * 0.4), (26, 18, 4), hoop, 1.2, m)
                if FINE or t % 2 == 0:
                    p.screw((c.x + nn.x * 2.4, y + way * (w + 9), c.y + nn.y * 2.4), (nn.x, 0, nn.y), 3.2, 2)
    # see-through skins: floor, sides and roof, and the closed end
    sk = soften(house(0.8), r, 5)
    n = len(sk)
    a, b = z0 + d * 4, z1 - d * 5
    v = [(q[0], y, q[1]) for y in (a, b) for q in sk]
    p.mesh(v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], 'skin', grain=Y)
    p.mesh([(q[0], a, q[1]) for q in sk], [tuple(range(n))], 'skin', grain=X)
    # clamp bars along the shoulders, and the tag plate underneath
    for s in (-1, 1):
        p.cyl((s * 246, z0, 159), (s * 246, z1 - d * 6, 159), 4.6, 'alu', 6)
    p.box((0, (z0 + z1) / 2, -39.5), (432, 127, 2), 'panel', 0)
    for i in range(4):
        q = (-162 + i * 108, (z0 + z1) / 2, -41)
        p.box(q, (84, 84, 1), 'tag', 0)
        p.box((q[0], q[1], -41.8), (52, 52, 0.8), 'panel', 0)
        for (dx, dy) in ((-13, 13), (13, 0), (0, -13), (-13, -13)):
            p.box((q[0] + dx, q[1] + dy * (1 if i % 2 else -1), -42.4), (13, 13, 0.8), 'tag', 0)
    # the handle that joins the hoop to the tube
    for y in (z1 - d * 4, z0 + d * 4):
        p.plate(soften([(-104, -46), (-20, -74), (20, -74), (104, -46), (90, -30), (-90, -30)], [10, 8, 8, 10, 4, 4]), [], 14, hoop, fr(y), 1.6)
    p.box((0, z1 + d * 1, -52), (34, 3, 22), 'tag', 1)


def hive(colour, x):
    L = F['hive']['lengthCm'] * 5
    D = F['hive']['cell']['depthCm'] * 10
    p = Forge('hive_' + colour, (x, 0, PIVOT_Z))
    p.m = Matrix.Translation((x, 0, PIVOT_Z))
    cell(p, -(L - D), -L, colour)
    cell(p, L - D, L, colour)
    p.box((0, 0, -56), (25.4, 2 * L - 4, 25.4), 'alu', 1.4)
    for s in (-1, 1):          # the pivot plates
        out = [(-175, -69), (175, -69), (175, -44), (60, -40), (34, 12), (18, 23), (-18, 23), (-34, 12), (-60, -40), (-175, -44)]
        hs = [circle(q, -56, 3.4, 8) for q in (-160, -130, -100, -70, 70, 100, 130, 160)] + [circle(0, 0, 11, seg(20))]
        p.plate(soften(out, [6, 6, 6, 18, 10, 10, 10, 10, 18, 6]), hs, 2.4, 'alu_mach', side_(s * 14), 0.4)
        p.bearing((s * 15.2, 0, 0), X * s, 11, 4, 6)
        for q in (-145, -85, 85, 145):
            p.screw((s * 15.2, q, -56), X * s, 4, 3)
    p.cyl((-14, 60, -34), (-14, 110, -44), 6, 'black', seg(14), 0.6)
    p.m = Matrix()
    return p.finish(44)


side_ = lambda x: frame((x, 0, 0), Y, Z)


def hive_frame(p):
    top = 1053
    p.box((0, 0, top), (616, 25.4, 25.4), 'alu', 1.4)
    fx, fy = F['hive']['frameWidthCm'] * 5 - 25, F['hive']['frameDepthCm'] * 5
    for sx in (-1, 1):
        a = Vector((sx * 312, 0, 1046))
        for sy in (-1, 1):
            b = Vector((sx * 602, sy * 462, 34))
            d = (b - a).normalized()
            u = X.cross(d).normalized()
            R = Matrix((u, d.cross(u), d)).transposed()
            a1 = a + Vector((sx * 6, sy * 16, 0))
            p.box((a1 + b) / 2, (25.4, 25.4, (b - a1).length), 'alu', 1.4, R)
            p.box(b + Vector((0, 0, -6)), (47, 58, 52), 'rail', 5)
            p.screw(b + Vector((sx * 23.5, 0, 0)), X * sx, 5, 3.4)
            p.screw(b + Vector((sx * 23.5, 0, -18)), X * sx, 5, 3.4)
        # bent metal foot bar
        p.box((sx * 603, 0, 2), (50, 2 * fy, 3), 'alu', 0.8)
        p.box((sx * 626, 0, 28), (3, 2 * fy - 6, 54), 'alu', 0.8)
        for q in (-420, -210, 0, 210, 420):
            p.screw((sx * 596, q, 3.6), Z, 5, 3)
        # the black top corner that carries the pivot
        p.plate(soften([(-39, 1003), (39, 1003), (32, 1066), (20, 1123), (-20, 1123), (-32, 1066)], 8), [circle(0, PIVOT_Z, 5, 10)], 30, 'rail', side_(sx * 294), 2)
        p.box((sx * 312, 0, 1040), (74, 66, 44), 'rail', 5)
        p.screw((sx * 349, 0, 1048), X * sx, 5, 3.4)
        p.cyl((sx * 276, 0, PIVOT_Z), (sx * (HIVE_X + 34), 0, PIVOT_Z), 4, 'steel', seg(14))
        p.nut((sx * (HIVE_X + 26), 0, PIVOT_Z), X * sx, 7, 6)
    # white panels under the bar
    for sy in (-1, 1):
        out = [(-383, -75), (383, -75), (339, 74), (-339, 74)]
        c = Vector((0, sy * 74, 941))
        up = Vector((0, -sy * 0.44, 1)).normalized()
        p.plate(soften(out, 10), [], 3.2, 'panel', frame(c, X, up), 0.6)
        for q in (-320, 320):
            p.screw(c + X * q + up * 60 + Vector((0, sy * 2, 0)), (0, sy, 0.4), 4.4, 3)


# ------------------------------------------------------------------ balls
def ball(name, r, material, holes):
    """A hollow plastic ball with real round holes."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=r / 1000)
    o = bpy.context.object
    sol = o.modifiers.new('s', 'SOLIDIFY')
    sol.thickness, sol.offset = 0.0022, -1
    pts = []
    for i in range(holes):
        z = 1 - 2 * (i + 0.5) / holes
        t = math.pi * (1 + math.sqrt(5)) * i
        pts.append(Vector((math.cos(t) * math.sqrt(1 - z * z), math.sin(t) * math.sqrt(1 - z * z), z)))
    bm = bmesh.new()
    for q in pts:
        m = q.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        m.translation = q * r / 1000
        bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=r * 0.155 / 1000, radius2=r * 0.155 / 1000, depth=r * 0.5 / 1000, matrix=m)
    me = bpy.data.meshes.new('cut')
    bm.to_mesh(me)
    cut = bpy.data.objects.new('cut', me)
    bpy.context.scene.collection.objects.link(cut)
    md = o.modifiers.new('b', 'BOOLEAN')
    md.object, md.operation, md.solver = cut, 'DIFFERENCE', 'EXACT'
    apply_mods(o)
    bpy.data.objects.remove(cut)
    p = Forge(name)
    vs = [v.co * 1000 for v in o.data.vertices]
    p.mesh(vs, [tuple(q.vertices) for q in o.data.polygons], material)
    bpy.data.objects.remove(o)
    return p.finish(35)


def build(kind):
    p = Forge('field')
    walls(p)
    out = []
    if kind == 'biobuzz':
        hive_frame(p)
        for f, face in zip(F['flowers'], (90, 180, -90, 0)):
            flower(p, *at(f['x'], f['y']), face)
        out = [hive('red', -HIVE_X), hive('blue', HIVE_X)]
    return [p.finish(44)] + out + [floor(kind)]


def tilt(red, blue):
    for n, a in (('hive_red', red), ('hive_blue', blue)):
        bpy.data.objects[n].rotation_euler = (math.radians(a), 0, 0)


VIEWS = {'wide': ((-3.4, -4.4, 2.7), (0, 0.1, 0.35), 34), 'hive': ((-1.9, -2.3, 1.75), (0, 0, 1.08), 36), 'flower': ((-0.75, 0.75, 0.75), (-0.594, 1.73, 0.27), 34)}

if __name__ == '__main__':
    kinds = [k for k in ('biobuzz', 'plain') if k in ONLY] or ['biobuzz', 'plain']
    if 'balls' in ONLY:
        reset()
        bs = [ball('pollen', FACTS['pieces']['pollen']['diameterCm'] * 5, 'pollen', 26), ball('nectar', FACTS['pieces']['nectar']['diameterCm'] * 5, 'nectar', 26)]
        for b in bs:
            print('triangles', b.name, tri_count([b]))
        atlas(bs, 'balls', 512, set())
        export('balls', bs)
        kinds = []
    for kind in kinds:
        reset()
        parts = build(kind)
        print('triangles', tri_count(parts))
        solid_parts = parts[:-1]
        if kind == 'biobuzz':
            tilt(-30, 30)       # as the match starts, so the shading fits
        if '--floor' in sys.argv:
            floor_picture(sys.argv[sys.argv.index('--floor') + 1])
            sys.exit()
        if '--bake' in sys.argv:
            im = atlas(solid_parts, 'field-' + kind, 2048, {'field'}, 86)
            tilt(0, 0) if kind == 'biobuzz' else None
            export('field-' + kind, parts)
            use_atlas(solid_parts, im)
        if kind == 'biobuzz':
            tilt(-30, 30)
        if '--top' in sys.argv:      # straight-down pictures for the flat field; the HIVES are separate, so they can tip
            film(sun=3.0, fill=0.8, sky=(0.30, 0.33, 0.37), exposure=0.15)
            by = {o.name: o for o in parts}
            hives = [o for o in parts if o.name.startswith('hive')]
            cam, wide = (0, 0, 8), F['sizeCm'] / 100
            for o in hives:
                o.hide_render = True
            shoot('top-field-' + kind, (1200, 1200), cam, ortho=wide, samples=64)
            webp('top-field-' + kind, q=82)
            for o in parts:
                o.hide_render = True
            for o in hives:
                o.hide_render = False
                for which, a_ in (('audience', -30), ('far', 30)):
                    tilt(a_, a_)
                    shoot(f"top-hive-{o.name[5:]}-{which}", (1200, 1200), cam, ortho=wide, samples=48, transparent=True)
                    webp(f"top-hive-{o.name[5:]}-{which}", q=84)
                o.hide_render = True
            for o in parts:
                o.hide_render = False
            tilt(-30, 30) if hives else None
        if '--shots' in sys.argv:
            studio(strength=9, floor='#23272D')
            for l in bpy.context.scene.objects:
                if l.type == 'LIGHT':
                    l.location *= 3.2
                    l.data.size *= 2.2
                    l.data.size_y *= 2.2
            bpy.data.objects['sweep'].location.z = -0.02
            for n, (cam, look, fov) in VIEWS.items():
                if kind == 'biobuzz' or n == 'wide':
                    shoot(f'field2-{kind}-{n}', (1100, 800), cam, look, fov, samples=48)
        if '--blend' in sys.argv:
            save_blend('field-' + kind)
