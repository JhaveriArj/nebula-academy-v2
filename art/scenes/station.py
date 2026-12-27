"""The arena's home: a round deck inside a glass dome on a space station. All our own design.

  npm run art -- station --look a|b|c        one of the three first designs, as a still in art/renders/
  npm run art -- station --still             the chosen design, as a still
  npm run art -- station                     public/3d/station.glb with its light baked in, and station.hdr

art/scenes/space.py paints what is outside, and has to run first. Numbers: content/arena/station.json."""
import json
import os
import random
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build import *

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
path = lambda p: os.path.join(HERE, p)
arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
DRAFT = '--draft' in sys.argv
ALL = json.load(open(path('content/arena/station.json')))
S, D = ALL['space'], ALL['deck']
LOOK = arg('--look', 'x')
R = random.Random(5)
FLOOR = D['floor']
OUT, IN, WALL = D['out'], D['gallery'], D['wall']     # The deck's edge, the gallery's inner edge, the wall under the glass.
SILL, TOP, EYE_R = D['sill'], D['top'], D['oculus']
RIBS = D['ribs']
deg = math.radians

# ---------------------------------------------------------------- what things are made of
# Name: how much light comes back, how rough, how metallic. src/ui/arena/station.ts reads the same table from the json.
MATS = ALL['materials']


def dome(k):
    """A point on the dome's side: 0 at the sill, 1 at the round window on top. Radius and height."""
    a = k * math.pi / 2
    return EYE_R + (WALL - EYE_R) * math.cos(a) ** 0.86, SILL + (TOP - SILL) * math.sin(a) ** 0.92


def dome_at(k, a, lift=0.0):
    r, y = dome(k)
    r2, y2 = dome(min(1, k + 0.01))
    r1, y1 = dome(max(0, k - 0.01))
    t = np.array([r2 - r1, y2 - y1])
    t /= np.linalg.norm(t)
    out = np.array([t[1], -t[0]])
    return polar(r + out[0] * lift, a, y + out[1] * lift), polar(1, a) * out[0] + np.array([0, out[1], 0]), polar(1, a) * t[0] + np.array([0, t[1], 0])


# ---------------------------------------------------------------- the deck
def deck(k):
    k.disc(0, OUT, FLOOR, 'floor', rings=20, step=0.36)
    # A raised lip with a line of light under it.
    k.arc(OUT - 0.16, OUT + 0.10, FLOOR - 0.02, FLOOR + 0.05, 0, TAU, 'frame', 0.015, close=True)
    k.arc(OUT + 0.02, OUT + 0.22, FLOOR - 0.42, FLOOR - 0.03, 0, TAU, 'hull', 0.03, close=True)
    k.arc(OUT + 0.20, OUT + 0.235, FLOOR - 0.12, FLOOR - 0.09, 0, TAU, 'strip', 0.004, close=True)
    k.arc(OUT - 0.5, OUT + 0.05, FLOOR - 0.9, FLOOR - 0.42, 0, TAU, 'dark', 0.05, close=True)
    # A step the field stands on.
    for a, b in (((-2.02, 0, -2.02), (2.02, 0, -2.02)), ((-2.02, 0, 2.02), (2.02, 0, 2.02)), ((-2.02, 0, -2.02), (-2.02, 0, 2.02)), ((2.02, 0, -2.02), (2.02, 0, 2.02))):
        a, b = np.array(a), np.array(b)
        a[1] = b[1] = FLOOR + 0.004
        k.beam(a, b, 0.11, 0.02, 'rubber', 0.006, step=0.3)
    # A rail with posts, open where the walkways meet the deck.
    n = 72
    gates = [deg(g) for g in D['walkways']]
    shut = lambda a: all(abs(math.atan2(math.sin(a - g), math.cos(a - g))) > deg(9.0) for g in gates)
    for i in range(n):
        a, b = i / n * TAU, (i + 1) / n * TAU
        if shut(a):
            k.box(polar(OUT - 0.03, a, FLOOR + 0.045), (0.045, 0.56, 0.07), 'frame', a, 0.01)
            k.box(polar(OUT - 0.03, a, FLOOR + 0.045), (0.12, 0.03, 0.14), 'steel', a, 0)
        if shut(a) and shut(b):
            k.arc(OUT - 0.065, OUT + 0.005, FLOOR + 0.60, FLOOR + 0.645, a, b, 'rubber', 0.012, step=0.4)
            for y in (0.2, 0.4):
                k.tube([polar(OUT - 0.03, a + (b - a) * t, FLOOR + y) for t in (0, 1)], 0.007, 'steel', 5, caps=False)


