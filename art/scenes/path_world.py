"""path-world.glb: the home view and the ten stops, one continuous place.
The flight runs along +Y: out of a hangar, over a small moon, up to a station. Every subject
stands on the +X side of the flight line and faces it, so the camera line never meets a wall.
Metres, Z up."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import kit

# Round things here were drawn with few sides when every byte counted. The packer halves that cost,
# so give them twice as many.
for _name, _at in (('lathe', 4), ('cyl', 4), ('disc', 4)):
    def _finer(old, at):
        def f(self, *a, **k):
            a = list(a)
            if len(a) > at:
                a[at] = int(a[at] * 1.8) if a[at] > 8 else a[at] + 4
            elif 'seg' in k:
                k['seg'] = int(k['seg'] * 1.8)
            return old(self, *a, **k)
        return f
    setattr(Part, _name, _finer(getattr(Part, _name), _at))

SUN = Vector((0.66, -0.26, -0.70)).normalized()
VFOV = 40
S = Vector((20, 106, 27))          # the near end of the station's promenade, on the flight line
PLACES, CLEAR, PLACED = {}, {}, {}


def rise(y):
    t = max(0, min(1, (y - 36) / 50))
    return 4.2 * t * t * (3 - 2 * t)


# place n: where its subject stands, then camera and look relative to that
STOPS = {
    1: ((5.2, 13, 0), (-4.9, -3.6, 1.75), (-0.9, 1.35, 1.0)),
    2: ((4.4, 27, 0), (-3.4, -4.6, 1.9), (-0.6, 4.2, 1.55)),
    3: ((4.4, 43, None), (-2.35, -1.75, 1.68), (-0.1, 0.55, 1.17)),
    4: ((4.6, 57, None), (-5.2, -4.0, 1.9), (-0.9, 1.5, 1.05)),
    5: ((4.2, 71, None), (-3.6, -2.5, 1.65), (-0.3, 0.95, 1.18)),
    6: ((4.0, 85, None), (-3.5, -3.1, 1.75), (0.4, 1.25, 1.0)),
    7: ((S.x + 5.0, S.y + 3, S.z), (-4.3, -1.7, 1.7), (0.4, 0.95, 1.2)),
    8: ((S.x + 3.6, S.y + 13, S.z), (-2.3, -1.15, 1.62), (0.0, 0.42, 1.12)),
    9: ((S.x + 4.6, S.y + 21.6, S.z), (-3.6, -2.3, 1.6), (-0.2, 0.95, 1.25)),
    10: ((S.x + 25, S.y + 45.5, S.z + 7.5), (-5.4, -4.4, 2.9), (-0.75, 1.0, 0.55)),
}
CAM0, LOOK0 = Vector((0, -2.6, 0.95)), Vector((0.0, 6, 1.20))
ROBOT, MASCOT = Vector((1.12, 0.02, 0.44)), Vector((0.40, 1.15, 0.0))


def base(n):
    x, y, z = STOPS[n][0]
    return Vector((x, y, rise(y) if z is None else z))


def place(n):
    name = f'place_{n:02d}' if isinstance(n, int) else n
    if name not in PLACES:
        PLACES[name], CLEAR[name] = Part(name), Part(name + '_clear')
        if isinstance(n, int):
            PLACES[name].m = CLEAR[name].m = Matrix.Translation(base(n))
    return PLACES[name], CLEAR[name]


def facing(o):
    """A drawing plane that faces the flight line: local x is the viewer's right."""
    return frame(o, -Y, Z)


def ring(r, n=20):
    return [(r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n)) for i in range(n)]


def rail(p, a, b, h=1.0, post=1.6, r=0.022, material='alu'):
    a, b = Vector(a), Vector(b)
    n = max(1, round((b - a).length / post))
    for i in range(n + 1):
        q = a.lerp(b, i / n)
        p.cyl(q, q + Z * h, r, material, 6)
    for k in (h, h * 0.52):
        p.cyl(a + Z * k, b + Z * k, r, material, 6)


def truss(p, a, b, w=0.5, bays=6, r=0.035, material='alu_dark'):
    """A square lattice beam."""
    a, b = Vector(a), Vector(b)
    t = (b - a).normalized()
    u = (Z if abs(t.z) < 0.9 else X).cross(t).normalized()
    v = t.cross(u)
    c = [(u * sx + v * sy) * w / 2 for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    def strut(m, n, r):
        d = n - m
        p.lathe(m, d, [(r, 0), (r, d.length)], material, 5, False)
    for k in c:
        strut(a + k, b + k, r)
    for i in range(bays):
        q0, q1 = a.lerp(b, i / bays), a.lerp(b, (i + 1) / bays)
        for j in range(4):
            e, f = c[j], c[(j + 1) % 4]
            strut(q0 + e, q0 + f, r * 0.6)
            strut(q0 + (f if i % 2 else e), q1 + (e if i % 2 else f), r * 0.6)


def plates(p, x0, x1, y0, y1, z, nx, ny, material='deck', gap=0.015, t=0.08):
    """Deck plates with real gaps, so the floor has scale."""
    dx, dy = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            p.box((x0 + dx * (i + .5), y0 + dy * (j + .5), z - t / 2), (dx - gap, dy - gap, t), material, 0.012)


def lamp_bar(p, c, size, material='lamp', housing='shadow', down=True):
    """A lamp in a housing: the glowing face looks down, or towards the flight line."""
    x, y, z = c
    p.box(c, size, housing, 0.01)
    if down:
        p.box((x, y, z - size[2] / 2 - 0.004), (size[0] * 0.8, size[1] * 0.94, 0.012), material, 0)
    else:
        p.box((x - size[0] / 2 - 0.004, y, z), (0.012, size[1] * 0.92, size[2] * 0.7), material, 0)


def ground_lamp(p, c):
    x, y, z = c
    p.cyl((x, y, z - 0.1), (x, y, z + 0.16), 0.05, 'shadow', 8)
    p.cyl((x, y, z + 0.16), (x, y, z + 0.21), 0.062, 'lamp_warm', 8)
    p.cyl((x, y, z + 0.21), (x, y, z + 0.235), 0.075, 'alu_dark', 8)


def crate(p, c, size, material='hull', stripe='flare'):
    x, y, z = c
    a, b, h = size
    p.box((x, y, z + h / 2), size, material, 0.02)
    p.box((x, y, z + h * 0.5), (a + 0.012, b * 0.18, h * 0.92), 'hull_dark', 0)
    if stripe:
        p.box((x - a / 2 - 0.004, y - b * 0.3, z + h * 0.72), (0.008, b * 0.16, h * 0.18), stripe, 0)


# ---------------------------------------------------------------- the moon
CRATERS = [(-22, 40, 9), (-34, 78, 14), (26, 52, 8), (38, 20, 12), (-15, 12, 4.2), (-9, 62, 3.6), (16, 32, 4.5),
           (-60, 30, 18), (62, 84, 20), (-16, 96, 6), (13, 96, 4), (-7.5, 33, 2.2), (10.5, 64, 2.6)]


def height(x, y):
    d = max(0, abs(x - 2.6) - 7.5, y - 100)
    far = 1 - math.exp(-d / 26)
    q = Vector((x, y, 0))
    z = rise(y)
    z += far * (11.0 * (noise.noise(q * 0.021 + Vector((3, 9, 1))) + 0.18) + 2.2 * noise.noise(q * 0.06))
    z += (0.06 + 0.35 * far) * noise.noise(q * 0.33) + 0.03 * noise.noise(q * 1.1)
    for cx, cy, r in CRATERS:
        k = math.hypot(x - cx, y - cy) / r
        if k < 1.7:
            z += r * 0.13 * (-(1 - k * k) if k < 1 else 0) + r * 0.05 * math.exp(-((k - 1.02) / 0.2) ** 2)
    if y < 6 and abs(x) < 14:      # the apron is graded flat
        t = min(1, max(0, (y - 2.5) / 3.5))
        z = z * t - 0.05 * (1 - t)
    return z


def axis_steps(lo, mid0, mid1, hi, near, grow):
    v = [mid0]
    while v[-1] < mid1:
        v.append(v[-1] + near)
    s = near
    while v[-1] < hi:
        s *= grow
        v.append(v[-1] + s)
    s = near
    while v[0] > lo:
        s *= grow
        v.insert(0, v[0] - s)
    return v


def rock(p, c, r, seed):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4 if r > 0.9 else 3 if r > 0.14 else 2, radius=1)
    o = Vector((seed * 1.7, seed * 0.9, 0))
    v = []
    for q in bm.verts:
        k = 1 + 0.55 * noise.noise(q.co * 1.1 + o) + 0.42 * noise.noise(q.co * 2.4 + o) + 0.16 * noise.noise(q.co * 6 + o)
        v.append(Vector(c) + Vector((q.co.x * k, q.co.y * k * 0.85, q.co.z * k * 0.62)) * r)
    f = [tuple(q.index for q in fc.verts) for fc in bm.faces]
    bm.free()
    p.mesh(v, f, 'rock')


