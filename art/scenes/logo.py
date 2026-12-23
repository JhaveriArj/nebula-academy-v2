"""The logo: the mascot's head on its own, for the header, the browser tab and home screens.

npm run art -- logo [--draft]
public/art/icons/favicon.svg is drawn by hand from the same head, not made here.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import mascot  # noqa: E402
import mascot_kit as kit  # noqa: E402


def head_only():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = kit.Builder()
    mascot.build_head(b)
    # Shorter antennae with bigger balls, so they still show at small sizes.
    for side, s in ((-1, "r"), (1, "l")):
        base = mascot.HEAD + Vector((0.132 * side, -0.010, 0.158))
        d = Vector((0.104 * side, -0.006, 0.134)).normalized()
        ball = base + d * 0.192
        for i, name in enumerate(b.bones):
            if name == f"antenna_{s}":
                v = b.verts[i]
                if (v - ball).length < 0.045:
                    b.verts[i] = base + d * 0.150 + (v - ball) * 1.45
                else:
                    along = (v - base).dot(d)
                    b.verts[i] = base + d * along * 0.8 + (v - base - d * along) * 1.7
    # Smaller fins, so the head can fill the square.
    root = {x: mascot.HEAD + Vector((0.168 * x, 0.112, 0.010)) for x in (-1, 1)}
    fins = {i for f, m in zip(b.faces, b.mats) if m == "fin" for i in f}
    for i in fins:
        o = root[1 if b.verts[i].x > 0 else -1]
        b.verts[i] = o + (b.verts[i] - o) * 0.66
    obj = b.to_object("logo_head", kit.make_materials())
    kit.fix_normals(obj, mascot.HEAD)
    kit.weighted_normals(obj)
    obj.vertex_groups.clear()
    turn = Matrix.Translation(mascot.HEAD) @ Matrix.Rotation(math.radians(-3), 4, "Y") @ Matrix.Translation(-mascot.HEAD)
    obj.data.transform(turn)
    return obj


def flat_icon(png, out, size, ground=None):
    """Scales a render down in linear light, over a flat colour if one is given."""
    img = bpy.data.images.load(png)
    w, h = img.size
    px = list(img.pixels)
    img.colorspace_settings.name = "sRGB"
    to_lin = [((i / 1023) / 12.92 if i / 1023 <= 0.04045 else ((i / 1023 + 0.055) / 1.055) ** 2.4) for i in range(1024)]
    n = w // size
    assert w == h and n * size == w
    done = [0.0] * (size * size * 4)
    for y in range(size):
        for x in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for j in range(n):
                k = ((y * n + j) * w + x * n) * 4
                for i in range(n):
                    a = px[k + 3]
                    for c in range(3):
                        acc[c] += to_lin[min(1023, max(0, round(px[k + c] * 1023)))] * a
                    acc[3] += a
                    k += 4
            a = acc[3] / (n * n)
            rgb = [v / (n * n) for v in acc[:3]]
            if ground:
                rgb = [v + g * (1 - a) for v, g in zip(rgb, kit.srgb(ground))]
                a = 1.0
            elif a > 0:
                rgb = [v / a for v in rgb]
            rgb = [12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055 for v in rgb]
            o = (y * size + x) * 4
            done[o:o + 4] = [*rgb, a]
    icon = bpy.data.images.new("icon", size, size, alpha=True)
    icon.pixels = done
    icon.filepath_raw = out
    icon.file_format = "PNG"
    icon.save()


def main():
    head_only()
    kit.light_scene()
    middle = mascot.HEAD + Vector((0.006, 0, 0.047))
    cam = kit.camera(middle + Vector((1.45, -5.4, 0.45)), middle, 100)
    cam.data.sensor_fit, cam.data.sensor_height = "VERTICAL", 10.9
    kit.render_setup(24 if kit.DRAFT else 256)
    big = kit.path("art", "renders", "logo-head.png")
    kit.shoot(big, 768, 768)
    kit.webp(big, kit.path("public", "art", "logo-head-256.webp"), 90, 256)
    kit.webp(big, kit.path("public", "art", "logo-head-96.webp"), 92, 96)
    flat_icon(big, kit.path("public", "art", "icons", "favicon-32.png"), 32)
    # The home screen rounds the corners, so this one gets more room and a solid ground.
    cam.data.sensor_height = 13.0
    touch = kit.path("art", "renders", "logo-touch.png")
    kit.shoot(touch, 720, 720)
    flat_icon(touch, kit.path("public", "art", "icons", "apple-touch-icon.png"), 180, "#0B0E13")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=kit.path("art", "blend", "logo.blend"), compress=True)


if __name__ == "__main__":
    main()