def desks(k):
    """The two alliance stations: low consoles with nobody at them."""
    for s, team in ((-1, 'red'), (1, 'blue')):
        x0 = D['desk']
        for i, z in enumerate((-1.08, 0.0, 1.08)):
            at = lambda dx, y, dz: np.array([s * (x0 + dx), FLOOR + y, z + dz])
            # A foot, a body with a slanted front, and a tilted top.
            k.beam(at(0.10, 0.05, -0.46), at(0.10, 0.05, 0.46), 0.52, 0.10, 'rubber', 0.02)
            shape = [(-0.02, 0.10), (0.42, 0.10), (0.42, 0.80), (0.36, 0.86), (0.02, 0.70), (-0.10, 0.62), (-0.10, 0.52)]
            ends = [(-0.47, 0.96), (-0.455, 1.0), (0.455, 1.0), (0.47, 0.96)]
            k.sweep([(s * p[0], p[1]) for p in shape], [(np.array([s * x0, FLOOR, z + e]), (1, 0, 0), (0, 1, 0)) for e, _ in ends], 'shell')
            # Thick ends, a kick plate, corner bolts and a grab rail, so it reads as a machine and not a box.
            for dz in (-0.482, 0.482):
                k.sweep([(s * (p[0] * 1.03 - 0.004), p[1] * 1.012 - 0.004) for p in shape], [(np.array([s * x0, FLOOR, z + dz + e]), (1, 0, 0), (0, 1, 0)) for e in (-0.018, 0.018)], 'frame')
                for u, y in ((-0.075, 0.55), (0.02, 0.14), (0.375, 0.14), (0.375, 0.78)):
                    k.drum(at(u, y, dz + math.copysign(0.017, dz)), (0, 0, math.copysign(1, dz)), 0.011, 0.008, 'steel', 6, 0)
            k.beam(at(-0.035, 0.135, -0.44), at(-0.035, 0.135, 0.44), 0.03, 0.05, 'steel', 0.008)
            k.tube([at(-0.10, 0.66, -0.43), at(-0.150, 0.672, -0.41), at(-0.150, 0.672, 0.41), at(-0.10, 0.66, 0.43)], 0.011, 'steel', 8)
            for j in range(3):
                k.beam(at(-0.076, 0.24 + j * 0.085, 0.12), at(-0.076, 0.24 + j * 0.085, 0.34 - 0.05 * j), 0.008, 0.022, 'panel', 0.002)
            # The keys and screens lie on the slant.
            up = np.array([0.34, 0.16]); up /= np.linalg.norm(up); nrm = np.array([-up[1], up[0]])
            lie = lambda u, h, dz: np.array([s * (x0 + 0.02 + up[0] * u + nrm[0] * h), FLOOR + 0.70 + up[1] * u + nrm[1] * h, z + dz])
            k.beam(lie(0.03, 0.006, 0), lie(0.33, 0.006, 0), 0.86, 0.016, 'dark', 0.005, up=(s * nrm[0], nrm[1], 0))
            k.beam(lie(0.14, 0.017, -0.18), lie(0.31, 0.017, -0.18), 0.42, 0.010, 'screen', 0.003, up=(s * nrm[0], nrm[1], 0))
            for a in range(4):
                for b in range(2):
                    dz = 0.12 + a * 0.075
                    k.beam(lie(0.17 + b * 0.075, 0.02, dz), lie(0.215 + b * 0.075, 0.02, dz), 0.05, 0.014, R.choice(['steel', 'rubber', team, 'rubber']), 0.004, up=(s * nrm[0], nrm[1], 0))
            for dz in (-0.12, 0.2):
                k.drum(lie(0.075, 0.012, dz), (s * nrm[0], nrm[1], 0), 0.030, 0.012, 'steel', 14)
                k.drum(lie(0.075, 0.020, dz), (s * nrm[0], nrm[1], 0), 0.008, 0.055, 'rubber', 8)
                k.drum(lie(0.075, 0.070, dz) , (s * nrm[0], nrm[1], 0), 0.017, 0.018, 'rubber', 12)
            # The team's color: a panel in the front, a line of light, and a small number plate.
            k.beam(at(-0.105, 0.57, -0.40), at(-0.105, 0.57, 0.40), 0.02, 0.045, team + '_strip', 0.004)
            k.beam(at(-0.045, 0.33, -0.38), at(-0.045, 0.33, 0.38), 0.05, 0.30, team, 0.012)
            for j in range(5):
                k.beam(at(-0.075, 0.23 + j * 0.05, -0.30), at(-0.075, 0.23 + j * 0.05, 0.02), 0.012, 0.018, 'dark', 0.003)
            k.beam(at(0.425, 0.45, -0.36), at(0.425, 0.45, 0.36), 0.02, 0.5, 'dark', 0.01)
            # Its cable runs back to a box in the floor.
            k.tube([at(0.40, 0.12, 0.25), at(0.55, 0.05, 0.25 + 0.05 * i), at(0.75, 0.022, 0.20), at(1.05, 0.02, 0.05)], 0.016, 'rubber', 8)
        k.box((s * (x0 + 1.12), FLOOR, 0.02), (0.24, 0.08, 1.9), 'frame', 0, 0.02)


