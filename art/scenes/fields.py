"""field-plain.glb and field-biobuzz.glb, and the flat pictures used when 3D is off.
Every size comes from content/season/biobuzz.json. Origin: centre of the field, top of the tiles."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

F = FACTS['field']
SIZE = F['sizeCm'] / 100
HALF = SIZE / 2
TILE = SIZE / F['tiles']
HV = F['hive']


def at(x, y):
    """Simulator centimetres to metres from the field centre."""
    return ((x - F['sizeCm'] / 2) / 100, (y - F['sizeCm'] / 2) / 100)


PAINTED = {(0, 5): 'foam_blue', (5, 5): 'foam_red', (5, 0): 'foam_yellow'}   # as src/sim/field.ts


def seam(p, a, b, w=0.0035, teeth=9, amp=0.011):
    """The zigzag where two foam tiles lock together."""
    a, b = Vector(a), Vector(b)
    t = (b - a).normalized()
    n = Vector((-t.y, t.x, 0))
    L = (b - a).length
    pts = [a]
    step = L / teeth
    for i in range(teeth):
        s = 1 if i % 2 else -1
        for u, k in ((0.10, 0), (0.02, s), (0.98, s), (0.90, 0)):   # dovetail teeth
            pts.append(a + t * (step * (i + u)) + n * (amp * k))
    pts.append(b)
    v, f = [], []
    for i, q in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        m = Vector((-d.y, d.x, 0)) * w / 2
        v += [q - m, q + m]
    for i in range(len(pts) - 1):
        f.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    _, fs = p.mesh(v, f, 'foam_seam')
    for fc in fs:
        fc.normal_update()
        if fc.normal.z < 0:
            fc.normal_flip()


def tiles(p, painted, lite=False):
    k = 1 if lite else 4
    for c in range(6):
        for r in range(6):
            m = painted.get((c, r), 'foam')
            x0, y0 = -HALF + c * TILE, -HALF + r * TILE
            v = [(x0 + TILE * i / k, y0 + TILE * j / k, 0) for j in range(k + 1) for i in range(k + 1)]
            f = [(j * (k + 1) + i, j * (k + 1) + i + 1, (j + 1) * (k + 1) + i + 1, (j + 1) * (k + 1) + i) for j in range(k) for i in range(k)]
            p.mesh(v, f, m)
    for i in range(1, 6):
        q = -HALF + i * TILE
        if lite:
            p.box((q, 0, 0.0004), (0.006, SIZE, 0.0008), 'foam_seam', 0)
            p.box((0, q, 0.0004), (SIZE, 0.006, 0.0008), 'foam_seam', 0)
            continue
        for j in range(6):
            s, e = -HALF + j * TILE, -HALF + (j + 1) * TILE
            seam(p, (q, s, 0.0006), (q, e, 0.0006))
            seam(p, (s, q, 0.0006), (e, q, 0.0006))


WALL = 0.305


def perimeter(p, clear, lite=False):
    """Clear panels in an aluminium frame, about 12 in tall, just outside the field edge."""
    t = 0.028
    o = HALF + t / 2 + 0.002
    p.box((0, 0, -0.0175), (SIZE + 0.10, SIZE + 0.10, 0.033), 'shadow', 0.004)
    for s in (-1, 1):
        for horizontal in (True, False):
            def put(c, size, material, bevel=0.003, part=p):
                (a, b, z), (l, w, h) = c, size
                part.box((a, b, z) if horizontal else (b, a, z), (l, w, h) if horizontal else (w, l, h), material, bevel)
            L = SIZE + 2 * t + 0.004
            put((0, s * o, WALL - 0.014), (L, t, 0.028), 'alu')
            put((0, s * o, 0.014), (L, t, 0.028), 'alu')
            for i in range(4):
                a = -HALF + SIZE * i / 3
                put((a, s * (o + 0.001), WALL / 2), (0.030, t + 0.004, WALL - 0.03), 'alu_dark')
            put((0, s * o, WALL / 2), (L - 0.05, 0.004, WALL - 0.05), 'clear', 0, clear)


def tape(p, z, colour):
    """A taped outline: LOADING ZONES are open on the wall side, GARDENS are one strip."""
    (x0, y0), (x1, y1) = at(z['x0'], z['y0']), at(z['x1'], z['y1'])
    w = 0.025
    h = 0.0012
    if min(x1 - x0, y1 - y0) < 0.06:
        p.box(((x0 + x1) / 2, (y0 + y1) / 2, h / 2), (x1 - x0, y1 - y0, h), colour, 0)
        return
    wall_left = x0 <= -HALF + 0.001
    p.box(((x0 + x1) / 2, y0 + w / 2, h / 2), (x1 - x0, w, h), colour, 0)
    p.box(((x0 + x1) / 2, y1 - w / 2, h / 2), (x1 - x0, w, h), colour, 0)
    p.box((x1 - w / 2 if wall_left else x0 + w / 2, (y0 + y1) / 2, h / 2), (w, y1 - y0 - 2 * w, h), colour, 0)


def hexring(p, c, out_r, in_r, h, material, seg=12):
    """A six-sided plate with a round hole."""
    c = Vector(c)
    v, f = [], []
    for z in (0, h):
        for i in range(seg):
            a = math.tau * i / seg + math.pi / 6
            k = math.cos(math.pi / 6) / math.cos((a % (math.pi / 3)) - math.pi / 6)
            v.append(c + Vector((math.cos(a) * out_r * k, math.sin(a) * out_r * k, z)))
        for i in range(seg):
            a = math.tau * i / seg + math.pi / 6
            v.append(c + Vector((math.cos(a) * in_r, math.sin(a) * in_r, z)))
    for i in range(seg):
        j = (i + 1) % seg
        O0, I0, O1, I1 = i, seg + i, 2 * seg + i, 3 * seg + i
        o0, i0, o1, i1 = j, seg + j, 2 * seg + j, 3 * seg + j
        f += [(O1, o1, i1, I1), (O0, I0, i0, o0), (O0, o0, o1, O1), (I0, I1, i1, i0)]
    p.mesh(v, f, material)


def flower(p, x, y):
    x, y = at(x, y)
    fl = F['flower']
    top = fl['topHeightCm'] / 100
    # `out` points from the flower to its wall
    out = Vector((x, 0, 0)).normalized() if abs(x) > abs(y) else Vector((0, y, 0)).normalized()
    sidev = Vector((-out.y, out.x, 0))
    c = Vector((x, y, 0))
    mid = fl['retrievalHeightCm'] / 100
    hexring(p, c + Z * 0.0005, 0.060, 0.0355, 0.011, 'black')
    hexring(p, c + Z * mid, 0.060, 0.0395, 0.016, 'black')
    hexring(p, c + Z * (top - 0.016), 0.064, fl['topOpeningCm'] / 200, 0.016, 'petal')
    for sx in (-1, 1):
        for sy in (-1, 1):
            q = c + (out * sx + sidev * sy) * 0.0385
            p.cyl(q + Z * (mid + 0.014), q + Z * (top - 0.014), 0.0085, 'stem', 10)
            p.cyl(q + Z * (mid + 0.010), q + Z * (mid + 0.036), 0.0108, 'black', 10)
            p.cyl(q + Z * (top - 0.036), q + Z * (top - 0.014), 0.0108, 'petal', 10)
    for s in (-1, 1):
        q = c + out * 0.046 + sidev * (s * 0.022)
        p.box(q + Z * (mid / 2 + 0.004), (0.014, 0.014, mid - 0.006), 'alu', 0.001)
    ring = [c + out * (0.050 * math.cos(a)) + sidev * (0.050 * math.sin(a)) + Z * (top + 0.024) for a in (-1.15, -0.6, 0, 0.6, 1.15)]
    p.tube(ring, 0.0055, 'purple', 6)
    for q in (ring[0], ring[-1]):
        p.cyl(q - Z * 0.026, q, 0.0045, 'steel', 6)


CELL = HV['cell']
LEN = HV['lengthCm'] / 200                  # pivot to the outer lip, along the arm
TILT = math.radians(HV['tiltDeg'])
PIV = HV['pivotHeightCm'] / 100
# The sill sits a little under the pivot, so that tilting it puts the lip at the manual's height.
SILL = (HV['openingBottomCm'] / 100 - PIV - LEN * math.sin(TILT)) / math.cos(TILT)
CH = (HV['openingTopCm'] - HV['openingBottomCm']) / 100 / math.cos(TILT)


def pentagon(inset=0.0):
    w, h = CELL['widthCm'] / 200 - inset, CH - inset
    b = inset
    return [(-w, b), (w, b), (w, CH * 0.60), (0, h), (-w, CH * 0.60)]


def hive(name, colour, x, lite=False):
    """Modelled level. Code turns it about X. Both CELLS open away from the centre."""
    piv = Vector((x, 0, PIV))
    p, c = Part(name, piv), Part(name + '_clear', piv)
    depth = CELL['depthCm'] / 100
    for s in (-1, 1):
        y1 = s * LEN
        y0 = s * (LEN - depth)
        base_z = PIV + SILL
        for yy in (y0 + s * 0.010, y1 - s * 0.010):
            ring_o = [Vector((x + a, yy, base_z + b)) for a, b in pentagon(0.010)]
            for i in range(5):
                a, b = ring_o[i], ring_o[(i + 1) % 5]
                d = b - a
                ang = math.degrees(math.atan2(d.z, d.x))
                p.box((a + b) / 2, (d.length + 0.018, 0.020, 0.024), colour, 0.004, rot(Y, -ang))
        for a, b in pentagon(0.010):           # rails joining the two rings
            p.box((x + a, (y0 + y1) / 2, base_z + b), (0.014, depth - 0.03, 0.014), 'alu', 0.002)
        o = [Vector((x + a, 0, base_z + b)) for a, b in pentagon(0.012)]
        for i in range(5):
            a, b = o[i], o[(i + 1) % 5]
            q = [(a.x, y0, a.z), (b.x, y0, b.z), (b.x, y1, b.z), (a.x, y1, a.z)]
            c.quad(q, 'smoke' if i in (0, 2, 3) else 'clear')
        c.quad([(v.x, y0 + s * 0.004, v.z) for v in o], 'smoke')
        # the arm out to this CELL, with the kink by the pivot
        for sx in (-1, 1):
            xx = x + sx * 0.035
            a0, a1 = Vector((xx, s * 0.03, PIV)), Vector((xx, s * 0.11, base_z + 0.0))
            a2 = Vector((xx, s * (LEN - depth + 0.02), base_z + 0.0))
            for u, w in ((a0, a1), (a1, a2)):
                d = w - u
                p.box((u + w) / 2, (0.012, d.length + 0.014, 0.024), 'alu', 0.002, rot(X, math.degrees(math.atan2(d.z, d.y))))
        p.cyl((x - 0.05, s * 0.115, base_z - 0.020), (x + 0.05, s * 0.115, base_z - 0.020), 0.009, 'rubber', 8)
        p.box((x, (y0 + y1) / 2, base_z - 0.006), (0.40, depth - 0.02, 0.003), 'white', 0)
    p.cyl((x - 0.055, 0, PIV), (x + 0.055, 0, PIV), 0.020, 'steel', 14, 0.002)
    return p, c


def hive_frame(p):
    wx, wy = HV['frameWidthCm'] / 200, HV['frameDepthCm'] / 200
    top = 0.40
    for s in (-1, 1):
        p.box((s * wx, 0, 0.020), (0.038, 2 * wy, 0.038), 'alu', 0.003)
        apex = Vector((s * top, 0, PIV - 0.012))
        for t in (-1, 1):
            foot = Vector((s * wx, t * (wy - 0.03), 0.030))
            d = apex - foot
            mid = (apex + foot) / 2
            m = frame(mid, d.cross(Y).cross(d), d)
            p.mesh(*beam(d.length, 0.032), 'alu', m)
            p.box(foot + Vector((0, 0, 0.004)), (0.052, 0.060, 0.050), 'black', 0.005)
        p.box(apex + Z * 0.010, (0.050, 0.080, 0.080), 'black', 0.006)
    p.box((0, 0, PIV - 0.012), (2 * top, 0.032, 0.032), 'alu', 0.003)
    for t in (-1, 1):     # blank banner plate on the frame, no artwork
        p.box((0, t * 0.055, PIV - 0.115), (0.62, 0.005, 0.15), 'white', 0.001, rot(X, t * 23))


def beam(L, w):
    h, b = w / 2, 0.003
    v = [(sx * h, sy * L / 2, sz * h) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return v, f


def build(kind):
    objs = []
    p, c = Part('field'), Part('field_clear')
    if kind == 'plain':
        tiles(p, PAINTED)
        perimeter(p, c)
        objs = [p.finish(), c.finish()]
    else:
        tiles(p, {})
        perimeter(p, c)
        for side in ('red', 'blue'):
            tape(p, F['loadingZones'][side], 'tape_' + side)
            tape(p, F['gardens'][side], 'tape_' + side)
        for f in F['flowers']:
            flower(p, f['x'], f['y'])
        hive_frame(p)
        objs = [p.finish(), c.finish()]
        off = HV['betweenHivesCm'] / 200
        for side, s in (('red', -1), ('blue', 1)):
            solid, clear = hive('hive_' + side, side, s * off)
            a, b = solid.finish(), clear.finish()
            # the clear panels ride along with the frame as a child
            b.parent = a
            b.location = (0, 0, 0)
            objs += [a, b]
        bpy.context.view_layer.update()
    # Tilt as at the start of a match while baking, so the shade under the HIVE is roughly right.
    bake_ao(objs, distance=0.35, floor=0.42)
    return objs


def raise_cell(side_ob, which):
    """which: 'audience' (-Y) or 'far' (+Y)."""
    side_ob.rotation_euler = (TILT if which == 'far' else -TILT, 0, 0)


if __name__ == '__main__':
    for kind in ONLY or ['plain', 'biobuzz']:
        reset()
        objs = build(kind)
        export_glb('field-' + kind, objs)
        by = {o.name: o for o in objs}
        film(sun=3.4, fill=0.7, sky=(0.22, 0.24, 0.27), exposure=0.35)
        hives = [o for o in objs if o.name.startswith('hive')]
        by['field_clear'].hide_render = True     # its tint would darken two edges of the flat picture
        for o in hives:
            o.hide_render = True
        cam = (0, 0, 8)
        shoot('top-field-' + kind, (1024, 1024), cam, ortho=SIZE, samples=96)
        if not DRAFT:
            webp('top-field-' + kind, q=80)
        for o in hives + [by['field_clear']]:
            o.hide_render = False
        if kind == 'biobuzz':
            for side, other in (('red', 'blue'), ('blue', 'red')):
                hide = [o for o in objs if side not in o.name]
                for which in ('audience', 'far'):
                    raise_cell(by['hive_' + side], which)
                    for o in hide:
                        o.hide_render = True
                    shoot(f'top-hive-{side}-{which}', (1024, 1024), cam, ortho=SIZE, samples=64, transparent=True)
                    if not DRAFT:
                        webp(f'top-hive-{side}-{which}', q=82)
                    for o in hide:
                        o.hide_render = False
            raise_cell(by['hive_red'], HV['raisedAtStart']['red'])
            raise_cell(by['hive_blue'], HV['raisedAtStart']['blue'])
        g = floor_plane(30, 'shadow', -0.04)
        shoot(f'preview-field-{kind}', (1400, 900), (-2.6, -4.3, 2.9), (0.0, 0, 0.35), 32, samples=64)
        if kind == 'biobuzz':
            shoot('preview-hive', (1200, 900), (-1.6, -2.3, 1.25), (-0.1, 0, 0.95), 34, samples=64)
            shoot('preview-flower', (800, 800), (-0.9, -1.35, 0.55), (-1.75, -0.61, 0.25), 24, samples=64)
        bpy.data.objects.remove(g)
        for o in hives:
            o.rotation_euler = (0, 0, 0)
        save_blend('field-' + kind)
