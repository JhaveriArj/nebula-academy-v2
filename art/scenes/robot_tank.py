"""The two-motor practice robot: robot-tank.glb. It shares its parts with robot_club.py.
Always built light: run with --field. Millimetres, faces +Y, fits an 18 in square."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
if '--field' not in sys.argv:
    sys.argv.append('--field')
from robot_club import *

PIVOT = (0, -35, 226)


def traction(name):
    p = Forge(name)
    w = 36
    p.lathe((-w / 2, 0, 0), X, [(33, 0), (WR - 4, 0), (WR - 2, 2), (WR - 2, w - 2), (WR - 4, w), (33, w)], 'rubber', 36, caps=False)
    for k in range(30):       # tread blocks in two offset rows
        for s in (-1, 1):
            a = math.tau * (k + (0.5 if s > 0 else 0)) / 30
            p.box((s * w / 4, (WR - 1.2) * math.sin(a), (WR - 1.2) * math.cos(a)), (w * 0.43, 5.4, 2.6), 'rubber', 0, rot(X, -math.degrees(a)))
    pockets = []
    for k in range(5):
        t = math.tau * k / 5
        pockets.append(soften([(r * math.cos(t + q), r * math.sin(t + q)) for r, q in ((12.5, -0.34), (28, -0.46), (28, 0.46), (12.5, 0.34))], [2, 4, 4, 2], 3))
    for e in (-1, 1):
        p.plate(circle(0, 0, 33.4, 32), [circle(0, 0, 4, 10)] + pockets, 4, 'white', frame((e * 11, 0, 0), Y, Z), 0.5)
        p.lathe((e * 13, 0, 0), X * e, [(11, 0), (11, 5), (10, 6), (4, 6)], 'alu_mach', 18, caps=False)
        for k in range(5):
            t = math.tau * (k + 0.5) / 5
            p.screw((e * 13, 21 * math.cos(t), 21 * math.sin(t)), X * e, 3)
    p.lathe((-9, 0, 0), X, [(33.2, 0), (33.2, 18)], 'dark', 30, caps=False)
    p.cyl((-w / 2 - 6, 0, 0), (w / 2 + 6, 0, 0), 3.9, 'steel', 6)
    return p.finish(40)


def tank():
    a = traction('wheel_fl')
    a.location = (-WX / 1000, WY / 1000, WR / 1000)
    parts = [a] + [link(a, n, (x / 1000, y / 1000, WR / 1000)) for n, x, y in (('wheel_fr', WX, WY), ('wheel_bl', -WX, -WY), ('wheel_br', WX, -WY))]
    p = Forge('body')
    chassis(p)
    fenders(p)
    electronics(p)
    p.beam((-125, 180, 52), (125, 180, 52), (0, -1, 0))
    # front deck and the orange bar people steer by
    p.plate(rect(-122, 60, 122, 192, 10), [slot_hole(-96 + 48 * i, 84, -96 + 48 * i, 168, 11) for i in range(5)], 3, 'ano_black', frame((0, 0, 78), X, Y))
    p.plate(rect(-168, -15, 168, 15, 5), [slot_hole(-146 + i * 44, 0, -126 + i * 44, 0, 5) for i in range(7)], 5, 'flare', frame((0, 214, 112), X, Vector((0, 0.3, 0.95)).normalized()), 0.7)
    for s in (-1, 1):
        p.plate(soften([(150, 76), (196, 76), (218, 100), (214, 126), (196, 126), (180, 100)], [4, 8, 8, 4, 4, 14]), [], 4, 'flare', side(s * 140), 0.6)
        p.screw((s * 142, 162, 82), X * s)
        # arm tower
        p.beam((s * 40, -35, 78), (s * 40, -35, 246), (s, 0, 0), 32, 2.2, 'alu', 24, 6)
        p.plate(soften([(-86, 78), (16, 78), (4, 140), (-18, 214), (-52, 214), (-60, 140)], [8, 8, 14, 12, 12, 14]),
                [soften([(-70, 92), (0, 92), (-10, 134), (-52, 134)], 6), soften([(-49, 150), (-15, 150), (-24, 196), (-44, 196)], 6)], 4, 'flare', side(s * 58), 0.6)
        p.bearing((s * 56, -35, 226), X * s, 11, 4, 5)
        for z in (100, 142, 204):
            p.screw((s * 60, -35, z), X * s)
    p.pulley((72, -35, 226), X, 17)
    p.pulley((72, -100, 140), X, 11)
    p.belt((72, -100, 140), 11, (72, -35, 226), 17, X, 7)
    m = gearmotor(p, (62, -100, 140), (-1, 0, 0), 84, 18)
    p.plate(rect(-22, -62, 22, 22, 6), [circle(0, 0, 13, 12)], 4, 'ano_black', frame((64, -100, 140), Y, Z))
    p.cyl((-64, -35, 226), (84, -35, 226), 3.9, 'steel', 6)
    # distance sensor on the front bar
    p.box((0, 206, 134), (44, 12, 20), 'shell', 2)
    for x in (-9, 9):
        p.lathe((x, 212, 134), Y, [(6, 0), (6, 2.4), (5, 3)], 'lens', 16)
    hl, hr = Vector((-64, -58, 108)), Vector((62, -62, 104))
    p.loom([m, m + Vector((-14, 6, -10)), Vector((-50, -76, 128)), hl + Vector((8, 6, 10)), hl + Vector((8, 0, 2))], ('wire_red', 'wire_black'), 2, 1.5, 6, 1)
    p.loom([Vector((0, 199, 130)), Vector((8, 176, 92)), Vector((70, 80, 90)), Vector((84, -10, 96)), hr + Vector((20, 14, 10)), hr + Vector((18, 0, 2))], ('wire_blue', 'wire_white'), 1.8, 1.3, 6, 3)
    for s, h in ((-1, hl), (1, hr)):
        p.loom([Vector((s * 27, 150, 62)), Vector((s * 80, 110, 88)), Vector((s * 92, 20, 90)), h + Vector((-s * 8, 18, 12)), h + Vector((-s * 6, 0, 2))], ('wire_red', 'wire_black'), 2, 1.4, 6, 3)
    for i, c in enumerate(('wire_red', 'wire_black')):
        p.cable([(-60, -176 + i * 7, 126), (-84, -170 + i * 6, 136), (-100, -152, 126 + i * 2), (-92 + i * 8, -164 + i, 112)], 2.3, c, 6, ('b',))
    parts.append(p.finish())

    x, y, z = PIVOT
    p = Forge('arm', PIVOT)
    for s in (-1, 1):
        p.beam((s * 20, y - 24, z), (s * 20, y + 158, z), (s, 0, 0), 26, 2.2, 'alu', 24, 5)
        p.lathe((s * 33, y, z), X * s, [(10, 0), (10, 5), (9, 6), (4, 6)], 'alu_mach', 18, caps=False)
    p.box((0, y + 60, z), (30, 14, 18), 'ano_black', 1.4)
    p.box((0, y + 160, z), (66, 22, 28), 'black', 2.4)
    p.box((0, y + 173, z), (74, 6, 22), 'ano_black', 1.2)
    for e in (-1, 1):
        p.screw((e * 20, y + 158, z + 14), Z, 3.2)
    p.cable([(8, y + 6, z - 8), (4, y + 40, z - 16), (4, y + 110, z - 16), (6, y + 150, z - 12)], 1.8, 'wire_black', 5)
    parts.append(p.finish())
    for name, s in (('claw_l', -1), ('claw_r', 1)):
        piv = (s * 16, y + 181, z)
        p = Forge(name, piv)
        prof = [(-7, -8), (9, -7), (26, 16), (27, 44), (6, 74), (-3, 74), (-2, 62), (13, 42), (11, 20), (-7, 7)]
        p.plate(soften([(s * a, b) for a, b in prof], [5, 7, 12, 12, 3, 2, 1.5, 10, 8, 4], 3), [circle(0, 0, 3, 8)], 22, 'flare', frame(piv, X, Y), 0.9)
        p.box((piv[0] + s * 1.5, piv[1] + 66, piv[2]), (4.6, 14, 21), 'rubber', 0.8)
        for e in (-1, 1):
            p.screw((piv[0], piv[1], piv[2] + e * 11), Z * e, 4)
        parts.append(p.finish())
    return parts


if __name__ == '__main__':
    reset()
    make(tank(), 'robot-tank', {'body', 'arm', 'claw_l', 'claw_r'}, ONLY[0] if ONLY else 'tank')
