"""The club robot in detail: robot-hero.glb for the home page and pictures, and robot-club.glb
(run with --field) for the practice field. Millimetres. Faces +Y, fits an 18 in square.

How a ball moves through it: the green intake rolls it onto a clear 45 degree ramp, the feeder
pushes it up, the two flywheels grip it against the clear hood, and it leaves at 70 degrees."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
from bake import atlas, export, use_atlas

HALF = 228.6
WR, WX, WY = 48, 201.5, 150           # wheel radius and centres
FLY = (108, 292)                      # flywheel shaft: y, z
FLAP = (7.5, 328.6)                   # where the hood ends and the flap hinges
FEED = (158, 207)
ROLL = (202, 101)                     # intake shaft
ARM = (174.5, -128, 238)
TOWER = 66


def side(x, flip=1):
    """A sheet standing on edge at x: its outline is drawn in (y, z)."""
    return frame((x, 0, 0), Y, Z)


def mecanum(name, hand):
    """hand +1: the roller on top points forward-right. -1: forward-left."""
    p = Forge(name)
    w, n, d0, L = 38, 10, 38.0, 43.0
    for s in (-1, 1):
        # Side plate: spokes cut out of a scalloped disc.
        rim = []
        for k in range(n):
            a = math.tau * (k + 0.5) / n
            for da, r in ((-0.20, 38.5), (-0.08, 41.0), (0.08, 41.0), (0.20, 38.5)):
                rim.append((r * math.cos(a + da), r * math.sin(a + da)))
        holes = [circle(0, 0, 5, seg(16))]
        for k in range(5):
            a = math.tau * k / 5 + 0.3
            pocket = [(12.5, -0.34), (31, -0.46), (31, 0.46), (12.5, 0.34)]
            holes.append(soften([(r * math.cos(a + t), r * math.sin(a + t)) for r, t in pocket], [2, 4, 4, 2], 3))
        p.plate(rim, holes, 2.4, 'alu', frame((s * (w / 2 - 1.2), 0, 0), Y, Z), 0.4)
        p.lathe((s * (w / 2), 0, 0), X * s, [(11.5, 0), (11.5, 2.4), (10.8, 3.2), (4, 3.2)], 'alu_mach', seg(28), caps=False)
        for k in range(4):
            a = math.tau * k / 4 + 0.78
            p.screw((s * (w / 2 + 3.2), 8 * math.cos(a), 8 * math.sin(a)), X * s, 1.9, 1.5, 'steel')
    p.cyl((-w / 2 + 2, 0, 0), (w / 2 - 2, 0, 0), 10.5, 'alu_mach', seg(24))
    p.cyl((-w / 2 - 6, 0, 0), (w / 2 + 7, 0, 0), 3.9, 'steel', 6)
    rings = 7 if FINE else 5
    for k in range(n):
        a = math.tau * k / n
        out, tan = Vector((0, math.sin(a), math.cos(a))), Vector((0, math.cos(a), -math.sin(a)))
        ax = (X * hand + tan).normalized()
        c = out * d0
        prof = []
        for i in range(rings):
            t = -L / 2 + L * i / (rings - 1)
            prof.append((WR - math.sqrt(d0 * d0 + t * t / 2), t + L / 2))
        prof = [(3.2, 0), (prof[0][0] - 0.8, 0)] + [(prof[0][0], 0.8)] + prof[1:-1] + [(prof[-1][0], L - 0.8), (prof[-1][0] - 0.8, L), (3.2, L)]
        p.lathe(c - ax * L / 2, ax, prof, 'roller', seg(15), caps=False)
        for e in (-1, 1):      # axle ends and the bushing they sit in
            q = c + ax * e * L / 2
            p.lathe(q - ax * e * 0.5, ax * e, [(4.6, 0), (4.6, 2.2), (2.2, 2.4), (2.0, 6.0)], 'steel', 8)
    ob = p.finish(40)
    return ob


def gearmotor(p, c, axis, length=96, shaft=12, plug=True, detail=1.0):
    """Gearbox, ring, can, end cap with a socket, output shaft and face screws. `c` is the mounting face."""
    c, ax = Vector(c), Vector(axis).normalized()
    g = length * 0.40
    p.lathe(c, ax, [(12, -2.4), (12, 0), (17.4, 0), (18.2, 0.8), (18.2, g * 0.44), (17.6, g * 0.48), (18.2, g * 0.52), (18.2, g)], 'steel', seg(int(26 * detail)))
    p.lathe(c + ax * g, ax, [(18.0, 0), (18.6, 0.5), (18.6, 4.5), (18.0, 5)], 'gold', seg(int(26 * detail)))
    p.lathe(c + ax * (g + 5), ax, [(17.2, 0), (17.6, 0.6), (17.6, length - g - 12), (16.4, length - g - 9)], 'can', seg(int(26 * detail)))
    e = c + ax * (length - 4)
    p.lathe(e, ax, [(16.4, 0), (16.8, 0.6), (16.8, 3), (15.8, 4), (8, 4), (7.4, 6.5), (4, 7)], 'black', seg(int(26 * detail)))
    p.cyl(c - ax * (shaft + 2.4), c, 4, 'steel', 6)
    u = (Z if abs(ax.z) < 0.9 else X).cross(ax).normalized()
    w = ax.cross(u)
    if FINE:
        for k in range(6):
            a = math.tau * k / 6
            q = c + ax * (g + 10) + (u * math.cos(a) + w * math.sin(a)) * 17.2
            p.box(q, (2, 6, 1.6) if abs(ax.x) < 0.5 else (6, 2, 1.6), 'dark', 0, Matrix((ax, (u * math.cos(a) + w * math.sin(a)).cross(ax), u * math.cos(a) + w * math.sin(a))).transposed())
    if plug:
        R = Matrix((u, w, ax)).transposed()
        p.box(e + ax * 4 + w * 9, (9, 6, 9), 'white', 0.8, R)
    return e + ax * 9 + w * 9


def servo(p, c, axis, up, horn=True):
    """A standard servo whose output shaft is at c, pointing along axis."""
    c, ax, up = Vector(c), Vector(axis).normalized(), Vector(up).normalized()
    s = up.cross(ax)
    R = Matrix((s, up, ax)).transposed()
    b = c - up * 10 - ax * 24
    p.box(b, (20, 40, 36), 'black', 1.4, R)
    p.box(b + ax * 8, (20, 54, 2.6), 'black', 0.6, R)
    p.box(b - ax * 14, (20.4, 40.4, 1), 'dark', 0, R)
    p.cyl(c - ax * 7, c - ax * 4, 9.5, 'black', seg(20), 0.6)
    p.cyl(c - ax * 5, c, 3, 'gold', 12)
    for e in (-1, 1):
        for k in (-1, 1):
            p.screw(b + ax * 9.3 + up * e * 23.6 + s * k * 5, ax, 2.6, 1.8)
    if horn:
        p.lathe(c - ax * 1.5, ax, [(9, 0), (9.6, 0.6), (9.6, 3), (9, 3.6)], 'alu_mach', seg(24))
        p.screw(c + ax * 2.1, ax, 2.8, 2)
    return b - ax * 18 - up * 14


def star(r, n, dip=0.72):
    out = []
    for i in range(n):
        for q, k in ((0.0, dip), (0.22, 0.97), (0.38, 1.0), (0.56, 0.98), (0.70, dip)):
            a = math.tau * (i + q) / n
            out.append((r * k * math.cos(a), r * k * math.sin(a)))
    return out


def chassis(p):
    for s in (-1, 1):
        p.beam((s * 150, -214, 52), (s * 150, 196, 52), (-s, 0, 0))
        for y, d in ((196, 1), (-214, -1)):      # plastic end caps
            p.box((s * 150, y - d * 4, 52), (42.6, 10, 42.6), 'cap', 1)
            p.box((s * 150, y + d * 1.6, 52), (46, 3.2, 46), 'cap', 1.4)
        for y in (WY, -WY):
            # axle, bearings, hub collar, motor on the inside of the channel
            p.cyl((s * 126, y, WR), (s * (WX + 20), y, WR), 3.9, 'steel', 6)
            p.bearing((s * 174, y, WR), X * s, 10.5, 4, 4.5)
            p.lathe((s * 178.6, y, WR), X * s, [(4, 0), (8.2, 0), (8.6, 0.5), (8.6, 3.2), (8, 3.8), (4, 3.8)], 'alu_mach', seg(20))
            p.plate(rect(-21, -21, 21, 21, 5), [circle(0, 0, 13, seg(20))], 3, 'alu_mach', frame((s * 124.5, y, WR + 2), Y, Z))
            for a in (45, 135, 225, 315):
                p.screw((s * 174, y + 16 * math.cos(math.radians(a)) * 1.02, WR + 16 * math.sin(math.radians(a))), X * s, 2.6, 2)
            gearmotor(p, (s * 123, y, WR), (-s, 0, 0), 92, detail=0.7)
    for y, o in ((70, -1), (-55, 1), (-202, 1)):
        p.beam((-125, y, 52), (125, y, 52), (0, o, 0), plain=y > -200)
        for s in (-1, 1):      # corner brackets where the beams meet
            p.box((s * 111, y - o * 25.6, 52), (26, 3, 40), 'alu_mach', 0.6)
            for z in (40, 64):
                p.screw((s * 108, y - o * 27.1, z), (0, -o, 0))
    # belly pan under the electronics
    p.plate(rect(-122, -196, 122, 48, 6), [rect(-104 + i * 54, -160, -58 + i * 54, -80, 8) for i in range(4)] + [rect(-104 + i * 54, -34, -58 + i * 54, 30, 8) for i in range(4)],
            2.5, 'ano_black', frame((0, 0, 26.6), X, Y))


def fenders(p):
    """The black plates beside the wheels: strong, light and cut away."""
    out = [(-92, 34), (92, 34), (98, 82), (116, 106), (206, 106), (214, 114), (212, 128), (150, 152), (-172, 152), (-214, 136), (-214, 106), (-116, 106), (-98, 82)]
    r = [6, 6, 12, 14, 4, 4, 6, 16, 16, 6, 4, 14, 12]
    holes = [soften([(-82, 44), (-30, 44), (-80, 88)], 5), soften([(-14, 44), (14, 44), (56, 94), (-56, 94)], 6), soften([(82, 44), (80, 88), (30, 44)], 5),
             soften([(-88, 110), (-22, 110), (-22, 140), (-60, 140)], 5), soften([(-8, 110), (60, 110), (60, 140), (-8, 140)], 5),
             soften([(-196, 116), (-112, 116), (-86, 140), (-166, 140)], 5), soften([(76, 116), (176, 116), (140, 140), (76, 140)], 5)]
    for s in (-1, 1):
        p.plate(soften(out, r), holes, 3.2, 'ano_black', side(s * 178))
        for y, z in ((-96, 58), (-22, 52), (22, 52), (96, 58)):
            p.screw((s * 179.6, y * 0.94, z if abs(y) < 50 else 98), X * s, 3.2)
        for y in (-150, -70, 70, 150):       # posts from the channel up to the fender
            p.box((s * 164, y, 88), (22, 14, 3), 'alu_mach', 0.6)
            p.box((s * 174.8, y, 104), (3, 14, 34), 'alu_mach', 0.6)
            p.screw((s * 179.6, y, 111), X * s, 3.2)
            p.screw((s * 158, y, 89.5), Z, 3.0)


def towers(p, paint='flare', eye=True):
    out = [(-62, 78), (118, 78), (134, 118), (130, 226), (143, 262), (143, 316), (120, 344), (50, 352), (8, 346), (-26, 322), (-40, 268)]
    r = [6, 8, 14, 22, 16, 16, 14, 20, 12, 18, 30]
    fy, fz = FLY
    holes = [circle(fy, fz, 11, seg(24))]
    holes += [soften([(-46, 94), (40, 94), (-28, 182)], 7), soften([(62, 94), (94, 100), (103, 196), (-6, 196)], 8), soften([(108, 100), (120, 124), (118, 172)], 4),
              soften([(-22, 222), (0, 218), (-6, 262), (-16, 296), (-26, 262)], 6)]
    # A crescent window along the ball's path, so you can watch it pass between wheel and hood.
    n = 12 if FINE else 6
    ring = lambda r, a0, a1: [(fy + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), fz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
    holes.append(ring(98, 146, 219) + ring(50, 214, 132))
    for k in range(4):
        a = math.radians(-62 + k * 40)
        holes.append(circle(fy + 27 * math.cos(a), fz + 27 * math.sin(a), 7, seg(16)))
    for s in (-1, 1):
        p.plate(soften(out, r), holes, 5, paint, side(s * TOWER), 0.7)
        p.bearing((s * (TOWER + 2.5), fy, fz), X * s, 11, 4, 5)
        for y in (-50, 52):       # feet onto the cross beams
            p.box((s * (TOWER + 17), y + (0 if y < 0 else 14), 78), (30, 30, 3), 'alu_mach', 0.6)
            p.box((s * (TOWER + 4), y + (0 if y < 0 else 14), 92), (3, 30, 28), 'alu_mach', 0.6)
            p.screw((s * (TOWER + 22), y + (0 if y < 0 else 14), 79.5), Z)
            for d in (-8, 8):
                p.screw((s * (TOWER + 5.5), y + (0 if y < 0 else 14) + d, 98), X * s)
        # bolts that hold the hood
        for deg in (164, 182, 200, 218):
            a = math.radians(deg)
            p.screw((s * (TOWER + 2.5), fy + 111 * math.cos(a), fz + 111 * math.sin(a)), X * s, 2.7, 2)
    for y, z in ((-50, 252 - 20), (124, 226), (126, 96), (104, 336)):
        if (y, z) == (-50, 232):
            y = -34
        p.standoff((-TOWER + 2.5, y, z), (TOWER - 2.5, y, z), 5)
        for s in (-1, 1):
            p.screw((s * (TOWER + 2.5), y, z), X * s)
    # back stays down to the rear beam
    for s in (-1, 1):
        a, b = Vector((s * (TOWER + 9), -26, 296)), Vector((s * 104, -192, 84))
        p.tube([a, b], 5, 'ano_black', seg(14))
        for q, d in ((a, 1), (b, -1)):
            p.lathe(q, X * s, [(9, -4), (9, 4)], 'alu_mach', seg(18))
            p.screw(q + X * s * 4, X * s)
        p.standoff((s * (TOWER + 2.5), -26, 296), a - X * s * 4, 5)
        p.box(b - Z * 6 - X * s * 2, (14, 16, 10), 'alu_mach', 1)
    # top bar with the camera and a light strip
    p.box((0, -12, 356), (2 * TOWER + 22, 20, 4), 'ano_black', 0.8)
    for s in (-1, 1):
        p.box((s * (TOWER + 4.2), -10, 346), (3, 16, 24), 'alu_mach', 0.6)
        p.screw((s * (TOWER + 5.7), -10, 341), X * s)
        p.screw((s * (TOWER + 4), -12, 358), Z)
    p.box((0, -24, 351), (118, 5, 7), 'black', 0.8)
    p.box((0, -26.7, 351), (112, 1.2, 4), 'led_flare', 0)
    if eye:
        camera(p, (0, -8, 373))


def camera(p, c):
    c = Vector(c)
    p.box(c, (74, 24, 26), 'shell', 3.5)
    p.box(c + Y * 12.4, (66, 1.4, 20), 'dark', 0.6)
    p.lathe(c + Y * 12, Y, [(9.5, 0), (9.5, 4), (8.6, 5), (7.4, 5), (6.6, 2.5)], 'black', seg(28), caps=False)
    p.lathe(c + Y * 13.6, Y, [(6.9, 0), (5.4, 1.2), (3, 2), (0.4, 2.3)], 'lens', seg(24))
    for x in (-23, 23):
        p.lathe(c + Vector((x, 12.6, 0)), Y, [(3.6, 0), (3.6, 1.4), (2.8, 1.8)], 'led_warm' if x < 0 else 'lens', seg(16))
    for x in (-30, 30):
        p.screw(c + Vector((x, 0, 13)), Z, 2.4, 1.6)
    p.box(c + Vector((0, -2, -14.5)), (30, 16, 4), 'alu_mach', 0.6)


def ball_path(p):
    """The clear ramp, its walls and the curved hood behind the flywheels."""
    fy, fz = FLY
    R0, t = 109.5, 2.6
    arc = [math.radians(160 + 65 * i / (14 if FINE else 7)) for i in range(15 if FINE else 8)]
    path_ = [(fy + R0 * math.cos(a), fz + R0 * math.sin(a)) for a in arc]
    c45 = math.cos(math.radians(45))
    end = path_[-1]
    L = 222
    path_ += [(end[0] + c45 * d, end[1] - c45 * d) for d in (10, L * 0.35, L * 0.7, L)]
    w = 2 * TOWER - 6
    # One bent sheet: shared corners keep the curve smooth.
    k = len(path_)
    norm = []
    for i in range(k):
        q0, q1 = Vector(path_[max(0, i - 1)]), Vector(path_[min(k - 1, i + 1)])
        d = (q1 - q0).normalized()
        norm.append(Vector((0, -d.y, d.x)))
    P = [Vector((0, *q)) for q in path_]
    for sgn in (1, -1):
        v = [P[i] + norm[i] * sgn * t / 2 + X * x for i in range(k) for x in (-w / 2, w / 2)]
        f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(k - 1)]
        p.mesh(v, f if sgn > 0 else [q[::-1] for q in f], 'clear', grain=X)
    for s in (-1, 1):
        v = [P[i] + norm[i] * e * t / 2 + X * s * w / 2 for i in range(k) for e in (1, -1)]
        f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(k - 1)]
        p.mesh(v, f if s < 0 else [q[::-1] for q in f], 'edge', grain=X)
    for v, turn in ((path_[0], 70), (path_[-1], -45)):
        p.box((0, v[0], v[1]), (w, 1.0, t), 'edge', 0, rot(X, turn))
    # clear side walls that keep the ball on the ramp, in front of the towers
    for s in (-1, 1):
        wall = [(126, 126), (192, 60), (202, 62), (203, 80), (170, 134), (138, 172)]
        p.plate(soften(wall, [3, 6, 8, 8, 6, 4]), [], 3, 'clear', side(s * (TOWER - 3)), 0)
        lp = soften(wall, [3, 6, 8, 8, 6, 4])
        for a, b in zip(lp, lp[1:] + lp[:1]):
            q = [Vector((s * (TOWER - 3) + e, *v)) for e, v in ((-1.55, a), (-1.55, b), (1.55, b), (1.55, a))]
            p.quad(q[::-1], 'edge')
        for y, z in ((136, 128), (196, 66)):
            p.screw((s * (TOWER - 1.5), y, z), X * s, 3)


def launcher_drive(p, can=74, sides=(-1, 1)):
    """One motor, belt and pair of pulleys on each side, so each flywheel has its own."""
    fy, fz = FLY
    my, mz = 14, 150
    p.cyl((-TOWER - 30, fy, fz), (TOWER + 30, fy, fz), 3.9, 'steel', 6)
    ends = []
    for s in sides:
        x = s * (TOWER + 14)
        p.pulley((x, fy, fz), X * s, 17)
        p.pulley((x, my, mz), X * s, 21)
        p.belt((x, my, mz), 21, (x, fy, fz), 17, X * s)
        p.lathe((s * (TOWER + 20), fy, fz), X * s, [(9, 0), (9, 6), (8.4, 6.8), (4, 6.8)], 'alu_mach', seg(20))
        # motor plate held off the tower by four posts
        p.plate(soften([(-34, -30), (30, -30), (34, -10), (34, 26), (-30, 30)], 8), [circle(0, 0, 13, seg(20)), circle(-24, 14, 5, seg(12)), circle(24, -16, 5, seg(12))],
                4, 'ano_black', frame((s * (TOWER + 29), my, mz), Y, Z))
        for dy, dz in ((-25, -21), (25, -4), (-22, 22), (26, 18)):
            y, z = my + dy, mz + dz
            if z < 122 or y > 0:
                p.standoff((s * (TOWER + 2.5), y, z), (s * (TOWER + 27), y, z), 3.8)
                p.screw((s * (TOWER + 31), y, z), X * s, 3)
        ends.append(gearmotor(p, (s * (TOWER + 31), my, mz), X * s, can, 14))
    return ends


def intake_frame(p):
    ry, rz = ROLL
    for s in (-1, 1):
        out = [(108, 78), (176, 78), (222, 86), (226, 112), (212, 136), (150, 140), (116, 118)]
        holes = [circle(ry, rz, 11, seg(24)), soften([(124, 88), (166, 88), (178, 104), (170, 126), (140, 126)], 7)]
        p.plate(soften(out, [5, 10, 10, 14, 10, 14, 10]), holes, 4, 'ano_black', side(s * 152), 0.6)
        p.bearing((s * 154, ry, rz), X * s, 11, 4, 5)
        p.box((s * 141, 142, 78), (20, 44, 3), 'alu_mach', 0.6)
        for y in (130, 154):
            p.screw((s * 140, y, 79.5), Z)
            p.screw((s * 154, y, 84), X * s, 3)
    # the orange cross piece people steer by
    slots = [slot_hole(-134 + i * 38, 0, -118 + i * 38, 0, 4.5) for i in range(8)]
    p.plate(rect(-150, -13, 150, 13, 4), slots, 4, 'flare', frame((0, 212, 130), X, Vector((0, 0.35, 0.94)).normalized()), 0.7)
    for s in (-1, 1):
        p.box((s * 145, 205, 126), (10, 12, 14), 'alu_mach', 0.8)
        p.screw((s * 154, 207, 126), X * s, 3)
    # belt from its own motor
    p.pulley((s * -138, ry, rz), X, 14, 9)
    m = gearmotor(p, (-128, 150, 112), (1, 0, 0), 58, 14)
    p.pulley((-138, 150, 112), X, 11, 9)
    p.belt((-138, 150, 112), 11, (-138, ry, rz), 14, X, 7)
    p.plate(rect(-20, -20, 20, 20, 5), [circle(0, 0, 13, seg(20))], 3, 'ano_black', frame((-129.5, 150, 112), Y, Z))
    p.standoff((-131, 136, 98), (-150, 136, 98), 4)
    p.standoff((-131, 164, 126), (-150, 164, 126), 4)
    return m


def hub(p, c, size, ports=True, name='green'):
    """The control hub: finned lid, rows of sockets, screws and a status light."""
    x, y, z = c
    w, d, h = size
    p.box((x, y, z + h * 0.42), (w, d, h * 0.84), 'shell', 3)
    p.box((x, y, z + h * 0.90), (w - 7, d - 34, h * 0.2), 'black', 1.6)
    if FINE:
        k = int((d - 50) / 8)
        for i in range(k):
            p.box((x, y - (k - 1) * 4 + i * 8, z + h * 1.03), (w - 22, 3.4, 3), 'black', 0.7)
    for s in (-1, 1):
        n = int((w - 14) / 13)
        for i in range(n):
            px = x - (n - 1) * 6.5 + i * 13
            yy = y + s * (d / 2 - 8.5)
            p.box((px, yy, z + h * 0.9), (10.4, 9, 6), 'white' if (i + (s > 0)) % 3 else 'black', 0.7)
            p.box((px, yy + s * 0.6, z + h * 0.9 + 3), (7.4, 5, 0.6), 'dark', 0)
        for e in (-1, 1):
            p.screw((x + e * (w / 2 - 5), y + s * (d / 2 - 20), z + h * 0.84), Z, 2.4, 1.5)
            p.box((x + e * (w / 2 + 2), y + s * (d / 2 - 26), z + 1.6), (8, 14, 3), 'shell', 0.8)
            p.screw((x + e * (w / 2 + 3), y + s * (d / 2 - 26), z + 3), Z, 2.6, 2)
    p.box((x + w / 2 - 14, y - d / 2 + 24, z + h * 1.0), (6, 3, 1.6), 'led_' + name, 0.3)


def electronics(p):
    p.plate(rect(-122, -214, 122, -66, 8), [slot_hole(-100 + 20 * i, -196, -100 + 20 * i, -172, 3.4) for i in (0, 1, 9, 10)] + [circle(0, y, 9, seg(18)) for y in (-150, -118, -86)],
            3, 'ano_black', frame((0, 0, 79), X, Y))
    for x in (-114, 114):
        for y in (-206, -140, -76):
            p.screw((x, y, 80.5), Z, 3)
    hub(p, (-64, -112, 80.5), (88, 122, 30), name='green')
    hub(p, (62, -112, 80.5), (84, 112, 26), name='blue')
    # battery in a cradle with a strap
    b = Vector((0, -193, 104))
    p.box(b, (138, 46, 46), 'black', 5)
    p.box(b, (96, 46.6, 46.6), 'shell', 5)
    p.box(b + Vector((0, 0, 23.4)), (74, 26, 0.6), 'white', 0)
    p.box(b + Vector((-22, 0, 23.8)), (22, 22, 0.5), 'flare', 0)
    for x in (-54, 54):
        p.box(b + Vector((x, 0, 0)), (17, 49, 49), 'strap', 5.4)
        p.box(b + Vector((x, 2, 25)), (21, 12, 3), 'black', 1)
    for s in (-1, 1):
        p.box(b + Vector((s * 72, 0, -14)), (4, 50, 20), 'alu_mach', 0.8)
    # main switch on the rear left
    p.box((-104, -211, 100), (26, 4, 34), 'ano_black', 0.8)
    p.box((-104, -214.4, 100), (15, 4, 21), 'black', 1.2)
    p.box((-104, -217, 105), (10, 3, 8), 'flare', 0.8, rot(X, 12))


def wiring(p, fly_plugs, intake_plug):
    hl, hr = Vector((-64, -58, 108)), Vector((62, -62, 104))
    # launcher motors
    for s, e, h, cols in ((-1, fly_plugs[0], hl, ('wire_red', 'wire_black', 'wire_white')), (1, fly_plugs[1], hr, ('wire_red', 'wire_black', 'wire_white'))):
        out = e + Vector((s * 4, -8, 6))
        p.loom([e, out, Vector((s * 150, -30, 134)), Vector((s * 112, -46, 128)), h + Vector((s * 22, 14, 14)), h + Vector((s * 18, 0, 2))], cols, 2.4, 1.35, 6, 3)
    # drive motors: up through the deck openings
    for s, h in ((-1, hl), (1, hr)):
        for y in (WY, -WY):
            a = Vector((s * 27, y, 62))
            if y > 0:
                p.loom([a, Vector((s * 34, 118, 84)), Vector((s * 52, 40, 84)), Vector((s * 50, -20, 90)), h + Vector((-s * 8, 16, 12)), h + Vector((-s * 6, 0, 2))], ('wire_red', 'wire_black'), 2.0, 1.4, 6, 3)
            else:
                p.loom([a, Vector((s * 18, -166, 74)), Vector((s * 8, -160, 104)), h + Vector((-s * 26, -118, 12)), h + Vector((-s * 14, -108, 3))], ('wire_red', 'wire_black'), 2.0, 1.4, 6, 1)
    # battery to hub, thick
    for i, c in enumerate(('wire_red', 'wire_black')):
        p.cable([(-60, -176 + i * 7, 126), (-84, -170 + i * 6, 136), (-100, -152, 126 + i * 2), (-92 + i * 8, -164 + i, 112)], 2.3, c, 6, ('b',))
    # hub to hub
    p.loom([Vector((-34, -166, 108)), Vector((-20, -172, 118)), Vector((6, -172, 118)), Vector((30, -164, 105))], ('wire_white', 'wire_blue'), 1.8, 1.2, 5, 1)
    # camera, down the left stay
    p.cable([(-30, -20, 372), (-48, -36, 366), (-70, -42, 330), (-86, -84, 232), (-94, -140, 158), (-86, -168, 122), (-80, -166, 110)], 1.7, 'wire_blue', 6, ('b',))
    # intake motor and the servos
    p.loom([intake_plug, intake_plug + Vector((8, -10, 6)), Vector((-88, 100, 112)), Vector((-112, 40, 96)), Vector((-108, -30, 112)), hl + Vector((-26, 12, 10)), hl + Vector((-28, 0, 2))], ('wire_red', 'wire_black'), 2.0, 1.3, 6, 3)
    p.loom([Vector((128, -118, 214)), Vector((118, -112, 190)), Vector((112, -84, 140)), hr + Vector((36, 10, 10)), hr + Vector((32, 0, 2))], ('wire_red', 'wire_black', 'wire_white'), 1.7, 1.0, 5, 2)


def arm_mount(p):
    x, y, z = ARM
    p.beam((x - 26, y + 6, 77), (x - 26, y + 6, 224), (0, 1, 0), 24, 2, 'alu', 24, 4.5, 1.6)
    for s in (-1, 1):
        p.box((x - 26, y + 6 + s * 18, 78.4), (22, 14, 2.6), 'alu_mach', 0.5)
        p.screw((x - 26, y + 6 + s * 19, 79.7), Z, 2.8)
    servo(p, (x - 10, y, z), X, Z)
    p.box((x - 26, y - 7.6, z - 26), (22, 3, 44), 'alu_mach', 0.6)


def club():
    a, b = mecanum('wheel_fl', -1), mecanum('wheel_fr', 1)
    a.location, b.location = (-WX / 1000, WY / 1000, WR / 1000), (WX / 1000, WY / 1000, WR / 1000)
    parts = [a, b, link(b, 'wheel_bl', (-WX / 1000, -WY / 1000, WR / 1000)), link(a, 'wheel_br', (WX / 1000, -WY / 1000, WR / 1000))]
    p = Forge('body')
    chassis(p)
    fenders(p)
    towers(p)
    ball_path(p)
    plugs = launcher_drive(p)
    ip = intake_frame(p)
    electronics(p)
    wiring(p, plugs, ip)
    arm_mount(p)
    servo(p, (TOWER + 12, *FLAP), -X, -Z, horn=False)
    # feeder bearings and drive
    fy, fz = FEED
    for s in (-1, 1):
        p.plate(soften([(-48, -20), (-26, -20), (10, -14), (14, 0), (10, 14), (-26, 14), (-48, 8)], 6), [circle(0, 0, 7, seg(16))], 4, 'ano_black', frame((s * (TOWER - 5), fy, fz), Y, Z))
        p.screw((s * (TOWER + 2.5), fy - 40, fz + 1), X * s)
        p.screw((s * (TOWER + 2.5), fy - 40, fz - 13), X * s)
    servo(p, (TOWER + 4, fy, fz), -X, Z, horn=False)
    parts.append(p.finish())

    # intake: seven flexible star rollers
    ry, rz = ROLL
    p = Forge('intake', (0, ry, rz))
    p.cyl((-157, ry, rz), (161, ry, rz), 3.9, 'steel', 6)
    for i in range(6):
        x = -104 + i * 44
        cells = []
        for k in range(8):
            t = math.tau * (k + 0.34) / 8
            cells.append(soften([(r * math.cos(t + q), r * math.sin(t + q)) for r, q in ((12.5, -0.22), (22, -0.06), (22.5, 0.40), (12.5, 0.24))], [1.5, 2.5, 2.5, 1.5], 2))
        p.plate(star(31, 8, 0.86), [circle(0, 0, 7, seg(16))] + cells, 17, 'compliant', frame((x, ry, rz), Y, Z), 0.9)
        p.lathe((x - 10.5, ry, rz), X, [(7, 0), (8.6, 0.6), (8.6, 20.4), (7, 21)], 'black', seg(18))
        if i < 5:
            p.lathe((x + 10.5, ry, rz), X, [(6.2, 0), (6.2, 23)], 'alu_mach', seg(16))
    parts.append(p.finish(40))

    fy, fz = FLY
    for name, s in (('flywheel_1', -1), ('flywheel_2', 1)):
        x = s * 29
        p = Forge(name, (x, fy, fz))
        w = 34
        ribs = [(33, 0), (42.5, 0), (44, 1.2)]
        for k in range(5 if FINE else 0):
            z0 = 2.6 + k * 6.2
            ribs += [(45, z0), (45, z0 + 3.6), (43.4, z0 + 4.2), (43.4, z0 + 5.6)]
        ribs += [(45, w - 1.6), (42.5, w), (33, w)]
        p.lathe((x - w / 2, fy, fz), X, ribs, 'rubber', seg(56), caps=False)
        pockets = []
        for k in range(6):
            t = math.tau * k / 6
            pockets.append(soften([(r * math.cos(t + q), r * math.sin(t + q)) for r, q in ((12, -0.26), (28.5, -0.40), (28.5, 0.40), (12, 0.26))], [2, 3.5, 3.5, 2], 3))
        for e in (-1, 1):
            p.plate(circle(0, 0, 33.4, seg(56)), [circle(0, 0, 4, 12)] + pockets, 4, 'alu_mach', frame((x + e * 12, fy, fz), Y, Z), 0.6)
            p.lathe((x + e * 14, fy, fz), X * e, [(9.5, 0), (9.5, 4), (8.8, 4.8), (4, 4.8)], 'alu_mach', seg(24), caps=False)
            for k in range(6):
                t = math.tau * (k + 0.5) / 6
                p.screw((x + e * 14, fy + 24 * math.cos(t), fz + 24 * math.sin(t)), X * e, 2.4, 1.8)
        p.lathe((x - 10, fy, fz), X, [(33.2, 0), (33.2, 20)], 'dark', seg(40), caps=False)
        # one painted mark, so you can see it spin
        for e in (-1, 1):
            p.box((x + e * 17.2, fy + 38.5, fz), (0.6, 7, 5), 'flare', 0)
        parts.append(p.finish(40))

    yy, zz = FEED
    p = Forge('feeder', (0, yy, zz))
    p.cyl((-TOWER + 3, yy, zz), (TOWER - 3, yy, zz), 3.9, 'steel', 6)
    for x in (-24, 24):
        p.plate(star(21, 7, 0.80), [circle(0, 0, 6, seg(14))], 18, 'compliant', frame((x, yy, zz), Y, Z), 0.8)
        p.lathe((x - 11, yy, zz), X, [(6, 0), (7.6, 0.6), (7.6, 21.4), (6, 22)], 'black', seg(16))
    parts.append(p.finish())

    # flap: rests leaning forward, lifts to straight up
    py, pz = FLAP
    p = Forge('flap', (0, py, pz))
    t = math.radians(54)
    m = frame((0, py, pz), X, Vector((0, math.cos(t), math.sin(t))))
    w = 2 * TOWER - 10
    p.plate(rect(-w / 2, 3, w / 2, 66, 5), [], 3, 'smoke', m, 0)
    for lo, hi in ((3, 9), (58, 67)):
        p.plate(rect(-w / 2 - 0.5, lo, w / 2 + 0.5, hi, 2), [], 5.5, 'flare', m, 0.6)
    for x in (-w / 2 + 3, w / 2 - 3):
        p.plate(rect(x - 3.5, 3, x + 3.5, 66, 2), [], 5, 'ano_black', m, 0.6)
    p.cyl((-TOWER + 1, py, pz), (TOWER - 1, py, pz), 3.6, 'steel', seg(14))
    for x in (-40, 0, 40):
        for h in (6, 62):
            p.screw(m @ Vector((x, h, -2.8)), m.to_3x3() @ -Z, 2.4, 1.6)
    parts.append(p.finish())

    # two balls on their way through, for pictures only
    p = Forge('ball')
    for a, r in ((172, 77), ):
        c = (0, fy + r * math.cos(math.radians(a)), fz + r * math.sin(math.radians(a)))
        p.ball(c, 31.4, 'ball', 36, 20)
    p.ball((0, 140, 161), 35.5, 'ball', 36, 20)
    parts.append(p.finish())

    ax, ay, az = ARM
    p = Forge('arm', (ax, ay, az))
    p.beam((ax + 1, ay - 14, az), (ax + 1, ay + 218, az), (0, 0, -1), 24, 2, 'alu', 24, 4.5, 1.6)
    p.lathe((ax - 12.5, ay, az), X, [(9, 0), (9.6, 0.6), (9.6, 2)], 'alu_mach', seg(24))
    p.screw((ax + 13, ay, az), X, 3.4)
    wy = ay + 226
    p.box((ax + 1, wy - 4, az - 6), (26, 28, 14), 'black', 2)
    p.box((ax + 1, wy + 12, az - 6), (34, 8, 20), 'ano_black', 1.2)
    for e in (-1, 1):
        p.screw((ax + 1 + e * 9, wy - 6, az + 12), Z, 2.6)
    p.cable([(ax - 6, ay + 14, az - 6), (ax - 9, ay + 70, az - 11), (ax - 8, ay + 140, az - 11), (ax - 4, wy - 14, az - 8)], 1.4, 'wire_black', 5)
    parts.append(p.finish())
    for name, s in (('claw_l', -1), ('claw_r', 1)):
        piv = (ax + 1 + s * 9, wy + 18, az - 6)
        p = Forge(name, piv)
        prof = [(-5, -6), (6, -5), (17, 10), (18, 30), (4, 52), (-1.5, 52), (-1, 44), (7.5, 28), (6.5, 13), (-5, 5)]
        loop = soften([(s * a, b) for a, b in prof], [4, 5, 8, 8, 2, 1.5, 1, 7, 5, 3], 3)
        p.plate(loop, [circle(0, 0, 2.4, 10)], 16, 'flare', frame(piv, X, Y), 0.8)
        p.box((piv[0] + s * 1.0, piv[1] + 46.5, piv[2]), (3.2, 10, 15), 'rubber', 0.6)
        for e in (-1, 1):
            p.screw((piv[0], piv[1], piv[2] + e * 8), Z * e, 3.2)
        parts.append(p.finish())
    return parts


VIEWS = {   # camera, target, lens angle
    'front': ((-0.03, 1.55, 0.36), (0, 0, 0.19), 20), 'side': ((-1.6, 0.02, 0.34), (0, 0, 0.19), 20),
    'back': ((0.35, -1.5, 0.62), (0, 0, 0.17), 20), 'above': ((0.02, 0.05, 1.9), (0, 0.0, 0.1), 17),
    'hero': ((-0.95, 1.12, 0.62), (0, 0.01, 0.185), 22), 'close': ((-0.50, 0.52, 0.36), (-0.04, 0.10, 0.215), 26),
}


def shots(tag, names, size=(1200, 900), samples=56):
    for n in names:
        cam, look, fov = VIEWS[n]
        shoot(f'{tag}-{n}', size, cam, look, fov, samples=samples)


def make(parts, name, still, tag):
    """Checks the size, then bakes, exports and photographs the robot, as the command line asks."""
    lo = [min((o.matrix_world @ v.co)[i] for o in parts for v in o.data.vertices) for i in range(3)]
    hi = [max((o.matrix_world @ v.co)[i] for o in parts for v in o.data.vertices) for i in range(3)]
    print('bounds', [round(v, 3) for v in lo], [round(v, 3) for v in hi])
    print('triangles', tri_count(parts))
    if '--bake' in sys.argv:
        images = atlas(parts, name, 2048, still)
        export(name, parts)
        use_atlas(parts, images)
    if '--shots' in sys.argv:
        studio()
        shots(tag, [a[2:] for a in sys.argv if a[2:] in VIEWS] or list(VIEWS))
    if '--top' in sys.argv:      # the straight-down picture for the flat field
        for o in list(bpy.context.scene.objects):
            if o.type == 'LIGHT' or o.name == 'sweep':
                bpy.data.objects.remove(o)
        studio()
        bpy.data.objects.remove(bpy.data.objects['sweep'])
        tag = 'top-robot-' + name.split('-')[1]
        shoot(tag, (512, 512), (0, 0, 3), ortho=0.60, transparent=True, samples=96)
        webp(tag, q=88)
    if '--blend' in sys.argv:
        save_blend(name)


if __name__ == '__main__':
    reset()
    parts = club()
    if not FINE:
        ball = next(o for o in parts if o.name == 'ball')
        parts.remove(ball)
        bpy.data.objects.remove(ball)
    make(parts, 'robot-hero' if FINE else 'robot-club', {'body', 'flap', 'arm', 'claw_l', 'claw_r'}, ONLY[0] if ONLY else 'hero')
