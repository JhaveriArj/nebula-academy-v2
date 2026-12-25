"""The mascot: a purple astronaut-bot, 1.15 m tall.

It is built twice. The model for the site has fingers that bend, and plain eyes and a plain face:
src/ui/three/run/face.ts paints the eyes, lids, brows and mouth on them, and actor.ts does the acting.
The model for the still pictures has its eyes modelled, and six clips to pose it with.

npm run art -- mascot [--draft]
Extra flags: --web (only the model for the site), --no-render, --sheet (a frame from the middle of each clip), --only=<clip>
Reference: art-source/mascot-4x.png
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Matrix, Quaternion, Vector  # noqa: E402

import mascot_kit as kit  # noqa: E402

FPS = 30
HEAD = Vector((0, 0, 0.83))   # centre of the helmet
R = 0.198                     # glass radius

# Where each bone starts and ends when the mascot stands still. Mirrored for the right side.
SHOULDER = Vector((0.128, 0.004, 0.570))
ELBOW = Vector((0.170, 0.012, 0.425))
WRIST = Vector((0.178, -0.022, 0.292))
HAND_END = Vector((0.176, -0.036, 0.205))
HIP = Vector((0.052, 0, 0.322))
KNEE = Vector((0.062, -0.012, 0.180))
ANKLE = Vector((0.062, 0.006, 0.046))


NECK = Vector((0, 0, 0.640))
HEAD_SIZE = 1.13              # the head is drawn at the sizes below, then grown from the neck


def grown(v):
    return NECK + (Vector(v) - NECK) * HEAD_SIZE


def mx(v, side):
    return Vector((v.x * side, v.y, v.z))


# ------------------------------------------------------------------------------- the model
def on_sphere(radius):
    """Lays a flat drawing (x, z in metres, measured along the surface) on the front of the head."""
    def project(x, z, lift):
        a, b = x / radius, z / radius
        d = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
        return HEAD + d * (radius + lift)
    return project


def oval(cx, cz, rx, rz, n=28, power=2.0):
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        pts.append((cx + rx * math.copysign(abs(c) ** (2 / power), c),
                    cz + rz * math.copysign(abs(s) ** (2 / power), s)))
    return pts


EYE_X, EYE_Z = 0.078, -0.008


def build_head(b, web=False):
    face_r = R - 0.012
    # Only the front of each ball: the helmet hides the rest.
    front = Matrix.Translation(HEAD) @ Vector((0, -math.cos(math.radians(23)), -math.sin(math.radians(23)))).to_track_quat("Z", "X").to_matrix().to_4x4()
    for radius, mat, segs, rows in ((face_r, "face", 40, 12), (R, "glass", 44, 13)):
        b.lathe([(radius * math.sin(t), radius * math.cos(t)) for t in (math.radians(84) * (1 - k / rows) for k in range(rows))]
                + [(0, radius)], segs, mat, "head", front)

    # The long highlight on the glass
    glass = on_sphere(face_r)      # laid just under the glass, so it throws no second shadow
    arc = [(-0.164 + 0.032 * (k / 9) ** 1.8, -0.048 + 0.112 * k / 9) for k in range(10)]
    b.strip(arc, [0.0135 * math.sin(math.pi * (0.12 + 0.76 * k / 9)) ** 0.5 for k in range(10)],
            lambda x, z, lift: glass(x, z, 0.0012 + 0.0006 * lift), "glint", "head")

    put = on_sphere(face_r)
    for side, bone in ((-1, "eye_r"), (1, "eye_l")):
        cx = EYE_X * side
        if web:
            # One soft dome. Everything on it is painted, so it can look about and shut.
            b.patch(oval(cx, EYE_Z, 0.0560, 0.0700, 40), lambda x, z, t: put(x, z, 0.0004 + 0.0076 * min(1, math.sqrt(t * 1.05))),
                    "eye", bone, 9, (cx, EYE_Z))
            continue
        b.patch(oval(cx, EYE_Z, 0.0525, 0.0665), lambda x, z, t: put(x, z, 0.0008 + 0.002 * min(1, t * 3)),
                "eyeline", bone, 3, (cx, EYE_Z))
        b.patch(oval(cx, EYE_Z, 0.0455, 0.0595), lambda x, z, t: put(x, z, 0.0034 + 0.0045 * math.sqrt(t)),
                "eye", bone, 5, (cx, EYE_Z))
        gx, gz = cx - 0.013, EYE_Z + 0.036
        b.patch(oval(gx, gz, 0.0175, 0.0175, 20), lambda x, z, t: put(x, z, 0.0080 + 0.0016 * t),
                "glint", bone, 2, (gx, gz))
        # A dark pupil, a lit crescent low in the iris, and a second small highlight.
        b.patch(oval(cx, EYE_Z - 0.002, 0.0245, 0.0340, 24), lambda x, z, t: put(x, z, 0.0078 + 0.0008 * t),
                "eyeline", bone, 2, (cx, EYE_Z - 0.002))
        n = 14
        low = [(cx + 0.0335 * math.cos(math.radians(205 + 130 * k / n)), EYE_Z + 0.0455 * math.sin(math.radians(205 + 130 * k / n))) for k in range(n + 1)]
        b.strip(low, [0.0062 * math.sin(math.pi * (0.06 + 0.88 * k / n)) + 0.0008 for k in range(n + 1)],
                lambda x, z, lift: put(x, z, 0.0078 + 0.0006 * lift), "iris", bone)
        hx, hz = cx + 0.017, EYE_Z - 0.021
        b.patch(oval(hx, hz, 0.0066, 0.0066, 14), lambda x, z, t: put(x, z, 0.0092 + 0.0008 * t), "glint", bone, 2, (hx, hz))

    # Helmet shell: a round cap turned about an axis that points down and forward out of the face.
    tilt, opening = math.radians(23), math.radians(71)
    axis = Vector((0, math.cos(tilt), math.sin(tilt)))
    frame = Matrix.Translation(HEAD) @ axis.to_track_quat("Z", "X").to_matrix().to_4x4()
    # Turn it so that angle 0 is the top of the head.
    top = frame.to_3x3().inverted() @ Vector((0, 0, 1))
    frame = frame @ Matrix.Rotation(math.atan2(top.y, top.x), 4, "Z")

    segs = 60
    out = 0.217
    # theta measured from the face opening; (theta, radius, is_groove)
    rows = [(opening + 0.02, R - 0.004), (opening - 0.012, R + 0.004), (opening - 0.02, R + 0.012),
            (opening - 0.006, out - 0.002), (opening + 0.02, out)]
    seam = math.radians(91)
    t = opening + 0.02
    rows += [(t + (seam - 0.02 - t) * k / 2, out) for k in range(1, 3)]
    rows += [(seam - 0.012, out - 0.005), (seam + 0.012, out - 0.005), (seam + 0.02, out)]
    rows += [(seam + 0.02 + (math.pi - seam - 0.02) * k / 10, out) for k in range(1, 11)]
    meridians = {round(segs * f) % segs for f in (0.0834, 0.9166)}
    verts, faces, mats = [], [], []
    for th, r in rows[:-1]:
        for i in range(segs):
            a = 2 * math.pi * i / segs
            z = -math.cos(th) * r
            verts.append(frame @ Vector((math.sin(th) * r * math.cos(a), math.sin(th) * r * math.sin(a), z)))
    verts.append(frame @ Vector((0, 0, out)))
    n = len(rows) - 1
    for k in range(n - 1):
        for i in range(segs):
            j = (i + 1) % segs
            faces.append([k * segs + i, k * segs + j, (k + 1) * segs + j, (k + 1) * segs + i])
            mats.append("groove" if rows[k][0] == seam - 0.012 or k < 1 else "helmet")
    for i in range(segs):
        faces.append([(n - 1) * segs + i, (n - 1) * segs + (i + 1) % segs, len(verts) - 1])
        mats.append("helmet")
    b.add(verts, faces, mats, "head")

    # Two seams running back over the crown from the ring seam.
    for i in meridians:
        a = 2 * math.pi * i / segs
        pts = []
        for k in range(16):
            th = opening + 0.03 + (math.radians(150) - opening - 0.03) * k / 15
            pts.append((th, a))
        verts, faces = [], []
        for th, a0 in pts:
            for da in (-0.0065, 0.0065):
                r = out + 0.0014
                verts.append(frame @ Vector((math.sin(th) * r * math.cos(a0 + da), math.sin(th) * r * math.sin(a0 + da), -math.cos(th) * r)))
        for k in range(15):
            faces.append([2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2])
        b.add(verts, faces, "groove", "head")

    # Brow: a thick visor band over the top edge of the glass, square at the ends.
    def brow_point(a, th, r):
        return frame @ Vector((math.sin(th) * r * math.cos(a), math.sin(th) * r * math.sin(a), -math.cos(th) * r))
    span, steps = math.radians(66), 28
    section = [(-0.115, 0.221), (-0.135, 0.226), (-0.140, 0.238), (-0.125, 0.246), (0.10, 0.232), (0.115, 0.228), (0.118, 0.214)]
    verts, faces = [], []
    for k in range(steps + 1):
        u = -1 + 2 * k / steps
        a = u * span
        end = max(0, (abs(u) - 0.72) / 0.28)
        for dth, r in section:
            slide = 0.10 * end * (1 if dth < 0 else 0)
            verts.append(brow_point(a, opening + dth + slide, r - 0.012 * end))
    m = len(section)
    for k in range(steps):
        for s in range(m):
            q = (s + 1) % m
            faces.append([k * m + s, (k + 1) * m + s, (k + 1) * m + q, k * m + q])
    faces.append(list(range(m)))
    faces.append([steps * m + s for s in reversed(range(m))])
    b.add(verts, faces, "helmet", "head")

    # Crest: a raised tapered block on the crown.
    import bmesh
    bm = bmesh.new()
    bottom, top_ = [(-0.079, -0.085), (0.079, -0.085), (0.070, 0.085), (-0.070, 0.085)], \
                   [(-0.058, -0.052), (0.058, -0.052), (0.050, 0.060), (-0.050, 0.060)]
    lo = [bm.verts.new((x, y, 0)) for x, y in bottom]
    hi = [bm.verts.new((x, y, 0.082 if y < 0 else 0.066)) for x, y in top_]
    bm.faces.new(list(reversed(lo)))
    bm.faces.new(hi)
    for i in range(4):
        bm.faces.new([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]])
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.009, segments=3, profile=0.5, affect="EDGES")
    place = Matrix.Translation(HEAD) @ Matrix.Rotation(math.radians(10), 4, "X") @ Matrix.Translation((0, 0, 0.180))
    bmesh.ops.transform(bm, matrix=place, verts=bm.verts)
    b.add_bm(bm, "helmet", "head")

    for side, s in ((-1, "r"), (1, "l")):
        # Ear disc, with a chevron laid into it.
        ear = HEAD + Vector((0.207 * side, 0.004, -0.028))
        rx, ry, rz = 0.034, 0.071, 0.088
        lean = Matrix.Rotation(math.radians(7 * side), 3, "Y")
        b.ellipsoid(ear, (rx, ry, rz), "yellow", "head", 28, 10, lean)
        b.ellipsoid(ear - Vector((0.010 * side, 0, 0)), (0.026, 0.079, 0.096), "groove", "head", 24, 6, lean)

        def on_ear(y, z, lift, ear=ear, side=side, lean=lean):
            k = max(0.0, 1 - (y / ry) ** 2 - (z / rz) ** 2)
            return ear + lean @ Vector((side * (rx * math.sqrt(k) + 0.0004 + 0.0022 * lift), y, z))
        line = [(-0.050, -0.040), (-0.046, -0.010), (-0.034, 0.018), (-0.012, 0.046), (0.012, 0.022), (0.028, -0.010), (0.036, -0.046)]
        fine = []
        for p, q in zip(line, line[1:]):
            fine += [(p[0] + (q[0] - p[0]) * k / 3, p[1] + (q[1] - p[1]) * k / 3) for k in range(3)]
        fine.append(line[-1])
        fine = fine if side > 0 else fine[::-1]
        b.strip(fine, [0.021] * len(fine), on_ear, "amber", "head")

        # Antenna: socket, stem, ball.
        base = HEAD + Vector((0.132 * side, -0.010, 0.158))
        tip = HEAD + Vector((0.236 * side, -0.016, 0.292))
        d = (tip - base).normalized()
        turn = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        b.lathe([(0, -0.012), (0.024, -0.012), (0.024, 0.006), (0.021, 0.011), (0.012, 0.013), (0, 0.013)], 18, "helmet", "head",
                Matrix.Translation(base) @ turn)
        b.limb(base, tip, [(0, 0.0085), (0.5, 0.0075), (1, 0.0075)], "helmet", f"antenna_{s}", 10)
        b.ellipsoid(tip + d * 0.022, (0.036,) * 3, "yellow", f"antenna_{s}", 20, 12)

        # Fin: a swept blade behind the ear.
        out2d = [(-0.02, -0.060), (0.046, -0.078), (0.080, -0.048), (0.068, 0.000), (0.178, 0.196), (-0.02, 0.078)]
        sweep = Matrix.Translation(HEAD + Vector((0.168 * side, 0.112, 0.010)))
        x_axis = Vector((0.90 * side, 0.436, 0))
        z_axis = Vector((0, 0, 1))
        rot = Matrix((x_axis, z_axis, x_axis.cross(z_axis))).transposed().to_4x4()
        # Thin at the edge and thick along the middle, like a cut gem.
        n, blade, faces = len(out2d), [], []
        for z in (0.0035, -0.0035):
            blade += [sweep @ rot @ Vector((x, y, z)) for x, y in out2d]
        blade += [sweep @ rot @ Vector((0.028, 0.004, z)) for z in (0.021, -0.021)]
        for k in range(n):
            q = (k + 1) % n
            faces += [[k, q, 2 * n], [n + q, n + k, 2 * n + 1], [k, n + k, n + q, q]]
        b.add(blade, faces, "fin", "head")


def band(b, at, axis, radius, mat, bone, wide):
    """A thin raised ring around a limb: a seam, a stripe or a cuff."""
    h = wide / 2
    b.lathe([(radius - 0.003, -h - 0.001), (radius + 0.0010, -h), (radius + 0.0018, 0), (radius + 0.0010, h), (radius - 0.003, h + 0.001)],
            26, mat, bone, Matrix.Translation(at) @ Vector(axis).to_track_quat("Z", "Y").to_matrix().to_4x4())


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# Finger joints, in the hand's own space: x across the palm with the thumb at the low end, z along the hand.
FINGERS = {"index_a": ((-0.019, 0, 0.043), (-0.020, 0, 0.061)), "index_b": ((-0.020, 0, 0.061), (-0.020, 0, 0.082)),
           "rest_a": ((0.011, 0, 0.043), (0.012, 0, 0.063)), "rest_b": ((0.012, 0, 0.063), (0.012, 0, 0.088)),
           "thumb": ((-0.024, 0.007, 0.014), (-0.039, 0.012, 0.046))}


def finger_share(v, s):
    """How much each joint of the hand moves this point."""
    thumb = smooth(-0.025, -0.034, v.x) * smooth(0.052, 0.040, v.z) * smooth(0.004, 0.016, v.z)
    along, tip = smooth(0.034, 0.052, v.z), smooth(0.054, 0.070, v.z)
    index = smooth(-0.004, -0.013, v.x)
    out = {"hand": (1 - thumb) * (1 - along), "thumb": thumb}
    for n, k in (("index", index), ("rest", 1 - index)):
        out[f"{n}_a"] = (1 - thumb) * along * (1 - tip) * k
        out[f"{n}_b"] = (1 - thumb) * along * tip * k
    best = sorted(out.items(), key=lambda kv: -kv[1])[:4]
    total = sum(v for _, v in best)
    return {f"{n}_{s}": w / total for n, w in best if w > 0}


HAND_FRAME = {}


def stitches(b, points, mat, bone, long=0.0062, gap=0.0052, thick=0.0013):
    """A row of thread along a line of points on the suit."""
    left, on = 0.0, True
    run = [Vector(points[0])]
    for a, c in zip(points, points[1:]):
        a, c = Vector(a), Vector(c)
        d, at = (c - a).length, 0.0
        while at < d:
            step = min(d - at, (long if on else gap) - left)
            at, left = at + step, left + step
            if on:
                run.append(a.lerp(c, at / d))
            if left >= (long if on else gap) - 1e-7:
                if on and len(run) > 1:
                    p, q = run[0], run[-1]
                    m = Matrix.Translation(p.lerp(q, 0.5)) @ (q - p).to_track_quat("Z", "Y").to_matrix().to_4x4()
                    b.lathe([(0, -(q - p).length * 0.56), (thick, 0), (0, (q - p).length * 0.56)], 4, mat, bone, m)
                on, left = not on, 0.0
                run = [a.lerp(c, at / d)]


def ring_points(at, axis, radius, n=40):
    m = Vector(axis).to_track_quat("Z", "Y").to_matrix()
    return [Vector(at) + m @ Vector((radius * math.cos(math.tau * k / n), radius * math.sin(math.tau * k / n), 0)) for k in range(n + 1)]


def build_body(b, web=False):
    # One soft mitten: palm, three finger lobes and a thumb, melted together
    hand = kit.melted([((0, 0, 0.026), (0.031, 0.027, 0.034)), ((0, 0, 0.004), (0.026, 0.026, 0.016)),
                       ((-0.020, 0, 0.056), (0.0155, 0.022, 0.026)), ((0.002, 0, 0.062), (0.0155, 0.023, 0.027)),
                       ((0.022, 0, 0.056), (0.0145, 0.021, 0.024)), ((-0.034, 0.010, 0.028), (0.013, 0.014, 0.021))] if not web else
                      # Longer, slimmer fingers with a gap at the first one, so it can press a key by itself.
                      [((0, 0, 0.024), (0.031, 0.022, 0.032)), ((0, 0, 0.004), (0.026, 0.024, 0.016)),
                       ((-0.0205, 0, 0.044), (0.0128, 0.0155, 0.022)), ((-0.0215, 0, 0.066), (0.0112, 0.0130, 0.0175)),
                       ((0.003, 0, 0.046), (0.0135, 0.0165, 0.024)), ((0.003, 0, 0.070), (0.0122, 0.0140, 0.019)),
                       ((0.024, 0, 0.042), (0.0125, 0.0155, 0.022)), ((0.0245, 0, 0.062), (0.0110, 0.0130, 0.0165)),
                       ((-0.033, 0.009, 0.026), (0.0115, 0.0125, 0.017)), ((-0.039, 0.012, 0.041), (0.0095, 0.0105, 0.0115))],
                      1300 if web else 420)

    # Neck ring, two-part
    b.lathe([(0, 0.606), (0.080, 0.606), (0.089, 0.611), (0.092, 0.619), (0.092, 0.634), (0.086, 0.641), (0.074, 0.645), (0, 0.650)],
            32, "helmet", "chest")
    b.lathe([(0, 0.638), (0.070, 0.638), (0.072, 0.664), (0, 0.672)], 24, "groove", "head")
    # Torso, one smooth shell that narrows to the hips
    prof = [(0, 0.298), (0.024, 0.300), (0.043, 0.310), (0.058, 0.327), (0.071, 0.350), (0.082, 0.382), (0.090, 0.425),
            (0.096, 0.475), (0.100, 0.525), (0.099, 0.562), (0.092, 0.590), (0.080, 0.608), (0, 0.612)]
    b.lathe(prof, 36, "navy", "chest", sx=1.0, sy=0.82)

    def round_torso(z, a, lift=0.0):
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            if z0 <= z <= z1:
                q = r0 + (r1 - r0) * (z - z0) / (z1 - z0) + lift
                return Vector((q * math.sin(a), -0.82 * q * math.cos(a), z))
    # Stitched panels: a yoke, two side seams and a belt with a buckle
    for zs, w in ((0.455, 0.0032), (0.576, 0.0028)):
        pts = [(math.tau * k / 44, zs + (0.012 * math.cos(2 * math.tau * k / 44) if zs < 0.5 else 0)) for k in range(45)]
        b.strip(pts, [w] * 45, lambda a, z, lift: round_torso(z, a, 0.0006 + 0.0008 * lift), "groove", "chest")
    for a0 in (-0.86, 0.86, 2.4, -2.4):
        pts = [(a0, 0.40 + 0.17 * k / 12) for k in range(13)]
        b.strip(pts, [0.0026] * 13, lambda a, z, lift: round_torso(z, a, 0.0006 + 0.0008 * lift), "groove", "chest")
    if web:
        for zs in (0.4495, 0.4610):
            stitches(b, [round_torso(zs + 0.012 * math.cos(2 * math.tau * k / 60), math.tau * k / 60, 0.0012) for k in range(61)], "thread", "chest")
        for a0 in (-0.86, 0.86):
            for off in (-0.055, 0.055):
                stitches(b, [round_torso(0.468 + 0.10 * k / 8, a0 + off, 0.0012) for k in range(9)], "thread", "chest")
        # A sewn-on patch over the hip: something was mended here.
        corners = [(0.62, 0.418), (0.95, 0.422), (0.93, 0.446), (0.60, 0.442), (0.62, 0.418)]
        edge = [(p[0] + (q[0] - p[0]) * k / 5, p[1] + (q[1] - p[1]) * k / 5) for p, q in zip(corners, corners[1:]) for k in range(5)]
        b.patch(edge, lambda a, z, t: round_torso(z, a, 0.0022 if t else 0.0004), "violet", "chest", 4, (0.775, 0.432))
        stitches(b, [round_torso(z, a, 0.0030) for a, z in [(0.775 + (a - 0.775) * 0.86, 0.432 + (z - 0.432) * 0.8) for a, z in [*edge, edge[0]]]], "thread", "chest", 0.005, 0.004)
    b.lathe([(0.0845, 0.374), (0.0925, 0.376), (0.0950, 0.382), (0.0960, 0.398), (0.0945, 0.404), (0.088, 0.406)], 36, "joint", "chest", sx=1.0, sy=0.82)
    b.ellipsoid(Vector((0, -0.0795, 0.390)), (0.019, 0.0075, 0.0145), "yellow", "chest", 20, 8)
    b.ellipsoid(Vector((0, -0.0850, 0.390)), (0.010, 0.0040, 0.0072), "amber", "chest", 14, 6)
    # A small life-support pack on the back
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((0, 0.098, 0.500)) @ Matrix.Diagonal((0.118, 0.062, 0.150, 1)))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.016, segments=3, profile=0.5, affect="EDGES")
    b.add_bm(bm, "helmet", "chest")
    for x in (-0.030, 0.030):
        b.limb(Vector((x, 0.134, 0.450)), Vector((x, 0.134, 0.550)), [(0, 0.014), (1, 0.014)], "yellow" if x > 0 else "joint", "chest", 14)

    # Badge: an oval button with a six-armed star
    lean = Matrix.Rotation(math.radians(-3), 3, "X")
    centre = Vector((0, -0.0795, 0.522))
    b.ellipsoid(centre, (0.043, 0.0135, 0.053), "pink", "chest", 32, 12, lean)
    for k in range(6):
        a = math.radians(90 + 60 * k)
        end = Vector((0.025 * math.cos(a), 0, 0.031 * math.sin(a)))
        start = centre + lean @ Vector((0, -0.0118, 0))
        stop = centre + lean @ (end + Vector((0, -0.0085, 0)))
        b.limb(start, stop, [(0, 0.0052), (1, 0.0064)], "magenta", "chest", 8)

    for side, s in ((-1, "r"), (1, "l")):
        sh, el, wr = (mx(p, side) for p in (SHOULDER, ELBOW, WRIST))
        b.ellipsoid(sh + Vector((0.002 * side, 0, 0.004)), (0.056, 0.056, 0.055), "navy", f"upper_{s}", 20, 10)
        d = (el - sh).normalized()
        b.limb(sh + d * 0.030, el - d * 0.012, [(0, 0.037), (0.5, 0.0385), (1, 0.0395)], "violet", f"upper_{s}", 20)
        b.ellipsoid(el, (0.0345,) * 3, "joint", f"fore_{s}", 14, 6)
        band(b, sh + d * 0.062, d, 0.0385, "groove", f"upper_{s}", 0.0035)
        band(b, sh + d * 0.082, d, 0.0385, "yellow", f"upper_{s}", 0.010)
        f = (wr - el).normalized()
        b.limb(el + f * 0.012, wr - f * 0.004, [(0, 0.0395), (0.25, 0.041), (0.7, 0.0395), (1, 0.0365)], "violet", f"fore_{s}", 20)
        band(b, el + f * 0.050, f, 0.0405, "groove", f"fore_{s}", 0.0035)
        band(b, el + f * 0.094, f, 0.0395, "groove", f"fore_{s}", 0.0035)
        b.lathe([(0, 0), (0.0385, 0), (0.0405, 0.004), (0.0405, 0.010), (0.0385, 0.014), (0, 0.014)], 20, "joint", f"fore_{s}",
                Matrix.Translation(wr - f * 0.006) @ f.to_track_quat("Z", "Y").to_matrix().to_4x4())
        h = (mx(HAND_END, side) - wr).normalized()
        # x across the palm (thumb side in front), z along the hand
        y = Vector((-side, 0, 0))
        y = (y - h * y.dot(h)).normalized()
        x = -h.cross(y) if side > 0 else h.cross(y)
        c, k = math.cos(math.radians(52)), math.sin(math.radians(52))
        x, y = x * c + y * k, y * c - x * k       # the back of the hand faces out and forward
        frame = Matrix((x * 1.16, y * 1.12, h * 1.08)).transposed().to_4x4()
        HAND_FRAME[s] = Matrix.Translation(wr) @ frame
        b.add([HAND_FRAME[s] @ v for v in hand[0]], hand[1], "pink", [finger_share(v, s) for v in hand[0]] if web else f"hand_{s}")
        if web:
            for at, r, name in ((sh + d * 0.0565, 0.0392, f"upper_{s}"), (sh + d * 0.0680, 0.0392, f"upper_{s}")):
                stitches(b, ring_points(at, d, r), "thread", name)
            for along in (0.0445, 0.0555, 0.0885, 0.0995):
                stitches(b, ring_points(el + f * along, f, 0.0410), "thread", f"fore_{s}")

        hip, knee, ankle = (mx(p, side) for p in (HIP, KNEE, ANKLE))
        d = (knee - hip).normalized()
        b.limb(hip, knee - d * 0.008, [(0, 0.0495), (0.25, 0.0490), (0.6, 0.0470), (1, 0.0445)], "violet", f"thigh_{s}", 20, cap=0.95)
        b.ellipsoid(knee, (0.0370,) * 3, "joint", f"shin_{s}", 14, 6)
        band(b, hip + d * 0.052, d, 0.0480, "groove", f"thigh_{s}", 0.0035)
        b.ellipsoid(knee + Vector((0, -0.030, 0.002)), (0.027, 0.017, 0.030), "navy", f"shin_{s}", 18, 8)   # knee pad
        # a thigh pocket with a flap
        side_out = Vector((side, 0, 0))
        pocket = hip.lerp(knee, 0.52) + side_out * 0.0445
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(pocket) @ Matrix.Diagonal((0.014, 0.044, 0.046, 1)))
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(pocket + Vector((0.003 * side, 0, 0.018))) @ Matrix.Diagonal((0.014, 0.047, 0.014, 1)))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.004, segments=2, profile=0.5, affect="EDGES")
        b.add_bm(bm, "joint", f"thigh_{s}")
        d = (ankle - knee).normalized()
        b.limb(knee + d * 0.010, ankle, [(0, 0.0450), (0.35, 0.0400), (0.75, 0.0300), (1, 0.0250)], "violet", f"shin_{s}", 20)
        band(b, knee + d * 0.058, d, 0.0385, "groove", f"shin_{s}", 0.0035)
        band(b, ankle - d * 0.036, d, 0.0320, "yellow", f"shin_{s}", 0.009)
        if web:
            stitches(b, ring_points(hip + (knee - hip).normalized() * 0.0465, knee - hip, 0.0492), "thread", f"thigh_{s}")
            stitches(b, ring_points(knee + d * 0.0525, d, 0.0398), "thread", f"shin_{s}")
        # Shoe: a wedge with a heel, seen from the side
        side_view = [(0.040, 0.0), (0.040, 0.030), (0.030, 0.062), (-0.004, 0.066), (-0.030, 0.046), (-0.078, 0.026),
                     (-0.090, 0.012), (-0.084, 0.0), (-0.030, 0.0), (-0.012, 0.013), (0.008, 0.013), (0.014, 0.0)]
        rot = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_4x4()
        b.slab(side_view[::1], 0.062, Matrix.Translation((ankle.x, ankle.y, 0)) @ rot, "fin", f"foot_{s}", 0.0105, 3,
               lambda x, y: 0.82 if x < -0.07 else (0.86 if y > 0.05 else 1))


# ----------------------------------------------------------------------------- the skeleton
BONES = {}


def bone(name, head, tail, parent):
    BONES[name] = (Vector(head), Vector(tail), parent)


def build_rig(mesh_obj, web=False):
    BONES.clear()
    bone("hips", (0, 0, 0.330), (0, 0, 0.400), None)
    bone("chest", (0, 0, 0.400), (0, 0, 0.600), "hips")
    bone("head", NECK, grown(HEAD), "chest")
    for side, s in ((-1, "r"), (1, "l")):
        e = grown(on_sphere(R - 0.012)(EYE_X * side, EYE_Z, 0.0))
        bone(f"eye_{s}", e, e + Vector((0, 0, 0.05)), "head")
        bone(f"antenna_{s}", grown(HEAD + Vector((0.132 * side, -0.010, 0.158))),
             grown(HEAD + Vector((0.236 * side, -0.016, 0.292))), "head")
        bone(f"upper_{s}", mx(SHOULDER, side), mx(ELBOW, side), "chest")
        bone(f"fore_{s}", mx(ELBOW, side), mx(WRIST, side), f"upper_{s}")
        bone(f"hand_{s}", mx(WRIST, side), mx(HAND_END, side), f"fore_{s}")
        if web:
            for n, (h, t) in FINGERS.items():
                up = {"index_b": "index_a", "rest_b": "rest_a"}.get(n, "hand")
                bone(f"{n}_{s}", HAND_FRAME[s] @ Vector(h), HAND_FRAME[s] @ Vector(t), f"{up}_{s}")
        bone(f"thigh_{s}", mx(HIP, side), mx(KNEE, side), "hips")
        bone(f"shin_{s}", mx(KNEE, side), mx(ANKLE, side), f"thigh_{s}")
        a = mx(ANKLE, side)
        bone(f"foot_{s}", a, a + Vector((0, -0.07, -0.02)), f"shin_{s}")

    data = bpy.data.armatures.new("mascot_rig")
    rig = bpy.data.objects.new("mascot", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (h, t, parent) in BONES.items():
        eb = data.edit_bones.new(name)
        eb.head, eb.tail = h, t
        if parent:
            eb.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh_obj.parent = rig
    mesh_obj.modifiers.new("Armature", "ARMATURE").object = rig
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return rig


# --------------------------------------------------------------------------------- the acting
# A pose is a few numbers a person can think in: where the hips, wrists and feet are, and how the
# chest and head lean, in degrees (x nods forward, y tips sideways, z turns).
REST = {   # weight on one leg, a hand on the hip, the other hand loose and open
    "hips": (0.020, 0, -0.012), "hips_r": (0, 4, -5), "chest_r": (1, -6, 7), "head_r": (-2, 7, 5),
    "wrist_r": (-0.150, -0.062, 0.398), "wrist_l": (0.252, -0.105, 0.350),
    "pole_r": (-1, 0.45, 0.05), "pole_l": (0.8, 0.8, -0.3),
    "hand_r": (14, 0, 0), "hand_l": (-14, -10, 0),
    "foot_r": (-0.044, -0.030, 0), "foot_l": (0.024, 0.012, 0), "foot_rr": (0, 0, -26), "foot_lr": (0, 0, 12),
    "eye_r": (1, 1, 0), "eye_l": (1, 1, 0),  # height, width, unused
    "droop": (0, 0, 0),                       # antenna tilt: right, left, unused
}


def rot(deg):
    x, y, z = (math.radians(v) for v in deg)
    return (Matrix.Rotation(z, 4, "Z") @ Matrix.Rotation(y, 4, "Y") @ Matrix.Rotation(x, 4, "X"))


def about(parent, pivot, r):
    return parent @ Matrix.Translation(pivot) @ r @ Matrix.Translation(-pivot)


EYE_OUT = {s: (on_sphere(R)(EYE_X * side, EYE_Z, 0) - HEAD).normalized() for side, s in ((-1, "r"), (1, "l"))}


def two_bone(root, target, l1, l2, pole):
    """Where the middle joint goes so that two links reach the target, bending toward the pole."""
    d = target - root
    dist = max(1e-4, min(d.length, (l1 + l2) * 0.9995))
    dist = max(dist, abs(l1 - l2) + 1e-3)
    u = d.normalized()
    along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    up = math.sqrt(max(0, l1 * l1 - along * along))
    side = pole - u * pole.dot(u)
    side = side.normalized() if side.length > 1e-5 else Vector((0, 1, 0))
    return root + u * along + side * up, root + u * dist


def swing(base_q, rest_dir, new_dir):
    return (base_q @ rest_dir).rotation_difference(new_dir) @ base_q


def solve(p, antenna):
    """Turns a pose into one matrix per bone, each saying how that part moved from rest."""
    D = {}
    hips = BONES["hips"][0]
    D["hips"] = Matrix.Translation(Vector(p["hips"])) @ about(Matrix(), hips, rot(p["hips_r"]))
    D["chest"] = about(D["hips"], BONES["chest"][0], rot(p["chest_r"]))
    D["head"] = about(D["chest"], NECK.lerp(grown(HEAD), 0.55), rot(p["head_r"]))  # rolls like a ball in the collar
    for side, s in ((-1, "r"), (1, "l")):
        h, w, _ = p[f"eye_{s}"]
        e = BONES[f"eye_{s}"][0]
        D[f"eye_{s}"] = about(D["head"] @ Matrix.Translation(EYE_OUT[s] * 0.013 * max(0, 1 - h)), e,
                             Matrix.Diagonal((w, 1, h, 1)))  # comes forward as it shuts, to stay on the round face
        i = 0 if s == "r" else 1
        ax, ay = antenna[i]
        D[f"antenna_{s}"] = about(D["head"], BONES[f"antenna_{s}"][0],
                                  rot((ax, ay + p["droop"][i] * side, 0)))
        # arms: wrists are placed relative to the chest
        chest_q = D["chest"].to_quaternion()
        S0, E0, W0 = (BONES[f"{n}_{s}"][0] for n in ("upper", "fore", "hand"))
        S = D["chest"] @ S0
        target = D["chest"] @ Vector(p[f"wrist_{s}"])
        E, W = two_bone(S, target, (E0 - S0).length, (W0 - E0).length, chest_q @ Vector(p[f"pole_{s}"]))
        qu = swing(chest_q, (E0 - S0).normalized(), (E - S).normalized())
        qf = swing(qu, (W0 - E0).normalized(), (W - E).normalized())
        D[f"upper_{s}"] = Matrix.Translation(S) @ qu.to_matrix().to_4x4() @ Matrix.Translation(-S0)
        D[f"fore_{s}"] = Matrix.Translation(E) @ qf.to_matrix().to_4x4() @ Matrix.Translation(-E0)
        D[f"hand_{s}"] = about(D[f"fore_{s}"], W0, rot(p[f"hand_{s}"]))
        # legs: feet stay where they are put
        H0, K0, A0 = (BONES[f"{n}_{s}"][0] for n in ("thigh", "shin", "foot"))
        H = D["hips"] @ H0
        A = A0 + Vector(p[f"foot_{s}"])
        K, A = two_bone(H, A, (K0 - H0).length, (A0 - K0).length, Vector((0.12 * side, -1, 0)))
        qh = swing(Quaternion(), (K0 - H0).normalized(), (K - H).normalized())
        qk = swing(qh, (A0 - K0).normalized(), (A - K).normalized())
        D[f"thigh_{s}"] = Matrix.Translation(H) @ qh.to_matrix().to_4x4() @ Matrix.Translation(-H0)
        D[f"shin_{s}"] = Matrix.Translation(K) @ qk.to_matrix().to_4x4() @ Matrix.Translation(-K0)
        D[f"foot_{s}"] = Matrix.Translation(A) @ rot(p[f"foot_{s}r"]) @ Matrix.Translation(-A0)
    return D


def ease(t):
    return t * t * t * (t * (t * 6 - 15) + 10)


def mix(a, b, t):
    out = {}
    for k in REST:
        va, vb = a.get(k, REST[k]), b.get(k, REST[k])
        out[k] = tuple(x + (y - x) * t for x, y in zip(va, vb))
    return out


def from_keys(keys):
    """keys: [(second, pose)]. Eases from each pose to the next."""
    def at(t):
        if t <= keys[0][0]:
            return mix(keys[0][1], keys[0][1], 0)
        for (t0, a), (t1, b) in zip(keys, keys[1:]):
            if t <= t1:
                return mix(a, b, ease((t - t0) / (t1 - t0)))
        return mix(keys[-1][1], keys[-1][1], 0)
    return at


def add(p, key, delta):
    p[key] = tuple(a + b for a, b in zip(p[key], delta))


def blink(p, t, at, length=0.2):
    k = abs(t - at) / (length / 2)
    if k < 1:
        shut = 1 - 0.93 * (1 - k * k)
        for e in ("eye_r", "eye_l"):
            p[e] = (p[e][0] * shut, p[e][1] * (1 + 0.06 * (1 - k)), 0)


def idle(t):
    w = 2 * math.pi / 3.6
    p = mix(REST, REST, 0)
    breathe = math.sin(w * t)
    add(p, "hips", (0.004 * math.sin(w * t), 0, -0.0025 + 0.0025 * breathe))
    add(p, "chest_r", (1.3 * breathe, 1.4 * math.sin(w * t), 0))
    add(p, "head_r", (1.6 * math.sin(w * t + 0.9), 2.4 * math.sin(w * t + 0.4), 5.0 * math.sin(w * t)))
    add(p, "droop", (3 * math.sin(2 * w * t), 3 * math.sin(2 * w * t + 1), 0))
    add(p, "wrist_r", (-0.004 * breathe, -0.004 * math.sin(w * t + 0.6), 0.004 * breathe))
    add(p, "wrist_l", (0.004 * breathe, -0.004 * math.sin(w * t + 1.2), 0.004 * breathe))
    blink(p, t, 1.35)
    blink(p, t, 3.0)
    return p


START = idle(0)


def pose(**k):
    out = dict(START)
    out.update(k)
    return out


def clip_point():
    ready = pose(hips=(0.008, 0, -0.016), chest_r=(2, 0, 8), head_r=(3, 0, 6), wrist_r=(-0.13, -0.12, 0.40))
    out = pose(hips=(-0.014, 0, -0.008), chest_r=(1, -4, -11), head_r=(-2, -4, -13),
               wrist_r=(-0.405, -0.085, 0.605), pole_r=(-0.2, 0.7, -1), hand_r=(0, 0, 0),
               wrist_l=(0.200, 0.000, 0.305))
    hold = dict(out)
    hold.update(wrist_r=(-0.398, -0.090, 0.598), head_r=(-1, -3, -10))
    look = dict(hold)
    look.update(head_r=(1, -3, 10))
    f = from_keys([(0, START), (0.24, ready), (0.62, out), (1.0, hold), (1.35, look), (1.55, look), (2.1, START)])

    def at(t):
        p = f(t)
        blink(p, t, 1.12)
        return p
    return at, 2.1


def clip_think():
    up = pose(hips=(0.012, 0, -0.010), chest_r=(1, 3, -5), head_r=(-5, 9, 12),
              wrist_r=(-0.070, -0.196, 0.598), pole_r=(-0.12, -0.35, -1), hand_r=(6, 8, 0),
              wrist_l=(0.052, -0.150, 0.412), pole_l=(1, 0.3, -0.5), hand_l=(0, 0, 0),
              eye_r=(0.92, 1, 0), eye_l=(0.92, 1, 0))
    other = dict(up)
    other.update(head_r=(-7, 6, -8), hips=(0.004, 0, -0.008))
    f = from_keys([(0, START), (0.5, up), (1.05, up), (1.45, other), (1.85, other), (2.4, START)])

    def at(t):
        p = f(t)
        if 0.6 < t < 1.8:  # the hand taps while it thinks
            add(p, "hand_r", (9 * max(0, math.sin((t - 0.6) * 2 * math.pi / 0.4)), 0, 0))
        blink(p, t, 1.25)
        return p
    return at, 2.4


def clip_confused():
    shrug = dict(chest_r=(-2, -2, 0), wrist_r=(-0.330, -0.120, 0.440), wrist_l=(0.330, -0.120, 0.440),
                 pole_r=(-0.5, 0.5, -1), pole_l=(0.5, 0.5, -1), hand_r=(-20, 25, 0), hand_l=(-20, -25, 0))
    a = pose(hips=(0.006, 0, -0.010), head_r=(-1, 11, 5), eye_r=(0.72, 1.0, 0), eye_l=(1.08, 1.05, 0), droop=(26, 10, 0), **shrug)
    b = pose(hips=(-0.006, 0, -0.012), head_r=(-1, -11, -5), eye_r=(1.08, 1.05, 0), eye_l=(0.72, 1.0, 0), droop=(10, 26, 0), **shrug)
    f = from_keys([(0, START), (0.42, a), (0.95, a), (1.3, b), (1.7, b), (2.2, START)])

    def at(t):
        p = f(t)
        blink(p, t, 1.12)
        return p
    return at, 2.2


def clip_wave():
    up = pose(hips=(-0.008, 0, -0.008), chest_r=(0, -4, 4), head_r=(-1, 7, 7),
              wrist_l=(0.312, -0.135, 0.682), pole_l=(1, 0.1, -0.7), hand_l=(0, 0, 0))
    f = from_keys([(0, START), (0.45, up), (1.65, up), (2.2, START)])

    def at(t):
        p = f(t)
        amount = ease(min(1, max(0, (t - 0.35) / 0.2))) * ease(min(1, max(0, (1.75 - t) / 0.2)))
        s = math.sin((t - 0.4) * 2 * math.pi / 0.42)
        add(p, "wrist_l", (0.030 * s * amount, 0, -0.008 * abs(s) * amount))
        add(p, "hand_l", (0, 22 * s * amount, 0))
        add(p, "head_r", (0, 1.5 * s * amount, 0))
        blink(p, t, 0.3)
        return p
    return at, 2.2


def clip_celebrate():
    down = pose(hips=(0, 0.004, -0.052), chest_r=(9, 0, 0), head_r=(6, 0, 0),
                wrist_r=(-0.215, 0.080, 0.330), wrist_l=(0.215, 0.080, 0.330), eye_r=(0.8, 1.04, 0), eye_l=(0.8, 1.04, 0))
    lift = 0.115
    air = pose(hips=(0, 0, lift), chest_r=(-4, 0, 0), head_r=(-6, 0, 0),
               wrist_r=(-0.350, -0.095, 0.725), wrist_l=(0.350, -0.095, 0.725),
               pole_r=(-0.5, 0.3, -1), pole_l=(0.5, 0.3, -1),
               foot_r=(-0.030, 0.050, lift + 0.050), foot_l=(0.028, 0.004, lift + 0.012),
               foot_rr=(30, 0, -12), foot_lr=(20, 0, 14), eye_r=(1.06, 1.06, 0), eye_l=(1.06, 1.06, 0))
    land = pose(hips=(0, 0, -0.040), chest_r=(6, 0, 0), head_r=(5, 0, 0),
                wrist_r=(-0.330, -0.100, 0.560), wrist_l=(0.330, -0.100, 0.560),
                pole_r=(-0.5, 0.4, -1), pole_l=(0.5, 0.4, -1))
    f = from_keys([(0, START), (0.2, down), (0.42, air), (0.5, air), (0.7, land), (1.0, START)])
    return f, 1.0


def clips():
    return {
        "idle": (idle, 3.6), "point": clip_point(), "think": clip_think(),
        "confused": clip_confused(), "wave": clip_wave(), "celebrate": clip_celebrate(),
    }


def animate(rig, name, at, seconds):
    """Solves every frame and stores it, with springy antennae that lag behind the head."""
    frames = round(seconds * FPS)
    loop = name == "idle"
    rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
    poses = [at(i / FPS) for i in range(frames + 1)]

    ant = [[0.0, 0.0], [0.0, 0.0]]
    vel = [[0.0, 0.0], [0.0, 0.0]]
    previous = None
    path_ = []
    for turn in range(2 if loop else 1):
        for i, p in enumerate(poses):
            tip = solve(p, [(0, 0), (0, 0)])["head"] @ (HEAD + Vector((0, 0, 0.2)))
            v = (tip - previous) if previous is not None else Vector()
            previous = tip
            for k in range(2):
                push = (v.y * 900, -v.x * 900 + v.z * 420 * (1 if k else -1))
                for c in range(2):
                    vel[k][c] += (-0.20 * ant[k][c] - 0.24 * vel[k][c] + push[c] * 0.16)
                    ant[k][c] = max(-24, min(24, ant[k][c] + vel[k][c]))
            if turn == (1 if loop else 0):
                path_.append([tuple(a) for a in ant])
    if loop:
        path_[-1] = path_[0]
    else:  # settle into the first frame of idle
        for i in range(len(path_)):
            left = min(1, (frames - i) / 8)
            path_[i] = [(x * left, y * left) for x, y in path_[i]]

    rig.animation_data_create()
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    for i, p in enumerate(poses):
        D = solve(p, path_[i])
        for pb in rig.pose.bones:
            mine = D[pb.name] @ rest[pb.name]
            if pb.parent:
                q = pb.parent.name
                basis = (rest[q].inverted() @ rest[pb.name]).inverted() @ (D[q] @ rest[q]).inverted() @ mine
            else:
                basis = rest[pb.name].inverted() @ mine
            loc, r, sc = basis.decompose()
            if i and r.dot(pb.rotation_quaternion) < 0:
                r.negate()
            pb.rotation_quaternion = r
            pb.keyframe_insert("rotation_quaternion", frame=i)
            if pb.name in ("hips", "head") or pb.name.startswith("eye"):
                pb.location = loc
                pb.keyframe_insert("location", frame=i)
            if pb.name.startswith("eye"):
                pb.scale = sc
                pb.keyframe_insert("scale", frame=i)
    slot = rig.animation_data.action_slot
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.name = name
    try:
        strip.action_slot = slot
    except Exception:
        pass
    track.mute = True
    return action, slot, frames


def show(rig, action, slot, frame):
    rig.animation_data.action = action
    rig.animation_data.action_slot = slot
    bpy.context.scene.frame_set(frame)


def build(web=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    b = kit.Builder()
    build_head(b, web)
    b.verts = [grown(v) for v in b.verts]
    build_body(b, web)
    obj = b.to_object("mascot_mesh", kit.make_materials())
    kit.fix_normals(obj, grown(HEAD))
    kit.weighted_normals(obj)
    print("parts", kit.census(obj))
    kit.bake_ao(obj)
    return obj


def export():
    """The model for the site: no clips, because actor.ts does the acting."""
    obj = build(web=True)
    rig = build_rig(obj, web=True)
    print("web vertices", len(obj.data.vertices), "triangles", sum(len(p.vertices) - 2 for p in obj.data.polygons))
    glb = kit.path("public", "3d", "mascot.glb")
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_texcoords=False, export_tangents=False, export_draco_mesh_compression_enable=False,
        export_morph=False, export_cameras=False, export_lights=False)
    kit.shrink_glb(glb)
    print("GLB", round(os.path.getsize(glb) / 1024), "KB")


def main():
    export()
    if "--web" in kit.ARGS:
        return
    obj = build()
    rig = build_rig(obj)
    acts = {n: animate(rig, n, at, sec) for n, (at, sec) in clips().items()}
    print("vertices", len(obj.data.vertices), "triangles", sum(len(p.vertices) - 2 for p in obj.data.polygons))

    for t in rig.animation_data.nla_tracks:
        t.mute = True

    kit.visor(obj)
    kit.light_scene()
    cam = kit.camera((1.45, -5.6, 1.0), (0.0, 0, 0.600), 100)
    kit.render_setup(24 if kit.DRAFT else 160)
    cam.data.sensor_fit, cam.data.sensor_height = "VERTICAL", 24.6
    if "--sheet" in kit.ARGS:  # five frames of every clip, to check the acting and look for overlaps
        kit.render_setup(10)
        cam.data.sensor_height = 27
        for n, (action, slot, frames) in acts.items():
            for k in range(6):
                show(rig, action, slot, round(frames * k / 6))
                kit.shoot(kit.path("art", "renders", f"sheet-{n}-{k}.png"), 230, 250)
        action, slot, _ = acts["idle"]
        show(rig, action, slot, 0)
        for k, spot in enumerate(((0, -5.8, 0.7), (4.1, -4.1, 1.0), (5.8, 0, 0.8), (3, 5, 1.2), (-4.1, -4.1, 1.0), (0, -4.5, 3.6))):
            cam.location = spot
            cam.rotation_euler = (Vector((0, 0, 0.6)) - cam.location).to_track_quat("-Z", "Y").to_euler()
            kit.shoot(kit.path("art", "renders", f"sheet-turn-{k}.png"), 230, 250)
    elif "--no-render" not in kit.ARGS:
        only = next((a.split("=")[1] for a in kit.ARGS if a.startswith("--only=")), None)
        stills = {"idle": 0.0, "point": 0.85, "think": 0.8, "confused": 0.7, "wave": 0.86, "celebrate": 0.46}
        for n, sec in stills.items():
            if only and n != only:
                continue
            action, slot, _ = acts[n]
            show(rig, action, slot, round(sec * FPS))
            png = kit.path("art", "renders", f"m3d-{n}.png")
            cam.data.shift_y = 0.045 if n == "celebrate" else 0
            kit.shoot(png, 560, 640)
            kit.webp(png, kit.path("public", "art", f"m3d-{n}.webp"))
        if not only or only == "hero":
            action, slot, _ = acts["idle"]
            show(rig, action, slot, 0)
            cam.data.shift_y = 0
            cam.location = (2.05, -5.25, 1.0)
            cam.rotation_euler = (Vector((0, 0, 0.604)) - cam.location).to_track_quat("-Z", "Y").to_euler()
            kit.render_setup(32 if kit.DRAFT else 256)
            png = kit.path("art", "renders", "m3d-hero.png")
            kit.shoot(png, *((450, 600) if kit.DRAFT else (900, 1200)))
            kit.webp(png, kit.path("public", "art", "m3d-hero.webp"), 88, 1200)
    action, slot, _ = acts["idle"]
    show(rig, action, slot, 0)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=kit.path("art", "blend", "mascot.blend"), compress=True)


if __name__ == "__main__":
    main()