# ---------------------------------------------------------------- the well between the deck and the gallery
def well(k):
    low = D['well']
    k.disc(OUT - 0.6, IN + 0.9, low, 'dark', rings=5, step=0.5)
    n = 48
    for i in range(n):
        a = i / n * TAU
        w = TAU / n
        kind = i % 4
        r = OUT - 0.45
        k.arc(r - 0.1, r + (0.10 if kind else 0.22), low, FLOOR - 0.9, a + 0.01, a + w - 0.01, 'hull' if kind != 2 else 'panel', 0.03, step=0.45)
        if kind == 0:
            for j in range(6):
                k.arc(r + 0.22, r + 0.26, FLOOR - 1.3 - j * 0.16, FLOOR - 1.22 - j * 0.16, a + 0.03, a + w - 0.03, 'dark', 0.01, step=1)
        # Pipes that go down.
        if kind in (1, 3):
            for j in range(3):
                q = polar(r + 0.22, a + w * (0.25 + 0.25 * j), 0)
                k.tube([q + (0, low, 0), q + (0, FLOOR - 0.95, 0)], (0.05, 0.075, 0.035)[j], ('steel', 'copper', 'rubber')[j], 8, caps=False)
                k.box(q + (0, low + 2.4, 0), (0.18, 0.06, 0.2), 'frame', a + w * (0.25 + 0.25 * j), 0)
    for r, y, t, m in ((OUT + 0.55, low + 0.5, 0.16, 'copper'), (OUT + 1.0, low + 0.36, 0.22, 'hull'), (OUT + 1.55, low + 0.55, 0.11, 'steel'), (OUT + 1.9, low + 0.42, 0.13, 'rubber')):
        k.tube([polar(r, i / 60 * TAU, y) for i in range(60)], t, m, 7, closed=True)
        for i in range(16):
            k.box(polar(r, i / 16 * TAU, low), (0.10, y - low + t + 0.02, t * 2.5), 'frame', i / 16 * TAU, 0)
    # Work lights, which make it glow warm down there.
    for i in range(24):
        a = (i + 0.5) / 24 * TAU
        k.box(polar(OUT + 0.42, a, low + 1.7), (0.05, 0.10, 0.5), 'frame', a, 0.012)
        k.box(polar(OUT + 0.45, a, low + 1.72), (0.03, 0.06, 0.42), 'amber', a, 0.008)
    # Big struts carry the deck.
    for i in range(12):
        a = (i + 0.5) / 12 * TAU
        k.beam(polar(OUT - 0.2, a, FLOOR - 0.75), polar(IN + 0.35, a, low + 1.3), 0.26, 0.34, 'panel', 0.05, step=1.2)
        k.beam(polar(OUT + 0.5, a, FLOOR - 1.02), polar(OUT + 1.6, a, FLOOR - 2.1), 0.30, 0.08, 'steel', 0.02)
        k.drum(polar(IN + 0.1, a, low + 1.35) - polar(0.2, a + math.pi / 2), polar(1, a + math.pi / 2), 0.3, 0.4, 'steel', 18, 0.03)


def walkways(k):
    for g in D['walkways']:
        a = deg(g)
        side = polar(1, a + math.pi / 2)
        w = 0.72
        p0, p1 = polar(OUT - 0.02, a, FLOOR - 0.05), polar(IN + 0.25, a, D['floorOut'] + 0.02)
        k.beam(p0, p1, w * 2, 0.07, 'grate', 0.015, step=0.35)
        for s in (-1, 1):
            k.beam(p0 + side * s * w + (0, -0.09, 0), p1 + side * s * w + (0, -0.09, 0), 0.09, 0.26, 'frame', 0.02, step=0.5)
            k.beam(p0 + side * s * (w - 0.05) + (0, 0.05, 0), p1 + side * s * (w - 0.05) + (0, 0.05, 0), 0.018, 0.018, 'strip', 0.004)
            for t in np.linspace(0.02, 0.98, 7):
                k.box(p0 + (p1 - p0) * t + side * s * w, (0.05, 0.98, 0.05), 'frame', a, 0.01)
            for h, r, m in ((1.0, 0.024, 'rubber'), (0.66, 0.011, 'steel'), (0.34, 0.011, 'steel')):
                k.tube([p0 + side * s * w + (0, h, 0), p1 + side * s * w + (0, h, 0)], r, m, 8)
        for t in np.linspace(0.1, 0.9, 5):
            q = p0 + (p1 - p0) * t
            k.beam(q - side * w + (0, -0.16, 0), q + side * w + (0, -0.16, 0), 0.08, 0.14, 'frame', 0.015)