def moon():
    p, stones = Part('moon'), Part('rocks')
    xs = axis_steps(-190, -11, 17, 200, 0.75, 1.13)
    ys = axis_steps(-40, 0, 98, 260, 0.75, 1.13)
    n = len(xs)
    v = [(x, y, height(x, y)) for y in ys for x in xs]
    f = []
    for j in range(len(ys) - 1):
        for i in range(n - 1):
            cx, cy = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            if -6 < cx < 7 and -8 < cy < -0.2:      # under the hangar floor
                continue
            f.append((j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i))
    p.mesh(v, f, 'dust')
    # finer dust right outside the hangar, where the camera is close to it
    m = 28
    g = []
    for j in range(m + 1):
        for i in range(m + 1):
            x, y = -0.8 + 7.2 * i / m, 1.95 + 6 * j / m
            e = min(i, j, m - i, m - j) / 4
            q = Vector((x, y, 0))
            z = height(x, y) + 0.03 * min(1, e) - 0.05 * max(0, 1 - e)
            z += (0.03 * noise.noise(q * 2.2) + 0.02 * noise.noise(q * 5)) * min(1, e)
            for wheel in (2.05, 2.5):    # two wheel tracks leaving along the flight
                k = abs(x - wheel - 0.10 * (y - 1.9) ** 1.25)
                if k < 0.075:
                    z -= 0.022 * min(1, e)
            g.append((x, y, z))
    p.mesh(g, [(j * (m + 1) + i, j * (m + 1) + i + 1, (j + 1) * (m + 1) + i + 1, (j + 1) * (m + 1) + i)
               for j in range(m) for i in range(m)], 'dust')
    # the track every robot has taken: out of the hangar and along the stops
    N = 90
    for off in (-0.21, 0.21):
        v = []
        for i in range(N + 1):
            y = 1.9 + 80 * (i / N) ** 1.6
            x = 1.15 + 0.55 * math.sin(y * 0.16) + off
            for e in (-0.06, 0.06):
                v.append((x + e, y, max(height(x + e, y), -0.05) + (0.05 if y < 8 else 0.03)))
        _, fs = p.mesh(v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(N)], 'rock')
    for i in range(26):
        y = 2.3 + i * 0.62
        side = 1 if i % 2 else -1
        x = 2.75 + 0.35 * math.sin(y * 0.3) + side * 0.12
        z = height(x, y) + (0.045 if y < 8 else 0.012)
        m_ = Matrix.Translation((x, y, z)) @ Matrix.Rotation(-0.1 * side + 0.1 * math.cos(y * 0.3), 4, 'Z')
        for (cx, cy, w, l) in ((0, 0.055, 0.052, 0.085), (0, -0.075, 0.042, 0.050)):
            n_ = 14
            rim = [((cx + w * k * math.cos(math.tau * j / n_)), (cy + l * k * math.sin(math.tau * j / n_)), h) for k, h in ((1.35, -0.015), (1.12, 0.016), (0.92, 0.004), (0.86, -0.004)) for j in range(n_)]
            f_ = [(a * n_ + j, a * n_ + (j + 1) % n_, (a + 1) * n_ + (j + 1) % n_, (a + 1) * n_ + j) for a in range(3) for j in range(n_)]
            p.mesh(rim, f_, 'dust', m_)
            p.mesh(rim[3 * n_:], [tuple(range(n_))], 'rock', m_)
    r = RNG
    for i in range(46):                       # pebbles by the apron
        x, y = r.uniform(-0.6, 6.2), r.uniform(2.5, 9)
        if abs(x - 1.4) > 0.6:
            s = 0.02 + 0.09 * r.random() ** 3
            rock(stones, (x, y, height(x, y) + 0.03), s, 200 + i)
    k = 0
    while k < 84:
        near = k < 46
        x = r.uniform(-14, 18) if near else r.uniform(-60, 70)
        y = r.uniform(4, 96) if near else r.uniform(10, 130)
        if (near and -4.5 < x < 10.8) or (-12 < x < 16 and not near):
            continue
        s = (0.10 + 0.5 * r.random() ** 3) if near else 0.5 + 2.2 * r.random() ** 3
        rock(stones, (x, y, height(x, y) + s * 0.12), s, k)
        k += 1
    return p, stones


def dusty(q):
    a = noise.noise(q * 0.045) * 0.10 + noise.noise(q * 0.3) * 0.08 + noise.noise(q * 1.7) * 0.06
    return min(1, 0.90 + a)


# ----------------------------------------------------------------- hangar
def wall_detail(p):
    """The inside of the closed door, right beside the camera: everything a workshop hangs on a wall.
    x runs from -1.8 (behind the words) to -0.2, facing -Y."""
    y = -0.27
    f = lambda x, z: frame((x, y, z), X, Z)
    # panels with a lit edge between them
    for x0, x1, z0, z1 in ((-1.92, -1.10, 0.62, 1.72), (-1.06, -0.27, 1.02, 1.72), (-1.06, -0.27, 0.62, 0.98), (-1.92, -0.27, 0.10, 0.58)):
        p.box(((x0 + x1) / 2, y + 0.02, (z0 + z1) / 2), (x1 - x0, 0.03, z1 - z0), 'hull_dark', 0.012)
        for sx in (x0 + 0.035, x1 - 0.035):
            for sz in (z0 + 0.035, z1 - 0.035):
                p.cyl((sx, y + 0.004, sz), (sx, y - 0.006, sz), 0.010, 'steel', 6)
    p.box((-1.08, y + 0.028, 0.9), (0.03, 0.01, 1.6), 'lamp_cool', 0)
    p.box((-1.1, y + 0.028, 0.60), (1.64, 0.01, 0.03), 'lamp_warm', 0)
    # pegboard with tools
    p.box((-0.665, y - 0.004, 1.37), (0.70, 0.012, 0.62), 'shadow', 0.004)
    for i in range(11):
        for j in range(9):
            p.disc((-0.965 + i * 0.06, y - 0.0105, 1.13 + j * 0.06), -Y, 0.007, 'hole', 6)
    for i, l in enumerate((0.30, 0.26, 0.225, 0.195, 0.165)):      # spanners, long to short
        x, z = -0.93 + i * 0.062, 1.60
        p.box((x, y - 0.022, z - l / 2), (0.014, 0.007, l), 'steel', 0.002)
        for e in (0, -l):
            p.lathe((x, y - 0.0185, z + e), -Y, [(0.009, 0), (0.019, 0), (0.019, 0.008), (0.009, 0.008)], 'steel', 14, False)
        p.cyl((x, y, z), (x, y - 0.035, z), 0.004, 'alu', 6)
    for i, m in enumerate(('flare', 'flare', 'wire_blue', 'pollen')):   # screwdrivers
        x = -0.58 + i * 0.05
        p.cyl((x, y - 0.026, 1.60), (x, y - 0.026, 1.50), 0.012, m, 8, 0.004)
        p.cyl((x, y - 0.026, 1.50), (x, y - 0.026, 1.37), 0.0035, 'steel', 6)
    p.lathe((-0.42, y - 0.012, 1.50), -Y, [(0.055, 0), (0.075, 0), (0.075, 0.014), (0.055, 0.014)], 'flare', 26, False)      # tape
    p.lathe((-0.42, y - 0.012, 1.30), -Y, [(0.03, 0), (0.062, 0), (0.062, 0.02), (0.03, 0.02)], 'compliant', 18, False)
    p.lathe((-0.56, y - 0.012, 1.20), -Y, [(0.022, 0), (0.05, 0), (0.05, 0.02), (0.022, 0.02)], 'rubber', 18, False)
    # a shelf of balls and bins
    p.box((-0.665, y - 0.09, 1.045), (0.74, 0.20, 0.014), 'alu', 0.003)
    for i, m in enumerate(('flare', 'wire_blue', 'compliant')):
        x = -0.93 + i * 0.165
        p.box((x, y - 0.09, 1.095), (0.135, 0.15, 0.085), m, 0.01)
        p.box((x, y - 0.09, 1.139), (0.115, 0.13, 0.004), 'hole', 0)
        p.box((x, y - 0.167, 1.095), (0.06, 0.004, 0.028), 'paint', 0)
    for x, q in ((-0.45, 0), (-0.375, 0), (-0.412, 0.063)):
        p.ball((x, y - 0.09, 1.088 + q), 0.0355, 'pollen', 18, 12)
    # battery chargers with lights
    p.box((-0.665, y - 0.03, 0.80), (0.72, 0.05, 0.28), 'hull', 0.012)
    for i in range(4):
        x = -0.93 + i * 0.178
        p.box((x, y - 0.075, 0.785), (0.135, 0.06, 0.20), 'wire_black', 0.010)
        p.box((x, y - 0.107, 0.785), (0.10, 0.004, 0.10), 'shadow', 0.002)
        p.box((x, y - 0.110, 0.852), (0.05, 0.004, 0.010), 'lamp_go' if i != 2 else 'lamp_flare', 0)
        p.wire((x - 0.03, y - 0.08, 0.885), (x + 0.02, y - 0.02, 0.935), -0.02, 0.005, 'wire_red', 8)
        p.wire((x - 0.01, y - 0.08, 0.885), (x + 0.04, y - 0.02, 0.935), -0.02, 0.005, 'wire_black', 8)
    # a big quiet screen behind the words: the season's field, drawn in thin lines
    p.box((-1.50, y - 0.012, 1.20), (0.70, 0.03, 0.86), 'shadow', 0.012)
    def line(x0, z0, x1, z1, w=0.004, m='screen_dim'):
        a, b = Vector((x0, y - 0.029, z0)), Vector((x1, y - 0.029, z1))
        d = b - a
        p.box((a + b) / 2, (d.length, 0.002, w), m, 0, Matrix.Rotation(-math.atan2(d.z, d.x), 3, 'Y'))
    cx, cz, h = -1.50, 1.20, 0.29
    for k in range(7):
        q = -h + k * h / 3
        line(cx - h, cz + q, cx + h, cz + q, 0.0022 if 0 < k < 6 else 0.006)
        line(cx + q, cz - h, cx + q, cz + h, 0.0022 if 0 < k < 6 else 0.006)
    line(cx + 0.07, cz - 0.27, cx + 0.07, cz - 0.10, 0.008, 'lamp_flare')
    line(cx + 0.07, cz - 0.10, cx - 0.23, cz - 0.10, 0.008, 'lamp_flare')
    line(cx - 0.23, cz - 0.10, cx - 0.23, cz + 0.10, 0.008, 'lamp_flare')
    # pipes and cables along the bottom and up the edge
    for k, (z, m) in enumerate(((0.50, 'alu'), (0.44, 'flare'), (0.385, 'alu_dark'))):
        p.cyl((-1.95, y - 0.035, z), (-0.27, y - 0.035, z), 0.021, m, 12)
        for x in (-1.6, -1.0, -0.42):
            p.box((x, y - 0.03, z), (0.035, 0.065, 0.052), 'shadow', 0.004)
    for i, m in enumerate(('wire_red', 'wire_black', 'wire_blue')):
        p.wire((-0.22 - i * 0.012, y - 0.03, 1.75), (-0.22 - i * 0.012, y - 0.03, 0.42), 0.0, 0.006, m, 6)
    p.lathe((-1.45, y - 0.03, 0.24), -Y, [(0.085, 0), (0.115, 0), (0.125, 0.012), (0.125, 0.045), (0.115, 0.055), (0.085, 0.055)], 'flare', 32, False)  # hose reel
    for i in range(3):
        p.lathe((-1.45, y - 0.036 - i * 0.016, 0.24), -Y, [(0.10, 0), (0.108, 0.006), (0.10, 0.012)], 'rubber', 30, False)
    # hazard corner
    for i in range(5):
        p.box((-0.95 + i * 0.15, y - 0.001, 0.17), (0.07, 0.006, 0.05), 'flare', 0, Matrix.Rotation(0.6, 3, 'Y'))
    # the lamp that lights it
    p.box((-0.66, y - 0.12, 1.80), (0.62, 0.10, 0.05), 'shadow', 0.01)
    p.box((-0.66, y - 0.12, 1.772), (0.56, 0.06, 0.008), 'lamp_warm', 0)


