"""robot-club.glb and robot-tank.glb, plus their straight-down pictures.
Part names and pivots follow docs/ART_PIPELINE.md. A robot faces +Y and fits an 18 in square."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

H = 0.4572 / 2          # half the footprint
WR = 0.048              # 96 mm wheels
WX, WY = 0.2015, 0.150   # wheel centres


def channel(p, a, b, w=0.034, h=0.048, material='alu', holes=True):
    """An aluminium beam along X or Y with a row of dark holes on its sides and top."""
    a, b = Vector(a), Vector(b)
    d = (b - a)
    along_x = abs(d.x) > abs(d.y)
    L = d.length
    c = (a + b) / 2
    p.box(c, (L, w, h) if along_x else (w, L, h), material, 0.0022)
    if not holes:
        return
    n = max(2, int(L / 0.032))
    t = d.normalized()
    side = Y if along_x else X
    for i in range(n):
        q = a + t * (L * (i + 0.5) / n)
        for s in (-1, 1):
            p.disc(q + side * s * (w / 2 + 0.0004), side * s, 0.0085, 'hole', 6)
        p.disc(q + Z * (h / 2 + 0.0004), Z, 0.0075, 'hole', 6)


def motor(p, c, axis, length=0.075):
    """A gearmotor: silver gearbox, yellow band, black can."""
    c, axis = Vector(c), Vector(axis).normalized()
    p.cyl(c, c + axis * length * 0.42, 0.0185, 'steel', 14, 0.002)
    p.cyl(c + axis * length * 0.42, c + axis * length * 0.52, 0.0188, 'motor', 14)
    p.cyl(c + axis * length * 0.52, c + axis * length, 0.0175, 'black', 14, 0.002)


def mecanum(name, hand):
    """hand +1: the roller on top of the wheel points forward-right. -1: forward-left."""
    p = Part(name)
    w = 0.038
    for s in (-1, 1):
        prof = [(0.008, 0), (0.035, 0), (0.0365, 0.0015), (0.0365, 0.003), (0.008, 0.003)]
        p.lathe((s * w / 2 - 0.0015, 0, 0), X, prof, 'alu', 20, False)
        for k in range(6):
            a = math.tau * k / 6
            p.disc((s * (w / 2 + 0.0018), 0.022 * math.cos(a), 0.022 * math.sin(a)), X * s, 0.0062, 'hole', 6)
        p.cyl((s * (w / 2 + 0.001), 0, 0), (s * (w / 2 + 0.006), 0, 0), 0.0085, 'steel', 6)
    p.cyl((-w / 2, 0, 0), (w / 2, 0, 0), 0.013, 'alu_dark', 10)
    n = 9
    for k in range(n):
        a = math.tau * k / n
        out = Vector((0, math.sin(a), math.cos(a)))
        tan = Vector((0, math.cos(a), -math.sin(a)))
        ax = (X * hand + tan).normalized()
        L = 0.050
        prof = [(0.0055, 0), (0.0088, L * 0.2), (0.0105, L * 0.5), (0.0088, L * 0.8), (0.0055, L)]
        p.lathe(out * (WR - 0.0105) - ax * L / 2, ax, prof, 'roller' if k % 3 else 'white', 8)
    return p.finish(48)


def traction(name):
    p = Part(name)
    w = 0.036
    p.lathe((-w / 2, 0, 0), X, [(0.034, 0), (WR - 0.003, 0), (WR, 0.003), (WR, w - 0.003), (WR - 0.003, w), (0.034, w)],
            'rubber', 28, False)
    for k in range(22):
        a = math.tau * k / 22
        p.box((0, WR * math.sin(a), WR * math.cos(a)), (w * 0.96, 0.0045, 0.003), 'rubber', 0, rot(X, -math.degrees(a)))
    p.lathe((-w / 2 + 0.004, 0, 0), X, [(0.007, 0), (0.0345, 0), (0.0345, w - 0.008), (0.007, w - 0.008)], 'white', 20, False)
    for s in (-1, 1):
        for k in range(5):
            a = math.tau * k / 5
            p.disc((s * (w / 2 - 0.0035), 0.021 * math.cos(a), 0.021 * math.sin(a)), X * s, 0.0085, 'hole', 7)
        p.cyl((s * (w / 2 - 0.004), 0, 0), (s * (w / 2 + 0.004), 0, 0), 0.009, 'steel', 6)
    return p.finish(48)


def wheels(kind):
    out = []
    if kind == 'club':
        # Seen from above the rollers make an X.
        neg, pos = mecanum('wheel_fl', -1), mecanum('wheel_fr', 1)
        neg.location, pos.location = (-WX, WY, WR), (WX, WY, WR)
        out = [neg, pos, link(pos, 'wheel_bl', (-WX, -WY, WR)), link(neg, 'wheel_br', (WX, -WY, WR))]
    else:
        a = traction('wheel_fl')
        a.location = (-WX, WY, WR)
        out = [a] + [link(a, n, l) for n, l in (('wheel_fr', (WX, WY, WR)), ('wheel_bl', (-WX, -WY, WR)), ('wheel_br', (WX, -WY, WR)))]
    return out


def side_plate(p, x, top, nose):
    """A black polycarbonate side plate, cut away around the wheels."""
    prof = [(-H + 0.004, 0.062), (-H + 0.004, top - 0.02), (-H + 0.024, top), (H - 0.05, top), (H - 0.004, nose), (H - 0.004, 0.066)]
    prof += [(0.10, 0.030), (-0.10, 0.030), (-H + 0.004, 0.066)]
    p.prism(list(reversed(prof)), 0.004, 'black', frame((x, 0, 0), Y, Z))


def electronics(p, hub, battery):
    x, y, z = hub
    p.box((x, y, z + 0.0145), (0.103, 0.142, 0.029), 'black', 0.004)
    p.box((x, y, z + 0.030), (0.078, 0.10, 0.003), 'alu_dark', 0.001)
    for i in range(4):
        p.box((x - 0.036 + i * 0.024, y - 0.0635, z + 0.0305), (0.015, 0.010, 0.006), 'white', 0.001)
        p.box((x - 0.036 + i * 0.024, y + 0.0635, z + 0.0305), (0.015, 0.010, 0.006), 'hole', 0.001)
    x, y, z = battery
    p.box((x, y, z + 0.022), (0.135, 0.050, 0.044), 'wire_black', 0.006)
    p.box((x, y, z + 0.022), (0.062, 0.0506, 0.0446), 'white', 0.006)
    p.box((x - 0.05, y, z + 0.0225), (0.012, 0.054, 0.049), 'flare', 0.003)


def base(p):
    for s in (-1, 1):
        channel(p, (s * 0.142, -H + 0.012, 0.074), (s * 0.142, H - 0.030, 0.074))
        p.cyl((s * 0.142, WY, WR), (s * WX, WY, WR), 0.004, 'steel', 6)
        p.cyl((s * 0.142, -WY, WR), (s * WX, -WY, WR), 0.004, 'steel', 6)
        for y in (WY - 0.002, -WY + 0.002):
            motor(p, (s * 0.124, y, WR + 0.004), (-s, 0, 0), 0.078)
    channel(p, (-0.125, -0.206, 0.074), (0.125, -0.206, 0.074))
    channel(p, (-0.125, -0.03, 0.074), (0.125, -0.03, 0.074), holes=False)
    p.box((0, -0.085, 0.0995), (0.25, 0.225, 0.003), 'black', 0.001)


def bumper(p, z=0.115):
    """The orange front. It wraps the corners so it shows from above, the side and behind."""
    p.box((0, H - 0.010, z), (2 * H - 0.012, 0.020, 0.030), 'flare', 0.005)
    for s in (-1, 1):
        p.box((s * (H - 0.011), H - 0.042, z), (0.012, 0.050, 0.030), 'flare', 0.004)


def claw(p_arm_end, scale=1.0):
    """Two fingers with their pivots at the wrist."""
    out = []
    x, y, z = p_arm_end
    for name, s in (('claw_l', -1), ('claw_r', 1)):
        piv = (x + s * 0.012 * scale, y, z)
        p = Part(name, piv)
        L = 0.058 * scale
        prof = [(0, -0.007), (0.012, 0.004), (0.017, 0.028), (0.006, L), (0.001, L), (0.008, 0.028), (0.002, 0.010), (-0.006, 0.006)]
        poly = [(s * a * scale, b) for a, b in prof]
        if s < 0:
            poly.reverse()
        p.prism(poly, 0.020 * scale, 'flare', frame(piv, X, Y))
        p.cyl((piv[0], piv[1], z - 0.013), (piv[0], piv[1], z + 0.013), 0.006, 'steel', 8)
        out.append(p.finish())
    return out


def club():
    parts = wheels('club')
    p = Part('body')
    base(p)
    for s in (-1, 1):
        side_plate(p, s * 0.1625, 0.150, 0.128)
        # launcher tower
        channel(p, (s * 0.098, 0.028, 0.110), (s * 0.098, 0.030, 0.110), holes=False)
        p.box((s * 0.098, 0.030, 0.232), (0.012, 0.050, 0.262), 'alu', 0.002)
        for k in range(7):
            p.disc((s * 0.1045, 0.030, 0.128 + k * 0.034), X * s, 0.0095, 'hole', 6)
            p.disc((s * 0.0915, 0.030, 0.128 + k * 0.034), -X * s, 0.0095, 'hole', 6)
        prof = [(-0.055, 0.225), (0.110, 0.235), (0.150, 0.275), (0.128, 0.335), (0.060, 0.352), (-0.055, 0.352)]
        p.prism(prof, 0.004, 'black', frame((s * 0.084, 0, 0), Y, Z))
        p.box((s * 0.098, -0.085, 0.226), (0.010, 0.015, 0.265), 'alu', 0.002, rot(X, -26))
    p.cyl((-0.088, 0.108, 0.292), (0.088, 0.108, 0.292), 0.004, 'steel', 6)   # flywheel shaft
    p.cyl((-0.088, 0.015, 0.272), (0.088, 0.015, 0.272), 0.004, 'steel', 6)   # feeder shaft
    motor(p, (-0.090, 0.108, 0.292), (-1, 0, 0), 0.070)
    motor(p, (0.090, 0.108, 0.292), (1, 0, 0), 0.070)
    p.box((0.106, 0.015, 0.272), (0.030, 0.020, 0.038), 'black', 0.003)        # feeder servo
    # ball ramp from the intake up to the feeder
    for s in (-1, 1):
        p.box((s * 0.056, 0.112, 0.172), (0.004, 0.200, 0.050), 'clear', 0, rot(X, -46))
    p.box((0, 0.104, 0.150), (0.112, 0.215, 0.003), 'smoke', 0, rot(X, -46))
    # intake arms
    for s in (-1, 1):
        p.box((s * 0.158, H - 0.046, 0.100), (0.006, 0.075, 0.030), 'alu', 0.002, rot(X, -18))
    p.box((0.147, H - 0.075, 0.118), (0.020, 0.040, 0.034), 'black', 0.003)
    bumper(p, 0.128)
    electronics(p, (-0.055, -0.090, 0.101), (0.02, -0.196, 0.101))
    p.box((0.066, -0.090, 0.112), (0.070, 0.142, 0.024), 'black', 0.004)       # expansion hub
    p.box((0.066, -0.090, 0.1255), (0.050, 0.100, 0.003), 'alu_dark', 0.001)
    # camera on the tower, looking forward
    p.box((0, 0.050, 0.372), (0.052, 0.022, 0.026), 'black', 0.004)
    p.cyl((0, 0.061, 0.372), (0, 0.066, 0.372), 0.008, 'hole', 10)
    p.box((0, 0.030, 0.3565), (0.200, 0.022, 0.008), 'alu', 0.002)
    for i, (a, b, s, m) in enumerate([
            ((-0.09, -0.150, 0.132), (-0.150, 0.100, 0.292), -0.05, 'wire_red'),
            ((-0.07, -0.150, 0.132), (-0.155, 0.095, 0.284), -0.02, 'wire_black'),
            ((0.05, -0.155, 0.126), (0.150, 0.100, 0.296), -0.05, 'wire_red'),
            ((0.03, -0.1745, 0.145), (-0.03, -0.152, 0.133), -0.025, 'wire_red'),
            ((0.045, -0.1745, 0.145), (0.05, -0.152, 0.125), -0.03, 'wire_black'),
            ((-0.03, -0.026, 0.132), (0.0, 0.040, 0.368), -0.02, 'wire_blue'),
            ((0.09, -0.026, 0.125), (0.106, 0.010, 0.255), 0.02, 'wire_black')]):
        p.wire(a, b, s, 0.0024, m, 7)
    # arm bracket on the right
    p.box((0.1745, -0.128, 0.165), (0.018, 0.036, 0.150), 'alu', 0.002)
    parts.append(p.finish())

    piv = (0, H - 0.026, 0.074)
    p = Part('intake', piv)
    p.cyl((-0.156, piv[1], piv[2]), (0.156, piv[1], piv[2]), 0.005, 'steel', 6)
    for k in range(6):
        x = -0.125 + k * 0.05
        teeth = 9
        poly = []
        for i in range(teeth * 2):
            r, a = (0.0235, 0.017)[i % 2], math.tau * i / (teeth * 2)
            poly.append((r * math.cos(a), r * math.sin(a)))
        p.prism(poly, 0.022, 'compliant', frame((x, piv[1], piv[2]), Y, Z))
        p.cyl((x - 0.013, piv[1], piv[2]), (x + 0.013, piv[1], piv[2]), 0.009, 'black', 8)
    parts.append(p.finish(40))

    for name, x in (('flywheel_1', -0.030), ('flywheel_2', 0.030)):
        piv = (x, 0.108, 0.292)
        p = Part(name, piv)
        p.lathe((x - 0.017, piv[1], piv[2]), X, [(0.030, 0), (0.042, 0), (0.045, 0.003), (0.045, 0.031), (0.042, 0.034), (0.030, 0.034)], 'rubber', 24, False)
        p.lathe((x - 0.012, piv[1], piv[2]), X, [(0.004, 0), (0.031, 0), (0.031, 0.024), (0.004, 0.024)], 'alu', 20, False)
        for s in (-1, 1):
            for k in range(3):   # off-pattern spokes and one orange mark, so spinning is visible
                a = math.tau * k / 3
                p.disc((x + s * 0.0125, piv[1] + 0.018 * math.cos(a), piv[2] + 0.018 * math.sin(a)), X * s, 0.008, 'hole', 8)
        p.box((x, piv[1] + 0.0445, piv[2]), (0.0345, 0.003, 0.010), 'flare', 0)
        parts.append(p.finish(48))

    piv = (0, 0.015, 0.272)
    p = Part('feeder', piv)
    for x in (-0.03, 0.03):
        p.cyl((x - 0.012, piv[1], piv[2]), (x + 0.012, piv[1], piv[2]), 0.017, 'compliant', 12, 0.003)
        for k in range(4):
            a = math.tau * k / 4
            p.box((x, piv[1] + 0.018 * math.cos(a), piv[2] + 0.018 * math.sin(a)), (0.022, 0.005, 0.005), 'compliant', 0)
    parts.append(p.finish())

    piv = (0, 0.000, 0.360)
    p = Part('flap', piv)
    p.box((0, 0.086, 0.362), (0.165, 0.160, 0.003), 'smoke', 0)
    p.cyl((-0.084, 0, 0.360), (0.084, 0, 0.360), 0.004, 'steel', 6)
    p.box((0, 0.164, 0.362), (0.165, 0.006, 0.006), 'alu', 0.001)
    for s in (-1, 1):
        p.box((s * 0.080, 0.085, 0.362), (0.006, 0.160, 0.006), 'alu', 0.001)
    parts.append(p.finish())

    piv = (0.1745, -0.128, 0.232)
    p = Part('arm', piv)
    p.box((0.1745, -0.012, 0.232), (0.014, 0.230, 0.020), 'alu', 0.002)
    for k in range(7):
        for s in (-1, 1):
            p.disc((0.1745 + s * 0.0074, -0.108 + k * 0.032, 0.232), X * s, 0.0065, 'hole', 6)
    p.cyl((0.161, -0.128, 0.232), (0.188, -0.128, 0.232), 0.014, 'black', 12, 0.002)
    p.box((0.1745, 0.104, 0.232), (0.034, 0.016, 0.022), 'black', 0.003)
    parts.append(p.finish())
    parts += claw((0.1745, 0.114, 0.232), 0.85)
    return parts


def tank():
    parts = wheels('tank')
    p = Part('body')
    base(p)
    for s in (-1, 1):
        side_plate(p, s * 0.1625, 0.135, 0.120)
        p.box((s * 0.034, -0.035, 0.170), (0.010, 0.048, 0.140), 'alu', 0.002)
        for k in range(4):
            p.disc((s * 0.0395, -0.035, 0.118 + k * 0.032), X * s, 0.010, 'hole', 6)
    channel(p, (-0.125, 0.150, 0.074), (0.125, 0.150, 0.074))
    p.box((0, 0.075, 0.0995), (0.25, 0.120, 0.003), 'black', 0.001)
    bumper(p, 0.118)
    electronics(p, (-0.085, -0.060, 0.101), (0.0, -0.180, 0.101))
    motor(p, (0.044, -0.035, 0.226), (1, 0, 0), 0.080)
    p.box((0, 0.206, 0.140), (0.030, 0.014, 0.020), 'black', 0.003)     # distance sensor
    for a, b, s, m in [((-0.06, -0.125, 0.132), (-0.02, -0.165, 0.146), -0.02, 'wire_red'),
                       ((-0.08, -0.125, 0.132), (-0.04, -0.165, 0.146), -0.025, 'wire_black'),
                       ((-0.05, 0.004, 0.132), (0.110, -0.035, 0.236), -0.01, 'wire_red'),
                       ((-0.09, 0.004, 0.132), (0.0, 0.200, 0.145), 0.01, 'wire_blue')]:
        p.wire(a, b, s, 0.0026, m, 7)
    parts.append(p.finish())
    piv = (0, -0.035, 0.226)
    p = Part('arm', piv)
    for s in (-1, 1):
        p.box((s * 0.019, 0.040, 0.226), (0.006, 0.1745, 0.022), 'alu', 0.002)
        for k in range(5):
            p.disc((s * 0.0224, -0.012 + k * 0.030, 0.226), X * s, 0.007, 'hole', 6)
    p.cyl((-0.030, -0.035, 0.226), (0.030, -0.035, 0.226), 0.015, 'black', 12, 0.002)
    p.box((0, 0.130, 0.226), (0.056, 0.024, 0.026), 'black', 0.003)
    parts.append(p.finish())
    parts += claw((0, 0.146, 0.226), 1.25)
    return parts


def build(kind):
    parts = {'club': club, 'tank': tank}[kind]()
    ground = floor_plane(1.2)
    bake_ao(parts + [ground], distance=0.09, floor=0.30)
    bpy.data.objects.remove(ground)
    return parts


if __name__ == '__main__':
    for kind in ONLY or ['club', 'tank']:
        reset()
        parts = build(kind)
        lo = [min((o.matrix_world @ v.co)[i] for o in parts for v in o.data.vertices) for i in range(3)]
        hi = [max((o.matrix_world @ v.co)[i] for o in parts for v in o.data.vertices) for i in range(3)]
        print(kind, 'bounds', [round(v, 3) for v in lo], [round(v, 3) for v in hi])
        export_glb('robot-' + kind, parts)
        film(sun=3.4, fill=1.0, sky=(0.32, 0.34, 0.38), exposure=0.0)
        shoot(f'top-robot-{kind}', (256, 256), (0, 0, 3), ortho=0.60, transparent=True, samples=96)
        if not DRAFT:
            webp(f'top-robot-{kind}', q=90)
        g = floor_plane(8, 'foam')
        next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.09, 0.10, 0.12, 1)
        shoot(f'preview-{kind}-front', (1100, 800), (-0.62, 0.86, 0.52), (0, 0, 0.17), 26, samples=64)
        shoot(f'preview-{kind}-back', (1100, 800), (0.55, -0.85, 0.62), (0, 0, 0.13), 24, samples=64)
        bpy.data.objects.remove(g)
        save_blend('robot-' + kind)