# ---------------------------------------------------------------- the gallery and the wall under the glass
def gallery(k):
    f = D['floorOut']
    k.disc(IN + 0.2, WALL, f, 'grate', rings=5, step=0.4)
    k.arc(IN, IN + 0.24, f - 0.55, f + 0.03, 0, TAU, 'hull', 0.04, close=True)
    k.arc(IN - 0.03, IN + 0.0, f - 0.12, f - 0.08, 0, TAU, 'strip', 0.004, close=True)
    k.arc(IN - 0.015, IN + 0.02, f - 0.50, f - 0.20, 0, TAU, 'warn', 0.006, close=True)
    k.arc(IN + 0.24, WALL + 0.4, f - 0.35, f - 0.05, 0, TAU, 'dark', 0.03, step=0.9, close=True)
    # Its outer wall below, seen across the well.
    k.arc(IN + 0.5, IN + 0.8, D['well'], f - 0.3, 0, TAU, 'hull', 0.03, step=0.9, close=True)
    # A solid parapet: posts, plates, and a soft top.
    n = 60
    gates = [deg(g) for g in D['walkways']]
    shut = lambda a: all(abs(math.atan2(math.sin(a - g), math.cos(a - g))) > deg(5.2) for g in gates)
    for i in range(n):
        a, b = i / n * TAU, (i + 1) / n * TAU
        if shut(a):
            k.box(polar(IN + 0.10, a, f), (0.14, 0.94, 0.12), 'frame', a, 0.02)
        if not (shut(a) and shut(b)):
            continue
        k.arc(IN + 0.03, IN + 0.17, f + 0.94, f + 1.0, a, b, 'rubber', 0.02, step=0.5)
        k.arc(IN + 0.08, IN + 0.12, f + 0.10, f + 0.62, a + 0.008, b - 0.008, 'shell' if i % 15 else 'orange', 0.012, step=0.5)
        k.arc(IN + 0.05, IN + 0.08, f + 0.64, f + 0.665, a + 0.012, b - 0.012, 'strip', 0.004, step=0.5)
        k.tube([polar(IN + 0.10, a + (b - a) * t, f + 0.8) for t in (0, 0.5, 1)], 0.012, 'steel', 5, caps=False)
        if i % 3 == 0:
            for j in range(4):
                k.arc(IN + 0.055, IN + 0.08, f + 0.20 + j * 0.09, f + 0.235 + j * 0.09, a + 0.025, b - 0.025, 'dark', 0.006, step=0.6)
    # The wall under the windows, made of machines.
    n = 48
    w = TAU / n
    back = WALL - 0.12
    k.arc(back, back + 0.3, f, SILL - 0.3, 0, TAU, 'hull', 0.02, step=0.8, close=True)
    for i in range(n):
        a = i * w
        k.box(polar(back - 0.10, a, f), (0.24, SILL - f - 0.25, 0.14), 'frame', a, 0.03)
        lo, hi, kind = a + 0.012, a + w - 0.012, (i * 7) % 6
        if kind == 0:       # Lockers
            for j in range(3):
                u, v = lo + (hi - lo) * j / 3 + 0.004, lo + (hi - lo) * (j + 1) / 3 - 0.004
                k.arc(back - 0.46, back, f + 0.06, f + 1.15, u, v, 'shell', 0.02, step=0.6)
                k.box(polar(back - 0.47, v - 0.01, f + 0.62), (0.03, 0.16, 0.03), 'steel', v, 0.008)
                k.arc(back - 0.475, back - 0.45, f + 0.98, f + 1.03, u + 0.012, v - 0.012, 'dark', 0.005, step=0.6)
        elif kind == 1:     # Pipes and valves
            for j, (r, m) in enumerate(((0.07, 'copper'), (0.05, 'steel'), (0.09, 'hull'), (0.045, 'orange'))):
                q = [polar(back - 0.16 - r, lo + (hi - lo) * t, f + 0.32 + j * 0.27) for t in (0, 0.5, 1)]
                k.tube(q, r, m, 10)
                k.box(polar(back - 0.16 - r, lo + (hi - lo) * 0.3, f + 0.32 + j * 0.27 - r - 0.02), (r * 2 + 0.05, r * 2 + 0.04, 0.07), 'frame', a, 0)
            k.drum(polar(back - 0.42, lo + (hi - lo) * 0.62, f + 0.72), polar(-1, a), 0.11, 0.035, 'orange', 18)
        elif kind == 2:     # A console with small lights
            k.arc(back - 0.52, back, f + 0.05, f + 0.78, lo, hi, 'shell', 0.03, step=0.5)
            k.arc(back - 0.50, back - 0.10, f + 0.79, f + 0.83, lo + 0.01, hi - 0.01, 'dark', 0.01, step=0.5)
            k.arc(back - 0.10, back - 0.04, f + 0.92, f + 1.34, lo + 0.015, hi - 0.015, 'screen', 0.01, step=0.5)
            for j in range(9):
                k.box(polar(back - 0.44 + 0.08 * (j % 3), lo + (hi - lo) * (0.15 + 0.08 * j), f + 0.835), (0.03, 0.02, 0.05), R.choice(['dot', 'amber', 'steel', 'dot']), a, 0.004)
        elif kind == 3:     # A round fan
            q = polar(back - 0.02, a + w / 2, f + 0.78)
            k.arc(back - 0.16, back, f + 0.06, f + 1.45, lo, hi, 'hull', 0.03, step=0.5)
            inn = polar(-1, a + w / 2)
            k.drum(q, inn, 0.50, 0.20, 'frame', 24, 0.03)
            k.drum(q + inn * 0.19, inn, 0.43, 0.02, 'dark', 24, 0)
            for j in range(9):
                t = j / 9 * TAU
                u = polar(1, a + w / 2 + math.pi / 2) * math.cos(t) + np.array([0, math.sin(t), 0])
                k.beam(q + inn * 0.225 + u * 0.08, q + inn * 0.225 + u * 0.42, 0.10, 0.015, 'steel', 0.004, up=inn + np.cross(inn, u) * 0.5)
            k.drum(q + inn * 0.2, inn, 0.1, 0.06, 'orange', 18, 0.02)
        elif kind == 4:     # Slats
            k.arc(back - 0.10, back, f + 0.06, f + 1.45, lo, hi, 'dark', 0.02, step=0.5)
            for j in range(11):
                k.arc(back - 0.17, back - 0.09, f + 0.16 + j * 0.115, f + 0.205 + j * 0.115, lo + 0.008, hi - 0.008, 'frame', 0.012, step=2)
        else:               # Crates, tied down
            for j in range(R.randint(2, 3)):
                h, u = R.uniform(0.38, 0.62), lo + (hi - lo) * (0.2 + 0.3 * j)
                k.box(polar(back - 0.42, u, f), (0.5, h, 0.46), R.choice(['orange', 'shell', 'dark', 'shell', 'hull']), u + R.uniform(-0.12, 0.12), 0.03)
                k.box(polar(back - 0.42, u, f + h), (0.42, 0.03, 0.38), 'dark', u, 0.012)
        # Cables loop along the top, and one lamp shines down in every other bay.
        for j in range(2):
            k.tube([polar(back - 0.14 - j * 0.05, a + w * t, SILL - 0.42 - 0.07 * math.sin(t * math.pi) * (1 + j)) for t in np.linspace(0, 1, 5)], 0.022, 'rubber', 5, caps=False)
        if i % 2:
            k.box(polar(back - 0.24, a + w / 2, SILL - 0.33), (0.10, 0.05, 0.52), 'frame', a + w / 2, 0.012)
            k.box(polar(back - 0.24, a + w / 2, SILL - 0.345), (0.06, 0.02, 0.46), 'amber' if i % 8 == 1 else 'lamp', a + w / 2, 0.005)
    # The sill: a deep ledge, as thick as the glass needs.
    k.arc(back - 0.34, back + 0.55, SILL - 0.28, SILL - 0.04, 0, TAU, 'frame', 0.05, step=0.55, close=True)
    k.arc(back - 0.30, back - 0.02, SILL - 0.04, SILL + 0.03, 0, TAU, 'panel', 0.02, step=0.55, close=True)
    k.arc(back - 0.365, back - 0.335, SILL - 0.19, SILL - 0.13, 0, TAU, 'strip', 0.004, step=0.5, close=True)