def stand(p):
    """A rolling cart that holds the club robot up at eye level."""
    c = ROBOT
    h = c.z
    p.box((c.x, c.y, h - 0.02), (0.60, 0.60, 0.04), 'hull', 0.012)
    p.box((c.x, c.y, h - 0.002), (0.56, 0.56, 0.006), 'rubber', 0.002)
    p.box((c.x, c.y - 0.302, h - 0.02), (0.56, 0.006, 0.018), 'flare', 0)
    p.box((c.x - 0.302, c.y, h - 0.02), (0.006, 0.56, 0.018), 'flare', 0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            q = Vector((c.x + sx * 0.25, c.y + sy * 0.25, 0))
            p.box(q + Z * (h / 2), (0.035, 0.035, h - 0.08), 'alu', 0.004)
            p.cyl(q + Vector((-0.012, 0, 0.035)), q + Vector((0.012, 0, 0.035)), 0.035, 'rubber', 14, 0.004)
    p.box((c.x, c.y, 0.17), (0.52, 0.52, 0.02), 'hull_dark', 0.004)


def hangar():
    p, c = place('hangar')
    plates(p, -7, 7, -8.6, 0.0, 0, 7, 5, 'grate', 0.02)
    plates(p, -7, 7, 0.02, 2.1, -0.005, 13, 2, 'deck', 0.02)
    for i in range(22):
        p.box((-6.8 + i * 0.64, 1.98, -0.002), (0.40, 0.09, 0.008), 'flare', 0)
    for i in range(24):                       # threshold stripe, worn by traffic
        x = -6.8 + i * 0.58
        if i % 2:
            p.box((x, 0.10, -0.002), (0.50, 0.10, 0.006), 'flare', 0)
    for x in (-7, 7):
        p.box((x, 0, -0.012), (0.1, 0.1, 0.05), 'shadow', 0)
    # the left door leaf stands closed, the right one is slid nearly all the way open
    for x0, x1 in ((-7.2, -0.16), (5.6, 7.6)):
        p.box(((x0 + x1) / 2, -0.10, 2.3), (x1 - x0, 0.10, 4.6), 'hull_dark', 0.02)
        n = int((x1 - x0) / 0.92) + 1
        for i in range(n):
            p.box((x1 - 0.07 - i * 0.92, -0.20, 2.3), (0.09, 0.12, 4.5), 'shadow', 0.015)
        for z in (0.5, 1.75, 3.0, 4.2):
            p.box(((x0 + x1) / 2, -0.18, z), (x1 - x0 - 0.05, 0.08, 0.10), 'shadow', 0.012)
        p.box((x1 - 0.02 if x0 < 0 else x0 + 0.02, -0.10, 2.3), (0.05, 0.16, 4.6), 'flare', 0.01)
        p.box(((x0 + x1) / 2, -0.06, 0.03), (x1 - x0, 0.03, 0.05), 'steel', 0)
    p.box((0, -0.12, 4.78), (15, 0.5, 0.42), 'hull_dark', 0.03)
    p.box((0, -4.5, 5.05), (15, 9, 0.12), 'shadow', 0.02)
    for x in (-7.3, 7.6):
        p.box((x, -4.4, 2.5), (0.14, 8.8, 5), 'shadow', 0.02)
        for y in (-1.4, -3.4, -5.4, -7.4):
            p.box((x * 0.985, y, 2.5), (0.16, 0.18, 5), 'hull_dark', 0.02)
    p.box((0, -8.8, 2.5), (15, 0.14, 5), 'shadow', 0.02)
    for y in (-1.6, -5.0):
        truss(p, (-7.2, y, 4.62), (7.4, y, 4.62), 0.34, 8, 0.025, 'hull_dark')
    lamp_bar(p, (3.2, -2.2, 4.3), (0.22, 2.6, 0.10), 'lamp_warm')
    lamp_bar(p, (3.2, -5.6, 4.3), (0.22, 2.6, 0.10), 'lamp_warm')
    wall_detail(p)
    stand(p)
    # stores along the right side
    crate(p, (3.6, -0.75, 0), (0.7, 0.7, 0.5))
    crate(p, (3.55, -0.80, 0.5), (0.5, 0.5, 0.34), 'hull_dark')
    crate(p, (4.5, -0.9, 0), (0.8, 0.8, 0.8), 'hull_white')
    p.cyl((3.3, 1.0, 0), (3.3, 1.0, 0.72), 0.13, 'hull_white', 14, 0.03)
    p.cyl((3.3, 1.0, 0.72), (3.3, 1.0, 0.80), 0.045, 'steel', 8)
    # outside skin
    p.box((0, -4.4, 5.3), (15.6, 9.2, 0.35), 'hull', 0.1)


# --------------------------------------------------------------- the stops
def stop1():
    """Launch pad edge, with a small lander standing on the pad."""
    p, c = place(1)
    n, R, h = 12, 3.3, 0.42
    o = Vector((1.5, 0.6, 0))
    poly = [(R * math.cos(math.tau * (i + .5) / n), R * math.sin(math.tau * (i + .5) / n)) for i in range(n)]
    p.prism(poly, h + 0.4, 'hull_dark', Matrix.Translation(o + Z * (h / 2 - 0.2)))
    inner = [(a * 0.93, b * 0.93) for a, b in poly]
    p.prism(inner, 0.03, 'deck', Matrix.Translation(o + Z * (h + 0.015)))
    for r0, m in ((0.62, 'paint'), (0.30, 'paint')):
        q = [Vector((a * r0, b * r0, h + 0.034)) + o for a, b in poly]
        q2 = [Vector((a * (r0 - 0.03), b * (r0 - 0.03), h + 0.034)) + o for a, b in poly]
        for i in range(n):
            j = (i + 1) % n
            p.quad([q2[i], q[i], q[j], q2[j]], m)
    for i in range(n):
        a, b = Vector((*poly[i], 0)) + o, Vector((*poly[(i + 1) % n], 0)) + o
        for k in range(4):
            u, w = a.lerp(b, (k + 0.12) / 4), a.lerp(b, (k + 0.62) / 4)
            d = (w - u)
            p.box((u + w) / 2 + Z * (h + 0.012), (d.length, 0.12, 0.05), 'flare', 0.004,
                  Matrix.Rotation(math.atan2(d.y, d.x), 3, 'Z'))
        ground_lamp(p, a * 1.0 + Z * (h - 0.02) + (o - a).normalized() * 0.14)
    # steps up from the flight line
    for k in range(3):
        p.box((o.x - R - 0.02 - k * 0.24, o.y, h - 0.07 - k * 0.14), (0.26, 1.1, 0.05), 'grate', 0.01)
    for s in (-1, 1):
        p.box((o.x - R - 0.27, o.y + s * 0.53, h - 0.24), (0.86, 0.04, 0.10), 'flare', 0.006, rot(Y, -30))
    # lander
    L = o + Vector((0.35, 0.1, h))
    body = [(0.55, 0.62), (0.92, 0.80), (0.98, 0.92), (0.98, 1.42), (0.86, 1.60), (0.62, 1.95), (0.60, 2.35), (0.42, 2.62), (0.20, 2.70)]
    p.lathe(L, Z, [(r, z) for r, z in body], 'hull_white', 16)
    p.lathe(L, Z, [(0.995, 1.02), (0.995, 1.12)], 'flare', 16, False)
    p.lathe(L, Z, [(0.52, 0.22), (0.40, 0.36), (0.22, 0.56), (0.20, 0.66)], 'alu_dark', 16, False)
    p.lathe(L, Z, [(0.19, 0.60), (0.38, 0.36), (0.50, 0.22)], 'shadow', 16, False)
    for k in range(4):
        a = math.tau * (k + 0.5) / 4
        d = Vector((math.cos(a), math.sin(a), 0))
        foot = L + d * 1.55 + Z * 0.05
        p.cyl(L + d * 0.90 + Z * 1.35, foot, 0.045, 'alu', 8)
        for s in (-1, 1):
            e = Vector((math.cos(a + s * 0.32), math.sin(a + s * 0.32), 0))
            p.cyl(L + e * 0.88 + Z * 0.85, foot + Z * 0.22 - d * 0.14, 0.026, 'alu', 6)
        p.cyl(foot - Z * 0.05, foot + Z * 0.02, 0.21, 'alu_dark', 12, 0.02)
    p.box(L + Vector((-0.99, 0, 1.17)), (0.06, 0.56, 0.46), 'hull_dark', 0.03)          # hatch
    p.cyl(L + Vector((-0.57, 0.0, 2.12)), L + Vector((-0.64, 0, 2.12)), 0.17, 'solar', 14)
    p.lathe(L + Vector((-0.62, 0, 2.12)), -X, [(0.17, 0), (0.205, 0), (0.205, 0.05), (0.17, 0.05)], 'alu', 14, False)
    for s in (-1, 1):
        p.cyl(L + Vector((-0.98, s * 0.16, 0.95)), L + Vector((-1.35, s * 0.16, 0.03)), 0.018, 'alu', 6)
    for k in range(5):
        t = (k + 0.5) / 5
        q = L + Vector((-0.98 - 0.37 * t, 0, 0.95 - 0.92 * t))
        p.cyl(q - Y * 0.16, q + Y * 0.16, 0.013, 'alu', 6)
    p.cyl(L + Z * 2.70, L + Z * 3.35, 0.014, 'alu', 6)
    p.wire(L + Vector((0.3, 0.95, 0.9)), o + Vector((0.3, R - 0.2, h + 0.3)), 0.3, 0.035, 'rubber', 10)
    crate(p, (o.x + 0.2, o.y + R - 0.75, h), (0.7, 0.55, 0.5))
    crate(p, (o.x - 1.55, o.y - 1.9, h), (0.5, 0.5, 0.4), 'hull_dark')


def stop2():
    """A long gantry: seven lit frames, read one after the other."""
    p, c = place(2)
    n, step = 7, 1.7
    plates(p, -0.8, 0.8, -1.2, step * n - 0.4, 0.62, 1, n + 1, 'grate', 0.03, 0.06)
    for s in (-1, 1):
        p.box((s * 0.82, step * n / 2 - 0.8, 0.55), (0.07, step * n + 0.9, 0.16), 'flare' if s < 0 else 'hull_dark', 0.01)
    rail(p, (0.8, -1.2, 0.62), (0.8, step * n - 0.4, 0.62), 1.0, 1.7)
    for i in range(n):
        y = i * step
        for s in (-1, 1):
            p.box((s * 0.98, y, 1.45), (0.12, 0.16, 3.1), 'hull', 0.015)
            p.box((s * 0.98, y, 0.05), (0.34, 0.38, 0.12), 'hull_dark', 0.015)
            p.box((s * 0.90, y, 2.72), (0.30, 0.10, 0.10), 'hull', 0.01, rot(Y, s * 45))
        p.box((0, y, 3.02), (2.2, 0.18, 0.18), 'hull', 0.015)
        lamp_bar(p, (0, y, 2.88), (1.5, 0.14, 0.08), 'lamp')
        p.box((-1.055, y, 1.75), (0.03, 0.24, 0.30), 'shadow', 0.01)
        for k in range(i + 1):               # frame 1 has one bar, frame 2 two bars, and so on
            p.box((-1.075, y, 1.645 + k * 0.035), (0.012, 0.17, 0.02), 'lamp_flare', 0)
        if i < n - 1:
            for s in (-1, 1):
                p.cyl((s * 0.98, y, 2.9), (s * 0.98, y + step, 2.9), 0.03, 'hull', 6)
            p.cyl((0.98, y, 0.7), (0.98, y + step, 2.7), 0.018, 'alu_dark', 5)
    for x in (0.55, 0.68):
        p.cyl((x, -0.3, 3.14), (x, step * n - 1.5, 3.14), 0.035, 'rubber', 6)
    for k in range(3):
        p.box((0, -1.42 - k * 0.26, 0.47 - k * 0.17), (1.2, 0.28, 0.05), 'grate', 0.01)


def stop3():
    """A repair bay: a robot on the bench with its side panel off."""
    p, c = place(3)
    plates(p, -0.9, 2.0, -2.2, 2.4, 0.06, 2, 3, 'deck')
    p.box((1.9, 0.1, 1.45), (0.10, 4.6, 2.8), 'hull_dark', 0.02)
    p.box((0.55, -2.15, 1.45), (2.8, 0.10, 2.8), 'hull_dark', 0.02)
    for y in (-1.4, -0.4, 0.6, 1.6):
        p.box((1.83, y, 1.45), (0.06, 0.07, 2.7), 'hull', 0.01)
    p.box((0.55, 0.1, 2.88), (2.95, 4.75, 0.10), 'hull', 0.03)
    p.box((-0.92, 0.1, 2.84), (0.06, 4.75, 0.18), 'flare', 0.01)
    for s in (-2.1, 2.3):
        p.cyl((-0.82, s, 0), (-0.82, s, 2.85), 0.05, 'alu', 8)
    lamp_bar(p, (0.35, 0.0, 2.70), (0.20, 2.2, 0.08), 'lamp')
    # bench
    p.box((0.35, 0, 0.88), (0.95, 2.7, 0.07), 'alu', 0.01)
    for a in (-0.05, 0.75):
        for b in (-1.25, 1.25):
            p.box((a, b, 0.45), (0.07, 0.07, 0.84), 'alu_dark', 0.008)
    p.box((0.38, 0.75, 0.55), (0.75, 0.9, 0.55), 'hull_dark', 0.02)
    for z in (0.42, 0.58, 0.74):
        p.box((-0.005, 0.75, z), (0.02, 0.80, 0.13), 'flare', 0.008)
        p.box((-0.03, 0.75, z + 0.03), (0.02, 0.28, 0.018), 'steel', 0)
    # the tank robot stands here (tank_spot): world3d.ts puts the real model on this mat
    p.box((0.30, -0.05, 0.925), (0.86, 1.30, 0.012), 'rubber', 0.004)
    p.wire((-0.02, 0.62, 0.94), (0.10, 0.18, 1.10), -0.05, 0.010, 'wire_red', 10)      # the loose one
    p.box((-0.03, 0.64, 0.945), (0.05, 0.035, 0.03), 'white', 0.004)
    # the panel that came off leans at the end of the bench
    p.box((0.30, -0.98, 1.16), (0.03, 0.56, 0.50), 'hull_white', 0.01, rot(Y, 14) @ rot(X, 0))
    p.box((0.283, -0.98, 1.16), (0.03, 0.46, 0.08), 'flare', 0, rot(Y, 14))
    for i, (y, l) in enumerate(((0.62, 0.22), (0.72, 0.17), (0.82, 0.25))):
        p.cyl((0.02, y, 0.93), (0.02 + l, y + 0.03, 0.93), 0.011, 'steel', 6)
        p.cyl((0.02 + l, y + 0.03, 0.93), (0.12 + l, y + 0.045, 0.93), 0.018, 'flare', 8)
    p.cyl((0.45, 1.12, 0.92), (0.45, 1.12, 1.25), 0.02, 'alu_dark', 6)        # task lamp
    p.cyl((0.45, 1.12, 1.25), (0.25, 0.72, 1.58), 0.016, 'alu_dark', 6)
    p.lathe((0.25, 0.72, 1.60), (-0.1, -0.35, -1), [(0.03, 0), (0.09, 0.09)], 'flare', 12, False)
    p.disc(Vector((0.245, 0.70, 1.53)), (-0.1, -0.35, -1), 0.07, 'lamp', 10)
    for k, (y, z, r) in enumerate(((-1.6, 2.0, 0.16), (-1.15, 2.05, 0.12), (1.15, 1.95, 0.17))):
        p.lathe((1.80, y, z), -X, [(r * 0.7, 0), (r, 0), (r, 0.05), (r * 0.7, 0.05)], 'rubber', 16, False)
    crate(p, (0.6, 1.85, 0.06), (0.7, 0.6, 0.55))


def beacon_curve(t):
    """The marked turn: comes in along the flight, swings around the beacon."""
    a = math.radians(205 - 235 * t)
    return Vector((2.25 * math.cos(a), 2.25 * math.sin(a), 0))


def stop4():
    """A landing turn around a marker beacon."""
    p, c = place(4)
    p.lathe((0, 0, -0.1), Z, [(1.15, 0), (1.15, 0.16), (1.02, 0.24), (0.42, 0.30), (0.36, 0.34)], 'hull_dark', 16)
    bands = ['flare', 'hull_white', 'flare', 'hull_white', 'flare']
    for i, m in enumerate(bands):
        r0, r1 = 0.27 - i * 0.030, 0.27 - (i + 1) * 0.030
        p.lathe((0, 0, 0.22 + i * 0.36), Z, [(r0, 0), (r1, 0.36)], m, 14, False)
    p.cyl((0, 0, 2.02), (0, 0, 2.08), 0.24, 'alu_dark', 14, 0.015)
    p.cyl((0, 0, 2.08), (0, 0, 2.34), 0.115, 'lamp_flare', 12)
    for k in range(6):
        a = math.tau * k / 6
        p.cyl((0.17 * math.cos(a), 0.17 * math.sin(a), 2.08), (0.17 * math.cos(a), 0.17 * math.sin(a), 2.36), 0.010, 'alu', 5)
    p.lathe((0, 0, 2.34), Z, [(0.23, 0), (0.23, 0.04), (0.05, 0.14)], 'alu_dark', 14)
    for k in range(3):
        a = math.tau * k / 3 + 0.4
        p.cyl((0.12 * math.cos(a), 0.12 * math.sin(a), 1.5), (1.0 * math.cos(a), 1.0 * math.sin(a), 0.12), 0.012, 'steel', 5)
    # the lane: two worn wheel tracks and edge lamps
    N = 26
    for off in (-0.17, 0.17):
        v = []
        for i in range(N + 1):
            t = i / N
            q, d = beacon_curve(t), (beacon_curve(min(1, t + 0.01)) - beacon_curve(max(0, t - 0.01))).normalized()
            s = Vector((-d.y, d.x, 0))
            for e in (-0.045, 0.045):
                w = q + s * (off + e)
                g = height(w.x + base(4).x, w.y + base(4).y) - base(4).z
                v.append((w.x, w.y, max(g, -0.2) + 0.022))
        f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(N)]
        _, fs = p.mesh(v, f, 'rock')
        for fc in fs:
            fc.normal_update()
            if fc.normal.z < 0:
                fc.normal_flip()
    for i in range(8):
        q = beacon_curve(i / 7)
        ground_lamp(p, q * 1.30)
        if i % 2 == 0:
            ground_lamp(p, q * 0.74)
    for t, turn in ((0.10, 0), (0.36, 0), (0.62, 0)):       # painted arrow plates in the lane
        q, d = beacon_curve(t), (beacon_curve(t + 0.02) - beacon_curve(t)).normalized()
        m = frame(q + Z * 0.05, d.cross(Z), d)
        p.prism([(-0.20, -0.16), (0, -0.02), (0.20, -0.16), (0.20, 0.02), (0, 0.18), (-0.20, 0.02)], 0.03, 'paint', m)


