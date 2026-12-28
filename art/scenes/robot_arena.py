"""The arena's robots as a kit of parts: robot-arena.glb. The Garage's choices pick which parts are shown.
Our own designs, made from the same parts as robot_club.py. Always built light: run with --field.
Millimetres, faces +Y, fits an 18 in square. src/ui/arena/bots.ts puts the parts together.

  core                  frame, drive motors, electronics, battery, wires. Every robot has it.
  mec_*, grip_*         wheels
  body_<make>           the panels that give each robot its own shape
  frame_/roll_<width>   the pick-up: narrow, middle, wide
  tower_/fly_<kind>     the launcher: simple, steady, rapid, double
  feeder, ring, head    shared launcher parts, and the turning launcher
  mast, stage, claw     the arm that reaches up to a FLOWER"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
if '--field' not in sys.argv:
    sys.argv.append('--field')
import robot_club as rc
from robot_club import *
from robot_tank import traction

T = rc.TOWER = 78        # wide enough for two balls side by side on the ramp
WIDTHS = {'narrow': 130, 'middle': 175, 'wide': 212}
RING = 238               # height of the ring the head turns on


def sign(p, c, out, w=128, h=54):
    """The alliance sign: a red or blue sheet in a white frame, on two posts."""
    c, out = Vector(c), Vector(out)
    u = Z.cross(out).normalized()
    p.plate(rect(-w / 2 - 5, -h / 2 - 5, w / 2 + 5, h / 2 + 5, 7), [], 2.4, 'white', frame(c, u, Z), 0.4)
    p.plate(rect(-w / 2, -h / 2, w / 2, h / 2, 4), [], 1.6, 'sign', frame(c + out * 2, u, Z), 0.3)
    for e in (-1, 1):
        for k in (-1, 1):
            p.screw(c + out * 1.2 + u * e * (w / 2 + 1) + Z * k * (h / 2 + 1), out, 2.4, 1.6)


def strip(p, a, b):
    """A light strip in a black channel, facing out and up."""
    a, b = Vector(a), Vector(b)
    c, d = (a + b) / 2, b - a
    s = Vector((max(6, abs(d.x)), max(6, abs(d.y)), max(6, abs(d.z))))
    p.box(c, s, 'black', 1)
    p.box(c + Z * 3.2, Vector((max(3, s.x - 6), max(3, s.y - 6), 1.2)), 'led_team', 0)


def core():
    p = Forge('core')
    chassis(p)
    electronics(p)
    hl, hr = Vector((-64, -58, 108)), Vector((62, -62, 104))
    for s, h in ((-1, hl), (1, hr)):
        for y in (WY, -WY):
            a = Vector((s * 27, y, 62))
            mid = [Vector((s * 34, 118, 84)), Vector((s * 52, 40, 84)), Vector((s * 50, -20, 90))] if y > 0 else [Vector((s * 18, -166, 74)), Vector((s * 8, -160, 104))]
            end = [h + Vector((-s * 8, 16, 12)), h + Vector((-s * 6, 0, 2))] if y > 0 else [h + Vector((-s * 26, -118, 12)), h + Vector((-s * 14, -108, 3))]
            p.loom([a, *mid, *end], ('wire_red', 'wire_black'), 2.0, 1.4, 6, 3)
    for i, c in enumerate(('wire_red', 'wire_black')):
        p.cable([(-60, -176 + i * 7, 126), (-84, -170 + i * 6, 136), (-100, -152, 126 + i * 2), (-92 + i * 8, -164 + i, 112)], 2.3, c, 6, ('b',))
    p.loom([Vector((-34, -166, 108)), Vector((-20, -172, 118)), Vector((6, -172, 118)), Vector((30, -164, 105))], ('wire_white', 'wire_blue'), 1.8, 1.2, 5, 1)
    for s in (-1, 1):       # posts every body bolts to
        for y in (-150, -70, 70):
            p.box((s * 164, y, 88), (22, 14, 3), 'alu_mach', 0.6)
            p.box((s * 173, y, 104), (3, 14, 34), 'alu_mach', 0.6)
            p.screw((s * 158, y, 89.5), Z, 3.0)
    return p.finish()


def guard(p, out, r, holes, paint, x=178, t=3.2, bolts=()):
    for s in (-1, 1):
        p.plate(soften(out, r), holes, t, paint, side(s * x))
        for y, z in bolts:
            p.screw((s * (x + t / 2), y, z), X * s, 3.2)


def cut(y0, z0, y1, z1, slant=0, r=5):
    return soften([(y0 + slant, z0), (y1 + slant, z0), (y1 - slant, z1), (y0 - slant, z1)], r)


POSTS = ((-150, 111), (-70, 111), (70, 111))


def skirt(p, x, z0, z1, paint, lights=True):
    """An outer panel over the wheels, held by brackets that reach over them."""
    for s in (-1, 1):
        for y in (-100, 0, 100):
            p.box((s * (x + 176) / 2, y, 118), (x - 172, 16, 3), 'alu_mach', 0.5)
            p.screw((s * (x + 1.8), y, 126), X * s, 3.2)
            p.box((s * (x - 3), y, 124), (3, 16, 14), 'alu_mach', 0.5)


def bodies():
    made = []

    def new(name):
        p = Forge('body_' + name)
        made.append(p)
        return p

    # Sprout, the starter: open channel you can see through, flat brackets, a wooden back board. Nothing hidden.
    p = new('starter')
    for s in (-1, 1):
        p.beam((s * 164, -190, 124), (s * 164, 128, 124), (s, 0, 0), 32, 2.2, 'alu', 24, 6)
        p.plate(soften([(-196, 142), (-96, 142), (-104, 196), (-150, 214), (-196, 214)], [6, 10, 12, 10, 6]), [cut(-182, 156, -122, 196, 0)], 3, 'paint', side(s * 164))
        for y in (-184, -112):
            p.screw((s * 166, y, 150), X * s)
        p.box((s * 164, 120, 143), (26, 26, 5), 'trim', 1)
        sign(p, (s * 170, -150, 176), X * s, 74, 46)
    p.beam((-150, -202, 176), (150, -202, 176), (0, -1, 0), 32, 2.2, 'alu', 24, 6)
    strip(p, (-70, -206, 196), (70, -206, 196))

    # Comet, the quick one: thin swept plates with most of the metal cut away.
    p = new('quick')
    guard(p, [(-92, 34), (92, 34), (98, 82), (116, 106), (206, 106), (214, 114), (212, 128), (150, 152), (-120, 152), (-206, 196), (-220, 190), (-214, 106), (-116, 106), (-98, 82)],
          [6, 6, 12, 14, 4, 4, 6, 16, 40, 8, 6, 4, 14, 12],
          [soften([(-82, 44), (-30, 44), (-80, 88)], 5), soften([(-14, 44), (14, 44), (56, 94), (-56, 94)], 6), soften([(82, 44), (80, 88), (30, 44)], 5),
           cut(-8, 118, 56, 140, -8), soften([(84, 118), (170, 118), (140, 140), (76, 140)], 5), soften([(-200, 122), (-164, 122), (-172, 158), (-204, 176)], 6)], 'paint', bolts=POSTS)
    for s in (-1, 1):
        sign(p, (s * 182, -98, 131), X * s, 92, 34)
        p.plate(soften([(112, 96), (212, 96), (218, 104), (150, 104), (120, 100)], 3), [], 9, 'trim', side(s * 182), 0.8)
    strip(p, (-100, -222, 176), (100, -222, 176))
    p.tube([Vector((-178, -214, 180)), Vector((-120, -222, 172)), Vector((120, -222, 172)), Vector((178, -214, 180))], 5, 'ano_black', seg(14))

    # Orbit, the turret: a low round-shouldered hull with a flat deck for the ring.
    p = new('turret')
    guard(p, [(-214, 100), (214, 100), (218, 112), (190, 158), (150, 172), (-150, 172), (-196, 158), (-220, 112)], [5, 5, 10, 20, 24, 24, 20, 10],
          [circle(-118, 138, 20, 16), circle(118, 138, 20, 16)] + [slot_hole(-66 + 30 * i, 124, -66 + 30 * i, 152, 7) for i in range(2)] + [slot_hole(36 + 30 * i, 124, 36 + 30 * i, 152, 7) for i in range(2)], 'paint', x=176, bolts=POSTS)
    for s in (-1, 1):
        sign(p, (s * 181, 0, 146), X * s, 56, 34)
        p.plate(rect(-206, 100, 206, 108, 3), [], 12, 'trim', side(s * 184), 1)
    p.plate(rect(-172, -206, 172, -170, 10), [slot_hole(-140 + 40 * i, -188, -120 + 40 * i, -188, 5) for i in range(7)], 3, 'ano_black', frame((0, 0, 172), X, Y))

    # Gemini, two launchers: tall shoulder boxes, one behind each barrel.
    p = new('dual')
    guard(p, [(-214, 100), (206, 100), (212, 124), (120, 148), (60, 152), (20, 248), (-96, 262), (-200, 190), (-216, 130)], [5, 5, 12, 20, 26, 22, 26, 22, 14],
          [soften([(-180, 134), (-104, 134), (-104, 226), (-182, 176)], 9), soften([(-84, 134), (36, 134), (2, 232), (-84, 242)], 9)], 'paint', x=170, bolts=POSTS)
    for s in (-1, 1):
        p.plate(soften([(-88, 130), (40, 130), (4, 236), (-88, 246)], 9), [], 2, 'smoke', side(s * 168), 0)
        p.plate(soften([(-184, 130), (-100, 130), (-100, 232), (-186, 178)], 9), [], 2.4, 'trim', side(s * 167), 0.3)
        sign(p, (s * 175, 120, 124), X * s, 78, 32)
    p.standoff((-168, -96, 250), (-T - 4, -96, 250), 5)
    p.standoff((T + 4, -96, 250), (168, -96, 250), 5)
    strip(p, (-160, -206, 184), (160, -206, 184))

    # Trellis, for FLOWERS: a tall lattice back that braces the long arm.
    p = new('flower')
    guard(p, [(-212, 104), (204, 104), (210, 118), (150, 140), (-60, 140), (-120, 214), (-200, 226), (-216, 200)], [5, 5, 8, 14, 30, 24, 16, 10],
          [soften([(-198, 122), (-140, 122), (-198, 196)], 6), soften([(-120, 124), (-76, 124), (-128, 194), (-184, 206)], 6)], 'paint', x=172, bolts=POSTS)
    for s in (-1, 1):
        a, b = Vector((s * 166, -196, 212)), Vector((s * 100, 172, 286))
        p.tube([a, Vector((s * 150, -40, 246)), b], 5, 'trim', seg(14))
        sign(p, (s * 177, 60, 124), X * s, 104, 26)
        for q in (a, b):
            p.lathe(q, X * s, [(9, -4), (9, 4)], 'alu_mach', seg(18))
    p.beam((-160, -206, 214), (160, -206, 214), (0, -1, 0), 24, 2, 'alu', 24, 4.5, 1.6)
    strip(p, (-80, -210, 230), (80, -210, 230))

    # Anvil, the defender: thick plates right over the wheels, all the way round, with big bolts.
    p = new('steady')
    skirt(p, 224, 60, 156, 'paint')
    for s in (-1, 1):
        p.plate(soften([(-222, 58), (-206, 46), (-190, 100), (-108, 100), (-92, 40), (92, 40), (108, 100), (190, 100), (204, 60), (222, 74), (222, 128), (186, 162), (-186, 162), (-222, 140)], [6, 6, 26, 26, 8, 8, 26, 26, 6, 6, 14, 18, 18, 14]),
                [slot_hole(-52 + 52 * i, 66, -52 + 52 * i, 92, 8) for i in range(3)], 4.4, 'paint', side(s * 222.2), 1.0)
        for y in (-196, -150, 150, 196):
            p.nut((s * 224.2, y, 138), X * s, 6.5, 4)
        p.plate(rect(-206, 158, 206, 166, 3), [], 44, 'ano_black', side(s * 204), 1)
        sign(p, (s * 225.4, 0, 128), X * s, 118, 40)
    p.plate(soften([(-222, 58), (222, 58), (222, 142), (190, 162), (-190, 162), (-222, 142)], [6, 6, 12, 12, 12, 12]), [slot_hole(-150 + 60 * i, 84, -150 + 60 * i, 128, 9) for i in range(6)], 4.4, 'trim', frame((0, -225, 0), X, Z), 1.0)
    strip(p, (-150, -214, 168), (150, -214, 168))

    # Badger, tank drive: closed belt covers down each side, like a small bulldozer.
    p = new('tank')
    for s in (-1, 1):
        lp = soften([(-204, 14), (204, 14), (222, 40), (222, 96), (196, 122), (-196, 122), (-222, 96), (-222, 40)], [16, 16, 20, 30, 24, 24, 30, 20])
        p.plate(lp, [circle(y, WR, 17, seg(24)) for y in (-WY, 0, WY)] + [cut(-108, 34, -42, 96, 0, 12), cut(42, 34, 108, 96, 0, 12)], 4, 'paint', side(s * 224), 0.9)
        p.belt((s * 219, -WY, WR), 30, (s * 219, WY, WR), 30, X * s, 7)
        for y in (-WY, WY):
            p.pulley((s * 219, y, WR), X * s, 29, 8)
        for y in (-190, -75, 0, 75, 190):
            p.screw((s * 226, y, 108), X * s, 3.6)
        p.plate(rect(-190, 122, 190, 130, 3), [], 50, 'trim', side(s * 201), 1)
        p.tube([Vector((s * 196, -170, 126)), Vector((s * 196, -176, 186)), Vector((s * 188, -120, 204)), Vector((s * 176, 40, 150)), Vector((s * 176, 60, 126))], 6, 'ano_black', seg(14))
        sign(p, (s * 200, -120, 164), X * s, 84, 40)
    strip(p, (-150, -216, 140), (150, -216, 140))

    # Atlas, the all-rounder: smooth closed panels with a window, nothing to catch on.
    p = new('round')
    guard(p, [(-218, 100), (212, 100), (220, 116), (190, 150), (90, 160), (30, 196), (-60, 226), (-180, 226), (-218, 190)], [8, 8, 14, 30, 40, 60, 40, 34, 30],
          [soften([(-190, 128), (-6, 128), (-30, 176), (-74, 202), (-172, 202), (-190, 184)], [10, 10, 26, 20, 20, 14])], 'paint', x=177, bolts=((70, 111),))
    for s in (-1, 1):
        p.plate(soften([(-194, 124), (-2, 124), (-28, 180), (-72, 206), (-174, 206), (-194, 186)], 8), [], 2, 'smoke', side(s * 174), 0)
        p.plate(soften([(-214, 104), (204, 104), (212, 112), (190, 118), (-214, 118)], 4), [], 5, 'trim', side(s * 180), 0.8)
        sign(p, (s * 183, 116, 134), X * s, 104, 26)
    p.plate(soften([(-176, 104), (176, 104), (176, 196), (150, 222), (-150, 222), (-176, 196)], [6, 6, 20, 16, 16, 20]), [slot_hole(-90 + 36 * i, 190, -90 + 36 * i, 206, 6) for i in range(6)], 3, 'paint', frame((0, -221, 0), X, Z))
    strip(p, (-120, -216, 230), (120, -216, 230))
    return [p.finish() for p in made]


def intake(kind):
    ry, rz = ROLL
    w = WIDTHS[kind]
    p = Forge('frame_' + kind)
    for s in (-1, 1):
        out = [(108, 78), (176, 78), (222, 86), (226, 112), (212, 136), (150, 140), (116, 118)]
        if w > 180:       # ahead of the wheels
            out = [(196, 60), (222, 70), (227, 112), (214, 140), (196, 140), (188, 120)]
        holes = [circle(ry, rz, 11 if w < 180 else 8, seg(24))] + ([soften([(124, 88), (166, 88), (178, 104), (170, 126), (140, 126)], 7)] if w < 180 else [])
        p.plate(soften(out, 6), holes, 4, 'ano_black', side(s * w), 0.6)
        p.bearing((s * (w + 2), ry, rz), X * s, 11 if w < 180 else 8, 4, 5)
        if w > 160:       # arms from the frame out to the plate
            p.box((s * (150 + w) / 2, 196 if w > 180 else 178, 126 if w > 180 else 96), (abs(w - 150) + 10, 12, 4), 'alu_mach', 0.6)
            p.box((s * 150, 184, 100), (6, 22, 56), 'alu_mach', 0.8)
        else:
            p.box((s * 141, 142, 76), (24, 44, 4), 'alu_mach', 0.6)
        for y in (120, 190) if w < 180 else (200,):
            p.screw((s * (w + 2), y, 84), X * s, 3)
    n = int(w // 19)
    slots = [slot_hole(-w + 14 + i * 38, 0, -w + 30 + i * 38, 0, 4.5) for i in range(int((2 * w - 40) // 38) + 1)]
    p.plate(rect(-w, -13, w, 13, 4), slots, 4, 'paint', frame((0, 212, 132), X, Vector((0, 0.35, 0.94)).normalized()), 0.7)
    q = min(w, 150) - 14
    p.pulley((-q, ry, rz), X, 14, 9)
    m = gearmotor(p, (-q + 10, 150, 112), (1, 0, 0), 58, 14)
    p.pulley((-q, 150, 112), X, 11, 9)
    p.belt((-q, 150, 112), 11, (-q, ry, rz), 14, X, 7)
    hl = Vector((-64, -58, 108))
    p.loom([m, m + Vector((4, -14, 6)), Vector((-100, 96, 108)), Vector((-118, 40, 98)), Vector((-108, -30, 112)), hl + Vector((-26, 12, 10)), hl + Vector((-28, 0, 2))], ('wire_red', 'wire_black'), 2.0, 1.3, 6, 3)
    a = p.finish()
    # flexible star rollers, smaller where they pass the wheels
    p = Forge('roll_' + kind, (0, ry, rz))
    p.cyl((-w - 4, ry, rz), (w + 4, ry, rz), 3.9, 'steel', 6)
    k = max(4, int(2 * (w - 18) / 44) + 1)
    k -= k % 2
    for i in range(k):
        x = (i - (k - 1) / 2) * 44
        r = 25 if abs(x) > 168 else 31
        cells = []
        for j in range(8):
            t = math.tau * (j + 0.34) / 8
            cells.append(soften([(q * math.cos(t + d), q * math.sin(t + d)) for q, d in ((r * 0.4, -0.22), (r * 0.71, -0.06), (r * 0.72, 0.40), (r * 0.4, 0.24))], [1.5, 2.5, 2.5, 1.5], 2))
        p.plate(star(r, 8, 0.86), [circle(0, 0, 7, seg(16))] + cells, 17, 'compliant', frame((x, ry, rz), Y, Z), 0.9)
        p.lathe((x - 10.5, ry, rz), X, [(7, 0), (8.6, 0.6), (8.6, 20.4), (7, 21)], 'black', seg(18))
        if i < k - 1:
            p.lathe((x + 10.5, ry, rz), X, [(6.2, 0), (6.2, 23)], 'alu_mach', seg(16))
    return [a, p.finish(40)]


def wheel(p, x, c, w, r=45, hub_='alu_mach'):
    """One launcher wheel: a rubber tyre on a hub with holes."""
    y, z = c
    p.lathe((x - w / 2, y, z), X, [(r * 0.74, 0), (r - 2, 0), (r, 2), (r, w / 2 - 1.5), (r - 1.2, w / 2), (r, w / 2 + 1.5), (r, w - 2), (r - 2, w), (r * 0.74, w)], 'rubber', seg(56), caps=False)
    pockets = []
    for k in range(6):
        t = math.tau * k / 6
        pockets.append(soften([(q * r / 45 * math.cos(t + d), q * r / 45 * math.sin(t + d)) for q, d in ((12, -0.26), (28.5, -0.40), (28.5, 0.40), (12, 0.26))], [2, 3.5, 3.5, 2], 2))
    for e in (-1, 1):
        p.plate(circle(0, 0, r * 0.745, seg(56)), [circle(0, 0, 4, 12)] + pockets, 3, hub_, frame((x + e * (w / 2 - 4), y, z), Y, Z), 0.5)
        p.box((x + e * (w / 2 + 0.2), y + r * 0.86, z), (0.6, 6, 4), 'white', 0)     # a painted mark, so you can see it spin
    p.lathe((x - w / 2 + 6, y, z), X, [(r * 0.738, 0), (r * 0.738, w - 12)], 'dark', seg(40), caps=False)


def launcher(kind):
    fy, fz = FLY
    p = Forge('tower_' + kind)
    towers(p, {'simple': 'alu', 'double': 'trim'}.get(kind, 'paint'), kind != 'simple')
    ball_path(p)
    plugs = launcher_drive(p, 60, (-1,) if kind == 'simple' else (-1, 1))
    hl, hr = Vector((-64, -58, 108)), Vector((62, -62, 104))
    for s, e, h in zip((-1, 1), plugs, (hl, hr)):
        p.loom([e, e + Vector((s * 2, -12, 6)), Vector((s * 150, -34, 134)), Vector((s * 112, -46, 128)), h + Vector((s * 22, 14, 14)), h + Vector((s * 18, 0, 2))], ('wire_red', 'wire_black', 'wire_white'), 2.4, 1.35, 6, 3)
    if kind != 'simple':
        p.cable([(-30, -20, 372), (-48, -36, 366), (-78, -42, 330), (-96, -84, 232), (-98, -140, 158), (-86, -168, 122), (-80, -166, 110)], 1.7, 'wire_blue', 6, ('b',))
    if kind == 'simple':       # one motor, so the other side only has a bearing cap and a brace
        p.lathe((T + 4, fy, fz), X, [(16, 0), (16, 3), (9, 6), (4, 6)], 'alu_mach', seg(24))
        p.beam((T + 14, -30, 84), (T + 14, -30, 300), (1, 0, 0), 24, 2, 'alu', 24, 4.5, 1.6)
    if kind == 'steady':       # a heavy brass disc on each side keeps the speed steady
        for s in (-1, 1):
            p.lathe((s * (T + 27), fy, fz), X * s, [(4, 0), (41, 0), (42, 1), (42, 9), (41, 10), (30, 10), (28, 6), (14, 6), (12, 10), (4, 10)], 'gold', seg(60))
            for k in range(6):
                t = math.tau * k / 6
                p.screw((s * (T + 37), fy + 35 * math.cos(t), fz + 35 * math.sin(t)), X * s, 2.8)
    if kind == 'rapid':        # a belt ties the feeder to the launcher, so balls follow each other quickly
        for s in (-1, 1):
            p.pulley((s * (T + 24), *FEED), X * s, 13, 8)
            p.belt((s * (T + 24), *FEED), 13, (s * (T + 24), fy, fz), 13, X * s, 6)
            p.pulley((s * (T + 24), fy, fz), X * s, 13, 8)
    if kind == 'double':       # a wall down the middle makes two barrels
        n = 7
        arc = [(fy + 107 * math.cos(math.radians(160 + 65 * i / n)), fz + 107 * math.sin(math.radians(160 + 65 * i / n))) for i in range(n + 1)]
        p.plate(soften(arc + [(150, 102), (176, 112), (120, 214), (70, 262), (60, 320)], 4), [], 4, 'paint', side(0), 0.6)
    for s in (-1, 1):
        y, z = FEED
        p.plate(soften([(-48, -20), (-26, -20), (10, -14), (14, 0), (10, 14), (-26, 14), (-48, 8)], 6), [circle(0, 0, 7, seg(16))], 4, 'ano_black', frame((s * (T - 5), y, z), Y, Z))
        p.screw((s * (T + 2.5), y - 40, z + 1), X * s)
    servo(p, (T + 4, *FEED), -X, Z, horn=False)
    a = p.finish()
    p = Forge('fly_' + kind, (0, fy, fz))
    for x, w in {'simple': ((0, 40),), 'steady': ((-37, 44), (37, 44)), 'rapid': ((-52, 24), (-22, 24), (22, 24), (52, 24)), 'double': ((-55, 22), (-22, 22), (22, 22), (55, 22))}[kind]:
        wheel(p, x, (fy, fz), w)
    p.cyl((-T + 3, fy, fz), (T - 3, fy, fz), 5, 'steel', 6)
    return [a, p.finish(40)]


def feeder():
    y, z = FEED
    p = Forge('feeder', (0, y, z))
    p.cyl((-T + 3, y, z), (T - 3, y, z), 3.9, 'steel', 6)
    for x in (-37, 37):
        p.plate(star(21, 7, 0.80), [circle(0, 0, 6, seg(14))], 18, 'compliant', frame((x, y, z), Y, Z), 0.8)
        p.lathe((x - 11, y, z), X, [(6, 0), (7.6, 0.6), (7.6, 21.4), (6, 22)], 'black', seg(16))
    return p.finish()


def turret():
    """The hopper under the ring, the ring with its teeth, and the head that turns on it."""
    p = Forge('ring')
    p.plate(rect(-94, -118, 94, 96, 8), [], 3, 'clear', frame((0, 0, 128), X, Y), 0)
    for s in (-1, 1):
        p.plate(soften([(-118, 126), (116, 126), (196, 60), (202, 70), (150, 150), (100, 222), (-118, 222)], 6), [], 3, 'clear', side(s * 94), 0)
        for y in (-128, 118):
            p.beam((s * 128, y, 78), (s * 128, y, 222), (s, 0, 0), 24, 2, 'alu', 24, 4.5, 1.6)
    p.plate([(-90, 100), (90, 100), (90, -10), (-90, -10)][::-1], [], 3, 'clear', frame((0, 100, 128), X, Vector((0, -0.75, 0.66)).normalized()), 0)
    p.plate(soften([(-150, -146), (150, -146), (150, 136), (-150, 136)], 16), [circle(0, 0, 92, 32)] + [circle(x, y, 13, 12) for x in (-126, 126) for y in (-112, 104)], 5, 'ano_black', frame((0, 0, 225), X, Y), 0.8)
    for k in range(12):
        t = math.tau * k / 12
        p.screw((104 * math.cos(t), 104 * math.sin(t), 228), Z, 2.8)
    p.lathe((0, 0, 228), Z, [(96, 0), (118, 0), (118, 7), (96, 7)], 'alu_mach', 40, caps=False)
    n = 72
    teeth = [(r * math.cos(math.tau * (k + d) / n), r * math.sin(math.tau * (k + d) / n)) for k in range(n) for r, d in ((124, 0), (130, 0.2), (130, 0.5), (124, 0.7))]
    p.plate(teeth, [circle(0, 0, 112, 40)], 6, 'black', frame((0, 0, 233), X, Y), 0.3)
    p.pulley((-140, -58, 233), Z, 11, 10)
    m = gearmotor(p, (-140, -58, 222), -Z, 78, 12)
    hl = Vector((-64, -58, 108))
    p.loom([m, m + Vector((14, -4, -6)), Vector((-116, -84, 120)), hl + Vector((-26, 12, 10)), hl + Vector((-28, 0, 2))], ('wire_red', 'wire_black', 'wire_white'), 2.0, 1.3, 6, 2)
    ring = p.finish()

    W, wy, wz = 46, 58, RING + 88
    p = Forge('head', (0, 0, RING))
    p.plate(circle(0, 0, 116, 40), [circle(0, -8, 42, 24)], 5, 'ano_black', frame((0, 0, RING + 1), X, Y), 0.8)
    out = [(-84, RING + 4), (92, RING + 4), (104, RING + 40), (104, RING + 112), (84, RING + 138), (20, RING + 142), (-44, RING + 134), (-62, RING + 90)]
    holes = [circle(wy, wz, 11, seg(24)), soften([(-58, RING + 18), (10, RING + 18), (-42, RING + 74)], 7), soften([(38, RING + 18), (84, RING + 18), (92, RING + 36), (48, RING + 34)], 5)]
    for s in (-1, 1):
        p.plate(soften(out, [6, 6, 16, 16, 14, 12, 16, 24]), holes, 5, 'paint', side(s * W), 0.7)
        p.bearing((s * (W + 2.5), wy, wz), X * s, 11, 4, 5)
        for a in (165, 185, 205):
            a = math.radians(a)
            p.screw((s * (W + 2.5), wy + 100 * math.cos(a), wz + 100 * math.sin(a)), X * s, 2.7)
        p.box((s * (W + 14), -30, RING + 6), (24, 40, 4), 'alu_mach', 0.6)
        p.box((s * (W + 14), 70, RING + 6), (24, 30, 4), 'alu_mach', 0.6)
        strip(p, (s * (W + 2), -30, RING + 142), (s * (W + 2), 60, RING + 148))
    n = 9
    pts = [(wy + 98 * math.cos(math.radians(150 + 78 * i / n)), wz + 98 * math.sin(math.radians(150 + 78 * i / n))) for i in range(n + 1)]
    p.plate(soften(pts + [(wy + 101 * math.cos(math.radians(228 - 78 * i / n)), wz + 101 * math.sin(math.radians(228 - 78 * i / n))) for i in range(n + 1)], 0.1, 1), [], 2 * W - 6, 'clear', side(0), 0)
    for y, z in ((90, RING + 24), (-58, RING + 100), (86, RING + 128)):
        p.standoff((-W + 2.5, y, z), (W - 2.5, y, z), 5)
    p.pulley((W + 14, wy, wz), X, 15)
    p.pulley((W + 14, -34, RING + 66), X, 19)
    p.belt((W + 14, -34, RING + 66), 19, (W + 14, wy, wz), 15, X)
    p.plate(rect(-24, -24, 24, 24, 7), [circle(0, 0, 13, 16)], 4, 'ano_black', frame((W + 22, -34, RING + 66), Y, Z))
    m = gearmotor(p, (W + 24, -34, RING + 66), X, 44, 14)
    p.lathe((-W - 5, wy, wz), -X, [(4, 0), (38, 0), (39, 1), (39, 9), (38, 10), (28, 10), (26, 6), (12, 6), (10, 10), (4, 10)], 'gold', 48)
    camera(p, (0, 74, RING + 158))
    p.cable([m, m + Vector((-6, -20, -10)), Vector((60, -70, RING + 30)), Vector((20, -78, RING + 6))], 2.2, 'wire_black', 6)
    head = p.finish()
    p = Forge('fly_head', (0, wy, wz))
    wheel(p, 0, (wy, wz), 52, 42)
    p.cyl((-W + 3, wy, wz), (W - 3, wy, wz), 5, 'steel', 6)
    return [ring, head, p.finish(40)]


def arm():
    """Two pairs of rails that slide up inside each other, and a claw that folds flat against them."""
    y = 178
    p = Forge('mast')
    for s in (-1, 1):
        p.beam((s * 104, y, 76), (s * 104, y, 296), (0, 1, 0), 20, 2, 'alu', 24, 4, 1.5)
        p.box((s * 118, y - 8, 84), (34, 26, 6), 'alu_mach', 0.8)
        p.pulley((s * 104, y - 16, 288), X, 8, 6)
    p.box((0, y - 8, 292), (228, 5, 16), 'ano_black', 0.8)
    a = p.finish()
    p = Forge('stage', (0, y, 90))
    for s in (-1, 1):
        p.beam((s * 104, y + 7, 90), (s * 104, y + 7, 296), (0, 1, 0), 14, 1.6, 'alu_mach', 24, 3, 1.2)
        p.box((s * 104, y + 7, 92), (18, 18, 8), 'black', 1)
        p.cable([(s * 95, y + 2, 94), (s * 95, y + 2, 290)], 1.2, 'wire_white', 5)
    b = p.finish()
    p = Forge('carriage', (0, y, 300))
    p.box((0, y + 14, 300), (226, 7, 18), 'trim', 1)
    for s in (-1, 1):
        p.box((s * 104, y + 10, 300), (20, 16, 34), 'black', 1.4)
        p.screw((s * 104, y + 18, 308), Y)
    servo(p, (30, y + 20, 300), X, Z)
    c = p.finish()
    # Points straight out at the ball. bots.ts folds it up when the arm is down.
    p = Forge('claw', (0, y + 20, 300))
    p.cyl((-44, y + 20, 300), (44, y + 20, 300), 5, 'steel', 6)
    p.box((0, y + 32, 300), (70, 16, 16), 'ano_black', 1.4)
    for s in (-1, 1):
        prof = [(26, 34), (38, 32), (50, 62), (50, 104), (34, 138), (26, 134), (38, 102), (38, 66)]
        p.plate(soften([(s * u, y + v) for u, v in prof], [4, 5, 14, 14, 4, 3, 12, 10], 3), [], 16, 'paint', frame((0, 0, 300), X, Y), 0.8)
        p.box((s * 37, y + 84, 300), (4, 30, 15), 'rubber', 0.8)
        p.screw((s * 34, y + 40, 308.5), Z, 3)
    return [a, b, c, p.finish()]


def kit_of_parts():
    a, b = mecanum('mec_fl', -1), mecanum('mec_fr', 1)
    a.location, b.location = (-WX / 1000, WY / 1000, WR / 1000), (WX / 1000, WY / 1000, WR / 1000)
    parts = [a, b, link(b, 'mec_bl', (-WX / 1000, -WY / 1000, WR / 1000)), link(a, 'mec_br', (WX / 1000, -WY / 1000, WR / 1000))]
    g = traction('grip_fl')
    g.location = (-WX / 1000, WY / 1000, WR / 1000)
    parts += [g] + [link(g, 'grip_' + n, (x / 1000, y / 1000, WR / 1000)) for n, x, y in (('fr', WX, WY), ('bl', -WX, -WY), ('br', WX, -WY))]
    parts += [core(), *bodies(), feeder(), *turret(), *arm()]
    for k in WIDTHS:
        parts += intake(k)
    for k in ('simple', 'steady', 'rapid', 'double'):
        parts += launcher(k)
    return parts


STOCK = {   # wheels, pick-up, launcher, colours: the same as STOCK in src/sim/arena/builds.ts
    'starter': ('mec', 'narrow', 'simple', '#8d959e', '#e8b21d'), 'quick': ('mec', 'wide', 'rapid', '#e8520f', '#1a1c20'),
    'turret': ('mec', 'middle', 'head', '#0f8f8a', '#d9dcde'), 'dual': ('mec', 'wide', 'double', '#6a3fb0', '#8d959e'),
    'flower': ('mec', 'narrow', 'simple', '#3b9a3f', '#d9dcde'), 'steady': ('mec', 'wide', 'rapid', '#1a1c20', '#e8520f'),
    'tank': ('grip', 'wide', 'steady', '#e8b21d', '#1a1c20'), 'round': ('mec', 'middle', 'steady', '#d9dcde', '#0f8f8a')}


def shown(make):
    w, i, l, *_ = STOCK[make]
    names = {'core', 'body_' + make, 'frame_' + i, 'roll_' + i, 'mast', 'stage', 'carriage', 'claw'} | {f'{w}_{k}' for k in ('fl', 'fr', 'bl', 'br')}
    return names | ({'ring', 'head', 'fly_head'} if l == 'head' else {'tower_' + l, 'fly_' + l, 'feeder'})


if __name__ == '__main__':
    reset()
    parts = kit_of_parts()
    print('triangles', {m: tri_count([o for o in parts if o.name in shown(m)]) for m in STOCK})
    for m in STOCK:
        own = [o for o in parts if o.name in shown(m) and o.name != 'claw']
        co = [o.matrix_world @ v.co for o in own for v in o.data.vertices]
        print('size', m, [round(max(c[i] for c in co) - min(c[i] for c in co), 3) for i in range(3)], 'low', round(min(c.z for c in co), 3))
    if '--bake' in sys.argv:
        images = atlas(parts, 'robot-arena', 3072, set(), 86)
        export('robot-arena', parts)
    if '--shots' in sys.argv:
        studio()
        claw = bpy.data.objects['claw']
        claw.rotation_euler.x = math.radians(84)
        for m in [k for k in STOCK if '--' + k in sys.argv] or list(STOCK):
            for o in parts:
                o.hide_render = o.name not in shown(m)
            for name, c in zip(('paint', 'trim', 'sign'), (*STOCK[m][3:5], '#c4161c')):
                MATS[name].node_tree.nodes  # keep the worn look, swap the colour underneath
                b = next(n for n in MATS[name].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
                k = MATS[name].node_tree
                src = b.inputs['Base Color'].links[0].from_socket if b.inputs['Base Color'].links else None
                t = k.nodes.get('tint') or k.nodes.new('ShaderNodeMix')
                if t.name != 'tint':
                    t.name, t.data_type, t.blend_type = 'tint', 'RGBA', 'MULTIPLY'
                    t.inputs[0].default_value = 1
                    k.links.new(src, next(s for s in t.inputs if s.enabled and s.name == 'A'))
                    k.links.new(next(s for s in t.outputs if s.enabled), b.inputs['Base Color'])
                next(s for s in t.inputs if s.enabled and s.name == 'B').default_value = (*[v / 0.323 for v in lin(c)], 1)
            shoot(f'arena-{m}', (900, 700), (-0.95, 1.12, 0.62), (0, 0.01, 0.185), 24, samples=24)