# ---------------------------------------------------------------- the dome
def rib(k, a, wide, deep, mat='frame', light=True, k0=0.0, k1=1.0, twist=0.0, n=22):
    """One big curved beam: two flanges and a web between them, bolted down at the bottom."""
    side = lambda t: polar(1, a + twist * t + math.pi / 2)
    def run(shape, lift, m):
        fr = []
        for i in range(n + 1):
            t = k0 + (k1 - k0) * i / n
            p, out, _ = dome_at(t, a + twist * t, lift)
            fr.append((p, side(t), out))
        k.sweep(shape, fr, m)
    if wide < 0.1:      # A thin bar is one solid piece.
        return run(cut(wide, deep, 0.018), -deep / 2, mat)
    run(cut(wide, 0.09, 0.02), 0.0, mat)
    run(cut(wide * 0.36, deep, 0.02), -deep / 2, 'hull')
    run(cut(wide * 0.8, 0.10, 0.025), -deep, mat)
    if light:
        run(cut(wide * 0.18, 0.02, 0.004), -deep - 0.058, 'strip')
    for i in range(1, 8):
        t = k0 + (k1 - k0) * i / 8
        p, out, along = dome_at(t, a + twist * t, -deep / 2)
        k.beam(p - side(t) * wide * 0.42, p + side(t) * wide * 0.42, 0.05, deep * 0.9, 'frame', 0.012, up=out)