def gauge(p, o, r, value):
    """A dial facing the flight line. value 0..1."""
    o = Vector(o)
    p.lathe(o, -X, [(r * 0.98, 0), (r * 1.10, 0.01), (r * 1.10, 0.05), (r, 0.055), (r, 0.03)], 'alu', 24, False)
    p.disc(o - X * 0.030, -X, r, 'hull_white', 24)
    m = facing(o - X * 0.034)
    for k in range(11):
        a = math.radians(220 - 26 * k)
        big = k % 5 == 0
        l, w = (0.20 if big else 0.12) * r, (0.035 if big else 0.02) * r
        d, s = Vector((math.cos(a), math.sin(a))), Vector((-math.sin(a), math.cos(a)))
        q = [d * (0.92 * r) - s * w, d * (0.92 * r) + s * w, d * (0.92 * r - l) + s * w, d * (0.92 * r - l) - s * w]
        p.mesh([(v.x, v.y, 0) for v in q], [(0, 1, 2, 3)], 'hole' if k < 8 else 'flare', m)
    a = math.radians(220 - 260 * value)
    d, s = Vector((math.cos(a), math.sin(a))), Vector((-math.sin(a), math.cos(a)))
    q = [d * (0.78 * r), s * 0.045 * r - d * 0.16 * r, -s * 0.045 * r - d * 0.16 * r]
    p.mesh([(v.x, v.y, 0.006) for v in q], [(0, 1, 2)], 'flare', m)
    p.cyl(o - X * 0.03, o - X * 0.052, 0.085 * r, 'hole', 12)


