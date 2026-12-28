"""The small things: camera drones, rocks, a ship that goes by, and the garage bay. All our own design.
  npm run art -- station --things      public/3d/fliers.glb and public/3d/bay.glb"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector, noise

import station_bake as sb
import station_out as so
from build import TAU, Kit, cut, ring_shape

R = random.Random(3)


def drone(k):
    """A camera drone as wide as a dinner plate: a round body, a big eye below, and three fans in rings."""
    k.sweep(ring_shape(1, 20), [((0, y, 0), (r, 0, 0), (0, 0, r)) for r, y in ((0.02, 0.062), (0.05, 0.058), (0.078, 0.036), (0.086, 0.008), (0.080, -0.018), (0.055, -0.040), (0.02, -0.046))], 'panel')
    k.sweep(ring_shape(1, 20), [((0, y, 0), (r, 0, 0), (0, 0, r)) for r, y in ((0.0885, 0.012), (0.0895, 0.004), (0.0885, -0.004))], 'dark')
    # The eye hangs in a fork and looks a little down, toward -z.
    d = np.array([0, -0.32, -0.95])
    eye = np.array([0, -0.068, -0.012])
    for s in (-1, 1):
        k.beam(eye + (s * 0.043, 0.035, 0), eye + (s * 0.043, -0.01, 0), 0.010, 0.026, 'frame', 0.003)
    k.drum(eye - d * 0.035, d, 0.036, 0.062, 'dark', 20, 0.008)
    k.drum(eye + d * 0.026, d, 0.031, 0.012, 'steel', 20, 0.003)
    k.drum(eye + d * 0.036, d, 0.025, 0.006, 'lens_dark', 20, 0.002)
    k.box((0, 0.060, 0.02), (0.05, 0.012, 0.03), 'orange', 0, 0.004)
    k.drum((0, 0.06, -0.03), (0, 1, 0), 0.006, 0.05, 'rubber', 6)
    for i in range(3):
        a = i / 3 * TAU + math.pi / 2
        out, side = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        hub = out * 0.185 + np.array([0, 0.012, 0])
        k.beam(out * 0.07, out * 0.115 + (0, 0.004, 0), 0.026, 0.018, 'frame', 0.004)
        k.sweep(cut(0.010, 0.034, 0.003), [(hub + np.array([math.cos(t), 0, math.sin(t)]) * 0.070, (math.cos(t), 0, math.sin(t)), (0, 1, 0)) for t in np.linspace(0, TAU, 28, endpoint=False)], 'hull', closed=True)
        for j in range(3):
            t = j / 3 * TAU + a
            k.beam(hub - (0, 0.010, 0), hub + np.array([math.cos(t), 0, math.sin(t)]) * 0.068 - (0, 0.010, 0), 0.006, 0.006, 'frame', 0)
        k.drum(hub - (0, 0.014, 0), (0, 1, 0), 0.015, 0.026, 'steel', 12, 0.003)
        k.box(out * 0.258 + (0, 0.006, 0), (0.008, 0.010, 0.024), 'strip', a, 0)


def fan(k):
    """One drone fan. The site spins three."""
    for j in range(5):
        t = j / 5 * TAU
        u, w = np.array([math.cos(t), 0, math.sin(t)]), np.array([-math.sin(t), 0, math.cos(t)])
        k.beam(u * 0.012, u * 0.062, 0.018, 0.0025, 'dark', 0, up=np.array([0, 1, 0]) + w * 0.5)


def ship(k):
    """A freighter, 26 m long, flying toward -z: a cabin, a spine with boxes on it, and four engines."""
    sec = lambda z, w, h, y=0: ((0, y, z), (w, 0, 0), (0, h, 0))
    shape = cut(1, 1, 0.24)
    k.sweep(shape, [sec(-12.6, 1.0, 0.8, -0.3), sec(-12.0, 2.2, 1.5, -0.15), sec(-10.6, 3.4, 2.4), sec(-8.4, 3.8, 2.9, 0.1), sec(-7.6, 3.8, 2.9, 0.1), sec(-7.3, 3.0, 2.3)], 'panel')
    k.beam((0, 0.95, -11.0), (0, 1.32, -9.4), 1.9, 0.20, 'lens_dark', 0.05)
    k.beam((0, 0, -7.4), (0, 0, 9.0), 1.3, 1.3, 'frame', 0.15, step=2)
    for i in range(5):
        z = -5.6 + i * 2.9
        for s in (-1, 1):
            m = R.choice(['orange', 'hull', 'panel', 'gold'])
            k.box((s * 1.75, -0.95, z), (2.0, 1.95, 2.6), m, 0, 0.09)
            for j in range(4):
                k.box((s * 2.78, -0.75, z - 0.95 + j * 0.63), (0.07, 1.55, 0.12), 'frame', 0, 0.02)
        k.box((0, 0.62, z), (1.7, 0.5, 2.0), 'dark', 0, 0.06)
    k.beam((0, 0.05, 8.2), (0, 0.05, 11.2), 5.2, 2.7, 'hull', 0.35)
    for x in (-1.75, 1.75):
        for y in (-0.62, 0.78):
            k.sweep(ring_shape(1, 18), [((x, y, z), (r, 0, 0), (0, r, 0)) for z, r in ((11.1, 0.50), (11.6, 0.56), (12.5, 0.74), (12.55, 0.68), (11.8, 0.46))], 'steel')
            k.drum((x, y, 11.72), (0, 0, 1), 0.45, 0.05, 'engine', 18, 0.01)
    for s in (-1, 1):
        k.beam((s * 2.4, 0.2, 9.6), (s * 5.4, 0.9, 10.6), 2.0, 0.16, 'panel', 0.05)
        k.beam((s * 5.4, 0.9, 9.6), (s * 5.4, 0.9, 11.6), 0.14, 0.3, 'strip', 0.02)
    for j in range(16):
        k.box((R.choice((-1.93, 1.93)), R.uniform(-0.3, 0.6), -10 + j * 0.16), (0.05, 0.10, 0.09), 'lamp', 0, 0)


def rock(name, seed, detail):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1)
    o = bpy.context.object
    o.name = o.data.name = name
    off = Vector((seed * 7.3, seed * 3.1, seed * 1.7))
    r = random.Random(seed)
    sq = Vector((r.uniform(0.7, 1.2), r.uniform(0.6, 0.9), r.uniform(0.9, 1.35)))
    pits = [(Vector([r.gauss(0, 1) for _ in range(3)]).normalized(), r.uniform(0.16, 0.5)) for _ in range(11)]
    for v in o.data.vertices:
        d = v.co.normalized()
        h = 1 + 0.42 * noise.fractal(d * 1.1 + off, 1.0, 2.0, 3) + 0.15 * abs(noise.noise(d * 3.1 + off)) + 0.045 * noise.fractal(d * 7 + off, 0.8, 2.1, 4)
        for p, w in pits:
            a = d.angle(p) / w
            if a < 1.3:
                h += -0.16 * w * 2 * max(0, 1 - a * a) + 0.05 * w * 2 * math.exp(-((a - 1.05) / 0.16) ** 2)
        v.co = d * h
        v.co = Vector((v.co.x * sq.x, v.co.y * sq.y, v.co.z * sq.z))
    o.data.materials.clear()
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def bay(k):
    """A corner of the station where robots are worked on. The robot stands at 0, facing -z. The camera is on the +x side, so
    the wall at -x with the window, and the one at +z with the tools, are the two it sees."""
    f = -0.016
    X, Z, H = -2.9, 2.7, 3.1
    nx, nz = 30, 30
    k.sheet((X, f - 0.02, Z), (3.6, f - 0.02, Z), (3.6, f - 0.02, -3.4), (X, f - 0.02, -3.4), 'floor', nx, nz)
    # What the robot stands on: a round lift with a rubber top.
    P = lambda r, a, y: np.array([r * math.cos(a), y, r * math.sin(a)])
    for r0, r1, y0, y1, m in ((0.0, 0.46, f - 0.004, f + 0.0155, 'frame'), (0.46, 0.50, f - 0.004, f + 0.018, 'steel'), (0.52, 0.535, f - 0.012, f - 0.002, 'strip'), (0.50, 0.66, f - 0.02, f - 0.006, 'frame')):
        if r0 == 0:
            k.disc(0.001, r1, y1, m, rings=4, step=0.1)
        else:
            k.arc(r0, r1, y0, y1, 0, TAU, m, 0.004, step=0.1, close=True)
    for i in range(12):
        a0 = i / 12 * TAU
        k.arc(0.68, 0.74, f - 0.0195, f - 0.0175, a0, a0 + TAU / 24, 'warn', 0, step=0.15)
    # --- the wall at -x: a low bench of drawers, and a wide window on space above it.
    lo, hi = 0.98, 2.55
    k.beam((X - 0.12, lo / 2 - 0.05, -3.4), (X - 0.12, lo / 2 - 0.05, Z + 0.2), 0.24, lo + 0.05, 'hull', 0.02, step=0.4)
    k.beam((X - 0.12, (hi + H) / 2 + 0.1, -3.4), (X - 0.12, (hi + H) / 2 + 0.1, Z + 0.2), 0.24, H - hi + 0.3, 'hull', 0.02, step=0.4)
    for y in (lo, hi):
        k.beam((X + 0.02, y, -3.4), (X + 0.02, y, Z), 0.20, 0.10, 'frame', 0.03, step=0.4)
    for z in (-2.3, -0.75, 0.8, 2.3):
        k.beam((X + 0.02, lo, z), (X + 0.02, hi, z), 0.13, 0.20, 'frame', 0.03, step=0.4)
        for y in (lo + 0.1, hi - 0.1):
            for s in (-1, 1):
                k.drum((X + 0.12, y, z + s * 0.035), (1, 0, 0), 0.014, 0.014, 'steel', 6, 0.003)
    k.beam((X + 0.13, lo + 0.055, -3.4), (X + 0.13, lo + 0.055, Z), 0.014, 0.014, 'strip', 0)
    for i in range(7):
        z = -2.9 + i * 0.86
        k.box((X + 0.34, f, z), (0.62, 0.78, 0.82), 'panel' if i % 3 else 'orange', 0, 0.02)
        for j, (y, h) in enumerate(((0.07, 0.26), (0.36, 0.17), (0.56, 0.16))):
            k.beam((X + 0.66, y + h / 2, z - 0.36), (X + 0.66, y + h / 2, z + 0.36), 0.025, h, 'panel' if i % 3 else 'orange', 0.008)
            k.beam((X + 0.685, y + h * 0.72, z - 0.16), (X + 0.685, y + h * 0.72, z + 0.16), 0.02, 0.022, 'steel', 0)
    k.beam((X + 0.36, 0.80, -3.35), (X + 0.36, 0.80, Z - 0.05), 0.74, 0.05, 'dark', 0.012, step=0.4)
    # Things left on the bench: motors, a wheel, a battery, a meter, a vice, spools of wire.
    for z, r, m in ((-0.2, 0.05, 'steel'), (-0.05, 0.05, 'steel'), (0.12, 0.05, 'gold')):
        k.drum((X + 0.40, 0.825, z), (0, 1, 0), 0.022, 0.06, 'dark', 14), k.drum((X + 0.40, 0.885, z), (0, 1, 0), 0.020, 0.04, m, 14)
    for j in range(2):
        q = np.array([X + 0.45, 0.875 + j * 0.0, 0.55 + j * 0.17])
        k.drum(q, (0, 0, 1), 0.05, 0.036, 'rubber', 20, 0.006), k.drum(q - (0, 0, 0.003), (0, 0, 1), 0.03, 0.042, 'steel', 14, 0.004)
    k.box((X + 0.36, 0.825, 1.15), (0.13, 0.09, 0.20), 'dark', 0.2, 0.01), k.box((X + 0.36, 0.915, 1.15), (0.10, 0.012, 0.05), 'red', 0.2, 0.003)
    k.box((X + 0.30, 0.825, -0.75), (0.09, 0.19, 0.14), 'orange', -0.3, 0.014), k.box((X + 0.352, 0.93, -0.735), (0.006, 0.055, 0.10), 'screen', -0.3, 0)
    for j, m in enumerate(('red', 'blue', 'dark', 'gold')):
        q = np.array([X + 0.18, 0.87, 1.55 + j * 0.075])
        k.drum(q, (0, 0, 1), 0.043, 0.055, m, 16, 0.004), k.drum(q - (0, 0, 0.005), (0, 0, 1), 0.052, 0.006, 'panel', 16, 0), k.drum(q + (0, 0, 0.054), (0, 0, 1), 0.052, 0.006, 'panel', 16, 0)
    # --- the wall at +z: tools on a board, shelves of parts, a screen, pipes.
    k.beam((X - 0.2, H / 2, Z + 0.12), (3.6, H / 2, Z + 0.12), 0.24, H + 0.1, 'hull', 0.02, step=0.35)
    k.beam((-1.95, 1.42, Z - 0.015), (0.15, 1.42, Z - 0.015), 0.03, 1.0, 'dark', 0.01, step=0.3)
    for i in range(20):
        for j in range(9):
            k.beam((-1.86 + i * 0.1, 1.0 + j * 0.1, Z - 0.034), (-1.856 + i * 0.1, 1.0 + j * 0.1, Z - 0.034), 0.006, 0.010, 'steel', 0)
    def hang(x, y, parts):
        for (x0, y0, x1, y1, w, m) in parts:
            k.beam((x + x0, y + y0, Z - 0.055), (x + x1, y + y1, Z - 0.055), 0.022, w, m, 0.005, up=(0, 0, 1)) if False else k.beam((x + x0, y + y0, Z - 0.055), (x + x1, y + y1, Z - 0.055), w, 0.022, m, 0.005, up=(0, 0, 1))
    for i in range(7):          # Spanners, big to small
        L = 0.30 - i * 0.026
        hang(-1.80 + i * 0.085, 1.80, [(0, 0, 0, -L, 0.018, 'steel'), (-0.014, 0.0, -0.014, 0.034, 0.012, 'steel'), (0.014, 0.0, 0.014, 0.034, 0.012, 'steel'), (0, -L, 0, -L - 0.03, 0.034, 'steel')])
    for i in range(6):          # Screwdrivers
        hang(-1.10 + i * 0.075, 1.80, [(0, 0, 0, -0.10, 0.030, ('red', 'orange', 'blue')[i % 3]), (0, -0.10, 0, -0.24, 0.009, 'steel')])
    hang(-0.52, 1.78, [(0, 0, 0, -0.26, 0.030, 'orange'), (-0.075, 0.012, 0.065, 0.012, 0.045, 'steel')])                       # Hammer
    hang(-0.30, 1.78, [(0, 0, 0.05, -0.20, 0.020, 'red'), (0.02, 0, -0.03, -0.20, 0.020, 'red'), (0.01, 0, 0.012, 0.07, 0.028, 'steel')])   # Pliers
    hang(-0.12, 1.78, [(0, 0, 0.16, 0, 0.06, 'orange'), (0.03, -0.02, 0.0, -0.13, 0.045, 'dark'), (0.16, 0.004, 0.23, 0.004, 0.022, 'steel'), (-0.02, -0.13, 0.06, -0.15, 0.05, 'dark')])     # Drill
    hang(-1.75, 1.32, [(0, 0, 0.55, 0, 0.05, 'steel'), (0.12, -0.03, 0.12, 0.0, 0.03, 'orange')]), hang(-1.1, 1.32, [(0, 0, 0.34, 0, 0.045, 'panel'), (0, -0.06, 0.40, -0.06, 0.018, 'steel')])
    k.beam((-1.95, 1.99, Z - 0.09), (0.15, 1.99, Z - 0.09), 0.10, 0.04, 'frame', 0.01), k.beam((-1.9, 1.965, Z - 0.10), (0.10, 1.965, Z - 0.10), 0.05, 0.012, 'lamp', 0)
    # A bench under the tools, with an arm lamp and a screen.
    k.beam((-2.2, 0.80, Z - 0.36), (0.55, 0.80, Z - 0.36), 0.70, 0.05, 'dark', 0.012, step=0.35)
    for x in (-2.15, -1.2, -0.3, 0.5):
        k.box((x, f, Z - 0.64), (0.06, 0.79, 0.06), 'frame', 0, 0.01), k.box((x, f, Z - 0.08), (0.06, 0.79, 0.06), 'frame', 0, 0.01)
    k.beam((-2.1, 0.22, Z - 0.36), (0.45, 0.22, Z - 0.36), 0.60, 0.03, 'grate', 0.008, step=0.4)
    for i in range(6):
        k.box((-1.95 + i * 0.44, 0.235, Z - 0.38), (0.34, 0.24 + 0.05 * (i % 3), 0.44), ('orange', 'panel', 'dark', 'blue', 'panel', 'dark')[i], R.uniform(-0.08, 0.08), 0.02)
    k.box((-0.55, 0.825, Z - 0.22), (0.20, 0.02, 0.14), 'dark', math.pi / 2, 0.006), k.beam((-0.55, 0.84, Z - 0.20), (-0.55, 0.96, Z - 0.20), 0.03, 0.02, 'steel', 0.004)
    k.beam((-0.80, 1.05, Z - 0.21), (-0.30, 1.05, Z - 0.21), 0.03, 0.30, 'dark', 0.008), k.beam((-0.78, 1.05, Z - 0.228), (-0.32, 1.05, Z - 0.228), 0.006, 0.27, 'screen', 0)
    # Shelves of labelled boxes, and a tall locker.
    for y in (0.34, 0.80, 1.26, 1.72, 2.18):
        k.beam((0.75, y, Z - 0.24), (2.35, y, Z - 0.24), 0.46, 0.03, 'frame', 0.008, step=0.35)
    for x in (0.75, 2.35):
        for z in (Z - 0.03, Z - 0.45):
            k.box((x, f, z), (0.05, 2.36, 0.05), 'frame', 0, 0.01)
    for j, y in enumerate((0.355, 0.815, 1.275, 1.735)):
        x = 0.80
        while x < 2.16:
            w = R.choice((0.17, 0.22, 0.30))
            if x + w > 2.33:
                break
            h, m = R.uniform(0.16, 0.36), R.choice(['blue', 'orange', 'panel', 'dark', 'panel', 'red', 'dark'])
            k.box((x + w / 2, y, Z - 0.26), (0.36, h, w - 0.02), m, math.pi / 2, 0.012)
            k.beam((x + w * 0.25, y + h * 0.55, Z - 0.445), (x + w * 0.75, y + h * 0.55, Z - 0.445), 0.006, 0.05, 'panel', 0)
            x += w
    k.box((2.85, f, Z - 0.3), (0.55, 2.2, 0.75), 'panel', math.pi / 2, 0.02)
    for j in range(5):
        k.beam((2.65, 1.8 + j * 0.05, Z - 0.585), (3.05, 1.8 + j * 0.05, Z - 0.585), 0.012, 0.02, 'dark', 0)
    # Pipes and cable trays under the roof, lamps on rails.
    for z, r, m in ((Z - 0.12, 0.05, 'copper'), (Z - 0.26, 0.035, 'steel'), (Z - 0.36, 0.05, 'hull')):
        k.tube([(X, H - 0.32, z), (3.6, H - 0.32, z)], r, m, 10)
    for x in np.linspace(X + 0.4, 3.4, 7):
        k.beam((x, H - 0.40, Z), (x, H - 0.40, Z - 0.46), 0.05, 0.05, 'frame', 0.01)
    k.sheet((X, H, -3.4), (3.6, H, -3.4), (3.6, H, Z), (X, H, Z), 'dark', 10, 10)
    for z in (-1.6, 0.0, 1.6):
        k.beam((X, H - 0.10, z), (3.6, H - 0.10, z), 0.16, 0.20, 'frame', 0.03, step=0.5)
    for x in (-1.5, 0.3, 2.0):
        k.beam((x, H - 0.24, -2.6), (x, H - 0.24, 2.0), 0.22, 0.07, 'dark', 0.015), k.beam((x, H - 0.28, -2.55), (x, H - 0.28, 1.95), 0.15, 0.012, 'lens', 0)
    k.beam((3.72, H / 2, -3.4), (3.72, H / 2, Z), 0.24, H, 'hull', 0.02, step=0.5)
    k.beam((X, H / 2, -3.52), (3.6, H / 2, -3.52), 0.24, H, 'hull', 0.02, step=0.5)
    # A hose reel, a fire bottle, tape on the floor.
    k.drum((-2.35, 1.6, Z), (0, 0, -1), 0.16, 0.10, 'orange', 24, 0.01), k.drum((-2.35, 1.6, Z - 0.09), (0, 0, -1), 0.08, 0.03, 'dark', 20, 0.01)
    k.drum((0.63, 0.06, Z - 0.14), (0, 1, 0), 0.065, 0.42, 'red', 18, 0.03), k.drum((0.63, 0.48, Z - 0.14), (0, 1, 0), 0.02, 0.06, 'dark', 10)
    for a, b in (((X + 0.95, f - 0.018, -3.3), (X + 0.95, f - 0.018, Z - 0.95)), ((X + 0.95, f - 0.018, Z - 0.95), (3.4, f - 0.018, Z - 0.95))):
        k.beam(a, b, 0.05, 0.003, 'warn', 0)


def run(b, S):
    sc = bpy.context.scene
    make = so.looks({**b.MATS})
    fl = []
    for name, f in (('drone', drone), ('fan', fan), ('ship', ship)):
        k = Kit(name)
        f(k)
        fl.append(k.make(make))
    rm = make('rock')
    for i in range(3):
        o = rock(f'rock_{i}', i + 1, 5)
        o.data.materials.append(rm)
        fl.append(o)
    # Hidden corners of these stay a little dark. The site lights them itself.
    sc.world = bpy.data.worlds.new('w')
    if '--bay' not in __import__('sys').argv:
        sb.export(fl, 'fliers')
    for o in fl:
        bpy.data.objects.remove(o)
    k = Kit('bay')
    bay(k)
    o = k.make(make)
    print('bay', len(o.data.polygons), len(o.data.vertices), flush=True)
    d = so.sky({**S, 'planet': [-0.95, 0.10, 0.10], 'planetWide': 13}, stars=False, camera_power=1.6)
    lamps = []
    for x in (-1.5, 0.3, 2.0):
        li = bpy.data.lights.new('tube', 'AREA')
        li.shape, li.size, li.size_y, li.energy, li.color = 'RECTANGLE', 0.15, 4.5, 26, (1, 0.95, 0.88)
        q = bpy.data.objects.new('rig', li)
        q.location = so.to_blender((x, 2.80, -0.3))
        sc.collection.objects.link(q)
    so.planet_light(d, (1.0, 0.44, 0.20), 2.0)
    sb.mirror_ball('bay', (0, 0.35, 0))
    if '--view' in __import__('sys').argv:
        so.camera((0.93, 0.5, -0.42), (0.1, 0.17, 0.2), 44)
        sc.view_settings.view_transform = 'AgX'
        sc.render.resolution_x, sc.render.resolution_y, sc.render.image_settings.file_format = 1280, 720, 'PNG'
        sc.render.filepath = so.path('art/renders/bay-view.png')
        bpy.ops.render.render(write_still=True)
        return
    bpy.data.objects.remove(bpy.data.objects['planet'])
    lit = sb.bake([o], b.MATS, {**S, 'planet': [-0.95, 0.10, 0.10]}, b.D, 48 if so.DRAFT else 512, bay=True)
    sb.pack_light([o], lit)
    sb.export([o], 'bay')