def foot(k, a, wide):
    p = polar(WALL - 0.30, a, SILL - 0.04)
    k.box(p, (0.62, 0.42, wide * 1.7), 'panel', a, 0.05)
    k.box(p + (0, 0.42, 0), (0.46, 0.22, wide * 1.35), 'frame', a, 0.05)
    for s in (-1, 1):
        for j in (0, 1):
            k.drum(p + polar(1, a + math.pi / 2) * s * wide * 0.7 + polar(-0.2 + 0.3 * j, a) + (0, 0.40, 0), (0, 1, 0), 0.045, 0.06, 'steel', 6, 0.008)
    k.box(polar(WALL - 0.62, a, SILL + 0.06), (0.03, 0.2, wide * 0.8), 'warn', a, 0.006)


def hoop(k, t, wide, deep, lift, mat, n=96):
    fr = []
    for i in range(n):
        p, out, along = dome_at(t, i / n * TAU, lift)
        fr.append((p, along, out))
    k.sweep(cut(wide, deep, 0.018), fr, mat, closed=True)


def crown(k):
    r, y = dome(1)
    k.arc(r - 0.22, r + 0.42, y - 0.46, y + 0.06, 0, TAU, 'frame', 0.05, step=0.3, close=True)
    k.arc(r - 0.26, r - 0.21, y - 0.32, y - 0.24, 0, TAU, 'strip', 0.005, step=0.3, close=True)
    for i in range(12):
        a = i / 12 * TAU
        k.box(polar(r + 0.1, a, y - 0.56), (0.42, 0.14, 0.2), 'panel', a, 0.03)
    for i in range(3):
        a = i / 3 * math.pi
        k.beam(polar(r - 0.1, a, y - 0.1), polar(-r + 0.1, a, y - 0.1), 0.10, 0.16, 'hull', 0.02, step=0.6)


def cage(k, look):
    if look == 'b':             # Lantern: a net of crossing ribs.
        for i in range(12):
            for s in (-1, 1):
                rib(k, i / 12 * TAU, 0.20, 0.22, light=s > 0, twist=s * deg(75), k1=0.93)
        for t in (0.33, 0.62):
            hoop(k, t, 0.10, 0.16, -0.10, 'hull')
    elif look == 'c':           # Harbor: a few great arches, and long open windows between them.
        for i in range(6):
            a = (i + 0.5) / 6 * TAU
            for s in (-1, 1):
                rib(k, a + s * 0.05, 0.30, 0.55, light=s > 0)
            foot(k, a, 0.62)
        for i in range(6):
            rib(k, i / 6 * TAU, 0.09, 0.14, 'hull', False)
        hoop(k, 0.52, 0.16, 0.26, -0.14, 'frame')
    else:                       # Crown: twelve strong ribs that meet in a round window, thin bars between them.
        for i in range(RIBS):
            a = (i + 0.5) / RIBS * TAU
            rib(k, a, 0.34, 0.46)
            foot(k, a, 0.40)
            for t in (1 / 3, 2 / 3):
                rib(k, a + t * TAU / RIBS, 0.07, 0.10, 'hull', False, 0.0, 0.90, n=16)
        for t, w, d in ((0.24, 0.12, 0.18), (0.50, 0.17, 0.30), (0.76, 0.12, 0.18)):
            hoop(k, t, w, d, -d / 2, 'frame')
        for i in range(RIBS):   # A bolted plate where a rib crosses a hoop.
            a = (i + 0.5) / RIBS * TAU
            for t in (0.24, 0.50, 0.76):
                p, out, along = dome_at(t, a, -0.5)
                k.beam(p - along * 0.24, p + along * 0.24, 0.46, 0.05, 'panel', 0.02, up=out)
                for u in (-1, 1):
                    for v in (-1, 1):
                        k.drum(p + along * 0.17 * u + polar(1, a + math.pi / 2) * 0.17 * v - out * 0.02, -out, 0.03, 0.03, 'steel', 6, 0)
    crown(k)