def stop5():
    """A tuning rig: a wheel on a test stand, wired to a wall of dials."""
    p, c = place(5)
    plates(p, -1.3, 1.5, -1.9, 2.1, 0.06, 2, 3, 'deck')
    p.box((0.85, 0.05, 1.45), (0.30, 3.2, 1.75), 'hull_dark', 0.03)
    p.box((0.69, 0.05, 1.45), (0.03, 3.05, 1.60), 'hull', 0.01)
    for y in (-1.35, 1.45):
        p.box((0.88, y, 0.35), (0.20, 0.14, 0.75), 'alu_dark', 0.01)
    p.box((0.80, 0.05, 2.40), (0.46, 3.3, 0.07), 'flare', 0.012)
    lamp_bar(p, (0.52, 0.05, 2.36), (0.12, 2.7, 0.05), 'lamp')
    gauge(p, (0.67, 0.02, 1.62), 0.42, 0.62)
    gauge(p, (0.67, 1.0, 1.72), 0.29, 0.35)
    gauge(p, (0.67, -0.96, 1.72), 0.29, 0.80)
    for i in range(7):                                    # sliders
        y = 1.25 - i * 0.40
        p.box((0.665, y, 0.92), (0.02, 0.035, 0.38), 'hole', 0)
        p.box((0.635, y, 0.80 + 0.24 * ((i * 5) % 7) / 6), (0.05, 0.12, 0.05), 'flare' if i == 3 else 'alu', 0.006)
    # test stand with one big wheel
    o = Vector((-0.25, -0.15, 0.06))
    for s in (-1, 1):
        p.box(o + Vector((s * 0.17, 0, 0.38)), (0.05, 0.12, 0.78), 'alu', 0.006)
        p.box(o + Vector((s * 0.17, 0, 0.03)), (0.10, 0.62, 0.06), 'alu_dark', 0.008)
        p.cyl(o + Vector((s * 0.17, -0.24, 0.05)), o + Vector((s * 0.17, 0, 0.52)), 0.016, 'alu', 6)
    p.cyl(o + Vector((-0.24, 0, 0.72)), o + Vector((0.24, 0, 0.72)), 0.018, 'steel', 8)
    p.lathe(o + Vector((-0.08, 0, 0.72)), X, [(0.20, 0), (0.27, 0), (0.285, 0.02), (0.285, 0.14), (0.27, 0.16), (0.20, 0.16)], 'rubber', 28, False)
    p.lathe(o + Vector((-0.06, 0, 0.72)), X, [(0.03, 0), (0.205, 0), (0.205, 0.12), (0.03, 0.12)], 'alu', 24, False)
    for k in range(5):
        a = math.tau * k / 5
        p.disc(o + Vector((-0.062, 0.125 * math.cos(a), 0.72 + 0.125 * math.sin(a))), -X, 0.042, 'hole', 10)
    p.box(o + Vector((-0.084, 0, 0.945)), (0.012, 0.04, 0.07), 'flare', 0)
    p.cyl(o + Vector((0.20, 0, 0.72)), o + Vector((0.42, 0, 0.72)), 0.065, 'motor', 14, 0.01)
    p.wire(o + Vector((0.40, 0.05, 0.70)), (0.70, 0.45, 0.60), 0.18, 0.014, 'wire_red', 9)
    p.wire(o + Vector((0.40, -0.05, 0.70)), (0.70, 0.55, 0.60), 0.24, 0.014, 'wire_black', 9)
    crate(p, (0.1, 1.55, 0.06), (0.6, 0.55, 0.45))


def pollen(p, c, r=0.075):
    p.ball(c, r, 'pollen', 12, 7)


def stop6():
    """A test range: a launcher at the near end, a five-sided target at the far end."""
    p, c = place(6)
    L = 5.2
    d = Vector((0.80, 0.60, 0)).normalized()        # the way the launcher shoots
    s = Vector((-d.y, d.x, 0))
    turn = Matrix.Rotation(math.atan2(d.y, d.x), 4, 'Z')
    keep = p.m.copy()
    p.m = keep @ Matrix.Translation((-0.9, -1.0, 0)) @ turn     # now +x runs down the range
    c.m = p.m
    plates(p, -0.7, L + 1.2, -1.05, 1.05, 0.05, 5, 2, 'deck')
    for i in range(1, 6):
        p.box((i * 0.95, 0, 0.056), (0.05, 1.9, 0.012), 'paint' if i != 5 else 'flare', 0)
    # the club robot (launch_spot) and one real HIVE (hive_spot) go here
    p.box((0, 0, 0.10), (1.25, 1.25, 0.10), 'hull_dark', 0.02)
    p.box((-0.64, 0, 0.10), (0.02, 1.2, 0.05), 'flare', 0)
    for k in range(3):
        pollen(p, (-0.45 + 0.16 * k, 0.82 + 0.03 * (k % 2), 0.125))
    PLACED['launch_spot'] = p.m @ Matrix.Translation((0, 0, 0.15)) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Scale(2.0, 4)
    PLACED['hive_spot'] = p.m @ Matrix.Translation((L + 0.30, 0, 2.05)) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Scale(1.7, 4)
    for k in (-1, 1):
        p.cyl((L + 0.30, k * 0.16, 2.05), (L + 0.30, k * 0.95, 2.05), 0.03, 'steel', 8)
        p.box((L + 0.30, k * 0.95, 2.05), (0.16, 0.10, 0.20), 'shadow', 0.02)
        for e in (-1, 1):
            p.cyl((L + 0.30, k * 0.95, 2.05), (L + 0.30 + e * 0.62, k * 0.98, 0.08), 0.038, 'alu', 8)
    # three balls caught along one shot
    for t in (0.22, 0.48, 0.74):
        x = 0.3 + (L - 0.1) * t
        pollen(p, (x, 0, 1.05 + 5.6 * t - 4.0 * t * t), 0.06)
    for k in range(2):
        truss(p, (L + 1.5, -1.3 + 2.6 * k, 0), (L + 1.5, -1.3 + 2.6 * k, 3.6), 0.18, 7, 0.016, 'alu_dark')
    p.box((L + 1.48, 0, 3.64), (0.20, 2.9, 0.10), 'hull_dark', 0.01)
    p.box((L + 1.36, 0, 3.58), (0.05, 2.4, 0.06), 'lamp', 0)
    p.m = c.m = keep