# ---------------------------------------------------------------- lights and screens over the field
def rigs(k):
    r, y = D['rig']['r'], D['rig']['y']
    n = 48
    ring = lambda dr, dy: [polar(r + dr, i / n * TAU, y + dy) for i in range(n)]
    for dr, dy in ((-0.16, 0), (0.16, 0), (0, 0.27)):
        k.tube(ring(dr, dy), 0.028, 'steel', 6, closed=True)
    for i in range(n):
        a, b = i / n * TAU, (i + 1) / n * TAU
        k.tube([polar(r - 0.16, a, y), polar(r + 0.16, b, y)], 0.012, 'steel', 5, caps=False)
        k.tube([polar(r - 0.16, a, y), polar(r, b, y + 0.27)], 0.012, 'steel', 5, caps=False)
        k.tube([polar(r + 0.16, b, y), polar(r, b, y + 0.27)], 0.012, 'steel', 5, caps=False)
    for i in range(6):          # Cables up to the dome.
        a = (i + 0.5) / 6 * TAU
        p, _, _ = dome_at(0.74, a, -0.5)
        k.tube([polar(r, a, y + 0.27), p], 0.014, 'rubber', 6)
        k.box(polar(r, a, y + 0.2), (0.16, 0.16, 0.16), 'frame', a, 0.02)
    for a in lamp_angles():     # Stadium lamps: a housing, cooling fins, and a square of bright glass that looks at the field.
        at = polar(r, a, y - 0.34)
        d = np.array([0, 0.25, 0]) - at
        d /= np.linalg.norm(d)
        side = polar(1, a + math.pi / 2)
        for s in (-1, 1):
            k.beam(at + side * s * 0.36 + (0, 0.34, 0), at + side * s * 0.36, 0.05, 0.03, 'frame', 0.008)
        k.beam(at - d * 0.12, at + d * 0.10, 0.66, 0.36, 'dark', 0.03, up=np.cross(side, d))
        for j in range(6):
            k.beam(at - d * 0.12 + side * (-0.25 + 0.1 * j), at - d * 0.20 + side * (-0.25 + 0.1 * j), 0.02, 0.30, 'steel', 0.004, up=np.cross(side, d))
        up = np.cross(side, d)
        for u in (-0.21, 0, 0.21):
            k.beam(at + d * 0.10 + side * u, at + d * 0.112 + side * u, 0.17, 0.27, 'lens', 0.003, up=up)
        for s in (-1, 1):       # Barn doors.
            k.beam(at + d * 0.10 + up * s * 0.19, at + d * 0.24 + up * s * 0.23, 0.64, 0.012, 'dark', 0.003, up=up)


def lamp_angles():
    return [deg(g) for g in D['rig']['lamps']]


def boards(k):
    """Frames for the two hanging screens. The site draws the score on them."""
    for x, y, z, turn, w, h in D['screens']:
        a = deg(turn)
        out, side = polar(1, a), polar(1, a + math.pi / 2)
        tip = deg(D['screenTip'])
        look, up = out * math.cos(tip) - np.array([0, math.sin(tip), 0]), np.array([0, math.cos(tip), 0]) + out * math.sin(tip)
        mid = np.array([x, y, z])
        k.beam(mid - look * 0.24, mid - look * 0.05, w + 0.16, h + 0.16, 'dark', 0.04, up=up)
        for s in (-1, 1):
            k.beam(mid + side * s * (w / 2 + 0.06) - up * (h / 2 + 0.1) - look * 0.02, mid + side * s * (w / 2 + 0.06) + up * (h / 2 + 0.1) - look * 0.02, 0.10, 0.12, 'frame', 0.02)
            k.beam(mid + up * s * (h / 2 + 0.06) - side * (w / 2 + 0.1) - look * 0.02, mid + up * s * (h / 2 + 0.06) + side * (w / 2 + 0.1) - look * 0.02, 0.12, 0.10, 'frame', 0.02)
            k.beam(mid + side * s * w * 0.3 - look * 0.24, mid + side * s * w * 0.3 - look * 0.34, 0.5, h * 0.7, 'hull', 0.03, up=up)
            p, _, _ = dome_at(0.60, math.atan2(z, x) + s * 0.14, -0.45)
            k.tube([mid + side * s * w * 0.38 + up * (h / 2 + 0.08) - look * 0.1, p], 0.022, 'steel', 8)
        k.tube([mid - look * 0.3, mid - look * 0.6 + (0, 0.5, 0), dome_at(0.52, math.atan2(z, x), -0.45)[0]], 0.03, 'rubber', 8)