def stop7():
    """A sensor corridor: ribs and floor marks lead the eye to one flat wall."""
    p, c = place(7)
    L0, L1, w = -2.0, 3.6, 1.35
    plates(p, L0, L1, -w, w, 0.05, 6, 1, 'grate')
    p.box((L1 + 0.10, 0, 1.45), (0.18, 2 * w + 0.5, 2.95), 'hull_white', 0.02)
    m = facing((L1 - 0.002, 0, 1.25))
    for r0, r1, mt in ((0.62, 0.50, 'flare'), (0.34, 0.22, 'flare')):
        a, b = ring(r0, 28), ring(r1, 28)
        p.mesh([(x, y, 0) for x, y in a + b], [(i, (i + 1) % 28, 28 + (i + 1) % 28, 28 + i) for i in range(28)], mt, m)
    p.disc((L1 - 0.004, 0, 1.25), -X, 0.09, 'flare', 16)
    for i in range(6):
        x = L0 + 0.25 + i * 1.05
        for s in (-1, 1):
            p.box((x, s * (w + 0.08), 1.42), (0.16, 0.14, 2.8), 'hull', 0.02)
            p.box((x, s * (w - 0.14), 2.66), (0.16, 0.55, 0.12), 'hull', 0.02, rot(X, s * -40))
        p.box((x, 0, 2.86), (0.16, 2 * w + 0.3, 0.14), 'hull', 0.02)
        lamp_bar(p, (x, 0, 2.76), (0.10, 1.3, 0.05), 'lamp_cool')
        if i:                                    # distance marks
            p.box((x - 0.3, 0, 0.056), (0.045, 1.9 if i % 2 else 1.1, 0.01), 'paint', 0)
    for s in (-1, 1):
        for z in (0.55, 1.35, 2.15):
            p.box(((L0 + L1) / 2, s * (w + 0.13), z), (L1 - L0, 0.05, 0.62), 'hull_dark', 0.01)
        p.cyl((L0 + 0.1, s * (w - 0.02), 0.16), (L1, s * (w - 0.02), 0.16), 0.04, 'rubber', 6)
    # the sensor on its post: two round eyes looking at the wall
    p.cyl((-0.55, 0.15, 0.05), (-0.55, 0.15, 0.10), 0.17, 'alu_dark', 14, 0.01)
    p.cyl((-0.55, 0.15, 0.10), (-0.55, 0.15, 1.00), 0.03, 'alu', 8)
    p.box((-0.55, 0.15, 1.08), (0.11, 0.36, 0.17), 'shadow', 0.015)
    p.box((-0.61, 0.15, 1.08), (0.015, 0.30, 0.10), 'flare', 0.004)
    for s in (-1, 1):
        p.lathe((-0.50, 0.15 + s * 0.085, 1.08), X, [(0.055, 0), (0.055, 0.05), (0.04, 0.05), (0.04, 0.02)], 'alu', 14, False)


def gamepad(p, o, k=1.0):
    """The controller, lying on the console and tipped towards the reader."""
    keep = p.m.copy()
    p.m = keep @ Matrix.Translation(o) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Rotation(math.radians(24), 4, 'X') @ Matrix.Scale(k, 4)
    # local: x is the reader's right, y is away from the reader, z up
    p.box((0, 0.012, 0), (0.100, 0.070, 0.030), 'shadow', 0.010)
    for s in (-1, 1):
        p.lathe((s * 0.050, 0.030, 0.0), (s * 0.28, -1, -0.18), [(0.012, -0.022), (0.027, -0.010), (0.030, 0.02), (0.024, 0.06), (0.018, 0.085), (0.006, 0.096)], 'shadow', 14)
        p.box((s * 0.050, 0.056, 0.004), (0.042, 0.016, 0.016), 'alu_dark', 0.005)
    for x, y in ((-0.050, 0.024), (0.026, -0.008)):
        p.lathe((x, y, 0.012), Z, [(0.017, 0), (0.015, 0.006), (0.007, 0.008), (0.007, 0.018), (0.0125, 0.021), (0.0135, 0.026), (0.010, 0.027)], 'rubber', 14)
    for a, b in ((0.018, 0.006), (0.006, 0.018)):
        p.box((-0.026, -0.008, 0.0165), (a * 1.5, b * 1.5, 0.007), 'alu', 0.0015)
    for (x, y), m in zip(((0.050, 0.012), (0.050, 0.038), (0.037, 0.025), (0.063, 0.025)), ('stem', 'pollen', 'wire_blue', 'red')):
        p.cyl((x, y, 0.024), (x, y, 0.034), 0.0062, m, 10, 0.001)
    p.cyl((0, 0.030, 0.014), (0, 0.030, 0.0175), 0.007, 'lamp', 10)
    p.m = keep


def stop8():
    """A control cabin: a console, one controller, and a window out to space."""
    p, c = place(8)
    w = 1.75
    plates(p, -0.9, 2.2, -w, w, 0.05, 2, 2, 'grate')
    p.box((2.0, 0, 0.62), (0.14, 2 * w, 1.15), 'hull_dark', 0.02)
    p.box((2.0, 0, 2.52), (0.14, 2 * w, 0.42), 'hull_dark', 0.02)
    for y in (-w + 0.06, -0.58, 0.58, w - 0.06):
        p.box((2.0, y, 1.75), (0.14, 0.11, 1.2), 'hull', 0.02)
    c.quad([(2.0, w, 1.2), (2.0, -w, 1.2), (2.0, -w, 2.32), (2.0, w, 2.32)], 'clear')
    p.box((0.65, 0, 2.78), (2.85, 2 * w + 0.15, 0.12), 'hull', 0.03)
    p.box((0.75, -w - 0.02, 1.4), (2.6, 0.12, 2.7), 'hull_dark', 0.02)
    p.box((1.55, w + 0.02, 1.4), (1.0, 0.12, 2.7), 'hull_dark', 0.02)
    p.box((-0.76, 0, 2.70), (0.06, 2 * w + 0.15, 0.16), 'flare', 0.01)
    lamp_bar(p, (0.5, -0.2, 2.68), (0.16, 1.9, 0.06), 'lamp_cool')
    # console: a sloped desk with a back panel
    prof = [(-0.42, 0.80), (0.10, 0.96), (0.32, 1.30), (0.42, 1.30), (0.42, 0.05), (-0.10, 0.05), (-0.36, 0.70)]
    p.prism(list(reversed([(x, z) for x, z in prof])), 2.5, 'hull', frame((0.25, 0, 0), X, Z))
    p.box((-0.175, 0, 0.785), (0.05, 2.52, 0.05), 'flare', 0.01)
    up = Matrix.Rotation(math.radians(-17.1), 3, 'Y')
    p.box((0.09, -0.02, 0.888), (0.36, 0.62, 0.012), 'rubber', 0.004, up)                 # mat under the controller
    gamepad(p, (0.09, -0.02, 0.945), 2.1)
    back = Matrix.Rotation(math.radians(32.9), 3, 'Y')
    for y, l in ((0.72, 0.62), (-0.02, 0.62), (-0.76, 0.62)):
        p.box((0.452, y, 1.135), (0.03, l, 0.30), 'shadow', 0.008, back)
        p.box((0.436, y, 1.145), (0.012, l - 0.06, 0.24), 'screen', 0, back)
    # what the screens show: a square field, a bar row, a line
    def on(y, a, b, sa, sb, m):
        q = Vector((0.428, y, 1.150)) + back @ Vector((0, -a, b))
        p.box(q, (0.006, sa, sb), m, 0, back)
    for a, b, sa, sb in ((0, 0.09, 0.20, 0.008), (0, -0.09, 0.20, 0.008), (-0.1, 0, 0.008, 0.18), (0.1, 0, 0.008, 0.18)):
        on(-0.02, a, b, sa, sb, 'hole')
    on(-0.02, 0.03, -0.02, 0.035, 0.035, 'flare')
    for i, hgt in enumerate((0.05, 0.09, 0.13, 0.10, 0.16)):
        on(0.72, -0.18 + i * 0.09, -0.09 + hgt / 2, 0.05, hgt, 'hole')
    for i in range(6):
        on(-0.76, -0.2 + i * 0.08, 0.05 * math.sin(i * 1.1), 0.07, 0.012, 'hole')
    for y0 in (0.60, -0.66):
        for i in range(4):
            for j in range(2):
                q = Vector((0.03 + j * 0.10, y0 + (i - 1.5) * 0.09, 0.872 + j * 0.031))
                p.box(q, (0.05, 0.05, 0.02), ('alu', 'flare', 'alu', 'hull_white')[(i + j) % 4], 0.005, up)
    p.cyl((-0.62, 1.05, 0.05), (-0.62, 1.05, 0.44), 0.05, 'alu', 10)                    # stool
    p.cyl((-0.62, 1.05, 0.05), (-0.62, 1.05, 0.08), 0.21, 'alu_dark', 14, 0.01)
    p.cyl((-0.62, 1.05, 0.44), (-0.62, 1.05, 0.53), 0.21, 'rubber', 16, 0.03)