# ---------------------------------------------------------------- outside
def outside(k):
    # Four arms with things docked to them.
    for i, g in enumerate((20, 118, 203, 297)):
        a = deg(g)
        p0, p1 = polar(WALL + 0.5, a, -1.6), polar(44, a, -3.2 + i)
        side = polar(1, a + math.pi / 2)
        truss(k, p0, p1, side, 1.3, 15)
        end = p1
        k.drum(end - side * 3.5, side, 1.9, 7, 'panel', 20, 0.3)
        for s in (-3.2, -1.1, 1.1, 3.1):
            k.drum(end + side * (s - 0.12), side, 1.98, 0.24, 'frame', 20, 0)
        k.drum(end + side * 3.5, side, 1.2, 1.1, 'hull', 20, 0.2)
        k.drum(end - side * 4.3, side, 1.0, 0.8, 'steel', 20, 0.15)
        for s in (-1, 1):       # Wings that catch the light, in a frame.
            q = end + side * s * 1.4
            for j in range(3):
                u0, u1 = 2.4 + j * 4.3, 2.4 + j * 4.3 + 4.0
                up = np.array([0, 1, 0]) * s
                k.beam(q + up * u0, q + up * u1, 3.4, 0.05, 'solar', 0, up=polar(1, a), step=2)
                k.beam(q + up * u0 - side * 1.75, q + up * u1 - side * 1.75, 0.09, 0.1, 'steel', 0.02)
                k.beam(q + up * u0 + side * 1.75, q + up * u1 + side * 1.75, 0.09, 0.1, 'steel', 0.02)
            k.beam(q, q + np.array([0, 1, 0]) * s * 15.2, 0.16, 0.16, 'steel', 0.03)
        dish = polar(30, a, 0.2 - 2 + i * 0.7)
        k.tube([polar(30, a, -2.4 + i * 0.6), dish], 0.1, 'steel', 8)
        n = 20
        k.sweep(ring_shape(1, n), [(dish + np.array([0, 0.12 * s * s, 0]) * 1.6, polar(1, a), side, 0.15 + 0.5 * s) for s in np.linspace(0, 2.4, 6)], 'panel', caps=False)
    # The station's own great ring, which passes far below and rises on both sides.
    c = np.array(D['bigRing']['at'], float)
    rad, tilt, spin = D['bigRing']['r'], deg(D['bigRing']['tilt']), deg(D['bigRing']['turn'])
    ax = np.array([math.cos(spin), 0, math.sin(spin)])
    ay = np.array([-math.sin(spin) * math.sin(tilt), math.cos(tilt), math.cos(spin) * math.sin(tilt)])
    az = np.cross(ax, ay)
    n = 112
    def hoop_(dr, dz, w, h, m, cc=0.3, every=None):
        fr = []
        for i in range(n):
            t = i / n * TAU
            o = ax * math.cos(t) + ay * math.sin(t)
            fr.append((c + o * (rad + dr) + az * dz, az, o))
        if every is None:
            k.sweep(cut(w, h, cc), fr, m, closed=True)
        else:
            for i in range(0, n, every):
                t = [fr[(i + j) % n] for j in range(every - 1)]
                k.sweep(cut(w, h, cc), t, m)
    hoop_(0, 0, 7.0, 5.0, 'panel', 1.1)
    hoop_(0, 0, 7.6, 3.0, 'hull', 0.5, 5)
    hoop_(-2.7, 0, 3.0, 0.9, 'frame', 0.2, 4)
    hoop_(3.0, 1.6, 1.0, 1.3, 'steel', 0)
    hoop_(3.0, -1.6, 1.0, 1.3, 'steel', 0)
    for i in range(8):
        t = (i + 0.3) / 8 * TAU
        o = ax * math.cos(t) + ay * math.sin(t)
        k.beam(c + o * (rad - 2.5), c + o * 8, 2.2, 2.2, 'hull', 0.4, up=az, step=16)
        k.drum(c + o * (rad + 2.6) - az * 5, az, 2.1, 10, 'panel', 18, 0.5)
    k.drum(c - az * 9, az, 9, 18, 'panel', 32, 2)


def truss(k, p0, p1, side, w, n):
    up = np.array([0, 1.0, 0])
    corner = lambda t, s, u: p0 + (p1 - p0) * t + side * s * w / 2 + up * u * w / 2
    for s in (-1, 1):
        for u in (-1, 1):
            k.tube([corner(0, s, u), corner(1, s, u)], 0.07, 'steel', 6, caps=False)
    for i in range(n):
        a, b = i / n, (i + 1) / n
        z = 1 if i % 2 else -1
        for s in (-1, 1):
            k.tube([corner(a, s, z), corner(b, s, -z)], 0.035, 'steel', 5, caps=False)
            k.tube([corner(a, z, s), corner(b, -z, s)], 0.035, 'steel', 5, caps=False)
        if i % 3 == 1:
            k.box(p0 + (p1 - p0) * (a + b) / 2 - (0, w * 0.35, 0), (1.6, w * 0.7, w * 0.8), R.choice(['panel', 'hull', 'gold']), math.atan2(p1[2] - p0[2], p1[0] - p0[0]), 0.08)


PARTS = {'deck': (deck, desks, well, walkways, gallery), 'over': (rigs, boards), 'dome': (cage,), 'outside': (outside,)}


def assemble(look):
    kits = []
    for name, jobs in PARTS.items():
        k = Kit(name)
        for j in jobs:
            j(k, look) if j is cage else j(k)
        kits.append(k)
    return kits


import station_out  # noqa: E402  Lights, pictures and the finished files.
station_out.run(sys.modules[__name__])