def part_models(p, k, o):
    """One of the twelve parts, sitting on its peg plate and facing the flight line."""
    o = Vector(o)
    f = facing(o)
    if k == 0:                                    # motor
        p.cyl(o + Y * 0.16, o - Y * 0.02, 0.075, 'shadow', 16, 0.01)
        p.cyl(o - Y * 0.02, o - Y * 0.05, 0.077, 'motor', 16)
        p.cyl(o - Y * 0.05, o - Y * 0.15, 0.075, 'steel', 16, 0.01)
        p.cyl(o - Y * 0.15, o - Y * 0.22, 0.014, 'steel', 8)
    elif k == 1:                                  # servo
        p.box(o, (0.13, 0.24, 0.20), 'shadow', 0.012)
        p.box(o + Z * 0.045, (0.10, 0.33, 0.022), 'shadow', 0.004)
        p.cyl(o + Vector((-0.02, 0.06, 0.10)), o + Vector((-0.02, 0.06, 0.135)), 0.03, 'steel', 12)
        p.box(o + Vector((-0.02, 0.0, 0.145)), (0.045, 0.22, 0.02), 'white', 0.006)
    elif k == 2:                                  # traction wheel
        p.lathe(o + X * 0.05, -X, [(0.11, 0), (0.155, 0), (0.165, 0.012), (0.165, 0.088), (0.155, 0.10), (0.11, 0.10)], 'rubber', 26, False)
        p.lathe(o + X * 0.04, -X, [(0.02, 0), (0.115, 0), (0.115, 0.08), (0.02, 0.08)], 'white', 22, False)
        for i in range(5):
            a = math.tau * i / 5
            p.disc(o + Vector((-0.0412, 0.068 * math.cos(a), 0.068 * math.sin(a))), -X, 0.024, 'hole', 10)
    elif k == 3:                                  # control hub
        p.box(o, (0.09, 0.36, 0.26), 'shadow', 0.016)
        p.box(o - X * 0.047, (0.01, 0.25, 0.19), 'alu_dark', 0.004)
        for i in range(5):
            for s in (-1, 1):
                p.box(o + Vector((-0.045, -0.13 + i * 0.065, s * 0.113)), (0.03, 0.04, 0.022), 'white', 0.003)
    elif k == 4:                                  # battery
        p.box(o, (0.12, 0.38, 0.17), 'wire_black', 0.022)
        p.box(o, (0.123, 0.20, 0.173), 'motor', 0.022)
        p.wire(o + Vector((0, -0.19, 0.03)), o + Vector((-0.05, -0.14, 0.16)), -0.03, 0.012, 'wire_red', 6)
        p.wire(o + Vector((0, -0.19, 0.0)), o + Vector((-0.05, -0.19, 0.16)), -0.03, 0.012, 'wire_black', 6)
    elif k == 5:                                  # gear
        n = 20
        pts = []
        for i in range(n):
            for j, r in ((0, 0.135), (0.25, 0.165), (0.5, 0.165), (0.75, 0.135)):
                a = math.tau * (i + j) / n
                pts.append((r * math.cos(a), r * math.sin(a)))
        p.prism(pts, 0.045, 'steel', f)
        p.cyl(o - X * 0.022, o - X * 0.05, 0.05, 'alu_dark', 14, 0.005)
        for i in range(6):
            a = math.tau * i / 6
            p.disc(o + Vector((-0.0232, 0.088 * math.cos(a), 0.088 * math.sin(a))), -X, 0.021, 'hole', 10)
    elif k == 6:                                  # distance sensor
        p.box(o, (0.08, 0.30, 0.15), 'shadow', 0.014)
        for s in (-1, 1):
            p.lathe(o + Vector((-0.04, s * 0.078, 0)), -X, [(0.056, 0), (0.056, 0.05), (0.043, 0.05), (0.043, 0.015)], 'alu', 18, False)
            p.disc(o + Vector((-0.056, s * 0.078, 0)), -X, 0.043, 'hole', 16)
    elif k == 7:                                  # camera
        p.box(o, (0.12, 0.24, 0.17), 'hull_white', 0.022)
        p.lathe(o - X * 0.06, -X, [(0.07, 0), (0.07, 0.06), (0.052, 0.06), (0.052, 0.02)], 'shadow', 20, False)
        p.disc(o - X * 0.085, -X, 0.052, 'solar', 18)
        p.box(o - Z * 0.12, (0.05, 0.05, 0.09), 'alu', 0.006)
    elif k == 8:                                  # channel
        for s in (-1, 1):
            p.box(o + Z * s * 0.055, (0.09, 0.42, 0.010), 'alu', 0.002)
        p.box(o - X * 0.042, (0.010, 0.42, 0.12), 'alu', 0.002)
        for i in range(6):
            p.disc(o + Vector((-0.0482, -0.175 + i * 0.07, 0)), -X, 0.021, 'hole', 10)
    elif k == 9:                                  # mecanum wheel
        p.lathe(o + X * 0.05, -X, [(0.02, 0), (0.115, 0), (0.115, 0.10), (0.02, 0.10)], 'alu', 22, False)
        for i in range(9):
            a = math.tau * i / 9
            out, tan = Vector((0, math.cos(a), math.sin(a))), Vector((0, -math.sin(a), math.cos(a)))
            ax = (X + tan).normalized()
            p.lathe(o + out * 0.135 - ax * 0.08, ax, [(0.018, 0), (0.032, 0.08), (0.018, 0.16)], 'roller', 8)
    elif k == 10:                                 # claw
        p.box(o + Z * 0.10, (0.09, 0.16, 0.08), 'shadow', 0.010)
        for s in (-1, 1):
            poly = [(s * a, b) for a, b in ((0.02, 0.06), (0.10, 0.0), (0.11, -0.08), (0.03, -0.17), (0.015, -0.15), (0.07, -0.07), (0.06, -0.01), (0.0, 0.04))]
            p.prism(poly if s < 0 else list(reversed(poly)), 0.06, 'flare', f)
    else:                                         # compliant wheels on a shaft
        p.cyl(o - Y * 0.21, o + Y * 0.21, 0.014, 'steel', 6)
        for i in range(3):
            q = o + Y * (0.12 - i * 0.12)
            p.cyl(q - Y * 0.035, q + Y * 0.035, 0.082, 'compliant', 14, 0.012)
            p.cyl(q - Y * 0.040, q + Y * 0.040, 0.035, 'shadow', 10)


def stop9():
    """A wall of parts, each with its own plate and lamp."""
    p, c = place(9)
    W, H = 3.0, 2.4
    plates(p, -1.0, 0.9, -1.75, 1.75, 0.05, 1, 3, 'grate')
    p.box((0.42, 0, 1.38), (0.12, W + 0.25, H + 0.35), 'hull_dark', 0.02)
    for s in (-1, 1):
        p.box((0.30, s * (W / 2 + 0.10), 1.36), (0.34, 0.09, H + 0.45), 'hull', 0.015)
    p.box((0.22, 0, 2.66), (0.52, W + 0.30, 0.09), 'flare', 0.015)
    lamp_bar(p, (0.02, 0, 2.60), (0.09, W - 0.2, 0.05), 'lamp')
    cw, ch = W / 4, H / 3 - 0.02
    for r in range(3):
        for k in range(4):
            y = W / 2 - cw * (k + 0.5)
            z = 2.50 - ch * (r + 0.5)
            p.box((0.345, y, z), (0.03, cw - 0.07, ch - 0.09), 'hull', 0.012)
            part_models(p, r * 4 + k, (0.22, y, z + 0.03))
            p.box((0.318, y, z - ch / 2 + 0.105), (0.02, cw * 0.42, 0.045), 'paint', 0.003)    # blank label
        p.box((0.24, 0, 2.50 - ch * (r + 1) + 0.03), (0.22, W + 0.1, 0.03), 'alu', 0.005)
    crate(p, (-0.35, -1.2, 0.05), (0.55, 0.55, 0.42))


def field_deck():
    """The season's field on the last deck, with the station's lights on it."""
    p, c = place(10)
    plates(p, -3.4, 5.4, -3.4, 4.8, -0.06, 4, 4, 'deck', 0.03, 0.12)
    p.box((1.0, 0.7, -0.40), (8.9, 8.3, 0.5), 'hull_dark', 0.05)
    for x, y in ((3.6, 3.3), (3.6, -2.5), (-2.7, 3.3)):
        truss(p, (x, y, 0), (x, y, 4.6), 0.24, 7, 0.022, 'alu_dark')
        for k in (-1, 0, 1):
            d = (Vector((0, 0, 0.4)) - Vector((x, y, 4.7))).normalized()
            s = d.cross(Z).normalized()
            m = frame(Vector((x, y, 4.75)) + s * k * 0.46, s, d.cross(s))
            p.box(m @ Vector((0, 0, 0)), (0.34, 0.40, 0.14), 'shadow', 0.01, m.to_3x3())
            sign = 1 if (m.to_3x3() @ Z).dot(d) > 0 else -1
            q = [(-0.17, -0.14, sign * 0.085), (0.17, -0.14, sign * 0.085), (0.17, 0.14, sign * 0.085), (-0.17, 0.14, sign * 0.085)]
            p.mesh(q if sign > 0 else list(reversed(q)), [(0, 1, 2, 3)], 'lamp', m)
    rail(p, (5.3, -3.3, 0), (5.3, 4.7, 0), 1.0, 2.0)
    rail(p, (-3.3, 4.7, 0), (5.3, 4.7, 0), 1.0, 2.15)


def station():
    """Everything of the station that is not a stop."""
    p, c = place('station')
    p.m = Matrix.Translation(S)
    y1 = 41
    plates(p, 1.75, 9.4, -3.6, y1, -0.02, 2, 11, 'deck', 0.03, 0.12)
    p.box((5.6, (y1 - 3.6) / 2, -0.38), (7.8, y1 + 3.7, 0.55), 'hull_dark', 0.06)
    p.box((1.62, (y1 - 3.6) / 2, -0.10), (0.10, y1 + 3.6, 0.22), 'flare', 0.02)
    for i in range(12):
        y = -2.6 + i * 3.8
        p.box((1.86, y, 0.02), (0.10, 0.9, 0.05), 'lamp_warm', 0)
        p.box((1.68, y, -0.38), (0.05, 1.6, 0.10), 'lamp_warm', 0)
    p.box((5.6, -3.72, -0.38), (7.2, 0.05, 0.12), 'lamp_warm', 0)
    rail(p, (9.3, -3.4, 0), (9.3, y1 - 0.4, 0), 1.05, 2.6)
    # pressure hull under the deck
    prof = [(1.0, -8.0), (2.2, -7.2), (2.9, -5.6), (3.1, -4.4), (3.1, 14), (3.35, 14.2), (3.35, 15.6), (3.1, 15.8), (3.1, 40), (2.4, 42.5), (1.2, 43.6)]
    p.lathe((4.2, 0, -4.3), Y, prof, 'hull_white', 28)
    p.lathe((4.2, 0, -4.3), Y, [(3.13, 3.0), (3.13, 3.9)], 'flare', 28, False)
    p.lathe((4.2, 0, -4.3), Y, [(1.05, -8.4), (0.98, -8.05)], 'lamp_warm', 20)
    for k in range(14):
        for a in (200, 340):
            t = math.radians(a)
            q = Vector((4.2 + 3.12 * math.cos(t), -2.6 + k * 2.7, -4.3 + 3.12 * math.sin(t)))
            p.box(q, (0.10, 0.9, 0.42), 'lamp_warm', 0, rot(Y, 180 - a))
    for y in (2, 12, 22, 32):
        for x in (2.4, 6.0):
            truss(p, (x, y, -1.7), (x, y, -0.6), 0.5, 2, 0.05)
    # solar wings
    for y in (8, 25):
        for s in (-1, 1):
            a, b = Vector((4.2 + s * 3.0, y, -4.6)), Vector((4.2 + s * 21, y, -4.6))
            truss(p, a, b, 0.55, 8, 0.05)
            for k in (0, 1):
                m = Vector((4.2 + s * (9.0 + k * 8.2), y, -4.6))
                R = rot(X, 38)
                p.box(m, (7.6, 8.2, 0.10), 'solar', 0.02, R)
                p.box(m, (7.75, 0.16, 0.20), 'alu', 0, R)
                for u in (-1, 1):
                    p.box(m + R @ Vector((u * 3.8, 0, 0)), (0.12, 8.3, 0.18), 'alu', 0, R)
                for u in (-2, -1, 0, 1, 2):
                    p.box(m + R @ Vector((u * 1.28, 0, 0.0)), (0.05, 8.2, 0.125), 'hull_dark', 0, R)
    # dish and mast
    truss(p, (8.8, -2.6, 0), (8.8, -2.6, 5), 0.4, 6, 0.03)
    p.lathe((8.8, -3.0, 5.1), (-0.5, -0.8, 0.3), [(0.1, 0), (0.9, 0.15), (1.5, 0.5), (1.7, 0.75)], 'hull_white', 20, False)
    p.lathe((8.8, -3.0, 5.12), (-0.5, -0.8, 0.3), [(1.68, 0.75), (1.48, 0.52), (0.88, 0.17), (0.1, 0.02)], 'hull', 20, False)
    # the lit field deck, seen from the moon: 36 light panels under the field
    f = base(10) - S
    for i in range(6):
        for j in range(6):
            p.box((f.x + 1.0 - 3.6 + i * 1.44, f.y + 0.7 - 3.4 + j * 1.36, f.z - 0.67), (1.25, 1.18, 0.05), 'lamp', 0)
    p.box((f.x + 1.0, f.y - 3.52, f.z - 0.36), (8.7, 0.06, 0.20), 'lamp_flare', 0)
    for y in (f.y - 2, f.y + 3):              # arms that carry the deck out from the hull
        truss(p, (6.6, y, -2.4), (f.x + 3.5, y, f.z - 1.0), 0.7, 8, 0.07)
    a, b = Vector((9.2, f.y - 0.6, 0.0)), Vector((f.x - 3.4, f.y - 0.6, f.z - 0.1))       # the bridge out to it
    d = b - a
    tip = rot(Y, -math.degrees(math.atan2(d.z, d.x)))
    p.box((8.6, f.y - 2.2, -0.08), (1.6, 6.5, 0.12), 'deck', 0.02)
    p.box((a + b) / 2, (d.length, 1.5, 0.12), 'deck', 0.02, tip)
    for s in (-1, 1):
        rail(p, a + Y * s * 0.7, b + Y * s * 0.7, 1.0, 2.6)
        p.box((a + b) / 2 + Y * s * 0.78, (d.length, 0.05, 0.20), 'flare', 0, tip)


# ----------------------------------------------------------------- assemble
def flight(ts=None, kind='centripetal'):
    """The same curve three.js draws through the cameras, to check it stays clear of the ground."""
    pts = [CAM0] + [base(n) + Vector(STOPS[n][1]) for n in STOPS]
    pts = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(pts) - 2):
        a, b, c, d = pts[i - 1:i + 3]
        e = 0.25 if kind == 'centripetal' else 0
        t0, t1, t2 = (max(1e-4, (v - u).length_squared ** e) for u, v in ((a, b), (b, c), (c, d)))
        m1 = ((b - a) / t0 - (c - a) / (t0 + t1) + (c - b) / t1) * t1
        m2 = ((c - b) / t1 - (d - b) / (t1 + t2) + (d - c) / t2) * t1
        for k in range(25):
            t = k / 25
            out.append((i - 1 + t, b * (2*t**3 - 3*t*t + 1) + m1 * (t**3 - 2*t*t + t) + c * (3*t*t - 2*t**3) + m2 * (t**3 - t*t)))
    return out


def export(name, objs):
    raw = path('art/renders', name + '.raw.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_normals=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
    out = path('public/3d', name + '.glb')
    subprocess.run(['node', path('scripts/pack-glb.mjs'), raw, out], check=True, cwd=ROOT)
    print(f'GLB {name}: {os.path.getsize(out) // 1024} KB, {sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in objs if o.type == "MESH")} triangles')


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


def build():
    ground, stones = moon()
    hangar(), stop1(), stop2(), stop3(), stop4(), stop5(), stop6(), stop7(), stop8(), stop9()
    field_deck()
    station()
    objs = [ground.finish(60), stones.finish(42)]
    for name, p in PLACES.items():
        objs.append(join([p.finish(75)], name))
        if len(CLEAR[name].bm.verts):
            objs.append(join([CLEAR[name].finish()], name + '_clear'))
        else:
            CLEAR[name].bm.free()
    bake_ao(objs, distance=0.9, floor=0.34, samples=40, vary=lambda q: dusty(q) if q.z < rise(q.y) + 3 and q.z < 12 else 1)
    e = [empty('cam_00', CAM0), empty('look_00', LOOK0), empty('robot_spot', ROBOT), empty('mascot_spot', MASCOT)]
    e[2].rotation_euler = (0, 0, math.radians(152))
    PLACED['tank_spot'] = Matrix.Translation(base(3) + Vector((0.32, -0.05, 0.932))) @ Matrix.Rotation(math.radians(70), 4, 'Z') @ Matrix.Scale(1.75, 4)
    PLACED['deck_spot'] = Matrix.Translation(base(10))
    for name, m in PLACED.items():
        o = empty(name, (0, 0, 0))
        o.matrix_world = m
        e.append(o)
    for n, (_, cam, look) in STOPS.items():
        b = base(n)
        e += [empty(f'stop_{n:02d}', b), empty(f'cam_{n:02d}', b + Vector(cam)), empty(f'look_{n:02d}', b + Vector(look))]
    return objs, e


def clearance():
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [(o.name, BVHTree.FromObject(o, dg)) for o in bpy.context.scene.objects if o.type == 'MESH' and o.name != 'planet']
    for kind in ('centripetal', 'catmullrom-even'):
        near, line = {}, flight(kind=kind)
        for t, q in line:
            for name, tr in trees:
                hit = tr.find_nearest(q)
                if hit[0] is not None and hit[3] < near.get(name, (9, 0))[0]:
                    near[name] = (round(hit[3], 2), round(t, 2))
        cross = [(name, round(line[i][0], 2)) for i in range(len(line) - 1) for name, tr in trees
                 if tr.ray_cast(line[i][1], (line[i + 1][1] - line[i][1]).normalized(), (line[i + 1][1] - line[i][1]).length)[0] is not None]
        print('FLIGHT', kind, 'nearest', {k: v for k, v in near.items() if v[0] < 1.0}, 'crossings', cross)


if __name__ == '__main__':
    reset()
    objs, empties = build()
    clearance()
    for o in objs:
        print('PART', o.name, sum(len(f.vertices) - 2 for f in o.data.polygons))
    export('path-world', objs + empties)
    save_blend('path-world')
